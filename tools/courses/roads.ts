import {
  type CourseData,
  type LatLon,
  pack,
  type Road,
  type RoadData,
  RoadLevel,
  unpack,
} from '../../src/courses/format.ts';
import { M_PER_DEG, type OsmElement, simplify, toPoints } from './convert.ts';

/** コースからこの距離(m)までの道路を残す。 */
export const RADIUS = 2000;
/** 近さを調べる升目の大きさ(m) */
const CELL = 100;

const levelOf = (highway: string) => {
  if (/^(motorway|trunk|primary|secondary)/.test(highway)) return RoadLevel.major;
  return highway.startsWith('tertiary') ? RoadLevel.middle : RoadLevel.minor;
};

/** 案内に使う名前。幹線道路だけに付ける。 */
function nameOf(tags: Record<string, string>): string {
  const { highway = '', ref = '' } = tags;
  if (highway.endsWith('_link') || levelOf(highway) !== RoadLevel.major) return '';
  if (highway === 'trunk' && /^\d+$/.test(ref)) return `国道${ref}号`;
  return tags['name:ja'] || tags.name || '';
}

/** スキー場のある場所。コースの点と、コースの近くを通るリフトの両端。市街地のロープウェイは除く。 */
export function skiPlaces(courses: CourseData): LatLon[] {
  const pistes = [...courses.lines, ...courses.polygons].flatMap(unpack);
  const near = nearby(pistes, 500);
  return [
    ...pistes,
    ...courses.lifts
      .map(([, ends]) => unpack(ends))
      .filter((e) => e.some(near))
      .flat(),
  ];
}

/** places から radius(m)以内かを調べる関数を作る。升目で数えるので、誤差は升目の大きさ程度。 */
export function nearby(places: LatLon[], radius: number): (p: LatLon) => boolean {
  // 日本の中央の緯度で東西の長さを決める。升目の形が少し変わるだけなので、これで足りる。
  const cell = ([lat, lon]: LatLon) => [
    Math.floor((lat * M_PER_DEG) / CELL),
    Math.floor((lon * M_PER_DEG * 0.8) / CELL),
  ];
  const id = (y: number, x: number) => y * 1e6 + x;
  const n = Math.ceil(radius / CELL);
  const done = new Set<number>();
  const cells = new Set<number>();
  for (const p of places) {
    const [y, x] = cell(p);
    if (done.has(id(y, x))) continue;
    done.add(id(y, x));
    for (let i = -n; i <= n; i++) {
      for (let j = -n; j <= n; j++) if (i * i + j * j <= n * n) cells.add(id(y + i, x + j));
    }
  }
  return (p) => {
    const [y, x] = cell(p);
    return cells.has(id(y, x));
  };
}

const key = (p: LatLon) => p.join();

/** 端がつながる線を 1 本にまとめる。3 本以上が集まる所では分けたままにする。 */
export function joinLines(lines: LatLon[][]): LatLon[][] {
  // 端の場所 → そこに端がある線。輪になった線は 2 回入る。
  const at = new Map<string, number[]>();
  const parts: (LatLon[] | null)[] = [...lines];
  const ends = (l: LatLon[]) => [key(l[0]), key(l[l.length - 1])];
  parts.forEach((l, i) => {
    for (const k of ends(l!)) {
      const list = at.get(k);
      if (list) list.push(i);
      else at.set(k, [i]);
    }
  });
  const shared = (k: string, self: number) => {
    const list = at.get(k)!;
    return list.length === 2 ? list.find((i) => i !== self) : undefined;
  };
  for (let i = 0; i < parts.length; i++) {
    for (;;) {
      const line = parts[i];
      if (!line) break;
      const [head, tail] = ends(line);
      if (head === tail) break;
      const [k, other] = [tail, head]
        .map((e) => [e, shared(e, i)] as const)
        .find(([, j]) => j !== undefined) ?? ['', undefined];
      if (other === undefined) break;
      const a = k === tail ? line : [...line].reverse();
      const next = parts[other]!;
      const b = key(next[0]) === k ? next : [...next].reverse();
      parts[other] = null;
      parts[i] = [...a, ...b.slice(1)];
      const far = at.get(key(b[b.length - 1]))!;
      far[far.indexOf(other)] = i;
    }
  }
  return parts.filter((l) => l !== null);
}

/** 範囲の中を通る部分だけを取り出す。範囲の外へ 1 点だけ延ばす。 */
export function clip(line: LatLon[], inside: (p: LatLon) => boolean): LatLon[][] {
  const flags = line.map(inside);
  const out: LatLon[][] = [];
  let current: LatLon[] = [];
  line.forEach((p, i) => {
    if (flags[i] || flags[i - 1] || flags[i + 1]) current.push(p);
    else if (current.length) {
      out.push(current);
      current = [];
    }
  });
  if (current.length) out.push(current);
  return out.filter((l) => l.length > 1);
}

export function convertRoads(elements: OsmElement[], places: LatLon[], date: string): RoadData {
  const inside = nearby(places, RADIUS);
  const groups = new Map<string, LatLon[][]>();
  for (const { tags = {}, geometry } of elements) {
    // トンネルは地上に無いので描かない。
    if (!tags.highway || (tags.tunnel && tags.tunnel !== 'no')) continue;
    const line = toPoints(geometry);
    if (line.length < 2) continue;
    const id = JSON.stringify([levelOf(tags.highway), nameOf(tags)]);
    const group = groups.get(id);
    if (group) group.push(line);
    else groups.set(id, [line]);
  }
  const roads: Road[] = [...groups].flatMap(([id, lines]) => {
    const [level, name] = JSON.parse(id) as [RoadLevel, string];
    return joinLines(lines)
      .flatMap((l) => clip(l, inside))
      .map((l): Road => [level, name, pack(simplify(l, 6))]);
  });
  // 更新したときの差分が小さくなるように、並びを決めておく。
  roads.sort((a, b) => a[0] - b[0] || a[2][0] - b[2][0] || a[2][1] - b[2][1]);
  return {
    date,
    license: '© OpenStreetMap contributors, ODbL 1.0 (https://www.openstreetmap.org/copyright)',
    roads,
  };
}

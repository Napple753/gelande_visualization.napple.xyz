import { type Log, toLat, toLon, toX, toY } from '@/core/index.ts';
import {
  type CourseData,
  type LatLon,
  type Packed,
  type Rings,
  type RoadLevel,
  unpack,
} from './format.ts';

export interface Place {
  x: number;
  y: number;
}

export interface RoadLine {
  level: RoadLevel;
  name: string;
  points: Place[];
}

/** 表示中の座標系に直した、周辺のコース・リフト・道路・湖・駐車場。 */
export interface CourseOverlay {
  lifts: { name: string; ends: [Place, Place] }[];
  lines: Place[][];
  polygons: Place[][];
  roads: RoadLine[];
  /** 囲みの線の組。重なった所は抜く。 */
  water: Place[][][];
  parking: Place[][][];
}

interface Area {
  x0: number;
  x1: number;
  y0: number;
  y1: number;
}

/** area にかかるコース・道路・湖・駐車場と、両端が area に入るリフトを取り出す。無ければ null。 */
export function buildOverlay(data: CourseData, log: Log, area: Area): CourseOverlay | null {
  const project = ([lat, lon]: LatLon): Place => ({ x: toX(log, lon), y: toY(log, lat) });
  const inside = ({ x, y }: Place) => x >= area.x0 && x <= area.x1 && y >= area.y0 && y <= area.y1;
  const near = (list: Packed[]) =>
    list.map((p) => unpack(p).map(project)).filter((points) => points.some(inside));
  const lifts = data.lifts
    .map(([name, ends]) => ({ name, ends: unpack(ends).map(project) as [Place, Place] }))
    .filter((l) => l.ends.every(inside));
  const roads = (data.roads ?? [])
    .map(([level, name, line]) => ({ level, name, points: unpack(line).map(project) }))
    .filter((r) => r.points.some(inside));
  /** 範囲より広い湖では、岸の点が範囲に入らないこともあるので、囲む四角どうしで比べる。 */
  const covers = (points: Place[]) => {
    const [xs, ys] = [points.map((p) => p.x), points.map((p) => p.y)];
    return (
      Math.min(...xs) <= area.x1 &&
      Math.max(...xs) >= area.x0 &&
      Math.min(...ys) <= area.y1 &&
      Math.max(...ys) >= area.y0
    );
  };
  const nearRings = (list: Rings[] = []) =>
    list
      .map((rings) => rings.map((ring) => unpack(ring).map(project)))
      .filter((rings) => rings.some(covers));
  const overlay = {
    lifts,
    lines: near(data.lines),
    polygons: near(data.polygons),
    roads,
    water: nearRings(data.water),
    parking: nearRings(data.parking),
  };
  return Object.values(overlay).some((list) => list.length) ? overlay : null;
}

/** 名前を出す道路と、その場所。範囲の中を長く通る順に count 本まで選ぶ。 */
export function roadLabels(
  roads: RoadLine[],
  { x0, x1, y0, y1 }: Area,
  count = 4
): { name: string; place: Place }[] {
  // 端の近くは名前が切れやすいので、少し内側だけを見る。
  const [mx, my] = [(x1 - x0) * 0.06, (y1 - y0) * 0.06];
  const found = new Map<string, { length: number; pieces: { from: Place; to: Place }[] }>();
  for (const { name, points } of roads) {
    if (!name) continue;
    const road = found.get(name) ?? { length: 0, pieces: [] };
    for (let i = 1; i < points.length; i++) {
      const [from, to] = [points[i - 1], points[i]];
      const [x, y] = [(from.x + to.x) / 2, (from.y + to.y) / 2];
      if (x < x0 + mx || x > x1 - mx || y < y0 + my || y > y1 - my) continue;
      road.length += Math.hypot(to.x - from.x, to.y - from.y);
      road.pieces.push({ from, to });
    }
    if (road.pieces.length) found.set(name, road);
  }
  return [...found]
    .sort((a, b) => b[1].length - a[1].length)
    .slice(0, count)
    .map(([name, { length, pieces }]) => {
      // 長さの真ん中
      let rest = length / 2;
      const piece =
        pieces.find(({ from, to }) => (rest -= Math.hypot(to.x - from.x, to.y - from.y)) <= 0) ??
        pieces[0];
      const { from, to } = piece;
      return { name, place: { x: (from.x + to.x) / 2, y: (from.y + to.y) / 2 } };
    });
}

type Ends = readonly [Place, Place];

/** 両端どうしの距離の合計。向きは問わない。 */
export function endsGap([a, b]: Ends, [c, d]: Ends): number {
  const gap = (p: Place, q: Place) => Math.hypot(p.x - q.x, p.y - q.y);
  return Math.min(gap(a, c) + gap(b, d), gap(a, d) + gap(b, c));
}

/**
 * 乗ったリフトと登録されたリフトを、両端の近い組から順に対応づける。
 * 戻り値は、ridden の添字 → registered の添字。
 */
export function matchLifts(ridden: Ends[], registered: Ends[]): Map<number, number> {
  const pairs = ridden
    .flatMap((r, i) => registered.map((l, j) => ({ i, j, gap: endsGap(r, l) })))
    .filter((p) => p.gap < 320)
    .sort((p, q) => p.gap - q.gap);
  const out = new Map<number, number>();
  const used = new Set<number>();
  for (const { i, j } of pairs) {
    if (out.has(i) || used.has(j)) continue;
    out.set(i, j);
    used.add(j);
  }
  return out;
}

function contains(outline: LatLon[], [lat, lon]: LatLon): boolean {
  let inside = false;
  for (let i = 0, j = outline.length - 1; i < outline.length; j = i++) {
    const [a, b] = [outline[i], outline[j]];
    if (a[0] > lat !== b[0] > lat) {
      if (lon < ((b[1] - a[1]) * (lat - a[0])) / (b[0] - a[0]) + a[1]) inside = !inside;
    }
  }
  return inside;
}

/** 乗ったリフトの場所から、スキー場名を推定する。続きのスキー場なら「・」でつなぐ。 */
export function resortName(data: CourseData, log: Log): string {
  const places = log.rides
    .filter((r) => r.up)
    .map(({ a, b }): LatLon => {
      const [p, q] = [log.points[a], log.points[b]];
      return [toLat(log, (p.y + q.y) / 2), toLon(log, (p.x + q.x) / 2)];
    });
  return data.resorts
    .map(([name, outline]) => {
      // 日本の範囲では、離れたスキー場を先に除けば十分に速い。
      const far = Math.abs(outline[0] / 1e5 - log.lat0) + Math.abs(outline[1] / 1e5 - log.lon0);
      const points = far < 0.5 ? unpack(outline) : [];
      return { name, count: places.filter((p) => contains(points, p)).length };
    })
    .filter((r) => r.count > 0 && r.count >= places.length * 0.2)
    .sort((a, b) => b.count - a.count)
    .map((r) => r.name)
    .filter((name, i, all) => all.indexOf(name) === i)
    .join('・');
}

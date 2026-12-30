import { type Log, toLat, toLon, toX, toY } from '@/core/index.ts';
import { type CourseData, type LatLon, type Packed, unpack } from './format.ts';

export interface Place {
  x: number;
  y: number;
}

/** 表示中の座標系に直した、周辺のコースとリフト。 */
export interface CourseOverlay {
  lifts: { name: string; ends: [Place, Place] }[];
  lines: Place[][];
  polygons: Place[][];
}

interface Area {
  x0: number;
  x1: number;
  y0: number;
  y1: number;
}

/** area にかかるコースと、両端が area に入るリフトを取り出す。無ければ null。 */
export function buildOverlay(data: CourseData, log: Log, area: Area): CourseOverlay | null {
  const project = ([lat, lon]: LatLon): Place => ({ x: toX(log, lon), y: toY(log, lat) });
  const inside = ({ x, y }: Place) => x >= area.x0 && x <= area.x1 && y >= area.y0 && y <= area.y1;
  const near = (list: Packed[]) =>
    list.map((p) => unpack(p).map(project)).filter((points) => points.some(inside));
  const lifts = data.lifts
    .map(([name, ends]) => ({ name, ends: unpack(ends).map(project) as [Place, Place] }))
    .filter((l) => l.ends.every(inside));
  const overlay = { lifts, lines: near(data.lines), polygons: near(data.polygons) };
  return lifts.length + overlay.lines.length + overlay.polygons.length ? overlay : null;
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

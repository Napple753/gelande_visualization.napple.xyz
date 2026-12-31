import { RoadLevel } from '@/courses/format.ts';
import type { Place, RoadLine } from '@/courses/overlay.ts';
import type { Terrain } from '@/terrain/terrain.ts';
import { COLOR } from './style.ts';

/** 同じ描き方をする道路のまとまり。後のものほど上に重ねる。 */
export interface RoadLayer {
  color: string;
  /** 幅。地上の長さ(m)と、広い範囲を見せるときに見失わないための下限(画面の px)。 */
  meters: number;
  pixels: number;
  lines: Place[][];
}

/** 縁取りの幅。両側を合わせた長さ。 */
export const ROAD_EDGE = { meters: 4, pixels: 1.4 };

const STYLE = {
  [RoadLevel.minor]: { color: COLOR.road, meters: 6, pixels: 0.8 },
  [RoadLevel.middle]: { color: COLOR.road, meters: 10, pixels: 1.4 },
  [RoadLevel.major]: { color: COLOR.mainRoad, meters: 13, pixels: 2 },
};

/** これより広い範囲(m)では、細い道が網の目のように混み合うので省く。 */
const WIDE = 9000;

/** 折れ線を、地形の範囲の中だけに切る。 */
export function clipLine(
  points: Place[],
  { x0, x1, y0, y1 }: Pick<Terrain, 'x0' | 'x1' | 'y0' | 'y1'>
) {
  const out: Place[][] = [];
  let piece: Place[] = [];
  const close = () => {
    if (piece.length > 1) out.push(piece);
    piece = [];
  };
  for (let i = 1; i < points.length; i++) {
    const [a, b] = [points[i - 1], points[i]];
    const [dx, dy] = [b.x - a.x, b.y - a.y];
    let [from, to] = [0, 1];
    // 範囲の 4 つの辺について、内側にある割合に狭めていく。
    for (const [d, room] of [
      [-dx, a.x - x0],
      [dx, x1 - a.x],
      [-dy, a.y - y0],
      [dy, y1 - a.y],
    ]) {
      if (d > 0) to = Math.min(to, room / d);
      else if (d < 0) from = Math.max(from, room / d);
      else if (room < 0) to = -1;
    }
    if (from >= to) {
      close();
      continue;
    }
    if (from > 0) close();
    if (!piece.length) piece.push({ x: a.x + dx * from, y: a.y + dy * from });
    piece.push({ x: a.x + dx * to, y: a.y + dy * to });
    if (to < 1) close();
  }
  close();
  return out;
}

export function roadLayers(roads: RoadLine[], t: Terrain): RoadLayer[] {
  return [RoadLevel.minor, RoadLevel.middle, RoadLevel.major]
    .filter((level) => level !== RoadLevel.minor || t.span <= WIDE)
    .map((level) => ({
      ...STYLE[level],
      lines: roads.filter((r) => r.level === level).flatMap((r) => clipLine(r.points, t)),
    }))
    .filter((layer) => layer.lines.length);
}

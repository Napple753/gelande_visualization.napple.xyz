import { Kind, type Log, lowerIndex, type Timeline } from '@/core/index.ts';

const LEFT = 44;
const RIGHT = 12;
const TOP = 35;
export const BOTTOM = 215;

export interface Axis {
  /** points[i] の横位置(px) */
  pointX(i: number): number;
  timeToX(t: number): number;
  xToTime(x: number): number;
  y(z: number): number;
  /** 標高の目盛り */
  levels: number[];
}

const clamp = (v: number) => Math.max(0, Math.min(1, v));

export function buildAxis(log: Log, { elapsed, elapsedEnd }: Timeline, width: number): Axis {
  const { points } = log;
  const { zMin, zMax } = log.summary;
  const step = [50, 100, 200, 300, 500].find((s) => (zMax - zMin) / s <= 4) ?? 500;
  const base = Math.floor(zMin / step) * step;
  const levels: number[] = [];
  for (let z = base; z <= zMax; z += step) levels.push(z);
  const pointX = (i: number) => LEFT + (elapsed[i] / elapsedEnd) * (width - LEFT - RIGHT);
  return {
    levels,
    pointX,
    y: (z) => BOTTOM - ((z - base) / (zMax - base)) * (BOTTOM - TOP),
    timeToX(t) {
      const i = lowerIndex(points.length, (n) => points[n].t, t);
      const f = clamp((t - points[i].t) / (points[i + 1].t - points[i].t));
      return pointX(i) + (pointX(i + 1) - pointX(i)) * f;
    },
    xToTime(x) {
      const i = lowerIndex(points.length, pointX, x);
      const f = clamp((x - pointX(i)) / (pointX(i + 1) - pointX(i) || 1));
      const [a, b] = [points[i], points[i + 1]];
      // 日と日の間は時刻が無いので、近い方の日の端にする。
      if (a.k === Kind.dayBreak) return f < 0.5 ? a.t : b.t;
      return a.t + (b.t - a.t) * f;
    },
  };
}

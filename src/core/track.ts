import type { TrackPoint } from './types.ts';

export interface FlatPoint {
  x: number;
  y: number;
  z: number;
  t: number;
  hold?: TrackPoint['hold'];
}

/** 間引いた軌跡と、その上での距離や直線性の計算。 */
export class Track {
  readonly points: readonly FlatPoint[];
  private readonly cumulative: number[] = [0];

  constructor(points: readonly FlatPoint[]) {
    this.points = points;
    for (let i = 1; i < points.length; i++) {
      this.cumulative.push(this.cumulative[i - 1] + this.direct(i - 1, i));
    }
  }

  get last() {
    return this.points.length - 1;
  }

  /** 直線距離 */
  direct(i: number, j: number) {
    const p = this.points;
    return Math.hypot(p[i].x - p[j].x, p[i].y - p[j].y);
  }

  /** 道のり */
  along(a: number, b: number) {
    return this.cumulative[b] - this.cumulative[a];
  }

  time(a: number, b: number) {
    return this.points[b].t - this.points[a].t;
  }

  climb(a: number, b: number) {
    return this.points[b].z - this.points[a].z;
  }

  /** 平均速度(km/h) */
  speed(a: number, b: number) {
    return (this.along(a, b) / this.time(a, b)) * 3.6;
  }

  /** a から b の間に、停止の指定を含むか */
  hasHold(a: number, b: number) {
    for (let i = a; i < b; i++) if (this.points[i].hold === 1) return true;
    return false;
  }

  /** a→b の向きに沿った位置と、その直線からのずれ */
  project(a: number, b: number, i: number): [along: number, offset: number] {
    const p = this.points;
    const length = this.direct(a, b) || 1;
    const ux = (p[b].x - p[a].x) / length;
    const uy = (p[b].y - p[a].y) / length;
    const x = p[i].x - p[a].x;
    const y = p[i].y - p[a].y;
    return [x * ux + y * uy, Math.abs(x * uy - y * ux)];
  }

  /** 直線 a→b からの最大のずれ */
  maxOffset(a: number, b: number) {
    let m = 0;
    for (let i = a; i <= b; i++) m = Math.max(m, this.project(a, b, i)[1]);
    return m;
  }

  /** i の前後 seconds 秒の範囲 */
  window(i: number, seconds: number): [number, number] {
    const p = this.points;
    let a = i;
    let b = i;
    while (a > 0 && p[i].t - p[a].t < seconds) a--;
    while (b < this.last && p[b].t - p[i].t < seconds) b++;
    return [a, b];
  }
}

// テスト用の、架空のスキー場での 1 日の軌跡。実在の場所や記録ではない。
import { M_PER_DEG } from './geo.ts';
import type { TrackPoint } from './types.ts';

const LAT = 36.5;
const LON = 138.5;

/** 2026-01-10 09:00(日本時間) */
export const START = Date.UTC(2026, 0, 10, 0) / 1000;

export class Skier {
  readonly points: TrackPoint[] = [];
  private x = 0;
  private y = 0;
  private z = 1000;
  private seed = 1;
  t: number;
  private readonly interval: number;
  private readonly noise: number;

  constructor({ start = START, interval = 5, noise = 0 } = {}) {
    this.t = start;
    this.interval = interval;
    this.noise = noise;
    this.record();
  }

  private random() {
    this.seed = (this.seed * 16807) % 2147483647;
    return this.seed / 2147483647 - 0.5;
  }

  private record() {
    this.points.push({
      lat: LAT + (this.y + this.random() * 2 * this.noise) / M_PER_DEG,
      lon:
        LON +
        (this.x + this.random() * 2 * this.noise) / M_PER_DEG / Math.cos((LAT * Math.PI) / 180),
      t: this.t,
      z: this.z,
    });
  }

  /** 目的地まで一定の速さ(km/h)で動く。sway は左右の振れ幅(m)。 */
  private move(x: number, y: number, z: number, speed: number, sway = 0) {
    const from = { x: this.x, y: this.y, z: this.z };
    const steps = Math.ceil(Math.hypot(x - from.x, y - from.y) / (speed / 3.6) / this.interval);
    for (let i = 1; i <= steps; i++) {
      const f = i / steps;
      this.x = from.x + (x - from.x) * f + Math.sin(f * Math.PI * 6) * sway;
      this.y = from.y + (y - from.y) * f;
      this.z = from.z + (z - from.z) * f;
      this.t += this.interval;
      this.record();
    }
    return this;
  }

  /** 長さ 1000 m・標高差 250 m のリフトに乗る */
  lift() {
    return this.move(0, 1000, 1250, 9);
  }
  /** 同じ斜面を滑り降りる */
  run(speed = 30) {
    return this.move(0, 0, 1000, speed, 60);
  }
  /** 同じ線をリフトで下る */
  rideDown() {
    return this.move(0, 0, 1000, 9);
  }
  /** その場に留まる。drift は GPS の位置がゆっくり漂う半径(m)、jump は 1 点ごとの飛び(m)。 */
  wait(minutes: number, drift = 0, jump = 0) {
    const { x, y } = this;
    const from = this.t;
    while (this.t < from + minutes * 60) {
      this.t += this.interval;
      const angle = ((this.t - from) / 200) * Math.PI * 2;
      this.x = x + Math.sin(angle) * drift + this.random() * 2 * jump;
      this.y = y + Math.sin(angle * 1.7) * drift + this.random() * 2 * jump;
      this.record();
    }
    this.x = x;
    this.y = y;
    return this;
  }
  /** 車で、まっすぐな坂道を上る */
  driveUphill() {
    return this.move(1500, -1500, 990, 40).move(2400, -1500, 1060, 25);
  }
  /** 好きな場所へまっすぐ動く */
  goTo(x: number, y: number, z: number, speed: number) {
    return this.move(x, y, z, speed);
  }
  /** 車で遠くへ移動する */
  drive() {
    return this.move(20000, -20000, 500, 50);
  }
}

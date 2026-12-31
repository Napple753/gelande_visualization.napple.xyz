// 斜面の法線をもとに決める、カメラの角度。画面の再生と動画で共通に使う。
import { headAt, Kind, type Log, type Timeline } from '@/core/index.ts';
import { sampleGrid, type Terrain } from '@/terrain/terrain.ts';
import { EXAGGERATION } from './style.ts';

/** 傾き。東・北へ 1 m 進んだときに下る量で、立体の図と同じ、強調した高さで測る。 */
export interface Slope {
  east: number;
  north: number;
}

export interface Angle {
  /** カメラのある向き(rad)。0 が南で、東回り。 */
  yaw: number;
  /** 見下ろす角度(rad) */
  pitch: number;
}

/** 傾きを測る幅(m)。細かい起伏ではなく、斜面の向きを捉える。 */
const REACH = 80;
/** 傾きを平均する時間の幅(標準偏差。見ている人の秒) */
export const TURN = 2.5;
/** 斜面の正面から横へずらす角度(rad)。真正面からでは、斜面の起伏が分かりにくい。 */
const SIDE = 0.4;
/** 法線から、低い方へずらす角度(rad)。法線のままでは、真上から見るのに近くなる。 */
const LOWER = 0.55;
const PITCH = { min: 0.55, max: 0.95 };
/** 全体の平均の傾きを混ぜる割合。尾根や谷で向きが定まらないときの支えにする。 */
const STEADY = 0.6;

export function slopeAt(t: Terrain, { x, y }: { x: number; y: number }): Slope {
  const fall = (dx: number, dy: number) =>
    ((sampleGrid(t, t.h, x - dx, y - dy) - sampleGrid(t, t.h, x + dx, y + dy)) / (2 * REACH)) *
    EXAGGERATION;
  return { east: fall(REACH, 0), north: fall(0, REACH) };
}

export function meanSlope(slopes: Slope[], weight: (i: number) => number = () => 1): Slope {
  let [east, north, total] = [0, 0, 0];
  slopes.forEach((s, i) => {
    const w = weight(i);
    east += s.east * w;
    north += s.north * w;
    total += w;
  });
  return { east: east / total, north: north / total };
}

/** 局所の傾きに、全体の平均の傾きを混ぜる。 */
export const steady = (local: Slope, all: Slope): Slope => ({
  east: local.east + all.east * STEADY,
  north: local.north + all.north * STEADY,
});

/** 傾きから、カメラの角度を決める。 */
export function facing({ east, north }: Slope): Angle {
  const normal = Math.PI / 2 - Math.atan(Math.hypot(east, north));
  return {
    yaw: Math.atan2(east, -north) + SIDE,
    pitch: Math.max(PITCH.min, Math.min(PITCH.max, normal - LOWER)),
  };
}

/** from に最も近い回り方で to を指す角度 */
export function turnTo(from: number, to: number) {
  const d = to - from;
  return from + Math.atan2(Math.sin(d), Math.cos(d));
}

/** 再生位置から、カメラの角度を求める。 */
export function slopeGuide(terrain: Terrain, log: Log, timeline: Timeline) {
  const { points } = log;
  const { play } = timeline;
  const days: { from: number; to: number; mean?: Slope }[] = [];
  points.forEach((_, i) => {
    if (i && points[i - 1].k !== Kind.dayBreak) days[days.length - 1].to = play[i];
    else days.push({ from: play[i], to: play[i] });
  });
  /** from から to までを等間隔に測る。 */
  const measure = (from: number, to: number, count: number) =>
    Array.from({ length: count }, (_, i) =>
      slopeAt(terrain, headAt(log, timeline, from + ((to - from) * i) / (count - 1)))
    );

  return {
    /** 再生中の角度。前後の時間の平均で、日はまたがない。 */
    around(position: number, rate: number): Angle {
      const day = days.findLast((d) => d.from <= position) ?? days[0];
      day.mean ??= meanSlope(measure(day.from, day.to, 200));
      const sigma = TURN * rate;
      const from = Math.max(day.from, position - sigma * 2);
      const to = Math.min(day.to, position + sigma * 2);
      const count = 41;
      const local = meanSlope(measure(from, to, count), (i) => {
        const at = from + ((to - from) * i) / (count - 1);
        return Math.exp(-0.5 * ((at - position) / sigma) ** 2);
      });
      return facing(steady(local, day.mean));
    },
    /** 全体を見せるときの角度。start と end は points の添字。 */
    overall: (start = 0, end = points.length - 1): Angle =>
      facing(meanSlope(points.slice(start, end + 1).map((p) => slopeAt(terrain, p)))),
  };
}

export type SlopeGuide = ReturnType<typeof slopeGuide>;

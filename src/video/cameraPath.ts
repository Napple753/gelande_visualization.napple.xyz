// 立体の動画の、カメラの動き。全コマの位置が先に分かっているので、前後の時間の平均で滑らかにする。
import type { Shot } from '@/scene/SnowScene.ts';
import { travelCamera } from '@/scene/travel.ts';

/** その場所と、斜面の傾き(東・北へ 1 m 進んだときに下る量。強調した高さで測る) */
export interface Sample {
  x: number;
  y: number;
  z: number;
  east: number;
  north: number;
}

/** 平均する時間の幅(標準偏差。動画の秒) */
const FOLLOW = 1.2;
const TURN = 2.5;
/** 斜面の正面から横へずらす角度(rad)。真正面からでは、斜面の起伏が分かりにくい。 */
const SIDE = 0.4;
/** 法線から、低い方へずらす角度(rad)。法線のままでは、真上から見るのに近くなる。 */
const LOWER = 0.55;
const PITCH = { min: 0.55, max: 0.95 };
/** 全体の平均の傾きを混ぜる割合。尾根や谷で向きが定まらないときの支えにする。 */
const STEADY = 0.6;
/** 中央から画面の端までの、最も短い距離(m) */
const NEAREST = 320;

/** 前後の値を、正規分布の重みで平均する。端では、ある分だけで平均する。 */
export function smooth(values: number[], sigma: number): number[] {
  const reach = Math.ceil(sigma * 2);
  const weights = Array.from({ length: reach + 1 }, (_, d) =>
    Math.exp(-0.5 * (d / Math.max(sigma, 1e-6)) ** 2)
  );
  return values.map((_, i) => {
    let sum = 0;
    let total = 0;
    for (let j = Math.max(0, i - reach); j <= Math.min(values.length - 1, i + reach); j++) {
      const w = weights[Math.abs(j - i)];
      sum += values[j] * w;
      total += w;
    }
    return sum / total;
  });
}

const mean = (values: number[]) => values.reduce((s, v) => s + v, 0) / values.length;

/** 傾きから、カメラの向きと見下ろす角度を決める。 */
function facing(east: number, north: number) {
  const normal = Math.PI / 2 - Math.atan(Math.hypot(east, north));
  return {
    yaw: Math.atan2(east, -north) + SIDE,
    pitch: Math.max(PITCH.min, Math.min(PITCH.max, normal - LOWER)),
  };
}

/** 全体を見せるカメラ。reach は、場所のまわりに空ける余白(m)。 */
export function overview(samples: Sample[], reach = 150): Shot {
  const range = (values: number[]) => {
    const [a, b] = values.reduce(
      ([lo, hi], v) => [Math.min(lo, v), Math.max(hi, v)],
      [Infinity, -Infinity]
    );
    return { middle: (a + b) / 2, half: (b - a) / 2 };
  };
  const x = range(samples.map((s) => s.x));
  const y = range(samples.map((s) => s.y));
  const z = range(samples.map((s) => s.z));
  return {
    center: { x: x.middle, y: y.middle, z: z.middle },
    ...facing(mean(samples.map((s) => s.east)), mean(samples.map((s) => s.north))),
    radius: Math.max(NEAREST, Math.hypot(x.half, y.half) + reach),
  };
}

/** 現在位置を追うカメラ。samples は、動画の 1 コマごとの現在位置。 */
export function followPath(samples: Sample[], fps: number): Shot[] {
  const follow = FOLLOW * fps;
  const turn = TURN * fps;
  const [x, y, z] = (['x', 'y', 'z'] as const).map((k) =>
    smooth(
      samples.map((s) => s[k]),
      follow
    )
  );
  const [east, north] = (['east', 'north'] as const).map((k) => {
    const values = samples.map((s) => s[k]);
    const all = mean(values) * STEADY;
    return smooth(values, turn).map((v) => v + all);
  });
  const angles = samples.map((_, i) => facing(east[i], north[i]));
  // 一周の境目で跳ばないように、前のコマからの差を足していく。
  let yaw = angles[0].yaw;
  const yaws = angles.map((a) => (yaw = turnTo(yaw, a.yaw)));

  // 速く動くほど引き、いつも現在位置が画面に入るようにする。
  // 平均する幅より広い範囲の最大を取ると、平均した後も、そのコマの距離を下回らない。
  const away = samples.map((s, i) => Math.hypot(s.x - x[i], s.y - y[i], s.z - z[i]));
  const reach = Math.ceil(follow * 2);
  const widest = away.map((_, i) => Math.max(...away.slice(Math.max(0, i - reach), i + reach + 1)));
  const radius = smooth(widest, follow);
  const [turned, pitch] = [yaws, angles.map((a) => a.pitch)].map((v) => smooth(v, follow));
  return samples.map((_, i) => ({
    center: { x: x[i], y: y[i], z: z[i] },
    yaw: turned[i],
    pitch: pitch[i],
    radius: Math.max(NEAREST, radius[i] * 1.3),
  }));
}

/** from に最も近い回り方で to を指す角度 */
function turnTo(from: number, to: number) {
  const d = to - from;
  return from + Math.atan2(Math.sin(d), Math.cos(d));
}

/** 次の日の場所へ移るカメラ。いったん両方の場所が見えるまで引き、横へ動いてから寄る。 */
export function travelShot(a: Shot, b: Shot, progress: number): Shot {
  const distance = Math.hypot(a.center.x - b.center.x, a.center.y - b.center.y);
  const { shift, zoom } = travelCamera(progress, {
    from: 1 / a.radius,
    wide: 1 / (distance * 0.65 + NEAREST),
    to: 1 / b.radius,
  });
  return { ...mix(a, b, shift), radius: 1 / zoom };
}

/** a から b へ、f(0〜1)だけ動かしたカメラ */
export function between(a: Shot, b: Shot, f: number): Shot {
  const e = f * f * (3 - 2 * f);
  // 比で動かすと、引く速さが一定に見える。
  return { ...mix(a, b, e), radius: a.radius * (b.radius / a.radius) ** e };
}

function mix(a: Shot, b: Shot, f: number): Omit<Shot, 'radius'> {
  const at = (p: number, q: number) => p + (q - p) * f;
  return {
    center: {
      x: at(a.center.x, b.center.x),
      y: at(a.center.y, b.center.y),
      z: at(a.center.z, b.center.z),
    },
    yaw: at(a.yaw, turnTo(a.yaw, b.yaw)),
    pitch: at(a.pitch, b.pitch),
  };
}

import { Kind } from './types.ts';
import type { Log, PlotPoint, Span } from './types.ts';

/** 再生と標高グラフの時間軸。 */
export interface Timeline {
  /** 各点の再生位置(秒)。動いている間は実時間と同じ。止まっている間は縮めるので、長い休憩でも止まらない。 */
  play: number[];
  playEnd: number;
  /** 各点の経過時間(秒)。日と日の間は詰める。 */
  elapsed: number[];
  elapsedEnd: number;
  /** 記録の長さ(秒)。日と日の間を含まない。 */
  duration: number;
}

export interface Head {
  index: number;
  x: number;
  y: number;
  z: number;
}

/** 止まっている間の、点の間隔の上限(秒) */
const STOP_STEP = 6;
/** これより遅ければ、止まっているとみなす(m/s) */
const STOP_SPEED = 1;

/** 点 a から次の点 b までに進める再生位置(秒) */
function playStep(a: PlotPoint, b: PlotPoint): number {
  const dt = b.t - a.t;
  if (a.k === Kind.dayBreak) return 1;
  if (a.k === Kind.lift || a.k === Kind.down) return dt;
  return Math.hypot(b.x - a.x, b.y - a.y) > dt * STOP_SPEED ? dt : Math.min(dt, STOP_STEP);
}

export function buildTimeline({ points }: Log): Timeline {
  let duration = 0;
  for (let i = 1; i < points.length; i++) {
    if (points[i - 1].k !== Kind.dayBreak) duration += points[i].t - points[i - 1].t;
  }
  const play = [0];
  const elapsed = [0];
  for (let i = 1; i < points.length; i++) {
    const dt = points[i].t - points[i - 1].t;
    const isBreak = points[i - 1].k === Kind.dayBreak;
    play.push(play[i - 1] + playStep(points[i - 1], points[i]));
    elapsed.push(elapsed[i - 1] + (isBreak ? duration * 0.03 : dt));
  }
  const end = points.length - 1;
  return { play, playEnd: play[end], elapsed, elapsedEnd: elapsed[end], duration };
}

/** 昇順の値の列で、at(i) <= v となる区間の始まり i(0 以上 length - 2 以下)。 */
export function lowerIndex(length: number, at: (i: number) => number, v: number): number {
  let a = 0;
  let b = length - 1;
  while (b - a > 1) {
    const m = (a + b) >> 1;
    if (at(m) <= v) a = m;
    else b = m;
  }
  return a;
}

/** 再生位置 u での場所 */
export function headAt({ points }: Log, { play }: Timeline, u: number): Head {
  const a = lowerIndex(points.length, (i) => play[i], u);
  const f = Math.min(1, (u - play[a]) / (play[a + 1] - play[a] || 1));
  const p = points[a];
  const q = points[a + 1];
  return {
    index: f >= 1 ? a + 1 : a,
    x: p.x + (q.x - p.x) * f,
    y: p.y + (q.y - p.y) * f,
    z: p.z + (q.z - p.z) * f,
  };
}

/** 再生位置 u での時刻。縮めた停止の間も、実際の時刻に直す。日と日の間では、前の日の最後の時刻にする。 */
export function timeAt({ points }: Log, { play }: Timeline, u: number): number {
  const a = lowerIndex(points.length, (i) => play[i], u);
  const f = Math.min(1, (u - play[a]) / (play[a + 1] - play[a] || 1));
  if (f < 1 && points[a].k === Kind.dayBreak) return points[a].t;
  return points[a].t + (points[a + 1].t - points[a].t) * f;
}

/** 各点までに移動した距離(m)。リフトや徒歩も含み、日と日の間の移動は含まない。 */
export function distances({ points }: Log): number[] {
  const out = [0];
  for (let i = 1; i < points.length; i++) {
    const [p, q] = [points[i - 1], points[i]];
    out.push(out[i - 1] + (p.k === Kind.dayBreak ? 0 : Math.hypot(q.x - p.x, q.y - p.y)));
  }
  return out;
}

/** 徒歩・待ちの区間と、それが属する group(1 から。無ければ 0)。 */
export function walkSpans({ points, groups }: Log): (Span & { group: number })[] {
  const ends = groups.map((g) => ('end' in g ? g.end : g.parts[g.parts.length - 1].b));
  const out: (Span & { group: number })[] = [];
  for (let i = 0; i < points.length - 1; i++) {
    if (points[i].k !== Kind.walk) continue;
    let j = i;
    while (j < points.length - 1 && points[j].k === Kind.walk) j++;
    out.push({ a: i, b: j, group: ends.findIndex((end) => end > i) + 1 });
    i = j;
  }
  return out;
}

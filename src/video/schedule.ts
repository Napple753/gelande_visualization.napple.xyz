// 動画の各コマに、記録のどこを見せるかを割り当てる。
import { Kind, type Log, type Timeline } from '@/core/index.ts';

export interface Moment {
  /** 再生位置(秒) */
  position: number;
  /** 何日目か(0 から)。移動の間は、前半が前の日、後半が次の日。 */
  day: number;
  /** 次の日の場所への移動の進み(0〜1)。移動していなければ null。 */
  travel: number | null;
}

/** 次の日の場所へ移るのにかける時間(秒) */
const TRAVEL_TIME = 2.5;
/** 日数が多くても、移動の合計をこの割合までに抑える。 */
const TRAVEL_SHARE = 0.4;

/** 各日を終わりまで見せてから、次の日へ移る。日ごとの長さは、再生にかかる時間に比例させる。 */
export function schedule(
  { points }: Pick<Log, 'points'>,
  { play }: Pick<Timeline, 'play'>,
  frames: number,
  fps: number
): Moment[] {
  const days: { from: number; to: number }[] = [];
  let first = 0;
  points.forEach(({ k }, i) => {
    if (i < points.length - 1 && k !== Kind.dayBreak) return;
    days.push({ from: play[first], to: play[i] });
    first = i + 1;
  });
  const gaps = days.length - 1;
  const travel = gaps ? Math.floor(Math.min(TRAVEL_TIME * fps, (frames * TRAVEL_SHARE) / gaps)) : 0;
  // 短い日も、始まりと終わりの 2 コマは見せる。
  const spare = frames - gaps * travel - days.length * 2;
  const total = days.reduce((s, d) => s + d.to - d.from, 0);
  const moments: Moment[] = [];
  let played = 0;
  let used = 0;
  days.forEach(({ from, to }, day) => {
    if (day) {
      for (let i = 1; i <= travel; i++) {
        const progress = i / (travel + 1);
        const before = progress < 0.5;
        moments.push({
          position: before ? days[day - 1].to : from,
          day: before ? day - 1 : day,
          travel: progress,
        });
      }
    }
    played += to - from;
    const until = Math.round((played / total) * spare);
    const count = until - used + 2;
    used = until;
    for (let i = 0; i < count; i++)
      moments.push({ position: from + ((to - from) * i) / (count - 1), day, travel: null });
  });
  return moments;
}

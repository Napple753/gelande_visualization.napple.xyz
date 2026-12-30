import type { Config } from './config.ts';
import type { Track } from './track.ts';
import type { Span } from './types.ts';

type Pair = [a: number, b: number];
type Sign = 1 | -1;

export interface FoundRide extends Span {
  up: boolean;
}

/** 各点が、直線的に上っている(1)・下っている(-1)・どちらでもない(0)か。 */
function straightness(track: Track): (Sign | 0)[] {
  return track.points.map((p, i) => {
    if (p.hold) return 0;
    const [a, b] = track.window(i, 20);
    const climb = track.climb(a, b) / track.time(a, b);
    const ratio = track.direct(a, b) / Math.max(track.along(a, b), 1);
    const speed = track.speed(a, b);
    if (!(ratio > 0.93 && speed > 2.5 && speed < 40)) return 0;
    return climb > 0.1 ? 1 : climb < -0.1 ? -1 : 0;
  });
}

/** 同じ向きの区間を、1 本の直線に収まる限りつなぐ。間の停止は gap 秒まで許す。 */
function joinStraight(
  track: Track,
  state: (Sign | 0)[],
  sign: Sign,
  bend: number,
  maxOffset: number,
  gap: number
): Pair[] {
  const out: Pair[] = [];
  for (let i = 0; i <= track.last;) {
    let j = i;
    while (j < track.last && state[j + 1] === state[i]) j++;
    if (state[i] === sign && j > i) out.push([i, j]);
    i = j + 1;
  }
  for (let joined = true; joined;) {
    joined = false;
    for (let k = 0; k + 1 < out.length; k++) {
      const [a, b] = out[k];
      const [c, e] = out[k + 1];
      if (
        track.time(b, c) < gap &&
        !track.hasHold(b, c) &&
        track.along(a, e) / track.direct(a, e) < bend &&
        track.maxOffset(a, e) < maxOffset &&
        track.climb(a, e) * sign > 0
      ) {
        out.splice(k, 2, [a, e]);
        joined = true;
        break;
      }
    }
  }
  return out;
}

/** 同じ直線上にある前後の点まで広げる。 */
function widen(track: Track, [a0, b0]: Pair, sign: Sign): FoundRide {
  const p = track.points;
  const at = (i: number) => track.project(a0, b0, i);
  let a = a0;
  let b = b0;
  while (a > 0 && !p[a - 1].hold && track.time(a - 1, a) < 45) {
    const [s, offset] = at(a - 1);
    if (offset > 12 || at(a)[0] - s < 4 || (p[a - 1].z - p[a].z) * sign > 3) break;
    a--;
  }
  while (b < track.last && !p[b + 1].hold && track.time(b, b + 1) < 45) {
    const [s, offset] = at(b + 1);
    if (offset > 12 || s - at(b)[0] < 4 || (p[b].z - p[b + 1].z) * sign > 2) break;
    b++;
  }
  return { a, b, up: sign > 0 };
}

/** 遠く離れたもの(移動中の車など)を除き、いちばん多く乗った場所だけを残す。 */
function mainArea(track: Track, lifts: FoundRide[], sameArea: number): FoundRide[] {
  const areas: FoundRide[][] = [];
  for (const l of lifts) {
    const area = areas[areas.length - 1];
    if (area && track.direct(area[area.length - 1].b, l.a) < sameArea) area.push(l);
    else areas.push([l]);
  }
  return areas.reduce((best, area) => (area.length > best.length ? area : best), []);
}

/** 上りのリフトと、下りの乗車を見つける。時刻順で、互いに重ならない。 */
export function findRides(
  track: Track,
  config: Config
): { rides: FoundRide[]; lifts: FoundRide[] } {
  const state = straightness(track);
  const { lift, down } = config;

  const candidates = joinStraight(track, state, 1, lift.bend, lift.offset, 200).filter(([a, b]) => {
    const length = track.direct(a, b);
    const gain = track.climb(a, b);
    const v = track.speed(a, b);
    return (
      length >= lift.length &&
      gain >= lift.gain &&
      gain / length >= lift.slope &&
      v >= lift.vMin &&
      v <= lift.vMax
    );
  });
  const lifts = mainArea(
    track,
    candidates.map((s) => widen(track, s, 1)),
    config.sameArea
  );

  // 下りは滑走と紛らわしいので、乗ったリフトの線上にあるものだけを採る。
  const onLift = (a: number, b: number) =>
    lifts.some((l) => {
      const length = track.direct(l.a, l.b);
      for (let i = a; i <= b; i++) {
        const [s, offset] = track.project(l.a, l.b, i);
        if (offset > down.offset || s < -80 || s > length + 80) return false;
      }
      return true;
    });
  const downs = joinStraight(track, state, -1, down.bend, down.offset, 60)
    .filter(([a, b]) => {
      const slow = track.speed(a, b) <= down.vMax;
      return track.along(a, b) >= down.length && slow && onLift(a, b);
    })
    .map((s) => widen(track, s, -1));

  const rides = [...lifts, ...downs].sort((p, q) => p.a - q.a);
  for (let i = 1; i < rides.length; i++) rides[i].a = Math.max(rides[i].a, rides[i - 1].b);
  return { rides, lifts };
}

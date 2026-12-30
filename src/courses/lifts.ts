import type { Log } from '@/core/index.ts';
import { type CourseOverlay, endsGap, matchLifts, type Place } from './overlay.ts';

export interface RiddenLift {
  ends: [Place, Place];
  /** 登録された名前。対応する登録が無ければ空文字。 */
  name: string;
  /** 乗った group(1 から) */
  groups: number[];
}

/** 地図に描くリフトを、乗ったものと、登録されているだけのものに分ける。 */
export function liftsToDraw(
  { points, rides }: Log,
  courses: CourseOverlay | null
): { ridden: RiddenLift[]; others: [Place, Place][] } {
  const ridden: RiddenLift[] = [];
  for (const r of rides) {
    if (!r.up) continue;
    const ends: [Place, Place] = [points[r.a], points[r.b]];
    // 同じ路線に何度乗っても、1 本だけ描く。
    const known = ridden.find((l) => endsGap(l.ends, ends) < 160);
    if (!known) ridden.push({ ends, name: '', groups: [r.group] });
    else if (!known.groups.includes(r.group)) known.groups.push(r.group);
  }
  const registered = courses?.lifts ?? [];
  const match = matchLifts(
    ridden.map((l) => l.ends),
    registered.map((l) => l.ends)
  );
  for (const [i, j] of match) ridden[i].name = registered[j].name;
  const matched = new Set(match.values());
  const others = registered
    .filter(({ ends: [a, b] }, j) => !matched.has(j) && Math.hypot(a.x - b.x, a.y - b.y) > 80)
    .map((l) => l.ends);
  return { ridden, others };
}

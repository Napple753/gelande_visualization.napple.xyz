import { dateKey, M_PER_DEG, median } from './geo.ts';
import type { DayLog, LogFile, TimeRange, TrackPoint } from './types.ts';

const distance = (p: TrackPoint, q: TrackPoint) =>
  Math.hypot(
    (p.lat - q.lat) * M_PER_DEG,
    (p.lon - q.lon) * M_PER_DEG * Math.cos((p.lat * Math.PI) / 180)
  );

/** 記録されている時間帯。10 分を超える空白で 100 m 以上動いていれば、そこは記録なしとみなす。 */
function coverage(points: TrackPoint[]): TimeRange[] {
  const out: TimeRange[] = [];
  points.forEach((p, i) => {
    const q = points[i - 1];
    if (!q || (p.t - q.t > 600 && distance(q, p) > 100)) out.push([p.t, p.t]);
    else out[out.length - 1][1] = p.t;
  });
  return out;
}

/** files は優先順。重なる時間は先のファイルの点だけを使う。 */
export function mergeFiles(files: LogFile[]): TrackPoint[] {
  const out: TrackPoint[] = [];
  const covered: TimeRange[] = [];
  for (const f of files) {
    for (const p of f.points) {
      if (!covered.some(([a, b]) => p.t >= a && p.t <= b)) out.push(p);
    }
    covered.push(...coverage(f.points));
  }
  return out.sort((a, b) => a.t - b.t);
}

export interface Overlap {
  /** 使われる側(優先)の files の添字 */
  winner: number;
  loser: number;
  range: TimeRange;
}

export function findOverlaps(files: LogFile[]): Overlap[] {
  const cover = files.map((f) => coverage(f.points));
  const out: Overlap[] = [];
  for (let i = 0; i < cover.length; i++) {
    for (let j = i + 1; j < cover.length; j++) {
      for (const [a, b] of cover[i]) {
        for (const [c, d] of cover[j]) {
          const s = Math.max(a, c);
          const e = Math.min(b, d);
          if (e - s >= 1) out.push({ winner: i, loser: j, range: [s, e] });
        }
      }
    }
  }
  return out.sort((p, q) => p.range[0] - q.range[0]);
}

/** 日本時間の日付ごとに分ける。同じ時刻の点は 1 つにする。 */
export function splitDays(points: TrackPoint[]): Map<string, TrackPoint[]> {
  const out = new Map<string, TrackPoint[]>();
  for (const p of [...points].sort((a, b) => a.t - b.t)) {
    const k = dateKey(p.t);
    let day = out.get(k);
    if (!day) out.set(k, (day = []));
    if (!day.length || p.t > day[day.length - 1].t) day.push(p);
  }
  return out;
}

/** 指定した時間帯の点を、位置の中央値 1 か所にまとめる。 */
export function holdStops(points: TrackPoint[], stops: readonly TimeRange[]): TrackPoint[] {
  const merged: TimeRange[] = [];
  for (const [a, b] of [...stops].sort((p, q) => p[0] - q[0])) {
    const last = merged[merged.length - 1];
    if (last && a <= last[1]) last[1] = Math.max(last[1], b);
    else merged.push([a, b]);
  }
  for (const [a, b] of merged) {
    const t0 = Math.max(a, points[0].t);
    const t1 = Math.min(b, points[points.length - 1].t);
    if (t1 - t0 < 1) continue;
    let inside = points.filter((p) => p.t >= t0 && p.t <= t1);
    if (!inside.length) {
      inside = [points.reduce((m, p) => (Math.abs(p.t - t0) < Math.abs(m.t - t0) ? p : m))];
    }
    const center = {
      lat: median(inside.map((p) => p.lat)),
      lon: median(inside.map((p) => p.lon)),
      z: median(inside.map((p) => p.z)),
    };
    points = [
      ...points.filter((p) => p.t < t0),
      { ...center, t: t0, hold: 1 },
      { ...center, t: t1, hold: 2 },
      ...points.filter((p) => p.t > t1),
    ];
  }
  return points;
}

/** 停止と休憩を 1 か所にまとめた、書き出し用の点の列。 */
export function correctedPoints(
  points: TrackPoint[],
  log: DayLog,
  stops: readonly TimeRange[],
  skiAreaOnly: boolean
): TrackPoint[] {
  const stays = log.stays.map(({ index }): TimeRange => [
    log.points[index].t,
    log.points[index + 1].t,
  ]);
  const out = holdStops(points, [...stops, ...stays]);
  if (!skiAreaOnly) return out;
  const first = log.points[0].t;
  const last = log.points[log.points.length - 1].t;
  return out.filter((p) => p.t >= first && p.t <= last);
}

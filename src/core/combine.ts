import { toLat, toLon, toX, toY } from './geo.ts';
import { Kind } from './types.ts';
import type { DayLog, Span, Summary, TripLog } from './types.ts';

/** 複数の日を 1 つの座標系にまとめる。groups は日ごとの合計になる。 */
export function combineDays(days: { date: string; log: DayLog }[]): TripLog {
  const mean = (f: (d: DayLog) => number) => days.reduce((s, d) => s + f(d.log), 0) / days.length;
  const lat0 = mean((d) => d.lat0);
  const origin = { lat0, lon0: mean((d) => d.lon0), cos: Math.cos((lat0 * Math.PI) / 180) };
  const sums = days.map((d) => d.log.summary);
  const add = (f: keyof Summary) => sums.reduce((s, q) => s + q[f], 0);
  const out: TripLog = {
    kind: 'trip',
    ...origin,
    points: [],
    rides: [],
    groups: [],
    stays: [],
    extra: [],
    summary: {
      total: add('total'),
      run: add('run'),
      drop: add('drop'),
      moving: add('moving'),
      riding: add('riding'),
      lifts: add('lifts'),
      maxSpeed: Math.max(...sums.map((s) => s.maxSpeed)),
      zMin: Math.min(...sums.map((s) => s.zMin)),
      zMax: Math.max(...sums.map((s) => s.zMax)),
    },
  };
  days.forEach(({ date, log }, n) => {
    const start = out.points.length;
    const shift = <T extends Span>(r: T): T => ({ ...r, a: r.a + start, b: r.b + start });
    for (const p of log.points) {
      out.points.push({ ...p, x: toX(origin, toLon(log, p.x)), y: toY(origin, toLat(log, p.y)) });
    }
    const end = out.points.length - 1;
    out.points[end].k = Kind.dayBreak;
    out.rides.push(...log.rides.map((r) => ({ ...shift(r), group: n + 1 })));
    out.stays.push(...log.stays.map((s) => ({ ...s, index: s.index + start })));
    out.extra.push(...log.extra.map(shift));
    const best = log.groups.reduce((a, r) => (r.maxSpeed > a.maxSpeed ? r : a), {
      maxSpeed: 0,
      maxAt: log.points[0].t,
    });
    out.groups.push({
      date,
      start,
      end,
      runCount: log.groups.length,
      parts: log.groups.flatMap((r) => r.parts.map(shift)),
      length: log.summary.run,
      drop: log.summary.drop,
      maxSpeed: best.maxSpeed,
      maxAt: best.maxAt,
      moving: log.summary.moving,
    });
  });
  return out;
}

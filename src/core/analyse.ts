import { CONFIG, type Config } from './config.ts';
import { M_PER_DEG, median } from './geo.ts';
import { holdStops } from './merge.ts';
import { findRides, type FoundRide } from './rides.ts';
import { type FlatPoint, Track } from './track.ts';
import { AnalyseError, Kind } from './types.ts';
import type {
  DayLog,
  PlotPoint,
  Ride,
  Run,
  RunPart,
  Stay,
  TimeRange,
  TrackPoint,
} from './types.ts';

type Pair = [a: number, b: number];

interface Lap {
  rides: FoundRide[];
  parts: Pair[];
}

/**
 * 滑り終えた後の GPS の揺れを、滑走の終わりから切り離す。
 * 揺れの速さは滑走とみなす速度を超えることがあり、間の停止をまたいで滑走につながってしまう。
 */
function trimDrift(track: Track, config: Config, [a, b]: Pair): Pair {
  const p = track.points;
  const radius = config.stayRadius + 20;
  // 終わりまでずっと狭い範囲に留まっている、最も早い点を探す。
  let from = b;
  let center = { x: p[b].x, y: p[b].y };
  for (let i = a; i < b; i++) {
    if (track.direct(i, b) > radius * 2) continue;
    const q = p.slice(i, b + 1);
    const c = { x: median(q.map((r) => r.x)), y: median(q.map((r) => r.y)) };
    if (q.some((r) => Math.hypot(r.x - c.x, r.y - c.y) > radius)) continue;
    from = i;
    center = c;
    break;
  }
  const wandered = track.along(from, b) >= track.direct(from, b) * config.drift.ratio;
  if (track.time(from, b) < config.drift.time || !wandered || track.climb(from, b) <= -15) {
    return [a, b];
  }
  // 留まった場所に着いた所までを、滑走とする。
  let end = from;
  while (end < b && Math.hypot(p[end].x - center.x, p[end].y - center.y) > config.stayRadius) end++;
  return [a, end];
}

/** s から e の間で、滑っている部分を取り出す。 */
function findRunParts(track: Track, config: Config, s: number, e: number): Pair[] {
  const p = track.points;
  const out: Pair[] = [];
  for (let i = s; i < e; i++) {
    if (track.speed(i, i + 1) < config.runSpeed || track.time(i, i + 1) > 20) continue;
    if (p[i].hold || p[i + 1].hold) continue;
    const last = out[out.length - 1];
    if (last && last[1] === i) last[1] = i + 1;
    else out.push([i, i + 1]);
  }
  const joined: Pair[] = [];
  for (const [a, b] of out) {
    if (track.along(a, b) < 20) continue;
    const last = joined[joined.length - 1];
    if (last && track.time(last[1], a) < config.bridge && !track.hasHold(last[1], a)) last[1] = b;
    else joined.push([a, b]);
  }
  const trimmed = joined.map((part) => trimDrift(track, config, part));
  return trimmed.filter(([a, b]) => {
    if (track.along(a, b) < config.minPart) return false;
    if (-track.climb(a, b) >= 15) return true;
    // 下っていないのに同じ場所で行き来しているのは、GPS の揺れ。
    const q = p.slice(a, b + 1);
    const cx = median(q.map((r) => r.x));
    const cy = median(q.map((r) => r.y));
    return q.some((r) => Math.hypot(r.x - cx, r.y - cy) > config.stayRadius + 20);
  });
}

/** 最後の乗車後の滑走を、ふもとに着くまでに限る。帰りの車を含めないため。 */
function untilBase(track: Track, parts: Pair[], from: number, base: number): Pair[] {
  const p = track.points;
  const out: Pair[] = [];
  for (const [a, b] of parts) {
    const prev = out.length ? out[out.length - 1][1] : from;
    if (p[a].z < base + 40 || p[b].z > p[a].z || track.direct(prev, a) > 1500) break;
    let end = b;
    for (let i = a; i <= b; i++) {
      if (p[i].z <= base + 2 && track.time(a, i) > 20) {
        end = i;
        break;
      }
    }
    out.push([a, end]);
    if (end < b) break;
  }
  return out;
}

/** 滑走を 1 本ごとに区切る。rest は、滑走で終わらなかった残り。 */
function splitLaps(track: Track, config: Config, rides: FoundRide[], lifts: FoundRide[]) {
  const base = Math.min(...lifts.map((l) => track.points[l.a].z));
  const laps: Lap[] = [];
  let rest: Lap = { rides: [], parts: [] };
  let end = rides[rides.length - 1].b;
  rides.forEach((ride, k) => {
    if (ride.up) rest.rides.push(ride);
    const isLast = k === rides.length - 1;
    let parts = findRunParts(track, config, ride.b, isLast ? track.last : rides[k + 1].a);
    if (isLast) {
      parts = ride.up ? untilBase(track, parts, ride.b, base) : [];
      if (parts.length) end = parts[parts.length - 1][1];
    }
    const drop = parts.reduce((s, [a, b]) => s - track.climb(a, b), 0);
    const length = parts.reduce((s, [a, b]) => s + track.along(a, b), 0);
    rest.parts.push(...parts);
    if (parts.length && (drop >= config.runDrop || length >= config.runLength)) {
      laps.push(rest);
      rest = { rides: [], parts: [] };
    }
  });
  return { laps, rest, end };
}

/** 3 秒以上の平均速度の最大値と、その場所。短い間隔が無ければ 25 秒までの平均で代える。 */
function topSpeed(track: Track, a: number, b: number, limit = 6): [speed: number, index: number] {
  let max = 0;
  let where = a;
  for (let i = a; i < b; i++) {
    let j = i + 1;
    while (j <= b && track.time(i, j) < 3) j++;
    if (j > b || track.time(i, j) > limit) continue;
    const v = track.speed(i, j);
    if (v > max && v < 130) {
      max = v;
      where = (i + j) >> 1;
    }
  }
  return max || limit > 6 ? [max, where] : topSpeed(track, a, b, 25);
}

/** first から last までを、休憩中の揺れを 1 点にまとめながら書き出す。 */
function collapseStays(
  track: Track,
  config: Config,
  kind: Kind[],
  speed: number[],
  first: number,
  last: number
) {
  const p = track.points;
  const points: PlotPoint[] = [];
  const stays: Stay[] = [];
  /** 元の添字 → points の添字 */
  const index: number[] = [];

  const put = (i: number) => {
    const { x, y, z, t } = p[i];
    index[i] = points.length;
    points.push({ x, y, z, t, k: kind[i], v: speed[i] });
  };
  /** a から始まる、半径内に留まった区間の終わり。点の 5% までは外れてよい。 */
  const stayEnd = (a: number, limit: number) => {
    let end = -1;
    for (let b = a + 1; b <= limit && !p[b].hold; b++) {
      const q = p.slice(a, b + 1);
      const cx = median(q.map((r) => r.x));
      const cy = median(q.map((r) => r.y));
      const outside = q.filter((r) => Math.hypot(r.x - cx, r.y - cy) > config.stayRadius).length;
      if (outside > 0.05 * q.length) break;
      end = b;
    }
    return end;
  };

  for (let i = first; i <= last;) {
    if (kind[i]) {
      put(i++);
      continue;
    }
    let j = i;
    while (j < last && !kind[j]) j++;
    // 前後の滑走やリフトの端の点は、まとめずに残す。
    const from = i > first ? i + 1 : i;
    const to = j < last ? j - 1 : j;
    let a = i;
    while (a < j || (a === last && a === j)) {
      if (p[a].hold === 1 && a < last) {
        const minutes = Math.round(track.time(a, a + 1) / 60);
        stays.push({ index: points.length, minutes, manual: true });
        put(a);
        put(a + 1);
        a += 2;
        continue;
      }
      const end = a >= from ? stayEnd(a, to) : -1;
      if (end > 0 && track.time(a, end) >= config.stayTime) {
        const q = p.slice(a, end + 1);
        const center = {
          x: median(q.map((r) => r.x)),
          y: median(q.map((r) => r.y)),
          z: median(q.map((r) => r.z)),
          k: Kind.walk,
          v: 0,
        };
        const minutes = Math.round(track.time(a, end) / 60);
        stays.push({ index: points.length, minutes, manual: false });
        points.push({ ...center, t: p[a].t }, { ...center, t: p[end].t });
        a = end + 1;
      } else put(a++);
    }
    i = Math.max(j, a);
  }
  return { points, stays, index };
}

/**
 * 1 日分の軌跡から、リフト・滑走・休憩を見分ける。
 * origin は座標の原点。停止の指定を変えても地形とずれないように、前回の原点を渡せる。
 */
export function analyse(
  source: TrackPoint[],
  stops: readonly TimeRange[] = [],
  origin: { lat0: number; lon0: number } | null = null,
  config: Config = CONFIG
): DayLog {
  if (!source.length) throw new AnalyseError('few');
  const lat0 = origin?.lat0 ?? median(source.map((p) => p.lat));
  const lon0 = origin?.lon0 ?? median(source.map((p) => p.lon));
  const cos = Math.cos((lat0 * Math.PI) / 180);

  const thinned: FlatPoint[] = [];
  for (const { lat, lon, z, t, hold } of stops.length ? holdStops(source, stops) : source) {
    const p = { x: (lon - lon0) * M_PER_DEG * cos, y: (lat - lat0) * M_PER_DEG, z, t, hold };
    const q = thinned[thinned.length - 1];
    if (!q || hold || Math.hypot(p.x - q.x, p.y - q.y) >= config.thin) thinned.push(p);
  }
  if (thinned.length < 20) throw new AnalyseError('few');

  const track = new Track(thinned);
  const { rides, lifts } = findRides(track, config);
  if (!lifts.length) throw new AnalyseError('nolift');
  let split = splitLaps(track, config, rides, lifts);
  // 帰りの車が坂をまっすぐ上ると、リフトと見分けがつかない。滑らずに終わった速い乗車を除く。
  while (lifts.length > 1) {
    const ride = rides[rides.length - 1];
    const slow = track.speed(ride.a, ride.b) <= config.lastRideSpeed;
    if (!ride.up || slow || split.end !== ride.b) break;
    rides.pop();
    lifts.splice(lifts.indexOf(ride), 1);
    split = splitLaps(track, config, rides, lifts);
  }
  const { laps, rest, end } = split;

  // スキー場にいた時間の前後を、少しだけ残して切り取る。
  const firstRide = rides[0].a;
  let first = firstRide;
  let last = end;
  while (
    first > 0 &&
    track.time(first - 1, firstRide) < 600 &&
    track.direct(first - 1, firstRide) < 200
  ) {
    first--;
  }
  while (
    last < track.last &&
    track.time(end, last + 1) < 300 &&
    track.direct(last + 1, end) < 120
  ) {
    last++;
  }

  if (!origin) {
    // 原点は保存する HTML にも入る。宿や自宅の位置が残らないように、スキー場にいた時間の点だけで決め直す。
    const [from, to] = [thinned[first].t, thinned[last].t];
    const inside = source.filter((p) => p.t >= from && p.t <= to);
    const center = {
      lat0: median(inside.map((p) => p.lat)),
      lon0: median(inside.map((p) => p.lon)),
    };
    return analyse(source, stops, center, config);
  }

  const kind: Kind[] = Array(thinned.length).fill(Kind.walk);
  for (const r of rides) kind.fill(r.up ? Kind.lift : Kind.down, r.a, r.b);
  for (const lap of [...laps, rest]) for (const [a, b] of lap.parts) kind.fill(Kind.run, a, b);
  const speed = thinned.map((_, i) => {
    const [a, b] = track.window(i, 2);
    return (track.along(a, b) / Math.max(1, track.time(a, b))) * 3.6;
  });
  const { points, stays, index } = collapseStays(track, config, kind, speed, first, last);

  const toPart = ([a, b]: Pair): RunPart => {
    const zs = thinned.slice(a, b + 1).map((p) => p.z);
    const [maxSpeed, where] = topSpeed(track, a, b);
    let moving = 0;
    for (let i = a; i < b; i++) if (track.time(i, i + 1) < 30) moving += track.time(i, i + 1);
    return {
      a: index[a],
      b: index[b],
      length: track.along(a, b),
      drop: Math.max(...zs) - Math.min(...zs),
      maxSpeed,
      maxAt: thinned[where].t,
      moving,
    };
  };
  const sum = <T>(list: T[], f: (item: T) => number) => list.reduce((s, r) => s + f(r), 0);
  const groups = laps.map((lap): Run => {
    const parts = lap.parts.map(toPart);
    const best = parts.reduce((p, c) => (c.maxSpeed > p.maxSpeed ? c : p));
    return {
      parts,
      length: sum(parts, (r) => r.length),
      drop: sum(parts, (r) => r.drop),
      maxSpeed: best.maxSpeed,
      maxAt: best.maxAt,
      moving: sum(parts, (r) => r.moving),
    };
  });
  const toRide = (r: FoundRide, group: number): Ride => ({
    a: index[r.a],
    b: index[r.b],
    up: r.up,
    group,
  });
  const outRides = [
    ...laps.flatMap((lap, i) => lap.rides.map((r) => toRide(r, i + 1))),
    ...rest.rides.map((r) => toRide(r, 0)),
    ...rides.filter((r) => !r.up).map((r) => toRide(r, 0)),
  ].sort((p, q) => p.a - q.a);
  const ups = outRides.filter((r) => r.up);
  let total = 0;
  for (let i = 1; i < points.length; i++) {
    total += Math.hypot(points[i].x - points[i - 1].x, points[i].y - points[i - 1].y);
  }

  return {
    kind: 'day',
    lat0,
    lon0,
    cos,
    points,
    rides: outRides,
    groups,
    stays,
    extra: rest.parts.map(toPart),
    summary: {
      total,
      run: sum(groups, (r) => r.length),
      drop: sum(groups, (r) => r.drop),
      moving: sum(groups, (r) => r.moving),
      riding: sum(ups, (r) => points[r.b].t - points[r.a].t),
      lifts: ups.length,
      maxSpeed: Math.max(0, ...groups.map((r) => r.maxSpeed)),
      zMin: Math.min(...points.map((p) => p.z)),
      zMax: Math.max(...points.map((p) => p.z)),
    },
  };
}

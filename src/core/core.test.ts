import { describe, expect, test } from 'vitest';
import {
  analyse,
  buildTimeline,
  Kind,
  combineDays,
  correctedPoints,
  distances,
  findOverlaps,
  headAt,
  mergeFiles,
  parseGpx,
  splitDays,
  timeAt,
  type TimeRange,
  writeGpx,
} from './index.ts';
import { Skier, START } from './simulate.ts';

const day = (options = {}) =>
  new Skier(options).wait(2).lift().run().wait(1).lift().run().wait(1).lift().run();

describe('リフトと滑走の判別', () => {
  test.each([
    [1, 1],
    [5, 2],
    [10, 3],
  ])('記録間隔 %i 秒・誤差 %i m でも本数が変わらない', (interval, noise) => {
    const log = analyse(day({ interval, noise }).points);
    expect(log.summary.lifts).toBe(3);
    expect(log.groups).toHaveLength(3);
    expect(log.summary.drop).toBeGreaterThan(700);
    expect(log.summary.drop).toBeLessThan(760);
  });

  test('帰りの車を含めない', () => {
    const log = analyse(day().drive().points);
    expect(log.groups).toHaveLength(3);
    expect(log.summary.lifts).toBe(3);
    expect(log.summary.total).toBeLessThan(8000);
    expect(log.summary.maxSpeed).toBeLessThan(50);
  });

  test('帰りの車が坂をまっすぐ上っても、リフトに数えない', () => {
    const log = analyse(day().wait(10).driveUphill().points);
    expect(log.summary.lifts).toBe(3);
    expect(log.groups).toHaveLength(3);
    expect(log.summary.total).toBeLessThan(8000);
  });

  test('滑らずに終わっても、リフトの速さなら乗車に数える', () => {
    const log = analyse(day().wait(1).lift().points);
    expect(log.summary.lifts).toBe(4);
  });

  test('最後の下りの乗車を、滑走と取り違えない', () => {
    const log = analyse(day().wait(1).lift().wait(2).rideDown().points);
    expect(log.groups).toHaveLength(3);
    expect(log.summary.lifts).toBe(4);
    expect(log.rides.filter((r) => !r.up)).toHaveLength(1);
  });

  test('休憩中の GPS の揺れを 1 点にまとめ、滑走にしない', () => {
    const s = new Skier().lift().run().wait(40, 15).lift().run();
    const log = analyse(s.points);
    expect(log.groups).toHaveLength(2);
    expect(log.stays).toHaveLength(1);
    expect(log.stays[0].minutes).toBeGreaterThanOrEqual(38);
  });

  test('滑り終えた後の速い揺れを、滑走の距離に入れない', () => {
    const still = analyse(new Skier().lift().run().wait(4).lift().run().points);
    const drifting = analyse(new Skier().lift().run().wait(4, 0, 12).lift().run().points);
    expect(drifting.groups).toHaveLength(2);
    expect(Math.abs(drifting.groups[0].length - still.groups[0].length)).toBeLessThan(60);
  });

  test('点が少ない・リフトが無いときは理由を返す', () => {
    expect(() => analyse([])).toThrow('few');
    expect(() => analyse(day().points.slice(0, 5))).toThrow('few');
    expect(() => analyse(new Skier().drive().points)).toThrow('nolift');
  });
});

describe('停止時間の指定', () => {
  test('指定した間は滑走にならず、最高速度も不自然に上がらない', () => {
    const { points } = day();
    const before = analyse(points);
    for (let from = START; from < points[points.length - 1].t; from += 97) {
      let log;
      try {
        log = analyse(points, [[from, from + 240]], before);
      } catch {
        continue;
      }
      expect(log.summary.maxSpeed).toBeLessThanOrEqual(before.summary.maxSpeed + 1);
      expect(log.lat0).toBe(before.lat0);
    }
  });

  test('補正した GPX を読み直しても、本数と最高速度が同じ', () => {
    const points = new Skier().lift().run().wait(30, 12).lift().run().drive().points;
    const stops: TimeRange[] = [[points[0].t, points[0].t + 90]];
    const log = analyse(points, stops);
    const text = writeGpx([{ name: '<A & B>', points: correctedPoints(points, log, stops, true) }]);
    expect(text).toContain('<name>&lt;A &amp; B&gt;</name>');
    const again = parseGpx(text);
    expect(again[again.length - 1].t).toBeLessThan(points[points.length - 1].t);
    const result = analyse(again);
    expect(result.groups).toHaveLength(log.groups.length);
    expect(result.summary.lifts).toBe(log.summary.lifts);
    expect(result.summary.maxSpeed).toBeCloseTo(log.summary.maxSpeed, 0);
  });
});

describe('読み込みと合成', () => {
  test('時刻の無い点を無視し、名前空間つきの要素も読む', () => {
    const points = parseGpx(
      `<gpx><trkpt lat="36" lon="138"><ele>1</ele></trkpt>
       <g:trkpt lon='138.1' lat='36.1'><g:time>2026-01-10T00:00:00Z</g:time></g:trkpt></gpx>`
    );
    expect(points).toEqual([{ lat: 36.1, lon: 138.1, t: START, z: NaN }]);
  });

  test('重なる時間は、先のファイルだけを使う', () => {
    const a = { name: 'a', points: day().points };
    const b = { name: 'b', points: day({ start: START + 300 }).points };
    const merged = mergeFiles([a, b]);
    const endA = a.points[a.points.length - 1].t;
    expect(merged.filter((p) => p.t <= endA)).toHaveLength(a.points.length);
    expect(findOverlaps([a, b])).toEqual([{ winner: 0, loser: 1, range: [START + 300, endA] }]);
  });

  test('日本時間の日付で分ける', () => {
    const at = (t: number) => ({ lat: 36, lon: 138, z: 0, t });
    const midnight = START + 15 * 3600;
    const days = splitDays([at(midnight - 1), at(midnight), at(midnight)]);
    expect([...days].map(([k, p]) => [k, p.length])).toEqual([
      ['2026-01-10', 1],
      ['2026-01-11', 1],
    ]);
  });
});

test('全体表示は日ごとの合計になり、再生は休憩や日の区切りで止まらない', () => {
  const one = analyse(new Skier().lift().run().wait(30, 5).lift().run().points);
  const two = analyse(day({ start: START + 86400 }).points);
  const trip = combineDays([
    { date: '2026-01-10', log: one },
    { date: '2026-01-11', log: two },
  ]);
  expect(trip.summary.lifts).toBe(5);
  expect(trip.summary.total).toBeCloseTo(one.summary.total + two.summary.total);
  expect(trip.groups.map((g) => g.runCount)).toEqual([2, 3]);
  // 日と日の間の移動は、距離に含めない。座標系を直す分の、わずかな差はある。
  expect(distances(trip).at(-1)).toBeCloseTo(trip.summary.total, 0);
  const timeline = buildTimeline(trip);
  for (let i = 1; i < timeline.play.length; i++) {
    const [p, q] = [trip.points[i - 1], trip.points[i]];
    const step = timeline.play[i] - timeline.play[i - 1];
    // リフトでは実時間どおりに進み、止まっている間は縮める。
    if (p.k === Kind.lift) expect(step).toBeCloseTo(q.t - p.t);
    else if (p.x === q.x && p.y === q.y) expect(step).toBeLessThanOrEqual(6);
  }
  expect(headAt(trip, timeline, timeline.playEnd).index).toBe(trip.points.length - 1);
  expect(headAt(trip, timeline, 0).index).toBe(0);

  // 縮めた停止の間も、日と日の間も、記録の時刻に戻る。
  const last = trip.points.findIndex((q) => q.k === Kind.dayBreak);
  timeline.play.forEach((u, i) => expect(timeAt(trip, timeline, u)).toBeCloseTo(trip.points[i].t));
  expect(timeAt(trip, timeline, timeline.play[last] + 0.5)).toBe(trip.points[last].t);
});

test('宿での記録の方が長くても、座標の原点はスキー場の中になる', () => {
  const { points } = day().drive().wait(600);
  const { lat0, lon0 } = analyse(points);
  const near = analyse(day().points);
  // 宿は、スキー場から緯度・経度とも 0.17 度以上離れている。
  expect(Math.abs(lat0 - near.lat0)).toBeLessThan(0.01);
  expect(Math.abs(lon0 - near.lon0)).toBeLessThan(0.01);
});

import { expect, test } from 'vitest';
import { Kind, type Log } from '@/core/index.ts';
import { between, followPath, overview, type Sample, smooth, travelShot } from './cameraPath.ts';
import { DEFAULT_OPTIONS, isValid, sizeOf } from './options.ts';
import { schedule } from './schedule.ts';

const FPS = 30;

/** 北向きの斜面を、速く上り下りする動き */
const zigzag: Sample[] = Array.from({ length: 300 }, (_, i) => {
  const y = Math.abs(((i / 30) % 2) - 1) * 1000;
  // 途中で、傾きの向きが急に変わる所を通る。
  return { x: 0, y, z: 1500 - y * 0.3, east: y > 800 ? 0.4 : -0.1, north: 0.4 };
});

test('縦横比と横幅から、偶数の大きさにする', () => {
  expect(sizeOf({ shape: 'square', width: 1080 })).toEqual({ width: 1080, height: 1080 });
  expect(sizeOf({ shape: 'portrait', width: 1080 })).toEqual({ width: 1080, height: 1920 });
  expect(sizeOf({ shape: 'landscape', width: 1280 })).toEqual({ width: 1280, height: 720 });
  const odd = sizeOf({ shape: 'landscape', width: 333 });
  expect([odd.width % 2, odd.height % 2]).toEqual([0, 0]);
});

test('空の入力や範囲の外の値を受け付けない', () => {
  expect(isValid(DEFAULT_OPTIONS)).toBe(true);
  expect(isValid({ ...DEFAULT_OPTIONS, width: '' as unknown as number })).toBe(false);
  expect(isValid({ ...DEFAULT_OPTIONS, seconds: 1 })).toBe(false);
});

test('平均しても、変わらない値はそのまま', () => {
  for (const v of smooth(Array(50).fill(7), 5)) expect(v).toBeCloseTo(7);
});

test('カメラは急に回らず、現在位置を画面に入れ続ける', () => {
  const shots = followPath(zigzag, FPS);
  shots.forEach((s, i) => {
    const { x, y, z } = zigzag[i];
    expect(Math.hypot(x - s.center.x, y - s.center.y, z - s.center.z)).toBeLessThan(s.radius);
    // 1 秒に 30 度より速くは回らない。
    if (i) expect(Math.abs(s.yaw - shots[i - 1].yaw) * FPS).toBeLessThan(Math.PI / 6);
  });
});

test('斜面の低い側の、少し横から見る', () => {
  // 北へ下る斜面は、北(向きでは π)から見る。
  const { yaw } = overview(zigzag.map((s) => ({ ...s, east: 0 })));
  const off = Math.abs(Math.abs(yaw) - Math.PI);
  expect(off).toBeGreaterThan(0.1);
  expect(off).toBeLessThan(Math.PI / 4);
});

test('全体へは、近い方へ回って移る', () => {
  const shot = overview(zigzag);
  const mid = between({ ...shot, yaw: 3 }, { ...shot, yaw: -3 }, 0.5);
  expect(mid.yaw).toBeCloseTo(Math.PI);
});

test('前の日を終わりまで見せてから、次の日へ移る', () => {
  // 1 日目は 0〜100 秒、2 日目は 101〜401 秒
  const points = [Kind.run, Kind.dayBreak, Kind.run, Kind.dayBreak].map((k) => ({ k }));
  const moments = schedule({ points } as unknown as Log, { play: [0, 100, 101, 401] }, 600, FPS);
  expect(moments).toHaveLength(600);
  const first = moments.findIndex((m) => m.travel !== null);
  const last = moments.findLastIndex((m) => m.travel !== null);
  expect(moments[first - 1]).toEqual({ position: 100, day: 0, travel: null });
  expect(moments[last + 1]).toEqual({ position: 101, day: 1, travel: null });
  // 移動の間は、再生を進めない。
  for (const m of moments.slice(first, last + 1)) expect([100, 101]).toContain(m.position);
  expect(moments.at(-1)!.position).toBe(401);
});

test('日数が多く短い動画でも、コマの数を守り、どの日も見せる', () => {
  const points = Array.from({ length: 40 }, (_, i) => ({ k: i % 2 ? Kind.dayBreak : Kind.run }));
  const play = points.map((_, i) => i * 10);
  const moments = schedule({ points } as unknown as Log, { play }, 120, FPS);
  expect(moments).toHaveLength(120);
  const shown = new Set(moments.filter((m) => m.travel === null).map((m) => m.day));
  expect(shown.size).toBe(20);
});

test('移動のカメラは、前の日の終わりから次の日の始まりへつながる', () => {
  const a = { ...overview(zigzag), radius: 400 };
  const b = { ...a, center: { x: 20000, y: 0, z: 1200 }, radius: 600 };
  expect(travelShot(a, b, 0).center).toEqual(a.center);
  expect(travelShot(a, b, 0).radius).toBeCloseTo(400);
  expect(travelShot(a, b, 1).radius).toBeCloseTo(600);
  expect(travelShot(a, b, 0.5).radius).toBeGreaterThan(10000);
});

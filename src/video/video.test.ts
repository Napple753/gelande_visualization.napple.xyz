import { expect, test } from 'vitest';
import { between, followPath, overview, type Sample, smooth } from './cameraPath.ts';
import { DEFAULT_OPTIONS, isValid, sizeOf } from './options.ts';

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

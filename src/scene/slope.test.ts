import { expect, test } from 'vitest';
import { Kind, type Log } from '@/core/index.ts';
import type { Terrain } from '@/terrain/terrain.ts';
import { slopeGuide, turnTo } from './slope.ts';

/** x < 0 では西へ、x > 0 では東へ下る尾根 */
const size = 41;
const terrain = {
  x0: -2000,
  x1: 2000,
  y0: -2000,
  y1: 2000,
  nx: size,
  ny: size,
  h: Float32Array.from({ length: size * size }, (_, n) => 2000 - Math.abs((n % size) - 20) * 40),
  lowest: 1200,
  span: 4000,
} as Terrain;

/** 1 日目は東の斜面だけ、2 日目は西の斜面だけを動く。 */
const points = [500, 1500, -500, -1500].map((x, i) => ({
  x,
  y: 0,
  z: 1500,
  k: i % 2 ? Kind.dayBreak : Kind.run,
}));
const log = { points } as unknown as Log;
const guide = slopeGuide(terrain, log, { play: [0, 1000, 1001, 2001] } as never);
/** 東(向きでは π/2)からの、最も近い回り方でのずれ */
const fromEast = (yaw: number) => Math.abs(turnTo(0, yaw - Math.PI / 2));

test('下っている側から見る', () => {
  expect(fromEast(guide.around(500, 100).yaw)).toBeLessThan(Math.PI / 4);
  expect(fromEast(guide.around(1500, 100).yaw)).toBeGreaterThan(Math.PI / 2);
  expect(fromEast(guide.overall(0, 1).yaw)).toBeLessThan(Math.PI / 4);
});

test('日の変わり目では、隣の日の斜面を混ぜない', () => {
  expect(guide.around(1000, 500).yaw).toBeCloseTo(guide.around(500, 100).yaw);
  expect(guide.around(1001, 500).yaw).toBeCloseTo(guide.around(1500, 100).yaw);
});

test('見下ろす角度は、寝すぎも立ちすぎもしない', () => {
  const { pitch } = guide.around(500, 100);
  expect(pitch).toBeGreaterThan(0.5);
  expect(pitch).toBeLessThan(1);
});

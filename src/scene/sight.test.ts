import { expect, test } from 'vitest';
import type { Terrain } from '@/terrain/terrain.ts';
import { sight } from './sight.ts';

/** x = 0 に、南北に伸びる高さ 500 m の尾根がある。 */
const size = 41;
const terrain = {
  x0: -2000,
  x1: 2000,
  y0: -2000,
  y1: 2000,
  nx: size,
  ny: size,
  h: Float32Array.from({ length: size * size }, (_, n) =>
    Math.max(0, 500 - Math.abs((n % size) - 20) * 100)
  ),
  lowest: 0,
  span: 4000,
} as Terrain;
const { behind, clearance } = sight(terrain);
const at = (x: number) => ({ x, y: 15, z: 0 });
const east = { x: 6000, y: 1500, z: 0 };

test('尾根の向こう側だけを、隠れているとみなす', () => {
  expect(behind([at(-800)], east)).toBe(true);
  expect(behind([at(800)], east)).toBe(false);
  // 真上に近い所からは、向こう側も見える。
  expect(behind([at(-800)], { x: 500, y: 9000, z: 0 })).toBe(false);
});

test('隠している尾根までの距離を測る', () => {
  const near = clearance(at(-800), east);
  const far = clearance(at(-1500), east);
  expect(near).toBeGreaterThan(200);
  expect(near).toBeLessThan(500);
  expect(far - near).toBeGreaterThan(500);
  expect(clearance(at(800), east)).toBe(Infinity);
});

test('8 割が隠れるまでは、隠れたとみなさない', () => {
  const spots = (hidden: number) =>
    Array.from({ length: 10 }, (_, i) => at(i < hidden ? -800 : 800));
  expect(behind(spots(7), east)).toBe(false);
  expect(behind(spots(8), east)).toBe(true);
});

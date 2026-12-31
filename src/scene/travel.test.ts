import { expect, test } from 'vitest';
import { nightShade, travelCamera } from './travel.ts';

const zooms = { from: 60, wide: 1, to: 50 };

test('前の場所から始まり、途中で両方が見えるまで引き、次の場所で終わる', () => {
  expect(travelCamera(0, zooms)).toEqual({ shift: 0, zoom: 60 });
  const middle = travelCamera(0.5, zooms);
  expect(middle.shift).toBeCloseTo(0.5);
  expect(middle.zoom).toBeCloseTo(1);
  expect(travelCamera(1, zooms)).toEqual({ shift: 1, zoom: 50 });
});

test('途中で飛ばずに動く', () => {
  let last = travelCamera(0, zooms);
  for (let i = 1; i <= 180; i++) {
    const now = travelCamera(i / 180, zooms);
    expect(now.shift - last.shift).toBeLessThan(0.02);
    expect(Math.abs(Math.log(now.zoom / last.zoom))).toBeLessThan(0.12);
    last = now;
  }
});

test('近い場所へ移るときは、必要以上に引かない', () => {
  expect(travelCamera(0.5, { from: 2, wide: 5, to: 2 }).zoom).toBe(2);
});

test('日の間は途中が最も暗く、始まりと終わりでは暗くしない', () => {
  expect(nightShade(0)).toBe(0);
  expect(nightShade(1)).toBe(0);
  expect(nightShade(0.5)).toBeGreaterThan(nightShade(0.1));
  expect(nightShade(0.5)).toBeLessThan(0.7);
});

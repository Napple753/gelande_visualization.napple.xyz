import { expect, test } from 'vitest';
import { sunAzimuth } from './sun.ts';

/** 日本時間での太陽の方位(度) */
const at = (month: number, day: number, hour: number, minute = 0) =>
  (sunAzimuth(Date.UTC(2026, month - 1, day, hour - 9, minute) / 1000, 36.5, 138.5) * 180) /
  Math.PI;

test('太陽は、午前は南東、正午ごろは真南、午後は南西にある', () => {
  // 東経 138.5 度の 1 月 10 日の南中は、11 時 53 分ごろ。
  expect(Math.abs(at(1, 10, 11, 53) - 180)).toBeLessThan(1);
  expect(at(1, 10, 9)).toBeGreaterThan(130);
  expect(at(1, 10, 9)).toBeLessThan(145);
  expect(at(1, 10, 15)).toBeGreaterThan(215);
  expect(at(1, 10, 15)).toBeLessThan(230);
});

test('夜は、日の入りや日の出のころの方位に留め、北からは照らさない', () => {
  expect(at(1, 10, 20)).toBeCloseTo(at(1, 10, 23), 0);
  for (let hour = 0; hour < 24; hour++) {
    expect(at(1, 10, hour)).toBeGreaterThan(110);
    expect(at(1, 10, hour)).toBeLessThan(250);
  }
});

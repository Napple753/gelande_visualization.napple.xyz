import { expect, test } from 'vitest';
import type { Log } from '@/core/index.ts';
import { nightShade } from './night.ts';

const place = { lat0: 36.5, lon0: 138.5 } as Log;
/** 1 月 10 日の日本時間での暗さ。この場所の日の出は 6 時 57 分ごろ、日の入りは 16 時 50 分ごろ。 */
const at = (hour: number, minute = 0, travel: number | null = null) =>
  nightShade(Date.UTC(2026, 0, 10, hour - 9, minute) / 1000, place, travel);

test('日の出から日の入りまでは暗くしない', () => {
  expect(at(7, 5)).toBe(0);
  expect(at(12)).toBe(0);
  expect(at(16, 40)).toBe(0);
});

test('日の入りの後は少しずつ暗くし、夜は同じ暗さを保つ', () => {
  expect(at(17, 5)).toBeGreaterThan(0);
  expect(at(17, 20)).toBeGreaterThan(at(17, 5));
  expect(at(19)).toBe(at(22));
  expect(at(6, 40)).toBeLessThan(at(6, 15));
  // 地形と軌跡が読める明るさを残す。
  expect(at(22)).toBeLessThan(0.7);
});

test('次の日へ移る間は、昼の時刻でも途中を暗くする', () => {
  expect(at(12, 0, 0)).toBe(0);
  expect(at(12, 0, 0.5)).toBe(at(22));
  // 夜に終わった日から移っても、明るさは跳ばない。
  expect(at(22, 0, 0)).toBe(at(22));
});

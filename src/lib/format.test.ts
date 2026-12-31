import { expect, test } from 'vitest';
import { dateTime } from './format.ts';

test('日時は日本時間で、桁をそろえて秒まで書く', () => {
  expect(dateTime(Date.UTC(2026, 11, 31, 15, 5, 9) / 1000 + 0.9)).toBe('2027/01/01 00:05:09');
});

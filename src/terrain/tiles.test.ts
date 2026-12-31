import { expect, test } from 'vitest';
import { decodeElevation } from './tiles.ts';

test('標高タイルの色を標高に直す', () => {
  expect(decodeElevation(0, 0, 0)).toBe(0);
  expect(decodeElevation(1, 134, 160)).toBe(1000);
  expect(decodeElevation(255, 255, 156)).toBe(-1);
  expect(decodeElevation(128, 0, 0)).toBeNaN();
});

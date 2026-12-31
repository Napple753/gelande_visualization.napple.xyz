import { expect, test } from 'vitest';
import type { Terrain } from '@/terrain/terrain.ts';
import { clipLine } from './roadLines.ts';
import { groundHeight, ribbon, roadLevel } from './roadMesh.ts';

const box = { x0: 0, x1: 100, y0: 0, y1: 100 };

test('道路を地形の範囲で切る', () => {
  const line = [
    { x: -50, y: 50 },
    { x: 50, y: 50 },
    { x: 50, y: 150 },
    { x: 80, y: 150 },
    { x: 80, y: 50 },
  ];
  expect(clipLine(line, box)).toEqual([
    [
      { x: 0, y: 50 },
      { x: 50, y: 50 },
      { x: 50, y: 100 },
    ],
    [
      { x: 80, y: 100 },
      { x: 80, y: 50 },
    ],
  ]);
  expect(
    clipLine(
      [
        { x: -10, y: 0 },
        { x: -10, y: 90 },
      ],
      box
    )
  ).toEqual([]);
});

test('帯は、直角に曲がっても同じ幅を保つ', () => {
  const sides = ribbon(
    [
      { x: 0, y: 0 },
      { x: 20, y: 0 },
      { x: 20, y: 20 },
    ],
    4,
    100
  );
  expect(sides).toHaveLength(3);
  const [left, right] = sides[1];
  expect([left.x, left.y, right.x, right.y].map((v) => +v.toFixed(6))).toEqual([18, 2, 22, -2]);
  // 長い区間は区切る。
  expect(
    ribbon(
      [
        { x: 0, y: 0 },
        { x: 100, y: 0 },
      ],
      4,
      10
    )
  ).toHaveLength(11);
});

test('地面の高さは、三角形に分けた面の上になる', () => {
  const t = { ...box, nx: 2, ny: 2, h: Float32Array.of(0, 10, 20, 100) } as Terrain;
  expect(groundHeight(t, { x: 0, y: 100 })).toBeCloseTo(0);
  // 北東と南西を結ぶ対角線の上
  expect(groundHeight(t, { x: 50, y: 50 })).toBeCloseTo(15, 0);
  expect(groundHeight(t, { x: 75, y: 25 })).toBeCloseTo(57.5, 0);
});

test('寄るほど細い帯を選び、実際の幅になったらそれ以上は変えない', () => {
  const layers = [{ meters: 13, pixels: 2 }];
  expect(roadLevel(layers, 100)).toBeGreaterThan(roadLevel(layers, 20));
  expect(roadLevel(layers, 1)).toBe(roadLevel(layers, 0.1));
});

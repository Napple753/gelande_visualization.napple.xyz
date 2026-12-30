import { expect, test } from 'vitest';
import { analyse, type Log } from '@/core/index.ts';
import { Skier } from '@/core/simulate.ts';
import { type CourseData, type LatLon, pack, unpack } from './format.ts';
import { buildOverlay, matchLifts, resortName } from './overlay.ts';

const log: Log = analyse(new Skier().wait(1).lift().run().lift().run().points);
const at = (x: number, y: number): LatLon => [
  36.5 + y / 111195,
  138.5 + x / 111195 / Math.cos((36.5 * Math.PI) / 180),
];
const square = (x: number, y: number, r: number) =>
  pack([at(x - r, y - r), at(x + r, y - r), at(x + r, y + r), at(x - r, y + r)]);
const data: CourseData = {
  date: '',
  license: '',
  lifts: [
    ['第1', pack([at(0, 0), at(0, 1000)])],
    ['遠い', pack([at(50000, 0), at(50000, 1000)])],
  ],
  lines: [pack([at(100, 0), at(100, 900)]), pack([at(50000, 0), at(50000, 900)])],
  polygons: [],
  resorts: [
    ['ここ', square(0, 500, 800)],
    ['となり', square(3000, 500, 800)],
  ],
};

test('座標を約 1 m の精度で詰めて戻せる', () => {
  const [[lat, lon]] = unpack(pack([[36.123456, 138.654321]]));
  expect(lat).toBeCloseTo(36.12346, 5);
  expect(lon).toBeCloseTo(138.65432, 5);
});

test('周辺のコースとリフトだけを取り出す', () => {
  const area = { x0: -3000, x1: 3000, y0: -3000, y1: 3000 };
  const overlay = buildOverlay(data, log, area)!;
  expect(overlay.lifts.map((l) => l.name)).toEqual(['第1']);
  expect(overlay.lines).toHaveLength(1);
  expect(buildOverlay({ ...data, lifts: [], lines: [] }, log, area)).toBeNull();
});

test('並んだリフトを、近い組から 1 対 1 で対応づける', () => {
  const lift = (x: number): [{ x: number; y: number }, { x: number; y: number }] => [
    { x, y: 0 },
    { x, y: 1000 },
  ];
  const [a, b] = lift(18);
  // 向きが逆に登録されていても対応づく。
  expect([...matchLifts([lift(0), lift(20)], [[b, a], lift(-30), lift(900)])]).toEqual([
    [1, 0],
    [0, 1],
  ]);
});

test('乗ったリフトを含むスキー場の名前を選ぶ', () => {
  expect(resortName(data, log)).toBe('ここ');
});

import { expect, test } from 'vitest';
import { analyse, type Log } from '@/core/index.ts';
import { Skier } from '@/core/simulate.ts';
import { type CourseData, type LatLon, pack, unpack } from './format.ts';
import { buildOverlay, matchLifts, resortName, roadLabels } from './overlay.ts';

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

test('範囲より広い湖も取り出し、離れた駐車場は除く', () => {
  const area = { x0: -300, x1: 300, y0: -300, y1: 300 };
  const areas = { water: [[square(0, 0, 5000)]], parking: [[square(50000, 0, 50)]] };
  const overlay = buildOverlay({ ...data, ...areas }, log, area)!;
  expect(overlay.water).toHaveLength(1);
  expect(overlay.parking).toHaveLength(0);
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

test('道路の名前は、範囲の中を長く通る順に、道の途中に置く', () => {
  const area = { x0: 0, x1: 1000, y0: 0, y1: 1000 };
  const road = (name: string, ...xs: number[]) => ({
    level: 0 as const,
    name,
    points: xs.map((x) => ({ x, y: 500 })),
  });
  const roads = [road('短', 400, 500), road('長', 100, 300, 900), road('', 0, 1000)];
  const labels = roadLabels([...roads, road('外', 2000, 3000)], area);
  expect(labels.map((l) => l.name)).toEqual(['長', '短']);
  expect(labels[0].place).toEqual({ x: 600, y: 500 });
  expect(roadLabels(roads, area, 1)).toHaveLength(1);
});

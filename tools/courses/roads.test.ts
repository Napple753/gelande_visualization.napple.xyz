import assert from 'node:assert/strict';
import { test } from 'node:test';
import { type LatLon, pack, RoadLevel, unpack } from '../../src/courses/format.ts';
import type { OsmElement } from './convert.ts';
import { clip, convertRoads, joinLines, skiPlaces } from './roads.ts';

const at = (north: number, east: number): LatLon => [36 + north / 1000, 138 + east / 1000];
const road = (tags: Record<string, string>, points: LatLon[]): OsmElement => ({
  type: 'way',
  tags,
  geometry: points.map(([lat, lon]) => ({ lat, lon })),
});

test('端がつながる線を、向きが違っても 1 本にまとめる', () => {
  const [a, b, c, d] = [at(0, 0), at(1, 0), at(2, 0), at(3, 0)];
  const joined = joinLines([
    [c, b],
    [a, b],
    [c, d],
  ]);
  assert.equal(joined.length, 1);
  assert.deepEqual(new Set(joined[0].map(String)), new Set([a, b, c, d].map(String)));
});

test('分かれ道と輪の道では、まとめずに残す', () => {
  const [o, a, b, c] = [at(0, 0), at(1, 0), at(0, 1), at(-1, 0)];
  const fork = [a, b, c].map((p) => [o, p]);
  assert.equal(joinLines(fork).length, 3);
  assert.equal(
    joinLines([
      [a, o],
      [o, b, c, o],
    ]).length,
    2
  );
  assert.equal(
    joinLines([
      [a, b],
      [b, a],
    ]).length,
    1
  );
});

test('範囲の外を通る部分で線を切る', () => {
  const line = [0, 1, 2, 3, 4, 5, 6].map((n) => at(n, 0));
  const parts = clip(line, ([lat]) => lat < 36.0005 || lat > 36.0055);
  assert.deepEqual(parts, [line.slice(0, 2), line.slice(5)]);
});

test('スキー場の近くの道路を、種類と名前を付けて残す', () => {
  const line = [at(0, 0), at(1, 0)];
  const far = [at(500, 0), at(501, 0)];
  const { roads } = convertRoads(
    [
      road({ highway: 'unclassified', name: '村道' }, line),
      road({ highway: 'trunk', ref: '148', name: '千国街道' }, line),
      road({ highway: 'trunk', ref: '148', tunnel: 'yes' }, line),
      road({ highway: 'tertiary' }, far),
    ],
    [at(0, 0)],
    ''
  );
  assert.deepEqual(
    roads.map(([level, name]) => [level, name]),
    [
      [RoadLevel.major, '国道148号'],
      [RoadLevel.minor, ''],
    ]
  );
  assert.deepEqual(unpack(roads[0][2]), line);
});

test('コースから離れた市街地のロープウェイは、スキー場として数えない', () => {
  const places = skiPlaces({
    date: '',
    license: '',
    lifts: [
      ['ゲレンデ', pack([at(0, 1), at(5, 1)])],
      ['市街地', pack([at(300, 0), at(301, 0)])],
    ],
    lines: [pack([at(0, 0), at(5, 0)])],
    polygons: [],
    resorts: [],
  });
  assert.equal(places.length, 4);
});

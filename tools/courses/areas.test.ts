import assert from 'node:assert/strict';
import { test } from 'node:test';
import { type CourseData, type LatLon, pack, unpack } from '../../src/courses/format.ts';
import { areaOf, convertAreas } from './areas.ts';
import type { OsmElement } from './convert.ts';

const at = (north: number, east: number): LatLon => [36 + north / 1000, 138 + east / 1000];
/** 1 辺が約 100 m × size の四角 */
const square = (north: number, east: number, size = 1): LatLon[] => [
  at(north, east),
  at(north + size, east),
  at(north + size, east + size),
  at(north, east + size),
  at(north, east),
];
const geometry = (points: LatLon[]) => points.map(([lat, lon]) => ({ lat, lon }));
const way = (tags: Record<string, string>, points: LatLon[]): OsmElement => ({
  type: 'way',
  tags,
  geometry: geometry(points),
});
const courses: CourseData = {
  date: '',
  license: '',
  lifts: [],
  lines: [pack([at(0, 0), at(5, 0)])],
  polygons: [],
  resorts: [],
};
const convert = (...elements: OsmElement[]) => convertAreas(elements, courses, '');

test('スキー場の近くの、湖と駐車場だけを残す', () => {
  const lake = { natural: 'water', water: 'lake' };
  const parking = { amenity: 'parking' };
  const { water, parking: lots } = convert(
    way(lake, square(1, 1)),
    way({ natural: 'water' }, square(3, 1)),
    way(lake, square(500, 0)),
    way(lake, square(1, 3, 0.1)),
    way({ natural: 'water', water: 'river' }, square(1, 5)),
    way(parking, square(2, 2)),
    way({ ...parking, access: 'private' }, square(2, 4)),
    way({ ...parking, parking: 'underground' }, square(2, 6))
  );
  assert.equal(water.length, 2);
  assert.equal(lots.length, 1);
  assert.deepEqual(unpack(water[0][0]), square(1, 1));
});

test('分かれて登録された岸をつなぎ、島を抜けた所として残す', () => {
  const [a, b, c, d] = square(0, 0, 5);
  const member = (role: string, points: LatLon[]) => ({ role, geometry: geometry(points) });
  const { water } = convert({
    type: 'relation',
    tags: { natural: 'water' },
    members: [
      member('outer', [a, b, c]),
      member('outer', [a, d, c]),
      member('inner', square(2, 2)),
    ],
  });
  assert.equal(water.length, 1);
  const [shore, island] = water[0].map(unpack);
  assert.ok(Math.abs(areaOf(shore) / areaOf(square(0, 0, 5)) - 1) < 0.01);
  assert.ok(Math.abs(areaOf(island) / areaOf(square(2, 2)) - 1) < 0.01);
});

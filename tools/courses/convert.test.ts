import assert from 'node:assert/strict';
import { test } from 'node:test';
import { type LatLon, unpack } from '../../src/courses/format.ts';
import { convert, type OsmElement, simplify } from './convert.ts';

const way = (tags: Record<string, string>, points: LatLon[]): OsmElement => ({
  type: 'way',
  tags,
  geometry: points.map(([lat, lon]) => ({ lat, lon })),
});
const LINE: LatLon[] = [
  [36, 138],
  [36.005, 138],
  [36.01, 138.00002],
];

test('リフトは両端だけを残し、日本語の名前を優先する', () => {
  const { lifts } = convert(
    [way({ aerialway: 'chair_lift', name: 'First', 'name:ja': '第1' }, LINE)],
    ''
  );
  assert.equal(lifts.length, 1);
  assert.equal(lifts[0][0], '第1');
  assert.deepEqual(unpack(lifts[0][1]), [LINE[0], LINE[2]]);
});

test('駅・荷物用・廃止されたものを除く', () => {
  const { lifts, lines } = convert(
    [
      way({ aerialway: 'station' }, LINE),
      way({ aerialway: 'goods' }, LINE),
      way({ aerialway: 'chair_lift', abandoned: 'yes' }, LINE),
      way({ 'piste:type': 'downhill', disused: 'yes' }, LINE),
      way({ 'piste:type': 'downhill', abandoned: 'no' }, LINE),
    ],
    ''
  );
  assert.equal(lifts.length, 0);
  assert.equal(lines.length, 1);
});

test('範囲のコースと、relation の外側の線を分けて読む', () => {
  const geometry = LINE.map(([lat, lon]) => ({ lat, lon }));
  const { polygons, resorts } = convert(
    [
      way({ 'piste:type': 'downhill', area: 'yes' }, LINE),
      {
        type: 'relation',
        tags: { landuse: 'winter_sports', name: 'スキー場' },
        members: [
          { role: 'outer', geometry },
          { role: 'inner', geometry },
        ],
      },
    ],
    ''
  );
  assert.equal(polygons.length, 1);
  assert.equal(resorts.length, 1);
});

test('間引いても、曲がり角は残る', () => {
  const corner: LatLon[] = [
    [36, 138],
    [36.001, 138],
    [36.002, 138],
    [36.002, 138.002],
  ];
  assert.deepEqual(simplify(corner, 3), [corner[0], corner[2], corner[3]]);
});

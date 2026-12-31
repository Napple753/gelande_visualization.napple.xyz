import { expect, test } from 'vitest';
import type { Log } from '@/core/index.ts';
import { fitTracks, resultValues, SIDE, textRows } from './layout.ts';

const corners = [
  { x: -400, y: 100 },
  { x: 1600, y: 2100 },
];

test.each([
  ['スクエア', { width: 480, height: 480 }],
  ['縦長', { width: 480, height: 853 }],
  ['横長', { width: 853, height: 480 }],
])('%sで、軌跡がロゴと文字の間に収まる', (_, size) => {
  const { center, scale, area } = fitTracks(corners, size);
  for (const { x, y } of corners) {
    const at = [size.width / 2 + (x - center.x) * scale, size.height / 2 - (y - center.y) * scale];
    expect(at[0]).toBeGreaterThanOrEqual(SIDE - 0.01);
    expect(at[0]).toBeLessThanOrEqual(size.width - SIDE + 0.01);
    expect(at[1]).toBeGreaterThan(46);
    expect(at[1]).toBeLessThan(textRows(size).date - 14);
  }
  // 地形を読む範囲は、画像の縦横比と同じ。
  expect((area.x1 - area.x0) / (area.y1 - area.y0)).toBeCloseTo(size.width / size.height);
});

test('複数日の滑走の本数は、各日の合計にする', () => {
  const summary = {
    total: 24210,
    run: 0,
    drop: 2971,
    moving: 5400,
    riding: 0,
    lifts: 12,
    maxSpeed: 52.46,
    zMin: 0,
    zMax: 0,
  };
  const trip = { kind: 'trip', summary, groups: [{ runCount: 4 }, { runCount: 7 }] };
  expect(resultValues(trip as unknown as Log).map(({ value, unit }) => `${value} ${unit}`)).toEqual(
    ['24.2 km', '52.5 km/h', '12 本', '2,971 m', '11 本', '90 分']
  );
});

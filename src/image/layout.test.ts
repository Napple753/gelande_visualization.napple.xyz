import { expect, test } from 'vitest';
import type { Log } from '@/core/index.ts';
import { scaleOf } from '@/scene/scale.ts';
import { fitTracks, resultValues, SIDE, textRows } from './layout.ts';

const SIZES = [
  ['スクエア', { width: 480, height: 480 }],
  ['縦長', { width: 480, height: 853 }],
  ['横長', { width: 853, height: 480 }],
] as const;
/** 北西から南東へ、北東から南西へ下る線 */
const westHigh = [0, 1, 2, 3, 4].map((i) => ({ x: i * 500, y: 2100 - i * 500 }));
const eastHigh = westHigh.map(({ x, y }) => ({ x: 2000 - x, y }));

type Points = typeof westHigh;
type Size = (typeof SIZES)[number][1];
const layout = (points: Points, size: Size) => {
  const { center, scale, area } = fitTracks(points, size);
  const screen = points.map(({ x, y }) => ({
    x: size.width / 2 + (x - center.x) * scale,
    y: size.height / 2 - (y - center.y) * scale,
  }));
  return { screen, area, scale, bar: scaleOf((pixels) => pixels / scale).width };
};

test.each(SIZES)('%sで、軌跡が文字にもロゴにも縮尺にも重ならずに収まる', (_, size) => {
  for (const points of [westHigh, eastHigh]) {
    const { screen, area, bar } = layout(points, size);
    for (const { x, y } of screen) {
      expect(x).toBeGreaterThanOrEqual(SIDE - 0.01);
      expect(x).toBeLessThanOrEqual(size.width - SIDE + 0.01);
      expect(y).toBeGreaterThanOrEqual(19.99);
      expect(y).toBeLessThan(textRows(size).date - 14);
      expect(y < 37 && (x < 152 || x > size.width - SIDE - bar)).toBe(false);
    }
    // 地形を読む範囲は、画像の縦横比と同じ。
    expect((area.x1 - area.x0) / (area.y1 - area.y0)).toBeCloseTo(size.width / size.height);
  }
});

/** 中央が高く、両側へ下る線 */
const middleHigh = [0, 1, 2, 3, 4].map((i) => ({ x: i * 500, y: 2100 - Math.abs(i - 2) * 1000 }));

test('ロゴにも縮尺にも重ならなければ、上の端まで使う', () => {
  const size = SIZES[0][1];
  expect(Math.min(...layout(middleHigh, size).screen.map((p) => p.y))).toBeCloseTo(20);
});

test('複数日の滑走の本数は、各日の合計にする', () => {
  const summary = {
    total: 41000,
    run: 24210,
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

// 結果の画像の配置と、載せる値。
import type { Log } from '@/core/index.ts';
import type { Place } from '@/courses/overlay.ts';
import { integer, km } from '@/lib/format.ts';
import type { TerrainArea } from '@/terrain/terrain.ts';

interface Size {
  width: number;
  height: number;
}

/** 数値を 1 段に並べる幅(px)。これより狭ければ 2 段にする。 */
const ONE_ROW = 700;
/** 左右の余白(px) */
export const SIDE = 22;

/** 文字を置く高さ(px)。画像の短い方の辺を 480 px とみなした値。 */
export function textRows({ width, height }: Size) {
  const columns = width >= ONE_ROW ? 6 : 3;
  /** 上の段から順の、数値の高さ */
  const values = columns === 6 ? [height - 30] : [height - 88, height - 30];
  const name = values[0] - 58;
  return { columns, values, name, date: name - 28 };
}

/** 軌跡の全体を、上のロゴと下の文字の間に収める。area は、その縮尺で画像に写る範囲(m)。 */
export function fitTracks(points: Place[], size: Size) {
  const [xs, ys] = [
    [Infinity, -Infinity],
    [Infinity, -Infinity],
  ];
  for (const { x, y } of points) {
    [xs[0], xs[1]] = [Math.min(xs[0], x), Math.max(xs[1], x)];
    [ys[0], ys[1]] = [Math.min(ys[0], y), Math.max(ys[1], y)];
  }
  const { width, height } = size;
  const top = 58;
  const bottom = textRows(size).date - 30;
  /** 1 m あたりの画素数。動いた範囲がごく狭くても、拡大しすぎない。 */
  const scale = Math.min(
    (width - 2 * SIDE) / Math.max(300, xs[1] - xs[0]),
    (bottom - top) / Math.max(300, ys[1] - ys[0])
  );
  const center = {
    x: (xs[0] + xs[1]) / 2,
    y: (ys[0] + ys[1]) / 2 + ((top + bottom) / 2 - height / 2) / scale,
  };
  const [w, h] = [width / 2 / scale, height / 2 / scale];
  const area: TerrainArea = {
    x0: center.x - w,
    x1: center.x + w,
    y0: center.y - h,
    y1: center.y + h,
  };
  return { center, scale, area };
}

/** 載せる値。前の 3 つは、結果の画面で大きく見せているもの。 */
export function resultValues({ kind, groups, summary: s }: Log) {
  const runs = kind === 'trip' ? groups.reduce((n, g) => n + g.runCount, 0) : groups.length;
  return [
    { label: '移動距離', value: km(s.total), unit: 'km' },
    { label: '最高速度', value: s.maxSpeed.toFixed(1), unit: 'km/h' },
    { label: 'リフト', value: String(s.lifts), unit: '本' },
    { label: '滑り降りた標高差', value: integer(s.drop), unit: 'm' },
    { label: '滑走', value: String(runs), unit: '本' },
    { label: '滑走時間', value: String(Math.round(s.moving / 60)), unit: '分' },
  ];
}

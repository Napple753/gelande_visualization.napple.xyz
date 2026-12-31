// 結果の画像の配置と、載せる値。
import type { Log } from '@/core/index.ts';
import type { Place } from '@/courses/overlay.ts';
import { integer, km } from '@/lib/format.ts';
import { scaleOf } from '@/scene/scale.ts';
import type { TerrainArea } from '@/terrain/terrain.ts';

interface Size {
  width: number;
  height: number;
}

/** 数値を 1 段に並べる幅(px)。これより狭ければ 2 段にする。 */
const ONE_ROW = 700;
/** 左右の余白(px) */
export const SIDE = 22;

/** 文字を置く高さ(px)。画像の短い方の辺を 480 px とみなした値。rowCount は、数値の段の数。 */
export function textRows({ width, height }: Size, rowCount = width >= ONE_ROW ? 1 : 2) {
  /** 上の段から順の、数値の高さ */
  const values = rowCount === 1 ? [height - 30] : [height - 88, height - 30];
  const name = values[0] - 58;
  return { values, name, date: name - 28 };
}

/** 左上のロゴと右上の縮尺の、周りの余白を合わせた大きさ(px)。縮尺には、棒の長さが加わる。 */
const CORNER = { left: 164, right: SIDE + 14, bottom: 49 };
/** 上の余白(px) */
const TOP = 20;

/**
 * 軌跡の全体を、下の文字の上に、できるだけ大きく収める。ロゴと縮尺には重ねない。
 * area は、その縮尺で画像に写る範囲(m)。
 */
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
  const bottom = textRows(size).date - 30;

  /** 軌跡を top より下に収める。shift は、右へ寄せる割合(1 で右端、-1 で左端)。 */
  const place = (top: number, shift: number) => {
    /** 1 m あたりの画素数。動いた範囲がごく狭くても、拡大しすぎない。 */
    const scale = Math.min(
      (width - 2 * SIDE) / Math.max(300, xs[1] - xs[0]),
      (bottom - top) / Math.max(300, ys[1] - ys[0])
    );
    const spare = (width - 2 * SIDE - (xs[1] - xs[0]) * scale) / 2;
    const center = {
      x: (xs[0] + xs[1]) / 2 - (spare * shift) / scale,
      y: (ys[0] + ys[1]) / 2 + ((top + bottom) / 2 - height / 2) / scale,
    };
    return { center, scale };
  };
  const clear = ({ center, scale }: ReturnType<typeof place>) => {
    const screen = points.map(({ x, y }) => [
      width / 2 + (x - center.x) * scale,
      height / 2 - (y - center.y) * scale,
    ]);
    const right = width - CORNER.right - scaleOf((pixels) => pixels / scale).width;
    return screen.every(([x, y], i) => {
      // 点の間隔が広いこともあるので、前の点からの線の上も調べる。
      const [px, py] = screen[Math.max(0, i - 1)];
      const steps = Math.max(1, Math.ceil(Math.hypot(x - px, y - py) / 6));
      for (let k = 1; k <= steps; k++) {
        const [u, v] = [px + ((x - px) * k) / steps, py + ((y - py) * k) / steps];
        if (v < CORNER.bottom && (u < CORNER.left || u > right)) return false;
      }
      return true;
    });
  };

  let best = place(CORNER.bottom, 0);
  search: for (let top = TOP; top < CORNER.bottom; top += 2) {
    for (const shift of [0, 0.5, -0.5, 1, -1]) {
      const candidate = place(top, shift);
      if (!clear(candidate)) continue;
      best = candidate;
      break search;
    }
  }

  const { center, scale } = best;
  const [w, h] = [width / 2 / scale, height / 2 / scale];
  const area: TerrainArea = {
    x0: center.x - w,
    x1: center.x + w,
    y0: center.y - h,
    y1: center.y + h,
  };
  return { center, scale, area };
}

/** 載せる値。距離は、リフトや徒歩を含まない滑走の分だけにする。 */
export function resultValues({ kind, groups, summary: s }: Log) {
  const runs = kind === 'trip' ? groups.reduce((n, g) => n + g.runCount, 0) : groups.length;
  return [
    { label: '滑走距離', value: km(s.run), unit: 'km' },
    { label: '最高速度', value: s.maxSpeed.toFixed(1), unit: 'km/h' },
    { label: 'リフト', value: String(s.lifts), unit: '本' },
    { label: '滑り降りた標高差', value: integer(s.drop), unit: 'm' },
    { label: '滑走', value: String(runs), unit: '本' },
    { label: '滑走時間', value: String(Math.round(s.moving / 60)), unit: '分' },
  ];
}

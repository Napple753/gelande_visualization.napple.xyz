export type Shape = 'square' | 'portrait' | 'landscape';

export interface VideoOptions {
  shape: Shape;
  /** 横幅(px) */
  width: number;
  /** 長さ(秒) */
  seconds: number;
  /** 真上から見た図にする */
  flat: boolean;
}

export const SHAPES: { value: Shape; label: string }[] = [
  { value: 'square', label: 'スクエア' },
  { value: 'portrait', label: '縦長' },
  { value: 'landscape', label: '横長' },
];

/** 縦 ÷ 横 */
const RATIO: Record<Shape, number> = { square: 1, portrait: 16 / 9, landscape: 9 / 16 };

export const WIDTH = { min: 320, max: 3840, step: 2 };
export const SECONDS = { min: 5, max: 180, step: 1 };
export const DEFAULT_OPTIONS: VideoOptions = {
  shape: 'square',
  width: 1080,
  seconds: 30,
  flat: false,
};

/** 動画の大きさ(px)。H.264 は偶数の辺しか扱えない。 */
export function sizeOf({ shape, width }: Pick<VideoOptions, 'shape' | 'width'>) {
  const even = (v: number) => Math.round(v / 2) * 2;
  return { width: even(width), height: even(width * RATIO[shape]) };
}

const within = (v: number, { min, max }: { min: number; max: number }) =>
  Number.isFinite(v) && v >= min && v <= max;

export const isWidth = (width: number) => within(width, WIDTH);

/** 入力した値が、書き出せる範囲にある */
export const isValid = ({ width, seconds }: VideoOptions) =>
  isWidth(width) && within(seconds, SECONDS);

/** 終わりに全体を見せる時間(秒) */
export const endingOf = (seconds: number) => Math.min(3, seconds * 0.2);

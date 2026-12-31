const smoothstep = (v: number) => {
  const f = Math.max(0, Math.min(1, v));
  return f * f * (3 - 2 * f);
};

/** 日の間の夜を表す暗さ(0〜1)。移り始めと終わりで、なめらかに変える。 */
export const nightShade = (progress: number) =>
  0.5 * smoothstep(Math.min(progress, 1 - progress) / 0.3);

/** 離れた場所へ移るときのカメラ。いったん引き、横へ動いてから寄る。 */
export function travelCamera(
  /** 移動の進み(0〜1) */
  progress: number,
  /** 移る前・一番引いたとき・移った後の拡大率 */
  { from, wide, to }: { from: number; wide: number; to: number }
): { shift: number; zoom: number } {
  // 近くで横に速く流れないように、横への移動は引いている間に済ませる。
  const shift = smoothstep((progress - 0.25) / 0.5);
  const near = progress < 0.5 ? from : to;
  const out = smoothstep(Math.min(progress, 1 - progress) / 0.4);
  // 倍率の比で動かすと、引く速さが一定に見える。
  return { shift, zoom: near * (Math.min(near, wide) / near) ** out };
}

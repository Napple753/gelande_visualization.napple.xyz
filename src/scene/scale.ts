/** 縮尺の棒。110 px に収まる、切りのよい長さにする。toMeters は、図の上の長さ(px)を m に直す。 */
export function scaleOf(toMeters: (pixels: number) => number) {
  const max = toMeters(110);
  const unit = 10 ** Math.floor(Math.log10(max));
  const length = ([5, 2].find((n) => n * unit <= max) ?? 1) * unit;
  const text = length >= 1000 ? `${length / 1000} km` : `${length} m`;
  return { text, width: (length / max) * 110 };
}

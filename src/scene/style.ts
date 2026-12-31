/** これ以上の速度の滑走を朱色にする(km/h) */
export const FAST = 40;

/** 地図の下に重なる、再生の操作の高さ(px) */
export const BAR = 84;

/** 線の太さの倍率。徒歩の線と休憩の印は run に合わせる。 */
export interface Widths {
  run: number;
  lift: number;
}

/** 休憩の印の不透明度。下の軌跡が見えるように薄くする。 */
export const STAY_ALPHA = 0.6;

/** 設定の 1 倍に当たる太さ */
const BASE_WIDTH = 0.5;

/** 見た目の設定での倍率を、描くときの倍率に直す。 */
export const lineWidths = (s: { runWidth: number; liftWidth: number }): Widths => ({
  run: s.runWidth * BASE_WIDTH,
  lift: s.liftWidth * BASE_WIDTH,
});

/** 立体の図での、高さの強調 */
export const EXAGGERATION = 1.3;

export const COLOR = {
  run: '#1238c9',
  fast: '#ff4a22',
  lift: '#0a1a5c',
  walk: '#7189dd',
  tower: '#28365f',
  otherTower: '#8794bb',
  roadEdge: '#4a5a8c',
  mainRoad: '#ffd97a',
  road: '#f4f1e6',
};

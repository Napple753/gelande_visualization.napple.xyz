/** これ以上の速度の滑走を朱色にする(km/h) */
export const FAST = 40;

/** 地図の下に重なる、再生の操作の高さ(px) */
export const BAR = 84;

/** 線の太さの倍率。徒歩の線と休憩の印は run に合わせる。 */
export interface Widths {
  run: number;
  lift: number;
}

/** 立体の図で、カメラが見下ろす角度(rad) */
export const PITCH = 0.52;

export const COLOR = {
  run: '#1238c9',
  fast: '#ff4a22',
  lift: '#0a1a5c',
  walk: '#7189dd',
  tower: '#28365f',
  otherTower: '#8794bb',
  station: '#ff5a36',
  roadEdge: '#4a5a8c',
  mainRoad: '#ffd97a',
  road: '#f4f1e6',
};

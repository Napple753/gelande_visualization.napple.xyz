// コースとリフトのデータの形式。作る側(tools/courses)と読む側の両方が使う。
// tools/ は Node で直接実行するので、型を消すだけで動く構文に限る。

export type LatLon = [lat: number, lon: number];

/** 座標は 0.00001 度(約 1 m)単位の整数。2 点目からは、前の点との差。 */
export type Packed = number[];

/** 道路の種類。数が小さいほど主要。 */
export const RoadLevel = { major: 0, middle: 1, minor: 2 } as const;
export type RoadLevel = (typeof RoadLevel)[keyof typeof RoadLevel];

/** 名前は幹線道路だけに付け、無ければ空文字。 */
export type Road = [level: RoadLevel, name: string, line: Packed];

/** スキー場の周辺の道路。コースとは別のファイルに置く。 */
export interface RoadData {
  /** OpenStreetMap のデータの日時 */
  date: string;
  license: string;
  roads: Road[];
}

/** 囲みの線の組。重なった所は抜く(湖の島など)。 */
export type Rings = Packed[];

/** スキー場の周辺の湖と駐車場。コースとは別のファイルに置く。 */
export interface AreaData {
  /** OpenStreetMap のデータの日時 */
  date: string;
  license: string;
  water: Rings[];
  parking: Rings[];
}

export interface CourseData {
  /** OpenStreetMap のデータの日時 */
  date: string;
  license: string;
  /** 乗り場と降り場。名前が無ければ空文字。 */
  lifts: [name: string, ends: Packed][];
  /** コース。線で描かれたもの。 */
  lines: Packed[];
  /** コース。範囲で描かれたもの。 */
  polygons: Packed[];
  /** スキー場の範囲 */
  resorts: [name: string, outline: Packed][];
  /** スキー場の周辺の道路。読み込めなかったときは無い。 */
  roads?: Road[];
  /** スキー場の周辺の湖と駐車場。読み込めなかったときは無い。 */
  water?: Rings[];
  parking?: Rings[];
}

const UNIT = 1e5;

export function pack(points: LatLon[]): Packed {
  const out: Packed = [];
  let prev = [0, 0];
  for (const [lat, lon] of points) {
    const now = [Math.round(lat * UNIT), Math.round(lon * UNIT)];
    out.push(now[0] - prev[0], now[1] - prev[1]);
    prev = now;
  }
  return out;
}

export function unpack(packed: Packed): LatLon[] {
  const out: LatLon[] = [];
  let lat = 0;
  let lon = 0;
  for (let i = 0; i + 1 < packed.length; i += 2) {
    lat += packed[i];
    lon += packed[i + 1];
    out.push([lat / UNIT, lon / UNIT]);
  }
  return out;
}

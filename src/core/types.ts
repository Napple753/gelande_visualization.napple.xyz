/** GPX から読んだ 1 点。t は UNIX 秒、z は標高(m。無ければ NaN)。 */
export interface TrackPoint {
  lat: number;
  lon: number;
  t: number;
  z: number;
  /** 停止としてまとめた区間の両端。1 が始まり、2 が終わり。 */
  hold?: 1 | 2;
}

export interface LogFile {
  name: string;
  points: TrackPoint[];
}

/** 停止時間の指定。[開始, 終了](UNIX 秒)。 */
export type TimeRange = [start: number, end: number];

/** その点から次の点までの区間の種類。 */
export const Kind = { walk: 0, lift: 1, run: 2, down: 3, dayBreak: 4 } as const;
export type Kind = (typeof Kind)[keyof typeof Kind];

/** 原点からの距離(m。x は東、y は北)に直した点。v は速度(km/h)。 */
export interface PlotPoint {
  x: number;
  y: number;
  z: number;
  t: number;
  k: Kind;
  v: number;
}

/** points の添字の範囲。両端を含む。 */
export interface Span {
  a: number;
  b: number;
}

export interface Ride extends Span {
  up: boolean;
  /** 何番目の group に属するか(1 から)。どれにも属さなければ 0。 */
  group: number;
}

export interface RunStats {
  /** 滑走距離(m) */
  length: number;
  /** 滑り降りた標高差(m) */
  drop: number;
  /** 最高速度(km/h) */
  maxSpeed: number;
  /** 最高速度を記録した時刻 */
  maxAt: number;
  /** 滑っていた時間(秒)。30 秒以上の停止を除く。 */
  moving: number;
}

export interface RunPart extends Span, RunStats {}

/** 滑走 1 本。途中のリフトの乗り継ぎで複数の部分に分かれることがある。 */
export interface Run extends RunStats {
  parts: RunPart[];
}

/** 全体表示での 1 日。start・end は points の添字。 */
export interface DayGroup extends Run {
  date: string;
  start: number;
  end: number;
  runCount: number;
}

/** 1 点にまとめた休憩。points[index] から points[index + 1] まで。 */
export interface Stay {
  index: number;
  minutes: number;
  /** 停止時間の指定によるもの */
  manual: boolean;
}

export interface Summary {
  total: number;
  run: number;
  drop: number;
  moving: number;
  riding: number;
  lifts: number;
  maxSpeed: number;
  zMin: number;
  zMax: number;
}

interface LogBase {
  lat0: number;
  lon0: number;
  /** 経度方向の縮み。cos(lat0) */
  cos: number;
  points: PlotPoint[];
  rides: Ride[];
  stays: Stay[];
  /** どの 1 本にも数えない短い滑走 */
  extra: RunPart[];
  summary: Summary;
}

export interface DayLog extends LogBase {
  kind: 'day';
  groups: Run[];
}

/** 複数の日を 1 つの座標系にまとめたもの。 */
export interface TripLog extends LogBase {
  kind: 'trip';
  groups: DayGroup[];
}

export type Log = DayLog | TripLog;

export type AnalyseErrorCode = 'few' | 'nolift';

export class AnalyseError extends Error {
  readonly code: AnalyseErrorCode;
  constructor(code: AnalyseErrorCode) {
    super(code);
    this.code = code;
  }
}

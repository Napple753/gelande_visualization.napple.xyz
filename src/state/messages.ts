import { AnalyseError } from '@/core/index.ts';
import { TerrainError } from '@/terrain/tiles.ts';

const TEXT = {
  few: '軌跡の点が少なすぎて解析できませんでした。',
  nolift: 'リフトの乗車を見つけられませんでした。スキー場の記録か確認してください。',
  none: '時刻つきの軌跡(trkpt と time)が見つかりませんでした。GPXファイルか確認してください。',
  outside: '標高データの範囲外でした。対応しているのは日本国内です。',
  wide: '記録の範囲が広すぎて、標高を読み込めませんでした。',
  dem: '国土地理院の標高データを読み込めませんでした。通信状態を確認してください。',
};

/** 時刻つきの軌跡が 1 つも無い */
export class NoTrackError extends Error {
  readonly code = 'none';
}

export type ErrorCode = keyof typeof TEXT;

/** 原因の分かっているエラーの種類。それ以外は null。 */
export function codeOf(e: unknown): ErrorCode | null {
  const known = e instanceof AnalyseError || e instanceof TerrainError || e instanceof NoTrackError;
  return known ? e.code : null;
}

export function messageOf(e: unknown, fallback = '読み込みに失敗しました。'): string {
  const code = codeOf(e);
  return code ? TEXT[code] : fallback;
}

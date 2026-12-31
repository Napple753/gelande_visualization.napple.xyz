import type { Log } from '@/core/index.ts';
import { sunElevation } from './sun.ts';
import { smoothstep } from './travel.ts';

const RAD = Math.PI / 180;
/** 日の出と日の入りでの、太陽の中心の高さ(rad)。大気による屈折と、太陽の半径の分だけ低い。 */
const HORIZON = -0.833 * RAD;
/** 空の明るさがほぼ無くなる高さ(rad) */
const DARK = -8 * RAD;
/** 夜の濃さ。地形と軌跡が読める明るさに留める。 */
const NIGHT = 0.5;

/**
 * 地図にかける夜の暗さ(0〜1)。日の入りから暗くし、日の出までに明るくする。
 * travel は次の日の場所への移動の進み(0〜1)。移動の間は、時刻によらず夜にする。
 */
export function nightShade(time: number, { lat0, lon0 }: Log, travel: number | null): number {
  const sunk = smoothstep((HORIZON - sunElevation(time, lat0, lon0)) / (HORIZON - DARK));
  const between = travel === null ? 0 : smoothstep(Math.min(travel, 1 - travel) / 0.3);
  return NIGHT * Math.max(sunk, between);
}

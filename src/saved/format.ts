// HTML で保存するページに埋め込むデータの形式。
import type { TimeRange, TrackPoint } from '@/core/index.ts';
import type { CourseData } from '@/courses/format.ts';
import type { DisplaySettings } from '@/state/display.ts';
import type { Terrain } from '@/terrain/terrain.ts';

export interface SavedDay {
  /** 入力した名前。推定した名前は入れない。 */
  name: string;
  stops: TimeRange[];
  /** 座標の原点。地形とずれないように、開くときも同じ原点で解析する。 */
  origin: { lat0: number; lon0: number };
}

export interface SavedData {
  version: 1;
  /** 開いたときに見せる日付、または全体 */
  key: string;
  tripName: string;
  days: Record<string, SavedDay>;
  /** 全日の点。[時刻, 緯度, 経度, 標高] */
  points: [t: number, lat: number, lon: number, z: number][];
  terrains: Record<string, SavedTerrain>;
  courses: CourseData | null;
  /** 保存したときの、地図の見た目 */
  display: DisplaySettings;
}

/** h は、標高に 500 m を足した 0.1 m 単位の整数(16 bit)の列を base64 にしたもの。 */
export type SavedTerrain = Omit<Terrain, 'h'> & { h: string };

const OFFSET = 500;

export function packTerrain({ h, ...rest }: Terrain): SavedTerrain {
  const view = new DataView(new ArrayBuffer(h.length * 2));
  h.forEach((v, i) => view.setUint16(i * 2, Math.max(0, Math.round((v + OFFSET) * 10)), true));
  const bytes = new Uint8Array(view.buffer);
  let binary = '';
  // 一度に渡せる引数の数に限りがあるので、分けて変換する。
  for (let i = 0; i < bytes.length; i += 32768) {
    binary += String.fromCharCode(...bytes.subarray(i, i + 32768));
  }
  return { ...rest, h: btoa(binary) };
}

export function unpackTerrain({ h, ...rest }: SavedTerrain): Terrain {
  const view = new DataView(Uint8Array.from(atob(h), (c) => c.charCodeAt(0)).buffer);
  const values = new Float32Array(view.byteLength / 2);
  for (let i = 0; i < values.length; i++) values[i] = view.getUint16(i * 2, true) / 10 - OFFSET;
  return { ...rest, h: values };
}

export const packPoints = (points: TrackPoint[]): SavedData['points'] =>
  points.map((p) => [+p.t.toFixed(2), +p.lat.toFixed(7), +p.lon.toFixed(7), +p.z.toFixed(2)]);

export const unpackPoints = (points: SavedData['points']): TrackPoint[] =>
  points.map(([t, lat, lon, z]) => ({ t, lat, lon, z }));

// vite.savedPage.ts が、保存用のページの先頭に同じ要素を置く。
const OPEN = '<script type="application/json" id="saved">';
const CLOSE = '</script>';

/** 保存用のページに、データを差し込む。 */
export function embed(template: string, data: SavedData): string {
  const start = template.indexOf(OPEN);
  const end = template.indexOf(CLOSE, start);
  if (start < 0 || end < 0) throw new Error('保存用のページに、データを入れる場所が無い');
  const json = JSON.stringify(data).replaceAll('<', '\\u003c');
  return template.slice(0, start + OPEN.length) + json + template.slice(end);
}

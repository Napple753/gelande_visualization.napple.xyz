import { type Log, toLat, toLon, type TrackPoint } from '@/core/index.ts';
import { loadElevation } from './tiles.ts';

/** 軌跡の外側に足す余白(m) */
const PADDING = 340;

/** 標高の格子。h は北西の角から東へ、次に南へ並ぶ。 */
export interface Terrain {
  x0: number;
  x1: number;
  y0: number;
  y1: number;
  nx: number;
  ny: number;
  h: Float32Array;
  lowest: number;
  /** 長い方の辺(m) */
  span: number;
}

export type TerrainArea = Pick<Terrain, 'x0' | 'x1' | 'y0' | 'y1'>;

/** 地形を用意する範囲 */
export function terrainArea(log: Log): TerrainArea {
  let x0 = Infinity;
  let x1 = -Infinity;
  let y0 = Infinity;
  let y1 = -Infinity;
  for (const p of log.points) {
    x0 = Math.min(x0, p.x - PADDING);
    x1 = Math.max(x1, p.x + PADDING);
    y0 = Math.min(y0, p.y - PADDING);
    y1 = Math.max(y1, p.y + PADDING);
  }
  // 細長くなりすぎないように、短い方の辺を広げる。
  const min = Math.max(x1 - x0, y1 - y0) * 0.72;
  const growX = Math.max(0, min - (x1 - x0)) / 2;
  const growY = Math.max(0, min - (y1 - y0)) / 2;
  x0 -= growX;
  x1 += growX;
  y0 -= growY;
  y1 += growY;
  return { x0, x1, y0, y1 };
}

export async function loadTerrain(
  log: Log,
  { x0, x1, y0, y1 }: TerrainArea = terrainArea(log)
): Promise<Terrain> {
  const elevation = await loadElevation({
    south: toLat(log, y0),
    west: toLon(log, x0),
    north: toLat(log, y1),
    east: toLon(log, x1),
  });
  const span = Math.max(x1 - x0, y1 - y0);
  const step = Math.max(9, span / (log.kind === 'trip' ? 300 : 240));
  const nx = Math.round((x1 - x0) / step) + 1;
  const ny = Math.round((y1 - y0) / step) + 1;
  const h = new Float32Array(nx * ny);
  let lowest = Infinity;
  for (let j = 0; j < ny; j++) {
    const lat = toLat(log, y1 - ((y1 - y0) * j) / (ny - 1));
    for (let i = 0; i < nx; i++) {
      const v = elevation(lat, toLon(log, x0 + ((x1 - x0) * i) / (nx - 1)));
      h[j * nx + i] = v;
      if (v < lowest) lowest = v;
    }
  }
  for (let i = 0; i < h.length; i++) if (Number.isNaN(h[i])) h[i] = lowest;
  return { x0, x1, y0, y1, nx, ny, h, lowest, span };
}

/** 格子の値を、位置 (x, y) で補間する。 */
export function sampleGrid(t: Terrain, values: Float32Array, x: number, y: number): number {
  const a = Math.max(0, Math.min(t.nx - 1.001, ((x - t.x0) / (t.x1 - t.x0)) * (t.nx - 1)));
  const b = Math.max(0, Math.min(t.ny - 1.001, ((t.y1 - y) / (t.y1 - t.y0)) * (t.ny - 1)));
  const i = a | 0;
  const j = b | 0;
  const f = a - i;
  const g = b - j;
  const n = j * t.nx + i;
  return (
    (values[n] * (1 - f) + values[n + 1] * f) * (1 - g) +
    (values[n + t.nx] * (1 - f) + values[n + t.nx + 1] * f) * g
  );
}

/** 標高の欠けた点が多ければ国土地理院の標高で補い、少なければその点を除く。 */
export async function fillElevation(points: TrackPoint[]): Promise<TrackPoint[]> {
  const missing = points.filter((p) => !isFinite(p.z)).length;
  if (missing > points.length * 0.2) {
    const bounds = { south: Infinity, west: Infinity, north: -Infinity, east: -Infinity };
    for (const p of points) {
      bounds.south = Math.min(bounds.south, p.lat);
      bounds.north = Math.max(bounds.north, p.lat);
      bounds.west = Math.min(bounds.west, p.lon);
      bounds.east = Math.max(bounds.east, p.lon);
    }
    const elevation = await loadElevation(bounds);
    points = points.map((p) => ({ ...p, z: elevation(p.lat, p.lon) }));
  }
  return points.filter((p) => isFinite(p.z));
}

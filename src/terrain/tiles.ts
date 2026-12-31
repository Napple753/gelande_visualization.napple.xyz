// 国土地理院の標高タイル(DEM10B、PNG 形式)。
// 仕様: https://maps.gsi.go.jp/development/demtile.html

const SIZE = 256;
const MAX_ZOOM = 14;
const MIN_ZOOM = 9;
/** 一度に読む枚数の上限。収まるまでズームを下げる。 */
const MAX_TILES = 40;

export type TerrainErrorCode = 'wide' | 'outside' | 'dem';

export class TerrainError extends Error {
  readonly code: TerrainErrorCode;
  constructor(code: TerrainErrorCode, options?: ErrorOptions) {
    super(code, options);
    this.code = code;
  }
}

const tileX = (lon: number, z: number) => ((lon + 180) / 360) * 2 ** z;
const tileY = (lat: number, z: number) =>
  ((1 - Math.asinh(Math.tan((lat * Math.PI) / 180)) / Math.PI) / 2) * 2 ** z;

/** 画素の色から標高(m)に直す。欠測は NaN。 */
export function decodeElevation(r: number, g: number, b: number): number {
  const v = r * 65536 + g * 256 + b;
  if (v === 8388608) return NaN;
  return (v > 8388608 ? v - 16777216 : v) / 100;
}

async function loadTile(path: string): Promise<Float32Array | null> {
  const res = await fetch(`https://cyberjapandata.gsi.go.jp/xyz/dem_png/${path}.png`);
  if (res.status === 404) return null; // 海の上など、データの無い場所
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  // 色をそのまま数値として使うので、色空間やアルファの変換をさせない。
  const bitmap = await createImageBitmap(await res.blob(), {
    colorSpaceConversion: 'none',
    premultiplyAlpha: 'none',
  });
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = SIZE;
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
  ctx.drawImage(bitmap, 0, 0);
  bitmap.close();
  const { data } = ctx.getImageData(0, 0, SIZE, SIZE);
  const out = new Float32Array(SIZE * SIZE);
  for (let i = 0; i < out.length; i++) {
    out[i] = decodeElevation(data[4 * i], data[4 * i + 1], data[4 * i + 2]);
  }
  return out;
}

const cache = new Map<string, Promise<Float32Array | null>>();

function tile(z: number, x: number, y: number) {
  const key = `${z}/${x}/${y}`;
  let p = cache.get(key);
  if (!p) {
    p = loadTile(key).catch((cause) => {
      cache.delete(key); // 次の機会に読み直せるようにする
      throw new TerrainError('dem', { cause });
    });
    cache.set(key, p);
  }
  return p;
}

export interface Bounds {
  south: number;
  west: number;
  north: number;
  east: number;
}

export type Elevation = (lat: number, lon: number) => number;

/** 範囲の標高を読み込み、緯度・経度から標高(m)を求める関数を返す。 */
export async function loadElevation({ south, west, north, east }: Bounds): Promise<Elevation> {
  const cover = (z: number) => {
    const x1 = Math.floor(tileX(west, z) - 0.01);
    const x2 = Math.floor(tileX(east, z) + 0.01);
    const y1 = Math.floor(tileY(north, z) - 0.01);
    const y2 = Math.floor(tileY(south, z) + 0.01);
    return { x1, x2, y1, y2, count: (x2 - x1 + 1) * (y2 - y1 + 1) };
  };
  let z = MAX_ZOOM;
  while (cover(z).count > MAX_TILES && z > MIN_ZOOM) z--;
  const { x1, x2, y1, y2, count } = cover(z);
  if (count > MAX_TILES) throw new TerrainError('wide');

  const tiles = new Map<string, Float32Array | null>();
  const jobs: Promise<void>[] = [];
  for (let x = x1; x <= x2; x++) {
    for (let y = y1; y <= y2; y++) {
      jobs.push(tile(z, x, y).then((t) => void tiles.set(`${x}/${y}`, t)));
    }
  }
  await Promise.all(jobs);
  if (![...tiles.values()].some(Boolean)) throw new TerrainError('outside');

  const pixel = (i: number, j: number) => {
    const t = tiles.get(`${i >> 8}/${j >> 8}`);
    return t ? t[(j & 255) * SIZE + (i & 255)] : NaN;
  };
  return (lat, lon) => {
    const a = tileX(lon, z) * SIZE - 0.5;
    const b = tileY(lat, z) * SIZE - 0.5;
    const i = Math.floor(a);
    const j = Math.floor(b);
    const f = a - i;
    const g = b - j;
    let sum = 0;
    let weight = 0;
    const add = (v: number, w: number) => {
      if (Number.isNaN(v)) return;
      sum += v * w;
      weight += w;
    };
    add(pixel(i, j), (1 - f) * (1 - g));
    add(pixel(i + 1, j), f * (1 - g));
    add(pixel(i, j + 1), (1 - f) * g);
    add(pixel(i + 1, j + 1), f * g);
    return weight ? sum / weight : NaN;
  };
}

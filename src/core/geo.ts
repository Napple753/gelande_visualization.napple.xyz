/** 緯度 1 度の長さ(m) */
export const M_PER_DEG = 111195;

/** 日本時間と UTC の差(秒)。時刻は日本時間に固定して扱う。 */
export const JST = 9 * 3600;

export function median(values: readonly number[]): number {
  const a = [...values].sort((x, y) => x - y);
  const n = a.length >> 1;
  return a.length % 2 ? a[n] : (a[n - 1] + a[n]) / 2;
}

/** 日本時間の日付(YYYY-MM-DD) */
export function dateKey(t: number): string {
  return new Date((t + JST) * 1000).toISOString().slice(0, 10);
}

interface Origin {
  lat0: number;
  lon0: number;
  cos: number;
}

export const toLat = (o: Origin, y: number) => o.lat0 + y / M_PER_DEG;
export const toLon = (o: Origin, x: number) => o.lon0 + x / M_PER_DEG / o.cos;
export const toX = (o: Origin, lon: number) => (lon - o.lon0) * M_PER_DEG * o.cos;
export const toY = (o: Origin, lat: number) => (lat - o.lat0) * M_PER_DEG;

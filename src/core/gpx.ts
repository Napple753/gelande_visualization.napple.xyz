import type { TrackPoint } from './types.ts';

/** GPX の trkpt を読み、時刻順に並べる。時刻や位置の無い点は無視する。 */
export function parseGpx(text: string): TrackPoint[] {
  const out: TrackPoint[] = [];
  // DOMParser は使わない。DOM の無い環境でも動かすためと、途中で切れたファイルも読めるだけ読むため。
  const re = /<(?:\w+:)?trkpt\b([^>]*)>([\s\S]*?)<\/(?:\w+:)?trkpt>/g;
  for (const [, attrs, body] of text.matchAll(re)) {
    const lat = /\blat\s*=\s*["']([^"']+)/.exec(attrs);
    const lon = /\blon\s*=\s*["']([^"']+)/.exec(attrs);
    const time = /<(?:\w+:)?time>\s*([^<]+)/.exec(body);
    const ele = /<(?:\w+:)?ele>\s*([^<]+)/.exec(body);
    if (!lat || !lon || !time) continue;
    const p: TrackPoint = {
      lat: +lat[1],
      lon: +lon[1],
      t: Date.parse(time[1].trim()) / 1000,
      z: ele ? +ele[1] : NaN,
    };
    if (isFinite(p.lat) && isFinite(p.lon) && isFinite(p.t)) out.push(p);
  }
  return out.sort((a, b) => a.t - b.t);
}

const ENTITIES: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&apos;',
};
const xml = (s: string) => s.replace(/[&<>"']/g, (c) => ENTITIES[c]);

export interface GpxTrack {
  name: string;
  points: TrackPoint[];
}

export function writeGpx(tracks: GpxTrack[]): string {
  const point = (p: TrackPoint) =>
    `<trkpt lat="${p.lat.toFixed(7)}" lon="${p.lon.toFixed(7)}">` +
    `<ele>${p.z.toFixed(2)}</ele><time>${new Date(p.t * 1000).toISOString()}</time></trkpt>`;
  const track = (t: GpxTrack) =>
    `<trk><name>${xml(t.name)}</name><trkseg>\n${t.points.map(point).join('\n')}\n</trkseg></trk>`;
  return (
    '<?xml version="1.0" encoding="UTF-8"?>\n' +
    '<gpx version="1.1" creator="ski-log-3d" xmlns="http://www.topografix.com/GPX/1/1">\n' +
    `${tracks.map(track).join('\n')}\n</gpx>\n`
  );
}

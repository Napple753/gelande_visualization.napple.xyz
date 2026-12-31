import { type CourseData, type LatLon, pack } from '../../src/courses/format.ts';

interface LatLonObject {
  lat: number;
  lon: number;
}

/** Overpass API の `out tags geom;` の要素 */
export interface OsmElement {
  type: 'node' | 'way' | 'relation';
  tags?: Record<string, string>;
  geometry?: (LatLonObject | null)[];
  members?: { role: string; geometry?: (LatLonObject | null)[] }[];
}

/** 人を運ばないもの、線でないもの */
const NOT_LIFT = new Set(['station', 'pylon', 'goods', 'zip_line']);
export const M_PER_DEG = 111195;

/** 線を、ずれが tolerance(m)に収まるように間引く(Douglas–Peucker 法)。 */
export function simplify(points: LatLon[], tolerance: number): LatLon[] {
  if (points.length < 3) return points;
  const [a, b] = [points[0], points[points.length - 1]];
  const cos = Math.cos((a[0] * Math.PI) / 180);
  const flat = ([lat, lon]: LatLon) => [(lon - a[1]) * M_PER_DEG * cos, (lat - a[0]) * M_PER_DEG];
  const [ux, uy] = flat(b);
  const length2 = ux * ux + uy * uy;
  let far = 0;
  let at = 0;
  for (let i = 1; i < points.length - 1; i++) {
    const [x, y] = flat(points[i]);
    const f = length2 ? Math.max(0, Math.min(1, (x * ux + y * uy) / length2)) : 0;
    const d = Math.hypot(x - ux * f, y - uy * f);
    if (d > far) [far, at] = [d, i];
  }
  if (far <= tolerance) return [a, b];
  return [
    ...simplify(points.slice(0, at + 1), tolerance).slice(0, -1),
    ...simplify(points.slice(at), tolerance),
  ];
}

export const toPoints = (geometry: OsmElement['geometry']): LatLon[] =>
  (geometry ?? []).flatMap((p): LatLon[] => (p ? [[p.lat, p.lon]] : []));

/** 要素の線。relation は外側の線だけを使う。 */
const linesOf = (e: OsmElement): LatLon[][] =>
  (e.type === 'relation'
    ? (e.members ?? []).filter((m) => m.role !== 'inner').map((m) => toPoints(m.geometry))
    : [toPoints(e.geometry)]
  ).filter((line) => line.length > 1);

const nameOf = (tags: Record<string, string>) => tags['name:ja'] || tags.name || tags.ref || '';

const isGone = (tags: Record<string, string>) =>
  ['abandoned', 'disused', 'piste:abandoned'].some((k) => tags[k] && tags[k] !== 'no');

export function convert(elements: OsmElement[], date: string): CourseData {
  const out: CourseData = {
    date,
    license: '© OpenStreetMap contributors, ODbL 1.0 (https://www.openstreetmap.org/copyright)',
    lifts: [],
    lines: [],
    polygons: [],
    resorts: [],
  };
  for (const e of elements) {
    const tags = e.tags ?? {};
    const lines = linesOf(e);
    if (tags.landuse === 'winter_sports') {
      const name = nameOf(tags);
      if (name) for (const l of lines) out.resorts.push([name, pack(simplify(l, 15))]);
    }
    if (isGone(tags)) continue;
    if (tags.aerialway) {
      if (NOT_LIFT.has(tags.aerialway) || !lines.length) continue;
      const line = lines[0];
      out.lifts.push([nameOf(tags), pack([line[0], line[line.length - 1]])]);
    } else if (tags['piste:type'] === 'downhill') {
      const target = tags.area === 'yes' ? out.polygons : out.lines;
      for (const l of lines) target.push(pack(simplify(l, 3)));
    }
  }
  return out;
}

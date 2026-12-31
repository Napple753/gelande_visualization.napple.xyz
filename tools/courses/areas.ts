import {
  type AreaData,
  type CourseData,
  type LatLon,
  pack,
  type Packed,
} from '../../src/courses/format.ts';
import { M_PER_DEG, type OsmElement, simplify, toPoints } from './convert.ts';
import { joinLines, nearby, RADIUS, skiPlaces } from './roads.ts';

/** これより狭いもの(m²)は、地図で見分けられないので除く。 */
const SMALLEST = { water: 1000, parking: 500 };

/** 湖や池として扱う種類。川・堀・処理場などは除く。種類の登録が無いものは湖とみなす。 */
const LAKES = new Set(['', 'lake', 'pond', 'reservoir', 'basin', 'lagoon', 'oxbow']);

function kindOf(tags: Record<string, string>): keyof typeof SMALLEST | null {
  if (tags.natural === 'water') {
    return LAKES.has(tags.water ?? '') && !tags.waterway ? 'water' : null;
  }
  if (tags.amenity !== 'parking') return null;
  // 地上に無いものと、訪れた人が使えないものは出さない。
  if (/^(underground|multi-storey|rooftop)$/.test(tags.parking ?? '')) return null;
  return /^(private|no|permit)$/.test(tags.access ?? '') ? null : 'parking';
}

const isClosed = (l: LatLon[]) => l.length > 3 && String(l[0]) === String(l[l.length - 1]);

/** 囲みの線。relation では、分かれて登録された線をつなぐ。内側の線は、島などの抜けた所になる。 */
function ringsOf(e: OsmElement): { outer: LatLon[][]; inner: LatLon[][] } {
  if (e.type !== 'relation') {
    return { outer: [toPoints(e.geometry)].filter(isClosed), inner: [] };
  }
  const rings = (inner: boolean) => {
    const lines = (e.members ?? [])
      .filter((m) => (m.role === 'inner') === inner)
      .map((m) => toPoints(m.geometry))
      .filter((l) => l.length > 1);
    return joinLines(lines).filter(isClosed);
  };
  return { outer: rings(false), inner: rings(true) };
}

/** 囲みの面積(m²) */
export function areaOf(ring: LatLon[]): number {
  const [lat0, lon0] = ring[0];
  const cos = Math.cos((lat0 * Math.PI) / 180);
  let sum = 0;
  for (let i = 1; i < ring.length; i++) {
    const [a, b] = [ring[i - 1], ring[i]];
    sum += (a[1] - lon0) * (b[0] - lat0) - (b[1] - lon0) * (a[0] - lat0);
  }
  return (Math.abs(sum) / 2) * M_PER_DEG ** 2 * cos;
}

/** 輪を間引く。始点と終点が同じなので、いちばん離れた点で 2 本に分けて間引く。 */
function simplifyRing(ring: LatLon[], tolerance: number): LatLon[] {
  const away = ring.map((p) => Math.hypot(p[0] - ring[0][0], p[1] - ring[0][1]));
  const far = away.indexOf(Math.max(...away));
  return [
    ...simplify(ring.slice(0, far + 1), tolerance).slice(0, -1),
    ...simplify(ring.slice(far), tolerance),
  ];
}

export function convertAreas(elements: OsmElement[], courses: CourseData, date: string): AreaData {
  const inside = nearby(skiPlaces(courses), RADIUS);
  const out: AreaData = {
    date,
    license: '© OpenStreetMap contributors, ODbL 1.0 (https://www.openstreetmap.org/copyright)',
    water: [],
    parking: [],
  };
  for (const e of elements) {
    const kind = kindOf(e.tags ?? {});
    if (!kind) continue;
    const { outer, inner } = ringsOf(e);
    const wide = (l: LatLon[]) => areaOf(l) >= SMALLEST[kind];
    const kept = outer.filter((l) => wide(l) && l.some(inside));
    if (!kept.length) continue;
    out[kind].push([...kept, ...inner.filter(wide)].map((l): Packed => pack(simplifyRing(l, 4))));
  }
  // 更新したときの差分が小さくなるように、並びを決めておく。
  for (const list of [out.water, out.parking]) list.sort(([a], [b]) => a[0] - b[0] || a[1] - b[1]);
  return out;
}

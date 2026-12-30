import { type CourseData, type Packed, unpack } from './format.ts';

export interface LatLonBox {
  south: number;
  west: number;
  north: number;
  east: number;
}

/** 範囲にかかるものだけを残す。保存するページに、必要な分だけを入れるため。 */
export function subsetCourses(data: CourseData, boxes: LatLonBox[]): CourseData {
  const keep = (packed: Packed) => {
    const points = unpack(packed);
    const lats = points.map((p) => p[0]);
    const lons = points.map((p) => p[1]);
    const [south, north] = [Math.min(...lats), Math.max(...lats)];
    const [west, east] = [Math.min(...lons), Math.max(...lons)];
    return boxes.some(
      (b) => south <= b.north && north >= b.south && west <= b.east && east >= b.west
    );
  };
  return {
    ...data,
    lifts: data.lifts.filter(([, ends]) => keep(ends)),
    lines: data.lines.filter(keep),
    polygons: data.polygons.filter(keep),
    resorts: data.resorts.filter(([, outline]) => keep(outline)),
    roads: data.roads?.filter(([, , line]) => keep(line)),
  };
}

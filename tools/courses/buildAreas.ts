// 全国のスキー場周辺の湖と駐車場を OpenStreetMap から取得し、src/courses/areas.json を作る。
//   pnpm areas:update
// 範囲は src/courses/japan.json のコースから決めるので、コースを更新した後に実行する。
// 公共の Overpass サーバーを使うので、更新が必要なときだけ手で実行する(CI では動かさない)。
import { readFileSync } from 'node:fs';
import type { CourseData } from '../../src/courses/format.ts';
import { convertAreas } from './areas.ts';
import { writeData } from './output.ts';
import { fetchOsm } from './overpass.ts';
import { RADIUS } from './roads.ts';

const courses = JSON.parse(
  readFileSync(new URL('../../src/courses/japan.json', import.meta.url), 'utf8')
) as CourseData;
// リフトの周りで大まかに取得し、コースの周りだけを残す。
const { elements, osm3s } = await fetchOsm(`[out:json][timeout:240][maxsize:1000000000];
area["ISO3166-1"="JP"]["admin_level"="2"]->.jp;
(
  way["aerialway"](area.jp);
  way["piste:type"="downhill"](area.jp);
)->.ski;
(
  way["natural"="water"](around.ski:${RADIUS});
  relation["natural"="water"](around.ski:${RADIUS});
  way["amenity"="parking"](around.ski:${RADIUS});
  relation["amenity"="parking"](around.ski:${RADIUS});
);
out tags geom;`);
writeData(
  new URL('../../src/courses/areas.json', import.meta.url),
  convertAreas(elements, courses, osm3s.timestamp_osm_base),
  ['water', 'parking']
);

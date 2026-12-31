// 全国のスキー場周辺の道路を OpenStreetMap から取得し、src/courses/roads.json を作る。
//   pnpm roads:update
// 範囲は src/courses/japan.json のコースから決めるので、コースを更新した後に実行する。
// 公共の Overpass サーバーを使うので、更新が必要なときだけ手で実行する(CI では動かさない)。
import { readFileSync } from 'node:fs';
import type { CourseData } from '../../src/courses/format.ts';
import { writeData } from './output.ts';
import { fetchOsm } from './overpass.ts';
import { convertRoads, RADIUS, skiPlaces } from './roads.ts';

const courses = JSON.parse(
  readFileSync(new URL('../../src/courses/japan.json', import.meta.url), 'utf8')
) as CourseData;
// リフトの周りで大まかに取得し、コースの周りだけに切り取る。
const { elements, osm3s } = await fetchOsm(`[out:json][timeout:240][maxsize:1000000000];
area["ISO3166-1"="JP"]["admin_level"="2"]->.jp;
(
  way["aerialway"](area.jp);
  way["piste:type"="downhill"](area.jp);
)->.ski;
way["highway"~"^(motorway|trunk|primary|secondary|tertiary|unclassified)(_link)?$"](around.ski:${RADIUS});
out tags geom;`);
writeData(
  new URL('../../src/courses/roads.json', import.meta.url),
  convertRoads(elements, skiPlaces(courses), osm3s.timestamp_osm_base),
  ['roads']
);

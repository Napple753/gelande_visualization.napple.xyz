// 全国のスキー場のコースとリフトを OpenStreetMap から取得し、src/courses/japan.json を作る。
//   pnpm courses:update
// 公共の Overpass サーバーを使うので、更新が必要なときだけ手で実行する(CI では動かさない)。
import { convert } from './convert.ts';
import { writeData } from './output.ts';
import { fetchOsm } from './overpass.ts';

const { elements, osm3s } = await fetchOsm(`[out:json][timeout:180];
area["ISO3166-1"="JP"]["admin_level"="2"]->.jp;
(
  way["aerialway"](area.jp);
  way["piste:type"="downhill"](area.jp);
  relation["piste:type"="downhill"](area.jp);
  nwr["landuse"="winter_sports"](area.jp);
);
out tags geom;`);
writeData(
  new URL('../../src/courses/japan.json', import.meta.url),
  convert(elements, osm3s.timestamp_osm_base),
  ['lifts', 'lines', 'polygons', 'resorts']
);

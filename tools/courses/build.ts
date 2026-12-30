// 全国のスキー場のコースとリフトを OpenStreetMap から取得し、src/courses/japan.json を作る。
//   pnpm courses:update
// 公共の Overpass サーバーを使うので、更新が必要なときだけ手で実行する(CI では動かさない)。
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import type { CourseData } from '../../src/courses/format.ts';
import { convert, type OsmElement } from './convert.ts';

const OUT = new URL('../../src/courses/japan.json', import.meta.url);
// 2 つ目は、1 つ目が混雑しているときの予備。
const SERVERS = [
  'https://overpass-api.de/api/interpreter',
  'https://overpass.private.coffee/api/interpreter',
];
const QUERY = `[out:json][timeout:180];
area["ISO3166-1"="JP"]["admin_level"="2"]->.jp;
(
  way["aerialway"](area.jp);
  way["piste:type"="downhill"](area.jp);
  relation["piste:type"="downhill"](area.jp);
  nwr["landuse"="winter_sports"](area.jp);
);
out tags geom;`;

interface Response {
  osm3s: { timestamp_osm_base: string };
  remark?: string;
  elements: OsmElement[];
}

async function query(server: string): Promise<Response> {
  const res = await fetch(server, {
    method: 'POST',
    headers: { 'User-Agent': 'ski-course-data-builder/1.0' },
    body: new URLSearchParams({ data: QUERY }),
    signal: AbortSignal.timeout(200_000),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const json = (await res.json()) as Response;
  // 時間切れなどで途中までの結果になったとき、remark に理由が入る。
  if (json.remark) throw new Error(json.remark);
  return json;
}

async function fetchAll(): Promise<Response> {
  for (const server of SERVERS) {
    try {
      return await query(server);
    } catch (e) {
      console.warn(`${server}: ${e instanceof Error ? e.message : e}`);
    }
  }
  throw new Error('どのサーバーからも取得できませんでした。時間をおいて実行してください。');
}

const { elements, osm3s } = await fetchAll();
const data = convert(elements, osm3s.timestamp_osm_base);
const KEYS = ['lifts', 'lines', 'polygons', 'resorts'] as const;

// 取得の不調で大きく欠けたデータを、気付かずに書き込まないようにする。
const old: CourseData | null = existsSync(OUT) ? JSON.parse(readFileSync(OUT, 'utf8')) : null;
for (const k of KEYS) {
  const before = old?.[k].length ?? 0;
  console.log(`${k}: ${before} → ${data[k].length}`);
  if (!data[k].length || data[k].length < before * 0.8) {
    throw new Error(`${k} が 2 割以上減っています。書き込みを中止しました。`);
  }
}
// 1 件を 1 行にして、更新したときの差分を読めるようにする。
const rows = (list: unknown[]) => `[\n${list.map((v) => JSON.stringify(v)).join(',\n')}\n]`;
const body = KEYS.map((k) => `"${k}":${rows(data[k])}`);
const head = [`"date":${JSON.stringify(data.date)}`, `"license":${JSON.stringify(data.license)}`];
writeFileSync(OUT, `{\n${[...head, ...body].join(',\n')}\n}\n`);

// 公共の Overpass サーバーへの問い合わせ。
import type { OsmElement } from './convert.ts';

// 2 つ目は、1 つ目が混雑しているときの予備。
const SERVERS = [
  'https://overpass-api.de/api/interpreter',
  'https://overpass.private.coffee/api/interpreter',
];

export interface Response {
  osm3s: { timestamp_osm_base: string };
  remark?: string;
  elements: OsmElement[];
}

async function query(server: string, data: string): Promise<Response> {
  const res = await fetch(server, {
    method: 'POST',
    headers: { 'User-Agent': 'ski-course-data-builder/1.0' },
    body: new URLSearchParams({ data }),
    signal: AbortSignal.timeout(260_000),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const json = (await res.json()) as Response;
  // 時間切れなどで途中までの結果になったとき、remark に理由が入る。
  if (json.remark) throw new Error(json.remark);
  return json;
}

export async function fetchOsm(data: string): Promise<Response> {
  for (const server of SERVERS) {
    try {
      return await query(server, data);
    } catch (e) {
      console.warn(`${server}: ${e instanceof Error ? e.message : e}`);
    }
  }
  throw new Error('どのサーバーからも取得できませんでした。時間をおいて実行してください。');
}

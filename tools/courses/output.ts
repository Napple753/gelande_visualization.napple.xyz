import { existsSync, readFileSync, writeFileSync } from 'node:fs';

/** 1 件を 1 行にして書き、更新したときの差分を読めるようにする。 */
export function writeData<T extends { date: string; license: string }>(
  file: URL,
  data: T,
  keys: (keyof T & string)[]
) {
  const old = existsSync(file) ? (JSON.parse(readFileSync(file, 'utf8')) as T) : null;
  const list = (d: T | null, k: keyof T) => (d?.[k] ?? []) as unknown[];
  // 取得の不調で大きく欠けたデータを、気付かずに書き込まないようにする。
  for (const k of keys) {
    const [before, after] = [list(old, k).length, list(data, k).length];
    console.log(`${k}: ${before} → ${after}`);
    if (!after || after < before * 0.8) {
      throw new Error(`${k} が 2 割以上減っています。書き込みを中止しました。`);
    }
  }
  const rows = (k: keyof T) =>
    `[\n${list(data, k)
      .map((v) => JSON.stringify(v))
      .join(',\n')}\n]`;
  const head = [`"date":${JSON.stringify(data.date)}`, `"license":${JSON.stringify(data.license)}`];
  const body = keys.map((k) => `"${k}":${rows(k)}`);
  writeFileSync(file, `{\n${[...head, ...body].join(',\n')}\n}\n`);
}

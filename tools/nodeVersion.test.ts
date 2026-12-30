// Node の版は、CI が読む .node-version と、開発コンテナの Dockerfile の FROM の 2 か所に書いている。
// Dockerfile の FROM のタグはファイルから版を読めないので、1 か所にはしていない。
// 代わりに、ずれたらここで落とす。
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

const root = new URL('../', import.meta.url);
const read = (path: string) => readFileSync(new URL(path, root), 'utf8');

test('.node-version と開発コンテナの Dockerfile の Node の版がそろっている', () => {
  const nodeVersion = read('.node-version').trim();
  assert.match(nodeVersion, /^\d+$/, '.node-version にはメジャー版だけを書く');

  const from = /^FROM node:(\S+)/m.exec(read('.devcontainer/Dockerfile'))?.[1];
  assert.ok(from, '.devcontainer/Dockerfile に FROM node:<版> の行が無い');
  const dockerMajor = /^(\d+)(?:[.-]|$)/.exec(from)?.[1];
  assert.equal(
    dockerMajor,
    nodeVersion,
    `Dockerfile は node:${from}、.node-version は ${nodeVersion}`
  );
});

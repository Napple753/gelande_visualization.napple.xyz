import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  adrRefs,
  checkAdrFile,
  checkAdrSet,
  checkImmutableChange,
  checkNewAdrPaths,
  checkSupersededRefs,
  currentSuccessors,
  formatIdTime,
  hasEditAllowedTrailer,
  idTime,
  parseStatusLine,
  renderIndex,
} from './adr.ts';

/** タイムスタンプの ID の例(Date 行の 2026-10-04 と同じ UTC の日付)。 */
const TS = 20261004120100;
const TS2 = 20261004120130;

/** 短い番号から作るテスト用の ID。 */
const id = (n: number) => 20261004120000 + n;

function adr(
  n: number,
  statusBody: string,
  decision = '決定の内容。',
  date = '2026-10-04'
): string {
  return [
    `# ${n}. タイトル`,
    '',
    `Date: ${date}`,
    '',
    '## Status',
    '',
    statusBody,
    '',
    '## Context',
    '',
    '背景。',
    '',
    '## Decision',
    '',
    decision,
    '',
    '## Alternatives',
    '',
    '採らなかった案と理由。',
    '',
    '## Consequences',
    '',
    '結果。',
    '',
  ].join('\n');
}

const errors = (issues: { level: string; message: string }[]) =>
  issues.filter((i) => i.level === 'error').map((i) => i.message);

test('parseStatusLine', () => {
  assert.deepEqual(parseStatusLine('Accepted'), { kind: 'accepted' });
  assert.deepEqual(
    parseStatusLine(
      'Superseded by [ADR 20261004120046](20261004120046-a.md), [ADR 20261004120047](20261004120047-b.md)'
    ),
    {
      kind: 'superseded',
      by: [id(46), id(47)],
    }
  );
  assert.equal(parseStatusLine('Superseded by ADR 20261004120046').kind, 'invalid');
  assert.equal(
    parseStatusLine('Superseded by [ADR 20261004120046](20261004120047-a.md)').kind,
    'invalid'
  );
  assert.equal(
    parseStatusLine('Partially superseded by [ADR 20261004120046](20261004120046-a.md)').kind,
    'invalid'
  );
});

test('parseStatusLine: タイムスタンプの ID', () => {
  assert.deepEqual(parseStatusLine(`Superseded by [ADR ${TS}](${TS}-a.md)`), {
    kind: 'superseded',
    by: [TS],
  });
  assert.equal(parseStatusLine(`Superseded by [ADR ${TS}](${TS2}-a.md)`).kind, 'invalid');
});

test('idTime / formatIdTime: UTC の YYYYMMDDHHMMSS', () => {
  assert.equal(idTime(TS)?.toISOString(), '2026-10-04T12:01:00.000Z');
  assert.equal(idTime(20261304120000), null); // 13 月
  assert.equal(idTime(20261004246000), null); // 24 時
  assert.equal(formatIdTime(new Date('2026-11-17T05:32:09.123Z')), '20261117053209');
});

test('checkAdrFile: タイムスタンプの ID の ADR', () => {
  assert.deepEqual(errors(checkAdrFile(`${TS}-a.md`, adr(TS, 'Accepted'))), []);
  const sup =
    'Accepted\nSupersedes: [ADR 20261004120049](20261004120049-x.md), [ADR 20261004115959](20261004115959-y.md)';
  assert.deepEqual(errors(checkAdrFile(`${TS}-a.md`, adr(TS, sup))), []);
  // Date 行は ID の UTC の日付
  assert.equal(
    errors(checkAdrFile(`${TS}-a.md`, adr(TS, 'Accepted', '決定。', '2026-10-05'))).length,
    1
  );
  // 日時として正しくない ID
  assert.equal(
    errors(checkAdrFile('20261304120000-a.md', adr(20261304120000, 'Accepted'))).length,
    1
  );
  // 自分より後の ID を Supersedes できない
  const later = `Accepted\nSupersedes: [ADR ${TS2}](${TS2}-y.md)`;
  assert.equal(errors(checkAdrFile(`${TS}-a.md`, adr(TS, later))).length, 1);
  // 14 桁以外の ID
  assert.equal(errors(checkAdrFile('0230-a.md', adr(230, 'Accepted'))).length, 1);
  assert.equal(errors(checkAdrFile('202610041200-a.md', adr(202610041200, 'Accepted'))).length, 1);
});

test('checkAdrFile: ADR の正しい形は通る', () => {
  assert.deepEqual(
    errors(checkAdrFile('20261004120045-a.md', adr(20261004120045, 'Accepted'))),
    []
  );
  const sup =
    'Accepted\nSupersedes: [ADR 20261004120001](20261004120001-x.md), [ADR 20261004120021](20261004120021-y.md)';
  assert.deepEqual(errors(checkAdrFile('20261004120045-a.md', adr(20261004120045, sup))), []);
});

test('checkAdrFile: 番号付きの決定見出しは複数決定として拒否', () => {
  const d = '### 1. 一つ目\n\na\n\n### 2. 二つ目\n\nb';
  assert.equal(
    errors(checkAdrFile('20261004120045-a.md', adr(20261004120045, 'Accepted', d))).length,
    1
  );
  // 番号の無い詳細見出しは可
  const detail = '概要。\n\n### データ構造\n\nx';
  assert.deepEqual(
    errors(checkAdrFile('20261004120045-a.md', adr(20261004120045, 'Accepted', detail))),
    []
  );
});

test('checkAdrFile: ADR の Status に散文を書かない', () => {
  const issues = checkAdrFile(
    '20261004120045-a.md',
    adr(20261004120045, 'Accepted\n\nADR 20261004120030 決定7のうち…を上書きする')
  );
  assert.equal(errors(issues).length, 1);
});

test('checkAdrFile: ファイル名と見出し番号', () => {
  assert.equal(errors(checkAdrFile('45-a.md', adr(20261004120045, 'Accepted'))).length, 1);
  assert.equal(
    errors(checkAdrFile('20261004120045-a.md', adr(20261004120044, 'Accepted'))).length,
    1
  );
});

test('checkImmutableChange: 状態行の Superseded 化だけを許す', () => {
  const before = adr(20261004120021, 'Accepted');
  const ok = adr(20261004120021, 'Superseded by [ADR 20261004120045](20261004120045-a.md)');
  assert.deepEqual(checkImmutableChange('20261004120021-a.md', before, before), []);
  assert.deepEqual(checkImmutableChange('20261004120021-a.md', before, ok), []);
  // 散文の追記
  const prose = adr(
    20261004120021,
    'Superseded by [ADR 20261004120045](20261004120045-a.md)\n\n経緯。\n一部は有効。'
  );
  assert.equal(checkImmutableChange('20261004120021-a.md', before, prose).length, 1);
  // 本文の変更
  assert.equal(
    checkImmutableChange('20261004120021-a.md', before, before.replace('結果。', '結果!')).length,
    1
  );
  // 削除
  assert.equal(checkImmutableChange('20261004120021-a.md', before, null).length, 1);
  // Superseded → 別の Superseded
  assert.equal(
    checkImmutableChange(
      '20261004120021-a.md',
      ok,
      ok.replace('20261004120045](20261004120045', '20261004120046](20261004120046')
    ).length,
    1
  );
});

function numbered(n: number, status: string): [string, string] {
  return [`${id(n)}-a.md`, adr(id(n), status)];
}

function upTo(n: number, overrides: Map<number, string>): Map<string, string> {
  const files = new Map<string, string>();
  for (let i = 1; i <= n; i++) {
    const [name, text] = numbered(i, overrides.get(i) ?? 'Accepted');
    files.set(name, text);
  }
  return files;
}

test('checkAdrSet: Supersedes と Superseded by の双方向整合', () => {
  const sup = 'Accepted\nSupersedes: [ADR 20261004120021](20261004120021-a.md)';
  const by = 'Superseded by [ADR 20261004120045](20261004120045-a.md)';
  assert.deepEqual(
    errors(
      checkAdrSet(
        upTo(
          45,
          new Map([
            [45, sup],
            [21, by],
          ])
        )
      )
    ),
    []
  );
  // 旧 ADR の状態行を変え忘れ
  assert.equal(errors(checkAdrSet(upTo(45, new Map([[45, sup]])))).length, 1);
  // 新 ADR に Supersedes が無い
  assert.equal(errors(checkAdrSet(upTo(45, new Map([[21, by]])))).length, 1);
  // 存在しない ADR に Superseded by
  assert.equal(errors(checkAdrSet(upTo(44, new Map([[21, by]])))).length, 1);
});

test('checkAdrSet: ID の重複', () => {
  const files = new Map([
    [`${TS}-a.md`, adr(TS, 'Accepted')],
    [`${TS2}-b.md`, adr(TS2, 'Accepted')],
  ]);
  assert.deepEqual(errors(checkAdrSet(files)), []);
  files.set(`${TS2}-c.md`, adr(TS2, 'Accepted'));
  assert.equal(errors(checkAdrSet(files)).length, 1);
});

test('hasEditAllowedTrailer', () => {
  assert.equal(
    hasEditAllowedTrailer('改名\n\nADR-Edit-Allowed: script→pipeline の一括置換\n'),
    true
  );
  assert.equal(hasEditAllowedTrailer('改名\n\nADR-Edit-Allowed:\n'), false);
  assert.equal(hasEditAllowedTrailer('改名\n'), false);
});

test('checkAdrFile: Alternatives が無い・空のADR は拒否', () => {
  const none = adr(20261004120045, 'Accepted').replace(
    '## Alternatives\n\n採らなかった案と理由。\n\n',
    ''
  );
  assert.equal(errors(checkAdrFile('20261004120045-a.md', none)).length, 1);
  const empty = adr(20261004120045, 'Accepted').replace('採らなかった案と理由。', '');
  assert.equal(errors(checkAdrFile('20261004120045-a.md', empty)).length, 1);
});

test('checkAdrFile: 会話を前提にした表現は拒否(インラインコード内の引用は可)', () => {
  const bad = adr(20261004120045, 'Accepted', '対話の決定3の通り、まずは同じ値にする。');
  assert.equal(errors(checkAdrFile('20261004120045-a.md', bad)).length, 1);
  const quoted = adr(
    20261004120045,
    'Accepted',
    '旧 ADR の `対話の決定3` という記述は参照先が無い。'
  );
  assert.deepEqual(errors(checkAdrFile('20261004120045-a.md', quoted)), []);
  // アプリの利用者についての記述は対象外
  const app = adr(20261004120045, 'Accepted', 'ユーザーが地図をタップしたら選択する。');
  assert.deepEqual(errors(checkAdrFile('20261004120045-a.md', app)), []);
});

test('checkAdrFile: 長すぎるADR は警告(エラーではない)', () => {
  const long = adr(20261004120045, 'Accepted', Array(120).fill('詳細。').join('\n'));
  const issues = checkAdrFile('20261004120045-a.md', long);
  assert.deepEqual(errors(issues), []);
  assert.equal(issues.filter((i) => i.level === 'warn').length, 1);
});

/** 1 → 2 → (3, 4) と置き換えが連鎖した ADR 群。 */
function chained(): Map<string, string> {
  return upTo(
    4,
    new Map([
      [1, 'Superseded by [ADR 20261004120002](20261004120002-a.md)'],
      [
        2,
        'Superseded by [ADR 20261004120003](20261004120003-a.md), [ADR 20261004120004](20261004120004-a.md)',
      ],
    ])
  );
}

test('currentSuccessors: Superseded by を辿って有効な ADR を返す', () => {
  assert.deepEqual(
    currentSuccessors(chained()),
    new Map([
      [id(1), [id(3), id(4)]],
      [id(2), [id(3), id(4)]],
    ])
  );
});

test('renderIndex: 有効な ADR の一覧と連鎖を出す', () => {
  const files = chained();
  files.set('20261004120004-a.md', adr(20261004120004, `Superseded by [ADR ${TS}](${TS}-a.md)`));
  files.set(
    `${TS}-a.md`,
    adr(TS, 'Accepted\nSupersedes: [ADR 20261004120004](20261004120004-a.md)')
  );
  const index = renderIndex(files);
  assert.ok(index.includes('## 有効な ADR(2 件)'));
  assert.ok(
    index.includes(
      `| [20261004120001](20261004120001-a.md) | タイトル | Superseded by [20261004120002](20261004120002-a.md) | [20261004120003](20261004120003-a.md), [${TS}](${TS}-a.md) |`
    )
  );
  // ID の順で並ぶ
  const all = index.slice(index.indexOf('## すべての ADR'));
  assert.ok(
    all.indexOf('| [20261004120004](20261004120004-a.md) |') <
      all.indexOf(`| [${TS}](${TS}-a.md) |`)
  );
});

test('adrRefs: パス・ADR 表記・続き番号を拾う', () => {
  assert.deepEqual(adrRefs('// docs/adr/20261004120046・20261004120047・20261004120050 を参照'), [
    id(46),
    id(47),
    id(50),
  ]);
  assert.deepEqual(
    adrRefs('# ADR 20261004120031 と docs/adr/20261004120030-x.md、ADR20261004120032'),
    [id(31), id(30), id(32)]
  );
  assert.deepEqual(adrRefs('ADR-Edit-Allowed: 20261004120001'), []);
  // 続き番号
  assert.deepEqual(adrRefs(`// ADR ${TS}・20261004120047、docs/adr/${TS2}-x.md`), [
    TS,
    id(47),
    TS2,
  ]);
  assert.deepEqual(adrRefs('ADR 202610041200 は桁数が違う'), []);
});

test('checkSupersededRefs: 後継に触れていない参照だけを警告する', () => {
  const files = chained();
  const warn = checkSupersededRefs('a.ts', ['// docs/adr/20261004120001 に従う'], files);
  assert.equal(warn.length, 1);
  assert.equal(warn[0].level, 'warn');
  assert.match(warn[0].message, /20261004120003, 20261004120004/);
  // 近くで後継に触れていれば経緯の説明とみなす
  const history = [
    '// docs/adr/20261004120001 で導入した x は',
    '//',
    '// docs/adr/20261004120004 で置き換えた',
  ];
  assert.deepEqual(checkSupersededRefs('a.ts', history, files), []);
  const far = ['// docs/adr/20261004120001', '', '', '', '', '', '// docs/adr/20261004120003'];
  assert.equal(checkSupersededRefs('a.ts', far, files).length, 1);
  assert.deepEqual(checkSupersededRefs('a.ts', ['// docs/adr/20261004120003'], files), []);
});

test('checkNewAdrPaths: 新規 ADR のリンク先・パスの存在を検査する', () => {
  const repo = new Set([
    'docs',
    'docs/adr',
    'docs/adr/20261004120001-a.md',
    'tools',
    'tools/adr/adr.ts',
  ]);
  const exists = (p: string) => repo.has(p) || p === 'tools/adr';
  const body = [
    '[ADR 20261004120001](20261004120001-a.md)、`tools/adr/adr.ts`、`docs/adr/`。',
    // 先頭要素がリポジトリに無いもの・プレースホルダー・URL・import 指定子は対象外
    '`owner/repo`、`fs/promises`、`../x/geo`、[x](NNNN-....md)、[y](https://e.com/a)。',
    '```',
    '`tools/missing.ts`(フェンス内は例示)',
    '```',
  ].join('\n');
  assert.deepEqual(
    checkNewAdrPaths('20261004120051-a.md', adr(20261004120051, 'Accepted', body), exists),
    []
  );
  const bad =
    '[ADR 20261004120009](20261004120009-a.md)、`tools/adr/missing.ts`、[z](../../x.md)。';
  const issues = checkNewAdrPaths(
    '20261004120051-a.md',
    adr(20261004120051, 'Accepted', bad),
    exists
  );
  assert.deepEqual(
    issues.map((i) => /`(.+)`/.exec(i.message)?.[1]),
    ['20261004120009-a.md', '../../x.md', 'tools/adr/missing.ts']
  );
});

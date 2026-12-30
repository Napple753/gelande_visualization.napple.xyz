// ADR(docs/adr/)の機械的なガードレール(docs/adr/20261230123554。規則は 20261230123552・20261230123553)と索引の生成。
// ID は作成時の UTC の YYYYMMDDHHMMSS(14 桁。数値として扱う)。
// git や fs には触れない純粋関数のみを置き、CLI(adrLint.ts)と
// Claude Code フック(adrHook.ts)から共通で使う。

/** ADR を置くディレクトリ(リポジトリルート相対)。 */
export const ADR_DIR = 'docs/adr';

/** docs/adr/ 直下で ADR として扱わないファイル。 */
export const NON_ADR_FILES = new Set(['template.md']);

/** 既存 ADR の変更を許可するコミットトレーラー(機械的な一括置換など)。 */
export const EDIT_ALLOWED_TRAILER = 'ADR-Edit-Allowed';

/** ID の表記(タイムスタンプの 14 桁)。 */
const ID = String.raw`(\d{14})`;
const FILE_NAME_RE = new RegExp(String.raw`^${ID}-[a-z0-9]+(?:-[a-z0-9]+)*\.md$`);
const ADR_LINK = String.raw`\[ADR ${ID}\]\(${ID}-[a-z0-9-]+\.md\)`;
const LINK_LIST_RE = new RegExp(String.raw`^${ADR_LINK}(?:, ${ADR_LINK})*$`);
const LINK_RE = new RegExp(ADR_LINK, 'g');
const REQUIRED_SECTIONS = ['Status', 'Context', 'Decision', 'Alternatives', 'Consequences'];

/** これを超える行数のADR は警告する(変わりやすい詳細の書き過ぎの兆候。docs/adr/20261230123553)。 */
export const LINE_WARN = 100;

/**
 * 作成時の会話を前提にした表現(docs/adr/20261230123553)。後から読む人には参照先が無い。
 * インラインコード内は引用とみなして対象外にする。
 */
const CONVERSATION_RE =
  /対話|会話|チャット|先ほど|さきほど|前述の議論|上記の議論|このセッション|今回のセッション|(?:ユーザー|利用者)との(?:合意|相談|やり取り|やりとり)/;

export type IssueLevel = 'error' | 'warn';

export interface Issue {
  /** docs/adr/ 内のファイル名。repoRelative なら、リポジトリルート相対のパス。 */
  file: string;
  /** ADR 以外のファイルについての指摘か。 */
  repoRelative?: boolean;
  level: IssueLevel;
  message: string;
}

export type Status =
  { kind: 'accepted' } | { kind: 'superseded'; by: number[] } | { kind: 'invalid'; line: string };

export interface ParsedAdr {
  /** `# N. タイトル` の N(見出しが無い・形式違いなら null)。 */
  headingNumber: number | null;
  date: string | null;
  /** `## ` 見出し名の出現順。 */
  sectionOrder: string[];
  /** `## ` 見出し名 → 本文(前後の空行を除いた行)。 */
  sections: Map<string, string[]>;
}

/** `20261117053200-foo.md` → 20261117053200。ADR のファイル名でなければ null。 */
export function adrNumber(fileName: string): number | null {
  const m = FILE_NAME_RE.exec(fileName);
  return m ? Number(m[1]) : null;
}

/** タイムスタンプの ID が表す UTC の日時。日時として正しくない ID なら null。 */
export function idTime(n: number): Date | null {
  const s = String(n);
  if (s.length !== 14) return null;
  const [y, mo, d, h, mi, se] = [0, 4, 6, 8, 10, 12].map((i, k) =>
    Number(s.slice(i, k === 0 ? 4 : i + 2))
  );
  const t = new Date(Date.UTC(y, mo - 1, d, h, mi, se));
  return formatIdTime(t) === s ? t : null;
}

/** UTC の日時 → タイムスタンプの ID の表記(YYYYMMDDHHMMSS)。 */
export function formatIdTime(t: Date): string {
  return t.toISOString().replace(/\D/g, '').slice(0, 14);
}

export function parseAdr(text: string): ParsedAdr {
  const lines = text.split(/\r?\n/);
  const heading = /^# (\d+)\. \S/.exec(lines[0] ?? '');
  const dateLine = lines.find((l) => l.startsWith('Date: '));
  const sections = new Map<string, string[]>();
  const sectionOrder: string[] = [];
  let current: string[] | null = null;
  let inFence = false;
  for (const line of lines) {
    if (line.startsWith('```')) inFence = !inFence;
    const h2 = !inFence && /^## (.+?)\s*$/.exec(line);
    if (h2) {
      current = [];
      sections.set(h2[1], current);
      sectionOrder.push(h2[1]);
    } else if (current) {
      current.push(line);
    }
  }
  for (const [name, body] of sections) sections.set(name, trimBlank(body));
  return {
    headingNumber: heading ? Number(heading[1]) : null,
    date: dateLine ? dateLine.slice('Date: '.length) : null,
    sectionOrder,
    sections,
  };
}

function trimBlank(lines: string[]): string[] {
  let start = 0;
  let end = lines.length;
  while (start < end && lines[start].trim() === '') start++;
  while (end > start && lines[end - 1].trim() === '') end--;
  return lines.slice(start, end);
}

function linkedNumbers(text: string): number[] {
  return [...text.matchAll(LINK_RE)].map((m) => Number(m[1]));
}

/** リンクの表示番号とリンク先ファイル名の番号が食い違っていないか。 */
function linksConsistent(text: string): boolean {
  return [...text.matchAll(LINK_RE)].every((m) => m[1] === m[2]);
}

export function parseStatusLine(line: string): Status {
  if (line === 'Accepted') return { kind: 'accepted' };
  const sup = /^Superseded by (.+)$/.exec(line);
  if (sup && LINK_LIST_RE.test(sup[1]) && linksConsistent(sup[1])) {
    return { kind: 'superseded', by: linkedNumbers(sup[1]) };
  }
  return { kind: 'invalid', line };
}

/** Status セクションの1行目(状態行)。 */
export function statusLine(adr: ParsedAdr): string | null {
  return adr.sections.get('Status')?.[0] ?? null;
}

/** `Supersedes:` 行が指す番号。行が無ければ空配列。 */
export function supersedes(adr: ParsedAdr): number[] {
  const line = adr.sections.get('Status')?.find((l) => l.startsWith('Supersedes: '));
  return line ? linkedNumbers(line) : [];
}

export const FILE_NAME_MESSAGE =
  'ファイル名は `YYYYMMDDHHMMSS-title-with-dashes.md`(ID は作成時の UTC の日時。slug は英小文字・数字・ハイフン)にする';

/** 1ファイル単体で判定できる検査。 */
export function checkAdrFile(fileName: string, text: string): Issue[] {
  const issues: Issue[] = [];
  const err = (message: string) => issues.push({ file: fileName, level: 'error', message });
  const n = adrNumber(fileName);
  if (n === null) {
    err(FILE_NAME_MESSAGE);
    return issues;
  }
  const adr = parseAdr(text);
  if (adr.headingNumber !== n) err(`1行目は \`# ${n}. タイトル\` にする`);
  if (!adr.date || !/^\d{4}-\d{2}-\d{2}$/.test(adr.date)) err('`Date: YYYY-MM-DD` 行が必要');
  const t = idTime(n);
  if (!t) err('ID が UTC の日時(YYYYMMDDHHMMSS)として正しくない');
  else if (adr.date && adr.date !== t.toISOString().slice(0, 10)) {
    err(`Date 行は ID の UTC の日付(${t.toISOString().slice(0, 10)})にする`);
  }

  const line = statusLine(adr);
  if (line === null) {
    err('`## Status` セクションと状態行が必要');
  } else {
    const status = parseStatusLine(line);
    if (status.kind === 'invalid') {
      err(
        `状態行は \`Accepted\` か \`Superseded by [ADR <ID>](<ID>-....md)[, ...]\` にする(現在: ${line})`
      );
    } else if (status.kind === 'superseded' && status.by.some((by) => by <= n)) {
      err('Superseded by は自分より後の ID の ADR を指す');
    }
  }

  const order = adr.sectionOrder.filter((s) => REQUIRED_SECTIONS.includes(s));
  if (order.join() !== REQUIRED_SECTIONS.join()) {
    err(`セクションは ${REQUIRED_SECTIONS.map((s) => `## ${s}`).join(' → ')} の順にすべて必要`);
  }
  for (const s of REQUIRED_SECTIONS) {
    if (adr.sections.has(s) && adr.sections.get(s)?.length === 0) err(`## ${s} が空`);
  }
  const conversational = text
    .split('\n')
    .map((l, i) => ({ line: i + 1, text: l.replace(/`[^`]*`/g, '') }))
    .filter((l) => CONVERSATION_RE.test(l.text));
  for (const l of conversational) {
    err(
      `${l.line}行目: 作成時の会話を前提にした表現を書かない(「${CONVERSATION_RE.exec(l.text)?.[0]}」)。決定の理由は Context だけで読めるように書く`
    );
  }
  const lineCount = trimBlank(text.split('\n')).length;
  if (lineCount > LINE_WARN) {
    issues.push({
      file: fileName,
      level: 'warn',
      message: `${lineCount}行ある(目安 ${LINE_WARN}行以内)。具体的な値・関数名・ファイル構成は正本(設定ファイル・コード)へのリンクにし、ADR には決定と理由を書く`,
    });
  }
  const statusBody = adr.sections.get('Status') ?? [];
  const extra = statusBody.slice(1).filter((l) => l.trim() !== '');
  const supLines = extra.filter((l) => l.startsWith('Supersedes: '));
  if (extra.length !== supLines.length || supLines.length > 1) {
    err(
      'Status には状態行と(任意で)`Supersedes:` 行1行だけを書く。経緯や関係の説明は Context に書く'
    );
  }
  for (const sl of supLines) {
    const list = sl.slice('Supersedes: '.length);
    if (!LINK_LIST_RE.test(list) || !linksConsistent(list)) {
      err('`Supersedes:` 行は `Supersedes: [ADR <ID>](<ID>-....md)[, ...]` にする');
    } else if (linkedNumbers(list).some((s) => s >= n)) {
      err('Supersedes は自分より前の ID の ADR を指す');
    }
  }
  const decision = adr.sections.get('Decision') ?? [];
  const numbered = decision.filter((l) => /^#{3,}\s*(?:\d+\.|決定\s*\d)/.test(l));
  if (numbered.length > 0) {
    err(
      '1 ADR = 1 決定。Decision に番号付きの決定見出しを置かない(別々に Supersede されうる決定は別 ADR に分ける)'
    );
  }
  return issues;
}

/**
 * コミット済み ADR の変更検査。許されるのは状態行を `Accepted` から
 * `Superseded by ...` へ書き換えることだけ(本文・Status の他の行・ファイル名は不変)。
 * newText が null なら削除(またはリネーム元)。
 */
export function checkImmutableChange(
  fileName: string,
  oldText: string,
  newText: string | null
): Issue[] {
  const err = (message: string): Issue[] => [{ file: fileName, level: 'error', message }];
  if (newText === null) return err('コミット済み ADR は削除・リネームしない');
  if (oldText === newText) return [];

  const oldLines = oldText.split('\n');
  const newLines = newText.split('\n');
  const idx = statusLineIndex(oldLines);
  const onlyStatusLine =
    idx !== -1 &&
    oldLines.length === newLines.length &&
    oldLines.every((l, i) => i === idx || l === newLines[i]);
  if (!onlyStatusLine) {
    return err(
      'コミット済み ADR の本文は変更しない(許されるのは状態行を `Superseded by ...` にすることだけ)。訂正・追記は新しい ADR で全体を置き換える'
    );
  }
  const before = parseStatusLine(oldLines[idx]);
  const after = parseStatusLine(newLines[idx]);
  if (before.kind !== 'accepted' || after.kind !== 'superseded') {
    return err('状態行の変更は `Accepted` → `Superseded by [ADR <ID>](...)` のみ許される');
  }
  return [];
}

function statusLineIndex(lines: string[]): number {
  const h = lines.findIndex((l) => /^## Status\s*$/.test(l));
  if (h === -1) return -1;
  for (let i = h + 1; i < lines.length; i++) {
    if (lines[i].startsWith('## ')) return -1;
    if (lines[i].trim() !== '') return i;
  }
  return -1;
}

/** ADR 群全体で判定する検査(ID の重複・Supersede の双方向整合)。files は ファイル名 → 本文。 */
export function checkAdrSet(files: Map<string, string>): Issue[] {
  const issues: Issue[] = [];
  const byNumber = new Map<number, { name: string; adr: ParsedAdr }>();
  for (const [name, text] of files) {
    const n = adrNumber(name);
    if (n === null) continue;
    const dup = byNumber.get(n);
    if (dup) {
      issues.push({ file: name, level: 'error', message: `ID が ${dup.name} と重複している` });
    }
    byNumber.set(n, { name, adr: parseAdr(text) });
  }
  for (const [n, { name, adr }] of byNumber) {
    const line = statusLine(adr);
    const status = line ? parseStatusLine(line) : null;
    if (status?.kind === 'superseded') {
      for (const by of status.by) {
        const target = byNumber.get(by);
        if (!target) {
          issues.push({ file: name, level: 'error', message: `Superseded by の ADR ${by} が無い` });
        } else if (!supersedes(target.adr).includes(n)) {
          issues.push({
            file: name,
            level: 'error',
            message: `Superseded by の ${target.name} の \`Supersedes:\` 行に ADR ${n} が無い`,
          });
        }
      }
    }
    for (const s of supersedes(adr)) {
      const target = byNumber.get(s);
      const targetLine = target && statusLine(target.adr);
      const targetStatus = targetLine ? parseStatusLine(targetLine) : null;
      if (!target) {
        issues.push({ file: name, level: 'error', message: `Supersedes の ADR ${s} が無い` });
      } else if (targetStatus?.kind !== 'superseded' || !targetStatus.by.includes(n)) {
        issues.push({
          file: name,
          level: 'error',
          message: `Supersedes した ${target.name} の状態行を \`Superseded by [ADR ${n}](${name})\` にする`,
        });
      }
    }
  }
  return issues;
}

/** コミットメッセージに既存 ADR の変更許可トレーラー(理由付き)があるか。 */
export function hasEditAllowedTrailer(message: string): boolean {
  return new RegExp(`^${EDIT_ALLOWED_TRAILER}:\\s*\\S`, 'm').test(message);
}

/** `# N. タイトル` のタイトル部分。 */
export function adrTitle(text: string): string {
  const m = /^# \d+\. (.+?)\s*$/.exec(text.split(/\r?\n/)[0] ?? '');
  return m ? m[1] : '';
}

interface IndexEntry {
  n: number;
  name: string;
  title: string;
  status: Status | null;
  supersedes: number[];
}

function indexEntries(files: Map<string, string>): Map<number, IndexEntry> {
  const entries = new Map<number, IndexEntry>();
  for (const [name, text] of [...files].sort(([a], [b]) => a.localeCompare(b))) {
    const n = adrNumber(name);
    if (n === null) continue;
    const adr = parseAdr(text);
    const line = statusLine(adr);
    entries.set(n, {
      n,
      name,
      title: adrTitle(text),
      status: line ? parseStatusLine(line) : null,
      supersedes: supersedes(adr),
    });
  }
  return entries;
}

/**
 * Superseded な ADR 番号 → いま有効な後継(Superseded by を辿った先の Accepted な ADR)。
 * 後継が見つからない(連鎖が壊れている)場合は空配列。
 */
export function currentSuccessors(files: Map<string, string>): Map<number, number[]> {
  const entries = indexEntries(files);
  const result = new Map<number, number[]>();
  const resolve = (n: number, seen: Set<number>): number[] => {
    const e = entries.get(n);
    if (!e || seen.has(n)) return [];
    if (e.status?.kind !== 'superseded') return [n];
    seen.add(n);
    return [...new Set(e.status.by.flatMap((by) => resolve(by, seen)))].sort((a, b) => a - b);
  };
  for (const [n, e] of entries) {
    if (e.status?.kind === 'superseded') result.set(n, resolve(n, new Set()));
  }
  return result;
}

/** 索引の内容。ADR 群から決定的に生成し、`pnpm run adr:index` が表示する(コミットしない)。 */
export function renderIndex(files: Map<string, string>): string {
  const entries = indexEntries(files);
  const successors = currentSuccessors(files);
  const link = (n: number) => {
    const e = entries.get(n);
    return e ? `[${n}](${e.name})` : String(n);
  };
  const cell = (s: string) => s.replace(/\|/g, '\\|');
  const all = [...entries.values()];
  const active = all.filter((e) => e.status?.kind !== 'superseded');
  const out = [
    '# ADR 索引',
    '',
    'docs/adr/ の ADR 群から `pnpm run adr:index` で生成した一覧(リンクは docs/adr/ からの相対)。',
    '',
    `## 有効な ADR(${active.length} 件)`,
    '',
    '| ID | タイトル | 置き換えた ADR |',
    '| --- | --- | --- |',
    ...active.map(
      (e) => `| ${link(e.n)} | ${cell(e.title)} | ${e.supersedes.map(link).join(', ')} |`
    ),
    '',
    `## すべての ADR(${all.length} 件)`,
    '',
    '「現在の後継」は Superseded by を辿った先の、いま有効な ADR。',
    '',
    '| ID | タイトル | 状態 | 現在の後継 |',
    '| --- | --- | --- | --- |',
    ...all.map((e) => {
      let status = '(不明)';
      if (e.status?.kind === 'accepted') status = 'Accepted';
      if (e.status?.kind === 'superseded')
        status = `Superseded by ${e.status.by.map(link).join(', ')}`;
      const now = (successors.get(e.n) ?? []).map(link).join(', ');
      return `| ${link(e.n)} | ${cell(e.title)} | ${status} | ${now} |`;
    }),
    '',
  ];
  return out.join('\n');
}

/**
 * ADR 以外のファイルにある ADR への参照(`docs/adr/<ID>`・`ADR <ID>`・`ADR <ID>・<ID>` の続き)。
 * ID の後に数字が続くものは拾わない。
 */
const REF_ID = String.raw`\d{14}(?!\d)`;
const REF_RE = new RegExp(
  String.raw`(?:docs\/adr\/|\bADR ?)(${REF_ID})((?:[・、,] ?(?:docs\/adr\/)?${REF_ID})*)`,
  'g'
);

export function adrRefs(line: string): number[] {
  const refs: number[] = [];
  for (const m of line.matchAll(REF_RE)) {
    refs.push(Number(m[1]));
    for (const c of m[2].matchAll(/\d{14}/g)) refs.push(Number(c[0]));
  }
  return refs;
}

/** 参照の前後この行数以内で後継 ADR にも触れていれば、経緯の説明とみなして警告しない。 */
export const SUCCESSOR_NEARBY_LINES = 5;

/**
 * コード・文書が Superseded な ADR を参照していないか(警告)。
 * lines は 1 ファイルの全行。近くで後継(連鎖上のどれか)にも触れている参照は対象外。
 */
export function checkSupersededRefs(
  file: string,
  lines: string[],
  files: Map<string, string>
): Issue[] {
  const entries = indexEntries(files);
  const successors = currentSuccessors(files);
  /** n を Superseded by で辿って到達する ADR すべて。 */
  const chain = (n: number, acc = new Set<number>()): Set<number> => {
    const st = entries.get(n)?.status;
    if (st?.kind !== 'superseded') return acc;
    for (const by of st.by) {
      if (acc.has(by)) continue;
      acc.add(by);
      chain(by, acc);
    }
    return acc;
  };
  const refsByLine = lines.map(adrRefs);
  const issues: Issue[] = [];
  refsByLine.forEach((refs, i) => {
    for (const n of new Set(refs)) {
      if (!successors.has(n)) continue;
      const later = chain(n);
      const lo = Math.max(0, i - SUCCESSOR_NEARBY_LINES);
      const near = refsByLine.slice(lo, i + SUCCESSOR_NEARBY_LINES + 1).flat();
      if (near.some((r) => later.has(r))) continue;
      const now = successors.get(n) ?? [];
      issues.push({
        file,
        repoRelative: true,
        level: 'warn',
        message: `${i + 1}行目: Superseded な ADR ${n} を参照している(現在の後継: ${now.join(', ') || '不明'})`,
      });
    }
  });
  return issues;
}

/** ADR 本文中のリポジトリ内パスの候補。root は リポジトリルート相対、adr は docs/adr/ 相対。 */
export interface PathRef {
  line: number;
  path: string;
  base: 'root' | 'adr';
}

/** `./`・`../` で始まるもの(コード中の import 指定子など)は対象外。 */
const CODE_PATH_RE = /^(?!\.\.?\/)[A-Za-z0-9_.][\w.@-]*(?:\/[\w.@-]*)+$/;

function isPlaceholder(p: string): boolean {
  return /NNNN|\.\.\.|\*/.test(p);
}

/**
 * インラインコードのうちパスに見えるもの(`/` を含む)と、相対リンクの先。
 * フェンス内(例示)・URL・プレースホルダー・`.git/` 配下は対象外。
 */
export function pathRefs(text: string): PathRef[] {
  const refs: PathRef[] = [];
  let inFence = false;
  text.split(/\r?\n/).forEach((l, i) => {
    if (l.startsWith('```')) inFence = !inFence;
    if (inFence) return;
    for (const m of l.matchAll(/\]\(([^)\s]+)\)/g)) {
      const target = m[1].replace(/#.*$/, '');
      if (!target || /^[a-z][a-z0-9+.-]*:/i.test(target) || isPlaceholder(target)) continue;
      refs.push({ line: i + 1, path: target, base: 'adr' });
    }
    for (const m of l.replace(/\]\([^)]*\)/g, ']').matchAll(/`([^`]+)`/g)) {
      const p = m[1];
      if (!CODE_PATH_RE.test(p) || isPlaceholder(p) || /^\.git(?:\/|$)/.test(p)) continue;
      refs.push({ line: i + 1, path: p, base: 'root' });
    }
  });
  return refs;
}

/**
 * 新規 ADR が参照するパスがリポジトリに存在するか。既存 ADR は書いた時点の記録なので対象にしない。
 * exists はリポジトリルート相対の正規化済みパスを受け取る。
 * インラインコードは、先頭の要素がリポジトリに実在するものだけをパスとみなす
 * (`owner/repo`・`fs/promises`・ドメイン名などを拾わないため)。リンクは常に検査する。
 */
export function checkNewAdrPaths(
  fileName: string,
  text: string,
  exists: (repoPath: string) => boolean
): Issue[] {
  return pathRefs(text).flatMap((r) => {
    if (r.base === 'root' && !exists(r.path.split('/')[0])) return [];
    const joined = r.base === 'adr' ? `${ADR_DIR}/${r.path}` : r.path;
    const p = posixNormalize(joined);
    if (p !== null && exists(p)) return [];
    return [
      {
        file: fileName,
        level: 'error' as const,
        message: `${r.line}行目: 参照しているパス \`${r.path}\` がリポジトリに無い`,
      },
    ];
  });
}

/** `a/b/../c/` → `a/c`。リポジトリの外に出るなら null。 */
function posixNormalize(p: string): string | null {
  const out: string[] = [];
  for (const seg of p.split('/')) {
    if (seg === '' || seg === '.') continue;
    if (seg === '..') {
      if (out.length === 0) return null;
      out.pop();
    } else out.push(seg);
  }
  return out.join('/');
}

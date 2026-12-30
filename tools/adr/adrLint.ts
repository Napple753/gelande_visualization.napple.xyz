// ADR lint(docs/adr/20261230123554)。
//
//   node tools/adr/adrLint.ts                           作業ツリーを HEAD と比較して検査
//   node tools/adr/adrLint.ts --staged --msg-file <f>   index を HEAD と比較(commit-msg フック)
//   node tools/adr/adrLint.ts --range <base>            HEAD の全体検査 + <base>..HEAD の各コミットを検査(CI)
//   node tools/adr/adrLint.ts --index                   索引を作業ツリーの ADR から生成して標準出力に表示(コミットしない)
//
// 検査するモードでは、ADR 本体の検査に加えて次を行う。
// - ADR 以外のファイルが Superseded な ADR を参照していないか(警告)
// - 新規 ADR(比較元に無い ADR)が参照するパスが存在するか(エラー)
//
// 既存 ADR の変更は、コミットメッセージに `ADR-Edit-Allowed: <理由>` があるコミットに限り許可する。

import { execFileSync } from 'child_process';
import fs from 'fs';
import path from 'path';
import {
  ADR_DIR,
  type Issue,
  NON_ADR_FILES,
  checkAdrFile,
  checkAdrSet,
  checkImmutableChange,
  checkNewAdrPaths,
  checkSupersededRefs,
  hasEditAllowedTrailer,
  renderIndex,
} from './adr.ts';
import { REPO_ROOT } from './paths.ts';

/** Superseded な ADR への参照を探さないパス(ADR 自身と、ADR の ID を検査用の例として使う lint のテスト)。 */
const REF_SCAN_EXCLUDES = [ADR_DIR, 'tools/adr/adr.test.ts', 'tools/adr/adrHook.test.ts'];

function git(args: string[]): string {
  return execFileSync('git', args, {
    cwd: REPO_ROOT,
    encoding: 'utf8',
    maxBuffer: 64 << 20,
    stdio: ['ignore', 'pipe', 'pipe'],
  });
}

function tryGit(args: string[]): string | null {
  try {
    return git(args);
  } catch {
    return null;
  }
}

/** rev の docs/adr/ 直下の .md(ファイル名 → 本文)。rev が無ければ空。 */
function readTree(rev: string): Map<string, string> {
  const files = new Map<string, string>();
  const list = tryGit(['ls-tree', '--name-only', `${rev}:${ADR_DIR}`]);
  for (const name of (list ?? '').split('\n')) {
    if (!name.endsWith('.md') || NON_ADR_FILES.has(name)) continue;
    files.set(name, git(['show', `${rev}:${ADR_DIR}/${name}`]));
  }
  return files;
}

function readIndex(): Map<string, string> {
  const files = new Map<string, string>();
  for (const p of git(['ls-files', '--', `${ADR_DIR}/*.md`]).split('\n')) {
    const name = path.posix.basename(p);
    if (!p || path.posix.dirname(p) !== ADR_DIR || NON_ADR_FILES.has(name)) continue;
    files.set(name, git(['show', `:${p}`]));
  }
  return files;
}

export function readWorkingTree(): Map<string, string> {
  const dir = path.join(REPO_ROOT, ADR_DIR);
  const files = new Map<string, string>();
  for (const name of fs.readdirSync(dir).sort()) {
    if (!name.endsWith('.md') || NON_ADR_FILES.has(name)) continue;
    files.set(name, fs.readFileSync(path.join(dir, name), 'utf8'));
  }
  return files;
}

function checkContents(files: Map<string, string>): Issue[] {
  return [...[...files].flatMap(([name, text]) => checkAdrFile(name, text)), ...checkAdrSet(files)];
}

/** 比較対象(作業ツリー・index・HEAD)ごとの読み出し方。 */
interface Target {
  /** git grep のオプション(作業ツリーなら --untracked、index なら --cached)。パターンより前に置く。 */
  grepOpts: string[];
  /** git grep の対象コミット。パターンより後に置き、出力のパスの前に `<rev>:` が付く。 */
  grepRev: string | null;
  /** パスの一覧を得る git コマンド(ファイルのみ。ディレクトリは親パスから補う)。 */
  lsArgs: string[];
  /** モード付きの一覧を得る git コマンド(mode 160000 の submodule を見分ける)。 */
  modeArgs: string[];
}

const WORKING: Target = {
  grepOpts: ['--untracked'],
  grepRev: null,
  lsArgs: ['ls-files', '--cached', '--others', '--exclude-standard'],
  modeArgs: ['ls-files', '--stage'],
};
const STAGED: Target = {
  grepOpts: ['--cached'],
  grepRev: null,
  lsArgs: ['ls-files', '--cached'],
  modeArgs: ['ls-files', '--stage'],
};
const commitTarget = (rev: string): Target => ({
  grepOpts: [],
  grepRev: rev,
  lsArgs: ['ls-tree', '-r', '--name-only', rev],
  modeArgs: ['ls-tree', '-r', rev],
});

/** ADR 以外のファイルにある、Superseded な ADR への参照(警告)。 */
function checkRefs(target: Target, files: Map<string, string>): Issue[] {
  const out = tryGit([
    'grep',
    '-z',
    '-n',
    '-I',
    ...target.grepOpts,
    '-E',
    String.raw`(docs/adr/|ADR ?)[0-9]{14}`,
    ...(target.grepRev ? [target.grepRev] : []),
    '--',
    '.',
    ...REF_SCAN_EXCLUDES.map((p) => `:(exclude)${p}`),
  ]);
  // 1 行は `[rev:]path\0lineno\0text`。近傍判定のため、ファイルごとに疎な行配列にする。
  const byFile = new Map<string, string[]>();
  for (const rec of (out ?? '').split('\n')) {
    const [file, lineNo, text] = rec.split('\0');
    if (!file || !lineNo) continue;
    const name = target.grepRev ? file.slice(target.grepRev.length + 1) : file;
    const lines = byFile.get(name) ?? [];
    lines[Number(lineNo) - 1] = text;
    byFile.set(name, lines);
  }
  return [...byFile].flatMap(([file, lines]) =>
    checkSupersededRefs(
      file,
      Array.from(lines, (l) => l ?? ''),
      files
    )
  );
}

// .gitignore 対象(取得データ・生成物など)はリポジトリに無くても正当なので、存在を問わない。
// 判定は今の作業ツリーの無視規則で行い、同じパスを何度も問い合わせないよう結果を覚えておく。
const ignoredCache = new Map<string, boolean>();
const ignored = (p: string): boolean => {
  let hit = ignoredCache.get(p);
  if (hit === undefined) {
    hit =
      tryGit(['check-ignore', '-q', '--no-index', p]) !== null ||
      tryGit(['check-ignore', '-q', '--no-index', `${p}/`]) !== null;
    ignoredCache.set(p, hit);
  }
  return hit;
};

/** target(作業ツリー・index・コミット)に、パスが存在するかの判定。 */
function existsIn(target: Target): (p: string) => boolean {
  const known = new Set<string>();
  for (const f of git(target.lsArgs).split('\n').filter(Boolean)) {
    const parts = f.split('/');
    for (let i = 1; i <= parts.length; i++) known.add(parts.slice(0, i).join('/'));
  }
  const submodules = git(target.modeArgs)
    .split('\n')
    .filter((l) => l.startsWith('160000 '))
    .map((l) => l.slice(l.indexOf('\t') + 1));
  // submodule の中身は親リポジトリの一覧に現れないので、存在を問わない
  const inSubmodule = (p: string) => submodules.some((s) => p.startsWith(`${s}/`));
  return (p: string) => p === '' || known.has(p) || inSubmodule(p) || ignored(p);
}

/**
 * before に無い(新規の)ADR が参照するパスの存在検査。
 * パスは作成時に検査する。createdIn が ADR を足したコミットを返すときは、
 * そのコミットから target(HEAD)までのどこかの時点で存在したパスならよい。つまり、足したコミットの
 * ツリーか target にあるか、その間のコミットで追加・削除されたパス。同じ範囲の後のコミットで参照先を
 * 消しても、書いた時点で正しかった ADR はエラーにしない。target も見るのは、後から書き換える状態行
 * (Superseded by のリンク)が、足した時点にはまだ無い ADR を指すため。
 */
function checkNewPaths(
  target: Target,
  before: Map<string, string>,
  after: Map<string, string>,
  createdIn: (name: string) => string | null = () => null
) {
  const now = existsIn(target);
  const atCreation = new Map<string, (p: string) => boolean>();
  const touchedSince = (rev: string, p: string) =>
    git(['log', '-1', '-m', '--full-history', '--format=%H', `${rev}..HEAD`, '--', p]).trim() !==
    '';
  const existsFor = (name: string) => {
    const rev = createdIn(name);
    if (!rev) return now;
    if (!atCreation.has(rev)) atCreation.set(rev, existsIn(commitTarget(rev)));
    const then = atCreation.get(rev)!;
    return (p: string) => now(p) || then(p) || touchedSince(rev, p);
  };
  return [...after]
    .filter(([name]) => !before.has(name))
    .flatMap(([name, text]) => checkNewAdrPaths(name, text, existsFor(name)));
}

function checkAll(
  target: Target,
  before: Map<string, string>,
  after: Map<string, string>,
  createdIn?: (name: string) => string | null
) {
  return [
    ...checkContents(after),
    ...checkNewPaths(target, before, after, createdIn),
    ...checkRefs(target, after),
  ];
}

export function checkChanges(before: Map<string, string>, after: Map<string, string>): Issue[] {
  return [...before].flatMap(([name, text]) =>
    checkImmutableChange(name, text, after.get(name) ?? null)
  );
}

function report(issues: Issue[]): number {
  for (const i of issues) {
    const file = i.repoRelative ? i.file : `${ADR_DIR}/${i.file}`;
    console.error(`${i.level === 'error' ? 'ERROR' : 'WARN '} ${file}: ${i.message}`);
  }
  const errors = issues.filter((i) => i.level === 'error').length;
  if (errors > 0) {
    console.error(
      `\nADR lint: ${errors} 件のエラー(docs/adr/20261230123554・20261230123552・20261230123553)。` +
        `既存 ADR の機械的な一括修正など正当な変更は、コミットメッセージに` +
        ` \`ADR-Edit-Allowed: <理由>\` を付ける。`
    );
  }
  return errors > 0 ? 1 : 0;
}

function main(argv: string[]): number {
  const opt = (name: string) => {
    const i = argv.indexOf(name);
    return i === -1 ? null : (argv[i + 1] ?? null);
  };

  if (argv.includes('--range')) {
    const base = opt('--range');
    if (!base) throw new Error('--range <base> が必要');
    // 新規 ADR を足したコミット(<base>..HEAD のうち最初に足したもの)。マージコミットが足した
    // 場合も拾うよう -m を付ける。パスは作成時に検査する
    const createdIn = (name: string) =>
      git([
        'log',
        '-m',
        '--diff-filter=A',
        '--format=%H',
        '--reverse',
        `${base}..HEAD`,
        '--',
        `${ADR_DIR}/${name}`,
      ])
        .split('\n')
        .find(Boolean) ?? null;
    const issues = checkAll(commitTarget('HEAD'), readTree(base), readTree('HEAD'), createdIn);
    const revs = git(['rev-list', '--no-merges', `${base}..HEAD`])
      .split('\n')
      .filter(Boolean);
    for (const rev of revs) {
      if (hasEditAllowedTrailer(git(['log', '-1', '--format=%B', rev]))) continue;
      const parent = tryGit(['rev-parse', '--verify', '--quiet', `${rev}^`])?.trim();
      if (!parent) continue;
      const found = checkChanges(readTree(parent), readTree(rev));
      issues.push(...found.map((i) => ({ ...i, message: `${rev.slice(0, 7)}: ${i.message}` })));
    }
    return report(issues);
  }

  if (argv.includes('--staged')) {
    const msgFile = opt('--msg-file');
    const message = msgFile ? fs.readFileSync(path.resolve(REPO_ROOT, msgFile), 'utf8') : '';
    const before = readTree('HEAD');
    const after = readIndex();
    const issues = checkAll(STAGED, before, after);
    if (!hasEditAllowedTrailer(message)) issues.push(...checkChanges(before, after));
    return report(issues);
  }

  if (argv.includes('--index')) {
    // `| head` などで読み手が先に閉じても、エラーにせず終える
    process.stdout.on('error', (e: NodeJS.ErrnoException) => {
      if (e.code === 'EPIPE') process.exit(0);
      throw e;
    });
    process.stdout.write(renderIndex(readWorkingTree()));
    return 0;
  }

  const before = readTree('HEAD');
  const after = readWorkingTree();
  return report([...checkAll(WORKING, before, after), ...checkChanges(before, after)]);
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(import.meta.filename)) {
  process.exitCode = main(process.argv.slice(2));
}

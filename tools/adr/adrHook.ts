// Claude Code の PreToolUse フック(docs/adr/20261230123554)。stdin のフック入力を読み、
// docs/adr/ への違反する書き込みを exit 2 で止める(stderr が Claude に返る)。
//
// 止めるのはコミット済み(HEAD にある)ADR への違反だけ。未コミットの ADR は下書きとして
// 自由に直せるようにし、書式・Date 行・Supersede の整合は commit-msg フックと CI の lint に任せる。
//
// - Edit / MultiEdit / Write: コミット済み ADR は書き込み後の内容で不変性を検査する。
//   新規 ADR はファイル名と ID(作成時の UTC の日時か・重複)だけを見る。
// - Bash: docs/adr/ を書き換えうるコマンドは、対象がすべて未コミットの ADR と特定できる
//   ときだけ通す。それ以外は止め、Edit / Write を使わせる。

import { execFileSync } from 'child_process';
import fs from 'fs';
import path from 'path';
import {
  FILE_NAME_MESSAGE,
  type Issue,
  NON_ADR_FILES,
  adrNumber,
  checkImmutableChange,
  formatIdTime,
  idTime,
} from './adr.ts';
import { REPO_ROOT } from './paths.ts';

const ADR_DIR = path.join(REPO_ROOT, 'docs/adr');

interface HookInput {
  tool_name: string;
  tool_input: {
    file_path?: string;
    content?: string;
    old_string?: string;
    new_string?: string;
    replace_all?: boolean;
    edits?: { old_string: string; new_string: string; replace_all?: boolean }[];
    command?: string;
  };
}

/** 書き込み系の操作。`cd docs/adr` した後なら対象パスに docs/adr が現れないので単独でも見る。 */
const WRITE_OP =
  /\b(?:sed|perl)\b[^|;&]*\s-[a-zA-Z]*i|>|\btee\b|\b(?:mv|cp|rm|truncate|touch|ln|patch)\b|\bgit\s+(?:mv|rm|checkout|restore|apply|stash)\b/;

/** 同じコマンド区間(&& ; | 改行で区切る)に書き込み操作と docs/adr の両方があるか。 */
const SEGMENT_WRITE_PATTERNS = [
  /\b(?:sed|perl)\b.*\s-[a-zA-Z]*i\b.*docs\/adr/, // in-place 編集
  />>?\s*\S*docs\/adr/, // リダイレクト
  /\btee\b.*docs\/adr/,
  /\b(?:mv|cp|rm|truncate|touch|ln|patch)\b.*docs\/adr/,
  /\bgit\s+(?:mv|rm|checkout|restore|apply|stash)\b.*docs\/adr/,
];

/** コマンド中の docs/adr 配下のパス(`docs/adr/` から始まる部分)。 */
const ADR_PATH_RE = /docs\/adr(?:\/[^\s'"`;|&<>()]*)?/g;

/** HEAD に存在するか(コミット済みか)。repoPath は `docs/adr/...`。 */
function committedInHead(repoPath: string): boolean {
  try {
    execFileSync('git', ['cat-file', '-e', `HEAD:${repoPath}`], {
      cwd: REPO_ROOT,
      stdio: 'ignore',
    });
    return true;
  } catch {
    return false;
  }
}

/** 書き込み対象と見なすパスがすべて未コミットの ADR ファイルか。 */
function onlyUncommittedAdrs(command: string, isCommitted: (repoPath: string) => boolean): boolean {
  const paths = command.match(ADR_PATH_RE) ?? [];
  return (
    paths.length > 0 &&
    paths.every((p) => {
      const name = p.slice('docs/adr/'.length);
      return (
        p.startsWith('docs/adr/') &&
        !name.includes('/') &&
        !/[*?[\]{}]/.test(name) &&
        adrNumber(name) !== null &&
        !NON_ADR_FILES.has(name) &&
        !isCommitted(p)
      );
    })
  );
}

export function checkBashCommand(
  command: string,
  isCommitted: (repoPath: string) => boolean = committedInHead
): string | null {
  if (!command.includes('docs/adr')) return null;
  const segments = command.split(/&&|\|\||[;|\n]/);
  const cdIntoAdr = segments.some((s) => /^\s*(?:cd|pushd)\s+\S*docs\/adr/.test(s));
  // 出力の捨て先・fd の付け替えはファイルを書き換えないので除いて判定する
  const withoutHarmless = command.replace(/\d?>>?\s*\/dev\/null|\d?>&\d/g, '');
  const hit =
    segments.some((s) => SEGMENT_WRITE_PATTERNS.some((re) => re.test(s))) ||
    (cdIntoAdr && WRITE_OP.test(withoutHarmless));
  if (!hit) return null;
  // 対象を特定できる未コミット ADR だけなら通す(cd した後は対象が特定できないので止める)
  if (!cdIntoAdr && onlyUncommittedAdrs(command, isCommitted)) return null;
  return 'コミット済み ADR・テンプレートを Bash で書き換えない(対象を特定できないコマンドも止める)。未コミット ADR の削除・改名は、パスを docs/adr/<ID>-....md の形で明示すれば Bash でも行える。旧 ADR の状態行の変更は Edit ツールで、新規 ADR の作成は ID も検査される Write ツールで行う(docs/adr/20261230123554)。';
}

function applyEdit(text: string, oldStr: string, newStr: string, all?: boolean): string {
  return all ? text.split(oldStr).join(newStr) : text.replace(oldStr, () => newStr);
}

/** 新規 ADR の ID が作成時の日時と見なせる範囲(時計のずれと、書き始めてから書き込むまでの時間)。 */
const ID_FUTURE_TOLERANCE_MS = 5 * 60 * 1000;
const ID_PAST_TOLERANCE_MS = 24 * 60 * 60 * 1000;

function headVersion(fileName: string): string | null {
  try {
    return execFileSync('git', ['show', `HEAD:docs/adr/${fileName}`], {
      cwd: REPO_ROOT,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    });
  } catch {
    return null;
  }
}

export function checkFileWrite(input: HookInput, now: Date = new Date()): Issue[] {
  const filePath = input.tool_input.file_path;
  if (!filePath) return [];
  const abs = path.resolve(filePath);
  if (path.dirname(abs) !== ADR_DIR || !abs.endsWith('.md')) return [];
  const name = path.basename(abs);
  if (NON_ADR_FILES.has(name)) return [];

  const current = fs.existsSync(abs) ? fs.readFileSync(abs, 'utf8') : null;
  let next: string;
  if (input.tool_name === 'Write') {
    next = input.tool_input.content ?? '';
  } else if (current === null) {
    return []; // 存在しないファイルへの Edit はツール側で失敗する
  } else if (input.tool_name === 'MultiEdit') {
    next = (input.tool_input.edits ?? []).reduce(
      (t, e) => applyEdit(t, e.old_string, e.new_string, e.replace_all),
      current
    );
  } else {
    next = applyEdit(
      current,
      input.tool_input.old_string ?? '',
      input.tool_input.new_string ?? '',
      input.tool_input.replace_all
    );
  }

  const committed = headVersion(name);
  if (committed !== null) {
    // コミット済み: 状態行の Superseded 化以外は止める。書式は見ない。
    return checkImmutableChange(name, committed, next);
  }

  // 未コミット ADR の書式・Date 行・Supersede の整合は commit-msg フックと CI で検査する
  if (current !== null) return [];
  return checkNewAdrName(name, fs.readdirSync(ADR_DIR), now);
}

/** 新規 ADR のファイル名と ID の検査。existing は docs/adr/ 直下のファイル名。 */
export function checkNewAdrName(name: string, existing: string[], now: Date): Issue[] {
  const n = adrNumber(name);
  const err = (message: string): Issue[] => [{ file: name, level: 'error', message }];
  const hint = `(今なら ${formatIdTime(now)})`;
  if (n === null) return err(FILE_NAME_MESSAGE + hint);
  const t = idTime(n);
  if (!t) return err('ID が UTC の日時(YYYYMMDDHHMMSS)として正しくない' + hint);
  const age = now.getTime() - t.getTime();
  if (age < -ID_FUTURE_TOLERANCE_MS || age > ID_PAST_TOLERANCE_MS) {
    return err(`ID は作成時の UTC の日時にする${hint}`);
  }
  const dup = existing.find((f) => f !== name && adrNumber(f) === n);
  if (dup) return err(`ID が ${dup} と重複している`);
  return [];
}

function main(): number {
  const input = JSON.parse(fs.readFileSync(0, 'utf8')) as HookInput;
  if (input.tool_name === 'Bash') {
    const msg = checkBashCommand(input.tool_input.command ?? '');
    if (msg) {
      console.error(msg);
      return 2;
    }
    return 0;
  }
  const issues = checkFileWrite(input);
  if (issues.length === 0) return 0;
  for (const i of issues) console.error(`docs/adr/${i.file}: ${i.message}`);
  console.error(
    '\n(docs/adr/20261230123554・20261230123552・20261230123553。コミット済み ADR への正当な一括修正が必要なら、ユーザーに手作業での実施を依頼する)'
  );
  return 2;
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(import.meta.filename)) {
  process.exitCode = main();
}

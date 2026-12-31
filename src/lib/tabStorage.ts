// 開いているファイルを、このタブにだけ残す。ページを読み直しても続きから見られるようにする。
// sessionStorage なので、タブを閉じると消え、ほかのタブからは見えない。
import type { LogFile } from '@/core/index.ts';
import { packPoints, unpackPoints } from '@/saved/format.ts';

const FILES = 'openFiles';
const KEY = 'openKey';

/** 残せなければ false を返す(容量の超過や、sessionStorage が使えない環境)。 */
export function keepFiles(files: LogFile[]): boolean {
  try {
    // 入らなかったときに、前のファイルが残らないようにする。
    sessionStorage.removeItem(FILES);
    if (!files.length) return true;
    const packed = files.map((f) => ({ name: f.name, points: packPoints(f.points) }));
    sessionStorage.setItem(FILES, JSON.stringify(packed));
    return true;
  } catch {
    return false;
  }
}

/** 見ている日付、または全体 */
export function keepKey(key: string) {
  try {
    sessionStorage.setItem(KEY, key);
  } catch {
    // 残せなくても、読み直したときに最初の表示になるだけ。
  }
}

export function keptFiles(): { files: LogFile[]; key: string } | null {
  try {
    const packed = JSON.parse(sessionStorage.getItem(FILES) ?? 'null') as
      { name: string; points: ReturnType<typeof packPoints> }[] | null;
    if (!packed?.length) return null;
    return {
      files: packed.map((f) => ({ name: f.name, points: unpackPoints(f.points) })),
      key: sessionStorage.getItem(KEY) ?? '',
    };
  } catch {
    return null;
  }
}

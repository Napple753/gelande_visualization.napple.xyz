import { reactive } from 'vue';
import type { TimeRange } from '@/core/index.ts';

// localStorage が使えない環境(プライベートブラウズなど)では、ページを開いている間だけ保持する。
const memory = reactive(new Map<string, string>());

function read(key: string): string {
  const cached = memory.get(key);
  if (cached !== undefined) return cached;
  try {
    return localStorage.getItem(key) ?? '';
  } catch {
    return '';
  }
}

function write(key: string, value: string) {
  memory.set(key, value);
  try {
    if (value) localStorage.setItem(key, value);
    else localStorage.removeItem(key);
  } catch {
    // memory に残っているので、このページでは使える。
  }
}

/** 保存したページの値を、このページの中でだけ使う。端末に残っている値より優先する。 */
export function overrideStorage(kind: 'name' | 'stop', id: string, value: string) {
  memory.set(`${kind}:${id}`, value);
}

/** スキー場名や題名。id は日付、または `all:日付_日付…`。 */
export const getName = (id: string) => read(`name:${id}`);
export const setName = (id: string, name: string) => write(`name:${id}`, name.trim());

export function getStops(date: string): TimeRange[] {
  try {
    const v: unknown = JSON.parse(read(`stop:${date}`) || '[]');
    if (!Array.isArray(v)) return [];
    return v.filter(
      (r): r is TimeRange => Array.isArray(r) && r.length === 2 && r.every(Number.isFinite)
    );
  } catch {
    return [];
  }
}

export const setStops = (date: string, stops: TimeRange[]) =>
  write(`stop:${date}`, stops.length ? JSON.stringify(stops) : '');

/** 地図の見た目の設定。中身の検査は読む側で行う。 */
export function readDisplay(): unknown {
  try {
    return JSON.parse(localStorage.getItem('mapDisplay') ?? 'null');
  } catch {
    return null;
  }
}

export function writeDisplay(value: object) {
  try {
    localStorage.setItem('mapDisplay', JSON.stringify(value));
  } catch {
    // 保存できなくても、このページを開いている間は使える。
  }
}

/** 画面の配色。index.html も、描き始める前に同じキーを読む。 */
export const readTheme = () => read('theme');
export const writeTheme = (theme: string) => write('theme', theme);

/** アプリとして追加する案内に答えたか。 */
export const isInstallAnswered = () => read('installAnswered') !== '';
export const setInstallAnswered = () => write('installAnswered', '1');

/** 利用状況の計測を止めたか。 */
export const isAnalyticsOff = () => read('analyticsOff') !== '';
export const setAnalyticsOff = (off: boolean) => write('analyticsOff', off ? '1' : '');

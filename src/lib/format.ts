import { dateKey, JST, type Log } from '@/core/index.ts';

const jst = (t: number) => new Date((t + JST) * 1000);

/** 時刻(9:05) */
export function clock(t: number): string {
  const d = jst(t);
  return `${d.getUTCHours()}:${String(d.getUTCMinutes()).padStart(2, '0')}`;
}

/** <input type="time"> の値(09:05) */
export const timeValue = (t: number) => jst(t).toISOString().slice(11, 16);

/** <input type="time"> の値を、base と同じ日の時刻に直す。 */
export function parseTimeValue(value: string, base: number): number | null {
  const m = /^(\d{1,2}):(\d{2})/.exec(value);
  if (!m) return null;
  const midnight = Math.floor((base + JST) / 86400) * 86400 - JST;
  return midnight + +m[1] * 3600 + +m[2] * 60;
}

/** 日付のキー(2026-12-30)を短く書く(12/30) */
export const shortDate = (key: string) => `${+key.slice(5, 7)}/${+key.slice(8)}`;

/** 12月30日 */
export const monthDay = (key: string) => `${+key.slice(5, 7)}月${+key.slice(8)}日`;

/** 2026年12月30日(水) */
export function fullDate(t: number): string {
  const d = jst(t);
  return `${d.getUTCFullYear()}年${monthDay(dateKey(t))}(${'日月火水木金土'[d.getUTCDay()]})`;
}

/** スキー場名が分からない記録の見出し */
export const logTitle = ({ kind, groups }: Log) =>
  kind === 'trip' ? `${groups.length}日間の滑走ログ` : '滑走ログ';

/** 記録の日時。1 日なら時刻、複数日なら滑走した日数を添える。 */
export function logWhen({ points, kind, groups }: Log): string {
  const [a, b] = [points[0].t, points[points.length - 1].t];
  return kind === 'trip'
    ? `${fullDate(a)}–${fullDate(b)} 滑走${groups.length}日`
    : `${fullDate(a)} ${clock(a)}–${clock(b)}`;
}

/** 12/30 9:05–15:10。日をまたぐときは終わりにも日付を付ける。 */
export function timeSpan(a: number, b: number): string {
  const [ka, kb] = [dateKey(a), dateKey(b)];
  return `${shortDate(ka)} ${clock(a)}–${ka === kb ? '' : `${shortDate(kb)} `}${clock(b)}`;
}

/** 2026/12/30 09:05:12 */
export const dateTime = (t: number) =>
  jst(Math.floor(t)).toISOString().slice(0, 19).replaceAll('-', '/').replace('T', ' ');

/** 再生位置などの時間の長さ(01:02:03) */
export function hms(seconds: number): string {
  const s = Math.floor(seconds);
  return [s / 3600, (s / 60) % 60, s % 60]
    .map((v) => String(Math.floor(v)).padStart(2, '0'))
    .join(':');
}

export const integer = (v: number) => Math.round(v).toLocaleString('ja-JP');
export const km = (m: number) => (m / 1000).toFixed(1);

export function duration(seconds: number): string {
  const m = Math.round(seconds / 60);
  return `${m >= 60 ? `${Math.floor(m / 60)}時間` : ''}${m % 60}分`;
}

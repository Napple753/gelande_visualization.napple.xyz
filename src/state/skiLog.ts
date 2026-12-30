import { computed, inject, type InjectionKey, provide, ref, shallowRef } from 'vue';
import {
  analyse,
  buildTimeline,
  combineDays,
  correctedPoints,
  type DayLog,
  type Log,
  type LogFile,
  mergeFiles,
  parseGpx,
  splitDays,
  type TimeRange,
  type TrackPoint,
  writeGpx,
} from '@/core/index.ts';
import type { CourseData } from '@/courses/format.ts';
import { loadCourses } from '@/courses/load.ts';
import { resortName } from '@/courses/overlay.ts';
import { shortDate } from '@/lib/format.ts';
import { getName, getStops, setName, setStops } from '@/lib/storage.ts';
import { fillElevation } from '@/terrain/terrain.ts';
import { messageOf, NoTrackError } from './messages.ts';

/** 全体表示の key。日ごとの表示では日付(YYYY-MM-DD)。 */
export const ALL = 'all';

interface Day {
  points: TrackPoint[];
  stops: TimeRange[];
  log: DayLog;
}

function analyseDay(date: string, points: TrackPoint[]): Day {
  const stops = getStops(date);
  if (stops.length) {
    // 保存した停止は、同じ日の別の GPX には合わないことがある。そのときは使わない。
    try {
      const log = analyse(points, stops);
      if (log.groups.length) return { points, stops, log };
    } catch {
      // 停止なしで解析し直す。
    }
  }
  return { points, stops: [], log: analyse(points) };
}

function analyseFiles(files: LogFile[]) {
  const days = new Map<string, Day>();
  const skipped: string[] = [];
  let error: unknown = new NoTrackError();
  for (const [date, points] of splitDays(mergeFiles(files))) {
    try {
      days.set(date, analyseDay(date, points));
    } catch (e) {
      error = e;
      skipped.push(date);
    }
  }
  if (!days.size) throw error;
  return { days, skipped };
}

/** 読み込んだ記録と、表示中の日を持つ。 */
export function createSkiLog() {
  /** 上(先頭)にあるほど優先 */
  const files = shallowRef<LogFile[]>([]);
  const days = shallowRef(new Map<string, Day>());
  const key = ref('');
  const busy = ref(false);
  /** 開始画面に出すエラー */
  const error = ref('');
  /** 結果画面に出す知らせ */
  const notice = ref('');
  /** 開く・切り替えるたびに変わる。地形とカメラを作り直す合図。 */
  const viewId = ref(0);

  const dates = computed(() => [...days.value.keys()]);
  const log = computed<Log | null>(() => {
    if (key.value !== ALL) return days.value.get(key.value)?.log ?? null;
    return combineDays([...days.value].map(([date, d]) => ({ date, log: d.log })));
  });
  const timeline = computed(() => (log.value ? buildTimeline(log.value) : null));
  const shownDates = computed(() => (key.value === ALL ? dates.value : [key.value]));
  const stops = computed(() =>
    shownDates.value.flatMap((date) =>
      (days.value.get(date)?.stops ?? []).map((range, index) => ({ date, range, index }))
    )
  );
  const nameId = computed(() =>
    key.value === ALL ? `${ALL}:${dates.value.join('_')}` : key.value
  );
  const courses = shallowRef<CourseData | null>(null);
  /** 登録されたスキー場の範囲から推定した名前 */
  const guessed = computed(() => {
    const data = courses.value;
    return new Map(
      [...days.value].map(([date, d]) => [date, data ? resortName(data, d.log) : ''] as const)
    );
  });
  /** その日のスキー場名。入力した名前が無ければ、推定した名前。 */
  const nameOf = (date: string) => getName(date) || guessed.value.get(date) || '';
  const name = computed({
    get: () => (key.value === ALL ? getName(nameId.value) : nameOf(key.value)),
    set: (v) => setName(nameId.value, v),
  });

  function show(next: string) {
    key.value = next;
    viewId.value++;
  }

  /** 解析してから入れ替える。失敗したら例外を投げ、今の表示は変えない。 */
  function apply(next: LogFile[], wanted?: string) {
    const result = analyseFiles(next);
    files.value = next;
    days.value = result.days;
    const many = result.days.size > 1;
    const usable = wanted === ALL ? many : wanted !== undefined && result.days.has(wanted);
    show(usable ? wanted! : many ? ALL : [...result.days.keys()][0]);
    return result.skipped;
  }

  const skippedNotice = (skipped: string[]) =>
    skipped.length
      ? `${skipped.map(shortDate).join('、')} はリフトの乗車が見つからず、表示から除きました。`
      : '';

  /** ファイルを読み込む。add なら今の表示に足し、そうでなければ入れ替える。 */
  async function open(list: Iterable<File>, add: boolean) {
    const sources = [...list];
    if (!sources.length || busy.value) return;
    busy.value = true;
    // 名前とコースは補助の情報なので、読み込めなくても続ける。
    loadCourses().then((data) => (courses.value = data), console.warn);
    error.value = notice.value = '';
    try {
      const loaded: LogFile[] = [];
      const empty: string[] = [];
      for (const f of sources) {
        const points = await fillElevation(parseGpx(await f.text()));
        if (points.length) loaded.push({ name: f.name, points });
        else empty.push(f.name);
      }
      if (!loaded.length) throw new NoTrackError();
      loaded.sort((a, b) => a.points[0].t - b.points[0].t);
      const skipped = apply(add ? [...files.value, ...loaded] : loaded);
      notice.value = [
        skippedNotice(skipped),
        empty.length ? `${empty.join('、')} には時刻つきの軌跡がありませんでした。` : '',
      ].join('');
    } catch (e) {
      const message = messageOf(e);
      if (log.value) notice.value = message;
      else error.value = message;
    } finally {
      busy.value = false;
    }
  }

  function changeFiles(next: LogFile[]) {
    try {
      notice.value = skippedNotice(apply(next, key.value));
    } catch (e) {
      notice.value = messageOf(e);
    }
  }

  /** ファイルの優先順位を 1 つ上げる(-1)・下げる(1)。 */
  function moveFile(index: number, by: -1 | 1) {
    const next = [...files.value];
    [next[index], next[index + by]] = [next[index + by], next[index]];
    changeFiles(next);
  }

  const removeFile = (index: number) => changeFiles(files.value.filter((_, i) => i !== index));

  /** 停止を反映する。滑走やリフトが残らないときは反映せず、false を返す。 */
  function changeStops(date: string, next: TimeRange[]): boolean {
    const day = days.value.get(date);
    if (!day) return false;
    try {
      // 原点を変えないことで、読み込み済みの地形をそのまま使う。
      const result = analyse(day.points, next, day.log);
      if (!result.groups.length) return false;
      days.value = new Map(days.value).set(date, { ...day, stops: next, log: result });
      setStops(date, next);
      return true;
    } catch {
      return false;
    }
  }

  const addStop = (date: string, range: TimeRange) =>
    changeStops(date, [...(days.value.get(date)?.stops ?? []), range]);
  const removeStop = (date: string, index: number) =>
    changeStops(
      date,
      (days.value.get(date)?.stops ?? []).filter((_, i) => i !== index)
    );

  /** 合成・停止・休憩を反映した GPX を作る。日ごとに trk を分ける。 */
  function exportGpx(skiAreaOnly: boolean) {
    const tracks = shownDates.value.map((date) => {
      const d = days.value.get(date)!;
      return {
        name: `${date} ${nameOf(date)}`.trim(),
        points: correctedPoints(d.points, d.log, d.stops, skiAreaOnly),
      };
    });
    const range = [...new Set([shownDates.value[0], shownDates.value.at(-1)])].join('_');
    return {
      fileName: `ski-${range}-fixed.gpx`,
      text: writeGpx(tracks),
      count: tracks.reduce((s, t) => s + t.points.length, 0),
    };
  }

  return {
    files,
    dates,
    key,
    log,
    timeline,
    stops,
    name,
    nameOf,
    viewId,
    busy,
    error,
    notice,
    open,
    show,
    moveFile,
    removeFile,
    addStop,
    removeStop,
    exportGpx,
  };
}

export type SkiLog = ReturnType<typeof createSkiLog>;

const KEY: InjectionKey<SkiLog> = Symbol('skiLog');

export function provideSkiLog(): SkiLog {
  const store = createSkiLog();
  provide(KEY, store);
  return store;
}

export function useSkiLog(): SkiLog {
  const store = inject(KEY);
  if (!store) throw new Error('provideSkiLog が呼ばれていない');
  return store;
}

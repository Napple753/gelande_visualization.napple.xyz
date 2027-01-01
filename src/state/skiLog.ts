import { computed, inject, type InjectionKey, provide, ref, shallowRef, watch } from 'vue';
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
  toLat,
  toLon,
  type TrackPoint,
  writeGpx,
} from '@/core/index.ts';
import type { CourseData } from '@/courses/format.ts';
import { loadCourses } from '@/courses/load.ts';
import { resortName } from '@/courses/overlay.ts';
import { subsetCourses } from '@/courses/subset.ts';
import { track } from '@/lib/analytics.ts';
import { defaultTitle, shortDate } from '@/lib/format.ts';
import type { DisplaySettings } from './display.ts';
import { getName, getStops, overrideStorage, setName, setStops } from '@/lib/storage.ts';
import { keepFiles, keepKey, keptFiles } from '@/lib/tabStorage.ts';
import {
  embed,
  packPoints,
  packTerrain,
  type SavedData,
  unpackPoints,
  unpackTerrain,
} from '@/saved/format.ts';
import { loadTemplate } from '@/saved/template.ts';
import { fillElevation, loadTerrain, type Terrain, terrainArea } from '@/terrain/terrain.ts';
import { codeOf, messageOf, NoTrackError } from './messages.ts';

/** 全体表示の key。日ごとの表示では日付(YYYY-MM-DD)。 */
export const ALL = 'all';

interface Day {
  points: TrackPoint[];
  stops: TimeRange[];
  log: DayLog;
  /** 停止の指定で、スキー場にいた時間が短くなった。log の原点と地形には、外れた点の影響が残っている。 */
  narrowed?: boolean;
}

type Origins = Record<string, { lat0: number; lon0: number }>;

function analyseDay(date: string, points: TrackPoint[], origin: Origins[string] | null): Day {
  const stops = getStops(date);
  if (stops.length) {
    // 保存した停止は、同じ日の別の GPX には合わないことがある。そのときは使わない。
    try {
      const log = analyse(points, stops, origin);
      if (log.groups.length) return { points, stops, log };
    } catch {
      // 停止なしで解析し直す。
    }
  }
  return { points, stops: [], log: analyse(points, [], origin) };
}

function analyseFiles(files: LogFile[], origins: Origins) {
  const days = new Map<string, Day>();
  const skipped: string[] = [];
  let error: unknown = new NoTrackError();
  for (const [date, points] of splitDays(mergeFiles(files))) {
    try {
      days.set(date, analyseDay(date, points, origins[date] ?? null));
    } catch (e) {
      error = e;
      skipped.push(date);
    }
  }
  if (!days.size) throw error;
  return { days, skipped };
}

/** 複数日に共通の題名を残すときの id */
const tripId = (dates: string[]) => `${ALL}:${dates.join('_')}`;

/** ファイル名に使う、日付の範囲 */
const fileRange = (dates: string[]) => [...new Set([dates[0], dates.at(-1)])].join('_');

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

  /** 読み込んだ地形。キーは key と同じ。 */
  const terrains = new Map<string, Terrain>();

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
  /** 見出し。1 日だけならスキー場名。複数日なら、どの日を見せていても共通の題名。 */
  const name = computed({
    get: () =>
      dates.value.length > 1
        ? getName(tripId(dates.value)) || defaultTitle(dates.value.length)
        : nameOf(key.value),
    set: (v) => setName(dates.value.length > 1 ? tripId(dates.value) : key.value, v),
  });

  /** 名前とコースは補助の情報なので、読み込めなくても続ける。 */
  function useCourses() {
    loadCourses().then((data) => (courses.value = data), console.warn);
  }

  function show(next: string) {
    key.value = next;
    viewId.value++;
  }

  /** 解析してから入れ替える。失敗したら例外を投げ、今の表示は変えない。 */
  function apply(next: LogFile[], wanted?: string, origins: Origins = {}) {
    const result = analyseFiles(next, origins);
    terrains.clear();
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
    const mode = add ? 'add' : 'new';
    useCourses();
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
      track('gpx_open', { mode, result: 'ok' });
    } catch (e) {
      track('gpx_open', { mode, result: 'error', reason: codeOf(e) ?? 'other' });
      const message = messageOf(e);
      if (log.value) notice.value = message;
      else error.value = message;
    } finally {
      busy.value = false;
    }
  }

  /**
   * 開いている記録を閉じて、開始画面に戻す。停止時間の指定は消し、同じ GPX を開いても初めの状態から始める。
   * 付けた名前は、端末に残る。
   */
  function close() {
    for (const date of dates.value) setStops(date, []);
    key.value = '';
    days.value = new Map();
    files.value = [];
    terrains.clear();
    error.value = notice.value = '';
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
      const narrowed =
        day.narrowed ||
        result.points[0].t > day.log.points[0].t ||
        result.points.at(-1)!.t < day.log.points.at(-1)!.t;
      days.value = new Map(days.value).set(date, { ...day, stops: next, log: result, narrowed });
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

  const logOf = (k: string): Log =>
    k === ALL
      ? combineDays([...days.value].map(([date, d]) => ({ date, log: d.log })))
      : days.value.get(k)!.log;

  /** 表示中の日の地形。読み込んだものは使い回す。 */
  async function terrainOf(k: string): Promise<Terrain> {
    const owner = days.value;
    const known = terrains.get(k);
    if (known) return known;
    const loaded = await loadTerrain(logOf(k));
    // 待つ間に別のファイルを開いていたら、残さない。
    if (days.value === owner) terrains.set(k, loaded);
    return loaded;
  }

  /**
   * 今の状態を、1 つの HTML にする。スキー場にいた時間の点だけを入れる。
   * missing は、読み込めずに入れられなかった地形の数。
   */
  async function exportHtml(display: DisplaySettings) {
    // スキー場から外れた点の位置(宿など)が原点や地形の範囲から分からないように、作り直して入れる。
    const all = new Map(
      [...days.value].map(([date, d]) => [
        date,
        d.narrowed ? { ...d, log: analyse(d.points, d.stops) } : d,
      ])
    );
    const narrowed = [...all.values()].some((d) => d.narrowed);
    const logs = new Map<string, Log>([...all].map(([date, d]) => [date, d.log]));
    if (all.size > 1)
      logs.set(ALL, combineDays([...all].map(([date, d]) => ({ date, log: d.log }))));
    const data = courses.value ?? (await loadCourses().catch(() => null));
    const loaded = await Promise.all(
      [...logs].map(async ([k, l]) => {
        const fresh = k === ALL ? narrowed : all.get(k)!.narrowed;
        return [k, await (fresh ? loadTerrain(l) : terrainOf(k)).catch(() => null)] as const;
      })
    );
    const found = loaded.flatMap(([k, t]) => (t ? [[k, t] as const] : []));
    const boxes = [...logs.values()].map((l) => {
      const { x0, x1, y0, y1 } = terrainArea(l);
      return { south: toLat(l, y0), north: toLat(l, y1), west: toLon(l, x0), east: toLon(l, x1) };
    });
    const saved: SavedData = {
      version: 1,
      key: key.value,
      tripName: getName(tripId([...all.keys()])),
      days: {},
      points: [],
      terrains: Object.fromEntries(found.map(([k, t]) => [k, packTerrain(t)])),
      courses: data && subsetCourses(data, boxes),
      display,
    };
    for (const [date, d] of all) {
      const { points, lat0, lon0 } = d.log;
      const [first, last] = [points[0].t, points[points.length - 1].t];
      saved.days[date] = { name: getName(date), stops: d.stops, origin: { lat0, lon0 } };
      saved.points.push(...packPoints(d.points.filter((p) => p.t >= first && p.t <= last)));
    }
    return {
      fileName: `ski-${fileRange([...all.keys()])}.html`,
      html: embed(await loadTemplate(), saved),
      missing: loaded.length - found.length,
    };
  }

  /** 保存したページを開いたときに、保存した状態に戻す。 */
  function restore(data: SavedData) {
    try {
      const origins: Origins = {};
      for (const [date, d] of Object.entries(data.days)) {
        origins[date] = d.origin;
        overrideStorage('name', date, d.name);
        overrideStorage('stop', date, JSON.stringify(d.stops));
      }
      overrideStorage('name', tripId(Object.keys(data.days)), data.tripName);
      apply([{ name: '保存した記録', points: unpackPoints(data.points) }], data.key, origins);
      for (const [k, t] of Object.entries(data.terrains)) terrains.set(k, unpackTerrain(t));
      useCourses();
    } catch (e) {
      console.warn(e);
      error.value = '保存したデータを読み込めませんでした。';
    }
  }

  /** 開いているファイルを、読み直しても残せているか */
  const kept = ref(false);

  /** ページを読み直す前に開いていたファイルを戻し、これから開くものも残す。 */
  function keepInTab() {
    const last = keptFiles();
    if (last) {
      try {
        apply(last.files, last.key);
        kept.value = true;
        useCourses();
      } catch (e) {
        console.warn(e);
        keepFiles([]);
      }
    }
    watch(files, (v) => (kept.value = keepFiles(v)));
    watch(key, keepKey);
  }

  /** 合成・停止・休憩を反映した GPX を作る。日ごとに trk を分ける。 */
  function exportGpx(skiAreaOnly: boolean) {
    const tracks = shownDates.value.map((date) => {
      const d = days.value.get(date)!;
      return {
        name: `${date} ${nameOf(date)}`.trim(),
        points: correctedPoints(d.points, d.log, d.stops, skiAreaOnly),
      };
    });
    return {
      fileName: `ski-${fileRange(shownDates.value)}-fixed.gpx`,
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
    close,
    show,
    moveFile,
    removeFile,
    addStop,
    removeStop,
    exportGpx,
    exportHtml,
    terrainOf,
    restore,
    kept,
    keepInTab,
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

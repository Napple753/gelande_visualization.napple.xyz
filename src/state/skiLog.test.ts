import { DEFAULTS } from './display.ts';
import { afterEach, expect, test, vi } from 'vitest';
import { nextTick } from 'vue';
import { keptFiles } from '@/lib/tabStorage.ts';
import { track } from '@/lib/analytics.ts';
import { writeGpx } from '@/core/index.ts';
import { Skier, START } from '@/core/simulate.ts';
import type { SavedData } from '@/saved/format.ts';
import { loadTerrain } from '@/terrain/terrain.ts';
import { ALL, createSkiLog } from './skiLog.ts';

vi.mock('@/lib/analytics.ts', () => ({ track: vi.fn() }));
vi.mock('@/saved/template.ts', () => ({
  loadTemplate: async () => '<script type="application/json" id="saved">null</script>',
}));
vi.mock('@/terrain/terrain.ts', async (original) => {
  const real = await original<typeof import('@/terrain/terrain.ts')>();
  const loadTerrain = vi.fn(async (log: Parameters<typeof real.terrainArea>[0]) => ({
    ...real.terrainArea(log),
    nx: 1,
    ny: 1,
    h: Float32Array.of(1000),
    lowest: 1000,
    span: 1,
  }));
  return { ...real, loadTerrain };
});
afterEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  vi.mocked(track).mockClear();
});

const read = (html: string) => JSON.parse(html.match(/id="saved">(.*)<\/script>/)![1]) as SavedData;

test('停止の指定で宿がスキー場の外になったら、保存する原点と地形に宿の影響を残さない', async () => {
  // 滑走の後に近くの宿で長く過ごし、その後の上り坂がリフトと見なされる。
  const day = new Skier().wait(2).lift().run().wait(1).lift().run().goTo(1500, -1500, 950, 40);
  day.wait(300);
  const from = day.t - 60;
  day.goTo(1500, -1000, 1020, 10);
  const file = { name: 'a.gpx', text: async () => writeGpx([{ name: '', points: day.points }]) };

  const store = createSkiLog();
  await store.open([file as File], false);
  const date = store.key.value;
  await store.terrainOf(date);
  const before = store.log.value!;
  expect(before.summary.lifts).toBe(3);
  expect(store.addStop(date, [from, day.t])).toBe(true);
  expect(store.log.value!.summary.lifts).toBe(2);
  const saved = read((await store.exportHtml(DEFAULTS)).html);

  // 宿は、斜面の下(36.5, 138.5)から南と東へ 1500 m の所にある。
  expect(before.lat0).toBeLessThan(36.49);
  expect(saved.days[date].origin.lat0).toBeGreaterThan(36.499);
  expect(saved.days[date].origin.lon0).toBeLessThan(138.502);
  expect(Math.min(...saved.points.map((p) => p[1]))).toBeGreaterThan(36.499);
  const { y0 } = saved.terrains[date];
  expect(saved.days[date].origin.lat0 + y0 / 111320).toBeGreaterThan(36.49);
  expect(loadTerrain).toHaveBeenCalledTimes(2);
});

test('読み込みの計測では、成否と失敗の種類だけを送る', async () => {
  const day = new Skier().wait(2).lift().run().wait(1).lift().run();
  const gpx = (text: string) => ({ name: '秘密.gpx', text: async () => text }) as File;
  const store = createSkiLog();
  await store.open([gpx(writeGpx([{ name: '', points: day.points }]))], false);
  await store.open([gpx('<gpx></gpx>')], true);
  // 引数のすべてを比べ、ファイル名・日付・位置が混ざらないことを確かめる。
  expect(vi.mocked(track).mock.calls).toEqual([
    ['gpx_open', { mode: 'new', result: 'ok' }],
    ['gpx_open', { mode: 'add', result: 'error', reason: 'none' }],
  ]);
});

test('閉じると、読み直しても開かず、別の記録を新しく開ける', async () => {
  const gpx = (start: number) => {
    const day = new Skier({ start }).wait(2).lift().run().wait(1).lift().run();
    return {
      name: 'a.gpx',
      text: async () => writeGpx([{ name: '', points: day.points }]),
    } as File;
  };
  const store = createSkiLog();
  store.keepInTab();
  await store.open([gpx(START)], false);
  await nextTick();
  expect(keptFiles()).not.toBeNull();

  store.close();
  await nextTick();
  expect(store.log.value).toBeNull();
  expect(keptFiles()).toBeNull();

  await store.open([gpx(START + 86400)], false);
  expect(store.dates.value).toEqual(['2026-01-11']);
});

test('複数日の題名は、日付を切り替えても共通で、空にすると元に戻る', async () => {
  const gpx = (start: number) => {
    const { points } = new Skier({ start }).wait(2).lift().run().wait(1).lift().run();
    return { name: 'a.gpx', text: async () => writeGpx([{ name: '', points }]) } as File;
  };
  const store = createSkiLog();
  await store.open([gpx(START), gpx(START + 86400)], false);
  const [first, second] = store.dates.value;
  expect(store.name.value).toBe('2日間の滑走ログ');

  store.show(first);
  store.name.value = '架空の合宿';
  for (const key of [ALL, first, second]) {
    store.show(key);
    expect(store.name.value).toBe('架空の合宿');
  }
  // 地図の札に使う、その日のスキー場名は変えない。
  expect(store.nameOf(first)).not.toBe('架空の合宿');

  store.name.value = ' ';
  expect(store.name.value).toBe('2日間の滑走ログ');
});

test('停止時間の指定は、読み直しても残り、閉じると消える', async () => {
  // ほかのテストの指定が混ざらないように、別の日にする。
  const day = new Skier({ start: START + 9 * 86400 }).wait(2).lift().run().wait(10).lift().run();
  const text = writeGpx([{ name: '', points: day.points }]);
  const file = { name: 'a.gpx', text: async () => text } as File;
  const open = async (store: ReturnType<typeof createSkiLog>) => {
    await store.open([file], false);
    return store.dates.value[0];
  };
  const store = createSkiLog();
  const date = await open(store);
  const { points } = store.log.value!;
  const end = points[points.length - 1].t;
  expect(store.addStop(date, [end - 60, end])).toBe(true);
  store.name.value = '架空スキー場';

  // ページを読み直したときは、指定したままにする。
  const reloaded = createSkiLog();
  await open(reloaded);
  expect(reloaded.stops.value).toHaveLength(1);

  reloaded.close();
  await open(reloaded);
  expect(reloaded.stops.value).toHaveLength(0);
  expect(reloaded.name.value).toBe('架空スキー場');
});

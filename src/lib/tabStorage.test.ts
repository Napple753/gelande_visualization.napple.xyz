import { afterEach, expect, test, vi } from 'vitest';
import { writeGpx } from '@/core/index.ts';
import { Skier } from '@/core/simulate.ts';
import { ALL, createSkiLog } from '@/state/skiLog.ts';
import { keepFiles, keptFiles } from './tabStorage.ts';

afterEach(() => {
  vi.restoreAllMocks();
  sessionStorage.clear();
  localStorage.clear();
});

const day = (start?: number) =>
  new Skier(start === undefined ? {} : { start }).wait(2).lift().run().wait(1).lift().run().points;
const file = (name: string, points: ReturnType<typeof day>) =>
  ({ name, text: async () => writeGpx([{ name: '', points }]) }) as File;

test('ページを読み直しても、開いていたファイルと見ていた日付が戻る', async () => {
  const first = day();
  const before = createSkiLog();
  before.keepInTab();
  expect(before.log.value).toBeNull();
  await before.open([file('a.gpx', first), file('b.gpx', day(first[0].t + 86400))], false);
  expect(before.key.value).toBe(ALL);
  before.show(before.dates.value[1]);
  await Promise.resolve();
  expect(before.kept.value).toBe(true);

  const after = createSkiLog();
  after.keepInTab();
  expect(after.files.value.map((f) => f.name)).toEqual(['a.gpx', 'b.gpx']);
  expect(after.key.value).toBe(before.dates.value[1]);
  expect(after.log.value!.summary).toEqual(before.log.value!.summary);
});

test('残せなかったときは、前のファイルも残さずに知らせる', () => {
  expect(keepFiles([{ name: 'a.gpx', points: day() }])).toBe(true);
  vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
    throw new DOMException('', 'QuotaExceededError');
  });
  expect(keepFiles([{ name: 'b.gpx', points: day() }])).toBe(false);
  expect(keptFiles()).toBeNull();
});

test('壊れた値が残っていても、開始画面から始められる', () => {
  sessionStorage.setItem('openFiles', '[{"name":"a.gpx","points":[[1,2,3,4]]}]');
  const store = createSkiLog();
  store.keepInTab();
  expect(store.log.value).toBeNull();
  expect(keptFiles()).toBeNull();
});

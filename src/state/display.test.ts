import { createPinia, setActivePinia } from 'pinia';
import { nextTick } from 'vue';
import { beforeEach, expect, test } from 'vitest';
import { DEFAULTS, parseDisplay, useDisplay } from './display.ts';

/** ページを開き直した状態にする。 */
const reopen = () => {
  setActivePinia(createPinia());
  return useDisplay();
};

beforeEach(() => localStorage.clear());

test('変えた設定は、開き直しても残る', async () => {
  const a = reopen();
  expect(a.settings).toEqual(DEFAULTS);
  a.settings.roadNames = false;
  a.settings.runWidth = 2;
  await nextTick();
  expect(reopen().settings).toEqual({ ...DEFAULTS, roadNames: false, runWidth: 2 });

  const b = reopen();
  b.reset();
  await nextTick();
  expect(reopen().settings).toEqual(DEFAULTS);
});

test('保存したページの設定は、変えても端末に残さない', async () => {
  const a = reopen();
  a.useSaved({ ...DEFAULTS, roads: false });
  expect(a.settings.roads).toBe(false);
  a.settings.liftWidth = 3;
  await nextTick();
  expect(reopen().settings).toEqual(DEFAULTS);
});

test('壊れた値や範囲の外の値は使わない', () => {
  expect(parseDisplay(null)).toEqual(DEFAULTS);
  expect(parseDisplay({ roads: 'no', runWidth: NaN, liftWidth: 99, liftNames: false })).toEqual({
    ...DEFAULTS,
    liftNames: false,
    liftWidth: 6,
  });
  localStorage.setItem('mapDisplay', '{');
  expect(reopen().settings).toEqual(DEFAULTS);
});

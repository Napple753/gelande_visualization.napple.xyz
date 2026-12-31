import { afterEach, beforeEach, expect, test, vi } from 'vitest';

const HOST = 'gelande-visualization.napple.xyz';
const layer = () => ((window as { dataLayer?: IArguments[] }).dataLayer ?? []).map((a) => [...a]);
const events = () => layer().filter(([command]) => command === 'event');
const scripts = () => document.head.querySelectorAll('script[src*="googletagmanager"]').length;

// 読み込みごとの状態を持つので、テストごとに読み直す。
const load = () => import('./analytics.ts');
beforeEach(() => vi.resetModules());
afterEach(() => {
  localStorage.clear();
  delete (window as { dataLayer?: unknown }).dataLayer;
  document.head.innerHTML = '';
  document.cookie = '_ga=; path=/; max-age=0';
});

test('始めていないページや、本番以外のホストでは、読み込みも送信もしない', async () => {
  const a = await load();
  a.track('play_start');
  a.startAnalytics('G-TEST', 'localhost');
  a.track('play_start');
  a.startAnalytics('', HOST);
  a.startAnalytics(undefined, HOST);
  a.allowAnalytics(true);
  expect(scripts()).toBe(0);
  expect(layer()).toEqual([]);
});

test('本番では、広告向けの機能を切って計測する', async () => {
  const a = await load();
  a.startAnalytics('G-TEST', HOST);
  a.track('gpx_open', { mode: 'new', result: 'ok' });
  expect(scripts()).toBe(1);
  expect(layer()[0]).toEqual([
    'consent',
    'default',
    expect.objectContaining({ ad_storage: 'denied', ad_user_data: 'denied' }),
  ]);
  expect(layer()[2]).toEqual([
    'config',
    'G-TEST',
    expect.objectContaining({ allow_google_signals: false }),
  ]);
  expect(events()).toEqual([['event', 'gpx_open', { mode: 'new', result: 'ok' }]]);
});

test('止めると送らず、Cookie を消し、次に開いても読み込まない。再開もできる', async () => {
  const a = await load();
  a.startAnalytics('G-TEST', HOST);
  document.cookie = '_ga=1; path=/';
  document.cookie = '_ga_TEST=1; path=/';
  a.allowAnalytics(false);
  a.track('play_start');
  expect(events()).toEqual([]);
  expect(document.cookie).not.toContain('_ga');
  expect((window as unknown as Record<string, unknown>)['ga-disable-G-TEST']).toBe(true);

  vi.resetModules();
  document.head.innerHTML = '';
  const next = await load();
  next.startAnalytics('G-TEST', HOST);
  expect(next.allowed.value).toBe(false);
  expect(scripts()).toBe(0);
  next.allowAnalytics(true);
  next.track('play_start');
  expect(scripts()).toBe(1);
  expect((window as unknown as Record<string, unknown>)['ga-disable-G-TEST']).toBe(false);
  expect(events()).toEqual([['event', 'play_start']]);
});

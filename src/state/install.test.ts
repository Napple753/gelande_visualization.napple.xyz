import { createPinia, setActivePinia } from 'pinia';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { useInstall, WAIT } from './install.ts';

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal('matchMedia', () => ({ matches: false }));
  setActivePinia(createPinia());
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  localStorage.clear();
});

const offer = () => {
  const e = Object.assign(new Event('beforeinstallprompt', { cancelable: true }), {
    prompt: vi.fn(async () => ({ outcome: 'accepted' })),
  });
  dispatchEvent(e);
  return e;
};

test('追加の案内は、地図が出てしばらくしてから出し、答えたら二度と出さない', async () => {
  const install = useInstall();
  install.start();
  const e = offer();
  expect(e.defaultPrevented).toBe(true);
  vi.advanceTimersByTime(WAIT * 2000);
  expect(install.hint).toBe('');

  install.mapShown();
  vi.advanceTimersByTime((WAIT - 1) * 1000);
  expect(install.hint).toBe('');
  vi.advanceTimersByTime(1000);
  expect(install.hint).toBe('button');
  await install.install();
  expect(e.prompt).toHaveBeenCalledOnce();
  expect(install.hint).toBe('');

  setActivePinia(createPinia());
  const next = useInstall();
  next.start();
  offer();
  next.mapShown();
  vi.advanceTimersByTime(WAIT * 2000);
  expect(next.hint).toBe('');
});

test('追加できないブラウザーでは、案内を出さない', () => {
  const install = useInstall();
  install.start();
  install.mapShown();
  vi.advanceTimersByTime(WAIT * 2000);
  expect(install.hint).toBe('');
});

import { mount } from '@vue/test-utils';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { allowAnalytics, allowed } from '@/lib/analytics.ts';
import BrandLogo from './BrandLogo.vue';

beforeEach(() => {
  vi.useFakeTimers();
  allowAnalytics(true);
});
afterEach(() => {
  vi.useRealTimers();
  localStorage.clear();
});

test('アイコンを続けて 7 回押すと計測を止める。間が空いたら数え直す', async () => {
  const logo = mount(BrandLogo);
  const tap = async (n: number) => {
    for (let i = 0; i < n; i++) await logo.get('img').trigger('click');
  };
  await tap(6);
  vi.advanceTimersByTime(1000);
  await tap(6);
  expect(allowed.value).toBe(true);
  await tap(1);
  expect(allowed.value).toBe(false);
  expect(logo.get('[role=status]').text()).toContain('止めました');
  await tap(7);
  expect(allowed.value).toBe(false);
  logo.unmount();
});

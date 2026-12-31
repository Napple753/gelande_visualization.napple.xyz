import { mount } from '@vue/test-utils';
import { beforeEach, expect, test } from 'vitest';
import ThemeSelect from '@/components/ThemeSelect.vue';
import { applyTheme } from './theme.ts';

const root = document.documentElement;
beforeEach(() => {
  localStorage.clear();
  applyTheme('auto');
  document.head.innerHTML =
    '<meta name="theme-color" data-scheme="light"><meta name="theme-color" data-scheme="dark">';
});

test('選んだ配色は、開き直しても残る', async () => {
  const a = mount(ThemeSelect);
  expect(a.get('select').element.value).toBe('auto');
  await a.get('select').setValue('dark');
  expect(root.dataset.theme).toBe('dark');
  a.unmount();

  const b = mount(ThemeSelect);
  expect(b.get('select').element.value).toBe('dark');
  await b.get('select').setValue('auto');
  expect(root.dataset.theme).toBeUndefined();
});

test('ブラウザーの枠の色は、選んだ配色の方だけを効かせる', () => {
  const media = () => [...document.querySelectorAll('meta')].map((m) => m.media);
  applyTheme('dark');
  expect(media()).toEqual(['not all', 'all']);
  applyTheme('auto');
  expect(media()).toEqual(['(prefers-color-scheme: light)', '(prefers-color-scheme: dark)']);
});

test('壊れた値は自動として扱う', () => {
  localStorage.setItem('theme', 'blue');
  expect(mount(ThemeSelect).get('select').element.value).toBe('auto');
});

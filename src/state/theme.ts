import { defineStore } from 'pinia';
import { ref, watchEffect } from 'vue';
import { readTheme, writeTheme } from '@/lib/storage.ts';
import { isSavedPage } from '@/saved/template.ts';

export const THEMES = [
  { value: 'light', label: 'ライト' },
  { value: 'dark', label: 'ダーク' },
  { value: 'auto', label: '自動' },
] as const;
export type Theme = (typeof THEMES)[number]['value'];

export const parseTheme = (value: unknown): Theme =>
  THEMES.find((t) => t.value === value)?.value ?? 'auto';

/** 画面の配色を切り替える。自動では OS の設定に従う。色は src/styles/theme.css で決める。 */
export function applyTheme(theme: Theme) {
  if (theme === 'auto') delete document.documentElement.dataset.theme;
  else document.documentElement.dataset.theme = theme;
  // ブラウザーの枠の色も、選んだ配色の方だけを効かせる。
  for (const meta of document.querySelectorAll<HTMLMetaElement>('meta[data-scheme]')) {
    const scheme = meta.dataset.scheme;
    if (theme === 'auto') meta.media = `(prefers-color-scheme: ${scheme})`;
    else meta.media = theme === scheme ? 'all' : 'not all';
  }
}

/** 配色の選択。保存したページでは、変えても端末に残さない。 */
export const useTheme = defineStore('theme', () => {
  const saved = isSavedPage();
  const theme = ref<Theme>(saved ? 'auto' : parseTheme(readTheme()));
  watchEffect(() => {
    applyTheme(theme.value);
    if (!saved) writeTheme(theme.value);
  });
  return { theme };
});

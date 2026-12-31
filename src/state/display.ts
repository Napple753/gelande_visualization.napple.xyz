import { defineStore } from 'pinia';
import { ref, watch } from 'vue';
import { readDisplay, writeDisplay } from '@/lib/storage.ts';

/** 地図の見た目の設定。どの GPX を開いても同じものを使う。 */
export interface DisplaySettings {
  liftNames: boolean;
  roadNames: boolean;
  /** 最高・最低地点と、全体表示の日付 */
  pointNames: boolean;
  roads: boolean;
  /** 線の太さの倍率 */
  runWidth: number;
  liftWidth: number;
}

export const DEFAULTS: DisplaySettings = {
  liftNames: true,
  roadNames: true,
  pointNames: true,
  roads: true,
  runWidth: 1,
  liftWidth: 1,
};
export const WIDTH = { min: 0.5, max: 6, step: 0.1 };

/** 保存した値のうち、正しいものだけを使う。項目が増えても、足りない分は初期値になる。 */
export function parseDisplay(value: unknown): DisplaySettings {
  const given = (value && typeof value === 'object' ? value : {}) as Partial<DisplaySettings>;
  const flag = (key: 'liftNames' | 'roadNames' | 'pointNames' | 'roads') =>
    typeof given[key] === 'boolean' ? given[key] : DEFAULTS[key];
  const width = (key: 'runWidth' | 'liftWidth') => {
    const v = given[key];
    if (typeof v !== 'number' || !Number.isFinite(v)) return DEFAULTS[key];
    return Math.max(WIDTH.min, Math.min(WIDTH.max, v));
  };
  return {
    liftNames: flag('liftNames'),
    roadNames: flag('roadNames'),
    pointNames: flag('pointNames'),
    roads: flag('roads'),
    runWidth: width('runWidth'),
    liftWidth: width('liftWidth'),
  };
}

export const useDisplay = defineStore('display', () => {
  const settings = ref(parseDisplay(readDisplay()));
  let kept = true;
  watch(settings, (v) => kept && writeDisplay(v), { deep: true });

  /** 保存したページの設定で始める。変えても端末には残さない。 */
  function useSaved(value: unknown) {
    kept = false;
    settings.value = parseDisplay(value);
  }
  function reset() {
    settings.value = { ...DEFAULTS };
  }
  return { settings, useSaved, reset };
});

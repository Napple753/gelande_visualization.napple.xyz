<script setup lang="ts">
  import { useDisplay, WIDTH } from '@/state/display.ts';

  const display = useDisplay();
  const FLAGS = [
    { key: 'liftNames', label: 'リフト名' },
    { key: 'roadNames', label: '道路名' },
    { key: 'pointNames', label: '最高・最低地点と日付' },
    { key: 'roads', label: '道路の線' },
  ] as const;
  const WIDTHS = [
    { key: 'runWidth', label: '滑走' },
    { key: 'liftWidth', label: 'リフト乗車' },
  ] as const;
</script>

<template>
  <div class="settings" role="group" aria-label="地図の表示の設定">
    <h3>表示</h3>
    <label v-for="{ key, label } in FLAGS" :key="key">
      <input v-model="display.settings[key]" type="checkbox" />{{ label }}
    </label>
    <h3>線の太さ</h3>
    <label v-for="{ key, label } in WIDTHS" :key="key" class="width">
      <span>{{ label }}</span>
      <input v-model.number="display.settings[key]" type="range" v-bind="WIDTH" />
      <output>{{ display.settings[key].toFixed(1) }}倍</output>
    </label>
    <button @click="display.reset()">初期値に戻す</button>
  </div>
</template>

<style scoped>
  .settings {
    display: grid;
    width: 268px;
    padding: 10px 14px;
    font-size: 14px;
  }
  h3 {
    margin: 0;
    color: var(--ice);
    font-weight: 700;
    font-size: 13px;
  }
  label {
    display: flex;
    align-items: center;
    gap: 10px;
    min-height: 34px;
    cursor: pointer;
  }
  label + h3 {
    margin-top: 6px;
  }
  input {
    accent-color: var(--hot);
  }
  input[type='checkbox'] {
    width: 20px;
    height: 20px;
    margin: 0;
  }
  .width span {
    flex: none;
    width: 5em;
  }
  .width input {
    flex: 1;
  }
  output {
    width: 2.8em;
    text-align: right;
    font-variant-numeric: tabular-nums;
  }
  button {
    min-height: 36px;
    margin-top: 6px;
    background: rgb(255 255 255 / 14%);
    font-size: 14px;
  }
</style>

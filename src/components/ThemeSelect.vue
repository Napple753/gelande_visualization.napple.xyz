<script setup lang="ts">
  import { THEMES, useTheme } from '@/state/theme.ts';

  const theme = useTheme();
</script>

<template>
  <select v-model="theme" aria-label="画面の配色">
    <option v-for="t in THEMES" :key="t.value" :value="t.value">{{ t.label }}</option>
  </select>
</template>

<style scoped>
  select {
    min-height: 44px;
    padding: 0 10px;
    border: 1px solid var(--on-surface-muted);
    border-radius: 8px;
    background: var(--surface);
    color: var(--on-surface);
    /* 16px より小さいと、iOS が選ぶときに画面を拡大する。 */
    font-size: 16px;
    cursor: pointer;
  }
</style>

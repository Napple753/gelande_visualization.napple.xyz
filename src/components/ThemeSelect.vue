<script setup lang="ts">
  import { THEMES, useTheme } from '@/state/theme.ts';

  const store = useTheme();
</script>

<template>
  <label>
    配色:
    <select v-model="store.theme">
      <option v-for="t in THEMES" :key="t.value" :value="t.value">{{ t.label }}</option>
    </select>
  </label>
</template>

<style scoped>
  label {
    display: flex;
    align-items: center;
    gap: 8px;
    width: fit-content;
    color: var(--on-surface-muted);
    font-size: 14px;
  }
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

<script setup lang="ts">
  import { computed } from 'vue';
  import { allowAnalytics, allowed } from '@/lib/analytics.ts';

  const checked = computed({ get: () => allowed.value, set: allowAnalytics });
</script>

<template>
  <div>
    <p>
      使いやすくするため、Google
      アナリティクス(Cookieを使用)で、ページの表示や、読み込み・保存などの操作の有無を計測しています。GPXにある場所や日付、ファイル名は送りません。<a
        href="https://policies.google.com/technologies/partner-sites?hl=ja"
        >Googleによる情報の扱い</a
      >
    </p>
    <label><input v-model="checked" type="checkbox" />利用状況の計測に協力する</label>
  </div>
</template>

<style scoped>
  div {
    max-width: 36em;
    color: var(--on-surface-muted);
  }
  label {
    display: flex;
    align-items: center;
    gap: 10px;
    width: fit-content;
    min-height: 44px;
    cursor: pointer;
  }
  input {
    width: 22px;
    height: 22px;
    accent-color: var(--primary);
  }
</style>

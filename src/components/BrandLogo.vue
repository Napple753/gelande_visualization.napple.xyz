<script setup lang="ts">
  import { onBeforeUnmount, ref } from 'vue';
  import { allowAnalytics } from '@/lib/analytics.ts';
  import { isSavedPage } from '@/saved/template.ts';
  // 保存したページは通信なしで開くので、画像を URL で参照せずに埋め込む。
  import icon from '../../public/icon.svg?inline';

  defineProps<{ large?: boolean }>();

  // アイコンを続けて 7 回押すと、利用状況の計測を止める。再開は AnalyticsNotice.vue のチェックで行う。
  const TAPS = 7;
  const saved = isSavedPage();
  const stopped = ref(false);
  let taps = 0;
  let timer = 0;
  function onTap() {
    if (saved) return;
    clearTimeout(timer);
    stopped.value = false;
    if (++taps < TAPS) {
      timer = window.setTimeout(() => (taps = 0), 1000);
      return;
    }
    taps = 0;
    allowAnalytics(false);
    stopped.value = true;
    timer = window.setTimeout(() => (stopped.value = false), 4000);
  }
  onBeforeUnmount(() => clearTimeout(timer));
</script>

<template>
  <p class="brand" :class="{ large }">
    <img :src="icon" alt="" @click="onTap" />
    <span>
      <span class="name">YUKIATO</span>
      <span class="kind">3D SKI &amp; SNOWBOARD LOG</span>
    </span>
    <span v-if="stopped" class="stopped" role="status">利用状況の計測を止めました</span>
  </p>
</template>

<style scoped>
  .brand {
    --size: 40px;
    position: relative;
    display: flex;
    align-items: center;
    gap: calc(var(--size) * 0.25);
    color: var(--on-surface);
  }
  .brand.large {
    --size: 72px;
  }
  img {
    flex: none;
    width: var(--size);
    height: var(--size);
    border-radius: 22%;
    /* 続けて押したときに、画面を拡大させない。 */
    touch-action: manipulation;
  }
  /* 出し入れで、まわりの配置を動かさない。 */
  .stopped {
    position: absolute;
    z-index: 1;
    top: calc(100% + 4px);
    left: 0;
    padding: 6px 12px;
    border: 1px solid var(--on-surface-muted);
    border-radius: 8px;
    background: var(--surface);
    font-size: 14px;
    white-space: nowrap;
  }
  .name,
  .kind {
    display: block;
    line-height: 1.2;
  }
  .name {
    font-weight: 700;
    font-size: calc(var(--size) * 0.45);
    letter-spacing: 0.02em;
  }
  .kind {
    font-size: max(11px, calc(var(--size) * 0.2));
    color: var(--on-surface-muted);
  }
  /* 狭い画面の結果画面では、配色の選択と 1 行に並べる。 */
  @media (max-width: 480px) {
    .brand:not(.large) .kind {
      display: none;
    }
  }
</style>

<script setup lang="ts">
  // 保存したページは通信なしで開くので、画像を URL で参照せずに埋め込む。
  import icon from '../../public/icon.svg?inline';

  defineProps<{ large?: boolean }>();
</script>

<template>
  <p class="brand" :class="{ large }">
    <img :src="icon" alt="" />
    <span>
      <span class="name">YUKIATO</span>
      <span class="kind">3D SKI &amp; SNOWBOARD LOG</span>
    </span>
  </p>
</template>

<style scoped>
  .brand {
    --size: 40px;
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

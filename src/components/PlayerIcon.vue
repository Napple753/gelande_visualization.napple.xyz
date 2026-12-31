<script setup lang="ts">
  const PATHS = {
    play: 'M7 4.5v15l13-7.5z',
    pause: 'M6 5h4v14H6zM14 5h4v14h-4z',
    previous: 'M6 5h2.5v14H6zM19 5v14L9.5 12z',
    next: 'M15.5 5H18v14h-2.5zM5 5v14l9.5-7z',
    enter: 'M4 4h6v2H6v4H4zM14 4h6v6h-2V6h-4zM4 14h2v4h4v2H4zM18 14h2v6h-6v-2h4z',
    exit: 'M8 4h2v6H4V8h4zM14 4h2v4h4v2h-6zM4 14h6v6H8v-4H4zM14 14h6v2h-4v4h-2z',
  };
  defineProps<{ name: keyof typeof PATHS }>();
</script>

<template>
  <svg viewBox="0 0 24 24" aria-hidden="true"><path :d="PATHS[name]" /></svg>
</template>

<style scoped>
  svg {
    display: block;
    width: 26px;
    height: 26px;
    fill: currentColor;
  }
</style>

<script setup lang="ts">
  const PATHS = {
    play: 'M7 4.5v15l13-7.5z',
    pause: 'M6 5h4v14H6zM14 5h4v14h-4z',
    previous: 'M6 5h2.5v14H6zM19 5v14L9.5 12z',
    next: 'M15.5 5H18v14h-2.5zM5 5v14l9.5-7z',
    enter: 'M4 4h6v2H6v4H4zM14 4h6v6h-2V6h-4zM4 14h2v4h4v2H4zM18 14h2v6h-6v-2h4z',
    exit: 'M8 4h2v6H4V8h4zM14 4h2v4h4v2h-6zM4 14h6v6H8v-4H4zM14 14h6v2h-4v4h-2z',
    // 歯車。外側の歯と、中央の穴
    settings:
      'M10.3 2h3.4l.5 2.7 1.7.7 2.2-1.6 2.4 2.4-1.6 2.2.7 1.7 2.7.5v3.4l-2.7.5-.7 1.7 1.6 2.2-2.4 2.4-2.2-1.6-1.7.7-.5 2.7h-3.4l-.5-2.7-1.7-.7-2.2 1.6-2.4-2.4 1.6-2.2-.7-1.7-2.7-.5v-3.4l2.7-.5.7-1.7-1.6-2.2 2.4-2.4 2.2 1.6 1.7-.7zM12 8.2a3.8 3.8 0 1 0 0 7.6 3.8 3.8 0 0 0 0-7.6z',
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
    fill-rule: evenodd;
  }
</style>

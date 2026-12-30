<script setup lang="ts">
  import { onBeforeUnmount, onMounted, ref } from 'vue';
  import ResultScreen from '@/components/ResultScreen.vue';
  import StartScreen from '@/components/StartScreen.vue';
  import type { SavedData } from '@/saved/format.ts';
  import { provideSkiLog } from '@/state/skiLog.ts';

  const props = defineProps<{ saved?: SavedData | null }>();
  const store = provideSkiLog();
  if (props.saved) store.restore(props.saved);
  const { log } = store;
  const dragging = ref(false);

  function onDragOver(e: DragEvent) {
    e.preventDefault();
    dragging.value = true;
  }
  function onDragLeave(e: DragEvent) {
    if (!e.relatedTarget) dragging.value = false;
  }
  function onDrop(e: DragEvent) {
    e.preventDefault();
    dragging.value = false;
    // 結果画面へのドロップは、今の表示への追加として扱う。
    if (e.dataTransfer) store.open(e.dataTransfer.files, !!log.value);
  }

  // 画面のどこに落としても受け取る。
  onMounted(() => {
    addEventListener('dragover', onDragOver);
    addEventListener('dragleave', onDragLeave);
    addEventListener('drop', onDrop);
  });
  onBeforeUnmount(() => {
    removeEventListener('dragover', onDragOver);
    removeEventListener('dragleave', onDragLeave);
    removeEventListener('drop', onDrop);
  });
</script>

<template>
  <ResultScreen v-if="log" />
  <StartScreen v-else :dragging="dragging" />
</template>

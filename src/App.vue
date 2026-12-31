<script setup lang="ts">
  import { onBeforeUnmount, onMounted, ref } from 'vue';
  import AppNotice from '@/components/AppNotice.vue';
  import ResultScreen from '@/components/ResultScreen.vue';
  import StartScreen from '@/components/StartScreen.vue';
  import type { SavedData } from '@/saved/format.ts';
  import { isSavedPage } from '@/saved/template.ts';
  import { provideSkiLog } from '@/state/skiLog.ts';
  import { useAutoUpdate } from '@/state/update.ts';

  const props = defineProps<{ saved?: SavedData | null }>();
  const store = provideSkiLog();
  const viewOnly = isSavedPage();
  if (props.saved) store.restore(props.saved);
  else if (!viewOnly) store.keepInTab();
  const { log, error, busy } = store;
  const dragging = ref(false);
  if (!viewOnly) useAutoUpdate(() => !log.value && !busy.value && !dragging.value);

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

  // 画面のどこに落としても受け取る。保存したページでは読み込みを受け付けない。
  onMounted(() => {
    if (viewOnly) return;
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
  <p v-else-if="viewOnly" class="alert" role="alert">{{ error }}</p>
  <StartScreen v-else :dragging="dragging" />
  <AppNotice v-if="!viewOnly" />
</template>

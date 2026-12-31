<script setup lang="ts">
  import { computed, ref, watch } from 'vue';
  import { track } from '@/lib/analytics.ts';
  import { download } from '@/lib/download.ts';
  import { integer } from '@/lib/format.ts';
  import { isSavedPage } from '@/saved/template.ts';
  import { useDisplay } from '@/state/display.ts';
  import { ALL, useSkiLog } from '@/state/skiLog.ts';

  const { key, log, exportGpx, exportHtml } = useSkiLog();
  const display = useDisplay();
  // 保存したページには、スキー場にいた時間の点しか入っていない。
  const saved = isSavedPage();
  const skiAreaOnly = ref(true);
  const gpxLabel = computed(() => {
    if (saved) return key.value === ALL ? '全日程のGPXをダウンロード' : 'GPXをダウンロード';
    return key.value === ALL ? '全日程の補正後GPXを保存' : '補正後のGPXを保存';
  });
  const message = ref('');
  watch(log, () => (message.value = ''));

  const saving = ref(false);

  async function saveHtml() {
    saving.value = true;
    message.value = '保存用のページを作っています…';
    try {
      const { fileName, html, missing } = await exportHtml(display.settings);
      download(fileName, 'text/html', html);
      track('save_html', { result: 'ok' });
      message.value = `ページを保存しました。${missing ? '一部の地形は取得できず、入っていません。開いたときに取得し直します。' : ''}`;
    } catch (e) {
      console.warn(e);
      track('save_html', { result: 'error' });
      message.value = 'ページを保存できませんでした。通信状態を確認してください。';
    } finally {
      saving.value = false;
    }
  }

  function saveGpx() {
    const { fileName, text, count } = exportGpx(skiAreaOnly.value);
    download(fileName, 'application/gpx+xml', text);
    track('save_gpx');
    message.value = `GPXを書き出しました(${integer(count)}点)`;
  }
</script>

<template>
  <section>
    <h2>{{ saved ? 'GPXのダウンロード' : '保存' }}</h2>
    <template v-if="!saved">
      <button class="primary" :disabled="saving" @click="saveHtml">このページをHTMLで保存</button>
      <p>
        軌跡と地形を含む1つのファイルになり、通信なしで開けます。スキー場にいた時間の軌跡だけが入ります。
      </p>
    </template>
    <button :class="saved ? 'primary' : 'outlined'" @click="saveGpx">
      {{ gpxLabel }}
    </button>
    <p>停止時間と合成の結果を反映します。</p>
    <label v-if="!saved"
      ><input v-model="skiAreaOnly" type="checkbox" />スキー場にいた時間だけにする</label
    >
    <p v-if="!skiAreaOnly" class="alert">
      車での移動や、宿・自宅の位置も含まれます。人に渡すときは注意してください。
    </p>
    <p role="status">{{ message }}</p>
  </section>
</template>

<style scoped>
  section {
    display: grid;
    align-content: start;
    justify-items: start;
    gap: 8px;
  }
  button {
    margin-top: 6px;
    min-height: 48px;
  }
  p:not(.alert) {
    color: var(--on-surface-muted);
    font-size: 15px;
  }
  label {
    display: flex;
    align-items: center;
    gap: 10px;
    min-height: 44px;
  }
  input {
    width: 22px;
    height: 22px;
    accent-color: var(--primary);
  }
</style>

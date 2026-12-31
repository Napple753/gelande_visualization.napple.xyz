<script setup lang="ts">
  import { computed, onBeforeUnmount, reactive, ref, watch } from 'vue';
  import { dateKey } from '@/core/index.ts';
  import { loadCourses } from '@/courses/load.ts';
  import { buildOverlay } from '@/courses/overlay.ts';
  import { track } from '@/lib/analytics.ts';
  import { downloadBlob } from '@/lib/download.ts';
  import { useDisplay } from '@/state/display.ts';
  import { messageOf } from '@/state/messages.ts';
  import { useSkiLog } from '@/state/skiLog.ts';
  import { DEFAULT_OPTIONS, isValid, SECONDS, type Shape, sizeOf, WIDTH } from '@/video/options.ts';

  const { key, log, timeline, name, nameOf, viewId, terrainOf } = useSkiLog();
  const display = useDisplay();

  const SHAPES: { value: Shape; label: string }[] = [
    { value: 'square', label: 'スクエア' },
    { value: 'portrait', label: '縦長' },
    { value: 'landscape', label: '横長' },
  ];
  const options = reactive({ ...DEFAULT_OPTIONS });
  const valid = computed(() => isValid(options));
  const size = computed(() => sizeOf(options));

  const message = ref('');
  /** 作っている間の進み(0〜1)。作っていなければ null。 */
  const progress = ref<number | null>(null);
  const made = ref<{ url: string; blob: Blob; fileName: string } | null>(null);
  let job: AbortController | null = null;

  function discard() {
    if (made.value) URL.revokeObjectURL(made.value.url);
    made.value = null;
  }
  /** 作りかけも、できた動画も捨てる。 */
  function reset() {
    job?.abort();
    discard();
    message.value = '';
  }
  watch([viewId, log], reset);
  onBeforeUnmount(reset);

  async function make() {
    if (!valid.value || !log.value || !timeline.value) return;
    reset();
    const current = (job = new AbortController());
    const { signal } = current;
    progress.value = 0;
    try {
      // 途中で変えられても、始めたときの内容で作る。
      const settings = { ...options };
      const [shown, times] = [log.value, timeline.value];
      const source = { name: name.value, display: { ...display.settings } };
      const [{ encodeVideo }, terrain, data] = await Promise.all([
        import('@/video/encode.ts'),
        terrainOf(key.value),
        loadCourses().catch(() => null),
      ]);
      if (signal.aborted) return;
      const blob = await encodeVideo(
        {
          ...source,
          log: shown,
          timeline: times,
          terrain,
          courses: data && buildOverlay(data, shown, terrain),
          nameOf,
        },
        settings,
        (v) => (progress.value = v),
        signal
      );
      if (!blob || signal.aborted) return;
      const [a, b] = [shown.points[0].t, shown.points[shown.points.length - 1].t].map(dateKey);
      const fileName = `ski-${a === b ? a : `${a}_${b}`}.mp4`;
      made.value = { url: URL.createObjectURL(blob), blob, fileName };
      track('save_video', { result: 'ok' });
    } catch (e) {
      if (signal.aborted) return;
      console.warn(e);
      track('save_video', { result: 'error' });
      const { UnsupportedError } = await import('@/video/encode.ts').catch(() => ({
        UnsupportedError: null,
      }));
      message.value =
        UnsupportedError && e instanceof UnsupportedError
          ? 'このブラウザでは、この大きさの動画を作れません。横幅を小さくするか、別のブラウザで試してください。'
          : messageOf(e, '動画を作れませんでした。横幅を小さくすると作れることがあります。');
    } finally {
      if (job === current) {
        job = null;
        progress.value = null;
      }
    }
  }
</script>

<template>
  <section>
    <h2>動画の書き出し</h2>
    <p>表示中の記録を、始めから終わりまで見せるMP4の動画にします。</p>
    <fieldset :disabled="progress !== null">
      <legend>縦横比</legend>
      <div class="choices">
        <button
          v-for="s in SHAPES"
          :key="s.value"
          type="button"
          :aria-pressed="options.shape === s.value"
          @click="options.shape = s.value"
        >
          {{ s.label }}
        </button>
      </div>
    </fieldset>
    <fieldset :disabled="progress !== null">
      <legend>地図</legend>
      <div class="choices">
        <button type="button" :aria-pressed="!options.flat" @click="options.flat = false">
          立体
        </button>
        <button type="button" :aria-pressed="options.flat" @click="options.flat = true">
          平面
        </button>
      </div>
    </fieldset>
    <fieldset class="numbers" :disabled="progress !== null">
      <label
        >横幅(px)<input
          v-model.number="options.width"
          type="number"
          inputmode="numeric"
          v-bind="WIDTH"
      /></label>
      <label
        >再生時間(秒)<input
          v-model.number="options.seconds"
          type="number"
          inputmode="numeric"
          v-bind="SECONDS"
      /></label>
    </fieldset>
    <p v-if="valid">大きさ: {{ size.width }} × {{ size.height }} px</p>
    <p v-else class="alert">
      横幅は{{ WIDTH.min }}〜{{ WIDTH.max }} px、再生時間は{{ SECONDS.min }}〜{{
        SECONDS.max
      }}秒で指定してください。
    </p>

    <button v-if="progress === null" class="primary" :disabled="!valid" @click="make">
      動画を作る
    </button>
    <template v-else>
      <progress :value="progress" aria-label="動画の進み具合"></progress>
      <p>作っています… {{ Math.floor(progress * 100) }}%(このタブを開いたままにしてください)</p>
      <button class="outlined" @click="job?.abort()">中止</button>
    </template>
    <template v-if="made">
      <video :src="made.url" controls playsinline muted loop></video>
      <button class="primary" @click="downloadBlob(made.fileName, made.blob)">動画を保存</button>
    </template>
    <p role="status">{{ made ? '動画ができました。' : message }}</p>
  </section>
</template>

<style scoped>
  section {
    display: grid;
    align-content: start;
    justify-items: start;
    gap: 10px;
  }
  p:not(.alert) {
    color: var(--on-surface-muted);
    font-size: 15px;
  }
  fieldset {
    margin: 0;
    padding: 0;
    border: 0;
  }
  legend,
  label {
    padding: 0;
    font-weight: 700;
    font-size: 14px;
  }
  .choices,
  .numbers {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
  }
  .choices {
    margin-top: 4px;
  }
  .numbers {
    gap: 16px;
  }
  label {
    display: grid;
    gap: 4px;
  }
  input {
    width: 8em;
    min-height: 44px;
    padding: 0 10px;
    border: 1px solid var(--interactive-outline);
    border-radius: 8px;
    background: var(--surface);
    color: var(--on-surface);
    font: inherit;
  }
  .primary,
  .outlined {
    min-height: 48px;
  }
  progress {
    width: 100%;
    accent-color: var(--primary);
  }
  video {
    max-width: 100%;
    max-height: 480px;
    border-radius: 8px;
  }
</style>

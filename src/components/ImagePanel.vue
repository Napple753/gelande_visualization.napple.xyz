<script setup lang="ts">
  import { computed, onBeforeUnmount, reactive, ref, watch } from 'vue';
  import { dateKey } from '@/core/index.ts';
  import { loadCourses } from '@/courses/load.ts';
  import { track } from '@/lib/analytics.ts';
  import { downloadBlob } from '@/lib/download.ts';
  import { useDisplay } from '@/state/display.ts';
  import { messageOf } from '@/state/messages.ts';
  import { useSkiLog } from '@/state/skiLog.ts';
  import { DEFAULT_OPTIONS, isWidth, SHAPES, sizeOf, WIDTH } from '@/video/options.ts';

  const { key, log, name, nameOf, viewId, terrainOf } = useSkiLog();
  const display = useDisplay();

  const options = reactive({ shape: DEFAULT_OPTIONS.shape, width: DEFAULT_OPTIONS.width });
  const valid = computed(() => isWidth(options.width));
  const size = computed(() => sizeOf(options));

  const message = ref('');
  const busy = ref(false);
  const made = ref<{ url: string; blob: Blob; fileName: string } | null>(null);
  /** 作り始めた回数。作る間に記録が変わったら、できた画像を使わない。 */
  let turn = 0;

  function reset() {
    turn++;
    busy.value = false;
    if (made.value) URL.revokeObjectURL(made.value.url);
    made.value = null;
    message.value = '';
  }
  watch([viewId, log], reset);
  onBeforeUnmount(reset);

  async function make() {
    if (!valid.value || !log.value) return;
    reset();
    const mine = turn;
    const [shown, day] = [log.value, key.value];
    const settings = { ...options };
    const source = { log: shown, name: name.value, nameOf, display: { ...display.settings } };
    busy.value = true;
    try {
      const [{ createResultImage }, courses] = await Promise.all([
        import('@/image/resultImage.ts'),
        loadCourses().catch(() => null),
      ]);
      if (mine !== turn) return;
      const blob = await createResultImage(
        { ...source, courses, terrain: () => terrainOf(day) },
        settings
      );
      if (mine !== turn) return;
      const [a, b] = [shown.points[0].t, shown.points[shown.points.length - 1].t].map(dateKey);
      const fileName = `ski-${a === b ? a : `${a}_${b}`}.png`;
      made.value = { url: URL.createObjectURL(blob), blob, fileName };
      track('save_image', { result: 'ok' });
    } catch (e) {
      if (mine !== turn) return;
      console.warn(e);
      track('save_image', { result: 'error' });
      message.value = messageOf(
        e,
        '画像を作れませんでした。横幅を小さくすると作れることがあります。'
      );
    } finally {
      if (mine === turn) busy.value = false;
    }
  }
</script>

<template>
  <section>
    <h2>結果画像の書き出し</h2>
    <p>表示中の記録の地図と数値を、1枚のPNGの画像にします。</p>
    <fieldset :disabled="busy">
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
    <fieldset class="numbers" :disabled="busy">
      <label
        >横幅(px)<input
          v-model.number="options.width"
          type="number"
          inputmode="numeric"
          v-bind="WIDTH"
      /></label>
    </fieldset>
    <p v-if="valid">大きさ: {{ size.width }} × {{ size.height }} px</p>
    <p v-else class="alert">横幅は{{ WIDTH.min }}〜{{ WIDTH.max }} pxで指定してください。</p>

    <button class="primary" :disabled="!valid || busy" @click="make">
      {{ busy ? '作っています…' : '画像を作る' }}
    </button>
    <template v-if="made">
      <img :src="made.url" alt="作った結果画像" />
      <button class="primary" @click="downloadBlob(made.fileName, made.blob)">画像を保存</button>
    </template>
    <p role="status">{{ made ? '画像ができました。' : message }}</p>
  </section>
</template>

<style scoped src="./exportPanel.css"></style>

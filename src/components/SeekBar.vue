<script setup lang="ts">
  import { computed, ref } from 'vue';
  import { headAt, type Log, type Timeline } from '@/core/index.ts';
  import { clock, shortDate } from '@/lib/format.ts';
  import type { Playback } from '@/state/playback.ts';

  const props = defineProps<{ log: Log; timeline: Timeline; playback: Playback; label: string }>();
  const { position, scrubbing, chapters, seek } = props.playback;

  const percent = (v: number) => (v / props.timeline.playEnd) * 100;
  const segments = computed(() =>
    chapters.value.map(({ start, end }) => ({
      left: `${percent(start)}%`,
      width: `calc(${percent(end - start)}% - ${end < props.timeline.playEnd ? 2 : 0}px)`,
    }))
  );

  // ---- 指している場所の案内 ----
  /** つまみの半径(px)。左右の端で、つまみの中心がこの分だけ内側に来る。 */
  const RADIUS = 8;
  const hover = ref<{ x: number; width: number; value: number } | null>(null);
  function onMove(e: PointerEvent) {
    const { left, width } = (e.currentTarget as HTMLElement).getBoundingClientRect();
    const x = Math.max(RADIUS, Math.min(width - RADIUS, e.clientX - left));
    const value = ((x - RADIUS) / (width - RADIUS * 2)) * props.timeline.playEnd;
    hover.value = { x, width, value };
  }
  const tip = computed(() => {
    if (!hover.value) return null;
    const { x, width, value } = hover.value;
    const index = chapters.value.findLastIndex((c) => c.start <= value);
    const g = props.log.groups[index];
    const time = clock(props.log.points[headAt(props.log, props.timeline, value).index].t);
    return {
      text: `${g && 'date' in g ? shortDate(g.date) : `${index + 1}本目`} ${time}`,
      // 端でも切れないようにする。
      left: `${Math.max(52, Math.min(width - 52, x))}px`,
      index,
    };
  });

  function release() {
    scrubbing.value = false;
  }
  function leave() {
    if (!scrubbing.value) hover.value = null;
  }
  function onUp(e: PointerEvent) {
    release();
    if (e.pointerType !== 'mouse') hover.value = null;
  }
</script>

<template>
  <div class="seek" @pointermove="onMove" @pointerleave="leave">
    <div class="track" aria-hidden="true">
      <i v-for="(s, i) in segments" :key="i" :style="s" :class="{ near: tip?.index === i }"></i>
      <div class="done" :style="{ clipPath: `inset(-4px ${100 - percent(position)}% -4px 0)` }">
        <i v-for="(s, i) in segments" :key="i" :style="s" :class="{ near: tip?.index === i }"></i>
      </div>
      <b :style="{ left: `${percent(position)}%` }"></b>
    </div>
    <input
      type="range"
      min="0"
      :max="timeline.playEnd"
      step="any"
      :value="position"
      aria-label="再生位置"
      :aria-valuetext="label"
      @pointerdown="scrubbing = true"
      @pointerup="onUp"
      @pointercancel="onUp"
      @change="release"
      @input="seek(+($event.target as HTMLInputElement).value)"
    />
    <span v-if="tip" class="tip" :style="{ left: tip.left }" aria-hidden="true">{{
      tip.text
    }}</span>
  </div>
</template>

<style scoped>
  .seek {
    position: relative;
    height: 28px;
  }
  input {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    margin: 0;
    opacity: 0;
    cursor: pointer;
    /* 横になぞる間に、ページが動かないようにする。 */
    touch-action: none;
    appearance: none;
  }
  /* 見えないつまみの大きさを、描いたつまみに合わせる。 */
  input::-webkit-slider-thumb {
    appearance: none;
    width: 16px;
    height: 28px;
  }
  input::-moz-range-thumb {
    width: 16px;
    height: 28px;
    border: 0;
  }
  .track {
    position: absolute;
    inset: 12px 8px;
  }
  .done {
    position: absolute;
    inset: 0;
  }
  i {
    position: absolute;
    top: 0;
    height: 4px;
    border-radius: 1px;
    background: rgb(255 255 255 / 38%);
    transition: transform 0.12s;
  }
  .done i {
    background: var(--hot);
  }
  .seek:hover i {
    transform: scaleY(1.5);
  }
  .seek:hover i.near {
    transform: scaleY(2.4);
  }
  b {
    position: absolute;
    top: 2px;
    width: 16px;
    height: 16px;
    margin: -8px;
    border-radius: 50%;
    background: var(--hot);
    transition: transform 0.12s;
  }
  .seek:hover b {
    transform: scale(1.2);
  }
  .seek:has(:focus-visible) b {
    outline: 3px solid #fff;
    outline-offset: 2px;
  }
  .tip {
    position: absolute;
    bottom: 32px;
    transform: translateX(-50%);
    padding: 3px 8px;
    border-radius: 4px;
    background: rgb(5 14 56 / 90%);
    font-weight: 700;
    font-size: 13px;
    line-height: 1.4;
    white-space: nowrap;
    pointer-events: none;
  }
</style>

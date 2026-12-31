import { computed, onScopeDispose, ref, type Ref, watch } from 'vue';
import { headAt, type Log, type Timeline } from '@/core/index.ts';

/** 端末の「視差効果を減らす」設定。カメラの追従と自動回転を止める。 */
export const reducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

/** 選べる再生速度(倍) */
export const RATES = [0.25, 0.5, 1, 2, 4];

/** シークバーの区切り。1 本(全体表示では 1 日)に当たる。 */
export interface Chapter {
  start: number;
  end: number;
}

/** 再生位置と、1 本(全体表示では 1 日)ごとの絞り込み。 */
export function usePlayback(log: Ref<Log>, timeline: Ref<Timeline>) {
  const position = ref(timeline.value.playEnd);
  const group = ref(0);
  const playing = ref(false);
  const rate = ref(1);
  /** シークバーをつまんでいる間は、再生を進めない。 */
  const scrubbing = ref(false);
  let last = 0;
  let frame = 0;

  const full = computed(() => position.value >= timeline.value.playEnd);
  const head = computed(() => headAt(log.value, timeline.value, position.value));

  /** 1 秒あたりに進む再生位置。等倍では、1 本を約 5.5 秒で見せる。 */
  const speed = computed(() => {
    const runs = log.value.groups.reduce((s, g) => s + ('runCount' in g ? g.runCount : 1), 0);
    return (timeline.value.playEnd / Math.max(30, runs * 5.5)) * rate.value;
  });

  const chapters = computed<Chapter[]>(() => {
    const { rides, groups } = log.value;
    const { play, playEnd } = timeline.value;
    const starts = groups.map((g, i) =>
      i ? play[(rides.find((r) => r.group === i + 1) ?? g.parts[0]).a] : 0
    );
    return starts.map((start, i) => ({ start, end: starts[i + 1] ?? playEnd }));
  });

  function pause() {
    playing.value = false;
    cancelAnimationFrame(frame);
  }

  function tick(now: number) {
    const dt = Math.min(60, now - last) / 1000;
    last = now;
    if (scrubbing.value) {
      frame = requestAnimationFrame(tick);
      return;
    }
    const { groups } = log.value;
    const { playEnd, play } = timeline.value;
    position.value += dt * speed.value;
    const end = group.value ? play[groups[group.value - 1].parts.at(-1)!.b] : playEnd;
    if (position.value >= end) {
      position.value = playEnd;
      pause();
      return;
    }
    frame = requestAnimationFrame(tick);
  }

  function toggle() {
    if (playing.value) return pause();
    if (full.value) {
      position.value = chapters.value[group.value - 1]?.start ?? 0;
    }
    playing.value = true;
    last = performance.now();
    frame = requestAnimationFrame(tick);
  }

  /** 再生中なら、移った先から再生を続ける。 */
  function seek(v: number) {
    const chapter = chapters.value[group.value - 1];
    // 絞り込んだ範囲の外へ移ったら、絞り込みを解く。
    if (chapter && (v < chapter.start || v > chapter.end)) group.value = 0;
    position.value = Math.max(0, Math.min(timeline.value.playEnd, v));
  }

  /** 前(-1)・次(1)の区切りへ移る。区切りの始まりから 1 秒以上進んでいたら、前へは、その始まりに戻る。 */
  function skip(by: -1 | 1) {
    const starts = chapters.value.map((c) => c.start);
    const { playEnd } = timeline.value;
    const next =
      by > 0
        ? (starts.find((s) => s > position.value + 1e-6) ?? playEnd)
        : (starts.findLast((s) => s < position.value - speed.value) ?? 0);
    seek(next);
  }

  function select(n: number) {
    pause();
    group.value = n;
    position.value = timeline.value.playEnd;
  }

  watch(log, () => select(0), { flush: 'sync' });
  onScopeDispose(pause);

  return {
    position,
    group,
    playing,
    rate,
    scrubbing,
    speed,
    chapters,
    full,
    head,
    toggle,
    seek,
    skip,
    select,
  };
}

export type Playback = ReturnType<typeof usePlayback>;

import { computed, onScopeDispose, ref, type Ref, watch } from 'vue';
import { headAt, type Log, type Timeline } from '@/core/index.ts';

/** 端末の「視差効果を減らす」設定。カメラの追従と自動回転を止める。 */
export const reducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

/** 再生位置と、1 本(全体表示では 1 日)ごとの絞り込み。 */
export function usePlayback(log: Ref<Log>, timeline: Ref<Timeline>) {
  const position = ref(timeline.value.playEnd);
  const group = ref(0);
  const playing = ref(false);
  let last = 0;
  let frame = 0;

  const full = computed(() => position.value >= timeline.value.playEnd);
  const head = computed(() => headAt(log.value, timeline.value, position.value));

  /** 1 秒あたりに進む再生位置。1 本を約 5.5 秒で見せる。 */
  const speed = computed(() => {
    const runs = log.value.groups.reduce((s, g) => s + ('runCount' in g ? g.runCount : 1), 0);
    return timeline.value.playEnd / Math.max(30, runs * 5.5);
  });

  function pause() {
    playing.value = false;
    cancelAnimationFrame(frame);
  }

  function tick(now: number) {
    const dt = Math.min(60, now - last) / 1000;
    last = now;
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
      const n = group.value;
      const { rides, groups } = log.value;
      const first = n ? (rides.find((r) => r.group === n) ?? groups[n - 1].parts[0]).a : 0;
      position.value = timeline.value.play[first];
    }
    playing.value = true;
    last = performance.now();
    frame = requestAnimationFrame(tick);
  }

  function seek(v: number) {
    pause();
    position.value = v;
  }

  function select(n: number) {
    pause();
    group.value = n;
    position.value = timeline.value.playEnd;
  }

  watch(log, () => select(0), { flush: 'sync' });
  onScopeDispose(pause);

  return { position, group, playing, speed, full, head, toggle, seek, select };
}

export type Playback = ReturnType<typeof usePlayback>;

import { computed, onScopeDispose, ref, type Ref, shallowRef, watch } from 'vue';
import { headAt, Kind, type Log, timeAt, type Timeline } from '@/core/index.ts';
import { track } from '@/lib/analytics.ts';

/** 端末の「視差効果を減らす」設定。カメラの追従と自動回転を止める。 */
export const reducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

/** 選べる再生速度。実時間に対する倍率。 */
export const RATES = [25, 50, 100, 200, 500];

/** シークバーの区切り。1 本(全体表示では 1 日)に当たる。 */
export interface Chapter {
  start: number;
  end: number;
}

/** 次の日の場所への移動。その間、再生位置は次の日の始まりで待つ。 */
export interface Travel {
  /** 0〜1 */
  progress: number;
}

/** 次の日の場所へ移るのにかける時間(秒)。再生速度によらない。 */
const TRAVEL_TIME = 3;

/** 再生位置と、1 本(全体表示では 1 日)ごとの絞り込み。 */
export function usePlayback(log: Ref<Log>, timeline: Ref<Timeline>) {
  const position = ref(0);
  /** 再生する前と、終わりまで再生した後。軌跡の全体を見せる。 */
  const whole = ref(true);
  const group = ref(0);
  const playing = ref(false);
  /** 1 秒あたりに進む再生位置(秒)でもある。 */
  const rate = ref(100);
  /** シークバーをつまんでいる間は、再生を進めない。 */
  const scrubbing = ref(false);
  const travel = shallowRef<Travel | null>(null);
  let last = 0;
  let frame = 0;

  const full = computed(() => whole.value || position.value >= timeline.value.playEnd);
  const head = computed(() => headAt(log.value, timeline.value, position.value));

  /** 再生位置での時刻(UNIX 秒) */
  const time = computed(() => {
    // 次の日へ移る前半は、前の日の終わりの時刻のままにする。陰影は、最も暗い途中で切り替わる。
    if (travel.value && travel.value.progress < 0.5)
      return log.value.points[Math.max(0, head.value.index - 1)].t;
    return timeAt(log.value, timeline.value, position.value);
  });

  const chapters = computed<Chapter[]>(() => {
    const { rides, groups } = log.value;
    const { play, playEnd } = timeline.value;
    const starts = groups.map((g, i) =>
      i ? play[(rides.find((r) => r.group === i + 1) ?? g.parts[0]).a] : 0
    );
    return starts.map((start, i) => ({ start, end: starts[i + 1] ?? playEnd }));
  });

  /** 次の日がある、各日の最後の点 */
  const dayEnds = computed(() =>
    log.value.points.flatMap(({ k }, i) =>
      k === Kind.dayBreak && i < log.value.points.length - 1 ? [i] : []
    )
  );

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
    if (travel.value) {
      const progress = travel.value.progress + dt / TRAVEL_TIME;
      travel.value = progress < 1 ? { progress } : null;
      frame = requestAnimationFrame(tick);
      return;
    }
    const before = position.value;
    position.value += dt * rate.value;
    const from = dayEnds.value.find((i) => before < play[i + 1] && position.value >= play[i]);
    if (from !== undefined && !group.value) {
      position.value = play[from + 1];
      travel.value = { progress: 0 };
      frame = requestAnimationFrame(tick);
      return;
    }
    const end = group.value ? play[groups[group.value - 1].parts.at(-1)!.b] : playEnd;
    if (position.value >= end) {
      position.value = end;
      whole.value = true;
      pause();
      return;
    }
    frame = requestAnimationFrame(tick);
  }

  /** 見せている範囲の始まりに戻す。 */
  function rewind() {
    position.value = chapters.value[group.value - 1]?.start ?? 0;
  }

  function toggle() {
    if (playing.value) return pause();
    if (full.value) {
      rewind();
      track('play_start');
    }
    whole.value = false;
    playing.value = true;
    last = performance.now();
    frame = requestAnimationFrame(tick);
  }

  /** 再生中なら、移った先から再生を続ける。 */
  function seek(v: number) {
    const chapter = chapters.value[group.value - 1];
    // 絞り込んだ範囲の外へ移ったら、絞り込みを解く。
    if (chapter && (v < chapter.start || v > chapter.end)) group.value = 0;
    whole.value = false;
    travel.value = null;
    position.value = Math.max(0, Math.min(timeline.value.playEnd, v));
  }

  /** 前(-1)・次(1)の区切りへ移る。区切りの始まりから 1 秒以上進んでいたら、前へは、その始まりに戻る。 */
  function skip(by: -1 | 1) {
    const starts = chapters.value.map((c) => c.start);
    const { playEnd } = timeline.value;
    const next =
      by > 0
        ? (starts.find((s) => s > position.value + 1e-6) ?? playEnd)
        : (starts.findLast((s) => s < position.value - rate.value) ?? 0);
    seek(next);
  }

  function select(n: number) {
    pause();
    group.value = n;
    whole.value = true;
    travel.value = null;
    rewind();
  }

  watch(log, () => select(0), { flush: 'sync' });
  onScopeDispose(pause);

  return {
    position,
    group,
    playing,
    rate,
    scrubbing,
    travel,
    chapters,
    full,
    head,
    time,
    toggle,
    seek,
    skip,
    select,
  };
}

export type Playback = ReturnType<typeof usePlayback>;

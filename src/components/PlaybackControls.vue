<script setup lang="ts">
  import { computed } from 'vue';
  import { Kind, type Log, type Timeline } from '@/core/index.ts';
  import { clock, duration, integer, shortDate } from '@/lib/format.ts';
  import type { Playback } from '@/state/playback.ts';

  const props = defineProps<{ log: Log; timeline: Timeline; playback: Playback }>();
  const { position, group, playing, full, head, toggle, seek, select } = props.playback;

  const isTrip = computed(() => props.log.kind === 'trip');
  const buttons = computed(() =>
    props.log.groups.map((g, i) =>
      'date' in g
        ? { text: shortDate(g.date), label: shortDate(g.date) }
        : { text: `${i + 1}`, label: `${i + 1}本目` }
    )
  );
  const selected = computed(() => {
    const g = props.log.groups[group.value - 1];
    if (!g) return null;
    const label = 'date' in g ? `${shortDate(g.date)}・${g.runCount}本` : `${group.value}本目`;
    return { ...g, label };
  });
  const point = computed(() => props.log.points[head.value.index]);
  const state = computed(() => {
    switch (point.value.k) {
      case Kind.lift:
        return 'リフト乗車中';
      case Kind.run:
        return '滑走';
      case Kind.down:
        return 'リフトで下山中';
      case Kind.dayBreak:
        return '翌日へ';
      default:
        return props.log.stays.some((s) => s.index === head.value.index)
          ? '休憩・待機'
          : '徒歩・待ち';
    }
  });
</script>

<template>
  <div class="controls">
    <button class="play" @click="toggle">{{ playing ? '一時停止' : '再生' }}</button>
    <input
      type="range"
      min="0"
      :max="timeline.playEnd"
      step="any"
      :value="position"
      aria-label="再生位置"
      :aria-valuetext="clock(point.t)"
      @input="seek(+($event.target as HTMLInputElement).value)"
    />
    <div class="live">
      <template v-if="!full">
        <span>
          <b class="num">{{ clock(point.t) }}</b>
        </span>
        <span>
          標高 <b class="num">{{ integer(head.z) }}</b> m
        </span>
        <span>
          {{ state }}
          <template v-if="point.k === Kind.run">
            <b class="num">{{ Math.round(point.v) }}</b> km/h
          </template>
        </span>
      </template>
      <template v-else-if="selected">
        <span>
          {{ selected.label }} <b class="num">{{ integer(selected.length) }}</b> m
        </span>
        <span>
          標高差 <b class="num">{{ integer(selected.drop) }}</b> m
        </span>
        <span>
          最高 <b class="num">{{ selected.maxSpeed.toFixed(1) }}</b> km/h
        </span>
      </template>
      <span v-else>
        {{ duration(timeline.duration) }}の全軌跡。{{
          isTrip ? '日付で1日ずつ' : '番号で1本ずつ'
        }}表示
      </span>
    </div>
  </div>

  <div class="groups" :class="{ days: isTrip }" role="group" aria-label="滑走を選ぶ">
    <button :aria-pressed="group === 0" @click="select(0)">全部</button>
    <button
      v-for="(b, i) in buttons"
      :key="i"
      :aria-pressed="group === i + 1"
      :aria-label="b.label"
      @click="select(i + 1)"
    >
      <span class="num">{{ b.text }}</span>
    </button>
  </div>

  <p class="legend">
    <span><i class="run"></i>滑走</span>
    <span><i class="fast"></i>40 km/h以上</span>
    <span><i class="lift"></i>リフト</span>
    <span><i class="walk"></i>徒歩・待ち</span>
    <span><i class="stay"></i>5分以上の休憩・待機</span>
    <span>横になぞると回転・高さ1.3倍</span>
  </p>
</template>

<style scoped>
  .controls {
    display: grid;
    grid-template-columns: auto minmax(0, 1fr);
    gap: 8px 14px;
    align-items: center;
  }
  .play {
    height: 48px;
    min-width: 112px;
    border-radius: 24px;
    background: #fff;
    color: var(--blue);
    font-size: 16px;
  }
  input {
    width: 100%;
    height: 44px;
    margin: 0;
    accent-color: var(--hot);
  }
  .live {
    grid-column: 1 / -1;
    display: flex;
    flex-wrap: wrap;
    gap: 2px 20px;
    min-height: 36px;
    color: var(--ice);
  }
  .live b {
    color: #fff;
    font-size: 22px;
  }
  .groups {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(46px, 1fr));
    gap: 4px;
    margin-top: 10px;
  }
  .groups.days {
    grid-template-columns: repeat(auto-fill, minmax(72px, 1fr));
  }
  .groups button {
    height: 46px;
    padding: 0;
    border-radius: 6px;
  }
  .groups button:not([aria-pressed='true']) {
    background: var(--deep);
  }
  .groups .num {
    font-size: 22px;
  }
  .legend {
    display: flex;
    flex-wrap: wrap;
    gap: 0 18px;
    font-size: 14px;
    color: var(--ice);
    padding: 10px 0 22px;
  }
  i {
    display: inline-block;
    width: 22px;
    height: 4px;
    margin-right: 6px;
    border-radius: 2px;
    vertical-align: middle;
  }
  .run {
    background: var(--blue);
    box-shadow: 0 0 0 2px #fff;
  }
  .fast {
    background: var(--hot);
  }
  .lift {
    background: var(--ink);
    box-shadow: 0 0 0 1px #7fa0ff;
  }
  .walk {
    height: 2px;
    background: var(--pale);
  }
  .stay {
    width: 10px;
    height: 10px;
    border-radius: 50%;
    background: var(--pale);
  }
</style>

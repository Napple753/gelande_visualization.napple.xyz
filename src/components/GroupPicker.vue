<script setup lang="ts">
  import { computed } from 'vue';
  import type { Log } from '@/core/index.ts';
  import { shortDate } from '@/lib/format.ts';
  import { COLOR } from '@/scene/style.ts';
  import type { Playback } from '@/state/playback.ts';

  const props = defineProps<{ log: Log; playback: Playback }>();
  const { group, select } = props.playback;

  const isTrip = computed(() => props.log.kind === 'trip');
  const buttons = computed(() =>
    props.log.groups.map((g, i) =>
      'date' in g
        ? { text: shortDate(g.date), label: shortDate(g.date) }
        : { text: `${i + 1}`, label: `${i + 1}本目` }
    )
  );
</script>

<template>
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
    <span><i class="main-road"></i>主な道路</span>
    <span><i class="road"></i>道路</span>
    <span>横になぞると回転・高さ1.3倍</span>
  </p>
</template>

<style scoped>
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
  .groups .num {
    font-size: 22px;
  }
  .legend {
    display: flex;
    flex-wrap: wrap;
    gap: 0 18px;
    font-size: 14px;
    color: var(--on-surface-muted);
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
    background: v-bind('COLOR.run');
    box-shadow: 0 0 0 2px var(--legend-run-edge);
  }
  .fast {
    background: v-bind('COLOR.fast');
  }
  .lift {
    background: v-bind('COLOR.lift');
    box-shadow: 0 0 0 1px var(--legend-lift-edge);
  }
  .walk {
    height: 2px;
    background: v-bind('COLOR.walk');
  }
  .main-road {
    background: v-bind('COLOR.mainRoad');
    box-shadow: 0 0 0 1px v-bind('COLOR.roadEdge');
  }
  .road {
    height: 3px;
    background: v-bind('COLOR.road');
    box-shadow: 0 0 0 1px v-bind('COLOR.roadEdge');
  }
  .stay {
    width: 10px;
    height: 10px;
    border-radius: 50%;
    background: v-bind('COLOR.walk');
  }
</style>

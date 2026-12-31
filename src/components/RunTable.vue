<script setup lang="ts">
  import { computed } from 'vue';
  import type { DayGroup, Log, Run } from '@/core/index.ts';
  import { clock, integer, shortDate } from '@/lib/format.ts';
  import { COLOR } from '@/scene/style.ts';

  const props = defineProps<{ log: Log }>();
  const isTrip = computed(() => props.log.kind === 'trip');
  const groups = computed<(Run | DayGroup)[]>(() => props.log.groups);
  const label = (g: Run | DayGroup, i: number) => ('date' in g ? shortDate(g.date) : `${i + 1}`);
  const suffix = computed(() => (isTrip.value ? '' : '本目'));

  const indexOfMax = (f: (g: Run) => number) =>
    groups.value.reduce((best, g, i) => (f(g) > f(groups.value[best]) ? i : best), 0);
  const fastest = computed(() => indexOfMax((g) => g.maxSpeed));
  const longest = computed(() => indexOfMax((g) => g.length));
  const longestLength = computed(() => groups.value[longest.value].length);
  const name = (i: number) => label(groups.value[i], i) + suffix.value;
</script>

<template>
  <section>
    <h2>最速は{{ name(fastest) }}の{{ log.summary.maxSpeed.toFixed(1) }} km/h</h2>
    <p>
      {{ clock(groups[fastest].maxAt) }}ごろに記録。{{ isTrip ? 'いちばん滑ったのは' : '最長は'
      }}{{ name(longest) }}の{{ integer(longestLength) }} mです。
    </p>
    <table>
      <thead>
        <tr>
          <th scope="col">{{ isTrip ? '日' : '本' }}</th>
          <th scope="col">滑走距離</th>
          <th scope="col">標高差</th>
          <th scope="col">最高速度</th>
        </tr>
      </thead>
      <tbody>
        <tr v-for="(g, i) in groups" :key="i" :class="{ hot: i === fastest }">
          <td class="num">{{ label(g, i) }}</td>
          <td>
            <span class="num">{{ integer(g.length) }}</span><small>m</small>
            <i :style="{ width: `${(g.length / longestLength) * 100}%` }"></i>
          </td>
          <td>
            <span class="num">{{ integer(g.drop) }}</span><small>m</small>
          </td>
          <td>
            <span class="num">{{ g.maxSpeed.toFixed(1) }}</span><small>km/h</small>
          </td>
        </tr>
      </tbody>
    </table>
  </section>
</template>

<style scoped>
  p {
    color: var(--on-surface-muted);
    margin-top: 6px;
  }
  table {
    width: 100%;
    border-collapse: collapse;
    margin-top: 16px;
  }
  th {
    font-size: 13px;
    text-align: left;
    color: var(--on-surface-muted);
    padding: 6px 8px 6px 0;
  }
  td {
    border-top: 1px solid var(--outline);
    padding: 9px 8px 9px 0;
  }
  td:nth-child(2) {
    width: 42%;
  }
  .num {
    font-size: 24px;
  }
  small {
    font-size: 13px;
    margin-left: 2px;
  }
  i {
    display: block;
    height: 8px;
    background: v-bind('COLOR.run');
    /* 暗い画面でも、滑走の青が背景に沈まないようにする。 */
    box-shadow: 0 0 0 1px var(--on-surface-muted);
    border-radius: 0 4px 4px 0;
    margin-top: 5px;
  }
  .hot i {
    background: var(--data-hot);
  }
</style>

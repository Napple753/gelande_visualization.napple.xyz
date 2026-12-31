<script setup lang="ts">
  import { computed, onBeforeUnmount, onMounted, ref, useTemplateRef, watch } from 'vue';
  import { dateKey, JST, type Log, type TimeRange, type Timeline } from '@/core/index.ts';
  import { clock, integer, parseTimeValue, shortDate, timeValue } from '@/lib/format.ts';
  import { COLOR } from '@/scene/style.ts';
  import { useSkiLog } from '@/state/skiLog.ts';
  import { BOTTOM, buildAxis } from './elevationAxis.ts';

  const props = defineProps<{ log: Log; timeline: Timeline }>();
  const { key, stops, addStop, removeStop } = useSkiLog();

  const isTrip = computed(() => props.log.kind === 'trip');
  const title = computed(() => {
    const { groups, kind, summary } = props.log;
    const drop = `本で${integer(summary.drop)} mを滑り降りた`;
    if (kind === 'day') return groups.length + drop;
    return `${groups.length}日間、${groups.reduce((s, g) => s + g.runCount, 0)}${drop}`;
  });

  // ---- グラフ ----
  const svg = useTemplateRef('svg');
  const width = ref(0);
  onMounted(() => {
    const observer = new ResizeObserver(() => (width.value = svg.value?.clientWidth ?? 0));
    observer.observe(svg.value!);
    onBeforeUnmount(() => observer.disconnect());
  });
  const axis = computed(() =>
    width.value ? buildAxis(props.log, props.timeline, width.value) : null
  );

  const chart = computed(() => {
    const ax = axis.value;
    if (!ax) return null;
    const { points, groups, kind, rides, stays, summary } = props.log;
    const line = (a: number, b: number) =>
      points
        .slice(a, b + 1)
        .map((p, i) => `${ax.pointX(a + i).toFixed(1)},${ax.y(p.z).toFixed(1)}`)
        .join(' ');
    const last = points.length - 1;

    const days =
      kind === 'trip'
        ? groups.map((g) => ({ x: ax.pointX(g.start), text: shortDate(g.date) }))
        : [];
    const hours: { x: number; text: string }[] = [];
    const numbers: { x: number; y: number; text: number }[] = [];
    if (kind === 'day') {
      const [t0, t1] = [points[0].t, points[last].t];
      const room = width.value - 56;
      const step = [900, 1800, 3600, 7200].find((s) => ((t1 - t0) / s) * 62 < room) ?? 7200;
      for (let t = Math.ceil((t0 + JST) / step) * step - JST; t < t1; t += step) {
        const x = ax.timeToX(t);
        if (x > 60 && x < width.value - 18) hours.push({ x, text: clock(t) });
      }
      groups.forEach((g, i) => {
        const { a } = g.parts[g.parts.length - 1];
        const x = ax.pointX(a);
        const prev = numbers[numbers.length - 1];
        if (!prev || x - prev.x >= 13) numbers.push({ x, y: ax.y(points[a].z) - 9, text: i + 1 });
      });
    }
    return {
      levels: ax.levels.map((z) => ({ y: ax.y(z), text: integer(z) })),
      days,
      hours,
      numbers,
      stops: stays
        .filter((s) => s.manual)
        .map(({ index }) => {
          const x = ax.pointX(index);
          return { x, width: Math.max(2, ax.pointX(index + 1) - x) };
        }),
      base: kind === 'trip' ? groups.map((g) => line(g.start, g.end)) : [line(0, last)],
      rides: rides.map((r) => line(r.a, r.b)),
      runs: groups.flatMap((g) =>
        g.parts.map((p) => ({
          points: line(p.a, p.b),
          hot: kind === 'day' && g.maxSpeed === summary.maxSpeed,
        }))
      ),
    };
  });

  // ---- 停止時間の指定 ----
  const editing = ref(false);
  const range = ref<TimeRange | null>(null);
  const start = ref('');
  const end = ref('');
  const date = ref('');
  const failed = ref(false);

  const minutes = computed(() => (range.value ? (range.value[1] - range.value[0]) / 60 : 0));
  const band = computed(() => {
    if (!editing.value || !range.value || !axis.value) return null;
    return { a: axis.value.timeToX(range.value[0]), b: axis.value.timeToX(range.value[1]) };
  });

  function setMode(on: boolean) {
    editing.value = on;
    range.value = null;
    start.value = end.value = '';
    failed.value = false;
    date.value = props.log.kind === 'trip' ? props.log.groups[0].date : key.value;
  }
  watch(key, () => setMode(false));

  /** その日の、最初と最後の時刻 */
  function dayLimits(d: string): TimeRange {
    const { points, groups, kind } = props.log;
    if (kind === 'day') return [points[0].t, points[points.length - 1].t];
    const g = groups.find((r) => r.date === d) ?? groups[0];
    return [points[g.start].t, points[g.end].t];
  }

  function setRange(r: TimeRange) {
    range.value = r;
    date.value = dateKey(r[0]);
    start.value = timeValue(r[0]);
    end.value = timeValue(r[1]);
  }

  /** なぞっている間の、動かない方の端 */
  let anchor: number | null = null;
  const offsetX = (e: PointerEvent) => e.clientX - svg.value!.getBoundingClientRect().left;

  function onDown(e: PointerEvent) {
    const ax = axis.value;
    if (!editing.value || !ax) return;
    e.preventDefault();
    svg.value!.setPointerCapture(e.pointerId);
    failed.value = false;
    const x = offsetX(e);
    if (band.value && range.value) {
      const [toA, toB] = [Math.abs(band.value.a - x), Math.abs(band.value.b - x)];
      if (Math.min(toA, toB) < 24) {
        anchor = toA < toB ? range.value[1] : range.value[0];
        return;
      }
    }
    anchor = ax.xToTime(x);
    setRange([anchor, anchor]);
  }
  function onMove(e: PointerEvent) {
    if (anchor === null || !axis.value) return;
    const [min, max] = dayLimits(dateKey(anchor));
    const t = Math.max(min, Math.min(max, axis.value.xToTime(offsetX(e))));
    setRange([Math.min(anchor, t), Math.max(anchor, t)]);
  }
  function onUp() {
    anchor = null;
  }

  function onInput() {
    failed.value = false;
    const [min, max] = dayLimits(date.value);
    const a = parseTimeValue(start.value, min);
    const b = parseTimeValue(end.value, min);
    if (a === null || b === null) {
      range.value = null;
      return;
    }
    const r: TimeRange = [Math.max(a, min), Math.min(b, max)];
    range.value = r[1] > r[0] ? r : null;
  }

  function apply() {
    if (!range.value) return;
    if (addStop(date.value, [...range.value])) setMode(false);
    else failed.value = true;
  }
  function cancel(d: string, index: number) {
    failed.value = !removeStop(d, index);
  }
</script>

<template>
  <section>
    <h2>{{ title }}</h2>
    <p>
      {{
        isTrip ? '日付の線で日を区切っています。' : '数字は滑走の順番です。'
      }}紺の細線はリフト、薄い線は徒歩・待ちです。
    </p>
    <svg
      ref="svg"
      role="img"
      aria-label="時刻ごとの標高の推移"
      :class="{ editing }"
      @pointerdown="onDown"
      @pointermove="onMove"
      @pointerup="onUp"
      @pointercancel="onUp"
    >
      <template v-if="chart">
        <rect
          v-for="(s, i) in chart.stops"
          :key="`stop${i}`"
          :x="s.x"
          :width="s.width"
          y="12"
          :height="BOTTOM - 12"
          fill="var(--chart-stop)"
        />
        <g v-for="(l, i) in chart.levels" :key="`level${i}`">
          <line x1="44" :x2="width" :y1="l.y" :y2="l.y" stroke="var(--chart-rule)" />
          <text x="0" :y="l.y + 4">{{ l.text }}</text>
        </g>
        <g v-for="(d, i) in chart.days" :key="`day${i}`">
          <line :x1="d.x" :x2="d.x" y1="30" y2="222" stroke="var(--chart-walk)" />
          <text :x="d.x + 3" y="240">{{ d.text }}</text>
        </g>
        <text v-for="(h, i) in chart.hours" :key="`hour${i}`" class="mid" :x="h.x" y="240">
          {{ h.text }}
        </text>
        <g fill="none" stroke-linejoin="round" stroke-linecap="round">
          <polyline
            v-for="(p, i) in chart.base"
            :key="`base${i}`"
            :points="p"
            stroke="var(--chart-walk)"
            stroke-width="2"
          />
          <polyline
            v-for="(p, i) in chart.rides"
            :key="`ride${i}`"
            :points="p"
            :stroke="COLOR.lift"
            stroke-width="1.6"
          />
          <polyline
            v-for="(r, i) in chart.runs"
            :key="`run${i}`"
            :points="r.points"
            :stroke="r.hot ? 'var(--data-hot)' : COLOR.run"
            stroke-width="4"
          />
        </g>
        <text v-for="n in chart.numbers" :key="`n${n.text}`" class="mid order" :x="n.x" :y="n.y">
          {{ n.text }}
        </text>
        <g v-if="band" stroke="var(--chart-select)" stroke-width="2">
          <rect
            :x="band.a"
            :width="Math.max(1, band.b - band.a)"
            y="12"
            :height="BOTTOM - 12"
            stroke="none"
            fill="var(--chart-select)"
            fill-opacity=".22"
          />
          <g v-for="(x, i) in [band.a, band.b]" :key="i">
            <line :x1="x" :x2="x" y1="12" :y2="BOTTOM" />
            <circle
              :cx="x"
              cy="114"
              r="9"
              fill="var(--chart-select)"
              stroke="var(--chart-ground)"
            />
          </g>
        </g>
      </template>
    </svg>

    <button class="outlined" :aria-pressed="editing" @click="setMode(!editing)">
      {{ editing ? '指定をやめる' : '停止時間を指定' }}
    </button>
    <form v-if="editing" @submit.prevent="apply">
      <p>グラフを横になぞって範囲を選びます。端をつまむと調整できます。</p>
      <div class="row">
        <label v-if="log.kind === 'trip'">
          日付
          <select v-model="date" @change="onInput">
            <option v-for="g in log.groups" :key="g.date" :value="g.date">
              {{ shortDate(g.date) }}
            </option>
          </select>
        </label>
        <label>開始 <input v-model="start" type="time" @change="onInput" /></label>
        <label>終了 <input v-model="end" type="time" @change="onInput" /></label>
        <span v-if="minutes >= 1">{{ Math.round(minutes) }}分</span>
        <button class="primary" :disabled="minutes < 1">停止にする</button>
      </div>
    </form>
    <p v-if="failed" class="error" role="status">
      この変更をすると、滑走かリフトが見つからなくなるため反映できませんでした。範囲を変えてください。
    </p>
    <div v-if="stops.length" class="row">
      <button
        v-for="s in stops"
        :key="`${s.date}:${s.index}`"
        class="stop"
        :aria-label="`${clock(s.range[0])}から${clock(s.range[1])}の停止を取り消す`"
        @click="cancel(s.date, s.index)"
      >
        停止 {{ isTrip ? shortDate(s.date) : '' }} {{ clock(s.range[0]) }}–{{ clock(s.range[1]) }} ✕
      </button>
    </div>
  </section>
</template>

<style scoped>
  p {
    color: var(--on-surface-muted);
    margin-top: 6px;
  }
  svg {
    display: block;
    width: 100%;
    height: 250px;
    margin-block: 20px 16px;
    border-radius: 2px;
    background: var(--chart-ground);
    /* 幅を変えずに、文字のまわりに余白を付ける。 */
    box-shadow: 0 0 0 8px var(--chart-ground);
  }
  svg.editing {
    touch-action: none;
    cursor: crosshair;
    outline: 2px solid var(--interactive-outline);
    outline-offset: 8px;
  }
  text {
    font:
      500 13px 'Zen Kaku Gothic New',
      sans-serif;
    fill: var(--chart-text);
    user-select: none;
  }
  .mid {
    text-anchor: middle;
  }
  .order {
    font:
      italic 700 18px 'Barlow Condensed',
      sans-serif;
    fill: var(--chart-ink);
  }
  .row {
    display: flex;
    flex-wrap: wrap;
    gap: 10px 14px;
    align-items: center;
    margin-top: 10px;
  }
  :is(input, select) {
    font-size: 16px;
    min-height: 44px;
    border: 1px solid var(--on-surface-muted);
    border-radius: 8px;
    padding: 0 10px;
    background: var(--surface);
    color: var(--on-surface);
  }
  .error {
    color: var(--error);
    font-weight: 700;
  }
  @media (max-width: 600px) {
    .order {
      font-size: 14px;
    }
  }
</style>

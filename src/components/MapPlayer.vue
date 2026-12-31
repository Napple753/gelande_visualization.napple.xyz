<script setup lang="ts">
  import { computed, onBeforeUnmount, ref, useTemplateRef, watch } from 'vue';
  import { dateKey, Kind, type Log, type Timeline } from '@/core/index.ts';
  import { clock, hms, integer, shortDate } from '@/lib/format.ts';
  import { useFullscreen } from '@/lib/fullscreen.ts';
  import { type Playback, RATES } from '@/state/playback.ts';
  import MapSettings from './MapSettings.vue';
  import MapView from './MapView.vue';
  import PlayerIcon from './PlayerIcon.vue';
  import SeekBar from './SeekBar.vue';

  const props = defineProps<{ log: Log; timeline: Timeline; playback: Playback }>();
  const { position, group, playing, rate, full, head, travel, toggle, seek, skip } = props.playback;

  const player = useTemplateRef('player');
  const flat = ref(false);
  const { native, filled, toggle: toggleFullscreen } = useFullscreen(player);
  const expanded = computed(() => native.value || filled.value);

  // ---- 表示する値 ----
  const isTrip = computed(() => props.log.kind === 'trip');
  const point = computed(() => props.log.points[head.value.index]);
  const now = computed(() => hms(position.value));
  const end = computed(() => hms(props.timeline.playEnd));
  const selected = computed(() => {
    const g = props.log.groups[group.value - 1];
    if (!g) return null;
    const label = 'date' in g ? `${shortDate(g.date)}・${g.runCount}本` : `${group.value}本目`;
    return { ...g, label };
  });
  const resting = computed(() => props.log.stays.some((s) => s.index === head.value.index));
  const state = computed(() => {
    if (travel.value) return '-';
    switch (point.value.k) {
      case Kind.lift:
        return 'リフト乗車中';
      case Kind.run:
        return '滑走中';
      case Kind.down:
        return 'リフトで下山中';
      default:
        return resting.value ? '休憩・待機' : '徒歩・待ち';
    }
  });
  // 桁数が変わっても単位の位置が動かないように、空白で幅をそろえる(標高は桁区切りを含めて 5 文字)。
  const dateText = computed(() => {
    const { t } = point.value;
    return `${shortDate(dateKey(t)).padStart(5)} ${clock(t).padStart(5)}`;
  });
  const speedText = computed(() =>
    String(resting.value ? 0 : Math.round(point.value.v)).padStart(3)
  );
  const heightText = computed(() => integer(head.value.z).padStart(5));

  // ---- 操作の表示。再生中にしばらく触らなければ隠す。 ----
  const awake = ref(true);
  /** 開いている欄 */
  const menu = ref<'' | 'rate' | 'settings'>('');
  const toggleMenu = (name: 'rate' | 'settings') => (menu.value = menu.value === name ? '' : name);
  const idle = computed(() => playing.value && !awake.value && !menu.value);
  let timer = 0;
  function sleep() {
    clearTimeout(timer);
    awake.value = false;
  }
  function wake() {
    awake.value = true;
    clearTimeout(timer);
    timer = window.setTimeout(sleep, 2800);
  }
  watch(playing, wake);
  onBeforeUnmount(() => clearTimeout(timer));

  function onMove(e: PointerEvent) {
    if (e.pointerType === 'mouse' || e.buttons) wake();
  }
  function onLeave(e: PointerEvent) {
    if (e.pointerType === 'mouse') sleep();
  }

  /** マウスでは再生と一時停止を切り替える。指では、再生中に隠れた操作を出し入れする。 */
  function onTap(e: PointerEvent) {
    if (menu.value) menu.value = '';
    else if (e.pointerType === 'mouse') toggle();
    else if (playing.value && awake.value) sleep();
    else wake();
  }

  function setRate(r: number) {
    rate.value = r;
    menu.value = '';
  }

  function onKey(e: KeyboardEvent) {
    wake();
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const target = e.target as HTMLElement;
    // ボタンの上の空白キーは、そのボタンを押す操作に使う。
    if (e.key === ' ' && target.closest('button')) return;
    // 設定の欄では、キーをその部品の操作に使う。
    if (target.closest('.settings') && e.key !== 'Escape') return;
    const step = rate.value * 3;
    const actions: Record<string, () => void> = {
      ' ': toggle,
      k: toggle,
      ArrowLeft: () => seek(position.value - step),
      ArrowRight: () => seek(position.value + step),
      f: toggleFullscreen,
      Escape: () => (menu.value = ''),
    };
    const action = actions[e.key];
    if (!action) return;
    if (e.key !== 'Escape') e.preventDefault();
    action();
  }
</script>

<template>
  <section
    ref="player"
    class="player"
    :class="{ filled, expanded, idle }"
    aria-label="地図の再生"
    tabindex="-1"
    @pointermove="onMove"
    @pointerleave="onLeave"
    @focusin="wake"
    @keydown="onKey"
  >
    <MapView
      v-model:flat="flat"
      :log="log"
      :timeline="timeline"
      :playback="playback"
      :expanded="expanded"
      :idle="idle"
      @tap="onTap"
    />

    <div class="corner">
      <p class="live now">
        <span
          >日時: <b>{{ dateText }}</b></span
        >
        <span
          >速度: <b>{{ speedText }}</b> km/h</span
        >
        <span
          >標高: <b>{{ heightText }}</b> m</span
        >
        <span>状態: {{ state }}</span>
      </p>
      <p v-if="full && selected" class="live">
        <span>
          {{ selected.label }} <b class="num">{{ integer(selected.length) }}</b> m
        </span>
        <span>
          標高差 <b class="num">{{ integer(selected.drop) }}</b> m
        </span>
        <span>
          最高 <b class="num">{{ selected.maxSpeed.toFixed(1) }}</b> km/h
        </span>
      </p>
    </div>

    <MapSettings v-if="menu === 'settings'" class="panel" />
    <div class="bar">
      <SeekBar :log="log" :timeline="timeline" :playback="playback" :label="now" />
      <div class="row">
        <button
          class="play"
          :aria-label="playing ? '一時停止' : full ? '最初から再生' : '再生'"
          @click="toggle"
        >
          <PlayerIcon :name="playing ? 'pause' : 'play'" />
        </button>
        <button :aria-label="isTrip ? '前の日へ' : '前の滑走へ'" @click="skip(-1)">
          <PlayerIcon name="previous" />
        </button>
        <button :aria-label="isTrip ? '次の日へ' : '次の滑走へ'" @click="skip(1)">
          <PlayerIcon name="next" />
        </button>
        <span class="time">
          {{ now }}<span class="end"> / {{ end }}</span>
        </span>
        <div class="rate">
          <button
            :aria-expanded="menu === 'rate'"
            aria-haspopup="true"
            :aria-label="`再生速度 実時間の${rate}倍`"
            @click="toggleMenu('rate')"
          >
            x{{ rate }}
          </button>
          <div
            v-if="menu === 'rate'"
            class="menu"
            role="group"
            aria-label="再生速度(実時間に対する倍率)"
          >
            <button
              v-for="r in [...RATES].reverse()"
              :key="r"
              :aria-pressed="r === rate"
              @click="setRate(r)"
            >
              x{{ r }}
            </button>
          </div>
        </div>
        <button
          :aria-expanded="menu === 'settings'"
          aria-label="地図の表示の設定"
          @click="toggleMenu('settings')"
        >
          <PlayerIcon name="settings" />
        </button>
        <button
          :aria-label="expanded ? '全画面をやめる' : '地図を全画面にする'"
          @click="toggleFullscreen"
        >
          <PlayerIcon :name="expanded ? 'exit' : 'enter'" />
        </button>
      </div>
    </div>
  </section>
</template>

<style scoped>
  .player {
    position: relative;
    height: clamp(420px, 56vw, 700px);
    max-height: max(420px, 86svh);
    overflow: hidden;
    border-radius: 14px;
    background: linear-gradient(var(--map-sky), var(--map-ground));
    color: var(--on-map);
    user-select: none;
    -webkit-user-select: none;
  }
  .player:focus {
    outline: 0;
  }
  .expanded {
    height: 100%;
    max-height: none;
    border-radius: 0;
  }
  .filled {
    position: fixed;
    inset: 0;
    z-index: 10;
    height: 100dvh;
  }
  .corner {
    position: absolute;
    left: 12px;
    top: 12px;
    max-width: calc(100% - 92px);
    display: grid;
    justify-items: start;
    gap: 6px;
    pointer-events: none;
  }
  .live {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    gap: 0 14px;
    padding: 4px 12px;
    border-radius: 8px;
    border: 1px solid var(--outline);
    background: var(--surface);
    color: var(--on-surface);
    font-size: 14px;
  }
  .live b {
    font-size: 22px;
  }
  /* 一番長い状態の文字でも、枠の幅が変わらないようにする。 */
  .now {
    display: grid;
    min-width: 12em;
    white-space: nowrap;
  }
  .now b {
    font-family: ui-monospace, Menlo, Consolas, monospace;
    font-size: 16px;
    white-space: pre;
  }
  .bar {
    position: absolute;
    inset: auto 0 0;
    padding: 34px 8px max(6px, env(safe-area-inset-bottom));
    background: linear-gradient(transparent, var(--map-scrim) 62%);
    transition: opacity 0.25s;
    /* 上の余白では、下の地図を触れるようにする。 */
    pointer-events: none;
  }
  .bar > * {
    pointer-events: auto;
  }
  .idle {
    cursor: none;
  }
  .idle .bar:not(:has(:focus-visible)) {
    opacity: 0;
  }
  .idle .bar:not(:has(:focus-visible)) > * {
    pointer-events: none;
  }
  /* 縮尺は、シークバーが消えたら、画面の下の端まで下げる。 */
  .idle:not(:has(.bar :focus-visible)) :deep(.scale) {
    transform: translateY(78px);
  }
  .row {
    display: flex;
    align-items: center;
  }
  .row button {
    display: grid;
    place-items: center;
    flex: none;
    min-width: 44px;
    height: 44px;
    padding: 0 8px;
    border-color: transparent;
    background-color: transparent;
    color: inherit;
  }
  .row > button:focus-visible,
  .rate > button:focus-visible {
    outline-color: var(--map-accent);
  }
  .row button:focus-visible {
    outline-offset: -3px;
  }
  .play :deep(svg) {
    width: 34px;
    height: 34px;
  }
  .time {
    flex: 1;
    padding-left: 8px;
    overflow: hidden;
    font-size: 14px;
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
  }
  .end {
    color: var(--on-map-muted);
  }
  .rate {
    position: relative;
  }
  .menu {
    position: absolute;
    right: 0;
    bottom: 48px;
    z-index: 1;
    display: grid;
    padding: 4px;
    border: 1px solid var(--outline);
    border-radius: 10px;
    background: var(--surface);
    color: var(--on-surface);
  }
  .panel {
    position: absolute;
    right: 8px;
    bottom: calc(84px + max(6px, env(safe-area-inset-bottom)));
    /* 低い画面では、欄の中を送れるようにする。 */
    max-height: calc(100% - 100px);
    z-index: 1;
    overflow-y: auto;
    border: 1px solid var(--outline);
    border-radius: 10px;
    background: var(--surface);
    color: var(--on-surface);
  }
  .rate .menu button {
    min-width: 76px;
  }
  .menu button[aria-pressed='true'] {
    border-color: var(--primary);
    background-color: var(--primary-container);
    color: var(--on-primary-container);
  }
  @media (max-width: 600px) {
    .player:not(.expanded) {
      border-radius: 0;
      height: max(420px, 112vw);
    }
    .bar {
      padding-inline: 4px;
    }
    .row button {
      min-width: 38px;
      padding: 0 5px;
    }
    .time {
      padding-left: 4px;
      font-size: 13px;
    }
    .live {
      font-size: 13px;
    }
  }
</style>

<script setup lang="ts">
  import type { Vector3, WebGLRenderer } from 'three';
  import {
    computed,
    onBeforeUnmount,
    onMounted,
    ref,
    shallowRef,
    useTemplateRef,
    watch,
  } from 'vue';
  import type { Log } from '@/core/index.ts';
  import { track } from '@/lib/analytics.ts';
  import { integer, shortDate } from '@/lib/format.ts';
  import { loadCourses } from '@/courses/load.ts';
  import { buildOverlay } from '@/courses/overlay.ts';
  import { PlanMap, type PlanView } from '@/scene/PlanMap.ts';
  import { PITCH } from '@/scene/style.ts';
  import type { SnowScene, View } from '@/scene/SnowScene.ts';
  import { codeOf, messageOf } from '@/state/messages.ts';
  import { useDisplay } from '@/state/display.ts';
  import { useInstall } from '@/state/install.ts';
  import { type Playback, reducedMotion } from '@/state/playback.ts';
  import { useSkiLog } from '@/state/skiLog.ts';
  import type { Terrain } from '@/terrain/terrain.ts';
  import { TerrainError } from '@/terrain/tiles.ts';
  import MapCompass from './MapCompass.vue';

  const props = defineProps<{ log: Log; playback: Playback; expanded: boolean; idle: boolean }>();
  /** 真上から見た 2 次元の図を見せる */
  const flat = defineModel<boolean>('flat', { required: true });
  /** なぞらずに、地図を軽く押した */
  const emit = defineEmits<{ tap: [e: PointerEvent] }>();
  const { viewId, key, nameOf, terrainOf } = useSkiLog();

  const display = useDisplay();
  const install = useInstall();
  /** 設定の 1 倍に当たる太さ */
  const BASE_WIDTH = 0.5;
  const widths = computed(() => ({
    run: display.settings.runWidth * BASE_WIDTH,
    lift: display.settings.liftWidth * BASE_WIDTH,
  }));

  const box = useTemplateRef('box');
  const canvas = useTemplateRef('canvas');
  const planCanvas = useTemplateRef('planCanvas');
  const tagElements = useTemplateRef<HTMLElement[]>('tagElements');
  const leads = ref('');
  const status = ref('');
  /** 真上の図を拡大している */
  const zoomed = ref(false);
  /** 再生中の現在位置(px)。見せないときは null。 */
  const marker = ref<{ x: number; y: number } | null>(null);

  /** 図の上での北の向き(rad)。真上の図では、いつも上。 */
  const north = ref(0);
  /** 縮尺の棒。立体の図では、中央での目安。 */
  const scale = ref({ text: '', width: 0 });

  const view: View = { yaw: 0, zoom: 1 };
  const planView: PlanView = { zoom: 1, panX: 0, panY: 0 };
  let plan: PlanMap | null = null;
  const calm = reducedMotion();
  let renderer: WebGLRenderer | null = null;
  const scene = shallowRef<SnowScene | null>(null);
  let terrain: Terrain | null = null;
  let job = 0;
  /** 標高データを読み込めなかった */
  let unloaded = false;

  interface Tag {
    text: string;
    /** 印を付ける点。リフトと道路の名前では使わない。 */
    index?: number;
    kind?: 'lift' | 'road';
    /** リフトと道路の名前の場所 */
    position?: Vector3;
    /** 全体表示で日を絞ったとき、これらの日だけで見せる。 */
    groups?: number[];
  }
  const tags = shallowRef<Tag[]>([]);

  const buildTags = (): Tag[] => [
    ...(display.settings.pointNames ? pointTags() : []),
    ...((display.settings.liftNames && scene.value?.liftNames) || []).map(({ name, ...rest }) => ({
      text: name,
      kind: 'lift' as const,
      ...rest,
    })),
    ...((display.settings.roadNames && scene.value?.roadNames) || []).map(({ name, position }) => ({
      text: name,
      kind: 'road' as const,
      position,
    })),
  ];

  function pointTags(): Tag[] {
    const { points, groups, kind } = props.log;
    const pick = (from: number, to: number, sign: 1 | -1) => {
      let best = from;
      for (let i = from; i <= to; i++) if ((points[i].z - points[best].z) * sign > 0) best = i;
      return best;
    };
    if (kind === 'trip') {
      return groups.map((g) => ({
        text: `${shortDate(g.date)} ${nameOf(g.date)}`.trim(),
        index: pick(g.start, g.end, 1),
      }));
    }
    const end = points.length - 1;
    const [high, low] = [pick(0, end, 1), pick(0, end, -1)];
    return [
      { text: `最高地点 ${integer(points[high].z)} m`, index: high },
      { text: `最低地点 ${integer(points[low].z)} m`, index: low },
    ];
  }

  /** ふもと側から見上げる向き */
  function initialYaw(): number {
    let x = 0;
    let y = 0;
    for (const { a, b, up } of props.log.rides) {
      if (!up) continue;
      x += props.log.points[a].x - props.log.points[b].x;
      y += props.log.points[a].y - props.log.points[b].y;
    }
    return Math.atan2(x, -y) - 0.2;
  }

  /** 立体の座標を、見せている図の上の位置(px)に直す。カメラの後ろなら null。 */
  const toScreen = (s: SnowScene, v: Vector3) =>
    flat.value && plan ? plan.project({ x: v.x, y: -v.z }) : s.project(v);

  /** ラベルを置く。重なるときは上下にずらし、引き出し線を付ける。画面の端では動かさず、はみ出した分は切れる。 */
  function placeTags(s: SnowScene) {
    const placed: { x: number; y: number; w: number; h: number }[] = [];
    let path = '';
    tags.value.forEach((tag, i) => {
      const e = tagElements.value?.[i];
      if (!e) return;
      const { group } = props.playback;
      const other =
        props.log.kind === 'trip' && group.value && tag.groups && !tag.groups.includes(group.value);
      const p = other ? null : toScreen(s, tag.position ?? s.labelPosition(tag.index ?? 0));
      e.style.visibility = p ? 'visible' : 'hidden';
      if (!p) return;
      const [w, h] = [e.offsetWidth, e.offsetHeight];
      const x = p.x - w / 2;
      const road = tag.kind === 'road';
      // 道路の名前は、道の上に重ねて置く。
      const y0 = road ? p.y - h / 2 : p.y - 26;
      let y = y0;
      const hits = () =>
        placed.some(
          (r) => x < r.x + r.w + 2 && r.x < x + w + 2 && y < r.y + r.h + 2 && r.y < y + h + 2
        );
      // 道路の名前は補助なので、ほかと重なるなら出さない。
      if (road && hits()) {
        e.style.visibility = 'hidden';
        return;
      }
      for (let k = 1; k < 24 && hits(); k++) y = y0 + (k & 1 ? 1 : -1) * Math.ceil(k / 2) * 12;
      if (Math.abs(y - y0) > 13) path += `M${p.x} ${y > y0 ? y : y + h}L${p.x} ${p.y}`;
      placed.push({ x, y, w, h });
      e.style.transform = `translate(${x}px, ${y}px)`;
    });
    leads.value = path;
  }

  /** 110 px に収まる、切りのよい長さの棒にする。 */
  function scaleOf(toMeters: (pixels: number) => number) {
    const max = toMeters(110);
    const unit = 10 ** Math.floor(Math.log10(max));
    const length = ([5, 2].find((n) => n * unit <= max) ?? 1) * unit;
    const text = length >= 1000 ? `${length / 1000} km` : `${length} m`;
    return { text, width: (length / max) * 110 };
  }

  function draw() {
    const s = scene.value;
    if (!s) return;
    const { head, full, group, playing, rate, travel } = props.playback;
    const shown = { head: head.value, full: full.value, group: group.value };
    if (flat.value && plan)
      plan.render({
        ...shown,
        view: planView,
        widths: widths.value,
        roads: display.settings.roads,
      });
    else
      s.render({
        ...shown,
        follow: playing.value && !calm,
        rate: rate.value,
        travel: travel.value,
        smooth: !calm,
        view,
      });
    const shownMap = flat.value && plan ? plan : s;
    scale.value = scaleOf((pixels) => shownMap.toMeters(pixels));
    north.value = flat.value ? 0 : view.yaw;
    placeTags(s);
    marker.value = full.value || travel.value ? null : toScreen(s, s.headPosition(head.value));
  }

  function resize() {
    const e = box.value;
    if (!e || !scene.value) return;
    scene.value.resize(e.clientWidth, e.clientHeight);
    plan?.resize(e.clientWidth, e.clientHeight);
    draw();
  }

  async function buildScene(id = job) {
    // three.js は大きいので、使うときに読み込む。
    const { createRenderer, SnowScene } = await import('@/scene/SnowScene.ts');
    const courses = await loadCourses().catch(() => null);
    if (id !== job || !terrain || !canvas.value) return;
    renderer ??= createRenderer(canvas.value);
    scene.value?.dispose();
    scene.value = new SnowScene(
      renderer,
      terrain,
      props.log,
      courses && buildOverlay(courses, props.log, terrain),
      innerWidth < 600
    );
    scene.value.setWidths(widths.value);
    if (!display.settings.roads) scene.value.showRoads(false);
    plan = new PlanMap(planCanvas.value!, scene.value.plan);
    resize();
  }

  /** 真上の図を、全体が見える状態に戻す。 */
  function resetPlan() {
    Object.assign(planView, { zoom: 1, panX: 0, panY: 0 });
    zoomed.value = false;
  }

  /** 地形から作り直す。 */
  async function rebuild() {
    const id = ++job;
    view.yaw = initialYaw();
    view.zoom = 1;
    resetPlan();
    scene.value?.dispose();
    scene.value = null;
    plan = null;
    marker.value = null;
    terrain = null;
    unloaded = false;
    leads.value = '';
    status.value = '雪山を作っています…';
    try {
      const loaded = await terrainOf(key.value);
      if (id !== job) return;
      // 重い計算の前に、上の文言を画面に出す。
      await new Promise((r) => setTimeout(r, 30));
      if (id !== job) return;
      terrain = loaded;
      await buildScene();
      if (id !== job) return;
      status.value = '';
      install.mapShown();
      track('map_show', { result: 'ok' });
    } catch (e) {
      if (id !== job) return;
      console.warn(e);
      track('map_show', { result: 'error', reason: codeOf(e) ?? 'other' });
      unloaded = e instanceof TerrainError && e.code === 'dem';
      const reason = messageOf(e, 'この端末では立体の雪山を表示できませんでした。');
      status.value = `${reason} 集計は下にあります。`;
    }
  }

  // 通信が戻ったら、作れなかった地図を作り直す。
  const retry = () => unloaded && rebuild();
  onMounted(() => addEventListener('online', retry));
  onBeforeUnmount(() => removeEventListener('online', retry));

  onMounted(() => {
    const observer = new ResizeObserver(resize);
    observer.observe(box.value!);
    onBeforeUnmount(() => observer.disconnect());
    rebuild();
  });
  onBeforeUnmount(() => {
    job++;
    scene.value?.dispose();
    renderer?.dispose();
  });

  watch([viewId, () => props.log], ([id], [oldId]) => {
    if (id !== oldId) rebuild();
    else buildScene(); // 停止の指定だけが変わった。地形とカメラはそのまま使う。
  });
  watch(
    () => [
      scene.value,
      props.log,
      display.settings.pointNames,
      display.settings.liftNames,
      display.settings.roadNames,
      ...props.log.groups.map((g) => ('date' in g ? nameOf(g.date) : '')),
    ],
    () => (tags.value = buildTags()),
    { immediate: true }
  );
  // 隠れている間はラベルの大きさを測れないので、表示してから置き直す。
  watch([tags, status], draw, { flush: 'post' });
  // 書体は使う文字が出てから読み込まれ、ラベルの大きさが変わる。読み込むたびに置き直す。
  onMounted(() => document.fonts?.addEventListener('loadingdone', draw));
  onBeforeUnmount(() => document.fonts?.removeEventListener('loadingdone', draw));
  const { position, playing, group, travel } = props.playback;
  watch([position, playing, group, travel], ([p, , g], [old, , oldGroup]) => {
    if (g !== oldGroup) resetPlan();
    if (playing.value && !calm && !flat.value) {
      // 再生中は、1 秒に 0.06 rad ずつゆっくり回す。
      view.yaw += (Math.max(0, p - old) / props.playback.rate.value) * 0.06;
    }
    draw();
  });

  function zoomBy(f: number) {
    const target = flat.value ? planView : view;
    target.zoom = Math.max(0.7, Math.min(scene.value?.maxZoom ?? 6, target.zoom * f));
    zoomed.value = planView.zoom > 1.01;
    draw();
  }
  watch(flat, draw);
  watch(widths, (w) => {
    scene.value?.setWidths(w);
    draw();
  });
  watch(
    () => display.settings.roads,
    (visible) => {
      scene.value?.showRoads(visible);
      draw();
    }
  );

  /** なぞっている指やマウスの、前回の位置 */
  let drag: { x: number; y: number } | null = null;
  /** 押してから動かした長さ(px) */
  let moved = 0;
  function onDown(e: PointerEvent) {
    drag = { x: e.clientX, y: e.clientY };
    moved = 0;
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
  }
  /** 立体図は回し、2 次元の図はずらす。 */
  function onMove(e: PointerEvent) {
    if (!drag) return;
    const [dx, dy] = [e.clientX - drag.x, e.clientY - drag.y];
    drag = { x: e.clientX, y: e.clientY };
    moved += Math.abs(dx) + Math.abs(dy);
    if (!flat.value) view.yaw -= dx * 0.007;
    else if (plan) {
      planView.panX -= plan.toMeters(dx);
      planView.panY += plan.toMeters(dy);
    }
    if (!playing.value) draw();
  }
  function onUp(e: PointerEvent) {
    if (drag && e.type === 'pointerup' && e.button === 0 && moved < 6) emit('tap', e);
    drag = null;
  }
</script>

<template>
  <div ref="box" class="map" :class="{ expanded }">
    <canvas
      ref="canvas"
      role="img"
      aria-label="雪山の立体図に、滑走とリフトの軌跡を重ねたもの"
      :class="{ hidden: status || flat }"
      @pointerdown="onDown"
      @pointermove="onMove"
      @pointerup="onUp"
      @pointercancel="onUp"
    ></canvas>
    <canvas
      ref="planCanvas"
      class="plan"
      role="img"
      aria-label="真上から見た図に、滑走とリフトの軌跡を重ねたもの"
      :class="{ hidden: status || !flat, zoomed }"
      @pointerdown="onDown"
      @pointermove="onMove"
      @pointerup="onUp"
      @pointercancel="onUp"
    ></canvas>
    <p v-if="status" class="status" role="status">{{ status }}</p>
    <!-- v-show は表示の切り替えが遅れ、ラベルを置く時点で大きさを測れない。 -->
    <div class="overlay" :style="{ display: status ? 'none' : 'block' }">
      <svg aria-hidden="true"><path :d="leads" /></svg>
      <span v-for="(t, i) in tags" :key="i" ref="tagElements" :class="t.kind">{{ t.text }}</span>
      <!-- 線やラベルに隠れないように、最後に置いて一番手前に出す。 -->
      <i v-if="marker" :style="{ transform: `translate(${marker.x}px, ${marker.y}px)` }"></i>
    </div>
    <p v-if="!status && scale.width" class="scale">
      {{ scale.text }}
      <i :style="{ width: `${scale.width}px` }"></i>
    </p>
    <div class="corner">
      <MapCompass :north="north" :pitch="flat ? Math.PI / 2 : PITCH" />
      <div class="view" :class="{ idle }">
        <button :aria-label="flat ? '立体で見る' : '平面で見る'" @click="flat = !flat">
          {{ flat ? '立体' : '平面' }}
        </button>
        <div class="zoom">
          <button aria-label="拡大" @click="zoomBy(1.35)">+</button>
          <button aria-label="縮小" @click="zoomBy(1 / 1.35)">−</button>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
  .map {
    position: relative;
    height: 100%;
    overflow: hidden;
  }
  canvas {
    display: block;
    width: 100%;
    height: 100%;
    /* 横のなぞりは回転、縦のなぞりはページのスクロールに使う。 */
    touch-action: pan-y;
    cursor: grab;
  }
  .plan {
    position: absolute;
    inset: 0;
  }
  /* 拡大しているときだけ、縦のなぞりも図の移動に使う。 */
  .plan.zoomed {
    touch-action: none;
  }
  /* 全画面ではページを動かさないので、すべてのなぞりを地図の操作に使う。 */
  .expanded canvas {
    touch-action: none;
  }
  .hidden {
    visibility: hidden;
  }
  .overlay i {
    position: absolute;
    left: -11px;
    top: -11px;
    width: 22px;
    height: 22px;
    border: 4px solid var(--map-ink);
    border-radius: 50%;
    background: var(--data-hot);
    box-shadow: 0 0 0 2px var(--on-map);
  }
  .status {
    position: absolute;
    inset: 42% 16px auto;
    text-align: center;
  }
  .overlay {
    position: absolute;
    inset: 0;
    pointer-events: none;
  }
  .overlay svg {
    position: absolute;
    width: 100%;
    height: 100%;
    stroke: var(--on-map);
    stroke-width: 1.5;
  }
  .overlay span {
    position: absolute;
    left: 0;
    top: 0;
    padding: 2px 8px;
    border-radius: 4px;
    background: var(--map-ink);
    font-weight: 700;
    font-size: 14px;
    line-height: 1.3;
    white-space: nowrap;
  }
  .overlay .lift {
    padding: 1px 6px;
    background: var(--map-label);
    color: var(--map-ink);
    font-size: 13px;
  }
  .overlay .road {
    padding: 0 6px;
    border: 1px solid var(--map-road-edge);
    background: var(--map-road-label);
    color: var(--map-ink);
    font-size: 12px;
  }
  .scale {
    /* シークバーのすぐ上。操作が消えている間は、MapPlayer が画面の下の端まで下げる。 */
    position: absolute;
    right: 12px;
    bottom: calc(84px + max(6px, env(safe-area-inset-bottom)));
    /* 操作の下地の影が、上に重ならないようにする。 */
    z-index: 1;
    transition: transform 0.25s;
    padding: 2px 10px 6px;
    border: 1px solid var(--outline);
    border-radius: 4px;
    background: var(--surface);
    color: var(--on-surface);
    font-weight: 700;
    font-size: 13px;
    text-align: center;
    pointer-events: none;
  }
  .scale i {
    display: block;
    margin: auto;
    height: 6px;
    border: solid currentcolor;
    border-width: 0 2px 2px;
  }
  .corner {
    position: absolute;
    right: 12px;
    top: 8px;
    display: grid;
    justify-items: center;
    gap: 4px;
  }
  .view {
    display: grid;
    gap: 8px;
    transition: opacity 0.25s;
  }
  .view.idle {
    opacity: 0;
  }
  .view button {
    width: 44px;
    padding: 0;
  }
  .zoom {
    display: grid;
    border-radius: 8px;
    overflow: hidden;
  }
  .zoom button {
    border-radius: 0;
    font-size: 20px;
  }
  /* 角を丸めるために外側を切っているので、内側に出す。 */
  .zoom button:focus-visible {
    outline-offset: -3px;
  }
  .zoom button + button {
    border-top: 0;
  }
</style>

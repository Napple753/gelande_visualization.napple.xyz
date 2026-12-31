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
  import type { Log, Timeline } from '@/core/index.ts';
  import { track } from '@/lib/analytics.ts';
  import { loadCourses } from '@/courses/load.ts';
  import { buildOverlay } from '@/courses/overlay.ts';
  import { buildTags, placeTags, type Tag } from '@/scene/labels.ts';
  import { PlanMap, type PlanView } from '@/scene/PlanMap.ts';
  import { slopeGuide, type SlopeGuide, turnTo } from '@/scene/slope.ts';
  import { tagFont } from '@/scene/tagArt.ts';
  import { lineWidths } from '@/scene/style.ts';
  import { nightShade } from '@/scene/night.ts';
  import type { SnowScene, View } from '@/scene/SnowScene.ts';
  import { codeOf, messageOf } from '@/state/messages.ts';
  import { useDisplay } from '@/state/display.ts';
  import { useInstall } from '@/state/install.ts';
  import { type Playback, reducedMotion } from '@/state/playback.ts';
  import { useSkiLog } from '@/state/skiLog.ts';
  import type { Terrain } from '@/terrain/terrain.ts';
  import { TerrainError } from '@/terrain/tiles.ts';
  import MapCompass from './MapCompass.vue';

  const props = defineProps<{
    log: Log;
    timeline: Timeline;
    playback: Playback;
    expanded: boolean;
    idle: boolean;
  }>();
  /** 真上から見た 2 次元の図を見せる */
  const flat = defineModel<boolean>('flat', { required: true });
  /** なぞらずに、地図を軽く押した */
  const emit = defineEmits<{ tap: [e: PointerEvent] }>();
  const { viewId, key, nameOf, terrainOf } = useSkiLog();

  const display = useDisplay();
  const install = useInstall();
  const widths = computed(() => lineWidths(display.settings));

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

  /** 見下ろす角度(rad) */
  const pitch = ref(0);
  /** 立体の図の角度を、斜面の法線に合わせて動かす。切ると、角度を今のまま固定する。 */
  const alongSlope = ref(true);

  const view: View = { yaw: 0, pitch: 0, zoom: 1 };
  let guide: SlopeGuide | null = null;
  const planView: PlanView = { zoom: 1, panX: 0, panY: 0 };
  let plan: PlanMap | null = null;
  const calm = reducedMotion();
  let renderer: WebGLRenderer | null = null;
  const scene = shallowRef<SnowScene | null>(null);
  let terrain: Terrain | null = null;
  let job = 0;
  /** 標高データを読み込めなかった */
  let unloaded = false;

  const tags = shallowRef<Tag[]>([]);

  /** 立体の座標を、見せている図の上の位置(px)に直す。カメラの後ろなら null。 */
  const toScreen = (s: SnowScene, v: Vector3) =>
    flat.value && plan ? plan.project({ x: v.x, y: -v.z }) : s.project(v);

  /** 名前を置く。立体の図では、山に隠れる所が分かるように、図の中に描く。HTML の方は、大きさを測るためと読み上げのために残す。 */
  function showTags(s: SnowScene) {
    const { group } = props.playback;
    const elements = tagElements.value ?? [];
    const boxes = tags.value.map((tag, i) => {
      const e = elements[i];
      const other =
        props.log.kind === 'trip' && group.value && tag.groups && !tag.groups.includes(group.value);
      const behind = !flat.value && s.isBehind(tag.spots);
      const at = !e || other || behind ? null : toScreen(s, tag.position);
      return { at, w: e?.offsetWidth ?? 0, h: e?.offsetHeight ?? 0, road: tag.kind === 'road' };
    });
    const placed = placeTags(boxes);
    if (!flat.value)
      s.drawLabels(
        placed.flatMap((p, i) => {
          const [tag, { at, w, h }] = [tags.value[i], boxes[i]];
          return p && at ? [{ tag, font: tagFont(tag.kind, 14), w, h, placed: p }] : [];
        }),
        night.value
      );
    let path = '';
    placed.forEach((p, i) => {
      const e = elements[i];
      if (!e) return;
      e.style.visibility = p ? 'visible' : 'hidden';
      if (!p) return;
      e.style.transform = `translate(${p.x}px, ${p.y}px)`;
      if (p.lead) path += `M${p.lead.x} ${p.lead.from}L${p.lead.x} ${p.lead.to}`;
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
    const { head, full, group, playing, rate, travel, time } = props.playback;
    const shown = { head: head.value, full: full.value, group: group.value };
    s.light(time.value);
    if (flat.value && plan)
      plan.render({
        ...shown,
        view: planView,
        widths: widths.value,
        roads: display.settings.roads,
        stays: true,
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
    pitch.value = flat.value ? Math.PI / 2 : view.pitch;
    showTags(s);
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
    const opened = !guide;
    guide = slopeGuide(terrain, props.log, props.timeline);
    if (opened) Object.assign(view, aim(guide));
    if (!display.settings.roads) scene.value.showRoads(false);
    plan = new PlanMap(planCanvas.value!, scene.value.plan);
    resize();
  }

  /** 斜面の法線に合わせるときの角度。全体を見せるときは、その範囲の平均にする。 */
  function aim(g: SlopeGuide) {
    const { full, group, position, rate } = props.playback;
    if (!full.value) return g.around(position.value, rate.value);
    const { log } = props;
    if (log.kind !== 'trip' || !group.value) return g.overall();
    const { start, end } = log.groups[group.value - 1];
    return g.overall(start, end);
  }

  /** 向きを変えるのにかける時間の目安(秒) */
  const EASE = 0.8;
  let turnedAt = 0;
  /** 経った時間の分だけ、斜面の法線に合う角度へ近づける。残りの角度(rad)を返す。 */
  function turn(): number {
    if (!guide) return 0;
    const now = performance.now();
    const f = 1 - Math.exp(-Math.min(100, now - turnedAt) / 1000 / EASE);
    turnedAt = now;
    const goal = aim(guide);
    const [dy, dp] = [turnTo(view.yaw, goal.yaw) - view.yaw, goal.pitch - view.pitch];
    view.yaw += dy * f;
    view.pitch += dp * f;
    return Math.max(Math.abs(dy), Math.abs(dp)) * (1 - f);
  }

  let settling = 0;
  /** 再生していないときに、斜面の法線に合う角度まで動かす。 */
  function settle() {
    cancelAnimationFrame(settling);
    if (!alongSlope.value || flat.value || playing.value || !guide) return;
    if (calm) Object.assign(view, aim(guide));
    const rest = calm ? 0 : turn();
    draw();
    if (rest > 0.002) settling = requestAnimationFrame(settle);
  }
  onBeforeUnmount(() => cancelAnimationFrame(settling));

  function toggleAlongSlope() {
    alongSlope.value = !alongSlope.value;
    settle();
  }

  /** 真上の図を、全体が見える状態に戻す。 */
  function resetPlan() {
    Object.assign(planView, { zoom: 1, panX: 0, panY: 0 });
    zoomed.value = false;
  }

  /** 地形から作り直す。 */
  async function rebuild() {
    const id = ++job;
    guide = null;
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
    () =>
      (tags.value = scene.value ? buildTags(scene.value, props.log, nameOf, display.settings) : []),
    { immediate: true }
  );
  // 使わなくなった札の絵を残さない。
  watch(tags, () => scene.value?.refreshLabels());
  // 隠れている間はラベルの大きさを測れないので、表示してから置き直す。
  watch([tags, status], draw, { flush: 'post' });
  // 書体は使う文字が出てから読み込まれ、ラベルの大きさが変わる。読み込むたびに置き直す。
  function onFonts() {
    scene.value?.refreshLabels();
    draw();
  }
  onMounted(() => document.fonts?.addEventListener('loadingdone', onFonts));
  onBeforeUnmount(() => document.fonts?.removeEventListener('loadingdone', onFonts));
  const { position, playing, group, travel, time } = props.playback;
  /** 地図にかける、夜の暗さ */
  const night = computed(() => nightShade(time.value, props.log, travel.value?.progress ?? null));
  watch([position, playing, group, travel], ([, , g], [, , oldGroup]) => {
    if (g !== oldGroup) resetPlan();
    if (alongSlope.value && guide) {
      // 全体を見せるときは、場所もすぐに切り替わるので、角度も合わせて切り替える。
      if (props.playback.full.value) Object.assign(view, aim(guide));
      else if (playing.value && !calm) turn();
    }
    draw();
  });

  function zoomBy(f: number) {
    const target = flat.value ? planView : view;
    target.zoom = Math.max(0.7, Math.min(scene.value?.maxZoom ?? 6, target.zoom * f));
    zoomed.value = planView.zoom > 1.01;
    draw();
  }
  watch(flat, () => {
    draw();
    settle();
  });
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
  /** 押してから動かした長さ(px)。aside は、そのうち横の分。 */
  let moved = 0;
  let aside = 0;
  function onDown(e: PointerEvent) {
    drag = { x: e.clientX, y: e.clientY };
    moved = aside = 0;
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
  }
  /** 立体図は回し、2 次元の図はずらす。 */
  function onMove(e: PointerEvent) {
    if (!drag) return;
    const [dx, dy] = [e.clientX - drag.x, e.clientY - drag.y];
    drag = { x: e.clientX, y: e.clientY };
    moved += Math.abs(dx) + Math.abs(dy);
    aside += Math.abs(dx);
    if (!flat.value) {
      // 自分で回したら、その角度に固定する。軽く押しただけのときの揺れでは固定しない。
      if (aside >= 6) alongSlope.value = false;
      if (!alongSlope.value) view.yaw -= dx * 0.007;
    } else if (plan) {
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
    <div v-if="flat && night" class="night" :style="{ opacity: night }"></div>
    <p v-if="status" class="status" role="status">{{ status }}</p>
    <!-- v-show は表示の切り替えが遅れ、ラベルを置く時点で大きさを測れない。 -->
    <div class="overlay" :style="{ display: status ? 'none' : 'block' }">
      <svg aria-hidden="true" :class="{ measured: !flat }"><path :d="leads" /></svg>
      <span
        v-for="(t, i) in tags"
        :key="i"
        ref="tagElements"
        :class="[t.kind, { measured: !flat }]"
        >{{ t.text }}</span
      >
      <!-- 線やラベルに隠れないように、最後に置いて一番手前に出す。 -->
      <i v-if="marker" :style="{ transform: `translate(${marker.x}px, ${marker.y}px)` }"></i>
    </div>
    <p v-if="!status && scale.width" class="scale">
      {{ scale.text }}
      <i :style="{ width: `${scale.width}px` }"></i>
    </p>
    <div class="corner">
      <MapCompass
        :north="north"
        :pitch="pitch"
        :along-slope="alongSlope"
        :disabled="flat || !!status"
        @toggle="toggleAlongSlope"
      />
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
  .night {
    position: absolute;
    inset: 0;
    background: var(--map-ground);
    pointer-events: none;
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
  .overlay .measured {
    opacity: 0;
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

<script setup lang="ts">
  import type { Vector3, WebGLRenderer } from 'three';
  import { onBeforeUnmount, onMounted, ref, shallowRef, useTemplateRef, watch } from 'vue';
  import type { Log } from '@/core/index.ts';
  import { integer, shortDate } from '@/lib/format.ts';
  import { loadCourses } from '@/courses/load.ts';
  import { buildOverlay } from '@/courses/overlay.ts';
  import { PlanMap } from '@/scene/PlanMap.ts';
  import type { SnowScene, View } from '@/scene/SnowScene.ts';
  import { messageOf } from '@/state/messages.ts';
  import { type Playback, reducedMotion } from '@/state/playback.ts';
  import { useSkiLog } from '@/state/skiLog.ts';
  import { loadTerrain, type Terrain } from '@/terrain/terrain.ts';

  const props = defineProps<{ log: Log; playback: Playback }>();
  const { viewId, files, nameOf } = useSkiLog();

  const box = useTemplateRef('box');
  const canvas = useTemplateRef('canvas');
  const planCanvas = useTemplateRef('planCanvas');
  const tagElements = useTemplateRef<HTMLElement[]>('tagElements');
  const leads = ref('');
  const status = ref('');
  /** 真上から見た 2 次元の図を見せる */
  const flat = ref(false);
  const zoomed = ref(false);
  /** 再生中の現在位置(px)。見せないときは null。 */
  const marker = ref<{ x: number; y: number } | null>(null);

  const view: View = { yaw: 0, zoom: 1, panX: 0, panY: 0 };
  let plan: PlanMap | null = null;
  const calm = reducedMotion();
  let renderer: WebGLRenderer | null = null;
  const scene = shallowRef<SnowScene | null>(null);
  let terrain: Terrain | null = null;
  let cache = new Map<number | string, Terrain>();
  let job = 0;

  interface Tag {
    text: string;
    /** 印を付ける点。リフト名では使わない。 */
    index?: number;
    /** リフト名の場所 */
    position?: Vector3;
    /** 全体表示で日を絞ったとき、これらの日だけで見せる。 */
    groups?: number[];
  }
  const tags = shallowRef<Tag[]>([]);

  const buildTags = (): Tag[] => [
    ...pointTags(),
    ...(scene.value?.liftNames ?? []).map(({ name, ...rest }) => ({ text: name, ...rest })),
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

  /** 立体の座標を、見せている図の上の位置(px)に直す。画面の外なら null。 */
  const toScreen = (s: SnowScene, v: Vector3) =>
    flat.value && plan ? plan.project({ x: v.x, y: -v.z }) : s.project(v);

  /** ラベルを置く。重なるときは上下にずらし、引き出し線を付ける。画面の外なら隠す。 */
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
      const x = Math.max(2, Math.min(box.value!.clientWidth - w - 2, p.x - w / 2));
      const y0 = p.y - 26;
      let y = y0;
      const hits = () =>
        placed.some(
          (r) => x < r.x + r.w + 2 && r.x < x + w + 2 && y < r.y + r.h + 2 && r.y < y + h + 2
        );
      for (let k = 1; k < 24 && hits(); k++) y = y0 + (k & 1 ? 1 : -1) * Math.ceil(k / 2) * 12;
      if (Math.abs(y - y0) > 13) path += `M${p.x} ${y > y0 ? y : y + h}L${p.x} ${p.y}`;
      placed.push({ x, y, w, h });
      e.style.transform = `translate(${x}px, ${y}px)`;
    });
    leads.value = path;
  }

  function draw() {
    const s = scene.value;
    if (!s) return;
    const { head, full, group, playing } = props.playback;
    const target = flat.value && plan ? plan : s;
    target.render({
      head: head.value,
      full: full.value,
      group: group.value,
      follow: playing.value && !calm,
      smooth: !calm,
      view,
    });
    placeTags(s);
    marker.value = full.value ? null : toScreen(s, s.headPosition(head.value));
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
    plan = new PlanMap(planCanvas.value!, scene.value.plan);
    resize();
  }

  /** 地形から作り直す。 */
  async function rebuild() {
    const id = ++job;
    const { log } = props;
    const cacheKey = log.kind === 'trip' ? 'trip' : log.points[0].t;
    view.yaw = initialYaw();
    view.zoom = 1;
    view.panX = view.panY = 0;
    zoomed.value = false;
    scene.value?.dispose();
    scene.value = null;
    plan = null;
    marker.value = null;
    terrain = null;
    leads.value = '';
    status.value = '雪山を作っています…';
    try {
      const loaded = cache.get(cacheKey) ?? (await loadTerrain(log));
      if (id !== job) return;
      cache.set(cacheKey, loaded);
      // 重い計算の前に、上の文言を画面に出す。
      await new Promise((r) => setTimeout(r, 30));
      if (id !== job) return;
      terrain = loaded;
      await buildScene();
      if (id === job) status.value = '';
    } catch (e) {
      if (id !== job) return;
      console.warn(e);
      const reason = messageOf(e, 'この端末では立体の雪山を表示できませんでした。');
      status.value = `${reason} 集計は下にあります。`;
    }
  }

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

  watch(files, () => (cache = new Map()), { flush: 'sync' });
  watch([viewId, () => props.log], ([id], [oldId]) => {
    if (id !== oldId) rebuild();
    else buildScene(); // 停止の指定だけが変わった。地形とカメラはそのまま使う。
  });
  watch(
    () => [
      scene.value,
      props.log,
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
  const { position, playing, group } = props.playback;
  watch([position, playing, group], ([p, , g], [old, , oldGroup]) => {
    if (playing.value || g !== oldGroup) view.panX = view.panY = 0;
    if (playing.value && !calm) {
      // 再生中は、1 秒に 0.06 rad ずつゆっくり回す。
      view.yaw += (Math.max(0, p - old) / props.playback.speed.value) * 0.06;
    }
    draw();
  });

  function zoomBy(f: number) {
    view.zoom = Math.max(0.7, Math.min(scene.value?.maxZoom ?? 6, view.zoom * f));
    zoomed.value = view.zoom > 1.01;
    draw();
  }
  function toggleFlat() {
    flat.value = !flat.value;
    draw();
  }

  /** なぞっている指やマウスの、前回の位置 */
  let drag: { x: number; y: number } | null = null;
  function onDown(e: PointerEvent) {
    drag = { x: e.clientX, y: e.clientY };
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
  }
  /** 立体図は回し、2 次元の図はずらす。 */
  function onMove(e: PointerEvent) {
    if (!drag) return;
    const [dx, dy] = [e.clientX - drag.x, e.clientY - drag.y];
    drag = { x: e.clientX, y: e.clientY };
    if (!flat.value) view.yaw -= dx * 0.007;
    else if (plan && !playing.value) {
      const [x, y] = [-plan.toMeters(dx), plan.toMeters(dy)];
      view.panX += x;
      view.panY += y;
      plan.pan(x, y);
    }
    if (!playing.value) draw();
  }
  function onUp() {
    drag = null;
  }
</script>

<template>
  <div ref="box" class="map">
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
      <span v-for="(t, i) in tags" :key="i" ref="tagElements" :class="{ lift: t.position }">{{
        t.text
      }}</span>
      <!-- 線やラベルに隠れないように、最後に置いて一番手前に出す。 -->
      <i v-if="marker" :style="{ transform: `translate(${marker.x}px, ${marker.y}px)` }"></i>
    </div>
    <div class="view">
      <button aria-label="拡大" @click="zoomBy(1.35)">+</button>
      <button aria-label="縮小" @click="zoomBy(1 / 1.35)">−</button>
      <button :aria-pressed="flat" @click="toggleFlat">真上</button>
    </div>
  </div>
</template>

<style scoped>
  .map {
    position: relative;
    height: clamp(400px, 62vw, 680px);
    margin-top: 4px;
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
  .hidden {
    visibility: hidden;
  }
  .overlay i {
    position: absolute;
    left: -11px;
    top: -11px;
    width: 22px;
    height: 22px;
    border: 4px solid var(--ink);
    border-radius: 50%;
    background: var(--hot);
    box-shadow: 0 0 0 2px #fff;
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
  svg {
    position: absolute;
    width: 100%;
    height: 100%;
    stroke: #fff;
    stroke-width: 1.5;
  }
  .overlay span {
    position: absolute;
    left: 0;
    top: 0;
    padding: 2px 8px;
    border-radius: 4px;
    background: var(--ink);
    font-weight: 700;
    font-size: 14px;
    line-height: 1.3;
    white-space: nowrap;
  }
  .overlay .lift {
    padding: 1px 6px;
    background: #fff;
    color: var(--ink);
    font-size: 13px;
  }
  .view {
    position: absolute;
    right: max(16px, 4vw);
    top: 0;
    display: grid;
    gap: 6px;
  }
  .view button {
    width: 48px;
    padding: 0;
  }
  .view button:not([aria-pressed='true']) {
    background: var(--deep);
  }
</style>

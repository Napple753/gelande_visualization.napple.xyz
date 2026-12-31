<script setup lang="ts">
  import { computed } from 'vue';

  const props = defineProps<{
    /** 北の向き(rad)。画面の奥(平面では上)が 0 で、時計回り。 */
    north: number;
    /** 見下ろす角度(rad)。真上からは π/2。小さいほど、盤が寝て見える。 */
    pitch: number;
    /** 角度を、斜面の法線に合わせて動かしている */
    alongSlope: boolean;
    /** 角度を変えられない(平面の図など)。方位だけを見せる。 */
    disabled: boolean;
  }>();
  defineEmits<{ toggle: [] }>();
  const label = computed(() => (props.alongSlope ? '自動' : '固定'));

  const RADIUS = 21;
  /** 針の中央の高さと、盤の厚み */
  const [RISE, DEPTH] = [6, 5];

  /** 盤の上の位置を、斜めから見た図の上の位置に直す。angle は北から時計回り。 */
  const at = (angle: number, r: number, height = 0): [number, number] => {
    const a = props.north + angle;
    const y = -Math.cos(a) * r * Math.sin(props.pitch) - height * Math.cos(props.pitch);
    return [Math.sin(a) * r, y];
  };
  const flatness = computed(() => RADIUS * Math.sin(props.pitch));
  const depth = computed(() => DEPTH * Math.cos(props.pitch));
  /** 中央が盛り上がった針の、4 つの面。奥の面から描く。 */
  const facets = computed(() => {
    const top = at(0, 0, RISE);
    const [n, e, s, w] = [at(0, 10.5), at(Math.PI / 2, 5), at(Math.PI, 12), at(-Math.PI / 2, 5)];
    return [
      { color: '#ff5a36', points: [top, n, w] },
      { color: '#c93c1c', points: [top, n, e] },
      { color: '#ffffff', points: [top, s, w] },
      { color: '#b9c6ee', points: [top, s, e] },
    ]
      .sort((a, b) => a.points[1][1] + a.points[2][1] - b.points[1][1] - b.points[2][1])
      .map((f) => ({ color: f.color, points: f.points.map((p) => p.join()).join(' ') }));
  });
  /** 文字は寝かせず、読めるように立てる。 */
  const letter = computed(() => at(0, 17));
</script>

<template>
  <button
    type="button"
    :disabled="disabled"
    :aria-label="`方位(Nが北)。カメラの角度: ${label}`"
    :title="disabled ? undefined : alongSlope ? '角度を固定する' : '斜面に合わせて角度を動かす'"
    @click="$emit('toggle')"
  >
    <svg viewBox="-22 -22 44 44" aria-hidden="true">
      <template v-if="depth > 0.1">
        <ellipse class="side" :cy="depth" :rx="RADIUS" :ry="flatness" />
        <rect class="side" :x="-RADIUS" y="0" :width="RADIUS * 2" :height="depth" />
      </template>
      <ellipse class="face" :rx="RADIUS" :ry="flatness" />
      <polygon v-for="f in facets" :key="f.color" :fill="f.color" :points="f.points" />
      <text :x="letter[0]" :y="letter[1] + 3.5">N</text>
    </svg>
    <span v-if="!disabled" :class="{ on: alongSlope }">{{ label }}</span>
  </button>
</template>

<style scoped>
  button {
    display: grid;
    justify-items: center;
    padding: 0;
    border: 0;
    background: none;
    color: var(--on-map);
  }
  button:disabled {
    opacity: 1;
  }
  span {
    padding: 0 8px;
    border: 1px solid var(--on-map-muted);
    border-radius: 9px;
    background: var(--map-ground);
    color: var(--on-map-muted);
    font-weight: 700;
    font-size: 11px;
    line-height: 16px;
  }
  .on {
    border-color: var(--map-accent);
    background: var(--map-accent);
    color: var(--map-ground);
  }
  svg {
    display: block;
    width: 56px;
    height: 56px;
  }
  .side {
    fill: var(--map-compass-edge);
  }
  .face {
    fill: var(--map-sky);
    stroke: var(--map-compass-edge);
  }
  text {
    fill: var(--on-map);
    font-weight: 700;
    font-size: 10px;
    text-anchor: middle;
  }
</style>

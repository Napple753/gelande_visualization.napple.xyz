<script setup lang="ts">
  import { computed } from 'vue';

  const props = defineProps<{
    /** 北の向き(rad)。画面の奥(平面では上)が 0 で、時計回り。 */
    north: number;
    /** 見下ろす角度(rad)。真上からは π/2。小さいほど、盤が寝て見える。 */
    pitch: number;
  }>();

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
  <svg viewBox="-22 -22 44 44" role="img" aria-label="方位(Nが北)">
    <template v-if="depth > 0.1">
      <ellipse class="side" :cy="depth" :rx="RADIUS" :ry="flatness" />
      <rect class="side" :x="-RADIUS" y="0" :width="RADIUS * 2" :height="depth" />
    </template>
    <ellipse class="face" :rx="RADIUS" :ry="flatness" />
    <polygon v-for="f in facets" :key="f.color" :fill="f.color" :points="f.points" />
    <text :x="letter[0]" :y="letter[1] + 3.5">N</text>
  </svg>
</template>

<style scoped>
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

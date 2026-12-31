<script setup lang="ts">
  /** 北の向き(rad)。画面の上が 0 で、時計回り。 */
  defineProps<{ north: number }>();
</script>

<template>
  <svg viewBox="0 0 44 44" role="img" aria-label="方位(Nが北)">
    <circle cx="22" cy="22" r="22" />
    <g :transform="`rotate(${(north * 180) / Math.PI} 22 22)`">
      <path class="north" d="M22 14l5 11h-10z" />
      <path class="south" d="M22 36l5-11h-10z" />
      <text x="22" y="12">N</text>
    </g>
  </svg>
</template>

<style scoped>
  svg {
    display: block;
    width: 44px;
    height: 44px;
  }
  circle {
    fill: rgb(5 14 56 / 72%);
  }
  .north {
    fill: var(--hot);
  }
  .south {
    fill: #fff;
  }
  text {
    fill: #fff;
    font-weight: 700;
    font-size: 11px;
    text-anchor: middle;
  }
</style>

<script setup lang="ts">
  import { computed } from 'vue';
  import type { Log } from '@/core/index.ts';
  import { integer, km } from '@/lib/format.ts';

  const props = defineProps<{ log: Log }>();
  const s = computed(() => props.log.summary);
  const minutes = (sec: number) => Math.round(sec / 60);
</script>

<template>
  <section class="main">
    <dl class="wrap">
      <div>
        <dt>移動距離</dt>
        <dd>
          <b class="num">{{ km(s.total) }}</b><small>km</small>
        </dd>
      </div>
      <div>
        <dt>最高速度</dt>
        <dd>
          <b class="num">{{ s.maxSpeed.toFixed(1) }}</b><small>km/h</small>
        </dd>
      </div>
      <div>
        <dt>リフト</dt>
        <dd>
          <b class="num">{{ s.lifts }}</b><small>本</small>
        </dd>
      </div>
    </dl>
  </section>
  <section class="sub">
    <dl class="wrap">
      <div>
        <dt>滑走だけの距離</dt>
        <dd>
          <b class="num">{{ km(s.run) }}</b><small>km</small>
        </dd>
      </div>
      <div>
        <dt>滑り降りた標高差</dt>
        <dd>
          <b class="num">{{ integer(s.drop) }}</b><small>m</small>
        </dd>
      </div>
      <div>
        <dt>標高の範囲</dt>
        <dd>
          <b class="num">{{ integer(s.zMin) }}–{{ integer(s.zMax) }}</b
          ><small>m</small>
        </dd>
      </div>
      <div>
        <dt>滑走時間</dt>
        <dd>
          <b class="num">{{ minutes(s.moving) }}</b><small>分</small>
        </dd>
      </div>
      <div>
        <dt>リフト乗車時間</dt>
        <dd>
          <b class="num">{{ minutes(s.riding) }}</b><small>分</small>
        </dd>
      </div>
    </dl>
  </section>
</template>

<style scoped>
  dl {
    display: grid;
    margin-block: 0;
  }
  dd {
    margin: 0;
    white-space: nowrap;
  }
  small {
    margin-left: 3px;
  }
  .main {
    border-top: 1px solid var(--outline);
    background: var(--surface);
  }
  .main dl {
    grid-template-columns: repeat(3, auto);
    justify-content: space-between;
    gap: 12px;
    padding-block: 26px;
  }
  .main :is(dt, small) {
    font-weight: 700;
    font-size: 15px;
  }
  .main .num {
    font-size: clamp(44px, 12vw, 116px);
  }
  .sub {
    border-block: 1px solid var(--outline);
    background: var(--surface);
  }
  .sub dl {
    grid-template-columns: repeat(auto-fit, minmax(140px, 1fr));
    gap: 16px 24px;
    padding-block: 22px;
  }
  .sub :is(dt, small) {
    font-size: 14px;
  }
  .sub dt {
    color: var(--on-surface-muted);
  }
  .sub .num {
    font-size: 29px;
  }
</style>

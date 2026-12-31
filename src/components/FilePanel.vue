<script setup lang="ts">
  import { computed } from 'vue';
  import { findOverlaps } from '@/core/index.ts';
  import { timeSpan } from '@/lib/format.ts';
  import { useSkiLog } from '@/state/skiLog.ts';

  const SHOWN = 12;
  const { files, moveFile, removeFile } = useSkiLog();
  const overlaps = computed(() => findOverlaps(files.value));
</script>

<template>
  <section>
    <h2>読み込んだファイル</h2>
    <ol>
      <li v-for="(f, i) in files" :key="i">
        <span>
          <b>{{ f.name }}</b>
          <small>{{ timeSpan(f.points[0].t, f.points[f.points.length - 1].t) }}</small>
        </span>
        <span v-if="files.length > 1" class="move">
          <button
            :disabled="i === 0"
            :aria-label="`${f.name}の優先順位を上げる`"
            @click="moveFile(i, -1)"
          >
            ▲
          </button>
          <button
            :disabled="i === files.length - 1"
            :aria-label="`${f.name}の優先順位を下げる`"
            @click="moveFile(i, 1)"
          >
            ▼
          </button>
          <button :aria-label="`${f.name}を外す`" @click="removeFile(i)">✕</button>
        </span>
      </li>
    </ol>
    <template v-if="overlaps.length">
      <p><b>時間の重なり</b> 上にあるファイルを優先して使います。▲▼で入れ替えられます。</p>
      <ul>
        <li v-for="(o, i) in overlaps.slice(0, SHOWN)" :key="i">
          {{ timeSpan(...o.range) }} は <b>{{ files[o.winner].name }}</b> を使用
        </li>
        <li v-if="overlaps.length > SHOWN">ほか{{ overlaps.length - SHOWN }}か所</li>
      </ul>
    </template>
    <p v-else-if="files.length > 1">時間の重なりはありません。</p>
  </section>
</template>

<style scoped>
  p {
    color: var(--on-surface-muted);
    font-size: 15px;
  }
  b {
    overflow-wrap: anywhere;
  }
  ol {
    list-style: none;
    padding: 0;
    margin: 14px 0;
  }
  ol li {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 10px;
    padding: 10px 0;
    border-top: 1px solid var(--outline);
  }
  ol b {
    display: block;
    line-height: 1.35;
  }
  small {
    color: var(--on-surface-muted);
    font-size: 14px;
  }
  .move {
    display: flex;
    gap: 4px;
    flex: none;
  }
  .move button {
    min-width: 44px;
    padding: 0;
    font-size: 14px;
  }
  ul {
    padding-left: 1.2em;
    margin: 8px 0;
    color: var(--on-surface-muted);
    font-size: 15px;
  }
</style>

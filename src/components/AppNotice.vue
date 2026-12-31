<script setup lang="ts">
  import { ref } from 'vue';
  import { useInstall } from '@/state/install.ts';
  import { useSkiLog } from '@/state/skiLog.ts';
  import { useUpdate } from '@/state/update.ts';

  // 新しい版の知らせと、アプリとして追加する案内。両方あるときは、新しい版を先に出す。
  const { log, kept } = useSkiLog();
  const update = useUpdate();
  const install = useInstall();
  /** 「あとで」を押した。このページを開いている間は出さない。 */
  const later = ref(false);
</script>

<template>
  <aside v-if="log && update.ready && !later" role="status">
    <p>
      新しい版があります。{{
        kept
          ? '更新しても、開いている記録はそのまま残ります。'
          : '更新すると、開いている記録は閉じます。'
      }}
    </p>
    <button class="primary" @click="update.apply">更新する</button>
    <button @click="later = true">あとで</button>
  </aside>
  <aside v-else-if="log && install.hint" role="status">
    <p v-if="install.hint === 'button'">アプリとして追加すると、次からすぐに開けます。</p>
    <p v-else>ブラウザーの共有メニューの「ホーム画面に追加」で、アプリとしてすぐに開けます。</p>
    <button v-if="install.hint === 'button'" class="primary" @click="install.install">
      追加する
    </button>
    <button @click="install.answer">閉じる</button>
  </aside>
</template>

<style scoped>
  aside {
    position: fixed;
    inset: auto 0 max(12px, env(safe-area-inset-bottom));
    z-index: 5;
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: flex-end;
    gap: 8px;
    width: fit-content;
    max-width: min(100% - 24px, 640px);
    margin-inline: auto;
    padding: 12px 14px;
    border: 1px solid var(--on-surface-muted);
    border-radius: 12px;
    background: var(--surface);
    color: var(--on-surface);
  }
  p {
    flex: 1 1 260px;
    line-height: 1.5;
    font-size: 15px;
  }
</style>

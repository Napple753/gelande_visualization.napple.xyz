<script setup lang="ts">
  import { useSkiLog } from '@/state/skiLog.ts';
  import FilePicker from './FilePicker.vue';
  import RepositoryLink from './RepositoryLink.vue';

  defineProps<{ dragging: boolean }>();
  const { open, error, busy } = useSkiLog();
</script>

<template>
  <main class="wrap start">
    <h1>GPXから、雪山の滑走ログを。</h1>
    <p>
      スキーやスノーボードの記録を読み込むと、リフトと滑走を自動で見分け、実際の地形で作った立体の雪山に重ねます。
    </p>
    <p v-if="error" class="alert" role="alert">{{ error }}</p>
    <FilePicker class="pick" :class="{ dragging }" @pick="open($event, false)">
      <span v-if="busy" role="status">読み込んでいます…</span>
      <span v-else>
        GPXファイルを選ぶ
        <small>
          ここにドロップもできます。午前と午後、泊まりの数日分など、複数まとめて選べます
        </small>
      </span>
    </FilePicker>
    <p>
      GPXの中身は外部へ送りません。解析はすべてこのブラウザの中で行います。ただし地図を作るときは、その場所の標高タイルを国土地理院から読み込むため、おおよその場所が国土地理院に伝わります。対応地域は日本国内です。
    </p>
    <footer><RepositoryLink /></footer>
  </main>
</template>

<style scoped>
  .start {
    min-height: 100svh;
    display: grid;
    align-content: center;
    gap: 22px;
    padding-block: 32px;
  }
  h1 {
    font-weight: 900;
    font-size: clamp(34px, 8vw, 64px);
    line-height: 1.1;
  }
  p:not(.alert) {
    color: var(--ice);
    max-width: 36em;
  }
  footer {
    font-size: 14px;
    color: var(--ice);
  }
  .pick {
    display: grid;
    place-items: center;
    text-align: center;
    min-height: 210px;
    border-radius: 14px;
    background: #fff;
    color: var(--blue);
    font-weight: 700;
    font-size: 20px;
    padding: 20px;
  }
  .pick.dragging {
    background: var(--hot);
    color: var(--on-hot);
  }
  small {
    display: block;
    font-size: 14px;
    color: var(--muted);
    margin-top: 8px;
    font-weight: 500;
  }
  .dragging small {
    color: inherit;
  }
</style>

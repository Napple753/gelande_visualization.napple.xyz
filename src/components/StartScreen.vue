<script setup lang="ts">
  import { useSkiLog } from '@/state/skiLog.ts';
  import AnalyticsNotice from './AnalyticsNotice.vue';
  import BrandLogo from './BrandLogo.vue';
  import FilePicker from './FilePicker.vue';
  import RepositoryLink from './RepositoryLink.vue';
  import ThemeSelect from './ThemeSelect.vue';

  defineProps<{ dragging: boolean }>();
  const { open, error, busy } = useSkiLog();
</script>

<template>
  <main class="wrap start">
    <ThemeSelect class="theme" />
    <BrandLogo large />
    <h1>滑った跡を、立体に。</h1>
    <p class="lead">GPXから、あの日の雪山を再現する。</p>
    <p>
      スキーやスノーボードの記録を読み込むと、リフトと滑走を自動で見分け、実際の地形で作った立体の雪山に重ねます。
    </p>
    <p v-if="error" class="alert" role="alert">{{ error }}</p>
    <FilePicker class="pick" :class="{ dragging }" @pick="open($event, false)">
      <span v-if="busy" class="busy" role="status">読み込んでいます…</span>
      <span v-else>
        <span class="button primary">{{
          dragging ? 'ここで放すと読み込みます' : 'GPXファイルを選ぶ'
        }}</span>
        <small>
          ここにドロップもできます。午前と午後、泊まりの数日分など、複数まとめて選べます
        </small>
      </span>
    </FilePicker>
    <p>
      GPXの中身は外部へ送りません。解析はすべてこのブラウザの中で行います。ただし地図を作るときは、その場所の標高タイルを国土地理院から読み込むため、おおよその場所が国土地理院に伝わります。対応地域は日本国内です。
    </p>
    <AnalyticsNotice />
    <footer><RepositoryLink /></footer>
  </main>
</template>

<style scoped>
  .start {
    position: relative;
    min-height: 100svh;
    display: grid;
    align-content: center;
    gap: 22px;
    /* 上の余白には、配色の選択が入る。 */
    padding-block: 72px 32px;
  }
  .theme {
    position: absolute;
    top: 16px;
    right: max(16px, 4vw);
  }
  h1 {
    font-weight: 700;
    font-size: clamp(28px, 8vw, 64px);
    line-height: 1.1;
  }
  p:not(.alert, .brand) {
    color: var(--on-surface-muted);
    max-width: 36em;
  }
  .start > .lead {
    color: var(--on-surface);
    font-size: clamp(18px, 3vw, 24px);
  }
  footer {
    font-size: 14px;
    color: var(--on-surface-muted);
  }
  .pick {
    display: grid;
    place-items: center;
    text-align: center;
    min-height: 210px;
    border-radius: 14px;
    border: 2px dashed var(--interactive-outline);
    background: var(--surface);
    padding: 20px;
  }
  .pick.dragging {
    border-style: solid;
    background: var(--primary-container);
    color: var(--on-primary-container);
  }
  .button {
    display: inline-flex;
    align-items: center;
    min-height: 52px;
    padding-inline: 24px;
    font-size: 20px;
  }
  .busy {
    color: var(--primary);
    font-weight: 700;
    font-size: 20px;
  }
  small {
    display: block;
    font-size: 14px;
    color: var(--on-surface-muted);
    margin-top: 12px;
    font-weight: 500;
  }
  .dragging small {
    color: inherit;
  }
</style>

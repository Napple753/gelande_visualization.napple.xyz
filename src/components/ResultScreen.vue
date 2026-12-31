<script setup lang="ts">
  import { computed, defineAsyncComponent, ref } from 'vue';
  import type { Log, Timeline } from '@/core/index.ts';
  import { clock, fullDate, monthDay } from '@/lib/format.ts';
  import { isSavedPage } from '@/saved/template.ts';
  import { usePlayback } from '@/state/playback.ts';
  import { ALL, useSkiLog } from '@/state/skiLog.ts';
  import AnalyticsNotice from './AnalyticsNotice.vue';
  import BrandLogo from './BrandLogo.vue';
  import ElevationSection from './ElevationSection.vue';
  import FilePanel from './FilePanel.vue';
  import FilePicker from './FilePicker.vue';
  import GroupPicker from './GroupPicker.vue';
  import MapPlayer from './MapPlayer.vue';
  import RepositoryLink from './RepositoryLink.vue';
  import RunTable from './RunTable.vue';
  import SavePanel from './SavePanel.vue';
  import SummaryBand from './SummaryBand.vue';
  import ThemeSelect from './ThemeSelect.vue';

  // 保存したページは見るためのもので、読み込みや保存の操作は出さない。
  const saved = isSavedPage();
  // 保存したページには、動画を作るコードも入れない。
  const VideoPanel = import.meta.env.SAVED_PAGE
    ? null
    : defineAsyncComponent(() => import('./VideoPanel.vue'));
  // 手元のファイルとして開くので、サイトの URL で指す。
  const licenses = `${saved ? 'https://yukiato.napple.xyz' : ''}/licenses.txt`;
  const store = useSkiLog();
  const { dates, key, name, busy, notice, viewId } = store;
  // 記録を閉じると、この画面が消えるより先に値が無くなる。それまでは最後の値を使う。
  const log = computed<Log>((last) => store.log.value ?? last!);
  const timeline = computed<Timeline>((last) => store.timeline.value ?? last!);
  const playback = usePlayback(log, timeline);

  const when = computed(() => {
    const { points, kind, groups } = log.value;
    const [a, b] = [points[0].t, points[points.length - 1].t];
    return kind === 'trip'
      ? `${fullDate(a)}–${fullDate(b)} 滑走${groups.length}日`
      : `${fullDate(a)} ${clock(a)}–${clock(b)}`;
  });
  const placeholder = computed(() =>
    log.value.kind === 'trip' ? `${log.value.groups.length}日間の滑走ログ` : 'スキー場名を入力'
  );

  function rename(e: Event) {
    const input = e.target as HTMLInputElement;
    name.value = input.value;
    input.value = name.value; // 空にしたときは、推定した名前に戻る
  }

  const top = ref<HTMLElement>();
  async function addFiles(files: File[]) {
    const before = viewId.value;
    await store.open(files, true);
    if (viewId.value !== before) top.value?.scrollIntoView();
  }

  function reset() {
    store.close();
    scrollTo(0, 0);
  }
</script>

<template>
  <main ref="top">
    <header class="wrap">
      <div class="bar">
        <BrandLogo />
        <ThemeSelect />
      </div>
      <p>{{ when }}</p>
      <h1>
        <input
          :value="name"
          aria-label="スキー場名(編集できます)"
          :placeholder="placeholder"
          autocomplete="off"
          @change="rename"
        />
      </h1>
      <div v-if="dates.length > 1" class="buttons" role="group" aria-label="日付">
        <button :aria-pressed="key === ALL" @click="key !== ALL && store.show(ALL)">全体</button>
        <button
          v-for="d in dates"
          :key="d"
          :aria-pressed="key === d"
          @click="key !== d && store.show(d)"
        >
          {{ monthDay(d) }}
        </button>
      </div>
      <p v-if="notice" class="alert" role="status">{{ notice }}</p>
    </header>

    <MapPlayer class="map" :log="log" :timeline="timeline" :playback="playback" />

    <section class="wrap picker">
      <GroupPicker :log="log" :playback="playback" />
      <div v-if="!saved" class="buttons">
        <FilePicker class="button outlined" @pick="addFiles">GPXを追加</FilePicker>
        <button class="outlined" :disabled="busy" @click="reset">別の地図を開く</button>
        <span v-if="busy" class="busy" role="status">読み込んでいます…</span>
      </div>
    </section>

    <SummaryBand :log="log" />

    <section class="sheet">
      <div class="wrap">
        <ElevationSection :log="log" :timeline="timeline" />
        <RunTable :log="log" />
      </div>
    </section>

    <section class="data">
      <div class="wrap">
        <FilePanel v-if="!saved" />
        <SavePanel />
        <component :is="VideoPanel" v-if="VideoPanel && !saved" />
      </div>
    </section>

    <footer class="wrap">
      <p>
        リフトと滑走は、軌跡の直線らしさ、標高の変化、速度から自動で判定しています。まれに誤ることがあります。最高速度は3秒以上の平均、滑走時間は30秒以上の停止を除いた値です。半径40
        m以内に5分以上留まった間は、GPSの揺れとみなして1点にまとめています。うまくまとまらないときは、標高グラフの「停止時間を指定」で範囲を選べます。
      </p>
      <p>
        地形:<a href="https://maps.gsi.go.jp/development/ichiran.html">国土地理院 標高タイル</a
        >を加工して作成。コース・リフト・道路・スキー場名:<a
          href="https://www.openstreetmap.org/copyright"
          >© OpenStreetMap contributors</a
        >。白いコースは軌跡のまわりと登録されたコースを示した目安で、公式のゲレンデマップではありません。支柱と木は装飾です。
      </p>
      <p>
        GPXの中身は外部へ送りません。地形を作るときに標高タイルを読み込むため、おおよその場所が国土地理院に伝わります。
      </p>
      <AnalyticsNotice v-if="!saved" />
      <p><a :href="licenses">使用しているライブラリと書体のライセンス</a></p>
      <p><RepositoryLink /></p>
    </footer>
  </main>
</template>

<style scoped>
  header {
    padding-top: 12px;
  }
  header > p:not(.alert) {
    color: var(--on-surface-muted);
  }
  .bar {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 8px 16px;
    margin-bottom: 12px;
  }
  header .alert {
    margin-top: 10px;
  }
  h1 {
    line-height: 1.2;
  }
  h1 input {
    width: 100%;
    padding: 2px 0;
    border: 0;
    border-bottom: 2px solid transparent;
    background: none;
    color: var(--on-surface);
    font-weight: 700;
    font-size: clamp(30px, 6.4vw, 54px);
    line-height: 1.2;
  }
  h1 input:hover {
    border-color: var(--on-surface-muted);
  }
  h1 input:focus {
    border-color: var(--interactive-outline);
    outline: 0;
  }
  h1 input::placeholder {
    color: inherit;
    opacity: 1;
  }
  .buttons {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 6px;
    margin-top: 8px;
  }
  .button {
    display: inline-flex;
    align-items: center;
  }
  .busy {
    color: var(--primary);
  }
  .map {
    width: min(100% - 2 * max(16px, 4vw), 1240px - 2 * max(16px, 4vw));
    margin: 14px auto 0;
  }
  .map:is(.filled, .expanded) {
    width: 100%;
    margin: 0;
  }
  .picker {
    padding-bottom: 26px;
  }
  @media (max-width: 600px) {
    .map {
      width: 100%;
    }
  }
  .sheet .wrap {
    display: grid;
    gap: 40px;
    padding-block: clamp(34px, 5vw, 60px);
  }
  .data {
    border-block: 1px solid var(--outline);
    background: var(--surface);
  }
  .data .wrap {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(min(100%, 340px), 1fr));
    gap: 34px 48px;
    padding-block: clamp(34px, 5vw, 56px);
  }
  footer {
    padding-block: 30px;
    font-size: 14px;
    color: var(--on-surface-muted);
  }
  footer p {
    max-width: 60em;
  }
  footer > * + * {
    margin-top: 10px;
  }
</style>

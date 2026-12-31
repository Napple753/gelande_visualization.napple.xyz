import { defineStore } from 'pinia';
import { ref } from 'vue';
import { track } from '@/lib/analytics.ts';
import { isInstallAnswered, setInstallAnswered } from '@/lib/storage.ts';
import { isSavedPage } from '@/saved/template.ts';

/** 地図が出てから案内を出すまでの、画面を見ている時間(秒) */
export const WAIT = 60;

/** Chrome などが出す、アプリとして追加できるという知らせ。TypeScript の定義には無い。 */
interface InstallEvent extends Event {
  prompt(): Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

const isInstalled = () =>
  matchMedia('(display-mode: standalone)').matches ||
  (navigator as { standalone?: boolean }).standalone === true;

// iPad の Safari は、Mac と名乗る。
const isIos = () =>
  /iPhone|iPad|iPod/.test(navigator.userAgent) ||
  (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);

/** アプリとして追加する案内。地図をしばらく見た人にだけ、答えるまで出す。 */
export const useInstall = defineStore('install', () => {
  /** button は押すと追加でき、manual は手順だけを見せる。 */
  const hint = ref<'' | 'button' | 'manual'>('');
  let event: InstallEvent | null = null;
  let seconds = 0;
  let timer = 0;

  function show() {
    if (seconds < WAIT || isInstallAnswered()) return;
    if (event) hint.value = 'button';
    else if (isIos()) hint.value = 'manual';
  }

  function start() {
    if (isInstalled()) return;
    addEventListener('beforeinstallprompt', (e) => {
      e.preventDefault(); // ブラウザーがすぐに出す案内を止める
      event = e as InstallEvent;
      show();
    });
    addEventListener('appinstalled', () => {
      answer();
      track('app_install');
    });
  }

  /** 地図が画面に出た。 */
  function mapShown() {
    if (timer || isSavedPage() || isInstalled() || isInstallAnswered()) return;
    let last = performance.now();
    timer = window.setInterval(() => {
      // 描画が重いと呼ばれる回数が減るので、過ぎた時間で数える。長く止まっていた間は、見ていないとみなす。
      const now = performance.now();
      if (document.visibilityState === 'visible') seconds += Math.min((now - last) / 1000, 5);
      last = now;
      if (seconds < WAIT) return;
      clearInterval(timer);
      show();
    }, 1000);
  }

  /** 追加したか、断った。二度と出さない。 */
  function answer() {
    hint.value = '';
    setInstallAnswered();
  }

  async function install() {
    const e = event;
    event = null; // 1 つの知らせで、確認の画面は 1 回しか出せない
    answer();
    await e?.prompt();
  }

  return { hint, start, mapShown, answer, install };
});

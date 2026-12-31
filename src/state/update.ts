import { defineStore } from 'pinia';
import { onBeforeUnmount, onMounted, ref, watch } from 'vue';

const HOUR = 60 * 60 * 1000;

/**
 * アプリの新しい版を見つけて切り替える。Service Worker の中身は vite.config.ts で決める。
 * 新しい版は、切り替えるまで待機させる。古い画面が、消えた古いファイルを読もうとして壊れるのを防ぐ。
 */
export const useUpdate = defineStore('update', () => {
  /** 新しい版の用意ができた */
  const ready = ref(false);
  let waiting: ServiceWorker | null = null;
  let accepted = false;

  async function start() {
    if (!('serviceWorker' in navigator)) return;
    const sw = navigator.serviceWorker;
    let controlled = !!sw.controller;
    sw.addEventListener('controllerchange', () => {
      if (accepted) location.reload();
      // 初めて開いたときに、最初の Service Worker が付いただけ。
      else if (!controlled) controlled = true;
      else {
        // ほかのタブが新しい版に切り替えた。このタブは、読み直すまで古い画面のまま。
        waiting = null;
        ready.value = true;
      }
    });

    try {
      const registration = await sw.register('/sw.js', { updateViaCache: 'none' });
      const found = (worker: ServiceWorker | null) => {
        // 動いているものが無ければ初めての登録で、更新ではない。
        if (!worker || !registration.active) return;
        const check = () => {
          if (worker.state !== 'installed') return;
          waiting = worker;
          ready.value = true;
        };
        check();
        worker.addEventListener('statechange', check);
      };
      found(registration.waiting);
      found(registration.installing);
      registration.addEventListener('updatefound', () => found(registration.installing));

      // 開いたままでも気づけるように、1 時間ごとと、画面に戻ったときに確かめる。
      let last = Date.now();
      const look = () => {
        if (document.visibilityState !== 'visible' || Date.now() - last < HOUR) return;
        last = Date.now();
        registration.update().catch(() => {}); // 通信できなければ、次の機会に確かめる
      };
      setInterval(look, HOUR / 4);
      document.addEventListener('visibilitychange', look);
    } catch (e) {
      console.warn(e); // 登録できなくても、通信があれば普通に使える
    }
  }

  /** 新しい版に切り替えて、ページを読み直す。 */
  function apply() {
    accepted = true;
    if (waiting?.state === 'installed') waiting.postMessage({ type: 'SKIP_WAITING' });
    else location.reload();
  }

  return { ready, start, apply };
});

/** 何も開いていなければ、新しい版に自動で切り替える。 */
export function useAutoUpdate(idle: () => boolean) {
  const update = useUpdate();
  let timer = 0;
  // ファイルを選ぶ画面から戻った直後は、選んだファイルがまだ届いていない。少し待ってから確かめる。
  const settle = () => {
    clearTimeout(timer);
    timer = window.setTimeout(() => {
      if (update.ready && idle() && document.hasFocus()) update.apply();
    }, 1000);
  };
  watch([() => update.ready, idle], settle, { immediate: true });
  onMounted(() => addEventListener('focus', settle));
  onBeforeUnmount(() => {
    removeEventListener('focus', settle);
    clearTimeout(timer);
  });
}

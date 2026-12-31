import { onBeforeUnmount, onMounted, ref, type Ref } from 'vue';

/**
 * 要素だけを全画面にする。iPhone の Safari は動画以外の全画面に対応していないので、
 * そのときは、ページの表示範囲いっぱいに広げる(filled)。
 */
export function useFullscreen(target: Ref<HTMLElement | null>) {
  const native = ref(false);
  const filled = ref(false);

  function fill(on: boolean) {
    filled.value = on;
    // 後ろのページが動かないようにする。
    document.documentElement.style.overflow = on ? 'hidden' : '';
  }

  async function toggle() {
    if (filled.value) return fill(false);
    if (native.value) return document.exitFullscreen();
    try {
      await target.value!.requestFullscreen();
    } catch {
      fill(true);
    }
  }

  const onChange = () => (native.value = document.fullscreenElement === target.value);
  const onKey = (e: KeyboardEvent) => {
    if (e.key === 'Escape' && filled.value) fill(false);
  };
  onMounted(() => {
    document.addEventListener('fullscreenchange', onChange);
    addEventListener('keydown', onKey);
  });
  onBeforeUnmount(() => {
    document.removeEventListener('fullscreenchange', onChange);
    removeEventListener('keydown', onKey);
    if (filled.value) fill(false);
  });
  return { native, filled, toggle };
}

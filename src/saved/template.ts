let captured: string | null = null;

/** 保存したページの中では、開いた直後の自分自身をひな形にする。通信なしで保存し直すため。 */
export function captureTemplate() {
  captured = `<!doctype html>\n${document.documentElement.outerHTML}`;
}

/** 保存したページの中で動いているか */
export const isSavedPage = () => captured !== null;

export async function loadTemplate(): Promise<string> {
  if (captured !== null) return captured;
  const res = await fetch(`${import.meta.env.BASE_URL}saved.html`);
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.text();
}

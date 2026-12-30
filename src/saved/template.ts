/** 保存したページの中で動いているか。データを入れる要素は、保存用のページにだけある。 */
export const isSavedPage = () => document.getElementById('saved') !== null;

/** 保存用のページのひな形 */
export async function loadTemplate(): Promise<string> {
  const res = await fetch(`${import.meta.env.BASE_URL}saved.html`);
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.text();
}

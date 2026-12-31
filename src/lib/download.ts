export const download = (fileName: string, type: string, text: string) =>
  downloadBlob(fileName, new Blob([text], { type }));

export function downloadBlob(fileName: string, blob: Blob) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.append(a);
  a.click();
  a.remove();
  // すぐに破棄すると、iOS で保存が始まる前に消えることがある。
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}

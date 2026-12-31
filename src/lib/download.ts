export function download(fileName: string, type: string, text: string) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.append(a);
  a.click();
  a.remove();
  // すぐに破棄すると、iOS で保存が始まる前に消えることがある。
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}

import { expect, test } from 'vitest';
import { DEFAULTS } from '@/state/display.ts';
import { embed, packTerrain, type SavedData, unpackTerrain } from './format.ts';

const data = (name: string): SavedData => ({
  version: 1,
  key: 'all',
  tripName: name,
  days: {},
  points: [],
  terrains: {},
  courses: null,
  display: DEFAULTS,
});
const template =
  '<head><script type="application/json" id="saved">null</script></head><script>app()</script>';
const read = (html: string) => {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  return JSON.parse(doc.getElementById('saved')!.textContent!) as SavedData;
};

test('タグや置換の記号を含む名前でも、そのまま差し込んで読み戻せる', () => {
  const name = `</script><b>$& $' "雪"`;
  const html = embed(template, data(name));
  expect(read(html).tripName).toBe(name);
  expect(html).toContain('<script>app()</script>');
});

test('保存したページから、もう一度保存できる', () => {
  expect(read(embed(embed(template, data('1')), data('2'))).tripName).toBe('2');
});

test('地形を 0.1 m の精度で詰めて戻せる', () => {
  const rest = { x0: 0, x1: 1, y0: 0, y1: 1, nx: 2, ny: 2, lowest: -3.2, span: 1 };
  const h = Float32Array.of(-3.2, 0, 1234.56, 3776);
  const out = unpackTerrain(packTerrain({ ...rest, h }));
  expect(out).toMatchObject(rest);
  out.h.forEach((v, i) => expect(Math.abs(v - h[i])).toBeLessThan(0.06));
});

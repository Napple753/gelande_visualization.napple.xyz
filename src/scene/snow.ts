import type { Log } from '@/core/index.ts';
import type { CourseOverlay } from '@/courses/overlay.ts';
import { sampleGrid, type Terrain } from '@/terrain/terrain.ts';

/** 絵の長い方の辺の画素数 */
const PIXELS = 1400;

export interface SnowArt {
  /** 雪面に貼る絵 */
  canvas: HTMLCanvasElement;
  /** 木を置く場所。装飾で、実際の位置ではない。 */
  trees: [x: number, y: number][];
  /** 光の来る方位(rad。北が 0 で、東回り)に合わせて、絵を塗り直す。 */
  light: (azimuth: number) => void;
}

/** 結果が毎回同じになる乱数 */
function random(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function blur(src: Float32Array, w: number, h: number): Float32Array {
  const pass = (from: Float32Array, dx: number, dy: number) => {
    const out = new Float32Array(from.length);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        let v = 0;
        for (let d = -2; d <= 2; d++) {
          const i = Math.max(0, Math.min(w - 1, x + d * dx));
          const j = Math.max(0, Math.min(h - 1, y + d * dy));
          v += from[j * w + i];
        }
        out[y * w + x] = v / 5;
      }
    }
    return out;
  };
  return pass(pass(src, 1, 0), 0, 1);
}

/** 光の高さの正接。太陽の実際の高さにすると、冬は平らな所まで暗くなるので、方位だけを太陽に合わせる。 */
const LIGHT_RISE = 0.93;
/** 陰影を付けるときの、傾きの強調 */
const RELIEF = 1.7;

/** 各点の傾き(東向き・南向きに下る量)。並びは標高の格子と同じ。 */
function slopes({ nx, ny, h, x0, x1 }: Terrain) {
  const step = (x1 - x0) / (nx - 1);
  const at = (i: number, j: number) =>
    h[Math.max(0, Math.min(ny - 1, j)) * nx + Math.max(0, Math.min(nx - 1, i))];
  const east = new Float32Array(nx * ny);
  const south = new Float32Array(nx * ny);
  for (let j = 0, n = 0; j < ny; j++) {
    for (let i = 0; i < nx; i++, n++) {
      east[n] = ((at(i - 1, j) - at(i + 1, j)) / (2 * step)) * RELIEF;
      south[n] = ((at(i, j - 1) - at(i, j + 1)) / (2 * step)) * RELIEF;
    }
  }
  return { east, south };
}

/** 雪面の色(RGB)。dark と bright はコースの外の影と日なた、snow はコースの影で、コースの日なたは白。 */
export interface SnowColors {
  dark: number[];
  bright: number[];
  snow: number[];
  water: string;
  /** 駐車場。無ければ塗らない。 */
  parking?: string;
}
const VIVID: SnowColors = {
  dark: [66, 94, 170],
  bright: [196, 212, 243],
  snow: [186, 205, 250],
  water: '#58b4cf',
  parking: '#9a9ca6',
};
/** 上に載せるものを見せるための、淡い色 */
export const PALE: SnowColors = {
  dark: [168, 198, 234],
  bright: [212, 229, 249],
  snow: [240, 246, 255],
  water: '#8fcadb',
};

/** 木を避ける、道路の両側を合わせた幅(m) */
const CLEARING = 14;

/** 雪面の絵を描く。軌跡の周りとリフト線下を、コースとして白くする。登録されたコースとリフトも加え、湖と駐車場を塗る。 */
export function paintSnow(
  t: Terrain,
  log: Log,
  courses: CourseOverlay | null,
  maxTrees: number,
  { dark, bright, snow, ...flat }: SnowColors = VIVID
): SnowArt {
  const scale = PIXELS / t.span;
  const w = Math.round((t.x1 - t.x0) * scale);
  const h = Math.round((t.y1 - t.y0) * scale);
  const newCanvas = () => {
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    return c;
  };

  const mask = newCanvas().getContext('2d', { willReadFrequently: true })!;
  mask.fillStyle = '#000';
  mask.fillRect(0, 0, w, h);
  mask.strokeStyle = mask.fillStyle = '#fff';
  mask.lineCap = mask.lineJoin = 'round';
  const trace = (points: { x: number; y: number }[]) => {
    mask.beginPath();
    for (const p of points) mask.lineTo((p.x - t.x0) * scale, (t.y1 - p.y) * scale);
  };
  const line = (points: { x: number; y: number }[], width: number) => {
    trace(points);
    mask.lineWidth = width * scale;
    mask.stroke();
  };
  for (const g of log.groups) {
    for (const p of g.parts) line(log.points.slice(p.a, p.b + 1), 44);
  }
  for (const r of log.rides) line([log.points[r.a], log.points[r.b]], 16);
  for (const points of courses?.lines ?? []) line(points, 40);
  for (const points of courses?.polygons ?? []) {
    trace(points);
    mask.fill();
  }
  for (const { ends } of courses?.lifts ?? []) line(ends, 14);
  const { data } = mask.getImageData(0, 0, w, h);
  const course = new Float32Array(w * h);
  for (let i = 0; i < course.length; i++) course[i] = data[4 * i] / 255;
  const soft = blur(blur(course, w, h), w, h);

  // コースの形。白い斜面の絵を、この濃さで切り抜く。
  const stencil = newCanvas();
  const shape = stencil.getContext('2d')!;
  const alpha = shape.createImageData(w, h);
  for (let i = 0; i < soft.length; i++) alpha.data[4 * i + 3] = soft[i] * 255;
  shape.putImageData(alpha, 0, 0);

  // 光の向きを変えるたびに塗り直すので、陰影は標高の格子の細かさで求め、引き伸ばして重ねる。
  const { nx, ny } = t;
  const { east, south } = slopes(t);
  const newGrid = () => {
    const c = document.createElement('canvas');
    c.width = nx;
    c.height = ny;
    const g = c.getContext('2d')!;
    return { c, g, image: g.createImageData(nx, ny) };
  };
  const forest = newGrid();
  const piste = newGrid();
  const canvas = newCanvas();
  const ctx = canvas.getContext('2d')!;
  const layer = newCanvas().getContext('2d')!;
  /** 格子の点が絵の画素の中央に来るように、引き伸ばして描く。 */
  const spread = (to: CanvasRenderingContext2D, from: HTMLCanvasElement) => {
    const [sx, sy] = [w / (nx - 1), h / (ny - 1)];
    to.drawImage(from, -sx / 2, -sy / 2, nx * sx, ny * sy);
  };

  /** 囲みの中を塗る。重なった所は抜く。 */
  const fillAreas = (to: CanvasRenderingContext2D, areas: { x: number; y: number }[][][] = []) => {
    for (const rings of areas) {
      to.beginPath();
      for (const ring of rings) {
        ring.forEach((p, i) => {
          const [x, y] = [(p.x - t.x0) * scale, (t.y1 - p.y) * scale];
          if (i) to.lineTo(x, y);
          else to.moveTo(x, y);
        });
        to.closePath();
      }
      to.fill('evenodd');
    }
  };

  function light(azimuth: number) {
    const size = Math.hypot(1, LIGHT_RISE);
    const [lx, ly, lz] = [Math.sin(azimuth) / size, -Math.cos(azimuth) / size, LIGHT_RISE / size];
    for (let n = 0; n < east.length; n++) {
      const [gx, gy] = [east[n], south[n]];
      const raw = (gx * lx + gy * ly + lz) / Math.sqrt(gx * gx + gy * gy + 1);
      const v = Math.max(0, Math.min(1, (raw - 0.25) / 0.65));
      const lit = Math.min(1, v * 1.25);
      for (let c = 0; c < 3; c++) {
        forest.image.data[4 * n + c] = dark[c] + (bright[c] - dark[c]) * v;
        piste.image.data[4 * n + c] = snow[c] + (255 - snow[c]) * lit;
      }
      forest.image.data[4 * n + 3] = piste.image.data[4 * n + 3] = 255;
    }
    for (const { g, image } of [forest, piste]) g.putImageData(image, 0, 0);
    layer.globalCompositeOperation = 'copy';
    spread(layer, piste.c);
    layer.globalCompositeOperation = 'destination-in';
    layer.drawImage(stencil, 0, 0);
    spread(ctx, forest.c);
    ctx.drawImage(layer.canvas, 0, 0);
    // 平らな所なので、陰影は付けない。
    ctx.fillStyle = flat.water;
    fillAreas(ctx, courses?.water);
    if (flat.parking) {
      ctx.fillStyle = flat.parking;
      fillAreas(ctx, courses?.parking);
    }
  }

  // 道路は雪面とは別に描く。ここでは、上に木を置かないための印だけを付ける。
  const roads = newCanvas().getContext('2d', { willReadFrequently: true })!;
  roads.lineWidth = Math.max(2, CLEARING * scale);
  roads.beginPath();
  for (const { points } of courses?.roads ?? []) {
    points.forEach((p, i) => {
      const [x, y] = [(p.x - t.x0) * scale, (t.y1 - p.y) * scale];
      if (i) roads.lineTo(x, y);
      else roads.moveTo(x, y);
    });
  }
  roads.stroke();
  fillAreas(roads, courses?.water);
  fillAreas(roads, courses?.parking);
  const paved = roads.getImageData(0, 0, w, h).data;
  for (let i = 0; i < course.length; i++) if (paved[4 * i + 3]) course[i] = 1;

  // 木。コース・道路・湖・駐車場の上には置かず、標高 1900 m を超えると減らす。
  const next = random(7);
  const width = t.x1 - t.x0;
  const height = t.y1 - t.y0;
  const cell = Math.max(13, Math.sqrt((width * height) / maxTrees / 1.3));
  const used = new Set<string>();
  const trees: [number, number][] = [];
  for (let k = 0; k < maxTrees * 4 && trees.length < maxTrees; k++) {
    const x = t.x0 + 8 + next() * (width - 16);
    const y = t.y0 + 8 + next() * (height - 16);
    const i = Math.min(h - 3, Math.max(2, ((t.y1 - y) * scale) | 0)) * w;
    const j = Math.min(w - 3, Math.max(2, ((x - t.x0) * scale) | 0));
    const key = `${(x / cell) | 0},${(y / cell) | 0}`;
    const n = i + j;
    if (course[n] || course[n - 2 * w] || course[n + 2 * w] || course[n - 2] || course[n + 2]) {
      continue;
    }
    if (used.has(key)) continue;
    const z = sampleGrid(t, t.h, x, y);
    if (z > 1900 && next() < (z - 1900) / 500) continue;
    used.add(key);
    trees.push([x, y]);
  }
  return { canvas, trees, light };
}

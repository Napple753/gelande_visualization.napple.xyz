import type { Log } from '@/core/index.ts';
import { RoadLevel } from '@/courses/format.ts';
import type { CourseOverlay, RoadLine } from '@/courses/overlay.ts';
import { sampleGrid, type Terrain } from '@/terrain/terrain.ts';
import { COLOR } from './style.ts';

/** 絵の長い方の辺の画素数 */
const PIXELS = 1400;

export interface SnowArt {
  /** 雪面に貼る絵 */
  canvas: HTMLCanvasElement;
  /** 絵に道路を描くかを変える。 */
  showRoads: (visible: boolean) => void;
  /** 木を置く場所。装飾で、実際の位置ではない。 */
  trees: [x: number, y: number][];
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

/** 斜面の向きによる明るさ(0〜1)。値の並びは標高の格子と同じ。 */
function shade(t: Terrain): Float32Array {
  const { nx, ny, h } = t;
  const step = (t.x1 - t.x0) / (nx - 1);
  const light = [0.72, -0.12, 0.68];
  const norm = Math.hypot(...light);
  const at = (i: number, j: number) =>
    h[Math.max(0, Math.min(ny - 1, j)) * nx + Math.max(0, Math.min(nx - 1, i))];
  const out = new Float32Array(nx * ny);
  for (let j = 0; j < ny; j++) {
    for (let i = 0; i < nx; i++) {
      const gx = (-(at(i + 1, j) - at(i - 1, j)) / (2 * step)) * 1.7;
      const gy = ((at(i, j + 1) - at(i, j - 1)) / (2 * step)) * 1.7;
      const v = (gx * light[0] + gy * light[1] + light[2]) / Math.hypot(gx, gy, 1) / norm;
      out[j * nx + i] = Math.max(0, Math.min(1, (v - 0.25) / 0.65));
    }
  }
  return out;
}

/** 道路の幅。地上の長さ(m)と、広い範囲を描くときに見失わないための下限(画素)。 */
const ROAD_WIDTH = {
  [RoadLevel.major]: { meters: 13, pixels: 3 },
  [RoadLevel.middle]: { meters: 10, pixels: 2 },
  [RoadLevel.minor]: { meters: 6, pixels: 1 },
};

/** これより広い範囲(m)では、細い道を省く。 */
const WIDE = 9000;

/** 縁取りを付けた線で道路を描く。主要な道を上に重ねる。 */
function paintRoads(ctx: CanvasRenderingContext2D, roads: RoadLine[], t: Terrain, scale: number) {
  ctx.lineCap = ctx.lineJoin = 'round';
  for (const level of [RoadLevel.minor, RoadLevel.middle, RoadLevel.major]) {
    // 広い範囲では、細い道が網の目のように混み合うので省く。
    if (level === RoadLevel.minor && t.span > WIDE) continue;
    const path = new Path2D();
    for (const r of roads) {
      if (r.level !== level) continue;
      r.points.forEach((p, i) => {
        const [x, y] = [(p.x - t.x0) * scale, (t.y1 - p.y) * scale];
        if (i) path.lineTo(x, y);
        else path.moveTo(x, y);
      });
    }
    const { meters, pixels } = ROAD_WIDTH[level];
    const width = Math.max(pixels, meters * scale);
    ctx.strokeStyle = COLOR.roadEdge;
    ctx.lineWidth = width + Math.max(1.4, 4 * scale);
    ctx.stroke(path);
    ctx.strokeStyle = level === RoadLevel.major ? COLOR.mainRoad : COLOR.road;
    ctx.lineWidth = width;
    ctx.stroke(path);
  }
}

/** 雪面の絵を描く。軌跡の周りとリフト線下を、コースとして白くする。登録されたコース・リフト・道路も加える。 */
export function paintSnow(
  t: Terrain,
  log: Log,
  courses: CourseOverlay | null,
  maxTrees: number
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

  const canvas = newCanvas();
  const ctx = canvas.getContext('2d')!;
  const image = ctx.createImageData(w, h);
  const light = shade(t);
  const dark = [66, 94, 170];
  const bright = [196, 212, 243];
  const snow = [186, 205, 250];
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      const v = sampleGrid(t, light, t.x0 + x / scale, t.y1 - y / scale);
      const lit = Math.min(1, v * 1.25);
      const noise = (((i * 2654435761) >>> 0) % 5) - 2;
      for (let c = 0; c < 3; c++) {
        const forest = dark[c] + (bright[c] - dark[c]) * v;
        const piste = snow[c] + (255 - snow[c]) * lit;
        image.data[4 * i + c] = forest * (1 - soft[i]) + piste * soft[i] + noise;
      }
      image.data[4 * i + 3] = 255;
    }
  }
  ctx.putImageData(image, 0, 0);

  const roads = newCanvas().getContext('2d', { willReadFrequently: true })!;
  paintRoads(roads, courses?.roads ?? [], t, scale);
  const base = newCanvas();
  base.getContext('2d')!.drawImage(canvas, 0, 0);
  const showRoads = (visible: boolean) => {
    ctx.drawImage(base, 0, 0);
    if (visible) ctx.drawImage(roads.canvas, 0, 0);
  };
  showRoads(true);
  // 道路の上には木を置かない。
  const paved = roads.getImageData(0, 0, w, h).data;
  for (let i = 0; i < course.length; i++) if (paved[4 * i + 3]) course[i] = 1;

  // 木。コースと道路の上には置かず、標高 1900 m を超えると減らす。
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
  return { canvas, showRoads, trees };
}

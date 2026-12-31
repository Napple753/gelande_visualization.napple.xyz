import {
  BufferGeometry,
  DoubleSide,
  Float32BufferAttribute,
  Group,
  Mesh,
  MeshBasicMaterial,
} from 'three';
import type { Place } from '@/courses/overlay.ts';
import type { Terrain } from '@/terrain/terrain.ts';
import { ROAD_EDGE, type RoadLayer } from './roadLines.ts';
import { COLOR } from './style.ts';

/** 曲がり角で帯を広げる上限 */
const MITER = 2;

/** 幅のある帯の、左右の縁の点。長い区間は、地面の起伏に沿うように step ごとに区切る。 */
export function ribbon(line: Place[], width: number, step: number): [Place, Place][] {
  const points: Place[] = [];
  line.forEach((p, i) => {
    const q = line[i + 1];
    const count = q ? Math.max(1, Math.ceil(Math.hypot(q.x - p.x, q.y - p.y) / step)) : 1;
    for (let k = 0; k < count; k++) {
      const f = k / count;
      points.push(q ? { x: p.x + (q.x - p.x) * f, y: p.y + (q.y - p.y) * f } : p);
    }
  });
  const spots = points.filter(
    (p, i) => !i || Math.hypot(p.x - points[i - 1].x, p.y - points[i - 1].y) > 0.01
  );
  /** i から次の点への向きに、直角な向き */
  const normal = (i: number) => {
    const [a, b] = [spots[i], spots[i + 1]];
    const length = Math.hypot(b.x - a.x, b.y - a.y);
    return { x: -(b.y - a.y) / length, y: (b.x - a.x) / length };
  };
  if (spots.length < 2) return [];
  return spots.map((p, i) => {
    const m = normal(Math.max(0, i - 1));
    const n = normal(Math.min(spots.length - 2, i));
    const [x, y] = [m.x + n.x, m.y + n.y];
    const square = x * x + y * y;
    // 角でも帯の幅が変わらない長さにする。折り返すような角では、次の区間の向きを使う。
    const f = square > 0.01 ? Math.min(MITER, 2 / Math.sqrt(square)) / Math.sqrt(square) : 0;
    const [ox, oy] = f ? [x * f, y * f] : [n.x, n.y];
    const half = width / 2;
    return [
      { x: p.x + ox * half, y: p.y + oy * half },
      { x: p.x - ox * half, y: p.y - oy * half },
    ];
  });
}

/** 地形の面の高さ。地面の三角形の分け方(PlaneGeometry)に合わせる。 */
export function groundHeight(t: Terrain, { x, y }: Place): number {
  const a = Math.max(0, Math.min(t.nx - 1.001, ((x - t.x0) / (t.x1 - t.x0)) * (t.nx - 1)));
  const b = Math.max(0, Math.min(t.ny - 1.001, ((t.y1 - y) / (t.y1 - t.y0)) * (t.ny - 1)));
  const [i, j] = [a | 0, b | 0];
  const [f, g] = [a - i, b - j];
  const n = j * t.nx + i;
  const [nw, ne, sw, se] = [t.h[n], t.h[n + 1], t.h[n + t.nx], t.h[n + t.nx + 1]];
  return f + g <= 1
    ? nw + (ne - nw) * f + (sw - nw) * g
    : se + (sw - se) * (1 - f) + (ne - se) * (1 - g);
}

/** 帯を作り直す、拡大率の刻み(倍) */
const LEVEL = 1.5;

/** 画面の 1 px が pixel(m) のときに使う帯の段。寄って幅の下限が効かなくなった先は、同じ段にする。 */
export function roadLevel(layers: Pick<RoadLayer, 'meters' | 'pixels'>[], pixel: number): number {
  const finest = Math.min(...[...layers, ROAD_EDGE].map((l) => l.meters / l.pixels));
  return Math.round(Math.log(Math.max(finest, pixel)) / Math.log(LEVEL));
}

/** 地面に沿わせた帯で描く道路。拡大しても縁がぼやけない。 */
export class RoadMesh {
  readonly group = new Group();
  private readonly levels = new Map<number, Group>();
  private readonly layers: RoadLayer[];
  private readonly terrain: Terrain;
  private readonly exaggeration: number;

  constructor(layers: RoadLayer[], terrain: Terrain, exaggeration: number) {
    this.layers = layers;
    this.terrain = terrain;
    this.exaggeration = exaggeration;
  }

  /** 画面の 1 px に当たる長さ(m)に合わせて、帯の幅を選ぶ。一度作った帯は使い回す。 */
  update(pixel: number) {
    if (!this.layers.length || !this.group.visible) return;
    const level = roadLevel(this.layers, pixel);
    if (!this.levels.has(level)) {
      const made = this.build(LEVEL ** level);
      this.levels.set(level, made);
      this.group.add(made);
    }
    for (const [key, g] of this.levels) g.visible = key === level;
  }

  private build(pixel: number): Group {
    const group = new Group();
    const { layers, terrain: t } = this;
    const step = (t.x1 - t.x0) / (t.nx - 1) / 2;
    const add = (lines: Place[][], width: number, color: string) => {
      const position: number[] = [];
      const index: number[] = [];
      for (const line of lines) {
        ribbon(line, width, step).forEach((sides, i) => {
          const n = position.length / 3;
          for (const p of sides) {
            position.push(p.x, (groundHeight(t, p) - t.lowest) * this.exaggeration + 1, -p.y);
          }
          if (i) index.push(n - 2, n - 1, n, n - 1, n + 1, n);
        });
      }
      const geometry = new BufferGeometry();
      geometry.setAttribute('position', new Float32BufferAttribute(position, 3));
      geometry.setIndex(index);
      const material = new MeshBasicMaterial({
        color,
        side: DoubleSide,
        // 地面に埋もれないように手前に寄せる。帯同士は、奥行きではなく描く順で重ねる。
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -4,
        polygonOffsetUnits: -8,
      });
      const mesh = new Mesh(geometry, material);
      // 木や軌跡の後に描き、それらに隠れる部分を除く。
      mesh.renderOrder = 1 + group.children.length / 100;
      group.add(mesh);
    };
    const width = ({ meters, pixels }: { meters: number; pixels: number }) =>
      Math.max(meters, pixels * pixel);
    for (const l of layers) add(l.lines, width(l) + width(ROAD_EDGE), COLOR.roadEdge);
    for (const l of layers) add(l.lines, width(l), l.color);
    return group;
  }
}

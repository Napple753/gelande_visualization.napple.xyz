import { Kind, type Log, type Span, walkSpans } from '@/core/index.ts';
import type { RiddenLift } from '@/courses/lifts.ts';
import type { Place } from '@/courses/overlay.ts';
import type { Terrain } from '@/terrain/terrain.ts';
import type { Frame } from './SnowScene.ts';
import { ROAD_EDGE, type RoadLayer } from './roadLines.ts';
import { BAR, COLOR, FAST, STAY_ALPHA, type Widths } from './style.ts';

export interface PlanSource {
  terrain: Terrain;
  log: Log;
  /** 雪面の絵。北が上で、terrain の範囲と一致する。 */
  art: HTMLCanvasElement;
  roads: RoadLayer[];
  ridden: RiddenLift[];
  others: [Place, Place][];
}

export interface PlanView {
  zoom: number;
  /** 図をずらした量(m) */
  panX: number;
  panY: number;
}

export type PlanFrame = Pick<Frame, 'head' | 'full' | 'group'> & {
  view: PlanView;
  widths: Widths;
  /** 道路を出す */
  roads: boolean;
  /** 休憩の印を出す */
  stays: boolean;
};

type GroupSpan = Span & { group: number };

/** 真上から見た 2 次元の図。北が上で、線の太さは拡大しても変わらない。 */
export class PlanMap {
  private readonly ctx: CanvasRenderingContext2D;
  private readonly source: PlanSource;
  private readonly bar: number;
  /** 道路の線(m)。source.roads と同じ順。 */
  private readonly roads: Path2D[];
  private readonly walks: GroupSpan[];
  private readonly runs: GroupSpan[];
  private readonly middle: Place;
  private readonly focus: { center: Place; zoom: number }[];
  private center: Place;
  private width = 0;
  private height = 0;
  /** 1 m あたりの画素数(CSS px) */
  private scale = 1;

  /** bar は、図の下を空けておく高さ(px) */
  constructor(canvas: HTMLCanvasElement, source: PlanSource, bar = BAR) {
    this.ctx = canvas.getContext('2d')!;
    this.source = source;
    this.bar = bar;
    const { log, terrain: t } = source;
    this.roads = source.roads.map(({ lines }) => {
      const path = new Path2D();
      for (const line of lines) {
        line.forEach(({ x, y }, i) => (i ? path.lineTo(x, y) : path.moveTo(x, y)));
      }
      return path;
    });
    this.walks = walkSpans(log);
    this.runs = [
      ...log.groups.flatMap((g, i) => g.parts.map(({ a, b }) => ({ a, b, group: i + 1 }))),
      ...log.extra.map(({ a, b }) => ({ a, b, group: 0 })),
    ];
    this.middle = { x: (t.x0 + t.x1) / 2, y: (t.y0 + t.y1) / 2 };
    this.focus = log.kind === 'trip' ? log.groups.map((g) => this.focusOn(g.start, g.end)) : [];
    this.center = this.middle;
  }

  private focusOn(start: number, end: number) {
    let x0 = Infinity;
    let x1 = -Infinity;
    let y0 = Infinity;
    let y1 = -Infinity;
    for (const p of this.source.log.points.slice(start, end + 1)) {
      x0 = Math.min(x0, p.x);
      x1 = Math.max(x1, p.x);
      y0 = Math.min(y0, p.y);
      y1 = Math.max(y1, p.y);
    }
    const size = Math.max(1200, Math.max(x1 - x0, y1 - y0) * 1.3);
    return {
      center: { x: (x0 + x1) / 2, y: (y0 + y1) / 2 },
      zoom: Math.max(1, this.source.terrain.span / size),
    };
  }

  resize(width: number, height: number, ratio = Math.min(2, devicePixelRatio || 1)) {
    this.width = width;
    this.height = height;
    this.ctx.canvas.width = Math.round(width * ratio);
    this.ctx.canvas.height = Math.round(height * ratio);
  }

  get canvas() {
    return this.ctx.canvas;
  }

  /** 画面上の長さ(px)を、地上の長さ(m)に直す。 */
  toMeters(pixels: number) {
    return pixels / this.scale;
  }

  private toScreen({ x, y }: Place): [number, number] {
    return [
      this.width / 2 + (x - this.center.x) * this.scale,
      (this.height - this.bar) / 2 - (y - this.center.y) * this.scale,
    ];
  }

  /** 画面上の位置(px)。画面の外にもなる。 */
  project(place: Place): { x: number; y: number } {
    const [x, y] = this.toScreen(place);
    return { x, y };
  }

  /** 全体(日を絞ったときは、その日の範囲)を見せる。再生中も追わず、動かすのは見る人の操作だけにする。 */
  private moveCamera({ group, view }: PlanFrame) {
    const { terrain: t } = this.source;
    const { center, zoom } = this.focus[group - 1] ?? { center: this.middle, zoom: 1 };
    this.center = { x: center.x + view.panX, y: center.y + view.panY };
    const fit = Math.min(this.width / (t.x1 - t.x0), (this.height - this.bar) / (t.y1 - t.y0));
    this.scale = fit * view.zoom * zoom;
  }

  /** 道路を、縁取りを付けた線で描く。 */
  private drawRoads() {
    const { ctx, scale } = this;
    const [x, y] = this.toScreen({ x: 0, y: 0 });
    ctx.save();
    // 線を m の座標のまま描く。太さも m に直して渡す。
    ctx.transform(scale, 0, 0, -scale, x, y);
    const width = ({ meters, pixels }: { meters: number; pixels: number }) =>
      Math.max(meters, pixels / scale);
    const { roads } = this.source;
    roads.forEach((l, i) =>
      this.stroke(this.roads[i], width(l) + width(ROAD_EDGE), COLOR.roadEdge)
    );
    roads.forEach((l, i) => this.stroke(this.roads[i], width(l), l.color));
    ctx.restore();
  }

  private stroke(path: Path2D, width: number, color: string) {
    this.ctx.lineWidth = width;
    this.ctx.strokeStyle = color;
    this.ctx.stroke(path);
  }

  render(frame: PlanFrame) {
    if (!this.width || !this.height) return;
    this.moveCamera(frame);
    const { ctx } = this;
    const { log, terrain: t, art, ridden, others } = this.source;
    const { points } = log;
    const ratio = ctx.canvas.width / this.width;
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    ctx.clearRect(0, 0, this.width, this.height);
    ctx.lineCap = ctx.lineJoin = 'round';

    const [left, top] = this.toScreen({ x: t.x0, y: t.y1 });
    ctx.drawImage(art, left, top, (t.x1 - t.x0) * this.scale, (t.y1 - t.y0) * this.scale);

    if (frame.roads) this.drawRoads();

    const { head, full, group, widths } = frame;
    const last = full ? points.length - 1 : head.index;
    const shown = (s: GroupSpan) => !group || s.group === group;
    /** a から b までの線を、再生した所まで足す。 */
    const trace = (path: Path2D, a: number, b: number) => {
      const end = Math.min(b, last);
      if (end <= a) return;
      path.moveTo(...this.toScreen(points[a]));
      for (let i = a + 1; i <= end; i++) path.lineTo(...this.toScreen(points[i]));
    };
    const segment = (path: Path2D, [a, b]: [Place, Place]) => {
      path.moveTo(...this.toScreen(a));
      path.lineTo(...this.toScreen(b));
    };

    const otherLifts = new Path2D();
    for (const ends of others) segment(otherLifts, ends);
    this.stroke(otherLifts, 1.5, COLOR.otherTower);
    const lifts = new Path2D();
    for (const { ends } of ridden) segment(lifts, ends);
    this.stroke(lifts, 1.5, COLOR.tower);

    const walk = new Path2D();
    for (const s of this.walks) if (shown(s)) trace(walk, s.a, s.b);
    this.stroke(walk, 2 * widths.run, COLOR.walk);
    const rides = new Path2D();
    for (const r of log.rides) if (shown(r)) trace(rides, r.a, r.b);
    this.stroke(rides, 2.5 * widths.lift, COLOR.lift);

    const slow = new Path2D();
    const fast = new Path2D();
    for (const s of this.runs) {
      if (!shown(s)) continue;
      for (let i = s.a; i < s.b;) {
        // 同じ色が続く範囲をまとめて描く。
        const isFast = points[i].v >= FAST;
        let j = i + 1;
        while (j < s.b && points[j].v >= FAST === isFast) j++;
        trace(isFast ? fast : slow, i, j);
        i = j;
      }
    }
    this.stroke(slow, 4 * widths.run, COLOR.run);
    this.stroke(fast, 4 * widths.run, COLOR.fast);

    ctx.fillStyle = COLOR.otherTower;
    for (const { ends } of ridden) {
      const [a, b] = ends.map((end) => this.toScreen(end));
      // 乗り場と降り場の四角を、リフトの線の向きに揃える。
      const angle = Math.atan2(b[1] - a[1], b[0] - a[0]);
      for (const [x, y] of [a, b]) {
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(angle);
        ctx.fillRect(-2, -2, 4, 4);
        ctx.restore();
      }
    }
    if (frame.stays && !group) {
      ctx.fillStyle = COLOR.walk;
      ctx.globalAlpha = STAY_ALPHA;
      for (const { index } of log.stays) {
        if (index > last || points[index].k === Kind.dayBreak) continue;
        ctx.beginPath();
        ctx.arc(...this.toScreen(points[index]), 5 * Math.max(1, widths.run), 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
    }
  }
}

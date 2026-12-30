import { Kind, type Log, type Span, walkSpans } from '@/core/index.ts';
import type { RiddenLift } from '@/courses/lifts.ts';
import type { Place } from '@/courses/overlay.ts';
import type { Terrain } from '@/terrain/terrain.ts';
import type { Frame } from './SnowScene.ts';
import { BAR, COLOR, FAST } from './style.ts';

export interface PlanSource {
  terrain: Terrain;
  log: Log;
  /** 雪面の絵。北が上で、terrain の範囲と一致する。 */
  art: HTMLCanvasElement;
  ridden: RiddenLift[];
  others: [Place, Place][];
}

type GroupSpan = Span & { group: number };

/** 真上から見た 2 次元の図。北が上で、線の太さは拡大しても変わらない。 */
export class PlanMap {
  private readonly ctx: CanvasRenderingContext2D;
  private readonly source: PlanSource;
  private readonly walks: GroupSpan[];
  private readonly runs: GroupSpan[];
  private readonly middle: Place;
  private readonly focus: { center: Place; zoom: number }[];
  private center: Place;
  private centerZoom = 1;
  private width = 0;
  private height = 0;
  /** 1 m あたりの画素数(CSS px) */
  private scale = 1;

  constructor(canvas: HTMLCanvasElement, source: PlanSource) {
    this.ctx = canvas.getContext('2d')!;
    this.source = source;
    const { log, terrain: t } = source;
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

  resize(width: number, height: number) {
    const ratio = Math.min(2, devicePixelRatio || 1);
    this.width = width;
    this.height = height;
    this.ctx.canvas.width = Math.round(width * ratio);
    this.ctx.canvas.height = Math.round(height * ratio);
  }

  /** 画面上の長さ(px)を、地上の長さ(m)に直す。 */
  toMeters(pixels: number) {
    return pixels / this.scale;
  }

  private toScreen({ x, y }: Place): [number, number] {
    return [
      this.width / 2 + (x - this.center.x) * this.scale,
      (this.height - BAR) / 2 - (y - this.center.y) * this.scale,
    ];
  }

  project(place: Place): { x: number; y: number } | null {
    const [x, y] = this.toScreen(place);
    return x < 0 || y < 0 || x > this.width || y > this.height ? null : { x, y };
  }

  private moveCamera({ head, full, group, follow, smooth, view }: Frame) {
    const { terrain: t } = this.source;
    const goal = follow
      ? { center: head, zoom: Math.max(1.6, t.span / 1600) }
      : (this.focus[group - 1] ?? { center: this.middle, zoom: 1 });
    // 途中で一時停止したときは、今の場所に留める。
    if (follow || full || !smooth) {
      const f = follow && smooth ? 0.05 : 1;
      this.center = {
        x: this.center.x + (goal.center.x + view.panX - this.center.x) * f,
        y: this.center.y + (goal.center.y + view.panY - this.center.y) * f,
      };
      this.centerZoom += (goal.zoom - this.centerZoom) * f;
    }
    const fit = Math.min(this.width / (t.x1 - t.x0), (this.height - BAR) / (t.y1 - t.y0));
    this.scale = fit * view.zoom * this.centerZoom;
  }

  /** 図をずらす(m)。一時停止中は基準の場所が動かないので、直接ずらす。 */
  pan(dx: number, dy: number) {
    this.center = { x: this.center.x + dx, y: this.center.y + dy };
  }

  private stroke(path: Path2D, width: number, color: string) {
    this.ctx.lineWidth = width;
    this.ctx.strokeStyle = color;
    this.ctx.stroke(path);
  }

  render(frame: Frame) {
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

    const { head, full, group } = frame;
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
    this.stroke(walk, 2, COLOR.walk);
    const rides = new Path2D();
    for (const r of log.rides) if (shown(r)) trace(rides, r.a, r.b);
    this.stroke(rides, 2.5, COLOR.lift);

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
    this.stroke(slow, 4, COLOR.run);
    this.stroke(fast, 4, COLOR.fast);

    ctx.fillStyle = COLOR.station;
    for (const { ends } of ridden) {
      for (const end of ends) {
        const [x, y] = this.toScreen(end);
        ctx.fillRect(x - 4, y - 4, 8, 8);
      }
    }
    if (!group) {
      ctx.fillStyle = COLOR.walk;
      for (const { index } of log.stays) {
        if (index > last || points[index].k === Kind.dayBreak) continue;
        ctx.beginPath();
        ctx.arc(...this.toScreen(points[index]), 5, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    this.drawScale();
  }

  /** 縮尺と、北の向き */
  private drawScale() {
    const { ctx } = this;
    const max = this.toMeters(110);
    const unit = 10 ** Math.floor(Math.log10(max));
    const length = ([5, 2].find((n) => n * unit <= max) ?? 1) * unit;
    const width = length * this.scale;
    // 再生の操作に重ならない高さに置く。
    const y = this.height - BAR - 34;
    const text = `${length >= 1000 ? `${length / 1000} km` : `${length} m`}  北が上`;
    ctx.font = '700 13px "Zen Kaku Gothic New", sans-serif';
    ctx.fillStyle = 'rgb(10 26 92 / 80%)';
    ctx.fillRect(16, y - 24, Math.max(width, ctx.measureText(text).width) + 20, 34);
    ctx.fillStyle = ctx.strokeStyle = '#fff';
    ctx.lineWidth = 2;
    ctx.fillText(text, 26, y - 8);
    ctx.beginPath();
    ctx.moveTo(26, y);
    ctx.lineTo(26 + width, y);
    ctx.stroke();
  }
}

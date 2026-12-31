// 動画の 1 コマごとの絵。地図・名前・値・出典を 1 枚の canvas に重ねる。
import { dateKey, type Head, headAt, Kind, type Log, timeAt, type Timeline } from '@/core/index.ts';
import type { CourseOverlay } from '@/courses/overlay.ts';
import { clock, fullDate, integer, shortDate } from '@/lib/format.ts';
import { buildTags, placeTags, type Tag } from '@/scene/labels.ts';
import { PlanMap } from '@/scene/PlanMap.ts';
import { createRenderer, type Shot, SnowScene } from '@/scene/SnowScene.ts';
import { slopeAt } from '@/scene/slope.ts';
import { mapColor as color, paintTag, SANS, tagFont } from '@/scene/tagArt.ts';
import { lineWidths } from '@/scene/style.ts';
import { nightShade } from '@/scene/night.ts';
import type { DisplaySettings } from '@/state/display.ts';
import type { Terrain } from '@/terrain/terrain.ts';
import { between, followPath, overview, type Sample, travelShot } from './cameraPath.ts';
import { endingOf, sizeOf, type VideoOptions } from './options.ts';
import { schedule } from './schedule.ts';

export const FPS = 30;
/** 短い方の辺を、この長さ(px)の画面とみなして描く。大きさを変えても、文字や線の見え方が変わらない。 */
export const SHORT = 480;
/** 速度などの値を変える間隔(コマ)。毎コマ変えると読めない。 */
const VALUE_STEP = 6;
/** 画面の幅がこれより広い範囲(m)を映すときは、名前が積み重なるので、リフトと道路の名前を出さない。 */
const NAMES_WITHIN = 9000;
export const CREDIT = '地形: 国土地理院 標高タイルを加工 / コース等: © OpenStreetMap contributors';
export const DIGITS = "'Barlow Condensed', 'Zen Kaku Gothic New', sans-serif";

export interface FilmSource {
  log: Log;
  timeline: Timeline;
  terrain: Terrain;
  courses: CourseOverlay | null;
  /** 画面で付けている名前 */
  name: string;
  nameOf: (date: string) => string;
  display: DisplaySettings;
}

export interface Film {
  canvas: HTMLCanvasElement;
  /** コマの数 */
  length: number;
  draw: (frame: number) => void;
  dispose: () => void;
}

const sampleAt = (t: Terrain, { x, y, z }: Omit<Head, 'index'>): Sample => ({
  x,
  y,
  z,
  ...slopeAt(t, { x, y }),
});

export async function createFilm(source: FilmSource, options: VideoOptions): Promise<Film> {
  const { log, timeline, terrain, display } = source;
  const size = sizeOf(options);
  const ratio = Math.min(size.width, size.height) / SHORT;
  const [width, height] = [size.width / ratio, size.height / ratio];
  const canvas = document.createElement('canvas');
  canvas.width = size.width;
  canvas.height = size.height;
  const ctx = canvas.getContext('2d', { alpha: false })!;

  // 縮めて描く小さな文字の字間が、画素に揃えられて乱れないようにする。
  ctx.textRendering = 'geometricPrecision';

  const sky = ctx.createLinearGradient(0, 0, 0, height);
  sky.addColorStop(0, color('map-sky'));
  sky.addColorStop(1, color('map-ground'));

  const [start, end] = [log.points[0].t, log.points[log.points.length - 1].t];
  const days =
    dateKey(start) === dateKey(end) ? fullDate(start) : `${fullDate(start)}–${fullDate(end)}`;
  const heading = source.name || 'YUKIATO';

  const renderer = createRenderer(document.createElement('canvas'), ratio);
  let scene: SnowScene;
  try {
    scene = new SnowScene(renderer, terrain, log, source.courses, true);
  } catch (e) {
    renderer.dispose();
    throw e;
  }
  scene.setWidths(lineWidths(display));
  scene.showRoads(display.roads);
  scene.resize(width, height);
  const plan = new PlanMap(document.createElement('canvas'), scene.plan, 0);
  plan.resize(width, height, ratio);
  const tags = buildTags(scene, log, source.nameOf, display);

  // 日本語の書体は文字の範囲ごとに分かれているので、使う文字の分を先に読み込む。読めなければ端末の書体で描く。
  const texts = [heading, days, CREDIT, '時刻速度標高', ...tags.map((t) => t.text)].join('');
  await Promise.allSettled(
    [`700 14px ${SANS}`, `400 14px ${SANS}`, `700 14px ${DIGITS}`].map((font) =>
      document.fonts.load(font, `${texts}0123456789:/.,kmh`)
    )
  );

  const length = Math.round(options.seconds * FPS);
  const ending = Math.round(endingOf(options.seconds) * FPS);
  /** 再生するコマの数。残りは、終わりに全体を見せる。 */
  const playing = length - ending;
  const moments = schedule(log, timeline, playing, FPS);
  const heads = moments.map((m) => headAt(log, timeline, m.position));
  const times = moments.map((m) => timeAt(log, timeline, m.position));
  // コマの間に通り過ぎた場所も全体に入れる。
  const whole = overview(log.points.map((p) => sampleAt(terrain, p)));
  const shots = options.flat ? [] : cameraShots();
  const planZoom = fitPlan();

  /** 日ごとに現在位置を追い、日の間は次の日の場所へ移る。 */
  function cameraShots(): Shot[] {
    const paths = Array.from({ length: moments[playing - 1].day + 1 }, (_, day) =>
      followPath(
        heads
          .filter((_, i) => moments[i].day === day && moments[i].travel === null)
          .map((h) => sampleAt(terrain, h)),
        FPS
      )
    );
    const used = paths.map(() => 0);
    return moments.map(({ day, travel }) => {
      if (travel === null) return paths[day][used[day]++];
      const from = travel < 0.5 ? day : day - 1;
      return travelShot(paths[from].at(-1)!, paths[from + 1][0], travel);
    });
  }

  /** 真上の図を、軌跡の全体が入るまで拡大する。 */
  function fitPlan() {
    const xs = [Infinity, -Infinity];
    const ys = [Infinity, -Infinity];
    for (const { x, y } of log.points) {
      [xs[0], xs[1]] = [Math.min(xs[0], x), Math.max(xs[1], x)];
      [ys[0], ys[1]] = [Math.min(ys[0], y), Math.max(ys[1], y)];
    }
    const { x0, x1, y0, y1 } = terrain;
    const base = Math.min(width / (x1 - x0), height / (y1 - y0));
    // 上の名前と下の値に、軌跡が隠れないようにする。
    const fit = Math.min(
      (width - 60) / Math.max(1, xs[1] - xs[0]),
      (height - 170) / Math.max(1, ys[1] - ys[0])
    );
    return {
      zoom: fit / base,
      panX: (xs[0] + xs[1] - x0 - x1) / 2,
      panY: (ys[0] + ys[1] - y0 - y1) / 2,
    };
  }

  const text = (
    value: string,
    x: number,
    y: number,
    font: string,
    fill: string,
    align: CanvasTextAlign = 'left'
  ) => {
    ctx.font = font;
    ctx.fillStyle = fill;
    ctx.textAlign = align;
    ctx.fillText(value, x, y);
  };

  function layTags(toScreen: (v: Tag['position']) => { x: number; y: number } | null) {
    const wide = (options.flat ? plan : scene).toMeters(width) > NAMES_WITHIN;
    const boxes = tags.map((tag) => {
      const { kind } = tag;
      const behind = !options.flat && scene.isBehind(tag.spots);
      const font = tagFont(kind, 13);
      ctx.font = font;
      const w = ctx.measureText(tag.text).width + (kind ? 12 : 16);
      const at = (wide && kind) || behind ? null : toScreen(tag.position);
      return { tag, font, at, w, h: kind ? 18 : 21, road: kind === 'road' };
    });
    return placeTags(boxes).flatMap((placed, i) => {
      const { at, ...box } = boxes[i];
      return placed && at ? [{ ...box, at, placed }] : [];
    });
  }

  /** 平面の図に名前を重ねる。立体の図では、図の中に描く。 */
  function drawTags(labels: ReturnType<typeof layTags>) {
    ctx.strokeStyle = color('on-map');
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    for (const { placed } of labels) {
      if (!placed.lead) continue;
      ctx.moveTo(placed.lead.x, placed.lead.from);
      ctx.lineTo(placed.lead.x, placed.lead.to);
    }
    ctx.stroke();
    for (const { tag, font, placed, w, h } of labels)
      paintTag(ctx, tag, font, { x: placed.x, y: placed.y, w, h });
  }

  function drawMarker({ x, y }: { x: number; y: number }) {
    for (const [radius, fill] of [
      [13, 'on-map'],
      [11, 'map-ink'],
      [7, 'data-hot'],
    ] as const) {
      ctx.beginPath();
      ctx.arc(x, y, radius, 0, Math.PI * 2);
      ctx.fillStyle = color(fill);
      ctx.fill();
    }
  }

  /** 文字の下に敷く、端ほど濃い影 */
  function drawShade(from: number, to: number) {
    const shade = ctx.createLinearGradient(0, from, 0, to);
    shade.addColorStop(0, 'rgb(14 14 36 / 92%)');
    shade.addColorStop(0.6, 'rgb(14 14 36 / 70%)');
    shade.addColorStop(1, 'rgb(14 14 36 / 0%)');
    ctx.fillStyle = shade;
    ctx.fillRect(0, Math.min(from, to), width, Math.abs(to - from));
  }

  function drawTexts(frame: number, full: boolean) {
    const [on, muted] = [color('on-map'), color('on-map-muted')];
    drawShade(0, 100);
    drawShade(height, height - 112);
    let point = 25;
    const titleFont = () => `700 ${point}px ${SANS}`;
    // 長い名前は、幅に収まるまで小さくする。
    for (ctx.font = titleFont(); point > 12 && ctx.measureText(heading).width > width - 36;)
      ctx.font = `700 ${--point}px ${SANS}`;
    text(heading, 18, 36, titleFont(), on);
    text(days, 18, 57, `400 14px ${SANS}`, muted);
    text(CREDIT, width - 10, height - 8, `400 8.5px ${SANS}`, muted, 'right');
    if (full) return;

    const { index } = heads[frame];
    const { v, t, k } = log.points[index];
    const resting =
      moments[frame].travel !== null ||
      k === Kind.dayBreak ||
      log.stays.some((s) => s.index === index);
    const date = log.kind === 'trip' ? `${shortDate(dateKey(t))} ` : '';
    const values = [
      ['時刻', `${date}${clock(times[frame])}`, ''],
      ['速度', String(resting ? 0 : Math.round(v)), 'km/h'],
      ['標高', integer(heads[frame].z), 'm'],
    ];
    values.forEach(([label, value, unit], i) => {
      const x = 18 + ((width - 36) / 3) * i;
      text(label, x, height - 54, `400 12px ${SANS}`, muted);
      const font = `700 29px ${DIGITS}`;
      text(value, x, height - 26, font, on);
      text(unit, x + ctx.measureText(value).width + 4, height - 26, `400 13px ${SANS}`, muted);
    });
  }

  function draw(frame: number) {
    const full = frame >= playing;
    const head = heads[Math.min(frame, playing - 1)];
    const travel = moments[frame]?.travel ?? null;
    const time = times[Math.min(frame, playing - 1)];
    scene.light(time);
    const night = nightShade(time, log, travel);
    const toScreen = (v: Tag['position']) =>
      options.flat ? plan.project({ x: v.x, y: -v.z }) : scene.project(v);
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, width, height);
    if (options.flat) {
      plan.render({
        head,
        full,
        group: 0,
        view: planZoom,
        widths: lineWidths(display),
        roads: display.roads,
        stays: true,
      });
      ctx.drawImage(plan.canvas, 0, 0, width, height);
      // 夜の暗さ。名前や値は読めるように、地図だけにかける。
      ctx.globalAlpha = night;
      ctx.fillStyle = color('map-ground');
      ctx.fillRect(0, 0, width, height);
      ctx.globalAlpha = 1;
      drawTags(layTags(toScreen));
    } else {
      const last = shots[playing - 1];
      // 引き終えてから、しばらく止めて見せる。
      const shot = full
        ? between(last, whole, Math.min(1, (frame - playing + 1) / (ending * 0.6)))
        : shots[frame];
      scene.shoot(head, full, shot);
      scene.drawLabels(layTags(toScreen), night);
      ctx.drawImage(renderer.domElement, 0, 0, width, height);
    }
    const marker = full || travel !== null ? null : toScreen(scene.headPosition(head));
    if (marker) drawMarker(marker);
    drawTexts(Math.floor(frame / VALUE_STEP) * VALUE_STEP, full);
  }

  return {
    canvas,
    length,
    draw,
    dispose() {
      scene.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
    },
  };
}

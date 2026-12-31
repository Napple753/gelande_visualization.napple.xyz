// 動画の 1 コマごとの絵。地図・名前・値・出典を 1 枚の canvas に重ねる。
import {
  dateKey,
  distances,
  type Head,
  headAt,
  Kind,
  type Log,
  timeAt,
  type Timeline,
} from '@/core/index.ts';
import type { CourseOverlay } from '@/courses/overlay.ts';
import { clock, defaultTitle, fullDate, integer, km, shortDate } from '@/lib/format.ts';
import { SIDE, textRows } from '@/image/layout.ts';
import { drawLogo, drawScale, loadLogo, SITE } from '@/image/corners.ts';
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
/** 下に並べる値と、空白で揃える桁数 */
const VALUES = [
  { label: '時刻', digits: 5, unit: '' },
  { label: '速度', digits: 3, unit: 'km/h' },
  { label: '標高', digits: 5, unit: 'm' },
  { label: '移動距離', digits: 5, unit: 'km' },
];
/** 値が変わっても単位の位置が動かないように、等幅の書体で書く。 */
const MONO = 'ui-monospace, Menlo, Consolas, monospace';
const VALUE_FONT = `700 24px ${MONO}`;
/** 複数日の時刻に付ける日付。時刻の 40% の大きさ。 */
const DATE_FONT = `700 9.6px ${MONO}`;
const UNIT_FONT = `700 13px ${SANS}`;
/** 上の文字の下に敷く色 */
const PLATE = 'rgb(14 14 36 / 0.6)';
export const CREDIT = '地形: 国土地理院 標高タイルを加工 / コース等: © OpenStreetMap contributors';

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
  const rows = textRows({ width, height }, 1);
  /** 下の文字に隠れない高さ(px) */
  const open = rows.date - 30;
  const lift = (height - open) / 2;
  const wider = Math.max(1, Math.min(width, height) / open);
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
  const heading = source.name || defaultTitle(1);

  const logo = await loadLogo();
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
  const texts = [
    heading,
    days,
    CREDIT,
    SITE,
    '時刻速度標高移動距離',
    ...tags.map((t) => t.text),
  ].join('');
  await Promise.allSettled(
    [`700 14px ${SANS}`, `400 14px ${SANS}`].map((font) =>
      document.fonts.load(font, `${texts}0123456789:/.,kmh`)
    )
  );

  const length = Math.round(options.seconds * FPS);
  const ending = Math.round(endingOf(options.seconds) * FPS);
  /** 再生するコマの数。残りは、終わりに全体を見せる。 */
  const playing = length - ending;
  const moments = schedule(log, timeline, playing, FPS);
  const heads = moments.map((m) => headAt(log, timeline, m.position));
  const traveled = distances(log);
  const times = moments.map((m) => timeAt(log, timeline, m.position));
  // コマの間に通り過ぎた場所も全体に入れる。
  const whole = overview(
    log.points.map((p) => sampleAt(terrain, p)),
    wider
  );
  const shots = options.flat ? [] : cameraShots();
  const planZoom = fitPlan();
  const fields = layFields();

  /** 日ごとに現在位置を追い、日の間は次の日の場所へ移る。 */
  function cameraShots(): Shot[] {
    const paths = Array.from({ length: moments[playing - 1].day + 1 }, (_, day) =>
      followPath(
        heads
          .filter((_, i) => moments[i].day === day && moments[i].travel === null)
          .map((h) => sampleAt(terrain, h)),
        FPS,
        wider
      )
    );
    const used = paths.map(() => 0);
    return moments.map(({ day, travel }) => {
      if (travel === null) return paths[day][used[day]++];
      const from = travel < 0.5 ? day : day - 1;
      return travelShot(paths[from].at(-1)!, paths[from + 1][0], travel);
    });
  }

  /** 値と単位を置く位置。内容の幅に合わせて分け、余りは間に均等に空ける。 */
  function layFields() {
    const measure = (value: string, font: string) => {
      ctx.font = font;
      return ctx.measureText(value).width;
    };
    const items = VALUES.map((v, i) => {
      // 複数日の時刻の前には、日付(12/30)を小さく付ける。
      const before = i === 0 && log.kind === 'trip' ? measure('00/00', DATE_FONT) + 5 : 0;
      const unitAt = before + measure('0'.repeat(v.digits), VALUE_FONT) + 4;
      return { ...v, before, unitAt, whole: unitAt + measure(v.unit, UNIT_FONT) };
    });
    const rest = width - 2 * SIDE - items.reduce((sum, v) => sum + v.whole, 0);
    let x = SIDE;
    return items.map(({ before, unitAt, whole, ...v }) => {
      const placed = { ...v, x, valueX: x + before, unitX: x + unitAt };
      x += whole + rest / (items.length - 1);
      return placed;
    });
  }

  /** 真上の図を、軌跡の全体が、ロゴと下の文字の間に入るまで拡大する。 */
  function fitPlan() {
    const xs = [Infinity, -Infinity];
    const ys = [Infinity, -Infinity];
    for (const { x, y } of log.points) {
      [xs[0], xs[1]] = [Math.min(xs[0], x), Math.max(xs[1], x)];
      [ys[0], ys[1]] = [Math.min(ys[0], y), Math.max(ys[1], y)];
    }
    const { x0, x1, y0, y1 } = terrain;
    // 地点の名前は軌跡の上に出るので、その分も空ける。
    const top = 76;
    const scale = Math.min(
      (width - 60) / Math.max(1, xs[1] - xs[0]),
      (open - top) / Math.max(1, ys[1] - ys[0])
    );
    return {
      zoom: scale / Math.min(width / (x1 - x0), height / (y1 - y0)),
      panX: (xs[0] + xs[1] - x0 - x1) / 2,
      panY: (ys[0] + ys[1] - y0 - y1) / 2 - (height - top - open) / 2 / scale,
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

  /** 下の文字の後ろに敷く、下ほど濃い影 */
  function drawShade() {
    const top = rows.date - 54;
    const shade = ctx.createLinearGradient(0, height, 0, top);
    shade.addColorStop(0, 'rgb(14 14 36 / 92%)');
    shade.addColorStop((height - rows.date + 14) / (height - top), 'rgb(14 14 36 / 70%)');
    shade.addColorStop(1, 'rgb(14 14 36 / 0%)');
    ctx.fillStyle = shade;
    ctx.fillRect(0, top, width, height - top);
  }

  function drawTexts(frame: number) {
    const [on, muted] = [color('on-map'), color('on-map-muted')];
    drawShade();
    const corner = { width, ratio, ink: on, plate: PLATE };
    drawLogo(ctx, logo, corner);
    drawScale(ctx, (pixels) => (options.flat ? plan : scene).toMeters(pixels), corner);
    /** 幅に収まらない文字は、収まるまで小さくする。 */
    const line = (value: string, y: number, points: number) => {
      ctx.font = `700 ${points}px ${SANS}`;
      const fitting = (points * (width - 2 * SIDE)) / ctx.measureText(value).width;
      text(value, SIDE, y, `700 ${Math.min(points, fitting)}px ${SANS}`, on);
    };
    line(days, rows.date, 14);
    line(heading, rows.name, 25);
    text(CREDIT, width - 10, height - 8, `400 8.5px ${SANS}`, muted, 'right');

    const { index } = heads[frame];
    const { v, t, k } = log.points[index];
    const resting =
      moments[frame].travel !== null ||
      k === Kind.dayBreak ||
      log.stays.some((s) => s.index === index);
    const values = [
      clock(times[frame]),
      String(resting ? 0 : Math.round(v)),
      integer(heads[frame].z),
      km(distanceAt(heads[frame])),
    ];
    const [y] = rows.values;
    if (log.kind === 'trip') text(shortDate(dateKey(t)).padStart(5), SIDE, y, DATE_FONT, on);
    fields.forEach(({ label, digits, unit, x, valueX, unitX }, i) => {
      if (i) {
        ctx.fillStyle = muted;
        ctx.fillRect(x - 9, y - 38, 1, 40);
      }
      text(label, x, y - 28, `700 12px ${SANS}`, on);
      text(values[i].padStart(digits), valueX, y, VALUE_FONT, on);
      text(unit, unitX, y, UNIT_FONT, on);
    });
  }

  /** そこまでに移動した距離(m) */
  function distanceAt({ index, x, y }: Head) {
    const p = log.points[index];
    // 日と日の間の移動は含めない。
    return traveled[index] + (p.k === Kind.dayBreak ? 0 : Math.hypot(x - p.x, y - p.y));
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
      scene.shoot(head, full, shot, lift);
      scene.drawLabels(layTags(toScreen), night);
      ctx.drawImage(renderer.domElement, 0, 0, width, height);
    }
    const marker = full || travel !== null ? null : toScreen(scene.headPosition(head));
    if (marker) drawMarker(marker);
    // 終わりに全体を見せる間は、最後の値のままにする。
    drawTexts(Math.min(Math.floor(frame / VALUE_STEP) * VALUE_STEP, playing - 1));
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

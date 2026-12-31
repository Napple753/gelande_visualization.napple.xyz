// 1 枚に結果を収めた画像。真上から見た地図を全面に敷き、下をぼかして値を重ねる。
import icon from '../../public/icon.svg?inline';
import type { Log } from '@/core/index.ts';
import type { CourseData } from '@/courses/format.ts';
import { buildOverlay } from '@/courses/overlay.ts';
import { logTitle, logWhen } from '@/lib/format.ts';
import { buildTags, placeTags, type Tag } from '@/scene/labels.ts';
import { PlanMap } from '@/scene/PlanMap.ts';
import { createRenderer, SnowScene } from '@/scene/SnowScene.ts';
import { lineWidths } from '@/scene/style.ts';
import { mapColor, paintTag, SANS, tagFont } from '@/scene/tagArt.ts';
import type { DisplaySettings } from '@/state/display.ts';
import { loadTerrain, type Terrain } from '@/terrain/terrain.ts';
import { CREDIT, DIGITS, SHORT } from '@/video/film.ts';
import { sizeOf, type VideoOptions } from '@/video/options.ts';
import { fitTracks, resultValues, SIDE, textRows } from './layout.ts';

export interface ResultSource {
  log: Log;
  /** 画面で付けている名前 */
  name: string;
  nameOf: (date: string) => string;
  display: DisplaySettings;
  courses: CourseData | null;
  /** 画面で使っている地形。画像の範囲の地形を読めないときに使う。 */
  terrain: () => Promise<Terrain>;
}

/** 写る幅がこれより広い(m)ときは、軌跡が道路に紛れるので、道路を出さない。 */
const ROADS_WITHIN = 15000;

type Fit = ReturnType<typeof fitTracks>;

type Point = ReturnType<PlanMap['project']>;

const DAYS_ONLY = { pointNames: true, liftNames: false, roadNames: false };

/** 複数日の図に、各日の日付とスキー場名の札を重ねる。 */
function drawDays(ctx: CanvasRenderingContext2D, tags: { tag: Tag; at: Point }[]) {
  const font = tagFont(undefined, 13);
  ctx.font = font;
  const boxes = tags.map(({ tag, at }) => ({
    at,
    w: ctx.measureText(tag.text).width + 16,
    h: 21,
    road: false,
  }));
  placeTags(boxes).forEach((placed, i) => {
    if (!placed) return;
    const { w, h } = boxes[i];
    if (placed.lead) {
      const { x, from, to } = placed.lead;
      ctx.fillStyle = mapColor('map-ink');
      ctx.fillRect(x - 0.75, Math.min(from, to), 1.5, Math.abs(to - from));
    }
    paintTag(ctx, tags[i].tag, font, { x: placed.x, y: placed.y, w, h });
  });
}

/** 地図を、画像と同じ大きさの canvas に描く。days は、複数日の図に付ける各日の札。 */
function drawMap(
  { log, display, courses, nameOf }: ResultSource,
  terrain: Terrain,
  { center, scale, area }: Fit,
  { width, height, ratio }: { width: number; height: number; ratio: number }
) {
  const renderer = createRenderer(document.createElement('canvas'), 1);
  let scene: SnowScene | undefined;
  try {
    const overlay = courses && buildOverlay(courses, log, terrain);
    scene = new SnowScene(renderer, terrain, log, overlay, true);
    // 影は、滑っていた時間の中ほどの太陽に合わせる。
    scene.light(log.points[log.points.length >> 1].t);
    const plan = new PlanMap(document.createElement('canvas'), scene.plan, 0);
    plan.resize(width, height, ratio);
    const { x0, x1, y0, y1 } = terrain;
    plan.render({
      head: { ...log.points[0], index: 0 },
      full: true,
      group: 0,
      view: {
        zoom: scale / Math.min(width / (x1 - x0), height / (y1 - y0)),
        panX: center.x - (x0 + x1) / 2,
        panY: center.y - (y0 + y1) / 2,
      },
      widths: lineWidths(display),
      roads: display.roads && area.x1 - area.x0 < ROADS_WITHIN,
    });
    const tags = log.kind === 'trip' ? buildTags(scene, log, nameOf, DAYS_ONLY) : [];
    return {
      canvas: plan.canvas,
      days: tags.map((tag) => {
        const { x, z } = tag.position;
        return { tag, at: plan.project({ x, y: -z }) };
      }),
    };
  } finally {
    scene?.dispose();
    renderer.dispose();
    renderer.forceContextLoss();
  }
}

export async function createResultImage(
  source: ResultSource,
  options: Pick<VideoOptions, 'shape' | 'width'>
): Promise<Blob> {
  const { log } = source;
  const size = sizeOf(options);
  const ratio = Math.min(size.width, size.height) / SHORT;
  const [width, height] = [size.width / ratio, size.height / ratio];
  const fit = fitTracks(log.points, { width, height });
  const heading = source.name || logTitle(log);
  const when = logWhen(log);
  const values = resultValues(log);

  // 日本語の書体は文字の範囲ごとに分かれているので、使う文字の分を先に読み込む。読めなければ端末の書体で描く。
  const days = log.kind === 'trip' ? log.groups.map((g) => source.nameOf(g.date)) : [];
  const texts = [heading, when, CREDIT, 'YUKIATO', ...days, ...values.flatMap(Object.values)].join(
    ''
  );
  const logo = new Image();
  logo.src = icon;
  const [terrain] = await Promise.all([
    // 画面の地形は軌跡の周りだけなので、画像の端まで届く範囲を読み直す。
    loadTerrain(log, fit.area).catch(source.terrain),
    logo.decode(),
    Promise.allSettled(
      [`700 14px ${SANS}`, `400 14px ${SANS}`, `700 14px ${DIGITS}`].map((font) =>
        document.fonts.load(font, texts)
      )
    ),
  ]);
  const map = drawMap(source, terrain, fit, { width, height, ratio });

  const canvas = document.createElement('canvas');
  canvas.width = size.width;
  canvas.height = size.height;
  const ctx = canvas.getContext('2d', { alpha: false })!;
  ctx.textRendering = 'geometricPrecision';
  ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
  ctx.fillStyle = '#c4d4f3';
  ctx.fillRect(0, 0, width, height);
  ctx.drawImage(map.canvas, 0, 0, width, height);

  const rows = textRows({ width, height });
  /** from から to へ向かって薄くなる白 */
  const fade = (from: number, to: number, stops: [number, number][]) => {
    const g = ctx.createLinearGradient(0, from, 0, to);
    for (const [at, alpha] of stops) g.addColorStop(at, `rgb(255 255 255 / ${alpha})`);
    ctx.fillStyle = g;
    ctx.fillRect(0, Math.min(from, to), width, Math.abs(to - from));
  };
  fade(0, 80, [
    [0, 0.75],
    [1, 0],
  ]);
  const block = height - rows.date + 14;
  const fadeTop = rows.date - 54;
  fade(height, fadeTop, [
    [0, 0.94],
    [block / (height - fadeTop), 0.82],
    [1, 0],
  ]);

  drawDays(ctx, map.days);

  const ink = mapColor('map-ink');
  const text = (
    value: string,
    x: number,
    y: number,
    font: string,
    align: CanvasTextAlign = 'left'
  ) => {
    ctx.font = font;
    ctx.fillStyle = ink;
    ctx.textAlign = align;
    ctx.fillText(value, x, y);
  };

  ctx.save();
  ctx.beginPath();
  ctx.roundRect(SIDE, 16, 30, 30, 6.6);
  ctx.clip();
  ctx.drawImage(logo, SIDE, 16, 30, 30);
  ctx.restore();
  text('YUKIATO', SIDE + 38, 38, `700 18px ${SANS}`);

  /** 幅に収まらない文字は、収まるまで小さくする。 */
  const line = (value: string, y: number, weight: number, points: number) => {
    ctx.font = `${weight} ${points}px ${SANS}`;
    const fitting = (points * (width - 2 * SIDE)) / ctx.measureText(value).width;
    text(value, SIDE, y, `${weight} ${Math.min(points, fitting)}px ${SANS}`);
  };
  line(when, rows.date, 700, 14);
  line(heading, rows.name, 700, 25);

  const column = (width - 2 * SIDE) / rows.columns;
  values.forEach(({ label, value, unit }, i) => {
    const x = SIDE + column * (i % rows.columns);
    const y = rows.values[Math.floor(i / rows.columns)];
    if (i % rows.columns) {
      ctx.fillStyle = ink;
      ctx.fillRect(x - 12, y - 38, 1, 40);
    }
    text(label, x, y - 28, `700 12px ${SANS}`);
    const font = `700 31px ${DIGITS}`;
    text(value, x, y, font);
    text(unit, x + ctx.measureText(value).width + 4, y, `700 13px ${SANS}`);
  });
  text(CREDIT, width - 10, height - 8, `400 8.5px ${SANS}`, 'right');

  return new Promise((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('画像にできない大きさ'))), 'image/png')
  );
}

// 地図の上の名前の札を、canvas に描く。色の正本は src/styles/data.css。
import type { Tag } from './labels.ts';

export type TagKind = Tag['kind'];

export const SANS = "'Zen Kaku Gothic New', sans-serif";

export const mapColor = (name: string) =>
  getComputedStyle(document.documentElement).getPropertyValue(`--${name}`).trim();

/** 書体の大きさ(px)。base は、最高地点や日付の札の大きさ。 */
export const tagFont = (kind: TagKind, base: number) =>
  `700 ${base - (kind === 'road' ? 2 : kind ? 1 : 0)}px ${SANS}`;

export function paintTag(
  ctx: CanvasRenderingContext2D,
  { text, kind }: Pick<Tag, 'text' | 'kind'>,
  font: string,
  { x, y, w, h }: { x: number; y: number; w: number; h: number }
) {
  ctx.save();
  ctx.beginPath();
  if (kind === 'road') {
    ctx.roundRect(x + 0.5, y + 0.5, w - 1, h - 1, 3.5);
    ctx.lineWidth = 1;
    ctx.strokeStyle = mapColor('map-road-edge');
  } else ctx.roundRect(x, y, w, h, 4);
  ctx.fillStyle = mapColor(
    kind === 'road' ? 'map-road-label' : kind === 'lift' ? 'map-label' : 'map-ink'
  );
  ctx.fill();
  if (kind === 'road') ctx.stroke();
  ctx.textRendering = 'geometricPrecision';
  ctx.font = font;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = mapColor(kind ? 'map-ink' : 'on-map');
  ctx.fillText(text, x + w / 2, y + h / 2 + 0.5);
  ctx.restore();
}

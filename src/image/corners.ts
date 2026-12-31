// 画像と動画の上に描く、左のロゴとサイトの場所、右の縮尺。
import icon from '../../public/icon.svg?inline';
import { scaleOf } from '@/scene/scale.ts';
import { SANS } from '@/scene/tagArt.ts';
import { SIDE } from './layout.ts';

/** ロゴの横に書く、サイトの場所 */
export const SITE = 'yukiato.napple.xyz';
const FONT = `700 12.6px ${SANS}`;
const [TOP, SIZE, GAP] = [16, 21, 5.5];

export async function loadLogo(): Promise<HTMLImageElement> {
  const logo = new Image();
  logo.src = icon;
  await logo.decode();
  return logo;
}

export interface CornerStyle {
  /** 画像の幅(px) */
  width: number;
  /** 1 px あたりの、実際の画素数 */
  ratio: number;
  ink: string;
  /** 下に敷く色 */
  plate: string;
}

/** 文字を読みやすくするために、縁をぼかした色をうっすら敷く。 */
function drawPlate(
  ctx: CanvasRenderingContext2D,
  [x, y, w, h]: [number, number, number, number],
  { width, ratio, plate }: Omit<CornerStyle, 'ink'>
) {
  // 図形は画像の外に置き、影だけを写す(影の値は、実際の画素数)。
  ctx.save();
  ctx.shadowColor = plate;
  ctx.shadowBlur = 12 * ratio;
  ctx.shadowOffsetX = 2 * width * ratio;
  ctx.fillStyle = '#fff';
  ctx.beginPath();
  ctx.roundRect(x - 2 * width, y, w, h, 10);
  ctx.fill();
  ctx.restore();
}

export function drawLogo(
  ctx: CanvasRenderingContext2D,
  logo: HTMLImageElement,
  { width, ratio, ink, plate }: CornerStyle
) {
  ctx.save();
  ctx.font = FONT;
  ctx.textAlign = 'left';
  const whole = SIZE + GAP + ctx.measureText(SITE).width;
  const x = SIDE;

  drawPlate(ctx, [x - 6, TOP - 5, whole + 12, SIZE + 10], { width, ratio, plate });

  ctx.fillStyle = ink;
  ctx.fillText(SITE, x + SIZE + GAP, TOP + 15);
  ctx.beginPath();
  ctx.roundRect(x, TOP, SIZE, SIZE, 4.6);
  ctx.clip();
  ctx.drawImage(logo, x, TOP, SIZE, SIZE);
  ctx.restore();
}

/** 縮尺の棒。toMeters は、図の上の長さ(px)を m に直す。立体の図では、中央での目安になる。 */
export function drawScale(
  ctx: CanvasRenderingContext2D,
  toMeters: (pixels: number) => number,
  { width, ratio, ink, plate }: CornerStyle
) {
  const scale = scaleOf(toMeters);
  const [x0, x1] = [width - SIDE - scale.width, width - SIDE];
  const bottom = TOP + SIZE;
  drawPlate(ctx, [x0 - 6, TOP - 5, scale.width + 12, SIZE + 10], { width, ratio, plate });
  ctx.save();
  ctx.font = FONT;
  ctx.textAlign = 'center';
  ctx.fillStyle = ctx.strokeStyle = ink;
  ctx.fillText(scale.text, (x0 + x1) / 2, TOP + 11);
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(x0, bottom - 6);
  ctx.lineTo(x0, bottom);
  ctx.lineTo(x1, bottom);
  ctx.lineTo(x1, bottom - 6);
  ctx.stroke();
  ctx.restore();
}

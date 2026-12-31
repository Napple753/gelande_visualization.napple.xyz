// 画像と動画の隅に描く、ロゴとサイトの場所。
import icon from '../../public/icon.svg?inline';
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

export interface LogoStyle {
  /** 画像の幅(px) */
  width: number;
  /** 1 px あたりの、実際の画素数 */
  ratio: number;
  align: 'left' | 'right';
  ink: string;
  /** 下に敷く色 */
  plate: string;
}

export function drawLogo(
  ctx: CanvasRenderingContext2D,
  logo: HTMLImageElement,
  { width, ratio, align, ink, plate }: LogoStyle
) {
  ctx.save();
  ctx.font = FONT;
  ctx.textAlign = 'left';
  const whole = SIZE + GAP + ctx.measureText(SITE).width;
  const x = align === 'left' ? SIDE : width - SIDE - whole;

  // 縁をぼかした色をうっすら敷く。図形は画像の外に置き、影だけを写す(影の値は、実際の画素数)。
  ctx.save();
  ctx.shadowColor = plate;
  ctx.shadowBlur = 12 * ratio;
  ctx.shadowOffsetX = 2 * width * ratio;
  ctx.fillStyle = '#fff';
  ctx.beginPath();
  ctx.roundRect(x - 6 - 2 * width, TOP - 5, whole + 12, SIZE + 10, 10);
  ctx.fill();
  ctx.restore();

  ctx.fillStyle = ink;
  ctx.fillText(SITE, x + SIZE + GAP, TOP + 15);
  ctx.beginPath();
  ctx.roundRect(x, TOP, SIZE, SIZE, 4.6);
  ctx.clip();
  ctx.drawImage(logo, x, TOP, SIZE, SIZE);
  ctx.restore();
}

import type { Vector3 } from 'three';
import type { Log } from '@/core/index.ts';
import { integer, shortDate } from '@/lib/format.ts';
import type { DisplaySettings } from '@/state/display.ts';
import type { SnowScene } from './SnowScene.ts';

/** 地図の上に出す名前 */
export interface Tag {
  text: string;
  kind?: 'lift' | 'road';
  position: Vector3;
  /** 全体表示で日を絞ったとき、これらの日だけで見せる。 */
  groups?: number[];
}

/** 最高・最低地点。全体表示では、各日の日付と名前。 */
function pointTags({ points, groups, kind }: Log, nameOf: (date: string) => string) {
  const pick = (from: number, to: number, sign: 1 | -1) => {
    let best = from;
    for (let i = from; i <= to; i++) if ((points[i].z - points[best].z) * sign > 0) best = i;
    return best;
  };
  if (kind === 'trip') {
    return groups.map((g) => ({
      text: `${shortDate(g.date)} ${nameOf(g.date)}`.trim(),
      index: pick(g.start, g.end, 1),
    }));
  }
  const end = points.length - 1;
  const [high, low] = [pick(0, end, 1), pick(0, end, -1)];
  return [
    { text: `最高地点 ${integer(points[high].z)} m`, index: high },
    { text: `最低地点 ${integer(points[low].z)} m`, index: low },
  ];
}

/** 見た目の設定で出すことにしている名前。先にあるものほど優先して置く。 */
export function buildTags(
  scene: Pick<SnowScene, 'liftNames' | 'roadNames' | 'labelPosition'>,
  log: Log,
  nameOf: (date: string) => string,
  settings: Pick<DisplaySettings, 'pointNames' | 'liftNames' | 'roadNames'>
): Tag[] {
  const points = settings.pointNames ? pointTags(log, nameOf) : [];
  const lifts = settings.liftNames ? scene.liftNames : [];
  const roads = settings.roadNames ? scene.roadNames : [];
  return [
    ...points.map(({ text, index }) => ({ text, position: scene.labelPosition(index) })),
    ...lifts.map(({ name, ...rest }) => ({ text: name, kind: 'lift' as const, ...rest })),
    ...roads.map(({ name, position }) => ({ text: name, kind: 'road' as const, position })),
  ];
}

export interface PlacedTag {
  /** 左上の位置(px) */
  x: number;
  y: number;
  /** 元の場所まで引く縦の線 */
  lead: { x: number; from: number; to: number } | null;
}

/**
 * ラベルを置く。重なるときは上下にずらし、引き出し線を付ける。画面の端では動かさず、はみ出した分は切れる。
 * at は指す場所(px)で、null なら出さない。
 * width を渡すと、指す場所が画面の中にあるラベルを、左右にはみ出さないように寄せる。
 */
export function placeTags(
  tags: { at: { x: number; y: number } | null; w: number; h: number; road: boolean }[],
  width?: number
): (PlacedTag | null)[] {
  const placed: { x: number; y: number; w: number; h: number }[] = [];
  return tags.map(({ at, w, h, road }) => {
    if (!at) return null;
    let x = at.x - w / 2;
    if (width && at.x >= 0 && at.x <= width) x = Math.max(4, Math.min(width - w - 4, x));
    // 道路の名前は、道の上に重ねて置く。
    const y0 = road ? at.y - h / 2 : at.y - 26;
    let y = y0;
    const hits = () =>
      placed.some(
        (r) => x < r.x + r.w + 2 && r.x < x + w + 2 && y < r.y + r.h + 2 && r.y < y + h + 2
      );
    // 道路の名前は補助なので、ほかと重なるなら出さない。
    if (road && hits()) return null;
    for (let k = 1; k < 24 && hits(); k++) y = y0 + (k & 1 ? 1 : -1) * Math.ceil(k / 2) * 12;
    placed.push({ x, y, w, h });
    const lead = Math.abs(y - y0) > 13 ? { x: at.x, from: y > y0 ? y : y + h, to: at.y } : null;
    return { x, y, lead };
  });
}

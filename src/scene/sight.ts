import type { Vector3 } from 'three';
import { sampleGrid, type Terrain } from '@/terrain/terrain.ts';
import { EXAGGERATION } from './style.ts';

type Point = Pick<Vector3, 'x' | 'y' | 'z'>;

/** この割合以上が山に隠れたら、名前を出さない。 */
const HIDDEN = 0.8;

/** 名前や場所が山の向こうに隠れているかを、カメラまでの間の地形の高さで調べる。座標は立体の図のもの。 */
export function sight(terrain: Terrain) {
  const { x0, x1, y0, y1, nx, h, lowest } = terrain;
  const step = (x1 - x0) / (nx - 1);
  const top = (h.reduce((a, b) => Math.max(a, b), -Infinity) - lowest) * EXAGGERATION;

  function blocked(from: Point, eye: Point): boolean {
    const [dx, dy, dz] = [eye.x - from.x, eye.y - from.y, eye.z - from.z];
    const flat = Math.hypot(dx, dz);
    // 足元の斜面そのものに遮られたとみなさないように、少し離れた所から調べる。
    for (let d = step * 1.5; d < flat; d += step) {
      const f = d / flat;
      const [x, y, z] = [from.x + dx * f, from.y + dy * f, from.z + dz * f];
      if (y > top || x < x0 || x > x1 || -z < y0 || -z > y1) return false;
      if ((sampleGrid(terrain, h, x, -z) - lowest) * EXAGGERATION > y) return true;
    }
    return false;
  }

  return {
    blocked,
    /** spots のほとんどが、eye から見て山に隠れている。 */
    behind: (spots: Point[], eye: Point) =>
      spots.filter((p) => blocked(p, eye)).length >= spots.length * HIDDEN,
  };
}

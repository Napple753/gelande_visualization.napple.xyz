import {
  CanvasTexture,
  LinearFilter,
  Mesh,
  MeshBasicMaterial,
  type PerspectiveCamera,
  PlaneGeometry,
  Scene,
  Vector3,
  type WebGLRenderer,
} from 'three';
import type { PlacedTag, Tag } from './labels.ts';
import { mapColor, paintTag } from './tagArt.ts';

/** 画面の上に置いた札 */
export interface Label {
  tag: Pick<Tag, 'text' | 'kind' | 'position'>;
  font: string;
  w: number;
  h: number;
  /** 指す場所(px) */
  at: { x: number; y: number };
  placed: PlacedTag;
}

/** 山の裏になった部分の濃さ。軌跡の透かし方と揃える。 */
const GHOST = 0.35;

/** 1 枚の四角。手前に出ている部分と、山の裏に透かす部分を、別々に描く。 */
class Quad {
  readonly solid: Mesh<PlaneGeometry, MeshBasicMaterial>;
  readonly ghost: Mesh<PlaneGeometry, MeshBasicMaterial>;

  constructor(geometry: PlaneGeometry, look: { map?: CanvasTexture; color?: string }) {
    const common = { ...look, transparent: true, depthWrite: false };
    this.solid = new Mesh(geometry, new MeshBasicMaterial(common));
    this.ghost = new Mesh(
      geometry,
      new MeshBasicMaterial({ ...common, opacity: GHOST, depthTest: false })
    );
    this.solid.renderOrder = 2;
    this.ghost.renderOrder = 1;
  }

  dispose() {
    this.solid.material.map?.dispose();
    this.solid.material.dispose();
    this.ghost.material.dispose();
  }
}

/** 地図を描いた後に、奥行きを残したまま、夜の暗さと名前の札を重ねる。 */
export class LabelLayer {
  private readonly renderer: WebGLRenderer;
  private readonly scene = new Scene();
  private readonly plane = new PlaneGeometry(1, 1);
  private readonly night: Mesh<PlaneGeometry, MeshBasicMaterial>;
  private readonly quads = new Map<string, Quad>();

  constructor(renderer: WebGLRenderer) {
    this.renderer = renderer;
    this.night = new Mesh(
      this.plane,
      new MeshBasicMaterial({
        color: mapColor('map-ground') || '#000',
        transparent: true,
        depthTest: false,
        depthWrite: false,
      })
    );
    this.scene.add(this.night);
  }

  /** 書体が変わったときなどに、札を描き直させる。 */
  clear() {
    for (const q of this.quads.values()) {
      this.scene.remove(q.solid, q.ghost);
      q.dispose();
    }
    this.quads.clear();
  }

  private quad(key: string, look: () => { map?: CanvasTexture; color?: string }) {
    let q = this.quads.get(key);
    if (!q) {
      q = new Quad(this.plane, look());
      this.quads.set(key, q);
      this.scene.add(q.solid, q.ghost);
    }
    return q;
  }

  private paint({ tag, font, w, h }: Label) {
    const ratio = this.renderer.getPixelRatio();
    const canvas = document.createElement('canvas');
    canvas.width = Math.ceil(w * ratio);
    canvas.height = Math.ceil(h * ratio);
    const ctx = canvas.getContext('2d')!;
    ctx.scale(canvas.width / w, canvas.height / h);
    paintTag(ctx, tag, font, { x: 0, y: 0, w, h });
    const map = new CanvasTexture(canvas);
    map.generateMipmaps = false;
    map.minFilter = LinearFilter;
    return map;
  }

  /** night は、地図にかける暗さ(0〜1)。名前は暗くしない。 */
  draw(
    camera: PerspectiveCamera,
    { width, height }: { width: number; height: number },
    labels: Label[],
    night: number
  ) {
    for (const q of this.quads.values()) q.solid.visible = q.ghost.visible = false;
    const forward = camera.getWorldDirection(new Vector3());
    /** 奥行き 1 m の所での、1 px の長さ(m) */
    const unit = (2 * Math.tan((camera.fov * Math.PI) / 360)) / height;
    /** 画面の上の四角に重なるように、カメラから depth だけ奥に置く。 */
    const put = (
      mesh: Mesh,
      { x, y, w, h }: { x: number; y: number; w: number; h: number },
      depth: number
    ) => {
      const ray = new Vector3(((x + w / 2) / width) * 2 - 1, 1 - ((y + h / 2) / height) * 2, 0.5)
        .unproject(camera)
        .sub(camera.position);
      mesh.position.copy(camera.position).addScaledVector(ray, depth / ray.dot(forward));
      mesh.quaternion.copy(camera.quaternion);
      mesh.scale.set(w * unit * depth, h * unit * depth, 1);
      mesh.visible = true;
    };

    this.night.visible = false;
    if (night) {
      this.night.material.opacity = night;
      put(this.night, { x: 0, y: 0, w: width, h: height }, camera.near * 2);
    }

    const ratio = this.renderer.getPixelRatio();
    const snap = (v: number) => Math.round(v * ratio) / ratio;
    labels.forEach((label, i) => {
      const { tag, font, w, h, at, placed } = label;
      const { x, y, lead } = placed;
      if (!w || !h) return; // 表示する前で、まだ大きさが測れていない
      const far = new Vector3().copy(tag.position).sub(camera.position).dot(forward);
      // 足元の斜面に埋もれないように、下にずれた分だけ手前に置く。地面に重ねる道路の名前は、
      // 左右の小さな起伏にも埋もれやすいので、幅に応じてさらに寄せる。
      const below = Math.max(0, y + h - at.y) + (tag.kind === 'road' ? w / 4 : 6);
      const depth = Math.max(camera.near * 1.1, far - below * 2 * unit * far);
      const show = (q: Quad, box: { x: number; y: number; w: number; h: number }) => {
        put(q.solid, box, depth);
        put(q.ghost, box, depth);
      };
      if (lead) {
        const line = this.quad(`lead ${i}`, () => ({ color: mapColor('on-map') }));
        const [top, bottom] = [Math.min(lead.from, lead.to), Math.max(lead.from, lead.to)];
        show(line, { x: lead.x - 0.75, y: top, w: 1.5, h: bottom - top });
      }
      const key = [i, tag.text, tag.kind, font, w, h, ratio].join('|');
      show(
        this.quad(key, () => ({ map: this.paint(label) })),
        { x: snap(x), y: snap(y), w, h }
      );
    });

    this.renderer.autoClear = false;
    this.renderer.render(this.scene, camera);
    this.renderer.autoClear = true;
  }

  dispose() {
    this.clear();
    this.night.material.dispose();
    this.plane.dispose();
  }
}

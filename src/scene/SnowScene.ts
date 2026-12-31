import {
  BoxGeometry,
  BufferGeometry,
  CanvasTexture,
  ColorManagement,
  CylinderGeometry,
  DoubleSide,
  Float32BufferAttribute,
  LinearSRGBColorSpace,
  Material,
  Mesh,
  MeshBasicMaterial,
  type MeshBasicMaterialParameters,
  type Object3D,
  PerspectiveCamera,
  PlaneGeometry,
  Scene,
  SphereGeometry,
  Vector3,
  WebGLRenderer,
} from 'three';
import { type Head, Kind, type Log, type PlotPoint, walkSpans } from '@/core/index.ts';
import { liftsToDraw } from '@/courses/lifts.ts';
import { type CourseOverlay, type Place, roadLabels } from '@/courses/overlay.ts';
import { sampleGrid, type Terrain } from '@/terrain/terrain.ts';
import { Ghost } from './ghost.ts';
import { type Label, LabelLayer } from './LabelLayer.ts';
import { forest, tube, TUBE_INDICES, tubePositions } from './meshes.ts';
import type { PlanSource } from './PlanMap.ts';
import { roadLayers } from './roadLines.ts';
import { RoadMesh } from './roadMesh.ts';
import { paintSnow, type SnowArt, type SnowColors } from './snow.ts';
import { BAR, COLOR, EXAGGERATION, FAST, STAY_ALPHA, type Widths } from './style.ts';
import { sight } from './sight.ts';
import type { Angle } from './slope.ts';
import { sunAzimuth } from './sun.ts';
import { travelCamera } from './travel.ts';

// 雪面の絵や線の色を、指定した値のまま画面に出す。光源は使わないので、色空間の変換は要らない。
ColorManagement.enabled = false;

export interface View extends Angle {
  zoom: number;
}

export interface Frame {
  head: Head;
  /** 終わりまで再生した状態。全体を見せる。 */
  full: boolean;
  /** 絞り込んでいる group(1 から)。0 なら全部。 */
  group: number;
  /** 現在位置をカメラが追う */
  follow: boolean;
  /** 再生速度(実時間に対する倍率) */
  rate: number;
  /** 次の日の場所への移動。進みは 0〜1。 */
  travel: { progress: number } | null;
  /** カメラを少しずつ動かす */
  smooth: boolean;
  view: View;
}

interface Line {
  a: number;
  b: number;
  group: number;
  geometry: BufferGeometry;
  meshes: Mesh[];
  /** 太さを変えるときに使う、中心の線・元の半径・種類 */
  path: Vector3[];
  radius: number;
  kind: keyof Widths;
}

/** カメラの位置を直に決めるときの値 */
export interface Shot extends Angle {
  /** 図の中央に置く場所(地形と同じ座標。z は標高) */
  center: { x: number; y: number; z: number };
  /** 中央からこの距離(m)までが、画面に入る。 */
  radius: number;
}

/** 光の向きがこれだけ変わったら、雪面を塗り直す(rad) */
const LIGHT_STEP = Math.PI / 180;

/** 地図に出す名前と、その場所 */
interface MapName {
  name: string;
  position: Vector3;
  /** 名前が指すものの上の点。山に隠れているかを調べる。 */
  spots: Vector3[];
}

/** 道路の名前では、名前を置く場所からこの距離(m)までの道が見えるかを調べる。 */
const ROAD_NEAR = 250;

const flat = (o: MeshBasicMaterialParameters) => new MeshBasicMaterial(o);

export class SnowScene {
  private readonly scene = new Scene();
  private readonly camera = new PerspectiveCamera(28, 1, 1, 60000);
  private readonly lines: Line[] = [];
  private readonly stays: { mesh: Mesh; index: number }[] = [];
  /** 2 次元の図を作る材料 */
  readonly plan: PlanSource;
  private readonly roads: RoadMesh;
  private widths: Widths = { run: 1, lift: 1 };
  private readonly middle: Vector3;
  private readonly focus: { center: Vector3; zoom: number }[];
  private readonly target: Vector3;
  private targetZoom = 1;
  /** 次の日の場所へ移り始めたときのカメラ */
  private departure: { center: Vector3; zoom: number } | null = null;
  /** 線や印の大きさの倍率 */
  private readonly big: number;
  private readonly renderer: WebGLRenderer;
  private readonly terrain: Terrain;
  private readonly log: Log;
  /** 乗ったリフトの名前と、その場所。group は、全体表示で乗った日(1 から)。 */
  readonly liftNames: (MapName & { groups: number[] })[] = [];
  /** 主な道路の名前と、その場所 */
  readonly roadNames: MapName[];
  private readonly labels: LabelLayer;
  private readonly sight: ReturnType<typeof sight>;
  private readonly ghost: Ghost;
  private readonly art: SnowArt;
  private readonly snow: CanvasTexture;
  private readonly trees: Mesh;
  /** 雪面と木に当たっている光の方位(rad) */
  private azimuth = Math.PI / 2;
  private width = 0;
  private height = 0;

  constructor(
    renderer: WebGLRenderer,
    terrain: Terrain,
    log: Log,
    courses: CourseOverlay | null,
    compact: boolean,
    colors?: SnowColors
  ) {
    this.renderer = renderer;
    this.ghost = new Ghost(terrain);
    this.labels = new LabelLayer(renderer, this.ghost);
    this.terrain = terrain;
    this.log = log;
    const { span } = terrain;
    // 広い範囲を表示するときも見えるように、線や印を太らせる。
    const big = (this.big =
      span < 8000 ? Math.max(0.75, (span / 1900) ** 0.6) : 2.37 * (span / 8000) ** 0.9);
    const thick = (compact ? 1.7 : 1.15) * big;

    this.art = paintSnow(terrain, log, courses, compact ? 7500 : 11000, colors);
    this.snow = this.addGround(this.art.canvas);
    this.trees = forest(
      this.art.trees.map(([x, y]) => this.place({ x, y }, -1)),
      Math.sqrt(big)
    );
    this.scene.add(this.trees);
    this.light(log.points[0].t, true);
    const layers = roadLayers(courses?.roads ?? [], terrain);
    this.roads = new RoadMesh(layers, terrain, EXAGGERATION);
    this.scene.add(this.roads.group);
    this.addTracks(thick);
    const { ridden, others } = liftsToDraw(log, courses);
    for (const { ends, name, groups } of ridden) {
      this.addLift(ends, big, true);
      const [a, b] = ends;
      const position = this.place({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }, 24);
      const spots = Array.from({ length: 11 }, (_, i) =>
        this.place({ x: a.x + ((b.x - a.x) * i) / 10, y: a.y + ((b.y - a.y) * i) / 10 }, 15)
      );
      if (name) this.liftNames.push({ name, position, spots, groups });
    }
    for (const ends of others) this.addLift(ends, big, false);
    this.plan = { terrain, log, art: this.art.canvas, roads: layers, ridden, others };
    const roads = courses?.roads ?? [];
    this.roadNames = roadLabels(roads, terrain).map(({ name, place }) => {
      const near = roads
        .filter((r) => r.name === name)
        .flatMap((r) => r.points)
        .filter((p) => Math.hypot(p.x - place.x, p.y - place.y) < ROAD_NEAR);
      return {
        name,
        position: this.place(place, 0),
        spots: [place, ...near].map((p) => this.place(p, 5)),
      };
    });
    this.sight = sight(terrain);

    const { zMin, zMax } = log.summary;
    this.middle = new Vector3(
      (terrain.x0 + terrain.x1) / 2,
      ((zMin + zMax) / 2 - terrain.lowest) * EXAGGERATION * 0.9,
      -(terrain.y0 + terrain.y1) / 2
    );
    this.focus = log.kind === 'trip' ? log.groups.map((g) => this.focusOn(g.start, g.end)) : [];
    this.target = this.middle.clone();
  }

  /** 地面の上 up(m) の位置を、立体の座標に直す。 */
  private place({ x, y }: { x: number; y: number }, up: number) {
    const { h, lowest } = this.terrain;
    return new Vector3(x, (sampleGrid(this.terrain, h, x, y) - lowest) * EXAGGERATION + up, -y);
  }

  private focusOn(start: number, end: number) {
    let x0 = Infinity;
    let x1 = -Infinity;
    let y0 = Infinity;
    let y1 = -Infinity;
    for (const p of this.log.points.slice(start, end + 1)) {
      x0 = Math.min(x0, p.x);
      x1 = Math.max(x1, p.x);
      y0 = Math.min(y0, p.y);
      y1 = Math.max(y1, p.y);
    }
    const size = Math.max(1200, Math.max(x1 - x0, y1 - y0) * 1.45);
    return {
      center: this.place({ x: (x0 + x1) / 2, y: (y0 + y1) / 2 }, 0),
      zoom: Math.max(1, this.terrain.span / size),
    };
  }

  /** 道路を出すかを変える。 */
  showRoads(visible: boolean) {
    this.roads.group.visible = visible;
  }

  /** 線の太さを変える。 */
  setWidths(widths: Widths) {
    for (const { path, radius, kind, geometry } of this.lines) {
      if (widths[kind] === this.widths[kind]) continue;
      geometry.setAttribute('position', tubePositions(path, radius * widths[kind]));
    }
    for (const { mesh } of this.stays) mesh.scale.setScalar(Math.max(1, widths.run));
    this.widths = { ...widths };
  }

  /** その時刻(UNIX 秒)の太陽の方位から照らす。2 次元の図の雪面も変わる。 */
  light(time: number, force = false) {
    const { log } = this;
    const azimuth = sunAzimuth(time, log.lat0, log.lon0);
    if (!force && Math.abs(azimuth - this.azimuth) < LIGHT_STEP) return;
    this.art.light(azimuth);
    this.snow.needsUpdate = true;
    // 木はどれも同じ形を使っているので、形を回せば、すべての木の陰影が変わる。
    this.trees.geometry.rotateY(this.azimuth - azimuth);
    this.azimuth = azimuth;
  }

  /** 地面を置き、雪面の絵を貼る。 */
  private addGround(art: HTMLCanvasElement) {
    const t = this.terrain;
    const { nx, ny } = t;
    const ground = new PlaneGeometry(t.x1 - t.x0, t.y1 - t.y0, nx - 1, ny - 1);
    const v = ground.attributes.position;
    for (let j = 0, n = 0; j < ny; j++) {
      for (let i = 0; i < nx; i++, n++) {
        v.setXYZ(
          n,
          t.x0 + ((t.x1 - t.x0) * i) / (nx - 1),
          (t.h[n] - t.lowest) * EXAGGERATION,
          -(t.y1 - ((t.y1 - t.y0) * j) / (ny - 1))
        );
      }
    }
    const map = new CanvasTexture(art);
    map.anisotropy = 8;
    this.scene.add(new Mesh(ground, flat({ map })));

    // 切り口の側面
    const bottom = -t.span * 0.055;
    const wall = (ids: number[], color: string) => {
      const position: number[] = [];
      const index: number[] = [];
      ids.forEach((n, k) => {
        position.push(v.getX(n), v.getY(n), v.getZ(n), v.getX(n), bottom, v.getZ(n));
        if (k) index.push(2 * k - 2, 2 * k - 1, 2 * k, 2 * k - 1, 2 * k + 1, 2 * k);
      });
      const g = new BufferGeometry();
      g.setAttribute('position', new Float32BufferAttribute(position, 3));
      g.setIndex(index);
      this.scene.add(new Mesh(g, flat({ color, side: DoubleSide })));
    };
    const cols = [...Array(nx).keys()];
    const rows = [...Array(ny).keys()];
    wall(cols, '#5673cf');
    wall(
      cols.map((i) => (ny - 1) * nx + i),
      '#7f9ae6'
    );
    wall(
      rows.map((j) => j * nx),
      '#5673cf'
    );
    wall(
      rows.map((j) => j * nx + nx - 1),
      '#a9c0fb'
    );

    return map;
  }

  private addTracks(thick: number) {
    const { points, rides, groups, extra, stays } = this.log;
    const isRide = (p: PlotPoint) => p.k === Kind.lift || p.k === Kind.down;
    const path = points.map((p) => this.place(p, isRide(p) ? 15 : 5));
    const add = (
      a: number,
      b: number,
      group: number,
      kind: keyof Widths,
      size: number,
      color: (i: number) => string
    ) => {
      if (b <= a) return;
      const line = path.slice(a, b + 1);
      const radius = size * thick;
      const geometry = tube(line, radius, color);
      const solid = new Mesh(geometry, flat({ vertexColors: true, side: DoubleSide }));
      // 山の裏の部分を薄く透かす。起伏に浅く埋まった部分は、途切れて見えないように、そのまま見せる。
      const through = flat({ vertexColors: true, side: DoubleSide });
      this.ghost.apply(through, { value: this.ghost.cell * 3 }, true);
      const ghost = new Mesh(geometry, through);
      ghost.renderOrder = 2;
      this.scene.add(solid, ghost);
      this.lines.push({ a, b, group, geometry, meshes: [solid, ghost], path: line, radius, kind });
    };
    const addRun = (a: number, b: number, group: number) =>
      add(a, b, group, 'run', 5, (i) =>
        points[Math.min(a + i, b - 1)].v >= FAST ? COLOR.fast : COLOR.run
      );

    for (const s of walkSpans(this.log)) add(s.a, s.b, s.group, 'run', 2.4, () => COLOR.walk);
    for (const r of rides) add(r.a, r.b, r.group, 'lift', 2.6, () => COLOR.lift);
    groups.forEach((g, i) => g.parts.forEach((p) => addRun(p.a, p.b, i + 1)));
    for (const p of extra) addRun(p.a, p.b, 0);
    for (const { index } of stays) {
      const mesh = new Mesh(
        new SphereGeometry(7 * thick, 16, 12),
        flat({ color: COLOR.walk, transparent: true, opacity: STAY_ALPHA, depthWrite: false })
      );
      mesh.position.copy(this.place(points[index], 6));
      this.scene.add(mesh);
      this.stays.push({ mesh, index });
    }
  }

  /** 索と支柱と乗り場。支柱は装飾で、実際の位置ではない。 */
  private addLift([a, b]: [Place, Place], big: number, ridden: boolean) {
    const color = ridden ? COLOR.tower : COLOR.otherTower;
    const count = Math.max(3, Math.round(Math.hypot(a.x - b.x, a.y - b.y) / 85));
    const cable: Vector3[] = [];
    for (let k = 0; k <= count; k++) {
      const f = k / count;
      const top = this.place({ x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f }, 15);
      cable.push(top);
      const tower = new Mesh(new CylinderGeometry(1.4 * big, 2 * big, 17, 5), flat({ color }));
      tower.position.copy(top).y -= 8;
      this.scene.add(tower);
    }
    this.scene.add(
      new Mesh(
        tube(cable, 1.1 * big, () => color),
        flat({ vertexColors: true, side: DoubleSide })
      )
    );
    if (!ridden) return;
    for (const end of [cable[0], cable[count]]) {
      const station = new Mesh(
        new BoxGeometry(20 * big, 13 * big, 14 * big),
        flat({ color: COLOR.otherTower })
      );
      station.position.copy(end).y -= 8;
      // 長い辺を、リフトの線の向きに揃える。
      station.rotation.y = Math.atan2(b.y - a.y, b.x - a.x);
      this.scene.add(station);
    }
  }

  /** 再生中の現在位置 */
  headPosition(head: Head) {
    return this.place(head, 10);
  }

  /** points[index] の上に立てるラベルの位置 */
  labelPosition(index: number) {
    return this.place(this.log.points[index], 48 * this.big);
  }

  /** points[index] の、軌跡の線の高さ */
  trackPosition(index: number) {
    return this.place(this.log.points[index], 15);
  }

  /** 名前が指すもののほとんどが、今のカメラから見て山の裏にある。 */
  isBehind(spots: Vector3[]) {
    return this.sight.behind(spots, this.camera.position);
  }

  /** 拡大の上限。広い範囲ほど大きく拡大できる。 */
  get maxZoom() {
    return Math.max(6, this.terrain.span / 500);
  }

  resize(width: number, height: number) {
    this.width = width;
    this.height = height;
    this.renderer.setSize(width, height, false);
  }

  /** 再生した所までの軌跡を見せる。 */
  private showTracks({ head, full, group }: Pick<Frame, 'head' | 'full' | 'group'>) {
    for (const { a, b, group: g, geometry, meshes } of this.lines) {
      const shown = full ? b - a : Math.max(0, Math.min(b - a, head.index - a));
      geometry.setDrawRange(0, shown * TUBE_INDICES);
      for (const m of meshes) m.visible = !group || g === group;
    }
    for (const { mesh, index } of this.stays)
      mesh.visible = !group && (full || head.index >= index);
  }

  render(frame: Frame) {
    if (!this.width || !this.height) return;
    this.showTracks(frame);
    const { head, full, group, follow, rate, travel, smooth, view } = frame;
    if (!travel) this.departure = null;
    const { span } = this.terrain;
    const focus = group ? this.focus[group - 1] : undefined;
    /** 現在位置を追うときの拡大率 */
    const near = Math.max(1.6, span / 1100);
    const goal = follow
      ? { center: this.headPosition(head), zoom: near }
      : (focus ?? { center: this.middle, zoom: 1 });
    // 途中で一時停止したときは、カメラを今の場所に留める。
    if (travel && smooth) {
      this.departure ??= { center: this.target.clone(), zoom: this.targetZoom };
      const { center, zoom } = this.departure;
      const arrival = this.headPosition(head);
      // 見る人が拡大していても、両方の場所が見えるまで引く。
      const wide = Math.max(0.7, span / (center.distanceTo(arrival) * 1.9)) / view.zoom;
      const camera = travelCamera(travel.progress, { from: zoom, wide, to: near });
      this.target.lerpVectors(center, arrival, camera.shift);
      this.targetZoom = camera.zoom;
    } else if (follow || full || !smooth) {
      // 速く再生するときは、現在位置が画面の外に出ないように、その分だけ速く追う。
      const f = follow && smooth ? 1 - 0.95 ** Math.max(1, rate / 100) : 1;
      this.target.lerp(goal.center, f);
      this.targetZoom += (goal.zoom - this.targetZoom) * f;
    }

    const aspect = this.width / this.height;
    const wide = this.log.kind === 'trip' && !group ? 1.75 : 2.25;
    const distance =
      (span * (aspect < 1.25 ? 2.7 / aspect ** 0.86 : wide)) / (view.zoom * this.targetZoom);
    // 下に重なる再生の操作を避けて、少し上に寄せる。
    this.draw(view.yaw, view.pitch, distance, BAR / 2);
  }

  /** 決めた位置のカメラで描く。画面の操作とは別に、動画を書き出すときに使う。lift は、図を上に寄せる量(px)。 */
  shoot(head: Head, full: boolean, { center, yaw, pitch, radius }: Shot, lift: number) {
    this.showTracks({ head, full, group: 0 });
    const { x, y, z } = center;
    this.target.set(x, (z - this.terrain.lowest) * EXAGGERATION, -y);
    const vertical = (this.camera.fov * Math.PI) / 360;
    const horizontal = Math.atan(Math.tan(vertical) * (this.width / this.height));
    this.draw(yaw, pitch, radius / Math.sin(Math.min(vertical, horizontal)), lift);
  }

  /** 中央の場所から distance だけ離れたカメラで描く。lift は、図を上に寄せる量(px)。 */
  private draw(yaw: number, pitch: number, distance: number, lift: number) {
    const { camera, target } = this;
    camera.aspect = this.width / this.height;
    camera.near = Math.max(1, distance * 0.05);
    camera.far = distance + this.terrain.span * 3;
    camera.position.set(
      target.x + Math.sin(yaw) * Math.cos(pitch) * distance,
      target.y + Math.sin(pitch) * distance,
      target.z + Math.cos(yaw) * Math.cos(pitch) * distance
    );
    camera.lookAt(target);
    camera.setViewOffset(this.width, this.height, 0, lift, this.width, this.height);
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
    this.roads.update(this.toMeters(1));
    this.renderer.render(this.scene, camera);
  }

  /**
   * 描いたばかりの地図に、夜の暗さ(0〜1)と名前を重ねる。名前は、山の裏になった部分だけを透かす。
   * カメラの位置を使うので、render か shoot のすぐ後に呼ぶ。
   */
  drawLabels(labels: Label[], night: number) {
    if (!this.width || !this.height) return;
    const { camera, width, height } = this;
    const clearance = (label: Label) => this.sight.clearance(label.tag.position, camera.position);
    this.labels.draw(camera, { width, height }, labels, night, clearance);
  }

  /** 書体を読み込んだ後に、名前を描き直させる。 */
  refreshLabels() {
    this.labels.clear();
  }

  /** 画面上の長さ(px)を、地上の長さ(m)に直す。遠近があるので、図の中央での目安になる。 */
  toMeters(pixels: number) {
    const { fov, position } = this.camera;
    const visible = 2 * Math.tan((fov * Math.PI) / 360) * position.distanceTo(this.target);
    return (pixels / this.height) * visible;
  }

  /** 画面上の位置(px)。画面の外にもなる。カメラの後ろなら null。 */
  project(position: Vector3): { x: number; y: number } | null {
    const s = position.clone().project(this.camera);
    if (Math.abs(s.z) > 1) return null;
    return { x: ((s.x + 1) / 2) * this.width, y: ((1 - s.y) / 2) * this.height };
  }

  dispose() {
    this.labels.dispose();
    this.ghost.dispose();
    this.scene.traverse((o: Object3D) => {
      if (!(o instanceof Mesh)) return;
      o.geometry.dispose();
      if (o.material instanceof Material) {
        if (o.material instanceof MeshBasicMaterial) o.material.map?.dispose();
        o.material.dispose();
      }
    });
  }
}

export function createRenderer(
  canvas: HTMLCanvasElement,
  ratio = Math.min(2, devicePixelRatio || 1)
) {
  const renderer = new WebGLRenderer({ canvas, antialias: true, alpha: true });
  renderer.outputColorSpace = LinearSRGBColorSpace;
  renderer.setPixelRatio(ratio);
  return renderer;
}

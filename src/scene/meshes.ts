import {
  BufferGeometry,
  Color,
  DoubleSide,
  Float32BufferAttribute,
  InstancedMesh,
  Matrix4,
  MeshBasicMaterial,
  Vector3,
} from 'three';

/** 管の断面の角の数 */
const SIDES = 6;
/** 管の 1 区間あたりの頂点の添字の数。途中まで描くときに使う。 */
export const TUBE_INDICES = SIDES * 6;

/** 点の列に沿った管。色は点ごとに決める。 */
export function tube(points: Vector3[], radius: number, color: (i: number) => string) {
  const colors: number[] = [];
  const index: number[] = [];
  const c = new Color();
  points.forEach((_, i) => {
    c.set(color(i));
    for (let k = 0; k < SIDES; k++) {
      colors.push(c.r, c.g, c.b);
      if (!i) continue;
      const a = (i - 1) * SIDES + k;
      const b = (i - 1) * SIDES + ((k + 1) % SIDES);
      index.push(a, b, a + SIDES, b, b + SIDES, a + SIDES);
    }
  });
  const g = new BufferGeometry();
  g.setAttribute('position', tubePositions(points, radius));
  g.setAttribute('color', new Float32BufferAttribute(colors, 3));
  g.setIndex(index);
  return g;
}

/** 管の表面の頂点。太さを変えるときは、これだけを作り直す。 */
export function tubePositions(points: Vector3[], radius: number) {
  const position: number[] = [];
  const dir = new Vector3();
  const side = new Vector3();
  const up = new Vector3();
  points.forEach((p, i) => {
    dir.copy(points[Math.min(i + 1, points.length - 1)]).sub(points[Math.max(i - 1, 0)]);
    if (dir.lengthSq() < 1e-6) dir.set(1, 0, 0);
    dir.normalize();
    side.set(-dir.z, 0, dir.x);
    if (side.lengthSq() < 1e-6) side.set(1, 0, 0);
    side.normalize();
    up.copy(side).cross(dir);
    for (let k = 0; k < SIDES; k++) {
      const angle = (k / SIDES) * Math.PI * 2;
      const s = Math.cos(angle) * radius;
      const u = Math.sin(angle) * radius;
      position.push(
        p.x + side.x * s + up.x * u,
        p.y + side.y * s + up.y * u,
        p.z + side.z * s + up.z * u
      );
    }
  });
  return new Float32BufferAttribute(position, 3);
}

/** 東(+x)から照らした木 */
function treeGeometry() {
  const position: number[] = [];
  const colors: number[] = [];
  const cone = (radius: number, height: number, base: number, lit: string, dark: string) => {
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      const b = ((i + 1) / 6) * Math.PI * 2;
      position.push(0, base + height, 0);
      position.push(Math.cos(b) * radius, base, Math.sin(b) * radius);
      position.push(Math.cos(a) * radius, base, Math.sin(a) * radius);
      const c = new Color(dark).lerp(new Color(lit), 0.5 + 0.5 * Math.cos((a + b) / 2));
      for (let k = 0; k < 3; k++) colors.push(c.r, c.g, c.b);
    }
  };
  cone(5.2, 17, 0, '#2f6470', '#17385c');
  cone(3.1, 10.5, 8.5, '#ffffff', '#a9bff2'); // 積もった雪
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(position, 3));
  g.setAttribute('color', new Float32BufferAttribute(colors, 3));
  return g;
}

export function forest(places: Vector3[], scale: number) {
  const mesh = new InstancedMesh(
    treeGeometry(),
    new MeshBasicMaterial({ vertexColors: true, side: DoubleSide }),
    places.length
  );
  const m = new Matrix4();
  places.forEach((p, i) => {
    const s = (0.75 + ((i * 7919) % 100) / 160) * scale;
    m.makeScale(s, s, s).setPosition(p);
    mesh.setMatrixAt(i, m);
  });
  mesh.frustumCulled = false;
  return mesh;
}

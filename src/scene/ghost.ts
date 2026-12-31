import {
  ClampToEdgeWrapping,
  DataTexture,
  DataUtils,
  HalfFloatType,
  LinearFilter,
  type MeshBasicMaterial,
  RedFormat,
  Vector4,
} from 'three';
import type { Terrain } from '@/terrain/terrain.ts';
import { EXAGGERATION } from './style.ts';

/** 山の裏になった部分の不透明度 */
const GHOST = 0.05;

/**
 * 山の裏にある部分を透かす。山に埋まっているだけの部分は透かさない。
 * 描く点からカメラへ向かって地形の高さを調べ、いったん地上に出た後で、また山に当たったら裏とみなす。
 */
export class Ghost {
  private readonly heights: DataTexture;
  private readonly shared: Record<string, { value: unknown }>;
  /** 地形の格子の間隔(m) */
  readonly cell: number;

  constructor({ x0, x1, y0, y1, nx, ny, h, lowest }: Terrain) {
    const values = new Uint16Array(h.length);
    let top = 0;
    h.forEach((v, i) => {
      const up = (v - lowest) * EXAGGERATION;
      top = Math.max(top, up);
      values[i] = DataUtils.toHalfFloat(up);
    });
    // 32 bit の浮動小数では、補間して読めない端末がある。
    this.heights = new DataTexture(values, nx, ny, RedFormat, HalfFloatType);
    this.heights.minFilter = this.heights.magFilter = LinearFilter;
    this.heights.wrapS = this.heights.wrapT = ClampToEdgeWrapping;
    this.heights.needsUpdate = true;
    this.cell = (x1 - x0) / (nx - 1);
    this.shared = {
      ghostHeights: { value: this.heights },
      // 立体の座標では、z は南が正。
      ghostArea: { value: new Vector4(x0, -y1, x1 - x0, y1 - y0) },
      ghostGrid: { value: new Vector4(nx, ny, this.cell, top) },
      // 小さな起伏に遮られても、裏とはみなさない。
      ghostSlack: { value: Math.max(8, this.cell * 0.15) },
    };
  }

  /**
   * material を、奥行きによらず描き、裏の部分だけを透かすものにする。
   * reach は、地面の中をこの距離(m)まで進んで地上に出れば、埋まっているだけとみなす長さ。
   * buriedOnly なら、地上にある部分は常に薄くする(奥行きを使って描いたものに重ねるとき)。
   */
  apply(material: MeshBasicMaterial, reach: { value: number }, buriedOnly = false) {
    material.transparent = true;
    material.depthTest = material.depthWrite = false;
    material.customProgramCacheKey = () => `ghost ${buriedOnly}`;
    material.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, this.shared, { ghostReach: reach });
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vGhost;')
        .replace(
          '#include <project_vertex>',
          '#include <project_vertex>\nvGhost = (modelMatrix * vec4(transformed, 1.0)).xyz;'
        );
      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <common>',
          `#include <common>
          varying vec3 vGhost;
          uniform sampler2D ghostHeights;
          uniform vec4 ghostArea;
          uniform vec4 ghostGrid;
          uniform float ghostSlack;
          uniform float ghostReach;
          bool ghostSeen() {
            vec3 ray = cameraPosition - vGhost;
            float far = length(ray);
            ray /= far;
            float pace = ghostGrid.z / max(length(ray.xz), 0.2);
            bool above = false;
            for (int i = 0; i < 400; i++) {
              float d = float(i) * pace;
              if (d > far) break;
              vec3 p = vGhost + ray * d;
              vec2 f = (p.xz - ghostArea.xy) / ghostArea.zw;
              if (p.y > ghostGrid.w || f != clamp(f, 0.0, 1.0)) break;
              float over = texture2D(ghostHeights, (f * (ghostGrid.xy - 1.0) + 0.5) / ghostGrid.xy).r - p.y;
              if (above) {
                if (over > ghostSlack) return false;
              } else if (over <= 0.0) {
                ${buriedOnly ? 'if (i == 0) return false;' : ''}
                above = true;
              } else if (d > ghostReach) return false;
            }
            return ${buriedOnly ? 'above' : 'true'};
          }`
        )
        .replace(
          '#include <opaque_fragment>',
          `diffuseColor.a *= ghostSeen() ? 1.0 : ${GHOST.toFixed(3)};\n#include <opaque_fragment>`
        );
    };
  }

  dispose() {
    this.heights.dispose();
  }
}

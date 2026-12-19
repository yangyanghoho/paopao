// 模型加载 + 亮面塑料材质（蛋仔风：柔和的环境反射 + 边缘高光）
import * as THREE from "three";
import { GLTFLoader } from "./vendor/addons/loaders/GLTFLoader.js";

export const MODELS = {
  blaster: ["blaster-a", "blaster-j", "blaster-b", "blaster-o", "blaster-d", "smoke"],
  platformer: [
    "block-grass-large", "block-grass-low-large", "block-grass-large-tall",
    "tree", "tree-pine", "flowers", "flowers-tall", "mushrooms", "plant", "grass", "rocks", "stones",
    "crate", "crate-strong", "barrel", "pipe", "spring", "heart", "star",
  ],
};

export const RIM = { value: new THREE.Color(0xffe6f6) };   // 边缘高光颜色（随昼夜变化）
export const RIM_K = { value: 0.3 };

// 塑料玩具质感：低粗糙度 + 环境反射；边缘额外加一圈柔光，让圆形物体更“鼓”
export function plastic(params = {}) {
  const m = new THREE.MeshStandardMaterial({ roughness: 0.38, metalness: 0, envMapIntensity: 0.75, ...params });
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uRim = RIM; sh.uniforms.uRimK = RIM_K;
    sh.fragmentShader = sh.fragmentShader
      .replace("void main() {", "uniform vec3 uRim; uniform float uRimK;\nvoid main() {")
      .replace("#include <opaque_fragment>",
        "float rimF = 1.0 - clamp(dot(normalize(vViewPosition), normal), 0.0, 1.0);\noutgoingLight += uRim * pow(rimF, 3.0) * uRimK;\n#include <opaque_fragment>");
  };
  m.customProgramCacheKey = () => "plastic-rim";
  return m;
}
export const toon = plastic;   // 旧名字

// 地块用：不贴图，按顶点颜色上色（顶面一种颜色、侧面一种颜色，像蛋仔岛的糖果积木）
export const blockMat = plastic({ vertexColors: true, roughness: 0.42 });

export async function loadAll(onProgress) {
  const loader = new GLTFLoader();
  const out = {};
  const list = Object.entries(MODELS).flatMap(([kit, names]) => names.map((n) => [kit, n]));
  let done = 0;
  const kitMat = {};   // 同一套模型共用一张贴图，统一成一个材质（静态场景才能合并成一次绘制）
  await Promise.all(list.map(async ([kit, n]) => {
    const g = await loader.loadAsync(`models/${kit}/${n}.glb`);
    g.scene.traverse((o) => {
      if (!o.isMesh) return;
      const src = o.material;
      if (src.map) {
        if (!kitMat[kit]) { src.map.anisotropy = 4; kitMat[kit] = plastic({ map: src.map, roughness: kit === "blaster" ? 0.28 : 0.4 }); }
        o.material = kitMat[kit];
      } else o.material = plastic({ color: src.color });
      o.castShadow = o.receiveShadow = false;
    });
    out[n] = g;
    onProgress?.(++done / list.length);
  }));
  out.kitMat = kitMat;
  return out;
}

// 把一个模型的所有网格按世界变换合进几何体列表（静态场景合并用）
// tint = { top, side, cut }：给地块按高度上两种颜色，并改用 blockMat
export function collectGeometry(root, matrix, into, tint = null) {
  root.updateMatrixWorld(true);
  root.traverse((o) => {
    if (!o.isMesh) return;
    let g = o.geometry.clone();
    for (const k of Object.keys(g.attributes)) if (!["position", "normal", "uv"].includes(k)) g.deleteAttribute(k);
    if (g.index) g = g.toNonIndexed();
    let mat = o.material;
    if (tint) {
      // 先在模型自身坐标里按高度分色：顶面往下 cut 米以内是“奶油顶”
      const p = g.attributes.position, n = g.attributes.normal, col = new Float32Array(p.count * 3);
      let maxY = -1e9; for (let k = 0; k < p.count; k++) maxY = Math.max(maxY, p.getY(k));
      for (let k = 0; k < p.count; k++) {
        const c = p.getY(k) > maxY - tint.cut || n.getY(k) > 0.6 ? tint.top : tint.side;
        col[k * 3] = c.r; col[k * 3 + 1] = c.g; col[k * 3 + 2] = c.b;
      }
      g.setAttribute("color", new THREE.BufferAttribute(col, 3));
      mat = blockMat;
    }
    g.applyMatrix4(new THREE.Matrix4().multiplyMatrices(matrix, o.matrixWorld));
    const key = mat.uuid;
    (into[key] ||= { mat, geos: [] }).geos.push(g);
  });
}

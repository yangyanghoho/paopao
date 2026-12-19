// 关卡：高度网格 + 道具碰撞柱 + 寻路流场。目前两张地图：糖果岛、云朵糖果城
import * as THREE from "three";
import { mergeGeometries } from "./vendor/addons/utils/BufferGeometryUtils.js";
import { collectGeometry, plastic } from "./assets.js";

export const N = 24, CELL = 2, HALF = (N * CELL) / 2;   // 24×24 格，每格 2 米，场地 48 米见方
export const STEP = 0.55;                                 // 能直接走上去的台阶高度
const U = 0.5;                                            // 高度单位：0.5 米
const VOID = -1;                                          // 空格子：下面是云海，会掉下去

export function cellCenter(i, j) { return [(i + 0.5) * CELL - HALF, (j + 0.5) * CELL - HALF]; }
export function toCell(x, z) { return [Math.floor((x + HALF) / CELL), Math.floor((z + HALF) / CELL)]; }

// 用代码摆地形，避免手写地图时数错格子
function grid(fill) {
  const h = Array.from({ length: N }, () => new Array(N).fill(fill));
  const rect = (x, z, w, d, v) => { for (let i = x; i < x + w; i++) for (let j = z; j < z + d; j++) h[i][j] = v; };
  const mirror = (x, z, w, d, v) => { rect(x, z, w, d, v); rect(N - x - w, z, w, d, v); };
  // 四个方向对称：以场地中心为轴
  const quad = (x, z, w, d, v) => { rect(x, z, w, d, v); rect(N - x - w, z, w, d, v); rect(x, N - z - d, w, d, v); rect(N - x - w, N - z - d, w, d, v); };
  return { h, rect, mirror, quad };
}

/* ================= 地图 1：糖果岛 ================= */
const ISLAND = {
  id: "island", name: "糖果岛", desc: "围墙里的糖果积木广场", ground: "plane", outer: "ring",
  heights() {
    const { h, rect, mirror } = grid(0);
    for (let i = 0; i < N; i++) { h[i][0] = h[i][N - 1] = h[0][i] = h[N - 1][i] = 4; }   // 围墙 2 米
    rect(10, 10, 4, 4, 2);                                   // 中央高台 1 米
    for (const [x, z] of [[11, 9], [12, 9], [11, 14], [12, 14], [9, 11], [9, 12], [14, 11], [14, 12]]) h[x][z] = 1;  // 台阶 0.5 米
    mirror(3, 8, 3, 8, 2);                                   // 东西两侧长台
    for (const [x, z] of [[6, 10], [6, 13], [4, 7], [4, 16]]) { h[x][z] = 1; h[N - 1 - x][z] = 1; }
    rect(11, 3, 2, 2, 4);                                    // 北边瞭望台 2 米，只能靠弹簧或木箱跳上去
    mirror(6, 18, 3, 1, 2);                                  // 南边矮墙掩体
    rect(11, 19, 2, 1, 1);
    return { h, bridge: new Set() };
  },
  palette(i, j, h) { return h === 1 ? "step" : h === 2 ? "plat" : i >= 11 && i <= 12 && j >= 3 && j <= 4 ? "tower" : "wall"; },
  props: [
    ["pipe", 2, 2], ["pipe", 21, 2], ["pipe", 2, 21], ["pipe", 21, 21],
    ["tree", 6, 3, 0.3, 0.2], ["tree", 17, 3, -0.3, 0.2], ["pine", 3, 5], ["pine", 20, 5], ["tree", 8, 21, 0, -0.2], ["tree", 15, 21],
    ["pine", 2, 12, 0.4, 0], ["pine", 21, 11, -0.4, 0],
    ["crate", 8, 7, 0, 0, 0.2], ["crate", 15, 7, 0, 0, -0.3], ["crate", 8, 16, 0, 0, 0.5], ["crate", 15, 16, 0, 0, -0.1],
    ["crate", 10, 4, 0.2, 0, 0], ["crateS", 12, 12, -0.4, -0.4, 0.3],
    ["barrel", 7, 12], ["barrel", 16, 11], ["barrel", 12, 20, 0.5, 0], ["barrel", 5, 20], ["barrel", 18, 3],
    ["rocks", 13, 21], ["rocks", 2, 16], ["rocks", 21, 8], ["rocks", 17, 18],
    ["spring", 13, 5, 0.2, 0], ["spring", 4, 11],
  ],
  spawn: [12, 17], bossDrop: [12, 7],
  home: { look: [0, 1.6, 0], r: 15, y: 7.5, eggs: [[-1.9, 1, 1.2], [0, 1, 1.6], [1.9, 1, 1.1], [0.4, 1, -2.4], [-2.6, 1, -1.6]] },
};

/* ================= 地图 2：云朵糖果城 =================
   飘在云上的一圈浮岛：中央城堡岛 + 东南西北四座小岛 + 四角的出生岛，用糖果桥连起来。
   边缘没有围墙，被撞下去会掉进云海（扣血回到出生点）；坏蛋仔被口香糖炮炸下去直接算击败。 */
const SKY = {
  id: "sky", name: "云朵糖果城", desc: "飘在云上的城堡浮岛，小心别掉下去", ground: "blocks", outer: "clouds", hasVoid: true,
  heights() {
    const { h, rect, quad } = grid(VOID);
    const bridge = new Set();
    const br = (x, z, w, d) => { for (let i = x; i < x + w; i++) for (let j = z; j < z + d; j++) { h[i][j] = 0; bridge.add(i * N + j); } };
    const brQuad = (x, z, w, d) => { br(x, z, w, d); br(N - x - w, z, w, d); br(x, N - z - d, w, d); br(N - x - w, N - z - d, w, d); };
    rect(7, 7, 10, 10, 0);                                   // 中央城堡岛 20×20 米
    rect(9, 1, 6, 4, 0); rect(9, 19, 6, 4, 0);               // 南北小岛
    rect(1, 9, 4, 6, 0); rect(19, 9, 4, 6, 0);               // 东西小岛
    quad(1, 1, 4, 4, 0);                                     // 四角出生岛
    br(11, 5, 2, 2); br(11, 17, 2, 2); br(5, 11, 2, 2); br(17, 11, 2, 2);   // 中央 ↔ 四边
    brQuad(5, 2, 4, 2); brQuad(2, 5, 2, 4);                  // 四角 ↔ 四边
    // 城堡：中央主塔 2 米（靠弹簧上去），四角小塔，边上一圈垛口（1 米，可以当掩体，也能跳上去）
    rect(11, 11, 2, 2, 4);
    for (const [x, z] of [[7, 7], [16, 7], [7, 16], [16, 16]]) h[x][z] = 4;
    for (let k = 8; k <= 15; k += 2) { if (k === 11 || k === 12) continue; h[k][7] = h[k][16] = h[7][k] = h[16][k] = 2; }
    // 中央岛上四块 1 米高台 + 台阶
    quad(9, 9, 1, 1, 2);
    for (const [x, z] of [[9, 10], [10, 9]]) { h[x][z] = 1; h[N - 1 - x][z] = 1; h[x][N - 1 - z] = 1; h[N - 1 - x][N - 1 - z] = 1; }
    // 南北小岛中间的 0.5 米台子
    rect(11, 2, 2, 1, 1); rect(11, 21, 2, 1, 1);
    return { h, bridge };
  },
  palette(i, j, h, isBridge) {
    if (isBridge) return "bridge";
    if (h === 4) return i >= 11 && i <= 12 && j >= 11 && j <= 12 ? "keep" : "turret";
    if (h === 2) return (i === 7 || i === 16 || j === 7 || j === 16) ? "merlon" : "plat";
    if (h === 1) return "step";
    return "floor";
  },
  props: [
    ["pipe", 2, 2], ["pipe", 21, 2], ["pipe", 2, 21], ["pipe", 21, 21],
    ["tree", 10, 2, 0.4, 0.3], ["tree", 13, 21, -0.3, -0.2], ["pine", 2, 10], ["pine", 21, 13], ["tree", 4, 4, 0.5, 0.5], ["tree", 19, 19, -0.5, -0.5],
    ["crate", 10, 13, 0.3, 0.3, 0.3], ["crate", 13, 10, -0.3, -0.3, -0.2], ["crateS", 9, 14, 0, 0, 0.4], ["crateS", 14, 9, 0, 0, 0.1],
    ["barrel", 13, 13, 0.2, 0.2], ["barrel", 3, 12], ["barrel", 20, 11], ["barrel", 12, 3, 0.5, 0], ["rocks", 1, 4, 0.3, 0], ["rocks", 22, 19, -0.3, 0],
    ["spring", 12, 9, 0, 0.3], ["spring", 12, 14, 0, -0.3], ["spring", 2, 13], ["spring", 21, 10],
  ],
  spawn: [12, 15], bossDrop: [12, 9],
  sky: { top: "#4aa2ff", mid: "#a8dcff", hor: "#ffe6f4", fog: "#ffe1f1", fogNear: 70, fogFar: 260 },
  home: { look: [0, 1.2, 2], r: 19, y: 9, eggs: [[-2.4, 0, 4.4], [0, 0, 5.2], [2.4, 0, 4.4], [3.9, 0, 6.6], [-3.9, 0, 6.6]] },
};
export const LEVELS = { island: ISLAND, sky: SKY };

const PROP_DEF = {
  pipe:   { m: "pipe", s: 2.0, r: 1.0, top: 9, box: true, nav: true },
  tree:   { m: "tree", s: 2.1, r: 0.85, top: 9, nav: true },
  pine:   { m: "tree-pine", s: 2.0, r: 0.8, top: 9, nav: true },
  crate:  { m: "crate", s: 2.4, r: 0.6, top: 1.2, box: true, nav: true },
  crateS: { m: "crate-strong", s: 1.6, r: 0.4, top: 0.8, box: true },
  barrel: { m: "barrel", s: 2.2, r: 0.55, top: 1.05, nav: true },
  rocks:  { m: "rocks", s: 2.4, r: 0.75, top: 0.95, nav: true },
  spring: { m: "spring", s: 1.6, r: 0, top: 0, spring: true },
};

// 蛋仔风配色：每种地块一套“顶面 / 侧面”颜色
const C2 = (a, b) => [new THREE.Color(a), new THREE.Color(b)];
const PAL = {
  ring: C2("#9ef0cf", "#ffe3cc"), step: C2("#8fd4ff", "#f4f0ff"), plat: C2("#ffe27a", "#ffc2a8"), wall: C2("#ff9fd0", "#c9b6ff"), tower: C2("#8fd4ff", "#a9c4ff"),
  // 云朵糖果城
  floor: C2("#ffd3e8", "#ff9fcb"), bridge: C2("#fff2a8", "#ffffff"), keep: C2("#ff9fd0", "#fff0f8"), turret: C2("#b9a6ff", "#f2edff"),
  merlon: C2("#ffffff", "#ffb8da"), under: C2("#cdbdff", "#b7a3fb"), under2: C2("#b7a3fb", "#a28cf5"),
};

export function buildLevel(A, scene, { id = "island", seed = 7, shadows = false } = {}) {
  const def = LEVELS[id] || ISLAND;
  const { h: H, bridge } = def.heights();
  const outside = def.hasVoid ? -60 : 99;   // 场地外：浮岛关是空的，糖果岛是墙
  const top = (i, j) => (i < 0 || j < 0 || i >= N || j >= N ? outside : H[i][j] === VOID ? -60 : H[i][j] * U);
  const groups = {};
  const put = (name, x, y, z, s = 1, ry = 0, tint = null) => {
    const m = new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), ry), new THREE.Vector3(s, s, s));
    collectGeometry(A[name].scene, m, groups, tint);
  };
  let rs = seed;
  const rnd = () => ((rs = (rs * 16807) % 2147483647) / 2147483647);
  const tint = (pal, cut = 0.14) => { const k = 0.95 + rnd() * 0.08; return { top: pal[0].clone().multiplyScalar(k), side: pal[1].clone().multiplyScalar(k), cut }; };
  const ry = () => Math.floor(rnd() * 4) * Math.PI / 2;
  const root = new THREE.Group();
  const animated = [];   // 需要每帧动一动的装饰（气球）

  /* ---------- 地块 ---------- */
  let groundMesh = null;
  const isVoid = (i, j) => i < 0 || j < 0 || i >= N || j >= N || H[i][j] === VOID;
  for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) {
    const [x, z] = cellCenter(i, j), h = H[i][j];
    if (h === VOID) continue;
    const isB = bridge.has(i * N + j), pal = PAL[def.palette(i, j, h, isB)];
    if (def.ground === "blocks") {
      if (isB) put("block-grass-low-large", x, -0.5, z, 1, ry(), tint(pal, 0.1));    // 桥：薄薄一层
      else {
        if (h === 0) put("block-grass-large", x, -1, z, 1, ry(), tint(pal));
        else put("block-grass-large", x, -1, z, 1, ry(), tint(PAL.floor));
        // 浮岛底部：往下挂一块，边缘再挂一块小的，看起来像一团糖果云石
        const edge = isVoid(i - 1, j) || isVoid(i + 1, j) || isVoid(i, j - 1) || isVoid(i, j + 1);
        put("block-grass-large-tall", x, -3, z, 0.98, ry(), tint(PAL.under, 0.05));
        if (!edge || rnd() < 0.5) put("block-grass-large-tall", x, -4.6 - rnd() * 0.6, z, 0.7 + rnd() * 0.15, ry(), tint(PAL.under2, 0.05));
      }
    } else if (h === 0) continue;   // 平地用一整块地砖面
    if (h === 1) put("block-grass-low-large", x, 0, z, 1, ry(), tint(pal, 0.1));
    else if (h === 2) put("block-grass-large", x, 0, z, 1, ry(), tint(pal));
    else if (h === 4) put("block-grass-large-tall", x, 0, z, 1, ry(), tint(pal));
  }
  if (def.ground === "plane") {
    // 地面：圆角地砖图案（每格 2 米一块砖）
    const c = document.createElement("canvas"); c.width = c.height = 256;
    const g = c.getContext("2d");
    g.fillStyle = "#7fdcbc"; g.fillRect(0, 0, 256, 256);
    const grd = g.createLinearGradient(0, 0, 256, 256); grd.addColorStop(0, "#b4f5de"); grd.addColorStop(1, "#97ebcf");
    g.fillStyle = grd; g.beginPath(); g.roundRect(10, 10, 236, 236, 46); g.fill();
    g.fillStyle = "rgba(255,255,255,.45)"; g.beginPath(); g.roundRect(30, 26, 90, 22, 11); g.fill();
    g.beginPath(); g.arc(140, 37, 11, 0, Math.PI * 2); g.fill();
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(N, N); t.anisotropy = 8;
    groundMesh = new THREE.Mesh(new THREE.PlaneGeometry(N * CELL, N * CELL).rotateX(-Math.PI / 2), plastic({ map: t, roughness: 0.32 }));
    groundMesh.receiveShadow = shadows;
    root.add(groundMesh);
  }

  /* ---------- 场地外 ---------- */
  if (def.outer === "ring") {
    // 糖果岛：外面一圈低一点的草地 + 树，再往外是海
    const R = 4;
    for (let i = -R; i < N + R; i++) for (let j = -R; j < N + R; j++) {
      if (i >= 0 && j >= 0 && i < N && j < N) continue;
      const [x, z] = cellCenter(i, j);
      const ring = Math.max(-i, -j, i - N + 1, j - N + 1);
      put("block-grass-large", x, -1 - (ring > 2 ? 0.5 : 0), z, 1, ry(), tint(PAL.ring));
      if (rnd() < 0.42) put(rnd() < 0.5 ? "tree" : "tree-pine", x + (rnd() - 0.5) * 0.8, -(ring > 2 ? 0.5 : 0), z + (rnd() - 0.5) * 0.8, 1.8 + rnd() * 0.9, rnd() * 6.28);
      else if (rnd() < 0.3) put(rnd() < 0.5 ? "flowers-tall" : "mushrooms", x, -(ring > 2 ? 0.5 : 0), z, 2.2, rnd() * 6.28);
    }
    const sea = new THREE.Mesh(new THREE.CircleGeometry(160, 48).rotateX(-Math.PI / 2), plastic({ color: 0x7fd7ff, roughness: 0.12, envMapIntensity: 1.1 }));
    sea.position.y = -1.35; sea.userData.sea = true; root.add(sea);
  } else if (def.outer === "clouds") {
    buildSkyDecor(A, root, put, rnd, animated, shadows);
  }

  /* ---------- 道具 ---------- */
  const cols = [];     // 碰撞柱 {x0,x1,z0,z1,top,circle?,cx,cz,r}
  const springs = [], pipes = [];
  const navBlock = new Set();
  for (const [type, ci, cj, ox = 0, oz = 0, rot = 0] of def.props) {
    const d = PROP_DEF[type];
    const [cx, cz] = cellCenter(ci, cj), x = cx + ox, z = cz + oz, y = top(ci, cj);
    put(d.m, x, y, z, d.s, rot);
    if (d.spring) { springs.push({ x, z, y, r: 0.7 }); continue; }
    if (d.nav) navBlock.add(ci * N + cj);
    if (type === "pipe") {
      // 出生管道：朝场地中心的那格是出口
      const dx = Math.sign(N / 2 - 0.5 - ci), dz = Math.sign(N / 2 - 0.5 - cj);
      const [ex, ez] = cellCenter(ci + dx, cj + dz);
      pipes.push({ x, z, top: y + 1.1, exit: [ex, ez] });
    }
    const r = d.r;
    cols.push({ x0: x - r, x1: x + r, z0: z - r, z1: z + r, top: y + d.top, circle: !d.box, cx: x, cz: z, r });
  }
  // 装饰：花草蘑菇，不参与碰撞（桥上不放）
  for (let k = 0; k < 90; k++) {
    const i = 1 + Math.floor(rnd() * (N - 2)), j = 1 + Math.floor(rnd() * (N - 2));
    if (navBlock.has(i * N + j) || H[i][j] === 4 || H[i][j] === VOID || bridge.has(i * N + j)) continue;
    const [x, z] = cellCenter(i, j);
    const m = ["flowers", "flowers-tall", "grass", "plant", "mushrooms", "stones"][Math.floor(rnd() * 6)];
    put(m, x + (rnd() - 0.5) * 1.4, top(i, j), z + (rnd() - 0.5) * 1.4, 1.6 + rnd() * 0.8, rnd() * 6.28);
  }

  /* ---------- 合并成少量网格 ---------- */
  for (const { mat, geos } of Object.values(groups)) {
    const g = mergeGeometries(geos, false);
    geos.forEach((x) => x.dispose());
    const mesh = new THREE.Mesh(g, mat);
    mesh.receiveShadow = shadows; mesh.castShadow = shadows;
    mesh.matrixAutoUpdate = false;
    mesh.userData.merged = true;
    root.add(mesh);
  }
  scene.add(root);

  // 每格的道具索引，加快碰撞查询
  const colGrid = Array.from({ length: N * N }, () => []);
  cols.forEach((c) => {
    const [i0, j0] = toCell(c.x0, c.z0), [i1, j1] = toCell(c.x1, c.z1);
    for (let i = Math.max(0, i0); i <= Math.min(N - 1, i1); i++) for (let j = Math.max(0, j0); j <= Math.min(N - 1, j1); j++) colGrid[i * N + j].push(c);
  });

  /* ---------- 碰撞查询 ---------- */
  function eachColumn(x, z, r, fn, props = true) {
    const [i0, j0] = toCell(x - r, z - r), [i1, j1] = toCell(x + r, z + r);
    const seen = new Set();
    for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) {
      const x0 = i * CELL - HALF, z0 = j * CELL - HALF;
      const px = Math.max(x0, Math.min(x, x0 + CELL)), pz = Math.max(z0, Math.min(z, z0 + CELL));
      if ((px - x) ** 2 + (pz - z) ** 2 < r * r) fn(top(i, j));
      if (!props || i < 0 || j < 0 || i >= N || j >= N) continue;
      for (const c of colGrid[i * N + j]) {
        if (seen.has(c)) continue; seen.add(c);
        let hit;
        if (c.circle) hit = (c.cx - x) ** 2 + (c.cz - z) ** 2 < (c.r + r) ** 2;
        else { const qx = Math.max(c.x0, Math.min(x, c.x1)), qz = Math.max(c.z0, Math.min(z, c.z1)); hit = (qx - x) ** 2 + (qz - z) ** 2 < r * r; }
        if (hit) fn(c.top);
      }
    }
  }
  // 站在 feetY 时，脚下能踩到的最高面；以及会不会被挡住
  function probe(x, z, r, feetY, step, props = true) {
    let ground = -100, blocked = false;
    eachColumn(x, z, r, (t) => { if (t > feetY + step) blocked = true; else if (t > ground) ground = t; }, props);
    return { ground, blocked };
  }
  // 点是否在实体里（子弹）
  function solidAt(x, y, z) {
    const [i, j] = toCell(x, z);
    if (top(i, j) > y) return true;
    if (i < 0 || j < 0 || i >= N || j >= N) return false;
    for (const c of colGrid[i * N + j]) {
      if (c.top <= y) continue;
      if (c.circle ? (c.cx - x) ** 2 + (c.cz - z) ** 2 < c.r * c.r : x > c.x0 && x < c.x1 && z > c.z0 && z < c.z1) return true;
    }
    return false;
  }
  function los(ax, ay, az, bx, by, bz) {
    const d = Math.hypot(bx - ax, by - ay, bz - az), n = Math.ceil(d / 0.35);
    for (let k = 1; k < n; k++) { const t = k / n; if (solidAt(ax + (bx - ax) * t, ay + (by - ay) * t, az + (bz - az) * t)) return false; }
    return true;
  }
  function rayWorld(o, d, max) {
    for (let t = 0.2; t < max; t += 0.25) if (solidAt(o.x + d.x * t, o.y + d.y * t, o.z + d.z * t)) return t;
    return max;
  }

  /* ---------- 寻路流场：从玩家所在格往外的 Dijkstra ---------- */
  const walk = new Uint8Array(N * N);
  for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) walk[i * N + j] = H[i][j] !== 4 && H[i][j] !== VOID && !navBlock.has(i * N + j) ? 1 : 0;
  const dist = new Float32Array(N * N).fill(Infinity);
  let fieldKey = -1;
  const DIRS = [[1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1], [1, 1, 1.414], [1, -1, 1.414], [-1, 1, 1.414], [-1, -1, 1.414]];
  const canStep = (a, b) => Math.abs(H[a[0]][a[1]] - H[b[0]][b[1]]) * U <= STEP;
  function updateField(px, pz) {
    const [pi, pj] = toCell(px, pz);
    const key = pi * N + pj;
    if (key === fieldKey) return;
    fieldKey = key;
    dist.fill(Infinity);
    // 玩家站在不可走的格子（高台、木箱上）：从周围 2 格内可走的格子出发
    const open = [];
    const here = pi >= 0 && pj >= 0 && pi < N && pj < N && walk[pi * N + pj];
    for (let di = -2; di <= 2; di++) for (let dj = -2; dj <= 2; dj++) {
      const i = pi + di, j = pj + dj;
      if (i < 0 || j < 0 || i >= N || j >= N || !walk[i * N + j]) continue;
      if ((di || dj) && here) continue;
      dist[i * N + j] = Math.hypot(di, dj); open.push(i * N + j);
    }
    const done = new Uint8Array(N * N);
    while (open.length) {
      let bi = 0;
      for (let k = 1; k < open.length; k++) if (dist[open[k]] < dist[open[bi]]) bi = k;
      const c = open.splice(bi, 1)[0];
      if (done[c]) continue; done[c] = 1;
      const ci = Math.floor(c / N), cj = c % N;
      for (const [di, dj, w] of DIRS) {
        const i = ci + di, j = cj + dj;
        if (i < 0 || j < 0 || i >= N || j >= N) continue;
        const n = i * N + j;
        if (!walk[n] || done[n] || !canStep([ci, cj], [i, j])) continue;
        if (di && dj && (!walk[(ci + di) * N + cj] || !walk[ci * N + cj + dj] || !canStep([ci, cj], [ci + di, cj]) || !canStep([ci, cj], [ci, cj + dj]))) continue;
        const nd = dist[c] + w;
        if (nd < dist[n]) { dist[n] = nd; open.push(n); }
      }
    }
  }
  function nextStep(x, z) {
    const [ci, cj] = toCell(x, z);
    let best = null, bd = ci >= 0 && cj >= 0 && ci < N && cj < N ? dist[ci * N + cj] : Infinity;
    for (const [di, dj] of DIRS) {
      const i = ci + di, j = cj + dj;
      if (i < 0 || j < 0 || i >= N || j >= N) continue;
      const v = dist[i * N + j];
      if (v < bd - 0.01) { bd = v; best = [i, j]; }
    }
    return best ? cellCenter(best[0], best[1]) : null;
  }
  const fieldDist = (x, z) => { const [i, j] = toCell(x, z); return i < 0 || j < 0 || i >= N || j >= N ? Infinity : dist[i * N + j]; };

  function randomOpen(minFrom, fx, fz) {
    for (let k = 0; k < 80; k++) {
      const i = 2 + Math.floor(Math.random() * (N - 4)), j = 2 + Math.floor(Math.random() * (N - 4));
      if (!walk[i * N + j] || bridge.has(i * N + j)) continue;
      const [x, z] = cellCenter(i, j);
      if (minFrom && Math.hypot(x - fx, z - fz) < minFrom) continue;
      return [x, top(i, j), z];
    }
    const [x, z] = cellCenter(def.spawn[0], def.spawn[1] - 2);
    return [x, top(def.spawn[0], def.spawn[1] - 2), z];
  }

  let t = 0;
  function update(dt) { t += dt; for (const a of animated) a(t); }
  function dispose() {
    scene.remove(root);
    root.traverse((o) => { if (o.isMesh) { o.geometry.dispose(); if (o.userData.merged || o.userData.own) { /* 材质共享，不释放 */ } } });
    if (groundMesh) { groundMesh.material.map?.dispose(); groundMesh.material.dispose(); }
  }

  const [sx, sz] = cellCenter(def.spawn[0], def.spawn[1]);
  return {
    id: def.id, name: def.name, def, root, probe, solidAt, los, rayWorld, updateField, nextStep, fieldDist, randomOpen, springs, pipes,
    spawn: { x: sx, y: top(def.spawn[0], def.spawn[1]), z: sz, yaw: 0 }, bossDrop: cellCenter(def.bossDrop[0], def.bossDrop[1]),
    heights: H, top, ground: groundMesh, hasVoid: !!def.hasVoid, update, dispose,
  };
}

/* ---------- 云朵糖果城的远景：云海、远处的城堡塔、气球、彩虹桥 ---------- */
function buildSkyDecor(A, root, put, rnd, animated, shadows) {
  // 云海：脚下一大片蓬松的云
  for (let k = 0; k < 70; k++) {
    const a = rnd() * Math.PI * 2, r = 6 + Math.sqrt(rnd()) * 120;
    put("smoke", Math.cos(a) * r, -9 - rnd() * 9, Math.sin(a) * r, 26 + rnd() * 34, rnd() * 6.28);
  }
  const floor = new THREE.Mesh(new THREE.CircleGeometry(400, 48).rotateX(-Math.PI / 2), plastic({ color: 0xfff3fb, roughness: 0.9, envMapIntensity: 0.2 }));
  floor.position.y = -16; floor.userData.cloudFloor = true; root.add(floor);

  // 远处飘着的城堡小岛（只是背景，进不去）
  const towerMat = [plastic({ color: "#fff3fa" }), plastic({ color: "#e9e2ff" }), plastic({ color: "#fff6dc" })];
  const roofMat = [plastic({ color: "#ff8fc6", roughness: 0.3 }), plastic({ color: "#9c86ff", roughness: 0.3 }), plastic({ color: "#5fd6ff", roughness: 0.3 })];
  const roofGeo = new THREE.LatheGeometry([0, 0.1, 0.25, 0.45, 0.62, 0.78, 0.9, 1].map((k, i, a) => new THREE.Vector2(1.25 * (1 - k) ** 1.4 + (i === 0 ? 0 : 0), k * 2.6)), 32);
  const flagGeo = new THREE.PlaneGeometry(1.1, 0.7).translate(0.55, 0, 0);
  const flagMat = plastic({ color: "#ffd84d", side: THREE.DoubleSide });
  const isle = plastic({ color: "#cdbdff" });
  for (let k = 0; k < 7; k++) {
    const a = (k / 7) * Math.PI * 2 + rnd() * 0.4, r = 46 + rnd() * 26, x = Math.cos(a) * r, z = Math.sin(a) * r, y = -2 + rnd() * 8;
    const g = new THREE.Group(); g.position.set(x, y, z);
    const base = new THREE.Mesh(new THREE.SphereGeometry(4.2, 28, 16, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), isle); base.scale.set(1, 1.25, 1); g.add(base);
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(4.2, 4.2, 0.6, 32), plastic({ color: "#fff0f6" })); cap.position.y = 0.3; g.add(cap);
    const n = 1 + Math.floor(rnd() * 3);
    for (let m = 0; m < n; m++) {
      const hgt = 5 + rnd() * 6, rad = 0.9 + rnd() * 0.6, ox = (m - (n - 1) / 2) * 2.4, i = Math.floor(rnd() * 3);
      const body = new THREE.Mesh(new THREE.CylinderGeometry(rad, rad * 1.08, hgt, 28), towerMat[i]); body.position.set(ox, 0.6 + hgt / 2, 0); g.add(body);
      const roof = new THREE.Mesh(roofGeo, roofMat[i]); roof.scale.setScalar(rad); roof.position.set(ox, 0.6 + hgt, 0); g.add(roof);
      const flag = new THREE.Mesh(flagGeo, flagMat); flag.position.set(ox, 0.6 + hgt + rad * 2.6 + 0.2, 0); g.add(flag);
      animated.push((t) => { flag.rotation.y = Math.sin(t * 2 + k + m) * 0.4; });
    }
    g.lookAt(0, y, 0);
    animated.push((t) => { g.position.y = y + Math.sin(t * 0.35 + k) * 0.8; });
    root.add(g);
  }

  // 气球：围着场地慢慢上下飘
  const balloonGeo = new THREE.SphereGeometry(0.75, 28, 18); balloonGeo.scale(1, 1.18, 1);
  const knotGeo = new THREE.SphereGeometry(0.12, 12, 8);
  const COLS = ["#ff7cb6", "#ffd84d", "#5fd6ff", "#9c86ff", "#6ff0c8", "#ff9a6b"];
  const strMat = new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.7 });
  for (let k = 0; k < 18; k++) {
    const a = (k / 18) * Math.PI * 2 + rnd() * 0.2, r = 27 + rnd() * 6, x = Math.cos(a) * r, z = Math.sin(a) * r, y = 2 + rnd() * 7;
    const m = plastic({ color: COLS[k % COLS.length], roughness: 0.18, envMapIntensity: 1.1 });
    const g = new THREE.Group();
    const b = new THREE.Mesh(balloonGeo, m); b.position.y = 0.9; g.add(b);
    const kn = new THREE.Mesh(knotGeo, m); kn.position.y = 0.0; g.add(kn);
    g.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(0, 0, 0), new THREE.Vector3(0.15, -1.2, 0.1), new THREE.Vector3(-0.1, -2.4, 0)]), strMat));
    g.position.set(x, y, z);
    root.add(g);
    animated.push((t) => { g.position.y = y + Math.sin(t * 0.8 + k * 1.7) * 0.5; g.rotation.z = Math.sin(t * 0.6 + k) * 0.08; });
  }

  // 彩虹：架在南边那座桥上
  const RB = ["#ff6f91", "#ff9a5c", "#ffd84d", "#6ff0c8", "#5fb8ff", "#a98bff"];
  const [cx, cz] = cellCenter(11.5, 17.5);
  RB.forEach((c, i) => {
    const m = new THREE.Mesh(new THREE.TorusGeometry(5.6 - i * 0.26, 0.15, 12, 64, Math.PI), plastic({ color: c, roughness: 0.25, emissive: new THREE.Color(c), emissiveIntensity: 0.15 }));
    m.position.set(cx, 0, cz); m.castShadow = shadows;
    root.add(m);
  });
}

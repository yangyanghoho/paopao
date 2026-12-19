// 蛋仔风格的敌人：圆滚滚的蛋身 + 画在贴图上的大眼睛 + 小手小脚 + 帽子
// 形状都是光滑曲面（车削的蛋形、球、胶囊），配合亮面塑料材质和挤压回弹动画
import * as THREE from "three";
import { plastic } from "./assets.js";

const H = 1, R = 0.43;   // 蛋高 1，最宽半径 0.43（模型单位，外面再缩放）
const TAU = Math.PI * 2;

// 蛋形轮廓：底部略宽、顶部略尖
const profile = (() => {
  const pts = [];
  for (let k = 0; k <= 40; k++) {
    const t = (k / 40) * Math.PI;
    let r = R * Math.sin(t) * (1 + 0.13 * Math.cos(t));
    const y = (H * (1 - Math.cos(t))) / 2;
    if (k === 0) r = 0;
    pts.push(new THREE.Vector2(Math.max(0, r), y));
  }
  pts[0].x = 0.0001;
  return pts;
})();
const arcLen = profile.reduce((s, p, i) => (i ? s + p.distanceTo(profile[i - 1]) : 0), 0);
const bodyGeo = new THREE.LatheGeometry(profile, 56, Math.PI, TAU);   // phiStart = π：贴图 u=0.5 正好在正前方
bodyGeo.computeVertexNormals();
// 贴图 v 方向按弧长分布，脸不会被拉扁
{
  const uv = bodyGeo.attributes.uv, segs = 57, cum = [0];
  for (let i = 1; i < profile.length; i++) cum.push(cum[i - 1] + profile[i].distanceTo(profile[i - 1]));
  for (let i = 0; i < segs; i++) for (let j = 0; j < profile.length; j++) uv.setY(i * profile.length + j, cum[j] / arcLen);
  uv.needsUpdate = true;
}
const handGeo = new THREE.SphereGeometry(0.105, 24, 16);
const footGeo = new THREE.SphereGeometry(1, 24, 16);
const capGeo = new THREE.SphereGeometry(R * 0.94, 40, 20, 0, TAU, 0, Math.PI * 0.5);
const ballGeo = new THREE.SphereGeometry(1, 24, 16);
const earGeo = new THREE.CapsuleGeometry(0.065, 0.3, 8, 18);
const bandGeo = new THREE.TorusGeometry(R * 0.82, 0.045, 14, 48);
const crownGeo = new THREE.CylinderGeometry(R * 0.5, R * 0.44, 0.22, 40, 1, true);

const radiusAt = (y) => { for (let i = 1; i < profile.length; i++) if (profile[i].y >= y) return profile[i].x; return 0.01; };
const vAt = (y) => { let s = 0; for (let i = 1; i < profile.length; i++) { const d = profile[i].distanceTo(profile[i - 1]); if (profile[i].y >= y) return (s + d * ((y - profile[i - 1].y) / Math.max(1e-4, profile[i].y - profile[i - 1].y))) / arcLen; s += d; } return 1; };

/* ---------- 脸：画在一张包住整个蛋身的贴图上 ---------- */
function faceTexture(look, expr, size = 512) {
  const W = size, Hc = size / 2;
  const c = document.createElement("canvas"); c.width = W; c.height = Hc;
  const g = c.getContext("2d");
  // 蛋身渐变：上浅下深一点
  const grd = g.createLinearGradient(0, 0, 0, Hc);
  grd.addColorStop(0, look.top); grd.addColorStop(0.55, look.body); grd.addColorStop(1, look.bottom);
  g.fillStyle = grd; g.fillRect(0, 0, W, Hc);
  if (look.belly) {   // 浅色肚皮
    const y = (1 - vAt(0.26)) * Hc, rr = radiusAt(0.26), kx = W / (TAU * rr);
    g.fillStyle = look.belly; g.beginPath(); g.ellipse(W / 2, y, 0.2 * kx, 0.17 * (Hc / arcLen), 0, 0, TAU); g.fill();
  }
  // 脸在 y≈0.58 处
  const fy = 0.58, rf = radiusAt(fy), kx = W / (TAU * rf), ky = Hc / arcLen;
  const X = (m) => W / 2 + m * kx, Y = (m) => (1 - vAt(fy + m)) * Hc;   // 以脸中心为原点的米 → 像素
  const ex = 0.135, ey = 0.01;
  const eye = (sx) => {
    const cx = X(sx * ex), cy = Y(ey), rx = 0.088 * kx, ry = 0.112 * ky;
    if (expr === "dead") {   // × ×
      g.strokeStyle = "#2b1733"; g.lineWidth = 0.032 * kx; g.lineCap = "round";
      g.beginPath(); g.moveTo(cx - rx * 0.8, cy - ry * 0.7); g.lineTo(cx + rx * 0.8, cy + ry * 0.7); g.moveTo(cx + rx * 0.8, cy - ry * 0.7); g.lineTo(cx - rx * 0.8, cy + ry * 0.7); g.stroke();
      return;
    }
    if (expr === "hurt") {   // > <
      g.strokeStyle = "#2b1733"; g.lineWidth = 0.03 * kx; g.lineCap = g.lineJoin = "round";
      g.beginPath(); g.moveTo(cx - sx * rx * 0.8, cy - ry * 0.7); g.lineTo(cx + sx * rx * 0.7, cy); g.lineTo(cx - sx * rx * 0.8, cy + ry * 0.7); g.stroke();
      return;
    }
    // 大黑眼睛 + 两个高光
    g.fillStyle = "#2b1733"; g.beginPath(); g.ellipse(cx, cy, rx, ry, 0, 0, TAU); g.fill();
    g.fillStyle = "#fff"; g.beginPath(); g.ellipse(cx - rx * 0.3, cy - ry * 0.38, rx * 0.34, ry * 0.3, 0, 0, TAU); g.fill();
    g.beginPath(); g.ellipse(cx + rx * 0.32, cy + ry * 0.34, rx * 0.14, ry * 0.12, 0, 0, TAU); g.fill();
    if (expr === "angry" || look.grumpy) {   // 生气：眼皮从外上方斜切到内侧 + 眉毛
      const outer = cx + sx * rx * 1.35, inner = cx - sx * rx * 1.35, depth = expr === "angry" ? 0.15 : 0.55;
      g.fillStyle = look.body;
      g.beginPath(); g.moveTo(outer, cy - ry * 1.3); g.lineTo(inner, cy - ry * 1.3); g.lineTo(inner, cy - ry * depth); g.closePath(); g.fill();
      g.strokeStyle = "#2b1733"; g.lineWidth = 0.026 * kx; g.lineCap = "round";
      g.beginPath(); g.moveTo(cx + sx * rx * 1.05, cy - ry * 1.28); g.lineTo(cx - sx * rx * 0.95, cy - ry * (depth + 0.32)); g.stroke();
    }
  };
  eye(-1); eye(1);
  // 腮红
  g.fillStyle = "rgba(255, 110, 150, 0.5)";
  for (const sx of [-1, 1]) { g.beginPath(); g.ellipse(X(sx * 0.19), Y(-0.07), 0.05 * kx, 0.03 * ky, 0, 0, TAU); g.fill(); }
  // 嘴
  g.strokeStyle = g.fillStyle = "#2b1733"; g.lineWidth = 0.018 * kx; g.lineCap = "round";
  const my = Y(-0.075);
  if (expr === "angry" || expr === "hurt") {
    g.fillStyle = "#7a2440"; g.beginPath(); g.ellipse(X(0), my + 0.01 * ky, 0.034 * kx, 0.028 * ky, 0, 0, TAU); g.fill();
    g.fillStyle = "#ff7d9c"; g.beginPath(); g.ellipse(X(0), my + 0.022 * ky, 0.02 * kx, 0.012 * ky, 0, 0, TAU); g.fill();
  } else if (expr === "dead") {
    g.beginPath(); g.moveTo(X(-0.04), my); g.quadraticCurveTo(X(-0.02), my - 0.02 * ky, X(0), my); g.quadraticCurveTo(X(0.02), my + 0.02 * ky, X(0.04), my); g.stroke();
  } else if (look.grumpy) {
    g.beginPath(); g.arc(X(0), my + 0.035 * ky, 0.032 * kx, Math.PI * 1.15, Math.PI * 1.85); g.stroke();
  } else {
    g.beginPath(); g.arc(X(0), my - 0.012 * ky, 0.03 * kx, Math.PI * 0.15, Math.PI * 0.85); g.stroke();
  }
  if (look.mustache && expr !== "dead") {   // 大王的小胡子
    g.fillStyle = "#5a3a2a";
    for (const sx of [-1, 1]) { g.beginPath(); g.ellipse(X(sx * 0.055), Y(-0.045), 0.06 * kx, 0.022 * ky, sx * -0.25, 0, TAU); g.fill(); }
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return t;
}

/* ---------- 每种敌人的外观 ---------- */
const LOOKS = {
  grunt:   { top: "#c9b6ff", body: "#a98bff", bottom: "#8f6ff0", belly: "#e8deff", limb: "#8f6ff0", foot: "#6f52c8", hat: "beanie", hatCol: "#ff7cb6", pom: "#ffffff", grumpy: true },
  dasher:  { top: "#fff2a6", body: "#ffd84d", bottom: "#ffbe2e", belly: "#fff7d6", limb: "#ffbe2e", foot: "#ff9f3a", hat: "ears", hatCol: "#ffffff", inner: "#ffb3cf" },
  shooter: { top: "#b8fbe6", body: "#5fe6c4", bottom: "#38cfa9", belly: "#dcfff4", limb: "#38cfa9", foot: "#239e80", hat: "band", hatCol: "#ff5f7e", gun: true, grumpy: true },
  tank:    { top: "#ffc6e2", body: "#ff8fc6", bottom: "#ff6fb0", belly: "#ffe3f0", limb: "#ff6fb0", foot: "#e2468e", hat: "horns", hatCol: "#ffffff", grumpy: true },
  boss:    { top: "#fff4e8", body: "#ffe0c2", bottom: "#ffc89a", belly: "#ffffff", limb: "#ffc89a", foot: "#ff9d6b", hat: "crown", hatCol: "#ffcf3a", mustache: true, grumpy: true, big: true },
  // 主页装饰用的友好蛋仔
  friend1: { top: "#bfe9ff", body: "#7fd0ff", bottom: "#5cb8f5", belly: "#e8f7ff", limb: "#5cb8f5", foot: "#3d94d6", hat: "ears", hatCol: "#ffffff", inner: "#ffc2dc" },
  friend2: { top: "#ffd6c2", body: "#ffad8a", bottom: "#ff8f66", belly: "#fff0e8", limb: "#ff8f66", foot: "#e06c44", hat: "beanie", hatCol: "#7fd0ff", pom: "#ffffff" },
};
const texCache = {};
const tex = (type, expr) => (texCache[type + expr] ||= faceTexture(LOOKS[type], expr, LOOKS[type].big ? 1024 : 512));
const matCache = {};
const solid = (hex, o = {}) => (matCache[hex + JSON.stringify(o)] ||= plastic({ color: hex, ...o }));

export const EGG_H = H, EGG_R = R;
export function makeEgg(type, gunProto) {
  const L = LOOKS[type];
  const root = new THREE.Group();          // 外部控制位置、朝向、缩放
  const pivot = new THREE.Group();         // 摇摆、前倾、挤压
  root.add(pivot);
  const bodyMat = plastic({ map: tex(type, "normal"), envMapIntensity: 0.42, roughness: 0.42 });
  bodyMat.emissive = new THREE.Color(0xffffff); bodyMat.emissiveIntensity = 0;
  const body = new THREE.Mesh(bodyGeo, bodyMat);
  pivot.add(body);
  const limb = solid(L.limb), foot = solid(L.foot);
  const hands = [-1, 1].map((sx) => { const m = new THREE.Mesh(handGeo, limb); m.position.set(sx * (R + 0.03), 0.4, 0.04); pivot.add(m); return m; });
  const feet = [-1, 1].map((sx) => { const m = new THREE.Mesh(footGeo, foot); m.scale.set(0.12, 0.075, 0.16); m.position.set(sx * 0.16, 0.05, 0.05); root.add(m); return m; });
  // 帽子 / 耳朵 / 角 / 王冠
  const hat = new THREE.Group(); pivot.add(hat);
  if (L.hat === "beanie") {
    const cap = new THREE.Mesh(capGeo, solid(L.hatCol)); cap.position.y = 0.7; cap.scale.set(0.98, 0.62, 0.98); hat.add(cap);
    const pom = new THREE.Mesh(ballGeo, solid(L.pom)); pom.scale.setScalar(0.085); pom.position.y = 0.99; hat.add(pom);
    const rim = new THREE.Mesh(new THREE.TorusGeometry(R * 0.86, 0.045, 14, 48), solid(L.pom)); rim.rotation.x = Math.PI / 2; rim.position.y = 0.72; hat.add(rim);
  } else if (L.hat === "ears") {
    for (const sx of [-1, 1]) {
      const e = new THREE.Mesh(earGeo, solid(L.body)); e.position.set(sx * 0.13, 1.08, -0.02); e.rotation.z = -sx * 0.22; hat.add(e);
      const inner = new THREE.Mesh(earGeo, solid(L.inner)); inner.scale.set(0.55, 0.8, 0.4); inner.position.set(sx * 0.13 + sx * 0.002, 1.08, 0.03); inner.rotation.z = -sx * 0.22; hat.add(inner);
    }
  } else if (L.hat === "band") {
    const b = new THREE.Mesh(bandGeo, solid(L.hatCol)); b.rotation.x = Math.PI / 2; b.position.y = 0.76; b.scale.set(1, 1, 1); hat.add(b);
    const knot = new THREE.Mesh(ballGeo, solid(L.hatCol)); knot.scale.set(0.07, 0.05, 0.05); knot.position.set(0, 0.76, -R * 0.82); hat.add(knot);
  } else if (L.hat === "horns") {
    for (const sx of [-1, 1]) { const h = new THREE.Mesh(ballGeo, solid("#ffffff")); h.scale.set(0.055, 0.13, 0.055); h.position.set(sx * 0.15, 0.97, 0); h.rotation.z = -sx * 0.45; hat.add(h); }
  } else if (L.hat === "crown") {
    const gold = solid(L.hatCol, { metalness: 0.65, roughness: 0.22 });
    const c = new THREE.Mesh(crownGeo, gold); c.position.y = 0.97; hat.add(c);
    for (let k = 0; k < 5; k++) {
      const a = (k / 5) * TAU, s = new THREE.Mesh(ballGeo, gold);
      s.scale.set(0.05, 0.08, 0.05); s.position.set(Math.sin(a) * R * 0.5, 1.12, Math.cos(a) * R * 0.5); hat.add(s);
    }
    const gem = new THREE.Mesh(ballGeo, solid("#ff4f8a", { roughness: 0.1 })); gem.scale.setScalar(0.05); gem.position.set(0, 0.98, R * 0.49); hat.add(gem);
  }
  let gun = null;
  if (L.gun && gunProto) {
    gun = gunProto.clone(); gun.scale.setScalar(0.9); gun.rotation.y = Math.PI; gun.position.set(0, 0.02, 0.22);
    hands[0].add(gun);
  }

  const st = { mode: "idle", t: 0, phase: Math.random() * 6, expr: "normal", hurtT: 0, deadT: 0 };
  const setExpr = (e) => { if (st.expr !== e) { st.expr = e; bodyMat.map = tex(type, e); } };

  return {
    obj: root, mats: [bodyMat], height: H, radius: R,
    mode(m) { if (st.mode !== m) { st.mode = m; st.t = 0; } },
    hurt() { st.hurtT = 0.28; },
    // speed：实际移动速度（米/秒，已除以缩放）
    update(dt, speed = 0) {
      st.t += dt; st.hurtT -= dt;
      const m = st.mode;
      setExpr(m === "die" ? "dead" : st.hurtT > 0 ? "hurt" : m.startsWith("attack") || m === "holding-right-shoot" ? "angry" : "normal");
      // 默认姿势
      let roll = 0, lean = 0, bob = 0, sy = 1, fwd = 0, spin = 0;
      let hL = [0.4, 0.04], hR = [0.4, 0.04], fL = 0, fR = 0, lift = [0, 0];
      const walkish = m === "walk" || m === "sprint" || speed > 0.4;
      if (m === "die") {
        const k = Math.min(1, st.t / 0.5);
        spin = k * 4; sy = 1 - k * 0.35; roll = Math.sin(st.t * 20) * 0.1 * (1 - k);
      } else if (m === "jump" || m === "fall") {
        sy = 1.1; hL = hR = [0.62, 0.02];
      } else if (m.startsWith("attack")) {
        const t = st.t;
        if (t < 0.3) { lean = -0.28 * (t / 0.3); sy = 1 - 0.12 * (t / 0.3); hL = hR = [0.55, -0.05]; }
        else if (t < 0.48) { const k = (t - 0.3) / 0.18; lean = -0.28 + 0.7 * k; fwd = 0.18 * k; sy = 0.88 + 0.22 * k; hL = hR = [0.45, 0.25 * k]; }
        else { const k = Math.min(1, (t - 0.48) / 0.3); lean = 0.42 * (1 - k); fwd = 0.18 * (1 - k); }
      } else if (m === "holding-right-shoot") {
        hL = [0.3, 0.2]; const r = st.t > 0.32 && st.t < 0.45 ? 1 - (st.t - 0.32) / 0.13 : 0; lean = -r * 0.12; sy = 1 - r * 0.06;
      } else if (m === "emote-yes" || m === "emote-no") {
        const p = (st.t * 2.4) % 1; bob = Math.sin(p * Math.PI) * 0.22; sy = p < 0.15 || p > 0.85 ? 0.88 : 1.06; hL = hR = [0.62 + Math.sin(st.t * 9) * 0.05, 0.05];
        if (m === "emote-no") roll = Math.sin(st.t * 6) * 0.15;
      } else if (walkish) {
        const run = m === "sprint" || speed > 4.5;
        st.phase += dt * (run ? 13 : 8.5) * Math.min(1.4, Math.max(0.6, speed / 3));
        const s = Math.sin(st.phase);
        roll = s * (run ? 0.09 : 0.13); bob = Math.abs(s) * (run ? 0.07 : 0.05); lean = run ? 0.2 : 0.06;
        fL = s * 0.14; fR = -s * 0.14; lift = [Math.max(0, s) * 0.06, Math.max(0, -s) * 0.06];
        hL = [0.4 + Math.max(0, -s) * 0.05, 0.04 - s * 0.12]; hR = [0.4 + Math.max(0, s) * 0.05, 0.04 + s * 0.12];
      } else {
        sy = 1 + Math.sin(st.t * 3 + st.phase) * 0.025;   // 呼吸
      }
      pivot.rotation.set(lean, spin, roll);
      pivot.position.set(0, bob, fwd);
      pivot.scale.set(1 / Math.sqrt(sy), sy, 1 / Math.sqrt(sy));
      hands[0].position.set(-(R + 0.03), hL[0], hL[1]);
      hands[1].position.set(R + 0.03, hR[0], hR[1]);
      if (gun) hands[0].rotation.x = -lean;
      feet[0].position.set(-0.16, 0.05 + lift[0], 0.05 + fL);
      feet[1].position.set(0.16, 0.05 + lift[1], 0.05 + fR);
    },
    dispose() { bodyMat.dispose(); },
  };
}

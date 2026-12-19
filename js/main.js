// 泡泡突击 · 入口：渲染、天空、界面、主循环
import * as THREE from "three";
import { RoomEnvironment } from "./vendor/addons/environments/RoomEnvironment.js";
import { makeEgg } from "./eggs.js";
import { loadAll, RIM, RIM_K } from "./assets.js";
import { buildLevel, LEVELS } from "./level.js";
import { createFx } from "./fx.js";
import { createGame, DIFF, WAVE_COUNT } from "./game.js";
import { input, pollKeys, pollPad, consume, lockPointer, unlockPointer, enableGyro, resetTouch, setModeListener } from "./input.js";
import { store, save, requestPersist, persisted, Sync, bestKey } from "./store.js";
import * as Audio from "./audio.js";

const $ = (s) => document.querySelector(s);
const $$ = (s) => [...document.querySelectorAll(s)];
const Q_PARAM = new URLSearchParams(location.search);
const DEBUG = Q_PARAM.has("debug"), BOT = Q_PARAM.has("bot");
if (DEBUG && Q_PARAM.has("touch")) input.mode = "touch";
if (DEBUG && Q_PARAM.get("theme")) store.set.theme = Q_PARAM.get("theme");
if (DEBUG && Q_PARAM.get("level")) store.set.level = Q_PARAM.get("level");
const isTouch = matchMedia("(pointer: coarse)").matches || "ontouchstart" in window;

/* ============ 画质 ============ */
function qualityOf(q) {
  if (q === "auto") q = isTouch ? "medium" : "high";
  return {
    id: q, pr: q === "low" ? 1 : q === "medium" ? 1.5 : 2, aa: q !== "low", shadows: q === "high",
    maxAlive: q === "low" ? 9 : q === "medium" ? 12 : 15, fx: q === "low" ? 0.5 : q === "medium" ? 0.8 : 1,
  };
}
const QUALITY = qualityOf(store.set.quality);
let pixelRatio = Math.min(devicePixelRatio || 1, QUALITY.pr);

/* ============ 渲染器 / 场景 ============ */
const canvas = $("#gl");
const renderer = new THREE.WebGLRenderer({ canvas, antialias: QUALITY.aa, powerPreference: "high-performance" });
renderer.setPixelRatio(pixelRatio);
renderer.setSize(innerWidth, innerHeight, false);
renderer.autoClear = false;
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.NeutralToneMapping; renderer.toneMappingExposure = 1.0;
if (QUALITY.shadows) { renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap; }
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(store.set.fov, innerWidth / innerHeight, 0.05, 400);
camera.rotation.order = "YXZ";
const vmScene = new THREE.Scene();
const vmCam = new THREE.PerspectiveCamera(58, innerWidth / innerHeight, 0.01, 10);

// 渐变天空：跟着摄像机走的大球
const skyU = { top: { value: new THREE.Color() }, mid: { value: new THREE.Color() }, hor: { value: new THREE.Color() }, sun: { value: new THREE.Vector3(0.4, 0.55, -0.7).normalize() }, sunCol: { value: new THREE.Color() }, night: { value: 0 } };
const sky = new THREE.Mesh(new THREE.SphereGeometry(300, 32, 16), new THREE.ShaderMaterial({
  uniforms: skyU, side: THREE.BackSide, depthWrite: false, fog: false,
  vertexShader: `varying vec3 vD; void main(){ vD = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
  fragmentShader: `uniform vec3 top, mid, hor, sunCol, sun; uniform float night; varying vec3 vD;
    float h(vec3 p){ return fract(sin(dot(p, vec3(12.9898,78.233,45.164))) * 43758.5453); }
    void main(){
      float y = vD.y;
      vec3 c = y > 0.18 ? mix(mid, top, smoothstep(0.18, 0.75, y)) : mix(hor, mid, smoothstep(-0.05, 0.18, y));
      float s = max(dot(vD, sun), 0.0);
      c += sunCol * (pow(s, 600.0) * 1.2 + pow(s, 12.0) * 0.25);
      if (night > 0.5) { vec3 q = floor(vD * 260.0); float st = step(0.996, h(q)) * smoothstep(0.1, 0.4, y); c += vec3(st) * 0.9; }
      gl_FragColor = vec4(c, 1.0);
    }`,
}));
sky.frustumCulled = false; sky.renderOrder = -10;
scene.add(sky);
scene.fog = new THREE.Fog(0xffd1ec, 60, 200);
const hemi = new THREE.HemisphereLight(0xffffff, 0xc9a6d8, 1.6);
const sun = new THREE.DirectionalLight(0xfff2e0, 1.9);
sun.position.set(18, 30, 14);
if (QUALITY.shadows) {
  sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -30, right: 30, top: 30, bottom: -30, near: 1, far: 90 });
  sun.shadow.bias = -0.0008; sun.shadow.normalBias = 0.03;
}
scene.add(hemi, sun, sun.target);
// 环境反射：塑料玩具一样的高光
const envTex = new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment(), 0.04).texture;
scene.environment = envTex;
const vmHemi = new THREE.HemisphereLight(0xffffff, 0xd8b6e8, 1.9), vmSun = new THREE.DirectionalLight(0xffffff, 1.6);
vmSun.position.set(-1, 2, 1.5);
vmScene.add(vmHemi, vmSun);
vmScene.environment = envTex;

const THEMES = {
  light: { top: "#5fb8ff", mid: "#a9dcff", hor: "#ffd1ec", sunCol: "#fff2c8", fog: "#ffd8ee", hemiSky: "#ffffff", hemiGround: "#d7b0e0", hemiI: 1.15, sunI: 1.7, sunC: "#fff4e6", rim: "#fff0fa", rimK: 0.22, sea: "#7fd7ff", meta: "#ffd6ec", night: 0 },
  dark:  { top: "#120a2e", mid: "#3a2270", hor: "#ff6fb8", sunCol: "#ffd7f2", fog: "#5b2f7a", hemiSky: "#b8a2ff", hemiGround: "#5a2f6a", hemiI: 0.95, sunI: 0.85, sunC: "#c7b4ff", rim: "#ff9fe0", rimK: 0.45, sea: "#5a3fa8", meta: "#2a1748", night: 1 },
};
let fx = null, level = null;
function applyTheme() {
  const t = store.set.theme === "auto" ? (matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light") : store.set.theme;
  document.documentElement.dataset.theme = t;
  const T = { ...THEMES[t], ...(t === "light" && level?.def.sky ? level.def.sky : {}) };   // 关卡可以有自己的白天天空
  skyU.top.value.set(T.top); skyU.mid.value.set(T.mid); skyU.hor.value.set(T.hor); skyU.sunCol.value.set(T.sunCol); skyU.night.value = T.night;
  skyU.sun.value.set(T.night ? -0.5 : 0.4, T.night ? 0.42 : 0.55, -0.7).normalize();
  scene.fog.color.set(T.fog); scene.fog.near = T.fogNear || 60; scene.fog.far = T.fogFar || 200;
  hemi.color.set(T.hemiSky); hemi.groundColor.set(T.hemiGround); hemi.intensity = T.hemiI;
  sun.color.set(T.sunC); sun.intensity = T.sunI;
  vmHemi.intensity = T.night ? 1.5 : 1.9;
  RIM.value.set(T.rim); RIM_K.value = T.rimK;
  fx?.setNight(!!T.night);
  if (level) {
    level.root.traverse((m) => { if (m.userData.sea) m.material.color.set(T.sea); if (m.userData.cloudFloor) m.material.color.set(T.night ? "#4a2f7a" : "#fff3fb"); });
    level.ground?.material.color.set(T.night ? "#9d93c9" : "#ffffff");
  }
  $('meta[name="theme-color"]').content = T.meta;
}
matchMedia("(prefers-color-scheme: dark)").addEventListener?.("change", () => store.set.theme === "auto" && applyTheme());
applyTheme();

/* ============ 界面 ============ */
let toastT = 0;
const toast = (msg) => { const el = $("#toast"); el.textContent = msg; el.classList.add("show"); clearTimeout(toastT); toastT = setTimeout(() => el.classList.remove("show"), 1800); };
const numbers = $("#numbers");
const projV = new THREE.Vector3();
const ui = {
  hp(hp, max) { $("#hpFill").style.width = (hp / max) * 100 + "%"; $("#hpFill").classList.toggle("low", hp / max < 0.35); $("#hpTxt").textContent = Math.ceil(hp); },
  ammo(w, reloadK) {
    $("#gunName").textContent = w.name; $("#ammoTxt").textContent = w.ammo; $("#magTxt").textContent = "/" + w.mag;
    $("#ammoTxt").classList.toggle("low", w.ammo <= Math.ceil(w.mag * 0.25));
    $("#reloadBar").classList.toggle("on", reloadK > 0); $("#reloadBar i").style.width = reloadK * 100 + "%";
  },
  slots(W, wi) { $("#slots").innerHTML = W.map((w, i) => `<span class="${i === wi ? "on" : ""}${w.unlocked ? "" : " locked"}" title="${w.name}">${i + 1}</span>`).join(""); },
  wave(n, total, left) { $("#waveTxt").textContent = n > total ? "胜利" : `第 ${n}/${total} 波`; $("#leftTxt").textContent = left === "" ? "" : `剩余 ${left} 只`; },
  score(s, combo, mult) { $("#scoreTxt").textContent = s.toLocaleString(); $("#comboTxt").textContent = combo > 1 ? `连击 ×${combo}　倍率 ${mult.toFixed(1)}` : ""; },
  banner(t, sub) { const b = $("#banner"); b.innerHTML = `${t}${sub ? `<small>${sub}</small>` : ""}`; b.classList.remove("show"); void b.offsetWidth; b.classList.add("show"); },
  boss(f) { $("#bossBar").hidden = f == null; if (f != null) $("#bossFill").style.width = f * 100 + "%"; },
  fever(on) { $("#feverTag").hidden = !on; },
  hitmark(kind) { const h = $("#hitmark"); h.className = "hitmark"; void h.offsetWidth; h.classList.add("show", kind); },
  cross(on, spread) { const c = $("#cross"); c.classList.toggle("on-target", on); c.style.setProperty("--gap", 6 + Math.min(40, spread * innerHeight * 0.9) + "px"); },
  hurt(rel, frac) {
    const v = $("#vignette"); v.style.opacity = 0.9; clearTimeout(ui._vt); ui._vt = setTimeout(() => (v.style.opacity = frac < 0.3 ? 0.35 : 0), 220);
    const i = document.createElement("i"); i.style.transform = `rotate(${-rel}rad)`; $("#dmgDir").appendChild(i); setTimeout(() => i.remove(), 1000);
    if (navigator.vibrate && store.set.sfx > 0) navigator.vibrate(30);
  },
  number(x, y, z, text, crit, isScore) {
    if (numbers.childElementCount > 24) return;
    projV.set(x, y, z).project(camera);
    if (projV.z > 1 || Math.abs(projV.x) > 1.1 || Math.abs(projV.y) > 1.1) return;
    const s = document.createElement("span");
    s.textContent = text; if (crit) s.className = "crit"; if (isScore) s.style.color = "#ffd84d";
    s.style.left = ((projV.x + 1) / 2) * innerWidth + (Math.random() - 0.5) * 24 + "px";
    s.style.top = ((1 - projV.y) / 2) * innerHeight + "px";
    numbers.appendChild(s); setTimeout(() => s.remove(), 700);
  },
  toast,
  over(r) {
    state = "over"; unlockPointer(); resetTouch(); showPlayUI(false);
    $("#overBadge").textContent = r.win ? "🏆" : "🫧";
    $("#overTitle").textContent = r.win ? "糖果岛得救了！" : `坚持到第 ${r.wave} 波`;
    const m = Math.floor(r.time / 60), s = Math.floor(r.time % 60);
    $("#overStats").innerHTML = [[r.score.toLocaleString(), "得分"], [r.kills, "击败"], [`${r.acc}%`, "命中率"], [r.heads, "爆头"], [`${m}:${String(s).padStart(2, "0")}`, "用时"], [r.diff, r.level]]
      .map(([b, t]) => `<div><b>${b}</b><small>${t}</small></div>`).join("");
    $("#overBest").textContent = r.newBest ? "🎉 新纪录！" : `最高分 ${r.best.toLocaleString()}`;
    show("#over");
  },
};

/* ============ 屏幕切换 ============ */
let state = "loading";   // loading / home / play / pause / over
const SCREENS = ["#loading", "#home", "#pause", "#over"];
function show(id) { SCREENS.forEach((s) => ($(s).hidden = s !== id)); }
function showPlayUI(on) {
  $("#hud").hidden = !on;
  $("#touch").hidden = !(on && input.mode === "touch");
  document.body.classList.toggle("touch", input.mode === "touch");
}
setModeListener((m) => {
  document.body.classList.toggle("touch", m === "touch");
  if (state === "play") $("#touch").hidden = m !== "touch";
  updateLockTip();
});
function updateLockTip() { $("#lockTip").hidden = !(state === "play" && input.mode === "kbm" && !input.locked); }
document.addEventListener("pointerlockchange", () => {
  if (state === "play" && !input.locked && input.mode === "kbm" && game.G.state === "play") pause();
  updateLockTip();
});

function refreshHome() {
  $$("#diffSeg button").forEach((b) => b.setAttribute("aria-pressed", b.dataset.diff === store.set.diff));
  $$("#levelSeg button").forEach((b) => b.setAttribute("aria-pressed", b.dataset.level === store.set.level));
  $("#levelDesc").textContent = LEVELS[store.set.level]?.desc || "";
  const d = store.set.diff, k = bestKey(store.set.level, d), best = store.best[k] || 0, bw = store.bestWave[k] || 0;
  $("#bestTxt").textContent = best ? `${DIFF[d].name}最高分 ${best.toLocaleString()} · ${bw > WAVE_COUNT ? "已通关" : `最远第 ${bw} 波`}` : "这张地图还没有记录，出发吧！";
}
$$("#diffSeg button").forEach((b) => b.addEventListener("click", () => { store.set.diff = b.dataset.diff; save(); refreshHome(); Audio.sfx.ui(); }));
$$("#levelSeg button").forEach((b) => b.addEventListener("click", () => {
  if (!A0 || store.set.level === b.dataset.level) return;
  store.set.level = b.dataset.level; save(); Audio.sfx.ui();
  switchLevel(store.set.level); refreshHome();
}));
// 换地图：拆掉旧关卡，搭新的，主页的蛋仔挪到新位置
function switchLevel(id) {
  if (level && level.id === id) return;
  level?.dispose();
  level = buildLevel(A0, scene, { id, shadows: QUALITY.shadows });
  game?.setLevel(level);
  placeDecor();
  applyTheme();
  if (DEBUG && window.__pp) window.__pp.level = level;
}
function placeDecor() {
  level.def.home.eggs.forEach((p, i) => { const e = decorEggs[i]; if (e) { e.obj.position.set(p[0], p[1], p[2]); } });
}

let persistAsked = false;
function startGame() {
  Audio.unlock();
  if (!persistAsked) { persistAsked = true; requestPersist(); }
  decor.visible = false;
  game.start(store.set.diff);
  state = "play";
  show(null); showPlayUI(true);
  resetTouch();
  lockPointer();
  updateLockTip();
  if (store.set.gyro && input.mode === "touch") enableGyro(true);
}
function pause() {
  if (state !== "play") return;
  state = "pause"; resetTouch(); input.fire = false;
  show("#pause");
}
function resume() {
  if (state !== "pause") return;
  state = "play"; show(null); showPlayUI(true);
  lockPointer(); updateLockTip();
}
function goHome() {
  state = "home"; unlockPointer(); showPlayUI(false); show("#home"); refreshHome();
  decor.visible = true; Audio.music("menu");
  game.G.state = "idle";
}
$("#btnPlay").addEventListener("click", startGame);
$("#btnAgain").addEventListener("click", startGame);
$("#btnRestart").addEventListener("click", startGame);
$("#btnResume").addEventListener("click", resume);
$("#btnHome").addEventListener("click", goHome);
$("#btnQuit").addEventListener("click", goHome);
$("#pauseBtn").addEventListener("click", (e) => { e.stopPropagation(); pause(); });
canvas.addEventListener("click", () => { if (state === "play" && input.mode === "kbm" && !input.locked) lockPointer(); });
$("#btnHelp").addEventListener("click", () => ($("#help").hidden = false));
$("#btnHelpClose").addEventListener("click", () => ($("#help").hidden = true));
document.addEventListener("visibilitychange", () => {
  if (document.hidden) { pause(); Audio.suspend(true); } else Audio.suspend(false);
});
addEventListener("pointerdown", () => { Audio.unlock(); if (state === "home") Audio.music("menu"); }, { once: false, passive: true });
addEventListener("keydown", () => Audio.unlock(), { passive: true });

/* ============ 设置 ============ */
const SET_ROWS = [
  ["theme", "外观", "seg", [["auto", "跟随系统"], ["light", "白天"], ["dark", "夜晚"]], "天空和界面配色"],
  ["quality", "画质", "seg", [["auto", "自动"], ["low", "低"], ["medium", "中"], ["high", "高"]], "手机发热可以调低；阴影和抗锯齿重新打开后生效"],
  ["fov", "视野", "range", [65, 100, 1], "数值越大看得越广"],
  ["sensMouse", "鼠标灵敏度", "range", [0.3, 3, 0.05], ""],
  ["sensTouch", "触屏灵敏度", "range", [0.3, 3, 0.05], "也影响陀螺仪"],
  ["sensPad", "手柄灵敏度", "range", [0.3, 3, 0.05], ""],
  ["invertY", "反转上下", "switch", null, ""],
  ["autoFire", "自动开火", "seg", [["auto", "触屏开"], ["on", "总是"], ["off", "关闭"]], "准星扫到坏蛋仔就自动射击"],
  ["aimAssist", "辅助瞄准", "switch", null, "触屏和手柄：准星靠近目标时会轻微吸附"],
  ["gyro", "陀螺仪瞄准", "switch", null, "转动手机微调准星（手机横屏使用）"],
  ["sfx", "音效", "range", [0, 1, 0.05], ""],
  ["music", "音乐", "range", [0, 1, 0.05], ""],
];
function renderSettings() {
  const S = store.set;
  $("#setList").innerHTML = SET_ROWS.map(([k, label, type, opt, desc]) => {
    let ctl = "";
    if (type === "seg") ctl = `<div class="seg">${opt.map(([v, l]) => `<button type="button" data-k="${k}" data-v="${v}" aria-pressed="${String(S[k]) === v}">${l}</button>`).join("")}</div>`;
    else if (type === "range") ctl = `<input type="range" data-k="${k}" min="${opt[0]}" max="${opt[1]}" step="${opt[2]}" value="${S[k]}" /><output>${k === "fov" ? S[k] : (k === "sfx" || k === "music") ? Math.round(S[k] * 100) : (+S[k]).toFixed(2)}</output>`;
    else ctl = `<button type="button" class="switch" role="switch" data-k="${k}" aria-checked="${!!S[k]}" aria-label="${label}"></button>`;
    return `<div class="set-row"><div class="lbl"><b>${label}</b>${desc ? `<span>${desc}</span>` : ""}</div>${ctl}</div>`;
  }).join("") + syncPanelHTML() + `<div class="set-row"><div class="lbl"><b>持久化存储</b><span id="persistState">检查中…</span></div><button class="btn sm" type="button" id="persistBtn" hidden>申请</button></div>
    <div class="set-row"><div class="lbl"><b>累计</b><span>${store.stats.games} 局 · 击败 ${store.stats.kills} 只坏蛋仔 · 通关 ${store.stats.wins} 次</span></div></div>`;
  $$("#setList [data-k]").forEach((el) => {
    const k = el.dataset.k;
    if (el.tagName === "INPUT") el.addEventListener("input", () => {
      S[k] = +el.value; el.nextElementSibling.textContent = k === "fov" ? S[k] : (k === "sfx" || k === "music") ? Math.round(S[k] * 100) : S[k].toFixed(2);
      if (k === "sfx" || k === "music") Audio.setVol(S.sfx, S.music);
      if (k === "fov") { camera.fov = S.fov; camera.updateProjectionMatrix(); }
      save();
    });
    else if (el.classList.contains("switch")) el.addEventListener("click", async () => {
      const on = !S[k];
      if (k === "gyro") { const ok = await enableGyro(on && state === "play"); if (on && !ok && state === "play") { toast("没拿到陀螺仪权限"); return; } if (on) toast("陀螺仪已开启，横屏转动手机微调准星"); }
      S[k] = on; el.setAttribute("aria-checked", on); save();
    });
    else el.addEventListener("click", () => {
      S[k] = el.dataset.v; save();
      $$(`#setList [data-k="${k}"]`).forEach((b) => b.setAttribute("aria-pressed", b === el));
      if (k === "theme") applyTheme();
      if (k === "quality") { const q = qualityOf(S.quality); pixelRatio = Math.min(devicePixelRatio || 1, q.pr); renderer.setPixelRatio(pixelRatio); resize(); if (q.shadows !== QUALITY.shadows || q.aa !== QUALITY.aa) toast("阴影 / 抗锯齿下次打开时生效"); }
    });
  });
  const drawPersist = (on) => {
    const el = $("#persistState"), btn = $("#persistBtn");
    if (!el) return;
    if (on === null) { el.textContent = "这个浏览器不支持"; btn.hidden = true; return; }
    el.textContent = on ? "✓ 已开启，存档不会被浏览器自动清除" : "未开启，浏览器空间紧张时可能清掉存档"; btn.hidden = !!on;
  };
  persisted().then(drawPersist);
  $("#persistBtn").onclick = async () => { const ok = await requestPersist(); drawPersist(ok); if (!ok) toast("浏览器暂未批准，装到桌面后更容易获批"); };
  bindSync();
}

/* ============ 存档同步（WebDAV） ============ */
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
function syncPanelHTML() {
  const a = Sync.account();
  if (!a) return `<div class="set-row"><div class="lbl" style="flex-basis:100%"><b>存档同步（WebDAV）</b><span>填上你自己的 WebDAV，手机、平板、电脑之间同步最高分和累计数据。每台设备填一次，账号只存在这台设备上。</span></div>
    <form id="syncForm" class="sync-form">
      <label class="wide">WebDAV 文件夹地址<input class="input" id="dUrl" type="url" inputmode="url" autocomplete="url" autocapitalize="off" spellcheck="false" placeholder="https://dav.example.com/paopao/" required /></label>
      <label>用户名<input class="input" id="dUser" autocomplete="username" autocapitalize="off" spellcheck="false" required /></label>
      <label>密码<input class="input" id="dPass" type="password" autocomplete="current-password" required /></label>
      <div class="wide"><button class="btn sm" id="dLogin">连接并同步</button></div>
    </form></div>`;
  return `<div class="set-row"><div class="lbl"><b>存档同步（WebDAV）</b><span>${esc(a.user)} · ${esc(a.url)}</span><span class="sync-state" id="syncState" style="display:block"></span></div>
    <div class="row"><button class="btn sm" type="button" id="dNow">立即同步</button><button class="btn sm" type="button" id="dOut">退出</button></div></div>`;
}
function syncStateText() {
  const st = Sync.status(), a = Sync.account();
  if (st.state === "syncing") return ["", "同步中…"];
  if (st.state === "error") return ["error", st.msg || "同步失败"];
  if (st.state === "offline") return ["offline", st.msg || "离线"];
  if (!a || !a.lastSync) return ["", "还没有同步过"];
  const d = new Date(a.lastSync);
  return ["ok", `上次同步 ${d.getMonth() + 1}月${d.getDate()}日 ${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}${a.dirty ? "，有新纪录等待上传" : ""}`];
}
function drawSyncState() {
  const el = $("#syncState");
  if (!el) return;
  const [cls, txt] = syncStateText();
  el.className = "sync-state " + cls; el.textContent = txt;
}
function bindSync() {
  $("#syncForm")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const btn = $("#dLogin"); btn.disabled = true; btn.textContent = "连接中…";
    try { await Sync.login($("#dUrl").value, $("#dUser").value.trim(), $("#dPass").value); toast("已连接，存档同步完成"); renderSettings(); refreshHome(); }
    catch (err) { toast(err.message || "连接失败"); btn.disabled = false; btn.textContent = "连接并同步"; }
  });
  $("#dNow")?.addEventListener("click", () => Sync.syncNow().then(() => { toast("同步完成"); refreshHome(); }).catch((err) => toast(err.message)));
  $("#dOut")?.addEventListener("click", () => { if (!confirm("退出后这台设备不再同步，本机存档保留。确定退出？")) return; Sync.logout(); toast("已退出同步"); renderSettings(); });
  drawSyncState();
}
Sync.on("status", drawSyncState);
// 别的设备的新纪录合并进来：刷新主页上的最高分
Sync.on("applied", () => { if (state === "home") { refreshHome(); if (LEVELS[store.set.level] && level && level.id !== store.set.level) switchLevel(store.set.level); } if (!$("#settings").hidden) renderSettings(); });
const openSettings = () => { renderSettings(); $("#settings").hidden = false; };
$("#btnSettings").addEventListener("click", openSettings);
$("#btnPauseSettings").addEventListener("click", openSettings);
$("#btnSetClose").addEventListener("click", () => ($("#settings").hidden = true));

/* ============ 尺寸 / 横竖屏 ============ */
function resize() {
  renderer.setSize(innerWidth, innerHeight, false);
  camera.aspect = vmCam.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix(); vmCam.updateProjectionMatrix();
}
addEventListener("resize", resize);
const portrait = () => isTouch && innerHeight > innerWidth * 1.05;

/* ============ 加载 ============ */
let game, decor = new THREE.Group(), decorEggs = [], A0 = null;
async function boot() {
  let A;
  try {
    A = await loadAll((k) => { $("#loadFill").style.width = Math.round(k * 100) + "%"; });
  } catch (err) {
    console.error(err);
    $("#loadText").textContent = "加载失败，请检查网络后刷新";
    return;
  }
  if (!LEVELS[store.set.level]) store.set.level = "island";
  $("#loadText").textContent = `正在搭建${LEVELS[store.set.level].name}…`;
  A0 = A;
  await new Promise((r) => setTimeout(r, 30));
  level = buildLevel(A, scene, { id: store.set.level, shadows: QUALITY.shadows });
  fx = createFx(scene, { bubbles: QUALITY.id === "low" ? 260 : 420, confetti: QUALITY.id === "low" ? 220 : 480 });
  applyTheme();
  // 云
  for (let i = 0; i < 14; i++) {
    const c = A.smoke.scene.clone(), a = (i / 14) * Math.PI * 2 + Math.random() * 0.3, r = 70 + Math.random() * 50;
    c.position.set(Math.cos(a) * r, 22 + Math.random() * 18, Math.sin(a) * r);
    c.scale.setScalar(28 + Math.random() * 30); c.rotation.y = Math.random() * 6;
    c.userData.spin = (Math.random() < 0.5 ? -1 : 1) * 0.004;
    scene.add(c); clouds.push(c);
  }
  // 主页上的蛋仔：在中央高台上蹦跶
  [["friend1", -1.9, 1.2, "emote-yes", 1.5], ["grunt", 0, 1.6, "idle", 1.5], ["friend2", 1.9, 1.1, "emote-no", 1.5], ["tank", 0.4, -2.4, "walk", 2.1], ["dasher", -2.6, -1.6, "emote-yes", 1.1]].forEach(([type, x, z, mode, s], i) => {
    const egg = makeEgg(type, type === "shooter" ? A["blaster-d"].scene : null);
    egg.obj.scale.setScalar(s); egg.obj.rotation.y = 0.35 - x * 0.12;
    egg.mode(mode); egg.obj.traverse((o) => o.isMesh && (o.castShadow = QUALITY.shadows));
    decorEggs.push(egg); decor.add(egg.obj);
  });
  scene.add(decor); placeDecor();
  game = createGame({ scene, camera, vmScene, vmCam, level, A, fx, ui, quality: QUALITY });
  Audio.setVol(store.set.sfx, store.set.music);
  state = "home"; show("#home"); refreshHome();
  Sync.init();             // 已登录 WebDAV 时后台同步存档
  if (DEBUG) {
    window.__pp = { game, level, THREE, scene, camera, renderer, ui, store, start: startGame };
    const pre = document.createElement("pre"); pre.id = "dbg";
    pre.style.cssText = "position:fixed;left:4px;bottom:40px;z-index:99;font:11px monospace;color:#000;background:#fff8;margin:0;pointer-events:none";
    document.body.appendChild(pre);
    let frames = 0; const t0 = performance.now();
    (function tick() { frames++; requestAnimationFrame(tick); })();
    setInterval(() => {
      const G = game.G, P = game.P;
      pre.textContent = JSON.stringify({ t: ((performance.now() - t0) / 1000).toFixed(1), frames, state, g: G.state, wave: G.wave, phase: G.phase, q: G.queue.length, en: game.enemies.length,
        kills: G.kills, score: G.score, shots: G.shots, hits: G.hits, hp: Math.round(P.hp), p: [P.x, P.y, P.z].map((v) => v.toFixed(1)), calls: renderer.info.render.calls, tris: renderer.info.render.triangles });
    }, 500);
  }
  if (BOT || Q_PARAM.get("autostart")) {
    startGame(); const w = +Q_PARAM.get("wave"); if (w > 1) game.startWave(w);
    // 测试：不渲染、直接推进 N 帧逻辑，方便在慢速的无头浏览器里检查
    const sim = +Q_PARAM.get("sim") || 0, dt = 1 / 60, t0 = performance.now();
    for (let i = 0; i < sim && game.G.state === "play"; i++) { if (BOT) game.bot(dt); game.update(dt); consume(); }
    if (sim) console.log("SIM", sim, "steps in", Math.round(performance.now() - t0), "ms", JSON.stringify({ wave: game.G.wave, phase: game.G.phase, kills: game.G.kills, score: game.G.score, hp: game.P.hp, en: game.enemies.length, shots: game.G.shots, hits: game.G.hits, st: game.G.state }));
    const wpn = +Q_PARAM.get("gun"); if (wpn) { game.W.forEach((x) => (x.unlocked = true)); game.switchTo(wpn - 1); game.P.switchT = 0; }
  }
}
const clouds = [];

/* ============ 主循环 ============ */
let lastT = performance.now(), homeT = 0, fpsAcc = 0, fpsN = 0, slowT = 0;
function frame(t) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.05, Math.max(0, (t - lastT) / 1000)); lastT = t;
  pollKeys();
  const pad = pollPad(dt);
  $("#padHint").hidden = !input.padConnected;
  $("#rotate").hidden = !(portrait() && (state === "play" || state === "pause"));

  if (state === "play") {
    if (input.pause) { pause(); input.pause = false; }
    else if (!$("#rotate").hidden) { /* 竖屏时暂停推进 */ }
    else if (input.mode === "kbm" && !input.locked && !BOT) { /* 等待点击锁定鼠标 */ }
    else { if (BOT) game.bot(dt); game.update(dt); }
  } else if (state === "pause" && input.pause) resume();
  else if (pad && input.jump) {
    // 手柄在菜单里：A 键确认
    if (state === "home") startGame(); else if (state === "pause") resume(); else if (state === "over") startGame();
  }
  if (state !== "play" && state !== "loading") {
    // 主页：镜头绕着岛慢慢转
    homeT += dt;
    if (state === "home") {
      const a = homeT * 0.08;
      const hm = level.def.home;
      camera.position.set(Math.sin(a) * hm.r, hm.y, Math.cos(a) * hm.r);
      camera.lookAt(hm.look[0], hm.look[1], hm.look[2]);
      if (camera.fov !== 60) { camera.fov = 60; camera.updateProjectionMatrix(); }
      decorEggs.forEach((e) => e.update(dt, e.obj.userData.spd || 0));
      fx?.update(dt, [], [], () => 0);
    }
  }
  consume();
  level?.update(dt);
  for (const c of clouds) c.rotation.y += c.userData.spin, c.position.applyAxisAngle(Y_AXIS, dt * 0.004);
  sky.position.copy(camera.position);
  if (QUALITY.shadows) { sun.position.set(camera.position.x + 18, 30, camera.position.z + 14); sun.target.position.set(camera.position.x, 0, camera.position.z); }

  renderer.clear();
  renderer.render(scene, camera);
  if (state === "play") { renderer.clearDepth(); renderer.render(vmScene, vmCam); }

  // 自动画质：持续掉帧就降低分辨率
  if (store.set.quality === "auto" && state === "play") {
    fpsAcc += dt; fpsN++;
    if (fpsAcc > 2) {
      const fps = fpsN / fpsAcc; fpsAcc = 0; fpsN = 0;
      if (fps < 42 && pixelRatio > 0.75) { slowT++; if (slowT >= 2) { pixelRatio = Math.max(0.75, pixelRatio - 0.2); renderer.setPixelRatio(pixelRatio); resize(); slowT = 0; } }
      else slowT = 0;
    }
  }
}
const Y_AXIS = new THREE.Vector3(0, 1, 0);
requestAnimationFrame(frame);
boot();

if ("serviceWorker" in navigator && location.protocol.startsWith("http") && !DEBUG) {
  addEventListener("load", () => navigator.serviceWorker.register("sw.js").then((reg) => {
    reg.addEventListener("updatefound", () => {
      const nw = reg.installing;
      nw?.addEventListener("statechange", () => { if (nw.state === "installed" && navigator.serviceWorker.controller) toast("新版本已就绪，重新打开即可更新"); });
    });
  }).catch(() => {}));
}

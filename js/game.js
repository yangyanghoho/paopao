// 游戏核心：玩家、武器、坏蛋仔、波次、道具
import * as THREE from "three";
import { sfx, music } from "./audio.js";
import { input } from "./input.js";
import { store, save, bestKey } from "./store.js";
import { STEP, HALF } from "./level.js";
import { makeEgg, EGG_H, EGG_R } from "./eggs.js";

export const WEAPONS = [
  { id: "pistol", name: "泡泡手枪", model: "blaster-a", dmg: 24, rate: 4.2, mag: 12, reload: 1.0, spread: 0.012, aimSpread: 0.003, speed: 85, r: 0.11, color: "#ff8fcf", pellets: 1, range: 60, kick: 0.03, vm: [0.19, -0.17, -0.42, 0.4] },
  { id: "smg", name: "果冻冲锋枪", model: "blaster-j", dmg: 12, rate: 11, mag: 40, reload: 1.5, spread: 0.035, aimSpread: 0.012, bloom: 0.004, speed: 90, r: 0.085, color: "#6ff0d0", pellets: 1, range: 45, kick: 0.014, vm: [0.19, -0.17, -0.42, 0.46] },
  { id: "shotgun", name: "糖霜霰弹枪", model: "blaster-b", dmg: 11, rate: 1.4, mag: 6, reload: 1.8, spread: 0.1, aimSpread: 0.065, speed: 70, r: 0.09, color: "#ffe066", pellets: 9, range: 18, falloff: 12, kick: 0.09, vm: [0.2, -0.16, -0.4, 0.56] },
  { id: "launcher", name: "口香糖炮", model: "blaster-o", dmg: 70, splash: 80, splashR: 3.8, rate: 1.05, mag: 4, reload: 2.1, spread: 0.006, aimSpread: 0.002, speed: 34, grav: 9, r: 0.3, color: "#ff5fa8", pellets: 1, range: 40, kick: 0.1, vm: [0.21, -0.17, -0.44, 0.52] },
];
// 打完第几波解锁哪把枪
const UNLOCK = { 2: 1, 4: 2, 6: 3 };

const ET = {
  grunt:   { name: "蛋仔兵", s: 1.5, hp: 40, spd: 3.3, r: 0.68, dmg: 10, reach: 1.35, score: 100, atk: "melee", col: "#b49bff" },
  dasher:  { name: "兔兔蛋", s: 1.12, hp: 24, spd: 6.6, r: 0.5, dmg: 8, reach: 1.2, score: 120, atk: "melee", col: "#ffd84d" },
  shooter: { name: "射手蛋", s: 1.5, hp: 34, spd: 2.7, r: 0.68, dmg: 8, range: 17, keep: 8, score: 150, atk: "shoot", cd: 1.9, col: "#4fe3c1" },
  tank:    { name: "胖胖蛋", s: 2.3, hp: 240, spd: 2.0, r: 1.02, dmg: 22, reach: 2.0, score: 400, atk: "melee", heavy: true, col: "#ff8fcf" },
  boss:    { name: "蛋仔大王", s: 4.6, hp: 3200, spd: 2.3, r: 2.0, dmg: 30, reach: 3.2, score: 5000, atk: "boss", heavy: true, step: 1.15, col: "#ffb38a" },
};
const WAVES = [
  { grunt: 6 },
  { grunt: 8, dasher: 3 },
  { grunt: 7, shooter: 3, dasher: 3 },
  { grunt: 9, shooter: 4, dasher: 4 },
  { grunt: 8, shooter: 4, dasher: 4, tank: 1 },
  { grunt: 10, shooter: 5, dasher: 6, tank: 1 },
  { grunt: 11, shooter: 6, dasher: 6, tank: 2 },
  { grunt: 12, shooter: 7, dasher: 8, tank: 2 },
  { grunt: 13, shooter: 8, dasher: 9, tank: 3 },
  { boss: 1, grunt: 6, dasher: 4, shooter: 2 },
];
export const WAVE_COUNT = WAVES.length;
export const DIFF = {
  easy:   { name: "轻松", hp: 0.75, dmg: 0.55, spd: 0.9, score: 0.8, assist: 1.3 },
  normal: { name: "普通", hp: 1, dmg: 1, spd: 1, score: 1, assist: 1 },
  hard:   { name: "困难", hp: 1.3, dmg: 1.35, spd: 1.1, score: 1.5, assist: 0.8 },
};
const GRAV = 21, EYE = 1.55, P_R = 0.4, P_H = 1.75;
const rand = (a, b) => a + Math.random() * (b - a);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const angDiff = (a, b) => { let d = a - b; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI; return d; };

export function createGame({ scene, camera, vmScene, vmCam, level, A, fx, ui, quality }) {
  const Q = quality;
  const P = { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, yaw: 0, pitch: 0, r: P_R, onGround: true, hp: 100, max: 100, alive: true,
    wi: 0, reloadT: 0, switchT: 0, camY: 0, bob: 0, stepT: 0, coyote: 0, jumpBuf: 0, recoil: 0, shake: 0, fever: 0, deadT: 0, aimK: 0, spreadAdd: 0, lastY: 0 };
  const G = { state: "idle", wave: 0, phase: "", timer: 0, queue: [], spawnT: 0, kills: 0, score: 0, combo: 0, comboT: 0, shots: 0, hits: 0, heads: 0,
    time: 0, diff: DIFF.normal, diffId: "normal", waveDmg: 0, boss: null, shock: null, win: false, endT: 0 };
  const W = WEAPONS.map((w) => ({ ...w, ammo: w.mag, cd: 0, unlocked: w.id === "pistol" }));
  const enemies = [], pBul = [], eBul = [], pickups = [];
  const tmpV = new THREE.Vector3(), tmpV2 = new THREE.Vector3(), fwd = new THREE.Vector3();
  const colCache = {};
  const C = (hex) => (colCache[hex] ||= new THREE.Color(hex));

  /* ---------- 第一人称枪模 ---------- */
  const vmRoot = new THREE.Group(); vmScene.add(vmRoot);
  const guns = W.map((w) => {
    const m = A[w.model].scene.clone();
    const box = new THREE.Box3().setFromObject(m), size = box.getSize(new THREE.Vector3());
    const holder = new THREE.Group(), inner = new THREE.Group();
    m.rotation.y = 0;                               // Kenney 枪模的枪口本来就朝 -z，和摄像机朝向一致
    inner.add(m); inner.scale.setScalar(w.vm[3]); inner.rotation.y = 0.06; holder.add(inner); holder.visible = false;
    vmRoot.add(holder);
    const muzzle = new THREE.Vector3(0, box.min.y + size.y * 0.72, box.min.z).multiplyScalar(w.vm[3]);
    return { holder, inner, muzzle };
  });
  const flash = new THREE.Mesh(new THREE.IcosahedronGeometry(1, 1), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.85, depthWrite: false }));
  flash.visible = false; vmRoot.add(flash);
  let flashT = 0;

  /* ---------- 蛋仔敌人 ---------- */
  const gunProto = A["blaster-d"].scene;
  function makeEnemy(type) {
    const d = ET[type];
    const egg = makeEgg(type, d.atk === "shoot" ? gunProto : null);
    const obj = egg.obj;
    obj.traverse((o) => { if (o.isMesh) { o.castShadow = Q.shadows; } });
    obj.scale.setScalar(d.s);
    scene.add(obj);
    return { type, d, obj, egg, mats: egg.mats, h: EGG_H * d.s, r: d.r, step: d.step ?? STEP };
  }
  function play(e, name) { e.egg.mode(name); }

  /* ---------- 物理 ---------- */
  function moveEnt(e, dx, dz, props = true) {
    let hit = false;
    if (dx) { if (!level.probe(e.x + dx, e.z, e.r, e.y, e.step ?? STEP, props).blocked) e.x += dx; else hit = true; }
    if (dz) { if (!level.probe(e.x, e.z + dz, e.r, e.y, e.step ?? STEP, props).blocked) e.z += dz; else hit = true; }
    const lim = HALF - 1.2; e.x = clamp(e.x, -lim, lim); e.z = clamp(e.z, -lim, lim);
    return hit;
  }
  function vertical(e, dt, props = true) {
    const g = level.probe(e.x, e.z, e.r * 0.8, e.y, e.step ?? STEP, props).ground;
    if (e.onGround && e.vy <= 0 && e.y - g < 0.36) { e.y = g; e.vy = 0; return false; }
    e.vy -= GRAV * dt; e.y += e.vy * dt;
    if (e.y <= g) { const landed = !e.onGround; e.y = g; e.vy = 0; e.onGround = true; return landed; }
    e.onGround = false; return false;
  }
  const groundAt = (x, z) => level.probe(x, z, 0.05, 50, 0).ground;

  /* ---------- 射线 ---------- */
  function rayCyl(o, d, e, max, inflate = 0) {
    const R = e.r + 0.08 + inflate, ox = o.x - e.x, oz = o.z - e.z;
    const a = d.x * d.x + d.z * d.z, b = 2 * (ox * d.x + oz * d.z), c = ox * ox + oz * oz - R * R;
    if (a < 1e-8) return null;
    const disc = b * b - 4 * a * c;
    if (disc < 0) return null;
    const s = Math.sqrt(disc);
    let t = (-b - s) / (2 * a);
    if (t < 0) t = (-b + s) / (2 * a);
    if (t < 0 || t > max) return null;
    const y = o.y + d.y * t;
    if (y < e.y - inflate || y > e.y + e.h + inflate * 0.5) return null;
    return { t, head: y > e.y + e.h * 0.6 };
  }
  function trace(o, d, max, inflate = 0) {
    let best = level.rayWorld(o, d, max), be = null, head = false;
    for (const e of enemies) {
      if (e.dead) continue;
      const h = rayCyl(o, d, e, best, inflate);
      if (h) { best = h.t; be = e; head = h.head; }
    }
    return { t: best, e: be, head };
  }

  /* ---------- 开始 / 结束 ---------- */
  function start(diffId) {
    for (const e of enemies) removeEnemy(e, false);
    enemies.length = pBul.length = eBul.length = 0;
    for (const p of pickups) scene.remove(p.obj);
    pickups.length = 0;
    fx.clear();
    G.diffId = diffId; G.diff = DIFF[diffId];
    Object.assign(G, { state: "play", wave: 0, phase: "break", timer: 2.2, queue: [], kills: 0, score: 0, combo: 0, comboT: 0, shots: 0, hits: 0, heads: 0, time: 0, waveDmg: 0, boss: null, shock: null, win: false, endT: 0 });
    const s = level.spawn;
    Object.assign(P, { x: s.x, y: s.y, z: s.z, vx: 0, vy: 0, vz: 0, yaw: s.yaw, pitch: -0.05, onGround: true, hp: 100, alive: true, wi: 0, reloadT: 0, switchT: 0.35, camY: s.y + EYE, fever: 0, deadT: 0, recoil: 0, shake: 0, spreadAdd: 0 });
    W.forEach((w) => { w.ammo = w.mag; w.cd = 0; w.unlocked = w.id === "pistol"; });
    showGun();
    ui.boss(null); ui.fever(false);
    ui.slots(W, P.wi); ui.ammo(W[0], 0); ui.hp(P.hp, P.max); ui.score(0, 0, 1); ui.wave(1, WAVES.length, "");
    music("play");
  }
  function end(win) {
    if (G.state !== "play") return;
    G.state = "over"; G.win = win;
    const acc = G.shots ? Math.round((G.hits / G.shots) * 100) : 0;
    const bk = bestKey(level.id, G.diffId);
    const best = store.best[bk] || 0, newBest = G.score > best;
    if (newBest) store.best[bk] = G.score;
    store.bestWave[bk] = Math.max(store.bestWave[bk] || 0, win ? WAVES.length + 1 : G.wave);
    store.stats.games++; store.stats.kills += G.kills; if (win) store.stats.wins++;
    save();
    music(win ? "menu" : "");
    ui.over({ win, score: G.score, wave: G.wave, kills: G.kills, acc, heads: G.heads, time: G.time, newBest, best: store.best[bk], diff: G.diff.name, level: level.name });
  }

  /* ---------- 武器 ---------- */
  function showGun() { guns.forEach((g, i) => (g.holder.visible = i === P.wi)); }
  function switchTo(i) {
    if (i === P.wi || i < 0 || i >= W.length || !W[i].unlocked || !P.alive) return;
    P.wi = i; P.reloadT = 0; P.switchT = 0.32; showGun(); sfx.swap();
    ui.slots(W, P.wi); ui.ammo(W[i], 0);
  }
  function cycle(dir) {
    for (let k = 1; k <= W.length; k++) { const i = (P.wi + dir * k + W.length * 2) % W.length; if (W[i].unlocked) return switchTo(i); }
  }
  function startReload() {
    const w = W[P.wi];
    if (P.reloadT > 0 || w.ammo >= w.mag || P.switchT > 0) return;
    P.reloadT = w.reload; sfx.reload();
  }
  function muzzleWorld(out) {
    const g = guns[P.wi];
    out.copy(g.muzzle); g.holder.updateMatrixWorld(true); g.holder.localToWorld(out);   // 枪模空间 = 摄像机空间
    return camera.localToWorld(out);
  }
  function fire(w) {
    const rateK = P.fever > 0 ? 1.3 : 1;
    w.cd = 1 / (w.rate * rateK);
    w.ammo--;
    const sp = (P.aimK > 0.5 ? w.aimSpread : w.spread) + P.spreadAdd + Math.hypot(P.vx, P.vz) / 9 * 0.012 + (P.onGround ? 0 : 0.02);
    P.spreadAdd = Math.min(0.05, P.spreadAdd + (w.bloom || 0));
    camera.getWorldDirection(fwd);
    const cam = camera.position;
    const conv = trace(cam, fwd, 80).t;          // 子弹汇聚到准星对着的地方
    const mz = muzzleWorld(tmpV2);
    for (let k = 0; k < w.pellets; k++) {
      tmpV.copy(fwd);
      if (sp > 0) {
        const a = Math.random() * Math.PI * 2, r = Math.sqrt(Math.random()) * sp;
        const up = Math.abs(fwd.y) > 0.95 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0);
        const ax = new THREE.Vector3().crossVectors(fwd, up).normalize(), ay = new THREE.Vector3().crossVectors(ax, fwd);
        tmpV.addScaledVector(ax, Math.cos(a) * r).addScaledVector(ay, Math.sin(a) * r).normalize();
      }
      const tx = cam.x + tmpV.x * conv, ty = cam.y + tmpV.y * conv, tz = cam.z + tmpV.z * conv;
      let dx = tx - mz.x, dy = ty - mz.y, dz = tz - mz.z;
      const L = Math.hypot(dx, dy, dz) || 1;
      if (conv < 1.2) { dx = tmpV.x; dy = tmpV.y; dz = tmpV.z; } else { dx /= L; dy /= L; dz /= L; }
      // 起点用摄像机和枪口之间：贴墙开枪也不会穿墙
      const sx = conv < 1.2 ? cam.x : mz.x, sy = conv < 1.2 ? cam.y - 0.1 : mz.y, sz = conv < 1.2 ? cam.z : mz.z;
      pBul.push({ x: sx, y: sy, z: sz, vx: dx * w.speed, vy: dy * w.speed + (w.grav ? 2.2 : 0), vz: dz * w.speed, r: w.r, c: C(w.color), w, life: w.range / w.speed + 0.3, dist: 0 });
      G.shots++;
    }
    fx.pop(mz.x, mz.y, mz.z, w.r * 2.2, w.color, 0.12);
    P.recoil = Math.min(P.recoil + w.kick * 3, 0.5);
    P.pitch = Math.min(1.45, P.pitch + w.kick * 0.25);
    flashT = 0.05;
    sfx.shoot(w.id);
    ui.ammo(w, 0);
    if (w.ammo <= 0) setTimeout(() => { if (W[P.wi] === w && w.ammo <= 0) startReload(); }, 160);
  }

  /* ---------- 伤害 ---------- */
  function hurtEnemy(e, dmg, head, kx = 0, kz = 0) {
    if (e.dead) return;
    let d = dmg * (head ? 1.5 : 1) * (P.fever > 0 ? 2 : 1);
    e.hp -= d; e.flash = 0.12; e.squash = 0.18; e.egg.hurt();
    if (!e.d.heavy) { e.kx += kx * 3; e.kz += kz * 3; }
    G.hits++;
    ui.hitmark(head ? "crit" : "hit");
    sfx.hit(head);
    ui.number(e.x, e.y + e.h * 1.02, e.z, Math.round(d), head);
    if (e.type === "boss") ui.boss(Math.max(0, e.hp / e.max));
    if (e.hp <= 0) killEnemy(e, head);
  }
  function killEnemy(e, head) {
    e.dead = true; e.state = "die"; e.t = 0;
    play(e, "die", 0.1, true);
    G.kills++;
    G.combo = G.comboT > 0 ? G.combo + 1 : 1; G.comboT = 3;
    const mult = 1 + Math.min(G.combo - 1, 15) * 0.1;
    const pts = Math.round((e.d.score * mult + (head ? 50 : 0)) * G.diff.score);
    G.score += pts; if (head) G.heads++;
    ui.hitmark("kill");
    ui.number(e.x, e.y + e.h * 1.25, e.z, "+" + pts, false, true);
    ui.score(G.score, G.combo, mult);
    if (e.type === "boss") { G.boss = null; ui.boss(null); G.endT = 3.2; ui.banner("蛋仔大王被打败了！", "糖果岛得救了"); sfx.clear(); return; }
    // 掉落
    const r = Math.random(), lowHp = P.hp < 50;
    if (e.type === "tank" || r < 0.07 + (lowHp ? 0.08 : 0)) dropPickup("heart", e.x, e.y, e.z);
    else if (r > 0.975) dropPickup("star", e.x, e.y, e.z);
  }
  function removeEnemy(e, effect = true) {
    if (effect) {
      const cy = e.y + e.h * 0.5, big = e.type === "boss" ? 3 : e.type === "tank" ? 1.6 : 1;
      fx.pop(e.x, cy, e.z, e.h * 0.55, e.d.col, 0.4);
      fx.pop(e.x, cy, e.z, e.h * 0.35, "#ffffff", 0.3);
      fx.confetti(e.x, cy, e.z, Math.round(22 * big * Q.fx), 5 * Math.sqrt(big));
      sfx.pop(big > 1.5 ? 1.6 : 1);
    }
    scene.remove(e.obj);
    e.egg.dispose();
  }
  function hurtPlayer(dmg, fx0, fz0) {
    if (!P.alive || G.state !== "play") return;
    const d = dmg * G.diff.dmg;
    P.hp = Math.max(0, P.hp - d); G.waveDmg += d;
    P.shake = Math.min(0.6, P.shake + 0.25);
    sfx.hurt();
    const ang = Math.atan2(fx0 - P.x, fz0 - P.z);   // 世界里的方向
    ui.hurt(angDiff(ang, P.yaw + Math.PI), P.hp / P.max);
    ui.hp(P.hp, P.max);
    if (P.hp <= 0) { P.alive = false; P.deadT = 0; ui.banner("被泡泡淹没了…", ""); }
  }
  function explode(x, y, z, w) {
    fx.pop(x, y, z, w.splashR * 0.6, w.color, 0.45);
    fx.pop(x, y, z, w.splashR * 0.35, "#ffffff", 0.3);
    fx.confetti(x, y, z, Math.round(26 * Q.fx), 6, [C("#ff5fa8"), C("#ff9fd0"), C("#ffffff")]);
    sfx.splat();
    for (const e of enemies) {
      if (e.dead) continue;
      const cx = e.x, cy = e.y + e.h * 0.5, cz = e.z;
      const dd = Math.hypot(cx - x, cy - y, cz - z) - e.r;
      if (dd < w.splashR) {
        const k = 1 - Math.max(0, dd) / w.splashR * 0.6, L = Math.hypot(cx - x, cz - z) || 1;
        hurtEnemy(e, w.splash * k, false, (cx - x) / L * 1.5, (cz - z) / L * 1.5);
      }
    }
    const pd = Math.hypot(P.x - x, P.y + 1 - y, P.z - z);
    if (pd < w.splashR + 2) P.shake = Math.min(0.5, P.shake + 0.2);
  }

  /* ---------- 道具 ---------- */
  function dropPickup(kind, x, y, z) {
    const obj = A[kind].scene.clone();
    obj.scale.setScalar(kind === "heart" ? 2.4 : 2.6);
    scene.add(obj);
    pickups.push({ kind, x, y: Math.max(y, groundAt(x, z)), z, obj, t: rand(0, 6), life: 20 });
  }

  /* ---------- 刷怪 ---------- */
  function spawn(type) {
    const e = makeEnemy(type);
    const m = G.diff;
    Object.assign(e, { hp: e.d.hp * m.hp, max: e.d.hp * m.hp, spd: e.d.spd * m.spd * rand(0.92, 1.08), vy: 0, onGround: false, yaw: 0, t: 0, cd: rand(0.8, 2), flash: 0, squash: 0, kx: 0, kz: 0,
      strafe: Math.random() < 0.5 ? -1 : 1, losT: 0, los: false, stuckT: 0, lastX: 0, lastZ: 0, zig: rand(0, 6), atkT: 0, hitDone: false, summonT: 10 });
    if (type === "boss") {
      Object.assign(e, { x: level.bossDrop[0], z: level.bossDrop[1], y: 22, state: "drop", vy: -2 });
      G.boss = e; ui.boss(1); sfx.boss(); music("boss");
      play(e, "fall");
    } else {
      const far = level.pipes.filter((p) => Math.hypot(p.exit[0] - P.x, p.exit[1] - P.z) > 9);
      const pipe = (far.length ? far : level.pipes)[Math.floor(Math.random() * (far.length || level.pipes.length))];
      Object.assign(e, { x: pipe.x, z: pipe.z, y: pipe.top - 1.2, state: "spawn", pipe });
      play(e, "jump");
    }
    e.obj.position.set(e.x, e.y, e.z);
    enemies.push(e);
    return e;
  }
  function startWave(n) {
    G.wave = n; G.phase = "fight"; G.waveDmg = 0;
    const comp = WAVES[n - 1], q = [];
    for (const [t, c] of Object.entries(comp)) for (let i = 0; i < c; i++) q.push(t);
    for (let i = q.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [q[i], q[j]] = [q[j], q[i]]; }
    const bi = q.indexOf("boss");
    if (bi >= 0) { q.splice(bi, 1); q.unshift("boss"); }
    G.queue = q; G.spawnT = 0.6;
    ui.wave(n, WAVES.length, q.length);
    if (bi >= 0) ui.banner("最终波", "蛋仔大王来了！"); else ui.banner(`第 ${n} 波`, n === 1 ? "把捣蛋鬼们统统打回蛋壳！" : "");
    sfx.wave();
  }
  function waveClear() {
    const n = G.wave;
    const perfect = G.waveDmg === 0;
    const bonus = Math.round((300 * n + (perfect ? 1000 : 0)) * G.diff.score);
    G.score += bonus; ui.score(G.score, G.combo, 1);
    G.phase = "break"; G.timer = 4.2;
    let sub = `奖励 +${bonus}${perfect ? "（无伤完美！）" : ""}`;
    const un = UNLOCK[n];
    if (un != null && !W[un].unlocked) {
      W[un].unlocked = true; sub += `　获得新武器：${W[un].name}（${un + 1}）`;
      setTimeout(() => { sfx.unlock(); switchTo(un); }, 600);
      ui.slots(W, P.wi);
    }
    ui.banner(`第 ${n} 波 完成`, sub);
    sfx.clear();
    if (P.hp < 70) { const [x, y, z] = level.randomOpen(6, P.x, P.z); dropPickup("heart", x, y, z); }
    W.forEach((w) => { if (w !== W[P.wi]) w.ammo = w.mag; });   // 没拿在手里的枪顺便装满
  }

  /* ---------- 敌人 AI ---------- */
  const alive = () => enemies.reduce((n, e) => n + (e.dead ? 0 : 1), 0);
  function enemyShoot(e, tx, ty, tz, speed, r, dmg, col, spread = 0) {
    const sx = e.x + Math.sin(e.yaw) * e.r * 1.2, sz = e.z + Math.cos(e.yaw) * e.r * 1.2, sy = e.y + e.h * 0.42;
    let dx = tx - sx, dy = ty - sy, dz = tz - sz;
    const L = Math.hypot(dx, dy, dz) || 1;
    dx /= L; dy /= L; dz /= L;
    if (spread) { const a = Math.atan2(dx, dz) + spread; const h = Math.hypot(dx, dz); dx = Math.sin(a) * h; dz = Math.cos(a) * h; }
    eBul.push({ x: sx, y: sy, z: sz, vx: dx * speed, vy: dy * speed, vz: dz * speed, r, c: C(col), dmg: dmg, life: 6 });
    sfx.shoot("enemy");
  }
  function updateEnemy(e, dt) {
    const ox = e.x, oz = e.z;
    updateEnemyInner(e, dt);
    if (!e.gone) e.egg.update(dt, Math.hypot(e.x - ox, e.z - oz) / Math.max(dt, 1e-4));
  }
  function updateEnemyInner(e, dt) {
    e.flash = Math.max(0, e.flash - dt); e.squash = Math.max(0, e.squash - dt);
    for (const m of e.mats) m.emissiveIntensity = e.flash > 0 ? 0.7 : 0;
    e.t += dt;
    const sq = e.squash > 0 ? Math.sin(e.squash / 0.18 * Math.PI) * 0.12 : 0;
    e.obj.scale.set(e.d.s * (1 + sq), e.d.s * (1 - sq), e.d.s * (1 + sq));

    if (e.state === "die") {
      e.obj.position.set(e.x, e.y, e.z);
      if (e.t > (e.type === "boss" ? 1.6 : 0.55)) { removeEnemy(e); e.gone = true; }
      return;
    }
    if (e.state === "spawn") {
      const p = e.pipe, ex = p.exit[0], ez = p.exit[1];
      if (e.t < 0.3) e.y = p.top - 1.2 + (e.t / 0.3) * 1.2;
      else {
        const k = Math.min(1, (e.t - 0.3) / 0.55), g = groundAt(ex, ez);
        e.x = p.x + (ex - p.x) * k; e.z = p.z + (ez - p.z) * k;
        e.y = p.top + (g - p.top) * k + Math.sin(k * Math.PI) * 1.3;
        e.yaw = Math.atan2(ex - p.x, ez - p.z);
        if (k >= 1) { e.state = "move"; e.onGround = true; e.y = g; play(e, "walk"); }
      }
      e.obj.position.set(e.x, e.y, e.z); e.obj.rotation.y = e.yaw;
      return;
    }
    if (e.state === "drop") {   // 大王从天而降
      e.vy -= GRAV * 0.6 * dt; e.y += e.vy * dt;
      const g = groundAt(e.x, e.z);
      if (e.y <= g) { e.y = g; e.vy = 0; e.onGround = true; e.state = "move"; play(e, "walk"); e.cd = 3; shockwave(e, 12, 15); ui.banner("蛋仔大王", "打它的脑门伤害更高！"); }
      e.obj.position.set(e.x, e.y, e.z);
      return;
    }

    const dx = P.x - e.x, dz = P.z - e.z, dist = Math.hypot(dx, dz) || 0.001, dy = P.y - e.y;
    const toP = Math.atan2(dx, dz);
    e.losT -= dt;
    if (e.losT <= 0) { e.losT = 0.25 + Math.random() * 0.1; e.los = level.los(e.x, e.y + e.h * 0.7, e.z, P.x, P.y + 1.3, P.z); }
    e.cd -= dt;
    let mvx = 0, mvz = 0, speed = e.spd, face = null;

    if (e.type === "boss") return bossAI(e, dt, dx, dz, dist, toP);

    if (e.state === "attack") {
      face = toP;
      if (e.d.atk === "shoot") {
        if (!e.hitDone && e.t > 0.32) {
          e.hitDone = true;
          const lead = 0.35 * Math.min(1, dist / 14);
          enemyShoot(e, P.x + P.vx * lead, P.y + 1.1, P.z + P.vz * lead, 13 * G.diff.spd, 0.24, e.d.dmg, "#ff3d8b");
        }
        if (e.t > 0.7) { e.state = "move"; e.cd = e.d.cd * rand(0.8, 1.3); }
      } else {
        if (!e.hitDone && e.t > 0.36) {
          e.hitDone = true;
          if (dist < e.d.reach + P_R + 0.35 && Math.abs(dy) < 1.4 && P.alive) {
            hurtPlayer(e.d.dmg, e.x, e.z);
            P.vx += dx / dist * (e.d.heavy ? 9 : 5); P.vz += dz / dist * (e.d.heavy ? 9 : 5); P.vy = Math.max(P.vy, e.d.heavy ? 4 : 2.5); P.onGround = false;
          }
        }
        if (e.t > 0.75) { e.state = "move"; e.cd = rand(0.6, 1.1); }
      }
    } else {
      // 走位
      if (e.d.atk === "shoot" && e.los && dist < e.d.range) {
        face = toP;
        if (dist > e.d.keep + 2) { const n = level.nextStep(e.x, e.z); const tx = n ? n[0] : P.x, tz = n ? n[1] : P.z; const L = Math.hypot(tx - e.x, tz - e.z) || 1; mvx = (tx - e.x) / L; mvz = (tz - e.z) / L; }
        else if (dist < e.d.keep - 2.5) { mvx = -dx / dist; mvz = -dz / dist; speed *= 0.8; }
        else { mvx = (-dz / dist) * e.strafe; mvz = (dx / dist) * e.strafe; speed *= 0.6; if (Math.random() < dt * 0.4) e.strafe *= -1; }
        if (e.cd <= 0 && P.alive) { e.state = "attack"; e.t = 0; e.hitDone = false; play(e, "holding-right-shoot", 0.1, true, 0.5); }
      } else {
        const near = dist < e.d.reach + P_R + 0.15 && Math.abs(dy) < 1.2;
        if (near && e.d.atk === "melee") {
          face = toP;
          if (e.cd <= 0 && P.alive) { e.state = "attack"; e.t = 0; e.hitDone = false; play(e, e.d.heavy ? "attack-melee-right" : "attack-kick-right", 0.08, true, e.d.heavy ? 0.8 : 1.1); }
        } else {
          let tx, tz;
          if (e.los && dist < 7 && Math.abs(dy) < STEP) { tx = P.x; tz = P.z; }
          else { const n = level.nextStep(e.x, e.z); if (n) { tx = n[0]; tz = n[1]; } else { tx = P.x; tz = P.z; } }
          const L = Math.hypot(tx - e.x, tz - e.z) || 1;
          mvx = (tx - e.x) / L; mvz = (tz - e.z) / L;
          if (e.type === "dasher") { e.zig += dt * 5; const z = Math.sin(e.zig) * 0.45; const ox = -mvz * z, oz = mvx * z; mvx += ox; mvz += oz; }
        }
      }
    }
    // 互相挤开
    for (const o of enemies) {
      if (o === e || o.dead || o.state === "spawn") continue;
      const sx = e.x - o.x, sz = e.z - o.z, sd = Math.hypot(sx, sz), min = e.r + o.r;
      if (sd < min && sd > 0.001) { const k = (min - sd) / min; mvx += (sx / sd) * k * 1.6; mvz += (sz / sd) * k * 1.6; }
    }
    // 不要贴进玩家
    if (dist < e.r + P_R + 0.1) { mvx -= dx / dist; mvz -= dz / dist; }
    const ml = Math.hypot(mvx, mvz);
    if (ml > 1) { mvx /= ml; mvz /= ml; }
    const moving = ml > 0.1 && e.state === "move";
    let sx = mvx * speed * dt, sz = mvz * speed * dt;
    if (level.hasVoid && (sx || sz) && level.probe(e.x + mvx * (e.r + 0.4), e.z + mvz * (e.r + 0.4), 0.2, e.y, e.step).ground < e.y - 1.2) { sx = 0; sz = 0; }   // 别自己走下悬崖
    moveEnt(e, sx + e.kx * dt, sz + e.kz * dt);
    e.kx *= Math.max(0, 1 - dt * 8); e.kz *= Math.max(0, 1 - dt * 8);
    vertical(e, dt);
    if (e.y < -7 && !e.dead) { killEnemy(e, false); e.t = 9; return; }   // 被打下浮岛
    // 卡住了就换个方向
    e.stuckT += dt;
    if (e.stuckT > 1.2) {
      if (moving && Math.hypot(e.x - e.lastX, e.z - e.lastZ) < 0.3) { e.kx += rand(-3, 3); e.kz += rand(-3, 3); e.strafe *= -1; }
      e.stuckT = 0; e.lastX = e.x; e.lastZ = e.z;
    }
    if (face == null && moving) face = Math.atan2(mvx, mvz);
    if (face != null) e.yaw += angDiff(face, e.yaw) * Math.min(1, dt * 10);
    if (e.state === "move") play(e, moving ? (speed > 4.5 ? "sprint" : "walk") : "idle");
    e.obj.position.set(e.x, e.y, e.z); e.obj.rotation.y = e.yaw;
  }

  function shockwave(e, R, dmg) {
    G.shock = { x: e.x, z: e.z, y: e.y, r: 0.5, R, dmg, hit: false };
    P.shake = Math.min(0.8, P.shake + 0.5);
    sfx.stomp();
  }
  function bossAI(e, dt, dx, dz, dist, toP) {
    const ph2 = e.hp < e.max * 0.5;
    e.summonT -= dt;
    let mvx = 0, mvz = 0;
    if (e.state === "move") {
      mvx = dx / dist; mvz = dz / dist;
      if (dist < e.r + 1.5) mvx = mvz = 0;
      if (e.cd <= 0) {
        const r = Math.random();
        e.atk = dist < 9 && r < 0.45 ? "stomp" : r < 0.72 ? "ring" : "volley";
        e.state = "attack"; e.t = 0; e.shots = 0; e.hitDone = false;
        if (e.atk === "stomp") { e.vy = 10; e.onGround = false; play(e, "jump", 0.1, true, 0.8); }
        else play(e, e.atk === "ring" ? "emote-yes" : "attack-melee-right", 0.15, true, 0.7);
      }
      if (e.summonT <= 0 && alive() < 7) {
        e.summonT = ph2 ? 12 : 16;
        for (let i = 0; i < 3; i++) setTimeout(() => G.state === "play" && G.boss && spawn(Math.random() < 0.6 ? "grunt" : "dasher"), i * 450);
      }
      play(e, mvx || mvz ? "walk" : "idle");
    } else {
      if (e.atk === "ring") {
        const times = ph2 ? [0.7, 1.05] : [0.7];
        if (e.shots < times.length && e.t > times[e.shots]) {
          const n = ph2 ? 26 : 18, off = e.shots * Math.PI / n;
          for (let i = 0; i < n; i++) {
            const a = (i / n) * Math.PI * 2 + off;
            eBul.push({ x: e.x + Math.sin(a) * e.r, y: e.y + 1.4, z: e.z + Math.cos(a) * e.r, vx: Math.sin(a) * 9, vy: 0, vz: Math.cos(a) * 9, r: 0.42, c: C("#b04dff"), dmg: 10, life: 5 });
          }
          e.shots++; sfx.shoot("launcher");
        }
        if (e.t > 1.5) { e.state = "move"; e.cd = ph2 ? 1.8 : 2.6; }
      } else if (e.atk === "volley") {
        const times = [0.4, 0.75, 1.1, ...(ph2 ? [1.45] : [])];
        if (e.shots < times.length && e.t > times[e.shots]) {
          for (let k = -2; k <= 2; k++) enemyShoot(e, P.x, P.y + 1, P.z, 14 * G.diff.spd, 0.36, 8, "#ff3d8b", k * 0.17);
          e.shots++;
        }
        if (e.t > times[times.length - 1] + 0.4) { e.state = "move"; e.cd = ph2 ? 1.6 : 2.4; }
      } else if (e.atk === "stomp") {
        mvx = dx / dist * 1.6; mvz = dz / dist * 1.6;
        if (e.onGround && e.t > 0.2 && !e.hitDone) { e.hitDone = true; shockwave(e, 10, 20); e.t = 0.2; }
        if (e.hitDone && e.t > 0.7) { e.state = "move"; e.cd = ph2 ? 1.5 : 2.2; }
      }
    }
    e.yaw += angDiff(toP, e.yaw) * Math.min(1, dt * 4);
    if (level.hasVoid && (mvx || mvz) && level.probe(e.x + mvx * (e.r + 0.6), e.z + mvz * (e.r + 0.6), 0.3, e.y, e.step, false).ground < e.y - 1.2) mvx = mvz = 0;
    moveEnt(e, mvx * e.spd * (ph2 ? 1.25 : 1) * dt, mvz * e.spd * (ph2 ? 1.25 : 1) * dt, false);
    vertical(e, dt, false);
    e.obj.position.set(e.x, e.y, e.z); e.obj.rotation.y = e.yaw;
  }

  /* ---------- 每帧 ---------- */
  function update(dt) {
    if (G.state !== "play") return;
    G.time += dt;
    // 视角
    if (P.alive) {
      let lx = input.lookX, ly = input.lookY;
      if (input.mode !== "kbm" && store.set.aimAssist) {
        const t = assistTarget();
        if (t) {
          const k = G.diff.assist;
          if (t.ang < 0.05) { lx *= 0.55; ly *= 0.55; }              // 准星在目标附近时变慢
          const moving = Math.hypot(input.moveX, input.moveY) > 0.2 || input.fire || Math.abs(input.lookX) > 0.0005;
          if (moving) { const s = Math.min(1, dt * 3.2) * 0.38 * k; P.yaw += t.dyaw * s; P.pitch += t.dpitch * s; }
        }
      }
      P.yaw += lx; P.pitch = clamp(P.pitch + ly, -1.45, 1.45);
    }
    // 移动
    P.jumpBuf = input.jump ? 0.15 : Math.max(0, P.jumpBuf - dt);
    P.coyote = P.onGround ? 0.1 : Math.max(0, P.coyote - dt);
    const aiming = input.aim && P.alive;
    P.aimK += ((aiming ? 1 : 0) - P.aimK) * Math.min(1, dt * 12);
    if (P.alive) {
      const fx0 = -Math.sin(P.yaw), fz0 = -Math.cos(P.yaw), rx = Math.cos(P.yaw), rz = -Math.sin(P.yaw);
      const sprint = input.sprint && input.moveY > 0.3 && !aiming;
      const sp = (sprint ? 9.2 : 6.2) * (aiming ? 0.7 : 1);
      const wx = (fx0 * input.moveY + rx * input.moveX) * sp, wz = (fz0 * input.moveY + rz * input.moveX) * sp;
      const acc = P.onGround ? 12 : 3.2;
      P.vx += (wx - P.vx) * Math.min(1, dt * acc); P.vz += (wz - P.vz) * Math.min(1, dt * acc);
      if (P.jumpBuf > 0 && P.coyote > 0) { P.vy = 7.4; P.onGround = false; P.coyote = 0; P.jumpBuf = 0; sfx.jump(); }
    } else { P.vx *= 0.9; P.vz *= 0.9; }
    moveEnt(P, P.vx * dt, P.vz * dt);
    const wasAir = !P.onGround;
    if (vertical(P, dt) && wasAir && P.lastY - P.y > 0.6) sfx.land();
    if (P.onGround) P.lastY = P.y;
    // 掉出浮岛：回到出生点，扣一点血
    if (P.y < -7 && P.alive) {
      const s = level.spawn; Object.assign(P, { x: s.x, y: s.y + 0.5, z: s.z, vx: 0, vy: 0, vz: 0, camY: s.y + EYE });
      ui.toast("掉下去了！回到出生点"); hurtPlayer(15, P.x, P.z + 1);
    }
    for (const s of level.springs) {
      if (P.onGround && Math.hypot(P.x - s.x, P.z - s.z) < 0.8 && Math.abs(P.y - s.y) < 0.4) { P.vy = 13.5; P.onGround = false; sfx.spring(); fx.pop(s.x, s.y + 0.4, s.z, 0.8, "#ffd84d", 0.3); }
    }
    const hsp = Math.hypot(P.vx, P.vz);
    if (P.onGround && hsp > 1) { P.bob += dt * hsp * 1.45; P.stepT -= dt * hsp; if (P.stepT < 0) { P.stepT = 2.2; sfx.step(); } }
    // 武器
    const w = W[P.wi];
    if (input.slot >= 0) switchTo(input.slot);
    if (input.next) cycle(input.next);
    P.switchT = Math.max(0, P.switchT - dt);
    W.forEach((x) => (x.cd -= dt));
    P.spreadAdd = Math.max(0, P.spreadAdd - dt * 0.06);
    if (P.reloadT > 0) { P.reloadT -= dt; ui.ammo(w, 1 - P.reloadT / w.reload); if (P.reloadT <= 0) { w.ammo = w.mag; ui.ammo(w, 0); } }
    if (input.reload) startReload();
    let want = input.fire;
    const af = store.set.autoFire === "on" || (store.set.autoFire === "auto" && input.mode === "touch");
    let onTarget = false;
    if (P.alive) {
      camera.getWorldDirection(fwd);
      const tr = trace(camera.position, fwd, w.range, af ? 0.18 : 0);
      onTarget = !!tr.e;
      if (af && onTarget) want = true;
    }
    ui.cross(onTarget, (P.aimK > 0.5 ? w.aimSpread : w.spread) + P.spreadAdd + hsp / 9 * 0.012 + (P.onGround ? 0 : 0.02));
    if (want && P.alive && P.switchT <= 0 && P.reloadT <= 0 && w.cd <= 0) {
      if (w.ammo > 0) fire(w); else { sfx.empty(); startReload(); w.cd = 0.25; }
    }
    if (P.fever > 0) { P.fever -= dt; if (P.fever <= 0) ui.fever(false); }
    G.comboT -= dt;
    if (G.comboT <= 0 && G.combo) { G.combo = 0; ui.score(G.score, 0, 1); }

    // 玩家子弹
    for (let i = pBul.length - 1; i >= 0; i--) {
      const b = pBul[i];
      b.life -= dt;
      if (b.w.grav) b.vy -= b.w.grav * dt;
      const sx = b.vx * dt, sy = b.vy * dt, sz = b.vz * dt, L = Math.hypot(sx, sy, sz);
      const d = { x: sx / L, y: sy / L, z: sz / L };
      let hitE = null, hitT = L, head = false;
      for (const e of enemies) { if (e.dead) continue; const h = rayCyl(b, d, e, hitT, b.r * 0.6); if (h) { hitE = e; hitT = h.t; head = h.head; } }
      let wallT = Infinity;
      for (let t = 0.3; t < hitT + 0.3; t += 0.3) { const tt = Math.min(t, hitT); if (level.solidAt(b.x + d.x * tt, b.y + d.y * tt, b.z + d.z * tt)) { wallT = tt; break; } if (tt >= hitT) break; }
      if (hitE && hitT <= wallT) {
        const px = b.x + d.x * hitT, py = b.y + d.y * hitT, pz = b.z + d.z * hitT;
        if (b.w.splash) explode(px, py, pz, b.w);
        else {
          let dmg = b.w.dmg; b.dist += hitT;
          if (b.w.falloff && b.dist > b.w.falloff) dmg *= 0.55;
          hurtEnemy(hitE, dmg, head, d.x * 0.6, d.z * 0.6);
          fx.pop(px, py, pz, b.r * 3, b.w.color, 0.22);
        }
        pBul.splice(i, 1); continue;
      }
      if (wallT < Infinity || b.life <= 0) {
        const t = wallT < Infinity ? wallT : 0;
        const px = b.x + d.x * t, py = b.y + d.y * t, pz = b.z + d.z * t;
        if (b.w.splash) explode(px, py, pz, b.w); else fx.pop(px, py, pz, b.r * 2.6, b.w.color, 0.22);
        pBul.splice(i, 1); continue;
      }
      b.x += sx; b.y += sy; b.z += sz; b.dist += L;
    }
    // 敌人子弹
    for (let i = eBul.length - 1; i >= 0; i--) {
      const b = eBul[i];
      b.life -= dt; b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt;
      const pd = Math.hypot(b.x - P.x, b.z - P.z);
      if (P.alive && pd < P_R + b.r && b.y > P.y - b.r && b.y < P.y + P_H + b.r) {
        hurtPlayer(b.dmg, b.x - b.vx, b.z - b.vz); fx.pop(b.x, b.y, b.z, b.r * 2.2, "#ff3d8b", 0.25); eBul.splice(i, 1); continue;
      }
      if (b.life <= 0 || level.solidAt(b.x, b.y, b.z)) { fx.pop(b.x, b.y, b.z, b.r * 2, "#ff8fcf", 0.2); eBul.splice(i, 1); }
    }
    // 敌人
    level.updateField(P.x, P.z);
    for (const e of enemies) updateEnemy(e, dt);
    for (let i = enemies.length - 1; i >= 0; i--) if (enemies[i].gone) enemies.splice(i, 1);
    // 冲击波
    if (G.shock) {
      const s = G.shock;
      s.r += dt * 14;
      const n = Math.round(Math.max(8, s.r * 2.2) * Q.fx);
      for (let k = 0; k < n; k++) { const a = Math.random() * 6.283; fx.pop(s.x + Math.sin(a) * s.r, s.y + 0.3, s.z + Math.cos(a) * s.r, 0.45, "#c9a8ff", 0.25); }
      const pd = Math.hypot(P.x - s.x, P.z - s.z);
      if (!s.hit && Math.abs(pd - s.r) < 1 && P.onGround && Math.abs(P.y - s.y) < 1.6) {
        s.hit = true; hurtPlayer(s.dmg, s.x, s.z);
        const L = pd || 1; P.vx += (P.x - s.x) / L * 8; P.vz += (P.z - s.z) / L * 8; P.vy = 6; P.onGround = false;
      }
      if (s.r > s.R) G.shock = null;
    }
    // 道具
    for (let i = pickups.length - 1; i >= 0; i--) {
      const p = pickups[i];
      p.t += dt; p.life -= dt;
      const d = Math.hypot(P.x - p.x, P.z - p.z), dy = P.y - p.y;
      if (d < 3.5 && Math.abs(dy) < 2.5 && P.alive) { p.x += (P.x - p.x) * Math.min(1, dt * 5); p.z += (P.z - p.z) * Math.min(1, dt * 5); p.y += (P.y - p.y) * Math.min(1, dt * 5); }
      if (d < 1.1 && Math.abs(dy) < 2 && P.alive) {
        if (p.kind === "heart") { if (P.hp >= P.max) continue; P.hp = Math.min(P.max, P.hp + 30); ui.hp(P.hp, P.max); ui.toast("❤ 生命 +30"); }
        else { P.fever = 8; ui.fever(true); ui.toast("★ 糖果狂热！伤害翻倍"); }
        sfx.pickup(); fx.confetti(p.x, p.y + 0.8, p.z, 14, 3);
        scene.remove(p.obj); pickups.splice(i, 1); continue;
      }
      if (p.life <= 0) { fx.pop(p.x, p.y + 0.6, p.z, 0.6, "#ffffff", 0.3); scene.remove(p.obj); pickups.splice(i, 1); continue; }
      p.obj.position.set(p.x, p.y + 0.55 + Math.sin(p.t * 3) * 0.15, p.z);
      p.obj.rotation.y = p.t * 2.2;
      if (p.life < 4) p.obj.visible = Math.sin(p.t * 20) > -0.3;
    }
    // 波次
    if (P.alive && !G.endT) {
      if (G.phase === "break") { G.timer -= dt; if (G.timer <= 0) startWave(G.wave + 1); }
      else if (G.phase === "fight") {
        G.spawnT -= dt;
        const cap = G.boss ? Q.maxAlive - 3 : Q.maxAlive;
        if (G.queue.length && G.spawnT <= 0 && alive() < cap) {
          spawn(G.queue.shift());
          G.spawnT = G.boss ? 3.2 : Math.max(0.35, 1.0 - G.wave * 0.06);
        }
        const left = G.queue.length + alive();
        ui.wave(G.wave, WAVES.length, left);
        if (!left && !G.boss) { if (G.wave >= WAVES.length) end(true); else waveClear(); }
      }
    }
    if (G.endT) { G.endT -= dt; if (Math.random() < dt * 8) { const [x, y, z] = level.randomOpen(0); fx.confetti(x, y + 4, z, 30, 6); } if (G.endT <= 0) end(true); }
    if (!P.alive) { P.deadT += dt; if (P.deadT > 1.8) end(false); }

    // 摄像机
    const targetY = P.y + (P.alive ? EYE : 0.5);
    P.camY = Math.abs(targetY - P.camY) > 1.2 ? targetY : P.camY + (targetY - P.camY) * Math.min(1, dt * 16);
    P.shake = Math.max(0, P.shake - dt * 1.6);
    const sh = P.shake * P.shake * 0.35;
    const bobY = P.onGround ? Math.abs(Math.cos(P.bob)) * 0.045 * Math.min(1, hsp / 6) : 0;
    camera.position.set(P.x + rand(-sh, sh), P.camY - bobY + rand(-sh, sh), P.z + rand(-sh, sh));
    camera.rotation.set(P.pitch, P.yaw, P.alive ? 0 : Math.min(0.5, P.deadT * 0.6));
    const baseFov = store.set.fov;
    const fov = baseFov * (1 - P.aimK * 0.25) + (hsp > 7 && P.alive ? 4 : 0);
    if (Math.abs(camera.fov - fov) > 0.05) { camera.fov += (fov - camera.fov) * Math.min(1, dt * 10); camera.updateProjectionMatrix(); }
    camera.updateMatrixWorld();
    // 枪模：晃动、后坐、换弹、切枪
    P.recoil *= Math.max(0, 1 - dt * 10);
    const g = guns[P.wi], cfg = W[P.wi].vm;
    const rl = P.reloadT > 0 ? Math.sin((1 - P.reloadT / w.reload) * Math.PI) : 0;
    const sw = P.switchT / 0.32;
    const ax = cfg[0] * (1 - P.aimK), ay = cfg[1] + P.aimK * 0.09;
    g.holder.position.set(ax + Math.sin(P.bob) * 0.012 * (1 - P.aimK), ay - bobY * 0.4 - rl * 0.12 - sw * 0.35, cfg[2] + P.recoil * 0.25);
    g.holder.rotation.set(P.recoil * 0.9 - rl * 0.7 - sw * 0.6, rl * 0.25 + clamp(-input.lookX * 2, -0.08, 0.08), rl * 0.4);
    g.holder.visible = P.alive;
    flashT -= dt;
    flash.visible = flashT > 0 && P.alive;
    if (flash.visible) { g.holder.updateMatrix(); flash.position.copy(g.muzzle).applyMatrix4(g.holder.matrix); flash.scale.setScalar(W[P.wi].r * rand(1.2, 1.9)); flash.material.color.set(W[P.wi].color).lerp(C("#ffffff"), 0.5); }
    vmCam.fov = 58 * (1 - P.aimK * 0.12); vmCam.updateProjectionMatrix();

    // 特效
    const projs = pBul.concat(eBul);
    const shadows = [];
    for (const e of enemies) if (!e.dead || e.t < 0.4) shadows.push({ x: e.x, y: groundAt(e.x, e.z), z: e.z, r: e.r * 1.3 });
    for (const p of pickups) shadows.push({ x: p.x, y: p.y, z: p.z, r: 0.45 });
    fx.update(dt, projs, shadows, groundAt);
  }

  // 辅助瞄准：找离准星最近的目标
  function assistTarget() {
    camera.getWorldDirection(fwd);
    let best = null, ba = 0.11 * G.diff.assist;
    for (const e of enemies) {
      if (e.dead || e.state === "spawn") continue;
      const cx = e.x - camera.position.x, cy = e.y + e.h * 0.55 - camera.position.y, cz = e.z - camera.position.z;
      const L = Math.hypot(cx, cy, cz);
      if (L > 40 || L < 0.5) continue;
      const ang = Math.acos(clamp((cx * fwd.x + cy * fwd.y + cz * fwd.z) / L, -1, 1));
      if (ang < ba && e.los) { ba = ang; best = { ang, dyaw: angDiff(Math.atan2(-cx, -cz), P.yaw), dpitch: Math.atan2(cy, Math.hypot(cx, cz)) - P.pitch }; }
    }
    return best;
  }

  // 测试用：自动玩（?bot）
  function bot(dt) {
    let t = null, td = 1e9;
    for (const e of enemies) { if (e.dead || e.state === "spawn") continue; const d = Math.hypot(e.x - P.x, e.z - P.z); if (d < td) { td = d; t = e; } }
    input.fire = false;
    if (!t) { input.moveY = 0; return; }
    const yaw = Math.atan2(-(t.x - P.x), -(t.z - P.z));
    const pitch = Math.atan2(t.y + t.h * 0.5 - (P.y + EYE), td);
    P.yaw += angDiff(yaw, P.yaw) * Math.min(1, dt * 6); P.pitch += (pitch - P.pitch) * Math.min(1, dt * 6);
    input.fire = Math.abs(angDiff(yaw, P.yaw)) < 0.12;
    input.moveY = td > 8 ? 1 : td < 4 ? -1 : 0; input.moveX = Math.sin(G.time * 0.7);
  }

  return { start, update, end, P, G, W, enemies, pickups, bot, switchTo, spawn, setLevel: (l) => { level = l; }, startWave: (n) => { G.wave = n - 1; G.phase = "break"; G.timer = 0.01; W.forEach((w) => (w.unlocked = true)); ui.slots(W, P.wi); } };
}

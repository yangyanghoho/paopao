// 音效与音乐：全部用 Web Audio 实时合成，不需要音频文件
let ctx = null, master, sfxBus, musBus, noiseBuf;
const vol = { sfx: 0.8, music: 0.45 };
const last = {};
const gate = (k, ms) => { const t = performance.now(); if (t - (last[k] || 0) < ms) return false; last[k] = t; return true; };

function init() {
  if (ctx) return true;
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return false;
  ctx = new AC();
  master = ctx.createGain(); master.connect(ctx.destination);
  const comp = ctx.createDynamicsCompressor(); comp.threshold.value = -14; comp.ratio.value = 4; comp.connect(master);
  sfxBus = ctx.createGain(); sfxBus.connect(comp);
  musBus = ctx.createGain(); musBus.connect(comp);
  noiseBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
  const d = noiseBuf.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  setVol(vol.sfx, vol.music);
  return true;
}
export function unlock() {
  if (!init()) return;
  if (ctx.state !== "running") ctx.resume().catch(() => {});
}
export function setVol(s, m) {
  vol.sfx = s; vol.music = m;
  if (!ctx) return;
  sfxBus.gain.value = s * 0.9;
  musBus.gain.value = m * 0.5;
}
export function suspend(on) { if (ctx) (on ? ctx.suspend() : ctx.resume()).catch(() => {}); }
const ok = () => ctx && ctx.state === "running";

// 一个音：频率可以滑动，带包络
function tone(f, dur, g = 0.2, type = "sine", at = 0, f2 = 0, bus = sfxBus, lp = 0) {
  const t = ctx.currentTime + at;
  const o = ctx.createOscillator(), a = ctx.createGain();
  o.type = type; o.frequency.setValueAtTime(f, t);
  if (f2) o.frequency.exponentialRampToValueAtTime(Math.max(20, f2), t + dur);
  a.gain.setValueAtTime(0.0001, t);
  a.gain.exponentialRampToValueAtTime(g, t + 0.008);
  a.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  let node = o;
  if (lp) { const fl = ctx.createBiquadFilter(); fl.type = "lowpass"; fl.frequency.value = lp; o.connect(fl); node = fl; }
  node.connect(a); a.connect(bus);
  o.start(t); o.stop(t + dur + 0.05);
}
function noise(dur, g = 0.2, type = "bandpass", f = 1200, f2 = 0, at = 0, bus = sfxBus, q = 1) {
  const t = ctx.currentTime + at;
  const s = ctx.createBufferSource(), fl = ctx.createBiquadFilter(), a = ctx.createGain();
  s.buffer = noiseBuf; s.loop = true;
  fl.type = type; fl.Q.value = q; fl.frequency.setValueAtTime(f, t);
  if (f2) fl.frequency.exponentialRampToValueAtTime(f2, t + dur);
  a.gain.setValueAtTime(0.0001, t);
  a.gain.exponentialRampToValueAtTime(g, t + 0.005);
  a.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  s.connect(fl); fl.connect(a); a.connect(bus);
  s.start(t, Math.random()); s.stop(t + dur + 0.05);
}

export const sfx = {
  shoot(kind) {
    if (!ok()) return;
    const v = 0.9 + Math.random() * 0.2;
    if (kind === "pistol") { tone(900 * v, 0.12, 0.22, "sine", 0, 260); noise(0.05, 0.08, "highpass", 3000); }
    else if (kind === "smg") { if (!gate("smg", 50)) return; tone(1200 * v, 0.07, 0.14, "sine", 0, 420); noise(0.03, 0.05, "highpass", 4000); }
    else if (kind === "shotgun") { tone(260 * v, 0.22, 0.3, "triangle", 0, 70); noise(0.18, 0.22, "lowpass", 2400, 300); tone(700, 0.1, 0.1, "sine", 0.02, 1400); }
    else if (kind === "launcher") { tone(180, 0.3, 0.32, "sine", 0, 60); noise(0.12, 0.12, "bandpass", 600, 200); tone(520, 0.18, 0.08, "triangle", 0.05, 980); }
    else if (kind === "enemy") { if (!gate("eshot", 70)) return; tone(500 * v, 0.14, 0.08, "triangle", 0, 900); }
  },
  hit(crit) { if (!ok() || !gate("hit", 30)) return; tone(crit ? 1760 : 1180, crit ? 0.12 : 0.07, crit ? 0.16 : 0.1, "triangle", 0, crit ? 2400 : 1500); },
  pop(big = 1) {
    if (!ok() || !gate("pop", 40)) return;
    tone(320 / big, 0.16 * big, 0.28, "sine", 0, 1400 / big); noise(0.08 * big, 0.2, "bandpass", 2500 / big, 600, 0, sfxBus, 2);
    tone(1500, 0.08, 0.06, "sine", 0.06, 2600);
  },
  splat() { if (!ok()) return; noise(0.35, 0.3, "lowpass", 1800, 200); tone(140, 0.35, 0.3, "sine", 0, 50); tone(600, 0.2, 0.08, "triangle", 0.04, 1600); },
  hurt() { if (!ok() || !gate("hurt", 120)) return; tone(220, 0.25, 0.25, "sawtooth", 0, 90, sfxBus, 900); noise(0.15, 0.12, "lowpass", 900); },
  pickup() { if (!ok()) return; [880, 1175, 1568].forEach((f, i) => tone(f, 0.14, 0.13, "triangle", i * 0.06)); },
  reload() { if (!ok()) return; noise(0.04, 0.12, "highpass", 2500, 0, 0); noise(0.05, 0.14, "bandpass", 1600, 0, 0.18); tone(660, 0.06, 0.06, "square", 0.2, 0, sfxBus, 2000); },
  empty() { if (!ok() || !gate("empty", 200)) return; noise(0.03, 0.08, "highpass", 3000); },
  swap() { if (!ok()) return; tone(520, 0.06, 0.08, "triangle", 0, 780); noise(0.04, 0.05, "highpass", 2000, 0, 0.05); },
  jump() { if (!ok()) return; tone(300, 0.15, 0.08, "sine", 0, 620); },
  spring() { if (!ok()) return; tone(200, 0.35, 0.2, "triangle", 0, 900); tone(400, 0.3, 0.06, "sine", 0.04, 1600); },
  land() { if (!ok() || !gate("land", 150)) return; noise(0.08, 0.1, "lowpass", 600); },
  step() { if (!ok()) return; noise(0.05, 0.035, "lowpass", 900, 0, 0, sfxBus, 0.7); },
  wave() { if (!ok()) return; [523, 659, 784, 1047].forEach((f, i) => tone(f, 0.22, 0.14, "triangle", i * 0.09)); },
  clear() { if (!ok()) return; [784, 988, 1175, 1568].forEach((f, i) => tone(f, 0.25, 0.12, "triangle", i * 0.08)); },
  boss() { if (!ok()) return; [110, 104, 98].forEach((f, i) => tone(f, 0.5, 0.28, "sawtooth", i * 0.35, 0, sfxBus, 600)); noise(1.2, 0.12, "lowpass", 400, 80); },
  stomp() { if (!ok()) return; tone(90, 0.5, 0.4, "sine", 0, 35); noise(0.4, 0.25, "lowpass", 500, 60); },
  unlock() { if (!ok()) return; [659, 784, 988, 1319, 1568].forEach((f, i) => tone(f, 0.2, 0.12, "triangle", i * 0.07)); },
  ui() { if (!ok()) return; tone(880, 0.06, 0.06, "triangle", 0, 1100); },
};

/* ---------- 背景音乐：简单的 8-bit 风格循环 ---------- */
let musTimer = 0, musStep = 0, musNext = 0, musMode = "";
const SONGS = {
  play: { bpm: 124, chords: [[60, 64, 67], [57, 60, 64], [53, 57, 60], [55, 59, 62]] },   // C Am F G
  boss: { bpm: 140, chords: [[57, 60, 64], [53, 57, 60], [55, 58, 62], [52, 56, 59]] },   // Am F Gm E
  menu: { bpm: 96, chords: [[60, 64, 67], [65, 69, 72], [57, 60, 64], [55, 59, 62]] },
};
const mtof = (m) => 440 * 2 ** ((m - 69) / 12);
function schedule() {
  const s = SONGS[musMode];
  const spb = 60 / s.bpm / 2;   // 八分音符
  while (musNext < ctx.currentTime + 0.15) {
    const at = musNext - ctx.currentTime;
    const bar = Math.floor(musStep / 8) % 4, st = musStep % 8, ch = s.chords[bar];
    // 低音
    if (st % 4 === 0) tone(mtof(ch[0] - 24), spb * 1.8, 0.16, "triangle", at, 0, musBus);
    if (st === 6) tone(mtof(ch[0] - 12), spb * 0.9, 0.1, "triangle", at, 0, musBus);
    // 琶音
    const ar = [0, 1, 2, 1, 2, 0, 1, 2][st];
    tone(mtof(ch[ar] + 12), spb * 0.8, musMode === "menu" ? 0.05 : 0.06, "square", at, 0, musBus, 2400);
    // 鼓
    if (musMode !== "menu") {
      if (st % 4 === 0) tone(140, 0.12, 0.22, "sine", at, 45, musBus);
      if (st % 4 === 2) noise(0.08, 0.07, "bandpass", 1800, 0, at, musBus);
      noise(0.025, 0.025, "highpass", 7000, 0, at, musBus);
    }
    musStep++; musNext += spb;
  }
}
export function music(mode) {
  if (!ctx || mode === musMode) return;
  musMode = mode;
  clearInterval(musTimer);
  if (!mode) return;
  musStep = 0; musNext = ctx.currentTime + 0.05;
  musTimer = setInterval(() => ok() && schedule(), 40);
}

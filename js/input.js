// 输入：键鼠（指针锁定）、触屏（浮动摇杆 + 拖动视角 + 按钮）、手柄、陀螺仪
import { store } from "./store.js";

const $ = (s) => document.querySelector(s);
export const input = {
  mode: matchMedia("(pointer: coarse)").matches ? "touch" : "kbm",   // 最近一次使用的方式：kbm / touch / pad
  moveX: 0, moveY: 0,          // -1..1，Y 正为前进
  lookX: 0, lookY: 0,          // 本帧累计的视角变化（弧度）
  fire: false, aim: false, sprint: false,
  jump: false, reload: false, next: 0, slot: -1, pause: false,   // 一次性事件，每帧读完清空
  padConnected: false, locked: false,
  aimToggle: false,
};
const keys = new Set();
let onMode = () => {};
export const setModeListener = (fn) => { onMode = fn; };
function setMode(m) { if (input.mode !== m) { input.mode = m; onMode(m); } }

/* ---------- 键盘鼠标 ---------- */
addEventListener("keydown", (e) => {
  if (e.repeat) { if (["Space"].includes(e.code)) e.preventDefault(); return; }
  keys.add(e.code); setMode("kbm");
  if (e.code === "Space") { input.jump = true; e.preventDefault(); }
  if (e.code === "KeyR") input.reload = true;
  if (/^Digit[1-4]$/.test(e.code)) input.slot = +e.code.slice(5) - 1;
  if (e.code === "KeyQ") input.next = -1;
  if (e.code === "KeyE") input.next = 1;
  if (e.code === "KeyP") input.pause = true;
});
addEventListener("keyup", (e) => keys.delete(e.code));
addEventListener("blur", () => { keys.clear(); input.fire = false; input.aim = false; });
const canvas = $("#gl");
canvas.addEventListener("mousedown", (e) => {
  if (e.pointerType === "touch") return;
  setMode("kbm");
  if (!input.locked) return;
  if (e.button === 0) input.fire = true;
  if (e.button === 2) input.aim = true;
});
addEventListener("mouseup", (e) => { if (e.button === 0) input.fire = false; if (e.button === 2) input.aim = false; });
addEventListener("contextmenu", (e) => e.preventDefault());
addEventListener("mousemove", (e) => {
  if (!input.locked) return;
  // 个别浏览器在锁定瞬间会给一个超大的跳变，丢掉
  if (Math.abs(e.movementX) > 400 || Math.abs(e.movementY) > 400) return;
  const k = 0.0022 * store.set.sensMouse;
  input.lookX -= e.movementX * k;
  input.lookY -= e.movementY * k * (store.set.invertY ? -1 : 1);
});
addEventListener("wheel", (e) => { if (input.locked) input.next = e.deltaY > 0 ? 1 : -1; }, { passive: true });
document.addEventListener("pointerlockchange", () => { input.locked = document.pointerLockElement === canvas; if (!input.locked) { input.fire = input.aim = false; } });
export function lockPointer() {
  if (input.mode === "touch" || !canvas.requestPointerLock) return;
  try {
    const p = canvas.requestPointerLock({ unadjustedMovement: true });
    if (p && p.catch) p.catch(() => { try { canvas.requestPointerLock(); } catch {} });
  } catch { try { canvas.requestPointerLock(); } catch {} }
}
export const unlockPointer = () => { if (document.pointerLockElement) document.exitPointerLock(); };

/* ---------- 触屏 ---------- */
const joy = $("#joy"), knob = $("#joyKnob");
const JR = 56;
let joyId = null, joyOx = 0, joyOy = 0, lookId = null, lookLx = 0, lookLy = 0;
const touchLook = (dx, dy) => {
  const k = 0.0055 * store.set.sensTouch * (input.aim ? 0.55 : 1);
  input.lookX -= dx * k;
  input.lookY -= dy * k * (store.set.invertY ? -1 : 1);
};
function joyMove(x, y) {
  let dx = x - joyOx, dy = y - joyOy;
  const d = Math.hypot(dx, dy);
  if (d > JR) { dx *= JR / d; dy *= JR / d; }
  knob.style.transform = `translate(${dx}px, ${dy}px)`;
  input.moveX = dx / JR; input.moveY = -dy / JR;
  input.sprint = d > JR * 1.15 && -dy / JR > 0.5;   // 往前推到底就冲刺
  joy.classList.toggle("sprint", input.sprint);
}
$("#joyZone").addEventListener("pointerdown", (e) => {
  if (joyId !== null) return;
  setMode("touch"); joyId = e.pointerId; e.currentTarget.setPointerCapture(e.pointerId);
  joyOx = e.clientX; joyOy = e.clientY;
  joy.style.left = joyOx + "px"; joy.style.top = joyOy + "px"; joy.classList.add("on");
  joyMove(e.clientX, e.clientY);
});
$("#joyZone").addEventListener("pointermove", (e) => { if (e.pointerId === joyId) joyMove(e.clientX, e.clientY); });
const joyEnd = (e) => {
  if (e.pointerId !== joyId) return;
  joyId = null; input.moveX = input.moveY = 0; input.sprint = false;
  knob.style.transform = ""; joy.classList.remove("on", "sprint");
};
$("#joyZone").addEventListener("pointerup", joyEnd);
$("#joyZone").addEventListener("pointercancel", joyEnd);

$("#lookZone").addEventListener("pointerdown", (e) => {
  if (lookId !== null) return;
  setMode("touch"); lookId = e.pointerId; e.currentTarget.setPointerCapture(e.pointerId);
  lookLx = e.clientX; lookLy = e.clientY;
});
$("#lookZone").addEventListener("pointermove", (e) => {
  if (e.pointerId !== lookId) return;
  touchLook(e.clientX - lookLx, e.clientY - lookLy); lookLx = e.clientX; lookLy = e.clientY;
});
const lookEnd = (e) => { if (e.pointerId === lookId) lookId = null; };
$("#lookZone").addEventListener("pointerup", lookEnd);
$("#lookZone").addEventListener("pointercancel", lookEnd);

// 按钮：开火键按住时也能拖动转视角
function holdBtn(sel, on, off, drag) {
  const b = $(sel);
  let id = null, lx = 0, ly = 0;
  b.addEventListener("pointerdown", (e) => {
    e.preventDefault(); e.stopPropagation(); setMode("touch");
    if (id !== null) return;
    id = e.pointerId; b.setPointerCapture(e.pointerId); lx = e.clientX; ly = e.clientY;
    b.classList.add("on"); on();
  });
  b.addEventListener("pointermove", (e) => {
    if (e.pointerId !== id || !drag) return;
    touchLook(e.clientX - lx, e.clientY - ly); lx = e.clientX; ly = e.clientY;
  });
  const end = (e) => { if (e.pointerId !== id) return; id = null; b.classList.remove("on"); off?.(); };
  b.addEventListener("pointerup", end); b.addEventListener("pointercancel", end);
}
let fireHolds = 0;
holdBtn("#tFire", () => { fireHolds++; input.fire = true; }, () => { fireHolds = Math.max(0, fireHolds - 1); input.fire = fireHolds > 0; }, true);
holdBtn("#tFire2", () => { fireHolds++; input.fire = true; }, () => { fireHolds = Math.max(0, fireHolds - 1); input.fire = fireHolds > 0; }, false);
holdBtn("#tAim", () => { input.aimToggle = !input.aimToggle; input.aim = input.aimToggle; $("#tAim").classList.toggle("on", input.aimToggle); }, () => $("#tAim").classList.toggle("on", input.aimToggle), true);
holdBtn("#tJump", () => { input.jump = true; }, null, true);
holdBtn("#tReload", () => { input.reload = true; });
holdBtn("#tSwitch", () => { input.next = 1; });
export function resetTouch() {
  fireHolds = 0; input.fire = false; input.aimToggle = false; input.aim = false; $("#tAim").classList.remove("on");
  joyId = lookId = null; input.moveX = input.moveY = 0; input.sprint = false; knob.style.transform = ""; joy.classList.remove("on", "sprint");
}

/* ---------- 陀螺仪：转动手机微调准星 ---------- */
let gyroOn = false;
function onMotion(e) {
  if (!gyroOn || !e.rotationRate) return;
  const r = e.rotationRate, dt = (e.interval || 16) > 1 ? (e.interval || 16) / 1000 : e.interval || 0.016;
  const ang = (screen.orientation?.angle ?? window.orientation ?? 0) | 0;
  const deg = Math.PI / 180;
  // 横屏时：绕设备 x 轴（beta）= 左右转，绕设备 y 轴（gamma）= 上下看
  let yaw, pitch;
  if (ang === 90) { yaw = r.beta; pitch = -r.gamma; }
  else if (ang === -90 || ang === 270) { yaw = -r.beta; pitch = r.gamma; }
  else { yaw = r.gamma; pitch = r.beta; }
  const k = 0.9 * store.set.sensTouch;
  input.lookX += (yaw || 0) * deg * dt * k;
  input.lookY += (pitch || 0) * deg * dt * k * (store.set.invertY ? -1 : 1);
}
export async function enableGyro(on) {
  gyroOn = false;
  if (!on) return true;
  const DME = window.DeviceMotionEvent;
  if (!DME) return false;
  if (typeof DME.requestPermission === "function") {   // iOS 13+：必须在用户点击里申请
    try { if ((await DME.requestPermission()) !== "granted") return false; } catch { return false; }
  }
  addEventListener("devicemotion", onMotion);
  gyroOn = true;
  return true;
}

/* ---------- 手柄（标准布局：Xbox / PlayStation / MFi） ---------- */
const prevBtn = [];
addEventListener("gamepadconnected", () => { input.padConnected = true; });
addEventListener("gamepaddisconnected", () => { input.padConnected = [...(navigator.getGamepads?.() || [])].some(Boolean); });
const dz = (x, y, d = 0.16) => {
  const m = Math.hypot(x, y);
  if (m < d) return [0, 0];
  const k = Math.min(1, (m - d) / (1 - d)) / m;
  return [x * k, y * k];
};
export function pollPad(dt) {
  const pads = navigator.getGamepads ? navigator.getGamepads() : [];
  const p = [...pads].find((x) => x && x.connected);
  if (!p) return null;
  input.padConnected = true;
  const b = (i) => !!p.buttons[i]?.pressed, val = (i) => p.buttons[i]?.value || 0;
  const pressed = (i) => { const now = b(i), was = prevBtn[i]; prevBtn[i] = now; return now && !was; };
  const [mx, my] = dz(p.axes[0] || 0, p.axes[1] || 0);
  const [lx, ly] = dz(p.axes[2] || 0, p.axes[3] || 0, 0.12);
  const active = mx || my || lx || ly || p.buttons.some((x) => x.pressed);
  if (active) setMode("pad");
  if (input.mode === "pad") {
    input.moveX = mx; input.moveY = -my;
    // 视角：指数曲线，小推杆更精细
    const curve = (v) => Math.sign(v) * Math.abs(v) ** 1.8;
    const k = 3.2 * store.set.sensPad * (input.aim ? 0.5 : 1);
    input.lookX -= curve(lx) * k * dt;
    input.lookY -= curve(ly) * k * dt * 0.75 * (store.set.invertY ? -1 : 1);
    input.fire = val(7) > 0.3;
    input.aim = val(6) > 0.3;
    if (pressed(10)) input.sprintLatch = !input.sprintLatch;
    if (Math.hypot(mx, my) < 0.3) input.sprintLatch = false;
    input.sprint = !!input.sprintLatch;
  }
  if (pressed(0)) input.jump = true;
  if (pressed(2)) input.reload = true;
  if (pressed(3) || pressed(5)) input.next = 1;
  if (pressed(4)) input.next = -1;
  if (pressed(9) || pressed(8)) input.pause = true;
  return { a: b(0) };
}

/* ---------- 每帧读取键盘 ---------- */
export function pollKeys() {
  if (input.mode !== "kbm") return;
  input.moveX = (keys.has("KeyD") || keys.has("ArrowRight") ? 1 : 0) - (keys.has("KeyA") || keys.has("ArrowLeft") ? 1 : 0);
  input.moveY = (keys.has("KeyW") || keys.has("ArrowUp") ? 1 : 0) - (keys.has("KeyS") || keys.has("ArrowDown") ? 1 : 0);
  const m = Math.hypot(input.moveX, input.moveY);
  if (m > 1) { input.moveX /= m; input.moveY /= m; }
  input.sprint = keys.has("ShiftLeft") || keys.has("ShiftRight");
}
export function consume() {
  input.lookX = input.lookY = 0;
  input.jump = input.reload = input.pause = false; input.next = 0; input.slot = -1;
}

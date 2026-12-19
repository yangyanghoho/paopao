// 本地存档：设置、最高分、累计数据；可选 WebDAV 多设备同步
// js/sync.js 和 js/docsync.js 是普通脚本（各应用共用），在 index.html 里先于本模块加载，提供 createSync / createDocAdapter
const KEY = "paopao.v1";
export const DEF_SET = {
  sensMouse: 1, sensTouch: 1, sensPad: 1, invertY: false,
  autoFire: "auto",   // auto = 触屏开、键鼠关；on / off
  aimAssist: true, gyro: false, leftFire: true,
  quality: "auto", fov: 80, sfx: 0.8, music: 0.45, theme: "auto", diff: "normal", level: "island",
};
function load() {
  let d = {};
  try { d = JSON.parse(localStorage.getItem(KEY) || "{}") || {}; } catch {}
  return {
    set: { ...DEF_SET, ...(d.set || {}) },
    best: { ...(d.best || {}) },          // { 关卡-难度: 最高分 }，糖果岛沿用旧键名 easy / normal / hard
    bestWave: { ...(d.bestWave || {}) },
    stats: { games: 0, kills: 0, wins: 0, ...(d.stats || {}) },
  };
}
export const store = load();
export const bestKey = (level, diff) => (level === "island" ? diff : `${level}-${diff}`);

const writeRaw = () => { try { localStorage.setItem(KEY, JSON.stringify(store)); } catch {} };
// 同步规则：最高分 / 最远波次取各设备最大值；累计数据按设备分开记再相加；只同步难度和关卡选择，其余设置跟着设备走
export const SYNC = window.createDocAdapter({
  store, metaKey: "paopao.syncmeta", deviceKey: "paopao.device",
  fields: { best: "maxmap", bestWave: "maxmap", stats: "counter" },
  settings: ["diff", "level"], settingsKey: "set",
  write: writeRaw,
});
export const save = () => {
  const changed = SYNC.track();
  writeRaw();
  if (changed) dispatchEvent(new Event("paopao:changed"));
};
export const Sync = window.createSync({ app: "paopao", file: "paopao.json", accountKey: "paopao.sync", changeEvent: "paopao:changed", ...SYNC.adapter });

// 申请持久化存储：浏览器空间紧张时不自动清掉存档
export const requestPersist = () => Sync.requestPersist();
export const persisted = () => Sync.persisted();

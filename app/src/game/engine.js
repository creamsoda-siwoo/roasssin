// Game engine: physics, level logic and canvas rendering.
// It owns the game loop; everything the UI shows is pushed to ./store.js and drawn by the React components.
import { LEVELS, ACTS } from "./levels.js";
import { BONUS } from "./bonus.js";
import * as online from "./online.js";
import { BOSSES } from "./bosses.js";
import { getState, setState, update } from "./store.js";
import { CHAPTERS, EPILOGUE, EPILOGUE2, FINALE, CREDITS, chapterAt } from "./story.js";

// ---------- constants ----------
const TS = 32, VW = 960, VH = 540;
const MAXFALL = 860, ACC_G = 2600, ACC_A = 1700, JUMP = 520;
const HOOK_SPEED = 2100, REEL = 280, ROPE_MIN = 22;
let HOOK_RANGE = 384, ROPE_MAX = 420; // scaled by the 청록 scarf
let GRAV = 1700, RUN = 220; // changed by daily-challenge twists
const SWING_ACC = 1150, PULL_SPEED = 430;
const SPRING = 930, WIND_UP = 300, WIND_ACC = 2600;
const VIS_HALF = 0.48;
// Difficulty-dependent tuning; applyDifficulty() sets these for normal or hard mode.
// Each scarf carries one small ability; unlocked by total stars.
// `theme` recolours the rope, hook, grab sparks and the menu accent to match the scarf.
const SKINS = [
  { name: "붉은 스카프", need: 0, color: "#c8423b", theme: { rope: "#e0785f", hook: "#f0c4b4", ui: "#e8846a" }, desc: "발판 끝 점프 여유 +60%", coyote: 1.6 },
  { name: "청록 스카프", need: 30, color: "#3fa7a0", theme: { rope: "#4fc1b8", hook: "#bdf0ea", ui: "#5ccfc5" }, desc: "갈고리 사거리 +25%", hook: 1.25 },
  { name: "금빛 스카프", need: 90, color: "#e0b04a", theme: { rope: "#e8c15a", hook: "#fff0b8", ui: "#ebc45e" }, desc: "금화·열쇠·파워업 자석", magnet: 34 },
  { name: "보랏빛 스카프", need: 180, color: "#a77ae8", theme: { rope: "#b48cf0", hook: "#e4d4ff", ui: "#bf9cf4" }, desc: "파워업 지속 +60%", power: 1.6 },
  { name: "달빛 스카프", need: 300, color: "#e8e4f0", theme: { rope: "#c9d3ea", hook: "#ffffff", ui: "#d4dcf0" }, desc: "경비 시야 거리 -20%", vis: 0.8 },
  { name: "무지개 스카프", need: 450, color: "rainbow", theme: { rope: "rainbow", hook: "#ffffff", ui: "#f29ac4" }, desc: "출발할 때마다 수호 부적 1회", shield: true },
];
const skin = () => SKINS[save.skin || 0] || SKINS[0];
// Outfits for 서리 and heads for the hook: purely looks, unlocked by how far the story has gone (stages cleared).
const BODIES = [
  { name: "밤 자객", need: 0, body: "#0d0d14", eye: "#ece4cf", rim: "rgba(160,175,220,0.55)" },
  { name: "잿빛 자객", need: 50, body: "#3a3d48", eye: "#f2ead6", rim: "rgba(220,225,240,0.5)" },
  { name: "쪽빛 도포", need: 120, body: "#1d2c5a", eye: "#f4e9c8", rim: "rgba(150,190,255,0.6)" },
  { name: "삿갓 나그네", need: 220, body: "#2a2018", eye: "#ece4cf", rim: "rgba(220,190,140,0.5)", hat: "#a07c44" },
  { name: "눈 망토", need: 350, body: "#dfe6f0", eye: "#20242e", rim: "rgba(255,255,255,0.85)" },
  { name: "단풍 자객", need: 500, body: "#5a1616", eye: "#ffe2b0", rim: "rgba(255,160,120,0.55)" },
  { name: "흑월 무사", need: 650, body: "#101018", eye: "#e8c15a", rim: "rgba(232,193,90,0.6)", trim: "#e8c15a" },
];
const HOOKS = [
  { name: "화살촉", need: 0, shape: "arrow" },
  { name: "세 갈퀴", need: 30, shape: "grapnel" },
  { name: "초승달 낫", need: 100, shape: "sickle" },
  { name: "표창", need: 200, shape: "star" },
  { name: "닻", need: 300, shape: "anchor" },
  { name: "용 발톱", need: 450, shape: "claw", color: "#e8c15a" },
  { name: "매화 가지", need: 600, shape: "blossom", color: "#f29ac4" },
];
const cleared = () => Math.max(0, (save.unlocked || 1) - 1);
const body = () => (BODIES[save.body] && BODIES[save.body].need <= cleared() ? BODIES[save.body] : BODIES[0]);
const hookSkin = () => (HOOKS[save.hookSkin] && HOOKS[save.hookSkin].need <= cleared() ? HOOKS[save.hookSkin] : HOOKS[0]);
let VIS = 210, SEE_LIMIT = 0.45, CRACK_T = 1.6, REGROW_T = 4, PATROL_V = 55, WATCH_T = 2.6;
const PW = 18, PH = 28;
const STEP = 1 / 120;

// ---------- save ----------
const SAVE_KEY = "rope-assassin-v1";
// Stages whose maps were rebuilt (1-based). Records and ghosts saved on the old maps no longer apply.
const MAP_REV = 2;
const REBUILT = [43, 58, 66, 70, 92, 98, 107, 112, 113, 119, 121, 125, 126, 127, 132, 133, 137, 143, 144, 145, 146, 152, 166, 169, 172, 174, 180, 184, 188, 204, 205, 207, 208];
function loadSave() {
  try {
    const s = JSON.parse(localStorage.getItem(SAVE_KEY) || "null");
    if (s && typeof s.unlocked === "number") return normSave(s);
  } catch (e) {}
  // a first visit gets the same full set of fields as a loaded save (a missing field once froze the game)
  return normSave({ unlocked: 1, mapRev: MAP_REV, vib: true, ghost: true, bonusGhost: true });
}
// Fills every field a save needs, so older saves and fresh ones look the same to the rest of the game.
function normSave(s) {
  return { unlocked: s.unlocked, best: s.best || {}, sr: s.sr || {}, bestH: s.bestH || {}, srH: s.srH || {}, hard: !!s.hard, diff: typeof s.diff === "number" ? s.diff : (s.hard ? 1 : 0), bestM: s.bestM || {}, srM: s.srM || {}, big: !!s.big, skin: s.skin || 0, left: !!s.left, fade: !!s.fade, vib: s.vib !== false, ghost: s.ghost !== false, daily: s.daily || null, streak: s.streak || 0, dailyLast: s.dailyLast || "", stats: s.stats || {}, ach: s.ach || {}, mapRev: s.mapRev || 1, story: s.story || {}, bonus: s.bonus || {}, bonusGhost: !!s.bonusGhost, boss: s.boss || {}, tower: s.tower || {}, speed: 1 /* practice speed lasts only until the app is closed */, autoNext: !!s.autoNext, last: typeof s.last === "number" ? s.last : -1, lastAt: typeof s.lastAt === "number" ? s.lastAt : 0, body: s.body || 0, hookSkin: s.hookSkin || 0 };
}
function writeSave() {
  try { localStorage.setItem(SAVE_KEY, JSON.stringify(save)); } catch (e) {}
  setState({ rev: getState().rev + 1 }); // the menu re-reads records and settings
}
const save = loadSave();

// The whole save as plain data, for the cloud save.
export const exportSave = () => JSON.parse(JSON.stringify(save));
// Daily challenge: one stage and one twist per calendar day; clearing it on consecutive days builds a streak.
const DAILY_MODS = [
  { name: "저중력", desc: "몸이 가볍다 · 중력 70%" },
  { name: "경비 강화", desc: "경비가 빠르고 금방 알아챈다" },
  { name: "질풍", desc: "달리기 속도 +30%" },
  { name: "칠흑", desc: "등불 하나만 비춘다" },
];
let daily = null; // the challenge being played right now, or null
let tower = null; // the Tower of Trials climb in progress, or null
function dayKey(off = 0) { const d = new Date(Date.now() + off * 864e5); return d.getFullYear() + "-" + (d.getMonth() + 1) + "-" + d.getDate(); }
function todaysDaily() {
  const today = dayKey();
  if (!save.daily || save.daily.date !== today) {
    let h = 2166136261; for (const c of today) h = Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0;
    const pool = Math.max(5, Math.min(LEVELS.length, save.unlocked));
    save.daily = { date: today, lvl: h % pool, mod: (h >>> 8) % DAILY_MODS.length, best: null };
    writeSave();
  }
  return save.daily;
}
todaysDaily();
// Ghosts: your best run of each stage, replayed as a shadow you race against.
// Positions are sampled 15 times per in-game second and kept in their own key so the save stays small.
const GHOST_KEY = "rope-assassin-ghost-v1", GHOST_HZ = 15, GHOST_MAX = 60;
let ghosts = {};
try { ghosts = JSON.parse(localStorage.getItem(GHOST_KEY) || "{}") || {}; } catch (e) {}
if (save.mapRev < MAP_REV) {
  for (const n of REBUILT) {
    for (const tbl of [save.best, save.bestH, save.bestM]) delete tbl[n - 1];
    for (const tbl of [save.sr, save.srH, save.srM])
      for (const k in tbl) { const [a, b] = k.split("-").map(Number); if (a <= n - 1 && n - 1 <= b) delete tbl[k]; }
    for (const d of [0, 1, 2]) delete ghosts[d + ":" + (n - 1)];
  }
  save.mapRev = MAP_REV;
  try { localStorage.setItem(GHOST_KEY, JSON.stringify(ghosts)); } catch (e) {}
  writeSave();
}
const ghostId = (i) => diff + ":" + (i === BONUS_I ? "bonus" : i > BONUS_I ? "boss" + (i - BONUS_I - 1) : i);
// The bonus ghost was first stored under index 300 (one past the campaign, which then ended at 300); give it its fixed key.
if (!save.bonusGhost) {
  for (const d of [0, 1, 2]) if (ghosts[d + ":300"] && save.bonus && save.bonus[d]) { ghosts[d + ":bonus"] = ghosts[d + ":300"]; delete ghosts[d + ":300"]; }
  save.bonusGhost = true;
  try { localStorage.setItem(GHOST_KEY, JSON.stringify(ghosts)); } catch (e) {}
}
function storeGhost(i, pts) {
  if (pts.length < 4 || pts.length > GHOST_HZ * 2 * 240) return;
  ghosts[ghostId(i)] = { at: Date.now(), d: pts.map((v) => v.toString(36)).join(",") };
  const ids = Object.keys(ghosts).sort((a, b) => ghosts[b].at - ghosts[a].at);
  for (const k of ids.slice(GHOST_MAX)) delete ghosts[k];
  for (let tries = 0; tries < 20; tries++) {
    try { localStorage.setItem(GHOST_KEY, JSON.stringify(ghosts)); return; } catch (e) {
      const old = Object.keys(ghosts).sort((a, b) => ghosts[a].at - ghosts[b].at)[0];
      if (!old || old === ghostId(i)) return; delete ghosts[old];
    }
  }
}
let ghostRec = [], ghostPlay = null;
// 0 normal, 1 hard, 2 master. `hard` stays true for master so every hard rule also applies there.
let diff = save.diff, hard = diff >= 1, master = diff === 2;
const DIFF_NAME = ["일반", "하드", "마스터"];
const bestTable = () => [save.best, save.bestH, save.bestM][diff];
const srTable = () => [save.sr, save.srH, save.srM][diff];
function applyDifficulty() {
  const sk = skin();
  if (typeof document !== "undefined") document.documentElement.style.setProperty("--rope", sk.theme.ui);
  VIS = [210, 270, 300][diff] * (sk.vis || 1);
  HOOK_RANGE = 384 * (sk.hook || 1); ROPE_MAX = 420 * (sk.hook || 1);
  SEE_LIMIT = [0.38, 0.2, 0.08][diff];
  CRACK_T = [1.6, 1.1, 0.75][diff];
  REGROW_T = [4, 6, 8][diff];
  PATROL_V = [60, 85, 115][diff];
  WATCH_T = [2.6, 1.6, 1.1][diff];
  const m = daily ? daily.mod : tower ? tower.mod : -1;
  GRAV = m === 0 ? 1190 : 1700;
  RUN = m === 2 ? 286 : 220;
  if (m === 1) { PATROL_V *= 1.5; WATCH_T *= 0.6; SEE_LIMIT *= 0.5; }
}
applyDifficulty();

// ---------- canvas ----------
let cv = null, ctx = null;
// Lowered step by step on devices that cannot keep up, trading sharpness for a steady frame rate.
let dprCap = 2, slowFrames = 0, sampleFrames = 0;
let dpr = 1, scale = 1, viewW = VW, viewH = VH;
let touchMode = !!(window.matchMedia && matchMedia("(pointer: coarse)").matches && !matchMedia("(pointer: fine)").matches);
let touchAim = null;
function resize() {
  if (!cv) return;
  dpr = Math.min(touchMode ? 1.75 : 2, dprCap, window.devicePixelRatio || 1);
  const w = window.innerWidth, h = window.innerHeight;
  cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr);
  // Phones get a closer camera; in portrait the base is square so the world is not shrunk to a sliver.
  const portrait = h > w;
  const bw = touchMode ? (portrait ? 500 : 620) : VW, bh = touchMode ? (portrait ? 500 : 349) : VH;
  scale = Math.min(w / bw, h / bh);
  viewW = w / scale; viewH = h / scale;
}

// ---------- audio ----------
let actx = null, muted = false;
function ensureAudio() {
  // iOS/Android start the context suspended until a user gesture, and suspend it again after the app is backgrounded.
  if (actx) { if (actx.state !== "running" && actx.resume) actx.resume().catch(() => {}); return; }
  try { actx = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { actx = null; }
  if (actx && actx.state !== "running" && actx.resume) actx.resume().catch(() => {});
}
function tone(freq, dur, type, vol, slide, delay) {
  if (!actx || muted) return;
  const t = actx.currentTime + (delay || 0);
  const o = actx.createOscillator(), g = actx.createGain();
  o.type = type || "square";
  o.frequency.setValueAtTime(freq, t);
  if (slide) o.frequency.exponentialRampToValueAtTime(slide, t + dur);
  g.gain.setValueAtTime(vol || 0.06, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g); g.connect(actx.destination);
  o.start(t); o.stop(t + dur + 0.02);
}
const sfx = {
  fire: () => tone(900, 0.08, "triangle", 0.05, 300),
  attach: () => { tone(220, 0.05, "square", 0.05); tone(160, 0.08, "triangle", 0.05, 0, 0.03); },
  clank: () => tone(1400, 0.07, "square", 0.03, 700),
  toggle: () => { tone(660, 0.08, "triangle", 0.06); tone(990, 0.12, "triangle", 0.05, 0, 0.07); },
  key: () => { tone(880, 0.08, "sine", 0.07); tone(1320, 0.14, "sine", 0.06, 0, 0.08); },
  door: () => tone(140, 0.25, "sawtooth", 0.04, 70),
  kill: () => { tone(1200, 0.06, "sawtooth", 0.04, 200); tone(90, 0.18, "sine", 0.08, 50, 0.04); },
  die: () => tone(200, 0.4, "sawtooth", 0.06, 40),
  alert: () => { tone(1000, 0.08, "square", 0.05); tone(1000, 0.08, "square", 0.05, 0, 0.12); },
  jump: () => tone(380, 0.09, "triangle", 0.035, 620),
  pull: () => tone(300, 0.12, "triangle", 0.04, 520),
  crack: () => { tone(180, 0.15, "sawtooth", 0.05, 60); tone(90, 0.2, "triangle", 0.05); },
  plate: () => tone(260, 0.08, "square", 0.035),
  spring: () => tone(240, 0.16, "triangle", 0.06, 720),
  warp: () => { tone(500, 0.12, "sine", 0.05, 1200); tone(1200, 0.12, "sine", 0.04, 400, 0.06); },
  win: () => [523, 659, 784, 1047].forEach((f, i) => tone(f, 0.22, "triangle", 0.06, 0, i * 0.09)),
};

// ---------- input ----------
const keys = {};
let jumpQueued = false;
const mouse = { sx: VW / 2, sy: VH / 2 };
function onKeyDown(e) {
  if (e.target && /^(INPUT|TEXTAREA)$/.test(e.target.tagName)) return; // typing a stage name or a share code
  ensureAudio();
  if (["Space", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].includes(e.code)) e.preventDefault();
  if (e.repeat) { keys[e.code] = true; return; }
  keys[e.code] = true;
  if (mode === "play" || mode === "dead") {
    if (e.code === "Space") jumpQueued = true;
    if (e.code === "KeyR") restartLevel();
    if (e.code === "KeyQ") releaseHook();
    if (e.code === "Escape" || e.code === "KeyP") pauseGame();
  } else if (mode === "pause") {
    // preventDefault keeps Enter from also "clicking" the focused overlay button
    if (e.code === "Escape" || e.code === "KeyP" || e.code === "Enter") { e.preventDefault(); resumeGame(); }
    if (e.code === "KeyR") { resumeGame(); restartLevel(); }
  } else if (mode === "story") {
    if (e.code === "Enter" || e.code === "Space" || e.code === "Escape") { e.preventDefault(); storyContinue(); }
  } else if (mode === "credits") {
    if (e.code === "Enter" || e.code === "Space" || e.code === "Escape") { e.preventDefault(); creditsDone(); }
  } else if (mode === "win" && !(run && !run.done)) {
    if (autoTimer && e.code !== "Enter" && e.code !== "Space") { stopAutoNext(); return; }
    if (e.code === "Enter" || e.code === "Space") { e.preventDefault(); winNext(); }
    if (e.code === "KeyR") winRetry();
    if (e.code === "Escape") showMenu();
  }
  if (e.code === "KeyM") toggleMute();
}
function toggleMute() {
  muted = !muted;
  setState({ muted });
  toast(muted ? "소리 끔" : "소리 켬");
}
function setTouchMode(on) {
  if (touchMode === on && getState().touch === on) return;
  touchMode = on;
  setState({ touch: on });
  syncHintText();
  resize();
}
function setMode(m) {
  mode = m;
  if (getState().mode !== m) setState({ mode: m });
  if (m !== "menu") armBack();
}

// Phone back button / back swipe: steps back inside the game instead of leaving the page.
// One extra history entry stands in front of the page while anything but the bare menu is open.
let backArmed = false, exitWarned = 0;
export function armBack() {
  if (backArmed) return;
  try { history.pushState({ ra: 1 }, ""); backArmed = true; } catch (e) {}
}
function onBack() {
  backArmed = false;
  if (mode === "play" || mode === "dead") { pauseGame(); armBack(); }
  else if (mode === "credits") creditsDone();
  else if (mode === "pause" || mode === "story" || mode === "win" || mode === "editor") showMenu();
  else if (mode === "menu") {
    // the menu shows a sub-tab: go back to the play tab first
    if (getState().menuTab !== "play") { setState({ menuTab: "play" }); return; }
    if (Date.now() - exitWarned > 2500) { exitWarned = Date.now(); toast("한 번 더 누르면 게임을 나간다"); armBack(); }
    else history.back();
  }
}
export function setMenuTab(t) { setState({ menuTab: t }); if (t !== "play") armBack(); try { sessionStorage.setItem("ra-tab", t); } catch (e) {} }
// A short look at the stage's hint again, from the pause screen.
export function hintAgain() { resumeGame(); showHint(); }

// virtual stick and buttons (rendered by React, driven from here): left/right moves, up/down reels the rope
export function stickMove(dx, dy) {
  keys.TouchLeft = dx < -0.3; keys.TouchRight = dx > 0.3;
  keys.TouchUp = dy < -0.5; keys.TouchDown = dy > 0.5;
}
export function stickEnd() {
  keys.TouchLeft = keys.TouchRight = keys.TouchUp = keys.TouchDown = false;
}
// lets go of every touch control, e.g. when the app is backgrounded
function resetTouch() {
  stickEnd();
  setState({ stickReset: getState().stickReset + 1 });
}
export function jumpPress() { ensureAudio(); buzz(8); keys.Space = true; if (mode === "play") jumpQueued = true; }
export function jumpRelease() { keys.Space = false; }
export function releasePress() { ensureAudio(); buzz(8); if (mode === "play") releaseHook(); }
function buzz(ms) { if (save.vib && touchMode && navigator.vibrate) { try { navigator.vibrate(ms); } catch (e) {} } }

// ---------- install as an app ----------
let installEvt = null;
const standalone = () => (window.matchMedia && matchMedia("(display-mode: standalone), (display-mode: fullscreen)").matches) || navigator.standalone === true;
const isIOS = /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
const ua = navigator.userAgent;
const inApp = /KAKAOTALK|NAVER|Instagram|FBAN|FBAV|Line\/|DaumApps|everytimeApp|; wv\)/i.test(ua);
const isSamsung = /SamsungBrowser/i.test(ua);
function installHelp() {
  if (location.protocol === "file:") return "파일로 직접 연 상태에서는 설치할 수 없다. https://creamsoda-siwoo.github.io/roasssin/ 주소로 열어라.";
  if (inApp) return "카카오톡·네이버 같은 앱 안의 브라우저에서는 설치가 안 된다. 오른쪽 위 메뉴에서 '다른 브라우저로 열기'를 눌러 " + (isIOS ? "사파리" : "크롬") + "에서 연 뒤 다시 눌러라.";
  if (isIOS) return /CriOS|FxiOS|EdgiOS/.test(ua) ? "아이폰은 사파리에서만 설치할 수 있다. 사파리로 이 주소를 연 뒤, 아래쪽 공유 버튼 → '홈 화면에 추가'를 눌러라." : "아래쪽(또는 위쪽) 공유 버튼 □↑ → '홈 화면에 추가' → '추가'를 눌러라.";
  if (isSamsung) return "아래쪽 메뉴 ≡ → '현재 페이지 추가' → '홈 화면'을 눌러라.";
  return "크롬 오른쪽 위 ⋮ 메뉴 → '앱 설치' 또는 '홈 화면에 추가'를 눌러라. 메뉴에 없으면 페이지를 한 번 새로고침한 뒤 다시 시도해라.";
}
export function installClick() {
  if (installEvt) { installEvt.prompt(); installEvt.userChoice.finally(() => { installEvt = null; }); return; }
  update("install", { note: installHelp(), noteShown: !getState().install.noteShown });
}
export const canFullscreen = () => { const el = document.documentElement; return !!(el.requestFullscreen || el.webkitRequestFullscreen); };
export function fullscreen() {
  const el = document.documentElement;
  const req = el.requestFullscreen || el.webkitRequestFullscreen;
  if (!req) { toast("이 브라우저는 전체 화면을 지원하지 않습니다"); return; }
  Promise.resolve(req.call(el)).then(() => {
    try { if (screen.orientation && screen.orientation.lock) screen.orientation.lock("landscape").catch(() => {}); } catch (err) {}
  }).catch(() => toast("전체 화면을 열 수 없습니다"));
}

// ---------- helpers ----------
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const approach = (v, t, d) => (v < t ? Math.min(v + d, t) : Math.max(v - d, t));
const overlap = (a, b) => a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
const inRect = (x, y, r) => x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h;
function hash(x, y) { let h = (x * 374761393 + y * 668265263) | 0; h = (h ^ (h >>> 13)) * 1274126177; return ((h ^ (h >>> 16)) >>> 0) / 4294967296; }

// ---------- level state ----------
let L = null, cur = 0, mode = "menu";
// The bonus stage sits just past the campaign's last index so ghosts and the level flow can treat it like any stage.
const BONUS_I = LEVELS.length;
// Boss fights sit after the bonus: open from the menu from the start, with their own records.
const BOSS_I = (k) => BONUS_I + 1 + k;
// A stage drawn in the editor plays at its own index, past every boss.
const CUSTOM_I = BOSS_I(BOSSES.length);
let custom = null;
const lvAt = (i) => (i === CUSTOM_I ? custom : i === BONUS_I ? BONUS : i > BONUS_I ? BOSSES[i - BONUS_I - 1] : LEVELS[i]);
const actAt = (i) => (i === CUSTOM_I ? "나만의 막" : i === BONUS_I ? "보너스" : i > BONUS_I ? "보스전" : ACTS[i]);
let runTime = 0, runDeaths = 0, deadT = 0;
const cam = { x: 0, y: 0 };

function buildLevel(i) {
  const def = lvAt(i);
  const rows = def.map;
  const H = rows.length, W = Math.max(...rows.map((r) => r.length));
  const st = { i, W, H, grid: [], crates: [], guards: [], keys: [], plates: [], portals: { O: [], Q: [] }, flags: [], powers: [], coins: [], vents: [], crushers: [], arrows: [], barrels: [], saws: [], movers: [], icicles: [], lamps: [], bz: { Z: true, z: false }, lampSee: 0, chase: null, checkpoint: null, exit: null, flip: false, plateOpen: false, particles: [], crack: {}, regrow: {}, start: { x: 64, y: 64 }, needKey: false, msgCool: 0, sky: null, layer: null };
  for (let y = 0; y < H; y++) {
    const row = [];
    for (let x = 0; x < W; x++) {
      let c = rows[y][x] || " ";
      if (c === "P") { st.start = { x: x * TS + (TS - PW) / 2, y: y * TS + TS - PH }; c = " "; }
      else if (c === "B") { st.crates.push({ x: x * TS + 1, y: y * TS + 2, w: 30, h: 30, vx: 0, vy: 0, ground: false, pulled: false, stuck: 0 }); c = " "; }
      else if (c === "K") { st.keys.push({ x: x * TS + 16, y: y * TS + 18, taken: false, t: x }); st.needKey = true; c = " "; }
      else if ("TYUV".includes(c)) {
        st.guards.push({ x: x * TS + 6, y: y * TS + TS - 30, w: 20, h: 30, dir: c === "U" ? 1 : -1, kind: c === "T" ? "patrol" : c === "V" ? "watch" : "static", alive: true, wait: 0, seeT: 0, turnT: WATCH_T, anim: hash(x, y) * 10, deadT: 0, alert: 0 });
        c = " ";
      }
      else if (c === "_") st.plates.push({ tx: x, ty: y, pressed: false });
      else if (c === "E") st.exit = { x: x * TS, y: y * TS, w: TS, h: TS };
      else if (c === "O" || c === "Q") st.portals[c].push({ tx: x, ty: y });
      else if (c === "o") { st.coins.push({ x: x * TS + 16, y: y * TS + 16, taken: false }); c = " "; }
      else if (c === "A") st.vents.push({ tx: x, ty: y });
      else if (c === "M") st.crushers.push({ tx: x, ty: y, reach: 0 });
      else if (c === "{" || c === "}") st.gusty = true;
      else if (c === "p") st.hasPlates = true;
      else if (c === "0") {
        st.guards.push({ x: x * TS + 6, y: y * TS + TS - 30, w: 20, h: 30, dir: -1, kind: "hunter", boss: true, target: true, hp: def.bossHp || 3, maxHp: def.bossHp || 3, chase: false, lost: 0, search: 0, alive: true, wait: 0, seeT: 0, turnT: WATCH_T * 1.4, anim: 0, deadT: 0, alert: 0 });
        c = " ";
      }
      else if (c >= "1" && c <= "9") { (st.bossPosts = st.bossPosts || {})[c] = { x, y }; c = " "; }
      else if (c === "m" || c === "a") {
        st.guards.push({ x: x * TS + 6, y: y * TS + TS - 30, w: 20, h: 30, dir: c === "a" ? 1 : -1, kind: "hunter", chase: false, lost: 0, search: 0, alive: true, wait: 0, seeT: 0, turnT: WATCH_T * 1.4, anim: hash(x, y) * 10, deadT: 0, alert: 0 });
        c = " ";
      }
      else if (c === "k" || c === "q") {
        st.guards.push({ x: x * TS + 6, y: y * TS + TS - 30, w: 20, h: 30, dir: c === "q" ? 1 : -1, kind: "static", target: true, alive: true, wait: 0, seeT: 0, turnT: WATCH_T, anim: hash(x, y) * 10, deadT: 0, alert: 0 });
        c = " ";
      }
      else if (c === "h") { st.captive = { x: x * TS + 7, y: y * TS + TS - 26, w: 18, h: 26, hx: x * TS + 7, hy: y * TS + TS - 26, freed: false, trail: [], t: 0, face: 1 }; c = " "; }
      else if (c === "j") { st.papers = { x: x * TS + 16, y: y * TS + 18, taken: false }; c = " "; }
      else if (c === "u" || c === "y") { (st.trolleys = st.trolleys || []).push({ hx: x, ty: y, dir: c === "u" ? 1 : -1 }); c = "-"; }
      else if (c === "v") { st.icicles.push({ tx: x, ty: y, st: 0, t: 0, y: 0, vy: 0, floor: -1 }); c = " "; }
      else if (c === "=" || c === "|") { st.movers.push({ tx: x, ty: y, vert: c === "|", a: -1, b: -1 }); c = " "; }
      else if (c === "@" || c === "%") { st.saws.push({ tx: x, ty: y, vert: c === "%", a: -1, b: -1 }); c = " "; }
      else if (c === "R" || c === "r") st.arrows.push({ tx: x, ty: y, dir: c === "R" ? 1 : -1, range: -1 });
      else if (c === "n") st.barrels.push({ tx: x, ty: y, dir: -1, range: -1 });
      else if (c === "L") { st.lamps.push({ x: x * TS + 16, y: y * TS + 12 }); c = " "; }
      else if (c === "F") { if (!hard) st.flags.push({ tx: x, ty: y, on: false }); c = " "; }
      else if ((c === "*" || c === "+" || c === "$") && hard && !def.needsPower) c = " ";
      else if (c === "*" || c === "+" || c === "$") { st.powers.push({ kind: c, x: x * TS + 16, y: y * TS + 16, taken: false }); c = " "; }
      if (c === "D") st.needKey = true;
      row.push(c);
    }
    st.grid.push(row);
  }
  if (def.chase) st.chase = { x: st.start.x - 200, v: def.chase * [1, 1.15, 1.3][diff] };
  st.player = { cloak: 0, boots: 0, airJump: false, shield: false, invul: 0, x: st.start.x, y: st.start.y, w: PW, h: PH, vx: 0, vy: 0, ground: false, coyote: 0, jbuf: 0, face: 1, keys: 0, run: 0, scarf: [] };
  for (let k = 0; k < 8; k++) st.player.scarf.push({ x: st.start.x + PW / 2, y: st.start.y + 8 });
  st.hook = { state: "idle", x: 0, y: 0, dx: 0, dy: 0, dist: 0, ax: 0, ay: 0, len: 0, crate: null };
  st.sky = makeSky(i, W);
  // the prerendered map only holds tiles that never change, so a retry reuses it instead of repainting
  const R = touchMode ? 1.5 : 2;
  if (!layerCache || layerCache.i !== i || layerCache.R !== R) layerCache = { i, R, c: prerender(st, R) };
  st.layer = layerCache.c;
  return st;
}

function tileAt(tx, ty) {
  if (tx < 0 || tx >= L.W || ty < 0) return "X";
  if (ty >= L.H) return " ";
  return L.grid[ty][tx];
}
function solidChar(c) {
  switch (c) {
    case "#": case "X": case "D": case "S": case "C": case "J": case "I": case "A": case "N": case ">": case "<": case "M": case "R": case "r": case "n": case "~": case ";": case "&": case "p": case "w": return true;
    case "d": return !L.dOpen;
    case "G": return !L.flip;
    case "g": return L.flip;
    case "H": return !L.plateOpen;
    case "Z": return L.bz.Z;
    case "z": return L.bz.z;
    default: return false;
  }
}
const isSolid = (tx, ty) => solidChar(tileAt(tx, ty));

// Conveyors (> and <) carry whoever stands on them at BELT_V, so you can never stand still on one.
const BELT_V = 130;
// Crumbling floor (N): cracks FLOOR_CRACK seconds after you step on it, falls away, then regrows like a rotten beam.
const FLOOR_CRACK = 0.45;
// Flame vents (A): a grate in the floor that fires a column of flame up to VENT_H tiles high.
// Each vent runs the same cycle shifted by its column, so a row of vents fires as a wave.
const VENT_T = 2.8, VENT_ON = 1.1, VENT_WARN = 0.45, VENT_H = 3;
// 0 quiet, 1 about to fire, 2 firing
function ventState(tx, t) {
  const u = (t + tx * 0.35) % VENT_T;
  return u < VENT_ON ? 2 : u > VENT_T - VENT_WARN ? 1 : 0;
}
// How many tiles of flame rise above a vent before something solid stops them.
function ventReach(v) {
  let h = 0;
  while (h < VENT_H && !isSolid(v.tx, v.ty - h - 1)) h++;
  return h;
}
// Searchlights (L): a lamp hung from above whose beam sweeps left and right. Standing in the beam
// for LAMP_SEE seconds gets you spotted; walls and roofs cast shadows, and the cloak hides you.
const LAMP_T = 5, LAMP_SWING = 0.6, LAMP_HALF = 0.18, LAMP_LEN = 15 * TS;
const lampAngle = (l, t) => LAMP_SWING * Math.sin((t / LAMP_T) * Math.PI * 2 + l.x * 0.004); // 0 = straight down, + = right
function inLamp(l, px, py, t) {
  if (l.off && t < l.off) return false; // snuffed with the hook
  const dx = px - l.x, dy = py - l.y;
  if (dy <= 0 || Math.hypot(dx, dy) > LAMP_LEN) return false;
  if (Math.abs(Math.atan2(dx, dy) - lampAngle(l, t)) > LAMP_HALF) return false;
  return segClear(l.x, l.y, px, py, 10, 4, true);
}
// True when no beam touches a player standing anywhere on columns x0..x1 of row ty during the next `secs` seconds (for tests).
function lightClear(x0, x1, ty, secs) {
  for (const l of L.lamps) for (let s = 0; s <= secs; s += 0.05)
    for (let x = x0; x <= x1 + 0.01; x += 0.25) if (inLamp(l, x * TS + 16, ty * TS + 14, runTime + s)) return false;
  return true;
}
// Hooking a lamp snuffs it for LAMP_OFF seconds; it sputters for the last second before it relights.
const LAMP_OFF = 6;
// Timed doors (d) and their plates (p): stepping on a plate, or leaving a crate on it, opens every iron door
// for TIMED_T seconds. A door never shuts on you: it waits until you are clear of it.
const TIMED_T = 5;
function updateTimedDoors(dt) {
  if (!L.hasPlates) return;
  const p = L.player, onPlate = (b) => {
    const ty = Math.floor((b.y + b.h + 1) / TS);
    for (let tx = Math.floor(b.x / TS); tx <= Math.floor((b.x + b.w - 0.01) / TS); tx++) if (tileAt(tx, ty) === "p") return true;
    return false;
  };
  const pressed = (onGround(p) && onPlate(p)) || L.crates.some((c) => c.ground && onPlate(c));
  const before = L.dTimer || 0;
  if (pressed) { if (before <= 0) sfx.toggle(); L.dTimer = TIMED_T; }
  else L.dTimer = before - dt;
  if (!pressed && before > 0 && Math.floor(before) !== Math.floor(L.dTimer) && before < 3.05) tone(880, 0.05, "square", 0.04);
  if (L.dTimer > 0) L.dOpen = true;
  else {
    let inside = false;
    for (let ty = Math.floor(p.y / TS); ty <= Math.floor((p.y + p.h - 0.01) / TS); ty++)
      for (let tx = Math.floor(p.x / TS); tx <= Math.floor((p.x + p.w - 0.01) / TS); tx++) if (tileAt(tx, ty) === "d") inside = true;
    if (L.dOpen && !inside) sfx.toggle();
    L.dOpen = inside;
  }
}
// Ladders (l): open air you can climb at CLIMB_V. Run the ladder one tile above the ledge it leads to.
const CLIMB_V = 150;
// Bushes (b): open air you can crouch in. While you stand in one no guard or searchlight can see you, and a
// guard who walks right through you does not notice. Step out behind him.
// Poison fog (f): open air. Inside it no guard or searchlight sees you, but you hold your breath:
// FOG_T seconds in the fog kills you, and breath comes back FOG_BACK times as fast once you are out.
const FOG_T = 1.8, FOG_BACK = 1.5;
// Water (e): with your head under you are hidden from guards and searchlights, but AIR_T seconds under drowns you.
const SWIM_V = 150, SWIM_SINK = 45, AIR_T = 8;
const underWater = (p) => tileAt(Math.floor((p.x + p.w / 2) / TS), Math.floor((p.y + 5) / TS)) === "e";
function drawWater(t) {
  const x0 = Math.max(0, Math.floor(cam.x / TS) - 1), x1 = Math.min(L.W - 1, Math.ceil((cam.x + viewW) / TS) + 1);
  const y0 = Math.max(0, Math.floor(cam.y / TS) - 1), y1 = Math.min(L.H - 1, Math.ceil((cam.y + viewH) / TS) + 1);
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
    if (L.grid[y][x] !== "e") continue;
    const px = x * TS, py = y * TS, top = y === 0 || L.grid[y - 1][x] !== "e";
    ctx.fillStyle = top ? "rgba(60,120,180,0.42)" : "rgba(30,70,130,0.55)"; ctx.fillRect(px, py, TS, TS);
    if (top) {
      ctx.fillStyle = "rgba(170,215,240,0.75)";
      for (let k = 0; k < 4; k++) { const wx = px + k * 8, wy = py + 2 + Math.sin(t * 3 + x * 1.3 + k) * 1.5; ctx.fillRect(wx, wy, 6, 2); }
    } else if (hash(x, y) > 0.8) {
      const by = py + TS - ((t * 20 + hash(y, x) * 32) % TS);
      ctx.fillStyle = "rgba(170,215,240,0.4)"; ctx.beginPath(); ctx.arc(px + 8 + hash(x + 3, y) * 16, by, 2, 0, Math.PI * 2); ctx.fill();
    }
  }
  const p = L.player;
  if (p.air > 0.05 && mode === "play") {
    const left = Math.max(0, 1 - p.air / AIR_T), bx = p.x + p.w / 2 - 14, by = p.y - 18;
    ctx.fillStyle = "rgba(10,12,20,0.7)"; ctx.fillRect(bx - 1, by - 1, 30, 5);
    ctx.fillStyle = left < 0.3 ? "#d0583f" : "#8fc4e8"; ctx.fillRect(bx, by, 28 * left, 3);
  }
}
const inFog = (p) => tileAt(Math.floor((p.x + p.w / 2) / TS), Math.floor((p.y + p.h / 2) / TS)) === "f";
function drawFog(t) {
  const x0 = Math.max(0, Math.floor(cam.x / TS) - 1), x1 = Math.min(L.W - 1, Math.ceil((cam.x + viewW) / TS) + 1);
  const y0 = Math.max(0, Math.floor(cam.y / TS) - 1), y1 = Math.min(L.H - 1, Math.ceil((cam.y + viewH) / TS) + 1);
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
    if (L.grid[y][x] !== "f") continue;
    const px = x * TS, py = y * TS;
    ctx.fillStyle = "rgba(96,150,70,0.34)"; ctx.fillRect(px, py, TS, TS);
    for (let k = 0; k < 2; k++) {
      const cx = px + 16 + Math.sin(t * 0.9 + x * 1.7 + k * 2.1) * 9, cy = py + 16 + Math.cos(t * 0.7 + y * 1.3 + k) * 7;
      ctx.fillStyle = "rgba(140,190,90,0.22)"; ctx.beginPath(); ctx.arc(cx, cy, 11 + k * 3, 0, Math.PI * 2); ctx.fill();
    }
  }
  const p = L.player;
  if (p.fog > 0.05 && mode === "play") {
    const left = Math.max(0, 1 - p.fog / FOG_T), bx = p.x + p.w / 2 - 14, by = p.y - 12;
    ctx.fillStyle = "rgba(10,12,20,0.7)"; ctx.fillRect(bx - 1, by - 1, 30, 5);
    ctx.fillStyle = left < 0.35 ? "#d0583f" : "#9fd07a"; ctx.fillRect(bx, by, 28 * left, 3);
  }
}
const inBush = (p) => tileAt(Math.floor((p.x + p.w / 2) / TS), Math.floor((p.y + p.h - 6) / TS)) === "b";
function drawBushes(t) {
  const x0 = Math.max(0, Math.floor(cam.x / TS) - 1), x1 = Math.min(L.W - 1, Math.ceil((cam.x + viewW) / TS) + 1);
  const y0 = Math.max(0, Math.floor(cam.y / TS) - 1), y1 = Math.min(L.H - 1, Math.ceil((cam.y + viewH) / TS) + 1);
  const hid = inBush(L.player);
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
    if (L.grid[y][x] !== "b") continue;
    const px = x * TS, py = y * TS, sw = Math.sin(t * 2 + x) * 1.5;
    ctx.globalAlpha = hid ? 0.82 : 1;
    for (let k = 0; k < 5; k++) {
      const cx = px + 4 + k * 6 + sw * (k % 2 ? 1 : -1), cy = py + 14 + hash(x, y + k) * 8, r = 8 + hash(x + k, y) * 4;
      ctx.fillStyle = k % 2 ? "#2f5a3a" : "#3e7048"; ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.fill();
    }
    ctx.fillStyle = "#24442c"; ctx.fillRect(px, py + 24, TS, 8);
    ctx.globalAlpha = 1;
  }
}
// Bells (&): hang one from a beam and strike it with the hook. Every guard within BELL_R tiles turns to face
// the bell (a watcher keeps staring at it a while), which can turn a guard's back to you.
const BELL_R = 7;
function ringBell(tx, ty) {
  const bx = tx * TS + 16, by = ty * TS + 16;
  if (!L.rung) L.rung = {};
  L.rung[tx + "," + ty] = runTime;
  bump("bells");
  tone(660, 0.5, "triangle", 0.08); tone(990, 0.6, "sine", 0.04, 0, 0.02);
  burst(bx, by, 14, "#e0b45a", 140);
  for (const g of L.guards) {
    if (!g.alive || Math.abs(g.x + g.w / 2 - bx) > BELL_R * TS || Math.abs(g.y - by) > 4 * TS) continue;
    g.dir = Math.sign(bx - (g.x + g.w / 2)) || g.dir;
    if (g.kind === "patrol") g.wait = 0;
    if (g.kind === "watch") g.turnT = WATCH_T * 2;
    g.heard = 1.2;
  }
}
// Pulley trolleys (u rolls right, y rolls left): a block on an overhead rail (-). Hook it and it rolls to the far
// end of its rail, carrying you; let go and it waits a moment, then rolls back home.
const TROLLEY_V = 150, TROLLEY_BACK = 90, TROLLEY_WAIT = 0.8;
function updateTrolleys(dt) {
  if (!L.trolleys) return;
  const h = L.hook, p = L.player;
  for (const t of L.trolleys) {
    if (t.x === undefined) {
      t.x = t.hx * TS; t.y = t.ty * TS; t.home = t.x; t.idle = 0;
      let e = t.hx; while (tileAt(e + t.dir, t.ty) === "-") e += t.dir;
      t.end = e * TS;
    }
    const on = h.state === "attached" && h.trolley === t;
    t.idle = on ? 0 : t.idle + dt;
    const goal = on ? t.end : t.idle > TROLLEY_WAIT ? t.home : t.x;
    const step = clamp(goal - t.x, -(on ? TROLLEY_V : TROLLEY_BACK) * dt, (on ? TROLLEY_V : TROLLEY_BACK) * dt);
    t.x += step; t.moving = Math.abs(step) > 0.01;
    if (on) {
      h.ax += step;
      if (!p.ground && t.moving) p.vx += (t.dir * TROLLEY_V - p.vx) * Math.min(1, 3 * dt);
    }
  }
}
function drawTrolleys(t) {
  if (!L.trolleys) return;
  for (const tr of L.trolleys) {
    if (tr.x === undefined) continue;
    const px = tr.x, py = tr.y, spin = tr.moving ? t * 12 * tr.dir : 0;
    ctx.fillStyle = "#3a3f4e"; ctx.fillRect(px + 6, py + 6, TS - 12, 14);
    for (const wx of [px + 10, px + 22]) {
      ctx.save(); ctx.translate(wx, py + 4); ctx.rotate(spin);
      ctx.fillStyle = "#8a96b4"; ctx.beginPath(); ctx.arc(0, 0, 4, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = "#2a2f3c"; ctx.fillRect(-1, -4, 2, 8);
      ctx.restore();
    }
    ctx.fillStyle = "#c9a45a"; ctx.fillRect(px + 14, py + 20, 4, 4);
    ctx.strokeStyle = "#c9a45a"; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(px + 16, py + 26, 3, 0, Math.PI * 2); ctx.stroke();
  }
}
// Cracked walls (w): solid, and the hook cannot bite them, but WALL_HITS strikes bring down the whole column
// of cracked blocks. The crash carries: every guard within WALL_R tiles turns to face it.
const WALL_HITS = 2, WALL_R = 7;
function wallColumn(tx, ty) {
  let y0 = ty, y1 = ty;
  while (tileAt(tx, y0 - 1) === "w") y0--;
  while (tileAt(tx, y1 + 1) === "w") y1++;
  return [y0, y1];
}
function hitWall(tx, ty) {
  const [y0, y1] = wallColumn(tx, ty), k = tx + "," + y0;
  if (!L.wallHits) L.wallHits = {};
  L.wallHits[k] = (L.wallHits[k] || 0) + 1;
  L.wallHitT = L.wallHitT || {}; L.wallHitT[k] = runTime;
  const bx = tx * TS + 16, by = ty * TS + 16;
  if (L.wallHits[k] < WALL_HITS) {
    tone(140, 0.18, "square", 0.06); burst(bx, by, 6, "#8b8f9c", 90);
    return;
  }
  for (let y = y0; y <= y1; y++) { L.grid[y][tx] = " "; burst(bx, y * TS + 16, 10, "#8b8f9c", 170); }
  sfx.crack(); tone(90, 0.35, "sawtooth", 0.07); buzz(30);
  bump("walls");
  const my = (y0 + y1 + 1) / 2 * TS;
  for (const g of L.guards) {
    if (!g.alive || Math.abs(g.x + g.w / 2 - bx) > WALL_R * TS || Math.abs(g.y - my) > 4 * TS) continue;
    g.dir = Math.sign(bx - (g.x + g.w / 2)) || g.dir;
    if (g.kind === "patrol") g.wait = 0;
    if (g.kind === "watch") g.turnT = WATCH_T * 2;
    g.heard = 1.2;
  }
}
// Creaky boards (;): solid floor that groans underfoot. Every guard within CREAK_R tiles turns to face you.
const CREAK_R = 8, CREAK_COOL = 0.6;
function creakNoise(p) {
  p.creakT = CREAK_COOL; sfx.crack();
  burst(p.x + p.w / 2, p.y + p.h, 8, "#c9a45a", 90);
  for (const g of L.guards) {
    if (!g.alive || Math.abs(g.x - p.x) > CREAK_R * TS || Math.abs(g.y - p.y) > 3 * TS) continue;
    const d = Math.sign(p.x + p.w / 2 - (g.x + g.w / 2)) || g.dir;
    if (g.kind === "patrol") g.wait = 0;
    if (g.kind === "watch") g.turnT = WATCH_T;
    g.dir = d; g.heard = 1.2;
  }
}
// Deep snow (~): solid ground that halves your running speed and takes the spring out of your jump.
const SNOW_RUN = 0.5, SNOW_JUMP = 0.75;
// Icicles (v): hang under a ceiling. Walk beneath one and it shakes for ICE_SHAKE seconds, then drops; keep
// moving and it misses you. It shatters on whatever it hits and grows back after ICE_REGROW seconds.
const ICE_SHAKE = 0.35, ICE_REGROW = 3, ICE_W = 16, ICE_H = 24;
const iceBox = (c) => ({ x: c.tx * TS + 8, y: c.ty * TS + c.y, w: ICE_W, h: ICE_H });
function updateIcicles(dt) {
  const p = L.player, cx = p.x + p.w / 2;
  for (const c of L.icicles) {
    if (c.floor < 0) { let n = c.ty; while (n < L.H - 1 && !isSolid(c.tx, n + 1)) n++; c.floor = (n + 1) * TS; }
    if (c.st === 0) {
      if (mode === "play" && cx > c.tx * TS - 6 && cx < c.tx * TS + TS + 6 && p.y > c.ty * TS) { c.st = 1; c.t = ICE_SHAKE; sfx.crack(); }
    } else if (c.st === 1) {
      c.t -= dt; if (c.t <= 0) { c.st = 2; c.vy = 0; }
    } else if (c.st === 2) {
      c.vy = Math.min(c.vy + GRAV * dt, MAXFALL); c.y += c.vy * dt;
      if (c.ty * TS + c.y + ICE_H >= c.floor) { c.st = 3; c.t = ICE_REGROW; burst(c.tx * TS + 16, c.floor - 4, 12, "#cfefff", 160); sfx.crack(); }
    } else if (c.st === 3) {
      c.t -= dt;
      if (c.t <= 0) { c.y = 0; c.vy = 0; if (!overlap(p, iceBox(c))) c.st = 0; }
    }
  }
}
// Crosswind ({ blows left, } blows right): open air that gusts for GUST_ON seconds out of every GUST_T, all in
// step; the streaks thicken GUST_WARN seconds before a gust. A gust pushes harder than you can run against it.
const GUST_T = 3.2, GUST_ON = 1.6, GUST_WARN = 0.4, GUST_PUSH = 260;
// 0 still, 1 about to blow, 2 blowing
const gustState = (t) => { const u = t % GUST_T; return u < GUST_ON ? 2 : u > GUST_T - GUST_WARN ? 1 : 0; };
// For tests: the gust blows (on = 1) or stays still (on = 0) for the whole of the next `secs` seconds.
function gustClear(on, secs) {
  for (let s = 0; s <= secs; s += 0.05) if ((gustState(runTime + s) === 2) !== !!on) return false;
  return true;
}
// Moving platforms (= slides left and right, | rises and falls): a plank two tiles wide that travels back and
// forth at MOVER_V along its track (ending at anything solid or a ! marker), resting MOVER_WAIT seconds at each
// end, and carries whoever stands on it. A plank marked at the far end of its track starts by heading back.
const MOVER_V = 80, MOVER_W = 64, MOVER_H = 12, MOVER_WAIT = 0.8;
function moverTrack(m) {
  if (m.a >= 0) return;
  const ok = (x, y) => !isSolid(x, y) && tileAt(x, y) !== "!";
  let a = m.vert ? m.ty : m.tx, b = a;
  if (m.vert) { const ok2 = (y) => ok(m.tx, y) && ok(m.tx + 1, y); while (a > 0 && ok2(a - 1)) a--; while (b < L.H - 2 && ok2(b + 1)) b++; }
  else { while (a > 0 && ok(a - 1, m.ty)) a--; while (b < L.W - 3 && ok(b + 2, m.ty)) b++; }
  m.a = a; m.b = b;
}
// The plank's box at time t.
function moverBox(m, t) {
  moverTrack(m);
  const len = (m.b - m.a) * TS, home = ((m.vert ? m.ty : m.tx) - m.a) * TS;
  let pos = home;
  if (len > 0) {
    const D = len / MOVER_V, w = MOVER_WAIT, s0 = home >= len ? D + w : home / MOVER_V;
    const u = (s0 + Math.max(0, t)) % (2 * (D + w));
    pos = u < D ? u * MOVER_V : u < D + w ? len : u < 2 * D + w ? len - (u - D - w) * MOVER_V : 0;
  }
  return m.vert ? { x: m.tx * TS, y: m.a * TS + pos, w: MOVER_W, h: MOVER_H } : { x: m.a * TS + pos, y: m.ty * TS, w: MOVER_W, h: MOVER_H };
}
// For tests: plank i's left edge / top in tiles, and which way it is heading (+1 right or down).
const mvX = (i) => moverBox(L.movers[i], runTime).x / TS, mvY = (i) => moverBox(L.movers[i], runTime).y / TS;
const mvD = (i) => { const m = L.movers[i], a = moverBox(m, runTime), b = moverBox(m, runTime + 0.02); return Math.sign(m.vert ? b.y - a.y : b.x - a.x); };
// Carry a player who stands on a plank by however far it moved this frame.
function updateMovers(dt) {
  const p = L.player;
  for (const m of L.movers) {
    const o = moverBox(m, runTime - dt), n = moverBox(m, runTime);
    const riding = p.vy >= 0 && Math.abs(p.y + p.h - o.y) < 2.5 && p.x + p.w > o.x + 1 && p.x < o.x + o.w - 1;
    if (!riding) {
      // a plank that moves into you pushes you aside, or crushes you if it comes down on you
      if (mode === "play" && overlap(p, n) && !overlap(p, o)) {
        if (m.vert && n.y > o.y) { die("발판에 깔렸다"); return; }
        if (!m.vert) moveAxis(p, "x", n.x - o.x);
      }
      continue;
    }
    if (n.x !== o.x) moveAxis(p, "x", n.x - o.x);
    if (n.y !== o.y) p.y = n.y - p.h;
  }
}
// Saw blades (@ runs left and right, % runs up and down): a spinning blade that slides back and forth at
// SAW_V along its track, which ends at anything solid or at a ! marker. It starts moving right (or down).
const SAW_V = 150, SAW_R = 12;
function sawTrack(w) {
  if (w.a >= 0) return;
  const ok = (x, y) => !isSolid(x, y) && tileAt(x, y) !== "!";
  let a = w.vert ? w.ty : w.tx, b = a;
  if (w.vert) { while (a > 0 && ok(w.tx, a - 1)) a--; while (b < L.H - 1 && ok(w.tx, b + 1)) b++; }
  else { while (a > 0 && ok(a - 1, w.ty)) a--; while (b < L.W - 1 && ok(b + 1, w.ty)) b++; }
  w.a = a; w.b = b;
}
// Centre of saw w at time t, in pixels.
function sawAt(w, t) {
  sawTrack(w);
  const len = (w.b - w.a) * TS, home = ((w.vert ? w.ty : w.tx) - w.a) * TS;
  let pos = home;
  if (len > 0) { const u = (home + SAW_V * t) % (2 * len); pos = u <= len ? u : 2 * len - u; }
  return w.vert ? { x: w.tx * TS + 16, y: w.a * TS + pos + 16 } : { x: w.a * TS + pos + 16, y: w.ty * TS + 16 };
}
const sawBox = (w, t) => { const c = sawAt(w, t); return { x: c.x - SAW_R, y: c.y - SAW_R, w: SAW_R * 2, h: SAW_R * 2 }; };
// True when a runner leaving column x0 now at v tiles/s (negative = leftward) on the floor below row ty reaches
// x1 without touching a saw; with jx it jumps once it passes column jx (checked at a few speeds, for tests).
function sawRun(x0, x1, ty, v, jx = null) {
  for (const k of [0.9, 1, 1.1]) {
    const sp = v * k, T = Math.abs((x1 - x0) / sp), tj = jx == null ? Infinity : (jx - x0) / sp;
    for (let s = 0; s <= T; s += 0.02) {
      const u = s - tj, dy = u > 0 ? Math.min(0, -JUMP * u + GRAV * u * u / 2) : 0;
      const box = { x: (x0 + sp * s) * TS, y: ty * TS + 4 + dy, w: PW, h: PH };
      for (const w of L.saws) if (overlap(box, sawBox(w, runTime + s))) return false;
    }
  }
  return true;
}
// Arrow traps (R fires right, r fires left): a slot in the wall that looses an arrow every ARROW_T seconds.
// The arrow flies at ARROW_V until it meets something solid; arrows fly at waist height, so a jump clears them.
const ARROW_T = 2, ARROW_V = 420, ARROW_L = 22, ARROW_WARN = 0.35;
const arrowPhase = (a, t) => (t + a.tx * 0.3) % ARROW_T;
// The boxes of every arrow in flight from launcher `a` at time t.
function arrowBoxes(a, t) {
  if (a.range < 0) { let n = 0; while (n < 80 && !isSolid(a.tx + a.dir * (n + 1), a.ty)) n++; a.range = n * TS; }
  const out = [], face = a.dir > 0 ? (a.tx + 1) * TS : a.tx * TS, y = a.ty * TS + 13;
  for (let u = arrowPhase(a, t); u * ARROW_V < a.range + ARROW_L; u += ARROW_T) {
    const d = u * ARROW_V, near = Math.max(0, d - ARROW_L), far = Math.min(d, a.range);
    if (far <= near) continue;
    out.push(a.dir > 0 ? { x: face + near, y, w: far - near, h: 6 } : { x: face - far, y, w: far - near, h: 6 });
  }
  return out;
}
// True when a runner leaving column x0 now at v tiles/s (negative = leftward) reaches x1 without meeting an arrow
// on row ty, checked at a few speeds around v; t0 delays the start (for tests).
function arrowRun(x0, x1, ty, v, t0 = 0) {
  for (const k of [0.9, 1, 1.1]) {
    const sp = v * k, T = Math.abs((x1 - x0) / sp);
    for (let s = 0; s <= T; s += 0.02) {
      const box = { x: (x0 + sp * s) * TS - 3, y: ty * TS + 4, w: PW + 6, h: PH };
      for (const a of L.arrows) if (a.ty === ty && arrowBoxes(a, runTime + t0 + s).some((b) => overlap(box, b))) return false;
    }
  }
  return true;
}
// True when no arrow on row ty crosses columns x0..x1 between t0 and t1 seconds from now (for tests).
function arrowGap(x0, x1, ty, t0, t1) {
  const box = { x: x0 * TS, y: ty * TS, w: (x1 - x0 + 1) * TS, h: TS };
  for (let s = t0; s <= t1; s += 0.02) for (const a of L.arrows) if (a.ty === ty && arrowBoxes(a, runTime + s).some((b) => overlap(box, b))) return false;
  return true;
}
// Barrel chutes (n): a hatch at floor level that rolls a barrel out to the left every BARREL_T seconds.
// The barrel rolls at BARREL_V along the floor until it hits a wall or tips into a pit; jump over it.
const BARREL_T = 3, BARREL_V = 150, BARREL_R = 11, BARREL_WARN = 0.5;
const barrelPhase = (b, t) => (t + b.tx * 0.37) % BARREL_T;
function barrelBoxes(b, t) {
  if (b.range < 0) {
    let n = 0; const free = (k) => !isSolid(b.tx + b.dir * k, b.ty);
    while (n < 80 && free(n + 1) && isSolid(b.tx + b.dir * (n + 1), b.ty + 1)) n++;
    b.range = n * TS + (n < 80 && free(n + 1) ? BARREL_R : 0); // over a pit edge it rolls on until it tips in
  }
  const out = [], face = b.dir > 0 ? (b.tx + 1) * TS : b.tx * TS, y = (b.ty + 1) * TS - BARREL_R * 2;
  for (let u = barrelPhase(b, t); u * BARREL_V <= b.range; u += BARREL_T) {
    const d = u * BARREL_V, w = Math.min(d, BARREL_R * 2);
    if (w <= 0) continue;
    out.push(b.dir > 0 ? { x: face + d - w, y, w, h: BARREL_R * 2, d } : { x: face - d, y, w, h: BARREL_R * 2, d });
  }
  return out;
}
// Blinking planks (Z and z): Z is solid for the first half of every BLINK_T seconds and z for the second,
// so the two sets take turns. A plank flickers for BLINK_WARN seconds before it vanishes, and a set never
// reappears while you are standing inside one of its tiles.
const BLINK_T = 3, BLINK_WARN = 0.45;
const blinkTarget = (ch, t) => ((t % BLINK_T) < BLINK_T / 2) === (ch === "Z");
const blinkWarn = (ch, t) => { const u = (t + (ch === "Z" ? 0 : BLINK_T / 2)) % BLINK_T; return u >= BLINK_T / 2 - BLINK_WARN && u < BLINK_T / 2; };
// True when the set `ch` is solid now and stays solid for the next `secs` seconds (on = 1), or stays gone (on = 0) (for tests).
// With `from`, only the stretch from `from` to `secs` seconds ahead is checked.
function blinkClear(ch, on, secs, from = 0) {
  if (!from && L.bz[ch] !== !!on) return false;
  for (let s = from; s <= secs; s += 0.05) if (blinkTarget(ch, runTime + s) !== !!on) return false;
  return true;
}
// Crushers (M): an iron mount in the ceiling with a stone weight that rests up, shakes, slams down to the
// floor below, sits there, then winches back up. Each column runs the cycle shifted, like the vents.
const CRUSH_T = 3.4, CRUSH_REST = 1.3, CRUSH_WARN = 0.45, CRUSH_FALL = 0.15, CRUSH_SIT = 0.5;
// 0 = fully up, 1 = on the floor
function crushPos(tx, t) {
  const u = (t + tx * 0.5) % CRUSH_T, a = CRUSH_REST + CRUSH_WARN;
  if (u < a) return 0;
  if (u < a + CRUSH_FALL) { const k = (u - a) / CRUSH_FALL; return k * k; }
  if (u < a + CRUSH_FALL + CRUSH_SIT) return 1;
  return 1 - (u - a - CRUSH_FALL - CRUSH_SIT) / (CRUSH_T - a - CRUSH_FALL - CRUSH_SIT);
}
const crushWarn = (tx, t) => { const u = (t + tx * 0.5) % CRUSH_T; return u >= CRUSH_REST && u < CRUSH_REST + CRUSH_WARN; };
// The weight's box; reach = empty tiles below the mount (measured once, when first needed).
function crushBox(c, t) {
  if (!c.reach) { let h = 0; while (h < 30 && !isSolid(c.tx, c.ty + h + 1)) h++; c.reach = Math.max(1, h); }
  const y = (c.ty + 1) * TS + crushPos(c.tx, t) * (c.reach - 1) * TS;
  return { x: c.tx * TS + 2, y, w: TS - 4, h: TS };
}
// True when no crusher in columns x0..x1 leaves its resting place within the next `secs` seconds (for tests).
function crushClear(x0, x1, secs) {
  for (const c of L.crushers) if (c.tx >= x0 && c.tx <= x1)
    for (let s = 0; s <= secs; s += 0.05) if (crushPos(c.tx, runTime + s) > 0) return false;
  return true;
}
// True when a runner leaving column x0 now at v tiles/s (negative = leftward) reaches column x1 without
// passing under a weight that is off its rest; checked at a few speeds around v for slack (for tests).
function crushRun(x0, x1, v) {
  for (const k of [0.88, 1, 1.12]) {
    const sp = v * k, T = Math.abs((x1 - x0) / sp);
    for (let s = 0; s <= T; s += 0.03) {
      const x = x0 + sp * s + 0.28;
      for (const c of L.crushers) if (Math.abs(c.tx + 0.5 - x) < 1.15 && crushPos(c.tx, runTime + s) > 0) return false;
    }
  }
  return true;
}
// True when no vent in columns x0..x1 fires within the next `secs` seconds (used by tests to time a crossing).
function ventClear(x0, x1, secs) {
  for (const v of L.vents) if (v.tx >= x0 && v.tx <= x1)
    for (let s = 0; s <= secs; s += 0.05) if (ventState(v.tx, runTime + s) === 2) return false;
  return true;
}

// ---------- collision ----------
function blockers(box, self) {
  const out = [];
  const x0 = Math.floor(box.x / TS), x1 = Math.floor((box.x + box.w - 0.001) / TS);
  const y0 = Math.floor(box.y / TS), y1 = Math.floor((box.y + box.h - 0.001) / TS);
  for (let ty = y0; ty <= y1; ty++)
    for (let tx = x0; tx <= x1; tx++)
      if (isSolid(tx, ty)) out.push({ x: tx * TS, y: ty * TS, w: TS, h: TS, tile: true });
  for (const c of L.crates) if (c !== self && overlap(box, c)) out.push(c);
  for (const m of L.movers) { const r = moverBox(m, runTime); if (overlap(box, r)) out.push({ ...r, tile: true }); }
  return out;
}
// Moves a box along one axis in small steps. Anything the box already overlapped is ignored,
// so a gate that closes on top of you never traps you.
function moveAxis(b, axis, amt) {
  let remaining = amt;
  const size = axis === "x" ? "w" : "h";
  while (Math.abs(remaining) > 1e-6) {
    const s = clamp(remaining, -6, 6);
    // shrunk copy of the old box: float-sized overlaps must not count as "already inside"
    const core = { x: b.x + 0.5, y: b.y + 0.5, w: b.w - 1, h: b.h - 1 };
    b[axis] += s;
    let bl = blockers(b, b).filter((r) => !overlap(core, r));
    if (bl.length && b === L.player && axis === "x" && bl.every((r) => !r.tile)) {
      for (const c of bl) moveAxis(c, "x", s);
      bl = blockers(b, b).filter((r) => !overlap(core, r));
    }
    if (bl.length) {
      if (s > 0) b[axis] = Math.min(...bl.map((r) => r[axis])) - b[size];
      else b[axis] = Math.max(...bl.map((r) => r[axis] + r[size]));
      return true;
    }
    remaining -= s;
  }
  return false;
}
const onGround = (b) => blockers({ x: b.x, y: b.y + 1, w: b.w, h: b.h }, b).some((r) => !overlap(b, r));

function pointBlocked(x, y, withCrates) {
  if (isSolid(Math.floor(x / TS), Math.floor(y / TS))) return true;
  if (withCrates) for (const c of L.crates) if (inRect(x, y, c)) return true;
  return false;
}
function segClear(x0, y0, x1, y1, skipA, skipB, withCrates) {
  const dx = x1 - x0, dy = y1 - y0, d = Math.hypot(dx, dy);
  if (d < 1) return true;
  for (let t = skipA; t < d - skipB; t += 5) if (pointBlocked(x0 + dx * t / d, y0 + dy * t / d, withCrates)) return false;
  return true;
}
function rayLen(x, y, dx, dy, max) {
  for (let t = 0; t < max; t += 5) if (pointBlocked(x + dx * t, y + dy * t, true)) return t;
  return max;
}

// ---------- hook ----------
function handPos() { const p = L.player; return { x: p.x + p.w / 2, y: p.y + p.h / 2 - 4 }; }
function mouseWorld() { return { x: mouse.sx / scale + cam.x, y: mouse.sy / scale + cam.y }; }

function testPoint(x, y) {
  for (const c of L.crates) if (inRect(x, y, c)) return { kind: "crate", c };
  if (L.trolleys) for (const t of L.trolleys) if (inRect(x, y, { x: t.x + 2, y: t.y + 2, w: TS - 4, h: TS - 2 })) return { kind: "trolley", t };
  for (const g of L.guards) if (g.alive && inRect(x, y, g)) return { kind: "guard", g };
  for (const l of L.lamps) if (inRect(x, y, { x: l.x - 11, y: l.y - 14, w: 22, h: 24 })) return { kind: "lamp", l };
  const tx = Math.floor(x / TS), ty = Math.floor(y / TS), ch = tileAt(tx, ty);
  if (solidChar(ch)) return { kind: ch === "#" || ch === "C" ? "anchor" : ch === "S" ? "switch" : ch === "&" ? "bell" : ch === "w" ? "wall" : "steel", tx, ty };
  return null;
}
function probeDir(o, ang) {
  const dx = Math.cos(ang), dy = Math.sin(ang);
  for (let t = 4; t <= HOOK_RANGE; t += 4) {
    const x = o.x + dx * t, y = o.y + dy * t, hit = testPoint(x, y);
    if (hit) {
      if (hit.kind === "guard") hit.back = hit.g.dir * (o.x - (hit.g.x + hit.g.w / 2)) < 0;
      return { x, y, ox: o.x, oy: o.y, dx, dy, hit };
    }
  }
  return { x: o.x + dx * HOOK_RANGE, y: o.y + dy * HOOK_RANGE, ox: o.x, oy: o.y, dx, dy, hit: null };
}
const usefulHit = (h) => !!h && (h.kind === "anchor" || h.kind === "trolley" || h.kind === "switch" || h.kind === "bell" || h.kind === "lamp" || h.kind === "wall" || h.kind === "crate" || (h.kind === "guard" && h.back));
// A fingertip is imprecise, so on touch screens the aim snaps to the nearest useful target within ~16 degrees.
function probeAim() {
  const o = handPos(), m = mouseWorld();
  const base = Math.atan2(m.y - o.y, m.x - o.x);
  const a = probeDir(o, base);
  if (touchMode && !usefulHit(a.hit)) {
    for (let k = 1; k <= 8; k++) for (const sg of [1, -1]) {
      const b = probeDir(o, base + sg * k * 0.035);
      if (usefulHit(b.hit)) return b;
    }
  }
  return a;
}

// Auto-aim for the touch hook button: sweep the upper half-circle and pick the best target,
// favouring wooden anchors up and ahead of the player and skipping the beam already held.
function autoTarget() {
  const o = handPos(), p = L.player, h = L.hook;
  const dir = keys.TouchLeft ? -1 : keys.TouchRight ? 1 : p.face || 1;
  const want = -Math.PI / 2 + dir * 0.75;
  let best = null, bestScore = Infinity;
  for (let a = -Math.PI - 0.25; a <= 0.25; a += 0.02) {
    const r = probeDir(o, a);
    if (!usefulHit(r.hit)) continue;
    const d = Math.hypot(r.x - o.x, r.y - o.y);
    if (d < 40) continue;
    if (h.state === "attached" && Math.hypot(r.x - h.ax, r.y - h.ay) < 56) continue;
    let diff = Math.abs(a - want); if (diff > Math.PI) diff = 2 * Math.PI - diff;
    let score = diff * 2 + Math.abs(d - 200) / 160 + (r.hit.kind === "anchor" ? 0 : 1.2);
    if (h.state === "attached" && dir * (r.x - h.ax) < 32) score += 1.5;
    if (score < bestScore) { bestScore = score; best = r; }
  }
  return best;
}
function fireAuto() {
  if (mode !== "play") return;
  const a = autoTarget();
  if (!a) { sfx.clank(); return; }
  const h = L.hook, o = handPos();
  if (h.state === "pulling" && h.crate) h.crate.pulled = false;
  Object.assign(h, { state: "flying", x: o.x, y: o.y, dx: a.dx, dy: a.dy, dist: 0, crate: null, ox: o.x, trolley: null });
  sfx.fire();
}
function fireHook() {
  const h = L.hook, o = handPos(), m = mouseWorld();
  if (Math.hypot(m.x - o.x, m.y - o.y) < 2) return;
  if (L.hooksLeft != null) {
    if (L.hooksLeft <= 0) { if (L.msgCool <= 0) { toast("갈고리를 다 썼다", true); L.msgCool = 1.5; } return; }
    L.hooksLeft--;
  }
  const a = probeAim();
  if (h.state === "pulling" && h.crate) h.crate.pulled = false;
  Object.assign(h, { state: "flying", x: o.x, y: o.y, dx: a.dx, dy: a.dy, dist: 0, crate: null, ox: o.x });
  sfx.fire();
}
function releaseHook() {
  if (!L) return;
  const h = L.hook;
  if (h.state === "attached") { h.state = "retract"; h.x = h.ax; h.y = h.ay; }
  else if (h.state === "pulling") { if (h.crate) h.crate.pulled = false; h.state = "retract"; }
  else if (h.state === "flying") h.state = "retract";
}

function updateHook(dt) {
  const h = L.hook, p = L.player, o = handPos();
  if (h.state === "flying") {
    let travel = HOOK_SPEED * dt;
    while (travel > 0) {
      const s = Math.min(4, travel); travel -= s;
      h.x += h.dx * s; h.y += h.dy * s; h.dist += s;
      const hit = testPoint(h.x, h.y);
      if (hit) { onHookHit(hit); return; }
      if (h.dist >= HOOK_RANGE) { h.state = "retract"; return; }
    }
  } else if (h.state === "retract") {
    const dx = o.x - h.x, dy = o.y - h.y, d = Math.hypot(dx, dy);
    const s = 2600 * dt;
    if (d <= s + 6) h.state = "idle";
    else { h.x += dx / d * s; h.y += dy / d * s; }
  } else if (h.state === "attached") {
    if (!segClear(o.x, o.y, h.ax, h.ay, 10, 7, false)) { h.state = "retract"; h.x = h.ax; h.y = h.ay; burst(h.ax, h.ay, 6, ropeColor(runTime), 120); }
  } else if (h.state === "pulling") {
    const c = h.crate;
    const cx = c.x + c.w / 2, cy = c.y + c.h / 2;
    const dx = o.x - cx, dy = o.y - cy, d = Math.hypot(dx, dy);
    h.x = cx; h.y = cy;
    if (d < 50 || !segClear(o.x, o.y, cx, cy, 10, 20, false)) {
      c.pulled = false; c.vx = (dx / d) * 40; c.vy = 0; h.state = "retract";
    } else {
      c.vx = (dx / d) * PULL_SPEED; c.vy = (dy / d) * PULL_SPEED;
      if (c.moved < 0.3) { c.stuck += dt; if (c.stuck > 0.3) { c.pulled = false; h.state = "retract"; } }
      else c.stuck = 0;
    }
  }
}

function onHookHit(hit) {
  buzz(12);
  const h = L.hook, o = handPos();
  if (hit.kind === "anchor") {
    let ax = h.x, ay = h.y;
    for (let k = 0; k < 8 && pointBlocked(ax, ay, false); k++) { ax -= h.dx; ay -= h.dy; }
    h.ax = ax; h.ay = ay; h.state = "attached"; h.tx = hit.tx; h.ty = hit.ty;
    if (tileAt(hit.tx, hit.ty) === "C") { const k = hit.tx + "," + hit.ty; if (!(k in L.crack)) L.crack[k] = CRACK_T; }
    h.len = clamp(Math.hypot(o.x - ax, o.y - ay), ROPE_MIN, ROPE_MAX);
    bump("hooks");
    burst(ax, ay, 5, ropeColor(runTime), 90);
    sfx.attach();
  } else if (hit.kind === "trolley") {
    const t = hit.t;
    Object.assign(h, { state: "attached", ax: t.x + 16, ay: t.y + 26, tx: -1, ty: -1, trolley: t });
    h.len = clamp(Math.hypot(o.x - h.ax, o.y - h.ay), ROPE_MIN, ROPE_MAX);
    bump("hooks"); bump("trolleys");
    burst(h.ax, h.ay, 5, ropeColor(runTime), 90);
    sfx.attach();
  } else if (hit.kind === "bell") {
    h.state = "retract";
    ringBell(hit.tx, hit.ty);
  } else if (hit.kind === "lamp") {
    h.state = "retract";
    hit.l.off = runTime + LAMP_OFF; L.lampSee = 0;
    burst(hit.l.x, hit.l.y + 4, 12, "#9aa3b8", 70);
    sfx.toggle(); bump("lamps");
  } else if (hit.kind === "wall") {
    h.state = "retract";
    hitWall(hit.tx, hit.ty);
  } else if (hit.kind === "switch") {
    L.flip = !L.flip;
    h.state = "retract";
    burst(h.x, h.y, 12, L.flip ? "#d0583f" : "#3fa7a0", 160);
    sfx.toggle();
  } else if (hit.kind === "crate") {
    h.state = "pulling"; h.crate = hit.c; hit.c.pulled = true; hit.c.stuck = 0; hit.c.moved = 1;
    sfx.pull();
  } else if (hit.kind === "guard") {
    const g = hit.g;
    h.state = "retract";
    if (g.dir * (o.x - (g.x + g.w / 2)) < 0) killGuard(g);
    else { g.seeT = SEE_LIMIT; detected(g); }
  } else {
    h.state = "retract";
    burst(h.x - h.dx * 3, h.y - h.dy * 3, 6, "#c9d3ea", 140);
    sfx.clank();
  }
}

// ---------- player ----------
function updatePlayer(dt) {
  const p = L.player, h = L.hook;
  const left = keys.KeyA || keys.ArrowLeft || keys.TouchLeft, right = keys.KeyD || keys.ArrowRight || keys.TouchRight;
  const up = keys.KeyW || keys.ArrowUp || keys.TouchUp, down = keys.KeyS || keys.ArrowDown || keys.TouchDown;
  const ix = (right ? 1 : 0) - (left ? 1 : 0);
  const hooked = h.state === "attached";
  p.ground = onGround(p);
  // crumbling floor (N): the slab under your feet starts to crack the moment you stand on it
  if (p.ground) {
    const ty = Math.floor((p.y + p.h + 1) / TS);
    for (let tx = Math.floor(p.x / TS); tx <= Math.floor((p.x + p.w - 0.01) / TS); tx++)
      if (tileAt(tx, ty) === "N") { const k = tx + "," + ty; if (!(k in L.crack)) { L.crack[k] = FLOOR_CRACK; sfx.crack(); } }
    // creaky boards (;): stepping on one wakes every guard nearby, and they all turn to look at you
    let creak = false;
    for (let tx = Math.floor(p.x / TS); tx <= Math.floor((p.x + p.w - 0.01) / TS); tx++) if (tileAt(tx, ty) === ";") creak = true;
    if (creak && !(p.creakT > 0)) creakNoise(p);
  }
  if (p.creakT > 0) p.creakT -= dt;

  if (jumpQueued) { p.jbuf = 0.18; jumpQueued = false; } else p.jbuf -= dt;
  if (p.ground) p.coyote = 0.15 * (skin().coyote || 1); else p.coyote -= dt;

  if (p.ground) {
    // ice: slow to start, slow to stop
    const fy = Math.floor((p.y + p.h + 1) / TS);
    const under = tileAt(Math.floor((p.x + p.w / 2) / TS), fy), onIce = under === "I";
    // deep snow (~): half speed, and a jump from it only gets three quarters of the way up
    p.snowy = under === "~";
    p.vx = onIce ? approach(p.vx, ix * RUN * 1.1, (ix ? 520 : 260) * dt) : approach(p.vx, ix * RUN * (p.snowy ? SNOW_RUN : 1), ACC_G * dt);
  } else if (hooked) {
    if (ix) {
      const o = handPos();
      let nx = o.x - h.ax, ny = o.y - h.ay; const d = Math.hypot(nx, ny) || 1; nx /= d; ny /= d;
      let tx = -ny, ty = nx; if (tx < 0) { tx = -tx; ty = -ty; }
      p.vx += tx * ix * SWING_ACC * dt; p.vy += ty * ix * SWING_ACC * dt;
    }
  } else if (ix) {
    if (Math.sign(p.vx) !== ix || Math.abs(p.vx) < RUN) p.vx = approach(p.vx, ix * RUN, ACC_A * dt);
  } else {
    p.vx = approach(p.vx, 0, 700 * dt);
  }
  if (ix) p.face = ix; else if (Math.abs(p.vx) > 40) p.face = Math.sign(p.vx);

  p.vy = Math.min(p.vy + GRAV * dt, MAXFALL);

  if (p.jbuf > 0) {
    if (hooked) {
      releaseHook();
      p.vy = Math.min(p.vy - 160, -470); p.vx *= 1.08; p.hookJump = true;
      p.jbuf = 0; sfx.jump();
      burst(p.x + p.w / 2, p.y + p.h, 6, "#e9e3d3", 80);
    } else if (p.coyote > 0) {
      p.vy = -JUMP * (p.snowy ? SNOW_JUMP : 1); p.coyote = 0; p.jbuf = 0; sfx.jump();
    } else if (p.boots > 0 && p.airJump) {
      p.vy = -JUMP * 0.95; p.airJump = false; p.jbuf = 0; sfx.jump();
      burst(p.x + p.w / 2, p.y + p.h, 10, "#9fe0ff", 120);
    }
  }
  if (p.ground) { p.hookJump = false; p.airJump = true; }
  if (hooked) p.airJump = true;
  if (p.cloak > 0) p.cloak -= dt;
  if (p.boots > 0) p.boots -= dt;
  if (p.invul > 0) p.invul -= dt;
  if (p.vy >= 0) p.boost = false;
  if (!keys.Space && p.vy < -260 && !hooked && !p.ground && !p.hookJump && !p.boost) p.vy += GRAV * 0.9 * dt;

  if (hooked) {
    if (up) h.len = Math.max(ROPE_MIN, h.len - REEL * dt);
    if (down) h.len = Math.min(ROPE_MAX, h.len + REEL * dt);
    const o = handPos();
    let nx = o.x - h.ax, ny = o.y - h.ay; const d = Math.hypot(nx, ny) || 1; nx /= d; ny /= d;
    if (d >= h.len - 0.5) {
      const vr = p.vx * nx + p.vy * ny;
      if (vr > 0) { p.vx -= nx * vr; p.vy -= ny * vr; }
    }
  }

  // updraft: rising air pushes you up while you are inside it
  let inWind = false;
  for (let ty = Math.floor(p.y / TS); ty <= Math.floor((p.y + p.h - 1) / TS); ty++)
    for (let tx = Math.floor(p.x / TS); tx <= Math.floor((p.x + p.w - 1) / TS); tx++)
      if (tileAt(tx, ty) === "W") inWind = true;
  // falling bodies are caught hard so a drop into the column is never a straight fall-through
  if (inWind) { p.vy = approach(p.vy, -WIND_UP, (p.vy > 0 ? WIND_ACC * 3 : WIND_ACC) * dt); p.boost = true; }
  // with no input the air column holds you in place instead of letting momentum carry you out
  if (inWind && !ix && !hooked) p.vx = approach(p.vx, 0, 1400 * dt);

  // ladder (l): press up or down inside one to grab it; holding on cancels gravity, and a jump lets go
  const onLadder = !hooked && tileAt(Math.floor((p.x + p.w / 2) / TS), Math.floor((p.y + p.h / 2) / TS)) === "l";
  if (!onLadder) p.latched = false;
  else if ((up || down) && !p.latched) { p.latched = true; bump("ladders"); }
  if (p.latched) {
    if (p.jbuf > 0) { p.latched = false; p.vy = -JUMP * 0.8; p.jbuf = 0; sfx.jump(); }
    else p.vy = up ? -CLIMB_V : down ? CLIMB_V : 0;
    p.vx = approach(p.vx, ix * RUN * 0.7, ACC_G * dt);
    // with no sideways input, slide onto the middle of the ladder so the hole at the top lets you through
    if (!ix) { const cx = Math.floor((p.x + p.w / 2) / TS) * TS + (TS - p.w) / 2; moveAxis(p, "x", clamp(cx - p.x, -240 * dt, 240 * dt)); }
  }

  // water (e): swim. Up/down to swim, you sink slowly otherwise; at the surface, up (or jump) hops you out.
  p.swim = !hooked && !p.latched && tileAt(Math.floor((p.x + p.w / 2) / TS), Math.floor((p.y + p.h / 2) / TS)) === "e";
  if (p.swim) {
    const surface = tileAt(Math.floor((p.x + p.w / 2) / TS), Math.floor((p.y + 2) / TS)) !== "e";
    if (surface && (up || p.jbuf > 0)) { p.vy = -JUMP * 0.78; p.jbuf = 0; sfx.jump(); burst(p.x + p.w / 2, p.y + 6, 8, "#8fc4e8", 90); }
    else p.vy = approach(p.vy - GRAV * dt, up ? -SWIM_V : down ? SWIM_V : SWIM_SINK, 900 * dt); // water cancels this frame's gravity
    p.vx = clamp(approach(p.vx, ix * RUN * 0.6, ACC_G * dt), -RUN * 0.6, RUN * 0.6);
    p.coyote = 0;
  }

  // conveyor (> or <): standing on it carries you along on top of your own running
  // and leaving it (by jumping or running off the end) keeps the belt's speed as momentum
  if (p.ground && !hooked) {
    const belt = tileAt(Math.floor((p.x + p.w / 2) / TS), Math.floor((p.y + p.h + 1) / TS));
    p.carry = belt === ">" ? BELT_V : belt === "<" ? -BELT_V : 0;
    if (p.carry) moveAxis(p, "x", p.carry * dt);
  } else if (p.carry) { p.vx += p.carry; p.carry = 0; }
  // crosswind ({ or }): while the gust blows it shoves you sideways harder than you can run
  if (!hooked && L.gusty) {
    const gt = tileAt(Math.floor((p.x + p.w / 2) / TS), Math.floor((p.y + p.h / 2) / TS));
    if ((gt === "}" || gt === "{") && gustState(runTime) === 2) moveAxis(p, "x", (gt === "}" ? 1 : -1) * GUST_PUSH * dt);
  }
  const fallV = p.vy;
  if (moveAxis(p, "x", p.vx * dt)) p.vx = 0;
  if (moveAxis(p, "y", p.vy * dt)) p.vy = 0;
  // spring pad: landing on top throws you high
  if (fallV > 0 && p.vy === 0) {
    const fy = Math.floor((p.y + p.h + 1) / TS);
    for (let tx = Math.floor((p.x + 2) / TS); tx <= Math.floor((p.x + p.w - 3) / TS); tx++)
      if (tileAt(tx, fy) === "J") {
        p.vy = -SPRING; p.boost = true; p.coyote = 0; sfx.spring();
        L.springT = L.springT || {}; L.springT[tx + "," + fy] = 0.25;
        burst(p.x + p.w / 2, p.y + p.h, 8, "#7fd1c4", 120);
        break;
      }
  }
  // teleport doors: stepping into one puts you at its twin; you must leave the door before it works again
  {
    const cx = Math.floor((p.x + p.w / 2) / TS), cy = Math.floor((p.y + p.h / 2) / TS), ch = tileAt(cx, cy);
    if ((ch === "O" || ch === "Q") && !p.portalLock) {
      const twin = L.portals[ch].find((q) => q.tx !== cx || q.ty !== cy);
      if (twin) {
        burst(p.x + p.w / 2, p.y + p.h / 2, 12, ch === "O" ? "#b48cf0" : "#f0a0c0", 160);
        p.x = twin.tx * TS + (TS - p.w) / 2; p.y = twin.ty * TS + TS - p.h - 1;
        if (h.state !== "idle") h.state = "idle";
        p.portalLock = true; sfx.warp();
        burst(p.x + p.w / 2, p.y + p.h / 2, 12, ch === "O" ? "#b48cf0" : "#f0a0c0", 160);
      }
    } else if (ch !== "O" && ch !== "Q") p.portalLock = false;
  }

  if (h.state === "attached") {
    const o = handPos();
    let nx = o.x - h.ax, ny = o.y - h.ay; const d = Math.hypot(nx, ny) || 1; nx /= d; ny /= d;
    if (d > h.len) {
      const k = d - h.len;
      moveAxis(p, "x", -nx * k);
      moveAxis(p, "y", -ny * k);
      const d2 = Math.hypot(handPos().x - h.ax, handPos().y - h.ay);
      if (d2 - h.len > 40) h.len = d2 - 40;
    }
  }

  if (p.ground && Math.abs(p.vx) > 20) p.run += dt * Math.abs(p.vx) / 18;

  // scarf
  const s = p.scarf;
  s[0].x = p.x + p.w / 2 - p.face * 3; s[0].y = p.y + 9;
  for (let k = 1; k < s.length; k++) {
    const a = s[k - 1], b = s[k];
    b.y += 28 * dt; b.x -= p.face * 6 * dt;
    const dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy) || 1;
    b.x = a.x + dx / d * 3.6; b.y = a.y + dy / d * 3.6;
  }
}

// ---------- world ----------
function updateCrates(dt) {
  for (const c of L.crates) {
    if (!c.pulled) {
      c.vy = Math.min(c.vy + GRAV * dt, MAXFALL);
      if (c.ground) c.vx = approach(c.vx, 0, 1600 * dt);
    }
    const ox = c.x, oy = c.y;
    if (moveAxis(c, "x", c.vx * dt)) c.vx = 0;
    if (moveAxis(c, "y", c.vy * dt)) c.vy = 0;
    c.ground = onGround(c);
    c.moved = Math.hypot(c.x - ox, c.y - oy);
  }
}

// A rescued captive (h) walks your path CAPTIVE_DELAY seconds behind you. Guards can spot them too.
const CAPTIVE_DELAY = 0.6;
function canSeeCaptive(g) {
  const c = L.captive;
  if (!c || !c.freed || inBush(c) || inFog(c) || underWater(c)) return false;
  const ex = g.x + g.w / 2 + g.dir * 4, ey = g.y + 8;
  for (const [px, py] of [[c.x + c.w / 2, c.y + c.h / 2], [c.x + c.w / 2, c.y + 4]]) {
    const dx = px - ex, dy = py - ey;
    if (dx * g.dir <= 0 || Math.hypot(dx, dy) > VIS || Math.atan2(Math.abs(dy), Math.abs(dx)) > VIS_HALF) continue;
    if (segClear(ex, ey, px, py, 0, 0, true)) return true;
  }
  return false;
}
function updateCaptive(dt) {
  const c = L.captive, p = L.player;
  if (!c) return;
  if (!c.freed) {
    if (mode === "play" && overlap(p, c)) {
      c.freed = true; c.t = 0; c.trail = []; sfx.key(); buzz(25); burst(c.x + c.w / 2, c.y + 8, 16, "#e8c15a", 140);
      toast("구출했다 · 네 발자국을 따라온다. 경비 눈에 띄지 않게 데려가라", true);
    }
    return;
  }
  c.t += dt;
  c.trail.push([c.t, p.x + (p.w - c.w) / 2, p.y + p.h - c.h]);
  while (c.trail.length > 1 && c.trail[1][0] <= c.t - CAPTIVE_DELAY) c.trail.shift();
  const [, nx, ny] = c.trail[0];
  if (Math.abs(nx - c.x) > 0.5) c.face = Math.sign(nx - c.x);
  c.x = nx; c.y = ny;
}
function drawCaptive(t) {
  const c = L.captive;
  if (!c) return;
  const cx = c.x + c.w / 2, by = c.y + c.h;
  ctx.fillStyle = "#c9a45a"; ctx.fillRect(c.x + 3, c.y + 9, c.w - 6, c.h - 9);
  ctx.fillStyle = "#e8d2b0"; ctx.beginPath(); ctx.arc(cx, c.y + 6, 5, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = "#3a2c22"; ctx.fillRect(cx - 5, c.y, 10, 3);
  if (c.freed) { const sw = Math.sin(t * 10) * 2; ctx.fillStyle = "#8a6a3e"; ctx.fillRect(cx - 4 + sw, by - 4, 3, 4); ctx.fillRect(cx + 1 - sw, by - 4, 3, 4); return; }
  ctx.strokeStyle = "#8a96b4"; ctx.lineWidth = 2;
  for (let k = 0; k < 5; k++) { ctx.beginPath(); ctx.moveTo(c.hx - 6 + k * 7.5, c.hy - 8); ctx.lineTo(c.hx - 6 + k * 7.5, c.hy + c.h); ctx.stroke(); }
  ctx.fillStyle = "#8a96b4"; ctx.fillRect(c.hx - 8, c.hy - 10, 34, 3);
  ctx.fillStyle = "rgba(232,193,90," + (0.5 + 0.5 * Math.sin(t * 4)) + ")"; ctx.font = "bold 14px sans-serif"; ctx.textAlign = "center"; ctx.fillText("!", cx, c.hy - 14);
}
function canSee(g) {
  const p = L.player;
  if (p.cloak > 0 || p.invul > 0 || inBush(p) || inFog(p) || underWater(p)) return false;
  const ex = g.x + g.w / 2 + g.dir * 4, ey = g.y + 8;
  const pts = [[p.x + p.w / 2, p.y + p.h / 2], [p.x + p.w / 2, p.y + 4]];
  for (const [px, py] of pts) {
    const dx = px - ex, dy = py - ey;
    if (dx * g.dir <= 0) continue;
    if (Math.hypot(dx, dy) > VIS) continue;
    if (Math.atan2(Math.abs(dy), Math.abs(dx)) > VIS_HALF) continue;
    if (segClear(ex, ey, px, py, 0, 0, true)) return true;
  }
  return false;
}

function updateGuards(dt) {
  const p = L.player;
  for (const g of L.guards) {
    if (!g.alive) { g.deadT += dt; continue; }
    g.anim += dt;
    if (g.kind === "patrol") {
      if (g.wait > 0) { g.wait -= dt; if (g.wait <= 0) g.dir *= -1; }
      else {
        const nx = g.x + g.dir * PATROL_V * dt;
        const fx = g.dir > 0 ? nx + g.w + 1 : nx - 1;
        const tx = Math.floor(fx / TS), tyMid = Math.floor((g.y + g.h / 2) / TS), tyFeet = Math.floor((g.y + g.h - 2) / TS), tyBelow = Math.floor((g.y + g.h + 2) / TS);
        const crateAhead = L.crates.some((c) => inRect(fx, g.y + g.h / 2, c));
        const block = isSolid(tx, tyMid) || !isSolid(tx, tyBelow) || tileAt(tx, tyMid) === "!" || tileAt(tx, tyFeet) === "^" || crateAhead;
        if (block) g.wait = 1.1; else g.x = nx;
      }
    } else if (g.kind === "watch") {
      g.turnT -= dt;
      if (g.turnT <= 0) { g.dir *= -1; g.turnT = WATCH_T; }
    } else if (g.kind === "hunter") updateHunter(g, dt);
    if (g.kind !== "hunter" && mode === "play" && (canSee(g) || canSeeCaptive(g))) { g.seeT += dt; if (g.seeT >= SEE_LIMIT) detected(g); }
    else g.seeT = Math.max(0, g.seeT - dt * 0.7);

    if (mode === "play" && overlap(p, g) && g.boss && g.bst) {
      if (g.hurtT > 0) continue;
      if (g.bst === "stun" || g.bst === "daze" || (p.vy > 40 && p.y + p.h - g.y < 16)) { killGuard(g); if (p.vy > 40) p.vy = -300; continue; }
      if (p.invul <= 0) detected(g);
      continue;
    }
    if (mode === "play" && overlap(p, g)) {
      const behind = g.dir * ((p.x + p.w / 2) - (g.x + g.w / 2)) < 0;
      const above = p.vy > 40 && p.y + p.h - g.y < 16;
      if (behind || above || p.cloak > 0) { killGuard(g); if (above) p.vy = -280; }
      else if (!inBush(p)) detected(g);
    }
  }
}

// Hunters (m faces left, a faces right): they look about like a watcher, but seeing you is not the end: they
// shout and run at you (faster on harder modes, slower than you). Walls, ledge edges, pits, spikes and shut doors
// stop them, and they cannot climb. Out of sight (hidden, or simply gone) they halt, search HUNT_LOSE s and settle.
const HUNT_LOSE = 2.0;
// Action bosses (level.bossMoves: "charge" and/or "throw"): they see the whole arena, glare ("!") and then
// charge until they hit a wall (and stand stunned, open to a blow from any side) or throw a fast knife at you.
// Each blow knocks them back dazed; they speed up as they weaken.
const BOSS_AIM = 0.6, BOSS_CHARGE_V = 430, BOSS_STUN = 1.8, BOSS_DAZE = 1.7, BOSS_COOL = 2.6, KNIFE_V = 600;
function bossSees(g) {
  const p = L.player;
  if (p.cloak > 0 || p.invul > 0 || inBush(p) || inFog(p) || underWater(p)) return false;
  const ex = g.x + g.w / 2, ey = g.y + 8;
  for (const [px, py] of [[p.x + p.w / 2, p.y + p.h / 2], [p.x + p.w / 2, p.y + 4]]) {
    const dx = px - ex, dy = py - ey;
    if (Math.hypot(dx, dy) > VIS * 3 || Math.atan2(Math.abs(dy), Math.abs(dx)) > 0.62) continue;
    if (segClear(ex, ey, px, py, 0, 0, true)) return true;
  }
  return false;
}
function updateActionBoss(g, dt, moves) {
  const p = L.player, spd = 1 + 0.18 * ((g.maxHp || 3) - g.hp);
  g.t = (g.t || 0) - dt; if (g.hurtT > 0) g.hurtT -= dt;
  const face = () => { const d = Math.sign(p.x + p.w / 2 - (g.x + g.w / 2)); if (d) g.dir = d; };
  if (!g.bst) g.bst = "idle";
  if (g.bst === "idle") {
    g.turnT -= dt; if (g.turnT <= 0) { g.dir *= -1; g.turnT = WATCH_T * 1.4; }
    if (mode === "play" && bossSees(g)) { face(); g.bst = "aim"; g.t = BOSS_AIM / spd; sfx.alert(); }
  } else if (g.bst === "aim") {
    face();
    if (g.t <= 0) {
      g.mv = (g.mv || 0) + 1;
      const pick = moves.length > 1 ? moves[g.mv % moves.length] : moves[0];
      if (pick === "charge") { g.bst = "charge"; g.run = 0; sfx.toggle(); }
      else {
        L.knives = L.knives || [];
        L.knives.push({ x: g.x + g.w / 2 + g.dir * 12, y: g.y + 12, vx: g.dir * KNIFE_V * Math.min(spd, 1.3), spin: 0 });
        sfx.fire(); g.bst = "cool"; g.t = BOSS_COOL / spd;
      }
    }
  } else if (g.bst === "charge") {
    const v = BOSS_CHARGE_V * spd, nx = g.x + g.dir * v * dt, fx = g.dir > 0 ? nx + g.w + 1 : nx - 1;
    const tx = Math.floor(fx / TS), tyMid = Math.floor((g.y + g.h / 2) / TS), tyFeet = Math.floor((g.y + g.h - 2) / TS), tyBelow = Math.floor((g.y + g.h + 2) / TS);
    const wall = isSolid(tx, tyMid), edge = !isSolid(tx, tyBelow) || tileAt(tx, tyFeet) === "^";
    if (wall || edge || g.run > 60 * TS) {
      g.bst = wall ? "stun" : "cool"; g.t = wall ? BOSS_STUN : 0.8;
      if (wall) { sfx.crack(); buzz(30); burst(g.x + g.w / 2 + g.dir * 12, g.y + 12, 14, "#c9a45a", 160); }
    } else { g.x = nx; g.run += v * dt; }
  } else if (g.bst === "stun" || g.bst === "daze") {
    if (g.t <= 0) { g.bst = "cool"; g.t = 0.4; face(); }
  } else if (g.bst === "cool") {
    if (g.t <= 0) { g.bst = "idle"; g.turnT = WATCH_T; face(); }
  }
}
function updateKnives(dt) {
  if (!L.knives || !L.knives.length) return;
  const p = L.player;
  for (const k of L.knives) {
    k.x += k.vx * dt; k.spin += dt * 20;
    if (isSolid(Math.floor(k.x / TS), Math.floor(k.y / TS))) { k.dead = true; burst(k.x, k.y, 5, "#c8ccd8", 100); continue; }
    if (mode === "play" && p.invul <= 0 && k.x > p.x && k.x < p.x + p.w && k.y > p.y && k.y < p.y + p.h) { k.dead = true; die("표창에 맞았다"); }
  }
  L.knives = L.knives.filter((k) => !k.dead && k.x > -40 && k.x < L.W * TS + 40);
}
function drawKnives() {
  if (!L.knives) return;
  for (const k of L.knives) {
    ctx.save(); ctx.translate(k.x, k.y); ctx.rotate(k.spin);
    ctx.fillStyle = "#d8dce8"; ctx.beginPath(); ctx.moveTo(0, -7); ctx.lineTo(2, 0); ctx.lineTo(0, 7); ctx.lineTo(-2, 0); ctx.closePath(); ctx.fill();
    ctx.beginPath(); ctx.moveTo(-7, 0); ctx.lineTo(0, 2); ctx.lineTo(7, 0); ctx.lineTo(0, -2); ctx.closePath(); ctx.fill();
    ctx.restore();
  }
}
// The boss's name and health across the top of the screen.
function drawBossBar(w) {
  const b = L && L.guards.find((g) => g.boss);
  if (!b) return;
  const name = lvAt(cur).bossName || "백야후", mh = b.maxHp || 3, bw = Math.min(360, w * 0.5), x = (w - bw) / 2, y = 70;
  ctx.fillStyle = "rgba(10,8,16,0.72)"; ctx.fillRect(x - 10, y - 22, bw + 20, 36);
  ctx.fillStyle = "#e8c15a"; ctx.font = "bold 13px sans-serif"; ctx.textAlign = "center"; ctx.fillText(name + (b.alive ? "" : " · 쓰러짐"), w / 2, y - 7);
  for (let k = 0; k < mh; k++) {
    const sw = (bw - (mh - 1) * 4) / mh;
    ctx.fillStyle = b.alive && k < b.hp ? (b.bst === "stun" || b.bst === "daze" ? "#ffd47a" : "#d0583f") : "rgba(255,255,255,0.12)";
    ctx.fillRect(x + k * (sw + 4), y, sw, 7);
  }
}
function updateHunter(g, dt) {
  const moves = g.boss && lvAt(cur).bossMoves;
  if (moves) return updateActionBoss(g, dt, moves);
  const p = L.player, sees = mode === "play" && (canSee(g) || canSeeCaptive(g));
  if (sees) {
    if (!g.chase) { g.chase = true; g.alert = 1; sfx.alert(); toast("추적자가 쫓아온다!", true); bump("hunted"); }
    g.lost = 0; g.search = 0;
  } else if (g.chase) {
    g.lost += dt;
    if (g.lost > 0.25) { g.search += dt; if (g.search > HUNT_LOSE) { g.chase = false; g.alert = 0; g.turnT = WATCH_T * 1.4; } }
  }
  if (!g.chase) { g.turnT -= dt; if (g.turnT <= 0) { g.dir *= -1; g.turnT = WATCH_T * 1.4; } return; }
  if (g.lost > 0.25) return; // searching: stand still and look
  const want = Math.sign(p.x + p.w / 2 - (g.x + g.w / 2));
  if (want) g.dir = want;
  const v = [160, 190, 215][diff], nx = g.x + g.dir * v * dt;
  const fx = g.dir > 0 ? nx + g.w + 1 : nx - 1;
  const tx = Math.floor(fx / TS), tyMid = Math.floor((g.y + g.h / 2) / TS), tyFeet = Math.floor((g.y + g.h - 2) / TS), tyBelow = Math.floor((g.y + g.h + 2) / TS);
  const block = isSolid(tx, tyMid) || !isSolid(tx, tyBelow) || tileAt(tx, tyFeet) === "^" || L.crates.some((c) => inRect(fx, g.y + g.h / 2, c));
  if (!block && Math.abs(p.x + p.w / 2 - (g.x + g.w / 2)) > 4) g.x = nx;
}
function drawHunters(t) {
  for (const g of L.guards) {
    if (g.kind !== "hunter" || !g.alive) continue;
    const cx = g.x + g.w / 2;
    if (g.boss) {
      ctx.fillStyle = "rgba(40,20,50,0.85)"; ctx.beginPath(); ctx.moveTo(cx - 4, g.y + 6); ctx.lineTo(cx - 16 - g.dir * 4, g.y + g.h); ctx.lineTo(cx + 16 - g.dir * 4, g.y + g.h); ctx.lineTo(cx + 4, g.y + 6); ctx.fill();
      ctx.fillStyle = "#e8c15a"; ctx.fillRect(cx - 7, g.y - 6, 14, 4); for (const k of [-6, 0, 6]) ctx.fillRect(cx + k - 1, g.y - 10, 3, 4);
      const mh = g.maxHp || 3;
      for (let k = 0; k < mh; k++) { ctx.fillStyle = k < g.hp ? "#d0583f" : "rgba(255,255,255,0.2)"; ctx.fillRect(cx - mh * 4.5 + 1 + k * 9, g.y - 18, 7, 4); }
      if (g.bst === "aim") { ctx.fillStyle = Math.sin(t * 30) > 0 ? "#ff6a4a" : "#ffd47a"; ctx.font = "bold 20px sans-serif"; ctx.textAlign = "center"; ctx.fillText("!", cx, g.y - 24); }
      if (g.bst === "stun" || g.bst === "daze") for (let k = 0; k < 3; k++) {
        const a = t * 5 + k * 2.1; ctx.fillStyle = "#ffd47a"; ctx.beginPath(); ctx.arc(cx + Math.cos(a) * 12, g.y - 26 + Math.sin(a) * 4, 3, 0, Math.PI * 2); ctx.fill();
      }
      if (g.bst === "charge") for (let k = 0; k < 3; k++) { ctx.fillStyle = "rgba(201,164,90,0.5)"; ctx.beginPath(); ctx.arc(cx - g.dir * (14 + k * 9), g.y + g.h - 4, 4 - k, 0, Math.PI * 2); ctx.fill(); }
    }
    ctx.fillStyle = g.chase ? "#d0583f" : "#7a3a5a"; ctx.fillRect(g.x + 1, g.y + 14, g.w - 2, 4);
    ctx.fillStyle = g.chase ? "#ff6a4a" : "#c98ab0"; ctx.fillRect(cx + g.dir * 4 - 2, g.y + 6, 4, 2);
    if (g.chase) {
      ctx.fillStyle = g.lost > 0.25 ? "#e8c15a" : "#ff6a4a"; ctx.font = "bold 15px sans-serif"; ctx.textAlign = "center";
      ctx.fillText(g.lost > 0.25 ? "?" : "!!", cx, g.y - 8 + Math.sin(t * 12) * 1.5);
    }
  }
}
function killGuard(g) {
  if (!g.alive) return;
  // the boss takes three blows; after each he staggers away to his next post (1, then 2)
  if (g.boss && g.hp > 1) {
    g.hp--;
    const post = L.bossPosts && L.bossPosts[String((g.maxHp || 3) - g.hp)];
    burst(g.x + g.w / 2, g.y + 10, 22, "#8f2a2a", 240); sfx.kill(); buzz(40);
    if (post) { g.x = post.x * TS + 6; g.y = post.y * TS + TS - 30; Object.assign(g, { chase: false, alert: 0, lost: 0, search: 0, dir: -1, turnT: WATCH_T * 1.4, bst: g.bst && "idle" }); }
    else if (g.bst) {
      // leap back toward the roomier side of the arena, so the next charge has a run-up you can read
      const room = (d) => { let n = 0; for (let x = g.x; n < 8 * TS; n += 4, x += d * 4) { const fx = d > 0 ? x + g.w + 4 : x - 4; if (isSolid(Math.floor(fx / TS), Math.floor((g.y + g.h / 2) / TS)) || !isSolid(Math.floor(fx / TS), Math.floor((g.y + g.h + 2) / TS))) break; } return n; };
      const away = room(1) >= room(-1) ? 1 : -1, go = Math.min(4 * TS, room(away));
      g.x += away * go; burst(g.x + g.w / 2, g.y + g.h, 8, "#c9a45a", 120);
      Object.assign(g, { bst: "daze", t: BOSS_DAZE, hurtT: 1.0, dir: -away });
    } else Object.assign(g, { chase: false, alert: 0, lost: 0, search: 0, dir: -1, turnT: WATCH_T * 1.4 });
    L.player.invul = Math.max(L.player.invul, 0.6);
    toast(`${lvAt(cur).bossName || "백야후"}가 비틀거린다 · 남은 힘 ${g.hp}`, true);
    return;
  }
  if (L.spare && !g.target) { die(L.guards.some((q) => q.target) ? "표적이 아닌 자를 해쳤다" : "불살의 맹세를 어겼다"); return; }
  g.alive = false; g.deadT = 0; bump("kills"); if (g.kind === "hunter") bump("huntKills");
  burst(g.x + g.w / 2, g.y + 10, 18, "#8f2a2a", 220);
  burst(g.x + g.w / 2, g.y + 10, 8, "#e9e3d3", 160);
  sfx.kill();
  const left = L.guards.filter((q) => q.alive).length;
  toast(left ? `처치 · 남은 경비 ${left}` : "모든 경비 처치");
}
function detected(g) {
  if (mode !== "play" || L.player.invul > 0) return;
  g.alert = 1;
  sfx.alert();
  die("발각되었다");
}
function die(reason) {
  if (mode !== "play") return;
  const fell = reason === "추락했다";
  if (!fell && L.player.invul > 0) return;
  if (!fell && L.player.shield) {
    const q = L.player;
    q.shield = false; q.invul = 1.5; q.vy = -480;
    for (const g of L.guards) g.seeT = 0;
    burst(q.x + q.w / 2, q.y + q.h / 2, 18, "#ffd47a", 200);
    sfx.key(); buzz(25); toast("부적이 막아 주었다");
    return;
  }
  setMode("dead"); deadT = 0; runDeaths++; if (run) run.deaths++;
  if (tower) { tower.lives--; tower.deaths++; update("hud", { act: towerAct() }); }
  bump("deaths"); save.stats.clean = 0; writeSave();
  const p = L.player;
  burst(p.x + p.w / 2, p.y + p.h / 2, 26, "#0d0d12", 260);
  burst(p.x + p.w / 2, p.y + p.h / 2, 10, "#c8423b", 200);
  L.hook.state = "idle";
  sfx.die();
  buzz([30, 40, 30]);
  toast(reason, true);
}

function updateWorld(dt) {
  const p = L.player;
  // plates
  const bodies = [p, ...L.crates];
  let allPressed = L.plates.length > 0;
  for (const pl of L.plates) {
    const r = { x: pl.tx * TS + 2, y: pl.ty * TS + TS - 8, w: TS - 4, h: 8 };
    const was = pl.pressed;
    pl.pressed = bodies.some((b) => overlap(b, r));
    if (pl.pressed !== was) sfx.plate();
    if (!pl.pressed) allPressed = false;
  }
  if (allPressed !== L.plateOpen) { L.plateOpen = allPressed; sfx.door(); }

  if (mode !== "play") return;
  // hazards
  const x0 = Math.floor(p.x / TS), x1 = Math.floor((p.x + p.w) / TS), y0 = Math.floor(p.y / TS), y1 = Math.floor((p.y + p.h) / TS);
  for (let ty = y0; ty <= y1; ty++) for (let tx = x0; tx <= x1; tx++)
    if (tileAt(tx, ty) === "^" && overlap(p, { x: tx * TS + 4, y: ty * TS + 16, w: TS - 8, h: TS - 16 })) { die("가시에 찔렸다"); return; }
  if (underWater(p)) { p.air = (p.air || 0) + dt; if (p.air >= AIR_T) { die("물에 빠졌다"); return; } }
  else if (p.air > 0) { if (p.air > 1) bump("dives"); p.air = 0; }
  if (inFog(p)) {
    p.fog = (p.fog || 0) + dt; p.wasFog = true;
    if (p.fog >= FOG_T) { die("독안개를 들이마셨다"); return; }
  } else {
    if (p.wasFog) { p.wasFog = false; bump("fogs"); }
    if (p.fog > 0) p.fog = Math.max(0, p.fog - dt * FOG_BACK);
  }
  if (L.lamps.length) {
    const lit = p.cloak <= 0 && p.invul <= 0 && !inBush(p) && !inFog(p) && !underWater(p) && L.lamps.some((l) => inLamp(l, p.x + p.w / 2, p.y + p.h / 2, runTime) || inLamp(l, p.x + p.w / 2, p.y + 4, runTime));
    L.lampSee = lit ? L.lampSee + dt : Math.max(0, L.lampSee - dt * 0.7);
    if (L.lampSee >= (hard ? 0.18 : 0.25)) { sfx.alert(); die("탐조등에 들켰다"); return; }
  }
  for (const v of L.vents) {
    if (ventState(v.tx, runTime) !== 2) continue;
    const h = ventReach(v);
    if (h && overlap(p, { x: v.tx * TS + 5, y: (v.ty - h) * TS + 4, w: TS - 10, h: h * TS - 4 })) { die("불기둥에 휩싸였다"); return; }
  }
  for (const a of L.arrows) for (const b of arrowBoxes(a, runTime)) if (overlap(p, b)) { die("화살에 맞았다"); return; }
  for (const br of L.barrels) for (const b of barrelBoxes(br, runTime)) if (overlap(p, { x: b.x + 3, y: b.y + 4, w: b.w - 6, h: b.h - 4 })) { die("굴러온 술통에 치였다"); return; }
  for (const c of L.icicles) if (c.st === 2 && overlap(p, iceBox(c))) { die("고드름에 맞았다"); return; }
  for (const w of L.saws) { const b = sawBox(w, runTime); if (overlap(p, { x: b.x + 2, y: b.y + 2, w: b.w - 4, h: b.h - 4 })) { die("톱날에 베였다"); return; } }
  for (const c of L.crushers) {
    const b = crushBox(c, runTime);
    if (crushPos(c.tx, runTime) > 0 && overlap(p, { x: b.x + 2, y: b.y, w: b.w - 4, h: b.h - 2 })) { die("돌절구에 깔렸다"); return; }
  }
  if (p.y > L.H * TS + 60) { die("추락했다"); return; }

  // coins
  for (const c of L.coins) if (!c.taken && Math.hypot(p.x + p.w / 2 - c.x, p.y + p.h / 2 - c.y) < 22 + (skin().magnet || 0)) {
    c.taken = true; bump("coins"); sfx.plate(); burst(c.x, c.y, 10, "#ffd47a", 120);
    const left = L.coins.filter((q) => !q.taken).length;
    toast(left ? `금화 ${L.coins.length - left}/${L.coins.length}` : "금화를 모두 모았다 · 출구가 열렸다");
  }
  // stolen papers: taking them sets the fortress alight behind you (level.escape = the fire's speed)
  const pp = L.papers;
  if (pp && !pp.taken && Math.hypot(p.x + p.w / 2 - pp.x, p.y + p.h / 2 - pp.y) < 24) {
    pp.taken = true; sfx.key(); buzz(40); burst(pp.x, pp.y, 18, "#e8d8a8", 160);
    const v = (lvAt(cur).escape || 110) * [1, 1.15, 1.3][diff];
    L.chase = { x: p.x + p.w + 260, v, dir: -1 };
    toast("문서를 손에 넣었다 · 경보! 불길이 번진다", true);
  }
  // chasing fire (dir 1 sweeps in from the left, dir -1 from the right)
  if (L.chase) {
    const ch = L.chase;
    // never fall too far behind the player, so idling is never safe
    if (ch.dir === -1) {
      ch.x = Math.min(ch.x - ch.v * dt, p.x + p.w + 360);
      if (p.x + p.w - 4 > ch.x) { die("불길에 휩싸였다"); return; }
    } else {
      ch.x = Math.max(ch.x + ch.v * dt, p.x - 360);
      if (p.x + 4 < ch.x) { die("불길에 휩싸였다"); return; }
    }
  }
  // power-ups
  for (const pw of L.powers) if (!pw.taken && Math.hypot(p.x + p.w / 2 - pw.x, p.y + p.h / 2 - pw.y) < 24 + (skin().magnet || 0)) {
    pw.taken = true; sfx.key(); buzz(15);
    burst(pw.x, pw.y, 16, POWER[pw.kind].color, 160);
    if (pw.kind === "*") p.cloak = 8 * (skin().power || 1);
    if (pw.kind === "+") { p.boots = 12 * (skin().power || 1); p.airJump = true; }
    if (pw.kind === "$") p.shield = true;
    toast(POWER[pw.kind].name + " · " + (skin().power && pw.kind !== "$" ? POWER[pw.kind].desc.replace(/\d+초/, (m) => Math.round(parseInt(m) * skin().power) + "초") : POWER[pw.kind].desc));
  }
  // checkpoint flags
  for (const f of L.flags) if (!f.on && overlap(p, { x: f.tx * TS + 6, y: f.ty * TS - 16, w: 20, h: 48 })) {
    for (const o of L.flags) o.on = false;
    f.on = true; bump("flags"); L.checkpoint = { x: f.tx * TS + (TS - PW) / 2, y: f.ty * TS + TS - PH };
    sfx.key(); toast("체크포인트"); burst(f.tx * TS + 16, f.ty * TS + 4, 12, "#7fd1c4", 120);
  }
  // keys
  for (const k of L.keys) if (!k.taken && Math.hypot(p.x + p.w / 2 - k.x, p.y + p.h / 2 - k.y) < 22 + (skin().magnet || 0)) {
    k.taken = true; p.keys++; burst(k.x, k.y, 14, "#e8c15a", 150); sfx.key(); toast("열쇠를 얻었다");
  }
  // doors
  if (p.keys > 0) {
    const r = { x: p.x - 4, y: p.y - 18, w: p.w + 8, h: p.h + 20 };
    for (let ty = Math.floor(r.y / TS); ty <= Math.floor((r.y + r.h) / TS); ty++)
      for (let tx = Math.floor(r.x / TS); tx <= Math.floor((r.x + r.w) / TS); tx++)
        if (tileAt(tx, ty) === "D" && overlap(r, { x: tx * TS, y: ty * TS, w: TS, h: TS })) { openDoor(tx, ty); p.keys--; return; }
  }
  // exit
  L.msgCool -= dt;
  if (L.exit && overlap(p, L.exit)) {
    const coinsLeft = L.coins.filter((c) => !c.taken).length;
    if (L.captive && !L.captive.freed) {
      if (L.msgCool <= 0) { toast("갇힌 사람을 먼저 구해라", true); L.msgCool = 2; }
    } else if (L.papers && !L.papers.taken) {
      if (L.msgCool <= 0) { toast("먼저 문서를 찾아라", true); L.msgCool = 2; }
    } else if (L.guards.some((g) => g.alive && (!L.spare || g.target))) {
      if (L.msgCool <= 0) { toast("아직 경비가 남아 있다", true); L.msgCool = 2; }
    } else if (coinsLeft) {
      if (L.msgCool <= 0) { toast(`금화가 ${coinsLeft}개 남았다`, true); L.msgCool = 2; }
    } else win();
  }
}
function openDoor(tx, ty) {
  const stack = [[tx, ty]];
  while (stack.length) {
    const [x, y] = stack.pop();
    if (tileAt(x, y) !== "D") continue;
    L.grid[y][x] = " ";
    burst(x * TS + 16, y * TS + 16, 10, "#b88a3e", 140);
    stack.push([x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]);
  }
  sfx.door(); toast("문이 열렸다");
}

function updateBlink() {
  for (const ch of ["Z", "z"]) {
    const want = blinkTarget(ch, runTime);
    if (want === L.bz[ch]) continue;
    if (want) {
      const p = L.player, x0 = Math.floor(p.x / TS), x1 = Math.floor((p.x + p.w - 0.001) / TS), y0 = Math.floor(p.y / TS), y1 = Math.floor((p.y + p.h - 0.001) / TS);
      let inside = false;
      for (let ty = y0; ty <= y1; ty++) for (let tx = x0; tx <= x1; tx++) if (tileAt(tx, ty) === ch) inside = true;
      if (inside) continue;
    }
    L.bz[ch] = want;
    const h = L.hook;
    if (!want && h.state === "attached" && tileAt(h.tx, h.ty) === ch) { h.state = "retract"; h.x = h.ax; h.y = h.ay; }
  }
}
function updateSprings(dt) {
  if (!L.springT) return;
  for (const k in L.springT) { L.springT[k] -= dt; if (L.springT[k] <= 0) delete L.springT[k]; }
}
function updateCrumble(dt) {
  const h = L.hook;
  for (const k in L.crack) {
    L.crack[k] -= dt;
    if (L.crack[k] > 0) continue;
    delete L.crack[k];
    const [x, y] = k.split(",").map(Number);
    const floor = L.grid[y][x] === "N";
    L.grid[y][x] = floor ? "n" : "c"; L.regrow[k] = REGROW_T;
    burst(x * TS + 16, y * TS + 16, 14, floor ? "#7d8db0" : "#8b6a4c", 150);
    sfx.crack();
    if (h.state === "attached" && h.tx === x && h.ty === y) { h.state = "retract"; h.x = h.ax; h.y = h.ay; }
  }
  for (const k in L.regrow) {
    L.regrow[k] -= dt;
    if (L.regrow[k] > 0) continue;
    const [x, y] = k.split(",").map(Number);
    const r = { x: x * TS, y: y * TS, w: TS, h: TS };
    if (overlap(L.player, r) || L.crates.some((c) => overlap(c, r))) continue;
    delete L.regrow[k];
    L.grid[y][x] = L.grid[y][x] === "n" ? "N" : "C";
  }
}

// ---------- particles ----------
function burst(x, y, n, color, spd) {
  if (!L) return;
  for (let k = 0; k < n; k++) {
    const a = Math.random() * Math.PI * 2, s = spd * (0.3 + Math.random() * 0.7);
    L.particles.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s - spd * 0.3, life: 0.5 + Math.random() * 0.5, max: 1, color, size: 1.5 + Math.random() * 2.5 });
  }
}
function updateParticles(dt) {
  const ps = L.particles;
  for (let k = ps.length - 1; k >= 0; k--) {
    const q = ps[k];
    q.vy += 900 * dt; q.x += q.vx * dt; q.y += q.vy * dt; q.life -= dt;
    if (q.life <= 0) ps.splice(k, 1);
  }
}


// ---------- flow ----------
function startLevel(i, keepStats) {
  cur = i;
  L = buildLevel(i);
  if (skin().shield) L.player.shield = true;
  if (tower && !keepStats) towerFloorStart();
  // stage rules: spare (no guard may be harmed), hooks (a fixed number of hook throws), limit (seconds to reach the exit)
  const rule = lvAt(i);
  L.spare = !!rule.spare; L.hooksLeft = rule.hooks != null ? rule.hooks : null; L.limit = rule.limit || 0; L.limT = 0;
  if (!keepStats && L.captive) setTimeout(() => toast("갇힌 사람을 구해 함께 출구로 가라"), 900);
  if (!keepStats && L.papers) setTimeout(() => toast("깊은 곳의 문서를 훔쳐라 · 손에 넣는 순간 불길이 번진다"), 900);
  if (!keepStats && (L.spare || L.hooksLeft != null || L.limit)) {
    const tgs = L.spare && L.guards.some((g) => g.target);
    const rs = [tgs ? "표적만 처치 · 다른 자를 해치면 실패" : L.spare && "불살 · 경비를 해치면 실패", L.hooksLeft != null && `갈고리 ${L.hooksLeft}번`, L.limit && `제한 시간 ${L.limit}초`].filter(Boolean);
    setTimeout(() => toast("이 막의 규칙 · " + rs.join(" · ")), 900);
  }
  if (!keepStats) {
    runTime = 0; runDeaths = 0; showCard(); ghostRec = [];
    const g = ghosts[ghostId(i)];
    ghostPlay = g && !daily && !tower && i !== CUSTOM_I ? g.d.split(",").map((v) => parseInt(v, 36)) : null;
  }
  setMode("play");
  jumpQueued = false;
  setState({ overlay: null, hudShown: true });
  keepAwake(true);
  fadeGoal();
  update("hud", {
    act: (i === CUSTOM_I ? (custom.shared ? "친구의 막" : "나만의 막 · 시험 플레이") : i === BONUS_I ? "보너스 · 초고난도" : i > BONUS_I ? `보스전 ${i - BONUS_I} / ${BOSSES.length}` : ACTS[i] + " / " + LEVELS.length) + (hard ? ` · ${DIFF_NAME[diff]} 모드` : "") + (daily ? ` · 오늘의 도전(${DAILY_MODS[daily.mod].name})` : "") + (tower ? " · " + towerTag() : "") + (gameSpeed() < 1 ? ` · 연습 속도 ${Math.round(save.speed * 100)}%` : ""),
    hard, master, name: lvAt(i).name, goal: lvAt(i).goal,
  });
  syncHintText();
  snapCamera();
  hudKey = "";
  updateHUD();
  touchAim = null;
  requestAnimationFrame(() => { measurePads(); snapCameraOnly(); });
  if (!keepStats) showHint();
}
// Pause: the clock (and the speedrun clock) only runs in play/dead, so nothing ticks here.
function pauseGame() {
  if (mode !== "play") return;
  setMode("pause");
  for (const k in keys) keys[k] = false;
  resetTouch(); touchAim = null;
  update("pause", { act: actAt(cur) + " · " + lvAt(cur).name + (run ? ` · 스피드런 ${run.t.toFixed(1)}초` : "") });
  setState({ overlay: "pause" });
}
function resumeGame() {
  if (mode !== "pause") return;
  setMode("play");
  setState({ overlay: null });
}
// Keep the phone screen on while playing.
let wakeLock = null;
function keepAwake(on) {
  try {
    if (on && !wakeLock && navigator.wakeLock && document.visibilityState === "visible") {
      navigator.wakeLock.request("screen").then((l) => { wakeLock = l; l.addEventListener("release", () => { wakeLock = null; }); }).catch(() => {});
    } else if (!on && wakeLock) { wakeLock.release().catch(() => {}); wakeLock = null; }
  } catch (e) {}
}
// Dying after a checkpoint keeps the world (keys, doors, defeated guards) and only moves you back.
const POWER = {
  "*": { name: "그림자 망토", desc: "8초 투명 · 아무 쪽에서나 처치", color: "#b48cf0" },
  "+": { name: "바람 신발", desc: "12초 2단 점프", color: "#9fe0ff" },
  "$": { name: "수호 부적", desc: "1회 보호", color: "#ffd47a" },
};
function respawnAtCheckpoint() {
  const p = L.player, c = L.checkpoint;
  Object.assign(p, { x: c.x, y: c.y, vx: 0, vy: 0, fog: 0, wasFog: false, air: 0, coyote: 0, jbuf: 0, boost: false, portalLock: true, cloak: 0, boots: 0, shield: !!skin().shield, invul: 0, carry: 0 });
  for (const pw of L.powers) pw.taken = false;
  if (L.captive && L.captive.freed) { L.captive.trail = []; L.captive.x = c.x; L.captive.y = c.y + PH - L.captive.h; }
  if (L.chase) L.chase.x = L.chase.dir === -1 ? c.x + PW + 200 : c.x - 200;
  for (const k of p.scarf) { k.x = p.x + p.w / 2; k.y = p.y + 8; }
  Object.assign(L.hook, { state: "idle", crate: null });
  for (const g of L.guards) { g.seeT = 0; g.alert = 0; }
  jumpQueued = false; touchAim = null;
  setMode("play");
  snapCamera();
}
function restartLevel() { if (L) startLevel(cur, true); }
function nextLevel() {
  // practice speed is for one stage: the next stage always starts at full speed, with records
  if (save.speed < 1 && cur < BONUS_I) { save.speed = 1; writeSave(); setTimeout(() => toast("게임 속도를 100%로 되돌렸다 · 이제 기록과 별이 남는다"), 400); }
  if (finaleDue) { finaleDue = false; showStory("final", showCredits); }
  else if (cur >= BONUS_I) showMenu();
  else if (cur === EPILOGUE2_AFTER && !save.story.end2) { const i = cur + 1; showStory("end2", i < LEVELS.length ? () => beginLevel(i) : null); }
  else if (cur === EPILOGUE_AFTER && !save.story.end) { const i = cur + 1; showStory("end", i < LEVELS.length ? () => beginLevel(i) : null); }
  else if (cur + 1 < LEVELS.length) beginLevel(cur + 1);
  else showMenu();
}
// Normal play opens each chapter with its story the first time; speedruns and the daily challenge skip it.
function beginLevel(i) {
  if (i >= 0 && i < LEVELS.length && !run && !daily && (save.last !== i || Date.now() - save.lastAt > 60000)) { save.last = i; save.lastAt = Date.now(); writeSave(); cloudAutoSave(); }
  const c = chapterAt(i);
  if (c >= 0 && !save.story[c] && !run && !daily) showStory(c, () => startLevel(i, false));
  else startLevel(i, false);
}
// The epilogue closes the Black Moon story after stage 300; later chapters begin a new one.
const EPILOGUE_AFTER = Math.min(299, LEVELS.length - 1);
const EPILOGUE2_AFTER = Math.min(599, LEVELS.length - 1); // after Baekyahu falls
let storyThen = null, storyKey = null;
// set when the last stage is cleared at full speed: "next" then plays the finale and the end credits
let finaleDue = false;
function showStory(key, then) {
  const ch = key === "end" ? EPILOGUE : key === "end2" ? EPILOGUE2 : key === "final" ? FINALE : CHAPTERS[key];
  storyThen = then; storyKey = key;
  setMode("story");
  keepAwake(false);
  update("story", { label: key === "end" ? "에필로그" : key === "end2" ? "두 번째 에필로그" : key === "final" ? "마지막 이야기" : `제${key + 1}장`, title: ch.title, lines: ch.lines, n: (getState().story.n || 0) + 1 });
  setState({ overlay: "story", hudShown: false });
}
export function storyContinue() {
  if (mode !== "story") return;
  if (!save.story[storyKey]) { save.story[storyKey] = true; writeSave(); }
  const then = storyThen; storyThen = null;
  if (then) then(); else showMenu();
}
export function readStory(key) { ensureAudio(); if (key === "credits") showCredits(); else showStory(key, null); }
// End credits: the makers, the cast, and this player's own record of the journey, rolling up the screen.
function showCredits() {
  setMode("credits");
  keepAwake(false);
  update("credits", { sections: CREDITS, stats: playStats(), n: (getState().credits.n || 0) + 1 });
  setState({ overlay: "credits", hudShown: false });
}
export function creditsDone() {
  if (mode !== "credits") return;
  if (!save.story.credits) { save.story.credits = true; writeSave(); }
  showMenu();
}
// Speedrun: a range of stages played back to back on one in-game clock.
let run = null;
const SEGMENTS = [[0, LEVELS.length - 1]];
for (let a = 0; a < LEVELS.length; a += 10) SEGMENTS.push([a, Math.min(LEVELS.length, a + 10) - 1]);
const segKey = (a, b) => a + "-" + b;
function startRun(a, b) {
  run = { a, b, t: 0, deaths: 0, done: false };
  startLevel(a, false);
}
function startDaily() {
  run = null; daily = todaysDaily(); applyDifficulty();
  startLevel(daily.lvl, false);
  toast(`오늘의 도전 · ${DAILY_MODS[daily.mod].name} · ${DAILY_MODS[daily.mod].desc}`);
}
function showWin(w) {
  stopAutoNext();
  update("win", { auto: 0, ...w });
  setState({ overlay: "win", hudShown: false });
}
// "Auto next stage" setting: after a campaign clear, count down and go on unless the player touches anything.
let autoTimer = 0;
function startAutoNext() {
  let n = 3;
  update("win", { auto: n });
  autoTimer = setInterval(() => {
    if (mode !== "win") { stopAutoNext(); return; }
    n--;
    if (n > 0) update("win", { auto: n });
    else { stopAutoNext(); winNext(); }
  }, 1000);
}
function stopAutoNext() {
  if (!autoTimer) return;
  clearInterval(autoTimer); autoTimer = 0;
  update("win", { auto: 0 });
}
export const cancelAutoNext = stopAutoNext;
function dailyCleared() {
  const d = save.daily, t = runTime, first = save.dailyLast !== d.date;
  if (first) { save.streak = save.dailyLast === dayKey(-1) ? save.streak + 1 : 1; save.dailyLast = d.date; }
  const better = d.best === null || t < d.best;
  if (better) d.best = t;
  writeSave();
  showWin({
    act: `오늘의 도전 · ${ACTS[cur]} · ${DAILY_MODS[d.mod].name}`,
    title: first ? "오늘의 도전 완료" : better ? "오늘의 신기록" : "오늘의 도전 완료",
    stars: null, starNote: `연속 ${save.streak}일째 · 내일 새 도전이 열린다`,
    time: t.toFixed(1) + "초", deaths: runDeaths, best: d.best.toFixed(1) + "초",
    next: "메뉴로", retry: "다시 도전", menuBtn: false,
  });
}
export function winNext() { if (mode !== "win") return; if (cur === CUSTOM_I) { if (custom.shared) showMenu(); else openEditor(); return; } if (tower) { towerPick(0); return; } if (daily) { showMenu(); return; } if (run) { run = null; showMenu(); } else nextLevel(); }
export function winRetry() { if (mode !== "win") return; finaleDue = false; if (tower) { towerPick(1); return; } if (run) startRun(run.a, run.b); else startLevel(cur, false); }
function runStageCleared() {
  if (cur < run.b) {
    toast(`${ACTS[cur]} 통과 · ${run.t.toFixed(1)}초`);
    const from = cur;
    setTimeout(() => { if (run && mode === "win" && cur === from) startLevel(from + 1, false); }, 650);
    return;
  }
  run.done = true;
  const k = segKey(run.a, run.b), prev = srTable()[k];
  const better = !prev || run.t < prev.time;
  if (better) { srTable()[k] = { time: run.t, deaths: run.deaths }; writeSave(); }
  showWin({
    act: `${hard ? DIFF_NAME[diff] + " " : ""}스피드런 · ${ACTS[run.a]} – ${ACTS[run.b]}`,
    title: better && prev ? "신기록" : "스피드런 완료",
    stars: null, starNote: "",
    time: run.t.toFixed(1) + "초", deaths: run.deaths,
    best: (better ? run.t : prev.time).toFixed(1) + "초" + (better && prev ? " ★" : ""),
    next: "메뉴로", retry: "다시 도전", menuBtn: false,
  });
}
// Stars: 1 for clearing, 1 for a deathless run, 1 for beating the target time.
function parTime(i) {
  const d = lvAt(i), rows = d.map, t = rows.join("");
  const W = Math.max(...rows.map((r) => r.length)), H = rows.length;
  const count = (re) => (t.match(re) || []).length;
  return Math.round(8 + Math.max(W, H) * 0.32 + count(/[TYUV]/g) * 2.5 + count(/K/g) * 3 + count(/o/g) * 1.5 + count(/B/g) * 4 + count(/[S]/g) * 2);
}
const starsOf = (i, time, deaths) => 1 + (deaths === 0 ? 1 : 0) + (time <= parTime(i) ? 1 : 0);
function totalStars() {
  let n = 0;
  for (const tbl of [save.best, save.bestH, save.bestM]) for (const k in tbl) n += tbl[k].stars || 1;
  return n;
}
// Achievements: lifetime goals checked after each clear; each records when it was earned.
const bump = (k) => { save.stats[k] = (save.stats[k] || 0) + 1; };
const clears = (tbl) => Object.keys(tbl).length;
const ACHIEVEMENTS = [
  { id: "first", name: "첫 임무", desc: "아무 막이나 처음으로 깬다", goal: 1, val: () => clears(save.best) + clears(save.bestH) + clears(save.bestM) },
  { id: "c50", name: "숙련 자객", desc: "일반 모드에서 막 50개를 깬다", goal: 50, val: () => clears(save.best) },
  { id: "call", name: "성채 정복", desc: `일반 모드에서 막 ${LEVELS.length}개를 모두 깬다`, goal: LEVELS.length, val: () => clears(save.best) },
  { id: "h50", name: "붉은 밤", desc: "하드 모드에서 막 50개를 깬다", goal: 50, val: () => clears(save.bestH) },
  { id: "m10", name: "등불 하나", desc: "마스터 모드에서 막 10개를 깬다", goal: 10, val: () => clears(save.bestM) },
  { id: "s300", name: "별 수집가", desc: "별 300개를 모은다", goal: 300, val: () => totalStars() },
  { id: "k100", name: "그림자 사냥꾼", desc: "경비 100명을 처치한다", goal: 100, val: () => save.stats.kills || 0 },
  { id: "k500", name: "전설의 자객", desc: "경비 500명을 처치한다", goal: 500, val: () => save.stats.kills || 0 },
  { id: "o200", name: "금화 수집가", desc: "금화 200개를 줍는다", goal: 200, val: () => save.stats.coins || 0 },
  { id: "hk1000", name: "갈고리 장인", desc: "후크를 1000번 건다", goal: 1000, val: () => save.stats.hooks || 0 },
  { id: "clean10", name: "흠 없는 칼날", desc: "죽지 않고 막 10개를 연달아 깬다", goal: 10, val: () => save.stats.cleanBest || 0 },
  { id: "d7", name: "꾸준한 수행", desc: "오늘의 도전을 7일 연속으로 깬다", goal: 7, val: () => save.streak || 0 },
  { id: "sr", name: "질주 본능", desc: "스피드런 구간 하나를 끝까지 달린다", goal: 1, val: () => clears(save.sr) + clears(save.srH) + clears(save.srM) },
  { id: "dd100", name: "끈질긴 자객", desc: "100번 쓰러지고도 다시 일어선다", goal: 100, val: () => save.stats.deaths || 0 },
  { id: "abyss", name: "심연을 건넌 자", desc: "초고난도 보너스 스테이지를 깬다", goal: 1, val: () => Object.keys(save.bonus).length },
  { id: "c100", name: "백 번의 밤", desc: "일반 모드에서 막 100개를 깬다", goal: 100, val: () => clears(save.best) },
  { id: "c250", name: "반쯤 온 길", desc: "일반 모드에서 막 250개를 깬다", goal: 250, val: () => clears(save.best) },
  { id: "h150", name: "핏빛 달", desc: "하드 모드에서 막 150개를 깬다", goal: 150, val: () => clears(save.bestH) },
  { id: "m50", name: "등불 쉰 개", desc: "마스터 모드에서 막 50개를 깬다", goal: 50, val: () => clears(save.bestM) },
  { id: "s700", name: "별의 강", desc: "별 700개를 모은다", goal: 700, val: () => totalStars() },
  { id: "s1500", name: "은하수", desc: "별 1500개를 모은다", goal: 1500, val: () => totalStars() },
  { id: "p50", name: "완벽주의자", desc: "일반 모드에서 별 셋으로 막 50개를 깬다", goal: 50, val: () => Object.values(save.best).filter((r) => (r.stars || 1) >= 3).length },
  { id: "k1000", name: "밤의 공포", desc: "경비 1000명을 처치한다", goal: 1000, val: () => save.stats.kills || 0 },
  { id: "o500", name: "금고지기", desc: "금화 500개를 줍는다", goal: 500, val: () => save.stats.coins || 0 },
  { id: "hk5000", name: "줄 위의 삶", desc: "후크를 5000번 건다", goal: 5000, val: () => save.stats.hooks || 0 },
  { id: "clean25", name: "그림자 걸음", desc: "죽지 않고 막 25개를 연달아 깬다", goal: 25, val: () => save.stats.cleanBest || 0 },
  { id: "d30", name: "한 달의 수행", desc: "오늘의 도전을 30일 연속으로 깬다", goal: 30, val: () => save.streak || 0 },
  { id: "sr5", name: "바람보다 빠르게", desc: "스피드런 구간 5개를 끝까지 달린다", goal: 5, val: () => clears(save.sr) + clears(save.srH) + clears(save.srM) },
  { id: "dd500", name: "불사의 의지", desc: "500번 쓰러지고도 다시 일어선다", goal: 500, val: () => save.stats.deaths || 0 },
  { id: "bell50", name: "종지기", desc: "종을 50번 울린다", goal: 50, val: () => save.stats.bells || 0 },
  { id: "flag100", name: "깃발 순례", desc: "체크포인트 깃발 100개에 닿는다", goal: 100, val: () => save.stats.flags || 0 },
  { id: "lad100", name: "광부의 손", desc: "사다리를 100번 붙잡는다", goal: 100, val: () => save.stats.ladders || 0 },
  { id: "wall20", name: "벽 허무는 자", desc: "금 간 벽 20개를 무너뜨린다", goal: 20, val: () => save.stats.walls || 0 },
  { id: "trol30", name: "허공의 나그네", desc: "도르래를 30번 탄다", goal: 30, val: () => save.stats.trolleys || 0 },
  { id: "fog50", name: "숨 참는 자", desc: "독안개를 50번 무사히 빠져나온다", goal: 50, val: () => save.stats.fogs || 0 },
  { id: "spare", name: "칼을 거둔 자", desc: "불살 규칙이 붙은 막을 모두 깬다", goal: LEVELS.filter((l) => l.spare).length, val: () => LEVELS.reduce((n, l, i) => n + (l.spare && save.best[i] ? 1 : 0), 0) },
  { id: "bossall", name: "보스 사냥꾼", desc: "보스전을 모두 깬다", goal: BOSSES.length, val: () => BOSSES.filter((_, k) => [0, 1, 2].some((d) => save.boss[d + ":" + k])).length },
  { id: "boss", name: "백야의 끝", desc: "백야후를 쓰러뜨린다", goal: 1, val: () => (LEVELS.some((l, i) => save.best[i] && l.map.some((r) => r.includes("0"))) ? 1 : 0) },
  { id: "dive", name: "물의 그림자", desc: "물속에 30번 잠수한다", goal: 30, val: () => save.stats.dives || 0 },
  { id: "hunt", name: "사냥꾼의 사냥꾼", desc: "추적자를 10명 처치한다", goal: 10, val: () => save.stats.huntKills || 0 },
  { id: "rescue", name: "구원자", desc: "갇힌 사람을 구하는 막을 모두 깬다", goal: LEVELS.filter((l) => l.map.some((r) => r.includes("h"))).length, val: () => LEVELS.reduce((n, l, i) => n + (save.best[i] && l.map.some((r) => r.includes("h")) ? 1 : 0), 0) },
  { id: "mark", name: "그림자 집행자", desc: "표적이 있는 막을 모두 깬다", goal: LEVELS.filter((l) => l.map.some((r) => /[kq]/.test(r))).length, val: () => LEVELS.reduce((n, l, i) => n + (save.best[i] && l.map.some((r) => /[kq]/.test(r)) ? 1 : 0), 0) },
  { id: "thief", name: "불길 속의 도둑", desc: "문서를 훔쳐 달아나는 막을 모두 깬다", goal: LEVELS.filter((l) => l.escape).length, val: () => LEVELS.reduce((n, l, i) => n + (l.escape && save.best[i] ? 1 : 0), 0) },
  { id: "clock", name: "시간의 주인", desc: "제한 시간 규칙이 붙은 막을 모두 깬다", goal: LEVELS.filter((l) => l.limit).length, val: () => LEVELS.reduce((n, l, i) => n + (l.limit && save.best[i] ? 1 : 0), 0) },
  { id: "tw5", name: "탑의 문턱", desc: "시련의 탑 5층을 돌파한다", goal: 5, val: () => Math.max(0, ...Object.values(save.tower)) },
  { id: "tw15", name: "구름 위의 자객", desc: "시련의 탑 15층을 돌파한다", goal: 15, val: () => Math.max(0, ...Object.values(save.tower)) },
  { id: "tw30", name: "하늘에 닿은 줄", desc: "시련의 탑 30층을 돌파한다", goal: 30, val: () => Math.max(0, ...Object.values(save.tower)) },
  { id: "epi", name: "이야기의 끝", desc: "에필로그를 본다", goal: 1, val: () => (save.story && save.story.end ? 1 : 0) },
  { id: "fin", name: "천 번째 새벽", desc: "1000막을 깨고 엔딩 크레딧을 본다", goal: 1, val: () => (save.story && save.story.credits ? 1 : 0) },
];
function checkAchievements() {
  const fresh = ACHIEVEMENTS.filter((a) => !save.ach[a.id] && a.val() >= a.goal);
  if (!fresh.length) return;
  for (const a of fresh) save.ach[a.id] = Date.now();
  writeSave();
  sfx.key();
  toast(fresh.length > 3 ? `업적 ${fresh.length}개 달성` : `업적 달성 · ${fresh.map((a) => a.name).join(", ")}`);
}
function win() {
  setTimeout(() => cloudAutoSave(), 0); // records written below get pushed a few seconds later
  setMode("win");
  sfx.win();
  if (runDeaths === 0) { bump("clean"); save.stats.cleanBest = Math.max(save.stats.cleanBest || 0, save.stats.clean); }
  setTimeout(checkAchievements, 1400); // after the stage's own toasts
  if (daily) { dailyCleared(); return; }
  if (tower) { towerCleared(); return; }
  if (cur === CUSTOM_I) { customCleared(); return; }
  if (gameSpeed() < 1) { practiceCleared(); return; }
  if (cur === BONUS_I) { bonusCleared(); return; }
  if (cur > BONUS_I) { bossCleared(cur - BONUS_I - 1); return; }
  const prev = bestTable()[cur];
  const stars = starsOf(cur, runTime, runDeaths);
  const rec = { time: runTime, deaths: runDeaths, stars: Math.max(stars, (prev && prev.stars) || 0) };
  const better = !prev || runTime < prev.time;
  const beforeStars = totalStars(), beforeCleared = cleared();
  if (better) { bestTable()[cur] = rec; storeGhost(cur, ghostRec); } else if (prev) prev.stars = rec.stars;
  if (better && !run) postScore(`lv:${diff}:${cur}`, runTime, "초");
  save.unlocked = Math.max(save.unlocked, Math.min(LEVELS.length, cur + 2));
  writeSave();
  if (run) { runStageCleared(); return; }
  const last = cur + 1 >= LEVELS.length;
  const unlocked = SKINS.filter((sk) => sk.need > beforeStars && sk.need <= totalStars());
  if (unlocked.length) {
    // put the newest scarf on straight away so its colour shows at once
    save.skin = SKINS.indexOf(unlocked[unlocked.length - 1]); writeSave(); applyDifficulty();
    toast(`새 스카프 착용 · ${unlocked.map((u) => `${u.name}(${u.desc})`).join(", ")}`);
  }
  const newLooks = [...BODIES.filter((b) => b.need > beforeCleared && b.need <= cleared()).map((b) => "서리 · " + b.name), ...HOOKS.filter((h) => h.need > beforeCleared && h.need <= cleared()).map((h) => "후크 · " + h.name)];
  if (newLooks.length) setTimeout(() => toast(`새 스타일 · ${newLooks.join(", ")} (더보기 › 스타일링)`), unlocked.length ? 2600 : 0);
  showWin({
    act: ACTS[cur] + " · " + LEVELS[cur].name + (hard ? " · " + DIFF_NAME[diff] : ""),
    title: last ? "천 번째 막 완료" : "임무 완료",
    stars, starNote: `목표 ${parTime(cur)}초 · ${runDeaths ? "죽지 않고 깨면 별 하나 더" : "무사히 통과"}`,
    time: runTime.toFixed(1) + "초", deaths: runDeaths,
    best: (better ? runTime : prev.time).toFixed(1) + "초" + (better && prev ? " ★" : ""),
    next: last ? "엔딩 보기" : "다음 막", retry: "다시 하기", menuBtn: !last, // the last stage leads only to the ending
  });
  if (last) finaleDue = true;
  if (save.autoNext && !last) startAutoNext();
}
// The bonus keeps one record per difficulty and never touches campaign progress or stars.
function bonusCleared() {
  const prev = save.bonus[diff], better = !prev || runTime < prev.time;
  if (better) { save.bonus[diff] = { time: runTime, deaths: runDeaths }; storeGhost(BONUS_I, ghostRec); postScore(`bonus:${diff}`, runTime, "초"); }
  writeSave();
  showWin({
    act: "보너스 · " + BONUS.name + (hard ? " · " + DIFF_NAME[diff] : ""),
    title: prev ? (better ? "심연의 신기록" : "심연을 건넜다") : "심연을 건넌 자",
    stars: null, starNote: "초고난도 보너스 · 별 대신 이름이 남는다",
    time: runTime.toFixed(1) + "초", deaths: runDeaths,
    best: (better ? runTime : prev.time).toFixed(1) + "초" + (better && prev ? " ★" : ""),
    next: "메뉴로", retry: "다시 도전", menuBtn: false,
  });
}
// Each boss keeps one record per difficulty and never touches campaign progress or stars.
function bossCleared(k) {
  const key = diff + ":" + k, prev = save.boss[key], better = !prev || runTime < prev.time;
  if (better) { save.boss[key] = { time: runTime, deaths: runDeaths }; storeGhost(BOSS_I(k), ghostRec); postScore(`boss:${diff}:${k}`, runTime, "초"); }
  writeSave();
  showWin({
    act: "보스전 · " + BOSSES[k].name + (hard ? " · " + DIFF_NAME[diff] : ""),
    title: prev ? (better ? "보스전 신기록" : "다시 쓰러뜨렸다") : "보스 격파",
    stars: null, starNote: BOSSES[k].sub || "보스전 · 별 대신 기록이 남는다",
    time: runTime.toFixed(1) + "초", deaths: runDeaths,
    best: (better ? runTime : prev.time).toFixed(1) + "초" + (better && prev ? " ★" : ""),
    next: "메뉴로", retry: "다시 도전", menuBtn: false,
  });
}
// Tower of Trials: random stages one floor after another on a few lives. Deeper floors draw harder stages,
// often carry a curse (a daily-challenge twist), and every fifth floor is a boss. Between floors you pick one of two blessings.
const TOWER_LIVES = 3, TOWER_MAX_LIVES = 6;
const BLESSINGS = [
  { id: "life", name: "생명의 등불", desc: "목숨 +1" },
  { id: "ward", name: "수호 부적", desc: "다음 층을 부적을 지닌 채 시작" },
  { id: "calm", name: "고요한 밤", desc: "다음 층엔 저주가 없다" },
  { id: "cloak", name: "그림자 망토", desc: "다음 층 시작 10초 투명" },
  { id: "boots", name: "바람 신발", desc: "다음 층 시작 15초 2단 점프" },
  { id: "easy", name: "샛길", desc: "다음 층은 쉬운 막이 나온다" },
];
const towerBest = () => save.tower[diff] || 0;
const towerTag = () => `시련의 탑 ${tower.floor}층 · ♥${Math.max(0, tower.lives)}` + (tower.mod >= 0 ? ` · 저주(${DAILY_MODS[tower.mod].name})` : "");
const towerAct = () => (cur > BONUS_I ? `보스전 · ${lvAt(cur).name}` : ACTS[cur]) + " · " + towerTag();
const rnd = (n) => Math.floor(Math.random() * n);
function startTower() {
  run = null; daily = null;
  tower = { floor: 0, lives: TOWER_LIVES, deaths: 0, time: 0, mod: -1, buffs: {}, seen: new Set(), offer: null };
  towerNext();
}
function towerNext() {
  const t = tower, f = ++t.floor, b = t.buffs;
  t.mod = b.calm || f < 3 || Math.random() > Math.min(0.75, 0.3 + f * 0.03) ? -1 : rnd(DAILY_MODS.length);
  let i;
  if (f % 5 === 0) i = BOSS_I(rnd(BOSSES.length));
  else {
    const hi = b.easy ? Math.min(LEVELS.length, 60 + f * 8) : Math.min(LEVELS.length, 40 + f * 30), lo = Math.max(4 + f * 2, hi - (b.easy ? 60 : 160));
    for (let k = 0; k < 20; k++) { i = lo + rnd(hi - lo); if (!t.seen.has(i)) break; }
  }
  t.seen.add(i); t.start = b; t.buffs = {};
  applyDifficulty();
  startLevel(i, false);
  const m = t.mod >= 0 ? ` · 저주 ${DAILY_MODS[t.mod].name}: ${DAILY_MODS[t.mod].desc}` : "";
  toast(f % 5 === 0 ? `시련의 탑 ${f}층 · 보스가 기다린다${m}` : `시련의 탑 ${f}층${m}`);
}
// Blessings picked on the last floor take effect as the new floor begins.
function towerFloorStart() {
  const b = tower.start || {}, p = L.player;
  if (b.ward) p.shield = true;
  if (b.cloak) p.cloak = 10;
  if (b.boots) p.boots = 15;
}
function towerCleared() {
  const t = tower;
  t.time += runTime;
  const better = t.floor > towerBest();
  if (better) save.tower[diff] = t.floor;
  if (t.floor % 5 === 0 || better) online.submit(`tower:${diff}`, t.floor);
  bump("towerFloors"); writeSave();
  const pool = BLESSINGS.filter((x) => x.id !== "life" || t.lives < TOWER_MAX_LIVES);
  const a = pool.splice(rnd(pool.length), 1)[0], c = pool[rnd(pool.length)];
  t.offer = [a, c];
  showWin({
    act: `시련의 탑 · ${t.floor}층 돌파 · ♥${t.lives}` + (hard ? " · " + DIFF_NAME[diff] : ""),
    title: better && t.floor > 1 ? `${t.floor}층 · 새 최고 기록` : `${t.floor}층 돌파`,
    stars: null, starNote: `축복을 하나 고르고 ${t.floor + 1}층으로 오른다 · ${a.name}: ${a.desc} / ${c.name}: ${c.desc}`,
    time: runTime.toFixed(1) + "초", deaths: runDeaths, best: towerBest() + "층",
    next: a.name, retry: c.name, menuBtn: true,
  });
}
function towerPick(k) {
  const t = tower;
  if (t.over) { if (k === 0) showMenu(); else startTower(); return; }
  const b = t.offer[k];
  if (b.id === "life") t.lives = Math.min(TOWER_MAX_LIVES, t.lives + 1);
  else t.buffs[b.id] = true;
  toast(`축복 · ${b.name} · ${b.desc}`);
  towerNext();
}
function towerOver() {
  const t = tower, n = t.floor - 1;
  t.over = true; t.time += runTime;
  if (n > 0) postScore(`tower:${diff}`, n, "층");
  setMode("win");
  sfx.die();
  writeSave();
  showWin({
    act: "시련의 탑" + (hard ? " · " + DIFF_NAME[diff] : ""),
    title: `${t.floor}층에서 쓰러졌다` + (n > 0 && n >= towerBest() ? " · 최고 기록" : ""),
    stars: null, starNote: `오른 층 ${n} · 최고 ${towerBest()}층 · 다음엔 더 높이`,
    time: t.time.toFixed(1) + "초", deaths: t.deaths, best: towerBest() + "층",
    next: "메뉴로", retry: "다시 오르기", menuBtn: false,
  });
  setTimeout(checkAchievements, 1400);
}
export function playTower() { ensureAudio(); startTower(); }
// ---------- stage editor ----------
// The editor (components/Editor.jsx) keeps its draft in its own key; testing builds the draft like any stage.
const EDIT_KEY = "rope-assassin-edit-v1";
export function loadDraft() { try { return JSON.parse(localStorage.getItem(EDIT_KEY) || "null"); } catch (e) { return null; } }
export function saveDraft(d) { try { localStorage.setItem(EDIT_KEY, JSON.stringify(d)); } catch (e) {} }
export function openEditor() {
  setMode("editor");
  run = null;
  if (daily) { daily = null; applyDifficulty(); }
  if (tower) { tower = null; applyDifficulty(); }
  keepAwake(false);
  setState({ overlay: "editor", hudShown: false });
}
// Returns an error message, or "" once the test run has started.
export function testDraft(d) {
  const t = d.map.join("");
  if ((t.match(/P/g) || []).length !== 1) return "시작 지점(P)을 하나 놓아라";
  if (!t.includes("E")) return "출구(E)를 하나 이상 놓아라";
  if (/[Oo]/.test(t) && (t.match(/O/g) || []).length === 1) return "순간이동 문(O)은 둘 이상 있어야 이어진다";
  if ((t.match(/Q/g) || []).length === 1) return "순간이동 문(Q)은 둘 이상 있어야 이어진다";
  ensureAudio();
  custom = { name: d.name || "이름 없는 막", goal: "직접 그린 막 · 출구까지 가라", hint: "", needsPower: true, map: d.map.slice() };
  layerCache = null; // the map may have changed since the last test
  run = null;
  startLevel(CUSTOM_I, false);
  return "";
}
function customCleared() {
  if (custom.shared) {
    bump("customClears"); writeSave();
    showWin({
      act: "친구의 막 · " + custom.name, title: "친구의 막 완주",
      stars: null, starNote: "막 만들기에서 너만의 막을 그려 답장해라",
      time: runTime.toFixed(1) + "초", deaths: runDeaths, best: runTime.toFixed(1) + "초",
      next: "메뉴로", retry: "다시 하기", menuBtn: false,
    });
    return;
  }
  const d = loadDraft();
  if (d && d.map.join("\n") === custom.map.join("\n")) { d.cleared = true; d.best = d.best && d.best < runTime ? d.best : runTime; saveDraft(d); }
  bump("customClears"); writeSave();
  showWin({
    act: "나만의 막 · " + custom.name,
    title: "완주 확인",
    stars: null, starNote: "이 막은 깰 수 있다 · 코드를 복사해 친구에게 보내라",
    time: runTime.toFixed(1) + "초", deaths: runDeaths, best: (d && d.best ? d.best : runTime).toFixed(1) + "초",
    next: "편집기로", retry: "다시 하기", menuBtn: true,
  });
}
// Share codes: the map text, deflated when the browser can, as URL-safe base64 behind a version tag.
const b64 = (bytes) => btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const unb64 = (s) => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));
async function pipe(bytes, stream) { return new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(stream)).arrayBuffer()); }
export async function draftCode(d) {
  const text = new TextEncoder().encode(JSON.stringify({ n: d.name || "", m: d.map }));
  if (typeof CompressionStream === "function") return "ZK1." + b64(await pipe(text, new CompressionStream("deflate-raw")));
  return "ZK0." + b64(text);
}
export async function readCode(code) {
  const [tag, body] = String(code).trim().split(".");
  let bytes = unb64(body || "");
  if (tag === "ZK1") bytes = await pipe(bytes, new DecompressionStream("deflate-raw"));
  else if (tag !== "ZK0") throw new Error("tag");
  const o = JSON.parse(new TextDecoder().decode(bytes));
  if (!Array.isArray(o.m) || !o.m.length || o.m.length > 60 || o.m.some((r) => typeof r !== "string" || r.length > 200)) throw new Error("shape");
  return { name: String(o.n || "").slice(0, 24), map: o.m };
}
// A shared stage link (…#s=<code>) opens straight into that stage, without touching the player's own draft.
export async function playShared(code, author) {
  const d = await readCode(code);
  ensureAudio();
  custom = { name: d.name || "친구의 막", goal: author ? `${author}의 막 · 출구까지 가라` : "친구가 그린 막 · 출구까지 가라", hint: "", needsPower: true, map: d.map, shared: true };
  layerCache = null; run = null;
  if (daily) { daily = null; applyDifficulty(); }
  if (tower) { tower = null; applyDifficulty(); }
  startLevel(CUSTOM_I, false);
}
export const shareLink = (code) => location.origin + location.pathname + "#s=" + code;
// Practice speed slows the whole game for learning a hard stage. Clears still open the next stage but leave no records.
// Speedruns, the daily challenge and the tower always run at full speed.
const SPEEDS = [1, 0.75, 0.5];
const gameSpeed = () => (daily || run || tower ? 1 : save.speed || 1);
export function cycleSpeed() { save.speed = SPEEDS[(SPEEDS.indexOf(save.speed) + 1) % SPEEDS.length]; writeSave(); }
function practiceCleared() {
  if (cur < LEVELS.length) { save.unlocked = Math.max(save.unlocked, Math.min(LEVELS.length, cur + 2)); writeSave(); }
  showWin({
    act: actAt(cur) + " · " + lvAt(cur).name + ` · 연습 속도 ${Math.round(save.speed * 100)}%`,
    title: "연습 완료",
    stars: null, starNote: "연습 속도에서는 기록과 별이 남지 않는다 · 설정에서 속도를 100%로 돌리고 다시 도전해라",
    time: runTime.toFixed(1) + "초", deaths: runDeaths, best: "—",
    next: cur < LEVELS.length && cur + 1 < LEVELS.length ? "다음 막" : "메뉴로", retry: "다시 하기", menuBtn: true,
  });
}
// A new personal best goes to the online board (when signed in), then the rank shows as a toast.
function postScore(boardKey, value, unit) {
  if (!online.account()) return;
  online.submit(boardKey, value).then((ok) => ok && online.board(boardKey)).then((b) => {
    if (b && b.me) setTimeout(() => toast(`온라인 순위 ${b.me.rank}위 / ${b.total}명 · ${unit === "층" ? b.me.value + "층" : b.me.value.toFixed(1) + "초"}`), 2200);
  }).catch(() => {});
}
// While signed in, the save goes up to the cloud at most every two minutes, whenever the menu opens.
let lastCloud = 0;
// ---------- cloud sync ----------
// Two copies of a save (this device and the cloud) are merged rather than one replacing the other,
// so logging in never loses records from either side. Every rule keeps the better value, so merging
// the same saves again changes nothing.
const faster = (x, y) => (!x ? y : !y ? x : y.time < x.time ? y : x);
function mergeTimes(a, b) { const o = { ...a }; for (const k in b) o[k] = faster(a[k], b[k]); return o; }
function mergeBest(a, b) {
  const o = { ...a };
  for (const k in b) { const w = faster(a[k], b[k]); o[k] = { ...w, stars: Math.max((a[k] && a[k].stars) || 0, (b[k] && b[k].stars) || 0) }; }
  return o;
}
const mergeMax = (a, b) => { const o = { ...a }; for (const k in b) if (typeof b[k] === "number") o[k] = Math.max(o[k] || 0, b[k]); return o; };
function mergeSaves(a, cloud) {
  const b = normSave(JSON.parse(JSON.stringify(cloud)));
  // a cloud copy from before some stages were rebuilt: drop its records for those stages, as loadSave does
  if (b.mapRev < MAP_REV) for (const n of REBUILT) {
    for (const tbl of [b.best, b.bestH, b.bestM]) delete tbl[n - 1];
    for (const tbl of [b.sr, b.srH, b.srM]) for (const k in tbl) { const [x, y] = k.split("-").map(Number); if (x <= n - 1 && n - 1 <= y) delete tbl[k]; }
  }
  const newer = (b.dailyLast || "") > (a.dailyLast || "") ? b : a;
  return {
    ...a, // settings (buttons, sound, skin, difficulty) stay as this device has them
    unlocked: Math.min(LEVELS.length, Math.max(a.unlocked, b.unlocked)),
    best: mergeBest(a.best, b.best), bestH: mergeBest(a.bestH, b.bestH), bestM: mergeBest(a.bestM, b.bestM),
    sr: mergeTimes(a.sr, b.sr), srH: mergeTimes(a.srH, b.srH), srM: mergeTimes(a.srM, b.srM),
    bonus: mergeTimes(a.bonus, b.bonus), boss: mergeTimes(a.boss, b.boss),
    tower: mergeMax(a.tower, b.tower), stats: mergeMax(a.stats, b.stats),
    ach: { ...b.ach, ...a.ach }, story: { ...b.story, ...a.story },
    dailyLast: newer.dailyLast, streak: newer.streak,
    // the stage you were last on: whichever device played more recently
    ...(b.lastAt > a.lastAt && b.last < LEVELS.length ? { last: b.last, lastAt: b.lastAt } : {}),
    daily: a.daily && b.daily && a.daily.date === b.daily.date && b.daily.best !== null && (a.daily.best === null || b.daily.best < a.daily.best) ? { ...a.daily, best: b.daily.best } : a.daily,
    mapRev: MAP_REV,
  };
}
// Pulls the cloud copy, merges it into this device's save, and pushes the result back.
// Resolves to "" or an error message; quiet when nobody is logged in.
let syncing = null;
export function cloudSync() {
  if (!online.account()) return Promise.resolve("");
  if (syncing) return syncing;
  syncing = online.cloudGet().then((r) => {
    if (r && r.data && typeof r.data.unlocked === "number") {
      const before = save.unlocked, merged = mergeSaves(save, r.data);
      Object.assign(save, merged);
      writeSave();
      if (save.unlocked > before) toast(`클라우드 기록을 합쳤다 · ${save.unlocked - 1}막까지 깸`);
    }
    lastCloud = Date.now(); dirty = false;
    return online.cloudPut(exportSave()).then(() => "");
  }).catch((e) => (e && e.message) || "sync failed").finally(() => { syncing = null; });
  return syncing;
}
// After progress changes, push to the cloud a few seconds later (or right away when the app is hidden).
let dirty = false, pushTimer = 0;
function cloudAutoSave(now) {
  if (!online.account()) return;
  dirty = true;
  clearTimeout(pushTimer);
  pushTimer = setTimeout(cloudPush, now ? 0 : 5000);
}
function cloudPush() {
  if (!dirty || !online.account()) return;
  dirty = false; lastCloud = Date.now();
  online.cloudPut(exportSave()).catch(() => { dirty = true; });
}
export function playBoss(k) { ensureAudio(); run = null; startLevel(BOSS_I(k), false); }
export function showMenu() {
  finaleDue = false;
  setMode("menu");
  run = null;
  if (daily) { daily = null; applyDifficulty(); }
  if (tower) { tower = null; applyDifficulty(); }
  keepAwake(false);
  todaysDaily();
  checkAchievements();
  cloudAutoSave();
  setState({ overlay: "menu", hudShown: false });
  writeSave();
}

// ---------- menu data and actions (read by the React UI) ----------
export function menuInfo() {
  const next = Math.min(LEVELS.length, save.unlocked);
  const dd = save.daily || todaysDaily();
  const have = totalStars(), sk = SKINS[save.skin || 0] || SKINS[0];
  const nextSkin = SKINS.find((s2) => s2.need > have);
  return {
    next,
    last: save.last >= 0 && save.last < next - 1 ? { i: save.last, name: LEVELS[save.last].name } : null,
    cont: next > 1 ? `이어하기 · ${ACTS[next - 1]}` : "시작하기",
    daily: `오늘의 도전 · ${ACTS[dd.lvl]} · ${DAILY_MODS[dd.mod].name}` + (save.dailyLast === dd.date ? " ✓" : ""),
    diffName: DIFF_NAME[diff], hard, master,
    srTitle: hard ? DIFF_NAME[diff] + " 스피드런" : "스피드런",
    starTotal: `모은 별 ★ ${have}` + (nextSkin ? ` · 다음 스카프(${nextSkin.name})까지 ${nextSkin.need - have}개` : " · 모든 스카프를 얻었다"),
    skin: { label: sk.name + " · " + sk.desc, color: sk.color === "rainbow" ? "" : sk.color },
    style: {
      scarves: SKINS.map((s2, i) => ({ i, name: s2.name, desc: s2.desc, color: s2.color, locked: s2.need > have, cond: `별 ${s2.need}개`, on: i === (save.skin || 0) })),
      bodies: BODIES.map((b, i) => ({ i, name: b.name, color: b.body, accent: b.trim || b.hat || b.eye, locked: b.need > cleared(), cond: `${b.need}막 돌파`, on: b === body() })),
      hooks: HOOKS.map((h, i) => ({ i, name: h.name, color: h.color || "", locked: h.need > cleared(), cond: `${h.need}막 돌파`, on: h === hookSkin() })),
    },
    speed: Math.round(save.speed * 100), diff,
    settings: { big: !!save.big, left: !!save.left, fade: !!save.fade, vib: !!save.vib, ghost: !!save.ghost, autoNext: !!save.autoNext },
    levels: LEVELS.map((lv, i) => {
      const locked = i >= save.unlocked, best = bestTable()[i];
      return { i, name: lv.name, locked, best: best ? best.time : null, stars: best ? best.stars || 1 : 0 };
    }),
    achievements: ACHIEVEMENTS.map((a) => {
      const v = Math.min(a.val(), a.goal);
      return { id: a.id, name: a.name, desc: a.desc, done: !!save.ach[a.id], pct: Math.round((v / a.goal) * 100), prog: a.goal > 1 ? `${v}/${a.goal}` : "" };
    }),
    chapters: CHAPTERS.map((c, k) => {
      const a = c.from, b = Math.min(LEVELS.length, k + 1 < CHAPTERS.length ? CHAPTERS[k + 1].from : LEVELS.length);
      let clear = 0, stars = 0;
      for (let i = a; i < b; i++) { const r = bestTable()[i]; if (r) { clear++; stars += r.stars || 1; } }
      return { k, a, b, title: c.title, clear, stars, locked: a >= save.unlocked };
    }),
    stats: playStats(),
    bosses: BOSSES.map((b, k) => { const r = save.boss[diff + ":" + k]; return { k, name: b.name, sub: b.sub, best: r ? r.time.toFixed(1) + "초" : null, cleared: !!r }; }),
    tower: { label: "시련의 탑" + (towerBest() ? ` · 최고 ${towerBest()}층` : ""), best: towerBest() },
    bonus: { label: "보너스 · 초고난도" + (save.bonus[diff] ? ` · 최고 ${save.bonus[diff].time.toFixed(1)}초` : ""), cleared: !!save.bonus[diff] },
    story: (() => {
      const list = CHAPTERS.map((c, k) => ({ key: k, label: `제${k + 1}장 · ${c.title}`, open: save.unlocked > c.from }));
      const at = CHAPTERS.findIndex((c) => c.from > EPILOGUE_AFTER);
      list.splice(at < 0 ? list.length : at, 0, { key: "end", label: "에필로그 · " + EPILOGUE.title, open: !!save.story.end || !!save.best[EPILOGUE_AFTER] });
      if (LEVELS.length > EPILOGUE2_AFTER) list.push({ key: "end2", label: "두 번째 에필로그 · " + EPILOGUE2.title, open: !!save.story.end2 || !!save.best[EPILOGUE2_AFTER] });
      const lastI = LEVELS.length - 1, done = !!(save.best[lastI] || save.bestH[lastI] || save.bestM[lastI]);
      list.push({ key: "final", label: "마지막 이야기 · " + FINALE.title, open: !!save.story.final || done });
      list.push({ key: "credits", label: "엔딩 크레딧", open: !!save.story.credits || done });
      return list;
    })(),
    segments: SEGMENTS.map(([a, b], idx) => {
      const locked = b >= save.unlocked, best = srTable()[segKey(a, b)];
      return {
        a, b, all: idx === 0, locked,
        label: idx === 0 ? `전 구간 · ${a + 1}–${b + 1}막` : `${a + 1}–${b + 1}막`,
        sub: locked ? "잠김" : best ? "최고 " + best.time.toFixed(1) + "초" : "기록 없음",
      };
    }),
  };
}
function fmtPlayTime(sec) {
  const m = Math.floor(sec / 60), h = Math.floor(m / 60);
  return h ? `${h}시간 ${m % 60}분` : m ? `${m}분 ${Math.floor(sec % 60)}초` : `${Math.floor(sec)}초`;
}
function playStats() {
  const st = save.stats, n = (k) => (st[k] || 0).toLocaleString("ko-KR");
  const cleared = LEVELS.filter((_, i) => bestTable()[i]).length;
  return [
    ["플레이 시간", fmtPlayTime(st.time || 0)],
    ["깬 막 (" + DIFF_NAME[diff] + ")", `${cleared} / ${LEVELS.length}`],
    ["모은 별", String(totalStars())],
    ["줄을 건 횟수", n("hooks")],
    ["쓰러뜨린 경비", n("kills")],
    ["주운 금화", n("coins")],
    ["쓰러진 횟수", n("deaths")],
    ["무사고 연속 최고", n("cleanBest") + "막"],
    ["오늘의 도전 연속", (save.streak || 0) + "일"],
    ["시련의 탑 최고", towerBest() + "층"],
  ];
}
export function playLevel(i) { ensureAudio(); beginLevel(i); }
// Opens a stage by its number (1-based), if it is unlocked. Returns an error message, or "".
export function playNumber(n) {
  const i = Math.floor(Number(n)) - 1;
  if (!(i >= 0 && i < LEVELS.length)) return `1–${LEVELS.length}막 사이 번호를 넣어라`;
  if (i >= save.unlocked) return `제${i + 1}막은 아직 잠겨 있다 · 지금은 ${Math.min(LEVELS.length, save.unlocked)}막까지`;
  playLevel(i);
  return "";
}
export function playContinue() { ensureAudio(); beginLevel(Math.min(LEVELS.length, save.unlocked) - 1); }
export function playBonus() { ensureAudio(); run = null; startLevel(BONUS_I, false); }
export function playDaily() { ensureAudio(); startDaily(); }
export function playRun(a, b) { ensureAudio(); startRun(a, b); }
export function soundClick() { ensureAudio(); toggleMute(); }
export function setDifficulty(d) {
  if (d === diff) return;
  diff = d; hard = diff >= 1; master = diff === 2;
  save.diff = diff; save.hard = hard; writeSave();
  applyDifficulty();
}
export function cycleDifficulty() {
  diff = (diff + 1) % 3; hard = diff >= 1; master = diff === 2;
  save.diff = diff; save.hard = hard; writeSave();
  applyDifficulty();
}
export function nextSkin() {
  const have = totalStars();
  let k = save.skin || 0;
  do { k = (k + 1) % SKINS.length; } while (SKINS[k].need > have && k !== 0);
  save.skin = k; writeSave(); applyDifficulty();
}
export function setScarf(i) { if (SKINS[i] && SKINS[i].need <= totalStars()) { save.skin = i; writeSave(); applyDifficulty(); } }
export function setBody(i) { if (BODIES[i] && BODIES[i].need <= cleared()) { save.body = i; writeSave(); } }
export function setHook(i) { if (HOOKS[i] && HOOKS[i].need <= cleared()) { save.hookSkin = i; writeSave(); } }
// The styling preview: 서리 standing in the wind with the hook thrown up and to the right.
export function drawStylePreview(canvas, t) {
  const c2 = canvas.getContext("2d"), old = ctx, dpr = canvas.width / canvas.clientWidth || 1;
  ctx = c2;
  try {
    const W = canvas.clientWidth, H = canvas.clientHeight;
    c2.setTransform(dpr, 0, 0, dpr, 0, 0); c2.clearRect(0, 0, W, H);
    c2.save(); c2.translate(W / 2 - 50, H / 2 - 12); c2.scale(2.2, 2.2); c2.translate(-9, -14);
    const p = { x: 0, y: 0, w: PW, h: PH, vx: 0, ground: true, run: 0, face: 1, scarf: [] };
    for (let k = 0; k < 8; k++) p.scarf.push({ x: PW / 2 - k * 3.2, y: 8 + Math.sin(t * 5 - k * 0.8) * k * 0.5 + k * 0.4 });
    c2.strokeStyle = skinColor(t); c2.lineWidth = 3; c2.lineCap = "round";
    c2.beginPath(); c2.moveTo(p.scarf[0].x, p.scarf[0].y); for (const s of p.scarf) c2.lineTo(s.x, s.y); c2.stroke(); c2.lineCap = "butt";
    const hx = 46 + Math.sin(t * 2) * 2, hy = -6 + Math.cos(t * 2) * 2;
    c2.strokeStyle = ropeColor(t); c2.lineWidth = 1.2; c2.beginPath(); c2.moveTo(PW - 2, 13); c2.quadraticCurveTo(30, 12, hx, hy); c2.stroke();
    drawFigure(p, t);
    drawHookHead(hx, hy, Math.atan2(hy - 13, hx - PW + 2), t);
    c2.restore();
  } finally { ctx = old; }
}
// Small icons for the styling chips: an outfit (a standing 서리 with no scarf) or a hook head.
export function drawStyleIcon(canvas, kind, i) {
  const c2 = canvas.getContext("2d"), old = ctx, dpr = Math.min(2, window.devicePixelRatio || 1), S = canvas.clientWidth || 32;
  canvas.width = canvas.height = Math.round(S * dpr);
  ctx = c2;
  try {
    c2.setTransform(dpr, 0, 0, dpr, 0, 0); c2.clearRect(0, 0, S, S);
    if (kind === "hook") { c2.translate(S / 2, S / 2); c2.scale(S / 18, S / 18); drawHookHead(0, 0, -Math.PI / 4, 0.3, HOOKS[i]); }
    else { const k = S / 40; c2.translate(S / 2 - 9 * k, S / 2 - 15 * k); c2.scale(k, k); drawFigure({ x: 0, y: 2, w: PW, h: PH, vx: 0, ground: true, run: 0, face: 1 }, 0, BODIES[i]); }
  } finally { ctx = old; }
}
export function toggleSetting(key) { save[key] = !save[key]; writeSave(); if (key === "vib") buzz(20); }
export function restartClick() { restartLevel(); if (cv) cv.focus(); }
export function pauseClick() { pauseGame(); }
export function resumeClick() { resumeGame(); }
export function pauseRestartClick() { resumeGame(); restartLevel(); }
export function hudNameTap() { showHint(); fadeGoal(); measurePads(); }

function syncHintText() {
  if (!L) return;
  const lv = lvAt(cur);
  update("hud", { hint: touchMode && lv.touchHint ? lv.touchHint : lv.hint });
}
let goalTimer = 0;
function fadeGoal() {
  update("hud", { goalFaded: false, goalHidden: false }); clearTimeout(goalTimer);
  if (touchMode) goalTimer = setTimeout(() => {
    update("hud", { goalFaded: true });
    // once faded, take it out of the layout so the camera can use that space
    goalTimer = setTimeout(() => { update("hud", { goalHidden: true }); requestAnimationFrame(measurePads); }, 650);
  }, 4000);
}
let hintTimer = 0;
function showHint() {
  update("hud", { hintFaded: false });
  clearTimeout(hintTimer);
  if (touchMode) hintTimer = setTimeout(() => update("hud", { hintFaded: true }), 8000);
}

let toastTimer = 0;
function toast(msg, bad) {
  update("toast", { msg, bad: !!bad, show: true });
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => update("toast", { show: false }), 1300);
}
let cardTimer = 0;
function showCard() {
  update("card", { act: actAt(cur), name: lvAt(cur).name, show: true });
  clearTimeout(cardTimer);
  cardTimer = setTimeout(() => update("card", { show: false }), 1500);
}

// The HUD is pushed to React only when something visible changed (about ten times a second while the clock runs).
let hudKey = "";
function updateHUD() {
  if (!L) return;
  const chips = [];
  if (L.coins.length) { const got = L.coins.filter((c) => c.taken).length; chips.push([`금화 ${got}/${L.coins.length}`, got === L.coins.length]); }
  if (L.chase) chips.push(["불길 추격", false]);
  if (L.needKey) {
    const total = L.keys.length, got = L.keys.filter((k) => k.taken).length;
    const doorsLeft = L.grid.some((r) => r.includes("D"));
    chips.push([`열쇠 ${got}/${total}`, !doorsLeft]);
  }
  if (L.plates.length) chips.push([`발판 ${L.plates.filter((q) => q.pressed).length}/${L.plates.length}`, L.plateOpen]);
  const tg = L.spare ? L.guards.filter((g) => g.target) : [];
  if (tg.length) { const dead = tg.filter((g) => !g.alive).length; chips.push([`표적 ${dead}/${tg.length} · 다른 자는 해치지 마라`, dead === tg.length]); }
  else if (L.spare) chips.push(["불살 · 아무도 해치지 마라", false]);
  if (L.captive) chips.push([L.captive.freed ? "동행 중 · 들키지 않게" : "갇힌 사람을 구해라", L.captive.freed]);
  if (L.papers) chips.push([L.papers.taken ? "문서 확보 · 출구로 달려라" : "문서를 찾아라", L.papers.taken]);
  else if (L.guards.length) { const dead = L.guards.filter((g) => !g.alive).length; chips.push([`경비 처치 ${dead}/${L.guards.length}`, dead === L.guards.length]); }
  if (L.hooksLeft != null) chips.push([`갈고리 ${L.hooksLeft}번 남음`, L.hooksLeft > 0]);
  if (L.limit) { const left = Math.max(0, L.limit - L.limT); chips.push([`남은 시간 ${Math.ceil(left)}초`, left > 5]); }
  const q = L.player;
  if (q.cloak > 0) chips.push([`망토 ${Math.ceil(q.cloak)}`, true]);
  if (q.boots > 0) chips.push([`신발 ${Math.ceil(q.boots)}`, true]);
  if (q.shield) chips.push(["부적", true]);
  const time = runTime.toFixed(1), rt = run ? run.t.toFixed(1) : null;
  const key = time + "|" + rt + "|" + runDeaths + "|" + chips.map((c) => c.join(":")).join(",");
  if (key !== hudKey) { hudKey = key; update("hud", { time, run: rt, deaths: runDeaths, chips }); }
}

// ---------- camera ----------
// On touch screens the HUD covers the top and the controls cover the bottom, so the camera
// frames the world inside the strip between them and keeps more room above the player.
let padTop = 0, padBot = 0;
function measurePads() {
  padTop = padBot = 0;
  if (!touchMode || !(mode === "play" || mode === "dead" || mode === "pause")) return;
  const hl = document.querySelector(".hud-l"), hr = document.querySelector(".hud-r"), tb = document.querySelector(".tbtns"), sk = document.getElementById("stick");
  if (!tb || !sk) return;
  const top = Math.max(hl ? hl.getBoundingClientRect().bottom : 0, hr ? hr.getBoundingClientRect().bottom : 0);
  const portrait = window.innerHeight > window.innerWidth;
  const tr = tb.getBoundingClientRect(), sr = sk.getBoundingClientRect();
  if (!tr.height && !sr.height) return; // controls not laid out yet
  const bottomUI = portrait ? Math.min(tr.height ? tr.top : Infinity, sr.height ? sr.top : Infinity) : window.innerHeight;
  padTop = Math.max(0, top + 6) / scale;
  padBot = Math.max(0, window.innerHeight - bottomUI + 6) / scale;
}
function camTarget() {
  const p = L.player, ww = L.W * TS, wh = L.H * TS;
  const usable = Math.max(TS * 4, viewH - padTop - padBot);
  let tx = p.x + p.w / 2 - viewW / 2 + p.vx * 0.2;
  let ty = padTop || padBot ? p.y + p.h / 2 - padTop - usable * 0.58 : p.y + p.h / 2 - viewH / 2 + 30;
  tx = ww <= viewW ? (ww - viewW) / 2 : clamp(tx, 0, ww - viewW);
  ty = wh <= usable ? (wh - usable) / 2 - padTop : clamp(ty, -padTop, wh - viewH + padBot);
  return { x: tx, y: ty };
}
function snapCamera() { measurePads(); snapCameraOnly(); }
function snapCameraOnly() { const t = camTarget(); cam.x = t.x; cam.y = t.y; }
function updateCamera(dt) { const t = camTarget(); const k = Math.min(1, dt * 6); cam.x += (t.x - cam.x) * k; cam.y += (t.y - cam.y) * k; }

// ---------- rendering ----------
function makeSky(i, W) {
  const stars = [], roofs = [];
  for (let k = 0; k < 90; k++) stars.push({ x: hash(k, i + 1), y: hash(i + 7, k) * 0.6, r: hash(k, k + i) * 1.3 + 0.3, tw: hash(k + 3, i) * 6 });
  let x = -100;
  while (x < W * TS * 0.4 + 2000) {
    const w = 80 + hash(x | 0, i) * 160, h = 60 + hash(i, x | 0) * 140;
    roofs.push({ x, w, h, tiers: 1 + Math.floor(hash(x | 0, 99) * 3) });
    x += w + 20 + hash(i * 3, x | 0) * 60;
  }
  return { stars, roofs };
}

let layerCache = null;
function prerender(st, R) {
  const c = document.createElement("canvas");
  c.width = st.W * TS * R; c.height = st.H * TS * R;
  const g = c.getContext("2d");
  g.scale(R, R);
  const at = (x, y) => (x < 0 || x >= st.W || y < 0 || y >= st.H ? "X" : st.grid[y][x]);
  const solidStatic = (ch) => ch === "#" || ch === "X";
  for (let y = 0; y < st.H; y++) for (let x = 0; x < st.W; x++) {
    const ch = st.grid[y][x], px = x * TS, py = y * TS;
    const top = !solidStatic(at(x, y - 1));
    if (ch === "#") {
      g.fillStyle = "#3a2a24"; g.fillRect(px, py, TS, TS);
      g.fillStyle = "#2a1d19";
      for (let k = 0; k < 4; k++) g.fillRect(px, py + k * 8 + 7, TS, 1);
      for (let k = 0; k < 4; k++) { const off = ((x + k) % 2) * 16 + Math.floor(hash(x, y + k) * 6); g.fillRect(px + off, py + k * 8, 1, 7); }
      g.fillStyle = "rgba(220,165,74,0.08)";
      for (let k = 0; k < 3; k++) g.fillRect(px + hash(x * 7, y + k) * 28, py + hash(x, y * 5 + k) * 28, 3, 1);
      if (top) { g.fillStyle = "#8b6a4c"; g.fillRect(px, py, TS, 3); g.fillStyle = "#5b4232"; g.fillRect(px, py + 3, TS, 1); }
      if (!solidStatic(at(x - 1, y))) { g.fillStyle = "rgba(139,106,76,0.35)"; g.fillRect(px, py, 2, TS); }
    } else if (ch === "X") {
      g.fillStyle = "#212839"; g.fillRect(px, py, TS, TS);
      g.strokeStyle = "#323c55"; g.lineWidth = 1; g.strokeRect(px + 1.5, py + 1.5, TS - 3, TS - 3);
      g.fillStyle = "#4d5a78";
      for (const [rx, ry] of [[5, 5], [TS - 6, 5], [5, TS - 6], [TS - 6, TS - 6]]) g.fillRect(px + rx, py + ry, 2, 2);
      if (top) { g.fillStyle = "#7d8db0"; g.fillRect(px, py, TS, 2); }
    } else if (ch === "n") {
      g.fillStyle = "#3a2a1c"; g.fillRect(px, py, TS, TS);
      g.strokeStyle = "#5a4028"; g.lineWidth = 1; g.strokeRect(px + 1.5, py + 1.5, TS - 3, TS - 3);
      g.fillStyle = "#120c08"; g.beginPath(); g.moveTo(px, py + TS); g.lineTo(px, py + 6); g.quadraticCurveTo(px + 14, py + 6, px + 14, py + TS); g.closePath(); g.fill();
      g.fillStyle = "#7a4a26"; g.beginPath(); g.arc(px + 22, py + 12, 5, 0, Math.PI * 2); g.fill();
    } else if (ch === "R" || ch === "r") {
      g.fillStyle = "#212839"; g.fillRect(px, py, TS, TS);
      g.strokeStyle = "#323c55"; g.lineWidth = 1; g.strokeRect(px + 1.5, py + 1.5, TS - 3, TS - 3);
      g.fillStyle = "#0c0e16"; g.fillRect(ch === "R" ? px + TS - 7 : px, py + 12, 7, 8);
      g.fillStyle = "#8a7a5a"; g.beginPath();
      if (ch === "R") { g.moveTo(px + 8, py + 10); g.lineTo(px + 16, py + 16); g.lineTo(px + 8, py + 22); }
      else { g.moveTo(px + 24, py + 10); g.lineTo(px + 16, py + 16); g.lineTo(px + 24, py + 22); }
      g.closePath(); g.fill();
    } else if (ch === "M") {
      g.fillStyle = "#2a2f3e"; g.fillRect(px, py, TS, TS);
      g.fillStyle = "#4d5a78"; g.fillRect(px + 4, py + TS - 8, TS - 8, 8);
      g.fillStyle = "#171a26"; g.beginPath(); g.arc(px + 16, py + TS - 4, 4, 0, Math.PI * 2); g.fill();
    } else if (ch === "A") {
      g.fillStyle = "#2a2226"; g.fillRect(px, py, TS, TS);
      g.strokeStyle = "#45373a"; g.lineWidth = 1; g.strokeRect(px + 1.5, py + 1.5, TS - 3, TS - 3);
      g.fillStyle = "#120c0e";
      for (let k = 0; k < 4; k++) g.fillRect(px + 5 + k * 6, py + 2, 3, 9);
      g.fillStyle = "#6b4b3e"; g.fillRect(px, py, TS, 2);
    } else if (ch === "-") {
      g.fillStyle = "#5c6274"; g.fillRect(px, py, TS, 3); g.fillStyle = "#2a2f3c"; g.fillRect(px, py + 3, TS, 1);
      if (x % 3 === 0) { g.fillStyle = "#4a4f5e"; g.fillRect(px + 14, py - 4, 4, 4); }
    } else if (ch === "l") {
      g.fillStyle = "#6b4e38"; g.fillRect(px + 6, py, 3, TS); g.fillRect(px + TS - 9, py, 3, TS);
      g.fillStyle = "#8b6a4c"; for (let k = 0; k < 4; k++) g.fillRect(px + 6, py + 4 + k * 8, TS - 12, 3);
    } else if (ch === ";") {
      g.fillStyle = "#4a3628"; g.fillRect(px, py, TS, TS);
      g.fillStyle = "#6b4e38"; g.fillRect(px, py, TS, 8);
      g.fillStyle = "#2a1d16"; g.fillRect(px + 10, py, 1, 8); g.fillRect(px + 22, py, 1, 8); g.fillRect(px, py + 8, TS, 1);
      g.strokeStyle = "rgba(201,164,90,0.5)"; g.lineWidth = 1; g.beginPath(); g.moveTo(px + 3, py + 4); g.lineTo(px + 8, py + 3); g.moveTo(px + 14, py + 5); g.lineTo(px + 19, py + 4); g.stroke();
      g.fillStyle = "#3a2c22"; for (let k = 0; k < 3; k++) g.fillRect(px + 4 + k * 10, py + 14 + (k % 2) * 6, 6, 2);
    } else if (ch === "~") {
      g.fillStyle = "#3a4458"; g.fillRect(px, py, TS, TS);
      g.fillStyle = "#e8f0f8"; g.fillRect(px, py, TS, 9);
      g.beginPath(); for (let k = 0; k <= 4; k++) g.arc(px + k * 8, py + 9, 4 + hash(x, k) * 2, 0, Math.PI); g.fill();
      g.fillStyle = "#c4d4e4"; g.fillRect(px, py + 7, TS, 2);
      g.fillStyle = "rgba(232,240,248,0.25)"; for (let k = 0; k < 3; k++) g.fillRect(px + hash(x * 3, y + k) * 28, py + 14 + k * 6, 3, 2);
    } else if (ch === "I") {
      g.fillStyle = "#2b3f55"; g.fillRect(px, py, TS, TS);
      g.fillStyle = "rgba(190,230,255,0.18)";
      g.beginPath(); g.moveTo(px + 4, py + TS - 4); g.lineTo(px + 14, py + 8); g.lineTo(px + 18, py + 8); g.lineTo(px + 8, py + TS - 4); g.fill();
      if (top) { g.fillStyle = "#cfefff"; g.fillRect(px, py, TS, 3); g.fillStyle = "#86b8d6"; g.fillRect(px, py + 3, TS, 1); }
    } else if (ch === "^") {
      g.fillStyle = "#171a26"; g.fillRect(px, py + TS - 5, TS, 5);
      for (let k = 0; k < 4; k++) {
        const bx = px + k * 8;
        g.fillStyle = "#aeb5c4"; g.beginPath(); g.moveTo(bx, py + TS - 4); g.lineTo(bx + 4, py + 14); g.lineTo(bx + 8, py + TS - 4); g.fill();
        g.fillStyle = "#6c7386"; g.beginPath(); g.moveTo(bx + 4, py + 14); g.lineTo(bx + 8, py + TS - 4); g.lineTo(bx + 4, py + TS - 4); g.fill();
      }
    }
  }
  return c;
}

// Full-screen gradients are expensive to rasterise every frame on phones, so they are painted once per
// screen size into an offscreen canvas and blitted.
const bgCache = {};
function cachedLayer(key, paint) {
  const w = cv.width, h = cv.height, id = key + ":" + w + "x" + h;
  let c = bgCache[id];
  if (!c) {
    for (const k in bgCache) if (k.startsWith(key + ":")) delete bgCache[k];
    c = bgCache[id] = document.createElement("canvas");
    c.width = w; c.height = h;
    paint(c.getContext("2d"), w, h);
  }
  return c;
}
function drawSky(t) {
  const w = cv.width / dpr, h = cv.height / dpr;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.drawImage(cachedLayer("sky", (g, W, H) => {
    const gr = g.createLinearGradient(0, 0, 0, H);
    gr.addColorStop(0, "#080a17"); gr.addColorStop(0.6, "#141733"); gr.addColorStop(1, "#2a1f3d");
    g.fillStyle = gr; g.fillRect(0, 0, W, H);
  }), 0, 0, w, h);
  const sky = L ? L.sky : menuSky;
  for (const s of sky.stars) {
    ctx.globalAlpha = 0.35 + 0.35 * Math.sin(t * 1.3 + s.tw);
    ctx.fillStyle = "#ece4cf";
    ctx.fillRect(s.x * w, s.y * h, s.r, s.r);
  }
  ctx.globalAlpha = 1;
  const mx = w * 0.78 - (L ? cam.x * 0.03 * scale : 0), my = h * 0.2;
  const mg = ctx.createRadialGradient(mx, my, 10, mx, my, 160);
  mg.addColorStop(0, "rgba(236,228,207,0.25)"); mg.addColorStop(1, "rgba(236,228,207,0)");
  ctx.fillStyle = mg; ctx.fillRect(mx - 160, my - 160, 320, 320);
  ctx.fillStyle = "#ece4cf"; ctx.beginPath(); ctx.arc(mx, my, 34, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = "rgba(20,23,51,0.12)"; ctx.beginPath(); ctx.arc(mx - 10, my - 6, 9, 0, Math.PI * 2); ctx.fill(); ctx.beginPath(); ctx.arc(mx + 12, my + 10, 6, 0, Math.PI * 2); ctx.fill();
  // distant castle roofs
  const par = 0.25, base = h;
  ctx.fillStyle = "#11132a";
  const ox = L ? -cam.x * par * scale : -t * 8;
  for (const r of sky.roofs) {
    const x = r.x * scale * 0.7 + ox, rw = r.w * scale * 0.7, rh = r.h * scale * 0.7;
    if (x > w || x + rw < -40) continue;
    ctx.fillRect(x, base - rh, rw, rh);
    let ty = base - rh, tw = rw;
    for (let k = 0; k < r.tiers; k++) {
      const ext = 14 * scale * 0.7;
      ctx.beginPath();
      ctx.moveTo(x + (rw - tw) / 2 - ext, ty);
      ctx.quadraticCurveTo(x + rw / 2, ty - 26 * scale * 0.7, x + (rw + tw) / 2 + ext, ty);
      ctx.lineTo(x + (rw + tw) / 2 - 6, ty + 4);
      ctx.lineTo(x + (rw - tw) / 2 + 6, ty + 4);
      ctx.fill();
      tw *= 0.62; ty -= 26 * scale * 0.7;
      if (k < r.tiers - 1) ctx.fillRect(x + (rw - tw) / 2, ty, tw, 26 * scale * 0.7);
    }
  }
}

function worldTransform() { ctx.setTransform(dpr * scale, 0, 0, dpr * scale, -cam.x * scale * dpr, -cam.y * scale * dpr); }

function drawLamps(t) {
  for (const l of L.lamps) {
    if (l.x < cam.x - LAMP_LEN || l.x > cam.x + viewW + LAMP_LEN) continue;
    const a = lampAngle(l, runTime);
    const hot = L.lampSee > 0;
    const off = l.off && runTime < l.off, sputter = off && l.off - runTime < 1 && Math.floor(t * 14) % 2;
    if (!off || sputter) {
    if (sputter) ctx.globalAlpha = 0.35;
    // the beam stops at the first wall or roof along each edge
    const edge = (ang) => { const dx = Math.sin(ang), dy = Math.cos(ang), r = rayLen(l.x + dx * 10, l.y + dy * 10, dx, dy, LAMP_LEN); return [l.x + dx * (r + 10), l.y + dy * (r + 10)]; };
    const [ax, ay] = edge(a - LAMP_HALF), [mx, my] = edge(a), [bx, by] = edge(a + LAMP_HALF);
    const gr = ctx.createRadialGradient(l.x, l.y, 4, l.x, l.y, LAMP_LEN);
    gr.addColorStop(0, hot ? "rgba(255,170,140,0.55)" : "rgba(255,244,200,0.42)"); gr.addColorStop(1, "rgba(255,244,200,0)");
    ctx.fillStyle = gr;
    ctx.beginPath(); ctx.moveTo(l.x, l.y); ctx.lineTo(ax, ay); ctx.lineTo(mx, my); ctx.lineTo(bx, by); ctx.closePath(); ctx.fill();
    ctx.globalAlpha = 1;
    }
    // the lamp itself: a hood on a short chain
    ctx.strokeStyle = "#4d5a78"; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(l.x, l.y - 12); ctx.lineTo(l.x, l.y - 4); ctx.stroke();
    ctx.save(); ctx.translate(l.x, l.y); ctx.rotate(-a);
    ctx.fillStyle = "#2c3346"; ctx.beginPath(); ctx.moveTo(-8, -4); ctx.lineTo(8, -4); ctx.lineTo(5, 5); ctx.lineTo(-5, 5); ctx.closePath(); ctx.fill();
    ctx.fillStyle = off && !sputter ? "#3a3f4e" : hot ? "#ff9a7a" : "#fff1b8"; ctx.fillRect(-4, 4, 8, 2);
    if (off && !sputter) { ctx.fillStyle = "rgba(154,163,184,0.5)"; ctx.beginPath(); ctx.arc(Math.sin(t * 2) * 2, -10 - ((t * 8) % 8), 2.5, 0, Math.PI * 2); ctx.fill(); }
    ctx.restore();
  }
}
function drawIcicles(t) {
  for (const c of L.icicles) {
    if (c.st === 3) continue;
    const b = iceBox(c);
    if (b.x + b.w < cam.x - TS || b.x > cam.x + viewW + TS) continue;
    const sh = c.st === 1 ? Math.sin(t * 70) * 1.5 : 0;
    ctx.fillStyle = "#cfefff"; ctx.beginPath(); ctx.moveTo(b.x + sh, b.y); ctx.lineTo(b.x + b.w + sh, b.y); ctx.lineTo(b.x + b.w / 2 + sh, b.y + b.h); ctx.closePath(); ctx.fill();
    ctx.fillStyle = "#86b8d6"; ctx.beginPath(); ctx.moveTo(b.x + b.w / 2 + sh, b.y); ctx.lineTo(b.x + b.w + sh, b.y); ctx.lineTo(b.x + b.w / 2 + sh, b.y + b.h); ctx.closePath(); ctx.fill();
  }
}
function drawMovers() {
  for (const m of L.movers) {
    moverTrack(m);
    const r = moverBox(m, runTime);
    if (r.x + r.w < cam.x - TS || r.x > cam.x + viewW + TS) continue;
    ctx.strokeStyle = "rgba(201,180,138,0.25)"; ctx.lineWidth = 1; ctx.setLineDash([3, 5]); ctx.beginPath();
    if (m.vert) { ctx.moveTo(m.tx * TS + 32, m.a * TS); ctx.lineTo(m.tx * TS + 32, m.b * TS + MOVER_H); }
    else { ctx.moveTo(m.a * TS, m.ty * TS + 6); ctx.lineTo((m.b + 2) * TS, m.ty * TS + 6); }
    ctx.stroke(); ctx.setLineDash([]);
    if (m.vert) { ctx.strokeStyle = "#5b4232"; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(r.x + 6, r.y); ctx.lineTo(r.x + 6, m.a * TS - 2); ctx.moveTo(r.x + r.w - 6, r.y); ctx.lineTo(r.x + r.w - 6, m.a * TS - 2); ctx.stroke(); }
    ctx.fillStyle = "#5a4636"; ctx.fillRect(r.x, r.y, r.w, r.h);
    ctx.fillStyle = "#8b6a4c"; ctx.fillRect(r.x, r.y, r.w, 3);
    ctx.fillStyle = "#3a2c22"; for (let k = 1; k < 4; k++) ctx.fillRect(r.x + k * 16, r.y + 3, 1, r.h - 3);
    ctx.fillStyle = "#c9a45a"; ctx.fillRect(r.x + 3, r.y + 5, 3, 3); ctx.fillRect(r.x + r.w - 6, r.y + 5, 3, 3);
  }
}
function drawSaws(t) {
  for (const w of L.saws) {
    sawTrack(w);
    const c = sawAt(w, runTime);
    if (Math.abs(c.x - (cam.x + viewW / 2)) > viewW + (w.b - w.a) * TS) continue;
    ctx.strokeStyle = "rgba(125,141,176,0.35)"; ctx.lineWidth = 2; ctx.beginPath();
    if (w.vert) { ctx.moveTo(w.tx * TS + 16, w.a * TS + 16); ctx.lineTo(w.tx * TS + 16, w.b * TS + 16); }
    else { ctx.moveTo(w.a * TS + 16, w.ty * TS + 16); ctx.lineTo(w.b * TS + 16, w.ty * TS + 16); }
    ctx.stroke();
    ctx.save(); ctx.translate(c.x, c.y); ctx.rotate(t * 14);
    ctx.fillStyle = "#c4cad8"; ctx.beginPath();
    for (let k = 0; k < 16; k++) { const r = k % 2 ? SAW_R - 3 : SAW_R + 2, a = (k / 16) * Math.PI * 2; ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r); }
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = "#6c7386"; ctx.beginPath(); ctx.arc(0, 0, 5, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = "#2a2f3e"; ctx.beginPath(); ctx.arc(0, 0, 2, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }
}
function drawBarrels(t) {
  for (const br of L.barrels) {
    const px = br.tx * TS, py = br.ty * TS;
    if (Math.abs(px - (cam.x + viewW / 2)) > viewW + br.range + TS) continue;
    if (barrelPhase(br, runTime) > BARREL_T - BARREL_WARN) { ctx.fillStyle = `rgba(255,190,90,${0.4 + 0.4 * Math.sin(t * 30)})`; ctx.fillRect(px, py + 6, 4, TS - 8); }
    for (const b of barrelBoxes(br, runTime)) {
      const cx = br.dir > 0 ? b.x + b.w - BARREL_R : b.x + BARREL_R, cy = b.y + BARREL_R;
      ctx.save(); ctx.beginPath(); ctx.rect(b.x - 1, b.y - 1, b.w + 2, b.h + 2); ctx.clip();
      ctx.translate(cx, cy); ctx.rotate((br.dir * b.d) / BARREL_R);
      ctx.fillStyle = "#7a4a26"; ctx.beginPath(); ctx.arc(0, 0, BARREL_R, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = "#3a2414"; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(0, 0, BARREL_R - 1, 0, Math.PI * 2); ctx.stroke();
      ctx.strokeStyle = "#b88a4a"; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(-BARREL_R + 2, 0); ctx.lineTo(BARREL_R - 2, 0); ctx.moveTo(0, -BARREL_R + 2); ctx.lineTo(0, BARREL_R - 2); ctx.stroke();
      ctx.restore();
    }
  }
}
function drawArrows(t) {
  for (const a of L.arrows) {
    const px = a.tx * TS, py = a.ty * TS;
    if (Math.abs(px - (cam.x + viewW / 2)) > viewW + a.range + TS) continue;
    if (arrowPhase(a, runTime) > ARROW_T - ARROW_WARN) { ctx.fillStyle = `rgba(255,190,90,${0.5 + 0.4 * Math.sin(t * 30)})`; ctx.fillRect(a.dir > 0 ? px + TS - 5 : px, py + 12, 5, 8); }
    for (const b of arrowBoxes(a, runTime)) {
      const tip = a.dir > 0 ? b.x + b.w : b.x, y = b.y + 3;
      ctx.strokeStyle = "#c9b48a"; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(b.x, y); ctx.lineTo(b.x + b.w, y); ctx.stroke();
      ctx.fillStyle = "#e6e9f2"; ctx.beginPath(); ctx.moveTo(tip + a.dir * 5, y); ctx.lineTo(tip - a.dir * 2, y - 4); ctx.lineTo(tip - a.dir * 2, y + 4); ctx.closePath(); ctx.fill();
      const tail = a.dir > 0 ? b.x : b.x + b.w;
      if (b.w >= ARROW_L - 1) { ctx.fillStyle = "#b0453a"; ctx.fillRect(tail - (a.dir > 0 ? 0 : 5), y - 3, 5, 2); ctx.fillRect(tail - (a.dir > 0 ? 0 : 5), y + 1, 5, 2); }
    }
  }
}
function drawCrushers(t) {
  for (const c of L.crushers) {
    const px = c.tx * TS, py = c.ty * TS;
    if (px + TS < cam.x - TS || px > cam.x + viewW + TS) continue;
    const b = crushBox(c, runTime), sh = crushWarn(c.tx, runTime) ? Math.sin(t * 60) * 1.5 : 0;
    ctx.fillStyle = "#4d5a78"; ctx.fillRect(px + 13, py + TS - 2, 2, b.y - py - TS + 4); ctx.fillRect(px + 17, py + TS - 2, 2, b.y - py - TS + 4);
    ctx.save(); ctx.translate(sh, 0);
    ctx.fillStyle = "#3b3a42"; ctx.fillRect(b.x, b.y, b.w, b.h);
    ctx.fillStyle = "#55535e"; ctx.fillRect(b.x + 2, b.y + 2, b.w - 4, 6);
    ctx.fillStyle = "#26252c"; ctx.fillRect(b.x, b.y + b.h - 6, b.w, 6);
    ctx.fillStyle = crushWarn(c.tx, runTime) ? "#ff8a5a" : "#8a8796";
    for (let k = 0; k < 4; k++) ctx.fillRect(b.x + 2 + k * 7, b.y + b.h - 4, 4, 4);
    ctx.restore();
  }
}
function drawVents(t) {
  for (const v of L.vents) {
    const px = v.tx * TS, py = v.ty * TS;
    if (px + TS < cam.x - TS || px > cam.x + viewW + TS) continue;
    const st = ventState(v.tx, runTime);
    if (st === 0) continue;
    if (st === 1) { // warning: the grate glows and sparks
      ctx.fillStyle = `rgba(255,140,60,${0.35 + 0.3 * Math.sin(t * 30)})`;
      for (let k = 0; k < 4; k++) ctx.fillRect(px + 5 + k * 6, py + 2, 3, 9);
      continue;
    }
    const h = ventReach(v) * TS;
    if (!h) continue;
    const top = py - h, fl = 0.85 + 0.15 * Math.sin(t * 40 + v.tx);
    const gr = ctx.createLinearGradient(0, py, 0, top);
    gr.addColorStop(0, "rgba(255,240,170,0.95)"); gr.addColorStop(0.45, "rgba(255,140,40,0.85)"); gr.addColorStop(1, "rgba(200,40,20,0)");
    ctx.fillStyle = gr;
    ctx.beginPath();
    ctx.moveTo(px + 3, py);
    ctx.quadraticCurveTo(px + 2 + Math.sin(t * 23 + v.tx) * 4, py - h * 0.5, px + TS / 2 + Math.sin(t * 17) * 3, top + h * (1 - fl));
    ctx.quadraticCurveTo(px + TS - 2 + Math.cos(t * 19 + v.tx) * 4, py - h * 0.5, px + TS - 3, py);
    ctx.closePath(); ctx.fill();
  }
}
function drawBell(px, py, t, k) {
  const since = L.rung && L.rung[k] !== undefined ? runTime - L.rung[k] : 9;
  const sw = since < 1.6 ? Math.sin(since * 14) * 0.5 * (1 - since / 1.6) : 0;
  ctx.save(); ctx.translate(px + 16, py + 2); ctx.rotate(sw);
  ctx.fillStyle = "#5b4232"; ctx.fillRect(-2, -2, 4, 6);
  ctx.fillStyle = "#b8862e"; ctx.beginPath(); ctx.moveTo(-6, 4); ctx.quadraticCurveTo(-7, 18, -13, 24); ctx.lineTo(13, 24); ctx.quadraticCurveTo(7, 18, 6, 4); ctx.closePath(); ctx.fill();
  ctx.fillStyle = "#e0b45a"; ctx.fillRect(-12, 22, 24, 3); ctx.fillRect(-4, 6, 3, 12);
  ctx.fillStyle = "#3a2c22"; ctx.beginPath(); ctx.arc(0, 26, 3, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
}
function drawPapers(t) {
  const pp = L.papers;
  if (!pp || pp.taken) return;
  const bob = Math.sin(t * 3) * 3;
  ctx.fillStyle = "rgba(232,216,168,0.25)"; ctx.beginPath(); ctx.arc(pp.x, pp.y + bob, 16, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = "#e8d8a8"; ctx.fillRect(pp.x - 9, pp.y - 7 + bob, 18, 14);
  ctx.fillStyle = "#8f2a2a"; ctx.fillRect(pp.x - 9, pp.y - 1 + bob, 18, 3);
  ctx.fillStyle = "#6b5a3e"; ctx.fillRect(pp.x - 6, pp.y - 4 + bob, 10, 1); ctx.fillRect(pp.x - 6, pp.y + 4 + bob, 12, 1);
}
function drawTargets(t) {
  for (const g of L.guards) {
    if (!g.target || !g.alive || g.boss) continue;
    const cx = g.x + g.w / 2, cy = g.y - 14 + Math.sin(t * 4 + g.x) * 2;
    ctx.fillStyle = "#e8c15a"; ctx.beginPath(); ctx.moveTo(cx, cy - 6); ctx.lineTo(cx + 5, cy); ctx.lineTo(cx, cy + 6); ctx.lineTo(cx - 5, cy); ctx.closePath(); ctx.fill();
    ctx.fillStyle = "#e8c15a"; ctx.fillRect(g.x + 2, g.y + 12, g.w - 4, 3);
  }
}
function drawCrackedWall(px, py, x, y) {
  const y0 = wallColumn(x, y)[0], k = x + "," + y0;
  const hits = (L.wallHits && L.wallHits[k]) || 0, since = L.wallHitT && L.wallHitT[k] !== undefined ? runTime - L.wallHitT[k] : 9;
  const sh = since < 0.3 ? (Math.random() - 0.5) * 4 * (1 - since / 0.3) : 0;
  ctx.save(); ctx.translate(sh, 0);
  ctx.fillStyle = "#4a4f5e"; ctx.fillRect(px, py, TS, TS);
  ctx.fillStyle = "#5c6274"; ctx.fillRect(px + 1, py + 1, 14, 9); ctx.fillRect(px + 17, py + 1, 14, 9); ctx.fillRect(px + 1, py + 12, 9, 8); ctx.fillRect(px + 12, py + 12, 19, 8); ctx.fillRect(px + 1, py + 22, 18, 9); ctx.fillRect(px + 21, py + 22, 10, 9);
  ctx.strokeStyle = hits ? "#e0b45a" : "#23262f"; ctx.lineWidth = hits ? 1.6 : 1.2;
  ctx.beginPath(); ctx.moveTo(px + 16, py); ctx.lineTo(px + 12, py + 9); ctx.lineTo(px + 18, py + 17); ctx.lineTo(px + 13, py + 26); ctx.lineTo(px + 16, py + TS);
  if (hits) { ctx.moveTo(px + 18, py + 17); ctx.lineTo(px + 27, py + 21); ctx.moveTo(px + 12, py + 9); ctx.lineTo(px + 4, py + 6); }
  ctx.stroke();
  ctx.restore();
}
function drawDynamicTiles(t) {
  const x0 = Math.max(0, Math.floor(cam.x / TS) - 1), x1 = Math.min(L.W - 1, Math.ceil((cam.x + viewW) / TS) + 1);
  const y0 = Math.max(0, Math.floor(cam.y / TS) - 1), y1 = Math.min(L.H - 1, Math.ceil((cam.y + viewH) / TS) + 1);
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
    const ch = L.grid[y][x], px = x * TS, py = y * TS;
    if (ch === "&") { drawBell(px, py, t, x + "," + y); continue; }
    if (ch === "w") { drawCrackedWall(px, py, x, y); continue; }
    if (ch === "d") {
      if (!L.dOpen) {
        ctx.fillStyle = "rgba(10,10,20,0.55)"; ctx.fillRect(px, py, TS, TS);
        ctx.fillStyle = "#8a96b4"; ctx.fillRect(px, py, TS, 3); ctx.fillRect(px, py + TS - 3, TS, 3);
        for (let k = 0; k < 4; k++) ctx.fillRect(px + 3 + k * 8, py, 3, TS);
      } else {
        ctx.strokeStyle = "rgba(138,150,180,0.35)"; ctx.setLineDash([4, 4]); ctx.lineWidth = 1; ctx.strokeRect(px + 2.5, py + 2.5, TS - 5, TS - 5); ctx.setLineDash([]);
        const left = Math.max(0, L.dTimer || 0) / TIMED_T;
        if (left > 0 && tileAt(x, y - 1) !== "d") { ctx.fillStyle = left < 0.4 ? "#d0583f" : "#e0b45a"; ctx.fillRect(px + 2, py - 6, (TS - 4) * left, 3); }
      }
      continue;
    }
    if (ch === "p") {
      ctx.fillStyle = "#3a4458"; ctx.fillRect(px, py, TS, TS);
      const down = (L.dTimer || 0) > TIMED_T - 0.2;
      ctx.fillStyle = (L.dTimer || 0) > 0 ? "#e0b45a" : "#8a7a5a"; ctx.fillRect(px + 4, py + (down ? 3 : 0), TS - 8, 5);
      ctx.fillStyle = "#212839"; ctx.fillRect(px, py + 8, TS, 2);
      continue;
    }
    if (ch === "C") {
      const k = x + "," + y, cr = L.crack[k];
      const sh = cr !== undefined ? (Math.random() - 0.5) * 2 * (1.7 - cr) : 0;
      ctx.save(); ctx.translate(sh, 0);
      ctx.fillStyle = "#5a4636"; ctx.fillRect(px, py, TS, TS);
      ctx.fillStyle = "#3a2c22"; ctx.fillRect(px, py + 10, TS, 1); ctx.fillRect(px, py + 21, TS, 1);
      ctx.strokeStyle = cr !== undefined ? "#e0a050" : "#2a1d16"; ctx.lineWidth = 1.2;
      ctx.beginPath(); ctx.moveTo(px + 6, py); ctx.lineTo(px + 11, py + 12); ctx.lineTo(px + 8, py + 20); ctx.lineTo(px + 14, py + TS);
      ctx.moveTo(px + 24, py); ctx.lineTo(px + 20, py + 9); ctx.lineTo(px + 26, py + 18); ctx.stroke();
      ctx.fillStyle = "#9a7a58"; ctx.fillRect(px, py, TS, 2);
      ctx.restore();
    } else if (ch === "N") {
      const k = x + "," + y, cr = L.crack[k];
      const sh = cr !== undefined ? (Math.random() - 0.5) * 2 * (1 - cr / FLOOR_CRACK) * 2 : 0;
      ctx.save(); ctx.translate(0, sh);
      ctx.fillStyle = "#2b3247"; ctx.fillRect(px, py, TS, TS);
      ctx.fillStyle = "#3c4560"; ctx.fillRect(px + 1, py + 1, 14, 9); ctx.fillRect(px + 17, py + 1, 14, 9); ctx.fillRect(px + 8, py + 12, 16, 8);
      ctx.strokeStyle = cr !== undefined ? "#e8c88a" : "#1a1f2e"; ctx.lineWidth = 1.2;
      ctx.beginPath(); ctx.moveTo(px + 9, py + 2); ctx.lineTo(px + 13, py + 11); ctx.lineTo(px + 10, py + 22); ctx.moveTo(px + 22, py + 4); ctx.lineTo(px + 19, py + 14); ctx.lineTo(px + 25, py + 26); ctx.stroke();
      ctx.fillStyle = "#8a96b4"; ctx.fillRect(px, py, TS, 2);
      ctx.restore();
    } else if (ch === ">" || ch === "<") {
      const dir = ch === ">" ? 1 : -1, off = ((t * BELT_V * dir) % 16 + 16) % 16;
      ctx.fillStyle = "#1d2232"; ctx.fillRect(px, py, TS, TS);
      ctx.fillStyle = "#2c3346"; ctx.fillRect(px, py + 3, TS, 8);
      ctx.save(); ctx.beginPath(); ctx.rect(px, py + 3, TS, 8); ctx.clip();
      ctx.strokeStyle = "#c9a45a"; ctx.lineWidth = 2;
      for (let k = -1; k < 3; k++) {
        const cx = px + k * 16 + off;
        ctx.beginPath(); ctx.moveTo(cx - 3 * dir, py + 4); ctx.lineTo(cx + 3 * dir, py + 7); ctx.lineTo(cx - 3 * dir, py + 10); ctx.stroke();
      }
      ctx.restore();
      ctx.fillStyle = "#4d5a78"; ctx.fillRect(px, py, TS, 3);
      ctx.fillStyle = "#151926"; ctx.beginPath(); ctx.arc(px + 8, py + 21, 4, 0, Math.PI * 2); ctx.arc(px + 24, py + 21, 4, 0, Math.PI * 2); ctx.fill();
    } else if (ch === "Z" || ch === "z") {
      const col = ch === "Z" ? "#e0b45a" : "#5ac8c0";
      if (L.bz[ch]) {
        const fl = blinkWarn(ch, runTime) ? 0.45 + 0.45 * (Math.sin(t * 40) > 0 ? 1 : 0) : 1;
        ctx.globalAlpha = fl;
        ctx.fillStyle = "#232a3c"; ctx.fillRect(px, py + 2, TS, TS - 4);
        ctx.fillStyle = col; ctx.fillRect(px, py, TS, 4); ctx.fillRect(px + 3, py + 8, TS - 6, 2); ctx.fillRect(px + 3, py + TS - 8, TS - 6, 2);
        ctx.globalAlpha = 1;
      } else {
        ctx.strokeStyle = col; ctx.globalAlpha = 0.3; ctx.setLineDash([3, 4]); ctx.lineWidth = 1;
        ctx.strokeRect(px + 2.5, py + 2.5, TS - 5, TS - 5); ctx.setLineDash([]); ctx.globalAlpha = 1;
      }
    } else if (ch === "{" || ch === "}") {
      const gs = gustState(runTime), dir = ch === "}" ? 1 : -1;
      if (gs === 0) { if ((x + y) % 2 === 0) { ctx.fillStyle = "rgba(170,200,220,0.12)"; ctx.fillRect(px + 14, py + 14, 4, 4); } }
      else {
        const n = gs === 2 ? 3 : 1, sp = gs === 2 ? 420 : 120;
        ctx.strokeStyle = gs === 2 ? "rgba(190,220,240,0.45)" : "rgba(190,220,240,0.22)"; ctx.lineWidth = 1.5;
        for (let k = 0; k < n; k++) {
          const yy = py + 6 + ((k * 11 + hash(x, y + k) * 20) % 22);
          const xx = px + ((((t * sp * dir + hash(x + k, y) * 64) % TS) + TS) % TS);
          ctx.beginPath(); ctx.moveTo(xx - 7 * dir, yy); ctx.lineTo(xx + 3 * dir, yy); ctx.stroke();
        }
      }
    } else if (ch === "n") {
      ctx.strokeStyle = "rgba(125,141,176,0.3)"; ctx.setLineDash([2, 4]); ctx.lineWidth = 1;
      ctx.strokeRect(px + 2.5, py + 2.5, TS - 5, TS - 5); ctx.setLineDash([]);
    } else if (ch === "c") {
      ctx.strokeStyle = "rgba(139,106,76,0.3)"; ctx.setLineDash([2, 4]); ctx.lineWidth = 1;
      ctx.strokeRect(px + 2.5, py + 2.5, TS - 5, TS - 5); ctx.setLineDash([]);
    } else if (ch === "G" || ch === "g") {
      const col = ch === "G" ? "#d0583f" : "#3fa7a0";
      if (solidChar(ch)) {
        ctx.fillStyle = "rgba(10,10,20,0.6)"; ctx.fillRect(px, py, TS, TS);
        ctx.fillStyle = col;
        ctx.fillRect(px, py, TS, 3); ctx.fillRect(px, py + TS - 3, TS, 3);
        for (let k = 0; k < 4; k++) ctx.fillRect(px + 3 + k * 8, py, 3, TS);
      } else {
        ctx.strokeStyle = col; ctx.globalAlpha = 0.35; ctx.setLineDash([4, 4]); ctx.lineWidth = 1;
        ctx.strokeRect(px + 2.5, py + 2.5, TS - 5, TS - 5); ctx.setLineDash([]); ctx.globalAlpha = 1;
      }
    } else if (ch === "S") {
      ctx.fillStyle = "#212839"; ctx.fillRect(px, py, TS, TS);
      ctx.strokeStyle = "#7d8db0"; ctx.lineWidth = 2; ctx.strokeRect(px + 2, py + 2, TS - 4, TS - 4);
      const col = L.flip ? "#d0583f" : "#3fa7a0";
      const glow = ctx.createRadialGradient(px + 16, py + 16, 2, px + 16, py + 16, 26);
      glow.addColorStop(0, col); glow.addColorStop(1, "rgba(0,0,0,0)");
      ctx.globalAlpha = 0.45 + 0.15 * Math.sin(t * 4); ctx.fillStyle = glow; ctx.fillRect(px - 10, py - 10, TS + 20, TS + 20); ctx.globalAlpha = 1;
      ctx.fillStyle = col; ctx.beginPath(); ctx.arc(px + 16, py + 16, 7, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = "#ece4cf"; ctx.beginPath(); ctx.arc(px + 14, py + 14, 2, 0, Math.PI * 2); ctx.fill();
    } else if (ch === "H") {
      if (L.plateOpen) {
        ctx.fillStyle = "rgba(220,165,74,0.18)"; ctx.fillRect(px + 2, py, 2, TS); ctx.fillRect(px + TS - 4, py, 2, TS);
      } else {
        ctx.fillStyle = "#4a3426"; ctx.fillRect(px + 2, py, TS - 4, TS);
        ctx.fillStyle = "#2c1f17"; for (let k = 0; k < 4; k++) ctx.fillRect(px + 2, py + k * 8 + 6, TS - 4, 2);
        ctx.fillStyle = "#dca54a"; ctx.fillRect(px + 14, py + 12, 4, 8);
      }
    } else if (ch === "D") {
      ctx.fillStyle = "#2a1414"; ctx.fillRect(px, py, TS, TS);
      ctx.fillStyle = "#5c2622"; ctx.fillRect(px + 3, py + 2, TS - 6, TS - 4);
      ctx.fillStyle = "#c9a14e"; ctx.beginPath(); ctx.arc(px + 16, py + 14, 5, 0, Math.PI * 2); ctx.fill();
      ctx.fillRect(px + 14, py + 16, 4, 8);
      ctx.fillStyle = "#2a1414"; ctx.fillRect(px + 15, py + 13, 2, 6);
    } else if (ch === "J") {
      const k = x + "," + y, sq = L.springT && L.springT[k] > 0 ? L.springT[k] / 0.25 : 0;
      ctx.fillStyle = "#212839"; ctx.fillRect(px, py + 12, TS, TS - 12);
      ctx.strokeStyle = "#7fd1c4"; ctx.lineWidth = 2; ctx.beginPath();
      const top = py + 4 + sq * 6;
      for (let k2 = 0; k2 < 4; k2++) { ctx.moveTo(px + 6, top + k2 * ((py + 12 - top) / 4)); ctx.lineTo(px + TS - 6, top + (k2 + 0.5) * ((py + 12 - top) / 4)); }
      ctx.stroke();
      ctx.fillStyle = "#7fd1c4"; ctx.fillRect(px + 2, top - 3, TS - 4, 4);
      ctx.fillStyle = "rgba(127,209,196,0.5)"; ctx.fillRect(px + 2, top - 5, TS - 4, 2);
    } else if (ch === "O" || ch === "Q") {
      const col = ch === "O" ? "180,140,240" : "240,160,192";
      const cx = px + 16, cy = py + 12;
      const gl = ctx.createRadialGradient(cx, cy, 2, cx, cy, 26);
      gl.addColorStop(0, `rgba(${col},0.55)`); gl.addColorStop(1, `rgba(${col},0)`);
      ctx.fillStyle = gl; ctx.fillRect(px - 12, py - 16, TS + 24, TS + 24);
      ctx.strokeStyle = `rgba(${col},0.95)`; ctx.lineWidth = 2.5;
      ctx.beginPath(); ctx.ellipse(cx, cy + 2, 10, 16, 0, 0, Math.PI * 2); ctx.stroke();
      ctx.strokeStyle = `rgba(${col},0.5)`; ctx.lineWidth = 1.5;
      const r = 5 + 3 * Math.sin(t * 4 + x);
      ctx.beginPath(); ctx.ellipse(cx, cy + 2, r * 0.6, r, 0, 0, Math.PI * 2); ctx.stroke();
    } else if (ch === "W") {
      ctx.fillStyle = "rgba(127,209,196,0.07)"; ctx.fillRect(px, py, TS, TS);
      ctx.strokeStyle = "rgba(190,240,232,0.35)"; ctx.lineWidth = 1.5; ctx.beginPath();
      for (let k2 = 0; k2 < 3; k2++) {
        const sx = px + 6 + k2 * 10 + Math.sin(t * 3 + k2 + y) * 2;
        const sy = py + TS - ((t * 70 + k2 * 13 + hash(x, y) * 32) % TS);
        ctx.moveTo(sx, sy); ctx.lineTo(sx, sy - 9);
      }
      ctx.stroke();
    } else if (ch === "_") {
      const pl = L.plates.find((q) => q.tx === x && q.ty === y);
      const down = pl && pl.pressed;
      ctx.fillStyle = down ? "#dca54a" : "#6b5a3e";
      ctx.fillRect(px + 3, py + TS - (down ? 3 : 6), TS - 6, down ? 3 : 6);
      if (down) { ctx.fillStyle = "rgba(220,165,74,0.25)"; ctx.fillRect(px - 2, py + TS - 12, TS + 4, 12); }
    } else if (ch === "E") {
      const open = !L.guards.some((g) => g.alive) && !L.coins.some((c) => !c.taken);
      if (open) {
        const gl = ctx.createRadialGradient(px + 16, py + 16, 4, px + 16, py + 16, 60);
        gl.addColorStop(0, "rgba(255,210,140,0.45)"); gl.addColorStop(1, "rgba(255,210,140,0)");
        ctx.fillStyle = gl; ctx.fillRect(px - 50, py - 50, TS + 100, TS + 100);
      }
      ctx.fillStyle = "#1b1310"; ctx.fillRect(px + 2, py - 14, TS - 4, TS + 14);
      ctx.fillStyle = open ? `rgba(255,222,165,${0.85 + 0.1 * Math.sin(t * 3)})` : "#3f3832";
      ctx.fillRect(px + 5, py - 11, TS - 10, TS + 11);
      ctx.fillStyle = "#1b1310";
      ctx.fillRect(px + 15, py - 11, 2, TS + 11);
      for (let k = 0; k < 3; k++) ctx.fillRect(px + 5, py - 11 + 10 + k * 10, TS - 10, 1.5);
      if (!open) { ctx.fillStyle = "#c8423b"; ctx.beginPath(); ctx.arc(px + 16, py + 4, 5, 0, Math.PI * 2); ctx.fill(); }
    }
  }
}

function drawCoins(t) {
  for (const c of L.coins) {
    if (c.taken) continue;
    const w = Math.abs(Math.cos(t * 3 + c.x * 0.1)) * 7 + 1.5, y = c.y + Math.sin(t * 2.5 + c.x) * 2;
    ctx.fillStyle = "rgba(255,212,122,0.25)"; ctx.beginPath(); ctx.arc(c.x, y, 12, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = "#e8b84a"; ctx.beginPath(); ctx.ellipse(c.x, y, w, 8, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = "#fff0c2"; ctx.fillRect(c.x - 0.75, y - 4, 1.5, 8);
  }
}
function drawChase(t) {
  if (!L.chase) return;
  if (L.chase.dir === -1) {
    // mirror the wall of fire around its front edge
    ctx.save(); ctx.translate(2 * L.chase.x, 0); ctx.scale(-1, 1);
    drawFire(t, L.chase.x, 2 * L.chase.x - (cam.x + viewW)); ctx.restore();
    return;
  }
  drawFire(t, L.chase.x, cam.x);
}
function drawFire(t, x, left) {
  const top = cam.y - 20, bot = cam.y + viewH + 20;
  const g = ctx.createLinearGradient(x - 160, 0, x + 24, 0);
  g.addColorStop(0, "rgba(160,30,10,0.92)"); g.addColorStop(0.75, "rgba(230,90,30,0.75)"); g.addColorStop(1, "rgba(255,170,60,0)");
  const x0 = Math.max(left - 20, x - 2000);
  ctx.fillStyle = g; ctx.fillRect(x0, top, x + 24 - x0, bot - top);
  ctx.fillStyle = "rgba(255,200,90,0.85)";
  for (let yy = Math.floor(top / 18) * 18; yy < bot; yy += 18) {
    const f = Math.sin(t * 9 + yy * 0.3) * 8 + Math.sin(t * 5.3 + yy) * 5;
    ctx.beginPath(); ctx.moveTo(x - 6, yy); ctx.quadraticCurveTo(x + 14 + f, yy + 9, x - 6, yy + 18); ctx.fill();
  }
}
function drawFlags(t) {
  for (const f of L.flags) {
    const px = f.tx * TS, py = f.ty * TS;
    ctx.fillStyle = "#6b5a3e"; ctx.fillRect(px + 9, py - 14, 3, TS + 14);
    const wave = Math.sin(t * 5 + f.tx) * 2;
    ctx.fillStyle = f.on ? "#7fd1c4" : "#9d97a8";
    ctx.beginPath(); ctx.moveTo(px + 12, py - 14); ctx.lineTo(px + 28, py - 8 + wave); ctx.lineTo(px + 12, py - 1); ctx.fill();
    if (f.on) {
      const gl = ctx.createRadialGradient(px + 16, py, 2, px + 16, py, 30);
      gl.addColorStop(0, "rgba(127,209,196,0.35)"); gl.addColorStop(1, "rgba(127,209,196,0)");
      ctx.fillStyle = gl; ctx.fillRect(px - 16, py - 30, TS + 32, TS + 40);
    }
  }
}
function drawKeys(t) {
  for (const k of L.keys) {
    if (k.taken) continue;
    const y = k.y + Math.sin(t * 3 + k.t) * 3;
    const gl = ctx.createRadialGradient(k.x, y, 2, k.x, y, 22);
    gl.addColorStop(0, "rgba(232,193,90,0.5)"); gl.addColorStop(1, "rgba(232,193,90,0)");
    ctx.fillStyle = gl; ctx.fillRect(k.x - 22, y - 22, 44, 44);
    ctx.strokeStyle = "#e8c15a"; ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.arc(k.x - 5, y, 4.5, 0, Math.PI * 2); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(k.x - 0.5, y); ctx.lineTo(k.x + 10, y); ctx.moveTo(k.x + 6, y); ctx.lineTo(k.x + 6, y + 4); ctx.moveTo(k.x + 9, y); ctx.lineTo(k.x + 9, y + 3); ctx.stroke();
  }
}

function drawCrates() {
  for (const c of L.crates) {
    ctx.fillStyle = "#6a4a2e"; ctx.fillRect(c.x, c.y, c.w, c.h);
    ctx.strokeStyle = "#3a2716"; ctx.lineWidth = 2;
    ctx.strokeRect(c.x + 1, c.y + 1, c.w - 2, c.h - 2);
    ctx.beginPath(); ctx.moveTo(c.x + 3, c.y + 3); ctx.lineTo(c.x + c.w - 3, c.y + c.h - 3); ctx.moveTo(c.x + c.w - 3, c.y + 3); ctx.lineTo(c.x + 3, c.y + c.h - 3); ctx.stroke();
    ctx.fillStyle = "#9b7449"; ctx.fillRect(c.x, c.y, c.w, 2);
  }
}

function drawCone(g) {
  const ex = g.x + g.w / 2 + g.dir * 4, ey = g.y + 8;
  const base = g.dir > 0 ? 0 : Math.PI, n = 18;
  const danger = clamp(g.seeT / SEE_LIMIT, 0, 1);
  ctx.beginPath(); ctx.moveTo(ex, ey);
  for (let k = 0; k <= n; k++) {
    const a = base - VIS_HALF + (2 * VIS_HALF * k) / n;
    const dx = Math.cos(a), dy = Math.sin(a), len = rayLen(ex, ey, dx, dy, VIS);
    ctx.lineTo(ex + dx * len, ey + dy * len);
  }
  ctx.closePath();
  const gr = ctx.createRadialGradient(ex, ey, 4, ex, ey, VIS);
  const r = Math.round(255), gg = Math.round(214 - 150 * danger), b = Math.round(120 - 60 * danger);
  gr.addColorStop(0, `rgba(${r},${gg},${b},${0.32 + 0.25 * danger})`); gr.addColorStop(1, `rgba(${r},${gg},${b},0.03)`);
  ctx.fillStyle = gr; ctx.fill();
}

function drawGuards(t) {
  for (const g of L.guards) if (g.alive) drawCone(g);
  for (const g of L.guards) {
    const cx = g.x + g.w / 2;
    if (!g.alive) {
      ctx.save(); ctx.translate(cx, g.y + g.h); ctx.globalAlpha = Math.max(0.35, 1 - g.deadT * 0.4);
      ctx.fillStyle = "#2b3550"; ctx.fillRect(-15, -8, 30, 8);
      ctx.fillStyle = "#a58a52"; ctx.beginPath(); ctx.moveTo(-g.dir * 26, -2); ctx.lineTo(-g.dir * 14, -12); ctx.lineTo(-g.dir * 6, -2); ctx.fill();
      ctx.restore(); ctx.globalAlpha = 1; continue;
    }
    const bob = g.kind === "patrol" && g.wait <= 0 ? Math.abs(Math.sin(g.anim * 8)) * 1.5 : 0;
    ctx.fillStyle = "#2b3550"; ctx.fillRect(g.x + 2, g.y + 10 - bob, g.w - 4, g.h - 10 + bob);
    ctx.fillStyle = "#1c2236"; ctx.fillRect(g.x + 2, g.y + g.h - 8, g.w - 4, 2);
    ctx.fillStyle = "#d9c4a0"; ctx.fillRect(cx - 4 + g.dir * 2, g.y + 4 - bob, 8, 7);
    ctx.fillStyle = "#a58a52"; ctx.beginPath(); ctx.moveTo(cx - 14, g.y + 6 - bob); ctx.lineTo(cx, g.y - 4 - bob); ctx.lineTo(cx + 14, g.y + 6 - bob); ctx.fill();
    ctx.fillStyle = "#6b5a37"; ctx.fillRect(cx - 14, g.y + 5 - bob, 28, 1.5);
    // spear
    ctx.strokeStyle = "#8a7a62"; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(cx - g.dir * 6, g.y + g.h); ctx.lineTo(cx - g.dir * 6, g.y - 10); ctx.stroke();
    ctx.fillStyle = "#c9ced8"; ctx.beginPath(); ctx.moveTo(cx - g.dir * 6 - 2, g.y - 10); ctx.lineTo(cx - g.dir * 6, g.y - 17); ctx.lineTo(cx - g.dir * 6 + 2, g.y - 10); ctx.fill();
    // lantern
    const lx = cx + g.dir * 11, ly = g.y + 18 - bob;
    const lg = ctx.createRadialGradient(lx, ly, 1, lx, ly, 14); lg.addColorStop(0, "rgba(255,214,120,0.7)"); lg.addColorStop(1, "rgba(255,214,120,0)");
    ctx.fillStyle = lg; ctx.fillRect(lx - 14, ly - 14, 28, 28);
    ctx.fillStyle = "#ffd47a"; ctx.fillRect(lx - 2.5, ly - 3, 5, 6);
    if (g.heard > 0 && g.seeT <= 0.05) { g.heard -= 1 / 60; ctx.fillStyle = "#c9a45a"; ctx.font = "bold 14px sans-serif"; ctx.textAlign = "center"; ctx.fillText("?!", cx, g.y - 20); }
    else if (g.kind === "watch" && g.turnT < 0.6) { ctx.fillStyle = "#ece4cf"; ctx.font = "bold 14px sans-serif"; ctx.textAlign = "center"; ctx.fillText("?", cx, g.y - 20); }
    if (g.seeT > 0.05) {
      ctx.fillStyle = g.seeT >= SEE_LIMIT * 0.6 ? "#d0583f" : "#ffd47a";
      ctx.font = "bold 16px sans-serif"; ctx.textAlign = "center"; ctx.fillText("!", cx, g.y - 20);
    }
  }
}

function drawRope(t) {
  const h = L.hook; if (h.state === "idle") return;
  const o = handPos();
  const hx = h.state === "attached" ? h.ax : h.x, hy = h.state === "attached" ? h.ay : h.y;
  ctx.strokeStyle = ropeColor(t); ctx.lineWidth = 1.8;
  ctx.beginPath(); ctx.moveTo(o.x, o.y);
  if (h.state === "attached") {
    const d = Math.hypot(hx - o.x, hy - o.y);
    const slack = Math.max(0, h.len - d);
    ctx.quadraticCurveTo((o.x + hx) / 2, (o.y + hy) / 2 + slack * 0.6, hx, hy);
  } else ctx.lineTo(hx, hy);
  ctx.stroke();
  // hook head
  let ang = Math.atan2(hy - o.y, hx - o.x);
  drawHookHead(hx, hy, ang, t);
}
function drawHookHead(hx, hy, ang, t, hs = hookSkin()) {
  const col = hs.color || skin().theme.hook;
  ctx.save(); ctx.translate(hx, hy); ctx.rotate(ang);
  ctx.fillStyle = col; ctx.strokeStyle = col; ctx.lineWidth = 1.6; ctx.lineCap = "round";
  ctx.beginPath();
  if (hs.shape === "grapnel") {
    ctx.moveTo(-6, 0); ctx.lineTo(4, 0);
    ctx.moveTo(3, 0); ctx.quadraticCurveTo(5, -5, 0, -6);
    ctx.moveTo(3, 0); ctx.quadraticCurveTo(5, 5, 0, 6);
    ctx.stroke();
  } else if (hs.shape === "sickle") {
    ctx.arc(0, 0, 6, -1.9, 1.9); ctx.arc(-2.5, 0, 4.6, 1.75, -1.75, true); ctx.fill();
  } else if (hs.shape === "star") {
    ctx.rotate(t * 14);
    for (let k = 0; k < 8; k++) { const r = k % 2 ? 2 : 6.5, a = (k * Math.PI) / 4; ctx[k ? "lineTo" : "moveTo"](Math.cos(a) * r, Math.sin(a) * r); }
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = "#0b0d1a"; ctx.beginPath(); ctx.arc(0, 0, 1.2, 0, Math.PI * 2); ctx.fill();
  } else if (hs.shape === "anchor") {
    ctx.moveTo(-7, 0); ctx.lineTo(4, 0); ctx.moveTo(-4, -3); ctx.lineTo(-4, 3);
    ctx.moveTo(0, -5.5); ctx.quadraticCurveTo(6, -4, 5, 0); ctx.quadraticCurveTo(6, 4, 0, 5.5);
    ctx.stroke();
  } else if (hs.shape === "claw") {
    ctx.lineWidth = 2;
    for (const k of [-1, 0, 1]) { ctx.moveTo(-4, k * 2); ctx.quadraticCurveTo(3, k * 2.5, 5, k * 4.5 + (k ? 0 : 1.5)); }
    ctx.stroke();
  } else if (hs.shape === "blossom") {
    for (let k = 0; k < 5; k++) { const a = (k * 2 * Math.PI) / 5 + t * 2; ctx.moveTo(Math.cos(a) * 3 + 2.2, Math.sin(a) * 3); ctx.arc(Math.cos(a) * 3, Math.sin(a) * 3, 2.2, 0, Math.PI * 2); }
    ctx.fill();
    ctx.fillStyle = "#ffe38a"; ctx.beginPath(); ctx.arc(0, 0, 1.4, 0, Math.PI * 2); ctx.fill();
  } else { ctx.moveTo(4, 0); ctx.lineTo(-5, -3.5); ctx.lineTo(-3, 0); ctx.lineTo(-5, 3.5); ctx.fill(); }
  ctx.lineCap = "butt";
  ctx.restore();
}

function drawPowers(t) {
  for (const pw of L.powers) {
    if (pw.taken) continue;
    const c = POWER[pw.kind].color, y = pw.y + Math.sin(t * 3 + pw.x) * 3;
    const gl = ctx.createRadialGradient(pw.x, y, 2, pw.x, y, 22);
    gl.addColorStop(0, c); gl.addColorStop(1, "rgba(0,0,0,0)");
    ctx.globalAlpha = 0.55; ctx.fillStyle = gl; ctx.fillRect(pw.x - 22, y - 22, 44, 44); ctx.globalAlpha = 1;
    ctx.fillStyle = c; ctx.strokeStyle = "#0b0d1a"; ctx.lineWidth = 1.5;
    if (pw.kind === "*") { // cloak: hooded triangle
      ctx.beginPath(); ctx.moveTo(pw.x, y - 9); ctx.lineTo(pw.x + 8, y + 8); ctx.lineTo(pw.x - 8, y + 8); ctx.closePath(); ctx.fill(); ctx.stroke();
    } else if (pw.kind === "+") { // boots: wing
      ctx.beginPath(); ctx.moveTo(pw.x - 8, y + 6); ctx.quadraticCurveTo(pw.x - 2, y - 10, pw.x + 9, y - 6); ctx.quadraticCurveTo(pw.x + 2, y, pw.x + 4, y + 6); ctx.closePath(); ctx.fill(); ctx.stroke();
    } else { // charm: diamond
      ctx.beginPath(); ctx.moveTo(pw.x, y - 9); ctx.lineTo(pw.x + 7, y); ctx.lineTo(pw.x, y + 9); ctx.lineTo(pw.x - 7, y); ctx.closePath(); ctx.fill(); ctx.stroke();
    }
  }
}
function skinColor(t) {
  const sk = skin();
  return sk.color === "rainbow" ? `hsl(${(t * 90) % 360},80%,60%)` : sk.color;
}
function ropeColor(t) {
  const r = skin().theme.rope;
  return r === "rainbow" ? `hsl(${(t * 90 + 180) % 360},75%,65%)` : r;
}
function drawPlayer(t) {
  if (mode === "dead") return;
  const p = L.player, cx = p.x + p.w / 2;
  // power-up auras
  const auras = [];
  if (p.cloak > 0) auras.push(POWER["*"].color);
  if (p.boots > 0) auras.push(POWER["+"].color);
  if (p.shield || p.invul > 0) auras.push(POWER["$"].color);
  auras.forEach((c, k) => {
    ctx.strokeStyle = c; ctx.globalAlpha = 0.5 + 0.2 * Math.sin(t * 6 + k); ctx.lineWidth = 2;
    ctx.beginPath(); ctx.ellipse(cx, p.y + p.h / 2, 16 + k * 4, 20 + k * 4, 0, 0, Math.PI * 2); ctx.stroke();
  });
  ctx.globalAlpha = p.cloak > 0 ? 0.45 : p.invul > 0 && Math.floor(t * 12) % 2 ? 0.4 : 1;
  // scarf
  ctx.strokeStyle = skinColor(t); ctx.lineWidth = 3; ctx.lineCap = "round";
  ctx.beginPath(); ctx.moveTo(p.scarf[0].x, p.scarf[0].y);
  for (const s of p.scarf) ctx.lineTo(s.x, s.y);
  ctx.stroke(); ctx.lineCap = "butt";
  drawFigure(p, t);
  ctx.globalAlpha = 1;
}
function drawFigure(p, t, bd = body()) {
  const cx = p.x + p.w / 2;
  const run = p.ground && Math.abs(p.vx) > 20;
  const leg = run ? Math.sin(p.run) * 4 : 0;
  ctx.fillStyle = bd.body;
  // legs
  ctx.fillRect(cx - 6 + leg, p.y + 20, 4, 8);
  ctx.fillRect(cx + 2 - leg, p.y + 20, 4, 8);
  // torso
  ctx.beginPath(); ctx.roundRect ? ctx.roundRect(p.x + 1, p.y + 9, p.w - 2, 13, 3) : ctx.rect(p.x + 1, p.y + 9, p.w - 2, 13); ctx.fill();
  if (bd.trim) { ctx.strokeStyle = bd.trim; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(cx - 4, p.y + 10); ctx.lineTo(cx, p.y + 16); ctx.lineTo(cx + 4, p.y + 10); ctx.stroke(); }
  // head
  ctx.beginPath(); ctx.arc(cx, p.y + 6, 7, 0, Math.PI * 2); ctx.fill();
  // moon rim light
  ctx.fillStyle = bd.rim;
  ctx.fillRect(p.face > 0 ? p.x + p.w - 2 : p.x + 1, p.y + 10, 1.2, 11);
  // eye band
  ctx.fillStyle = bd.eye; ctx.fillRect(cx - 2 + p.face * 2, p.y + 4, 6, 2);
  // straw hat
  if (bd.hat) {
    ctx.fillStyle = bd.hat; ctx.beginPath(); ctx.moveTo(cx - 12, p.y + 2); ctx.lineTo(cx, p.y - 6); ctx.lineTo(cx + 12, p.y + 2); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = "rgba(0,0,0,0.35)"; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(cx - 6, p.y - 1); ctx.lineTo(cx + 6, p.y - 1); ctx.stroke();
  }
  // belt
  ctx.fillStyle = skinColor(t); ctx.fillRect(p.x + 1, p.y + 18, p.w - 2, 2);
}

function drawGhost(t) {
  if (!save.ghost || !ghostPlay || mode !== "play") return;
  const n = ghostPlay.length / 2, f = runTime * GHOST_HZ;
  if (f >= n - 1) return; // the ghost has already reached the exit
  const k = Math.floor(f), u = f - k;
  const x = ghostPlay[k * 2] + (ghostPlay[k * 2 + 2] - ghostPlay[k * 2]) * u;
  const y = ghostPlay[k * 2 + 1] + (ghostPlay[k * 2 + 3] - ghostPlay[k * 2 + 1]) * u;
  const face = ghostPlay[k * 2 + 2] < ghostPlay[k * 2] ? -1 : 1, cx = x + PW / 2;
  ctx.globalAlpha = 0.32 + 0.06 * Math.sin(t * 5);
  ctx.fillStyle = "#9fb4e8";
  ctx.beginPath(); ctx.roundRect ? ctx.roundRect(x + 1, y + 9, PW - 2, 19, 3) : ctx.rect(x + 1, y + 9, PW - 2, 19); ctx.fill();
  ctx.beginPath(); ctx.arc(cx, y + 6, 7, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = "#ece4cf"; ctx.fillRect(cx - 2 + face * 2, y + 4, 6, 2);
  ctx.fillStyle = skinColor(t); ctx.fillRect(x + 1, y + 18, PW - 2, 2);
  ctx.globalAlpha = 1;
}

function drawAim() {
  if (mode !== "play") return;
  if (master && !touchMode) return;
  if (touchMode && touchAim === null) return;
  const h = L.hook; if (h.state === "flying") return;
  const a = probeAim();
  let col = "rgba(236,228,207,0.25)", ok = false;
  if (a.hit) {
    const k = a.hit.kind;
    if (k === "anchor" || k === "trolley" || k === "switch" || k === "bell" || k === "lamp" || k === "wall" || k === "crate" || (k === "guard" && a.hit.back)) { col = ropeColor(runTime); ok = true; }
    else if (k === "guard") col = "rgba(208,88,63,0.9)";
    else col = "rgba(125,141,176,0.7)";
  }
  ctx.strokeStyle = col; ctx.lineWidth = 1; ctx.setLineDash([3, 6]);
  ctx.beginPath(); ctx.moveTo(a.ox, a.oy); ctx.lineTo(a.x, a.y); ctx.stroke(); ctx.setLineDash([]);
  ctx.strokeStyle = col; ctx.lineWidth = ok ? 2 : 1.2;
  ctx.beginPath(); ctx.arc(a.x, a.y, ok ? 6 : 4, 0, Math.PI * 2); ctx.stroke();
  if (a.hit && !ok && a.hit.kind === "steel") { ctx.beginPath(); ctx.moveTo(a.x - 4, a.y - 4); ctx.lineTo(a.x + 4, a.y + 4); ctx.moveTo(a.x + 4, a.y - 4); ctx.lineTo(a.x - 4, a.y + 4); ctx.stroke(); }
  if (touchMode) return;
  // mouse cursor
  const m = mouseWorld();
  ctx.strokeStyle = "rgba(236,228,207,0.6)"; ctx.lineWidth = 1;
  ctx.beginPath(); ctx.moveTo(m.x - 6, m.y); ctx.lineTo(m.x - 2, m.y); ctx.moveTo(m.x + 2, m.y); ctx.lineTo(m.x + 6, m.y); ctx.moveTo(m.x, m.y - 6); ctx.lineTo(m.x, m.y - 2); ctx.moveTo(m.x, m.y + 2); ctx.lineTo(m.x, m.y + 6); ctx.stroke();
}

function drawParticles() {
  for (const q of L.particles) {
    ctx.globalAlpha = clamp(q.life * 2, 0, 1);
    ctx.fillStyle = q.color; ctx.fillRect(q.x - q.size / 2, q.y - q.size / 2, q.size, q.size);
  }
  ctx.globalAlpha = 1;
}

function drawVignette() {
  const w = cv.width / dpr, h = cv.height / dpr;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  const inGame = L && mode !== "menu";
  const hv = hard && inGame;
  ctx.drawImage(cachedLayer(hv ? "vigH" : "vig", (g, W, H) => {
    const v = g.createRadialGradient(W / 2, H / 2, Math.min(W, H) * (hv ? 0.2 : 0.35), W / 2, H / 2, Math.max(W, H) * (hv ? 0.62 : 0.75));
    v.addColorStop(0, "rgba(0,0,0,0)"); v.addColorStop(1, hv ? "rgba(20,0,0,0.88)" : "rgba(0,0,0,0.55)");
    g.fillStyle = v; g.fillRect(0, 0, W, H);
    if (hv) { g.fillStyle = "rgba(120,20,30,0.08)"; g.fillRect(0, 0, W, H); }
  }), 0, 0, w, h);
  if ((master || (daily && daily.mod === 3) || (tower && tower.mod === 3) || lvAt(cur).dark) && inGame && L.player) {
    const p = L.player, px = (p.x + p.w / 2 - cam.x) * scale, py = (p.y + p.h / 2 - cam.y) * scale;
    const r = TS * scale;
    const lamp = ctx.createRadialGradient(px, py, r * 2.2, px, py, r * 6.5);
    lamp.addColorStop(0, "rgba(4,2,8,0)"); lamp.addColorStop(1, "rgba(4,2,8,0.96)");
    ctx.fillStyle = lamp; ctx.fillRect(0, 0, w, h);
  }
  if (inGame && L) drawBossBar(w);
  if (mode === "dead") { ctx.fillStyle = `rgba(120,20,20,${0.25 * Math.max(0, 1 - deadT)})`; ctx.fillRect(0, 0, w, h); }
}

const menuSky = makeSky(9, 60);
function render(t) {
  drawSky(t);
  if (L) {
    worldTransform();
    // blit only the part of the prerendered map that is on screen; long maps are thousands of pixels wide
    const R = L.layer.width / (L.W * TS);
    const x0 = Math.max(0, Math.floor(cam.x)), y0 = Math.max(0, Math.floor(cam.y));
    const x1 = Math.min(L.W * TS, Math.ceil(cam.x + viewW) + 1), y1 = Math.min(L.H * TS, Math.ceil(cam.y + viewH) + 1);
    if (x1 > x0 && y1 > y0) ctx.drawImage(L.layer, x0 * R, y0 * R, (x1 - x0) * R, (y1 - y0) * R, x0, y0, x1 - x0, y1 - y0);
    drawDynamicTiles(t);
    drawVents(t);
    drawCrushers(t);
    drawArrows(t);
    drawBarrels(t);
    drawSaws(t);
    drawMovers();
    drawIcicles(t);
    drawLamps(t);
    drawFlags(t);
    drawCoins(t);
    drawPowers(t);
    drawKeys(t);
    drawCrates();
    drawGuards(t);
    drawTargets(t);
    drawHunters(t);
    drawKnives();
    drawCaptive(t);
    drawPapers(t);
    drawRope(t);
    drawGhost(t);
    drawPlayer(t);
    drawBushes(t);
    drawFog(t);
    drawWater(t);
    drawTrolleys(t);
    drawParticles();
    drawChase(t);
    drawAim();
  }
  drawVignette();
}

// ---------- loop ----------
function step(dt) {
  if (run && !run.done && (mode === "play" || mode === "dead")) run.t += dt;
  if (mode === "play") {
    runTime += dt;
    save.stats.time = (save.stats.time || 0) + dt; // saved with the next death or clear
    while (ghostRec.length / 2 < runTime * GHOST_HZ) ghostRec.push(Math.round(L.player.x), Math.round(L.player.y));
    updateMovers(dt);
    updatePlayer(dt);
    updateHook(dt);
    updateCrates(dt);
    updateGuards(dt);
    updateCrumble(dt);
    updateBlink();
    updateTimedDoors(dt);
    if (L.limit && mode === "play") { L.limT += dt; if (L.limT >= L.limit) die("시간이 다 됐다"); }
    updateTrolleys(dt);
    updateCaptive(dt);
    updateKnives(dt);
    updateIcicles(dt);
    updateSprings(dt);
    updateWorld(dt);
  } else if (mode === "dead") {
    deadT += dt;
    updateCrates(dt);
    if (deadT > 0.65 && tower && tower.lives <= 0) towerOver();
    else if (deadT > 0.65) { if (L.checkpoint) respawnAtCheckpoint(); else restartLevel(); }
  }
  if (L) updateParticles(dt);
}
let last = performance.now(), acc = 0;
function frame(now) {
  const raw = (now - last) / 1000;
  const dt = Math.min(0.05, raw); last = now;
  // adaptive resolution: if more than a third of recent play frames ran under ~40 fps, render fewer pixels
  if (mode === "play" && raw < 0.5) {
    sampleFrames++; if (raw > 1 / 40) slowFrames++;
    if (sampleFrames >= 120) {
      if (slowFrames > 40 && dpr > 1) { dprCap = Math.max(1, dpr - 0.25); resize(); }
      sampleFrames = slowFrames = 0;
    }
  }
  if (L && (mode === "play" || mode === "dead")) {
    acc += dt * gameSpeed();
    while (acc >= STEP) { step(STEP); acc -= STEP; }
    updateCamera(dt);
    updateHUD();
  }
  render(now / 1000);
  requestAnimationFrame(frame);
}

// ---------- boot ----------
// Called once by React with the canvas element; wires up input and starts the loop.
let attached = false;
export function attach(canvas) {
  if (attached) return;
  attached = true;
  cv = canvas; ctx = cv.getContext("2d");
  resize();
  window.addEventListener("resize", () => { resize(); if (L && mode !== "menu") { measurePads(); } });
  window.addEventListener("orientationchange", () => setTimeout(resize, 150));
  if (window.visualViewport) window.visualViewport.addEventListener("resize", resize);

  // development only (stripped from the build): lets browser tests finish a stage instantly
  if (import.meta.env.DEV) window.__raTest = {
    fn: (name, ...a) => ({ crushRun, crushClear, ventClear, blinkClear, lightClear, arrowRun, sawRun, gustClear })[name](...a), rt: () => runTime,
    win: () => { if (mode === "play") win(); },
    // a tiny bot interface: read the player, hold keys, fire the hook at a tile
    st: () => L && ({ lo: L.lamps.map((l) => (l.off && runTime < l.off ? +(l.off - runTime).toFixed(2) : 0)), mode, cur, x: L.player.x / TS, y: L.player.y / TS, vx: L.player.vx, vy: L.player.vy, ground: !!L.player.ground, hook: L.hook.state, deaths: runDeaths, freed: !!(L.captive && L.captive.freed), coins: L.coins.filter((c) => !c.taken).length, alive: L.guards.filter((g) => g.alive).length, mv: L.movers.length ? mvX(0) : 0, mvy: L.movers.length ? mvY(0) : 0, g: L.guards.map((g) => [+(g.x / TS).toFixed(2), g.dir, g.alive ? 1 : 0]), keys: L.player.keys, mvs: L.movers.map((_, k) => [mvX(k), mvY(k)]), hz: [...L.arrows.flatMap((a) => arrowBoxes(a, runTime)), ...L.barrels.flatMap((b) => barrelBoxes(b, runTime)), ...L.saws.map((w) => sawBox(w, runTime))].map((b) => [+(b.x / TS).toFixed(2), +((b.x + b.w) / TS).toFixed(2), +(b.y / TS).toFixed(2)]) }),
    key: (k, v) => { keys[k] = v; if (k === "Space" && v && mode === "play") jumpQueued = true; },
    hookAt: (tx, ty) => {
      if (mode !== "play") return;
      const h = L.hook, o = handPos(), wx = tx * TS + TS / 2, wy = ty * TS + TS / 2, d = Math.hypot(wx - o.x, wy - o.y);
      if (L.hooksLeft != null) { if (L.hooksLeft <= 0) return; L.hooksLeft--; }
      Object.assign(h, { state: "flying", x: o.x, y: o.y, dx: (wx - o.x) / d, dy: (wy - o.y) / d, dist: 0, crate: null, ox: o.x, trolley: null });
    },
    release: () => releaseHook(),
    play: (i) => { save.unlocked = Math.max(save.unlocked, i + 1); save.story[chapterAt(i)] = true; startLevel(i, false); },
    count: () => LEVELS.length,
  };
  window.addEventListener("popstate", onBack);
  window.addEventListener("pointerdown", (e) => { if (autoTimer && !(e.target && e.target.id === "bNext")) stopAutoNext(); }, true);
  window.addEventListener("keydown", onKeyDown);
  window.addEventListener("keyup", (e) => { keys[e.code] = false; });
  window.addEventListener("blur", () => { for (const k in keys) keys[k] = false; });
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden) { if (mode === "play" || mode === "pause") keepAwake(true); return; }
    if (mode === "play") pauseGame();
    if (dirty) cloudPush();
    for (const k in keys) keys[k] = false;
    resetTouch(); touchAim = null;
  });

  cv.addEventListener("pointermove", (e) => {
    if (e.pointerType === "mouse" || e.pointerId === touchAim) { mouse.sx = e.clientX; mouse.sy = e.clientY; }
  });
  cv.addEventListener("pointerdown", (e) => {
    ensureAudio();
    const touch = e.pointerType !== "mouse";
    setTouchMode(touch);
    mouse.sx = e.clientX; mouse.sy = e.clientY;
    if (mode !== "play") return;
    if (touch) {
      e.preventDefault();
      touchAim = e.pointerId;
      try { cv.setPointerCapture(e.pointerId); } catch (err) {}
    } else if (e.button === 2) releaseHook();
    else if (e.button === 0) fireHook();
  });
  cv.addEventListener("pointerup", (e) => {
    if (e.pointerId !== touchAim) return;
    touchAim = null;
    if (mode === "play") fireHook();
  });
  cv.addEventListener("pointercancel", (e) => { if (e.pointerId === touchAim) touchAim = null; });
  cv.addEventListener("contextmenu", (e) => e.preventDefault());

  window.addEventListener("beforeinstallprompt", (e) => { e.preventDefault(); installEvt = e; update("install", { shown: true }); });
  window.addEventListener("appinstalled", () => { installEvt = null; update("install", { shown: false, noteShown: false }); toast("앱이 설치되었습니다"); });
  // Always offer the button outside the installed app; when the browser gives no prompt, explain the manual steps.
  if (!standalone()) update("install", { shown: true });

  // Any touch anywhere (menu included) switches to touch controls; a mouse switches back.
  window.addEventListener("pointerdown", (e) => { if (e.pointerType === "touch") setTouchMode(true); else if (e.pointerType === "mouse") setTouchMode(false); }, true);
  // iOS Safari ignores user-scalable=no: block pinch and double-tap zoom during play.
  document.addEventListener("gesturestart", (e) => e.preventDefault());
  let lastTouchEnd = 0;
  document.addEventListener("touchend", (e) => {
    const now = Date.now();
    if (now - lastTouchEnd < 350 && (mode === "play" || mode === "dead")) e.preventDefault();
    lastTouchEnd = now;
  }, { passive: false });

  setState({ touch: touchMode });
  showMenu();
  setTimeout(cloudSync, 1500); // bring in records made on the account's other devices
  const m = /[#&]s=([\w.-]+)/.exec(location.hash);
  if (m) {
    history.replaceState(null, "", location.pathname + location.search); // a reload goes back to the menu
    playShared(m[1]).catch(() => toast("링크의 막을 읽을 수 없다", true));
  }
  requestAnimationFrame(frame);
}

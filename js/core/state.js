// Central mutable game state (G) + player body + persisted settings.
import { store } from './storage.js';
// Audit3 #25: single quality control. G.S.qual (0 light / 1 balanced /
// 2 high) is the ONLY quality setting; the duplicate sQual row in
// index.html must be removed, keeping one select bound to setQuality().
export const QUALITY = [ // audit2 #16: real quality profiles
  { parts: 0.35, fog: 0, shadows: 0, rays: 0, glow: 0.4 },
  { parts: 0.7, fog: 0.6, shadows: 1, rays: 1, glow: 0.75 },
  { parts: 1, fog: 1, shadows: 1, rays: 1, glow: 1 },
];
function loadSettings() {
  const d = { music: 65, sfx: 85, shake: true, haptics: true, parts: 2, touch: 'auto', qual: 1,
    btnSize: 100, btnOp: 92, reduced: false, contrast: false, textScale: 100,
    colorblind: false, dmgNumbers: true, subtitles: true, stickSens: 100,
    difficulty: 1, remap: {}, deadzone: 22, // deadzone: gamepad % (audit4 a11y)
    master: 92, ambience: 70, dialogue: 90, ui: 80, muted: false,
    hudScale: 100, hudMode: 'full', touchPreset: 'classic' }; // v8.1 audit6
  const s = store.getJSON('wd-set', {});
  if (s && typeof s === 'object') for (const k in d)
    if (typeof s[k] === typeof d[k]) d[k] = s[k];
  d.btnSize = Math.min(130, Math.max(70, +d.btnSize || 100));
  d.btnOp = Math.min(100, Math.max(40, +d.btnOp || 92));
  d.qual = Math.min(2, Math.max(0, d.qual | 0));
  d.difficulty = Math.min(3, Math.max(0, d.difficulty | 0));
  d.parts = Math.min(2, Math.max(0, d.parts | 0));
  d.textScale = Math.min(140, Math.max(80, +d.textScale || 100));
  d.deadzone = Math.min(50, Math.max(5, +d.deadzone || 22));
  d.stickSens = Math.min(160, Math.max(50, +d.stickSens || 100));
  return d;
}
// Language (Martin rule): default English; Persian in settings. First run
// detects the browser language (fa* -> Persian, else English); a settings
// choice persists in 'wd-lang' and always wins over detection.
export function detectLang(stored, navLang) {
  if (stored === 'fa' || stored === 'en') return stored;
  return /^fa\b/i.test(String(navLang || '')) ? 'fa' : 'en';
}
export const VERSION = '8.3'; // single source: menu badge, SW cache, docs
// Reduced motion (audit9 #90/#113): the setting OR the OS preference.
// Every animation/particle/camera/flash consumer gates on this.
export const reducedMotion = () => !!G.S?.reduced ||
  (typeof matchMedia === 'function' &&
   matchMedia('(prefers-reduced-motion: reduce)').matches);
export const G = {
  state: 'menu', time: 0, playTime: 0, deaths: 0, trauma: 0, hitstop: 0,
  cam: { x: 0, y: 0 }, firstKill: false, particles: [], projectiles: [],
  floaters: [], snow: [], enemies: [], boss: null, wounded: null,
  bossDead: false, combatT: 0,
  lang: detectLang(store.get('wd-lang'),
    typeof navigator !== 'undefined' ? navigator.language : ''),
  keys: {}, touchK: {}, pressed: {}, stickX: 0, stickY: 0, stickJump: false,
  S: loadSettings(), ui: { show: () => {} },
  region: 'frostfall', regionData: null, loading: false,
  progress: null, echo: null, tutorial: 0, debug: false,
  lastInput: 'keys', // 'keys' | 'touch' | 'pad' — tutorial/prompt modality
  slot: Math.min(2, Math.max(0, parseInt(store.get('wd-slot'), 10) || 0)),
};
export const P = { x: 170, y: 276, vx: 0, vy: 0, dir: 1, hp: 100, maxhp: 100,
  st: 100, maxSt: 100, posture: 100, mor: 0, souls: 0, flasks: 3, maxFlasks: 3,
  onG: false, wall: 0, coyote: 0, jbuf: 0, atkBuf: 0, rollBuf: 0, healBuf: 0,
  intBuf: 0, atkT: undefined, atkKind: null, combo: 0, comboT: 0,
  chargeT: undefined, counterT: 0, rollT: undefined, rollCD: 0, ifr: 0,
  hurt: 0, anim: 0, runPh: 0, stepSide: 0, spawn: 170, spawnRegion: 'frostfall',
  safeX: 170, dead: 0, deadT: 0, block: 0, blockT: 0, healT: 0, landT: 0,
  landV: 0, jumpCut: false, hitSet: new Set(), status: {}, noise: 0,
  dashT: undefined, dashCD: 0, dashDir: 1, airDashes: 0, dashBuf: 0 };
// audit2 #3: one place clears every transient combat/movement timer.
export function resetPlayerTransientState(policy = 'respawn') {
  P.vx = 0; P.vy = 0; P.jbuf = 0; P.atkBuf = 0; P.rollBuf = 0; P.healBuf = 0;
  P.intBuf = 0; P.dashBuf = 0; P.atkT = undefined; P.atkKind = null; P.combo = 0; P.comboT = 0;
  P.chargeT = undefined; P.counterT = 0; P.rollT = undefined; P.rollCD = 0;
  P.hurt = 0; P.block = 0; P.blockT = 0; P.healT = 0; P.landT = 0; P.landV = 0;
  P.coyote = 0; P.wall = 0; P.jumpCut = false; P.hitSet.clear(); P._pd = false;
  P.dashT = undefined; P.dashCD = 0; P.airDashes = 0;
  if (policy !== 'continue') { P.dead = 0; P.deadT = 0; P.ifr = policy === 'new' ? 0 : 1.2; }
  if (policy === 'new') { P.status = {}; P.posture = 100; }
}

export function setQuality(q) {
  G.S.qual = Math.min(2, Math.max(0, q | 0));
  return QUALITY[G.S.qual];
}
export const qualityProfile = () => QUALITY[G.S.qual] || QUALITY[1];
export function setActiveSlotState(slot) {
  G.slot = Math.min(2, Math.max(0, slot | 0));
  store.set('wd-slot', String(G.slot));
  return G.slot;
}

// Audit4 #18: debug tools (window.WD, advanceTime, ` overlay) exist only
// with ?debug=1 or on localhost — never in the release build on Pages.
export function detectDebug(search = '', hostname = '') {
  try {
    if (new URLSearchParams(search).get('debug') === '1') return true;
  } catch (e) {}
  return ['localhost', '127.0.0.1', '::1', '[::1]'].includes(hostname);
}
export const DEBUG = typeof location !== 'undefined'
  ? detectDebug(location.search, location.hostname) : false;

// Audit4 #15: real loading stages. Progress is completed/total measured
// steps only — no invented percentages, no artificial wait. main.js calls
// begin(label) before each awaited step and done() after it resolves.
export function createLoadStages(labels) {
  const total = labels.length; let doneCount = 0;
  return {
    total,
    get doneCount() { return doneCount; },
    get pct() { return total ? Math.round(doneCount / total * 100) : 100; },
    begin(i) { return { label: labels[i], pct: this.pct, stage: i + 1, total }; },
    done() { doneCount = Math.min(total, doneCount + 1);
      return { pct: this.pct, doneCount, total }; },
  };
}

// Frame pacing metrics (audit4 engineering): ring of frame durations ->
// avg / p95 / worst / long-frame count. Pure; loop.js can feed it rAF dt
// and expose it under DEBUG for lag reports (Martin: "still lag").
export function createFramePacing(capacity = 240, longMs = 25) {
  const buf = [];
  return {
    push(ms) { if (Number.isFinite(ms) && ms > 0) {
      buf.push(ms); if (buf.length > capacity) buf.shift(); } },
    get size() { return buf.length; },
    stats() {
      if (!buf.length) return { n: 0, avgMs: 0, p95Ms: 0, maxMs: 0,
        longFrames: 0, fps: 0 };
      const sorted = [...buf].sort((a, b) => a - b);
      const avg = buf.reduce((a, b) => a + b, 0) / buf.length;
      return { n: buf.length, avgMs: +avg.toFixed(2),
        p95Ms: +sorted[Math.min(sorted.length - 1,
          Math.floor(sorted.length * 0.95))].toFixed(2),
        maxMs: +sorted[sorted.length - 1].toFixed(2),
        longFrames: buf.filter(ms => ms > longMs).length,
        fps: avg > 0 ? +(1000 / avg).toFixed(1) : 0 };
    },
    reset() { buf.length = 0; },
  };
}

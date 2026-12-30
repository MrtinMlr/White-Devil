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
  const d = { music: 65, sfx: 85, shake: true, parts: 2, touch: 'auto', qual: 1,
    btnSize: 100, btnOp: 92, reduced: false, contrast: false, textScale: 100,
    difficulty: 1, remap: {} };
  const s = store.getJSON('wd-set', {});
  if (s && typeof s === 'object') for (const k in d)
    if (typeof s[k] === typeof d[k]) d[k] = s[k];
  d.btnSize = Math.min(130, Math.max(70, +d.btnSize || 100));
  d.btnOp = Math.min(100, Math.max(40, +d.btnOp || 92));
  d.qual = Math.min(2, Math.max(0, d.qual | 0));
  d.difficulty = Math.min(2, Math.max(0, d.difficulty | 0));
  d.parts = Math.min(2, Math.max(0, d.parts | 0));
  d.textScale = Math.min(140, Math.max(80, +d.textScale || 100));
  return d;
}
// Language (Martin rule): default English; Persian in settings. First run
// detects the browser language (fa* -> Persian, else English); a settings
// choice persists in 'wd-lang' and always wins over detection.
export function detectLang(stored, navLang) {
  if (stored === 'fa' || stored === 'en') return stored;
  return /^fa\b/i.test(String(navLang || '')) ? 'fa' : 'en';
}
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

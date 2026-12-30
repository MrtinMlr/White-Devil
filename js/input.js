import { G, P, DEBUG } from './core/state.js';
import { $, clamp } from './core/utils.js';
import { audio } from './audio.js';
import { toggleFS, isPortraitBlocked } from './core/viewport.js';
import { T } from './world/level.js';
// Action abstraction: keyboard + touch + analog stick + gamepad (audit2 #4,#5,#21,#22).
export const ACTIONS = { left: ['arrowleft', 'a'], right: ['arrowright', 'd'],
  down: ['arrowdown', 's'], jump: [' ', 'arrowup', 'w'], attack: ['j', 'z'],
  roll: ['k', 'x', 'shift'], block: ['l', 'c'], heal: ['q'], interact: ['e'],
  map: ['m', 'tab'], bag: ['i', 'b'], skills: ['u'], weapon: ['r'],
  dash: ['v'], // Shadow Dash (audit3 #10); F=fullscreen, R=weapon cycle
  skill: ['g'], stance: ['t'] }; // G weapon skill (focus), T longsword stance
const pointerSets = new Map(); let stickId = null;
export function releaseAll() { // audit2 #4: pointers, joystick, buffers, keys
  G.keys = {}; G.touchK = {}; G.pressed = {}; G.stickX = 0; G.stickY = 0;
  G.stickJump = false; pointerSets.forEach(s => s.clear()); stickId = null;
  P.jbuf = P.atkBuf = P.rollBuf = P.healBuf = P.intBuf = P.dashBuf = 0;
  P.skillBuf = P.stanceBuf = 0;
  document.querySelectorAll('.tbtn.held').forEach(b => b.classList.remove('held'));
  const knob = $('knob'); if (knob) knob.style.transform = 'translate(-50%,-50%)';
}
export const clearInputs = releaseAll;
function keysFor(a) { const r = G.S.remap && G.S.remap[a];
  return r ? [r, ...ACTIONS[a]] : ACTIONS[a]; }
// Full remapping (audit9 #108): every action remappable; a key already
// bound (default or remapped) to another action is a conflict.
export function remapConflict(action, key) {
  const k = String(key || '').toLowerCase();
  if (!k || k === 'escape') return 'reserved';
  for (const [a, keys] of Object.entries(ACTIONS)) {
    if (a === action) continue;
    if (keys.includes(k) || G.S.remap?.[a] === k) return a;
  }
  return null;
}
export function setRemap(action, key) {
  const conflict = remapConflict(action, key);
  if (conflict) return { ok: false, conflict };
  G.S.remap = { ...(G.S.remap || {}),
    [action]: String(key).toLowerCase() };
  return { ok: true };
}
export function initInput() {
  addEventListener('keydown', e => {
    // Tab is the map key ONLY in play (audit9 #89): in menus it must
    // keep its native focus role. Arrows/space scroll-guard in play;
    // in menus arrows drive nav (menu.js) and space activates buttons.
    if (G.state === 'play' &&
        ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', ' ', 'Tab']
          .includes(e.key)) e.preventDefault();
    else if (e.key.startsWith('Arrow') &&
        !/INPUT|SELECT|TEXTAREA/.test(document.activeElement?.tagName || ''))
      e.preventDefault();
    const k = e.key.toLowerCase(); if (e.repeat) return;
    G.lastInput = 'keys';
    if (G.ui.captureKey) { G.ui.captureKey(k); return; }
    if (!G.keys[k]) G.pressed[k] = true; G.keys[k] = true;
    if (k === 'f') toggleFS(); // fullscreen+landscape from any screen
    if (k === '`' && DEBUG) G.debug = !G.debug; // audit4 #18
    if (k === 'escape') {
      // Esc closes the open panel back to where it came from (#107),
      // never jumps panel -> gameplay.
      if (G.ui.panelOpen) G.ui.closePanel?.();
      else if (G.state === 'play') G.ui.pause?.();
      else if (G.state === 'pause') G.ui.resume?.();
      else G.ui.back?.(); }
    if (G.state === 'play') { if (actPressed('map')) G.ui.openPanel?.('map');
      if (actPressed('bag')) G.ui.openPanel?.('bag');
      if (actPressed('skills')) G.ui.openPanel?.('skills');
      if (actPressed('weapon')) G.ui.cycleWeapon?.(); }
  });
  addEventListener('keyup', e => G.keys[e.key.toLowerCase()] = false);
  addEventListener('blur', releaseAll);
  addEventListener('gamepaddisconnected', resetPadInputs); // audit4 #9
  document.addEventListener('visibilitychange', () => { // audit2 #21
    if (document.hidden) { releaseAll(); if (G.state === 'play') G.ui.pause?.(); } });
  document.querySelectorAll('.tbtn').forEach(b => { const k = b.dataset.k;
    const pointers = new Set(); pointerSets.set(k, pointers);
    const on = e => { e.preventDefault(); audio(); G.lastInput = 'touch';
      try { b.setPointerCapture(e.pointerId); } catch (err) {}
      if (pointers.size === 0 && !G.touchK[k]) G.pressed[k] = true;
      pointers.add(e.pointerId); G.touchK[k] = true; b.classList.add('held'); };
    const off = e => { e.preventDefault(); pointers.delete(e.pointerId);
      if (pointers.size === 0) { G.touchK[k] = false; b.classList.remove('held'); } };
    b.addEventListener('pointerdown', on);
    b.addEventListener('pointerup', off);
    b.addEventListener('pointercancel', off);
    b.addEventListener('lostpointercapture', off); // audit2 #5
    b.addEventListener('contextmenu', e => e.preventDefault()); });
  (function stick() { const el = $('stick'), knob = $('knob'); if (!el) return;
    const set = e => { const r = el.getBoundingClientRect(),
        cx = r.left + r.width / 2, cy = r.top + r.height / 2;
      const sens = (G.S.stickSens ?? 100) / 100; // audit9 stick setting
      let dx = (e.clientX - cx) / (r.width / 2) * sens,
          dy = (e.clientY - cy) / (r.height / 2) * sens;
      const m = Math.hypot(dx, dy); if (m > 1) { dx /= m; dy /= m; }
      const dz = v => Math.abs(v) < .14 ? 0
        : Math.sign(v) * Math.min(1, (Math.abs(v) - .14) / .86);
      G.stickX = dz(dx); G.stickY = Math.abs(dy) < .2 ? 0 : dy;
      if (dy < -.62 && !G.stickJump) { G.pressed.jump = true; G.stickJump = true; }
      if (dy > -.3) G.stickJump = false;
      knob.style.transform = `translate(calc(-50% + ${dx * 36}px),calc(-50% + ${dy * 36}px))`; };
    el.addEventListener('pointerdown', e => { e.preventDefault(); audio();
      G.lastInput = 'touch'; stickId = e.pointerId;
      try { el.setPointerCapture(stickId); } catch (err) {} set(e); });
    el.addEventListener('pointermove', e => { if (e.pointerId === stickId) set(e); });
    const end = e => { if (e.pointerId !== stickId) return; stickId = null;
      G.stickX = 0; G.stickY = 0; G.stickJump = false;
      knob.style.transform = 'translate(-50%,-50%)'; };
    el.addEventListener('pointerup', end); el.addEventListener('pointercancel', end);
    el.addEventListener('lostpointercapture', end); })();
}
// Deadzone (audit4 a11y): G.S.deadzone is a persisted % (5..50, state.js);
// rescale so full deflection still reaches 1 past the dead zone.
export const applyDeadzone = (v, dz) => {
  const d = Math.min(0.9, Math.max(0, +dz || 0)), a = Math.abs(+v || 0);
  return a <= d ? 0 : Math.sign(v) * Math.min(1, (a - d) / (1 - d));
};
export const padDeadzone = () => (G.S.deadzone ?? 22) / 100;
// Gamepad (audit2 #22): polled each latch, mapped onto the same actions.
const PAD = { jump: 0, roll: 1, attack: 2, heal: 3, block: 4, interact: 5,
  dash: 6, skill: 7, map: 8, pause: 9, stance: 11 }; // RT skill, R3 stance
let padPrev = {}, padIndex = null, padAxis = false;
// Audit4 #9: disconnect must release ONLY pad-owned inputs. Keyboard keys
// (G.keys) and touch pointers on the same action stay held; a touch stick
// keeps owning stickX/Y. Before this, unplugging mid-hold left touchK and
// stickX stuck forever because pollPad early-returned with no gamepad.
export function resetPadInputs() {
  for (const a of Object.keys(PAD))
    if (!(pointerSets.get(a)?.size > 0)) G.touchK[a] = false;
  padPrev = {}; padIndex = null;
  if (!stickId) { G.stickX = 0; G.stickY = 0; } // touch stick keeps its axis
  padAxis = false;
}
// audit7 gamepad state gating. The pad is a gameplay device, not a menu
// remote: pause toggles ONLY play<->pause (never resumes out of menu /
// portrait / dialogue / choice / story / over / end into play), map
// opens ONLY from play, gameplay buttons/axes are live ONLY in play,
// and the portrait gate blocks the pad entirely. padPrev still tracks
// physical buttons while gated, so a button held through the gate or a
// state change never fires as a fresh press on the other side.
export function padGate(state, portraitBlocked) {
  if (portraitBlocked || state === 'portrait')
    return { blocked: true, pause: null, map: false, gameplay: false,
      menu: false };
  return { blocked: false,
    pause: state === 'play' ? 'pause' : state === 'pause' ? 'resume' : null,
    map: state === 'play', gameplay: state === 'play',
    // audit9 #89: the pad is a menu remote too — Start from main menu.
    menu: state !== 'play' };
}
let padNavPrev = {}, padNavAt = 0;
// D-pad + left-stick menu navigation with edge + repeat (audit9 #89).
function pollPadMenu(gp, ax, ay) {
  const btn = i => !!gp.buttons[i]?.pressed;
  const dirs = { up: btn(12) || ay < -0.55, down: btn(13) || ay > 0.55,
    left: btn(14) || ax < -0.55, right: btn(15) || ax > 0.55 };
  const now = (typeof performance !== 'undefined'
    ? performance.now() : Date.now());
  for (const [d, down] of Object.entries(dirs)) {
    if (down && (!padNavPrev[d] || now - padNavAt > 220)) {
      padNavAt = now; G.lastInput = 'pad';
      G.ui.navMove?.(d === 'left' ? -1 : d === 'right' ? 1 : 0,
        d === 'up' ? -1 : d === 'down' ? 1 : 0);
    }
    padNavPrev[d] = down;
  }
}
export function pollPadWith(gp, opts = {}) {
  if (!gp) { if (padIndex !== null) resetPadInputs(); return; }
  if (padIndex !== null && gp.index !== padIndex) resetPadInputs();
  padIndex = gp.index;
  const gate = padGate(opts.state ?? G.state,
    opts.portraitBlocked ?? isPortraitBlocked());
  const dz = padDeadzone();
  const ax = applyDeadzone(gp.axes?.[0] || 0, dz);
  const ay = applyDeadzone(gp.axes?.[1] || 0, Math.max(dz, 0.3));
  const dpad = (gp.buttons[15]?.pressed ? 1 : 0) -
    (gp.buttons[14]?.pressed ? 1 : 0);
  if (!stickId) { // touch stick owns the axis while a finger is down
    if (gate.gameplay) { G.stickX = dpad || ax; G.stickY = ay; padAxis = true; }
    else if (padAxis) { G.stickX = 0; G.stickY = 0; padAxis = false; } }
  if (gate.menu) pollPadMenu(gp, ax, ay);
  for (const [a, i] of Object.entries(PAD)) {
    const down = !!(gp.buttons[i] && gp.buttons[i].pressed);
    if (down && !padPrev[a] && !gate.blocked) { G.lastInput = 'pad';
      if (a === 'pause') { if (gate.pause === 'pause') G.ui.pause?.();
        else if (gate.pause === 'resume') G.ui.resume?.();
        else if (gate.menu) G.ui.navConfirm?.(); } // Start confirms
      else if (a === 'map') { if (gate.map) G.ui.openPanel?.('map');
        else if (gate.menu) G.ui.navStart?.(); } // Select starts (#107)
      else if (gate.menu && a === 'jump') G.ui.navConfirm?.(); // A
      else if (gate.menu && a === 'roll') G.ui.navBack?.(); // B
      else if (gate.gameplay) G.pressed[a] = true; }
    if (a !== 'pause' && a !== 'map')
      G.touchK[a] = (gate.gameplay && down) ||
        pointerSets.get(a)?.size > 0;
    padPrev[a] = down; }
}
function pollPad() { let gp = null;
  try { gp = [...navigator.getGamepads()].find(Boolean); } catch (e) {}
  pollPadWith(gp);
}
export const actHeld = a => keysFor(a).some(k => G.keys[k]) || !!G.touchK[a];
export const actPressed = a => keysFor(a).some(k => G.pressed[k]) || !!G.pressed[a];
export const moveAxis = () => clamp((actHeld('left') ? -1 : 0) + (actHeld('right') ? 1 : 0) + G.stickX, -1, 1);
export const downHeld = () => actHeld('down') || G.stickY > 0.55;
// Heavy/plunge need a deliberate down (audit9 #30): a light stick tilt
// while attacking in air is an air attack, not an accidental plunge.
export const downStrong = () => actHeld('down') || G.stickY > 0.75;
export function latchInputs() { pollPad();
  if (actPressed('jump')) P.jbuf = T.buffer;
  if (actPressed('attack')) P.atkBuf = 0.30; // must outlive startup+active to reach cancel.at
  if (actPressed('roll')) P.rollBuf = 0.25; // audit9 #13 panic-roll buffer
  if (actPressed('heal')) P.healBuf = 0.14;
  if (actPressed('interact')) P.intBuf = 0.14;
  if (actPressed('dash')) P.dashBuf = 0.14;
  if (actPressed('skill')) P.skillBuf = 0.45; // reaches heavy cancel.at
  if (actPressed('stance')) P.stanceBuf = 0.25;
  G.pressed = {}; }

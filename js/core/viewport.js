import { W, H, $ } from './utils.js';
import { G } from './state.js';
import { snapCanvasScale } from '../systems/progression.js';
import { setPaused as setAudioPaused } from '../audio.js';
// Canvas fitting, portrait gate, fullscreen + landscape (v8.1).
//
// Martin's order (audit6): the game must NOT run in portrait on mobile.
// Landscape only. In portrait a full-screen rotate page is shown with one
// button that goes fullscreen and locks landscape; gameplay stays frozen
// until the device is landscape again, then it resumes by itself.
//
// Detection: coarse primary pointer (touch) AND portrait aspect. A narrow
// desktop window (fine pointer) is never blocked, however tall it is; a
// touch laptop whose primary pointer is the trackpad is fine too. Aspect
// (not screen.orientation) decides, so split-screen portrait windows on a
// landscape phone are gated as well — the game area is what matters.
//
// Freeze mechanics (loop.js only simulates in 'menu'/'play'):
//  * 'play'  -> G.ui.pause() (real pause panel behind the overlay); on
//               return to landscape we auto-resume ONLY if we paused it.
//               A pause the player chose themselves stays paused.
//  * 'menu'  -> state becomes 'portrait' (ambient snow only, no update);
//               restored to 'menu' on landscape. If loading finished
//               behind the gate, the menu is shown on return.
//  * other states (pause/choice/dialogue/story/over/end) already do not
//    simulate; the overlay simply covers them.
//  * audio context is suspended for the whole gate (setPaused), held
//    inputs are cleared, and a 400ms watchdog re-freezes anything that
//    starts behind the overlay (async startGame finishing, story OK,
//    keyboard resume) so portrait can never run gameplay.
// There is deliberately no "continue anyway" skip any more.
export function fit() {
  const vw = window.visualViewport?.width || innerWidth;
  const vh = window.visualViewport?.height || innerHeight;
  // Integer scale snap (audit9 #34): no 1px/2px column shimmer.
  // Only snap when it costs <12% of the fit; else keep the exact fit
  // (small windows would otherwise shrink to a postage stamp).
  const raw = Math.min(vw / W, vh / H);
  const snapped = snapCanvasScale(raw);
  const s = snapped / raw > 0.88 ? snapped : raw;
  cv.style.width = Math.floor(W * s) + 'px';
  cv.style.height = Math.floor(H * s) + 'px';
  const st = $('stage');
  st.style.width = cv.style.width; st.style.height = cv.style.height;
  // HUD scales with the stage (audit9 #93): 640px stage = 1, clamped so
  // a 4K monitor gets a readable HUD and a small phone keeps its size.
  const uiScale = Math.min(2.2, Math.max(0.85, (W * s) / 640));
  st.style.setProperty('--uiScale', uiScale.toFixed(3));
  document.documentElement.style.setProperty('--uiScale',
    uiScale.toFixed(3));
}
let wantFullscreen = false;    // player asked for fullscreen at least once
let lostWhileAway = false;     // fullscreen dropped while tab was hidden
let blocked = false;           // portrait gate currently up
let autoPausedPlay = false;    // we paused 'play' for the gate -> auto-resume
let frozeMenu = false;         // we moved 'menu' -> 'portrait' for the gate
const isFS = () => !!(document.fullscreenElement ||
  document.webkitFullscreenElement);
const isPortrait = () => innerHeight > innerWidth;
// any-pointer:coarse (audit8 P0): touch laptops / foldables whose
// PRIMARY pointer is fine still have a coarse pointer to gate on.
const coarse = () => matchMedia('(any-pointer:coarse)').matches;
export const coarsePointer = coarse;
export const fullscreenSupported = () =>
  !!(document.documentElement.requestFullscreen ||
     document.documentElement.webkitRequestFullscreen);
export const isPortraitBlocked = () => blocked;
const gateWanted = () => coarse() && isPortrait();

function clearHeldInputs() {
  G.keys = {}; G.touchK = {}; G.pressed = {};
  G.stickX = 0; G.stickY = 0; G.stickJump = false;
  document.querySelectorAll('.tbtn.held')
    .forEach(b => b.classList.remove('held'));
}
// Freeze whatever is running. Safe to call repeatedly while blocked.
function freezeForGate() {
  if (G.state === 'play') {
    autoPausedPlay = true;
    clearHeldInputs();
    G.ui.pause?.();            // -> state 'pause', pause panel (covered)
    if (G.state === 'play') G.state = 'pause'; // stub UI safety net
  } else if (G.state === 'menu') {
    frozeMenu = true;
    G.state = 'portrait';      // loop: ambient only, no menu update
  }
}
function enterGate() {
  blocked = true;
  document.body.classList.add('portrait-blocked');
  $('rotate')?.classList.add('on');
  fsPill(false);               // the gate itself is the prompt now
  clearHeldInputs();
  freezeForGate();
  try { setAudioPaused(true); } catch (e) {}
}
function exitGate() {
  blocked = false;
  document.body.classList.remove('portrait-blocked');
  $('rotate')?.classList.remove('on');
  try { setAudioPaused(false); } catch (e) {}
  if (frozeMenu && G.state === 'portrait') {
    G.state = 'menu';
    // Loading may have finished behind the gate without showing the menu
    // (main.js only shows it from state 'menu'); surface it now. Any other
    // open panel (settings etc.) is left exactly as the player left it.
    const loading = $('loading');
    if (loading && !loading.classList.contains('hidden'))
      G.ui.show?.('menu');
  }
  frozeMenu = false;
  if (autoPausedPlay && G.state === 'pause') G.ui.resume?.();
  autoPausedPlay = false;
  // Fullscreen restore prompt: they had fullscreen (or asked for it) and
  // the rotation/backgrounding dropped it — one tap brings it back.
  if (wantFullscreen && !isFS() && coarse()) fsPill(true);
  fit();
}
export function checkRotate() {
  const want = gateWanted();
  if (want && !blocked) enterGate();
  else if (!want && blocked) exitGate();
  else if (want && blocked) freezeForGate(); // watchdog re-freeze
  syncRotateLang();
  return blocked;
}
function syncRotateLang() {
  const fa = document.documentElement.lang === 'fa';
  document.querySelectorAll('#rotate [data-en]').forEach(el => {
    const txt = fa ? el.dataset.fa : el.dataset.en;
    if (txt && el.textContent !== txt) el.textContent = txt;
  });
}
function rotateHint(key) {
  const el = $('rotateHint'); if (!el) return;
  const msgs = {
    manual: ['This browser cannot lock rotation — turn the device sideways and the game will resume.',
      'این مرورگر نمی‌تواند چرخش را قفل کند — گوشی را بچرخانید تا بازی ادامه پیدا کند.'],
    failed: ['Fullscreen was refused. Turn the device sideways to play.',
      'تمام‌صفحه پذیرفته نشد. برای بازی گوشی را افقی کنید.'],
  };
  const m = msgs[key]; if (!m) return;
  el.dataset.en = m[0]; el.dataset.fa = m[1];
  el.textContent = document.documentElement.lang === 'fa' ? m[1] : m[0];
  el.classList.add('on');
}
function fsPill(show) {
  const el = $('fsRestore'); if (!el) return;
  el.classList.toggle('on', !!show && !blocked);
  const fa = document.documentElement.lang === 'fa';
  const label = el.querySelector('span');
  if (label) label.textContent = fa
    ? 'بازگشت به تمام‌صفحهٔ افقی' : 'Back to fullscreen landscape';
}
function syncFsButton() {
  const b = $('fsBtn'); if (!b) return;
  const fa = document.documentElement.lang === 'fa';
  // iPhone Safari has no element fullscreen (audit9 #105): relabel
  // honestly instead of promising a button that always refuses.
  if (!fullscreenSupported()) {
    b.textContent = fa ? 'گوشی را بچرخان' : 'Rotate phone';
    b.setAttribute('aria-pressed', 'false');
    const rb = $('rotateBtn');
    if (rb) rb.textContent = fa ? 'گوشی را افقی بچرخانید'
      : 'Turn your phone sideways';
    return;
  }
  b.textContent = isFS() ? (fa ? 'خروج' : 'Exit') : (fa ? 'ورود' : 'Enter');
  b.setAttribute('aria-pressed', String(isFS()));
}
// Fullscreen THEN landscape lock — never the reverse, never portrait.
// Fallbacks: plain requestFullscreen (Safari/no-options), webkit prefix,
// and if the lock is refused the rotate page explains the manual turn.
export async function enterFullscreenLandscape() {
  wantFullscreen = true;
  const el = document.documentElement;
  try {
    if (!isFS()) {
      if (el.requestFullscreen) {
        try { await el.requestFullscreen({ navigationUI: 'hide' }); }
        catch (e) { await el.requestFullscreen(); }
      } else if (el.webkitRequestFullscreen) {
        el.webkitRequestFullscreen();
      }
    }
  } catch (e) { /* refused (no gesture): caller shows the pill/hint */ }
  let locked = false;
  if (isFS()) {
    try { await screen.orientation.lock('landscape'); locked = true; }
    catch (e) { /* iOS / refused: manual turn, gate stays up meanwhile */ }
  }
  setTimeout(() => { fit(); checkRotate(); syncFsButton(); }, 120);
  setTimeout(() => { fit(); checkRotate(); }, 420);
  if (blocked && !locked) rotateHint(isFS() ? 'manual' : 'failed');
  return isFS();
}
export async function exitFullscreen() {
  wantFullscreen = false; lostWhileAway = false; fsPill(false);
  try { screen.orientation.unlock?.(); } catch (e) {}
  try {
    if (document.exitFullscreen) await document.exitFullscreen();
    else if (document.webkitExitFullscreen) document.webkitExitFullscreen();
  } catch (e) {}
  setTimeout(() => { fit(); checkRotate(); syncFsButton(); }, 120);
}
export function toggleFS() {
  if (isFS()) exitFullscreen();
  else enterFullscreenLandscape();
}
// Return-from-background handling: the platform drops fullscreen and the
// orientation lock while away. Try to restore both; a gesture-less
// re-enter is usually refused, so surface the one-tap pill. If we came
// back portrait on touch, the gate is already up (checkRotate first).
async function restoreOnReturn() {
  fit(); checkRotate(); syncFsButton();
  if (blocked || !wantFullscreen) return;
  if (isFS()) {
    if (isPortrait() && coarse()) {
      try { await screen.orientation.lock('landscape'); } catch (e) {}
      setTimeout(() => { fit(); checkRotate(); }, 200);
    }
    fsPill(false); return;
  }
  if (lostWhileAway || coarse()) {
    const ok = await enterFullscreenLandscape();
    fsPill(!ok);
    checkRotate();
  }
  lostWhileAway = false;
}

export function initViewport() {
  addEventListener('resize', () => { fit(); checkRotate(); });
  addEventListener('orientationchange',
    () => setTimeout(() => { fit(); checkRotate(); }, 120));
  if (window.visualViewport) {
    visualViewport.addEventListener('resize', () => { fit(); checkRotate(); });
    visualViewport.addEventListener('scroll', fit);
  }
  const onFsChange = () => {
    if (!isFS() && document.hidden) lostWhileAway = true;
    if (isFS()) fsPill(false);
    setTimeout(() => { fit(); checkRotate(); syncFsButton(); }, 60);
  };
  document.addEventListener('fullscreenchange', onFsChange);
  document.addEventListener('webkitfullscreenchange', onFsChange);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) { if (isFS()) lostWhileAway = true; }
    else restoreOnReturn();
  });
  addEventListener('pagehide', () => { if (isFS()) lostWhileAway = true; });
  addEventListener('pageshow', restoreOnReturn);
  addEventListener('focus', () => { fit(); checkRotate(); });
  // Watchdog: async flows can flip state behind the gate (startGame
  // finishing, story OK, keyboard resume). 400ms is plenty and cheap.
  setInterval(() => { if (blocked) checkRotate(); }, 400);
  const rb = $('rotateBtn');
  if (rb) rb.onclick = () => { enterFullscreenLandscape(); };
  const pill = $('fsRestore');
  if (pill) pill.onclick = async () => {
    const ok = await enterFullscreenLandscape();
    fsPill(!ok); checkRotate();
  };
  const fsb = $('fsBtn');
  if (fsb) fsb.onclick = toggleFS;
  syncFsButton();
  checkRotate();               // gate from the very first frame if portrait
}

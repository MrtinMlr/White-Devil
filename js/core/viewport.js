import { W, H, $ } from './utils.js';
// Canvas fitting, portrait rotate prompt, fullscreen + landscape (v8).
//
// Martin's bugs (audit5): (1) leaving/returning lost fullscreen+landscape,
// (2) the settings fullscreen button turned the phone PORTRAIT,
// (3) settings overflowed portrait and landscape (CSS side, style.css v8).
//
// Root causes fixed here:
//  * toggleFS() used to request fullscreen WITHOUT locking orientation, so
//    on Android Chrome the fullscreen element adopted the device's current
//    (portrait) orientation. Now: requestFullscreen FIRST, then
//    screen.orientation.lock('landscape') — the only order the platform
//    accepts (lock requires fullscreen on most browsers). We never lock
//    portrait, anywhere.
//  * Nothing remembered that the player wanted fullscreen, and nothing
//    listened for the return. Browsers revoke fullscreen when the tab/app
//    is backgrounded and refuse to re-enter without a user gesture, so on
//    return (visibilitychange visible / pageshow / focus) we try an
//    automatic re-enter and, when the platform refuses, show a clear
//    one-tap "return to fullscreen" pill instead of silently staying
//    windowed/portrait. The rotate prompt also re-arms on return.
export function fit() {
  const vw = window.visualViewport?.width || innerWidth;
  const vh = window.visualViewport?.height || innerHeight;
  const s = Math.min(vw / W, vh / H);
  cv.style.width = Math.floor(W * s) + 'px';
  cv.style.height = Math.floor(H * s) + 'px';
  const st = $('stage');
  st.style.width = cv.style.width; st.style.height = cv.style.height;
}
let rotateDismissed = false;   // user tapped "continue like this"
let wantFullscreen = false;    // player asked for fullscreen at least once
let lostWhileAway = false;     // fullscreen dropped while tab was hidden
const isFS = () => !!(document.fullscreenElement ||
  document.webkitFullscreenElement);
const isPortrait = () => innerHeight > innerWidth;
const coarse = () => matchMedia('(pointer:coarse)').matches;

export function checkRotate() {
  // Never cover a menu/panel/settings with the rotate prompt: those screens
  // are fully usable in portrait (v8 responsive cards). The prompt is for
  // actual gameplay only — no panel open and HUD visible.
  const panelOpen = [...document.querySelectorAll('.panel')]
    .some(p => !p.classList.contains('hidden'));
  $('rotate').classList.toggle('on',
    isPortrait() && !rotateDismissed && coarse() && !panelOpen);
}
function fsPill(show) {
  const el = $('fsRestore'); if (!el) return;
  el.classList.toggle('on', !!show);
  const fa = document.documentElement.lang === 'fa';
  const label = el.querySelector('span');
  if (label) label.textContent = fa
    ? 'بازگشت به تمام‌صفحهٔ افقی' : 'Back to fullscreen landscape';
}
function syncFsButton() {
  const b = $('fsBtn'); if (!b) return;
  const fa = document.documentElement.lang === 'fa';
  b.textContent = isFS() ? (fa ? 'خروج' : 'Exit') : (fa ? 'ورود' : 'Enter');
  b.setAttribute('aria-pressed', String(isFS()));
}
// Fullscreen THEN landscape lock — never the reverse, never portrait.
// Fallbacks: plain requestFullscreen (Safari/no-options), webkit prefix,
// and if the lock is refused the rotate prompt explains the manual turn.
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
  } catch (e) { /* refused (no gesture): caller shows the pill */ }
  if (isFS()) {
    try { await screen.orientation.lock('landscape'); } catch (e) {}
  }
  setTimeout(() => { fit(); checkRotate(); syncFsButton(); }, 120);
  setTimeout(() => { fit(); checkRotate(); }, 420);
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
// re-enter is usually refused, so surface the one-tap pill (and re-arm
// the rotate prompt if we came back portrait in gameplay).
async function restoreOnReturn() {
  fit(); checkRotate(); syncFsButton();
  if (!wantFullscreen) return;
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
    if (!ok) rotateDismissed = false; // prompt may guide the manual turn
    checkRotate();
  }
  lostWhileAway = false;
}

export function initViewport() {
  addEventListener('resize', () => { fit(); checkRotate(); });
  addEventListener('orientationchange',
    () => setTimeout(() => { fit(); checkRotate(); }, 120));
  if (window.visualViewport) {
    visualViewport.addEventListener('resize', fit);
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
  $('rotateBtn').onclick = () => {
    rotateDismissed = false; // keep guarding until truly landscape
    $('rotate').classList.remove('on');
    enterFullscreenLandscape().then(ok => { if (!ok) checkRotate(); });
  };
  $('rotateSkip').onclick = () => {
    rotateDismissed = true; $('rotate').classList.remove('on'); fit();
  };
  const pill = $('fsRestore');
  if (pill) pill.onclick = async () => {
    const ok = await enterFullscreenLandscape();
    fsPill(!ok); checkRotate();
  };
  $('fsBtn').onclick = toggleFS;
  syncFsButton();
}

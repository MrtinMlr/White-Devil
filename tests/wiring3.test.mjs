// White Devil v8.3 PASS 3 wiring tests (audit9 items 89-116):
// UI/UX/mobile/a11y/publishing surface. Run: node tests/wiring3.test.mjs
import assert from 'node:assert';
import { readFileSync, existsSync } from 'node:fs';
let pass = 0;
const t = (name, fn) => { try { fn(); pass++; console.log('ok', name); }
  catch (e) { console.error('FAIL', name, e.message); process.exitCode = 1; } };

globalThis.localStorage = { _m: new Map(),
  getItem(k) { return this._m.get(k) ?? null; },
  setItem(k, v) { this._m.set(k, String(v)); },
  removeItem(k) { this._m.delete(k); },
  get length() { return this._m.size; },
  key(i) { return [...this._m.keys()][i] ?? null; } };

const state = await import('../js/core/state.js');
const { G, P } = state;
const i18n = await import('../js/core/i18n.js');
const input = await import('../js/input.js');
const save = await import('../js/systems/save.js');
const level = await import('../js/world/level.js');
const root = new URL('..', import.meta.url).pathname;
const read = p => readFileSync(root + p, 'utf8');

t('version single source is 8.3 everywhere', () => {
  assert.equal(state.VERSION, '8.3');
  assert.ok(read('sw.js').includes("VERSION = '8.3'"));
  assert.ok(read('index.html').includes('v8.3 · FULL'));
  assert.ok(read('README.md').includes('v8.3'));
});

t('remap: full actions, conflict detection, reserved Esc', () => {
  G.S.remap = {};
  assert.ok(input.setRemap('jump', 'h').ok);
  assert.equal(G.S.remap.jump, 'h');
  // 'j' is attack's default: conflict names the owner
  assert.equal(input.remapConflict('roll', 'j'), 'attack');
  assert.equal(input.setRemap('roll', 'j').ok, false);
  // remapped key conflicts too
  assert.equal(input.remapConflict('roll', 'h'), 'jump');
  assert.equal(input.remapConflict('roll', 'escape'), 'reserved');
  G.S.remap = {};
});

t('i18n: faDigits, region single source, status labels', () => {
  assert.equal(i18n.faDigits(123, 'fa'), '۱۲۳');
  assert.equal(i18n.faDigits(123, 'en'), '123');
  assert.equal(i18n.regionName('ashen', 'fa'), 'دژ خاکستر');
  assert.equal(i18n.regionName('ashen', 'en'), 'Ashen Fortress');
  for (const k of ['bleed', 'frost', 'burn', 'curse']) {
    assert.ok(i18n.STATUS_LABELS[k].fa && i18n.STATUS_LABELS[k].icon, k);
  }
  // menu no longer carries its own divergent Ashen name
  assert.ok(!read('js/ui/menu.js').includes('قلعه خاکستر'));
});

t('tutorial text per modality (touch/pad have no Space/J)', () => {
  const jump = level.TUTORIAL_STEPS.find(s => s.id === 'jump');
  assert.ok(!level.tutorialText(jump, 'en', 'touch').includes('Space'));
  assert.ok(level.tutorialText(jump, 'en', 'pad').includes('A'));
  assert.ok(level.tutorialText(jump, 'en', 'keys').includes('Space'));
  const atk = level.TUTORIAL_STEPS.find(s => s.id === 'attack');
  assert.ok(!level.tutorialText(atk, 'fa', 'touch').includes('J'));
});

t('save: debounce coalesces, flush writes, backup restores', () => {
  G.slot = 0;
  G.progress = save.defaultProgress();
  G.region = 'frostfall'; P.spawn = 170; P.spawnRegion = 'frostfall';
  P.souls = 111;
  const r = save.saveProgress();
  assert.equal(r.pending, true);
  assert.equal(save.savePending(), true);
  assert.equal(save.loadSave(0), null, 'not written before flush');
  save.flushSave();
  assert.equal(save.loadSave(0).souls, 111);
  // second write creates backup of the first; restore brings it back
  P.souls = 222;
  save.saveProgress({ immediate: true });
  assert.equal(save.loadSave(0).souls, 222);
  assert.ok(save.hasBackup(0));
  assert.ok(save.restoreBackup(0).ok);
  assert.equal(save.loadSave(0).souls, 111);
});

t('save: newestSlot falls back across slots', () => {
  save.clearSave(0); save.clearSave(1); save.clearSave(2);
  assert.equal(save.newestSlot(), -1);
  G.slot = 2; G.progress = save.defaultProgress(); P.souls = 5;
  save.saveProgress({ immediate: true });
  assert.equal(save.newestSlot(), 2);
  G.slot = 0;
});

t('pad: menu gate open outside play, Start/Select/A/B wired', () => {
  assert.equal(input.padGate('menu', false).menu, true);
  assert.equal(input.padGate('play', false).menu, false);
  assert.equal(input.padGate('menu', true).menu, false);
  const calls = [];
  G.ui = { navConfirm: () => calls.push('confirm'),
    navBack: () => calls.push('back'),
    navStart: () => calls.push('start'),
    navMove: (x, y) => calls.push(`move${x},${y}`) };
  const pad = btns => ({ index: 0, axes: [0, 0],
    buttons: Array.from({ length: 16 },
      (_, i) => ({ pressed: btns.includes(i) })) });
  const press = b => { input.pollPadWith(pad([b]),
      { state: 'menu', portraitBlocked: false });
    input.pollPadWith(pad([]), { state: 'menu', portraitBlocked: false }); };
  press(9);  // Start confirms from main menu
  press(8);  // Select starts
  press(0);  // A confirms
  press(1);  // B backs
  press(13); // D-pad down moves
  assert.deepEqual(calls, ['confirm', 'start', 'confirm', 'back', 'move0,1']);
  G.ui = { show: () => {} };
});

t('reduced motion setting gates via helper', () => {
  G.S.reduced = true;
  assert.equal(state.reducedMotion(), true);
  G.S.reduced = false;
  // particles density + shake consult it (source-level pin)
  const p = read('js/systems/particles.js');
  assert.ok(p.includes('reducedMotion()'));
});

t('publishing: PWA manifest + SW + icons + OG + CSP + fonts local', () => {
  const man = JSON.parse(read('manifest.webmanifest'));
  assert.equal(man.display, 'fullscreen');
  assert.equal(man.orientation, 'landscape');
  assert.ok(existsSync(root + 'assets/icon-512.png'));
  assert.ok(existsSync(root + 'assets/icon-180.png'));
  const sw = read('sw.js');
  assert.ok(sw.includes('wd-audio-') && sw.includes('wd-shell-'));
  const html = read('index.html');
  assert.ok(html.includes('og:image') && html.includes('apple-touch-icon'));
  assert.ok(html.includes('Content-Security-Policy'));
  assert.ok(html.includes('manifest.webmanifest'));
  assert.ok(!html.includes('fonts.googleapis.com'),
    'no Google Fonts CDN at runtime');
  assert.ok(existsSync(root + 'assets/fonts/vazirmatn-arabic.woff2'));
  assert.ok(existsSync(root + 'LICENSE'));
  assert.ok(existsSync(root + 'CHANGELOG.md'));
  // legacy/audits/progress off the published root
  assert.ok(!existsSync(root + 'legacy-v3.html'));
  assert.ok(existsSync(root + 'docs/legacy-v3.html'));
  assert.ok(existsSync(root + 'docs/audits/AUDIT7-2026-12-30.md'));
});

t('mobile/a11y CSS pins: any-pointer, 44px floor, textScale, contrast', () => {
  const css = read('css/style.css');
  assert.ok(css.includes('any-pointer:coarse'));
  assert.ok(css.includes('44px / var(--btnScale'));
  assert.ok(css.includes('--textScale'));
  assert.ok(css.includes('body.contrast{filter:none'));
  assert.ok(css.includes('body.reduced'));
  assert.ok(css.includes('safe-area-inset'));
  assert.ok(css.includes('100vh - 16px'), 'vh fallback before dvh');
  assert.ok(read('js/core/viewport.js').includes('--uiScale'));
  assert.ok(read('js/input.js').includes("G.state === 'play'"),
    'Tab preventDefault scoped to play');
});

t('gem preview: pointerover + touch tap + default preview', () => {
  const menu = read('js/ui/menu.js');
  assert.ok(menu.includes("addEventListener('pointerover', showPrev)"));
  assert.ok(menu.includes('previewOnly'));
  assert.ok(menu.includes("dispatchEvent(new Event('pointerover'))"));
});

console.log(`\n${pass} wiring3 tests passed`);
if (process.exitCode) process.exit(process.exitCode);

import { G, P } from '../core/state.js';
import { $, clamp, W, H } from '../core/utils.js';
import { rankFor, FOCUS_MAX, WEAPON_SKILLS, masteryLevel }
  from '../systems/extras.js';
import { questObjectiveHud } from '../systems/quests.js';
import { STATUS_LABELS, faDigits } from '../core/i18n.js';
// Per-boss bar colours mirror BOSS_IDENTITY accents (level.js).
const BOSS_BAR = { 'frost-guardian': '#7fb6e8', 'pale-bishop': '#e8c96a',
  'ashen-warden': '#f07a2e', 'abyss-sovereign': '#9a6aff' };
// Gothic HUD v7: cached nodes, transform-only bar updates (compositor),
// interact prompt pill positioned over its world target, tap = interact.
let C = null; const last = {};
// Toast queue (audit9 #27): 3 slots, deduped, queued toasts cycle
// faster (1.4s) so a tutorial hint never stomps a vital notice.
const _toastQ = []; let _toastBusy = false;
export const toastQueueLength = () => _toastQ.length;
let _saveDotT = null;
export function showSaveDot(state) {
  const dot = $('saveDot'); if (!dot) return;
  dot.classList.toggle('on', true);
  dot.classList.toggle('bad', state === 'bad');
  clearTimeout(_saveDotT);
  if (state !== 'pending')
    _saveDotT = setTimeout(() => dot.classList.remove('on'), 1400);
}
export function toast(txt) { const t = $('toast'); if (!t || !txt) return;
  if (_toastBusy) {
    if (_toastQ.includes(txt) || t.textContent === txt) return;
    if (_toastQ.length < 3) _toastQ.push(txt);
    return; }
  _toastBusy = true; t.textContent = txt; t.classList.add('on');
  clearTimeout(t._h);
  t._h = setTimeout(() => { _toastBusy = false;
    const next = _toastQ.shift();
    if (next) toast(next); else t.classList.remove('on');
  }, _toastQ.length ? 1400 : 2400); }
function cache() { if (C) return C;
  C = { hp: document.querySelector('#hp i'), ghost: $('hpGhost'),
    st: document.querySelector('#st i'), hud: $('hud'),
    hpNum: $('hpNum'), prompt: $('prompt'),
    morB: document.querySelector('#mor b'), morFill: $('morFill'),
    soulN: $('soulN'), souls: $('souls'), flasks: $('flasks'),
    bossBar: document.querySelector('#bossbar i'),
    bossName: document.querySelector('#bossbar .nm'),
    status: $('statusRow'), posture: document.querySelector('#posture i'),
    focus: document.querySelector('#focus i'), focusWrap: $('focus'),
    rankBox: $('rankBox'), bSkill: $('bSkill'), bStance: $('bStance'),
    rankLetter: $('rankLetter'), rankBar: document.querySelector('#rankBar i') };
  // v7.1 ornate stance/skill chip (created here; index.html is touch-only).
  // Gothic gold-rimmed pill under the focus bar: ◆ stance · skill [G] cost.
  if (C.focusWrap && !$('stanceChip')) {
    const chip = document.createElement('div'); chip.id = 'stanceChip';
    chip.style.cssText = 'display:inline-flex;align-items:center;gap:6px;' +
      'margin-top:5px;padding:2px 11px 3px;border-radius:999px;' +
      'border:1px solid rgba(232,200,119,.75);' +
      'background:linear-gradient(180deg,rgba(38,28,54,.88),rgba(13,10,22,.92));' +
      'box-shadow:0 2px 9px rgba(0,0,0,.65),inset 0 1px 0 rgba(255,240,200,.28),' +
      'inset 0 0 0 3px rgba(224,164,88,.10);color:#f0d48a;' +
      'font:600 11px/1.5 Vazirmatn,system-ui,sans-serif;letter-spacing:.02em;' +
      'text-shadow:0 1px 3px rgba(0,0,0,.9);white-space:nowrap;' +
      'transition:box-shadow .25s,border-color .25s';
    C.focusWrap.after(chip); C.chip = chip;
  } else C.chip = $('stanceChip');
  // v8 objective chip (audit5 UX): current quest objective under the bars.
  // v8.1 (audit6): full text wraps, never ellipsis-cut; tap expands it.
  if (C.chip && !$('objectiveChip')) {
    const oc = document.createElement('div'); oc.id = 'objectiveChip';
    oc.style.display = 'none';
    oc.setAttribute('role', 'button');
    oc.addEventListener('pointerdown', e => {
      e.preventDefault(); e.stopPropagation();
      oc.classList.toggle('expanded'); });
    C.chip.after(oc); C.objective = oc;
  } else C.objective = $('objectiveChip');
  if (C.prompt) { C.prompt.setAttribute('role', 'button'); // audit4 a11y
    C.prompt.setAttribute('aria-label', 'Interact');
    C.prompt.addEventListener('pointerdown', e => {
      e.preventDefault(); G.pressed.interact = true; }); }
  if (!$('saveDot')) { // save indicator (audit9 #92/#98)
    const dot = document.createElement('div'); dot.id = 'saveDot';
    dot.setAttribute('aria-hidden', 'true'); dot.textContent = '◆';
    $('stage')?.appendChild(dot); }
  if (!$('ariaSummary')) { // text alternative for HP/objective (#108)
    const sum = document.createElement('div'); sum.id = 'ariaSummary';
    sum.className = 'srOnly'; sum.setAttribute('aria-live', 'polite');
    $('stage')?.appendChild(sum); }
  const toastEl = $('toast'); // screen readers hear toasts, not silence
  if (toastEl && !toastEl.getAttribute('aria-live')) {
    toastEl.setAttribute('role', 'status');
    toastEl.setAttribute('aria-live', 'polite'); }
  return C; }
const setScale = (el, k, frac) => { const v = clamp(frac, 0, 1).toFixed(3);
  if (el && last[k] !== v) { last[k] = v; el.style.transform = `scaleX(${v})`; } };
// v8.1 HUD scale/hide (audit6): settings hudScale 70..130 + hudMode
// full/minimal/hidden. The short-landscape CSS shrink (0.84/0.86 under
// max-height:430px) is folded in so the slider multiplies it instead of
// fighting it. Called from menu bind() and re-checked in updateHUD when
// the setting or height bucket changes (rotation).
export function applyHudPrefs() {
  const scale = clamp((G.S?.hudScale ?? 100) / 100, 0.7, 1.3);
  const mode = ['full', 'minimal', 'hidden'].includes(G.S?.hudMode)
    ? G.S.hudMode : 'full';
  const short = innerHeight <= 430;
  // Stage-relative scale (audit9 #93): viewport fit() publishes
  // --uiScale; HUD multiplies it so big screens get a big HUD.
  const ui = parseFloat(getComputedStyle(document.documentElement)
    .getPropertyValue('--uiScale')) || 1;
  const hud = $('hud'), hudR = $('hudR');
  if (hud) hud.style.transform =
    `scale(${(scale * ui * (short ? 0.84 : 1)).toFixed(3)})`;
  if (hudR) hudR.style.transform =
    `scale(${(scale * ui * (short ? 0.86 : 1)).toFixed(3)})`;
  document.body.classList.toggle('hud-minimal', mode === 'minimal');
  document.body.classList.toggle('hud-hidden', mode === 'hidden');
  last.hudPrefs = `${scale}|${mode}|${short}|${ui.toFixed(2)}`;
}
export function updateBossBar(e) { const c = cache(); if (!c.bossBar || !e) return;
  setScale(c.bossBar, 'boss', e.hp / e.maxhp);
  // Phase pips + posture (poise) + per-boss colour (audit9 #94).
  const wrap = $('bossbar');
  if (wrap && last.bossId !== e.id) { last.bossId = e.id;
    wrap.style.setProperty('--bossCol', BOSS_BAR[e.id] || '#c22a5e');
    if (!$('bossPips')) {
      const pips = document.createElement('div'); pips.id = 'bossPips';
      pips.innerHTML = '<i></i><i></i><i></i>';
      const post = document.createElement('div'); post.id = 'bossPosture';
      post.innerHTML = '<i></i>';
      wrap.append(pips, post); } }
  const phase = e.phase || 1;
  if (last.bossPhase !== phase) { last.bossPhase = phase;
    document.querySelectorAll('#bossPips i').forEach((p, i) =>
      p.classList.toggle('on', i < phase)); }
  const post = document.querySelector('#bossPosture i');
  if (post) setScale(post, 'bossPosture',
    e.maxPoise ? Math.max(0, e.poise) / e.maxPoise : 1);
  wrap?.classList.toggle('finisher', e.state === 'stagger'); }
export function setBossName(txt) { const c = cache();
  if (c.bossName && last.bossName !== txt) { last.bossName = txt;
    c.bossName.textContent = txt; } }
export function updateHUD() { const c = cache();
  const uiBucket = Math.min(2.2, Math.max(0.85,
    Math.min(innerWidth / 640, innerHeight / 360))).toFixed(2);
  const hudKey = `${clamp((G.S?.hudScale ?? 100) / 100, 0.7, 1.3)}|` +
    `${G.S?.hudMode || 'full'}|${innerHeight <= 430}|${uiBucket}`;
  if (last.hudPrefs !== hudKey) applyHudPrefs();
  setScale(c.hp, 'hp', P.hp / P.maxhp);
  setScale(c.ghost, 'ghost', P.hp / P.maxhp);
  const hpTxt = `${Math.max(0, Math.ceil(P.hp))} / ${P.maxhp}`;
  if (c.hpNum && last.hpTxt !== hpTxt) { last.hpTxt = hpTxt;
    c.hpNum.textContent = hpTxt; }
  const low = P.hp <= P.maxhp * .25 && !P.dead;
  if (last.low !== low) { last.low = low; c.hud?.classList.toggle('low', low); }
  setScale(c.st, 'st', P.st / (P.maxSt || 100));
  { const flash = P._stFlash > 0; // stamina-denied flash (audit9 #9)
    if (last.stFlash !== flash) { last.stFlash = flash;
      const wrap = c.st?.parentElement;
      if (wrap) { wrap.style.outline = flash ? '2px solid #ff5040' : '';
        wrap.style.filter = flash ? 'brightness(1.9)' : ''; } } }
  setScale(c.posture, 'posture', Math.max(0, P.posture) / 100);
  // v7 extras: focus bar + combat rank (minimal, cached like the rest)
  const ex = G.progress?.extras;
  const fMax = FOCUS_MAX + (ex?.focusMaxBonus || 0);
  setScale(c.focus, 'focus', (ex?.focus || 0) / fMax);
  // v7.1: weapon-skill readiness — focus bar + touch button glow when the
  // skill is truly usable (mastery + focus + cooldown), chip names stance.
  { const w = G.progress?.weapon || 'longsword', sk = WEAPON_SKILLS[w];
    const fa = G.lang === 'fa', lv = masteryLevel(ex?.mastery?.[w]?.xp || 0);
    const cd = Math.max(0, P.skillCD || 0);
    const ready = !!sk && G.state === 'play' && lv >= sk.unlockMastery &&
      (ex?.focus || 0) >= sk.focusCost && cd <= 0 && !P.dead;
    const pulse = ready ? (0.65 + 0.35 * Math.sin(G.time * 7)).toFixed(2) : 0;
    const glowKey = ready ? 'r' + pulse : cd > 0 ? 'cd' : 'off';
    if (last.glow !== glowKey) { last.glow = glowKey;
      if (c.focusWrap) { c.focusWrap.style.boxShadow = ready
          ? `0 0 ${10 + pulse * 14}px rgba(196,166,255,${pulse}),` +
            '0 0 4px rgba(232,200,119,.9)' : '';
        c.focusWrap.style.filter = ready
          ? `brightness(${1.15 + pulse * 0.45})` : ''; }
      if (c.bSkill) { c.bSkill.style.boxShadow = ready
          ? `0 0 ${14 + pulse * 18}px rgba(196,166,255,${pulse}),` +
            'inset 0 0 0 4px rgba(232,200,119,.35),0 3px 11px rgba(0,0,0,.65)'
          : '';
        c.bSkill.style.opacity = cd > 0 ? '.45'
          : (sk && lv < sk.unlockMastery ? '.62' : '');
        c.bSkill.style.filter = cd > 0 ? 'grayscale(.7)' : ''; }
      if (c.chip) { c.chip.style.borderColor = ready
          ? 'rgba(255,233,168,.98)' : 'rgba(232,200,119,.75)';
        c.chip.style.boxShadow = ready
          ? `0 0 ${10 + pulse * 12}px rgba(196,166,255,${pulse}),` +
            'inset 0 1px 0 rgba(255,240,200,.4)' :
          '0 2px 9px rgba(0,0,0,.65),inset 0 1px 0 rgba(255,240,200,.28),' +
          'inset 0 0 0 3px rgba(224,164,88,.10)'; } }
    const agg = ex?.stance === 'aggressive';
    if (c.bStance && last.stanceBtn !== (agg + w)) { last.stanceBtn = agg + w;
      c.bStance.style.boxShadow = agg && w === 'longsword'
        ? '0 0 16px rgba(255,122,80,.85),inset 0 0 0 4px rgba(255,138,106,.35),' +
          '0 3px 11px rgba(0,0,0,.65)' : '';
      c.bStance.style.opacity = w === 'longsword' ? '' : '.5'; }
    if (c.chip && sk) {
      const stanceTxt = w === 'longsword'
        ? (fa ? (agg ? 'تهاجمی' : 'متوازن') : (agg ? 'Aggressive' : 'Balanced'))
        : '';
      const skillTxt = lv < sk.unlockMastery
        ? `${sk.name[G.lang]} · ${fa ? 'تسلط' : 'Mastery'} ${lv}/${sk.unlockMastery}`
        : cd > 0 ? `${sk.name[G.lang]} · ${cd.toFixed(1)}s`
        : `${sk.name[G.lang]} [G] · ${Math.floor(ex?.focus || 0)}/${sk.focusCost}`;
      const chipTxt = '◆ ' + (stanceTxt ? stanceTxt + ' · ' : '') + skillTxt;
      if (last.chip !== chipTxt) { last.chip = chipTxt;
        c.chip.textContent = chipTxt;
        c.chip.style.color = agg && w === 'longsword' ? '#ffb59a' : '#f0d48a'; } } }
  // Objective chip: refresh at 2Hz (quest scan), only when text changes.
  if (c.objective && G.time - (last.objAt || 0) > 0.5) {
    last.objAt = G.time;
    const q = G.state === 'play'
      ? questObjectiveHud(G.progress, G.lang)[0] : null;
    const txt = q ? `✦ <b>${q.title}</b> — ${q.objective}` +
      (q.need > 1 ? ` (${q.count}/${q.need})` : '') : '';
    if (last.objective !== txt) { last.objective = txt;
      c.objective.innerHTML = txt;
      c.objective.title = q ? `${q.title} — ${q.objective}` : '';
      c.objective.setAttribute('aria-label', c.objective.title);
      c.objective.style.display = txt ? '' : 'none';
      const sum = $('ariaSummary');
      if (sum) sum.textContent =
        `HP ${Math.max(0, Math.ceil(P.hp))}/${P.maxhp}` +
        (q ? ` · ${q.title}: ${q.objective}` : ''); }
  }
  const score = G.rank?.score || 0, rk = rankFor(score);
  const rankOn = score >= 40 && G.state === 'play';
  if (last.rankOn !== rankOn) { last.rankOn = rankOn;
    c.rankBox?.classList.toggle('on', rankOn); }
  if (rankOn && last.rankLetter !== rk.rank) { last.rankLetter = rk.rank;
    if (c.rankLetter) c.rankLetter.textContent = rk.rank; }
  if (rankOn) setScale(c.rankBar, 'rank', rk.pct);
  if (c.morB && last.mor !== P.mor) { last.mor = P.mor;
    c.morB.style.left = `calc(${50 + P.mor / 2}% - 1px)`;
    c.morFill.style.left = (P.mor < 0 ? 50 + P.mor / 2 : 50) + '%';
    c.morFill.style.width = Math.abs(P.mor) / 2 + '%';
    c.morFill.style.background = P.mor < 0
      ? 'linear-gradient(180deg,#ff9a8a,#a02030)' : ''; }
  if (last.souls !== P.souls) { const gained = P.souls > (last.souls ?? 0);
    last.souls = P.souls; if (c.soulN) c.soulN.textContent = P.souls;
    if (gained && c.souls) { c.souls.classList.remove('pop');
      void c.souls.offsetWidth; c.souls.classList.add('pop'); } }
  const flaskKey = P.flasks + '/' + P.maxFlasks;
  if (last.flasks !== flaskKey && c.flasks) { last.flasks = flaskKey;
    if (c.flasks.children.length !== P.maxFlasks)
      c.flasks.innerHTML = '<div class="flask"></div>'.repeat(P.maxFlasks);
    [...c.flasks.children].forEach((f, i) =>
      f.classList.toggle('empty', i >= P.flasks)); }
  // Status chips: icon + localized label + remaining seconds (#94),
  // never the raw key. Key includes the second so timers tick.
  const stEntries = Object.entries(P.status || {})
    .filter(([, v]) => v > 0);
  const stKey = stEntries.map(([k, v]) => k + Math.ceil(v)).join(',') +
    G.lang;
  if (last.status !== stKey && c.status) { last.status = stKey;
    c.status.innerHTML = stEntries.map(([k, v]) => {
      const d = STATUS_LABELS[k] || { fa: k, en: k, icon: '◆' };
      return `<span class="statusChip st-${k}">${d.icon} ` +
        `${d[G.lang] || d.en} ${faDigits(Math.ceil(v))}</span>`;
    }).join(''); }
  const pr = G.state === 'play' ? G.prompt : null;
  if (c.prompt) {
    if (!pr) { if (last.prompt) { last.prompt = null;
      c.prompt.classList.remove('on'); } }
    else {
      if (last.prompt !== pr.text) { last.prompt = pr.text;
        c.prompt.textContent = pr.text;
        c.prompt.classList.toggle('locked', !!pr.locked); }
      c.prompt.style.left = clamp((pr.x - G.cam.x) / W * 100, 12, 88) + '%';
      c.prompt.style.top = clamp((pr.y - G.cam.y) / H * 100, 8, 86) + '%';
      c.prompt.classList.add('on'); } }
}

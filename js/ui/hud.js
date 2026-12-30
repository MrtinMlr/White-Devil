import { G, P } from '../core/state.js';
import { $, clamp, W, H } from '../core/utils.js';
import { rankFor, FOCUS_MAX } from '../systems/extras.js';
// Gothic HUD v7: cached nodes, transform-only bar updates (compositor),
// interact prompt pill positioned over its world target, tap = interact.
let C = null; const last = {};
export function toast(txt) { const t = $('toast'); if (!t) return;
  t.textContent = txt; t.classList.add('on');
  clearTimeout(t._h); t._h = setTimeout(() => t.classList.remove('on'), 2700); }
function cache() { if (C) return C;
  C = { hp: document.querySelector('#hp i'), ghost: $('hpGhost'),
    st: document.querySelector('#st i'), hud: $('hud'),
    hpNum: $('hpNum'), prompt: $('prompt'),
    morB: document.querySelector('#mor b'), morFill: $('morFill'),
    soulN: $('soulN'), souls: $('souls'), flasks: $('flasks'),
    bossBar: document.querySelector('#bossbar i'),
    bossName: document.querySelector('#bossbar .nm'),
    status: $('statusRow'), posture: document.querySelector('#posture i'),
    focus: document.querySelector('#focus i'), rankBox: $('rankBox'),
    rankLetter: $('rankLetter'), rankBar: document.querySelector('#rankBar i') };
  if (C.prompt) C.prompt.addEventListener('pointerdown', e => {
    e.preventDefault(); G.pressed.interact = true; });
  return C; }
const setScale = (el, k, frac) => { const v = clamp(frac, 0, 1).toFixed(3);
  if (el && last[k] !== v) { last[k] = v; el.style.transform = `scaleX(${v})`; } };
export function updateBossBar(e) { const c = cache(); if (!c.bossBar || !e) return;
  setScale(c.bossBar, 'boss', e.hp / e.maxhp); }
export function setBossName(txt) { const c = cache();
  if (c.bossName && last.bossName !== txt) { last.bossName = txt;
    c.bossName.textContent = txt; } }
export function updateHUD() { const c = cache();
  setScale(c.hp, 'hp', P.hp / P.maxhp);
  setScale(c.ghost, 'ghost', P.hp / P.maxhp);
  const hpTxt = `${Math.max(0, Math.ceil(P.hp))} / ${P.maxhp}`;
  if (c.hpNum && last.hpTxt !== hpTxt) { last.hpTxt = hpTxt;
    c.hpNum.textContent = hpTxt; }
  const low = P.hp <= P.maxhp * .25 && !P.dead;
  if (last.low !== low) { last.low = low; c.hud?.classList.toggle('low', low); }
  setScale(c.st, 'st', P.st / (P.maxSt || 100));
  setScale(c.posture, 'posture', Math.max(0, P.posture) / 100);
  // v7 extras: focus bar + combat rank (minimal, cached like the rest)
  const ex = G.progress?.extras;
  const fMax = FOCUS_MAX + (ex?.focusMaxBonus || 0);
  setScale(c.focus, 'focus', (ex?.focus || 0) / fMax);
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
  const stKey = Object.keys(P.status || {}).filter(k => P.status[k] > 0).join(',');
  if (last.status !== stKey && c.status) { last.status = stKey;
    c.status.innerHTML = stKey ? stKey.split(',').map(k =>
      `<span class="statusChip st-${k}">${k}</span>`).join('') : ''; }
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

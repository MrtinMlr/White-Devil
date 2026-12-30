import { G, P } from '../core/state.js';
import { $ } from '../core/utils.js';
// Gothic HUD (audit2 #17,#18): every node cached once, DOM written on change.
let C = null; const last = {};
export function toast(txt) { const t = $('toast'); if (!t) return;
  t.textContent = txt; t.style.opacity = 1;
  clearTimeout(t._h); t._h = setTimeout(() => t.style.opacity = 0, 2700); }
function cache() { if (C) return C;
  C = { hp: document.querySelector('#hp i'), ghost: $('hpGhost'),
    st: document.querySelector('#st i'), hud: $('hud'),
    morB: document.querySelector('#mor b'), morFill: $('morFill'),
    soulN: $('soulN'), flasks: $('flasks'),
    bossBar: document.querySelector('#bossbar i'),
    bossName: document.querySelector('#bossbar .nm'),
    status: $('statusRow'), posture: document.querySelector('#posture i') };
  return C; }
const setW = (el, k, v) => { if (el && last[k] !== v) { last[k] = v; el.style.width = v; } };
export function updateBossBar(e) { const c = cache(); if (!c.bossBar || !e) return;
  setW(c.bossBar, 'boss', Math.max(0, Math.min(100, e.hp / e.maxhp * 100)).toFixed(1) + '%'); }
export function setBossName(txt) { const c = cache();
  if (c.bossName && last.bossName !== txt) { last.bossName = txt; c.bossName.textContent = txt; } }
export function updateHUD() { const c = cache();
  const hpPct = Math.max(0, P.hp / P.maxhp * 100);
  setW(c.hp, 'hp', hpPct.toFixed(1) + '%');
  setW(c.ghost, 'ghost', hpPct.toFixed(1) + '%');
  const low = P.hp <= P.maxhp * .25;
  if (last.low !== low) { last.low = low; c.hud?.classList.toggle('low', low); }
  setW(c.st, 'st', (P.st / (P.maxSt || 100) * 100).toFixed(1) + '%');
  setW(c.posture, 'posture', Math.max(0, P.posture).toFixed(0) + '%');
  if (c.morB && last.mor !== P.mor) { last.mor = P.mor;
    c.morB.style.left = `calc(${50 + P.mor / 2}% - 1px)`;
    c.morFill.style.left = (P.mor < 0 ? 50 + P.mor / 2 : 50) + '%';
    c.morFill.style.width = Math.abs(P.mor) / 2 + '%';
    c.morFill.style.background = P.mor < 0 ? 'linear-gradient(180deg,#ff9a8a,#a02030)' : ''; }
  if (last.souls !== P.souls) { last.souls = P.souls; if (c.soulN) c.soulN.textContent = P.souls; }
  const flaskKey = P.flasks + '/' + P.maxFlasks;
  if (last.flasks !== flaskKey && c.flasks) { last.flasks = flaskKey;
    if (c.flasks.children.length !== P.maxFlasks)
      c.flasks.innerHTML = '<div class="flask"></div>'.repeat(P.maxFlasks);
    [...c.flasks.children].forEach((f, i) => f.classList.toggle('empty', i >= P.flasks)); }
  const stKey = Object.keys(P.status || {}).filter(k => P.status[k] > 0).join(',');
  if (last.status !== stKey && c.status) { last.status = stKey;
    c.status.innerHTML = stKey ? stKey.split(',').map(k =>
      `<span class="statusChip st-${k}">${k}</span>`).join('') : ''; }
}

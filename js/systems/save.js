import { G, P } from '../core/state.js';
import { store } from '../core/storage.js';
// Save v3 (audit2 #1,#10,#14): 3 slots, version checked + migrated, unknown
// versions rejected without touching the file, last-good backup per slot.
export const SAVE_VER = 3;
const key = slot => `wd-save-${slot}`, bak = slot => `wd-save-${slot}-bak`;
const num = (v, d, lo, hi) => Number.isFinite(+v) ? Math.min(hi, Math.max(lo, +v)) : d;
const arr = (v, n) => Array.isArray(v) ? v.slice(0, n) : [];
const strArr = (v, n) => arr(v, n).filter(x => typeof x === 'string');
export function defaultProgress() {
  return { region: 'frostfall', spawn: 170, spawnRegion: 'frostfall', mor: 0,
    souls: 0, hp: 100, flasks: 3, maxFlasks: 3, deaths: 0, time: 0,
    firstKill: false, choice: false, weapon: 'longsword',
    weaponsOwned: ['longsword'], relics: [], relicsOwned: [], skills: [],
    items: {}, attrs: { vit: 0, end: 0, str: 0, arc: 0 },
    decisions: [], factions: { light: 0, forsaken: 0, abyss: 0 },
    quests: {}, npcTrust: {}, codex: [], discovered: ['frostfall'],
    shrinesLit: [], bossesDead: [], secrets: [], pickups: [], shortcuts: [],
    abilities: [], echo: null, ngPlus: 0, endings: [], tutorial: 0 };
}
function migrate(s) { // v2 (demo) -> v3 progress; unknown -> null
  if (s.ver === 2 || s.ver === undefined) {
    const p = defaultProgress();
    p.spawn = num(s.spawn, 170, 24, 9000); p.mor = num(s.mor, 0, -100, 100);
    p.souls = Math.round(num(s.souls, 0, 0, 999999)); p.choice = !!s.choice;
    p.hp = num(s.hp, 100, 1, 300); p.flasks = Math.round(num(s.flasks, 3, 0, 6));
    p.firstKill = !!s.firstKill; p.deaths = Math.round(num(s.deaths, 0, 0, 9999));
    p.time = num(s.time, 0, 0, 1e7);
    if (s.bossDead) p.bossesDead = ['gate'];
    return { ver: SAVE_VER, progress: p };
  }
  if (s.ver === SAVE_VER && s.progress && typeof s.progress === 'object')
    return { ver: SAVE_VER, progress: validateProgress(s.progress) };
  return null; // unknown/future version: reject, never overwrite
}
export function validateProgress(raw) {
  const d = defaultProgress(), s = raw && typeof raw === 'object' ? raw : {};
  const p = { ...d };
  p.region = typeof s.region === 'string' ? s.region : d.region;
  p.spawnRegion = typeof s.spawnRegion === 'string' ? s.spawnRegion : p.region;
  p.spawn = num(s.spawn, 170, 24, 12000); p.mor = num(s.mor, 0, -100, 100);
  p.souls = Math.round(num(s.souls, 0, 0, 9999999));
  p.hp = num(s.hp, 100, 1, 400); p.maxFlasks = Math.round(num(s.maxFlasks, 3, 1, 8));
  p.flasks = Math.round(num(s.flasks, 3, 0, p.maxFlasks));
  p.deaths = Math.round(num(s.deaths, 0, 0, 99999)); p.time = num(s.time, 0, 0, 1e7);
  p.firstKill = !!s.firstKill; p.choice = !!s.choice;
  p.weapon = typeof s.weapon === 'string' ? s.weapon : 'longsword';
  p.weaponsOwned = strArr(s.weaponsOwned, 12); if (!p.weaponsOwned.length) p.weaponsOwned = ['longsword'];
  p.relics = strArr(s.relics, 8); p.relicsOwned = strArr(s.relicsOwned, 40);
  p.skills = strArr(s.skills, 60);
  p.items = {}; if (s.items && typeof s.items === 'object')
    for (const [k, v] of Object.entries(s.items).slice(0, 80))
      if (Number.isFinite(+v) && +v > 0) p.items[k] = Math.round(+v);
  p.attrs = { vit: 0, end: 0, str: 0, arc: 0 };
  if (s.attrs) for (const k in p.attrs) p.attrs[k] = Math.round(num(s.attrs[k], 0, 0, 40));
  p.decisions = arr(s.decisions, 60).filter(x => x && typeof x.id === 'string')
    .map(x => ({ id: x.id, choice: String(x.choice || ''), region: String(x.region || '') }));
  p.factions = { light: 0, forsaken: 0, abyss: 0 };
  if (s.factions) for (const k in p.factions) p.factions[k] = num(s.factions[k], 0, -100, 100);
  p.quests = {}; if (s.quests && typeof s.quests === 'object')
    for (const [k, v] of Object.entries(s.quests).slice(0, 40))
      p.quests[k] = Math.round(num(v, 0, 0, 20));
  p.npcTrust = {}; if (s.npcTrust && typeof s.npcTrust === 'object')
    for (const [k, v] of Object.entries(s.npcTrust).slice(0, 40))
      p.npcTrust[k] = num(v, 0, -100, 100);
  for (const k of ['codex', 'discovered', 'shrinesLit', 'bossesDead', 'secrets',
    'pickups', 'shortcuts', 'abilities', 'endings']) p[k] = strArr(s[k], 120);
  if (!p.discovered.length) p.discovered = ['frostfall'];
  p.echo = s.echo && Number.isFinite(+s.echo.souls) && +s.echo.souls > 0
    ? { region: String(s.echo.region || 'frostfall'), x: num(s.echo.x, 200, 0, 12000),
        souls: Math.round(+s.echo.souls) } : null;
  p.ngPlus = Math.round(num(s.ngPlus, 0, 0, 9));
  p.tutorial = Math.round(num(s.tutorial, 0, 0, 20));
  return p;
}
export function validateSave(raw) {
  let s = raw;
  if (typeof s === 'string') { try { s = JSON.parse(s); } catch (e) { return null; } }
  if (!s || typeof s !== 'object' || Array.isArray(s)) return null;
  return migrate(s);
}
function readSlot(slot) {
  return validateSave(store.get(key(slot))) || validateSave(store.get(bak(slot)))
    || (slot === 0 ? validateSave(store.get('wd-save')) : null); // legacy v5 slot
}
export function loadSave(slot = G.slot) { const s = readSlot(slot);
  return s ? s.progress : null; }
export function hasSave(slot = G.slot) { return !!readSlot(slot); }
export function slotInfo() { return [0, 1, 2].map(i => { const s = readSlot(i);
  return s ? { slot: i, region: s.progress.region, mor: s.progress.mor,
    souls: s.progress.souls, time: s.progress.time, deaths: s.progress.deaths,
    ngPlus: s.progress.ngPlus } : null; }); }
export function saveProgress() {
  if (!G.progress) return;
  const p = G.progress;
  p.region = G.region; p.spawn = P.spawn; p.spawnRegion = P.spawnRegion;
  p.mor = P.mor; p.souls = P.souls; p.hp = Math.max(1, P.hp);
  p.flasks = P.flasks; p.maxFlasks = P.maxFlasks; p.deaths = G.deaths || 0;
  p.time = G.playTime || 0; p.firstKill = !!G.firstKill;
  p.choice = G.wounded ? G.wounded.done : p.choice;
  p.echo = G.echo;
  const prev = store.get(key(G.slot));
  if (prev && validateSave(prev)) store.set(bak(G.slot), prev); // last good
  store.setJSON(key(G.slot), { ver: SAVE_VER, progress: p });
}
export function clearSave(slot = G.slot) {
  store.remove(key(slot)); store.remove(bak(slot));
  if (slot === 0) { store.remove('wd-save'); store.remove('wd-save-bak'); } }
export const saveSettings = () => store.setJSON('wd-set', G.S);
export const saveLang = () => store.set('wd-lang', G.lang);

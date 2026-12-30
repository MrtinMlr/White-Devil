import { G, P, setActiveSlotState } from '../core/state.js';
import { store } from '../core/storage.js';
import { REGISTRY, isKnown } from './registry.js';
import { RELICS, ITEMS, SKILL_BY_ID, DEFAULT_RELIC_SLOTS } from './progression.js';
import { QUEST_BY_ID } from './quests.js';
import { validateExtras } from './extras.js';
// Save v3 (audit2 #1,#10,#14; audit3 #12,#13): 3 slots, version checked +
// migrated, unknown versions rejected without touching the file, last-good
// backup per slot. Every id in the save is validated against the content
// registry — unknown region/weapon/relic/skill/item/quest/codex/boss/
// shrine/ability/ending ids are dropped, never trusted.
export const SAVE_VER = 3;
// Carried-souls ceiling (validateProgress souls cap); echo drops are
// capped to the same value so a corrupt/hacked save cannot mint souls.
export const SOULS_CAP = 9999999;
export const ECHO_SOULS_CAP = SOULS_CAP;
// Audit4 #16: spawn/echo x validated against the region's real width
// (js/world/regions/*.js `width`; a test pins this map to the region data
// so it cannot drift silently). Margin keeps the player off the edge wall.
export const REGION_WIDTHS = { frostfall: 4800, cathedral: 5200,
  crimson: 4600, ashen: 5600, abyss: 6000 };
export const clampSpawnX = (region, x, dflt = 170) =>
  num(x, dflt, 24, (REGION_WIDTHS[region] || 4800) - 24);
const key = slot => `wd-save-${slot}`, bak = slot => `wd-save-${slot}-bak`;
const num = (v, d, lo, hi) => Number.isFinite(+v) ? Math.min(hi, Math.max(lo, +v)) : d;
const arr = (v, n) => Array.isArray(v) ? v.slice(0, n) : [];
const knownArr = (kind, v, n) => [...new Set(arr(v, n)
  .filter(x => typeof x === 'string' && isKnown(kind, x)))];
export function defaultProgress() {
  return { region: 'frostfall', spawn: 170, spawnRegion: 'frostfall', mor: 0,
    souls: 0, hp: 100, flasks: 3, maxFlasks: 3, deaths: 0, time: 0,
    firstKill: false, choice: false, weapon: 'longsword',
    weaponsOwned: ['longsword'], weaponUpgrades: {}, relics: [], relicsOwned: [],
    skills: [], items: {},
    attrs: { vit: 0, end: 0, str: 0, dex: 0, fai: 0, aby: 0 },
    flaskUpgrades: 0, relicSlotBonus: 0,
    decisions: [], factions: { light: 0, forsaken: 0, abyss: 0 },
    quests: {}, questState: {}, questOutcomes: {}, discoveredQuests: [], npcTrust: {}, codex: [], discovered: ['frostfall'],
    shrinesLit: [], bossesDead: [], secrets: [], pickups: [], shortcuts: [],
    abilities: [], unsealedGates: [], roomsVisited: [], echo: null,
    ngPlus: 0, endings: [], tutorial: 0, extras: validateExtras(null) };
}
function migrate(s) { // v2 (demo) -> v3 progress; unknown -> null
  if (s.ver === 2 || s.ver === undefined) {
    const p = defaultProgress();
    p.spawn = clampSpawnX('frostfall', s.spawn); // v2 = frostfall only
    p.mor = num(s.mor, 0, -100, 100); // audit7: was inside the comment above
    p.souls = Math.round(num(s.souls, 0, 0, 999999)); p.choice = !!s.choice;
    p.hp = num(s.hp, 100, 1, 300); p.flasks = Math.round(num(s.flasks, 3, 0, 6));
    p.firstKill = !!s.firstKill; p.deaths = Math.round(num(s.deaths, 0, 0, 9999));
    p.time = num(s.time, 0, 0, 1e7);
    if (s.bossDead) p.bossesDead = ['frost-guardian'];
    return { ver: SAVE_VER, progress: validateProgress(p) };
  }
  if (s.ver === SAVE_VER && s.progress && typeof s.progress === 'object')
    return { ver: SAVE_VER, savedAt: +s.savedAt || 0,
      progress: validateProgress(s.progress) };
  return null; // unknown/future version: reject, never overwrite
}
export function validateProgress(raw) {
  const d = defaultProgress(), s = raw && typeof raw === 'object' ? raw : {};
  const p = { ...d };
  p.region = isKnown('regions', s.region) ? s.region : d.region;
  p.spawnRegion = isKnown('regions', s.spawnRegion) ? s.spawnRegion : p.region;
  p.spawn = clampSpawnX(p.spawnRegion, s.spawn); p.mor = num(s.mor, 0, -100, 100);
  p.souls = Math.round(num(s.souls, 0, 0, SOULS_CAP));
  p.hp = num(s.hp, 100, 1, 400);
  p.deaths = Math.round(num(s.deaths, 0, 0, 99999)); p.time = num(s.time, 0, 0, 1e7);
  p.firstKill = !!s.firstKill; p.choice = !!s.choice;
  p.weaponsOwned = knownArr('weapons', s.weaponsOwned, 12);
  if (!p.weaponsOwned.length) p.weaponsOwned = ['longsword'];
  p.weapon = isKnown('weapons', s.weapon) && p.weaponsOwned.includes(s.weapon)
    ? s.weapon : p.weaponsOwned[0];
  p.weaponUpgrades = {};
  if (s.weaponUpgrades && typeof s.weaponUpgrades === 'object')
    for (const [id, st] of Object.entries(s.weaponUpgrades).slice(0, 12))
      if (isKnown('weapons', id) && st && typeof st === 'object')
        p.weaponUpgrades[id] = {
          level: Math.round(num(st.level, 0, 0, 10)),
          infusion: isKnown('infusions', st.infusion) ? st.infusion : null };
  p.relicsOwned = knownArr('relics', s.relicsOwned, 40);
  // equipped relics: owned only, slot cap enforced in order
  p.relics = []; let used = 0;
  for (const id of knownArr('relics', s.relics, 8)) {
    if (!p.relicsOwned.includes(id)) continue;
    if (used + RELICS[id].slotCost > DEFAULT_RELIC_SLOTS + 4) continue;
    used += RELICS[id].slotCost; p.relics.push(id);
  }
  // skills: known + prerequisite closure (drop orphans iteratively)
  p.skills = knownArr('skills', s.skills, 60);
  let changed = true;
  while (changed) { changed = false;
    p.skills = p.skills.filter(id => {
      const ok = SKILL_BY_ID[id].requires.every(r => p.skills.includes(r));
      if (!ok) changed = true;
      return ok;
    }); }
  // v8.3 (audit9 #43): flask upgrades persist as a count; maxFlasks is
  // DERIVED (3 + upgrades + human_undying, cap 8) so applyStats can
  // never wipe a world flask again. Old saves migrate from maxFlasks.
  const undying = p.skills.includes('human_undying') ? 1 : 0;
  p.flaskUpgrades = Number.isFinite(+s.flaskUpgrades)
    ? Math.round(num(s.flaskUpgrades, 0, 0, 5))
    : Math.round(num((+s.maxFlasks || 3) - 3 - undying, 0, 0, 5));
  p.maxFlasks = Math.min(8, 3 + p.flaskUpgrades + undying);
  p.flasks = Math.round(num(s.flasks, p.maxFlasks, 0, p.maxFlasks));
  p.relicSlotBonus = Math.round(num(s.relicSlotBonus, 0, 0, 2));
  p.items = {}; if (s.items && typeof s.items === 'object')
    for (const [k, v] of Object.entries(s.items).slice(0, 80))
      if (isKnown('items', k) && Number.isFinite(+v) && +v > 0)
        p.items[k] = Math.min(ITEMS[k].stack, Math.round(+v));
  // v8.3 (audit9 #50): dex/faith/abyss are real purchasable attributes;
  // legacy 'arc' points migrate into faith.
  p.attrs = { vit: 0, end: 0, str: 0, dex: 0, fai: 0, aby: 0 };
  if (s.attrs) {
    for (const k in p.attrs) p.attrs[k] = Math.round(num(s.attrs[k], 0, 0, 40));
    if (!s.attrs.fai && s.attrs.arc)
      p.attrs.fai = Math.round(num(s.attrs.arc, 0, 0, 40));
  }
  p.decisions = arr(s.decisions, 60)
    .filter(x => x && typeof x.id === 'string' &&
      (isKnown('decisions', x.id) || x.id.startsWith('flag:')))
    .map(x => ({ id: x.id,
      // v8.3: wounded_man recorded 'spare'/'kill' while DECISIONS,
      // achievements and the secret ending expect spare_wounded /
      // kill_wounded — migrate old saves so mercy counts retroactively.
      choice: x.id === 'wounded_man' && x.choice === 'spare'
        ? 'spare_wounded'
        : x.id === 'wounded_man' && x.choice === 'kill'
          ? 'kill_wounded' : String(x.choice || ''),
      region: isKnown('regions', x.region) ? x.region : '' }));
  p.factions = { light: 0, forsaken: 0, abyss: 0 };
  if (s.factions) for (const k in p.factions) p.factions[k] = num(s.factions[k], 0, -100, 100);
  p.quests = {}; p.questState = {};
  if (s.quests && typeof s.quests === 'object')
    for (const [k, v] of Object.entries(s.quests).slice(0, 40))
      if (isKnown('quests', k))
        p.quests[k] = Math.round(num(v, 0, 0, QUEST_BY_ID[k].stages.length + 1));
  if (s.questState && typeof s.questState === 'object')
    for (const [k, v] of Object.entries(s.questState).slice(0, 40)) {
      if (!isKnown('quests', k) || !v || typeof v !== 'object') continue;
      const status = ['active', 'ready', 'claimed', 'failed'].includes(v.status)
        ? v.status : 'active';
      p.questState[k] = { status,
        stage: Math.round(num(v.stage, 0, 0, QUEST_BY_ID[k].stages.length - 1)),
        count: Math.round(num(v.count, 0, 0, 999)),
        ...(v.claimed ? { claimed: true } : {}),
        ...(QUEST_BY_ID[k].outcomes?.some(o => o.id === v.outcome)
          ? { outcome: v.outcome } : {}),
        ...(v.failedReason ? { failedReason: String(v.failedReason).slice(0, 80) } : {}) };
      // keep legacy stage number in sync with questState
      p.quests[k] = status === 'ready' ? QUEST_BY_ID[k].stages.length
        : status === 'claimed' ? QUEST_BY_ID[k].stages.length + 1
        : p.questState[k].stage + 1;
    }
  // v7.1 quest outcomes + secret-quest discovery (validated vs narrative)
  p.questOutcomes = {};
  if (s.questOutcomes && typeof s.questOutcomes === 'object')
    for (const [k, v] of Object.entries(s.questOutcomes).slice(0, 40))
      if (isKnown('quests', k) &&
          QUEST_BY_ID[k].outcomes?.some(o => o.id === v))
        p.questOutcomes[k] = v;
  p.discoveredQuests = knownArr('quests', s.discoveredQuests, 40)
    .filter(id => QUEST_BY_ID[id]?.secret);
  p.npcTrust = {}; if (s.npcTrust && typeof s.npcTrust === 'object')
    for (const [k, v] of Object.entries(s.npcTrust).slice(0, 40))
      if (isKnown('npcs', k)) p.npcTrust[k] = num(v, 0, -100, 100);
  p.codex = knownArr('codex', s.codex, 120);
  p.discovered = knownArr('regions', s.discovered, 12);
  if (!p.discovered.length) p.discovered = ['frostfall'];
  if (!p.discovered.includes(p.region)) p.discovered.push(p.region);
  p.shrinesLit = knownArr('shrines', s.shrinesLit, 40);
  p.bossesDead = knownArr('bosses', s.bossesDead, 12);
  p.abilities = knownArr('abilities', s.abilities, 12);
  p.endings = knownArr('endings', s.endings, 12);
  // audit7: roomsVisited/pickups/secrets/unsealedGates validated against
  // the canonical registry sets — a shaped-but-unknown id (typo, stale
  // content, hand-edited save) is dropped, not trusted. shortcuts stay
  // shape-checked: their ids include mech:/encounter:/miniboss: records
  // written by level.js extras flow, not a closed authored set.
  const shaped = v => [...new Set(arr(v, 200).filter(x =>
    typeof x === 'string' && x.length <= 80 &&
    [...REGISTRY.regions].some(r => x.startsWith(r + ':') ||
      x.startsWith(r + '-'))))];
  p.shortcuts = shaped(s.shortcuts);
  p.secrets = knownArr('secrets', s.secrets, 40);
  p.pickups = knownArr('pickups', s.pickups, 60);
  p.roomsVisited = knownArr('roomsVisited', s.roomsVisited, 60);
  p.unsealedGates = knownArr('unsealedGates', s.unsealedGates, 20);
  p.echo = s.echo && Number.isFinite(+s.echo.souls) && +s.echo.souls > 0 &&
      isKnown('regions', s.echo.region)
    ? { region: s.echo.region, x: clampSpawnX(s.echo.region, s.echo.x, 200),
        // audit7 echo cap: never more than a player can carry
        souls: Math.min(ECHO_SOULS_CAP, Math.round(+s.echo.souls)) } : null;
  p.ngPlus = Math.round(num(s.ngPlus, 0, 0, 9));
  p.tutorial = Math.round(num(s.tutorial, 0, 0, 20));
  p.extras = validateExtras(s.extras); // v7 achievements/mastery/focus/…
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
    ngPlus: s.progress.ngPlus, endings: s.progress.endings,
    savedAt: s.savedAt || 0,
    objective: s.progress.region } : null; }); }
// Continue fallback (audit9 #107): newest save across slots, by wall
// clock stamp, then play time. -1 when every slot is empty.
export function newestSlot() {
  let best = -1, bestKey = -1;
  for (const s of slotInfo()) if (s) {
    const k = (s.savedAt || 0) * 1e7 + (s.time || 0);
    if (k > bestKey) { bestKey = k; best = s.slot; } }
  return best; }
export const hasBackup = (slot = G.slot) =>
  !!validateSave(store.get(bak(slot)));
// Restore the last-good backup over the slot (audit9 #92). The current
// (possibly corrupt/newer) value is kept as the new backup first, so
// restore is itself undoable.
export function restoreBackup(slot = G.slot) {
  const b = store.get(bak(slot));
  if (!validateSave(b)) return { ok: false, reason: 'no-backup' };
  const cur = store.get(key(slot));
  store.set(key(slot), b);
  if (cur && cur !== b) store.set(bak(slot), cur);
  return { ok: true }; }
// Audit3 #12: slot selection persists AND is restored on refresh (state.js
// reads wd-slot at load; menu should call setActiveSlot, not poke G.slot).
export function setActiveSlot(slot) { return setActiveSlotState(slot); }
export const getActiveSlot = () => G.slot;
// Autosave debounce (audit9 #98): 76 call sites used to re-validate +
// JSON-write synchronously on every pickup/click. Writes coalesce for
// 1.2s; flushSave() forces (death/shrine/transition/pagehide call it
// via saveProgress({immediate:true}) or main.js pagehide hook).
let _saveTimer = null, _saveDirty = false;
export const savePending = () => _saveDirty;
export function flushSave() {
  if (_saveTimer) { clearTimeout(_saveTimer); _saveTimer = null; }
  if (!_saveDirty) return { ok: true, flushed: false };
  _saveDirty = false;
  return writeSave();
}
function writeSave() {
  if (!G.progress) return { ok: false, reason: 'no-progress' };
  const p = G.progress;
  p.region = G.region; p.spawn = P.spawn; p.spawnRegion = P.spawnRegion;
  p.mor = P.mor; p.souls = P.souls; p.hp = Math.max(1, P.hp);
  p.flasks = P.flasks; p.maxFlasks = P.maxFlasks; p.deaths = G.deaths || 0;
  p.time = G.playTime || 0; p.firstKill = !!G.firstKill;
  p.choice = G.wounded ? G.wounded.done : p.choice;
  p.echo = G.echo;
  const prev = store.get(key(G.slot));
  // Last-good backup: copy raw without re-validating on every write
  // (#98); readSlot validates the backup before trusting it.
  if (prev) store.set(bak(G.slot), prev);
  const ok = store.setJSON(key(G.slot),
    { ver: SAVE_VER, savedAt: Date.now(), progress: p });
  // audit3 #14: quota fallback is reported to the caller/UI, never silent
  const r = { ok, persistent: ok, storage: store.status() };
  try { G.ui?.onSave?.(r); } catch (e) {}
  return r;
}
export function saveProgress(opts = {}) {
  if (!G.progress) return { ok: false, reason: 'no-progress' };
  _saveDirty = true;
  try { G.ui?.onSave?.({ ok: true, pending: true }); } catch (e) {}
  if (opts.immediate) return flushSave();
  if (!_saveTimer && typeof setTimeout === 'function')
    _saveTimer = setTimeout(() => { _saveTimer = null; flushSave(); }, 1200);
  return { ok: true, pending: true };
}
export function clearSave(slot = G.slot) {
  store.remove(key(slot)); store.remove(bak(slot));
  if (slot === 0) { store.remove('wd-save'); store.remove('wd-save-bak'); } }
export const saveSettings = () => store.setJSON('wd-set', G.S);
export const saveLang = () => store.set('wd-lang', G.lang);

// ------------------------------------------------------------- NG+ (#7)
// Available after any ending (or the Sovereign's death). Keeps build:
// weapons+upgrades, relics, skills, items, attrs, abilities, codex,
// endings, souls, morality. Resets the world: region, bosses, shrines,
// quests, decisions, pickups/secrets/rooms, echo, choice.
export const canStartNgPlus = progress => !!progress &&
  ((progress.endings?.length || 0) > 0 ||
   !!progress.bossesDead?.includes('abyss-sovereign'));
export function startNgPlus(progress) {
  if (!canStartNgPlus(progress))
    return { ok: false, reason: 'ending-required' };
  const old = validateProgress(progress);
  const p = defaultProgress();
  Object.assign(p, {
    mor: old.mor, souls: old.souls, maxFlasks: old.maxFlasks,
    flaskUpgrades: old.flaskUpgrades, relicSlotBonus: old.relicSlotBonus,
    flasks: old.maxFlasks, deaths: old.deaths, time: old.time,
    firstKill: true, weapon: old.weapon, weaponsOwned: old.weaponsOwned,
    weaponUpgrades: old.weaponUpgrades, relics: old.relics,
    relicsOwned: old.relicsOwned, skills: old.skills, items: old.items,
    attrs: old.attrs, factions: old.factions, npcTrust: old.npcTrust,
    codex: old.codex, abilities: old.abilities, endings: old.endings,
    discoveredQuests: old.discoveredQuests,
    extras: old.extras,
    tutorial: old.tutorial, ngPlus: Math.min(9, old.ngPlus + 1),
  });
  p.hp = 100; // applyStats() in the game layer rescales to the kept build
  return { ok: true, progress: validateProgress(p), ngPlus: p.ngPlus };
}

// --------------------------------------- export / import (audit9 #62)
// A save code is the validated {ver, progress} JSON, base64-wrapped so
// it survives chat/clipboard. Import runs the full schema validation;
// unknown/future versions and corrupt payloads are rejected, never
// partially applied.
export function exportSave(progress) {
  const clean = validateProgress(progress);
  const json = JSON.stringify({ ver: SAVE_VER, progress: clean });
  const b64 = typeof btoa === 'function'
    ? btoa(unescape(encodeURIComponent(json)))
    : Buffer.from(json, 'utf8').toString('base64');
  return 'WD1.' + b64;
}
export function importSave(code) {
  if (typeof code !== 'string' || code.length > 200000)
    return { ok: false, reason: 'invalid-code' };
  let json = code.trim();
  if (json.startsWith('WD1.')) {
    try {
      const b64 = json.slice(4);
      json = typeof atob === 'function'
        ? decodeURIComponent(escape(atob(b64)))
        : Buffer.from(b64, 'base64').toString('utf8');
    } catch (e) { return { ok: false, reason: 'invalid-code' }; }
  }
  const s = validateSave(json);
  if (!s) return { ok: false, reason: 'schema-rejected' };
  return { ok: true, progress: s.progress };
}

// --------------------------------------- meta profile (audit9 #63)
// Achievements, codex and endings are shared across the 3 slots via a
// separate validated key. Merging is union-only, so no slot can lose
// progress another slot earned; per-slot fields stay per-slot.
const META_KEY = 'wd-meta';
export function validateMeta(raw) {
  let s = raw;
  if (typeof s === 'string') { try { s = JSON.parse(s); } catch (e) { s = null; } }
  s = s && typeof s === 'object' ? s : {};
  return {
    achievements: knownArr('achievements', s.achievements, 80),
    codex: knownArr('codex', s.codex, 160),
    endings: knownArr('endings', s.endings, 12),
  };
}
export const loadMeta = () => validateMeta(store.get(META_KEY));
export function mergeMeta(meta, progress) {
  const m = validateMeta(meta);
  const union = (a, b) => [...new Set([...(a || []), ...(b || [])])];
  return validateMeta({
    achievements: union(m.achievements,
      progress?.extras?.achievements),
    codex: union(m.codex, progress?.codex),
    endings: union(m.endings, progress?.endings),
  });
}
export function saveMeta(progress) {
  const m = mergeMeta(loadMeta(), progress);
  store.setJSON(META_KEY, m);
  return m;
}
// Apply the shared profile onto a freshly loaded progress (union).
export function applyMeta(progress, meta = loadMeta()) {
  if (!progress) return progress;
  const m = mergeMeta(meta, progress);
  progress.codex = m.codex;
  progress.endings = m.endings;
  progress.extras = progress.extras || validateExtras(null);
  progress.extras.achievements = m.achievements;
  return progress;
}

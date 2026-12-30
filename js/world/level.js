import { G, P, resetPlayerTransientState } from '../core/state.js';
import { rnd, clamp } from '../core/utils.js';
import { setMusicIntensity, setRegionMusic, setMoralityMusic, sfx,
  playSpatial } from '../audio.js';
import { burst, addShake, addDecal, updateDecals, clearDecals }
  from '../systems/particles.js';
import { toast } from '../ui/hud.js';
import { saveProgress } from '../systems/save.js';
import { scalingFor } from '../systems/difficulty.js';
import { discoverCodexFor } from '../systems/narrative.js';
import { ENEMY_RESISTANCES, ENEMY_LOOT, gateState, ITEMS, RELICS,
  WEAPONS, grantItem } from '../systems/progression.js';
import { handleQuestEvent, pollQuests } from '../systems/quests.js';
import { bossReplayRecord, BOSS_REPLAY_MODS } from '../systems/extras.js';
import { challengeEvent } from '../systems/live.js';
// Region manager (v6): regions lazy-load via dynamic import() so the initial
// download stays light; next region downloads when the current story ends.
// plats: [x,y,w,h,solid] — ground solid (sides/ceiling), ledges one-way.
export const GY = 318;
export let WORLD = 5600;
export let plats = [];
export let shrines = [];
export let traps = [], movers = [], pickups = [], npcs = [], secrets = [];
export let rooms = [], sealedGates = [];
// v7.1 world slice: named sub-area zones, shortcut doors (open from the far
// side), destructible walls/crates, ability-gated backtracking chests.
export let zones = [], shortcuts = [], destructibles = [], backtracks = [];
// v8 real levels: lever/bell/crank mechanisms (bridge + portcullis),
// trigger encounters with waves/reinforcements/lock-in, one named
// mini-boss per region, indestructible interior walls, secret clues.
export let mechanisms = [], encounters = [], miniboss = null;
export const T = { run: 295, accelG: 4600, fricG: 3000, turnG: 5600, accelA: 2600,
  fricA: 900, grav: 1900, fallMul: 1.65, apexMul: 0.55, maxFall: 980,
  jumpV: -692, jumpCut: 0.45, coyote: 0.10, buffer: 0.12,
  rollTime: 0.32, rollV0: 472, rollV1: 302,
  atk: [{ ant: .060, act: .090, rec: .140, dmg: 15, lunge: 150, poise: 1 },
        { ant: .060, act: .090, rec: .150, dmg: 17, lunge: 172, poise: 1 },
        { ant: .075, act: .100, rec: .240, dmg: 25, lunge: 212, poise: 2 }],
  heavy: { ant: .16, act: .12, rec: .34, dmg: 40, lunge: 250, poise: 4 },
  air: { ant: .05, act: .10, rec: .16, dmg: 16, lunge: 130, poise: 1 },
  plunge: { ant: .06, act: .30, rec: .22, dmg: 30, lunge: 0, poise: 3 } };
export const ENEMY_STATS = {
  husk: { hp: 46, poise: 3, souls: 60, h: 40 }, cult: { hp: 36, poise: 2, souls: 90, h: 40 },
  cultist: { hp: 36, poise: 2, souls: 90, h: 40 }, wraith: { hp: 34, poise: 2, souls: 80, h: 34 },
  brute: { hp: 130, poise: 9, souls: 160, h: 50 }, acolyte: { hp: 52, poise: 3, souls: 110, h: 40 },
  thorn: { hp: 58, poise: 4, souls: 120, h: 40 }, ember: { hp: 70, poise: 5, souls: 150, h: 44 },
  shade: { hp: 44, poise: 2, souls: 140, h: 38 }, dummy: { hp: 1e9, poise: 5, souls: 0, h: 48 },
  // shieldbearer (combat slice FSM): heavy poise, guard-forward, cathedral/ashen
  shieldbearer: { hp: 98, poise: 9, souls: 175, h: 44 } };
// ------------------------------------------------ boss identity (v7.1)
// BOSS_DEFS is the ONLY source for a main boss's hp/name/souls/poise/home
// (v8.2): region data authors mainBoss {id,x,arena} and nothing else —
// any hp/name/souls/poise a region file tried to add is ignored at spawn.
// home MUST equal the region's authored mainBoss.x (wiring test pins it);
// replay travel spawns at home-460.
// One source for intro card + HP-bar identity (render.js) + replay routing.
// ornament: 'crystal' | 'halo' | 'flame' | 'eye' drawn by render.js.
export const BOSS_DEFS = {
  'frost-guardian': { hp: 420, poise: 12, souls: 800, region: 'frostfall',
    home: 4440, name: { fa: 'نگهبان دروازه', en: 'GATE GUARDIAN' } },
  'pale-bishop': { hp: 520, poise: 10, souls: 1200, region: 'cathedral',
    home: 4860, name: { fa: 'اسقف سپید', en: 'THE PALE BISHOP' } },
  'ashen-warden': { hp: 680, poise: 16, souls: 1800, region: 'ashen',
    home: 5160, name: { fa: 'نگهبان خاکستر', en: 'ASHEN WARDEN' } },
  'abyss-sovereign': { hp: 900, poise: 18, souls: 3000, region: 'abyss',
    home: 5560, name: { fa: 'فرمانروای مغاک', en: 'ABYSS SOVEREIGN' } } };
export const BOSS_IDENTITY = {
  'frost-guardian': { ornament: 'crystal', accent: '#bfe0ff', deep: '#2c5f8a',
    fill: ['#eaf6ff', '#7fb6e8', '#1d4e79'],
    epithet: { fa: 'سپرِ سپیده‌دمِ یخ‌زده', en: 'Shield of the Frozen Dawn' } },
  'pale-bishop': { ornament: 'halo', accent: '#f0d48a', deep: '#8a6a1d',
    fill: ['#fff3cf', '#e8c96a', '#7a5510'],
    epithet: { fa: 'صدای زنگِ بی‌مؤمن', en: 'Voice of the Faithless Bell' } },
  'ashen-warden': { ornament: 'flame', accent: '#ffb066', deep: '#8a3a10',
    fill: ['#ffe0b8', '#f07a2e', '#6e2408'],
    epithet: { fa: 'آتشِ کوره‌ای که خاموش نشد', en: 'Flame of the Undying Forge' } },
  'abyss-sovereign': { ornament: 'eye', accent: '#c4a6ff', deep: '#4a2a8a',
    fill: ['#e6d9ff', '#9a6aff', '#341266'],
    epithet: { fa: 'تاجِ زیرِ همهٔ پایان‌ها', en: 'Crown Beneath Every Ending' } } };
// Unknown id must NEVER silently wear the Frost Guardian's identity
// (audit7): neutral grey identity + one console warning per unknown id.
export const BOSS_IDENTITY_UNKNOWN = { ornament: 'diamond',
  accent: '#c9c9c9', deep: '#4a4a4a',
  fill: ['#e8e8e8', '#9a9a9a', '#3a3a3a'],
  epithet: { fa: 'ناشناخته', en: 'Unknown' } };
const _warnedBossIds = new Set();
export function bossIdentity(id) {
  if (BOSS_IDENTITY[id]) return BOSS_IDENTITY[id];
  if (!_warnedBossIds.has(id)) { _warnedBossIds.add(id);
    console.warn('[white-devil] unknown boss id:', id); }
  return BOSS_IDENTITY_UNKNOWN;
}
// Resolve a region's main boss from authored mainBoss ONLY (v8.2).
// Returns {id,x,arena,def} or null. null is a real design (Crimson:
// miniboss + dash gate) — never fabricate a boss from gate/miniboss data,
// and an unknown mainBoss.id spawns nothing instead of a wrong boss.
// gate.boss, when present, must agree; on mismatch mainBoss wins + warn.
export function resolveMainBoss(data) {
  const mb = data?.mainBoss;
  if (!mb) return null;
  const def = BOSS_DEFS[mb.id];
  if (!def) { bossIdentity(mb.id); return null; } // warns once
  if (data.gate?.boss && data.gate.boss !== mb.id &&
      !_warnedBossIds.has('gate:' + data.id)) {
    _warnedBossIds.add('gate:' + data.id);
    console.warn('[white-devil] gate boss', data.gate.boss,
      '!= mainBoss', mb.id, 'in', data.id, '— mainBoss wins'); }
  const x = Number.isFinite(+mb.x) ? +mb.x : def.home;
  const arena = Array.isArray(mb.arena) && mb.arena.length === 2 &&
    mb.arena.every(Number.isFinite) && mb.arena[1] > mb.arena[0]
    ? [mb.arena[0], mb.arena[1]] : [x - 340, x + 280];
  return { id: mb.id, x, arena, def };
}

// ------------------------------------------- extras (defensive persistence)
// v7.1 fields live on G.progress.extras. validateExtras() (extras.js, owned
// by another slice) must preserve: shortcuts, broken, backtrackOpened,
// bossIntroSeen, zonesSeen, bossReplay, challengeMods, challengeWins,
// challengeBest, bossReplayWins. Until then they persist in-session and in
// any save written before a reload-validate cycle. See integrator report.
export function extrasState() {
  const pr = G.progress;
  if (!pr) return G._wdExtras || (G._wdExtras = {});
  if (!pr.extras || typeof pr.extras !== 'object') pr.extras = {};
  const ex = pr.extras;
  for (const k of ['shortcuts', 'broken', 'backtrackOpened', 'bossIntroSeen',
    'zonesSeen']) if (!Array.isArray(ex[k])) ex[k] = [];
  for (const k of ['challengeWins', 'challengeBest', 'bossReplayWins'])
    if (!ex[k] || typeof ex[k] !== 'object') ex[k] = {};
  if (!ex.challengeMods || typeof ex.challengeMods !== 'object')
    ex.challengeMods = {};
  if (!ex.counters || typeof ex.counters !== 'object') ex.counters = {};
  return ex;
}
const fa = () => G.lang === 'fa';
export function showNotice(title, sub = '', accent = '#e8c877', dur = 3.2) {
  G.notice = { title, sub, accent, t: 0, dur };
}
// Challenge modifiers: object {noHeal,noHit,weaponLock,timer} or string list
// ['no-heal','no-hit','weapon-lock:greatsword','timer:90'] (menu-friendly).
export function normalizeChallengeMods(mods) {
  const out = { noHeal: false, noHit: false, enraged: false, ngPlus: false,
    weaponLock: null, timer: 0 };
  if (Array.isArray(mods)) for (const m of mods) {
    const [k, v] = String(m).split(':');
    if (k === 'no-heal' || k === 'no_flask') out.noHeal = true;
    else if (k === 'no-hit' || k === 'no_hit') out.noHit = true;
    else if (k === 'fists') out.weaponLock = 'none'; // real unarmed weapon
    else if (k === 'enraged') out.enraged = true;
    else if (k === 'ng_plus') out.ngPlus = true;
    else if (k === 'weapon-lock') out.weaponLock = v || true;
    else if (k === 'timer') out.timer = Math.max(0, +v || 0);
  } else if (mods && typeof mods === 'object') {
    out.noHeal = !!(mods.noHeal ?? mods['no-heal'] ?? mods.no_flask);
    out.noHit = !!(mods.noHit ?? mods['no-hit'] ?? mods.no_hit);
    out.enraged = !!mods.enraged;
    out.ngPlus = !!(mods.ngPlus ?? mods.ng_plus);
    out.weaponLock = mods.weaponLock ?? mods['weapon-lock'] ??
      (mods.fists ? 'none' : null);
    out.timer = Math.max(0, +mods.timer || 0);
  }
  return out;
}
export const replayModIds = mods => Array.isArray(mods)
  ? [...new Set(mods.filter(id => BOSS_REPLAY_MODS[id]))]
  : Object.keys(BOSS_REPLAY_MODS).filter(id => mods?.[id]);
export const challengeModCount = m => !m ? 0 :
  (m.noHeal ? 1 : 0) + (m.noHit ? 1 : 0) + (m.enraged ? 1 : 0) +
  (m.ngPlus ? 1 : 0) +
  (m.weaponLock ? 1 : 0) + (m.timer > 0 ? 1 : 0);
export function challengeModLabels(m) {
  const L = [];
  if (m.noHeal) L.push(fa() ? 'بدون درمان' : 'NO HEAL');
  if (m.noHit) L.push(fa() ? 'بدون آسیب' : 'NO HIT');
  if (m.enraged) L.push(fa() ? 'خشمگین' : 'ENRAGED');
  if (m.ngPlus) L.push('NG+');
  if (m.weaponLock) L.push(m.weaponLock === 'none'
    ? (fa() ? 'مشت خالی' : 'BARE FISTS')
    : (fa() ? 'قفل سلاح' : 'WEAPON LOCK') +
      (typeof m.weaponLock === 'string' ? ' · ' + m.weaponLock : ''));
  if (m.timer > 0) L.push((fa() ? 'زمان' : 'TIMER') + ' ' + m.timer + 's');
  return L;
}

// ------------------------------------------------ cinematic camera (v7.1)
// G.cinematic = {kind:'region'|'boss', t, dur, fromX, toX, name, sub,
//   accent, ornament, full, startedAt}. render.js eases the camera
//   player -> landmark/boss -> player and draws letterbox + ornate card.
// Input is locked in updateWorld(); any key / tap skips (after 0.35s grace
// so the press that triggered entry never eats the card).
if (typeof addEventListener === 'function' && !G._cineSkipHook) {
  G._cineSkipHook = true;
  const skip = () => { G._skipCineAt = Date.now(); };
  addEventListener('keydown', skip);
  addEventListener('pointerdown', skip);
}
export function startCinematic(c) {
  G._skipCineAt = 0;
  G.cinematic = { t: 0, startedAt: Date.now(), ...c };
  G.inputLock = true;
  return G.cinematic;
}
export function endCinematic() {
  const c = G.cinematic; G.cinematic = null; G.inputLock = false;
  P.jbuf = P.atkBuf = P.rollBuf = P.healBuf = P.intBuf = P.dashBuf = 0;
  if (c?.kind === 'boss' && G.boss && !G.boss.dead) {
    G.boss.cd = Math.max(G.boss.cd || 0, 0.55); // fair first move
    setMusicIntensity(2);
  }
}
export function cinematicCamX(c, baseX) {
  if (!c) return baseX;
  const k = clamp(c.t / c.dur, 0, 1);
  const ease = x => x * x * (3 - 2 * x);
  const to = clamp(c.toX - 320, 0, Math.max(0, WORLD - 640));
  if (k < 0.38) return c.fromX + (to - c.fromX) * ease(k / 0.38);
  if (k < 0.72) return to;
  return to + (baseX - to) * ease((k - 0.72) / 0.28);
}
// Boss intro: first meeting full card, repeats short. Skippable always.
export function startBossIntro(e) {
  const ex = extrasState();
  const seen = ex.bossIntroSeen.includes(e.id);
  if (!seen) { ex.bossIntroSeen.push(e.id); saveProgress(); }
  const idn = bossIdentity(e.id);
  playSpatial('boss', e.x, e.y + 24, { range: 980 });
  addShake(seen ? 0.3 : 0.55);
  burst(e.x, e.y + 30, seen ? 22 : 44, idn.accent, 190, 1.0, -30, 3);
  return startCinematic({ kind: 'boss', dur: seen ? 1.9 : 3.4, full: !seen,
    fromX: G.cam.x, toX: e.x, bossId: e.id, ornament: idn.ornament,
    accent: idn.accent, name: e.name?.[G.lang] || e.id,
    sub: idn.epithet[G.lang] });
}
function startRegionCinematic(data, spawnX, firstVisit) {
  const lm = (data.landmarks || []).find(l => l.x > spawnX + 260) ||
    (data.landmarks || [])[0];
  const toX = lm ? lm.x : Math.min(spawnX + 720, WORLD - 200);
  return startCinematic({ kind: 'region', dur: firstVisit ? 3.0 : 1.9,
    full: firstVisit, fromX: G.cam.x, toX,
    accent: data.palette?.accent || '#e8c877', ornament: 'diamond',
    name: data.name?.[G.lang] || data.id,
    sub: data.subtitle?.[G.lang] || '' });
}
const normPlat = p => Array.isArray(p) ? p.slice(0, 5)
  : [p.x, p.y, p.w, p.h ?? (p.y >= GY ? 120 : 12), p.oneway ? 0 : (p.solid ?? (p.y >= GY ? 1 : 0))];
// v8.3 balance: frostfall warmup — the opening road hits softer while
// the player learns (x<2000: x0.55, x<3000: x0.75), full strength after.
export const warmupMulFor = (region, x) =>
  region !== 'frostfall' ? 1 : x < 2000 ? 0.55 : x < 3000 ? 0.75 : 1;
function mkEnemy(spec) {
  const type = spec.type === 'cultist' ? 'cult' : spec.type;
  const st = ENEMY_STATS[type] || ENEMY_STATS.husk;
  const sc = scalingFor(G.S, G.progress); // audit3 #7/#8 difficulty + NG+
  const hp = Math.round((spec.hp || st.hp) * (spec.elite ? 2.1 : 1) *
    (spec.phantom ? 1.6 : 1) * sc.enemyHpMul);
  return { type, x: spec.x, y: spec.y ?? (GY - st.h), vx: 0, vy: 0, hp, maxhp: hp,
    poise: spec.poise || st.poise, maxPoise: spec.poise || st.poise,
    dir: spec.dir || -1, t: rnd() * 9, state: 'idle', st: 0,
    cd: type === 'cult' || type === 'acolyte' ? 1 : 0, hurt: 0, home: spec.x,
    dead: false, hitDone: false, alert: 0, elite: !!spec.elite,
    souls: Math.round((spec.souls || st.souls) *
      (spec.elite && !spec.souls ? 3 : 1) * (spec.phantom ? 2.5 : 1) *
      sc.soulsMul),
    phantom: !!spec.phantom,
    status: {}, role: spec.role || null, h: spec.h || st.h, _lastHp: hp,
    homeY: spec.y ?? (GY - st.h), name: spec.name || null,
    miniboss: !!spec.miniboss, encounterId: spec.encounterId || null,
    // patrol (v7.1): waypoint walk while unalerted; updateWorld drives it,
    // the enemy FSM (enemies.js) takes over the moment it perceives you.
    // spec.patrol = [x1, x2] or {points:[[x,y],...], speed, pause}
    patrol: spec.patrol ? {
      points: (Array.isArray(spec.patrol) ? spec.patrol.map(x => [x, spec.y ?? (GY - st.h)])
        : (spec.patrol.points || []).map(pt => Array.isArray(pt) ? pt : [pt.x, pt.y ?? (GY - st.h)])),
      speed: (Array.isArray(spec.patrol) ? 34 : spec.patrol.speed) || 34,
      pause: (Array.isArray(spec.patrol) ? 1.6 : spec.patrol.pause) ?? 1.6,
      i: 0, wait: rnd() * 1.2 } : null,
    resistances: ENEMY_RESISTANCES[type] || null,
    loot: ENEMY_LOOT[type] || null,
    // Consumed by enemies.js hit path (was dead data before v8.3).
    damageMul: sc.enemyDamageMul *
      warmupMulFor(G.region, spec.x) * (spec.phantom ? 1.25 : 1) };
}
export function applyRegion(data) {
  G.regionData = data; G.region = data.id; WORLD = data.width || 5600;
  plats = (data.plats || []).map(normPlat);
  shrines = (data.shrines || []).map(s => typeof s === 'number'
    ? { x: s, lit: false, id: `${data.id}:${s}` }
    : { x: s.x, lit: false, id: s.id || `${data.id}:${s.x}` });
  traps = (data.traps || []).map(t => ({ ...t, t: rnd() * 2 }));
  movers = (data.movers || []).map(m => ({ ...m, ox: m.x, oy: m.y,
    ph: m.ph ?? (m.kind && m.kind !== 'pingpong' ? 0 : rnd() * 6), vx: 0, vy: 0,
    // v8 mover kinds: pingpong | falling | elevator | activated
    kind: m.kind || 'pingpong', state: 'idle', t: 0, k: 0, dir: 1 }));
  pickups = (data.pickups || []).map(p => ({ ...p,
    taken: !!G.progress?.pickups.includes(p.id) }));
  npcs = (data.npcs || []).map(n => ({ ...n }));
  rooms = (data.rooms || []).map(r => ({ ...r }));
  sealedGates = (data.sealedGates || []).map(g => ({ ...g,
    open: gateState(g, G.progress, false).open }));
  secrets = (data.secrets || []).map(s => ({ ...s,
    found: !!G.progress?.secrets.includes(s.id || `${data.id}:${s.x}`) }));
  { // v7.1 world objects, persistence applied from extras
    const ex = extrasState();
    zones = (data.zones || data.rooms || []).map(z => ({ ...z }));
    shortcuts = (data.shortcuts || []).map(sc => ({ ...sc,
      open: ex.shortcuts.includes(sc.id) }));
    destructibles = (data.destructibles || []).map(d => ({ ...d,
      hp: d.hp || (d.kind === 'wall' ? 3 : 1),
      maxhp: d.hp || (d.kind === 'wall' ? 3 : 1),
      broken: ex.broken.includes(d.id), _hitAt: -9 }));
    backtracks = (data.backtracks || []).map(b => ({ ...b,
      opened: ex.backtrackOpened.includes(b.id) }));
    // Unbroken destructibles + unopened backtrack barriers are real solid
    // plats (physics reads the same array); breaking splices the plat out.
    for (const d of destructibles) if (!d.broken) {
      d._plat = [d.x - d.w / 2, d.y - d.h, d.w, d.h, 1]; plats.push(d._plat);
    }
    for (const b of backtracks) if (!b.opened && b.barrier) {
      b._plat = [b.x + (b.barrier.dx || -34), b.y - (b.barrier.h || 140),
        b.barrier.w || 22, b.barrier.h || 140, 1];
      plats.push(b._plat);
    }
    // v8 interior walls: solid plats rendered as stone wall (the
    // destructible-wall visual) but indestructible — building shells,
    // crypt walls, arena pillars. {x,y,w,h} top-left like plats.
    for (const w of data.walls || []) {
      const d = { id: w.id || `wall:${w.x}:${w.y}`, kind: 'wall',
        x: w.x + w.w / 2, y: w.y + w.h, w: w.w, h: w.h, hp: 999,
        maxhp: 999, broken: false, indestructible: true, _hitAt: -9,
        name: w.name || null };
      d._plat = [w.x, w.y, w.w, w.h, 1]; plats.push(d._plat);
      destructibles.push(d);
    }
    // v8 mechanisms: lever/bell/crank/rune/plate. Open state persists in
    // extras.shortcuts as 'mech:<id>' (validateExtras preserves that
    // id-list; a new extras field would be dropped on reload). A closed
    // mechanism's barrier (portcullis) is a solid plat; opening removes
    // it and/or adds its bridge plat. Grouped mechanisms (3 bells)
    // release their shared barrier/bridge only when all are open.
    mechanisms = (data.mechanisms || []).map(m => ({ ...m,
      open: ex.shortcuts.includes('mech:' + m.id) }));
    for (const m of mechanisms) {
      const group = m.group
        ? mechanisms.filter(o => o.group === m.group) : [m];
      m._released = group.every(o => o.open);
      if (m.barrier && !m._released)
        m._barrierWall = barrierWall(m.barrier.x, m.barrier.y,
          m.barrier.w, m.barrier.h);
      if (m.bridge && m._released) {
        m._bridgePlat = [m.bridge.x, m.bridge.y, m.bridge.w,
          m.bridge.h ?? 14, m.bridge.oneway ? 0 : 1];
        plats.push(m._bridgePlat);
      }
    }
    // v8 encounters: trigger volumes with waves. Enemies respawn on
    // rest like the rest of the region; the reward pays once
    // (extras.broken 'encounter:<id>').
    encounters = (data.encounters || []).map(e => ({ ...e,
      state: 'idle', wave: 0, alive: [], _barriers: [],
      rewarded: ex.broken.includes('encounter:' + e.id) }));
    miniboss = data.miniboss && !ex.broken.includes(
      'miniboss:' + data.miniboss.id)
      ? { ...data.miniboss, state: 'idle', alive: null, addsDone: false,
          _barriers: [] }
      : null;
    G._zoneId = zoneAt(P.x, P.y)?.id || null; G.zoneCard = null; G.notice = null;
    G.worldPrompt = null; clearDecals();
  }
  G.enemies = (data.enemies || []).map(mkEnemy);
  if (miniboss) { // named elite; lock-in + adds driven by updateWorld
    miniboss.alive = mkEnemy({ type: miniboss.type, x: miniboss.x,
      y: miniboss.y, hp: miniboss.hp, poise: miniboss.poise,
      souls: miniboss.souls, elite: false, miniboss: true, // hp authored, no elite mul
      name: miniboss.name, dir: miniboss.dir || -1 });
    G.enemies.push(miniboss.alive);
  }
  { // v8.3 NG+ red phantoms (audit9 #46): invader elites per region,
    // count from difficulty.ngPlusProfile via scalingFor().newContent.
    const sc = scalingFor(G.S, G.progress);
    if (sc.redPhantoms > 0) {
      const spots = [0.38, 0.62, 0.82], kinds = ['shade', 'acolyte', 'brute'];
      for (let i = 0; i < sc.redPhantoms; i++) {
        const ph = mkEnemy({ type: kinds[i % kinds.length],
          x: Math.round(WORLD * spots[i]), y: GY - 44, elite: true,
          phantom: true,
          name: { fa: 'شبح سرخ', en: 'RED PHANTOM' } });
        G.enemies.push(ph);
      }
    }
  }
  if (data.training) { // training arena dummy: invulnerable, stats tracked
    G.training = G.training || { hits:0,total:0,last:0,max:0,combo:0,maxCombo:0,staggers:0,poise:5,lastAt:-9 };
    G.enemies.push({ type:'dummy', x:data.training.x,
      y:(data.training.y ?? GY)-48, vx:0, vy:0,
      hp:1e9, maxhp:1e9, poise:5, maxPoise:5, dir:-1, t:0, state:'idle', st:0,
      cd:0, hurt:0, home:data.training.x, dead:false, hitDone:false, alert:0,
      elite:false, souls:0, status:{} });
  }
  // flyers keep their authored hover height (homeY): basement shades and
  // canopy wraiths are placed by data, not clamped to the GY corridor.
  // v8.2: main boss comes from authored mainBoss only. No gate.boss /
  // cathedral-name fallback, no miniboss fabrication (Crimson = null).
  const mainBoss = resolveMainBoss(data);
  const bossId = mainBoss?.id || null;
  const bdef = mainBoss?.def || {};
  G.bossDead = bossId ? !!G.progress?.bossesDead.includes(bossId) : false;
  // Boss replay (v7.1): a defeated boss respawns for a rematch while
  // extras.bossReplay names it; gate/progress truth (bossDead) is untouched.
  const replay = extrasState().bossReplay;
  const isReplay = !!(bossId && replay && replay.bossId === bossId);
  if (bossId && (!G.bossDead || isReplay)) {
    const bx = mainBoss.x;
    const replayHpMul = isReplay && normalizeChallengeMods(
      replay.worldMods || replay.mods).ngPlus ? 1.4 : 1;
    const hp = Math.round(bdef.hp *
      scalingFor(G.S, G.progress).bossHpMul * replayHpMul);
    G.boss = { type: 'boss', id: bossId, name: bdef.name, x: bx,
      y: GY - 58, vx: 0, vy: 0, hp, maxhp: hp, poise: bdef.poise,
      maxPoise: bdef.poise, dir: -1, t: 0, state: 'sleep', st: 0,
      cd: 0, hurt: 0, awake: false, phase: 1, dead: false, hitDone: false,
      roared: false, home: bx, arena: [...mainBoss.arena],
      arenaHome: [...mainBoss.arena],
      status: {}, souls: Math.round(bdef.souls *
        scalingFor(G.S, G.progress).soulsMul),
      // audit3 #4/#5/#6 per-boss mechanics state
      weakT: 0, weak: null, finisherT: 0, armor: bossId === 'frost-guardian' ? 120 : 0,
      maxArmor: bossId === 'frost-guardian' ? 120 : 0, armorBroken: false,
      heat: 0, gravityT: 0, arenaShift: 0, h: 58, _lastHp: hp,
      replay: isReplay, introDone: false, challenge: null,
      resistances: ENEMY_RESISTANCES.boss };
  } else G.boss = null;
  const wk=(data.npcs||[]).find(n=>n.id==='wounded-knight');
  G.wounded = data.wounded ? { x: data.wounded.x ?? data.wounded, done: !!G.progress?.choice }
    : wk ? { x: wk.x, done: !!G.progress?.choice } : null;
  G.projectiles = [];
  if (data.music && setRegionMusic) setRegionMusic(data.music);
  if (G.progress && !G.progress.discovered.includes(data.id))
    G.progress.discovered.push(data.id);
  if (G.progress) discoverCodexFor(G.progress, 'region', data.id); // #17
  if (G.progress) { // quest reach/state objectives advance on region load
    handleQuestEvent(G.progress, { type: 'reach', region: data.id, x: P.x });
    pollQuests(G.progress, { region: data.id, x: P.x }); }
  shrines.forEach(s => s.lit = !!G.progress?.shrinesLit.includes(s.id));
  return data;
}
export async function loadRegion(id, spawnX, opts = {}) {
  // audit4 #1: gate-exit crossing = region_completed objective event.
  // Guarded by exit target + player actually at the exit, so fast-travel /
  // shrine rest / boss-replay travel never fake a completion.
  const prev = G.regionData;
  if (prev?.exit && prev.exit.to === id && P.x > prev.exit.x - 140 &&
      !P.dead)
    challengeEvent({ type: 'region_completed', region: prev.id, to: id });
  G.loading = true; G.ui.showLoading?.(id);
  try {
    const { loadRegion: lazy } = await import('./regions/index.js');
    const data = await lazy(id);
    const sameRegion = G.regionData && G.region === id;
    const firstVisit = !(G.progress?.discovered || []).includes(id);
    applyRegion(data);
    const sx = spawnX ?? data.spawn?.x ?? 170;
    P.x = P.safeX = sx; P.y = data.spawn?.y ?? GY - 42;
    if (G.progress) markRoomVisited(G.progress, id, sx, data, P.y);
    if (P.spawnRegion !== id) { P.spawn = sx; P.spawnRegion = id; }
    G.cam.x = clamp(P.x - 320, 0, Math.max(0, WORLD - 640)); G.cam.y = 0;
    resetPlayerTransientState('respawn'); P.ifr = Math.max(P.ifr, 0.6);
    setMusicIntensity(0);
    setMoralityMusic(P.mor);
    G._zoneId = zoneAt(P.x, P.y)?.id || null;
    // Region-entry cinematic: pan to a landmark and back, skippable.
    // Same-region reloads (shrine rest / respawn) never replay it.
    if (!sameRegion && !opts.noCinematic && G.state !== 'menu')
      startRegionCinematic(data, sx, firstVisit);
    return data;
  } finally { G.loading = false; G.ui.hideLoading?.(); }
}
// audit2 #20: reset split into player / enemies / world-progress.
export function resetEnemies() { if (G.regionData) applyRegion(G.regionData); }
export function reset(full) {
  P.x = P.spawn = P.safeX = 170; P.spawnRegion = 'frostfall'; P.y = GY - 42;
  P.hp = P.maxhp; P.st = P.maxSt; P.flasks = P.maxFlasks; P.posture = 100;
  if (full) { P.mor = 0; P.souls = 0; G.deaths = 0; G.playTime = 0; G.firstKill = false; }
  resetPlayerTransientState(full ? 'new' : 'respawn');
  G.cam.x = 0; G.cam.y = 0; G.particles = []; G.floaters = [];
  G.trauma = 0; G.hitstop = 0; setMusicIntensity(0);
}
export function mkEnemies() { resetEnemies(); }

// ------------------------------------------------ rooms + map (audit3 #23)
// v8: rooms are spatial 2D bounds {x0,x1,y0,y1} (y = player-top band);
// stacked rooms (roof / hall / basement) share x and split by y. Rooms
// without y bounds match any height (legacy data + map coverage rule).
// v8.1 overlap rule (audit6): among rooms containing the point, the
// SMALLEST area wins, so a bounded basement/ravine band beats a
// full-height room over the same x regardless of authoring order. If y
// is outside every band (jump apex above a roof band), the nearest band
// wins — never an arbitrary first-in-list room on the wrong floor.
const bandArea = r => (r.x1 - r.x0) *
  ((r.y1 ?? 480) - (r.y0 ?? -80));
export function pickRoom(list, x, y = null) {
  const inX = (list || []).filter(r => x >= r.x0 && x < r.x1);
  if (!inX.length) return null;
  if (y === null) // x-only is ambiguous when stacked: prefer the room a
    // standing hero (feet on GY) would be in, else the smallest.
    return pickRoom(list, x, GY - 42);
  const containing = inX.filter(r =>
    y >= (r.y0 ?? -Infinity) && y < (r.y1 ?? Infinity));
  if (containing.length)
    return containing.sort((a, b) => bandArea(a) - bandArea(b))[0];
  const dist = r => y < (r.y0 ?? -Infinity) ? (r.y0 - y)
    : y - ((r.y1 ?? Infinity) - 1);
  return inX.sort((a, b) => dist(a) - dist(b) ||
    bandArea(a) - bandArea(b))[0];
}
export const roomAt = (data, x, y = null) =>
  pickRoom(data?.rooms || rooms, x, y);
export function markRoomVisited(progress, regionId, x, data = G.regionData,
    y = null) {
  const room = roomAt(data, x, y);
  if (!progress || !room) return null;
  progress.roomsVisited = progress.roomsVisited || [];
  const id = `${regionId}:${room.id}`;
  if (!progress.roomsVisited.includes(id)) progress.roomsVisited.push(id);
  return room;
}
// --------------------------------- room graph (audit6: connections used)
// Authored `connections` are now a real graph: validated (dangling /
// asymmetric / self-loop / disconnected-from-spawn), pathfound for the
// map + objective hint, and consumed by mapRooms (door links drawn
// between real room centres) and the level tests (playthrough route
// must follow connections). Edges are treated as undirected for travel
// but asymmetry is reported, since authored data should say it both ways.
export function roomGraph(data) {
  const list = data?.rooms || [];
  const byId = new Map(list.map(r => [r.id, r]));
  const adj = new Map(list.map(r => [r.id, new Set()]));
  const issues = [];
  for (const r of list) for (const c of r.connections || []) {
    if (c === r.id) { issues.push(`${r.id}: self-connection`); continue; }
    if (!byId.has(c)) { issues.push(`${r.id}: dangling connection ${c}`); continue; }
    adj.get(r.id).add(c); adj.get(c).add(r.id);
    if (!(byId.get(c).connections || []).includes(r.id))
      issues.push(`${r.id} -> ${c} is not reciprocated`);
  }
  const spawnRoom = data?.spawn
    ? roomAt(data, data.spawn.x, (data.spawn.y ?? GY - 42)) : null;
  const seen = new Set(), q = spawnRoom ? [spawnRoom.id] : [];
  while (q.length) { const id = q.shift();
    if (seen.has(id)) continue; seen.add(id);
    for (const n of adj.get(id) || []) q.push(n); }
  for (const r of list) if (spawnRoom && !seen.has(r.id))
    issues.push(`${r.id}: disconnected from spawn room ${spawnRoom.id}`);
  return { byId, adj, issues, spawnRoomId: spawnRoom?.id || null,
    reachable: seen };
}
export function roomPath(data, fromId, toId) {
  const { adj, byId } = roomGraph(data);
  if (!byId.has(fromId) || !byId.has(toId)) return null;
  const prev = new Map([[fromId, null]]), q = [fromId];
  while (q.length) { const id = q.shift();
    if (id === toId) break;
    for (const n of adj.get(id) || [])
      if (!prev.has(n)) { prev.set(n, id); q.push(n); } }
  if (!prev.has(toId)) return null;
  const path = []; let cur = toId;
  while (cur) { path.unshift(cur); cur = prev.get(cur); }
  return path;
}
// Floor a shrine/NPC stands on: authored data gives only x, so infer the
// plat top under that x nearest GY (the main floor line). This is what
// assigns the icon to ONE room — the hall, not the basement under it.
export function floorYAt(data, x) {
  let best = GY, bestD = Infinity;
  for (const p of data?.plats || []) {
    if (x < p.x || x > p.x + p.w) continue;
    const d = Math.abs(p.y - GY);
    if (d < bestD) { bestD = d; best = p.y; }
  }
  return best;
}
// Map data from REAL geometry (audit6): each room carries its bounds,
// normalized rect (nx/ny/nw/nh in 0..1 over region width x [-80,480]),
// the actual platform/wall/mover segments clipped to the room, door
// links to connected room centres, and icons assigned by room (x AND
// floor y) — a shrine in the hall no longer also marks the basement.
// Menu slice: draw `geometry` segments + `links` instead of fake cells.
export function mapRooms(progress, data = G.regionData) {
  if (!data) return [];
  const visited = new Set(progress?.roomsVisited || []);
  const lit = new Set(progress?.shrinesLit || []);
  const graph = roomGraph(data);
  const W = data.width || 5600, yTop = -80, ySpan = 560;
  const norm = (x, y) => [+(x / W).toFixed(4), +((y - yTop) / ySpan).toFixed(4)];
  const icons = [];
  const pushIcon = (kind, id, x, feetY, extra = {}) => {
    const room = roomAt(data, x, feetY - 42);
    if (room) icons.push({ kind, id, x, y: feetY, roomId: room.id,
      at: norm(x, feetY), ...extra });
  };
  for (const s of data.shrines || []) {
    const x = typeof s === 'number' ? s : s.x;
    const id = typeof s === 'number' ? `${data.id}:${x}` : (s.id || `${data.id}:${x}`);
    pushIcon('shrine', id, x, floorYAt(data, x), { lit: lit.has(id) });
  }
  for (const n of data.npcs || [])
    pushIcon('npc', n.id, n.x, n.y !== undefined ? n.y + 42 : floorYAt(data, n.x));
  for (const s of data.secrets || [])
    pushIcon('secret', s.id, s.x + (s.w || 60) / 2, s.y + (s.h || 80),
      { found: !!progress?.secrets?.includes(s.id) });
  if (data.mainBoss) pushIcon('boss', data.mainBoss.id, data.mainBoss.x, GY,
    { dead: !!progress?.bossesDead?.includes(data.mainBoss.id) });
  if (data.miniboss) pushIcon('miniboss', data.miniboss.id,
    data.miniboss.x, (data.miniboss.y ?? GY - 50) + 50);
  for (const m of data.mechanisms || [])
    pushIcon('mechanism', m.id, m.x, m.y);
  for (const sc of data.shortcuts || []) {
    pushIcon('shortcut', sc.id + ':near', sc.nearX, sc.nearY ?? GY);
    pushIcon('shortcut', sc.id + ':far', sc.farX, sc.farY ?? GY);
  }
  if (data.gate) pushIcon('gate', data.gate.id, data.gate.x, GY);
  const seg = (x, y, w, h, solid, tag) => ({ x, y, w, h, solid, tag,
    at: norm(x, y), size: [+(w / W).toFixed(4), +(h / ySpan).toFixed(4)] });
  return (data.rooms || []).map(r => {
    const y0 = r.y0 ?? yTop, y1 = r.y1 ?? 480;
    const clip = (x, y, w, h, solid, tag) => {
      const cx = Math.max(x, r.x0), cw = Math.min(x + w, r.x1) - cx;
      // segment belongs to the room whose band its TOP sits in
      if (cw <= 0 || y < y0 - 2 || y >= y1) return null;
      return seg(cx, y, cw, Math.min(h, y1 - y), solid, tag);
    };
    const geometry = [
      ...(data.plats || []).map(p => clip(p.x, p.y, p.w, p.h ?? 12, !p.oneway, 'plat')),
      ...(data.walls || []).map(w => clip(w.x, w.y, w.w, w.h, true, 'wall')),
      ...(data.movers || []).map(m => clip(m.x, m.y, m.w, 12, false, 'mover:' + (m.kind || 'pingpong'))),
    ].filter(Boolean);
    const roomIcons = icons.filter(i => i.roomId === r.id);
    const centre = [(r.x0 + r.x1) / 2, (y0 + y1) / 2];
    return { ...r,
      visited: visited.has(`${data.id}:${r.id}`),
      reachable: graph.reachable.has(r.id),
      centre, at: norm(centre[0], centre[1]),
      rect: { x: r.x0, y: y0, w: r.x1 - r.x0, h: y1 - y0,
        nx: +(r.x0 / W).toFixed(4), ny: +((y0 - yTop) / ySpan).toFixed(4),
        nw: +((r.x1 - r.x0) / W).toFixed(4), nh: +((y1 - y0) / ySpan).toFixed(4) },
      geometry,
      links: [...(graph.adj.get(r.id) || [])].map(id => {
        const o = graph.byId.get(id);
        const oc = [(o.x0 + o.x1) / 2, ((o.y0 ?? yTop) + (o.y1 ?? 480)) / 2];
        return { to: id, from: norm(centre[0], centre[1]), at: norm(oc[0], oc[1]) };
      }),
      icons: roomIcons,
      // backward-compatible fields, now room-correct (not X-only)
      shrines: roomIcons.filter(i => i.kind === 'shrine').map(i => i.x),
      npcs: roomIcons.filter(i => i.kind === 'npc').map(i => i.id) };
  });
}
// ------------------------------------------- fast travel (audit3 #24)
// Only LIT shrines are destinations. No lit shrine in a region = no travel
// there, however well the player knows the region.
export function litShrines(progress, regionId = null) {
  return (progress?.shrinesLit || [])
    .map(id => { const [region, x] = String(id).split(':');
      return { id, region, x: +x }; })
    .filter(s => Number.isFinite(s.x) && (!regionId || s.region === regionId));
}
export function fastTravelTarget(progress, regionId) {
  const lit = litShrines(progress, regionId);
  return lit.length ? { region: regionId, x: lit[0].x, shrineId: lit[0].id }
    : null;
}
export const canFastTravel = (progress, regionId) =>
  !!fastTravelTarget(progress, regionId);
export function fastTravelDestinations(progress) {
  const byRegion = {};
  for (const s of litShrines(progress))
    (byRegion[s.region] = byRegion[s.region] || []).push(s);
  return byRegion;
}

// ------------------------------------------------ zones (v7.1 sub-areas)
// Same overlap rule as rooms: smallest containing band wins (ravine /
// basement / crypt over the full-height zone sharing their x), nearest
// band when y is outside all of them. Order in data no longer decides.
export const zoneAt = (x, y = null) => pickRoom(zones, x, y);
function enterZone(z) {
  G._zoneId = z.id;
  const ex = extrasState(), key = `${G.region}:${z.id}`;
  if (!ex.zonesSeen.includes(key)) ex.zonesSeen.push(key);
  G.zoneCard = { name: z.name?.[G.lang] || z.id,
    sub: z.epithet?.[G.lang] || '', accent: G.regionData?.palette?.accent,
    t: 0, dur: 3.4 };
  markRoomVisited(G.progress, G.region, P.x, G.regionData, P.y);
  // Connections in use: route from the hero's room to the gate room over
  // the authored graph (map/objective hint read G.roomRoute; null when
  // already there or the graph has no path).
  const data = G.regionData;
  if (data?.gate) {
    const here = roomAt(data, P.x, P.y);
    const goal = roomAt(data, data.gate.x, GY - 42);
    G.roomRoute = here && goal && here.id !== goal.id
      ? roomPath(data, here.id, goal.id) : null;
  }
}

// ------------------------------------------------ rewards / loot
// Item rewards go through central grantItem (audit7): stack limit is
// enforced here for destructible/backtrack/mechanism/encounter/miniboss
// loot, and overflow converts to souls at soulValue instead of vanishing
// (label says so). Returns the display label; grantRewardResult() below
// exposes the structured result for callers/tests that need overflow.
export function grantRewardResult(reward, bonusSouls = 0) {
  const pr = G.progress; let label = '', grant = null;
  const [kind, val] = String(reward || '').split(':');
  if (kind === 'souls') { P.souls += +val || 0; label = '+' + (+val || 0); }
  else if (kind === 'item' && ITEMS[val]) {
    grant = pr ? grantItem(pr, val, 1, { overflowSouls: true }) : null;
    if (grant?.soulsDelta) P.souls += grant.soulsDelta;
    label = ITEMS[val].name[G.lang] + (grant && !grant.ok
      ? (grant.soulsDelta
        ? (fa() ? ` (کیف پر — +${grant.soulsDelta} روح)`
                : ` (bag full — +${grant.soulsDelta} souls)`)
        : (fa() ? ' (کیف پر است)' : ' (bag full)'))
      : '');
  } else if (kind === 'relic' && RELICS[val]) {
    if (pr && !pr.relicsOwned.includes(val)) pr.relicsOwned.push(val);
    label = RELICS[val].name[G.lang];
  } else if (kind === 'weapon' && WEAPONS[val]) {
    // v8.3 (audit9 #56): weapons found in the world; duplicates pay out.
    if (pr && !pr.weaponsOwned.includes(val)) {
      pr.weaponsOwned.push(val);
      label = WEAPONS[val].name[G.lang];
    } else { P.souls += 600;
      label = (fa() ? 'سلاح تکراری — +۶۰۰ روح' : 'Duplicate weapon — +600 souls'); }
  } else if (kind === 'flask') {
    if (pr) pr.flaskUpgrades = Math.min(5, (pr.flaskUpgrades || 0) + 1);
    P.maxFlasks = Math.min(8, 3 + (pr?.flaskUpgrades || 0) +
      (pr?.skills?.includes('human_undying') ? 1 : 0));
    P.flasks = P.maxFlasks;
    label = fa() ? 'فلاسک بیشتر!' : 'Flask upgraded!';
  }
  if (bonusSouls) { P.souls += bonusSouls;
    label += (label ? ' · ' : '') + '+' + bonusSouls; }
  return { label, grant, kind, val };
}
export const grantReward = (reward, bonusSouls = 0) =>
  grantRewardResult(reward, bonusSouls).label;
function removePlat(ref) {
  if (!ref) return;
  const i = plats.indexOf(ref); if (i >= 0) plats.splice(i, 1);
}

// ------------------------------------------------ destructibles
function breakDestructible(d) {
  d.broken = true; removePlat(d._plat);
  const ex = extrasState();
  if (!ex.broken.includes(d.id)) ex.broken.push(d.id);
  const col = d.kind === 'wall' ? '#9aa4b4' : '#c9a44a';
  burst(d.x, d.y - d.h / 2, 34, col, 210, 0.9, 340, 3);
  burst(d.x, d.y - 8, 16, '#5a4a38', 140, 0.8, 300, 2);
  addDecal(d.x, d.y + 2, 'rubble', Math.max(20, d.w * 0.8));
  addShake(0.32); playSpatial('land', d.x, d.y - 20);
  const label = grantReward(d.loot, d.bonusSouls || 0);
  if (label) { showNotice(label, d.name?.[G.lang] || '', '#e8c877', 2.6);
    G.floaters.push({ x: d.x, y: d.y - d.h - 14, txt: label, t: 0, col: '#f2d38a' }); }
  sfx.soul?.(); saveProgress();
}
function hitDestructible(d, dmg) {
  if (d.broken || d.indestructible || G.time - d._hitAt < 0.26) return;
  d._hitAt = G.time; d.hp -= dmg;
  burst(d.x, d.y - d.h / 2, 12, d.kind === 'wall' ? '#c8d2e0' : '#e0b878',
    150, 0.55, 260, 2);
  playSpatial('clang', d.x, d.y - d.h / 2);
  addShake(0.14);
  if (d.hp <= 0) breakDestructible(d);
  else G.floaters.push({ x: d.x, y: d.y - d.h - 10,
    txt: '✦'.repeat(Math.min(d.hp, 5)), t: 0, col: '#e8c877' });
}

// ------------------------------------------------ shortcuts + backtracking
let doorCD = 0, noticeCD = 0;
function useShortcut(sc, atFar) {
  const ex = extrasState();
  if (!sc.open) {
    if (!atFar) { // near side: locked, the lever is on the far side
      if (noticeCD <= 0) { noticeCD = 2.6;
        showNotice(sc.name?.[G.lang] || '',
          fa() ? 'از سوی دیگر باز می‌شود' : 'It opens from the other side',
          '#c98a6a', 2.8);
        playSpatial('clang', sc.nearX, GY - 60); }
      return;
    }
    sc.open = true;
    if (!ex.shortcuts.includes(sc.id)) ex.shortcuts.push(sc.id);
    burst(sc.farX, GY - 70, 40, '#f2d38a', 180, 1.1, -50, 2);
    addShake(0.35); sfx.shrine?.();
    showNotice(fa() ? 'میان‌بر باز شد' : 'SHORTCUT OPENED',
      sc.name?.[G.lang] || '', '#f2d38a', 3.4);
    saveProgress(); return;
  }
  // travel through the opened door (v8: ends may sit on different
  // floors — nearY/farY are floor lines, default GY)
  const destX = atFar ? sc.nearX : sc.farX;
  const destY = (atFar ? sc.nearY : sc.farY) ?? GY;
  burst(P.x, P.y + 24, 26, '#f2d38a', 150, 0.8, -40, 2);
  P.x = P.safeX = destX; P.y = destY - 42; P.vx = P.vy = 0;
  P.dir = atFar ? 1 : -1; P.ifr = Math.max(P.ifr, 0.8);
  G.cam.x = clamp(P.x - 320, 0, Math.max(0, WORLD - 640)); G.cam.y = 0;
  doorCD = 0.9;
  burst(P.x, P.y + 24, 26, '#f2d38a', 150, 0.8, -40, 2);
  sfx.shrine?.();
  const z = zoneAt(P.x, P.y); if (z && z.id !== G._zoneId) enterZone(z);
  saveProgress();
}
function useBacktrack(b) {
  const ex = extrasState();
  const need = b.kind === 'dash' ? 'shadow-dash' : 'holy-seal';
  if (!G.progress?.abilities?.includes(need)) {
    if (noticeCD <= 0) { noticeCD = 2.6;
      showNotice(b.name?.[G.lang] || '',
        b.kind === 'dash'
          ? (fa() ? 'به گام سایه نیاز دارد — از اسقف سپید' : 'Needs Shadow Dash — from the Pale Bishop')
          : (fa() ? 'به مهر مقدس نیاز دارد — از نگهبان دروازه' : 'Needs the Holy Seal — from the Gate Guardian'),
        b.kind === 'dash' ? '#b060ff' : '#f0d48a', 3.0);
      playSpatial('telegraph', b.x, b.y - 40); }
    return;
  }
  b.opened = true; removePlat(b._plat);
  if (!ex.backtrackOpened.includes(b.id)) ex.backtrackOpened.push(b.id);
  const col = b.kind === 'dash' ? '#b060ff' : '#f0d48a';
  burst(b.x, b.y - 36, 44, col, 200, 1.1, -60, 3);
  addDecal(b.x, b.y + 2, 'holy', 26);
  addShake(0.3); sfx.shrine?.();
  const label = grantReward(b.reward, b.bonusSouls || 0);
  showNotice(label || (fa() ? 'گنجینه باز شد' : 'Cache opened'),
    b.name?.[G.lang] || '', col, 3.4);
  saveProgress();
}

// ------------------------------------------------ mechanisms (v8)
// Environmental puzzles: pull the lever / ring the bell / turn the crank
// / step the rune — a bridge rises or a portcullis opens somewhere the
// player can see or was blocked by. Grouped mechanisms release together.
const MECH_VERB = {
  lever: { fa: 'E — اهرم را بکش', en: 'E — Pull the lever' },
  bell: { fa: 'E — زنگ را بنواز', en: 'E — Ring the bell' },
  crank: { fa: 'E — چرخ را بچرخان', en: 'E — Turn the crank' },
  rune: { fa: 'E — رون را بیدار کن', en: 'E — Wake the rune' },
  plate: { fa: 'E — صفحه را فشار بده', en: 'E — Press the plate' },
};
export function mechanismReleased(m, list = mechanisms) {
  const group = m.group ? list.filter(o => o.group === m.group) : [m];
  return group.every(o => o.open);
}
function releaseMechanism(m) {
  if (m._released) return;
  m._released = true;
  if (m._barrierWall) { m._barrierWall.broken = true;
    removePlat(m._barrierWall._plat); m._barrierWall = null; }
  if (m.bridge && !m._bridgePlat) {
    m._bridgePlat = [m.bridge.x, m.bridge.y, m.bridge.w,
      m.bridge.h ?? 14, m.bridge.oneway ? 0 : 1];
    plats.push(m._bridgePlat);
    burst(m.bridge.x + m.bridge.w / 2, m.bridge.y - 10, 42, '#f2d38a',
      200, 1.1, -60, 3);
  }
  if (m.barrier)
    burst(m.barrier.x + m.barrier.w / 2, m.barrier.y + m.barrier.h / 2,
      42, '#c8d2e0', 210, 1.0, 200, 3);
}
function useMechanism(m) {
  if (m.open) return;
  m.open = true;
  const ex = extrasState();
  if (!ex.shortcuts.includes('mech:' + m.id))
    ex.shortcuts.push('mech:' + m.id);
  burst(m.x, m.y - 44, 36, G.regionData?.palette?.accent || '#f2d38a',
    190, 1.0, -70, 3);
  addShake(0.4); playSpatial('clang', m.x, m.y - 40); sfx.shrine?.();
  const group = m.group
    ? mechanisms.filter(o => o.group === m.group) : [m];
  const done = group.filter(o => o.open).length;
  if (mechanismReleased(m)) {
    for (const o of group) releaseMechanism(o);
    showNotice(m.releaseName?.[G.lang] ||
      (fa() ? 'راه باز شد' : 'THE WAY OPENS'),
      m.name?.[G.lang] || '', '#f2d38a', 3.6);
    if (m.reward) grantReward(m.reward);
  } else {
    showNotice(m.name?.[G.lang] || '',
      (fa() ? `${done} از ${group.length}` : `${done} of ${group.length}`) +
        (m.hint ? ' · ' + m.hint[G.lang] : ''), '#e8c877', 3.2);
  }
  saveProgress();
}

// ------------------------------------------------ encounters (v8)
// Trigger volumes: entering spawns a wave (reinforcements follow when a
// wave falls), optionally sealing the arena until cleared. Set pieces
// are encounters with a name card + shake. Pacing is authored in data:
// quiet/explore zones hold none, heavy zones hold lock-ins.
// A barrier plat alone renders as a thin slab (render depth rule), so
// barriers also register as indestructible stone-wall visuals.
function barrierWall(x, y, w, h) {
  const d = { id: `barrier:${x}:${y}`, kind: 'wall', x: x + w / 2,
    y: y + h, w, h, hp: 999, maxhp: 999, broken: false,
    indestructible: true, _hitAt: -9, name: null };
  d._plat = [x, y, w, h, 1]; plats.push(d._plat);
  destructibles.push(d);
  return d;
}
function dropBarriers(list) {
  for (const d of list) { d.broken = true; removePlat(d._plat); }
  list.length = 0;
}
function lockBarriers(x0, x1, floorY) {
  const out = [];
  for (const x of [x0, x1]) {
    out.push(barrierWall(x, floorY - 320, 18, 320)); // v8.2: wall-jump+dash cannot escape lock-ins
    burst(x + 9, floorY - 90, 26, '#c8d2e0', 170, 0.9, 160, 3);
  }
  return out;
}
function spawnWave(enc, specs) {
  enc.alive = (specs || []).map(spec => {
    const e = mkEnemy({ ...spec, encounterId: enc.id });
    e.alert = 1;
    G.enemies.push(e);
    burst(e.x, e.y + 20, 30, G.regionData?.palette?.accent || '#e8c877',
      180, 0.9, -60, 3);
    return e;
  });
  playSpatial('telegraph', P.x, P.y);
  G.combatT = Math.max(G.combatT || 0, 3);
}
// Lock-in fairness (audit6): warn BEFORE the seal — approaching a lock
// encounter (either side, same height band) shows the warning once per
// approach, and when the barriers drop the hero is clamped INSIDE the
// lock span so a trigger edge can never seal a wall through his body.
function lockWarning(enc, x0, x1, y0, y1) {
  const near = P.x > x0 - 190 && P.x < x1 + 190 &&
    (y0 === undefined || (P.y > y0 - 60 && P.y < (y1 ?? 9999) + 60));
  if (!near) { enc._warned = false; return; }
  const inside = P.x > x0 && P.x < x1;
  if (!inside && !enc._warned && !P.dead) {
    enc._warned = true;
    showNotice(fa() ? '⚠ راه پشت سرت بسته می‌شود' : '⚠ THE WAY BEHIND WILL SEAL',
      enc.name?.[G.lang] || (fa() ? 'تا پاک شدن دشمن‌ها' : 'Until the arena is cleared'),
      '#e0483a', 2.6);
    playSpatial('telegraph', P.x, P.y);
  }
}
const clampInsideLock = (x0, x1) => {
  P.x = clamp(P.x, x0 + 30, x1 - 12);
};
function tickEncounters() {
  for (const enc of encounters) {
    if (enc.state === 'idle') {
      if (enc.lock) lockWarning(enc, enc.lock[0], enc.lock[1] + 18,
        enc.y0, enc.y1);
      const inX = P.x > enc.x0 && P.x < enc.x1;
      const inY = enc.y0 === undefined ||
        (P.y > enc.y0 && P.y < (enc.y1 ?? 9999));
      if (inX && inY && !P.dead) {
        enc.state = 'active'; enc.wave = 0;
        if (enc.lock) {
          clampInsideLock(enc.lock[0], enc.lock[1]);
          enc._barriers = lockBarriers(enc.lock[0], enc.lock[1],
            enc.lockY ?? GY);
        }
        if (enc.name) showNotice(enc.name[G.lang] || '',
          enc.sub?.[G.lang] || '',
          G.regionData?.palette?.accent || '#e8c877', 3.2);
        if (enc.setpiece) addShake(0.55);
        spawnWave(enc, enc.waves[0]);
      }
    } else if (enc.state === 'active') {
      // Reinforcement sign (audit6): 0.9s of warning + spawn markers at
      // the authored entry points before the next wave actually arrives.
      if (enc._nextWaveT > 0) {
        enc._nextWaveT -= 1 / 60;
        if (enc._nextWaveT <= 0) spawnWave(enc, enc.waves[enc.wave]);
      } else if (enc.alive.every(e => e.dead || e.hp <= 0)) {
        enc.wave++;
        if (enc.wave < enc.waves.length) {
          enc._nextWaveT = 0.9;
          for (const spec of enc.waves[enc.wave])
            burst(spec.x, (spec.y ?? GY - 40) + 20, 18, '#e0483a',
              120, 0.9, -80, 2);
          showNotice(fa() ? 'نیروی کمکی در راه است!' : 'REINFORCEMENTS INCOMING!',
            enc.name?.[G.lang] || '', '#e0483a', 2.2);
          playSpatial('telegraph', P.x, P.y);
        } else {
          enc.state = 'done';
          dropBarriers(enc._barriers);
          if (!enc.rewarded && enc.reward) {
            enc.rewarded = true;
            const ex = extrasState();
            if (!ex.broken.includes('encounter:' + enc.id))
              ex.broken.push('encounter:' + enc.id);
            const label = grantReward(enc.reward, enc.bonusSouls || 0);
            showNotice(label || (fa() ? 'پاک شد' : 'CLEARED'),
              enc.name?.[G.lang] || '', '#f2d38a', 3.2);
            sfx.shrine?.(); saveProgress();
          }
        }
      }
    }
  }
}
function tickMiniboss() {
  const mb = miniboss;
  if (!mb || !mb.alive) return;
  const e = mb.alive;
  if (mb.state === 'idle') {
    const [a0, a1] = mb.arena || [mb.x - 320, mb.x + 320];
    lockWarning(mb, a0, a1 + 18, mb.y0, mb.y1);
    if (P.x > a0 + 30 && P.x < a1 - 30 &&
        (mb.y0 === undefined || (P.y > mb.y0 && P.y < (mb.y1 ?? 9999))) &&
        !P.dead) {
      mb.state = 'active';
      clampInsideLock(a0, a1);
      mb._barriers = lockBarriers(a0, a1, mb.lockY ?? GY);
      showNotice(mb.name?.[G.lang] || '',
        mb.sub?.[G.lang] || (fa() ? 'مینی‌باس' : 'MINI-BOSS'),
        '#e0483a', 3.6);
      addShake(0.6); playSpatial('boss', e.x, e.y + 24, { range: 900 });
      e.alert = 1; G.combatT = Math.max(G.combatT || 0, 4);
    }
  } else if (mb.state === 'active') {
    const spawnAdds = specs => {
      for (const spec of specs) {
        const add = mkEnemy({ ...spec, encounterId: mb.id });
        add.alert = 1; G.enemies.push(add);
        burst(add.x, add.y + 20, 28, '#e0483a', 180, 0.9, -60, 3);
      }
      showNotice(fa() ? 'یارانش آمدند!' : 'HIS KIN ANSWER!',
        mb.name?.[G.lang] || '', '#e0483a', 2.4);
    };
    if (!mb.addsDone && mb.adds && e.hp < e.maxhp * 0.66 && !e.dead) {
      mb.addsDone = true; spawnAdds(mb.adds);
    }
    if (!mb.adds2Done && mb.adds2 && e.hp < e.maxhp * 0.33 && !e.dead) {
      mb.adds2Done = true; spawnAdds(mb.adds2);
    }
    if (e.dead || e.hp <= 0) {
      mb.state = 'done';
      dropBarriers(mb._barriers);
      const ex = extrasState();
      if (!ex.broken.includes('miniboss:' + mb.id))
        ex.broken.push('miniboss:' + mb.id);
      const label = grantReward(mb.reward, mb.bonusSouls || 0);
      showNotice((fa() ? 'مینی‌باس افتاد' : 'MINI-BOSS FELLED') +
        (label ? ' · ' + label : ''), mb.name?.[G.lang] || '',
        '#f2d38a', 4.0);
      addShake(0.5); sfx.shrine?.(); saveProgress();
    }
  }
}
// Secret clues: standing at the clue point whispers where to look —
// secrets are found by reading the world, not by hugging every wall.
const _clueCD = new Map();
function tickSecretClues(dt) {
  for (const s of secrets) {
    if (s.found || !s.clue) continue;
    const cd = (_clueCD.get(s.id || s.x) || 0) - dt;
    _clueCD.set(s.id || s.x, cd);
    if (cd <= 0 && Math.abs(P.x - s.clue.x) < 54 &&
        Math.abs(P.y + 42 - s.clue.y) < 90) {
      _clueCD.set(s.id || s.x, 14);
      G.floaters.push({ x: s.clue.x, y: s.clue.y - 96,
        txt: s.clue.text[G.lang], t: 0, col: '#bfe0ff' });
      burst(s.clue.x, s.clue.y - 60, 16, '#bfe0ff', 110, 0.8, -50, 2);
    }
  }
}

// ------------------------------------------------ tutorial (v8)
// Teach-by-doing: every step completes ONLY by performing the action in
// the world (the old final step had done:()=>false and never completed;
// _shown flags lived on module objects and leaked across new games).
// Definitions live here (pure predicates over P/G) so tests can prove
// each step completable; loop.js drives toasts + per-run reset.
// Per-modality tutorial text (audit9 #95): touch players have no Space
// key, pad players have no J. step.touch/step.pad override per device.
export function tutorialText(step, lang, modality) {
  const fa = lang === 'fa';
  const m = step[modality === 'touch' ? 'touch'
    : modality === 'pad' ? 'pad' : 'keys'];
  return m ? m[fa ? 0 : 1] : step[lang];
}
export const TUTORIAL_STEPS = [
  { id: 'move', fa: 'حرکت: ←→ یا آنالوگ — تا زیارتگاه برو',
    en: 'Move: ←→ or stick — walk to the shrine',
    done: (p) => Math.abs(p.vx) > 120 },
  { id: 'jump', fa: 'پرش: Space — از شکاف یخ بپر',
    en: 'Jump: Space — leap the ice gap',
    done: (p) => !p.onG && p.vy < -200 },
  { id: 'attack', fa: 'حمله: J — روی آدمک تمرین یا دشمن بزن',
    en: 'Attack: J — strike the training dummy or a foe',
    done: (p) => p.atkT !== undefined },
  { id: 'heavy', fa: 'ضربه سنگین: پایین+J — گارد را می‌شکند',
    en: 'Heavy: down+J — it breaks guard',
    done: (p) => p.atkT !== undefined && p.atkKind === 'heavy' },
  { id: 'roll', fa: 'غلت: K — از میان ضربه‌ها رد شو',
    en: 'Roll: K — through attacks',
    done: (p) => p.rollT !== undefined },
  { id: 'block', fa: 'دفاع: L — لحظه آخر بزن تا دفع کنی',
    en: 'Block: L — tap late to parry',
    done: (p) => p.block > 0 },
  { id: 'heal', fa: 'درمان: Q — فلاسک جان را برمی‌گرداند',
    en: 'Heal: Q — the flask restores you',
    done: (p) => p.healT > 0 },
  { id: 'interact', fa: 'تعامل: E — زیارتگاه را روشن کن یا با کسی حرف بزن',
    en: 'Interact: E — light a shrine or speak to someone',
    done: (p, g) => (g.progress?.shrinesLit?.length || 0) > 0 ||
      !!g.progress?.choice || !!g._talkedNpc },
];
const _TUT_VARIANTS = {
  move: { touch: ['حرکت: جوی‌استیک چپ — تا زیارتگاه برو', 'Move: left stick — walk to the shrine'],
    pad: ['حرکت: استیک چپ / D-pad — تا زیارتگاه برو', 'Move: left stick / D-pad — walk to the shrine'] },
  jump: { touch: ['پرش: دکمهٔ پیکان — از شکاف یخ بپر', 'Jump: arrow button — leap the ice gap'],
    pad: ['پرش: A — از شکاف یخ بپر', 'Jump: A — leap the ice gap'] },
  attack: { touch: ['حمله: دکمهٔ شمشیر — روی آدمک یا دشمن بزن', 'Attack: sword button — strike the dummy or a foe'],
    pad: ['حمله: X — روی آدمک یا دشمن بزن', 'Attack: X — strike the dummy or a foe'] },
  heavy: { touch: ['ضربه سنگین: استیک پایین + شمشیر — گارد را می‌شکند', 'Heavy: stick down + sword — it breaks guard'],
    pad: ['ضربه سنگین: پایین + X — گارد را می‌شکند', 'Heavy: down + X — it breaks guard'] },
  roll: { touch: ['غلت: دکمهٔ چرخش — از میان ضربه‌ها رد شو', 'Roll: swirl button — through attacks'],
    pad: ['غلت: B — از میان ضربه‌ها رد شو', 'Roll: B — through attacks'] },
  block: { touch: ['دفاع: دکمهٔ سپر — لحظه آخر بزن تا دفع کنی', 'Block: shield button — tap late to parry'],
    pad: ['دفاع: LB — لحظه آخر بزن تا دفع کنی', 'Block: LB — tap late to parry'] },
  heal: { touch: ['درمان: دکمهٔ فلاسک — جان را برمی‌گرداند', 'Heal: flask button — restores you'],
    pad: ['درمان: Y — فلاسک جان را برمی‌گرداند', 'Heal: Y — the flask restores you'] },
  interact: { touch: ['تعامل: دکمهٔ دعا — زیارتگاه را روشن کن', 'Interact: pray button — light a shrine'],
    pad: ['تعامل: RB — زیارتگاه را روشن کن', 'Interact: RB — light a shrine'] },
};
for (const st of TUTORIAL_STEPS) Object.assign(st, _TUT_VARIANTS[st.id] || {});

// ------------------------------------------------ challenge reward (v7.1)
// Called from updateWorld the frame the boss is seen dead (player.js owns
// the kill path; this owns challenge/replay bookkeeping + bonus souls).
function settleBossDown(e) {
  e._settled = true;
  const ex = extrasState(), ch = e.challenge;
  if (e.arenaBoss) { saveProgress(); return; } // arena pays its own wave
  if (e.replay) {
    // Single authoritative replay settlement (audit4 #8): best time,
    // wins, anti-farm diminishing reward. Menu only observes — it must
    // not pay again. Persisted startedPlayTime survives reload, so the
    // recorded time/reward are restored, not lost or doubled.
    const br = ex.bossReplay || {};
    const secs = Math.max(1, (G.playTime || 0) -
      Math.min(br.startedPlayTime || 0, G.playTime || 0));
    const r = bossReplayRecord(br, e.id, secs, br.mods || br.lastMods || []);
    if (r.ok) {
      ex.bossReplay = { ...r.bossReplay, bossId: null, region: null,
        mods: [], worldMods: null, startedPlayTime: 0,
        prevWeapon: null };
      P.souls += r.reward.souls;
      ex.bossReplayWins[e.id] = (ex.bossReplayWins[e.id] || 0) + 1;
      ex.counters.bossReplayWins = (ex.counters.bossReplayWins || 0) + 1;
      G.floaters.push({ x: P.x, y: P.y - 44,
        txt: '+' + r.reward.souls, t: 0, col: '#ffe9a8' });
      if (br.prevWeapon && G.progress?.weapon === 'none')
        G.progress.weapon = br.prevWeapon;
    } else if (ex.bossReplay?.bossId === e.id) ex.bossReplay.bossId = null;
  }
  if (ch && challengeModCount(ch.mods) > 0) {
    if (ch.failed) {
      showNotice(fa() ? 'چالش ناتمام ماند' : 'CHALLENGE FAILED',
        ch.failReason || '', '#c96a6a', 3.2);
    } else {
      const bonus = 200 + 250 * challengeModCount(ch.mods) +
        (ch.mods.timer > 0 ? Math.round(Math.max(0, ch.timeLeft) * 5) : 0);
      P.souls += bonus;
      ex.challengeWins[e.id] = (ex.challengeWins[e.id] || 0) + 1;
      ex.counters.challengeWins = (ex.counters.challengeWins || 0) + 1;
      const secs = Math.round(ch.elapsed);
      if (!ex.challengeBest[e.id] || secs < ex.challengeBest[e.id])
        ex.challengeBest[e.id] = secs;
      showNotice(fa() ? 'چالش کامل شد' : 'CHALLENGE COMPLETE',
        `+${bonus} · ${challengeModLabels(ch.mods).join(' · ')}`,
        bossIdentity(e.id).accent, 4.2);
      G.floaters.push({ x: P.x, y: P.y - 30, txt: '+' + bonus, t: 0,
        col: '#ffe9a8' });
      sfx.shrine?.();
    }
  } else if (e.replay) {
    showNotice(fa() ? 'بازپیکار پیروز شد' : 'REMATCH WON',
      e.name?.[G.lang] || '', bossIdentity(e.id).accent, 3.4);
  }
  saveProgress();
}

// ------------------------------------------------ boss replay API (v7.1)
// Menu/shrine/training entry point. Menu agent: close panels, then
//   import { startBossReplay } from '../world/level.js'
//   startBossReplay('pale-bishop', { noHeal: true, timer: 90 })
// or window.WD_BOSS_REPLAY('pale-bishop', ['no-hit','timer:90']).
// Only defeated bosses can be replayed; the rematch spawns you healed at
// the arena approach. extras.bossReplay + extras.challengeMods are set.
export function bossReplayList() {
  const dead = G.progress?.bossesDead || [];
  return Object.keys(BOSS_DEFS).map(id => ({ id,
    name: BOSS_DEFS[id].name, region: BOSS_DEFS[id].region,
    defeated: dead.includes(id),
    wins: extrasState().bossReplayWins[id] || 0,
    challengeWins: extrasState().challengeWins[id] || 0,
    bestTime: extrasState().challengeBest[id] || null }));
}
export async function startBossReplay(bossId, mods) {
  const def = BOSS_DEFS[bossId];
  if (!def) return { ok: false, reason: 'unknown-boss' };
  if (!(G.progress?.bossesDead || []).includes(bossId))
    return { ok: false, reason: 'not-defeated' };
  const ex = extrasState();
  const ids = replayModIds(mods);
  const norm = normalizeChallengeMods(mods ?? []);
  const prev = ex.bossReplay || {};
  ex.bossReplay = { ...prev, bossId, region: def.region, mods: ids,
    worldMods: norm, startedPlayTime: G.playTime || 0,
    prevWeapon: norm.weaponLock === 'none'
      ? (G.progress.weapon === 'none' ? prev.prevWeapon || null
        : G.progress.weapon) : null,
    attempts: { ...(prev.attempts || {}),
      [bossId]: (prev.attempts?.[bossId] || 0) + 1 },
    lastMods: ids };
  // Never clobber an active challenge/daily: replay mods live in
  // bossReplay.worldMods and boss.js reads them from there.
  if (norm.weaponLock === 'none') G.progress.weapon = 'none';
  saveProgress();
  G.state = 'play';
  await loadRegion(def.region, def.home - 460, { noCinematic: true });
  P.hp = P.maxhp; P.flasks = P.maxFlasks; P.st = P.maxSt;
  const labels = challengeModLabels(norm);
  showNotice(fa() ? 'بازپیکار' : 'REMATCH',
    (def.name[G.lang] || bossId) +
      (labels.length ? ' · ' + labels.join(' · ') : ''),
    bossIdentity(bossId).accent, 3.4);
  return { ok: true, bossId, region: def.region, mods: norm };
}
export function cancelBossReplay() {
  const ex = extrasState(); const was = ex.bossReplay;
  if (was?.prevWeapon && G.progress?.weapon === 'none')
    G.progress.weapon = was.prevWeapon;
  ex.bossReplay = { ...(was || {}), bossId: null, region: null, mods: [],
    worldMods: null, startedPlayTime: 0, prevWeapon: null };
  if (G.boss?.replay) G.boss = null; // clean cancel, no ghost rematch
  saveProgress();
  return { ok: true, cancelled: was?.bossId || null };
}
G.bossReplayApi = { startBossReplay, cancelBossReplay, bossReplayList };
if (typeof window !== 'undefined' && (location.hostname === 'localhost' || location.hostname === '127.0.0.1' || new URLSearchParams(location.search).has('debug'))) {
  window.WD_BOSS_REPLAY = startBossReplay;
  window.WD_START_BOSS_REPLAY = startBossReplay;
  window.WD_CANCEL_BOSS_REPLAY = cancelBossReplay;
  window.WD_BOSS_REPLAY_LIST = bossReplayList;
}

// ------------------------------------------------ world tick (v7.1)
// Driven from render.js draw() with the sim dt (loop.js is another slice;
// integrator may instead call updateWorld(dt) from loop update and delete
// the render call — the dt guard makes a double call in one frame a no-op).
let lastWorldT = -1;
export function updateWorld(dt) {
  if (G.state !== 'play' || G.loading || !(dt > 0)) return;
  if (Math.abs(G.time - lastWorldT) < 1e-6) return;
  lastWorldT = G.time;
  dt = Math.min(dt, 0.05);
  doorCD = Math.max(0, doorCD - dt); noticeCD = Math.max(0, noticeCD - dt);
  updateDecals(dt);
  if (G.zoneCard) { G.zoneCard.t += dt;
    if (G.zoneCard.t >= G.zoneCard.dur) G.zoneCard = null; }
  if (G.notice) { G.notice.t += dt;
    if (G.notice.t >= G.notice.dur) G.notice = null; }
  // morality music follows the hero (audio scheduler also polls)
  G._morT = (G._morT || 0) - dt;
  if (G._morT <= 0) { G._morT = 0.6; setMoralityMusic(P.mor); }

  // cinematic: lock input, allow skip, advance
  const cine = G.cinematic;
  if (cine) {
    cine.t += dt;
    P.jbuf = P.atkBuf = P.rollBuf = P.healBuf = P.intBuf = P.dashBuf = 0;
    if (P.onG) P.vx = 0;
    P.ifr = Math.max(P.ifr, 0.25);
    const skip = G._skipCineAt && G._skipCineAt > cine.startedAt + 350;
    if (skip || cine.t >= cine.dur) { G._skipCineAt = 0; endCinematic(); }
    G.worldPrompt = null;
    return; // world holds its breath during the card
  }

  // zone entry toast (hysteresis: must be 20px inside the new zone)
  const z = zoneAt(P.x, P.y);
  if (z && z.id !== G._zoneId && P.x > z.x0 + 20 && P.x < z.x1 - 20 &&
      !P.dead) enterZone(z);
  else if (z && !G._zoneId) G._zoneId = z.id;

  // damage decals from hp drops (enemies, boss, hero)
  const track = (e, feetY, kind) => {
    if (e._lastHp === undefined) { e._lastHp = e.hp; return; }
    if (e.hp < e._lastHp - 0.5) {
      const big = e.dead || e.hp <= 0;
      addDecal(e.x, feetY, kind, big ? 30 : 15);
      if (big && kind === 'blood') addDecal(e.x + 18, feetY, 'blood', 18);
    }
    e._lastHp = e.hp;
  };
  for (const e of G.enemies) if (e.type !== 'dummy')
    track(e, Math.min(GY, e.y + (e.h || 40)) + 2,
      e.type === 'ember' ? 'scorch' : 'blood');
  if (G.boss) track(G.boss, GY + 2, 'blood');
  track(P, Math.min(GY, P.y + 42) + 2, 'blood');
  if (G.boss?.dead && !G.boss._settled) settleBossDown(G.boss);

  // patrols: walk waypoints while unalerted; FSM owns them once alerted
  for (const e of G.enemies) {
    const pat = e.patrol;
    if (!pat || e.dead || e.state === 'stagger' || e.state === 'windup' ||
        e.state === 'active') continue;
    const adx = Math.abs(P.x - e.x);
    if ((e.alert || 0) > 0.35 || adx < 240) continue; // perceived: FSM rules
    if (pat.wait > 0) { pat.wait -= dt; continue; }
    const pt = pat.points[pat.i % pat.points.length];
    if (!pt) continue;
    const dx = pt[0] - e.x;
    if (Math.abs(dx) < 8) {
      pat.i = (pat.i + 1) % pat.points.length;
      pat.wait = pat.pause;
      e.dir = pat.points[pat.i][0] >= e.x ? 1 : -1;
      continue;
    }
    e.dir = Math.sign(dx);
    e.x += e.dir * pat.speed * dt;
    e.home = e.x; // wander-home follows the patrol, no rubber-banding
  }

  // destructibles: melee arc / heavy / plunge / shadow dash breaks them
  const swinging = P.atkT !== undefined && !P.dead;
  for (const d of destructibles) {
    if (d.broken) continue;
    const cx = d.x, cy = d.y - d.h / 2;
    if (swinging) {
      const hx = P.x + P.dir * 46, hy = P.y + 20;
      if (Math.abs(hx - cx) < d.w / 2 + 26 && Math.abs(hy - cy) < d.h / 2 + 30)
        hitDestructible(d, P.atkKind === 'heavy' || P.atkKind === 'plunge' ? 2 : 1);
    }
    if (!d.broken && P.dashT !== undefined &&
        Math.abs(P.x - cx) < d.w / 2 + 16 && P.y + 42 > d.y - d.h &&
        P.y < d.y) hitDestructible(d, d.kind === 'crate' ? 99 : 2);
  }

  // v8 world systems tick
  tickEncounters(); tickMiniboss(); tickSecretClues(dt);
  // mechanism idle sparkle so levers/bells read as usable objects
  for (const m of mechanisms) if (!m.open &&
      Math.abs(P.x - m.x) < 420 && Math.random() < dt * 6)
    burst(m.x + (Math.random() - 0.5) * 22, m.y - 30 - Math.random() * 34,
      1, G.regionData?.palette?.accent || '#f2d38a', 26, 0.7, -34, 2);

  // interactables: mechanisms + shortcut doors + backtracking chests
  G.worldPrompt = null;
  const nearMech = mechanisms.find(m => !m.open &&
    Math.abs(P.x - m.x) < 52 && Math.abs(P.y + 42 - m.y) < 84);
  if (nearMech) {
    G.worldPrompt = { x: nearMech.x, y: nearMech.y - 118, locked: false,
      text: (MECH_VERB[nearMech.kind] || MECH_VERB.lever)[G.lang] +
        (nearMech.name ? ' · ' + nearMech.name[G.lang] : '') };
    if (P.intBuf > 0) { P.intBuf = 0; useMechanism(nearMech); }
  }
  let near = null;
  for (const sc of shortcuts) {
    if (Math.abs(P.x - sc.nearX) < 46 &&
        Math.abs(P.y + 42 - (sc.nearY ?? GY)) < 90)
      near = { sc, atFar: false, x: sc.nearX, y: sc.nearY ?? GY };
    else if (Math.abs(P.x - sc.farX) < 46 &&
        Math.abs(P.y + 42 - (sc.farY ?? GY)) < 90)
      near = { sc, atFar: true, x: sc.farX, y: sc.farY ?? GY };
  }
  let nearChest = null;
  for (const b of backtracks) if (!b.opened &&
      Math.abs(P.x - b.x) < 58 && Math.abs(P.y + 42 - b.y) < 76)
    nearChest = b;
  if (!nearMech && nearChest) {
    const need = nearChest.kind === 'dash' ? 'shadow-dash' : 'holy-seal';
    const has = !!G.progress?.abilities?.includes(need);
    G.worldPrompt = { x: nearChest.x, y: nearChest.y - 92, locked: !has,
      text: has ? (fa() ? 'E — گشودن گنجینه' : 'E — Open the cache')
        : (nearChest.kind === 'dash'
            ? (fa() ? 'شکاف تاریک — گام سایه لازم است' : 'Dark rift — needs Shadow Dash')
            : (fa() ? 'مُهر مقدس لازم است' : 'Needs the Holy Seal')) };
    if (P.intBuf > 0) { P.intBuf = 0; useBacktrack(nearChest); }
  } else if (!nearMech && near && doorCD <= 0) {
    const { sc, atFar } = near;
    G.worldPrompt = { x: near.x, y: near.y - 168, locked: !sc.open && !atFar,
      text: sc.open ? (fa() ? 'E — گذر از میان‌بر' : 'E — Take the shortcut')
        : atFar ? (fa() ? 'E — باز کردن میان‌بر' : 'E — Open the shortcut')
        : (fa() ? 'میان‌بر — از سوی دیگر باز می‌شود' : 'Shortcut — opens from the other side') };
    if (P.intBuf > 0) { P.intBuf = 0; useShortcut(sc, atFar); }
  }
}

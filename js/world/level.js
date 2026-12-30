import { G, P, resetPlayerTransientState } from '../core/state.js';
import { rnd, clamp } from '../core/utils.js';
import { setMusicIntensity, setRegionMusic } from '../audio.js';
import { scalingFor } from '../systems/difficulty.js';
import { discoverCodexFor } from '../systems/narrative.js';
import { ENEMY_RESISTANCES, ENEMY_LOOT, gateState } from '../systems/progression.js';
import { handleQuestEvent, pollQuests } from '../systems/quests.js';
// Region manager (v6): regions lazy-load via dynamic import() so the initial
// download stays light; next region downloads when the current story ends.
// plats: [x,y,w,h,solid] — ground solid (sides/ceiling), ledges one-way.
export const GY = 318;
export let WORLD = 5600;
export let plats = [];
export let shrines = [];
export let traps = [], movers = [], pickups = [], npcs = [], secrets = [];
export let rooms = [], sealedGates = [];
export const T = { run: 262, accelG: 4200, fricG: 3800, turnG: 5600, accelA: 2600,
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
  shade: { hp: 44, poise: 2, souls: 140, h: 38 }, dummy: { hp: 1e9, poise: 5, souls: 0, h: 48 } };
const normPlat = p => Array.isArray(p) ? p.slice(0, 5)
  : [p.x, p.y, p.w, p.h ?? (p.y >= GY ? 120 : 12), p.oneway ? 0 : (p.solid ?? (p.y >= GY ? 1 : 0))];
function mkEnemy(spec) {
  const type = spec.type === 'cultist' ? 'cult' : spec.type;
  const st = ENEMY_STATS[type] || ENEMY_STATS.husk;
  const sc = scalingFor(G.S, G.progress); // audit3 #7/#8 difficulty + NG+
  const hp = Math.round((spec.hp || st.hp) * (spec.elite ? 2.1 : 1) * sc.enemyHpMul);
  return { type, x: spec.x, y: spec.y ?? (GY - st.h), vx: 0, vy: 0, hp, maxhp: hp,
    poise: spec.poise || st.poise, maxPoise: spec.poise || st.poise,
    dir: spec.dir || -1, t: rnd() * 9, state: 'idle', st: 0,
    cd: type === 'cult' || type === 'acolyte' ? 1 : 0, hurt: 0, home: spec.x,
    dead: false, hitDone: false, alert: 0, elite: !!spec.elite,
    souls: Math.round(st.souls * (spec.elite ? 3 : 1) * sc.soulsMul),
    status: {}, role: spec.role || null,
    resistances: ENEMY_RESISTANCES[type] || null,
    loot: ENEMY_LOOT[type] || null, damageMul: sc.enemyDamageMul };
}
export function applyRegion(data) {
  G.regionData = data; G.region = data.id; WORLD = data.width || 5600;
  plats = (data.plats || []).map(normPlat);
  shrines = (data.shrines || []).map(s => typeof s === 'number'
    ? { x: s, lit: false, id: `${data.id}:${s}` }
    : { x: s.x, lit: false, id: s.id || `${data.id}:${s.x}` });
  traps = (data.traps || []).map(t => ({ ...t, t: rnd() * 2 }));
  movers = (data.movers || []).map(m => ({ ...m, ox: m.x, oy: m.y, ph: rnd() * 6 }));
  pickups = (data.pickups || []).map(p => ({ ...p,
    taken: !!G.progress?.pickups.includes(p.id) }));
  npcs = (data.npcs || []).map(n => ({ ...n }));
  rooms = (data.rooms || []).map(r => ({ ...r }));
  sealedGates = (data.sealedGates || []).map(g => ({ ...g,
    open: gateState(g, G.progress, false).open }));
  secrets = (data.secrets || []).map(s => ({ ...s,
    found: !!G.progress?.secrets.includes(s.id || `${data.id}:${s.x}`) }));
  G.enemies = (data.enemies || []).map(mkEnemy);
  if (data.training) { // training arena dummy: invulnerable, stats tracked
    G.training = G.training || { hits:0,total:0,last:0,max:0,combo:0,maxCombo:0,staggers:0,poise:5,lastAt:-9 };
    G.enemies.push({ type:'dummy', x:data.training.x, y:GY-48, vx:0, vy:0,
      hp:1e9, maxhp:1e9, poise:5, maxPoise:5, dir:-1, t:0, state:'idle', st:0,
      cd:0, hurt:0, home:data.training.x, dead:false, hitDone:false, alert:0,
      elite:false, souls:0, status:{} });
  }
  G.enemies.forEach(e => { if (e.type === 'wraith' || e.type === 'shade') e.y = Math.min(e.y, GY - 110); });
  const BOSS_DEFS={ 'frost-guardian':{hp:420,poise:12,souls:800,name:{fa:'نگهبان دروازه',en:'GATE GUARDIAN'}},
    'pale-bishop':{hp:520,poise:10,souls:1200,name:{fa:'اسقف سپید',en:'THE PALE BISHOP'}},
    'ashen-warden':{hp:680,poise:16,souls:1800,name:{fa:'نگهبان خاکستر',en:'ASHEN WARDEN'}},
    'abyss-sovereign':{hp:900,poise:18,souls:3000,name:{fa:'فرمانروای مغاک',en:'ABYSS SOVEREIGN'}} };
  const bossId = data.gate?.boss || data.boss?.id ||
    (data.id==='cathedral' ? 'pale-bishop' : null);
  const bdef = BOSS_DEFS[bossId] || {};
  G.bossDead = bossId ? !!G.progress?.bossesDead.includes(bossId) : false;
  if (bossId && !G.bossDead) {
    const bx = data.boss?.x || (data.gate.x - 320);
    const hp = Math.round((data.boss?.hp || bdef.hp || 360) * scalingFor(G.S, G.progress).bossHpMul);
    G.boss = { type: 'boss', id: bossId, name: data.boss?.name || bdef.name || null, x: bx,
      y: GY - 58, vx: 0, vy: 0, hp, maxhp: hp, poise: data.boss?.poise || bdef.poise || 12,
      maxPoise: data.boss?.poise || bdef.poise || 12, dir: -1, t: 0, state: 'sleep', st: 0,
      cd: 0, hurt: 0, awake: false, phase: 1, dead: false, hitDone: false,
      roared: false, home: bx, arena: data.boss?.arena || [bx - 340, bx + 280],
      status: {}, souls: Math.round((data.boss?.souls || bdef.souls || 600) *
        scalingFor(G.S, G.progress).soulsMul),
      // audit3 #4/#5/#6 per-boss mechanics state
      weakT: 0, weak: null, finisherT: 0, armor: bossId === 'frost-guardian' ? 120 : 0,
      maxArmor: bossId === 'frost-guardian' ? 120 : 0, armorBroken: false,
      heat: 0, gravityT: 0, arenaShift: 0,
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
export async function loadRegion(id, spawnX) {
  G.loading = true; G.ui.showLoading?.(id);
  try {
    const { loadRegion: lazy } = await import('./regions/index.js');
    const data = await lazy(id);
    applyRegion(data);
    const sx = spawnX ?? data.spawn?.x ?? 170;
    P.x = P.safeX = sx; P.y = data.spawn?.y ?? GY - 42;
    if (G.progress) markRoomVisited(G.progress, id, sx, data);
    if (P.spawnRegion !== id) { P.spawn = sx; P.spawnRegion = id; }
    G.cam.x = clamp(P.x - 320, 0, Math.max(0, WORLD - 640)); G.cam.y = 0;
    resetPlayerTransientState('respawn'); P.ifr = Math.max(P.ifr, 0.6);
    setMusicIntensity(0);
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
export const roomAt = (data, x) =>
  (data?.rooms || rooms).find(r => x >= r.x0 && x < r.x1) || null;
export function markRoomVisited(progress, regionId, x, data = G.regionData) {
  const room = roomAt(data, x);
  if (!progress || !room) return null;
  progress.roomsVisited = progress.roomsVisited || [];
  const id = `${regionId}:${room.id}`;
  if (!progress.roomsVisited.includes(id)) progress.roomsVisited.push(id);
  return room;
}
export function mapRooms(progress, data = G.regionData) {
  if (!data) return [];
  const visited = new Set(progress?.roomsVisited || []);
  return (data.rooms || []).map(r => ({ ...r,
    visited: visited.has(`${data.id}:${r.id}`),
    shrines: (data.shrines || []).map(s => typeof s === 'number' ? s : s.x)
      .filter(x => x >= r.x0 && x < r.x1),
    npcs: (data.npcs || []).filter(n => n.x >= r.x0 && n.x < r.x1)
      .map(n => n.id) }));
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

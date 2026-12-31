import { G, P } from '../core/state.js';
import { clamp, approach, rnd } from '../core/utils.js';
import { sfx, audioEvent, playSpatial, setMusicIntensity } from '../audio.js';
import { extrasState, normalizeChallengeMods, challengeModCount,
  startBossIntro, showNotice, GY } from '../world/level.js';
export { startBossReplay, cancelBossReplay, bossReplayList }
  from '../world/level.js';
import { collide } from '../engine/physics.js';
import { hurtPlayer, tickStatus } from './player.js';
import { updateBossBar } from '../ui/hud.js';
import { burst, addShake, addDecal } from '../systems/particles.js';
import { makeEnemyProjectile,tickPoiseRegen } from '../systems/progression.js';
import { scalingFor } from '../systems/difficulty.js';
// Bosses (audit3 #4/#5/#6): per-boss attack libraries + identity mechanics.
//  frost-guardian  armor plate: hits chip armor; break -> weak core +
//                  stagger/finisher window; shield bash, slam, charge.
//  pale-bishop     gravity well (pulls player), holy volley, teleport,
//                  spell circle; weak point = exposed halo after volley.
//  ashen-warden    heat meter: attacks build heat, overheat -> venting
//                  weak point; flame wave, hammer slam, ember rain.
//  abyss-sovereign arena shift: bounds contract/expand per phase, void
//                  rifts, teleport slash; weak point after arena shift.
// Weak point is a real component: e.weak {x,y,r,mul} while e.weakT>0;
// resolveBossDamage() applies the multiplier + armor/heat bookkeeping.
// Finisher: stagger opens e.finisherT; executeFinisher() is the interact.
export const BOSS_LIBS = {
  'frost-guardian': {
    slash: { tele: .6, dmg: 22 }, slam: { tele: .85, dmg: 30, guardBreak: true },
    charge: { tele: .7, dmg: 24 }, shieldBash: { tele: .5, dmg: 18, guardBreak: true },
    wave: { tele: .8, dmg: 18 } },
  'pale-bishop': {
    slash: { tele: .55, dmg: 20 }, volley: { tele: .9, dmg: 15 },
    gravity: { tele: .8, dmg: 10 }, teleport: { tele: .45, dmg: 24 },
    spellCircle: { tele: 1.0, dmg: 18 } },
  'ashen-warden': {
    slash: { tele: .65, dmg: 24 }, slam: { tele: .9, dmg: 32, guardBreak: true },
    flameWave: { tele: .8, dmg: 20 }, emberRain: { tele: .95, dmg: 14 },
    charge: { tele: .75, dmg: 26 } },
  'abyss-sovereign': {
    slash: { tele: .5, dmg: 26 }, teleport: { tele: .4, dmg: 28 },
    voidRift: { tele: .85, dmg: 20 }, volley: { tele: .8, dmg: 17 },
    slam: { tele: .8, dmg: 34, guardBreak: true }, arenaShift: { tele: 1.0, dmg: 0 } },
};
const FALLBACK_LIB = BOSS_LIBS['frost-guardian'];
// Hitbox sector (audit6): boss melee connects inside a facing sector
// (range + half-angle from facing), not a tall rectangle — jumping over
// the slash arc or standing behind the boss is safe.
export function bossInSector(e, range, halfDeg = 58) {
  const dx = P.x - e.x, dy = (P.y + 21) - (e.y + 29);
  const dist = Math.hypot(dx, dy);
  if (dist > range + 16) return false;
  if (dist < 30) return true;
  return Math.atan2(Math.abs(dy), dx * e.dir) * 180 / Math.PI <= halfDeg;
}
export const bossLib = e => BOSS_LIBS[e?.id] || FALLBACK_LIB;
const POOLS = {
  'frost-guardian': { 1: ['slash', 'slash', 'shieldBash', 'charge'],
    2: ['slash', 'slam', 'charge', 'shieldBash', 'wave'],
    3: ['slash', 'slam', 'charge', 'wave', 'slash', 'shieldBash'] },
  'pale-bishop': { 1: ['slash', 'volley', 'gravity'],
    2: ['slash', 'volley', 'gravity', 'teleport', 'spellCircle'],
    3: ['teleport', 'volley', 'gravity', 'spellCircle', 'slash', 'volley'] },
  'ashen-warden': { 1: ['slash', 'charge', 'flameWave'],
    2: ['slash', 'slam', 'flameWave', 'emberRain', 'charge'],
    3: ['slam', 'flameWave', 'emberRain', 'slash', 'charge', 'slam'] },
  'abyss-sovereign': { 1: ['slash', 'voidRift', 'volley'],
    2: ['slash', 'teleport', 'voidRift', 'volley', 'arenaShift'],
    3: ['teleport', 'slash', 'voidRift', 'slam', 'arenaShift', 'volley'] },
};
function pickAttack(e, adx) {
  const pools = POOLS[e.id] || POOLS['frost-guardian'];
  const pool = pools[e.phase] || pools[1];
  if (adx > 320) {
    const ranged = pool.filter(a => ['volley', 'charge', 'teleport',
      'emberRain', 'voidRift', 'gravity'].includes(a));
    if (ranged.length && rnd() < .75) return ranged[Math.floor(rnd() * ranged.length)];
  }
  if (adx < 110 && e.phase >= 2 && pool.includes('slam') && rnd() < .4) return 'slam';
  return pool[Math.floor(rnd() * pool.length)];
}
// ---- weak point + finisher + damage resolution (audit3 #4/#5) ----
export function exposeWeakPoint(e, seconds = 2.2, mul = 1.8) {
  e.weakT = seconds;
  e.weak = { x: e.x + e.dir * 2, y: e.y + 14, r: 20, mul };
  return e.weak;
}
export function bossWeakPoint(e) {
  if (!e || !(e.weakT > 0)) return null;
  // core tracks the boss body
  return { x: e.x + (e.dir || -1) * 2, y: e.y + 14, r: e.weak?.r || 20,
    mul: e.weak?.mul || 1.8 };
}
export const isWeakHit = (e, hitX, hitY) => {
  const w = bossWeakPoint(e);
  return !!w && hitX !== undefined &&
    Math.hypot(hitX - w.x, (hitY ?? w.y) - w.y) <= w.r + 14;
};
// Player layer calls this INSTEAD of raw e.hp -= dmg for bosses:
//   const r = resolveBossDamage(e, dmg, {x: P.x + P.dir*30, y: P.y+20});
//   e.hp -= r.damage;  // r.weakHit / r.armorBroken drive feedback
export function resolveBossDamage(e, dmg, hit = {}) {
  let out = Math.max(0, dmg), weakHit = false, armorBroken = false;
  // Charge armor (audit9 #18): a charging boss shrugs off 65%.
  if (e.state === 'active' && e.atkName === 'charge') {
    burst(e.x, e.y + 24, 8, '#cfd6ff', 150, 0.4, 60, 2,
      { dir: -e.dir > 0 ? 0 : Math.PI, spread: 1.2, streak: true });
    return { damage: Math.max(1, Math.round(out * 0.35)),
      weakHit, armorBroken, chargeArmored: true };
  }
  if (e.id === 'frost-guardian' && e.armor > 0 && !e.armorBroken) {
    e.armor -= out;
    // v8.3 balance (audit9): plate resistance ~55% -> 20%. The old
    // 0.45 made the first boss a 10-combo wall; 0.8 lands ~8 combos
    // with the finisher (docs/BALANCE-TTK.md).
    out = Math.round(out * 0.8);
    if (e.armor <= 0) {
      e.armor = 0; e.armorBroken = true; armorBroken = true;
      exposeWeakPoint(e, 3.2, 2.0);
      e.state = 'stagger'; e.st = 0; e.finisherT = 2.4;
      burst(e.x, e.y + 20, 40, '#cfe4ff', 220, 0.9, 60, 3);
      addDecal(e.x, GY + 2, 'rubble', 30);
      addShake(0.6); playSpatial('parry', e.x, e.y + 20);
    }
    return { damage: Math.max(1, Math.round(out)), weakHit, armorBroken,
      armorLeft: e.armor };
  }
  if (isWeakHit(e, hit.x, hit.y) || (e.weakT > 0 && hit.weak !== false &&
      hit.x === undefined)) {
    weakHit = true;
    out = Math.round(out * (bossWeakPoint(e)?.mul || 1.8));
    if (e.id === 'ashen-warden') e.heat = Math.max(0, (e.heat || 0) - 35);
  }
  return { damage: Math.max(1, Math.round(out)), weakHit, armorBroken };
}
export const finisherAvailable = (e, playerX) => !!e && !e.dead &&
  e.finisherT > 0 && (playerX === undefined || Math.abs(playerX - e.x) < 90);
// Interact during the stagger window: heavy guaranteed damage + poise reset.
// Returns damage dealt (caller subtracts / or pass apply=true).
export function executeFinisher(e, player = P) {
  if (!finisherAvailable(e, player?.x)) return { ok: false, reason: 'no-window' };
  const dmg = Math.round(Math.max(60, e.maxhp * 0.12));
  e.hp -= dmg; e.finisherT = 0; e.weakT = 0; e.weak = null;
  e.state = 'recover'; e.st = 0; e.cd = 0.9; e.poise = e.maxPoise;
  if (e.id === 'frost-guardian') { e.armor = Math.round(e.maxArmor * 0.5);
    e.armorBroken = false; }
  burst(e.x, e.y + 24, 46, '#ffe9a8', 240, 1.0, 40, 3);
  addDecal(e.x, GY + 2, 'blood', 36);
  addShake(0.7); G.hitstop = Math.max(G.hitstop, 0.14);
  playSpatial('kill', e.x, e.y + 24);
  return { ok: true, damage: dmg, killed: e.hp <= 0 };
}
function spawnProj(e, o) {
  G.projectiles.push(makeEnemyProjectile({ source: e.id, ...o }));
}
// ------------------------------------------- challenge modifiers (v7.1)
// extras.challengeMods (or the replay's mods) snapshot at fight start:
// no-heal (flask use fails), no-hit (any hp loss fails), weapon-lock
// (changing / wrong weapon fails), timer (expiry fails). Failing never
// ends the fight; success pays bonus souls in level.js settleBossDown().
function startChallenge(e) {
  const ex = extrasState();
  const mods = normalizeChallengeMods(
    e.replay ? (ex.bossReplay?.worldMods || ex.bossReplay?.mods)
      : ex.challengeMods);
  const cur = ex.challengeMods?.current || {};
  e.challenge = { mods, failed: false, failReason: '', elapsed: 0,
    timeLeft: mods.timer || 0, startHp: P.hp, startFlasks: P.flasks,
    // event-fed baselines (audit4 #10): live.combatHurt/flaskUsed feed
    // challengeMods.current; healing can no longer mask a hit.
    baseDamage: cur.damageTaken || 0, baseFlasks: cur.flasksUsed || 0,
    lockedWeapon: typeof mods.weaponLock === 'string' ? mods.weaponLock
      : mods.weaponLock ? (G.progress?.weapon || 'longsword') : null };
  if (e.challenge.lockedWeapon &&
      (G.progress?.weapon || 'longsword') !== e.challenge.lockedWeapon)
    failChallenge(e, G.lang === 'fa' ? 'سلاح قفل‌شده در دست نیست'
      : 'Locked weapon not in hand');
}
function failChallenge(e, reason) {
  const ch = e.challenge;
  if (!ch || ch.failed || challengeModCount(ch.mods) === 0) return;
  ch.failed = true; ch.failReason = reason;
  showNotice(G.lang === 'fa' ? 'چالش شکست خورد' : 'CHALLENGE FAILED',
    reason, '#c96a6a', 2.8);
  sfx.enemyTelegraph('boss',e.x,e.y);
}
function tickChallenge(e, dt) {
  const ch = e.challenge;
  if (!ch || e.dead) return;
  ch.elapsed += dt;
  if (ch.failed) return;
  const faL = G.lang === 'fa';
  const cur = extrasState().challengeMods?.current || {};
  if (ch.mods.noHit && (cur.damageTaken || 0) > ch.baseDamage + 0.5)
    failChallenge(e, faL ? 'آسیب خوردی' : 'You took a hit');
  else if (ch.mods.noHeal && ((cur.flasksUsed || 0) > ch.baseFlasks ||
      P.healT > 0))
    failChallenge(e, faL ? 'درمان کردی' : 'You healed');
  else if (ch.lockedWeapon &&
      (G.progress?.weapon || 'longsword') !== ch.lockedWeapon)
    failChallenge(e, faL ? 'سلاح عوض شد' : 'Weapon changed');
  else if (ch.mods.timer > 0) {
    ch.timeLeft = Math.max(0, ch.mods.timer - ch.elapsed);
    if (ch.timeLeft <= 0)
      failChallenge(e, faL ? 'زمان تمام شد' : 'Time expired');
  }
}
function resetBoss(e) { // leash: hero fled / died -> boss sleeps, full reset
  e.hp = e.maxhp; e._lastHp = e.hp; e.phase = 1; e.awake = false;
  e.state = 'sleep'; e.st = 0; e.vx = e.vy = 0; e.x = e.home;
  e.y = GY - 58; e.dir = -1; e.weakT = 0; e.weak = null; e.finisherT = 0;
  e.heat = 0; e.gravityT = 0; e.arenaShift = 0; e.roared = false;
  e.introDone = false; e.challenge = null; e.poise = e.maxPoise;
  if (e.id === 'frost-guardian') { e.armor = e.maxArmor; e.armorBroken = false; }
  e.arena = e.arenaHome ? [...e.arenaHome] : [e.home - 340, e.home + 280];
  if (typeof document !== 'undefined')
    document.getElementById('bossbar')?.classList.add('hidden');
  setMusicIntensity(0);
}
export function updateBoss(e, dt) {
  const dx = P.x - e.x, adx = Math.abs(dx), dy = Math.abs(P.y - e.y);
  const setSt = s => { e.state = s; e.st = 0; e.hitDone = false; };
  const sc = scalingFor(G.S, G.progress);
  tickStatus(e, dt, false); tickPoiseRegen(e, dt); updateBossBar(e);
  if (e.weakT > 0) e.weakT -= dt;
  if (e.finisherT > 0) e.finisherT -= dt;
  if (!e.awake) { collide(e, dt); return; }
  // Boss intro (v7.1): name card + camera focus, skippable, boss frozen.
  if (!e.introDone) {
    e.introDone = true; e.state = 'idle'; e.st = 0; e.vx = 0;
    startBossIntro(e); collide(e, dt); return;
  }
  if (G.cinematic?.kind === 'boss') { e.vx = 0; collide(e, dt); return; }
  if (!e.challenge) startChallenge(e);
  tickChallenge(e, dt);
  // Leash: fleeing far from the arena (or dying) resets the fight cleanly.
  if (P.dead || P.x < (e.arena?.[0] ?? e.home - 340) - 320 ||
      P.x > (e.arena?.[1] ?? e.home + 280) + 320) { // symmetric leash
    resetBoss(e); return;
  }
  e._musT = (e._musT || 0) - dt; if(e.phaseT>0)e.phaseT-=dt;
  if (e._musT <= 0) { e._musT = 0.6; setMusicIntensity(2); }
  if (e.state === 'stagger') { e.st += dt; e.vx = approach(e.vx, 0, 2400 * dt);
    e.finisherT = Math.max(e.finisherT || 0, 1.9 - e.st); // #5 window
    collide(e, dt);
    if (e.st >= 1.9) { setSt('idle'); e.poise = e.maxPoise; e.cd = 0.7 * sc.cooldownMul;
      e.finisherT = 0; } return; }
  const newPhase = e.hp < e.maxhp * 0.35 ? 3 : e.hp < e.maxhp * 0.65 ? 2 : 1;
  if (newPhase !== e.phase) { e.phase = newPhase; e.phaseT = 0.9; audioEvent('boss.phase.changed', { id: e.id });
    sfx.boss(e.id); addShake(0.65);
    G.hitstop = Math.max(G.hitstop, 0.12);
    burst(e.x, e.y + 26, 46, e.phase === 3 ? '#ff5a8a' : '#e8c9ff', 230, 1.0, 40, 3);
    if (e.id === 'abyss-sovereign') shiftArena(e);
    if (e.id === 'ashen-warden') e.heat = Math.min(100, (e.heat || 0) + 30);
    setSt('recover'); e.cd = 1.0; }
  // bishop gravity well: real pull while active
  if (e.gravityT > 0) { e.gravityT -= dt;
    if (!P.dead) { P.vx += clamp(e.x - P.x, -1, 1) * 620 * dt;
      if (adx < 60) hurtPlayer(Math.round(6 * sc.bossDamageMul), false, e.x,
        { status: 'curse', buildup: 12, fromBoss: true }); } }
  // warden heat: passive build in phase 3, vent = weak point
  if (e.id === 'ashen-warden') {
    e.heat = clamp((e.heat || 0) + dt * (e.phase === 3 ? 5 : 2), 0, 100);
    if (e.heat >= 100 && e.state !== 'stagger') {
      e.heat = 25; exposeWeakPoint(e, 2.6, 1.9);
      burst(e.x, e.y + 10, 36, '#ff8a3a', 200, 0.8, -60, 3); addShake(0.4); }
  }
  const spd = (e.phase === 3 ? 190 : e.phase === 2 ? 155 : 135) *
    (e.id === 'pale-bishop' ? 0.72 : 1) *
    (e.challenge?.mods.enraged ? 1.2 : 1); // replay enraged
  const atk = bossLib(e)[e.atkName || 'slash'] || FALLBACK_LIB.slash;
  // v8.3 balance: phase-1 boss damage x0.8 (learn the moveset first).
  const dmgOf = base => Math.max(1, Math.round(
    (base + (e.phase === 3 ? 5 : 0)) * sc.bossDamageMul *
    (e.phase === 1 ? 0.8 : 1) *
    (e.challenge?.mods.enraged ? 1.3 : 1) *
    (e.challenge?.mods.ngPlus ? 1.18 : 1)));
  if (e.state === 'windup') { e.st += dt;
    // Strafe/step-in during windup (audit9 #18): casters drift to keep
    // their ring, melee bosses step in — windup is not a statue.
    if (['volley', 'gravity', 'spellCircle', 'emberRain', 'voidRift']
        .includes(e.atkName))
      e.vx = (adx < 210 ? -e.dir : e.dir) * 62;
    else if (e.atkName === 'slash') e.vx = e.dir * 46;
    else e.vx = 0;
    const tele = atk.tele * (e.phase === 3 ? 0.78 : 1) * sc.telegraphMul;
    if (e.st >= tele) { setSt('active'); sfx.bossSwing(e.x, e.y + 24);
      if (e.id === 'ashen-warden') e.heat = clamp((e.heat || 0) + 14, 0, 100);
      if (!bossLib(e)[e.atkName]) { // no silent fallback (audit9 #30)
        if (G.debug) console.warn('boss unknown attack', e.id, e.atkName);
        e.atkName = 'slash'; }
      if (e.atkName === 'slam') { e.vy = -380; e.vx = e.dir * 200; }
      if (e.atkName === 'volley') { const holy = e.id === 'pale-bishop';
        // Bishop phase 3 (audit9 #19): five-shot sun volley.
        const shots = holy && e.phase === 3 ? [-2, -1, 0, 1, 2] : [-1, 0, 1];
        for (const i of shots)
          spawnProj(e, { x: e.x + e.dir * 30, y: e.y + 10,
            vx: e.dir * (300 + i * 40), vy: -60 + i * 55,
            kind: holy ? 'holy' : 'abyss', damage: dmgOf(atk.dmg),
            damageType: holy ? 'holy' : 'abyssal',
            status: holy ? null : 'curse', buildup: 25 });
        playSpatial('shoot', e.x, e.y + 14);
        if (holy) exposeWeakPoint(e, 1.8, 1.7); } // halo exposed
      if (e.atkName === 'wave' || e.atkName === 'flameWave') {
        spawnProj(e, { x: e.x + e.dir * 36, y: 300, vx: e.dir * 260, vy: 0,
          kind: e.atkName === 'flameWave' ? 'flame' : 'wave', ground: true,
          damage: dmgOf(atk.dmg), damageType: 'fire',
          status: 'burn', buildup: 35 });
        sfx.bossSlam(e.x, GY); addShake(0.4); // boss slam, not player land
        addDecal(e.x + e.dir * 44, GY + 2, 'scorch', 30); }
      if (e.atkName === 'gravity') { e.gravityT = 1.6; sfx.enemyTelegraph('boss',e.x,e.y);
        burst(e.x, e.y + 20, 30, '#f0d48a', 160, 0.8, 0, 2); }
      if (e.atkName === 'teleport') {
        // Afterimage (audit9 #18): the old body lingers as a ghost.
        (G.afterimages = G.afterimages || []).push(
          { x: e.x, y: e.y, dir: e.dir, id: e.id, t: 0, boss: true });
        burst(e.x, e.y + 26, 24, '#c4a6ff', 170, 0.6, 0, 2);
        e.x = clamp(P.x - e.dir * 86, ...(e.arena || [e.home - 340, e.home + 280]));
        e.dir = Math.sign(P.x - e.x) || e.dir; e.vx = e.dir * 360;
        burst(e.x, e.y + 26, 18, '#c4a6ff', 150, 0.5, 0, 2); }
      if (e.atkName === 'spellCircle') {
        for (let i = 0; i < 5; i++)
          spawnProj(e, { x: P.x + (i - 2) * 46, y: P.y - 130, vx: 0, vy: 300,
            kind: 'holy', damage: dmgOf(atk.dmg), damageType: 'holy' });
        playSpatial('shoot', e.x, e.y + 10); }
      if (e.atkName === 'emberRain') {
        for (let i = 0; i < 6; i++)
          spawnProj(e, { x: e.x + (rnd() - 0.5) * 520, y: e.y - 150,
            vx: (rnd() - 0.5) * 60, vy: 260, kind: 'flame',
            damage: dmgOf(atk.dmg), damageType: 'fire',
            status: 'burn', buildup: 30 });
        playSpatial('shoot', e.x, e.y + 10); }
      if (e.atkName === 'voidRift') {
        spawnProj(e, { x: P.x, y: 300, vx: 0, vy: 0, kind: 'rift',
          ground: true, life: 2.2, r: 26, damage: dmgOf(atk.dmg),
          damageType: 'abyssal', status: 'corruption', buildup: 35 });
        burst(P.x, 300, 26, '#a678ff', 180, 0.7, -40, 3); }
      if (e.atkName === 'arenaShift') { shiftArena(e);
        exposeWeakPoint(e, 2.0, 1.8); addShake(0.55);
        // Sovereign phase 3: the shift also tears a rift at the hero.
        if (e.phase === 3) spawnProj(e, { x: P.x, y: 300, vx: 0, vy: 0,
          kind: 'rift', ground: true, life: 2.2, r: 26,
          damage: dmgOf(20), damageType: 'abyssal',
          status: 'corruption', buildup: 35 }); }
    } }
  else if (e.state === 'active') { e.st += dt;
    if (e.atkName === 'charge') e.vx = e.dir * 430;
    else if (e.atkName === 'slash' || e.atkName === 'teleport')
      e.vx = e.dir * (e.phase === 3 ? 340 : 290);
    else if (e.atkName === 'shieldBash') e.vx = e.dir * 380;
    const reach = e.atkName === 'charge' ? 58 : e.atkName === 'shieldBash' ? 52 : 72;
    // Charge into the arena wall: self-stagger punish window (#18).
    if (e.atkName === 'charge' && e.st > 0.1 &&
        (e.wall !== 0 || e.x <= (e.arena?.[0] ?? -1e9) + 34 ||
         e.x >= (e.arena?.[1] ?? 1e9) - 34) &&
        Math.sign(e.vx) === e.dir) {
      e.state = 'stagger'; e.st = 0; e.finisherT = 1.9; e.vx = 0;
      exposeWeakPoint(e, 2.4, 1.9); addShake(0.65);
      G.hitstop = Math.max(G.hitstop, 0.12); sfx.bossSlam(e.x, GY);
      addDecal(e.x + e.dir * 30, GY + 2, 'rubble', 34);
      burst(e.x + e.dir * 30, e.y + 30, 30, '#d7e2f0', 210, 0.7, 140, 3);
      // Guardian phase 3: the crash sheds an ice wave both ways.
      if (e.id === 'frost-guardian' && e.phase === 3)
        for (const sgn of [-1, 1]) spawnProj(e,
          { x: e.x + sgn * 36, y: 300, vx: sgn * 240, vy: 0,
            kind: 'wave', ground: true, damage: dmgOf(16),
            damageType: 'frost', status: 'frost', buildup: 35 });
    }
    else if (!e.hitDone && atk.dmg > 0 && bossInSector(e, reach) &&
        !['volley', 'wave', 'flameWave', 'gravity', 'spellCircle',
          'emberRain', 'voidRift', 'arenaShift'].includes(e.atkName)) {
      e.hitDone = true;
      hurtPlayer(dmgOf(atk.dmg), false, e.x,
        { guardBreak: !!atk.guardBreak, fromBoss: true,
          unblockable: e.atkName === 'slam' && e.phase === 3 });
      if (e.atkName === 'shieldBash' && !P.dead) { // shove, not a tap
        P.vx = e.dir * 520; P.vy = Math.min(P.vy, -140); } }
    const dur = e.atkName === 'charge' ? 0.42
      : e.atkName === 'slam' ? 0.9 : 0.2;
    if (e.atkName === 'slam' && e.onG && e.st > 0.25 && !e.landed) {
      e.landed = true; sfx.bossSlam(e.x, GY); addShake(0.55);
      addDecal(e.x, GY + 2, 'scorch', 34);
      burst(e.x, e.y + 58, 26, '#d7e2f0', 190, 0.6, 160, 2);
      if (adx < 105 && P.onG && !e.hitDone) { e.hitDone = true;
        hurtPlayer(dmgOf(atk.dmg), false, e.x,
          { guardBreak: true, fromBoss: true,
            unblockable: e.phase === 3 }); }
      exposeWeakPoint(e, 2.2, 1.8); // core exposed after slam
    }
    if (e.st >= dur) { e.landed = false;
      e.comboLeft = (e.comboLeft || 0) - 1;
      if (e.atkName === 'slash' && e.comboLeft > 0 && adx < 200) {
        // Chained slash gets a fresh telegraph cue (audit9 #30).
        setSt('windup'); e.st = (bossLib(e).slash?.tele || .6) * 0.45;
        e._teleKind = 'melee'; playSpatial('telegraph', e.x, e.y + 24);
        burst(e.x + e.dir * 40, e.y + 6, 10, '#ffe9a8', 130, 0.35, 0, 2); }
      // Warden phase 3: ember rain chains straight into a flame wave.
      else if (e.id === 'ashen-warden' && e.phase === 3 &&
          e.atkName === 'emberRain' && !e._chainUsed) {
        e._chainUsed = true; e.atkName = 'flameWave';
        e._teleKind = 'ranged'; setSt('windup');
        playSpatial('telegraph', e.x, e.y + 24); }
      else { e._chainUsed = false;
        setSt('recover'); e.cd = (e.phase === 3 ? 0.55 : 0.85) * sc.cooldownMul; } } }
  else if (e.state === 'recover') { e.st += dt; e.vx = approach(e.vx, 0, 2200 * dt);
    if (e.st >= (e.phase === 1 ? 0.95 : 0.8)) setSt('idle'); }
  else {
    // Boss reads the player (audit9 #19): heal-punish + anti-camp.
    e._healPunishCD = Math.max(0, (e._healPunishCD || 0) - dt);
    e._campT = P.block && adx < 210 ? (e._campT || 0) + dt : 0;
    const lib = bossLib(e);
    const punish = P.healT > 0 && e._healPunishCD <= 0
      ? ['teleport', 'charge', 'volley', 'emberRain'].find(a => lib[a])
      : null;
    const campBreak = e._campT > 0.6
      ? ['slam', 'shieldBash', 'spellCircle', 'voidRift', 'gravity']
          .find(a => lib[a]) : null;
    if ((punish || campBreak) && e.cd <= 0.25) {
      e.dir = Math.sign(dx) || e.dir;
      e.atkName = punish || campBreak;
      if (punish) e._healPunishCD = 4;
      e._campT = 0; e.comboLeft = e.phase; setSt('windup');
      e._teleKind = lib[e.atkName]?.guardBreak ||
        e.atkName === 'spellCircle' || e.atkName === 'voidRift'
        ? 'unblockable' : 'melee';
      playSpatial('telegraph', e.x, e.y + 24);
    }
    else if (adx > 88 && !punish) { e.dir = Math.sign(dx); e.vx = e.dir * spd; }
    else if (e.cd <= 0) { e.dir = Math.sign(dx) || e.dir;
      e.atkName = pickAttack(e, adx); e.comboLeft = e.phase;
      setSt('windup');
      const a2 = lib[e.atkName] || {};
      e._teleKind = a2.guardBreak ||
          (e.atkName === 'slam' && e.phase === 3) ? 'unblockable'
        : ['volley', 'wave', 'flameWave', 'gravity', 'spellCircle',
           'emberRain', 'voidRift', 'arenaShift'].includes(e.atkName)
          ? 'ranged' : 'melee';
      playSpatial('telegraph', e.x, e.y + 24); }
    else e.vx = 0;
  }
  if (e.cd > 0) e.cd -= dt;
  collide(e, dt);
  const [a0, a1] = e.arena || [e.home - 340, e.home + 280];
  e.x = clamp(e.x, a0, a1);
  // Sovereign floats (audit9 #17): no ground contact except its dive.
  if (e.id === 'abyss-sovereign' &&
      !(e.atkName === 'slam' && e.state === 'active')) {
    const targetY = GY - 82 + Math.sin(G.time * 2.1) * 6;
    e.y += (targetY - e.y) * Math.min(1, dt * 5); e.vy = 0; e.onG = false;
  }
}
function shiftArena(e) {
  e.arenaShift = (e.arenaShift || 0) + 1;
  const shrink = e.phase === 3 ? 190 : 120;
  const base = e.arenaHome || [e.home - 340, e.home + 280];
  e.arena = e.arenaShift % 2
    ? [base[0] + shrink, base[1] - shrink]   // contracted: pressure
    : [base[0] - 40, base[1] + 40];          // expanded: breathing room
  burst(e.x, e.y + 26, 40, '#a678ff', 230, 0.9, 0, 3);
  audioEvent('boss.phase.changed');
}

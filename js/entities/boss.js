import { G, P } from '../core/state.js';
import { clamp, approach, rnd } from '../core/utils.js';
import { sfx, audioEvent } from '../audio.js';
import { collide } from '../engine/physics.js';
import { hurtPlayer, tickStatus } from './player.js';
import { updateBossBar } from '../ui/hud.js';
import { burst, addShake } from '../systems/particles.js';
// Bosses (audit2 #15,#42-49): attack library per phase, arena bounds, weak
// point after slam, stagger finisher window, real phase transitions.
const LIB = {
  slash: { tele: .6, dmg: 22 }, slam: { tele: .85, dmg: 30, guardBreak: true },
  charge: { tele: .7, dmg: 24 }, wave: { tele: .8, dmg: 18 },
  volley: { tele: .9, dmg: 14 }, leap: { tele: .65, dmg: 26 },
};
function pickAttack(e, adx) {
  const pool = e.phase === 1 ? ['slash', 'slash', 'charge']
    : e.phase === 2 ? ['slash', 'slam', 'charge', 'wave', 'leap']
    : ['slash', 'slam', 'charge', 'wave', 'volley', 'leap', 'slash'];
  if (adx > 300) return rnd() < .5 ? 'charge' : (e.phase >= 2 ? 'volley' : 'charge');
  if (adx < 110 && e.phase >= 2 && rnd() < .4) return 'slam';
  return pool[Math.floor(rnd() * pool.length)];
}
export function updateBoss(e, dt) {
  const dx = P.x - e.x, adx = Math.abs(dx), dy = Math.abs(P.y - e.y);
  const setSt = s => { e.state = s; e.st = 0; e.hitDone = false; };
  tickStatus(e, dt, false); updateBossBar(e);
  if (!e.awake) { collide(e, dt); return; }
  if (e.state === 'stagger') { e.st += dt; e.vx = approach(e.vx, 0, 2400 * dt);
    collide(e, dt);
    if (e.st >= 1.9) { setSt('idle'); e.poise = e.maxPoise; e.cd = 0.7; } return; }
  const newPhase = e.hp < e.maxhp * 0.35 ? 3 : e.hp < e.maxhp * 0.65 ? 2 : 1;
  if (newPhase !== e.phase) { e.phase = newPhase; // real transition
    sfx.boss(); audioEvent('boss.phase.changed'); addShake(0.65);
    G.hitstop = Math.max(G.hitstop, 0.12);
    burst(e.x, e.y + 26, 46, e.phase === 3 ? '#ff5a8a' : '#e8c9ff', 230, 1.0, 40, 3);
    setSt('recover'); e.cd = 1.0; }
  const spd = e.phase === 3 ? 190 : e.phase === 2 ? 155 : 135;
  const atk = LIB[e.atkName || 'slash'];
  if (e.state === 'windup') { e.st += dt; e.vx = 0;
    const tele = atk.tele * (e.phase === 3 ? 0.78 : 1);
    if (e.st >= tele) { setSt('active'); sfx.swing();
      if (e.atkName === 'leap') { e.vy = -600; e.vx = e.dir * 260; }
      if (e.atkName === 'slam') { e.vy = -380; e.vx = e.dir * 170; }
      if (e.atkName === 'volley') { for (let i = -1; i <= 1; i++)
        G.projectiles.push({ x: e.x + e.dir * 30, y: e.y + 10,
          vx: e.dir * (300 + i * 40), vy: -60 + i * 55, t: 0, kind: 'abyss' });
        sfx.shoot(); }
      if (e.atkName === 'wave') { G.projectiles.push({ x: e.x + e.dir * 36,
        y: 300, vx: e.dir * 260, vy: 0, t: 0, kind: 'wave', ground: true });
        sfx.land(); addShake(0.4); } } }
  else if (e.state === 'active') { e.st += dt;
    if (e.atkName === 'charge') e.vx = e.dir * 430;
    else if (e.atkName === 'slash') e.vx = e.dir * (e.phase === 3 ? 340 : 290);
    const reach = e.atkName === 'charge' ? 58 : 72;
    if (!e.hitDone && (P.x - e.x) * e.dir > -10 && (P.x - e.x) * e.dir < reach && dy < 88) {
      e.hitDone = true;
      hurtPlayer(atk.dmg + (e.phase === 3 ? 5 : 0), false, e.x,
        { guardBreak: !!atk.guardBreak, unblockable: e.atkName === 'slam' && e.phase === 3 }); }
    const dur = e.atkName === 'charge' ? 0.42 : e.atkName === 'leap' || e.atkName === 'slam' ? 0.9 : 0.2;
    if ((e.atkName === 'slam' || e.atkName === 'leap') && e.onG && e.st > 0.25 && !e.landed) {
      e.landed = true; sfx.land(); addShake(0.55);
      burst(e.x, e.y + 58, 26, '#d7e2f0', 190, 0.6, 160, 2);
      if (adx < 105 && P.onG && !e.hitDone) { e.hitDone = true;
        hurtPlayer(atk.dmg, false, e.x, { guardBreak: true }); }
      e.weakT = 2.2; // core exposed: weak point window
    }
    if (e.st >= dur) { e.landed = false;
      e.comboLeft = (e.comboLeft || 0) - 1;
      if (e.atkName === 'slash' && e.comboLeft > 0 && adx < 200) {
        setSt('windup'); e.st = LIB.slash.tele * 0.45; }
      else { setSt('recover'); e.cd = e.phase === 3 ? 0.55 : 0.85; } } }
  else if (e.state === 'recover') { e.st += dt; e.vx = approach(e.vx, 0, 2200 * dt);
    if (e.st >= (e.phase === 1 ? 0.95 : 0.8)) setSt('idle'); }
  else if (adx > 88) { e.dir = Math.sign(dx); e.vx = e.dir * spd; }
  else if (e.cd <= 0) { e.dir = Math.sign(dx) || e.dir;
    e.atkName = pickAttack(e, adx); e.comboLeft = e.phase; setSt('windup');
    sfx.telegraph(); }
  else e.vx = 0;
  if (e.weakT > 0) e.weakT -= dt;
  collide(e, dt);
  const [a0, a1] = e.arena || [e.home - 340, e.home + 280];
  e.x = clamp(e.x, a0, a1);
}

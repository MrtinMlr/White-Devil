// White Devil v8.3 PASS 2 combat tests (audit9 items 1-40):
// cancel consumer, combo length, deflect grades/riposte, poise,
// pogo, swap lockout, cast range, second attacks, boss reads,
// step-up, base dash gates, TTK unchanged.
// Run: node tests/combat.test.mjs
import assert from 'node:assert';
let pass = 0;
const t = (name, fn) => { try { fn(); pass++; console.log('ok', name); }
  catch (e) { console.error('FAIL', name, e.message); process.exitCode = 1; } };

globalThis.localStorage = { _m: new Map(),
  getItem(k) { return this._m.get(k) ?? null; },
  setItem(k, v) { this._m.set(k, String(v)); },
  removeItem(k) { this._m.delete(k); } };
globalThis.document = { getElementById: () => null,
  querySelector: () => null, querySelectorAll: () => [],
  createElement: () => ({ style: {}, classList:
    { add() {}, remove() {}, toggle() {} }, setAttribute() {} }),
  body: { classList: { toggle() {}, add() {}, remove() {} } } };

const prog = await import('../js/systems/progression.js');
const extras = await import('../js/systems/extras.js');
const { G, P } = await import('../js/core/state.js');
const save = await import('../js/systems/save.js');
G.progress = save.defaultProgress(); G.state = 'play';
const level = await import('../js/world/level.js');
await level.loadRegion('frostfall');
const player = await import('../js/entities/player.js');
const enemies = await import('../js/entities/enemies.js');
const boss = await import('../js/entities/boss.js');

function resetPlayer(x = 400, y = 276) {
  Object.assign(P, { x, y, vx: 0, vy: 0, dir: 1, hp: 100, maxhp: 100,
    st: 100, maxSt: 100, onG: true, dead: 0, ifr: 0, block: 0, blockT: 0,
    healT: 0, atkT: undefined, _atkDef: null, rollT: undefined, rollCD: 0,
    dashT: undefined, dashCD: 0, atkBuf: 0, rollBuf: 0, counterT: 0,
    _staggerT: 0, posture: 100 });
  G.keys = {}; G.touchK = {}; G.stickX = 0; G.stickY = 0;
}

t('cancel data: every attack cancels at startup+active into actions', () => {
  for (const w of Object.values(prog.WEAPONS))
    for (const a of [...w.combo, w.heavy, w.air, w.plunge]) {
      assert.equal(a.cancel.at, +(a.startup + a.active).toFixed(3));
      assert.ok(a.cancel.into.includes('roll'));
    }
  const ls = prog.WEAPONS.longsword.combo[0];
  assert.equal(prog.cancelReady(ls, ls.cancel.at - 0.01, 'combo'), false);
  assert.equal(prog.cancelReady(ls, ls.cancel.at, 'combo'), true);
  assert.equal(prog.cancelReady(ls, ls.cancel.at, 'roll'), true);
  // finisher cannot chain into combo, only roll/block/skill
  const fin = prog.WEAPONS.longsword.combo[2];
  assert.equal(prog.cancelReady(fin, fin.cancel.at, 'combo'), false);
  assert.equal(prog.cancelReady(fin, fin.cancel.at, 'roll'), true);
});

t('combo length: daggers 4th hit reachable, others wrap at 3', () => {
  assert.equal(prog.WEAPONS.daggers.combo.length, 4);
  let i = 0; const seq = [0];
  for (let k = 0; k < 4; k++) { i = prog.nextComboIndex(i, 4); seq.push(i); }
  assert.deepEqual(seq, [0, 1, 2, 3, 0]);
  assert.equal(prog.nextComboIndex(2, 3), 0);
  assert.ok(prog.WEAPONS.daggers.combo[3].statusBuildup.bleed >= 22);
});

t('cancel chain integration: buffered attack chains at cancel.at', () => {
  resetPlayer(); G.progress.weapon = 'longsword'; player.invalidateStats();
  player.startAttack(0); P.atkBuf = 0.30;
  let chained = -1;
  for (let i = 0; i < 40 && chained < 0; i++) {
    player.updatePlayer(1 / 60);
    if (P.combo === 1) chained = i;
  }
  assert.ok(chained > 0 && chained < 14,
    `chained at frame ${chained}, before full recovery (~17)`);
});

t('roll-cancel from cancel.at with 0.25s buffer', () => {
  resetPlayer(); player.startAttack(0);
  for (let i = 0; i < 12; i++) player.updatePlayer(1 / 60);
  P.rollBuf = 0.25; player.updatePlayer(1 / 60);
  assert.notEqual(P.rollT, undefined);
  assert.equal(P.atkT, undefined);
});

t('deflect grades: perfect/good/late/miss + riposte windows', () => {
  assert.equal(extras.deflectGrade(0.01).grade, 'perfect');
  assert.equal(extras.deflectGrade(0.01).riposteWindow, 1.6);
  assert.equal(extras.deflectGrade(0.10).grade, 'good');
  assert.equal(extras.deflectGrade(0.10).riposteWindow, 1.1);
  assert.equal(extras.deflectGrade(0.17).grade, 'late');
  assert.equal(extras.deflectGrade(0.17).riposteWindow, 0.6);
  assert.equal(extras.deflectGrade(0.30).grade, 'miss');
});

t('parry integration: perfect grade, gold flash, riposte lunge', () => {
  resetPlayer(); P.block = 1; P.blockT = 0.01;
  player.hurtPlayer(20, false, P.x + 30);
  assert.equal(P.hp, 100);
  assert.equal(P._riposteGrade, 'perfect');
  assert.equal(P.counterT, 1.6);
  assert.ok(P._goldFlash > 0);
  player.startAttack(0);
  assert.equal(player.atkDef().riposte, true);
  assert.ok(player.atkDef().lunge >= 250);
});

t('per-weapon hitstop/shake scale with poise', () => {
  assert.ok(prog.hitstopForPoise(1) < prog.hitstopForPoise(3));
  assert.ok(prog.hitstopForPoise(3) < prog.hitstopForPoise(5));
  assert.ok(prog.shakeForPoise(1) < prog.shakeForPoise(4));
  const dag = prog.WEAPONS.daggers.combo[0].poise;
  const gs = prog.WEAPONS.greatsword.combo[0].poise;
  assert.ok(prog.hitstopForPoise(gs) > prog.hitstopForPoise(dag) * 2);
});

t('poise regen after 2s + cumulative stagger resistance cap +3', () => {
  const e = { poise: 1, maxPoise: 3, state: 'idle', dead: false };
  for (let i = 0; i < 60; i++) prog.tickPoiseRegen(e, 1 / 60);
  assert.equal(e.poise, 1); // still inside the 2s delay
  for (let i = 0; i < 120; i++) prog.tickPoiseRegen(e, 1 / 60);
  assert.ok(e.poise > 1.9 && e.poise <= 3);
  for (let i = 0; i < 6; i++) prog.applyStaggerResistance(e);
  assert.equal(e.maxPoise, 6); // base 3 + cap 3
});

t('pogo: air hit bounces and refunds air dash', () => {
  const husk = G.enemies.find(e => e.type === 'husk' && !e.dead);
  resetPlayer(husk.x - 40, husk.y - 30);
  P.onG = false; P.vy = 200; P.airDashes = 1;
  player.startAttack(0, 'air'); P.atkT = 0.06;
  player.swingHitbox(player.atkDef());
  assert.equal(P.vy, prog.POGO_VY);
  assert.equal(P.airDashes, 0);
});

t('weapon swap lockout + snapshot survives a swap', () => {
  resetPlayer(); G.progress.weapon = 'greatsword';
  player.invalidateStats(); player.startAttack(0, 'heavy');
  const snapDmg = player.atkDef().dmg;
  assert.equal(prog.weaponSwapLocked(P), true);
  G.progress.weapon = 'daggers'; player.invalidateStats();
  assert.equal(player.atkDef().dmg, snapDmg); // no mid-swing morph
  P.atkT = undefined; P._atkDef = null;
  assert.equal(prog.weaponSwapLocked(P), false);
  G.progress.weapon = 'longsword'; player.invalidateStats();
});

t('cast range: no offscreen casts, in-screen casts fire', () => {
  assert.equal(prog.canCastAt(460, 0), false);
  assert.equal(prog.canCastAt(prog.CAST_RANGE - 1, 0), true);
  assert.equal(prog.canCastAt(300, 200), false);
  const cult = G.enemies.find(e => e.type === 'cult');
  cult.state = 'idle'; cult.cd = 0; cult.alert = 1; cult.dead = false;
  resetPlayer(cult.x - 460, cult.y);
  enemies.updateEnemy(cult, 1 / 60);
  assert.equal(cult.state, 'idle');
  P.x = cult.x - 300;
  enemies.updateEnemy(cult, 1 / 60);
  assert.equal(cult.state, 'windup');
  assert.equal(cult.atkName, 'bolt');
  assert.equal(cult._teleKind, 'ranged');
});

t('second attacks: husk roll-read, wraith feint, cult nova', () => {
  const husk = G.enemies.find(e => e.type === 'husk' && !e.dead);
  husk.state = 'idle'; husk.cd = 0; husk.alert = 1; husk.dir = -1;
  resetPlayer(husk.x - 120, husk.y); P.rollT = 0;
  enemies.updateEnemy(husk, 1 / 60);
  assert.equal(husk.atkName, 'delayed');
  const wr = G.enemies.find(e => e.type === 'wraith' && !e.dead);
  wr.state = 'idle'; wr.cd = 0; wr.alert = 1; wr.lastAtk = 'swoop';
  resetPlayer(wr.x - 180, wr.y + 10);
  enemies.updateEnemy(wr, 1 / 60);
  assert.equal(wr.atkName, 'feint');
  wr.st = 0.5; enemies.updateEnemy(wr, 1 / 60);
  wr.st = 0.2; enemies.updateEnemy(wr, 1 / 60);
  assert.equal(wr.atkName, 'swoop'); // feint cancels into real swoop
  const cult = G.enemies.find(e => e.type === 'cult');
  cult.state = 'idle'; cult.cd = 0; cult.alert = 1;
  resetPlayer(cult.x - 60, cult.y);
  enemies.updateEnemy(cult, 1 / 60);
  assert.equal(cult.atkName, 'nova');
  assert.equal(cult._teleKind, 'unblockable');
});

t('boss reads player: heal-punish, charge wall stagger, leash', () => {
  const b = G.boss;
  Object.assign(b, { awake: true, introDone: true, state: 'idle',
    cd: 0, x: b.home, hp: b.maxhp, phase: 1, _healPunishCD: 0 });
  resetPlayer(b.x - 200, 276); P.healT = 0.5;
  boss.updateBoss(b, 1 / 60);
  assert.equal(b.state, 'windup');
  assert.equal(b.atkName, 'charge'); // guardian punish = charge
  Object.assign(b, { state: 'active', atkName: 'charge', dir: 1,
    x: b.arena[1] - 30, vx: 430, st: 0.2 });
  resetPlayer(b.x - 300, 276);
  boss.updateBoss(b, 1 / 60);
  assert.equal(b.state, 'stagger');
  assert.ok(b.finisherT > 0);
  Object.assign(b, { state: 'idle', awake: true, x: b.home });
  resetPlayer(b.arena[1] + 400, 276); // flee right: symmetric leash
  boss.updateBoss(b, 1 / 60);
  assert.equal(b.awake, false);
});

t('step-up: 18px cap pure + Frostfall lip integration', () => {
  assert.equal(prog.stepUpFor(334, 318), 16);
  assert.equal(prog.stepUpFor(340, 318), 0);
  assert.equal(prog.stepUpFor(318, 318), 0);
  resetPlayer(430, 334 - 42); G.keys = { d: true };
  for (let i = 0; i < 60; i++) player.updatePlayer(1 / 60);
  assert.ok(P.x > 560, `ran through the lip to x=${Math.round(P.x)}`);
  assert.ok(Math.abs(P.y + 42 - 318) < 3);
  G.keys = {};
});

t('base dash: ground-only from start, rift gate still needs shadow', () => {
  const pr = save.defaultProgress();
  const body = { x: 0, y: 276, vx: 0, vy: 0, dir: 1, st: 100,
    onG: true, ifr: 0, dead: 0 };
  assert.equal(prog.startShadowDash(body, 1, pr), false);
  assert.equal(prog.startDash(body, 1, pr), true);
  assert.equal(body._dashBase, true);
  assert.ok(body.vx < 600); // shorter than shadow dash
  body.onG = false; prog.tickShadowDash(body, 1 / 60);
  assert.equal(body.dashT, undefined); // ends airborne: no gap cross
  assert.equal(prog.isGateOpen({ id: 'x', kind: 'dash' }, pr, false), false);
  pr.abilities.push('shadow-dash');
  assert.equal(prog.isGateOpen({ id: 'x', kind: 'dash' }, pr, false), true);
  body.onG = false; body.dashCD = 0; body.airDashes = 0;
  assert.equal(prog.startDash(body, 1, pr), true); // shadow: air ok
  assert.equal(body._dashBase, false);
});

t('stamina-denied feedback + stats cache', () => {
  resetPlayer(); P.st = 2; P.atkBuf = 0.3;
  player.updatePlayer(1 / 60);
  assert.ok(P._stFlash > 0);
  assert.equal(P.atkT, undefined);
  const a = player.stats();
  assert.equal(player.stats(), a); // cached identity
  G.progress.weapon = 'daggers'; player.invalidateStats();
  assert.notEqual(player.stats(), a);
  G.progress.weapon = 'longsword'; player.invalidateStats();
});

t('status combos + swept projectile + scale snap', () => {
  assert.equal(prog.statusComboFor(['frost'], 'burn'), 'shatter');
  assert.equal(prog.statusComboFor(['burn'], 'bleed'), 'hemorrhage');
  assert.equal(prog.statusComboFor(['curse'], 'burn'), null);
  const p = prog.makeEnemyProjectile({ x: 500, y: 300, vx: 900, vy: 0 });
  const e = { x: 460, y: 276, type: 'husk', dead: false };
  assert.equal(prog.projectileSweptHit(p, 420, 300, e), true);
  assert.equal(prog.projectileSweptHit(p, 420, 100, e), false);
  assert.equal(prog.snapCanvasScale(2.7), 2);
  assert.equal(prog.snapCanvasScale(1.2), 1);
  assert.equal(prog.snapCanvasScale(0.8), 0.5);
});

t('TTK unchanged: weapon damage tables + run speed feel', () => {
  const ls = prog.computeStats({}, 'longsword', [], [], {}, 0);
  assert.deepEqual(ls.attacks.combo.map(a => a.damage + a.elementalDamage),
    [15, 17, 25]);
  assert.equal(ls.attacks.heavy.damage + ls.attacks.heavy.elementalDamage, 40);
  const gs = prog.computeStats({}, 'greatsword', [], [], {}, 0);
  assert.deepEqual(gs.attacks.combo.map(a => a.damage + a.elementalDamage),
    [24, 27, 39]); // 38 raw, split rounding (pre-existing)
  const dag = prog.computeStats({}, 'daggers', [], [], {}, 0);
  assert.deepEqual(dag.attacks.combo.map(a => a.damage + a.elementalDamage),
    [8, 8, 11, 14]); // split rounding, pre-existing
  assert.equal(level.T.run, 295);
  assert.equal(level.T.fricG, 3000);
  assert.equal(ls.moveSpeed, 295);
});

console.log(`\n${pass} combat tests passed`);
if (process.exitCode) console.error('FAILURES PRESENT');

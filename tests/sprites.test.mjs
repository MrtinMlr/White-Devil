// White Devil v9 sprite-sheet tests: manifest completeness, sheet files
// on disk (PNG dims vs layout), hero/enemy/boss anim-state selection,
// combat-segment sync metadata, and the never-blank articulated fallback
// (node has no Image, so drawHero/drawEnemySprite must fall back).
// Run: node tests/sprites.test.mjs
import assert from 'node:assert';
import { readFileSync, existsSync, statSync } from 'node:fs';
import { createHash } from 'node:crypto';
let pass = 0;
const t = (name, fn) => { try { fn(); pass++; console.log('ok', name); }
  catch (e) { console.error('FAIL', name, e.message); process.exitCode = 1; } };

const S = await import('../js/art/sprites.js');
const M = S.SPRITE_MANIFEST;
const root = new URL('..', import.meta.url).pathname;

const HERO_ANIMS = ['idle','walk','run','runStart','runStop','turn',
  'jumpStart','jumpRise','jumpApex','fall','land','landHeavy','wallSlide',
  'wallJump','light1','light2','light3','light4','heavy','air','plunge',
  'roll','dash','block','parry','parryPerfect','hit','stagger','heal',
  'death','victory'];
const ENEMY_TYPES = ['husk','cultist','acolyte','thorn','ember','shade',
  'dummy','shieldbearer','brute','wraith'];
const BOSS_IDS = ['frost-guardian','pale-bishop','ashen-warden',
  'abyss-sovereign'];
const ENEMY_ANIMS = ['idle','move','telegraph','attack','recover','hurt',
  'stagger','death'];

function pngSize(path) {
  const b = readFileSync(path);
  assert.equal(b.toString('ascii', 1, 4), 'PNG', path + ' not PNG');
  return [b.readUInt32BE(16), b.readUInt32BE(20)];
}
function checkSheet(spec, path, anims) {
  const full = root + path;
  assert.ok(existsSync(full), 'missing ' + path);
  assert.ok(statSync(full).size > 4000, path + ' suspiciously small');
  const total = Math.max(...Object.values(anims)
    .map(a => a.start + a.frames));
  const rows = Math.ceil(total / spec.cols);
  assert.deepEqual(pngSize(full),
    [spec.cols * spec.cell[0], rows * spec.cell[1]],
    path + ' dims vs layout');
  // frames tile without overlap/gap in definition order
  const starts = Object.values(anims).map(a => a.start)
    .sort((a, b) => a - b);
  let expect = 0;
  for (const a of Object.values(anims)
      .sort((x, y) => x.start - y.start)) {
    assert.equal(a.start, expect, 'frame gap/overlap');
    assert.ok(a.frames >= 3 && a.fps > 0, 'anim frames/fps');
    expect += a.frames;
  }
  assert.equal(starts[0], 0);
  return createHash('sha256').update(readFileSync(full)).digest('hex');
}

t('manifest.json matches embedded SPRITE_MANIFEST', () => {
  const disk = JSON.parse(readFileSync(
    root + 'assets/sprites/manifest.json', 'utf8'));
  assert.deepEqual(disk, M);
  assert.equal(M.version, 9);
});
t('hero: all required anims, per-weapon sheets', () => {
  assert.deepEqual(Object.keys(M.hero.anims).sort(),
    [...HERO_ANIMS].sort());
  assert.deepEqual(Object.keys(M.hero.sheets).sort(),
    ['daggers','greatsword','longsword','none']);
  const hashes = new Set();
  for (const w of Object.keys(M.hero.sheets))
    hashes.add(checkSheet(M.hero, M.hero.sheets[w], M.hero.anims));
  assert.equal(hashes.size, 4, 'weapon sheets must differ');
  assert.ok(M.hero.anchor[1] < M.hero.cell[1], 'foot baseline in frame');
});
t('hero attacks carry anticipation/impact/recovery + trail hooks', () => {
  for (const a of ['light1','light2','light3','light4','heavy','air',
                   'plunge']) {
    const m = M.hero.anims[a];
    assert.ok(m.seg && m.seg[0] > 0 && m.seg[0] < m.seg[1] &&
      m.seg[1] < 1, a + ' seg ordered');
    assert.ok(m.impact >= 0 && m.impact < m.frames, a + ' impact frame');
    assert.ok(m.trailHook[0] >= m.seg[0] && m.trailHook[1] <= m.seg[1],
      a + ' trail window inside active seg');
  }
});
t('enemies: 10 archetypes, distinct sheets, full pose sets', () => {
  assert.deepEqual(Object.keys(M.enemies.sheets).sort(),
    [...ENEMY_TYPES].sort());
  const hashes = new Set();
  for (const ty of ENEMY_TYPES) {
    assert.deepEqual(Object.keys(M.enemies.anims[ty]).sort(),
      [...ENEMY_ANIMS].sort(), ty + ' anims');
    hashes.add(checkSheet(M.enemies, M.enemies.sheets[ty],
                          M.enemies.anims[ty]));
  }
  assert.equal(hashes.size, ENEMY_TYPES.length, 'enemy identity reuse');
});
t('bosses: 4 ids, distinct sheets, cast/charge/phase hooks', () => {
  assert.deepEqual(Object.keys(M.bosses.sheets).sort(),
    [...BOSS_IDS].sort());
  const hashes = new Set();
  for (const id of BOSS_IDS) {
    assert.deepEqual(Object.keys(M.bosses.anims[id]).sort(),
      [...ENEMY_ANIMS, 'cast','charge','phase'].sort(), id + ' anims');
    hashes.add(checkSheet(M.bosses, M.bosses.sheets[id],
                          M.bosses.anims[id]));
  }
  assert.equal(hashes.size, BOSS_IDS.length, 'boss identity reuse');
});

const T = { rollTime: .32,
  atk: [{ant:.06,act:.09,rec:.14},{ant:.06,act:.09,rec:.15},
        {ant:.075,act:.1,rec:.24}],
  heavy: {ant:.16,act:.12,rec:.34}, air: {ant:.05,act:.1,rec:.16},
  plunge: {ant:.06,act:.3,rec:.22} };
const P0 = { vx:0, vy:0, dir:1, onG:true, wall:0, runPh:0, landT:0,
  landV:0, hurt:0, block:0, healT:0, dead:0, deadT:0 };
const pose = over => S.heroPose({ ...P0, ...over }, T);

t('heroPose locomotion/air anim selection', () => {
  assert.equal(pose({}).anim, 'idle');
  assert.equal(pose({ vx: 90 }).anim, 'walk');
  assert.equal(pose({ vx: 260 }).anim, 'run');
  assert.equal(pose({ vx: 260, _runStartT: .1 }).anim, 'runStart');
  assert.equal(pose({ vx: 20, _runStopT: .1 }).anim, 'runStop');
  assert.equal(pose({ vx: -200, dir: 1 }).anim, 'turn');
  assert.equal(pose({ onG: false, vy: -640 }).anim, 'jumpStart');
  assert.equal(pose({ onG: false, vy: -300 }).anim, 'jumpRise');
  assert.equal(pose({ onG: false, vy: 0 }).anim, 'jumpApex');
  assert.equal(pose({ onG: false, vy: 500 }).anim, 'fall');
  assert.equal(pose({ onG: false, vy: 200, wall: 1 }).anim, 'wallSlide');
  assert.equal(pose({ onG: false, vy: -400, _wallJumpT: .1 }).anim,
    'wallJump');
  assert.equal(pose({ landT: .08, landV: 420 }).anim, 'land');
  assert.equal(pose({ _landHeavyT: .2 }).anim, 'landHeavy');
  assert.equal(pose({ dashT: .1 }).anim, 'dash');
  assert.equal(pose({ rollT: .16 }).anim, 'roll');
});
t('heroPose combat/reaction anim selection', () => {
  assert.equal(pose({ block: 1 }).anim, 'block');
  assert.equal(pose({ _parryT: .2, _parryGrade: 'good' }).anim, 'parry');
  assert.equal(pose({ _parryT: .2, _parryGrade: 'perfect' }).anim,
    'parryPerfect');
  assert.equal(pose({ hurt: .2 }).anim, 'hit');
  assert.equal(pose({ _staggerT: .4 }).anim, 'stagger');
  assert.equal(pose({ healT: .4 }).anim, 'heal');
  assert.equal(pose({ dead: 1, deadT: .5 }).anim, 'death');
  assert.equal(pose({ _victoryT: 1 }).anim, 'victory');
  for (let i = 0; i < 4; i++)
    assert.equal(pose({ atkT: .03, combo: i, atkKind: 'combo' }).anim,
      'light' + (i + 1));
  assert.equal(pose({ atkT: .03, combo: 2, atkKind: 'heavy' }).anim,
    'heavy');
  assert.equal(pose({ atkT: .03, combo: 0, atkKind: 'air' }).anim, 'air');
  assert.equal(pose({ atkT: .03, combo: 2, atkKind: 'plunge' }).anim,
    'plunge');
});
t('attack animP syncs anticipation < impact < recovery', () => {
  // heroPose returns a shared scratch object: snapshot each read
  const ant = { ...pose({ atkT: .01, combo: 0, atkKind: 'combo' }) };
  const act = { ...pose({ atkT: .10, combo: 0, atkKind: 'combo' }) };
  const rec = { ...pose({ atkT: .25, combo: 0, atkKind: 'combo' }) };
  assert.equal(ant.seg, 'ant'); assert.equal(act.seg, 'act');
  assert.equal(rec.seg, 'rec');
  assert.ok(ant.animP < act.animP && act.animP < rec.animP);
  const seg = M.hero.anims.light1.seg;
  assert.ok(act.animP >= seg[0] && act.animP <= seg[1],
    'active frames inside trail window');
  const hook = S.heroTrailHook(act, 'longsword');
  assert.ok(hook.active && hook.alpha > 0 && hook.impactFrame ===
    M.hero.anims.light1.impact);
  assert.ok(!S.heroTrailHook(ant, 'longsword').active);
});
t('enemyAnimForState mapping incl boss hooks', () => {
  const A = S.enemyAnimForState;
  assert.equal(A('husk', { state: 'idle', vx: 0 }).anim, 'idle');
  assert.equal(A('husk', { state: 'idle', vx: 90 }).anim, 'move');
  assert.equal(A('husk', { state: 'windup', st: .2 }).anim, 'telegraph');
  assert.equal(A('husk', { state: 'active', st: .05 }).anim, 'attack');
  assert.equal(A('husk', { state: 'recover', st: .1 }).anim, 'recover');
  assert.equal(A('husk', { state: 'stagger', st: .1 }).anim, 'stagger');
  assert.equal(A('husk', { state: 'idle', hurt: .15 }).anim, 'hurt');
  assert.equal(A('husk', { dead: true, deadT: .4 }).anim, 'death');
  assert.equal(A('dummy', { state: 'idle', vx: 99 }).anim, 'idle');
  assert.equal(A('boss', { state: 'windup', atkName: 'volley' }).anim,
    'cast');
  assert.equal(A('boss', { state: 'active', atkName: 'charge' }).anim,
    'charge');
  assert.equal(A('boss', { state: 'idle', phaseT: .4 }).anim, 'phase');
  assert.equal(S.bossPhaseHook({ phase: 3 }).aura, '255,48,80');
  assert.equal(S.bossPhaseHook({ phase: 1 }).aura, null);
});
t('spriteFrameIndex bounds + looping', () => {
  const idle = M.hero.anims.idle, heavy = M.hero.anims.heavy;
  assert.equal(S.spriteFrameIndex(idle, null, 0),
    idle.start);
  assert.ok(S.spriteFrameIndex(idle, null, 99) <
    idle.start + idle.frames);
  assert.equal(S.spriteFrameIndex(heavy, 1, 0),
    heavy.start + heavy.frames - 1);
  assert.equal(S.spriteFrameIndex(heavy, 0, 0), heavy.start);
});
t('fallback articulated draw never blank (no Image in node)', () => {
  let rects = 0;
  const g = new Proxy({}, { get: (o, k) => k in o ? o[k]
      : (...a) => { if (k === 'fillRect') rects++; },
    set: (o, k, v) => { o[k] = v; return true; } });
  for (const w of ['longsword','greatsword','daggers','none']) {
    rects = 0;
    S.drawHero(g, 100, 200, 1, pose({ vx: 260 }), 1.2, 0, false, w);
    assert.ok(rects > 60, w + ' hero fallback drew ' + rects);
  }
  rects = 0;
  S.drawHero(g, 100, 200, -1, 'idle', 1.2, -60, true, 'longsword');
  assert.ok(rects > 60, 'string pose + flash fallback');
  for (const ty of ENEMY_TYPES) {
    rects = 0;
    S.drawEnemySprite(g, ty, 100, 200, 1, 1.2, false,
      { state: 'windup', st: .3, vx: 0 });
    assert.ok(rects > 30, ty + ' fallback drew ' + rects);
  }
  for (const id of BOSS_IDS) {
    rects = 0;
    S.drawEnemySprite(g, 'boss', 100, 200, 1, 1.2, false,
      { id, state: 'windup', st: .3, phase: 2, awake: true });
    assert.ok(rects > 40, id + ' fallback drew ' + rects);
  }
  rects = 0; S.drawWounded(g, 100, 200, 1); assert.ok(rects > 10);
  rects = 0; S.drawNpcSprite(g, 'pilgrim', 100, 200, 1, 1, false);
  assert.ok(rects > 10);
  assert.equal(typeof S.preloadSprites, 'function');
});
console.log(`\nsprites: ${pass} passed`);

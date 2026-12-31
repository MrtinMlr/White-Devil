// White Devil v9 part C — feel + perf + story tests.
// Jump/turn model, spatial hash vs brute-force oracle, adaptive
// quality hysteresis, camera/landing, Frostfall story data.
// Run: node tests/feel-perf.test.mjs
import assert from 'node:assert/strict';

let pass = 0, fail = 0;
const t = (name, fn) => {
  try { fn(); pass++; console.log('ok', name); }
  catch (e) { fail++; console.log('FAIL', name, '-', e.message); }
};
const ta = async (name, fn) => {
  try { await fn(); pass++; console.log('ok', name); }
  catch (e) { fail++; console.log('FAIL', name, '-', e.message); }
};

globalThis.localStorage = { _m: new Map(),
  getItem(k) { return this._m.get(k) ?? null; },
  setItem(k, v) { this._m.set(k, String(v)); },
  removeItem(k) { this._m.delete(k); } };

const phys = await import('../js/engine/physics.js');
const { FEEL, simulateJump, landingTier, dampTime, footPlant,
  cameraTarget, createAdaptiveQuality, buildSpatialHash,
  querySpatialHash, queryPlats } = phys;
const narr = await import('../js/systems/narrative.js');
const quests = await import('../js/systems/quests.js');

// ---------------------------------------------------------- jump feel
t('jump: variable height tap < medium < full hold', () => {
  const tap = simulateJump(0.05), med = simulateJump(0.16),
    full = simulateJump(Infinity);
  assert.ok(tap.height < med.height, `${tap.height} < ${med.height}`);
  assert.ok(med.height < full.height, `${med.height} < ${full.height}`);
  // Full-hold height stays in the v8.3 band (level gaps were tuned to
  // it): ~126-145px, airtime under a second, land speed firm tier.
  assert.ok(full.height > 120 && full.height < 150, `full ${full.height}`);
  assert.ok(full.airTime > 0.55 && full.airTime < 0.95, `air ${full.airTime}`);
  assert.ok(tap.height > 25 && tap.height < 80, `tap ${tap.height}`);
  assert.ok(full.airTime - full.apexTime < full.apexTime,
    'fall duration shorter than rise (fallMul)');
  assert.ok(full.landVy > 800 && full.landVy < 980,
    `full-jump landing ${full.landVy} = heavy tier, not brutal`);
});
t('jump: release gravity distinct from held (cut + heavier rise)', () => {
  assert.ok(FEEL.jump.riseReleasedMul > FEEL.jump.riseHeldMul);
  assert.ok(FEEL.jump.fallMul > FEEL.jump.riseHeldMul);
  assert.ok(FEEL.jump.fastFallMul > FEEL.jump.fallMul);
  assert.ok(FEEL.jump.apexMul < 1, 'apex hang');
});
t('ground/air rates: turn fastest, air keeps momentum', () => {
  const g = FEEL.ground, a = FEEL.air;
  assert.ok(dampTime(g.turnRate) < dampTime(g.accelRate));
  assert.ok(dampTime(g.accelRate) < dampTime(g.decelRate));
  assert.ok(dampTime(a.accelRate) > dampTime(g.accelRate) * 1.5,
    'air control distinct from ground');
  assert.ok(dampTime(a.decelRate) > 0.8, 'air decel is drift, not brake');
  // Measurable: 90% of run speed in ~0.135s, turn in ~0.089s.
  assert.ok(Math.abs(dampTime(g.accelRate) - 0.135) < 0.01);
  assert.ok(Math.abs(dampTime(g.turnRate) - 0.089) < 0.01);
});
t('landing tiers monotonic in impact speed', () => {
  const tiers = [400, 700, 900, 1100].map(v => landingTier(v));
  assert.deepEqual(tiers.map(x => x.name),
    ['soft', 'firm', 'heavy', 'brutal']);
  for (let i = 1; i < tiers.length; i++) {
    assert.ok(tiers[i].landT > tiers[i - 1].landT);
    assert.ok(tiers[i].dip > tiers[i - 1].dip);
    assert.ok(tiers[i].dust >= tiers[i - 1].dust);
  }
  assert.equal(landingTier(0).name, 'soft');
});
t('foot planting: phase is distance-locked, contact per half cycle', () => {
  let phase = 0, contacts = 0;
  // Run at full speed for exactly 2 strides (236px).
  const steps = 124;
  for (let i = 0; i < steps; i++) {
    const r = footPlant(phase, FEEL.ground.run, (248 / FEEL.ground.run) / steps);
    phase = r.phase; if (r.contact) contacts++;
  }
  assert.ok(Math.abs(phase - 248 / 118) < 0.02, `phase ${phase}`);
  assert.equal(contacts, 4, 'two contacts per stride cycle');
  assert.equal(footPlant(0.3, 0, 1 / 60).contact, false, 'no slide at rest');
});
t('camera: lookahead sign/clamp, boss bias, landing dip', () => {
  const base = { x: 2000, y: 276, vx: 0, vy: 0, dir: 1,
    viewW: 960, worldW: 4800 };
  const still = cameraTarget(base);
  const runR = cameraTarget({ ...base, vx: 295, look: undefined });
  const runL = cameraTarget({ ...base, vx: -295, dir: -1 });
  assert.ok(runR.look > still.look && still.look > runL.look);
  assert.ok(Math.abs(runR.look) <= FEEL.camera.lookMax + FEEL.camera.dirBias);
  const boss = cameraTarget({ ...base, bossX: 2280 });
  assert.ok(boss.tx > still.tx, 'boss framing pulls camera toward boss');
  const dip = cameraTarget({ ...base, landDip: 10 });
  assert.ok(dip.ty > still.ty, 'landing dip lowers camera target');
  const edge = cameraTarget({ ...base, x: 100, vx: -295, dir: -1 });
  assert.equal(edge.tx, 0, 'clamped at world start');
});

// ----------------------------------------------------- spatial hash
// Deterministic pseudo-random plats (seeded LCG, no Math.random drift).
function fixturePlats(n, seed = 7) {
  let s = seed;
  const rnd = () => (s = (s * 1103515245 + 12345) % 2147483648) / 2147483648;
  const plats = [];
  for (let i = 0; i < n; i++)
    plats.push([Math.floor(rnd() * 5600), 60 + Math.floor(rnd() * 380),
      40 + Math.floor(rnd() * 700), 12 + Math.floor(rnd() * 130),
      rnd() < 0.6 ? 1 : 0]);
  return plats;
}
const bruteQuery = (plats, x0, y0, x1, y1) => plats
  .map((p, i) => [p, i])
  .filter(([p]) => p[0] <= x1 && p[0] + p[2] >= x0 &&
    p[1] <= y1 && p[1] + p[3] + 16 >= y0)
  .map(([, i]) => i);
t('spatial hash query = brute-force candidates (authored order)', () => {
  for (const n of [0, 1, 50, 400, 2000]) {
    const plats = fixturePlats(n, 11 + n);
    const hash = buildSpatialHash(plats);
    for (const [x, y] of [[0, 318], [1000, 200], [4440, 318], [5590, 60]]) {
      const got = querySpatialHash(hash, x - 30, y - 60, x + 30, y + 60, []);
      const want = bruteQuery(plats, x - 30, y - 60, x + 30, y + 60);
      // Hash may return cell neighbours the exact rect test rejects;
      // it must never MISS a brute candidate, and stays ordered.
      for (const i of want) assert.ok(got.includes(i),
        `n=${n} missing plat ${i}`);
      assert.deepEqual(got, [...got].sort((a, b) => a - b), 'ordered');
      assert.equal(new Set(got).size, got.length, 'deduped');
    }
  }
});
await ta('segment/point vs brute oracle on live region plats', async () => {
  const level = await import('../js/world/level.js');
  const save = await import('../js/systems/save.js');
  const { G } = await import('../js/core/state.js');
  const idx = await import('../js/world/regions/index.js');
  G.progress = save.defaultProgress();
  const bruteSeg = (x0, y0, x1, y1) => {
    const ax = x0 + (x1 - x0) * 0.14, ay = y0 + (y1 - y0) * 0.14;
    const bx = x0 + (x1 - x0) * 0.86, by = y0 + (y1 - y0) * 0.86;
    return level.plats.some(pl => {
      if (!pl[4]) return false;
      // sample the trimmed segment densely: independent oracle
      for (let k = 0; k <= 200; k++) {
        const x = ax + (bx - ax) * k / 200, y = ay + (by - ay) * k / 200;
        if (x > pl[0] + 2 && x < pl[0] + pl[2] - 2 &&
            y > pl[1] + 2 && y < pl[1] + pl[3] - 2) return true;
      }
      return false;
    });
  };
  const brutePoint = (x, y) => level.plats.some(p =>
    x > p[0] && x < p[0] + p[2] && y > p[1] && y < p[1] + (p[4] ? p[3] : 14));
  for (const id of ['frostfall', 'cathedral', 'crimson', 'ashen', 'abyss']) {
    level.applyRegion(await idx.loadRegion(id));
    for (let x = 200; x < 4600; x += 373) {
      assert.equal(phys.pointHitsPlatform(x, 310), brutePoint(x, 310),
        `${id} point ${x}`);
      assert.equal(phys.pointHitsPlatform(x, 180), brutePoint(x, 180),
        `${id} point-high ${x}`);
      const seg = phys.segmentBlocked(x, 280, x + 420, 250);
      const want = bruteSeg(x, 280, x + 420, 250);
      if (want) assert.ok(seg, `${id} segment ${x} must block`);
    }
  }
});
await ta('collide: lands, walls, step-up still exact via hash', async () => {
  const level = await import('../js/world/level.js');
  const save = await import('../js/systems/save.js');
  const { G } = await import('../js/core/state.js');
  G.progress = save.defaultProgress();
  level.applyRegion({ id: 'fixture', width: 1600, spawn: { x: 100, y: 276 },
    plats: [{ x: 0, y: 318, w: 800, h: 140 },
      { x: 800, y: 304, w: 400, h: 154 },       // 14px step up
      { x: 1200, y: 180, w: 30, h: 278, solid: 1 }], // wall
    shrines: [], traps: [], movers: [], pickups: [], npcs: [],
    secrets: [], enemies: [] });
  const e = { x: 300, y: 120, vx: 0, vy: 500, onG: false, type: 'husk' };
  for (let i = 0; i < 90 && !e.onG; i++) phys.collide(e, 1 / 60);
  assert.ok(e.onG && Math.abs(e.y + 40 - 318) < 0.01, `landed ${e.y}`);
  assert.ok(e._landTier, 'landing tier stamped');
  // Walk right across the 14px step, then into the wall.
  e.vx = 160;
  for (let i = 0; i < 400; i++) { e.vx = 160; phys.collide(e, 1 / 60); }
  assert.ok(e.x > 900, `stepped up, x=${e.x}`);
  assert.ok(Math.abs(e.y + 40 - 304) < 0.01, `on step floor ${e.y}`);
  assert.ok(e.x <= 1200 - 11 + 0.01, `wall stops body x=${e.x}`);
  assert.equal(e.wall, 1);
});

// --------------------------------------------------- adaptive quality
t('adaptive: sustained overrun drops, spike does not, hysteresis recovers', () => {
  const a = createAdaptiveQuality();
  for (let i = 0; i < 44; i++) assert.equal(a.step(24), 0);
  assert.equal(a.step(24), -1, '45th over-budget frame drops one level');
  for (let i = 0; i < 45; i++) a.step(24);
  assert.equal(a.offset, -2);
  for (let i = 0; i < 200; i++) a.step(30);
  assert.equal(a.offset, -2, 'capped at maxDrop');
  const b = createAdaptiveQuality();
  b.step(500); b.step(24); b.step(16.7); // tab-switch spike + normal
  assert.equal(b.offset, 0, 'single spike never drops quality');
  for (let i = 0; i < 239; i++) a.step(10);
  assert.equal(a.offset, -2, 'recovery needs sustained headroom');
  assert.equal(a.step(10), -1, '240th headroom frame rises one level');
  a.reset(); assert.equal(a.offset, 0);
});

// ------------------------------------------------------------- story
t('story bible: five kingdoms, region truths, characters, motives', () => {
  assert.equal(narr.FIVE_KINGDOMS.length, 5);
  assert.deepEqual(narr.FIVE_KINGDOMS.map(k => k.region),
    ['frostfall', 'cathedral', 'crimson', 'ashen', 'abyss']);
  for (const k of narr.FIVE_KINGDOMS)
    for (const f of ['name', 'gave', 'lie', 'truth'])
      assert.ok(k[f].fa && k[f].en, `${k.id}.${f} FA+EN`);
  assert.deepEqual(Object.keys(narr.REGION_TRUTHS).sort(),
    ['abyss', 'ashen', 'cathedral', 'crimson', 'frostfall']);
  for (const c of ['knight', 'priest', 'blacksmith', 'child', 'companion'])
    assert.ok(narr.CHARACTERS[c]?.want.fa && narr.CHARACTERS[c]?.want.en, c);
  assert.ok(narr.HERO.motive.fa && narr.HERO.motive.en);
  assert.ok(narr.CENTRAL_QUESTION.question.fa.includes('حقیقت'));
  for (const b of ['frost-guardian', 'pale-bishop', 'ashen-warden',
      'abyss-sovereign'])
    assert.ok(narr.BOSS_MOTIVES[b]?.want.en && narr.BOSS_MOTIVES[b]?.truth.fa, b);
  for (const e of Object.keys(narr.ENDINGS))
    assert.ok(narr.ENDING_SCENES[e]?.scene.en &&
      narr.ENDING_SCENES[e]?.epilogue.fa, `ending scene ${e}`);
});
t('boss dialogue pre/mid/post FA+EN; Frost Guardian fully written', () => {
  for (const b of Object.keys(narr.BOSS_DIALOGUE))
    for (const phase of ['pre', 'mid', 'post']) {
      const lines = narr.bossDialogueFor(b, phase);
      assert.ok(lines.length >= 1, `${b}.${phase}`);
      for (const l of lines) assert.ok(l.fa && l.en, `${b}.${phase} FA+EN`);
    }
  assert.ok(narr.bossDialogueFor('frost-guardian', 'pre').length >= 3);
  assert.ok(narr.bossDialogueFor('frost-guardian', 'post').length >= 3);
  assert.deepEqual(narr.bossDialogueFor('nope', 'pre'), []);
});
t('codex: crimson + pact + truth entries unlockable', () => {
  for (const id of ['crimson', 'five_kingdoms_pact', 'truth_vs_peace']) {
    assert.ok(narr.CODEX_BY_ID[id], id);
    assert.ok(narr.CODEX_BY_ID[id].text.fa && narr.CODEX_BY_ID[id].text.en);
  }
  const pr = { codex: [] };
  assert.ok(narr.discoverCodexFor(pr, 'region', 'crimson'));
  assert.ok(narr.discoverCodexFor(pr, 'lore', 'pact'));
  assert.ok(narr.discoverCodexFor(pr, 'lore', 'truth'));
  assert.deepEqual(pr.codex.sort(),
    ['crimson', 'five_kingdoms_pact', 'truth_vs_peace']);
});
t('frostfall beats reference real decisions/quests/boss + completion', () => {
  const decIds = new Set(narr.DECISIONS.map(d => d.id));
  const questIds = new Set(narr.QUESTS.map(q => q.id));
  for (const beat of narr.FROSTFALL_BEATS) {
    assert.ok(beat.title.fa && beat.text.en, beat.id);
    if (beat.decision) assert.ok(decIds.has(beat.decision), beat.decision);
    if (beat.quest) assert.ok(questIds.has(beat.quest), beat.quest);
  }
  const fresh = quests.frostfallStoryBeats(
    { decisions: [], bossesDead: [], questState: {} });
  assert.equal(fresh[0].done, true, 'arrival');
  assert.ok(fresh.slice(1).every(b => !b.done));
  const done = quests.frostfallStoryBeats({
    decisions: [{ id: 'wounded_man' }, { id: 'knights_fate' }],
    bossesDead: ['frost-guardian'],
    questState: { pilgrims_road: { status: 'claimed' } } });
  const byId = Object.fromEntries(done.map(b => [b.id, b.done]));
  assert.ok(byId.wounded && byId.knight && byId.pilgrims &&
    byId.guardian && byId.gate);
  assert.equal(byId.chest, false, 'chest beat still open');
});

// ------------------------------------------------------------ separation
await ta('separateAll: pushes apart, never through a wall', async () => {
  const level = await import('../js/world/level.js');
  const save = await import('../js/systems/save.js');
  const { G } = await import('../js/core/state.js');
  const enemies = await import('../js/entities/enemies.js');
  G.progress = save.defaultProgress();
  level.applyRegion({ id: 'fixture', width: 1600, spawn: { x: 100, y: 276 },
    plats: [{ x: 0, y: 318, w: 1600, h: 140 },
      { x: 520, y: 180, w: 24, h: 138, solid: 1 }],
    shrines: [], traps: [], movers: [], pickups: [], npcs: [],
    secrets: [], enemies: [] });
  const mk = x => ({ x, y: 278, vx: 0, vy: 0, type: 'husk', dead: false });
  const a = mk(300), b = mk(312);
  for (let i = 0; i < 6; i++) enemies.separateAll([a, b], 300, 980);
  assert.ok(b.x - a.x >= 33, `separated ${a.x} ${b.x}`);
  // Enemy pinned against wall: separation must not push it through.
  const c = mk(505), d = mk(492);
  enemies.separateAll([c, d], 500, 980);
  assert.ok(c.x + 11 <= 520 + 0.01, `not through wall x=${c.x}`);
  const far = mk(1500), near = mk(1510);
  enemies.separateAll([far, near], 300, 980);
  assert.equal(near.x - far.x, 10, 'far pair culled, untouched');
});

console.log(`\n${pass} passed, ${fail} failed`);
if (fail) process.exitCode = 1;

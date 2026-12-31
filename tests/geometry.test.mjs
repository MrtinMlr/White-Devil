// White Devil v9 part A — world geometry + architecture render tests.
// Pure functions from js/world/level.js (supportAt/shadowAt/
// platRenderDepth/validateGeometry) against all 5 authored regions
// plus synthetic multi-floor fixtures. No canvas: render placement is
// proven through the same support resolution render.js consumes.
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

const regions = await import('../js/world/regions/index.js');
const level = await import('../js/world/level.js');
const { supportAt, shadowAt, platRenderDepth, validateGeometry,
  surfacesOf, headroomAt } = level;
const GY = 318;

// ------------------------------------------------ synthetic fixtures
const house = {
  id: 'fixture', width: 1200, spawn: { x: 100, y: GY - 42 },
  plats: [
    { x: 0, y: GY, w: 400, h: 140 },              // ground floor west
    { x: 400, y: GY, w: 400, h: 16, solid: 1 },   // house ground slab
    { x: 400, y: 226, w: 400, h: 14, solid: 1 },  // upper floor
    { x: 400, y: 438, w: 400, h: 140 },           // basement
    { x: 800, y: 302, w: 200, h: 18, solid: 1 },  // strata stack
    { x: 800, y: 320, w: 200, h: 18, solid: 1 },
    { x: 800, y: 338, w: 200, h: 18, solid: 1 },
  ],
  walls: [{ x: 400, y: 146, w: 24, h: 80, role: 'shell' }],
  rooms: [{ id: 'a', x0: 0, x1: 1200, y0: 0, y1: 480, kind: 'explore',
    purpose: 'fixture', connections: ['a'] }],
};

t('supportAt: multi-floor picks floor nearest authored feet y', () => {
  assert.equal(supportAt(house, 600, GY).y, GY, 'ground floor');
  assert.equal(supportAt(house, 600, 226).y, 226, 'upper floor / balcony');
  assert.equal(supportAt(house, 600, 438).y, 438, 'basement');
});

t('supportAt: room band selects the floor inside the band', () => {
  assert.equal(supportAt(house, 600, null, { band: [360, 480] }).y, 438);
  assert.equal(supportAt(house, 600, null, { band: [180, 260] }).y, 226);
});

t('supportAt: buried strata tops never win', () => {
  // x900 stack tops 302/320/338: only 302 is exposed
  assert.equal(supportAt(house, 900, GY).y, 302);
  const surfaces = surfacesOf(house);
  const buried = surfaces.find(s => s.y === 320);
  assert.ok(headroomAt(surfaces, buried, 900) < 42, 'band 320 buried');
});

t('supportAt: no surface at x returns null (pit), not GY', () => {
  assert.equal(supportAt(house, 1100, GY), null);
});

t('shadowAt: flyer shadow lands on surface below, height reported', () => {
  const sh = shadowAt(house, 600, 150); // hovering over upper floor
  assert.equal(sh.y, 226);
  assert.equal(sh.height, 76);
  const ground = shadowAt(house, 200, GY - 42); // jumping hero
  assert.equal(ground.y, GY);
  assert.equal(ground.height, 42);
  assert.equal(shadowAt(house, 1100, 200), null, 'over pit: no shadow');
});

t('platRenderDepth: slab/ledge render at physics thickness, earth deep', () => {
  assert.equal(platRenderDepth({ y: GY, h: 16, solid: 1 }), 22,
    'house floor slab does not paint earth over basement');
  assert.equal(platRenderDepth({ y: GY, h: 140 }), 168, 'earth mass');
  assert.equal(platRenderDepth({ y: 226, h: 12, oneway: true }), 14);
  assert.equal(platRenderDepth([0, 302, 200, 18, 1]), 24, 'strata band');
});

t('validator: catches floating slab, unconnected door, embedded entity', () => {
  const bad = structuredClone(house);
  bad.plats.push({ x: 100, y: 120, w: 160, h: 14, solid: 1 }); // floating
  bad.gate = { id: 'g', x: 1100, y: GY, kind: 'boss' };        // over pit
  bad.npcs = [{ id: 'pilgrim', x: 412, y: 226 }];               // in wall x400
  bad.rooms = [{ id: 'a', x0: 0, x1: 1200, y0: 0, y1: 480,
    kind: 'explore', purpose: 'x', connections: ['b'] },
    { id: 'b', x0: 0, x1: 1200, y0: 0, y1: 480, kind: 'rest',
      purpose: 'y', connections: ['a'] }];
  const v = validateGeometry(bad);
  assert.equal(v.ok, false);
  const codes = v.issues.map(i => i.code);
  assert.ok(codes.includes('floating-slab'), codes.join(','));
  assert.ok(codes.includes('door-unconnected') ||
    codes.includes('entity-unsupported'), codes.join(','));
  assert.ok(codes.includes('entity-embedded'), codes.join(','));
});

t('validator: column without floor/ceiling role is flagged', () => {
  const bad = structuredClone(house);
  bad.walls = [{ x: 200, y: 180, w: 20, h: 60 }]; // floats, no role
  bad.rooms = [{ id: 'a', x0: 0, x1: 1200, y0: 0, y1: 480,
    kind: 'explore', purpose: 'x', connections: ['b'] },
    { id: 'b', x0: 0, x1: 1200, y0: 0, y1: 480, kind: 'rest',
      purpose: 'y', connections: ['a'] }];
  const codes = validateGeometry(bad).issues.map(i => i.code);
  assert.ok(codes.includes('column-floor'), codes.join(','));
  assert.ok(codes.includes('column-ceiling'), codes.join(','));
});

// ------------------------------------------------ authored regions
for (const id of regions.REGION_ORDER) {
  await ta(`geometry ${id}: validator passes (allowlist explicit)`, async () => {
    const r = await regions.loadRegion(id);
    const v = validateGeometry(r);
    assert.equal(v.ok, true,
      v.issues.map(i => `${i.code} ${i.at} ${i.message}`).join('\n'));
    for (const a of v.allowed)
      assert.ok(a.reason && a.reason.length > 12,
        `allowed ${a.code} needs an explicit design reason`);
  });

  await ta(`geometry ${id}: every placed entity resolves to its floor`, async () => {
    const r = await regions.loadRegion(id);
    const check = (kind, x, feet) => {
      const sup = supportAt(r, x, feet);
      assert.ok(sup, `${kind} x${x} has support`);
      assert.ok(Math.abs(sup.y - feet) <= 6,
        `${kind} x${x} feet ${feet} support ${sup.y}`);
    };
    for (const s of r.shrines) check('shrine', s, GY);
    for (const n of r.npcs) { assert.ok(n.y !== undefined, 'npc authored y');
      check('npc ' + n.id, n.x, n.y); }
    check('gate', r.gate.x, r.gate.y);
    for (const g of r.sealedGates || [])
      if (g.id !== r.gate.id) check('sealed ' + g.id, g.x, g.y);
    for (const sc of r.shortcuts) {
      check('shortcut near', sc.nearX, sc.nearY);
      check('shortcut far', sc.farX, sc.farY);
    }
    for (const m of r.mechanisms) check('mechanism ' + m.id, m.x, m.y);
    for (const l of r.landmarks)
      assert.ok(l.y !== undefined, `landmark ${l.kind} authored base y`);
    for (const rm of r.rooms) {
      assert.ok(rm.purpose, `room ${rm.id} purpose`);
      assert.ok(rm.connections.length, `room ${rm.id} entry/exit`);
    }
    assert.ok((r.buildings || []).length >= 1, 'architecture buildings');
    assert.ok((r.stairs || []).length >= 1, 'architecture stairs');
  });
}

await ta('geometry: known wrong-height spots stay fixed', async () => {
  const frost = await regions.loadRegion('frostfall');
  // shortcut near door stands in the 334 dip, not on GY
  assert.equal(frost.shortcuts[0].nearY, 334);
  assert.equal(supportAt(frost, 340, 334).y, 334);
  // house shrine/npc on ground floor, basement lever on 438
  assert.equal(supportAt(frost, 2760, GY).y, GY);
  assert.equal(supportAt(frost, 3310, 438).y, 438);
  const cath = await regions.loadRegion('cathedral');
  // choir seal on 302 strata (buried 320 band must not win)
  assert.equal(supportAt(cath, 4050, 302).y, 302);
  const abyss = await regions.loadRegion('abyss');
  const seal = abyss.sealedGates.find(g => g.id === 'abyss-void-seal');
  assert.ok(supportAt(abyss, seal.x, seal.y), 'void seal has a floor');
  assert.equal(supportAt(abyss, 3550, GY), null,
    'old seal x3550 was over the pit');
});

await ta('geometry: applyRegion stamps resolved y/support on objects', async () => {
  const frost = await regions.loadRegion('frostfall');
  const { G } = await import('../js/core/state.js');
  G.progress = G.progress || { pickups: [], secrets: [], shrinesLit: [],
    bossesDead: [], discovered: [], extras: {} };
  level.applyRegion(frost);
  for (const s of level.shrines) {
    assert.equal(typeof s.y, 'number', 'shrine y resolved');
    assert.ok(s.support, 'shrine support surface');
  }
  for (const n of level.npcs) assert.ok(n.support, 'npc support');
  for (const sc of level.shortcuts) {
    assert.equal(typeof sc.nearY, 'number');
    assert.equal(typeof sc.farY, 'number');
  }
  assert.equal(level.shortcuts[0].nearY, 334);
  assert.ok(level.rooms.every(r => r.purpose && r.entry.length &&
    r.exit.length), 'rooms purpose/entry/exit normalized');
  assert.equal(G.gatePlacement.y, GY, 'gate placement resolved');
  assert.ok(G.boss && G.boss.supportY === GY, 'boss feet on arena floor');
  for (const e of G.enemies)
    assert.ok(e.supportY !== undefined, `enemy ${e.type} supportY`);
});

console.log(`\ngeometry: ${pass} pass, ${fail} fail`);
if (fail) process.exit(1);

// White Devil automated tests (audit2 #109). Pure modules + region data.
// Run: node tests/run.mjs   (CI: .github/workflows/test.yml)
import assert from 'node:assert';
let pass = 0;
const t = (name, fn) => { try { fn(); pass++; console.log('ok', name); }
  catch (e) { console.error('FAIL', name, e.message); process.exitCode = 1; } };
const ta = async (name, fn) => { try { await fn(); pass++; console.log('ok', name); }
  catch (e) { console.error('FAIL', name, e.message); process.exitCode = 1; } };

const prog = await import('../js/systems/progression.js');
const narr = await import('../js/systems/narrative.js');
const regions = await import('../js/world/regions/index.js');
const art = await import('../js/art/regions-art.js');

t('weapons: 3 classes distinct', () => {
  assert.equal(Object.keys(prog.WEAPONS).length, 3);
  assert.ok(prog.WEAPONS.greatsword.combo[0].damage > prog.WEAPONS.daggers.combo[0].damage);
  assert.ok(prog.WEAPONS.daggers.combo[0].startup < prog.WEAPONS.greatsword.combo[0].startup);
});
t('computeStats: relics+skills+morality', () => {
  const base = prog.computeStats({}, 'longsword', [], [], {}, 0);
  const devil = prog.computeStats({}, 'longsword', [], [], {}, -80);
  assert.ok(devil.damageMul > base.damageMul);
  const tank = prog.computeStats({}, 'longsword', ['saints_heart'], ['human_vigor'], {}, 0);
  assert.ok(tank.maxHp >= base.maxHp + 40);
});
t('skill unlock rules', () => {
  assert.equal(prog.canUnlock('holy_radiant_edge', [], 500), true);
  assert.equal(prog.canUnlock('holy_seraph', [], 9999), false);
  assert.equal(prog.canUnlock('holy_radiant_edge', ['holy_radiant_edge'], 9999), false);
});
t('relic slots enforced', () => {
  assert.equal(prog.canEquipRelic(['saints_heart'], 'halo_shard', 4), false);
  assert.equal(prog.canEquipRelic([], 'halo_shard', 4), true);
});
t('resistances: wraith weak to holy', () => {
  assert.ok(prog.damageAfterResistance(100, 'holy', 'wraith') > 100);
  assert.ok(prog.damageAfterResistance(100, 'physical', 'wraith') < 100);
});
t('status defs complete', () => {
  for (const k of ['bleed', 'frost', 'burn', 'curse', 'corruption'])
    assert.ok(prog.STATUS_DEFS[k], k);
});
t('narrative: npcs/quests/endings', () => {
  assert.ok(narr.NPCS.length >= 6); assert.ok(narr.QUESTS.length >= 6);
  assert.deepEqual(Object.keys(narr.ENDINGS).sort(),
    ['ascension', 'balance', 'damnation', 'humanity']);
  for (const n of narr.NPCS) for (const node of n.dialogue)
    for (const c of node.choices || [])
      assert.ok(c.next === null || n.dialogue.some(x => x.id === c.next),
        `${n.id}:${node.id}->${c.next}`);
});
await ta('regions: 5 lazy, chain, playable geometry', async () => {
  assert.deepEqual(regions.REGION_ORDER,
    ['frostfall', 'cathedral', 'crimson', 'ashen', 'abyss']);
  let prevExit = null;
  for (const id of regions.REGION_ORDER) {
    const r = await regions.loadRegion(id);
    assert.equal(r.id, id); assert.ok(r.width >= 4200);
    assert.ok(r.enemies.length >= 8); assert.ok(r.shrines.length >= 3);
    assert.ok(r.palette.accent && r.music.root > 0);
    if (prevExit) assert.equal(prevExit, id);
    prevExit = r.exit.to;
    // ground coverage: no unjumpable gap > 150
    const ground = r.plats.filter(p => p.y >= 318).sort((a, b) => a.x - b.x);
    for (let i = 1; i < ground.length; i++)
      assert.ok(ground[i].x - (ground[i - 1].x + ground[i - 1].w) <= 150,
        `${id} gap`);
  }
  assert.equal(prevExit, 'ending');
  await assert.rejects(() => regions.loadRegion('nope'));
});
t('save validation + migration (pure part)', async () => {});
// save.js touches state/storage (browser globals) — test validate via shim
globalThis.localStorage = { _m: new Map(),
  getItem(k) { return this._m.get(k) ?? null; },
  setItem(k, v) { this._m.set(k, String(v)); },
  removeItem(k) { this._m.delete(k); } };
const save = await import('../js/systems/save.js');
t('save: v2 migrates, unknown rejected, corrupt rejected', () => {
  const mig = save.validateSave(JSON.stringify({ ver: 2, spawn: 900, mor: -40, souls: 500, bossDead: true }));
  assert.equal(mig.ver, 3); assert.equal(mig.progress.souls, 500);
  assert.ok(mig.progress.bossesDead.includes('gate'));
  assert.equal(save.validateSave(JSON.stringify({ ver: 99, progress: {} })), null);
  assert.equal(save.validateSave('{broken'), null);
  const clamped = save.validateProgress({ mor: 9999, souls: -5, hp: 1e9 });
  assert.equal(clamped.mor, 100); assert.equal(clamped.souls, 0);
  assert.ok(clamped.hp <= 400);
});
await ta('region art: bespoke tileset+landmark each, training arena', async () => {
  assert.deepEqual(Object.keys(art.REGION_ART).sort(),
    ['abyss','ashen','cathedral','crimson','frostfall']);
  const tiles = new Set(Object.values(art.REGION_ART).map(a => a.tileset));
  assert.equal(tiles.size, 5);
  const frost = await regions.loadRegion('frostfall');
  assert.ok(frost.training && frost.training.x > 0);
});
console.log(`\n${pass} tests passed${process.exitCode ? ' (with failures)' : ''}`);

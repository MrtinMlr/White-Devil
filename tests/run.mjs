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

t('weapons: 3 classes + unarmed fists distinct', () => {
  assert.equal(Object.keys(prog.WEAPONS).length, 4);
  assert.ok(prog.WEAPONS.none, 'fists-only challenge needs real unarmed');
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
await ta('save validation + migration (pure part)', async () => {
  // audit4 #13: was an empty placeholder. Shim storage, import save fresh.
  globalThis.localStorage = globalThis.localStorage || { _m: new Map(),
    getItem(k) { return this._m.get(k) ?? null; },
    setItem(k, v) { this._m.set(k, String(v)); },
    removeItem(k) { this._m.delete(k); } };
  const sv = await import('../js/systems/save.js');
  const d = sv.defaultProgress();
  assert.equal(d.region, 'frostfall'); assert.equal(d.spawn, 170);
  assert.ok(d.extras && Array.isArray(d.extras.achievements));
  const round = sv.validateSave(JSON.stringify({ ver: 3, progress: d }));
  assert.equal(round.ver, 3);
  assert.deepEqual(round.progress.weaponsOwned, ['longsword']);
  assert.equal(sv.validateSave(null), null);
  assert.equal(sv.validateSave('[1,2]'), null);
  assert.equal(sv.validateSave(42), null);
});
// save.js touches state/storage (browser globals) — test validate via shim
globalThis.localStorage = { _m: new Map(),
  getItem(k) { return this._m.get(k) ?? null; },
  setItem(k, v) { this._m.set(k, String(v)); },
  removeItem(k) { this._m.delete(k); } };
const save = await import('../js/systems/save.js');
t('save: v2 migrates, unknown rejected, corrupt rejected', () => {
  const mig = save.validateSave(JSON.stringify({ ver: 2, spawn: 900, mor: -40, souls: 500, bossDead: true }));
  assert.equal(mig.ver, 3); assert.equal(mig.progress.souls, 500);
  assert.ok(mig.progress.bossesDead.includes('frost-guardian'));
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

// ---------------- audit3 slice B (25 P0 systems) ----------------
const registry = await import('../js/systems/registry.js');
const quests = await import('../js/systems/quests.js');
const difficulty = await import('../js/systems/difficulty.js');
const morality = await import('../js/systems/morality.js');
const sprites = await import('../js/art/sprites.js');

await ta('audit3#1/#13/#15/#23 registry: every reward/id valid, rooms cover', async () => {
  const regs = [];
  for (const id of regions.REGION_ORDER) regs.push(await regions.loadRegion(id));
  const v = registry.validateContent(regs);
  assert.deepEqual(v.errors, []);
  assert.ok(v.ok);
  for (const q of narr.QUESTS) assert.ok(registry.REGISTRY.regions.has(q.region));
  for (const r of regs) for (const sec of r.secrets)
    assert.ok(registry.parseReward(sec.reward).valid, sec.reward);
});
t('audit3#2 projectile data: ownerTeam/mask/damage/status, hit test', () => {
  const p = prog.makePlayerProjectile('firebomb', 100, 280, 1);
  assert.equal(p.ownerTeam, 'player'); assert.deepEqual(p.mask, ['enemy']);
  assert.equal(p.damage, 34); assert.equal(p.damageType, 'fire');
  assert.equal(p.status, 'burn'); assert.ok(p.buildup > 0);
  const e = { type: 'husk', x: 104, y: 278, dead: false };
  assert.equal(prog.resolveProjectileHit(p, [e]), e);
  assert.equal(prog.resolveProjectileHit(p, [e]), null); // hitSet
  const ep = prog.makeEnemyProjectile({ x: 0, y: 0, kind: 'curse', damage: 9 });
  assert.equal(ep.ownerTeam, 'enemy'); assert.deepEqual(ep.mask, ['player']);
  assert.ok(!prog.projectileCanHit(ep, 'enemy'));
  const legacy = prog.normalizeProjectile({ x: 0, y: 0, vx: 1, vy: 0, kind: 'player', dmg: 18, friendly: true });
  assert.equal(legacy.ownerTeam, 'player'); assert.equal(legacy.damage, 18);
});
t('audit3#3 QuestManager start/update/ready/claim once/fail', () => {
  const pr = save.defaultProgress();
  assert.equal(quests.startQuest(pr, 'cold_iron').ok, true);
  assert.equal(quests.startQuest(pr, 'cold_iron').ok, false);
  quests.handleQuestEvent(pr, { type: 'reach', region: 'ashen', x: 2500 });
  assert.equal(quests.questStatus(pr, 'cold_iron').stage, 1);
  pr.items.grave_ash = 3;
  quests.pollQuests(pr, {});
  assert.equal(quests.questStatus(pr, 'cold_iron').stage, 2);
  quests.handleQuestEvent(pr, { type: 'talk', npc: 'blacksmith' });
  assert.equal(quests.questStatus(pr, 'cold_iron').status, 'ready');
  const souls0 = pr.souls;
  const claim = quests.claimQuest(pr, 'cold_iron');
  assert.equal(claim.ok, true); assert.equal(pr.souls, souls0 + 300);
  assert.equal(pr.items.ember_sigil, 1);
  assert.equal(quests.claimQuest(pr, 'cold_iron').ok, false); // once only
  quests.startQuest(pr, 'price_of_ash');
  assert.equal(quests.failQuest(pr, 'price_of_ash', 'chest-opened').ok, true);
  assert.equal(quests.questStatus(pr, 'price_of_ash').status, 'failed');
});
t('audit3#8 difficulty applied + NG scaling stack', () => {
  assert.ok(difficulty.scalingFor(0, null).enemyDamageMul < 1);
  assert.ok(difficulty.scalingFor(2, null).enemyDamageMul > 1);
  assert.ok(difficulty.scaleEnemyHp(100, 2, { ngPlus: 1 }) >
            difficulty.scaleEnemyHp(100, 1, { ngPlus: 0 }));
  assert.equal(difficulty.normalizeDifficulty(99), 3); // nightmare
});
t('audit3#9/#10 holy seal gates + shadow dash real move', () => {
  const pr = save.defaultProgress();
  const gate = { id: 'cathedral-seal-gate', kind: 'seal' };
  assert.equal(prog.isGateOpen(gate, pr, false), false);
  pr.abilities.push('holy-seal');
  assert.equal(prog.isGateOpen(gate, pr, false), true);
  assert.equal(prog.unsealGate(pr, gate).ok, true);
  const P = { x: 0, y: 276, vx: 0, vy: 0, dir: 1, st: 100, onG: true, ifr: 0 };
  assert.equal(prog.startShadowDash(P, 1, pr), false); // no ability yet
  pr.abilities.push('shadow-dash');
  assert.equal(prog.startShadowDash(P, 1, pr), true);
  assert.ok(P.vx > 600 && P.ifr > 0 && P.st < 100);
  let guard = 0; while (prog.tickShadowDash(P, 1 / 60) && guard++ < 60) {}
  assert.equal(P.dashT, undefined);
});
t('audit3#11 resistances+loot for every archetype', () => {
  for (const t of registry.ENEMY_TYPES) {
    assert.ok(prog.ENEMY_RESISTANCES[t], t);
    for (const d of Object.keys(prog.DAMAGE_TYPES))
      assert.ok(Number.isFinite(prog.ENEMY_RESISTANCES[t][d]), `${t}/${d}`);
  }
  assert.ok(prog.damageAfterResistance(100, 'fire', 'thorn') > 100);
  assert.ok(prog.damageAfterResistance(100, 'fire', 'ember') < 50);
  assert.ok(prog.damageAfterResistance(100, 'holy', 'acolyte') < 50);
});
t('audit3#13 save registry validation drops unknown ids', () => {
  const p = save.validateProgress({ region: 'nope', weapon: 'x',
    weaponsOwned: ['daggers', 'x'], relicsOwned: ['frost_heart', 'bogus'],
    relics: ['frost_heart', 'halo_shard'], skills: ['holy_seraph'],
    items: { pale_iron: 999, bogus: 2 }, quests: { cold_iron: 99, bogus: 1 },
    codex: ['souls', 'bogus'], shrinesLit: ['frostfall:260', 'frostfall:999'],
    bossesDead: ['frost-guardian', 'gate'], abilities: ['holy-seal', 'fly'],
    endings: ['balance', 'x'], pickups: ['frostfall-souls-1', 'bogus-1'] });
  assert.equal(p.region, 'frostfall'); assert.equal(p.weapon, 'daggers');
  assert.deepEqual(p.relics, ['frost_heart']); assert.deepEqual(p.skills, []);
  assert.equal(p.items.pale_iron, 99); assert.ok(!p.items.bogus);
  assert.ok(p.quests.cold_iron <= 4 && !p.quests.bogus);
  assert.deepEqual(p.codex, ['souls']);
  assert.deepEqual(p.shrinesLit, ['frostfall:260']);
  assert.deepEqual(p.bossesDead, ['frost-guardian']);
  assert.deepEqual(p.pickups, ['frostfall-souls-1']);
});
t('audit3#7 NG+ activation keeps build, resets world', () => {
  const pr = save.defaultProgress();
  assert.equal(save.canStartNgPlus(pr), false);
  pr.endings = ['balance']; pr.ngPlus = 0; pr.souls = 500;
  pr.weaponsOwned = ['longsword', 'daggers']; pr.weapon = 'daggers';
  pr.bossesDead = ['abyss-sovereign']; pr.shrinesLit = ['frostfall:260'];
  pr.abilities = ['holy-seal', 'shadow-dash'];
  const r = save.startNgPlus(pr);
  assert.equal(r.ok, true); assert.equal(r.ngPlus, 1);
  assert.equal(r.progress.weapon, 'daggers'); assert.equal(r.progress.souls, 500);
  assert.deepEqual(r.progress.bossesDead, []);
  assert.deepEqual(r.progress.shrinesLit, []);
  assert.deepEqual(r.progress.abilities, ['holy-seal', 'shadow-dash']);
  assert.equal(r.progress.region, 'frostfall');
});
t('audit3#16 faction/trust effects + decision application', () => {
  const pr = save.defaultProgress();
  const before = morality.factionEffects(pr);
  morality.applyFactionDelta(pr, 'forsaken', 60);
  morality.addNpcTrust(pr, 'merchant', 40);
  const after = morality.factionEffects(pr);
  assert.ok(after.shopPriceMul < before.shopPriceMul);
  assert.ok(after.sellPriceMul > before.sellPriceMul);
  assert.equal(after.rareStock, true);
  const fakeP = { mor: 0 };
  const d = morality.applyDecisionChoice(pr, 'wounded_man', 'spare_wounded', fakeP);
  assert.equal(d.ok, true); assert.equal(fakeP.mor, 30);
  assert.equal(pr.factions.light, 10); assert.equal(pr.factions.abyss, -10);
  assert.equal(morality.applyDecisionChoice(pr, 'wounded_man', 'spare_wounded', fakeP).ok, false);
});
t('audit3#17 codex discovery locked until found', () => {
  const pr = save.defaultProgress();
  const vis = narr.visibleCodex(pr);
  assert.ok(vis.every(e => !e.discovered));
  assert.equal(vis[0].title.en, '???');
  assert.equal(narr.discoverCodexFor(pr, 'region', 'frostfall'), true);
  assert.equal(narr.discoverCodexFor(pr, 'region', 'frostfall'), false);
  assert.equal(narr.codexCompletion(pr).found, 1);
});
t('audit3#18/#19 sell + blacksmith upgrade/infusion/craft', () => {
  const pr = save.defaultProgress();
  pr.souls = 2000; pr.items = { pale_iron: 5, frost_crystal: 1, grave_ash: 4, gate_key: 1 };
  assert.equal(prog.sellPrice('gate_key'), 0); // keys never sell
  const sold = prog.sellItem(pr, 'grave_ash', 2);
  assert.equal(sold.ok, true); assert.ok(sold.soulsDelta > 0);
  const up = prog.upgradeWeapon(pr, 'longsword');
  assert.equal(up.ok, true); assert.equal(up.level, 1);
  const inf = prog.infuseWeapon(pr, 'longsword', 'frost');
  assert.equal(inf.ok, true);
  const st = prog.computeStats({}, 'longsword', [], [], {}, 0,
    { upgradeLevel: 1, infusion: 'frost' });
  assert.equal(st.attacks.combo[0].elementalType, 'frost');
  assert.ok(st.attacks.combo[0].damage + st.attacks.combo[0].elementalDamage >
    prog.computeStats({}, 'longsword', [], [], {}, 0).attacks.combo[0].damage);
  pr.items.grave_ash = 6; // canonical recipe (v8.3 dedup)
  assert.equal(prog.craftItem(pr, 'soul_shard').ok, true);
  assert.equal(pr.items.soul_shard, 1);
});
t('audit3#20 weapon visuals distinct + #21 npc sprites own', () => {
  const lens = ['longsword', 'greatsword', 'daggers']
    .map(id => prog.weaponVisual(id).len);
  assert.equal(new Set(lens).size, 3);
  assert.ok(prog.weaponVisual('daggers').offhand);
  assert.ok(sprites.WEAPON_SPRITES.greatsword.len > sprites.WEAPON_SPRITES.longsword.len);
  const npcIds = ['wounded-knight', 'pilgrim', 'confessor', 'bell-ringer',
    'herbalist', 'thorn-witch', 'smith', 'deserter', 'mirror-self',
    'nameless-pilgrim'];
  for (const id of npcIds) assert.ok(sprites.NPC_SPRITES[id], id);
  const props = new Set(npcIds.map(id => sprites.NPC_SPRITES[id].prop));
  assert.ok(props.size >= 8);
});
await ta('audit3#24 fast travel lit shrines only + #23 rooms', async () => {
  const level = await import('../js/world/level.js');
  const pr = save.defaultProgress();
  assert.equal(level.canFastTravel(pr, 'cathedral'), false); // discovered != lit
  pr.discovered = ['frostfall', 'cathedral'];
  assert.equal(level.canFastTravel(pr, 'cathedral'), false);
  pr.shrinesLit = ['cathedral:2860'];
  assert.deepEqual(level.fastTravelTarget(pr, 'cathedral'),
    { region: 'cathedral', x: 2860, shrineId: 'cathedral:2860' });
  const frost = await regions.loadRegion('frostfall');
  assert.equal(level.roomAt(frost, 100).id, 'pass-mouth');
  const room = level.markRoomVisited(pr, 'frostfall', 100, frost);
  assert.equal(room.id, 'pass-mouth');
  assert.ok(pr.roomsVisited.includes('frostfall:pass-mouth'));
});
await ta('audit6 room graph + map geometry + overlap rule', async () => {
  const level = await import('../js/world/level.js');
  for (const id of regions.REGION_ORDER) {
    const r = await regions.loadRegion(id);
    const g = level.roomGraph(r);
    assert.deepEqual(g.issues, [], `${id} graph issues`);
    assert.equal(g.reachable.size, r.rooms.length, `${id} rooms connected`);
    const rooms = level.mapRooms(null, r);
    const shrineIcons = rooms.flatMap(rm =>
      rm.icons.filter(i => i.kind === 'shrine'));
    assert.equal(shrineIcons.length, r.shrines.length,
      `${id} shrine icon in exactly one room`);
    assert.ok(rooms.every(rm => rm.geometry.length >= 1 &&
      rm.links.length >= 1), `${id} map geometry + links`);
  }
  const frost = await regions.loadRegion('frostfall');
  assert.equal(level.roomAt(frost, 3000, 396).id, 'house-basement');
  assert.equal(level.roomAt(frost, 3000, 276).id, 'pilgrim-house');
  assert.ok(level.roomPath(frost, 'pass-mouth', 'guardian-gate'));
});
await ta('audit3#4/#5/#6 boss libs, weak point, finisher, armor break', async () => {
  globalThis.matchMedia = globalThis.matchMedia || (() => ({ matches: false }));
  const boss = await import('../js/entities/boss.js');
  for (const id of registry.BOSS_IDS)
    assert.ok(Object.keys(boss.BOSS_LIBS[id]).length >= 5, id);
  const libs = registry.BOSS_IDS.map(id =>
    Object.keys(boss.BOSS_LIBS[id]).sort().join(','));
  assert.equal(new Set(libs).size, 4); // no shared library
  const e = { id: 'frost-guardian', type: 'boss', x: 1000, y: 260, dir: -1,
    hp: 420, maxhp: 420, poise: 12, maxPoise: 12, armor: 50, maxArmor: 120,
    armorBroken: false, weakT: 0, finisherT: 0, state: 'idle', st: 0 };
  const chip = boss.resolveBossDamage(e, 20, { x: 970, y: 280 });
  assert.ok(chip.damage < 20 && e.armor === 30); // plate absorbs
  const brk = boss.resolveBossDamage(e, 40, { x: 970, y: 280 });
  assert.equal(brk.armorBroken, true); assert.ok(e.weakT > 0);
  assert.equal(boss.finisherAvailable(e, 1020), true);
  const fin = boss.executeFinisher(e, { x: 1020 });
  assert.equal(fin.ok, true); assert.ok(fin.damage >= 60);
  const b2 = { id: 'pale-bishop', type: 'boss', x: 500, y: 260, dir: 1,
    hp: 520, maxhp: 520, weakT: 0, finisherT: 0 };
  boss.exposeWeakPoint(b2, 2, 1.8);
  const weak = boss.resolveBossDamage(b2, 100, { x: 502, y: 274 });
  assert.equal(weak.weakHit, true); assert.equal(weak.damage, 180);
  const body = boss.resolveBossDamage(b2, 100, { x: 900, y: 100 });
  assert.equal(body.weakHit, false); assert.equal(body.damage, 100);
});
t('audit3#12 slot persists via setActiveSlot (state restores on refresh)', () => {
  assert.equal(save.setActiveSlot(2), 2);
  assert.equal(save.getActiveSlot(), 2);
  assert.equal(globalThis.localStorage.getItem('wd-slot'), '2');
  save.setActiveSlot(0);
});
await ta('audit3 storage quota: memory authoritative, warned once', async () => {
  const { store } = await import('../js/core/storage.js');
  store._reset();
  let warned = 0; store.onQuota = () => warned++;
  const real = globalThis.localStorage;
  globalThis.localStorage = { _m: new Map([['k', 'stale']]),
    getItem(k) { return this._m.get(k) ?? null; },
    setItem() { const e = new Error('quota'); e.name = 'QuotaExceededError'; throw e; },
    removeItem(k) { this._m.delete(k); } };
  assert.equal(store.set('k', 'fresh'), false);
  assert.equal(store.get('k'), 'fresh'); // never the stale backend value
  assert.equal(store.set('k', 'fresher'), false);
  assert.equal(store.get('k'), 'fresher');
  assert.equal(warned, 1);
  assert.equal(store.status().persistent, false);
  globalThis.localStorage = real; store._reset(); store.onQuota = null;
});

await ta('v7 integration: extras in save, secret ending, boss soul/ability', async () => {
  const save = await import('../js/systems/save.js');
  const reg = await import('../js/systems/registry.js');
  const pr = save.defaultProgress();
  assert.ok(pr.extras && Array.isArray(pr.extras.achievements));
  pr.extras.achievements.push('first_blood');
  pr.extras.counters.kills = 7;
  pr.extras.focusMaxBonus = 20;
  pr.endings.push('white_devil');
  const round = save.validateProgress(JSON.parse(JSON.stringify(pr)));
  assert.deepEqual(round.extras.achievements, ['first_blood']);
  assert.equal(round.extras.counters.kills, 7);
  assert.equal(round.extras.focusMaxBonus, 20);
  assert.ok(round.endings.includes('white_devil'),
    'secret ending must survive save validation');
  for (const [boss, item] of Object.entries(reg.BOSS_SOUL_ITEM))
    assert.ok(prog.ITEMS[item], boss + ' soul item exists: ' + item);
  for (const ab of Object.values(reg.BOSS_ABILITY))
    assert.ok(prog.ABILITIES[ab], 'ability exists: ' + ab);
  const ng = save.startNgPlus({ ...pr, endings: ['humanity'] });
  assert.equal(ng.ok, true);
  assert.deepEqual(ng.progress.extras.achievements, ['first_blood'],
    'NG+ keeps achievements');
});

await ta('v7.1 quest multi-endings: Cold Iron 3 outcomes differ', async () => {
  const quests = await import('../js/systems/quests.js');
  const save = await import('../js/systems/save.js');
  const cold = narr.QUESTS.find(q => q.id === 'cold_iron');
  assert.equal(cold.outcomes.length, 3);
  const results = {};
  for (const o of cold.outcomes) {
    const pr = save.defaultProgress();
    quests.startQuest(pr, 'cold_iron');
    quests.completeQuest(pr, 'cold_iron');
    const r = quests.claimQuest(pr, 'cold_iron', { outcome: o.id });
    assert.equal(r.ok, true, o.id);
    assert.equal(pr.questOutcomes.cold_iron, o.id);
    results[o.id] = { souls: r.souls, item: r.item, relic: r.relic,
      mor: pr.mor, trust: pr.npcTrust.blacksmith };
    assert.equal(quests.claimQuest(pr, 'cold_iron',
      { outcome: o.id }).ok, false, 'claim once');
  }
  assert.ok(results.keep_coal.souls > results.forge_relit.souls);
  assert.equal(results.forge_relit.item, 'ember_sigil');
  assert.equal(results.curse_forge.relic, 'ember_core');
  assert.ok(results.forge_relit.mor > 0 && results.curse_forge.mor < 0);
  assert.ok(results.forge_relit.trust > results.keep_coal.trust);
  const pr2 = save.defaultProgress();
  quests.startQuest(pr2, 'cold_iron'); quests.completeQuest(pr2, 'cold_iron');
  assert.equal(quests.claimQuest(pr2, 'cold_iron',
    { outcome: 'bogus' }).reason, 'unknown-outcome');
  // legacy caller (no outcome) gets first outcome = old reward
  const legacy = quests.claimQuest(pr2, 'cold_iron');
  assert.equal(legacy.souls, 300); assert.equal(legacy.item, 'ember_sigil');
});
await ta('v7.1 secret quests hidden until discovered', async () => {
  const quests = await import('../js/systems/quests.js');
  const save = await import('../js/systems/save.js');
  const secret = narr.QUESTS.filter(q => q.secret);
  assert.equal(secret.length, 2);
  const pr = save.defaultProgress();
  assert.equal(quests.visibleQuests(pr).length, 8, 'hidden in journal');
  assert.equal(quests.startQuest(pr, 'nameless_grave').reason, 'undiscovered');
  pr.secrets = ['a', 'b', 'c', 'd', 'e'];
  assert.deepEqual(quests.discoverSecretQuests(pr), ['nameless_grave']);
  assert.deepEqual(quests.discoverSecretQuests(pr), [], 'idempotent');
  assert.equal(quests.visibleQuests(pr).length, 9);
  assert.equal(quests.startQuest(pr, 'nameless_grave').ok, true);
  assert.deepEqual(quests.discoverSecretQuests(pr, { morality: -40 }),
    ['mirror_debt'], 'devil form reveals mirror debt');
  const round = save.validateProgress(JSON.parse(JSON.stringify(pr)));
  assert.deepEqual(round.discoveredQuests.sort(),
    ['mirror_debt', 'nameless_grave']);
  const bad = save.validateProgress({ ...pr,
    questOutcomes: { cold_iron: 'bogus', price_of_ash: 'burn_chest' },
    discoveredQuests: ['cold_iron', 'bogus'] });
  assert.deepEqual(bad.questOutcomes, { price_of_ash: 'burn_chest' });
  assert.deepEqual(bad.discoveredQuests, []);
});
t('v7.1 NPC morality reactions + returning NPC memory', () => {
  for (const npc of narr.NPCS) {
    const lines = narr.NPC_MORALITY_LINES[npc.id];
    assert.ok(lines?.angel?.fa && lines?.angel?.en, npc.id + ' angel');
    assert.ok(lines?.human?.fa && lines?.devil?.en, npc.id + ' paths');
  }
  const g = narr.npcGreeting('pilgrim', { region: 'abyss', morality: -40,
    decisions: [{ choice: 'escort_child' }] });
  assert.equal(g.returning, true);
  assert.equal(g.path, 'devil');
  assert.ok(g.appearance.line.en.includes('Abyss'));
  assert.ok(g.memoryLine.en.includes('escorted'));
  const g2 = narr.npcGreeting('blacksmith', { region: 'ashen', morality: 40,
    outcomes: { cold_iron: 'keep_coal' } });
  assert.equal(g2.path, 'angel');
  assert.ok(g2.memoryLine.en.includes('black coal'));
  // every appearance region is a real region; returning ids repeat
  for (const [id, apps] of Object.entries(narr.NPC_APPEARANCES)) {
    assert.ok(narr.NPCS.some(n => n.id === id), id);
    for (const a of apps)
      assert.ok(['frostfall', 'cathedral', 'crimson', 'ashen', 'abyss']
        .includes(a.region), id + ' ' + a.region);
  }
  assert.ok(narr.NPC_APPEARANCES.pilgrim.length >= 3);
  assert.ok(narr.NPC_APPEARANCES.wounded_knight.length >= 2);
});


// ---------------- audit4 slice C (engineering/a11y) ----------------
const extras = await import('../js/systems/extras.js');
const stateMod = await import('../js/core/state.js');

await ta('audit4#16 spawn/echo clamped to real region width (map pinned)', async () => {
  for (const id of regions.REGION_ORDER) {
    const r = await regions.loadRegion(id);
    assert.equal(save.REGION_WIDTHS[id], r.width, id + ' width drift');
  }
  const p = save.validateProgress({ region: 'crimson', spawnRegion: 'crimson',
    spawn: 99999, echo: { region: 'abyss', x: 99999, souls: 50 } });
  assert.equal(p.spawn, 4600 - 24);
  assert.equal(p.echo.x, 6000 - 24);
  assert.equal(save.validateProgress({ spawn: -500 }).spawn, 24);
  assert.equal(save.validateProgress({ spawn: 'x' }).spawn, 170);
  const mig = save.validateSave(JSON.stringify({ ver: 2, spawn: 99999 }));
  assert.equal(mig.progress.spawn, 4800 - 24);
});

t('audit4 save fuzz: garbage never throws, always sane progress or null', () => {
  const garbage = [null, undefined, 0, '', 'null', '{}', '{"ver":3}',
    '{"ver":3,"progress":null}', '{"ver":"3","progress":{}}', [],
    { ver: 3, progress: { spawn: NaN, souls: Infinity, mor: 'x',
      weaponsOwned: 'daggers', relics: [null, 42, {}], skills: [{}],
      items: [], attrs: 'x', quests: [1], extras: 'junk',
      decisions: [null, { id: 7 }], echo: { region: 'nope', souls: -1 } } },
    { ver: 3, progress: { region: ['abyss'], spawnRegion: {},
      discovered: 'abyss', shrinesLit: [42], bossesDead: null } }];
  for (const g of garbage) {
    const v = save.validateSave(typeof g === 'string' || g == null ? g
      : JSON.stringify(g));
    if (v !== null) {
      assert.equal(v.ver, 3);
      assert.ok(save.REGION_WIDTHS[v.progress.spawnRegion]);
      assert.ok(v.progress.spawn >= 24 &&
        v.progress.spawn <= save.REGION_WIDTHS[v.progress.spawnRegion] - 24);
      assert.ok(Number.isFinite(v.progress.souls) && v.progress.souls >= 0);
      assert.ok(v.progress.weaponsOwned.length >= 1);
      assert.ok(v.progress.extras && typeof v.progress.extras === 'object');
    }
  }
  // deterministic pseudo-random fuzz over progress fields
  const rnd = extras.mulberry32(1234);
  const junk = () => [null, NaN, Infinity, -1e9, 'x', [], {}, true,
    rnd() * 1e6 - 5e5][Math.floor(rnd() * 9)];
  for (let i = 0; i < 200; i++) {
    const raw = {};
    for (const k of Object.keys(save.defaultProgress())) raw[k] = junk();
    const p = save.validateProgress(raw); // must not throw
    assert.ok(p.spawn >= 24 && p.spawn <= 6000 - 24);
    assert.ok(p.mor >= -100 && p.mor <= 100 && p.hp >= 1 && p.hp <= 400);
    assert.ok(Array.isArray(p.weaponsOwned) && p.weaponsOwned.length >= 1);
  }
});

await ta('audit4#9 gamepad disconnect resets only pad inputs + deadzone', async () => {
  const input = await import('../js/input.js');
  const { G } = stateMod;
  assert.equal(input.applyDeadzone(0.1, 0.22), 0);
  assert.equal(input.applyDeadzone(1, 0.22), 1);
  assert.ok(Math.abs(input.applyDeadzone(0.61, 0.22) - 0.5) < 1e-9);
  assert.equal(input.applyDeadzone(-0.1, 0.22), 0);
  G.touchK = { attack: true, roll: true }; G.keys = { j: true };
  G.stickX = 1; G.stickY = 0.5;
  input.resetPadInputs();
  assert.equal(G.touchK.attack, false); assert.equal(G.touchK.roll, false);
  assert.equal(G.keys.j, true, 'keyboard untouched by pad disconnect');
  assert.equal(G.stickX, 0); assert.equal(G.stickY, 0);
  G.keys = {}; G.touchK = {};
  // deadzone setting storage: default + clamp via settings shape
  assert.ok(G.S.deadzone >= 5 && G.S.deadzone <= 50);
  assert.equal(input.padDeadzone(), G.S.deadzone / 100);
});

t('audit4#18 debug gate: ?debug=1 or localhost only', () => {
  const d = stateMod.detectDebug;
  assert.equal(d('?debug=1', 'mrtinmlr.github.io'), true);
  assert.equal(d('', 'localhost'), true);
  assert.equal(d('?demo=1', '127.0.0.1'), true);
  assert.equal(d('?demo=1&souls=999', 'mrtinmlr.github.io'), false);
  assert.equal(d('?debug=0', 'example.com'), false);
  assert.equal(d('', ''), false);
});

t('audit4#15 loading stages: pct only from completed real steps', () => {
  const st = stateMod.createLoadStages(['Fonts', 'Region', 'Frame']);
  assert.equal(st.pct, 0);
  assert.deepEqual(st.begin(0), { label: 'Fonts', pct: 0, stage: 1, total: 3 });
  assert.equal(st.done().pct, 33);
  assert.equal(st.begin(1).pct, 33);
  st.done(); assert.equal(st.pct, 67);
  st.done(); assert.equal(st.pct, 100);
  assert.equal(st.done().pct, 100, 'never over 100');
});

t('audit4 frame pacing metrics helper', () => {
  const fp = stateMod.createFramePacing(10, 25);
  assert.equal(fp.stats().n, 0);
  for (let i = 0; i < 9; i++) fp.push(16.7);
  fp.push(50); // one long frame
  const s = fp.stats();
  assert.equal(s.n, 10); assert.equal(s.longFrames, 1);
  assert.equal(s.maxMs, 50); assert.ok(s.p95Ms >= 16.7);
  assert.ok(s.fps > 40 && s.fps < 60);
  fp.push(NaN); fp.push(-5); assert.equal(fp.size, 10, 'junk ignored');
  fp.reset(); assert.equal(fp.stats().n, 0);
});

t('audit4 challenge/daily integration through save round-trip', () => {
  const pr = save.defaultProgress();
  const started = extras.challengeStart('no_flask_region',
    { region: 'cathedral', mods: ['fog', 'bogus'], daily: '2026-12-30',
      playTime: 100, baseline: { kills: 5, deaths: 1, damageTaken: 40,
        flasksUsed: 2 } });
  assert.equal(started.ok, true);
  pr.extras.challengeMods = started.challengeMods;
  const round = save.validateProgress(JSON.parse(JSON.stringify(pr)));
  assert.equal(round.extras.challengeMods.challenge, 'no_flask_region');
  assert.deepEqual(round.extras.challengeMods.mods, ['fog']);
  assert.equal(round.extras.challengeMods.region, 'cathedral');
  const clean = extras.evaluateChallengeRun(round.extras.challengeMods,
    { kills: 9, deaths: 1, damageTaken: 90, flasksUsed: 2, playTime: 300 });
  assert.equal(clean.ok, true, 'no flask since baseline');
  const dirty = extras.evaluateChallengeRun(round.extras.challengeMods,
    { kills: 9, deaths: 1, damageTaken: 90, flasksUsed: 3, playTime: 300 });
  assert.equal(dirty.ok, false); assert.deepEqual(dirty.failed, ['flasksUsed']);
  // daily: deterministic per UTC date, modifiers real, best only improves
  const d1 = extras.dailyChallenge(new Date('2026-12-30T12:00:00Z'));
  const d2 = extras.dailyChallenge(new Date('2026-12-30T23:59:00Z'));
  assert.deepEqual(d1, d2);
  assert.ok(extras.CHALLENGE_BY_ID[d1.challenge]);
  assert.ok(regions.REGION_ORDER.includes(d1.region));
  for (const m of d1.modifiers) assert.ok(extras.DAILY_MODIFIERS[m], m);
  let best = extras.recordDailyBest({}, d1.date, 240);
  assert.equal(best.improved, true);
  best = extras.recordDailyBest(best.dailyBest, d1.date, 300);
  assert.equal(best.improved, false);
  assert.equal(best.dailyBest[d1.date], 240);
});

t('audit4 arena state: 10 waves to champion, survives save validation', () => {
  let arena = extras.arenaStart(50);
  assert.deepEqual(extras.arenaWave(1), ['husk', 'husk']);
  assert.deepEqual(extras.arenaWave(10), ['boss']);
  let souls = 0;
  for (let w = 1; w <= 10; w++) {
    const r = extras.arenaWaveCleared(arena, 50 + w * 30);
    assert.equal(r.clearedWave, w);
    souls += r.reward.souls;
    arena = r.arena;
    if (w < 10) { assert.equal(r.done, false);
      assert.equal(arena.active, true); assert.equal(arena.wave, w + 1); }
    else { assert.equal(r.done, true); assert.equal(arena.active, false);
      assert.equal(r.nextWave, null); }
  }
  assert.equal(souls, 5500);
  const pr = save.defaultProgress();
  pr.extras.arena = { active: true, wave: 7, startedPlayTime: 50,
    ghost: [{ t: 1, x: 100, y: 276 }], ghostBest: [] };
  pr.extras.arenaBestWave = 6;
  const round = save.validateProgress(JSON.parse(JSON.stringify(pr)));
  assert.equal(round.extras.arena.active, true, 'arena resume state kept');
  assert.equal(round.extras.arena.wave, 7);
  assert.equal(round.extras.arenaBestWave, 6);
  const aborted = extras.arenaAbort(round.extras.arena);
  assert.equal(aborted.active, false); assert.equal(aborted.wave, 0);
});

console.log(`\n${pass} tests passed${process.exitCode ? ' (with failures)' : ''}`);

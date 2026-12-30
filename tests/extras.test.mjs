// White Devil v7 extras tests (AUDIT3 ideas 26-105, engineering slice).
// Self-contained: node tests/extras.test.mjs   (exit 1 on any failure)
// Covers: content-ID registry scan, save corruption, projectile owner-team
// logic, and every extras system. No DOM; localStorage shim only for save.js.
import assert from 'node:assert';
let pass = 0, fail = 0;
const t = (name, fn) => { try { fn(); pass++; console.log('ok', name); }
  catch (e) { fail++; console.error('FAIL', name, '-', e.message); } };
const ta = async (name, fn) => { try { await fn(); pass++; console.log('ok', name); }
  catch (e) { fail++; console.error('FAIL', name, '-', e.message); } };

const X = await import('../js/systems/extras.js');
const prog = await import('../js/systems/progression.js');
const narr = await import('../js/systems/narrative.js');
const regionsMod = await import('../js/world/regions/index.js');
const regions = [];
for (const id of regionsMod.REGION_ORDER) regions.push(await regionsMod.loadRegion(id));

// ---------------------------------------------------------- content registry
await ta('registry: no NEW dangling IDs; alias/fallback fix path closes all', async () => {
  // Known-open at v6.1 (audit3 P0 #1): region secret relic ids + region npc
  // ids that only menu.js NPC_MAP translates. Parallel fixes may shrink this
  // set (fine); any issue OUTSIDE it is a new bug and fails here.
  const KNOWN = new Set([
    'secret-relic|frostfall.secrets|frost-heart',
    'secret-relic|cathedral.secrets|golden-rosary',
    'secret-relic|crimson.secrets|blood-rose',
    'secret-relic|ashen.secrets|ember-core',
    'secret-relic|abyss.secrets|void-heart',
    'region-npc|frostfall.npcs|wounded-knight',
    'region-npc|cathedral.npcs|confessor',
    'region-npc|cathedral.npcs|bell-ringer',
    'region-npc|crimson.npcs|herbalist',
    'region-npc|crimson.npcs|thorn-witch',
    'region-npc|ashen.npcs|smith',
    'region-npc|ashen.npcs|deserter',
    'region-npc|abyss.npcs|mirror-self',
    'region-npc|abyss.npcs|nameless-pilgrim',
    // pre-fix narrative/progression mismatches (already fixed in parallel):
    'quest-region|quest:cold_iron|ashen_city', 'npc-region|npc:blacksmith|ashen_city',
  ]);
  const raw = X.collectContentIssues(regions);
  const fresh = raw.filter(i => !KNOWN.has(`${i.code}|${i.path}|${i.id}`));
  assert.deepEqual(fresh, [], 'new dangling IDs: ' + JSON.stringify(fresh));
  assert.deepEqual(X.collectContentIssues(regions, { applyFixes: true }), [],
    'alias/fallback tables must close every known issue');
  const reg = X.buildContentRegistry(regions);
  assert.equal(reg.regions.length, 5); assert.equal(reg.bosses.length, 4);
  assert.ok(reg.achievements.length >= 30);
});
t('registry: scanner actually catches a planted bad ID', () => {
  const poisoned = regions.map(r => r.id === 'frostfall'
    ? { ...r, secrets: [{ x: 0, y: 0, w: 1, h: 1, reward: 'relic:nope_relic' }],
        enemies: [...r.enemies, { type: 'dragon', x: 0, y: 0 }] } : r);
  const issues = X.collectContentIssues(poisoned, { applyFixes: true });
  assert.ok(issues.some(i => i.id === 'nope_relic'));
  assert.ok(issues.some(i => i.code === 'enemy-type' && i.id === 'dragon'));
});
t('registry: every extras reference resolves (recipes/sets/gems/arena)', () => {
  for (const r of X.RECIPES) { assert.ok(prog.ITEMS[r.out], r.id);
    for (const id of Object.keys(r.cost)) assert.ok(prog.ITEMS[id], id); }
  for (const s of X.RELIC_SETS) for (const p of s.pieces) assert.ok(prog.RELICS[p], p);
  for (const g of Object.values(X.GEMS)) assert.ok(prog.ITEMS[g.fromItem], g.id);
  for (const wave of X.ARENA_WAVES) for (const e of wave) assert.ok(X.ENEMY_TYPES.includes(e), e);
  assert.equal(X.ARENA_WAVES.length, 10);
});

// ------------------------------------------------------------- achievements
t('achievements: 30+ defs, unique ids, fa+en names, unlock check', () => {
  assert.ok(X.ACHIEVEMENTS.length >= 30);
  assert.equal(new Set(X.ACHIEVEMENTS.map(a => a.id)).size, X.ACHIEVEMENTS.length);
  for (const a of X.ACHIEVEMENTS) { assert.ok(a.name.fa && a.name.en && a.desc.fa && a.desc.en, a.id); }
  const empty = X.statsSnapshot({}, {}, {});
  assert.deepEqual(X.evaluateAchievements(empty, []), []);
  const rich = X.statsSnapshot(
    { souls: 6000, mor: 40, bossesDead: X.BOSS_IDS, weaponsOwned: Object.keys(prog.WEAPONS),
      discovered: regionsMod.REGION_ORDER, secrets: Array(16).fill(0).map((_, i) => 's' + i),
      decisions: [{ choice: 'spare_wounded' }], endings: ['white_devil'], ngPlus: 1,
      quests: Object.fromEntries(['a','b','c','d','e','f'].map(k => [k, 3])) },
    { crafted: 12, arenaBestWave: 10, bestRankScore: 1500,
      mastery: { longsword: { xp: 3200 } }, weaponUpgrades: { longsword: 5 },
      sockets: { longsword: ['frost_gem'] } },
    { kills: 50, parries: 30, ripostes: 12, noHitBossKills: 1, deathlessRegions: 1,
      echoesRecovered: 1, completionPct: 95 });
  const unlocked = X.evaluateAchievements(rich, []);
  assert.ok(unlocked.length >= 25, 'expected most achievements, got ' + unlocked.length);
  assert.deepEqual(X.evaluateAchievements(rich, unlocked), [], 'no double-unlock');
  const progRows = X.achievementProgress(rich, unlocked);
  assert.ok(progRows.every(r => r.pct >= 0 && r.pct <= 1 && r.value <= r.target));
});

// ------------------------------------------------------- mastery/focus/rank
t('mastery: levels, xp gain, bonuses are EFFECT_KEYS-clean', () => {
  assert.equal(X.masteryLevel(0), 0); assert.equal(X.masteryLevel(39), 0);
  assert.equal(X.masteryLevel(40), 1); assert.equal(X.masteryLevel(99999), 10);
  const g = X.gainMastery({}, 'longsword', 50);
  assert.equal(g.level, 1); assert.equal(g.leveledUp, true);
  assert.equal(X.gainMastery(g.mastery, 'nope', 50).level, 0);
  assert.ok(X.masteryXpGain('kill', 'boss') > X.masteryXpGain('kill', 'husk'));
  for (const w of Object.keys(prog.WEAPONS)) {
    const fx = X.masteryEffects(w, 10);
    assert.ok(Object.keys(fx).every(k => prog.EFFECT_KEYS.includes(k)), w);
  }
  assert.equal(X.masteryInfo(3200).pct, 1);
});
t('focus + weapon skill gating', () => {
  assert.equal(X.gainFocus(95, 'kill'), 100);
  assert.equal(X.decayFocus(50, 1, true), 50);
  assert.ok(X.decayFocus(50, 1, false) < 50);
  assert.equal(X.weaponSkillUse('longsword', { focus: 100, masteryXp: 0 }).reason, 'mastery');
  assert.equal(X.weaponSkillUse('longsword', { focus: 10, masteryXp: 600 }).reason, 'focus');
  const use = X.weaponSkillUse('longsword', { focus: 100, masteryXp: 3200 });
  assert.ok(use.ok && use.empowered && use.focusLeft === 60);
});
t('combat rank: tiers, variety decay, hurt penalty, decay', () => {
  assert.equal(X.rankFor(0).rank, 'D'); assert.equal(X.rankFor(700).rank, 'S');
  assert.equal(X.rankFor(1400).rank, 'SSS'); assert.equal(X.rankFor(9999).soulsMul, 1.25);
  let s = { score: 0, recent: [] };
  const first = X.rankEventScore(s, 'hit', 'light1');
  s = { score: first.score, recent: first.recent };
  let last = first;
  for (let i = 0; i < 5; i++) { last = X.rankEventScore(s, 'hit', 'light1');
    s = { score: last.score, recent: last.recent }; }
  assert.ok(last.gained < first.gained, 'spam must earn less');
  assert.ok(X.rankEventScore({ score: 500, recent: [] }, 'hurt').score < 500);
  assert.ok(X.decayRank(500, 2, false) < X.decayRank(500, 2, true));
});
t('deflect/riposte/armor-break/limb/finisher/stance', () => {
  assert.equal(X.deflectGrade(0.02).grade, 'perfect');
  assert.equal(X.deflectGrade(0.5).grade, 'miss');
  assert.ok(X.riposteDamage(20, 1.8, 'perfect') > X.riposteDamage(20, 1.8, 'good'));
  assert.equal(X.applyArmorBreak(5, 'heavy'), 5);
  assert.ok(X.armorBreakMul(5) > X.armorBreakMul(0));
  const limb = X.limbHit({}, 'leg', 70);
  assert.ok(limb.crippled && limb.justCrippled && limb.effect.moveSpeedMul < 0);
  assert.equal(X.finisherCheck({ staggered: false, hp: 1, maxhp: 100 }).ok, false);
  assert.equal(X.finisherCheck({ staggered: true, hp: 10, maxhp: 100 }).execute, true);
  assert.equal(X.finisherCheck({ staggered: true, hp: 90, maxhp: 100 }).execute, false);
  assert.equal(X.stanceFor(80), 'holy'); assert.equal(X.stanceFor(-80), 'abyssal');
});

// ---------------------------------------------- crafting/upgrade/sockets
t('crafting: cost check, pure craft, stack cap, no mutation', () => {
  const inv = { ember_heart: 1, grave_ash: 2 };
  assert.ok(X.canCraft('craft_firebomb', inv, 100).ok);
  const out = X.craft('craft_firebomb', inv, 100);
  assert.ok(out.ok && out.items.firebomb === 2 && out.souls === 70);
  assert.deepEqual(inv, { ember_heart: 1, grave_ash: 2 }, 'input untouched');
  assert.equal(X.craft('craft_firebomb', {}, 0).ok, false);
  assert.ok(X.canCraft('craft_firebomb', {}, 0).missing.ember_heart === 1);
  const full = X.craft('craft_knives', { pale_iron: 1, throwing_knife: 20 }, 100);
  assert.equal(full.ok, false); assert.equal(full.reason, 'stack-full');
});
t('upgrade/infusion/respec economy gates', () => {
  assert.equal(X.upgradeCost(10), null); // canonical +10 cap
  assert.ok(X.upgradeDamageMul(5) > X.upgradeDamageMul(0));
  assert.equal(X.socketsForUpgrade(1), 0); assert.equal(X.socketsForUpgrade(4), 2);
  const up = X.upgradeWeapon('longsword', 0, { pale_iron: 3 }, 1000);
  assert.ok(up.ok && up.level === 1 && up.souls === 850); // canonical cost
  assert.equal(X.upgradeWeapon('longsword', 0, {}, 0).ok, false);
  const inf = X.infuseWeapon('daggers', 'frost', { frost_crystal: 1 }, 500);
  assert.ok(inf.ok && inf.souls === 100); // canonical infusion cost
  const rs = X.respec({ vit: 3, str: 2 }, 1000);
  assert.ok(rs.ok && rs.refundedPoints === 5 && rs.attrs.vit === 0);
  assert.equal(X.respec({ vit: 0 }, 1000).ok, false);
});
t('sockets: cap by upgrade, unsocket shrine vs field', () => {
  assert.equal(X.socketGem({}, 'longsword', 'frost_gem', 0).reason, 'no-sockets');
  const s1 = X.socketGem({}, 'longsword', 'frost_gem', 2);
  assert.ok(s1.ok);
  assert.equal(X.socketGem(s1.sockets, 'longsword', 'ember_gem', 2).reason, 'sockets-full');
  const fx = X.socketEffects(s1.sockets, 'longsword');
  assert.ok(fx.frostDamageMul > 0);
  const un = X.unsocketGem(s1.sockets, 'longsword', 0, true);
  assert.equal(un.returnedItem, 'frost_crystal');
  assert.equal(X.unsocketGem(s1.sockets, 'longsword', 0, false).destroyed, true);
});
t('relic sets + risk relics: bonuses and penalties both land', () => {
  const two = X.setProgress(['halo_shard', 'saints_heart']);
  assert.equal(two.find(s => s.set === 'halo_set').activeTier, 2);
  const total = X.totalRelicEffects(['halo_shard', 'saints_heart', 'grave_bell', 'glass_halo']);
  assert.ok(Math.abs(total.holyDamageMul - (0.12 + 0.1 + 0.3)) < 1e-9, JSON.stringify(total)); // relic+3pc set+risk, tiers don't stack
  assert.ok(Math.abs(total.defense - (-0.18 + 0.05)) < 1e-9, 'risk penalty + set defense');
  assert.ok(Object.keys(total).every(k => prog.EFFECT_KEYS.includes(k)));
  assert.equal(X.bestSetPieces(['halo_shard']), 1);
});
t('boss soul choice: one-shot, consumes item, grants choice', () => {
  const items = { gate_guardian_soul: 1 };
  const r = X.bossSoulChoice('gate_guardian_soul', 'transpose_relic', items, {});
  assert.ok(r.ok && r.gain.relic === 'iron_vow' && !r.items.gate_guardian_soul);
  assert.equal(X.bossSoulChoice('gate_guardian_soul', 'consume', items, r.chosen).reason, 'already-chosen');
  assert.equal(X.bossSoulChoice('gate_guardian_soul', 'consume', {}, {}).reason, 'missing-soul');
});

// ------------------------------------------- death/completion/challenges
t('death stats aggregation + summary', () => {
  let s = X.validateExtras({}).deathStats;
  s = X.recordDeath(s, { region: 'abyss', cause: 'boss', bossId: 'abyss-sovereign', soulsLost: 900, survivalTime: 300 });
  s = X.recordDeath(s, { region: 'abyss', cause: 'fall', soulsLost: 100, survivalTime: 60 });
  s = X.recordEcho(s, true);
  const sum = X.deathStatsSummary(s);
  assert.equal(sum.deaths, 2); assert.equal(sum.deadliestRegion[0], 'abyss');
  assert.equal(sum.nemesisBoss[0], 'abyss-sovereign');
  assert.equal(sum.echoRecoveryRate, 1); assert.equal(sum.avgSurvival, 180);
});
t('completion %: 0 at start, monotonic, 100 when everything done', () => {
  assert.equal(X.completionBreakdown({}, {}).pct < 5, true);
  const full = { discovered: regionsMod.REGION_ORDER, bossesDead: X.BOSS_IDS,
    quests: Object.fromEntries(narr.QUESTS.map(q => [q.id, 4])),
    relicsOwned: [...Object.keys(prog.RELICS), ...Object.keys(X.RISK_RELICS)],
    skills: Object.keys(prog.SKILL_BY_ID),
    secrets: Array(16).fill(0).map((_, i) => 's' + i),
    shrinesLit: Array(15).fill(0).map((_, i) => 'sh' + i),
    endings: ['ascension', 'damnation', 'humanity', 'balance', 'white_devil'] };
  const done = X.completionBreakdown(full, { achievements: X.ACHIEVEMENTS.map(a => a.id) });
  assert.equal(done.pct, 100, JSON.stringify(done.breakdown));
  const half = X.completionBreakdown({ bossesDead: X.BOSS_IDS.slice(0, 2) }, {});
  assert.ok(half.pct > X.completionBreakdown({}, {}).pct && half.pct < 100);
});
t('challenges/arena/daily/ng+/difficulty', () => {
  assert.ok(X.evaluateChallenge('no_hit_boss', { damageTaken: 0 }).ok);
  assert.equal(X.evaluateChallenge('no_hit_boss', { damageTaken: 5 }).ok, false);
  assert.ok(X.evaluateChallenge('risk_boss', { equippedRelics: ['glass_halo'] }).ok);
  assert.deepEqual(X.arenaWave(10), ['boss']);
  assert.ok(X.arenaReward(10).souls > X.arenaReward(1).souls);
  const d1 = X.dailyChallenge(new Date('2026-12-30T10:00:00Z'));
  const d2 = X.dailyChallenge(new Date('2026-12-30T23:00:00Z'));
  assert.deepEqual(d1, d2, 'same UTC day, same daily');
  assert.notEqual(X.dailySeed(new Date('2026-12-31T00:00:00Z')).seed, d1.seed);
  assert.ok(X.ngPlusScaling(3).hpMul > X.ngPlusScaling(1).hpMul);
  const ng = X.startNgPlus({ ngPlus: 0, bossesDead: X.BOSS_IDS, skills: ['holy_mending'], region: 'abyss' });
  assert.equal(ng.ngPlus, 1); assert.deepEqual(ng.bossesDead, []);
  assert.deepEqual(ng.skills, ['holy_mending'], 'NG+ keeps build');
  assert.ok(X.difficultyFor('nightmare').enemyDamageMul > X.difficultyFor('story').enemyDamageMul);
  assert.equal(X.difficultyFor('bogus').enemyDamageMul, 0.8); // normal
});
t('secret ending: missing list shrinks to eligible', () => {
  const fresh = X.secretEndingCheck({}, {});
  assert.equal(fresh.eligible, false); assert.ok(fresh.missing.length >= 5);
  const ready = { mor: 5, decisions: ['spare_wounded', 'escort_child', 'open_chest']
      .map(choice => ({ choice })),
    quests: Object.fromEntries(narr.QUESTS.filter(q => !q.secret).map(q => [q.id, 4])),
    secrets: Array(8).fill(0).map((_, i) => 's' + i), bossesDead: X.BOSS_IDS,
    items: { pilgrim_lantern: 1 } };
  assert.deepEqual(X.secretEndingCheck(ready, {}), { eligible: true, ending: 'white_devil', missing: [] });
  assert.equal(X.secretEndingCheck({ ...ready, mor: 90 }, {}).eligible, false);
});
t('economy: EV, region income, arbitrage, merchant, report', () => {
  const husk = X.expectedKillValue('husk');
  assert.equal(husk.souls, 60); assert.ok(husk.total > 60);
  assert.ok(X.expectedKillValue('shade').known, 'fallback loot counts');
  assert.equal(X.expectedKillValue('dragon').known, false);
  const eco = X.regionEconomy(regions[0]);
  assert.ok(eco.soulsPerClear > 300 && eco.enemies >= 8);
  assert.deepEqual(X.shopPriceCheck([{ id: 'soul_shard', price: 10 }]).length, 1);
  assert.deepEqual(X.shopPriceCheck(X.merchantStock('frostfall')), []);
  const rep = X.economyReport(regions);
  assert.ok(rep.totalIncomeOneClearEach > rep.fullUpgradeSouls / 2);
  assert.ok(X.sellPrice('pale_iron') === 20);
});

// --------------------------------------------------------------- projectiles
t('projectile: player shot hits enemy, never the player (P0 #2)', () => {
  const p = X.makeProjectile({ x: 100, y: 200, vx: 420, vy: 0, ownerTeam: 'player',
    damage: 34, damageType: 'fire', status: 'burn', buildup: 40 });
  const world = { enemies: [{ id: 'e1', x: 170, y: 180, w: 36, h: 44 }],
    player: { x: 100, y: 180, w: 32, h: 44 } };
  let cur = p, hits = [];
  for (let i = 0; i < 30 && cur; i++) { const r = X.stepProjectile(cur, 1 / 60, world);
    hits.push(...r.hits); cur = r.projectile; }
  assert.equal(hits.length, 1);
  assert.equal(hits[0].targetId, 'e1'); assert.equal(hits[0].damage, 34);
  assert.equal(hits[0].status, 'burn'); assert.equal(hits[0].buildup, 40);
});
t('projectile: enemy shot hits player, passes through enemies', () => {
  const p = X.makeProjectile({ x: 300, y: 200, vx: -350, vy: 0, ownerTeam: 'enemy', damage: 12 });
  const world = { enemies: [{ id: 'e1', x: 250, y: 180, w: 36, h: 44 }],
    player: { x: 170, y: 180, w: 32, h: 44 } };
  let cur = p, hits = [];
  for (let i = 0; i < 60 && cur; i++) { const r = X.stepProjectile(cur, 1 / 60, world);
    hits.push(...r.hits); cur = r.projectile; }
  assert.deepEqual(hits.map(h => h.targetId), ['player']);
});
t('projectile: pierce, platform block, expiry, dead targets skipped', () => {
  const world = { enemies: [{ id: 'a', x: 150, y: 180, w: 36, h: 44 },
      { id: 'b', x: 220, y: 180, w: 36, h: 44 },
      { id: 'dead', x: 185, y: 180, w: 36, h: 44, dead: true }],
    player: null };
  let cur = X.makeProjectile({ x: 100, y: 200, vx: 600, vy: 0, ownerTeam: 'player', pierce: 1 });
  const hits = [];
  for (let i = 0; i < 60 && cur; i++) { const r = X.stepProjectile(cur, 1 / 60, world);
    hits.push(...r.hits); cur = r.projectile; }
  assert.deepEqual(hits.map(h => h.targetId), ['a', 'b']);
  const blocked = X.stepProjectile(
    X.makeProjectile({ x: 100, y: 200, vx: 60, vy: 0, ownerTeam: 'player' }),
    1 / 60, { enemies: [], pointHitsPlatform: () => true });
  assert.equal(blocked.projectile, null); assert.equal(blocked.hitPlatform, true);
  const ground = X.makeProjectile({ x: 0, y: 300, vx: 260, vy: 0, ownerTeam: 'enemy', ground: true, life: 0.1 });
  let g = ground, expired = false;
  for (let i = 0; i < 30 && g; i++) { const r = X.stepProjectile(g, 1 / 60, {});
    g = r.projectile; expired = !!r.expired; }
  assert.ok(expired);
  const batch = X.stepProjectiles([p0(), p0()], 1 / 60, { enemies: [] });
  function p0() { return X.makeProjectile({ x: 0, y: 100, vx: 100, vy: 0, ownerTeam: 'player' }); }
  assert.equal(batch.projectiles.length, 2);
});

// ------------------------------------------------------------ save corruption
globalThis.localStorage = { _m: new Map(),
  getItem(k) { return this._m.get(k) ?? null; },
  setItem(k, v) { this._m.set(k, String(v)); },
  removeItem(k) { this._m.delete(k); } };
const save = await import('../js/systems/save.js');
t('save corruption: validateSave rejects garbage, clamps extremes', () => {
  for (const bad of ['{broken', 'null', '[]', '42', '"str"', '',
    JSON.stringify({ ver: 99, progress: {} }),
    JSON.stringify({ ver: 'x', progress: {} })])
    assert.equal(save.validateSave(bad), null, JSON.stringify(bad));
  const clamped = save.validateSave(JSON.stringify({ ver: 3, progress: {
    mor: 1e9, souls: -50, hp: 1e9, deaths: -3, ngPlus: 99,
    items: { pale_iron: 1e9, evil: 'x' }, relics: [1, null, 'halo_shard'] } }));
  assert.ok(clamped); assert.equal(clamped.progress.mor, 100);
  assert.equal(clamped.progress.souls, 0); assert.ok(clamped.progress.hp <= 400);
  assert.ok(clamped.progress.ngPlus <= 9);
});
t('save corruption: extras validator never throws on fuzzed garbage', () => {
  const rnd = X.mulberry32(12345);
  const junk = [null, undefined, 42, 'x', [], {}, NaN, Infinity, { xp: 'a' },
    ['halo_shard', 7, null], { longsword: { xp: 1e12 } }, -5, 1e12];
  const pick = () => junk[Math.floor(rnd() * junk.length)];
  for (let i = 0; i < 500; i++) {
    const raw = { achievements: pick(), mastery: pick(), focus: pick(),
      weaponUpgrades: pick(), sockets: pick(), bossSoulChoices: pick(),
      deathStats: pick(), difficulty: pick(), dailyBest: pick(),
      challengesDone: pick(), infusions: pick(), arenaBestWave: pick() };
    const out = X.validateExtras(raw); // must not throw
    assert.ok(out.focus >= 0 && out.focus <= 100);
    assert.ok(out.achievements.every(id => X.ACHIEVEMENT_BY_ID[id]));
    assert.ok(Object.keys(out.mastery).every(k => prog.WEAPONS[k]));
    assert.ok(['story', 'normal', 'hard', 'nightmare'].includes(out.difficulty));
    assert.deepEqual(X.validateExtras(out), out, 'idempotent');
  }
  const good = X.validateExtras({ achievements: ['first_blood', 'nope'],
    mastery: { longsword: { xp: 600 }, dragon: { xp: 9 } },
    sockets: { longsword: ['frost_gem', 'bogus', 'ember_gem', 'soul_gem'] } });
  assert.deepEqual(good.achievements, ['first_blood']);
  assert.deepEqual(Object.keys(good.mastery), ['longsword']);
  assert.equal(good.sockets.longsword.length, 2);
});
t('save registry: progressIdIssues flags unknown ids, accepts clean save', () => {
  assert.deepEqual(X.progressIdIssues(save.defaultProgress()), []);
  const dirty = { ...save.defaultProgress(), region: 'narnia', weapon: 'bfg',
    relics: ['frost-heart'], skills: ['fly'], items: { nope: 1 },
    quests: { nope_quest: 1 }, bossesDead: ['dragon'], endings: ['secret2'] };
  const issues = X.progressIdIssues(dirty);
  assert.ok(issues.length >= 7, JSON.stringify(issues));
  assert.ok(X.progressIdIssues(dirty, { applyFixes: true })
    .some(i => i.id === 'frost-heart'),
    'stale hyphen alias flagged (aliases deleted v8.3)');
});

// ------------------------------------------------------------- misc systems
t('event bus: delivery, once, error isolation', () => {
  const bus = X.createEventBus(); let n = 0;
  bus.on('kill', () => n++);
  bus.once('kill', () => n += 10);
  bus.on('kill', () => { throw new Error('boom'); });
  const r1 = bus.emit('kill', {});
  assert.equal(n, 11); assert.equal(r1.errors.length, 1);
  bus.emit('kill', {}); assert.equal(n, 12, 'once fired only once');
});
t('debouncer: coalesces, flush, cancel (fake clock)', () => {
  let now = 0; const timers = new Map(); let seq = 0;
  const scheduler = { set: (fn, ms) => { const id = ++seq;
      timers.set(id, { fn, at: now + ms }); return id; },
    clear: id => timers.delete(id) };
  const tick = ms => { now += ms;
    for (const [id, tm] of [...timers]) if (tm.at <= now) { timers.delete(id); tm.fn(); } };
  const calls = [];
  const d = X.createDebouncer(v => calls.push(v), 800, scheduler);
  d.call(1); tick(400); d.call(2); tick(400);
  assert.deepEqual(calls, [], 'still debouncing');
  tick(400); assert.deepEqual(calls, [2], 'only last call saved');
  d.call(3); d.flush(); assert.deepEqual(calls, [2, 3]);
  d.call(4); d.cancel(); tick(5000); assert.deepEqual(calls, [2, 3]);
});
t('ghost interpolation + speedrun splits + frame budget', () => {
  let g = []; g = X.recordGhostSample(g, 0, 100, 276); g = X.recordGhostSample(g, 1, 200, 276);
  assert.equal(X.ghostAt(g, 0.5).x, 150);
  assert.equal(X.ghostAt(g, 99).x, 200); assert.equal(X.ghostAt([], 0), null);
  const splits = X.speedrunSplits([{ name: 'frostfall', time: 90 }],
    [{ name: 'frostfall', time: 100 }]);
  assert.equal(splits[0].delta, -10); assert.equal(splits[0].gold, true);
  const fb = X.frameBudget([16, 16, 17, 33, 16]);
  assert.equal(fb.frames, 5); assert.ok(fb.p95 >= 17); assert.equal(fb.overBudget, 2);
});
t('resistances: new enemies covered via fallback (P0 #11)', () => {
  for (const type of ['acolyte', 'thorn', 'ember', 'shade']) {
    assert.ok(X.resistanceFor(type), type);
    assert.ok(X.lootFor(type), type);
  }
  assert.ok(X.damageAfterResistanceX(100, 'holy', 'shade') > 100);
  assert.ok(X.damageAfterResistanceX(100, 'physical', 'shade') < 100);
  assert.equal(X.damageAfterResistanceX(100, 'holy', 'dragon'), 100);
});

// ---------------------------------------------------------- v7.1 slice
t('v7.1 validateExtras: stance/shortcuts/broken/challengeMods/bossReplay/arena/speedrun/dailyBest', () => {
  const v = X.validateExtras({ stance: 'aggressive',
    shortcuts: { 'frostfall:gate': true, junk: false }, broken: ['d1', 'd1'],
    backtrackOpened: ['b1'], bossIntroSeen: ['frost-guardian'], zonesSeen: ['z1'],
    challengeWins: { no_hit_boss: 2 }, challengeBest: { x: 42 },
    bossReplayWins: { 'pale-bishop': 1 },
    challengeMods: { challenge: 'no_flask_region', mods: ['fog', 'bogus'],
      daily: '2026-12-30', noHeal: true, timer: 90, weaponLock: 'daggers' },
    bossReplay: { bossId: 'pale-bishop', unlocked: ['pale-bishop', 'nope'],
      best: { 'pale-bishop': 55 }, attempts: { 'pale-bishop': 3 },
      lastMods: ['no_hit', 'bogus'] },
    arena: { active: true, wave: 99, ghost: [{ t: 1, x: 10, y: 20 }] },
    speedrun: { running: true, splits: { frostfall: 61, bogus: 1 },
      best: { frostfall: 70 }, bestTotal: 900 },
    dailyBest: { '2026-12-30': 300, bogus: 1 }, attrPoints: 4 });
  assert.equal(v.stance, 'aggressive');
  assert.deepEqual(v.shortcuts, ['frostfall:gate']);
  assert.deepEqual(v.broken, ['d1']);
  assert.deepEqual(v.bossIntroSeen, ['frost-guardian']);
  assert.equal(v.challengeWins.no_hit_boss, 2);
  assert.equal(v.challengeMods.challenge, 'no_flask_region');
  assert.deepEqual(v.challengeMods.mods, ['fog']);
  assert.equal(v.challengeMods.noHeal, true);
  assert.equal(v.challengeMods.weaponLock, 'daggers');
  assert.equal(v.bossReplay.bossId, 'pale-bishop');
  assert.deepEqual(v.bossReplay.unlocked, ['pale-bishop']);
  assert.equal(v.arena.wave, 99); // endless arena assert.equal(v.arena.ghost.length, 1);
  assert.deepEqual(v.speedrun.splits, { frostfall: 61 });
  assert.deepEqual(v.dailyBest, { '2026-12-30': 300 });
  assert.equal(v.attrPoints, 4);
  assert.deepEqual(X.validateExtras(v), v, 'idempotent');
  assert.equal(X.validateExtras({ stance: 'bogus' }).stance, 'balanced');
  assert.equal(X.validateExtras({ challengeMods: {} }).challengeMods, null);
});
t('v7.1 merchant stock reacts to story/reputation, no arbitrage', () => {
  const base = X.merchantStock('frostfall', 0);
  const trusted = X.merchantStock('frostfall', 0,
    { trust: 60, morality: -40, questOutcomes: { price_of_ash: 'return_sealed' } });
  assert.ok(trusted.length > base.length);
  assert.ok(trusted.some(g => g.id === 'frost_crystal' && g.tag === 'story'));
  assert.ok(trusted.some(g => g.tag === 'abyssal'));
  assert.ok(trusted.find(g => g.id === 'throwing_knife').price <
    base.find(g => g.id === 'throwing_knife').price, 'trust discount');
  const robbed = X.merchantStock('frostfall', 0,
    { questOutcomes: { price_of_ash: 'open_and_share' } });
  assert.ok(robbed[0].price > base[0].price, 'robbed merchant raises prices');
  for (const stock of [base, trusted, robbed])
    assert.deepEqual(X.shopPriceCheck(stock), []);
});
t('v7.1 arena/challenge/daily/speedrun/boss-replay state machines', () => {
  let arena = X.arenaStart(100);
  assert.equal(arena.wave, 1);
  let r = X.arenaWaveCleared(arena, 130);
  assert.equal(r.clearedWave, 1); assert.equal(r.arena.wave, 2);
  assert.ok(r.reward.souls > 0); assert.equal(r.done, false);
  arena = { ...r.arena, wave: 10, ghost: [{ t: 1, x: 1, y: 2 }] };
  r = X.arenaWaveCleared(arena, 400);
  assert.equal(r.done, true); assert.equal(r.arena.active, false);
  assert.equal(r.arena.ghostBest.length, 1);
  const cm = X.challengeStart('no_flask_region',
    { playTime: 50, baseline: { kills: 5, deaths: 1 } }).challengeMods;
  assert.equal(X.evaluateChallengeRun(cm,
    { kills: 9, deaths: 1, flasksUsed: 0, playTime: 200 }).ok, true);
  assert.equal(X.evaluateChallengeRun(cm,
    { kills: 9, deaths: 1, flasksUsed: 1, playTime: 200 }).ok, false);
  const daily = X.dailyChallenge(new Date('2026-12-30T12:00:00Z'));
  assert.equal(daily.modifiers.length, 2);
  assert.ok(daily.modifiers.every(m => X.DAILY_MODIFIERS[m].name.fa &&
    X.DAILY_MODIFIERS[m].name.en));
  const rec = X.recordDailyBest({}, daily.date, 240);
  assert.equal(rec.improved, true);
  assert.equal(X.recordDailyBest(rec.dailyBest, daily.date, 300).improved, false);
  let sr = X.speedrunStart({}, 1000);
  const split = X.speedrunSplit(sr, 'frostfall', 1090);
  assert.equal(split.split.time, 90);
  sr = split.speedrun;
  assert.equal(X.speedrunSplit(sr, 'frostfall', 1200).split, null, 'no double split');
  const fin = X.speedrunFinish(sr, 1600);
  assert.equal(fin.total, 600); assert.equal(fin.speedrun.bestTotal, 600);
  assert.equal(fin.speedrun.best.frostfall, 90);
  assert.equal(X.formatTime(90.5), '1:30.50');
  const br = X.bossReplayRecord({}, 'frost-guardian', 80, ['no_hit']);
  assert.equal(br.ok, true); assert.ok(br.reward.souls > 300);
  assert.equal(br.bossReplay.best['frost-guardian'], 80);
  assert.equal(X.bossReplayRecord(br.bossReplay, 'frost-guardian', 90, [])
    .improved, false);
});
t('v7.1 region drops + weapon tiers + effect formatting', () => {
  const drops = X.rollDrops('husk', 'ashen', () => 0);
  assert.ok(drops.items.some(i => i.item === 'ember_heart'), 'region material');
  assert.equal(X.rollDrops('husk', 'ashen', () => 0.999).items.length, 0);
  assert.equal(X.regionDropTable().length, 5);
  assert.equal(prog.weaponTier(0).id, 'worn');
  assert.equal(prog.weaponTier(5).id, 'radiant');
  assert.equal(prog.weaponTier(10).id, 'white_devil');
  assert.ok(prog.weaponTier(10).name.fa && prog.weaponTier(10).color);
  assert.deepEqual(X.formatEffects({ holyDamageMul: 0.1 }, 'en'),
    ['Holy damage +10%']);
  assert.ok(X.formatEffects({ defense: -0.18 }, 'fa')[0].includes('-18%'));
  const sum = X.socketSummary({ longsword: ['frost_gem'] }, 'longsword', 4);
  assert.equal(sum.cap, 2); assert.equal(sum.empty, 1);
  assert.ok(sum.effects.frostDamageMul > 0);
});
t('v7.1 risk relics live in RELICS and penalty lands in computeStats', () => {
  for (const id of Object.keys(X.RISK_RELICS)) {
    assert.ok(prog.RELICS[id], id + ' in registry');
    assert.ok(prog.RELICS[id].penalty, id + ' penalty');
  }
  const st = prog.computeStats({}, 'longsword', ['glass_halo'], [], {}, 0,
    { effects: { damageMul: 0.1, bogusKey: 9 } });
  assert.equal(st.effects.defense, -0.18);
  assert.equal(st.effects.damageMul, 0.1);
  assert.ok(st.unknown.includes('bogusKey'));
});

console.log(`\n${pass} passed, ${fail} failed`);
if (fail) process.exitCode = 1;

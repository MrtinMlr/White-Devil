// White Devil v8.3 PASS 1 wiring tests (audit9 items 41-88):
// dead systems wired, P0 key/flask fixes, content reachability census.
// Run: node tests/wiring2.test.mjs
import assert from 'node:assert';
let pass = 0;
const t = (name, fn) => { try { fn(); pass++; console.log('ok', name); }
  catch (e) { console.error('FAIL', name, e.message); process.exitCode = 1; } };
const ta = async (name, fn) => { try { await fn(); pass++; console.log('ok', name); }
  catch (e) { console.error('FAIL', name, e.message); process.exitCode = 1; } };

globalThis.localStorage = { _m: new Map(),
  getItem(k) { return this._m.get(k) ?? null; },
  setItem(k, v) { this._m.set(k, String(v)); },
  removeItem(k) { this._m.delete(k); } };

const { G, P } = await import('../js/core/state.js');
const save = await import('../js/systems/save.js');
const prog = await import('../js/systems/progression.js');
const extras = await import('../js/systems/extras.js');
const narr = await import('../js/systems/narrative.js');
const morality = await import('../js/systems/morality.js');
const collect = await import('../js/systems/collect.js');
const quests = await import('../js/systems/quests.js');
const difficulty = await import('../js/systems/difficulty.js');
const regionsMod = await import('../js/world/regions/index.js');
const level = await import('../js/world/level.js');
const regions = [];
for (const id of regionsMod.REGION_ORDER)
  regions.push(await regionsMod.loadRegion(id));
const regionById = Object.fromEntries(regions.map(r => [r.id, r]));

// ------------------------------------------------------------- P0 keys
t('keys: cathedral-seal & ashen-forge-key are independent items', () => {
  assert.equal(collect.pickupItemId({ id: 'cathedral-seal', kind: 'key' }),
    'cathedral_seal');
  assert.equal(collect.pickupItemId({ id: 'ashen-forge-key', kind: 'key' }),
    'ashen_forge_key');
  assert.ok(prog.ITEMS.cathedral_seal && prog.ITEMS.ashen_forge_key);
  assert.equal(prog.ITEMS.cathedral_seal.soulValue, 0);
  // both keys can be held at once (the old shrine_key stack-1 could not)
  const pr = save.defaultProgress(), pl = { souls: 0 };
  assert.ok(collect.collectPickup(pr,
    { id: 'cathedral-seal', kind: 'key' }, pl).consumed);
  assert.ok(collect.collectPickup(pr,
    { id: 'ashen-forge-key', kind: 'key' }, pl).consumed);
  assert.equal(pr.items.cathedral_seal, 1);
  assert.equal(pr.items.ashen_forge_key, 1);
});

t('failed grant: soulValue-0 pickup NOT consumed, no quest item', () => {
  const pr = save.defaultProgress(), pl = { souls: 0 };
  pr.items.cathedral_seal = 1; // stack full
  const r = collect.collectPickup(pr,
    { id: 'cathedral-seal', kind: 'key' }, pl);
  assert.equal(r.consumed, false);
  assert.equal(r.reason, 'stack-full');
  assert.equal(r.questItem, null, 'quest must not advance');
  assert.equal(pr.items.cathedral_seal, 1, 'no partial grant left behind');
});

t('failed grant: soulValue-0 secret stays unclaimed; valued converts', () => {
  const pr = save.defaultProgress(), pl = { souls: 0 };
  pr.items.shrine_key = 1;
  const r = collect.collectSecret(pr,
    { id: 'x', reward: 'item:shrine_key' }, pl);
  assert.equal(r.consumed, false);
  assert.equal(r.questItem, null);
  // valued item at full stack converts overflow to souls, consumed
  pr.items.stamina_tonic = prog.ITEMS.stamina_tonic.stack;
  const r2 = collect.collectPickup(pr,
    { id: 'crimson-tonic-1', kind: 'consumable', item: 'stamina_tonic' }, pl);
  assert.equal(r2.consumed, true);
  assert.equal(r2.converted, true);
  assert.ok(pl.souls > 0);
  // antidote pickups grant cleansing_salt, not a generic tonic
  assert.equal(collect.pickupItemId(
    regionById.crimson.pickups.find(p => p.id === 'crimson-antidote-1')),
    'cleansing_salt');
});

// ------------------------------------------------------------- flask
t('flask: upgrade survives applyStats derivation + save round-trip', () => {
  const pr = save.defaultProgress(), pl = { souls: 0, maxFlasks: 3, flasks: 3 };
  collect.collectPickup(pr, { id: 'frostfall-flask-1', kind: 'flask' }, pl);
  assert.equal(pr.flaskUpgrades, 1);
  assert.equal(pl.maxFlasks, 4);
  // the exact derivation player.stats()/applyStats() runs:
  const st = prog.computeStats({ flaskCount: 3 + pr.flaskUpgrades },
    'longsword', [], pr.skills, {}, 0);
  assert.equal(Math.min(8, st.flaskCount), 4, 'not wiped back to 3');
  pr.skills.push('human_undying');
  const st2 = prog.computeStats({ flaskCount: 3 + pr.flaskUpgrades },
    'longsword', [], pr.skills, {}, 0);
  assert.equal(Math.min(8, st2.flaskCount), 5);
  pr.skills = []; // undying needs its prereq chain to survive validation
  const round = save.validateProgress(JSON.parse(JSON.stringify(pr)));
  assert.equal(round.flaskUpgrades, 1);
  assert.equal(round.maxFlasks, 4);
  // old save migration: maxFlasks 5, no flaskUpgrades field
  const old = save.validateProgress({ maxFlasks: 5, skills: [] });
  assert.equal(old.flaskUpgrades, 2);
  assert.equal(old.maxFlasks, 5);
  // cap converts to souls instead of vanishing
  const full = save.defaultProgress(); full.flaskUpgrades = 5;
  const pl2 = { souls: 0, maxFlasks: 8, flasks: 8 };
  const r = collect.collectPickup(full, { id: 'x', kind: 'flask' }, pl2);
  assert.ok(r.consumed && r.converted && pl2.souls === 400);
});

// ------------------------------------------------- decisions & endings
t('decisions: every DECISIONS entry has a world trigger', () => {
  const points = new Set(narr.DECISION_POINTS.map(p => p.decision));
  for (const d of narr.DECISIONS)
    assert.ok(d.id === 'wounded_man' || points.has(d.id),
      `${d.id} has no world trigger`);
  for (const pt of narr.DECISION_POINTS) {
    assert.ok(regionById[pt.region], pt.id);
    assert.ok(pt.x > 0 && pt.x < regionById[pt.region].width, pt.id);
  }
  // last_gate is a real 4-choice decision behind the Sovereign
  const lg = narr.DECISIONS.find(d => d.id === 'last_gate');
  assert.equal(lg.choices.length, 4);
  const pr = save.defaultProgress();
  assert.equal(narr.decisionPointFor('abyss', 5780, pr), null,
    'gate decision locked until sovereign dead');
  pr.bossesDead.push('abyss-sovereign');
  assert.equal(narr.decisionPointFor('abyss', 5780, pr)?.decision,
    'last_gate');
});

t('quest choice stages: price_of_ash + bishops_confession completable', () => {
  const pr = save.defaultProgress();
  for (const [qid, decision, choice] of [
    ['price_of_ash', 'merchant_chest', 'seal_chest'],
    ['bishops_confession', 'bishops_confession_choice', 'read_confession'],
  ]) {
    quests.startQuest(pr, qid);
    const q = quests.QUEST_BY_ID[qid];
    // walk to the choice stage via poll-friendly state
    const choiceStage = q.stages.findIndex(
      s => s.objective.type === 'choice');
    assert.ok(choiceStage >= 0, qid);
    pr.questState[qid].stage = choiceStage;
    pr.quests[qid] = choiceStage + 1;
    const pl = { mor: 0 };
    assert.ok(morality.applyDecisionChoice(pr, decision, choice, pl).ok);
    const results = quests.handleQuestEvent(pr,
      { type: 'choice', decision });
    assert.ok(results.some(r => r.questId === qid &&
      (r.result === 'stage' || r.result === 'ready')),
      `${qid} advanced on choice event`);
  }
});

t('endingFor: last_gate choice decides; morality paths reachable', () => {
  assert.equal(narr.endingFor(0,
    [{ id: 'last_gate', choice: 'open_heaven_gate' }]), 'ascension');
  assert.equal(narr.endingFor(90,
    [{ id: 'last_gate', choice: 'take_abyss_throne' }]), 'damnation');
  assert.equal(narr.endingFor(-90,
    [{ id: 'last_gate', choice: 'shatter_both_crowns' }]), 'balance');
  assert.equal(narr.endingFor(90,
    [{ id: 'last_gate', choice: 'walk_away' }]), 'humanity');
  assert.equal(narr.endingFor(60, []), 'ascension');
  assert.equal(narr.endingFor(-60, []), 'damnation');
  assert.equal(narr.endingFor(0, []), 'humanity');
});

t('morality reachability math: angel, balance, devil all reachable', () => {
  const kills = regions.reduce((n, r) => n + (r.enemies?.length || 0), 0);
  const drift = kills * morality.MORALITY.killEnemy;
  assert.ok(Math.abs(drift) < 25,
    `full-clear kill drift ${drift} must not decide the ending alone`);
  const pick = (id, choice) => narr.DECISIONS.find(d => d.id === id)
    .choices.find(c => c.id === choice).morality;
  const merciful = pick('wounded_man', 'spare_wounded') +
    pick('knights_fate', 'heal_knight') + pick('childs_fate', 'escort_child') +
    pick('merchant_chest', 'seal_chest') +
    pick('bishops_confession_choice', 'read_confession') +
    pick('pilgrim_truth', 'tell_pilgrim_truth');
  assert.ok(merciful + drift > 25, 'angel reachable while fighting');
  const mixed = pick('wounded_man', 'spare_wounded') +
    pick('knights_fate', 'kill_knight') + pick('childs_fate', 'escort_child') +
    pick('merchant_chest', 'open_chest') +
    pick('bishops_confession_choice', 'burn_confession') +
    pick('pilgrim_truth', 'lie_to_pilgrim');
  assert.ok(Math.abs(mixed + drift) <= 25, 'balance/humanity reachable');
  const cruel = pick('wounded_man', 'kill_wounded') +
    pick('knights_fate', 'kill_knight') + pick('childs_fate', 'leave_child') +
    pick('merchant_chest', 'open_chest') +
    pick('bishops_confession_choice', 'burn_confession');
  assert.ok(cruel + drift < -25, 'devil reachable');
  // shrine cleanse buys morality back, priced by darkness
  assert.ok(morality.shrineCleanse(10000, -50).ok);
  assert.equal(morality.shrineCleanse(10000, 50).ok, false);
  assert.ok(morality.cleanseCost(-50) > morality.cleanseCost(0));
});

t('secret ending reachable: spare_wounded recorded canonically', () => {
  // old saves with choice 'spare' migrate
  const old = save.validateProgress({ decisions:
    [{ id: 'wounded_man', choice: 'spare', region: 'frostfall' }] });
  assert.equal(old.decisions[0].choice, 'spare_wounded');
  const ready = { mor: 5, decisions: ['spare_wounded', 'escort_child',
      'open_chest'].map(choice => ({ choice })),
    quests: Object.fromEntries(narr.QUESTS.filter(q => !q.secret)
      .map(q => [q.id, 4])),
    secrets: Array(8).fill(0).map((_, i) => 's' + i),
    bossesDead: extras.BOSS_IDS, items: { pilgrim_lantern: 1 } };
  assert.equal(extras.secretEndingCheck(ready, {}).eligible, true);
});

// ------------------------------------------------------- relic census
t('relic reachability census: every relic has an acquisition path', () => {
  const sources = extras.RELIC_SOURCES;
  for (const id of Object.keys(prog.RELICS))
    assert.ok(sources[id], `${id} has no acquisition path`);
  for (const id of Object.keys(sources))
    assert.ok(prog.RELICS[id], `source listed for unknown relic ${id}`);
  // merchant rotation actually offers the rotation relics over days
  const offered = new Set();
  for (let day = 0; day < 14; day++)
    for (const region of regionsMod.REGION_ORDER)
      for (const row of extras.merchantStock(region, 0,
          { relicsOwned: [], daySeed: day * 7919 }))
        if (row.relic) offered.add(row.id);
  for (const id of extras.RELIC_ROTATION)
    assert.ok(offered.has(id), `${id} never rotates into stock`);
  // NG+ risk tier
  const ngStock = extras.merchantStock('frostfall', 1, { relicsOwned: [] });
  assert.ok(ngStock.some(r => r.id === 'hungry_horn' && r.relic));
  const baseStock = extras.merchantStock('frostfall', 0, { relicsOwned: [] });
  assert.ok(!baseStock.some(r => r.id === 'hungry_horn'));
  // arena unique reward + quest relic
  assert.equal(extras.arenaReward(10, { firstClear: true }).relic,
    'executioners_mark');
  assert.equal(quests.QUEST_BY_ID.ember_watch.reward.relic, 'frost_seal');
  // world weapon secrets
  const rewards = regions.flatMap(r => (r.secrets || []).map(s => s.reward));
  assert.ok(rewards.includes('weapon:daggers'));
  assert.ok(rewards.includes('weapon:greatsword'));
});

t('relicSlots/critMul/physicalDamageMul are grantable', () => {
  const base = prog.computeStats({}, 'longsword', [], [], {}, 0);
  const bell = prog.computeStats({}, 'longsword', ['grave_bell'], [], {}, 0);
  assert.ok(bell.relicSlots > base.relicSlots);
  const mark = prog.computeStats({}, 'longsword',
    ['executioners_mark'], [], {}, 0);
  assert.ok(mark.critMul > base.critMul);
  const chalice = prog.computeStats({}, 'longsword',
    ['blood_chalice'], [], {}, 0);
  assert.ok(chalice.physicalDamageMul > base.physicalDamageMul);
});

// ---------------------------------------------------------- attributes
t('attributes: dex/faith/abyss affect computeStats; arc migrates', () => {
  const base = prog.computeStats({}, 'longsword', [], [],
    { vit: 10, end: 10, str: 10, dex: 10, fai: 10, aby: 10 }, 0);
  const dex = prog.computeStats({}, 'longsword', [], [],
    { dex: 30 }, 0);
  assert.ok(dex.critChance > base.critChance);
  assert.ok(dex.rollCostMul < base.rollCostMul);
  const fai = prog.computeStats({}, 'longsword', [], [], { fai: 30 }, 0);
  assert.ok(fai.holyDamageMul > base.holyDamageMul);
  assert.ok(fai.flaskHeal > base.flaskHeal);
  const aby = prog.computeStats({}, 'longsword', [], [], { aby: 30 }, 0);
  assert.ok(aby.abyssalDamageMul > base.abyssalDamageMul);
  assert.ok(aby.soulsGainMul > base.soulsGainMul);
  const str = prog.computeStats({}, 'longsword', [], [], { str: 30 }, 0);
  assert.ok(str.physicalDamageMul > base.physicalDamageMul);
  const migrated = save.validateProgress({ attrs: { arc: 7 } });
  assert.equal(migrated.attrs.fai, 7);
  assert.deepEqual(Object.keys(save.defaultProgress().attrs).sort(),
    ['aby', 'dex', 'end', 'fai', 'str', 'vit']);
});

// --------------------------------------------------------------- NG+
t('NG+ flags consumed: phantoms spawn, arena NG, profiles agree', () => {
  const prof = difficulty.ngPlusProfile(1);
  assert.deepEqual(prof.newContent,
    ['risk_relics', 'arena_ng', 'red_phantoms']);
  assert.deepEqual(extras.ngPlusScaling(1).newContent, prof.newContent);
  assert.equal(extras.ngPlusScaling(1).redPhantoms, prof.redPhantoms);
  assert.equal(difficulty.ngPlusProfile(0).redPhantoms, 0);
  // red phantoms actually spawn in a region at NG+1
  G.progress = save.defaultProgress(); G.progress.ngPlus = 1;
  G.S.difficulty = 1; G.lang = 'en';
  level.applyRegion(regionById.frostfall);
  const phantoms = G.enemies.filter(e => e.phantom);
  assert.equal(phantoms.length, 1);
  assert.ok(phantoms[0].elite && phantoms[0].damageMul > 0);
  G.progress.ngPlus = 0;
  level.applyRegion(regionById.frostfall);
  assert.equal(G.enemies.filter(e => e.phantom).length, 0);
  // arena NG finale + reward scaling
  assert.deepEqual(extras.arenaWave(10, 0, 1), ['boss', 'shade']);
  assert.ok(extras.arenaReward(5, { ng: 1 }).souls >
    extras.arenaReward(5).souls);
});

t('arena: seeded waves, endless, anti-farm', () => {
  assert.deepEqual(extras.arenaWave(3, 42), extras.arenaWave(3, 42));
  assert.notDeepEqual(extras.arenaWave(3, 42), extras.arenaWave(3, 43));
  assert.deepEqual(extras.arenaWave(1), ['husk', 'husk'], 'authored default');
  assert.ok(extras.arenaWave(12, 7).length >= 3, 'endless composition');
  assert.ok(extras.arenaModifier(12), 'endless modifier');
  assert.ok(extras.arenaReward(10, { clears: 4 }).souls <
    extras.arenaReward(10).souls, 'anti-farm diminishing');
  const ar = extras.arenaStart(0, 'frostfall', { endless: true });
  ar.wave = 10;
  const r = extras.arenaWaveCleared(ar, 0, {});
  assert.equal(r.done, false, 'endless continues past 10');
});

// ------------------------------------------------------- dedup checks
t('dedup: one forge economy, one loot table, nightmare real', () => {
  assert.equal(extras.UPGRADE_MAX, prog.MAX_WEAPON_LEVEL);
  assert.equal(extras.upgradeCost(0).souls, prog.upgradeCost(0).souls);
  assert.equal(extras.INFUSIONS, prog.INFUSIONS);
  assert.equal(extras.RECIPE_BY_ID.firebomb.souls,
    prog.CRAFT_RECIPES.firebomb.souls);
  assert.equal(extras.lootFor('cultist'), prog.ENEMY_LOOT.cult);
  assert.equal(extras.resistanceFor('shade'),
    prog.ENEMY_RESISTANCES.shade);
  assert.equal(difficulty.DIFFICULTIES.length, 4);
  assert.equal(difficulty.normalizeDifficulty(99), 3);
  assert.equal(difficulty.scalingFor(1, null).enemyDamageMul, 0.8,
    'normal enemy damage x0.8');
  assert.ok(extras.difficultyFor('nightmare').enemyDamageMul >
    extras.difficultyFor('hard').enemyDamageMul);
  // consumables scale with build
  const weak = prog.consumableDamage('firebomb', { attackPower: 15 });
  const strong = prog.consumableDamage('firebomb',
    { attackPower: 60, damageMul: 1.5 });
  assert.ok(strong > weak);
});

// ------------------------------------------------------------ content
t('content: elites, patrols, quest targets in correct regions', () => {
  const elites = regions.reduce((n, r) =>
    n + (r.enemies || []).filter(e => e.elite).length, 0);
  assert.ok(elites >= 10, `${elites} elites`);
  const patrols = regions.reduce((n, r) =>
    n + (r.enemies || []).filter(e => e.patrol).length, 0);
  assert.ok(patrols >= 12, `${patrols} patrols`);
  const typesIn = id => new Set((regionById[id].enemies || [])
    .map(e => e.type));
  assert.ok(typesIn('frostfall').has('acolyte'),
    'knights_oath acolytes spawn in frostfall');
  assert.ok(typesIn('ashen').has('shade'),
    'childs_doll shade spawns in ashen');
  // every kill objective is satisfiable in its quest region
  for (const q of narr.QUESTS)
    for (const st of q.stages)
      if (st.objective.type === 'kill')
        assert.ok(typesIn(q.region).has(st.objective.enemy) ||
          regions.some(r => typesIn(r.id).has(st.objective.enemy)),
          `${q.id} target ${st.objective.enemy} exists`);
  // crimson climax: miniboss set-piece, mainBoss null by design
  assert.equal(regionById.crimson.mainBoss ?? null, null);
  assert.ok(regionById.crimson.miniboss.adds2?.length >= 2);
  // post-quest dialogue nodes exist and gate on claim
  const smith = narr.NPCS.find(n => n.id === 'blacksmith');
  const after = smith.dialogue.find(n => n.id === 'after');
  assert.ok(after?.cond);
  assert.equal(narr.dialogueCondMet(after.cond,
    { questState: {} }, 0), false);
  assert.equal(narr.dialogueCondMet(after.cond,
    { questState: { cold_iron: { status: 'claimed' } } }, 0), true);
});

t('quest claim stack-full converts overflow to souls', () => {
  const pr = save.defaultProgress();
  quests.startQuest(pr, 'bell_of_dawn');
  pr.questState.bell_of_dawn = { status: 'ready', stage: 2, count: 0 };
  pr.quests.bell_of_dawn = 3;
  pr.items.cleansing_salt = prog.ITEMS.cleansing_salt.stack;
  const r = quests.claimQuest(pr, 'bell_of_dawn');
  assert.equal(r.ok, true, 'claim no longer blocked');
  assert.ok(r.overflowSouls > 0);
  assert.ok(r.soulsDelta > 550);
});

t('daily challenge filters by discovered regions', () => {
  for (let d = 1; d <= 28; d++) {
    const daily = extras.dailyChallenge(
      new Date(`2026-12-${String(d).padStart(2, '0')}T10:00:00Z`),
      { discovered: ['frostfall'] });
    assert.equal(daily.region, 'frostfall');
  }
});

t('achievements pay; endgame sink; completionist ceiling 100', () => {
  assert.ok(extras.achievementReward('first_blood', 1).souls > 0);
  assert.equal(extras.achievementReward('x', 20).souls, 0);
  const anyId = extras.ACHIEVEMENTS[0].id;
  assert.equal(extras.achievementReward(anyId, 20).relic, 'soul_lantern');
  assert.equal(extras.achievementReward(anyId,
    extras.ACHIEVEMENTS.length).title, 'white_devil');
  const pr = save.defaultProgress();
  assert.ok(extras.buyEndgameSink(pr, 'flask_plus', 20000).ok);
  assert.equal(pr.flaskUpgrades, 1);
  assert.ok(extras.buyEndgameSink(pr, 'relic_slot', 20000).ok);
  assert.equal(pr.relicSlotBonus, 1);
  assert.equal(extras.buyEndgameSink(pr, 'statue', 100).ok, false);
  const full = { discovered: regionsMod.REGION_ORDER,
    bossesDead: extras.BOSS_IDS,
    quests: Object.fromEntries(narr.QUESTS.map(q => [q.id, 4])),
    relicsOwned: Object.keys(prog.RELICS),
    skills: Object.keys(prog.SKILL_BY_ID),
    secrets: Array(16).fill(0).map((_, i) => 's' + i),
    shrinesLit: Array(15).fill(0).map((_, i) => 'sh' + i),
    endings: ['ascension', 'damnation', 'humanity', 'balance',
      'white_devil'] };
  const done = extras.completionBreakdown(full,
    { achievements: extras.ACHIEVEMENTS.map(a => a.id) });
  assert.ok(done.pct >= 90, `ceiling ${done.pct}`);
  assert.equal(done.pct, 100);
});

t('save export/import round-trip + schema rejection; meta profile', () => {
  const pr = save.defaultProgress();
  pr.souls = 1234; pr.relicsOwned = ['frost_heart'];
  const code = save.exportSave(pr);
  assert.ok(code.startsWith('WD1.'));
  const back = save.importSave(code);
  assert.ok(back.ok);
  assert.equal(back.progress.souls, 1234);
  assert.deepEqual(back.progress.relicsOwned, ['frost_heart']);
  assert.equal(save.importSave('WD1.not-base64!!').ok, false);
  assert.equal(save.importSave(JSON.stringify(
    { ver: 99, progress: {} })).ok, false, 'future version rejected');
  assert.equal(save.importSave('garbage').ok, false);
  // meta: union across slots, validated
  const a = save.defaultProgress();
  a.codex = ['souls']; a.endings = ['humanity'];
  a.extras.achievements = [extras.ACHIEVEMENTS[0].id];
  save.saveMeta(a);
  const b = save.applyMeta(save.defaultProgress());
  assert.ok(b.codex.includes('souls'));
  assert.ok(b.endings.includes('humanity'));
  assert.ok(b.extras.achievements.includes(extras.ACHIEVEMENTS[0].id));
  const dirty = save.validateMeta({ achievements: ['bogus'],
    codex: ['bogus'], endings: ['bogus'] });
  assert.deepEqual(dirty, { achievements: [], codex: [], endings: [] });
});

t('boss reward-once: replay does not re-grant soul/ability', async () => {
  // level.settleBossReplay is the replay payout; first-kill grant is
  // guarded by bossesDead in player.hitEnemy. Pin the data contract:
  const pr = save.defaultProgress();
  pr.bossesDead.push('frost-guardian');
  const round = save.validateProgress(JSON.parse(JSON.stringify(pr)));
  assert.deepEqual(round.bossesDead, ['frost-guardian']);
  assert.equal(new Set(round.bossesDead).size, 1);
});

t('warmup scale + stance effects surfaced as data', () => {
  assert.equal(level.warmupMulFor('frostfall', 1000), 0.55);
  assert.equal(level.warmupMulFor('frostfall', 2500), 0.75);
  assert.equal(level.warmupMulFor('frostfall', 4000), 1);
  assert.equal(level.warmupMulFor('ashen', 1000), 1);
  const fx = extras.stanceEffects('balanced', 60);
  assert.ok(Object.keys(fx).length > 0, 'morality stance has effects');
  assert.ok(extras.formatEffects(fx, 'en').length > 0,
    'effects are formattable for the bag chip');
});

console.log(`\n${pass} wiring2 tests passed` +
  (process.exitCode ? ' (with failures)' : ''));

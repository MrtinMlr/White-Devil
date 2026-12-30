// White Devil v8.2 slice A wiring tests (audit7 P0): mainBoss/miniboss
// separation, gamepad state gating, save v2 morality migration, central
// grantItem stack/overflow, registry validation, echo cap.
// Run: node tests/wiring.test.mjs   (CI: .github/workflows/test.yml)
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
const registry = await import('../js/systems/registry.js');
const extras = await import('../js/systems/extras.js');
const regions = await import('../js/world/regions/index.js');
const level = await import('../js/world/level.js');
const input = await import('../js/input.js');

const freshProgress = () => {
  G.progress = save.defaultProgress();
  G.S.difficulty = 1; // normal: bossHpMul/soulsMul exactly 1
  G.lang = 'en';
  return G.progress;
};

// Expected authored wiring (audit7 acceptance table). hp/souls/poise/name
// are BOSS_DEFS values; x/arena are region mainBoss values.
const EXPECTED = {
  frostfall: { main: 'frost-guardian', x: 4440, arena: [4320, 4560],
    hp: 420, poise: 12, souls: 800, name: 'GATE GUARDIAN',
    ability: 'holy-seal', soulItem: 'gate_guardian_soul',
    miniboss: 'frostfall-graveyard-warden', mbX: 4080, mbHp: 340 },
  cathedral: { main: 'pale-bishop', x: 4860, arena: [4720, 5040],
    hp: 520, poise: 10, souls: 1200, name: 'THE PALE BISHOP',
    ability: 'shadow-dash', soulItem: 'nameless_saint_soul',
    miniboss: 'cathedral-choir-captain', mbX: 4300, mbHp: 420 },
  crimson: { main: null,
    miniboss: 'crimson-mothers-thorn', mbX: 4020, mbHp: 440 },
  ashen: { main: 'ashen-warden', x: 5160, arena: [5000, 5320],
    hp: 680, poise: 16, souls: 1800, name: 'ASHEN WARDEN',
    ability: null, soulItem: 'ashen_warden_soul',
    miniboss: 'ashen-forge-ember', mbX: 3360, mbHp: 460 },
  abyss: { main: 'abyss-sovereign', x: 5560, arena: [5400, 5740],
    hp: 900, poise: 18, souls: 3000, name: 'ABYSS SOVEREIGN',
    ability: null, soulItem: 'abyss_sovereign_soul',
    miniboss: 'abyss-mirror-self', mbX: 4860, mbHp: 520 },
};
const loaded = {};
for (const id of regions.REGION_ORDER) loaded[id] = await regions.loadRegion(id);

for (const id of regions.REGION_ORDER) {
  await ta(`wiring ${id}: mainBoss/miniboss spawn exactly once, canonical`, () => {
    const exp = EXPECTED[id], data = loaded[id];
    freshProgress();
    // authored data: explicit mainBoss (null for crimson), no stat overrides
    assert.ok('mainBoss' in data, 'mainBoss field explicit');
    if (exp.main) {
      assert.deepEqual(data.mainBoss,
        { id: exp.main, x: exp.x, arena: exp.arena });
      assert.equal(data.boss, data.mainBoss, 'legacy alias is same object');
    } else assert.equal(data.mainBoss, null);
    assert.equal(data.miniboss.id, exp.miniboss);
    assert.equal(data.miniboss.x, exp.mbX);
    assert.equal(data.miniboss.hp, exp.mbHp);

    level.applyRegion(data);
    // miniboss: one named elite at its own coords/hp
    assert.equal(level.miniboss.id, exp.miniboss);
    assert.equal(level.miniboss.alive.x, exp.mbX);
    assert.equal(level.miniboss.alive.hp, exp.mbHp);
    assert.equal(level.miniboss.alive.miniboss, true);
    assert.equal(G.enemies.filter(e => e.miniboss).length, 1,
      'exactly one miniboss spawn');
    assert.equal(G.enemies.filter(e => e.type === 'boss').length, 0,
      'main boss is not duplicated into enemies');

    if (!exp.main) {
      assert.equal(G.boss, null, 'crimson fabricates no main boss');
      assert.equal(G.bossDead, false);
      assert.equal(data.gate.kind, 'dash');
      assert.ok(!data.gate.boss);
      return;
    }
    const b = G.boss, def = level.BOSS_DEFS[exp.main];
    assert.ok(b, 'main boss spawned');
    assert.equal(b.id, exp.main);
    assert.equal(b.x, exp.x); assert.equal(b.home, exp.x);
    assert.deepEqual(b.arena, exp.arena);
    assert.deepEqual(b.arenaHome, exp.arena);
    assert.equal(b.hp, exp.hp); assert.equal(b.maxhp, exp.hp);
    assert.equal(b.poise, exp.poise); assert.equal(b.maxPoise, exp.poise);
    assert.equal(b.souls, exp.souls);
    assert.equal(b.name.en, exp.name);
    assert.equal(def.hp, exp.hp); assert.equal(def.souls, exp.souls);
    assert.equal(def.home, exp.x, 'BOSS_DEFS.home synced to authored x');
    assert.equal(def.region, id);
    assert.notEqual(b.id, level.miniboss.id);
    assert.notEqual(b.x, level.miniboss.alive.x, 'no duplicate spawn coords');
    // reward chain: ability + soul item resolve to real defs
    assert.equal(registry.BOSS_ABILITY[exp.main] || null, exp.ability);
    if (exp.ability) assert.ok(prog.ABILITIES[exp.ability], exp.ability);
    assert.equal(registry.BOSS_SOUL_ITEM[exp.main], exp.soulItem);
    assert.ok(prog.ITEMS[exp.soulItem], exp.soulItem);
    assert.equal(extras.BOSS_DEFS[exp.main].soulItem, exp.soulItem,
      'extras mirror agrees');
    assert.equal(extras.BOSS_DEFS[exp.main].ability, exp.ability);
    assert.equal(extras.BOSS_DEFS[exp.main].hp, exp.hp);
  });
}

t('wiring: registry + extras content validation clean for boss wiring', () => {
  const v = registry.validateContent(regions.REGION_ORDER.map(id => loaded[id]));
  assert.deepEqual(v.errors, []);
  const issues = extras.collectContentIssues(
    regions.REGION_ORDER.map(id => loaded[id]));
  assert.deepEqual(issues.filter(i => i.code.startsWith('mainboss') ||
    i.code.startsWith('gate-')), []);
  assert.deepEqual(registry.MAIN_BOSS_BY_REGION, {
    frostfall: 'frost-guardian', cathedral: 'pale-bishop', crimson: null,
    ashen: 'ashen-warden', abyss: 'abyss-sovereign' });
});

t('wiring: region stat overrides ignored, unknown id spawns nothing', () => {
  freshProgress();
  const data = { ...loaded.cathedral,
    mainBoss: { id: 'pale-bishop', x: 4860, arena: [4720, 5040],
      hp: 1, name: { en: 'FAKE' }, souls: 1, poise: 1 } };
  level.applyRegion(data);
  assert.equal(G.boss.hp, 520); assert.equal(G.boss.souls, 1200);
  assert.equal(G.boss.poise, 10); assert.equal(G.boss.name.en, 'THE PALE BISHOP');
  // unknown canonical id: no fabricated substitute boss
  const warns = [];
  const origWarn = console.warn; console.warn = (...a) => warns.push(a.join(' '));
  try {
    level.applyRegion({ ...loaded.cathedral,
      mainBoss: { id: 'bogus-boss', x: 4860, arena: [4720, 5040] } });
    assert.equal(G.boss, null);
    const idn = level.bossIdentity('bogus-boss');
    assert.equal(idn, level.BOSS_IDENTITY_UNKNOWN);
    assert.notEqual(idn, level.BOSS_IDENTITY['frost-guardian']);
    level.bossIdentity('bogus-boss'); // warn once per id
  } finally { console.warn = origWarn; }
  assert.equal(warns.filter(w => w.includes('bogus-boss')).length, 1);
  assert.equal(level.bossIdentity('pale-bishop'),
    level.BOSS_IDENTITY['pale-bishop']);
  // gate.boss mismatch: mainBoss wins
  level.applyRegion({ ...loaded.frostfall,
    gate: { ...loaded.frostfall.gate, boss: 'abyss-sovereign' } });
  assert.equal(G.boss.id, 'frost-guardian');
});

t('wiring: Pale Bishop -> shadow dash -> crimson dash gate chain', () => {
  const pr = freshProgress();
  assert.equal(registry.BOSS_ABILITY['pale-bishop'], 'shadow-dash');
  assert.equal(registry.BOSS_SOUL_ITEM['pale-bishop'], 'nameless_saint_soul');
  const gate = loaded.crimson.gate;
  assert.equal(prog.gateState(gate, pr, false).open, false);
  pr.abilities.push(registry.BOSS_ABILITY['pale-bishop']);
  assert.equal(prog.gateState(gate, pr, false).open, true);
  // boss soul grant at stack 1: second grant overflows to souls, reported
  const g1 = prog.grantItem(pr, 'nameless_saint_soul', 1);
  assert.equal(g1.ok, true); assert.equal(pr.items.nameless_saint_soul, 1);
  const g2 = prog.grantItem(pr, 'nameless_saint_soul', 1,
    { overflowSouls: true });
  assert.equal(g2.ok, false); assert.equal(g2.overflow, 1);
  assert.equal(g2.soulsDelta, 2500);
  assert.equal(pr.items.nameless_saint_soul, 1, 'stack limit held');
});

await ta('wiring: bossesDead save/reload + replay canonical ids only', async () => {
  const pr = freshProgress();
  pr.bossesDead = [...registry.BOSS_IDS];
  const round = save.validateProgress(JSON.parse(JSON.stringify(pr)));
  assert.deepEqual(round.bossesDead, registry.BOSS_IDS);
  G.progress = round;
  for (const id of regions.REGION_ORDER) {
    level.applyRegion(loaded[id]);
    if (EXPECTED[id].main) {
      assert.equal(G.boss, null, `${id} dead boss does not respawn`);
      assert.equal(G.bossDead, true, id);
    } else { assert.equal(G.boss, null); assert.equal(G.bossDead, false); }
  }
  // replay list = canonical four, all defeated
  const list = level.bossReplayList();
  assert.deepEqual(list.map(b => b.id), registry.BOSS_IDS);
  assert.ok(list.every(b => b.defeated));
  assert.deepEqual(await level.startBossReplay('bogus-boss'),
    { ok: false, reason: 'unknown-boss' });
  assert.deepEqual(await level.startBossReplay('crimson-mothers-thorn'),
    { ok: false, reason: 'unknown-boss' }, 'miniboss is not replayable');
  G.progress = freshProgress();
  assert.deepEqual(await level.startBossReplay('pale-bishop'),
    { ok: false, reason: 'not-defeated' });
  // persisted replay state: unknown ids dropped, canonical kept
  const ex = extras.validateExtras({ bossReplay: { bossId: 'bogus',
    unlocked: ['pale-bishop', 'bogus'], wins: { 'pale-bishop': 2, bogus: 9 } },
    bossReplayWins: { 'ashen-warden': 1 } });
  assert.equal(ex.bossReplay.bossId, null);
  assert.deepEqual(ex.bossReplay.unlocked, ['pale-bishop']);
  assert.deepEqual(ex.bossReplay.wins, { 'pale-bishop': 2 });
  assert.equal(extras.bossReplayRecord({}, 'bogus', 60).ok, false);
  assert.equal(extras.bossReplayRecord({}, 'pale-bishop', 60).ok, true);
});

// ---------------------------------------------------------- gamepad gating
const pad = (down = [], axes = [0, 0]) => ({ index: 0, axes,
  buttons: Array.from({ length: 16 }, (_, i) => ({ pressed: down.includes(i) })) });
const PAD_BTN = { attack: 2, map: 8, pause: 9 };
function padHarness() {
  const calls = { pause: 0, resume: 0, map: 0 };
  G.ui = { pause: () => calls.pause++, resume: () => calls.resume++,
    openPanel: name => { if (name === 'map') calls.map++; } };
  G.pressed = {}; G.touchK = {}; G.stickX = 0; G.stickY = 0;
  input.resetPadInputs();
  return calls;
}
const press = (btn, opts) => { // one full press+release edge
  input.pollPadWith(pad([btn]), opts);
  input.pollPadWith(pad([]), opts);
};

t('gamepad: pause only play<->pause, never from other states', () => {
  const calls = padHarness();
  press(PAD_BTN.pause, { state: 'play', portraitBlocked: false });
  assert.equal(calls.pause, 1); assert.equal(calls.resume, 0);
  press(PAD_BTN.pause, { state: 'pause', portraitBlocked: false });
  assert.equal(calls.resume, 1);
  for (const state of ['menu', 'portrait', 'dialogue', 'choice', 'story',
      'over', 'end', 'loading']) {
    press(PAD_BTN.pause, { state, portraitBlocked: false });
    assert.equal(calls.pause, 1, `pause from ${state}`);
    assert.equal(calls.resume, 1, `resume from ${state}`);
  }
});

t('gamepad: map only in play; gameplay buttons/axes only in play', () => {
  const calls = padHarness();
  press(PAD_BTN.map, { state: 'play', portraitBlocked: false });
  assert.equal(calls.map, 1);
  for (const state of ['pause', 'menu', 'dialogue', 'choice', 'portrait']) {
    press(PAD_BTN.map, { state, portraitBlocked: false });
    assert.equal(calls.map, 1, `map from ${state}`);
  }
  // attack press + stick: live in play, dead elsewhere
  input.pollPadWith(pad([PAD_BTN.attack], [1, 0]),
    { state: 'play', portraitBlocked: false });
  assert.equal(G.pressed.attack, true); assert.equal(G.touchK.attack, true);
  assert.ok(G.stickX > 0.9);
  G.pressed = {};
  input.pollPadWith(pad([PAD_BTN.attack], [1, 0]),
    { state: 'dialogue', portraitBlocked: false });
  assert.equal(G.pressed.attack, undefined);
  assert.equal(G.touchK.attack, false);
  assert.equal(G.stickX, 0, 'pad axis released outside play');
});

t('gamepad: portrait gate blocks everything, held button cannot leak', () => {
  const calls = padHarness();
  for (const btn of [PAD_BTN.pause, PAD_BTN.map, PAD_BTN.attack])
    press(btn, { state: 'pause', portraitBlocked: true });
  press(PAD_BTN.pause, { state: 'play', portraitBlocked: true });
  assert.deepEqual(calls, { pause: 0, resume: 0, map: 0 });
  assert.equal(G.pressed.attack, undefined);
  // hold pause through the gate, gate lifts while still held: no edge
  input.pollPadWith(pad([PAD_BTN.pause]),
    { state: 'pause', portraitBlocked: true });
  input.pollPadWith(pad([PAD_BTN.pause]),
    { state: 'pause', portraitBlocked: false });
  assert.equal(calls.resume, 0, 'held-through-gate press must not fire');
  input.pollPadWith(pad([]), { state: 'pause', portraitBlocked: false });
  press(PAD_BTN.pause, { state: 'pause', portraitBlocked: false });
  assert.equal(calls.resume, 1, 'fresh press after release works');
  assert.deepEqual(input.padGate('portrait', false),
    { blocked: true, pause: null, map: false, gameplay: false, menu: false });
  assert.deepEqual(input.padGate('play', true),
    { blocked: true, pause: null, map: false, gameplay: false, menu: false });
});

// ------------------------------------------------------------- save wiring
t('save: v2 migration preserves morality/souls/hp (comment bug)', () => {
  const mig = save.validateSave(JSON.stringify(
    { ver: 2, spawn: 900, mor: -40, souls: 500, hp: 123, bossDead: true }));
  assert.equal(mig.ver, 3);
  assert.equal(mig.progress.mor, -40, 'morality not zeroed by migration');
  assert.equal(mig.progress.souls, 500);
  assert.equal(mig.progress.hp, 123);
  assert.deepEqual(mig.progress.bossesDead, ['frost-guardian']);
  const clamped = save.validateSave(JSON.stringify({ ver: 2, mor: 999 }));
  assert.equal(clamped.progress.mor, 100);
  const angel = save.validateSave(JSON.stringify({ ver: 2, mor: 55 }));
  assert.equal(angel.progress.mor, 55);
});

t('save: registry validation roomsVisited/pickups/secrets/unsealedGates', () => {
  const p = save.validateProgress({
    roomsVisited: ['frostfall:pass-mouth', 'frostfall:bogus-room',
      'cathedral:bishop-throne', 'bogus:pass-mouth', 42],
    pickups: ['frostfall-souls-1', 'frostfall-souls-99', 'bogus-1'],
    secrets: ['frostfall:640', 'frostfall:9999', 'abyss:under-cache'],
    unsealedGates: ['cathedral-seal-gate', 'frostfall-gate',
      'crimson-rift', 'bogus-gate'] });
  assert.deepEqual(p.roomsVisited,
    ['frostfall:pass-mouth', 'cathedral:bishop-throne']);
  assert.deepEqual(p.pickups, ['frostfall-souls-1']);
  assert.deepEqual(p.secrets, ['frostfall:640', 'abyss:under-cache']);
  assert.deepEqual(p.unsealedGates, ['cathedral-seal-gate'],
    'boss/dash gate ids are not unsealable');
  // every canonical id survives a round-trip
  const all = save.validateProgress({
    roomsVisited: registry.roomVisitIds(), pickups: registry.PICKUP_IDS,
    secrets: registry.SECRET_IDS,
    unsealedGates: registry.SEALED_GATE_IDS });
  assert.equal(all.roomsVisited.length, registry.roomVisitIds().length);
  assert.equal(all.pickups.length, registry.PICKUP_IDS.length);
  assert.equal(all.secrets.length, registry.SECRET_IDS.length);
  assert.equal(all.unsealedGates.length, registry.SEALED_GATE_IDS.length);
});

t('save: echo souls capped, region/x still validated', () => {
  const p = save.validateProgress({ echo: { region: 'abyss', x: 1000,
    souls: 1e12 } });
  assert.equal(p.echo.souls, save.ECHO_SOULS_CAP);
  assert.equal(save.ECHO_SOULS_CAP, save.SOULS_CAP);
  const ok = save.validateProgress({ echo: { region: 'ashen', x: 500,
    souls: 777 } });
  assert.equal(ok.echo.souls, 777);
  assert.equal(save.validateProgress(
    { echo: { region: 'nope', x: 1, souls: 5 } }).echo, null);
});

// ------------------------------------------------------------ grant wiring
t('grantItem: stack limit, partial/full/unknown/invalid, overflow report', () => {
  const pr = { items: { firebomb: 9 }, souls: 0 };
  const partial = prog.grantItem(pr, 'firebomb', 3,
    { overflowSouls: true });
  assert.equal(partial.ok, false); assert.equal(partial.reason, 'partial');
  assert.equal(partial.granted, 1); assert.equal(partial.overflow, 2);
  assert.equal(partial.full, true);
  assert.equal(partial.soulsDelta, 50); // 2 x soulValue 25, caller applies
  assert.equal(pr.items.firebomb, 10);
  assert.equal(pr.souls, 0, 'soulsDelta not auto-applied (no double count)');
  const full = prog.grantItem(pr, 'firebomb', 1);
  assert.equal(full.ok, false); assert.equal(full.reason, 'stack-full');
  assert.equal(full.granted, 0); assert.equal(full.overflow, 1);
  assert.equal(pr.items.firebomb, 10);
  const unknown = prog.grantItem(pr, 'bogus_item', 2);
  assert.equal(unknown.reason, 'unknown-item'); assert.equal(unknown.overflow, 2);
  assert.ok(!pr.items.bogus_item);
  assert.equal(prog.grantItem(pr, 'firebomb', 0).reason, 'invalid-count');
  assert.equal(prog.grantItem(null, 'firebomb', 1).reason, 'no-progress');
  // canGrantItem is a pure pre-check (quest-claim gate)
  const chk = prog.canGrantItem(pr, 'firebomb', 1);
  assert.equal(chk.ok, false); assert.equal(chk.room, 0);
  assert.equal(pr.items.firebomb, 10, 'pre-check does not mutate');
  assert.equal(prog.canGrantItem({ items: {} }, 'ember_sigil', 1).ok, true);
  assert.equal(prog.canGrantItem({ items: { ember_sigil: 1 } },
    'ember_sigil', 1).ok, false, 'quest reward at full stack is refused');
});

t('grantItem: pickup/loot/secret paths respect stack (owned helpers)', () => {
  const pr = freshProgress();
  pr.items = { shrine_key: 1, stamina_tonic: 5, soul_shard: 98 };
  // pickup kinds (loop.js maps key->shrine_key, shard, consumable->tonic)
  assert.equal(prog.grantItem(pr, 'shrine_key', 1).reason, 'stack-full');
  assert.equal(prog.grantItem(pr, 'stamina_tonic', 1).reason, 'stack-full');
  const shard = prog.grantItem(pr, 'soul_shard', 3);
  assert.equal(shard.granted, 1); assert.equal(shard.overflow, 2);
  // enemy loot roll -> grant each drop, overflow reported per item
  pr.items = { throwing_knife: 20 };
  const drops = prog.rollKillDrops('husk', 'frostfall', () => 0);
  for (const d of drops.items) {
    const r = prog.grantItem(pr, d.item, d.count);
    assert.ok(r.granted + r.overflow === d.count, d.item);
    assert.ok((pr.items[d.item] || 0) <= prog.ITEMS[d.item].stack);
  }
  // secret/encounter/miniboss item reward via level grantRewardResult
  pr.items = { cleansing_salt: 5 }; P.souls = 100;
  const res = level.grantRewardResult('item:cleansing_salt');
  assert.equal(res.grant.ok, false);
  assert.equal(res.grant.overflow, 1);
  assert.equal(res.grant.soulsDelta, prog.ITEMS.cleansing_salt.soulValue);
  assert.equal(P.souls, 100 + res.grant.soulsDelta,
    'overflow converted to souls exactly once');
  assert.ok(res.label.includes('bag full'), res.label);
  assert.equal(pr.items.cleansing_salt, 5);
  const okRes = level.grantRewardResult('item:grave_ash', 40);
  assert.equal(okRes.grant.ok, true); assert.equal(pr.items.grave_ash, 1);
});

t('craft: full/partial stack refuses without consuming (both crafters)', () => {
  // progression craftItem
  const pr = { items: { grave_ash: 6, soul_shard: 99 }, souls: 500 };
  const r = prog.craftItem(pr, 'soul_shard');
  assert.equal(r.ok, false); assert.equal(r.reason, 'stack-full');
  assert.deepEqual(pr.items, { grave_ash: 6, soul_shard: 99 },
    'materials untouched');
  assert.equal(pr.souls, 500, 'souls untouched');
  const pr2 = { items: { ember_heart: 1, grave_ash: 2, firebomb: 10 },
    souls: 500 };
  assert.equal(prog.craftItem(pr2, 'firebomb').reason, 'stack-full');
  assert.equal(pr2.items.ember_heart, 1); assert.equal(pr2.souls, 500);
  const pr3 = { items: { grave_ash: 6, soul_shard: 98 }, souls: 0 };
  assert.equal(prog.craftItem(pr3, 'soul_shard').ok, true);
  assert.equal(pr3.items.soul_shard, 99); assert.equal(pr3.items.grave_ash, 0);
  // extras craft (outCount 2/5): partial room also refuses, nothing eaten
  const inv = { ember_heart: 1, grave_ash: 2, firebomb: 9 };
  assert.equal(extras.canCraft('craft_firebomb', inv, 100).reason,
    'stack-full');
  const out = extras.craft('craft_firebomb', inv, 100);
  assert.equal(out.ok, false); assert.equal(out.reason, 'stack-full');
  assert.equal(out.overflow, 1);
  assert.deepEqual(out.items, inv); assert.equal(out.souls, 100);
  assert.deepEqual(inv, { ember_heart: 1, grave_ash: 2, firebomb: 9 },
    'input untouched');
  const knives = extras.craft('craft_knives',
    { pale_iron: 1, throwing_knife: 18 }, 100);
  assert.equal(knives.ok, false); assert.equal(knives.overflow, 3);
  const good = extras.craft('craft_firebomb',
    { ember_heart: 1, grave_ash: 2, firebomb: 8 }, 100);
  assert.equal(good.ok, true); assert.equal(good.added, 2);
  assert.equal(good.overflow, 0); assert.equal(good.items.firebomb, 10);
});

console.log(`\n${pass} wiring tests passed${process.exitCode ? ' (with failures)' : ''}`);

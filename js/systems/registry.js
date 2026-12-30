// Content registry (audit3 #1/#13): the single source of truth for every
// id that content, rewards and saves may reference. validateContent()
// checks region data + narrative + progression against each other; tests
// run it over all 5 regions so a reward id can never silently mismatch
// again (the frost-heart bug). Save validation imports the id sets here.
import { WEAPONS, RELICS, ITEMS, SKILL_BY_ID, ENEMY_RESISTANCES,
  ENEMY_LOOT, ABILITIES, INFUSIONS, CRAFT_RECIPES } from './progression.js';
import { NPCS, QUESTS, DECISIONS, ENDINGS, FACTIONS, CODEX_BY_ID }
  from './narrative.js';

export const REGION_IDS = ['frostfall', 'cathedral', 'crimson', 'ashen', 'abyss'];
export const BOSS_IDS = ['frost-guardian', 'pale-bishop', 'ashen-warden',
  'abyss-sovereign'];
// Boss -> soul item actually granted (player.js wiring: use this map,
// not e.id + '_soul' which never existed).
export const BOSS_SOUL_ITEM = { 'frost-guardian': 'gate_guardian_soul',
  'pale-bishop': 'nameless_saint_soul', 'ashen-warden': 'ashen_warden_soul',
  'abyss-sovereign': 'abyss_sovereign_soul' };
export const BOSS_ABILITY = { 'frost-guardian': 'holy-seal',
  'pale-bishop': 'shadow-dash' };
export const ENEMY_TYPES = ['husk', 'cult', 'cultist', 'acolyte', 'wraith',
  'shade', 'thorn', 'ember', 'brute', 'shieldbearer', 'boss', 'dummy'];
// Region NPC placement id -> narrative NPC id (menu NPC_MAP, kept in sync).
export const REGION_NPC_MAP = { 'wounded-knight': 'wounded_knight',
  pilgrim: 'pilgrim', confessor: 'bishop_ghost', 'bell-ringer': 'pilgrim',
  herbalist: 'merchant', 'thorn-witch': 'forsaken_child', smith: 'blacksmith',
  deserter: 'wounded_knight', 'mirror-self': 'bishop_ghost',
  'nameless-pilgrim': 'pilgrim' };
// Shrine x per region (cross-checked against region data in tests).
export const SHRINE_X = { frostfall: [260, 2760, 4300],
  cathedral: [240, 2860, 4620], crimson: [230, 2660, 4140],
  ashen: [250, 2920, 4660], abyss: [240, 2780, 5240] };
export const shrineIds = () => REGION_IDS.flatMap(r =>
  SHRINE_X[r].map(x => `${r}:${x}`));
export const FACTION_SAVE_KEYS = { order_of_light: 'light',
  forsaken: 'forsaken', abyss_court: 'abyss',
  light: 'light', abyss: 'abyss' };

export const REGISTRY = {
  regions: new Set(REGION_IDS),
  weapons: new Set(Object.keys(WEAPONS)),
  relics: new Set(Object.keys(RELICS)),
  items: new Set(Object.keys(ITEMS)),
  skills: new Set(Object.keys(SKILL_BY_ID)),
  quests: new Set(QUESTS.map(q => q.id)),
  npcs: new Set(NPCS.map(n => n.id)),
  regionNpcs: new Set(Object.keys(REGION_NPC_MAP)),
  decisions: new Set(DECISIONS.map(d => d.id)),
  endings: new Set([...Object.keys(ENDINGS), 'white_devil']), // + secret 5th
  factions: new Set(FACTIONS.map(f => f.id)),
  codex: new Set(Object.keys(CODEX_BY_ID)),
  bosses: new Set(BOSS_IDS),
  enemies: new Set(ENEMY_TYPES),
  abilities: new Set(Object.keys(ABILITIES)),
  infusions: new Set(Object.keys(INFUSIONS)),
  recipes: new Set(Object.keys(CRAFT_RECIPES)),
  shrines: new Set(shrineIds()),
};
export const isKnown = (kind, id) => !!REGISTRY[kind]?.has(id);
export const filterKnown = (kind, arr) =>
  (Array.isArray(arr) ? arr : []).filter(id => isKnown(kind, id));

// Parse a secret/pickup reward string: 'relic:<id>' | 'item:<id>' |
// 'souls:<n>' | 'weapon:<id>'. Returns {kind, id|amount, valid}.
export function parseReward(reward) {
  const [kind, val] = String(reward || '').split(':');
  if (kind === 'souls') { const n = +val;
    return { kind, amount: n, valid: Number.isFinite(n) && n > 0 }; }
  const sets = { relic: 'relics', item: 'items', weapon: 'weapons' };
  return { kind, id: val, valid: !!sets[kind] && isKnown(sets[kind], val) };
}

// Static cross-checks that need no region data.
export function validateRegistry() {
  const errors = [];
  const chk = (cond, msg) => { if (!cond) errors.push(msg); };
  for (const q of QUESTS) {
    chk(isKnown('npcs', q.giver), `quest ${q.id}: unknown giver ${q.giver}`);
    chk(isKnown('regions', q.region), `quest ${q.id}: unknown region ${q.region}`);
    if (q.reward?.item) chk(isKnown('items', q.reward.item),
      `quest ${q.id}: unknown reward item ${q.reward.item}`);
    for (const st of q.stages || []) {
      const o = st.objective;
      chk(!!o, `quest ${q.id}/${st.id}: missing objective`);
      if (!o) continue;
      if (o.region) chk(isKnown('regions', o.region),
        `quest ${q.id}/${st.id}: unknown objective region ${o.region}`);
      if (o.item) chk(isKnown('items', o.item),
        `quest ${q.id}/${st.id}: unknown objective item ${o.item}`);
      if (o.enemy) chk(isKnown('enemies', o.enemy),
        `quest ${q.id}/${st.id}: unknown objective enemy ${o.enemy}`);
      if (o.npc) chk(isKnown('npcs', o.npc),
        `quest ${q.id}/${st.id}: unknown objective npc ${o.npc}`);
      if (o.boss) chk(isKnown('bosses', o.boss),
        `quest ${q.id}/${st.id}: unknown objective boss ${o.boss}`);
      if (o.decision) chk(isKnown('decisions', o.decision),
        `quest ${q.id}/${st.id}: unknown objective decision ${o.decision}`);
    }
  }
  for (const n of NPCS) {
    chk(isKnown('regions', n.region), `npc ${n.id}: unknown region ${n.region}`);
    chk(isKnown('factions', n.faction), `npc ${n.id}: unknown faction ${n.faction}`);
    for (const node of n.dialogue) for (const c of node.choices || []) {
      for (const part of String(c.effect || '').split(',')) {
        const [kind, a, b] = part.trim().split(':');
        if (kind === 'quest') chk(isKnown('quests', b),
          `npc ${n.id}: dialogue starts unknown quest ${b}`);
        if (kind === 'item') chk(isKnown('items', b),
          `npc ${n.id}: dialogue gives unknown item ${b}`);
        if (kind === 'map') chk(isKnown('regions', b),
          `npc ${n.id}: dialogue unlocks unknown region ${b}`);
        if (kind === 'shop') chk(isKnown('npcs', a),
          `npc ${n.id}: dialogue opens unknown shop ${a}`);
      }
    }
  }
  for (const d of DECISIONS) {
    chk(isKnown('regions', d.region), `decision ${d.id}: unknown region ${d.region}`);
    for (const c of d.choices) for (const f of Object.keys(c.faction || {}))
      chk(isKnown('factions', f), `decision ${d.id}: unknown faction ${f}`);
  }
  for (const t of ENEMY_TYPES) {
    chk(!!ENEMY_RESISTANCES[t], `enemy ${t}: no resistances`);
    if (t !== 'boss') chk(!!ENEMY_LOOT[t], `enemy ${t}: no loot table`);
    for (const drop of ENEMY_LOOT[t]?.drops || [])
      chk(isKnown('items', drop.item), `loot ${t}: unknown item ${drop.item}`);
  }
  for (const [boss, item] of Object.entries(BOSS_SOUL_ITEM)) {
    chk(isKnown('bosses', boss), `boss soul: unknown boss ${boss}`);
    chk(isKnown('items', item), `boss soul: unknown item ${item}`);
  }
  for (const [boss, ab] of Object.entries(BOSS_ABILITY))
    chk(isKnown('abilities', ab), `boss ${boss}: unknown ability ${ab}`);
  for (const r of Object.values(CRAFT_RECIPES)) {
    chk(isKnown('items', r.out), `recipe ${r.id}: unknown output ${r.out}`);
    for (const m of Object.keys(r.materials))
      chk(isKnown('items', m), `recipe ${r.id}: unknown material ${m}`);
  }
  for (const inf of Object.values(INFUSIONS))
    chk(isKnown('items', inf.material), `infusion ${inf.id}: unknown material`);
  return { ok: errors.length === 0, errors };
}

// Full content check incl. loaded region objects (tests pass all five).
export function validateContent(regions = []) {
  const { errors } = validateRegistry();
  for (const r of regions) {
    const chk = (cond, msg) => { if (!cond) errors.push(msg); };
    chk(isKnown('regions', r.id), `region: unknown id ${r.id}`);
    for (const e of r.enemies || [])
      chk(isKnown('enemies', e.type), `${r.id}: unknown enemy ${e.type}`);
    for (const n of r.npcs || [])
      chk(isKnown('regionNpcs', n.id), `${r.id}: unknown npc placement ${n.id}`);
    for (const s of r.secrets || []) {
      const rw = parseReward(s.reward);
      chk(rw.valid, `${r.id}: secret reward invalid: ${s.reward}`);
    }
    for (const p of r.pickups || [])
      chk(['souls', 'flask', 'key', 'shard', 'consumable'].includes(p.kind),
        `${r.id}: unknown pickup kind ${p.kind}`);
    if (r.gate?.boss) chk(isKnown('bosses', r.gate.boss),
      `${r.id}: unknown gate boss ${r.gate.boss}`);
    if (r.exit) chk(r.exit.to === 'ending' || isKnown('regions', r.exit.to),
      `${r.id}: unknown exit ${r.exit.to}`);
    const shrineX = (r.shrines || []).map(s => typeof s === 'number' ? s : s.x);
    chk(JSON.stringify(shrineX) === JSON.stringify(SHRINE_X[r.id]),
      `${r.id}: shrines ${shrineX} != registry ${SHRINE_X[r.id]}`);
    // rooms (audit3 #23): cover the width, connections resolve
    const rooms = r.rooms || [];
    chk(rooms.length >= 4, `${r.id}: needs >=4 rooms`);
    const roomIds = new Set(rooms.map(x => x.id));
    let cursor = 0;
    for (const room of [...rooms].sort((a, b) => a.x0 - b.x0)) {
      chk(room.x0 <= cursor + 1, `${r.id}: room gap before ${room.id}`);
      chk(room.x1 > room.x0, `${r.id}: room ${room.id} empty`);
      cursor = Math.max(cursor, room.x1);
      for (const c of room.connections || [])
        chk(roomIds.has(c), `${r.id}: room ${room.id} connects to unknown ${c}`);
    }
    chk(cursor >= r.width - 1, `${r.id}: rooms end ${cursor} < width ${r.width}`);
    for (const g of r.sealedGates || []) {
      chk(g.kind === 'seal', `${r.id}: sealedGate ${g.id} kind`);
      if (g.reward) chk(parseReward(g.reward).valid,
        `${r.id}: sealedGate reward invalid ${g.reward}`);
    }
  }
  return { ok: errors.length === 0, errors };
}

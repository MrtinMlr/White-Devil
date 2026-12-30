// White Devil v7 — extras: high-impact systems from AUDIT3 ideas 26-105 as
// PURE LOGIC + DATA. No DOM, no game state, no side effects: every function
// takes plain data and returns plain data, so it runs identically in the
// browser and under `node tests/extras.test.mjs`.
//
// Wiring (full recipe: docs/V7-WIRING.md):
//   import * as X from './systems/extras.js';
//   progress.extras = X.validateExtras(progress.extras);   // on load
//   on kill/hit/death/boss events -> feed X.record* / X.evaluateAchievements
//   menu panels render X.ACHIEVEMENTS / X.RECIPES / X.CHALLENGES / completion
//   loop projectiles -> X.stepProjectile (fixes audit3 P0 #2 owner teams)
//
// Conventions mirror progression.js: times are seconds, distances world px,
// effect maps use progression EFFECT_KEYS ("*Mul" = additive fraction,
// critChance/defense/statusResist = fraction, rest flat). IDs match the live
// registries (WEAPONS/RELICS/SKILL_BY_ID/ITEMS, REGION_ORDER, narrative IDs,
// boss ids from world/level.js BOSS_DEFS). Known ID mismatches in existing
// data are NOT papered over here: collectContentIssues() reports them and
// the *_ALIASES / fallback tables below are the integrator's explicit fix.
import {
  WEAPONS, RELICS, SKILL_BY_ID, ITEMS, ENEMY_LOOT, STATUS_DEFS,
  DAMAGE_TYPES, ENEMY_RESISTANCES, EFFECT_KEYS, REGION_MATERIAL_DROPS,
  weaponTier, grantIntoItems, canGrantIntoItems,
  CRAFT_RECIPES, craftRecipe, craftItem, MAX_WEAPON_LEVEL,
  weaponLevelMul, INFUSIONS as PROG_INFUSIONS,
  upgradeCost as progUpgradeCost,
} from './progression.js';
import { DIFFICULTIES as DIFFICULTY_PROFILES } from './difficulty.js';
export { weaponTier };
import { NPCS, QUESTS, DECISIONS, ENDINGS, CODEX, FACTIONS } from './narrative.js';
import { REGION_ORDER } from '../world/regions/index.js';

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const num = (v, d = 0) => (Number.isFinite(+v) ? +v : d);
const int = (v, d = 0) => Math.round(num(v, d));
const arr = v => (Array.isArray(v) ? v : []);
const obj = v => (v && typeof v === 'object' && !Array.isArray(v) ? v : {});
const uniq = a => [...new Set(a)];
const L = (fa, en) => ({ fa, en });

// ------------------------------------------------------------- registries
export const BOSS_IDS = ['frost-guardian', 'pale-bishop', 'ashen-warden', 'abyss-sovereign'];
export const BOSS_DEFS = { // mirror world/level.js (hp/poise/souls) + soul item
  'frost-guardian': { hp: 420, poise: 12, souls: 800, region: 'frostfall', soulItem: 'gate_guardian_soul', ability: 'holy-seal' },
  'pale-bishop': { hp: 520, poise: 10, souls: 1200, region: 'cathedral', soulItem: 'nameless_saint_soul', ability: 'shadow-dash' },
  'ashen-warden': { hp: 680, poise: 16, souls: 1800, region: 'ashen', soulItem: 'ashen_warden_soul', ability: null },
  'abyss-sovereign': { hp: 900, poise: 18, souls: 3000, region: 'abyss', soulItem: 'abyss_sovereign_soul', ability: null },
};
export const ENEMY_TYPES = ['husk', 'cultist', 'wraith', 'brute', 'acolyte', 'thorn', 'ember', 'shade', 'shieldbearer', 'boss'];
// v8.3 (audit9 #71): progression.js ENEMY_LOOT/ENEMY_RESISTANCES are the
// only tables. The old *_FALLBACKS duplicates (different numbers!) are
// deleted; lootFor/resistanceFor read the canonical rows directly.
const ENEMY_ALIAS = { cultist: 'cult' }; // regions say cultist, progression says cult
export const resistanceFor = type =>
  ENEMY_RESISTANCES[ENEMY_ALIAS[type] || type] || null;
export const lootFor = type =>
  ENEMY_LOOT[ENEMY_ALIAS[type] || type] || null;
export function damageAfterResistanceX(damage, damageType, enemyType) {
  const row = resistanceFor(enemyType);
  const mul = row && Number.isFinite(row[damageType]) ? row[damageType] : 1;
  return Math.max(0, num(damage) * mul);
}

// v8.3: secret rewards and quest reward items use canonical RELICS/ITEMS
// ids directly; the old RELIC_ALIASES / QUEST_REWARD_ITEMS shadow tables
// (which disagreed with the live data) are deleted.
export const REGION_ALIASES = { // narrative/codex region ids -> REGION_ORDER
  snow_pass: 'frostfall', white_shrine: 'cathedral', ashen_city: 'ashen', abyss_gate: 'abyss',
};
export const NPC_ALIASES = { // region npc ids -> narrative NPCS ids (menu.js NPC_MAP)
  'wounded-knight': 'wounded_knight', pilgrim: 'pilgrim', confessor: 'bishop_ghost',
  'bell-ringer': 'pilgrim', herbalist: 'merchant', 'thorn-witch': 'forsaken_child',
  smith: 'blacksmith', deserter: 'wounded_knight', 'mirror-self': 'bishop_ghost',
  'nameless-pilgrim': 'pilgrim',
};
export const ALL_ITEMS = () => ({ ...ITEMS });

// ------------------------------------------------------- effects plumbing
// Merge effect maps ({key:value}) into one map; unknown keys are dropped and
// reported so a typo in data fails tests instead of silently doing nothing.
export function mergeEffects(...maps) {
  const out = {}, unknown = [];
  for (const m of maps) for (const [k, v] of Object.entries(obj(m))) {
    if (!EFFECT_KEYS.includes(k)) { unknown.push(k); continue; }
    if (Number.isFinite(+v)) out[k] = (out[k] || 0) + +v;
  }
  return { effects: out, unknown: uniq(unknown) };
}
const fx = m => mergeEffects(m).effects;

// ------------------------------------------------------------ achievements
// 30 defs. check: {metric, gte} against statsSnapshot() metrics, or
// {flag:'decisionChoiceId'} / {ending:'ascension'} / {all:[...]} / {any:[...]}.
const A = (id, fa, en, dfa, den, check, hidden = false) =>
  ({ id, name: L(fa, en), desc: L(dfa, den), check, hidden });
export const ACHIEVEMENTS = [
  A('first_blood', 'نخستین خون', 'First Blood', 'نخستین دشمن را بکش.', 'Kill your first enemy.', { metric: 'kills', gte: 1 }),
  A('hundred_souls', 'صد روح', 'A Hundred Souls', '۱۰۰ روح جمع کن.', 'Hold 100 souls at once.', { metric: 'soulsHeld', gte: 100 }),
  A('soul_hoarder', 'گنجینهٔ روح', 'Soul Hoarder', '۵۰۰۰ روح هم‌زمان نگه دار.', 'Hold 5,000 souls at once.', { metric: 'soulsHeld', gte: 5000 }),
  A('gate_guardian_down', 'نگهبان افتاد', 'Guardian Down', 'نگهبان دروازه را شکست بده.', 'Defeat the Gate Guardian.', { metric: 'bossesDead', gte: 1 }),
  A('bishop_down', 'اسقف خاموش شد', 'The Bishop Silenced', 'اسقف سپید را شکست بده.', 'Defeat the Pale Bishop.', { boss: 'pale-bishop' }),
  A('warden_down', 'نگهبان خاکستر', 'Ashen Warden', 'نگهبان خاکستر را شکست بده.', 'Defeat the Ashen Warden.', { boss: 'ashen-warden' }),
  A('sovereign_down', 'تخت خالی شد', 'The Throne Empties', 'فرمانروای مغاک را شکست بده.', 'Defeat the Abyss Sovereign.', { boss: 'abyss-sovereign' }),
  A('all_bosses', 'چهار تاج', 'Four Crowns', 'هر چهار باس را شکست بده.', 'Defeat all four bosses.', { metric: 'bossesDead', gte: 4 }),
  A('no_hit_boss', 'بدون خراش', 'Untouched', 'یک باس را بدون آسیب خوردن بکش.', 'Kill a boss without taking damage.', { metric: 'noHitBossKills', gte: 1 }),
  A('parry_master', 'استاد دفع', 'Parry Master', '۲۵ دفع موفق انجام بده.', 'Land 25 successful parries.', { metric: 'parries', gte: 25 }),
  A('riposte_10', 'پاسخ تیز', 'Sharp Answer', '۱۰ ریپاست بزن.', 'Land 10 ripostes.', { metric: 'ripostes', gte: 10 }),
  A('rank_s', 'رتبهٔ S', 'Rank S', 'در نبرد به رتبهٔ S برس.', 'Reach combat rank S.', { metric: 'bestRankScore', gte: 700 }),
  A('rank_sss', 'شیطان سپید', 'White Devil', 'به رتبهٔ SSS برس.', 'Reach combat rank SSS.', { metric: 'bestRankScore', gte: 1400 }, true),
  A('mastery_5', 'دستِ آشنا', 'Familiar Hand', 'تسلط یک سلاح را به سطح ۵ برسان.', 'Raise a weapon mastery to level 5.', { metric: 'maxMasteryLevel', gte: 5 }),
  A('mastery_10', 'استاد سلاح', 'Weapon Master', 'تسلط یک سلاح را به سطح ۱۰ برسان.', 'Raise a weapon mastery to level 10.', { metric: 'maxMasteryLevel', gte: 10 }),
  A('all_weapons', 'سه تیغه', 'Three Blades', 'هر سه سلاح را به دست بیاور.', 'Own all three weapons.', { metric: 'weaponsOwned', gte: 3 }),
  A('relic_collector', 'گردآورندهٔ یادگار', 'Relic Collector', '۸ یادگار جمع کن.', 'Own 8 relics.', { metric: 'relicsOwned', gte: 8 }),
  A('full_set', 'مجموعهٔ کامل', 'Full Set', 'یک مجموعهٔ یادگار سه‌تکه را کامل بپوش.', 'Wear a complete 3-piece relic set.', { metric: 'bestSetPieces', gte: 3 }),
  A('risk_taker', 'قمارباز', 'Gambler', 'یک یادگار خطرناک بپوش و باسی را بکش.', 'Kill a boss wearing a risk relic.', { metric: 'riskBossKills', gte: 1 }, true),
  A('crafter', 'سازنده', 'Maker', '۱۰ آیتم بساز.', 'Craft 10 items.', { metric: 'crafted', gte: 10 }),
  A('socketed', 'سنگ‌نشان', 'Gemsetter', 'نخستین گوهر را در سلاح بنشان.', 'Socket your first gem.', { metric: 'socketsFilled', gte: 1 }),
  A('upgraded_5', 'تیغهٔ کامل', 'Perfected Blade', 'سلاحی را تا +۵ ارتقا بده.', 'Upgrade a weapon to +5.', { metric: 'maxUpgrade', gte: 5 }),
  A('explorer', 'جهان‌گرد برف', 'Snow Walker', 'هر پنج منطقه را کشف کن.', 'Discover all five regions.', { metric: 'regionsDiscovered', gte: 5 }),
  A('secret_finder', 'رازگشا', 'Secret Keeper', '۵ راز پنهان پیدا کن.', 'Find 5 hidden secrets.', { metric: 'secretsFound', gte: 5 }),
  A('quest_helper', 'یاور مردم', 'Helper of the Forsaken', '۳ مأموریت را تمام کن.', 'Complete 3 quests.', { metric: 'questsDone', gte: 3 }),
  A('all_quests', 'همهٔ قصه‌ها', 'Every Story', 'هر هشت مأموریت اصلی را تمام کن.', 'Complete all eight main quests.', { metric: 'questsDone', gte: 8 }),
  A('mercy', 'رحم', 'Mercy', 'زخمی روی برف را ببخش.', 'Spare the wounded man.', { flag: 'spare_wounded' }),
  A('angel_form', 'هاله', 'Halo', 'به فرم فرشته برس.', 'Reach angel form.', { metric: 'morality', gte: 26 }),
  A('devil_form', 'شاخ', 'Horns', 'به فرم شیطان برس.', 'Reach devil form.', { metric: 'morality', lte: -26 }),
  A('deathless_region', 'عبور پاک', 'Clean Crossing', 'یک منطقه را بدون مرگ تمام کن.', 'Clear a region without dying.', { metric: 'deathlessRegions', gte: 1 }),
  A('echo_recovered', 'روح برگشته', 'Soul Reclaimed', 'پژواک روحت را پس بگیر.', 'Recover your soul echo.', { metric: 'echoesRecovered', gte: 1 }),
  A('ng_plus', 'دور دوم', 'Second Crossing', 'بازی جدید+ را آغاز کن.', 'Begin New Game+.', { metric: 'ngPlus', gte: 1 }),
  A('arena_champion', 'قهرمان میدان', 'Arena Champion', 'موج دهم میدان را تمام کن.', 'Clear arena wave 10.', { metric: 'arenaBestWave', gte: 10 }),
  A('completionist', 'کمال‌گرا', 'Completionist', 'به ۹۰٪ تکمیل برس.', 'Reach 90% completion.', { metric: 'completionPct', gte: 90 }, true),
  A('secret_ending', 'پایان پنجم', 'The Fifth Ending', 'پایان پنهان را ببین.', 'Witness the secret ending.', { ending: 'white_devil' }, true),
];
export const ACHIEVEMENT_BY_ID = Object.fromEntries(ACHIEVEMENTS.map(a => [a.id, a]));
// v8.3 (audit9 #77): achievements pay. Souls per unlock (hidden/boss
// worth more), a relic at 20 unlocks, a title at the full set. live.js
// grants these exactly once, at unlock time.
export function achievementReward(id, totalUnlocked = 0) {
  const a = ACHIEVEMENT_BY_ID[id];
  if (!a) return { souls: 0 };
  const souls = a.hidden ? 1000
    : a.check.boss || /boss|sovereign|warden|bishop|guardian/.test(id) ? 500
    : 200;
  const out = { souls };
  if (totalUnlocked === 20) out.relic = 'soul_lantern';
  if (totalUnlocked >= ACHIEVEMENTS.length) out.title = 'white_devil';
  return out;
}

// One snapshot shape feeds achievements, completion and the journal panel.
// progress = save.js progress; extras = validateExtras() output; run = live
// counters the loop keeps (kills, parries, ...), all optional.
export function statsSnapshot(progress = {}, extras = {}, run = {}) {
  const p = obj(progress), x = obj(extras), r = obj(run);
  const mastery = obj(x.mastery);
  const decisions = arr(p.decisions).map(d => (typeof d === 'string' ? d : d && d.choice)).filter(Boolean);
  return {
    kills: int(r.kills), parries: int(r.parries), ripostes: int(r.ripostes),
    noHitBossKills: int(r.noHitBossKills), riskBossKills: int(r.riskBossKills),
    deathlessRegions: int(r.deathlessRegions), echoesRecovered: int(r.echoesRecovered),
    soulsHeld: int(p.souls), morality: clamp(num(p.mor), -100, 100),
    deaths: int(p.deaths), playTime: num(p.time), ngPlus: int(p.ngPlus),
    bossesDead: uniq(arr(p.bossesDead).filter(id => BOSS_IDS.includes(id))).length,
    bossesDeadIds: arr(p.bossesDead),
    weaponsOwned: uniq(arr(p.weaponsOwned).filter(id => WEAPONS[id])).length,
    relicsOwned: uniq([...arr(p.relicsOwned), ...arr(p.relics)]
      .filter(id => RELICS[id] || RISK_RELICS[id])).length,
    skillsOwned: uniq(arr(p.skills).filter(id => SKILL_BY_ID[id])).length,
    regionsDiscovered: uniq(arr(p.discovered).filter(id => REGION_ORDER.includes(id))).length,
    secretsFound: uniq(arr(p.secrets)).length,
    shrinesLit: uniq(arr(p.shrinesLit)).length,
    questsDone: Object.values(obj(p.quests)).filter(v => int(v) >= 4).length,
    endingsSeen: uniq(arr(p.endings)).length, endings: arr(p.endings),
    decisions, crafted: int(x.crafted), arenaBestWave: int(x.arenaBestWave),
    bestRankScore: num(x.bestRankScore),
    maxMasteryLevel: Math.max(0, ...Object.values(mastery).map(m => masteryLevel(num(obj(m).xp)))),
    maxUpgrade: Math.max(0,
      ...Object.values(obj(p.weaponUpgrades)).map(v => int(obj(v).level ?? v)),
      ...Object.values(obj(x.weaponUpgrades)).map(v => int(v))),
    socketsFilled: Object.values(obj(x.sockets)).reduce((s, g) => s + arr(g).filter(Boolean).length, 0),
    bestSetPieces: bestSetPieces(arr(p.relics)),
    completionPct: num(r.completionPct),
  };
}
function checkPasses(check, s) {
  if (!check) return false;
  if (check.all) return check.all.every(c => checkPasses(c, s));
  if (check.any) return check.any.some(c => checkPasses(c, s));
  if (check.flag) return s.decisions.includes(check.flag);
  if (check.boss) return s.bossesDeadIds.includes(check.boss);
  if (check.ending) return s.endings.includes(check.ending);
  const v = num(s[check.metric], NaN);
  if (!Number.isFinite(v)) return false;
  if (check.gte !== undefined && v < check.gte) return false;
  if (check.lte !== undefined && v > check.lte) return false;
  return true;
}
// Returns ids newly unlocked (not already in unlockedIds). Pure: caller
// appends them to progress.extras.achievements and toasts.
export function evaluateAchievements(snapshot, unlockedIds = []) {
  const have = new Set(arr(unlockedIds));
  return ACHIEVEMENTS.filter(a => !have.has(a.id) && checkPasses(a.check, snapshot)).map(a => a.id);
}
export function achievementProgress(snapshot, unlockedIds = []) {
  const have = new Set(arr(unlockedIds));
  return ACHIEVEMENTS.map(a => {
    const c = a.check, target = c.gte ?? (c.lte !== undefined ? Math.abs(c.lte) : 1);
    const value = c.metric ? Math.abs(num(snapshot[c.metric])) : (checkPasses(c, snapshot) ? 1 : 0);
    return { id: a.id, unlocked: have.has(a.id) || checkPasses(c, snapshot),
      value: Math.min(value, target), target, pct: target ? clamp(value / target, 0, 1) : 1 };
  });
}

// ------------------------------------------- weapon mastery + focus meter
// Mastery XP per weapon, levels 0..10. Focus is a 0..100 combat meter spent
// on the weapon skill; it decays out of combat so hoarding is pointless.
export const MASTERY_XP = [0, 40, 110, 220, 380, 600, 900, 1300, 1800, 2400, 3200];
export const MASTERY_MAX = MASTERY_XP.length - 1;
export const masteryLevel = xp => {
  let lv = 0; while (lv < MASTERY_MAX && num(xp) >= MASTERY_XP[lv + 1]) lv++;
  return lv;
};
export function masteryInfo(xp) {
  const level = masteryLevel(xp), cur = MASTERY_XP[level];
  const next = level < MASTERY_MAX ? MASTERY_XP[level + 1] : null;
  return { level, xp: num(xp), intoLevel: num(xp) - cur,
    nextAt: next, pct: next ? clamp((num(xp) - cur) / (next - cur), 0, 1) : 1 };
}
// XP for one combat event. Boss hits are worth more; whiffs nothing.
export function masteryXpGain(event, targetType = 'husk') {
  const base = { hit: 1, kill: 6, parry: 4, riposte: 8, finisher: 12, stagger: 5 }[event] || 0;
  return base * (targetType === 'boss' ? 3 : targetType === 'brute' ? 2 : 1);
}
export function gainMastery(mastery = {}, weaponId, xp) {
  if (!WEAPONS[weaponId]) return { mastery: { ...obj(mastery) }, leveledUp: false, level: 0 };
  const before = num(obj(obj(mastery)[weaponId]).xp);
  const after = Math.max(0, before + num(xp));
  return { mastery: { ...obj(mastery), [weaponId]: { xp: after } },
    leveledUp: masteryLevel(after) > masteryLevel(before), level: masteryLevel(after) };
}
// Per-level bonuses, EFFECT_KEYS-shaped so computeStats can sum them.
export function masteryEffects(weaponId, level) {
  const lv = clamp(int(level), 0, MASTERY_MAX);
  const per = { longsword: { damageMul: 0.008, parryWindow: 0.004 },
    greatsword: { damageMul: 0.012, poise: 1 }, daggers: { critChance: 0.004, moveSpeedMul: 0.004 } }[weaponId] || {};
  return fx(Object.fromEntries(Object.entries(per).map(([k, v]) => [k, +(v * lv).toFixed(4)])));
}
export const FOCUS_MAX = 100;
export const FOCUS_GAIN = { hit: 4, kill: 10, parry: 14, riposte: 18, hurt: 6, block: 3, finisher: 20 };
export const gainFocus = (focus, event) => clamp(num(focus) + (FOCUS_GAIN[event] || 0), 0, FOCUS_MAX);
export const decayFocus = (focus, dt, inCombat) =>
  inCombat ? clamp(num(focus), 0, FOCUS_MAX + 100) : clamp(num(focus) - 9 * Math.max(0, num(dt)), 0, FOCUS_MAX + 100);
// Weapon skills (idea: weapon skill per class), unlocked at mastery 3,
// stronger at 7. damageMul multiplies the weapon heavy attack.
export const WEAPON_SKILLS = {
  longsword: { id: 'dawn_arc', weapon: 'longsword', name: L('کمان سپیده', 'Dawn Arc'),
    focusCost: 40, cooldown: 6, damageMul: 1.9, damageType: 'holy', range: 120,
    statusBuildup: null, unlockMastery: 3, empoweredMastery: 7, empoweredMul: 2.5 },
  greatsword: { id: 'grave_cleave', weapon: 'greatsword', name: L('شکاف گور', 'Grave Cleave'),
    focusCost: 55, cooldown: 9, damageMul: 2.4, damageType: 'abyssal', range: 110,
    statusBuildup: { corruption: 35 }, unlockMastery: 3, empoweredMastery: 7, empoweredMul: 3.1 },
  daggers: { id: 'thorn_dance', weapon: 'daggers', name: L('رقص خار', 'Thorn Dance'),
    focusCost: 35, cooldown: 5, damageMul: 1.6, damageType: 'physical', range: 92, hits: 4,
    statusBuildup: { bleed: 30 }, unlockMastery: 3, empoweredMastery: 7, empoweredMul: 2.1 },
};
export function weaponSkillUse(weaponId, { focus = 0, masteryXp = 0, cooldownLeft = 0 } = {}) {
  const sk = WEAPON_SKILLS[weaponId];
  if (!sk) return { ok: false, reason: 'unknown-weapon' };
  const lv = masteryLevel(masteryXp);
  if (lv < sk.unlockMastery) return { ok: false, reason: 'mastery', need: sk.unlockMastery, have: lv };
  if (num(cooldownLeft) > 0) return { ok: false, reason: 'cooldown', cooldownLeft: num(cooldownLeft) };
  if (num(focus) < sk.focusCost) return { ok: false, reason: 'focus', need: sk.focusCost, have: num(focus) };
  const empowered = lv >= sk.empoweredMastery;
  return { ok: true, skill: sk, focusLeft: num(focus) - sk.focusCost, cooldown: sk.cooldown,
    damageMul: empowered ? sk.empoweredMul : sk.damageMul, empowered };
}

// ------------------------------------------------------------ combat rank
// Style score: varied, aggressive, clean play climbs D->SSS; taking a hit
// or going quiet bleeds score. Rank multiplies soul gain slightly so style
// is rewarded without breaking the economy (max +25%).
export const RANK_TIERS = [
  { rank: 'D', at: 0, soulsMul: 1.0 }, { rank: 'C', at: 120, soulsMul: 1.03 },
  { rank: 'B', at: 300, soulsMul: 1.06 }, { rank: 'A', at: 500, soulsMul: 1.10 },
  { rank: 'S', at: 700, soulsMul: 1.15 }, { rank: 'SS', at: 1000, soulsMul: 1.20 },
  { rank: 'SSS', at: 1400, soulsMul: 1.25 },
];
export const rankFor = score => {
  let cur = RANK_TIERS[0];
  for (const t of RANK_TIERS) if (num(score) >= t.at) cur = t;
  const next = RANK_TIERS[RANK_TIERS.indexOf(cur) + 1] || null;
  return { ...cur, score: num(score), nextAt: next ? next.at : null,
    pct: next ? clamp((num(score) - cur.at) / (next.at - cur.at), 0, 1) : 1 };
};
export const RANK_EVENTS = { hit: 14, heavyHit: 22, kill: 60, parry: 70, riposte: 110,
  finisher: 150, weaponSkill: 80, stagger: 90, block: 8, rollThrough: 35, hurt: -180, flask: -40 };
// Variety bonus: repeating the same move within the window earns less.
export function rankEventScore(state = {}, event, moveId = event) {
  const base = RANK_EVENTS[event] ?? 0;
  if (base <= 0) return { score: Math.max(0, num(state.score) + base), gained: base, recent: [] };
  const recent = arr(state.recent).slice(-5);
  const repeats = recent.filter(m => m === moveId).length;
  const gained = Math.round(base * Math.max(0.25, 1 - repeats * 0.25));
  return { score: num(state.score) + gained, gained, recent: [...recent, moveId].slice(-6) };
}
export const decayRank = (score, dt, inCombat) =>
  Math.max(0, num(score) - (inCombat ? 6 : 55) * Math.max(0, num(dt)));

// --------------------------------- combat helpers: riposte/deflect/break
// Timing grade for a parry/deflect pressed `dt` seconds before impact.
export function deflectGrade(dtBeforeImpact, parryWindow = 0.18) {
  const dt = num(dtBeforeImpact, 99);
  if (dt < 0 || dt > parryWindow) return { grade: 'miss', riposteWindow: 0, focus: 0 };
  if (dt <= parryWindow * 0.35) return { grade: 'perfect', riposteWindow: 1.6, focus: FOCUS_GAIN.parry + 8 };
  if (dt <= parryWindow * 0.7) return { grade: 'good', riposteWindow: 1.1, focus: FOCUS_GAIN.parry };
  return { grade: 'late', riposteWindow: 0.6, focus: 6 };
}
export const riposteDamage = (baseDamage, counterMul = 1.8, grade = 'good') =>
  Math.round(num(baseDamage) * num(counterMul, 1.8) * (grade === 'perfect' ? 1.25 : 1));
// Armor break: stacks shred defense; heavy/plunge apply more. Limb damage is
// modelled as break on a named part with its own threshold + cripple effect.
export const BREAK_MAX_STACKS = 5;
export const applyArmorBreak = (stacks, kind = 'light') =>
  clamp(int(stacks) + ({ light: 1, heavy: 2, plunge: 2, weaponSkill: 3 }[kind] || 1), 0, BREAK_MAX_STACKS);
export const armorBreakMul = stacks => 1 + clamp(int(stacks), 0, BREAK_MAX_STACKS) * 0.07; // +7%/stack taken
export const LIMB_DEFS = {
  leg: { threshold: 60, effect: { moveSpeedMul: -0.35 }, name: L('پا', 'Leg') },
  arm: { threshold: 60, effect: { damageMul: -0.25 }, name: L('دست', 'Arm') },
  wing: { threshold: 45, effect: { moveSpeedMul: -0.2 }, name: L('بال', 'Wing') },
  core: { threshold: 90, effect: { defense: -0.15 }, name: L('هسته', 'Core') },
};
export function limbHit(limbState = {}, limb, damage) {
  const def = LIMB_DEFS[limb];
  if (!def) return { state: { ...obj(limbState) }, crippled: false };
  const cur = obj(obj(limbState)[limb]);
  const dealt = num(cur.dealt) + Math.max(0, num(damage));
  const crippled = dealt >= def.threshold;
  return { state: { ...obj(limbState), [limb]: { dealt, crippled } },
    crippled, justCrippled: crippled && !cur.crippled, effect: crippled ? def.effect : {} };
}
// Finisher: only inside a stagger window; executes under the hp threshold,
// otherwise deals finisher damage and ends the stagger.
export function finisherCheck({ staggered = false, hp = 1, maxhp = 1 } = {}) {
  if (!staggered) return { ok: false, reason: 'not-staggered' };
  const frac = num(maxhp) > 0 ? num(hp) / num(maxhp) : 1;
  return { ok: true, execute: frac <= 0.18, damageMul: 3.2 };
}
// Stance: holy/abyssal/human stance modifiers layered on morality form.
export const STANCES = {
  human: { name: L('انسانی', 'Human'), effects: {}, focusGainMul: 1 },
  holy: { name: L('مقدس', 'Holy'), effects: { holyDamageMul: 0.08, defense: 0.05 }, focusGainMul: 0.9 },
  abyssal: { name: L('مغاکی', 'Abyssal'), effects: { abyssalDamageMul: 0.1, critChance: 0.03, defense: -0.05 }, focusGainMul: 1.15 },
};
export const stanceFor = morality => (num(morality) > 25 ? 'holy' : num(morality) < -25 ? 'abyssal' : 'human');

// ------------------------------------------- crafting, upgrades, infusion
// v8.3 (audit9 #47): ONE forge economy. progression.CRAFT_RECIPES /
// upgradeCost / INFUSIONS are canonical; everything below is a thin
// pure-data adapter (items map + souls in, new map + souls out) over
// those tables so menu shrine/field crafting and the smith can never
// disagree on price again. The old duplicate tables are deleted.
export const RECIPES = Object.values(CRAFT_RECIPES).map(r => ({
  id: r.id, out: r.out, outCount: r.outCount, cost: { ...r.materials },
  souls: r.souls, station: r.station }));
export const RECIPE_BY_ID = Object.fromEntries(RECIPES.map(r => [r.id, r]));
export function canCraft(recipeId, items = {}, souls = 0) {
  const r = craftRecipe(recipeId);
  if (!r) return { ok: false, reason: 'unknown-recipe', missing: {} };
  const missing = {};
  for (const [id, n] of Object.entries(r.materials))
    if (int(obj(items)[id]) < n) missing[id] = n - int(obj(items)[id]);
  if (num(souls) < r.souls) missing.souls = r.souls - num(souls);
  const recipe = RECIPE_BY_ID[r.id];
  if (Object.keys(missing).length)
    return { ok: false, reason: 'missing', missing, recipe };
  const room = canGrantIntoItems(
    { [r.out]: int(obj(items)[r.out]) - (r.materials[r.out] || 0) },
    r.out, r.outCount);
  if (!room.ok) return { ok: false, reason: 'stack-full', missing,
    overflow: room.overflow, recipe };
  return { ok: true, reason: null, missing, recipe };
}
// Pure: returns NEW inventory/souls; input untouched. Delegates the
// actual grant to progression.craftItem on a copy.
export function craft(recipeId, items = {}, souls = 0) {
  const chk = canCraft(recipeId, items, souls);
  if (!chk.ok) return { ok: false, reason: chk.reason, missing: chk.missing,
    overflow: chk.overflow || 0, items: { ...obj(items) }, souls: num(souls) };
  const fake = { items: { ...obj(items) }, souls: num(souls) };
  const r = craftItem(fake, chk.recipe.id);
  if (!r.ok) return { ok: false, reason: r.reason, missing: {},
    overflow: r.overflow || 0, items: { ...obj(items) }, souls: num(souls) };
  for (const k of Object.keys(fake.items))
    if (fake.items[k] <= 0) delete fake.items[k];
  return { ok: true, items: fake.items, souls: fake.souls,
    added: r.count, overflow: r.overflow || 0, out: r.item };
}
// Weapon upgrade +0..+10 (progression.MAX_WEAPON_LEVEL), +8%/level.
export const UPGRADE_MAX = MAX_WEAPON_LEVEL;
export const upgradeCost = level => {
  const c = progUpgradeCost(level);
  return c ? { pale_iron: c.materialCount, souls: c.souls } : null;
};
export const upgradeDamageMul = level => weaponLevelMul(level);
export const socketsForUpgrade = level => (int(level) >= 4 ? 2 : int(level) >= 2 ? 1 : 0);
export function upgradeWeapon(weaponId, level, items = {}, souls = 0, discount = 0) {
  if (weaponId === 'none') return { ok: false, reason: 'unarmed' };
  if (!WEAPONS[weaponId]) return { ok: false, reason: 'unknown-weapon' };
  const cost = upgradeCost(level);
  if (!cost) return { ok: false, reason: 'max-level' };
  const soulCost = Math.round(cost.souls * (1 - clamp(num(discount), 0, 0.5)));
  if (int(obj(items).pale_iron) < cost.pale_iron || num(souls) < soulCost)
    return { ok: false, reason: 'missing', missing: {
      pale_iron: Math.max(0, cost.pale_iron - int(obj(items).pale_iron)),
      souls: Math.max(0, soulCost - num(souls)) } };
  const next = { ...obj(items) };
  next.pale_iron -= cost.pale_iron; if (next.pale_iron <= 0) delete next.pale_iron;
  return { ok: true, level: int(level) + 1, items: next, souls: num(souls) - soulCost,
    damageMul: upgradeDamageMul(int(level) + 1), sockets: socketsForUpgrade(int(level) + 1) };
}
export const INFUSIONS = PROG_INFUSIONS;
export function infuseWeapon(weaponId, infusionId, items = {}, souls = 0) {
  const inf = INFUSIONS[infusionId];
  if (weaponId === 'none' || !WEAPONS[weaponId] || !inf)
    return { ok: false, reason: 'invalid' };
  if (int(obj(items)[inf.material]) < inf.materialCount)
    return { ok: false, reason: 'missing',
      missing: { [inf.material]: inf.materialCount - int(obj(items)[inf.material]) } };
  if (num(souls) < inf.souls)
    return { ok: false, reason: 'missing', missing: { souls: inf.souls - num(souls) } };
  const next = { ...obj(items) };
  next[inf.material] -= inf.materialCount;
  if (next[inf.material] <= 0) delete next[inf.material];
  return { ok: true, weapon: weaponId, infusion: infusionId, items: next,
    souls: num(souls) - inf.souls };
}
// Respec: refund attribute points for a soul fee that grows with level.
export const respecCost = totalAttrPoints => 250 + 50 * Math.max(0, int(totalAttrPoints));
export function respec(attrs = {}, souls = 0) {
  const pts = Object.values(obj(attrs)).reduce((s, v) => s + Math.max(0, int(v)), 0);
  const cost = respecCost(pts);
  if (!pts) return { ok: false, reason: 'nothing-to-respec', cost };
  if (num(souls) < cost) return { ok: false, reason: 'missing', missing: { souls: cost - num(souls) }, cost };
  return { ok: true, attrs: Object.fromEntries(Object.keys(obj(attrs)).map(k => [k, 0])),
    refundedPoints: pts, souls: num(souls) - cost, cost };
}

// ------------------------------------------------------------------ sockets
// Gems are socketable forms of existing rare materials + two crafted gems.
// Unsocketing at a shrine is free; in the field it destroys the gem.
export const GEMS = {
  frost_gem: { id: 'frost_gem', fromItem: 'frost_crystal', name: L('گوهر یخ', 'Frost Gem'), effects: { frostDamageMul: 0.07, frostBuildup: 6 } },
  ember_gem: { id: 'ember_gem', fromItem: 'ember_heart', name: L('گوهر اخگر', 'Ember Gem'), effects: { fireDamageMul: 0.07, burnBuildup: 6 } },
  soul_gem: { id: 'soul_gem', fromItem: 'soul_shard', name: L('گوهر روح', 'Soul Gem'), effects: { soulsGainMul: 0.08 } },
  iron_gem: { id: 'iron_gem', fromItem: 'pale_iron', name: L('گوهر آهن', 'Iron Gem'), effects: { physicalDamageMul: 0.05, poise: 4 } },
  grave_gem: { id: 'grave_gem', fromItem: 'grave_ash', name: L('گوهر گور', 'Grave Gem'), effects: { curseDamageMul: 0.07, curseBuildup: 6 } },
};
export function socketGem(sockets = {}, weaponId, gemId, upgradeLevel = 0) {
  if (weaponId === 'none' || !WEAPONS[weaponId] || !GEMS[gemId]) return { ok: false, reason: 'invalid' };
  const cap = socketsForUpgrade(upgradeLevel);
  const cur = arr(obj(sockets)[weaponId]).filter(Boolean);
  if (!cap) return { ok: false, reason: 'no-sockets', needUpgrade: 2 };
  if (cur.length >= cap) return { ok: false, reason: 'sockets-full', cap };
  return { ok: true, sockets: { ...obj(sockets), [weaponId]: [...cur, gemId] } };
}
export function unsocketGem(sockets = {}, weaponId, index, atShrine = false) {
  const cur = arr(obj(sockets)[weaponId]).filter(Boolean);
  if (!cur[int(index)]) return { ok: false, reason: 'empty' };
  const gem = cur[int(index)];
  const next = cur.filter((_, i) => i !== int(index));
  return { ok: true, sockets: { ...obj(sockets), [weaponId]: next },
    returnedItem: atShrine ? GEMS[gem].fromItem : null, destroyed: !atShrine };
}
export const socketEffects = (sockets = {}, weaponId) =>
  mergeEffects(...arr(obj(sockets)[weaponId]).filter(g => GEMS[g])
    .map(g => GEMS[g].effects)).effects;

// ---------------------------------------------- relic sets + risk relics
export const RELIC_SETS = [
  { id: 'halo_set', name: L('مجموعهٔ هاله', 'Halo Set'), pieces: ['halo_shard', 'saints_heart', 'grave_bell'],
    bonuses: { 2: { holyDamageMul: 0.06, statusResist: 0.1 }, 3: { holyDamageMul: 0.1, flaskHeal: 12, defense: 0.05 } } },
  { id: 'abyss_set', name: L('مجموعهٔ مغاک', 'Abyss Set'), pieces: ['horn_fragment', 'executioners_mark', 'blood_chalice'],
    bonuses: { 2: { abyssalDamageMul: 0.06, counterMul: 0.1 }, 3: { abyssalDamageMul: 0.1, critChance: 0.04, corruptionBuildup: 10 } } },
  { id: 'pilgrim_set', name: L('مجموعهٔ زائر', 'Pilgrim Set'), pieces: ['pilgrim_boots', 'soul_lantern', 'quickstep_charm'],
    bonuses: { 2: { moveSpeedMul: 0.04, soulsGainMul: 0.08 }, 3: { moveSpeedMul: 0.06, rollCostMul: -0.1, staminaRegen: 6 } } },
  { id: 'elements_set', name: L('مجموعهٔ عناصر', 'Elements Set'), pieces: ['frost_seal', 'ember_seal', 'iron_vow'],
    bonuses: { 2: { frostBuildup: 5, burnBuildup: 5 }, 3: { fireDamageMul: 0.06, frostDamageMul: 0.06, poise: 10 } } },
];
// Risk relics: strong upside, real downside. Same shape as RELICS so the
// integrator can merge them into the registry; slotCost counts like relics.
export const RISK_RELICS = {
  glass_halo: { id: 'glass_halo', slotCost: 2, rarity: 'epic', affinity: 'holy', risk: true,
    effect: { key: 'holyDamageMul', value: 0.3 }, penalty: { key: 'defense', value: -0.18 },
    name: L('هالهٔ شیشه‌ای', 'Glass Halo'), desc: L('آسیب مقدس +۳۰٪؛ دفاع −۱۸٪.', 'Holy damage +30%; defense -18%.') },
  hungry_horn: { id: 'hungry_horn', slotCost: 2, rarity: 'epic', affinity: 'abyssal', risk: true,
    effect: { key: 'abyssalDamageMul', value: 0.3 }, penalty: { key: 'maxHp', value: -30 },
    name: L('شاخ گرسنه', 'Hungry Horn'), desc: L('آسیب مغاکی +۳۰٪؛ جان −۳۰.', 'Abyssal damage +30%; max HP -30.') },
  lead_boots: { id: 'lead_boots', slotCost: 1, rarity: 'rare', affinity: 'human', risk: true,
    effect: { key: 'poise', value: 35 }, penalty: { key: 'moveSpeedMul', value: -0.12 },
    name: L('چکمهٔ سربی', 'Lead Boots'), desc: L('تعادل +۳۵؛ سرعت −۱۲٪.', 'Poise +35; move speed -12%.') },
  blood_pact: { id: 'blood_pact', slotCost: 2, rarity: 'legendary', affinity: 'abyssal', risk: true,
    effect: { key: 'critChance', value: 0.12 }, penalty: { key: 'flaskHeal', value: -20 },
    name: L('پیمان خون', 'Blood Pact'), desc: L('شانس ضربهٔ بحرانی +۱۲٪؛ درمان فلاسک −۲۰.', 'Crit chance +12%; flask heal -20.') },
  echo_bell: { id: 'echo_bell', slotCost: 1, rarity: 'rare', affinity: 'human', risk: true,
    effect: { key: 'soulsGainMul', value: 0.35 }, penalty: { key: 'statusResist', value: -0.25 },
    name: L('زنگ پژواک', 'Echo Bell'), desc: L('روح +۳۵٪؛ مقاومت وضعیت −۲۵٪.', 'Souls +35%; status resist -25%.') },
};
export const relicDef = id => RELICS[id] || RISK_RELICS[id] || null;
export function setProgress(equipped = []) {
  const worn = new Set(arr(equipped));
  return RELIC_SETS.map(s => {
    const pieces = s.pieces.filter(p => worn.has(p)).length;
    const active = [3, 2].find(n => pieces >= n) || 0;
    return { set: s.id, pieces, total: s.pieces.length, activeTier: active,
      effects: active ? s.bonuses[active] : {} };
  });
}
export const bestSetPieces = equipped => Math.max(0, ...setProgress(equipped).map(s => s.pieces));
export const setEffects = equipped =>
  mergeEffects(...setProgress(equipped).map(s => s.effects)).effects;
// Total effect map from equipped relics (incl. risk penalties) + set bonuses.
export function totalRelicEffects(equipped = []) {
  const maps = [];
  for (const id of arr(equipped)) {
    const def = relicDef(id); if (!def) continue;
    if (def.effect) maps.push({ [def.effect.key]: def.effect.value });
    if (def.penalty) maps.push({ [def.penalty.key]: def.penalty.value });
  }
  maps.push(setEffects(equipped));
  return mergeEffects(...maps).effects;
}

// ------------------------------------------------------------ boss souls
// Choice per boss soul item: consume for souls, transpose into a relic/skill,
// or forge a permanent weapon-skill empowerment. One choice, irreversible.
export const BOSS_SOUL_CHOICES = {
  gate_guardian_soul: [
    { id: 'consume', name: L('مصرف کن', 'Consume'), gain: { souls: 1500 } },
    { id: 'transpose_relic', name: L('به یادگار بدل کن', 'Transpose: relic'), gain: { relic: 'iron_vow' } },
    { id: 'forge_focus', name: L('تمرکز را آهنگری کن', 'Forge focus'), gain: { focusMaxBonus: 20 } },
  ],
  ashen_warden_soul: [
    { id: 'consume', name: L('مصرف کن', 'Consume'), gain: { souls: 2000 } },
    { id: 'transpose_relic', name: L('به یادگار بدل کن', 'Transpose: relic'), gain: { relic: 'ember_seal' } },
    { id: 'forge_focus', name: L('تمرکز را آهنگری کن', 'Forge focus'), gain: { focusMaxBonus: 20 } },
  ],
  abyss_sovereign_soul: [
    { id: 'consume', name: L('مصرف کن', 'Consume'), gain: { souls: 4000 } },
    { id: 'transpose_relic', name: L('به یادگار بدل کن', 'Transpose: relic'), gain: { relic: 'horn_fragment' } },
    { id: 'forge_skill', name: L('مهارت را آهنگری کن', 'Forge skill'), gain: { skill: 'abyss_white_devil' } },
  ],
  nameless_saint_soul: [
    { id: 'consume', name: L('مصرف کن', 'Consume'), gain: { souls: 2500 } },
    { id: 'transpose_relic', name: L('به یادگار بدل کن', 'Transpose: relic'), gain: { relic: 'saints_heart' } },
    { id: 'forge_skill', name: L('مهارت را آهنگری کن', 'Forge skill'), gain: { skill: 'holy_absolution' } },
  ],
};
export function bossSoulChoice(soulItemId, choiceId, items = {}, alreadyChosen = {}) {
  const options = BOSS_SOUL_CHOICES[soulItemId];
  if (!options) return { ok: false, reason: 'unknown-soul' };
  if (obj(alreadyChosen)[soulItemId]) return { ok: false, reason: 'already-chosen', choice: alreadyChosen[soulItemId] };
  const choice = options.find(c => c.id === choiceId);
  if (!choice) return { ok: false, reason: 'unknown-choice', options: options.map(c => c.id) };
  if (int(obj(items)[soulItemId]) < 1) return { ok: false, reason: 'missing-soul' };
  const next = { ...obj(items) };
  next[soulItemId] -= 1; if (next[soulItemId] <= 0) delete next[soulItemId];
  return { ok: true, items: next, gain: { ...choice.gain },
    chosen: { ...obj(alreadyChosen), [soulItemId]: choiceId } };
}

// -------------------------------------------------------------- death stats
export const DEATH_CAUSES = ['enemy', 'boss', 'fall', 'trap', 'status', 'projectile', 'unknown'];
export function recordDeath(stats = {}, { region = 'frostfall', cause = 'unknown', bossId = null, soulsLost = 0, survivalTime = 0 } = {}) {
  const s = obj(stats);
  const bump = (map, key, by = 1) => ({ ...obj(map), [key]: int(obj(map)[key]) + by });
  return { deaths: int(s.deaths) + 1,
    byRegion: bump(s.byRegion, REGION_ORDER.includes(region) ? region : 'unknown'),
    byCause: bump(s.byCause, DEATH_CAUSES.includes(cause) ? cause : 'unknown'),
    byBoss: bossId && BOSS_IDS.includes(bossId) ? bump(s.byBoss, bossId) : { ...obj(s.byBoss) },
    soulsLostTotal: int(s.soulsLostTotal) + Math.max(0, int(soulsLost)),
    echoesRecovered: int(s.echoesRecovered), echoesLost: int(s.echoesLost),
    survivalTotal: num(s.survivalTotal) + Math.max(0, num(survivalTime)),
    longestSurvival: Math.max(num(s.longestSurvival), num(survivalTime)) };
}
export const recordEcho = (stats = {}, recovered) => ({ ...obj(stats),
  echoesRecovered: int(obj(stats).echoesRecovered) + (recovered ? 1 : 0),
  echoesLost: int(obj(stats).echoesLost) + (recovered ? 0 : 1) });
export function deathStatsSummary(stats = {}) {
  const s = obj(stats), deaths = int(s.deaths);
  const top = map => Object.entries(obj(map)).sort((a, b) => b[1] - a[1])[0] || null;
  const echoes = int(s.echoesRecovered) + int(s.echoesLost);
  return { deaths, deadliestRegion: top(s.byRegion), topCause: top(s.byCause),
    nemesisBoss: top(s.byBoss), soulsLostTotal: int(s.soulsLostTotal),
    avgSurvival: deaths ? num(s.survivalTotal) / deaths : 0,
    longestSurvival: num(s.longestSurvival),
    echoRecoveryRate: echoes ? int(s.echoesRecovered) / echoes : null };
}

// --------------------------------------------------------------- completion
// Weighted categories; totals default to live registry sizes. Region-derived
// totals (secrets/shrines) are passed in by the integrator after loading
// regions (defaults = current data: 2 secrets x5, 3 shrines x5).
export const COMPLETION_WEIGHTS = { regions: 10, bosses: 20, quests: 15, relics: 12,
  skills: 12, secrets: 10, shrines: 6, endings: 10, achievements: 5 };
export function completionBreakdown(progress = {}, extras = {}, totals = {}) {
  const p = obj(progress), x = obj(extras), t = obj(totals);
  const snap = statsSnapshot(p, x, { completionPct: 0 });
  const cats = {
    regions: [snap.regionsDiscovered, int(t.regions, REGION_ORDER.length)],
    bosses: [snap.bossesDead, int(t.bosses, BOSS_IDS.length)],
    quests: [snap.questsDone, int(t.quests, QUESTS.length)],
    relics: [snap.relicsOwned, int(t.relics, uniq([...Object.keys(RELICS), ...Object.keys(RISK_RELICS)]).length)],
    skills: [snap.skillsOwned, int(t.skills, Object.keys(SKILL_BY_ID).length)],
    secrets: [snap.secretsFound, int(t.secrets, 16)], // authored secret ids
    shrines: [snap.shrinesLit, int(t.shrines, 15)],
    endings: [uniq(arr(p.endings).filter(e => ENDINGS[e] || e === 'white_devil')).length, int(t.endings, 5)],
    achievements: [uniq(arr(x.achievements).filter(id => ACHIEVEMENT_BY_ID[id])).length,
      int(t.achievements, ACHIEVEMENTS.length)],
  };
  let weighted = 0, weightSum = 0; const breakdown = {};
  for (const [k, [have, total]] of Object.entries(cats)) {
    const pct = total > 0 ? clamp(have / total, 0, 1) : 1;
    breakdown[k] = { have: Math.min(have, total), total, pct };
    weighted += pct * COMPLETION_WEIGHTS[k]; weightSum += COMPLETION_WEIGHTS[k];
  }
  return { pct: Math.round((weighted / weightSum) * 1000) / 10, breakdown };
}

// ------------------------------------------- challenges, arena, daily, NG+
// audit4 #1: every challenge names the OBJECTIVE EVENT that completes it.
// Rules alone never pay: evaluateChallengeEvent() requires the event
// (boss_killed / region_completed / arena_wave_cleared / run_completed)
// in the challenge region (daily region enforced, audit4 #2) AND the rules.
export const CHALLENGES = [
  { id: 'no_hit_boss', kind: 'boss', objective: { event: 'boss_killed' }, name: L('بدون خراش', 'Untouched'), rule: { maxDamageTaken: 0 }, reward: { souls: 800 } },
  { id: 'no_flask_region', kind: 'region', objective: { event: 'region_completed' }, name: L('تشنگی', 'Thirst'), rule: { maxFlasksUsed: 0 }, reward: { souls: 600 } },
  { id: 'deathless_run', kind: 'run', objective: { event: 'run_completed' }, name: L('عبور بی‌مرگ', 'Deathless Crossing'), rule: { maxDeaths: 0 }, reward: { relic: 'glass_halo' } },
  { id: 'rank_s_arena', kind: 'arena', objective: { event: 'arena_wave_cleared' }, name: L('نمایش S', 'S Performance'), rule: { minRankScore: 700 }, reward: { souls: 500 } },
  { id: 'speedrun_region', kind: 'region', objective: { event: 'region_completed' }, name: L('باد برف', 'Snow Wind'), rule: { maxTime: 240 }, reward: { souls: 400 } },
  { id: 'fists_only', kind: 'boss', objective: { event: 'boss_killed' }, name: L('مشت خالی', 'Bare Fists'), rule: { weapon: 'none' }, reward: { relic: 'lead_boots' } },
  { id: 'risk_boss', kind: 'boss', objective: { event: 'boss_killed' }, name: L('قمار با مرگ', 'Death Gamble'), rule: { riskRelicEquipped: true }, reward: { souls: 1000 } },
  { id: 'pacifist_region', kind: 'region', objective: { event: 'region_completed' }, name: L('گذر آرام', 'Quiet Passing'), rule: { maxKills: 0 }, reward: { souls: 700 } },
];
export const challengeObjective = id =>
  CHALLENGE_BY_ID[id]?.objective || null;
const CHALLENGE_DESCS = {
  no_hit_boss: L('یک باس را بدون حتی یک خراش بکش.', 'Kill a boss without a single scratch.'),
  no_flask_region: L('یک منطقه را بدون نوشیدن فلاسک تمام کن.', 'Clear a region without drinking a flask.'),
  deathless_run: L('کل عبور را بدون مرگ تمام کن.', 'Finish the whole crossing without dying.'),
  rank_s_arena: L('در میدان به رتبهٔ S برس.', 'Reach rank S in the arena.'),
  speedrun_region: L('یک منطقه را زیر چهار دقیقه تمام کن.', 'Clear a region in under four minutes.'),
  fists_only: L('باس را با مشت خالی بکش.', 'Kill a boss with bare fists.'),
  risk_boss: L('با یک یادگار خطرناک باس را بکش.', 'Kill a boss wearing a risk relic.'),
  pacifist_region: L('از یک منطقه بدون کشتن هیچ‌کس رد شو.', 'Cross a region killing no one.'),
};
for (const c of CHALLENGES) c.desc = CHALLENGE_DESCS[c.id] || L('', '');
export const CHALLENGE_BY_ID = Object.fromEntries(CHALLENGES.map(c => [c.id, c]));
export function evaluateChallenge(challengeId, run = {}) {
  const c = CHALLENGE_BY_ID[challengeId];
  if (!c) return { ok: false, reason: 'unknown-challenge' };
  const r = obj(run), failed = [];
  const rule = c.rule;
  if (rule.maxDamageTaken !== undefined && num(r.damageTaken) > rule.maxDamageTaken) failed.push('damageTaken');
  if (rule.maxFlasksUsed !== undefined && int(r.flasksUsed) > rule.maxFlasksUsed) failed.push('flasksUsed');
  if (rule.maxDeaths !== undefined && int(r.deaths) > rule.maxDeaths) failed.push('deaths');
  if (rule.maxKills !== undefined && int(r.kills) > rule.maxKills) failed.push('kills');
  if (rule.maxTime !== undefined && num(r.time, Infinity) > rule.maxTime) failed.push('time');
  if (rule.minRankScore !== undefined && num(r.rankScore) < rule.minRankScore) failed.push('rankScore');
  if (rule.weapon !== undefined && r.weapon !== rule.weapon) failed.push('weapon');
  // fists: landing any hit with another weapon during the run also fails,
  // even if 'none' is re-equipped before the kill (event-fed weaponsUsed).
  if (rule.weapon !== undefined && arr(r.weaponsUsed)
      .some(w => w !== rule.weapon)) failed.push('weaponUsed');
  if (rule.riskRelicEquipped && !arr(r.equippedRelics).some(id => RISK_RELICS[id])) failed.push('riskRelic');
  return { ok: !failed.length, failed, reward: failed.length ? null : { ...c.reward } };
}
// Arena: 10 escalating waves of real enemy types; wave 10 is a boss rematch.
export const ARENA_WAVES = [
  ['husk', 'husk'], ['husk', 'cultist'], ['wraith', 'husk', 'husk'],
  ['thorn', 'thorn', 'cultist'], ['brute', 'husk'], ['acolyte', 'wraith', 'husk'],
  ['ember', 'ember', 'thorn'], ['shade', 'wraith', 'cultist'],
  ['brute', 'acolyte', 'shade'], ['boss'],
];
// v8.3 (audit9 #52): seeded compositions (same seed = same run, daily
// arena uses the date seed), endless waves past 10 with a per-wave
// modifier, NG arena (ng>=1 adds a shade to the finale + elite waves),
// anti-farm diminishing souls, and a unique first-clear relic.
const ARENA_POOL = ['husk', 'cultist', 'wraith', 'thorn', 'acolyte',
  'ember', 'shade', 'brute', 'shieldbearer'];
export function arenaWave(n, seed = 0, ng = 0) {
  const wave = Math.max(1, int(n));
  if (wave === 10) return ng >= 1 ? ['boss', 'shade'] : ['boss'];
  if (wave < 10 && !seed)
    return ARENA_WAVES[wave - 1].slice();
  const rnd = mulberry32((int(seed) || 1) * 7919 + wave * 104729);
  const count = Math.min(5, 2 + Math.floor(wave / 3));
  const ceiling = Math.min(ARENA_POOL.length, 3 + wave);
  const out = [];
  for (let i = 0; i < count; i++)
    out.push(ARENA_POOL[Math.floor(rnd() * ceiling)]);
  if (wave > 10 && wave % 5 === 0) out.push('brute');
  return out;
}
export const arenaModifier = wave =>
  wave <= 10 ? null
    : ['blood_moon', 'glass_skin', 'heavy_air', 'frostbite'][(wave - 11) % 4];
export function arenaReward(wave, opts = {}) {
  const w = Math.max(1, int(wave));
  const clears = Math.max(0, int(opts.clears));
  const farmMul = Math.max(0.25, 1 / (1 + 0.5 * clears));
  const base = 100 * Math.min(w, 10) + Math.max(0, w - 10) * 150;
  const out = { souls: Math.round(base * farmMul *
    (1 + Math.min(3, int(opts.ng)) * 0.25)), farmMul };
  if (w === 10 && opts.firstClear) out.relic = 'executioners_mark';
  return out;
}
// Deterministic daily seed (UTC date) -> challenge + region + modifier.
export function mulberry32(seed) {
  let a = int(seed) >>> 0;
  return () => { a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
export function dailySeed(date = new Date()) {
  const d = date instanceof Date ? date : new Date(date);
  const key = `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-${String(d.getUTCDate()).padStart(2, '0')}`;
  let h = 2166136261;
  for (const ch of key) { h ^= ch.charCodeAt(0); h = Math.imul(h, 16777619); }
  return { key, seed: h >>> 0 };
}
export const DAILY_MODIFIERS = {
  fog: { name: L('مه غلیظ', 'Thick Fog'),
    desc: L('دید کمتر، روح بیشتر (+۱۵٪).', 'Shorter sight, richer souls (+15%).'),
    soulsMul: 1.15, sightMul: 0.55, fog: true },
  blood_moon: { name: L('ماه خونین', 'Blood Moon'),
    desc: L('دشمنان خشن‌ترند (+۲۰٪ آسیب) اما روحشان بیشتر است (+۲۵٪).',
      'Enemies hit harder (+20%) but yield more souls (+25%).'),
    enemyDamageMul: 1.2, soulsMul: 1.25 },
  frostbite: { name: L('سرمازدگی', 'Frostbite'),
    desc: L('سرما در استخوان‌هاست؛ استقامت کندتر برمی‌گردد.',
      'Cold in the bones; stamina returns slower.'), staminaRegenMul: 0.8 },
  silent_bells: { name: L('زنگ‌های خاموش', 'Silent Bells'),
    desc: L('زیارتگاه‌ها فلاسک کمتر می‌دهند، اما تمرکز تندتر پر می‌شود.',
      'Shrines give fewer flasks, but focus fills faster.'),
    focusGainMul: 1.3, flaskDelta: -1 },
  rich_souls: { name: L('روح‌های سرگردان', 'Wandering Souls'),
    desc: L('روح دریافتی +۴۰٪، امروز فقط.', 'Souls gained +40%, today only.'),
    soulsMul: 1.4 },
  glass_skin: { name: L('پوست شیشه‌ای', 'Glass Skin'),
    desc: L('آسیب تو +۲۵٪، آسیب دریافتی +۲۵٪.', 'Your damage +25%, damage taken +25%.'),
    damageMul: 1.25, playerDamageTakenMul: 1.25 },
  heavy_air: { name: L('هوای سنگین', 'Heavy Air'),
    desc: L('غلت گران‌تر، دفع قوی‌تر.', 'Rolls cost more, parries hit harder.'),
    rollCostMul: 1.3, counterMul: 1.3 },
};
// Every modifier field the game consumes (audit4 #4). player.js dailyMul()
// reads the *Mul keys; flaskDelta is additive; fog/sightMul drive enemy
// perception (enemies.js) + the render fog flag (G.dailyMods, render slice).
export const DAILY_MODIFIER_KEYS = ['soulsMul', 'enemyDamageMul',
  'staminaRegenMul', 'focusGainMul', 'flaskDelta', 'damageMul',
  'playerDamageTakenMul', 'rollCostMul', 'counterMul', 'sightMul'];
export function dailyModifierEffects(mods = []) {
  const out = { soulsMul: 1, enemyDamageMul: 1, staminaRegenMul: 1,
    focusGainMul: 1, flaskDelta: 0, damageMul: 1, playerDamageTakenMul: 1,
    rollCostMul: 1, counterMul: 1, sightMul: 1, fog: false };
  for (const id of arr(mods)) { const m = DAILY_MODIFIERS[id]; if (!m) continue;
    for (const k of DAILY_MODIFIER_KEYS)
      if (Number.isFinite(m[k]))
        out[k] = k === 'flaskDelta' ? out[k] + m[k] : out[k] * m[k];
    if (m.fog) out.fog = true; }
  return out;
}
export function dailyChallenge(date = new Date(), opts = {}) {
  const { key, seed } = dailySeed(date), rnd = mulberry32(seed);
  // v8.3 (audit9 #76): never assign a region the player has not reached.
  const discovered = arr(opts.discovered)
    .filter(r => REGION_ORDER.includes(r));
  const regionPool = discovered.length ? discovered : REGION_ORDER;
  const region = regionPool[Math.floor(rnd() * regionPool.length)];
  // Feasible pool only (audit4 #2): boss challenges need a boss region
  // (crimson has none); deathless_run's objective is the whole run, so it
  // can never be a single-region daily. Region/arena kinds work anywhere
  // (arena must be entered in the daily region).
  const bossRegions = Object.values(BOSS_DEFS).map(d => d.region);
  const poolCh = CHALLENGES.filter(c => c.id !== 'deathless_run' &&
    (c.kind !== 'boss' || bossRegions.includes(region)));
  const challenge = poolCh[Math.floor(rnd() * poolCh.length)].id;
  const pool = Object.keys(DAILY_MODIFIERS);
  const modifiers = [];
  while (modifiers.length < 2) {
    const m = pool[Math.floor(rnd() * pool.length)];
    if (!modifiers.includes(m)) modifiers.push(m);
  }
  return { date: key, seed, challenge, region,
    modifier: modifiers[0], modifiers };
}
// NG+ scaling (audit3 P0 #7): replaces the ad-hoc boss hp *1.4^ng in level.js.
export const ngPlusScaling = ng => { const n = clamp(int(ng), 0, 9); return {
  hpMul: +(1 + n * 0.4).toFixed(2), damageMul: +(1 + n * 0.18).toFixed(2),
  soulsMul: +(1 + n * 0.5).toFixed(2), poiseBonus: n * 2,
  // Consumed by level.js (red phantoms), merchantStock (risk tier),
  // menu arena (NG waves) and player stats (relic slot). See
  // difficulty.ngPlusProfile — the two must agree (wiring2 test).
  newContent: n >= 1 ? ['risk_relics', 'arena_ng', 'red_phantoms'] : [],
  redPhantoms: n >= 1 ? Math.min(3, n) : 0,
  relicSlotsBonus: n >= 1 ? 1 : 0 }; };
export function startNgPlus(progress = {}) {
  const p = obj(progress);
  // Mirrors save.startNgPlus resets (world/quests/decisions reset,
  // build kept); save.js is the live path, this is the pure twin.
  return { ...p, region: 'frostfall', spawnRegion: 'frostfall', spawn: 170,
    bossesDead: [], secrets: [], pickups: [], shrinesLit: [], echo: null,
    quests: {}, questState: {}, questOutcomes: {}, decisions: [],
    choice: false, roomsVisited: [], unsealedGates: [],
    discovered: ['frostfall'],
    ngPlus: clamp(int(p.ngPlus) + 1, 1, 9) };
}
// Difficulty: derived from difficulty.js profiles (the live pipeline);
// nightmare is a real 4th profile there since v8.3 (audit9 #57).
export const DIFFICULTIES = Object.fromEntries(
  DIFFICULTY_PROFILES.map(d => [d.key, {
    name: d.name, enemyDamageMul: d.enemyDamageMul,
    enemyHpMul: d.enemyHpMul, soulsMul: d.soulsMul,
    bossHpMul: d.bossHpMul, bossDamageMul: d.bossDamageMul,
    flaskHealMul: d.flaskHealMul }]));
export const difficultyFor = id =>
  DIFFICULTIES[id] || DIFFICULTY_PROFILES.find(d => d.id === id) &&
    DIFFICULTIES[DIFFICULTY_PROFILES.find(d => d.id === id).key] ||
  DIFFICULTIES.normal;

// ------------------------------------------------------------ secret ending
// 5th ending "white_devil": neither halo nor horns. Requires balance AND
// having actually helped people AND seen the world's secrets — not farmable
// by morality alone. Returns every missing condition for the journal hint.
export const SECRET_ENDING = { id: 'white_devil', name: L('شیطان سپید', 'The White Devil') };
export function secretEndingCheck(progress = {}, extras = {}) {
  const p = obj(progress), missing = [];
  const mor = num(p.mor);
  if (Math.abs(mor) > 15) missing.push({ id: 'balance', have: mor, need: '|morality| <= 15' });
  const decisions = arr(p.decisions).map(d => (typeof d === 'string' ? d : d && d.choice));
  for (const flag of ['spare_wounded', 'escort_child', 'open_chest'])
    if (!decisions.includes(flag)) missing.push({ id: 'decision:' + flag });
  const mainQuests = QUESTS.filter(q => !q.secret);
  const questsDone = mainQuests.filter(q => int(obj(p.quests)[q.id]) >= 4).length;
  if (questsDone < mainQuests.length) missing.push({ id: 'quests', have: questsDone, need: mainQuests.length });
  if (uniq(arr(p.secrets)).length < 8) missing.push({ id: 'secrets', have: uniq(arr(p.secrets)).length, need: 8 });
  const bosses = uniq(arr(p.bossesDead).filter(id => BOSS_IDS.includes(id))).length;
  if (bosses < BOSS_IDS.length) missing.push({ id: 'bosses', have: bosses, need: BOSS_IDS.length });
  if (!arr(p.items && Object.keys(obj(p.items))).includes('pilgrim_lantern'))
    missing.push({ id: 'item:pilgrim_lantern' });
  return { eligible: !missing.length, ending: SECRET_ENDING.id, missing };
}

// ------------------------------------------------------------------ economy
// Expected souls from one kill incl. drop soulValue; region income; shop
// arbitrage check (buy price must exceed sell value); merchant rotation.
export const sellPrice = itemId => Math.floor((ALL_ITEMS()[itemId]?.soulValue || 0) * 0.5);
export function expectedKillValue(enemyType) {
  const loot = lootFor(enemyType);
  if (!loot) return { souls: 0, dropsValue: 0, total: 0, known: false };
  const souls = (loot.souls.min + loot.souls.max) / 2;
  const dropsValue = arr(loot.drops).reduce((s, d) =>
    s + d.chance * ((d.min + d.max) / 2) * (ALL_ITEMS()[d.item]?.soulValue || 0), 0);
  return { souls, dropsValue: +dropsValue.toFixed(1), total: +(souls + dropsValue).toFixed(1), known: true };
}
export function regionEconomy(region) {
  const enemies = arr(obj(region).enemies);
  const perClear = enemies.reduce((s, e) => s + expectedKillValue(e.type).total, 0);
  return { region: obj(region).id || null, enemies: enemies.length,
    soulsPerClear: Math.round(perClear),
    byType: Object.fromEntries(uniq(enemies.map(e => e.type))
      .map(t => [t, expectedKillValue(t).total])) };
}
export function shopPriceCheck(goods = []) { // [{id, price}] -> arbitrage rows
  return arr(goods).map(g => ({ id: g.id, price: num(g.price), sell: sellPrice(g.id),
    arbitrage: num(g.price) <= sellPrice(g.id) && sellPrice(g.id) > 0 }))
    .filter(r => r.arbitrage);
}
export const RELIC_ROTATION = ['halo_shard', 'pilgrim_boots',
  'soul_lantern', 'grave_bell', 'blood_chalice', 'frost_seal',
  'quickstep_charm'];
// Every relic's acquisition path (audit9 #49 census; wiring2 test
// proves this covers RELICS exactly, no orphans).
export const RELIC_SOURCES = {
  halo_shard: 'merchant-rotation', pilgrim_boots: 'merchant-rotation',
  soul_lantern: 'merchant-rotation/achievement-20',
  grave_bell: 'merchant-rotation', blood_chalice: 'merchant-rotation',
  frost_seal: 'quest:ember_watch/merchant-rotation',
  quickstep_charm: 'merchant-rotation',
  hungry_horn: 'merchant-ng-plus', executioners_mark: 'arena-wave-10',
  frost_heart: 'secret:frostfall', golden_rosary: 'secret:cathedral',
  blood_rose: 'secret:crimson', ember_core: 'secret:ashen/quest:cold_iron',
  void_heart: 'secret:abyss', iron_vow: 'boss-soul:gate_guardian',
  ember_seal: 'boss-soul:ashen_warden', horn_fragment: 'boss-soul:abyss_sovereign',
  saints_heart: 'boss-soul:nameless_saint', glass_halo: 'challenge:deathless_run',
  lead_boots: 'challenge:fists_only', blood_pact: 'quest:mirror_debt',
  echo_bell: 'quest:mirror_debt',
};
export const MERCHANT_STOCK = {
  frostfall: ['throwing_knife', 'stamina_tonic', 'cleansing_salt'],
  cathedral: ['cleansing_salt', 'holy_blood_flask', 'soul_shard'],
  crimson: ['firebomb', 'throwing_knife', 'stamina_tonic'],
  ashen: ['firebomb', 'pale_iron', 'ember_heart'],
  abyss: ['frost_bomb', 'soul_shard', 'grave_ash'],
};
// v7.1: stock reacts to story + reputation. ctx (all optional):
// { morality, factions:{light,forsaken,abyss}, trust, bossesDead:[],
//   questOutcomes:{questId:outcomeId} } — old callers (region, ng) unchanged.
// Rows: { id, price, sell, tag } tag: base|trusted|holy|abyssal|spoils|story.
export function merchantStock(regionId, ngPlus = 0, ctx = {}) {
  const c = obj(ctx), factions = obj(c.factions), outcomes = obj(c.questOutcomes);
  const rows = new Map();
  const add = (id, tag) => {
    if (!ALL_ITEMS()[id]) return;
    if (rows.has(id)) { if (tag !== 'base') rows.get(id).tag = tag; return; }
    rows.set(id, { id, tag });
  };
  for (const id of MERCHANT_STOCK[regionId] || MERCHANT_STOCK.frostfall) add(id, 'base');
  const trust = num(c.trust), forsaken = num(factions.forsaken);
  if (trust >= 30 || forsaken >= 20) { add('soul_shard', 'trusted'); add('pale_iron', 'trusted'); }
  if (num(c.morality) > 25) { add('cleansing_salt', 'holy'); add('holy_blood_flask', 'holy'); }
  if (num(c.morality) < -25) { add('grave_ash', 'abyssal'); add('firebomb', 'abyssal'); }
  if (num(factions.light) >= 20) add('holy_blood_flask', 'story');
  if (num(factions.abyss) >= 20) add('ember_heart', 'story');
  if (outcomes.price_of_ash === 'return_sealed') add('frost_crystal', 'story');
  if (outcomes.cold_iron === 'forge_relit') add('pale_iron', 'story');
  if (outcomes.bishops_confession === 'read_aloud') add('cleansing_salt', 'story');
  const regionBoss = Object.entries(BOSS_DEFS).find(([, b]) => b.region === regionId)?.[0];
  if (regionBoss && arr(c.bossesDead).includes(regionBoss)) add('pale_iron', 'spoils');
  // reputation price factor: trusted/forsaken favour discounts, a robbed
  // merchant (open_and_share) raises prices. Clamped, arbitrage-safe.
  let repMul = 1 - clamp(trust, -50, 100) * 0.001 - clamp(forsaken, -50, 50) * 0.001;
  if (outcomes.price_of_ash === 'open_and_share') repMul += 0.15;
  if (outcomes.price_of_ash === 'burn_chest') repMul += 0.08;
  repMul = clamp(repMul, 0.8, 1.25);
  const priceMul = (1 + clamp(int(ngPlus), 0, 9) * 0.1) * repMul;
  const out = [...rows.values()].map(({ id, tag }) => ({ id, tag,
    price: Math.max(sellPrice(id) + 5,
      Math.round(Math.max(40, (ALL_ITEMS()[id]?.soulValue || 40) * 2) * priceMul)),
    sell: sellPrice(id) }));
  // v8.3 (audit9 #49/#58): daily-rotating relic slot + NG+ risk tier.
  // This is the acquisition path for the 7 relics that had none.
  const owned = new Set(arr(c.relicsOwned));
  const pool = RELIC_ROTATION.filter(id => !owned.has(id));
  if (pool.length) {
    const seed = int(c.daySeed, dailySeed().seed);
    const pick = pool[(seed + REGION_ORDER.indexOf(regionId)) % pool.length];
    out.push({ id: pick, tag: 'relic', relic: true,
      price: Math.round(1200 * priceMul), sell: 0 });
  }
  if (int(ngPlus) >= 1 && !owned.has('hungry_horn'))
    out.push({ id: 'hungry_horn', tag: 'ng', relic: true,
      price: Math.round(2500 * priceMul), sell: 0 });
  return out;
}
// Sanity report: can a player afford the next upgrade from one region clear?
export function economyReport(regions = []) {
  const rows = arr(regions).map(regionEconomy);
  const totalIncome = rows.reduce((s, r) => s + r.soulsPerClear, 0);
  const upgradePath = [0, 1, 2, 3, 4].map(l => upgradeCost(l).souls);
  return { regions: rows, totalIncomeOneClearEach: totalIncome,
    upgradeSoulCosts: upgradePath,
    fullUpgradeSouls: upgradePath.reduce((a, b) => a + b, 0),
    affordable: totalIncome >= upgradePath[0],
    note: 'one clear of every region vs +5 upgrade soul cost' };
}

// Endgame soul sink (audit9 #54): somewhere for souls to go after the
// build is finished. Pure purchase over progress + souls balance.
export const ENDGAME_SINK = [
  { id: 'flask_plus', price: 10000,
    name: L('فلاسک بیشتر', 'Extra Flask'),
    desc: L('+۱ فلاسک (تا سقف ۸)', '+1 flask (cap 8)') },
  { id: 'relic_slot', price: 15000,
    name: L('اسلات یادگار', 'Relic Slot'),
    desc: L('+۱ اسلات یادگار (تا +۲)', '+1 relic slot (max +2)') },
  { id: 'cloak_angel', price: 8000,
    name: L('شنل نور', 'Cloak of Light'),
    desc: L('شنل سپید فرشته‌ها', 'The white cloak of angels') },
  { id: 'cloak_devil', price: 8000,
    name: L('شنل مغاک', 'Cloak of the Abyss'),
    desc: L('شنل سرخ دربار مغاک', 'The red cloak of the Abyss Court') },
  { id: 'statue', price: 50000,
    name: L('مجسمهٔ شیطان سپید', 'Statue of the White Devil'),
    desc: L('یادبود عبور تو در زیارتگاه', 'A monument to your crossing at the shrine') },
];
export function buyEndgameSink(progress, sinkId, souls) {
  const def = ENDGAME_SINK.find(x => x.id === sinkId);
  if (!progress || !def) return { ok: false, reason: 'unknown' };
  if (num(souls) < def.price)
    return { ok: false, reason: 'not-enough-souls', price: def.price };
  progress.extras = progress.extras || {};
  if (sinkId === 'flask_plus') {
    const total = 3 + (progress.flaskUpgrades || 0) +
      (progress.skills?.includes('human_undying') ? 1 : 0);
    if (total >= 8) return { ok: false, reason: 'flask-cap', price: def.price };
    progress.flaskUpgrades = (progress.flaskUpgrades || 0) + 1;
  } else if (sinkId === 'relic_slot') {
    if ((progress.relicSlotBonus || 0) >= 2)
      return { ok: false, reason: 'slot-cap', price: def.price };
    progress.relicSlotBonus = (progress.relicSlotBonus || 0) + 1;
  } else if (sinkId === 'statue') {
    if (progress.extras.statue) return { ok: false, reason: 'owned' };
    progress.extras.statue = true;
  } else {
    if (progress.extras.cloak === sinkId)
      return { ok: false, reason: 'owned' };
    progress.extras.cloak = sinkId;
  }
  return { ok: true, id: sinkId, price: def.price,
    soulsDelta: -def.price };
}

// --------------------------------------------------------------- projectiles
// audit3 P0 #2: player projectiles had no enemy collision and enemy ones
// could only hit the player by accident of code shape. One pure stepper with
// explicit ownerTeam + damage/status payload; loop.js feeds it targets and
// applies returned hits. Coordinates match the game: x centre, y top-ish
// point, target boxes {x,y,w,h} top-left (player box ~ x-16,y,32,44).
export function makeProjectile(o = {}) {
  const team = o.ownerTeam === 'player' ? 'player' : 'enemy';
  return { x: num(o.x), y: num(o.y), vx: num(o.vx), vy: num(o.vy), t: 0,
    ownerTeam: team, kind: o.kind || (team === 'player' ? 'player' : 'curse'),
    damage: num(o.damage, team === 'player' ? 18 : 12),
    damageType: DAMAGE_TYPES[o.damageType] ? o.damageType : 'physical',
    status: o.status && STATUS_DEFS[o.status] ? o.status : null,
    buildup: num(o.buildup), pierce: Math.max(0, int(o.pierce)),
    ground: !!o.ground, gravity: o.ground ? 0 : num(o.gravity, 90),
    life: num(o.life, 4), radius: num(o.radius, 6), hitIds: [] };
}
const boxHit = (p, b) => p.x + p.radius > b.x && p.x - p.radius < b.x + b.w &&
  p.y + p.radius > b.y && p.y - p.radius < b.y + b.h;
// Step one projectile. world: {enemies:[{id,x,y,w,h,dead}], player:{x,y,w,h},
// pointHitsPlatform(x,y)->bool, floorY}. Returns {projectile|null, hits:[...]}
// hits: {targetId|'player', damage, damageType, status, buildup, x, y}.
export function stepProjectile(p0, dt, world = {}) {
  const p = { ...p0, hitIds: arr(p0.hitIds).slice() };
  const step = clamp(num(dt), 0, 0.05);
  p.t += step; p.x += p.vx * step; p.y += p.vy * step;
  if (!p.ground) p.vy += p.gravity * step;
  const hits = [];
  if (p.t >= p.life || p.y > num(world.floorY, 440)) return { projectile: null, hits, expired: true };
  if (!p.ground && typeof world.pointHitsPlatform === 'function' &&
      world.pointHitsPlatform(p.x, p.y))
    return { projectile: null, hits, hitPlatform: true };
  if (p.ownerTeam === 'player') {
    for (const e of arr(world.enemies)) {
      if (!e || e.dead || p.hitIds.includes(e.id)) continue;
      const box = { x: num(e.x) - num(e.w, 36) / 2, y: num(e.y), w: num(e.w, 36), h: num(e.h, 44) };
      if (!boxHit(p, box)) continue;
      hits.push({ targetId: e.id, damage: p.damage, damageType: p.damageType,
        status: p.status, buildup: p.buildup, x: p.x, y: p.y });
      p.hitIds.push(e.id);
      if (p.pierce > 0) { p.pierce--; continue; }
      return { projectile: null, hits };
    }
  } else if (world.player) {
    const pl = world.player;
    const box = { x: num(pl.x) - num(pl.w, 32) / 2, y: num(pl.y), w: num(pl.w, 32), h: num(pl.h, 44) };
    if (boxHit(p, box)) {
      hits.push({ targetId: 'player', damage: p.damage, damageType: p.damageType,
        status: p.status, buildup: p.buildup, x: p.x, y: p.y });
      return { projectile: null, hits };
    }
  }
  return { projectile: p, hits };
}
export function stepProjectiles(list, dt, world = {}) {
  const alive = [], hits = [];
  for (const p of arr(list)) {
    const r = stepProjectile(p, dt, world);
    hits.push(...r.hits);
    if (r.projectile) alive.push(r.projectile);
  }
  return { projectiles: alive, hits };
}

// ---------------------------------------------- event bus + save debounce
// Single-source events (idea: EventBus). Handler errors are isolated and
// reported, never break the emitter (the game loop).
export function createEventBus() {
  const map = new Map();
  const on = (name, fn) => { if (!map.has(name)) map.set(name, new Set());
    map.get(name).add(fn); return () => map.get(name)?.delete(fn); };
  return { on, off: (name, fn) => map.get(name)?.delete(fn),
    once: (name, fn) => { const off = on(name, (...a) => { off(); fn(...a); }); return off; },
    emit: (name, payload) => { const errors = [];
      for (const fn of [...(map.get(name) || [])])
        try { fn(payload); } catch (e) { errors.push(String(e && e.message || e)); }
      return { delivered: (map.get(name) || new Set()).size, errors }; },
    clear: () => map.clear() };
}
// Debounced saver with injectable scheduler (tests use a fake clock).
export function createDebouncer(fn, ms = 800, scheduler = { set: setTimeout, clear: clearTimeout }) {
  let handle = null, pendingArgs = null;
  const run = () => { handle = null; const a = pendingArgs; pendingArgs = null; if (a) fn(...a); };
  return { call: (...a) => { pendingArgs = a;
      if (handle !== null) scheduler.clear(handle);
      handle = scheduler.set(run, ms); },
    flush: () => { if (handle !== null) { scheduler.clear(handle); run(); } },
    cancel: () => { if (handle !== null) scheduler.clear(handle); handle = null; pendingArgs = null; },
    pending: () => handle !== null };
}

// ------------------------------------------------ ghost + speedrun + perf
export const recordGhostSample = (ghost = [], t, x, y) =>
  [...arr(ghost), { t: +num(t).toFixed(3), x: Math.round(num(x)), y: Math.round(num(y)) }];
export function ghostAt(ghost = [], t) {
  const g = arr(ghost); if (!g.length) return null;
  if (num(t) <= g[0].t) return { x: g[0].x, y: g[0].y };
  for (let i = 1; i < g.length; i++) {
    if (num(t) <= g[i].t) {
      const a = g[i - 1], b = g[i], f = b.t > a.t ? (num(t) - a.t) / (b.t - a.t) : 0;
      return { x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f };
    }
  }
  return { x: g[g.length - 1].x, y: g[g.length - 1].y };
}
export function speedrunSplits(splits = [], best = []) {
  return arr(splits).map((s, i) => ({ name: s.name, time: num(s.time),
    delta: best[i] ? +(num(s.time) - num(best[i].time)).toFixed(2) : null,
    gold: best[i] ? num(s.time) < num(best[i].time) : false }));
}
// Performance budget check over frame-time samples (ms).
export function frameBudget(samples = [], budgetMs = 16.7) {
  const s = arr(samples).map(v => num(v)).filter(v => v > 0).sort((a, b) => a - b);
  if (!s.length) return { frames: 0, avg: 0, p95: 0, overBudget: 0, ok: true };
  const avg = s.reduce((a, b) => a + b, 0) / s.length;
  const p95 = s[Math.min(s.length - 1, Math.floor(s.length * 0.95))];
  const over = s.filter(v => v > budgetMs).length;
  return { frames: s.length, avg: +avg.toFixed(2), p95: +p95.toFixed(2),
    overBudget: over, overPct: +(over / s.length * 100).toFixed(1), ok: p95 <= budgetMs * 1.5 };
}

// ------------------------------------------------------- extras save state
// progress.extras shape. validateExtras is corruption-proof: any garbage in,
// a clean state out; unknown ids dropped, numbers clamped, never throws.
export const defaultExtras = () => ({ achievements: [], mastery: {}, focus: 0,
  focusMaxBonus: 0, counters: { kills: 0, parries: 0, ripostes: 0,
    noHitBossKills: 0, riskBossKills: 0, deathlessRegions: 0,
    echoesRecovered: 0, bossReplayWins: 0, challengeWins: 0, spared: 0 },
  bestRankScore: 0, crafted: 0, weaponUpgrades: {}, infusions: {}, sockets: {},
  bossSoulChoices: {}, challengesDone: [], arenaBestWave: 0,
  deathStats: { deaths: 0, byRegion: {}, byCause: {}, byBoss: {},
    soulsLostTotal: 0, echoesRecovered: 0, echoesLost: 0,
    survivalTotal: 0, longestSurvival: 0 },
  difficulty: 'normal', dailyBest: {},
  // v7.1 fields (other slices read these; all safe-defaulted/clamped):
  stance: 'balanced',        // combat stance: 'balanced'|'aggressive' (player.js)
  shortcuts: [],             // opened shortcut ids (world/level.js shape)
  broken: [],                // broken destructible ids (world/level.js shape)
  backtrackOpened: [], bossIntroSeen: [], zonesSeen: [],
  challengeWins: {}, challengeBest: {}, bossReplayWins: {},
  challengeMods: null,       // active challenge/daily modifier set (below)
  bossReplay: { bossId: null, region: null, mods: [], worldMods: null,
    startedPlayTime: 0, prevWeapon: null, unlocked: [], best: {},
    attempts: {}, wins: {}, lastMods: [] },
  arena: { active: false, wave: 0, phase: 'idle', region: null,
    nextWaveAt: 0, startedPlayTime: 0, ghost: [], ghostBest: [],
    seed: 0, endless: false, clears: 0 },
  arenaClears: 0, title: null, cloak: null, statue: false,
  speedrun: { running: false, startPlayTime: 0, elapsed: 0,
    splits: {}, best: {}, bestTotal: 0, finished: false },
  attrPoints: 0 });          // unspent attribute points (respec refund)
const clampMap = (m, keys, lo, hi) => Object.fromEntries(
  Object.entries(obj(m)).filter(([k]) => keys.includes(k))
    .map(([k, v]) => [k, clamp(int(v), lo, hi)]));
export function validateExtras(raw) {
  const d = defaultExtras(), s = obj(raw);
  const out = { ...d };
  out.achievements = uniq(arr(s.achievements).filter(id => ACHIEVEMENT_BY_ID[id]));
  out.mastery = Object.fromEntries(Object.entries(obj(s.mastery))
    .filter(([k]) => WEAPONS[k])
    .map(([k, v]) => [k, { xp: clamp(num(obj(v).xp ?? v), 0, MASTERY_XP[MASTERY_MAX]) }]));
  out.focus = clamp(num(s.focus), 0, FOCUS_MAX);
  out.focusMaxBonus = clamp(int(s.focusMaxBonus), 0, 100);
  out.counters = Object.fromEntries(Object.keys(d.counters)
    .map(k => [k, clamp(int(obj(s.counters)[k]), 0, 999999)]));
  out.bestRankScore = clamp(num(s.bestRankScore), 0, 100000);
  out.crafted = clamp(int(s.crafted), 0, 99999);
  out.weaponUpgrades = clampMap(s.weaponUpgrades, Object.keys(WEAPONS), 0, UPGRADE_MAX);
  out.infusions = Object.fromEntries(Object.entries(obj(s.infusions))
    .filter(([k, v]) => WEAPONS[k] && INFUSIONS[v]));
  out.sockets = Object.fromEntries(Object.entries(obj(s.sockets))
    .filter(([k]) => WEAPONS[k])
    .map(([k, v]) => [k, arr(v).filter(g => GEMS[g]).slice(0, 2)]));
  out.bossSoulChoices = Object.fromEntries(Object.entries(obj(s.bossSoulChoices))
    .filter(([k, v]) => BOSS_SOUL_CHOICES[k]?.some(c => c.id === v)));
  out.challengesDone = uniq(arr(s.challengesDone).filter(id => CHALLENGE_BY_ID[id]));
  out.arenaBestWave = clamp(int(s.arenaBestWave), 0, 999);
  const ds = obj(s.deathStats);
  out.deathStats = { deaths: clamp(int(ds.deaths), 0, 999999),
    byRegion: clampMap(ds.byRegion, [...REGION_ORDER, 'unknown'], 0, 999999),
    byCause: clampMap(ds.byCause, DEATH_CAUSES, 0, 999999),
    byBoss: clampMap(ds.byBoss, BOSS_IDS, 0, 999999),
    soulsLostTotal: clamp(int(ds.soulsLostTotal), 0, 1e9),
    echoesRecovered: clamp(int(ds.echoesRecovered), 0, 999999),
    echoesLost: clamp(int(ds.echoesLost), 0, 999999),
    survivalTotal: clamp(num(ds.survivalTotal), 0, 1e9),
    longestSurvival: clamp(num(ds.longestSurvival), 0, 1e7) };
  out.difficulty = DIFFICULTIES[s.difficulty] ? s.difficulty : 'normal';
  out.dailyBest = Object.fromEntries(Object.entries(obj(s.dailyBest)).slice(0, 60)
    .filter(([k]) => /^\d{4}-\d{2}-\d{2}$/.test(k))
    .map(([k, v]) => [k, clamp(num(v), 0, 1e7)]));
  // ---- v7.1 fields ----
  // combat slice persists 'balanced'|'aggressive'; morality-stance values
  // are also preserved so neither slice clobbers the other's save.
  out.stance = ['balanced', 'aggressive', 'auto', 'human', 'holy', 'abyssal']
    .includes(s.stance) ? s.stance : 'balanced';
  const idKey = k => typeof k === 'string' && k.length > 0 && k.length <= 80;
  // world/level.js stores these as id arrays; accept the {} map shape too
  // (keys with truthy values) and normalise to arrays so neither slice's
  // save is wiped by the other's validator.
  const idList = v => uniq((Array.isArray(v) ? v
    : Object.entries(obj(v)).filter(([, x]) => x === true).map(([k]) => k))
    .filter(idKey)).slice(0, 200);
  out.shortcuts = idList(s.shortcuts);
  out.broken = idList(s.broken);
  out.backtrackOpened = idList(s.backtrackOpened);
  out.bossIntroSeen = idList(s.bossIntroSeen);
  out.zonesSeen = idList(s.zonesSeen);
  const winMap = m => Object.fromEntries(Object.entries(obj(m)).slice(0, 60)
    .filter(([k]) => idKey(k))
    .map(([k, v]) => [k, v === true ? true : clamp(num(v), 0, 1e7)]));
  out.challengeWins = winMap(s.challengeWins);
  out.challengeBest = winMap(s.challengeBest);
  out.bossReplayWins = winMap(s.bossReplayWins);
  out.challengeMods = validateChallengeMods(s.challengeMods);
  const br = obj(s.bossReplay);
  out.bossReplay = {
    bossId: BOSS_IDS.includes(br.bossId) ? br.bossId : null,
    region: REGION_ORDER.includes(br.region) ? br.region
      : (BOSS_DEFS[br.bossId]?.region || null),
    mods: uniq(arr(br.mods).filter(id => BOSS_REPLAY_MODS[id])).slice(0, 6),
    worldMods: validateChallengeMods(br.worldMods),
    startedPlayTime: clamp(num(br.startedPlayTime), 0, 1e7),
    prevWeapon: WEAPONS[br.prevWeapon] ? br.prevWeapon : null,
    unlocked: uniq(arr(br.unlocked).filter(id => BOSS_IDS.includes(id))),
    best: clampMap(br.best, BOSS_IDS, 0, 1e7),
    attempts: clampMap(br.attempts, BOSS_IDS, 0, 99999),
    wins: clampMap(br.wins, BOSS_IDS, 0, 99999),
    lastMods: uniq(arr(br.lastMods).filter(id => BOSS_REPLAY_MODS[id])).slice(0, 6) };
  const ar = obj(s.arena);
  out.arena = { active: !!ar.active,
    wave: clamp(int(ar.wave), 0, 999),
    seed: clamp(int(ar.seed), 0, 1e9), endless: !!ar.endless,
    clears: clamp(int(ar.clears), 0, 99999),
    phase: ['idle', 'spawning', 'fighting', 'intermission', 'done']
      .includes(ar.phase) ? ar.phase : (ar.active ? 'fighting' : 'idle'),
    region: REGION_ORDER.includes(ar.region) ? ar.region : null,
    nextWaveAt: clamp(num(ar.nextWaveAt), 0, 1e7),
    startedPlayTime: clamp(num(ar.startedPlayTime), 0, 1e7),
    ghost: validateGhost(ar.ghost), ghostBest: validateGhost(ar.ghostBest) };
  if (!out.arena.active) { out.arena.phase = out.arena.phase === 'done'
    ? 'done' : 'idle'; out.arena.nextWaveAt = 0; }
  const sr = obj(s.speedrun);
  const splitMap = m => Object.fromEntries(Object.entries(obj(m))
    .filter(([k]) => REGION_ORDER.includes(k))
    .map(([k, v]) => [k, clamp(num(v), 0, 1e7)]));
  out.speedrun = { running: !!sr.running,
    startPlayTime: clamp(num(sr.startPlayTime), 0, 1e7),
    elapsed: clamp(num(sr.elapsed), 0, 1e7),
    splits: splitMap(sr.splits), best: splitMap(sr.best),
    bestTotal: clamp(num(sr.bestTotal), 0, 1e7), finished: !!sr.finished };
  out.attrPoints = clamp(int(s.attrPoints), 0, 999);
  out.arenaClears = clamp(int(s.arenaClears), 0, 99999);
  out.title = s.title === 'white_devil' ? s.title : null;
  out.cloak = ['cloak_angel', 'cloak_devil'].includes(s.cloak)
    ? s.cloak : null;
  out.statue = !!s.statue;
  return out;
}

// --------------------------------------------------------- content registry
// audit3 P0 #1/#13/#15 + engineering idea "content ID test": scan every
// cross-reference between region / progression / narrative / extras data and
// report each dangling ID as {code, path, id}. With {applyFixes:true} the
// alias/fallback tables above are honoured, proving the integrator's fix
// path closes every issue; without it, the raw bugs stay visible.
export function buildContentRegistry(regions = []) {
  return { regions: arr(regions).map(r => r.id), weapons: Object.keys(WEAPONS),
    relics: Object.keys(RELICS), riskRelics: Object.keys(RISK_RELICS),
    skills: Object.keys(SKILL_BY_ID), items: Object.keys(ITEMS),
    npcs: NPCS.map(n => n.id), quests: QUESTS.map(q => q.id),
    decisions: DECISIONS.map(d => d.id), endings: Object.keys(ENDINGS),
    factions: FACTIONS.map(f => f.id), bosses: BOSS_IDS.slice(),
    enemies: ENEMY_TYPES.slice(), achievements: ACHIEVEMENTS.map(a => a.id) };
}
export function collectContentIssues(regions = [], { applyFixes = false } = {}) {
  const issues = [];
  const bad = (code, path, id) => issues.push({ code, path, id: String(id) });
  const relicOk = id => !!RELICS[id] || (applyFixes && !!RISK_RELICS[id]);
  const regionOk = id => REGION_ORDER.includes(id) || (applyFixes && !!REGION_ALIASES[id]);
  const itemOk = id => !!ITEMS[id];
  const npcOk = id => NPCS.some(n => n.id === id) || (applyFixes && !!NPC_ALIASES[id]);
  const factionIds = FACTIONS.map(f => f.id);

  for (const r of arr(regions)) {
    if (!REGION_ORDER.includes(r.id)) bad('region-id', 'regions', r.id);
    if (r.exit && r.exit.to !== 'ending' && !REGION_ORDER.includes(r.exit.to))
      bad('exit-target', `${r.id}.exit`, r.exit.to);
    if (r.gate?.boss && !BOSS_IDS.includes(r.gate.boss)) bad('gate-boss', `${r.id}.gate`, r.gate.boss);
    // v8.2 mainBoss: explicit per region (null = authored no-main-boss);
    // a present mainBoss must name a canonical boss of THIS region, at
    // authored coords, distinct from the miniboss. gate.boss must agree.
    if (!('mainBoss' in r)) bad('mainboss-missing', `${r.id}.mainBoss`, 'undefined');
    else if (r.mainBoss !== null) {
      const mb = r.mainBoss;
      if (!BOSS_IDS.includes(mb.id)) bad('mainboss-id', `${r.id}.mainBoss`, mb.id);
      else if (BOSS_DEFS[mb.id].region !== r.id)
        bad('mainboss-region', `${r.id}.mainBoss`, mb.id);
      if (!(mb.x > 0) || !Array.isArray(mb.arena) || mb.arena[1] <= mb.arena[0])
        bad('mainboss-arena', `${r.id}.mainBoss`, JSON.stringify(mb.arena));
      if (r.miniboss && (mb.id === r.miniboss.id || mb.x === r.miniboss.x))
        bad('mainboss-miniboss-dupe', `${r.id}.mainBoss`, mb.id);
      if (r.gate?.boss && r.gate.boss !== mb.id)
        bad('gate-mainboss-mismatch', `${r.id}.gate`, r.gate.boss);
    } else if (r.gate?.boss) bad('gate-boss-no-mainboss', `${r.id}.gate`, r.gate.boss);
    for (const e of arr(r.enemies)) {
      if (!ENEMY_TYPES.includes(e.type)) bad('enemy-type', `${r.id}.enemies`, e.type);
      else {
        if (!ENEMY_RESISTANCES[ENEMY_ALIAS[e.type] || e.type])
          bad('enemy-resistance', `${r.id}.enemies`, e.type);
        if (!ENEMY_LOOT[ENEMY_ALIAS[e.type] || e.type])
          bad('enemy-loot', `${r.id}.enemies`, e.type);
      }
    }
    for (const n of arr(r.npcs)) if (!npcOk(n.id)) bad('region-npc', `${r.id}.npcs`, n.id);
    for (const s of arr(r.secrets)) {
      const [kind, val] = String(s.reward || '').split(':');
      if (kind === 'relic' && !relicOk(val)) bad('secret-relic', `${r.id}.secrets`, val);
      else if (kind === 'item' && !ITEMS[val]) bad('secret-item', `${r.id}.secrets`, val);
      else if (kind === 'weapon' && !WEAPONS[val]) bad('secret-weapon', `${r.id}.secrets`, val);
      else if (kind === 'souls' && !(+val > 0)) bad('secret-souls', `${r.id}.secrets`, s.reward);
      else if (!['relic', 'souls', 'item', 'weapon'].includes(kind))
        bad('secret-kind', `${r.id}.secrets`, s.reward);
    }
    for (const pk of arr(r.pickups))
      if (!['souls', 'flask', 'key', 'shard', 'consumable'].includes(pk.kind))
        bad('pickup-kind', `${r.id}.pickups`, pk.kind);
  }
  for (const n of NPCS) {
    if (!regionOk(n.region)) bad('npc-region', `npc:${n.id}`, n.region);
    if (n.faction && !factionIds.includes(n.faction)) bad('npc-faction', `npc:${n.id}`, n.faction);
    const nodes = new Set(arr(n.dialogue).map(d => d.id));
    if (n.startNode && !nodes.has(n.startNode)) bad('npc-start-node', `npc:${n.id}`, n.startNode);
    for (const node of arr(n.dialogue)) for (const c of arr(node.choices))
      if (c.next !== null && c.next !== undefined && !nodes.has(c.next))
        bad('dialogue-next', `npc:${n.id}:${node.id}`, c.next);
  }
  for (const q of QUESTS) {
    if (!NPCS.some(n => n.id === q.giver)) bad('quest-giver', `quest:${q.id}`, q.giver);
    if (!regionOk(q.region)) bad('quest-region', `quest:${q.id}`, q.region);
    if (q.reward?.item && !itemOk(q.reward.item)) bad('quest-reward-item', `quest:${q.id}`, q.reward.item);
    const stageIds = arr(q.stages).map(s => s.id);
    if (uniq(stageIds).length !== stageIds.length) bad('quest-stage-dupe', `quest:${q.id}`, stageIds.join(','));
  }
  for (const d of DECISIONS) for (const c of arr(d.choices)) {
    for (const f of Object.keys(obj(c.faction)))
      if (!factionIds.includes(f)) bad('decision-faction', `decision:${d.id}:${c.id}`, f);
    if (c.effect && !/^(flag|quest|item|shop|map|morality):/.test(c.effect))
      bad('decision-effect', `decision:${d.id}:${c.id}`, c.effect);
  }
  for (const [cat, entries] of Object.entries(CODEX))
    for (const e of arr(entries))
      if (cat === 'regions' && !regionOk(e.id)) bad('codex-region', 'codex.regions', e.id);
  // progression internal references
  for (const [type, loot] of Object.entries(ENEMY_LOOT))
    for (const d of arr(loot.drops)) if (!ITEMS[d.item]) bad('loot-item', `loot:${type}`, d.item);
  for (const [id, sk] of Object.entries(SKILL_BY_ID))
    for (const req of arr(sk.requires)) if (!SKILL_BY_ID[req]) bad('skill-requires', `skill:${id}`, req);
  for (const [id, rel] of Object.entries(RELICS))
    if (rel.effect && !EFFECT_KEYS.includes(rel.effect.key)) bad('relic-effect-key', `relic:${id}`, rel.effect.key);
  // extras' own references must be clean even without fixes
  for (const r of RECIPES) {
    if (!ITEMS[r.out]) bad('recipe-out', `recipe:${r.id}`, r.out);
    for (const id of Object.keys(r.cost)) if (!ITEMS[id]) bad('recipe-cost', `recipe:${r.id}`, id);
  }
  for (const s of RELIC_SETS) for (const p of s.pieces)
    if (!RELICS[p]) bad('set-piece', `set:${s.id}`, p);
  for (const [id, g] of Object.entries(GEMS)) if (!ITEMS[g.fromItem]) bad('gem-source', `gem:${id}`, g.fromItem);
  for (const wave of ARENA_WAVES) for (const t of wave)
    if (!ENEMY_TYPES.includes(t)) bad('arena-enemy', 'arena', t);
  for (const [soul, options] of Object.entries(BOSS_SOUL_CHOICES)) {
    if (!ITEMS[soul]) bad('boss-soul-item', 'bossSoulChoices', soul);
    for (const c of options) {
      if (c.gain.relic && !RELICS[c.gain.relic]) bad('boss-soul-relic', `bossSoul:${soul}`, c.gain.relic);
      if (c.gain.skill && !SKILL_BY_ID[c.gain.skill]) bad('boss-soul-skill', `bossSoul:${soul}`, c.gain.skill);
    }
  }
  for (const [id, b] of Object.entries(BOSS_DEFS)) {
    if (!REGION_ORDER.includes(b.region)) bad('boss-region', `boss:${id}`, b.region);
    if (b.soulItem && !ITEMS[b.soulItem]) bad('boss-soul-item', `boss:${id}`, b.soulItem);
  }
  const metricKeys = new Set(Object.keys(statsSnapshot({}, {}, {})));
  for (const a of ACHIEVEMENTS)
    if (a.check.metric && !metricKeys.has(a.check.metric))
      bad('achievement-metric', `achievement:${a.id}`, a.check.metric);
  // de-duplicate identical issues (same enemy type in several regions)
  const seen = new Set();
  return issues.filter(i => { const k = `${i.code}|${i.path}|${i.id}`;
    return seen.has(k) ? false : (seen.add(k), true); });
}
// Save-side registry check (audit3 P0 #13): unknown ids inside a progress
// object, so save.js can strip/report them instead of trusting the file.
export function progressIdIssues(progress = {}, { applyFixes = false } = {}) {
  const p = obj(progress), issues = [];
  const bad = (field, id) => issues.push({ code: 'save-unknown-id', path: field, id: String(id) });
  if (p.region && !REGION_ORDER.includes(p.region)) bad('region', p.region);
  if (p.weapon && !WEAPONS[p.weapon]) bad('weapon', p.weapon);
  for (const id of arr(p.weaponsOwned)) if (!WEAPONS[id]) bad('weaponsOwned', id);
  for (const id of [...arr(p.relics), ...arr(p.relicsOwned)])
    if (!RELICS[id] && !(applyFixes && RISK_RELICS[id])) bad('relics', id);
  for (const id of arr(p.skills)) if (!SKILL_BY_ID[id]) bad('skills', id);
  for (const id of Object.keys(obj(p.items)))
    if (!ITEMS[id]) bad('items', id);
  for (const id of Object.keys(obj(p.quests))) if (!QUESTS.some(q => q.id === id)) bad('quests', id);
  for (const id of arr(p.bossesDead)) if (!BOSS_IDS.includes(id) && id !== 'gate') bad('bossesDead', id);
  for (const id of arr(p.endings)) if (!ENDINGS[id] && id !== 'white_devil') bad('endings', id);
  for (const id of arr(p.discovered)) if (!REGION_ORDER.includes(id)) bad('discovered', id);
  return issues;
}

// ------------------------------------------------------------ v7.1 slice
// Effect formatting for menus (bag sets / gems / stance cards).
export const EFFECT_LABELS = {
  maxHp: L('حداکثر جان', 'Max HP'), maxStamina: L('استقامت', 'Stamina'),
  staminaRegen: L('بازیابی استقامت', 'Stamina regen'),
  moveSpeedMul: L('سرعت حرکت', 'Move speed'), rollCostMul: L('هزینهٔ غلت', 'Roll cost'),
  flaskCount: L('فلاسک', 'Flasks'), flaskHeal: L('درمان فلاسک', 'Flask heal'),
  relicSlots: L('اسلات یادگار', 'Relic slots'), poise: L('تعادل', 'Poise'),
  defense: L('دفاع', 'Defense'), damageMul: L('آسیب', 'Damage'),
  physicalDamageMul: L('آسیب فیزیکی', 'Physical damage'),
  holyDamageMul: L('آسیب مقدس', 'Holy damage'),
  abyssalDamageMul: L('آسیب مغاکی', 'Abyssal damage'),
  fireDamageMul: L('آسیب آتش', 'Fire damage'),
  frostDamageMul: L('آسیب سرما', 'Frost damage'),
  curseDamageMul: L('آسیب نفرین', 'Curse damage'),
  critChance: L('ضربهٔ بحرانی', 'Crit chance'), critMul: L('ضریب بحرانی', 'Crit multiplier'),
  counterMul: L('ضدحمله', 'Counter'), parryWindow: L('پنجرهٔ دفع', 'Parry window'),
  soulsGainMul: L('روح دریافتی', 'Souls gained'),
  bleedBuildup: L('خون‌ریزی', 'Bleed'), frostBuildup: L('سرمازدگی', 'Frostbite'),
  burnBuildup: L('سوختگی', 'Burn'), curseBuildup: L('نفرین', 'Curse'),
  corruptionBuildup: L('فساد', 'Corruption'),
  statusResist: L('مقاومت وضعیت', 'Status resist'),
};
const PCT_KEYS = new Set(['moveSpeedMul', 'rollCostMul', 'defense', 'damageMul',
  'physicalDamageMul', 'holyDamageMul', 'abyssalDamageMul', 'fireDamageMul',
  'frostDamageMul', 'curseDamageMul', 'critChance', 'soulsGainMul', 'statusResist']);
export function formatEffect(key, value, lang = 'fa') {
  const label = EFFECT_LABELS[key]?.[lang] || key;
  const v = num(value);
  const sign = v > 0 ? '+' : '';
  const amount = PCT_KEYS.has(key) ? `${sign}${Math.round(v * 100)}%`
    : `${sign}${Math.round(v * 100) / 100}`;
  return `${label} ${amount}`;
}
export const formatEffects = (effects, lang = 'fa') =>
  Object.entries(obj(effects)).filter(([, v]) => num(v) !== 0)
    .map(([k, v]) => formatEffect(k, v, lang));
// Stance resolution: 'auto' follows morality; explicit stance wins.
export const resolveStance = (stance, morality) =>
  STANCES[stance] ? stance : stanceFor(morality);
export const stanceEffects = (stance, morality) =>
  ({ ...STANCES[resolveStance(stance, morality)].effects });
// Gems: which gem a material becomes, and a readable socket summary.
export const gemForItem = itemId =>
  Object.values(GEMS).find(g => g.fromItem === itemId) || null;
export function socketSummary(sockets = {}, weaponId, upgradeLevel = 0) {
  const cap = socketsForUpgrade(upgradeLevel);
  const filled = arr(obj(sockets)[weaponId]).filter(g => GEMS[g]);
  return { cap, filled, empty: Math.max(0, cap - filled.length),
    effects: socketEffects(sockets, weaponId),
    unlockAt: cap ? null : 2, nextUnlockAt: cap === 1 ? 4 : null };
}
// Region drops: full kill roll = enemy lootFor() + region signature material.
export function rollDrops(enemyType, regionId, rng = Math.random) {
  const loot = lootFor(enemyType) || { souls: { min: 0, max: 0 }, drops: [] };
  const items = [];
  for (const d of arr(loot.drops)) {
    if (rng() < d.chance) {
      const count = d.min + Math.floor(rng() * (d.max - d.min + 1));
      items.push({ item: d.item, count: clamp(count, d.min, d.max) });
    }
  }
  const rd = REGION_MATERIAL_DROPS[regionId];
  if (rd && rng() < rd.chance) {
    const count = clamp(rd.min + Math.floor(rng() * (rd.max - rd.min + 1)),
      rd.min, rd.max);
    const ex = items.find(i => i.item === rd.item);
    if (ex) ex.count += count; else items.push({ item: rd.item, count });
  }
  const souls = loot.souls.min +
    Math.floor(rng() * Math.max(1, loot.souls.max - loot.souls.min + 1));
  return { souls: clamp(souls, loot.souls.min, loot.souls.max), items };
}
export const regionDropTable = () => REGION_ORDER.map(region => ({
  region, ...REGION_MATERIAL_DROPS[region] }));

// Challenge / daily active state (extras.challengeMods). The menu tracker
// snapshots baselines at start; evaluateChallengeRun diffs live counters.
export function validateChallengeMods(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const mods = uniq(arr(raw.mods).filter(id => DAILY_MODIFIERS[id])).slice(0, 4);
  const challenge = CHALLENGE_BY_ID[raw.challenge] ? raw.challenge : null;
  // world/level.js challenge modifiers ride in the same object:
  const world = { noHeal: !!raw.noHeal, noHit: !!raw.noHit,
    enraged: !!raw.enraged, ngPlus: !!raw.ngPlus,
    weaponLock: typeof raw.weaponLock === 'string' && WEAPONS[raw.weaponLock]
      ? raw.weaponLock : null,
    timer: clamp(num(raw.timer), 0, 3600) };
  if (!challenge && !mods.length && !world.noHeal && !world.noHit &&
      !world.enraged && !world.ngPlus &&
      !world.weaponLock && !world.timer) return null;
  return { challenge, ...world,
    region: REGION_ORDER.includes(raw.region) ? raw.region : null,
    mods,
    daily: /^\d{4}-\d{2}-\d{2}$/.test(raw.daily || '') ? raw.daily : null,
    startedPlayTime: clamp(num(raw.startedPlayTime), 0, 1e7),
    baseline: { kills: clamp(int(obj(raw.baseline).kills), 0, 999999),
      deaths: clamp(int(obj(raw.baseline).deaths), 0, 99999),
      damageTaken: clamp(num(obj(raw.baseline).damageTaken), 0, 1e9),
      flasksUsed: clamp(int(obj(raw.baseline).flasksUsed), 0, 99999) },
    prevWeapon: WEAPONS[raw.prevWeapon] ? raw.prevWeapon : null,
    current: { damageTaken: clamp(num(obj(raw.current).damageTaken), 0, 1e9),
      flasksUsed: clamp(int(obj(raw.current).flasksUsed), 0, 99999),
      weaponsUsed: uniq(arr(obj(raw.current).weaponsUsed)
        .filter(id => WEAPONS[id])).slice(0, 8) } };
}
export function challengeStart(challengeId, { region = null, mods = [],
    daily = null, playTime = 0, baseline = {}, worldMods = {},
    prevWeapon = null } = {}) {
  if (!CHALLENGE_BY_ID[challengeId]) return { ok: false, reason: 'unknown-challenge' };
  if (daily && !REGION_ORDER.includes(region))
    return { ok: false, reason: 'daily-region-required' };
  return { ok: true, challengeMods: validateChallengeMods({
    challenge: challengeId, region, mods, daily, ...obj(worldMods),
    prevWeapon, startedPlayTime: playTime, baseline }) };
}
// audit4 #1/#2: the ONLY completion path. ev = {type, region, boss, date};
// current = cumulative counters (see evaluateChallengeRun). The objective
// event must match, in the challenge region when one is set (daily always
// sets it), on the daily date when dated; then rules are judged. Anything
// else is {ok:false, met:false} and pays nothing — no claim without it.
export function evaluateChallengeEvent(challengeMods, ev = {}, current = {}) {
  const cm = validateChallengeMods(challengeMods);
  if (!cm?.challenge) return { ok: false, met: false, reason: 'no-active-challenge' };
  const objective = challengeObjective(cm.challenge);
  const type = obj(ev).type;
  const typeOk = type === objective?.event ||
    (objective?.event === 'arena_wave_cleared' && type === 'arena_completed') ||
    (objective?.event === 'run_completed' && type === 'region_completed' &&
      obj(ev).region === 'abyss' && obj(ev).final === true);
  if (!typeOk) return { ok: false, met: false, reason: 'objective-not-met',
    objective, challenge: cm.challenge };
  if (cm.region && obj(ev).region && obj(ev).region !== cm.region)
    return { ok: false, met: false, reason: 'wrong-region',
      needRegion: cm.region, gotRegion: obj(ev).region,
      objective, challenge: cm.challenge };
  if (cm.daily && obj(ev).date && obj(ev).date !== cm.daily)
    return { ok: false, met: false, reason: 'daily-expired',
      objective, challenge: cm.challenge };
  const r = evaluateChallengeRun(cm, current);
  return { ...r, met: true, reason: r.ok ? null : 'rules-failed',
    objective, event: { type, region: obj(ev).region || null,
      boss: obj(ev).boss || null } };
}
// current: {kills,deaths,damageTaken,flasksUsed,rankScore,weapon,
// equippedRelics,playTime} cumulative counters; returns evaluateChallenge
// result over the deltas since start.
export function evaluateChallengeRun(challengeMods, current = {}) {
  const cm = validateChallengeMods(challengeMods);
  if (!cm?.challenge) return { ok: false, reason: 'no-active-challenge' };
  const b = cm.baseline, c = obj(current);
  const run = {
    kills: Math.max(0, int(c.kills) - b.kills),
    deaths: Math.max(0, int(c.deaths) - b.deaths),
    damageTaken: Math.max(0, num(c.damageTaken) - b.damageTaken),
    flasksUsed: Math.max(0, int(c.flasksUsed) - b.flasksUsed),
    time: Math.max(0, num(c.playTime) - cm.startedPlayTime),
    rankScore: num(c.rankScore), weapon: c.weapon,
    weaponsUsed: arr(c.weaponsUsed).length ? arr(c.weaponsUsed)
      : arr(cm.current?.weaponsUsed),
    equippedRelics: arr(c.equippedRelics) };
  return { ...evaluateChallenge(cm.challenge, run), run, challenge: cm.challenge,
    daily: cm.daily, mods: cm.mods };
}
// Daily best: lower time wins; returns updated map + whether it improved.
export function recordDailyBest(dailyBest = {}, date, seconds) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date || '') || !(num(seconds) > 0))
    return { dailyBest: { ...obj(dailyBest) }, improved: false };
  const prev = num(obj(dailyBest)[date], Infinity);
  const improved = num(seconds) < prev;
  return { dailyBest: { ...obj(dailyBest),
      [date]: improved ? num(seconds) : prev }, improved };
}

// Arena state machine (extras.arena). Menu spawns arenaWave(wave) enemies;
// clearing a wave pays arenaReward and advances; wave 10 clear = champion.
// Phase machine (audit4 #6): fighting -> intermission (nextWaveAt is a
// PLAY-time deadline, so pause/menu freezes it — no setTimeout) ->
// spawning -> fighting. phase/region/nextWaveAt persist (validateExtras)
// so a reload restores or cleanly cancels the run (audit4 #7).
export const ARENA_INTERMISSION = 1.3;
export function arenaStart(playTime = 0, region = null, opts = {}) {
  return { active: true, wave: 1, phase: 'spawning',
    region: REGION_ORDER.includes(region) ? region : null,
    nextWaveAt: 0, startedPlayTime: num(playTime),
    ghost: [], ghostBest: [], seed: int(opts.seed) || dailySeed().seed,
    endless: !!opts.endless, clears: int(opts.clears) };
}
export function arenaWaveCleared(arena = {}, playTime = 0, opts = {}) {
  const wave = Math.max(1, int(arena.wave));
  const reward = arenaReward(wave, { clears: arena.clears,
    ng: opts.ng, firstClear: !!opts.firstClear });
  const done = wave >= ARENA_WAVES.length && !arena.endless;
  const elapsed = Math.max(0, num(playTime) - num(arena.startedPlayTime));
  return { reward, clearedWave: wave, done,
    arena: { ...obj(arena), active: !done, wave: done ? wave : wave + 1,
      phase: done ? 'done' : 'intermission',
      nextWaveAt: done ? 0 : num(playTime) + ARENA_INTERMISSION,
      ghostBest: done && arr(arena.ghost).length ? arr(arena.ghost).slice(-900)
        : arr(arena.ghostBest) },
    elapsed, nextWave: done ? null : arenaWave(wave + 1, arena.seed, opts.ng),
    modifier: arenaModifier(wave + 1) };
}
export const arenaAbort = (arena = {}) =>
  ({ ...obj(arena), active: false, wave: 0, phase: 'idle', nextWaveAt: 0 });
// Intermission elapsed? Returns {ready, arena} — caller spawns arena.wave
// and flips phase to 'fighting' once enemies exist.
export function arenaAdvance(arena = {}, playTime = 0) {
  const a = obj(arena);
  if (!a.active || a.phase !== 'intermission') return { ready: false, arena: a };
  if (num(playTime) < num(a.nextWaveAt)) return { ready: false, arena: a };
  return { ready: true, arena: { ...a, phase: 'spawning', nextWaveAt: 0 } };
}
// Ghost samples are capped/pruned so a long arena run cannot bloat the save.
export function pruneGhost(ghost = [], maxSamples = 900) {
  const g = arr(ghost).filter(s => s && Number.isFinite(+s.t));
  if (g.length <= maxSamples) return g;
  const step = Math.ceil(g.length / maxSamples);
  return g.filter((_, i) => i % step === 0 || i === g.length - 1);
}
export function validateGhost(raw) {
  return pruneGhost(arr(raw).slice(0, 4000).map(s => ({
    t: clamp(num(obj(s).t), 0, 1e7),
    x: clamp(Math.round(num(obj(s).x)), -1000, 20000),
    y: clamp(Math.round(num(obj(s).y)), -1000, 2000) })), 900);
}

// Boss replay (menu calls window.WD?.bossReplay?.(id, mods) defensively;
// this is the persisted record + modifier catalogue).
export const BOSS_REPLAY_MODS = {
  no_hit: { name: L('بدون آسیب', 'No Hit'), desc: L('یک ضربه، پایان تلاش.', 'One hit ends the attempt.'), soulsMul: 2 },
  no_flask: { name: L('بدون فلاسک', 'No Flask'), desc: L('فلاسک‌ها قفل‌اند.', 'Flasks are locked.'), soulsMul: 1.5 },
  enraged: { name: L('خشمگین', 'Enraged'), desc: L('باس سریع‌تر و سخت‌تر می‌زند.', 'The boss is faster and hits harder.'), soulsMul: 1.8, bossDamageMul: 1.3, bossSpeedMul: 1.2 },
  fists: { name: L('مشت خالی', 'Bare Fists'), desc: L('بدون سلاح.', 'No weapon.'), soulsMul: 2.5 },
  ng_plus: { name: L('چرخهٔ بالاتر', 'Higher Cycle'), desc: L('جان و آسیب باس مثل NG+ بالاتر.', 'Boss HP/damage as a higher NG+ cycle.'), soulsMul: 1.6, bossHpMul: 1.4 },
};
export function bossReplayRecord(bossReplay = {}, bossId, seconds, mods = []) {
  if (!BOSS_IDS.includes(bossId)) return { ok: false, reason: 'unknown-boss' };
  const br = validateExtras({ bossReplay }).bossReplay;
  const cleanMods = uniq(arr(mods).filter(id => BOSS_REPLAY_MODS[id]));
  const prevBest = br.best[bossId];
  const improved = num(seconds) > 0 && (!prevBest || num(seconds) < prevBest);
  const soulsMul = cleanMods.reduce((m, id) => m * BOSS_REPLAY_MODS[id].soulsMul, 1);
  // Anti-farm: repeat wins on the same boss pay diminishing souls
  // (300 -> 200 -> 150 -> 120 -> ... floor 20% of base). Best-time and
  // mod multipliers still apply on top of the diminished base.
  const priorWins = int(obj(br.wins)[bossId]);
  const farmMul = Math.max(0.2, 1 / (1 + 0.5 * priorWins));
  return { ok: true, improved, priorWins, farmMul,
    reward: { souls: Math.round(300 * soulsMul * farmMul) },
    bossReplay: { ...br, bossId: null,
      unlocked: uniq([...br.unlocked, bossId]),
      best: improved ? { ...br.best, [bossId]: num(seconds) } : br.best,
      attempts: br.attempts,
      wins: { ...obj(br.wins), [bossId]: priorWins + 1 },
      lastMods: cleanMods } };
}

// Speedrun timer (extras.speedrun): run timer + per-region splits, driven
// by G.playTime so pause/menu time never counts.
export const formatTime = seconds => {
  const t = Math.max(0, num(seconds));
  const m = Math.floor(t / 60), s = Math.floor(t % 60),
    cs = Math.floor((t % 1) * 100);
  return `${m}:${String(s).padStart(2, '0')}.${String(cs).padStart(2, '0')}`;
};
export function speedrunStart(speedrun = {}, playTime = 0) {
  return { ...obj(speedrun), running: true, finished: false,
    startPlayTime: num(playTime), elapsed: 0, splits: {} };
}
export const speedrunElapsed = (speedrun = {}, playTime = 0) =>
  speedrun.running ? Math.max(0, num(playTime) - num(speedrun.startPlayTime))
    : num(speedrun.elapsed);
// Record leaving a region. Returns updated state + split delta vs best.
export function speedrunSplit(speedrun = {}, regionId, playTime = 0) {
  const sr = { ...obj(speedrun), splits: { ...obj(speedrun.splits) } };
  if (!sr.running || !REGION_ORDER.includes(regionId) || sr.splits[regionId])
    return { speedrun: sr, split: null };
  const at = speedrunElapsed(sr, playTime);
  sr.splits[regionId] = at;
  const best = num(obj(sr.best)[regionId], 0);
  return { speedrun: sr, split: { region: regionId, time: at,
    delta: best ? +(at - best).toFixed(2) : null, gold: !!best && at < best } };
}
export function speedrunFinish(speedrun = {}, playTime = 0) {
  const sr = { ...obj(speedrun), splits: { ...obj(speedrun.splits) },
    best: { ...obj(speedrun.best) } };
  const total = speedrunElapsed(sr, playTime);
  sr.running = false; sr.finished = true; sr.elapsed = total;
  let improved = false;
  for (const [region, t] of Object.entries(sr.splits))
    if (!sr.best[region] || t < sr.best[region]) { sr.best[region] = t; improved = true; }
  if (!sr.bestTotal || total < sr.bestTotal) { sr.bestTotal = total; improved = true; }
  return { speedrun: sr, total, improved };
}

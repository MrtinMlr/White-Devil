// DifficultyManager (audit3 #8) + NG+ scaling (audit3 #7). Pure module:
// every consumer (level spawn, enemies, boss, player damage) reads the same
// profile so the settings value can never be decorative again.
// Settings shape: G.S.difficulty 0=story 1=normal 2=hard 3=nightmare
// (state.js clamps; nightmare was dead data in extras.js until v8.3).
// v8.3 balance (audit9): Normal enemy damage x0.8 — the old x1.0 with
// authored hit values made frostfall a wall for first-time players.
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const num = (v, d) => (Number.isFinite(+v) ? +v : d);

export const DIFFICULTIES = [
  { id: 0, key: 'story', name: { fa: 'داستان', en: 'Story' },
    enemyHpMul: 0.75, enemyDamageMul: 0.52, bossHpMul: 0.8, bossDamageMul: 0.7,
    playerDamageTakenMul: 0.7, soulsMul: 1.1, aggressionMul: 0.8,
    telegraphMul: 1.25, cooldownMul: 1.3, flaskHealMul: 1.2 },
  { id: 1, key: 'normal', name: { fa: 'معمولی', en: 'Normal' },
    enemyHpMul: 1, enemyDamageMul: 0.8, bossHpMul: 1, bossDamageMul: 1,
    playerDamageTakenMul: 1, soulsMul: 1, aggressionMul: 1,
    telegraphMul: 1, cooldownMul: 1, flaskHealMul: 1 },
  { id: 2, key: 'hard', name: { fa: 'سخت', en: 'Hard' },
    enemyHpMul: 1.3, enemyDamageMul: 1.08, bossHpMul: 1.35, bossDamageMul: 1.4,
    playerDamageTakenMul: 1.35, soulsMul: 1.25, aggressionMul: 1.25,
    telegraphMul: 0.85, cooldownMul: 0.75, flaskHealMul: 0.9 },
  { id: 3, key: 'nightmare', name: { fa: 'کابوس', en: 'Nightmare' },
    enemyHpMul: 1.55, enemyDamageMul: 1.45, bossHpMul: 1.6,
    bossDamageMul: 1.7, playerDamageTakenMul: 1.5, soulsMul: 1.45,
    aggressionMul: 1.4, telegraphMul: 0.72, cooldownMul: 0.62,
    flaskHealMul: 0.8 },
];
export const normalizeDifficulty = v =>
  clamp(Math.round(num(v?.difficulty ?? v, 1)), 0, DIFFICULTIES.length - 1);
export function difficultyProfile(settingsOrLevel) {
  return DIFFICULTIES[normalizeDifficulty(settingsOrLevel)];
}
// NG+ cycle scaling, stacked on difficulty. Cycle 0 = first run.
export function ngPlusProfile(cycle) {
  const n = clamp(Math.round(num(cycle, 0)), 0, 9);
  return { cycle: n, enemyHpMul: 1 + n * 0.35, enemyDamageMul: 1 + n * 0.18,
    bossHpMul: 1 + n * 0.4, bossDamageMul: 1 + n * 0.2,
    soulsMul: 1 + n * 0.3,
    // v8.3 (audit9 #46): the advertised NG+ content, actually consumed —
    // level.js spawns redPhantoms invaders per region, extras.merchantStock
    // adds the risk-relic tier, menu arena runs NG waves. extras
    // .ngPlusScaling mirrors these flags for its pure-logic consumers.
    newContent: n >= 1 ? ['risk_relics', 'arena_ng', 'red_phantoms'] : [],
    redPhantoms: n >= 1 ? Math.min(3, n) : 0,
    relicSlotsBonus: n >= 1 ? 1 : 0 };
}
// Combined multipliers a spawn/damage site should actually use.
export function scalingFor(settingsOrLevel, progress) {
  const d = difficultyProfile(settingsOrLevel);
  const ng = ngPlusProfile(progress?.ngPlus ?? progress ?? 0);
  return {
    difficulty: d.id, ngPlus: ng.cycle,
    enemyHpMul: d.enemyHpMul * ng.enemyHpMul,
    enemyDamageMul: d.enemyDamageMul * ng.enemyDamageMul,
    bossHpMul: d.bossHpMul * ng.bossHpMul,
    bossDamageMul: d.bossDamageMul * ng.bossDamageMul,
    playerDamageTakenMul: d.playerDamageTakenMul,
    soulsMul: d.soulsMul * ng.soulsMul,
    aggressionMul: d.aggressionMul, telegraphMul: d.telegraphMul,
    cooldownMul: d.cooldownMul, flaskHealMul: d.flaskHealMul,
    newContent: ng.newContent, redPhantoms: ng.redPhantoms,
    relicSlotsBonus: ng.relicSlotsBonus,
  };
}
export const scaleEnemyHp = (hp, settings, progress) =>
  Math.max(1, Math.round(hp * scalingFor(settings, progress).enemyHpMul));
export const scaleBossHp = (hp, settings, progress) =>
  Math.max(1, Math.round(hp * scalingFor(settings, progress).bossHpMul));
export const scaleEnemyDamage = (dmg, settings, progress) =>
  Math.max(1, Math.round(dmg * scalingFor(settings, progress).enemyDamageMul));
export const scaleBossDamage = (dmg, settings, progress) =>
  Math.max(1, Math.round(dmg * scalingFor(settings, progress).bossDamageMul));
export const scaleSouls = (souls, settings, progress) =>
  Math.max(0, Math.round(souls * scalingFor(settings, progress).soulsMul));
// Manager facade for callers that prefer an object (menu/settings wiring).
export const DifficultyManager = {
  profile: difficultyProfile, scaling: scalingFor,
  set(settings, level) { settings.difficulty = normalizeDifficulty(level);
    return difficultyProfile(settings); },
  describe(settings, lang = 'fa') {
    const d = difficultyProfile(settings);
    return { id: d.id, key: d.key, name: d.name[lang] || d.name.en }; },
};

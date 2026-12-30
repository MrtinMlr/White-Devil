// v7 integration layer: the one place live gameplay events (kill / hit /
// parry / death / quest progress) feed the pure systems — quests.js,
// extras.js (achievements, mastery, focus, rank, death stats). Player,
// loop and menu call these; nothing here imports them back.
import { G, P } from '../core/state.js';
import { toast } from '../ui/hud.js';
import { sfx } from '../audio.js';
import { handleQuestEvent, pollQuests, QUEST_BY_ID } from './quests.js';
import { validateExtras, statsSnapshot, evaluateAchievements,
  ACHIEVEMENT_BY_ID, gainFocus, decayFocus, gainMastery, masteryXpGain,
  rankEventScore, decayRank, FOCUS_MAX, recordDeath, recordEcho,
  evaluateChallengeEvent, dailySeed, recordDailyBest, CHALLENGE_BY_ID,
  dailyModifierEffects, formatTime, achievementReward,
  completionBreakdown } from './extras.js';
import { RELICS, ITEMS, grantItem } from './progression.js';
import { saveProgress, saveMeta } from './save.js';

export const extras = () => {
  const pr = G.progress;
  if (!pr) return validateExtras(null);
  if (!pr.extras || !pr.extras.counters) pr.extras = validateExtras(pr.extras);
  return pr.extras;
};
export const focusMax = () => FOCUS_MAX + (extras().focusMaxBonus || 0);
const fa = () => G.lang === 'fa';
const questName = id => QUEST_BY_ID[id]?.title?.[G.lang] ||
  QUEST_BY_ID[id]?.name?.[G.lang] || id;

function announce(results) {
  for (const r of results || []) {
    if (r.result === 'ready') {
      toast((fa() ? 'مأموریت آمادهٔ تحویل: ' : 'Quest ready to claim: ') +
        questName(r.questId));
      sfx.sting?.(); }
    else if (r.result === 'stage')
      toast((fa() ? 'مأموریت پیش رفت: ' : 'Quest updated: ') +
        questName(r.questId));
  }
  return results;
}
// Every quest-relevant gameplay event goes through here (collect / shrine /
// reach / kill / boss / talk / choice) so toasts + poll never drift apart.
export function questEvent(ev) {
  if (!G.progress) return [];
  const out = announce(handleQuestEvent(G.progress, ev));
  announce(pollQuests(G.progress, { region: G.region, x: P.x }));
  return out;
}
export function questPoll() {
  if (!G.progress) return [];
  return announce(pollQuests(G.progress, { region: G.region, x: P.x }));
}

// Achievements: evaluate against a live snapshot; toast each new unlock.
// Snapshot needs current souls/morality, which live on P until save.
export function checkAchievements() {
  const pr = G.progress; if (!pr) return [];
  const ex = extras();
  // completionPct feeds the completionist achievement (was never fed).
  const completionPct = completionBreakdown(
    { ...pr, souls: P.souls }, ex).pct;
  const snap = statsSnapshot({ ...pr, souls: P.souls, mor: P.mor,
    deaths: G.deaths || 0, time: G.playTime || 0 }, ex,
    { ...ex.counters, completionPct });
  const fresh = evaluateAchievements(snap, ex.achievements);
  for (const id of fresh) {
    ex.achievements.push(id);
    // v8.3 (audit9 #77): achievements pay, exactly once at unlock.
    const reward = achievementReward(id, ex.achievements.length);
    if (reward.souls) P.souls += reward.souls;
    let extra = reward.souls ? ` +${reward.souls}` : '';
    if (reward.relic && RELICS[reward.relic] &&
        !pr.relicsOwned.includes(reward.relic)) {
      pr.relicsOwned.push(reward.relic);
      extra += ' · ' + RELICS[reward.relic].name[G.lang];
    }
    if (reward.title) { ex.title = reward.title;
      extra += fa() ? ' · لقب: شیطان سپید' : ' · Title: White Devil'; }
    toast((fa() ? 'دستاورد: ' : 'Achievement: ') +
      (ACHIEVEMENT_BY_ID[id]?.name[G.lang] || id) + extra);
    sfx.sting?.();
  }
  if (fresh.length) saveMeta(pr); // cross-slot meta profile
  return fresh;
}

function rankFeed(event, moveId) {
  G.rank = rankEventScore(G.rank || { score: 0, recent: [] }, event, moveId);
  const ex = extras();
  if (G.rank.score > ex.bestRankScore) ex.bestRankScore = G.rank.score;
}
const dailyFx = () =>
  dailyModifierEffects(extras().challengeMods?.mods || []);
const gainFocusDaily = (focus, event) => {
  const before = focus, after = gainFocus(focus, event);
  return before + (after - before) * dailyFx().focusGainMul; // silent_bells
};
export function combatHit(enemyType, moveId = 'hit') {
  const ex = extras();
  // fists_only audit trail: every weapon that lands a hit (event-based).
  const cm = ex.challengeMods;
  if (cm?.challenge) { cm.current = cm.current || {};
    cm.current.weaponsUsed = [...new Set([...(cm.current.weaponsUsed || []),
      G.progress?.weapon || 'longsword'])]; }
  ex.focus = Math.min(focusMax(), gainFocusDaily(ex.focus, 'hit'));
  ex.mastery = gainMastery(ex.mastery, G.progress?.weapon || 'longsword',
    masteryXpGain('hit', enemyType)).mastery;
  rankFeed('hit', moveId);
}
export function combatKill(enemyType, { boss = false } = {}) {
  const ex = extras();
  ex.counters.kills++;
  ex.focus = Math.min(focusMax(), gainFocusDaily(ex.focus, 'kill'));
  ex.mastery = gainMastery(ex.mastery, G.progress?.weapon || 'longsword',
    masteryXpGain('kill', enemyType)).mastery;
  rankFeed(boss ? 'finisher' : 'kill', boss ? 'bossKill' : 'kill');
  checkAchievements();
}
export function combatParry() {
  const ex = extras();
  ex.counters.parries++;
  ex.focus = Math.min(focusMax(), gainFocusDaily(ex.focus, 'parry'));
  rankFeed('parry', 'parry');
  checkAchievements();
}
// audit4 #10: damage/flask tracking is EVENT-fed (actual HP lost after
// block/armor, flask actually drunk) — never HP polling, so a heal
// between polls can no longer mask a hit.
export function combatHurt(amount = 0) {
  const ex = extras();
  if (!ex.challengeMods) ex.challengeMods = {};
  const cm = ex.challengeMods;
  { cm.current = cm.current || {};
    cm.current.damageTaken = (cm.current.damageTaken || 0) +
      Math.max(0, +amount || 0); }
  ex.focus = Math.min(focusMax(), gainFocusDaily(ex.focus, 'hurt'));
  G.rank = { score: (G.rank?.score || 0) * 0.55, recent: [] };
}
export function flaskUsed() {
  const ex = extras();
  if (!ex.challengeMods) ex.challengeMods = {};
  const cm = ex.challengeMods;
  { cm.current = cm.current || {};
    cm.current.flasksUsed = (cm.current.flasksUsed || 0) + 1; }
  rankFeed('flask', 'flask');
}
// audit4 #1/#2: objective events complete challenges. Emitters:
// player.js boss_killed, level.js region_completed (gate exit),
// menu.js arena_wave_cleared/arena_completed, menu showEnding
// run_completed. No event -> no reward, whatever the counters say.
export function challengeEvent(ev) {
  const pr = G.progress; if (!pr) return null;
  const ex = extras(), cm = ex.challengeMods;
  if (!cm?.challenge) return null;
  const r = evaluateChallengeEvent(cm,
    { date: dailySeed().key, region: G.region, ...ev },
    { kills: ex.counters.kills, deaths: G.deaths || 0,
      damageTaken: cm.current?.damageTaken || 0,
      flasksUsed: cm.current?.flasksUsed || 0,
      rankScore: G.rank?.score || 0, weapon: pr.weapon,
      weaponsUsed: cm.current?.weaponsUsed || [],
      equippedRelics: pr.relics || [], playTime: G.playTime || 0 });
  const name = CHALLENGE_BY_ID[cm.challenge]?.name[G.lang] || cm.challenge;
  if (!r.met) {
    if (r.reason === 'wrong-region')
      toast((fa() ? 'چالش این منطقه نیست: ' : 'Challenge region is ') +
        r.needRegion);
    else if (r.reason === 'daily-expired') {
      ex.challengeMods = null; restoreChallengeWeapon(ex, cm);
      toast(fa() ? 'چالش روزانه منقضی شد' : 'Daily challenge expired');
      saveProgress(); }
    return r;
  }
  // Objective reached: the attempt ends here, win or lose.
  ex.challengeMods = null; restoreChallengeWeapon(ex, cm);
  if (!r.ok) {
    toast((fa() ? 'چالش شکست خورد: ' : 'Challenge failed: ') + name +
      ' (' + (r.failed || []).join(', ') + ')');
    saveProgress(); return r;
  }
  const reward = r.reward || {};
  if (reward.souls) P.souls += reward.souls;
  if (reward.relic && RELICS[reward.relic] &&
      !pr.relicsOwned.includes(reward.relic)) {
    pr.relicsOwned.push(reward.relic);
    toast('◆ ' + RELICS[reward.relic].name[G.lang]); }
  if (reward.item && ITEMS[reward.item])
    { const g = grantItem(pr, reward.item, 1, { overflowSouls: true });
      P.souls += g.soulsDelta; }
  if (!ex.challengesDone.includes(cm.challenge))
    ex.challengesDone.push(cm.challenge);
  ex.challengeWins = ex.challengeWins || {};
  ex.challengeWins[cm.challenge] = (ex.challengeWins[cm.challenge] || 0) + 1;
  ex.counters.challengeWins = (ex.counters.challengeWins || 0) + 1;
  if (cm.daily) {
    const elapsed = Math.max(1, (G.playTime || 0) - cm.startedPlayTime);
    ex.dailyBest = recordDailyBest(ex.dailyBest, cm.daily, elapsed).dailyBest;
    toast((fa() ? 'چالش روزانه تمام شد! ' : 'Daily complete! ') +
      formatTime(elapsed));
  } else toast((fa() ? 'چالش تمام شد: ' : 'Challenge complete: ') + name +
    (reward.souls ? ` · +${reward.souls}` : ''));
  checkAchievements(); saveProgress();
  return r;
}
function restoreChallengeWeapon(ex, cm) {
  if (cm.prevWeapon && G.progress?.weapon === 'none')
    G.progress.weapon = cm.prevWeapon;
}
// Per-frame extras tick (play state): focus/rank decay out of combat.
export function tickExtras(dt) {
  if (!G.progress) return;
  const ex = extras(), inCombat = G.combatT > 0;
  ex.focus = decayFocus(ex.focus, dt, inCombat);
  if (G.rank) G.rank = { ...G.rank,
    score: decayRank(G.rank.score, dt, inCombat) };
}
export function recordPlayerDeath(cause = 'unknown', bossId = null) {
  const ex = extras();
  ex.deathStats = recordDeath(ex.deathStats, { region: G.region, cause,
    bossId, soulsLost: P.souls,
    survivalTime: Math.max(0, (G.playTime || 0) - (G._lifeStart || 0)) });
  checkAchievements();
}
export function recordEchoOutcome(recovered) {
  const ex = extras();
  ex.deathStats = recordEcho(ex.deathStats, recovered);
  if (recovered) ex.counters.echoesRecovered++;
}

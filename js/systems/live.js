// v7 integration layer: the one place live gameplay events (kill / hit /
// parry / death / quest progress) feed the pure systems — quests.js,
// extras.js (achievements, mastery, focus, rank, death stats). Player,
// loop and menu call these; nothing here imports them back.
import { G, P } from '../core/state.js';
import { toast } from '../ui/hud.js';
import { handleQuestEvent, pollQuests, QUEST_BY_ID } from './quests.js';
import { validateExtras, statsSnapshot, evaluateAchievements,
  ACHIEVEMENT_BY_ID, gainFocus, decayFocus, gainMastery, masteryXpGain,
  rankEventScore, decayRank, FOCUS_MAX, recordDeath, recordEcho } from './extras.js';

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
    if (r.result === 'ready')
      toast((fa() ? 'مأموریت آمادهٔ تحویل: ' : 'Quest ready to claim: ') +
        questName(r.questId));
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
  const snap = statsSnapshot({ ...pr, souls: P.souls, mor: P.mor,
    deaths: G.deaths || 0, time: G.playTime || 0 }, ex, ex.counters);
  const fresh = evaluateAchievements(snap, ex.achievements);
  for (const id of fresh) {
    ex.achievements.push(id);
    toast((fa() ? 'دستاورد: ' : 'Achievement: ') +
      (ACHIEVEMENT_BY_ID[id]?.name[G.lang] || id));
  }
  return fresh;
}

function rankFeed(event, moveId) {
  G.rank = rankEventScore(G.rank || { score: 0, recent: [] }, event, moveId);
  const ex = extras();
  if (G.rank.score > ex.bestRankScore) ex.bestRankScore = G.rank.score;
}
export function combatHit(enemyType, moveId = 'hit') {
  const ex = extras();
  ex.focus = Math.min(focusMax(), gainFocus(ex.focus, 'hit'));
  ex.mastery = gainMastery(ex.mastery, G.progress?.weapon || 'longsword',
    masteryXpGain('hit', enemyType)).mastery;
  rankFeed('hit', moveId);
}
export function combatKill(enemyType, { boss = false } = {}) {
  const ex = extras();
  ex.counters.kills++;
  ex.focus = Math.min(focusMax(), gainFocus(ex.focus, 'kill'));
  ex.mastery = gainMastery(ex.mastery, G.progress?.weapon || 'longsword',
    masteryXpGain('kill', enemyType)).mastery;
  rankFeed(boss ? 'finisher' : 'kill', boss ? 'bossKill' : 'kill');
  checkAchievements();
}
export function combatParry() {
  const ex = extras();
  ex.counters.parries++;
  ex.focus = Math.min(focusMax(), gainFocus(ex.focus, 'parry'));
  rankFeed('parry', 'parry');
  checkAchievements();
}
export function combatHurt() {
  const ex = extras();
  ex.focus = Math.min(focusMax(), gainFocus(ex.focus, 'hurt'));
  G.rank = { score: (G.rank?.score || 0) * 0.55, recent: [] };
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

// QuestManager (audit3 #3): start / update / complete / claim / fail with
// events. Pure progress-object logic (no DOM/state imports) so Node tests
// cover it; the game layer emits events and renders toasts.
//
// Progress shape (save-compatible):
//   progress.quests[id]     = stage number (legacy journal display;
//                             0/absent = not started, stages.length = ready)
//   progress.questState[id] = { status, stage, count, claimed, failedReason }
// status: 'active' | 'ready' (stages done, reward unclaimed) |
//         'claimed' | 'failed'
// Events (handleQuestEvent): {type:'reach',region,x} {type:'collect',item,
// count} {type:'kill',enemy} {type:'talk',npc} {type:'boss',boss}
// {type:'shrine',region} {type:'choice',decision} {type:'region',region}
// pollQuests(progress, ctx) re-checks state-based objectives (items held,
// bosses dead, decisions made, current region/x) so progress can never
// soft-lock if an event was missed.
import { QUESTS } from './narrative.js';
import { ITEMS } from './progression.js';

export const QUEST_BY_ID = Object.fromEntries(QUESTS.map(q => [q.id, q]));
const listeners = new Map();
export function onQuestEvent(fn) {
  listeners.set(fn, fn);
  return () => listeners.delete(fn);
}
function emit(type, quest, extra = {}) {
  const ev = { type, questId: quest?.id, quest, ...extra };
  for (const fn of listeners.keys()) { try { fn(ev); } catch (e) {} }
  return ev;
}
function ensure(progress) {
  progress.quests = progress.quests || {};
  progress.questState = progress.questState || {};
  return progress;
}
export function questStatus(progress, questId) {
  const q = QUEST_BY_ID[questId];
  if (!q || !progress) return null;
  const st = progress.questState?.[questId];
  if (st) return { ...st, quest: q,
    stageDef: q.stages[Math.min(st.stage, q.stages.length - 1)] || null };
  const legacy = progress.quests?.[questId] || 0; // pre-v7 save: stage only
  if (!legacy) return { status: 'available', stage: 0, count: 0, quest: q,
    stageDef: q.stages[0] };
  const stage = Math.min(legacy - 1, q.stages.length - 1);
  return { status: legacy > q.stages.length ? 'ready' : 'active',
    stage, count: 0, quest: q, stageDef: q.stages[stage] };
}
function sync(progress, questId, st) {
  ensure(progress);
  progress.questState[questId] = st;
  progress.quests[questId] = st.status === 'ready' || st.status === 'claimed'
    ? QUEST_BY_ID[questId].stages.length + (st.status === 'claimed' ? 1 : 0)
    : st.stage + 1;
}
export function startQuest(progress, questId) {
  const q = QUEST_BY_ID[questId];
  if (!progress || !q) return { ok: false, reason: 'unknown-quest' };
  const cur = questStatus(progress, questId);
  if (cur.status !== 'available')
    return { ok: false, reason: 'already-' + cur.status, status: cur };
  const st = { status: 'active', stage: 0, count: 0 };
  sync(progress, questId, st);
  emit('quest.started', q, { stage: 0 });
  return { ok: true, status: questStatus(progress, questId) };
}
function advance(progress, questId, st) {
  const q = QUEST_BY_ID[questId];
  st.stage += 1; st.count = 0;
  if (st.stage >= q.stages.length) {
    st.stage = q.stages.length - 1; st.status = 'ready';
    sync(progress, questId, st);
    emit('quest.ready', q, { reward: q.reward });
    return 'ready';
  }
  sync(progress, questId, st);
  emit('quest.stage', q, { stage: st.stage, stageDef: q.stages[st.stage] });
  return 'stage';
}
// Does this event satisfy the objective? Returns count delta or 'done'.
function matchObjective(obj, ev, progress) {
  if (!obj || !ev) return 0;
  switch (obj.type) {
    case 'reach': return (ev.type === 'reach' || ev.type === 'region') &&
      ev.region === obj.region && (obj.x === undefined || (ev.x ?? 1e9) >= obj.x)
      ? 'done' : 0;
    case 'collect': return ev.type === 'collect' && ev.item === obj.item
      ? (ev.count || 1) : 0;
    case 'kill': return ev.type === 'kill' &&
      (ev.enemy === obj.enemy || ev.type2 === obj.enemy) ? 1 : 0;
    case 'talk': return ev.type === 'talk' && ev.npc === obj.npc ? 'done' : 0;
    case 'boss': return ev.type === 'boss' && ev.boss === obj.boss ? 'done' : 0;
    case 'shrine': return ev.type === 'shrine' &&
      (!obj.region || ev.region === obj.region) ? 'done' : 0;
    case 'choice': return ev.type === 'choice' &&
      ev.decision === obj.decision ? 'done' : 0;
    default: return 0;
  }
}
export function handleQuestEvent(progress, ev) {
  if (!progress || !ev) return [];
  ensure(progress);
  const results = [];
  for (const q of QUESTS) {
    const cur = questStatus(progress, q.id);
    if (cur.status !== 'active') continue;
    const obj = q.stages[cur.stage]?.objective;
    const hit = matchObjective(obj, ev, progress);
    if (!hit) continue;
    const st = { status: 'active', stage: cur.stage, count: cur.count || 0 };
    if (hit === 'done' || (st.count += hit) >= (obj.count || 1)) {
      results.push({ questId: q.id, result: advance(progress, q.id, st) });
    } else {
      sync(progress, q.id, st);
      emit('quest.progress', q, { stage: st.stage, count: st.count,
        need: obj.count || 1 });
      results.push({ questId: q.id, result: 'progress', count: st.count });
    }
  }
  return results;
}
// State-based re-check: items held, bosses dead, decisions, position.
export function pollQuests(progress, ctx = {}) {
  if (!progress) return [];
  const out = [];
  let guard = 0;
  // loop: completing one stage may immediately satisfy the next
  while (guard++ < 24) {
    let moved = false;
    for (const q of QUESTS) {
      const cur = questStatus(progress, q.id);
      if (cur.status !== 'active') continue;
      const obj = q.stages[cur.stage]?.objective;
      if (!obj) continue;
      let done = false;
      if (obj.type === 'collect')
        done = (progress.items?.[obj.item] || 0) >= (obj.count || 1);
      else if (obj.type === 'boss')
        done = !!progress.bossesDead?.includes(obj.boss);
      else if (obj.type === 'choice')
        done = !!progress.decisions?.some(d => d.id === obj.decision);
      else if (obj.type === 'reach')
        done = ctx.region === obj.region &&
          (obj.x === undefined || (ctx.x ?? -1) >= obj.x);
      else if (obj.type === 'shrine')
        done = (progress.shrinesLit || []).some(s =>
          !obj.region || s.startsWith(obj.region + ':'));
      if (done) {
        const st = { status: 'active', stage: cur.stage, count: cur.count || 0 };
        out.push({ questId: q.id, result: advance(progress, q.id, st) });
        moved = true;
      }
    }
    if (!moved) break;
  }
  return out;
}
export function completeQuest(progress, questId) { // force-ready (debug/NPC)
  const cur = questStatus(progress, questId);
  if (!cur || cur.status !== 'active') return { ok: false, reason: cur?.status };
  const st = { status: 'ready', stage: QUEST_BY_ID[questId].stages.length - 1,
    count: 0 };
  sync(progress, questId, st);
  emit('quest.ready', QUEST_BY_ID[questId], { reward: QUEST_BY_ID[questId].reward });
  return { ok: true, status: questStatus(progress, questId) };
}
// Claim the reward exactly once. Souls: added to progress.souls unless
// opts.souls is passed, in which case caller adds result.soulsDelta to
// P.souls. Item granted into progress.items (stack-capped).
export function claimQuest(progress, questId, opts = {}) {
  const q = QUEST_BY_ID[questId];
  const cur = questStatus(progress, questId);
  if (!q || !cur) return { ok: false, reason: 'unknown-quest' };
  if (cur.status === 'claimed') return { ok: false, reason: 'already-claimed' };
  if (cur.status !== 'ready') return { ok: false, reason: 'not-ready', status: cur };
  const souls = q.reward?.souls || 0;
  let item = null;
  if (q.reward?.item && ITEMS[q.reward.item]) {
    item = q.reward.item;
    progress.items = progress.items || {};
    progress.items[item] = Math.min(ITEMS[item].stack,
      (progress.items[item] || 0) + 1);
  }
  if (opts.souls === undefined && Number.isFinite(progress.souls))
    progress.souls += souls;
  // trust + faction payoff (audit3 #16): giver trusts you more
  progress.npcTrust = progress.npcTrust || {};
  progress.npcTrust[q.giver] = Math.min(100,
    (progress.npcTrust[q.giver] || 0) + 15);
  sync(progress, questId, { status: 'claimed',
    stage: q.stages.length - 1, count: 0, claimed: true });
  emit('quest.claimed', q, { souls, item });
  return { ok: true, souls, soulsDelta: souls, item, reward: q.reward };
}
export function failQuest(progress, questId, reason = 'failed') {
  const cur = questStatus(progress, questId);
  if (!cur || cur.status === 'claimed' || cur.status === 'failed' ||
      cur.status === 'available') return { ok: false, reason: cur?.status };
  sync(progress, questId, { status: 'failed', stage: cur.stage,
    count: cur.count || 0, failedReason: String(reason) });
  emit('quest.failed', QUEST_BY_ID[questId], { reason });
  return { ok: true };
}
export const activeQuests = progress => QUESTS
  .map(q => questStatus(progress, q.id))
  .filter(s => s && (s.status === 'active' || s.status === 'ready'));
export const QuestManager = { start: startQuest, handleEvent: handleQuestEvent,
  poll: pollQuests, complete: completeQuest, claim: claimQuest,
  fail: failQuest, status: questStatus, active: activeQuests,
  onEvent: onQuestEvent };

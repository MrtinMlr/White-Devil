import { G, P } from '../core/state.js';
import { clamp } from '../core/utils.js';
// Morality (audit2 #13): the number is an OUTPUT of recorded decisions,
// faction reputation and deeds — not the whole system.
// v8.3 (audit9 #44): kill drift -2 made every fighting player a devil
// (~86 kills = -172 vs ~+90 of authored mercy). -0.2 keeps a full-clear
// around -17, so the DECISIONS are what decide the ending again.
export const MORALITY = { spare: +30, killWounded: -30, killEnemy: -0.2,
  spareEnemy: +6, rescue: +18, betray: -25, sacrifice: +22, devour: -20 };
// Shrine cleanse (audit9 #44): buy morality back toward the light at a
// shrine. Price scales with how far gone you are; one rite per rest is
// the caller's pacing, the math lives here. Returns {ok,cost,delta,mor}.
export const cleanseCost = (mor = P.mor) =>
  mor >= 40 ? null : Math.round(300 + Math.max(0, -mor) * 12);
export function shrineCleanse(souls, mor = P.mor) {
  const cost = cleanseCost(mor);
  if (cost === null) return { ok: false, reason: 'already-light', cost: 0 };
  if (souls < cost) return { ok: false, reason: 'not-enough-souls', cost };
  const delta = Math.min(10, 40 - mor);
  return { ok: true, cost, delta, mor: clamp(mor + delta, -100, 100) };
}
export function shiftMorality(delta) {
  const before = moralityForm();
  P.mor = clamp(P.mor + delta, -100, 100);
  // codex lore: first time the form changes (horns_and_halo)
  if (moralityForm() !== before && G.progress)
    discoverCodexFor(G.progress, 'lore', 'moralityForm');
  return P.mor;
}
export function recordDecision(id, choice, delta = 0, faction = null, rep = 0) {
  const p = G.progress; if (!p) return;
  if (!p.decisions.some(d => d.id === id))
    p.decisions.push({ id, choice, region: G.region });
  if (delta) shiftMorality(delta);
  if (faction) applyFactionDelta(p, faction, rep);
}
export function hasDecision(id, choice) {
  return !!G.progress?.decisions.some(d => d.id === id &&
    (choice === undefined || d.choice === choice)); }
export function moralityForm(mor = P.mor) { return mor < -25 ? 'devil' : mor > 25 ? 'angel' : 'human'; }
// Gradual appearance 0..1 toward each pole (audit2 #76).
export const devilT = (mor = P.mor) => clamp(-mor / 100, 0, 1);
export const angelT = (mor = P.mor) => clamp(mor / 100, 0, 1);
export function endingId() {
  const p = G.progress, m = P.mor;
  const balanced = Math.abs(m) <= 12 && (p?.decisions.length || 0) >= 4;
  if (balanced) return 'balance';
  return m > 40 ? 'ascension' : m < -40 ? 'damnation' : 'humanity';
}
export function endingKey(mor = P.mor) { // legacy i18n keys
  return mor > 25 ? 'endAngel' : mor < -25 ? 'endDevil' : 'endMid'; }

// ------------------------------------------- faction / trust (audit3 #16)
// Narrative faction ids (order_of_light/forsaken/abyss_court) and save
// keys (light/forsaken/abyss) are interchangeable everywhere below.
import { DECISIONS, NPCS, discoverCodexFor } from './narrative.js';
export const FACTION_KEY = { order_of_light: 'light', forsaken: 'forsaken',
  abyss_court: 'abyss', light: 'light', abyss: 'abyss' };
export const factionRep = (progress, faction) =>
  progress?.factions?.[FACTION_KEY[faction]] ?? 0;
export function applyFactionDelta(progress, faction, delta) {
  const key = FACTION_KEY[faction];
  if (!progress || !key) return null;
  progress.factions = progress.factions || { light: 0, forsaken: 0, abyss: 0 };
  progress.factions[key] = clamp((progress.factions[key] || 0) + delta, -100, 100);
  return progress.factions[key];
}
export const factionTier = rep =>
  rep >= 50 ? 'revered' : rep >= 20 ? 'trusted' : rep <= -50 ? 'hated'
  : rep <= -20 ? 'distrusted' : 'neutral';
export const trustTier = trust =>
  trust >= 50 ? 'devoted' : trust >= 20 ? 'friendly' : trust <= -30 ? 'hostile'
  : trust < 0 ? 'wary' : 'neutral';
export function npcTrust(progress, npcId) {
  return progress?.npcTrust?.[npcId] ?? 0;
}
export function addNpcTrust(progress, npcId, delta) {
  if (!progress || !npcId) return null;
  progress.npcTrust = progress.npcTrust || {};
  progress.npcTrust[npcId] = clamp((progress.npcTrust[npcId] || 0) + delta, -100, 100);
  return progress.npcTrust[npcId];
}
// Concrete effects the shop/smith/map/enemy layers consume:
//  shopPriceMul  merchant prices (forsaken standing + merchant trust)
//  smithPriceMul blacksmith upgrade/infusion/craft prices
//  sellPriceMul  what merchants pay you
//  rareStock     merchant shows rare goods
//  mapReveal     pilgrim marks regions (all discovered shown)
//  abyssAggro    abyss court hostility: shade/acolyte aggression bonus
//  lightAid      order of light: acolytes hesitate (aggro penalty)
export function factionEffects(progress) {
  const light = factionRep(progress, 'light');
  const forsaken = factionRep(progress, 'forsaken');
  const abyss = factionRep(progress, 'abyss');
  const merchantTrust = npcTrust(progress, 'merchant');
  const smithTrust = npcTrust(progress, 'blacksmith');
  const pilgrimTrust = npcTrust(progress, 'pilgrim');
  const priceMul = (rep, trust) =>
    clamp(1 - rep * 0.002 - trust * 0.0015, 0.7, 1.3);
  return {
    light, forsaken, abyss,
    tiers: { light: factionTier(light), forsaken: factionTier(forsaken),
      abyss: factionTier(abyss) },
    shopPriceMul: priceMul(forsaken, merchantTrust),
    smithPriceMul: clamp(priceMul(forsaken, smithTrust) *
      (progress?.items?.ember_sigil ? 0.85 : 1), 0.6, 1.3),
    sellPriceMul: clamp(1 + forsaken * 0.002 + merchantTrust * 0.0015, 0.8, 1.35),
    rareStock: forsaken >= 20 || merchantTrust >= 20 ||
      !!progress?.questState?.price_of_ash?.claimed,
    mapReveal: pilgrimTrust >= 20 || light >= 30 ||
      !!progress?.items?.pilgrim_lantern,
    abyssAggro: abyss <= -30 ? 0.25 : abyss >= 30 ? -0.2 : 0,
    lightAid: light >= 30,
    smithFreeTemper: !!progress?.questState?.cold_iron?.claimed,
  };
}
export const shopPrice = (progress, base) =>
  Math.max(1, Math.round(base * factionEffects(progress).shopPriceMul));
// Apply a narrative DECISIONS choice end-to-end: morality + faction reps
// (choice.faction values are -3..3 story points -> x10 rep) + decision log
// + giver trust. Idempotent per decision id.
export function applyDecisionChoice(progress, decisionId, choiceId, player = P) {
  const def = DECISIONS.find(d => d.id === decisionId);
  const choice = def?.choices.find(c => c.id === choiceId);
  if (!progress || !def || !choice) return { ok: false, reason: 'unknown' };
  progress.decisions = progress.decisions || [];
  if (progress.decisions.some(d => d.id === decisionId))
    return { ok: false, reason: 'already-decided' };
  progress.decisions.push({ id: decisionId, choice: choiceId, region: def.region });
  if (player === P) shiftMorality(choice.morality || 0);
  else if (player) player.mor = clamp((player.mor || 0) + (choice.morality || 0), -100, 100);
  const factionDeltas = {};
  for (const [f, v] of Object.entries(choice.faction || {})) {
    factionDeltas[f] = v * 10;
    applyFactionDelta(progress, f, v * 10);
  }
  return { ok: true, morality: choice.morality || 0, factionDeltas,
    effects: factionEffects(progress) };
}
// Talking to an NPC builds a little trust once per region visit is the
// caller's job; this is the single entry point dialogue should use.
export function recordNpcTalk(progress, npcId, delta = 2) {
  const npc = NPCS.find(n => n.id === npcId);
  const trust = addNpcTrust(progress, npcId, delta);
  if (npc) applyFactionDelta(progress, npc.faction, Math.sign(delta));
  return { trust, tier: trustTier(trust ?? 0), effects: factionEffects(progress) };
}

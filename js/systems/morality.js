import { G, P } from '../core/state.js';
import { clamp } from '../core/utils.js';
// Morality (audit2 #13): the number is an OUTPUT of recorded decisions,
// faction reputation and deeds — not the whole system.
export const MORALITY = { spare: +30, killWounded: -30, killEnemy: -2,
  spareEnemy: +6, rescue: +18, betray: -25, sacrifice: +22, devour: -20 };
export function shiftMorality(delta) { P.mor = clamp(P.mor + delta, -100, 100); return P.mor; }
export function recordDecision(id, choice, delta = 0, faction = null, rep = 0) {
  const p = G.progress; if (!p) return;
  if (!p.decisions.some(d => d.id === id))
    p.decisions.push({ id, choice, region: G.region });
  if (delta) shiftMorality(delta);
  if (faction && p.factions[faction] != null)
    p.factions[faction] = clamp(p.factions[faction] + rep, -100, 100);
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

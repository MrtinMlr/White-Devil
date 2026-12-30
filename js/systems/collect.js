// Pickup / secret collection (audit9 P0): the ONE path loop.js uses when
// the hero touches a world pickup or secret alcove. Pure progress/player
// mutation (no DOM), so Node tests drive the exact code the game runs —
// including the inventory-full cases.
//
// Overflow policy (never silently lose a reward):
//   - item fits            -> granted, source consumed
//   - item full, soulValue -> overflow converts to souls, source consumed
//   - item full, soulValue 0 (keys & quest items)
//                          -> source NOT consumed, no quest event; the
//                             pickup/secret stays in the world to retry
//   - flask at cap / relic or weapon already owned (NG+ re-clear)
//                          -> converts to souls, source consumed
import { ITEMS, RELICS, WEAPONS, grantItem } from './progression.js';

// Authored key pickups are independent items (v8.3). The generic 'key'
// kind falls back to shrine_key only for unlisted pickup ids.
export const PICKUP_ITEM_BY_ID = {
  'cathedral-seal': 'cathedral_seal',
  'ashen-forge-key': 'ashen_forge_key',
};
export const pickupItemId = pickup => {
  if (!pickup) return null;
  if (PICKUP_ITEM_BY_ID[pickup.id]) return PICKUP_ITEM_BY_ID[pickup.id];
  if (pickup.item && ITEMS[pickup.item]) return pickup.item;
  return { key: 'shrine_key', shard: 'soul_shard',
    consumable: 'stamina_tonic' }[pickup.kind] || null;
};

const FLASK_CAP = 8;
export const flaskTotal = progress =>
  Math.min(FLASK_CAP, 3 + (progress?.flaskUpgrades || 0) +
    (progress?.skills?.includes('human_undying') ? 1 : 0));

// Grant one item under the overflow policy. Returns
// {consumed, item, soulsDelta, converted, reason}.
export function grantWorldItem(progress, itemId, count = 1) {
  const def = ITEMS[itemId];
  if (!progress || !def)
    return { consumed: false, item: itemId, soulsDelta: 0,
      reason: 'unknown-item' };
  const probe = grantItem(progress, itemId, count);
  if (probe.ok)
    return { consumed: true, item: itemId, soulsDelta: 0, converted: false };
  // Partial/full: undo the partial grant if the policy says "leave it".
  if (!def.soulValue) {
    if (probe.granted > 0) {
      progress.items[itemId] -= probe.granted;
      if (progress.items[itemId] <= 0) delete progress.items[itemId];
    }
    return { consumed: false, item: itemId, soulsDelta: 0,
      reason: 'stack-full', overflow: probe.overflow };
  }
  return { consumed: true, item: itemId, converted: true,
    soulsDelta: probe.overflow * def.soulValue, overflow: probe.overflow };
}

// Collect a world pickup {id,kind}. player = {souls, maxFlasks, flasks}
// (P in game). rng injectable for soul variance tests.
export function collectPickup(progress, pickup, player,
    rng = Math.random) {
  const out = { consumed: false, kind: pickup?.kind || null, item: null,
    soulsDelta: 0, questItem: null, flask: false, converted: false,
    reason: null };
  if (!progress || !pickup || !player) { out.reason = 'no-progress';
    return out; }
  if (pickup.kind === 'souls') {
    out.soulsDelta = Math.round(150 * (0.8 + rng() * 0.4)); // +-20%
    player.souls += out.soulsDelta; out.consumed = true; return out;
  }
  if (pickup.kind === 'flask') {
    if (flaskTotal(progress) >= FLASK_CAP) {
      out.soulsDelta = 400; player.souls += 400;
      out.consumed = true; out.converted = true; return out;
    }
    progress.flaskUpgrades = (progress.flaskUpgrades || 0) + 1;
    player.maxFlasks = flaskTotal(progress);
    player.flasks = player.maxFlasks;
    out.consumed = true; out.flask = true; return out;
  }
  if (pickup.kind === 'weapon' && WEAPONS[pickup.weapon]) {
    out.item = pickup.weapon;
    progress.weaponsOwned = progress.weaponsOwned || ['longsword'];
    if (progress.weaponsOwned.includes(pickup.weapon)) {
      out.soulsDelta = 450; player.souls += 450; out.converted = true;
    } else progress.weaponsOwned.push(pickup.weapon);
    out.consumed = true; return out;
  }
  const itemId = pickupItemId(pickup);
  if (!itemId) { out.reason = 'unknown-kind'; return out; }
  const g = grantWorldItem(progress, itemId, 1);
  out.item = itemId; out.consumed = g.consumed;
  out.converted = !!g.converted; out.reason = g.reason || null;
  out.soulsDelta = g.soulsDelta || 0;
  if (g.consumed) { player.souls += out.soulsDelta;
    out.questItem = itemId; }
  return out;
}

// Collect a secret alcove {id, reward:'relic:x|item:x|souls:n|weapon:x'}.
export function collectSecret(progress, secret, player) {
  const out = { consumed: false, kind: null, item: null, relic: null,
    weapon: null, soulsDelta: 0, questItem: null, converted: false,
    reason: null };
  if (!progress || !secret || !player) { out.reason = 'no-progress';
    return out; }
  const [kind, val] = String(secret.reward || 'souls:200').split(':');
  out.kind = kind;
  if (kind === 'relic' && RELICS[val]) {
    out.relic = val;
    progress.relicsOwned = progress.relicsOwned || [];
    if (progress.relicsOwned.includes(val)) {
      out.soulsDelta = 500; player.souls += 500; out.converted = true;
    } else progress.relicsOwned.push(val);
    out.consumed = true; return out;
  }
  if (kind === 'weapon' && WEAPONS[val]) {
    out.weapon = val;
    progress.weaponsOwned = progress.weaponsOwned || ['longsword'];
    if (progress.weaponsOwned.includes(val)) {
      out.soulsDelta = 600; player.souls += 600; out.converted = true;
    } else progress.weaponsOwned.push(val);
    out.consumed = true; return out;
  }
  if (kind === 'item' && ITEMS[val]) {
    const g = grantWorldItem(progress, val, 1);
    out.item = val; out.consumed = g.consumed;
    out.converted = !!g.converted; out.reason = g.reason || null;
    out.soulsDelta = g.soulsDelta || 0;
    if (g.consumed) { player.souls += out.soulsDelta;
      out.questItem = val; }
    return out;
  }
  out.soulsDelta = +val || 200; player.souls += out.soulsDelta;
  out.consumed = true; return out;
}

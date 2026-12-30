# Balance / TTK (v8.3 PASS 1)

Assumptions: longsword full 3-hit combo, base attributes (10), no relics.
Combo raw damage 15+17+25 = 57, split 80% physical / 20% holy.
Boss resistances: physical ×0.9, holy ×1.1 → effective combo ≈ 53.5
at +0. Weapon upgrade adds +8%/level. Finisher deals 12% max HP and
the weak-point window multiplies hits ×1.8–2.0, so real fights run
shorter than the raw combo count.

| Boss | HP | Assumed weapon | Effective combo | Raw combos | With finisher/weak window |
|---|---|---|---|---|---|
| Frost Guardian | 420 | +0 | 53.5 | 7.9 | ~7 |
| Pale Bishop | 520 | +2 | 62.1 | 8.4 | ~7–8 |
| Ashen Warden | 680 | +4 | 70.6 | 9.6 | ~8–9 |
| Abyss Sovereign | 900 | +6 | 79.2 | 11.4 | ~10 |

## Frost Guardian armor (audit9 balance)

Armor plate 120 HP chips by pre-reduction damage, so it breaks after
~3 combos either way. What changed in v8.3 is the damage dealt through
the plate: ×0.45 (≈55% resistance, ~72 damage during the armor phase)
→ ×0.8 (20% resistance, ~128 damage). Total fight drops from
~9.5–10 combos to ~8, and the first boss stops being a wall.

## Incoming damage

- Normal difficulty enemy damage ×0.8 (was ×1.0); story 0.52, hard
  1.08, nightmare 1.45 (nightmare is a real 4th profile since v8.3).
- Boss phase-1 damage ×0.8 (`dmgOf` in boss.js); phases 2–3 full.
- Frostfall warmup: enemy damage ×0.55 before x2000, ×0.75 before
  x3000, full strength after (`warmupMulFor` in level.js, consumed
  via `e.damageMul` in enemies.js).

## Crimson climax decision

Crimson keeps `mainBoss: null` by design. The Mother's Thorn is the
region climax: lock-in arena, HP 440, two add waves (66% / 33%, the
second with an elite shade), grave_salt + 500 souls. A fabricated 5th
main boss would break the dash-gate pacing the region is built around
(Shadow Dash from the Pale Bishop is the region's real key).

## Morality drift

Kill drift −2 → −0.2. A full clear (~95 authored enemies) drifts about
−19, so the seven moral decisions — not the fighting — decide the
ending. Merciful path ≈ +95 − 19 = +76 (angel), mixed ≈ −9
(balance/humanity), cruel ≈ −104 (devil). Shrine cleanse buys +10
morality at a darkness-scaled soul price.

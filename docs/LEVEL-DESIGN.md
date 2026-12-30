# White Devil — Level Design (v8, audit5 slice B)

Real levels, not corridors. Every region is authored as a sequence of
paced spaces (quiet → explore → fight → rest → heavy → boss) with a
vertical route, a puzzle, a mini-boss, a set piece, trigger encounters
with reinforcements, risk/reward side paths, and a bespoke boss arena.
Frostfall is the flagship standard (10–15 min first clear); the other
four apply it with distinct identity, geometry and content counts.

## Engine additions (js/world/level.js, js/engine/loop.js)

- **Mechanisms** — lever / bell / crank / rune / plate. Opening one
  raises a bridge or lifts a portcullis barrier; grouped mechanisms
  release together (Cathedral's Three Bells). Open state persists in
  `extras.shortcuts` as `mech:<id>` (the extras validator preserves
  that id-list; a new field would be dropped on reload).
- **Encounters** — trigger volumes (x + optional y band) spawning
  waves; reinforcements when a wave falls; optional lock-in barriers;
  set pieces are named encounters with a card + shake. Enemies respawn
  on rest; the reward pays once (`extras.broken` `encounter:<id>`).
- **Mini-boss** — one named elite per region: arena lock-in, adds at
  50% HP, reward, never respawns (`extras.broken` `miniboss:<id>`).
- **Walls** — indestructible stone (building shells, pillars) using
  the destructible-wall visual; barriers render the same way.
- **Spatial rooms/zones** — `{x0,x1,y0,y1,kind}`; stacked spaces
  (roof/hall/basement) share x and split by y. `kind` is the pacing
  tag: quiet | explore | fight | rest | heavy | puzzle | risk | boss.
- **Secret clues** — standing at a clue point whispers where to look.
- **Movers** — `pingpong | falling` (crumbles underfoot, reforms) |
  `elevator` (pauses at ends, returns empty) | `activated` (still
  until its mechanism opens).
- **Trap rhythms** — per-trap `period/offset/activeDur/warnDur`;
  each region has its own tempo (Frostfall slow/teaching, Cathedral
  liturgical, Crimson nervous-fast, Ashen syncopated, Abyss sparse).
- **Camera Y** — real vertical range (roofs y~80 to basements y=438;
  pit death stays y>470).
- **Tutorial** — teach-by-doing steps in `level.js` (`TUTORIAL_STEPS`,
  pure predicates, unit-tested completable); loop.js re-toasts an
  unfinished step every 30s and resets shown-state per progress
  object, so a new game re-teaches. The old final step
  (`done: () => false`) is fixed: interact completes on shrine/talk.
- **Enemies** — ledge awareness (ground enemies halt at edges instead
  of walking into pits; charges still commit), flyer hover height
  from authored `homeY` (canopy/basement shades).
- **Boss arena** — `data.boss {x, arena}` bespoke bounds survive
  leash-reset and arena-shift (`arenaHome`).

## Authoring limits (from real physics, simulated in tests)

Jump height ≈127px, range ≈180px at full run. Authored: rises ≤104,
main-path gaps ≤150. `tests/levels.test.mjs` builds a platform graph
(plats + mover ends + mechanism bridges + shortcut teleports) and
asserts spawn→gate/shrines/NPCs/pickups/mechanisms/secrets/mini-boss
reachability, an exit path from every reachable surface (no
soft-lock), enemy placement outside solid geometry, and
anti-template content variety.

## Region identities

| Region | Identity | Puzzle | Mini-boss | Set piece | Shortcut/loop |
|---|---|---|---|---|---|
| Frostfall | Pilgrim House (3 floors + basement), falling bridges over ravine | basement lever raises graveyard bridge (roof route bypasses) | Warden of the Frozen Graveyard (brute) | The Bridge Falls ambush | locked door + roof crank bridge + elevator |
| Cathedral | vertical: bell tower climb + crypt | Three Bells (tower/crypt/choir) lift throne portcullis | Captain of the Sealed Choir (shieldbearer) | The Crypt Dead | choir door + crypt elevator |
| Crimson | two routes: thorn floor vs canopy, hollow tree | root lever in cellar opens root gate; mother rune branch | The Mother's Thorn (thorn) | shade chase | root door + cellar elevator |
| Ashen | fortress ramparts, forge interior, lava cuts | road crank portcullis + basement lever bridge + keep lift crank | Ember of the Sleepless Forge (ember) | The Forge Is Hungry | forge door + basement elevator |
| Abyss | floating isles, under-isle level | rune-activated isles + throne bridge | The Mirror Self (shade) | The Mirror Calls You | void door + under-isle elevator |

Boss arenas are bespoke geometry: Frostfall terraces + ice-spike
edges, Cathedral pillars + balconies, Ashen scaffolds + lava vent,
Abyss pillar + rune bridge (Crimson has no boss: mini-boss + chase
carry the climax, dash rift exit).

## Preserved contracts (registry/save)

Region ids, widths (save `REGION_WIDTHS` pin), shrine x positions
(registry `SHRINE_X`), NPC placement ids, pickup/secret/shortcut/
destructible/backtrack/sealed-gate ids and relic rewards, gate kinds
and boss ids, quest reach events, fast travel, NG+/difficulty
scaling (all spawns go through `mkEnemy`). New ids are region-prefixed
so save shape-validation keeps them.

## Known limits (honest)

- Shrines/NPCs/gates render on the GY line (render.js, not this
  slice), so they sit on GY floors; basement/roof NPCs are not
  possible yet. Enemy shadows also draw at GY.
- Background is screen-fixed; interiors read through walls/floors/
  decor, not a separate interior backdrop.
- Mechanism levers render via decor (chain/statue) + sparkle +
  prompt plaque; no dedicated lever sprite yet.
- Playtime per region is authored intent (encounter/space counts),
  verified by bot traversal, not yet by a human first-clear timer.

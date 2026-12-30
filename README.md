# شیطان سپید | White Devil — v6 FULL

A complete dark-fantasy 2D pixel action platformer. An ordinary man walks
five cursed regions; every choice pushes him toward angel, devil, or the
harder road of staying human. Four endings.

**Play:** https://mrtinmlr.github.io/White-Devil/

## The game
- **5 connected regions**, each lazy-loaded only when you reach it (the game
  stays light): Frostfall Pass, Hollow Cathedral, Crimson Forest, Ashen
  Fortress, The Abyss — distinct palette, enemies, music and atmosphere.
- **4 bosses** (Gate Guardian, Pale Bishop, Ashen Warden, Abyss Sovereign)
  with attack libraries, phases, weak points, stagger finishers, boss souls.
- **3 weapon classes** (greatsword / longsword / daggers), data-driven
  attacks, branching combos, charged heavy, air attack, plunge, parry,
  perfect dodge, posture, status effects (bleed/frost/burn/curse/corruption),
  damage types and enemy resistances.
- **Morality as a system**: decisions, factions, NPC trust, journal; angel
  lifesteal and holy power, devil damage, human soul/regen bonuses; gradual
  appearance change; ascension / damnation / humanity / balance endings.
- **Progression**: Holy/Abyssal/Human skill trees, relics with slots,
  inventory + equipment, map with discovery and fast travel, merchant and
  blacksmith, soul economy, soul echo on death, 3 save slots, NG+ scaling.
- NPC dialogue trees, 6 side quests, codex, secrets, traps, moving
  platforms, ability gates (Holy Seal, Shadow Dash), shrine services.
- Staged tutorial, accessibility (reduced motion, contrast, text size,
  difficulty), gamepad, key remapping, quality profiles, touch controls.

## Controls
Move ←→/AD · Jump Space · Attack J (hold = heavy) · Roll K · Block/Parry L ·
Heal Q · Interact E · Map M · Bag I · Skills U · Weapon R · Pause Esc.
Phone: analog stick + buttons; landscape prompt in portrait.

## Tech
No build step; ES modules; 640×360 pixel canvas; fixed 60Hz simulation;
seeded RNG streams; versioned, validated, backed-up saves (v3, migration
from v2); region modules via dynamic `import()`. Run over http(s) —
`file://` blocks modules.

## Tests
`node tests/run.mjs` — weapons/stats/skills/relics/resistances, narrative
graph integrity, region geometry + lazy chain, save migration/validation.
CI runs tests + syntax check on every push.

## Honest limits
Region art reuses the hand-drawn Frostfall background set with per-region
palette, landmark silhouettes, particles and music; bespoke tilesets per
region and a dedicated training-dummy arena are the next art milestone.
Enemy sprites for new types are palette/role variants of the core set.

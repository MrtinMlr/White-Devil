# شیطان سپید | White Devil — v8.2 FULL

A complete dark-fantasy 2D pixel action platformer. An ordinary man walks
five cursed regions; every choice pushes him toward angel, devil, or the
harder road of staying human. Four endings — and a hidden fifth.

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
- NPC dialogue trees, 6 side quests (start/track/claim in the journal),
  codex that unlocks as you discover, secrets, traps, moving platforms,
  ability gates (Holy Seal breaks sealed side-gates, Shadow Dash on V /
  touch button), shrine panel (rest / skills / fast travel to lit shrines).
- **v7 systems, all wired end-to-end**: content registry validating every
  save id, difficulty + NG+ scaling that actually applies, boss weak
  points / armor break / stagger finisher (E), boss souls with a real
  choice (consume / transpose / forge), blacksmith upgrade + infusion +
  crafting, merchant stock + selling at faction/trust prices, 35
  achievements, weapon mastery, focus bar, combat rank, death stats,
  completion %, secret fifth ending, NG+ from the ending screen.
- **v7.1 completion**: weapon skills that spend Focus (G), longsword
  stances (T), shieldbearer enemies (guard-break or backstab), projectile
  deflect, boss intros/replay/challenge modifiers, named sub-areas,
  shortcuts, destructibles, patrols, backtracking caches, cinematic
  camera, damage decals, per-boss HP-bar identity, spatial audio,
  morality music layers, sockets + relic sets, crafting, respec, region
  drops, reactive merchant stock, multi-ending quests, secret quests,
  returning NPCs with memory, arena waves with ghost, challenge rooms,
  daily seeded modifiers (numeric effects), speedrun splits.
- **Language**: English by default, Persian in settings; first run detects
  the browser language (fa → Persian), settings choice persists.
- Staged tutorial, accessibility (reduced motion, contrast, text size,
  difficulty, gamepad deadzone setting, background auto-pause, screen-reader
  toast announcements), gamepad (disconnect releases only pad inputs), key
  remapping, quality profiles, touch controls.

## Controls
Move ←→/AD · Jump Space · Attack J (hold = heavy) · Roll K · Block/Parry L ·
Heal Q · Interact E · Shadow Dash V · Weapon Skill G · Stance T · Map M ·
Bag I · Skills U · Weapon R · Pause Esc.
Phone: analog stick + buttons; landscape prompt in portrait.

## Tech
No build step; ES modules; 640×360 pixel canvas; fixed 60Hz simulation;
seeded RNG streams; versioned, validated, backed-up saves (v3, migration
from v2; spawn/echo x clamped to each region's real width); region modules
via dynamic `import()`. Boot loading shows real measured stages (fonts →
first region → first frame), never invented percentages. Debug/QA tools
(`window.WD`, `advanceTime`, demo deep links) exist only on localhost or
with `?debug=1`, never in the release build. Run over http(s) — `file://`
blocks modules.

## Tests
`node tests/run.mjs` (40) + `node tests/extras.test.mjs` (33) +
`node tests/audio.test.mjs` (17) + `node tests/levels.test.mjs` (39) +
`node tests/e2e.mjs` (13) — weapons/stats/skills/relics/resistances,
narrative graph integrity, region geometry + lazy chain, save
migration/validation/fuzz, registry/quest/difficulty/boss/extras systems,
challenge/daily/arena integration, gamepad disconnect + deadzone, debug
gating, loading stages, frame-pacing metrics. The level suite simulates
the hero body over real jump/walk/wall-jump/dash arcs (solid + one-way
collision, mover timing, mechanism/shortcut/ability-gate states, lock-in
arenas) and proves a per-region playthrough route spawn -> gate with no
soft-locks; the room-connection graph and map geometry/icons are pinned
there too. E2E drives headless Chrome over CDP with zero dependencies
(boot, new game, move/jump/attack, map, all five regions, boss arena,
no page errors; skips locally without Chrome, `--require` in CI). CI runs
**all** suites + a syntax check on every push/PR.

## Art (v6.1 tilesets — current; v7/v7.1 added UI/world dressing)
Every region has a bespoke baked tileset and parallax background:
snow-rock/timber (Frostfall), blue marble checker + gold grout with rose
window, pillars and candles (Cathedral), root soil + red moss under a red
moon (Crimson), basalt + riveted iron with battlements, banners and lava
cracks (Ashen), obsidian + glowing runes with floating rocks and a black
sun (Abyss). Region enemy types have distinct sprites (sun-priest acolyte,
antlered thorn brute, furnace ember knight, split-mask shade) and bosses
have identity overlays (bishop mitre, warden chimney helm, sovereign void
crown). A training arena in Frostfall Pass has an invulnerable dummy with a
live stats board (last/max/total damage, combo, staggers).

## Honest limits
Art is procedural pixel work baked at runtime, not hand-painted sprite
sheets; character animation is articulated rather than frame-by-frame.
Balance is tuned by headless QA, not yet by a full human playthrough.
Known open items live in `AUDIT6-2026-12-30.md` (v8.1 audit pass).

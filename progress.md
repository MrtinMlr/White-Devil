# White Devil | شیطان سپید — progress

Original prompt: Martin — «همه چیز رو کامل بساز و بهترین نسخه رو بساز» + use all installed game skills precisely. v2 was too artificial/low quality, animations slow, HUD bad.

## Loop (browser-game-prototype)
- 3s premise: a man with a big sword crosses a snowy pass; every kill/choice pushes him toward devil or angel.
- 10s first win: shrine, then first husk dies in a 3-hit combo, souls +60, "first blood" toast.
- Decision/risk/progression: spare or finish the wounded man (±30 morality, horns/halo + cloak change immediately); stamina gates roll/attack/block; souls, shrines, boss gate.
- Fail + instant restart: death screen, one tap respawn at shrine (keep morality, lose 30% souls).

## v3 rebuild (2026-12-30)
- Art: 640x360, pale dawn palette like Blasphemous reference, faceted snow mountains (3 parallax ranges), cathedral ruins, gnarled dead trees, snow pines, fog, golden reliquary shrines, sprite-map hero/enemies/boss/wounded with morality palette swaps.
- Animation/feel: fixed 60Hz step, seconds-based timers, snappy accel/friction, coyote+buffer+variable jump, attack anticipation/active/recovery with buffered combo + roll-cancel, hit-stop, trauma shake, distance-driven run cycle + footstep sync.
- HUD/menu: ornate gold medallion, segmented HP + damage ghost, stamina, horn↔halo morality meter, flasks, souls plaque, Hollow Knight-style menu, dialogue-box choice, FA letter-spacing fix.
- Audio: adaptive intensity 0/1/2 (explore/combat/boss layers, smooth fades), D harmonic minor choir pads, funeral bells, wind, war drums; randomized layered SFX; compressor, no autoplay.
- Architecture: input actions abstraction, enemy/boss FSM (idle/windup/active/recover), EventBus, pooled particles, culling, `window.render_game_to_text()`, `window.advanceTime(ms)`, F fullscreen.
- Level: shrine teach → husk → platforms → cultist → wounded choice → shrine → escalation → 3-phase boss → gate endings (angel/devil/human).

## QA (game-feel-qa + develop-web-game)
Headless Chromium, real keyboard input + deterministic advanceTime:
- 61 fps desktop; move 500px/1.4s+jump; combo 15/17/25 kills husk, +60 souls.
- Mash: no crash/soft-lock. Idle by husk 3s: -28 hp (pressure real, telegraphed).
- Choice: spare → morality +30, halo visible. Boss wakes at gate, bar shows.
- Death → respawn full hp. Portrait rotate prompt shows; landscape hides.
- Touch buttons truly round (55–80px). Zero page errors (only sandbox font-CDN tunnel failures; fonts degrade to Georgia/Tahoma).
- Screenshots: shots/v3-menu.png, v3-game.png, v3-boss.png, v3-choice.png, v3-phone.png, v3-portrait.png, v3-settings.png, v3-death.png.
- Verdict: mechanically sound, fun unverified until Martin plays on his phone.

## Next
Martin phone test → publish approval → more worlds/NPCs/upgrades, recorded music.

## v4 multi-file + character rebuild (2026-12-30)
- Restructure: single 121KB index.html -> index.html shell + css/style.css +
  21 ES modules (core/engine/input/audio/art/entities/world/systems/ui/render),
  no build step, GitHub Pages + local http server. v3 kept as legacy-v3.html.
  Honest speed note: runtime speed neutral (60fps play before and after in
  headless), first load has ~23 small requests instead of 1, repeat loads
  benefit from per-file caching; win is organization/maintainability.
- Hero rebuilt as articulated ~56px pixel figure (js/art/sprites.js):
  hood + shadowed face + glowing eyes, layered cloak with wave secondary
  motion and fold lines, pauldron lames, sash, belt, tassets, boots, big
  shining sword held UP in ready guard (idle/run/jump), breathing idle,
  distance-driven run with lean + cloak trail, jump anticipation/apex/fall/
  land squash, 3-hit combo (overhead chop / rising backhand / lunge thrust)
  with wind-up, arc trail, follow-through back to guard, roll tuck with
  cloak wrap, hurt stagger, death crumple + soul dissolve, kneeling heal
  with planted sword + flask, block/parry deflect pose. Morality variants:
  horns + dark-red cloak + red eyes / halo + light cloak + blue eyes.
- Enemies/boss redrawn to match: husk skull + ribs + telegraph glint +
  slash arc, cultist mask + charging orb spiral, Gate Guardian horned helm,
  glowing core, cape, phase aura, overhead telegraph + slam arc.
- All v3 systems kept: menu, settings persisted, FA/EN, gothic HUD,
  morality choice, shrines, 3-phase boss, adaptive 3-layer music + randomized
  SFX, touch joystick + round gold buttons, portrait rotate + fullscreen
  landscape, death/respawn, demo endings, render_game_to_text/advanceTime.

## QA v4 (headless Chromium, local http server, real keyboard input)
- 60 fps in play (same as v3 measured same way); menu 32 fps headless
  (software rendering; unchanged from v3 behaviour).
- Run 363px/0.9s; 3-hit combo killed first husk, +60 souls, morality -2;
  heal 40->82 hp; mash 33 inputs no crash/soft-lock; idle beside husk
  100->86 hp in 3.2s (telegraphed pressure); choice spare -> morality 28,
  halo form; devil form at -80 (horns/red cloak); boss wakes + windup at
  gate, boss bar shows; death -> respawn full hp at shrine x=250.
- Touch buttons truly round 50-80px; portrait rotate prompt shows.
- Zero page errors; only sandbox font-CDN tunnel failure (fonts fall back
  to Georgia/Tahoma in sandbox, load normally on Pages).
- Screenshots viewed and iterated (sword guard direction, cloak contrast,
  leg/boot proportions, hood light, roll roundness, boss contrast):
  shots/v4-menu.png, v4-game.png, v4-boss.png, v4-choice.png, v4-phone.png,
  v4-portrait.png, v4-settings.png, v4-death.png, v4-combat.png and hero
  close-ups v4-hero-{idle,run,jump,attack,roll,block,heal,angel,devil}.png.
- Not pushed/deployed. Next: Martin phone test, then publish approval.

## v5 audit-fix (2026-12-30)
External audit claims checked against code: all 7 critical claims TRUE
(top-only collision, raw JSON.parse Continue, thin save, projectile no
ground collision, rect sword hitbox, pointerleave touch release, 900px
enemy culling). Extra bug found: loop.js called hurtPlayer without import
(projectile hit = crash). All fixed. Phase-2 slice added: heavy charge
attack, air attack + plunge, wall slide/jump, perfect dodge, parry counter,
poise/stagger (enemies+boss), brute + wraith archetypes, morality abilities,
touch button size/opacity settings, HUD DOM caching.
QA headless Chromium: 61fps; combo kills; heavy 46->6 + stagger; projectile
hit 100->88 no crash; side wall stops at x=1051 wall=1; projectile dies on
ground; corrupt save+settings boot to menu with Continue disabled; valid
save Continue restores x/mor/souls/hp/flasks/dead enemies/choice; boss
windup; death->respawn; mash no crash; phone landscape buttons 74x74 round;
portrait rotate prompt. Zero page errors (font CDN tunnel only in sandbox).
Not pushed; Martin approves publishing.

## v6 FULL (2026-12-30) — out of demo
All 22 audit-2 technical fixes; 5 lazy-loaded regions (Frostfall, Cathedral,
Crimson, Ashen, Abyss) with gates/exits/story cards; 4 bosses with attack
libraries/phases/weak points; 3 weapons, status/resistance/posture; skill
trees, relics, inventory, map+fast travel, merchant/blacksmith, soul echo,
3 save slots; dialogue/quests/journal/codex/factions; 4 endings; tutorial,
accessibility, gamepad, remap, quality profiles, debug overlay (`).
Tests: node tests/run.mjs (10 pass) + CI. Headless QA: menu/new/combat/
panels/5 regions/bishop/death-respawn/corrupt-save/phone, ~44-58fps headless,
zero page errors (only sandbox font tunnel). NOT pushed: awaiting Martin.
Self-audit vs 9.5 bar: systems breadth ~9, art identity per region ~7.5
(shared background set + palette/landmarks), overall honest ~8.5.

## v6.1 art pass (2026-12-30) — tilesets + training arena
Bespoke baked tileset + parallax per region (js/art/regions-art.js, baked
once on first entry, drawImage per frame): Frostfall snow-rock/timber,
Cathedral blue-marble checker/gold grout + rose window/pillars/candles,
Crimson root-soil/red moss + twisted trees/red moon/spores, Ashen
basalt/riveted iron + battlements/banners/lava cracks, Abyss
obsidian/runes + floating rocks/black sun. Region decor/landmarks from
data now drawn. Distinct enemy sprites: acolyte sun-priest, thorn antler
brute, ember furnace knight, shade split-mask; boss identity overlays
(bishop mitre, warden chimney helm, sovereign void crown). Training
arena in Frostfall (x=1140): invulnerable dummy + live stats board
(last/max/total damage, combo/best, staggers). Fixed dummy hitEnemy
crit TDZ bug found on the way.
QA: node tests/run.mjs 11/11; headless Chromium screenshots of all 5
regions + training + bishop inspected and iterated (rose window panes,
abyss crystal density, fog checker, board size); training verified live:
6 hits, total 92, combo 6, 1 stagger; 60fps; zero page errors.
Self-audit: art identity ~8.7, systems ~9, overall honest ~8.9 — closer
to 9.5, not claimed. NOT pushed: awaiting Martin.

## v7 FULL integration (2026-12-30) — audit3 P0s + extras wired end-to-end
Three slices integrated: A urgent bugs/UI/loading (crash pit loop, gate
zone+prompt, dialogue/story bottom bar, HUD redesign, loading screen,
render interpolation); B all 25 P0 systems (registry-validated saves,
QuestManager, difficulty+NG+ scaling, boss libs/weak points/finisher,
seal gates + Shadow Dash move, resistances/loot, sell + blacksmith
upgrade/infuse/craft, weapon/NPC sprites, fast travel to lit shrines,
slot persistence); C extras.js (achievements/mastery/focus/rank/boss-soul
choice/death stats/completion/secret ending) + 28 tests + V7-WIRING.md.
Integration (this pass): projectile owner teams in loop, gateState/unseal
+ sealed side-gates with rewards, finisher interact, quest events
(collect/shrine/reach/kill/boss/talk/choice) with toasts, weaponStateOf
stats, resolveBossDamage, boss soul item via registry (loot double-grant
removed), codex discovery, Shadow Dash V + touch button, difficulty
player-damage, menu sell/blacksmith/NG+ button/visibleCodex+quest claim/
map fast-travel gate/dialogue quest+trust+shop prices/setActiveSlot,
drawNpcSprite + weapon visuals, progress.extras in save, achievement
toasts, focus+rank HUD, boss-soul choice in bag, secret-ending check,
death stats, shrine panel wired (rest/skills/map). Overlaps resolved:
B difficulty/registry win; extras keeps achievements/focus/crafting data.
Tests: run.mjs 28/28, extras.test.mjs 28/28. Headless QA (real keys/
clicks/taps, WD only for teleport/hp/souls setup): 40/40 — loading→menu→
new→story→move/attack→quest start/ready→gate locked→guardian kill→
cathedral→bag soul-choice+sell→map/skills/journal claim/settings→
blacksmith upgrade/craft/infuse→shadow dash→shrine rest→death/respawn→
reload continue restore→phone landscape+portrait; 57-59fps headless;
zero console errors except sandbox font tunnel (ERR_TUNNEL, fonts
degrade). Screenshots shots/v7-final/ (gitignored). Committed locally,
NOT pushed: awaiting Martin.
Self-score vs 10 bar: systems wiring ~9, art ~8.7, feel/balance unverified
by human playthrough ~7.5, overall honest ~8.6. Gaps: extras deeper logic
(weapon skills/sockets/sets/challenges/arena/daily) not in menus, dash
touch icon reuses roll glyph, no full human run, phone test pending.

## v7.1 completion pass (2026-12-30)
- Combat: Focus-spend weapon skills (G/touch/gamepad), stance (T), shieldbearer, projectile deflect, distinct dash glyph.
- World/boss: boss intro cards (skippable), replay + challenge mods, 6 named zones/region, shortcuts, destructibles, patrols, backtrack caches, cinematic camera, decals, boss-bar identity, spatial audio, morality music.
- Menus/economy/narrative: sockets, relic sets, arena+ghost, crafting, weapon tiers, respec, region drops, reactive merchant, quest multi-endings, secret quests, returning NPCs, speedrun, daily modifiers with numeric effects.
- Design: every screen screenshot-reviewed desktop + phone landscape, EN + FA; gothic gold-filigree UI throughout; leftover untranslated labels fixed.
- Language: default English, browser detection (fa→Persian), settings override persists (wd-lang).
- QA: tests 31/31 + 33/33; headless playthrough new game → boss kill → gate → cathedral → crimson/ashen/abyss load → ending; 60 fps; zero console errors.
- Balance sim: boss TTK ≈38s (Guardian, base) → ≈55-60s (Sovereign, +5/relics) at realistic uptime; souls-like, weak point/finisher shorten.
- Deferred honestly: destructibles break by melee/dash not projectiles; boss replay souls farmable; recorded music + frame-by-frame sprite sheets remain the road past ~9.

## v7.2 slice C — engineering/a11y/docs (2026-12-30, in progress)
Audit4 #9/#12/#13/#14/#15/#16/#18 + a11y/engineering ideas:
- Gamepad disconnect (`gamepaddisconnected` + poll fallback) resets only
  pad-owned inputs; keyboard/touch-stick/touch-button holds survive.
  Persisted gamepad deadzone setting (`G.S.deadzone` %, clamped 5–50,
  rescaled axes); settings-row UI still needed from menu/index slice.
- CI runs both suites. Empty save test replaced with a real one; added
  save fuzz (garbage + 200 deterministic random progress objects),
  spawn/echo clamped to each region's real width (map pinned to region
  data by test), challenge/daily + arena integration through save
  round-trips, debug-gate, loading-stage and frame-pacing tests.
  Tests: run.mjs 39/39, extras.test.mjs 33/33.
- Boot loading = real measured stages (fonts → Frostfall module → first
  painted frame), labelled n/3; fake % and artificial 950ms wait removed
  from main.js (menu.js travel/start % still fake — menu slice).
- Debug tools gated: `window.WD`/`advanceTime`/`render_game_to_text`,
  demo deep links and the ` overlay only on localhost or `?debug=1`.
  Menu boss-replay/arena must switch from `window.WD?.bossReplay` to
  `G.bossReplayApi` or release falls back (menu/level slices).
- Background auto-pause on `visibilitychange`/`pagehide` in main.js;
  HUD toast is an aria-live status, interact prompt has button semantics.
- Frame-pacing metrics helper (`createFramePacing`, avg/p95/long frames),
  sampled under DEBUG as `WD.framePacing()`; loop slice to feed real dt.
- Docs synced: README test counts/wiring/art version, V7-WIRING status.
- Still needs other slices: index.html zoom (`user-scalable=no` removal),
  deadzone settings row, menu loading %, loop frame-pacing feed.

## v7.2 stability & polish (2026-12-30, local, not pushed)
Martin bugs: lag (tree/ground/vignette baking, frame 15.9->4.3-4.8ms frostfall, 60fps 1%low), tree morph (world-seeded), touch cluster redesign, audio noise/gain/cuts (limiter, voice cap, resync). Audit4 18 bugs fixed incl event challenges, daily mods wired, real unarmed, arena/replay reload, gamepad disconnect, CI both suites, spawn clamp, zoom, debug gate. Tests 39+33.

## v8 truly playable (2026-12-30, published — live)
Audit5 + Martin: real audio library (143 .ogg assets, 18MB, offline-rendered
tools/render-audio.py; per-region music explore/combat/boss stems, 3 ambience
layers/region, per-weapon/enemy/boss SFX, dialogue blips; buses/ducking/
lazy-load; docs/SUNO-PROMPTS.md upgrade path). Levels redesigned: Frostfall
flagship (pilgrim house 3 floors+basement, puzzle lever, mini-boss, set
piece, bespoke arena), other 4 regions distinct geometry/identity, spatial
rooms, mechanisms, trigger encounters, tutorial teach-by-doing completes+
resets. Graphical UI like Blasphemous refs: icon tab bar, diamond ability
tree+detail, rosary equip slots+grid+lore, quest item grid, room map %/icons/
zoom; fullscreen/landscape restore, settings responsive fit portrait+
landscape. Fixed pre-existing rollDrops TypeError on every non-boss kill.
Tests: run 39 + extras 33 + audio 6 + levels 19, all in CI. Headless
Frostfall playthrough to boss kill + gate open; 60fps.

## v8.1 slice C — levels/tests/docs (2026-12-30, local, not pushed)
Audit6 levels/encounters/engineering items:
- Room connections are a real graph now (roomGraph/roomPath in level.js:
  dangling/asymmetric/self-loop/disconnected validation, route hint on
  zone entry via G.roomRoute, door links in map data). roomAt/zoneAt
  overlap: smallest containing band wins, nearest band outside — the
  basement/ravine no longer loses to authoring order or a full-height
  room. mapRooms() returns real geometry (platform/wall/mover segments
  clipped per room, normalized rects) and icons (shrine/NPC/secret/boss/
  miniboss/mechanism/shortcut/gate) assigned by room via floor height,
  not X only — a hall shrine no longer marks the basement. Menu map
  still draws its own cells; it should consume geometry/links/icons.
- Encounter fairness: lock-in warning before the seal (encounters +
  miniboss), hero clamped inside the lock span when barriers drop,
  reinforcement sign + 0.9s delay with spawn markers. Director caps
  simultaneous attackers (2 melee / 3 with elite-miniboss / 1 caster);
  melee hitboxes are facing sectors (enemies + boss), husk wander and
  loop separation pass respect ledges/walls.
- Level tests are real physics now (39): simulated hero AABB over
  jump/walk-off/wall-jump/shadow-dash arcs with solid/one-way collision,
  mover phases + elevator ride + falling shake timer, mechanism/
  destructible/shortcut/ability-gate states, sealed lock-in simulation,
  per-region playthrough route following room connections, no-soft-lock
  reverse reachability. Simulator self-tests (wall blocks, one-way
  passes up, gap limits). run.mjs 40 with graph/map pin.
- Browser E2E without heavy deps: tests/e2e.mjs (13) serves the repo,
  drives headless Chrome over CDP (built-in WebSocket/fetch) — boot,
  new game + story dismiss, move/jump/attack, map, all 5 regions, boss
  arena, zero page errors. Skips without Chrome locally; CI runs it
  with --require (ubuntu runners ship Chrome). No Playwright install.
- tools/__pycache__ removed from repo; .gitignore covers caches.
  README test counts synced (40+33+17+39+13), v8 marked published.
- Deferred honestly: menu map rendering from mapRooms geometry (menu
  slice), projectile-path reachability, authoring tool, Crimson boss
  decision, full human playthrough / phone verdict.

## v8.1 production pass (audit6 + Martin orders) — published
- Phone loudness root-caused by measurement: assets peaked above
  0 dBTP (parry -2.4 LUFS/+2.1 dBTP). SFX+dialogue re-rendered to
  per-category targets (all SFX peak <= -6 dBFS), runtime staging:
  limiter -8 dB + trim, bus scales, stem gains. Default explore
  ~-27 LUFS, parry peak ~-18 dBFS; sliders max still < -15 dBFS.
- Portrait mobile: game does not run. Gothic rotate page, one button
  fullscreen -> orientation lock landscape, no skip; auto-resume in
  landscape. Desktop narrow windows unaffected.
- Audio wiring P0s: cult naming, footstep surface, boss id, SFX queue,
  retry/backoff, mute stops+aborts, morality race, PCM budget 72MB,
  progressive preload max 4 concurrent, occlusion from geometry.
- UI: objective full text, HUD scale/mode, inventory sort/filter/
  compare, skill prerequisites, touch presets, per-bus audio sliders
  + test panel, per-input guides, map from real room geometry.
- Tests: 40+33+17+39+13 = 142, all green incl. browser E2E.
- Deferred: music/ambience re-render (runtime staging compensates;
  Suno prompts ready), recorded voice/music, real-phone verdict.

## v8.2 audit7 wiring pass (2026-12-30)
- Audit boss-duplicate claim verified FALSE (main/miniboss already separate; Pale Bishop spawned; crimson had no fabricated boss). Made explicit anyway: mainBoss:{id,x,arena} per region, crimson mainBoss:null (miniboss+dash-gate design), BOSS_DEFS sole hp/name/souls source, home synced, neutral unknown identity.
- True fixes: gamepad pause/map state gating incl. portrait; save v2 morality migration; central grantItem on all reward paths (overflow→souls, craft/quest/buy refuse at full stack); audio stem retry/reconnect, thorn/ember double, boss own swing/slam, mover/material footsteps, post-decode LUFS/true-peak manifest all 145 assets, music/ambience re-render same loudness; level sim real interaction/per-shortcut/lock-in jump-dash, lock barriers 320px; map no truncation + pan; enemy LOS/separate/director/elite patterns; weapon compare/relic delta/filter sync/touch editor/build presets/socket preview; E2E unmuted playthrough frostfall boss kill→reward→cathedral.
- QA: 180 tests (40+33+18 wiring+23 audio+41 levels+25 e2e), zero page errors. Honest deferred: recorded/Suno music + voice acting, human full playthrough balance, phone verdict.

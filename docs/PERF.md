# White Devil — Performance (v9 part C)

Measured, not estimated. Method: Node v24.22.1, linux x64, this VM;
best of 3 runs, µs/call. These are CPU sim numbers on a desktop-class
VM — a phone will be slower, and render (canvas) is not measurable
in Node at all. In-browser frame pacing already exists:
`window.__wdPerf.snapshot()` → `{avgMs, p50Ms, p99Ms, low1Fps,
spikes, worstMs, simMs, drawMs, steps, frames, qualEff, qualOffset}`
(sim vs draw split measured per frame in loop.js). Use that on
Martin's phone for the real verdict; nothing here proves phone FPS.

## What changed

- **Spatial hash for platforms** (`js/engine/physics.js`, 160px cells,
  numeric keys, reused candidate scratch): `collide` X/Y axes,
  step-up headroom, `segmentBlocked` (LOS), `pointHitsPlatform`
  (projectiles) no longer scan every plat. Candidates are returned
  in authored plat order, so collision resolution is identical to
  the old brute-force scan (oracle-tested in
  `tests/feel-perf.test.mjs`). Hash rebuilds only when the plats
  array identity/length/ends change (region load, destructible
  break, barrier removal).
- **Spatial hash for enemy separation** (`separateAll` in
  `js/entities/enemies.js`, 64px cells, reused buckets): one pass
  per sim step instead of per-enemy all-pairs; wall test via the
  platform hash; neighbours visited in authored order.
- **Culling** (loop.js): far enemies already got light AI; now also
  trap hurt checks, pickup/secret proximity, and projectile target
  lists are distance-gated. Separation only near the hero (980px).
- **Allocation**: candidate buffers, projectile targets, afterimage
  and floater compaction are in-place; no per-step `filter`/spread
  in the paths this slice owns. Particle pool already existed.
- **Adaptive quality** (`createAdaptiveQuality` in physics.js, fed
  raw frame ms in loop.js): 45 consecutive frames >20ms steps the
  effective quality down one profile (max −2, never above the user's
  setting); 240 consecutive frames <12.5ms steps it back up. Single
  spikes / tab switches are ignored. Currently drives snow/ambient
  particle density in loop.js (`G._qualEff`); render.js still reads
  the user's `G.S.qual` — wiring render to `G._qualEff` is deferred
  to the render slice (not owned here).

## Measured numbers

Per region (plats after `applyRegion`: authored + walls/barriers):

| Region | plats | collide µs | segment µs | point µs | sep-12 clustered µs | sim-core-12 µs |
|---|---|---|---|---|---|---|
| frostfall | 56 | 0.64 | 0.27 | 0.08 | 17.2 | 22.4 |
| cathedral | 54 | 0.51 | 0.22 | 0.07 | 10.9 | 26.7 |
| crimson | 42 | 0.43 | 0.20 | 0.07 | 10.0 | 37.7 |
| ashen | 49 | 0.68 | 0.21 | 0.06 | 10.4 | 20.8 |
| abyss | 47 | 0.48 | 0.21 | 0.05 | 10.7 | 28.1 |

sim-core-12 = 12 bodies × (collide + LOS segment) + one separation
pass: **0.02–0.04 ms** of the 16.7ms frame budget on this VM. Even
10× slower on a phone, sim collision/LOS/separation is not the
frame cost; render and particles are the suspects, and only
`__wdPerf` on device can split them.

Stress (synthetic, beyond any authored region):

| Case | Before (brute) | After (hash) |
|---|---|---|
| collide, 2000 plats | 13.7 µs | 3.6–5.3 µs |
| segment, 2000 plats | 11.4 µs | 1.5 µs |
| point, 2000 plats | 14.7 µs | 0.25 µs |
| separation, 60 clustered | O(n²) scan | 203 µs/pass |

Honest limits:

- At authored scale (42–56 plats) the hash is roughly neutral for
  `collide` (map/sort overhead vs a tiny scan; pre-change single-run
  numbers were 0.3–1.6 µs, same band). It wins on point/segment
  queries, on separation wall tests, and it removes the scaling
  cliff if regions grow denser. It is not a phone-FPS fix by itself.
- Separation worst case is a fully clustered pack (every pair
  pushes + wall query): 12 clustered ≈ 10–17 µs, 60 clustered
  ≈ 203 µs. Authored packs are ~11 enemies spread over a region.
- No render benchmark here: canvas draw, sprite cache and parallax
  cost live in render.js/art (other slices). Frame pacing QA =
  `__wdPerf.snapshot()` in browser, debug HUD (backtick) shows the
  same stats live.
- Memory: hash holds one index per plat per overlapped cell
  (long ground plats span many cells; ~hundreds of entries/region)
  plus reused scratch arrays. No per-frame growth by design;
  not heap-profiled.

## Feel constants (measured, `FEEL` in physics.js)

- Jump (`simulateJump`, exact collide gravity profile + jump cut):
  tap (0.05s hold) 49px / 0.36s air / lands 554px/s; medium
  (0.16s) 93px / 0.49s / 760; full hold 126px / 0.68s / 889.
  Full-hold height unchanged from v8.3 (level gaps stay valid);
  released rise gravity ×1.25 + cut ×0.45 makes tap jumps distinct;
  apex hang ×0.55 inside |vy|<90 held; fall ×1.65; down-held
  fast-fall ×2.15 capped 1140.
- Ground/air damp rates (player.js, pinned in `FEEL`): ground
  accel 17 (90% speed in 0.135s), turn 26 (0.089s), decel 9
  (0.256s); air accel 7.5 (0.307s), air decel 2.4 (0.959s drift).
- Landing tiers by impact speed: soft ≤560, firm ≤800, heavy ≤980
  (a full-hold jump lands heavy), brutal >980 (fast-fall/long
  drop): squash 0.10/0.16/0.22/0.28s, camera dip 0/3/4/8px.
- Camera: velocity lookahead ×0.34 clamped ±92 + facing bias 26,
  lookahead smoothed (rate 6/s, 2.6 reduced-motion), position
  k=5.2 (2.6 reduced), boss bias 0.18 clamped ±280, landing dip.
- Combat: hitstop 0.03+0.03/poise capped 0.14 at 0.06 time scale;
  shake trauma 0.10+0.07/poise capped 0.6, decay 1.8/s, render
  amplitude trauma²×11px. Dash/roll profiles pinned in `FEEL.dash`.
- Foot planting: run phase is distance-locked (stride 118px), so
  planted-foot ground speed is zero if the sprite stride matches;
  sprite-side stride verification belongs to the art slice.

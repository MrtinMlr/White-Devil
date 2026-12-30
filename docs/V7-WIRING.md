# White Devil v7 — wiring `js/systems/extras.js` (slice C, AUDIT3 ideas 26–105)

`extras.js` is pure logic + data (no DOM, no game state). **Status
(2026-12-30, v7.2 slice C): wiring DONE in v7/v7.1** — save, HUD, menu
panels, arena/challenges/daily, boss replay and speedrun all import it;
this file is kept as the historical integrator recipe. Coverage:
`node tests/extras.test.mjs` (33 tests) + challenge/daily/arena integration
through save round-trips in `tests/run.mjs` (39 tests). CI runs both suites
(`.github/workflows/test.yml`).

> Parallel-work note (2026-12-30): `js/systems/difficulty.js`, `quests.js`,
> `registry.js` appeared while this slice was written, and progression/
> narrative gained the quest-reward items, new-enemy resistances/loot and
> `ashen_warden_soul`/`abyss_sovereign_soul`. Where those modules land, prefer
> them and delete the duplicate helper here (`DIFFICULTIES`,
> `collectContentIssues`); extras already matches the new IDs.

## 0. Save shape (do first)

State lives at `progress.extras` (see `defaultExtras()`). In `save.js`:
`defaultProgress()` add `extras: null`; in `validateProgress()` add
`p.extras = validateExtras(s.extras)` (import from extras.js — it never
throws on garbage). On load in `menu.js startGame()`:
`G.progress.extras = validateExtras(G.progress.extras)`.
Also strip unknown IDs on load with `progressIdIssues(p, {applyFixes:true})`
(audit3 P0 #13) and log them once in dev builds.
Debounce writes: wrap `saveProgress` in `createDebouncer(saveProgress, 800)`
for kill/pickup bursts; `flush()` on pause/death/region change.

## 1. Content-ID fixes the registry test proves (P0 #1/#11/#15)

`collectContentIssues(regions)` currently reports exactly 14 raw issues:
5 secret-relic IDs (`frost-heart` etc. in region `secrets[].reward`) and
9 region NPC IDs only translated by `menu.js NPC_MAP`. Fix at source
(rename in region files) **or** resolve through `RELIC_ALIASES` /
`NPC_ALIASES` where rewards/dialogue are granted. `collectContentIssues(
regions, {applyFixes:true})` must stay `[]` — CI gate. New-enemy
resistances/loot: merge `ENEMY_RESISTANCE_FALLBACKS`/`ENEMY_LOOT_FALLBACKS`
into progression.js (partially done in parallel) or read via
`resistanceFor()`/`lootFor()`/`damageAfterResistanceX()`.

## 2. Loop (`js/engine/loop.js`) — projectiles (P0 #2)

Replace the `G.projectiles = G.projectiles.filter(...)` block with:

```js
import { stepProjectiles } from '../systems/extras.js';
const { projectiles, hits } = stepProjectiles(G.projectiles, dt, {
  enemies: G.enemies.concat(G.boss ? [G.boss] : []),
  player: { x: P.x, y: P.y, w: 32, h: 44 },
  pointHitsPlatform,
});
G.projectiles = projectiles;
for (const h of hits) {
  if (h.targetId === 'player') hurtPlayer(h.damage, false, h.x,
    { status: h.status, buildup: h.buildup });
  else { const e = findEnemy(h.targetId);
    if (e) hitEnemy(e, h.damage * damageAfterResistanceX(1, h.damageType, e.type), 1); }
}
```

Enemy/boss spawns (`enemies.js`, `boss.js`) and item throws (`menu.js
useItem`) must create shots with `makeProjectile({ownerTeam, damage,
damageType, status, buildup, ground})` instead of raw objects — that is what
makes player shots hit enemies and enemy shots never hit enemies.
Enemy boxes: `{id, x: centre, y: top, w, h}` — add `id`/`w`/`h` in
`mkEnemy` (level.js) if absent.

Per-frame extras tick (in `update(dt)`, play state only):
`extras.focus = decayFocus(extras.focus, dt, G.combatT > 0)`;
rank score `G.rankScore = decayRank(G.rankScore, dt, G.combatT > 0)`;
`extras.bestRankScore = max(...)`. HUD reads `rankFor(G.rankScore)`.

## 3. Combat events (`player.js hitEnemy/hurtPlayer`, `boss.js`)

Feed one place (EventBus optional: `createEventBus()`, emit `kill`, `parry`,
`death`, `bossDown`; handlers below subscribe once in main.js):

- hit landed → `gainMastery(extras.mastery, weapon, masteryXpGain('hit', e.type))`,
  `extras.focus = gainFocus(extras.focus, 'hit')`, `rankEventScore(G.rank, 'hit', moveId)`.
- kill → same with `'kill'`; souls `*= rankFor(score).soulsMul * difficultyFor(extras.difficulty).soulsMul * ngPlusScaling(ngPlus).soulsMul`.
- parry press → grade with `deflectGrade(dtToImpact, stats().parryWindow)`;
  on success open riposte window `grade.riposteWindow`, focus += grade.focus;
  riposte damage `riposteDamage(base, stats().counterMul, grade.grade)`.
- heavy/plunge/skill → `applyArmorBreak(e.breakStacks, kind)`, damage
  `*= armorBreakMul(e.breakStacks)`; limb hits → `limbHit(e.limbs, part, dmg)`,
  apply `effect` to enemy speed/damage when `justCrippled`.
- boss stagger + interact → `finisherCheck({staggered, hp, maxhp})`;
  `execute` kills, else `damageMul` hit and end stagger.
- weapon skill button → `weaponSkillUse(weapon, {focus, masteryXp, cooldownLeft})`;
  on ok set focus/cooldown, spawn arc/projectile with `damageMul × heavy`.
- player death → `extras.deathStats = recordDeath(extras.deathStats,
  {region: G.region, cause, bossId, soulsLost, survivalTime})`;
  echo pickup/loss → `recordEcho(...)`.
- boss death → grant `BOSS_DEFS[id].soulItem` if set; open boss-soul choice
  panel (below). Stance from `stanceFor(P.mor)`; add `STANCES[s].effects`
  into `stats()` effect sum together with `masteryEffects(weapon, level)`,
  `totalRelicEffects(pr.relics)`, `socketEffects(extras.sockets, weapon)`,
  `INFUSIONS[extras.infusions[weapon]].effects`, and multiply attack damage
  by `upgradeDamageMul(extras.weaponUpgrades[weapon])`. All effect maps are
  `EFFECT_KEYS`-shaped, so `computeStats` can sum them unchanged.

## 4. Menu panels (`menu.js openPanel`, bag/shop/journal)

- Achievements tab: render `ACHIEVEMENTS` + `achievementProgress(snapshot,
  extras.achievements)`; hidden ones show `???` until unlocked. After any
  event batch: `const snap = statsSnapshot(pr, extras, runCounters);
  snap.completionPct = completionBreakdown(pr, extras, totals).pct;
  for (const id of evaluateAchievements(snap, extras.achievements)) {
  extras.achievements.push(id); toast(ACHIEVEMENT_BY_ID[id].name[L()]); }`
  `runCounters` = live `{kills, parries, ripostes, noHitBossKills,
  riskBossKills, deathlessRegions, echoesRecovered}` kept on `G`.
- Blacksmith (P0 #19): tabs Upgrade (`upgradeCost/upgradeWeapon`, discount
  0.25 if `ember_sigil` owned), Infuse (`INFUSIONS/infuseWeapon`), Craft
  (`RECIPES/canCraft/craft`, station filter), Sockets (`GEMS/socketGem/
  unsocketGem`, cap `socketsForUpgrade(level)`), Respec (`respec`).
  On success write back returned `items`/`souls`, `extras.crafted++` for
  craft, `applyStats()`, `saveProgress()`.
- Merchant: stock `merchantStock(G.region, pr.ngPlus)`; sell button per bag
  item at `sellPrice(id)` (P0 #18); guard with `shopPriceCheck(stock)`.
- Relics tab: show `setProgress(pr.relics)` tiers; risk relics
  (`RISK_RELICS`) listed with penalty text; equip slot cost = `slotCost`.
- Boss-soul panel: `BOSS_SOUL_CHOICES[soulItem]` buttons →
  `bossSoulChoice(...)`; apply `gain` (souls/relic/skill/focusMaxBonus).
- Journal: `completionBreakdown(pr, extras, {secrets, shrines})` (totals
  from loaded regions), `deathStatsSummary(extras.deathStats)`,
  secret-ending hint = `secretEndingCheck(pr, extras).missing` count only.
- Challenges/arena/daily menu: `CHALLENGES`, `ARENA_WAVES` via `arenaWave(n)`
  spawning into training arena, `dailyChallenge()` card; evaluate with
  `evaluateChallenge(id, runStats)`, grant `reward`, record
  `extras.challengesDone` / `arenaBestWave` / `dailyBest[date]`.
- NG+ button on ending screen: `G.progress = startNgPlus(pr)` then
  `ngPlusScaling(pr.ngPlus)` applied to enemy/boss hp/damage/souls in
  level.js (replaces ad-hoc `*1.4` boss hp). Difficulty select writes
  `extras.difficulty`; loop multiplies enemy damage/hp by `difficultyFor()`.

## 5. HUD (`hud.js updateHUD`)

Add: focus bar (`extras.focus / FOCUS_MAX`, flash when ≥ weapon-skill cost),
rank letter + fill (`rankFor(G.rankScore)`), mastery level pips for current
weapon (`masteryInfo(xp)`), boss weak-point/stagger finisher prompt when
`finisherCheck(...).ok`. Keep DOM writes cached like existing HUD.

## 6. Ending

At last gate, before `endingFor(...)`: if
`secretEndingCheck(pr, extras).eligible` offer the 5th ending
`SECRET_ENDING` (`white_devil`); record into `pr.endings`.

## 7. Tests / CI

Done (audit4 #12): CI runs `node tests/run.mjs` **and**
`node tests/extras.test.mjs`, then `node --check` on every `js/**/*.js`.

## Deferred (honest, not in extras.js)

Sprite-sheet hero/equipment visuals, parallax/cinematic camera, spatial
audio, morality music, water/weather/lighting, destructibles, patrol AI,
companion NPCs, secret boss arena art — presentation/AI work needing the
render and entity layers; extras provides only their logic hooks (arena
waves, challenge rules, ghost samples `recordGhostSample/ghostAt`,
speedrun splits, `frameBudget` perf check).

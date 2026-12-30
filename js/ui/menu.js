import { G, P, resetPlayerTransientState } from '../core/state.js';
import { $, clamp, W, Bus } from '../core/utils.js';
import { I18N, applyLang } from '../core/i18n.js';
import { audio, sfx, AudioSys, setVolumes } from '../audio.js';
import { WORLD, GY, shrines, reset, loadRegion, ENEMY_STATS } from '../world/level.js';
import { burst, addShake } from '../systems/particles.js';
import { toast, setBossName } from './hud.js';
import { saveProgress, hasSave, saveSettings, saveLang, loadSave, clearSave,
  defaultProgress, slotInfo, setActiveSlot, canStartNgPlus,
  startNgPlus } from '../systems/save.js';
import { shiftMorality, MORALITY, recordDecision, endingId, recordNpcTalk,
  factionEffects, shopPrice, addNpcTrust } from '../systems/morality.js';
import { WEAPONS, RELICS, SKILLS, SKILL_BY_ID, ITEMS, canUnlock, equipRelic,
  DEFAULT_RELIC_SLOTS, weaponStateOf, upgradeWeapon, infuseWeapon,
  craftItem, sellItem, sellPrice, sellableItems, upgradeCost, INFUSIONS,
  CRAFT_RECIPES, makePlayerProjectile, weaponTier, REGION_MATERIAL_DROPS,
  ENEMY_RESISTANCES, ENEMY_LOOT } from '../systems/progression.js';
import { NPCS, QUESTS, ENDINGS, FACTIONS, visibleCodex,
  codexCompletion, npcGreeting } from '../systems/narrative.js';
import { startQuest, claimQuest, questStatus, visibleQuests,
  discoverSecretQuests, questObjectiveHud } from '../systems/quests.js';
import { REGION_NPC_MAP } from '../systems/registry.js';
import { fastTravelTarget } from '../world/level.js';
import { validateExtras, ACHIEVEMENTS, BOSS_SOUL_CHOICES, bossSoulChoice,
  secretEndingCheck, SECRET_ENDING, completionBreakdown, deathStatsSummary,
  merchantStock, GEMS, socketGem, unsocketGem, socketSummary, RELIC_SETS,
  setProgress, formatEffects, RECIPES, canCraft, craft, respec, respecCost,
  CHALLENGES, CHALLENGE_BY_ID, challengeStart,
  ARENA_WAVES, arenaWave, arenaReward, arenaStart, arenaWaveCleared,
  arenaAbort, arenaAdvance, dailyChallenge, DAILY_MODIFIERS,
  BOSS_IDS, BOSS_DEFS, BOSS_REPLAY_MODS, formatTime,
  speedrunStart, speedrunSplit, speedrunFinish, speedrunElapsed,
  recordGhostSample, pruneGhost, regionDropTable, resolveStance, STANCES }
  from '../systems/extras.js';
import { extras, questEvent, checkAchievements,
  recordEchoOutcome, challengeEvent } from '../systems/live.js';
import { applyStats, stats } from '../entities/player.js';
import { releaseAll } from '../input.js';
import { store } from '../core/storage.js';
// Full-game UI: menu, slots, map, inventory, skills, journal, dialogue,
// shop/blacksmith, shrine fast-travel, settings, pause, death, endings.
const panels = ['menu', 'settings', 'extras', 'pause', 'choice', 'over', 'end',
  'loading', 'story', 'dialogue', 'mapPanel', 'bagPanel', 'skillsPanel',
  'journalPanel', 'shopPanel', 'slotsPanel', 'shrinePanel'];
let setReturn = 'menu', panelReturn = 'play';
const L = () => G.lang;
// ================= v7.1 menus/economy/narrative slice =================
// Beautiful gothic UI (Martin: «دیزاین قشنگی میخوام»): ornate frames,
// layered gradients, gold filigree corners, gem glyphs, hover/press
// states. Style is injected from here because css/style.css belongs to
// another slice; classes are wd71-* plus a restyle of .cell/.grid/.card
// so every existing panel (bag/shop/journal/shrine/skills/map) inherits
// the same ornate language. Hollow Knight / Blasphemous reference.
const fa = () => L() === 'fa';
const T = (f, e) => (fa() ? f : e);
const esc = v => String(v ?? '').replace(/[&<>"]/g,
  c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
function injectWd71Style() {
  if (document.getElementById('wd71-style')) return;
  const st = document.createElement('style');
  st.id = 'wd71-style';
  st.textContent = `
.card.wide{width:min(760px,96%);background:
 radial-gradient(ellipse 90% 46% at 50% -6%,rgba(240,212,138,.14),transparent 62%),
 radial-gradient(ellipse 70% 60% at 50% 112%,rgba(122,79,208,.13),transparent 65%),
 linear-gradient(180deg,rgba(30,24,46,.97),rgba(13,10,22,.98) 58%,rgba(9,7,16,.99));
 border:1px solid rgba(216,198,144,.55);border-radius:4px;
 box-shadow:0 24px 70px rgba(0,0,0,.85),0 0 0 1px rgba(0,0,0,.7),
  inset 0 0 0 1px rgba(240,212,138,.14),inset 0 1px 0 rgba(255,243,207,.16),
  inset 0 -28px 44px rgba(0,0,0,.45)}
.panelHead h2{text-shadow:0 0 18px rgba(240,212,138,.35),0 2px 3px #000}
.secHead{letter-spacing:.02em}
.secHead::before{content:'◆';font-size:10px;color:var(--gold);
 text-shadow:0 0 8px rgba(240,212,138,.8)}
.grid{gap:10px}
.cell{position:relative;border-radius:4px;padding:11px 13px;
 background:linear-gradient(165deg,rgba(46,37,66,.92),rgba(22,17,36,.95) 55%,rgba(14,11,24,.97));
 border:1px solid rgba(201,164,74,.38);
 box-shadow:inset 0 1px 0 rgba(255,243,207,.09),inset 0 -14px 22px rgba(0,0,0,.38),
  0 4px 14px rgba(0,0,0,.35);
 transition:transform .16s ease,border-color .16s ease,box-shadow .16s ease}
.cell::before,.cell::after{content:'';position:absolute;width:11px;height:11px;
 pointer-events:none;opacity:.85;transition:opacity .16s}
.cell::before{top:3px;inset-inline-start:3px;
 border-top:1px solid var(--gold);border-inline-start:1px solid var(--gold)}
.cell::after{bottom:3px;inset-inline-end:3px;
 border-bottom:1px solid var(--gold);border-inline-end:1px solid var(--gold)}
.cell:hover{transform:translateY(-2px);border-color:rgba(240,212,138,.8);
 box-shadow:inset 0 1px 0 rgba(255,243,207,.14),0 8px 22px rgba(0,0,0,.5),
  0 0 18px rgba(240,212,138,.16)}
.cell.sel{outline:none;border-color:var(--gold);
 background:linear-gradient(165deg,rgba(84,62,24,.95),rgba(42,30,14,.96) 60%,rgba(24,17,8,.98));
 box-shadow:0 0 22px rgba(240,212,138,.28),inset 0 0 24px rgba(240,212,138,.12)}
.cell button{border-radius:3px;padding:6px 16px;cursor:pointer;
 background:linear-gradient(180deg,#5c431a,#2c1e08 70%,#1c1206);
 border:1px solid rgba(240,212,138,.75);color:#ffeec2;
 box-shadow:inset 0 1px 0 rgba(255,243,207,.35),0 3px 9px rgba(0,0,0,.5);
 transition:filter .14s,transform .1s,box-shadow .14s}
.cell button:hover:not(:disabled){filter:brightness(1.3);
 box-shadow:inset 0 1px 0 rgba(255,243,207,.4),0 0 14px rgba(240,212,138,.45)}
.cell button:active:not(:disabled){transform:scale(.96)}
.cell button:disabled{cursor:default}
.statBar span{background:linear-gradient(180deg,rgba(52,42,72,.92),rgba(20,16,34,.95));
 border-color:rgba(216,198,144,.5);box-shadow:inset 0 1px 0 rgba(255,243,207,.12),
  0 3px 10px rgba(0,0,0,.4)}
.wd-hero{position:relative;text-align:center;padding:14px 16px 12px;margin:2px 0 6px;
 border:1px solid rgba(216,198,144,.5);border-radius:4px;
 background:radial-gradient(ellipse 80% 120% at 50% -20%,rgba(240,212,138,.2),transparent 60%),
  linear-gradient(180deg,rgba(44,34,62,.95),rgba(16,12,28,.97));
 box-shadow:inset 0 0 0 1px rgba(0,0,0,.6),inset 0 0 34px rgba(0,0,0,.5)}
.wd-hero::before,.wd-hero::after{content:'◆';position:absolute;top:50%;
 transform:translateY(-50%) rotate(45deg);color:var(--gold);font-size:11px;
 text-shadow:0 0 10px rgba(240,212,138,.9)}
.wd-hero::before{inset-inline-start:12px}.wd-hero::after{inset-inline-end:12px}
.wd-hero b{display:block;font-size:clamp(17px,3.4vw,22px);color:#fff3cf;
 letter-spacing:.04em;text-shadow:0 0 16px rgba(240,212,138,.45),0 2px 3px #000}
.wd-hero span{display:block;margin-top:3px;font-size:12.5px;color:#cfc2a0;line-height:1.8}
.wd-chip{display:inline-block;margin:2px 2px 0;padding:1px 10px;border-radius:999px;
 font-size:11px;line-height:1.7;color:#ffe9b0;border:1px solid rgba(216,198,144,.55);
 background:linear-gradient(180deg,rgba(70,54,20,.85),rgba(28,20,8,.9))}
.wd-chip.bad{color:#ffb3a3;border-color:rgba(224,120,100,.65);
 background:linear-gradient(180deg,rgba(84,26,20,.85),rgba(34,10,8,.92))}
.wd-chip.good{color:#c9f0d2;border-color:rgba(120,200,150,.55);
 background:linear-gradient(180deg,rgba(24,62,38,.85),rgba(10,28,16,.92))}
.wd-chip.dim{color:#a99c7d;border-color:rgba(160,145,110,.4)}
.wd-pips{display:inline-flex;gap:4px;vertical-align:middle;margin:0 4px}
.wd-pips i{width:9px;height:9px;transform:rotate(45deg);display:block;
 border:1px solid rgba(216,198,144,.6);background:rgba(20,16,30,.9)}
.wd-pips i.on{background:linear-gradient(135deg,#fff3cf,var(--gold));
 box-shadow:0 0 8px rgba(240,212,138,.85)}
.wd-bar{height:7px;margin:7px 0 3px;border:1px solid rgba(201,164,74,.5);
 border-radius:99px;overflow:hidden;background:rgba(8,6,14,.9);
 box-shadow:inset 0 1px 3px #000}
.wd-bar i{display:block;height:100%;border-radius:99px;
 background:linear-gradient(90deg,var(--gold-lo),var(--gold-hi),#fff3cf);
 box-shadow:0 0 10px rgba(240,212,138,.75);transition:width .35s ease}
.wd-gem{display:inline-block;vertical-align:-4px;margin-inline-end:5px;
 filter:drop-shadow(0 0 6px currentColor)}
.wd-tier{display:inline-block;padding:0 10px;border-radius:999px;font-size:11px;
 border:1px solid currentColor;background:rgba(10,8,18,.75)}
.wd-sock{display:inline-flex;align-items:center;justify-content:center;
 width:34px;height:34px;margin:3px;border-radius:50%;vertical-align:middle;
 border:1px solid rgba(216,198,144,.65);
 background:radial-gradient(circle at 50% 34%,rgba(70,58,92,.95),rgba(14,11,24,.97) 78%);
 box-shadow:inset 0 0 10px rgba(0,0,0,.7),0 0 10px rgba(240,212,138,.18)}
.wd-sock.empty{opacity:.45;border-style:dashed}
.wd-modchip{cursor:pointer;user-select:none}
.wd-modchip.on{color:#1c1206;background:linear-gradient(180deg,#ffe9a8,var(--gold));
 box-shadow:0 0 14px rgba(240,212,138,.6)}
.wd-split{display:flex;justify-content:space-between;gap:10px;padding:5px 12px;
 border-bottom:1px solid rgba(201,164,74,.22);font-family:var(--fa);font-size:13px}
.wd-split b{color:#f2ead6}.wd-split .gold{color:var(--gold-hi);
 text-shadow:0 0 9px rgba(240,212,138,.7)}
.wd-time{font-family:var(--serif);font-size:clamp(20px,4.4vw,30px);color:#fff3cf;
 letter-spacing:.08em;text-shadow:0 0 18px rgba(240,212,138,.55);direction:ltr}
.wd-outcome{display:block;width:100%;text-align:start;margin-top:7px}
.wd-outcome small{display:block;color:#cfc2a0;line-height:1.75;margin-top:2px}
.dlg{border:1px solid rgba(216,198,144,.55);
 background:radial-gradient(ellipse 90% 130% at 50% -30%,rgba(240,212,138,.13),transparent 60%),
  linear-gradient(180deg,rgba(30,24,46,.97),rgba(12,9,20,.98));
 box-shadow:0 18px 50px rgba(0,0,0,.8),inset 0 0 0 1px rgba(0,0,0,.6),
  inset 0 1px 0 rgba(255,243,207,.14)}
.dlgName{border:1px solid rgba(216,198,144,.6);border-radius:999px;
 background:linear-gradient(180deg,rgba(70,54,20,.92),rgba(28,20,8,.95));
 box-shadow:0 0 14px rgba(240,212,138,.25)}
.wd-grid2{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(250px,100%),1fr));gap:10px;text-align:start}
@media(max-height:430px){.card.wide{width:min(720px,97%);max-height:94%}.cell{padding:8px 10px}.wd-hero{padding:9px 12px 8px}
 .wd-sock{width:28px;height:28px}}
@media(prefers-reduced-motion:reduce){.cell,.cell button{transition:none}
 .cell:hover{transform:none}}`;
  document.head.appendChild(st);
}
const GEM_COLORS = { frost_gem: '#9fd4ff', ember_gem: '#ff8a3a',
  soul_gem: '#f0d48a', iron_gem: '#c8d2de', grave_gem: '#b48ae0' };
const gemSvg = (color, size = 17) =>
  `<svg class="wd-gem" width="${size}" height="${size}" viewBox="0 0 24 24" style="color:${color}" aria-hidden="true"><path d="M12 2 L20 9 L12 22 L4 9 Z" fill="${color}" opacity=".9"/><path d="M4 9 H20 M12 2 L8.5 9 L12 22 L15.5 9" stroke="rgba(255,255,255,.75)" fill="none" stroke-width="1.1"/></svg>`;
const chip = (txt, cls = '') => `<span class="wd-chip ${cls}">${esc(txt)}</span>`;
const fxChips = effects => formatEffects(effects, L()).map(t =>
  chip(t, t.includes('−') || /-\d/.test(t) ? 'bad' : 'good')).join('');
const pips = (on, total) => `<span class="wd-pips">${Array.from(
  { length: total }, (_, i) => `<i class="${i < on ? 'on' : ''}"></i>`).join('')}</span>`;
const secHead = (icon, title) =>
  `<h3 class="secHead">${icon} ${esc(title)}</h3>`;
const hero = (title, sub) =>
  `<div class="wd-hero"><b>${esc(title)}</b><span>${esc(sub)}</span></div>`;
const tierBadge = level => { const t = weaponTier(level);
  return `<span class="wd-tier" style="color:${t.color};box-shadow:0 0 12px ${t.glow}">${esc(t.name[L()])} +${level}</span>`; };
const soulsTxt = n => `✦ ${n} ${T('روح', 'souls')}`;
function itemName(id) { return ITEMS[id]?.name[L()] || id; }
function costTxt(cost, items) {
  return Object.entries(cost || {}).map(([id, n]) =>
    `${itemName(id)} ×${n} (${items?.[id] || 0})`).join(' + ');
}
// ---- v7.1 runtime: arena waves, challenge/daily tracking, speedrun
// splits, ghost recording. One 200ms ticker (menu-owned) so loop.js and
// level.js need no hooks: it samples G/P state the game already keeps.
let wdTicker = null, arenaEnemies = [], arenaRegion = null,
  lastRegionSeen = null, ghostTick = 0, replayWatch = null,
  arenaSpawning = false;
const selectedReplayMods = new Set();
function grantReward(reward) {
  const pr = G.progress; if (!pr || !reward) return;
  if (reward.souls) P.souls += reward.souls;
  if (reward.relic && RELICS[reward.relic] &&
      !pr.relicsOwned.includes(reward.relic)) {
    pr.relicsOwned.push(reward.relic);
    toast('◆ ' + RELICS[reward.relic].name[L()]); }
  if (reward.item && ITEMS[reward.item])
    pr.items[reward.item] = Math.min(ITEMS[reward.item].stack,
      (pr.items[reward.item] || 0) + (reward.itemCount || 1));
}
function discoverSecretsToast() {
  if (!G.progress) return;
  for (const id of discoverSecretQuests(G.progress, { morality: P.mor })) {
    const q = QUESTS.find(x => x.id === id);
    toast(T('مأموریت پنهان کشف شد: ', 'Secret quest discovered: ') +
      (q?.title[L()] || id)); sfx.shrine();
  }
}
// audit4 #5: wave 10 boss rematch is ASYNC — await the {ok} result, never
// treat the Promise as truthy. On ok the replay travel moved us, so the
// arena region follows; on !ok (boss not yet defeated) an elite finale
// spawns instead, honestly labelled by the wave toast.
async function spawnArenaWave(wave) {
  if (arenaSpawning) return;
  arenaSpawning = true;
  try {
    const types = arenaWave(wave);
    arenaEnemies = [];
    for (let i = 0; i < types.length; i++) {
      const type = types[i];
      if (type === 'boss') {
        const r = await G.bossReplayApi?.startBossReplay?.('frost-guardian', []);
        if (r?.ok && G.boss) {
          arenaRegion = G.region;
          const ex = extras();
          if (ex.arena) { ex.arena.region = G.region; }
          arenaEnemies.push(G.boss);
          continue;
        }
        spawnArenaEnemy('brute', i, true);
        spawnArenaEnemy('shade', i + 1, true);
        continue;
      }
      spawnArenaEnemy(type, i, wave >= 7);
    }
    const ex = extras();
    if (ex.arena?.active && ex.arena.wave === wave) {
      ex.arena.phase = 'fighting'; ex.arena.nextWaveAt = 0;
      saveProgress();
    }
    toast(T(`موج ${wave} میدان`, `Arena wave ${wave}`) + ' ◆ ' +
      types.join(' · '));
  } finally { arenaSpawning = false; }
}
function spawnArenaEnemy(type, i, elite) {
  const st = ENEMY_STATS[type] || ENEMY_STATS.husk;
  const side = i % 2 ? 1 : -1;
  const hp = Math.round(st.hp * (elite ? 1.9 : 1.25));
  const e = { type, x: clamp(P.x + side * (190 + i * 70), 60, WORLD - 60),
    y: GY - st.h, vx: 0, vy: 0, hp, maxhp: hp, poise: st.poise,
    maxPoise: st.poise, dir: -side, t: i, state: 'idle', st: 0,
    cd: type === 'cultist' || type === 'acolyte' ? 1 : 0, hurt: 0,
    home: P.x + side * 220, dead: false, hitDone: false, alert: 1,
    elite: !!elite, souls: Math.round(st.souls * (elite ? 2.5 : 1.2)),
    status: {}, arena: true,
    resistances: ENEMY_RESISTANCES[type] || null,
    loot: ENEMY_LOOT[type] || null, damageMul: 1 };
  G.enemies.push(e); arenaEnemies.push(e);
}
export function startArena() {
  const pr = G.progress; if (!pr) return;
  const ex = extras();
  ex.arena = { ...arenaStart(G.playTime || 0, G.region),
    ghostBest: ex.arena?.ghostBest || [] };
  arenaRegion = G.region; ghostTick = 0;
  G.state = 'play'; show(null);
  spawnArenaWave(1);
  toast(T('میدان آغاز شد — موج‌ها را زنده بمان!',
    'The arena begins — survive the waves!'));
  saveProgress();
}
// audit4 #6/#7: intermission is a persisted play-time deadline checked by
// this ticker (pause/menu freezes playTime, so it cannot stall or fire
// early); no setTimeout anywhere in the arena flow.
function arenaTick() {
  const ex = extras(), ar = ex.arena;
  if (!ar?.active) return;
  arenaRegion = ar.region || arenaRegion;
  if (P.dead || (arenaRegion && G.region !== arenaRegion)) {
    ex.arena = arenaAbort(ar); arenaEnemies = [];
    toast(T('میدان رها شد.', 'Arena abandoned.')); saveProgress(); return;
  }
  if (++ghostTick % 2 === 0) // ~2.5 samples/sec at 200ms ticker
    ar.ghost = pruneGhost(recordGhostSample(ar.ghost,
      (G.playTime || 0) - ar.startedPlayTime, P.x, P.y));
  if (ar.phase === 'intermission') {
    const adv = arenaAdvance(ar, G.playTime || 0);
    if (adv.ready) { ex.arena = adv.arena; saveProgress();
      spawnArenaWave(adv.arena.wave); }
    return;
  }
  if (ar.phase === 'spawning') { // reload landed mid-spawn: respawn wave
    if (!arenaSpawning && !arenaEnemies.length) spawnArenaWave(ar.wave);
    return;
  }
  if (arenaEnemies.length && arenaEnemies.every(e => !e || e.dead)) {
    const r = arenaWaveCleared(ar, G.playTime || 0);
    ex.arena = r.arena;
    ex.arenaBestWave = Math.max(ex.arenaBestWave || 0, r.clearedWave);
    grantReward(r.reward); sfx.shrine(); checkAchievements();
    toast(T(`موج ${r.clearedWave} تمام شد! +${r.reward.souls} روح`,
      `Wave ${r.clearedWave} cleared! +${r.reward.souls} souls`));
    arenaEnemies = [];
    challengeEvent({ type: r.done ? 'arena_completed' : 'arena_wave_cleared',
      region: G.region, wave: r.clearedWave }); // rank_s_arena objective
    if (r.done) toast(T('قهرمان میدان! شبح بهترین اجرا ذخیره شد.',
      'Arena champion! Best-run ghost saved.'));
    saveProgress();
  }
}
// Reload restore (audit4 #7/#8), called from startGame after the region
// loads: arena resumes its persisted wave/phase in its region or cancels
// cleanly elsewhere; a pending boss replay re-arms its watcher with the
// persisted start time (level.js settle pays the reward exactly once).
function restoreTrials() {
  const ex = extras(), ar = ex.arena;
  arenaEnemies = [];
  if (ar?.active) {
    if (ar.region && ar.region !== G.region) {
      ex.arena = arenaAbort(ar);
      toast(T('میدان رها شد.', 'Arena abandoned.'));
    } else {
      arenaRegion = ar.region || G.region;
      ex.arena.region = arenaRegion;
      if (ar.phase === 'fighting' || ar.phase === 'spawning') {
        ex.arena.phase = 'spawning'; // enemies did not survive reload
        spawnArenaWave(ar.wave);
        toast(T(`میدان ادامه دارد — موج ${ar.wave}`,
          `Arena resumed — wave ${ar.wave}`));
      } else if (ar.phase === 'intermission') {
        toast(T(`میدان ادامه دارد — موج ${ar.wave} در راه است`,
          `Arena resumed — wave ${ar.wave} incoming`));
      }
    }
    saveProgress();
  }
  const br = ex.bossReplay;
  if (br?.bossId) replayWatch = { bossId: br.bossId,
    mods: [...(br.mods || [])],
    startPlayTime: Math.min(br.startedPlayTime || 0, G.playTime || 0),
    sawBoss: !!(G.boss && G.boss.id === br.bossId && !G.boss.dead) };
}
export function startChallenge(challengeId, opts = {}) {
  const pr = G.progress; if (!pr) return null;
  const ex = extras(), def = CHALLENGE_BY_ID[challengeId];
  if (!def) return null;
  // Region enforcement: daily always; region-kind pins the start region;
  // boss/arena/run kinds are free-roam unless daily pins them.
  const region = opts.daily ? opts.region
    : def.kind === 'region' ? (opts.region || G.region) : null;
  const fists = def.rule.weapon === 'none';
  const r = challengeStart(challengeId, { region,
    mods: opts.mods || [], daily: opts.daily || null,
    playTime: G.playTime || 0,
    worldMods: opts.worldMods || {},
    prevWeapon: fists && pr.weapon !== 'none' ? pr.weapon : null,
    baseline: { kills: ex.counters.kills, deaths: G.deaths || 0,
      damageTaken: 0, flasksUsed: 0 } });
  if (!r.ok) { toast(T('چالش آغاز نشد: ', 'Challenge not started: ') +
    r.reason); return r; }
  ex.challengeMods = r.challengeMods;
  if (fists) { pr.weapon = 'none'; applyStats(); } // real unarmed weapon
  toast(T('چالش آغاز شد: ', 'Challenge started: ') + def.name[L()] +
    (region ? ' · ' + (REGION_NAMES[region]?.[fa() ? 0 : 1] || region) : ''));
  saveProgress();
  return r;
}
// audit4 #1: there is no claim. Completion is the objective event
// (live.challengeEvent); this stays only to answer old callers honestly.
export function claimChallenge() {
  const cm = extras().challengeMods;
  if (!cm?.challenge) return null;
  toast(T('هدف چالش هنوز انجام نشده — پاداش با انجام هدف داده می‌شود.',
    'Objective not done yet — the reward pays on the objective event.'));
  return { ok: false, met: false, reason: 'objective-not-met',
    challenge: cm.challenge };
}
export function abandonChallenge() {
  const ex = extras(), cm = ex.challengeMods;
  if (cm?.prevWeapon && G.progress?.weapon === 'none') {
    G.progress.weapon = cm.prevWeapon; applyStats(); }
  ex.challengeMods = null; saveProgress();
  toast(T('چالش رها شد.', 'Challenge abandoned.'));
}
export async function startBossReplay(bossId, mods = []) {
  const pr = G.progress; if (!pr) return { ok: false, reason: 'no-progress' };
  const ex = extras();
  const r = await G.bossReplayApi?.startBossReplay?.(bossId, mods); // {ok} contract
  if (!r?.ok) {
    toast(T('نبرد دوباره ممکن نیست: ', 'Rematch unavailable: ') +
      (r?.reason || 'no-hook'));
    return r || { ok: false, reason: 'no-hook' };
  }
  replayWatch = { bossId, mods: [...mods],
    startPlayTime: ex.bossReplay?.startedPlayTime ?? (G.playTime || 0),
    sawBoss: false };
  G.state = 'play'; show(null); applyStats();
  saveProgress();
  return r;
}
function replayTick() {
  if (!replayWatch) return;
  const ex = extras();
  if (G.boss && G.boss.id === replayWatch.bossId && !G.boss.dead)
    replayWatch.sawBoss = true;
  // Observe only: level.js settleBossDown records best/wins and pays the
  // anti-farm reward exactly once (also after a reload). Paying here too
  // was the double-reward bug.
  if (replayWatch.sawBoss && ex.bossReplay?.bossId !== replayWatch.bossId) {
    const secs = Math.max(1, (G.playTime || 0) - replayWatch.startPlayTime);
    toast(T(`پیروزی در نبرد دوباره! ${formatTime(secs)}`,
      `Rematch won! ${formatTime(secs)}`));
    sfx.shrine(); checkAchievements(); applyStats();
    replayWatch = null;
  }
  if (P.dead) replayWatch = null; // bossId persists: retry after respawn
}
function speedrunTick() {
  const ex = extras();
  if (lastRegionSeen && G.region !== lastRegionSeen && ex.speedrun?.running) {
    const r = speedrunSplit(ex.speedrun, lastRegionSeen, G.playTime || 0);
    ex.speedrun = r.speedrun;
    if (r.split) toast(T(`اسپلیت ${REGION_NAMES[r.split.region][0]}: `,
      `Split ${REGION_NAMES[r.split.region][1]}: `) +
      formatTime(r.split.time) +
      (r.split.delta !== null
        ? ` (${r.split.delta <= 0 ? '−' : '+'}${Math.abs(r.split.delta)}s)` : ''));
    saveProgress();
  }
  lastRegionSeen = G.region;
}
function startWdTicker() {
  if (wdTicker) return;
  lastRegionSeen = G.region;
  wdTicker = setInterval(() => {
    if (!G.progress || G.state !== 'play') return;
    arenaTick(); replayTick(); speedrunTick();
    discoverSecretsToast();
  }, 200);
}
export function show(id) {
  panels.forEach(p => { const el = $(p); if (el) el.classList.toggle('hidden', p !== id); });
  const inGame = ['play', 'pause', 'choice', 'dialogue', 'story'].includes(G.state) || !!id?.endsWith('Panel');
  $('hud').classList.toggle('hidden', !inGame);
  $('hudR').classList.toggle('hidden', !inGame);
  $('pauseBtn').classList.toggle('hidden', G.state !== 'play');
  $('continueBtn').disabled = !hasSave();
  updateTouch();
}
export function applyTouchVars() { const t = $('touch');
  t.style.setProperty('--btnScale', G.S.btnSize / 100);
  t.style.setProperty('--btnOp', G.S.btnOp / 100); }
export function updateTouch() { const coarse = matchMedia('(pointer:coarse)').matches;
  $('touch').classList.toggle('on',
    G.state === 'play' && (G.S.touch === 'on' || (G.S.touch === 'auto' && coarse))); }
function applyProgressToPlayer() {
  const pr = G.progress;
  P.mor = pr.mor; P.souls = pr.souls; P.flasks = pr.flasks;
  P.maxFlasks = pr.maxFlasks; P.spawn = pr.spawn; P.spawnRegion = pr.spawnRegion;
  G.deaths = pr.deaths; G.playTime = pr.time; G.firstKill = pr.firstKill;
  G.echo = pr.echo; applyStats(); P.hp = clamp(pr.hp, 1, P.maxhp);
  P.flasks = Math.min(P.flasks, P.maxFlasks);
}
export async function startGame(continueSave) {
  audio();
  showLoading(continueSave ? undefined : 'frostfall', 0); // stage 0/3
  try {
    if (continueSave) { const pr = loadSave(); if (!pr) { show('menu'); return; }
      G.progress = pr; applyProgressToPlayer();
      setLoadProgress(33); // stage 1/3 save read
      await loadRegion(pr.region, pr.spawn);
      P.spawn = pr.spawn; P.spawnRegion = pr.spawnRegion; P.x = pr.spawn;
    } else {
      G.progress = defaultProgress(); reset(true); applyStats();
      P.hp = P.maxhp; P.flasks = P.maxFlasks;
      setLoadProgress(33); // stage 1/3 progress ready
      await loadRegion('frostfall', 170);
    }
  } catch (e) { show('menu');
    toast(L() === 'fa' ? 'بارگذاری ناموفق بود' : 'Loading failed'); return; }
  G.progress.extras = validateExtras(G.progress.extras);
  injectWd71Style(); startWdTicker(); discoverSecretsToast();
  G.rank = { score: 0, recent: [] }; G._lifeStart = G.playTime || 0;
  setLoadProgress(100); // stage 3/3 region loaded
  G.state = 'play'; show(null); toast(I18N[L()].hint); sfx.ui();
  restoreTrials(); // arena/boss-replay reload restore (audit4 #7/#8)
  saveProgress();
  checkAchievements();
  if (!continueSave) { const d = G.regionData;
    if (d?.story?.intro) storyCard(d.name[L()], d.story.intro[L()]); }
}
export function pauseGame() { if (G.state !== 'play') return;
  G.state = 'pause'; releaseAll(); renderPauseExtras(); show('pause'); }
// v7.1: pause screen gains the speedrun timer + trials entry (injected,
// index.html belongs to another slice).
function renderPauseExtras() {
  injectWd71Style();
  const pause = $('pause'); if (!pause) return;
  let box = $('wdPauseBox');
  if (!box) {
    box = document.createElement('div'); box.id = 'wdPauseBox';
    box.style.cssText = 'margin-top:14px;text-align:center';
    pause.appendChild(box);
  }
  const ex = G.progress ? extras() : null;
  const sr = ex?.speedrun;
  const cm = ex?.challengeMods;
  box.innerHTML =
    (sr?.running
      ? `<div class="wd-time">⏱ ${formatTime(speedrunElapsed(sr, G.playTime || 0))}</div>
         <div style="color:#cfc2a0;font-size:12.5px">${T('اسپیدران در حال اجراست', 'Speedrun running')}${
           sr.bestTotal ? ' · ' + T('بهترین', 'Best') + ' ' + formatTime(sr.bestTotal) : ''}</div>`
      : sr?.bestTotal
        ? `<div style="color:#cfc2a0;font-size:13px">⏱ ${T('بهترین اسپیدران', 'Best speedrun')}: <span class="wd-time" style="font-size:18px">${formatTime(sr.bestTotal)}</span></div>`
        : '') +
    (cm?.challenge
      ? `<div style="margin-top:6px">${chip('◆ ' + (CHALLENGE_BY_ID[cm.challenge]?.name[L()] || cm.challenge) +
          ' — ' + (CHALLENGE_BY_ID[cm.challenge]?.desc[L()] || ''))}</div>`
      : '') +
    questObjectiveHud(G.progress, L()).slice(0, 2).map(q =>
      `<div style="margin-top:4px;color:#cfc2a0;font-size:12.5px">✦ ${esc(q.title)} — ${esc(q.objective)}${q.need > 1 ? ` (${q.count}/${q.need})` : ''}</div>`).join('') +
    `<nav class="menuList" style="margin-top:10px">
       <button class="mi" id="wdPauseTrials">${T('آزمون‌ها و میدان', 'Trials & Arena')}</button>
     </nav>`;
  const b = $('wdPauseTrials');
  if (b) b.onclick = () => { openPanel('journal'); };
}
export function resumeGame() { G.state = 'play'; releaseAll(); show(null); }
export function toMenu() { G.state = 'menu'; $('bossbar').classList.add('hidden');
  show('menu'); }
const LOAD_TIPS = [
  { fa: 'غلت (K) از میان ضربه‌ها رد می‌شود؛ لحظه آخر بزن تا ضدحمله بگیری.',
    en: 'Roll (K) passes through attacks; a last-moment roll earns a counter.' },
  { fa: 'دروازه هر منطقه با شکست نگهبانش باز می‌شود — نور طلایی یعنی راه باز است.',
    en: 'Each gate opens when its guardian falls — golden light means the way is open.' },
  { fa: 'پایین + حمله، ضربه سنگین است. نگه داشتن حمله هم آن را زنجیر می‌کند.',
    en: 'Down + attack is a heavy strike. Holding attack chains into one too.' },
  { fa: 'زیارتگاه‌ها جان و فلاسک را پر می‌کنند و نقطه بازگشت تو هستند.',
    en: 'Shrines restore health and flasks, and mark your return point.' },
];
let loadTipI = Math.floor(Math.random() * LOAD_TIPS.length);
export function setLoadProgress(pct) { const bar = $('loadBar');
  if (bar) bar.style.width = Math.max(0, Math.min(100, pct)) + '%'; }
export function showLoading(id, pct = 35) {
  const names = { frostfall: ['گذرگاه یخبندان', 'Frostfall Pass'],
    cathedral: ['کلیسای توخالی', 'Hollow Cathedral'],
    crimson: ['جنگل سرخ', 'Crimson Forest'],
    ashen: ['قلعه خاکستر', 'Ashen Fortress'], abyss: ['مغاک', 'The Abyss'] };
  $('loadTxt').textContent = L() === 'fa' ? 'در حال آماده‌سازی…' : 'Preparing…';
  $('loadSub').textContent = names[id] ? names[id][L() === 'fa' ? 0 : 1] : '';
  const tip = $('loadTip');
  if (tip) tip.textContent = LOAD_TIPS[loadTipI++ % LOAD_TIPS.length][L()];
  setLoadProgress(pct); show('loading'); }
export function hideLoading() { setLoadProgress(100);
  if (G.state === 'play') show(null); }
export function storyCard(title, txt) { $('storyTitle').textContent = title;
  $('storyTxt').textContent = txt; G.state = 'story'; show('story'); }
export function showBossBar(boss) { setBossName(boss.name ? boss.name[L()] : I18N[L()].boss);
  $('bossbar').classList.remove('hidden'); }
export function showEnding() {
  const pr = G.progress;
  challengeEvent({ type: 'run_completed', region: 'abyss', final: true });
  if (pr && extras().speedrun?.running) {
    const r = speedrunFinish(extras().speedrun, G.playTime || 0);
    extras().speedrun = r.speedrun;
    setTimeout(() => toast(T('اسپیدران تمام شد: ', 'Speedrun finished: ') +
      formatTime(r.total)), 600);
  }
  const secret = pr && secretEndingCheck(
    { ...pr, mor: P.mor }, extras()).eligible;
  const id = secret ? SECRET_ENDING.id : endingId(), e = ENDINGS[id];
  G.state = 'end';
  if (pr && !pr.endings.includes(id)) pr.endings.push(id);
  $('endTxt').textContent = secret
    ? (L() === 'fa'
      ? 'نه هاله، نه شاخ. انسانی که هر پنج منطقه را پیمود، به همه کمک کرد و خودش ماند — شیطان سپید.'
      : 'Neither halo nor horns. A human who crossed all five regions, helped everyone, and stayed himself — the White Devil.')
    : (e ? (e.text?.[L()] || e.desc?.[L()] || '') : '');
  const h = document.querySelector('#end .title');
  if (h) h.textContent = secret ? SECRET_ENDING.name[L()]
    : (e?.title?.[L()] || e?.name?.[L()] || h.textContent);
  const ng = $('ngPlusBtn');
  if (ng) { ng.disabled = !canStartNgPlus(pr);
    ng.textContent = (L() === 'fa' ? 'بازی تازه+ (NG+' : 'New Game+ (NG+') +
      ((pr?.ngPlus || 0) + 1) + ')'; }
  show('end'); saveProgress(); checkAchievements();
}
export async function startNgPlusGame() {
  const r = startNgPlus(G.progress);
  if (!r.ok) { toast(L() === 'fa' ? 'اول یک پایان را ببین' : 'Finish the game first'); return; }
  G.progress = r.progress;
  G.progress.extras = validateExtras(G.progress.extras);
  reset(true); applyProgressToPlayer(); applyStats();
  P.hp = P.maxhp; P.flasks = P.maxFlasks; P.souls = G.progress.souls;
  showLoading('frostfall', 30);
  await loadRegion('frostfall', 170);
  G._lifeStart = G.playTime || 0;
  G.state = 'play'; show(null);
  toast((L() === 'fa' ? 'چرخهٔ تازه+ ' : 'NG+ cycle ') + r.ngPlus);
  saveProgress();
}
async function respawn() {
  const pr = G.progress;
  // soul echo: drop carried souls where you died (recoverable once)
  if (G.echo && P.souls > 0) recordEchoOutcome(false); // old echo overwritten
  if (P.souls > 0) { G.echo = { region: G.region, x: Math.round(P.x), souls: P.souls };
    if (pr) pr.echo = G.echo; P.souls = 0; }
  const spawnRegion = P.spawnRegion || 'frostfall', spawn = P.spawn;
  await loadRegion(spawnRegion, spawn);
  P.spawn = spawn; P.spawnRegion = spawnRegion; P.x = spawn;
  applyStats(); P.hp = P.maxhp; P.flasks = P.maxFlasks; P.st = P.maxSt;
  resetPlayerTransientState('respawn'); P.ifr = 1.6;
  G._lifeStart = G.playTime || 0; G.rank = { score: 0, recent: [] };
  G.state = 'play'; show(null); sfx.shrine(); saveProgress();
}
// ---------- panels ----------
export function openPanel(name) {
  if (G.state !== 'play' && G.state !== 'pause') return;
  panelReturn = G.state; G.state = 'pause'; releaseAll();
  ({ map: renderMap, bag: renderBag, skills: renderSkills,
     journal: renderJournal }[name] || (() => {}))();
  show(name + 'Panel');
}
function closePanel() {
  if (panelReturn === 'menu') { G.state = 'menu'; show('menu'); return; }
  G.state = panelReturn === 'pause' ? 'pause' : 'play';
  show(G.state === 'pause' ? 'pause' : null); }
const REGION_NAMES = { frostfall: ['گذرگاه یخبندان', 'Frostfall Pass'],
  cathedral: ['کلیسای توخالی', 'Hollow Cathedral'],
  crimson: ['جنگل سرخ', 'Crimson Forest'], ashen: ['قلعه خاکستر', 'Ashen Fortress'],
  abyss: ['مغاک', 'The Abyss'] };
function renderMap() {
  const pr = G.progress;
  const reveal = factionEffects(pr).mapReveal;
  const disc = reveal ? ['frostfall','cathedral','crimson','ashen','abyss']
    : (pr?.discovered || ['frostfall']);
  const order = ['frostfall', 'cathedral', 'crimson', 'ashen', 'abyss'];
  const fa = L() === 'fa';
  $('mapBody').innerHTML =
    '<div class="mapPath" dir="ltr">' + order.map((id, i) => {
      const known = disc.includes(id);
      const lit = pr.shrinesLit.filter(x => x.startsWith(id)).length;
      const cur = id === G.region;
      return `${i ? '<div class="mapLink' + (known ? ' lit' : '') + '"></div>' : ''}
      <div class="mapNode ${cur ? 'cur' : ''} ${known ? '' : 'lock'}">
        <div class="mapGem">${cur ? '◆' : known ? '◇' : '?'}</div>
        <b>${known ? REGION_NAMES[id][fa ? 0 : 1] : '؟؟؟'}</b>
        <span>${known ? (fa ? `زیارتگاه روشن: ${lit}` : `Lit shrines: ${lit}`) : (fa ? 'کشف نشده' : 'Undiscovered')}</span>
        ${cur ? `<span class="mapHere">${fa ? 'اینجایی' : 'You are here'}</span>`
          : fastTravelTarget(pr, id) ? `<button data-travel="${id}">${fa ? 'سفر سریع' : 'Fast travel'}</button>`
          : known ? `<span class="mapDim">${fa ? 'زیارتگاه روشن لازم است' : 'Needs a lit shrine'}</span>` : ''}
      </div>`; }).join('') + '</div>' +
    `<p class="panelHint">${fa
      ? 'دروازه هر منطقه با شکست نگهبانش باز می‌شود و با نور طلایی می‌درخشد. نزدیکش E بزن.'
      : 'Each gate opens when its guardian falls and glows gold. Press E beside it.'}</p>`;
  $('mapBody').querySelectorAll('[data-travel]').forEach(b =>
    b.onclick = async () => { const t = fastTravelTarget(G.progress, b.dataset.travel);
      if (!t) { toast(L() === 'fa' ? 'زیارتگاه روشنی آنجا نیست' : 'No lit shrine there'); return; }
      G.state = 'play'; showLoading(t.region, 40);
      await loadRegion(t.region, t.x); show(null); saveProgress(); });
}
function renderBag() {
  const pr = G.progress; if (!pr) return;
  const st = stats();
  const weapons = Object.values(WEAPONS).map(w => {
    const owned = w.id === 'none' || pr.weaponsOwned.includes(w.id); // fists: always equipable, never bought
    const ws = weaponStateOf(pr, w.id);
    return `<div class="cell ${pr.weapon === w.id ? 'sel' : ''}"><b>${w.name[L()]}${ws.level ? ' +' + ws.level : ''}${ws.infusion ? ' · ' + INFUSIONS[ws.infusion].name[L()] : ''}</b>
      ${w.desc[L()]}<br>${owned
        ? `<button data-weapon="${w.id}" ${pr.weapon === w.id ? 'disabled' : ''}>${L() === 'fa' ? 'تجهیز' : 'Equip'}</button>`
        : `<button data-buyweapon="${w.id}">${L() === 'fa' ? 'خرید' : 'Buy'} 900</button>`}</div>`; }).join('');
  const relics = Object.values(RELICS).sort((a, b) =>
    (pr.relicsOwned.includes(b.id) ? 1 : 0) - (pr.relicsOwned.includes(a.id) ? 1 : 0)).map(r => {
    const owned = pr.relicsOwned.includes(r.id), eq = pr.relics.includes(r.id);
    return `<div class="cell ${eq ? 'sel' : ''} ${owned ? '' : 'dim'}"><b>${r.name[L()]} <small>(${r.slotCost})</small></b>
      ${r.desc[L()]}<br>${owned
        ? `<button data-relic="${r.id}">${eq ? (L() === 'fa' ? 'بردار' : 'Unequip') : (L() === 'fa' ? 'تجهیز' : 'Equip')}</button>`
        : `<span>${L() === 'fa' ? 'پیدا نشده' : 'Not found'}</span>`}</div>`; }).join('');
  const sellMul = factionEffects(pr).sellPriceMul;
  const items = Object.entries(pr.items).filter(([, n]) => n > 0).map(([id, n]) => {
    const sp = sellPrice(id, { priceMul: sellMul });
    const soulChoices = BOSS_SOUL_CHOICES[id] &&
      !extras().bossSoulChoices[id]
      ? BOSS_SOUL_CHOICES[id].map(c =>
        `<button data-soulchoice="${id}:${c.id}">${c.name[L()]}</button>`).join(' ')
      : '';
    return `<div class="cell"><b>${ITEMS[id]?.name[L()] || id} ×${n}</b>${ITEMS[id]?.desc[L()] || ''}
     ${ITEMS[id]?.effect ? `<br><button data-use="${id}">${L() === 'fa' ? 'مصرف' : 'Use'}</button>` : ''}
     ${sp ? `<button data-sell="${id}">${L() === 'fa' ? 'فروش' : 'Sell'} ${sp}</button>` : ''}
     ${soulChoices ? '<br>' + soulChoices : ''}</div>`; }).join('')
    || `<div class="cell">${L() === 'fa' ? 'خالی است' : 'Empty'}</div>`;
  $('bagBody').innerHTML =
    `<div class="statBar"><span>✦ ${P.souls}</span><span>${L() === 'fa' ? 'جان' : 'HP'} ${P.maxhp}</span><span>${L() === 'fa' ? 'استقامت' : 'ST'} ${P.maxSt}</span><span>${L() === 'fa' ? 'اسلات یادگار' : 'Relic slots'} ${st.relicSlotsUsed}/${st.relicSlots}</span></div>
     <h3 class="secHead">${L() === 'fa' ? 'سلاح‌ها' : 'Weapons'}</h3><div class="grid">${weapons}</div>
     <h3 class="secHead">${L() === 'fa' ? 'یادگارها' : 'Relics'}</h3><div class="grid">${relics}</div>
     <h3 class="secHead">${L() === 'fa' ? 'آیتم‌ها' : 'Items'}</h3><div class="grid">${items}</div>`;
  $('bagBody').querySelectorAll('[data-weapon]').forEach(b => b.onclick = () => {
    pr.weapon = b.dataset.weapon; applyStats(); renderBag(); saveProgress(); });
  $('bagBody').querySelectorAll('[data-buyweapon]').forEach(b => b.onclick = () => {
    if (P.souls < 900) { toast(L() === 'fa' ? 'روح کافی نیست' : 'Not enough souls'); return; }
    P.souls -= 900; pr.weaponsOwned.push(b.dataset.buyweapon);
    pr.weapon = b.dataset.buyweapon; applyStats(); renderBag(); saveProgress(); });
  $('bagBody').querySelectorAll('[data-relic]').forEach(b => b.onclick = () => {
    const id = b.dataset.relic;
    if (pr.relics.includes(id)) pr.relics = pr.relics.filter(r => r !== id);
    else { const r = equipRelic(pr.relics, id, stats().relicSlots);
      if (!r.ok) { toast(L() === 'fa' ? 'اسلات کافی نیست' : 'Not enough slots'); return; }
      pr.relics = r.equipped; }
    applyStats(); renderBag(); saveProgress(); });
  $('bagBody').querySelectorAll('[data-use]').forEach(b => b.onclick = () => {
    useItem(b.dataset.use); renderBag(); });
  $('bagBody').querySelectorAll('[data-sell]').forEach(b => b.onclick = () => {
    const r = sellItem(pr, b.dataset.sell, 1,
      { souls: P.souls, priceMul: factionEffects(pr).sellPriceMul });
    if (r.ok) { P.souls += r.soulsDelta; sfx.soul();
      toast('+' + r.soulsDelta); checkAchievements(); }
    renderBag(); saveProgress(); });
  $('bagBody').querySelectorAll('[data-soulchoice]').forEach(b => b.onclick = () => {
    const [soulId, choiceId] = b.dataset.soulchoice.split(':');
    const ex = extras();
    const r = bossSoulChoice(soulId, choiceId, pr.items, ex.bossSoulChoices);
    if (!r.ok) { toast(L() === 'fa' ? 'ممکن نیست' : 'Not possible'); return; }
    pr.items = r.items; ex.bossSoulChoices = r.chosen;
    if (r.gain.souls) P.souls += r.gain.souls;
    if (r.gain.relic && RELICS[r.gain.relic] &&
        !pr.relicsOwned.includes(r.gain.relic)) {
      pr.relicsOwned.push(r.gain.relic);
      toast(RELICS[r.gain.relic].name[L()]); }
    if (r.gain.skill && SKILL_BY_ID[r.gain.skill] &&
        !pr.skills.includes(r.gain.skill)) {
      pr.skills.push(r.gain.skill); toast(SKILL_BY_ID[r.gain.skill].name[L()]); }
    if (r.gain.focusMaxBonus) { ex.focusMaxBonus =
      (ex.focusMaxBonus || 0) + r.gain.focusMaxBonus;
      toast(L() === 'fa' ? 'تمرکز بیشتر شد' : 'Focus deepened'); }
    applyStats(); checkAchievements(); renderBag(); saveProgress(); });
  renderBagExtras(pr);
}
export function useItem(id) {
  const pr = G.progress, it = ITEMS[id];
  if (!pr || !it || !(pr.items[id] > 0)) return;
  pr.items[id]--;
  const fx = it.effect;
  if (fx?.key === 'gainSouls') P.souls += fx.value;
  else if (fx?.key === 'heal') P.hp = clamp(P.hp + fx.value, 0, P.maxhp);
  else if (fx?.key === 'cleanseStatus') P.status = {};
  else if (fx?.key === 'staminaRegenBuff') P.st = P.maxSt;
  else if (fx?.key === 'throwDamage') {
    G.projectiles.push(makePlayerProjectile(id, P.x + P.dir * 20, P.y + 16,
      P.dir)); }
  toast(it.name[L()]); saveProgress();
}
export function cycleWeapon() {
  const pr = G.progress; if (!pr) return;
  const owned = pr.weaponsOwned.filter(id => WEAPONS[id]);
  const i = owned.indexOf(pr.weapon);
  pr.weapon = owned[(i + 1) % owned.length];
  applyStats(); toast(WEAPONS[pr.weapon].name[L()]); saveProgress();
}
function renderSkills() {
  const pr = G.progress; if (!pr) return;
  const treeNames = { holy: L() === 'fa' ? 'مقدس' : 'Holy',
    abyssal: L() === 'fa' ? 'مغاکی' : 'Abyssal', human: L() === 'fa' ? 'انسانی' : 'Human' };
  $('skillsBody').innerHTML =
    `<div class="statBar"><span>✦ ${P.souls}</span></div><div class="skillCols">` +
    Object.entries(SKILLS).map(([tree, nodes]) =>
      `<div class="skillCol tree-${tree}"><h3 class="secHead">${treeNames[tree]}</h3>` + nodes.map(n => {
        const owned = pr.skills.includes(n.id);
        const ok = canUnlock(n.id, pr.skills, P.souls);
        return `<div class="cell ${owned ? 'sel' : ''}"><b>${n.name[L()]}</b>${n.desc[L()]}
          <br>${owned ? '✓' : `<button data-skill="${n.id}" ${ok ? '' : 'disabled'}>${n.cost} روح</button>`}</div>`;
      }).join('') + '</div>').join('') + '</div>';
  $('skillsBody').querySelectorAll('[data-skill]').forEach(b => b.onclick = () => {
    const n = SKILL_BY_ID[b.dataset.skill];
    if (!canUnlock(n.id, pr.skills, P.souls)) return;
    P.souls -= n.cost; pr.skills.push(n.id); applyStats();
    toast(n.name[L()]); renderSkills(); saveProgress(); });
}
function renderJournal() {
  const pr = G.progress; if (!pr) return;
  const fa = L() === 'fa', ex = extras();
  discoverSecretsToast();
  const quests = visibleQuests(pr).map(q => {
    const st = questStatus(pr, q.id);
    const stageDef = q.stages[Math.min(st.stage, q.stages.length - 1)];
    const stateTxt = st.status === 'available' ? (fa ? 'شروع نشده' : 'Not started')
      : st.status === 'claimed' ? (fa ? 'تحویل داده شد ✓' : 'Claimed ✓')
      : st.status === 'ready' ? (fa ? 'آمادهٔ تحویل!' : 'Ready to claim!')
      : st.status === 'failed' ? (fa ? 'شکست خورد' : 'Failed')
      : `${fa ? 'مرحله' : 'Stage'} ${st.stage + 1}/${q.stages.length}` +
        (stageDef?.objective?.count > 1
          ? ` (${st.count || 0}/${stageDef.objective.count})` : '');
    const outcomeBtns = st.status === 'ready' && q.outcomes?.length
      ? q.outcomes.map(o => `<button class="wd-outcome" data-claim="${q.id}:${o.id}">◆ ${esc(o.title[L()])} · ✦ ${o.reward?.souls || 0}${o.reward?.item ? ' · ' + esc(itemName(o.reward.item)) : ''}${o.reward?.relic ? ' · ' + esc(RELICS[o.reward.relic]?.name[L()] || o.reward.relic) : ''}<small>${esc(o.desc[L()])}<br>${esc(o.consequence?.[L()] || '')}</small></button>`).join('')
      : st.status === 'ready'
        ? `<br><button data-claim="${q.id}">${fa ? 'دریافت پاداش' : 'Claim reward'} (${q.reward?.souls || 0} ${fa ? 'روح' : 'souls'})</button>` : '';
    const doneOutcome = st.status === 'claimed' && pr.questOutcomes?.[q.id]
      ? q.outcomes?.find(o => o.id === pr.questOutcomes[q.id]) : null;
    return `<div class="cell ${st.status === 'ready' ? 'sel' : ''}"><b>${q.secret ? '✦ ' : ''}${q.title?.[L()] || q.name?.[L()] || q.id}</b>
      ${q.desc?.[L()] || ''}<br>${stateTxt}
      ${st.status === 'active' && stageDef?.title ? '<br>' + stageDef.title[L()] : ''}
      ${doneOutcome ? `<br>${chip('◆ ' + doneOutcome.title[L()])}` : ''}
      ${outcomeBtns}</div>`; }).join('');
  const decisions = pr.decisions.map(d =>
    `<div class="cell"><b>${d.id}</b>${d.choice} · ${d.region}</div>`).join('')
    || `<div class="cell">${fa ? 'هنوز تصمیمی ثبت نشده' : 'No decisions yet'}</div>`;
  const factions = FACTIONS.map(f =>
    `<div class="cell"><b>${f.name[L()]}</b>${pr.factions[f.id === 'order_of_light' ? 'light' : f.id === 'abyss_court' ? 'abyss' : 'forsaken'] ?? 0}</div>`).join('');
  const cc = codexCompletion(pr);
  const codex = visibleCodex(pr).map(c =>
    `<div class="cell ${c.discovered ? '' : 'dim'}"><b>${c.title?.[L()] || c.name?.[L()] || ''}</b>${c.text?.[L()] || c.desc?.[L()] || ''}</div>`).join('');
  const ach = ACHIEVEMENTS.map(a => {
    const got = ex.achievements.includes(a.id);
    return `<div class="cell ${got ? 'sel' : 'dim'}"><b>${got || !a.hidden ? a.name[L()] : '؟؟؟'}</b>${got || !a.hidden ? a.desc[L()] : (fa ? 'راز…' : 'Hidden…')}</div>`;
  }).join('');
  const comp = completionBreakdown(pr, ex);
  const ds = deathStatsSummary(ex.deathStats);
  const secretMissing = secretEndingCheck({ ...pr, mor: P.mor }, ex).missing.length;
  $('journalBody').innerHTML =
    `<div class="statBar"><span>${fa ? 'تکمیل بازی' : 'Completion'} ${comp.pct}%</span>
     <span>${fa ? 'مرگ‌ها' : 'Deaths'} ${ds.deaths}</span>
     <span>Codex ${cc.found}/${cc.total}</span>
     <span>${fa ? 'دستاوردها' : 'Achievements'} ${ex.achievements.length}/${ACHIEVEMENTS.length}</span></div>
     <h3 class="secHead">${fa ? 'مأموریت‌ها' : 'Quests'}</h3><div class="grid">${quests}</div>
     <h3 class="secHead">${fa ? 'دستاوردها' : 'Achievements'}</h3><div class="grid">${ach}</div>
     <h3 class="secHead">${fa ? 'تصمیم‌ها' : 'Decisions'}</h3><div class="grid">${decisions}</div>
     <h3 class="secHead">${fa ? 'گروه‌ها' : 'Factions'}</h3><div class="grid">${factions}</div>
     <h3 class="secHead">Codex</h3><div class="grid">${codex}</div>
     <p class="panelHint">${secretMissing === 0
       ? (fa ? 'راه پنجم باز است…' : 'The fifth road is open…')
       : (fa ? `شایعهٔ پایان پنجم: هنوز ${secretMissing} شرط ناتمام است.`
             : `Rumor of a fifth ending: ${secretMissing} conditions remain.`)}</p>`;
  $('journalBody').querySelectorAll('[data-claim]').forEach(b => b.onclick = () => {
    const [qid, outcome] = b.dataset.claim.split(':');
    const r = claimQuest(pr, qid, { souls: P.souls, outcome });
    if (r.ok) { P.souls += r.soulsDelta; sfx.shrine();
      if (r.moralityDelta) shiftMorality(r.moralityDelta);
      toast((fa ? 'پاداش: +' : 'Reward: +') + r.soulsDelta +
        (r.item && ITEMS[r.item] ? ' · ' + ITEMS[r.item].name[L()] : '') +
        (r.relic && RELICS[r.relic] ? ' · ◆ ' + RELICS[r.relic].name[L()] : ''));
      if (r.item) questEvent({ type: 'collect', item: r.item, count: 1 });
      checkAchievements(); }
    renderJournal(); saveProgress(); });
  renderJournalExtras(pr);
}
// ---------- dialogue / shop ----------
let curNpc = null;
export function talkNpc(regionNpcId) {
  injectWd71Style();
  const id = REGION_NPC_MAP[regionNpcId] || regionNpcId;
  curNpc = NPCS.find(n => n.id === id) || NPCS[2];
  G.state = 'dialogue'; releaseAll();
  // talking builds trust + advances talk objectives (audit3 #3/#16)
  if (G.progress) { recordNpcTalk(G.progress, curNpc.id);
    questEvent({ type: 'talk', npc: curNpc.id }); }
  discoverSecretsToast();
  // v7.1: returning NPCs + morality path + memory of your choices greet
  // you before the dialogue tree (narrative.npcGreeting).
  const pr = G.progress;
  const g = npcGreeting(curNpc.id, { region: G.region, morality: P.mor,
    decisions: pr?.decisions || [], outcomes: pr?.questOutcomes || {} });
  const lines = [g.appearance?.line, g.moralityLine, g.memoryLine]
    .filter(Boolean).map(x => x[L()]);
  if (lines.length) {
    $('npcName').textContent = curNpc.name[L()] +
      (g.returning ? ' ◆' : '');
    $('npcTxt').textContent = lines.join('\n');
    const nav = $('npcChoices'); nav.innerHTML = '';
    const b = document.createElement('button'); b.className = 'mi sel';
    b.textContent = T('ادامه ▾', 'Continue ▾');
    b.onclick = () => showNode(curNpc.startNode || 'start');
    nav.appendChild(b);
    show('dialogue');
    return;
  }
  showNode(curNpc.startNode || 'start');
}
function showNode(nodeId) {
  const node = curNpc.dialogue.find(n => n.id === nodeId) || curNpc.dialogue[0];
  $('npcName').textContent = curNpc.name[L()];
  $('npcTxt').textContent = node.text[L()];
  const nav = $('npcChoices'); nav.innerHTML = '';
  (node.choices || [{ text: { fa: 'خداحافظ', en: 'Farewell' }, next: null }]).forEach(ch => {
    const b = document.createElement('button'); b.className = 'mi';
    b.textContent = ch.text[L()];
    b.onclick = () => { applyEffect(ch.effect);
      if (ch.next) showNode(ch.next);
      else { G.state = 'play'; show(null); saveProgress(); } };
    nav.appendChild(b); });
  show('dialogue');
}
function applyEffect(effect) {
  if (!effect) return;
  const pr = G.progress;
  for (const part of String(effect).split(',')) {
    const [kind, a, b] = part.trim().split(':');
    if (kind === 'morality') shiftMorality(+a || 0);
    else if (kind === 'quest' && a === 'start' && pr) {
      const r = startQuest(pr, b);
      if (r.ok) { toast((L() === 'fa' ? 'مأموریت جدید: ' : 'New quest: ') +
          (QUESTS.find(q => q.id === b)?.title[L()] || b));
        questEvent({ type: 'talk', npc: curNpc?.id }); } }
    else if (kind === 'item' && a === 'give' && pr) {
      pr.items[b] = (pr.items[b] || 0) + 1;
      questEvent({ type: 'collect', item: b, count: 1 }); }
    else if (kind === 'shop') setTimeout(() => openShop(a), 60);
    else if (kind === 'map' && a === 'unlock' && pr && !pr.discovered.includes(b))
      pr.discovered.push(b);
    else if (kind === 'trust' && pr) addNpcTrust(pr, curNpc?.id, +a || 0);
    else if (kind === 'flag' && pr) {
      recordDecision('flag:' + a, a);
      questEvent({ type: 'choice', decision: 'flag:' + a });
      questEvent({ type: 'choice', decision: a });
      checkAchievements(); }
  }
}
export function openShop(npcId) {
  const pr = G.progress; if (!pr) return;
  G.state = 'pause'; panelReturn = 'play';
  const smith = npcId === 'blacksmith', fa = L() === 'fa';
  const fx = factionEffects(pr);
  $('shopTitle').textContent = smith
    ? (fa ? 'آهنگری' : 'Blacksmith') : (fa ? 'فروشگاه' : 'Merchant');
  let body = `<p class="tagline">${fa ? 'روح' : 'Souls'}: ${P.souls}</p>`;
  if (smith) {
    const priceMul = fx.smithPriceMul;
    const ws = weaponStateOf(pr, pr.weapon);
    const cost = upgradeCost(ws.level);
    const upPrice = cost ? Math.round(cost.souls * priceMul) : null;
    body += `<h3 class="secHead">${fa ? 'ارتقای سلاح' : 'Upgrade weapon'}</h3><div class="grid">
      <div class="cell"><b>${WEAPONS[pr.weapon].name[L()]} +${ws.level}</b>
      ${cost ? `${upPrice} ${fa ? 'روح' : 'souls'} + ${ITEMS[cost.material].name[L()]} ×${cost.materialCount} (${pr.items[cost.material] || 0})`
             : (fa ? 'حداکثر سطح' : 'Max level')}
      ${cost ? `<br><button data-upgrade="1">${fa ? 'ارتقا' : 'Upgrade'}</button>` : ''}</div></div>
      <h3 class="secHead">${fa ? 'آغشته‌سازی' : 'Infusion'}</h3><div class="grid">` +
      Object.values(INFUSIONS).map(inf =>
        `<div class="cell ${ws.infusion === inf.id ? 'sel' : ''}"><b>${inf.name[L()]}</b>
         ${Math.round(inf.souls * priceMul)} ${fa ? 'روح' : 'souls'} + ${ITEMS[inf.material].name[L()]} ×${inf.materialCount} (${pr.items[inf.material] || 0})
         <br><button data-infuse="${inf.id}" ${ws.infusion === inf.id ? 'disabled' : ''}>${fa ? 'آغشته کن' : 'Infuse'}</button></div>`).join('') +
      `</div><h3 class="secHead">${fa ? 'ساخت' : 'Craft'}</h3><div class="grid">` +
      Object.values(CRAFT_RECIPES).map(r =>
        `<div class="cell"><b>${ITEMS[r.out].name[L()]}</b>
         ${Object.entries(r.materials).map(([m, n]) =>
           `${ITEMS[m].name[L()]} ×${n} (${pr.items[m] || 0})`).join(' + ')}
         ${r.souls ? ' + ' + Math.round(r.souls * priceMul) + (fa ? ' روح' : ' souls') : ''}
         <br><button data-craft="${r.id}">${fa ? 'بساز' : 'Craft'}</button></div>`).join('') +
      `</div><h3 class="secHead">${fa ? 'توان‌ها' : 'Attributes'}</h3><div class="grid">` +
      [['str', 'قدرت', 'Strength'], ['vit', 'توان', 'Vitality'],
       ['end', 'استقامت', 'Endurance'], ['arc', 'راز', 'Arcana']]
        .map(([k, f, e]) => `<div class="cell"><b>${fa ? f : e} +1</b>
          ${shopPrice(pr, 300)} ${fa ? 'روح' : 'souls'} (${pr.attrs[k] || 0})
          <br><button data-attr="${k}">${fa ? 'خرید' : 'Buy'}</button></div>`).join('') +
      '</div>';
  } else {
    const stock = merchantStock(G.region, pr.ngPlus, {
      morality: P.mor, factions: pr.factions,
      trust: pr.npcTrust?.merchant || 0, bossesDead: pr.bossesDead,
      questOutcomes: pr.questOutcomes || {} });
    const ids = fx.rareStock && !stock.some(g => g.id === 'soul_shard')
      ? [...stock, { id: 'soul_shard', price: 240 }] : stock;
    body += `<h3 class="secHead">${fa ? 'خرید' : 'Buy'}</h3><div class="grid">` +
      ids.filter(g => ITEMS[g.id]).map(g => {
        const price = shopPrice(pr, g.price);
        return `<div class="cell"><b>${ITEMS[g.id].name[L()]}</b>${ITEMS[g.id].desc[L()]}
          ${g.tag && g.tag !== 'base' ? '<br>' + chip('◆ ' + ({ trusted: T('جنس مورد اعتماد', 'Trusted stock'), holy: T('نور', 'Holy'), abyssal: T('مغاک', 'Abyssal'), spoils: T('غنیمت باس', 'Boss spoils'), story: T('قصه', 'Story') }[g.tag] || g.tag)) : ''}
          <br>${price} ${fa ? 'روح' : 'souls'}
          <br><button data-buy="${g.id}" data-price="${price}">${fa ? 'خرید' : 'Buy'}</button></div>`;
      }).join('') + '</div>';
  }
  // sell section (both shops): half value, faction/trust adjusted
  const sellables = sellableItems(pr);
  body += `<h3 class="secHead">${fa ? 'فروش' : 'Sell'}</h3><div class="grid">` +
    (sellables.length ? sellables.map(({ id, count }) => {
      const sp = sellPrice(id, { priceMul: fx.sellPriceMul });
      return `<div class="cell"><b>${ITEMS[id].name[L()]} ×${count}</b>${sp} ${fa ? 'روح' : 'souls'}
        <br><button data-sellshop="${id}">${fa ? 'فروش' : 'Sell'}</button></div>`;
    }).join('') : `<div class="cell">${fa ? 'چیزی برای فروش نیست' : 'Nothing to sell'}</div>`) +
    '</div>';
  $('shopBody').innerHTML = body;
  const fail = r => toast(r?.reason === 'not-enough-material'
    ? (fa ? 'مواد کافی نیست' : 'Not enough materials')
    : (fa ? 'روح کافی نیست' : 'Not enough souls'));
  $('shopBody').querySelectorAll('[data-buy]').forEach(b => b.onclick = () => {
    const price = +b.dataset.price;
    if (P.souls < price) { fail(); return; }
    P.souls -= price;
    pr.items[b.dataset.buy] = (pr.items[b.dataset.buy] || 0) + 1;
    questEvent({ type: 'collect', item: b.dataset.buy, count: 1 });
    toast(fa ? 'خریده شد' : 'Purchased'); openShop(npcId); saveProgress(); });
  $('shopBody').querySelectorAll('[data-attr]').forEach(b => b.onclick = () => {
    const price = shopPrice(pr, 300);
    if (P.souls < price) { fail(); return; }
    P.souls -= price;
    pr.attrs[b.dataset.attr] = (pr.attrs[b.dataset.attr] || 0) + 1;
    applyStats(); P.hp = P.maxhp;
    toast(fa ? 'توان بیشتر شد' : 'Attribute raised');
    openShop(npcId); saveProgress(); });
  const up = $('shopBody').querySelector('[data-upgrade]');
  if (up) up.onclick = () => {
    const r = upgradeWeapon(pr, pr.weapon,
      { souls: P.souls, priceMul: fx.smithPriceMul });
    if (!r.ok) { fail(r); return; }
    P.souls += r.soulsDelta;
    extras().weaponUpgrades[pr.weapon] = r.level; // achievement mirror
    applyStats(); sfx.shrine();
    toast(WEAPONS[pr.weapon].name[L()] + ' +' + r.level);
    checkAchievements(); openShop(npcId); saveProgress(); };
  $('shopBody').querySelectorAll('[data-infuse]').forEach(b => b.onclick = () => {
    const r = infuseWeapon(pr, pr.weapon, b.dataset.infuse,
      { souls: P.souls, priceMul: fx.smithPriceMul });
    if (!r.ok) { fail(r); return; }
    P.souls += r.soulsDelta; applyStats(); sfx.shrine();
    toast(INFUSIONS[b.dataset.infuse].name[L()]);
    openShop(npcId); saveProgress(); });
  $('shopBody').querySelectorAll('[data-craft]').forEach(b => b.onclick = () => {
    const r = craftItem(pr, b.dataset.craft,
      { souls: P.souls, priceMul: fx.smithPriceMul });
    if (!r.ok) { fail(r); return; }
    P.souls += r.soulsDelta; extras().crafted++;
    questEvent({ type: 'collect', item: r.item, count: r.count });
    toast(ITEMS[r.item].name[L()]);
    checkAchievements(); openShop(npcId); saveProgress(); });
  $('shopBody').querySelectorAll('[data-sellshop]').forEach(b => b.onclick = () => {
    const r = sellItem(pr, b.dataset.sellshop, 1,
      { souls: P.souls, priceMul: fx.sellPriceMul });
    if (r.ok) { P.souls += r.soulsDelta; sfx.soul(); toast('+' + r.soulsDelta); }
    openShop(npcId); saveProgress(); });
  renderShopExtras(pr, smith, npcId);
  show('shopPanel');
}
// ---------- shrine panel (rest / upgrade / fast travel entry) ----------
export function openShrine(shrine) {
  const pr = G.progress; if (!pr) return;
  G.state = 'pause'; panelReturn = 'play';
  const fa = L() === 'fa';
  const dests = ['frostfall', 'cathedral', 'crimson', 'ashen', 'abyss']
    .map(id => ({ id, t: fastTravelTarget(pr, id) }))
    .filter(d => d.t && d.id !== G.region);
  $('shrineBody').innerHTML =
    `<p class="tagline">${fa ? 'زیارتگاه — روح' : 'Shrine — souls'}: ${P.souls}</p>
     <div class="grid">
      <div class="cell"><b>${fa ? 'استراحت' : 'Rest'}</b>
        ${fa ? 'جان و فلاسک پر می‌شود؛ دشمنان برمی‌گردند.' : 'Restore health and flasks; enemies return.'}
        <br><button data-shrine="rest">${fa ? 'استراحت' : 'Rest'}</button></div>
      <div class="cell"><b>${fa ? 'مهارت‌ها' : 'Skills'}</b>
        ${fa ? 'روح‌ها را خرج کن و قوی‌تر شو.' : 'Spend souls, grow stronger.'}
        <br><button data-shrine="skills">${fa ? 'باز کن' : 'Open'}</button></div>
      <div class="cell"><b>${fa ? 'نقشه و سفر سریع' : 'Map & fast travel'}</b>
        ${dests.length ? dests.map(d => REGION_NAMES[d.id][fa ? 0 : 1]).join(' · ')
          : (fa ? 'هنوز زیارتگاه دیگری روشن نیست.' : 'No other lit shrine yet.')}
        <br><button data-shrine="map">${fa ? 'باز کن' : 'Open'}</button></div>
     </div>`;
  $('shrineBody').querySelectorAll('[data-shrine]').forEach(b => b.onclick = async () => {
    if (b.dataset.shrine === 'rest') {
      P.hp = P.maxhp; P.flasks = P.maxFlasks; P.st = P.maxSt;
      if (shrine) { P.spawn = shrine.x; P.spawnRegion = G.region; }
      await loadRegion(G.region, P.x); // enemies return, position kept
      P.hp = P.maxhp; P.flasks = P.maxFlasks;
      G.state = 'play'; show(null); sfx.shrine();
      toast(fa ? 'استراحت کردی' : 'Rested'); saveProgress();
    } else if (b.dataset.shrine === 'skills') { G.state = 'play'; openPanel('skills'); }
    else { G.state = 'play'; openPanel('map'); }
  });
  renderShrineExtras(pr, shrine);
  show('shrinePanel');
}
// ---------- slots ----------
function renderSlots() {
  $('slotsBody').innerHTML = slotInfo().map((s, i) =>
    `<div class="cell" style="margin-bottom:8px"><b>${L() === 'fa' ? 'ذخیره' : 'Slot'} ${i + 1}${G.slot === i ? ' ●' : ''}</b>
     ${s ? `${REGION_NAMES[s.region]?.[L() === 'fa' ? 0 : 1] || s.region} · روح ${s.souls} · مرگ ${s.deaths}` : (L() === 'fa' ? 'خالی' : 'Empty')}
     <br><button data-slot="${i}">${L() === 'fa' ? 'انتخاب' : 'Select'}</button>
     ${s ? `<button data-delslot="${i}">${L() === 'fa' ? 'حذف' : 'Delete'}</button>` : ''}</div>`).join('');
  $('slotsBody').querySelectorAll('[data-slot]').forEach(b => b.onclick = () => {
    setActiveSlot(+b.dataset.slot); // persists + restores on refresh (#12)
    renderSlots(); show('menu'); });
  $('slotsBody').querySelectorAll('[data-delslot]').forEach(b => b.onclick = () => {
    clearSave(+b.dataset.delslot); renderSlots(); show('slotsPanel'); });
}
export function bind() {
  $('sMusic').value = G.S.music; $('sSfx').value = G.S.sfx;
  $('sMusicVal').textContent = G.S.music; $('sSfxVal').textContent = G.S.sfx;
  for (const [id, key] of [['sShake', 'shake'], ['sReduced', 'reduced'], ['sContrast', 'contrast']]) {
    const el = $(id); if (!el) continue;
    el.classList.toggle('on', !!G.S[key]); el.setAttribute('aria-checked', !!G.S[key]); }
  $('sParts').value = G.S.parts; $('sTouch').value = G.S.touch;
  if ($('sQual2')) $('sQual2').value = G.S.qual;
  if ($('sDiff')) $('sDiff').value = G.S.difficulty;
  if ($('sText')) { $('sText').value = G.S.textScale; $('sTextVal').textContent = G.S.textScale; }
  $('sBtnSize').value = G.S.btnSize; $('sBtnSizeVal').textContent = G.S.btnSize;
  $('sBtnOp').value = G.S.btnOp; $('sBtnOpVal').textContent = G.S.btnOp;
  const sd=$('sDead'); if(sd){sd.value=G.S.deadzone??22;$('sDeadVal').textContent=sd.value;}
  document.body.classList.toggle('contrast', !!G.S.contrast);
  document.documentElement.style.fontSize = G.S.textScale + '%';
  applyTouchVars();
}
export function initMenu() {
  injectWd71Style();
  G.slot = clamp(+store.get('wd-slot') || 0, 0, 2);
  bind();
  $('flasks').innerHTML = '<div class="flask"></div>'.repeat(3);
  $('newBtn').onclick = () => startGame(false);
  $('continueBtn').onclick = () => startGame(true);
  $('againBtn').onclick = () => startGame(false);
  if ($('ngPlusBtn')) $('ngPlusBtn').onclick = () => startNgPlusGame();
  $('resumeBtn').onclick = resumeGame;
  $('pauseBtn').onclick = () => { if (G.state === 'play') pauseGame(); };
  $('quitBtn').onclick = toMenu; $('overQuit').onclick = toMenu; $('endQuit').onclick = toMenu;
  $('respawnBtn').onclick = respawn;
  $('setBtn').onclick = () => { setReturn = 'menu'; show('settings'); };
  $('pauseSet').onclick = () => { setReturn = 'pause'; show('settings'); };
  $('setBack').onclick = () => show(setReturn);
  $('extrasBtn').onclick = () => show('extras');
  $('extrasBack').onclick = () => show('menu');
  $('slotsBtn').onclick = () => { panelReturn = 'menu'; renderSlots(); show('slotsPanel'); };
  $('pauseMap').onclick = () => openPanel('map');
  $('pauseBag').onclick = () => openPanel('bag');
  $('pauseSkills').onclick = () => openPanel('skills');
  $('pauseJournal').onclick = () => openPanel('journal');
  $('storyOk').onclick = () => { G.state = 'play'; show(null); };
  document.querySelectorAll('[data-close]').forEach(b => b.onclick = closePanel);
  $('langBtn').onclick = () => { G.lang = G.lang === 'fa' ? 'en' : 'fa';
    saveLang(); applyLang(); audio(); sfx.ui(); };
  $('spareBtn').onclick = () => { G.wounded.done = true;
    recordDecision('wounded_man', 'spare', MORALITY.spare, 'light', 15);
    if (G.progress) G.progress.choice = true;
    G.state = 'play'; show(null); toast(I18N[L()].spared); sfx.spare();
    questEvent({ type: 'choice', decision: 'wounded_man' });
    checkAchievements(); saveProgress();
    burst(G.wounded.x, GY - 30, 34, '#ffe9a8', 125, 1.25, -80, 2); Bus.emit('choice', 'spare'); };
  $('killBtn').onclick = () => { G.wounded.done = true;
    recordDecision('wounded_man', 'kill', MORALITY.killWounded, 'abyss', 15);
    if (G.progress) G.progress.choice = true;
    G.state = 'play'; show(null); toast(I18N[L()].killed); sfx.kill();
    questEvent({ type: 'choice', decision: 'wounded_man' });
    checkAchievements(); saveProgress();
    addShake(0.5); G.hitstop = 0.08; burst(G.wounded.x, GY - 14, 42, '#a02030', 185, 1.05);
    Bus.emit('choice', 'kill'); };
  $('mapIcon').onclick = () => openPanel('map');
  $('bagIcon').onclick = () => openPanel('bag');
  document.querySelectorAll('.menuList').forEach(list => {
    list.querySelectorAll('.mi').forEach(b => b.addEventListener('mouseenter', () => {
      list.querySelectorAll('.mi').forEach(x => x.classList.remove('sel'));
      b.classList.add('sel'); if (AudioSys.AC) sfx.uiMove(); })); });
  addEventListener('keydown', e => { if (G.state === 'play') return;
    if (G.state === 'story' && ['e', ' ', 'Enter'].includes(e.key)) {
      e.preventDefault(); $('storyOk').click(); return; }
    const open = panels.find(p => $(p) && !$(p).classList.contains('hidden'));
    if (!open) return;
    const items = [...$(open).querySelectorAll('.mi:not(:disabled)')];
    if (!items.length) return;
    let i = items.findIndex(b => b.classList.contains('sel'));
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault();
      i = (i + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length;
      items.forEach(x => x.classList.remove('sel')); items[i].classList.add('sel');
      audio(); sfx.uiMove(); }
    if (e.key === 'Enter' && i >= 0) items[i].click(); });
  $('sMusic').oninput = e => { G.S.music = +e.target.value;
    $('sMusicVal').textContent = G.S.music;
    setVolumes(G.S.music / 100, G.S.sfx / 100); saveSettings(); };
  $('sSfx').oninput = e => { G.S.sfx = +e.target.value;
    $('sSfxVal').textContent = G.S.sfx;
    setVolumes(G.S.music / 100, G.S.sfx / 100); saveSettings(); audio(); sfx.ui(); };
  for (const [id, key] of [['sShake', 'shake'], ['sReduced', 'reduced'], ['sContrast', 'contrast']]) {
    const el = $(id); if (!el) continue;
    el.onclick = () => { G.S[key] = !G.S[key]; bind(); saveSettings(); audio(); sfx.ui(); }; }
  $('sParts').onchange = e => { G.S.parts = +e.target.value; saveSettings(); };
  $('sTouch').onchange = e => { G.S.touch = e.target.value; saveSettings(); updateTouch(); };
  if ($('sQual2')) $('sQual2').onchange = e => { G.S.qual = +e.target.value; saveSettings(); };
  if ($('sDiff')) $('sDiff').onchange = e => { G.S.difficulty = +e.target.value; saveSettings(); };
  if ($('sText')) $('sText').oninput = e => { G.S.textScale = +e.target.value;
    $('sTextVal').textContent = G.S.textScale; bind(); saveSettings(); };
  if ($('remapAtk')) $('remapAtk').onclick = () => {
    $('remapAtk').textContent = '…';
    G.ui.captureKey = k => { G.S.remap = { ...(G.S.remap || {}), attack: k };
      $('remapAtk').textContent = k.toUpperCase(); G.ui.captureKey = null; saveSettings(); }; };
  $('sBtnSize').oninput = e => { G.S.btnSize = +e.target.value;
    $('sBtnSizeVal').textContent = G.S.btnSize; applyTouchVars(); saveSettings(); };
  $('sBtnOp').oninput = e => { G.S.btnOp = +e.target.value;
    $('sBtnOpVal').textContent = G.S.btnOp; applyTouchVars(); saveSettings(); };
  const sdEl=$('sDead'); if(sdEl) sdEl.oninput=e=>{G.S.deadzone=+e.target.value;$('sDeadVal').textContent=G.S.deadzone;saveSettings();};
  $('sLang').onchange = e => { G.lang = e.target.value; saveLang(); applyLang(); };
  document.querySelectorAll('.mi,.goldBtn').forEach(b =>
    b.addEventListener('click', () => { audio(); sfx.ui(); }));
}

// ---- v7.1 panel sections (bag / journal / shop / shrine) ----
function craftCards(station, pr) {
  return RECIPES.filter(r => r.station === station).map(r => {
    const chk = canCraft(r.id, pr.items, P.souls);
    return `<div class="cell ${chk.ok ? '' : 'dim'}"><b>⚒ ${esc(itemName(r.out))} ×${r.outCount}</b>
      ${esc(costTxt(r.cost, pr.items))}${r.souls ? ' + ' + soulsTxt(r.souls) : ''}
      <br><button data-craftx="${r.id}" ${chk.ok ? '' : 'disabled'}>${T('بساز', 'Craft')}</button></div>`;
  }).join('');
}
function bindCraft(container, rerender) {
  container.querySelectorAll('[data-craftx]').forEach(b => b.onclick = () => {
    const pr = G.progress;
    const r = craft(b.dataset.craftx, pr.items, P.souls);
    if (!r.ok) { toast(T('مواد یا روح کافی نیست', 'Not enough materials or souls')); return; }
    pr.items = r.items; P.souls = r.souls; extras().crafted++;
    questEvent({ type: 'collect', item: r.out, count: r.added });
    toast('⚒ ' + itemName(r.out) + ' ×' + r.added); sfx.shrine();
    checkAchievements(); rerender(); saveProgress();
  });
}
function socketRowHtml(pr, weaponId) {
  const ws = weaponStateOf(pr, weaponId);
  const sum = socketSummary(extras().sockets, weaponId, ws.level);
  const socks = [];
  for (let i = 0; i < Math.max(sum.cap, 0); i++) {
    const g = sum.filled[i];
    socks.push(g
      ? `<span class="wd-sock" title="${esc(GEMS[g].name[L()])}">${gemSvg(GEM_COLORS[g], 19)}</span>`
      : `<span class="wd-sock empty">◇</span>`);
  }
  return { ws, sum, socks: socks.join('') ||
    chip(T('با ارتقای +۲ اولین خانه باز می‌شود', 'First socket opens at +2'), 'dim') };
}
function renderBagExtras(pr) {
  const ex = extras(), body = $('bagBody');
  const ws = weaponStateOf(pr, pr.weapon);
  const { sum, socks } = socketRowHtml(pr, pr.weapon);
  const stance = ex.stance === 'aggressive' ? 'aggressive' : 'balanced';
  const morStance = STANCES[resolveStance(null, P.mor)];
  const sets = setProgress(pr.relics).map(sp => {
    const def = RELIC_SETS.find(x => x.id === sp.set);
    const pieces = def.pieces.map(id =>
      `<span style="${pr.relics.includes(id) ? 'color:#ffe9a8' :
        pr.relicsOwned.includes(id) ? 'color:#cfc2a0' : 'opacity:.45'}">${
        pr.relics.includes(id) ? '◆' : '◇'} ${esc(RELICS[id]?.name[L()] || id)}</span>`
      ).join(' · ');
    return `<div class="cell ${sp.activeTier ? 'sel' : ''}"><b>✦ ${esc(def.name[L()])} ${pips(sp.pieces, sp.total)}</b>
      ${pieces}<br>
      ${chip(T('۲ تکه', '2 pieces') + ': ' + formatEffects(def.bonuses[2], L()).join('، '), sp.activeTier >= 2 ? 'good' : 'dim')}
      ${chip(T('۳ تکه', '3 pieces') + ': ' + formatEffects(def.bonuses[3], L()).join('، '), sp.activeTier >= 3 ? 'good' : 'dim')}
      ${sp.activeTier ? `<br><b style="display:inline">${T('فعال', 'Active')}:</b> ${fxChips(sp.effects)}` : ''}</div>`;
  }).join('');
  const drops = regionDropTable()
    .filter(d => pr.discovered.includes(d.region)).map(d =>
    `<div class="wd-split"><span><b>${esc(REGION_NAMES[d.region][fa() ? 0 : 1])}</b>
     · ${esc(itemName(d.item))}</span><span class="gold">${Math.round(d.chance * 100)}%</span></div>`).join('');
  body.insertAdjacentHTML('afterbegin',
    hero(T('تجهیزات و مجموعه‌ها', 'Gear & Sets'),
      T('گوهرها در زیارتگاه نشانده می‌شوند؛ مجموعه‌های یادگار با پوشیدن تکه‌ها فعال می‌شوند.',
        'Gems are socketed at shrines; relic sets awaken as you wear their pieces.')));
  body.insertAdjacentHTML('beforeend',
    secHead('⚔', T('حالت جنگی و سلاح', 'Stance & Weapon')) +
    `<div class="grid"><div class="cell"><b>${esc(WEAPONS[pr.weapon].name[L()])} ${tierBadge(ws.level)}</b>
      ${pips(ws.level, 10)}<br>${socks}
      ${sum.filled.length ? '<br>' + fxChips(sum.effects) : ''}
      <br>${chip(T('حالت', 'Stance') + ': ' + (stance === 'aggressive'
        ? T('تهاجمی +۲۵٪ آسیب', 'Aggressive +25% damage')
        : T('متوازن', 'Balanced')))}
      ${chip(T('مسیر', 'Path') + ': ' + morStance.name[L()])}
      <br><button data-stance="1">${T('تغییر حالت جنگی (T)', 'Toggle stance (T)')}</button></div></div>` +
    secHead('✦', T('مجموعه‌های یادگار', 'Relic Sets')) +
    `<div class="grid">${sets}</div>` +
    secHead('⚒', T('ساخت در راه', 'Field Crafting')) +
    `<div class="grid">${craftCards('anywhere', pr)}</div>` +
    secHead('◆', T('مواد هر منطقه', 'Region Materials')) +
    `<div class="cell">${drops || T('هنوز منطقه‌ای کشف نشده.', 'No region discovered yet.')}
     <br><span style="color:#a99c7d">${T('هر کشتن در منطقه شانس دادن مادهٔ همان منطقه را دارد.',
       'Every kill in a region can yield that region’s signature material.')}</span></div>`);
  const sb = body.querySelector('[data-stance]');
  if (sb) sb.onclick = () => {
    ex.stance = stance === 'aggressive' ? 'balanced' : 'aggressive';
    toast(T('حالت: ', 'Stance: ') + (ex.stance === 'aggressive'
      ? T('تهاجمی', 'Aggressive') : T('متوازن', 'Balanced')));
    renderBag(); saveProgress();
  };
  bindCraft(body, renderBag);
}
function renderJournalExtras(pr) {
  const ex = extras(), body = $('journalBody');
  const daily = dailyChallenge();
  const cm = ex.challengeMods;
  const sr = ex.speedrun;
  const challengeCards = CHALLENGES.map(c => {
    const done = ex.challengesDone.includes(c.id);
    const active = cm?.challenge === c.id && !cm.daily;
    return `<div class="cell ${active ? 'sel' : ''}"><b>◆ ${esc(c.name[L()])}</b>
      ${esc(c.desc[L()])}<br>
      ${chip(T('پاداش', 'Reward') + ': ' + (c.reward.souls
        ? soulsTxt(c.reward.souls)
        : '◆ ' + (RELICS[c.reward.relic]?.name[L()] || c.reward.relic)))}
      ${done ? chip('✓ ' + T('تمام شده', 'Done'), 'good') : ''}
      <br>${active
        ? `${chip(T('هدف: ', 'Objective: ') + c.desc[L()], 'good')}
           <button data-chabandon="1">${T('رها کن', 'Abandon')}</button>`
        : `<button data-chstart="${c.id}">${T('آغاز چالش', 'Start challenge')}</button>`}
      </div>`;
  }).join('');
  const bossCards = BOSS_IDS.map(id => {
    const dead = pr.bossesDead.includes(id);
    const best = ex.bossReplay?.best?.[id];
    return `<div class="cell ${dead ? '' : 'dim'}"><b>♛ ${esc(id)}</b>
      ${dead ? T('شکست خورده — نبرد دوباره ممکن است.', 'Defeated — rematch available.')
             : T('هنوز زنده است.', 'Still alive.')}
      ${best ? `<br>${chip('⏱ ' + T('بهترین', 'Best') + ' ' + formatTime(best))}` : ''}
      <br>${Object.entries(BOSS_REPLAY_MODS).map(([mid, m]) =>
        `<span class="wd-chip wd-modchip ${selectedReplayMods.has(mid) ? 'on' : ''}"
          data-replaymod="${mid}" title="${esc(m.desc[L()])}">${esc(m.name[L()])}</span>`).join('')}
      <br><button data-replay="${id}" ${dead ? '' : 'disabled'}>${T('نبرد دوباره', 'Rematch')}</button></div>`;
  }).join('');
  const splits = ['frostfall', 'cathedral', 'crimson', 'ashen', 'abyss'].map(r => {
    const t = sr.splits?.[r], best = sr.best?.[r];
    return `<div class="wd-split"><span><b>${esc(REGION_NAMES[r][fa() ? 0 : 1])}</b></span>
      <span>${t ? formatTime(t) : '—'}${best
        ? ` <span class="gold">(${T('بهترین', 'best')} ${formatTime(best)})</span>` : ''}</span></div>`;
  }).join('');
  body.insertAdjacentHTML('afterbegin',
    hero(T('آزمون‌ها، میدان و اسپیدران', 'Trials, Arena & Speedrun'),
      T('چالش‌ها و میدان روح و یادگار می‌دهند؛ اسپیدران با زمان بازی سنجیده می‌شود، نه زمان منو.',
        'Challenges and the arena pay souls and relics; the speedrun clock counts play time, never menu time.')) +
    secHead('☀', T('چالش روزانه', 'Daily Challenge')) +
    `<div class="wd-grid2"><div class="cell sel"><b>${esc(daily.date)} · ${esc(CHALLENGE_BY_ID[daily.challenge].name[L()])}</b>
      ${T('منطقه', 'Region')}: ${esc(REGION_NAMES[daily.region][fa() ? 0 : 1])}<br>
      ${daily.modifiers.map(m => chip('◆ ' + DAILY_MODIFIERS[m].name[L()]) +
        ` <span style="color:#cfc2a0">${esc(DAILY_MODIFIERS[m].desc[L()])}</span>`).join('<br>')}
      ${ex.dailyBest?.[daily.date]
        ? `<br>${chip('⏱ ' + T('بهترین امروز', 'Best today') + ' ' + formatTime(ex.dailyBest[daily.date]), 'good')}` : ''}
      <br>${cm?.daily === daily.date
        ? `${chip(T('در جریان — هدف را در منطقه تمام کن', 'Active — finish the objective in-region'), 'good')}
           <button data-chabandon="1">${T('رها کن', 'Abandon')}</button>`
        : `<button data-dailystart="1">${T('آغاز چالش روزانه', 'Start daily')}</button>`}
      </div>
      <div class="cell"><b>♜ ${T('میدان نبرد', 'Arena')}</b>
      ${T('ده موج دشمن؛ موج دهم نبرد با باس است. شبح بهترین اجرا ذخیره می‌شود.',
        'Ten waves of enemies; wave ten is a boss rematch. Your best-run ghost is saved.')}
      <br>${chip(T('بهترین موج', 'Best wave') + ': ' + (ex.arenaBestWave || 0) + '/10')}
      ${chip(T('شبح', 'Ghost') + ': ' + (ex.arena?.ghostBest?.length || 0) + ' ' + T('نمونه', 'samples'), 'dim')}
      <div class="wd-bar"><i style="width:${(ex.arenaBestWave || 0) * 10}%"></i></div>
      <button data-arenastart="1">${T('ورود به میدان', 'Enter the arena')}</button></div></div>` +
    secHead('◆', T('چالش‌ها', 'Challenges')) +
    `<div class="grid">${challengeCards}</div>` +
    secHead('♛', T('نبرد دوباره با باس‌ها', 'Boss Rematches')) +
    `<div class="grid">${bossCards}</div>` +
    secHead('⏱', T('اسپیدران', 'Speedrun')) +
    `<div class="cell" style="text-align:center">
      <div class="wd-time">${formatTime(speedrunElapsed(sr, G.playTime || 0))}</div>
      ${sr.bestTotal ? chip(T('بهترین کل', 'Best total') + ' ' + formatTime(sr.bestTotal), 'good') : ''}
      <div style="text-align:start;margin-top:8px">${splits}</div>
      <br>${sr.running
        ? `<button data-srfinish="1">${T('پایان اسپیدران', 'Finish run')}</button>`
        : `<button data-srstart="1">${T('آغاز اسپیدران', 'Start speedrun')}</button>`}
      </div>`);
  body.querySelectorAll('[data-chstart]').forEach(b => b.onclick = () => {
    startChallenge(b.dataset.chstart); renderJournal(); });
  body.querySelectorAll('[data-chabandon]').forEach(b => b.onclick = () => {
    abandonChallenge(); renderJournal(); });
  const ds = body.querySelector('[data-dailystart]');
  if (ds) ds.onclick = () => {
    startChallenge(daily.challenge, { region: daily.region,
      mods: daily.modifiers, daily: daily.date });
    toast(T('به منطقهٔ چالش برو: ', 'Head to the challenge region: ') +
      REGION_NAMES[daily.region][fa() ? 0 : 1]);
    renderJournal();
  };
  const ar = body.querySelector('[data-arenastart]');
  if (ar) ar.onclick = () => startArena();
  body.querySelectorAll('[data-replaymod]').forEach(b => b.onclick = () => {
    const id = b.dataset.replaymod;
    selectedReplayMods.has(id) ? selectedReplayMods.delete(id)
      : selectedReplayMods.add(id);
    renderJournal();
  });
  body.querySelectorAll('[data-replay]').forEach(b => b.onclick = () =>
    startBossReplay(b.dataset.replay, [...selectedReplayMods]));
  const srs = body.querySelector('[data-srstart]');
  if (srs) srs.onclick = () => {
    ex.speedrun = speedrunStart(ex.speedrun, G.playTime || 0);
    lastRegionSeen = G.region;
    toast(T('اسپیدران آغاز شد!', 'Speedrun started!'));
    renderJournal(); saveProgress();
  };
  const srf = body.querySelector('[data-srfinish]');
  if (srf) srf.onclick = () => {
    const r = speedrunFinish(ex.speedrun, G.playTime || 0);
    ex.speedrun = r.speedrun;
    toast(T('اسپیدران: ', 'Speedrun: ') + formatTime(r.total));
    renderJournal(); saveProgress();
  };
}
function renderShopExtras(pr, smith, npcId) {
  const body = $('shopBody');
  if (!smith) {
    body.insertAdjacentHTML('afterbegin', hero(
      T('سوداگر خاکستر', 'The Ash Merchant'),
      T('جنس‌ها با قصه و اعتمادت تغییر می‌کنند؛ نشان ◆ یعنی جنس خاص.',
        'Stock shifts with your story and her trust; ◆ marks special wares.')));
    return;
  }
  const ws = weaponStateOf(pr, pr.weapon);
  const tier = weaponTier(ws.level);
  body.insertAdjacentHTML('afterbegin', hero(
    T('آهنگری بهرام', "Bahram's Forge"),
    T('ارتقا، آغشته‌سازی و ساخت؛ گوهرها در زیارتگاه نشانده می‌شوند.',
      'Upgrade, infuse and craft; gems are socketed at shrines.')) +
    `<div class="cell" style="text-align:center"><b>${esc(WEAPONS[pr.weapon].name[L()])} ${tierBadge(ws.level)}</b>
     <br>${pips(ws.level, 10)}
     <div class="wd-bar"><i style="width:${ws.level * 10}%;background:linear-gradient(90deg,${tier.color},#fff3cf)"></i></div>
     ${tier.nextAt ? chip(T('درجهٔ بعد', 'Next tier') + ': ' + tier.nextName[L()] + ' +' + tier.nextAt, 'dim')
       : chip('♛ ' + T('بالاترین درجه', 'Highest tier'), 'good')}
     ${chip(T('آسیب', 'Damage') + ' ×' + (1 + ws.level * 0.08).toFixed(2))}
     </div>`);
  body.insertAdjacentHTML('beforeend',
    secHead('⚒', T('ساخت نزد آهنگر', 'Smith Crafting')) +
    `<div class="grid">${craftCards('smith', pr)}</div>`);
  bindCraft(body, () => openShop(npcId));
}
function renderShrineExtras(pr, shrine) {
  const ex = extras(), body = $('shrineBody');
  const owned = pr.weaponsOwned.filter(id => WEAPONS[id]);
  const socketCards = owned.map(wid => {
    const { ws, sum, socks } = socketRowHtml(pr, wid);
    const gemBtns = Object.values(GEMS).map(g => {
      const have = pr.items[g.fromItem] || 0;
      return `<button data-socket="${wid}:${g.id}" ${have && sum.empty ? '' : 'disabled'}
        title="${esc(formatEffects(g.effects, L()).join('، '))}">${gemSvg(GEM_COLORS[g.id], 14)}${esc(g.name[L()])} (${have})</button>`;
    }).join(' ');
    const unsock = sum.filled.map((g, i) =>
      `<button data-unsocket="${wid}:${i}">${T('بردار', 'Remove')} ${esc(GEMS[g].name[L()])}</button>`).join(' ');
    return `<div class="cell ${pr.weapon === wid ? 'sel' : ''}"><b>${esc(WEAPONS[wid].name[L()])} ${tierBadge(ws.level)}</b>
      <br>${socks}
      ${sum.filled.length ? '<br>' + fxChips(sum.effects) : ''}
      ${!sum.cap ? `<br><span style="color:#a99c7d">${T('خانهٔ گوهر با ارتقای +۲ باز می‌شود (دومین خانه +۴).',
        'A gem socket opens at upgrade +2 (second at +4).')}</span>` : ''}
      <br>${gemBtns}${unsock ? '<br>' + unsock : ''}</div>`;
  }).join('');
  const totalAttrs = Object.values(pr.attrs).reduce((a, b) => a + b, 0);
  const attrNames = { vit: T('توان', 'Vitality'), end: T('استقامت', 'Endurance'),
    str: T('قدرت', 'Strength'), arc: T('راز', 'Arcana') };
  body.insertAdjacentHTML('afterbegin',
    hero(T('زیارتگاه سپید', 'White Shrine'),
      T('گوهر بنشان، توان‌ها را بازچین، و با روح تازه برگرد.',
        'Socket gems, reshape your attributes, and return renewed.')));
  body.insertAdjacentHTML('beforeend',
    secHead('◆', T('گوهرها و خانه‌های سلاح', 'Gems & Sockets')) +
    `<div class="wd-grid2">${socketCards}</div>
     <p class="panelHint">${T('برداشتن گوهر در زیارتگاه ماده‌اش را برمی‌گرداند؛ گوهر از مادهٔ خام ساخته می‌شود.',
       'Removing a gem at a shrine returns its material; gems are cut from raw materials.')}</p>` +
    secHead('✦', T('بازچینی توان‌ها', 'Respec Attributes')) +
    `<div class="cell"><b>${T('نقطهٔ آزاد', 'Unspent points')}: ${ex.attrPoints || 0}</b>
     ${chip(T('هزینهٔ بازچینی', 'Respec cost') + ': ' + soulsTxt(respecCost(totalAttrs)))}
     <br>${Object.entries(attrNames).map(([k, n]) =>
       `${esc(n)} ${pr.attrs[k] || 0} <button data-alloc="${k}" ${ex.attrPoints ? '' : 'disabled'}>+</button>`).join(' · ')}
     <br><button data-respec="1" ${totalAttrs ? '' : 'disabled'}>${T('بازچینی همهٔ توان‌ها', 'Respec all attributes')}</button></div>` +
    secHead('⚒', T('ساخت زیارتگاهی', 'Shrine Crafting')) +
    `<div class="grid">${craftCards('shrine', pr)}</div>` +
    secHead('♜', T('آزمون‌ها', 'Trials')) +
    `<div class="grid"><div class="cell"><b>${T('میدان نبرد', 'Arena')}</b>
     ${T('ده موج؛ بهترین موج تو', 'Ten waves; your best wave')} ${ex.arenaBestWave || 0}/10
     <br><button data-shrine-arena="1">${T('ورود به میدان', 'Enter the arena')}</button>
     <button data-shrine-journal="1">${T('چالش‌ها و اسپیدران', 'Challenges & speedrun')}</button></div></div>`);
  body.querySelectorAll('[data-socket]').forEach(b => b.onclick = () => {
    const [wid, gid] = b.dataset.socket.split(':');
    const g = GEMS[gid];
    if (!(pr.items[g.fromItem] > 0)) return;
    const r = socketGem(ex.sockets, wid, gid, weaponStateOf(pr, wid).level);
    if (!r.ok) { toast(T('خانهٔ خالی نیست', 'No empty socket')); return; }
    pr.items[g.fromItem]--; if (pr.items[g.fromItem] <= 0) delete pr.items[g.fromItem];
    ex.sockets = r.sockets; applyStats(); checkAchievements();
    toast('◆ ' + g.name[L()]); sfx.shrine();
    openShrine(shrine); saveProgress();
  });
  body.querySelectorAll('[data-unsocket]').forEach(b => b.onclick = () => {
    const [wid, idx] = b.dataset.unsocket.split(':');
    const r = unsocketGem(ex.sockets, wid, +idx, true);
    if (!r.ok) return;
    ex.sockets = r.sockets;
    if (r.returnedItem) pr.items[r.returnedItem] =
      Math.min(ITEMS[r.returnedItem].stack, (pr.items[r.returnedItem] || 0) + 1);
    applyStats(); toast(T('گوهر برداشته شد', 'Gem removed'));
    openShrine(shrine); saveProgress();
  });
  const rs = body.querySelector('[data-respec]');
  if (rs) rs.onclick = () => {
    const r = respec(pr.attrs, P.souls);
    if (!r.ok) { toast(T('روح کافی نیست', 'Not enough souls')); return; }
    pr.attrs = { vit: 0, end: 0, str: 0, arc: 0, ...r.attrs };
    P.souls = r.souls; ex.attrPoints = (ex.attrPoints || 0) + r.refundedPoints;
    applyStats(); P.hp = P.maxhp;
    toast(T(`${r.refundedPoints} نقطه برگشت`, `${r.refundedPoints} points refunded`));
    sfx.shrine(); openShrine(shrine); saveProgress();
  };
  body.querySelectorAll('[data-alloc]').forEach(b => b.onclick = () => {
    if (!ex.attrPoints) return;
    ex.attrPoints--; pr.attrs[b.dataset.alloc] =
      (pr.attrs[b.dataset.alloc] || 0) + 1;
    applyStats(); openShrine(shrine); saveProgress();
  });
  bindCraft(body, () => openShrine(shrine));
  const sa = body.querySelector('[data-shrine-arena]');
  if (sa) sa.onclick = () => startArena();
  const sj = body.querySelector('[data-shrine-journal]');
  if (sj) sj.onclick = () => { G.state = 'play'; openPanel('journal'); };
}

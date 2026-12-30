import { G, P, VERSION, resetPlayerTransientState } from '../core/state.js';
import { $, clamp, W, Bus } from '../core/utils.js';
import { I18N, applyLang, REGION_NAMES, regionName, faDigits }
  from '../core/i18n.js';
import { audio, sfx, AudioSys, setVolumes, playDialogue, setBusVolume,
  getBusVolumes, setMuted, isMuted, playSfx, audioState, playTestBus } from '../audio.js';
import { WORLD, GY, shrines, reset, loadRegion, ENEMY_STATS, BOSS_DEFS as BOSS_NAME_DEFS }
  from '../world/level.js';
import { burst, addShake } from '../systems/particles.js';
import { toast, setBossName, applyHudPrefs, showSaveDot } from './hud.js';
import { saveProgress, flushSave, hasSave, saveSettings, saveLang,
  loadSave, clearSave, defaultProgress, slotInfo, setActiveSlot,
  newestSlot, hasBackup, restoreBackup, canStartNgPlus,
  startNgPlus, exportSave, importSave, applyMeta, saveMeta }
  from '../systems/save.js';
import { shiftMorality, MORALITY, recordDecision, recordNpcTalk,
  factionEffects, shopPrice, addNpcTrust, applyDecisionChoice,
  shrineCleanse, cleanseCost } from '../systems/morality.js';
import { WEAPONS, RELICS, SKILLS, SKILL_BY_ID, ITEMS, canUnlock, equipRelic,
  DEFAULT_RELIC_SLOTS, weaponStateOf, upgradeWeapon, infuseWeapon,
  craftItem, sellItem, sellPrice, sellableItems, upgradeCost, INFUSIONS,
  CRAFT_RECIPES, makePlayerProjectile, weaponTier, REGION_MATERIAL_DROPS,
  consumableDamage, weaponSwapLocked,
  ENEMY_RESISTANCES, ENEMY_LOOT, computeStats, grantItem, canGrantItem } from '../systems/progression.js';
import { NPCS, QUESTS, ENDINGS, FACTIONS, visibleCodex,
  codexCompletion, npcGreeting, DECISIONS, endingFor,
  discoverCodexFor, dialogueCondMet } from '../systems/narrative.js';
import { startQuest, claimQuest, questStatus, visibleQuests,
  discoverSecretQuests, questObjectiveHud } from '../systems/quests.js';
import { REGION_NPC_MAP } from '../systems/registry.js';
import { fastTravelTarget, mapRooms } from '../world/level.js';
import { validateExtras, ACHIEVEMENTS, BOSS_SOUL_CHOICES, bossSoulChoice,
  secretEndingCheck, SECRET_ENDING, completionBreakdown, deathStatsSummary,
  merchantStock, GEMS, socketGem, unsocketGem, socketSummary, RELIC_SETS,
  setProgress, formatEffects, RECIPES, canCraft, craft, respec, respecCost,
  CHALLENGES, CHALLENGE_BY_ID, challengeStart,
  ARENA_WAVES, arenaWave, arenaReward, arenaStart, arenaWaveCleared,
  arenaAbort, arenaAdvance, dailyChallenge, DAILY_MODIFIERS,
  BOSS_IDS, BOSS_DEFS, BOSS_REPLAY_MODS, formatTime,
  speedrunStart, speedrunSplit, speedrunFinish, speedrunElapsed,
  recordGhostSample, pruneGhost, regionDropTable, resolveStance, STANCES,
  socketEffects, setEffects, masteryEffects, masteryLevel, stanceEffects,
  ENDGAME_SINK, buyEndgameSink, arenaModifier }
  from '../systems/extras.js';
import { extras, questEvent, checkAchievements,
  recordEchoOutcome, challengeEvent } from '../systems/live.js';
import { applyStats, stats } from '../entities/player.js';
import { releaseAll, ACTIONS, setRemap, remapConflict } from '../input.js';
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

// ================= v8 slice C: pixel-art icons + graphical panels ========
// Hand-drawn 12x12 pixel maps (Blasphemous-style item art), rendered as
// crisp SVG rects. Every weapon / relic / item / skill type gets its own
// distinct silhouette + palette. Palette chars:
// k outline w white g gold G dark-gold r red R dark-red b blue B navy
// p purple P dark-purple s silver S gray n brown N dark-brown e green
// E dark-green o orange y yellow c cyan f flesh t teal
const PX = {
  flask: '....gggg..../...gkkkkg.../....krrk..../...krwwrk.../..krwrrrk.../..krrrrrrk../.krrrrrrrrk./.krRrrrrRrk./.krRrrrrRrk./..kRRRRRRk../...kRRRRk.../............',
  tonic: '....ssss..../...skkkks.../....keek..../...kewwek.../..keeeeek.../..keeeeek.../.keeeeeeeek./.keEeeeeEek./.keEeeeeEek./..kEEEEEEk../...kEEEk..../............',
  salt: '............/.....ww...../....wwww..../...wwwwww.../..wwwwwwww../.wwwwwwwwww./wwwwwwwwwwww/ssssssssssss/SSSSSSSSSSSS/............/............/............',
  knife: '.........kk./........kssk/.......ksssk/......ksssk./.....ksssk../....kssk..../...knnk...../..knnnk...../.knnnk....../knnk......../kk........../............',
  firebomb: '.....kk...../....knnk..../...knnnnk.../..koooooo k./.kooyyyyook./kooywwyyyook/kooyyyyyyook/.kooooooo ok/..kRRRRRRk../...kRRRRk.../............/............',
  frostbomb: '.....kk...../....knnk..../...knnnnk.../..kcccccck../.kccwwwwcck./kccwwccwwcck/kcccccccccck/.kbbbbbbbbk./..kBBBBBBk../...kBBBk..../............/............',
  shard: '.....ww...../....wccw..../...wccccw.../..wccwwccw../.wccccccccw./wcccbbbbcccw/.wccbbbbccw./..wcbbbbcw../...wbbbbw.../....wbbw..../.....ww...../............',
  key: '...gggg...../..g....g..../.g..gg..g.../.g.g..g.g.../..g....g..../...gggg...../....gg....../....gg.g..../....gggg..../....gg....../....gg.g..../....gggg....',
  iron: '............/..ssssssss../.swwwwwwws../swssssssssws/ssssSSSSssSS/.SSSSSSSSSS./..SSSSSSSS../............/............/............/............/............',
  ash: '............/.....SS...../....SSSS..../...SSSSSS.../..SSSSSSSS../.SSSSSSSSSS./SSSSSSSSSSSS/kkkkkkkkkkkk/............/............/............/............',
  crystal: '.....cc...../....cccc..../...ccwwcc.../..ccwwwwcc../.ccwccccwcc./cccccbbccccc/.cccbbbbccc./..ccbbbbcc../...cbbbbc.../....cbbc..../.....cc...../............',
  emberheart: '...kk..kk.../..krrkkrrk../.kroorrorrk./krooyyyoork/kroywwyyork/.kroyyyork../..krooork.../...krrrk..../....krk...../.....k....../............/............',
  soul: '.....pp...../....pppp..../...ppwwpp.../..ppwwwwpp../.ppwppppwpp./pppppppppppp/.pppppppppp./..pp.pp.pp../...p.pp.p.../....p..p..../............/............',
  sigil: '.....gg...../....gYYg..../...gYYYYg.../..gYggggYg../.gYg....gYg./gYg..gg..gYg/gYg..gg..gYg/.gYg....gYg./..gYggggYg../...gYYYYg.../....gYYg..../.....gg.....',
  lantern: '.....gg...../....g..g..../...gggggg.../..gk....kg../..gk.yy.kg../..gk.yyykg../..gk.yy.kg../..gk....kg../...gggggg.../....gggg..../............/............',
  oathblade: '.....ss...../....swws..../....swws..../....swws..../....swws..../....swws..../..gggggggg../....gnng..../....gnng..../....gggg..../.....gg...../............',
  doll: '....ffff..../...ffffff.../...fkffkf.../...ffffff.../....ffff..../...pppppp.../..pppppppp../..pp.pp.pp../..pp.pp.pp../...pppppp.../...pp..pp.../............',
  seal: '....gggg..../..gg....gg../.g..rrrr..g./.g.rrrrrr.g./g.rrwrrwrr.g/g.rrrrrrrr.g/g.rrrrrrrr.g/.g.rrrrrr.g./.g..rrrr..g./..gg....gg../....gggg..../............',
  halo: '............/...gggggg.../..gYYYYYYg../.gY......Yg./gY........Yg/gY........Yg/.gY......Yg./..gYYYYYYg../...gggggg.../............/............/............',
  horn: '..........rr/.........rrr/........rrrr/.......rrrr./......rrrr../.....rrr..../....rrr...../...rrr....../..rrr......./.rrr......../rrr........./rr..........',
  heart: '...kk..kk.../..krrkkrrk../.krrrrrrrrk./krrwwrrrrrrk/krrwrrrrrrrk/.krrrrrrrrk./..krrrrrrk../...krrrrk.../....krrk..../.....kk...../............/............',
  shield: '..gggggggg../.gssssssssg./.gssbbbbssg./.gsbbbbbbsg./.gsbbwwbbsg./.gsbbbbbbsg./..gsbbbbsg../..ggsbbsgg../...ggssgg.../....gggg..../.....gg...../............',
  boots: '............/..nn....nn../..nn....nn../..nn....nn../..nn....nn../..nnn...nnn./..nnnn..nnnn/.nnnnn.nnnnn/nnnnnnnnnnnn/NNNNNNNNNNNN/............/............',
  chalice: '.gggggggggg./.g........g./.g.rrrrrr.g./..grrrrrrg../...grrrrg.../....gggg..../.....gg...../.....gg...../....gggg..../...gggggg.../............/............',
  bell: '.....gg...../....gggg..../....gggg..../...gggggg.../...gYYYYg.../..ggYYYYgg../..gggggggg../.gggggggggg./gggggggggggg/....gggg..../.....gg...../............',
  charm: '.....gg...../....gYYg..../...gYYYYg.../..gYYggYYg../.gYYg..gYYg./gYYg....gYYg/gYYg....gYYg/.gYYg..gYYg./..gYYggYYg../...gYYYYg.../....gYYg..../.....gg.....',
  rosary: '.....gg...../...gg..gg.../..g......g../.g..rrrr..g./.g.rrrrrr.g./g..rrrrrr..g/g...rrrr...g/.g...rr...g./..g..gg..g../...g.gg.g.../....gggg..../.....gg.....',
  rose: '...kk..kk.../..krrkkrrk../.krrrrrrrrk./krrwwrrrrrrk/.krrrrrrrrk./..krrrrrrk../....keek..../.e..keek..e./..ee.keek.ee/...e.keek.../....keek..../.....kk.....',
  core: '.....oo...../....oooo..../...ooyyoo.../..ooywwyoo../.ooywwwwyoo./ooywyyyywyoo/.ooyyyyyyoo./..ooyyyoo.../...ooooo..../....ooo...../.....o....../............',
  voidheart: '...kk..kk.../..kppkkppk../.kppppppppk./kppwwppppppk/kppwpppppppk/.kppppppppk./..kppppppk../...kppppk.../....kppk..../.....kk...../............/............',
  mark: '.....rr...../....rrrr..../....rrrr..../....rrrr..../..rrrrrrrr../.rrrrrrrrrr./..rrrrrrrr../....rrrr..../....rrrr..../....rrrr..../.....rr...../............',
  pact: '..rr....rr../.rrrr..rrrr./.rrrrrrrrrr./..rrrrrrrr../...rrrrrr.../..rr.rr.rr../.rr..rr..rr./rr...rr...rr/.....rr...../.....rr...../....rrrr..../............',
  sword: '.........ss./........swws/.......swws./......swws../.....swws.../....swws..../...gggs...../..gggg....../.gnng......./gnng......../gg........../............',
  greatsword: '.........sss/........ssws/.......ssws./......ssws../.....ssws.../....ssws..../...gggs...../..ggggg...../.gnng......./gnng......../gg........../............',
  daggers: 'ss........ss/sws......sws/.sws....sws./..sws..sws../...swssws.../....gggg..../...gnnng..../..gnn..nng../.gnn....nng./gg........gg/............/............',
  fists: '.ffff..ffff./ffffffffff f/ffffffffffff/fkffkfkffkff/ffffffffffff/.ffffffffff./..ffffffff../...ffffff.../....ffff..../............/............/............',
  wind: '............/..cccccc..../.c......cc../c....cccccc./.....c....c./..cccccc..../.c......cc../c....cccc.../.....c......//............/............',
  claw: '..ww..ww..ww/..ww..ww..ww/...w...w...w/...w...w...w/....w..w..w./....w..w..w./.....www..../......w...../............/............/............/............',
  drop: '.....rr...../....rrrr..../....rrrr..../...rrrrrr.../...rwwrrr.../..rrwwrrrr../..rrrrrrrr../..rrrrrrrr../...rrrrrr.../....rrrr..../............/............',
  swirl: '....pppp..../..pp....pp../.p..pppp..p./.p.p....p.p./p.p..pp..p.p/p.p..pp..p.p/.p.p....p.p./.p..pppp..p./..pp....pp../....pppp..../............/............',
  flame: '.....oo...../....oooo..../....oyyo..../...oyyyyo.../..oyywwyyo../..oywwwwyo../.oyywwwwyyo./.oyyyyyyyyo./..oyyyyyyo../...oooooo.../............/............',
  eye: '............/...gggggg.../..g......g../.g..rrrr..g./g..rwwwwr..g/g..rwkkrw..g/.g..rrrr..g./..g......g../...gggggg.../............/............/............',
  star: '.....gg...../.....gg...../....gggg..../gggggggggggg/.gggggggggg./..gggggggg../...gg..gg.../..gg....gg../.gg......gg./............/............/............',
  scroll: '..nnnnnnnn../.nwwwwwwwwn./.nwkkkkkkn../.nwwwwwwwwn./.nwkkkkwwn../.nwwwwwwwwn./.nwkkkkkkn../.nwwwwwwwwn./..nnnnnnnn../............/............/............',
  trophy: '.gggggggggg./g.gggggggg.g/g.g.rrrr.g.g/.ggrrrrrrgg./..grrrrrrg../...gggggg.../.....gg...../....gggg..../...gggggg.../............/............/............',
  banner: '....nn....../...nrrrrrr../...nrrrrrrr./...nrrwwrrr./...nrrrrrr../...nrrrrr.../...nrr......//...nn......./...nn......./............/............',
  book: '............/..nnn..nnn../.nwwwnnwwwn./.nwwwnnwwwn./.nwknnnnkn../.nwwwnnwwwn./.nwwwnnwwwn./..nnn..nnn../............/............/............/............',
  hammer: '...ssssss.../..ssssssss../..ss....ss../...ssssss.../.....nn...../.....nn...../.....nn...../.....nn...../....nnnn..../............/............/............',
  gem: '.....cc...../....cccc..../...ccwwcc.../..ccwwwwcc../.cccccccccc./..cbbbbbbc../...cbbbbc.../....cbbc..../.....cc...../............/............/............',
  chest: '............/.nnnnnnnnnn./nNNNNNNNNNNn/nnnnnggnnnnn/nnnnnggnnnnn/nNNNNNNNNNNn/.nnnnnnnnnn./............/............/............/............/............',
  question: '....pppp..../..pp....pp../..p......p../.......pp.../......pp..../.....pp...../.....pp...../............/.....pp...../.....pp...../............/............',
  salt2: '............/.....ww...../....wwww..../...wwwwww.../..wwwwwwww../.wwwwwwwwww./wwwwwwwwwwww/ssssssssssss/............/............/............/............',
};
const PX_PAL = { k: '#140a10', w: '#fff6e0', g: '#c9a44a', G: '#7a5c1c',
  Y: '#f0d48a', r: '#d42a2a', R: '#7d0f14', b: '#3a6ad4', B: '#1c2c5c',
  p: '#9a5ae0', P: '#4a2a72', s: '#d8dee8', S: '#7c8694', n: '#8a5a34',
  N: '#4c2f18', e: '#4fae72', E: '#1e5c3a', o: '#f08a2a', y: '#ffd94a',
  c: '#8ad8f0', f: '#f0c8a8', t: '#3aa898' };
const pxCache = {};
function pxIcon(name, cls = 'wd-px') {
  const map = PX[name] || PX.star;
  if (!pxCache[name]) {
    const rows = map.split('/');
    let rects = '';
    rows.forEach((row, y) => {
      let x = 0;
      while (x < row.length) {
        const ch = row[x];
        if (ch === '.' || ch === ' ' || !PX_PAL[ch]) { x++; continue; }
        let x2 = x;
        while (x2 < row.length && row[x2] === ch) x2++;
        rects += `<rect x="${x}" y="${y}" width="${x2 - x}" height="1" fill="${PX_PAL[ch]}"/>`;
        x = x2;
      }
    });
    pxCache[name] = rects;
  }
  return `<svg class="${cls}" viewBox="0 0 12 12" shape-rendering="crispEdges" aria-hidden="true">${pxCache[name]}</svg>`;
}
const ITEM_ICON = { holy_blood_flask: 'flask', stamina_tonic: 'tonic',
  cleansing_salt: 'salt', throwing_knife: 'knife', firebomb: 'firebomb',
  frost_bomb: 'frostbomb', soul_shard: 'shard', gate_key: 'key',
  shrine_key: 'key', pale_iron: 'iron', grave_ash: 'ash',
  frost_crystal: 'crystal', ember_heart: 'emberheart',
  gate_guardian_soul: 'soul', ember_sigil: 'sigil', grave_salt: 'salt',
  pilgrim_lantern: 'lantern', oathblade: 'oathblade', cloth_doll: 'doll',
  bishops_seal: 'seal', ashen_warden_soul: 'soul',
  abyss_sovereign_soul: 'soul', nameless_saint_soul: 'soul' };
const RELIC_ICON = { halo_shard: 'halo', horn_fragment: 'horn',
  saints_heart: 'heart', iron_vow: 'shield', pilgrim_boots: 'boots',
  blood_chalice: 'chalice', soul_lantern: 'lantern', frost_seal: 'crystal',
  ember_seal: 'emberheart', grave_bell: 'bell', quickstep_charm: 'charm',
  frost_heart: 'crystal', golden_rosary: 'rosary', blood_rose: 'rose',
  ember_core: 'core', void_heart: 'voidheart', executioners_mark: 'mark',
  glass_halo: 'halo', hungry_horn: 'horn', lead_boots: 'boots',
  blood_pact: 'pact', echo_bell: 'bell' };
const WEAPON_ICON = { none: 'fists', greatsword: 'greatsword',
  longsword: 'sword', daggers: 'daggers' };
const SKILL_ICON = { holy_radiant_edge: 'sword', holy_mending: 'flask',
  holy_aegis: 'shield', holy_dawn_step: 'wind', holy_absolution: 'halo',
  holy_seraph: 'star', abyss_hunger: 'claw', abyss_blood_rite: 'drop',
  abyss_shadow_step: 'swirl', abyss_devour: 'flame',
  abyss_corrupt_touch: 'voidheart', abyss_white_devil: 'horn',
  human_vigor: 'heart', human_endurance: 'wind', human_footwork: 'boots',
  human_opportunist: 'eye', human_parry_master: 'shield',
  human_undying: 'flask' };
const iconForItem = id => pxIcon(ITEM_ICON[id] || 'star');
const iconForRelic = id => pxIcon(RELIC_ICON[id] || 'rosary');
const iconForWeapon = id => pxIcon(WEAPON_ICON[id] || 'sword');
// Ornate icon tab bar (reference): bag / abilities / journal / map.
const WD_TABS = [
  ['bag', 'i-rosary', 'Bag', 'کیف'], ['skills', 'i-skill', 'Abilities', 'توانایی‌ها'],
  ['journal', 'i-book', 'Journal', 'ژورنال'], ['map', 'i-map', 'Map', 'نقشه']];
function ensureTabs(panelId, active) {
  const card = document.querySelector('#' + panelId + ' .card');
  if (!card) return;
  let bar = card.querySelector('.wd-tabs');
  if (!bar) {
    bar = document.createElement('nav'); bar.className = 'wd-tabs';
    card.prepend(bar);
  }
  bar.innerHTML = WD_TABS.map(([name, ico, en, faName]) =>
    `<button type="button" class="wd-tab ${name === active ? 'on' : ''}"
      data-tab="${name}" aria-label="${fa() ? faName : en}">
      <svg aria-hidden="true"><use href="#${ico}"/></svg>
      <span class="wd-tabLbl">${fa() ? faName : en}</span></button>`).join('');
  bar.querySelectorAll('[data-tab]').forEach(b =>
    b.onclick = () => openPanel(b.dataset.tab));
}
function keepScroll(bodyId, render) {
  const el = $(bodyId), top = el ? el.scrollTop : 0;
  render();
  if (el) el.scrollTop = top;
}
export function syncLangBits() {
  // v8.1: every [data-en][data-fa] label follows the language (settings
  // rows, rotate hint, audio test, HUD/touch options). Option elements
  // included; their value attributes are untouched.
  document.querySelectorAll('[data-en][data-fa]').forEach(el => {
    if (el.id === 'rotateHint' && el.classList.contains('on')) return;
    el.textContent = fa() ? el.dataset.fa : el.dataset.en;
  });
  const fs = $('fsBtn');
  if (fs && !document.fullscreenElement)
    fs.textContent = fa() ? 'ورود' : 'Enter';
  renderControlsGuide();
}
// v8.1 extra settings (audit6): per-bus audio, mute, HUD scale/mode,
// touch preset. state.js loadSettings() only restores its own known keys,
// so these live in the same 'wd-set' blob (saveSettings writes all of
// G.S) and are merged back here from the raw stored object. audio()
// already honours G.S.master/ambience/dialogue/ui/muted (0..100).
const EXTRA_SET = { master: 92, ambience: 70, dialogue: 90, ui: 80,
  muted: false, hudScale: 100, hudMode: 'full', touchPreset: 'classic',
  touchLayout: {} };
export const TOUCH_IDS = ['stick', 'bAtk', 'bJump', 'bRoll', 'bBlock',
  'bHeal', 'bDash', 'bSkill', 'bAct', 'bStance'];
let extraMerged = false;
function mergeExtraSettings() {
  if (extraMerged) return; extraMerged = true;
  const raw = store.getJSON('wd-set', {}) || {};
  for (const [k, dflt] of Object.entries(EXTRA_SET)) {
    const v = raw[k];
    G.S[k] = (typeof v === typeof dflt) ? v : dflt;
  }
  for (const k of ['master', 'ambience', 'dialogue', 'ui'])
    G.S[k] = clamp(+G.S[k] || 0, 0, 100);
  G.S.hudScale = clamp(+G.S.hudScale || 100, 70, 130);
  if (!['full', 'minimal', 'hidden'].includes(G.S.hudMode))
    G.S.hudMode = 'full';
  if (!['classic', 'compact', 'raised', 'lefty'].includes(G.S.touchPreset))
    G.S.touchPreset = 'classic';
  // audit7 touch layout editor positions: {id:{x,y}} in % of the stage,
  // validated/clamped on merge so a corrupt blob cannot lose a button.
  const layout = {};
  if (G.S.touchLayout && typeof G.S.touchLayout === 'object')
    for (const id of TOUCH_IDS) {
      const p = G.S.touchLayout[id];
      if (p && Number.isFinite(+p.x) && Number.isFinite(+p.y))
        layout[id] = { x: clamp(+p.x, 0, 92), y: clamp(+p.y, 0, 88) };
    }
  G.S.touchLayout = layout;
}

// v8.1 per-input control guides (audit6): keyboard (live from ACTIONS +
// the player's attack remap), touch, gamepad (standard mapping, mirrors
// PAD in input.js). Re-rendered on language switch via syncLangBits().
function renderControlsGuide() {
  const host = $('controlsGuide'); if (!host) return;
  const ACT = { left: ['چپ', 'Move left'], right: ['راست', 'Move right'],
    down: ['پایین / ضربه سنگین با حمله', 'Down / heavy with attack'],
    jump: ['پرش', 'Jump'], attack: ['حمله', 'Attack'],
    roll: ['غلت', 'Roll'], block: ['دفاع', 'Block'], heal: ['درمان', 'Heal'],
    interact: ['تعامل / دعا', 'Interact / pray'], dash: ['گام سایه', 'Shadow dash'],
    skill: ['مهارت سلاح', 'Weapon skill'], stance: ['حالت شمشیر', 'Stance'],
    weapon: ['تعویض سلاح', 'Cycle weapon'], map: ['نقشه', 'Map'],
    bag: ['کیف', 'Bag'], skills: ['مهارت‌ها', 'Skills'] };
  const keyName = k => k === ' ' ? 'Space' : k === 'arrowleft' ? '←'
    : k === 'arrowright' ? '→' : k === 'arrowup' ? '↑'
    : k === 'arrowdown' ? '↓' : k.toUpperCase();
  const kbRows = Object.entries(ACT).map(([a, [f, e]]) => {
    const remap = a === 'attack' && G.S?.remap?.attack;
    const keys = (remap ? [G.S.remap.attack, ...ACTIONS[a]] : ACTIONS[a])
      .map(keyName).join(' / ');
    return `<div class="cgRow"><span>${fa() ? f : e}</span><b>${esc(keys)}</b></div>`;
  }).join('') +
    `<div class="cgRow"><span>${T('توقف', 'Pause')}</span><b>Esc</b></div>` +
    `<div class="cgRow"><span>${T('تمام‌صفحه افقی', 'Fullscreen landscape')}</span><b>F</b></div>`;
  const touchRows = [
    ['جوی‌استیک چپ', 'Left stick', T('حرکت — بالا = پرش', 'Move — up = jump')],
    ['شمشیر', 'Sword', T('حمله', 'Attack')],
    ['پیکان خمیده', 'Curved arrow', T('پرش', 'Jump')],
    ['چرخش', 'Swirl', T('غلت', 'Roll')],
    ['سپر', 'Shield', T('دفاع (نگه دارید)', 'Block (hold)')],
    ['فلاسک', 'Flask', T('درمان', 'Heal')],
    ['پیکان دوخط', 'Dash arrow', T('گام سایه', 'Shadow dash')],
    ['ستاره', 'Star', T('مهارت سلاح', 'Weapon skill')],
    ['دست دعا', 'Praying hands', T('تعامل', 'Interact')],
    ['شمشیر عمودی', 'Upright sword', T('حالت جنگی', 'Stance')],
  ].map(([f, e, what]) =>
    `<div class="cgRow"><span>${what}</span><b>${fa() ? f : e}</b></div>`).join('');
  const padRows = [
    ['حرکت', 'Move', 'Left stick / D-pad'], ['پرش', 'Jump', 'A / ✕'],
    ['غلت', 'Roll', 'B / ○'], ['حمله', 'Attack', 'X / □'],
    ['درمان', 'Heal', 'Y / △'], ['دفاع', 'Block', 'LB / L1'],
    ['تعامل', 'Interact', 'RB / R1'], ['گام سایه', 'Shadow dash', 'LT / L2'],
    ['مهارت سلاح', 'Weapon skill', 'RT / R2'], ['حالت جنگی', 'Stance', 'R3'],
    ['نقشه', 'Map', 'View / Share'], ['توقف', 'Pause', 'Menu / Options'],
  ].map(([f, e, btn]) =>
    `<div class="cgRow"><span>${fa() ? f : e}</span><b>${btn}</b></div>`).join('');
  host.innerHTML =
    `<h4>${T('صفحه‌کلید', 'Keyboard')}</h4><div class="cgGrid">${kbRows}</div>` +
    `<h4>${T('لمسی', 'Touch')}</h4><div class="cgGrid">${touchRows}</div>` +
    `<h4>${T('دسته بازی', 'Gamepad')}</h4><div class="cgGrid">${padRows}</div>`;
}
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
    { const g = grantItem(pr, reward.item, reward.itemCount || 1,
        { overflowSouls: true }); P.souls += g.soulsDelta; }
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
    const ex0 = extras();
    const types = arenaWave(wave, ex0.arena?.seed || 0,
      G.progress?.ngPlus || 0);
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
  ex.arena = { ...arenaStart(G.playTime || 0, G.region,
      { endless: (ex.arenaBestWave || 0) >= 10,
        clears: ex.arenaClears || 0 }),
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
    const r = arenaWaveCleared(ar, G.playTime || 0,
      { ng: G.progress?.ngPlus || 0,
        firstClear: ar.wave === 10 && !(ex.arenaClears > 0) });
    ex.arena = r.arena;
    ex.arenaBestWave = Math.max(ex.arenaBestWave || 0, r.clearedWave);
    if (r.done) ex.arenaClears = (ex.arenaClears || 0) + 1;
    P.souls += r.reward.souls;
    if (r.reward.relic && RELICS[r.reward.relic] &&
        !G.progress.relicsOwned.includes(r.reward.relic)) {
      G.progress.relicsOwned.push(r.reward.relic);
      toast('◆ ' + RELICS[r.reward.relic].name[L()]);
    }
    sfx.shrine(); checkAchievements();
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
    (region ? ' · ' + (REGION_TUPLE[region]?.[fa() ? 0 : 1] || region) : ''));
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
    if (r.split) toast(T(`اسپلیت ${REGION_TUPLE[r.split.region][0]}: `,
      `Split ${REGION_TUPLE[r.split.region][1]}: `) +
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
  G.ui.panelOpen = !!id?.endsWith('Panel');
  // Continue falls back to the newest slot (audit9 #107).
  $('continueBtn').disabled = newestSlot() < 0;
  if (id === 'menu') renderMenuExtras();
  if (id === 'over') renderDeathSummary();
  if (id) { sfx.uiMove?.(); focusFirst(id); }
  updateTouch();
}
// ---- keyboard/gamepad menu navigation (audit9 #89) ----
// Every visible enabled control in the open panel is reachable:
// arrows/D-pad move by geometry, Enter/A confirms, Esc/B goes back.
// Focus ring = .navFocus + real DOM focus (screen readers follow).
const NAV_SEL = 'button:not(:disabled),select,input,[tabindex="0"]';
function navItems() {
  const open = panels.find(p => $(p) &&
    !$(p).classList.contains('hidden'));
  const root = $('newGameCard') || (open && $(open));
  if (!root) return [];
  return [...root.querySelectorAll(NAV_SEL)].filter(el =>
    el.offsetParent !== null || el.getClientRects().length);
}
function setNavFocus(el) {
  document.querySelectorAll('.navFocus')
    .forEach(x => x.classList.remove('navFocus'));
  if (!el) return;
  el.classList.add('navFocus');
  if (el.classList.contains('mi')) {
    el.closest('.menuList')?.querySelectorAll('.mi')
      .forEach(x => x.classList.toggle('sel', x === el));
  }
  try { el.focus({ preventScroll: true }); } catch (e) {}
  el.scrollIntoView?.({ block: 'nearest' });
}
function focusFirst(panelId) {
  if (G.lastInput === 'touch') return; // don't ring for touch users
  const root = $(panelId); if (!root) return;
  const items = [...root.querySelectorAll(NAV_SEL)]
    .filter(el => el.getClientRects().length);
  const sel = items.find(el => el.classList.contains('sel')) || items[0];
  if (sel) setNavFocus(sel);
}
export function navMove(dx, dy) {
  const items = navItems(); if (!items.length) return;
  const cur = items.find(el => el.classList.contains('navFocus')) ||
    document.activeElement;
  if (!items.includes(cur)) { setNavFocus(items[0]); return; }
  const r = cur.getBoundingClientRect();
  const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
  let best = null, bestScore = Infinity;
  for (const el of items) {
    if (el === cur) continue;
    const q = el.getBoundingClientRect();
    const vx = q.left + q.width / 2 - cx, vy = q.top + q.height / 2 - cy;
    const along = vx * dx + vy * dy;
    if (along <= 4) continue;
    const across = Math.abs(vx * dy - vy * dx);
    const score = along + across * 2.2;
    if (score < bestScore) { bestScore = score; best = el; }
  }
  if (best) { setNavFocus(best); audio(); sfx.uiMove(); }
}
export function navConfirm() {
  const items = navItems();
  const cur = items.find(el => el.classList.contains('navFocus')) ||
    items.find(el => el.classList.contains('sel')) || items[0];
  if (!cur) return;
  if (cur.tagName === 'SELECT' || cur.type === 'range') {
    cur.focus(); return; }
  cur.click();
}
export function navBack() {
  if ($('newGameCard')) { $('newGameCard').remove(); return; }
  if (G.ui.panelOpen) { closePanel(); return; }
  const open = panels.find(p => $(p) &&
    !$(p).classList.contains('hidden'));
  if (open === 'settings') show(setReturn);
  else if (open === 'extras' || open === 'slotsPanel') show('menu');
  else if (G.state === 'pause') resumeGame();
}
// Main-menu cards (audit9 #95/#107): continue summary, daily, trials.
function renderMenuExtras() {
  let host = $('menuExtras');
  if (!host) {
    host = document.createElement('div'); host.id = 'menuExtras';
    $('menu').querySelector('.menuList')?.after(host);
  }
  const infos = slotInfo(), newest = newestSlot();
  const cont = newest >= 0 ? infos[newest] : null;
  const daily = dailyChallenge(new Date(),
    { discovered: cont ? [cont.region] : ['frostfall'] });
  host.innerHTML =
    (cont ? `<button type="button" class="menuCard" id="continueCard">
       <b>${T('ادامهٔ سفر', 'Continue the road')} · ${esc(regionName(cont.region))}</b>
       ✦ ${faDigits(cont.souls)} ${T('روح', 'souls')} · ☠ ${faDigits(cont.deaths)}${cont.ngPlus ? ' · NG+' + faDigits(cont.ngPlus) : ''}
       </button>` : '') +
    `<button type="button" class="menuCard" id="dailyCard">
       <b>☀ ${T('چالش روزانه', 'Daily challenge')}</b>
       ${esc(CHALLENGE_BY_ID[daily.challenge]?.name[L()] || '')} · ${esc(regionName(daily.region))}
     </button>
     <button type="button" class="menuCard" id="trialsCard">
       <b>♜ ${T('آزمون‌ها و میدان', 'Trials & Arena')}</b>
       ${T('میدان، نبرد دوباره، چالش‌ها', 'Arena, rematches, challenges')}
     </button>`;
  const cc = $('continueCard');
  if (cc) cc.onclick = () => startGame(true);
  const dc = $('dailyCard'), tc = $('trialsCard');
  const openTrials = async () => {
    if (!G.progress || !hasSave()) {
      toast(T('اول یک سفر را آغاز کن', 'Start a journey first')); return; }
    await startGame(true);
    if (G.state === 'play') openPanel('journal');
  };
  if (dc) dc.onclick = openTrials;
  if (tc) tc.onclick = openTrials;
}
// Ability unlock card (audit9 #95): a real moment, not just a toast.
export function showUnlockCard(abilityId) {
  const def = { 'holy-seal': [T('مهر مقدس', 'Holy Seal'),
      T('درهای مهرشده با تعامل باز می‌شوند.', 'Sealed gates open with Interact.')],
    'shadow-dash': [T('گام سایه', 'Shadow Dash'),
      T(G.lastInput === 'touch' ? 'دکمهٔ گام سایه — در هوا هم کار می‌کند.'
        : G.lastInput === 'pad' ? 'LT — در هوا هم کار می‌کند.'
        : 'V — در هوا هم کار می‌کند.',
        G.lastInput === 'touch' ? 'Dash button — works in mid-air too.'
        : G.lastInput === 'pad' ? 'LT — works in mid-air too.'
        : 'V — works in mid-air too.')] }[abilityId];
  if (!def) return;
  $('unlockCard')?.remove();
  const card = document.createElement('div');
  card.id = 'unlockCard';
  card.innerHTML = `<span>${T('توان تازه', 'New ability')}</span>` +
    `<b>◆ ${esc(def[0])}</b><span>${esc(def[1])}</span>`;
  $('stage').appendChild(card);
  setTimeout(() => card.remove(), 4200);
}
// New Game confirm + difficulty select (audit9 #92/#95): overwriting a
// save is never one accidental tap.
function confirmNewGame() {
  $('newGameCard')?.remove();
  const has = hasSave(G.slot);
  const diffs = [[0, 'آسان', 'Easy'], [1, 'معمولی', 'Normal'],
    [2, 'سخت', 'Hard'], [3, 'کابوس', 'Nightmare']];
  const card = document.createElement('div');
  card.id = 'newGameCard';
  card.innerHTML = `<div class="dlg" role="dialog" aria-modal="true">
    <span class="dlgName">${T('بازی جدید', 'New Game')}</span>
    <p class="dlgText">${has
      ? T(`ذخیرهٔ ${faDigits(G.slot + 1)} بازنویسی می‌شود. مطمئنی؟`,
          `Slot ${G.slot + 1} will be overwritten. Are you sure?`)
      : T('سفری تازه آغاز می‌شود.', 'A fresh road begins.')}</p>
    <div class="diffRow" role="radiogroup" aria-label="Difficulty">
      ${diffs.map(([v, f, e]) => `<button type="button" data-diff="${v}"
        class="${G.S.difficulty === v ? 'on' : ''}">${fa() ? f : e}</button>`).join('')}
    </div>
    <nav class="menuList" style="flex-direction:row;gap:10px;width:100%">
      <button class="mi sel" id="ngConfirm">${has
        ? T('بازنویسی کن', 'Overwrite') : T('آغاز', 'Begin')}</button>
      <button class="mi" id="ngCancel">${T('بازگشت', 'Back')}</button>
    </nav></div>`;
  $('stage').appendChild(card);
  card.querySelectorAll('[data-diff]').forEach(b => b.onclick = () => {
    G.S.difficulty = +b.dataset.diff; saveSettings();
    card.querySelectorAll('[data-diff]').forEach(x =>
      x.classList.toggle('on', x === b));
    if ($('sDiff')) $('sDiff').value = G.S.difficulty;
  });
  $('ngCancel').onclick = () => { card.remove(); sfx.uiBack?.(); };
  $('ngConfirm').onclick = () => { card.remove(); startGame(false); };
  setNavFocus($('ngConfirm'));
}
export function applyTouchVars() { const t = $('touch'); if (!t) return;
  mergeExtraSettings();
  const preset = G.S.touchPreset || 'classic';
  // compact = same layout, 15% smaller cluster on top of the size slider;
  // raised/lefty move positions in CSS (.preset-* in style.css).
  const factor = preset === 'compact' ? 0.85 : 1;
  t.style.setProperty('--btnScale', (G.S.btnSize / 100) * factor);
  t.style.setProperty('--btnOp', G.S.btnOp / 100);
  t.classList.toggle('preset-compact', preset === 'compact');
  t.classList.toggle('preset-raised', preset === 'raised');
  t.classList.toggle('preset-lefty', preset === 'lefty');
  // audit7: custom dragged positions override the preset per button
  const layout = G.S.touchLayout || {};
  for (const id of TOUCH_IDS) {
    const el = $(id); if (!el) continue;
    const p = layout[id];
    if (p) {
      el.style.left = p.x + '%'; el.style.top = p.y + '%';
      el.style.right = 'auto'; el.style.bottom = 'auto';
    } else {
      el.style.left = ''; el.style.top = '';
      el.style.right = ''; el.style.bottom = '';
    }
  } }
// audit7 touch layout editor: drag any touch button/stick; positions
// (% of stage) save on release into G.S.touchLayout via saveSettings.
// Capture-phase handlers on #touch keep input.js game bindings from
// firing while editing.
let touchEditing = false;
export function startTouchEdit() {
  mergeExtraSettings();
  const t = $('touch'), bar = $('touchEditBar');
  if (!t || !bar) return;
  touchEditing = true;
  t.classList.add('on', 'editing');
  bar.classList.remove('hidden');
  syncLangBits();
}
export function endTouchEdit() {
  touchEditing = false;
  $('touch')?.classList.remove('editing');
  $('touchEditBar')?.classList.add('hidden');
  saveSettings(); updateTouch();
}
export function resetTouchLayout() {
  mergeExtraSettings();
  G.S.touchLayout = {};
  applyTouchVars(); saveSettings();
  toast(T('چیدمان لمسی بازنشانی شد', 'Touch layout reset'));
}
function bindTouchEditor() {
  const t = $('touch'); if (!t) return;
  let drag = null;
  t.addEventListener('pointerdown', e => {
    if (!touchEditing) return;
    const el = e.target.closest('.tbtn,#stick');
    e.preventDefault(); e.stopPropagation();
    if (!el) return;
    const r = el.getBoundingClientRect(), stage = t.getBoundingClientRect();
    drag = { el, id: el.id, dx: e.clientX - r.left,
      dy: e.clientY - r.top, stage };
    el.classList.add('dragging');
    try { t.setPointerCapture(e.pointerId); } catch (err) { /* noop */ }
  }, true);
  t.addEventListener('pointermove', e => {
    if (!touchEditing || !drag) return;
    e.preventDefault(); e.stopPropagation();
    const { stage } = drag;
    const x = clamp((e.clientX - drag.dx - stage.left) /
      stage.width * 100, 0, 92);
    const y = clamp((e.clientY - drag.dy - stage.top) /
      stage.height * 100, 0, 88);
    // Overlap rejection (audit9 #97): a button may not be dropped on
    // top of another — the move is refused, last good spot stays.
    const r = drag.el.getBoundingClientRect();
    const nx = stage.left + x / 100 * stage.width;
    const ny = stage.top + y / 100 * stage.height;
    const overlaps = TOUCH_IDS.some(id => {
      if (id === drag.id) return false;
      const o = $(id)?.getBoundingClientRect();
      return o && nx < o.right - 6 && nx + r.width > o.left + 6 &&
        ny < o.bottom - 6 && ny + r.height > o.top + 6;
    });
    if (overlaps) { drag.el.classList.add('conflict'); return; }
    drag.el.classList.remove('conflict');
    G.S.touchLayout[drag.id] = { x: +x.toFixed(2), y: +y.toFixed(2) };
    applyTouchVars();
  }, true);
  const end = e => {
    if (!touchEditing) return;
    e.stopPropagation();
    if (drag) { drag.el.classList.remove('dragging'); drag = null;
      saveSettings(); }
  };
  t.addEventListener('pointerup', end, true);
  t.addEventListener('pointercancel', end, true);
  if ($('touchEditBtn')) $('touchEditBtn').onclick = startTouchEdit;
  if ($('touchResetBtn')) $('touchResetBtn').onclick = resetTouchLayout;
  if ($('touchEditDone')) $('touchEditDone').onclick = endTouchEdit;
  if ($('touchEditReset')) $('touchEditReset').onclick = resetTouchLayout;
}
export function updateTouch() { const coarse = matchMedia('(any-pointer:coarse)').matches;
  $('touch').classList.toggle('on', touchEditing ||
    (G.state === 'play' && (G.S.touch === 'on' || (G.S.touch === 'auto' && coarse)))); }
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
    if (continueSave) {
      if (!hasSave()) { const n = newestSlot();
        if (n >= 0) setActiveSlot(n); } // continue fallback (#107)
      const pr = loadSave(); if (!pr) { show('menu'); return; }
      G.progress = applyMeta(pr); applyProgressToPlayer();
      setLoadProgress(33); // stage 1/3 save read
      await loadRegion(pr.region, pr.spawn);
      P.spawn = pr.spawn; P.spawnRegion = pr.spawnRegion; P.x = pr.spawn;
    } else {
      G.progress = applyMeta(defaultProgress()); reset(true); applyStats();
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
  $('loadTxt').textContent = L() === 'fa' ? 'در حال آماده‌سازی…' : 'Preparing…';
  $('loadSub').textContent = id ? regionName(id) : '';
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
  // v8.3 (audit9 #53): endingFor() actually decides — morality plus
  // the last_gate choice; secret ending still overrides when earned.
  const id = secret ? SECRET_ENDING.id
    : endingFor(P.mor, pr?.decisions || []), e = ENDINGS[id];
  if (pr) discoverCodexFor(pr, 'lore', 'ending');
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
  if (pr) saveMeta(pr);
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
export function renderDeathSummary() {
  const host = $('deathSummary'); if (!host) return;
  const ex = G.progress ? extras() : null;
  const ds = ex ? deathStatsSummary(ex.deathStats) : null;
  const echoSouls = P.souls;
  host.innerHTML = ds
    ? `${T('مرگ‌ها', 'Deaths')}: ${faDigits(ds.deaths)} · ` +
      `${T('روح همراه', 'Souls carried')}: ✦ ${faDigits(echoSouls)}` +
      (echoSouls > 0
        ? `<br>${T('روح‌هایت همان‌جا که افتادی می‌مانند — برگرد و بردارشان، وگرنه با مرگ بعدی گم می‌شوند.',
            'Your souls remain where you fell — reclaim them, or a second death loses them.')}`
        : '')
    : '';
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
  G.state = 'play'; show(null); sfx.shrine();
  saveProgress({ immediate: true });
  if (G.echo?.souls > 0)
    toast(T(`پژواک روح: ✦ ${faDigits(G.echo.souls)} در ${regionName(G.echo.region)}`,
      `Soul echo: ✦ ${G.echo.souls} in ${regionName(G.echo.region)}`));
}
// ---------- panels ----------
export function openPanel(name) {
  if (G.state !== 'play' && G.state !== 'pause') return;
  // Tab switching inside an open panel keeps the original return state.
  if (!G.ui.panelOpen) panelReturn = G.state;
  G.state = 'pause'; releaseAll();
  ({ map: renderMap, bag: renderBag, skills: renderSkills,
     journal: renderJournal }[name] || (() => {}))();
  show(name + 'Panel');
  const body = $(name + 'Body'); if (body) body.scrollTop = 0;
}
function closePanel() {
  G.ui.panelOpen = false;
  if (panelReturn === 'menu') { G.state = 'menu'; show('menu'); return; }
  G.state = panelReturn === 'pause' ? 'pause' : 'play';
  show(G.state === 'pause' ? 'pause' : null); }
// Region names come from i18n.REGION_NAMES (single source, audit9 #96);
// this adapter keeps the [fa,en] tuple shape local call sites use.
const REGION_TUPLE = Object.fromEntries(Object.entries(REGION_NAMES)
  .map(([id, n]) => [id, [n.fa, n.en]]));
let mapZoom = 1, mapSel = null, mapDataCache = null;
// audit7 map pan: drag offset in px, clamped to the zoom overflow so
// the world can never be dragged off-stage. Reset on recenter/zoom-out.
let mapPan = { x: 0, y: 0 };
const clampMapPan = stage => {
  const w = stage?.clientWidth || 800, h = stage?.clientHeight || 360;
  const mx = Math.max(0, (mapZoom - 1) * w / 2);
  const my = Math.max(0, (mapZoom - 1) * h / 2);
  mapPan.x = clamp(mapPan.x, -mx, mx);
  mapPan.y = clamp(mapPan.y, -my, my);
};
const MAP_ANCHOR = { frostfall: [1, 54], cathedral: [15, 12],
  crimson: [34, 52], ashen: [52, 10], abyss: [68, 48] };
const MAP_TINT = { frostfall: '#2e3d55', cathedral: '#3d3a2e',
  crimson: '#452428', ashen: '#45301e', abyss: '#33244a' };
// v8.1 audit6: rooms drawn from REAL geometry (mapRooms rect/geometry/
// links/icons), scaled into each region's anchor box on the world map.
const MAP_BOX = [30, 34];
function mapRoomPos(regionId, room) {
  const [ax, ay] = MAP_ANCHOR[regionId] || [0, 40];
  const r = room?.rect;
  if (!r) return [ax, ay, MAP_BOX[0] / 4, MAP_BOX[1] / 2];
  return [ax + r.nx * MAP_BOX[0], ay + r.ny * MAP_BOX[1],
    Math.max(2.2, r.nw * MAP_BOX[0]), Math.max(3, r.nh * MAP_BOX[1])];
}
const MAP_ICO = { shrine: ['i-flame', '#ffe9a8'], boss: ['i-skull', '#ff8a7a'],
  miniboss: ['i-skull', '#ffb27a'], npc: ['i-bag', '#e8c9a0'],
  secret: ['i-map', '#c9a0ff'], mechanism: ['i-key', '#9fd8e8'],
  shortcut: ['i-map', '#a8e8b0'], gate: ['i-halo', '#f0d48a'] };
const MAP_PAINT = `<svg class="wd-mapPaint" viewBox="0 0 800 360" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
<defs><linearGradient id="wdSky" x1="0" y1="0" x2="0" y2="1">
<stop offset="0" stop-color="#3a1420"/><stop offset=".45" stop-color="#5c2418"/>
<stop offset=".72" stop-color="#2c1214"/><stop offset="1" stop-color="#140a0e"/></linearGradient></defs>
<rect width="800" height="360" fill="url(#wdSky)"/>
<circle cx="648" cy="58" r="30" fill="#e8c9a0" opacity=".8"/>
<circle cx="648" cy="58" r="46" fill="#e8c9a0" opacity=".14"/>
<path d="M0 210 L90 110 L160 185 L250 84 L340 180 L430 96 L520 190 L610 104 L700 186 L800 120 L800 360 L0 360Z" fill="#33161c"/>
<path d="M0 262 L120 168 L220 244 L330 150 L450 250 L560 162 L670 248 L800 176 L800 360 L0 360Z" fill="#221014"/>
<path d="M596 250 l10-86 8 26 10-52 9 34 8-22 11 100Z" fill="#180b10"/>
<path d="M120 300 l8-58 7 18 8-34 7 24 6-14 9 64Z" fill="#150a0e"/>
<path d="M0 322 Q200 296 400 318 T800 310 L800 360 L0 360Z" fill="#10070b"/>
<g fill="#f0d48a" opacity=".75"><circle cx="622" cy="196" r="2.4"/><circle cx="640" cy="216" r="2"/><circle cx="150" cy="262" r="2"/></g>
</svg>`;
async function loadMapData() {
  if (mapDataCache) return mapDataCache;
  try {
    const m = await import('../world/regions/index.js');
    // Current region first (audit9 #106): the map the player is
    // standing in renders immediately; the rest fill in after.
    mapDataCache = {};
    const cur = await m.loadRegion(G.region);
    mapDataCache[cur.id] = cur;
    if (!$('mapPanel').classList.contains('hidden')) renderMap();
    const rest = await Promise.all(m.REGION_ORDER
      .filter(id => id !== G.region).map(id => m.loadRegion(id)));
    for (const r of rest) mapDataCache[r.id] = r;
  } catch (e) { mapDataCache = mapDataCache || {}; }
  return mapDataCache;
}
function renderMap() {
  ensureTabs('mapPanel', 'map');
  const pr = G.progress;
  const order = ['frostfall', 'cathedral', 'crimson', 'ashen', 'abyss'];
  if (!mapSel) mapSel = G.region;
  const draw = data => {
    const reveal = factionEffects(pr).mapReveal;
    const disc = reveal ? order : (pr?.discovered || ['frostfall']);
    const comp = completionBreakdown(pr, extras());
    const roomsTotal = order.reduce((n, id) =>
      n + (data[id]?.rooms?.length || 4), 0);
    const roomsSeen = (pr.roomsVisited || []).length;
    const relicsHave = pr.relicsOwned.length;
    const relicsTotal = Object.keys(RELICS).length;
    const bossOf = { frostfall: 'frost-guardian', cathedral: 'hollow-bishop',
      crimson: 'crimson-witch', ashen: 'ashen-warden', abyss: 'abyss-sovereign' };
    const curRooms = data[G.region]?.rooms || [];
    const curCands = curRooms.filter(r => P.x >= r.x0 && P.x < r.x1 &&
      P.y + 42 >= (r.y0 ?? -80) && P.y + 42 < (r.y1 ?? 480));
    const curRoom = curCands.sort((a, b) =>
      ((a.y1 ?? 480) - (a.y0 ?? -80)) - ((b.y1 ?? 480) - (b.y0 ?? -80)))[0];
    let playerMark = '';
    const roomsHtml = order.map(id => {
      const known = disc.includes(id);
      const region = data[id];
      const rooms = region?.rooms?.length ? mapRooms(pr, region)
        : [0, 1, 2, 3].map(i => ({ id: 'r' + i, kind: 'start',
            x0: i * 1200, x1: (i + 1) * 1200, geometry: [], icons: [],
            links: [], rect: { nx: i / 4, ny: 0.3, nw: 0.25, nh: 0.4 } }));
      const [ax, ay] = MAP_ANCHOR[id] || [0, 40];
      if (!known) return `<button type="button" data-mapregion="${id}"
        class="wd-room undisc" style="left:${ax}%;top:${ay + 6}%;width:${MAP_BOX[0]}%;height:${MAP_BOX[1] - 12}%"
        aria-label="?"><span style="font-family:var(--serif);font-size:26px;color:#6a5a44">?</span></button>`;
      const links = known ? rooms.flatMap(room => (room.links || []).map(l =>
        `<line x1="${ax + l.from[0] * MAP_BOX[0]}" y1="${ay + l.from[1] * MAP_BOX[1]}" x2="${ax + l.at[0] * MAP_BOX[0]}" y2="${ay + l.at[1] * MAP_BOX[1]}" stroke="#c8a86a" stroke-width="0.35" stroke-dasharray="1.2 0.9" opacity="0.55"/>`)).join('') : '';
      const cells = rooms.map(room => {
        const [x, y, w, h] = mapRoomPos(id, room);
        const visited = (pr.roomsVisited || []).includes(`${id}:${room.id}`);
        const cur = id === G.region && curRoom && room.id === curRoom.id;
        if (cur) playerMark = `<div class="wd-playerMark" style="left:${x + w / 2}%;top:${y}%"></div>`;
        // audit7: NO truncation — every geometry segment and icon the
        // room really has is drawn (slice(0,48)/slice(0,4) silently
        // dropped platforms/shrines in dense rooms).
        const segs = known && visited ? (room.geometry || []).map(g => {
          const r = room.rect;
          const lx = (g.at[0] - r.nx) / r.nw * 100, ly = (g.at[1] - r.ny) / r.nh * 100;
          const sw = Math.max(2, g.size[0] / r.nw * 100), sh = Math.max(3, g.size[1] / r.nh * 100);
          return `<span style="position:absolute;left:${lx}%;top:${ly}%;width:${sw}%;height:${sh}%;background:${g.solid ? '#d8c9a0' : '#8fa8c8'};opacity:.75;border-radius:1px"></span>`;
        }).join('') : '';
        const roomIcons = !known ? [] : (room.icons || [])
          .filter(i2 => i2.kind !== 'secret' || !i2.found);
        const icoSize = roomIcons.length > 6 ? 9 : roomIcons.length > 4 ? 11 : 13;
        const ico = roomIcons.map(i2 => {
            const [sym, col] = MAP_ICO[i2.kind] || MAP_ICO.secret;
            const dim = (i2.kind === 'shrine' && !i2.lit) || i2.dead;
            const r = room.rect;
            const ix = Math.min(88, Math.max(8, (i2.at[0] - r.nx) / r.nw * 100));
            const iy = Math.min(88, Math.max(10, (i2.at[1] - r.ny) / r.nh * 100));
            return `<svg class="wd-roomIco" style="color:${col};opacity:${dim ? .45 : 1};left:${ix}%;top:${iy}%;width:${icoSize}px;height:${icoSize}px"><use href="#${sym}"/></svg>`;
          }).join('');
        return `<button type="button" data-mapregion="${id}"
          class="wd-room ${known ? '' : 'undisc'} ${known && !visited ? 'unvisited' : ''} ${cur ? 'cur' : ''}"
          style="left:${x}%;top:${y}%;width:${w}%;height:${h}%;background:${known && visited ? MAP_TINT[id] : ''}"
          aria-label="${known ? esc(REGION_TUPLE[id][fa() ? 0 : 1]) : '?'}">${segs}${ico}</button>`;
      }).join('');
      return `<svg style="position:absolute;inset:0;width:100%;height:100%;pointer-events:none" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">${links}</svg>${cells}`;
    }).join('');
    const sel = mapSel, selKnown = disc.includes(sel);
    const selRooms = data[sel]?.rooms || [];
    const selSeen = selRooms.filter(r =>
      (pr.roomsVisited || []).includes(`${sel}:${r.id}`)).length;
    const selLit = pr.shrinesLit.filter(x => x.startsWith(sel)).length;
    const selBossDead = pr.bossesDead.includes(bossOf[sel]);
    const travel = fastTravelTarget(pr, sel);
    const legend = [
      ['i-flame', '#ffe9a8', 'Shrine', 'زیارتگاه'],
      ['i-skull', '#ff8a7a', 'Guardian', 'نگهبان'],
      ['i-bag', '#e8c9a0', 'Merchant', 'سوداگر'],
      ['i-map', '#c9a0ff', 'Secret ?', 'راز ؟'],
      ['i-halo', '#7fe8f0', 'You', 'تو'],
      ['i-key', '#ffe9a8', 'Ability gate', 'دروازهٔ توانایی'],
      ['i-dash', '#c4a6ff', 'Dash rift', 'شکاف گام سایه']]
      .map(([ico, col, en, faName]) =>
      `<span><svg style="color:${col}"><use href="#${ico}"/></svg>${fa() ? faName : en}</span>`).join('');
    $('mapBody').innerHTML = `
    <div class="wd-mapWrap">
      <div class="wd-mapTop">
        <span class="wd-pct"><svg><use href="#i-map"/></svg>${Math.round(comp.pct)}%</span>
        <span class="wd-pct"><svg><use href="#i-rosary"/></svg>${relicsHave}/${relicsTotal}</span>
        <span class="wd-pct" style="font-size:16px;color:#c8b490">${roomsSeen}/${roomsTotal} ${fa() ? 'اتاق' : 'rooms'}</span>
      </div>
      <div class="wd-mapStage">${MAP_PAINT}
        <div class="wd-mapWorld" id="wdMapWorld"
          style="transform:translate(${mapPan.x}px,${mapPan.y}px) scale(${mapZoom});transform-origin:50% 50%">
          ${roomsHtml}${playerMark}
        </div>
        ${mapZoom > 1 ? `<div class="wd-mapPanHint">${fa() ? 'بکش تا جابه‌جا شود' : 'Drag to pan'}</div>` : ''}
        <div class="wd-mapCtl">
          <button type="button" data-zoom="in" aria-label="Zoom in">+</button>
          <button type="button" data-zoom="out" aria-label="Zoom out">−</button>
          <button type="button" data-zoom="center" aria-label="Recenter">✳</button>
        </div>
      </div>
      <div class="wd-mapLegend">${legend}</div>
    </div>
    <div class="wd-lore wd-mapDetail">
      <h4>${selKnown ? esc(REGION_TUPLE[sel][fa() ? 0 : 1]) : '؟؟؟'}
        ${sel === G.region ? chip(fa() ? 'اینجایی' : 'You are here', 'good') : ''}
        ${selBossDead ? chip('♛ ' + (fa() ? 'نگهبان شکست خورده' : 'Guardian defeated'), 'good') : ''}</h4>
      <p>${selKnown
        ? (fa() ? `اتاق‌های دیده‌شده ${selSeen}/${selRooms.length || 4} · زیارتگاه روشن ${selLit}`
                : `Rooms explored ${selSeen}/${selRooms.length || 4} · lit shrines ${selLit}`)
        : (fa() ? 'این سرزمین هنوز کشف نشده است.' : 'This land is still undiscovered.')}
      </p>
      ${(() => { const g = data[sel]?.gate;
          const need = g?.kind === 'seal'
            ? T('مهر مقدس', 'Holy Seal')
            : g?.kind === 'dash' ? T('گام سایه', 'Shadow Dash') : null;
          const have = g?.kind === 'seal'
            ? pr.abilities?.includes('holy-seal')
            : pr.abilities?.includes('shadow-dash');
          return need && selKnown
            ? `<p>${have ? '✓' : '🔒'} ${T('دروازهٔ توانایی', 'Ability gate')}: ${esc(need)}${have ? '' : ' — ' + T('هنوز نداری', 'not yet yours')}</p>`
            : ''; })()}
      <div class="wd-actions">
        ${sel !== G.region && travel
          ? `<button type="button" class="wd-act gold" data-travel="${sel}">${fa() ? 'سفر سریع' : 'Fast travel'}</button>`
          : sel !== G.region && selKnown
            ? `<span style="color:#a99c7d;font-family:var(--fa)">${fa() ? 'برای سفر سریع زیارتگاه روشن لازم است' : 'Fast travel needs a lit shrine'}</span>` : ''}
      </div>
    </div>
    <p class="panelHint">${fa()
      ? 'دروازه هر منطقه با شکست نگهبانش باز می‌شود و با نور طلایی می‌درخشد. نزدیکش E بزن.'
      : 'Each gate opens when its guardian falls and glows gold. Press E beside it.'}</p>`;
    $('mapBody').querySelectorAll('[data-mapregion]').forEach(b =>
      b.onclick = () => { mapSel = b.dataset.mapregion; renderMap(); });
    $('mapBody').querySelectorAll('[data-zoom]').forEach(b =>
      b.onclick = () => {
        if (b.dataset.zoom === 'in') mapZoom = Math.min(2.6, mapZoom + 0.45);
        else if (b.dataset.zoom === 'out') mapZoom = Math.max(1, mapZoom - 0.45);
        else { mapZoom = 1; mapPan = { x: 0, y: 0 }; mapSel = G.region; }
        clampMapPan($('mapBody').querySelector('.wd-mapStage'));
        renderMap();
      });
    // audit7 map pan: pointer-drag on the stage moves the zoomed world
    // (transform only, no re-render per move); a real drag suppresses
    // the region-button click it ends on. Wheel zooms around centre.
    { const stage = $('mapBody').querySelector('.wd-mapStage');
      const world = $('wdMapWorld');
      if (stage && world) {
        let drag = null, dragged = false;
        stage.addEventListener('pointerdown', e => {
          if (e.target.closest('[data-zoom]')) return;
          drag = { x: e.clientX, y: e.clientY,
            px: mapPan.x, py: mapPan.y }; dragged = false;
        });
        stage.addEventListener('pointermove', e => {
          if (!drag || mapZoom <= 1) return;
          const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
          if (!dragged && Math.hypot(dx, dy) < 6) return;
          dragged = true;
          world.style.transition = 'none'; // pan follows the finger 1:1
          mapPan.x = drag.px + dx; mapPan.y = drag.py + dy;
          clampMapPan(stage);
          world.style.transform =
            `translate(${mapPan.x}px,${mapPan.y}px) scale(${mapZoom})`;
        });
        const endDrag = () => { drag = null; };
        stage.addEventListener('pointerup', endDrag);
        stage.addEventListener('pointercancel', endDrag);
        stage.addEventListener('click', e => {
          if (dragged) { e.preventDefault(); e.stopPropagation();
            dragged = false; }
        }, true);
        stage.addEventListener('wheel', e => {
          e.preventDefault();
          mapZoom = clamp(mapZoom + (e.deltaY < 0 ? 0.3 : -0.3), 1, 2.6);
          clampMapPan(stage); renderMap();
        }, { passive: false });
      } }
    $('mapBody').querySelectorAll('[data-travel]').forEach(b =>
      b.onclick = async () => { const t = fastTravelTarget(G.progress, b.dataset.travel);
        if (!t) { toast(fa() ? 'زیارتگاه روشنی آنجا نیست' : 'No lit shrine there'); return; }
        G.state = 'play'; showLoading(t.region, 40);
        await loadRegion(t.region, t.x); show(null); saveProgress(); });
  };
  draw(mapDataCache || {});
  if (!mapDataCache) loadMapData().then(data => {
    if (!$('mapPanel').classList.contains('hidden')) draw(data);
  });
}
let bagSel = { weapon: null, relic: null, item: null };
let bagView = 'relics';
// v8.1 inventory sort/filter (audit6), remembered per tab for the session.
const bagTools = { relics: { sort: 'owned', filter: 'all' },
  items: { sort: 'name', filter: 'all' },
  weapons: { sort: 'owned', filter: 'all' } };
const RARITY_RANK = { common: 0, uncommon: 1, rare: 2, epic: 3, legendary: 4 };
const rarityName = r => ({ common: T('معمولی', 'Common'),
  uncommon: T('نامعمول', 'Uncommon'), rare: T('کمیاب', 'Rare'),
  epic: T('حماسی', 'Epic'), legendary: T('افسانه‌ای', 'Legendary') }[r] || r);
const relicFx = r => formatEffects({ [r.effect.key]: r.effect.value }, L()).join('، ');

// v8.1 bag toolbar + compare blocks (audit6 UI 91-102).
function bagToolbarHtml() {
  if (bagView === 'sets') return '';
  const tool = bagTools[bagView];
  const sortOpts = {
    relics: [['owned', T('داشته‌ها اول', 'Owned first')],
      ['name', T('نام', 'Name')], ['rarity', T('کمیابی', 'Rarity')],
      ['cost', T('هزینه اسلات', 'Slot cost')]],
    items: [['name', T('نام', 'Name')], ['count', T('تعداد', 'Count')],
      ['value', T('ارزش روح', 'Soul value')], ['rarity', T('کمیابی', 'Rarity')]],
    weapons: [['owned', T('داشته‌ها اول', 'Owned first')],
      ['name', T('نام', 'Name')], ['damage', T('آسیب کمبو', 'Combo damage')]],
  }[bagView];
  const filterOpts = bagView === 'items'
    ? [['all', T('همه', 'All')], ['consumable', T('مصرفی', 'Consumable')],
       ['key', T('کلید', 'Key')], ['material', T('ماده', 'Material')],
       ['bossSoul', T('روح باس', 'Boss soul')]]
    : [['all', T('همه', 'All')], ['owned', T('دارم', 'Owned')],
       ['missing', T('ندارم', 'Not owned')]];
  const opts = (list, cur) => list.map(([v, label]) =>
    `<option value="${v}" ${v === cur ? 'selected' : ''}>${label}</option>`).join('');
  return `<div class="wd-bagTools">
    <label>${T('مرتب‌سازی', 'Sort')}
      <select data-bagtool="sort" aria-label="${T('مرتب‌سازی', 'Sort')}">${opts(sortOpts, tool.sort)}</select></label>
    <label>${T('نمایش', 'Show')}
      <select data-bagtool="filter" aria-label="${T('نمایش', 'Show')}">${opts(filterOpts, tool.filter)}</select></label>
  </div>`;
}
function cmpRow(label, mine, theirs, suffix = '', invert = false) {
  const d = Math.round((mine - theirs) * 10) / 10;
  const good = invert ? d < 0 : d > 0, bad = invert ? d > 0 : d < 0;
  const cls = good ? 'up' : bad ? 'down' : 'same';
  const arrow = d > 0 ? '▲' : d < 0 ? '▼' : '=';
  return `<div class="wd-cmpRow"><span>${label}</span>
    <span>${mine}${suffix} <span class="${cls}">${arrow}${d ? ' ' + Math.abs(d) : ''}</span></span></div>`;
}
// audit7: compare numbers are the REAL derived stats — same inputs as
// player.js stats() (attrs/relics/skills/morality + this weapon's own
// upgrade level, infusion, sockets, mastery, stance, set effects via
// computeStats), not the raw base combo table. Parameterised so the
// candidate weapon/relic set can be priced without equipping it.
function statsFor(pr, weaponId, relics = pr.relics) {
  const attrs = { vit: 10 + (pr.attrs?.vit || 0),
    end: 10 + (pr.attrs?.end || 0), str: 10 + (pr.attrs?.str || 0),
    dex: 10 + (pr.attrs?.dex || 0),
    fai: 10 + (pr.attrs?.fai ?? pr.attrs?.arc ?? 0),
    aby: 10 + (pr.attrs?.aby || 0) };
  const ws = weaponStateOf(pr, weaponId);
  const ex = pr.extras || {};
  const base = { flaskCount: 3 + (pr.flaskUpgrades || 0),
    relicSlots: 4 + (pr.relicSlotBonus || 0) +
      ((pr.ngPlus || 0) >= 1 ? 1 : 0) };
  return computeStats(base, weaponId, relics || [], pr.skills || [],
    attrs, P.mor, { upgradeLevel: ws.level, infusion: ws.infusion,
      effectMaps: [socketEffects(ex.sockets || {}, weaponId),
        setEffects(relics || []),
        masteryEffects(weaponId,
          masteryLevel(ex.mastery?.[weaponId] || 0)),
        stanceEffects(ex.stance || 'balanced', P.mor)] });
}
const atkTotal = a => a.damage + (a.elementalDamage || 0);
function weaponCompareHtml(pr, wSel) {
  const eq = WEAPONS[pr.weapon];
  const mine = statsFor(pr, wSel.id);
  const combo = mine.attacks.combo.reduce((t, c) => t + atkTotal(c), 0);
  const phys = mine.attacks.combo.reduce((t, c) => t + c.damage, 0);
  const elem = combo - phys;
  const wState = weaponStateOf(pr, wSel.id);
  const head = `<h5>${T('آسیب واقعی', 'Real damage')} · +${wState.level}` +
    (wState.infusion
      ? ' · ' + esc(INFUSIONS[wState.infusion].name[L()]) : '') +
    ` · ${T('مقیاس', 'Scaling')} ×${mine.attackPower.toFixed(2)}</h5>
    <div class="wd-cmpRow"><span>${T('کمبو (فیزیکی+عنصری)', 'Combo (phys+elem)')}</span>
      <span>${combo} <span class="same">(${phys}${elem ? '+' + elem : ''})</span></span></div>
    <div class="wd-cmpRow"><span>${T('ضربه سنگین', 'Heavy hit')}</span>
      <span>${atkTotal(mine.attacks.heavy)}</span></div>`;
  if (!eq || eq.id === wSel.id)
    return `<div class="wd-compare">${head}</div>`;
  const theirs = statsFor(pr, eq.id);
  const tCombo = theirs.attacks.combo.reduce((t, c) => t + atkTotal(c), 0);
  const rng = w => Math.max(...w.combo.map(c => c.range));
  const stam = st => st.attacks.combo.reduce((t, c) => t + c.stamina, 0);
  return `<div class="wd-compare">${head}
    <h5>${T('مقایسه با', 'Compared with')} ${esc(eq.name[L()])} ◆</h5>
    ${cmpRow(T('آسیب کمبو', 'Combo damage'), combo, tCombo)}
    ${cmpRow(T('ضربه سنگین', 'Heavy hit'),
      atkTotal(mine.attacks.heavy), atkTotal(theirs.attacks.heavy))}
    ${cmpRow(T('برد', 'Range'), rng(wSel), rng(eq))}
    ${cmpRow(T('استقامت کمبو', 'Combo stamina'), stam(mine), stam(theirs), '', true)}
  </div>`;
}
function relicCompareHtml(pr, rSel, cap, used) {
  const worn = pr.relics.map(id => RELICS[id]).filter(Boolean);
  const eq = pr.relics.includes(rSel.id);
  const free = cap - used;
  const fits = eq || rSel.slotCost <= free;
  const head = `<h5>${T('مقایسه با پوشیده‌ها', 'Compared with worn relics')}</h5>
    <div class="wd-cmpRow"><span>${T('اثر این یادگار', 'This relic')}</span>
      <span>${esc(relicFx(rSel))} · ◆${rSel.slotCost} · ${rarityName(rSel.rarity)}</span></div>
    <div class="wd-cmpRow"><span>${T('اسلات آزاد', 'Free slots')}</span>
      <span class="${fits ? 'up' : 'down'}">${free}/${cap} — ${eq
        ? T('پوشیده شده', 'already worn')
        : fits ? T('جا می‌شود', 'fits')
        : T(`کم است؛ ${rSel.slotCost - free} اسلات دیگر لازم است`,
            `short by ${rSel.slotCost - free}`)}</span></div>`;
  const rows = worn.filter(r => r.id !== rSel.id).map(r =>
    `<div class="wd-cmpRow"><span>◆ ${esc(r.name[L()])}</span>
      <span>${esc(relicFx(r))} · ◆${r.slotCost}</span></div>`).join('');
  // audit7 relic delta: real derived-stat change of wearing (or
  // removing) this relic, priced through computeStats incl. set
  // bonuses — not just the effect text. Shown even when it does not
  // fit, labelled as the would-be change.
  const before = statsFor(pr, pr.weapon, pr.relics);
  const after = statsFor(pr, pr.weapon, eq
    ? pr.relics.filter(id => id !== rSel.id)
    : [...pr.relics, rSel.id]);
  const deltaDefs = [
    ['maxHp', T('جان', 'HP'), 0], ['maxStamina', T('استقامت', 'Stamina'), 0],
    ['damageMul', T('ضریب آسیب', 'Damage ×'), 2],
    ['defense', T('دفاع', 'Defense'), 2],
    ['flaskHeal', T('درمان فلاسک', 'Flask heal'), 0],
    ['moveSpeed', T('سرعت', 'Speed'), 0],
    ['critChance', T('شانس ضربه بحرانی', 'Crit chance'), 2],
    ['soulsGainMul', T('ضریب روح', 'Souls ×'), 2],
    ['relicSlots', T('اسلات یادگار', 'Relic slots'), 0]];
  const deltaRows = deltaDefs
    .filter(([k]) => Math.abs(after[k] - before[k]) > 0.001)
    .map(([k, label, dec]) => {
      const d = after[k] - before[k];
      const cls = d > 0 ? 'up' : 'down';
      return `<div class="wd-cmpRow"><span>${label}</span>
        <span>${before[k].toFixed(dec)} → ${after[k].toFixed(dec)}
        <span class="${cls}">${d > 0 ? '▲' : '▼'} ${Math.abs(d).toFixed(dec)}</span></span></div>`;
    }).join('');
  const delta = `<h5>${eq ? T('با برداشتنش', 'If removed')
      : fits ? T('با پوشیدنش', 'If worn')
      : T('اگر جا می‌شد', 'If it fit')}</h5>` +
    (deltaRows || `<div class="wd-cmpRow"><span>${
      T('تغییر عددی ندارد', 'No numeric change')}</span></div>`);
  return `<div class="wd-compare">${head}${delta}${rows ||
    `<div class="wd-cmpRow"><span>${T('هیچ یادگاری پوشیده نشده', 'Nothing worn yet')}</span></div>`}</div>`;
}
function renderBag() {
  ensureTabs('bagPanel', 'bag');
  const pr = G.progress; if (!pr) return;
  const body = $('bagBody'), keepTop = body ? body.scrollTop : 0;
  const st = stats();
  if (!bagSel.weapon || !WEAPONS[bagSel.weapon]) bagSel.weapon = pr.weapon;
  const relicList = Object.values(RELICS).sort((a, b) =>
    (pr.relicsOwned.includes(b.id) ? 1 : 0) - (pr.relicsOwned.includes(a.id) ? 1 : 0));
  if (!bagSel.relic || !RELICS[bagSel.relic])
    bagSel.relic = (relicList.find(r => pr.relicsOwned.includes(r.id)) || relicList[0]).id;
  const itemEntries = Object.entries(pr.items).filter(([, n]) => n > 0);
  if (!bagSel.item || !pr.items[bagSel.item])
    bagSel.item = itemEntries[0]?.[0] || null;
  // ---- weapons: icon slots + detail
  const wTool = bagTools.weapons;
  const realCombo = id => statsFor(pr, id).attacks.combo
    .reduce((t, c) => t + atkTotal(c), 0);
  const weaponList = Object.values(WEAPONS)
    .filter(w => wTool.filter === 'all' ||
      (wTool.filter === 'owned') === (w.id === 'none' || pr.weaponsOwned.includes(w.id)))
    .sort((a, b) => wTool.sort === 'name'
      ? a.name[L()].localeCompare(b.name[L()])
      : wTool.sort === 'damage' ? realCombo(b.id) - realCombo(a.id)
        : (pr.weaponsOwned.includes(b.id) ? 1 : 0) -
          (pr.weaponsOwned.includes(a.id) ? 1 : 0));
  // audit7 filter/selection sync: if the filter hides the selected
  // entry, selection moves to the first visible one — the detail pane
  // must never describe an item the grid is not showing.
  if (weaponList.length &&
      !weaponList.some(w => w.id === bagSel.weapon))
    bagSel.weapon = weaponList[0].id;
  const wSel = WEAPONS[bagSel.weapon];
  const wOwned = wSel.id === 'none' || pr.weaponsOwned.includes(wSel.id);
  const wState = weaponStateOf(pr, wSel.id);
  const { socks, sum: sockSum } = socketRowHtml(pr, wSel.id);
  const weaponSlots = weaponList.map(w => {
    const owned = w.id === 'none' || pr.weaponsOwned.includes(w.id);
    return `<button type="button" data-selweapon="${w.id}"
      class="wd-slot ${bagSel.weapon === w.id ? 'sel' : ''} ${owned ? '' : 'dim'}"
      aria-label="${esc(w.name[L()])}">${iconForWeapon(w.id)}
      ${pr.weapon === w.id ? '<span class="wd-eq">◆</span>' : ''}
      ${!owned ? '<span class="wd-cost">✦ 900</span>' : ''}</button>`;
  }).join('');
  const weaponDetail = `<div class="wd-lore"><h4>${esc(wSel.name[L()])}
      ${wState.level ? tierBadge(wState.level) : ''}
      ${wState.infusion ? chip(INFUSIONS[wState.infusion].name[L()]) : ''}
      ${pr.weapon === wSel.id ? chip(fa() ? 'تجهیز شده' : 'Equipped', 'good') : ''}</h4>
    <p>${esc(wSel.desc[L()])}</p>
    <div style="margin-top:6px">${socks}${
      sockSum.filled.length ? ' ' + fxChips(sockSum.effects) : ''}</div>
    ${weaponCompareHtml(pr, wSel)}
    <div class="wd-actions">${wOwned
      ? `<button type="button" class="wd-act gold" data-weapon="${wSel.id}" ${pr.weapon === wSel.id ? 'disabled' : ''}>${fa() ? 'تجهیز' : 'Equip'}</button>`
      : `<button type="button" class="wd-act gold" data-buyweapon="${wSel.id}">${fa() ? 'خرید' : 'Buy'} · ✦ 900</button>`}
    </div></div>`;
  // ---- relics (rosary): equip column + grid + lore
  const cap = st.relicSlots, used = st.relicSlotsUsed;
  const equipSlots = [];
  for (let i = 0; i < Math.max(cap, 2); i++) {
    const rid = pr.relics[i];
    equipSlots.push(rid
      ? `<button type="button" data-selrelic="${rid}" class="wd-slot ${bagSel.relic === rid ? 'sel' : ''}" aria-label="${esc(RELICS[rid].name[L()])}">${iconForRelic(rid)}<span class="wd-eq">◆</span></button>`
      : `<div class="wd-slot empty" aria-hidden="true"></div>`);
  }
  const rTool = bagTools.relics;
  const displayRelics = [...relicList]
    .filter(r => rTool.filter === 'all' ||
      (rTool.filter === 'owned') === pr.relicsOwned.includes(r.id))
    .sort((a, b) => rTool.sort === 'name'
      ? a.name[L()].localeCompare(b.name[L()])
      : rTool.sort === 'rarity'
        ? (RARITY_RANK[b.rarity] || 0) - (RARITY_RANK[a.rarity] || 0)
        : rTool.sort === 'cost' ? a.slotCost - b.slotCost
        : (pr.relicsOwned.includes(b.id) ? 1 : 0) -
          (pr.relicsOwned.includes(a.id) ? 1 : 0));
  if (displayRelics.length &&
      !displayRelics.some(r => r.id === bagSel.relic))
    bagSel.relic = displayRelics[0].id; // filter/selection sync (audit7)
  const relicGrid = (displayRelics.length ? displayRelics : []).map(r => {
    const owned = pr.relicsOwned.includes(r.id), eq = pr.relics.includes(r.id);
    return `<button type="button" data-selrelic="${r.id}"
      class="wd-slot ${bagSel.relic === r.id ? 'sel' : ''} ${owned ? '' : 'dim'}"
      aria-label="${esc(r.name[L()])}">${iconForRelic(r.id)}
      ${eq ? '<span class="wd-eq">◆</span>' : ''}
      <span class="wd-cost">${'◆'.repeat(r.slotCost)}</span></button>`;
  }).join('');
  const rSel = RELICS[bagSel.relic];
  const rOwned = pr.relicsOwned.includes(rSel.id), rEq = pr.relics.includes(rSel.id);
  const relicDetail = `<div class="wd-lore"><h4>${esc(rSel.name[L()])}
      ${chip((fa() ? 'هزینه اسلات ' : 'Slot cost ') + rSel.slotCost)}
      ${rEq ? chip(fa() ? 'پوشیده شده' : 'Worn', 'good') : ''}
      ${!rOwned ? chip(fa() ? 'پیدا نشده' : 'Not found yet', 'dim') : ''}</h4>
    <p>${esc(rSel.desc[L()])}</p>
    ${relicCompareHtml(pr, rSel, cap, used)}
    <div class="wd-actions">${rOwned
      ? `<button type="button" class="wd-act gold" data-relic="${rSel.id}">${rEq ? (fa() ? 'بردار' : 'Unequip') : (fa() ? 'تجهیز' : 'Equip')}</button>` : ''}
    </div></div>`;
  // ---- items (quest items): icon grid + lore
  const sellMul = factionEffects(pr).sellPriceMul;
  const iTool = bagTools.items;
  const displayItems = itemEntries
    .filter(([id]) => iTool.filter === 'all' || ITEMS[id]?.kind === iTool.filter)
    .sort((a, b) => iTool.sort === 'count' ? b[1] - a[1]
      : iTool.sort === 'value'
        ? (ITEMS[b[0]]?.soulValue || 0) - (ITEMS[a[0]]?.soulValue || 0)
        : iTool.sort === 'rarity'
          ? (RARITY_RANK[ITEMS[b[0]]?.rarity] || 0) -
            (RARITY_RANK[ITEMS[a[0]]?.rarity] || 0)
          : (ITEMS[a[0]]?.name[L()] || a[0])
              .localeCompare(ITEMS[b[0]]?.name[L()] || b[0]));
  // filter/selection sync (audit7): hidden selection -> first visible;
  // empty filter -> no selection, detail says so instead of lying.
  if (displayItems.length &&
      !displayItems.some(([id]) => id === bagSel.item))
    bagSel.item = displayItems[0][0];
  if (!displayItems.length && iTool.filter !== 'all') bagSel.item = null;
  const padCount = Math.max(16, Math.ceil(displayItems.length / 8) * 8);
  const itemGrid = displayItems.map(([id, n]) =>
    `<button type="button" data-selitem="${id}"
      class="wd-slot ${bagSel.item === id ? 'sel' : ''}"
      aria-label="${esc(ITEMS[id]?.name[L()] || id)}">${iconForItem(id)}
      <span class="wd-count">×${n}</span></button>`).join('') +
    '<div class="wd-slot empty" aria-hidden="true"></div>'
      .repeat(Math.max(0, padCount - displayItems.length));
  let itemDetail = '';
  if (bagSel.item && ITEMS[bagSel.item]) {
    const id = bagSel.item, it = ITEMS[id], n = pr.items[id];
    const sp = sellPrice(id, { priceMul: sellMul });
    const soulChoices = BOSS_SOUL_CHOICES[id] && !extras().bossSoulChoices[id]
      ? BOSS_SOUL_CHOICES[id].map(c =>
        `<button type="button" class="wd-act" data-soulchoice="${id}:${c.id}">${esc(c.name[L()])}</button>`).join('')
      : '';
    itemDetail = `<div class="wd-lore"><h4>${esc(it.name[L()])}
        ${chip('×' + n)}${chip(rarityName(it.rarity))}
        ${chip({ consumable: T('مصرفی', 'Consumable'), key: T('کلید', 'Key'),
          material: T('ماده', 'Material'), bossSoul: '♛ ' + T('روح باس', 'Boss soul') }[it.kind] || it.kind)}
        ${it.soulValue ? chip('✦ ' + it.soulValue) : ''}</h4>
      <p>${esc(it.desc[L()])}</p>
      <div class="wd-actions">
        ${it.effect ? `<button type="button" class="wd-act gold" data-use="${id}">${fa() ? 'مصرف' : 'Use'}</button>` : ''}
        ${sp ? `<button type="button" class="wd-act" data-sell="${id}">${fa() ? 'فروش' : 'Sell'} · ✦ ${sp}</button>` : ''}
        ${soulChoices}</div></div>`;
  } else if (!displayItems.length && itemEntries.length) {
    itemDetail = `<div class="wd-lore"><h4>${fa() ? 'چیزی با این فیلتر نیست' : 'Nothing matches this filter'}</h4>
      <p>${fa() ? 'فیلتر نمایش را عوض کن تا بقیهٔ کیف دیده شود.' : 'Change the Show filter to see the rest of the bag.'}</p></div>`;
  } else {
    itemDetail = `<div class="wd-lore"><h4>${fa() ? 'کیف خالی است' : 'The bag is empty'}</h4>
      <p>${fa() ? 'در راه، چیزهایی برای برداشتن پیدا می‌کنی.' : 'The road will provide things worth carrying.'}</p></div>`;
  }
  const subTabs = [['relics', 'i-rosary', 'Rosary', 'تسبیح'],
    ['items', 'i-key', 'Quest Items', 'آیتم‌ها'],
    ['weapons', 'i-sword', 'Weapons', 'سلاح‌ها'],
    ['sets', 'i-skill', 'Sets & Craft', 'مجموعه و ساخت']]
    .map(([v, ico, en, faName]) =>
      `<button type="button" data-bagview="${v}"
        class="wd-subtab ${bagView === v ? 'on' : ''}">
        <svg aria-hidden="true"><use href="#${ico}"/></svg>
        <span>${fa() ? faName : en}</span></button>`).join('');
  const section = bagView === 'weapons'
    ? `<div class="wd-slotgrid" style="grid-template-columns:repeat(4,minmax(64px,96px))">${weaponSlots}</div>${weaponDetail}`
    : bagView === 'items'
    ? `<div class="wd-slotgrid" style="grid-template-columns:repeat(auto-fill,minmax(72px,1fr))">${itemGrid}</div>${itemDetail}`
    : bagView === 'sets' ? '<div id="bagSets"></div>'
    : `<div class="wd-rosary">
       <div class="wd-equipcol"><h5>${fa() ? 'پوشیده' : 'Worn'} ${used}/${cap}</h5>
         <div class="wd-slotgrid">${equipSlots.join('')}</div>
         <div class="wd-slotpips">${Array.from({ length: cap }, (_, i) =>
           `<i class="${i < used ? 'on' : ''}"></i>`).join('')}</div></div>
       <div class="wd-slotgrid" style="grid-template-columns:repeat(auto-fill,minmax(72px,1fr))">${relicGrid}</div>
     </div>${relicDetail}`;
  body.innerHTML =
    `<div class="statBar"><span>✦ ${P.souls}</span>
     <span>${fa() ? 'جان' : 'HP'} ${P.maxhp}</span>
     <span>${fa() ? 'استقامت' : 'ST'} ${P.maxSt}</span>
     <span>${fa() ? 'اسلات یادگار' : 'Relic slots'} ${used}/${cap}</span></div>
     <nav class="wd-subtabs">${subTabs}</nav>${bagToolbarHtml()}${section}`;
  body.querySelectorAll('[data-bagtool]').forEach(sel =>
    sel.onchange = () => {
      bagTools[bagView][sel.dataset.bagtool] = sel.value; renderBag(); });
  body.querySelectorAll('[data-bagview]').forEach(b => b.onclick = () => {
    bagView = b.dataset.bagview; renderBag();
    const bb = $('bagBody'); if (bb) bb.scrollTop = 0; });
  body.querySelectorAll('[data-selweapon]').forEach(b => b.onclick = () => {
    bagSel.weapon = b.dataset.selweapon; renderBag(); });
  body.querySelectorAll('[data-selrelic]').forEach(b => b.onclick = () => {
    bagSel.relic = b.dataset.selrelic; renderBag(); });
  body.querySelectorAll('[data-selitem]').forEach(b => b.onclick = () => {
    bagSel.item = b.dataset.selitem; renderBag(); });
  body.querySelectorAll('[data-weapon]').forEach(b => b.onclick = () => {
    pr.weapon = b.dataset.weapon; applyStats(); renderBag(); saveProgress(); });
  body.querySelectorAll('[data-buyweapon]').forEach(b => b.onclick = () => {
    if (P.souls < 900) { toast(fa() ? 'روح کافی نیست' : 'Not enough souls'); return; }
    P.souls -= 900; pr.weaponsOwned.push(b.dataset.buyweapon);
    pr.weapon = b.dataset.buyweapon; applyStats(); renderBag(); saveProgress(); });
  body.querySelectorAll('[data-relic]').forEach(b => b.onclick = () => {
    const id = b.dataset.relic;
    if (pr.relics.includes(id)) pr.relics = pr.relics.filter(r => r !== id);
    else { const r = equipRelic(pr.relics, id, stats().relicSlots);
      if (!r.ok) { toast(fa() ? 'اسلات کافی نیست' : 'Not enough slots'); return; }
      pr.relics = r.equipped; }
    applyStats(); renderBag(); saveProgress(); });
  body.querySelectorAll('[data-use]').forEach(b => b.onclick = () => {
    useItem(b.dataset.use); renderBag(); });
  body.querySelectorAll('[data-sell]').forEach(b => b.onclick = () => {
    const r = sellItem(pr, b.dataset.sell, 1,
      { souls: P.souls, priceMul: factionEffects(pr).sellPriceMul });
    if (r.ok) { P.souls += r.soulsDelta; sfx.soul();
      toast('+' + r.soulsDelta); checkAchievements(); }
    renderBag(); saveProgress(); });
  body.querySelectorAll('[data-soulchoice]').forEach(b => b.onclick = () => {
    const [soulId, choiceId] = b.dataset.soulchoice.split(':');
    const ex = extras();
    const r = bossSoulChoice(soulId, choiceId, pr.items, ex.bossSoulChoices);
    if (!r.ok) { toast(fa() ? 'ممکن نیست' : 'Not possible'); return; }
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
      toast(fa() ? 'تمرکز بیشتر شد' : 'Focus deepened'); }
    applyStats(); checkAchievements(); renderBag(); saveProgress(); });
  if (bagView === 'sets') renderBagExtras(pr);
  if (body) body.scrollTop = keepTop;
}
export function useItem(id) {
  const pr = G.progress, it = ITEMS[id];
  if (!pr || !it || !(pr.items[id] > 0)) return;
  pr.items[id]--;
  const fx = it.effect;
  if (fx?.key === 'gainSouls') P.souls += fx.value;
  else if (fx?.key === 'heal')
    // Crafted flask scales with the build's flaskHeal (audit9 #75).
    P.hp = clamp(P.hp + Math.max(fx.value,
      Math.round(stats().flaskHeal * 0.9)), 0, P.maxhp);
  else if (fx?.key === 'cleanseStatus') P.status = {};
  else if (fx?.key === 'staminaRegenBuff') P.st = P.maxSt;
  else if (fx?.key === 'throwDamage') {
    G.projectiles.push(makePlayerProjectile(id, P.x + P.dir * 20, P.y + 16,
      P.dir, { stats: stats() })); }
  toast(it.name[L()]); saveProgress();
}
export function cycleWeapon() {
  const pr = G.progress; if (!pr) return;
  if (weaponSwapLocked(P)) return; // audit9 #25: no mid-swing morph
  const owned = pr.weaponsOwned.filter(id => WEAPONS[id]);
  const i = owned.indexOf(pr.weapon);
  pr.weapon = owned[(i + 1) % owned.length];
  applyStats(); toast(WEAPONS[pr.weapon].name[L()]); saveProgress();
}
let skillSel = null;
function renderSkills() {
  ensureTabs('skillsPanel', 'skills');
  const pr = G.progress; if (!pr) return;
  const body = $('skillsBody'), keepTop = body ? body.scrollTop : 0;
  const treeNames = { holy: fa() ? 'مقدس' : 'Holy',
    abyssal: fa() ? 'مغاکی' : 'Abyssal', human: fa() ? 'انسانی' : 'Human' };
  const treeColors = { holy: '#ffe9a8', abyssal: '#c9a0ff', human: '#a8d8b8' };
  if (!skillSel || !SKILL_BY_ID[skillSel]) {
    const firstAvail = Object.values(SKILLS).flat()
      .find(n => canUnlock(n.id, pr.skills, P.souls));
    skillSel = firstAvail?.id || 'holy_radiant_edge';
  }
  const rows = Object.entries(SKILLS).map(([tree, nodes]) => {
    const ownedCount = nodes.filter(n => pr.skills.includes(n.id)).length;
    const chain = nodes.map((n, i) => {
      const owned = pr.skills.includes(n.id);
      const avail = !owned && canUnlock(n.id, pr.skills, P.souls);
      const linkLit = i > 0 && pr.skills.includes(nodes[i - 1].id);
      return `${i ? `<div class="wd-link ${linkLit ? 'lit' : ''}"></div>` : ''}
      <button type="button" data-selskill="${n.id}"
        class="wd-node ${n.tier === 4 ? 'cap' : ''} ${owned ? 'owned' : avail ? 'avail' : 'locked'} ${skillSel === n.id ? 'sel' : ''}"
        style="${owned || avail ? `border-color:${treeColors[tree]}` : ''}"
        aria-label="${esc(n.name[L()])}">
        ${owned || avail ? pxIcon(SKILL_ICON[n.id] || 'star')
          : `<span class="wd-nodeCost">${n.cost}</span>`}
        ${!owned && !avail ? '<span class="wd-lock">🔒</span>' : ''}
        ${avail ? `<span style="position:absolute;bottom:-16px;left:50%;transform:translateX(-50%) rotate(-45deg);font-family:var(--serif);font-size:11px;color:#ffe9a8;text-shadow:0 1px 3px #000;white-space:nowrap">✦${n.cost}</span>` : ''}
      </button>`;
    }).join('');
    return `<div class="wd-treeRow">
      <div class="wd-treeName" style="color:${treeColors[tree]}">
        <span class="wd-treeBadge">${ownedCount}/${nodes.length}</span>
        <b>${treeNames[tree]}</b></div>
      <div class="wd-chain">${chain}</div></div>`;
  }).join('');
  const n = SKILL_BY_ID[skillSel];
  const owned = pr.skills.includes(n.id);
  const avail = !owned && canUnlock(n.id, pr.skills, P.souls);
  const reqNames = (n.requires || []).map(id =>
    SKILL_BY_ID[id]?.name[L()] || id).join(' · ');
  // v8.1 prerequisites spelled out (audit6): each requirement with its
  // state, souls have/need/shortfall, and the whole remaining chain cost.
  const chainCost = (id, seen = new Set()) => {
    if (seen.has(id) || pr.skills.includes(id)) return 0;
    seen.add(id);
    const node = SKILL_BY_ID[id]; if (!node) return 0;
    return node.cost + (node.requires || [])
      .reduce((t, r) => t + chainCost(r, seen), 0);
  };
  const reqRows = (n.requires || []).map(id => {
    const r = SKILL_BY_ID[id], has = pr.skills.includes(id);
    return `<div class="wd-reqRow"><span>${has ? '✓' : '🔒'} ${esc(r?.name[L()] || id)}</span>
      <span class="${has ? 'ok' : 'no'}">${has
        ? T('آموخته شده', 'learned')
        : `${T('رده', 'Tier')} ${r?.tier} · ✦ ${r?.cost}`}</span></div>`;
  }).join('');
  const soulsShort = Math.max(0, n.cost - P.souls);
  const reqList = owned ? '' : `<div class="wd-reqList">
    <h5>${T('پیش‌نیازها', 'Prerequisites')}</h5>
    ${reqRows || `<div class="wd-reqRow"><span>${T('بدون پیش‌نیاز — از همین‌جا شروع می‌شود', 'None — this is where the path begins')}</span></div>`}
    <div class="wd-reqRow"><span>${T('روح تو / هزینه', 'Your souls / cost')}</span>
      <span class="${soulsShort ? 'no' : 'ok'}">✦ ${P.souls} / ${n.cost}${soulsShort
        ? ` — ${T(`${soulsShort} روح کم داری`, `${soulsShort} short`)}` : ''}</span></div>
    ${chainCost(n.id) > n.cost
      ? `<div class="wd-reqRow"><span>${T('کل مسیر تا اینجا', 'Whole path to here')}</span>
         <span>✦ ${chainCost(n.id)}</span></div>` : ''}
  </div>`;
  const detail = `<div class="wd-abilityDetail">
    <h4>${esc(n.name[L()])}</h4>
    <div style="margin-top:8px">${chip(treeNames[n.tree])}
      ${chip((fa() ? 'رده ' : 'Tier ') + n.tier)}
      ${chip(formatEffects({ [n.effect.key]: n.effect.value }, L()).join('، '))}
      ${owned ? chip('✓ ' + (fa() ? 'آموخته شده' : 'Learned'), 'good')
        : chip('✦ ' + n.cost + ' ' + (fa() ? 'روح' : 'souls'))}</div>
    <p>${esc(n.desc[L()])}</p>
    ${reqList}
    <div class="wd-inputPrompt">${owned
      ? (fa() ? 'این توان در خون توست.' : 'This power is in your blood.')
      : avail
        ? `${fa() ? 'برای آموختن بزن' : 'Press'} <span class="wd-keycap">✦</span> ${fa() ? 'و روح خرج کن' : 'to learn it'}`
        : `🔒 ${fa() ? 'اول باید بیاموزی:' : 'First learn:'} ${esc(reqNames)}`}</div>
    ${avail ? `<div class="wd-actions" style="display:flex;justify-content:center;margin-top:14px">
      <button type="button" class="wd-act gold" data-skill="${n.id}">${fa() ? 'بیاموز' : 'Unlock'} · ✦ ${n.cost}</button></div>` : ''}
    <div class="wd-altarNote">${fa()
      ? 'روح‌ها را خرج کن و قوی‌تر شو؛ زیارتگاه‌ها جانت را برمی‌گردانند.'
      : 'Spend souls to grow stronger; shrines restore you.'}</div>
  </div>`;
  body.innerHTML =
    `<div class="statBar"><span>✦ ${P.souls} ${fa() ? 'روح' : 'souls'}</span>
     <span>${fa() ? 'آموخته' : 'Learned'} ${pr.skills.length}/${Object.keys(SKILL_BY_ID).length}</span></div>
     <div class="wd-abilities"><div>${rows}</div>${detail}</div>`;
  body.querySelectorAll('[data-selskill]').forEach(b => b.onclick = () => {
    skillSel = b.dataset.selskill; renderSkills(); });
  body.querySelectorAll('[data-skill]').forEach(b => b.onclick = () => {
    const node = SKILL_BY_ID[b.dataset.skill];
    if (!canUnlock(node.id, pr.skills, P.souls)) return;
    P.souls -= node.cost; pr.skills.push(node.id); applyStats();
    toast(node.name[L()]); sfx.shrine(); renderSkills(); saveProgress(); });
  if (body) body.scrollTop = keepTop;
}
function renderJournal() {
  ensureTabs('journalPanel', 'journal');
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
    return `<div class="cell ${st.status === 'ready' ? 'sel' : ''}">${pxIcon('scroll','wd-cellIco')}<b>${q.secret ? '✦ ' : ''}${q.title?.[L()] || q.name?.[L()] || q.id}</b>
      ${q.desc?.[L()] || ''}<br>${stateTxt}
      ${st.status === 'active' && stageDef?.title ? '<br>' + stageDef.title[L()] : ''}
      ${doneOutcome ? `<br>${chip('◆ ' + doneOutcome.title[L()])}` : ''}
      ${outcomeBtns}</div>`; }).join('');
  const decisions = pr.decisions.map(d => {
    const def = DECISIONS.find(x => x.id === d.id);
    const title = def?.title[L()] ||
      (d.id.startsWith('flag:') ? T('نشانهٔ راه', 'A mark on the road') : d.id);
    const choice = def?.choices.find(c => c.id === d.choice)?.text[L()] ||
      d.choice;
    const where = d.region ? regionName(d.region) : '';
    return `<div class="cell">${pxIcon('sigil','wd-cellIco')}<b>${esc(title)}</b>${esc(choice)}${where ? ' · ' + esc(where) : ''}</div>`;
  }).join('')
    || `<div class="cell">${fa ? 'هنوز تصمیمی ثبت نشده' : 'No decisions yet'}</div>`;
  const factions = FACTIONS.map(f =>
    `<div class="cell">${pxIcon('banner','wd-cellIco')}<b>${f.name[L()]}</b>${pr.factions[f.id === 'order_of_light' ? 'light' : f.id === 'abyss_court' ? 'abyss' : 'forsaken'] ?? 0}</div>`).join('');
  const cc = codexCompletion(pr);
  const codex = visibleCodex(pr).map(c =>
    `<div class="cell ${c.discovered ? '' : 'dim'}">${pxIcon('book','wd-cellIco')}<b>${c.title?.[L()] || c.name?.[L()] || ''}</b>${c.text?.[L()] || c.desc?.[L()] || ''}</div>`).join('');
  const ach = ACHIEVEMENTS.map(a => {
    const got = ex.achievements.includes(a.id);
    return `<div class="cell ${got ? 'sel' : 'dim'}">${pxIcon(got ? 'trophy' : 'question','wd-cellIco')}<b>${got || !a.hidden ? a.name[L()] : '؟؟؟'}</b>${got || !a.hidden ? a.desc[L()] : (fa ? 'راز…' : 'Hidden…')}</div>`;
  }).join('');
  const comp = completionBreakdown(pr, ex);
  const ds = deathStatsSummary(ex.deathStats);
  const secretMissing = secretEndingCheck({ ...pr, mor: P.mor }, ex).missing.length;
  const ringC = 2 * Math.PI * 44;
  $('journalBody').innerHTML =
    `<div class="wd-ringWrap"><div class="wd-ring">
       <svg width="104" height="104" viewBox="0 0 104 104">
         <circle cx="52" cy="52" r="44" fill="none" stroke="rgba(154,98,56,.35)" stroke-width="7"/>
         <circle cx="52" cy="52" r="44" fill="none" stroke="url(#wdRingGrad)" stroke-width="7"
           stroke-linecap="round" stroke-dasharray="${ringC}"
           stroke-dashoffset="${ringC * (1 - Math.min(100, comp.pct) / 100)}"/>
         <defs><linearGradient id="wdRingGrad"><stop offset="0" stop-color="#8a6d2f"/>
         <stop offset="1" stop-color="#ffe9a8"/></linearGradient></defs></svg>
       <b>${Math.round(comp.pct)}%</b></div>
     <div class="statBar" style="margin:0"><span>${fa ? 'تکمیل بازی' : 'Completion'} ${comp.pct}%</span>
     <span>${fa ? 'مرگ‌ها' : 'Deaths'} ${ds.deaths}</span>
     <span>Codex ${cc.found}/${cc.total}</span>
     <span>${fa ? 'دستاوردها' : 'Achievements'} ${ex.achievements.length}/${ACHIEVEMENTS.length}</span></div></div>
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
        (r.relic && RELICS[r.relic] ? ' · ◆ ' + RELICS[r.relic].name[L()] : '') +
        (r.overflowSouls
          ? (fa ? ` (کیف پر — +${r.overflowSouls} روح به‌جای آیتم)`
                : ` (bag full — +${r.overflowSouls} souls instead)`)
          : ''));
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
  playDialogue(curNpc.id, 'greet');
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
  // Post-quest node (cond) replaces the start node once earned.
  const startNode = curNpc.dialogue.find(n => n.cond &&
    dialogueCondMet(n.cond, pr, P.mor))?.id || curNpc.startNode || 'start';
  if (lines.length) {
    $('npcName').textContent = curNpc.name[L()] +
      (g.returning ? ' ◆' : '');
    $('npcTxt').textContent = lines.join('\n');
    const nav = $('npcChoices'); nav.innerHTML = '';
    const b = document.createElement('button'); b.className = 'mi sel';
    b.textContent = T('ادامه ▾', 'Continue ▾');
    b.onclick = () => showNode(startNode);
    nav.appendChild(b);
    show('dialogue');
    return;
  }
  showNode(startNode);
}
function showNode(nodeId) {
  const node = curNpc.dialogue.find(n => n.id === nodeId) || curNpc.dialogue[0];
  $('npcName').textContent = curNpc.name[L()];
  $('npcTxt').textContent = node.text[L()];
  playDialogue(curNpc.id);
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
// v8.3 (audit9 #41/#42/#53): generic moral-decision dialogue. Every
// DECISIONS entry has a world point (narrative.DECISION_POINTS); the
// choice goes through applyDecisionChoice (morality + factions +
// record) and fires the quest 'choice' event quests were waiting on.
export function openDecision(point, onDone) {
  const pr = G.progress; if (!pr || !point) { onDone?.(); return; }
  const dec = DECISIONS.find(d => d.id === point.decision);
  if (!dec) { onDone?.(); return; }
  injectWd71Style();
  G.state = 'dialogue'; releaseAll();
  $('npcName').textContent = dec.title[L()];
  $('npcTxt').textContent = dec.text[L()];
  const nav = $('npcChoices'); nav.innerHTML = '';
  for (const ch of dec.choices) {
    const b = document.createElement('button'); b.className = 'mi';
    b.textContent = ch.text[L()];
    b.onclick = () => {
      const r = applyDecisionChoice(pr, dec.id, ch.id);
      if (r.ok) {
        const reward = point.rewards?.[ch.id];
        if (reward?.souls) P.souls += reward.souls;
        if (reward?.item && ITEMS[reward.item]) {
          const g = grantItem(pr, reward.item, 1,
            { overflowSouls: true });
          P.souls += g.soulsDelta;
          questEvent({ type: 'collect', item: reward.item, count: 1 });
        }
        questEvent({ type: 'choice', decision: dec.id });
        toast(ch.text[L()]);
        sfx.shrine(); checkAchievements();
      }
      G.state = 'play'; show(null); saveProgress();
      onDone?.();
    };
    nav.appendChild(b);
  }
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
      { const g = grantItem(pr, b, 1, { overflowSouls: true }); P.souls += g.soulsDelta; }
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
  ensureTabs('shopPanel', null);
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
      <div class="cell">${pxIcon('hammer','wd-cellIco')}<b>${WEAPONS[pr.weapon].name[L()]} +${ws.level}</b>
      ${cost ? `${upPrice} ${fa ? 'روح' : 'souls'} + ${ITEMS[cost.material].name[L()]} ×${cost.materialCount} (${pr.items[cost.material] || 0})`
             : (fa ? 'حداکثر سطح' : 'Max level')}
      ${cost ? `<br><button data-upgrade="1">${fa ? 'ارتقا' : 'Upgrade'}</button>` : ''}</div></div>
      <h3 class="secHead">${fa ? 'آغشته‌سازی' : 'Infusion'}</h3><div class="grid">` +
      Object.values(INFUSIONS).map(inf =>
        `<div class="cell ${ws.infusion === inf.id ? 'sel' : ''}">${pxIcon('flame','wd-cellIco')}<b>${inf.name[L()]}</b>
         ${Math.round(inf.souls * priceMul)} ${fa ? 'روح' : 'souls'} + ${ITEMS[inf.material].name[L()]} ×${inf.materialCount} (${pr.items[inf.material] || 0})
         <br><button data-infuse="${inf.id}" ${ws.infusion === inf.id ? 'disabled' : ''}>${fa ? 'آغشته کن' : 'Infuse'}</button></div>`).join('') +
      `</div><h3 class="secHead">${fa ? 'ساخت' : 'Craft'}</h3><div class="grid">` +
      Object.values(CRAFT_RECIPES).map(r =>
        `<div class="cell">${iconForItem(r.out).replace('wd-px','wd-cellIco')}<b>${ITEMS[r.out].name[L()]}</b>
         ${Object.entries(r.materials).map(([m, n]) =>
           `${ITEMS[m].name[L()]} ×${n} (${pr.items[m] || 0})`).join(' + ')}
         ${r.souls ? ' + ' + Math.round(r.souls * priceMul) + (fa ? ' روح' : ' souls') : ''}
         <br><button data-craft="${r.id}">${fa ? 'بساز' : 'Craft'}</button></div>`).join('') +
      `</div><h3 class="secHead">${fa ? 'توان‌ها' : 'Attributes'}</h3><div class="grid">` +
      [['str', 'قدرت', 'Strength'], ['vit', 'توان', 'Vitality'],
       ['end', 'استقامت', 'Endurance'], ['dex', 'چابکی', 'Dexterity'],
       ['fai', 'ایمان', 'Faith'], ['aby', 'مغاک', 'Abyss']]
        .map(([k, f, e]) => `<div class="cell">${pxIcon({str:'sword',vit:'heart',end:'wind',dex:'wind',fai:'star',aby:'star'}[k],'wd-cellIco')}<b>${fa ? f : e} +1</b>
          ${shopPrice(pr, 300)} ${fa ? 'روح' : 'souls'} (${pr.attrs[k] || 0})
          <br><button data-attr="${k}">${fa ? 'خرید' : 'Buy'}</button></div>`).join('') +
      '</div>';
  } else {
    const stock = merchantStock(G.region, pr.ngPlus, {
      morality: P.mor, factions: pr.factions,
      trust: pr.npcTrust?.merchant || 0, bossesDead: pr.bossesDead,
      questOutcomes: pr.questOutcomes || {},
      relicsOwned: pr.relicsOwned });
    const ids = fx.rareStock && !stock.some(g => g.id === 'soul_shard')
      ? [...stock, { id: 'soul_shard', price: 240 }] : stock;
    body += `<h3 class="secHead">${fa ? 'خرید' : 'Buy'}</h3><div class="grid">` +
      ids.filter(g => ITEMS[g.id] || (g.relic && RELICS[g.id])).map(g => {
        const price = shopPrice(pr, g.price);
        if (g.relic) return `<div class="cell"><b>◆ ${RELICS[g.id].name[L()]}</b>${RELICS[g.id].desc[L()]}
          <br>${chip('◆ ' + (g.tag === 'ng'
            ? T('یادگار چرخهٔ تازه+', 'NG+ relic')
            : T('یادگار چرخشی امروز', "Today's rotating relic")))}
          <br>${price} ${fa ? 'روح' : 'souls'}
          <br><button data-buyrelic="${g.id}" data-price="${price}">${fa ? 'خرید' : 'Buy'}</button></div>`;
        return `<div class="cell">${iconForItem(g.id).replace('wd-px','wd-cellIco')}<b>${ITEMS[g.id].name[L()]}</b>${ITEMS[g.id].desc[L()]}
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
      return `<div class="cell">${iconForItem(id).replace('wd-px','wd-cellIco')}<b>${ITEMS[id].name[L()]} ×${count}</b>${sp} ${fa ? 'روح' : 'souls'}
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
    if (!canGrantItem(pr, b.dataset.buy, 1).ok) {
      toast(fa ? 'کیف پر است' : 'Bag full'); return; }
    P.souls -= price;
    grantItem(pr, b.dataset.buy, 1);
    questEvent({ type: 'collect', item: b.dataset.buy, count: 1 });
    toast(fa ? 'خریده شد' : 'Purchased'); openShop(npcId); saveProgress(); });
  $('shopBody').querySelectorAll('[data-buyrelic]').forEach(b => b.onclick = () => {
    const price = +b.dataset.price;
    if (P.souls < price) { fail(); return; }
    if (pr.relicsOwned.includes(b.dataset.buyrelic)) return;
    P.souls -= price; pr.relicsOwned.push(b.dataset.buyrelic);
    toast('◆ ' + RELICS[b.dataset.buyrelic].name[L()]);
    checkAchievements(); openShop(npcId); saveProgress(); });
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
  ensureTabs('shrinePanel', null);
  const pr = G.progress; if (!pr) return;
  G.state = 'pause'; panelReturn = 'play';
  const fa = L() === 'fa';
  const dests = ['frostfall', 'cathedral', 'crimson', 'ashen', 'abyss']
    .map(id => ({ id, t: fastTravelTarget(pr, id) }))
    .filter(d => d.t && d.id !== G.region);
  $('shrineBody').innerHTML =
    `<p class="tagline">${fa ? 'زیارتگاه — روح' : 'Shrine — souls'}: ${P.souls}</p>
     <div class="wd-tileRow">
      <button type="button" class="wd-tile" data-shrine="rest">
        <svg><use href="#i-flame"/></svg><b>${fa ? 'استراحت' : 'Rest'}</b>
        <span>${fa ? 'جان و فلاسک پر می‌شود؛ دشمنان برمی‌گردند.' : 'Restore health and flasks; enemies return.'}</span></button>
      <button type="button" class="wd-tile" data-shrine="skills">
        <svg><use href="#i-skill"/></svg><b>${fa ? 'توانایی‌ها' : 'Abilities'}</b>
        <span>${fa ? 'روح‌ها را خرج کن و قوی‌تر شو.' : 'Spend souls, grow stronger.'}</span></button>
      <button type="button" class="wd-tile" data-shrine="map">
        <svg><use href="#i-map"/></svg><b>${fa ? 'نقشه و سفر سریع' : 'Map & fast travel'}</b>
        <span>${dests.length ? dests.map(d => REGION_TUPLE[d.id][fa ? 0 : 1]).join(' · ')
          : (fa ? 'هنوز زیارتگاه دیگری روشن نیست.' : 'No other lit shrine yet.')}</span></button>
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
  const st = store.status();
  const quotaWarn = !st.persistent
    ? `<div class="cell" role="alert">⚠ ${T(
        'حافظهٔ مرورگر در دسترس نیست — ذخیره‌ها فقط در این نشست می‌مانند. کد ذخیره بگیر.',
        'Browser storage is unavailable — saves live only this session. Export a save code.')}</div>`
    : '';
  $('slotsBody').innerHTML = quotaWarn + slotInfo().map((s, i) =>
    `<div class="cell ${G.slot === i ? 'sel' : ''}" style="margin-bottom:9px">${pxIcon(s ? 'flame' : 'question','wd-cellIco')}<b>${L() === 'fa' ? 'ذخیره' : 'Slot'} ${i + 1}${G.slot === i ? ' ◆' : ''}</b>
     ${s ? `${REGION_TUPLE[s.region]?.[L() === 'fa' ? 0 : 1] || s.region} · ✦ ${s.souls} · ☠ ${s.deaths}` : (L() === 'fa' ? 'خالی — سفری تازه' : 'Empty — a fresh road')}
     <br><button data-slot="${i}">${L() === 'fa' ? 'انتخاب' : 'Select'}</button>
     ${s ? `<button data-delslot="${i}">${L() === 'fa' ? 'حذف' : 'Delete'}</button>
     <button data-exportslot="${i}">${L() === 'fa' ? 'کد ذخیره' : 'Save code'}</button>` : ''}
     ${hasBackup(i) ? `<button data-restoreslot="${i}">${L() === 'fa' ? 'بازیابی پشتیبان' : 'Restore backup'}</button>` : ''}
     <button data-importslot="${i}">${L() === 'fa' ? 'وارد کردن کد' : 'Import code'}</button></div>`).join('');
  $('slotsBody').querySelectorAll('[data-slot]').forEach(b => b.onclick = () => {
    setActiveSlot(+b.dataset.slot); // persists + restores on refresh (#12)
    renderSlots(); show('menu'); });
  // Delete is double-tap confirm (audit9 #92): first tap arms.
  $('slotsBody').querySelectorAll('[data-delslot]').forEach(b => b.onclick = () => {
    if (!b.dataset.armed) {
      b.dataset.armed = '1';
      b.textContent = T('مطمئنی؟ دوباره بزن', 'Sure? Tap again');
      b.classList.add('conflict');
      setTimeout(() => { if (b.isConnected) renderSlots(); }, 3000);
      return;
    }
    clearSave(+b.dataset.delslot); renderSlots(); show('slotsPanel');
    toast(T('ذخیره حذف شد', 'Save deleted')); });
  $('slotsBody').querySelectorAll('[data-restoreslot]').forEach(b =>
    b.onclick = () => {
      const r = restoreBackup(+b.dataset.restoreslot);
      toast(r.ok ? T('پشتیبان بازیابی شد', 'Backup restored')
        : T('پشتیبانی نیست', 'No backup found'));
      renderSlots(); show('slotsPanel'); });
  $('slotsBody').querySelectorAll('[data-exportslot]').forEach(b => b.onclick = () => {
    const pr = loadSave(+b.dataset.exportslot);
    if (!pr) return;
    const code = exportSave(pr);
    if (navigator.clipboard) navigator.clipboard.writeText(code);
    prompt(L() === 'fa' ? 'کد ذخیره (کپی شد):' : 'Save code (copied):', code);
  });
  $('slotsBody').querySelectorAll('[data-importslot]').forEach(b => b.onclick = () => {
    const code = prompt(L() === 'fa' ? 'کد ذخیره را بچسبان:' : 'Paste a save code:');
    if (!code) return;
    const r = importSave(code);
    if (!r.ok) { toast(L() === 'fa' ? 'کد نامعتبر است' : 'Invalid save code');
      return; }
    setActiveSlot(+b.dataset.importslot);
    G.progress = applyMeta(r.progress);
    saveProgress(); renderSlots(); show('slotsPanel');
    toast(L() === 'fa' ? 'ذخیره وارد شد' : 'Save imported');
  });
}
export function bind() {
  mergeExtraSettings();
  $('sMusic').value = G.S.music; $('sSfx').value = G.S.sfx;
  $('sMusicVal').textContent = G.S.music; $('sSfxVal').textContent = G.S.sfx;
  for (const [id, key] of [['sMaster', 'master'], ['sAmb', 'ambience'],
      ['sVoice', 'dialogue'], ['sUi', 'ui']]) {
    const el = $(id); if (!el) continue;
    el.value = G.S[key]; $(id + 'Val').textContent = G.S[key]; }
  const muteEl = $('sMute');
  if (muteEl) { muteEl.classList.toggle('on', !!G.S.muted);
    muteEl.setAttribute('aria-checked', String(!!G.S.muted)); }
  if ($('sHudScale')) { $('sHudScale').value = G.S.hudScale;
    $('sHudScaleVal').textContent = G.S.hudScale; }
  if ($('sHudMode')) $('sHudMode').value = G.S.hudMode;
  if ($('sTouchPreset')) $('sTouchPreset').value = G.S.touchPreset;
  applyHudPrefs();
  for (const [id, key] of [['sShake', 'shake'], ['sHaptics', 'haptics'],
      ['sReduced', 'reduced'], ['sContrast', 'contrast'],
      ['sColorblind', 'colorblind'], ['sDmgNum', 'dmgNumbers'],
      ['sSubs', 'subtitles']]) {
    const el = $(id); if (!el) continue;
    el.classList.toggle('on', !!G.S[key]);
    el.setAttribute('aria-checked', String(!!G.S[key])); }
  if ($('sStickSens')) { $('sStickSens').value = G.S.stickSens ?? 100;
    $('sStickSensVal').textContent = G.S.stickSens ?? 100; }
  $('sParts').value = G.S.parts; $('sTouch').value = G.S.touch;
  if ($('sQual2')) $('sQual2').value = G.S.qual;
  if ($('sDiff')) $('sDiff').value = G.S.difficulty;
  if ($('sText')) { $('sText').value = G.S.textScale; $('sTextVal').textContent = G.S.textScale; }
  $('sBtnSize').value = G.S.btnSize; $('sBtnSizeVal').textContent = G.S.btnSize;
  $('sBtnOp').value = G.S.btnOp; $('sBtnOpVal').textContent = G.S.btnOp;
  const sd=$('sDead'); if(sd){sd.value=G.S.deadzone??22;$('sDeadVal').textContent=sd.value;}
  document.body.classList.toggle('contrast', !!G.S.contrast);
  document.body.classList.toggle('reduced', !!G.S.reduced);
  document.body.classList.toggle('colorblind', !!G.S.colorblind);
  // Text size (audit9 #91): root % for rem + --textScale for px text.
  document.documentElement.style.fontSize = G.S.textScale + '%';
  document.documentElement.style.setProperty('--textScale',
    (G.S.textScale / 100).toFixed(2));
  const badge = document.querySelector('.verBadge');
  if (badge) badge.textContent = 'v' + VERSION + ' · FULL';
  applyTouchVars();
}
export function initMenu() {
  injectWd71Style(); syncLangBits(); bindTouchEditor();
  G.slot = clamp(+store.get('wd-slot') || 0, 0, 2);
  bind();
  $('flasks').innerHTML = '<div class="flask"></div>'.repeat(3);
  $('newBtn').onclick = () => confirmNewGame();
  $('continueBtn').onclick = () => startGame(true);
  $('againBtn').onclick = () => confirmNewGame();
  if ($('ngPlusBtn')) $('ngPlusBtn').onclick = () => startNgPlusGame();
  $('resumeBtn').onclick = resumeGame;
  $('pauseBtn').onclick = () => { if (G.state === 'play') pauseGame(); };
  $('quitBtn').onclick = toMenu; $('overQuit').onclick = toMenu; $('endQuit').onclick = toMenu;
  $('respawnBtn').onclick = respawn;
  $('setBtn').onclick = () => { setReturn = 'menu'; show('settings'); };
  $('pauseSet').onclick = () => { setReturn = 'pause'; show('settings'); };
  $('setBack').onclick = () => show(setReturn);
  $('extrasBtn').onclick = () => { renderExtras(); show('extras'); };
  $('extrasBack').onclick = () => show('menu');
  $('slotsBtn').onclick = () => { panelReturn = 'menu'; renderSlots(); show('slotsPanel'); };
  $('pauseMap').onclick = () => openPanel('map');
  $('pauseBag').onclick = () => openPanel('bag');
  $('pauseSkills').onclick = () => openPanel('skills');
  $('pauseJournal').onclick = () => openPanel('journal');
  $('storyOk').onclick = () => { G.state = 'play'; show(null); };
  document.querySelectorAll('[data-close]').forEach(b => b.onclick = closePanel);
  $('langBtn').onclick = () => { G.lang = G.lang === 'fa' ? 'en' : 'fa';
    saveLang(); applyLang(); syncLangBits(); audio(); sfx.ui(); };
  $('spareBtn').onclick = () => { G.wounded.done = true;
    recordDecision('wounded_man', 'spare_wounded', MORALITY.spare, 'light', 15);
    if (G.progress) G.progress.choice = true;
    G.state = 'play'; show(null); toast(I18N[L()].spared); sfx.spare();
    questEvent({ type: 'choice', decision: 'wounded_man' });
    checkAchievements(); saveProgress();
    burst(G.wounded.x, GY - 30, 34, '#ffe9a8', 125, 1.25, -80, 2); Bus.emit('choice', 'spare'); };
  $('killBtn').onclick = () => { G.wounded.done = true;
    recordDecision('wounded_man', 'kill_wounded', MORALITY.killWounded, 'abyss', 15);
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
    if (G.ui.captureKey) return;
    if (G.state === 'story' && ['e', ' ', 'Enter'].includes(e.key)) {
      e.preventDefault(); $('storyOk').click(); return; }
    const tag = document.activeElement?.tagName;
    const dirs = { ArrowDown: [0, 1], ArrowUp: [0, -1],
      ArrowLeft: [-1, 0], ArrowRight: [1, 0] };
    if (dirs[e.key] && tag !== 'INPUT' && tag !== 'SELECT') {
      e.preventDefault(); navMove(...dirs[e.key]); return; }
    if (e.key === 'Enter' && tag !== 'BUTTON') {
      e.preventDefault(); navConfirm(); } });
  $('sMusic').oninput = e => { G.S.music = +e.target.value;
    $('sMusicVal').textContent = G.S.music;
    setVolumes(G.S.music / 100, G.S.sfx / 100); };
  $('sMusic').onchange = () => saveSettings();
  $('sSfx').oninput = e => { G.S.sfx = +e.target.value;
    $('sSfxVal').textContent = G.S.sfx;
    setVolumes(G.S.music / 100, G.S.sfx / 100); };
  $('sSfx').onchange = () => { saveSettings(); audio(); sfx.ui(); };
  for (const [id, key] of [['sShake', 'shake'], ['sHaptics', 'haptics'],
      ['sReduced', 'reduced'], ['sContrast', 'contrast'],
      ['sColorblind', 'colorblind'], ['sDmgNum', 'dmgNumbers'],
      ['sSubs', 'subtitles']]) {
    const el = $(id); if (!el) continue;
    el.onclick = () => { G.S[key] = !G.S[key]; bind(); saveSettings();
      audio(); sfx.ui(); }; }
  if ($('sStickSens')) { $('sStickSens').oninput = e => {
      G.S.stickSens = +e.target.value;
      $('sStickSensVal').textContent = G.S.stickSens; };
    $('sStickSens').onchange = () => saveSettings(); }
  $('sParts').onchange = e => { G.S.parts = +e.target.value; saveSettings(); };
  $('sTouch').onchange = e => { G.S.touch = e.target.value; saveSettings(); updateTouch(); };
  if ($('sQual2')) $('sQual2').onchange = e => { G.S.qual = +e.target.value; saveSettings(); };
  if ($('sDiff')) $('sDiff').onchange = e => { G.S.difficulty = +e.target.value; saveSettings(); };
  if ($('sText')) { $('sText').oninput = e => {
      G.S.textScale = +e.target.value;
      $('sTextVal').textContent = G.S.textScale; bind(); };
    $('sText').onchange = () => saveSettings(); }
  renderRemapGrid();
  $('sBtnSize').oninput = e => { G.S.btnSize = +e.target.value;
    $('sBtnSizeVal').textContent = G.S.btnSize; applyTouchVars(); };
  $('sBtnSize').onchange = () => saveSettings();
  $('sBtnOp').oninput = e => { G.S.btnOp = +e.target.value;
    $('sBtnOpVal').textContent = G.S.btnOp; applyTouchVars(); };
  $('sBtnOp').onchange = () => saveSettings();
  const sdEl=$('sDead'); if(sdEl){sdEl.oninput=e=>{G.S.deadzone=+e.target.value;$('sDeadVal').textContent=G.S.deadzone;};
    sdEl.onchange=()=>saveSettings();}
  $('sLang').onchange = e => { G.lang = e.target.value; saveLang(); applyLang(); syncLangBits(); };
  // v8.1 per-bus audio sliders + mute, wired to the real audio API
  // (setBusVolume/getBusVolumes/setMuted in audio.js). Values persist in
  // G.S via saveSettings and are merged back by mergeExtraSettings().
  for (const [id, key] of [['sMaster', 'master'], ['sAmb', 'ambience'],
      ['sVoice', 'dialogue'], ['sUi', 'ui']]) {
    const el = $(id); if (!el) continue;
    el.oninput = e => { G.S[key] = +e.target.value;
      $(id + 'Val').textContent = G.S[key];
      setBusVolume(key, G.S[key] / 100); };
    el.onchange = () => saveSettings(); }
  if ($('sMute')) $('sMute').onclick = () => {
    G.S.muted = !G.S.muted; setMuted(G.S.muted); bind(); saveSettings();
    if (!G.S.muted) { audio(); sfx.ui(); } };
  // Audio test panel: one tap per bus, through that bus, with the live
  // engine state underneath (context, decoded buffers, mute). First tap
  // also starts the engine (autoplay rules) — buffers may need a second.
  document.querySelectorAll('[data-audiotest]').forEach(b => {
    b.onclick = () => {
      audio(); // init + apply G.S volumes incl. extra buses
      const bus = b.dataset.audiotest;
      let played = null;
      if (bus === 'dialogue') played = playDialogue('pilgrim');
      else if (bus === 'ui') { sfx.ui(); played = true; }
      else if (bus === 'sfx') played = playSfx('sfx/clang-1', { bus: 'sfx' });
      else if (bus === 'ambience' || bus === 'music') {
        played = true; // real stems, async load
        playTestBus(bus).then(r => { if (!r) {
          const stat = $('audioTestStat');
          if (stat) stat.textContent = T('هنوز در حال آماده‌سازی است، دوباره بزنید',
            'still preparing — tap again'); } }); }
      const st = audioState(), vol = getBusVolumes();
      const stat = $('audioTestStat');
      if (stat) stat.textContent =
        `${T('بخش', 'Bus')}: ${bus} ${Math.round((vol[bus] ?? 0) * 100)}% · ` +
        `${T('موتور', 'Engine')}: ${st.contextState || T('شروع نشده', 'not started')} · ` +
        `${T('صداهای آماده', 'Sounds ready')}: ${st.buffers}` +
        (st.loading ? ` · ${T('در حال بارگذاری', 'loading')} ${st.loading}` : '') +
        (isMuted() ? ` · ${T('بی‌صداست', 'muted')}` : '') +
        (!played && !isMuted()
          ? ` · ${T('هنوز در حال آماده‌سازی است، دوباره بزنید', 'still preparing — tap again')}` : '');
    }; });
  if ($('sHudScale')) { $('sHudScale').oninput = e => {
      G.S.hudScale = +e.target.value;
      $('sHudScaleVal').textContent = G.S.hudScale;
      applyHudPrefs(); };
    $('sHudScale').onchange = () => saveSettings(); }
  if ($('sHudMode')) $('sHudMode').onchange = e => {
    G.S.hudMode = e.target.value; applyHudPrefs(); saveSettings(); };
  if ($('sTouchPreset')) $('sTouchPreset').onchange = e => {
    G.S.touchPreset = e.target.value; applyTouchVars(); saveSettings();
    toast(T('چیدمان لمسی: ', 'Touch layout: ') +
      e.target.selectedOptions[0].textContent); };
  renderControlsGuide();
  // Delegation UI sounds (audit9 #102): every dynamic button clicks,
  // hover moves, back/close plays uiBack, disabled plays uiDenied.
  document.addEventListener('click', e => {
    const b = e.target.closest('button');
    if (!b || b.closest('#touch')) return;
    audio();
    if (b.disabled) { sfx.uiDenied?.(); return; }
    if (b.hasAttribute('data-close') || /Back|بازگشت/.test(b.textContent))
      sfx.uiBack?.();
    else sfx.ui();
  });
  document.addEventListener('mouseover', e => {
    const b = e.target.closest('button:not(:disabled)');
    if (b && AudioSys.AC && !b.dataset._hov) {
      b.dataset._hov = '1';
      setTimeout(() => delete b.dataset._hov, 350);
      sfx.uiMove();
    }
  });
  // Hooks other modules call through G.ui.
  Object.assign(G.ui, {
    navMove, navConfirm, navBack, closePanel,
    back: navBack, unlockCard: showUnlockCard,
    navStart: () => { // Select from main menu starts (#107)
      const open = panels.find(p => $(p) &&
        !$(p).classList.contains('hidden'));
      if (open === 'menu')
        newestSlot() >= 0 ? startGame(true) : confirmNewGame();
      else navConfirm(); },
    onSave: r => showSaveDot(r.pending ? 'pending'
      : r.ok && r.persistent !== false ? 'ok' : 'bad'),
    tutorialPulse: stepId => {
      const map = { jump: 'bJump', attack: 'bAtk', heavy: 'bAtk',
        roll: 'bRoll', block: 'bBlock', heal: 'bHeal',
        interact: 'bAct', move: 'stick' };
      const el = $(map[stepId] || '');
      if (!el) return;
      el.classList.add('tutPulse');
      setTimeout(() => el.classList.remove('tutPulse'), 2600);
    },
    onLang: () => { // re-render open panel in new language (#96)
      syncLangBits(); renderRemapGrid();
      const open = panels.find(p => $(p) &&
        !$(p).classList.contains('hidden'));
      if (open === 'menu') renderMenuExtras();
      else if (open === 'extras') renderExtras();
      else if (open === 'slotsPanel') renderSlots();
      else if (open === 'mapPanel') renderMap();
      else if (open === 'bagPanel') renderBag();
      else if (open === 'skillsPanel') renderSkills();
      else if (open === 'journalPanel') renderJournal();
      if (G.boss && !$('bossbar').classList.contains('hidden'))
        setBossName(G.boss.name?.[L()] || '');
    },
  });
  store.onQuota = () => toast(T(
    'حافظه پر است — کد ذخیره بگیر تا پیشرفتت نرود',
    'Storage is full — export a save code to keep your progress'));
}
// Full key remapping grid (audit9 #108) with conflict detection.
function renderRemapGrid() {
  const host = $('remapGrid'); if (!host) return;
  const ACT = { left: ['چپ', 'Left'], right: ['راست', 'Right'],
    down: ['پایین', 'Down'], jump: ['پرش', 'Jump'],
    attack: ['حمله', 'Attack'], roll: ['غلت', 'Roll'],
    block: ['دفاع', 'Block'], heal: ['درمان', 'Heal'],
    interact: ['تعامل', 'Interact'], dash: ['گام سایه', 'Shadow Dash'],
    skill: ['مهارت', 'Skill'], stance: ['حالت', 'Stance'],
    weapon: ['تعویض سلاح', 'Cycle weapon'], map: ['نقشه', 'Map'],
    bag: ['کیف', 'Bag'], skills: ['مهارت‌ها', 'Skills'] };
  const keyName = k => k === ' ' ? 'Space'
    : k.startsWith('arrow') ? k.slice(5).toUpperCase() : k.toUpperCase();
  host.innerHTML = Object.entries(ACT).map(([a, [f, e]]) =>
    `<div class="remapRow"><span>${fa() ? f : e}</span>
     <button type="button" data-remap="${a}">${esc(keyName(
       G.S.remap?.[a] || ACTIONS[a][0]))}</button></div>`).join('');
  host.querySelectorAll('[data-remap]').forEach(b => b.onclick = () => {
    const action = b.dataset.remap;
    b.textContent = '…';
    toast(T('کلید تازه را بزن (Esc = لغو)', 'Press a key (Esc cancels)'));
    G.ui.captureKey = k => {
      G.ui.captureKey = null;
      if (k === 'escape') { renderRemapGrid(); return; }
      const r = setRemap(action, k);
      if (!r.ok) {
        b.classList.add('conflict');
        toast(T('این کلید گرفته شده است', 'That key is already bound'));
        sfx.uiDenied?.();
        setTimeout(renderRemapGrid, 900);
        return;
      }
      saveSettings(); renderRemapGrid(); renderControlsGuide();
      toast(T('کلید ثبت شد', 'Key bound'));
    };
  });
  const reset = $('remapReset');
  if (reset) reset.onclick = () => {
    G.S.remap = {}; saveSettings(); renderRemapGrid();
    renderControlsGuide();
    toast(T('کلیدها بازنشانی شدند', 'Keys reset'));
  };
}
// About / Extras / How to play (audit9 #95): real content, both langs.
function renderExtras() {
  const host = $('extrasBody'); if (!host) return;
  host.innerHTML =
    `<div class="wd-grid2" style="text-align:start">
      <div class="cell"><b>${T('چطور بازی کنم؟', 'How to play')}</b>
        ${T('حرکت و مبارزه با شمشیر؛ غلت از میان ضربه‌ها رد می‌شود و دفاعِ لحظهٔ آخر دفع می‌کند. زیارتگاه‌ها جان را پر و نقطهٔ بازگشت را ثبت می‌کنند. مرگ روح‌هایت را همان‌جا می‌گذارد — برگرد و بردارشان.',
            'Move and fight with your sword; roll passes through attacks and a late block parries. Shrines restore you and mark your return. Death leaves your souls where you fell — go back and reclaim them.')}
        <div class="controlsGuide" id="extrasControls"></div></div>
      <div class="cell"><b>${T('درباره', 'About')}</b>
        ${T('شیطان سپید — پنج منطقه، چهار نگهبان، سه مسیر اخلاقی و چهار پایان، به‌علاوهٔ راه پنجم پنهان. هر انتخاب، یک سرنوشت.',
            'White Devil — five regions, four guardians, three moral paths and four endings, plus a hidden fifth road. Every choice, a destiny.')}
        <br>${chip('v' + VERSION + ' · FULL')}
        ${chip(T('انگلیسی / فارسی', 'English / Persian'))}
        <br><b>${T('دسترسی‌پذیری', 'Accessibility')}</b>
        ${T('کاهش حرکت، کنتراست بالا، نشانه‌های کوررنگی، اندازهٔ متن، تغییر همهٔ کلیدها، دستهٔ بازی و دکمه‌های لمسی قابل جابه‌جایی.',
            'Reduced motion, high contrast, colorblind-safe cues, text size, full key remapping, gamepad, and movable touch buttons.')}
      </div>
    </div>`;
  const cg = $('controlsGuide'), ec = $('extrasControls');
  if (cg && ec) ec.innerHTML = cg.innerHTML;
}

// ---- v7.1 panel sections (bag / journal / shop / shrine) ----
function craftCards(station, pr) {
  return RECIPES.filter(r => r.station === station).map(r => {
    const chk = canCraft(r.id, pr.items, P.souls);
    return `<div class="cell ${chk.ok ? '' : 'dim'}">${iconForItem(r.out).replace('wd-px','wd-cellIco')}<b>⚒ ${esc(itemName(r.out))} ×${r.outCount}</b>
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
  const ex = extras(), body = $('bagSets') || $('bagBody');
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
    // audit7 set progress: worn/owned counts + exactly what the next
    // tier needs (pieces worn, not just owned, activate a set).
    const ownedN = def.pieces.filter(id =>
      pr.relicsOwned.includes(id)).length;
    const nextTier = sp.activeTier >= 3 ? 0 : sp.activeTier >= 2 ? 3 : 2;
    const progressLine = nextTier
      ? T(`پوشیده ${sp.pieces}/${sp.total} · داشته ${ownedN}/${sp.total} · ${nextTier - sp.pieces} تکهٔ پوشیدهٔ دیگر تا پاداش ${nextTier} تکه`,
          `Worn ${sp.pieces}/${sp.total} · owned ${ownedN}/${sp.total} · wear ${nextTier - sp.pieces} more for the ${nextTier}-piece bonus`)
      : T(`کامل — هر ${sp.total} تکه پوشیده شده`,
          `Complete — all ${sp.total} pieces worn`);
    return `<div class="cell ${sp.activeTier ? 'sel' : ''}"><b>✦ ${esc(def.name[L()])} ${pips(sp.pieces, sp.total)}</b>
      ${pieces}<br><span style="color:#cfc2a0">${progressLine}</span><br>
      ${chip(T('۲ تکه', '2 pieces') + ': ' + formatEffects(def.bonuses[2], L()).join('، '), sp.activeTier >= 2 ? 'good' : 'dim')}
      ${chip(T('۳ تکه', '3 pieces') + ': ' + formatEffects(def.bonuses[3], L()).join('، '), sp.activeTier >= 3 ? 'good' : 'dim')}
      ${sp.activeTier ? `<br><b style="display:inline">${T('فعال', 'Active')}:</b> ${fxChips(sp.effects)}` : ''}</div>`;
  }).join('');
  const drops = regionDropTable()
    .filter(d => pr.discovered.includes(d.region)).map(d =>
    `<div class="wd-split"><span><b>${esc(REGION_TUPLE[d.region][fa() ? 0 : 1])}</b>
     · ${esc(itemName(d.item))}</span><span class="gold">${Math.round(d.chance * 100)}%</span></div>`).join('');

  // audit7 build presets: 3 slots (weapon + worn relics + stance),
  // stored locally (wd-build-presets) so no save-schema change is
  // needed; loading only equips what is still owned and fits slots.
  const presets = store.getJSON('wd-build-presets', [null, null, null]);
  const presetCards = [0, 1, 2].map(i => {
    const bp = Array.isArray(presets) ? presets[i] : null;
    const desc = bp && WEAPONS[bp.weapon]
      ? `${esc(WEAPONS[bp.weapon].name[L()])} · ${(bp.relics || [])
          .filter(id => RELICS[id])
          .map(id => esc(RELICS[id].name[L()])).join(' · ') ||
          T('بدون یادگار', 'no relics')}`
      : T('خالی — ساخت فعلی را ذخیره کن', 'Empty — save the current build');
    return `<div class="cell ${bp ? '' : 'dim'}"><b>◆ ${T('ساخت', 'Build')} ${i + 1}</b>
      <br>${desc}<br>
      <button data-bpsave="${i}">${T('ذخیرهٔ فعلی', 'Save current')}</button>
      ${bp ? `<button data-bpload="${i}">${T('بارگذاری', 'Load')}</button>
      <button data-bpdel="${i}">${T('حذف', 'Delete')}</button>` : ''}</div>`;
  }).join('');
  body.insertAdjacentHTML('beforeend',
    secHead('⚔', T('حالت جنگی و سلاح', 'Stance & Weapon')) +
    `<div class="grid"><div class="cell"><b>${esc(WEAPONS[pr.weapon].name[L()])} ${tierBadge(ws.level)}</b>
      ${pips(ws.level, 10)}<br>${socks}
      ${sum.filled.length ? '<br>' + fxChips(sum.effects) : ''}
      <br>${chip(T('حالت', 'Stance') + ': ' + (stance === 'aggressive'
        ? T('تهاجمی +۲۵٪ آسیب', 'Aggressive +25% damage')
        : T('متوازن', 'Balanced')))}
      ${chip(T('مسیر', 'Path') + ': ' + morStance.name[L()])}
      ${fxChips(stanceEffects(ex.stance || 'balanced', P.mor))}
      <br><button data-stance="1">${T('تغییر حالت جنگی (T)', 'Toggle stance (T)')}</button></div></div>` +
    secHead('◆', T('ساخت‌های ذخیره‌شده', 'Build Presets')) +
    `<div class="grid">${presetCards}</div>` +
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
  const writePresets = list =>
    store.setJSON('wd-build-presets', list.slice(0, 3));
  body.querySelectorAll('[data-bpsave]').forEach(b => b.onclick = () => {
    const list = store.getJSON('wd-build-presets', [null, null, null]);
    list[+b.dataset.bpsave] = { weapon: pr.weapon,
      relics: [...pr.relics], stance };
    writePresets(list);
    toast(T('ساخت ذخیره شد', 'Build saved')); renderBag();
  });
  body.querySelectorAll('[data-bpload]').forEach(b => b.onclick = () => {
    const bp = (store.getJSON('wd-build-presets', []) || [])
      [+b.dataset.bpload];
    if (!bp) return;
    if (WEAPONS[bp.weapon] &&
        (bp.weapon === 'none' || pr.weaponsOwned.includes(bp.weapon)))
      pr.weapon = bp.weapon;
    let worn = [];
    for (const id of bp.relics || []) {
      if (!RELICS[id] || !pr.relicsOwned.includes(id)) continue;
      const r = equipRelic(worn, id, stats().relicSlots);
      if (r.ok) worn = r.equipped;
    }
    pr.relics = worn;
    if (bp.stance) ex.stance = bp.stance;
    applyStats(); toast(T('ساخت بارگذاری شد', 'Build loaded'));
    renderBag(); saveProgress();
  });
  body.querySelectorAll('[data-bpdel]').forEach(b => b.onclick = () => {
    const list = store.getJSON('wd-build-presets', [null, null, null]);
    list[+b.dataset.bpdel] = null; writePresets(list); renderBag();
  });
  bindCraft(body, renderBag);
}
function renderJournalExtras(pr) {
  const ex = extras(), body = $('journalBody');
  const daily = dailyChallenge(new Date(),
    { discovered: pr.discovered });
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
    return `<div class="cell ${dead ? '' : 'dim'}"><b>♛ ${esc(BOSS_NAME_DEFS[id]?.name[L()] || id)}</b>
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
    return `<div class="wd-split"><span><b>${esc(REGION_TUPLE[r][fa() ? 0 : 1])}</b></span>
      <span>${t ? formatTime(t) : '—'}${best
        ? ` <span class="gold">(${T('بهترین', 'best')} ${formatTime(best)})</span>` : ''}</span></div>`;
  }).join('');
  body.insertAdjacentHTML('beforeend',
    hero(T('آزمون‌ها، میدان و اسپیدران', 'Trials, Arena & Speedrun'),
      T('چالش‌ها و میدان روح و یادگار می‌دهند؛ اسپیدران با زمان بازی سنجیده می‌شود، نه زمان منو.',
        'Challenges and the arena pay souls and relics; the speedrun clock counts play time, never menu time.')) +
    secHead('☀', T('چالش روزانه', 'Daily Challenge')) +
    `<div class="wd-grid2"><div class="cell sel"><b>${esc(daily.date)} · ${esc(CHALLENGE_BY_ID[daily.challenge].name[L()])}</b>
      ${T('منطقه', 'Region')}: ${esc(REGION_TUPLE[daily.region][fa() ? 0 : 1])}<br>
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
      REGION_TUPLE[daily.region][fa() ? 0 : 1]);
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
      // audit7 socket preview: buttons stay enabled so hover/focus can
      // preview even an unavailable gem; click explains why it cannot
      // be socketed instead of a dead disabled button.
      return `<button data-socket="${wid}:${g.id}" data-sockprev="${wid}:${g.id}"
        class="${have && sum.empty ? '' : 'dim'}"
        title="${esc(formatEffects(g.effects, L()).join('، '))}">${gemSvg(GEM_COLORS[g.id], 14)}${esc(g.name[L()])} (${have})</button>`;
    }).join(' ');
    const unsock = sum.filled.map((g, i) =>
      `<button data-unsocket="${wid}:${i}">${T('بردار', 'Remove')} ${esc(GEMS[g].name[L()])}</button>`).join(' ');
    return `<div class="cell ${pr.weapon === wid ? 'sel' : ''}"><b>${esc(WEAPONS[wid].name[L()])} ${tierBadge(ws.level)}</b>
      <br>${socks}
      ${sum.filled.length ? '<br>' + fxChips(sum.effects) : ''}
      ${!sum.cap ? `<br><span style="color:#a99c7d">${T('خانهٔ گوهر با ارتقای +۲ باز می‌شود (دومین خانه +۴).',
        'A gem socket opens at upgrade +2 (second at +4).')}</span>` : ''}
      <br>${gemBtns}${unsock ? '<br>' + unsock : ''}
      <div class="wd-sockPrev" id="sockPrev-${wid}">${T(
        'روی گوهر نگه دار تا اثرش پیش‌نمایش شود',
        'Hover, focus or tap a gem to preview its effect')}</div></div>`;
  }).join('');
  const totalAttrs = Object.values(pr.attrs).reduce((a, b) => a + b, 0);
  const attrNames = { vit: T('توان', 'Vitality'), end: T('استقامت', 'Endurance'),
    str: T('قدرت', 'Strength'), dex: T('چابکی', 'Dexterity'),
    fai: T('ایمان', 'Faith'), aby: T('مغاک', 'Abyss') };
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
    secHead('✦', T('تطهیر و پیشکش', 'Cleanse & Offerings')) +
    `<div class="cell"><b>${T('تطهیر روح', 'Cleanse the soul')}</b>
     ${T('اخلاق به سوی نور برمی‌گردد (+۱۰).', 'Morality moves toward the light (+10).')}
     <br>${cleanseCost(P.mor) === null
       ? chip(T('روحت روشن است', 'Your soul is already light'), 'good')
       : `${soulsTxt(cleanseCost(P.mor))}
          <br><button data-cleanse="1">${T('تطهیر', 'Cleanse')}</button>`}
     </div>
     <div class="grid">${ENDGAME_SINK.map(x =>
       `<div class="cell"><b>${esc(x.name[L()])}</b>${esc(x.desc[L()])}
        <br>${soulsTxt(x.price)}
        <br><button data-sink="${x.id}">${T('پیشکش', 'Offer')}</button></div>`).join('')}
     </div>` +
    secHead('♜', T('آزمون‌ها', 'Trials')) +
    `<div class="grid"><div class="cell"><b>${T('میدان نبرد', 'Arena')}</b>
     ${T('ده موج؛ بهترین موج تو', 'Ten waves; your best wave')} ${ex.arenaBestWave || 0}/10
     <br><button data-shrine-arena="1">${T('ورود به میدان', 'Enter the arena')}</button>
     <button data-shrine-journal="1">${T('چالش‌ها و اسپیدران', 'Challenges & speedrun')}</button></div></div>`);
  // audit7 socket preview: priced through statsFor with a hypothetical
  // socket list, so the combo-damage delta is the real derived change.
  body.querySelectorAll('[data-sockprev]').forEach(b => {
    const showPrev = () => {
      const [wid, gid] = b.dataset.sockprev.split(':');
      const g = GEMS[gid], host = $('sockPrev-' + wid);
      if (!g || !host) return;
      const comboOf = st => st.attacks.combo
        .reduce((t, c) => t + atkTotal(c), 0);
      const before = comboOf(statsFor(pr, wid));
      const hypo = { ...pr, extras: { ...ex,
        sockets: { ...(ex.sockets || {}),
          [wid]: [...((ex.sockets || {})[wid] || []), gid] } } };
      const after = comboOf(statsFor(hypo, wid));
      const { sum } = socketRowHtml(pr, wid);
      host.innerHTML = `◆ ${esc(g.name[L()])}: ` +
        esc(formatEffects(g.effects, L()).join('، ')) +
        ` · ${T('کمبو', 'Combo')} ${before} → ${after}` +
        (after !== before
          ? ` <span class="${after > before ? 'up' : 'down'}">${
              after > before ? '▲' : '▼'} ${Math.abs(after - before)}</span>`
          : '') +
        (!sum.cap ? ' · ' + T('خانه‌ای باز نیست', 'no socket open yet')
          : !sum.empty ? ' · ' + T('خانهٔ خالی نیست', 'no empty socket')
          : !(pr.items[g.fromItem] > 0)
            ? ' · ' + T('ماده‌اش را نداری', 'material not owned') : '');
    };
    // Root cause of the CI flake: preview listened only to mouseenter/
    // focus, which synthetic/headless pointer moves and touch taps do
    // not reliably fire — the hint text stayed. pointerover covers
    // mouse+pen, pointerdown covers touch (tap = preview), and the
    // first gem previews by default so the panel never shows a dead
    // hint. Touch: first tap previews, second tap on the same gem
    // confirms the socket.
    b.addEventListener('mouseenter', showPrev);
    b.addEventListener('pointerover', showPrev);
    b.addEventListener('focus', showPrev);
    b.addEventListener('pointerdown', e => {
      if (e.pointerType === 'touch') {
        showPrev();
        if (b.dataset.armed !== '1') {
          body.querySelectorAll('[data-sockprev]')
            .forEach(x => delete x.dataset.armed);
          b.dataset.armed = '1';
          b.dataset.previewOnly = '1';
        }
      }
    });
  });
  body.querySelector('[data-sockprev]')
    ?.dispatchEvent(new Event('pointerover'));
  body.querySelectorAll('[data-socket]').forEach(b => b.onclick = () => {
    if (b.dataset.previewOnly) { // first touch tap was preview only
      delete b.dataset.previewOnly; return; }
    const [wid, gid] = b.dataset.socket.split(':');
    const g = GEMS[gid];
    if (!(pr.items[g.fromItem] > 0)) {
      toast(T('مادهٔ این گوهر را نداری', 'You lack this gem’s material'));
      return;
    }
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
    pr.attrs = { vit: 0, end: 0, str: 0, dex: 0, fai: 0, aby: 0 };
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
  const cl = body.querySelector('[data-cleanse]');
  if (cl) cl.onclick = () => {
    const r = shrineCleanse(P.souls, P.mor);
    if (!r.ok) { toast(T('روح کافی نیست', 'Not enough souls')); return; }
    P.souls -= r.cost; shiftMorality(r.delta);
    toast(T('روحت سبک‌تر شد', 'Your soul feels lighter'));
    sfx.shrine(); openShrine(shrine); saveProgress();
  };
  body.querySelectorAll('[data-sink]').forEach(b => b.onclick = () => {
    const r = buyEndgameSink(pr, b.dataset.sink, P.souls);
    if (!r.ok) { toast(r.reason === 'not-enough-souls'
      ? T('روح کافی نیست', 'Not enough souls')
      : T('دیگر نمی‌شود', 'No further')); return; }
    P.souls += r.soulsDelta; applyStats(); P.flasks = P.maxFlasks;
    toast(T('پیشکش پذیرفته شد', 'Offering accepted'));
    sfx.shrine(); checkAchievements(); openShrine(shrine); saveProgress();
  });
  const sa = body.querySelector('[data-shrine-arena]');
  if (sa) sa.onclick = () => startArena();
  const sj = body.querySelector('[data-shrine-journal]');
  if (sj) sj.onclick = () => { G.state = 'play'; openPanel('journal'); };
}

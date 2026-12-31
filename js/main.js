// White Devil | شیطان سپید v7 FULL — entry point. No build step, ES modules.
// Regions lazy-load via dynamic import; initial download stays light.
import { G, P, DEBUG, createLoadStages, createFramePacing } from './core/state.js';
import { $, clamp, W } from './core/utils.js';
import { applyLang } from './core/i18n.js';
import { initViewport, fit, checkRotate } from './core/viewport.js';
import { initInput, latchInputs } from './input.js';
import { WORLD, GY, shrines, reset, loadRegion } from './world/level.js';
import { hurtPlayer, applyStats } from './entities/player.js';
import { initMenu, show, startGame, pauseGame, resumeGame, openPanel,
  talkNpc, showLoading, hideLoading, setLoadProgress, storyCard, showEnding,
  showBossBar, cycleWeapon, openShrine, openShop, syncLangBits,
  openDecision } from './ui/menu.js';
import { defaultProgress, flushSave } from './systems/save.js';
import { toast } from './ui/hud.js';
import { STEP, stepSim, startLoop } from './engine/loop.js';
import { draw } from './render.js';
import { preloadSprites } from './art/sprites.js';

G.ui = { show, pause: pauseGame, resume: resumeGame, openPanel, talkNpc,
  showLoading, hideLoading, storyCard, showEnding, showBossBar, cycleWeapon,
  openShrine, openShop, openDecision, toast };
G.progress = defaultProgress();
// Background pause (audit4 a11y): tab hidden / page frozen mid-play pauses
// instead of simulating on return. input.js also releases held inputs on
// hide; pauseGame() itself guards on state==='play', so both firing is safe.
const pauseIfPlaying = () => { if (G.state === 'play') pauseGame(); };
document.addEventListener('visibilitychange', () => {
  if (document.hidden) pauseIfPlaying(); });
addEventListener('pagehide', () => { pauseIfPlaying(); flushSave(); });
document.addEventListener('visibilitychange', () => {
  if (document.hidden) flushSave(); });
preloadSprites(); initViewport(); initInput(); initMenu(); applyLang(); reset(true);
fit(); checkRotate(); showLoading('frostfall', 0); // audit4 #15: 0 real stages done
/* QA deep links (localhost or add &debug=1): ?demo=1&region=cathedral&x=300&mor=-60&souls=100&boss=1&touch=1&menu=1&settings=1&panel=map */
const Q = new URLSearchParams(location.search);
if (DEBUG && Q.get('demo')) { // audit4 #18: demo cheats are debug-only
  (async () => {
    G.progress = defaultProgress();
    if (Q.get('lang')) { G.lang = Q.get('lang'); applyLang(); syncLangBits(); }
    if (Q.get('rich')) { // v8 QA: a lived-in save for UI screenshots
      const pr = G.progress;
      pr.discovered = ['frostfall', 'cathedral', 'crimson'];
      pr.roomsVisited = ['frostfall:pass-mouth', 'frostfall:training-ledge',
        'frostfall:bell-shrine', 'cathedral:narthex', 'cathedral:nave'];
      pr.shrinesLit = ['frostfall:260', 'frostfall:2760', 'cathedral:240'];
      pr.bossesDead = ['frost-guardian'];
      pr.relicsOwned = ['halo_shard', 'pilgrim_boots', 'soul_lantern',
        'blood_rose', 'frost_heart', 'golden_rosary', 'grave_bell'];
      pr.relics = ['halo_shard', 'pilgrim_boots'];
      pr.weaponsOwned = ['longsword', 'daggers'];
      pr.skills = ['holy_radiant_edge', 'holy_mending', 'human_vigor',
        'abyss_hunger'];
      pr.items = { holy_blood_flask: 2, stamina_tonic: 3, firebomb: 2,
        frost_bomb: 1, soul_shard: 4, gate_key: 1, pale_iron: 5,
        frost_crystal: 2, gate_guardian_soul: 1, pilgrim_lantern: 1,
        cloth_doll: 1, cleansing_salt: 2, throwing_knife: 6 };
    }
    if (Q.get('abilities')) G.progress.abilities = Q.get('abilities').split(',');
    if (Q.get('weapon')) { G.progress.weapon = Q.get('weapon');
      if (!G.progress.weaponsOwned.includes(Q.get('weapon')))
        G.progress.weaponsOwned.push(Q.get('weapon')); }
    await loadRegion(Q.get('region') || 'frostfall', +Q.get('x') || 300);
    reset(false); applyStats(); P.hp = P.maxhp;
    G.state = 'play'; show(null);
    P.x = +Q.get('x') || 300; P.y = GY - 42;
    G.cam.x = clamp(P.x - W / 2, 0, Math.max(0, WORLD - W));
    if (Q.get('mor')) P.mor = +Q.get('mor');
    if (Q.get('souls')) P.souls = +Q.get('souls');
    if (Q.get('boss') && G.boss) { G.boss.awake = true; G.boss.state = 'idle';
      showBossBar(G.boss); }
    if (Q.get('touch')) $('touch').classList.add('on');
    if (Q.get('panel')) {
      const p = Q.get('panel');
      if (p === 'shop') openShop('merchant');
      else if (p === 'smith') openShop('blacksmith');
      else if (p === 'shrine') openShrine(null);
      else if (p === 'pause') pauseGame();
      else openPanel(p);
    }
    if (Q.get('menu')) { G.state = 'menu'; show('menu'); }
    if (Q.get('settings')) { G.state = 'menu'; show('settings'); }
    if (Q.get('slots')) { G.state = 'menu';
      document.getElementById('slotsBtn')?.click(); }
    window.__wdReady = true;
  })();
} else {
  // Audit4 #15: real loading stages — the bar moves only when an actual
  // awaited step resolves (fonts -> first region module -> first painted
  // frame), labelled stage n/3. No invented %, no artificial minimum wait.
  (async () => {
    const fa = G.lang === 'fa';
    const stages = createLoadStages(fa
      ? ['فونت‌ها', 'گذرگاه یخبندان', 'نخستین قاب']
      : ['Fonts', 'Frostfall Pass', 'First frame']);
    const begin = i => { const st = stages.begin(i);
      setLoadProgress(st.pct);
      const el = $('loadTxt');
      if (el) el.textContent = `${st.label} · ${st.stage}/${st.total}`; };
    const done = () => setLoadProgress(stages.done().pct);
    begin(0);
    try { await document.fonts?.ready; } catch (e) {}
    done(); begin(1);
    try { await loadRegion('frostfall', 170); } catch (e) {}
    done(); begin(2);
    await new Promise(r => requestAnimationFrame(() =>
      requestAnimationFrame(r))); // first frame actually painted
    done();
    if (G.state === 'menu') show('menu');
    window.__wdReady = true;
  })(); }

// Audit4 #18: debug/QA tools only with ?debug=1 or on localhost. Release
// (GitHub Pages) exposes none of WD / advanceTime / render_game_to_text.
// NOTE menu.js boss-replay/arena currently call window.WD?.bossReplay —
// in release that is undefined and their fallbacks run; menu/level slices
// should call G.bossReplayApi.startBossReplay (level.js) instead.
if (DEBUG) {
window.advanceTime = ms => { let n = Math.round(ms / 1000 / STEP);
  latchInputs(); while (n-- > 0) stepSim(STEP); draw(); };
window.render_game_to_text = () => JSON.stringify({
  state: G.state, region: G.region,
  player: { x: Math.round(P.x), y: Math.round(P.y), hp: Math.round(P.hp),
    maxhp: P.maxhp, st: Math.round(P.st), mor: P.mor, souls: P.souls,
    flasks: P.flasks, dir: P.dir, onGround: P.onG,
    attacking: P.atkT !== undefined, atkKind: P.atkKind || null,
    rolling: P.rollT !== undefined, dead: !!P.dead,
    weapon: G.progress?.weapon },
  enemies: G.enemies.filter(e => !e.dead).map(e =>
    ({ type: e.type, x: Math.round(e.x), hp: Math.round(e.hp), state: e.state })),
  boss: G.boss ? { id: G.boss.id, hp: Math.round(G.boss.hp), awake: G.boss.awake,
    dead: G.boss.dead, phase: G.boss.phase, state: G.boss.state } : null,
  bossDead: G.bossDead, woundedDone: G.wounded ? G.wounded.done : null,
  promptLocked: !!G.prompt?.locked,
  extras: G.progress?.extras ? { focus: Math.round(G.progress.extras.focus),
    achievements: G.progress.extras.achievements,
    counters: G.progress.extras.counters,
    deaths: G.progress.extras.deathStats.deaths } : null,
  quests: G.progress?.questState || null,
  abilities: G.progress?.abilities || [], items: G.progress?.items || {},
  rank: G.rank ? Math.round(G.rank.score) : 0,
  shrinesLit: shrines.map(s => s.lit), camX: Math.round(G.cam.x),
  gateOpen: !!G.gateOpen, prompt: G.prompt?.text || null, fps: G.fps || null,
  time: +G.time.toFixed(2) });
window.WD = { get state() { return G.state; }, P, G,
  bossReplay: (id, mods) => window.WD_BOSS_REPLAY?.(id, mods),
  enemies: () => G.enemies, boss: () => G.boss,
  start: () => startGame(false), continueGame: () => startGame(true),
  loadRegion: id => loadRegion(id),
  press: k => { G.pressed[k] = true; }, hold: (k, v) => { G.keys[k] = v; },
  touch: (k, v) => { G.touchK[k] = v; if (v) G.pressed[k] = true; },
  stick: v => { G.stickX = v; }, hurt: d => hurtPlayer(d),
  teleport: x => { P.x = x; P.y = GY - 42; P.vy = 0;
    G.cam.x = clamp(x - W / 2, 0, Math.max(0, WORLD - W)); } };
const pacing = createFramePacing();
let lastFrame = performance.now();
(function samplePacing(now) { pacing.push(now - lastFrame);
  lastFrame = now; requestAnimationFrame(samplePacing); })(lastFrame);
window.WD.framePacing = () => pacing.stats();
}
startLoop();

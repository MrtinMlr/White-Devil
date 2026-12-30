// White Devil | شیطان سپید v6 FULL — entry point. No build step, ES modules.
// Regions lazy-load via dynamic import; initial download stays light.
import { G, P } from './core/state.js';
import { $, clamp, W } from './core/utils.js';
import { applyLang } from './core/i18n.js';
import { initViewport, fit, checkRotate } from './core/viewport.js';
import { initInput, latchInputs } from './input.js';
import { WORLD, GY, shrines, reset, loadRegion } from './world/level.js';
import { hurtPlayer, applyStats } from './entities/player.js';
import { initMenu, show, startGame, pauseGame, resumeGame, openPanel,
  talkNpc, showLoading, hideLoading, storyCard, showEnding, showBossBar,
  cycleWeapon } from './ui/menu.js';
import { defaultProgress } from './systems/save.js';
import { STEP, stepSim, startLoop } from './engine/loop.js';
import { draw } from './render.js';

G.ui = { show, pause: pauseGame, resume: resumeGame, openPanel, talkNpc,
  showLoading, hideLoading, storyCard, showEnding, showBossBar, cycleWeapon };
G.progress = defaultProgress();
initViewport(); initInput(); initMenu(); applyLang(); reset(true);
fit(); checkRotate(); show('menu');
/* QA deep links: ?demo=1&region=cathedral&x=300&mor=-60&souls=100&boss=1&touch=1&menu=1&settings=1&panel=map */
const Q = new URLSearchParams(location.search);
if (Q.get('demo')) {
  (async () => {
    G.progress = defaultProgress();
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
    if (Q.get('panel')) openPanel(Q.get('panel'));
    if (Q.get('menu')) { G.state = 'menu'; show('menu'); }
    if (Q.get('settings')) { G.state = 'menu'; show('settings'); }
    window.__wdReady = true;
  })();
} else { window.__wdReady = true;
  loadRegion('frostfall', 170).then(() => { if (G.state === 'menu') show('menu'); })
    .catch(() => {}); }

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
  shrinesLit: shrines.map(s => s.lit), camX: Math.round(G.cam.x),
  time: +G.time.toFixed(2) });
window.WD = { get state() { return G.state; }, P, G,
  enemies: () => G.enemies, boss: () => G.boss,
  start: () => startGame(false), continueGame: () => startGame(true),
  loadRegion: id => loadRegion(id),
  press: k => { G.pressed[k] = true; }, hold: (k, v) => { G.keys[k] = v; },
  touch: (k, v) => { G.touchK[k] = v; if (v) G.pressed[k] = true; },
  stick: v => { G.stickX = v; }, hurt: d => hurtPlayer(d),
  teleport: x => { P.x = x; P.y = GY - 42; P.vy = 0;
    G.cam.x = clamp(x - W / 2, 0, Math.max(0, WORLD - W)); } };
startLoop();

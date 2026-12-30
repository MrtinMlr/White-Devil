// White Devil | شیطان سپید v5 — entry point. No build step, ES modules.
// Run over http(s) (GitHub Pages or a local server); file:// blocks modules.
import { G, P } from './core/state.js';
import { $, clamp, W } from './core/utils.js';
import { applyLang } from './core/i18n.js';
import { initViewport, fit, checkRotate } from './core/viewport.js';
import { initInput, latchInputs } from './input.js';
import { WORLD, GY, shrines, reset } from './world/level.js';
import { hurtPlayer } from './entities/player.js';
import { initMenu, show, startGame, pauseGame, resumeGame } from './ui/menu.js';
import { STEP, stepSim, startLoop } from './engine/loop.js';
import { draw } from './render.js';

G.ui = { show, pause: pauseGame, resume: resumeGame };
initViewport();
initInput();
initMenu();
applyLang();
reset(true);
fit(); checkRotate(); show('menu');

/* Demo/QA deep links: ?demo=1&x=300&mor=-60&souls=100&boss=1&touch=1&menu=1&settings=1 */
const Q = new URLSearchParams(location.search);
if (Q.get('demo')) {
  reset(true); G.state = 'play'; show(null);
  P.x = +Q.get('x') || 300; G.cam.x = clamp(P.x - W / 2, 0, WORLD - W);
  if (Q.get('mor')) P.mor = +Q.get('mor');
  if (Q.get('souls')) P.souls = +Q.get('souls');
  if (Q.get('boss') && G.boss) { G.boss.awake = true; G.boss.state = 'idle'; $('bossbar').classList.remove('hidden'); }
  if (Q.get('touch')) $('touch').classList.add('on');
  if (Q.get('menu')) { G.state = 'menu'; show('menu'); }
  if (Q.get('settings')) { G.state = 'menu'; show('settings'); }
}

/* QA hooks (develop-web-game): deterministic step + state dump */
window.advanceTime = ms => { let n = Math.round(ms / 1000 / STEP); latchInputs(); while (n-- > 0) stepSim(STEP); draw(); };
window.render_game_to_text = () => JSON.stringify({
  state: G.state,
  player: { x: Math.round(P.x), y: Math.round(P.y), hp: P.hp, st: Math.round(P.st),
    mor: P.mor, souls: P.souls, flasks: P.flasks, dir: P.dir, onGround: P.onG,
    attacking: P.atkT !== undefined, atkKind: P.atkKind || null,
    charging: P.chargeT !== undefined, rolling: P.rollT !== undefined, dead: !!P.dead },
  enemies: G.enemies.filter(e => !e.dead).map(e => ({ type: e.type, x: Math.round(e.x), hp: e.hp, state: e.state })),
  boss: G.boss ? { hp: G.boss.hp, awake: G.boss.awake, dead: G.boss.dead, phase: G.boss.phase, state: G.boss.state } : null,
  woundedDone: G.wounded ? G.wounded.done : null,
  shrinesLit: shrines.map(s => s.lit),
  camX: Math.round(G.cam.x), time: +G.time.toFixed(2) });
window.WD = { get state() { return G.state; }, P, G,
  enemies: () => G.enemies, boss: () => G.boss,
  start: () => startGame(false),
  press: k => { G.pressed[k] = true; }, hold: (k, v) => { G.keys[k] = v; },
  touch: (k, v) => { G.touchK[k] = v; if (v) G.pressed[k] = true; },
  stick: v => { G.stickX = v; },
  hurt: d => hurtPlayer(d),
  teleport: x => { P.x = x; P.y = GY - 42; P.vy = 0; G.cam.x = clamp(x - W / 2, 0, WORLD - W); } };

startLoop();

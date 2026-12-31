// Characters v9 — baked frame-by-frame sprite sheets (assets/sprites/*,
// generated offline by tools/gen-sprites.py, own art) with the v4
// articulated figures kept as the never-blank fallback while a sheet
// loads or if it fails. Sheet runtime is at the bottom of this file.
// Hero ~56px tall: hood, shadowed face + glowing eyes, layered cloak with
// wave secondary motion, pauldron, sash, belt, boots, big shining sword.
// Guard stance: sword held UP in ready position (Martin's order).
// Poses interpolate with eased phase curves; anticipation/action/recovery
// beats per attack. Morality swaps cloak/eyes and adds horns or halo.
import { PAL, px, poly, linePx, dither, glowDither, clampN, hashN } from './pixel.js';

const easeOut = t => 1 - Math.pow(1 - t, 3);
const easeIn = t => t * t * t;
const easeIO = t => t < .5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
const mix = (a, b, t) => a + (b - a) * t;
const clamp01 = v => clampN(v, 0, 1);
// v7.2 perf: reused scratch points for robe hems / cloak (was fresh
// arrays of [x,y] pairs per actor per frame). Sequential use only.
const _pts = [];
function pts(n) { while (_pts.length < n) _pts.push([0, 0]); _pts.length = n; return _pts; }
function robePoly(g, x, topY, halfW, hemX, hemDx, hemN, hemY, amp, t, freq, phase, col) {
  const P = pts(hemN + 3);
  P[0][0] = x - halfW; P[0][1] = topY;
  P[1][0] = x + halfW; P[1][1] = topY;
  for (let i = 0; i <= hemN; i++) {
    const q = P[2 + (hemN - i)];
    q[0] = hemX + i * hemDx;
    q[1] = hemY - Math.abs(Math.sin(t * freq + i * phase)) * amp;
  }
  poly(g, P, col);
}

const _pose = {};
// v9: heroPose also selects the sprite-sheet animation (o.anim) and its
// one-shot progress (o.animP, 0..1; null for looping anims). o.mode keeps
// the legacy articulated-pose names so the fallback renderer is unchanged.
// Attack animP is mapped through the anim's anticipation/impact/recovery
// segment fractions (manifest seg), so sheet frames stay synced to the
// combat timings of the SNAPSHOT atkDef, whatever weapon is equipped.
export function heroPose(P, T) {
  const o = _pose;
  o.vx = P.vx; o.vy = P.vy; o.runPh = P.runPh; o.landT = P.landT;
  o.landV = P.landV || 0; o.hurt = P.hurt; o.block = !!P.block;
  o.healT = P.healT; o.deadT = P.deadT || 0; o.dir = P.dir || 1;
  o.rollP = 0; o.combo = 0; o.seg = null; o.p = 0; o.healP = 0;
  o.kind = null; o.anim = 'idle'; o.animP = null;
  const set = (mode, anim, animP = null) => {
    o.mode = mode; o.anim = anim; o.animP = animP; };
  if (P.dead) set('dead', 'death', clamp01((P.deadT || 0) / 1.35));
  else if (P.rollT !== undefined) {
    o.rollP = clamp01(P.rollT / T.rollTime); set('roll', 'roll', o.rollP); }
  else if (P.dashT !== undefined)
    set('run', 'dash', clamp01(P.dashT / 0.24));
  else if (P.atkT !== undefined) {
    const snap = P._atkDef;
    const a = snap ? { ant: snap.ant, act: snap.act, rec: snap.rec }
      : P.atkKind==='heavy'?T.heavy:P.atkKind==='air'?T.air
      :P.atkKind==='plunge'?T.plunge:T.atk[P.combo % T.atk.length];
    o.combo = P.combo; o.kind = P.atkKind || 'combo';
    o.seg = P.atkT < a.ant ? 'ant' : P.atkT < a.ant + a.act ? 'act' : 'rec';
    o.p = clamp01(o.seg === 'ant' ? P.atkT / a.ant
            : o.seg === 'act' ? (P.atkT - a.ant) / a.act
            : clamp01((P.atkT - a.ant - a.act) / a.rec));
    const anim = o.kind === 'heavy' ? 'heavy' : o.kind === 'air' ? 'air'
      : o.kind === 'plunge' ? 'plunge' : 'light' + ((P.combo % 4) + 1);
    const seg = SPRITE_MANIFEST.hero.anims[anim]?.seg || [0.28, 0.58];
    const animP = o.seg === 'ant' ? o.p * seg[0]
      : o.seg === 'act' ? seg[0] + o.p * (seg[1] - seg[0])
      : seg[1] + o.p * (1 - seg[1]);
    set('attack', anim, clamp01(animP));
  }
  else if (P.healT > 0) { o.healP = 1 - P.healT / 0.75;
    set('heal', 'heal', clamp01(o.healP)); }
  else if (P._staggerT > 0)
    set('hurt', 'stagger', clamp01(1 - P._staggerT / 0.8));
  else if (P._parryT > 0)
    set('block', P._parryGrade === 'perfect' ? 'parryPerfect' : 'parry',
        clamp01(1 - P._parryT / 0.42));
  else if (P.hurt > 0.10) set('hurt', 'hit', clamp01(1 - P.hurt / 0.25));
  else if (P._victoryT > 0 && P.onG)
    set('idle', 'victory', clamp01(1 - P._victoryT / 1.8));
  else if (P.block) set('block', 'block');
  else if (!P.onG && P.wall && Math.sign(P.vy) > 0 && P._wallJumpT > 0)
    set('jump', 'wallJump', clamp01(1 - P._wallJumpT / 0.28));
  else if (!P.onG && P.wall && P.vy > 0) set('fall', 'wallSlide');
  else if (P._wallJumpT > 0)
    set('jump', 'wallJump', clamp01(1 - P._wallJumpT / 0.28));
  else if (!P.onG) {
    if (P.vy < -500) set('jump', 'jumpStart',
      clamp01((-500 - P.vy) / 220 + 0.45));
    else if (P.vy < -60) set('jump', 'jumpRise',
      clamp01((-60 - P.vy) / 440));
    else if (P.vy <= 140) set('apex', 'jumpApex',
      clamp01((P.vy + 60) / 200));
    else set('fall', 'fall');
  }
  else if (P._landHeavyT > 0)
    set('idle', 'landHeavy', clamp01(1 - P._landHeavyT / 0.45));
  else if (P.landT > 0 && P.landV > 300)
    set('idle', 'land', clamp01(1 - P.landT / 0.16));
  else if (P._turnT > 0 || (P.vx * (P.dir || 1) < -55 && Math.abs(P.vx) > 55))
    set('run', 'turn', P._turnT > 0 ? clamp01(1 - P._turnT / 0.22) : 0.5);
  else if (P._runStartT > 0)
    set('run', 'runStart', clamp01(1 - P._runStartT / 0.26));
  else if (P._runStopT > 0)
    set('run', 'runStop', clamp01(1 - P._runStopT / 0.3));
  else if (Math.abs(P.vx) > 165) set('run', 'run');
  else if (Math.abs(P.vx) > 36) set('run', 'walk');
  else set('idle', 'idle');
  return o;
}

const _W = '#ffffff';
const PALETTES = {
  flash: { ink: _W, cloak: _W, cloakD: _W, cloakL: _W, hood: _W, armor: _W,
    armorD: _W, armorL: _W, sash: _W, skin: _W, hair: _W, eye: '#ff5040',
    gold: _W, boot: _W, leg: _W },
  devil: { ink: '#140a10', cloak: '#5a1622', cloakD: '#380d16', cloakL: '#7d2434',
    hood: '#2b1420', armor: '#4a3a44', armorD: '#2e222c', armorL: '#7a5f6e',
    sash: '#d82438', skin: '#caa27e', hair: '#e8e2da', eye: '#ff3040',
    gold: '#c49a3f', boot: '#241418', leg: '#2c1e26' },
  angel: { ink: '#1c1a24', cloak: '#e9e2cc', cloakD: '#b8ab8a', cloakL: '#fffaf0',
    hood: '#d8cdb0', armor: '#c9d4e2', armorD: '#7d92a8', armorL: '#f4f8ff',
    sash: '#c9a44a', skin: '#dcb08a', hair: '#ffffff', eye: '#7fd4ff',
    gold: '#e8c877', boot: '#4a3a28', leg: '#6a5f4a' },
  human: { ink: '#14101c', cloak: '#a8b0bc', cloakD: '#5d6675', cloakL: '#eef1f4',
    hood: '#333e4a', armor: '#7d8ea3', armorD: '#45536a', armorL: '#c3d2e2',
    sash: '#b01e2e', skin: '#d9a878', hair: '#f2f4f6', eye: '#ffb040',
    gold: '#e8c877', boot: '#241a12', leg: '#3c3542' },
};
function heroPalette(mor, flash) {
  return flash ? PALETTES.flash
    : mor < -25 ? PALETTES.devil : mor > 25 ? PALETTES.angel : PALETTES.human;
}

/* thick shaded limb: outline, body, top highlight */
function limb(g, x1, y1, x2, y2, w, c, cD, cL) {
  linePx(g, x1, y1, x2, y2, w + 2, cD || c);
  linePx(g, x1, y1, x2, y2, w, c);
  if (cL) linePx(g, x1, y1 - 1, x2, y2 - 1, Math.max(1, w - 4), cL);
}
function boot(g, x, y, dir, c, cD) { // x,y = ankle; toe forward
  px(g, x - 3, y - 5, 6, 6, c); px(g, x - 3, y - 5, 6, 2, cD);
  px(g, x + (dir > 0 ? 0 : -7), y - 2, 7, 3, c);
  px(g, x - 3, y + 1, 8, 1, cD);
}
// Weapon visual data mirrors progression.WEAPON_VISUALS (kept local so
// sprites.js stays import-light; registry tests cross-check the ids).
export const WEAPON_SPRITES = {
  longsword: { len: 43, width: 3.4, guard: 6, blade: '#aebfd2', edge: '#39424e', shine: '#f4f9ff', grip: '#3a2a1c', gem: '#e8c877', trail: '#cfe4ff', offhand: null },
  greatsword: { len: 56, width: 5.2, guard: 9, blade: '#c8d2de', edge: '#39424e', shine: '#ffffff', grip: '#241a30', gem: '#a678ff', trail: '#c4a6ff', offhand: null },
  none: { len: 10, width: 3, guard: 0, blade: '#c9a186', edge: '#6b4a34', shine: '#e8c9a8', grip: '#4a3423', gem: '#4a3423', trail: '#d8b48f', offhand: null, fists: true },
  daggers: { len: 27, width: 2.4, guard: 3.5, blade: '#d8c9c9', edge: '#4a2028', shine: '#fff0f0', grip: '#2c1418', gem: '#c81e1e', trail: '#ff8090', offhand: { len: 25, width: 2.2, angleOffset: -0.55 } },
};
const INFUSION_TINT = { frost: '#9fd4ff', ember: '#ff8a3a', holy: '#f0d48a', abyssal: '#b48ae0' };
const _weaponCache = new Map();
export function resolveWeaponSprite(weapon) {
  if (weapon && typeof weapon === 'object' && weapon.len) return weapon;
  const id = typeof weapon === 'string' ? weapon : weapon?.weaponId || weapon?.id;
  const inf = weapon && typeof weapon === 'object' ? weapon.infusion : null;
  const hi = weapon && typeof weapon === 'object' && (weapon.level || 0) >= 10;
  const key = (id || 'longsword') + '|' + (inf || '') + '|' + (hi ? 1 : 0);
  let base = _weaponCache.get(key);
  if (!base) {
    base = { ...(WEAPON_SPRITES[id] || WEAPON_SPRITES.longsword) };
    if (inf && INFUSION_TINT[inf]) { base.tint = INFUSION_TINT[inf]; base.trail = base.tint; }
    if (hi) base.gem = '#ffe9a8';
    _weaponCache.set(key, base);
  }
  return base;
}
function drawSword(g, hx, hy, dir, ang, len, mor, trail, vis) {
  const V = vis || WEAPON_SPRITES.longsword;
  const dx = Math.sin(ang) * dir, dy = -Math.cos(ang);
  const tipx = hx + dx * len, tipy = hy + dy * len;
  if (trail) { // arc smear: fan of translucent blade ghosts
    for (let i = 1; i <= 4; i++) {
      const a = ang - trail * i * 0.16, tx = hx + Math.sin(a) * dir * len, ty = hy - Math.cos(a) * len;
      g.globalAlpha = 0.20 - i * 0.04;
      poly(g, [[hx, hy], [tipx, tipy], [tx, ty]], V.tint || V.trail || (mor < -25 ? '#ff8090' : '#cfe4ff'));
    }
    g.globalAlpha = 1;
  }
  if (V.fists) { // unarmed: wrapped fist, no blade (audit4 #3)
    px(g, hx - 3, hy - 4, 8, 8, V.blade); px(g, hx - 3, hy - 4, 8, 2, V.grip);
    px(g, hx + dx * 6 - 2, hy + dy * 6 - 2, 5, 5, V.shine);
    return [hx + dx * 10, hy + dy * 10]; }
  const nx = -dy * dir, ny = dx * dir; // blade normal
  // blade: dark edge, steel body, bright fuller shine, tip
  const w2 = V.width || 3.4;
  poly(g, [[hx + nx * w2, hy + ny * w2], [tipx, tipy], [hx - nx * w2, hy - ny * w2]], V.edge);
  poly(g, [[hx + nx * w2 * 0.7, hy + ny * w2 * 0.7], [tipx - dx * 3, tipy - dy * 3], [hx - nx * w2 * 0.7, hy - ny * w2 * 0.7]], V.tint || V.blade);
  linePx(g, hx + nx * 0.7, hy + ny * 0.7, tipx - dx * 6, tipy - dy * 6, 2, V.shine);
  linePx(g, hx - nx * 1.2, hy - ny * 1.2, tipx - dx * 9, tipy - dy * 9, 1, V.edge);
  // crossguard + grip + pommel gem
  const gd = V.guard || 6;
  linePx(g, hx + nx * gd, hy + ny * gd, hx - nx * gd, hy - ny * gd, 3, '#8a6420');
  linePx(g, hx + nx * gd, hy + ny * gd, hx - nx * gd, hy - ny * gd, 1, '#e8c877');
  linePx(g, hx, hy, hx - dx * 7, hy - dy * 7, 3, V.grip);
  px(g, hx - dx * 9 - 2, hy - dy * 9 - 2, 4, 4, V.gem);
  return [tipx, tipy];
}

export function drawHeroArticulated(g, x, y, dir, pose, t, mor, flash, weapon) {
  if (typeof pose === 'string') pose = { mode: pose, vx: 0, vy: 0, runPh: 0,
    landT: 0, landV: 0, hurt: 0, block: false, healT: 0, deadT: 0 };
  const VIS = resolveWeaponSprite(weapon); // audit3 #20 distinct weapons
  const C = heroPalette(mor, flash);
  const X = dx => x + dir * dx;
  // ground shadow
  dither(g, x - 15, y - 2, 30, 4, 'rgba(20,24,36,.35)', 3);

  /* ---- pose parameters ---- */
  const breath = Math.sin(t * 2.3) * 1.1;
  let crouch = 0, lean = 0, headDrop = 0;
  let hand = [11, -36 + breath * 0.5], swordAng = 0.48 + Math.sin(t * 2.3) * 0.045, trail = 0;
  let footF = [9, 0], footB = [-9, 0], kneeF = 5, kneeB = 3, armB = [-8, -26];
  const wind = clampN(-pose.vx * dir / 262, -1, 1); // cloak wind: + = trailing

  if (pose.mode === 'idle') { crouch = 1 + breath * 0.5; lean = 1.5; }
  else if (pose.mode === 'run') {
    const ph = pose.runPh * Math.PI * 2, sp = clamp01(Math.abs(pose.vx) / 262);
    crouch = 2 + Math.abs(Math.sin(ph)) * 2; lean = 5 * sp;
    footF = [Math.sin(ph) * 14, -Math.max(0, Math.cos(ph)) * 8];
    footB = [Math.sin(ph + Math.PI) * 14, -Math.max(0, Math.cos(ph + Math.PI)) * 8];
    kneeF = 6 + Math.max(0, -Math.cos(ph)) * 5; kneeB = 6 + Math.max(0, Math.cos(ph)) * 5;
    hand = [10, -35 + Math.sin(ph * 2) * 1.6]; swordAng = 0.36 + Math.sin(ph) * 0.10;
    armB = [-9 + Math.sin(ph) * 6, -27 + Math.cos(ph) * 2];
  }
  else if (pose.mode === 'jump') { crouch = -1; lean = 3; footF = [8, -7]; footB = [-7, -3];
    kneeF = 8; kneeB = 6; hand = [11, -40]; swordAng = 0.82; armB = [-10, -34]; }
  else if (pose.mode === 'apex') { crouch = 1; lean = 2; footF = [9, -4]; footB = [-8, -2];
    hand = [11, -38]; swordAng = 0.55; armB = [-10, -30]; }
  else if (pose.mode === 'fall') { crouch = 2; lean = 4; footF = [10, -2]; footB = [-6, -9];
    kneeF = 7; kneeB = 9; hand = [12, -34]; swordAng = -0.18; armB = [-11, -38]; }
  else if (pose.mode === 'block') { crouch = 4; lean = 2; footF = [11, 0]; footB = [-11, 0];
    hand = [15, -34]; swordAng = 0.06; armB = [4, -30]; }
  else if (pose.mode === 'hurt') { crouch = 3; lean = -6; headDrop = 3;
    hand = [6, -28]; swordAng = -0.75; footF = [7, 0]; footB = [-12, 0]; armB = [-13, -24]; }
  else if (pose.mode === 'heal') {
    const p = Math.sin(clamp01(pose.healP) * Math.PI);
    crouch = 13 * p; lean = 3 * p; headDrop = 5 * p;
    footF = [10, 0]; footB = [-6, 0]; kneeF = 9; kneeB = 2;
    hand = [7, -30 - 6 * p]; swordAng = 2.9; // planted point-down
    armB = [2, -18];
    if (p > 0.15) glowDither(g, x, y - 30, 30, '255,205,110', 0.30 * p);
  }
  else if (pose.mode === 'attack') {
    const { combo, seg, p } = pose;
    // keyframes: [handX, handY, swordAng, lean, crouch] guard -> windup -> strike -> guard
    const guard = [11, -36, 0.48, 1.5, 1];
    // Per-kind keyframes (audit9 #21) + daggers 4th hit (#10).
    const keys = pose.kind === 'heavy'
      ? { wind: [-2, -52, -2.8, -7, 6], hit: [18, -22, 1.35, 12, 8] }
      : pose.kind === 'plunge'
      ? { wind: [10, -48, -0.4, 2, 0], hit: [14, -18, 2.95, 6, 2] }
      : pose.kind === 'air'
      ? { wind: [2, -44, -2.1, -3, 0], hit: [16, -32, 1.5, 8, 1] }
      : [
      { wind: [2, -46, -2.35, -4, 3], hit: [15, -30, 1.15, 7, 4] },
      { wind: [14, -24, 1.95, 5, 4], hit: [8, -44, -1.55, -2, 1] },
      { wind: [0, -36, -1.15, -5, 4], hit: [24, -34, 1.52, 10, 5] },
      { wind: [16, -20, 2.2, 6, 5], hit: [10, -46, -1.9, -3, 2] },
    ][combo % 4];
    let k;
    if (seg === 'ant') { const e = easeOut(p); k = keys.wind.map((v, i) => mix(guard[i], v, e)); }
    else if (seg === 'act') { const e = easeIn(p); k = keys.hit.map((v, i) => mix(keys.wind[i], v, e));
      trail = (combo === 1 ? -1 : 1) * (0.4 + p); }
    else { const e = easeIO(p); k = guard.map((v, i) => mix(keys.hit[i], v, e)); }
    hand = [k[0], k[1]]; swordAng = k[2]; lean = k[3]; crouch = k[4];
    footF = [11 + lean * 0.5, 0]; footB = [-11, 0]; kneeF = 6; kneeB = 3;
    armB = [-10 - lean, -28];
  }
  if (pose.landT > 0 && pose.mode !== 'attack') { // landing squash, volume preserved
    const s = clamp01(pose.landT / 0.16) * clamp01(pose.landV / 620);
    crouch += 6 * s; lean += 2 * s;
  }

  if (pose.mode === 'roll') return drawRoll(g, x, y, dir, pose.rollP, t, C, mor);
  if (pose.mode === 'dead') return drawDead(g, x, y, dir, pose.deadT, t, C, mor);

  const hipY = y - 27 + crouch, shY = y - 45 + crouch + breath * 0.4;
  const hipX = X(lean * 0.3), shX = X(lean);

  /* ---- cloak (behind): layered wave, folds, jagged hem ---- */
  const sway = Math.sin(t * 3.0) * 2 + wind * 13 + (pose.mode === 'fall' ? -6 : 0);
  const hemY = y - 4 - (pose.mode === 'fall' ? 12 : 0) - Math.max(0, -wind) * 4;
  const cloakPts = pts(9);
  cloakPts[0][0] = shX - dir * 3; cloakPts[0][1] = shY + 2;
  for (let i = 0; i <= 4; i++) {
    const f = i / 4;
    cloakPts[1 + i][0] = X(-10 - sway * f - Math.sin(t * 4.2 + i * 1.4) * 2.2 * f);
    cloakPts[1 + i][1] = mix(shY + 4, hemY, f) + (i % 2 ? 2 : 0);
  }
  cloakPts[6][0] = X(2); cloakPts[6][1] = hemY - 3;
  cloakPts[7][0] = X(6); cloakPts[7][1] = mix(shY, hemY, 0.55);
  cloakPts[8][0] = shX + dir * 5; cloakPts[8][1] = shY + 3;
  for (const q of cloakPts) { q[0] -= dir * 2; q[1] += 1; }
  poly(g, cloakPts, C.ink);
  for (const q of cloakPts) { q[0] += dir * 2; q[1] -= 1; }
  poly(g, cloakPts, C.cloakD);
  cloakPts.forEach((q, i) => { if (i) { q[0] += dir * 2; q[1] -= 1; } });
  poly(g, cloakPts, C.cloak);
  for (let i = 1; i <= 3; i++) { // fold lines
    const f = i / 4;
    linePx(g, shX - dir * 2, shY + 6, X(-6 - sway * f) + dir * 3, mix(shY + 6, hemY, f + 0.18), 1, C.cloakD);
  }
  linePx(g, shX - dir * 4, shY + 3, X(-10 - sway), hemY, 2, C.cloakL); // lit back edge

  /* ---- back arm + back leg (darker) ---- */
  limb(g, shX - dir * 2, shY + 4, X(armB[0]), y + armB[1] + crouch * 0.4, 5, C.armorD, C.ink);
  px(g, X(armB[0]) - 2, y + armB[1] + crouch * 0.4 - 2, 5, 5, C.skin);
  const leg = (foot, knee, dark) => {
    const fx = X(foot[0]), fy = y + foot[1];
    const kx = (hipX + fx) / 2 + dir * knee, ky = (hipY + fy) / 2 - 1;
    limb(g, hipX, hipY, kx, ky, 6, dark ? C.ink : C.leg, C.ink, null);
    limb(g, kx, ky, fx, fy - 3, 5, dark ? C.leg : C.armorD, C.ink, dark ? null : C.armorL);
    px(g, kx - 3, ky - 3, 6, 5, dark ? C.armorD : C.armorL); // knee cop
    boot(g, fx, fy - 1, dir, C.boot, C.ink);
  };
  leg(footB, kneeB, true);

  /* ---- torso: armor, sash, belt, tassets ---- */
  poly(g, [[shX - dir * 8, shY], [shX + dir * 8, shY + 1], [hipX + dir * 7, hipY + 2],
           [hipX - dir * 7, hipY + 2]], C.armorD);
  poly(g, [[shX - dir * 6, shY + 1], [shX + dir * 7, shY + 2], [hipX + dir * 6, hipY],
           [hipX - dir * 5, hipY]], C.armor);
  poly(g, [[shX - dir * 6, shY + 1], [shX + dir * 1, shY + 1], [hipX - dir * 1, hipY],
           [hipX - dir * 5, hipY]], C.armorL); // chest light
  linePx(g, shX + dir * 6, shY + 6, hipX - dir * 5, hipY - 2, 4, C.sash); // sash
  linePx(g, shX + dir * 6, shY + 3, hipX - dir * 5, hipY - 5, 1, C.gold);
  px(g, hipX - 8, hipY - 1, 16, 4, '#3a2a1c'); // belt
  px(g, hipX + dir * 2 - 2, hipY - 1, 5, 4, C.gold); px(g, hipX + dir * 2 - 1, hipY, 3, 2, '#8a6420');
  for (let i = -1; i <= 1; i++) // tassets
    poly(g, [[hipX + dir * i * 6 - 3, hipY + 3], [hipX + dir * i * 6 + 3, hipY + 3],
             [hipX + dir * i * 6 + 2, hipY + 10], [hipX + dir * i * 6 - 2, hipY + 10]],
         i === 0 ? C.armor : C.armorD);
  leg(footF, kneeF, false);

  /* ---- head: hood, shadow face, glowing eyes, hair, horns/halo ---- */
  const hx = shX + dir * 2, hy = shY - 7 + headDrop;
  if (mor > 18) { // halo
    const s = clamp01((mor - 18) / 70), hyy = hy - 13 + Math.sin(t * 2.4) * 1.4;
    for (let i = 0; i < 16; i++) { const a = i / 16 * Math.PI * 2;
      px(g, hx + Math.cos(a) * (8 + 3 * s), hyy + Math.sin(a) * 3, 2, 2, '#f0d48a'); }
    glowDither(g, hx, hyy, 14, '255,224,150', 0.25);
  }
  poly(g, [[hx - dir * 11, hy + 8], [hx - dir * 10, hy - 8], [hx - dir * 3, hy - 14],
           [hx + dir * 7, hy - 12], [hx + dir * 11, hy - 3], [hx + dir * 9, hy + 8],
           [hx, hy + 11]], C.ink);
  poly(g, [[hx - dir * 10, hy + 7], [hx - dir * 9, hy - 8], [hx - dir * 3, hy - 13],
           [hx + dir * 7, hy - 11], [hx + dir * 10, hy - 3], [hx + dir * 8, hy + 7],
           [hx, hy + 10]], C.hood); // hood mass, point trailing back
  poly(g, [[hx - dir * 9, hy - 7], [hx - dir * 3, hy - 13], [hx + dir * 6, hy - 11],
           [hx + dir * 4, hy - 9], [hx - dir * 4, hy - 9]], C.cloakL); // hood rim light
  px(g, hx - dir * 1, hy - 7, dir * 9, 14, '#100c16'); // shadowed face
  px(g, hx + dir * 2, hy - 1, 3, 2, C.eye); px(g, hx + dir * 7, hy - 1, 2, 2, C.eye); // glowing eyes
  glowDither(g, hx + dir * 4, hy, 7, mor < -25 ? '255,48,64' : '255,190,90', 0.35);
  // white hair strands escaping the hood
  linePx(g, hx + dir * 8, hy - 4, hx + dir * 10, hy + 7 + Math.sin(t * 3.4) * 1.5, 2, C.hair);
  linePx(g, hx - dir * 5, hy + 2, hx - dir * 8 - sway * 0.3, hy + 12, 2, C.hair);
  if (mor < -18) { // horns grow with darkness
    const s = clamp01((-mor - 18) / 70), hl = 5 + 8 * s;
    for (const sgn of [1, -1]) {
      const bx = hx + dir * sgn * 3, by = hy - 10;
      poly(g, [[bx - 2, by + 2], [bx + dir * (2 + hl * 0.5), by - hl], [bx + 3, by + 2]], '#d8cbb2');
      poly(g, [[bx, by], [bx + dir * (2 + hl * 0.5), by - hl], [bx + 2, by]], '#8a7a5e');
    }
  }
  // scarf / cloak clasp
  px(g, shX - 7, shY - 2, 14, 4, C.cloakD); px(g, shX + dir * 3 - 2, shY - 2, 4, 4, C.gold);

  /* ---- front pauldron + arm + sword (guard: blade UP) ---- */
  const handX = X(hand[0]), handY = y + hand[1] + crouch * 0.35;
  const elbX = (shX + handX) / 2 + dir * 2, elbY = (shY + handY) / 2 + 6;
  limb(g, shX + dir * 4, shY + 3, elbX, elbY, 6, C.armor, C.ink, C.armorL);
  limb(g, elbX, elbY, handX, handY, 5, C.armorD, C.ink);
  for (let i = 0; i < 3; i++) // layered pauldron lames
    px(g, shX + dir * 1 - 6 + i, shY - 3 + i * 4, 13 - i * 2, 4, i ? C.armor : C.armorL);
  px(g, shX + dir * 5, shY - 4, 3, 3, C.gold); // pauldron rivet
  drawSword(g, handX, handY, dir, swordAng, VIS.len, mor, trail, VIS);
  if (VIS.offhand) { // twin daggers: second blade in the back hand
    const bx = X(armB[0]), by = y + armB[1] + crouch * 0.4;
    drawSword(g, bx, by, dir, swordAng + VIS.offhand.angleOffset,
      VIS.offhand.len, mor, trail ? -trail : 0,
      { ...VIS, width: VIS.offhand.width, offhand: null });
  }
  px(g, handX - 3, handY - 3, 6, 6, C.skin); px(g, handX - 3, handY - 3, 6, 2, C.armorD); // gauntlet hand
  if (pose.mode === 'heal') { // flask raised
    const fx = X(6), fy = y - 40 + crouch;
    px(g, fx - 3, fy, 6, 8, '#7d1420'); px(g, fx - 1, fy - 3, 3, 3, C.gold);
    px(g, fx - 2, fy + 2, 2, 4, '#e0485a');
  }
  if (pose.mode === 'block') { // deflect shimmer on the blade line
    g.globalAlpha = 0.35 + 0.2 * Math.sin(t * 9);
    linePx(g, handX + dir * 4, handY - 26, handX + dir * 4, handY + 14, 2, '#cfe4ff');
    g.globalAlpha = 1;
  }
}

function drawRoll(g, x, y, dir, p, t, C, mor) {
  const cx = x, cy = y - 15, r = 15;
  g.save(); g.translate(cx, cy); g.rotate(dir * p * Math.PI * 2);
  // tucked ball: cloak wrap, hood, sash flash, sword tucked along body
  for (let yy = -r; yy < r; yy += 2) { const w = Math.sqrt(r * r - yy * yy);
    px(g, -w, yy, w * 2, 2, yy > 2 ? C.cloakD : C.cloak); }
  for (let yy = -r; yy < r; yy += 2) { const w = Math.sqrt(r * r - yy * yy);
    px(g, -w, yy, 3, 2, C.ink); px(g, w - 3, yy, 3, 2, C.ink); }
  dither(g, -r + 4, 4, r * 2 - 8, r - 6, C.cloakD, 3);
  linePx(g, -r + 3, 6, r - 3, -8, 5, C.sash);
  px(g, dir * 4, -11, 10, 10, C.hood); px(g, dir * 9, -6, 3, 2, C.eye); // hood + eye
  linePx(g, -dir * 12, 8, dir * 13, -12, 3, '#aebfd2'); // tucked blade
  linePx(g, -dir * 12, 8, dir * 13, -12, 1, '#f4f9ff');
  px(g, -8, 8, 7, 6, C.boot); px(g, 4, 10, 7, 6, C.boot);
  g.restore();
}

function drawDead(g, x, y, dir, deadT, t, C, mor) {
  const fall = easeIO(clamp01(deadT / 0.7)); // crumple, then dissolve into souls
  const dissolve = clamp01((deadT - 0.8) / 0.9);
  g.globalAlpha = 1 - dissolve * 0.75;
  const ly = y - 4, spread = fall;
  poly(g, [[x - dir * 26 * spread, ly], [x - dir * 10, ly - 14 + 8 * fall],
           [x + dir * 8, ly - 10 + 6 * fall], [x + dir * 24 * spread, ly]], C.cloakD);
  poly(g, [[x - dir * 20 * spread, ly - 2], [x, ly - 13 + 8 * fall], [x + dir * 18 * spread, ly - 2]], C.cloak);
  px(g, x + dir * 16 * spread - 6, ly - 9 + 5 * fall, 12, 9, C.hood); // fallen hood
  px(g, x + dir * 20 * spread, ly - 5 + 5 * fall, 3, 2, C.eye);
  linePx(g, x - dir * 6, ly - 6, x + dir * 14 * spread, ly - 3, 5, C.sash);
  drawSword(g, x + dir * 30, ly - 2, dir, 1.45, 34, mor, 0); // dropped blade
  g.globalAlpha = 1;
  for (let i = 0; i < 14; i++) { // soul motes rising
    const h1 = hashN(i * 7 + 1), h2 = hashN(i * 13 + 5);
    const rise = ((t * 0.35 + h2) % 1) * 46;
    g.globalAlpha = (0.25 + dissolve) * (1 - rise / 46);
    px(g, x + (h1 - 0.5) * 44 + Math.sin(t * 2 + i) * 3, ly - 6 - rise, 2, 2,
       mor < -25 ? '#ff8090' : '#ffe9a8');
  }
  g.globalAlpha = 1;
}

/* ---------------- enemies ---------------- */
export function drawEnemySpriteArticulated(g, type, x, y, dir, t, flash, e) {
  const st = e ? e.state : 'idle', stT = e ? e.st : 0;
  const X = dx => x + dir * dx;
  dither(g, x - 14, y - 2, 28, 4, 'rgba(20,24,36,.35)', 3);
  const F = c => flash ? '#ffffff' : c;

  if (type === 'husk') {
    const bob = Math.sin(t * 5 + x * 0.01) * 1.4;
    const wind = st === 'windup', act = st === 'active', rec = st === 'recover';
    const lean = wind ? -4 : act ? 9 : rec ? 5 : 3;
    const hipY = y - 25 + bob, shY = y - 42 + bob, shX = X(lean);
    // tattered cloak
    poly(g, [[shX, shY], [X(-13), y - 6], [X(-7), y - 12], [X(-2), y - 5], [X(3), shY + 12]], F('#4a3f30'));
    // legs shambling
    const ph = t * 6 + x;
    limb(g, x, hipY, X(8 + Math.sin(ph) * 4), y - 2, 6, F('#3a3228'), F('#17131f'));
    limb(g, x, hipY, X(-8 + Math.sin(ph + 3) * 4), y - 2, 6, F('#2e2820'), F('#17131f'));
    // torso ribs + rusted armor
    poly(g, [[shX - 8, shY], [shX + 8, shY], [x + 6, hipY], [x - 6, hipY]], F('#6b5a4a'));
    for (let i = 0; i < 3; i++) linePx(g, shX - 6, shY + 6 + i * 5, shX + 6, shY + 6 + i * 5, 2, F('#cfc8b4'));
    // skull head, glowing eyes
    const hx = shX + dir * 3, hy = shY - 8;
    px(g, hx - 6, hy - 7, 12, 13, F('#cfc8b4')); px(g, hx - 6, hy - 7, 12, 3, F('#e8e2cc'));
    px(g, hx + dir * 1, hy - 2, 3, 3, '#ff4030'); px(g, hx - dir * 4, hy - 2, 2, 3, '#ff4030');
    px(g, hx - 4, hy + 4, 8, 2, F('#9a927c')); // jaw teeth
    for (let i = 0; i < 4; i++) px(g, hx - 4 + i * 2, hy + 4, 1, 3, F('#17131f'));
    linePx(g, hx - 5, hy - 8, hx - 9, hy + 4, 2, F('#8a8272')); // lank hair
    // sword arm: telegraph raise + glint, slash arc, slump
    const ang = wind ? mix(0.6, -2.3, easeOut(clamp01(stT / 0.55)))
              : act ? mix(-2.3, 1.25, easeIn(clamp01(stT / 0.14)))
              : rec ? 1.0 : 0.55 + Math.sin(t * 5) * 0.1;
    const handX = X(wind ? 4 : act ? 14 : 10), handY = shY + (wind ? -6 : 8);
    limb(g, shX + dir * 4, shY + 3, handX, handY, 5, F('#9a927c'), F('#17131f'));
    drawSword(g, handX, handY, dir, ang, 32, -60, act ? 1.2 : 0);
    if (wind) { const gl = 0.5 + 0.5 * Math.sin(t * 26); // telegraph glint
      glowDither(g, handX + Math.sin(ang) * dir * 30, handY - Math.cos(ang) * 30, 10, '255,64,48', 0.5 * gl); }
  }
  else if (type === 'cultist') {
    const bob = Math.sin(t * 2.6 + x * 0.01) * 1.8;
    const wind = st === 'windup', rec = st === 'recover';
    const charge = wind ? clamp01(stT / 0.8) : 0;
    // robe with wavy hem
    robePoly(g, x, y - 44 + bob, 9, x - 15, 6, 5, y - 2, 4, t, 3, 1.7, F('#33234f'));
    poly(g, [[x - 9, y - 44 + bob], [x - 2, y - 44 + bob], [x - 6, y - 4], [x - 14, y - 4]], F('#4a3570'));
    linePx(g, x, y - 40 + bob, x, y - 8, 2, F('#e8c877')); // gold trim
    // hood + mask
    const hy = y - 50 + bob;
    poly(g, [[x - 9, hy + 8], [x - 7, hy - 6], [x, hy - 12], [x + 7, hy - 6], [x + 9, hy + 8]], F('#201536'));
    px(g, x - 5, hy - 5, 10, 11, F('#e8ddc8')); // pale mask
    px(g, x + dir * 1, hy - 1, 3, 2, '#b060ff'); px(g, x - dir * 4, hy - 1, 2, 2, '#b060ff');
    px(g, x - 1, hy + 3, 2, 4, F('#8a7a5e'));
    // staff + charging orb
    const sx = X(16), topY = y - 62 + bob - charge * 6;
    linePx(g, sx, y - 2, sx, topY + 6, 3, F('#3a2a1c'));
    limb(g, X(6), y - 38 + bob, sx, y - 30 + bob, 5, F('#4a3570'), F('#17131f'));
    const orbR = 5 + charge * 7 + Math.sin(t * 6) * 1.2;
    glowDither(g, sx, topY, orbR * 2.4, '176,96,255', 0.35 + charge * 0.45);
    px(g, sx - orbR / 2, topY - orbR / 2, orbR, orbR, rec ? '#5a4a7a' : '#c99aff');
    px(g, sx - 2, topY - 2, 4, 4, '#ffffff');
    if (wind) for (let i = 0; i < 5; i++) { const a = t * 7 + i * 1.26; // spiralling charge
      px(g, sx + Math.cos(a) * (10 + charge * 8), topY + Math.sin(a) * 8, 2, 2, '#c99aff'); }
  }
  else if (type === 'acolyte') { // cathedral sun-priest: mitre, white-gold robe, sun staff
    const bob = Math.sin(t * 2.8 + x * 0.01) * 1.5, wind = st === 'windup', charge = wind ? clamp01(stT / 0.8) : 0;
    robePoly(g, x, y - 45 + bob, 10, x - 15, 6, 5, y - 2, 4, t, 3, 1.6, F('#ddd2b8'));
    poly(g, [[x-10,y-45+bob],[x-2,y-45+bob],[x-6,y-4],[x-15,y-4]], F('#b8ab8a'));
    linePx(g,x,y-42+bob,x,y-8,3,F('#c49a3f')); px(g,x-7,y-30+bob,14,4,F('#8a6420'));
    const hy=y-52+bob;
    poly(g,[[x-8,hy+8],[x-6,hy-16],[x,hy-24],[x+6,hy-16],[x+8,hy+8]],F('#f0e6cc'));
    px(g,x-2,hy-20,4,18,F('#c49a3f')); px(g,x-6,hy-13,12,3,F('#c49a3f'));
    px(g,x-5,hy-3,10,10,F('#caa27e')); px(g,x+dir*1,hy+1,3,2,'#f59a3c'); px(g,x-dir*4,hy+1,2,2,'#f59a3c');
    const sx=X(17), topY=y-70+bob-charge*5;
    linePx(g,sx,y-2,sx,topY+8,3,F('#6b4e30'));
    limb(g,X(7),y-39+bob,sx,y-31+bob,5,F('#ddd2b8'),F('#8a7a5e'));
    glowDither(g,sx,topY,20+charge*18,'255,205,110',.4+charge*.4);
    for(let i=0;i<8;i++){const a=i*Math.PI/4+t*.8;
      linePx(g,sx+Math.cos(a)*6,topY+Math.sin(a)*6,sx+Math.cos(a)*(11+charge*5),topY+Math.sin(a)*(11+charge*5),2,F('#e8c877'))}
    px(g,sx-4,topY-4,8,8,F('#ffe9a8')); px(g,sx-2,topY-2,4,4,'#ffffff');
  }
  else if (type === 'thorn') { // crimson forest brute: bark hide, antlers, vine club
    const wind=st==='windup',act=st==='active',stag=st==='stagger';
    const bob=Math.sin(t*2.2+x*.01)*1.3,lean=wind?-7:act?10:stag?-5:3;
    const hipY=y-30+bob,shY=y-52+bob,shX=X(lean);
    limb(g,x,hipY,X(14),y-3,11,F('#3d241c'),F('#170d10'),F('#5d3a2c'));
    limb(g,x,hipY,X(-14),y-3,11,F('#2c1814'),F('#170d10'));
    poly(g,[[shX-17,shY],[shX+17,shY],[x+12,hipY+2],[x-12,hipY+2]],F('#4a2c24'));
    poly(g,[[shX-17,shY],[shX,shY],[x-2,hipY],[x-12,hipY+2]],F('#6b4234'));
    for(let i=0;i<7;i++) linePx(g,shX-14+i*5,shY+4,shX-10+i*4,hipY,2,F('#241014'));
    for(let i=0;i<6;i++) px(g,shX-13+i*5,shY+8+(i%3)*8,4,4,F('#7d2434'));
    const hx=shX+dir*3,hy=shY-10;
    px(g,hx-8,hy-8,16,15,F('#5d4034')); px(g,hx-8,hy-8,16,4,F('#7d5a48'));
    px(g,hx-6,hy+1,12,5,F('#170d10')); px(g,hx+dir*1,hy+2,3,3,'#ff5040'); px(g,hx-dir*5,hy+2,2,3,'#ff5040');
    for(const sgn of [1,-1]){ // branching antlers
      linePx(g,hx+sgn*6,hy-7,hx+sgn*15,hy-22,4,F('#b8ab90'));
      linePx(g,hx+sgn*11,hy-15,hx+sgn*18,hy-18,3,F('#b8ab90'));
      linePx(g,hx+sgn*13,hy-19,hx+sgn*14,hy-27,2,F('#cfc8b4'));}
    const ang=wind?mix(.5,-2.7,easeOut(clamp01(stT/.85))):act?1.3:stag?.9:.55;
    const handX=X(wind?4:18),handY=shY+(wind?-12:12);
    limb(g,shX+dir*12,shY+5,handX,handY,9,F('#4a2c24'),F('#170d10'));
    const tx=handX+Math.sin(ang)*dir*42,ty=handY-Math.cos(ang)*42;
    linePx(g,handX,handY,tx,ty,7,F('#33181c')); linePx(g,handX,handY,tx,ty,3,F('#5d3430'));
    for(let i=1;i<=4;i++){const f=i/4,cx=handX+(tx-handX)*f,cy=handY+(ty-handY)*f;
      poly(g,[[cx-3,cy],[cx+dir*8,cy-7],[cx+3,cy+3]],F('#cfc8b4'))}
    if(wind) glowDither(g,tx,ty,12,'255,80,64',.45+.3*Math.sin(t*22));
  }
  else if (type === 'ember') { // ashen furnace knight: charred plate, glowing chest, hammer
    const wind=st==='windup',act=st==='active',stag=st==='stagger';
    const bob=Math.sin(t*2.5+x*.01)*1.2,lean=wind?-7:act?10:stag?-5:3;
    const hipY=y-30+bob,shY=y-52+bob,shX=X(lean);
    limb(g,x,hipY,X(14),y-3,11,F('#33241e'),F('#140d0b'),F('#5d4034'));
    limb(g,x,hipY,X(-14),y-3,11,F('#241612'),F('#140d0b'));
    boot(g,X(14),y-2,dir,F('#1c1210'),F('#140d0b')); boot(g,X(-14),y-2,dir,F('#1c1210'),F('#140d0b'));
    poly(g,[[shX-17,shY],[shX+17,shY],[x+12,hipY+2],[x-12,hipY+2]],F('#4a342c'));
    poly(g,[[shX-17,shY],[shX,shY],[x-2,hipY],[x-12,hipY+2]],F('#6b4c3c'));
    glowDither(g,shX,shY+15,17,'255,120,40',.5+.25*Math.sin(t*5));
    px(g,shX-6,shY+9,12,13,F('#2c1810'));
    for(let i=0;i<3;i++) px(g,shX-4,shY+11+i*4,8,2,F('#ffb066'));
    linePx(g,shX-14,shY+6,shX-4,hipY-2,2,F('#ff7a30')); linePx(g,shX+13,shY+8,shX+5,hipY,2,F('#ff7a30'));
    const hx=shX+dir*3,hy=shY-10;
    px(g,hx-8,hy-8,16,15,F('#5d4034')); px(g,hx-8,hy-8,16,4,F('#7d5a48'));
    px(g,hx-9,hy-13,18,6,F('#33241e')); // chimney helm
    px(g,hx-6,hy+1,12,5,F('#140d0b')); px(g,hx+dir*1,hy+2,3,3,'#ffb066'); px(g,hx-dir*5,hy+2,2,3,'#ffb066');
    const ang=wind?mix(.5,-2.7,easeOut(clamp01(stT/.85))):act?1.3:stag?.9:.55;
    const handX=X(wind?4:18),handY=shY+(wind?-12:12);
    limb(g,shX+dir*12,shY+5,handX,handY,9,F('#4a342c'),F('#140d0b'));
    const tx=handX+Math.sin(ang)*dir*40,ty=handY-Math.cos(ang)*40;
    linePx(g,handX,handY,tx,ty,5,F('#3a2c20'));
    px(g,tx-11,ty-8,22,16,F('#33241e')); px(g,tx-11,ty-8,22,4,F('#6b4c3c'));
    px(g,tx-3,ty-3,6,6,F('#ffb066')); glowDither(g,tx,ty,15,'255,130,50',wind?.65:.3);
  }
  else if (type === 'shade') { // abyss shade: split mask, void cloak, crystal claws
    const wind=st==='windup',act=st==='active',stag=st==='stagger';
    const bob=Math.sin(t*3.6+x*.02)*2.6,cy=y-26+bob,flap=Math.sin(t*(act?16:8))*(act?10:7);
    glowDither(g,x,cy,34,'140,90,255',wind?.4:.22);
    poly(g,[[x,cy-8],[X(-32),cy-20-flap],[X(-22),cy-2],[X(-32),cy+5],[x-dir*4,cy+7]],F('#170d29'));
    poly(g,[[x,cy-8],[X(-25),cy-15-flap],[X(-16),cy]],F('#3d2666'));
    robePoly(g, x, cy - 14, 11, x - 13, 6.5, 4, cy + 28, 8, t, 5.4, 1.9, F('#1d1233'));
    poly(g,[[x-11,cy-14],[x-2,cy-14],[x-6,cy+22],[x-13,cy+18]],F('#3d2666'));
    for(let i=0;i<4;i++)px(g,x-8+i*5,cy+2+(i%2)*8,3,3,F('#a678ff'));
    const hy=cy-21;
    poly(g,[[x-10,hy+9],[x-7,hy-8],[x,hy-15],[x+7,hy-8],[x+10,hy+9]],F('#0d0716'));
    px(g,x-6,hy-5,6,11,F('#e9dcff')); px(g,x,hy-5,6,11,F('#241638')); // split mask
    px(g,x+dir*1,hy,3,3,'#c4a6ff'); px(g,x-dir*4,hy,2,3,'#7fd4ff');
    px(g,x-1,hy+4,2,5,F('#a678ff'));
    const ang=wind?mix(.6,-2.2,easeOut(clamp01(stT/.6))):act?1.25:.6;
    const handX=X(act?17:11),handY=cy+(wind?-9:4);
    limb(g,X(6),cy-8,handX,handY,4,F('#3d2666'),F('#0d0716'));
    for(let i=-1;i<=1;i++){const tx=handX+Math.sin(ang+i*.22)*dir*30,ty=handY-Math.cos(ang+i*.22)*30;
      linePx(g,handX,handY,tx,ty,3,F('#a678ff')); px(g,tx-2,ty-2,4,4,F('#e9dcff'))}
    if(stag)for(let i=0;i<3;i++)px(g,x-10+i*9,hy-17+Math.sin(t*9+i*2.1)*2,3,3,'#e9dcff');
  }
  else if (type === 'dummy') { // training dummy: straw man on a post, wobbles when hit
    const wob = e && e.hurt > 0 ? Math.sin(t * 42) * 3 * e.hurt : Math.sin(t * 1.8) * .6;
    px(g,x-3,y-46,7,46,F('#4c3b2e')); px(g,x-3,y-46,2,46,F('#8a6a42'));
    px(g,x-22,y-4,44,5,F('#3a2c20')); px(g,x-22,y-4,44,2,F('#eef4fc'));
    linePx(g,x-24+wob,y-38,x+24+wob,y-38,6,F('#6b4e30')); // crossbar arms
    poly(g,[[x-13+wob,y-44],[x+13+wob,y-44],[x+10,y-12],[x-10,y-12]],F('#a8894f'));
    poly(g,[[x-13+wob,y-44],[x+wob,y-44],[x-2,y-12],[x-10,y-12]],F('#c9a85e'));
    for(let i=0;i<5;i++)linePx(g,x-11+wob,y-40+i*6,x+11+wob,y-36+i*6,2,F('#7d6234'));
    px(g,x-13+wob,y-30,26,5,F('#7d1420')); px(g,x-2+wob,y-44,5,32,F('#7d1420')); // target cross
    px(g,x-8+wob,y-62,16,17,F('#c9a85e')); px(g,x-8+wob,y-62,16,4,F('#e2c98a'));
    px(g,x-4+wob,y-54,3,3,F('#241a12')); px(g,x+3+wob,y-54,3,3,F('#241a12'));
    linePx(g,x-4+wob,y-48,x+5+wob,y-49,2,F('#7d6234'));
    for(let i=0;i<7;i++)linePx(g,x-8+i*3+wob,y-62,x-11+i*4+wob,y-70-hashN(i*7)*5,2,F('#d8ba72'));
    if(e&&e.hurt>0)for(let i=0;i<6;i++)
      px(g,x-16+hashN(i*11+t)*32,y-52+hashN(i*5)*30,3,2,'#e2c98a');
  }
  else if (type === 'shieldbearer') { // tower-shield knight: the shield IS the read
    const wind = st === 'windup', act = st === 'active', stag = st === 'stagger';
    const bob = Math.sin(t * 2.6 + x * 0.01) * 1.1;
    const lean = wind ? -5 : act ? 11 : stag ? -7 : 2;
    const hipY = y - 27 + bob, shY = y - 47 + bob, shX = X(lean);
    // tattered crimson cape behind
    poly(g, [[shX - dir * 8, shY], [X(-24), y - 5], [X(-15), y - 11],
             [X(-7), y - 4], [X(2), shY + 16]], F('#5d1622'));
    poly(g, [[shX - dir * 8, shY], [X(-17), y - 8], [X(-4), shY + 14]], F('#7d2434'));
    // armored legs, braced stance
    limb(g, x, hipY, X(13), y - 3, 9, F('#3c4454'), F('#141a24'), F('#5d6a80'));
    limb(g, x, hipY, X(-12), y - 3, 9, F('#2c3342'), F('#141a24'));
    boot(g, X(13), y - 2, dir, F('#1c222e'), F('#0e121a'));
    boot(g, X(-12), y - 2, dir, F('#1c222e'), F('#0e121a'));
    // cuirass with gold trim
    poly(g, [[shX - 13, shY], [shX + 13, shY], [x + 10, hipY + 2], [x - 10, hipY + 2]], F('#4a5468'));
    poly(g, [[shX - 13, shY], [shX, shY], [x - 2, hipY], [x - 10, hipY + 2]], F('#66738a'));
    linePx(g, shX - 11, shY + 5, shX + 11, shY + 5, 2, F('#c49a3f'));
    px(g, x - 11, hipY - 2, 22, 5, F('#241a12')); px(g, x - 3, hipY - 2, 6, 5, F('#e8c877'));
    // great helm + crimson plume, glowing slit eyes
    const hx = shX + dir * 2, hy = shY - 9 + (stag ? 4 : 0);
    px(g, hx - 8, hy - 9, 16, 17, F('#57637a')); px(g, hx - 8, hy - 9, 16, 4, F('#8a97ae'));
    px(g, hx - 8, hy + 3, 16, 3, F('#2c3342'));
    px(g, hx + dir * 1, hy - 1, 4, 3, '#ffb040'); px(g, hx - dir * 5, hy - 1, 3, 3, '#ffb040');
    for (let i = 0; i < 5; i++)
      linePx(g, hx - dir * i * 2, hy - 9, hx - dir * (10 + i * 3),
             hy - 16 - i * 2 + Math.sin(t * 6 + i) * 2, 3, F(i % 2 ? '#7d2434' : '#a02030'));
    // spear arm couched behind the shield, tip past its edge
    const spearY = shY + (wind ? 2 : 10);
    limb(g, shX + dir * 8, shY + 6, X(16), spearY + 4, 7, F('#4a5468'), F('#141a24'));
    linePx(g, X(-4), spearY + 12, X(act ? 44 : 38), spearY - 2, 4, F('#3a2c1c'));
    poly(g, [[X(act ? 44 : 38), spearY - 5], [X(act ? 54 : 48), spearY - 1],
             [X(act ? 44 : 38), spearY + 3]], F('#d7e2f0'));
    // TOWER SHIELD: tall, gold-rimmed, cross emblem; drops when guard-broken
    const drop = stag ? 13 : wind ? -3 : 0;
    const sx0 = X(9), sx1 = X(27), sy0 = y - 56 + bob + drop, sy1 = y - 4 + drop * 0.4;
    const lo = Math.min(sx0, sx1), hi = Math.max(sx0, sx1);
    poly(g, [[lo, sy0], [hi, sy0], [hi, sy1 - 8], [(lo + hi) / 2, sy1], [lo, sy1 - 8]], F('#2c3342'));
    poly(g, [[lo + 2, sy0 + 2], [hi - 2, sy0 + 2], [hi - 2, sy1 - 9],
             [(lo + hi) / 2, sy1 - 3], [lo + 2, sy1 - 9]], F('#4a5468'));
    poly(g, [[lo + 2, sy0 + 2], [(lo + hi) / 2, sy0 + 2], [(lo + hi) / 2, sy1 - 3],
             [lo + 2, sy1 - 9]], F('#5d6a80'));
    linePx(g, lo + 1, sy0 + 1, hi - 1, sy0 + 1, 3, F('#e8c877')); // gold rim
    linePx(g, lo + 1, sy0, lo + 1, sy1 - 8, 2, F('#c49a3f'));
    linePx(g, hi - 1, sy0, hi - 1, sy1 - 8, 2, F('#c49a3f'));
    const cx = (lo + hi) / 2; // gothic cross emblem + boss
    px(g, cx - 2, sy0 + 8, 4, 30, F('#e8c877'));
    px(g, cx - 7, sy0 + 16, 14, 4, F('#e8c877'));
    px(g, cx - 3, sy0 + 15, 6, 6, F('#7d1420')); px(g, cx - 1, sy0 + 17, 2, 2, '#ff8090');
    for (const [rx, ry] of [[3, 5], [15, 5], [3, 42], [15, 42]])
      px(g, lo + rx, sy0 + ry, 2, 2, F('#d7e2f0')); // rivets
    const guard = e && e.guard !== undefined ? e.guard : 100;
    if (guard < 65) { // dents + cracks as guard posture falls
      linePx(g, lo + 4, sy0 + 12, cx, sy0 + 24, 2, F('#141a24'));
      linePx(g, hi - 4, sy0 + 30, cx + 2, sy0 + 40, 2, F('#141a24')); }
    if (guard < 35) linePx(g, lo + 3, sy0 + 34, hi - 3, sy0 + 20, 2, F('#0e121a'));
    if (wind) glowDither(g, cx, sy0 + 18, 16, '255,176,64', 0.35 + 0.3 * Math.sin(t * 24));
    if (stag) for (let i = 0; i < 3; i++)
      px(g, hx - 10 + i * 9, hy - 18 + Math.sin(t * 9 + i * 2.1) * 2, 3, 3, '#ffe9a8');
  }
  else if (type === 'brute') {
    const wind = st === 'windup', act = st === 'active', stag = st === 'stagger';
    const bob = Math.sin(t * 2.4 + x * 0.01) * 1.2, lean = wind ? -7 : act ? 10 : stag ? -5 : 3;
    const hipY = y - 30 + bob, shY = y - 52 + bob, shX = X(lean);
    poly(g, [[shX - dir*10, shY], [X(-26), y - 4], [X(-8), y - 10], [X(6), shY + 18]], F('#2c2438'));
    limb(g, x, hipY, X(14), y - 3, 11, F('#3a3049'), F('#17131f'), F('#5a4a6e'));
    limb(g, x, hipY, X(-14), y - 3, 11, F('#2c2438'), F('#17131f'));
    boot(g, X(14), y - 2, dir, F('#241a30'), F('#17131f'));
    boot(g, X(-14), y - 2, dir, F('#241a30'), F('#17131f'));
    poly(g, [[shX - 17, shY], [shX + 17, shY], [x + 12, hipY + 2], [x - 12, hipY + 2]], F('#55466a'));
    poly(g, [[shX - 17, shY], [shX, shY], [x - 2, hipY], [x - 12, hipY + 2]], F('#77688f'));
    for (let i = 0; i < 3; i++) px(g, shX - 13, shY + 8 + i * 7, 26, 2, F('#2c2438'));
    px(g, x - 13, hipY - 2, 26, 5, F('#241a30')); px(g, x - 3, hipY - 2, 6, 5, F('#c49a3f'));
    const hx = shX + dir * 3, hy = shY - 10;
    px(g, hx - 8, hy - 8, 16, 15, F('#6e5f4c')); px(g, hx - 8, hy - 8, 16, 4, F('#9a8870'));
    px(g, hx - 6, hy + 1, 12, 5, F('#17131f'));
    px(g, hx + dir * 1, hy + 2, 3, 3, '#ffb040'); px(g, hx - dir * 5, hy + 2, 2, 3, '#ffb040');
    poly(g, [[hx - 8, hy - 6], [hx - 15, hy - 16], [hx - 5, hy - 2]], F('#b8ab90'));
    poly(g, [[hx + 8, hy - 6], [hx + 15, hy - 16], [hx + 5, hy - 2]], F('#b8ab90'));
    const ang = wind ? mix(0.5, -2.7, easeOut(clamp01(stT / 0.85)))
              : act ? 1.3 : stag ? 0.9 : 0.55 + Math.sin(t * 2.4) * 0.08;
    const handX = X(wind ? 4 : 18), handY = shY + (wind ? -12 : 12);
    limb(g, shX + dir * 12, shY + 5, handX, handY, 9, F('#55466a'), F('#17131f'));
    drawSword(g, handX, handY, dir, ang, 46, -70, act ? 1.3 : 0);
    if (wind) glowDither(g, handX + Math.sin(ang) * dir * 44, handY - Math.cos(ang) * 44,
                         12, '255,176,64', 0.4 + 0.3 * Math.sin(t * 22));
  }
  else if (type === 'wraith') {
    const wind = st === 'windup', act = st === 'active', stag = st === 'stagger';
    const bob = Math.sin(t * 3.4 + x * 0.02) * 2.4, cy = y - 26 + bob;
    const flap = Math.sin(t * (act ? 16 : 8)) * (act ? 10 : 7);
    poly(g, [[x, cy - 8], [X(-30), cy - 18 - flap], [X(-22), cy - 2], [X(-30), cy + 4], [x - dir*4, cy + 6]], F('#241a38'));
    poly(g, [[x, cy - 8], [X(-24), cy - 14 - flap], [X(-16), cy]], F('#4a3570'));
    robePoly(g, x, cy - 14, 10, x - 12, 6, 4, cy + 26, 7, t, 5, 1.9, F('#33234f'));
    poly(g, [[x - 10, cy - 14], [x - 2, cy - 14], [x - 6, cy + 20], [x - 12, cy + 18]], F('#4a3570'));
    const hy = cy - 20;
    poly(g, [[x - 9, hy + 9], [x - 6, hy - 7], [x, hy - 13], [x + 6, hy - 7], [x + 9, hy + 9]], F('#1a1230'));
    px(g, x - 5, hy - 4, 10, 10, F('#0d0a18'));
    px(g, x + dir * 1, hy, 3, 3, '#7fd4ff'); px(g, x - dir * 4, hy, 2, 3, '#7fd4ff');
    glowDither(g, x, hy + 1, 10, '127,212,255', wind ? 0.7 : 0.35);
    const ang = wind ? mix(0.6, -2.2, easeOut(clamp01(stT / 0.6))) : act ? 1.2 : 0.6;
    const handX = X(act ? 16 : 11), handY = cy + (wind ? -8 : 4);
    limb(g, X(6), cy - 8, handX, handY, 4, F('#4a3570'), F('#17131f'));
    drawSword(g, handX, handY, dir, ang, 30, 60, act ? 1.2 : 0);
    if (stag) for (let i = 0; i < 3; i++)
      px(g, x - 10 + i * 9, hy - 16 + Math.sin(t * 9 + i * 2.1) * 2, 3, 3, '#ffe9a8');
  }
  else { // boss — Gate Guardian, ~84px
    const bob = Math.sin(t * 1.8) * 1.6;
    const wind = st === 'windup', act = st === 'active', rec = st === 'recover';
    const phase = e ? e.phase : 1, awake = e ? e.awake : true, bossId = e ? e.id : null;
    const lean = wind ? -6 : act ? 12 : rec ? 6 : 2;
    const hipY = y - 38 + bob, shY = y - 64 + bob, shX = X(lean);
    if (phase >= 2 && awake) glowDither(g, x, y - 42, 52, phase === 3 ? '255,48,80' : '176,96,255', 0.16);
    if (bossId === 'pale-bishop') { // white-gold vestments + mitre + sun staff aura
      glowDither(g, x, y - 46, 56, '255,220,150', .22);
    } else if (bossId === 'ashen-warden') glowDither(g, x, y - 42, 54, '255,120,40', .24);
    else if (bossId === 'abyss-sovereign') glowDither(g, x, y - 46, 60, '150,100,255', .30);
    // great cape
    const sway = Math.sin(t * 2.2) * 4;
    poly(g, [[shX - dir * 8, shY], [X(-30 - sway), y - 6], [X(-18), y - 14], [X(-8), y - 4],
             [X(6), shY + 16]], F('#241a30'));
    poly(g, [[shX - dir * 8, shY], [X(-24 - sway), y - 10], [X(-6), shY + 14]], F('#6e2434'));
    if (bossId === 'abyss-sovereign') {
      // Floating sovereign (audit9 #17): void robe tail, NO legs.
      robePoly(g, x, hipY - 4, 15, x - 20, 8, 5, y + 16, 7, t, 4.2, 1.8,
        F('#241638'));
      poly(g, [[x - 15, hipY - 4], [x - 4, hipY - 4], [x - 8, y + 12],
               [x - 18, y + 8]], F('#3d2666'));
      for (let i = 0; i < 5; i++)
        px(g, x - 12 + i * 6, hipY + 8 + (i % 2) * 9, 3, 3, F('#a678ff'));
      glowDither(g, x, y + 14, 30, '150,100,255', 0.3);
    } else if (bossId === 'pale-bishop') {
      // Vestment robe over the legs: processional, not armored.
      robePoly(g, x, hipY - 6, 14, x - 19, 7.6, 5, y - 2, 4, t, 2.6, 1.6,
        F('#ddd2b8'));
      poly(g, [[x - 14, hipY - 6], [x - 3, hipY - 6], [x - 7, y - 3],
               [x - 17, y - 3]], F('#b8ab8a'));
      linePx(g, x, hipY - 4, x, y - 4, 3, F('#c49a3f'));
    } else {
      limb(g, x, hipY, X(13), y - 3, 10, F('#3a3049'), F('#17131f'), F('#5a4a6e'));
      limb(g, x, hipY, X(-13), y - 3, 10, F('#2c2438'), F('#17131f'));
      boot(g, X(13), y - 2, dir, F('#241a30'), F('#17131f'));
      boot(g, X(-13), y - 2, dir, F('#241a30'), F('#17131f'));
    }
    // torso: plate, glowing core, belt
    poly(g, [[shX - 15, shY], [shX + 15, shY], [x + 11, hipY + 2], [x - 11, hipY + 2]], F('#4a3d5e'));
    poly(g, [[shX - 15, shY], [shX, shY], [x - 2, hipY], [x - 11, hipY + 2]], F('#77688f'));
    const core = awake ? 0.55 + 0.45 * Math.sin(t * 3.4) : 0.15;
    const weakOn = e && e.weakT > 0; // audit3 #4 exposed weak point
    glowDither(g, shX + dir * 2, shY + 14, weakOn ? 30 : 17,
      weakOn ? '255,233,168' : '255,60,90', weakOn ? 0.75 : 0.4 * core);
    const cs = weakOn ? 7 : 4;
    px(g, shX + dir * 2 - cs, shY + 14 - cs, cs * 2, cs * 2, F(weakOn ? '#ffe9a8' : '#ff3050'));
    px(g, shX + dir * 2 - 2, shY + 12, 4, 4, '#ffffff');
    if (e && e.finisherT > 0) { // audit3 #5 finisher prompt marker
      const bob2 = Math.sin(t * 8) * 2;
      poly(g, [[x - 6, y - 96 + bob2], [x + 6, y - 96 + bob2], [x, y - 84 + bob2]], '#ffe9a8');
      px(g, x - 1, y - 94 + bob2, 3, 6, '#241a12');
    }
    px(g, x - 12, hipY - 2, 24, 5, F('#241a30')); px(g, x - 3, hipY - 2, 6, 5, F('#c49a3f'));
    // horned helm, burning eyes (dim while asleep)
    const hx = shX + dir * 3, hy = shY - 11;
    for (const sgn of [1, -1]) poly(g, [[hx + sgn * 6, hy - 6], [hx + sgn * 17, hy - 20],
                                        [hx + sgn * 9, hy - 2]], F('#b8ab90'));
    px(g, hx - 9, hy - 9, 18, 17, F('#8a7c62')); px(g, hx - 9, hy - 9, 18, 4, F('#b8ab90'));
    px(g, hx - 7, hy + 1, 14, 7, F('#241a30')); // visor shadow
    if (awake) { px(g, hx + dir * 1, hy + 3, 4, 3, '#ff3050'); px(g, hx - dir * 6, hy + 3, 3, 3, '#ff3050');
      glowDither(g, hx, hy + 4, 11, '255,48,80', 0.4); }
    px(g, hx - 2, hy + 8, 4, 6, F('#c49a3f')); // crest jewel
    if (bossId === 'pale-bishop') { // tall mitre over helm
      poly(g, [[hx - 10, hy - 6], [hx - 6, hy - 34], [hx, hy - 42], [hx + 6, hy - 34], [hx + 10, hy - 6]], F('#f0e6cc'));
      px(g, hx - 2, hy - 38, 4, 28, F('#c49a3f')); px(g, hx - 7, hy - 28, 14, 4, F('#c49a3f'));
      px(g, hx - 10, hy - 8, 20, 4, F('#c49a3f'));
    } else if (bossId === 'ashen-warden') { // furnace chimney helm + ember cracks
      px(g, hx - 8, hy - 26, 16, 18, F('#33241e')); px(g, hx - 11, hy - 30, 22, 6, F('#241612'));
      px(g, hx - 3, hy - 22, 6, 10, F('#ffb066'));
      linePx(g, shX - 13, shY + 6, shX - 3, hipY - 2, 3, F('#ff7a30'));
      linePx(g, shX + 12, shY + 8, shX + 4, hipY, 3, F('#ffb066'));
    } else if (bossId === 'abyss-sovereign') { // void crown + crystal shards
      for (let i = -2; i <= 2; i++) {
        const cx2 = hx + i * 7, ch = 18 - Math.abs(i) * 4;
        poly(g, [[cx2 - 4, hy - 8], [cx2, hy - 8 - ch], [cx2 + 4, hy - 8]], F('#7a52c9'));
        px(g, cx2 - 1, hy - 8 - ch + 4, 2, ch - 6, F('#e9dcff'));
      }
      for (let i = 0; i < 5; i++) px(g, shX - 12 + i * 6, shY + 10 + (i % 2) * 9, 3, 3, F('#c4a6ff'));
    }
    // Per-attack poses (audit9 #17/#18) + identity weapon per boss:
    // bishop = sun staff, warden = forge hammer, guardian = sword +
    // tower shield, sovereign = void blade.
    const atkName = e ? e.atkName : null;
    const tele = phase === 3 ? 0.45 : phase === 2 ? 0.55 : 0.65;
    const wp = clamp01(stT / tele);
    let ang = wind ? mix(0.5, -2.55, easeOut(wp))
              : act ? mix(-2.55, 1.35, easeIn(clamp01(stT / 0.16)))
              : rec ? 1.15 : awake ? 0.45 + Math.sin(t * 1.8) * 0.08 : 1.5;
    let handOff = wind ? 6 : act ? 20 : 16, handDy = wind ? -10 : 12;
    if (atkName === 'charge') { ang = wind ? -0.7 : 1.9;
      handOff = wind ? 2 : 22; handDy = 14; }
    else if (atkName === 'shieldBash') { ang = 0.2; handOff = act ? 24 : 12; }
    else if (['volley', 'gravity', 'spellCircle', 'emberRain']
        .includes(atkName)) { ang = wind ? mix(0.3, -0.25, wp) : -0.25;
      handOff = 14; handDy = wind ? -22 : -16; }
    else if (atkName === 'teleport') { ang = wind ? 2.4 : 1.5;
      handOff = wind ? -2 : 22; handDy = wind ? 6 : 10; }
    else if (atkName === 'wave' || atkName === 'flameWave') {
      ang = wind ? -1.4 : 2.2; handDy = wind ? -4 : 20; }
    else if (atkName === 'arenaShift' || atkName === 'voidRift') {
      ang = -0.1; handOff = 18; handDy = -24; }
    const handX = X(handOff), handY = shY + handDy;
    for (let i = 0; i < 3; i++) px(g, shX + dir * 6 - 9 + i * 2, shY - 5 + i * 6, 19 - i * 3, 6,
                                   F(i ? '#3a3049' : '#55466a'));
    limb(g, shX + dir * 10, shY + 6, handX, handY, 8, F('#55466a'), F('#17131f'));
    const tipX = handX + Math.sin(ang) * dir * 54,
          tipY = handY - Math.cos(ang) * 54;
    if (bossId === 'pale-bishop') { // sun staff, orb flares on cast
      linePx(g, handX, handY + 16, tipX, tipY, 4, F('#6b4e30'));
      const orb = wind ? 7 + wp * 7 : 8;
      glowDither(g, tipX, tipY, orb * 2.6, '255,220,150',
        wind ? 0.75 : 0.45);
      for (let i = 0; i < 8; i++) { const a2 = i * Math.PI / 4 + t;
        linePx(g, tipX + Math.cos(a2) * orb * 0.7,
          tipY + Math.sin(a2) * orb * 0.7,
          tipX + Math.cos(a2) * orb * 1.25,
          tipY + Math.sin(a2) * orb * 1.25, 2, F('#e8c877')); }
      px(g, tipX - orb / 2, tipY - orb / 2, orb, orb, F('#ffe9a8'));
      px(g, tipX - 2, tipY - 2, 4, 4, '#ffffff');
    } else if (bossId === 'ashen-warden') { // forge hammer, glowing head
      linePx(g, handX, handY, tipX, tipY, 5, F('#3a2c20'));
      px(g, tipX - 14, tipY - 10, 28, 20, F('#33241e'));
      px(g, tipX - 14, tipY - 10, 28, 5, F('#6b4c3c'));
      px(g, tipX - 4, tipY - 4, 8, 8, F('#ffb066'));
      glowDither(g, tipX, tipY, wind ? 26 : 16, '255,130,50',
        wind ? 0.7 : 0.4);
      glowDither(g, shX, shY + 14, 20, '255,120,40', 0.35); // forge glow
    } else {
      drawSword(g, handX, handY, dir, ang, 54, -80, act ? 1.4 : 0,
        bossId === 'abyss-sovereign'
          ? { len: 54, width: 4, guard: 7, blade: '#c4a6ff',
              edge: '#341266', shine: '#ffffff', grip: '#241638',
              gem: '#a678ff', trail: '#a678ff', offhand: null }
          : undefined);
      if (bossId === 'frost-guardian') { // tower shield, bash-forward
        const sx = X(atkName === 'shieldBash' && act ? 26 : 18);
        poly(g, [[sx - 8, shY - 16], [sx + 8, shY - 16], [sx + 8, y - 14],
                 [sx, y - 4], [sx - 8, y - 14]], F('#2c445e'));
        poly(g, [[sx - 6, shY - 14], [sx + 6, shY - 14], [sx + 6, y - 16],
                 [sx, y - 8], [sx - 6, y - 16]], F('#4a6a8a'));
        px(g, sx - 2, shY - 6, 4, 26, F('#bfe0ff'));
        px(g, sx - 6, shY + 2, 12, 4, F('#bfe0ff'));
      }
    }
    if (wind) glowDither(g, tipX, tipY, 13,
      e && e._teleKind === 'unblockable' ? '255,48,80' : '255,176,64',
      0.45 + 0.3 * Math.sin(t * 24));
  }
}

export function drawWounded(g, x, y, t) {
  const br = Math.sin(t * 1.6) * 1;
  dither(g, x - 24, y - 3, 48, 4, 'rgba(120,18,28,.5)', 3); // blood in snow
  px(g, x - 16, y - 2, 30, 2, '#6e1420');
  // lying body: cloak, torso rising with breath, reaching arm, head
  poly(g, [[x - 24, y], [x - 12, y - 9 + br], [x + 6, y - 11 + br], [x + 20, y]], '#5d4a38');
  poly(g, [[x - 14, y - 2], [x - 2, y - 12 + br], [x + 10, y - 3]], '#77604a');
  px(g, x + 12, y - 13 + br, 11, 10, '#c9a689'); // head
  px(g, x + 12, y - 14 + br, 11, 4, '#3a2c20'); // hair
  px(g, x + 19, y - 8 + br, 2, 2, '#241a12'); // eye
  limb(g, x + 6, y - 9 + br, x + 26, y - 16 + Math.sin(t * 1.6) * 2, 4, '#a37f5c', '#3a2c20'); // reaching
  px(g, x - 22, y - 5, 12, 5, '#453626'); // legs under cloak
  px(g, x - 4, y - 8 + br, 8, 5, '#7d1420'); // wound
}

/* ---------------- NPC sprites (audit3 #21) ----------------
   Every placed NPC has its OWN silhouette/palette/prop — no cultist reuse.
   render.js wiring: drawNpcSprite(ctx, n.id, x, y, dir, G.time, false)
   instead of drawEnemySprite(ctx,'cultist',...). */
export const NPC_SPRITES = {
  'wounded-knight': { robe: '#8a94a6', trim: '#c9a44a', skin: '#d9a878', prop: 'sword-down', hood: '#5d6675' },
  pilgrim: { robe: '#6b5a44', trim: '#e8c877', skin: '#caa27e', prop: 'lantern', hood: '#4a3d2c' },
  confessor: { robe: '#ddd2b8', trim: '#c49a3f', skin: '#e8ddc8', prop: 'mitre', hood: '#f0e6cc' },
  'bell-ringer': { robe: '#4a5468', trim: '#e8c877', skin: '#caa27e', prop: 'bell', hood: '#333e4a' },
  herbalist: { robe: '#3d5a3a', trim: '#a8c686', skin: '#dcb08a', prop: 'basket', hood: '#2c4430' },
  'thorn-witch': { robe: '#5a2434', trim: '#e5484d', skin: '#e8c9b8', prop: 'antlers', hood: '#38161f' },
  smith: { robe: '#4a342c', trim: '#ff8a3a', skin: '#b87a52', prop: 'hammer', hood: '#33241e' },
  deserter: { robe: '#5d5a4a', trim: '#9aa3ad', skin: '#caa27e', prop: 'broken-sword', hood: '#3f3d32' },
  'mirror-self': { robe: '#1d1233', trim: '#a678ff', skin: '#e9dcff', prop: 'mirror-mask', hood: '#0d0716' },
  'nameless-pilgrim': { robe: '#3a3f4a', trim: '#7fd4ff', skin: '#d8dce2', prop: 'lantern', hood: '#242830' },
  // narrative ids alias to the same definitions
  wounded_knight: null, blacksmith: null, merchant: null,
  forsaken_child: null, bishop_ghost: null,
};
NPC_SPRITES.wounded_knight = NPC_SPRITES['wounded-knight'];
NPC_SPRITES.blacksmith = NPC_SPRITES.smith;
NPC_SPRITES.merchant = NPC_SPRITES.herbalist;
NPC_SPRITES.forsaken_child = { robe: '#7a6a8a', trim: '#e8c9d8', skin: '#e8c9b8', prop: 'doll', hood: '#55466a' };
NPC_SPRITES.bishop_ghost = { robe: '#e9e2cc', trim: '#f0d48a', skin: '#f4f8ff', prop: 'mitre', hood: '#d8cdb0' };

export function drawNpcSprite(g, npcId, x, y, dir, t, flash) {
  const S = NPC_SPRITES[npcId] || NPC_SPRITES.pilgrim;
  const F = c => flash ? '#ffffff' : c;
  const X = dx => x + dir * dx;
  const bob = Math.sin(t * 2.2 + x * 0.01) * 1.2;
  dither(g, x - 13, y - 2, 26, 4, 'rgba(20,24,36,.35)', 3);
  const small = npcId === 'forsaken_child';
  const hgt = small ? 30 : 44;
  const shY = y - hgt + bob, hipY = y - hgt * 0.45 + bob;
  // robe/coat with wavy hem, trim line
  robePoly(g, x, shY, 8, x - 12, 6, 4, y - 2, 3, t, 2.6, 1.7, F(S.robe));
  poly(g, [[x - 8, shY], [x - 2, shY], [x - 5, y - 4], [x - 11, y - 4]], F(S.hood));
  linePx(g, x, shY + 3, x, y - 7, 2, F(S.trim));
  px(g, x - 8, hipY, 16, 3, F(S.trim)); // belt/sash
  // head: hood + face (own skin/eyes, not a cultist mask)
  const hy = shY - 7;
  poly(g, [[x - 8, hy + 7], [x - 6, hy - 6], [x, hy - 10], [x + 6, hy - 6], [x + 8, hy + 7]], F(S.hood));
  px(g, x - 4, hy - 3, 8, 9, F(S.skin));
  px(g, x + dir * 1, hy, 2, 2, '#241a12'); px(g, x - dir * 3, hy, 2, 2, '#241a12');
  // prop = identity
  const handX = X(13), handY = shY + 16;
  limb(g, X(6), shY + 4, handX, handY, 4, F(S.robe), F(S.hood));
  switch (S.prop) {
    case 'lantern':
      linePx(g, handX, handY, handX, handY + 8, 2, F('#3a2c20'));
      glowDither(g, handX, handY + 14, 18, '255,205,110', 0.5);
      px(g, handX - 4, handY + 8, 8, 11, F('#8a6420'));
      px(g, handX - 2, handY + 10, 4, 7, '#ffe9a8'); break;
    case 'hammer':
      linePx(g, handX, handY, X(22), handY - 14, 4, F('#3a2c20'));
      px(g, X(22) - 8, handY - 22, 16, 11, F('#55466a'));
      px(g, X(22) - 8, handY - 22, 16, 3, F('#77688f'));
      glowDither(g, x, shY + 14, 14, '255,120,40', 0.35); break; // forge glow
    case 'sword-down': case 'broken-sword': {
      const len = S.prop === 'sword-down' ? 30 : 17;
      drawSword(g, handX, handY, dir, 2.75, len, 40, 0,
        WEAPON_SPRITES.longsword); break; }
    case 'mitre':
      poly(g, [[x - 8, hy - 4], [x - 5, hy - 26], [x, hy - 32], [x + 5, hy - 26], [x + 8, hy - 4]], F(S.hood));
      px(g, x - 1, hy - 28, 3, 20, F(S.trim)); px(g, x - 5, hy - 20, 10, 3, F(S.trim));
      glowDither(g, x, hy - 14, 20, '255,220,150', 0.3); break;
    case 'bell':
      linePx(g, handX, handY, handX, handY + 6, 2, F('#3a2c20'));
      poly(g, [[handX - 6, handY + 16], [handX - 4, handY + 6], [handX + 4, handY + 6], [handX + 6, handY + 16]], F('#c49a3f'));
      px(g, handX - 2, handY + 16, 4, 4, F('#8a6420')); break;
    case 'basket':
      px(g, handX - 7, handY + 4, 14, 10, F('#8a6a42'));
      px(g, handX - 7, handY + 4, 14, 3, F('#6b4e30'));
      for (let i = 0; i < 4; i++) px(g, handX - 5 + i * 3, handY, 3, 5, F(i % 2 ? '#a8c686' : '#e5484d'));
      break;
    case 'antlers':
      for (const sgn of [1, -1]) {
        linePx(g, x + sgn * 5, hy - 7, x + sgn * 13, hy - 20, 3, F('#b8ab90'));
        linePx(g, x + sgn * 9, hy - 13, x + sgn * 15, hy - 15, 2, F('#b8ab90')); }
      px(g, handX - 2, handY, 4, 4, '#e5484d'); break; // blood rose
    case 'doll':
      px(g, handX - 4, handY, 8, 10, F('#c9a8b8'));
      px(g, handX - 3, handY - 6, 6, 6, F('#e8c9b8')); break;
    case 'mirror-mask':
      px(g, x - 5, hy - 4, 10, 11, F('#e9dcff'));
      px(g, x, hy - 4, 5, 11, F('#241638'));
      px(g, x + dir * 1, hy, 2, 2, '#a678ff');
      glowDither(g, x, shY + 14, 22, '140,90,255', 0.3); break;
  }
}

/* ================= v9 sprite-sheet runtime =================
   Sheets are baked PNGs (tools/gen-sprites.py). Loading is lazy on
   first draw; preloadSprites() warms every sheet (boot may call it).
   Until a sheet is ready — or if it errors — the articulated figure
   above draws instead, so a character is never blank. Frame anchor
   is the foot baseline centre; dest size = cell * manifest scale. */
// <generated-manifest> tools/gen-sprites.py — do not edit
export const SPRITE_MANIFEST = {"bosses": {"anchor": [70, 112], "anims": {"abyss-sovereign": {"attack": {"fps": 20, "frames": 6, "impact": 2, "loop": false, "seg": [0, 0.34], "start": 16, "trailHook": [0, 0.34]}, "cast": {"fps": 10, "frames": 6, "loop": false, "start": 41}, "charge": {"fps": 14, "frames": 6, "loop": false, "start": 47}, "death": {"fps": 9, "frames": 8, "loop": false, "start": 33}, "hurt": {"fps": 16, "frames": 3, "loop": false, "start": 26}, "idle": {"fps": 6, "frames": 4, "loop": true, "start": 0}, "move": {"fps": 10, "frames": 6, "loop": true, "start": 4}, "phase": {"fps": 10, "frames": 8, "loop": false, "start": 53}, "recover": {"fps": 8, "frames": 4, "loop": false, "start": 22}, "stagger": {"fps": 9, "frames": 4, "loop": false, "start": 29}, "telegraph": {"fps": 9, "frames": 6, "impact": 5, "loop": false, "seg": [0, 1], "start": 10}}, "ashen-warden": {"attack": {"fps": 20, "frames": 6, "impact": 2, "loop": false, "seg": [0, 0.34], "start": 16, "trailHook": [0, 0.34]}, "cast": {"fps": 10, "frames": 6, "loop": false, "start": 41}, "charge": {"fps": 14, "frames": 6, "loop": false, "start": 47}, "death": {"fps": 9, "frames": 8, "loop": false, "start": 33}, "hurt": {"fps": 16, "frames": 3, "loop": false, "start": 26}, "idle": {"fps": 6, "frames": 4, "loop": true, "start": 0}, "move": {"fps": 10, "frames": 6, "loop": true, "start": 4}, "phase": {"fps": 10, "frames": 8, "loop": false, "start": 53}, "recover": {"fps": 8, "frames": 4, "loop": false, "start": 22}, "stagger": {"fps": 9, "frames": 4, "loop": false, "start": 29}, "telegraph": {"fps": 9, "frames": 6, "impact": 5, "loop": false, "seg": [0, 1], "start": 10}}, "frost-guardian": {"attack": {"fps": 20, "frames": 6, "impact": 2, "loop": false, "seg": [0, 0.34], "start": 16, "trailHook": [0, 0.34]}, "cast": {"fps": 10, "frames": 6, "loop": false, "start": 41}, "charge": {"fps": 14, "frames": 6, "loop": false, "start": 47}, "death": {"fps": 9, "frames": 8, "loop": false, "start": 33}, "hurt": {"fps": 16, "frames": 3, "loop": false, "start": 26}, "idle": {"fps": 6, "frames": 4, "loop": true, "start": 0}, "move": {"fps": 10, "frames": 6, "loop": true, "start": 4}, "phase": {"fps": 10, "frames": 8, "loop": false, "start": 53}, "recover": {"fps": 8, "frames": 4, "loop": false, "start": 22}, "stagger": {"fps": 9, "frames": 4, "loop": false, "start": 29}, "telegraph": {"fps": 9, "frames": 6, "impact": 5, "loop": false, "seg": [0, 1], "start": 10}}, "pale-bishop": {"attack": {"fps": 20, "frames": 6, "impact": 2, "loop": false, "seg": [0, 0.34], "start": 16, "trailHook": [0, 0.34]}, "cast": {"fps": 10, "frames": 6, "loop": false, "start": 41}, "charge": {"fps": 14, "frames": 6, "loop": false, "start": 47}, "death": {"fps": 9, "frames": 8, "loop": false, "start": 33}, "hurt": {"fps": 16, "frames": 3, "loop": false, "start": 26}, "idle": {"fps": 6, "frames": 4, "loop": true, "start": 0}, "move": {"fps": 10, "frames": 6, "loop": true, "start": 4}, "phase": {"fps": 10, "frames": 8, "loop": false, "start": 53}, "recover": {"fps": 8, "frames": 4, "loop": false, "start": 22}, "stagger": {"fps": 9, "frames": 4, "loop": false, "start": 29}, "telegraph": {"fps": 9, "frames": 6, "impact": 5, "loop": false, "seg": [0, 1], "start": 10}}}, "cell": [144, 128], "cols": 8, "scale": 0.85, "sheets": {"abyss-sovereign": "assets/sprites/boss-abyss-sovereign.png", "ashen-warden": "assets/sprites/boss-ashen-warden.png", "frost-guardian": "assets/sprites/boss-frost-guardian.png", "pale-bishop": "assets/sprites/boss-pale-bishop.png"}}, "enemies": {"anchor": [54, 90], "anims": {"acolyte": {"attack": {"fps": 20, "frames": 6, "impact": 2, "loop": false, "seg": [0, 0.34], "start": 16, "trailHook": [0, 0.34]}, "death": {"fps": 9, "frames": 8, "loop": false, "start": 33}, "hurt": {"fps": 16, "frames": 3, "loop": false, "start": 26}, "idle": {"fps": 6, "frames": 4, "loop": true, "start": 0}, "move": {"fps": 10, "frames": 6, "loop": true, "start": 4}, "recover": {"fps": 8, "frames": 4, "loop": false, "start": 22}, "stagger": {"fps": 9, "frames": 4, "loop": false, "start": 29}, "telegraph": {"fps": 9, "frames": 6, "impact": 5, "loop": false, "seg": [0, 1], "start": 10}}, "brute": {"attack": {"fps": 20, "frames": 6, "impact": 2, "loop": false, "seg": [0, 0.34], "start": 16, "trailHook": [0, 0.34]}, "death": {"fps": 9, "frames": 8, "loop": false, "start": 33}, "hurt": {"fps": 16, "frames": 3, "loop": false, "start": 26}, "idle": {"fps": 6, "frames": 4, "loop": true, "start": 0}, "move": {"fps": 10, "frames": 6, "loop": true, "start": 4}, "recover": {"fps": 8, "frames": 4, "loop": false, "start": 22}, "stagger": {"fps": 9, "frames": 4, "loop": false, "start": 29}, "telegraph": {"fps": 9, "frames": 6, "impact": 5, "loop": false, "seg": [0, 1], "start": 10}}, "cultist": {"attack": {"fps": 20, "frames": 6, "impact": 2, "loop": false, "seg": [0, 0.34], "start": 16, "trailHook": [0, 0.34]}, "death": {"fps": 9, "frames": 8, "loop": false, "start": 33}, "hurt": {"fps": 16, "frames": 3, "loop": false, "start": 26}, "idle": {"fps": 6, "frames": 4, "loop": true, "start": 0}, "move": {"fps": 10, "frames": 6, "loop": true, "start": 4}, "recover": {"fps": 8, "frames": 4, "loop": false, "start": 22}, "stagger": {"fps": 9, "frames": 4, "loop": false, "start": 29}, "telegraph": {"fps": 9, "frames": 6, "impact": 5, "loop": false, "seg": [0, 1], "start": 10}}, "dummy": {"attack": {"fps": 20, "frames": 6, "impact": 2, "loop": false, "seg": [0, 0.34], "start": 16, "trailHook": [0, 0.34]}, "death": {"fps": 9, "frames": 8, "loop": false, "start": 33}, "hurt": {"fps": 16, "frames": 3, "loop": false, "start": 26}, "idle": {"fps": 6, "frames": 4, "loop": true, "start": 0}, "move": {"fps": 10, "frames": 6, "loop": true, "start": 4}, "recover": {"fps": 8, "frames": 4, "loop": false, "start": 22}, "stagger": {"fps": 9, "frames": 4, "loop": false, "start": 29}, "telegraph": {"fps": 9, "frames": 6, "impact": 5, "loop": false, "seg": [0, 1], "start": 10}}, "ember": {"attack": {"fps": 20, "frames": 6, "impact": 2, "loop": false, "seg": [0, 0.34], "start": 16, "trailHook": [0, 0.34]}, "death": {"fps": 9, "frames": 8, "loop": false, "start": 33}, "hurt": {"fps": 16, "frames": 3, "loop": false, "start": 26}, "idle": {"fps": 6, "frames": 4, "loop": true, "start": 0}, "move": {"fps": 10, "frames": 6, "loop": true, "start": 4}, "recover": {"fps": 8, "frames": 4, "loop": false, "start": 22}, "stagger": {"fps": 9, "frames": 4, "loop": false, "start": 29}, "telegraph": {"fps": 9, "frames": 6, "impact": 5, "loop": false, "seg": [0, 1], "start": 10}}, "husk": {"attack": {"fps": 20, "frames": 6, "impact": 2, "loop": false, "seg": [0, 0.34], "start": 16, "trailHook": [0, 0.34]}, "death": {"fps": 9, "frames": 8, "loop": false, "start": 33}, "hurt": {"fps": 16, "frames": 3, "loop": false, "start": 26}, "idle": {"fps": 6, "frames": 4, "loop": true, "start": 0}, "move": {"fps": 10, "frames": 6, "loop": true, "start": 4}, "recover": {"fps": 8, "frames": 4, "loop": false, "start": 22}, "stagger": {"fps": 9, "frames": 4, "loop": false, "start": 29}, "telegraph": {"fps": 9, "frames": 6, "impact": 5, "loop": false, "seg": [0, 1], "start": 10}}, "shade": {"attack": {"fps": 20, "frames": 6, "impact": 2, "loop": false, "seg": [0, 0.34], "start": 16, "trailHook": [0, 0.34]}, "death": {"fps": 9, "frames": 8, "loop": false, "start": 33}, "hurt": {"fps": 16, "frames": 3, "loop": false, "start": 26}, "idle": {"fps": 6, "frames": 4, "loop": true, "start": 0}, "move": {"fps": 10, "frames": 6, "loop": true, "start": 4}, "recover": {"fps": 8, "frames": 4, "loop": false, "start": 22}, "stagger": {"fps": 9, "frames": 4, "loop": false, "start": 29}, "telegraph": {"fps": 9, "frames": 6, "impact": 5, "loop": false, "seg": [0, 1], "start": 10}}, "shieldbearer": {"attack": {"fps": 20, "frames": 6, "impact": 2, "loop": false, "seg": [0, 0.34], "start": 16, "trailHook": [0, 0.34]}, "death": {"fps": 9, "frames": 8, "loop": false, "start": 33}, "hurt": {"fps": 16, "frames": 3, "loop": false, "start": 26}, "idle": {"fps": 6, "frames": 4, "loop": true, "start": 0}, "move": {"fps": 10, "frames": 6, "loop": true, "start": 4}, "recover": {"fps": 8, "frames": 4, "loop": false, "start": 22}, "stagger": {"fps": 9, "frames": 4, "loop": false, "start": 29}, "telegraph": {"fps": 9, "frames": 6, "impact": 5, "loop": false, "seg": [0, 1], "start": 10}}, "thorn": {"attack": {"fps": 20, "frames": 6, "impact": 2, "loop": false, "seg": [0, 0.34], "start": 16, "trailHook": [0, 0.34]}, "death": {"fps": 9, "frames": 8, "loop": false, "start": 33}, "hurt": {"fps": 16, "frames": 3, "loop": false, "start": 26}, "idle": {"fps": 6, "frames": 4, "loop": true, "start": 0}, "move": {"fps": 10, "frames": 6, "loop": true, "start": 4}, "recover": {"fps": 8, "frames": 4, "loop": false, "start": 22}, "stagger": {"fps": 9, "frames": 4, "loop": false, "start": 29}, "telegraph": {"fps": 9, "frames": 6, "impact": 5, "loop": false, "seg": [0, 1], "start": 10}}, "wraith": {"attack": {"fps": 20, "frames": 6, "impact": 2, "loop": false, "seg": [0, 0.34], "start": 16, "trailHook": [0, 0.34]}, "death": {"fps": 9, "frames": 8, "loop": false, "start": 33}, "hurt": {"fps": 16, "frames": 3, "loop": false, "start": 26}, "idle": {"fps": 6, "frames": 4, "loop": true, "start": 0}, "move": {"fps": 10, "frames": 6, "loop": true, "start": 4}, "recover": {"fps": 8, "frames": 4, "loop": false, "start": 22}, "stagger": {"fps": 9, "frames": 4, "loop": false, "start": 29}, "telegraph": {"fps": 9, "frames": 6, "impact": 5, "loop": false, "seg": [0, 1], "start": 10}}}, "cell": [112, 104], "cols": 8, "scale": 0.92, "sheets": {"acolyte": "assets/sprites/enemy-acolyte.png", "brute": "assets/sprites/enemy-brute.png", "cultist": "assets/sprites/enemy-cultist.png", "dummy": "assets/sprites/enemy-dummy.png", "ember": "assets/sprites/enemy-ember.png", "husk": "assets/sprites/enemy-husk.png", "shade": "assets/sprites/enemy-shade.png", "shieldbearer": "assets/sprites/enemy-shieldbearer.png", "thorn": "assets/sprites/enemy-thorn.png", "wraith": "assets/sprites/enemy-wraith.png"}}, "generatedBy": "tools/gen-sprites.py", "hero": {"anchor": [54, 90], "anims": {"air": {"fps": 24, "frames": 8, "impact": 4, "loop": false, "seg": [0.26, 0.56], "start": 113, "trailHook": [0.26, 0.56]}, "block": {"fps": 8, "frames": 4, "loop": true, "start": 142}, "dash": {"fps": 22, "frames": 5, "loop": false, "start": 137}, "death": {"fps": 9, "frames": 12, "loop": false, "start": 183}, "fall": {"fps": 10, "frames": 4, "loop": true, "start": 45}, "heal": {"fps": 11, "frames": 10, "loop": false, "start": 173}, "heavy": {"fps": 20, "frames": 12, "impact": 7, "loop": false, "seg": [0.36, 0.6], "start": 101, "trailHook": [0.36, 0.6]}, "hit": {"fps": 18, "frames": 5, "loop": false, "start": 160}, "idle": {"fps": 7, "frames": 8, "loop": true, "start": 0}, "jumpApex": {"fps": 8, "frames": 3, "loop": false, "start": 42}, "jumpRise": {"fps": 10, "frames": 3, "loop": false, "start": 39}, "jumpStart": {"fps": 18, "frames": 3, "loop": false, "start": 36}, "land": {"fps": 16, "frames": 4, "loop": false, "start": 49}, "landHeavy": {"fps": 13, "frames": 6, "loop": false, "start": 53}, "light1": {"fps": 24, "frames": 8, "impact": 4, "loop": false, "seg": [0.28, 0.58], "start": 67, "trailHook": [0.28, 0.58]}, "light2": {"fps": 24, "frames": 8, "impact": 4, "loop": false, "seg": [0.28, 0.58], "start": 75, "trailHook": [0.28, 0.58]}, "light3": {"fps": 22, "frames": 10, "impact": 5, "loop": false, "seg": [0.32, 0.6], "start": 83, "trailHook": [0.32, 0.6]}, "light4": {"fps": 26, "frames": 8, "impact": 4, "loop": false, "seg": [0.26, 0.56], "start": 93, "trailHook": [0.26, 0.56]}, "parry": {"fps": 20, "frames": 6, "loop": false, "start": 146}, "parryPerfect": {"fps": 18, "frames": 8, "loop": false, "start": 152}, "plunge": {"fps": 20, "frames": 8, "impact": 6, "loop": false, "seg": [0.18, 0.82], "start": 121, "trailHook": [0.18, 0.7]}, "roll": {"fps": 24, "frames": 8, "loop": false, "start": 129}, "run": {"fps": 13, "frames": 8, "loop": true, "start": 16}, "runStart": {"fps": 14, "frames": 4, "loop": false, "start": 24}, "runStop": {"fps": 12, "frames": 4, "loop": false, "start": 28}, "stagger": {"fps": 11, "frames": 8, "loop": false, "start": 165}, "turn": {"fps": 16, "frames": 4, "loop": false, "start": 32}, "victory": {"fps": 10, "frames": 12, "loop": false, "start": 195}, "walk": {"fps": 9, "frames": 8, "loop": true, "start": 8}, "wallJump": {"fps": 16, "frames": 4, "loop": false, "start": 63}, "wallSlide": {"fps": 11, "frames": 4, "loop": true, "start": 59}}, "cell": [112, 104], "cols": 12, "scale": 0.95, "sheets": {"daggers": "assets/sprites/hero-daggers.png", "greatsword": "assets/sprites/hero-greatsword.png", "longsword": "assets/sprites/hero-longsword.png", "none": "assets/sprites/hero-none.png"}}, "version": 9};
// </generated-manifest>

const _sheets = new Map(); // path -> {img, state: loading|ready|failed}
function loadSheet(path) {
  if (!path || typeof Image === 'undefined') return null;
  let rec = _sheets.get(path);
  if (rec) return rec.state === 'ready' ? rec : null;
  rec = { img: new Image(), state: 'loading' };
  _sheets.set(path, rec);
  rec.img.onload = () => { rec.state = 'ready'; };
  rec.img.onerror = () => { rec.state = 'failed'; };
  try {
    rec.img.src = (typeof document !== 'undefined' && document.baseURI)
      ? new URL(path, document.baseURI).href : path;
  } catch { rec.img.src = path; }
  return null;
}
export function preloadSprites() {
  const M = SPRITE_MANIFEST;
  const paths = [...Object.values(M.hero?.sheets || {}),
    ...Object.values(M.enemies?.sheets || {}),
    ...Object.values(M.bosses?.sheets || {})];
  for (const p of paths) loadSheet(p);
  return paths.length;
}
export function spriteSheetState() {
  const out = {};
  for (const [p, r] of _sheets) out[p] = r.state;
  return out;
}
// Tinted sheet variants (hurt flash / morality / infusion), cached.
const _tints = new Map();
function tintedSheet(rec, key, rgba) {
  if (!rgba || typeof document === 'undefined') return rec.img;
  const ck = rec.img.src + '|' + key;
  let c = _tints.get(ck);
  if (c) return c;
  c = document.createElement('canvas');
  c.width = rec.img.naturalWidth; c.height = rec.img.naturalHeight;
  const g = c.getContext('2d');
  g.drawImage(rec.img, 0, 0);
  g.globalCompositeOperation = 'source-atop';
  g.fillStyle = rgba; g.fillRect(0, 0, c.width, c.height);
  _tints.set(ck, c);
  return c;
}
export function spriteFrameIndex(meta, animP, t, runPh) {
  if (!meta) return 0;
  let i;
  if (animP != null) i = Math.floor(clamp01(animP) * meta.frames);
  else if (runPh != null && meta.loop)
    i = Math.floor(Math.abs(runPh) * meta.frames);
  else i = Math.floor((t || 0) * (meta.fps || 8));
  i = meta.loop ? ((i % meta.frames) + meta.frames) % meta.frames
                : Math.min(meta.frames - 1, Math.max(0, i));
  return meta.start + i;
}
function drawSheetFrame(g, img, spec, meta, idx, x, y, dir) {
  const [cw, ch] = spec.cell, [ax, ay] = spec.anchor, sc = spec.scale;
  const sx = (idx % spec.cols) * cw, sy = Math.floor(idx / spec.cols) * ch;
  const prevSmooth = g.imageSmoothingEnabled;
  g.imageSmoothingEnabled = false;
  g.save();
  g.translate(Math.round(x), Math.round(y));
  g.scale(dir < 0 ? -1 : 1, 1);
  g.drawImage(img, sx, sy, cw, ch,
    -Math.round(ax * sc), -Math.round(ay * sc),
    Math.round(cw * sc), Math.round(ch * sc));
  g.restore();
  g.imageSmoothingEnabled = prevSmooth;
}
const INFUSION_RGBA = { frost: 'rgba(120,190,255,.30)',
  ember: 'rgba(255,120,50,.30)', holy: 'rgba(255,220,140,.30)',
  abyssal: 'rgba(170,120,255,.32)' };
// Trail hook: metadata + live state for the active swing segment.
// Baked trail is in the sheet; this drives the infusion/morality arc
// overlay and lets VFX sync to anticipation -> impact -> recovery.
export function heroTrailHook(pose, weapon) {
  const meta = SPRITE_MANIFEST.hero?.anims?.[pose?.anim];
  const vis = resolveWeaponSprite(weapon);
  const active = !!(meta?.trailHook && pose.seg === 'act');
  return { active, anim: pose?.anim || null, seg: pose?.seg || null,
    impactFrame: meta?.impact ?? null,
    window: meta?.trailHook || null,
    color: vis.tint || vis.trail || '#cfe4ff',
    alpha: active ? 0.10 + 0.22 * Math.sin(clamp01(pose.p) * Math.PI) : 0 };
}
const STRING_POSE_ANIM = { idle: 'idle', run: 'run', walk: 'walk',
  jump: 'jumpRise', apex: 'jumpApex', fall: 'fall', block: 'block',
  hurt: 'hit', heal: 'heal', roll: 'roll', dead: 'death',
  dash: 'dash', victory: 'victory' };
export function drawHero(g, x, y, dir, pose, t, mor, flash, weapon) {
  if (typeof pose === 'string') pose = { mode: pose, anim:
    STRING_POSE_ANIM[pose] || 'idle', animP: pose === 'roll' ? 0.3 : null,
    vx: 0, vy: 0, runPh: 0, landT: 0, landV: 0, hurt: 0, block: false,
    healT: 0, deadT: 0 };
  const M = SPRITE_MANIFEST.hero;
  const wid = typeof weapon === 'string' ? weapon
    : weapon?.weaponId || weapon?.id || 'longsword';
  const rec = M && loadSheet(M.sheets[wid] || M.sheets.longsword);
  if (!rec) return drawHeroArticulated(g, x, y, dir, pose, t, mor, flash,
                                       weapon);
  const anim = pose.anim || STRING_POSE_ANIM[pose.mode] || 'idle';
  const meta = M.anims[anim] || M.anims.idle;
  const idx = spriteFrameIndex(meta, pose.animP, t,
    (anim === 'run' || anim === 'walk') ? pose.runPh : null);
  dither(g, x - 15, y - 2, 30, 4, 'rgba(20,24,36,.35)', 3);
  const inf = weapon && typeof weapon === 'object' ? weapon.infusion : null;
  let img = rec.img;
  if (flash) img = tintedSheet(rec, 'flash', 'rgba(255,255,255,1)');
  else if (mor < -25) img = tintedSheet(rec, 'devil', 'rgba(140,20,36,.36)');
  else if (mor > 25) img = tintedSheet(rec, 'angel', 'rgba(255,242,205,.30)');
  else if (inf && INFUSION_RGBA[inf])
    img = tintedSheet(rec, 'inf-' + inf, INFUSION_RGBA[inf]);
  drawSheetFrame(g, img, M, meta, idx, x, y, dir);
  // morality identity overlays (sheet is the human form)
  const headY = y - 60;
  if (!flash && mor > 18) { // halo
    const s = clamp01((mor - 18) / 70), hyy = headY - 8 + Math.sin(t * 2.4) * 1.4;
    for (let i = 0; i < 16; i++) { const a = i / 16 * Math.PI * 2;
      px(g, x + Math.cos(a) * (8 + 3 * s), hyy + Math.sin(a) * 3, 2, 2, '#f0d48a'); }
    glowDither(g, x, hyy, 14, '255,224,150', 0.22);
  } else if (!flash && mor < -18) { // horns
    const s = clamp01((-mor - 18) / 70), hl = 5 + 8 * s;
    for (const sgn of [1, -1]) {
      const bx = x + dir * sgn * 3, by = headY + 2;
      poly(g, [[bx - 2, by + 2], [bx + dir * (2 + hl * 0.5), by - hl],
               [bx + 3, by + 2]], '#d8cbb2');
    }
  }
  const hook = heroTrailHook(pose, weapon);
  if (hook.active) { // infusion/morality arc over the baked trail
    g.globalAlpha = hook.alpha;
    const r = (resolveWeaponSprite(weapon).len || 43) * 0.95;
    for (let i = 0; i < 5; i++) {
      const a = -0.9 + i * 0.42 + clamp01(pose.p) * 0.8;
      px(g, x + dir * Math.cos(a) * r - 2, y - 36 + Math.sin(a) * r * 0.8 - 2,
         4, 4, hook.color);
    }
    g.globalAlpha = 1;
  }
}
/* Enemy/boss sheet selection. Telegraph = windup pose set, attack =
   active, plus recover/hurt/stagger/death; bosses add cast/charge/
   phase sets and phase aura hooks through the same API. */
const BOSS_CAST = ['volley', 'gravity', 'spellCircle', 'emberRain',
                   'arenaShift', 'voidRift'];
const BOSS_CHARGE = ['charge', 'shieldBash', 'teleport', 'wave',
                     'flameWave'];
export function bossPhaseHook(e) {
  const phase = e?.phase || 1;
  return { phase, aura: phase >= 3 ? '255,48,80'
      : phase === 2 ? '176,96,255' : null,
    auraAlpha: phase >= 3 ? 0.30 : phase === 2 ? 0.20 : 0,
    transition: (e?.phaseT > 0 || e?.state === 'phase') };
}
export function enemyAnimForState(type, e, t) {
  const st = e?.state || 'idle', stT = e?.st || 0;
  if (e?.dead || st === 'dead' || st === 'death')
    return { anim: 'death',
      animP: e?.deadT != null ? clamp01(e.deadT / 0.9) : 0.65 };
  if (type === 'boss' && bossPhaseHook(e).transition)
    return { anim: 'phase',
      animP: e.phaseT > 0 ? clamp01(1 - e.phaseT / 0.9) : clamp01(stT / 0.9) };
  if (st === 'stagger') return { anim: 'stagger', animP: null, stT };
  if (st === 'windup' || st === 'active') {
    const atk = e?.atkName;
    if (type === 'boss' && BOSS_CAST.includes(atk))
      return { anim: 'cast', animP: null, stT };
    if (type === 'boss' && BOSS_CHARGE.includes(atk))
      return { anim: 'charge', animP: null, stT };
    return { anim: st === 'windup' ? 'telegraph' : 'attack',
             animP: null, stT };
  }
  if (st === 'recover') return { anim: 'recover', animP: null, stT };
  if (e?.hurt > 0.08 && type !== 'dummy')
    return { anim: 'hurt', animP: clamp01(1 - e.hurt / 0.22) };
  if (type !== 'dummy' && Math.abs(e?.vx || 0) > 24)
    return { anim: 'move', animP: null };
  return { anim: 'idle', animP: null };
}
export function drawEnemySprite(g, type, x, y, dir, t, flash, e) {
  const M = SPRITE_MANIFEST;
  const isBoss = type === 'boss';
  const key = isBoss ? e?.id : (type === 'cult' ? 'cultist' : type);
  const spec = isBoss ? M.bosses : M.enemies;
  const path = spec?.sheets?.[key];
  const rec = path && loadSheet(path);
  if (!rec) return drawEnemySpriteArticulated(g, type, x, y, dir, t, flash, e);
  const anims = spec.anims[key] || {};
  const sel = enemyAnimForState(type, e, t);
  const meta = anims[sel.anim] || anims.idle;
  // one-shot enemy sets advance by state time and hold the last frame
  const idx = sel.animP != null
    ? spriteFrameIndex(meta, sel.animP, t)
    : sel.stT != null
      ? meta.start + Math.min(meta.frames - 1,
                              Math.floor(sel.stT * meta.fps))
      : spriteFrameIndex(meta, null, t + (Math.abs(x) % 7) * 0.13);
  dither(g, x - 14, y - 2, 28, 4, 'rgba(20,24,36,.35)', 3);
  if (isBoss) {
    const hook = bossPhaseHook(e);
    if (hook.aura && e?.awake !== false)
      glowDither(g, x, y - 42, 54, hook.aura,
                 hook.auraAlpha * (0.85 + 0.15 * Math.sin(t * 4)));
  }
  const img = flash ? tintedSheet(rec, 'flash', 'rgba(255,255,255,1)')
                    : rec.img;
  drawSheetFrame(g, img, spec, meta, idx, x, y, dir);
  if (isBoss && e?.weakT > 0) { // exposed weak point stays dynamic
    glowDither(g, x + dir * 2, y - 50, 28, '255,233,168', 0.7);
    px(g, x + dir * 2 - 4, y - 54, 8, 8, '#ffe9a8');
    px(g, x + dir * 2 - 2, y - 52, 4, 4, '#ffffff');
  }
  if (isBoss && e?.finisherT > 0) {
    const bob = Math.sin(t * 8) * 2;
    poly(g, [[x - 6, y - 96 + bob], [x + 6, y - 96 + bob],
             [x, y - 84 + bob]], '#ffe9a8');
    px(g, x - 1, y - 94 + bob, 3, 6, '#241a12');
  }
  if (key === 'shieldbearer' && e?.guard !== undefined && e.guard < 65) {
    const sx = x + dir * 20;
    linePx(g, sx - 6, y - 44, sx + 2, y - 32, 2, '#141a24');
    if (e.guard < 35) linePx(g, sx - 7, y - 22, sx + 7, y - 36, 2, '#0e121a');
  }
}

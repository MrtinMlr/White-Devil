import { G,P } from '../core/state.js';
import { H,clamp } from '../core/utils.js';
import { plats,T,movers } from '../world/level.js';
import { actHeld,downHeld } from '../input.js';
import { hurtPlayer, hitEnemy } from '../entities/player.js';
import { burst } from '../systems/particles.js';
import { sfx } from '../audio.js';
import { stepUpFor } from '../systems/progression.js';
// Axis-separated AABB collision (v5 audit fix): solid ground blocks sides +
// ceilings; floating ledges are one-way (land from above, pass from below).
// Entity body: x = centre, y = top. plats: [x,y,w,h,solid]
//
// v9 part C (feel + perf): platform queries go through a spatial hash
// (cell 160px) instead of scanning every plat per body per axis. Query
// results are sorted back into authored plat order, so collision
// resolution is bit-identical to the old brute-force scan (proven in
// tests/feel-perf.test.mjs against a brute-force oracle). The hash is
// rebuilt only when the plats array identity/length/ends change
// (region load, destructible break, backtrack barrier removal).

// ---------------------------------------------------------------- FEEL
// Measurable feel constants (v9 C). Rates marked [player] are the damp()
// rates player.js already applies (not owned by this slice); they are
// recorded here so tests can pin the resulting times and nobody tunes
// blind. Everything else is consumed by physics.js / loop.js directly.
export const FEEL = {
  // Horizontal: exponential damp toward target speed. time-to-90% =
  // ln(10)/rate: ground accel 0.135s, turn 0.089s, decel 0.256s,
  // air accel 0.307s, air decel 0.959s (air keeps momentum: distinct).
  ground: { accelRate: 17, turnRate: 26, decelRate: 9, run: 295 }, // [player]
  air: { accelRate: 7.5, decelRate: 2.4 },                          // [player]
  jump: { v: 692, grav: 1900, riseHeldMul: 1.0, riseReleasedMul: 1.25,
    apexMul: 0.55, apexBand: 90, fallMul: 1.65, fastFallMul: 2.15,
    maxFall: 980, fastFallMax: 1140, cut: 0.45, cutBelow: -260,
    coyote: 0.10, buffer: 0.12 },
  // Dash/roll sync [progression/player]: i-frames cover the fast part
  // of each profile; exit speed hands back to run without a dead stop.
  dash: { base: { time: 0.16, speed: 520, iframes: 0.12, exit: 260 },
    shadow: { time: 0.22, speed: 760, iframes: 0.26, exit: 300 },
    roll: { time: 0.32, v0: 472, v1: 302, iframes: 0.26 } },
  // Combat impact [progression]: hitstop/shake scale with poise damage.
  combat: { hitstopBase: 0.03, hitstopPerPoise: 0.03, hitstopMax: 0.14,
    shakeBase: 0.10, shakePerPoise: 0.07, shakeMax: 0.6,
    hitstopTimeScale: 0.06, slowmoTimeScale: 0.3 },
  camera: { lookVelMul: 0.34, lookMax: 92, dirBias: 26, k: 5.2,
    kReduced: 2.6, yK: 4.2, lookRate: 6, lookRateReduced: 2.6,
    bossBias: 0.18, bossClamp: 280 },
  shake: { decayPerSec: 1.8, ampPx: 11 }, // trauma^2 * ampPx in render
  stridePx: 118, // run cycle is distance-locked to this stride [player]
};
// Landing weight by impact speed: squash time, camera dip, dust, and
// the extra shake loop.js adds on top of player.js's own >560 shake.
// Calibrated to real landing speeds (simulateJump): tap jump ~554,
// medium ~760, full-hold jump ~889, fast-fall/long drop 980-1140.
// dust/shake are EXTRA on top of player.js's own >560 burst+shake.
export const LANDING_TIERS = [
  { name: 'soft',   maxVy: 560,      landT: 0.10, dip: 0, dust: 0,  shake: 0 },
  { name: 'firm',   maxVy: 800,      landT: 0.16, dip: 3, dust: 0,  shake: 0 },
  { name: 'heavy',  maxVy: 980,      landT: 0.22, dip: 4, dust: 6,  shake: 0 },
  { name: 'brutal', maxVy: Infinity, landT: 0.28, dip: 8, dust: 14, shake: 0.12 },
];
export function landingTier(vy) {
  const v = Math.abs(vy || 0);
  return LANDING_TIERS.find(t => v <= t.maxVy) || LANDING_TIERS[3];
}
// Seconds for an exponential damp at `rate` to cover `frac` of the gap.
export const dampTime = (rate, frac = 0.9) => -Math.log(1 - frac) / rate;
// Pure jump simulation using the exact gravity profile collide() applies
// (plus player.js's one-time jump cut on release). holdSec = how long
// jump stays held; Infinity = full hold. Returns height/airtime so
// variable-jump tuning is a number, not a vibe.
export function simulateJump(holdSec = Infinity, dt = 1 / 240) {
  const J = FEEL.jump;
  let y = 0, vy = -J.v, t = 0, apexT = 0, minY = 0, cut = false;
  while (t < 4) {
    const held = t < holdSec;
    if (!held && !cut && vy < J.cutBelow) { vy *= J.cut; cut = true; }
    const g = vy < 0
      ? J.grav * (Math.abs(vy) < J.apexBand
          ? (held ? J.apexMul : 0.9)
          : (held ? J.riseHeldMul : J.riseReleasedMul))
      : J.grav * J.fallMul;
    vy = Math.min(vy + g * dt, J.maxFall);
    y += vy * dt; t += dt;
    if (y < minY) { minY = y; apexT = t; }
    if (y >= 0 && vy > 0) break;
  }
  return { height: -minY, airTime: t, apexTime: apexT, landVy: vy };
}
// Foot planting: run phase advances by distance/stride, so the planted
// foot's ground speed is zero by construction when the sprite stride
// matches FEEL.stridePx. Returns the new phase + whether a contact
// pose (half-cycle) was crossed this step (footstep timing).
export function footPlant(phase, vx, dt) {
  const next = phase + Math.abs(vx) * dt / FEEL.stridePx;
  return { phase: next,
    contact: Math.floor(next * 2) !== Math.floor(phase * 2) };
}
// Camera target (loop.js smooths toward it): velocity lookahead +
// facing bias, boss framing bias, vertical velocity lead + landing dip.
export function cameraTarget(o) {
  const C = FEEL.camera;
  const look = clamp(o.vx * C.lookVelMul, -C.lookMax, C.lookMax) +
    (o.dir || 1) * C.dirBias;
  const focusX = o.bossX != null
    ? o.x * (1 - C.bossBias) +
      clamp(o.bossX, o.x - C.bossClamp, o.x + C.bossClamp) * C.bossBias
    : o.x;
  const tx = clamp(focusX - o.viewW / 2 + (o.look ?? look), 0,
    Math.max(0, o.worldW - o.viewW));
  const ty = clamp(o.y - 238 + clamp(o.vy * 0.045, -22, 30) +
    (o.landDip || 0), -252, 176);
  return { tx, ty, look };
}
// Adaptive quality (v9 C): sustained frame overrun steps the effective
// quality down (never above the user's setting); sustained headroom
// steps it back up. Hysteresis: 45 consecutive frames >20ms to drop,
// 240 consecutive <12.5ms to rise, so one spike (tab switch, GC) or a
// borderline 16-20ms cadence never flaps the profile.
export function createAdaptiveQuality(opts = {}) {
  const overMs = opts.overMs ?? 20, underMs = opts.underMs ?? 12.5;
  const overFrames = opts.overFrames ?? 45, underFrames = opts.underFrames ?? 240;
  const maxDrop = opts.maxDrop ?? 2;
  let offset = 0, over = 0, under = 0;
  return {
    get offset() { return offset; },
    step(frameMs) {
      if (!Number.isFinite(frameMs) || frameMs <= 0 || frameMs > 250) {
        over = 0; under = 0; return offset; } // spike/tab-switch: ignore
      if (frameMs > overMs) { over++; under = 0; }
      else if (frameMs < underMs) { under++; over = 0; }
      else { over = 0; under = 0; }
      if (over >= overFrames && offset > -maxDrop) { offset--; over = 0; }
      else if (under >= underFrames && offset < 0) { offset++; under = 0; }
      return offset;
    },
    reset() { offset = 0; over = 0; under = 0; },
  };
}

// ---------------------------------------------------------- spatial hash
export const HASH_CELL = 160;
export function buildSpatialHash(list, cell = HASH_CELL) {
  const map = new Map();
  for (let i = 0; i < list.length; i++) {
    const p = list[i];
    const cx0 = Math.floor(p[0] / cell), cx1 = Math.floor((p[0] + p[2]) / cell);
    // +16 bottom pad: one-way point test reaches p[1]+14 even if h<14,
    // and landing accepts a top up to 8px above the previous feet.
    const cy0 = Math.floor(p[1] / cell), cy1 = Math.floor((p[1] + p[3] + 16) / cell);
    for (let cx = cx0; cx <= cx1; cx++)
      for (let cy = cy0; cy <= cy1; cy++) {
        const k = (cx + 512) * 4096 + (cy + 512); // numeric key, no alloc
        let bucket = map.get(k);
        if (!bucket) map.set(k, bucket = []);
        bucket.push(i);
      }
  }
  return { list, cell, map, stamp: new Int32Array(list.length), gen: 0 };
}
// Candidate plat indices overlapping rect, deduped, in authored order,
// written into `out` (reused scratch: zero allocation per query).
export function querySpatialHash(hash, x0, y0, x1, y1, out = [], sort = true) {
  out.length = 0;
  const cell = hash.cell, gen = ++hash.gen;
  const cx0 = Math.floor(x0 / cell), cx1 = Math.floor(x1 / cell);
  const cy0 = Math.floor(y0 / cell), cy1 = Math.floor(y1 / cell);
  for (let cx = cx0; cx <= cx1; cx++)
    for (let cy = cy0; cy <= cy1; cy++) {
      const bucket = hash.map.get((cx + 512) * 4096 + (cy + 512));
      if (!bucket) continue;
      for (let i = 0; i < bucket.length; i++) {
        const idx = bucket[i];
        if (hash.stamp[idx] !== gen) { hash.stamp[idx] = gen; out.push(idx); }
      }
    }
  if (sort) out.sort((a, b) => a - b);
  return out;
}
// Convenience for tests/tools: build + query in one call.
export function queryPlats(list, x0, y0, x1, y1, out = []) {
  return querySpatialHash(buildSpatialHash(list), x0, y0, x1, y1, out);
}
let _hash = null, _hashList = null, _hashLen = -1, _hashFirst, _hashLast;
function liveHash() {
  if (_hashList !== plats || _hashLen !== plats.length ||
      _hashFirst !== plats[0] || _hashLast !== plats[plats.length - 1]) {
    _hash = buildSpatialHash(plats);
    _hashList = plats; _hashLen = plats.length;
    _hashFirst = plats[0]; _hashLast = plats[plats.length - 1];
  }
  return _hash;
}
// Query the live plats hash (cached; rebuilt only on region/mutation).
export function queryLivePlats(x0, y0, x1, y1, out = [], sort = true) {
  return querySpatialHash(liveHash(), x0, y0, x1, y1, out, sort);
}
// Scratch candidate buffers (separate per call site: collide's step-up
// headroom query nests inside its X-axis candidate loop).
const _candX = [], _candY = [], _candStep = [], _candSeg = [];

export function bodyOf(e){return e===P?{hw:9,hh:42}:e.type==='boss'?{hw:30,hh:58}
 :e.type==='brute'?{hw:17,hh:50}:(e.type==='wraith'||e.type==='shade')?{hw:11,hh:34}:{hw:11,hh:40}}
export function collide(e,dt){const {hw,hh}=bodyOf(e);
 const J=FEEL.jump, held=e===P&&actHeld('jump');
 const fastFall=e===P&&e.vy>=0&&!e.onG&&downHeld();
 const g=e!==P?T.grav
  :e.vy<0?T.grav*(Math.abs(e.vy)<J.apexBand?(held?J.apexMul:0.9)
      :(held?J.riseHeldMul:J.riseReleasedMul))
  :T.grav*(fastFall?J.fastFallMul:J.fallMul);
 if(e.type!=='wraith'&&e.type!=='shade')
  e.vy=Math.min(e.vy+g*dt,fastFall?J.fastFallMax:T.maxFall);
 const was=e.onG, fallVy=e.vy; e.wall=0;
 const hash=liveHash();
 // X axis vs solid platforms (hash candidates, authored order)
 e.x+=e.vx*dt;
 querySpatialHash(hash,e.x-hw,e.y,e.x+hw,e.y+hh,_candX);
 for(let ci=0;ci<_candX.length;ci++){const p=plats[_candX[ci]];if(!p[4])continue;
  if(e.x+hw>p[0]&&e.x-hw<p[0]+p[2]&&e.y+hh>p[1]+2&&e.y<p[1]+p[3]){
   // Step-up assist (audit9 #1): grounded body rises onto a ledge
   // <=18px above its feet instead of locking against a stair lip,
   // when the lifted position has headroom.
   const step=(was||e.onG)?stepUpFor(e.y+hh,p[1]):0;
   if(step){querySpatialHash(hash,e.x-hw,p[1]-hh,e.x+hw,p[1],_candStep);
    let headroom=true;
    for(let si=0;si<_candStep.length;si++){const q=plats[_candStep[si]];
     if(q[4]&&q!==p&&e.x+hw>q[0]&&e.x-hw<q[0]+q[2]&&
        p[1]-hh<q[1]+q[3]&&p[1]>q[1]+2){headroom=false;break}}
    if(headroom){e.y=p[1]-hh;continue}}
   if(e.vx>0){e.x=p[0]-hw;e.wall=1}else if(e.vx<0){e.x=p[0]+p[2]+hw;e.wall=-1}
   e.vx=0}}
 // Y axis vs solid + one-way ledges
 const prevBottom=e.y+hh;e.y+=e.vy*dt;e.onG=false;
 for(const m of movers){ // moving platforms carry the rider
  if(e.x+hw>m.x&&e.x-hw<m.x+m.w&&e.vy>=0&&prevBottom<=m.y+10&&e.y+hh>=m.y){
   e.y=m.y-hh;e.vy=0;e.onG=true;e.x+=(m.vx||0)*dt;e.y+=(m.vy||0)*dt}}
 querySpatialHash(hash,e.x-hw,Math.min(prevBottom,e.y)-10,
   e.x+hw,Math.max(prevBottom,e.y+hh)+10,_candY);
 for(let ci=0;ci<_candY.length;ci++){const p=plats[_candY[ci]];
  if(e.x+hw<=p[0]||e.x-hw>=p[0]+p[2])continue;
  if(e.vy>=0&&prevBottom<=p[1]+8&&e.y+hh>=p[1]){e.y=p[1]-hh;e.vy=0;e.onG=true}
  else if(p[4]&&e.vy<0&&prevBottom-hh>=p[1]+p[3]-8&&e.y<p[1]+p[3]){
   e.y=p[1]+p[3];e.vy=0}}
 // Landing stamp (v9 C): impact speed + tier for loop/render weight.
 if(!was&&e.onG&&fallVy>0){e._landVy=fallVy;
  e._landTier=landingTier(fallVy).name}
 if(e.y>H+110){ // pit (audit9 #22/#30)
  if(e===P){const sx=P.safeX??P.spawn;
   // pit damage pierces i-frames; rescue gets visible feedback
   hurtPlayer(14,true,null,{pierceIfr:true});
   if(!P.dead){P.x=sx;P.y=180;P.vx=P.vy=0;P.ifr=Math.max(P.ifr,1);
    P._pitFlash=0.15;sfx.land();burst(P.x,P.y+42,14,'#cfe4ff',130,0.5,120)}}
  else if(e.type==='boss'||e.type==='dummy'||e.miniboss){
   e.x=e.home??e.x;e.y=180;e.vx=e.vy=0;e.state='idle';e.st=0}
  else if(!e.dead){ // environmental kill: falls are lethal, souls pay
   e.y=H+40;hitEnemy(e,99999,0,{environmental:true})}}
 return was}
// Segment vs SOLID plats (audit9 #30 melee LOS + enemy perception):
// trimmed 14% at both ends so the floor either body stands against
// never blocks its own sight line. One-way ledges are see-through.
export function segmentBlocked(x0,y0,x1,y1,list=plats){
 const ax=x0+(x1-x0)*0.14,ay=y0+(y1-y0)*0.14;
 const bx=x0+(x1-x0)*0.86,by=y0+(y1-y0)*0.86;
 const cand=list===plats
  ?querySpatialHash(liveHash(),Math.min(ax,bx),Math.min(ay,by),
     Math.max(ax,bx),Math.max(ay,by),_candSeg,false) // any-hit: order-free
  :null;
 const n=cand?cand.length:list.length;
 for(let ci=0;ci<n;ci++){const pl=list[cand?cand[ci]:ci];if(!pl[4])continue;
  let tmin=0,tmax=1;const dx=bx-ax,dy=by-ay;
  const rx0=pl[0]+2,rx1=pl[0]+pl[2]-2,ry0=pl[1]+2,ry1=pl[1]+pl[3]-2;
  if(Math.abs(dx)<1e-6){if(ax<rx0||ax>rx1)continue}
  else{let ta=(rx0-ax)/dx,tb=(rx1-ax)/dx;
   if(ta>tb)[ta,tb]=[tb,ta];
   tmin=Math.max(tmin,ta);tmax=Math.min(tmax,tb);
   if(tmin>tmax)continue}
  if(Math.abs(dy)<1e-6){if(ay<ry0||ay>ry1)continue}
  else{let ta=(ry0-ay)/dy,tb=(ry1-ay)/dy;
   if(ta>tb)[ta,tb]=[tb,ta];
   tmin=Math.max(tmin,ta);tmax=Math.min(tmax,tb);
   if(tmin>tmax)continue}
  return true}
 return false}
// Point vs solid/one-way platform (projectiles).
export function pointHitsPlatform(x,y){
 const hash=liveHash();
 const bucket=hash.map.get((Math.floor(x/hash.cell)+512)*4096+
   (Math.floor(y/hash.cell)+512));
 if(!bucket)return false;
 for(let i=0;i<bucket.length;i++){const p=plats[bucket[i]];
  if(x>p[0]&&x<p[0]+p[2]&&y>p[1]&&y<p[1]+(p[4]?p[3]:14))return true}
 return false}

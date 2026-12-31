import { G,P } from '../core/state.js';
import { approach,rnd,clamp } from '../core/utils.js';
import { sfx } from '../audio.js';
// Audio asset stem for an enemy type ('cult' in-game = 'cultist' bank).
const audioType=e=>e.type==='cult'?'cultist':e.type;
import { collide,segmentBlocked,queryLivePlats } from '../engine/physics.js';
import { burst } from '../systems/particles.js';
import { hurtPlayer,tickStatus,dailyMul } from './player.js';
import { plats } from '../world/level.js';
import { updateBoss } from './boss.js';
import { makeEnemyProjectile,canCastAt,CAST_RANGE,tickPoiseRegen } from '../systems/progression.js';
import { scalingFor } from '../systems/difficulty.js';
import { factionEffects } from '../systems/morality.js';
// Distinct attack profiles (audit3 #22): thorn = root snare + vine whip,
// ember = lobbed ember bomb + flame jet + heat aura, brute = overhead
// slam + shoulder charge. No shared FSM numbers between them.
export const ENEMY_ATTACKS = {
  thorn: { windup: 0.7, whipRange: 96, whipDmg: 16, snareDmg: 10,
    status: 'bleed', buildup: 45, recover: 0.9, cd: 1.5, speed: 58 },
  ember: { windup: 0.75, jetRange: 110, jetDmg: 15, bombDmg: 18,
    status: 'burn', buildup: 50, recover: 1.0, cd: 1.8, speed: 48,
    auraRange: 64 },
  brute: { windup: 0.85, slamDmg: 24, chargeDmg: 20, recover: 1.05,
    cd: 1.6, speed: 52, chargeSpeed: 390 },
};
// Shieldbearer (v7.1): tower-shield knight. Frontal hits clang off in
// player.js hitEnemy (guard posture -> guard break); backstab x1.8 there.
// Slow advance behind the shield, shield-bash up close, limited turn rate
// so circling behind him is a real tactic. Factory for level.js placement:
//   { type:'shieldbearer', x: 2400, y: GY-44 }  (+ ENEMY_STATS entry below)
export const SHIELDBEARER = { hp: 96, poise: 7, souls: 150, h: 44,
  speed: 42, bashDmg: 16, bashRange: 58, windup: 0.62, recover: 1.0,
  cd: 1.5, turnDelay: 0.45, guard: 100 };
export function makeShieldbearer(spec = {}) {
  const elite = !!spec.elite, hp = Math.round((spec.hp || SHIELDBEARER.hp) *
    (elite ? 2.1 : 1));
  return { type: 'shieldbearer', x: spec.x || 0,
    y: spec.y ?? 318 - SHIELDBEARER.h, vx: 0, vy: 0, hp, maxhp: hp,
    poise: spec.poise || SHIELDBEARER.poise,
    maxPoise: spec.poise || SHIELDBEARER.poise, dir: spec.dir || -1,
    t: rnd() * 9, state: 'idle', st: 0, cd: 0, hurt: 0, home: spec.x || 0,
    dead: false, hitDone: false, alert: 0, elite,
    souls: Math.round(SHIELDBEARER.souls * (elite ? 3 : 1)), status: {},
    guard: SHIELDBEARER.guard, guardT: 9, turnT: 0, _sbInit: true };
}
// Enemy FSMs (game-ai): perceive -> decide -> act. Husk swordsman, cultist
// caster, wraith flyer (swoop), brute armored (overhead slam, high poise).
// Stagger interrupts any state; separation stops stacking.
// Separation (v9 C): entity spatial hash (64px cells, rebuilt per pass
// into reused buckets) instead of the O(n^2) all-pairs scan; neighbour
// indices are visited in authored order so pushes match the old scan.
// Wall test goes through the platform hash in physics.js.
const _sepBuckets=new Map(),_sepCand=[],_sepPlatCand=[],_sepUsed=[];
function sepPush(e,o){
 const d=e.x-o.x;if(Math.abs(d)>=34||Math.abs(e.y-o.y)>=50)return;
 const push=Math.sign(d||1)*(34-Math.abs(d))*0.5;
 const nx=e.x+push; // audit2 #7: never separate through a solid wall
 queryLivePlats(nx-11,e.y,nx+11,e.y+40,_sepPlatCand,false); // any-hit
 let blocked=false;
 for(let i=0;i<_sepPlatCand.length;i++){const pl=plats[_sepPlatCand[i]];
  if(pl[4]&&nx+11>pl[0]&&nx-11<pl[0]+pl[2]&&
    e.y+40>pl[1]+2&&e.y<pl[1]+pl[3]&&
    !(e.x+11>pl[0]&&e.x-11<pl[0]+pl[2])){blocked=true;break}}
 if(!blocked)e.x=nx}
export function separate(e,list=G.enemies){
 for(const o of list){
  if(o===e||o.dead||o.type==='wraith'||o.type==='shade'||o.type==='dummy')continue;
  sepPush(e,o)}}
// One pass for every grounded enemy near focusX (loop.js calls this
// once per sim step; replaces its per-enemy separate() loop).
export function separateAll(list=G.enemies,focusX=P.x,range=980){
 const CELL=64;
 for(let i=0;i<_sepUsed.length;i++)_sepUsed[i].length=0;
 _sepUsed.length=0;
 for(let i=0;i<list.length;i++){const o=list[i];
  if(o.dead||o.type==='wraith'||o.type==='shade'||o.type==='dummy')continue;
  const k=(Math.floor(o.x/CELL)+512)*4096+(Math.floor(o.y/CELL)+512);
  let b=_sepBuckets.get(k);if(!b)_sepBuckets.set(k,b=[]);
  if(!b.length)_sepUsed.push(b);
  b.push(i)}
 for(let i=0;i<list.length;i++){const e=list[i];
  if(e.dead||e.type==='wraith'||e.type==='shade'||e.type==='dummy')continue;
  if(Math.abs(e.x-focusX)>=range)continue;
  _sepCand.length=0;
  const cx=Math.floor(e.x/CELL),cy=Math.floor(e.y/CELL);
  for(let gx=cx-1;gx<=cx+1;gx++)for(let gy=cy-1;gy<=cy+1;gy++){
   const b=_sepBuckets.get((gx+512)*4096+(gy+512));if(!b)continue;
   for(let j=0;j<b.length;j++)if(b[j]!==i)_sepCand.push(b[j])}
  _sepCand.sort((a,b)=>a-b); // authored order = old scan order
  for(let j=0;j<_sepCand.length;j++)sepPush(e,list[_sepCand[j]])}}
// Ledge awareness (v8 multi-height combat): a ground enemy chasing
// across a balcony/terrace stops at the edge instead of walking off
// into the pit (which used to teleport it home and break encounters).
// Charges/slams (state active) still commit — that is the punish window.
export function groundAhead(e,dir,list=plats){
 const feet=e.y+(e.h||40),probe=e.x+dir*26;
 return list.some(pl=>probe>pl[0]-2&&probe<pl[0]+pl[2]+2&&
  Math.abs(pl[1]-feet)<26)}
// Hitbox sector (audit6): melee hits land inside a facing sector, not a
// rectangle — standing above/behind the swing arc is safe, standing in
// the arc at any height inside it is not. Angle from the enemy's facing
// horizontal to the hero's centre.
export function inSector(e,range,halfDeg=55){
 const dx=P.x-e.x,dy=(P.y+21)-(e.y+(e.h||40)/2);
 const dist=Math.hypot(dx,dy);if(dist>range+12)return false;
 if(dist<20)return true; // body contact always connects
 const ang=Math.atan2(Math.abs(dy),dx*e.dir)*180/Math.PI;
 return ang<=halfDeg}
// Encounter director (audit6): cap simultaneous committed attackers so a
// lock-in reads as pressure, not a blender. Melee windup/active near the
// hero holds a token (2, or 3 when a miniboss/elite is in the fight);
// ranged casters share 1 token. Enemies without a token keep approaching
// / holding position and retry when a slot frees.
export function directorAllows(e,kind='melee'){
 const ranged=t=>t==='cult'||t==='acolyte';
 // audit7: the CURRENT attacker counts too — an elite/miniboss asking
 // for a slot raises the melee cap itself (it was skipped as o===e, so
 // the big-fight cap only applied to everyone else). The main boss
 // (G.boss, not in G.enemies) also counts while it is committed.
 let used=0,big=!!(e.miniboss||e.elite);
 const boss=G.boss;
 if(boss&&boss!==e&&!boss.dead&&(boss.awake||boss.state==='windup'||
   boss.state==='active'))big=true;
 for(const o of G.enemies){if(o===e||o.dead)continue;
  if(o.miniboss||o.elite)big=true;
  if(o.state!=='windup'&&o.state!=='active')continue;
  if(Math.abs(o.x-P.x)>520)continue;
  if(kind==='ranged'?ranged(o.type):!ranged(o.type)&&o.type!=='dummy')used++}
 return used<(kind==='ranged'?1:big?3:2)}
// Line of sight (audit7): true segment-vs-AABB test from the enemy's
// eye to the hero's chest against SOLID plats only (one-way ledges are
// see-through). The old test only caught a tall plat lying wholly
// between the two x positions, so partial walls, walls touching either
// body, and height differences (hero on a balcony) all leaked vision.
// The segment is trimmed 14% at both ends so the floor/wall either
// body stands against never blocks its own sight line.
export function losBlocked(e,list=plats,px=P.x,py=P.y){
 return segmentBlocked(e.x,e.y+(e.h||40)*0.35,px,py+18,list)}
export function perceives(e,range=260){range*=dailyMul('sightMul'); // fog
 const dx=P.x-e.x,dy=Math.abs(P.y-e.y);
 if(Math.abs(dx)>range||dy>110)return false;
 const facing=Math.sign(dx)===e.dir||Math.abs(dx)<70;
 const heard=(P.noise||0)>0.5&&Math.abs(dx)<range*0.8;
 if(!facing&&!heard)return false;
 return !losBlocked(e)}
// Encounter roles (audit9 #16): in a pack only holders press; strafers
// hold 150-200px and sidestep, so fights stop being a conga line.
// Solo enemies always press. Role is authored (spec.role) or derived
// deterministically from home so packs split without level edits.
export function roleOf(e){
 if(e.role)return e.role;
 if(!e._role)e._role=['holder','strafer','holder','strafer']
   [Math.abs(Math.round((e.home||0)/137))%4];
 return e._role}
export function packSize(){let n=0;
 for(const o of G.enemies)if(!o.dead&&o.type!=='dummy'&&
   Math.abs(o.x-P.x)<460&&(o.alert>0.2||o._aggroT>0))n++;
 return n}
// Returns a strafe/hold velocity for non-holders in a pack, else null.
export function roleVelocity(e,dx,adx,speed){
 if(packSize()<2||roleOf(e)==='holder')return null;
 const dir=Math.sign(dx)||e.dir;
 if(adx<145)return groundAhead(e,-dir)?-dir*speed*0.8:0; // back off
 if(adx>215)return null; // close to the holding ring first
 const side=Math.sin(e.t*0.9+(e.home||0)*0.01)>0?1:-1; // strafe
 return groundAhead(e,side)?side*speed*0.55:0}
// audit7: separation runs ONCE per sim step in engine/loop.js (its pass
// covers every grounded enemy incl. casters/staggered); FSMs here must
// not call separate() again — that was the double-push.
export function updateEnemy(e,dt){if(e.dead)return;e.t+=dt;
 if(e.type==='dummy'){if(e.hurt>0)e.hurt-=dt;if(e.state==='stagger'){e.st+=dt;if(e.st>=0.8){e.state='idle';e.st=0}}return}
 if(e.hurt>0)e.hurt-=dt;if(e.cd>0)e.cd-=dt;tickStatus(e,dt,false);
 tickPoiseRegen(e,dt); // audit9 #14
 if(e._shatterCD>0)e._shatterCD-=dt;
 if(e._retreatT>0)e._retreatT-=dt;
 if(e._jumpCD>0)e._jumpCD-=dt;
 if(e.hp<=0&&!e.dead&&e.type!=='dummy'){e.dead=true}
 const dx=P.x-e.x,adx=Math.abs(dx),dy=Math.abs(P.y-e.y);
 const setSt=s=>{e.state=s;e.st=0;e.hitDone=false;
  if(s==='windup')e._teleKind=e._nextTele||'melee'};
 // Aggro memory (audit9 #30): losing sight (jump on a box, dy spike)
 // no longer resets the encounter for 5s.
 if(adx<360&&dy<210&&!losBlocked(e))e._aggroT=5;
 else if(e._aggroT>0)e._aggroT-=dt;
 e._sees=perceives(e,340)||(e._aggroT>0&&adx<440&&!losBlocked(e));
 // Heavy knockback slide (audit9 #22): physics owns the body briefly.
 if(e._kbT>0){e._kbT-=dt;e.vx=approach(e.vx,0,900*dt);
  if(e.type!=='wraith'&&e.type!=='shade')collide(e,dt);
  if(e._kbT>0)return}
 // Vertical nav (audit9 #16): ground enemies jump up toward a hero
 // camping a ledge instead of pacing underneath forever.
 if(e.onG&&e.state==='idle'&&e._sees&&P.y<e.y-72&&adx<190&&
    !(e._jumpCD>0)&&e.type!=='cult'&&e.type!=='acolyte'&&
    e.type!=='wraith'&&e.type!=='shade'&&e.type!=='boss'){
  e.vy=-640;e.vx=Math.sign(dx)*150;e._jumpCD=1.7;e.onG=false}
 if(e.state==='stagger'){e.st+=dt;e.vx=approach(e.vx,0,2400*dt);
  if(e.type!=='wraith')collide(e,dt);
  if(e.st>=(e.staggerDur||1.15)){setSt('idle');e.poise=e.maxPoise;
   e.staggerDur=undefined;e.cd=Math.max(e.cd,0.5)}return}
 if(e.type==='husk'){
  // Two attacks (audit9 #15): slash + roll-read delayed slash that
  // punishes panic rolls; elite chains a 3-slash string (#39).
  const dmgMul=e.damageMul??scalingFor(G.S,G.progress).enemyDamageMul;
  if(e.state==='windup'){e.st+=dt;e.vx=0;
    const tele=e.atkName==='delayed'?0.85:e.elite?0.4:0.55;
    if(e.st>=tele){setSt('active');e.dir=Math.sign(dx)||e.dir;
      sfx.enemyAttack(audioType(e),e.x,e.y)}}
  else if(e.state==='active'){e.st+=dt;
    e.vx=e.dir*(e.atkName==='delayed'?265:185);
    if(!e.hitDone&&inSector(e,52,55)){e.hitDone=true;
      hurtPlayer(Math.round(((e.elite?19:14)+
        (e.atkName==='delayed'?3:0))*dmgMul),false,e.x)}
    if(e.st>=0.14){
      const chainMax=e.elite?2:0;
      if((e.combo||0)<chainMax&&adx<96&&dy<70){e.combo=(e.combo||0)+1;
        e.atkName='slash';e.dir=Math.sign(dx)||e.dir;
        setSt('windup');sfx.enemyTelegraph(audioType(e),e.x,e.y)}
      else{if(!e.hitDone)e._retreatT=0.8; // whiff: give ground
        setSt('recover');e.cd=0.9+rnd()*0.5}}}
  else if(e.state==='recover'){e.st+=dt;e.vx=approach(e.vx,0,2600*dt);
    if(e.st>=0.7){setSt('idle');e.combo=0}}
  else{const see=e._sees;
    if(see)e.alert=Math.min(1,e.alert+dt*3);else e.alert=Math.max(0,e.alert-dt);
    const rolling=P.rollT!==undefined||P.dashT!==undefined;
    if(see&&rolling&&adx>55&&adx<185&&dy<70&&e.cd<=0&&directorAllows(e)){
      e.atkName='delayed';e._nextTele='melee';e.dir=Math.sign(dx)||e.dir;
      setSt('windup');sfx.enemyTelegraph(audioType(e),e.x,e.y)}
    else if(see&&e._retreatT>0&&adx<150){
      e.dir=Math.sign(dx)||e.dir;
      e.vx=groundAhead(e,-e.dir)?-e.dir*105:0}
    else if(see&&adx>38){e.dir=Math.sign(dx);
      const rv=roleVelocity(e,dx,adx,74);
      const dropDown=P.y>e.y+60; // vertical nav: drop to hero's level
      e.vx=rv!==null?rv:(groundAhead(e,e.dir)||dropDown)?e.dir*74:0;
      G.combatT=Math.max(G.combatT,1.5)}
    else if(see&&e.cd<=0&&directorAllows(e)){e.atkName='slash';
      e._nextTele='melee';e.dir=Math.sign(dx)||e.dir;
      setSt('windup');sfx.enemyTelegraph(audioType(e),e.x,e.y)}
    else{e.vx=Math.sin(e.t*0.7)*28;e.dir=e.vx>=0?1:-1;
      if(Math.abs(e.x-e.home)>115){e.vx=Math.sign(e.home-e.x)*44;
        e.dir=Math.sign(e.vx)}
      if(e.vx&&!groundAhead(e,Math.sign(e.vx)))e.vx=0}}
  collide(e,dt)}
 else if(e.type==='cult'||e.type==='acolyte'){
  // Two attacks (audit9 #15): bolt + point-blank nova (cult: knockback
  // ring; acolyte: sunburst that also mends nearby allies). Casts are
  // capped inside the screen and need LOS (#26); casters hop back
  // when crowded and only face the hero while aggro (#30).
  const dmgMul=e.damageMul??scalingFor(G.S,G.progress).enemyDamageMul;
  if(e._sees)e.dir=dx>0?1:-1;
  else if(Math.sin(e.t*0.5)>0.98)e.dir=-e.dir;
  e.vx=approach(e.vx,0,1600*dt);
  if(e.state==='windup'){e.st+=dt;
    const tele=e.atkName==='nova'?0.55:0.8;
    if(e.st>=tele){setSt('recover');sfx.enemyAttack(audioType(e),e.x,e.y);
      if(e.atkName==='nova'){
        burst(e.x,e.y+20,30,e.type==='acolyte'?'#ffe9a8':'#b060ff',
          240,0.6,0,3,{dir:0,spread:6.28,streak:true});
        if(adx<100&&dy<80){hurtPlayer(Math.round(10*dmgMul),false,e.x,
          {guardBreak:true,status:e.type==='cult'?'curse':null,buildup:25});
          P.vx=Math.sign(dx||1)*330;P.vy=Math.min(P.vy,-160)}
        if(e.type==='acolyte')for(const o of G.enemies){
          if(o!==e&&!o.dead&&Math.abs(o.x-e.x)<170&&o.hp<o.maxhp){
            o.hp=Math.min(o.maxhp,o.hp+14);
            burst(o.x,o.y+16,8,'#ffe9a8',90,0.6,-60,2)}}}
      else{const tof=Math.abs(dx)/350;
        const tx=P.x+clamp(P.vx,-260,260)*tof*0.75;
        const ty=P.y+18+clamp(P.vy,-400,400)*tof*0.4;
        G.projectiles.push(makeEnemyProjectile({x:e.x+e.dir*18,y:e.y+14,
         vx:(tx-(e.x+e.dir*18))/Math.max(tof,0.2),
         vy:clamp((ty-(e.y+14))/Math.max(tof,0.2)-45*tof,-220,220),
         kind:e.type==='acolyte'?'holy':'curse', source:e.type,
         damage:Math.round(12*dmgMul),
         damageType:e.type==='acolyte'?'holy':'curse',
         status:e.type==='acolyte'?null:'curse',buildup:30}))}}}
  else if(e.state==='recover'){e.st+=dt;
    if(e.elite&&!e.combo&&e.st>=0.55&&canCastAt(adx,dy)&&!losBlocked(e)){
      e.combo=1;e.atkName='bolt';e._nextTele='ranged';
      setSt('windup');sfx.enemyTelegraph(audioType(e),e.x,e.y)}
    else if(e.st>=1.1){setSt('idle');e.cd=2.2;e.combo=0}}
  else if(e._sees&&adx<88&&dy<80&&e.cd<=0&&directorAllows(e)){
    e.atkName='nova';e._nextTele='unblockable';
    setSt('windup');sfx.enemyTelegraph(audioType(e),e.x,e.y);G.combatT=3}
  else if(canCastAt(adx,dy)&&e.cd<=0&&directorAllows(e,'ranged')&&
      e._sees&&!losBlocked(e)){
    e.atkName='bolt';e._nextTele='ranged';
    setSt('windup');sfx.enemyTelegraph(audioType(e),e.x,e.y);G.combatT=3}
  else if(e._sees&&adx<95&&e.onG&&!(e._hopCD>0)){ // hop back
    e._hopCD=1.2;e.vy=-270;e.vx=-Math.sign(dx||1)*190;e.onG=false}
  if(e._hopCD>0)e._hopCD-=dt;
  collide(e,dt)}
 else if(e.type==='wraith'||e.type==='shade'){ // hover, telegraph, swoop, climb back
  const hoverY=(e.homeY??196)+Math.sin(e.t*2.2)*14;
  if(e.state==='windup'){e.st+=dt;e.vx=approach(e.vx,0,900*dt);
    e.vy=approach(e.vy,(hoverY-26-e.y)*3,900*dt);
    if(e.st>=(e.atkName==='feint'?0.45:0.6)){setSt('active');
      sfx.enemyAttack(audioType(e),e.x,e.y);
      if(e.atkName==='teleport'){ // shade: appear behind the hero
        burst(e.x,e.y+18,18,'#a678ff',170,0.5,0,2);
        e.x=P.x-P.dir*44;e.y=P.y-6;e.dir=P.dir;
        burst(e.x,e.y+18,18,'#a678ff',170,0.5,0,2);
        e.vx=e.dir*300;e.vy=0}
      else{e.vx=Math.sign(dx)*430;e.vy=clamp((P.y+16-e.y)*2.4,-60,340)}}}
  else if(e.state==='active'){e.st+=dt;
    if(!e.hitDone&&adx<34&&dy<48){e.hitDone=true;hurtPlayer(Math.round(13*(e.damageMul??scalingFor(G.S,G.progress).enemyDamageMul)),false,e.x,{status:e.type==='shade'?'corruption':null,buildup:35})}
    // Wraith feint (audit9 #15): the first swoop cancels at 50% into
    // a short re-telegraph, then the real swoop comes.
    if(e.atkName==='feint'&&e.st>=0.18&&!e.hitDone){
      e.atkName='swoop';e._nextTele='melee';setSt('windup');e.st=0.3;
      e.vx=-Math.sign(dx||1)*170;e.vy=-230;
      sfx.enemyTelegraph(audioType(e),e.x,e.y)}
    else if(e.st>=0.55){if(!e.hitDone)e._retreatT=0.8;
      setSt('recover');e.cd=1.4+rnd()}}
  else if(e.state==='recover'){e.st+=dt;
    e.vx=approach(e.vx,Math.sign(e.home-e.x)*130,700*dt);
    e.vy=approach(e.vy,(hoverY-e.y)*3.2,900*dt);
    // audit7 elite flyer: second swoop chained off the climb-back
    if(e.elite&&!e.combo&&e.st>=0.6&&adx<320&&dy<200){
      e.combo=1;e.dir=dx>0?1:-1;setSt('windup');
      sfx.enemyTelegraph(audioType(e),e.x,e.y)}
    else if(e.st>=1.0){setSt('idle');e.combo=0}}
  else{e.dir=dx>0?1:-1;
    e.vx=approach(e.vx,clamp(dx*0.55,-95,95),500*dt);
    e.vy=approach(e.vy,(hoverY-e.y)*3.2,900*dt);
    if(adx<300*dailyMul('sightMul')&&dy<190&&e.cd<=0&&e._sees){
      // alternate identity attacks, never the same twice in a row
      const pair=e.type==='shade'?['swoop','teleport']:['swoop','feint'];
      e.atkName=e.lastAtk===pair[0]?pair[1]:pair[0];
      if(e.atkName==='teleport'&&adx<110)e.atkName='swoop';
      e.lastAtk=e.atkName;e._nextTele='melee';
      setSt('windup');sfx.enemyTelegraph(audioType(e),e.x,e.y);G.combatT=3}}
  e.x+=e.vx*dt;e.y+=e.vy*dt;e.onG=false;
  e.x=clamp(e.x,30,(G.regionData?.width||5600)-30);e.y=clamp(e.y,16,436)}
 else if(e.type==='shieldbearer'){const A=SHIELDBEARER,
   sc=scalingFor(G.S,G.progress);
  if(!e._sbInit){e._sbInit=true;e.guard=A.guard;e.guardT=9;e.turnT=0;
   // defensive: level.js ENEMY_STATS has no shieldbearer yet, so a bare
   // region spec spawns with husk stats — upgrade to real stats once.
   if(e.maxhp<A.hp&&!e.elite){e.hp=e.maxhp=A.hp;e.poise=e.maxPoise=A.poise;
    e.souls=Math.max(e.souls||0,A.souls)}}
  e.guardT=(e.guardT||0)+dt; // guard posture regens if left alone
  if(e.guardT>3)e.guard=Math.min(A.guard,(e.guard??A.guard)+26*dt);
  const see=e._sees,behind=see&&Math.sign(dx)!==e.dir&&adx>26;
  if(e.state==='windup'){e.st+=dt;e.vx=approach(e.vx,0,2000*dt);
    const tele=(e.atkName==='thrust'?0.5:A.windup)*sc.telegraphMul;
    if(e.st>=tele){setSt('active');sfx.enemyAttack(audioType(e),e.x,e.y);
      e.vx=e.dir*(e.atkName==='thrust'?250:330)}}
  else if(e.state==='active'){e.st+=dt;e.vx=approach(e.vx,e.dir*60,1600*dt);
    const reach=e.atkName==='thrust'?88:A.bashRange;
    if(!e.hitDone&&inSector(e,reach,50)){
      e.hitDone=true;hurtPlayer(Math.max(1,Math.round(
       (e.atkName==='thrust'?14:A.bashDmg)*(e.damageMul??sc.enemyDamageMul))),
       false,e.x,{guardBreak:e.atkName!=='thrust'})}
    if(e.st>=(e.atkName==='thrust'?0.3:0.34)){
      // audit7 elite shieldbearer: second bash chained off the first
      if(e.elite&&!e.combo&&adx<A.bashRange+46&&dy<70){e.combo=1;
        setSt('windup');sfx.enemyTelegraph(audioType(e),e.x,e.y)}
      else{if(!e.hitDone)e._retreatT=0.8;
        setSt('recover');e.cd=A.cd*sc.cooldownMul}}}
  else if(e.state==='recover'){e.st+=dt;e.vx=approach(e.vx,0,2400*dt);
    if(e.st>=A.recover){setSt('idle');e.combo=0}}
  else if(see){G.combatT=Math.max(G.combatT,2);
    e.alert=Math.min(1,e.alert+dt*3);
    if(behind){ // heavy shield: turning takes time — backstab window
      e.turnT=(e.turnT||0)+dt;e.vx=approach(e.vx,0,1800*dt);
      if(e.turnT>=A.turnDelay){e.dir=Math.sign(dx);e.turnT=0}}
    else{e.turnT=0;
      if(e._retreatT>0&&adx<130)e.vx=groundAhead(e,-e.dir)?-e.dir*60:0;
      else if(adx>92)e.vx=(groundAhead(e,e.dir)||P.y>e.y+60)?e.dir*A.speed:0;
      else if(e.cd<=0&&directorAllows(e)){
        // spear thrust owns mid-range, shield bash owns close (#15)
        e.atkName=adx>A.bashRange+10?'thrust':'bash';
        e._nextTele=e.atkName==='bash'?'unblockable':'melee';
        setSt('windup');sfx.enemyTelegraph(audioType(e),e.x,e.y)}
      else e.vx=approach(e.vx,0,1800*dt)}}
  else{e.alert=Math.max(0,e.alert-dt);
    e.vx=Math.sin(e.t*0.5)*16; // slow patrol, shield always up
    if(Math.abs(e.x-e.home)>90)e.vx=Math.sign(e.home-e.x)*30;
    if(Math.abs(e.vx)>4)e.dir=e.vx>=0?1:-1;
    // audit7 edge: patrol/home-return halts at ledges like the advance
    if(e.vx&&!groundAhead(e,Math.sign(e.vx)))e.vx=0}
  collide(e,dt)}
 else if(e.type==='thorn'||e.type==='ember'||e.type==='brute'){
  const A=ENEMY_ATTACKS[e.type], sc=scalingFor(G.S,G.progress);
  const dmg=n=>Math.max(1,Math.round(n*(e.damageMul??sc.enemyDamageMul)));
  // ember heat aura: standing close builds burn (identity, not shared)
  if(e.type==='ember'&&adx<A.auraRange&&dy<60&&P.ifr<=0){
    e.auraT=(e.auraT||0)+dt;
    if(e.auraT>0.8){e.auraT=0;hurtPlayer(dmg(4),false,e.x,{status:'burn',buildup:22})}}
  if(e.state==='windup'){e.st+=dt;e.vx=0;
    if(e.st>=A.windup*sc.telegraphMul*(e.elite?0.82:1)){setSt('active');sfx.enemyAttack(audioType(e),e.x,e.y);
      if(e.atkName==='slam'){e.vy=-330;e.vx=e.dir*210}
      else if(e.atkName==='charge'){e.vx=e.dir*A.chargeSpeed}
      else if(e.atkName==='snare'){ // thorn root snare: ground projectile
        G.projectiles.push(makeEnemyProjectile({x:e.x+e.dir*20,y:300,
          vx:e.dir*300,vy:0,kind:'root',ground:true,source:'thorn',
          damage:dmg(A.snareDmg),damageType:'physical',
          status:'bleed',buildup:A.buildup}))} // attack sound already played above (was double)
      else if(e.atkName==='bomb'){ // ember lobbed bomb, led target
        const tof=Math.max(0.45,adx/330);
        G.projectiles.push(makeEnemyProjectile({x:e.x+e.dir*16,y:e.y+8,
          vx:(P.x-(e.x+e.dir*16))/tof,vy:-190,kind:'flame',source:'ember',
          damage:dmg(A.bombDmg),damageType:'fire',
          status:'burn',buildup:A.buildup}))} // attack sound already played above (was double)
      else if(e.atkName==='jet'){ // ember flame jet cone
        if(inSector(e,A.jetRange,42)){e.hitDone=true;
          hurtPlayer(dmg(A.jetDmg),false,e.x,
          {status:'burn',buildup:A.buildup})}}
      else if(e.atkName==='whip'){ // thorn vine whip, mid range
        if(inSector(e,A.whipRange,48)){e.hitDone=true;
          hurtPlayer(dmg(A.whipDmg),false,e.x,
          {status:'bleed',buildup:A.buildup})}}}}
  else if(e.state==='active'){e.st+=dt;
    if(e.atkName==='charge'){
      if(!e.hitDone&&adx<44&&dy<60){e.hitDone=true;
        hurtPlayer(dmg(A.chargeDmg),false,e.x,{guardBreak:true})}
      // Elite brute (audit9 #39): charge into a wall bounces into slam.
      if(e.elite&&e.wall!==0&&e.st>0.08){e.atkName='slam';
        e.dir=-e.wall;e.vx=e.dir*240;e.vy=-430;e.st=0.2;e.hitDone=false;
        burst(e.x,e.y+30,20,'#d7e2f0',190,0.6,120,2);
        sfx.enemyAttack(audioType(e),e.x,e.y)}
      else if(e.st>=0.45){if(!e.hitDone)e._retreatT=0.8;
        setSt('recover');e.cd=A.cd*sc.cooldownMul}}
    else if(e.atkName==='slam'){
      if(e.onG&&e.st>0.2&&!e.hitDone){e.hitDone=true;sfx.land();
        G.trauma=Math.min(1,G.trauma+0.4);
        if(adx<86&&P.onG)hurtPlayer(dmg(A.slamDmg),false,e.x,{guardBreak:true});
        setSt('recover');e.cd=A.cd*sc.cooldownMul}}
    else if(e.st>=0.22){if(!e.hitDone)e._retreatT=0.8;
      setSt('recover');e.cd=A.cd*sc.cooldownMul}}
  else if(e.state==='recover'){e.st+=dt;e.vx=approach(e.vx,0,2600*dt);
    if(e.st>=A.recover)setSt('idle')}
  else{const see=e._sees;
    const aggro=1+(e.type==='shade'||e.type==='acolyte'
      ?factionEffects(G.progress).abyssAggro:0);
    if(see&&e._retreatT>0&&adx<160){e.dir=Math.sign(dx)||e.dir;
      e.vx=groundAhead(e,-e.dir)?-e.dir*A.speed:0}
    else if(see&&adx>74){e.dir=Math.sign(dx);
      const rv=roleVelocity(e,dx,adx,A.speed);
      e.vx=rv!==null?rv:(groundAhead(e,e.dir)||P.y>e.y+60)
        ?e.dir*A.speed*aggro:0;G.combatT=Math.max(G.combatT,2)}
    else if(see&&e.cd<=0&&directorAllows(e)){e.dir=Math.sign(dx)||e.dir;
      // pick by identity + range, never the same shared attack.
      // audit7 elite pattern: never repeat the same attack twice in a
      // row — an elite alternates its two identity attacks even when
      // range alone would pick the same one again.
      const pair=e.type==='thorn'?['snare','whip']
        :e.type==='ember'?['bomb','jet']:['charge','slam'];
      const far=e.type==='thorn'?120:e.type==='ember'?150:170;
      e.atkName=adx>far?pair[0]:pair[1];
      if(e.elite&&e.lastAtk===e.atkName)
        e.atkName=pair[0]===e.atkName?pair[1]:pair[0];
      // projectile attacks need LOS; through a wall, close instead
      if((e.atkName==='snare'||e.atkName==='bomb')&&losBlocked(e))
        e.atkName=pair[1];
      e.lastAtk=e.atkName;
      e._nextTele=(e.atkName==='slam'||e.atkName==='charge')
        ?'unblockable':(e.atkName==='snare'||e.atkName==='bomb')
        ?'ranged':'melee';
      setSt('windup');sfx.enemyTelegraph(audioType(e),e.x,e.y)}
    else e.vx=approach(e.vx,0,1400*dt)}
  collide(e,dt)}
 else if(e.type==='boss')return updateBoss(e,dt);
}

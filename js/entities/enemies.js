import { G,P } from '../core/state.js';
import { approach,rnd,clamp } from '../core/utils.js';
import { sfx } from '../audio.js';
// Audio asset stem for an enemy type ('cult' in-game = 'cultist' bank).
const audioType=e=>e.type==='cult'?'cultist':e.type;
import { collide } from '../engine/physics.js';
import { hurtPlayer,tickStatus,dailyMul } from './player.js';
import { plats } from '../world/level.js';
import { updateBoss } from './boss.js';
import { makeEnemyProjectile } from '../systems/progression.js';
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
export function separate(e){for(const o of G.enemies){
 if(o===e||o.dead||o.type==='wraith'||o.type==='shade'||o.type==='dummy')continue;
 const d=e.x-o.x;if(Math.abs(d)<34&&Math.abs(e.y-o.y)<50){
  const push=Math.sign(d||1)*(34-Math.abs(d))*0.5;
  const nx=e.x+push; // audit2 #7: never separate through a solid wall
  const blocked=plats.some(pl=>pl[4]&&nx+11>pl[0]&&nx-11<pl[0]+pl[2]&&
    e.y+40>pl[1]+2&&e.y<pl[1]+pl[3]&&!(e.x+11>pl[0]&&e.x-11<pl[0]+pl[2]));
  if(!blocked)e.x=nx}}}
// Ledge awareness (v8 multi-height combat): a ground enemy chasing
// across a balcony/terrace stops at the edge instead of walking off
// into the pit (which used to teleport it home and break encounters).
// Charges/slams (state active) still commit — that is the punish window.
export function groundAhead(e,dir){
 const feet=e.y+(e.h||40),probe=e.x+dir*26;
 return plats.some(pl=>probe>pl[0]-2&&probe<pl[0]+pl[2]+2&&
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
 let used=0,big=false;
 for(const o of G.enemies){if(o===e||o.dead)continue;
  if(o.miniboss||o.elite)big=true;
  if(o.state!=='windup'&&o.state!=='active')continue;
  if(Math.abs(o.x-P.x)>520)continue;
  if(kind==='ranged'?ranged(o.type):!ranged(o.type)&&o.type!=='dummy')used++}
 return used<(kind==='ranged'?1:big?3:2)}
export function perceives(e,range=260){range*=dailyMul('sightMul'); // fog
 const dx=P.x-e.x,dy=Math.abs(P.y-e.y);
 if(Math.abs(dx)>range||dy>110)return false;
 const facing=Math.sign(dx)===e.dir||Math.abs(dx)<70;
 const heard=(P.noise||0)>0.5&&Math.abs(dx)<range*0.8;
 if(!facing&&!heard)return false;
 // line of sight: solid plat between enemy and player blocks vision
 const x0=Math.min(e.x,P.x),x1=Math.max(e.x,P.x);
 return !plats.some(pl=>pl[4]&&pl[1]<e.y+20&&pl[0]>x0&&pl[0]+pl[2]<x1&&pl[3]>60)}
export function updateEnemy(e,dt){if(e.dead)return;e.t+=dt;
 if(e.type==='dummy'){if(e.hurt>0)e.hurt-=dt;if(e.state==='stagger'){e.st+=dt;if(e.st>=0.8){e.state='idle';e.st=0}}return}
 if(e.hurt>0)e.hurt-=dt;if(e.cd>0)e.cd-=dt;tickStatus(e,dt,false);
 if(e.hp<=0&&!e.dead&&e.type!=='dummy'){e.dead=true}
 const dx=P.x-e.x,adx=Math.abs(dx),dy=Math.abs(P.y-e.y);
 const setSt=s=>{e.state=s;e.st=0;e.hitDone=false};
 if(e.state==='stagger'){e.st+=dt;e.vx=approach(e.vx,0,2400*dt);
  if(e.type!=='wraith')collide(e,dt);
  if(e.st>=(e.staggerDur||1.15)){setSt('idle');e.poise=e.maxPoise;
   e.staggerDur=undefined;e.cd=Math.max(e.cd,0.5)}return}
 if(e.type==='husk'){
  if(e.state==='windup'){e.st+=dt;e.vx=0;
    if(e.st>=0.55){setSt('active');sfx.enemyAttack(audioType(e),e.x,e.y)}}
  else if(e.state==='active'){e.st+=dt;e.vx=e.dir*185;
    if(!e.hitDone&&inSector(e,52,55)){e.hitDone=true;hurtPlayer(Math.round((e.elite?19:14)*scalingFor(G.S,G.progress).enemyDamageMul),false,e.x)}
    if(e.st>=0.14){setSt('recover');e.cd=0.9+rnd()*0.5}}
  else if(e.state==='recover'){e.st+=dt;e.vx=approach(e.vx,0,2600*dt);
    if(e.st>=0.7)setSt('idle')}
  else{const see=perceives(e,250);
    if(see)e.alert=Math.min(1,e.alert+dt*3);else e.alert=Math.max(0,e.alert-dt);
    if(see&&adx>38){e.dir=Math.sign(dx);e.vx=groundAhead(e,e.dir)?e.dir*74:0;G.combatT=Math.max(G.combatT,1.5)}
    else if(see&&e.cd<=0&&directorAllows(e)){e.dir=Math.sign(dx)||e.dir;setSt('windup');sfx.enemyTelegraph(audioType(e),e.x,e.y)}
    else{e.vx=Math.sin(e.t*0.7)*28;e.dir=e.vx>=0?1:-1;
      if(!groundAhead(e,e.dir))e.vx=0;
      if(Math.abs(e.x-e.home)>115)e.vx=Math.sign(e.home-e.x)*44}}
  collide(e,dt);separate(e)}
 else if(e.type==='cult'||e.type==='acolyte'){e.dir=dx>0?1:-1;e.vx=0;collide(e,dt);
  if(e.state==='windup'){e.st+=dt;
    if(e.st>=0.8){setSt('recover');sfx.enemyAttack(audioType(e),e.x,e.y);
      const tof=Math.abs(dx)/350; // audit2 #9: lead the target
      const tx=P.x+clamp(P.vx,-260,260)*tof*0.75;
      const ty=P.y+18+clamp(P.vy,-400,400)*tof*0.4;
      G.projectiles.push(makeEnemyProjectile({x:e.x+e.dir*18,y:e.y+14,
       vx:(tx-(e.x+e.dir*18))/Math.max(tof,0.2),
       vy:clamp((ty-(e.y+14))/Math.max(tof,0.2)-45*tof,-220,220),
       kind:e.type==='acolyte'?'holy':'curse', source:e.type,
       damage:Math.round(12*scalingFor(G.S,G.progress).enemyDamageMul),
       damageType:e.type==='acolyte'?'holy':'curse',
       status:e.type==='acolyte'?null:'curse',buildup:30}))}}
  else if(e.state==='recover'){e.st+=dt;if(e.st>=1.1){setSt('idle');e.cd=2.2}}
  else if(adx>110&&adx<470&&dy<130&&e.cd<=0&&directorAllows(e,'ranged')&&perceives(e,480)){
    setSt('windup');sfx.enemyTelegraph(audioType(e),e.x,e.y);G.combatT=3}}
 else if(e.type==='wraith'||e.type==='shade'){ // hover, telegraph, swoop, climb back
  const hoverY=(e.homeY??196)+Math.sin(e.t*2.2)*14;
  if(e.state==='windup'){e.st+=dt;e.vx=approach(e.vx,0,900*dt);
    e.vy=approach(e.vy,(hoverY-26-e.y)*3,900*dt);
    if(e.st>=0.6){setSt('active');sfx.enemyAttack(audioType(e),e.x,e.y);
      e.vx=Math.sign(dx)*430;e.vy=clamp((P.y+16-e.y)*2.4,-60,340)}}
  else if(e.state==='active'){e.st+=dt;
    if(!e.hitDone&&adx<34&&dy<48){e.hitDone=true;hurtPlayer(Math.round(13*scalingFor(G.S,G.progress).enemyDamageMul),false,e.x,{status:e.type==='shade'?'corruption':null,buildup:35})}
    if(e.st>=0.55){setSt('recover');e.cd=1.4+rnd()}}
  else if(e.state==='recover'){e.st+=dt;
    e.vx=approach(e.vx,Math.sign(e.home-e.x)*130,700*dt);
    e.vy=approach(e.vy,(hoverY-e.y)*3.2,900*dt);
    if(e.st>=1.0)setSt('idle')}
  else{e.dir=dx>0?1:-1;
    e.vx=approach(e.vx,clamp(dx*0.55,-95,95),500*dt);
    e.vy=approach(e.vy,(hoverY-e.y)*3.2,900*dt);
    if(adx<300*dailyMul('sightMul')&&dy<190&&e.cd<=0){setSt('windup');sfx.enemyTelegraph(audioType(e),e.x,e.y);G.combatT=3}}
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
  const see=perceives(e,300),behind=see&&Math.sign(dx)!==e.dir&&adx>26;
  if(e.state==='windup'){e.st+=dt;e.vx=approach(e.vx,0,2000*dt);
    if(e.st>=A.windup*sc.telegraphMul){setSt('active');sfx.enemyAttack(audioType(e),e.x,e.y);
      e.vx=e.dir*330}}
  else if(e.state==='active'){e.st+=dt;e.vx=approach(e.vx,e.dir*60,1600*dt);
    if(!e.hitDone&&inSector(e,A.bashRange,50)){
      e.hitDone=true;hurtPlayer(Math.max(1,Math.round(
       A.bashDmg*sc.enemyDamageMul)),false,e.x,{guardBreak:true})}
    if(e.st>=0.34){setSt('recover');e.cd=A.cd*sc.cooldownMul}}
  else if(e.state==='recover'){e.st+=dt;e.vx=approach(e.vx,0,2400*dt);
    if(e.st>=A.recover)setSt('idle')}
  else if(see){G.combatT=Math.max(G.combatT,2);
    e.alert=Math.min(1,e.alert+dt*3);
    if(behind){ // heavy shield: turning takes time — backstab window
      e.turnT=(e.turnT||0)+dt;e.vx=approach(e.vx,0,1800*dt);
      if(e.turnT>=A.turnDelay){e.dir=Math.sign(dx);e.turnT=0}}
    else{e.turnT=0;
      if(adx>A.bashRange+6)e.vx=groundAhead(e,e.dir)?e.dir*A.speed:0; // advance behind shield, halt at ledges
      else if(e.cd<=0&&directorAllows(e)){setSt('windup');sfx.enemyTelegraph(audioType(e),e.x,e.y)}
      else e.vx=approach(e.vx,0,1800*dt)}}
  else{e.alert=Math.max(0,e.alert-dt);
    e.vx=Math.sin(e.t*0.5)*16; // slow patrol, shield always up
    if(Math.abs(e.x-e.home)>90)e.vx=Math.sign(e.home-e.x)*30;
    if(Math.abs(e.vx)>4)e.dir=e.vx>=0?1:-1}
  collide(e,dt);separate(e)}
 else if(e.type==='thorn'||e.type==='ember'||e.type==='brute'){
  const A=ENEMY_ATTACKS[e.type], sc=scalingFor(G.S,G.progress);
  const dmg=n=>Math.max(1,Math.round(n*sc.enemyDamageMul));
  // ember heat aura: standing close builds burn (identity, not shared)
  if(e.type==='ember'&&adx<A.auraRange&&dy<60&&P.ifr<=0){
    e.auraT=(e.auraT||0)+dt;
    if(e.auraT>0.8){e.auraT=0;hurtPlayer(dmg(4),false,e.x,{status:'burn',buildup:22})}}
  if(e.state==='windup'){e.st+=dt;e.vx=0;
    if(e.st>=A.windup*sc.telegraphMul){setSt('active');sfx.enemyAttack(audioType(e),e.x,e.y);
      if(e.atkName==='slam'){e.vy=-330;e.vx=e.dir*210}
      else if(e.atkName==='charge'){e.vx=e.dir*A.chargeSpeed}
      else if(e.atkName==='snare'){ // thorn root snare: ground projectile
        G.projectiles.push(makeEnemyProjectile({x:e.x+e.dir*20,y:300,
          vx:e.dir*300,vy:0,kind:'root',ground:true,source:'thorn',
          damage:dmg(A.snareDmg),damageType:'physical',
          status:'bleed',buildup:A.buildup}));sfx.enemyAttack(audioType(e),e.x,e.y)}
      else if(e.atkName==='bomb'){ // ember lobbed bomb, led target
        const tof=Math.max(0.45,adx/330);
        G.projectiles.push(makeEnemyProjectile({x:e.x+e.dir*16,y:e.y+8,
          vx:(P.x-(e.x+e.dir*16))/tof,vy:-190,kind:'flame',source:'ember',
          damage:dmg(A.bombDmg),damageType:'fire',
          status:'burn',buildup:A.buildup}));sfx.enemyAttack(audioType(e),e.x,e.y)}
      else if(e.atkName==='jet'){ // ember flame jet cone
        if(inSector(e,A.jetRange,42))hurtPlayer(dmg(A.jetDmg),false,e.x,
          {status:'burn',buildup:A.buildup});
        e.hitDone=true}
      else if(e.atkName==='whip'){ // thorn vine whip, mid range
        if(inSector(e,A.whipRange,48))hurtPlayer(dmg(A.whipDmg),false,e.x,
          {status:'bleed',buildup:A.buildup});
        e.hitDone=true}}}
  else if(e.state==='active'){e.st+=dt;
    if(e.atkName==='charge'){
      if(!e.hitDone&&adx<44&&dy<60){e.hitDone=true;
        hurtPlayer(dmg(A.chargeDmg),false,e.x,{guardBreak:true})}
      if(e.st>=0.45){setSt('recover');e.cd=A.cd*sc.cooldownMul}}
    else if(e.atkName==='slam'){
      if(e.onG&&e.st>0.2&&!e.hitDone){e.hitDone=true;sfx.land();
        G.trauma=Math.min(1,G.trauma+0.4);
        if(adx<86&&P.onG)hurtPlayer(dmg(A.slamDmg),false,e.x,{guardBreak:true});
        setSt('recover');e.cd=A.cd*sc.cooldownMul}}
    else if(e.st>=0.22){setSt('recover');e.cd=A.cd*sc.cooldownMul}}
  else if(e.state==='recover'){e.st+=dt;e.vx=approach(e.vx,0,2600*dt);
    if(e.st>=A.recover)setSt('idle')}
  else{const see=perceives(e,310);
    const aggro=1+(e.type==='shade'||e.type==='acolyte'
      ?factionEffects(G.progress).abyssAggro:0);
    if(see&&adx>74){e.dir=Math.sign(dx);e.vx=groundAhead(e,e.dir)?e.dir*A.speed*aggro:0;G.combatT=Math.max(G.combatT,2)}
    else if(see&&e.cd<=0&&directorAllows(e)){e.dir=Math.sign(dx)||e.dir;
      // pick by identity + range, never the same shared attack
      e.atkName=e.type==='thorn'?(adx>120?'snare':'whip')
        :e.type==='ember'?(adx>150?'bomb':'jet')
        :(adx>170?'charge':'slam');
      setSt('windup');sfx.enemyTelegraph(audioType(e),e.x,e.y)}
    else e.vx=approach(e.vx,0,1400*dt)}
  collide(e,dt);separate(e)}
 else if(e.type==='boss')return updateBoss(e,dt);
}

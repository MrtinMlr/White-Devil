import { G,P } from '../core/state.js';
import { approach,rnd,clamp } from '../core/utils.js';
import { sfx } from '../audio.js';
import { collide } from '../engine/physics.js';
import { hurtPlayer,tickStatus } from './player.js';
import { plats } from '../world/level.js';
import { updateBoss } from './boss.js';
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
export function perceives(e,range=260){const dx=P.x-e.x,dy=Math.abs(P.y-e.y);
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
  if(e.st>=1.15){setSt('idle');e.poise=e.maxPoise;e.cd=Math.max(e.cd,0.5)}return}
 if(e.type==='husk'){
  if(e.state==='windup'){e.st+=dt;e.vx=0;
    if(e.st>=0.55){setSt('active');sfx.swing()}}
  else if(e.state==='active'){e.st+=dt;e.vx=e.dir*185;
    if(!e.hitDone&&(P.x-e.x)*e.dir>0&&(P.x-e.x)*e.dir<52&&dy<56){e.hitDone=true;hurtPlayer(e.elite?19:14,false,e.x)}
    if(e.st>=0.14){setSt('recover');e.cd=0.9+rnd()*0.5}}
  else if(e.state==='recover'){e.st+=dt;e.vx=approach(e.vx,0,2600*dt);
    if(e.st>=0.7)setSt('idle')}
  else{const see=perceives(e,250);
    if(see)e.alert=Math.min(1,e.alert+dt*3);else e.alert=Math.max(0,e.alert-dt);
    if(see&&adx>38){e.dir=Math.sign(dx);e.vx=e.dir*74;G.combatT=Math.max(G.combatT,1.5)}
    else if(see&&e.cd<=0){e.dir=Math.sign(dx)||e.dir;setSt('windup');sfx.telegraph()}
    else{e.vx=Math.sin(e.t*0.7)*28;e.dir=e.vx>=0?1:-1;
      if(Math.abs(e.x-e.home)>115)e.vx=Math.sign(e.home-e.x)*44}}
  collide(e,dt);separate(e)}
 else if(e.type==='cult'||e.type==='acolyte'){e.dir=dx>0?1:-1;e.vx=0;collide(e,dt);
  if(e.state==='windup'){e.st+=dt;
    if(e.st>=0.8){setSt('recover');sfx.shoot();
      const tof=Math.abs(dx)/350; // audit2 #9: lead the target
      const tx=P.x+clamp(P.vx,-260,260)*tof*0.75;
      const ty=P.y+18+clamp(P.vy,-400,400)*tof*0.4;
      G.projectiles.push({x:e.x+e.dir*18,y:e.y+14,
       vx:(tx-(e.x+e.dir*18))/Math.max(tof,0.2),
       vy:clamp((ty-(e.y+14))/Math.max(tof,0.2)-45*tof,-220,220),t:0,
       kind:e.type==='acolyte'?'holy':'curse'})}}
  else if(e.state==='recover'){e.st+=dt;if(e.st>=1.1){setSt('idle');e.cd=2.2}}
  else if(adx>110&&adx<470&&dy<130&&e.cd<=0&&perceives(e,480)){
    setSt('windup');sfx.telegraph();G.combatT=3}}
 else if(e.type==='wraith'||e.type==='shade'){ // hover, telegraph, swoop, climb back
  const hoverY=196+Math.sin(e.t*2.2)*14;
  if(e.state==='windup'){e.st+=dt;e.vx=approach(e.vx,0,900*dt);
    e.vy=approach(e.vy,(hoverY-26-e.y)*3,900*dt);
    if(e.st>=0.6){setSt('active');sfx.swing();
      e.vx=Math.sign(dx)*430;e.vy=clamp((P.y+16-e.y)*2.4,-60,340)}}
  else if(e.state==='active'){e.st+=dt;
    if(!e.hitDone&&adx<34&&dy<48){e.hitDone=true;hurtPlayer(13,false,e.x,{status:e.type==='shade'?'corruption':null,buildup:35})}
    if(e.st>=0.55){setSt('recover');e.cd=1.4+rnd()}}
  else if(e.state==='recover'){e.st+=dt;
    e.vx=approach(e.vx,Math.sign(e.home-e.x)*130,700*dt);
    e.vy=approach(e.vy,(hoverY-e.y)*3.2,900*dt);
    if(e.st>=1.0)setSt('idle')}
  else{e.dir=dx>0?1:-1;
    e.vx=approach(e.vx,clamp(dx*0.55,-95,95),500*dt);
    e.vy=approach(e.vy,(hoverY-e.y)*3.2,900*dt);
    if(adx<300&&dy<190&&e.cd<=0){setSt('windup');sfx.telegraph();G.combatT=3}}
  e.x+=e.vx*dt;e.y+=e.vy*dt;e.onG=false;
  e.x=clamp(e.x,30,(G.regionData?.width||5600)-30);e.y=clamp(e.y,60,300)}
 else if(e.type==='brute'||e.type==='thorn'||e.type==='ember'){
  if(e.state==='windup'){e.st+=dt;e.vx=0;
    if(e.st>=0.85){setSt('active');sfx.swing();e.vy=-330;e.vx=e.dir*210}}
  else if(e.state==='active'){e.st+=dt;
    if(e.onG&&!e.hitDone){e.hitDone=true;sfx.land();
      G.trauma=Math.min(1,G.trauma+0.4);
      if(adx<86&&P.onG)hurtPlayer(e.type==='brute'?24:19,false,e.x,{guardBreak:e.type==='brute',status:e.type==='ember'?'burn':e.type==='thorn'?'bleed':null,buildup:40});
      setSt('recover');e.cd=1.6}}
  else if(e.state==='recover'){e.st+=dt;e.vx=approach(e.vx,0,2600*dt);
    if(e.st>=1.05)setSt('idle')}
  else{const see=perceives(e,310);
    if(see&&adx>74){e.dir=Math.sign(dx);e.vx=e.dir*52;G.combatT=Math.max(G.combatT,2)}
    else if(see&&e.cd<=0){e.dir=Math.sign(dx)||e.dir;setSt('windup');sfx.telegraph()}
    else e.vx=approach(e.vx,0,1400*dt)}
  collide(e,dt);separate(e)}
 else if(e.type==='boss')return updateBoss(e,dt);
}

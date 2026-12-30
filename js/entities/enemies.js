import { G,P } from '../core/state.js';
import { approach,rnd } from '../core/utils.js';
import { sfx } from '../audio.js';
import { collide } from '../engine/physics.js';
import { hurtPlayer } from './player.js';
import { updateBoss } from './boss.js';
// Husk swordsman + cultist caster FSMs: idle -> windup telegraph -> active -> recover.
export function updateEnemy(e,dt){if(e.dead)return;e.t+=dt;
 if(e.hurt>0)e.hurt-=dt;if(e.cd>0)e.cd-=dt;
 const dx=P.x-e.x,adx=Math.abs(dx),dy=Math.abs(P.y-e.y);
 const setSt=s=>{e.state=s;e.st=0;e.hitDone=false};
 if(e.type==='husk'){
  if(e.state==='windup'){e.st+=dt;e.vx=0;
    if(e.st>=0.55){setSt('active');sfx.swing()}}
  else if(e.state==='active'){e.st+=dt;e.vx=e.dir*185;
    if(!e.hitDone&&adx<52&&dy<56){e.hitDone=true;hurtPlayer(14,false,e.x)}
    if(e.st>=0.14){setSt('recover');e.cd=0.9+rnd()*0.5}}
  else if(e.state==='recover'){e.st+=dt;e.vx=approach(e.vx,0,2600*dt);
    if(e.st>=0.7)setSt('idle')}
  else{const see=adx<230&&dy<90;
    if(see&&adx>38){e.dir=Math.sign(dx);e.vx=e.dir*72;G.combatT=Math.max(G.combatT,1.5)}
    else if(see&&e.cd<=0){e.dir=Math.sign(dx)||e.dir;setSt('windup');sfx.telegraph()}
    else{e.vx=Math.sin(e.t*0.7)*30;e.dir=e.vx>=0?1:-1;
      if(Math.abs(e.x-e.home)>110)e.x+=(e.home-e.x)*0.008}}
  collide(e,dt)}
 else if(e.type==='cult'){e.dir=dx>0?1:-1;e.vx=0;collide(e,dt);
  if(e.state==='windup'){e.st+=dt;
    if(e.st>=0.8){setSt('recover');sfx.shoot();
      G.projectiles.push({x:e.x+e.dir*18,y:e.y+14,vx:e.dir*360,vy:-30,t:0})}}
  else if(e.state==='recover'){e.st+=dt;if(e.st>=1.1){setSt('idle');e.cd=2.2}}
  else if(adx>140&&adx<440&&dy<110&&e.cd<=0){setSt('windup');sfx.telegraph();G.combatT=3}}

 else if(e.type==='boss')return updateBoss(e,dt);
}

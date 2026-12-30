import { G,P } from '../core/state.js';
import { clamp,approach,rnd } from '../core/utils.js';
import { sfx } from '../audio.js';
import { collide } from '../engine/physics.js';
import { hurtPlayer } from './player.js';
// Gate Guardian: 3 phases, combo strings grow with phase, faster telegraphs.
export function updateBoss(e,dt){const dx=P.x-e.x,adx=Math.abs(dx),dy=Math.abs(P.y-e.y);
 const setSt=s=>{e.state=s;e.st=0;e.hitDone=false};
{if(!e.awake){collide(e,dt);return}
  if(e.state==='stagger'){e.st+=dt;e.vx=approach(e.vx,0,2400*dt);collide(e,dt);
   if(e.st>=1.7){setSt('idle');e.poise=e.maxPoise;e.cd=0.7}return}
  e.phase=e.hp<e.maxhp*0.35?3:e.hp<e.maxhp*0.65?2:1;
  const spd=e.phase===3?185:e.phase===2?152:135;
  const tele=e.phase===3?0.45:e.phase===2?0.55:0.65;
  if(e.state==='windup'){e.st+=dt;e.vx=0;
    if(e.st>=tele){setSt('active');sfx.swing()}}
  else if(e.state==='active'){e.st+=dt;e.vx=e.dir*(e.phase===3?330:285);
    if(!e.hitDone&&adx<66&&dy<84){e.hitDone=true;hurtPlayer(e.phase===3?27:22,false,e.x)}
    if(e.st>=0.16){e.comboLeft=(e.comboLeft||0)-1;
      if(e.comboLeft>0&&adx<190){setSt('windup');e.st=tele*0.45}
      else{setSt('recover');e.cd=0.8}}}
  else if(e.state==='recover'){e.st+=dt;e.vx=approach(e.vx,0,2200*dt);
    if(e.st>=(e.phase===1?0.9:0.8))setSt('idle')}
  else if(adx>84){e.dir=Math.sign(dx);e.vx=e.dir*spd}
  else if(e.cd<=0){e.dir=Math.sign(dx)||e.dir;
    e.comboLeft=e.phase;setSt('windup');sfx.telegraph()}
  else e.vx=0;
  if(e.phase>=2&&rnd()<0.004&&e.onG&&e.state==='idle'){e.vy=-560;e.vx=e.dir*230}
  collide(e,dt);e.x=clamp(e.x,4820,5400);
  document.querySelector('#bossbar i').style.width=
   clamp(e.hp/e.maxhp*100,0,100)+'%'}
}

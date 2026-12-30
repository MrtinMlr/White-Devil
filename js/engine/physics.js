import { G,P } from '../core/state.js';
import { H } from '../core/utils.js';
import { plats,T } from '../world/level.js';
import { actHeld } from '../input.js';
import { hurtPlayer } from '../entities/player.js';
// Fixed-step AABB vs platforms, asymmetric gravity + apex hang (platformer/physics-tuning).
export function collide(e,dt){const hh=e===P?42:(e.type==='boss'?58:40),
 hw=e===P?9:(e.type==='boss'?30:11);
 const g=e!==P?T.grav:e.vy>0?T.grav*T.fallMul:
   (Math.abs(e.vy)<90&&actHeld('jump'))?T.grav*T.apexMul:T.grav;
 e.vy=Math.min(e.vy+g*dt,T.maxFall);
 e.x+=e.vx*dt;e.y+=e.vy*dt;const was=e.onG;e.onG=false;
 for(const p of plats){if(e.x+hw>p[0]&&e.x-hw<p[0]+p[2]){
  const prev=e.y+hh-e.vy*dt;
  if(e.vy>=0&&prev<=p[1]+10&&e.y+hh>=p[1]){e.y=p[1]-hh;e.vy=0;e.onG=true}}}
 if(e.y>H+120){e.y=120;e.vy=0;if(e===P)hurtPlayer(16,true)}
 return was}

import { G,P } from '../core/state.js';
import { H } from '../core/utils.js';
import { plats,T,movers } from '../world/level.js';
import { actHeld } from '../input.js';
import { hurtPlayer } from '../entities/player.js';
// Axis-separated AABB collision (v5 audit fix): solid ground blocks sides +
// ceilings; floating ledges are one-way (land from above, pass from below).
// Entity body: x = centre, y = top. plats: [x,y,w,h,solid]
export function bodyOf(e){return e===P?{hw:9,hh:42}:e.type==='boss'?{hw:30,hh:58}
 :e.type==='brute'?{hw:17,hh:50}:(e.type==='wraith'||e.type==='shade')?{hw:11,hh:34}:{hw:11,hh:40}}
export function collide(e,dt){const {hw,hh}=bodyOf(e);
 const g=e!==P?T.grav:e.vy>0?T.grav*T.fallMul:
   (Math.abs(e.vy)<90&&actHeld('jump'))?T.grav*T.apexMul:T.grav;
 if(e.type!=='wraith'&&e.type!=='shade')e.vy=Math.min(e.vy+g*dt,T.maxFall);
 const was=e.onG;e.wall=0;
 // X axis vs solid platforms
 e.x+=e.vx*dt;
 for(const p of plats){if(!p[4])continue;
  if(e.x+hw>p[0]&&e.x-hw<p[0]+p[2]&&e.y+hh>p[1]+2&&e.y<p[1]+p[3]){
   if(e.vx>0){e.x=p[0]-hw;e.wall=1}else if(e.vx<0){e.x=p[0]+p[2]+hw;e.wall=-1}
   e.vx=0}}
 // Y axis vs solid + one-way ledges
 const prevBottom=e.y+hh;e.y+=e.vy*dt;e.onG=false;
 for(const m of movers){ // moving platforms carry the rider
  if(e.x+hw>m.x&&e.x-hw<m.x+m.w&&e.vy>=0&&prevBottom<=m.y+10&&e.y+hh>=m.y){
   e.y=m.y-hh;e.vy=0;e.onG=true;e.x+=(m.vx||0)*dt;e.y+=(m.vy||0)*dt}}
 for(const p of plats){
  if(e.x+hw<=p[0]||e.x-hw>=p[0]+p[2])continue;
  if(e.vy>=0&&prevBottom<=p[1]+8&&e.y+hh>=p[1]){e.y=p[1]-hh;e.vy=0;e.onG=true}
  else if(p[4]&&e.vy<0&&prevBottom-hh>=p[1]+p[3]-8&&e.y<p[1]+p[3]){
   e.y=p[1]+p[3];e.vy=0}}
 if(e.y>H+110){ // pit: damage + return to last safe ground, never soft-lock
  if(e===P){const sx=P.safeX??P.spawn;hurtPlayer(14,true);
   if(!P.dead){P.x=sx;P.y=180;P.vx=P.vy=0;P.ifr=Math.max(P.ifr,1)}}
  else{e.x=e.home??e.x;e.y=180;e.vx=e.vy=0;e.state='idle';e.st=0}}
 return was}
// Point vs solid/one-way platform (projectiles).
export function pointHitsPlatform(x,y){return plats.some(p=>
 x>p[0]&&x<p[0]+p[2]&&y>p[1]&&y<p[1]+(p[4]?p[3]:14))}

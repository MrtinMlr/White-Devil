import { G,P } from '../core/state.js';
import { H } from '../core/utils.js';
import { plats,T,movers } from '../world/level.js';
import { actHeld } from '../input.js';
import { hurtPlayer, hitEnemy } from '../entities/player.js';
import { burst } from '../systems/particles.js';
import { sfx } from '../audio.js';
import { stepUpFor } from '../systems/progression.js';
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
   // Step-up assist (audit9 #1): grounded body rises onto a ledge
   // <=18px above its feet instead of locking against a stair lip,
   // when the lifted position has headroom.
   const step=(was||e.onG)?stepUpFor(e.y+hh,p[1]):0;
   if(step&&!plats.some(q=>q[4]&&q!==p&&e.x+hw>q[0]&&e.x-hw<q[0]+q[2]&&
      p[1]-hh<q[1]+q[3]&&p[1]>q[1]+2)){e.y=p[1]-hh;continue}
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
 for(const pl of list){if(!pl[4])continue;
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
export function pointHitsPlatform(x,y){return plats.some(p=>
 x>p[0]&&x<p[0]+p[2]&&y>p[1]&&y<p[1]+(p[4]?p[3]:14))}

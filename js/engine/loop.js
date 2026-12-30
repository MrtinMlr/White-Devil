import { G,P } from '../core/state.js';
import { W,H,clamp,lerp,rnd } from '../core/utils.js';
import { WORLD } from '../world/level.js';
import { updatePlayer,hurtPlayer } from '../entities/player.js';
import { pointHitsPlatform } from './physics.js';
import { updateEnemy } from '../entities/enemies.js';
import { setMusicIntensity } from '../audio.js';
import { burst,POOL } from '../systems/particles.js';
import { updateHUD } from '../ui/hud.js';
import { latchInputs } from '../input.js';
import { draw } from '../render.js';
// Fixed 60Hz simulation step, camera, weather, particles (performance-optimization: pooling+culling).
export function update(dt){G.time+=dt;
 if(G.state==='play'){G.playTime=(G.playTime||0)+dt;updatePlayer(dt);
  G.enemies.forEach(e=>{if(Math.abs(e.x-P.x)<980)updateEnemy(e,dt);
   else if(!e.dead){e.cd=Math.max(0,e.cd-dt);e.hurt=Math.max(0,e.hurt-dt);
     if(e.state!=='idle'&&e.state!=='sleep'){e.state='idle';e.st=0;e.vx=0}}});
  if(G.boss)updateEnemy(G.boss,dt);
  if(G.combatT>0){G.combatT-=dt;if(!G.boss||!G.boss.awake||G.bossDead)
    setMusicIntensity(G.combatT>0?1:0)}
  G.projectiles=G.projectiles.filter(p=>{p.t+=dt;p.x+=p.vx*dt;p.y+=p.vy*dt;p.vy+=90*dt;
   if(rnd()<.65)burst(p.x,p.y,1,'#b060ff',8,0.28,0,2);
   if(pointHitsPlatform(p.x,p.y)){burst(p.x,p.y,10,'#b060ff',90,0.4,60,2);return false}
   if(Math.abs(p.x-P.x)<16&&p.y>P.y&&p.y<P.y+44){
     hurtPlayer(12,false,p.x-p.vx*0.02);return false}
   return p.t<4&&p.y<440});
  const tx=clamp(P.x-W/2+P.dir*46,0,WORLD-W);
  G.cam.x=lerp(G.cam.x,tx,1-Math.pow(0.0018,dt));
  G.cam.y=lerp(G.cam.y,clamp(P.y-238,-46,26),1-Math.pow(0.004,dt));
  updateHUD()}
 const snowN=G.S.parts===0?30:G.S.parts===1?70:125;
 while(G.snow.length<snowN)G.snow.push({x:rnd()*W,y:rnd()*H,v:16+rnd()*36,ph:rnd()*9,sz:rnd()<.24?3:2});
 G.snow.length=Math.min(G.snow.length,snowN);
 G.snow.forEach(s=>{s.y+=s.v*dt;s.x+=(-19+Math.sin(G.time*1.9+s.ph)*17)*dt;
  if(s.y>H+4){s.y=-4;s.x=rnd()*W}if(s.x<-4)s.x=W+4});
 if(G.state==='play'&&rnd()<.10*(G.S.parts+1)/3)
  burst(G.cam.x+rnd()*W,H-20-rnd()*80,1,rnd()<.72?'#e07840':'#f2d38a',26,1.6,-26,2);
 POOL.forEach(p=>{if(!p.on)return;p.life-=dt;p.x+=p.vx*dt;p.y+=p.vy*dt;
  p.vy+=p.g*dt;if(p.life<=0)p.on=false});
 G.floaters=G.floaters.filter(f=>{f.t+=dt;f.y-=34*dt;return f.t<0.85})}

export const STEP=1/60;let acc=0,last=performance.now();
export function stepSim(dt){if(G.hitstop>0){G.hitstop-=dt;dt*=0.06}
 if(G.state==='menu'||G.state==='play')update(dt);
 else{G.time+=dt;
  G.snow.forEach(s=>{s.y+=s.v*dt;s.x-=18*dt;if(s.y>H+4){s.y=-4;s.x=rnd()*W}})}}
export function startLoop(){
 function frame(now){requestAnimationFrame(frame);
  let dtR=Math.min((now-last)/1000,0.05);last=now;
  latchInputs();
  acc+=dtR;let n=0;
  while(acc>=STEP&&n<4){stepSim(STEP);acc-=STEP;n++}
  if(n===4)acc=0;
  G.trauma=Math.max(0,G.trauma-dtR*1.8);
  draw()}
 requestAnimationFrame(frame);
}

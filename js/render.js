import { G,P } from './core/state.js';
import { W,H,clamp,hash } from './core/utils.js';
import { I18N } from './core/i18n.js';
import { GY,plats,shrines,T } from './world/level.js';
import { px,dither,glowDither } from './art/pixel.js';
import { bakeBackground,drawBackground,drawGroundSegment,drawShrine,deadTree } from './art/background.js';
import { drawHero,drawEnemySprite,drawWounded,heroPose } from './art/sprites.js';
import { POOL } from './systems/particles.js';
export const cv=document.getElementById('cv'),ctx=cv.getContext('2d');
ctx.imageSmoothingEnabled=false;
const BG=bakeBackground();
// Scene rendering: parallax, world props, actors, particles, vignette.
export function drawWorld(){
 const cx=G.cam.x,cy=G.cam.y;
 plats.forEach(p=>{const x=p[0]-cx,y=p[1]-cy;
  if(x+p[2]<-30||x>W+30)return;
  const ground=p[1]>=GY;
  drawGroundSegment(ctx,x,y,p[2],{worldX:p[0],
    depth:ground?H-y+60:18,supports:ground})});
 /* environmental storytelling: tombstones, broken crosses, banners */
 for(let i=0;i<80;i++){const wx=i*72+hash(i*3)*40,x=Math.round(wx-cx);
  if(x<-30||x>W+30)continue;
  const onGround=plats.some(p=>p[1]>=GY&&wx>p[0]&&wx<p[0]+p[2]);
  if(!onGround)continue;
  const h=10+hash(i*7)*18,y=GY-cy;
  px(ctx,x-5,y-h,10,h,'#4a5462');px(ctx,x-5,y-h,10,3,'#eef4fc');
  px(ctx,x-5,y-h+5,10,2,'#333c48');
  if(h>21){px(ctx,x-1,y-h-9,3,10,'#4a5462');px(ctx,x-6,y-h-7,13,3,'#4a5462');
   px(ctx,x-6,y-h-7,13,1,'#eef4fc')}}
 shrines.forEach(s=>{const x=s.x-cx,y=GY-cy;
  if(x>-90&&x<W+90)drawShrine(ctx,x,y,G.time,s.lit)});
 /* hero tree by first shrine, like reference */
 {const x=430-cx;if(x>-220&&x<W+220)deadTree(ctx,x,GY-cy,196,31)}
 {const x=3560-cx;if(x>-220&&x<W+220)deadTree(ctx,x,GY-cy,168,97)}
 /* gate */
 {const x=5440-cx,y=GY-cy;
  if(x>-220&&x<W+90){
   px(ctx,x,y-196,22,196,'#3d4654');px(ctx,x+112,y-196,22,196,'#3d4654');
   px(ctx,x,y-196,22,4,'#eef4fc');px(ctx,x+112,y-196,22,4,'#eef4fc');
   dither(ctx,x,y-196,22,196,'#2c343f',6);dither(ctx,x+112,y-196,22,196,'#2c343f',6);
   px(ctx,x-10,y-214,154,20,'#46525e');px(ctx,x-10,y-214,154,4,'#dfe9f2');
   ctx.fillStyle=G.bossDead?'rgba(255,232,175,.5)':'rgba(18,16,30,.95)';
   ctx.fillRect(x+22,y-194,90,194);
   for(let i=0;i<7;i++)px(ctx,x+28+i*13,y-194,4,194,'#14101f');
   if(G.bossDead)glowDither(ctx,x+67,y-96,110,"255,224,160",.4)}}
 if(G.wounded&&!G.wounded.done){const x=G.wounded.x-cx,y=GY-cy;
  if(x>-70&&x<W+70){drawWounded(ctx,x,y,G.time);
   if(Math.abs(P.x-G.wounded.x)<60){ctx.fillStyle='#2a2118';
    ctx.font='bold 12px Vazirmatn,Tahoma';ctx.textAlign='center';
    ctx.fillText(I18N[G.lang].approach,x,y-34)}}}}
function heroState(){
 if(P.dead)return['hurt',0];
 if(P.rollT!==undefined)return['roll',Math.floor(P.rollT/T.rollTime*4)%4];
 if(P.atkT!==undefined){const a=T.atk[P.combo];
   return['attack',P.atkT<a.ant?0:P.atkT<a.ant+a.act?1:2]}
 if(P.hurt>0.08)return['hurt',0];
 if(!P.onG)return[P.vy<0?'jump':'fall',0];
 if(Math.abs(P.vx)>40)return['run',Math.floor(P.runPh*6)%6];
 return['idle',0]}
export function draw(){
 ctx.save();
 if(G.trauma>0){const sh=G.trauma*G.trauma*11;
  ctx.translate(Math.round(Math.sin(G.time*91)*sh),Math.round(Math.cos(G.time*113)*sh))}
 drawBackground(ctx,BG,G.state==='menu'?G.time*22:G.cam.x,G.time);
 /* light rays */
 if(G.S.qual){ctx.fillStyle='rgba(255,244,200,.05)';
  for(let i=0;i<3;i++){const rx=120+i*210-((G.cam.x*0.06)%210);
   ctx.beginPath();ctx.moveTo(rx,0);ctx.lineTo(rx+52,0);
   ctx.lineTo(rx+150,H);ctx.lineTo(rx+40,H);ctx.fill()}}
 drawWorld();
 G.enemies.forEach(e=>{if(e.dead||Math.abs(e.x-G.cam.x-W/2)>W/2+90)return;
  drawEnemySprite(ctx,e.type==='cult'?'cultist':e.type,e.x-G.cam.x,e.y-G.cam.y+(e.type==='brute'?50:e.type==='wraith'?34:40),
   e.dir,G.time,e.hurt>0.08,e);
  if(e.hp<e.maxhp){const x=e.x-G.cam.x,y=e.y-G.cam.y;
   px(ctx,x-16,y-14,32,5,'#0a0605');px(ctx,x-15,y-13,30*clamp(e.hp/e.maxhp,0,1),3,'#c81e1e')}});
 if(G.boss&&!G.boss.dead&&Math.abs(G.boss.x-G.cam.x-W/2)<W/2+140)
  drawEnemySprite(ctx,'boss',G.boss.x-G.cam.x,G.boss.y-G.cam.y+58,G.boss.dir,G.time,
   G.boss.hurt>0.08,G.boss.state==='windup'?1:G.boss.state==='active'?2:0);
 {if(P.ifr>0&&P.rollT===undefined&&!P.dead&&(G.time*14|0)%2===0)ctx.globalAlpha=.55;
  drawHero(ctx,P.x-G.cam.x,P.y-G.cam.y+42,P.dir,heroPose(P,T),G.time,P.mor,P.hurt>0.14);
  ctx.globalAlpha=1;
  if(P.block){ctx.strokeStyle='rgba(190,210,255,.7)';ctx.lineWidth=3;
   ctx.beginPath();ctx.arc(P.x-G.cam.x+P.dir*20,P.y-G.cam.y+22,19,
    P.dir>0?-.9:Math.PI-.9,P.dir>0?.9:Math.PI+.9);ctx.stroke()}}
 G.projectiles.forEach(p=>{const x=p.x-G.cam.x,y=p.y-G.cam.y;
  glowDither(ctx,x,y,15,"196,128,255",.5);
  px(ctx,x-4,y-4,8,8,'#e6ccff');px(ctx,x-2,y-2,4,4,'#ffffff')});
 POOL.forEach(p=>{if(!p.on)return;ctx.globalAlpha=clamp(p.life/p.max,0,1);
  px(ctx,p.x-G.cam.x,p.y-G.cam.y,p.sz,p.sz,p.col)});ctx.globalAlpha=1;
 G.snow.forEach(s=>px(ctx,s.x,s.y,s.sz,s.sz,'rgba(248,250,252,.9)'));
 ctx.font='bold 13px Vazirmatn,Tahoma';ctx.textAlign='center';
 G.floaters.forEach(f=>{ctx.globalAlpha=1-f.t/0.85;ctx.fillStyle=f.col;
  ctx.strokeStyle='rgba(0,0,0,.6)';ctx.lineWidth=3;
  const fx=f.x-G.cam.x,fy=f.y-G.cam.y;ctx.strokeText(f.txt,fx,fy);ctx.fillText(f.txt,fx,fy)});
 ctx.globalAlpha=1;
 /* foreground arch silhouettes, sparse (depth) */
 ctx.fillStyle='rgba(16,14,24,.55)';
 for(let i=0;G.state!=='menu'&&i<6;i++){const x=Math.round(i*1180-((G.cam.x*1.3)%(6*1180)));
  if(x<-90||x>W+90)continue;
  ctx.fillRect(x,0,18,H);ctx.fillRect(x-5,0,28,22);ctx.fillRect(x-5,H-24,28,24);
  ctx.fillStyle='rgba(238,244,252,.45)';ctx.fillRect(x-5,0,28,3);
  ctx.fillStyle='rgba(16,14,24,.88)'}
 if(G.S.qual){const g=ctx.createRadialGradient(W/2,H/2,H*.42,W/2,H/2,H*1.02);
  g.addColorStop(0,'rgba(0,0,0,0)');g.addColorStop(1,'rgba(4,4,10,.42)');
  ctx.fillStyle=g;ctx.fillRect(0,0,W,H)}
 /* low-hp heartbeat vignette */
 if(G.state==='play'&&P.hp<=25&&!P.dead){
  ctx.fillStyle=`rgba(140,10,16,${0.10+0.08*Math.sin(G.time*5.2)})`;
  ctx.fillRect(0,0,W,14);ctx.fillRect(0,H-14,W,14);
  ctx.fillRect(0,0,14,H);ctx.fillRect(W-14,0,14,H)}
 ctx.restore()}

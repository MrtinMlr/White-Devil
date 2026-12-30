import { G,P } from './core/state.js';
import { W,H,clamp,hash } from './core/utils.js';
import { I18N } from './core/i18n.js';
import { GY,plats,shrines,T,traps,movers,pickups,npcs,sealedGates } from './world/level.js';
import { px,dither,glowDither } from './art/pixel.js';
import { drawShrine,deadTree } from './art/background.js';
import { drawRegionBackground,drawRegionGround,drawRegionDecor,drawTrainingArena } from './art/regions-art.js';
import { drawHero,drawEnemySprite,drawWounded,heroPose,drawNpcSprite } from './art/sprites.js';
import { weaponStateOf } from './systems/progression.js';
import { bossWeakPoint } from './entities/boss.js';
import { POOL } from './systems/particles.js';
export const cv=document.getElementById('cv'),ctx=cv.getContext('2d');
ctx.imageSmoothingEnabled=false;
// Interpolated render positions (loop.js snapshots pre-step state).
const ix=e=>{const p=G.prevPos?.get(e);if(!p||Math.abs(e.x-p.x)>90)return e.x;
 return p.x+(e.x-p.x)*(G.alpha??1)};
const iy=e=>{const p=G.prevPos?.get(e);if(!p||Math.abs(e.y-p.y)>90)return e.y;
 return p.y+(e.y-p.y)*(G.alpha??1)};
const camX=()=>{const p=G.prevCam;if(!p||Math.abs(G.cam.x-p.x)>90)return G.cam.x;
 return p.x+(G.cam.x-p.x)*(G.alpha??1)};
const camY=()=>{const p=G.prevCam;if(!p||Math.abs(G.cam.y-p.y)>90)return G.cam.y;
 return p.y+(G.cam.y-p.y)*(G.alpha??1)};
// Scene rendering: parallax, world props, actors, particles, vignette.
export function drawWorld(){
 const cx=camX(),cy=camY();
 plats.forEach(p=>{const x=p[0]-cx,y=p[1]-cy;
  if(x+p[2]<-30||x>W+30)return;
  const ground=p[1]>=GY;
  drawRegionGround(ctx,G.region,G.regionData?.palette,x,y,p[2],{worldX:p[0],
    depth:ground?H-y+60:18,supports:ground,ledge:!ground})});
 /* environmental storytelling: tombstones, broken crosses, banners */
 for(let i=0;G.region==='frostfall'&&i<80;i++){const wx=i*72+hash(i*3)*40,x=Math.round(wx-cx);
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
 drawRegionDecor(ctx,G.regionData,cx,cy,G.time,GY);
 {const tr=G.regionData?.training;if(tr){const x=tr.x-cx;
  if(x>-180&&x<W+180)drawTrainingArena(ctx,x,GY-cy,G.time,G.training,G.lang,Math.abs(P.x-tr.x)<190)}}
 /* hero tree by first shrine, like reference */
 {const x=430-cx;if(x>-220&&x<W+220)deadTree(ctx,x,GY-cy,196,31)}
 {const x=3560-cx;if(x>-220&&x<W+220)deadTree(ctx,x,GY-cy,168,97)}
 // traps / movers / pickups / npcs / echo / gate (v6 regions)
 traps.forEach(t=>{const x=t.x-cx,y=t.y-cy;if(x+t.w<-20||x>W+20)return;
  const h=t.active?22:t.warn?10+Math.sin(G.time*30)*3:6;
  for(let i=0;i<t.w;i+=10){px(ctx,x+i,y-h,3,h,t.active?'#e8e2cc':'#8a8272');
   px(ctx,x+i+1,y-h-4,2,5,t.active?'#c81e1e':'#5a5462')}
  if(t.warn)px(ctx,x,y-3,t.w,3,'rgba(220,40,40,.55)')});
 movers.forEach(m=>{const x=m.x-cx,y=m.y-cy;if(x+m.w<-20||x>W+20)return;
  drawRegionGround(ctx,G.region,G.regionData?.palette,x,y,m.w,{worldX:m.ox,depth:16,supports:false,ledge:true});
  px(ctx,x,y-3,m.w,3,G.regionData?.palette?.accent||'#c9a44a')});
 pickups.forEach(p=>{if(p.taken)return;const x=p.x-cx,y=p.y-cy+Math.sin(G.time*3+p.x)*3;
  if(x<-20||x>W+20)return;glowDither(ctx,x,y,16,'242,211,138',.45);
  px(ctx,x-3,y-5,7,10,'#f2d38a');px(ctx,x-1,y-8,3,4,'#fff3cf')});
 npcs.forEach(n=>{const x=n.x-cx,y=GY-cy;if(x<-40||x>W+40)return;
  if(n.id==='wounded-knight'&&G.wounded&&!G.wounded.done)return;
  drawNpcSprite(ctx,n.id,x,y,Math.sign(P.x-n.x)||1,G.time,false);
  if(Math.abs(P.x-n.x)<60){const bob=Math.sin(G.time*4)*2;
   px(ctx,x-3,y-78+bob,7,7,'#f0d48a');px(ctx,x-1,y-76+bob,3,3,'#fff3cf')}});
 if(G.echo&&G.echo.region===G.region){const x=G.echo.x-cx,y=GY-cy;
  if(x>-40&&x<W+40){glowDither(ctx,x,y-24,34,'160,200,255',.5);
   px(ctx,x-4,y-34,9,20,'rgba(190,220,255,.85)');px(ctx,x-2,y-42,5,8,'#eaf4ff')}}
 sealedGates.forEach(g=>{if(g.id===G.regionData?.gate?.id)return;
  const x=g.x-cx,y=GY-cy;if(x<-120||x>W+120)return;
  px(ctx,x-6,y-150,12,150,'#3d4654');px(ctx,x+44,y-150,12,150,'#3d4654');
  px(ctx,x-12,y-164,68,14,'#46525e');
  if(g.open){const pu=.26+.1*Math.sin(G.time*3);
   ctx.fillStyle=`rgba(255,236,190,${pu})`;ctx.fillRect(x+6,y-150,38,150)}
  else{ctx.fillStyle='rgba(14,10,24,.92)';ctx.fillRect(x+6,y-150,38,150);
   for(let i=0;i<3;i++)px(ctx,x+12+i*12,y-150,4,150,'#232033');
   glowDither(ctx,x+25,y-88,36,'240,212,138',.5);
   px(ctx,x+18,y-98,14,20,'#171321');px(ctx,x+23,y-91,5,7,'#f0d48a')}});
 {const d=G.regionData;if(d&&d.gate){const x=d.gate.x-cx,y=GY-cy,open=!!G.gateOpen;
  if(x>-200&&x<W+200){
   if(open){glowDither(ctx,x+56,y-94,130,'255,224,160',.5);
    glowDither(ctx,x+56,y-6,90,'255,224,160',.35)}
   px(ctx,x,y-190,18,190,'#3d4654');px(ctx,x+94,y-190,18,190,'#3d4654');
   px(ctx,x-8,y-208,128,18,'#46525e');
   px(ctx,x+2,y-196,14,4,'#eef4fc');px(ctx,x+96,y-196,14,4,'#eef4fc');
   if(open){const pu=.34+.12*Math.sin(G.time*3.2);
    ctx.fillStyle=`rgba(255,236,190,${pu})`;ctx.fillRect(x+18,y-188,76,188);
    for(let i=0;i<5;i++){const sx=x+26+i*15+Math.sin(G.time*2+i*1.7)*3;
     px(ctx,sx,y-40-((G.time*26+i*37)%140),3,3,'#fff3cf')}
    px(ctx,x+18,y-188,3,188,'#f0d48a');px(ctx,x+91,y-188,3,188,'#f0d48a')}
   else{ctx.fillStyle='rgba(14,10,24,.92)';ctx.fillRect(x+18,y-188,76,188);
    for(let i=0;i<6;i++)px(ctx,x+24+i*12,y-188,4,188,'#232033');
    px(ctx,x+18,y-120,76,5,'#2c2742');px(ctx,x+18,y-60,76,5,'#2c2742');
    const seal=d.gate.kind==='seal'?'240,212,138':d.gate.kind==='dash'?'176,96,255':'224,72,58';
    glowDither(ctx,x+56,y-110,44,seal,.5);
    px(ctx,x+48,y-122,16,22,'#171321');px(ctx,x+53,y-114,6,8,`rgb(${seal})`)}}}}
 if(G.wounded&&!G.wounded.done){const x=G.wounded.x-cx,y=GY-cy;
  if(x>-70&&x<W+70)drawWounded(ctx,x,y,G.time)}}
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
 const RCX=camX(),RCY=camY();
 drawRegionBackground(ctx,G.region,G.regionData?.palette,G.state==='menu'?G.time*22:RCX,G.time);
 /* light rays */
 if(G.S.qual){ctx.fillStyle='rgba(255,244,200,.05)';
  for(let i=0;i<3;i++){const rx=120+i*210-((RCX*0.06)%210);
   ctx.beginPath();ctx.moveTo(rx,0);ctx.lineTo(rx+52,0);
   ctx.lineTo(rx+150,H);ctx.lineTo(rx+40,H);ctx.fill()}}
 drawWorld();
 G.enemies.forEach(e=>{if(e.dead||Math.abs(e.x-RCX-W/2)>W/2+90)return;
  const ex=ix(e)-RCX,ey=iy(e)-RCY;
  ctx.fillStyle='rgba(10,10,18,.28)';ctx.beginPath();
  ctx.ellipse(ex,GY-RCY+3,15,3.4,0,0,7);ctx.fill();
  drawEnemySprite(ctx,e.type==='cult'?'cultist':e.type,ex,ey+((e.type==='brute'||e.type==='thorn'||e.type==='ember')?50:(e.type==='wraith'||e.type==='shade')?34:e.type==='dummy'?48:40),
   e.dir,G.time,e.hurt>0.08,e);
  if(e.type!=='dummy'&&e.hp<e.maxhp){const x=ex,y=ey;
   px(ctx,x-16,y-14,32,5,'#0a0605');px(ctx,x-15,y-13,30*clamp(e.hp/e.maxhp,0,1),3,'#c81e1e')}});
 if(G.boss&&!G.boss.dead&&Math.abs(G.boss.x-RCX-W/2)<W/2+140){
  ctx.fillStyle='rgba(10,10,18,.32)';ctx.beginPath();
  ctx.ellipse(ix(G.boss)-RCX,GY-RCY+4,26,5,0,0,7);ctx.fill();
  drawEnemySprite(ctx,'boss',ix(G.boss)-RCX,iy(G.boss)-RCY+58,G.boss.dir,G.time,
   G.boss.hurt>0.08,G.boss);
  const wp=bossWeakPoint(G.boss);
  if(wp){const wx=wp.x-RCX,wy=wp.y-RCY,pu=1+Math.sin(G.time*9)*.18;
   glowDither(ctx,wx,wy,26*pu,'255,233,168',.65);
   px(ctx,wx-3,wy-3,7,7,'#fff3cf');px(ctx,wx-1,wy-1,3,3,'#e0483a')}}
 {const hx=ix(P)-RCX,hy=iy(P)-RCY;
  ctx.fillStyle='rgba(10,10,18,.30)';ctx.beginPath();
  ctx.ellipse(hx,GY-RCY+3,P.onG?14:10,3.2,0,0,7);ctx.fill();
  if(P.ifr>0&&P.rollT===undefined&&!P.dead&&(G.time*14|0)%2===0)ctx.globalAlpha=.55;
  // lean into run/turn + landing squash: cheap life on top of sprite poses
  const lean=P.onG?clamp(P.vx/262,-1,1)*0.055:clamp(P.vx/262,-1,1)*0.03;
  const squash=P.landT>0?1-Math.min(.16,P.landV/3800)*(P.landT/0.16):1;
  ctx.save();ctx.translate(hx,hy+42);ctx.rotate(lean);
  ctx.scale(2-squash>1.12?1.12:1+(1-squash)*0.7,squash);ctx.translate(-hx,-(hy+42));
  {const pr=G.progress,ws=weaponStateOf(pr,pr?.weapon||'longsword');
   drawHero(ctx,hx,hy+42,P.dir,heroPose(P,T),G.time,P.mor,P.hurt>0.14,
    {id:pr?.weapon||'longsword',level:ws.level,infusion:ws.infusion})}
  ctx.restore();ctx.globalAlpha=1;
  if(P.block){ctx.strokeStyle='rgba(190,210,255,.7)';ctx.lineWidth=3;
   ctx.beginPath();ctx.arc(hx+P.dir*20,hy+22,19,
    P.dir>0?-.9:Math.PI-.9,P.dir>0?.9:Math.PI+.9);ctx.stroke()}}
 G.projectiles.forEach(p=>{const x=p.x-RCX,y=p.y-RCY;
  const col=p.kind==='holy'?"255,233,168":p.kind==='flame'?"255,138,58"
   :p.friendly?"255,217,138":"196,128,255";
  glowDither(ctx,x,y,p.r>10?p.r+8:15,col,.5);
  px(ctx,x-4,y-4,8,8,p.kind==='holy'?'#fff3cf':'#e6ccff');
  px(ctx,x-2,y-2,4,4,'#ffffff')});
 POOL.forEach(p=>{if(!p.on)return;ctx.globalAlpha=clamp(p.life/p.max,0,1);
  px(ctx,p.x-RCX,p.y-RCY,p.sz,p.sz,p.col)});ctx.globalAlpha=1;
 G.snow.forEach(s=>px(ctx,s.x,s.y,s.sz,s.sz,G.regionData?.palette?.particle||'rgba(248,250,252,.9)'));
 ctx.font='bold 13px Vazirmatn,Tahoma';ctx.textAlign='center';
 G.floaters.forEach(f=>{ctx.globalAlpha=1-f.t/0.85;ctx.fillStyle=f.col;
  ctx.strokeStyle='rgba(0,0,0,.6)';ctx.lineWidth=3;
  const fx=f.x-RCX,fy=f.y-RCY;ctx.strokeText(f.txt,fx,fy);ctx.fillText(f.txt,fx,fy)});
 ctx.globalAlpha=1;
 /* foreground arch silhouettes, sparse (depth) */
 ctx.fillStyle='rgba(16,14,24,.30)';
 for(let i=0;G.state!=='menu'&&G.region==='frostfall'&&i<6;i++){const x=Math.round(i*1180-((RCX*1.18)%(6*1180)));
  if(x<-90||x>W+90)continue;
  ctx.fillRect(x,0,10,H);ctx.fillRect(x-3,0,16,16);ctx.fillRect(x-3,H-18,16,18);
  ctx.fillStyle='rgba(238,244,252,.35)';ctx.fillRect(x-3,0,16,3);
  ctx.fillStyle='rgba(16,14,24,.30)'}
 if(G.S.qual){const g=ctx.createRadialGradient(W/2,H/2,H*.42,W/2,H/2,H*1.02);
  g.addColorStop(0,'rgba(0,0,0,0)');g.addColorStop(1,'rgba(4,4,10,.42)');
  ctx.fillStyle=g;ctx.fillRect(0,0,W,H)}
 /* low-hp heartbeat vignette */
 if(G.state==='play'&&P.hp<=25&&!P.dead){
  ctx.fillStyle=`rgba(140,10,16,${0.10+0.08*Math.sin(G.time*5.2)})`;
  ctx.fillRect(0,0,W,14);ctx.fillRect(0,H-14,W,14);
  ctx.fillRect(0,0,14,H);ctx.fillRect(W-14,0,14,H)}
 if(G.debug){ctx.fillStyle='rgba(0,0,0,.65)';ctx.fillRect(8,8,230,86);
  ctx.fillStyle='#9fe8a8';ctx.font='11px monospace';ctx.textAlign='left';
  ctx.fillText(`region ${G.region} state ${G.state}`,14,24);
  ctx.fillText(`P ${Math.round(P.x)},${Math.round(P.y)} v ${Math.round(P.vx)},${Math.round(P.vy)} hp ${Math.round(P.hp)}`,14,40);
  ctx.fillText(`enemies ${G.enemies.filter(e=>!e.dead).length} boss ${G.boss?G.boss.state+' ph'+G.boss.phase:'-'}`,14,56);
  ctx.fillText(`mor ${Math.round(P.mor)} souls ${P.souls} cam ${Math.round(G.cam.x)}`,14,72);
  ctx.strokeStyle='rgba(255,80,80,.8)';ctx.strokeRect(P.x-RCX-9,P.y-RCY,18,42)}
 ctx.restore()}

import { G,P } from './core/state.js';
import { W,H,clamp,hash } from './core/utils.js';
import { I18N } from './core/i18n.js';
import { plats,shrines,T,traps,movers,pickups,npcs,sealedGates,
 destructibles,shortcuts,backtracks,updateWorld,cinematicCamX,
 bossIdentity,challengeModLabels,supportAt,shadowAt,platRenderDepth,
 surfacesOf } from './world/level.js';
import { px,dither,glowDither } from './art/pixel.js';
import { drawShrine,deadTree } from './art/background.js';
import { drawRegionBackground,drawRegionGround,drawRegionDecor,drawTrainingArena,
 drawArchitecture,drawForeground,drawFogLayer } from './art/regions-art.js';
import { drawHero,drawEnemySprite,drawWounded,heroPose,drawNpcSprite } from './art/sprites.js';
import { weaponStateOf } from './systems/progression.js';
import { bossWeakPoint } from './entities/boss.js';
import { POOL,DECALS,decalAlpha } from './systems/particles.js';
import { ghostAt } from './systems/extras.js';
export const cv=document.getElementById('cv'),ctx=cv.getContext('2d');
ctx.imageSmoothingEnabled=false;
// Interpolated render positions (loop.js snapshots pre-step state).
const ix=e=>{if(e._px===undefined||Math.abs(e.x-e._px)>90)return e.x;
 return e._px+(e.x-e._px)*(G.alpha??1)};
const iy=e=>{if(e._py===undefined||Math.abs(e.y-e._py)>90)return e.y;
 return e._py+(e.y-e._py)*(G.alpha??1)};
const camX=()=>{const p=G.prevCam;
 const base=!p||Math.abs(G.cam.x-p.x)>90?G.cam.x
  :p.x+(G.cam.x-p.x)*(G.alpha??1);
 // cinematic camera (v7.1): pan to landmark/boss and back, sim cam untouched
 return G.cinematic?cinematicCamX(G.cinematic,base):base};
const camY=()=>{const p=G.prevCam;if(!p||Math.abs(G.cam.y-p.y)>90)return G.cam.y;
 return p.y+(G.cam.y-p.y)*(G.alpha??1)};
// Scene rendering: parallax, world props, actors, particles, vignette.
// v9: no fixed GY placement — every object stands on the support
// surface resolved from geometry at its x (level.js supportAt/shadowAt).
let _surfData=null,_surf=null;
const surfaces=()=>{ if(_surfData!==G.regionData){
  _surfData=G.regionData;_surf=G.regionData?surfacesOf(G.regionData):[];}
 return _surf; };
const supportY=(x,authoredY=null)=>supportAt(surfaces(),x,authoredY)?.y??null;
// Shadow on the surface below the feet, scaled/faded by height above it
// (flyers and jumps read their landing floor).
function drawShadow(sx,worldX,feetY,cy,baseW,alpha=.30){
 const sh=shadowAt(surfaces(),worldX,feetY);if(!sh)return;
 const k=clamp(1-sh.height/260,.32,1);
 ctx.fillStyle=`rgba(10,10,18,${(alpha*k).toFixed(3)})`;
 ctx.beginPath();ctx.ellipse(sx,sh.y-cy+3,baseW*(0.55+0.45*k),3.4*k+0.8,0,0,7);
 ctx.fill(); }
let _platMeta=null,_platMetaKey=null;
function platMeta(){ const key=plats.length+'|'+(plats[0]?.join(',')||'');
 if(_platMeta&&_platMetaKey===key&&_platMeta.plats===plats)return _platMeta.list;
 const list=plats.map(p=>({
  depth:platRenderDepth(p),ledge:!p[4],slab:!!p[4]&&p[3]<=20,
  edgeL:!plats.some(o=>o!==p&&Math.abs(o[1]-p[1])<=2&&o[0]<p[0]&&o[0]+o[2]>=p[0]-2),
  edgeR:!plats.some(o=>o!==p&&Math.abs(o[1]-p[1])<=2&&o[0]+o[2]>p[0]+p[2]&&o[0]<=p[0]+p[2]+2)}));
 _platMeta={plats,list};_platMetaKey=key;return list; }
let _tombCache=null,_tombData=null;
function tombstones(){ if(_tombData===G.regionData&&_tombCache)return _tombCache;
 _tombData=G.regionData;_tombCache=[];
 for(let i=0;i<80;i++){const wx=i*72+hash(i*3)*40;
  const sup=supportAt(surfaces(),wx,318);
  if(sup&&sup.y>=300&&sup.y<=340)
   _tombCache.push({wx,y:sup.y,h:10+hash(i*7)*18});}
 return _tombCache; }
export function drawWorld(){
 const cx=camX(),cy=camY();
 drawArchitecture(ctx,G.regionData,cx,cy,G.time);
 {const meta=platMeta();
 plats.forEach((p,i)=>{const x=p[0]-cx,y=p[1]-cy;
  if(x+p[2]<-30||x>W+30||y>H+200||y+p[3]<-80)return; // cull offscreen
  const m=meta[i];
  drawRegionGround(ctx,G.region,G.regionData?.palette,x,y,p[2],{worldX:p[0],
    depth:m.depth,supports:p[3]>=60,ledge:m.ledge,slab:m.slab,
    edgeL:m.edgeL,edgeR:m.edgeR})});}
 /* environmental storytelling: tombstones, broken crosses, banners */
 if(G.region==='frostfall'){
  for(const tb of tombstones()){const x=Math.round(tb.wx-cx),y=tb.y-cy;
  if(x<-30||x>W+30)continue;
  const h=tb.h;
  px(ctx,x-5,y-h,10,h,'#4a5462');px(ctx,x-5,y-h,10,3,'#eef4fc');
  px(ctx,x-5,y-h+5,10,2,'#333c48');
  if(h>21){px(ctx,x-1,y-h-9,3,10,'#4a5462');px(ctx,x-6,y-h-7,13,3,'#4a5462');
   px(ctx,x-6,y-h-7,13,1,'#eef4fc')}}}
 shrines.forEach(s=>{const x=s.x-cx,y=s.y-cy;
  if(x>-90&&x<W+90)drawShrine(ctx,x,y,G.time,s.lit)});
 drawRegionDecor(ctx,G.regionData,cx,cy,G.time);
 {const tr=G.regionData?.training;if(tr){const x=tr.x-cx;
  const ty=(supportY(tr.x,tr.y??318)??318)-cy;
  if(x>-180&&x<W+180)drawTrainingArena(ctx,x,ty,G.time,G.training,G.lang,Math.abs(P.x-tr.x)<190)}}
 /* hero trees stand on their real floor (430: pass floor, 3560: chasm) */
 for(const[tx,th,seed]of[[430,196,31],[3560,168,97]]){
  const x=tx-cx;if(x>-220&&x<W+220)
   deadTree(ctx,x,(supportY(tx,318)??318)-cy,th,seed,G.time)}
 drawDecals(cx,cy);
 drawWorldObjects(cx,cy);
 // traps / movers / pickups / npcs / echo / gate (v6 regions)
 traps.forEach(t=>{const x=t.x-cx,y=t.y-cy;if(x+t.w<-20||x>W+20)return;
  const h=t.active?22:t.warn?10+Math.sin(G.time*30)*3:6;
  for(let i=0;i<t.w;i+=10){px(ctx,x+i,y-h,3,h,t.active?'#e8e2cc':'#8a8272');
   px(ctx,x+i+1,y-h-4,2,5,t.active?'#c81e1e':'#5a5462')}
  if(t.warn)px(ctx,x,y-3,t.w,3,'rgba(220,40,40,.55)')});
 movers.forEach(m=>{const x=m.x-cx,y=m.y-cy;if(x+m.w<-20||x>W+20)return;
  drawRegionGround(ctx,G.region,G.regionData?.palette,x,y,m.w,{worldX:m.ox,depth:14,supports:false,ledge:true});
  px(ctx,x,y-3,m.w,3,G.regionData?.palette?.accent||'#c9a44a')});
 pickups.forEach(p=>{if(p.taken)return;const x=p.x-cx,y=p.y-cy+Math.sin(G.time*3+p.x)*3;
  if(x<-20||x>W+20)return;
  if(p.supportY!=null){ctx.fillStyle='rgba(10,10,18,.22)';ctx.beginPath();
   ctx.ellipse(x,p.supportY-cy+2,9,2.4,0,0,7);ctx.fill()}
  glowDither(ctx,x,y,16,'242,211,138',.45);
  px(ctx,x-3,y-5,7,10,'#f2d38a');px(ctx,x-1,y-8,3,4,'#fff3cf')});
 npcs.forEach(n=>{const x=n.x-cx,y=n.y-cy;if(x<-40||x>W+40)return;
  if(n.id==='wounded-knight'&&G.wounded&&!G.wounded.done)return;
  drawNpcSprite(ctx,n.id,x,y,Math.sign(P.x-n.x)||1,G.time,false);
  if(Math.abs(P.x-n.x)<60){const bob=Math.sin(G.time*4)*2;
   px(ctx,x-3,y-78+bob,7,7,'#f0d48a');px(ctx,x-1,y-76+bob,3,3,'#fff3cf')}});
 if(G.echo&&G.echo.region===G.region){const x=G.echo.x-cx;
  const y=(supportY(G.echo.x,G.echo.y??318)??318)-cy;
  if(x>-40&&x<W+40){glowDither(ctx,x,y-24,34,'160,200,255',.5);
   px(ctx,x-4,y-34,9,20,'rgba(190,220,255,.85)');px(ctx,x-2,y-42,5,8,'#eaf4ff')}}
 sealedGates.forEach(g=>{if(g.id===G.regionData?.gate?.id)return;
  const x=g.x-cx,y=g.y-cy;if(x<-120||x>W+120)return;
  px(ctx,x-16,y-4,88,5,'#576476'); // threshold seated in the floor
  px(ctx,x-6,y-150,12,150,'#3d4654');px(ctx,x+44,y-150,12,150,'#3d4654');
  px(ctx,x-12,y-164,68,14,'#46525e');
  if(g.open){const pu=.26+.1*Math.sin(G.time*3);
   ctx.fillStyle=`rgba(255,236,190,${pu})`;ctx.fillRect(x+6,y-150,38,150)}
  else{ctx.fillStyle='rgba(14,10,24,.92)';ctx.fillRect(x+6,y-150,38,150);
   for(let i=0;i<3;i++)px(ctx,x+12+i*12,y-150,4,150,'#232033');
   glowDither(ctx,x+25,y-88,36,'240,212,138',.5);
   px(ctx,x+18,y-98,14,20,'#171321');px(ctx,x+23,y-91,5,7,'#f0d48a')}});
 {const d=G.regionData;if(d&&d.gate){const x=d.gate.x-cx,
  y=(G.gatePlacement?.y??supportY(d.gate.x,d.gate.y??318)??318)-cy,open=!!G.gateOpen;
  if(x>-200&&x<W+200){
   if(open){glowDither(ctx,x+56,y-94,130,'255,224,160',.5);
    glowDither(ctx,x+56,y-6,90,'255,224,160',.35)}
   px(ctx,x-14,y-4,140,5,'#576476'); // threshold seated in the floor
   px(ctx,x,y-190,18,190,'#3d4654');px(ctx,x+94,y-190,18,190,'#3d4654');
   px(ctx,x-4,y-14,26,14,'#46525e');px(ctx,x+90,y-14,26,14,'#46525e');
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
 if(G.wounded&&!G.wounded.done){const x=G.wounded.x-cx,y=(G.wounded.y??318)-cy;
  if(x>-70&&x<W+70)drawWounded(ctx,x,y,G.time)}}
let _vig=null;
function vignette(){ if(_vig)return _vig;
 const c=document.createElement('canvas');c.width=W;c.height=H;
 const g=c.getContext('2d');
 const gr=g.createRadialGradient(W/2,H/2,H*.42,W/2,H/2,H*1.02);
 gr.addColorStop(0,'rgba(0,0,0,0)');gr.addColorStop(1,'rgba(4,4,10,.42)');
 g.fillStyle=gr;g.fillRect(0,0,W,H);_vig=c;return c; }
// Telegraph distinction (audit9 #30): shape+color per attack class —
// red diamond = unblockable (roll/parry only), violet ring = ranged,
// amber triangle = melee. Colorblind-safe by shape.
function teleMarker(x,y,kind,big=false){
 const r=big?9:7,pulse=G.S.reduced?1:1+Math.sin(G.time*18)*0.15;
 // Colorblind mode (audit9 #108): white outline + word label, so the
 // telegraph never relies on hue. Subtitles add the sound label.
 if(G.S.colorblind){ctx.strokeStyle='#ffffff';ctx.lineWidth=1.6;
  ctx.beginPath();ctx.arc(x,y,r+3,0,7);ctx.stroke()}
 if(G.S.subtitles!==false&&(big||G.S.colorblind)){
  ctx.font='600 8px Vazirmatn,system-ui,sans-serif';ctx.textAlign='center';
  ctx.fillStyle='rgba(0,0,0,.65)';
  const lbl=kind==='unblockable'?(G.lang==='fa'?'[غیرقابل دفاع]':'[unblockable]')
    :kind==='ranged'?(G.lang==='fa'?'[پرتابه]':'[projectile]')
    :(G.lang==='fa'?'[ضربه]':'[strike]');
  ctx.fillRect(x-ctx.measureText(lbl).width/2-3,y+r+2,
    ctx.measureText(lbl).width+6,10);
  ctx.fillStyle='#fff';ctx.fillText(lbl,x,y+r+10)}
 if(kind==='unblockable'){ctx.fillStyle='#ff3050';ctx.beginPath();
  ctx.moveTo(x,y-r*pulse);ctx.lineTo(x+r*0.7,y);ctx.lineTo(x,y+r*pulse);
  ctx.lineTo(x-r*0.7,y);ctx.closePath();ctx.fill();
  px(ctx,x-1,y-4,3,6,'#ffffff');px(ctx,x-1,y+3,3,3,'#ffffff')}
 else if(kind==='ranged'){ctx.strokeStyle='#c99aff';ctx.lineWidth=2.4;
  ctx.beginPath();ctx.arc(x,y,r*0.72*pulse,0,7);ctx.stroke();
  px(ctx,x-1.5,y-1.5,3,3,'#e9dcff')}
 else{ctx.fillStyle='#ffb040';ctx.beginPath();
  ctx.moveTo(x,y-r*pulse);ctx.lineTo(x+r*0.8,y+r*0.7);
  ctx.lineTo(x-r*0.8,y+r*0.7);ctx.closePath();ctx.fill()}}
export function draw(){
 // v7.1 world tick (zones/shortcuts/destructibles/patrols/cinematic).
 // Integrator may move this into loop.js update(); dt guard prevents doubles.
 {const dt=clamp(G.time-(G._renderT??G.time),0,0.05);G._renderT=G.time;
  if(dt>0)updateWorld(dt)}
 ctx.save();
 if(G.trauma>0){const sh=G.trauma*G.trauma*11;
  ctx.translate(Math.round(Math.sin(G.time*91)*sh),Math.round(Math.cos(G.time*113)*sh))}
 const RCX=camX(),RCY=camY();
 drawRegionBackground(ctx,G.region,G.regionData?.palette,G.state==='menu'?G.time*22:RCX,G.time);
 /* light rays */
 if((G._qualEff??G.S.qual)>0){ctx.fillStyle='rgba(255,244,200,.05)';
  for(let i=0;i<3;i++){const rx=120+i*210-((RCX*0.06)%210);
   ctx.beginPath();ctx.moveTo(rx,0);ctx.lineTo(rx+52,0);
   ctx.lineTo(rx+150,H);ctx.lineTo(rx+40,H);ctx.fill()}}
 drawWorld();
 drawFogLayer(ctx,G.region,RCX,G.time,.08); // mid fog, behind actors
 G.enemies.forEach(e=>{if(e.dead||Math.abs(e.x-RCX-W/2)>W/2+90)return;
  const ex=ix(e)-RCX,ey=iy(e)-RCY;
  drawShadow(ex,ix(e),iy(e)+(e.h||40),RCY,15,.28);
  drawEnemySprite(ctx,e.type==='cult'?'cultist':e.type,ex,ey+((e.type==='brute'||e.type==='thorn'||e.type==='ember')?50:(e.type==='wraith'||e.type==='shade')?34:e.type==='dummy'?48:e.type==='shieldbearer'?44:40),
   e.dir,G.time,e.hurt>0.08,e);
  if(e.type!=='dummy'&&e.hp<e.maxhp){const x=ex,y=ey;
   px(ctx,x-16,y-14,32,5,'#0a0605');px(ctx,x-15,y-13,30*clamp(e.hp/e.maxhp,0,1),3,'#c81e1e');
   // Poise bar (audit9 #38): 3px amber under HP, last pip flashes.
   if(e.maxPoise&&e.poise<e.maxPoise){
    px(ctx,x-16,y-8,32,3,'#0a0605');
    const frac=clamp(e.poise/e.maxPoise,0,1);
    px(ctx,x-15,y-7.5,30*frac,2,
     e.poise<=1&&((G.time*10)|0)%2?'#ffffff':'#ffb040')}}
  if(e.state==='windup')teleMarker(ex,ey-30,e._teleKind||'melee')});
 for(const ai of G.afterimages||[]){ // teleport ghosts (audit9 #18)
  ctx.save();ctx.globalAlpha=Math.max(0,0.4*(1-ai.t/0.45));
  drawEnemySprite(ctx,'boss',ai.x-RCX,ai.y-RCY+58,ai.dir,G.time,false,
   {id:ai.id,state:'active',st:0.1,phase:2,awake:true,atkName:'teleport'});
  ctx.restore()}
 if(G.boss&&G.boss.id==='abyss-sovereign'&&G.boss.awake&&G.boss.arena){
  // arenaShift made visible (audit9 #38): dashed void walls.
  ctx.save();ctx.strokeStyle='rgba(167,120,255,.75)';ctx.lineWidth=2;
  ctx.setLineDash([7,6]);ctx.lineDashOffset=-G.time*30;
  for(const bx of G.boss.arena){ctx.beginPath();
   const by=(supportY(bx,G.boss.supportY??318)??318)-RCY;
   ctx.moveTo(bx-RCX,40-RCY);ctx.lineTo(bx-RCX,by);ctx.stroke()}
  ctx.setLineDash([]);ctx.restore();
  if(G.boss.phase===3){const rx=G.boss.x-RCX,ry=(G.boss.supportY??318)-RCY;
   glowDither(ctx,rx,ry-8,34,'150,100,255',0.4);
   px(ctx,rx-2,ry-26,4,26,'#a678ff');px(ctx,rx-8,ry-16,16,3,'#c4a6ff')}}
 if(G.boss&&!G.boss.dead&&Math.abs(G.boss.x-RCX-W/2)<W/2+140){
  if(G.boss.state==='windup')
   teleMarker(ix(G.boss)-RCX,iy(G.boss)-RCY-34,G.boss._teleKind||'melee',true);
  drawShadow(ix(G.boss)-RCX,ix(G.boss),iy(G.boss)+58,RCY,26,.32);
  drawEnemySprite(ctx,'boss',ix(G.boss)-RCX,iy(G.boss)-RCY+58,G.boss.dir,G.time,
   G.boss.hurt>0.08,G.boss);
  const wp=bossWeakPoint(G.boss);
  if(wp){const wx=wp.x-RCX,wy=wp.y-RCY,pu=1+Math.sin(G.time*9)*.18;
   glowDither(ctx,wx,wy,26*pu,'255,233,168',.65);
   px(ctx,wx-3,wy-3,7,7,'#fff3cf');px(ctx,wx-1,wy-1,3,3,'#e0483a')}}
 {const ar=G.progress?.extras?.arena; // arena ghost of best run
   if(ar?.active&&ar.ghostBest?.length){const gp=ghostAt(ar.ghostBest,
     (G.playTime||0)-(ar.startedPlayTime||0));
    if(gp){ctx.save();ctx.globalAlpha=.38;
     drawHero(ctx,gp.x-RCX,gp.y-RCY+42,1,'idle',G.time,0,0,'longsword');
     ctx.restore();px(ctx,gp.x-RCX-10,gp.y-RCY-8,20,2,'rgba(168,200,255,.6)')}}}
 {const hx=ix(P)-RCX,hy=iy(P)-RCY;
  drawShadow(hx,ix(P),iy(P)+42,RCY,14,.30);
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
  // Per-kind silhouettes (audit9 #32), not one 8x8 square.
  const col=p.kind==='holy'?"255,233,168":p.kind==='flame'?"255,138,58"
   :p.friendly?"255,217,138":"196,128,255";
  glowDither(ctx,x,y,p.r>10?p.r+8:15,col,.5);
  const dirS=Math.sign(p.vx)||1;
  if(p.kind==='wave'||p.kind==='flame'){ // flame crest
   for(let i=0;i<4;i++)px(ctx,x-8+i*5,y-6-Math.sin(G.time*16+i*1.7)*4-i,
     5,12+i*2,i%2?'#ff8a3a':'#ffb066');
   px(ctx,x-9,y+4,18,4,'#c8501e')}
  else if(p.kind==='root'){ // vine with thorns
   px(ctx,x-10,y-2,20,5,'#3d5a3a');
   for(let i=0;i<4;i++)px(ctx,x-8+i*6,y-8,3,7,'#a8c686')}
  else if(p.kind==='rift'){ // vertical void crack
   px(ctx,x-2,y-16,4,32,'#a678ff');px(ctx,x-7,y-8,14,3,'#c4a6ff');
   px(ctx,x-5,y+6,10,3,'#7a52c9');px(ctx,x-1,y-10,2,20,'#ffffff')}
  else if(p.kind==='holy'){ // 4-point star
   px(ctx,x-2,y-9,4,18,'#ffe9a8');px(ctx,x-9,y-2,18,4,'#ffe9a8');
   px(ctx,x-2,y-2,4,4,'#ffffff')}
  else if(p.kind==='abyss'){ // crystal shard
   ctx.fillStyle='#a678ff';ctx.beginPath();
   ctx.moveTo(x+dirS*10,y);ctx.lineTo(x-dirS*6,y-6);ctx.lineTo(x-dirS*3,y);
   ctx.lineTo(x-dirS*6,y+6);ctx.closePath();ctx.fill();
   px(ctx,x-1,y-2,3,3,'#e9dcff')}
  else if(p.kind==='curse'){ // ringed orb
   ctx.strokeStyle='#b060ff';ctx.lineWidth=2.4;ctx.beginPath();
   ctx.arc(x,y,7,0,7);ctx.stroke();px(ctx,x-3,y-3,6,6,'#e6ccff')}
  else{px(ctx,x-4,y-4,8,8,p.friendly?'#ffd98a':'#e6ccff');
   px(ctx,x-2,y-2,4,4,'#ffffff')}});
 for(let i=0;i<POOL.length;i++){const p=POOL[i];if(!p.on)continue;
  ctx.globalAlpha=clamp(p.life/p.max,0,1);
  if(p.streak){ctx.strokeStyle=p.col;ctx.lineWidth=p.sz*0.8;
   ctx.beginPath();ctx.moveTo(p.x-RCX-p.vx*0.035,p.y-RCY-p.vy*0.035);
   ctx.lineTo(p.x-RCX,p.y-RCY);ctx.stroke()}
  else px(ctx,p.x-RCX,p.y-RCY,p.sz,p.sz,p.col)}ctx.globalAlpha=1;
 {const scol=G.regionData?.palette?.particle||'rgba(248,250,252,.9)';
  for(let i=0;i<G.snow.length;i++){const s=G.snow[i];
   px(ctx,s.x,s.y,s.sz,s.sz,scol)}}
 ctx.font='bold 13px Vazirmatn,Tahoma';ctx.textAlign='center';
 G.floaters.forEach(f=>{ctx.globalAlpha=1-f.t/0.85;ctx.fillStyle=f.col;
  ctx.strokeStyle='rgba(0,0,0,.6)';ctx.lineWidth=3;
  const fx=f.x-RCX,fy=f.y-RCY;ctx.strokeText(f.txt,fx,fy);ctx.fillText(f.txt,fx,fy)});
 ctx.globalAlpha=1;
 /* foreground silhouettes (depth), occlusion-faded behind the hero */
 if(G.state!=='menu')
  drawForeground(ctx,G.region,G.regionData?.palette,RCX,ix(P)-RCX);
 if(G.debug){ctx.fillStyle='rgba(0,0,0,.65)';ctx.fillRect(8,8,250,102);
  ctx.fillStyle='#9fe8a8';ctx.font='11px monospace';ctx.textAlign='left';
  ctx.fillText(`region ${G.region} state ${G.state}`,14,24);
  ctx.fillText(`P ${Math.round(P.x)},${Math.round(P.y)} v ${Math.round(P.vx)},${Math.round(P.vy)} hp ${Math.round(P.hp)}`,14,40);
  ctx.fillText(`enemies ${G.enemies.filter(e=>!e.dead).length} boss ${G.boss?G.boss.state+' ph'+G.boss.phase:'-'}`,14,56);
  ctx.fillText(`mor ${Math.round(P.mor)} souls ${P.souls} cam ${Math.round(G.cam.x)}`,14,72);
  {const pf=window.__wdPerf?.stats;
   ctx.fillText(pf?`frame avg ${pf.avgMs}ms 1%low ${pf.low1Fps}fps spike ${pf.spikes}`:'frame -',14,88);}
  ctx.strokeStyle='rgba(255,80,80,.8)';ctx.strokeRect(P.x-RCX-9,P.y-RCY,18,42)}
 ctx.restore();
 // Screen-space effects OUTSIDE the shake transform (audit9 #35).
 if((G._qualEff??G.S.qual)>0&&!G.S.reduced)ctx.drawImage(vignette(),0,0); // #113
 if(G.dailyMods?.fog&&G.state==='play'){
  const fg=ctx.createRadialGradient(W/2,H/2,H*0.22,W/2,H/2,H*0.72);
  fg.addColorStop(0,'rgba(180,190,205,0)');
  fg.addColorStop(1,'rgba(180,190,205,0.55)');
  ctx.fillStyle=fg;ctx.fillRect(0,0,W,H)}
 if(G.state==='play'&&P.hp<=25&&!P.dead){
  ctx.fillStyle=`rgba(140,10,16,${G.S.reduced?0.12:0.10+0.08*Math.sin(G.time*5.2)})`;
  ctx.fillRect(0,0,W,14);ctx.fillRect(0,H-14,W,14);
  ctx.fillRect(0,0,14,H);ctx.fillRect(W-14,0,14,H)}
 if(P._goldFlash>0){ctx.fillStyle=
  `rgba(255,220,130,${(P._goldFlash/0.25*(G.S.reduced?0.06:0.22)).toFixed(3)})`;
  ctx.fillRect(0,0,W,H)}
 if(P._pitFlash>0){ctx.fillStyle=
  `rgba(190,220,255,${(P._pitFlash/0.15*(G.S.reduced?0.08:0.3)).toFixed(3)})`;
  ctx.fillRect(0,0,W,H)}
 drawOverlays()}

/* ================= v7.1 gothic presentation =================
   Boss intro card, zone-name card, notice plaque, world prompt, boss HP
   bar identity, decals, shortcut doors, destructibles, backtrack chests.
   Ornate gold filigree + Cinzel/Vazirmatn serif, dramatic fades — no plain
   text overlays. All canvas, 60fps-cheap (paths only, no shadowBlur). */
const GOLD='#e8c877',GOLD_HI='#ffeec2',INK='#f7f1de';
const isFa=()=>G.lang==='fa';
function serif(pxSize,weight=700){return `${weight} ${pxSize}px ${isFa()
  ?'Vazirmatn,Tahoma,sans-serif':'Cinzel,Georgia,serif'}`}
function setText(pxSize,weight=700,spacing=0){
 ctx.font=serif(pxSize,weight);ctx.textAlign='center';ctx.textBaseline='middle';
 ctx.direction=isFa()?'rtl':'ltr';
 try{ctx.letterSpacing=(isFa()?0:spacing)+'px'}catch(e){}}
// Fit elegant type inside the ornate frame at any name length / language.
const _fitCache=new Map();
function fitText(text,size,weight,spacing,maxW){
 const key=text+'|'+size+'|'+weight+'|'+spacing+'|'+maxW+'|'+G.lang;
 const hit=_fitCache.get(key);
 if(hit){setText(hit[0],weight,hit[1]);return hit[0]}
 setText(size,weight,spacing);
 const w=ctx.measureText(text).width+(isFa()?0:spacing*text.length);
 if(w>maxW){size=Math.max(15,Math.floor(size*maxW/w));
  spacing=Math.max(1,spacing*maxW/w);setText(size,weight,spacing)}
 if(_fitCache.size>128)_fitCache.clear();
 _fitCache.set(key,[size,spacing]);
 return size}
function diamond(cx,cy,r,col){ctx.fillStyle=col;ctx.beginPath();
 ctx.moveTo(cx,cy-r);ctx.lineTo(cx+r*0.62,cy);ctx.lineTo(cx,cy+r);
 ctx.lineTo(cx-r*0.62,cy);ctx.closePath();ctx.fill()}
function filigree(cx,y,w,accent,alpha=1){
 ctx.save();ctx.globalAlpha=alpha;
 const g=ctx.createLinearGradient(cx-w/2,0,cx+w/2,0);
 g.addColorStop(0,'rgba(201,164,74,0)');g.addColorStop(0.18,accent);
 g.addColorStop(0.5,GOLD_HI);g.addColorStop(0.82,accent);
 g.addColorStop(1,'rgba(201,164,74,0)');
 ctx.strokeStyle=g;ctx.lineWidth=1.4;
 ctx.beginPath();ctx.moveTo(cx-w/2,y);ctx.lineTo(cx-14,y);
 ctx.moveTo(cx+14,y);ctx.lineTo(cx+w/2,y);ctx.stroke();
 ctx.lineWidth=0.8;ctx.globalAlpha=alpha*0.55;
 ctx.beginPath();ctx.moveTo(cx-w/2+8,y+3.5);ctx.lineTo(cx-20,y+3.5);
 ctx.moveTo(cx+20,y+3.5);ctx.lineTo(cx+w/2-8,y+3.5);ctx.stroke();
 ctx.globalAlpha=alpha;
 // curls either side of the centre diamond
 for(const sgn of[-1,1]){ctx.beginPath();
  ctx.arc(cx+sgn*24,y,5,sgn>0?Math.PI*0.9:-Math.PI*0.1,
    sgn>0?Math.PI*2.15:Math.PI*1.25,sgn<0);ctx.stroke();
  diamond(cx+sgn*(w/2-4),y,3.4,accent)}
 diamond(cx,y,6.5,GOLD_HI);diamond(cx,y,3,accent);
 ctx.restore()}
function cornerCurl(x,y,dx,dy,accent,alpha=1){
 ctx.save();ctx.globalAlpha=alpha;ctx.strokeStyle=accent;ctx.lineWidth=1.3;
 ctx.beginPath();ctx.moveTo(x+dx*26,y);ctx.lineTo(x,y);ctx.lineTo(x,y+dy*26);
 ctx.stroke();
 ctx.beginPath();ctx.arc(x+dx*9,y+dy*9,6.5,0,Math.PI*1.55);ctx.stroke();
 diamond(x,y,3.6,GOLD_HI);ctx.restore()}
function ornamentIcon(kind,cx,cy,r,accent,alpha=1){
 ctx.save();ctx.globalAlpha=alpha;ctx.strokeStyle=accent;
 ctx.fillStyle=accent;ctx.lineWidth=1.6;
 if(kind==='halo'){ctx.beginPath();ctx.arc(cx,cy,r*0.62,0,7);ctx.stroke();
  ctx.lineWidth=1;ctx.beginPath();ctx.arc(cx,cy,r*0.86,0,7);
  ctx.globalAlpha=alpha*0.45;ctx.stroke();ctx.globalAlpha=alpha;
  for(let i=0;i<8;i++){const a=i/8*Math.PI*2;
   ctx.beginPath();ctx.moveTo(cx+Math.cos(a)*r*0.95,cy+Math.sin(a)*r*0.95);
   ctx.lineTo(cx+Math.cos(a)*r*1.18,cy+Math.sin(a)*r*1.18);ctx.stroke()}
  diamond(cx,cy,r*0.3,GOLD_HI)}
 else if(kind==='flame'){ctx.beginPath();
  ctx.moveTo(cx,cy-r*1.15);
  ctx.bezierCurveTo(cx+r*0.75,cy-r*0.25,cx+r*0.6,cy+r*0.55,cx,cy+r*0.95);
  ctx.bezierCurveTo(cx-r*0.6,cy+r*0.55,cx-r*0.75,cy-r*0.25,cx,cy-r*1.15);
  ctx.globalAlpha=alpha*0.28;ctx.fill();ctx.globalAlpha=alpha;ctx.stroke();
  ctx.beginPath();ctx.moveTo(cx,cy-r*0.35);
  ctx.bezierCurveTo(cx+r*0.34,cy+r*0.1,cx+r*0.26,cy+r*0.5,cx,cy+r*0.72);
  ctx.bezierCurveTo(cx-r*0.26,cy+r*0.5,cx-r*0.34,cy+r*0.1,cx,cy-r*0.35);
  ctx.fillStyle=GOLD_HI;ctx.fill()}
 else if(kind==='eye'){ctx.beginPath();
  ctx.moveTo(cx-r*1.25,cy);
  ctx.quadraticCurveTo(cx,cy-r*1.05,cx+r*1.25,cy);
  ctx.quadraticCurveTo(cx,cy+r*1.05,cx-r*1.25,cy);ctx.stroke();
  ctx.beginPath();ctx.arc(cx,cy,r*0.42,0,7);ctx.stroke();
  diamond(cx,cy,r*0.3,GOLD_HI);
  for(const sgn of[-1,1])diamond(cx+sgn*r*1.45,cy,3,accent)}
 else{ // crystal / diamond
  ctx.beginPath();ctx.moveTo(cx,cy-r*1.2);ctx.lineTo(cx+r*0.72,cy-r*0.2);
  ctx.lineTo(cx,cy+r*1.2);ctx.lineTo(cx-r*0.72,cy-r*0.2);ctx.closePath();
  ctx.globalAlpha=alpha*0.24;ctx.fill();ctx.globalAlpha=alpha;ctx.stroke();
  ctx.lineWidth=1;ctx.beginPath();
  ctx.moveTo(cx-r*0.72,cy-r*0.2);ctx.lineTo(cx+r*0.72,cy-r*0.2);
  ctx.moveTo(cx,cy-r*1.2);ctx.lineTo(cx,cy+r*1.2);ctx.stroke();
  diamond(cx,cy-r*0.2,r*0.2,GOLD_HI)}
 ctx.restore()}
const envelope=(t,dur,fadeIn=0.45,fadeOut=0.55)=>
 clamp(Math.min(t/fadeIn,(dur-t)/fadeOut),0,1);

/* ---------- decals ---------- */
const DECAL_COLS={blood:['90,13,22','125,20,32'],scorch:['10,7,5','26,16,10'],
 rubble:['58,50,42','84,72,58'],holy:['160,124,52','220,180,90']};
function drawDecals(cx,cy){
 for(const d of DECALS){const x=d.x-cx,y=d.y-cy;
  if(x<-70||x>W+70)continue;
  const a=decalAlpha(d);if(a<=0)continue;
  const cols=DECAL_COLS[d.kind]||DECAL_COLS.blood;
  ctx.save();
  for(let i=0;i<6;i++){const h1=hash(d.seed+i*7.3),h2=hash(d.seed+i*13.7);
   const bx=x+(h1-0.5)*d.scale*1.7,by=y+(h2-0.5)*4+1;
   const rx=d.scale*(i===0?0.85:0.24+h1*0.3),ry=Math.max(1.6,rx*0.22);
   ctx.fillStyle=`rgba(${cols[i%2]},${(i===0?0.62:0.42)*a})`;
   ctx.beginPath();ctx.ellipse(bx,by,rx,ry,0,0,7);ctx.fill()}
  if(d.kind==='blood'){ctx.fillStyle=`rgba(160,32,44,${0.35*a})`;
   ctx.beginPath();ctx.ellipse(x-d.scale*0.2,y-1,d.scale*0.3,2,0,0,7);ctx.fill()}
  ctx.restore()}}

/* ---------- world objects: doors / crates / walls / chests ---------- */
function drawWorldObjects(cx,cy){
 const accent=G.regionData?.palette?.accent||GOLD;
 for(const sc of shortcuts)for(const[dx,far]of[[sc.nearX,false],[sc.farX,true]]){
  const x=dx-cx,y=((far?sc.farY:sc.nearY)??318)-cy;
  if(x<-110||x>W+110)continue;
  px(ctx,x-40,y-4,80,5,'#576476'); // threshold step seated in floor
  // stone arch + door
  px(ctx,x-30,y-118,12,118,'#39424f');px(ctx,x+18,y-118,12,118,'#39424f');
  px(ctx,x-38,y-134,76,16,'#46525e');px(ctx,x-38,y-134,76,3,accent);
  px(ctx,x-30,y-118,3,118,'rgba(255,255,255,.14)');
  if(sc.open){const pu=0.3+0.1*Math.sin(G.time*3);
   ctx.fillStyle=`rgba(255,232,178,${pu})`;ctx.fillRect(x-18,y-116,36,116);
   px(ctx,x-2,y-116,3,116,GOLD_HI);
   glowDither(ctx,x,y-60,54,'242,211,138',0.5)}
  else{ctx.fillStyle='#171321';ctx.fillRect(x-18,y-116,36,116);
   for(let i=0;i<3;i++)px(ctx,x-14+i*12,y-116,4,116,'#2a2438');
   // chains across the locked door
   ctx.strokeStyle='rgba(190,198,212,.75)';ctx.lineWidth=2;
   ctx.beginPath();ctx.moveTo(x-18,y-104);ctx.lineTo(x+18,y-58);
   ctx.moveTo(x+18,y-104);ctx.lineTo(x-18,y-58);ctx.stroke();
   glowDither(ctx,x,y-82,30,'160,170,190',0.4)}
  ornamentIcon('diamond',x,y-142,7,sc.open?GOLD_HI:'#8a94a6');
  if(far&&!sc.open){ // the lever, only on the far side
   const lx=x+44;px(ctx,lx-3,y-34,6,34,'#39424f');
   ctx.strokeStyle=GOLD;ctx.lineWidth=3;ctx.beginPath();
   ctx.moveTo(lx,y-32);ctx.lineTo(lx+13,y-52);ctx.stroke();
   diamond(lx+15,y-55,5,GOLD_HI);
   glowDither(ctx,lx+15,y-55,20,'242,211,138',0.55)}}
 for(const d of destructibles){if(d.broken)continue;
  const x=d.x-cx,y=d.y-cy;if(x<-90||x>W+90)continue;
  const x0=x-d.w/2,y0=y-d.h,cracked=d.hp<d.maxhp;
  if(d.kind==='crate'){
   px(ctx,x0,y0,d.w,d.h,'#5a4230');
   px(ctx,x0,y0,d.w,5,'#77563c');px(ctx,x0,y-5,d.w,5,'#463222');
   px(ctx,x0,y0,5,d.h,'#6b4e36');px(ctx,x0+d.w-5,y0,5,d.h,'#6b4e36');
   ctx.strokeStyle='#3c2a1c';ctx.lineWidth=4;ctx.beginPath();
   ctx.moveTo(x0+3,y0+3);ctx.lineTo(x0+d.w-3,y-3);
   ctx.moveTo(x0+d.w-3,y0+3);ctx.lineTo(x0+3,y-3);ctx.stroke();
   px(ctx,x-2,y0+d.h/2-2,5,5,GOLD);
   if(cracked){ctx.strokeStyle='rgba(20,12,6,.9)';ctx.lineWidth=1.6;
    ctx.beginPath();ctx.moveTo(x-8,y0+4);ctx.lineTo(x-2,y0+16);
    ctx.lineTo(x-10,y0+28);ctx.stroke()}}
  else{ // cracked wall: stone courses + glowing seam
   px(ctx,x0,y0,d.w,d.h,'#3d4654');
   for(let ry=y0+16;ry<y-4;ry+=22){px(ctx,x0,ry,d.w,2,'#2b333f');
    px(ctx,x0+((ry/22|0)%2?6:14),ry-20,2,20,'#2b333f')}
   px(ctx,x0,y0,d.w,4,'#576476');px(ctx,x0,y0,3,d.h,'rgba(255,255,255,.13)');
   if(d.indestructible){ // pillar/shell: base plinth + capital/cornice
    px(ctx,x0-4,y-12,d.w+8,12,'#46525e');px(ctx,x0-4,y-12,d.w+8,3,'#667482');
    px(ctx,x0-5,y0-2,d.w+10,10,'#46525e');px(ctx,x0-5,y0-2,d.w+10,3,accent);
    if(d.h>=90&&d.w>=20){ // inset window slit in the architecture
     const wy=y0+26;px(ctx,x-5,wy,10,30,'#14101f');
     px(ctx,x-3,wy+2,6,26,accent);px(ctx,x-1,wy+2,2,26,'#fff3cf');
     px(ctx,x-7,wy+30,14,3,'#576476')}}
   ctx.strokeStyle=cracked?'rgba(255,214,150,.95)':'rgba(12,14,20,.85)';
   ctx.lineWidth=cracked?2.2:1.6;ctx.beginPath();
   ctx.moveTo(x+2,y0+8);ctx.lineTo(x-5,y0+d.h*0.34);
   ctx.lineTo(x+5,y0+d.h*0.58);ctx.lineTo(x-3,y-10);ctx.stroke();
   if(cracked)glowDither(ctx,x,y0+d.h/2,34,'242,211,138',0.5);
   diamond(x,y0+16,4,accent)}}
 for(const b of backtracks){
  const x=b.x-cx,y=b.y-cy;if(x<-110||x>W+110)continue;
  const col=b.kind==='dash'?'#b060ff':'#f0d48a';
  if(!b.opened&&b.barrier){ // seal / rift field in front of the cache
   const bx=b.x+(b.barrier.dx||-34)-cx,bw=b.barrier.w||22,bh=b.barrier.h||140;
   const g=ctx.createLinearGradient(bx,0,bx+bw,0);
   g.addColorStop(0,'rgba(10,8,20,.15)');
   g.addColorStop(0.5,b.kind==='dash'?'rgba(140,80,255,.42)':'rgba(240,212,138,.38)');
   g.addColorStop(1,'rgba(10,8,20,.15)');
   ctx.fillStyle=g;ctx.fillRect(bx,y-bh,bw,bh);
   for(let i=0;i<4;i++)diamond(bx+bw/2,y-bh+22+i*(bh-40)/3,4.5,col)}
  // chest
  px(ctx,x-24,y-26,48,26,'#4a3423');px(ctx,x-24,y-26,48,5,'#65482e');
  px(ctx,x-24,y-8,48,3,'#33241a');
  if(b.opened){px(ctx,x-26,y-40,52,9,'#65482e');
   glowDither(ctx,x,y-30,44,'255,233,168',0.65);
   px(ctx,x-16,y-31,32,4,'#ffe9a8')}
  else{ctx.beginPath();ctx.arc(x,y-26,24,Math.PI,0);
   ctx.fillStyle='#5a4028';ctx.fill();
   px(ctx,x-24,y-29,48,4,GOLD);
   ornamentIcon(b.kind==='dash'?'eye':'halo',x,y-44,10,col,
     0.75+0.25*Math.sin(G.time*2.6));
   glowDither(ctx,x,y-40,36,b.kind==='dash'?'176,96,255':'240,212,138',0.5)}
  px(ctx,x-3,y-22,7,10,GOLD);diamond(x,y-17,3,'#5a4210')}}

/* ---------- cinematic card (boss intro / region entry) ---------- */
function drawCinematic(c){
 const a=envelope(c.t,c.dur,0.3,0.45);if(a<=0)return;
 const boss=c.kind==='boss';
 const barH=(boss?40:30)*clamp(c.t/0.55,0,1)*clamp((c.dur-c.t)/0.5,0,1);
 ctx.save();
 // letterbox + breathing darkness
 ctx.fillStyle='rgba(2,2,6,.96)';
 ctx.fillRect(0,0,W,barH);ctx.fillRect(0,H-barH,W,barH);
 const vg=ctx.createRadialGradient(W/2,H/2,H*0.18,W/2,H/2,H*0.95);
 vg.addColorStop(0,'rgba(4,3,10,0)');
 vg.addColorStop(1,`rgba(4,3,10,${0.78*a})`);
 ctx.fillStyle=vg;ctx.fillRect(0,0,W,H);
 ctx.fillStyle=`rgba(6,4,14,${(boss?0.52:0.34)*a})`;ctx.fillRect(0,0,W,H);
 const cx=W/2,cy=boss?H/2-8:H-92;
 const settle=1+0.035*Math.max(0,1-c.t/0.9);
 ctx.translate(cx,cy);ctx.scale(settle,settle);ctx.translate(-cx,-cy);
 const accent=c.accent||GOLD;
 if(boss)ornamentIcon(c.ornament||'diamond',cx,cy-(c.full?74:62),
   c.full?21:16,accent,a);
 // epithet above, name, filigree, subtitle below
 if(c.sub&&boss){fitText(isFa()?c.sub:c.sub.toUpperCase(),
   c.full?14:12,600,4,500);
  ctx.fillStyle=accent;ctx.globalAlpha=a*0.92;
  ctx.fillText(isFa()?c.sub:c.sub.toUpperCase(),cx,cy-(c.full?40:34))}
 filigree(cx,cy-(boss?(c.full?24:20):34),boss?430:360,accent,a);
 fitText(c.name,boss?(c.full?(isFa()?38:36):(isFa()?29:27))
   :(isFa()?30:28),700,7,boss?486:440);
 ctx.globalAlpha=a;
 ctx.fillStyle='rgba(0,0,0,.75)';
 ctx.fillText(c.name,cx+2,cy+3);
 const ng=ctx.createLinearGradient(0,cy-20,0,cy+20);
 ng.addColorStop(0,'#fff8e6');ng.addColorStop(0.55,INK);
 ng.addColorStop(1,accent);
 ctx.fillStyle=ng;ctx.fillText(c.name,cx,cy);
 filigree(cx,cy+(boss?26:34),boss?430:360,accent,a);
 if(c.sub&&!boss){fitText(c.sub,14,600,2,470);ctx.globalAlpha=a*0.9;
  ctx.fillStyle='#e6d9b8';ctx.fillText(c.sub,cx,cy+56)}
 // corner curls framing the card
 const fw=boss?252:216,fh=boss?(c.full?104:88):66;
 cornerCurl(cx-fw,cy-fh,1,1,accent,a*0.8);
 cornerCurl(cx+fw,cy-fh,-1,1,accent,a*0.8);
 cornerCurl(cx-fw,cy+fh,1,-1,accent,a*0.8);
 cornerCurl(cx+fw,cy+fh,-1,-1,accent,a*0.8);
 ctx.globalAlpha=1;ctx.restore();
 if(c.t>0.55){setText(11,600,3);
  ctx.globalAlpha=0.55*a*(0.7+0.3*Math.sin(G.time*3));
  ctx.fillStyle='#cfc2a0';
  ctx.fillText(isFa()?'هر کلید یا ضربه — رد کردن':'ANY KEY / TAP — SKIP',
    W/2,H-barH-16);ctx.globalAlpha=1}}

/* ---------- zone-name card ---------- */
function drawZoneCard(z){
 const a=envelope(z.t,z.dur,0.55,0.8);if(a<=0)return;
 const cx=W/2,cy=86-(1-clamp(z.t/0.55,0,1))*10;
 const accent=z.accent||GOLD;
 ctx.save();
 const g=ctx.createRadialGradient(cx,cy,10,cx,cy,240);
 g.addColorStop(0,`rgba(6,4,14,${0.52*a})`);g.addColorStop(1,'rgba(6,4,14,0)');
 ctx.fillStyle=g;ctx.fillRect(cx-260,cy-64,520,128);
 ornamentIcon('diamond',cx,cy-38,9,accent,a);
 filigree(cx,cy-20,320,accent,a*0.95);
 fitText(z.name,isFa()?27:25,700,6,470);ctx.globalAlpha=a;
 ctx.fillStyle='rgba(0,0,0,.7)';ctx.fillText(z.name,cx+1.5,cy+2);
 const ng=ctx.createLinearGradient(0,cy-14,0,cy+14);
 ng.addColorStop(0,'#fff8e6');ng.addColorStop(1,accent);
 ctx.fillStyle=ng;ctx.fillText(z.name,cx,cy);
 if(z.sub){fitText(z.sub,13,600,2,440);ctx.globalAlpha=a*0.88;
  ctx.fillStyle='#e6d9b8';ctx.fillText(z.sub,cx,cy+27)}
 filigree(cx,cy+44,260,accent,a*0.8);
 ctx.restore()}

/* ---------- notice plaque + world prompt ---------- */
function plaque(cx,cy,title,sub,accent,a,size=16){
 fitText(title,size,700,2,520);
 const tw=ctx.measureText(title).width;
 setText(12,600,1);const sw=sub?ctx.measureText(sub).width:0;
 const w=Math.min(560,Math.max(tw,sw)+56),h=sub?52:size+20;
 ctx.save();ctx.globalAlpha=a;
 const g=ctx.createLinearGradient(0,cy-h/2,0,cy+h/2);
 g.addColorStop(0,'rgba(34,26,44,.92)');g.addColorStop(1,'rgba(10,7,18,.94)');
 ctx.fillStyle=g;ctx.fillRect(cx-w/2,cy-h/2,w,h);
 ctx.strokeStyle=accent;ctx.lineWidth=1.2;
 ctx.strokeRect(cx-w/2,cy-h/2,w,h);
 ctx.strokeStyle='rgba(232,200,119,.35)';ctx.lineWidth=0.8;
 ctx.strokeRect(cx-w/2+4,cy-h/2+4,w-8,h-8);
 cornerCurl(cx-w/2,cy-h/2,1,1,accent,a);
 cornerCurl(cx+w/2,cy-h/2,-1,1,accent,a);
 cornerCurl(cx-w/2,cy+h/2,1,-1,accent,a);
 cornerCurl(cx+w/2,cy+h/2,-1,-1,accent,a);
 diamond(cx-w/2,cy,4.5,GOLD_HI);diamond(cx+w/2,cy,4.5,GOLD_HI);
 fitText(title,size,700,2,520);ctx.fillStyle=INK;
 ctx.fillText(title,cx,cy+(sub?-11:0));
 if(sub){setText(12,600,1);ctx.fillStyle=accent;
  ctx.fillText(sub,cx,cy+13)}
 ctx.restore()}
function drawNotice(n){
 const a=envelope(n.t,n.dur,0.35,0.6);if(a<=0)return;
 plaque(W/2,56,n.title,n.sub,n.accent||GOLD,a)}
function drawWorldPrompt(){
 const pr=G.worldPrompt;if(!pr||G.state!=='play')return;
 const cx=clamp(pr.x-camX(),90,W-90),cy=pr.y-camY()+Math.sin(G.time*3.4)*2.5;
 plaque(cx,cy,pr.text,'',pr.locked?'#c98a6a':GOLD,0.96,13)}

/* ---------- boss HP bar identity ---------- */
let _bossBarEl=undefined;
function _bossDomBar(){ if(_bossBarEl===undefined)
  _bossBarEl=typeof document!=='undefined'?document.getElementById('bossbar'):null;
 return _bossBarEl; }
function drawBossBar(){
 const e=G.boss;
 const domBar=_bossDomBar();
 if(!e||e.dead||!e.awake||G.state!=='play'){
  G._bossBarA=0;if(domBar&&!domBar.classList.contains('hidden'))
   domBar.classList.add('hidden');return}
 // canvas bar replaces the DOM bar (per-boss identity lives here)
 if(domBar&&!domBar.classList.contains('hidden'))
  domBar.classList.add('hidden');
 G._bossBarA=clamp((G._bossBarA||0)+0.045,0,1);
 const a=G._bossBarA*(G.cinematic?.kind==='boss'?0.25:1);
 const idn=bossIdentity(e.id),accent=idn.accent;
 const bw=Math.min(500,W-130),cx=W/2,x0=cx-bw/2,by=H-46;
 const frac=clamp(e.hp/e.maxhp,0,1);
 // ghost chip damage lag
 if(!G._bossGhost||G._bossGhost.id!==e.id||frac>G._bossGhost.frac)
  G._bossGhost={id:e.id,frac};
 else G._bossGhost.frac=Math.max(frac,G._bossGhost.frac-0.0035);
 ctx.save();ctx.globalAlpha=a;
 // soft dark bed so the bar reads over any ground
 const bed=ctx.createRadialGradient(cx,by,20,cx,by,bw*0.62);
 bed.addColorStop(0,'rgba(4,3,10,.62)');bed.addColorStop(1,'rgba(4,3,10,0)');
 ctx.fillStyle=bed;ctx.fillRect(cx-bw*0.65,by-58,bw*1.3,84);
 // name + epithet
 setText(isFa()?17:16,700,5);
 ctx.fillStyle='rgba(0,0,0,.8)';
 ctx.fillText(e.name?.[G.lang]||e.id,cx+1.5,by-31);
 const ng=ctx.createLinearGradient(0,by-42,0,by-22);
 ng.addColorStop(0,'#fff8e6');ng.addColorStop(1,accent);
 ctx.fillStyle=ng;ctx.fillText(e.name?.[G.lang]||e.id,cx,by-32);
 setText(10.5,600,3);ctx.globalAlpha=a*0.85;ctx.fillStyle=accent;
 ctx.fillText(isFa()?idn.epithet.fa:idn.epithet.en.toUpperCase(),cx,by-17);
 ctx.globalAlpha=a;
 filigree(cx,by-8,bw*0.72,accent,a*0.9);
 // frame: double gold rule, corner curls, end ornaments
 ctx.strokeStyle=accent;ctx.lineWidth=1.4;
 ctx.strokeRect(x0,by,bw,11);
 ctx.strokeStyle='rgba(255,238,194,.4)';ctx.lineWidth=0.8;
 ctx.strokeRect(x0+2.5,by+2.5,bw-5,6);
 cornerCurl(x0,by,-1,-1,accent,a);cornerCurl(x0+bw,by,1,-1,accent,a);
 cornerCurl(x0,by+11,-1,1,accent,a);cornerCurl(x0+bw,by+11,1,1,accent,a);
 ornamentIcon(idn.ornament,x0-24,by+5,11,accent,a);
 ornamentIcon(idn.ornament,x0+bw+24,by+5,11,accent,a);
 // track, ghost, fill, segment ticks
 ctx.fillStyle='rgba(8,5,14,.88)';ctx.fillRect(x0+2,by+2,bw-4,7);
 if(G._bossGhost.frac>frac){ctx.fillStyle='rgba(255,244,220,.55)';
  ctx.fillRect(x0+2+frac*(bw-4),by+2,(G._bossGhost.frac-frac)*(bw-4),7)}
 const fg=ctx.createLinearGradient(0,by,0,by+11);
 fg.addColorStop(0,idn.fill[0]);fg.addColorStop(0.45,idn.fill[1]);
 fg.addColorStop(1,idn.fill[2]);
 ctx.fillStyle=fg;ctx.fillRect(x0+2,by+2,frac*(bw-4),7);
 ctx.fillStyle='rgba(255,255,255,.5)';
 ctx.fillRect(x0+2,by+2,frac*(bw-4),1.6);
 ctx.fillStyle='rgba(6,3,10,.55)';
 for(let i=1;i<20;i++)ctx.fillRect(x0+2+i*(bw-4)/20,by+2,1,7);
 diamond(cx,by+5.5,5.5,GOLD_HI);diamond(cx,by+5.5,2.6,idn.deep);
 // phase pips under the bar
 for(let i=0;i<3;i++){const px0=cx+(i-1)*22;
  diamond(px0,by+21,5,i<e.phase?accent:'rgba(140,130,110,.4)');
  if(i<e.phase)diamond(px0,by+21,2.2,GOLD_HI)}
 // identity meter: frost armor / ashen heat / bishop halo / sovereign arena
 let meter=null;
 if(e.id==='frost-guardian'&&e.maxArmor>0)
  meter={frac:clamp(e.armor/e.maxArmor,0,1),
    label:isFa()?'زره':'ARMOR',col:'#bfe0ff'};
 else if(e.id==='ashen-warden')
  meter={frac:clamp((e.heat||0)/100,0,1),
    label:isFa()?'گرما':'HEAT',col:'#ffb066'};
 else if(e.id==='pale-bishop'&&e.gravityT>0)
  meter={frac:clamp(e.gravityT/1.6,0,1),
    label:isFa()?'چاه گرانش':'GRAVITY',col:'#f0d48a'};
 if(meter){const mw=150,mx=cx-mw/2,my=by+28;
  ctx.strokeStyle='rgba(232,200,119,.5)';ctx.lineWidth=0.8;
  ctx.strokeRect(mx,my,mw,4);
  ctx.fillStyle=meter.col;ctx.fillRect(mx+1,my+1,meter.frac*(mw-2),2);
  setText(9,600,2);ctx.fillStyle=meter.col;
  ctx.textAlign=isFa()?'left':'right';
  ctx.fillText(meter.label,isFa()?mx+mw+8:mx-8,my+2);ctx.textAlign='center'}
 // challenge pills + timer above the name
 const ch=e.challenge;
 if(ch&&(ch.mods.noHeal||ch.mods.noHit||ch.mods.weaponLock||ch.mods.timer>0)){
  const labels=challengeModLabels(ch.mods);
  if(ch.mods.timer>0&&!ch.failed)
   labels[labels.length-1]+=' · '+Math.ceil(ch.timeLeft)+'s';
  setText(10.5,700,1);
  const widths=labels.map(t=>ctx.measureText(t).width+22);
  let px0=cx-widths.reduce((s2,w)=>s2+w+8,-8)/2;
  const py=by-52;
  labels.forEach((t,i)=>{const w=widths[i];
   ctx.fillStyle=ch.failed?'rgba(70,20,24,.88)':'rgba(24,18,36,.88)';
   ctx.fillRect(px0,py-9,w,18);
   ctx.strokeStyle=ch.failed?'#c96a6a':accent;ctx.lineWidth=1;
   ctx.strokeRect(px0,py-9,w,18);
   diamond(px0+9,py,3.4,ch.failed?'#c96a6a':GOLD_HI);
   ctx.fillStyle=ch.failed?'#e8a8a8':INK;ctx.textAlign='left';
   ctx.direction='ltr';ctx.fillText(t,px0+17,py+0.5);
   ctx.textAlign='center';ctx.direction=isFa()?'rtl':'ltr';
   px0+=w+8})}
 if(e.replay){setText(10,700,3);ctx.globalAlpha=a*0.8;
  ctx.fillStyle=accent;
  ctx.fillText(isFa()?'بازپیکار':'REMATCH',x0+bw-34,by-52);ctx.globalAlpha=a}
 ctx.restore()}

function drawOverlays(){
 if(G.state==='menu')return;
 ctx.save();ctx.setTransform(1,0,0,1,0,0);
 ctx.imageSmoothingEnabled=false;
 drawWorldPrompt();
 if(G.zoneCard&&!G.cinematic)drawZoneCard(G.zoneCard);
 if(G.notice&&!G.cinematic)drawNotice(G.notice);
 drawBossBar();
 if(G.cinematic)drawCinematic(G.cinematic);
 try{ctx.letterSpacing='0px'}catch(e){}
 ctx.direction='ltr';ctx.globalAlpha=1;
 ctx.restore()}

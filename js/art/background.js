import { PAL,makeRnd,hashN,px,dither,poly,linePx,cluster,glowDither,mkCanvas } from './pixel.js';
// Baked parallax background, ground, shrine, dead trees.
const BG_W=1280,BG_H=360;

function cloudBank(g,x,y,w,rnd){ // clustered puffs, lit tops, grey bellies
  const puffs=4+(rnd()*4|0);
  for(let i=0;i<puffs;i++){const pw=w*(0.2+rnd()*0.26),ph=10+rnd()*13;
    const px0=x+rnd()*(w-pw),py0=y+(rnd()-.5)*10;
    for(let yy=0;yy<ph;yy+=2){const t=yy/ph;
      const wid=pw*Math.sin(Math.PI*(0.12+0.76*t));
      px(g,px0+(pw-wid)/2,py0+yy,wid,2,t<.3?PAL.cloudLit:t<.72?PAL.cloudMid:PAL.cloudSh)}}
  dither(g,x+8,y+12,w-16,4,PAL.cloudSh,5)}

function mountainRange(g,baseY,peaks,ramp,snow,snowSh,seed){
  const rnd=makeRnd(seed);
  const topAt=x=>{let top=baseY;for(const p of peaks)for(const o of[-BG_W,0,BG_W]){
    const dd=x-(p[0]+o),hw=dd<0?p[2]:(p[3]||p[2]);if(Math.abs(dd)<hw)top=Math.min(top,p[1]+(baseY-p[1])*Math.abs(dd)/hw)}return top};
  px(g,0,baseY,BG_W,BG_H-baseY,ramp[2]);
  const sorted=[...peaks].sort((a,b)=>a[1]-b[1]); // tallest (behind) first
  for(const p of sorted)for(const o of[-BG_W,0,BG_W]){
    const px0=p[0]+o,py=p[1],hwL=p[2],hwR=p[3]||p[2],hw=(hwL+hwR)/2,rays=11,rayPts=[];
    for(let i=0;i<rays;i++){const t=i/(rays-1),ex=px0-hwL+(hwL+hwR)*t,ey=baseY+6,pts=[[px0,py]];
      for(const ft of[0.28,0.58]){ // kinked rays: silhouette + facets break up
        pts.push([px0+(ex-px0)*ft+(hashN(seed+px0*3+i*17+ft*10)-.5)*hw*.15,
                  py+(ey-py)*ft+(hashN(seed+i*29+ft*7)-.5)*13])}
      pts.push([ex,ey]);rayPts.push(pts)}
    const lerpPt=(pts,t)=>{const a=pts[0],b=pts[1];
      return[a[0]+(b[0]-a[0])*t/0.28,a[1]+(b[1]-a[1])*t/0.28]};
    for(let i=0;i<rays-1;i++){
      const side=(i+0.5)/(rays-1),hv=hashN(seed*3+px0+i*7);
      let tone=side<.3?ramp[0]:side<.52?ramp[1]:ramp[2];
      if(side>=.52&&hv>.78)tone=ramp[3]; // mauve/warm accent facet, not a plain
      if(hv>.82)tone=side<.5?ramp[1]:ramp[2];       // facet tone breaks
      if(hv<.14)tone=side<.5?ramp[0]:ramp[3];
      poly(g,[...rayPts[i],...[...rayPts[i+1]].reverse()],tone);
      // snow cap: top 14-26% only, broken lower edge
      const s0=.09+hashN(seed+i*3+px0)*.10,s1=.09+hashN(seed+(i+1)*3+px0)*.10;
      poly(g,[[px0,py],lerpPt(rayPts[i],s0),lerpPt(rayPts[i+1],s1)],side<.5?snow:snowSh);
      if(hashN(seed+i*11+px0)>.55){ // snow streak down a gully
        const a=lerpPt(rayPts[i],s0+.02),b=lerpPt(rayPts[i],s0+.10+rnd()*.08);
        linePx(g,a[0],a[1],b[0],b[1],2,snowSh)}
      if(hashN(seed+i*5+px0)>.6){ // dark gully crease
        const a=lerpPt(rayPts[i],.3),b=rayPts[i][2];
        linePx(g,a[0],a[1],b[0],b[1],2,ramp[2])}}
    linePx(g,px0,py,rayPts[2][1][0],rayPts[2][1][1],2,snowSh); // lit ridge
  }
  for(let i=0;i<1050;i++){const x=rnd()*BG_W,t=topAt(x);if(t>=baseY-8)continue;
    const y=t+10+rnd()*(baseY-t-12),r=rnd();
    cluster(g,x,y,7+rnd()*17,3,r<.28?snowSh:r<.58?ramp[0]:ramp[2],rnd)}
  for(let i=0;i<230;i++){const x=rnd()*BG_W,t=topAt(x);if(t>=baseY-20)continue;
    const y=t+16+rnd()*(baseY-t-24),len=14+rnd()*30; // contour strata on slope
    linePx(g,x,y,x+len,y+len*.32,2,rnd()<.5?ramp[2]:ramp[0])}
}

function pine(g,x,y,h,lit,sh,snow,rnd){ // y = base; tiered, snow on tier tops
  const w=h*.46;px(g,x-1,y-h*.16,3,h*.16,PAL.trunk);
  const tiers=6;
  for(let i=0;i<tiers;i++){const t=i/(tiers-1),ty=y-h*.14-t*h*.78,
        tw=w*(1-t*.78)*(0.92+rnd()*.16),th=h*.20;
    for(let yy=0;yy<th;yy+=2){const k=yy/th,rw=tw*(0.25+0.75*k);
      const jag=(hashN(x*3+i*17+yy)-.5)*3;
      px(g,x-rw/2+jag,ty-th+yy,rw/2,2,lit);px(g,x+jag,ty-th+yy,rw/2,2,sh)}
    px(g,x-tw*.34,ty-th,tw*.56,2,snow);            // snow shelf, lit side
    if(rnd()<.7)px(g,x+tw*.05,ty-th+2,tw*.3,2,snow)}
  px(g,x-1,y-h-3,3,5,snow)}

function cathedral(g,bx,by,s,ruined){ // by = base; s = scale
  const u=v=>Math.round(v*s),stone=PAL.ruin,sh=PAL.ruinSh,lit=PAL.ruinLit;
  px(g,bx,by-u(96),u(150),u(96),stone);
  dither(g,bx,by-u(96),u(150),u(96),sh,7);
  for(let i=0;i<10;i++)px(g,bx+u(i*6),by-u(96)-u(i*4),u(150-i*12),u(5),sh); // roof
  px(g,bx,by-u(96),u(150),u(3),PAL.nearSnow);                              // snow eave
  const tower=(x,w,h,broken)=>{px(g,x,by-u(h),u(w),u(h),stone);
    dither(g,x+u(w*.55),by-u(h),u(w*.45),u(h),sh,6);
    if(broken){for(let i=0;i<5;i++)px(g,x+u(i*w/5),by-u(h)-u(hashN(x+i)*14),u(w/5),u(16),stone);
      px(g,x,by-u(h)-u(12),u(w*.6),u(3),PAL.nearSnow)}
    else{for(let i=0;i<8;i++)px(g,x-u(3)+u(i*2),by-u(h)-u(i*5),u(w+6-i*4),u(5),sh);
      px(g,x+u(w/2)-1,by-u(h)-u(52),3,u(14),sh);
      px(g,x+u(w/2)-u(6),by-u(h)-u(46),u(12),3,sh)}                      // cross
    // lancet window, warm
    px(g,x+u(w/2)-u(4),by-u(h*.62),u(8),u(24),PAL.windowLit);
    px(g,x+u(w/2)-u(2),by-u(h*.62)-u(6),u(4),u(7),PAL.windowLit);
    px(g,x+u(w/2)-1,by-u(h*.62),2,u(24),sh)};
  tower(bx-u(6),34,150,false);tower(bx+u(122),34,138,ruined);tower(bx+u(58),30,168,false);
  // rose window: ring of lit pixels with stone spokes
  const rx=bx+u(75),ry=by-u(74),rr=u(15);
  for(let y=-rr;y<=rr;y+=3)for(let x=-rr;x<=rr;x+=3){const d=x*x+y*y;
    if(d<rr*rr&&d>rr*rr*.34)px(g,rx+x,ry+y,3,3,PAL.windowLit)}
  px(g,rx-1,ry-rr,3,rr*2,sh);px(g,rx-rr,ry-1,rr*2,3,sh);px(g,rx-2,ry-2,5,5,"#ffe2a0");
  for(let i=0;i<5;i++){const x=bx+u(14+i*28);                              // arched windows
    px(g,x,by-u(46),u(11),u(34),PAL.windowLit);
    px(g,x+u(2),by-u(52),u(7),u(7),PAL.windowLit);
    px(g,x+u(4),by-u(46),u(3),u(34),sh)}
  for(let i=0;i<6;i++)px(g,bx+u(8+i*25),by-u(60),u(6),u(60),sh);          // buttresses
}

// v7.2 perf: the recursive fractal tree was redrawn every frame (thousands
// of fillRects). Bake each (h,seed) once to an offscreen sprite; per frame
// it is one drawImage plus a barely-there sway (period ~14s, top moves
// under a pixel) so trees feel alive without visibly moving.
const treeCache=new Map();
export function deadTree(g,x,y,h,seed,t){
  const key=h+'|'+seed; let spr=treeCache.get(key);
  if(!spr){ const W=Math.ceil(h*2.6),H=Math.ceil(h+28);
    const [c,cg]=mkCanvas(W,H); deadTreeRaw(cg,W/2,H-10,h,seed);
    spr={c,ax:W/2,ay:H-10};
    if(treeCache.size>28)treeCache.delete(treeCache.keys().next().value);
    treeCache.set(key,spr); }
  if(t===undefined){ g.drawImage(spr.c,Math.round(x-spr.ax),Math.round(y-spr.ay)); return; }
  const ang=Math.sin(t*0.45+(seed%17)*0.37)*0.0032;
  g.save(); g.translate(x,y); g.rotate(ang);
  g.drawImage(spr.c,-spr.ax,-spr.ay); g.restore();
}
function deadTreeRaw(g,x,y,h,seed){ // gnarled: tapered forked limbs, snow on top faces
  const rnd=makeRnd(seed);
  function branch(bx,by,ang,len,w,depth){
    const mx=bx+Math.sin(ang)*len*.52,my=by-Math.cos(ang)*len*.52;
    const ang2=ang+(rnd()-.5)*.34;                                        // gnarl joint
    const ex=mx+Math.sin(ang2)*len*.48,ey=my-Math.cos(ang2)*len*.48;
    const seg=(x0,y0,x1,y1,w0,w1)=>{const n=Math.max(2,Math.ceil(Math.hypot(x1-x0,y1-y0)/2));
      for(let i=0;i<=n;i++){const t=i/n,ww=Math.max(1,w0+(w1-w0)*t);
        const cx=x0+(x1-x0)*t,cy=y0+(y1-y0)*t;
        px(g,cx-ww/2,cy-ww/2,ww,ww,PAL.bark);
        if(ww>=3)px(g,cx-ww/2,cy-ww/2,2,ww,PAL.barkLit);                  // lit left edge
        if(ww>=3.5&&Math.abs(Math.sin(ang))>.5&&hashN(cx*3+cy)>.55)               // snow on
          px(g,cx-ww/2,cy-ww/2-1,ww,2,PAL.snow)}};                        // near-flat limbs
    seg(bx,by,mx,my,w,Math.max(1,w*.78));seg(mx,my,ex,ey,Math.max(1,w*.78),Math.max(1,w*.55));
    if(depth<=0||len<7)return
    const kids=depth>=5?3:2;
    for(let i=0;i<kids;i++){
      const spread=(i/(kids-1)-.5)*(1.05+rnd()*.55)+(rnd()-.5)*.3;
      branch(ex,ey,ang2+spread,len*(.62+rnd()*.2),Math.max(1,w*.62),depth-1)}
  }
  for(let i=-2;i<=2;i++) // roots gripping the cliff
    linePx(g,x,y-4,x+i*h*.13,y+3,Math.max(2,5-Math.abs(i)),PAL.barkSh);
  branch(x,y,(rnd()-.5)*.16,h*.44,Math.max(7,h*.085),5);
  px(g,x-3,y-h*.3,4,5,PAL.barkSh);px(g,x+2,y-h*.18,3,4,PAL.barkSh);       // knots
}

function fogBand(g,y,h,a,seed){const rnd=makeRnd(seed);
  for(let x=-40;x<BG_W+40;x+=26){const w=40+rnd()*90,yy=y+(rnd()-.5)*6;
    for(let r=0;r<h;r+=3){const inset=Math.abs(r-h/2)/(h/2)*w*.3;
      dither(g,x+inset,yy+r,w-inset*2,3,PAL.fog+(a*(1-Math.abs(r-h/2)/(h/2)))+")",3)}}}

export function bakeBackground(){
  /* sky: dithered dawn bands + clouds (640 wide, no parallax) */
  const[sky,sg]=mkCanvas(640,BG_H),rnd=makeRnd(1234);
  const bands=["#aebfbc","#b9c6c0","#c3cec4","#ccd5c6","#d5dcc9","#dee2cd",
               "#e6e4d0","#ece7d4","#f0ecd8"];
  bands.forEach((c,i)=>{px(sg,0,i*34,640,34,c);
    if(i<8)dither(sg,0,(i+1)*34-4,640,8,bands[i+1],3)});
  px(sg,0,306,640,54,PAL.horizon);
  for(let i=0;i<10;i++)cloudBank(sg,rnd()*560-30,6+rnd()*110,110+rnd()*170,rnd);
  glowDither(sg,505,86,120,"255,240,200",.16);                            // low sun wash
  /* far range: palest, tallest */
  const[far,fg]=mkCanvas(BG_W,BG_H);
  mountainRange(fg,318,[[60,120,200,300],[300,64,380,240],[520,132,180,280],[760,84,260,380],[1010,140,300,200],[1230,96,220,320]],
    [PAL.farLit,PAL.farMid,PAL.farSh,PAL.farMid],PAL.farSnow,PAL.farSnowSh,41);
  fogBand(fg,252,30,.34,7);
  /* mid range: mauve shadow facets, cathedral + ruin, small pines */
  const[mid,mg]=mkCanvas(BG_W,BG_H);
  mountainRange(mg,336,[[120,168,240,360],[430,124,440,300],[700,182,220,320],[980,140,300,420],[1240,176,340,240]],
    [PAL.midLit,PAL.midMid,PAL.midSh,PAL.midMauve],PAL.midSnow,PAL.midSnowSh,97);
  cathedral(mg,872,346,1.12,true);
  cathedral(mg,238,348,.68,true);
  const mr=makeRnd(555);
  for(let x=-10;x<BG_W+10;x+=15+mr()*16)
    pine(mg,x,352,44+mr()*38,PAL.pineFar,PAL.pineFarSh,PAL.pineSnow,mr);
  fogBand(mg,300,26,.30,13);
  /* near range: darkest blue-grey, big snow pines, dead trees */
  const[near,ng]=mkCanvas(BG_W,BG_H);
  mountainRange(ng,360,[[180,214,300,460],[620,182,520,360],[1040,226,300,440],[1320,196,400,280]],
    [PAL.nearLit,PAL.nearMid,PAL.nearSh,PAL.nearWarm],PAL.nearSnow,PAL.nearSnowSh,211);
  deadTree(ng,468,344,190,31);deadTree(ng,1086,348,150,77);
  const nr=makeRnd(888);
  for(let x=-16;x<BG_W+16;x+=24+nr()*26)
    pine(ng,x,362,74+nr()*62,PAL.pineNear,PAL.pineNearSh,PAL.pineSnow,nr);
  fogBand(ng,326,22,.22,29);
  return{sky,far,mid,near,W:BG_W,H:BG_H};
}
const fogStrips=new Map();
export function fogStrip(alpha){ let c=fogStrips.get(alpha);
  if(!c){ const [cv,cg]=mkCanvas(170,7);
    dither(cg,0,0,128,7,PAL.fog+alpha+")",4); c=cv; fogStrips.set(alpha,c); }
  return c; }
export function drawBackground(g,bg,camX,t){
  g.drawImage(bg.sky,0,0);
  const layer=(c,f)=>{const o=-(((camX*f)%BG_W)+BG_W)%BG_W;
    g.drawImage(c,o,0);g.drawImage(c,o+BG_W,0)};
  layer(bg.far,.10);layer(bg.mid,.26);layer(bg.near,.48);
  // live fog drift in front of near plane, behind gameplay (baked strip,
  // two drawImages per band instead of ~1500 dither fillRects)
  for(let i=0;i<4;i++){const y=292+i*17,strip=fogStrip(0.10+i*0.035);
    const o=-(((t*(6+i*3))+i*83)%170);
    for(let x=o-170;x<700;x+=170)g.drawImage(strip,Math.round(x),y)}
}

/* ============================================================
   GROUND — drawGroundSegment(g,x,y,w,opts)
   x,y = top-left of cliff lip (screen px); opts:{worldX,depth,
   supports:true}. Detail is hashed from worldX so it is stable
   while scrolling. Call per platform; depth defaults to 150.
   ============================================================ */
// v7.2 perf: ground detail (strata/stones/snowcap/supports) is a pure
// function of (worldX,w,depth,supports) — bake per segment, drawImage per
// frame. Callers pass a fixed depth so the key is stable while camY lerps.
const groundCache=new Map();
export function drawGroundSegment(g,x,y,w,opts){
  opts=opts||{}; const depth=opts.depth||150;
  const key=(opts.worldX||0)+'|'+w+'|'+depth+'|'+(opts.supports===false?0:1)
    +'|'+(opts.ledge?1:0)+(opts.slab?2:0)+(opts.edgeL?4:0)+(opts.edgeR?8:0);
  let spr=groundCache.get(key);
  if(!spr){ const [c,cg]=mkCanvas(Math.max(1,Math.ceil(w)),depth+52);
    drawGroundRaw(cg,0,24,w,opts); spr=c;
    if(groundCache.size>72)groundCache.delete(groundCache.keys().next().value);
    groundCache.set(key,spr); }
  g.drawImage(spr,Math.round(x),Math.round(y)-24);
}
function drawGroundRaw(g,x,y,w,opts){
  opts=opts||{};const wx0=opts.worldX||0,depth=opts.depth||150;
  const H1=n=>hashN(wx0*.37+n);
  px(g,x,y+4,w,depth,PAL.rockSh);
  // strata: wavy sediment bands, jagged boundaries
  const strataTones=[PAL.rockMid,PAL.rockSh,PAL.strata,PAL.rockMid,PAL.rockDeep];
  for(let band=0,by=y+8;by<y+depth;band++,by+=13+H1(band*3)*9){
    const bh=11+H1(band*7)*8;
    for(let cx=0;cx<w;cx+=8){const jag=Math.round((H1(band*31+cx)-.5)*5);
      px(g,x+cx,by+jag,8,bh,strataTones[band%strataTones.length]);
      if(H1(band+cx*2)>.72)px(g,x+cx,by+jag,8,2,PAL.rockLit)}}             // lit seam
  // stones: inset facet blocks in offset courses
  for(let row=0,ry=y+13;ry<y+depth-8;row++,ry+=21){
    for(let cx=(row%2)*-20-H1(row*7)*14;cx<w;cx+=44){
      const sw=34+H1(row*91+cx)*20,sh=16+H1(row*57+cx)*6;
      if(cx+sw<0||cx>w)continue;
      const tone=H1(row*13+cx)>.55?PAL.rockMid:PAL.rockSh;
      poly(g,[[x+cx+3,ry],[x+cx+sw-4,ry+2],[x+cx+sw,ry+sh-3],[x+cx+sw-6,ry+sh],[x+cx+2,ry+sh-2]],tone);
      if(H1(row*3+cx)>.38)px(g,x+cx+4,ry+1,sw-9,2,PAL.rockLit);                               // top facet
      px(g,x+cx+4,ry+sh-2,sw-8,2,PAL.rockDeep)}}                          // contact shade
  // cracks + icicles under the lip
  for(let cx=10;cx<w-6;cx+=34){if(H1(cx*3)<.45)continue;
    let cxx=x+cx;for(let cy=0;cy<26+H1(cx)*30;cy+=4){cxx+=(H1(cx+cy)-.5)*3;
      px(g,cxx,y+10+cy,2,4,PAL.rockDeep)}
    if(H1(cx*7)>.5){const il=6+H1(cx*11)*10;                              // icicle
      for(let i=0;i<il;i+=2)px(g,x+cx+8-(il-i)*.12,y+7+i,Math.max(1,3-i*.22),2,PAL.ice)}}
  // wooden supports: posts, crossbeam, diagonal brace, plank seams
  if(opts.supports!==false){
    const first=Math.ceil((wx0-110)/300)*300+70;
    for(let sx=first;sx<wx0+w;sx+=300){const lx=x+(sx-wx0);
      if(lx<x-30||lx>x+w)continue;
      const post=(pxx)=>{px(g,pxx,y+10,9,depth-8,PAL.wood);
        px(g,pxx,y+10,3,depth-8,PAL.woodLit);px(g,pxx+7,y+10,2,depth-8,PAL.woodSh);
        for(let ny=y+22;ny<y+depth-6;ny+=26)px(g,pxx+3,ny,3,3,PAL.ink)}; // nails
      post(lx);post(lx+44);
      px(g,lx-5,y+9,64,7,PAL.woodSh);px(g,lx-5,y+9,64,2,PAL.wood);
      px(g,lx-5,y+6,64,3,PAL.snow);                                       // snow on beam
      linePx(g,lx+6,y+52,lx+46,y+18,6,PAL.woodSh);                        // brace
      linePx(g,lx+6,y+50,lx+46,y+16,2,PAL.woodLit)}}
  // snow cap: uneven lip, blue shadow underside, drifts
  for(let cx=0;cx<w;cx+=4){const th=7+Math.round(H1(cx*1.7)*5+Math.sin((wx0+cx)*.05)*2);
    px(g,x+cx,y-th+3,4,th,PAL.snowSh);px(g,x+cx,y-th+3,4,3,PAL.snow);
    if(H1(cx*5)>.86)px(g,x+cx,y+5,4,3,PAL.ice)}                           // melt drip
  px(g,x,y+6,w,3,PAL.ice);
  for(let cx=6;cx<w-10;cx+=22){const r=H1(cx*9);                           // surface detail
    if(r>.62){const rnd=makeRnd((wx0+cx)|0);cluster(g,x+cx,y-3,10+r*8,5,PAL.snow,rnd)}
    else if(r>.34){for(let b=0;b<5;b++){const bx=x+cx+b*2-4,bh=5+H1(cx+b)*6;
      linePx(g,bx,y+2,bx+(H1(cx*b+2)-.5)*5,y+2-bh,2,b%2?PAL.grass:PAL.grassLit)} // tuft
      px(g,x+cx-3,y-2,7,2,PAL.snow)}
    else if(r>.2){px(g,x+cx,y-3,8,4,PAL.rockMid);px(g,x+cx+1,y-4,6,2,PAL.snow)}} // stone
  // connected floors: corner stones only at exposed ends; slab =
  // timber floor/roof thickness (fascia + joists); ledge = brackets
  if(opts.edgeL!==false){px(g,x,y+4,8,Math.min(depth,48),PAL.rockLit);
    px(g,x,y-4,8,6,PAL.snow);px(g,x+8,y+8,3,Math.min(depth-8,32),PAL.rockDeep)}
  if(opts.edgeR!==false){px(g,x+w-8,y+4,8,Math.min(depth,48),PAL.rockDeep);
    px(g,x+w-8,y-4,8,6,PAL.snow)}
  if(opts.slab){px(g,x-4,y+depth-8,w+8,6,PAL.woodSh);
    px(g,x-4,y+depth-8,w+8,2,PAL.woodLit);px(g,x-4,y+depth-10,w+8,2,PAL.snow);
    for(let cx=14;cx<w-8;cx+=46)px(g,x+cx,y+depth-2,10,6,PAL.wood)}
  if(opts.ledge)for(let cx=18;cx<w-14;cx+=92){
    linePx(g,x+cx,y+depth+22,x+cx+28,y+depth,6,PAL.woodSh);
    px(g,x+cx+24,y+depth,6,22,PAL.wood)}
  // depth falloff: dark bands toward the abyss
  for(let i=0;i<4;i++)dither(g,x,y+depth-34+i*9,w,9,"rgba(10,8,14,"+(0.22+i*0.2)+")",4);
  px(g,x,y+depth-3,w,3,"#0d0a12");
}

/* ============================================================
   SHRINE — drawShrine(g,x,y,t,lit)  x=center, y=ground line.
   Ornate golden reliquary ~56 wide, 118 tall. t = seconds.
   ============================================================ */
// v7.2 perf: shrine body is static per lit state — bake it; only the
// candle flames, one soft glow and the ember stay dynamic.
const shrineCache=new Map();
export function drawShrine(g,x,y,t,lit){
  let spr=shrineCache.get(lit?1:0);
  if(!spr){ const [c,cg]=mkCanvas(168,176); // glows baked in (alpha sprite)
    drawShrineBody(cg,84,164,0,lit,true); spr=c; shrineCache.set(lit?1:0,spr); }
  g.drawImage(spr,Math.round(x-84),Math.round(y-164));
  if(lit){ const fl=Math.round(Math.sin(t*11+x)*1.6+Math.sin(t*23)*.8);
    for(let i=-1;i<=1;i++){const cx=x+i*8,fh=11+fl*(i===0?1:.5);
      px(g,cx-2,y-32-fh,5,fh,PAL.flame);px(g,cx-1,y-30-fh,3,fh-3,PAL.candle)}
    if(hashN((t*2)|0)>.4)px(g,x+Math.sin(t*3)*14,y-70-((t*14)%26),2,2,PAL.goldHi); }
}
function drawShrineBody(g,x,y,t,lit,bake=false){ // bake: glows in, flames/ember out
  const G=lit?PAL:{...PAL,goldHi:"#cfc4a4",goldLit:"#b3a37e",goldMid:"#8a7a54",
                   goldSh:"#5f5138",flame:"#7a6a4a",candle:"#a89a7c"};
  if(lit)glowDither(g,x,y-52,74,"255,196,96",.30);
  // stepped base with relief figures (arched niches + heads)
  px(g,x-28,y-10,56,10,G.goldSh);px(g,x-28,y-10,56,3,G.goldLit);
  px(g,x-24,y-26,48,16,G.goldMid);px(g,x-24,y-26,48,3,G.goldHi);
  for(let i=0;i<5;i++){const nx=x-20+i*10;
    px(g,nx,y-22,7,12,G.goldDeep);px(g,nx+1,y-21,5,4,G.goldLit);
    px(g,nx+2,y-16,3,6,G.goldLit);px(g,nx+2,y-20,3,3,G.candle)}          // statue
  px(g,x-28,y-3,56,3,PAL.snow);
  // lattice chamber: diamond grille over candle glow
  px(g,x-20,y-58,40,32,G.goldDeep);
  const fl=lit?Math.round(Math.sin(t*11+x)*1.6+Math.sin(t*23)*.8):0;
  if(lit){glowDither(g,x,y-42,30,"255,180,80",.5);
    for(let i=-1;i<=1;i++){const cx=x+i*8,fh=11+fl*(i===0?1:.5);
      px(g,cx-2,y-32,5,7,"#e8dcc0");
      if(!bake){px(g,cx-2,y-32-fh,5,fh,G.flame);
      px(g,cx-1,y-30-fh,3,fh-3,G.candle)}}}
  else px(g,x-3,y-44,7,12,G.goldSh);
  for(let d=-3;d<=3;d++){linePx(g,x-20,y-58+Math.abs(d)*0+d*8,x+20,y-58+32+d*8-8,2,G.goldMid);
    linePx(g,x+20,y-58+d*8,x-20,y-58+32+d*8-8,2,G.goldSh)}
  px(g,x-20,y-58,40,3,G.goldHi);px(g,x-20,y-29,40,3,G.goldLit);
  [-20,17].forEach(dx=>{px(g,x+dx,y-58,4,32,G.goldMid);                  // corner columns
    px(g,x+dx,y-58,2,32,G.goldHi);px(g,x+dx-1,y-61,6,4,G.goldLit)});
  // entablature + second tier with arched window
  px(g,x-24,y-66,48,7,G.goldMid);px(g,x-24,y-66,48,2,G.goldHi);
  px(g,x-24,y-69,48,3,PAL.snow);
  px(g,x-13,y-88,26,22,G.goldMid);dither(g,x+2,y-88,11,22,G.goldSh,4);
  px(g,x-6,y-84,12,15,G.goldDeep);px(g,x-4,y-88,8,5,G.goldDeep);
  px(g,x-3,y-82,6,10,lit?G.candle:G.goldSh);px(g,x-1,y-84,2,15,G.goldMid);
  [-13,10].forEach(dx=>{px(g,x+dx,y-88,3,22,G.goldLit)});
  // domed spire, finial cross, hanging bells
  for(let i=0;i<6;i++){const w=32-i*4.4;
    px(g,x-w/2,y-92-i*4,w,4,i%2?G.goldMid:G.goldLit);
    if(i===2)px(g,x-w/2,y-92-i*4,w,2,PAL.snow)}
  px(g,x-4,y-104,8,7,G.goldDeep);px(g,x-2,y-102,4,4,lit?G.candle:G.goldSh);
  px(g,x-1,y-122,3,14,G.goldLit);px(g,x-6,y-117,13,3,G.goldLit);
  px(g,x-1,y-122,3,3,G.goldHi);
  [-26,23].forEach(dx=>{linePx(g,x+dx+2,y-66,x+dx+2,y-56,2,G.goldSh);    // bells
    px(g,x+dx,y-56,6,6,G.goldLit);px(g,x+dx-1,y-51,8,2,G.goldMid)});
  if(!bake&&lit&&hashN((t*2)|0)>.4)px(g,x+Math.sin(t*3)*14,y-70-((t*14)%26),2,2,G.goldHi); // ember
}

/* ============================================================
   SPRITES — string maps + palettes.
   drawSprite(g,map,pal,x,y,dir): x=center, y=feet (bottom).
   '.' = transparent. Rows may be ragged.
   ============================================================ */

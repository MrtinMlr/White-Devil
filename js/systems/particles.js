import { G, reducedMotion } from '../core/state.js';
import { rnd, clamp } from '../core/utils.js';
// Pooled particles + trauma screen shake (game-feel) + ground decals.
// Decals (v7.1): blood / scorch / rubble marks left where violence happened.
// Capped ring (oldest evicted), each fades out over its life; render.js
// draws them under the actors, level.js ticks them via updateDecals(dt).
export const POOL=[];for(let i=0;i<420;i++)POOL.push({on:false,x:0,y:0,vx:0,vy:0,life:0,max:1,col:'#fff',g:0,sz:2});
let _cur=0;
// opts (audit9 #31): {dir,spread} directional cone in radians,
// {home:true} soul motes that steer to the hero (loop.js), {streak:true}
// render as velocity streaks instead of squares.
export function burst(x,y,n,col,spd,life,grav,sz,opts={}){
 if(reducedMotion())n=Math.max(1,Math.ceil(n/4)); // audit9 #90 density gate
 if(G.S.parts===0)n=Math.ceil(n/3);
 if(G.S.parts===1)n=Math.ceil(n/1.6);
 for(let i=0;i<n;i++){let p=null;for(let k=0;k<POOL.length;k++){const q=POOL[(_cur+k)%POOL.length];if(!q.on){p=q;_cur=(_cur+k+1)%POOL.length;break}}if(!p)return;
  const a=opts.dir!==undefined?opts.dir+(rnd()-.5)*(opts.spread??1.1):rnd()*6.28;
  const v=(.3+rnd())*(spd||120);
  Object.assign(p,{on:true,x,y,vx:Math.cos(a)*v,
   vy:Math.sin(a)*v-(opts.dir!==undefined?0:55),
   life:(life||0.7)*(.5+rnd()),max:life||0.7,col,g:grav??320,
   sz:sz||(rnd()<.3?3:2),home:!!opts.home,streak:!!opts.streak})}}
export function addShake(a){if(G.S.shake&&!reducedMotion())
 G.trauma=Math.min(1,G.trauma+a)}
// Haptics (audit9 #104): parry/hurt/death patterns, own setting toggle,
// reduced-motion wins. No-op where navigator.vibrate is absent (iOS).
export function haptic(pattern){try{
 if(G.S.haptics===false||G.S.reduced)return;
 if(typeof navigator!=='undefined'&&navigator.vibrate)navigator.vibrate(pattern);
}catch(e){}}

/* ---------------- damage decals ----------------
   kind: 'blood' (dark red splat) | 'scorch' (blackened burn) |
         'rubble' (broken stone/wood) | 'holy' (pale gold ash)
   x = centre, y = ground line the mark sits on, scale ~ radius px. */
export const DECALS=[];
export const DECAL_CAP=90;
const DECAL_LIFE={blood:16,scorch:22,rubble:26,holy:14};
export function addDecal(x,y,kind='blood',scale=16){
 if(!Number.isFinite(x)||!Number.isFinite(y))return null;
 // Merge into a very recent nearby mark instead of stacking identical
 // splats every hit: the stain grows, the cap lasts longer.
 const near=DECALS.find(d=>d.kind===kind&&Math.abs(d.x-x)<14&&Math.abs(d.y-y)<8);
 if(near){near.scale=Math.min(46,near.scale+scale*0.35);
  near.life=Math.max(near.life,DECAL_LIFE[kind]*0.7);return near}
 const d={x,y,kind,scale:clamp(scale,6,46),seed:rnd()*1000,
  life:DECAL_LIFE[kind]||16,max:DECAL_LIFE[kind]||16};
 DECALS.push(d);
 if(DECALS.length>DECAL_CAP)DECALS.splice(0,DECALS.length-DECAL_CAP);
 return d}
export function updateDecals(dt){
 for(let i=DECALS.length-1;i>=0;i--){DECALS[i].life-=dt;
  if(DECALS[i].life<=0)DECALS.splice(i,1)}}
export function clearDecals(){DECALS.length=0}
// Alpha envelope: quick settle-in, long hold, slow fade at the end.
export const decalAlpha=d=>clamp(Math.min(1,(d.max-d.life)*3,d.life/4),0,1);

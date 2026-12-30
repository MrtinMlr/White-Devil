import { G } from '../core/state.js';
import { rnd } from '../core/utils.js';
// Pooled particles + trauma screen shake (game-feel).
export const POOL=[];for(let i=0;i<420;i++)POOL.push({on:false,x:0,y:0,vx:0,vy:0,life:0,max:1,col:'#fff',g:0,sz:2});
export function burst(x,y,n,col,spd,life,grav,sz){if(G.S.parts===0)n=Math.ceil(n/3);
 if(G.S.parts===1)n=Math.ceil(n/1.6);
 for(let i=0;i<n;i++){const p=POOL.find(q=>!q.on);if(!p)return;
  const a=rnd()*6.28,v=(.3+rnd())*(spd||120);
  Object.assign(p,{on:true,x,y,vx:Math.cos(a)*v,vy:Math.sin(a)*v-55,
   life:(life||0.7)*(.5+rnd()),max:life||0.7,col,g:grav??320,sz:sz||(rnd()<.3?3:2)})}}
export function addShake(a){if(G.S.shake&&!matchMedia('(prefers-reduced-motion: reduce)').matches)
 G.trauma=Math.min(1,G.trauma+a)}

/* physics: fixed-step, asymmetric gravity, apex hang */

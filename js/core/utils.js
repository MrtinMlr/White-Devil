// Shared constants, math helpers, seeded rng, tiny event bus.
export const W=640,H=360;
export const $=id=>document.getElementById(id);
export const clamp=(v,a,b)=>v<a?a:v>b?b:v;
export const lerp=(a,b,t)=>a+(b-a)*t;
export const approach=(v,t,s)=>v<t?Math.min(v+s,t):Math.max(v-s,t);
let seed=987654321;export const rnd=()=>{seed=(seed*1103515245+12345)&0x7fffffff;return seed/0x7fffffff};
export const hash=n=>{const x=Math.sin(n*127.1+311.7)*43758.5453;return x-Math.floor(x)};
/* EventBus (godot-gameplay-scripter: signal decoupling) */
export const Bus={m:{},on(e,f){(this.m[e]=this.m[e]||[]).push(f)},
 emit(e,d){(this.m[e]||[]).forEach(f=>f(d))}};

import { G,P } from './core/state.js';
import { $,clamp } from './core/utils.js';
import { audio } from './audio.js';
import { toggleFS } from './core/viewport.js';
import { T } from './world/level.js';
// Action abstraction: keyboard + touch buttons + analog stick, press buffering.
export const ACTIONS={left:['arrowleft','a'],right:['arrowright','d'],
 jump:[' ','arrowup','w'],attack:['j','z'],roll:['k','x','shift'],
 block:['l','c'],heal:['q','f'],interact:['e']};
export function initInput(){
addEventListener('keydown',e=>{if(['ArrowLeft','ArrowRight','ArrowUp','ArrowDown',' '].includes(e.key))e.preventDefault();
 const k=e.key.toLowerCase();if(!G.keys[k])G.pressed[k]=true;G.keys[k]=true;
 if(k==='f'&&G.state!=='menu')toggleFS();
 if(k==='escape'){if(G.state==='play')G.ui.pause?.();else if(G.state==='pause')G.ui.resume?.()}});
addEventListener('keyup',e=>G.keys[e.key.toLowerCase()]=false);
document.querySelectorAll('.tbtn').forEach(b=>{const k=b.dataset.k;
 const on=e=>{e.preventDefault();audio();b.classList.add('held');
   if(!G.touchK[k])G.pressed[k]=true;G.touchK[k]=true};
 const off=e=>{e.preventDefault();b.classList.remove('held');G.touchK[k]=false};
 b.addEventListener('pointerdown',on);b.addEventListener('pointerup',off);
 b.addEventListener('pointerleave',off);b.addEventListener('pointercancel',off);
 b.addEventListener('contextmenu',e=>e.preventDefault())});
(function stick(){const el=$('stick'),knob=$('knob');let id=null;
 const set=e=>{const r=el.getBoundingClientRect(),cx=r.left+r.width/2,cy=r.top+r.height/2;
  let dx=(e.clientX-cx)/(r.width/2),dy=(e.clientY-cy)/(r.height/2);
  const m=Math.hypot(dx,dy);if(m>1){dx/=m;dy/=m}
  G.stickX=Math.abs(dx)<.16?0:dx;
  if(dy<-.62&&!G.stickJump){G.pressed.jump=true;G.stickJump=true}
  if(dy>-.3)G.stickJump=false;
  knob.style.transform=`translate(calc(-50% + ${dx*36}px),calc(-50% + ${dy*36}px))`};
 el.addEventListener('pointerdown',e=>{e.preventDefault();audio();id=e.pointerId;
   el.setPointerCapture(id);set(e)});
 el.addEventListener('pointermove',e=>{if(e.pointerId===id)set(e)});
 const end=e=>{if(e.pointerId!==id)return;id=null;G.stickX=0;G.stickJump=false;
   knob.style.transform='translate(-50%,-50%)'};
 el.addEventListener('pointerup',end);el.addEventListener('pointercancel',end)})();
}
export const actHeld=a=>ACTIONS[a].some(k=>G.keys[k])||G.touchK[a];
export const actPressed=a=>ACTIONS[a].some(k=>G.pressed[k])||G.pressed[a];
export const moveAxis=()=>clamp((actHeld('left')?-1:0)+(actHeld('right')?1:0)+G.stickX,-1,1);
export function latchInputs(){ /* buffer presses before fixed steps (develop-web-game) */
 if(actPressed('jump'))P.jbuf=T.buffer;
 if(actPressed('attack'))P.atkBuf=0.12;
 if(actPressed('roll'))P.rollBuf=0.12;
 if(actPressed('heal'))P.healBuf=0.12;
 if(actPressed('interact'))P.intBuf=0.12;
 G.pressed={}}

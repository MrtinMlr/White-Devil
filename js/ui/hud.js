import { G,P } from '../core/state.js';
import { $ } from '../core/utils.js';
// Gothic HUD: medallion bars, morality meter, flasks, souls, toasts.
export function toast(txt){const t=$('toast');t.textContent=txt;t.style.opacity=1;
 clearTimeout(t._h);t._h=setTimeout(()=>t.style.opacity=0,2700)}
/* pooled particles (game-development: 60fps budget) */
let _hpI,_stI,_lastSouls=-1,_lastFlasks=-1;
export function updateHUD(){ // cached nodes: no per-frame querySelector
 _hpI=_hpI||document.querySelector('#hp i');
 _stI=_stI||document.querySelector('#st i');
 const hpPct=P.hp/P.maxhp*100;
 _hpI.style.width=hpPct+'%';$('hpGhost').style.width=hpPct+'%';
 $('hud').classList.toggle('low',P.hp<=P.maxhp*.25);
 _stI.style.width=P.st+'%';
 document.querySelector('#mor b').style.left=`calc(${50+P.mor/2}% - 1px)`;
 const mf=$('morFill');
 mf.style.left=(P.mor<0?50+P.mor/2:50)+'%';mf.style.width=Math.abs(P.mor)/2+'%';
 mf.style.background=P.mor<0?'linear-gradient(180deg,#ff9a8a,#a02030)':'';
 if(P.souls!==_lastSouls){_lastSouls=P.souls;$('soulN').textContent=P.souls}
 if(P.flasks!==_lastFlasks){_lastFlasks=P.flasks;
  [...$('flasks').children].forEach((f,i)=>f.classList.toggle('empty',i>=P.flasks))}}

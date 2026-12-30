import { G,P } from '../core/state.js';
import { $ } from '../core/utils.js';
// Gothic HUD: medallion bars, morality meter, flasks, souls, toasts.
export function toast(txt){const t=$('toast');t.textContent=txt;t.style.opacity=1;
 clearTimeout(t._h);t._h=setTimeout(()=>t.style.opacity=0,2700)}
/* pooled particles (game-development: 60fps budget) */
export function updateHUD(){
 const hpPct=P.hp/P.maxhp*100;
 document.querySelector('#hp i').style.width=hpPct+'%';
 $('hpGhost').style.width=hpPct+'%';
 $('hud').classList.toggle('low',P.hp<=P.maxhp*.25);
 document.querySelector('#st i').style.width=P.st+'%';
 document.querySelector('#mor b').style.left=`calc(${50+P.mor/2}% - 1px)`;
 const mf=$('morFill');
 mf.style.left=(P.mor<0?50+P.mor/2:50)+'%';mf.style.width=Math.abs(P.mor)/2+'%';
 mf.style.background=P.mor<0?'linear-gradient(180deg,#ff9a8a,#a02030)':'';
 $('soulN').textContent=P.souls;
 [...$('flasks').children].forEach((f,i)=>f.classList.toggle('empty',i>=P.flasks))}

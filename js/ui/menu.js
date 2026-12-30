import { G,P } from '../core/state.js';
import { $,clamp,W,Bus } from '../core/utils.js';
import { I18N,applyLang } from '../core/i18n.js';
import { audio,sfx,AudioSys,setVolumes } from '../audio.js';
import { WORLD,GY,shrines,reset } from '../world/level.js';
import { burst,addShake } from '../systems/particles.js';
import { toast } from './hud.js';
import { saveProgress,hasSave,saveSettings,loadSave,clearSave } from '../systems/save.js';
import { shiftMorality,MORALITY } from '../systems/morality.js';
// Menu / settings / pause / choice / death / ending panels (Hollow Knight style).
const panels=['menu','settings','extras','pause','choice','over','end'];
let setReturn='menu';
export function show(id){panels.forEach(p=>$(p).classList.toggle('hidden',p!==id));
 const inGame=G.state==='play'||G.state==='pause'||G.state==='choice';
 $('hud').classList.toggle('hidden',!inGame);
 $('hudR').classList.toggle('hidden',!inGame);
 $('pauseBtn').classList.toggle('hidden',G.state!=='play');
 $('continueBtn').disabled=!hasSave();
 updateTouch()}
export function applyTouchVars(){const t=$('touch');
 t.style.setProperty('--btnScale',G.S.btnSize/100);
 t.style.setProperty('--btnOp',G.S.btnOp/100)}
export function updateTouch(){const coarse=matchMedia('(pointer:coarse)').matches;
 $('touch').classList.toggle('on',
  G.state==='play'&&(G.S.touch==='on'||(G.S.touch==='auto'&&coarse)))}
export function startGame(continueSave){audio();
 const sv=continueSave?loadSave():null;
 if(sv){reset(false);P.spawn=P.safeX=sv.spawn;P.x=sv.spawn;P.mor=sv.mor;
  P.souls=sv.souls;P.hp=sv.hp;P.flasks=sv.flasks;G.deaths=sv.deaths;
  G.playTime=sv.time;G.firstKill=sv.firstKill;
  if(sv.choice&&G.wounded)G.wounded.done=true;
  sv.dead.forEach(i=>{if(G.enemies[i])G.enemies[i].dead=true});
  if(sv.bossDead&&G.boss){G.boss.dead=true;G.bossDead=true}
  shrines.forEach((s,i)=>s.lit=!!sv.shrines[i]||s.x<=sv.spawn);
  G.cam.x=clamp(P.x-W/2,0,WORLD-W)}
 else reset(true);
 G.state='play';show(null);toast(I18N[G.lang].hint);sfx.ui()}
export function pauseGame(){G.state='pause';show('pause')}
export function resumeGame(){G.state='play';show(null)}
export function toMenu(){G.state='menu';reset(true);
 $('bossbar').classList.add('hidden');show('menu')}
export function bind(){$('sMusic').value=G.S.music;$('sSfx').value=G.S.sfx;
 $('sMusicVal').textContent=G.S.music;$('sSfxVal').textContent=G.S.sfx;
 $('sShake').classList.toggle('on',!!G.S.shake);
 $('sShake').setAttribute('aria-checked',!!G.S.shake);
 $('sParts').value=G.S.parts;$('sTouch').value=G.S.touch;$('sQual').value=G.S.qual;
 $('sBtnSize').value=G.S.btnSize;$('sBtnSizeVal').textContent=G.S.btnSize;
 $('sBtnOp').value=G.S.btnOp;$('sBtnOpVal').textContent=G.S.btnOp;applyTouchVars()}
export function initMenu(){
bind();
$('flasks').innerHTML='<div class="flask"></div>'.repeat(3);
$('newBtn').onclick=()=>startGame(false);
$('continueBtn').onclick=()=>startGame(true);
$('againBtn').onclick=()=>startGame(false);
$('resumeBtn').onclick=resumeGame;
$('pauseBtn').onclick=()=>{if(G.state==='play')pauseGame()};
$('quitBtn').onclick=toMenu;$('overQuit').onclick=toMenu;$('endQuit').onclick=toMenu;
$('respawnBtn').onclick=()=>{const mor=P.mor,souls=P.souls,spawn=P.spawn,
  choice=G.wounded&&G.wounded.done;
  reset(false);P.mor=mor;P.souls=Math.floor(souls*.7);P.spawn=spawn;P.x=spawn;
  P.ifr=1.6;if(choice&&G.wounded)G.wounded.done=true;
  shrines.forEach(s=>s.lit=s.x<=spawn);
  G.cam.x=clamp(P.x-W/2,0,WORLD-W);G.state='play';show(null);sfx.shrine()};
$('setBtn').onclick=()=>{setReturn='menu';show('settings')};
$('pauseSet').onclick=()=>{setReturn='pause';show('settings')};
$('setBack').onclick=()=>show(setReturn);
$('extrasBtn').onclick=()=>show('extras');
$('extrasBack').onclick=()=>show('menu');
$('langBtn').onclick=()=>{G.lang=G.lang==='fa'?'en':'fa';
 localStorage.setItem('wd-lang',G.lang);applyLang();audio();sfx.ui()};
/* narrative: choices differ in kind, consequence visible within moments */
$('spareBtn').onclick=()=>{G.wounded.done=true;shiftMorality(MORALITY.spare);
 G.state='play';show(null);toast(I18N[G.lang].spared);sfx.spare();saveProgress();
 burst(G.wounded.x,GY-30,34,'#ffe9a8',125,1.25,-80,2);Bus.emit('choice','spare')};
$('killBtn').onclick=()=>{G.wounded.done=true;shiftMorality(MORALITY.killWounded);
 G.state='play';show(null);toast(I18N[G.lang].killed);sfx.kill();saveProgress();
 addShake(0.5);G.hitstop=0.08;burst(G.wounded.x,GY-14,42,'#a02030',185,1.05);
 Bus.emit('choice','kill')};
$('mapIcon').onclick=()=>toast(G.lang==='fa'?'نقشه در نسخه کامل':'Map in the full version');
$('bagIcon').onclick=()=>toast(G.lang==='fa'?'کیف در نسخه کامل':'Bag in the full version');
document.querySelectorAll('.menuList').forEach(list=>{
 list.querySelectorAll('.mi').forEach(b=>b.addEventListener('mouseenter',()=>{
  list.querySelectorAll('.mi').forEach(x=>x.classList.remove('sel'));
  b.classList.add('sel');if(AudioSys.AC)sfx.uiMove()}))});
addEventListener('keydown',e=>{if(G.state==='play')return;
 const open=panels.find(p=>!$(p).classList.contains('hidden'));if(!open)return;
 const items=[...$(open).querySelectorAll('.mi:not(:disabled)')];
 if(!items.length)return;
 let i=items.findIndex(b=>b.classList.contains('sel'));
 if(e.key==='ArrowDown'||e.key==='ArrowUp'){e.preventDefault();
  i=(i+(e.key==='ArrowDown'?1:-1)+items.length)%items.length;
  items.forEach(x=>x.classList.remove('sel'));items[i].classList.add('sel');
  audio();sfx.uiMove()}
 if(e.key==='Enter'&&i>=0)items[i].click()});
$('sMusic').oninput=e=>{G.S.music=+e.target.value;$('sMusicVal').textContent=G.S.music;
 setVolumes(G.S.music/100,G.S.sfx/100);saveSettings()};
$('sSfx').oninput=e=>{G.S.sfx=+e.target.value;$('sSfxVal').textContent=G.S.sfx;
 setVolumes(G.S.music/100,G.S.sfx/100);saveSettings();audio();sfx.ui()};
$('sShake').onclick=()=>{G.S.shake=!G.S.shake;bind();saveSettings();audio();sfx.ui()};
$('sParts').onchange=e=>{G.S.parts=+e.target.value;saveSettings()};
$('sTouch').onchange=e=>{G.S.touch=e.target.value;saveSettings();updateTouch()};
$('sQual').onchange=e=>{G.S.qual=+e.target.value;saveSettings()};
$('sBtnSize').oninput=e=>{G.S.btnSize=+e.target.value;
 $('sBtnSizeVal').textContent=G.S.btnSize;applyTouchVars();saveSettings()};
$('sBtnOp').oninput=e=>{G.S.btnOp=+e.target.value;
 $('sBtnOpVal').textContent=G.S.btnOp;applyTouchVars();saveSettings()};
$('sLang').onchange=e=>{G.lang=e.target.value;
 localStorage.setItem('wd-lang',G.lang);applyLang()};
document.querySelectorAll('.mi,.goldBtn').forEach(b=>
 b.addEventListener('click',()=>{audio();sfx.ui()}));

}
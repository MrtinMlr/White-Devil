import { G,P } from '../core/state.js';
import { $,clamp,approach,rnd,Bus } from '../core/utils.js';
import { I18N } from '../core/i18n.js';
import { sfx,setMusicIntensity } from '../audio.js';
import { WORLD,GY,T,shrines } from '../world/level.js';
import { actHeld,moveAxis,downHeld } from '../input.js';
import { collide } from '../engine/physics.js';
import { burst,addShake } from '../systems/particles.js';
import { toast } from '../ui/hud.js';
import { saveProgress,clearSave } from '../systems/save.js';
import { shiftMorality,endingKey,MORALITY,moralityForm } from '../systems/morality.js';
// Player combat + movement: combo, roll i-frames, parry/block, heal, coyote/buffer.
export function hurtPlayer(dmg,fall,fromX){if(P.dead)return;
 if(P.ifr>0){if(!fall&&P.rollT!==undefined&&!P._pd){P._pd=true;
   G.hitstop=Math.max(G.hitstop,0.16);P.st=clamp(P.st+18,0,100);
   P.counterT=Math.max(P.counterT,0.9);toast(I18N[G.lang].perfectDodge);
   burst(P.x,P.y+24,14,'#cfe4ff',150,0.5,20,2)}return}
 if(P.block>0&&!fall){const parry=P.blockT<0.18;
   if(parry){sfx.parry();toast(I18N[G.lang].parry);G.hitstop=0.09;addShake(0.5);
     burst(P.x+P.dir*20,P.y+20,16,'#ffe9a8',180,0.5,60,2);
     P.st=clamp(P.st+22,0,100);P.counterT=1.4;Bus.emit('parry');return}
   dmg=Math.ceil(dmg*.22);P.st=clamp(P.st-16,0,100);
   sfx.clang();burst(P.x+P.dir*18,P.y+20,8,'#cfd6ff',130,0.4,90,2);
   if(fromX!=null)P.vx=(P.x<fromX?-1:1)*140}
 P.hp-=dmg;P.hurt=0.25;P.ifr=0.8;P.healT=0;sfx.hurt();G.hitstop=Math.max(G.hitstop,0.07);
 burst(P.x,P.y+22,14,'#c81e1e',160,0.65);burst(P.x,P.y+22,6,'#7d0f14',110,0.8);
 addShake(0.55);
 if(fromX!=null)P.vx=(P.x<fromX?-1:1)*165;
 if(P.hp<=0){P.hp=0;P.dead=1;P.deadT=0;G.deaths=(G.deaths||0)+1;sfx.die();setMusicIntensity(0);
  setTimeout(()=>{if(G.state==='play')G.ui.show('over')},1250)}}
export function hitEnemy(e,dmg,poiseDmg=1){const form=moralityForm();
 if(form==='devil')dmg=Math.round(dmg*1.18);
 if(P.counterT>0){dmg=Math.round(dmg*1.8);P.counterT=0;
  G.floaters.push({x:e.x,y:e.y-26,txt:I18N[G.lang].counter,t:0,col:'#ffe9a8'})}
 e.hp-=dmg;e.hurt=0.18;
 if(e.state!=='stagger'&&e.hp>0){e.poise=(e.poise??3)-poiseDmg;
  if(e.poise<=0){e.state='stagger';e.st=0;e.hitDone=false;
   toast(I18N[G.lang].stagger);sfx.parry();G.hitstop=Math.max(G.hitstop,0.1);
   burst(e.x,e.y+6,18,'#ffe9a8',160,0.7,-40,2)}}sfx.hit();G.combatT=4;
 G.hitstop=Math.max(G.hitstop,P.combo===2?0.08:0.045);addShake(P.combo===2?0.34:0.22);
 burst(e.x,e.y+20,12,'#a02030',170,0.6);burst(e.x,e.y+20,5,'#e8ddc8',120,0.45);
 G.floaters.push({x:e.x,y:e.y-8,txt:dmg,t:0,col:'#f2d38a'});
 if(e.type!=='boss'&&e.type!=='brute')e.vx+=P.dir*95;
 if(e.type==='boss'&&e.hp<e.maxhp*0.35&&!e.roared){e.roared=true;e.phase=3;
   sfx.boss();G.hitstop=0.09;addShake(0.6);setMusicIntensity(2);
   burst(e.x,e.y+26,40,'#ff5a8a',220,0.9,60,3)}
 if(e.hp<=0&&!e.dead){e.dead=true;sfx.kill();G.hitstop=Math.max(G.hitstop,0.085);addShake(0.45);
  burst(e.x,e.y+22,38,e.type==='boss'?'#e8c9ff':'#7d1f1f',215,1.05);
  burst(e.x,e.y+22,18,'#f2d38a',145,1.3,-60,2);
  const gain=e.type==='boss'?600:e.type==='brute'?160:e.type==='wraith'?80:e.type==='cult'?90:60;
  P.souls+=gain;sfx.soul();
  const so=$('souls');so.classList.remove('pop');void so.offsetWidth;so.classList.add('pop');
  G.floaters.push({x:e.x,y:e.y-20,txt:'+'+gain,t:0,col:'#e8c877'});
  if(!G.firstKill){G.firstKill=true;toast(I18N[G.lang].firstBlood)}
  if(e.type==='boss'){G.bossDead=true;$('bossbar').classList.add('hidden');
    toast(I18N[G.lang].gate);sfx.shrine();setMusicIntensity(0);addShake(0.7)}
  else shiftMorality(MORALITY.killEnemy)}}
export function atkDef(){return P.atkKind==='heavy'?T.heavy:
 P.atkKind==='air'?T.air:P.atkKind==='plunge'?T.plunge:T.atk[P.combo]}
export function startAttack(i,kind='combo'){P.combo=i;P.atkKind=kind;
 P.atkT=0;P.atkBuf=0;P.comboT=0;P.chargeT=undefined;
 P.st-=kind==='heavy'?24:13;P.hitSet.clear();
 (kind==='heavy'?sfx.swing2:i===1?sfx.swing2:sfx.swing)()}
export function swingHitbox(a){ // blade arc: range + facing + vertical band
 const range=P.atkKind==='heavy'?92:P.atkKind==='plunge'?64:78;
 [...G.enemies,G.boss].forEach(e=>{if(!e||e.dead||P.hitSet.has(e))return;
  const dx=(e.x-P.x)*P.dir,dy=(e.y+20)-(P.y+22);
  const bossPad=e.type==='boss'?34:e.type==='brute'?16:8;
  if(dx>-14-bossPad&&dx<range+bossPad&&Math.abs(dy)<(P.atkKind==='plunge'?86:62)){
   P.hitSet.add(e);hitEnemy(e,a.dmg,a.poise||1)}})}
export function updatePlayer(dt){
 P.anim+=dt;
 for(const k of['ifr','hurt','landT','rollCD','comboT','atkBuf','rollBuf','healBuf','intBuf','counterT'])
   P[k]=Math.max(0,(P[k]||0)-dt);
 P.coyote=P.onG?T.coyote:Math.max(0,P.coyote-dt);
 P.jbuf=Math.max(0,P.jbuf-dt);
 P.st=clamp(P.st+(P.onG?36:17)*dt,0,100);
 if(P.dead){P.deadT+=dt;P.vx=approach(P.vx,0,2400*dt);collide(P,dt);return}
 const ax=moveAxis();
 if(P.healT>0){P.healT-=dt;P.vx=approach(P.vx,0,2400*dt);
   if(rnd()<.5)burst(P.x+(rnd()-.5)*26,P.y+40,1,'#ffd98a',18,0.55,-70,2);
   if(P.healT<=0){P.hp=clamp(P.hp+(moralityForm()==='angel'?58:42),0,P.maxhp);toast(I18N[G.lang].healed)}}
 else if(P.rollT!==undefined){P.rollT+=dt;const p=P.rollT/T.rollTime;
   P.vx=P.dir*(T.rollV0+(T.rollV1-T.rollV0)*p);
   if(rnd()<.7)burst(P.x,P.y+40,1,'#c9d4e6',45,0.4,70,2);
   if(p>=1){P.rollT=undefined;P.rollCD=0.08}}
 else{
  const atk=P.atkT!==undefined?atkDef():null;
  const inRecovery=atk&&P.atkT>=atk.ant+atk.act;
  if(P.rollBuf>0&&P.rollCD===0&&(!atk||inRecovery)&&P.st>=19){
    P.st-=19;P.rollBuf=0;P.atkT=undefined;P.rollT=0;P._pd=false;
    if(Math.abs(ax)>0.08)P.dir=Math.sign(ax);
    P.ifr=Math.max(P.ifr,0.26);sfx.roll();
    burst(P.x,P.y+40,9,'#aebfd6',90,0.45,90)}
  else if(atk){P.atkT+=dt;const a=atk;
    if(P.atkT<a.ant)P.vx=approach(P.vx,P.dir*a.lunge*0.4,3000*dt);
    else if(P.atkT<a.ant+a.act){let lunge=a.lunge;
      for(const e of[...G.enemies,G.boss]){if(!e||e.dead)continue;
       const d=(e.x-P.x)*P.dir;if(d>0&&d<110)lunge=Math.min(lunge,Math.max(0,(d-36)*5))}
      P.vx=approach(P.vx,P.dir*lunge,5200*dt);
      if(P.atkKind==='plunge')P.vy=880;
      else if(!P.onG)P.vy=Math.min(P.vy,60);swingHitbox(a);
      if(P.atkKind==='plunge'&&P.onG){P.atkT=a.ant+a.act;
        addShake(0.35);sfx.land();burst(P.x,P.y+42,16,'#d7e2f0',160,0.5,120)}}
    else P.vx=approach(P.vx,0,(P.onG?T.fricG:T.fricA)*dt);
    if(P.atkT>=a.ant+a.act+a.rec){P.atkT=undefined;
      if(P.atkBuf>0&&P.st>=13)startAttack((P.combo+1)%3);
      else P.comboT=0.35}}
  else{
   P.block=actHeld('block')&&P.onG&&P.st>2?1:0;
   if(P.block){P.blockT+=dt;P.st=clamp(P.st-7*dt,0,100)}
   else P.blockT=0;
   if(P.chargeT!==undefined){P.chargeT+=dt;P.vx=approach(P.vx,0,3000*dt);
     if(P.chargeT>0.3&&Math.random()<.6)
       burst(P.x+P.dir*26,P.y+8,1,moralityForm()==='devil'?'#ff8090':'#ffe9a8',40,0.35,-50,2);
     if(!actHeld('attack')||P.chargeT>=0.65){
       if(P.chargeT>=0.32&&P.st>=24)startAttack(2,'heavy');
       else if(P.st>=13)startAttack(P.comboT>0?(P.combo+1)%3:0);
       else P.chargeT=undefined}}
   else if(P.atkBuf>0&&P.st>=13&&!P.block){
     if(!P.onG&&downHeld())startAttack(2,'plunge');
     else if(!P.onG)startAttack(0,'air');
     else{P.atkBuf=0;P.chargeT=0}}
   else if(P.healBuf>0&&P.onG){P.healBuf=0;
     if(P.flasks>0&&P.hp<P.maxhp){P.flasks--;P.healT=0.75;sfx.heal()}
     else if(P.flasks<=0)toast(I18N[G.lang].noFlask)}
   else if(Math.abs(ax)>0.08){
     const turning=Math.sign(ax)!==Math.sign(P.vx)&&Math.abs(P.vx)>30;
     const acc=P.onG?(turning?T.turnG:T.accelG):T.accelA;
     P.vx=approach(P.vx,ax*T.run*(P.block?0.35:1),acc*dt);
     if(!P.block)P.dir=Math.sign(ax)}
   else P.vx=approach(P.vx,0,(P.onG?T.fricG:T.fricA)*dt)}}
 const wallSliding=!P.onG&&P.wall!==0&&Math.sign(ax)===P.wall&&P.vy>0;
 if(wallSliding){P.vy=Math.min(P.vy,150);P.dir=-P.wall;
  if(Math.random()<.5)burst(P.x+P.wall*10,P.y+30,1,'#d7e2f0',35,0.35,80)}
 if(P.jbuf>0&&wallSliding){P.vy=T.jumpV*0.94;P.vx=-P.wall*300;P.dir=-P.wall;
  P.jbuf=0;P.jumpCut=false;sfx.jump()}
 else if(P.jbuf>0&&P.coyote>0&&P.rollT===undefined&&P.healT<=0){
  P.vy=T.jumpV;P.jbuf=0;P.coyote=0;P.jumpCut=false;sfx.jump();
  burst(P.x,P.y+42,7,'#d7e2f0',80,0.4,120)}
 if(!actHeld('jump')&&!P.jumpCut&&P.vy<-260){P.vy*=T.jumpCut;P.jumpCut=true}
 const wasG=P.onG,fallV=P.vy;collide(P,dt);
 if(P.onG&&!P.dead)P.safeX=P.x;
 if(!wasG&&P.onG){P.landT=0.16;P.landV=fallV;if(fallV>390){sfx.land();
   burst(P.x,P.y+42,12,'#d7e2f0',115,0.5,150);if(fallV>560)addShake(0.18)}}
 P.x=clamp(P.x,24,WORLD-24);
 /* run cycle distance-driven; footstep on contact poses */
 if(P.onG&&Math.abs(P.vx)>40){const prev=P.runPh;
  P.runPh+=Math.abs(P.vx)*dt/118;
  if(Math.floor(P.runPh*2)!==Math.floor(prev*2)){sfx.step();
    burst(P.x-P.dir*8,P.y+41,2,'#d7e2f0',40,0.3,90)}}
 shrines.forEach(s=>{if(Math.abs(P.x-s.x)<34&&P.onG){
  if(!s.lit||P.spawn!==s.x){s.lit=true;P.spawn=s.x;P.hp=P.maxhp;P.flasks=3;
   toast(I18N[G.lang].shrine);sfx.shrine();saveProgress();
   burst(s.x,GY-60,26,'#f2d38a',115,1.1,-60,2)}}});
 if(G.wounded&&!G.wounded.done&&Math.abs(P.x-G.wounded.x)<44&&P.intBuf>0){
  P.intBuf=0;G.state='choice';G.ui.show('choice')}
 if(G.boss&&!G.boss.awake&&P.x>4780){G.boss.awake=true;G.boss.state='idle';
  toast(I18N[G.lang].bossWake);sfx.boss();addShake(0.6);setMusicIntensity(2);
  $('bossbar').classList.remove('hidden')}
 if(G.bossDead&&P.x>5420){G.state='end';const m=P.mor;
  $('endTxt').textContent=I18N[G.lang][endingKey(m)];
  G.ui.show('end');clearSave()}}
/* enemy FSM: idle -> windup (telegraph) -> active -> recover (punish window) */

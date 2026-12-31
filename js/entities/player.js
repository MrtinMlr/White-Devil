import { G,P } from '../core/state.js';
import { $,clamp,approach,rnd,Bus } from '../core/utils.js';
import { I18N } from '../core/i18n.js';
import { sfx,setMusicIntensity } from '../audio.js';
import { WORLD,GY,T,shrines,plats,movers } from '../world/level.js';
import { actHeld,moveAxis,downHeld,downStrong } from '../input.js';
import { collide,segmentBlocked } from '../engine/physics.js';
import { burst,addShake,haptic } from '../systems/particles.js';
import { toast } from '../ui/hud.js';
import { saveProgress,clearSave } from '../systems/save.js';
import { shiftMorality,endingKey,MORALITY,moralityForm,recordDecision } from '../systems/morality.js';
import { WEAPONS,computeStats,STATUS_DEFS,ENEMY_LOOT,ITEMS,damageAfterResistance,
 weaponStateOf,startDash,tickShadowDash,makeProjectile,grantItem,
 cancelReady,nextComboIndex,hitstopForPoise,shakeForPoise,POGO_VY,
 statusComboFor,applyStaggerResistance } from '../systems/progression.js';
import { WEAPON_SKILLS,weaponSkillUse,masteryLevel,socketEffects,setEffects,
 masteryEffects,stanceEffects,rollDrops,dailyModifierEffects,
 deflectGrade } from '../systems/extras.js';
import { resolveBossDamage,finisherAvailable,executeFinisher } from './boss.js';
import { BOSS_SOUL_ITEM,BOSS_ABILITY } from '../systems/registry.js';
import { discoverCodexFor } from '../systems/narrative.js';
import { scalingFor } from '../systems/difficulty.js';
import { questEvent,combatHit,combatKill,combatParry,combatHurt,extras,
 recordPlayerDeath,checkAchievements,flaskUsed,challengeEvent } from '../systems/live.js';
import { audioEvent } from '../audio.js';
// Footstep/landing surface from the actual ground under the hero
// (v8.2): movers first (they carry the rider), then plats. An explicit
// material/surface field wins (mover.material, region plat .material,
// or plats array [5]); otherwise default by kind: elevator/activated
// movers are stone, falling/pingpong platforms wood; one-way ledges
// take the region surface (wood only in crimson), solid ground too.
function groundSurface(){const feet=P.y+42;
 const regionSurf={frostfall:'snow',cathedral:'stone',crimson:'leaves',
  ashen:'ash',abyss:'stone'}[G.region]||'stone';
 for(const m of movers||[]){if(P.x>m.x-4&&P.x<m.x+m.w+4&&Math.abs(m.y-feet)<8)
  return m.material||m.surface||({elevator:'stone',activated:'stone',
   falling:'wood',pingpong:'wood'}[m.kind]||'wood')}
 for(const p of plats){if(P.x>p[0]-4&&P.x<p[0]+p[2]+4&&Math.abs(p[1]-feet)<6){
  if(p[5])return p[5];
  const spec=(G.regionData?.plats||[]).find(q=>!Array.isArray(q)&&
   q.x===p[0]&&q.y===p[1]&&q.w===p[2]);
  if(spec?.material||spec?.surface)return spec.material||spec.surface;
  return p[4]?regionSurf:(G.region==='crimson'?'wood':regionSurf)}}
 return regionSurf}
// Frame-rate independent exponential approach: fast start, soft settle.
// Linear approach() felt stiff (instant start/stop); this curves both ends.
const damp=(v,target,rate,dt)=>v+(target-v)*(1-Math.exp(-rate*dt));
// Derived stats from weapon/relics/skills/attrs/morality (v6 progression).
export function invalidateStats(){G._stats=null}
export function stats(){const pr=G.progress||{};
 // Cache (audit9 #36): key covers every input computeStats reads;
 // mastery contributes its LEVEL (xp ticks do not change effects).
 {const ex0=pr.extras||{};
  const key=[pr.weapon,pr.relics?.join(','),pr.skills?.join(','),
   JSON.stringify(pr.attrs||{}),pr.flaskUpgrades,pr.relicSlotBonus,
   pr.ngPlus,P.mor,ex0.stance,JSON.stringify(ex0.sockets||{}),
   masteryLevel(ex0.mastery?.[pr.weapon||'longsword']?.xp||0),
   weaponStateOf(pr,pr.weapon||'longsword').level,
   weaponStateOf(pr,pr.weapon||'longsword').infusion].join('|');
  if(G._stats&&G._stats.key===key)return G._stats.val;
  const val=computeStatsLive(pr);
  G._stats={key,val};return val}}
function computeStatsLive(pr){
 // v8.3: dex/faith/abyss are real attributes now (legacy arc -> faith).
 const attrs={vit:10+(pr.attrs?.vit||0),end:10+(pr.attrs?.end||0),
  str:10+(pr.attrs?.str||0),dex:10+(pr.attrs?.dex||0),
  fai:10+(pr.attrs?.fai??pr.attrs?.arc??0),aby:10+(pr.attrs?.aby||0)};
 const ws=weaponStateOf(pr,pr.weapon||'longsword');
 const ex=pr.extras||{};
 // Base carries flask upgrades + relic-slot bonuses so computeStats
 // derives totals that applyStats can never wipe (audit9 #43).
 const base={flaskCount:3+(pr.flaskUpgrades||0),
  relicSlots:4+(pr.relicSlotBonus||0)+
    ((pr.ngPlus||0)>=1?1:0)};
 return computeStats(base,pr.weapon||'longsword',pr.relics||[],pr.skills||[],attrs,P.mor,
  {upgradeLevel:ws.level,infusion:ws.infusion,effectMaps:[
   socketEffects(ex.sockets||{},pr.weapon||'longsword'),
   setEffects(pr.relics||[]),
   masteryEffects(pr.weapon||'longsword',
     masteryLevel(ex.mastery?.[pr.weapon||'longsword']?.xp||0)),
   stanceEffects(ex.stance||'balanced',P.mor)]})}
// Daily challenge modifiers (extras.challengeMods.mods) — ALL wired
// (audit4 #4): souls/damage/playerDamageTaken (glass_skin, fog, rich),
// enemyDamageMul (blood_moon, in hurtPlayer), staminaRegenMul
// (frostbite), flaskDelta+focusGainMul (silent_bells: shrine refill here,
// focus in live.js), rollCostMul+counterMul (heavy_air), sightMul+fog
// (fog: enemies.js perception + G.dailyMods flag for render.js fog visual).
export function dailyEffects(){return dailyModifierEffects(
 G.progress?.extras?.challengeMods?.mods||[])}
export function dailyMul(key){const fx=dailyEffects();
 return Number.isFinite(fx[key])?fx[key]:1}
export function publishDailyState(){const fx=dailyEffects();
 G.dailyMods={fog:fx.fog,sightMul:fx.sightMul,mods:
  [...(G.progress?.extras?.challengeMods?.mods||[])]};return G.dailyMods}
export function applyStats(){const st=stats();const hpRatio=P.hp/P.maxhp;
 P.maxhp=st.maxHp;P.hp=Math.max(1,Math.round(P.maxhp*hpRatio));
 P.maxSt=st.maxStamina;P.maxFlasks=Math.min(8,st.flaskCount);
 P.flasks=Math.min(P.flasks,P.maxFlasks);return st}
// Stamina-denied feedback (audit9 #9): no input dies silently — dull
// clang + stamina-bar flash every attempt (throttled), toast 1/5s.
export function denyStamina(){const now=G.time;
 if(now-(P._denySfxT||-9)>0.35){P._denySfxT=now;sfx.clang();
  P._stFlash=0.3;burst(P.x,P.y+30,5,'#c96a6a',60,0.3,60,2)}
 if(now-(P._denyToastT||-9)>5){P._denyToastT=now;
  toast(G.lang==='fa'?'استقامت نداری!':'No stamina!')}
 return false}
// ---- v7.1 combat slice: stance, weapon skill (focus), deflect ----
// Stance (longsword only, T / touch): balanced = baseline; aggressive
// +25% damage for +40% recovery. Persisted defensively in extras.stance
// (integrator: add `stance` to extras.js defaultExtras/validateExtras so
// save validation keeps it across reloads).
export const STANCES={balanced:{dmgMul:1,recMul:1,
  name:{fa:'متوازن',en:'Balanced'}},
 aggressive:{dmgMul:1.25,recMul:1.4,name:{fa:'تهاجمی',en:'Aggressive'}}};
export const stanceOf=()=>{const s=G.progress?.extras?.stance;
 return s==='aggressive'?'aggressive':'balanced'};
export const stanceMul=()=>(G.progress?.weapon||'longsword')==='longsword'
 ?STANCES[stanceOf()]:STANCES.balanced;
export function toggleStance(){if(P.dead)return false;
 if((G.progress?.weapon||'longsword')!=='longsword'){
  toast(G.lang==='fa'?'حالت جنگی فقط برای شمشیر بلند است'
   :'Stance is a longsword art');return false}
 const ex=extras();ex.stance=stanceOf()==='aggressive'?'balanced':'aggressive';
 const s=STANCES[ex.stance];
 toast((G.lang==='fa'?'حالت: ':'Stance: ')+s.name[G.lang]+
  (ex.stance==='aggressive'?(G.lang==='fa'?' — آسیب +۲۵٪، بازیابی کندتر'
   :' — +25% damage, slower recovery'):''));
 sfx.swing();burst(P.x,P.y+24,12,ex.stance==='aggressive'?'#ff8a6a':'#cfe4ff',
  110,0.45,-20,2);saveProgress();return true}
// Weapon skill (G / touch / RT): spends extras().focus via weaponSkillUse
// (mastery gate + cooldown + cost all from WEAPON_SKILLS defs). Effects:
// dawn_arc = frontal holy arc + piercing wave projectile; grave_cleave =
// radial slam both sides + corruption; thorn_dance = 4-hit bleed flurry.
export function skillReady(){const w=G.progress?.weapon||'longsword';
 const sk=WEAPON_SKILLS[w];if(!sk||!G.progress)return null;
 const ex=extras(),xp=ex.mastery?.[w]?.xp||0;
 return{sk,ex,lv:masteryLevel(xp),cd:Math.max(0,P.skillCD||0),
  ok:masteryLevel(xp)>=sk.unlockMastery&&ex.focus>=sk.focusCost&&!(P.skillCD>0)}}
export function tryWeaponSkill(){P.skillBuf=0;
 if(P.dead||!G.progress)return false;
 const w=G.progress.weapon||'longsword',ex=extras();
 if(w==='none'||!WEAPON_SKILLS[w]){toast(G.lang==='fa'
   ?'مشت خالی مهارت سلاح ندارد':'Bare fists have no weapon skill');
  sfx.clang();return false}
 const r=weaponSkillUse(w,{focus:ex.focus,
  masteryXp:ex.mastery?.[w]?.xp||0,cooldownLeft:P.skillCD||0});
 const sk=WEAPON_SKILLS[w],fa=G.lang==='fa';
 if(!r.ok){ // honest feedback, never a silent dead button
  if(r.reason==='mastery')toast(fa
   ?`${sk.name.fa} — تسلط ${r.have}/${r.need} لازم است (با ضربه و کشتن بالا می‌رود)`
   :`${sk.name.en} — mastery ${r.have}/${r.need} needed (hits & kills raise it)`);
  else if(r.reason==='focus')toast(fa
   ?`${sk.name.fa} — تمرکز ${Math.floor(r.have)}/${r.need}`
   :`${sk.name.en} — focus ${Math.floor(r.have)}/${r.need}`);
  else if(r.reason==='cooldown')toast(fa
   ?`${sk.name.fa} — ${r.cooldownLeft.toFixed(1)} ثانیه دیگر`
   :`${sk.name.en} — ready in ${r.cooldownLeft.toFixed(1)}s`);
  sfx.clang();return false}
 ex.focus=r.focusLeft;P.skillCD=r.cooldown;P.skillBuf=0;P.atkT=undefined;P._atkDef=null;
 P.comboT=0;G.combatT=Math.max(G.combatT,3);
 const heavy=stats().attacks.heavy.damage*stanceMul().dmgMul;
 const total=heavy*r.damageMul,range=sk.range||110;
 const col=sk.damageType==='holy'?'#ffe9a8'
  :sk.damageType==='abyssal'?'#c4a6ff':'#ff8090';
 toast(sk.name[G.lang]+(r.empowered?(fa?' ✦ نیرومند':' ✦ empowered'):''));
 G.floaters.push({x:P.x,y:P.y-22,txt:sk.name[G.lang],t:0,col});
 const hitAt=(e,dmg,poise)=>hitEnemy(e,dmg,poise,
  {elementalDamage:sk.damageType!=='physical'?dmg*0.4:0,
   elementalType:sk.damageType,statusBuildup:sk.statusBuildup,
   hitX:e.x,hitY:e.y+14,
   weaponSkill:true,unblockable:w==='greatsword'});
 if(w==='daggers'){ // flurry queue: real sequential hits, dash-through
  P._flurry={n:sk.hits||4,t:0,dmg:total/(sk.hits||4),range};
  P.vx=P.dir*430;P.ifr=Math.max(P.ifr,0.22);sfx.swing2();
  burst(P.x,P.y+24,18,col,190,0.5,0,2)}
 else{const both=w==='greatsword';let struck=0;
  for(const e of[...G.enemies,G.boss]){if(!e||e.dead)continue;
   const dx=(e.x-P.x)*(both?1:P.dir),dy=Math.abs((e.y+20)-(P.y+22));
   if(dx>-30&&Math.abs(e.x-P.x)<range+(e.type==='boss'?34:14)&&dy<78){
    hitAt(e,total*0.6,w==='greatsword'?6:3);struck++}}
  if(w==='longsword') // piercing dawn wave carries the rest forward
   G.projectiles.push(makeProjectile({x:P.x+P.dir*26,y:P.y+20,
    vx:P.dir*520,vy:0,kind:'holy',ownerTeam:'player',source:sk.id,
    damage:total*0.45,damageType:'holy',pierce:true,poise:2,
    gravity:0,life:0.85,color:col}));
  P.vx=P.dir*(both?60:300);if(both&&P.onG)P.vy=-120;
  sfx.swing2();if(struck)sfx.hit();
  G.hitstop=Math.max(G.hitstop,both?0.12:0.08);addShake(both?0.65:0.4);
  // crescent / radial VFX from the existing particle pool
  for(let i=0;i<26;i++){const a=(both?i/26*Math.PI*2
     :(-0.9+i/26*1.8))*1,rr=range*(0.45+0.5*(i%3)/2);
   burst(P.x+(both?Math.cos(a)*rr:P.dir*Math.cos(a)*rr),
    P.y+22+Math.sin(a)*rr*0.55,1,col,60,0.42,-10,3)}
  burst(P.x+P.dir*30,P.y+22,20,col,230,0.6,40,2)}
 saveProgress();return true}
function tickFlurry(dt){const f=P._flurry;if(!f)return;
 f.t-=dt;if(f.t>0)return;f.t=0.09;f.n--;
 P.dir=Math.abs(moveAxis())>0.2?Math.sign(moveAxis()):P.dir;
 P.vx=P.dir*380;sfx.swing();
 burst(P.x+P.dir*24,P.y+22,10,'#ff8090',180,0.4,0,2);
 for(const e of[...G.enemies,G.boss]){if(!e||e.dead)continue;
  const dx=(e.x-P.x)*P.dir,dy=Math.abs((e.y+20)-(P.y+22));
  if(dx>-18&&dx<f.range+14&&dy<70)
   hitEnemy(e,f.dmg,1,{statusBuildup:{bleed:30},weaponSkill:true})}
 if(f.n<=0){P._flurry=null;G.hitstop=Math.max(G.hitstop,0.07)}}
// Deflect: parry-timed block reflects enemy projectiles back as friendly
// shots (loop.js then resolves them against enemies — no loop hook needed).
export function deflectProjectiles(){if(P.dead||!P.block)return 0;
 if(P.blockT>stats().parryWindow)return 0;let n=0;
 for(const p of G.projectiles){if(!p||p.friendly||p.ownerTeam==='player')continue;
  const dx=p.x-P.x,dy=p.y-(P.y+22);
  if(Math.abs(dx)>54||Math.abs(dy)>52)continue;
  if(Math.sign(dx)!==P.dir&&Math.abs(dx)>18)continue; // must face it
  if(p.vx*P.dir>40)continue; // already travelling away from the hero
  let tx=null,bd=1e9; // aim at nearest foe in facing direction
  for(const e of[...G.enemies,G.boss]){if(!e||e.dead)continue;
   const d=(e.x-P.x)*P.dir;if(d>0&&d<bd){bd=d;tx=e}}
  const spd=Math.max(460,Math.hypot(p.vx,p.vy)*1.3);
  p.vx=P.dir*spd;p.vy=tx?clamp(((tx.y+18)-p.y)/Math.max(bd/spd,0.15),-260,260):-30;
  p.friendly=true;p.ownerTeam='player';p.mask=['enemy'];
  p.damage=Math.round((p.damage||12)*1.6);p.dmg=p.damage;p.poise=2;
  p.ground=false;p.gravity=24;p.t=0;p.life=2.4;p.source='deflect';
  if(p.hitSet)p.hitSet.clear();else p.hitSet=new Set();
  n++;sfx.parry();G.hitstop=Math.max(G.hitstop,0.09);addShake(0.45);
  burst(p.x,p.y,18,'#ffe9a8',210,0.5,30,2);
  G.floaters.push({x:P.x,y:P.y-18,txt:G.lang==='fa'?'دفع!':'DEFLECT!',
   t:0,col:'#ffe9a8'});
  {const g=deflectGrade(P.blockT,stats().parryWindow);
   P.counterT=Math.max(P.counterT,g.riposteWindow);
   P._riposteGrade=g.grade;P._parryT=0.42;P._parryGrade=g.grade;
   if(g.grade==='perfect'){P._goldFlash=0.25;
    G.hitstop=Math.max(G.hitstop,0.14)}}combatParry();
  toast(G.lang==='fa'?'پرتابه دفع شد!':'Projectile deflected!')}
 return n}
export function applyStatus(e,kind,amount){if(!amount||e.dead)return;
 e.status=e.status||{};const def=STATUS_DEFS[kind];if(!def)return;
 // Status combos (audit9 #37): frost+fire shatters, burn+bleed flares.
 {const active=Object.keys(e.status).filter(k=>e.status[k]?.active>0);
  const combo=statusComboFor(active,kind);
  if(combo==='shatter'&&!e._shatterCD){e._shatterCD=1.2;
   const dmg=Math.round((e.maxhp||100)*0.08);e.hp-=dmg;
   if(e.status.frost)e.status.frost.active=0;
   G.floaters.push({x:e.x,y:e.y-24,txt:(G.lang==='fa'?'خُرد شد! ':'SHATTER! ')+dmg,t:0,col:'#9fd4ff'});
   burst(e.x,e.y+20,22,'#9fd4ff',210,0.6,-20,2,{dir:-Math.PI/2,spread:2.4,streak:true});
   G.hitstop=Math.max(G.hitstop,0.07);addShake(0.35)}
  else if(combo==='hemorrhage'&&e.status.burn?.active>0){
   e.status.burn.active*=1.5; // burn+bleed: +50% burn duration
   G.floaters.push({x:e.x,y:e.y-24,txt:G.lang==='fa'?'شعلهٔ خون!':'BLOODFLAME!',t:0,col:'#ff8a3a'});
   burst(e.x,e.y+20,16,'#ff8a3a',180,0.55,-30,2,{dir:-Math.PI/2,spread:1.8,streak:true})}}
 const cur=e.status[kind]||{build:0,active:0,delay:0};
 cur.build+=amount;cur.delay=def.decayDelay;
 if(cur.build>=def.threshold){cur.build=0;cur.active=def.duration;
  const burst=Math.round((e.maxhp||100)*(def.procDamagePct||0));
  if(burst){e.hp-=burst;G.floaters.push({x:e.x,y:e.y-18,txt:def.name[G.lang]+' '+burst,t:0,col:def.color})}
  burstFx(e,def.color)}
 e.status[kind]=cur}
function burstFx(e,col){burst(e.x,e.y+20,16,col,150,0.6,-30,2)}
export function tickStatus(e,dt,isPlayer){if(!e.status)return;
 for(const[k,cur]of Object.entries(e.status)){const def=STATUS_DEFS[k];if(!def)continue;
  if(cur.active>0){cur.active-=dt;
   if(def.tickDamagePerSec){e._dot=(e._dot||0)+def.tickDamagePerSec*dt;
    if(e._dot>=1){const d=Math.floor(e._dot);e._dot-=d;
     if(isPlayer)hurtPlayer(d,true);else e.hp-=d}}}
  else if(cur.delay>0)cur.delay-=dt;
  else cur.build=Math.max(0,cur.build-def.decayPerSec*dt)}}
// Player combat + movement: combo, roll i-frames, parry/block, heal, coyote/buffer.
export function hurtPlayer(dmg,fall,fromX,opts={}){if(P.dead)return;
 const st=stats();dmg=Math.max(1,Math.round(dmg*(1-st.defense)*
  scalingFor(G.S,G.progress).playerDamageTakenMul*dailyMul('playerDamageTakenMul')*
  (fall?1:dailyMul('enemyDamageMul')))); // blood_moon: enemies hit harder
 if(opts.status)applyStatus(P,opts.status,(opts.buildup||40)*(1-st.statusResist));
 if(P.ifr>0&&!opts.pierceIfr){
  if(!fall&&(P.rollT!==undefined||P.dashT!==undefined)&&!P._pd){P._pd=true;
   G.hitstop=Math.max(G.hitstop,0.16);P.st=clamp(P.st+18,0,100);
   P.counterT=Math.max(P.counterT,0.9);P._riposteGrade='good';
   toast(I18N[G.lang].perfectDodge);haptic(18);
   burst(P.x,P.y+24,14,'#cfe4ff',150,0.5,20,2)}return}
 const facingHit=fromX==null||Math.sign(fromX-P.x)===P.dir||Math.sign(fromX-P.x)===0;
 if(P.block>0&&!fall&&facingHit&&!opts.unblockable){
   P.healT=0; // a blocked hit still interrupts the flask (audit9 #30)
   const parry=P.blockT<st.parryWindow;
   if(parry){ // graded parry (audit9 #11): deflectGrade wired live
     const g=deflectGrade(P.blockT,st.parryWindow);
     sfx.parry();haptic(g.grade==='perfect'?[24,30,24]:20);
     toast(I18N[G.lang].parry+(g.grade==='perfect'
       ?(G.lang==='fa'?' ✦ بی‌نقص!':' ✦ PERFECT!'):''));
     G.hitstop=Math.max(G.hitstop,g.grade==='perfect'?0.14:0.09);
     addShake(g.grade==='perfect'?0.55:0.45);
     if(g.grade==='perfect')P._goldFlash=0.25;
     burst(P.x+P.dir*20,P.y+20,g.grade==='perfect'?26:16,'#ffe9a8',210,0.55,40,2,
      {dir:P.dir>0?-0.5:Math.PI+0.5,spread:1.6,streak:true});
     G.floaters.push({x:P.x,y:P.y-20,
      txt:g.grade.toUpperCase()+'!',t:0,
      col:g.grade==='perfect'?'#ffe9a8':'#cfd6ff'});
     P.st=clamp(P.st+22,0,100);P.counterT=g.riposteWindow;
     P._riposteGrade=g.grade;P._parryT=0.42;P._parryGrade=g.grade;
     Bus.emit('parry');combatParry();return}
   // Block is not free (audit9 #30): 35% chip, posture drains, and a
   // broken guard staggers the hero for 0.8s.
   dmg=Math.ceil(dmg*.35);P.st=clamp(P.st-16,0,100);
   P.posture=clamp(P.posture-(opts.guardBreak?45:20),0,100);
   sfx.clang();haptic(12);
   burst(P.x+P.dir*18,P.y+20,8,'#cfd6ff',130,0.4,90,2,
    {dir:P.dir>0?0:Math.PI,spread:1.2,streak:true});
   if(fromX!=null)P.vx=(P.x<fromX?-1:1)*140;
   if(P.posture<=0){P.posture=55;P.block=0;P._staggerT=0.8;
     P.atkT=undefined;P._atkDef=null;
     toast(G.lang==='fa'?'گاردت شکست!':'GUARD BROKEN!');
     G.floaters.push({x:P.x,y:P.y-24,txt:'GUARD BREAK!',t:0,col:'#ff8090'});
     addShake(0.6);G.hitstop=Math.max(G.hitstop,0.1)}}
 P.hp-=dmg;P.posture=clamp(P.posture-26,0,100);P.hurt=0.25;
 P.ifr=opts.fromBoss?0.8:0.55;P.healT=0;sfx.hurt();haptic(35);
 G.hitstop=Math.max(G.hitstop,0.07);
 combatHurt(dmg); // event-fed challenge damage (audit4 #10)
 burst(P.x,P.y+22,14,'#c81e1e',160,0.65);burst(P.x,P.y+22,6,'#7d0f14',110,0.8);
 addShake(0.55);
 if(fromX!=null)P.vx=(P.x<fromX?-1:1)*165;
 if(P.hp<=0){P.hp=0;P.dead=1;P.deadT=0;G.deaths=(G.deaths||0)+1;sfx.die();haptic([60,40,90]);audioEvent('player.died');setMusicIntensity(0);
  recordPlayerDeath(G.boss&&G.boss.awake&&!G.boss.dead?'boss':fall?'fall':'enemy',
   G.boss&&G.boss.awake&&!G.boss.dead?G.boss.id:null);saveProgress({immediate:true});
  setTimeout(()=>{if(G.state==='play'){G.state='over';G.ui.show('over')}},1250)}}
export function hitEnemy(e,dmg,poiseDmg=1,atk=null){const form=moralityForm();const st=stats();
 if(e.type==='dummy'){ // training arena: real damage numbers + combo/stagger stats
  let d=Math.round(dmg*(1+ (st.damageMul-1))); const isCrit=rnd()<st.critChance;
  if(isCrit)d=Math.round(d*st.critMul);
  if(P.counterT>0){d=Math.round(d*st.counterMul);P.counterT=0}
  const tr=G.training=G.training||{hits:0,total:0,last:0,max:0,combo:0,maxCombo:0,staggers:0,poise:5,lastAt:-9};
  tr.combo=(G.time-tr.lastAt<1.4)?tr.combo+1:1; tr.lastAt=G.time;
  tr.maxCombo=Math.max(tr.maxCombo,tr.combo);
  tr.hits++; tr.total+=d; tr.last=d; tr.max=Math.max(tr.max,d);
  tr.poise-=poiseDmg||1;
  if(tr.poise<=0){tr.poise=5;tr.staggers++;e.state='stagger';e.st=0;
    sfx.parry();G.hitstop=Math.max(G.hitstop,0.1);
    burst(e.x,e.y+10,18,'#ffe9a8',160,0.7,-40,2)}
  e.hurt=0.22; sfx.hit(); G.combatT=4;
  G.hitstop=Math.max(G.hitstop,hitstopForPoise(poiseDmg));
  addShake(shakeForPoise(poiseDmg));
  burst(e.x,e.y+22,10,'#e2c98a',150,0.55,120,2,
   {dir:P.dir>0?-0.4:Math.PI+0.4,spread:1.3,streak:true});
  if(G.S.dmgNumbers!==false)G.floaters.push({x:e.x,y:e.y-8,txt:(isCrit?'✦':'')+d,t:0,col:isCrit?'#ffe9a8':'#f2d38a'});
  return}
 if(e.type==='shieldbearer'&&e.state!=='stagger'){ // v7.1 tower-shield guard
  const frontal=(P.x-e.x)*e.dir>=-6;
  if(!frontal){dmg*=1.8; // backstab: the shield only faces one way
   G.floaters.push({x:e.x,y:e.y-26,txt:G.lang==='fa'?'از پشت!':'BACKSTAB!',
    t:0,col:'#ffe9a8'});burst(e.x,e.y+18,14,'#ffe9a8',180,0.55,-30,2)}
  else if(!atk?.unblockable){ // frontal hits clang off; guard posture falls
   const heavyHit=poiseDmg>=3||P.atkKind==='heavy'||P.atkKind==='plunge'
    ||atk?.weaponSkill;
   e.guard=(e.guard??100)-(heavyHit?30+poiseDmg*7:11+poiseDmg*3);
   e.guardT=0;e.hurt=0.12;sfx.clang();G.combatT=Math.max(G.combatT,2);
   burst(e.x+e.dir*20,e.y+20,12,'#ffe9a8',200,0.45,60,2);
   burst(e.x+e.dir*20,e.y+20,6,'#cfd6ff',140,0.35,90,2);
   if(e.guard>0){G.floaters.push({x:e.x,y:e.y-14,
     txt:G.lang==='fa'?'دفع شد':'BLOCKED',t:0,col:'#cfd6ff'});
    P.vx=-P.dir*130;G.hitstop=Math.max(G.hitstop,0.05);return}
   // guard break: shield drops, long punish window, this hit lands full
   e.guard=100;e.state='stagger';e.st=0;e.staggerDur=2.3;e.hitDone=false;
   toast(G.lang==='fa'?'نگهبان سپر شکست! حالا بزن!':'Guard broken! Punish him!');
   G.floaters.push({x:e.x,y:e.y-28,txt:G.lang==='fa'?'شکست گارد!':'GUARD BREAK!',
    t:0,col:'#ffe9a8'});sfx.parry();G.hitstop=Math.max(G.hitstop,0.13);
   addShake(0.5);burst(e.x,e.y+16,26,'#ffe9a8',220,0.8,-40,3)}}
 if(atk?.environmental)dmg=e.hp; // pit kill: exact, no giant floater
 else dmg=damageAfterResistance(dmg*dailyMul('damageMul'),'physical',e.type);
 if(atk&&atk.elementalDamage)dmg+=damageAfterResistance(atk.elementalDamage,atk.elementalType,e.type);
 let crit=false;if(!atk?.environmental&&rnd()<st.critChance){crit=true;dmg=Math.round(dmg*st.critMul)}
 dmg=Math.round(dmg);
 if(e.type==='boss'){ // audit4 #11: real impact coords — projectile stamp
  // (progression.resolveProjectileHit) or melee/skill atk.hitX/hitY;
  // player-pos fallback only when a caller truly has no coords.
  const proj=e._lastProjHit;e._lastProjHit=null;
  const r=resolveBossDamage(e,dmg,{x:atk?.hitX??proj?.x??(P.x+P.dir*34),
   y:atk?.hitY??proj?.y??(P.y+20)});
  dmg=r.damage;
  if(r.weakHit)G.floaters.push({x:e.x,y:e.y-30,txt:G.lang==='fa'?'نقطه ضعف!':'WEAK!',t:0,col:'#ffe9a8'});
  if(r.armorBroken)toast(G.lang==='fa'?'زره شکست! E — ضربهٔ نهایی':'Armor broken! E — finisher')}
 combatHit(e.type,P.atkKind||'hit');
 if(atk&&atk.statusBuildup)for(const[k,v]of Object.entries(atk.statusBuildup))applyStatus(e,k,v);
 if(atk?.riposte&&P.counterT>0){ // riposte (audit9 #11): x2.2, one hit
  dmg=Math.round(dmg*2.2);P.counterT=0;
  G.hitstop=Math.max(G.hitstop,0.12);addShake(0.5);haptic(22);
  G.floaters.push({x:e.x,y:e.y-26,
   txt:(G.lang==='fa'?'ضربهٔ پاسخ!':'RIPOSTE!'),t:0,col:'#ffe9a8'})}
 else if(P.counterT>0){dmg=Math.round(dmg*st.counterMul*dailyMul('counterMul'));P.counterT=0;
  G.floaters.push({x:e.x,y:e.y-26,txt:I18N[G.lang].counter,t:0,col:'#ffe9a8'})}
 e.hp-=dmg;e.hurt=0.18;e._poiseIdle=0;
 if(e.state!=='stagger'&&e.hp>0){e.poise=(e.poise??3)-poiseDmg;
  if(e.poise<=0){e.state='stagger';e.st=0;e.hitDone=false;
   applyStaggerResistance(e); // +1 maxPoise per stagger (cap +3)
   sfx.parry();G.hitstop=Math.max(G.hitstop,0.1);
   G.floaters.push({x:e.x,y:e.y-22,txt:I18N[G.lang].stagger,t:0,col:'#ffe9a8'});
   burst(e.x,e.y+6,18,'#ffe9a8',160,0.7,-40,2)}}sfx.hit();G.combatT=4;
 G.hitstop=Math.max(G.hitstop,hitstopForPoise(atk?.poise??poiseDmg));
 addShake(shakeForPoise(atk?.poise??poiseDmg));
 {const hx=atk?.hitX??e.x,hy=atk?.hitY??(e.y+20); // hit point, not centre
  burst(hx,hy,12,'#a02030',190,0.55,160,2,
   {dir:P.dir>0?-0.35:Math.PI+0.35,spread:1.25,streak:true});
  burst(hx,hy,5,'#ffffff',120,0.28,0,2)} // 2-frame white gouge
 if(G.S.dmgNumbers!==false)G.floaters.push({x:e.x,y:e.y-8,txt:(crit?'✦':'')+dmg,t:0,col:crit?'#ffe9a8':'#f2d38a'});
 if(e.type!=='boss'&&e.hp>0){ // knockback by weight (audit9 #22)
  const heavyHit=P.atkKind==='heavy'||P.atkKind==='plunge'||atk?.weaponSkill;
  const kb=(heavyHit?300:(atk?.poise??poiseDmg)>=2?185:95)*
   (e.type==='brute'||e.type==='shieldbearer'?0.35:1);
  e.vx=P.dir*kb;if(heavyHit&&e.type!=='brute'&&e.type!=='shieldbearer'){
   e.vy=Math.min(e.vy||0,-130);e._kbT=0.32}}
 // Phase transitions live ONLY in boss.js updateBoss (audit9 #30).
 if(e.hp<=0&&!e.dead){e.dead=true;sfx.kill();
  G.hitstop=Math.max(G.hitstop,0.10);addShake(0.45);haptic(16);
  burst(e.x,e.y+22,38,e.type==='boss'?'#e8c9ff':'#7d1f1f',215,1.05);
  burst(e.x,e.y+22,18,'#f2d38a',145,1.3,-60,2);
  // Kill beat (audit9 #23): soul motes home to the hero; clearing the
  // last nearby enemy earns a brief slow-mo (cooldown-gated).
  burst(e.x,e.y+20,8,'#f2d38a',150,0.85,-30,3,{home:true});
  if(e.type!=='boss'&&!(G.boss?.awake&&!G.boss.dead)&&
     !G.enemies.some(o=>o!==e&&!o.dead&&o.type!=='dummy'&&
       Math.abs(o.x-P.x)<520)&&G.time-(G._slowmoCD||-9)>4){
   G._slowmoCD=G.time;G.slowmo=0.25}
  // v8.3 (audit9 #53): soul variance ±20%, rare x5 bloom.
  const bloom=e.type!=='boss'&&rnd()<0.02;
  const gain=Math.round((e.souls||60)*st.soulsGainMul*dailyMul('soulsMul')*
   (0.8+rnd()*0.4)*(bloom?5:1));
  if(bloom)toast(G.lang==='fa'?'شکوفهٔ روح! ×۵':'SOUL BLOOM! x5');
  P.souls+=gain;sfx.soul();audioEvent('soul.gained');
  if(form==='angel'){const heal=Math.max(2,Math.round(e.maxhp*0.08));
    P.hp=clamp(P.hp+heal,0,P.maxhp);
    G.floaters.push({x:P.x,y:P.y-16,txt:'+'+heal,t:0,col:'#ffe9a8'})}
  // Loot: ONE roll path (v8.3 — the old code rolled ENEMY_LOOT and
  // then rollDrops, which includes the same table: double loot).
  const pr=G.progress;
  if(pr&&e.type!=='boss')for(const d of rollDrops(e.type,G.region).items)
    {const g=grantItem(pr,d.item,d.count,{overflowSouls:true});P.souls+=g.soulsDelta;
     questEvent({type:'collect',item:d.item,count:d.count});
     if(ITEMS[d.item])toast(ITEMS[d.item].name[G.lang]+' ×'+d.count)}
  if(pr)discoverCodexFor(pr,e.type==='boss'?'boss':'enemy',e.type==='boss'?e.id:e.type);
  combatKill(e.type,{boss:e.type==='boss'});
  questEvent({type:'kill',enemy:e.type});
  const so=$('souls');if(so){so.classList.remove('pop');void so.offsetWidth;so.classList.add('pop')}
  G.floaters.push({x:e.x,y:e.y-20,txt:'+'+gain,t:0,col:'#e8c877'});
  if(!G.firstKill){G.firstKill=true;toast(I18N[G.lang].firstBlood);
   if(pr)discoverCodexFor(pr,'lore','firstKill')}
  if(e.type==='boss'){P._victoryT=1.8;if(!e.arenaBoss)G.bossDead=true;$('bossbar')?.classList.add('hidden');
    if(pr&&e.id&&!e.arenaBoss&&!pr.bossesDead.includes(e.id)){pr.bossesDead.push(e.id);
      const soulItem=BOSS_SOUL_ITEM[e.id];
      if(soulItem&&ITEMS[soulItem]){const g=grantItem(pr,soulItem,1,{overflowSouls:true});P.souls+=g.soulsDelta;
        toast(ITEMS[soulItem].name[G.lang])}
      const ab=BOSS_ABILITY[e.id];
      if(ab&&!pr.abilities.includes(ab)){pr.abilities.push(ab);
        toast(ab==='holy-seal'?(G.lang==='fa'?'توان تازه: مهر مقدس':'New ability: Holy Seal')
          :(G.lang==='fa'?'توان تازه: گام سایه (V)':'New ability: Shadow Dash (V)'));
        G.ui.unlockCard?.(ab)}}
    if(e.id&&!e.arenaBoss)questEvent({type:'boss',boss:e.id});
    if(e.id)challengeEvent({type:'boss_killed',boss:e.id,region:G.region,
     replay:!!e.replay}); // audit4 #1 objective event
    toast(I18N[G.lang].gate);sfx.shrine();setMusicIntensity(0);addShake(0.7);
    checkAchievements();saveProgress({immediate:true})}
  else shiftMorality(MORALITY.killEnemy)}}
// E during a boss stagger window (audit3 #5): executeFinisher deals the
// damage; death/loot/quest flow still goes through hitEnemy's kill path.
export function tryFinisher(){const e=G.boss;
 if(!finisherAvailable(e,P.x))return false;
 const r=executeFinisher(e,P);if(!r.ok)return false;
 toast(G.lang==='fa'?'ضربهٔ نهایی!':'Finisher!');
 G.floaters.push({x:e.x,y:e.y-16,txt:'-'+r.damage,t:0,col:'#ffe9a8'});
 if(r.killed&&!e.dead){e.hp=1;hitEnemy(e,9999,0)}
 return true}
export const comboLength=()=>stats().attacks.combo.length;
export function atkDef(){ // snapshot wins mid-swing (audit9 #25)
 if(P.atkT!==undefined&&P._atkDef)return P._atkDef;
 const a=stats().attacks,sm=stanceMul();
 const raw=P.atkKind==='heavy'?a.heavy:P.atkKind==='air'?a.air:
  P.atkKind==='plunge'?a.plunge:a.combo[P.combo%a.combo.length];
 return{ant:raw.startup,act:raw.active,rec:raw.recovery*sm.recMul,
  dmg:raw.damage*sm.dmgMul,
  lunge:raw.lunge,poise:raw.poise,range:raw.range,stamina:raw.stamina,
  elementalDamage:raw.elementalDamage,elementalType:raw.elementalType,
  statusBuildup:raw.statusBuildup,cancel:raw.cancel,
  kind:P.atkKind,combo:P.combo}}
// Soft lock-on: nearest foe in reach turns the hero unless the player
// is deliberately holding the opposite direction.
function softLock(range=150){if(Math.abs(moveAxis())>0.55)return null;
 let best=null,bd=range;
 for(const e of[...G.enemies,G.boss]){if(!e||e.dead||e.type==='dummy')continue;
  const d=Math.abs(e.x-P.x);
  if(d<bd&&Math.abs((e.y+20)-(P.y+22))<86){bd=d;best=e}}
 if(best&&Math.abs(best.x-P.x)>14)P.dir=Math.sign(best.x-P.x);
 return best}
export function startAttack(i,kind='combo'){P.combo=i;P.atkKind=kind;
 P.atkT=0;P.atkBuf=0;P.comboT=0;P._atkDef=null;
 const def=atkDef();
 // Riposte (audit9 #11): parry window turns the next ground swing
 // into an auto-facing lunge; x2.2 lands in hitEnemy on first hit.
 if(P.counterT>0&&P.onG&&kind!=='plunge'){def.riposte=true;
  softLock(190);def.lunge=Math.max(def.lunge,250);
  burst(P.x+P.dir*18,P.y+22,10,'#ffe9a8',170,0.4,0,2,
   {dir:P.dir>0?0:Math.PI,spread:0.7,streak:true})}
 else if(kind!=='plunge')softLock();
 P._atkDef=def; // frozen for the whole swing: swap cannot morph it
 P.st-=def.stamina||13;P.hitSet.clear();
 (kind==='heavy'?sfx.swing2:i===1?sfx.swing2:sfx.swing)()}
export function swingHitbox(a){ // blade arc: range + facing + vertical band
 const range=a.range||78;let connected=false;
 [...G.enemies,G.boss].forEach(e=>{if(!e||e.dead||P.hitSet.has(e))return;
  const dx=(e.x-P.x)*P.dir,dy=(e.y+20)-(P.y+22);
  const bossPad=e.type==='boss'?34:e.type==='brute'?16:8;
  if(dx>-14-bossPad&&dx<range+bossPad&&Math.abs(dy)<(P.atkKind==='plunge'?86:62)){
   if(segmentBlocked(P.x,P.y+20,e.x,e.y+20))return; // melee LOS #30
   P.hitSet.add(e);connected=true;hitEnemy(e,a.dmg,a.poise||1,
    {...a,hitX:P.x+P.dir*Math.min(range,Math.abs(e.x-P.x)),hitY:P.y+20})}});
 // Pogo (audit9 #24): an air hit bounces and refunds the air dash.
 if(connected&&!P.onG&&P.atkKind==='air'){P.vy=POGO_VY;P.jumpCut=false;
  P.airDashes=0;burst(P.x,P.y+42,8,'#d7e2f0',110,0.4,60,2,
   {dir:Math.PI/2,spread:1.4})}
 return connected}
export function updatePlayer(dt){
 // Pit return (physics teleports hero up to safeX): ignore horizontal
 // input briefly so holding toward the gap cannot re-drop him in a loop.
 if(P._prevY!==undefined&&P._prevY-P.y>110&&P.y<230)P._pitT=0.5;
 P._prevY=P.y; if(P._pitT>0)P._pitT-=dt;
 P._atkHeld=actHeld('attack')?(P._atkHeld||0)+dt:0;
 for(const k of['_stFlash','_goldFlash','_pitFlash','_staggerT',
   '_parryT','_victoryT','_wallJumpT','_turnT','_runStartT','_runStopT',
   '_landHeavyT'])
   P[k]=Math.max(0,(P[k]||0)-dt);
 for(const k of['ifr','hurt','landT','rollCD','comboT','atkBuf','rollBuf','healBuf','intBuf','counterT','skillCD','skillBuf','stanceBuf'])
   P[k]=Math.max(0,(P[k]||0)-dt);
 if(P.stanceBuf>0){P.stanceBuf=0;toggleStance()}
 tickFlurry(dt);deflectProjectiles();
 P.coyote=P.onG?T.coyote:Math.max(0,P.coyote-dt);
 if(P.dashBuf>0){P.dashBuf=Math.max(0,P.dashBuf-dt);
  const ax0=moveAxis();
  if(startDash(P,Math.abs(ax0)>0.08?Math.sign(ax0):P.dir,G.progress)){
   P.dashBuf=0;P._atkDef=null;sfx.roll();
   burst(P.x,P.y+24,16,P._dashBase?'#cfe4ff':'#a678ff',150,0.45,0,2)}
  else if(P.dashBuf<=0.02&&P.st<10)denyStamina()}
 const dashing=tickShadowDash(P,dt);
 P.jbuf=Math.max(0,P.jbuf-dt);
 publishDailyState();
 {const st=stats();P.st=clamp(P.st+(P.onG?st.staminaRegen:st.staminaRegen*0.5)*
   dailyMul('staminaRegenMul')*dt,0,P.maxSt); // frostbite
  P.posture=clamp(P.posture+22*dt,0,100);tickStatus(P,dt,true)}
 if(P.dead){P.deadT+=dt;P.vx=damp(P.vx,0,10,dt);collide(P,dt);return}
 const ax=dashing?0:P._pitT>0&&!P.onG?0:moveAxis();
 if(P._staggerT>0){P.vx=damp(P.vx,0,9,dt);P.block=0} // guard broken
 else if(P.healT>0){P.healT-=dt;P.vx=damp(P.vx,0,12,dt);
   if(rnd()<.5)burst(P.x+(rnd()-.5)*26,P.y+40,1,'#ffd98a',18,0.55,-70,2);
   if(P.healT<=0){P.hp=clamp(P.hp+stats().flaskHeal,0,P.maxhp);toast(I18N[G.lang].healed)}}
 else if(dashing){if(rnd()<.8)burst(P.x-P.dir*10,P.y+24,2,'#a678ff',60,0.35,0,2)}
 else if(P.rollT!==undefined){P.rollT+=dt;const p=Math.min(1,P.rollT/T.rollTime);
   const ease=1-(1-p)*(1-p);
   P.vx=P.dir*(T.rollV0+(T.rollV1-T.rollV0)*ease);
   if(rnd()<.7)burst(P.x,P.y+40,1,'#c9d4e6',45,0.4,70,2);
   if(p>=1){P.rollT=undefined;P.rollCD=0.08}}
 else{
  const atk=P.atkT!==undefined?atkDef():null;
  const rollCost=Math.ceil(stats().rollCost*dailyMul('rollCostMul')); // heavy_air
  const doRoll=()=>{P.st-=rollCost;P.rollBuf=0;P.atkT=undefined;
    P._atkDef=null;P.rollT=0;P._pd=false;
    if(Math.abs(ax)>0.08)P.dir=Math.sign(ax);
    P.ifr=Math.max(P.ifr,0.26);sfx.roll();
    burst(P.x,P.y+40,9,'#aebfd6',90,0.45,90)};
  // Roll-cancel from cancel.at (audit9 #8/#13), not just full recovery.
  if(P.rollBuf>0&&P.rollCD===0&&
     (!atk||cancelReady(atk,P.atkT,'roll'))){
    if(P.st>=rollCost)doRoll();else denyStamina()}
  else if(atk){P.atkT+=dt;const a=atk;
    // Cancel consumer: buffered combo/skill/block fire at cancel.at.
    if(cancelReady(a,P.atkT,'combo')&&P.atkBuf>0&&P.atkKind==='combo'){
      const nx=nextComboIndex(P.combo,comboLength());
      const cost=stats().attacks.combo[nx].stamina;
      if(P.st>=cost){startAttack(nx)}
      else{denyStamina();P.atkBuf=0}}
    else if(P.skillBuf>0&&cancelReady(a,P.atkT,'skill'))tryWeaponSkill();
    else if(actHeld('block')&&P.onG&&cancelReady(a,P.atkT,'block')){
      P.atkT=undefined;P._atkDef=null;P.block=1;P.blockT=0}
    else{
    if(P.atkT<a.ant)P.vx=damp(P.vx,P.dir*a.lunge*0.35,16,dt);
    else if(P.atkT<a.ant+a.act){let lunge=a.lunge;
      for(const e of[...G.enemies,G.boss]){if(!e||e.dead)continue;
       const d=(e.x-P.x)*P.dir;if(d>0&&d<110)lunge=Math.min(lunge,Math.max(0,(d-36)*5))}
      P.vx=damp(P.vx,P.dir*lunge,26,dt);
      if(P.atkKind==='plunge')P.vy=880;
      else if(!P.onG)P.vy=Math.min(P.vy,60);swingHitbox(a);
      if(P.atkKind==='plunge'&&P.onG){P.atkT=a.ant+a.act;
        addShake(0.35);sfx.land(groundSurface());burst(P.x,P.y+42,16,'#d7e2f0',160,0.5,120)}}
    else P.vx=damp(P.vx,ax*stats().moveSpeed*0.35,P.onG?9:3,dt);
    if(P.atkT!==undefined&&P.atkT>=a.ant+a.act+a.rec){P.atkT=undefined;
      P._atkDef=null;
      if(P.atkBuf>0&&P.atkKind==='combo'){
        const nx=nextComboIndex(P.combo,comboLength());
        if(P.st>=stats().attacks.combo[nx].stamina)startAttack(nx);
        else denyStamina()}
      else if(P._atkHeld>0.34&&P.st>=24&&P.onG&&P.atkKind!=='heavy')
        startAttack(2,'heavy');
      else P.comboT=0.35}}}
  else{
   P.block=actHeld('block')&&P.onG&&P.st>2?1:0;
   if(P.block){P.blockT+=dt;P.st=clamp(P.st-7*dt,0,100)}
   else P.blockT=0;
   // Instant attack on press (charge-on-release felt stiff); heavy is
   // down+attack, or keep holding through a swing to chain a heavy.
   if(P.skillBuf>0&&!P.block){tryWeaponSkill()}
   else if(P.atkBuf>0&&!P.block){
     const a=stats().attacks;
     const want=!P.onG?(downStrong()?a.plunge:a.air)
       :downStrong()?a.heavy
       :a.combo[P.comboT>0?nextComboIndex(P.combo,a.combo.length):0];
     if(P.st<want.stamina){denyStamina();P.atkBuf=0}
     else if(!P.onG&&downStrong())startAttack(2,'plunge');
     else if(!P.onG)startAttack(0,'air');
     else if(downStrong())startAttack(2,'heavy');
     else startAttack(P.comboT>0?nextComboIndex(P.combo,a.combo.length):0)}
   else if(P.healBuf>0&&P.onG){P.healBuf=0;P.block=0;
     if(P.flasks>0&&P.hp<P.maxhp){P.flasks--;P.healT=0.75;sfx.heal();flaskUsed();
     if(G.progress)discoverCodexFor(G.progress,'lore','flask')}
     else if(P.flasks<=0)toast(I18N[G.lang].noFlask)}
   else if(Math.abs(ax)>0.08){
     const turning=Math.sign(ax)!==Math.sign(P.vx)&&Math.abs(P.vx)>30;
     const rate=P.onG?(turning?26:17):7.5; // snappier start (audit9 #4)
     P.vx=damp(P.vx,ax*stats().moveSpeed*(P.block?0.35:1),rate,dt);
     if(!P.block&&Math.abs(ax)>0.2)P.dir=Math.sign(ax)}
   else P.vx=damp(P.vx,0,P.onG?9:2.4,dt)}} // lower ground friction (#4)
 const wallSliding=!P.onG&&P.wall!==0&&Math.sign(ax)===P.wall&&P.vy>0;
 if(wallSliding){P.vy=Math.min(P.vy,150);P.dir=-P.wall;
  if(rnd()<.5)burst(P.x+P.wall*10,P.y+30,1,'#d7e2f0',35,0.35,80)}
 if(P.jbuf>0&&wallSliding){P._wallJumpT=0.28;
  P.vy=T.jumpV*0.94;P.vx=-P.wall*300;P.dir=-P.wall;
  P.jbuf=0;P.jumpCut=false;sfx.jump()}
 else if(P.jbuf>0&&P.coyote>0&&P.rollT===undefined&&P.healT<=0){
  if(P._dashBase){P.dashT=undefined;P._dashProfile=null;
   P.vx=clamp(P.vx,-T.run,T.run)} // base dash cannot extend jumps
  P.vy=T.jumpV;P.jbuf=0;P.coyote=0;P.jumpCut=false;sfx.jump();
  burst(P.x,P.y+42,7,'#d7e2f0',80,0.4,120)}
 if(!actHeld('jump')&&!P.jumpCut&&P.vy<-260){P.vy*=T.jumpCut;P.jumpCut=true}
 const wasG=P.onG,fallV=P.vy;collide(P,dt);
 if(P.onG&&!P.dead){ // only record pit-respawn points safely inland:
   // at a ledge edge (x past plat end) the pit return dropped the hero
   // straight back into the pit forever (Martin's character crash).
   const feet=P.y+42;
   for(const p of plats){if(p[4]&&Math.abs(p[1]-feet)<3&&
     P.x>p[0]+44&&P.x<p[0]+p[2]-44){P.safeX=P.x;break}}}
 if(!wasG&&P.onG){P.landT=0.16;P.landV=fallV;
  if(fallV>560)P._landHeavyT=0.45;if(fallV>390){sfx.land(groundSurface());
   burst(P.x,P.y+42,12,'#d7e2f0',115,0.5,150);if(fallV>560)addShake(0.18)}}
 P.x=clamp(P.x,24,WORLD-24);
 /* v9 anim-state transitions: run start/stop + turn (selection only) */
 {const pv=P._animPrev||(P._animPrev={vx:0,dir:P.dir});
  const sp=Math.abs(P.vx),psp=Math.abs(pv.vx);
  if(P.onG&&P.rollT===undefined&&P.atkT===undefined){
   if(pv.dir!==P.dir&&psp>80)P._turnT=0.22;
   else if(psp<40&&sp>=40&&Math.abs(ax)>0.2)P._runStartT=0.26;
   else if(psp>170&&sp<60&&Math.abs(ax)<=0.2)P._runStopT=0.3}
  pv.vx=P.vx;pv.dir=P.dir}
 /* run cycle distance-driven; footstep on contact poses */
 if(P.onG&&Math.abs(P.vx)>40){const prev=P.runPh;
  P.runPh+=Math.abs(P.vx)*dt/118;
  if(Math.floor(P.runPh*2)!==Math.floor(prev*2)){sfx.step(groundSurface());
    burst(P.x-P.dir*8,P.y+41,2,'#d7e2f0',40,0.3,90)}}
 shrines.forEach(s=>{if(Math.abs(P.x-s.x)<34&&P.onG){
  if(!s.lit||P.spawn!==s.x){s.lit=true;P.spawn=s.x;P.spawnRegion=G.region;
   if(G.progress&&!G.progress.shrinesLit.includes(s.id))G.progress.shrinesLit.push(s.id);P.hp=P.maxhp;
   P.flasks=Math.max(1,P.maxFlasks+dailyEffects().flaskDelta); // silent_bells
   toast(I18N[G.lang].shrine);sfx.shrine();
   questEvent({type:'shrine',region:G.region});checkAchievements();saveProgress({immediate:true});
   burst(s.x,GY-60,26,'#f2d38a',115,1.1,-60,2)}}});
 if(G.wounded&&!G.wounded.done&&Math.abs(P.x-G.wounded.x)<44&&P.intBuf>0){
  P.intBuf=0;G.state='choice';G.ui.show('choice')}
 if(G.boss&&!G.boss.awake&&G.boss.arena&&P.x>G.boss.arena[0]+40){
  G.boss.awake=true;G.boss.state='idle';
  toast(G.boss.name?G.boss.name[G.lang]:I18N[G.lang].bossWake);
  sfx.boss(G.boss.id);addShake(0.6);setMusicIntensity(2);
  G.ui.showBossBar?.(G.boss)}
 // region exit / gate handled by world transitions in loop.js
}
/* enemy FSM: idle -> windup (telegraph) -> active -> recover (punish window) */

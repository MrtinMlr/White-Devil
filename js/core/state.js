// Central mutable game state (G) + player body + persisted settings.
// Modules import { G, P } and mutate fields; no module owns a private copy.
export const G={
 state:'menu',time:0,trauma:0,hitstop:0,cam:{x:0,y:0},firstKill:false,
 particles:[],projectiles:[],floaters:[],snow:[],
 enemies:[],boss:null,wounded:null,bossDead:false,combatT:0,
 lang:localStorage.getItem('wd-lang')||'fa',
 keys:{},touchK:{},pressed:{},stickX:0,stickJump:false,
 S:Object.assign({music:65,sfx:85,shake:true,parts:2,touch:'auto',qual:1},
   JSON.parse(localStorage.getItem('wd-set')||'{}')),
 ui:{show:()=>{}}, // wired by ui/menu.js via main.js (avoids import cycles)
};
export const P={x:170,y:276,vx:0,vy:0,dir:1,hp:100,maxhp:100,st:100,mor:0,souls:0,flasks:3,
 onG:false,coyote:0,jbuf:0,atkBuf:0,rollBuf:0,healBuf:0,intBuf:0,atkT:undefined,combo:0,comboT:0,
 rollT:undefined,rollCD:0,ifr:0,hurt:0,anim:0,runPh:0,stepSide:0,spawn:170,
 dead:0,deadT:0,block:0,blockT:0,healT:0,landT:0,landV:0,jumpCut:false,hitSet:new Set()};

// Central mutable game state (G) + player body + persisted settings.
function loadSettings(){const d={music:65,sfx:85,shake:true,parts:2,
 touch:'auto',qual:1,btnSize:100,btnOp:92};
 try{const s=JSON.parse(localStorage.getItem('wd-set')||'{}');
  if(s&&typeof s==='object')for(const k in d)if(typeof s[k]===typeof d[k])d[k]=s[k];
 }catch(e){/* corrupt settings: defaults, never crash boot */}
 d.btnSize=Math.min(130,Math.max(70,+d.btnSize||100));
 d.btnOp=Math.min(100,Math.max(40,+d.btnOp||92));return d}
export const G={
 state:'menu',time:0,playTime:0,deaths:0,trauma:0,hitstop:0,cam:{x:0,y:0},
 firstKill:false,particles:[],projectiles:[],floaters:[],snow:[],
 enemies:[],boss:null,wounded:null,bossDead:false,combatT:0,
 lang:localStorage.getItem('wd-lang')||'fa',
 keys:{},touchK:{},pressed:{},stickX:0,stickY:0,stickJump:false,
 S:loadSettings(),ui:{show:()=>{}},
};
export const P={x:170,y:276,vx:0,vy:0,dir:1,hp:100,maxhp:100,st:100,mor:0,
 souls:0,flasks:3,onG:false,wall:0,coyote:0,jbuf:0,atkBuf:0,rollBuf:0,
 healBuf:0,intBuf:0,atkT:undefined,combo:0,comboT:0,chargeT:undefined,
 counterT:0,rollT:undefined,rollCD:0,ifr:0,hurt:0,anim:0,runPh:0,stepSide:0,
 spawn:170,safeX:170,dead:0,deadT:0,block:0,blockT:0,healT:0,landT:0,landV:0,
 jumpCut:false,hitSet:new Set()};

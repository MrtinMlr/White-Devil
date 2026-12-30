import { G,P } from '../core/state.js';
import { setMusicIntensity } from '../audio.js';
// Level layout, tuning constants, enemy placement, reset.
export const WORLD=5600,GY=318;
export const plats=[[0,GY,980],[1060,GY,760],[1900,GY,880],[2860,GY,820],[3760,GY,760],[4600,GY,1000],
 [420,258,150],[680,214,140],[1240,254,160],[1520,210,150],[2140,252,170],[2440,208,150],
 [3060,250,170],[3360,206,150],[3980,252,160],[4280,210,150]];
export const shrines=[{x:250,lit:false},{x:2920,lit:false},{x:4660,lit:false}];
export const T={run:262,accelG:4200,fricG:3800,turnG:5600,accelA:2600,fricA:900,
 grav:1900,fallMul:1.65,apexMul:0.55,maxFall:980,jumpV:-692,jumpCut:0.45,
 coyote:0.10,buffer:0.10,rollTime:0.32,rollV0:472,rollV1:302,
 atk:[{ant:0.060,act:0.090,rec:0.140,dmg:15,lunge:150},
      {ant:0.060,act:0.090,rec:0.150,dmg:17,lunge:172},
      {ant:0.075,act:0.100,rec:0.240,dmg:25,lunge:212}]};
export function mkEnemies(){G.enemies=[
 {type:'husk',x:820,y:GY-40,vx:0,vy:0,hp:46,maxhp:46,dir:-1,t:0,state:'idle',st:0,cd:0,hurt:0,home:820,dead:false,hitDone:false},
 {type:'husk',x:1420,y:GY-40,vx:0,vy:0,hp:46,maxhp:46,dir:1,t:0,state:'idle',st:0,cd:0,hurt:0,home:1420,dead:false,hitDone:false},
 {type:'cult',x:2320,y:GY-40,vx:0,vy:0,hp:36,maxhp:36,dir:-1,t:0,state:'idle',st:0,cd:1,hurt:0,home:2320,dead:false,hitDone:false},
 {type:'husk',x:3260,y:GY-40,vx:0,vy:0,hp:62,maxhp:62,dir:-1,t:0,state:'idle',st:0,cd:0,hurt:0,home:3260,dead:false,hitDone:false},
 {type:'cult',x:3920,y:GY-40,vx:0,vy:0,hp:36,maxhp:36,dir:-1,t:0,state:'idle',st:0,cd:1,hurt:0,home:3920,dead:false,hitDone:false},
 {type:'husk',x:4180,y:GY-40,vx:0,vy:0,hp:62,maxhp:62,dir:1,t:0,state:'idle',st:0,cd:0,hurt:0,home:4180,dead:false,hitDone:false}];
 G.boss={type:'boss',x:5120,y:GY-58,vx:0,vy:0,hp:360,maxhp:360,dir:-1,t:0,state:'sleep',st:0,cd:0,
  hurt:0,awake:false,phase:1,dead:false,hitDone:false,roared:false};
 G.wounded={x:2040,done:false};G.bossDead=false;G.projectiles=[];G.firstKill=false}
export function reset(full){P.x=P.spawn=170;P.y=GY-42;P.vx=P.vy=0;P.hp=P.maxhp;P.st=100;P.flasks=3;
 if(full){P.mor=0;P.souls=0}
 P.atkT=undefined;P.rollT=undefined;P.hurt=P.dead=P.block=P.healT=0;P.ifr=0;
 shrines.forEach(s=>s.lit=false);mkEnemies();G.cam.x=0;G.cam.y=0;
 G.particles=[];G.floaters=[];G.trauma=0;G.hitstop=0;setMusicIntensity(0)}

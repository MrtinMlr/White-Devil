import { G,P } from '../core/state.js';
import { setMusicIntensity } from '../audio.js';
// Level layout, tuning, enemy placement, reset.
// plats: [x,y,w,h,solid] — ground solid (sides/ceiling), ledges one-way.
export const WORLD=5600,GY=318;
export const plats=[[0,GY,980,120,1],[1060,GY,760,120,1],[1900,GY,880,120,1],
 [2860,GY,820,120,1],[3760,GY,760,120,1],[4600,GY,1000,120,1],
 [420,258,150,12,0],[680,214,140,12,0],[1240,254,160,12,0],[1520,210,150,12,0],
 [2140,252,170,12,0],[2440,208,150,12,0],[3060,250,170,12,0],[3360,206,150,12,0],
 [3980,252,160,12,0],[4280,210,150,12,0]];
export const shrines=[{x:250,lit:false},{x:2920,lit:false},{x:4660,lit:false}];
export const T={run:262,accelG:4200,fricG:3800,turnG:5600,accelA:2600,fricA:900,
 grav:1900,fallMul:1.65,apexMul:0.55,maxFall:980,jumpV:-692,jumpCut:0.45,
 coyote:0.10,buffer:0.12,rollTime:0.32,rollV0:472,rollV1:302,
 atk:[{ant:0.060,act:0.090,rec:0.140,dmg:15,lunge:150,poise:1},
      {ant:0.060,act:0.090,rec:0.150,dmg:17,lunge:172,poise:1},
      {ant:0.075,act:0.100,rec:0.240,dmg:25,lunge:212,poise:2}],
 heavy:{ant:0.16,act:0.12,rec:0.34,dmg:40,lunge:250,poise:4},
 air:{ant:0.05,act:0.10,rec:0.16,dmg:16,lunge:130,poise:1},
 plunge:{ant:0.06,act:0.30,rec:0.22,dmg:30,lunge:0,poise:3}};
const mk=(type,x,hp,poise,dir=1)=>({type,x,y:GY-(type==='brute'?50:40),vx:0,vy:0,
 hp,maxhp:hp,poise,maxPoise:poise,dir,t:Math.random()*9,state:'idle',st:0,
 cd:0,hurt:0,home:x,dead:false,hitDone:false,alert:0});
export function mkEnemies(){G.enemies=[
 mk('husk',820,46,3,-1),mk('husk',1420,46,3),mk('cult',2320,36,2,-1),
 mk('wraith',2620,34,2,-1),mk('husk',3260,62,3,-1),mk('brute',3560,130,9,-1),
 mk('cult',3920,36,2,-1),mk('husk',4180,62,3),mk('wraith',4420,40,2,-1)];
 G.enemies.forEach(e=>{if(e.type==='cult')e.cd=1;
  if(e.type==='wraith')e.y=GY-120});
 G.boss={type:'boss',x:5120,y:GY-58,vx:0,vy:0,hp:360,maxhp:360,poise:12,
  maxPoise:12,dir:-1,t:0,state:'sleep',st:0,cd:0,hurt:0,awake:false,phase:1,
  dead:false,hitDone:false,roared:false,home:5120};
 G.wounded={x:2040,done:false};G.bossDead=false;G.projectiles=[];
 G.firstKill=false}
export function reset(full){P.x=P.spawn=P.safeX=170;P.y=GY-42;P.vx=P.vy=0;
 P.hp=P.maxhp;P.st=100;P.flasks=3;
 if(full){P.mor=0;P.souls=0;G.deaths=0;G.playTime=0}
 P.atkT=undefined;P.rollT=undefined;P.chargeT=undefined;P.counterT=0;
 P.hurt=P.dead=P.block=P.healT=0;P.ifr=0;
 shrines.forEach(s=>s.lit=false);mkEnemies();G.cam.x=0;G.cam.y=0;
 G.particles=[];G.floaters=[];G.trauma=0;G.hitstop=0;setMusicIntensity(0)}

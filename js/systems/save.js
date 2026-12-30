import { G,P } from '../core/state.js';
import { shrines } from '../world/level.js';
// Versioned, validated, backed-up saves (v5 audit fix). Corrupt data can
// never block Continue: main -> backup -> null, all fields clamped.
const KEY='wd-save',BAK='wd-save-bak',VER=2;
const num=(v,d,lo,hi)=>Number.isFinite(+v)?Math.min(hi,Math.max(lo,+v)):d;
export function validateSave(raw){let s=raw;
 if(typeof s==='string'){try{s=JSON.parse(s)}catch(e){return null}}
 if(!s||typeof s!=='object'||Array.isArray(s))return null;
 return {ver:VER,spawn:num(s.spawn,170,24,5560),mor:num(s.mor,0,-100,100),
  souls:Math.round(num(s.souls,0,0,999999)),choice:!!s.choice,
  hp:num(s.hp,100,1,100),flasks:Math.round(num(s.flasks,3,0,3)),
  shrines:Array.isArray(s.shrines)?s.shrines.slice(0,8).map(Boolean):[],
  dead:Array.isArray(s.dead)?s.dead.slice(0,32).filter(n=>Number.isFinite(+n)).map(Number):[],
  bossDead:!!s.bossDead,firstKill:!!s.firstKill,
  deaths:Math.round(num(s.deaths,0,0,9999)),time:num(s.time,0,0,1e7)}}
function readKey(k){try{return validateSave(localStorage.getItem(k))}catch(e){return null}}
export function loadSave(){return readKey(KEY)||readKey(BAK)}
export function hasSave(){return!!loadSave()}
export function saveProgress(){try{
 const data=JSON.stringify({ver:VER,spawn:P.spawn,mor:P.mor,souls:P.souls,
  choice:G.wounded?G.wounded.done:false,hp:Math.max(1,P.hp),flasks:P.flasks,
  shrines:shrines.map(s=>s.lit),
  dead:G.enemies.map((e,i)=>e.dead?i:-1).filter(i=>i>=0),
  bossDead:!!G.bossDead,firstKill:!!G.firstKill,deaths:G.deaths||0,time:G.playTime||0});
 const prev=localStorage.getItem(KEY);
 if(prev&&validateSave(prev))localStorage.setItem(BAK,prev); // keep last good
 localStorage.setItem(KEY,data)}catch(e){/* storage full/blocked: play on */}}
export function clearSave(){try{localStorage.removeItem(KEY);
 localStorage.removeItem(BAK)}catch(e){}}
export const saveSettings=()=>{try{localStorage.setItem('wd-set',
 JSON.stringify(G.S))}catch(e){}};

import { G, P } from './core/state.js';

/* ---------------- audio: adaptive dark synth (game-audio-engineer) ----------------
   intensity 0 explore / 1 combat / 2 boss, smooth layer crossfades,
   randomized SFX (never identical twice).
   v7.2 noise/jump/cut root causes fixed:
   - constant hiss: wind loop gain .045 on a hot pink-noise buffer
     (peaks ~1.0) + drone sum ~.30 + reverb return .55 with sends >1.
     Buffer normalized, wind/drone/verb gains staged down, sends capped.
   - volume jumps: scheduler stacked every missed pad at `now` after a
     lag/background tab; setTargetAtTime re-anchored every 250ms/frame so
     layer fades never settled; sfx-triggered drums/bells routed to the
     MUSIC bus (music slider moved combat sounds); shrine stacked an
     extra pad. All fixed below.
   - cuts/clicks: 5ms exponential attacks, no voice limit (node pile-up
     under hit spam), music kept running (throttled) in background tabs.
     Voice budget + per-sfx rate limit + click-free envelopes + suspend
     on hidden. Master: gentle glue comp -> limiter ceiling. */
export const AudioSys=(()=>{
let AC,master,musicG,sfxG,verbIn,noiseW,noiseP,started=false,intensity=0,combatG,bossG;
let angelG,humanG,devilG,moralityOverride=null,spatialCtx=null;
let nextChord=0,chordI=0,nextBell=4,nextDrum=3,nextStrings=14,regionRoot=146.83,regionMode='minor';
let nextChoir=6,nextDevil=5;
// Morality music layers (v7.1): angel = high choir + bright bells,
// human = the existing pad/bell/strings, devil = detuned low drone +
// tritone tolls. Mix is a pure function of morality (-100 devil..+100 angel).
const clampN=(v,a,b)=>v<a?a:v>b?b:v;
function moralityMix(mor){
  const m=clampN(Number.isFinite(+mor)?+mor:0,-100,100);
  const angel=clampN((m-8)/72,0,1), devil=clampN((-m-8)/72,0,1);
  const human=clampN(1-Math.max(angel,devil)*0.78,0.18,1);
  return {angel,devil,human,morality:m}}
// Spatial audio (v7.1): pan by horizontal offset from the hero, volume by
// distance. Pure + exported so enemy/boss call sites (and tests) can use it.
function spatialize(x,y,range=760){
  const dx=(+x||0)-P.x, dy=((+y||0)-(P.y+21))*0.6;
  const dist=Math.hypot(dx,dy);
  const vol=dist>=range?0:Math.pow(1-dist/range,1.35);
  return {pan:clampN(dx/430,-0.85,0.85),vol,dist}} // no floor: distant = silent
const R=(a,b)=>a+Math.random()*(b-a),jit=(f,c=0.04)=>f*R(1-c,1+c);
function makeNoise(pink){const n=AC.sampleRate*2,b=AC.createBuffer(1,n,AC.sampleRate),
  d=b.getChannelData(0);let l=0;
  for(let i=0;i<n;i++){const w=Math.random()*2-1;
    if(pink){l=(l+0.02*w)/1.02;d[i]=l*2.1}else d[i]=w*0.8}return b} // normalized: pink peaks ~0.65, was ~1.0+
function impulse(dur,decay){const n=AC.sampleRate*dur,b=AC.createBuffer(2,n,AC.sampleRate);
  for(let c=0;c<2;c++){const d=b.getChannelData(c);
    for(let i=0;i<n;i++)d[i]=(Math.random()*2-1)*Math.pow(1-i/n,decay)}return b}
let voices=0;const VOICE_CAP=56;
function initAudio(vol={}){if(AC){if(AC.state==='suspended')AC.resume().catch(()=>{});
    if(vol.music!==undefined||vol.sfx!==undefined)
      setVolumes(vol.music??0.65,vol.sfx??0.85);return}
  AC=new (window.AudioContext||window.webkitAudioContext)({latencyHint:'interactive'});
  // master chain: glue compressor -> limiter ceiling -> destination.
  // Nothing downstream can clip or jump past -1.5dB.
  const limiter=AC.createDynamicsCompressor();
  limiter.threshold.value=-1.5;limiter.knee.value=0;limiter.ratio.value=20;
  limiter.attack.value=0.001;limiter.release.value=0.12;
  limiter.connect(AC.destination);
  const comp=AC.createDynamicsCompressor();
  comp.threshold.value=-18;comp.knee.value=18;comp.ratio.value=4;
  comp.attack.value=0.004;comp.release.value=0.28;comp.connect(limiter);
  master=AC.createGain();master.gain.value=0.92;master.connect(comp);
  musicG=AC.createGain();musicG.connect(master);
  combatG=AC.createGain();combatG.gain.value=0;combatG.connect(musicG);
  bossG=AC.createGain();bossG.gain.value=0;bossG.connect(musicG);
  angelG=AC.createGain();angelG.gain.value=0;angelG.connect(musicG);
  humanG=AC.createGain();humanG.gain.value=1;humanG.connect(musicG);
  devilG=AC.createGain();devilG.gain.value=0;devilG.connect(musicG);
  sfxG=AC.createGain();sfxG.connect(master);
  const verb=AC.createConvolver();verb.buffer=impulse(4.2,2.8);
  const vg=AC.createGain();vg.gain.value=0.30;verb.connect(vg);vg.connect(master);
  verbIn=AC.createGain();verbIn.connect(verb);
  noiseW=makeNoise(false);noiseP=makeNoise(true);
  setVolumes(vol.music??0.65,vol.sfx??0.85);
  // background tab: suspend instead of throttled-interval catch-up bursts
  document.addEventListener('visibilitychange',()=>{
    if(!AC)return;
    if(document.hidden)AC.suspend().catch(()=>{});
    else if(started)AC.resume().catch(()=>{})})}
function setVolumes(m,s){if(!AC)return;const t=AC.currentTime;
  const mm=clampN(m,0,1)*0.5,ss=clampN(s,0,1)*0.8; // headroom staging
  musicG.gain.cancelScheduledValues(t);
  musicG.gain.setTargetAtTime(mm,t,0.08);
  sfxG.gain.cancelScheduledValues(t);
  sfxG.gain.setTargetAtTime(ss,t,0.08)}
let lastCombat=-1,lastBoss=-1;
function setMusicIntensity(v){intensity=v;if(!AC)return;const t=AC.currentTime;
  // only re-anchor on change: callers invoke this every frame while
  // combatT ticks, and re-anchoring setTargetAtTime stalls the fade
  const c=v>=1?0.85:0,b=v>=2?0.95:0;
  if(c!==lastCombat){lastCombat=c;combatG.gain.setTargetAtTime(c,t,1.2)}
  if(b!==lastBoss){lastBoss=b;bossG.gain.setTargetAtTime(b,t,1.6)}}
function route(g,bus,send,pan){
  // Spatial context (set synchronously by playSpatial around an sfx call):
  // insert a distance gain and offset the pan toward the source.
  let head=g;
  if(spatialCtx&&bus!=='music'&&bus!=='combat'&&bus!=='boss'){
    const vg=AC.createGain();vg.gain.value=spatialCtx.vol;g.connect(vg);head=vg;
    pan=clampN((pan||0)+spatialCtx.pan,-1,1)}
  const p=AC.createStereoPanner?AC.createStereoPanner():head;
  if(p!==head){p.pan.value=pan||0;head.connect(p)}
  p.connect(bus==='music'?musicG:bus==='combat'?combatG:bus==='boss'?bossG
    :bus==='angel'?angelG:bus==='human'?humanG:bus==='devil'?devilG:sfxG);
  if(send){const s=AC.createGain();s.gain.value=Math.min(send,0.7);p.connect(s);s.connect(verbIn)}}
function envG(t,peak,atk,dur){const g=AC.createGain();
  peak=Math.min(peak,0.6);atk=Math.max(atk,0.008); // click-free attack floor
  g.gain.setValueAtTime(0.0001,t);
  g.gain.exponentialRampToValueAtTime(Math.max(peak,0.0002),t+atk);
  g.gain.exponentialRampToValueAtTime(0.0001,t+Math.max(dur,atk+0.01));return g}
function trackVoice(src,nodes){voices++;
  src.onended=()=>{voices=Math.max(0,voices-1);
    for(const n of nodes)try{n.disconnect()}catch(e){}}}
function osc(type,f0,f1,t,dur,peak,o={}){if(voices>=VOICE_CAP&&!o.music)return null;
  const s=AC.createOscillator();s.type=type;
  s.frequency.setValueAtTime(f0,t);
  if(f1)s.frequency.exponentialRampToValueAtTime(Math.max(18,f1),t+dur);
  if(o.detune)s.detune.value=o.detune;
  let head=s;
  if(o.lp){const f=AC.createBiquadFilter();f.type='lowpass';f.frequency.value=o.lp;
    s.connect(f);head=f}
  const g=envG(t,peak,o.atk??0.005,dur);head.connect(g);
  route(g,o.bus,o.send,o.pan);s.start(t);s.stop(t+dur+0.1);trackVoice(s,[g,head]);return s}
function noise(t,dur,peak,o={}){if(voices>=VOICE_CAP&&!o.music)return;
  const s=AC.createBufferSource();
  s.buffer=o.pink?noiseP:noiseW;s.loop=true;s.playbackRate.value=R(0.92,1.08);
  const f=AC.createBiquadFilter();f.type=o.type||'bandpass';f.Q.value=o.q??0.9;
  f.frequency.setValueAtTime(o.f0||800,t);
  if(o.f1)f.frequency.exponentialRampToValueAtTime(o.f1,t+dur);
  const g=envG(t,peak,o.atk??0.004,dur);
  s.connect(f);f.connect(g);route(g,o.bus,o.send,o.pan??R(-0.12,0.12));
  s.start(t,R(0,1.5));s.stop(t+dur+0.1);trackVoice(s,[g,f])}
const now=()=>AC.currentTime;
const CHORDS=[[146.83,174.61,220.00],[116.54,146.83,174.61],
  [98.00,146.83,196.00],[110.00,164.81,220.00,233.08]]; // D harmonic minor
function chordsFor(){const r=regionRoot/146.83;return CHORDS.map(c=>c.map(f=>f*r))}
function pad(chord,t){chord.forEach(fr=>{[-7,6].forEach(det=>{
    const s=AC.createOscillator();s.type='sawtooth';s.frequency.value=fr;s.detune.value=det;
    const vib=AC.createOscillator();vib.frequency.value=R(4.2,4.9);
    const vg=AC.createGain();vg.gain.setValueAtTime(0,t);
    vg.gain.linearRampToValueAtTime(5,t+3.5);vib.connect(vg);vg.connect(s.detune);
    const g=AC.createGain();g.gain.setValueAtTime(0.0001,t);
    g.gain.exponentialRampToValueAtTime(0.020,t+3.0);
    g.gain.setValueAtTime(0.020,t+7.5);
    g.gain.exponentialRampToValueAtTime(0.0001,t+11.5);
    [420,880].forEach((ff,i)=>{const f=AC.createBiquadFilter();f.type='bandpass';
      f.frequency.value=ff*(fr/146.83);f.Q.value=1.4;
      const fg=AC.createGain();fg.gain.value=i?0.5:1;
      s.connect(f);f.connect(fg);fg.connect(g)});
    route(g,'human',0.9,R(-0.25,0.25));
    s.start(t);s.stop(t+11.8);vib.start(t);vib.stop(t+11.8)})});
  osc('sine',chord[0]/2,null,t,11,0.055,{bus:'human',atk:2.5,send:0.3,music:1})}
function bell(fr,t,vol,bus){[[1,1,6.5],[2.02,0.55,4.5],[2.74,0.32,3.2],[3.76,0.16,2.0],[5.43,0.07,1.1]]
  .forEach(([m,v,d])=>osc('sine',fr*m,null,t,d,vol*v,{bus:bus||'sfx',send:0.7,music:bus?1:0,pan:R(-0.3,0.3)}));
  noise(t,0.05,vol*0.35,{type:'highpass',f0:2400,bus:bus||'sfx',send:0.5,music:bus?1:0})}
function drum(t,vol,bus){osc('sine',74,37,t,1.5,vol,{bus:bus||'sfx',send:0.7,music:bus?1:0});
  noise(t,0.35,vol*0.5,{pink:true,type:'lowpass',f0:320,f1:110,bus:bus||'sfx',send:0.6,music:bus?1:0})}
function stringsSwell(t){[73.42,110,174.61].forEach(fr=>{[-9,0,8].forEach(det=>{
    const s=AC.createOscillator();s.type='sawtooth';s.frequency.value=fr;s.detune.value=det;
    const f=AC.createBiquadFilter();f.type='lowpass';f.Q.value=0.7;
    f.frequency.setValueAtTime(260,t);
    f.frequency.linearRampToValueAtTime(880,t+3.6);
    f.frequency.linearRampToValueAtTime(240,t+8.5);
    const g=envG(t,0.016,3.4,8.5);s.connect(f);f.connect(g);
    route(g,'human',0.8,R(-0.2,0.2));s.start(t);s.stop(t+8.8)})})}
let lastMixKey='';
function applyMoralityMix(){if(!AC)return;
  const mor=moralityOverride??G.progress?.mor??P.mor;
  const mix=moralityMix(mor),t=AC.currentTime;
  const key=mix.angel.toFixed(2)+'|'+mix.devil.toFixed(2)+'|'+mix.human.toFixed(2);
  if(key!==lastMixKey){lastMixKey=key; // scheduler calls this 4x/s
    angelG.gain.setTargetAtTime(mix.angel*0.9,t,1.8);
    devilG.gain.setTargetAtTime(mix.devil*0.9,t,1.8);
    humanG.gain.setTargetAtTime(mix.human,t,1.8)}
  return mix}
function angelChoir(t){ // high, slow, major-leaning choir stack
  [2,3,4,6].forEach((mul,i)=>{
    const s=AC.createOscillator();s.type=i%2?'triangle':'sine';
    s.frequency.value=regionRoot*mul;s.detune.value=R(-5,5);
    const vib=AC.createOscillator();vib.frequency.value=R(4.6,5.4);
    const vg=AC.createGain();vg.gain.setValueAtTime(0,t);
    vg.gain.linearRampToValueAtTime(4,t+3);vib.connect(vg);vg.connect(s.detune);
    const g=envG(t,0.020/(i+1),3.2,10.5);
    s.connect(g);route(g,'angel',1.0,R(-0.45,0.45));
    s.start(t);s.stop(t+11);vib.start(t);vib.stop(t+11)});
  bell(regionRoot*4,t+R(1,3),0.045,'angel')}
function devilDrone(t){ // detuned low saw + tritone toll, through devilG
  [0.5,0.5].forEach((mul,i)=>{
    osc('sawtooth',regionRoot*mul,null,t,7.5,0.030,
      {bus:'devil',atk:1.6,send:0.7,lp:320,detune:i?19:-17,pan:i?0.3:-0.3})});
  osc('sine',regionRoot*0.707,null,t+0.4,5.5,0.020,
    {bus:'devil',atk:1.2,send:0.9}); // tritone against the tonic
  if(Math.random()<0.55)bell(regionRoot*1.414,t+R(0.5,2.5),0.05,'devil')}
function scheduler(){if(!started||AC.state!=='running')return;
  const t=now(),ahead=t+0.9;
  const mix=applyMoralityMix();
  // after a lag spike / background tab, skip missed events instead of
  // stacking them all at `now` (the old volume-jump bug)
  if(nextChord<t-0.25)nextChord=t+0.1;
  if(nextBell<t-0.25)nextBell=t+R(2,5);
  if(nextDrum<t-0.25)nextDrum=t+0.4;
  if(nextStrings<t-0.25)nextStrings=t+R(6,12);
  if(nextChoir<t-0.25)nextChoir=t+R(2,5);
  if(nextDevil<t-0.25)nextDevil=t+R(2,5);
  while(nextChord<ahead){pad(chordsFor()[chordI++%4],Math.max(nextChord,t));nextChord+=9}
  while(nextBell<ahead){if(nextBell>now())
      bell([1,1,1.189,1.498,0.794].map(m=>m*regionRoot)[Math.random()*5|0],nextBell,R(0.05,0.085),'human');
    nextBell+=R(9,17)/(1+intensity*0.35)}
  while(nextDrum<ahead){if(nextDrum>now()){
      drum(nextDrum,R(0.10,0.15),'combat');              // combat layer drums
      if(Math.random()<0.6)drum(nextDrum+0.62,R(0.06,0.09),'combat');
      drum(nextDrum,R(0.12,0.17),'boss');                // boss layer, heavier
      drum(nextDrum+1.24,R(0.08,0.12),'boss')}
    nextDrum+=R(4.6,6.4)/(1+intensity*0.75)}
  while(nextStrings<ahead){if(nextStrings>now())stringsSwell(nextStrings);
    nextStrings+=R(17,29)}
  while(nextChoir<ahead){if(nextChoir>now()&&mix.angel>0.04)angelChoir(nextChoir);
    nextChoir+=R(9,14)}
  while(nextDevil<ahead){if(nextDevil>now()&&mix.devil>0.04)devilDrone(nextDevil);
    nextDevil+=R(7,12)}}
function startMusic(){if(!AC||started)return;started=true;const t=now();
  const df=AC.createBiquadFilter();df.type='lowpass';df.frequency.value=150;
  const dg=AC.createGain();dg.gain.setValueAtTime(0.0001,t);
  dg.gain.exponentialRampToValueAtTime(0.5,t+4);df.connect(dg);route(dg,'music',0.15,0);
  [[36.71,'sine',0.16],[73.42,'triangle',0.07],[55,'sine',0.05],[110.3,'sawtooth',0.018]]
   .forEach(([fr,ty,v])=>{const s=AC.createOscillator();s.type=ty;s.frequency.value=fr;
     s.detune.value=R(-4,4);const g=AC.createGain();g.gain.value=v;
     s.connect(g);g.connect(df);s.start(t)});
  const lfo=AC.createOscillator();lfo.frequency.value=0.04;
  const lg=AC.createGain();lg.gain.value=70;lfo.connect(lg);lg.connect(df.frequency);lfo.start(t);
  const wind=AC.createBufferSource();wind.buffer=noiseP;wind.loop=true;
  const wf=AC.createBiquadFilter();wf.type='bandpass';wf.frequency.value=380;wf.Q.value=0.55;
  const wg=AC.createGain();wg.gain.value=0.014; // was .045: constant hiss bed
  wind.connect(wf);wf.connect(wg);route(wg,'music',0.15,0);wind.start(t);
  [[0.06,240,wf.frequency],[0.09,0.008,wg.gain]].forEach(([fr,amt,param])=>{
    const l=AC.createOscillator();l.frequency.value=fr;
    const g=AC.createGain();g.gain.value=amt;l.connect(g);g.connect(param);l.start(t)});
  nextChord=t+0.1;nextBell=t+R(5,9);nextDrum=t+3;nextStrings=t+R(12,20);
  nextChoir=t+R(3,7);nextDevil=t+R(2,6);applyMoralityMix();
  setInterval(scheduler,250);scheduler()}
function clang(vol=0.16,base=1240){const t=now(),f=jit(base,0.06);
  [1,2.76,5.40,8.93].forEach((m,i)=>
    osc('sine',f*m,null,t,[0.55,0.34,0.18,0.08][i],vol*[1,0.5,0.26,0.12][i],{send:0.7}));
  noise(t,0.045,vol*0.9,{type:'highpass',f0:3600,q:0.7,send:0.3})}
function flesh(vol=0.3){const t=now();
  noise(t,0.13,vol,{type:'lowpass',f0:jit(820),f1:170,q:0.6});
  noise(t+0.012,0.09,vol*0.55,{f0:jit(430,0.15),f1:210,q:2.4});
  osc('sine',jit(138,0.08),52,t,0.17,vol*0.85)}
function snowCrunch(vol,grainN){const t=now();
  for(let i=0;i<grainN;i++)noise(t+R(0,0.055),R(0.02,0.045),vol*R(0.5,1),
    {type:'bandpass',f0:R(1400,3400),f1:R(500,900),q:1.1});
  noise(t,0.09,vol*0.7,{pink:true,type:'lowpass',f0:420,f1:150})}
const sfx={
  swing(){const t=now();noise(t,0.17,0.26,{f0:jit(3400,0.1),f1:620,q:1.5,atk:0.035});
    noise(t,0.12,0.07,{f0:900,f1:300,q:0.8,atk:0.03})},
  swing2(){const t=now();noise(t,0.15,0.23,{f0:jit(1900,0.1),f1:4600,q:1.7,atk:0.03});
    noise(t,0.11,0.06,{f0:700,f1:1400,q:0.8,atk:0.025})},
  hit(){flesh(0.30);clang(0.055,980)},
  clang:()=>clang(0.17),
  parry(){clang(0.20,1560);osc('sine',jit(2340),null,now(),0.3,0.05,{send:0.9})},
  hurt(){const t=now();osc('sawtooth',jit(168,0.07),84,t,0.26,0.13,{lp:720,send:0.35});
    noise(t,0.16,0.13,{f0:640,f1:240,q:1.3});flesh(0.14)},
  jump(){noise(now(),0.13,0.07,{f0:480,f1:1050,q:1.1,atk:0.03})},
  land(){snowCrunch(0.20,6);osc('sine',96,48,now(),0.14,0.12)},
  step(surface){if(surface==='stone'||surface==='cathedral'){const t=now();noise(t,0.06,0.09,{f0:900,f1:420,q:1.4});osc('sine',140,80,t,0.07,0.05)}else if(surface==='forest'||surface==='crimson'){noise(now(),0.12,0.08,{pink:true,f0:600,f1:240,q:0.8})}else if(surface==='ash'||surface==='abyss'){snowCrunch(0.05,3)}else snowCrunch(0.075,4)},
  roll(){const t=now();noise(t,0.30,0.13,{pink:true,f0:340,f1:880,q:0.9,atk:0.09});
    noise(t+0.14,0.18,0.08,{pink:true,f0:820,f1:360,q:0.9,atk:0.05});snowCrunch(0.06,3)},
  telegraph(){osc('sawtooth',jit(196,0.03),185,now(),0.4,0.045,{lp:900,send:0.5,atk:0.08})},
  shoot(){const t=now();osc('sawtooth',jit(720,0.06),170,t,0.42,0.05,{lp:1600,send:0.6});
    noise(t,0.3,0.06,{f0:1700,f1:480,q:2.2})},
  shrine(){[293.66,440,587.33].forEach((f,i)=>bell(f,now()+i*0.22,0.075))}, // no extra pad stack
  heal(){[440,554.37,659.25].forEach((f,i)=>
    osc('sine',f,null,now()+i*0.13,1.1,0.07,{send:0.9,atk:0.04}))},
  spare(){[349.23,440,587.33].forEach((f,i)=>bell(f,now()+i*0.2,0.06))},
  kill(){flesh(0.42);const t=now();osc('sawtooth',66,31,t,1.0,0.20,{lp:520,send:0.7});
    drum(t,0.22)},
  ui(){osc('sine',587.33,null,now(),0.18,0.055,{send:0.5});
       osc('sine',1174.7,null,now(),0.1,0.018,{send:0.5})},
  uiMove:()=>osc('sine',440,null,now(),0.07,0.032,{send:0.35}),
  soul:()=>osc('sine',jit(880,0.02),1318,now(),0.5,0.05,{send:0.8,atk:0.03}),
  die(){const t=now();osc('sawtooth',146.83,36,t,1.9,0.18,{lp:640,send:0.9});
    bell(146.83,t+0.15,0.11);drum(t,0.26)},
  boss(){const t=now();drum(t,0.34);drum(t+0.7,0.26);
    osc('sawtooth',58.27,41.2,t,2.2,0.16,{lp:420,send:0.9});
    bell(116.54,t+0.1,0.10)}};
const SFX_MIN_GAP={step:0.07,swing:0.05,swing2:0.05,hit:0.045,ui:0.04,
  uiMove:0.04,telegraph:0.12,shoot:0.06,soul:0.06,clang:0.05};
const sfxLast={};
Object.keys(sfx).forEach(k=>{const f=sfx[k];sfx[k]=(...a)=>{if(!AC)return;
  const gap=SFX_MIN_GAP[k];
  if(gap){const t=AC.currentTime;
    if(t-(sfxLast[k]||-1)<gap)return;sfxLast[k]=t}
  f(...a)}});
function setRegionMusic(m){if(m&&m.root)regionRoot=m.root;if(m&&m.mode)regionMode=m.mode}
function setMoralityMusic(mor){moralityOverride=Number.isFinite(+mor)?+mor:null;
  if(AC&&started)applyMoralityMix();return moralityMix(moralityOverride??P.mor)}
// playSpatial('swing', enemy.x, enemy.y): the named sfx panned/attenuated
// by where the source stands relative to the hero. Silent past range.
function playSpatial(name,x,y,opts={}){if(!AC||!sfx[name])return null;
  const sp=spatialize(x,y,opts.range||760);
  if(sp.vol<=0)return sp;
  spatialCtx=sp;try{sfx[name](...(opts.args||[]))}finally{spatialCtx=null}
  return sp}
return{initAudio,startMusic,sfx,setVolumes,setMusicIntensity,setRegionMusic,
  setMoralityMusic,playSpatial,moralityMix,spatialize,get AC(){return AC}}})();
export const {initAudio,startMusic,sfx,setVolumes,setMusicIntensity,setRegionMusic,
  setMoralityMusic,playSpatial,moralityMix,spatialize}=AudioSys;
export const sfxAt=playSpatial; // alias for enemy/boss call sites
// Audio events (audit2 #96): game emits names, audio maps them.
export const audioEvent=(name)=>{const map={'player.parry.success':'parry','boss.phase.changed':'boss','player.died':'die','shrine.lit':'shrine','soul.gained':'soul','choice.spare':'spare','choice.kill':'kill'};const k=map[name];if(k&&sfx[k])sfx[k]()};
export function audio(){initAudio({music:G.S.music/100,sfx:G.S.sfx/100});startMusic()}

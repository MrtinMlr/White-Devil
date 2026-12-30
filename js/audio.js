import { G, P } from './core/state.js';

/* ---------------- audio: real asset library (v8 slice A) ----------------
   All sound is pre-rendered .ogg files under assets/audio/ (see
   tools/render-audio.py + assets/audio/manifest.json). No runtime
   oscillator synthesis. Architecture:
   - Buses: master -> glue comp -> limiter -> destination; music / sfx /
     ambience / dialogue / ui each feed master with independent volume.
   - Adaptive music: per region, explore + combat + boss stems share
     tempo/key/length, start sample-synced, crossfade by intensity
     (0 explore / 1 combat / 2 boss). Morality angel/devil stems
     crossfade by moralityMix. Region change crossfades 2.5s.
   - Ambience: 3 independent layers per region (wind / creatures / tone).
   - Lazy loading: core SFX bank on init; region music+ambience fetched
     and decoded on region enter, previous region kept playing until the
     new one is ready, decoded buffers evicted after crossfade (a decoded
     65s stereo stem is ~23MB, so only the live region stays resident).
   - Failure-proof: no AudioContext / fetch / decode failure can break
     the game; every path is guarded and falls back to silence.
   - Pause/background: hidden tab suspends; resume only if it was
     running, the user has not paused, and it is not muted. Pause menu
     (G.state==='pause') ducks music+ambience instead of killing UI.
   - Mute stops work: no fetching/decoding/scheduling while muted.
   - Voice budget counts every BufferSource; oldest is stolen, every
     node is disconnected onended.                          */
const REGIONS = ['frostfall', 'cathedral', 'crimson', 'ashen', 'abyss'];
const ROOT_TO_REGION = { 146.83: 'frostfall', 174.61: 'cathedral', 164.81: 'crimson',
  130.81: 'ashen', 116.54: 'abyss' }; // setRegionMusic only passes {root,mode,tempo}
const REGION_SURFACE = { frostfall: 'snow', cathedral: 'stone', crimson: 'leaves',
  ashen: 'ash', abyss: 'stone' };
const AMB_LAYERS = ['wind', 'creatures', 'tone'];
const AMB_GAIN = { wind: 0.55, creatures: 0.42, tone: 0.45 };
const NPC_VOICE = { 'wounded-knight': 'knight', pilgrim: 'pilgrim',
  'nameless-pilgrim': 'pilgrim', 'thorn-witch': 'witch', herbalist: 'witch',
  smith: 'smith', deserter: 'knight', confessor: 'confessor',
  'bell-ringer': 'confessor', 'mirror-self': 'mirror' };
const ASSET_BASE = (() => { try { return new URL('../assets/audio/', import.meta.url).href; }
  catch (e) { return 'assets/audio/'; } })();

export const AudioSys = (() => {
  let AC = null, master, buses = {}, started = false, failed = false;
  let intensity = 0, moralityOverride = null, spatialCtx = null;
  let muted = false, userPaused = false, wasRunningBeforeHidden = false;
  let tickTimer = null, moralityNodes = null;
  const volumes = { master: 0.92, music: 0.65, sfx: 0.85, ambience: 0.7, dialogue: 0.9, ui: 0.8 };
  // staged against rendered loudness: music stems ~-17 LUFS, sfx peaks ~-2dB
  const BUS_SCALE = { master: 1, music: 1.0, sfx: 0.8, ambience: 0.9, dialogue: 0.9, ui: 0.75 };
  const buffers = new Map(), loading = new Map(), dead = new Set(), voices = new Set();
  const VOICE_CAP = 48;
  let region = null, regionNodes = null, regionToken = 0;
  let duckUntil = 0, ducked = false, pauseDucked = false;
  let lastCombat = -1, lastBoss = -1, lastMixKey = '';
  const clampN = (v, a, b) => v < a ? a : v > b ? b : v;
  const pick = arr => arr[Math.random() * arr.length | 0];

  function moralityMix(mor) {
    const m = clampN(Number.isFinite(+mor) ? +mor : 0, -100, 100);
    const angel = clampN((m - 8) / 72, 0, 1), devil = clampN((-m - 8) / 72, 0, 1);
    const human = clampN(1 - Math.max(angel, devil) * 0.78, 0.18, 1);
    return { angel, devil, human, morality: m };
  }
  // Spatial: pan by horizontal offset, volume by distance, optional
  // occlusion 0..1 (walls) mapped to a lowpass in playSpatial.
  function spatialize(x, y, range = 760, occlusion = 0) {
    const dx = (+x || 0) - P.x, dy = ((+y || 0) - (P.y + 21)) * 0.6;
    const dist = Math.hypot(dx, dy);
    const occ = clampN(+occlusion || 0, 0, 1);
    const vol = dist >= range ? 0 : Math.pow(1 - dist / range, 1.35) * (1 - occ * 0.55);
    return { pan: clampN(dx / 430, -0.85, 0.85), vol, dist, occlusion: occ,
             cutoff: 18000 * Math.pow(0.045, occ) * (1 - 0.35 * clampN(dist / range, 0, 1)) };
  }

  /* ---------------- loading ---------------- */
  function loadAsset(name) {
    if (buffers.has(name)) return Promise.resolve(buffers.get(name));
    if (dead.has(name) || !AC || muted) return Promise.resolve(null);
    if (loading.has(name)) return loading.get(name);
    const p = (async () => {
      try {
        const res = await fetch(ASSET_BASE + name + '.ogg');
        if (!res.ok) throw new Error('http ' + res.status);
        const raw = await res.arrayBuffer();
        if (muted) return null;               // mute stops decoding work
        const buf = await AC.decodeAudioData(raw);
        buffers.set(name, buf);
        return buf;
      } catch (e) { dead.add(name); return null; }
      finally { loading.delete(name); }
    })();
    loading.set(name, p);
    return p;
  }
  const CORE_SFX = [];
  for (const w of ['greatsword', 'longsword', 'daggers', 'unarmed'])
    CORE_SFX.push(`sfx/swing-${w}-1`, `sfx/swing-${w}-2`, `sfx/swing-${w}-heavy`,
                  `sfx/hit-${w}-1`, `sfx/hit-${w}-2`);
  CORE_SFX.push('sfx/block-1', 'sfx/block-2', 'sfx/parry-1', 'sfx/parry-2',
    'sfx/clang-1', 'sfx/clang-2', 'sfx/jump', 'sfx/land-1', 'sfx/land-2',
    'sfx/roll-1', 'sfx/roll-2', 'sfx/dash', 'sfx/heal', 'sfx/hurt-1', 'sfx/hurt-2',
    'sfx/die', 'sfx/spare', 'sfx/kill', 'sfx/telegraph', 'sfx/shoot', 'sfx/shrine',
    'sfx/soul', 'sfx/pickup', 'sfx/gate', 'sfx/unlock', 'sfx/boss-phase',
    'sfx/ui-move', 'sfx/ui-confirm', 'sfx/ui-back', 'sfx/ui-denied');
  for (const s of ['snow', 'stone', 'wood', 'leaves', 'ash'])
    for (let i = 1; i <= 3; i++) CORE_SFX.push(`sfx/step-${s}-${i}`);
  for (const e of ['husk', 'cultist', 'acolyte', 'wraith', 'shade', 'brute',
                   'thorn', 'ember', 'shieldbearer'])
    CORE_SFX.push(`sfx/enemy-${e}-telegraph`, `sfx/enemy-${e}-attack`);
  for (const b of ['frost-guardian', 'pale-bishop', 'ashen-warden', 'abyss-sovereign'])
    CORE_SFX.push(`sfx/boss-${b}`);
  for (const v of ['knight', 'pilgrim', 'witch', 'smith', 'confessor', 'mirror'])
    for (let i = 1; i <= 3; i++) CORE_SFX.push(`dialogue/voice-${v}-${i}`);
  for (const r of ['greet', 'laugh', 'gasp', 'accept', 'refuse', 'hurt'])
    CORE_SFX.push(`dialogue/react-${r}`);
  function preloadCore() { if (!muted) for (const n of CORE_SFX) loadAsset(n); }

  /* ---------------- graph ---------------- */
  function initAudio(vol = {}) {
    if (failed) return;
    if (AC) { maybeResume();
      if (vol.music !== undefined || vol.sfx !== undefined)
        setVolumes(vol.music ?? volumes.music, vol.sfx ?? volumes.sfx);
      return; }
    try {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) { failed = true; return; }
      AC = new Ctx({ latencyHint: 'interactive' });
    } catch (e) { failed = true; AC = null; return; }
    try {
      const limiter = AC.createDynamicsCompressor();
      limiter.threshold.value = -1.5; limiter.knee.value = 0; limiter.ratio.value = 20;
      limiter.attack.value = 0.001; limiter.release.value = 0.12;
      limiter.connect(AC.destination);
      const comp = AC.createDynamicsCompressor();
      comp.threshold.value = -18; comp.knee.value = 18; comp.ratio.value = 4;
      comp.attack.value = 0.004; comp.release.value = 0.28; comp.connect(limiter);
      master = AC.createGain(); master.connect(comp);
      for (const b of ['music', 'sfx', 'ambience', 'dialogue', 'ui']) {
        buses[b] = AC.createGain(); buses[b].connect(master);
      }
      buses.angel = AC.createGain(); buses.angel.gain.value = 0; buses.angel.connect(buses.music);
      buses.devil = AC.createGain(); buses.devil.gain.value = 0; buses.devil.connect(buses.music);
      applyVolumes(0);
      if (vol.music !== undefined || vol.sfx !== undefined)
        setVolumes(vol.music ?? 0.65, vol.sfx ?? 0.85);
      document.addEventListener('visibilitychange', onVisibility);
      preloadCore();
      loadAsset('music/morality-angel'); loadAsset('music/morality-devil');
    } catch (e) { failed = true; try { AC.close(); } catch (_) {} AC = null; }
  }
  function applyVolumes(tau = 0.08) {
    if (!AC) return;
    const t = AC.currentTime;
    const set = (node, v) => { node.gain.cancelScheduledValues(t);
      if (tau > 0) node.gain.setTargetAtTime(v, t, tau); else node.gain.value = v; };
    set(master, muted ? 0 : volumes.master * BUS_SCALE.master);
    for (const b of ['music', 'sfx', 'ambience', 'dialogue', 'ui'])
      set(buses[b], volumes[b] * BUS_SCALE[b]);
    if (ducked || pauseDucked) applyDuck();
  }
  function setVolumes(m, s) {  // legacy signature: setVolumes(music, sfx) 0..1
    if (m !== undefined && Number.isFinite(+m)) volumes.music = clampN(+m, 0, 1);
    if (s !== undefined && Number.isFinite(+s)) volumes.sfx = clampN(+s, 0, 1);
    applyVolumes();
  }
  function setBusVolume(name, v) {
    if (!(name in volumes) || !Number.isFinite(+v)) return false;
    volumes[name] = clampN(+v, 0, 1); applyVolumes(); return true;
  }
  const getBusVolumes = () => ({ ...volumes, muted });
  function setMuted(on) {
    muted = !!on;
    if (muted) { stopTick(); applyVolumes(0.03); }
    else { applyVolumes(); preloadCore();
      if (started) { startTick(); ensureRegion(); } maybeResume(); }
    return muted;
  }
  const isMuted = () => muted;
  function setPaused(on) {  // explicit pause: suspends; resume respects it
    userPaused = !!on;
    if (!AC) return;
    if (userPaused) { stopTick(); AC.suspend().catch(() => {}); }
    else { maybeResume(); if (started && !muted) startTick(); }
  }
  function maybeResume() {
    if (!AC || userPaused || muted || (typeof document !== 'undefined' && document.hidden)) return;
    if (AC.state === 'suspended') AC.resume().catch(() => {});
  }
  function onVisibility() {
    if (!AC) return;
    if (document.hidden) {
      wasRunningBeforeHidden = AC.state === 'running';
      stopTick();
      if (wasRunningBeforeHidden) AC.suspend().catch(() => {});
    } else if (wasRunningBeforeHidden && started) {
      wasRunningBeforeHidden = false;
      maybeResume();               // no-op while userPaused/muted: the old bug
      if (!muted && !userPaused) startTick();
    }
  }

  /* ---------------- one-shot playback ---------------- */
  function playBuffer(name, opts = {}) {
    if (!AC || muted || failed) return null;
    const buf = buffers.get(name);
    if (!buf) { loadAsset(name); return null; }  // lazy: silent until decoded
    if (voices.size >= VOICE_CAP) {              // steal oldest voice
      const oldest = voices.values().next().value;
      if (oldest) { try { oldest.src.stop(); } catch (e) {} }
    }
    const src = AC.createBufferSource(); src.buffer = buf;
    src.playbackRate.value = opts.rate || (opts.jitter === false ? 1 : 0.96 + Math.random() * 0.08);
    const g = AC.createGain(); g.gain.value = opts.gain ?? 1;
    let head = src; const nodes = [src, g];
    const sp = opts.spatial || spatialCtx;
    if (sp && (opts.bus || 'sfx') === 'sfx') {
      g.gain.value *= sp.vol;
      if (sp.cutoff < 17000) {
        const f = AC.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = sp.cutoff;
        head.connect(f); head = f; nodes.push(f);
      }
    }
    head.connect(g); head = g;
    const panVal = clampN((opts.pan || 0) + (sp ? sp.pan : 0), -1, 1);
    if (panVal && AC.createStereoPanner) {
      const p = AC.createStereoPanner(); p.pan.value = panVal;
      head.connect(p); head = p; nodes.push(p);
    }
    head.connect(buses[opts.bus || 'sfx'] || buses.sfx);
    const rec = { src, name, at: AC.currentTime };
    voices.add(rec);
    src.onended = () => { voices.delete(rec);
      for (const n of nodes) try { n.disconnect(); } catch (e) {} };
    try { src.start(opts.when || 0); } catch (e) { voices.delete(rec); return null; }
    if ((opts.bus || 'sfx') === 'dialogue') duckFor(buf.duration / src.playbackRate.value);
    return rec;
  }
  const playSfx = (name, opts) => playBuffer(name, opts);
  function duckFor(seconds) {
    if (!AC) return;
    duckUntil = Math.max(duckUntil, AC.currentTime + seconds + 0.25);
    if (!ducked) { ducked = true; applyDuck(); }
  }
  function duckDialogue(on) { if (on) duckFor(1.2); else duckUntil = 0; }
  function applyDuck() {
    if (!AC) return;
    const t = AC.currentTime;
    const f = pauseDucked ? 0.25 : ducked ? 0.38 : 1;
    for (const b of ['music', 'ambience']) {
      buses[b].gain.cancelScheduledValues(t);
      buses[b].gain.setTargetAtTime(volumes[b] * BUS_SCALE[b] * f, t, 0.18);
    }
  }

  /* ---------------- region music + ambience ---------------- */
  function loopSource(buf, dest, gainVal, when) {
    const src = AC.createBufferSource(); src.buffer = buf; src.loop = true;
    const g = AC.createGain(); g.gain.value = gainVal;
    src.connect(g); g.connect(dest); src.start(when);
    return { src, g };
  }
  function fadeOutNodes(nodes, seconds) {
    if (!AC || !nodes) return;
    const t = AC.currentTime;
    const all = [...Object.values(nodes.stems || {}), ...Object.values(nodes.amb || {})];
    for (const n of all) {
      n.g.gain.cancelScheduledValues(t);
      n.g.gain.setTargetAtTime(0, t, seconds / 3);
      try { n.src.stop(t + seconds + 0.2); } catch (e) {}
      n.src.onended = () => { try { n.src.disconnect(); n.g.disconnect(); } catch (e) {} };
    }
  }
  async function ensureRegion() {
    if (!AC || muted || !started) return;
    const want = REGIONS.includes(G.region) ? G.region : (region || 'frostfall');
    if (regionNodes && regionNodes.region === want) return;
    const token = ++regionToken;
    const names = [`music/${want}`, `music/${want}-combat`, `music/${want}-boss`,
      ...AMB_LAYERS.map(l => `ambience/${want}-${l}`)];
    const bufs = await Promise.all(names.map(loadAsset));
    if (token !== regionToken || muted || !AC) return;   // superseded / muted mid-load
    if (!bufs[0]) return;                                  // explore failed: keep old region
    const t = AC.currentTime + 0.05;
    const nodes = { region: want, stems: {}, amb: {} };
    nodes.stems.explore = loopSource(bufs[0], buses.music, 0, t);   // stems sample-synced
    if (bufs[1]) nodes.stems.combat = loopSource(bufs[1], buses.music, 0, t);
    if (bufs[2]) nodes.stems.boss = loopSource(bufs[2], buses.music, 0, t);
    nodes.stems.explore.g.gain.setTargetAtTime(0.9, t, 0.9);
    lastCombat = -1; lastBoss = -1;
    AMB_LAYERS.forEach((layer, i) => {
      if (bufs[3 + i]) { nodes.amb[layer] = loopSource(bufs[3 + i], buses.ambience, 0, t);
        nodes.amb[layer].g.gain.setTargetAtTime(AMB_GAIN[layer], t, 1.1); }
    });
    const old = regionNodes;
    regionNodes = nodes; region = want;
    applyIntensity(); lastMixKey = ''; applyMoralityMix();
    if (old) { fadeOutNodes(old, 2.5);
      setTimeout(() => {  // evict decoded buffers of the region we left
        for (const n of [`music/${old.region}`, `music/${old.region}-combat`,
          `music/${old.region}-boss`, ...AMB_LAYERS.map(l => `ambience/${old.region}-${l}`)])
          if (!regionNodes || regionNodes.region !== old.region) buffers.delete(n);
      }, 3200); }
    startMoralityStems();
  }
  async function startMoralityStems() {
    if (!AC || moralityNodes || muted) return;
    const [angel, devil] = await Promise.all(
      [loadAsset('music/morality-angel'), loadAsset('music/morality-devil')]);
    if (!AC || moralityNodes) return;
    moralityNodes = {};
    const t = AC.currentTime + 0.05;
    if (angel) moralityNodes.angel = loopSource(angel, buses.angel, 1, t);
    if (devil) moralityNodes.devil = loopSource(devil, buses.devil, 1, t);
    lastMixKey = ''; applyMoralityMix();
  }
  function applyIntensity() {
    if (!AC || !regionNodes) return;
    const t = AC.currentTime;
    const c = intensity >= 1 ? 0.85 : 0, b = intensity >= 2 ? 0.95 : 0;
    if (c !== lastCombat) { lastCombat = c;
      regionNodes.stems.combat?.g.gain.setTargetAtTime(c, t, 1.2); }
    if (b !== lastBoss) { lastBoss = b;
      regionNodes.stems.boss?.g.gain.setTargetAtTime(b, t, 1.6); }
  }
  function setMusicIntensity(v) { intensity = clampN(+v || 0, 0, 2); applyIntensity(); }
  function applyMoralityMix() {
    if (!AC) return moralityMix(0);
    const mix = moralityMix(moralityOverride ?? G.progress?.mor ?? P.mor);
    const key = mix.angel.toFixed(2) + '|' + mix.devil.toFixed(2);
    if (key !== lastMixKey) { lastMixKey = key;
      const t = AC.currentTime;
      buses.angel.gain.setTargetAtTime(mix.angel * 0.55, t, 1.8);
      buses.devil.gain.setTargetAtTime(mix.devil * 0.55, t, 1.8);
      if (regionNodes?.stems.explore)
        regionNodes.stems.explore.g.gain.setTargetAtTime(0.9 * mix.human, t, 1.8);
    }
    return mix;
  }
  function setMoralityMusic(mor) {
    moralityOverride = Number.isFinite(+mor) ? +mor : null;
    if (AC && started) applyMoralityMix();
    return moralityMix(moralityOverride ?? P.mor);
  }
  function setRegionMusic(m) {
    // legacy call: setRegionMusic({root, mode, tempo}) from level.js.
    // Root identifies the region; G.region (polled in tick) is authoritative.
    const byRoot = m && ROOT_TO_REGION[Math.round(m.root * 100) / 100];
    if (byRoot && byRoot !== region) { region = byRoot; ensureRegion(); }
  }
  const preloadRegion = r => { if (REGIONS.includes(r)) {
    loadAsset(`music/${r}`); for (const l of AMB_LAYERS) loadAsset(`ambience/${r}-${l}`); } };

  function startMusic() {
    if (!AC || started) { if (AC) maybeResume(); return; }
    started = true;
    ensureRegion(); startMoralityStems(); applyMoralityMix(); startTick();
  }
  /* Managed scheduler: one interval, owned here, cleared on mute/pause/hide.
     Polls region (G.region), morality, pause-duck and dialogue-duck release. */
  function tick() {
    if (!AC || muted || userPaused || document.hidden) return;
    if (REGIONS.includes(G.region) && G.region !== region) { region = G.region; ensureRegion(); }
    else if (!regionNodes) ensureRegion();
    applyMoralityMix();
    const shouldPauseDuck = G.state === 'pause';
    if (shouldPauseDuck !== pauseDucked) { pauseDucked = shouldPauseDuck; applyDuck(); }
    if (ducked && AC.currentTime > duckUntil) { ducked = false; applyDuck(); }
  }
  function startTick() { if (!tickTimer && !muted && !userPaused) tickTimer = setInterval(tick, 400); }
  function stopTick() { if (tickTimer) { clearInterval(tickTimer); tickTimer = null; } }

  /* ---------------- sfx bank (legacy names preserved) ---------------- */
  const WEAPON_SET = new Set(['greatsword', 'longsword', 'daggers', 'unarmed']);
  const weapon = () => { const w = G.progress?.weapon || 'longsword';
    return w === 'none' ? 'unarmed' : (WEAPON_SET.has(w) ? w : 'longsword'); };
  const sfx = {
    swing(w) { playBuffer(`sfx/swing-${WEAPON_SET.has(w) ? w : weapon()}-${pick([1, 2])}`); },
    swing2(w) { playBuffer(`sfx/swing-${WEAPON_SET.has(w) ? w : weapon()}-heavy`); },
    hit(w) { playBuffer(`sfx/hit-${WEAPON_SET.has(w) ? w : weapon()}-${pick([1, 2])}`); },
    clang() { playBuffer(`sfx/clang-${pick([1, 2])}`); },
    block() { playBuffer(`sfx/block-${pick([1, 2])}`); },
    parry() { playBuffer(`sfx/parry-${pick([1, 2])}`); },
    hurt() { playBuffer(`sfx/hurt-${pick([1, 2])}`); },
    jump() { playBuffer('sfx/jump', { gain: 0.8 }); },
    land() { playBuffer(`sfx/land-${pick([1, 2])}`); },
    step(surface) {
      const s = ['snow', 'stone', 'wood', 'leaves', 'ash'].includes(surface) ? surface
        : surface === 'forest' || surface === 'crimson' ? 'leaves'
        : surface === 'cathedral' || surface === 'abyss' ? 'stone'
        : REGION_SURFACE[G.region] || 'snow';
      playBuffer(`sfx/step-${s}-${pick([1, 2, 3])}`, { gain: 0.75 });
    },
    roll() { playBuffer(`sfx/roll-${pick([1, 2])}`); },
    dash() { playBuffer('sfx/dash'); },
    telegraph(type) { playBuffer(type ? `sfx/enemy-${type}-telegraph` : 'sfx/telegraph'); },
    shoot(type) { playBuffer(type ? `sfx/enemy-${type}-attack` : 'sfx/shoot'); },
    enemyTelegraph(type, x, y) { return playSpatial(`enemy-${type}-telegraph`, x, y); },
    enemyAttack(type, x, y) { return playSpatial(`enemy-${type}-attack`, x, y); },
    boss(id) { playBuffer(id && buffers.has(`sfx/boss-${id}`) ? `sfx/boss-${id}` : 'sfx/boss-phase',
                          { gain: 1.05, jitter: false }); },
    shrine() { playBuffer('sfx/shrine', { jitter: false }); },
    heal() { playBuffer('sfx/heal', { jitter: false }); },
    spare() { playBuffer('sfx/spare', { jitter: false }); },
    kill() { playBuffer('sfx/kill'); },
    ui() { playBuffer('sfx/ui-confirm', { bus: 'ui', jitter: false }); },
    uiMove() { playBuffer('sfx/ui-move', { bus: 'ui', gain: 0.8 }); },
    uiBack() { playBuffer('sfx/ui-back', { bus: 'ui', jitter: false }); },
    uiDenied() { playBuffer('sfx/ui-denied', { bus: 'ui', jitter: false }); },
    soul() { playBuffer('sfx/soul'); },
    pickup() { playBuffer('sfx/pickup'); },
    gate() { playBuffer('sfx/gate', { jitter: false }); },
    unlock() { playBuffer('sfx/unlock', { jitter: false }); },
    die() { playBuffer('sfx/die', { jitter: false }); },
  };
  const SFX_MIN_GAP = { step: 0.07, swing: 0.05, swing2: 0.05, hit: 0.045, ui: 0.04,
    uiMove: 0.04, telegraph: 0.12, shoot: 0.06, soul: 0.06, clang: 0.05, block: 0.05 };
  const sfxLast = {};
  for (const k of Object.keys(sfx)) {
    const f = sfx[k];
    sfx[k] = (...a) => { if (!AC || muted) return undefined;
      const gap = SFX_MIN_GAP[k];
      if (gap) { const t = AC.currentTime;
        if (t - (sfxLast[k] || -1) < gap) return undefined; sfxLast[k] = t; }
      return f(...a); };
  }
  /* Dialogue: vocal blip per NPC (id or voice type), reactions re-pitched.
     Ducks music+ambience automatically via the dialogue bus. */
  const VOICE_RATE = { knight: 0.92, pilgrim: 1, witch: 1.08, smith: 0.85,
    confessor: 1.02, mirror: 0.97 };
  function playDialogue(who, reaction) {
    if (!AC || muted) return null;
    const voice = NPC_VOICE[who] || (VOICE_RATE[who] ? who : 'pilgrim');
    if (reaction) return playBuffer(`dialogue/react-${reaction}`,
      { bus: 'dialogue', rate: VOICE_RATE[voice] });
    return playBuffer(`dialogue/voice-${voice}-${pick([1, 2, 3])}`,
      { bus: 'dialogue', jitter: false });
  }
  // playSpatial('swing'|'enemy-husk-attack'|..., x, y, {range, occlusion, args})
  function playSpatial(name, x, y, opts = {}) {
    if (!AC || muted) return null;
    const sp = spatialize(x, y, opts.range || 760, opts.occlusion || 0);
    if (sp.vol <= 0) return sp;
    if (sfx[name]) { spatialCtx = sp;
      try { sfx[name](...(opts.args || [])); } finally { spatialCtx = null; } }
    else playBuffer(name.startsWith('sfx/') ? name : 'sfx/' + name, { spatial: sp });
    return sp;
  }
  const audioState = () => ({ started, muted, userPaused, failed, region, intensity,
    voices: voices.size, buffers: buffers.size, loading: loading.size,
    dead: [...dead], contextState: AC ? AC.state : null, volumes: getBusVolumes() });

  return { initAudio, startMusic, sfx, setVolumes, setMusicIntensity, setRegionMusic,
    setMoralityMusic, playSpatial, moralityMix, spatialize, setBusVolume, getBusVolumes,
    setMuted, isMuted, setPaused, playSfx, playDialogue, duckDialogue, preloadRegion,
    audioState, get AC() { return AC; } };
})();

export const { initAudio, startMusic, sfx, setVolumes, setMusicIntensity, setRegionMusic,
  setMoralityMusic, playSpatial, moralityMix, spatialize, setBusVolume, getBusVolumes,
  setMuted, isMuted, setPaused, playSfx, playDialogue, duckDialogue, preloadRegion,
  audioState } = AudioSys;
export const sfxAt = playSpatial; // alias for enemy/boss call sites
// Audio events: game emits names, audio maps them. Optional payload:
// audioEvent('enemy.telegraph', {type:'husk', x, y}) etc.
export const audioEvent = (name, payload = {}) => {
  const map = { 'player.parry.success': 'parry', 'boss.phase.changed': 'boss',
    'player.died': 'die', 'shrine.lit': 'shrine', 'soul.gained': 'soul',
    'choice.spare': 'spare', 'choice.kill': 'kill', 'gate.opened': 'gate',
    'item.pickup': 'pickup', 'secret.found': 'unlock', 'player.dash': 'dash',
    'ui.confirm': 'ui', 'ui.back': 'uiBack', 'ui.denied': 'uiDenied' };
  if (name === 'enemy.telegraph') return sfx.enemyTelegraph(payload.type, payload.x, payload.y);
  if (name === 'enemy.attack') return sfx.enemyAttack(payload.type, payload.x, payload.y);
  if (name === 'boss.intro') return sfx.boss(payload.id || payload.boss);
  if (name === 'dialogue.line') return playDialogue(payload.npc || payload.who, payload.reaction);
  const k = map[name];
  if (k && sfx[k]) sfx[k](payload.id || payload.boss);
};
export function audio() {
  // Existing settings keys: G.S.music / G.S.sfx (0..100). Optional future
  // keys ambience/dialogue/ui/master/muted are honoured if present.
  const S = G.S || {};
  const clamp01 = v => v < 0 ? 0 : v > 1 ? 1 : v;
  initAudio({ music: (S.music ?? 65) / 100, sfx: (S.sfx ?? 85) / 100 });
  for (const b of ['ambience', 'dialogue', 'ui', 'master'])
    if (S[b] !== undefined && Number.isFinite(+S[b])) setBusVolume(b, clamp01(S[b] / 100));
  if (S.muted !== undefined) setMuted(!!S.muted);
  startMusic();
}

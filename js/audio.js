import { G, P } from './core/state.js';

/* ---------------- audio: real asset library (v8.1 slice A) ----------------
   All sound is pre-rendered .ogg files under assets/audio/ (see
   tools/render-audio.py + assets/audio/manifest.json). No runtime
   oscillator synthesis. Architecture:
   - Buses: master -> glue comp -> limiter (threshold -8dB) -> -2.9dB
     output trim -> destination; music / sfx / ambience / dialogue / ui
     each feed master. High-priority SFX (parry, boss, death) route to a
     priority bus while the regular sfx bus ducks, so they are never
     buried under swing/hit spam.
   - Phone-speaker gain staging (v8.1, Martin: "WAY too loud"): measured
     assets are hot (parry was -2.4 LUFS / +2.1 dBTP, boss sting
     -2.7 LUFS / +5.6 dBTP, explore music -17 LUFS). Assets are now
     re-rendered with peak ceilings <= -6dB and per-category RMS targets,
     AND the runtime staging below puts the default mix at roughly
     explore music -27 LUFS, boss-stem mix ~-24 LUFS, parry peak ~-18dBFS.
     Even with every slider at 100% the parry peak stays below -15dBFS.
   - Adaptive music: per region explore stem + wind ambience load first;
     combat/boss stems and the other ambience layers load lazily (combat
     only when intensity rises) and start at the explore stem's loop
     offset, so they stay sample-synced without holding ~99MB of decoded
     PCM resident. Morality angel/devil stems load only the side the
     current morality actually uses. Decoded PCM is budgeted (72MB soft
     cap, LRU eviction of non-playing buffers); the previous region's
     buffers are freed after the crossfade.
   - Loading: max 4 concurrent fetch+decode jobs, priority-ordered queue,
     progressive preload tiers (essentials -> rest of core -> dialogue/
     enemy/boss), retry with exponential backoff (never permanently
     dead), AbortController per job.
   - SFX queue: a sound requested before it is decoded is queued by
     priority with a short expiry (parry 1200ms, steps 300ms) and played
     when decoding lands, instead of being silently dropped.
   - Mute stops work: loops and voices stop, in-flight downloads abort,
     queues/timers clear; unmute restarts region + morality cleanly from
     retained buffers.
   - Spatial: pan/distance plus occlusion computed from level geometry
     (solid plats + walls in G.regionData) when the caller does not pass
     an explicit occlusion value.
   - Failure-proof: no AudioContext / fetch / decode failure can break
     the game; every path is guarded and falls back to silence.
   - Retry reconnect (v8.2): `region` only names the region whose stems
     are actually playing; the desired region is tracked separately, so a
     failed region load is retried by tick instead of being marked done.
     When a retried asset finally decodes, onAssetLoaded() reconnects
     whatever needed it (combat/boss stem, ambience sublayer incl. wind,
     morality stem); tick also reconciles missing layers as a backstop.
   - Settings test panel API (v8.2, for menu.js integrator):
       await playTestBus('music')     // real explore stem of the current
                                      // (or opts.region) region, on the
                                      // music bus at stem gain
       await playTestBus('ambience')  // real wind + creatures layers on
                                      // the ambience bus
     opts: {seconds=6, region}. Returns {bus, assets, stop()} or null
     when muted / no context / load failed. A new test replaces the old
     one; stopTestBus() ends it early. It never touches regionNodes, so
     the game mix keeps playing underneath.                        */
const REGIONS = ['frostfall', 'cathedral', 'crimson', 'ashen', 'abyss'];
const ROOT_TO_REGION = { 146.83: 'frostfall', 174.61: 'cathedral', 164.81: 'crimson',
  130.81: 'ashen', 116.54: 'abyss' }; // setRegionMusic only passes {root,mode,tempo}
const REGION_SURFACE = { frostfall: 'snow', cathedral: 'stone', crimson: 'leaves',
  ashen: 'ash', abyss: 'stone' };
const AMB_LAYERS = ['wind', 'creatures', 'tone'];
const AMB_GAIN = { wind: 0.8, creatures: 0.6, tone: 0.65 };
const STEM_GAIN = { explore: 0.85, combat: 0.5, boss: 0.55 };
const NPC_VOICE = { 'wounded-knight': 'knight', pilgrim: 'pilgrim',
  'nameless-pilgrim': 'pilgrim', 'thorn-witch': 'witch', herbalist: 'witch',
  smith: 'smith', deserter: 'knight', confessor: 'confessor',
  'bell-ringer': 'confessor', 'mirror-self': 'mirror' };
// Game enemy type -> audio asset stem. The game calls the caster 'cult'
// (level.js mkEnemy even normalises spec 'cultist' -> 'cult'); the asset
// bank is named 'cultist'. This map is the single translation point.
const ENEMY_AUDIO = { cult: 'cultist', cultist: 'cultist', husk: 'husk',
  acolyte: 'acolyte', wraith: 'wraith', shade: 'shade', brute: 'brute',
  thorn: 'thorn', ember: 'ember', shieldbearer: 'shieldbearer' };
export const normalizeEnemyAudioType = type => ENEMY_AUDIO[type] || null;
const BOSS_IDS = new Set(['frost-guardian', 'pale-bishop', 'ashen-warden',
  'abyss-sovereign']);
const ASSET_BASE = (() => { try { return new URL('../assets/audio/', import.meta.url).href; }
  catch (e) { return 'assets/audio/'; } })();

// Gain staging constants, exported for tests / debug panel. Effective
// gain for a bus = volumes[bus] * BUS_SCALE[bus] * volumes.master *
// BUS_SCALE.master (times stem/voice gain). See header for targets.
export const AUDIO_GAIN_STAGING = Object.freeze({
  busScale: Object.freeze({ master: 0.75, music: 0.9, sfx: 0.5,
    ambience: 0.75, dialogue: 0.6, ui: 0.5 }),
  defaultVolumes: Object.freeze({ master: 0.85, music: 0.6, sfx: 0.75,
    ambience: 0.7, dialogue: 0.8, ui: 0.65 }),
  limiterThresholdDb: -8, outputTrim: 0.72, stemGain: { ...STEM_GAIN },
  loadConcurrency: 4, pcmBudgetMB: 72, voiceCap: 32,
});

export const AudioSys = (() => {
  let AC = null, master, buses = {}, sfxDuck = null, started = false, failed = false;
  let intensity = 0, moralityOverride = null, spatialCtx = null;
  let muted = false, userPaused = false, wasRunningBeforeHidden = false;
  let tickTimer = null, generation = 0; // bumped on mute: invalidates async work
  const volumes = { ...AUDIO_GAIN_STAGING.defaultVolumes };
  const BUS_SCALE = AUDIO_GAIN_STAGING.busScale;
  const buffers = new Map(), bufferBytes = new Map(), lastUsed = new Map();
  const inflight = new Map(), loadQueue = [], retryState = new Map();
  const retryTimers = new Map(), preloadTimers = [];
  const voices = new Set(), sfxQueue = [];
  let loadActive = 0, pcmBytes = 0, useClock = 0, lastDuckAt = -1;
  const VOICE_CAP = AUDIO_GAIN_STAGING.voiceCap;
  const LOAD_CONCURRENCY = AUDIO_GAIN_STAGING.loadConcurrency;
  const PCM_BUDGET = AUDIO_GAIN_STAGING.pcmBudgetMB * 1048576;
  // region = stems actually playing; desiredRegion = where we want to be.
  // Keeping them apart is the v8.2 retry fix: a failed load must not mark
  // the target region as already playing.
  let region = null, desiredRegion = null, regionNodes = null;
  let regionToken = 0, regionRetryAt = 0, regionLoadingFor = null;
  let testNodes = null;
  let moralityNodes = {}, moralityLoading = new Set();
  let duckUntil = 0, ducked = false, pauseDucked = false;
  let lastCombat = -1, lastBoss = -1, lastMixKey = '';
  const clampN = (v, a, b) => v < a ? a : v > b ? b : v;
  const pick = arr => arr[Math.random() * arr.length | 0];
  const nowMs = () => Date.now();

  function moralityMix(mor) {
    const m = clampN(Number.isFinite(+mor) ? +mor : 0, -100, 100);
    const angel = clampN((m - 8) / 72, 0, 1), devil = clampN((-m - 8) / 72, 0, 1);
    const human = clampN(1 - Math.max(angel, devil) * 0.78, 0.18, 1);
    return { angel, devil, human, morality: m };
  }

  /* ---------------- spatial + occlusion from geometry ---------------- */
  function spatialize(x, y, range = 760, occlusion = 0) {
    const dx = (+x || 0) - P.x, dy = ((+y || 0) - (P.y + 21)) * 0.6;
    const dist = Math.hypot(dx, dy);
    const occ = clampN(+occlusion || 0, 0, 1);
    const vol = dist >= range ? 0 : Math.pow(1 - dist / range, 1.35) * (1 - occ * 0.55);
    return { pan: clampN(dx / 430, -0.85, 0.85), vol, dist, occlusion: occ,
             cutoff: 18000 * Math.pow(0.045, occ) * (1 - 0.35 * clampN(dist / range, 0, 1)) };
  }
  // Segment vs AABB (slab method). Rects come from G.regionData: plats are
  // {x,y,w,h,oneway?,solid?} or [x,y,w,h,solid]; walls are {x,y,w,h}.
  function segHitsRect(x0, y0, x1, y1, rx, ry, rw, rh) {
    let t0 = 0, t1 = 1;
    for (const [p, d, lo, hi] of [[x0, x1 - x0, rx, rx + rw], [y0, y1 - y0, ry, ry + rh]]) {
      if (Math.abs(d) < 1e-9) { if (p < lo || p > hi) return false; }
      else {
        let ta = (lo - p) / d, tb = (hi - p) / d;
        if (ta > tb) [ta, tb] = [tb, ta];
        t0 = Math.max(t0, ta); t1 = Math.min(t1, tb);
        if (t0 > t1) return false;
      }
    }
    return t1 > 0.02 && t0 < 0.98; // ignore contact at the endpoints
  }
  function occlusionFromGeometry(x, y) {
    const data = G.regionData;
    if (!data) return 0;
    const x0 = P.x, y0 = P.y + 21, x1 = +x || 0, y1 = (+y || 0) + 20;
    if (Math.hypot(x1 - x0, y1 - y0) < 60) return 0; // same pocket of air
    let hits = 0;
    for (const p of data.plats || []) {
      const r = Array.isArray(p)
        ? { x: p[0], y: p[1], w: p[2], h: p[3], solid: p[4] }
        : { x: p.x, y: p.y, w: p.w, h: p.h ?? 12,
            solid: p.oneway ? 0 : (p.solid ?? (p.y >= 318 ? 1 : 0)) };
      if (!r.solid || !(r.h > 24)) continue; // thin ledges don't muffle
      if (segHitsRect(x0, y0, x1, y1, r.x, r.y, r.w, r.h)) hits++;
    }
    for (const w of data.walls || [])
      if (segHitsRect(x0, y0, x1, y1, w.x, w.y, w.w, w.h)) hits++;
    return hits ? clampN(0.55 + 0.22 * (hits - 1), 0, 0.92) : 0;
  }

  /* ---------------- PCM budget ---------------- */
  const bufBytes = buf => (buf.length || 0) * (buf.numberOfChannels || 1) * 4;
  function protectedBuffers() {
    const keep = new Set();
    if (regionNodes) {
      keep.add(`music/${regionNodes.region}`);
      for (const k of Object.keys(regionNodes.stems))
        if (k !== 'explore') keep.add(`music/${regionNodes.region}-${k}`);
      for (const l of Object.keys(regionNodes.amb))
        keep.add(`ambience/${regionNodes.region}-${l}`);
    }
    for (const k of Object.keys(moralityNodes)) keep.add(`music/morality-${k}`);
    return keep;
  }
  function evictBuffer(name) {
    if (!buffers.has(name)) return;
    pcmBytes -= bufferBytes.get(name) || 0;
    buffers.delete(name); bufferBytes.delete(name); lastUsed.delete(name);
  }
  function enforcePcmBudget() {
    if (pcmBytes <= PCM_BUDGET) return;
    const keep = protectedBuffers();
    const lru = [...buffers.keys()].filter(n => !keep.has(n))
      .sort((a, b) => (lastUsed.get(a) || 0) - (lastUsed.get(b) || 0));
    for (const name of lru) {
      if (pcmBytes <= PCM_BUDGET) break;
      evictBuffer(name);
    }
  }
  function cacheBuffer(name, buf) {
    if (buffers.has(name)) evictBuffer(name);
    buffers.set(name, buf);
    bufferBytes.set(name, bufBytes(buf));
    pcmBytes += bufferBytes.get(name);
    lastUsed.set(name, ++useClock);
    enforcePcmBudget();
  }

  /* ---------------- loading: concurrency, priority, retry, abort ------ */
  function loadAsset(name, priority = 30) {
    if (buffers.has(name)) { lastUsed.set(name, ++useClock);
      return Promise.resolve(buffers.get(name)); }
    if (!AC || muted || failed) return Promise.resolve(null);
    const existing = inflight.get(name);
    if (existing) { existing.priority = Math.max(existing.priority, priority);
      return existing.promise; }
    const retry = retryState.get(name);
    if (retry && retry.nextAt > nowMs()) { scheduleRetry(name, priority);
      return Promise.resolve(null); }
    let resolveJob;
    const promise = new Promise(res => { resolveJob = res; });
    const job = { name, priority, promise, resolve: resolveJob, controller: null };
    inflight.set(name, job);
    loadQueue.push(job);
    loadQueue.sort((a, b) => b.priority - a.priority);
    pumpLoads();
    return promise;
  }
  function pumpLoads() {
    while (!muted && loadActive < LOAD_CONCURRENCY && loadQueue.length) {
      const job = loadQueue.shift();
      loadActive++;
      runLoad(job).finally(() => { loadActive--; pumpLoads(); });
    }
  }
  async function runLoad(job) {
    const { name } = job;
    const gen = generation;
    try {
      job.controller = typeof AbortController !== 'undefined'
        ? new AbortController() : null;
      const res = await fetch(ASSET_BASE + name + '.ogg',
        job.controller ? { signal: job.controller.signal } : undefined);
      if (!res.ok) throw new Error('http ' + res.status);
      const raw = await res.arrayBuffer();
      if (muted || gen !== generation) { job.resolve(null); return; }
      const buf = await AC.decodeAudioData(raw);
      if (muted || gen !== generation) { job.resolve(null); return; }
      retryState.delete(name);
      cacheBuffer(name, buf);
      job.resolve(buf);
      flushSfxQueue(name);
      onAssetLoaded(name); // reconnect stems/layers that were waiting on it
    } catch (e) {
      const aborted = muted || gen !== generation ||
        (e && (e.name === 'AbortError' || e.code === 20));
      if (!aborted) {
        // Exponential backoff, capped; never permanently dead. First retry
        // is quick (350ms) for a transient blip, then 0.7/1.4/2.8/5.6s,
        // then a 30s cooldown cycle forever.
        const prev = retryState.get(name);
        const count = (prev ? prev.count : 0) + 1;
        const delay = count > 6 ? 30000
          : Math.min(8000, 350 * 2 ** (count - 1)) + Math.random() * 150;
        retryState.set(name, { count: count > 6 ? 0 : count,
          nextAt: nowMs() + delay });
        scheduleRetry(name, job.priority);
      }
      job.resolve(null);
    } finally {
      if (inflight.get(name) === job) inflight.delete(name);
    }
  }
  function scheduleRetry(name, priority = 30) {
    if (muted || retryTimers.has(name)) return;
    const retry = retryState.get(name);
    const wait = Math.max(50, (retry ? retry.nextAt : nowMs()) - nowMs());
    retryTimers.set(name, setTimeout(() => {
      retryTimers.delete(name);
      if (!muted) loadAsset(name, priority);
    }, wait));
  }

  /* ---------------- progressive preload tiers ---------------- */
  const TIER1 = [], TIER2 = [], TIER3 = [];
  for (const w of ['greatsword', 'longsword', 'daggers', 'unarmed']) {
    TIER1.push(`sfx/swing-${w}-1`, `sfx/hit-${w}-1`, `sfx/swing-${w}-heavy`);
    TIER2.push(`sfx/swing-${w}-2`, `sfx/hit-${w}-2`);
  }
  TIER1.push('sfx/block-1', 'sfx/parry-1', 'sfx/clang-1', 'sfx/jump',
    'sfx/land-1', 'sfx/roll-1', 'sfx/hurt-1', 'sfx/ui-confirm', 'sfx/ui-move');
  TIER2.push('sfx/block-2', 'sfx/parry-2', 'sfx/clang-2', 'sfx/land-2',
    'sfx/roll-2', 'sfx/dash', 'sfx/heal', 'sfx/hurt-2', 'sfx/die', 'sfx/spare',
    'sfx/kill', 'sfx/telegraph', 'sfx/shoot', 'sfx/shrine', 'sfx/soul',
    'sfx/pickup', 'sfx/gate', 'sfx/unlock', 'sfx/boss-phase',
    'sfx/boss-swing', 'sfx/boss-slam',
    'sfx/ui-back', 'sfx/ui-denied');
  for (const s of ['snow', 'stone', 'wood', 'leaves', 'ash']) {
    TIER1.push(`sfx/step-${s}-1`);
    TIER3.push(`sfx/step-${s}-2`, `sfx/step-${s}-3`);
  }
  for (const e of Object.values(ENEMY_AUDIO))
    if (!TIER3.includes(`sfx/enemy-${e}-telegraph`))
      TIER3.push(`sfx/enemy-${e}-telegraph`, `sfx/enemy-${e}-attack`);
  for (const b of BOSS_IDS) TIER3.push(`sfx/boss-${b}`);
  for (const v of ['knight', 'pilgrim', 'witch', 'smith', 'confessor', 'mirror'])
    for (let i = 1; i <= 3; i++) TIER3.push(`dialogue/voice-${v}-${i}`);
  for (const r of ['greet', 'laugh', 'gasp', 'accept', 'refuse', 'hurt'])
    TIER3.push(`dialogue/react-${r}`);
  function preloadCore() {
    if (muted || !AC) return;
    for (const n of TIER1) loadAsset(n, 55);
    // Later tiers trickle in behind gameplay traffic (concurrency cap
    // still applies); anything needed sooner jumps the queue on demand.
    preloadTimers.push(setTimeout(() => {
      if (!muted) for (const n of TIER2) loadAsset(n, 25);
    }, 1400));
    preloadTimers.push(setTimeout(() => {
      if (!muted) for (const n of TIER3) loadAsset(n, 12);
    }, 3800));
  }

  /* ---------------- graph ---------------- */
  let _failToasted = false;
  function audioFailOnce() { // audit9 #103: say it once, never silent
    if (_failToasted) return; _failToasted = true;
    try { G.ui?.toast?.(G.lang === 'fa'
      ? 'صدا در این مرورگر در دسترس نیست'
      : 'Audio is unavailable in this browser'); } catch (e) {}
  }
  function initAudio(vol = {}) {
    if (failed) return;
    if (AC) { maybeResume();
      if (vol.music !== undefined || vol.sfx !== undefined)
        setVolumes(vol.music ?? volumes.music, vol.sfx ?? volumes.sfx);
      return; }
    try {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) { failed = true; audioFailOnce(); return; }
      AC = new Ctx({ latencyHint: 'interactive' });
    } catch (e) { failed = true; AC = null; audioFailOnce(); return; }
    try {
      const trim = AC.createGain();
      trim.gain.value = AUDIO_GAIN_STAGING.outputTrim;
      trim.connect(AC.destination);
      const limiter = AC.createDynamicsCompressor();
      limiter.threshold.value = AUDIO_GAIN_STAGING.limiterThresholdDb;
      // Closest to brickwall DynamicsCompressor gets (hard knee, max
      // ratio, fastest attack); the real ceiling guarantee is asset
      // headroom (decoded true peak <= -1dBTP, see manifest) + trim.
      limiter.knee.value = 0; limiter.ratio.value = 20;
      limiter.attack.value = 0.001; limiter.release.value = 0.12;
      limiter.connect(trim);
      const comp = AC.createDynamicsCompressor();
      comp.threshold.value = -26; comp.knee.value = 18; comp.ratio.value = 2.5;
      comp.attack.value = 0.004; comp.release.value = 0.28; comp.connect(limiter);
      master = AC.createGain(); master.connect(comp);
      for (const b of ['music', 'ambience', 'dialogue', 'ui', 'priority']) {
        buses[b] = AC.createGain(); buses[b].connect(master);
      }
      // Regular sfx pass through a duck node; priority voices bypass it.
      sfxDuck = AC.createGain(); sfxDuck.gain.value = 1; sfxDuck.connect(master);
      buses.sfx = AC.createGain(); buses.sfx.connect(sfxDuck);
      buses.angel = AC.createGain(); buses.angel.gain.value = 0; buses.angel.connect(buses.music);
      buses.devil = AC.createGain(); buses.devil.gain.value = 0; buses.devil.connect(buses.music);
      applyVolumes(0);
      if (vol.music !== undefined || vol.sfx !== undefined)
        setVolumes(vol.music ?? volumes.music, vol.sfx ?? volumes.sfx);
      document.addEventListener('visibilitychange', onVisibility);
      preloadCore();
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
    set(buses.priority, volumes.sfx * BUS_SCALE.sfx); // same level, no duck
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
  function effectiveGains() {
    const m = volumes.master * BUS_SCALE.master;
    const out = { master: m };
    for (const b of ['music', 'sfx', 'ambience', 'dialogue', 'ui'])
      out[b] = m * volumes[b] * BUS_SCALE[b];
    out.exploreStem = out.music * STEM_GAIN.explore;
    out.combatStem = out.music * STEM_GAIN.combat;
    out.bossStem = out.music * STEM_GAIN.boss;
    return out;
  }

  /* ---------------- mute / pause / visibility ---------------- */
  function stopLoopNodes(nodes) {
    if (!nodes) return;
    const all = [...Object.values(nodes.stems || {}),
      ...Object.values(nodes.amb || {}), ...Object.values(nodes.extra || {})];
    for (const n of all) {
      try { n.src.stop(); } catch (e) {}
      try { n.src.disconnect(); n.g.disconnect(); } catch (e) {}
    }
  }
  function setMuted(on) {
    const next = !!on;
    if (next === muted && AC) return muted;
    muted = next;
    if (muted) {
      generation++; regionToken++;
      stopTick();
      // Stop loops + voices now (not just gain 0): no CPU, no tails.
      stopLoopNodes(regionNodes); regionNodes = null; region = null;
      stopTestBus();
      stopLoopNodes({ extra: moralityNodes }); moralityNodes = {};
      moralityLoading.clear();
      for (const rec of [...voices]) { try { rec.src.stop(); } catch (e) {} }
      voices.clear();
      sfxQueue.length = 0;
      // Abort downloads; queued jobs resolve null and never start.
      for (const job of loadQueue.splice(0)) {
        if (inflight.get(job.name) === job) inflight.delete(job.name);
        job.resolve(null);
      }
      for (const job of inflight.values())
        try { job.controller?.abort(); } catch (e) {}
      for (const t of preloadTimers.splice(0)) clearTimeout(t);
      for (const t of retryTimers.values()) clearTimeout(t);
      retryTimers.clear();
      applyVolumes(0.02);
    } else {
      applyVolumes();
      preloadCore();
      for (const name of retryState.keys()) scheduleRetry(name);
      if (started) { startTick(); ensureRegion(); applyMoralityMix(); }
      maybeResume();
    }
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
      maybeResume();               // no-op while userPaused/muted
      if (!muted && !userPaused) startTick();
    }
  }

  /* ---------------- one-shot playback + queue + priority ------------- */
  function priorityFor(name, opts = {}) {
    if (Number.isFinite(opts.priority)) return opts.priority;
    if (/parry/.test(name)) return 95;
    if (/boss-slam/.test(name)) return 88;
    if (/boss-swing/.test(name)) return 65;
    if (/boss-|boss-phase|\/die$/.test(name)) return 92;
    if (/hurt|kill/.test(name)) return 85;
    if (/block|clang|heal|shrine|gate/.test(name)) return 75;
    if (/^dialogue\//.test(name)) return 70;
    if (/hit-|enemy-.*-attack/.test(name)) return 60;
    if (/swing|telegraph|shoot|dash|roll/.test(name)) return 50;
    if (/ui-/.test(name)) return 45;
    if (/step-/.test(name)) return 12;
    return 40;
  }
  const queueTtlMs = prio => prio >= 85 ? 1200 : prio >= 60 ? 900
    : prio >= 40 ? 600 : 300; // long enough to survive one load retry
  function enqueueSfx(name, opts, priority) {
    // Dedupe repeats of low/mid priority (footsteps, swings): refresh the
    // pending one instead of stacking stale copies.
    if (priority < 70) {
      const dup = sfxQueue.find(q => q.name === name);
      if (dup) { dup.opts = opts; dup.expires = nowMs() + queueTtlMs(priority);
        return; }
    }
    if (sfxQueue.length >= 32) {
      let worst = 0;
      for (let i = 1; i < sfxQueue.length; i++)
        if (sfxQueue[i].priority < sfxQueue[worst].priority) worst = i;
      if (sfxQueue[worst].priority >= priority) return; // drop incoming
      sfxQueue.splice(worst, 1);
    }
    sfxQueue.push({ name, opts, priority,
      expires: nowMs() + queueTtlMs(priority) });
  }
  function flushSfxQueue(name) {
    const ready = sfxQueue.filter(q => q.name === name)
      .sort((a, b) => b.priority - a.priority);
    for (const q of ready) {
      sfxQueue.splice(sfxQueue.indexOf(q), 1);
      if (nowMs() <= q.expires && !muted)
        playBuffer(q.name, { ...q.opts, _queued: true, priority: q.priority });
    }
  }
  function duckSfxBus() { // parry/boss/death: push regular sfx down briefly
    if (!AC || !sfxDuck) return;
    const t = AC.currentTime;
    lastDuckAt = t;
    sfxDuck.gain.cancelScheduledValues(t);
    sfxDuck.gain.setTargetAtTime(0.3, t, 0.012);
    sfxDuck.gain.setTargetAtTime(1, t + 0.22, 0.09);
  }
  function playBuffer(name, opts = {}) {
    if (!AC || muted || failed) return null;
    const priority = priorityFor(name, opts);
    const buf = buffers.get(name);
    if (!buf) {
      if (!opts._queued && opts.queue !== false) enqueueSfx(name, opts, priority);
      loadAsset(name, 60 + priority / 2); // jumps preload traffic
      return null;
    }
    lastUsed.set(name, ++useClock);
    if (voices.size >= VOICE_CAP) {
      // Steal the lowest-priority, then oldest voice; a low-priority
      // newcomer never evicts a parry.
      let victim = null;
      for (const rec of voices)
        if (!victim || rec.priority < victim.priority ||
            (rec.priority === victim.priority && rec.at < victim.at)) victim = rec;
      if (victim && priority < victim.priority) return null;
      if (victim) { try { victim.src.stop(); } catch (e) {} voices.delete(victim); }
    }
    const src = AC.createBufferSource(); src.buffer = buf;
    src.playbackRate.value = opts.rate || (opts.jitter === false ? 1 : 0.96 + Math.random() * 0.08);
    const g = AC.createGain(); g.gain.value = opts.gain ?? 1;
    let head = src; const nodes = [src, g];
    const sp = opts.spatial || spatialCtx;
    const busName = opts.bus || 'sfx';
    if (sp && busName === 'sfx') {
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
    const dest = (busName === 'sfx' && priority >= 85)
      ? buses.priority : (buses[busName] || buses.sfx);
    head.connect(dest);
    const rec = { src, name, at: AC.currentTime, priority };
    voices.add(rec);
    src.onended = () => { voices.delete(rec);
      for (const n of nodes) try { n.disconnect(); } catch (e) {} };
    try { src.start(opts.when || 0); } catch (e) { voices.delete(rec); return null; }
    if (priority >= 85 && busName === 'sfx') duckSfxBus();
    if (busName === 'dialogue') duckFor(buf.duration / src.playbackRate.value);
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

  /* ---------------- region music + ambience (lazy stems) -------------- */
  function loopSource(buf, dest, gainVal, when, offset = 0) {
    const src = AC.createBufferSource(); src.buffer = buf; src.loop = true;
    const g = AC.createGain(); g.gain.value = gainVal;
    src.connect(g); g.connect(dest);
    src.start(when, buf.duration ? offset % buf.duration : 0);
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
  const backingOff = name => {
    const r = retryState.get(name);
    return !!(r && r.nextAt > nowMs());
  };
  async function ensureRegion() {
    if (!AC || muted || !started) return;
    const want = REGIONS.includes(desiredRegion) ? desiredRegion
      : REGIONS.includes(G.region) ? G.region : (region || 'frostfall');
    desiredRegion = want;
    if (regionNodes && regionNodes.region === want) { reconcileLoops(); return; }
    if (regionLoadingFor === want) return; // one in-flight switch at a time
    if (nowMs() < regionRetryAt) return; // load failed recently; tick retries
    const token = ++regionToken;
    regionLoadingFor = want;
    // Only explore + wind up front (~33MB PCM); the rest is lazy.
    const [explore, wind] = await Promise.all([
      loadAsset(`music/${want}`, 95), loadAsset(`ambience/${want}-wind`, 70)]);
    if (regionLoadingFor === want) regionLoadingFor = null;
    if (token !== regionToken || muted || !AC) return;
    if (!explore) { // keep old region playing; desiredRegion stays `want`,
      regionRetryAt = nowMs() + 1200; return; } // so tick retries the switch
    regionRetryAt = 0;
    const t = AC.currentTime + 0.05;
    const nodes = { region: want, stems: {}, amb: {}, startedAt: t, token };
    nodes.stems.explore = loopSource(explore, buses.music, 0, t);
    nodes.stems.explore.g.gain.setTargetAtTime(STEM_GAIN.explore, t, 0.9);
    if (wind) { nodes.amb.wind = loopSource(wind, buses.ambience, 0, t);
      nodes.amb.wind.g.gain.setTargetAtTime(AMB_GAIN.wind, t, 1.1); }
    const old = regionNodes;
    regionNodes = nodes; region = want; // only now is it "playing"
    lastCombat = -1; lastBoss = -1; lastMixKey = '';
    applyIntensity(); applyMoralityMix();
    if (old && old !== nodes) { fadeOutNodes(old, 2.5);
      setTimeout(() => {  // free decoded PCM of the region we left
        if (regionNodes && regionNodes.region === old.region) return;
        for (const n of [`music/${old.region}`, `music/${old.region}-combat`,
          `music/${old.region}-boss`, ...AMB_LAYERS.map(l => `ambience/${old.region}-${l}`)])
          evictBuffer(n);
      }, 2900); }
    // Remaining ambience layers trickle in at low priority; a failed one
    // reconnects via onAssetLoaded()/reconcileLoops() after its retry.
    for (const layer of AMB_LAYERS) ensureAmbLayer(layer);
  }
  async function ensureAmbLayer(layer) {
    const nodes = regionNodes;
    if (!AC || muted || !nodes || nodes.amb[layer] ||
        nodes['loading_amb_' + layer]) return;
    const name = `ambience/${nodes.region}-${layer}`;
    if (backingOff(name)) { scheduleRetry(name, 35); return; }
    nodes['loading_amb_' + layer] = true;
    const buf = await loadAsset(name, layer === 'wind' ? 70 : 35);
    nodes['loading_amb_' + layer] = false;
    if (!buf || muted || regionNodes !== nodes || nodes.amb[layer]) return;
    const at = AC.currentTime + 0.05;
    nodes.amb[layer] = loopSource(buf, buses.ambience, 0, at,
      at - nodes.startedAt);
    nodes.amb[layer].g.gain.setTargetAtTime(AMB_GAIN[layer], at, 1.4);
  }
  async function ensureIntensityStem(kind) { // 'combat' | 'boss', lazy
    const nodes = regionNodes;
    if (!AC || muted || !nodes || nodes.stems[kind] || nodes['loading_' + kind]) return;
    const name = `music/${nodes.region}-${kind}`;
    if (backingOff(name)) { scheduleRetry(name, 80); return; }
    nodes['loading_' + kind] = true;
    const buf = await loadAsset(name, 80);
    nodes['loading_' + kind] = false;
    if (!buf || muted || regionNodes !== nodes || nodes.stems[kind]) return;
    const t = AC.currentTime + 0.05;
    // Start at the explore stem's loop offset: stems stay sample-synced
    // even though this one decoded minutes later (e.g. after a retry).
    nodes.stems[kind] = loopSource(buf, buses.music, 0, t, t - nodes.startedAt);
    lastCombat = -1; lastBoss = -1; applyIntensity();
  }
  // Backstop + reconnect: anything the current mix needs but is missing
  // (failed first load, retry landed in cache, intensity rose) gets
  // (re)attached here. Cheap: every ensure* guards on presence/backoff.
  function reconcileLoops() {
    if (!AC || muted || !started) return;
    if (!regionNodes || regionNodes.region !== desiredRegion) {
      ensureRegion(); return;
    }
    for (const layer of AMB_LAYERS) ensureAmbLayer(layer);
    if (intensity >= 1) ensureIntensityStem('combat');
    if (intensity >= 2) ensureIntensityStem('boss');
  }
  function onAssetLoaded(name) {
    if (!AC || muted || !started) return;
    if (name.startsWith('music/morality-')) { applyMoralityMix(); return; }
    if (desiredRegion && name === `music/${desiredRegion}` &&
        regionNodes?.region !== desiredRegion) { regionRetryAt = 0; ensureRegion(); return; }
    reconcileLoops();
  }
  function applyIntensity() {
    if (!AC || !regionNodes) return;
    if (intensity >= 1) ensureIntensityStem('combat');
    if (intensity >= 2) ensureIntensityStem('boss');
    const t = AC.currentTime;
    const c = intensity >= 1 ? STEM_GAIN.combat : 0;
    const b = intensity >= 2 ? STEM_GAIN.boss : 0;
    if (c !== lastCombat && regionNodes.stems.combat) { lastCombat = c;
      regionNodes.stems.combat.g.gain.setTargetAtTime(c, t, 1.2); }
    if (b !== lastBoss && regionNodes.stems.boss) { lastBoss = b;
      regionNodes.stems.boss.g.gain.setTargetAtTime(b, t, 1.6); }
  }
  function setMusicIntensity(v) { intensity = clampN(+v || 0, 0, 2); applyIntensity(); }

  /* Morality stems: only the side in use loads; concurrent calls share
     one load (race guard), mute invalidates via generation. */
  async function ensureMoralityStem(kind) {
    if (!AC || muted || moralityNodes[kind] || moralityLoading.has(kind)) return;
    if (backingOff(`music/morality-${kind}`)) {
      scheduleRetry(`music/morality-${kind}`, 45); return; }
    moralityLoading.add(kind);
    const gen = generation;
    const buf = await loadAsset(`music/morality-${kind}`, 45);
    moralityLoading.delete(kind);
    if (!buf || muted || gen !== generation || moralityNodes[kind]) return;
    moralityNodes[kind] = loopSource(buf, buses[kind], 1, AC.currentTime + 0.05);
    lastMixKey = ''; applyMoralityMix();
  }
  function applyMoralityMix() {
    const mix = moralityMix(moralityOverride ?? G.progress?.mor ?? P.mor);
    if (!AC || muted) return mix;
    if (mix.angel > 0.03) ensureMoralityStem('angel');
    if (mix.devil > 0.03) ensureMoralityStem('devil');
    const key = mix.angel.toFixed(2) + '|' + mix.devil.toFixed(2);
    if (key !== lastMixKey) { lastMixKey = key;
      const t = AC.currentTime;
      buses.angel.gain.setTargetAtTime(mix.angel * 0.45, t, 1.8);
      buses.devil.gain.setTargetAtTime(mix.devil * 0.45, t, 1.8);
      if (regionNodes?.stems.explore)
        regionNodes.stems.explore.g.gain.setTargetAtTime(
          STEM_GAIN.explore * mix.human, t, 1.8);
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
    // Set the DESIRED region only; `region` flips when stems actually
    // start, so a failed load is retried instead of looking done.
    if (byRoot && byRoot !== desiredRegion) {
      desiredRegion = byRoot; regionRetryAt = 0; ensureRegion(); }
  }
  const preloadRegion = r => { if (REGIONS.includes(r) && !muted) {
    loadAsset(`music/${r}`, 60); loadAsset(`ambience/${r}-wind`, 40); } };

  function startMusic() {
    if (!AC || started) { if (AC) maybeResume(); return; }
    started = true;
    ensureRegion(); applyMoralityMix(); startTick();
  }
  /* Managed scheduler: one interval, owned here, cleared on mute/pause/hide.
     Polls region (G.region), morality, pause-duck and dialogue-duck release. */
  function tick() {
    if (!AC || muted || userPaused || document.hidden) return;
    // G.region is authoritative for where we WANT to be; never pre-mark
    // it as playing (that was the retry bug: old stems kept `regionNodes`
    // truthy, so a failed switch was never retried).
    if (REGIONS.includes(G.region) && G.region !== desiredRegion) {
      desiredRegion = G.region; regionRetryAt = 0;
    }
    reconcileLoops(); // region switch + missing stem/layer reconnect
    applyMoralityMix();
    const shouldPauseDuck = G.state === 'pause';
    if (shouldPauseDuck !== pauseDucked) { pauseDucked = shouldPauseDuck; applyDuck(); }
    if (ducked && AC.currentTime > duckUntil) { ducked = false; applyDuck(); }
    const t = nowMs(); // prune expired queued SFX
    for (let i = sfxQueue.length - 1; i >= 0; i--)
      if (sfxQueue[i].expires < t) sfxQueue.splice(i, 1);
  }
  function startTick() { if (!tickTimer && !muted && !userPaused) tickTimer = setInterval(tick, 400); }
  function stopTick() { if (tickTimer) { clearInterval(tickTimer); tickTimer = null; } }

  /* ---------------- settings test panel: real stems ----------------
     playTestBus('music'|'ambience', {seconds=6, region}) auditions the
     REAL region stems on their bus at normal stem gain (not an SFX
     stand-in), then fades out. Returns {bus, assets, stop()} or null. */
  function stopTestBus() {
    if (!testNodes) return false;
    const nodes = testNodes; testNodes = null;
    clearTimeout(nodes.timer);
    if (AC) {
      const t = AC.currentTime;
      for (const n of nodes.parts) {
        try { n.g.gain.cancelScheduledValues(t);
          n.g.gain.setTargetAtTime(0, t, 0.12); n.src.stop(t + 0.5); } catch (e) {}
        n.src.onended = () => { try { n.src.disconnect(); n.g.disconnect(); } catch (e) {} };
      }
    }
    return true;
  }
  async function playTestBus(bus, opts = {}) {
    if (!AC || muted || failed || !['music', 'ambience'].includes(bus)) return null;
    const r = REGIONS.includes(opts.region) ? opts.region
      : (regionNodes?.region || desiredRegion ||
         (REGIONS.includes(G.region) ? G.region : 'frostfall'));
    const plan = bus === 'music'
      ? [{ name: `music/${r}`, gain: STEM_GAIN.explore }]
      : [{ name: `ambience/${r}-wind`, gain: AMB_GAIN.wind },
         { name: `ambience/${r}-creatures`, gain: AMB_GAIN.creatures }];
    const bufs = await Promise.all(plan.map(p => loadAsset(p.name, 85)));
    if (muted || !AC || !bufs[0]) return null;
    stopTestBus();
    maybeResume();
    const seconds = clampN(+opts.seconds || 6, 1, 30);
    const t = AC.currentTime + 0.05;
    // Phase-align with the playing region stems when testing the same
    // region, so the audition sums coherently instead of comb-filtering.
    const offset = regionNodes && regionNodes.region === r
      ? t - regionNodes.startedAt : 0;
    const parts = [];
    plan.forEach((p, i) => {
      if (!bufs[i]) return;
      const n = loopSource(bufs[i], buses[bus], 0, t, offset);
      n.g.gain.setTargetAtTime(p.gain, t, 0.35);
      parts.push(n);
    });
    if (!parts.length) return null;
    testNodes = { bus, assets: plan.map(p => p.name), parts,
      timer: setTimeout(stopTestBus, seconds * 1000) };
    return { bus, assets: [...testNodes.assets], stop: stopTestBus };
  }

  /* ---------------- sfx bank (legacy names preserved) ---------------- */
  const WEAPON_SET = new Set(['greatsword', 'longsword', 'daggers', 'unarmed']);
  const weapon = () => { const w = G.progress?.weapon || 'longsword';
    return w === 'none' ? 'unarmed' : (WEAPON_SET.has(w) ? w : 'longsword'); };
  const SURFACES = ['snow', 'stone', 'wood', 'leaves', 'ash'];
  function normalizeSurface(surface) {
    if (SURFACES.includes(surface)) return surface;
    // material-field aliases (plats/movers may carry material: 'metal'…)
    const alias = { forest: 'leaves', crimson: 'leaves', grass: 'leaves',
      cathedral: 'stone', abyss: 'stone', metal: 'stone', iron: 'stone',
      rock: 'stone', marble: 'stone', crystal: 'stone', frostfall: 'snow',
      ice: 'snow', ashen: 'ash', sand: 'ash', dirt: 'ash', ember: 'ash',
      plank: 'wood', timber: 'wood', branch: 'wood' };
    if (alias[surface]) return alias[surface];
    return REGION_SURFACE[G.region] || 'snow';
  }
  const sfx = {
    swing(w) { playBuffer(`sfx/swing-${WEAPON_SET.has(w) ? w : weapon()}-${pick([1, 2])}`); },
    swing2(w) { playBuffer(`sfx/swing-${WEAPON_SET.has(w) ? w : weapon()}-heavy`); },
    hit(w) { playBuffer(`sfx/hit-${WEAPON_SET.has(w) ? w : weapon()}-${pick([1, 2])}`); },
    clang() { playBuffer(`sfx/clang-${pick([1, 2])}`); },
    block() { playBuffer(`sfx/block-${pick([1, 2])}`); },
    parry() { playBuffer(`sfx/parry-${pick([1, 2])}`); },
    hurt() { playBuffer(`sfx/hurt-${pick([1, 2])}`); },
    jump() { playBuffer('sfx/jump', { gain: 0.7 }); },
    land(surface) {
      const s = normalizeSurface(surface);
      const gain = { snow: 0.65, ash: 0.7, leaves: 0.75, wood: 0.9, stone: 1 }[s];
      playBuffer(`sfx/land-${pick([1, 2])}`, { gain });
    },
    step(surface) {
      playBuffer(`sfx/step-${normalizeSurface(surface)}-${pick([1, 2, 3])}`,
        { gain: 0.9 });
    },
    roll() { playBuffer(`sfx/roll-${pick([1, 2])}`); },
    dash() { playBuffer('sfx/dash'); },
    telegraph(type) {
      const t = normalizeEnemyAudioType(type);
      playBuffer(t ? `sfx/enemy-${t}-telegraph` : 'sfx/telegraph');
    },
    shoot(type) {
      const t = normalizeEnemyAudioType(type);
      playBuffer(t ? `sfx/enemy-${t}-attack` : 'sfx/shoot');
    },
    enemyTelegraph(type, x, y) {
      const t = normalizeEnemyAudioType(type);
      return t ? playSpatial(`enemy-${t}-telegraph`, x, y)
        : playSpatial('telegraph', x, y);
    },
    enemyAttack(type, x, y) {
      const t = normalizeEnemyAudioType(type);
      return t ? playSpatial(`enemy-${t}-attack`, x, y)
        : playSpatial('shoot', x, y);
    },
    boss(id) { // real boss id -> identity sting (queued if not decoded yet)
      playBuffer(BOSS_IDS.has(id) ? `sfx/boss-${id}` : 'sfx/boss-phase',
        { gain: 0.95, jitter: false });
    },
    // Bosses have their OWN swing/slam assets (v8.2) — never the player's
    // swing/land. Spatial when x/y given (boss.js), plain otherwise.
    bossSwing(x, y) {
      return Number.isFinite(x) ? playSpatial('sfx/boss-swing', x, y)
        : playBuffer('sfx/boss-swing');
    },
    bossSlam(x, y) {
      return Number.isFinite(x) ? playSpatial('sfx/boss-slam', x, y)
        : playBuffer('sfx/boss-slam', { jitter: false });
    },
    shrine() { playBuffer('sfx/shrine', { jitter: false }); },
    // Achievement/quest sting (audit9 #103): shrine chime + soul sparkle
    // on the priority bus so it cuts through combat.
    sting() { playBuffer('sfx/shrine', { bus: 'priority', jitter: false });
      setTimeout(() => playBuffer('sfx/soul', { bus: 'priority' }), 140); },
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
  // Occlusion defaults to level geometry when not passed explicitly.
  function playSpatial(name, x, y, opts = {}) {
    if (!AC || muted) return null;
    const occ = opts.occlusion !== undefined
      ? opts.occlusion : occlusionFromGeometry(x, y);
    const sp = spatialize(x, y, opts.range || 760, occ);
    if (sp.vol <= 0) return sp;
    if (sfx[name]) { spatialCtx = sp;
      try { sfx[name](...(opts.args || [])); } finally { spatialCtx = null; } }
    else playBuffer(name.startsWith('sfx/') ? name : 'sfx/' + name, { spatial: sp });
    return sp;
  }
  const audioState = () => ({ started, muted, userPaused, failed, region,
    desiredRegion, testBus: testNodes ? testNodes.bus : null, intensity,
    voices: voices.size, buffers: buffers.size,
    loading: loadActive, loadQueued: loadQueue.length, sfxQueued: sfxQueue.length,
    pcmMB: +(pcmBytes / 1048576).toFixed(1),
    pcmBudgetMB: AUDIO_GAIN_STAGING.pcmBudgetMB,
    retries: Object.fromEntries([...retryState].map(([k, v]) => [k, v.count])),
    limiterThresholdDb: AUDIO_GAIN_STAGING.limiterThresholdDb,
    effectiveGains: effectiveGains(), lastDuckAt,
    contextState: AC ? AC.state : null, volumes: getBusVolumes() });

  return { initAudio, startMusic, sfx, setVolumes, setMusicIntensity, setRegionMusic,
    setMoralityMusic, playSpatial, moralityMix, spatialize, occlusionFromGeometry,
    normalizeSurface, setBusVolume, getBusVolumes, effectiveGains,
    setMuted, isMuted, setPaused, playSfx, playDialogue, duckDialogue, preloadRegion,
    playTestBus, stopTestBus,
    audioState, get AC() { return AC; } };
})();

export const { initAudio, startMusic, sfx, setVolumes, setMusicIntensity, setRegionMusic,
  setMoralityMusic, playSpatial, moralityMix, spatialize, occlusionFromGeometry,
  setBusVolume, getBusVolumes, setMuted, isMuted, setPaused, playSfx, playDialogue,
  duckDialogue, preloadRegion, playTestBus, stopTestBus, audioState } = AudioSys;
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
  if (name === 'boss.swing') return sfx.bossSwing(payload.x, payload.y);
  if (name === 'boss.slam') return sfx.bossSlam(payload.x, payload.y);
  if (name === 'dialogue.line') return playDialogue(payload.npc || payload.who, payload.reaction);
  const k = map[name];
  if (k && sfx[k]) sfx[k](payload.id || payload.boss);
};
export function audio() {
  // Existing settings keys: G.S.music / G.S.sfx (0..100, defaults 65/85).
  // Gain staging above is calibrated so those defaults are phone-safe.
  // Optional future keys ambience/dialogue/ui/master/muted honoured too.
  const S = G.S || {};
  const clamp01 = v => v < 0 ? 0 : v > 1 ? 1 : v;
  initAudio({ music: (S.music ?? 65) / 100, sfx: (S.sfx ?? 85) / 100 });
  for (const b of ['ambience', 'dialogue', 'ui', 'master'])
    if (S[b] !== undefined && Number.isFinite(+S[b])) setBusVolume(b, clamp01(S[b] / 100));
  if (S.muted !== undefined) setMuted(!!S.muted);
  startMusic();
}

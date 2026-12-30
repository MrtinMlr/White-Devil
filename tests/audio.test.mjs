// Audio library tests (v8 slice A): manifest integrity + public API surface.
// Run: node --test tests/audio.test.mjs   (no browser / AudioContext needed)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync, statSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const manifest = JSON.parse(readFileSync(join(ROOT, 'assets/audio/manifest.json'), 'utf8'));
const assets = manifest.assets;
const names = Object.keys(assets);

test('manifest has 80+ assets and sane total size', () => {
  assert.ok(manifest.count >= 80, `count=${manifest.count}`);
  assert.equal(manifest.count, names.length);
  assert.ok(manifest.totalBytes < 25 * 1024 * 1024,
    `total ${(manifest.totalBytes / 1048576).toFixed(1)}MB exceeds 25MB budget`);
});

test('every manifest file exists on disk with matching size', () => {
  for (const [name, a] of Object.entries(assets)) {
    const p = join(ROOT, 'assets/audio', a.file);
    assert.ok(existsSync(p), `missing ${a.file}`);
    assert.equal(statSync(p).size, a.bytes, `size drift for ${name} (re-run render?)`);
    assert.ok(a.duration > 0.03, `${name} suspiciously short: ${a.duration}s`);
  }
});

test('each region has explore+combat+boss music loops of equal length', () => {
  for (const r of ['frostfall', 'cathedral', 'crimson', 'ashen', 'abyss']) {
    const stems = [r, `${r}-combat`, `${r}-boss`].map(s => assets[`music/${s}`]);
    for (const s of stems) { assert.ok(s, `missing music stem for ${r}`); assert.equal(s.loop, true); }
    const durs = stems.map(s => s.duration);
    assert.ok(Math.max(...durs) - Math.min(...durs) < 0.05,
      `${r} stems not synced: ${durs.join('/')}`);
    assert.ok(durs[0] >= 55 && durs[0] <= 95, `${r} explore loop ${durs[0]}s outside 60-90s target`);
  }
  assert.ok(assets['music/morality-angel'] && assets['music/morality-devil']);
});

test('each region has 3 ambience layers', () => {
  for (const r of ['frostfall', 'cathedral', 'crimson', 'ashen', 'abyss'])
    for (const layer of ['wind', 'creatures', 'tone']) {
      const a = assets[`ambience/${r}-${layer}`];
      assert.ok(a && a.loop, `missing ambience/${r}-${layer}`);
    }
});

test('SFX bank covers weapons, enemies, bosses, footsteps, UI, dialogue', () => {
  for (const w of ['greatsword', 'longsword', 'daggers', 'unarmed'])
    for (const k of [`swing-${w}-1`, `swing-${w}-heavy`, `hit-${w}-1`])
      assert.ok(assets[`sfx/${k}`], `missing sfx/${k}`);
  for (const e of ['husk', 'cultist', 'acolyte', 'wraith', 'shade', 'brute',
                   'thorn', 'ember', 'shieldbearer'])
    for (const k of ['telegraph', 'attack'])
      assert.ok(assets[`sfx/enemy-${e}-${k}`], `missing enemy ${e} ${k}`);
  for (const b of ['frost-guardian', 'pale-bishop', 'ashen-warden', 'abyss-sovereign'])
    assert.ok(assets[`sfx/boss-${b}`], `missing boss identity ${b}`);
  assert.ok(assets['sfx/boss-swing'] && assets['sfx/boss-slam'],
    'boss needs own swing/slam assets (not player swing/land)');
  for (const s of ['snow', 'stone', 'wood', 'leaves', 'ash'])
    for (let i = 1; i <= 3; i++) assert.ok(assets[`sfx/step-${s}-${i}`]);
  for (const k of ['block-1', 'parry-1', 'clang-1', 'jump', 'land-1', 'roll-1', 'dash',
                   'heal', 'hurt-1', 'die', 'shrine', 'soul', 'pickup', 'gate',
                   'ui-move', 'ui-confirm', 'ui-back'])
    assert.ok(assets[`sfx/${k}`], `missing sfx/${k}`);
  for (const v of ['knight', 'pilgrim', 'witch', 'smith', 'confessor', 'mirror'])
    for (let i = 1; i <= 3; i++) assert.ok(assets[`dialogue/voice-${v}-${i}`]);
  for (const r of ['greet', 'laugh', 'gasp', 'accept', 'refuse', 'hurt'])
    assert.ok(assets[`dialogue/react-${r}`]);
});

test('audio.js exports the full legacy + new API and never throws headless', async () => {
  const A = await import('../js/audio.js');
  for (const fn of ['initAudio', 'startMusic', 'setVolumes', 'setMusicIntensity',
                    'setRegionMusic', 'setMoralityMusic', 'playSpatial', 'sfxAt',
                    'moralityMix', 'spatialize', 'audioEvent', 'audio',
                    'setBusVolume', 'getBusVolumes', 'setMuted', 'isMuted',
                    'setPaused', 'playSfx', 'playDialogue', 'duckDialogue',
                    'preloadRegion', 'audioState', 'playTestBus', 'stopTestBus'])
    assert.equal(typeof A[fn], 'function', `missing export ${fn}`);
  for (const fn of ['swing', 'swing2', 'hit', 'clang', 'parry', 'hurt', 'jump',
                    'land', 'step', 'roll', 'telegraph', 'shoot', 'shrine', 'heal',
                    'spare', 'kill', 'ui', 'uiMove', 'soul', 'die', 'boss',
                    'block', 'dash', 'pickup', 'gate', 'enemyTelegraph', 'enemyAttack',
                    'bossSwing', 'bossSlam'])
    assert.equal(typeof A.sfx[fn], 'function', `missing sfx.${fn}`);
  assert.ok('AC' in A.AudioSys);
  // headless: no AudioContext -> everything is a safe no-op
  A.audio(); A.sfx.swing(); A.sfx.step('snow'); A.audioEvent('player.died');
  A.setMusicIntensity(2); A.setRegionMusic({ root: 146.83, mode: 'harmonic-minor', tempo: 62 });
  assert.equal(A.audioState().contextState, null);
  const mix = A.moralityMix(100);
  assert.ok(mix.angel > 0.9 && mix.devil === 0);
  const sp = A.spatialize(170, 276, 760, 1);   // hero pos, fully occluded
  assert.ok(sp.cutoff < 2000 && sp.vol < 0.5, 'occlusion must muffle');
});

/* ---- v8.1: loudness ceilings in the rendered bank ---- */
test('ALL categories carry post-decode LUFS/true-peak; TP <= -1dBTP', () => {
  assert.ok(manifest.loudness?.method?.includes('post-decode'),
    'manifest must document post-decode loudness method');
  for (const [name, a] of Object.entries(assets)) {
    for (const k of ['peakDb', 'rmsDb', 'truePeakDb', 'lufs'])
      assert.ok(Number.isFinite(a[k]), `${name} missing decoded ${k} (re-render)`);
    assert.ok(a.truePeakDb <= -1, `${name} true peak ${a.truePeakDb}dBTP > -1 ceiling`);
    assert.ok(a.truePeakDb >= a.peakDb - 0.05, `${name} TP below sample peak`);
    if (name.startsWith('sfx/') || name.startsWith('dialogue/')) {
      assert.ok(a.peakDb <= -6, `${name} peak ${a.peakDb}dB exceeds -6 ceiling`);
      assert.ok(a.rmsDb <= -17.5 && a.rmsDb >= -32.5, // decoded RMS incl. opus padding
        `${name} rms ${a.rmsDb}dB outside category targets`);
    }
    if (name.startsWith('music/') && !name.includes('morality'))
      assert.ok(a.lufs <= -13 && a.lufs >= -23,
        `${name} ${a.lufs} LUFS outside preserved v8.1 stem range`);
    if (name.startsWith('ambience/'))
      assert.ok(a.lufs <= -20 && a.lufs >= -36,
        `${name} ${a.lufs} LUFS outside ambience range`);
  }
  // explore stems specifically: shipped v8.1 loudness, not louder
  for (const r of ['frostfall', 'cathedral', 'crimson', 'ashen', 'abyss']) {
    const a = assets[`music/${r}`];
    assert.ok(a.lufs <= -15.5 && a.lufs >= -19, `${r} explore ${a.lufs} LUFS`);
    assert.ok(Math.abs(a.rmsDb + 19) < 0.6, `${r} explore rms ${a.rmsDb}`);
  }
});

test('unmuted decode: ogg/opus headers + granule durations match manifest', () => {
  for (const [name, a] of Object.entries(assets)) {
    const buf = readFileSync(join(ROOT, 'assets/audio', a.file));
    assert.equal(buf.toString('latin1', 0, 4), 'OggS', `${name} not ogg`);
    const head = buf.indexOf('OpusHead');
    assert.ok(head > 0 && head < 200, `${name} missing OpusHead`);
    assert.equal(buf[head + 9], a.channels, `${name} channel drift`);
    assert.equal(buf.readUInt32LE(head + 12), 48000, `${name} opus rate`);
    const preskip = buf.readUInt16LE(head + 10);
    const lastPage = buf.lastIndexOf('OggS');
    const granule = Number(buf.readBigInt64LE(lastPage + 6));
    const dur = (granule - preskip) / 48000;
    assert.ok(Math.abs(dur - a.duration) < 0.2,
      `${name} granule duration ${dur.toFixed(2)} vs manifest ${a.duration}`);
  }
  // real decode (not mock) where ffmpeg exists: boss assets + a stem
  if (spawnSync('ffmpeg', ['-version']).status === 0) {
    for (const f of ['sfx/boss-swing.ogg', 'sfx/boss-slam.ogg',
                     'music/frostfall.ogg', 'ambience/frostfall-wind.ogg']) {
      const r = spawnSync('ffmpeg', ['-v', 'error', '-i',
        join(ROOT, 'assets/audio', f), '-f', 'null', '-']);
      assert.equal(r.status, 0, `ffmpeg decode failed for ${f}: ${r.stderr}`);
    }
  }
});

test('call sites pass boss id, ground surface and cultist audio name', () => {
  const player = readFileSync(join(ROOT, 'js/entities/player.js'), 'utf8');
  const enemies = readFileSync(join(ROOT, 'js/entities/enemies.js'), 'utf8');
  const bossSrc = readFileSync(join(ROOT, 'js/entities/boss.js'), 'utf8');
  // Phase trigger single source is boss.js updateBoss (audit9 #30).
  assert.ok(bossSrc.includes('sfx.boss(e.id)'), 'phase roar must pass e.id');
  assert.ok(!player.includes('e.phase=3'), 'no duplicate phase trigger');
  assert.ok(player.includes('sfx.boss(G.boss.id)'), 'arena wake must pass boss id');
  assert.ok(player.includes('sfx.step(groundSurface())'), 'step needs ground surface');
  assert.ok(player.includes('sfx.land(groundSurface())'), 'land needs ground surface');
  assert.ok(enemies.includes("e.type==='cult'?'cultist'"), 'cult -> cultist mapping');
  assert.ok(!/enemy(Attack|Telegraph)\(e\.type/.test(enemies),
    'enemy audio must not pass raw e.type (cult has no bank)');
  // v8.2: thorn snare / ember bomb must not double the attack sound
  // (the windup->active transition already plays it once)
  assert.ok(!/atkName==='snare'[\s\S]{0,400}enemyAttack/.test(enemies),
    'thorn snare double sound');
  assert.ok(!/atkName==='bomb'[\s\S]{0,400}enemyAttack/.test(enemies),
    'ember bomb double sound');
  const boss = readFileSync(join(ROOT, 'js/entities/boss.js'), 'utf8');
  assert.ok(boss.includes('sfx.bossSwing(') && boss.includes('sfx.bossSlam('),
    'boss must use own swing/slam');
  assert.ok(!/playSpatial\('(swing|land)'/.test(boss),
    'boss must not use player swing/land');
  assert.ok(player.includes('for(const m of movers'),
    'groundSurface must check movers');
  assert.ok(player.includes('m.material') && player.includes('spec?.material'),
    'groundSurface must read material field');
  assert.ok(!player.includes(":'wood'}") || player.includes("crimson'?'wood'"),
    'one-way ledges must not all be wood');
});

/* ---- v8.1: runtime behaviour under a mock AudioContext ---- */
const sleep = ms => new Promise(r => setTimeout(r, ms));
let mockSeq = 0;
function installMock({ fetchImpl, bufferFor } = {}) {
  const sources = [], fetches = [];
  class Param { constructor() { this.value = 0; this.calls = []; }
    setTargetAtTime(v, t, tau) { this.calls.push([v, t, tau]); this.value = v; }
    cancelScheduledValues() {} }
  class Node { constructor(kind) { this.kind = kind; this.gain = new Param();
      this.frequency = new Param(); this.threshold = new Param();
      this.knee = new Param(); this.ratio = new Param();
      this.attack = new Param(); this.release = new Param();
      this.pan = new Param(); this.type = ''; }
    connect(d) { this.dest = d; return d; } disconnect() {} }
  class Source extends Node { constructor() { super('source');
      this.playbackRate = new Param(); this.playbackRate.value = 1; }
    start(when = 0, offset = 0) { this.startedAt = when; this.offset = offset;
      sources.push(this); }
    stop() { this.stopped = true; if (this.onended) this.onended(); } }
  class Ctx { constructor() { this.currentTime = 0; this.state = 'running';
      this.destination = new Node('destination'); }
    createGain() { return new Node('gain'); }
    createDynamicsCompressor() { return new Node('comp'); }
    createBufferSource() { return new Source(); }
    createBiquadFilter() { return new Node('filter'); }
    createStereoPanner() { return new Node('panner'); }
    async decodeAudioData(raw) {
      const name = new TextDecoder().decode(raw);
      if (bufferFor) return bufferFor(name);
      const dur = name.startsWith('music/morality') ? 32
        : name.startsWith('music/') ? 60
        : name.startsWith('ambience/') ? 28 : 0.5;
      const ch = name.startsWith('music/') || name.startsWith('ambience/') ? 2 : 1;
      return { name, duration: dur, length: dur * 48000, numberOfChannels: ch };
    }
    async resume() { this.state = 'running'; }
    async suspend() { this.state = 'suspended'; }
    async close() {} }
  globalThis.window = { AudioContext: Ctx };
  globalThis.document = { hidden: false, addEventListener() {} };
  globalThis.fetch = (url, opts) => {
    const name = String(url).split('/audio/')[1].replace(/\.ogg$/, '');
    fetches.push({ name, signal: opts?.signal });
    if (fetchImpl) return fetchImpl(name, opts);
    return Promise.resolve({ ok: true,
      arrayBuffer: async () => new TextEncoder().encode(name).buffer });
  };
  return { sources, fetches,
    fetchCount: n => fetches.filter(f => f.name === n).length,
    started: n => sources.filter(s => s.buffer?.name === n) };
}
async function freshAudio(mockOpts) {
  const mock = installMock(mockOpts);
  const { G, P } = await import('../js/core/state.js');
  G.region = 'frostfall'; G.regionData = null; G.progress = null;
  G.state = 'play'; G.S.music = 65; G.S.sfx = 85; delete G.S.muted;
  P.x = 170; P.y = 276; P.mor = 0;
  const A = await import(`../js/audio.js?mock=${++mockSeq}`);
  return { A, mock, G, P };
}

test('gain staging: default mix is phone-safe, limiter ceiling <= -3dB', async () => {
  const { A } = await freshAudio();
  try {
    A.audio(); // settings defaults music 65 / sfx 85
    const st = A.audioState();
    assert.ok(st.limiterThresholdDb <= -3, `limiter ${st.limiterThresholdDb}`);
    assert.ok(st.effectiveGains.exploreStem <= 0.4,
      `explore stem gain ${st.effectiveGains.exploreStem}`);
    assert.ok(st.effectiveGains.sfx <= 0.3, `sfx gain ${st.effectiveGains.sfx}`);
    assert.ok(st.effectiveGains.bossStem < st.effectiveGains.exploreStem);
    A.setVolumes(1, 1); A.setBusVolume('master', 1); // every slider maxed
    const max = A.audioState().effectiveGains;
    assert.ok(max.sfx <= 0.4 && max.exploreStem <= 0.6,
      `max-slider gains still bounded: ${JSON.stringify(max)}`);
  } finally { A.setMuted(true); }
});

test('cult maps to cultist bank; boss id selects identity sting', async () => {
  const { A, mock, P } = await freshAudio();
  try {
    A.initAudio();
    A.sfx.enemyTelegraph('cult', P.x + 120, P.y);
    A.sfx.enemyAttack('cult', P.x + 120, P.y);
    A.sfx.boss('pale-bishop');
    A.sfx.boss('not-a-boss');
    await sleep(60);
    const names = mock.fetches.map(f => f.name);
    assert.ok(names.includes('sfx/enemy-cultist-telegraph'));
    assert.ok(names.includes('sfx/enemy-cultist-attack'));
    assert.ok(!names.some(n => /enemy-cult-/.test(n)), 'no enemy-cult-* fetch');
    assert.ok(names.includes('sfx/boss-pale-bishop'), 'boss identity fetched');
    assert.ok(names.includes('sfx/boss-phase'), 'unknown boss falls back');
    assert.ok(mock.started('sfx/boss-pale-bishop').length >= 1);
    assert.equal(A.normalizeEnemyAudioType('cult'), 'cultist');
    assert.equal(A.normalizeEnemyAudioType('dummy'), null);
  } finally { A.setMuted(true); }
});

test('SFX queue: parry survives decode wait, stale footstep expires', async () => {
  const gates = new Map();
  const { A, mock } = await freshAudio({ fetchImpl: name => {
    if (name === 'sfx/parry-1' || name === 'sfx/step-snow-2')
      return new Promise(res => gates.set(name, () => res({ ok: true,
        arrayBuffer: async () => new TextEncoder().encode(name).buffer })));
    return Promise.resolve({ ok: true,
      arrayBuffer: async () => new TextEncoder().encode(name).buffer });
  } });
  try {
    A.initAudio();
    await sleep(20);
    A.playSfx('sfx/parry-1');       // not decoded yet -> queued, not dropped
    A.playSfx('sfx/step-snow-2');
    assert.ok(A.audioState().sfxQueued >= 2, 'both queued');
    await sleep(60);
    gates.get('sfx/parry-1')();
    await sleep(30);
    assert.equal(mock.started('sfx/parry-1').length, 1, 'queued parry played');
    await sleep(420);               // step TTL 300ms passes
    gates.get('sfx/step-snow-2')();
    await sleep(30);
    assert.equal(mock.started('sfx/step-snow-2').length, 0, 'stale step dropped');
  } finally { A.setMuted(true); }
});

test('load failure retries with backoff, not permanent dead', async () => {
  let healTries = 0;
  const { A, mock } = await freshAudio({ fetchImpl: name => {
    if (name === 'sfx/heal' && ++healTries === 1)
      return Promise.resolve({ ok: false, status: 503 });
    return Promise.resolve({ ok: true,
      arrayBuffer: async () => new TextEncoder().encode(name).buffer });
  } });
  try {
    A.initAudio();
    A.playSfx('sfx/heal');
    await sleep(900); // first backoff 350-500ms, then success
    assert.ok(mock.fetchCount('sfx/heal') >= 2, 'retried after failure');
    assert.equal(mock.started('sfx/heal').length, 1, 'queued heal played');
  } finally { A.setMuted(true); }
});

test('mute stops loops+voices, aborts downloads; unmute resumes cleanly', async () => {
  let gateSignal = null;
  const { A, mock } = await freshAudio({ fetchImpl: (name, opts) => {
    if (name === 'sfx/gate') { gateSignal = opts?.signal;
      return new Promise((_, rej) => opts?.signal?.addEventListener('abort',
        () => rej(Object.assign(new Error('aborted'), { name: 'AbortError' })))); }
    return Promise.resolve({ ok: true,
      arrayBuffer: async () => new TextEncoder().encode(name).buffer });
  } });
  try {
    A.audio(); // init + startMusic -> explore loop
    await sleep(80);
    const loops = mock.sources.filter(s => s.loop);
    assert.ok(loops.length >= 1, 'region loop running');
    A.playSfx('sfx/gate'); // pending download
    await sleep(20);
    A.setMuted(true);
    assert.ok(loops.every(s => s.stopped), 'loops stopped on mute');
    assert.equal(gateSignal?.aborted, true, 'download aborted on mute');
    assert.equal(A.audioState().sfxQueued, 0);
    assert.equal(A.audioState().loadQueued, 0);
    const before = mock.started('music/frostfall').length;
    A.setMuted(false);
    await sleep(80);
    assert.ok(mock.started('music/frostfall').length > before,
      'region loop restarted on unmute');
  } finally { A.setMuted(true); }
});

test('morality stems: race-safe, only the used side loads', async () => {
  const { A, mock } = await freshAudio();
  try {
    A.audio();
    A.setMoralityMusic(100); A.setMoralityMusic(100); A.setMoralityMusic(90);
    await sleep(80);
    assert.equal(mock.started('music/morality-angel').length, 1,
      'exactly one angel stem despite concurrent calls');
    assert.equal(mock.fetchCount('music/morality-devil'), 0,
      'devil stem not loaded while angel');
    A.setMoralityMusic(-100);
    await sleep(80);
    assert.equal(mock.started('music/morality-devil').length, 1);
  } finally { A.setMuted(true); }
});

test('preload concurrency capped at 4, rest queued by priority', async () => {
  const { A, mock } = await freshAudio({ fetchImpl: (name, opts) =>
    new Promise((_, rej) => opts?.signal?.addEventListener('abort',
      () => rej(Object.assign(new Error('aborted'), { name: 'AbortError' })))) });
  try {
    A.initAudio();
    await sleep(30);
    assert.ok(mock.fetches.length <= 4,
      `only ${mock.fetches.length} downloads in flight`);
    assert.ok(A.audioState().loadQueued >= 20, 'tier-1 remainder queued');
    assert.ok(A.audioState().loading <= 4);
  } finally { A.setMuted(true); }
});

test('PCM budget evicts LRU buffers instead of growing unbounded', async () => {
  const { A, mock } = await freshAudio({ bufferFor: name =>
    name.includes('big')
      ? { name, duration: 125, length: 6000000, numberOfChannels: 1 }
      : { name, duration: 0.5, length: 24000, numberOfChannels: 1 } });
  try {
    A.initAudio();
    await sleep(60);
    for (let i = 1; i <= 4; i++) { A.playSfx(`sfx/big-${i}`); await sleep(40); }
    const st = A.audioState();
    assert.ok(st.pcmMB <= st.pcmBudgetMB + 0.5,
      `pcm ${st.pcmMB}MB within ${st.pcmBudgetMB}MB budget`);
    A.playSfx('sfx/big-1'); // evicted -> must fetch again
    await sleep(40);
    assert.equal(mock.fetchCount('sfx/big-1'), 2, 'oldest big buffer evicted');
  } finally { A.setMuted(true); }
});

test('occlusion from level geometry; priority parry ducks sfx bus', async () => {
  const { A, mock, G, P } = await freshAudio();
  try {
    A.initAudio();
    await sleep(60);
    G.regionData = { plats: [{ x: 240, y: 180, w: 30, h: 220, solid: 1 }], walls: [] };
    assert.ok(A.occlusionFromGeometry(P.x + 300, P.y) > 0.5, 'wall occludes');
    G.regionData = { plats: [{ x: 240, y: 300, w: 200, h: 12, oneway: true }], walls: [] };
    assert.equal(A.occlusionFromGeometry(P.x + 300, P.y), 0, 'thin ledge does not');
    G.regionData = null;
    assert.equal(A.occlusionFromGeometry(P.x + 300, P.y), 0);
    // voice cap: flood with footsteps, parry still gets a voice + ducks
    for (let i = 0; i < 40; i++) A.playSfx('sfx/step-snow-1', { priority: 12 });
    A.playSfx('sfx/parry-1');
    assert.equal(mock.started('sfx/parry-1').length, 1, 'parry not buried');
    assert.ok(A.audioState().lastDuckAt >= 0, 'sfx bus ducked for parry');
    assert.ok(A.audioState().voices <= 32, 'voice cap held');
  } finally { A.setMuted(true); }
});

/* ---- v8.2: retry reconnect (region / combat stem / ambience layer) ---- */
function failFirst(name) {
  let tries = 0;
  return n => {
    if (n === name && ++tries === 1)
      return Promise.resolve({ ok: false, status: 503 });
    return Promise.resolve({ ok: true,
      arrayBuffer: async () => new TextEncoder().encode(n).buffer });
  };
}

test('region switch retries after failed load (old stems still playing)', async () => {
  const { A, mock, G } = await freshAudio({ fetchImpl: failFirst('music/cathedral') });
  try {
    A.audio(); // frostfall explore starts
    await sleep(80);
    assert.equal(A.audioState().region, 'frostfall');
    G.region = 'cathedral'; // tick picks it up; first cathedral load 503s
    await sleep(1800); // backoff retry + reconnect
    assert.ok(mock.fetchCount('music/cathedral') >= 2, 'cathedral retried');
    assert.ok(mock.started('music/cathedral').length >= 1,
      'cathedral explore stem reconnected after retry');
    assert.equal(A.audioState().region, 'cathedral');
    assert.equal(A.audioState().desiredRegion, 'cathedral');
  } finally { A.setMuted(true); }
});

test('combat stem reconnects after retry without intensity change', async () => {
  const { A, mock } = await freshAudio(
    { fetchImpl: failFirst('music/frostfall-combat') });
  try {
    A.audio();
    await sleep(80);
    A.setMusicIntensity(1); // combat stem load fails once
    await sleep(1600); // retry lands -> onAssetLoaded reconnects it
    assert.ok(mock.fetchCount('music/frostfall-combat') >= 2, 'combat retried');
    assert.equal(mock.started('music/frostfall-combat').length, 1,
      'combat stem started exactly once after retry');
  } finally { A.setMuted(true); }
});

test('ambience sublayer reconnects after retry', async () => {
  const { A, mock } = await freshAudio(
    { fetchImpl: failFirst('ambience/frostfall-creatures') });
  try {
    A.audio();
    await sleep(1800);
    assert.ok(mock.fetchCount('ambience/frostfall-creatures') >= 2,
      'creatures layer retried');
    assert.equal(mock.started('ambience/frostfall-creatures').length, 1,
      'creatures layer reconnected after retry');
    assert.ok(mock.started('ambience/frostfall-wind').length >= 1);
  } finally { A.setMuted(true); }
});

test('playTestBus plays real music/ambience stems, replaces and stops', async () => {
  const { A, mock } = await freshAudio();
  try {
    A.audio();
    await sleep(80);
    const before = mock.started('music/frostfall').length;
    const t1 = await A.playTestBus('music', { seconds: 3 });
    assert.deepEqual(t1.assets, ['music/frostfall']);
    assert.equal(mock.started('music/frostfall').length, before + 1,
      'real explore stem auditioned on music bus');
    assert.equal(A.audioState().testBus, 'music');
    const t2 = await A.playTestBus('ambience', { seconds: 3 });
    assert.deepEqual(t2.assets,
      ['ambience/frostfall-wind', 'ambience/frostfall-creatures']);
    assert.ok(mock.started('ambience/frostfall-creatures').length >= 1);
    assert.equal(A.audioState().testBus, 'ambience');
    assert.equal(A.stopTestBus(), true);
    assert.equal(A.audioState().testBus, null);
    assert.equal(await A.playTestBus('sfx'), null, 'only music/ambience');
    A.setMuted(true);
    assert.equal(await A.playTestBus('music'), null, 'muted test is null');
  } finally { A.setMuted(true); }
});

test('boss swing/slam fetch their own assets spatially', async () => {
  const { A, mock, P } = await freshAudio();
  try {
    A.initAudio();
    A.sfx.bossSwing(P.x + 100, P.y);
    A.sfx.bossSlam(P.x + 100, P.y);
    await sleep(60);
    const names = mock.fetches.map(f => f.name);
    assert.ok(names.includes('sfx/boss-swing'));
    assert.ok(names.includes('sfx/boss-slam'));
    assert.ok(mock.started('sfx/boss-swing').length >= 1);
    assert.ok(mock.started('sfx/boss-slam').length >= 1);
  } finally { A.setMuted(true); }
});

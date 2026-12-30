// Audio library tests (v8 slice A): manifest integrity + public API surface.
// Run: node --test tests/audio.test.mjs   (no browser / AudioContext needed)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync, statSync } from 'node:fs';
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
                    'preloadRegion', 'audioState'])
    assert.equal(typeof A[fn], 'function', `missing export ${fn}`);
  for (const fn of ['swing', 'swing2', 'hit', 'clang', 'parry', 'hurt', 'jump',
                    'land', 'step', 'roll', 'telegraph', 'shoot', 'shrine', 'heal',
                    'spare', 'kill', 'ui', 'uiMove', 'soul', 'die', 'boss',
                    'block', 'dash', 'pickup', 'gate', 'enemyTelegraph', 'enemyAttack'])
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

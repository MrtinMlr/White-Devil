// White Devil browser E2E (audit6 smoke + audit7 playthrough).
// Serves the repo over http, launches headless Chrome/Chromium, drives
// it over CDP with Node's built-in WebSocket + fetch. No Playwright /
// Puppeteer install: CI runners ship google-chrome, locally any Chrome
// works (CHROME_BIN overrides). Without a browser it SKIPS (exit 0)
// unless --require is passed (CI passes it, so a missing browser fails
// loudly there instead of silently passing).
//   node tests/e2e.mjs [--require]
//
// Audit7 playthrough path: new game (real mouse click) -> real-keyboard
// drive through Frostfall's opening -> shortcut door opened with real
// E -> boss arena entered on foot, guardian identity asserted
// (id/name/hp, not just presence) -> killed with real attack keys
// (debug assist only: boss hp/armor lowered + hero hp topped up, so
// the kill/reward/gate path is exercised without a flaky full fight)
// -> reward asserted (bossesDead, Holy Seal ability, boss soul item,
// souls, gate open) -> walk through the gate into Cathedral on real
// keys -> Pale Bishop identity asserted there. Audio runs UNMUTED:
// context running, real buffers decoded, a music asset decoded via
// decodeAudioData. Map pan, bag compare/filter sync and the touch
// layout editor are exercised with real mouse input; screenshots land
// in shots/v82/.
import http from 'node:http';
import { spawn, execFileSync } from 'node:child_process';
import { readFile, mkdtemp, rm, readdir, mkdir, writeFile }
  from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { tmpdir, homedir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const requireBrowser = process.argv.includes('--require');
let pass = 0, fail = 0;
const ok = (name, cond, extra = '') => {
  if (cond) { pass++; console.log('ok', name); }
  else { fail++; console.log('FAIL', name, extra); }
};

async function findChrome() {
  const candidates = [process.env.CHROME_BIN, 'google-chrome',
    'google-chrome-stable', 'chromium', 'chromium-browser'];
  for (const c of candidates) {
    if (!c) continue;
    try {
      const p = c.includes('/') ? c
        : execFileSync('which', [c], { encoding: 'utf8' }).trim();
      if (p && existsSync(p)) return p;
    } catch { /* keep looking */ }
  }
  try { // playwright browser cache, if present
    const dir = path.join(homedir(), '.cache/ms-playwright');
    for (const d of await readdir(dir)) {
      for (const rel of ['chrome-linux/chrome',
        'chrome-headless-shell-linux64/chrome-headless-shell',
        'chrome-linux/headless_shell']) {
        const p = path.join(dir, d, rel);
        if (existsSync(p)) return p;
      }
    }
  } catch { /* no cache */ }
  if (existsSync('/opt/meta-chromium/chrome'))
    return '/opt/meta-chromium/chrome';
  return null;
}

const MIME = { '.html': 'text/html', '.js': 'text/javascript',
  '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json',
  '.ogg': 'audio/ogg', '.png': 'image/png', '.svg': 'image/svg+xml' };
const server = http.createServer(async (req, res) => {
  try {
    let p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    if (p === '/') p = '/index.html';
    const file = path.join(root, p);
    if (!file.startsWith(root)) { res.writeHead(403); return res.end(); }
    const data = await readFile(file);
    res.writeHead(200, { 'content-type':
      MIME[path.extname(file)] || 'application/octet-stream' });
    res.end(data);
  } catch { res.writeHead(404); res.end('not found'); }
});
await new Promise(r => server.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${server.address().port}`;

const chrome = await findChrome();
if (!chrome) {
  console.log('SKIP e2e: no Chrome/Chromium found (set CHROME_BIN)');
  server.close();
  process.exit(requireBrowser ? 1 : 0);
}
console.log('e2e browser:', chrome);

const profile = await mkdtemp(path.join(tmpdir(), 'wd-e2e-'));
const dbgPort = 9300 + Math.floor(Math.random() * 500);
const proc = spawn(chrome, ['--headless=new', '--no-sandbox',
  '--disable-gpu', '--disable-dev-shm-usage',
  // audit7: NO --mute-audio — the decode/context checks below must
  // prove the real unmuted audio path, not a muted mock.
  '--autoplay-policy=no-user-gesture-required',
  '--window-size=1280,720', `--remote-debugging-port=${dbgPort}`,
  `--user-data-dir=${profile}`, `${base}/index.html?debug=1`],
  { stdio: ['ignore', 'ignore', 'pipe'] });
let chromeErr = '';
proc.stderr.on('data', d => { chromeErr += d; });

const sleep = ms => new Promise(r => setTimeout(r, ms));
async function waitFor(fn, label, timeout = 20000) {
  const t0 = Date.now();
  while (Date.now() - t0 < timeout) {
    try { const v = await fn(); if (v) return v; } catch { /* retry */ }
    await sleep(150);
  }
  throw new Error('timeout: ' + label);
}

let ws, msgId = 0;
const pending = new Map(), pageErrors = [];
function cdp(method, params = {}) {
  return new Promise((resolve, reject) => {
    const id = ++msgId;
    pending.set(id, { resolve, reject });
    ws.send(JSON.stringify({ id, method, params }));
  });
}
async function evaluate(expr) {
  const r = await cdp('Runtime.evaluate', { expression: expr,
    awaitPromise: true, returnByValue: true });
  if (r.exceptionDetails)
    throw new Error('evaluate: ' +
      (r.exceptionDetails.exception?.description || expr));
  return r.result?.value;
}
const key = async (type, k, code, vk) => cdp('Input.dispatchKeyEvent',
  { type, key: k, code, windowsVirtualKeyCode: vk });
const tap = async (k, code, vk, holdMs = 90) => {
  await key('keyDown', k, code, vk);
  await sleep(holdMs);
  await key('keyUp', k, code, vk);
};
const mouse = async (type, x, y) => cdp('Input.dispatchMouseEvent',
  { type, x, y, button: 'left', clickCount: type === 'mousePressed' ? 1 : 0 });
async function clickEl(selector) {
  const c = await evaluate(`(() => { const el = document.querySelector(
    ${JSON.stringify(selector)}); if (!el) return null;
    const r = el.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`);
  if (!c) throw new Error('clickEl missing: ' + selector);
  await mouse('mousePressed', c.x, c.y);
  await sleep(60);
  await mouse('mouseReleased', c.x, c.y);
  await sleep(120);
  return c;
}
async function shot(name) {
  try {
    const dir = path.join(root, 'shots', 'v83');
    await mkdir(dir, { recursive: true });
    const r = await cdp('Page.captureScreenshot', { format: 'png' });
    await writeFile(path.join(dir, name), Buffer.from(r.data, 'base64'));
    console.log('shot', 'shots/v83/' + name);
  } catch (e) { console.log('shot failed', name, e.message); }
}
// Real-keyboard drive to the right: hold ArrowRight, jump when stuck,
// attack when an enemy is close ahead, heal when hurt. Used for the
// opening stretch, arena entry and the gate walk — the traversal
// between checkpoints is genuinely played, not teleported.
async function driveRight(until, label, timeout = 45000) {
  const t0 = Date.now();
  let lastX = await evaluate('WD.P.x'), lastProgress = Date.now();
  await key('keyDown', 'ArrowRight', 'ArrowRight', 39);
  try {
    while (Date.now() - t0 < timeout) {
      const s = await evaluate(`({ x: WD.P.x, hp: WD.P.hp,
        maxhp: WD.P.maxhp, flasks: WD.P.flasks, state: WD.state,
        region: WD.G.region, dead: !!WD.P.dead,
        foe: WD.enemies().some(e => !e.dead &&
          e.x > WD.P.x && e.x - WD.P.x < 78 &&
          Math.abs(e.y - WD.P.y) < 70) })`);
      if (await until(s)) return s;
      if (s.dead || s.state !== 'play') {
        await sleep(400);
        continue;
      }
      if (s.x > lastX + 6) { lastX = s.x; lastProgress = Date.now(); }
      if (s.foe) await tap('j', 'KeyJ', 74, 70);
      if (s.hp < s.maxhp * 0.4 && s.flasks > 0)
        await tap('q', 'KeyQ', 81, 70);
      if (Date.now() - lastProgress > 1100) {
        await tap(' ', 'Space', 32, 160); // jump the obstacle/gap
        lastProgress = Date.now();
      }
      await sleep(130);
    }
    throw new Error('driveRight timeout: ' + label);
  } finally {
    await key('keyUp', 'ArrowRight', 'ArrowRight', 39);
  }
}

try {
  const target = await waitFor(async () => {
    const list = await (await fetch(
      `http://127.0.0.1:${dbgPort}/json/list`)).json();
    return list.find(t => t.type === 'page' && t.webSocketDebuggerUrl);
  }, 'devtools target');
  ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((res, rej) => {
    ws.onopen = res; ws.onerror = rej;
  });
  ws.onmessage = ev => {
    const m = JSON.parse(ev.data);
    if (m.id && pending.has(m.id)) {
      const { resolve, reject } = pending.get(m.id);
      pending.delete(m.id);
      m.error ? reject(new Error(m.error.message)) : resolve(m.result);
    } else if (m.method === 'Runtime.exceptionThrown') {
      pageErrors.push(m.params.exceptionDetails.exception?.description ||
        m.params.exceptionDetails.text);
    } else if (m.method === 'Runtime.consoleAPICalled' &&
        m.params.type === 'error') {
      const txt = m.params.args.map(a => a.value || a.description || '')
        .join(' ');
      if (!/ERR_|fonts|favicon/i.test(txt)) pageErrors.push(txt);
    }
  };
  await cdp('Runtime.enable');
  await cdp('Page.enable');

  await waitFor(() => evaluate('window.__wdReady === true'), 'boot ready');
  ok('e2e boot: ready, menu state, debug tools on localhost',
    await evaluate(`WD.state === 'menu' &&
      !document.getElementById('menu').classList.contains('hidden')`));

  // --- keyboard nav: arrows move the focus ring in the menu (#89)
  await tap('ArrowDown', 'ArrowDown', 40);
  ok('e2e menu nav: arrow key moves focus ring',
    await evaluate(`!!document.querySelector('#menu .navFocus')`));
  // --- new game: confirm card (difficulty + overwrite guard, #92)
  await clickEl('#newBtn');
  await sleep(250);
  ok('e2e new game: confirm card with difficulty select',
    await evaluate(`!!document.getElementById('newGameCard') &&
      document.querySelectorAll('[data-diff]').length === 4`));
  await clickEl('#ngConfirm');
  await waitFor(() => evaluate(
    `WD.state === 'play' || WD.state === 'story'`), 'new game starts');
  if (await evaluate(`WD.state === 'story'`))
    await clickEl('#storyOk');
  await waitFor(() => evaluate(`WD.state === 'play'`), 'story dismissed');
  ok('e2e new game: enters play in frostfall',
    await evaluate(`WD.G.region === 'frostfall' && WD.P.hp > 0`));
  await evaluate('advanceTime(4000)'); // skip entry cinematic

  // --- unmuted audio: context running + real decoded buffers + a
  // music asset decoded through decodeAudioData (not a mock context)
  const audioInfo = await waitFor(async () => {
    const v = await evaluate(`import('./js/audio.js')
      .then(m => m.audioState())`);
    return v && v.buffers > 0 ? v : null;
  }, 'audio buffers decoded', 30000).catch(() => null);
  ok('e2e audio unmuted: context running, buffers decoded',
    !!audioInfo && audioInfo.contextState === 'running' &&
    audioInfo.muted === false && audioInfo.buffers > 0,
    JSON.stringify(audioInfo));
  const decoded = await evaluate(`(async () => {
    const m = await import('./js/audio.js');
    const ac = m.AudioSys.AC;
    if (!ac) return null;
    const buf = await (await fetch('assets/audio/music/frostfall.ogg'))
      .arrayBuffer();
    const audio = await ac.decodeAudioData(buf);
    return { duration: audio.duration, channels: audio.numberOfChannels,
      sampleRate: audio.sampleRate, state: ac.state };
  })()`).catch(e => ({ error: e.message }));
  ok('e2e audio decode: frostfall music decodes to real PCM',
    !!decoded && decoded.duration > 5 && decoded.channels >= 1 &&
    decoded.state === 'running', JSON.stringify(decoded));

  // --- real-input opening drive (movement/jump/attack in one path)
  const x0 = await evaluate('WD.P.x');
  const driven = await driveRight(s => s.x >= x0 + 650,
    'opening stretch', 60000);
  ok('e2e playthrough: real keys drive the opening stretch',
    driven.x >= x0 + 650, `x ${x0} -> ${Math.round(driven.x)}`);
  await shot('playthrough-opening.png');

  // --- map: opens, zoom + drag-pan with real mouse
  await evaluate(`document.getElementById('mapIcon').click()`);
  await sleep(900); // map data lazy-loads region modules
  const mapInfo = await evaluate(`({
    open: !document.getElementById('mapPanel').classList.contains('hidden'),
    rooms: document.querySelectorAll('.wd-room').length,
    segs: document.querySelectorAll('.wd-room span').length,
    icons: document.querySelectorAll('.wd-roomIco').length })`);
  ok('e2e map: opens with room cells, geometry and icons',
    mapInfo.open && mapInfo.rooms > 0 && mapInfo.icons > 0,
    JSON.stringify(mapInfo));
  await clickEl('[data-zoom="in"]');
  await sleep(250);
  const stage = await evaluate(`(() => { const r = document
    .querySelector('.wd-mapStage').getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`);
  await mouse('mousePressed', stage.x, stage.y);
  await mouse('mouseMoved', stage.x - 90, stage.y - 40);
  await mouse('mouseMoved', stage.x - 140, stage.y - 60);
  await mouse('mouseReleased', stage.x - 140, stage.y - 60);
  await sleep(200);
  const mapTransform = await evaluate(
    `document.getElementById('wdMapWorld').style.transform`);
  ok('e2e map: drag pans the zoomed world',
    /translate\(-?\d/.test(mapTransform) &&
    !mapTransform.startsWith('translate(0px, 0px)'), mapTransform);
  await shot('map-pan.png');
  await tap('Escape', 'Escape', 27, 80);
  await sleep(300);

  // --- bag: real compare numbers + filter/selection sync
  await tap('i', 'KeyI', 73, 80);
  await sleep(500);
  await evaluate(`document.querySelector('[data-bagview="weapons"]')
    ?.click()`);
  await sleep(300);
  const bagInfo = await evaluate(`({
    open: !document.getElementById('bagPanel').classList.contains('hidden'),
    compare: document.querySelector('.wd-compare')?.textContent || '',
    sel: document.querySelectorAll('.wd-slot.sel').length })`);
  ok('e2e bag: weapon compare shows real derived damage',
    bagInfo.open && /Combo|کمبو/.test(bagInfo.compare) &&
    /\d+/.test(bagInfo.compare) && bagInfo.sel >= 1,
    JSON.stringify(bagInfo).slice(0, 200));
  await evaluate(`(() => { const sel = document
    .querySelector('[data-bagtool="filter"]');
    sel.value = 'missing';
    sel.dispatchEvent(new Event('change')); })()`);
  await sleep(300);
  const filterSync = await evaluate(`({
    selInGrid: !!document.querySelector('.wd-slotgrid .wd-slot.sel'),
    detail: document.querySelector('.wd-lore h4')?.textContent || '' })`);
  ok('e2e bag: filter keeps selection inside the visible grid',
    filterSync.selInGrid && filterSync.detail.length > 0,
    JSON.stringify(filterSync));
  await shot('bag-weapons.png');
  // relic delta + build presets + set progress (Sets tab)
  await evaluate(`document.querySelector('[data-bagview="relics"]')
    ?.click()`);
  await sleep(300);
  const relicCmp = await evaluate(
    `document.querySelector('.wd-compare')?.textContent || ''`);
  ok('e2e bag: relic compare shows derived-stat delta',
    /If worn|If removed|If it fit|با پوشیدنش|با برداشتنش|اگر جا می‌شد/
      .test(relicCmp), relicCmp.slice(0, 160));
  await evaluate(`document.querySelector('[data-bagview="sets"]')
    ?.click()`);
  await sleep(300);
  const setsInfo = await evaluate(`({
    presets: document.querySelectorAll('[data-bpsave]').length,
    setProgress: /Worn \\d+\\/3|پوشیده/.test(
      document.getElementById('bagBody').textContent) })`);
  await evaluate(`document.querySelector('[data-bpsave="0"]').click()`);
  await sleep(250);
  const presetSaved = await evaluate(`!!document
    .querySelector('[data-bpload="0"]')`);
  await evaluate(`document.querySelector('[data-bpload="0"]')?.click()`);
  await sleep(250);
  ok('e2e bag: build presets save/load + set progress line',
    setsInfo.presets === 3 && setsInfo.setProgress && presetSaved,
    JSON.stringify(setsInfo));
  await shot('bag-sets.png');
  await tap('Escape', 'Escape', 27, 80);
  await sleep(300);
  if (await evaluate(`WD.state !== 'play'`))
    await evaluate(`WD.G.state = 'play'`);

  // --- shortcut door: checkpoint to its far side, open with real E
  await evaluate('WD.teleport(3880); advanceTime(1500)');
  await tap('e', 'KeyE', 69, 120);
  await sleep(400);
  ok('e2e shortcut: far-side E opens the frozen pass door',
    await evaluate(`(WD.G.progress.extras.shortcuts || [])
      .includes('frostfall-door')`));

  // --- boss: enter the arena on foot, identity, real-attack kill
  const bossHome = await evaluate('WD.boss() ? WD.boss().x : null');
  ok('e2e boss: guardian spawned with canonical id',
    await evaluate(`WD.boss()?.id === 'frost-guardian'`),
    'boss x=' + bossHome);
  // checkpoint past the miniboss lock-in, then enter on foot
  await evaluate(`WD.teleport(${bossHome - 170}); advanceTime(1200)`);
  const soulsBefore = await evaluate('WD.P.souls');
  await driveRight(async () =>
    await evaluate('!!WD.boss()?.awake'), 'arena entry', 40000);
  const bossInfo = await evaluate(`({ id: WD.boss().id,
    name: WD.boss().name, hp: WD.boss().hp, maxhp: WD.boss().maxhp,
    awake: WD.boss().awake, arena: WD.boss().arena })`);
  ok('e2e boss: awake in arena with real hp/name/arena',
    bossInfo.id === 'frost-guardian' && bossInfo.awake &&
    bossInfo.maxhp > 100 && !!bossInfo.name &&
    bossInfo.arena[1] > bossInfo.arena[0], JSON.stringify(bossInfo));
  await shot('boss-arena.png');
  // debug assist (documented above): lower hp/armor, top hero hp —
  // movement, facing and every killing blow are real key input.
  await evaluate(`WD.boss().hp = 34; WD.boss().armor = 0;
    WD.boss().armorBroken = true;`);
  const killT0 = Date.now();
  let bossDead = false;
  while (Date.now() - killT0 < 90000 && !bossDead) {
    const s = await evaluate(`({ px: WD.P.x, bx: WD.boss()?.x,
      dead: !!WD.boss()?.dead, hp: WD.boss()?.hp,
      state: WD.state, pdead: !!WD.P.dead })`);
    if (s.dead) { bossDead = true; break; }
    await evaluate('WD.P.hp = WD.P.maxhp; WD.P.ifr = Math.max(WD.P.ifr, 0.2)');
    if (s.state === 'story') { // v9 boss pre-dialogue card: real click
      await evaluate(`document.getElementById('storyOk')?.click()`);
      await sleep(400); continue; }
    if (s.pdead || s.state !== 'play') { await sleep(500); continue; }
    const dx = s.bx - s.px;
    if (Math.abs(dx) > 52) {
      const dir = dx > 0 ? ['ArrowRight', 'ArrowRight', 39]
        : ['ArrowLeft', 'ArrowLeft', 37];
      await key('keyDown', ...dir);
      await sleep(220);
      await key('keyUp', ...dir);
    } else {
      // face the boss, then swing
      const dir = dx >= 0 ? ['ArrowRight', 'ArrowRight', 39]
        : ['ArrowLeft', 'ArrowLeft', 37];
      await key('keyDown', ...dir);
      await sleep(50);
      await key('keyUp', ...dir);
      await tap('j', 'KeyJ', 74, 80);
      await sleep(420);
    }
  }
  ok('e2e boss: killed with real attack keys', bossDead,
    'hp=' + await evaluate('WD.boss()?.hp'));
  await sleep(600);
  const reward = await evaluate(`({
    bossesDead: WD.G.progress.bossesDead,
    abilities: WD.G.progress.abilities,
    soulItem: WD.G.progress.items.gate_guardian_soul || 0,
    souls: WD.P.souls, gateOpen: !!WD.G.gateOpen })`);
  ok('e2e boss reward: dead recorded, Holy Seal + soul item + gate open',
    reward.bossesDead.includes('frost-guardian') &&
    reward.abilities.includes('holy-seal') && reward.soulItem >= 1 &&
    reward.souls > soulsBefore && reward.gateOpen,
    JSON.stringify(reward));

  // --- walk through the gate into Cathedral on real keys
  await driveRight(s => s.region === 'cathedral',
    'gate walk to cathedral', 60000);
  await sleep(800);
  const cath = await evaluate(`({ region: WD.G.region,
    bossId: WD.boss()?.id || null,
    miniboss: WD.enemies().find(e => e.miniboss)?.id ||
      WD.G.regionData?.miniboss?.id || null,
    abilities: WD.G.progress.abilities })`);
  ok('e2e playthrough: gate walk lands in cathedral, Pale Bishop is boss',
    cath.region === 'cathedral' && cath.bossId === 'pale-bishop' &&
    cath.miniboss !== 'pale-bishop' &&
    cath.abilities.includes('holy-seal'), JSON.stringify(cath));
  await shot('cathedral-arrival.png');

  // --- remaining regions load with canonical boss identity
  for (const [region, bossId] of [['crimson', null],
      ['ashen', 'ashen-warden'], ['abyss', 'abyss-sovereign'],
      ['frostfall', null]]) {
    await evaluate(`WD.loadRegion('${region}')`);
    await evaluate('advanceTime(2500)');
    const info = await evaluate(`({ region: WD.G.region,
      bossId: WD.boss()?.id || null,
      enemies: WD.enemies().filter(e => !e.dead).length,
      hp: WD.P.hp })`);
    // frostfall boss stays dead from the playthrough kill
    ok(`e2e region ${region}: loads, boss identity ${bossId || 'none/dead'}`,
      info.region === region && info.enemies > 0 && info.hp > 0 &&
      info.bossId === bossId, JSON.stringify(info));
  }

  // --- touch layout editor: drag a button, position persists
  await evaluate(`document.getElementById('touchEditBtn').click()`);
  await sleep(300);
  const btn = await evaluate(`(() => { const el =
    document.getElementById('bAtk'); const r = el.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2,
      editing: document.getElementById('touch')
        .classList.contains('editing') }; })()`);
  await mouse('mousePressed', btn.x, btn.y);
  await mouse('mouseMoved', btn.x - 160, btn.y - 90);
  await mouse('mouseMoved', btn.x - 220, btn.y - 130);
  await mouse('mouseReleased', btn.x - 220, btn.y - 130);
  await sleep(250);
  const layout = await evaluate(`JSON.parse(
    localStorage.getItem('wd-set') || '{}').touchLayout || {}`);
  ok('e2e touch editor: dragged button position saved',
    btn.editing && !!layout.bAtk &&
    Number.isFinite(layout.bAtk.x) && Number.isFinite(layout.bAtk.y),
    JSON.stringify(layout));
  await shot('touch-editor.png');
  await clickEl('#touchEditDone');
  await sleep(200);
  ok('e2e touch editor: Done exits editing',
    await evaluate(`!document.getElementById('touch')
      .classList.contains('editing')`));

  // socket preview at the shrine: hover a gem, preview prices it
  await evaluate('WD.G.ui.openShrine(null)');
  await sleep(500);
  const gemBtn = await evaluate(`(() => { const el = document
    .querySelector('[data-sockprev]'); if (!el) return null;
    const r = el.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`);
  if (gemBtn) {
    await mouse('mouseMoved', gemBtn.x, gemBtn.y);
    await sleep(300);
  }
  const sockPrev = await evaluate(
    `document.querySelector('.wd-sockPrev')?.textContent || ''`);
  ok('e2e shrine: socket preview shows effect + combo delta',
    /Combo|کمبو/.test(sockPrev) && /\d+ → \d+/.test(sockPrev),
    sockPrev.slice(0, 160));
  await shot('shrine-socket-preview.png');

  // --- gem touch preview: tap previews, second tap confirms (#89)
  const touchPrev = await evaluate(`(() => {
    const b = document.querySelector('[data-sockprev]');
    if (!b) return null;
    const opts = { bubbles: true, pointerType: 'touch', pointerId: 7 };
    b.dispatchEvent(new PointerEvent('pointerdown', opts));
    b.click();
    const afterFirst = document.querySelector('.wd-sockPrev')?.textContent || '';
    return { afterFirst, armed: b.dataset.armed === '1' };
  })()`);
  ok('e2e shrine: touch tap previews gem without socketing',
    !!touchPrev && /Combo|کمبو/.test(touchPrev.afterFirst) &&
    touchPrev.armed, JSON.stringify(touchPrev));

  // --- portrait gate + touch emulation (audit9 #110): coarse pointer
  // in portrait must freeze behind the rotate page; landscape resumes.
  await cdp('Emulation.setTouchEmulationEnabled',
    { enabled: true, maxTouchPoints: 5 });
  await cdp('Emulation.setDeviceMetricsOverride',
    { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
  await sleep(700);
  ok('e2e portrait gate: rotate page up on coarse portrait',
    await evaluate(`document.getElementById('rotate')
      .classList.contains('on')`));
  await shot('portrait-gate.png');
  await cdp('Emulation.setDeviceMetricsOverride',
    { width: 844, height: 390, deviceScaleFactor: 2, mobile: true });
  await sleep(700);
  ok('e2e portrait gate: landscape releases the gate',
    await evaluate(`!document.getElementById('rotate')
      .classList.contains('on')`));
  await cdp('Emulation.clearDeviceMetricsOverride');
  await cdp('Emulation.setTouchEmulationEnabled', { enabled: false });

  ok('e2e: no page errors', pageErrors.length === 0,
    pageErrors.slice(0, 3).join(' | '));
} catch (e) {
  fail++;
  console.log('FAIL e2e harness:', e.message);
  if (chromeErr) console.log(chromeErr.slice(-600));
} finally {
  try { ws?.close(); } catch { /* already closed */ }
  proc.kill('SIGKILL');
  server.close();
  await rm(profile, { recursive: true, force: true }).catch(() => {});
}
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);

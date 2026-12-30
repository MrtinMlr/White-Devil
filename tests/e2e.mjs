// White Devil browser E2E (audit6) — zero dependencies.
// Serves the repo over http, launches headless Chrome/Chromium, drives
// it over CDP with Node's built-in WebSocket + fetch. No Playwright /
// Puppeteer install: CI runners ship google-chrome, locally any Chrome
// works (CHROME_BIN overrides). Without a browser it SKIPS (exit 0)
// unless --require is passed (CI passes it, so a missing browser fails
// loudly there instead of silently passing).
//   node tests/e2e.mjs [--require]
import http from 'node:http';
import { spawn, execFileSync } from 'node:child_process';
import { readFile, mkdtemp, rm, readdir } from 'node:fs/promises';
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
  '--disable-gpu', '--disable-dev-shm-usage', '--mute-audio',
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

  await evaluate(`document.getElementById('newBtn').click()`);
  await waitFor(() => evaluate(
    `WD.state === 'play' || WD.state === 'story'`), 'new game starts');
  if (await evaluate(`WD.state === 'story'`))
    await evaluate(`document.getElementById('storyOk').click()`);
  await waitFor(() => evaluate(`WD.state === 'play'`), 'story dismissed');
  ok('e2e new game: enters play in frostfall',
    await evaluate(`WD.G.region === 'frostfall' && WD.P.hp > 0`));
  await evaluate('advanceTime(4000)'); // skip entry cinematic
  const x0 = await evaluate('WD.P.x');
  await key('keyDown', 'ArrowRight', 'ArrowRight', 39);
  await sleep(1400);
  await key('keyUp', 'ArrowRight', 'ArrowRight', 39);
  const x1 = await evaluate('WD.P.x');
  ok('e2e movement: holding right moves the hero', x1 > x0 + 80,
    `x ${x0} -> ${x1}`);
  await key('keyDown', ' ', 'Space', 32);
  await sleep(120);
  const airborne = await evaluate('!WD.P.onG || WD.P.vy < 0');
  await key('keyUp', ' ', 'Space', 32);
  ok('e2e jump: space leaves the ground', airborne);
  await sleep(700);
  await key('keyDown', 'j', 'KeyJ', 74);
  await sleep(150);
  const attacking = await evaluate('WD.P.atkT !== undefined');
  await key('keyUp', 'j', 'KeyJ', 74);
  ok('e2e attack: J swings', attacking);
  await sleep(600);

  await evaluate(`document.getElementById('mapIcon').click()`);
  await sleep(900); // map data lazy-loads region modules
  const mapInfo = await evaluate(`({
    open: !document.getElementById('mapPanel').classList.contains('hidden'),
    rooms: document.querySelectorAll('.wd-room').length })`);
  ok('e2e map: opens with room cells', mapInfo.open && mapInfo.rooms > 0,
    JSON.stringify(mapInfo));
  await key('keyDown', 'Escape', 'Escape', 27);
  await key('keyUp', 'Escape', 'Escape', 27);
  await sleep(300);

  for (const region of ['cathedral', 'crimson', 'ashen', 'abyss',
      'frostfall']) {
    await evaluate(`WD.loadRegion('${region}')`);
    await evaluate('advanceTime(2500)');
    const info = await evaluate(`JSON.parse(render_game_to_text())`);
    ok(`e2e region ${region}: loads, enemies present, state renders`,
      info.region === region && info.enemies.length > 0 &&
      info.player.hp > 0, JSON.stringify(info).slice(0, 160));
  }

  // boss arena smoke: teleport to the guardian, let it wake
  await evaluate('WD.teleport(4250); advanceTime(3000)');
  const boss = await evaluate(
    `WD.boss() ? { awake: WD.boss().awake, hp: WD.boss().hp } : null`);
  ok('e2e boss: guardian present in arena', !!boss && boss.hp > 0,
    JSON.stringify(boss));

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

// v8.3 screenshots: phone portrait rotate, phone landscape game+HUD,
// desktop menu, bag, settings FA. Zero-dep CDP, same pattern as e2e.
//   node tools/shots-v83.mjs
import http from 'node:http';
import { spawn, execFileSync } from 'node:child_process';
import { readFile, mkdtemp, rm, mkdir, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { tmpdir, homedir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const MIME = { '.html': 'text/html', '.js': 'text/javascript',
  '.css': 'text/css', '.json': 'application/json',
  '.webmanifest': 'application/manifest+json',
  '.ogg': 'audio/ogg', '.png': 'image/png', '.woff2': 'font/woff2' };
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
  } catch { res.writeHead(404); res.end(); }
});
await new Promise(r => server.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${server.address().port}`;

let chrome = process.env.CHROME_BIN;
if (!chrome) {
  for (const c of ['google-chrome', 'chromium', 'chromium-browser']) {
    try { chrome = execFileSync('which', [c],
      { encoding: 'utf8' }).trim(); if (chrome) break; } catch {}
  }
}
if (!chrome) {
  const dir = path.join(homedir(),
    '.cache/ms-playwright/chromium_headless_shell-1260/' +
    'chrome-headless-shell-linux64/chrome-headless-shell');
  if (existsSync(dir)) chrome = dir;
  else if (existsSync('/opt/meta-chromium/chrome'))
    chrome = '/opt/meta-chromium/chrome';
}
if (!chrome) { console.log('no chrome'); process.exit(1); }

const profile = await mkdtemp(path.join(tmpdir(), 'wd-shots-'));
const port = 9400 + Math.floor(Math.random() * 400);
const proc = spawn(chrome, ['--headless=new', '--no-sandbox',
  '--disable-gpu', '--disable-dev-shm-usage',
  '--autoplay-policy=no-user-gesture-required',
  '--window-size=1280,720', `--remote-debugging-port=${port}`,
  `--user-data-dir=${profile}`,
  `${base}/index.html?debug=1&demo=1&rich=1&menu=1`],
  { stdio: ['ignore', 'ignore', 'pipe'] });
const sleep = ms => new Promise(r => setTimeout(r, ms));
let ws, id = 0; const pending = new Map();
const cdp = (method, params = {}) => new Promise((res, rej) => {
  const i = ++id; pending.set(i, { res, rej });
  ws.send(JSON.stringify({ id: i, method, params }));
});
async function evaluate(expr) {
  const r = await cdp('Runtime.evaluate', { expression: expr,
    awaitPromise: true, returnByValue: true });
  if (r.exceptionDetails) throw new Error(
    r.exceptionDetails.exception?.description || expr);
  return r.result?.value;
}
async function shot(name) {
  const dir = path.join(root, 'shots', 'v83');
  await mkdir(dir, { recursive: true });
  const r = await cdp('Page.captureScreenshot', { format: 'png' });
  await writeFile(path.join(dir, name), Buffer.from(r.data, 'base64'));
  console.log('shot shots/v83/' + name);
}
try {
  let target;
  for (let i = 0; i < 80 && !target; i++) {
    try {
      const list = await (await fetch(
        `http://127.0.0.1:${port}/json/list`)).json();
      target = list.find(t => t.type === 'page');
    } catch {}
    await sleep(200);
  }
  ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise(r => { ws.onopen = r; });
  ws.onmessage = ev => {
    const m = JSON.parse(ev.data);
    if (m.id && pending.has(m.id)) {
      const { res, rej } = pending.get(m.id);
      pending.delete(m.id);
      m.error ? rej(new Error(m.error.message)) : res(m.result);
    }
  };
  await cdp('Page.enable'); await cdp('Runtime.enable');
  for (let i = 0; i < 80; i++) {
    if (await evaluate('window.__wdReady === true')) break;
    await sleep(250);
  }
  await sleep(600);
  await shot('desktop-menu.png');
  // bag (rich demo save)
  await evaluate(`WD.G.state='play'; WD.G.ui.openPanel('bag')`);
  await sleep(500);
  await shot('desktop-bag.png');
  // settings FA
  await evaluate(`document.getElementById('langBtn').click()`);
  await sleep(300);
  await evaluate(`WD.G.state='menu'; WD.G.ui.show('settings')`);
  await sleep(500);
  await shot('settings-fa.png');
  await evaluate(`document.getElementById('langBtn').click()`);
  // phone landscape game + HUD + touch
  await cdp('Emulation.setTouchEmulationEnabled',
    { enabled: true, maxTouchPoints: 5 });
  await cdp('Emulation.setDeviceMetricsOverride',
    { width: 844, height: 390, deviceScaleFactor: 2, mobile: true });
  await evaluate(`WD.G.state='play'; WD.G.ui.show(null);
    document.getElementById('touch').classList.add('on')`);
  await sleep(700);
  await shot('phone-landscape-game.png');
  const fps = await evaluate(`new Promise(res => {
    let n = 0; const t0 = performance.now();
    const tick = () => { n++;
      if (performance.now() - t0 < 2000) requestAnimationFrame(tick);
      else res(Math.round(n / ((performance.now() - t0) / 1000))); };
    requestAnimationFrame(tick); })`);
  console.log('fps (headless, phone landscape):', fps);
  // phone portrait rotate gate
  await cdp('Emulation.setDeviceMetricsOverride',
    { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
  await sleep(800);
  await shot('phone-portrait-rotate.png');
} finally {
  try { ws?.close(); } catch {}
  proc.kill('SIGKILL');
  server.close();
  await rm(profile, { recursive: true, force: true }).catch(() => {});
}

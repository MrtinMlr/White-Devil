import { G, P, QUALITY } from '../core/state.js';
import { W, H, clamp, lerp, rnd, rndFx } from '../core/utils.js';
import { WORLD, GY, traps, movers, pickups, secrets, npcs, loadRegion } from '../world/level.js';
import { updatePlayer, hurtPlayer } from '../entities/player.js';
import { pointHitsPlatform } from './physics.js';
import { updateEnemy } from '../entities/enemies.js';
import { setMusicIntensity, sfx } from '../audio.js';
import { burst, POOL } from '../systems/particles.js';
import { updateHUD, toast } from '../ui/hud.js';
import { latchInputs } from '../input.js';
import { draw } from '../render.js';
import { saveProgress } from '../systems/save.js';
import { ITEMS, RELICS } from '../systems/progression.js';
// Fixed 60Hz simulation: two-tier AI (audit2 #6), traps, pickups, secrets,
// soul echo, region transitions with lazy loading, staged tutorial.
let transitioning = false;
const TUTORIAL = [
  { fa: 'حرکت: ←→ یا آنالوگ', en: 'Move: ←→ or stick', done: () => Math.abs(P.vx) > 120 },
  { fa: 'پرش: Space', en: 'Jump: Space', done: () => !P.onG },
  { fa: 'حمله: J — نگه دار برای ضربه سنگین', en: 'Attack: J — hold for heavy', done: () => P.atkT !== undefined },
  { fa: 'غلت: K — از میان ضربه‌ها رد شو', en: 'Roll: K — through attacks', done: () => P.rollT !== undefined },
  { fa: 'دفاع: L — لحظه آخر بزن تا دفع کنی', en: 'Block: L — tap late to parry', done: () => P.block > 0 },
  { fa: 'تعامل: E — زیارتگاه، مردم، دروازه', en: 'Interact: E — shrines, people, gates', done: () => false },
];
function gateOpen() {
  const d = G.regionData; if (!d) return false;
  const pr = G.progress;
  if (d.gate?.kind === 'boss') return G.bossDead;
  if (d.gate?.kind === 'seal') return G.bossDead || !!pr?.abilities.includes('holy-seal') && G.bossDead;
  if (d.gate?.kind === 'dash') return !!pr?.abilities.includes('shadow-dash');
  return true;
}
async function transition(to) {
  if (transitioning) return; transitioning = true;
  try {
    if (to === 'ending') { G.ui.showEnding?.(); return; }
    await loadRegion(to);
    const d = G.regionData;
    toast(d.name[G.lang] + ' — ' + (d.subtitle?.[G.lang] || ''));
    if (d.story?.intro) G.ui.storyCard?.(d.name[G.lang], d.story.intro[G.lang]);
    saveProgress();
  } finally { transitioning = false; }
}
export function update(dt) { G.time += dt;
  if (G.state === 'play' && !G.loading) {
    G.playTime = (G.playTime || 0) + dt;
    P.noise = P.onG && Math.abs(P.vx) > 200 ? 1 : P.atkT !== undefined ? 0.8 : 0.2;
    updatePlayer(dt);
    // two-tier AI: full near, light far (timers tick, state preserved)
    G.enemies.forEach(e => { if (e.dead) return;
      if (Math.abs(e.x - P.x) < 980) updateEnemy(e, dt);
      else { e.cd = Math.max(0, e.cd - dt); e.hurt = Math.max(0, e.hurt - dt);
        e.st += dt; if (e.alert > 0) e.alert = Math.max(0, e.alert - dt * 0.5); } });
    if (G.boss && !G.boss.dead) updateEnemy(G.boss, dt);
    if (G.combatT > 0) { G.combatT -= dt;
      if (!G.boss || !G.boss.awake || G.bossDead)
        setMusicIntensity(G.combatT > 0 ? 1 : 0); }
    // movers ping-pong
    movers.forEach(m => { const ph = (G.time / (m.period || 3) + (m.ph || 0)) % 2;
      const k = ph < 1 ? ph : 2 - ph, px = m.x, py = m.y;
      m.x = m.ox + (m.dx || 0) * k; m.y = m.oy + (m.dy || 0) * k;
      m.vx = (m.x - px) / dt; m.vy = (m.y - py) / dt; });
    // traps: telegraphed cycles
    traps.forEach(t => { t.t += dt;
      const cyc = t.t % 2.4, active = cyc > 1.4;
      t.active = active; t.warn = cyc > 1.0 && cyc <= 1.4;
      if (active && P.onG && P.x > t.x && P.x < t.x + t.w &&
          Math.abs(P.y + 42 - t.y) < 16 && P.ifr <= 0)
        hurtPlayer(16, false, t.x + t.w / 2, { status: 'bleed', buildup: 30 }); });
    // pickups
    pickups.forEach(p => { if (p.taken) return;
      if (Math.abs(P.x - p.x) < 30 && Math.abs(P.y + 21 - p.y) < 44) {
        p.taken = true; const pr = G.progress;
        if (pr && !pr.pickups.includes(p.id)) pr.pickups.push(p.id);
        if (p.kind === 'souls') { P.souls += 150; toast('+150'); }
        else if (p.kind === 'flask') { P.maxFlasks = Math.min(8, P.maxFlasks + 1);
          P.flasks = P.maxFlasks; toast(G.lang === 'fa' ? 'فلاسک بیشتر!' : 'Flask upgraded!'); }
        else if (p.kind === 'key') { if (pr) pr.items.shrine_key = (pr.items.shrine_key || 0) + 1;
          toast(ITEMS.shrine_key.name[G.lang]); }
        else if (p.kind === 'shard') { if (pr) pr.items.soul_shard = (pr.items.soul_shard || 0) + 1;
          toast(ITEMS.soul_shard.name[G.lang]); }
        else { if (pr) pr.items.stamina_tonic = (pr.items.stamina_tonic || 0) + 1;
          toast(ITEMS.stamina_tonic.name[G.lang]); }
        sfx.soul(); burst(p.x, p.y, 18, '#f2d38a', 120, 0.8, -50, 2); saveProgress(); } });
    // secrets
    secrets.forEach(s => { if (s.found) return;
      if (P.x > s.x && P.x < s.x + (s.w || 60) && P.y + 42 > s.y && P.y < s.y + (s.h || 80)) {
        s.found = true; const pr = G.progress;
        const sid = s.id || `${G.region}:${s.x}`;
        if (pr && !pr.secrets.includes(sid)) pr.secrets.push(sid);
        const [kind, val] = String(s.reward || 'souls:200').split(':');
        if (kind === 'relic' && RELICS[val]) {
          if (pr && !pr.relicsOwned.includes(val)) pr.relicsOwned.push(val);
          toast((G.lang === 'fa' ? 'راز پیدا شد: ' : 'Secret: ') + RELICS[val].name[G.lang]);
        } else { P.souls += +val || 200; toast('+' + (+val || 200)); }
        sfx.shrine(); saveProgress(); } });
    // soul echo recovery
    if (G.echo && G.echo.region === G.region && Math.abs(P.x - G.echo.x) < 36 && P.onG) {
      P.souls += G.echo.souls;
      toast((G.lang === 'fa' ? 'روح‌هایت برگشت: +' : 'Souls recovered: +') + G.echo.souls);
      G.echo = null; if (G.progress) G.progress.echo = null;
      sfx.soul(); saveProgress(); }
    // NPC / gate interaction
    const d = G.regionData;
    if (P.intBuf > 0 && d) {
      const npc = npcs.find(n => Math.abs(P.x - n.x) < 46 &&
        !(n.id === 'wounded-knight' && G.wounded && !G.wounded.done));
      if (npc) { P.intBuf = 0; G.ui.talkNpc?.(npc.id); }
      else if (d.exit && Math.abs(P.x - d.exit.x) < 60) {
        P.intBuf = 0;
        if (gateOpen()) transition(d.exit.to);
        else toast(G.lang === 'fa' ? 'دروازه بسته است — نگهبان یا توانایی لازم است'
          : 'The gate is sealed — a guardian or ability is required'); }
      else if (d.gate && Math.abs(P.x - d.gate.x) < 60 && !gateOpen()) {
        P.intBuf = 0;
        toast(d.gate.kind === 'dash'
          ? (G.lang === 'fa' ? 'شکاف تاریک — به گام سایه نیاز داری (اسقف سپید)' : 'A dark rift — you need Shadow Dash (Pale Bishop)')
          : (G.lang === 'fa' ? 'مهر مقدس این در را بسته است' : 'A holy seal bars this door')); } }
    // tutorial stages
    const pr = G.progress;
    if (pr && pr.tutorial < TUTORIAL.length && G.region === 'frostfall') {
      const step = TUTORIAL[pr.tutorial];
      if (step.done()) { pr.tutorial++; }
      else if (!step._shown) { step._shown = true; toast(step[G.lang]); } }
    G.projectiles = G.projectiles.filter(p => { p.t += dt;
      p.x += p.vx * dt; p.y += p.vy * dt; if (!p.ground) p.vy += 90 * dt;
      if (rndFx() < .65) burst(p.x, p.y, 1, p.kind === 'holy' ? '#ffe9a8' : '#b060ff', 8, 0.28, 0, 2);
      if (!p.ground && pointHitsPlatform(p.x, p.y)) {
        burst(p.x, p.y, 10, '#b060ff', 90, 0.4, 60, 2); return false; }
      if (Math.abs(p.x - P.x) < 16 && p.y > P.y && p.y < P.y + 44) {
        hurtPlayer(p.ground ? 18 : 12, false, p.x - p.vx * 0.02,
          { status: p.kind === 'holy' ? null : 'curse', buildup: 30 }); return false; }
      return p.t < 4 && p.y < 440; });
    const tx = clamp(P.x - W / 2 + P.dir * 46, 0, Math.max(0, WORLD - W));
    G.cam.x = lerp(G.cam.x, tx, 1 - Math.pow(0.0018, dt));
    G.cam.y = lerp(G.cam.y, clamp(P.y - 238, -46, 26), 1 - Math.pow(0.004, dt));
    updateHUD();
  }
  const q = QUALITY[G.S.qual] || QUALITY[1];
  const snowN = Math.round((G.S.parts === 0 ? 30 : G.S.parts === 1 ? 70 : 125) * q.parts);
  while (G.snow.length < snowN) G.snow.push({ x: rndFx() * W, y: rndFx() * H,
    v: 16 + rndFx() * 36, ph: rndFx() * 9, sz: rndFx() < .24 ? 3 : 2 });
  G.snow.length = Math.min(G.snow.length, snowN);
  G.snow.forEach(s => { s.y += s.v * dt; s.x += (-19 + Math.sin(G.time * 1.9 + s.ph) * 17) * dt;
    if (s.y > H + 4) { s.y = -4; s.x = rndFx() * W; } if (s.x < -4) s.x = W + 4; });
  if (G.state === 'play' && rndFx() < .10 * (G.S.parts + 1) / 3 * q.parts)
    burst(G.cam.x + rndFx() * W, H - 20 - rndFx() * 80, 1,
      rndFx() < .72 ? '#e07840' : '#f2d38a', 26, 1.6, -26, 2);
  POOL.forEach(p => { if (!p.on) return; p.life -= dt; p.x += p.vx * dt;
    p.y += p.vy * dt; p.vy += p.g * dt; if (p.life <= 0) p.on = false; });
  G.floaters = G.floaters.filter(f => { f.t += dt; f.y -= 34 * dt; return f.t < 0.85; });
}
export const STEP = 1 / 60; let acc = 0, last = performance.now();
export function stepSim(dt) { if (G.hitstop > 0) { G.hitstop -= dt; dt *= 0.06; }
  if (G.state === 'menu' || G.state === 'play') update(dt);
  else { G.time += dt;
    G.snow.forEach(s => { s.y += s.v * dt; s.x -= 18 * dt;
      if (s.y > H + 4) { s.y = -4; s.x = rndFx() * W; } }); } }
export function startLoop() {
  function frame(now) { requestAnimationFrame(frame);
    let dtR = Math.min((now - last) / 1000, 0.05); last = now;
    latchInputs(); acc += dtR; let n = 0;
    while (acc >= STEP && n < 4) { stepSim(STEP); acc -= STEP; n++; }
    if (n === 4) acc = 0;
    G.trauma = Math.max(0, G.trauma - dtR * 1.8);
    draw(); }
  requestAnimationFrame(frame);
}

import { G, P, QUALITY } from '../core/state.js';
import { W, H, clamp, lerp, rnd, rndFx } from '../core/utils.js';
import { WORLD, GY, traps, movers, pickups, secrets, npcs, shrines,
  sealedGates, loadRegion } from '../world/level.js';
import { updatePlayer, hurtPlayer, hitEnemy, tryFinisher } from '../entities/player.js';
import { finisherAvailable } from '../entities/boss.js';
import { pointHitsPlatform } from './physics.js';
import { updateEnemy } from '../entities/enemies.js';
import { setMusicIntensity, sfx } from '../audio.js';
import { burst, POOL } from '../systems/particles.js';
import { updateHUD, toast } from '../ui/hud.js';
import { latchInputs } from '../input.js';
import { draw } from '../render.js';
import { saveProgress } from '../systems/save.js';
import { ITEMS, RELICS, gateState, unsealGate, normalizeProjectile,
  resolveProjectileHit, stepProjectile } from '../systems/progression.js';
import { RELIC_ALIASES } from '../systems/extras.js';
import { questEvent, questPoll, tickExtras, recordEchoOutcome,
  checkAchievements } from '../systems/live.js';
// Fixed 60Hz simulation: two-tier AI (audit2 #6), traps, pickups, secrets,
// soul echo, region transitions with lazy loading, staged tutorial.
let transitioning = false;
const TUTORIAL = [
  { fa: 'حرکت: ←→ یا آنالوگ', en: 'Move: ←→ or stick', done: () => Math.abs(P.vx) > 120 },
  { fa: 'پرش: Space', en: 'Jump: Space', done: () => !P.onG },
  { fa: 'حمله: J — پایین+J ضربه سنگین', en: 'Attack: J — down+J heavy', done: () => P.atkT !== undefined },
  { fa: 'غلت: K — از میان ضربه‌ها رد شو', en: 'Roll: K — through attacks', done: () => P.rollT !== undefined },
  { fa: 'دفاع: L — لحظه آخر بزن تا دفع کنی', en: 'Block: L — tap late to parry', done: () => P.block > 0 },
  { fa: 'تعامل: E — زیارتگاه، مردم، دروازه', en: 'Interact: E — shrines, people, gates', done: () => false },
];
export function gateOpen() {
  const d = G.regionData; if (!d || !d.gate) return true;
  const st = gateState(d.gate, G.progress, !!G.bossDead);
  // Cathedral's seal gate guards the exit past the Pale Bishop: the seal
  // alone must not skip him (Shadow Dash beyond is required in Crimson).
  if (d.gate.kind === 'seal' && d.boss && !G.bossDead) return false;
  return st.open;
}
function gateLockedMsg() {
  const d = G.regionData, fa = G.lang === 'fa';
  if (d.gate?.kind === 'dash') return fa
    ? 'شکاف تاریک — به گام سایه نیاز داری (از اسقف سپید)'
    : 'A dark rift — you need Shadow Dash (from the Pale Bishop)';
  if (d.gate?.kind === 'seal' && G.bossDead) return fa
    ? 'مهر مقدس این در را بسته است — مهر را از نگهبان دروازه بگیر'
    : 'A holy seal bars this door — take the seal from the Gate Guardian';
  return fa ? 'دروازه بسته است — نگهبانش هنوز زنده است'
            : 'The gate is sealed — its guardian still lives';
}
// One generous interact zone spanning the visible arch AND the exit point.
// Before v7 only an invisible point 150px past the arch worked, with no
// prompt at all: pressing E at the obvious arch did nothing (Martin stuck).
function inGateZone() {
  const d = G.regionData; if (!d?.exit) return false;
  const lo = Math.min(d.gate?.x ?? d.exit.x, d.exit.x) - 80;
  return P.x > lo && P.x < d.exit.x + 90;
}
async function transition(to) {
  if (transitioning) return; transitioning = true;
  try {
    if (to === 'ending') { G.ui.showEnding?.(); return; }
    G.ui.showLoading?.(to);
    await loadRegion(to);
    const d = G.regionData;
    G.ui.hideLoading?.();
    toast(d.name[G.lang] + ' — ' + (d.subtitle?.[G.lang] || ''));
    if (d.story?.intro) G.ui.storyCard?.(d.name[G.lang], d.story.intro[G.lang]);
    saveProgress();
  } catch (e) {
    G.ui.hideLoading?.();
    toast(G.lang === 'fa' ? 'بارگذاری منطقه ناموفق بود' : 'Region failed to load');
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
        else { const itemId = p.kind === 'key' ? 'shrine_key'
            : p.kind === 'shard' ? 'soul_shard' : 'stamina_tonic';
          if (pr) pr.items[itemId] = (pr.items[itemId] || 0) + 1;
          questEvent({ type: 'collect', item: itemId, count: 1 });
          toast(ITEMS[itemId].name[G.lang]); }
        sfx.soul(); burst(p.x, p.y, 18, '#f2d38a', 120, 0.8, -50, 2); saveProgress(); } });
    // secrets
    secrets.forEach(s => { if (s.found) return;
      if (P.x > s.x && P.x < s.x + (s.w || 60) && P.y + 42 > s.y && P.y < s.y + (s.h || 80)) {
        s.found = true; const pr = G.progress;
        const sid = s.id || `${G.region}:${s.x}`;
        if (pr && !pr.secrets.includes(sid)) pr.secrets.push(sid);
        const [kind, rawVal] = String(s.reward || 'souls:200').split(':');
        const val = RELIC_ALIASES[rawVal] || rawVal;
        if (kind === 'relic' && RELICS[val]) {
          if (pr && !pr.relicsOwned.includes(val)) pr.relicsOwned.push(val);
          toast((G.lang === 'fa' ? 'راز پیدا شد: ' : 'Secret: ') + RELICS[val].name[G.lang]);
        } else if (kind === 'item' && ITEMS[val]) {
          if (pr) pr.items[val] = (pr.items[val] || 0) + 1;
          questEvent({ type: 'collect', item: val, count: 1 });
          toast(ITEMS[val].name[G.lang]);
        } else { P.souls += +val || 200; toast('+' + (+val || 200)); }
        checkAchievements();
        sfx.shrine(); saveProgress(); } });
    // soul echo recovery
    if (G.echo && G.echo.region === G.region && Math.abs(P.x - G.echo.x) < 36 && P.onG) {
      P.souls += G.echo.souls;
      toast((G.lang === 'fa' ? 'روح‌هایت برگشت: +' : 'Souls recovered: +') + G.echo.souls);
      G.echo = null; if (G.progress) G.progress.echo = null;
      recordEchoOutcome(true); checkAchievements();
      sfx.soul(); saveProgress(); }
    // NPC / gate interaction + on-screen prompt (DOM pill, tap = interact)
    const d = G.regionData;
    G.gateOpen = gateOpen();
    const npcNear = npcs.find(n => Math.abs(P.x - n.x) < 52 &&
      !(n.id === 'wounded-knight' && G.wounded && !G.wounded.done));
    const fa = G.lang === 'fa';
    const sealNear = sealedGates.find(g => !g.open &&
      Math.abs(P.x - g.x) < 64 && g.id !== d?.gate?.id);
    const shrineNear = shrines.find(sh => Math.abs(P.x - sh.x) < 40);
    if (finisherAvailable(G.boss, P.x))
      G.prompt = { x: G.boss.x, y: GY - 96,
        text: fa ? 'E — ضربهٔ نهایی!' : 'E — Finisher!' };
    else if (sealNear) G.prompt = { x: sealNear.x, y: GY - 120,
        text: G.progress?.abilities.includes('holy-seal')
          ? (fa ? 'E — مهر را بشکن' : 'E — Break the seal')
          : (fa ? 'دروازهٔ مهرشده — مهر مقدس لازم است' : 'Sealed gate — needs the Holy Seal'),
        locked: !G.progress?.abilities.includes('holy-seal') };
    else if (G.wounded && !G.wounded.done && Math.abs(P.x - G.wounded.x) < 52)
      G.prompt = { x: G.wounded.x, y: GY - 66,
        text: fa ? 'E — نزدیک شو' : 'E — Approach' };
    else if (npcNear) G.prompt = { x: npcNear.x, y: GY - 84,
        text: fa ? 'E — گفت‌وگو' : 'E — Talk' };
    else if (shrineNear && !npcNear) G.prompt = { x: shrineNear.x, y: GY - 92,
        text: fa ? 'E — زیارتگاه' : 'E — Shrine' };
    else if (inGateZone()) G.prompt = {
        x: (d.gate ? d.gate.x + 56 : d.exit.x), y: GY - 196,
        text: G.gateOpen
          ? (fa ? 'E — ورود به منطقه بعد' : 'E — Enter the next region')
          : (fa ? 'E — دروازه بسته است' : 'E — The gate is sealed'),
        locked: !G.gateOpen };
    else G.prompt = null;
    if (P.intBuf > 0 && d) {
      if (finisherAvailable(G.boss, P.x)) { P.intBuf = 0; tryFinisher(); }
      else if (sealNear) { P.intBuf = 0;
        const r = unsealGate(G.progress, sealNear);
        if (r.ok) { sealNear.open = true; sfx.shrine();
          burst(sealNear.x, GY - 70, 34, '#f0d48a', 160, 0.9, -50, 2);
          const [rk, rv] = String(sealNear.reward || '').split(':');
          if (rk === 'souls') { P.souls += +rv || 0; toast('+' + (+rv || 0)); }
          else if (rk === 'item' && ITEMS[rv] && G.progress) {
            G.progress.items[rv] = (G.progress.items[rv] || 0) + 1;
            questEvent({ type: 'collect', item: rv, count: 1 });
            toast(ITEMS[rv].name[G.lang]); }
          else toast(fa ? 'مهر شکست' : 'Seal broken');
          saveProgress();
        } else toast(fa ? 'مهر مقدس را نداری — از نگهبان دروازه بگیرش'
          : 'You lack the Holy Seal — take it from the Gate Guardian'); }
      else if (npcNear && !(G.wounded && !G.wounded.done &&
          Math.abs(P.x - G.wounded.x) < 52)) {
        P.intBuf = 0; G.ui.talkNpc?.(npcNear.id); }
      else if (shrineNear && !inGateZone()) {
        P.intBuf = 0; G.ui.openShrine?.(shrineNear); }
      else if (inGateZone()) {
        P.intBuf = 0;
        if (G.gateOpen) {
          if (d.gate?.kind === 'seal') unsealGate(G.progress, d.gate);
          transition(d.exit.to);
        } else { toast(gateLockedMsg()); } } }
    // Walking through an open gate also transitions: never stuck guessing.
    if (d?.exit && G.gateOpen && P.x > d.exit.x + 24 && !transitioning)
      transition(d.exit.to);
    // tutorial stages
    const pr = G.progress;
    if (pr && pr.tutorial < TUTORIAL.length && G.region === 'frostfall') {
      const step = TUTORIAL[pr.tutorial];
      if (step.done()) { pr.tutorial++; }
      else if (!step._shown) { step._shown = true; toast(step[G.lang]); } }
    // Projectiles (audit3 #2): ownerTeam decides targets — player shots
    // hit enemies/boss, enemy shots only the hero, never each other.
    G.projectiles = G.projectiles.filter(p => {
      normalizeProjectile(p);
      if (rndFx() < .65) burst(p.x, p.y, 1,
        p.kind === 'holy' ? '#ffe9a8' : p.friendly ? '#ffd98a' : '#b060ff',
        8, 0.28, 0, 2);
      if (!stepProjectile(p, dt)) return false;
      if (!p.ground && pointHitsPlatform(p.x, p.y)) {
        burst(p.x, p.y, 10, '#b060ff', 90, 0.4, 60, 2); return false; }
      if (p.friendly) {
        const hit = resolveProjectileHit(p, [...G.enemies, G.boss]);
        if (hit) { hitEnemy(hit, p.damageType !== 'physical' ? p.damage * 0.6 : p.damage, p.poise || 1,
          { elementalDamage: p.damageType !== 'physical' ? p.damage * 0.4 : 0,
            elementalType: p.damageType,
            statusBuildup: p.status ? { [p.status]: p.buildup } : null });
          return !!p.pierce; }
        return true;
      }
      if (Math.abs(p.x - P.x) < 16 && p.y > P.y && p.y < P.y + 44) {
        hurtPlayer(p.damage, false, p.x - p.vx * 0.02,
          { status: p.status, buildup: p.buildup }); return false; }
      return true; });
    tickExtras(dt);
    // quest reach objectives + state poll, throttled (never soft-lock)
    G._questT = (G._questT || 0) - dt;
    if (G._questT <= 0) { G._questT = 0.5;
      questEvent({ type: 'reach', region: G.region, x: P.x }); }
    const look = clamp(P.vx * 0.34, -92, 92) + P.dir * 26;
    const tx = clamp(P.x - W / 2 + look, 0, Math.max(0, WORLD - W));
    G.cam.x = lerp(G.cam.x, tx, 1 - Math.exp(-5.2 * dt));
    const ty = clamp(P.y - 238 + clamp(P.vy * 0.045, -22, 30), -46, 26);
    G.cam.y = lerp(G.cam.y, ty, 1 - Math.exp(-4.2 * dt));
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
  else { G.time += dt; updateHUD();
    G.snow.forEach(s => { s.y += s.v * dt; s.x -= 18 * dt;
      if (s.y > H + 4) { s.y = -4; s.x = rndFx() * W; } }); } }
// Render interpolation: sim is fixed 60Hz; on 90/120Hz screens drawing the
// raw state repeats frames and feels stiff. Snapshot pre-step positions and
// let render.js blend by G.alpha. Teleports (dx>90) snap instead of sliding.
function snapshot() {
  const m = G.prevPos = G.prevPos || new Map();
  m.clear();
  m.set(P, { x: P.x, y: P.y });
  for (const e of G.enemies) m.set(e, { x: e.x, y: e.y });
  if (G.boss) m.set(G.boss, { x: G.boss.x, y: G.boss.y });
  G.prevCam = { x: G.cam.x, y: G.cam.y };
}
export function startLoop() {
  let fpsN = 0, fpsT = performance.now();
  function frame(now) { requestAnimationFrame(frame);
    let dtR = Math.min((now - last) / 1000, 0.05); last = now;
    fpsN++; if (now - fpsT >= 1000) { G.fps = fpsN; fpsN = 0; fpsT = now; }
    latchInputs(); acc += dtR; let n = 0;
    if (acc >= STEP) snapshot();
    while (acc >= STEP && n < 4) { stepSim(STEP); acc -= STEP; n++; }
    if (n === 4) acc = 0;
    G.alpha = clamp(acc / STEP, 0, 1);
    G.trauma = Math.max(0, G.trauma - dtR * 1.8);
    draw(); }
  requestAnimationFrame(frame);
}

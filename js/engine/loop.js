import { G, P, QUALITY } from '../core/state.js';
import { W, H, clamp, lerp, rnd, rndFx } from '../core/utils.js';
import { WORLD, GY, traps, movers, pickups, secrets, npcs, shrines,
  sealedGates, loadRegion, updateWorld, mechanisms,
  TUTORIAL_STEPS } from '../world/level.js';
import { updatePlayer, hurtPlayer, hitEnemy, tryFinisher } from '../entities/player.js';
import { finisherAvailable } from '../entities/boss.js';
import { pointHitsPlatform, FEEL, cameraTarget, landingTier,
  createAdaptiveQuality } from './physics.js';
import { updateEnemy, separateAll } from '../entities/enemies.js';
import { setMusicIntensity, sfx } from '../audio.js';
import { burst, POOL, addShake } from '../systems/particles.js';
import { updateHUD, toast } from '../ui/hud.js';
import { latchInputs } from '../input.js';
import { draw } from '../render.js';
import { saveProgress } from '../systems/save.js';
import { tutorialText } from '../world/level.js';
import { ITEMS, RELICS, WEAPONS, gateState, unsealGate,
  normalizeProjectile, resolveProjectileHit, stepProjectile,
  projectileSweptHit,
  grantItem } from '../systems/progression.js';
import { collectPickup, collectSecret } from '../systems/collect.js';
import { decisionPointFor, DECISION_POINTS, bossDialogueFor,
  discoverCodexFor } from '../systems/narrative.js';
import { shiftMorality, MORALITY } from '../systems/morality.js';
import { questEvent, questPoll, tickExtras, recordEchoOutcome,
  checkAchievements } from '../systems/live.js';
// Fixed 60Hz simulation: two-tier AI (audit2 #6), traps, pickups, secrets,
// soul echo, region transitions with lazy loading, staged tutorial.
let transitioning = false;
// Tutorial (v8): teach-by-doing steps from level.js; shown-state is
// per progress object + step index, so a new game (fresh progress or
// tutorial reset to 0) re-teaches instead of inheriting _shown flags
// from module objects. An unfinished step re-toasts every 30s.
let _tutProgress = null, _tutShownStep = -1, _tutTimer = 0;
function tickTutorial(dt) {
  const pr = G.progress;
  if (!pr || G.region !== 'frostfall' ||
      pr.tutorial >= TUTORIAL_STEPS.length) return;
  if (_tutProgress !== pr || pr.tutorial < _tutShownStep) {
    _tutProgress = pr; _tutShownStep = -1; _tutTimer = 0;
  }
  const step = TUTORIAL_STEPS[pr.tutorial];
  if (step.done(P, G)) {
    pr.tutorial++; _tutShownStep = -1; _tutTimer = 0;
    if (pr.tutorial >= TUTORIAL_STEPS.length) {
      toast(G.lang === 'fa' ? 'آموزش کامل شد — راه باز است'
        : 'Tutorial complete — the road is yours');
      saveProgress();
    }
    return;
  }
  _tutTimer -= dt;
  if (_tutShownStep !== pr.tutorial || _tutTimer <= 0) {
    _tutShownStep = pr.tutorial; _tutTimer = 30;
    toast(tutorialText(step, G.lang, G.lastInput));
    G.ui?.tutorialPulse?.(step.id);
  }
}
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
  // Resolved gate feet (part A): standing on a floor far above/below
  // the arch is not "at the gate" even at the same x.
  const feetY = G.gatePlacement?.y ?? G.exitPlacement?.y;
  if (feetY != null && Math.abs(P.y + 42 - feetY) > 110) return false;
  return P.x > lo && P.x < d.exit.x + 90;
}
// Boss dialogue (v9 C): pre = story card on wake, mid = toast on
// phase 2+, post = toast on death + pact codex for the Guardian.
// Flags live on the boss instance, so replays re-speak, saves don't.
function bossDialogue(phase) {
  const b = G.boss; if (!b?.id) return;
  const lines = bossDialogueFor(b.id, phase);
  if (!lines.length) return;
  const text = lines.map(l => l[G.lang]).join('\n');
  if (phase === 'pre' && G.ui.storyCard)
    G.ui.storyCard(b.name?.[G.lang] || '', text);
  else toast(lines[0][G.lang]);
  if (phase === 'post' && b.id === 'frost-guardian' && G.progress)
    discoverCodexFor(G.progress, 'lore', 'pact');
}
async function transition(to) {
  if (transitioning) return; transitioning = true;
  try {
    if (to === 'ending') {
      if (G.progress) discoverCodexFor(G.progress, 'lore', 'truth');
      // v8.3 (audit9 #53): the Last Gate decision comes first; its
      // choice feeds endingFor() in showEnding.
      const pt = DECISION_POINTS.find(x => x.decision === 'last_gate');
      const undecided = pt && !G.progress?.decisions
        ?.some(d => d.id === 'last_gate');
      if (undecided && G.ui.openDecision)
        G.ui.openDecision(pt, () => G.ui.showEnding?.());
      else G.ui.showEnding?.();
      return;
    }
    G.ui.showLoading?.(to);
    await loadRegion(to);
    const d = G.regionData;
    G.ui.hideLoading?.();
    toast(d.name[G.lang] + ' — ' + (d.subtitle?.[G.lang] || ''));
    if (d.story?.intro) G.ui.storyCard?.(d.name[G.lang], d.story.intro[G.lang]);
    saveProgress({ immediate: true });
  } catch (e) {
    G.ui.hideLoading?.();
    toast(G.lang === 'fa' ? 'بارگذاری منطقه ناموفق بود' : 'Region failed to load');
  } finally { transitioning = false; }
}
const _projTargets = [];
// One projectile step; returns keep-alive. In-place compaction in
// update() replaces filter()+spread allocations per step.
function stepOneProjectile(p, dt, targets) {
normalizeProjectile(p);
if (rndFx() < .65) burst(p.x, p.y, 1,
  p.kind === 'holy' ? '#ffe9a8' : p.friendly ? '#ffd98a' : '#b060ff',
  8, 0.28, 0, 2);
const px0 = p.x, py0 = p.y; // swept collision (audit9 #16)
if (!stepProjectile(p, dt)) return false;
if (!p.ground && (pointHitsPlatform(p.x, p.y) ||
    pointHitsPlatform((px0 + p.x) / 2, (py0 + p.y) / 2))) {
  burst(p.x, p.y, 10, '#b060ff', 90, 0.4, 60, 2); return false; }
if (p.friendly) {
  let hit = resolveProjectileHit(p, targets);
  if (!hit) for (const e of targets) {
    if (e && !e.dead && !p.hitSet.has(e) &&
        projectileSweptHit(p, px0, py0, e)) {
      p.hitSet.add(e); e._lastProjHit = { x: p.x, y: p.y, kind: p.kind };
      hit = e; break; } }
  if (hit) { hitEnemy(hit, p.damageType !== 'physical' ? p.damage * 0.6 : p.damage, p.poise || 1,
    { elementalDamage: p.damageType !== 'physical' ? p.damage * 0.4 : 0,
      elementalType: p.damageType,
      statusBuildup: p.status ? { [p.status]: p.buildup } : null });
    return !!p.pierce; }
  return true;
}
if ((Math.abs(p.x - P.x) < 16 && p.y > P.y && p.y < P.y + 44) ||
    projectileSweptHit(p, px0, py0, { x: P.x, y: P.y, type: 'player' })) {
  hurtPlayer(p.damage, false, p.x - p.vx * 0.02,
    { status: p.status, buildup: p.buildup }); return false; }
return true;
}
export function update(dt) { G.time += dt;
  if (G.state === 'play' && !G.loading) {
    G.playTime = (G.playTime || 0) + dt;
    P.noise = P.onG && Math.abs(P.vx) > 200 ? 1 : P.atkT !== undefined ? 0.8 : 0.2;
    const wasGrounded = P.onG, fallVy = P.vy;
    const bossWasAwake = !!G.boss?.awake;
    updatePlayer(dt);
    // Landing weight (v9 C): tier by impact speed drives squash time,
    // camera dip and extra dust/shake on top of player.js's landing.
    if (!wasGrounded && P.onG && !P.dead && fallVy > 0) {
      const tier = landingTier(P._landVy ?? fallVy);
      P.landT = tier.landT; P.landV = P._landVy ?? fallVy;
      G._landDip = tier.dip;
      if (tier.dust) burst(P.x, P.y + 42, tier.dust, '#d7e2f0',
        115, 0.5, 150);
      if (tier.shake) addShake(tier.shake);
    }
    if (G._landDip > 0) G._landDip = Math.max(0, G._landDip - dt * 26);
    if (G.boss?.awake && !bossWasAwake && !G.boss._dlgPre) {
      G.boss._dlgPre = true; bossDialogue('pre'); }
    // two-tier AI: full near, light far (timers tick, state preserved)
    for (let i = 0; i < G.enemies.length; i++) { const e = G.enemies[i];
      if (e.dead) continue;
      if (Math.abs(e.x - P.x) < 980) updateEnemy(e, dt); // AI culling
      else { e.cd = Math.max(0, e.cd - dt); e.hurt = Math.max(0, e.hurt - dt);
        e.st += dt; if (e.alert > 0) e.alert = Math.max(0, e.alert - dt * 0.5); } }
    if (G.boss && !G.boss.dead) {
      const phaseWas = G.boss.phase || 1;
      updateEnemy(G.boss, dt);
      if ((G.boss.phase || 1) >= 2 && phaseWas < 2 && !G.boss._dlgMid) {
        G.boss._dlgMid = true; bossDialogue('mid'); }
    }
    // Death usually lands via player attack/projectile, not updateEnemy.
    if (G.boss?.dead && G.boss._dlgPre && !G.boss._dlgPost) {
      G.boss._dlgPost = true; bossDialogue('post'); }
    // Separation pass (audit6): grounded enemies that don't separate in
    // their own FSM (casters) still can't stack into one sprite; the
    // wall-aware push lives in enemies.js separate().
    separateAll(G.enemies, P.x, 980); // spatial-hash separation (v9 C)
    if (G.combatT > 0) { G.combatT -= dt;
      if (!G.boss || !G.boss.awake || G.bossDead)
        setMusicIntensity(G.combatT > 0 ? 1 : 0); }
    // movers (v8 kinds): pingpong | falling (crumbles underfoot, then
    // reforms) | elevator (vertical, pauses at both ends, carries) |
    // activated (still until its mechanism opens, then ping-pongs)
    movers.forEach(m => { const px = m.x, py = m.y;
      const standing = P.onG && Math.abs(P.y + 42 - m.y) < 6 &&
        P.x > m.x - 8 && P.x < m.x + m.w + 8;
      if (m.kind === 'falling') {
        m.t = (m.t || 0) + dt;
        if (m.state === 'idle' && standing) { m.state = 'shake'; m.t = 0; }
        else if (m.state === 'shake') {
          m.x = m.ox + Math.sin(G.time * 46) * 1.6;
          if (m.t > 0.55) { m.state = 'fall'; m.t = 0; m.fallV = 0; }
        } else if (m.state === 'fall') {
          m.fallV = (m.fallV || 0) + 1500 * dt; m.y += m.fallV * dt;
          if (m.t > 2.6) { m.state = 'idle'; m.x = m.ox; m.y = m.oy; }
        } else { m.x = m.ox; m.y = m.oy; }
      } else if (m.kind === 'elevator') {
        // k 0..1 along (dx,dy); waits at ends, reverses on arrival;
        // only travels while ridden or returning empty to the bottom
        const speed = 1 / (m.period || 4);
        m.wait = Math.max(0, (m.wait || 0) - dt);
        if (m.wait <= 0 && (standing || m.k > 0)) {
          m.k = clamp((m.k || 0) + (m.dir || 1) * speed * dt, 0, 1);
          if ((m.k >= 1 && m.dir > 0) || (m.k <= 0 && m.dir < 0)) {
            m.dir = -(m.dir || 1); m.wait = m.pause ?? 1.1;
          }
        }
        m.x = m.ox + (m.dx || 0) * m.k; m.y = m.oy + (m.dy || 0) * m.k;
      } else {
        const live = m.kind !== 'activated' ||
          mechanisms.some(mech => mech.id === m.activatedBy && mech.open);
        if (live) m.t = (m.t || 0) + dt;
        const ph = ((m.t || 0) / (m.period || 3) + (m.ph || 0)) % 2;
        const k = ph < 1 ? ph : 2 - ph;
        m.x = m.ox + (m.dx || 0) * k; m.y = m.oy + (m.dy || 0) * k;
      }
      m.vx = (m.x - px) / dt; m.vy = (m.y - py) / dt; });
    // traps: telegraphed cycles, per-region rhythm (period/offset/
    // active/warn authored in region data; defaults = old 2.4s cycle)
    traps.forEach(t => { t.t += dt;
      const period = t.period || 2.4, activeDur = t.activeDur || 1.0,
        warnDur = t.warnDur || 0.4;
      const cyc = (t.t + (t.offset || 0)) % period;
      const active = cyc > period - activeDur;
      t.active = active;
      t.warn = !active && cyc > period - activeDur - warnDur;
      if (active && Math.abs(P.x - (t.x + t.w / 2)) < 220 && P.onG &&
          P.x > t.x && P.x < t.x + t.w &&
          Math.abs(P.y + 42 - t.y) < 16 && P.ifr <= 0)
        hurtPlayer(16, false, t.x + t.w / 2, { status: 'bleed', buildup: 30 }); });
    // pickups (v8.3 collect.js: independent key ids; a failed grant
    // leaves the pickup in the world and fires NO quest event)
    pickups.forEach(p => { if (p.taken || Math.abs(P.x - p.x) > 90) return;
      if (Math.abs(P.x - p.x) < 30 && Math.abs(P.y + 21 - p.y) < 44) {
        const pr = G.progress;
        const r = collectPickup(pr, p, P);
        if (!r.consumed) {
          if ((G._bagFullT || 0) <= 0) { G._bagFullT = 3;
            toast(G.lang === 'fa'
              ? 'کیف پر است — اول جا باز کن'
              : 'Bag full — make room first'); }
          return;
        }
        p.taken = true;
        if (pr && !pr.pickups.includes(p.id)) pr.pickups.push(p.id);
        if (r.questItem)
          questEvent({ type: 'collect', item: r.questItem, count: 1 });
        toast(r.kind === 'flask'
          ? (G.lang === 'fa' ? 'فلاسک بیشتر!' : 'Flask upgraded!')
          : r.kind === 'souls' ? '+' + r.soulsDelta
          : r.kind === 'weapon' ? (WEAPONS[r.item]?.name[G.lang] || r.item)
          : (ITEMS[r.item]?.name[G.lang] || r.item) +
            (r.converted && r.soulsDelta ? ' +' + r.soulsDelta : ''));
        sfx.soul(); burst(p.x, p.y, 18, '#f2d38a', 120, 0.8, -50, 2);
        saveProgress(); } });
    if ((G._bagFullT || 0) > 0) G._bagFullT -= dt;
    // secrets (same overflow policy: soulValue-0 rewards stay unclaimed)
    secrets.forEach(s => { if (s.found || Math.abs(P.x - s.x) > 220) return;
      if (P.x > s.x && P.x < s.x + (s.w || 60) && P.y + 42 > s.y && P.y < s.y + (s.h || 80)) {
        const pr = G.progress;
        const r = collectSecret(pr, s, P);
        if (!r.consumed) {
          if ((G._bagFullT || 0) <= 0) { G._bagFullT = 3;
            toast(G.lang === 'fa'
              ? 'کیف پر است — راز سر جایش ماند'
              : 'Bag full — the secret stays put'); }
          return;
        }
        s.found = true;
        const sid = s.id || `${G.region}:${s.x}`;
        if (pr && !pr.secrets.includes(sid)) pr.secrets.push(sid);
        if (r.questItem)
          questEvent({ type: 'collect', item: r.questItem, count: 1 });
        toast(r.kind === 'relic'
          ? (G.lang === 'fa' ? 'راز پیدا شد: ' : 'Secret: ') +
            (RELICS[r.relic]?.name[G.lang] || r.relic)
          : r.kind === 'weapon'
            ? (G.lang === 'fa' ? 'سلاح تازه: ' : 'New weapon: ') +
              (WEAPONS[r.weapon]?.name[G.lang] || r.weapon)
            : r.kind === 'item'
              ? (ITEMS[r.item]?.name[G.lang] || r.item)
              : '+' + r.soulsDelta);
        checkAchievements();
        sfx.shrine(); saveProgress(); } });
    // soul echo recovery
    if (G.echo && G.echo.region === G.region && Math.abs(P.x - G.echo.x) < 36 && P.onG) {
      P.souls += G.echo.souls;
      toast((G.lang === 'fa' ? 'روح‌هایت برگشت: +' : 'Souls recovered: +') + G.echo.souls);
      G.echo = null; if (G.progress) G.progress.echo = null;
      recordEchoOutcome(true); checkAchievements();
      sfx.soul(); saveProgress(); }
    updateWorld(dt); // mechanisms/encounters/miniboss/zones (v8)
    // NPC / gate interaction + on-screen prompt (DOM pill, tap = interact)
    const d = G.regionData;
    G.gateOpen = gateOpen();
    const feet = P.y + 42; // resolved-y proximity (part A + v9 C)
    const npcNear = npcs.find(n => Math.abs(P.x - n.x) < 52 &&
      Math.abs(feet - (n.y ?? GY)) < 72 &&
      !(n.id === 'wounded-knight' && G.wounded && !G.wounded.done));
    const fa = G.lang === 'fa';
    const prm = G.prompt || (G.prompt = {}); prm.locked = false;
    const sealNear = sealedGates.find(g => !g.open &&
      Math.abs(P.x - g.x) < 64 && Math.abs(feet - (g.y ?? GY)) < 90 &&
      g.id !== d?.gate?.id);
    const shrineNear = shrines.find(sh => Math.abs(P.x - sh.x) < 40 &&
      Math.abs(feet - (sh.y ?? GY)) < 72);
    const decisionNear = decisionPointFor(G.region, P.x, G.progress);
    // Spare verb (audit9 #45): a staggered regular enemy can be spared.
    const spareNear = G.enemies.find(e => !e.dead && !e.miniboss &&
      e.state === 'stagger' && Math.abs(e.x - P.x) < 64);
    if (finisherAvailable(G.boss, P.x)) {
      prm.x = G.boss.x; prm.y = G.boss.y - 38;
      prm.text = fa ? 'E — ضربهٔ نهایی!' : 'E — Finisher!'; }
    else if (sealNear) { prm.x = sealNear.x; prm.y = (sealNear.y ?? GY) - 120;
      prm.text = G.progress?.abilities.includes('holy-seal')
        ? (fa ? 'E — مهر را بشکن' : 'E — Break the seal')
        : (fa ? 'دروازهٔ مهرشده — مهر مقدس لازم است' : 'Sealed gate — needs the Holy Seal');
      prm.locked = !G.progress?.abilities.includes('holy-seal'); }
    else if (G.wounded && !G.wounded.done && Math.abs(P.x - G.wounded.x) < 52 &&
        Math.abs(feet - (G.wounded.y ?? GY)) < 72) {
      prm.x = G.wounded.x; prm.y = (G.wounded.y ?? GY) - 66;
      prm.text = fa ? 'E — نزدیک شو' : 'E — Approach'; }
    else if (decisionNear) { prm.x = decisionNear.x; prm.y = feet - 84;
      prm.text = decisionNear.label[G.lang]; }
    else if (spareNear) { prm.x = spareNear.x; prm.y = spareNear.y - 44;
      prm.text = fa ? 'E — ببخشش' : 'E — Spare'; }
    else if (npcNear) { prm.x = npcNear.x; prm.y = (npcNear.y ?? GY) - 84;
      prm.text = fa ? 'E — گفت‌وگو' : 'E — Talk'; }
    else if (shrineNear && !npcNear) { prm.x = shrineNear.x; prm.y = (shrineNear.y ?? GY) - 92;
      prm.text = fa ? 'E — زیارتگاه' : 'E — Shrine'; }
    else if (inGateZone()) {
      prm.x = (G.gatePlacement ? G.gatePlacement.x + 56
        : d.gate ? d.gate.x + 56 : d.exit.x);
      prm.y = (G.gatePlacement?.y ?? GY) - 196;
      prm.text = G.gateOpen
        ? (fa ? 'E — ورود به منطقه بعد' : 'E — Enter the next region')
        : (fa ? 'E — دروازه بسته است' : 'E — The gate is sealed');
      prm.locked = !G.gateOpen; }
    else G.prompt = null;
    if (P.intBuf > 0 && d) {
      if (finisherAvailable(G.boss, P.x)) { P.intBuf = 0; tryFinisher(); }
      else if (sealNear) { P.intBuf = 0;
        const r = unsealGate(G.progress, sealNear);
        if (r.ok) { sealNear.open = true; sfx.shrine();
          burst(sealNear.x, (sealNear.y ?? GY) - 70, 34, '#f0d48a', 160, 0.9, -50, 2);
          const [rk, rv] = String(sealNear.reward || '').split(':');
          if (rk === 'souls') { P.souls += +rv || 0; toast('+' + (+rv || 0)); }
          else if (rk === 'item' && ITEMS[rv] && G.progress) {
            { const g = grantItem(G.progress, rv, 1, { overflowSouls: true }); P.souls += g.soulsDelta; }
            questEvent({ type: 'collect', item: rv, count: 1 });
            toast(ITEMS[rv].name[G.lang]); }
          else toast(fa ? 'مهر شکست' : 'Seal broken');
          saveProgress();
        } else toast(fa ? 'مهر مقدس را نداری — از نگهبان دروازه بگیرش'
          : 'You lack the Holy Seal — take it from the Gate Guardian'); }
      else if (decisionNear && G.ui.openDecision) {
        P.intBuf = 0; G.ui.openDecision(decisionNear); }
      else if (spareNear) {
        P.intBuf = 0;
        spareNear.dead = true; spareNear.spared = true;
        shiftMorality(MORALITY.spareEnemy);
        const ex = G.progress?.extras;
        if (ex?.counters) ex.counters.spared = (ex.counters.spared || 0) + 1;
        burst(spareNear.x, spareNear.y + 20, 26, '#ffe9a8', 140, 0.9, -60, 3);
        toast(fa ? 'بخشیدی‌اش. +اخلاق' : 'You spare it. Morality rises');
        checkAchievements(); saveProgress(); }
      else if (npcNear && !(G.wounded && !G.wounded.done &&
          Math.abs(P.x - G.wounded.x) < 52 &&
          Math.abs(feet - (G.wounded.y ?? GY)) < 72)) {
        P.intBuf = 0; G._talkedNpc = true; G.ui.talkNpc?.(npcNear.id); }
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
    tickTutorial(dt);
    // Projectiles (audit3 #2): ownerTeam decides targets — player shots
    // hit enemies/boss, enemy shots only the hero, never each other.
    { const list = G.projectiles; let w = 0;
      const targets = _projTargets; targets.length = 0;
      for (const e of G.enemies) // culling: shots live near the hero
        if (Math.abs(e.x - P.x) < 1300) targets.push(e);
      if (G.boss && Math.abs(G.boss.x - P.x) < 1300) targets.push(G.boss);
      for (let i = 0; i < list.length; i++) { const p = list[i];
        if (stepOneProjectile(p, dt, targets)) list[w++] = p; }
      list.length = w; }
    tickExtras(dt);
    // quest reach objectives + state poll, throttled (never soft-lock)
    G._questT = (G._questT || 0) - dt;
    if (G._questT <= 0) { G._questT = 0.5;
      questEvent({ type: 'reach', region: G.region, x: P.x }); }
    // Camera (v9 C): lookahead itself is smoothed so a direction flip
    // pans instead of snapping; boss bias + landing dip in the target.
    const cam = cameraTarget({ x: P.x, y: P.y, vx: P.vx, vy: P.vy,
      dir: P.dir, viewW: W, worldW: WORLD, look: G._look ?? 0,
      bossX: G.boss?.awake && !G.boss.dead ? G.boss.x : null,
      landDip: G._landDip || 0 });
    const lookRate = G.S.reduced ? FEEL.camera.lookRateReduced
      : FEEL.camera.lookRate;
    G._look = lerp(G._look ?? cam.look, cam.look,
      1 - Math.exp(-lookRate * dt));
    const camK = G.S.reduced ? FEEL.camera.kReduced : FEEL.camera.k;
    G.cam.x = lerp(G.cam.x, cam.tx, 1 - Math.exp(-camK * dt));
    G.cam.y = lerp(G.cam.y, cam.ty, 1 - Math.exp(-FEEL.camera.yK * dt));
    G._hudT = (G._hudT || 0) - dt; // DOM HUD at 30Hz, not per sim step
    if (G._hudT <= 0) { G._hudT = 1 / 30; updateHUD(); }
  }
  const q = QUALITY[G._qualEff ?? G.S.qual] || QUALITY[1]; // adaptive (v9 C)
  const snowN = Math.round((G.S.parts === 0 ? 30 : G.S.parts === 1 ? 70 : 125) * q.parts);
  while (G.snow.length < snowN) G.snow.push({ x: rndFx() * W, y: rndFx() * H,
    v: 16 + rndFx() * 36, ph: rndFx() * 9, sz: rndFx() < .24 ? 3 : 2 });
  G.snow.length = Math.min(G.snow.length, snowN);
  for (let i = 0; i < G.snow.length; i++) { const s = G.snow[i];
    s.y += s.v * dt; s.x += (-19 + Math.sin(G.time * 1.9 + s.ph) * 17) * dt;
    if (s.y > H + 4) { s.y = -4; s.x = rndFx() * W; } if (s.x < -4) s.x = W + 4; }
  if (G.state === 'play' && rndFx() < .10 * (G.S.parts + 1) / 3 * q.parts)
    burst(G.cam.x + rndFx() * W, H - 20 - rndFx() * 80, 1,
      rndFx() < .72 ? '#e07840' : '#f2d38a', 26, 1.6, -26, 2);
  for (let i = 0; i < POOL.length; i++) { const p = POOL[i]; if (!p.on) continue;
    p.life -= dt;
    if (p.home) { // soul motes home to the hero (audit9 #23)
      const dx = P.x - p.x, dy = (P.y + 20) - p.y, d = Math.hypot(dx, dy);
      if (d < 16) { p.on = false; continue; }
      p.vx += (dx / d * 430 - p.vx) * Math.min(1, dt * 7);
      p.vy += (dy / d * 430 - p.vy) * Math.min(1, dt * 7);
      p.x += p.vx * dt; p.y += p.vy * dt;
    } else { p.x += p.vx * dt; p.y += p.vy * dt; p.vy += p.g * dt; }
    if (p.life <= 0) p.on = false; }
  if (G.afterimages?.length) { // teleport ghosts fade (audit9 #18)
    const ais = G.afterimages; let w = 0;
    for (let i = 0; i < ais.length; i++) { const ai = ais[i];
      ai.t += dt; if (ai.t < 0.45) ais[w++] = ai; }
    ais.length = w; }
  { const fl = G.floaters; let w = 0;
    for (let i = 0; i < fl.length; i++) { const f = fl[i];
      f.t += dt; f.y -= 34 * dt; if (f.t < 0.85) fl[w++] = f; }
    fl.length = w; }
}
export const STEP = 1 / 60; let acc = 0, last = performance.now();
export function stepSim(dt) {
  if (G.hitstop > 0) { G.hitstop -= dt; dt *= FEEL.combat.hitstopTimeScale; }
  else if (G.slowmo > 0) { G.slowmo -= dt;
    dt *= FEEL.combat.slowmoTimeScale; } // kill beat
  if (G.state === 'menu' || G.state === 'play') update(dt);
  else { G.time += dt; updateHUD();
    G.snow.forEach(s => { s.y += s.v * dt; s.x -= 18 * dt;
      if (s.y > H + 4) { s.y = -4; s.x = rndFx() * W; } }); } }
// Render interpolation: sim is fixed 60Hz; on 90/120Hz screens drawing the
// raw state repeats frames and feels stiff. Snapshot pre-step positions and
// let render.js blend by G.alpha. Teleports (dx>90) snap instead of sliding.
function snapshot() { // pooled fields: zero allocation per frame
  P._px = P.x; P._py = P.y;
  for (let i = 0; i < G.enemies.length; i++) {
    const e = G.enemies[i]; e._px = e.x; e._py = e.y; }
  if (G.boss) { G.boss._px = G.boss.x; G.boss._py = G.boss.y; }
  const pc = G.prevCam || (G.prevCam = { x: 0, y: 0 });
  pc.x = G.cam.x; pc.y = G.cam.y;
}
// Frame-pacing metrics for QA (audit4): ring of the last 240 frame times
// + sim/draw split. window.__wdPerf.snapshot() -> {avgMs, p50Ms, p99Ms,
// low1Fps, spikes(>25ms), worstMs, simMs, drawMs, steps, frames};
// .stats is the same object refreshed 2x/s for the debug HUD (backtick).
// No per-frame allocation: fixed Float32Array, stats mutated in place.
const PERF_N = 240, perfFrame = new Float32Array(PERF_N);
let perfI = 0, perfCount = 0, perfSpikes = 0, perfSim = 0, perfDraw = 0;
const perfStats = { avgMs: 0, p50Ms: 0, p99Ms: 0, low1Fps: 0, spikes: 0,
  worstMs: 0, simMs: 0, drawMs: 0, steps: 0, frames: 0,
  qualEff: 1, qualOffset: 0 };
const adaptive = createAdaptiveQuality();
function perfSnapshot() {
  const n = Math.min(perfCount, PERF_N);
  if (!n) return perfStats;
  const sorted = Array.from(perfFrame.subarray(0, n)).sort((a, b) => a - b);
  let sum = 0; for (let i = 0; i < n; i++) sum += sorted[i];
  perfStats.avgMs = +(sum / n).toFixed(2);
  perfStats.p50Ms = +sorted[n >> 1].toFixed(2);
  perfStats.p99Ms = +sorted[Math.min(n - 1, Math.floor(n * 0.99))].toFixed(2);
  perfStats.low1Fps = perfStats.p99Ms > 0 ? Math.round(1000 / perfStats.p99Ms) : 0;
  perfStats.worstMs = +sorted[n - 1].toFixed(1);
  perfStats.spikes = perfSpikes;
  perfStats.simMs = +perfSim.toFixed(2);
  perfStats.drawMs = +perfDraw.toFixed(2);
  perfStats.frames = perfCount;
  return perfStats;
}
if (typeof window !== 'undefined')
  window.__wdPerf = { snapshot: perfSnapshot, stats: perfStats, adaptive,
    reset() { perfI = 0; perfCount = 0; perfSpikes = 0; adaptive.reset(); } };
export function startLoop() {
  let fpsN = 0, fpsT = performance.now(), perfT = fpsT;
  function frame(now) { requestAnimationFrame(frame);
    const rawMs = now - last;
    let dtR = Math.min(rawMs / 1000, 0.05); last = now;
    if (rawMs > 0 && rawMs < 1000) {
      perfFrame[perfI] = rawMs; perfI = (perfI + 1) % PERF_N;
      perfCount++; if (rawMs > 25) perfSpikes++;
      // Adaptive quality: sustained overrun only (see physics.js).
      // Effective quality never exceeds the user's own setting.
      if (G.state === 'play') {
        perfStats.qualOffset = adaptive.step(rawMs);
        G._qualEff = clamp(G.S.qual + perfStats.qualOffset, 0, 2);
        perfStats.qualEff = G._qualEff;
      }
    }
    fpsN++; if (now - fpsT >= 1000) { G.fps = fpsN; fpsN = 0; fpsT = now; }
    const t0 = performance.now();
    latchInputs(); acc += dtR; let n = 0;
    // snapshot before EACH step: interpolation spans exactly one step even
    // on catch-up frames (hero no longer trails the whole catch-up jump)
    while (acc >= STEP && n < 4) { snapshot(); stepSim(STEP); acc -= STEP; n++; }
    if (n === 4) acc = 0;
    perfStats.steps = n;
    G.alpha = clamp(acc / STEP, 0, 1);
    if (G.hitstop <= 0) G.trauma = Math.max(0,
      G.trauma - dtR * FEEL.shake.decayPerSec); // #33
    const t1 = performance.now();
    draw();
    const t2 = performance.now();
    perfSim = perfSim * 0.9 + (t1 - t0) * 0.1;
    perfDraw = perfDraw * 0.9 + (t2 - t1) * 0.1;
    if (now - perfT >= 500) { perfT = now; perfSnapshot(); } }
  requestAnimationFrame(frame);
}

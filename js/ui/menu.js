import { G, P, resetPlayerTransientState } from '../core/state.js';
import { $, clamp, W, Bus } from '../core/utils.js';
import { I18N, applyLang } from '../core/i18n.js';
import { audio, sfx, AudioSys, setVolumes } from '../audio.js';
import { WORLD, GY, shrines, reset, loadRegion } from '../world/level.js';
import { burst, addShake } from '../systems/particles.js';
import { toast, setBossName } from './hud.js';
import { saveProgress, hasSave, saveSettings, saveLang, loadSave, clearSave,
  defaultProgress, slotInfo, setActiveSlot, canStartNgPlus,
  startNgPlus } from '../systems/save.js';
import { shiftMorality, MORALITY, recordDecision, endingId, recordNpcTalk,
  factionEffects, shopPrice, addNpcTrust } from '../systems/morality.js';
import { WEAPONS, RELICS, SKILLS, SKILL_BY_ID, ITEMS, canUnlock, equipRelic,
  DEFAULT_RELIC_SLOTS, weaponStateOf, upgradeWeapon, infuseWeapon,
  craftItem, sellItem, sellPrice, sellableItems, upgradeCost, INFUSIONS,
  CRAFT_RECIPES, makePlayerProjectile } from '../systems/progression.js';
import { NPCS, QUESTS, ENDINGS, FACTIONS, visibleCodex,
  codexCompletion } from '../systems/narrative.js';
import { startQuest, claimQuest, questStatus } from '../systems/quests.js';
import { REGION_NPC_MAP } from '../systems/registry.js';
import { fastTravelTarget } from '../world/level.js';
import { validateExtras, ACHIEVEMENTS, BOSS_SOUL_CHOICES, bossSoulChoice,
  secretEndingCheck, SECRET_ENDING, completionBreakdown, deathStatsSummary,
  merchantStock } from '../systems/extras.js';
import { extras, questEvent, checkAchievements,
  recordEchoOutcome } from '../systems/live.js';
import { applyStats, stats } from '../entities/player.js';
import { releaseAll } from '../input.js';
import { store } from '../core/storage.js';
// Full-game UI: menu, slots, map, inventory, skills, journal, dialogue,
// shop/blacksmith, shrine fast-travel, settings, pause, death, endings.
const panels = ['menu', 'settings', 'extras', 'pause', 'choice', 'over', 'end',
  'loading', 'story', 'dialogue', 'mapPanel', 'bagPanel', 'skillsPanel',
  'journalPanel', 'shopPanel', 'slotsPanel', 'shrinePanel'];
let setReturn = 'menu', panelReturn = 'play';
const L = () => G.lang;
export function show(id) {
  panels.forEach(p => { const el = $(p); if (el) el.classList.toggle('hidden', p !== id); });
  const inGame = ['play', 'pause', 'choice', 'dialogue', 'story'].includes(G.state) || !!id?.endsWith('Panel');
  $('hud').classList.toggle('hidden', !inGame);
  $('hudR').classList.toggle('hidden', !inGame);
  $('pauseBtn').classList.toggle('hidden', G.state !== 'play');
  $('continueBtn').disabled = !hasSave();
  updateTouch();
}
export function applyTouchVars() { const t = $('touch');
  t.style.setProperty('--btnScale', G.S.btnSize / 100);
  t.style.setProperty('--btnOp', G.S.btnOp / 100); }
export function updateTouch() { const coarse = matchMedia('(pointer:coarse)').matches;
  $('touch').classList.toggle('on',
    G.state === 'play' && (G.S.touch === 'on' || (G.S.touch === 'auto' && coarse))); }
function applyProgressToPlayer() {
  const pr = G.progress;
  P.mor = pr.mor; P.souls = pr.souls; P.flasks = pr.flasks;
  P.maxFlasks = pr.maxFlasks; P.spawn = pr.spawn; P.spawnRegion = pr.spawnRegion;
  G.deaths = pr.deaths; G.playTime = pr.time; G.firstKill = pr.firstKill;
  G.echo = pr.echo; applyStats(); P.hp = clamp(pr.hp, 1, P.maxhp);
  P.flasks = Math.min(P.flasks, P.maxFlasks);
}
export async function startGame(continueSave) {
  audio();
  showLoading(continueSave ? undefined : 'frostfall', 18);
  try {
    if (continueSave) { const pr = loadSave(); if (!pr) { show('menu'); return; }
      G.progress = pr; applyProgressToPlayer();
      setLoadProgress(55);
      await loadRegion(pr.region, pr.spawn);
      P.spawn = pr.spawn; P.spawnRegion = pr.spawnRegion; P.x = pr.spawn;
    } else {
      G.progress = defaultProgress(); reset(true); applyStats();
      P.hp = P.maxhp; P.flasks = P.maxFlasks;
      setLoadProgress(55);
      await loadRegion('frostfall', 170);
    }
  } catch (e) { show('menu');
    toast(L() === 'fa' ? 'بارگذاری ناموفق بود' : 'Loading failed'); return; }
  G.progress.extras = validateExtras(G.progress.extras);
  G.rank = { score: 0, recent: [] }; G._lifeStart = G.playTime || 0;
  setLoadProgress(100);
  G.state = 'play'; show(null); toast(I18N[L()].hint); sfx.ui(); saveProgress();
  checkAchievements();
  if (!continueSave) { const d = G.regionData;
    if (d?.story?.intro) storyCard(d.name[L()], d.story.intro[L()]); }
}
export function pauseGame() { if (G.state !== 'play') return;
  G.state = 'pause'; releaseAll(); show('pause'); }
export function resumeGame() { G.state = 'play'; releaseAll(); show(null); }
export function toMenu() { G.state = 'menu'; $('bossbar').classList.add('hidden');
  show('menu'); }
const LOAD_TIPS = [
  { fa: 'غلت (K) از میان ضربه‌ها رد می‌شود؛ لحظه آخر بزن تا ضدحمله بگیری.',
    en: 'Roll (K) passes through attacks; a last-moment roll earns a counter.' },
  { fa: 'دروازه هر منطقه با شکست نگهبانش باز می‌شود — نور طلایی یعنی راه باز است.',
    en: 'Each gate opens when its guardian falls — golden light means the way is open.' },
  { fa: 'پایین + حمله، ضربه سنگین است. نگه داشتن حمله هم آن را زنجیر می‌کند.',
    en: 'Down + attack is a heavy strike. Holding attack chains into one too.' },
  { fa: 'زیارتگاه‌ها جان و فلاسک را پر می‌کنند و نقطه بازگشت تو هستند.',
    en: 'Shrines restore health and flasks, and mark your return point.' },
];
let loadTipI = Math.floor(Math.random() * LOAD_TIPS.length);
export function setLoadProgress(pct) { const bar = $('loadBar');
  if (bar) bar.style.width = Math.max(0, Math.min(100, pct)) + '%'; }
export function showLoading(id, pct = 35) {
  const names = { frostfall: ['گذرگاه یخبندان', 'Frostfall Pass'],
    cathedral: ['کلیسای توخالی', 'Hollow Cathedral'],
    crimson: ['جنگل سرخ', 'Crimson Forest'],
    ashen: ['قلعه خاکستر', 'Ashen Fortress'], abyss: ['مغاک', 'The Abyss'] };
  $('loadTxt').textContent = L() === 'fa' ? 'در حال آماده‌سازی…' : 'Preparing…';
  $('loadSub').textContent = names[id] ? names[id][L() === 'fa' ? 0 : 1] : '';
  const tip = $('loadTip');
  if (tip) tip.textContent = LOAD_TIPS[loadTipI++ % LOAD_TIPS.length][L()];
  setLoadProgress(pct); show('loading'); }
export function hideLoading() { setLoadProgress(100);
  if (G.state === 'play') show(null); }
export function storyCard(title, txt) { $('storyTitle').textContent = title;
  $('storyTxt').textContent = txt; G.state = 'story'; show('story'); }
export function showBossBar(boss) { setBossName(boss.name ? boss.name[L()] : I18N[L()].boss);
  $('bossbar').classList.remove('hidden'); }
export function showEnding() {
  const pr = G.progress;
  const secret = pr && secretEndingCheck(
    { ...pr, mor: P.mor }, extras()).eligible;
  const id = secret ? SECRET_ENDING.id : endingId(), e = ENDINGS[id];
  G.state = 'end';
  if (pr && !pr.endings.includes(id)) pr.endings.push(id);
  $('endTxt').textContent = secret
    ? (L() === 'fa'
      ? 'نه هاله، نه شاخ. انسانی که هر پنج منطقه را پیمود، به همه کمک کرد و خودش ماند — شیطان سپید.'
      : 'Neither halo nor horns. A human who crossed all five regions, helped everyone, and stayed himself — the White Devil.')
    : (e ? (e.text?.[L()] || e.desc?.[L()] || '') : '');
  const h = document.querySelector('#end .title');
  if (h) h.textContent = secret ? SECRET_ENDING.name[L()]
    : (e?.title?.[L()] || e?.name?.[L()] || h.textContent);
  const ng = $('ngPlusBtn');
  if (ng) { ng.disabled = !canStartNgPlus(pr);
    ng.textContent = (L() === 'fa' ? 'بازی تازه+ (NG+' : 'New Game+ (NG+') +
      ((pr?.ngPlus || 0) + 1) + ')'; }
  show('end'); saveProgress(); checkAchievements();
}
export async function startNgPlusGame() {
  const r = startNgPlus(G.progress);
  if (!r.ok) { toast(L() === 'fa' ? 'اول یک پایان را ببین' : 'Finish the game first'); return; }
  G.progress = r.progress;
  G.progress.extras = validateExtras(G.progress.extras);
  reset(true); applyProgressToPlayer(); applyStats();
  P.hp = P.maxhp; P.flasks = P.maxFlasks; P.souls = G.progress.souls;
  showLoading('frostfall', 30);
  await loadRegion('frostfall', 170);
  G._lifeStart = G.playTime || 0;
  G.state = 'play'; show(null);
  toast((L() === 'fa' ? 'چرخهٔ تازه+ ' : 'NG+ cycle ') + r.ngPlus);
  saveProgress();
}
async function respawn() {
  const pr = G.progress;
  // soul echo: drop carried souls where you died (recoverable once)
  if (G.echo && P.souls > 0) recordEchoOutcome(false); // old echo overwritten
  if (P.souls > 0) { G.echo = { region: G.region, x: Math.round(P.x), souls: P.souls };
    if (pr) pr.echo = G.echo; P.souls = 0; }
  const spawnRegion = P.spawnRegion || 'frostfall', spawn = P.spawn;
  await loadRegion(spawnRegion, spawn);
  P.spawn = spawn; P.spawnRegion = spawnRegion; P.x = spawn;
  applyStats(); P.hp = P.maxhp; P.flasks = P.maxFlasks; P.st = P.maxSt;
  resetPlayerTransientState('respawn'); P.ifr = 1.6;
  G._lifeStart = G.playTime || 0; G.rank = { score: 0, recent: [] };
  G.state = 'play'; show(null); sfx.shrine(); saveProgress();
}
// ---------- panels ----------
export function openPanel(name) {
  if (G.state !== 'play' && G.state !== 'pause') return;
  panelReturn = G.state; G.state = 'pause'; releaseAll();
  ({ map: renderMap, bag: renderBag, skills: renderSkills,
     journal: renderJournal }[name] || (() => {}))();
  show(name + 'Panel');
}
function closePanel() {
  if (panelReturn === 'menu') { G.state = 'menu'; show('menu'); return; }
  G.state = panelReturn === 'pause' ? 'pause' : 'play';
  show(G.state === 'pause' ? 'pause' : null); }
const REGION_NAMES = { frostfall: ['گذرگاه یخبندان', 'Frostfall Pass'],
  cathedral: ['کلیسای توخالی', 'Hollow Cathedral'],
  crimson: ['جنگل سرخ', 'Crimson Forest'], ashen: ['قلعه خاکستر', 'Ashen Fortress'],
  abyss: ['مغاک', 'The Abyss'] };
function renderMap() {
  const pr = G.progress;
  const reveal = factionEffects(pr).mapReveal;
  const disc = reveal ? ['frostfall','cathedral','crimson','ashen','abyss']
    : (pr?.discovered || ['frostfall']);
  const order = ['frostfall', 'cathedral', 'crimson', 'ashen', 'abyss'];
  const fa = L() === 'fa';
  $('mapBody').innerHTML =
    '<div class="mapPath" dir="ltr">' + order.map((id, i) => {
      const known = disc.includes(id);
      const lit = pr.shrinesLit.filter(x => x.startsWith(id)).length;
      const cur = id === G.region;
      return `${i ? '<div class="mapLink' + (known ? ' lit' : '') + '"></div>' : ''}
      <div class="mapNode ${cur ? 'cur' : ''} ${known ? '' : 'lock'}">
        <div class="mapGem">${cur ? '◆' : known ? '◇' : '?'}</div>
        <b>${known ? REGION_NAMES[id][fa ? 0 : 1] : '؟؟؟'}</b>
        <span>${known ? (fa ? `زیارتگاه روشن: ${lit}` : `Lit shrines: ${lit}`) : (fa ? 'کشف نشده' : 'Undiscovered')}</span>
        ${cur ? `<span class="mapHere">${fa ? 'اینجایی' : 'You are here'}</span>`
          : fastTravelTarget(pr, id) ? `<button data-travel="${id}">${fa ? 'سفر سریع' : 'Fast travel'}</button>`
          : known ? `<span class="mapDim">${fa ? 'زیارتگاه روشن لازم است' : 'Needs a lit shrine'}</span>` : ''}
      </div>`; }).join('') + '</div>' +
    `<p class="panelHint">${fa
      ? 'دروازه هر منطقه با شکست نگهبانش باز می‌شود و با نور طلایی می‌درخشد. نزدیکش E بزن.'
      : 'Each gate opens when its guardian falls and glows gold. Press E beside it.'}</p>`;
  $('mapBody').querySelectorAll('[data-travel]').forEach(b =>
    b.onclick = async () => { const t = fastTravelTarget(G.progress, b.dataset.travel);
      if (!t) { toast(L() === 'fa' ? 'زیارتگاه روشنی آنجا نیست' : 'No lit shrine there'); return; }
      G.state = 'play'; showLoading(t.region, 40);
      await loadRegion(t.region, t.x); show(null); saveProgress(); });
}
function renderBag() {
  const pr = G.progress; if (!pr) return;
  const st = stats();
  const weapons = Object.values(WEAPONS).map(w => {
    const owned = pr.weaponsOwned.includes(w.id);
    const ws = weaponStateOf(pr, w.id);
    return `<div class="cell ${pr.weapon === w.id ? 'sel' : ''}"><b>${w.name[L()]}${ws.level ? ' +' + ws.level : ''}${ws.infusion ? ' · ' + INFUSIONS[ws.infusion].name[L()] : ''}</b>
      ${w.desc[L()]}<br>${owned
        ? `<button data-weapon="${w.id}" ${pr.weapon === w.id ? 'disabled' : ''}>${L() === 'fa' ? 'تجهیز' : 'Equip'}</button>`
        : `<button data-buyweapon="${w.id}">${L() === 'fa' ? 'خرید' : 'Buy'} 900</button>`}</div>`; }).join('');
  const relics = Object.values(RELICS).sort((a, b) =>
    (pr.relicsOwned.includes(b.id) ? 1 : 0) - (pr.relicsOwned.includes(a.id) ? 1 : 0)).map(r => {
    const owned = pr.relicsOwned.includes(r.id), eq = pr.relics.includes(r.id);
    return `<div class="cell ${eq ? 'sel' : ''} ${owned ? '' : 'dim'}"><b>${r.name[L()]} <small>(${r.slotCost})</small></b>
      ${r.desc[L()]}<br>${owned
        ? `<button data-relic="${r.id}">${eq ? (L() === 'fa' ? 'بردار' : 'Unequip') : (L() === 'fa' ? 'تجهیز' : 'Equip')}</button>`
        : `<span>${L() === 'fa' ? 'پیدا نشده' : 'Not found'}</span>`}</div>`; }).join('');
  const sellMul = factionEffects(pr).sellPriceMul;
  const items = Object.entries(pr.items).filter(([, n]) => n > 0).map(([id, n]) => {
    const sp = sellPrice(id, { priceMul: sellMul });
    const soulChoices = BOSS_SOUL_CHOICES[id] &&
      !extras().bossSoulChoices[id]
      ? BOSS_SOUL_CHOICES[id].map(c =>
        `<button data-soulchoice="${id}:${c.id}">${c.name[L()]}</button>`).join(' ')
      : '';
    return `<div class="cell"><b>${ITEMS[id]?.name[L()] || id} ×${n}</b>${ITEMS[id]?.desc[L()] || ''}
     ${ITEMS[id]?.effect ? `<br><button data-use="${id}">${L() === 'fa' ? 'مصرف' : 'Use'}</button>` : ''}
     ${sp ? `<button data-sell="${id}">${L() === 'fa' ? 'فروش' : 'Sell'} ${sp}</button>` : ''}
     ${soulChoices ? '<br>' + soulChoices : ''}</div>`; }).join('')
    || `<div class="cell">${L() === 'fa' ? 'خالی است' : 'Empty'}</div>`;
  $('bagBody').innerHTML =
    `<div class="statBar"><span>✦ ${P.souls}</span><span>${L() === 'fa' ? 'جان' : 'HP'} ${P.maxhp}</span><span>${L() === 'fa' ? 'استقامت' : 'ST'} ${P.maxSt}</span><span>${L() === 'fa' ? 'اسلات یادگار' : 'Relic slots'} ${st.relicSlotsUsed}/${st.relicSlots}</span></div>
     <h3 class="secHead">${L() === 'fa' ? 'سلاح‌ها' : 'Weapons'}</h3><div class="grid">${weapons}</div>
     <h3 class="secHead">${L() === 'fa' ? 'یادگارها' : 'Relics'}</h3><div class="grid">${relics}</div>
     <h3 class="secHead">${L() === 'fa' ? 'آیتم‌ها' : 'Items'}</h3><div class="grid">${items}</div>`;
  $('bagBody').querySelectorAll('[data-weapon]').forEach(b => b.onclick = () => {
    pr.weapon = b.dataset.weapon; applyStats(); renderBag(); saveProgress(); });
  $('bagBody').querySelectorAll('[data-buyweapon]').forEach(b => b.onclick = () => {
    if (P.souls < 900) { toast(L() === 'fa' ? 'روح کافی نیست' : 'Not enough souls'); return; }
    P.souls -= 900; pr.weaponsOwned.push(b.dataset.buyweapon);
    pr.weapon = b.dataset.buyweapon; applyStats(); renderBag(); saveProgress(); });
  $('bagBody').querySelectorAll('[data-relic]').forEach(b => b.onclick = () => {
    const id = b.dataset.relic;
    if (pr.relics.includes(id)) pr.relics = pr.relics.filter(r => r !== id);
    else { const r = equipRelic(pr.relics, id, stats().relicSlots);
      if (!r.ok) { toast(L() === 'fa' ? 'اسلات کافی نیست' : 'Not enough slots'); return; }
      pr.relics = r.equipped; }
    applyStats(); renderBag(); saveProgress(); });
  $('bagBody').querySelectorAll('[data-use]').forEach(b => b.onclick = () => {
    useItem(b.dataset.use); renderBag(); });
  $('bagBody').querySelectorAll('[data-sell]').forEach(b => b.onclick = () => {
    const r = sellItem(pr, b.dataset.sell, 1,
      { souls: P.souls, priceMul: factionEffects(pr).sellPriceMul });
    if (r.ok) { P.souls += r.soulsDelta; sfx.soul();
      toast('+' + r.soulsDelta); checkAchievements(); }
    renderBag(); saveProgress(); });
  $('bagBody').querySelectorAll('[data-soulchoice]').forEach(b => b.onclick = () => {
    const [soulId, choiceId] = b.dataset.soulchoice.split(':');
    const ex = extras();
    const r = bossSoulChoice(soulId, choiceId, pr.items, ex.bossSoulChoices);
    if (!r.ok) { toast(L() === 'fa' ? 'ممکن نیست' : 'Not possible'); return; }
    pr.items = r.items; ex.bossSoulChoices = r.chosen;
    if (r.gain.souls) P.souls += r.gain.souls;
    if (r.gain.relic && RELICS[r.gain.relic] &&
        !pr.relicsOwned.includes(r.gain.relic)) {
      pr.relicsOwned.push(r.gain.relic);
      toast(RELICS[r.gain.relic].name[L()]); }
    if (r.gain.skill && SKILL_BY_ID[r.gain.skill] &&
        !pr.skills.includes(r.gain.skill)) {
      pr.skills.push(r.gain.skill); toast(SKILL_BY_ID[r.gain.skill].name[L()]); }
    if (r.gain.focusMaxBonus) { ex.focusMaxBonus =
      (ex.focusMaxBonus || 0) + r.gain.focusMaxBonus;
      toast(L() === 'fa' ? 'تمرکز بیشتر شد' : 'Focus deepened'); }
    applyStats(); checkAchievements(); renderBag(); saveProgress(); });
}
export function useItem(id) {
  const pr = G.progress, it = ITEMS[id];
  if (!pr || !it || !(pr.items[id] > 0)) return;
  pr.items[id]--;
  const fx = it.effect;
  if (fx?.key === 'gainSouls') P.souls += fx.value;
  else if (fx?.key === 'heal') P.hp = clamp(P.hp + fx.value, 0, P.maxhp);
  else if (fx?.key === 'cleanseStatus') P.status = {};
  else if (fx?.key === 'staminaRegenBuff') P.st = P.maxSt;
  else if (fx?.key === 'throwDamage') {
    G.projectiles.push(makePlayerProjectile(id, P.x + P.dir * 20, P.y + 16,
      P.dir)); }
  toast(it.name[L()]); saveProgress();
}
export function cycleWeapon() {
  const pr = G.progress; if (!pr) return;
  const owned = pr.weaponsOwned.filter(id => WEAPONS[id]);
  const i = owned.indexOf(pr.weapon);
  pr.weapon = owned[(i + 1) % owned.length];
  applyStats(); toast(WEAPONS[pr.weapon].name[L()]); saveProgress();
}
function renderSkills() {
  const pr = G.progress; if (!pr) return;
  const treeNames = { holy: L() === 'fa' ? 'مقدس' : 'Holy',
    abyssal: L() === 'fa' ? 'مغاکی' : 'Abyssal', human: L() === 'fa' ? 'انسانی' : 'Human' };
  $('skillsBody').innerHTML =
    `<div class="statBar"><span>✦ ${P.souls}</span></div><div class="skillCols">` +
    Object.entries(SKILLS).map(([tree, nodes]) =>
      `<div class="skillCol tree-${tree}"><h3 class="secHead">${treeNames[tree]}</h3>` + nodes.map(n => {
        const owned = pr.skills.includes(n.id);
        const ok = canUnlock(n.id, pr.skills, P.souls);
        return `<div class="cell ${owned ? 'sel' : ''}"><b>${n.name[L()]}</b>${n.desc[L()]}
          <br>${owned ? '✓' : `<button data-skill="${n.id}" ${ok ? '' : 'disabled'}>${n.cost} روح</button>`}</div>`;
      }).join('') + '</div>').join('') + '</div>';
  $('skillsBody').querySelectorAll('[data-skill]').forEach(b => b.onclick = () => {
    const n = SKILL_BY_ID[b.dataset.skill];
    if (!canUnlock(n.id, pr.skills, P.souls)) return;
    P.souls -= n.cost; pr.skills.push(n.id); applyStats();
    toast(n.name[L()]); renderSkills(); saveProgress(); });
}
function renderJournal() {
  const pr = G.progress; if (!pr) return;
  const fa = L() === 'fa', ex = extras();
  const quests = QUESTS.map(q => {
    const st = questStatus(pr, q.id);
    const stageDef = q.stages[Math.min(st.stage, q.stages.length - 1)];
    const stateTxt = st.status === 'available' ? (fa ? 'شروع نشده' : 'Not started')
      : st.status === 'claimed' ? (fa ? 'تحویل داده شد ✓' : 'Claimed ✓')
      : st.status === 'ready' ? (fa ? 'آمادهٔ تحویل!' : 'Ready to claim!')
      : st.status === 'failed' ? (fa ? 'شکست خورد' : 'Failed')
      : `${fa ? 'مرحله' : 'Stage'} ${st.stage + 1}/${q.stages.length}` +
        (stageDef?.objective?.count > 1
          ? ` (${st.count || 0}/${stageDef.objective.count})` : '');
    return `<div class="cell ${st.status === 'ready' ? 'sel' : ''}"><b>${q.title?.[L()] || q.name?.[L()] || q.id}</b>
      ${q.desc?.[L()] || ''}<br>${stateTxt}
      ${st.status === 'active' && stageDef?.title ? '<br>' + stageDef.title[L()] : ''}
      ${st.status === 'ready' ? `<br><button data-claim="${q.id}">${fa ? 'دریافت پاداش' : 'Claim reward'} (${q.reward?.souls || 0} ${fa ? 'روح' : 'souls'})</button>` : ''}</div>`; }).join('');
  const decisions = pr.decisions.map(d =>
    `<div class="cell"><b>${d.id}</b>${d.choice} · ${d.region}</div>`).join('')
    || `<div class="cell">${fa ? 'هنوز تصمیمی ثبت نشده' : 'No decisions yet'}</div>`;
  const factions = FACTIONS.map(f =>
    `<div class="cell"><b>${f.name[L()]}</b>${pr.factions[f.id === 'order_of_light' ? 'light' : f.id === 'abyss_court' ? 'abyss' : 'forsaken'] ?? 0}</div>`).join('');
  const cc = codexCompletion(pr);
  const codex = visibleCodex(pr).map(c =>
    `<div class="cell ${c.discovered ? '' : 'dim'}"><b>${c.title?.[L()] || c.name?.[L()] || ''}</b>${c.text?.[L()] || c.desc?.[L()] || ''}</div>`).join('');
  const ach = ACHIEVEMENTS.map(a => {
    const got = ex.achievements.includes(a.id);
    return `<div class="cell ${got ? 'sel' : 'dim'}"><b>${got || !a.hidden ? a.name[L()] : '؟؟؟'}</b>${got || !a.hidden ? a.desc[L()] : (fa ? 'راز…' : 'Hidden…')}</div>`;
  }).join('');
  const comp = completionBreakdown(pr, ex);
  const ds = deathStatsSummary(ex.deathStats);
  const secretMissing = secretEndingCheck({ ...pr, mor: P.mor }, ex).missing.length;
  $('journalBody').innerHTML =
    `<div class="statBar"><span>${fa ? 'تکمیل بازی' : 'Completion'} ${comp.pct}%</span>
     <span>${fa ? 'مرگ‌ها' : 'Deaths'} ${ds.deaths}</span>
     <span>Codex ${cc.found}/${cc.total}</span>
     <span>${fa ? 'دستاوردها' : 'Achievements'} ${ex.achievements.length}/${ACHIEVEMENTS.length}</span></div>
     <h3 class="secHead">${fa ? 'مأموریت‌ها' : 'Quests'}</h3><div class="grid">${quests}</div>
     <h3 class="secHead">${fa ? 'دستاوردها' : 'Achievements'}</h3><div class="grid">${ach}</div>
     <h3 class="secHead">${fa ? 'تصمیم‌ها' : 'Decisions'}</h3><div class="grid">${decisions}</div>
     <h3 class="secHead">${fa ? 'گروه‌ها' : 'Factions'}</h3><div class="grid">${factions}</div>
     <h3 class="secHead">Codex</h3><div class="grid">${codex}</div>
     <p class="panelHint">${secretMissing === 0
       ? (fa ? 'راه پنجم باز است…' : 'The fifth road is open…')
       : (fa ? `شایعهٔ پایان پنجم: هنوز ${secretMissing} شرط ناتمام است.`
             : `Rumor of a fifth ending: ${secretMissing} conditions remain.`)}</p>`;
  $('journalBody').querySelectorAll('[data-claim]').forEach(b => b.onclick = () => {
    const r = claimQuest(pr, b.dataset.claim, { souls: P.souls });
    if (r.ok) { P.souls += r.soulsDelta; sfx.shrine();
      toast((fa ? 'پاداش: +' : 'Reward: +') + r.soulsDelta +
        (r.item && ITEMS[r.item] ? ' · ' + ITEMS[r.item].name[L()] : ''));
      if (r.item) questEvent({ type: 'collect', item: r.item, count: 1 });
      checkAchievements(); }
    renderJournal(); saveProgress(); });
}
// ---------- dialogue / shop ----------
let curNpc = null;
export function talkNpc(regionNpcId) {
  const id = REGION_NPC_MAP[regionNpcId] || regionNpcId;
  curNpc = NPCS.find(n => n.id === id) || NPCS[2];
  G.state = 'dialogue'; releaseAll();
  // talking builds trust + advances talk objectives (audit3 #3/#16)
  if (G.progress) { recordNpcTalk(G.progress, curNpc.id);
    questEvent({ type: 'talk', npc: curNpc.id }); }
  showNode(curNpc.startNode || 'start');
}
function showNode(nodeId) {
  const node = curNpc.dialogue.find(n => n.id === nodeId) || curNpc.dialogue[0];
  $('npcName').textContent = curNpc.name[L()];
  $('npcTxt').textContent = node.text[L()];
  const nav = $('npcChoices'); nav.innerHTML = '';
  (node.choices || [{ text: { fa: 'خداحافظ', en: 'Farewell' }, next: null }]).forEach(ch => {
    const b = document.createElement('button'); b.className = 'mi';
    b.textContent = ch.text[L()];
    b.onclick = () => { applyEffect(ch.effect);
      if (ch.next) showNode(ch.next);
      else { G.state = 'play'; show(null); saveProgress(); } };
    nav.appendChild(b); });
  show('dialogue');
}
function applyEffect(effect) {
  if (!effect) return;
  const pr = G.progress;
  for (const part of String(effect).split(',')) {
    const [kind, a, b] = part.trim().split(':');
    if (kind === 'morality') shiftMorality(+a || 0);
    else if (kind === 'quest' && a === 'start' && pr) {
      const r = startQuest(pr, b);
      if (r.ok) { toast((L() === 'fa' ? 'مأموریت جدید: ' : 'New quest: ') +
          (QUESTS.find(q => q.id === b)?.title[L()] || b));
        questEvent({ type: 'talk', npc: curNpc?.id }); } }
    else if (kind === 'item' && a === 'give' && pr) {
      pr.items[b] = (pr.items[b] || 0) + 1;
      questEvent({ type: 'collect', item: b, count: 1 }); }
    else if (kind === 'shop') setTimeout(() => openShop(a), 60);
    else if (kind === 'map' && a === 'unlock' && pr && !pr.discovered.includes(b))
      pr.discovered.push(b);
    else if (kind === 'trust' && pr) addNpcTrust(pr, curNpc?.id, +a || 0);
    else if (kind === 'flag' && pr) {
      recordDecision('flag:' + a, a);
      questEvent({ type: 'choice', decision: 'flag:' + a });
      questEvent({ type: 'choice', decision: a });
      checkAchievements(); }
  }
}
export function openShop(npcId) {
  const pr = G.progress; if (!pr) return;
  G.state = 'pause'; panelReturn = 'play';
  const smith = npcId === 'blacksmith', fa = L() === 'fa';
  const fx = factionEffects(pr);
  $('shopTitle').textContent = smith
    ? (fa ? 'آهنگری' : 'Blacksmith') : (fa ? 'فروشگاه' : 'Merchant');
  let body = `<p class="tagline">${fa ? 'روح' : 'Souls'}: ${P.souls}</p>`;
  if (smith) {
    const priceMul = fx.smithPriceMul;
    const ws = weaponStateOf(pr, pr.weapon);
    const cost = upgradeCost(ws.level);
    const upPrice = cost ? Math.round(cost.souls * priceMul) : null;
    body += `<h3 class="secHead">${fa ? 'ارتقای سلاح' : 'Upgrade weapon'}</h3><div class="grid">
      <div class="cell"><b>${WEAPONS[pr.weapon].name[L()]} +${ws.level}</b>
      ${cost ? `${upPrice} ${fa ? 'روح' : 'souls'} + ${ITEMS[cost.material].name[L()]} ×${cost.materialCount} (${pr.items[cost.material] || 0})`
             : (fa ? 'حداکثر سطح' : 'Max level')}
      ${cost ? `<br><button data-upgrade="1">${fa ? 'ارتقا' : 'Upgrade'}</button>` : ''}</div></div>
      <h3 class="secHead">${fa ? 'آغشته‌سازی' : 'Infusion'}</h3><div class="grid">` +
      Object.values(INFUSIONS).map(inf =>
        `<div class="cell ${ws.infusion === inf.id ? 'sel' : ''}"><b>${inf.name[L()]}</b>
         ${Math.round(inf.souls * priceMul)} ${fa ? 'روح' : 'souls'} + ${ITEMS[inf.material].name[L()]} ×${inf.materialCount} (${pr.items[inf.material] || 0})
         <br><button data-infuse="${inf.id}" ${ws.infusion === inf.id ? 'disabled' : ''}>${fa ? 'آغشته کن' : 'Infuse'}</button></div>`).join('') +
      `</div><h3 class="secHead">${fa ? 'ساخت' : 'Craft'}</h3><div class="grid">` +
      Object.values(CRAFT_RECIPES).map(r =>
        `<div class="cell"><b>${ITEMS[r.out].name[L()]}</b>
         ${Object.entries(r.materials).map(([m, n]) =>
           `${ITEMS[m].name[L()]} ×${n} (${pr.items[m] || 0})`).join(' + ')}
         ${r.souls ? ' + ' + Math.round(r.souls * priceMul) + (fa ? ' روح' : ' souls') : ''}
         <br><button data-craft="${r.id}">${fa ? 'بساز' : 'Craft'}</button></div>`).join('') +
      `</div><h3 class="secHead">${fa ? 'توان‌ها' : 'Attributes'}</h3><div class="grid">` +
      [['str', 'قدرت', 'Strength'], ['vit', 'توان', 'Vitality'],
       ['end', 'استقامت', 'Endurance'], ['arc', 'راز', 'Arcana']]
        .map(([k, f, e]) => `<div class="cell"><b>${fa ? f : e} +1</b>
          ${shopPrice(pr, 300)} ${fa ? 'روح' : 'souls'} (${pr.attrs[k] || 0})
          <br><button data-attr="${k}">${fa ? 'خرید' : 'Buy'}</button></div>`).join('') +
      '</div>';
  } else {
    const stock = merchantStock(G.region, pr.ngPlus);
    const ids = fx.rareStock && !stock.some(g => g.id === 'soul_shard')
      ? [...stock, { id: 'soul_shard', price: 240 }] : stock;
    body += `<h3 class="secHead">${fa ? 'خرید' : 'Buy'}</h3><div class="grid">` +
      ids.filter(g => ITEMS[g.id]).map(g => {
        const price = shopPrice(pr, g.price);
        return `<div class="cell"><b>${ITEMS[g.id].name[L()]}</b>${ITEMS[g.id].desc[L()]}
          <br>${price} ${fa ? 'روح' : 'souls'}
          <br><button data-buy="${g.id}" data-price="${price}">${fa ? 'خرید' : 'Buy'}</button></div>`;
      }).join('') + '</div>';
  }
  // sell section (both shops): half value, faction/trust adjusted
  const sellables = sellableItems(pr);
  body += `<h3 class="secHead">${fa ? 'فروش' : 'Sell'}</h3><div class="grid">` +
    (sellables.length ? sellables.map(({ id, count }) => {
      const sp = sellPrice(id, { priceMul: fx.sellPriceMul });
      return `<div class="cell"><b>${ITEMS[id].name[L()]} ×${count}</b>${sp} ${fa ? 'روح' : 'souls'}
        <br><button data-sellshop="${id}">${fa ? 'فروش' : 'Sell'}</button></div>`;
    }).join('') : `<div class="cell">${fa ? 'چیزی برای فروش نیست' : 'Nothing to sell'}</div>`) +
    '</div>';
  $('shopBody').innerHTML = body;
  const fail = r => toast(r?.reason === 'not-enough-material'
    ? (fa ? 'مواد کافی نیست' : 'Not enough materials')
    : (fa ? 'روح کافی نیست' : 'Not enough souls'));
  $('shopBody').querySelectorAll('[data-buy]').forEach(b => b.onclick = () => {
    const price = +b.dataset.price;
    if (P.souls < price) { fail(); return; }
    P.souls -= price;
    pr.items[b.dataset.buy] = (pr.items[b.dataset.buy] || 0) + 1;
    questEvent({ type: 'collect', item: b.dataset.buy, count: 1 });
    toast(fa ? 'خریده شد' : 'Purchased'); openShop(npcId); saveProgress(); });
  $('shopBody').querySelectorAll('[data-attr]').forEach(b => b.onclick = () => {
    const price = shopPrice(pr, 300);
    if (P.souls < price) { fail(); return; }
    P.souls -= price;
    pr.attrs[b.dataset.attr] = (pr.attrs[b.dataset.attr] || 0) + 1;
    applyStats(); P.hp = P.maxhp;
    toast(fa ? 'توان بیشتر شد' : 'Attribute raised');
    openShop(npcId); saveProgress(); });
  const up = $('shopBody').querySelector('[data-upgrade]');
  if (up) up.onclick = () => {
    const r = upgradeWeapon(pr, pr.weapon,
      { souls: P.souls, priceMul: fx.smithPriceMul });
    if (!r.ok) { fail(r); return; }
    P.souls += r.soulsDelta;
    extras().weaponUpgrades[pr.weapon] = r.level; // achievement mirror
    applyStats(); sfx.shrine();
    toast(WEAPONS[pr.weapon].name[L()] + ' +' + r.level);
    checkAchievements(); openShop(npcId); saveProgress(); };
  $('shopBody').querySelectorAll('[data-infuse]').forEach(b => b.onclick = () => {
    const r = infuseWeapon(pr, pr.weapon, b.dataset.infuse,
      { souls: P.souls, priceMul: fx.smithPriceMul });
    if (!r.ok) { fail(r); return; }
    P.souls += r.soulsDelta; applyStats(); sfx.shrine();
    toast(INFUSIONS[b.dataset.infuse].name[L()]);
    openShop(npcId); saveProgress(); });
  $('shopBody').querySelectorAll('[data-craft]').forEach(b => b.onclick = () => {
    const r = craftItem(pr, b.dataset.craft,
      { souls: P.souls, priceMul: fx.smithPriceMul });
    if (!r.ok) { fail(r); return; }
    P.souls += r.soulsDelta; extras().crafted++;
    questEvent({ type: 'collect', item: r.item, count: r.count });
    toast(ITEMS[r.item].name[L()]);
    checkAchievements(); openShop(npcId); saveProgress(); });
  $('shopBody').querySelectorAll('[data-sellshop]').forEach(b => b.onclick = () => {
    const r = sellItem(pr, b.dataset.sellshop, 1,
      { souls: P.souls, priceMul: fx.sellPriceMul });
    if (r.ok) { P.souls += r.soulsDelta; sfx.soul(); toast('+' + r.soulsDelta); }
    openShop(npcId); saveProgress(); });
  show('shopPanel');
}
// ---------- shrine panel (rest / upgrade / fast travel entry) ----------
export function openShrine(shrine) {
  const pr = G.progress; if (!pr) return;
  G.state = 'pause'; panelReturn = 'play';
  const fa = L() === 'fa';
  const dests = ['frostfall', 'cathedral', 'crimson', 'ashen', 'abyss']
    .map(id => ({ id, t: fastTravelTarget(pr, id) }))
    .filter(d => d.t && d.id !== G.region);
  $('shrineBody').innerHTML =
    `<p class="tagline">${fa ? 'زیارتگاه — روح' : 'Shrine — souls'}: ${P.souls}</p>
     <div class="grid">
      <div class="cell"><b>${fa ? 'استراحت' : 'Rest'}</b>
        ${fa ? 'جان و فلاسک پر می‌شود؛ دشمنان برمی‌گردند.' : 'Restore health and flasks; enemies return.'}
        <br><button data-shrine="rest">${fa ? 'استراحت' : 'Rest'}</button></div>
      <div class="cell"><b>${fa ? 'مهارت‌ها' : 'Skills'}</b>
        ${fa ? 'روح‌ها را خرج کن و قوی‌تر شو.' : 'Spend souls, grow stronger.'}
        <br><button data-shrine="skills">${fa ? 'باز کن' : 'Open'}</button></div>
      <div class="cell"><b>${fa ? 'نقشه و سفر سریع' : 'Map & fast travel'}</b>
        ${dests.length ? dests.map(d => REGION_NAMES[d.id][fa ? 0 : 1]).join(' · ')
          : (fa ? 'هنوز زیارتگاه دیگری روشن نیست.' : 'No other lit shrine yet.')}
        <br><button data-shrine="map">${fa ? 'باز کن' : 'Open'}</button></div>
     </div>`;
  $('shrineBody').querySelectorAll('[data-shrine]').forEach(b => b.onclick = async () => {
    if (b.dataset.shrine === 'rest') {
      P.hp = P.maxhp; P.flasks = P.maxFlasks; P.st = P.maxSt;
      if (shrine) { P.spawn = shrine.x; P.spawnRegion = G.region; }
      await loadRegion(G.region, P.x); // enemies return, position kept
      P.hp = P.maxhp; P.flasks = P.maxFlasks;
      G.state = 'play'; show(null); sfx.shrine();
      toast(fa ? 'استراحت کردی' : 'Rested'); saveProgress();
    } else if (b.dataset.shrine === 'skills') { G.state = 'play'; openPanel('skills'); }
    else { G.state = 'play'; openPanel('map'); }
  });
  show('shrinePanel');
}
// ---------- slots ----------
function renderSlots() {
  $('slotsBody').innerHTML = slotInfo().map((s, i) =>
    `<div class="cell" style="margin-bottom:8px"><b>${L() === 'fa' ? 'ذخیره' : 'Slot'} ${i + 1}${G.slot === i ? ' ●' : ''}</b>
     ${s ? `${REGION_NAMES[s.region]?.[L() === 'fa' ? 0 : 1] || s.region} · روح ${s.souls} · مرگ ${s.deaths}` : (L() === 'fa' ? 'خالی' : 'Empty')}
     <br><button data-slot="${i}">${L() === 'fa' ? 'انتخاب' : 'Select'}</button>
     ${s ? `<button data-delslot="${i}">${L() === 'fa' ? 'حذف' : 'Delete'}</button>` : ''}</div>`).join('');
  $('slotsBody').querySelectorAll('[data-slot]').forEach(b => b.onclick = () => {
    setActiveSlot(+b.dataset.slot); // persists + restores on refresh (#12)
    renderSlots(); show('menu'); });
  $('slotsBody').querySelectorAll('[data-delslot]').forEach(b => b.onclick = () => {
    clearSave(+b.dataset.delslot); renderSlots(); show('slotsPanel'); });
}
export function bind() {
  $('sMusic').value = G.S.music; $('sSfx').value = G.S.sfx;
  $('sMusicVal').textContent = G.S.music; $('sSfxVal').textContent = G.S.sfx;
  for (const [id, key] of [['sShake', 'shake'], ['sReduced', 'reduced'], ['sContrast', 'contrast']]) {
    const el = $(id); if (!el) continue;
    el.classList.toggle('on', !!G.S[key]); el.setAttribute('aria-checked', !!G.S[key]); }
  $('sParts').value = G.S.parts; $('sTouch').value = G.S.touch;
  if ($('sQual2')) $('sQual2').value = G.S.qual;
  if ($('sDiff')) $('sDiff').value = G.S.difficulty;
  if ($('sText')) { $('sText').value = G.S.textScale; $('sTextVal').textContent = G.S.textScale; }
  $('sBtnSize').value = G.S.btnSize; $('sBtnSizeVal').textContent = G.S.btnSize;
  $('sBtnOp').value = G.S.btnOp; $('sBtnOpVal').textContent = G.S.btnOp;
  document.body.classList.toggle('contrast', !!G.S.contrast);
  document.documentElement.style.fontSize = G.S.textScale + '%';
  applyTouchVars();
}
export function initMenu() {
  G.slot = clamp(+store.get('wd-slot') || 0, 0, 2);
  bind();
  $('flasks').innerHTML = '<div class="flask"></div>'.repeat(3);
  $('newBtn').onclick = () => startGame(false);
  $('continueBtn').onclick = () => startGame(true);
  $('againBtn').onclick = () => startGame(false);
  if ($('ngPlusBtn')) $('ngPlusBtn').onclick = () => startNgPlusGame();
  $('resumeBtn').onclick = resumeGame;
  $('pauseBtn').onclick = () => { if (G.state === 'play') pauseGame(); };
  $('quitBtn').onclick = toMenu; $('overQuit').onclick = toMenu; $('endQuit').onclick = toMenu;
  $('respawnBtn').onclick = respawn;
  $('setBtn').onclick = () => { setReturn = 'menu'; show('settings'); };
  $('pauseSet').onclick = () => { setReturn = 'pause'; show('settings'); };
  $('setBack').onclick = () => show(setReturn);
  $('extrasBtn').onclick = () => show('extras');
  $('extrasBack').onclick = () => show('menu');
  $('slotsBtn').onclick = () => { panelReturn = 'menu'; renderSlots(); show('slotsPanel'); };
  $('pauseMap').onclick = () => openPanel('map');
  $('pauseBag').onclick = () => openPanel('bag');
  $('pauseSkills').onclick = () => openPanel('skills');
  $('pauseJournal').onclick = () => openPanel('journal');
  $('storyOk').onclick = () => { G.state = 'play'; show(null); };
  document.querySelectorAll('[data-close]').forEach(b => b.onclick = closePanel);
  $('langBtn').onclick = () => { G.lang = G.lang === 'fa' ? 'en' : 'fa';
    saveLang(); applyLang(); audio(); sfx.ui(); };
  $('spareBtn').onclick = () => { G.wounded.done = true;
    recordDecision('wounded_man', 'spare', MORALITY.spare, 'light', 15);
    if (G.progress) G.progress.choice = true;
    G.state = 'play'; show(null); toast(I18N[L()].spared); sfx.spare();
    questEvent({ type: 'choice', decision: 'wounded_man' });
    checkAchievements(); saveProgress();
    burst(G.wounded.x, GY - 30, 34, '#ffe9a8', 125, 1.25, -80, 2); Bus.emit('choice', 'spare'); };
  $('killBtn').onclick = () => { G.wounded.done = true;
    recordDecision('wounded_man', 'kill', MORALITY.killWounded, 'abyss', 15);
    if (G.progress) G.progress.choice = true;
    G.state = 'play'; show(null); toast(I18N[L()].killed); sfx.kill();
    questEvent({ type: 'choice', decision: 'wounded_man' });
    checkAchievements(); saveProgress();
    addShake(0.5); G.hitstop = 0.08; burst(G.wounded.x, GY - 14, 42, '#a02030', 185, 1.05);
    Bus.emit('choice', 'kill'); };
  $('mapIcon').onclick = () => openPanel('map');
  $('bagIcon').onclick = () => openPanel('bag');
  document.querySelectorAll('.menuList').forEach(list => {
    list.querySelectorAll('.mi').forEach(b => b.addEventListener('mouseenter', () => {
      list.querySelectorAll('.mi').forEach(x => x.classList.remove('sel'));
      b.classList.add('sel'); if (AudioSys.AC) sfx.uiMove(); })); });
  addEventListener('keydown', e => { if (G.state === 'play') return;
    if (G.state === 'story' && ['e', ' ', 'Enter'].includes(e.key)) {
      e.preventDefault(); $('storyOk').click(); return; }
    const open = panels.find(p => $(p) && !$(p).classList.contains('hidden'));
    if (!open) return;
    const items = [...$(open).querySelectorAll('.mi:not(:disabled)')];
    if (!items.length) return;
    let i = items.findIndex(b => b.classList.contains('sel'));
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault();
      i = (i + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length;
      items.forEach(x => x.classList.remove('sel')); items[i].classList.add('sel');
      audio(); sfx.uiMove(); }
    if (e.key === 'Enter' && i >= 0) items[i].click(); });
  $('sMusic').oninput = e => { G.S.music = +e.target.value;
    $('sMusicVal').textContent = G.S.music;
    setVolumes(G.S.music / 100, G.S.sfx / 100); saveSettings(); };
  $('sSfx').oninput = e => { G.S.sfx = +e.target.value;
    $('sSfxVal').textContent = G.S.sfx;
    setVolumes(G.S.music / 100, G.S.sfx / 100); saveSettings(); audio(); sfx.ui(); };
  for (const [id, key] of [['sShake', 'shake'], ['sReduced', 'reduced'], ['sContrast', 'contrast']]) {
    const el = $(id); if (!el) continue;
    el.onclick = () => { G.S[key] = !G.S[key]; bind(); saveSettings(); audio(); sfx.ui(); }; }
  $('sParts').onchange = e => { G.S.parts = +e.target.value; saveSettings(); };
  $('sTouch').onchange = e => { G.S.touch = e.target.value; saveSettings(); updateTouch(); };
  if ($('sQual2')) $('sQual2').onchange = e => { G.S.qual = +e.target.value; saveSettings(); };
  if ($('sDiff')) $('sDiff').onchange = e => { G.S.difficulty = +e.target.value; saveSettings(); };
  if ($('sText')) $('sText').oninput = e => { G.S.textScale = +e.target.value;
    $('sTextVal').textContent = G.S.textScale; bind(); saveSettings(); };
  if ($('remapAtk')) $('remapAtk').onclick = () => {
    $('remapAtk').textContent = '…';
    G.ui.captureKey = k => { G.S.remap = { ...(G.S.remap || {}), attack: k };
      $('remapAtk').textContent = k.toUpperCase(); G.ui.captureKey = null; saveSettings(); }; };
  $('sBtnSize').oninput = e => { G.S.btnSize = +e.target.value;
    $('sBtnSizeVal').textContent = G.S.btnSize; applyTouchVars(); saveSettings(); };
  $('sBtnOp').oninput = e => { G.S.btnOp = +e.target.value;
    $('sBtnOpVal').textContent = G.S.btnOp; applyTouchVars(); saveSettings(); };
  $('sLang').onchange = e => { G.lang = e.target.value; saveLang(); applyLang(); };
  document.querySelectorAll('.mi,.goldBtn').forEach(b =>
    b.addEventListener('click', () => { audio(); sfx.ui(); }));
}

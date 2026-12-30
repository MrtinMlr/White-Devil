import { G, P, resetPlayerTransientState } from '../core/state.js';
import { $, clamp, W, Bus } from '../core/utils.js';
import { I18N, applyLang } from '../core/i18n.js';
import { audio, sfx, AudioSys, setVolumes } from '../audio.js';
import { WORLD, GY, shrines, reset, loadRegion } from '../world/level.js';
import { burst, addShake } from '../systems/particles.js';
import { toast, setBossName } from './hud.js';
import { saveProgress, hasSave, saveSettings, saveLang, loadSave, clearSave,
  defaultProgress, slotInfo } from '../systems/save.js';
import { shiftMorality, MORALITY, recordDecision, endingId } from '../systems/morality.js';
import { WEAPONS, RELICS, SKILLS, SKILL_BY_ID, ITEMS, canUnlock, equipRelic,
  DEFAULT_RELIC_SLOTS } from '../systems/progression.js';
import { NPCS, QUESTS, ENDINGS, CODEX, FACTIONS } from '../systems/narrative.js';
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
  const inGame = ['play', 'pause', 'choice', 'dialogue'].includes(G.state) || !!id?.endsWith('Panel');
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
  if (continueSave) { const pr = loadSave(); if (!pr) return;
    G.progress = pr; applyProgressToPlayer();
    await loadRegion(pr.region, pr.spawn);
    P.spawn = pr.spawn; P.spawnRegion = pr.spawnRegion; P.x = pr.spawn;
  } else {
    G.progress = defaultProgress(); reset(true); applyStats();
    P.hp = P.maxhp; P.flasks = P.maxFlasks;
    await loadRegion('frostfall', 170);
    const d = G.regionData;
    if (d?.story?.intro) storyCard(d.name[L()], d.story.intro[L()]);
  }
  G.state = 'play'; show(null); toast(I18N[L()].hint); sfx.ui(); saveProgress();
}
export function pauseGame() { if (G.state !== 'play') return;
  G.state = 'pause'; releaseAll(); show('pause'); }
export function resumeGame() { G.state = 'play'; releaseAll(); show(null); }
export function toMenu() { G.state = 'menu'; $('bossbar').classList.add('hidden');
  show('menu'); }
export function showLoading(id) { $('loadTxt').textContent =
  L() === 'fa' ? 'در حال بارگذاری منطقه…' : 'Loading region…';
  $('loadSub').textContent = id || ''; show('loading'); }
export function hideLoading() { if (G.state === 'play') show(null); }
export function storyCard(title, txt) { $('storyTitle').textContent = title;
  $('storyTxt').textContent = txt; G.state = 'story'; show('story'); }
export function showBossBar(boss) { setBossName(boss.name ? boss.name[L()] : I18N[L()].boss);
  $('bossbar').classList.remove('hidden'); }
export function showEnding() {
  const id = endingId(), e = ENDINGS[id];
  G.state = 'end';
  if (G.progress && !G.progress.endings.includes(id)) G.progress.endings.push(id);
  $('endTxt').textContent = e ? (e.text?.[L()] || e.desc?.[L()] || '') : '';
  const h = document.querySelector('#end .title');
  if (h && e) h.textContent = e.title?.[L()] || e.name?.[L()] || h.textContent;
  show('end'); saveProgress();
}
async function respawn() {
  const pr = G.progress;
  // soul echo: drop carried souls where you died (recoverable once)
  if (P.souls > 0) { G.echo = { region: G.region, x: Math.round(P.x), souls: P.souls };
    if (pr) pr.echo = G.echo; P.souls = 0; }
  const spawnRegion = P.spawnRegion || 'frostfall', spawn = P.spawn;
  await loadRegion(spawnRegion, spawn);
  P.spawn = spawn; P.spawnRegion = spawnRegion; P.x = spawn;
  applyStats(); P.hp = P.maxhp; P.flasks = P.maxFlasks; P.st = P.maxSt;
  resetPlayerTransientState('respawn'); P.ifr = 1.6;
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
function closePanel() { G.state = panelReturn === 'pause' ? 'pause' : 'play';
  show(G.state === 'pause' ? 'pause' : null); }
const REGION_NAMES = { frostfall: ['گذرگاه یخبندان', 'Frostfall Pass'],
  cathedral: ['کلیسای توخالی', 'Hollow Cathedral'],
  crimson: ['جنگل سرخ', 'Crimson Forest'], ashen: ['قلعه خاکستر', 'Ashen Fortress'],
  abyss: ['مغاک', 'The Abyss'] };
function renderMap() {
  const pr = G.progress, disc = pr?.discovered || ['frostfall'];
  $('mapBody').innerHTML = '<div class="mapRow">' + Object.keys(REGION_NAMES).map(id => {
    const known = disc.includes(id);
    return `<div class="mapNode ${id === G.region ? 'cur' : ''} ${known ? '' : 'lock'}">
      <b>${known ? REGION_NAMES[id][L() === 'fa' ? 0 : 1] : '؟؟؟'}</b><br>
      ${known ? (pr.shrinesLit.filter(s => s.startsWith(id)).length + ' زیارتگاه') : ''}
      ${known && id !== G.region ? `<br><button data-travel="${id}">سفر سریع</button>` : ''}
      </div>`; }).join('<div style="align-self:center">➜</div>') + '</div>' +
    `<p class="tagline">${L() === 'fa' ? 'منطقه فعلی: ' : 'Current: '}${REGION_NAMES[G.region][L() === 'fa' ? 0 : 1]}</p>`;
  $('mapBody').querySelectorAll('[data-travel]').forEach(b =>
    b.onclick = async () => { const id = b.dataset.travel;
      const shrine = G.progress.shrinesLit.find(s => s.startsWith(id));
      const x = shrine ? +shrine.split(':')[1] : 260;
      G.state = 'play'; await loadRegion(id, x); show(null); saveProgress(); });
}
function renderBag() {
  const pr = G.progress; if (!pr) return;
  const st = stats();
  const weapons = Object.values(WEAPONS).map(w => {
    const owned = pr.weaponsOwned.includes(w.id);
    return `<div class="cell ${pr.weapon === w.id ? 'sel' : ''}"><b>${w.name[L()]}</b>
      ${w.desc[L()]}<br>${owned
        ? `<button data-weapon="${w.id}" ${pr.weapon === w.id ? 'disabled' : ''}>${L() === 'fa' ? 'تجهیز' : 'Equip'}</button>`
        : `<button data-buyweapon="${w.id}">${L() === 'fa' ? 'خرید' : 'Buy'} 900</button>`}</div>`; }).join('');
  const relics = Object.values(RELICS).map(r => {
    const owned = pr.relicsOwned.includes(r.id), eq = pr.relics.includes(r.id);
    return `<div class="cell ${eq ? 'sel' : ''}"><b>${r.name[L()]} (${r.slotCost})</b>
      ${r.desc[L()]}<br>${owned
        ? `<button data-relic="${r.id}">${eq ? (L() === 'fa' ? 'بردار' : 'Unequip') : (L() === 'fa' ? 'تجهیز' : 'Equip')}</button>`
        : `<span>${L() === 'fa' ? 'پیدا نشده' : 'Not found'}</span>`}</div>`; }).join('');
  const items = Object.entries(pr.items).filter(([, n]) => n > 0).map(([id, n]) =>
    `<div class="cell"><b>${ITEMS[id]?.name[L()] || id} ×${n}</b>${ITEMS[id]?.desc[L()] || ''}
     ${ITEMS[id]?.effect ? `<br><button data-use="${id}">${L() === 'fa' ? 'مصرف' : 'Use'}</button>` : ''}</div>`).join('')
    || `<div class="cell">${L() === 'fa' ? 'خالی است' : 'Empty'}</div>`;
  $('bagBody').innerHTML =
    `<p class="tagline">روح: ${P.souls} · جان ${P.maxhp} · استقامت ${P.maxSt} · اسلات یادگار ${st.relicSlotsUsed}/${st.relicSlots}</p>
     <h3>${L() === 'fa' ? 'سلاح‌ها' : 'Weapons'}</h3><div class="grid">${weapons}</div>
     <h3>${L() === 'fa' ? 'یادگارها' : 'Relics'}</h3><div class="grid">${relics}</div>
     <h3>${L() === 'fa' ? 'آیتم‌ها' : 'Items'}</h3><div class="grid">${items}</div>`;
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
    G.projectiles.push({ x: P.x + P.dir * 20, y: P.y + 16, vx: P.dir * 420,
      vy: -40, t: 0, kind: 'player', dmg: fx.value, friendly: true }); }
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
  $('skillsBody').innerHTML = `<p class="tagline">روح: ${P.souls}</p>` +
    Object.entries(SKILLS).map(([tree, nodes]) =>
      `<h3>${treeNames[tree]}</h3><div class="grid">` + nodes.map(n => {
        const owned = pr.skills.includes(n.id);
        const ok = canUnlock(n.id, pr.skills, P.souls);
        return `<div class="cell ${owned ? 'sel' : ''}"><b>${n.name[L()]}</b>${n.desc[L()]}
          <br>${owned ? '✓' : `<button data-skill="${n.id}" ${ok ? '' : 'disabled'}>${n.cost} روح</button>`}</div>`;
      }).join('') + '</div>').join('');
  $('skillsBody').querySelectorAll('[data-skill]').forEach(b => b.onclick = () => {
    const n = SKILL_BY_ID[b.dataset.skill];
    if (!canUnlock(n.id, pr.skills, P.souls)) return;
    P.souls -= n.cost; pr.skills.push(n.id); applyStats();
    toast(n.name[L()]); renderSkills(); saveProgress(); });
}
function renderJournal() {
  const pr = G.progress; if (!pr) return;
  const quests = QUESTS.map(q => {
    const stage = pr.quests[q.id] || 0;
    return `<div class="cell"><b>${q.title?.[L()] || q.name?.[L()] || q.id}</b>
      ${q.desc?.[L()] || ''}<br>${L() === 'fa' ? 'مرحله' : 'Stage'} ${stage}/${q.stages?.length || 0}</div>`; }).join('');
  const decisions = pr.decisions.map(d =>
    `<div class="cell"><b>${d.id}</b>${d.choice} · ${d.region}</div>`).join('')
    || `<div class="cell">${L() === 'fa' ? 'هنوز تصمیمی ثبت نشده' : 'No decisions yet'}</div>`;
  const factions = FACTIONS.map(f =>
    `<div class="cell"><b>${f.name[L()]}</b>${pr.factions[f.id === 'order_of_light' ? 'light' : f.id === 'abyss_court' ? 'abyss' : 'forsaken'] ?? 0}</div>`).join('');
  const codex = Object.values(CODEX).slice(0, 12).map(c =>
    `<div class="cell"><b>${c.name?.[L()] || c.title?.[L()] || ''}</b>${c.text?.[L()] || c.desc?.[L()] || ''}</div>`).join('');
  $('journalBody').innerHTML =
    `<h3>${L() === 'fa' ? 'مأموریت‌ها' : 'Quests'}</h3><div class="grid">${quests}</div>
     <h3>${L() === 'fa' ? 'تصمیم‌ها' : 'Decisions'}</h3><div class="grid">${decisions}</div>
     <h3>${L() === 'fa' ? 'گروه‌ها' : 'Factions'}</h3><div class="grid">${factions}</div>
     <h3>Codex</h3><div class="grid">${codex}</div>`;
}
// ---------- dialogue / shop ----------
const NPC_MAP = { 'wounded-knight': 'wounded_knight', pilgrim: 'pilgrim',
  confessor: 'bishop_ghost', 'bell-ringer': 'pilgrim', herbalist: 'merchant',
  'thorn-witch': 'forsaken_child', smith: 'blacksmith', deserter: 'wounded_knight',
  'mirror-self': 'bishop_ghost', 'nameless-pilgrim': 'pilgrim' };
let curNpc = null;
export function talkNpc(regionNpcId) {
  const id = NPC_MAP[regionNpcId] || regionNpcId;
  curNpc = NPCS.find(n => n.id === id) || NPCS[2];
  G.state = 'dialogue'; releaseAll();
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
    else if (kind === 'quest' && a === 'start' && pr && !(pr.quests[b] > 0)) {
      pr.quests[b] = 1; toast(L() === 'fa' ? 'مأموریت جدید' : 'New quest'); }
    else if (kind === 'item' && a === 'give' && pr)
      pr.items[b] = (pr.items[b] || 0) + 1;
    else if (kind === 'shop') setTimeout(() => openShop(a), 60);
    else if (kind === 'map' && a === 'unlock' && pr && !pr.discovered.includes(b))
      pr.discovered.push(b);
    else if (kind === 'flag' && pr) recordDecision('flag:' + a, 'set');
  }
}
export function openShop(npcId) {
  const pr = G.progress; if (!pr) return;
  G.state = 'pause'; panelReturn = 'play';
  const smith = npcId === 'blacksmith';
  $('shopTitle').textContent = smith
    ? (L() === 'fa' ? 'آهنگری' : 'Blacksmith') : (L() === 'fa' ? 'فروشگاه' : 'Merchant');
  const goods = smith
    ? [{ id: 'attr:str', name: { fa: 'قدرت +۱', en: 'Strength +1' }, price: 300 },
       { id: 'attr:vit', name: { fa: 'توان +۱', en: 'Vitality +1' }, price: 300 },
       { id: 'attr:end', name: { fa: 'استقامت +۱', en: 'Endurance +1' }, price: 300 },
       { id: 'attr:arc', name: { fa: 'راز +۱', en: 'Arcana +1' }, price: 300 }]
    : ['stamina_tonic', 'cleansing_salt', 'throwing_knife', 'firebomb', 'frost_bomb']
      .map(id => ({ id, name: ITEMS[id].name, price: 80 }));
  $('shopBody').innerHTML = `<p class="tagline">روح: ${P.souls}</p><div class="grid">` +
    goods.map(g => `<div class="cell"><b>${g.name[L()]}</b>${g.price} روح
      <br><button data-buy="${g.id}" data-price="${g.price}">${L() === 'fa' ? 'خرید' : 'Buy'}</button></div>`).join('') +
    `</div><p class="tagline">${L() === 'fa' ? 'فروش آیتم با نصف قیمت از کیف ممکن است' : ''}</p>`;
  $('shopBody').querySelectorAll('[data-buy]').forEach(b => b.onclick = () => {
    const price = +b.dataset.price;
    if (P.souls < price) { toast(L() === 'fa' ? 'روح کافی نیست' : 'Not enough souls'); return; }
    P.souls -= price;
    if (b.dataset.buy.startsWith('attr:')) {
      const k = b.dataset.buy.split(':')[1]; pr.attrs[k] = (pr.attrs[k] || 0) + 1;
      applyStats(); P.hp = P.maxhp;
    } else pr.items[b.dataset.buy] = (pr.items[b.dataset.buy] || 0) + 1;
    toast(L() === 'fa' ? 'خریده شد' : 'Purchased'); openShop(npcId); saveProgress(); });
  show('shopPanel');
}
// ---------- slots ----------
function renderSlots() {
  $('slotsBody').innerHTML = slotInfo().map((s, i) =>
    `<div class="cell" style="margin-bottom:8px"><b>${L() === 'fa' ? 'ذخیره' : 'Slot'} ${i + 1}${G.slot === i ? ' ●' : ''}</b>
     ${s ? `${REGION_NAMES[s.region]?.[L() === 'fa' ? 0 : 1] || s.region} · روح ${s.souls} · مرگ ${s.deaths}` : (L() === 'fa' ? 'خالی' : 'Empty')}
     <br><button data-slot="${i}">${L() === 'fa' ? 'انتخاب' : 'Select'}</button>
     ${s ? `<button data-delslot="${i}">${L() === 'fa' ? 'حذف' : 'Delete'}</button>` : ''}</div>`).join('');
  $('slotsBody').querySelectorAll('[data-slot]').forEach(b => b.onclick = () => {
    G.slot = +b.dataset.slot; store.set('wd-slot', String(G.slot));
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
  $('sQual').value = Math.min(1, G.S.qual);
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
  $('resumeBtn').onclick = resumeGame;
  $('pauseBtn').onclick = () => { if (G.state === 'play') pauseGame(); };
  $('quitBtn').onclick = toMenu; $('overQuit').onclick = toMenu; $('endQuit').onclick = toMenu;
  $('respawnBtn').onclick = respawn;
  $('setBtn').onclick = () => { setReturn = 'menu'; show('settings'); };
  $('pauseSet').onclick = () => { setReturn = 'pause'; show('settings'); };
  $('setBack').onclick = () => show(setReturn);
  $('extrasBtn').onclick = () => show('extras');
  $('extrasBack').onclick = () => show('menu');
  $('slotsBtn').onclick = () => { renderSlots(); show('slotsPanel'); };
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
    G.state = 'play'; show(null); toast(I18N[L()].spared); sfx.spare(); saveProgress();
    burst(G.wounded.x, GY - 30, 34, '#ffe9a8', 125, 1.25, -80, 2); Bus.emit('choice', 'spare'); };
  $('killBtn').onclick = () => { G.wounded.done = true;
    recordDecision('wounded_man', 'kill', MORALITY.killWounded, 'abyss', 15);
    if (G.progress) G.progress.choice = true;
    G.state = 'play'; show(null); toast(I18N[L()].killed); sfx.kill(); saveProgress();
    addShake(0.5); G.hitstop = 0.08; burst(G.wounded.x, GY - 14, 42, '#a02030', 185, 1.05);
    Bus.emit('choice', 'kill'); };
  $('mapIcon').onclick = () => openPanel('map');
  $('bagIcon').onclick = () => openPanel('bag');
  document.querySelectorAll('.menuList').forEach(list => {
    list.querySelectorAll('.mi').forEach(b => b.addEventListener('mouseenter', () => {
      list.querySelectorAll('.mi').forEach(x => x.classList.remove('sel'));
      b.classList.add('sel'); if (AudioSys.AC) sfx.uiMove(); })); });
  addEventListener('keydown', e => { if (G.state === 'play') return;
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
  $('sQual').onchange = e => { G.S.qual = +e.target.value; saveSettings(); bind(); };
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

// Region 2 — Hollow Cathedral. Gold candlelight in cold blue stone; interior
// feel: sky = vault darkness, ledges = balconies, pits between nave floors.
const GY = 318;
export default {
  id: 'cathedral',
  name: { fa: 'کلیسای توخالی', en: 'Hollow Cathedral' },
  subtitle: { fa: 'طلا در سرمایی آبی', en: 'Gold in Cold Blue' },
  palette: {
    sky: ['#141b2c', '#1c2740', '#27354f', '#35465f', '#46586e'],
    far: '#2c3a52', mid: '#3d4f68', near: '#54687f', ground: '#3a4152',
    accent: '#f0c476', fog: 'rgba(150,175,205,0.35)', particle: '#ffe2a0',
  },
  music: { root: 174.61, mode: 'dorian', tempo: 56 }, // F3
  width: 5200,
  spawn: { x: 170, y: GY - 42 },
  plats: [
    { x: 0, y: GY, w: 860, h: 120 }, { x: 940, y: GY, w: 780, h: 120 },
    { x: 1820, y: GY, w: 820, h: 120 }, { x: 2750, y: GY, w: 760, h: 120 },
    { x: 3610, y: GY, w: 800, h: 120 }, { x: 4510, y: GY, w: 690, h: 120 },
    { x: 340, y: 256, w: 170, h: 12, oneway: true },
    { x: 600, y: 206, w: 150, h: 12, oneway: true },
    { x: 1150, y: 252, w: 180, h: 12, oneway: true },
    { x: 1440, y: 202, w: 160, h: 12, oneway: true },
    { x: 2050, y: 250, w: 180, h: 12, oneway: true },
    { x: 2350, y: 200, w: 160, h: 12, oneway: true },
    { x: 2980, y: 248, w: 180, h: 12, oneway: true },
    { x: 3280, y: 198, w: 150, h: 12, oneway: true },
    { x: 3850, y: 250, w: 180, h: 12, oneway: true },
    { x: 4140, y: 202, w: 150, h: 12, oneway: true },
    { x: 4700, y: 252, w: 170, h: 12, oneway: true },
  ],
  enemies: [
    { type: 'acolyte', x: 1250, y: GY - 40 },
    { type: 'cultist', x: 1560, y: GY - 40 },
    { type: 'shieldbearer', x: 2280, y: GY - 44, patrol: [2020, 2520] },
    { type: 'husk', x: 2150, y: GY - 40 },
    { type: 'acolyte', x: 2430, y: 160 },
    { type: 'wraith', x: 3100, y: GY - 120 },
    { type: 'husk', x: 3400, y: GY - 40, patrol: [3180, 3470] },
    { type: 'shieldbearer', x: 3980, y: GY - 44, patrol: [3760, 4120] },
    { type: 'cultist', x: 3950, y: GY - 40 },
    { type: 'brute', x: 4230, y: GY - 50, elite: true },
    { type: 'acolyte', x: 4800, y: GY - 40 },
  ],
  shrines: [240, 2860, 4620],
  npcs: [{ id: 'confessor', x: 480 }, { id: 'bell-ringer', x: 2950 }],
  pickups: [
    { id: 'cathedral-souls-1', kind: 'souls', x: 675, y: 184 },
    { id: 'cathedral-flask-1', kind: 'flask', x: 1520, y: 180 },
    { id: 'cathedral-souls-2', kind: 'souls', x: 3070, y: 226 },
    { id: 'cathedral-seal', kind: 'key', x: 4215, y: 180 },
  ],
  traps: [
    { kind: 'holy-flame', x: 1640, y: GY, w: 70 },
    { kind: 'spikes', x: 3660, y: GY, w: 80 },
    { kind: 'blade', x: 4340, y: GY, w: 60 },
  ],
  movers: [
    { x: 2648, y: 262, w: 92, dx: 62, dy: 0, period: 3.4 },
    { x: 4418, y: 274, w: 92, dx: 52, dy: -68, period: 4.2 },
  ],
  secrets: [
    { x: 600, y: 144, w: 150, h: 62, reward: 'relic:golden_rosary' },
    { x: 3280, y: 136, w: 150, h: 62, reward: 'souls:350' },
  ],
  // Exploration rooms (audit3 #23): map/journal/fast-travel units.
  rooms: [
    { id: 'narthex', name: { fa: 'رواق ورودی', en: 'Narthex' }, x0: 0, x1: 1300, kind: 'start', connections: ['nave'] },
    { id: 'nave', name: { fa: 'شبستان', en: 'Nave' }, x0: 1300, x1: 2700, kind: 'hall', connections: ['narthex', 'bell-loft'] },
    { id: 'bell-loft', name: { fa: 'برج زنگ', en: 'Bell Loft' }, x0: 2700, x1: 4000, kind: 'branch', connections: ['nave', 'sealed-choir'] },
    { id: 'sealed-choir', name: { fa: 'محراب مهرشده', en: 'Sealed Choir' }, x0: 4000, x1: 5200, kind: 'seal', connections: ['bell-loft'] },
  ],
  gate: { id: 'cathedral-seal-gate', x: 4920, kind: 'seal' },
  sealedGates: [
    { id: 'cathedral-seal-gate', x: 4920, kind: 'seal' },
    { id: 'cathedral-choir-seal', x: 4050, kind: 'seal', reward: 'souls:350' },
  ],
  exit: { x: 5060, to: 'crimson' },
  landmarks: [
    { kind: 'bell-tower', x: 700 }, { kind: 'rose-window', x: 1500 },
    { kind: 'organ', x: 3200 }, { kind: 'altar', x: 4850 },
  ],
  decor: [
    { kind: 'pillar', x: 140, y: GY }, { kind: 'candle', x: 240, y: GY },
    { kind: 'statue', x: 760, y: GY }, { kind: 'banner', x: 1050, y: GY },
    { kind: 'candle', x: 1240, y: 252 }, { kind: 'pillar', x: 1900, y: GY },
    { kind: 'statue', x: 2560, y: GY }, { kind: 'candle', x: 2860, y: GY },
    { kind: 'banner', x: 3520, y: GY }, { kind: 'pillar', x: 3720, y: GY },
    { kind: 'candle', x: 4620, y: GY }, { kind: 'statue', x: 4980, y: GY },
  ],
  zones: [
    { id: 'narthex', name: { fa: 'رواق ورودی', en: 'Narthex' }, epithet: { fa: 'شمع‌ها بی‌صاحب روشن‌اند', en: 'Candles burn for no one' }, x0: 0, x1: 950 },
    { id: 'nave', name: { fa: 'شبستان', en: 'The Nave' }, epithet: { fa: 'دعاها در سقف گیر کرده‌اند', en: 'Prayers stuck in the vault' }, x0: 950, x1: 1850 },
    { id: 'rose-aisle', name: { fa: 'راهروی گل‌سرخ', en: 'Rose Aisle' }, epithet: { fa: 'نور از شیشهٔ خون می‌گذرد', en: 'Light through blood glass' }, x0: 1850, x1: 2720 },
    { id: 'bell-loft', name: { fa: 'برج زنگ', en: 'Bell Loft' }, epithet: { fa: 'هر زنگ، یک اعتراف', en: 'Every bell, a confession' }, x0: 2720, x1: 3600 },
    { id: 'sealed-choir', name: { fa: 'محراب مهرشده', en: 'Sealed Choir' }, epithet: { fa: 'سرود، نیمه‌کاره مانده', en: 'The hymn left unfinished' }, x0: 3600, x1: 4480 },
    { id: 'bishop-throne', name: { fa: 'تخت اسقف', en: "Bishop's Throne" }, epithet: { fa: 'زنگِ بی‌مؤمن اینجاست', en: 'The faithless bell waits' }, x0: 4480, x1: 5200 },
  ],
  shortcuts: [
    { id: 'cathedral-door', name: { fa: 'درِ محراب', en: 'Choir Door' }, nearX: 360, farX: 4180 },
  ],
  destructibles: [
    { id: 'cathedral-crate-1', kind: 'crate', x: 720, y: GY, w: 38, h: 38, loot: 'souls:90', name: { fa: 'صندوق نذری', en: 'Offering Crate' } },
    { id: 'cathedral-crate-2', kind: 'crate', x: 1980, y: GY, w: 38, h: 38, loot: 'item:cleansing_salt', name: { fa: 'صندوق نمک مقدس', en: 'Holy Salt Crate' } },
    { id: 'cathedral-wall-1', kind: 'wall', x: 3080, y: 248, w: 26, h: 140, loot: 'item:soul_shard', bonusSouls: 120, name: { fa: 'دیوار ترک‌خوردهٔ شبستان', en: 'Cracked Nave Wall' } },
    { id: 'cathedral-crate-3', kind: 'crate', x: 3840, y: GY, w: 38, h: 38, loot: 'souls:140', name: { fa: 'صندوق سرودخوانان', en: 'Choir Crate' } },
  ],
  backtracks: [
    { id: 'cathedral-seal-cache', kind: 'seal', x: 1530, y: 202, reward: 'souls:400', barrier: { dx: -40, w: 20, h: 130 }, name: { fa: 'گنجینهٔ مهرشدهٔ کلیسا', en: 'Sealed Cathedral Cache' } },
    { id: 'cathedral-dash-cache', kind: 'dash', x: 690, y: 206, reward: 'item:holy_blood_flask', bonusSouls: 250, barrier: { dx: -40, w: 20, h: 130 }, name: { fa: 'گنجینهٔ شکاف سایه', en: 'Shadow Rift Cache' } },
  ],
  story: {
    intro: {
      fa: 'درهای کلیسا خودشان باز شدند. هیچ‌کس دعا نمی‌خواند، اما شمع‌ها روشن‌اند.',
      en: 'The cathedral doors opened by themselves. No one is praying, yet the candles are lit.',
    },
    outro: {
      fa: 'مُهر شکست و بوی خون از جنگل آمد؛ سرخ، گرم و نزدیک.',
      en: 'The seal broke, and the smell of blood came from the forest: red, warm, and close.',
    },
  },
};

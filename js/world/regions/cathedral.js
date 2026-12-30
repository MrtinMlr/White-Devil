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
    { type: 'husk', x: 2150, y: GY - 40 },
    { type: 'acolyte', x: 2430, y: 160 },
    { type: 'wraith', x: 3100, y: GY - 120 },
    { type: 'husk', x: 3400, y: GY - 40 },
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

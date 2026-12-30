// Region 1 — Frostfall Pass. Snow dawn; the demo's pass, formalised as data.
// Coordinates: ground top GY=318 (level.js), canvas 640x360, player h=42.
// plats: solid ground h=120; oneway ledges h=12. Enemy/pickup y = top/centre
// (see regions/index.js header for the full convention).
const GY = 318;
export default {
  id: 'frostfall',
  name: { fa: 'گذرگاه یخبندان', en: 'Frostfall Pass' },
  subtitle: { fa: 'سپیده‌دم برف و خاکستر', en: 'Dawn of Snow and Ash' },
  palette: {
    sky: ['#aebfbc', '#c3cec4', '#d5dcc9', '#e6e4d0', '#f0ecd8'],
    far: '#a9bfc9', mid: '#7d97a6', near: '#5a6c78', ground: '#4c3b2e',
    accent: '#eccb7c', fog: 'rgba(233,238,233,0.55)', particle: '#f2f5f1',
  },
  music: { root: 146.83, mode: 'harmonic-minor', tempo: 62 }, // D3
  width: 4800,
  spawn: { x: 170, y: GY - 42 },
  plats: [
    { x: 0, y: GY, w: 900, h: 120 }, { x: 980, y: GY, w: 720, h: 120 },
    { x: 1790, y: GY, w: 760, h: 120 }, { x: 2660, y: GY, w: 700, h: 120 },
    { x: 3460, y: GY, w: 640, h: 120 }, { x: 4200, y: GY, w: 600, h: 120 },
    { x: 380, y: 258, w: 150, h: 12, oneway: true },
    { x: 640, y: 212, w: 140, h: 12, oneway: true },
    { x: 1180, y: 254, w: 160, h: 12, oneway: true },
    { x: 1460, y: 208, w: 150, h: 12, oneway: true },
    { x: 2050, y: 250, w: 170, h: 12, oneway: true },
    { x: 2320, y: 204, w: 150, h: 12, oneway: true },
    { x: 2920, y: 252, w: 160, h: 12, oneway: true },
    { x: 3180, y: 206, w: 140, h: 12, oneway: true },
    { x: 3680, y: 250, w: 160, h: 12, oneway: true },
    { x: 3940, y: 208, w: 140, h: 12, oneway: true },
    { x: 4380, y: 252, w: 150, h: 12, oneway: true },
  ],
  enemies: [
    { type: 'husk', x: 820, y: GY - 40 },
    { type: 'husk', x: 1350, y: GY - 40 },
    { type: 'cultist', x: 1620, y: GY - 40 },
    { type: 'wraith', x: 2250, y: GY - 120 },
    { type: 'husk', x: 3020, y: GY - 40 },
    { type: 'brute', x: 3260, y: GY - 50 },
    { type: 'cultist', x: 3620, y: GY - 40 },
    { type: 'husk', x: 4020, y: GY - 40, elite: true },
    { type: 'wraith', x: 4480, y: GY - 120 },
  ],
  shrines: [260, 2760, 4300],
  training: { x: 1140 }, // training arena: dummy + live damage/combo/stagger stats
  npcs: [{ id: 'wounded-knight', x: 560 }, { id: 'pilgrim', x: 2860 }],
  pickups: [
    { id: 'frostfall-souls-1', kind: 'souls', x: 710, y: 190 },
    { id: 'frostfall-flask-1', kind: 'flask', x: 1535, y: 186 },
    { id: 'frostfall-souls-2', kind: 'souls', x: 3760, y: 228 },
    { id: 'frostfall-shard-1', kind: 'shard', x: 4455, y: 230 },
  ],
  traps: [
    { kind: 'ice-spikes', x: 1560, y: GY, w: 80 },
    { kind: 'ice-spikes', x: 3820, y: GY, w: 90 },
  ],
  movers: [
    { x: 2558, y: 268, w: 92, dx: 62, dy: 0, period: 3.2 },
    { x: 4108, y: 272, w: 92, dx: 52, dy: -44, period: 3.8 },
  ],
  secrets: [
    { x: 640, y: 150, w: 140, h: 62, reward: 'relic:frost_heart' },
    { x: 3940, y: 146, w: 140, h: 62, reward: 'souls:300' },
  ],
  // Exploration rooms (audit3 #23): map/journal/fast-travel units.
  rooms: [
    { id: 'pass-mouth', name: { fa: 'دهانهٔ گذرگاه', en: 'Pass Mouth' }, x0: 0, x1: 1200, kind: 'start', connections: ['training-ledge'] },
    { id: 'training-ledge', name: { fa: 'سکوی تمرین', en: 'Training Ledge' }, x0: 1200, x1: 2400, kind: 'branch', connections: ['pass-mouth', 'bell-shrine'] },
    { id: 'bell-shrine', name: { fa: 'زیارتگاه زنگ', en: 'Bell Shrine' }, x0: 2400, x1: 3600, kind: 'shrine', connections: ['training-ledge', 'guardian-gate'] },
    { id: 'guardian-gate', name: { fa: 'دروازهٔ نگهبان', en: 'Guardian Gate' }, x0: 3600, x1: 4800, kind: 'boss', connections: ['bell-shrine'] },
  ],
  gate: { id: 'frostfall-gate', x: 4580, kind: 'boss', boss: 'frost-guardian' },
  exit: { x: 4730, to: 'cathedral' },
  landmarks: [
    { kind: 'dead-tree', x: 760 }, { kind: 'cathedral-spire', x: 2400 },
    { kind: 'broken-arch', x: 4250 },
  ],
  decor: [
    { kind: 'pine', x: 120, y: GY }, { kind: 'pine', x: 700, y: GY },
    { kind: 'statue', x: 1100, y: GY }, { kind: 'candle', x: 260, y: GY },
    { kind: 'pine', x: 1950, y: GY }, { kind: 'banner', x: 2760, y: GY },
    { kind: 'dead-tree', x: 3120, y: GY }, { kind: 'pine', x: 3560, y: GY },
    { kind: 'candle', x: 4300, y: GY }, { kind: 'statue', x: 4660, y: GY },
  ],
  story: {
    intro: {
      fa: 'برف، ردّ پاهای پیش از تو را پوشانده است. فقط زیارتگاه‌ها هنوز بیدارند.',
      en: 'Snow has covered every footprint before yours. Only the shrines are still awake.',
    },
    outro: {
      fa: 'نگهبان افتاد و باد، راه کلیسا را نشان داد. زنگ‌ها از دور صدا می‌زنند.',
      en: 'The guardian fell, and the wind showed the road to the cathedral. Bells toll in the distance.',
    },
  },
};

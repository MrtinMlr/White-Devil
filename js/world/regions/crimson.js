// Region 3 — Crimson Forest. Dark red canopy, thorn roots, spore haze.
// Ledges are branches; the exit is dash-gated (ability gate, no boss here).
const GY = 318;
export default {
  id: 'crimson',
  name: { fa: 'جنگل سرخ', en: 'Crimson Forest' },
  subtitle: { fa: 'جایی که ریشه‌ها خون می‌نوشند', en: 'Where Roots Drink Blood' },
  palette: {
    sky: ['#1c0a10', '#2e0f16', '#42141c', '#571b22', '#6e2428'],
    far: '#3d1420', mid: '#521c26', near: '#33131c', ground: '#2a1418',
    accent: '#e5484d', fog: 'rgba(160,60,66,0.32)', particle: '#d96a6a',
  },
  music: { root: 164.81, mode: 'phrygian', tempo: 72 }, // E3
  width: 4600,
  spawn: { x: 170, y: GY - 42 },
  plats: [
    { x: 0, y: GY, w: 820, h: 120 }, { x: 910, y: GY, w: 700, h: 120 },
    { x: 1720, y: GY, w: 740, h: 120 }, { x: 2560, y: GY, w: 680, h: 120 },
    { x: 3340, y: GY, w: 620, h: 120 }, { x: 4050, y: GY, w: 550, h: 120 },
    { x: 320, y: 260, w: 160, h: 12, oneway: true },
    { x: 560, y: 214, w: 140, h: 12, oneway: true },
    { x: 1080, y: 254, w: 170, h: 12, oneway: true },
    { x: 1360, y: 208, w: 150, h: 12, oneway: true },
    { x: 1920, y: 250, w: 170, h: 12, oneway: true },
    { x: 2200, y: 202, w: 150, h: 12, oneway: true },
    { x: 2780, y: 248, w: 170, h: 12, oneway: true },
    { x: 3040, y: 200, w: 140, h: 12, oneway: true },
    { x: 3520, y: 250, w: 160, h: 12, oneway: true },
    { x: 3760, y: 206, w: 140, h: 12, oneway: true },
    { x: 4200, y: 254, w: 150, h: 12, oneway: true },
  ],
  enemies: [
    { type: 'thorn', x: 720, y: GY - 40 },
    { type: 'husk', x: 1250, y: GY - 40 },
    { type: 'thorn', x: 1520, y: GY - 40 },
    { type: 'shade', x: 1950, y: GY - 40 },
    { type: 'husk', x: 2350, y: GY - 40 },
    { type: 'thorn', x: 2865, y: 208 },
    { type: 'husk', x: 3150, y: GY - 40, elite: true },
    { type: 'shade', x: 3600, y: GY - 40 },
    { type: 'thorn', x: 3900, y: GY - 40 },
    { type: 'shade', x: 4280, y: GY - 40 },
  ],
  shrines: [230, 2660, 4140],
  npcs: [{ id: 'herbalist', x: 420 }, { id: 'thorn-witch', x: 2720 }],
  pickups: [
    { id: 'crimson-antidote-1', kind: 'consumable', x: 630, y: 192 },
    { id: 'crimson-souls-1', kind: 'souls', x: 1435, y: 186 },
    { id: 'crimson-flask-1', kind: 'flask', x: 3110, y: 178 },
    { id: 'crimson-souls-2', kind: 'souls', x: 4275, y: 232 },
  ],
  traps: [
    { kind: 'thorns', x: 990, y: GY, w: 100 },
    { kind: 'thorns', x: 3400, y: GY, w: 90 },
    { kind: 'spore', x: 3800, y: GY, w: 70 },
  ],
  movers: [
    { x: 2468, y: 264, w: 92, dx: 52, dy: 0, period: 3.0 },
    { x: 3968, y: 274, w: 92, dx: 42, dy: -60, period: 3.6 },
  ],
  secrets: [
    { x: 560, y: 152, w: 140, h: 62, reward: 'relic:blood_rose' },
    { x: 2200, y: 140, w: 150, h: 62, reward: 'souls:350' },
  ],
  // Exploration rooms (audit3 #23): map/journal/fast-travel units.
  rooms: [
    { id: 'thorn-edge', name: { fa: 'لبهٔ خار', en: 'Thorn Edge' }, x0: 0, x1: 1150, kind: 'start', connections: ['gallows-grove'] },
    { id: 'gallows-grove', name: { fa: 'بیشهٔ دار', en: 'Gallows Grove' }, x0: 1150, x1: 2400, kind: 'hall', connections: ['thorn-edge', 'witch-hollow'] },
    { id: 'witch-hollow', name: { fa: 'گودی جادوگر', en: 'Witch Hollow' }, x0: 2400, x1: 3500, kind: 'branch', connections: ['gallows-grove', 'mother-tree'] },
    { id: 'mother-tree', name: { fa: 'درخت مادر', en: 'Mother Tree' }, x0: 3500, x1: 4600, kind: 'rift', connections: ['witch-hollow'] },
  ],
  gate: { id: 'crimson-rift', x: 4400, kind: 'dash' },
  sealedGates: [
    { id: 'crimson-thorn-seal', x: 2050, kind: 'seal', reward: 'item:frost_crystal' },
  ],
  exit: { x: 4510, to: 'ashen' },
  landmarks: [
    { kind: 'gallows-tree', x: 1400 }, { kind: 'root-arch', x: 2600 },
    { kind: 'mother-tree', x: 4330 },
  ],
  decor: [
    { kind: 'thorn-bush', x: 110, y: GY }, { kind: 'mushroom', x: 640, y: GY },
    { kind: 'dead-tree', x: 1020, y: GY }, { kind: 'thorn-bush', x: 1800, y: GY },
    { kind: 'candle', x: 2660, y: GY }, { kind: 'mushroom', x: 3000, y: 248 },
    { kind: 'thorn-bush', x: 3460, y: GY }, { kind: 'dead-tree', x: 3920, y: GY },
    { kind: 'candle', x: 4140, y: GY }, { kind: 'mushroom', x: 4450, y: GY },
  ],
  story: {
    intro: {
      fa: 'درخت‌ها به سمت تو خم شدند. جنگل، نامت را از پیش می‌داند.',
      en: 'The trees leaned toward you. The forest already knows your name.',
    },
    outro: {
      fa: 'از میان خارها گذشتی و دود دژ، آسمان را سیاه کرد.',
      en: 'You slipped through the thorns, and fortress smoke blackened the sky.',
    },
  },
};

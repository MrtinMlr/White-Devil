// Region 4 — Ashen Fortress. Ash grey and forge orange; ledges are scaffolds,
// gaps are lava cuts crossed by lifts. Boss gate at the inner keep.
const GY = 318;
export default {
  id: 'ashen',
  name: { fa: 'دژ خاکستر', en: 'Ashen Fortress' },
  subtitle: { fa: 'آتشی که خاموش نشد', en: 'The Fire That Never Died' },
  palette: {
    sky: ['#241a18', '#38231e', '#4d2c20', '#63371f', '#7a451f'],
    far: '#4a342c', mid: '#5d4034', near: '#3c2a24', ground: '#33241e',
    accent: '#f59a3c', fog: 'rgba(190,150,130,0.30)', particle: '#ffb066',
  },
  music: { root: 130.81, mode: 'harmonic-minor', tempo: 84 }, // C3
  width: 5600,
  spawn: { x: 170, y: GY - 42 },
  plats: [
    { x: 0, y: GY, w: 900, h: 120 }, { x: 1000, y: GY, w: 760, h: 120 },
    { x: 1870, y: GY, w: 820, h: 120 }, { x: 2800, y: GY, w: 780, h: 120 },
    { x: 3690, y: GY, w: 760, h: 120 }, { x: 4560, y: GY, w: 1040, h: 120 },
    { x: 360, y: 256, w: 160, h: 12, oneway: true },
    { x: 620, y: 208, w: 150, h: 12, oneway: true },
    { x: 1200, y: 250, w: 170, h: 12, oneway: true },
    { x: 1490, y: 202, w: 150, h: 12, oneway: true },
    { x: 2080, y: 248, w: 180, h: 12, oneway: true },
    { x: 2380, y: 198, w: 160, h: 12, oneway: true },
    { x: 3020, y: 246, w: 170, h: 12, oneway: true },
    { x: 3300, y: 196, w: 150, h: 12, oneway: true },
    { x: 3900, y: 248, w: 170, h: 12, oneway: true },
    { x: 4190, y: 200, w: 150, h: 12, oneway: true },
    { x: 4780, y: 252, w: 180, h: 12, oneway: true },
    { x: 5080, y: 206, w: 150, h: 12, oneway: true },
  ],
  enemies: [
    { type: 'ember', x: 780, y: GY - 40, patrol: [620, 875] },
    { type: 'husk', x: 1400, y: GY - 40 },
    { type: 'ember', x: 1680, y: GY - 40 },
    { type: 'shieldbearer', x: 2050, y: GY - 44, patrol: [1900, 2220] },
    { type: 'brute', x: 2280, y: GY - 50 },
    { type: 'cultist', x: 2600, y: GY - 40 },
    { type: 'ember', x: 3105, y: 206 },
    { type: 'husk', x: 3480, y: GY - 40, patrol: [3280, 3550] },
    { type: 'brute', x: 4050, y: GY - 50, elite: true },
    { type: 'shieldbearer', x: 4380, y: GY - 44, patrol: { points: [[4200, GY - 44], [4430, GY - 44]], speed: 30, pause: 1.8 } },
    { type: 'ember', x: 4360, y: GY - 40 },
    { type: 'wraith', x: 4920, y: GY - 120 },
    { type: 'husk', x: 5160, y: GY - 40 },
  ],
  shrines: [250, 2920, 4660],
  npcs: [{ id: 'smith', x: 520 }, { id: 'deserter', x: 3000 }],
  pickups: [
    { id: 'ashen-souls-1', kind: 'souls', x: 695, y: 186 },
    { id: 'ashen-forge-key', kind: 'key', x: 2460, y: 176 },
    { id: 'ashen-flask-1', kind: 'flask', x: 3375, y: 174 },
    { id: 'ashen-souls-2', kind: 'souls', x: 4870, y: 230 },
  ],
  traps: [
    { kind: 'flame', x: 1080, y: GY, w: 80 },
    { kind: 'lava-vent', x: 3380, y: GY, w: 90 },
    { kind: 'flame', x: 5220, y: GY, w: 70 },
  ],
  movers: [
    { x: 1768, y: 266, w: 92, dx: 62, dy: 0, period: 3.2 },
    { x: 4458, y: 274, w: 92, dx: 62, dy: -56, period: 3.8 },
  ],
  secrets: [
    { x: 1490, y: 140, w: 150, h: 62, reward: 'relic:ember_core' },
    { x: 4190, y: 138, w: 150, h: 62, reward: 'souls:400' },
  ],
  // Exploration rooms (audit3 #23): map/journal/fast-travel units.
  rooms: [
    { id: 'forge-yard', name: { fa: 'حیاط کوره', en: 'Forge Yard' }, x0: 0, x1: 1400, kind: 'start', connections: ['lava-cuts'] },
    { id: 'lava-cuts', name: { fa: 'برش‌های گدازه', en: 'Lava Cuts' }, x0: 1400, x1: 2900, kind: 'hall', connections: ['forge-yard', 'deserter-post'] },
    { id: 'deserter-post', name: { fa: 'پست فراری', en: 'Deserter Post' }, x0: 2900, x1: 4300, kind: 'branch', connections: ['lava-cuts', 'inner-keep'] },
    { id: 'inner-keep', name: { fa: 'دژ درونی', en: 'Inner Keep' }, x0: 4300, x1: 5600, kind: 'boss', connections: ['deserter-post'] },
  ],
  gate: { id: 'ashen-keep-gate', x: 5340, kind: 'boss', boss: 'ashen-warden' },
  sealedGates: [
    { id: 'ashen-forge-seal', x: 2450, kind: 'seal', reward: 'item:pale_iron' },
  ],
  exit: { x: 5490, to: 'abyss' },
  landmarks: [
    { kind: 'forge-chimney', x: 1300 }, { kind: 'war-banner', x: 3200 },
    { kind: 'broken-gate', x: 4700 },
  ],
  decor: [
    { kind: 'banner', x: 130, y: GY }, { kind: 'anvil', x: 560, y: GY },
    { kind: 'ember-vent', x: 860, y: GY }, { kind: 'chain', x: 1150, y: GY },
    { kind: 'statue', x: 1980, y: GY }, { kind: 'candle', x: 2920, y: GY },
    { kind: 'banner', x: 3560, y: GY }, { kind: 'ember-vent', x: 3780, y: GY },
    { kind: 'chain', x: 4420, y: GY }, { kind: 'candle', x: 4660, y: GY },
    { kind: 'statue', x: 5420, y: GY },
  ],
  zones: [
    { id: 'forge-yard', name: { fa: 'حیاط کوره', en: 'Forge Yard' }, epithet: { fa: 'خاکستر، گرم می‌بارد', en: 'Ash falls warm' }, x0: 0, x1: 1020 },
    { id: 'lava-cuts', name: { fa: 'برش‌های گدازه', en: 'Lava Cuts' }, epithet: { fa: 'زمین، زخم باز است', en: 'The earth is an open wound' }, x0: 1020, x1: 1900 },
    { id: 'banner-road', name: { fa: 'راه پرچم‌ها', en: 'Banner Road' }, epithet: { fa: 'پرچم‌ها سوخته، هنوز ایستاده', en: 'Burned banners, still standing' }, x0: 1900, x1: 2820 },
    { id: 'deserter-post', name: { fa: 'پست فراری', en: 'Deserter Post' }, epithet: { fa: 'جایی که سوگند شکست', en: 'Where the oath broke' }, x0: 2820, x1: 3700 },
    { id: 'ember-works', name: { fa: 'کارگاه اخگر', en: 'Ember Works' }, epithet: { fa: 'کوره هنوز کسی را می‌خواهد', en: 'The forge still wants someone' }, x0: 3700, x1: 4580 },
    { id: 'inner-keep', name: { fa: 'دژ درونی', en: 'Inner Keep' }, epithet: { fa: 'نگهبان خاکستر اینجاست', en: 'The Ashen Warden waits' }, x0: 4580, x1: 5600 },
  ],
  shortcuts: [
    { id: 'ashen-door', name: { fa: 'درِ کوره', en: 'Forge Door' }, nearX: 350, farX: 4580 },
  ],
  destructibles: [
    { id: 'ashen-crate-1', kind: 'crate', x: 760, y: GY, w: 38, h: 38, loot: 'item:firebomb', name: { fa: 'صندوق مهمات', en: 'Munitions Crate' } },
    { id: 'ashen-crate-2', kind: 'crate', x: 1500, y: GY, w: 38, h: 38, loot: 'souls:130', name: { fa: 'صندوق خاکستر', en: 'Ash Crate' } },
    { id: 'ashen-wall-1', kind: 'wall', x: 3120, y: 246, w: 26, h: 140, loot: 'item:soul_shard', bonusSouls: 160, name: { fa: 'دیوار ترک‌خوردهٔ دژ', en: 'Cracked Keep Wall' } },
    { id: 'ashen-crate-3', kind: 'crate', x: 3820, y: GY, w: 38, h: 38, loot: 'souls:190', name: { fa: 'صندوق اخگر', en: 'Ember Crate' } },
  ],
  backtracks: [
    { id: 'ashen-seal-cache', kind: 'seal', x: 700, y: 208, reward: 'item:pale_iron', bonusSouls: 240, barrier: { dx: -40, w: 20, h: 130 }, name: { fa: 'گنجینهٔ مهرشدهٔ کوره', en: 'Sealed Forge Cache' } },
    { id: 'ashen-dash-cache', kind: 'dash', x: 4260, y: 200, reward: 'souls:550', barrier: { dx: -40, w: 20, h: 130 }, name: { fa: 'گنجینهٔ شکاف اخگر', en: 'Ember Rift Cache' } },
  ],
  story: {
    intro: {
      fa: 'خاکستر مثل برف می‌بارد، اما گرم است. کوره هنوز کسی را می‌خواهد.',
      en: 'Ash falls like snow, but it is warm. The forge still wants someone.',
    },
    outro: {
      fa: 'نگهبان دژ در آتش خودش سوخت. زیر دژ، تاریکیِ بی‌انتها دهان باز کرد.',
      en: 'The warden burned in his own fire. Beneath the fortress, endless dark opened its mouth.',
    },
  },
};

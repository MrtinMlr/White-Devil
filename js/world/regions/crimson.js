// Region 3 — Crimson Forest (v8 redesign). Identity: TWO ROUTES —
// the thorn floor (fast traps, root walls to break) vs the canopy
// (falling branches, casters, secrets). Hollow-tree interior with
// floors, a root lever, a shade chase set piece, Mother's Thorn
// mini-boss, dash-rift exit under the Mother Tree. No boss here;
// the mini-boss + chase carry the climax. Ids/width/shrines preserved.
const GY = 318;
const G = (x, y, w) => ({ x, y, w, h: 140 });
const L = (x, y, w) => ({ x, y, w, h: 12, oneway: true });
const S = (x, y, w, h) => ({ x, y, w, h, solid: 1 });
const cliff = (x, yTop, w, yBase = 356) => {
  const out = [];
  for (let y = yTop; y < yBase; y += 18) out.push(S(x, y, w, 18));
  return out;
};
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
    // A. Thorn Edge (quiet floor, canopy secret above)
    G(0, GY, 850), L(320, 260, 160), L(560, 214, 140), L(760, 168, 120),
    // B. Gallows Grove: thorn floor vs branch route
    G(850, 334, 460), G(1310, GY, 440), L(980, 252, 170), L(1280, 206, 150),
    L(1520, 248, 160),
    // C. Blood Roots: root walls block the floor; canopy passes over
    G(1750, GY, 800), L(1860, 244, 170), L(2160, 200, 150), L(2360, 246, 140),
    // D. Witch Hollow: hollow-tree interior (floors 226/150, root cellar)
    S(2550, GY, 400, 16), S(3100, GY, 250, 16), S(2820, 226, 420, 14), L(2720, 268, 110),
    S(2820, 150, 360, 14), L(3100, 188, 110),
    G(2700, 438, 560), // root cellar (hole 2950-3100, elevator shaft)
    // E. Spore Deep: chase ground, falling branches, mini-boss clearing
    G(3350, 334, 420), G(3770, GY, 380), L(3480, 250, 160), L(3780, 206, 140),
    // F. Mother Tree: root chamber ledges, dash rift east
    G(4050, GY, 550), L(4140, 252, 150), L(4360, 206, 140),
  ],
  walls: [
    { x: 2796, y: 150, w: 24, h: 92, role: 'lintel' },            // hollow tree west (door below)
    { x: 3240, y: 150, w: 24, h: 92, role: 'lintel' }, // hollow tree east
    { x: 2700, y: 318, w: 24, h: 120 },           // cellar west
    { x: 3236, y: 318, w: 24, h: 120 },
  ],
  enemies: [
    { type: 'thorn', x: 720, y: GY - 40, patrol: [560, 800] },
    { type: 'husk', x: 1150, y: 294 },
    { type: 'thorn', x: 1520, y: GY - 40, elite: true },
    { type: 'shade', x: 1950, y: 170 },                            // canopy shade
    { type: 'husk', x: 2300, y: GY - 40, patrol: [2140, 2440] },
    { type: 'thorn', x: 2865, y: 186 },                            // witch floor guard
    { type: 'shade', x: 3050, y: 360 },                            // cellar shade
    { type: 'husk', x: 3600, y: 294 },
    { type: 'shade', x: 4280, y: 180, elite: true },               // mother tree canopy (elite)
    { type: 'husk', x: 3900, y: GY - 40, patrol: [3760, 4060] },   // root patrol
  ],
  shrines: [230, 2660, 4140],
  npcs: [{ id: 'herbalist', x: 420, y: GY }, { id: 'thorn-witch', x: 2720, y: GY },
    { id: 'pilgrim', x: 4200, y: GY }],
  pickups: [
    { id: 'crimson-antidote-1', kind: 'consumable', item: 'cleansing_salt', x: 630, y: 192 },
    { id: 'crimson-souls-1', kind: 'souls', x: 1355, y: 184 },
    { id: 'crimson-flask-1', kind: 'flask', x: 3900, y: 184 },
    { id: 'crimson-souls-2', kind: 'souls', x: 4430, y: 184 },
    { id: 'crimson-souls-3', kind: 'souls', x: 820, y: 146 },
    { id: 'crimson-tonic-1', kind: 'consumable', item: 'stamina_tonic', x: 2240, y: 178 },
    { id: 'crimson-souls-4', kind: 'souls', x: 3150, y: 416 },
    { id: 'crimson-antidote-2', kind: 'consumable', item: 'cleansing_salt', x: 3560, y: 228 },
  ],
  traps: [ // fast, nervous rhythm: short warn, short bite
    { kind: 'thorns', x: 990, y: 334, w: 100, period: 2.0, activeDur: 0.8, warnDur: 0.3 },
    { kind: 'thorns', x: 1420, y: GY, w: 90, period: 2.0, offset: 0.7, activeDur: 0.8, warnDur: 0.3 },
    { kind: 'spore', x: 1980, y: GY, w: 80, period: 2.3, offset: 0.4, activeDur: 0.9, warnDur: 0.35 },
    { kind: 'thorns', x: 2620, y: GY, w: 80, period: 1.9, offset: 1.0, activeDur: 0.8, warnDur: 0.3 },
    { kind: 'spore', x: 3400, y: 334, w: 90, period: 2.1, activeDur: 0.9, warnDur: 0.35 },
    { kind: 'thorns', x: 3820, y: GY, w: 90, period: 1.8, offset: 0.5, activeDur: 0.7, warnDur: 0.3 },
    { kind: 'spore', x: 4240, y: GY, w: 70, period: 2.2, offset: 1.3, activeDur: 0.9, warnDur: 0.35 },
  ],
  movers: [
    { kind: 'falling', x: 1640, y: 262, w: 92, period: 3.0 },
    { kind: 'falling', x: 2000, y: 218, w: 92, period: 3.0 },
    { kind: 'pingpong', x: 2440, y: 272, w: 92, dx: 60, dy: -52, period: 3.4 },
    { kind: 'elevator', x: 3000, y: 424, w: 84, dx: 0, dy: -106, period: 3.8, pause: 1.0 },
    { kind: 'falling', x: 3620, y: 238, w: 92, period: 3.0 },
  ],
  mechanisms: [
    { id: 'crimson-root-lever', kind: 'lever', x: 3120, y: 438,
      name: { fa: 'اهرم ریشه', en: 'Root Lever' },
      releaseName: { fa: 'ریشه‌ها راه را باز کردند', en: 'THE ROOTS RELENT' },
      barrier: { x: 3350, y: 144, w: 24, h: 190 } },
    { id: 'crimson-mother-rune', kind: 'rune', x: 4210, y: 252,
      name: { fa: 'رون درخت مادر', en: 'Mother Tree Rune' },
      releaseName: { fa: 'شاخه‌ای پایین آمد', en: 'A BRANCH BENDS DOWN' },
      bridge: { x: 4280, y: 160, w: 180, h: 12, oneway: true } },
  ],
  encounters: [
    { id: 'crimson-gallows-ambush',
      name: { fa: 'دارها تکان خوردند', en: 'THE GALLOWS STIR' },
      x0: 960, x1: 1600, lock: [940, 1620], lockY: 334,
      waves: [[{ type: 'thorn', x: 1500, y: GY - 40 },
               { type: 'husk', x: 1040, y: 294 }],
              [{ type: 'shade', x: 1360, y: 170 }]],
      reward: 'souls:240' },
    { id: 'crimson-root-combo',
      name: { fa: 'ریشه و سایه', en: 'ROOT AND SHADE' },
      x0: 1900, x1: 2400,
      waves: [[{ type: 'thorn', x: 2360, y: GY - 40 },
               { type: 'shade', x: 2050, y: 170 }]],
      reward: 'item:grave_ash', bonusSouls: 140 },
    { id: 'crimson-shade-chase', setpiece: true,
      name: { fa: 'سایه‌ها دنبالت می‌کنند', en: 'THE SHADES GIVE CHASE' },
      sub: { fa: 'نایست', en: 'Do not stop' },
      x0: 3380, x1: 3900, y0: 120, y1: 380,
      waves: [[{ type: 'shade', x: 3440, y: 200 }],
              [{ type: 'shade', x: 3720, y: 180 },
               { type: 'thorn', x: 3900, y: GY - 40 }]],
      reward: 'souls:340' },
  ],
  miniboss: {
    id: 'crimson-mothers-thorn', type: 'thorn', x: 4020, y: GY - 40,
    // v8.3 decision (audit9 content): Crimson keeps mainBoss:null by
    // design — the Mother's Thorn IS the region climax, now a real
    // set-piece: lock-in arena, two add waves (66% / 33%), elite shade
    // finale. A fabricated 5th main boss would break the dash-gate
    // pacing the region is built around. See docs/BALANCE-TTK.md.
    hp: 440, poise: 11, souls: 900, arena: [3920, 4120], lockY: GY,
    name: { fa: 'خارِ درخت مادر', en: "THE MOTHER'S THORN" },
    sub: { fa: 'جنگل، نامت را می‌داند', en: 'The forest knows your name' },
    adds: [{ type: 'shade', x: 3900, y: 180 },
      { type: 'thorn', x: 4140, y: GY - 40 }],
    adds2: [{ type: 'shade', x: 3900, y: 180, elite: true },
      { type: 'husk', x: 4140, y: GY - 40 }],
    reward: 'item:grave_salt', bonusSouls: 500,
  },
  secrets: [
    { id: 'crimson:560', x: 560, y: 152, w: 140, h: 62, reward: 'relic:blood_rose',
      clue: { x: 420, y: GY, text: { fa: 'گیاه‌شناس به شاخه‌ها اشاره می‌کند…', en: 'The herbalist points to the branches…' } } },
    { id: 'crimson:2200', x: 2160, y: 138, w: 150, h: 62, reward: 'souls:350',
      clue: { x: 2050, y: GY, text: { fa: 'هاگ‌ها بالا می‌روند…', en: 'Spores drift upward…' } } },
    { id: 'crimson:cellar-cache', x: 2724, y: 372, w: 110, h: 66, reward: 'souls:300',
      clue: { x: 3000, y: 438, text: { fa: 'ریشهٔ غربی توخالی است…', en: 'The west root is hollow…' } } },
    { id: 'crimson:mother-cache', x: 4280, y: 98, w: 180, h: 62, reward: 'weapon:daggers', // v8.3: daggers found in the world, not only sold
      clue: { x: 4210, y: 252, text: { fa: 'رون، شاخه را صدا می‌زند…', en: 'The rune calls the branch…' } } },
  ],
  rooms: [
    { id: 'thorn-edge', name: { fa: 'لبهٔ خار', en: 'Thorn Edge' }, x0: 0, x1: 850, y0: 80, y1: 420, kind: 'quiet', purpose: 'quiet entry: herbalist, canopy secret', connections: ['gallows-grove'] },
    { id: 'gallows-grove', name: { fa: 'بیشهٔ دار', en: 'Gallows Grove' }, x0: 850, x1: 1750, y0: 80, y1: 420, kind: 'fight', purpose: 'thorn fights, floor vs canopy routes', connections: ['thorn-edge', 'blood-roots'] },
    { id: 'blood-roots', name: { fa: 'ریشه‌های خون', en: 'Blood Roots' }, x0: 1750, x1: 2550, y0: 80, y1: 420, kind: 'explore', purpose: 'root walls block floor, canopy passes over', connections: ['gallows-grove', 'witch-hollow'] },
    { id: 'witch-hollow', name: { fa: 'گودی جادوگر', en: 'Witch Hollow' }, x0: 2550, x1: 3350, y0: 60, y1: 360, kind: 'rest', purpose: 'rest: shrine and thorn-witch in the hollow tree', connections: ['blood-roots', 'root-cellar', 'spore-deep'] },
    { id: 'root-cellar', name: { fa: 'زیرزمین ریشه', en: 'Root Cellar' }, x0: 2550, x1: 3350, y0: 360, y1: 480, kind: 'puzzle', purpose: 'puzzle: root lever under the hollow', connections: ['witch-hollow'] },
    { id: 'spore-deep', name: { fa: 'ژرفای هاگ', en: 'Spore Deep' }, x0: 3350, x1: 4050, y0: 80, y1: 420, kind: 'heavy', purpose: 'heavy spore fights on the deep strata', connections: ['witch-hollow', 'mother-tree'] },
    { id: 'mother-tree', name: { fa: 'درخت مادر', en: 'Mother Tree' }, x0: 4050, x1: 4600, y0: 40, y1: 420, kind: 'boss', purpose: 'mini-boss climax and dash rift gate', connections: ['spore-deep'] },
  ],
  gate: { id: 'crimson-rift', x: 4400, y: GY, kind: 'dash' },
  // v8.2 explicit design: Crimson has NO main boss. The climax is the
  // Mother's Thorn miniboss (above) + the dash-rift gate, which needs
  // Shadow Dash from the Pale Bishop. mainBoss:null is authored, not a
  // missing field: nothing may fabricate a boss from the miniboss here,
  // and no bossesDead/replay/soul/ability reward exists for this region.
  mainBoss: null,
  sealedGates: [
    { id: 'crimson-thorn-seal', x: 2050, y: GY, kind: 'seal', reward: 'item:frost_crystal' },
  ],
  exit: { x: 4510, to: 'ashen' },
  landmarks: [
    { kind: 'gallows-tree', x: 1400, y: GY }, { kind: 'root-arch', x: 2600, y: GY },
    { kind: 'mother-tree', x: 4330, y: GY },
  ],
  decor: [
    { kind: 'thorn-bush', x: 110, y: GY }, { kind: 'mushroom', x: 640, y: GY },
    { kind: 'dead-tree', x: 1020, y: 334 }, { kind: 'thorn-bush', x: 1800, y: GY },
    { kind: 'mushroom', x: 2240, y: 200 }, { kind: 'candle', x: 2660, y: GY },
    { kind: 'mushroom', x: 3000, y: 226 }, { kind: 'chain', x: 3120, y: 438 },
    { kind: 'bone', x: 2820, y: 438 }, { kind: 'thorn-bush', x: 3460, y: 334 },
    { kind: 'dead-tree', x: 3920, y: GY }, { kind: 'candle', x: 4140, y: GY },
    { kind: 'mushroom', x: 4450, y: GY },
  ],
  zones: [
    { id: 'thorn-edge', name: { fa: 'لبهٔ خار', en: 'Thorn Edge' }, epithet: { fa: 'جنگل، نامت را می‌داند', en: 'The forest knows your name' }, x0: 0, x1: 850, kind: 'quiet' },
    { id: 'gallows-grove', name: { fa: 'بیشهٔ دار', en: 'Gallows Grove' }, epithet: { fa: 'شاخه‌ها، طناب شده‌اند', en: 'Branches turned to rope' }, x0: 850, x1: 1750, kind: 'fight' },
    { id: 'blood-roots', name: { fa: 'ریشه‌های خون', en: 'Blood Roots' }, epithet: { fa: 'زمین، گرم و تپنده', en: 'The earth, warm and beating' }, x0: 1750, x1: 2550, kind: 'explore' },
    { id: 'witch-hollow', name: { fa: 'گودی جادوگر', en: 'Witch Hollow' }, epithet: { fa: 'بوی خاک و افسون', en: 'Soil and spellcraft' }, x0: 2550, x1: 3350, y0: 40, y1: 360, kind: 'rest' },
    { id: 'root-cellar', name: { fa: 'زیرزمین ریشه', en: 'Root Cellar' }, epithet: { fa: 'ریشه‌ها اهرم را نگه داشته‌اند', en: 'Roots hold the lever' }, x0: 2550, x1: 3350, y0: 360, y1: 480, kind: 'puzzle' },
    { id: 'spore-deep', name: { fa: 'ژرفای هاگ', en: 'Spore Deep' }, epithet: { fa: 'نفس‌ها سرخ می‌شوند', en: 'Breath turns red' }, x0: 3350, x1: 4050, kind: 'heavy' },
    { id: 'mother-tree', name: { fa: 'درخت مادر', en: 'Mother Tree' }, epithet: { fa: 'شکاف تاریک در ریشه‌هاست', en: 'A dark rift in the roots' }, x0: 4050, x1: 4600, kind: 'boss' },
  ],
  shortcuts: [
    { id: 'crimson-door', name: { fa: 'ریشه‌در', en: 'Root Door' }, nearX: 330, farX: 4180, nearY: GY, farY: GY, kind: 'locked-door' },
  ],
  destructibles: [
    { id: 'crimson-crate-1', kind: 'crate', x: 680, y: GY, w: 38, h: 38, loot: 'souls:100', name: { fa: 'صندوق ریشه‌پوش', en: 'Rootbound Crate' } },
    { id: 'crimson-wall-1', kind: 'wall', x: 2020, y: GY, w: 26, h: 150, loot: 'item:grave_ash', bonusSouls: 140, name: { fa: 'دیوار خارپوش', en: 'Thorn-Cracked Wall' } },
    { id: 'crimson-crate-2', kind: 'crate', x: 2920, y: GY, w: 38, h: 38, loot: 'item:cleansing_salt', name: { fa: 'صندوق گیاه‌شناس', en: 'Herbalist Crate' } },
    { id: 'crimson-crate-3', kind: 'crate', x: 3680, y: 334, w: 38, h: 38, loot: 'souls:170', name: { fa: 'صندوق هاگ', en: 'Spore Crate' } },
    { id: 'crimson-wall-2', kind: 'wall', x: 2380, y: GY, w: 26, h: 150, loot: 'souls:180', name: { fa: 'ریشهٔ سدکننده', en: 'Blocking Root' } },
    { id: 'crimson-wall-3', kind: 'wall', x: 2880, y: 438, w: 26, h: 110, loot: 'souls:150', name: { fa: 'ریشهٔ توخالی', en: 'Hollow Root' } },
  ],
  backtracks: [
    { id: 'crimson-seal-cache', kind: 'seal', x: 640, y: 214, reward: 'item:grave_ash', bonusSouls: 220, barrier: { dx: -40, w: 20, h: 130 }, name: { fa: 'گنجینهٔ مهرشدهٔ جنگل', en: 'Sealed Forest Cache' } },
    { id: 'crimson-dash-cache', kind: 'dash', x: 3850, y: 206, reward: 'souls:500', barrier: { dx: -40, w: 20, h: 130 }, name: { fa: 'گنجینهٔ شکاف مادر', en: 'Mother Rift Cache' } },
    { id: 'crimson-canopy-cache', kind: 'dash', x: 820, y: 168, reward: 'souls:380', barrier: { dx: -40, w: 20, h: 120 }, name: { fa: 'گنجینهٔ تاج درخت', en: 'Canopy Cache' } },
    { id: 'crimson-cellar-cache', kind: 'seal', x: 3200, y: 438, reward: 'item:grave_salt', bonusSouls: 260, barrier: { dx: -40, w: 20, h: 120 }, name: { fa: 'گنجینهٔ زیرزمین', en: 'Cellar Cache' } },
  ],
  buildings: [
    { id: 'hollow-tree', kind: 'root-hollow', x0: 2796, x1: 3264,
      floors: [318, 226], roofY: 150 },
  ],
  stairs: [
    { x: 2720, y: 318, w: 100, topY: 226, dir: 1 },   // root stair ledge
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

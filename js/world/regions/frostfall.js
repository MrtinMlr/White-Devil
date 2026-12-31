// Region 1 — Frostfall Pass (v8 redesign). A 10-15 minute level, not a
// corridor: quiet intro + teach-by-doing, first fight, falling-bridge
// platforming over a ravine (low route below), the explorable Pilgrim
// House (ground floor / upper floor / roof / basement, lever in the
// basement raises the bridge east; roof route crosses without it),
// shieldbearer+cultist combo lock-in, graveyard mini-boss, shrine +
// shortcut loop, bespoke terraced boss arena. Ground heights vary
// (318/334/374/430/438); stacked 18px bands render as strata cliffs.
// Width/shrine-x/NPC ids/pickup+secret+shortcut ids preserved (registry).
const GY = 318;
const G = (x, y, w) => ({ x, y, w, h: 140 });                 // ground
const L = (x, y, w) => ({ x, y, w, h: 12, oneway: true });    // ledge
const S = (x, y, w, h) => ({ x, y, w, h, solid: 1 });         // slab
const cliff = (x, yTop, w, yBase = 356) => {                  // strata stack
  const out = [];
  for (let y = yTop; y < yBase; y += 18) out.push(S(x, y, w, 18));
  return out;
};
export default {
  id: 'frostfall',
  name: { fa: 'گذرگاه یخبندان', en: 'Frostfall Pass' },
  subtitle: { fa: 'سپیده‌دم برف و خاکستر', en: 'Dawn of Snow and Ash' },
  palette: {
    sky: ['#5d6d78', '#75868a', '#8d9a93', '#a8ad9c', '#c2bda6'],
    far: '#7e97a5', mid: '#5d7684', near: '#43545f', ground: '#4c3b2e',
    accent: '#eccb7c', fog: 'rgba(233,238,233,0.55)', particle: '#f2f5f1',
  },
  music: { root: 146.83, mode: 'harmonic-minor', tempo: 62 }, // D3
  width: 4800,
  spawn: { x: 170, y: GY - 42 },
  plats: [
    // A. Pass Mouth (quiet intro): dip, ice gap with a safe catch floor
    G(0, GY, 300), G(300, 334, 180), G(460, GY, 340),
    G(790, 374, 120), L(806, 322, 64),
    L(380, 254, 150), L(600, 206, 140),          // high route to secret 1
    // B. Training + first fight, rising terraces
    G(900, GY, 580), L(1060, 252, 150), L(1460, 214, 150),
    ...cliff(1480, 302, 300), ...cliff(1740, 286, 330),
    L(1560, 238, 130), L(1880, 222, 140),
    // C. Snow Bridges: ravine floor (low route) + falling spans above
    G(2050, 430, 620), L(2140, 372, 110), L(2380, 372, 110),
    // D. Pilgrim House approach + shell (floors/walls below)
    S(2620, GY, 320, 16), S(3080, GY, 440, 16),          // hole 2940-3080 to basement
    L(2920, 368, 120), L(2960, 404, 120),        // ladder ledges down
    G(2700, 438, 724),                            // basement floor
    S(3020, 226, 380, 14),                        // upper floor (stair + basement-exit gap west)
    L(2760, 268, 110), L(2920, 244, 110),         // stair ledges
    S(2724, 146, 500, 14),                        // roof (gap east)
    L(3260, 188, 120), L(3460, 186, 130), L(3620, 224, 130), // roof route east
    // E. Frozen Graveyard (combo + mini-boss); chasm floor under bridge
    G(3520, 430, 170), G(3680, GY, 540), L(3860, 246, 170), L(3980, 196, 140),
    // F. Guardian arena: terraced, hazard edges, gate east
    G(4180, GY, 620), L(4240, 246, 130), L(4400, 206, 130),
    L(4320, 282, 110),
  ],
  walls: [ // building shell + arena pillar (indestructible stone)
    { x: 2700, y: 146, w: 24, h: 96, role: 'lintel' },            // west wall above door
    { x: 3400, y: 146, w: 24, h: 96, role: 'lintel' },            // east wall above door
    { x: 2700, y: 318, w: 24, h: 120 },           // basement west
    { x: 3400, y: 318, w: 24, h: 120 },           // basement east
    { x: 3000, y: 86, w: 18, h: 60, role: 'gable' },             // roof secret-room gable
    { x: 4520, y: 226, w: 22, h: 92, role: 'pillar' },            // arena pillar by the gate
    { x: 4196, y: 252, w: 20, h: 66, role: 'pillar' },            // arena entrance stub
  ],
  enemies: [
    { type: 'husk', x: 1350, y: GY - 40, patrol: [1240, 1440] }, // first fight
    { type: 'cultist', x: 1960, y: 246 },                          // terrace caster
    { type: 'husk', x: 1700, y: 262, patrol: [1600, 1860] },   // patrol pack, warmup road
    { type: 'husk', x: 2320, y: 390, patrol: [2160, 2520] },       // ravine low route
    { type: 'wraith', x: 2280, y: 196 },                           // over the bridges
    { type: 'husk', x: 3160, y: GY - 40 },                         // house ground floor
    { type: 'cultist', x: 3220, y: 186 },                          // house upper floor
    { type: 'husk', x: 3020, y: 398, patrol: [2920, 3120] },       // basement
    { type: 'wraith', x: 3580, y: 150, elite: true },              // roof-route guardian (elite)
    // knights_oath targets (audit9 #66): Order acolytes ambush the bell
    // shrine road — the quest journal finally tells the truth.
    { type: 'acolyte', x: 4360, y: GY - 40, patrol: [4280, 4400] },
    { type: 'acolyte', x: 4420, y: GY - 40, elite: true },
  ],
  shrines: [260, 2760, 4300],
  training: { x: 1140, y: GY },
  npcs: [{ id: 'wounded-knight', x: 560, y: GY }, { id: 'pilgrim', x: 2860, y: GY }],
  pickups: [
    { id: 'frostfall-souls-1', kind: 'souls', x: 670, y: 184 },
    { id: 'frostfall-flask-1', kind: 'flask', x: 1535, y: 192 },
    { id: 'frostfall-souls-2', kind: 'souls', x: 3945, y: 224 },
    { id: 'frostfall-shard-1', kind: 'shard', x: 4465, y: 184 },
    { id: 'frostfall-souls-3', kind: 'souls', x: 2435, y: 350 },
    { id: 'frostfall-tonic-1', kind: 'consumable', item: 'stamina_tonic', x: 3340, y: 416 },
    { id: 'frostfall-souls-4', kind: 'souls', x: 2900, y: 124 },
  ],
  traps: [ // slow, readable rhythm: the teaching region
    { kind: 'ice-spikes', x: 805, y: 374, w: 80, period: 3.6, activeDur: 1.2, warnDur: 0.6 },
    { kind: 'ice-spikes', x: 1620, y: 302, w: 90, period: 3.2, offset: 1.1, activeDur: 1.1, warnDur: 0.5 },
    { kind: 'ice-spikes', x: 3760, y: GY, w: 90, period: 2.8, offset: 0.6, activeDur: 1.0, warnDur: 0.5 },
    { kind: 'ice-spikes', x: 4230, y: GY, w: 56, period: 3.0, activeDur: 1.0, warnDur: 0.5 },
    { kind: 'ice-spikes', x: 4440, y: GY, w: 56, period: 3.0, offset: 1.5, activeDur: 1.0, warnDur: 0.5 },
  ],
  movers: [
    { kind: 'falling', x: 2096, y: 288, w: 92, period: 3.2 },
    { kind: 'falling', x: 2296, y: 262, w: 92, period: 3.2 },
    { kind: 'falling', x: 2476, y: 288, w: 92, period: 3.2 },
    { kind: 'elevator', x: 2568, y: 424, w: 84, dx: 0, dy: -106, period: 3.6, pause: 1.2 },
  ],
  mechanisms: [
    { id: 'frostfall-bridge-lever', kind: 'lever', x: 3310, y: 438,
      name: { fa: 'اهرم پل خانهٔ زائر', en: 'Pilgrim House Bridge Lever' },
      releaseName: { fa: 'پل گورستان بالا آمد', en: 'THE GRAVEYARD BRIDGE RISES' },
      bridge: { x: 3520, y: GY, w: 170, h: 14 } },
    { id: 'frostfall-roof-crank', kind: 'crank', x: 2780, y: 146,
      name: { fa: 'چرخ بام', en: 'Roof Crank' },
      releaseName: { fa: 'پل بام پایین آمد', en: 'THE ROOF BRIDGE LOWERS' },
      bridge: { x: 2380, y: 200, w: 300, h: 12, oneway: true } },
  ],
  encounters: [
    { id: 'frostfall-bridge-ambush', setpiece: true,
      name: { fa: 'پل فرو می‌ریزد', en: 'THE BRIDGE FALLS' },
      sub: { fa: 'برف، وزن تو را نمی‌خواهد', en: 'The snow refuses your weight' },
      x0: 2060, x1: 2620, y0: 120, y1: 340,
      waves: [[{ type: 'husk', x: 2680, y: GY - 40 },
               { type: 'cultist', x: 2820, y: GY - 40 }]],
      reward: 'souls:180' },
    { id: 'frostfall-house-ambush',
      name: { fa: 'خانه خالی نیست', en: 'THE HOUSE IS NOT EMPTY' },
      x0: 2900, x1: 3420, y0: 150, y1: 330,
      waves: [[{ type: 'husk', x: 3320, y: GY - 40 }],
              [{ type: 'cultist', x: 3100, y: 186 },
               { type: 'husk', x: 2760, y: GY - 40 }]],
      reward: 'item:stamina_tonic', bonusSouls: 120 },
    { id: 'frostfall-graveyard-combo',
      name: { fa: 'سپر و افسون', en: 'SHIELD AND SPELL' },
      sub: { fa: 'یکی می‌بندد، یکی می‌زند', en: 'One holds, one strikes' },
      x0: 3700, x1: 4020, lock: [3686, 4006], lockY: GY,
      waves: [[{ type: 'shieldbearer', x: 3900, y: GY - 44 },
               { type: 'cultist', x: 3945, y: 206 }],
              [{ type: 'husk', x: 3760, y: GY - 40 },
               { type: 'husk', x: 3980, y: GY - 40 }]],
      reward: 'souls:320' },
  ],
  miniboss: {
    id: 'frostfall-graveyard-warden', type: 'brute', x: 4080, y: GY - 50,
    hp: 340, poise: 12, souls: 650, arena: [3980, 4180], lockY: GY,
    name: { fa: 'نگهبان گورستان یخ‌زده', en: 'WARDEN OF THE FROZEN GRAVEYARD' },
    sub: { fa: 'مرده‌ها هنوز ایستاده‌اند', en: 'The dead still stand' },
    adds: [{ type: 'husk', x: 4020, y: GY - 40 }],
    reward: 'item:frost_crystal', bonusSouls: 250,
  },
  secrets: [
    { id: 'frostfall:640', x: 620, y: 140, w: 150, h: 66, reward: 'relic:frost_heart',
      clue: { x: 560, y: GY, text: { fa: 'شمع‌ها به بالا اشاره می‌کنند…', en: 'The candles point upward…' } } },
    { id: 'frostfall:3940', x: 3018, y: 80, w: 170, h: 66, reward: 'souls:300',
      clue: { x: 3100, y: 226, text: { fa: 'از سقف، صدای باد می‌آید…', en: 'Wind sighs through the roof…' } } },
    { id: 'frostfall:basement-cache', x: 2724, y: 372, w: 110, h: 66, reward: 'souls:260',
      clue: { x: 3060, y: 438, text: { fa: 'دیوار زیرزمین ترک دارد…', en: 'The basement wall is cracked…' } } },
  ],
  rooms: [
    { id: 'pass-mouth', name: { fa: 'دهانهٔ گذرگاه', en: 'Pass Mouth' }, x0: 0, x1: 900, y0: 120, y1: 420, kind: 'quiet', purpose: 'quiet intro: movement, shrine, wounded knight', connections: ['training-ledge'] },
    { id: 'training-ledge', name: { fa: 'سکوی تمرین', en: 'Training Ledge' }, x0: 900, x1: 2050, y0: 120, y1: 420, kind: 'fight', purpose: 'teach combat: dummy, first fights, terraces', connections: ['pass-mouth', 'snow-bridges'] },
    { id: 'snow-bridges', name: { fa: 'پل‌های برفی', en: 'Snow Bridges' }, x0: 2050, x1: 2620, y0: 120, y1: 360, kind: 'explore', purpose: 'platforming set piece over the ravine', connections: ['training-ledge', 'pilgrim-house', 'ravine'] },
    { id: 'ravine', name: { fa: 'درهٔ زیر پل', en: 'The Ravine Below' }, x0: 2050, x1: 2620, y0: 360, y1: 480, kind: 'risk', purpose: 'risk/reward low route under the bridges', connections: ['snow-bridges'] },
    { id: 'pilgrim-house', name: { fa: 'خانهٔ زائر', en: 'Pilgrim House' }, x0: 2620, x1: 3520, y0: 60, y1: 360, kind: 'explore', purpose: 'explorable house: floors, roof, lever route', connections: ['snow-bridges', 'house-basement', 'bell-shrine'] },
    { id: 'house-basement', name: { fa: 'زیرزمین خانه', en: 'House Basement' }, x0: 2620, x1: 3520, y0: 360, y1: 480, kind: 'puzzle', purpose: 'puzzle: bridge lever under the house', connections: ['pilgrim-house'] },
    { id: 'bell-shrine', name: { fa: 'زیارتگاه زنگ', en: 'Bell Shrine' }, x0: 3520, x1: 4180, y0: 120, y1: 420, kind: 'heavy', purpose: 'heavy fights and graveyard mini-boss', connections: ['pilgrim-house', 'guardian-gate'] },
    { id: 'guardian-gate', name: { fa: 'دروازهٔ نگهبان', en: 'Guardian Gate' }, x0: 4180, x1: 4800, y0: 80, y1: 420, kind: 'boss', purpose: 'boss arena and region gate', connections: ['bell-shrine'] },
  ],
  gate: { id: 'frostfall-gate', x: 4580, y: GY, kind: 'boss', boss: 'frost-guardian' },
  mainBoss: { id: 'frost-guardian', x: 4440, arena: [4320, 4560] },
  exit: { x: 4730, to: 'cathedral' },
  landmarks: [
    { kind: 'dead-tree', x: 760, y: GY }, { kind: 'cathedral-spire', x: 2400, y: GY },
    { kind: 'broken-arch', x: 4250, y: GY },
  ],
  decor: [
    { kind: 'pine', x: 120, y: GY }, { kind: 'candle', x: 260, y: GY },
    { kind: 'candle', x: 540, y: GY }, { kind: 'candle', x: 600, y: GY },
    { kind: 'pine', x: 700, y: GY }, { kind: 'statue', x: 1100, y: GY },
    { kind: 'banner', x: 1140, y: GY }, { kind: 'pine', x: 1950, y: 286 },
    { kind: 'statue', x: 2660, y: GY }, { kind: 'candle', x: 2760, y: GY },
    { kind: 'banner', x: 3050, y: 226 }, { kind: 'candle', x: 3310, y: 438 },
    { kind: 'chain', x: 3310, y: 438 }, { kind: 'statue', x: 2780, y: 146 },
    { kind: 'dead-tree', x: 3840, y: GY }, { kind: 'statue', x: 4080, y: GY },
    { kind: 'candle', x: 4300, y: GY }, { kind: 'statue', x: 4660, y: GY },
    { kind: 'bone', x: 2780, y: 438 }, { kind: 'candle', x: 2900, y: 146 },
  ],
  zones: [
    { id: 'pass-mouth', name: { fa: 'دهانهٔ گذرگاه', en: 'Pass Mouth' }, epithet: { fa: 'برف، ردّ پاها را خورده است', en: 'Snow has eaten the footprints' }, x0: 0, x1: 900, kind: 'quiet' },
    { id: 'training-ledge', name: { fa: 'سکوی تمرین', en: 'Training Ledge' }, epithet: { fa: 'جایی که تیغه، صبر می‌آموزد', en: 'Where the blade learns patience' }, x0: 900, x1: 1650, kind: 'fight' },
    { id: 'high-terraces', name: { fa: 'سکوهای بلند', en: 'High Terraces' }, epithet: { fa: 'باد، تیزتر از تیغه', en: 'Wind sharper than blades' }, x0: 1650, x1: 2050, kind: 'explore' },
    { id: 'snow-bridges', name: { fa: 'پل‌های برفی', en: 'Snow Bridges' }, epithet: { fa: 'زیر پا، سکوتِ عمیق', en: 'Deep silence underfoot' }, x0: 2050, x1: 2620, y0: 100, y1: 360, kind: 'explore' },
    { id: 'ravine', name: { fa: 'درهٔ زیر پل', en: 'The Ravine Below' }, epithet: { fa: 'هر که افتاد، اینجا ماند', en: 'Whoever fell, stayed' }, x0: 2050, x1: 2620, y0: 360, y1: 480, kind: 'risk' },
    { id: 'pilgrim-house', name: { fa: 'خانهٔ زائر', en: 'Pilgrim House' }, epithet: { fa: 'سقفی برای مرده‌ها', en: 'A roof for the dead' }, x0: 2620, x1: 3520, y0: 40, y1: 360, kind: 'explore' },
    { id: 'house-basement', name: { fa: 'زیرزمین', en: 'The Basement' }, epithet: { fa: 'اهرم، هنوز منتظر دست است', en: 'The lever still waits for a hand' }, x0: 2620, x1: 3520, y0: 360, y1: 480, kind: 'puzzle' },
    { id: 'frozen-graveyard', name: { fa: 'گورستان یخ‌زده', en: 'Frozen Graveyard' }, epithet: { fa: 'مرده‌ها هنوز ایستاده‌اند', en: 'The dead still stand' }, x0: 3520, x1: 4180, kind: 'heavy' },
    { id: 'guardian-gate', name: { fa: 'دروازهٔ نگهبان', en: 'Guardian Gate' }, epithet: { fa: 'سپرِ سپیده‌دم اینجاست', en: 'The Shield of Dawn waits' }, x0: 4180, x1: 4800, kind: 'boss' },
  ],
  shortcuts: [
    { id: 'frostfall-door', name: { fa: 'درِ یخ‌زدهٔ گذرگاه', en: 'Frozen Pass Door' }, nearX: 340, farX: 3880, nearY: 334, farY: GY, kind: 'locked-door' },
  ],
  destructibles: [
    { id: 'frostfall-crate-1', kind: 'crate', x: 1020, y: GY, w: 38, h: 38, loot: 'souls:70', name: { fa: 'صندوق یخ‌زده', en: 'Frozen Crate' } },
    { id: 'frostfall-crate-2', kind: 'crate', x: 2660, y: GY, w: 38, h: 38, loot: 'item:stamina_tonic', name: { fa: 'صندوق زائر', en: 'Pilgrim Crate' } },
    { id: 'frostfall-wall-1', kind: 'wall', x: 2840, y: 438, w: 26, h: 110, loot: 'souls:160', name: { fa: 'دیوار ترک‌خورده', en: 'Cracked Wall' } },
    { id: 'frostfall-crate-3', kind: 'crate', x: 2760, y: 438, w: 38, h: 38, loot: 'item:frost_crystal', name: { fa: 'صندوق بلور', en: 'Crystal Crate' } },
    { id: 'frostfall-crate-4', kind: 'crate', x: 2520, y: 430, w: 38, h: 38, loot: 'souls:110', name: { fa: 'صندوق دره', en: 'Ravine Crate' } },
  ],
  backtracks: [
    { id: 'frostfall-seal-cache', kind: 'seal', x: 700, y: 206, reward: 'item:frost_crystal', bonusSouls: 200, barrier: { dx: -40, w: 20, h: 130 }, name: { fa: 'گنجینهٔ مهرشدهٔ برف', en: 'Sealed Snow Cache' } },
    { id: 'frostfall-dash-cache', kind: 'dash', x: 4050, y: 196, reward: 'souls:450', barrier: { dx: -40, w: 20, h: 130 }, name: { fa: 'گنجینهٔ شکاف تاریک', en: 'Dark Rift Cache' } },
  ],
  buildings: [
    { id: 'pilgrim-house', kind: 'timber-house', x0: 2700, x1: 3424,
      floors: [318, 226], roofY: 146 },
  ],
  stairs: [
    { x: 2740, y: 318, w: 280, topY: 226, dir: 1 },   // house stair ledges
    { x: 2940, y: 318, w: 120, topY: 438, dir: 1 },   // basement ladder ledges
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

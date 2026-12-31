// Region 4 — Ashen Fortress (v8 redesign). Identity: FORTRESS —
// rampart high route vs yard floor, lava-cut crossings, a two-floor
// forge with a lava basement, crank portcullises, syncopated flame
// vents, an ember mini-boss in the forge, scaffolded warden arena.
// Width/shrine-x/ids preserved (registry).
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
    // A. Forge Yard (quiet) + rampart scaffolds
    G(0, GY, 1000), L(360, 256, 160), L(620, 208, 150), L(840, 164, 120),
    // B. Lava Cuts: cut floor at 430, scaffold route above
    G(1000, 430, 900), L(1080, 368, 110), L(1320, 368, 110), L(1560, 368, 110),
    S(1670, 340, 230, 18), L(1120, 262, 170), L(1420, 214, 150), L(1660, 258, 160),
    // C. Banner Road: raised causeway, crank portcullis at the end
    ...cliff(1900, 302, 900), L(2060, 240, 170), L(2360, 196, 150),
    L(2580, 244, 140),
    // D. Deserter Post + Forge interior (floor 226, lava basement 438)
    S(2800, GY, 460, 16), S(3420, GY, 280, 16), S(3120, 226, 420, 14), L(3020, 268, 110),
    S(3120, 150, 340, 14), L(3380, 188, 110),
    G(3000, 438, 640), // basement (hole 3260-3400 in the yard floor*)
    // E. Ember Works: vent floor, rampart elevator, combo ground
    G(3700, 430, 440), G(3860, 334, 280), G(4140, GY, 440), L(3780, 380, 100), L(3860, 252, 170), L(4160, 206, 150),
    L(4380, 252, 140),
    // F. Inner Keep: warden arena with scaffolds + vents
    G(4580, GY, 1020), L(4780, 252, 170), L(5080, 206, 150), L(5240, 262, 120),
  ],
  walls: [
    { x: 3096, y: 150, w: 24, h: 92, role: 'lintel' },            // forge west (door below)
    { x: 3540, y: 150, w: 24, h: 92, role: 'lintel' }, // forge east
    { x: 3000, y: 318, w: 24, h: 120 },           // basement west
    { x: 3616, y: 318, w: 24, h: 120 },
    { x: 4960, y: 222, w: 24, h: 96, role: 'pillar' },            // arena chimney pillar
  ],
  enemies: [
    { type: 'ember', x: 780, y: GY - 40, patrol: [620, 920] },
    { type: 'husk', x: 1400, y: 390, patrol: [1180, 1680] },       // lava cut floor
    { type: 'ember', x: 1500, y: 174 },                            // scaffold caster
    { type: 'shieldbearer', x: 2100, y: 258, patrol: [1960, 2260] },
    { type: 'brute', x: 2380, y: 252, elite: true },               // causeway brute (elite)
    { type: 'cultist', x: 2660, y: 202 },                          // scaffold cultist
    { type: 'husk', x: 3200, y: 398, patrol: [3080, 3400] },       // basement
    { type: 'wraith', x: 4920, y: 190, elite: true },              // keep approach (elite)
    // childs_doll target (audit9 #66): the named shade haunts the
    // deserter post where Niloofar waits.
    { type: 'shade', x: 3000, y: GY - 40, elite: true, patrol: [2900, 3120] },
    { type: 'ember', x: 4550, y: GY - 40, patrol: [4440, 4640] },  // ember_watch road
    { type: 'husk', x: 950, y: GY - 40, patrol: [860, 980] },    // forge-yard patrol
    { type: 'husk', x: 4720, y: GY - 40 },
  ],
  shrines: [250, 2920, 4660],
  npcs: [{ id: 'smith', x: 520, y: GY }, { id: 'deserter', x: 3000, y: GY },
    { id: 'pilgrim', x: 940, y: GY }, { id: 'smith', x: 3480, y: GY },
    { id: 'deserter', x: 4520, y: GY }],
  pickups: [
    { id: 'ashen-souls-1', kind: 'souls', x: 695, y: 186 },
    { id: 'ashen-forge-key', kind: 'key', x: 2435, y: 174 },
    { id: 'ashen-flask-1', kind: 'flask', x: 4235, y: 184 },
    { id: 'ashen-souls-2', kind: 'souls', x: 4865, y: 230 },
    { id: 'ashen-souls-3', kind: 'souls', x: 900, y: 142 },
    { id: 'ashen-tonic-1', kind: 'consumable', item: 'stamina_tonic', x: 3520, y: 416 },
  ],
  traps: [ // syncopated vents: paired offsets, never all at once
    { kind: 'flame', x: 1080, y: 430, w: 80, period: 2.6, activeDur: 1.0, warnDur: 0.45 },
    { kind: 'lava-vent', x: 1480, y: 430, w: 90, period: 2.6, offset: 1.3, activeDur: 1.0, warnDur: 0.45 },
    { kind: 'flame', x: 2180, y: 302, w: 76, period: 2.9, offset: 0.6, activeDur: 1.1, warnDur: 0.5 },
    { kind: 'lava-vent', x: 3920, y: 334, w: 90, period: 2.4, activeDur: 0.9, warnDur: 0.4 },
    { kind: 'flame', x: 4020, y: 334, w: 80, period: 2.4, offset: 1.2, activeDur: 0.9, warnDur: 0.4 },
    { kind: 'lava-vent', x: 5060, y: GY, w: 76, period: 2.8, offset: 0.9, activeDur: 1.0, warnDur: 0.45 },
  ],
  movers: [
    { kind: 'pingpong', x: 1760, y: 300, w: 92, dx: 70, dy: -30, period: 3.6 },
    { kind: 'elevator', x: 3320, y: 424, w: 84, dx: 0, dy: -106, period: 3.8, pause: 1.1 },
    { kind: 'falling', x: 3960, y: 238, w: 92, period: 3.0 },
    { kind: 'activated', activatedBy: 'ashen-keep-crank', x: 4660, y: 296, w: 84, dx: 0, dy: -88, period: 3.6 },
  ],
  mechanisms: [
    { id: 'ashen-road-crank', kind: 'crank', x: 2100, y: 240,
      name: { fa: 'چرخ راه پرچم‌ها', en: 'Banner Road Crank' },
      releaseName: { fa: 'درگاه راه بالا رفت', en: 'THE ROAD PORTCULLIS RISES' },
      barrier: { x: 2780, y: 128, w: 24, h: 190 } },
    { id: 'ashen-forge-lever', kind: 'lever', x: 3480, y: 438,
      name: { fa: 'اهرم زیرزمین کوره', en: 'Forge Basement Lever' },
      releaseName: { fa: 'پل کارگاه اخگر بالا آمد', en: 'THE EMBER WORKS BRIDGE RISES' },
      bridge: { x: 3700, y: GY, w: 160, h: 14 } },
    { id: 'ashen-keep-crank', kind: 'crank', x: 4860, y: 252,
      name: { fa: 'چرخ دژ درونی', en: 'Inner Keep Crank' },
      releaseName: { fa: 'بالابر دژ بیدار شد', en: 'THE KEEP LIFT WAKES' } },
  ],
  encounters: [
    { id: 'ashen-lava-ambush', setpiece: true,
      name: { fa: 'کوره گرسنه است', en: 'THE FORGE IS HUNGRY' },
      x0: 1040, x1: 1860, y0: 320, y1: 480,
      waves: [[{ type: 'ember', x: 1700, y: 390 },
               { type: 'husk', x: 1120, y: 390 }]],
      reward: 'souls:280' },
    { id: 'ashen-banner-combo',
      name: { fa: 'سپر و چکش', en: 'SHIELD AND HAMMER' },
      x0: 1960, x1: 2620, lock: [1940, 2640], lockY: 302,
      waves: [[{ type: 'shieldbearer', x: 2480, y: 258 },
               { type: 'cultist', x: 2435, y: 156 }],
              [{ type: 'ember', x: 2050, y: 258 }]],
      reward: 'item:pale_iron', bonusSouls: 180 },
    { id: 'ashen-works-combo',
      name: { fa: 'اخگر و سپر', en: 'EMBER AND SHIELD' },
      x0: 3780, x1: 4400, lock: [3760, 4420], lockY: 334,
      waves: [[{ type: 'shieldbearer', x: 4300, y: 274 },
               { type: 'ember', x: 3945, y: 212 }],
              [{ type: 'husk', x: 3920, y: 294 },
               { type: 'husk', x: 4360, y: GY - 40 }]],
      reward: 'souls:420' },
  ],
  miniboss: {
    id: 'ashen-forge-ember', type: 'ember', x: 3360, y: 186,
    hp: 460, poise: 13, souls: 900, arena: [3100, 3560], lockY: 226,
    y0: 60, y1: 300,
    name: { fa: 'اخگرِ کورهٔ بی‌خواب', en: 'EMBER OF THE SLEEPLESS FORGE' },
    sub: { fa: 'کوره هنوز کسی را می‌خواهد', en: 'The forge still wants someone' },
    adds: [{ type: 'husk', x: 3180, y: 186 }],
    reward: 'item:firebomb', bonusSouls: 350,
  },
  secrets: [
    { id: 'ashen:1490', x: 1420, y: 152, w: 150, h: 62, reward: 'relic:ember_core',
      clue: { x: 1500, y: 430, text: { fa: 'دود به بالا می‌کشد…', en: 'Smoke draws upward…' } } },
    { id: 'ashen:4190', x: 4160, y: 144, w: 150, h: 62, reward: 'souls:400',
      clue: { x: 4235, y: 334, text: { fa: 'جرقه‌ها از بارو می‌ریزند…', en: 'Sparks rain from the rampart…' } } },
    { id: 'ashen:basement-cache', x: 3024, y: 372, w: 110, h: 66, reward: 'weapon:greatsword', // v8.3: greatsword found in the world, not only sold
      clue: { x: 3300, y: 438, text: { fa: 'دیوار غربی کوره ترک دارد…', en: 'The forge west wall is cracked…' } } },
  ],
  rooms: [
    { id: 'forge-yard', name: { fa: 'حیاط کوره', en: 'Forge Yard' }, x0: 0, x1: 1000, y0: 60, y1: 420, kind: 'quiet', purpose: 'quiet entry: smith, forge yard', connections: ['lava-cuts'] },
    { id: 'lava-cuts', name: { fa: 'برش‌های گدازه', en: 'Lava Cuts' }, x0: 1000, x1: 1900, y0: 80, y1: 480, kind: 'explore', purpose: 'explore over lava floor, low route', connections: ['forge-yard', 'banner-road'] },
    { id: 'banner-road', name: { fa: 'راه پرچم‌ها', en: 'Banner Road' }, x0: 1900, x1: 2800, y0: 80, y1: 420, kind: 'fight', purpose: 'road fights and portcullis crank', connections: ['lava-cuts', 'deserter-post'] },
    { id: 'deserter-post', name: { fa: 'پست فراری', en: 'Deserter Post' }, x0: 2800, x1: 3700, y0: 60, y1: 360, kind: 'rest', purpose: 'rest: shrine and deserter at the forge', connections: ['banner-road', 'forge-basement', 'ember-works'] },
    { id: 'forge-basement', name: { fa: 'زیرزمین کوره', en: 'Forge Basement' }, x0: 2800, x1: 3700, y0: 360, y1: 480, kind: 'puzzle', purpose: 'puzzle: basement lever raises works bridge', connections: ['deserter-post'] },
    { id: 'ember-works', name: { fa: 'کارگاه اخگر', en: 'Ember Works' }, x0: 3700, x1: 4580, y0: 80, y1: 420, kind: 'heavy', purpose: 'heavy forge fights and mini-boss', connections: ['deserter-post', 'inner-keep'] },
    { id: 'inner-keep', name: { fa: 'دژ درونی', en: 'Inner Keep' }, x0: 4580, x1: 5600, y0: 60, y1: 420, kind: 'boss', purpose: 'boss arena and keep gate', connections: ['ember-works'] },
  ],
  gate: { id: 'ashen-keep-gate', x: 5340, y: GY, kind: 'boss', boss: 'ashen-warden' },
  sealedGates: [
    { id: 'ashen-forge-seal', x: 2450, y: 302, kind: 'seal', reward: 'item:pale_iron' },
  ],
  mainBoss: { id: 'ashen-warden', x: 5160, arena: [5000, 5320] },
  exit: { x: 5490, to: 'abyss' },
  landmarks: [
    { kind: 'forge-chimney', x: 1300, y: GY }, { kind: 'war-banner', x: 3200, y: GY },
    { kind: 'broken-gate', x: 4700, y: GY },
  ],
  decor: [
    { kind: 'banner', x: 130, y: GY }, { kind: 'anvil', x: 560, y: GY },
    { kind: 'ember-vent', x: 860, y: GY }, { kind: 'chain', x: 1200, y: 430 },
    { kind: 'statue', x: 1980, y: 302 }, { kind: 'chain', x: 2100, y: 240 },
    { kind: 'candle', x: 2920, y: GY }, { kind: 'anvil', x: 3300, y: 226 },
    { kind: 'chain', x: 3480, y: 438 }, { kind: 'ember-vent', x: 3560, y: 438 },
    { kind: 'banner', x: 3900, y: 334 }, { kind: 'chain', x: 4420, y: GY },
    { kind: 'candle', x: 4660, y: GY }, { kind: 'chain', x: 4860, y: 252 },
    { kind: 'statue', x: 5420, y: GY },
  ],
  zones: [
    { id: 'forge-yard', name: { fa: 'حیاط کوره', en: 'Forge Yard' }, epithet: { fa: 'خاکستر، گرم می‌بارد', en: 'Ash falls warm' }, x0: 0, x1: 1000, kind: 'quiet' },
    { id: 'lava-cuts', name: { fa: 'برش‌های گدازه', en: 'Lava Cuts' }, epithet: { fa: 'زمین، زخم باز است', en: 'The earth is an open wound' }, x0: 1000, x1: 1900, kind: 'explore' },
    { id: 'banner-road', name: { fa: 'راه پرچم‌ها', en: 'Banner Road' }, epithet: { fa: 'پرچم‌ها سوخته، هنوز ایستاده', en: 'Burned banners, still standing' }, x0: 1900, x1: 2800, kind: 'fight' },
    { id: 'deserter-post', name: { fa: 'پست فراری', en: 'Deserter Post' }, epithet: { fa: 'جایی که سوگند شکست', en: 'Where the oath broke' }, x0: 2800, x1: 3700, y0: 40, y1: 360, kind: 'rest' },
    { id: 'forge-basement', name: { fa: 'زیرزمین کوره', en: 'Forge Basement' }, epithet: { fa: 'گدازه، قلب دژ است', en: 'Lava is the fortress heart' }, x0: 2800, x1: 3700, y0: 360, y1: 480, kind: 'puzzle' },
    { id: 'ember-works', name: { fa: 'کارگاه اخگر', en: 'Ember Works' }, epithet: { fa: 'کوره هنوز کسی را می‌خواهد', en: 'The forge still wants someone' }, x0: 3700, x1: 4580, kind: 'heavy' },
    { id: 'inner-keep', name: { fa: 'دژ درونی', en: 'Inner Keep' }, epithet: { fa: 'نگهبان خاکستر اینجاست', en: 'The Ashen Warden waits' }, x0: 4580, x1: 5600, kind: 'boss' },
  ],
  shortcuts: [
    { id: 'ashen-door', name: { fa: 'درِ کوره', en: 'Forge Door' }, nearX: 350, farX: 4580, nearY: GY, farY: GY, kind: 'locked-door' },
  ],
  destructibles: [
    { id: 'ashen-crate-1', kind: 'crate', x: 760, y: GY, w: 38, h: 38, loot: 'item:firebomb', name: { fa: 'صندوق مهمات', en: 'Munitions Crate' } },
    { id: 'ashen-crate-2', kind: 'crate', x: 1500, y: 430, w: 38, h: 38, loot: 'souls:130', name: { fa: 'صندوق خاکستر', en: 'Ash Crate' } },
    { id: 'ashen-wall-1', kind: 'wall', x: 3120, y: 438, w: 26, h: 110, loot: 'item:soul_shard', bonusSouls: 160, name: { fa: 'دیوار ترک‌خوردهٔ کوره', en: 'Cracked Forge Wall' } },
    { id: 'ashen-crate-3', kind: 'crate', x: 3980, y: 334, w: 38, h: 38, loot: 'souls:190', name: { fa: 'صندوق اخگر', en: 'Ember Crate' } },
  ],
  backtracks: [
    { id: 'ashen-seal-cache', kind: 'seal', x: 700, y: 208, reward: 'item:pale_iron', bonusSouls: 240, barrier: { dx: -40, w: 20, h: 130 }, name: { fa: 'گنجینهٔ مهرشدهٔ کوره', en: 'Sealed Forge Cache' } },
    { id: 'ashen-dash-cache', kind: 'dash', x: 4235, y: 206, reward: 'souls:550', barrier: { dx: -40, w: 20, h: 130 }, name: { fa: 'گنجینهٔ شکاف اخگر', en: 'Ember Rift Cache' } },
    { id: 'ashen-lava-cache', kind: 'dash', x: 1860, y: 430, reward: 'souls:480', barrier: { dx: -40, w: 20, h: 120 }, name: { fa: 'گنجینهٔ گدازه', en: 'Lava Cache' } },
  ],
  buildings: [
    { id: 'forge', kind: 'iron-forge', x0: 3096, x1: 3564,
      floors: [318, 226], roofY: 150 },
  ],
  stairs: [
    { x: 3020, y: 318, w: 100, topY: 226, dir: 1 },   // forge stair ledge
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

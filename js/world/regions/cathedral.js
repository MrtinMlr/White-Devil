// Region 2 — Hollow Cathedral (v8 redesign). Identity: VERTICAL.
// Narthex balconies, a bell-tower climb, a crypt basement under the
// loft, and the Three Bells puzzle: ring the tower bell, the crypt
// bell and the choir bell to lift the portcullis before the throne.
// Choir lock-in combo, Captain mini-boss, pillared bishop arena with
// balconies. Width/shrine-x/ids preserved (registry).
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
    // A. Narthex (quiet): balconies over the entry hall
    G(0, GY, 900), L(340, 256, 170), L(600, 206, 150), L(820, 160, 120),
    // B. Nave: dipped floor, pillar walls, high balcony route
    G(900, 334, 500), G(1400, GY, 560), L(1050, 248, 180), L(1360, 202, 160),
    L(1620, 244, 170), L(1880, 198, 140),
    // C. Bell tower (climb): floors 226 / 150 / 82 inside a stone shell
    G(1960, GY, 840), S(2380, 226, 300, 14), L(2280, 268, 110),
    S(2380, 150, 220, 14), L(2620, 188, 110), S(2440, 82, 240, 14),
    L(2560, 116, 110),
    // D. Bell loft + crypt basement (hole 3060-3200, elevator back up)
    S(2800, GY, 260, 16), S(3060, GY, 140, 16), S(3200, GY, 260, 16), S(3570, GY, 50, 16), L(3080, 368, 84), L(3120, 404, 84),
    G(2920, 438, 700), L(3100, 244, 170), L(3380, 200, 150),
    // E. Sealed choir: raised floor, balcony bell, captain's ground
    ...cliff(3620, 302, 860), L(3800, 238, 180), L(4080, 196, 160),
    L(4280, 246, 150),
    // F. Bishop throne arena: pillars + balconies, seal gate east
    G(4480, GY, 720), L(4700, 244, 150), L(4920, 200, 150),
  ],
  walls: [
    { x: 1180, y: 190, w: 26, h: 144, role: 'pillar' },           // nave pillar
    { x: 1560, y: 174, w: 26, h: 144, role: 'pillar' },           // nave pillar
    { x: 2356, y: 82, w: 24, h: 160, role: 'lintel' },            // tower west (door below)
    { x: 2680, y: 82, w: 24, h: 160, role: 'lintel' },            // tower east
    { x: 2920, y: 318, w: 24, h: 120 },           // crypt west
    { x: 3596, y: 318, w: 24, h: 120 },           // crypt east
    { x: 4760, y: 206, w: 24, h: 112, role: 'pillar' },           // arena pillar
    { x: 4980, y: 206, w: 24, h: 112, role: 'pillar' },           // arena pillar
  ],
  enemies: [
    { type: 'acolyte', x: 1250, y: 294 },                          // nave floor dip
    { type: 'cultist', x: 1700, y: GY - 40 },
    { type: 'acolyte', x: 1440, y: 162 },                          // balcony caster
    { type: 'shieldbearer', x: 2200, y: GY - 44, elite: true, patrol: [2040, 2320] },
    { type: 'husk', x: 2520, y: 186 },                             // tower mid floor
    { type: 'wraith', x: 3300, y: 180, elite: true },              // loft (elite)
    { type: 'husk', x: 3260, y: 398, patrol: [3120, 3480] },       // crypt
    { type: 'cultist', x: 3440, y: 398 },                          // crypt caster
    { type: 'acolyte', x: 4660, y: GY - 40 },                      // throne approach
    { type: 'husk', x: 1050, y: 294, patrol: [940, 1180] },    // narthex patrol
    { type: 'acolyte', x: 3900, y: 262, patrol: [3760, 4040] }, // choir patrol
  ],
  shrines: [240, 2860, 4620],
  npcs: [{ id: 'confessor', x: 480, y: GY }, { id: 'pilgrim', x: 1500, y: GY },
    { id: 'bell-ringer', x: 2950, y: GY }, { id: 'confessor', x: 4560, y: GY }],
  pickups: [
    { id: 'cathedral-souls-1', kind: 'souls', x: 675, y: 184 },
    { id: 'cathedral-flask-1', kind: 'flask', x: 1440, y: 180 },
    { id: 'cathedral-souls-2', kind: 'souls', x: 3185, y: 222 },
    { id: 'cathedral-seal', kind: 'key', x: 4160, y: 174 },
    { id: 'cathedral-souls-3', kind: 'souls', x: 3460, y: 416 },
  ],
  traps: [ // slow liturgical rhythm: long warn, long burn
    { kind: 'holy-flame', x: 1640, y: GY, w: 70, period: 4.2, activeDur: 1.6, warnDur: 0.8 },
    { kind: 'spikes', x: 3680, y: 302, w: 80, period: 3.8, offset: 1.2, activeDur: 1.4, warnDur: 0.7 },
    { kind: 'blade', x: 4340, y: 302, w: 60, period: 3.4, offset: 0.5, activeDur: 1.2, warnDur: 0.6 },
    { kind: 'holy-flame', x: 4820, y: GY, w: 64, period: 4.0, offset: 2.0, activeDur: 1.5, warnDur: 0.8 },
  ],
  movers: [
    { kind: 'pingpong', x: 880, y: 262, w: 92, dx: 70, dy: -40, period: 4.4 },
    { kind: 'elevator', x: 3480, y: 424, w: 84, dx: 0, dy: -106, period: 4.0, pause: 1.4 },
    { kind: 'activated', activatedBy: 'cathedral-bell-choir', x: 4360, y: 296, w: 84, dx: 0, dy: -92, period: 3.6 },
  ],
  mechanisms: [ // the Three Bells: all three lift the throne portcullis
    { id: 'cathedral-bell-tower', kind: 'bell', group: 'cathedral-bells',
      x: 2560, y: 82, name: { fa: 'زنگ برج', en: 'Tower Bell' },
      hint: { fa: 'دو زنگ دیگر مانده', en: 'two bells remain' },
      releaseName: { fa: 'هر سه زنگ نواختند — درگاه باز شد', en: 'ALL THREE BELLS TOLL — THE PORTCULLIS LIFTS' },
      barrier: { x: 4480, y: 128, w: 24, h: 190 } },
    { id: 'cathedral-bell-crypt', kind: 'bell', group: 'cathedral-bells',
      x: 3380, y: 438, name: { fa: 'زنگ سرداب', en: 'Crypt Bell' },
      hint: { fa: 'زنگ‌ها را کامل کن', en: 'complete the bells' },
      releaseName: { fa: 'هر سه زنگ نواختند — درگاه باز شد', en: 'ALL THREE BELLS TOLL — THE PORTCULLIS LIFTS' },
      barrier: { x: 4480, y: 128, w: 24, h: 190 } },
    { id: 'cathedral-bell-choir', kind: 'bell', group: 'cathedral-bells',
      x: 4160, y: 196, name: { fa: 'زنگ محراب', en: 'Choir Bell' },
      hint: { fa: 'زنگ‌ها را کامل کن', en: 'complete the bells' },
      releaseName: { fa: 'هر سه زنگ نواختند — درگاه باز شد', en: 'ALL THREE BELLS TOLL — THE PORTCULLIS LIFTS' },
      barrier: { x: 4480, y: 128, w: 24, h: 190 } },
  ],
  encounters: [
    { id: 'cathedral-nave-choir',
      name: { fa: 'سرودخوانان بیدار شدند', en: 'THE CHOIR WAKES' },
      x0: 1080, x1: 1900, lock: [1060, 1920], lockY: 334,
      waves: [[{ type: 'acolyte', x: 1800, y: GY - 40 },
               { type: 'husk', x: 1120, y: 294 }],
              [{ type: 'cultist', x: 1705, y: 204 }]],
      reward: 'souls:260' },
    { id: 'cathedral-crypt-ambush', setpiece: true,
      name: { fa: 'مرده‌های سرداب', en: 'THE CRYPT DEAD' },
      x0: 3000, x1: 3560, y0: 350, y1: 480,
      waves: [[{ type: 'husk', x: 3100, y: 398 },
               { type: 'husk', x: 3420, y: 398 }]],
      reward: 'item:holy_blood_flask', bonusSouls: 150 },
    { id: 'cathedral-choir-combo',
      name: { fa: 'سپر و سرود', en: 'SHIELD AND HYMN' },
      x0: 3720, x1: 4100, lock: [3700, 4120], lockY: 302,
      waves: [[{ type: 'shieldbearer', x: 3980, y: 258 },
               { type: 'cultist', x: 3890, y: 198 }],
              [{ type: 'acolyte', x: 4080, y: 156 }]],
      reward: 'souls:380' },
  ],
  miniboss: {
    id: 'cathedral-choir-captain', type: 'shieldbearer', x: 4300, y: 258,
    hp: 420, poise: 14, souls: 800, arena: [4160, 4460], lockY: 302,
    name: { fa: 'فرماندهٔ محراب مهرشده', en: 'CAPTAIN OF THE SEALED CHOIR' },
    sub: { fa: 'سرود، نیمه‌کاره مانده', en: 'The hymn left unfinished' },
    adds: [{ type: 'acolyte', x: 4360, y: 206 }],
    reward: 'item:cleansing_salt', bonusSouls: 300,
  },
  secrets: [
    { id: 'cathedral:600', x: 600, y: 144, w: 150, h: 62, reward: 'relic:golden_rosary',
      clue: { x: 480, y: GY, text: { fa: 'اعتراف‌گیر به بالا نگاه می‌کند…', en: 'The confessor gazes upward…' } } },
    { id: 'cathedral:3280', x: 2440, y: 20, w: 160, h: 62, reward: 'souls:350',
      clue: { x: 2560, y: 150, text: { fa: 'بالای زنگ، چیزی می‌درخشد…', en: 'Above the bell, something glints…' } } },
    { id: 'cathedral:crypt-cache', x: 2944, y: 372, w: 110, h: 66, reward: 'souls:320',
      clue: { x: 3200, y: 438, text: { fa: 'تابوت غربی توخالی است…', en: 'The west coffin is hollow…' } } },
  ],
  rooms: [
    { id: 'narthex', name: { fa: 'رواق ورودی', en: 'Narthex' }, x0: 0, x1: 900, y0: 80, y1: 420, kind: 'quiet', purpose: 'quiet entry: confessor, balconies', connections: ['nave'] },
    { id: 'nave', name: { fa: 'شبستان', en: 'Nave' }, x0: 900, x1: 1960, y0: 80, y1: 420, kind: 'fight', purpose: 'first cathedral fights between pillars', connections: ['narthex', 'bell-tower'] },
    { id: 'bell-tower', name: { fa: 'برج زنگ', en: 'Bell Tower' }, x0: 1960, x1: 2800, y0: 0, y1: 420, kind: 'explore', purpose: 'vertical climb to the tower bell', connections: ['nave', 'bell-loft'] },
    { id: 'bell-loft', name: { fa: 'طاق زنگ', en: 'Bell Loft' }, x0: 2800, x1: 3620, y0: 80, y1: 360, kind: 'rest', purpose: 'rest: shrine and bell-ringer above the crypt', connections: ['bell-tower', 'crypt', 'sealed-choir'] },
    { id: 'crypt', name: { fa: 'سرداب', en: 'The Crypt' }, x0: 2800, x1: 3620, y0: 360, y1: 480, kind: 'puzzle', purpose: 'puzzle: crypt bell and coffin cache', connections: ['bell-loft'] },
    { id: 'sealed-choir', name: { fa: 'محراب مهرشده', en: 'Sealed Choir' }, x0: 3620, x1: 4480, y0: 80, y1: 420, kind: 'heavy', purpose: 'heavy lock-in on the choir strata', connections: ['bell-loft', 'bishop-throne'] },
    { id: 'bishop-throne', name: { fa: 'تخت اسقف', en: "Bishop's Throne" }, x0: 4480, x1: 5200, y0: 80, y1: 420, kind: 'boss', purpose: 'boss arena and seal gate', connections: ['sealed-choir'] },
  ],
  gate: { id: 'cathedral-seal-gate', x: 4920, y: GY, kind: 'seal' },
  sealedGates: [
    { id: 'cathedral-seal-gate', x: 4920, y: GY, kind: 'seal' },
    { id: 'cathedral-choir-seal', x: 4050, y: 302, kind: 'seal', reward: 'souls:350' },
  ],
  mainBoss: { id: 'pale-bishop', x: 4860, arena: [4720, 5040] },
  exit: { x: 5060, to: 'crimson' },
  landmarks: [
    { kind: 'bell-tower', x: 700, y: GY }, { kind: 'rose-window', x: 1500, y: GY },
    { kind: 'organ', x: 3200, y: GY }, { kind: 'altar', x: 4850, y: GY },
  ],
  decor: [
    { kind: 'pillar', x: 140, y: GY }, { kind: 'candle', x: 240, y: GY },
    { kind: 'statue', x: 760, y: GY }, { kind: 'banner', x: 1050, y: 334 },
    { kind: 'candle', x: 1440, y: 202 }, { kind: 'pillar', x: 1900, y: GY },
    { kind: 'statue', x: 2560, y: 82 }, { kind: 'chain', x: 2560, y: 82 },
    { kind: 'candle', x: 2860, y: GY }, { kind: 'chain', x: 3380, y: 438 },
    { kind: 'bone', x: 3300, y: 438 }, { kind: 'banner', x: 3800, y: 302 },
    { kind: 'chain', x: 4160, y: 196 }, { kind: 'candle', x: 4620, y: GY },
    { kind: 'statue', x: 5100, y: GY },
  ],
  zones: [
    { id: 'narthex', name: { fa: 'رواق ورودی', en: 'Narthex' }, epithet: { fa: 'شمع‌ها بی‌صاحب روشن‌اند', en: 'Candles burn for no one' }, x0: 0, x1: 900, kind: 'quiet' },
    { id: 'nave', name: { fa: 'شبستان', en: 'The Nave' }, epithet: { fa: 'دعاها در سقف گیر کرده‌اند', en: 'Prayers stuck in the vault' }, x0: 900, x1: 1960, kind: 'fight' },
    { id: 'rose-aisle', name: { fa: 'راهروی گل‌سرخ', en: 'Rose Aisle' }, epithet: { fa: 'نور از شیشهٔ خون می‌گذرد', en: 'Light through blood glass' }, x0: 1960, x1: 2380, kind: 'explore' },
    { id: 'bell-tower', name: { fa: 'برج زنگ', en: 'Bell Tower' }, epithet: { fa: 'هر زنگ، یک اعتراف', en: 'Every bell, a confession' }, x0: 2380, x1: 2800, kind: 'explore' },
    { id: 'bell-loft', name: { fa: 'طاق زنگ', en: 'Bell Loft' }, epithet: { fa: 'زنگ‌زن هنوز منتظر است', en: 'The ringer still waits' }, x0: 2800, x1: 3620, y0: 60, y1: 360, kind: 'rest' },
    { id: 'crypt', name: { fa: 'سرداب', en: 'The Crypt' }, epithet: { fa: 'مرده‌ها دعا نمی‌خوانند', en: 'The dead do not pray' }, x0: 2800, x1: 3620, y0: 360, y1: 480, kind: 'puzzle' },
    { id: 'sealed-choir', name: { fa: 'محراب مهرشده', en: 'Sealed Choir' }, epithet: { fa: 'سرود، نیمه‌کاره مانده', en: 'The hymn left unfinished' }, x0: 3620, x1: 4480, kind: 'heavy' },
    { id: 'bishop-throne', name: { fa: 'تخت اسقف', en: "Bishop's Throne" }, epithet: { fa: 'زنگِ بی‌مؤمن اینجاست', en: 'The faithless bell waits' }, x0: 4480, x1: 5200, kind: 'boss' },
  ],
  shortcuts: [
    { id: 'cathedral-door', name: { fa: 'درِ محراب', en: 'Choir Door' }, nearX: 360, farX: 4180, nearY: GY, farY: 302, kind: 'locked-door' },
  ],
  destructibles: [
    { id: 'cathedral-crate-1', kind: 'crate', x: 720, y: GY, w: 38, h: 38, loot: 'souls:90', name: { fa: 'صندوق نذری', en: 'Offering Crate' } },
    { id: 'cathedral-crate-2', kind: 'crate', x: 1980, y: GY, w: 38, h: 38, loot: 'item:cleansing_salt', name: { fa: 'صندوق نمک مقدس', en: 'Holy Salt Crate' } },
    { id: 'cathedral-wall-1', kind: 'wall', x: 3080, y: 438, w: 26, h: 110, loot: 'item:soul_shard', bonusSouls: 120, name: { fa: 'دیوار ترک‌خوردهٔ سرداب', en: 'Cracked Crypt Wall' } },
    { id: 'cathedral-crate-3', kind: 'crate', x: 3840, y: 302, w: 38, h: 38, loot: 'souls:140', name: { fa: 'صندوق سرودخوانان', en: 'Choir Crate' } },
    { id: 'cathedral-crate-4', kind: 'crate', x: 2560, y: 150, w: 38, h: 38, loot: 'souls:160', name: { fa: 'صندوق برج', en: 'Tower Crate' } },
  ],
  backtracks: [
    { id: 'cathedral-seal-cache', kind: 'seal', x: 1500, y: 202, reward: 'souls:400', barrier: { dx: -40, w: 20, h: 130 }, name: { fa: 'گنجینهٔ مهرشدهٔ کلیسا', en: 'Sealed Cathedral Cache' } },
    { id: 'cathedral-dash-cache', kind: 'dash', x: 690, y: 206, reward: 'item:holy_blood_flask', bonusSouls: 250, barrier: { dx: -40, w: 20, h: 130 }, name: { fa: 'گنجینهٔ شکاف سایه', en: 'Shadow Rift Cache' } },
    { id: 'cathedral-crypt-cache', kind: 'seal', x: 3540, y: 438, reward: 'souls:500', barrier: { dx: -40, w: 20, h: 120 }, name: { fa: 'گنجینهٔ سرداب', en: 'Crypt Cache' } },
  ],
  buildings: [
    { id: 'bell-tower', kind: 'stone-tower', x0: 2356, x1: 2704,
      floors: [226, 150], roofY: 82 },
    { id: 'crypt', kind: 'stone-crypt', x0: 2920, x1: 3620,
      floors: [438], roofY: 318 },
  ],
  stairs: [
    { x: 2280, y: 318, w: 100, topY: 226, dir: 1 },   // tower stair ledge
    { x: 3080, y: 438, w: 120, topY: 318, dir: -1 },  // crypt ledges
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

// Region 5 — The Abyss (v8 redesign). Identity: FLOATING — isles at
// staggered heights, rune-activated movers, an under-isle secret
// level, a mirror set piece, the Mirror Self mini-boss, and a
// contracting-geometry throne arena. Fewest pickups/NPCs, most
// movers: the emptiest, strangest region. Ids/width/shrines preserved.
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
  id: 'abyss',
  name: { fa: 'مغاک', en: 'The Abyss' },
  subtitle: { fa: 'زیرِ همهٔ پایان‌ها', en: 'Beneath Every Ending' },
  palette: {
    sky: ['#050308', '#0d0716', '#170d26', '#221238', '#2e1a4a'],
    far: '#1d1233', mid: '#2a1a47', near: '#170d29', ground: '#140b21',
    accent: '#a678ff', fog: 'rgba(120,90,190,0.28)', particle: '#c4a6ff',
  },
  music: { root: 116.54, mode: 'locrian', tempo: 48 }, // Bb2
  width: 6000,
  spawn: { x: 170, y: GY - 42 },
  plats: [
    // A. Void Shore (quiet): first staggered isles
    G(0, GY, 840), L(320, 258, 150), L(560, 210, 140),
    ...cliff(960, 302, 340), L(1120, 244, 160),
    // B. Rift Fields: activated mover over the widest cut
    G(1300, 438, 260), L(1380, 380, 100), G(1560, 334, 400), L(1620, 268, 150), ...cliff(2080, 286, 520),
    L(2200, 224, 150), L(2420, 182, 130),
    // C. Mirror Depths: arena isle + balcony
    G(2720, GY, 820), L(2880, 246, 170), L(3160, 200, 150),
    // D. Black Sun Road: under-isle level (430) below the road
    ...cliff(3660, 302, 500), ...cliff(4280, 302, 80), L(3820, 240, 160), L(4080, 198, 140),
    G(3720, 438, 560), G(4000, 438, 280), L(3900, 380, 100),
    // E. Throne Approach: mirror-self clearing
    G(4360, 438, 200), G(4560, GY, 680), L(4620, 248, 160), L(4880, 204, 140),
    // F. Sovereign Throne: arena isles, seal gate east
    G(5140, GY, 860), L(5340, 252, 170), L(5620, 204, 150),
  ],
  walls: [
    { x: 3720, y: 318, w: 24, h: 120 },           // under-isle west
    { x: 4256, y: 318, w: 24, h: 120 },           // under-isle east
    { x: 5380, y: 228, w: 22, h: 90, role: 'pillar' },            // throne pillar
  ],
  enemies: [
    { type: 'shade', x: 720, y: 200 },
    { type: 'wraith', x: 1300, y: 190 },
    { type: 'shade', x: 2250, y: 246 },
    { type: 'acolyte', x: 2485, y: 142 },                          // high balcony
    { type: 'shade', x: 3200, y: 200, elite: true },
    { type: 'brute', x: 3800, y: 252, elite: true, patrol: [3680, 3920] },
    { type: 'wraith', x: 3980, y: 170 },
    { type: 'shade', x: 4020, y: 360 },                            // under-isle shade
    { type: 'acolyte', x: 4950, y: 164 },
    { type: 'brute', x: 5100, y: GY - 50, elite: true, patrol: [4980, 5200] },
    { type: 'wraith', x: 1650, y: 190, patrol: [1520, 1820] },     // rift patrol
  ],
  shrines: [240, 2780, 5240],
  npcs: [{ id: 'mirror-self', x: 460, y: GY }, { id: 'nameless-pilgrim', x: 2720, y: GY },
    { id: 'mirror-self', x: 5300, y: GY }],
  pickups: [
    { id: 'abyss-shard-1', kind: 'shard', x: 630, y: 188 },
    { id: 'abyss-souls-1', kind: 'souls', x: 2485, y: 160 },
    { id: 'abyss-flask-1', kind: 'flask', x: 4150, y: 176 },
    { id: 'abyss-souls-2', kind: 'souls', x: 5425, y: 230 },
  ],
  traps: [ // sparse but wide: the void itself is the trap
    { kind: 'void-spikes', x: 1020, y: 302, w: 90, period: 3.0, activeDur: 1.1, warnDur: 0.5 },
    { kind: 'void-rift', x: 3820, y: 302, w: 80, period: 3.4, offset: 1.0, activeDur: 1.2, warnDur: 0.6 },
    { kind: 'void-spikes', x: 4620, y: GY, w: 90, period: 2.8, offset: 0.4, activeDur: 1.0, warnDur: 0.5 },
  ],
  movers: [
    { kind: 'activated', activatedBy: 'abyss-rune-shore', x: 1300, y: 296, w: 92, dx: 110, dy: -24, period: 3.6 },
    { kind: 'falling', x: 1960, y: 282, w: 92, period: 3.0 },
    { kind: 'pingpong', x: 2600, y: 286, w: 92, dx: 60, dy: -40, period: 3.8 },
    { kind: 'elevator', x: 4180, y: 424, w: 84, dx: 0, dy: -122, period: 4.2, pause: 1.3 },
    { kind: 'activated', activatedBy: 'abyss-rune-road', x: 4360, y: 296, w: 92, dx: 110, dy: -20, period: 3.6 },
    { kind: 'falling', x: 5020, y: 272, w: 92, period: 3.0 },
  ],
  mechanisms: [
    { id: 'abyss-rune-shore', kind: 'rune', x: 1280, y: 302,
      name: { fa: 'رون ساحل مغاک', en: 'Void Shore Rune' },
      releaseName: { fa: 'جزیره‌ای بیدار شد', en: 'AN ISLE WAKES' } },
    { id: 'abyss-rune-road', kind: 'rune', x: 4280, y: 302,
      name: { fa: 'رون راه خورشید سیاه', en: 'Black Sun Rune' },
      releaseName: { fa: 'جزیره‌ای بیدار شد', en: 'AN ISLE WAKES' } },
    { id: 'abyss-rune-throne', kind: 'rune', x: 5420, y: 252,
      name: { fa: 'رون تخت', en: 'Throne Rune' },
      releaseName: { fa: 'پلی از هیچ ساخته شد', en: 'A BRIDGE FROM NOTHING' },
      bridge: { x: 5480, y: 160, w: 200, h: 12, oneway: true } },
  ],
  encounters: [
    { id: 'abyss-mirror-setpiece', setpiece: true,
      name: { fa: 'آینه، تو را صدا می‌زند', en: 'THE MIRROR CALLS YOU' },
      sub: { fa: 'خودت را آنجا می‌بینی', en: 'You see yourself there' },
      x0: 2860, x1: 3480, lock: [2840, 3500], lockY: GY,
      waves: [[{ type: 'shade', x: 3400, y: 200 }],
              [{ type: 'shade', x: 2960, y: 200 },
               { type: 'shade', x: 3300, y: 180 }]],
      reward: 'souls:400' },
    { id: 'abyss-under-isle',
      name: { fa: 'زیرِ جزیره', en: 'BENEATH THE ISLE' },
      x0: 3760, x1: 4240, y0: 350, y1: 480,
      waves: [[{ type: 'shade', x: 4180, y: 360 },
               { type: 'husk', x: 3840, y: 398 }]],
      reward: 'item:grave_salt', bonusSouls: 200 },
    { id: 'abyss-throne-approach',
      name: { fa: 'آستانهٔ تخت', en: 'THRONE APPROACH' },
      x0: 4560, x1: 5140,
      waves: [[{ type: 'acolyte', x: 4690, y: 208 },
               { type: 'shade', x: 5000, y: 190 }]],
      reward: 'souls:460' },
  ],
  miniboss: {
    id: 'abyss-mirror-self', type: 'shade', x: 4860, y: 190,
    hp: 520, poise: 12, souls: 1100, arena: [4700, 5060], lockY: GY,
    name: { fa: 'خودِ آینه‌ای', en: 'THE MIRROR SELF' },
    sub: { fa: 'هر قدم، انتخابی بی‌بازگشت', en: 'Every step, a choice unreturned' },
    adds: [{ type: 'shade', x: 4780, y: 210 }],
    reward: 'item:soul_shard', bonusSouls: 400,
  },
  secrets: [
    { id: 'abyss:1380', x: 2420, y: 120, w: 150, h: 62, reward: 'relic:void_heart',
      clue: { x: 2485, y: 286, text: { fa: 'سایه‌ها بالا را نشان می‌دهند…', en: 'Shadows point upward…' } } },
    { id: 'abyss:4800', x: 5480, y: 98, w: 200, h: 62, reward: 'souls:500',
      clue: { x: 5420, y: 318, text: { fa: 'رون تخت، پل را می‌سازد…', en: 'The throne rune builds the bridge…' } } },
    { id: 'abyss:under-cache', x: 3744, y: 372, w: 110, h: 66, reward: 'souls:420',
      clue: { x: 4000, y: 438, text: { fa: 'زیر جزیره، دیوار ترک دارد…', en: 'Beneath the isle, a cracked wall…' } } },
  ],
  rooms: [
    { id: 'void-shore', name: { fa: 'ساحل مغاک', en: 'Void Shore' }, x0: 0, x1: 1500, y0: 60, y1: 420, kind: 'quiet', purpose: 'quiet entry: mirror-self, first isles', connections: ['rift-fields'] },
    { id: 'rift-fields', name: { fa: 'میدان‌های شکاف', en: 'Rift Fields' }, x0: 1500, x1: 2720, y0: 60, y1: 420, kind: 'explore', purpose: 'floating isle platforming, rune wakes isles', connections: ['void-shore', 'mirror-depths'] },
    { id: 'mirror-depths', name: { fa: 'ژرفای آینه', en: 'Mirror Depths' }, x0: 2720, x1: 3660, y0: 60, y1: 420, kind: 'heavy', purpose: 'heavy mirror fights on the strata', connections: ['rift-fields', 'black-sun-road'] },
    { id: 'black-sun-road', name: { fa: 'راه خورشید سیاه', en: 'Black Sun Road' }, x0: 3660, x1: 4480, y0: 60, y1: 360, kind: 'explore', purpose: 'explore: shrine road under the black sun', connections: ['mirror-depths', 'under-isle', 'throne-approach'] },
    { id: 'under-isle', name: { fa: 'زیر جزیره', en: 'Beneath the Isle' }, x0: 3660, x1: 4480, y0: 360, y1: 480, kind: 'risk', purpose: 'risk/reward route beneath the isles', connections: ['black-sun-road'] },
    { id: 'throne-approach', name: { fa: 'آستانهٔ تخت', en: 'Throne Approach' }, x0: 4480, x1: 5240, y0: 60, y1: 420, kind: 'heavy', purpose: 'heavy approach and mini-boss', connections: ['black-sun-road', 'sovereign-throne'] },
    { id: 'sovereign-throne', name: { fa: 'تخت فرمانروا', en: "Sovereign's Throne" }, x0: 5240, x1: 6000, y0: 40, y1: 420, kind: 'boss', purpose: 'boss arena and throne gate', connections: ['throne-approach'] },
  ],
  gate: { id: 'abyss-throne-gate', x: 5700, y: GY, kind: 'boss', boss: 'abyss-sovereign' },
  sealedGates: [
    { id: 'abyss-void-seal', x: 3500, y: GY, kind: 'seal', reward: 'item:soul_shard' },
  ],
  mainBoss: { id: 'abyss-sovereign', x: 5560, arena: [5400, 5740] },
  exit: { x: 5890, to: 'ending' },
  landmarks: [
    { kind: 'void-rift', x: 1500, y: GY }, { kind: 'floating-isle', x: 3000, y: GY },
    { kind: 'black-sun', x: 4700, y: GY }, { kind: 'throne', x: 5620, y: GY },
  ],
  decor: [
    { kind: 'crystal', x: 120, y: GY }, { kind: 'bone', x: 780, y: GY },
    { kind: 'chain', x: 1280, y: 302 }, { kind: 'crystal', x: 1900, y: 334 },
    { kind: 'candle', x: 2780, y: GY }, { kind: 'statue', x: 3460, y: GY },
    { kind: 'crystal', x: 3880, y: 302 }, { kind: 'bone', x: 4100, y: 438 },
    { kind: 'chain', x: 4280, y: 302 }, { kind: 'candle', x: 5240, y: GY },
    { kind: 'chain', x: 5420, y: 252 }, { kind: 'crystal', x: 5820, y: GY },
  ],
  zones: [
    { id: 'void-shore', name: { fa: 'ساحل مغاک', en: 'Void Shore' }, epithet: { fa: 'نور، فقط خاطره است', en: 'Light is only a memory' }, x0: 0, x1: 1500, kind: 'quiet' },
    { id: 'rift-fields', name: { fa: 'میدان‌های شکاف', en: 'Rift Fields' }, epithet: { fa: 'زمین، از خودش جدا شده', en: 'The ground, torn from itself' }, x0: 1500, x1: 2720, kind: 'explore' },
    { id: 'mirror-depths', name: { fa: 'ژرفای آینه', en: 'Mirror Depths' }, epithet: { fa: 'خودت را آنجا می‌بینی', en: 'You see yourself there' }, x0: 2720, x1: 3660, kind: 'heavy' },
    { id: 'black-sun-road', name: { fa: 'راه خورشید سیاه', en: 'Black Sun Road' }, epithet: { fa: 'سایه‌ها برعکس می‌افتند', en: 'Shadows fall the wrong way' }, x0: 3660, x1: 4480, y0: 40, y1: 360, kind: 'explore' },
    { id: 'under-isle', name: { fa: 'زیر جزیره', en: 'Beneath the Isle' }, epithet: { fa: 'هرچه افتاد، اینجاست', en: 'Whatever fell, is here' }, x0: 3660, x1: 4480, y0: 360, y1: 480, kind: 'risk' },
    { id: 'throne-approach', name: { fa: 'آستانهٔ تخت', en: 'Throne Approach' }, epithet: { fa: 'هر قدم، انتخابی بی‌بازگشت', en: 'Every step, a choice unreturned' }, x0: 4480, x1: 5240, kind: 'heavy' },
    { id: 'sovereign-throne', name: { fa: 'تخت فرمانروا', en: "Sovereign's Throne" }, epithet: { fa: 'تاجِ زیرِ همهٔ پایان‌ها', en: 'Crown Beneath Every Ending' }, x0: 5240, x1: 6000, kind: 'boss' },
  ],
  shortcuts: [
    { id: 'abyss-door', name: { fa: 'درِ مغاک', en: 'Void Door' }, nearX: 340, farX: 5180, nearY: GY, farY: GY, kind: 'locked-door' },
  ],
  destructibles: [
    { id: 'abyss-crate-1', kind: 'crate', x: 700, y: GY, w: 38, h: 38, loot: 'souls:160', name: { fa: 'صندوق استخوان', en: 'Bone Crate' } },
    { id: 'abyss-wall-1', kind: 'wall', x: 3880, y: 438, w: 26, h: 110, loot: 'item:soul_shard', bonusSouls: 200, name: { fa: 'دیوار ترک‌خوردهٔ مغاک', en: 'Cracked Void Wall' } },
    { id: 'abyss-crate-2', kind: 'crate', x: 3900, y: 302, w: 38, h: 38, loot: 'item:soul_shard', name: { fa: 'صندوق روح', en: 'Soul Crate' } },
    { id: 'abyss-crate-3', kind: 'crate', x: 4660, y: GY, w: 38, h: 38, loot: 'souls:240', name: { fa: 'صندوق تخت', en: 'Throne Crate' } },
  ],
  backtracks: [
    { id: 'abyss-seal-cache', kind: 'seal', x: 640, y: 210, reward: 'item:grave_salt', bonusSouls: 300, barrier: { dx: -40, w: 20, h: 130 }, name: { fa: 'گنجینهٔ مهرشدهٔ مغاک', en: 'Sealed Void Cache' } },
    { id: 'abyss-dash-cache', kind: 'dash', x: 5695, y: 204, reward: 'souls:700', barrier: { dx: -40, w: 20, h: 130 }, name: { fa: 'گنجینهٔ شکاف تخت', en: 'Throne Rift Cache' } },
  ],
  buildings: [
    { id: 'under-isle', kind: 'void-isle', x0: 3720, x1: 4280,
      floors: [438], roofY: 302 },
  ],
  stairs: [
    { x: 3900, y: 438, w: 100, topY: 302, dir: -1 },  // under-isle ledge
  ],
  story: {
    intro: {
      fa: 'اینجا نور، خاطره است. هر قدم، انتخابی است که پس نمی‌گیری.',
      en: 'Here, light is only a memory. Every step is a choice you cannot take back.',
    },
    outro: {
      fa: 'فرمانروای مغاک افتاد. حالا فقط تو مانده‌ای و آنچه انتخاب کردی.',
      en: 'The Sovereign of the Abyss has fallen. Now only you remain, and what you chose.',
    },
  },
};

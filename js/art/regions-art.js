// Region art v6.1 — bespoke baked tilesets + parallax per region.
// Each region bakes once on first entry (1280px tiling layers + tile atlas),
// so per-frame cost is a few drawImage calls and 60fps is preserved.
import { PAL, makeRnd, hashN, px, dither, poly, linePx, cluster, glowDither, mkCanvas } from './pixel.js';
import { bakeBackground, drawGroundSegment, deadTree, fogStrip } from './background.js';

export const REGION_ART = {
  frostfall: { tileset: 'snow-rock + timber supports', landmark: 'snow peaks, dead tree, shrine' },
  cathedral: { tileset: 'blue marble checker + gold grout', landmark: 'rose window, pillars, candles' },
  crimson: { tileset: 'root soil + red moss', landmark: 'twisted trees, red moon, spores' },
  ashen: { tileset: 'basalt + riveted iron plates', landmark: 'battlements, banners, lava cracks' },
  abyss: { tileset: 'obsidian + glowing runes', landmark: 'floating rocks, void, black sun' },
};
const BW = 1280, BH = 360, cache = new Map();
const R = (g, x, y, w, h, c) => px(g, x, y, w, h, c);

function skyLayer(pal, id) {
  const [c, g] = mkCanvas(640, BH), rnd = makeRnd(id.length * 977 + 13);
  const bands = pal?.sky?.length ? pal.sky : ['#20242e', '#2c3038', '#3a3f46'];
  bands.forEach((col, i) => {
    const y = Math.floor(i * BH / bands.length), h = Math.ceil(BH / bands.length) + 2;
    R(g, 0, y, 640, h, col);
    if (i < bands.length - 1) dither(g, 0, y + h - 6, 640, 8, bands[i + 1], 3);
  });
  if (id === 'abyss' || id === 'cathedral') {
    for (let i = 0; i < 150; i++) R(g, rnd() * 640, rnd() * 210, rnd() < .12 ? 3 : 2, 2,
      rnd() < .2 ? pal.accent : '#dfe8ff');
  }
  if (id === 'crimson') { // huge red moon with crater shading
    glowDither(g, 472, 92, 96, '255,70,60', .34);
    for (let y = -54; y <= 54; y += 3) {
      const w = Math.sqrt(Math.max(0, 54 * 54 - y * y)) * 2;
      R(g, 472 - w / 2, 92 + y, w, 3, y < -18 ? '#e85a4c' : y < 22 ? '#c93a34' : '#8e2428');
    }
    [[448, 72, 18], [492, 104, 24], [462, 122, 12]].forEach(([x, y, r]) =>
      cluster(g, x, y, r, r * .55, '#7e1f26', rnd));
    dither(g, 424, 48, 96, 88, 'rgba(60,8,16,.35)', 5);
  }
  if (id === 'abyss') { // black sun: dark disc, violet corona
    glowDither(g, 468, 88, 104, '150,100,255', .42);
    for (let y = -46; y <= 46; y += 3) {
      const w = Math.sqrt(Math.max(0, 46 * 46 - y * y)) * 2;
      R(g, 468 - w / 2, 88 + y, w, 3, '#030208');
    }
    for (let i = 0; i < 44; i++) {
      const a = i / 44 * Math.PI * 2;
      R(g, 468 + Math.cos(a) * 49, 88 + Math.sin(a) * 49, 3, 3, i % 3 ? '#a678ff' : '#e2ccff');
    }
  }
  if (id === 'ashen') { // smoke columns + ember haze
    for (let i = 0; i < 12; i++) {
      const x = rnd() * 640;
      for (let y = 0; y < 190; y += 8)
        cluster(g, x + Math.sin(y * .04 + i) * 18, 190 - y, 34 + y * .22, 12,
          y > 120 ? 'rgba(70,52,48,.55)' : 'rgba(96,66,54,.5)', rnd);
    }
    glowDither(g, 500, 250, 150, '255,120,40', .18);
  }
  if (id === 'cathedral') glowDither(g, 320, 130, 190, '240,196,118', .16);
  return c;
}

function arch(g, x, y, w, h, fill, trim) {
  R(g, x, y + h * .28, w, h * .72, fill);
  for (let i = 0; i < 8; i++) {
    const t = i / 7, inset = Math.sin(t * Math.PI * .5) * w * .5;
    R(g, x + inset, y + h * .28 - i * h * .035, w - inset * 2, h * .04 + 2, fill);
  }
  if (trim) { R(g, x, y + h * .28, 3, h * .72, trim); R(g, x + w - 3, y + h * .28, 3, h * .72, trim); }
}
function roseWindow(g, x, y, r, lit, spoke) {
  glowDither(g, x, y, r * 1.9, '240,196,118', .34);
  for (let yy = -r; yy <= r; yy += 3) for (let xx = -r; xx <= r; xx += 3) {
    const d = xx * xx + yy * yy;
    if (d < r * r && d > r * r * .10) {
      const seg = Math.floor((Math.atan2(yy, xx) + Math.PI) / (Math.PI / 8));
      const ring = Math.floor(Math.sqrt(d) / (r / 3));
      const cols = [lit, '#7d92c9', '#a84a52', '#5d7a6e'];
      R(g, x + xx, y + yy, 3, 3, cols[(seg + ring * 2) % 4]); }
  }
  for (let i = 0; i < 16; i++) {
    const a = i * Math.PI / 8;
    linePx(g, x, y, x + Math.cos(a) * r, y + Math.sin(a) * r, 3, spoke);
  }
  R(g, x - 4, y - 4, 8, 8, '#ffe9a8');
}
function twistedTree(g, x, y, h, seed, bark, lit, leaf) {
  const rnd = makeRnd(seed);
  const branch = (bx, by, ang, len, w, dep) => {
    const mx = bx + Math.sin(ang) * len * .55, my = by - Math.cos(ang) * len * .55;
    const a2 = ang + (rnd() - .5) * .55;
    const ex = mx + Math.sin(a2) * len * .45, ey = my - Math.cos(a2) * len * .45;
    linePx(g, bx, by, mx, my, w, bark); linePx(g, mx, my, ex, ey, Math.max(1, w * .7), bark);
    linePx(g, bx - w * .25, by, mx - w * .2, my, Math.max(1, w * .28), lit);
    if (dep <= 0) { cluster(g, ex - 13, ey - 8, 27, 15, leaf, rnd); return; }
    branch(ex, ey, a2 - .42 - rnd() * .3, len * .68, Math.max(1, w * .64), dep - 1);
    branch(ex, ey, a2 + .38 + rnd() * .34, len * .64, Math.max(1, w * .6), dep - 1);
    if (dep > 3) branch(mx, my, a2 + (rnd() < .5 ? -.8 : .8), len * .42, Math.max(1, w * .5), dep - 2);
  };
  for (let i = -2; i <= 2; i++) linePx(g, x, y - 3, x + i * h * .12, y + 4, 5 - Math.abs(i), bark);
  branch(x, y, (rnd() - .5) * .2, h * .48, Math.max(7, h * .075), 5);
}
function fortress(g, x, y, w, h, wall, dark, lit, accent, seed) {
  const rnd = makeRnd(seed);
  R(g, x, y - h, w, h, wall); dither(g, x + w * .55, y - h, w * .45, h, dark, 6);
  for (let bx = x - 4; bx < x + w; bx += 22) { R(g, bx, y - h - 14, 13, 16, wall); R(g, bx, y - h - 14, 13, 3, lit); }
  R(g, x - 6, y - h - 3, w + 12, 7, dark);
  for (let i = 0; i < 4; i++) {
    const wx = x + 18 + i * (w - 40) / 3;
    arch(g, wx, y - h + 34 + (i % 2) * 34, 13, 34, rnd() < .75 ? accent : '#160f0d', dark);
  }
  for (let i = 0; i < 26; i++) R(g, x + rnd() * w, y - rnd() * h, 8 + rnd() * 18, 3, dark);
  // hanging war banner
  const bx = x + w * .48;
  R(g, bx, y - h + 8, 28, 64, '#6e1420'); R(g, bx, y - h + 8, 28, 4, '#c49a3f');
  poly(g, [[bx, y - h + 72], [bx + 14, y - h + 58], [bx + 28, y - h + 72]], '#6e1420');
  R(g, bx + 11, y - h + 24, 6, 24, '#e8c877'); R(g, bx + 5, y - h + 32, 18, 5, '#e8c877');
}
function floatingRock(g, x, y, w, h, top, mid, dark, accent, seed) {
  const rnd = makeRnd(seed);
  poly(g, [[x, y], [x + w, y], [x + w * .78, y + h * .62], [x + w * .52, y + h],
           [x + w * .28, y + h * .7], [x + w * .08, y + h * .38]], mid);
  poly(g, [[x, y], [x + w * .48, y], [x + w * .52, y + h], [x + w * .28, y + h * .7],
           [x + w * .08, y + h * .38]], dark);
  R(g, x, y - 4, w, 7, top); dither(g, x, y + 4, w, 12, 'rgba(90,60,160,.35)', 7);
  for (let i = 0; i < 5; i++) {
    const cx = x + 10 + rnd() * (w - 20), ch = 12 + rnd() * 24;
    poly(g, [[cx, y - 3], [cx + 5, y - ch], [cx + 10, y - 3]], accent);
    R(g, cx + 4, y - ch + 4, 2, ch - 6, '#e9dcff');
  }
  for (let i = 0; i < 4; i++) R(g, x + rnd() * w, y + 12 + rnd() * h * .5, 3, 3, accent);
}

function bakeLayers(id, pal) {
  if (id === 'frostfall') return bakeBackground();
  const sky = skyLayer(pal, id);
  const mk = () => mkCanvas(BW, BH);
  const [far, fg] = mk(), [mid, mg] = mk(), [near, ng] = mk();
  const rnd = makeRnd(id.charCodeAt(0) * 131 + 77);
  if (id === 'cathedral') {
    // far: vaulted nave wall, giant rose window, lancets
    R(fg, 0, 286, BW, 74, pal.far);
    for (let x = -40; x < BW + 80; x += 160) {
      arch(fg, x, 58, 112, 272, pal.far, pal.mid);
      arch(fg, x + 18, 92, 76, 238, pal.sky[1], pal.accent);
      R(fg, x + 52, 92, 5, 238, pal.far);
    }
    roseWindow(fg, 640, 132, 58, pal.accent, pal.far);
    roseWindow(fg, 0, 132, 42, pal.accent, pal.far);
    roseWindow(fg, 1280, 132, 42, pal.accent, pal.far);
    // mid: pillars, balconies, candle clusters
    for (let x = -30; x < BW + 60; x += 214) {
      R(mg, x, 34, 38, 326, pal.mid); R(mg, x, 34, 9, 326, pal.near); R(mg, x + 29, 34, 9, 326, pal.far);
      for (let fy = 60; fy < 320; fy += 34) R(mg, x + 11, fy, 16, 3, pal.far);
      R(mg, x - 8, 24, 54, 18, pal.near); R(mg, x - 8, 318, 54, 20, pal.near);
      arch(mg, x + 58, 118, 92, 190, 'rgba(20,27,44,.72)', pal.accent);
      for (let i = 0; i < 7; i++) {
        const cx = x + 72 + i * 11, ch = 14 + hashN(x + i * 7) * 22;
        R(mg, cx, 318 - ch, 4, ch, '#e8dcc0');
        R(mg, cx, 310 - ch, 4, 8, pal.accent); glowDither(mg, cx + 2, 310 - ch, 13, '240,196,118', .28);
      }
    }
    // near: dark columns, chains, statues, broken pews
    for (let x = 70; x < BW + 160; x += 318) {
      R(ng, x, 0, 46, 360, '#1c2436'); R(ng, x, 0, 8, 360, '#35465f');
      R(ng, x - 10, 0, 66, 24, '#27354f'); R(ng, x - 10, 326, 66, 34, '#27354f');
      for (let y = 26; y < 150; y += 10) R(ng, x + 84, y, 4, 6, '#0e1422');
      R(ng, x + 78, 150, 16, 20, '#46586e'); R(ng, x + 82, 170, 8, 12, pal.accent);
    }
    for (let x = 10; x < BW; x += 92) {
      R(ng, x, 326, 62, 10, '#2a2118'); R(ng, x + 4, 318, 8, 18, '#3a2c20');
      R(ng, x + 48, 318, 8, 18, '#3a2c20');
    }
  } else if (id === 'crimson') {
    for (let x = -80; x < BW + 100; x += 118)
      twistedTree(fg, x + rnd() * 30, 348, 190 + rnd() * 90, x + 31, '#4a2028', '#6e2c34', '#571c26');
    R(fg, 0, 330, BW, 30, pal.far);
    for (let x = -60; x < BW + 90; x += 168)
      twistedTree(mg, x + rnd() * 36, 356, 235 + rnd() * 85, x + 97, '#33141c', '#571f2a', '#6e1f2a');
    for (let i = 0; i < 110; i++) R(mg, rnd() * BW, 70 + rnd() * 250, 3, 3,
      rnd() < .4 ? '#ff9a7a' : '#c93a34');
    for (let x = 30; x < BW + 180; x += 286)
      twistedTree(ng, x, 366, 300 + rnd() * 55, x + 211, '#1c0a10', '#3d1620', '#47141f');
    for (let i = 0; i < 70; i++) { // hanging moss / vines
      const x = rnd() * BW, y = rnd() * 90, len = 34 + rnd() * 90;
      linePx(ng, x, y, x + Math.sin(i) * 12, y + len, 2, '#2c3a24');
      R(ng, x - 2, y + len, 5, 5, '#7d2434');
    }
  } else if (id === 'ashen') {
    fortress(fg, 60, 352, 300, 190, pal.far, '#38231e', '#7a5a48', pal.accent, 41);
    fortress(fg, 620, 352, 360, 238, pal.far, '#38231e', '#7a5a48', pal.accent, 97);
    fortress(fg, 1120, 352, 280, 176, pal.far, '#38231e', '#7a5a48', pal.accent, 151);
    for (let x = -40; x < BW + 80; x += 260) { // chimneys
      R(mg, x + 90, 96, 34, 256, pal.mid); R(mg, x + 82, 82, 50, 18, pal.near);
      R(mg, x + 98, 118, 18, 26, pal.accent); glowDither(mg, x + 107, 132, 30, '255,138,60', .35);
    }
    fortress(mg, 250, 360, 330, 150, pal.mid, pal.near, '#9a7460', pal.accent, 211);
    fortress(mg, 880, 360, 330, 168, pal.mid, pal.near, '#9a7460', pal.accent, 307);
    for (let x = 20; x < BW + 160; x += 340) { // near battlement silhouettes
      R(ng, x, 238, 150, 122, '#241612');
      for (let bx = x - 4; bx < x + 150; bx += 28) R(ng, bx, 220, 17, 22, '#241612');
      R(ng, x + 24, 282, 14, 30, pal.accent); R(ng, x + 104, 306, 14, 24, '#ff6a2a');
      linePx(ng, x + 10, 352, x + 72, 318, 4, '#ff7a30');
      linePx(ng, x + 72, 318, x + 138, 350, 3, '#ffb066');
    }
  } else if (id === 'abyss') {
    for (let i = 0; i < 16; i++)
      floatingRock(fg, rnd() * BW - 60, 54 + rnd() * 190, 70 + rnd() * 130,
        34 + rnd() * 58, pal.mid, pal.far, '#120a24', pal.accent, i * 37 + 5);
    for (let x = -80; x < BW + 100; x += 240)
      floatingRock(mg, x + rnd() * 50, 190 + rnd() * 82, 150 + rnd() * 90,
        66 + rnd() * 44, pal.near, pal.mid, '#170d29', pal.accent, x + 61);
    for (let x = 10; x < BW + 220; x += 360) {
      floatingRock(ng, x, 286 + rnd() * 28, 210, 76, '#2a1a47', '#1d1233', '#0d0716',
        pal.accent, x + 113);
      for (let i = 0; i < 6; i++) { // rune ring
        const a = i / 6 * Math.PI * 2 + x;
        R(ng, x + 105 + Math.cos(a) * 34, 238 + Math.sin(a) * 20, 4, 4, '#c4a6ff');
      }
    }
    for (let i = 0; i < 90; i++) R(ng, rnd() * BW, rnd() * 330, 2, 2, '#a678ff');
  }
  return { sky, far, mid, near, W: BW, H: BH };
}

/* ---- tilesets: 256x128 atlas painted per material, drawn tiled+clipped ---- */
function bakeTiles(id, pal) {
  const [c, g] = mkCanvas(256, 128), rnd = makeRnd(id.length * 733 + 19);
  const mat = {
    cathedral: { base: '#39445a', alt: '#2c364c', hi: '#667892', dark: '#1c2436', top: '#8a9ab2', grout: '#c49a3f' },
    crimson: { base: '#3a2020', alt: '#2c1618', hi: '#5d3430', dark: '#1c0d10', top: '#6e2434', grout: '#201014' },
    ashen: { base: '#40302a', alt: '#33241e', hi: '#6b4c3c', dark: '#211612', top: '#7a5a48', grout: '#17100d' },
    abyss: { base: '#241638', alt: '#1a0f2c', hi: '#45306e', dark: '#0d0716', top: '#5d4396', grout: '#a678ff' },
  }[id] || { base: '#4c3b2e', alt: '#3d2e24', hi: '#6e5942', dark: '#241a12', top: '#f2f5f1', grout: '#2f241d' };
  R(g, 0, 0, 256, 128, mat.base);
  for (let ty = 0; ty < 4; ty++) for (let tx = 0; tx < 8; tx++) {
    const x = tx * 32 + (ty % 2) * 16 - 16, y = ty * 32;
    const checker = id === 'cathedral' && (tx + ty) % 2 === 0;
    R(g, x + 1, y + 1, 30, 30, checker ? mat.alt : (hashN(tx * 7 + ty * 31) > .55 ? mat.alt : mat.base));
    R(g, x + 1, y + 1, 30, 3, mat.hi); R(g, x + 1, y + 28, 30, 3, mat.dark);
    R(g, x + 1, y + 1, 3, 30, mat.hi); R(g, x + 28, y + 1, 3, 30, mat.dark);
    dither(g, x + 5, y + 18, 22, 9, mat.dark, 4);
    if (id === 'cathedral') {
      if ((tx + ty) % 2 === 0) { poly(g, [[x+16,y+5],[x+25,y+16],[x+16,y+27],[x+7,y+16]], '#46586e');
        R(g, x + 14, y + 14, 4, 4, mat.grout); }
      else if (hashN(tx + ty * 9) > .6) R(g, x + 13, y + 13, 6, 6, '#8a6420');
    } else if (id === 'crimson') {
      linePx(g, x + 2, y + 24, x + 16, y + 12, 4, '#241014');
      linePx(g, x + 16, y + 12, x + 29, y + 20, 3, '#33181c');
      cluster(g, x + 5 + rnd() * 14, y + 4, 14, 7, '#7d2434', rnd);
      if (rnd() < .5) R(g, x + 8 + rnd() * 16, y + 8, 3, 3, '#ff9a7a');
    } else if (id === 'ashen') {
      R(g, x + 4, y + 4, 4, 4, '#191210'); R(g, x + 24, y + 4, 4, 4, '#191210');
      R(g, x + 4, y + 24, 4, 4, '#191210'); R(g, x + 24, y + 24, 4, 4, '#191210');
      if (hashN(tx * 3 + ty * 17) > .78) {
        linePx(g, x + 3, y + 26, x + 15, y + 14, 3, '#ff7a30');
        linePx(g, x + 15, y + 14, x + 28, y + 22, 2, '#ffb066');
      }
    } else if (id === 'abyss') {
      if (hashN(tx * 11 + ty * 5) > .68) {
        R(g, x + 14, y + 6, 3, 18, mat.grout); R(g, x + 8, y + 12, 15, 3, mat.grout);
        R(g, x + 20, y + 18, 3, 8, mat.grout);
      }
      if (rnd() < .45) poly(g, [[x + 8, y + 28], [x + 13, y + 12], [x + 18, y + 28]], '#7a52c9');
    }
  }
  return { canvas: c, mat };
}

export function getRegionArt(id, pal) {
  if (!cache.has(id)) cache.set(id, { bg: bakeLayers(id, pal), tiles: bakeTiles(id, pal) });
  return cache.get(id);
}
export function drawRegionBackground(g, id, pal, camX, t) {
  const { bg } = getRegionArt(id, pal);
  g.drawImage(bg.sky, 0, 0);
  const layer = (c, f) => {
    const o = -(((camX * f) % BW) + BW) % BW;
    g.drawImage(c, o, 0); g.drawImage(c, o + BW, 0);
  };
  layer(bg.far, .10); layer(bg.mid, .26); layer(bg.near, .48);
  // live atmosphere: fog / spores / embers / void motes, region-tinted
  const col = id === 'crimson' ? '255,120,100' : id === 'ashen' ? '255,150,80'
    : id === 'abyss' ? '170,130,255' : id === 'cathedral' ? '240,210,150' : '233,238,233';
  for (let i = 0; i < 26; i++) {
    const sp = 7 + (i % 5) * 3;
    const x = ((i * 173 + t * sp) % 700) - 30;
    const y = 44 + ((i * 67) % 270) + Math.sin(t * 1.7 + i) * 7;
    g.globalAlpha = .22 + (i % 4) * .1;
    R(g, x, y, i % 6 === 0 ? 3 : 2, 2, `rgba(${col},1)`);
  }
  g.globalAlpha = 1;
  const strip = fogStrip(0.10); // baked; was ~1100 dither fillRects/frame
  for (let i = 0; i < 3; i++) {
    const y = 298 + i * 19, o = -(((t * (5 + i * 3)) + i * 91) % 180);
    for (let x = o - 180; x < 700; x += 180) g.drawImage(strip, Math.round(x), y);
  }
}

// v7.2 perf: region ground detail is a pure function of
// (id,worldX,w,depth,ledge) — bake per segment, one drawImage per frame.
const groundCache = new Map();
export function drawRegionGround(g, id, pal, x, y, w, opts = {}) {
  if (id === 'frostfall') return drawGroundSegment(g, x, y, w, opts);
  const depth = opts.depth || 120;
  const key = id + '|' + (opts.worldX || 0) + '|' + w + '|' + depth + '|' + (opts.ledge ? 1 : 0);
  let spr = groundCache.get(key);
  if (!spr) {
    const [c, cg] = mkCanvas(Math.max(1, Math.ceil(w)), depth + 48);
    drawRegionGroundRaw(cg, id, pal, 0, 24, w, opts); spr = c;
    if (groundCache.size > 72) groundCache.delete(groundCache.keys().next().value);
    groundCache.set(key, spr);
  }
  g.drawImage(spr, Math.round(x), Math.round(y) - 24);
}
function drawRegionGroundRaw(g, id, pal, x, y, w, opts = {}) {
  if (id === 'frostfall') return drawGroundSegment(g, x, y, w, opts);
  const { tiles } = getRegionArt(id, pal), mat = tiles.mat;
  const depth = opts.depth || 120, wx = opts.worldX || 0, ledge = !!opts.ledge;
  g.save(); g.beginPath(); g.rect(x, y - 8, w, depth + 10); g.clip();
  const ox = -(((wx % 256) + 256) % 256);
  for (let tx = x + ox - 256; tx < x + w; tx += 256)
    for (let ty = y; ty < y + depth; ty += 128) g.drawImage(tiles.canvas, tx, ty);
  // top surface: region cap with edge detail hashed from world x
  R(g, x, y, w, 5, mat.top); R(g, x, y + 5, w, 4, mat.hi); R(g, x, y + 9, w, 3, mat.dark);
  for (let cx = 0; cx < w; cx += 16) {
    const h = hashN(wx * .31 + cx * 1.7);
    if (id === 'cathedral') {
      R(g, x + cx, y - 2, 14, 3, h > .5 ? '#aebfd2' : '#7d92a8');
      if (h > .78) R(g, x + cx + 5, y - 7, 4, 6, '#e8c877'); // candle stub
    } else if (id === 'crimson') {
      cluster(g, x + cx, y - 5, 16, 7, h > .45 ? '#7d2434' : '#571c26', makeRnd((wx + cx) | 0));
      if (h > .7) linePx(g, x + cx + 7, y, x + cx + 3, y - 13, 2, '#2c3a24');
    } else if (id === 'ashen') {
      R(g, x + cx, y - 3, 15, 4, h > .5 ? '#8a6a58' : '#5d4034');
      if (h > .74) { R(g, x + cx + 6, y - 9, 3, 7, '#ffb066'); glowDither(g, x + cx + 7, y - 8, 11, '255,130,50', .4); }
    } else if (id === 'abyss') {
      if (h > .84) poly(g, [[x + cx + 3, y], [x + cx + 8, y - 10 - h * 6], [x + cx + 13, y]], '#7a52c9');
      R(g, x + cx + 6, y + 2, 3, 3, '#c4a6ff');
    }
  }
  // side caps + underside teeth for floating ledges
  R(g, x, y, 5, Math.min(depth, 42), mat.hi); R(g, x + w - 5, y, 5, Math.min(depth, 42), mat.dark);
  if (ledge) {
    for (let cx = 4; cx < w - 8; cx += 18) {
      const len = 7 + hashN(wx + cx) * 13;
      poly(g, [[x + cx, y + depth], [x + cx + 8, y + depth + len], [x + cx + 16, y + depth]],
        id === 'abyss' ? '#3d2666' : mat.dark);
    }
    if (id === 'cathedral') for (let cx = 8; cx < w; cx += 24) R(g, x + cx, y - 18, 3, 18, '#c49a3f');
    if (id === 'crimson') for (let cx = 6; cx < w; cx += 28)
      linePx(g, x + cx, y + depth, x + cx - 5, y + depth + 22, 3, '#33181c');
    if (id === 'ashen') { R(g, x, y + depth - 4, w, 4, '#191210');
      for (let cx = 10; cx < w; cx += 34) linePx(g, x + cx, y + depth, x + cx + 12, y + depth + 18, 3, '#3a2c20'); }
  } else {
    for (let i = 0; i < 4; i++)
      dither(g, x, y + depth - 36 + i * 9, w, 9, `rgba(5,3,10,${.2 + i * .2})`, 4);
  }
  g.restore();
}

/* ---- world decor + landmarks (region data driven) ----
   v7.2 tree-motion root cause: decor/landmark trees were seeded from the
   SCREEN x (deadTree(g,x,y,150,x|0)), so the fractal reshaped itself every
   frame as the camera moved — trees visibly crawling/morphing. Seeds now
   come from the WORLD x, landmarks are world-anchored (the old
   x = l.x - camX*0.82 - 60 made them slide against the ground), static
   decor/landmarks bake to sprites, and tree sway is a slow sub-pixel
   rotation (period ~15s) instead of per-frame regrowth. */
const spriteCache = new Map();
function bakeSprite(key, w, h, ax, ay, fn) {
  let spr = spriteCache.get(key);
  if (!spr) {
    const [c, cg] = mkCanvas(w, h); fn(cg, ax, ay);
    spr = { c, ax, ay };
    if (spriteCache.size > 64) spriteCache.delete(spriteCache.keys().next().value);
    spriteCache.set(key, spr);
  }
  return spr;
}
function drawSprite(g, spr, x, y, swayAng = 0) {
  if (!swayAng) { g.drawImage(spr.c, Math.round(x - spr.ax), Math.round(y - spr.ay)); return; }
  g.save(); g.translate(x, y); g.rotate(swayAng);
  g.drawImage(spr.c, -spr.ax, -spr.ay); g.restore();
}
const treeSway = (t, seed) => Math.sin(t * 0.42 + (seed % 23) * 0.31) * 0.0028;
const DECOR_BOX = { // [w,h,ax,ay] bake box per static/semi-static kind
  candle: [96, 76, 48, 64], 'holy-flame': [96, 76, 48, 64],
  statue: [76, 96, 38, 86], pillar: [76, 96, 38, 86],
  crystal: [96, 88, 48, 76], spore: [96, 88, 48, 76], mushroom: [96, 88, 48, 76],
  bone: [76, 56, 38, 46], 'thorn-bush': [76, 56, 38, 46], thorns: [76, 56, 38, 46],
  anvil: [96, 84, 48, 72], 'ember-vent': [96, 84, 48, 72], altar: [96, 84, 48, 72],
  pine: [270, 180, 135, 158],
};
function decorItem(g, kind, x, y, t, pal, id, seed = 0) {
  if (kind === 'dead-tree') { deadTree(g, x, y, 150, seed | 0, t); return; }
  const box = DECOR_BOX[kind];
  if (box) {
    const spr = bakeSprite('decor|' + kind + '|' + seed, box[0], box[1], box[2], box[3],
      (cg, ax, ay) => decorItemRaw(cg, kind, ax, ay, 0, pal, id, seed, true));
    drawSprite(g, spr, x, y, kind === 'pine' ? treeSway(t, seed) : 0);
    // dynamic flame overlays for candle / anvil family
    if (kind === 'candle' || kind === 'holy-flame')
      [-9, 0, 9].forEach((dx, i) => {
        const h = 14 + i * 5;
        R(g, x + dx - 1, y - h - 7 + Math.sin(t * 9 + i) * 1.5, 3, 7, '#f59a3c');
      });
    else if (kind === 'anvil' || kind === 'ember-vent' || kind === 'altar')
      R(g, x - 3, y - 34 + Math.sin(t * 8) * 2, 6, 10, '#ffb066');
    return;
  }
  decorItemRaw(g, kind, x, y, t, pal, id, seed, false);
}
function decorItemRaw(g, kind, x, y, t, pal, id, seed = 0, bake = false) {
  const acc = pal?.accent || '#e8c877', dark = '#17131f';
  if (kind === 'candle' || kind === 'holy-flame') {
    glowDither(g, x, y - 18, 26, '255,196,96', .4);
    [-9, 0, 9].forEach((dx, i) => {
      const h = 14 + i * 5; R(g, x + dx - 2, y - h, 5, h, '#e8dcc0');
      if (!bake) R(g, x + dx - 1, y - h - 7 + Math.sin(t * 9 + i) * 1.5, 3, 7, '#f59a3c');
    });
  } else if (kind === 'statue' || kind === 'pillar') {
    R(g, x - 13, y - 8, 26, 8, '#3d4654'); R(g, x - 8, y - 54, 16, 47, '#54687f');
    R(g, x - 8, y - 54, 5, 47, '#8a99a4'); R(g, x - 6, y - 68, 12, 14, '#667482');
    R(g, x - 2, y - 62, 3, 3, acc); linePx(g, x + 8, y - 48, x + 18, y - 24, 4, '#46525e');
    dither(g, x - 8, y - 30, 16, 22, '#2c364c', 4);
  } else if (kind === 'banner' || kind === 'war-banner') {
    R(g, x, y - 86, 4, 86, '#2c2118'); R(g, x - 3, y - 88, 34, 4, '#c49a3f');
    const sway = Math.sin(t * 1.15 + seed * 0.013) * 2; // world-phase, slow
    poly(g, [[x + 4, y - 84], [x + 30 + sway, y - 82], [x + 26 + sway, y - 34],
             [x + 17, y - 44], [x + 5, y - 34]], id === 'ashen' ? '#6e1420' : '#33234f');
    R(g, x + 14, y - 72, 5, 24, acc); R(g, x + 8, y - 64, 17, 4, acc);
  } else if (kind === 'crystal' || kind === 'spore' || kind === 'mushroom') {
    glowDither(g, x, y - 18, 24, id === 'crimson' ? '255,120,100' : '160,120,255', .36);
    [[-10, 22], [0, 36], [11, 26]].forEach(([dx, h]) => {
      poly(g, [[x + dx - 6, y], [x + dx, y - h], [x + dx + 6, y]], acc);
      R(g, x + dx - 1, y - h + 5, 2, h - 8, '#ffffff');
    });
  } else if (kind === 'bone' || kind === 'thorn-bush' || kind === 'thorns') {
    for (let i = -2; i <= 2; i++) {
      linePx(g, x, y, x + i * 10, y - 24 - Math.abs(i) * -4, 3, kind === 'bone' ? '#cfc8b4' : '#2c1418');
      R(g, x + i * 10 - 2, y - 27 + Math.abs(i) * 4, 4, 4, kind === 'bone' ? '#e8e2cc' : '#c93a34');
    }
    R(g, x - 7, y - 10, 14, 9, kind === 'bone' ? '#b8ab90' : '#47141f');
  } else if (kind === 'chain') {
    for (let yy = y - 118; yy < y - 18; yy += 9) R(g, x + Math.sin(yy * .1 + t * .7 + seed * .01) * 1.5, yy, 5, 6, '#2c364c');
    R(g, x - 4, y - 22, 13, 16, '#46525e'); R(g, x, y - 18, 5, 8, acc);
  } else if (kind === 'anvil' || kind === 'ember-vent' || kind === 'altar') {
    R(g, x - 17, y - 12, 34, 12, '#2c2118'); R(g, x - 12, y - 22, 24, 11, '#46525e');
    R(g, x - 12, y - 22, 24, 3, '#8a99a4');
    glowDither(g, x, y - 26, 24, '255,130,50', .42);
    if (!bake) R(g, x - 3, y - 34 + Math.sin(t * 8) * 2, 6, 10, '#ffb066');
  } else if (kind === 'pine') {
    twistedTree(g, x, y, 92, seed + 17, '#24333a', '#3d545e', '#46606a');
  } else if (kind === 'dead-tree') deadTree(g, x, y, 150, seed | 0, bake ? undefined : t);
  else { R(g, x - 8, y - 26, 16, 26, pal?.mid || '#3d4654'); R(g, x - 3, y - 34, 6, 8, acc); }
}
function landmark(g, kind, x, y, t, pal, id, seed = 0) {
  if (kind === 'dead-tree') { deadTree(g, x, y, 210, seed | 0, t); return; }
  const tree = kind === 'mother-tree' || kind === 'root-arch';
  const box = tree ? [780, 400, 390, 378]
    : kind === 'rose-window' ? [200, 262, 100, 250]
    : (kind === 'forge-chimney' || kind === 'broken-gate' || kind === 'war-banner') ? [300, 250, 150, 238]
    : (kind === 'floating-isle' || kind === 'void-rift' || kind === 'black-sun' || kind === 'throne') ? [320, 330, 160, 300]
    : (kind === 'cathedral-spire' || kind === 'broken-arch') ? [200, 290, 100, 278]
    : null;
  if (box) {
    const spr = bakeSprite('lm|' + kind + '|' + seed, box[0], box[1], box[2], box[3],
      (cg, ax, ay) => landmarkRaw(cg, kind, ax, ay, 0, pal, id, seed));
    drawSprite(g, spr, x, y, tree ? treeSway(t, seed) : 0);
    return;
  }
  landmarkRaw(g, kind, x, y, t, pal, id, seed);
}
function landmarkRaw(g, kind, x, y, t, pal, id, seed = 0) {
  const acc = pal?.accent || '#e8c877';
  if (kind === 'rose-window') { R(g, x - 70, y - 230, 140, 230, 'rgba(28,39,64,.82)');
    roseWindow(g, x, y - 150, 52, acc, '#1c2740'); }
  else if (kind === 'mother-tree' || kind === 'root-arch')
    twistedTree(g, x, y, 292, seed + 7, '#1c0a10', '#571f2a', '#6e1f2a');
  else if (kind === 'forge-chimney' || kind === 'broken-gate' || kind === 'war-banner')
    fortress(g, x - 110, y, 220, 196, pal?.mid || '#5d4034', '#33241e', '#9a7460', acc, seed | 0);
  else if (kind === 'floating-isle' || kind === 'void-rift' || kind === 'black-sun' || kind === 'throne') {
    floatingRock(g, x - 105, y - 150, 210, 82, pal?.near || '#2a1a47', pal?.mid || '#2a1a47',
      '#0d0716', acc, x | 0);
    if (kind === 'throne') { R(g, x - 22, y - 226, 44, 78, '#1d1233');
      R(g, x - 4, y - 252, 8, 30, acc); glowDither(g, x, y - 196, 44, '160,120,255', .4); }
  } else if (kind === 'cathedral-spire' || kind === 'broken-arch') {
    arch(g, x - 58, y - 218, 116, 218, 'rgba(70,82,94,.8)', acc);
    R(g, x - 3, y - 252, 6, 38, '#46525e'); R(g, x - 14, y - 240, 28, 5, '#46525e');
  } else if (kind === 'dead-tree') deadTree(g, x, y, 210, x | 0);
  else decorItem(g, kind, x, y, t, pal, id);
}
export function drawRegionDecor(g, data, camX, camY, t, GY) {
  if (!data) return;
  for (const l of data.landmarks || []) {
    const x = l.x - camX; // world-anchored: no slide against the ground
    if (x > -440 && x < 1080) landmark(g, l.kind, x, GY - camY, t, data.palette, data.id, l.x);
  }
  for (const d of data.decor || []) {
    const x = d.x - camX, y = (d.y ?? GY) - camY;
    if (x > -170 && x < 810) decorItem(g, d.kind, x, y, t, data.palette, data.id, d.x);
  }
}

/* ---- training arena (Frostfall): dummy + live stats board ---- */
export function drawTrainingArena(g, x, y, t, stats, lang, near) {
  // arch + banners + straw circle
  R(g, x - 86, y - 112, 10, 112, '#3a2c20'); R(g, x + 76, y - 112, 10, 112, '#3a2c20');
  R(g, x - 94, y - 122, 188, 12, '#4c3b2e'); R(g, x - 94, y - 122, 188, 3, '#eef4fc');
  [-62, 48].forEach((dx, i) => {
    const sway = Math.sin(t * 1.2 + i * 2) * 2;
    poly(g, [[x + dx, y - 110], [x + dx + 26 + sway, y - 108], [x + dx + 22 + sway, y - 66],
             [x + dx + 13, y - 76], [x + dx + 2, y - 66]], i ? '#33234f' : '#6e1420');
    R(g, x + dx + 10, y - 98, 5, 20, '#e8c877');
  });
  dither(g, x - 78, y - 5, 156, 6, 'rgba(90,70,40,.75)', 4);
  for (let i = 0; i < 22; i++) {
    const sx = x - 74 + hashN(i * 13) * 148;
    linePx(g, sx, y - 2, sx + 8, y - 5 - hashN(i * 7) * 4, 2, '#a8894f');
  }
  if (!near) return;
  // stats board
  const bw = 172, bh = 84, bx = x - bw / 2, by = y - 214;
  g.globalAlpha = .92; R(g, bx, by, bw, bh, '#14101f'); g.globalAlpha = 1;
  R(g, bx, by, bw, 3, '#c49a3f'); R(g, bx, by + bh - 3, bw, 3, '#8a6420');
  R(g, bx, by, 3, bh, '#8a6420'); R(g, bx + bw - 3, by, 3, bh, '#8a6420');
  const s = stats || { hits: 0, total: 0, last: 0, max: 0, combo: 0, maxCombo: 0, staggers: 0 };
  const rows = lang === 'fa'
    ? [['آرنای تمرین', ''], ['آخرین ضربه', s.last], ['بیشترین ضربه', s.max],
       ['مجموع آسیب', s.total], ['کمبو / بهترین', `${s.combo} / ${s.maxCombo}`],
       ['استگر', s.staggers]]
    : [['TRAINING ARENA', ''], ['Last hit', s.last], ['Max hit', s.max],
       ['Total damage', s.total], ['Combo / best', `${s.combo} / ${s.maxCombo}`],
       ['Staggers', s.staggers]];
  g.font = 'bold 11px Vazirmatn,Tahoma'; g.textBaseline = 'middle';
  rows.forEach(([k, v], i) => {
    const ry = by + 12 + i * 13;
    g.fillStyle = i === 0 ? '#f2d38a' : '#d8cdb0';
    g.textAlign = lang === 'fa' ? 'right' : 'left';
    g.fillText(k, lang === 'fa' ? bx + bw - 12 : bx + 12, ry);
    if (v !== '') { g.fillStyle = '#fff3cf'; g.textAlign = lang === 'fa' ? 'left' : 'right';
      g.fillText(String(v), lang === 'fa' ? bx + 12 : bx + bw - 12, ry); }
  });
}

#!/usr/bin/env python3
"""White Devil v9 sprite-sheet generator (own art, offline, PIL only).

Bakes frame-by-frame pixel sheets for the hero (per weapon), every enemy
archetype and every boss from parametric skeleton poses defined here.
No external/copyrighted assets: every pixel is drawn by this script.

Outputs:
  assets/sprites/hero-<weapon>.png    (longsword/greatsword/daggers/none)
  assets/sprites/enemy-<type>.png     (10 archetypes)
  assets/sprites/boss-<id>.png        (4 bosses)
  assets/sprites/manifest.json        (frame layout + anim metadata)
  shots/v9-hero-contact.png           (labelled contact sheet)
  js/art/sprites.js                   (manifest block between markers)

Frame layout: frames are packed left-to-right, top-to-bottom in anim
definition order; manifest gives each anim's start index. Anchor is the
foot baseline centre inside a frame; runtime draws anchor at (x, y).
Facing is +x; runtime flips for dir=-1.
"""
import json, math, os, re, sys
from PIL import Image, ImageDraw, ImageFilter, ImageFont

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, "assets", "sprites")
INK = (18, 14, 26, 255)

# ---------------------------------------------------------------- helpers
def C(hexs, a=255):
    h = hexs.lstrip('#')
    return (int(h[0:2], 16), int(h[2:4], 16), int(h[4:6], 16), a)

def mix(a, b, t): return a + (b - a) * t

def ease(name, t):
    if name == 'in': return t * t * t
    if name == 'out': return 1 - (1 - t) ** 3
    if name == 'lin': return t
    return t * t * (3 - 2 * t)  # smooth

BASE_POSE = dict(crouch=2.0, lean=2.0, hipx=0.0, bob=0.0, sink=0.0,
                 footF=(10.0, 0.0), footB=(-10.0, 0.0), kneeF=5.0, kneeB=3.0,
                 hand=(12.0, 37.0), ang=0.48, handB=(-9.0, 28.0), angB=-0.1,
                 head=(2.0, 0.0), cloak=0.0, cloakLift=0.0, wing=0.0,
                 alpha=1.0, glow=0.0, stars=0.0, flask=0.0, dust=0.0,
                 spark=0.0, trail=0.0, shieldArc=0.0, motes=0.0, slash=0.0)

def pose_at(keys, p):
    """keys: [(t, overrides, ease_to_next), ...] sorted, t in 0..1."""
    if p <= keys[0][0]:
        o = dict(BASE_POSE); o.update(keys[0][1]); return o
    for i in range(len(keys) - 1):
        t0, k0, ez = keys[i]; t1, k1, _ = keys[i + 1]
        if t0 <= p <= t1:
            f = ease(ez, 0.0 if t1 == t0 else (p - t0) / (t1 - t0))
            o = dict(BASE_POSE)
            a = dict(BASE_POSE); a.update(k0)
            b = dict(BASE_POSE); b.update(k1)
            for k in o:
                va, vb = a[k], b[k]
                if isinstance(va, tuple):
                    o[k] = (mix(va[0], vb[0], f), mix(va[1], vb[1], f))
                else:
                    o[k] = mix(va, vb, f)
            return o
    o = dict(BASE_POSE); o.update(keys[-1][1]); return o

def K(t, ez='smooth', **kw): return (t, kw, ez)

# ---------------------------------------------------------------- figure
class Fig:
    """One frame. Figure coords: x right (facing), y up from foot baseline."""
    def __init__(self, w, h, anchor, scale=1.0):
        self.img = Image.new('RGBA', (w, h), (0, 0, 0, 0))
        self.d = ImageDraw.Draw(self.img, 'RGBA')
        self.ax, self.ay, self.s = anchor[0], anchor[1], scale
    def P(self, x, y):
        return (self.ax + x * self.s, self.ay - y * self.s)
    def poly(self, pts, col):
        self.d.polygon([self.P(x, y) for x, y in pts], fill=col)
    def line(self, p1, p2, w, col):
        a, b = self.P(*p1), self.P(*p2)
        w = max(1, round(w * self.s))
        self.d.line([a, b], fill=col, width=w)
        r = w / 2
        for cx, cy in (a, b):
            self.d.ellipse([cx - r, cy - r, cx + r, cy + r], fill=col)
    def rect(self, x, y, w, h, col):  # x,y = bottom-left in fig coords
        a = self.P(x, y + h); b = self.P(x + w, y)
        self.d.rectangle([a, b], fill=col)
    def ellipse(self, cx, cy, rx, ry, col):
        a = self.P(cx - rx, cy + ry); b = self.P(cx + rx, cy - ry)
        self.d.ellipse([a, b], fill=col)
    def limb(self, p1, p2, w, col, dark, light=None):
        self.line(p1, p2, w + 2.4, dark)
        self.line(p1, p2, w, col)
        if light:
            self.line((p1[0], p1[1] + 1.2), (p2[0], p2[1] + 1.2),
                      max(1.4, w - 3.4), light)
    def glow(self, cx, cy, r, col, a):
        for i in range(4, 0, -1):
            rr = r * i / 4
            self.ellipse(cx, cy, rr, rr * 0.82,
                         (col[0], col[1], col[2], int(a * .32 * (5 - i) / 4)))
    def outline(self, col=INK):
        alpha = getattr(self, '_mask', None) or self.img.split()[3]
        sil = Image.new('RGBA', self.img.size, col)
        sil.putalpha(alpha.filter(ImageFilter.MaxFilter(3)))
        sil.alpha_composite(self.img)
        self.img = sil
        self.d = ImageDraw.Draw(self.img, 'RGBA')
    def capture_outline(self):
        self._mask = self.img.split()[3]

def draw_blade(f, hand, ang, length, width, blade, edge, shine, grip,
               guard_col, gem, trail_col=None, trail=0.0):
    dx, dy = math.sin(ang), math.cos(ang)  # y-up: ang 0 = blade up
    tip = (hand[0] + dx * length, hand[1] + dy * length)
    if trail and trail_col:
        for i in range(1, 5):
            a = ang - trail * i * 0.17
            t2 = (hand[0] + math.sin(a) * length,
                  hand[1] + math.cos(a) * length)
            f.poly([hand, tip, t2],
                   (trail_col[0], trail_col[1], trail_col[2],
                    int(96 - i * 20)))
    nx, ny = -dy, dx
    w2 = width / 2
    f.poly([(hand[0] + nx * w2, hand[1] + ny * w2), tip,
            (hand[0] - nx * w2, hand[1] - ny * w2)], edge)
    f.poly([(hand[0] + nx * w2 * .68, hand[1] + ny * w2 * .68),
            (tip[0] - dx * 3, tip[1] - dy * 3),
            (hand[0] - nx * w2 * .68, hand[1] - ny * w2 * .68)], blade)
    f.line((hand[0] + nx * .7, hand[1] + ny * .7),
           (tip[0] - dx * 6, tip[1] - dy * 6), 1.7, shine)
    if guard_col:
        g = width * 1.9
        f.line((hand[0] + nx * g, hand[1] + ny * g),
               (hand[0] - nx * g, hand[1] - ny * g), 3, guard_col)
    f.line(hand, (hand[0] - dx * 7, hand[1] - dy * 7), 3.2, grip)
    if gem:
        f.ellipse(hand[0] - dx * 9, hand[1] - dy * 9, 2.4, 2.4, gem)
    return tip

WEAPON_ART = {
 'longsword': dict(len=44, width=4.6, blade=C('#b9c9da'), edge=C('#39424e'),
                   shine=C('#f4f9ff'), grip=C('#3a2a1c'), guard=C('#a87c2a'),
                   gem=C('#e8c877'), trail=C('#cfe4ff')),
 'greatsword': dict(len=58, width=7.2, blade=C('#ccd6e2'), edge=C('#2e2438'),
                    shine=C('#ffffff'), grip=C('#241a30'), guard=C('#6a4a8a'),
                    gem=C('#a678ff'), trail=C('#c4a6ff')),
 'daggers': dict(len=28, width=3.6, blade=C('#e2d2d2'), edge=C('#4a2028'),
                 shine=C('#fff0f0'), grip=C('#2c1418'), guard=C('#8a6420'),
                 gem=C('#c81e1e'), trail=C('#ff8090')),
 'none': dict(len=11, width=5, blade=C('#c9a186'), edge=C('#6b4a34'),
              shine=C('#e8c9a8'), grip=C('#8a6a4a'), guard=None,
              gem=None, trail=C('#d8b48f')),
 'voidblade': dict(len=54, width=5.4, blade=C('#c4a6ff'), edge=C('#341266'),
                   shine=C('#ffffff'), grip=C('#241638'), guard=C('#7a52c9'),
                   gem=C('#e9dcff'), trail=C('#a678ff')),
 'rustsword': dict(len=34, width=4.2, blade=C('#a89a86'), edge=C('#4a3f30'),
                   shine=C('#e8e2cc'), grip=C('#3a2c20'), guard=C('#6b5a44'),
                   gem=None, trail=C('#d8cbb2')),
}

# ------------------------------------------------------------- characters
# cfg: palette + silhouette features. body: armor|robe|brute|flyer|dummy
# head: hood|skull|mask|mitre|antlers|chimney|split|helm|horned|crown|plume
# weapon: key of WEAPON_ART or staff|sunstaff|club|hammer|claws|spear
def cfg(**kw):
    base = dict(scale=1.0, body='armor', head='hood', weapon='longsword',
                cloak=C('#a8b0bc'), cloakD=C('#5d6675'), cloakL=C('#eef1f4'),
                hood=C('#333e4a'), armor=C('#7d8ea3'), armorD=C('#45536a'),
                armorL=C('#c3d2e2'), sash=C('#b01e2e'), skin=C('#d9a878'),
                hair=C('#f2f4f6'), eye=C('#ffb040'), gold=C('#e8c877'),
                boot=C('#241a12'), leg=C('#3c3542'), cape=None, wings=False,
                shield=False, core=None, trim=None, bulk=1.0, robeLen=0)
    base.update(kw); return base

HERO = cfg(cape='cloak', cloak=C('#cfd6de'), cloakD=C('#7e8a99'),
           cloakL=C('#ffffff'), hood=C('#232b36'), armor=C('#4c6076'),
           armorD=C('#33404f'), armorL=C('#a9bfd2'), leg=C('#2c2836'),
           sash=C('#c01e30'))
ENEMIES = {
 'husk': cfg(scale=.96, weapon='rustsword', cloak=C('#4a3f30'),
   cloakD=C('#33291f'), cloakL=C('#6b5a4a'), hood=C('#cfc8b4'),
   armor=C('#6b5a4a'), armorD=C('#453626'), armorL=C('#9a8870'),
   sash=C('#5d4a38'), skin=C('#cfc8b4'), hair=C('#8a8272'),
   eye=C('#ff4030'), boot=C('#241a12'), leg=C('#3a3228'), head='skull',
   cape='cloak'),
 'cultist': cfg(scale=.97, body='robe', head='mask', weapon='staff',
   cloak=C('#33234f'), cloakD=C('#201536'), cloakL=C('#4a3570'),
   hood=C('#201536'), armor=C('#4a3570'), armorD=C('#2c1c46'),
   armorL=C('#6a4f96'), sash=C('#e8c877'), skin=C('#e8ddc8'),
   eye=C('#c99aff'), gold=C('#e8c877'), boot=C('#1a1230'), leg=C('#241638'),
   trim=C('#e8c877')),
 'acolyte': cfg(scale=.99, body='robe', head='mitre', weapon='sunstaff',
   cloak=C('#ddd2b8'), cloakD=C('#b8ab8a'), cloakL=C('#fffaf0'),
   hood=C('#f0e6cc'), armor=C('#ddd2b8'), armorD=C('#b8ab8a'),
   armorL=C('#fffaf0'), sash=C('#c49a3f'), skin=C('#caa27e'),
   eye=C('#f59a3c'), boot=C('#4a3a28'), leg=C('#8a7a5e'), trim=C('#c49a3f')),
 'thorn': cfg(scale=1.14, body='brute', head='antlers', weapon='club',
   cloak=C('#4a2c24'), cloakD=C('#2c1814'), cloakL=C('#6b4234'),
   hood=C('#5d4034'), armor=C('#4a2c24'), armorD=C('#241014'),
   armorL=C('#7d5a48'), sash=C('#7d2434'), skin=C('#5d4034'),
   eye=C('#ff5040'), boot=C('#170d10'), leg=C('#3d241c'), bulk=1.25),
 'ember': cfg(scale=1.12, body='brute', head='chimney', weapon='hammer',
   cloak=C('#5d4034'), cloakD=C('#2c1c16'), cloakL=C('#8a6a52'),
   hood=C('#5d4034'), armor=C('#4a342c'), armorD=C('#2c1810'),
   armorL=C('#8a6a52'), sash=C('#ff7a30'), skin=C('#5d4034'),
   eye=C('#ffb066'), boot=C('#1c1210'), leg=C('#33241e'), bulk=1.22,
   core=C('#ffb066')),
 'shade': cfg(scale=1.0, body='flyer', head='split', weapon='claws',
   cloak=C('#1d1233'), cloakD=C('#0d0716'), cloakL=C('#3d2666'),
   hood=C('#0d0716'), armor=C('#3d2666'), armorD=C('#170d29'),
   armorL=C('#6a4f96'), sash=C('#a678ff'), skin=C('#e9dcff'),
   eye=C('#c4a6ff'), boot=C('#0d0716'), leg=C('#241638'), wings=True,
   core=C('#a678ff')),
 'dummy': cfg(scale=1.0, body='dummy', head='dummy', weapon='none',
   cloak=C('#a8894f'), cloakD=C('#7d6234'), cloakL=C('#c9a85e'),
   hood=C('#c9a85e'), armor=C('#a8894f'), armorD=C('#7d6234'),
   armorL=C('#e2c98a'), sash=C('#7d1420'), skin=C('#c9a85e'),
   eye=C('#241a12'), boot=C('#3a2c20'), leg=C('#4c3b2e')),
 'shieldbearer': cfg(scale=1.06, head='plume', weapon='spear', shield=True,
   cloak=C('#5d1622'), cloakD=C('#380d16'), cloakL=C('#7d2434'),
   hood=C('#57637a'), armor=C('#4a5468'), armorD=C('#2c3342'),
   armorL=C('#8a97ae'), sash=C('#c49a3f'), skin=C('#caa27e'),
   eye=C('#ffb040'), boot=C('#1c222e'), leg=C('#3c4454'), cape='cloak'),
 'brute': cfg(scale=1.16, body='brute', head='horned', weapon='greatsword',
   cloak=C('#2c2438'), cloakD=C('#17131f'), cloakL=C('#55466a'),
   hood=C('#6e5f4c'), armor=C('#55466a'), armorD=C('#2c2438'),
   armorL=C('#77688f'), sash=C('#c49a3f'), skin=C('#6e5f4c'),
   eye=C('#ffb040'), boot=C('#241a30'), leg=C('#3a3049'), bulk=1.28,
   cape='cloak'),
 'wraith': cfg(scale=.98, body='flyer', head='hood', weapon='rustsword',
   cloak=C('#33234f'), cloakD=C('#1a1230'), cloakL=C('#4a3570'),
   hood=C('#1a1230'), armor=C('#4a3570'), armorD=C('#241a38'),
   armorL=C('#6a4f96'), sash=C('#7fd4ff'), skin=C('#0d0a18'),
   hair=C('#4a3570'), eye=C('#7fd4ff'), boot=C('#1a1230'),
   leg=C('#241638'), wings=True),
}
BOSSES = {
 'frost-guardian': cfg(scale=1.34, head='horned', weapon='greatsword',
   shield=True, cloak=C('#2c445e'), cloakD=C('#16283c'),
   cloakL=C('#4a6a8a'), hood=C('#8a7c62'), armor=C('#4a5468'),
   armorD=C('#2c3342'), armorL=C('#bfe0ff'), sash=C('#7fb6e8'),
   skin=C('#8a7c62'), eye=C('#ff3050'), boot=C('#1c222e'),
   leg=C('#3a4454'), bulk=1.18, cape='cloak', core=C('#ff3050'),
   trim=C('#bfe0ff')),
 'pale-bishop': cfg(scale=1.32, body='robe', head='mitre',
   weapon='sunstaff', cloak=C('#ddd2b8'), cloakD=C('#a89a78'),
   cloakL=C('#fffaf0'), hood=C('#f0e6cc'), armor=C('#e9e2cc'),
   armorD=C('#b8ab8a'), armorL=C('#fffaf0'), sash=C('#c49a3f'),
   skin=C('#e8ddc8'), eye=C('#ff3050'), boot=C('#4a3a28'),
   leg=C('#8a7a5e'), trim=C('#c49a3f'), core=C('#ffe9a8')),
 'ashen-warden': cfg(scale=1.36, body='brute', head='chimney',
   weapon='hammer', cloak=C('#453026'), cloakD=C('#1c1210'),
   cloakL=C('#7d5a48'), hood=C('#6b4c3c'), armor=C('#5d4034'),
   armorD=C('#241612'), armorL=C('#8a6a52'), sash=C('#ff7a30'),
   skin=C('#5d4034'), eye=C('#ffb066'), boot=C('#1c1210'),
   leg=C('#33241e'), bulk=1.24, cape='cloak', core=C('#ffb066')),
 'abyss-sovereign': cfg(scale=1.34, body='flyer', head='crown',
   weapon='voidblade', cloak=C('#241638'), cloakD=C('#0d0716'),
   cloakL=C('#3d2666'), hood=C('#170d29'), armor=C('#3d2666'),
   armorD=C('#170d29'), armorL=C('#7a52c9'), sash=C('#a678ff'),
   skin=C('#e9dcff'), eye=C('#c4a6ff'), boot=C('#0d0716'),
   leg=C('#241638'), wings=True, core=C('#a678ff'), trim=C('#c4a6ff')),
}

def boot_draw(f, foot, c):
    x, y = foot
    f.rect(x - 3.4, y, 7, 6, c['boot'])
    f.rect(x - 3.4, y + 4, 7, 2, c['armorD'])
    f.rect(x - 1, y, 8.4, 3, c['boot'])  # toe forward

def head_draw(f, c, hx, hy, p):
    """hx,hy = head centre. Distinct headgear per archetype."""
    kind = c['head']
    if kind == 'dummy':
        f.rect(hx - 8, hy - 8, 16, 17, c['skin'])
        f.rect(hx - 8, hy + 5, 16, 4, c['armorL'])
        f.rect(hx - 4, hy + 1, 3, 3, c['eye']); f.rect(hx + 3, hy + 1, 3, 3, c['eye'])
        f.line((hx - 4, hy - 5), (hx + 5, hy - 4), 2, c['cloakD'])
        for i in range(7):
            f.line((hx - 8 + i * 3, hy + 9), (hx - 11 + i * 4, hy + 16 + (i % 3) * 3),
                   2, c['armorL'])
        return
    if kind in ('antlers', 'horned', 'crown', 'plume', 'chimney'):
        pass  # drawn after skull/helm below where needed
    # hood / helm mass
    if kind == 'hood':
        f.poly([(hx - 11, hy - 8), (hx - 10, hy + 7), (hx - 3, hy + 13),
                (hx + 7, hy + 11), (hx + 11, hy + 2), (hx + 9, hy - 8),
                (hx, hy - 11)], c['hood'])
        f.line((hx - 9, hy + 7), (hx - 3, hy + 13), 2.2, c['cloakL'])
        f.line((hx - 3, hy + 13), (hx + 7, hy + 11), 2.2, c['cloakL'])
        f.rect(hx - 1, hy - 7, 9, 14, C('#0d0a14'))
        f.rect(hx + 1.6, hy, 3.8, 2.8, c['eye']); f.rect(hx + 6.8, hy, 2.6, 2.8, c['eye'])
        # white hair escaping the hood (hero identity)
        f.line((hx + 8, hy + 4), (hx + 10.5, hy - 8 - p['cloak'] * .2), 2.4, c['hair'])
        f.line((hx - 5, hy - 2), (hx - 8.5 - p['cloak'] * .3, hy - 12), 2.4, c['hair'])
        f.line((hx + 5, hy + 8), (hx + 8, hy - 4), 1.8, c['hair'])
        return
    if kind == 'skull':
        f.rect(hx - 6.5, hy - 7, 13, 14, c['skin'])
        f.rect(hx - 6.5, hy + 4, 13, 3, C('#e8e2cc'))
        f.rect(hx + 1, hy - 1, 3.4, 3.4, c['eye']); f.rect(hx - 4.5, hy - 1, 2.6, 3.4, c['eye'])
        f.rect(hx - 4, hy - 7, 8.5, 2.4, C('#9a927c'))
        for i in range(4): f.rect(hx - 4 + i * 2.2, hy - 7, 1.1, 3.4, INK)
        f.line((hx - 6, hy + 6), (hx - 10, hy - 5), 2.2, c['hair'])
        f.line((hx - 3, hy + 7), (hx - 6, hy - 8), 1.8, c['hair'])
        return
    if kind == 'mask' or kind == 'split':
        f.poly([(hx - 10, hy - 9), (hx - 7, hy + 8), (hx, hy + 14),
                (hx + 7, hy + 8), (hx + 10, hy - 9)], c['hood'])
        if kind == 'split':
            f.rect(hx - 6, hy - 6, 6, 12, C('#e9dcff'))
            f.rect(hx, hy - 6, 6, 12, C('#241638'))
        else:
            f.rect(hx - 5.5, hy - 6, 11, 12, c['skin'])
        f.rect(hx + 1.5, hy, 3.2, 2.6, c['eye']); f.rect(hx - 4.5, hy, 2.4, 2.6, c['eye'])
        f.rect(hx - 1, hy - 5.5, 2, 4.5, c['sash'])
        return
    if kind == 'mitre':
        f.rect(hx - 5.5, hy - 6, 11, 11, c['skin'])
        f.rect(hx + 1.5, hy - 1, 3.2, 2.4, c['eye']); f.rect(hx - 4.5, hy - 1, 2.4, 2.4, c['eye'])
        f.poly([(hx - 9, hy + 3), (hx - 6, hy + 22), (hx, hy + 30),
                (hx + 6, hy + 22), (hx + 9, hy + 3)], c['hood'])
        f.rect(hx - 2, hy + 6, 4, 20, c['trim'] or c['gold'])
        f.rect(hx - 6.5, hy + 15, 13, 3.4, c['trim'] or c['gold'])
        f.rect(hx - 9, hy + 2, 18, 3.4, c['trim'] or c['gold'])
        return
    # helm family: antlers / chimney / horned / crown / plume
    f.rect(hx - 8.5, hy - 8, 17, 16, c['hood'])
    f.rect(hx - 8.5, hy + 4, 17, 4, c['armorL'])
    f.rect(hx - 6.5, hy - 5, 13, 6, C('#140d14'))
    f.rect(hx + 1, hy - 3.4, 3.6, 3, c['eye']); f.rect(hx - 5.5, hy - 3.4, 2.8, 3, c['eye'])
    f.glow(hx + 2, hy - 2, 8, c['eye'], 60)
    if kind == 'antlers':
        for sgn in (1, -1):
            f.line((hx + sgn * 6, hy + 7), (hx + sgn * 16, hy + 23), 4, C('#b8ab90'))
            f.line((hx + sgn * 11, hy + 15), (hx + sgn * 19, hy + 18), 3, C('#b8ab90'))
            f.line((hx + sgn * 14, hy + 20), (hx + sgn * 15, hy + 28), 2.4, C('#cfc8b4'))
    elif kind == 'horned':
        for sgn in (1, -1):
            f.poly([(hx + sgn * 6, hy + 5), (hx + sgn * 18, hy + 20),
                    (hx + sgn * 9, hy)], C('#b8ab90'))
            f.poly([(hx + sgn * 7, hy + 4), (hx + sgn * 15, hy + 16),
                    (hx + sgn * 9, hy + 1)], C('#8a7a5e'))
        f.rect(hx - 2, hy - 9, 4.4, 5, c['gold'])
    elif kind == 'chimney':
        f.rect(hx - 8, hy + 8, 16, 15, C('#33241e'))
        f.rect(hx - 11, hy + 21, 22, 5, C('#241612'))
        f.rect(hx - 3, hy + 11, 6, 9, C('#ffb066'))
        f.glow(hx, hy + 16, 11, C('#ff8a3a'), 90)
    elif kind == 'crown':
        for i in range(-2, 3):
            cx2, ch = hx + i * 7, 19 - abs(i) * 4
            f.poly([(cx2 - 4, hy + 7), (cx2, hy + 7 + ch), (cx2 + 4, hy + 7)],
                   C('#7a52c9'))
            f.line((cx2, hy + 9), (cx2, hy + 5 + ch), 1.8, C('#e9dcff'))
    elif kind == 'plume':
        for i in range(5):
            f.line((hx - i * 1.8, hy + 8),
                   (hx - 7 - i * 2.6, hy + 17 + i * 1.1 + math.sin(i * 1.7) * 1.4),
                   3.4, C('#a02030') if i % 2 == 0 else C('#7d2434'))

def weapon_draw(f, c, p, hand, ang, front=True):
    w = c['weapon']
    if w in WEAPON_ART:
        a = WEAPON_ART[w]
        return draw_blade(f, hand, ang, a['len'], a['width'], a['blade'],
                          a['edge'], a['shine'], a['grip'], a['guard'],
                          a['gem'], a['trail'], p['trail'] if front else -p['trail'] * .7)
    dx, dy = math.sin(ang), math.cos(ang)
    if w in ('staff', 'sunstaff'):
        tip = (hand[0] + dx * 40, hand[1] + dy * 40)
        f.line((hand[0] - dx * 16, hand[1] - dy * 16), tip, 3.6, C('#4a3423'))
        if w == 'staff':
            r = 5 + p['glow'] * 6
            f.glow(tip[0], tip[1], r * 2.3, C('#b060ff'), 90 + p['glow'] * 130)
            f.ellipse(tip[0], tip[1], r * .62, r * .62, C('#c99aff'))
            f.ellipse(tip[0], tip[1], 2.2, 2.2, C('#ffffff'))
        else:
            r = 6 + p['glow'] * 5
            f.glow(tip[0], tip[1], r * 2.5, C('#ffcd6e'), 100 + p['glow'] * 130)
            for i in range(8):
                a2 = i * math.pi / 4 + .4
                f.line((tip[0] + math.cos(a2) * r * .7, tip[1] + math.sin(a2) * r * .7),
                       (tip[0] + math.cos(a2) * r * 1.3, tip[1] + math.sin(a2) * r * 1.3),
                       2.4, C('#e8c877'))
            f.ellipse(tip[0], tip[1], r * .55, r * .55, C('#ffe9a8'))
            f.ellipse(tip[0], tip[1], 2.2, 2.2, C('#ffffff'))
        return tip
    if w == 'club':
        tip = (hand[0] + dx * 44, hand[1] + dy * 44)
        if p['trail']:
            f.poly([hand, tip, (hand[0] + math.sin(ang - p['trail'] * .5) * 44,
                                hand[1] + math.cos(ang - p['trail'] * .5) * 44)],
                   (255, 128, 100, 70))
        f.line(hand, tip, 7.5, C('#33181c')); f.line(hand, tip, 3.4, C('#5d3430'))
        for i in range(1, 5):
            fr = i / 4; cx, cy = hand[0] + (tip[0] - hand[0]) * fr, hand[1] + (tip[1] - hand[1]) * fr
            f.poly([(cx - 3, cy), (cx + 8, cy + 7), (cx + 3, cy - 3)], C('#cfc8b4'))
        if p['glow'] > 0: f.glow(tip[0], tip[1], 13, C('#ff5040'), int(160 * p['glow']))
        return tip
    if w == 'hammer':
        tip = (hand[0] + dx * 42, hand[1] + dy * 42)
        if p['trail']:
            f.poly([hand, tip, (hand[0] + math.sin(ang - p['trail'] * .5) * 42,
                                hand[1] + math.cos(ang - p['trail'] * .5) * 42)],
                   (255, 150, 70, 70))
        f.line(hand, tip, 5, C('#3a2c20'))
        f.rect(tip[0] - 12, tip[1] - 9, 24, 18, C('#33241e'))
        f.rect(tip[0] - 12, tip[1] + 5, 24, 4.4, C('#6b4c3c'))
        f.rect(tip[0] - 3.4, tip[1] - 3.4, 7, 7, C('#ffb066'))
        f.glow(tip[0], tip[1], 15, C('#ff8232'), int(80 + 140 * p['glow']))
        return tip
    if w == 'claws':
        tip = hand
        for i in (-1, 0, 1):
            a2 = ang + i * .24
            t2 = (hand[0] + math.sin(a2) * 31, hand[1] + math.cos(a2) * 31)
            if p['trail']:
                f.poly([hand, t2, (hand[0] + math.sin(a2 - p['trail'] * .45) * 31,
                                   hand[1] + math.cos(a2 - p['trail'] * .45) * 31)],
                       (167, 120, 255, 60))
            f.line(hand, t2, 3.4, C('#a678ff'))
            f.ellipse(t2[0], t2[1], 2.2, 2.2, C('#e9dcff'))
            tip = t2
        return tip
    if w == 'spear':
        tip = (hand[0] + dx * 52, hand[1] + dy * 52)
        f.line((hand[0] - dx * 20, hand[1] - dy * 20), tip, 4, C('#3a2c1c'))
        nx, ny = -dy, dx
        f.poly([(tip[0] + nx * 3.4, tip[1] + ny * 3.4),
                (tip[0] + dx * 11, tip[1] + dy * 11),
                (tip[0] - nx * 3.4, tip[1] - ny * 3.4)], C('#d7e2f0'))
        return tip
    return hand

def draw_character(w, h, anchor, c, p, weapon_override=None):
    f = Fig(w, h, anchor, c['scale'])
    if weapon_override: c = dict(c, weapon=weapon_override)
    bob, sink = p['bob'], p['sink']
    hip = (p['hipx'] + p['lean'] * .3, 27 - p['crouch'] + bob - sink)
    sh = (p['hipx'] + p['lean'], 45 - p['crouch'] + bob - sink)
    head = (sh[0] + p['head'][0], sh[1] + 9 + p['head'][1])
    bulk = c['bulk']
    # dash afterimages (baked ghosts trailing -x)
    # cloak / cape / wings behind everything
    sway = p['cloak']; lift = p['cloakLift']
    if c['wings']:
        flap = p['wing']
        for sgn, col in ((1, c['cloakD']), (.72, c['cloakL'])):
            f.poly([(sh[0] - 2, sh[1] + 2),
                    (sh[0] - 34 * sgn, sh[1] + 12 + flap),
                    (sh[0] - 24 * sgn, sh[1] - 4),
                    (sh[0] - 33 * sgn, sh[1] - 12 + flap * .6),
                    (sh[0] - 6, sh[1] - 8)], col)
    if c['cape']:
        hemY = 3 + lift - sink
        pts = [(sh[0] - 3, sh[1] + 2)]
        for i in range(5):
            fr = i / 4
            pts.append((sh[0] - 7 - sway * fr - (3.4 if i % 2 else 0) - fr * 5,
                        mix(sh[1] + 2, hemY, fr) + (2.4 if i % 2 else 0)))
        pts += [(sh[0] + 3, hemY + 3), (sh[0] + 7, mix(sh[1], hemY, .5)),
                (sh[0] + 6, sh[1] + 2)]
        f.poly([(x - 1.6, y - 1) for x, y in pts], INK)
        f.poly(pts, c['cloakD'])
        f.poly([(x + 2.2, y + 1.2) for x, y in pts[1:]], c['cloak'])
        for i in range(1, 4):
            fr = i / 4
            f.line((sh[0] - 2, sh[1] - 2),
                   (sh[0] - 5 - sway * fr, mix(sh[1], hemY, fr + .2)),
                   1.3, c['cloakD'])
        f.line((sh[0] - 5, sh[1]), (pts[4][0] + 2, hemY + 2), 2, c['cloakL'])
    if c['body'] == 'dummy':
        wob = p['lean']
        f.rect(-3.4, 0, 7, 46, C('#4c3b2e')); f.rect(-3.4, 0, 2.2, 46, C('#8a6a42'))
        f.rect(-22, 0, 44, 5, C('#3a2c20')); f.rect(-22, 3.4, 44, 1.8, C('#eef4fc'))
        f.line((-24 + wob, 38), (24 + wob, 38), 6, C('#6b4e30'))
        f.poly([(-13 + wob, 44), (13 + wob, 44), (10, 12), (-10, 12)], c['cloak'])
        f.poly([(-13 + wob, 44), (wob, 44), (-2, 12), (-10, 12)], c['cloakL'])
        for i in range(5):
            f.line((-11 + wob, 40 - i * 6), (11 + wob, 44 - i * 6), 2, c['cloakD'])
        f.rect(-13 + wob, 27, 26, 5, c['sash']); f.rect(-2.4 + wob, 12, 5, 32, c['sash'])
        head_draw(f, c, wob, 54, p)
        if p['stars'] > 0:
            for i in range(3):
                f.ellipse(wob - 10 + i * 10, 72 + math.sin(i * 2.1) * 2.4,
                          2.4, 2.4, C('#ffe9a8'))
        if p['slash'] > 0:
            f.line((-8 + wob, 42), (4 + wob, 24), 2.6,
                   (200, 30, 40, int(200 * p['slash'])))
        f.outline()
        return finish(f, p)
    # back arm
    handB = (p['handB'][0] + p['hipx'], p['handB'][1] + bob - sink - p['crouch'] * .35)
    f.limb((sh[0] - 2, sh[1] - 1), handB, 5 * bulk, c['armorD'], INK)
    if c['weapon'] == 'daggers' or (weapon_override == 'daggers'):
        weapon_draw(f, c, p, handB, p['angB'], front=False)
    f.ellipse(handB[0], handB[1], 2.8, 2.8, c['skin'])
    # legs / robe / flyer tail
    if c['body'] in ('robe', 'flyer'):
        hemY = (2 if c['body'] == 'robe' else -6 + lift) - sink
        sway2 = sway * .7
        pts = [(sh[0] - 9 * bulk, sh[1] + 1), (sh[0] + 9 * bulk, sh[1] + 1)]
        for i in range(5):
            fr = i / 4
            pts.append((sh[0] + 13 - i * 6.5 - sway2 * fr,
                        hemY + (3.4 if i % 2 else 0) + fr * 1.5))
        f.poly(pts, c['cloak'])
        f.poly([(sh[0] - 9 * bulk, sh[1] + 1), (sh[0] - 1, sh[1] + 1),
                (sh[0] - 5 - sway2, hemY + 2), (sh[0] - 13 - sway2, hemY + 2)],
               c['cloakL'] if c['body'] == 'robe' else c['cloakD'])
        for i in range(3):
            fx = sh[0] - 6 + i * 6
            f.line((fx, sh[1] - 6), (fx - sway2 * .7 - 2, hemY + 4), 1.6,
                   c['cloakD'])
        f.line((sh[0] - 12 - sway2, hemY + 2.4), (sh[0] + 12 - sway2 * .4, hemY + 2.4),
               2, c['cloakD'])
        if c['trim']:
            f.line((sh[0] + 1, sh[1] - 2), (sh[0] + 1 - sway2 * .5, hemY + 5),
                   2.6, c['trim'])
        f.rect(sh[0] - 8 * bulk, hip[1] - 1, 16 * bulk, 3.6, c['sash'])
        if c['body'] == 'flyer':
            for i in range(4):
                f.rect(sh[0] - 9 + i * 6 - sway2 * .6, hip[1] - 12 - (i % 2) * 8,
                       3, 3, c['sash'])
            f.glow(sh[0] - sway2, hemY + 4, 17, c['sash'], 70)
    else:
        for foot, knee, dark in ((p['footB'], p['kneeB'], True),
                                 (p['footF'], p['kneeF'], False)):
            fx, fy = foot[0] + p['hipx'], foot[1] - sink
            kx = (hip[0] + fx) / 2 + knee
            ky = (hip[1] + fy) / 2 - 1
            f.limb(hip, (kx, ky), 6.4 * bulk, INK if dark else c['leg'], INK)
            f.limb((kx, ky), (fx, fy + 4), 5.4 * bulk,
                   c['leg'] if dark else c['armorD'], INK,
                   None if dark else c['armorL'])
            f.rect(kx - 3, ky - 2.4, 6, 5, c['armorD'] if dark else c['armorL'])
            boot_draw(f, (fx, fy), c)
            if dark:  # back leg drawn before torso; front after (below)
                pass
    # torso
    if c['body'] != 'robe' and c['body'] != 'flyer':
        f.poly([(sh[0] - 8.5 * bulk, sh[1]), (sh[0] + 8.5 * bulk, sh[1] + 1),
                (hip[0] + 7.5 * bulk, hip[1] - 1), (hip[0] - 7.5 * bulk, hip[1] - 1)],
               c['armorD'])
        f.poly([(sh[0] - 6.5 * bulk, sh[1] + 1), (sh[0] + 7.5 * bulk, sh[1] + 2),
                (hip[0] + 6.5 * bulk, hip[1]), (hip[0] - 5.5 * bulk, hip[1])],
               c['armor'])
        f.poly([(sh[0] - 6.5 * bulk, sh[1] + 1), (sh[0] + 1, sh[1] + 1),
                (hip[0] - 1, hip[1]), (hip[0] - 5.5 * bulk, hip[1])], c['armorL'])
        if c['body'] == 'brute':
            for i in range(3):
                f.rect(sh[0] - 13 * bulk, sh[1] - 7 - i * 6.4, 26 * bulk, 2.2,
                       c['armorD'])
            if c['core']:
                f.glow(sh[0], sh[1] - 11, 15, c['core'], 110)
                f.rect(sh[0] - 6, sh[1] - 17, 12, 12, C('#2c1810'))
                for i in range(3):
                    f.rect(sh[0] - 4, sh[1] - 15 + i * 4, 8, 2.2, c['core'])
        else:
            f.line((sh[0] + 6, sh[1] - 5), (hip[0] - 5, hip[1] + 2), 4.4, c['sash'])
            f.line((sh[0] + 6, sh[1] - 2), (hip[0] - 5, hip[1] + 5), 1.4, c['gold'])
            if c['core']:
                f.glow(sh[0] + 2, sh[1] - 11, 14, c['core'], 120)
                f.ellipse(sh[0] + 2, sh[1] - 11, 4.4, 4.4, c['core'])
                f.ellipse(sh[0] + 2, sh[1] - 11, 2, 2, C('#ffffff'))
        f.rect(hip[0] - 8.5 * bulk, hip[1] - 2.4, 17 * bulk, 4.4, C('#3a2a1c'))
        f.rect(hip[0] + 1, hip[1] - 2.4, 5.4, 4.4, c['gold'])
        for i in (-1, 0, 1):
            cx2 = hip[0] + i * 6.4 * bulk
            f.poly([(cx2 - 3.2, hip[1] - 2), (cx2 + 3.2, hip[1] - 2),
                    (cx2 + 2.2, hip[1] - 9.4), (cx2 - 2.2, hip[1] - 9.4)],
                   c['armor'] if i == 0 else c['armorD'])
        # front leg over tassets (redrawn crisp)
        foot, knee = p['footF'], p['kneeF']
        fx, fy = foot[0] + p['hipx'], foot[1] - sink
        kx, ky = (hip[0] + fx) / 2 + knee, (hip[1] + fy) / 2 - 1
        f.limb(hip, (kx, ky), 6.4 * bulk, c['leg'], INK)
        f.limb((kx, ky), (fx, fy + 4), 5.4 * bulk, c['armorD'], INK, c['armorL'])
        f.rect(kx - 3, ky - 2.4, 6, 5, c['armorL'])
        boot_draw(f, (fx, fy), c)
    head_draw(f, c, head[0], head[1], p)
    # scarf clasp
    f.rect(sh[0] - 7.5, sh[1] + 1, 15, 4, c['cloakD'])
    f.rect(sh[0] + 2, sh[1] + 1, 4.4, 4.4, c['gold'])
    # front arm + pauldron + weapon
    hand = (p['hand'][0] + p['hipx'], p['hand'][1] + bob - sink - p['crouch'] * .35)
    elb = ((sh[0] + hand[0]) / 2 + 2.5, (sh[1] + hand[1]) / 2 - 6)
    f.limb((sh[0] + 4, sh[1] - 1), elb, 6 * bulk, c['armor'], INK, c['armorL'])
    f.limb(elb, hand, 5 * bulk, c['armorD'], INK)
    for i in range(3):
        f.rect(sh[0] - 5.5 + i * 1.2, sh[1] - 3 + i * 4.2 - 8.4,
               (13.5 - i * 2.2) * bulk, 4.2, c['armorL'] if i == 2 else c['armor'])
    f.rect(sh[0] + 4.4, sh[1] + 3.4, 3.2, 3.2, c['gold'])
    f.capture_outline()
    tip = weapon_draw(f, c, p, hand, p['ang'])
    f.ellipse(hand[0], hand[1], 3.2, 3.2, c['skin'])
    f.rect(hand[0] - 3.2, hand[1] + 1.2, 6.4, 2.2, c['armorD'])
    if c['shield']:
        drop = p['sink'] * 1.6 + (10 if p['stars'] > 0 else 0)
        sx0, sx1 = sh[0] + 11, sh[0] + 29
        sy1, sy0 = 52 + bob - drop, 3 - drop * .4
        trim = c['trim'] or c['gold']
        f.poly([(sx0, sy1), (sx1, sy1), (sx1, sy0 + 9), ((sx0 + sx1) / 2, sy0),
                (sx0, sy0 + 9)], c['armorD'])
        f.poly([(sx0 + 2, sy1 - 2), (sx1 - 2, sy1 - 2), (sx1 - 2, sy0 + 10),
                ((sx0 + sx1) / 2, sy0 + 3), (sx0 + 2, sy0 + 10)], c['armor'])
        f.poly([(sx0 + 2, sy1 - 2), ((sx0 + sx1) / 2, sy1 - 2),
                ((sx0 + sx1) / 2, sy0 + 3), (sx0 + 2, sy0 + 10)], c['armorL'])
        f.line((sx0 + 1, sy1 - 1), (sx1 - 1, sy1 - 1), 3, trim)
        cx2 = (sx0 + sx1) / 2
        f.rect(cx2 - 2, sy0 + 12, 4, 30, trim)
        f.rect(cx2 - 7, sy0 + 30, 14, 4.4, trim)
        f.ellipse(cx2, sy0 + 32, 3.4, 3.4, c['sash'])
        if p['glow'] > 0:
            f.glow(cx2, sy0 + 30, 16, trim, int(150 * p['glow']))
    # baked effects
    if p['flask'] > 0:
        fx, fy = hand[0] + 1, hand[1] + 4
        f.glow(fx, fy + 4, 14, C('#ffd98a'), int(110 * p['flask']))
        f.rect(fx - 3.4, fy, 7, 9, C('#7d1420'))
        f.rect(fx - 1.4, fy + 9, 3.4, 3.4, c['gold'])
        f.rect(fx - 2.2, fy + 2, 2.4, 5, C('#e0485a'))
    if p['shieldArc'] > 0:
        for i in range(9):
            a2 = -1.05 + i * .26
            f.ellipse(hand[0] + 9 + math.cos(a2) * 4, hand[1] + 8 + math.sin(a2) * 21,
                      1.9, 1.9, (207, 228, 255, int(190 * p['shieldArc'])))
    if p['spark'] > 0:
        sx, sy = hand[0] + 10, hand[1] + 14
        f.glow(sx, sy, 12 * p['spark'] + 5, C('#ffe9a8'), int(150 * p['spark']))
        for i in range(8):
            a2 = i * math.pi / 4 + .3
            r1, r2 = 4, 9 + 11 * p['spark']
            f.line((sx + math.cos(a2) * r1, sy + math.sin(a2) * r1),
                   (sx + math.cos(a2) * r2, sy + math.sin(a2) * r2),
                   2.2, C('#ffe9a8'))
    if p['stars'] > 0:
        for i in range(3):
            sx = head[0] - 10 + i * 10
            sy = head[1] + 17 + math.sin(i * 2.1) * 2.4
            f.ellipse(sx, sy, 2.4, 2.4, C('#ffe9a8'))
    if p['slash'] > 0:
        for i in range(3):
            f.line((sh[0] - 6 + i * 7, sh[1] + 4), (sh[0] + 2 + i * 7, sh[1] - 14),
                   2.6, (200, 30, 40, int(220 * p['slash'])))
    if p['dust'] > 0:
        for i in range(7):
            dx = -20 + i * 6.5
            f.ellipse(dx, 2.4 + (i % 3) * 2, 4.6 * p['dust'] + 1.6, 2.4,
                      (215, 226, 240, int(120 * p['dust'])))
    if p['motes'] > 0:
        for i in range(12):
            mx = -24 + (i * 37 % 48)
            my = 8 + (i * 23 % 44) * p['motes']
            f.rect(mx, my, 2, 2, (255, 233, 168, int(160 * p['motes'])))
    f.outline()
    return finish(f, p)

def finish(f, p):
    img = f.img
    if p['alpha'] < 1:
        a = img.split()[3].point(lambda v: int(v * p['alpha']))
        img.putalpha(a)
    return img

# ------------------------------------------------------------ hero anims
def cycle(n, fn):
    return [K(i / n, 'lin', **fn(i / n)) for i in range(n)] + [K(1, 'lin', **fn(0))]

def gait(stride, lift, lean, crouch, arm=6.0, cloak=10.0):
    def fn(ph):
        a = ph * math.pi * 2
        return dict(crouch=crouch + abs(math.sin(a)) * 2.2, lean=lean,
                    bob=abs(math.cos(a)) * 2.0,
                    footF=(math.sin(a) * stride, max(0, -math.cos(a)) * lift),
                    footB=(math.sin(a + math.pi) * stride,
                           max(0, math.cos(a)) * lift),
                    kneeF=6 + max(0, math.cos(a)) * 6,
                    kneeB=6 + max(0, -math.cos(a)) * 6,
                    hand=(11, 37 + math.sin(a * 2) * 1.8),
                    ang=.42 + math.sin(a) * .12,
                    handB=(-9 + math.sin(a) * arm, 28 + math.cos(a) * 2.4),
                    angB=-.2 + math.sin(a) * .3,
                    cloak=cloak + math.sin(a * 2) * 3, cloakLift=lift * .35,
                    head=(2.5, math.sin(a * 2) * .8))
    return fn

GUARD = dict()
def atk_keys(wind, hit, follow=None, ant=.28, act=.58):
    follow = follow or hit
    return [K(0, 'out', **GUARD), K(ant, 'in', **wind),
            K(act - .13, 'out', **hit), K(act, 'smooth', **follow),
            K(1, 'smooth', **GUARD)]

HERO_ANIMS = {}
def hanim(name, frames, fps, loop, keys, **meta):
    HERO_ANIMS[name] = dict(frames=frames, fps=fps, loop=loop, keys=keys,
                            **meta)

hanim('idle', 8, 7, True, cycle(8, lambda ph: dict(
    crouch=2 + math.sin(ph * 6.283) * 1.1, lean=1.6,
    hand=(12, 37 + math.sin(ph * 6.283) * 1.4),
    ang=.48 + math.sin(ph * 6.283) * .05,
    handB=(-9, 28 + math.sin(ph * 6.283 + 1) * 1.2),
    cloak=math.sin(ph * 6.283 + .7) * 3.4,
    head=(2, math.sin(ph * 6.283) * .7))))
hanim('walk', 8, 9, True, cycle(8, gait(11, 5, 3.5, 2.4, arm=5, cloak=6)))
hanim('run', 8, 13, True, cycle(8, gait(16, 9.5, 7, 3.2, arm=8, cloak=15)))
hanim('runStart', 4, 14, False, [
    K(0, 'out', crouch=5, lean=-2, footF=(6, 0), footB=(-13, 0), cloak=-4),
    K(.45, 'in', crouch=7, lean=9, footF=(13, 2), footB=(-16, 1),
      hand=(13, 34), ang=.7, cloak=12, dust=.6),
    K(1, 'smooth', crouch=3.4, lean=7, footF=(15, 6), footB=(-14, 3),
      cloak=15, dust=.3)])
hanim('runStop', 4, 12, False, [
    K(0, 'out', crouch=3.4, lean=7, footF=(15, 4), footB=(-13, 2), cloak=15),
    K(.5, 'out', crouch=6, lean=-3, footF=(16, 0), footB=(-8, 0),
      hand=(10, 35), ang=.3, cloak=-9, dust=.9),
    K(1, 'smooth', crouch=2.4, lean=1, footF=(10, 0), footB=(-10, 0),
      cloak=-2, dust=.3)])
hanim('turn', 4, 16, False, [
    K(0, 'out', crouch=4, lean=6, footF=(13, 0), footB=(-11, 2), cloak=13),
    K(.5, 'in', crouch=7.5, lean=-4, footF=(-4, 0), footB=(7, 3),
      hand=(6, 33), ang=-.5, handB=(8, 30), cloak=-16, dust=.7, head=(-1, -1)),
    K(1, 'smooth', crouch=3.4, lean=5, footF=(12, 2), footB=(-12, 0),
      cloak=9, dust=.3)])
hanim('jumpStart', 3, 18, False, [
    K(0, 'out', crouch=8, lean=4, footF=(11, 0), footB=(-11, 0),
      hand=(9, 31), ang=.9, cloak=5),
    K(.6, 'out', crouch=-1.5, lean=3, footF=(8, 3), footB=(-8, 2),
      hand=(12, 42), ang=.75, handB=(-11, 38), cloak=9, cloakLift=5, dust=.5),
    K(1, 'lin', crouch=0, lean=3.4, footF=(8, 7), footB=(-7, 4),
      hand=(12, 41), ang=.8, handB=(-11, 36), cloak=11, cloakLift=7)])
hanim('jumpRise', 3, 10, False, [
    K(0, 'smooth', crouch=0, lean=3.4, footF=(8, 7), footB=(-7, 4),
      hand=(12, 41), ang=.8, handB=(-11, 36), cloak=11, cloakLift=7),
    K(1, 'smooth', crouch=1.4, lean=2.6, footF=(9, 5), footB=(-8, 3),
      hand=(12, 39), ang=.62, handB=(-10, 33), cloak=8, cloakLift=5)])
hanim('jumpApex', 3, 8, False, [
    K(0, 'smooth', crouch=1.4, lean=2.6, footF=(9, 5), footB=(-8, 3),
      hand=(12, 39), ang=.62, cloak=8, cloakLift=5),
    K(.5, 'smooth', crouch=2.4, lean=2, footF=(10, 4), footB=(-9, 2),
      hand=(12, 38), ang=.5, handB=(-11, 31), cloak=5, cloakLift=6,
      head=(2, 1)),
    K(1, 'smooth', crouch=2.8, lean=3, footF=(10, 3), footB=(-8, 5),
      hand=(12, 37), ang=.3, cloak=3, cloakLift=8)])
hanim('fall', 4, 10, True, cycle(4, lambda ph: dict(
    crouch=3, lean=4.5, footF=(11, 2), footB=(-7, 9), kneeF=7, kneeB=10,
    hand=(13, 36), ang=-.25, handB=(-12, 41), cloak=-5 + math.sin(ph * 6.283) * 3,
    cloakLift=15 + math.sin(ph * 6.283) * 3, head=(2.5, -1))))
hanim('land', 4, 16, False, [
    K(0, 'out', crouch=9, lean=6, footF=(13, 0), footB=(-12, 0),
      hand=(11, 31), ang=.7, cloak=6, cloakLift=8, dust=.8),
    K(.55, 'out', crouch=5, lean=3.6, cloak=3, cloakLift=3, dust=.4),
    K(1, 'smooth', **GUARD)])
hanim('landHeavy', 6, 13, False, [
    K(0, 'out', crouch=14, lean=9, footF=(14, 0), footB=(-13, 0), kneeF=11,
      hand=(17, 12), ang=2.5, handB=(-13, 24), head=(3, -3), cloak=2,
      cloakLift=10, dust=1),
    K(.4, 'smooth', crouch=12, lean=8, hand=(16, 15), ang=2.4, dust=.8,
      head=(3, -2.6)),
    K(.75, 'out', crouch=6, lean=4, hand=(13, 29), ang=1.1, dust=.4),
    K(1, 'smooth', **GUARD)])
hanim('wallSlide', 4, 11, True, cycle(4, lambda ph: dict(
    crouch=4.5, lean=-3.5, footF=(9, 4), footB=(-13, 13), kneeB=9,
    hand=(11, 35), ang=.25, handB=(-14, 40), cloak=-8, cloakLift=13,
    dust=.55 + math.sin(ph * 6.283) * .3, head=(1, -1))))
hanim('wallJump', 4, 16, False, [
    K(0, 'out', crouch=8, lean=-5, footF=(6, 2), footB=(-14, 12),
      hand=(8, 33), ang=.1, cloak=-10, cloakLift=9, dust=.8),
    K(.5, 'out', crouch=0, lean=6, footF=(13, 8), footB=(-13, 2),
      hand=(13, 42), ang=.85, handB=(-12, 35), cloak=13, cloakLift=8),
    K(1, 'smooth', crouch=1.2, lean=3.6, footF=(9, 6), footB=(-8, 3),
      hand=(12, 40), ang=.7, cloak=10, cloakLift=6)])
# attacks: anticipation / impact / recovery synced to combat segments
hanim('light1', 8, 24, False, atk_keys(
    dict(crouch=4.5, lean=-4.5, hand=(1, 47), ang=-2.35, handB=(-13, 30),
         footF=(8, 0), footB=(-12, 0), cloak=-6, head=(1, 0)),
    dict(crouch=5, lean=8.5, hand=(17, 33), ang=1.18, handB=(-15, 27),
         footF=(14, 0), footB=(-11, 0), cloak=13, trail=1.15),
    dict(crouch=4.4, lean=7, hand=(16, 31), ang=1.32, cloak=11, trail=.5)),
    seg=[.28, .58], impact=4, trailHook=[.28, .58])
hanim('light2', 8, 24, False, atk_keys(
    dict(crouch=5.5, lean=6, hand=(17, 25), ang=2.0, handB=(-12, 34),
         footF=(13, 0), footB=(-10, 0), cloak=10),
    dict(crouch=2.5, lean=-2.5, hand=(9, 46), ang=-1.6, handB=(-14, 26),
         footF=(11, 0), footB=(-12, 0), cloak=-9, trail=-1.15),
    dict(crouch=3, lean=-1, hand=(8, 47), ang=-1.85, cloak=-8, trail=-.5)),
    seg=[.28, .58], impact=4, trailHook=[.28, .58])
hanim('light3', 10, 22, False, atk_keys(
    dict(crouch=6, lean=-6, hand=(-2, 38), ang=-1.2, handB=(10, 30),
         footF=(7, 0), footB=(-13, 0), cloak=-11, head=(0, -1)),
    dict(crouch=6.5, lean=12, hand=(26, 35), ang=1.55, handB=(-17, 25),
         footF=(17, 0), footB=(-12, 1), cloak=17, trail=1.35, dust=.5),
    dict(crouch=5.5, lean=10.5, hand=(24, 33), ang=1.66, cloak=15, trail=.6),
    ant=.32, act=.6), seg=[.32, .6], impact=5, trailHook=[.32, .6])
hanim('light4', 8, 26, False, atk_keys(
    dict(crouch=6.5, lean=7, hand=(18, 22), ang=2.25, handB=(4, 42),
         angB=-1.8, footF=(13, 0), footB=(-10, 0), cloak=12),
    dict(crouch=2, lean=-4, hand=(11, 48), ang=-1.95, handB=(-6, 24),
         angB=1.9, footF=(11, 1), footB=(-12, 0), cloak=-12, trail=-1.3),
    dict(crouch=2.6, lean=-2.5, hand=(9, 49), ang=-2.1, cloak=-10, trail=-.6),
    ant=.26, act=.56), seg=[.26, .56], impact=4, trailHook=[.26, .56])
hanim('heavy', 12, 20, False, atk_keys(
    dict(crouch=8, lean=-8, hand=(-4, 54), ang=-2.85, handB=(-2, 48),
         footF=(7, 0), footB=(-14, 0), cloak=-13, head=(0, 1)),
    dict(crouch=10, lean=13, hand=(20, 24), ang=1.42, handB=(-18, 23),
         footF=(16, 0), footB=(-12, 2), cloak=19, trail=1.5, dust=1),
    dict(crouch=9, lean=11, hand=(19, 21), ang=1.6, cloak=16, trail=.7,
         dust=.7), ant=.36, act=.6),
    seg=[.36, .6], impact=7, trailHook=[.36, .6])
hanim('air', 8, 24, False, atk_keys(
    dict(crouch=1, lean=-3, hand=(1, 47), ang=-2.15, footF=(8, 6),
         footB=(-8, 4), cloak=-4, cloakLift=8),
    dict(crouch=3.5, lean=9, hand=(18, 34), ang=1.52, footF=(13, 3),
         footB=(-10, 7), cloak=13, cloakLift=10, trail=1.25),
    dict(crouch=3, lean=7.5, hand=(17, 32), ang=1.66, cloak=11,
         cloakLift=9, trail=.55), ant=.26, act=.56),
    seg=[.26, .56], impact=4, trailHook=[.26, .56])
hanim('plunge', 8, 20, False, [
    K(0, 'out', **GUARD),
    K(.18, 'in', crouch=0, lean=1, hand=(11, 50), ang=-.35,
      footF=(8, 7), footB=(-7, 5), cloak=2, cloakLift=12),
    K(.34, 'lin', crouch=2, lean=5, hand=(15, 26), ang=2.95,
      footF=(9, 12), footB=(-6, 16), kneeF=8, kneeB=11, cloak=-3,
      cloakLift=19, trail=.9, head=(2.5, -2)),
    K(.7, 'lin', crouch=2.5, lean=5.5, hand=(15, 24), ang=3.02,
      footF=(9, 13), footB=(-6, 17), cloak=-4, cloakLift=20, trail=.5),
    K(.82, 'out', crouch=12, lean=8, hand=(17, 13), ang=2.9,
      footF=(14, 0), footB=(-12, 0), dust=1, cloak=8, cloakLift=7),
    K(1, 'smooth', **GUARD)],
    seg=[.18, .82], impact=6, trailHook=[.18, .7])
hanim('roll', 8, 24, False, [
    K(0, 'lin', crouch=15, lean=7, footF=(7, 2), footB=(-7, 2), kneeF=13,
      kneeB=13, hand=(9, 22), ang=2.3, handB=(-6, 20), head=(3, -6),
      cloak=4, cloakLift=2, dust=.5),
    K(1, 'lin', crouch=15, lean=7, footF=(7, 2), footB=(-7, 2), kneeF=13,
      kneeB=13, hand=(9, 22), ang=2.3, handB=(-6, 20), head=(3, -6),
      cloak=4, cloakLift=2, dust=.3)], special='roll')
hanim('dash', 5, 22, False, [
    K(0, 'out', crouch=7, lean=13, footF=(15, 3), footB=(-17, 7),
      hand=(14, 32), ang=1.15, handB=(-15, 30), cloak=24, cloakLift=9,
      head=(3.5, -1.5)),
    K(.55, 'lin', crouch=7.5, lean=15, footF=(16, 5), footB=(-18, 9),
      hand=(15, 31), ang=1.3, cloak=27, cloakLift=10, head=(3.5, -1.5)),
    K(1, 'smooth', crouch=4, lean=8, footF=(13, 2), footB=(-12, 2),
      hand=(12, 35), ang=.65, cloak=16, cloakLift=5)], special='dash')
hanim('block', 4, 8, True, cycle(4, lambda ph: dict(
    crouch=5, lean=2.5, footF=(12, 0), footB=(-12, 0), hand=(16, 36),
    ang=.06, handB=(5, 31), cloak=3 + math.sin(ph * 6.283) * 2,
    shieldArc=.65 + math.sin(ph * 6.283) * .3, head=(2, -.6))))
hanim('parry', 6, 20, False, [
    K(0, 'out', crouch=5, lean=2.5, footF=(12, 0), footB=(-12, 0),
      hand=(16, 36), ang=.06, handB=(5, 31), shieldArc=.8),
    K(.3, 'in', crouch=6.5, lean=7, hand=(19, 38), ang=-.55,
      footF=(14, 0), footB=(-12, 0), spark=.55, shieldArc=1, cloak=8),
    K(.48, 'out', crouch=5.5, lean=9, hand=(20, 40), ang=-1.15,
      spark=1, shieldArc=.7, cloak=11),
    K(1, 'smooth', **GUARD)])
hanim('parryPerfect', 8, 18, False, [
    K(0, 'out', crouch=5, lean=2.5, footF=(12, 0), footB=(-12, 0),
      hand=(16, 36), ang=.06, handB=(5, 31), shieldArc=.9),
    K(.26, 'in', crouch=7.5, lean=9, hand=(20, 39), ang=-.7,
      footF=(15, 0), footB=(-13, 0), spark=.8, shieldArc=1, cloak=10),
    K(.42, 'out', crouch=6, lean=11, hand=(21, 43), ang=-1.35,
      spark=1.35, shieldArc=.8, cloak=14, head=(3, 1), motes=.5),
    K(.68, 'smooth', crouch=4, lean=6, hand=(16, 44), ang=-.9,
      spark=.55, cloak=9, motes=.8),
    K(1, 'smooth', **GUARD)])
hanim('hit', 5, 18, False, [
    K(0, 'out', crouch=4, lean=-8, hand=(5, 30), ang=-.85,
      footF=(7, 0), footB=(-13, 1), handB=(-14, 25), head=(0, -3),
      cloak=-10, slash=1),
    K(.45, 'smooth', crouch=5, lean=-6, hand=(6, 31), ang=-.7,
      head=(0.5, -2.6), cloak=-8, slash=.45),
    K(1, 'smooth', **GUARD)])
hanim('stagger', 8, 11, False, [
    K(0, 'out', crouch=7, lean=-9, hand=(4, 27), ang=-1.15,
      footF=(6, 0), footB=(-14, 0), handB=(-15, 22), head=(-1, -4.5),
      cloak=-11, stars=1),
    K(.4, 'smooth', crouch=8.5, lean=-7, hand=(5, 25), ang=-1.3,
      head=(-.5, -5), stars=1, cloak=-9),
    K(.75, 'smooth', crouch=5.5, lean=-3, hand=(8, 31), ang=-.6,
      head=(1, -2.5), stars=.6, cloak=-4),
    K(1, 'smooth', **GUARD)])
hanim('heal', 10, 11, False, [
    K(0, 'smooth', **GUARD),
    K(.3, 'smooth', crouch=13, lean=4, footF=(11, 0), footB=(-7, 0),
      kneeF=11, kneeB=2, hand=(8, 38), ang=2.9, handB=(3, 24),
      head=(2.5, -4), flask=.7, cloak=6),
    K(.55, 'smooth', crouch=14, lean=4.5, hand=(8, 41), ang=2.92,
      head=(2.5, -5), flask=1, motes=.7, cloak=7),
    K(.8, 'smooth', crouch=10, lean=3.5, hand=(9, 38), ang=2.6,
      flask=.6, motes=.9, head=(2.5, -3)),
    K(1, 'smooth', **GUARD)])
hanim('death', 12, 9, False, [
    K(0, 'out', crouch=6, lean=-8, hand=(5, 29), ang=-.9, head=(0, -3.5),
      footF=(7, 0), footB=(-13, 0), cloak=-10, slash=.7),
    K(.3, 'in', crouch=13, lean=-5, sink=4, hand=(7, 20), ang=1.6,
      head=(1, -6), footF=(11, 0), footB=(-9, 0), cloak=-4, dust=.6),
    K(.55, 'smooth', crouch=17, lean=2, sink=9, hand=(13, 10), ang=2.7,
      head=(3, -8), footF=(13, 0), footB=(-6, 0), cloak=3, motes=.4),
    K(.8, 'smooth', crouch=19, lean=5, sink=13, hand=(16, 6), ang=2.95,
      head=(4, -9.5), alpha=.72, motes=.85, cloak=6),
    K(1, 'lin', crouch=20, lean=6, sink=15, hand=(17, 4), ang=3.0,
      head=(4, -10), alpha=.34, motes=1, cloak=7)])
hanim('victory', 12, 10, False, [
    K(0, 'smooth', **GUARD),
    K(.25, 'out', crouch=5, lean=2, hand=(13, 44), ang=.15,
      handB=(-13, 33), head=(2, 1), cloak=8),
    K(.45, 'out', crouch=-1, bob=5, lean=1, footF=(10, 2), footB=(-10, 2),
      hand=(14, 52), ang=-.18, handB=(-15, 40), head=(2, 2.4),
      cloak=13, cloakLift=7, motes=.6, spark=.5),
    K(.68, 'smooth', crouch=1, bob=1.5, hand=(14, 51), ang=-.14,
      handB=(-14, 38), head=(2, 2), cloak=11, cloakLift=4, motes=.9),
    K(1, 'smooth', crouch=1.6, hand=(13, 49), ang=-.05,
      handB=(-13, 36), head=(2, 1.6), cloak=9, motes=.7)])

# ---------------------------------------------------------- enemy anims
def enemy_anims(c, boss=False):
    w = c['weapon']
    staff = w in ('staff', 'sunstaff')
    base_hand = (15, 33) if staff else (13, 34)
    base_ang = .18 if staff else .58
    G = dict(hand=base_hand, ang=base_ang, handB=(-9, 29), angB=-.1)
    def keys(*ks): return ks
    if staff:
        tele = [K(0, 'out', **G),
                K(.55, 'out', crouch=3.5, lean=-3, hand=(14, 44), ang=-.12,
                  glow=.65, cloak=-5, wing=6),
                K(1, 'smooth', crouch=4, lean=-4, hand=(14, 47), ang=-.2,
                  glow=1, cloak=-7, wing=8, head=(1.5, 1))]
        atk = [K(0, 'in', crouch=4, lean=-4, hand=(14, 47), ang=-.2, glow=1),
               K(.35, 'out', crouch=5.5, lean=8, hand=(19, 40), ang=.75,
                 glow=.4, spark=1.1, cloak=10, wing=-6),
               K(.6, 'smooth', crouch=5, lean=7, hand=(18, 38), ang=.9,
                 spark=.5, cloak=9),
               K(1, 'smooth', **G)]
    elif w == 'spear':
        tele = [K(0, 'out', hand=(14, 34), ang=.9),
                K(.55, 'out', crouch=5, lean=-5, hand=(8, 35), ang=1.42,
                  glow=.7, footF=(10, 0), footB=(-13, 0), cloak=-8),
                K(1, 'smooth', crouch=5.5, lean=-6, hand=(7, 35), ang=1.5,
                  glow=1, cloak=-9)]
        atk = [K(0, 'in', crouch=5.5, lean=-6, hand=(7, 35), ang=1.5, glow=.6),
               K(.32, 'out', crouch=6, lean=12, hand=(24, 35), ang=1.52,
                 footF=(16, 0), footB=(-13, 1), cloak=15, trail=1, dust=.6),
               K(.58, 'smooth', crouch=5.5, lean=10, hand=(22, 35), ang=1.5,
                 cloak=13),
               K(1, 'smooth', hand=(14, 34), ang=.9)]
    elif w == 'claws':
        tele = [K(0, 'out', **G),
                K(.55, 'out', crouch=4, lean=-5, hand=(4, 46), ang=-2.1,
                  glow=.7, wing=11, cloak=-8),
                K(1, 'smooth', crouch=4.5, lean=-6, hand=(2, 48), ang=-2.3,
                  glow=1, wing=13, cloak=-9)]
        atk = [K(0, 'in', crouch=4.5, lean=-6, hand=(2, 48), ang=-2.3, glow=.5),
               K(.34, 'out', crouch=5, lean=10, hand=(19, 31), ang=1.3,
                 trail=1.3, wing=-8, cloak=14),
               K(.6, 'smooth', crouch=4.5, lean=8, hand=(18, 29), ang=1.45,
                 trail=.6, cloak=12),
               K(1, 'smooth', **G)]
    else:  # sword / club / hammer / greatsword / voidblade overhead
        big = w in ('club', 'hammer', 'greatsword')
        tele = [K(0, 'out', **G),
                K(.55, 'out', crouch=5, lean=-6, hand=(2, 49), ang=-2.5,
                  glow=.65, footF=(8, 0), footB=(-13, 0), cloak=-9, wing=8),
                K(1, 'smooth', crouch=5.5, lean=-7.5, hand=(0, 52), ang=-2.72,
                  glow=1, cloak=-11, wing=10, head=(1, 1))]
        atk = [K(0, 'in', crouch=5.5, lean=-7.5, hand=(0, 52), ang=-2.72, glow=.5),
               K(.34, 'out', crouch=8.5 if big else 6, lean=12,
                 hand=(19, 27 if big else 31), ang=1.35, trail=1.4,
                 footF=(15, 0), footB=(-12, 1), cloak=16, dust=.8 if big else .4,
                 wing=-7),
               K(.6, 'smooth', crouch=7.5 if big else 5.5, lean=10,
                 hand=(18, 25 if big else 29), ang=1.5, trail=.6, cloak=14),
               K(1, 'smooth', **G)]
    anims = {}
    def add(name, frames, fps, loop, ks, **meta):
        anims[name] = dict(frames=frames, fps=fps, loop=loop, keys=list(ks),
                           **meta)
    add('idle', 4, 6, True, cycle(4, lambda ph: dict(
        crouch=2.4 + math.sin(ph * 6.283) * 1.1, lean=2.4,
        hand=(base_hand[0], base_hand[1] + math.sin(ph * 6.283) * 1.3),
        ang=base_ang + math.sin(ph * 6.283) * .06,
        cloak=math.sin(ph * 6.283 + .6) * 3.6,
        wing=math.sin(ph * 6.283) * 7, cloakLift=4 + math.sin(ph * 6.283) * 2,
        bob=math.sin(ph * 6.283) * 1.4 if c['body'] == 'flyer' else 0,
        head=(2, math.sin(ph * 6.283) * .6))))
    add('move', 6, 10, True, cycle(6, gait(12.5, 6, 5, 3, arm=6, cloak=11)))
    # gait hand/ang override for staff carriers
    if staff:
        for k in anims['move']['keys']:
            k[1]['hand'] = (15, 33); k[1]['ang'] = .18
    add('telegraph', 6, 9, False, tele, seg=[0, 1], impact=5,
        trailHook=None)
    add('attack', 6, 20, False, atk, seg=[0, .34], impact=2,
        trailHook=[0, .34])
    add('recover', 4, 8, False, [
        K(0, 'smooth', crouch=6, lean=8, hand=(17, 29), ang=1.25, cloak=11),
        K(.55, 'smooth', crouch=4.5, lean=4.5, hand=(15, 32), ang=.9, cloak=6),
        K(1, 'smooth', **G)])
    add('hurt', 3, 16, False, [
        K(0, 'out', crouch=4.5, lean=-8, hand=(6, 30), ang=-.7,
          head=(0, -3), cloak=-10, slash=1, wing=9),
        K(.5, 'smooth', crouch=5, lean=-6, hand=(7, 31), ang=-.5,
          head=(.5, -2.5), slash=.4, cloak=-8),
        K(1, 'smooth', **G)])
    add('stagger', 4, 9, False, [
        K(0, 'out', crouch=8, lean=-8, hand=(6, 27), ang=-1.0, stars=1,
          head=(-.5, -4.5), cloak=-10, sink=2, wing=6),
        K(.6, 'smooth', crouch=9, lean=-6.5, hand=(6, 25), ang=-1.2,
          stars=1, head=(0, -5), sink=3, cloak=-8),
        K(1, 'smooth', crouch=6, lean=-3, hand=(9, 30), ang=-.4,
          stars=.6, head=(1, -2.5), sink=1)])
    add('death', 8, 9, False, [
        K(0, 'out', crouch=6, lean=-8, hand=(6, 29), ang=-.8, slash=.8,
          head=(0, -3.5), cloak=-10),
        K(.35, 'in', crouch=13, lean=-4, sink=5, hand=(8, 19), ang=1.7,
          head=(1, -6), dust=.7, cloak=-3),
        K(.65, 'smooth', crouch=18, lean=3, sink=11, hand=(14, 9), ang=2.8,
          head=(3.5, -8.5), alpha=.68, motes=.7, cloak=4),
        K(1, 'lin', crouch=20, lean=6, sink=14, hand=(16, 5), ang=3.0,
          head=(4, -10), alpha=.3, motes=1, cloak=6)])
    if boss:
        add('cast', 6, 10, False, [
            K(0, 'out', **G),
            K(.45, 'out', crouch=3, lean=-3, hand=(15, 50), ang=-.25,
              glow=.9, cloak=-8, wing=10, head=(1.5, 1.5)),
            K(.7, 'smooth', crouch=3.5, lean=-2, hand=(15, 52), ang=-.3,
              glow=1.2, spark=.8, motes=.6, cloak=-9),
            K(1, 'smooth', crouch=4, lean=2, hand=(16, 44), ang=.1,
              glow=.5, cloak=-3)])
        add('charge', 6, 14, False, [
            K(0, 'out', crouch=7, lean=-6, hand=(6, 32), ang=1.35,
              footF=(9, 0), footB=(-14, 0), cloak=-10, glow=.7),
            K(.3, 'in', crouch=8, lean=13, hand=(20, 33), ang=1.5,
              footF=(16, 3), footB=(-16, 6), cloak=18, dust=.9, trail=.8),
            K(.7, 'lin', crouch=8.5, lean=15, hand=(21, 32), ang=1.55,
              footF=(17, 6), footB=(-17, 3), cloak=21, dust=1, trail=.6),
            K(1, 'smooth', crouch=6, lean=8, hand=(17, 32), ang=1.1,
              cloak=12, dust=.5)])
        add('phase', 8, 10, False, [
            K(0, 'smooth', crouch=8, lean=-6, sink=3, hand=(7, 27),
              ang=-1.0, head=(0, -4), stars=.7, cloak=-9),
            K(.35, 'out', crouch=2, lean=-4, hand=(10, 52), ang=-.5,
              handB=(-16, 44), head=(1, 2.5), glow=1, spark=.8,
              cloak=-14, cloakLift=9, wing=14, motes=.7),
            K(.6, 'smooth', crouch=1, bob=3, lean=-2, hand=(11, 54),
              ang=-.35, handB=(-17, 46), head=(1.5, 3), glow=1.25,
              spark=1.1, cloak=-16, cloakLift=12, wing=16, motes=1),
            K(1, 'smooth', **G)])
    return anims

# ------------------------------------------------------------- sheet pack
def render_anim_frames(anims, cell, anchor, c, weapon_override=None):
    frames, meta = [], {}
    for name, a in anims.items():
        start = len(frames)
        for i in range(a['frames']):
            p = i / a['frames'] if a['loop'] else (
                i / (a['frames'] - 1) if a['frames'] > 1 else 0)
            pose = pose_at(a['keys'], p)
            img = draw_character(cell[0], cell[1], anchor, c, pose,
                                 weapon_override)
            if a.get('special') == 'roll':
                cx, cy = anchor[0], anchor[1] - 17 * c['scale']
                img = img.rotate(-p * 360, resample=Image.NEAREST,
                                 center=(cx, cy))
                # re-crisp rotated pixels
                img = img.point(lambda v: v)
            elif a.get('special') == 'dash':
                ghost = Image.new('RGBA', img.size, (0, 0, 0, 0))
                for dx, al in ((-30, .13), (-16, .26)):
                    g2 = img.copy()
                    g2.putalpha(g2.split()[3].point(lambda v, al=al: int(v * al)))
                    ghost.alpha_composite(g2, (dx, 0))
                ghost.alpha_composite(img)
                img = ghost
            frames.append(img)
        m = dict(start=start, frames=a['frames'], fps=a['fps'],
                 loop=bool(a['loop']))
        for k in ('seg', 'impact', 'trailHook'):
            if a.get(k) is not None: m[k] = a[k]
        meta[name] = m
    return frames, meta

def pack(frames, cell, cols):
    rows = math.ceil(len(frames) / cols)
    sheet = Image.new('RGBA', (cols * cell[0], rows * cell[1]), (0, 0, 0, 0))
    for i, fr in enumerate(frames):
        sheet.alpha_composite(fr, ((i % cols) * cell[0], (i // cols) * cell[1]))
    return sheet

def save_png(img, path):
    # palette-quantize flat pixel art (keeps alpha), big size win
    try:
        q = img.quantize(colors=160, method=Image.FASTOCTREE)
        q.save(path, optimize=True)
    except Exception:
        img.save(path, optimize=True)
    return os.path.getsize(path)

# ------------------------------------------------------------------ main
HERO_CELL, HERO_ANCHOR, HERO_COLS, HERO_SCALE = (112, 104), (54, 90), 12, .95
EN_CELL, EN_ANCHOR, EN_COLS, EN_SCALE = (112, 104), (54, 90), 8, .92
BOSS_CELL, BOSS_ANCHOR, BOSS_COLS, BOSS_SCALE = (144, 128), (70, 112), 8, .85

def build():
    os.makedirs(OUT, exist_ok=True)
    manifest = dict(version=9, generatedBy='tools/gen-sprites.py',
                    hero=dict(cell=list(HERO_CELL), anchor=list(HERO_ANCHOR),
                              cols=HERO_COLS, scale=HERO_SCALE, sheets={},
                              anims=None),
                    enemies=dict(cell=list(EN_CELL), anchor=list(EN_ANCHOR),
                                 cols=EN_COLS, scale=EN_SCALE, sheets={},
                                 anims={}),
                    bosses=dict(cell=list(BOSS_CELL),
                                anchor=list(BOSS_ANCHOR), cols=BOSS_COLS,
                                scale=BOSS_SCALE, sheets={}, anims={}))
    hero_frames = {}
    for weapon in ('longsword', 'greatsword', 'daggers', 'none'):
        frames, meta = render_anim_frames(HERO_ANIMS, HERO_CELL,
                                          HERO_ANCHOR, HERO, weapon)
        hero_frames[weapon] = frames
        manifest['hero']['anims'] = meta
        fn = f'hero-{weapon}.png'
        size = save_png(pack(frames, HERO_CELL, HERO_COLS),
                        os.path.join(OUT, fn))
        manifest['hero']['sheets'][weapon] = f'assets/sprites/{fn}'
        print(f'{fn}: {len(frames)} frames {size} bytes')
    enemy_frames = {}
    for typ, c in ENEMIES.items():
        frames, meta = render_anim_frames(enemy_anims(c), EN_CELL,
                                          EN_ANCHOR, c)
        enemy_frames[typ] = (frames, meta)
        manifest['enemies']['anims'][typ] = meta
        fn = f'enemy-{typ}.png'
        size = save_png(pack(frames, EN_CELL, EN_COLS), os.path.join(OUT, fn))
        manifest['enemies']['sheets'][typ] = f'assets/sprites/{fn}'
        print(f'{fn}: {len(frames)} frames {size} bytes')
    boss_frames = {}
    for bid, c in BOSSES.items():
        frames, meta = render_anim_frames(enemy_anims(c, boss=True),
                                          BOSS_CELL, BOSS_ANCHOR, c)
        boss_frames[bid] = (frames, meta)
        manifest['bosses']['anims'][bid] = meta
        fn = f'boss-{bid}.png'
        size = save_png(pack(frames, BOSS_CELL, BOSS_COLS),
                        os.path.join(OUT, fn))
        manifest['bosses']['sheets'][bid] = f'assets/sprites/{fn}'
        print(f'{fn}: {len(frames)} frames {size} bytes')
    with open(os.path.join(OUT, 'manifest.json'), 'w') as fh:
        json.dump(manifest, fh, indent=1, sort_keys=True)
    inject_js_manifest(manifest)
    contact_sheet(hero_frames, enemy_frames, boss_frames, manifest)
    return manifest

def inject_js_manifest(manifest):
    path = os.path.join(ROOT, 'js', 'art', 'sprites.js')
    if not os.path.exists(path):
        print('sprites.js not present yet; manifest injection skipped')
        return
    src = open(path).read()
    block = ('// <generated-manifest> tools/gen-sprites.py — do not edit\n'
             'export const SPRITE_MANIFEST = '
             + json.dumps(manifest, sort_keys=True) + ';\n'
             '// </generated-manifest>')
    pat = re.compile(r'// <generated-manifest>.*?// </generated-manifest>',
                     re.S)
    if pat.search(src):
        src = pat.sub(lambda _: block, src)
        open(path, 'w').write(src)
        print('sprites.js manifest block updated')
    else:
        print('WARNING: no manifest markers in sprites.js')

def contact_sheet(hero_frames, enemy_frames, boss_frames, manifest):
    try:
        font = ImageFont.truetype(
            '/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf', 17)
        small = ImageFont.truetype(
            '/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf', 14)
    except Exception:
        font = small = ImageFont.load_default()
    label_w, cell = 150, 84
    rows = []
    meta = manifest['hero']['anims']
    for name in HERO_ANIMS:
        m = meta[name]
        rows.append((f"hero {name}", hero_frames['longsword']
                     [m['start']:m['start'] + m['frames']], HERO_CELL))
    for weapon in ('greatsword', 'daggers', 'none'):
        picks = []
        for name in ('idle', 'run', 'light1', 'light3', 'heavy', 'parryPerfect'):
            m = meta[name]
            picks.append(hero_frames[weapon][m['start'] + m['frames'] // 2])
        rows.append((f'hero {weapon}', picks, HERO_CELL))
    for typ, (frames, m2) in enemy_frames.items():
        picks = [frames[m2[a]['start'] + m2[a]['frames'] // 2]
                 for a in ('idle', 'move', 'telegraph', 'attack', 'hurt',
                           'stagger', 'death')]
        rows.append((typ, picks, EN_CELL))
    for bid, (frames, m2) in boss_frames.items():
        picks = [frames[m2[a]['start'] + m2[a]['frames'] // 2]
                 for a in ('idle', 'telegraph', 'attack', 'cast', 'charge',
                           'phase', 'death')]
        rows.append((bid, picks, BOSS_CELL))
    maxf = max(len(r[1]) for r in rows)
    W = label_w + maxf * cell + 16
    H = len(rows) * (cell + 8) + 56
    img = Image.new('RGB', (W, H), (16, 18, 28))
    d = ImageDraw.Draw(img)
    d.text((14, 12), 'White Devil v9 — hero / enemy / boss sprite sheets '
           '(own art, tools/gen-sprites.py)', fill=(240, 230, 200), font=font)
    y = 48
    for label, frames, src_cell in rows:
        d.text((12, y + cell // 2 - 9), label, fill=(210, 220, 240), font=small)
        for i, fr in enumerate(frames):
            x = label_w + i * cell
            d.rectangle([x, y, x + cell - 4, y + cell - 4],
                        fill=(30, 34, 48) if i % 2 == 0 else (36, 40, 56))
            aw, ah = fr.size
            crop = fr.crop((max(0, aw // 2 - 46), max(0, ah - 96),
                            min(aw, aw // 2 + 46), ah))
            thumb = crop.resize((cell - 8, cell - 8), Image.NEAREST)
            img.paste(thumb, (x + 2, y + 2), thumb)
            d.line([x + 2, y + cell - 12, x + cell - 6, y + cell - 12],
                   fill=(90, 100, 130))
        y += cell + 8
    path = os.path.join(ROOT, 'shots', 'v9-hero-contact.png')
    img.save(path, optimize=True)
    print(f'contact sheet {path} {img.size} {os.path.getsize(path)} bytes')

if __name__ == '__main__':
    build()

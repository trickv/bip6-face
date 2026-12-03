#!/usr/bin/env python3
"""Bulb-board countdown sprites after the KSC press-site countdown clock
(1969-2014), from NASA photos and NASA's description, measured by bulb
centroid fits on 2005-2012 photos:

- each digit is a seven-segment figure of round bulbs, 8 per segment (56 per
  digit); segments share no corner bulbs, so every corner is an open notch
- digits, colons and sign lean right ~9.5 degrees as a shear (bulb rows stay
  level, the top shifts right)
- the sign window holds a 9-bulb cross on the middle row: minus lights the
  5-bulb bar, plus lights all 9; there is no 'T'
- each colon is two bulbs at 18% and 82% of the digit height, dimmer than
  the digits, sitting nearer the following digit
- every digit, colon and the sign has its own slanted window
  (the clock's blue cap and HOUR / MINUTE / SECOND band are left out: too
  busy on a 1-inch-tall screen)

The real readout is ~117 bulb pitches wide, which would leave 2 px bulbs on
a 390 px screen. Spacing inside each glyph is kept as measured; the gaps
between glyphs are cut to ~30% of the real ones, keeping their rhythm.

Writes assets/common.s/k<scale>_<glyph>.png (scales L and S) and
utils/board.js with the layout metrics.

  python3 gen_board.py [preview.png]
"""
import json
import math
import os
import sys

from PIL import Image, ImageDraw, ImageFilter

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, 'assets/common.s')
META = os.path.join(HERE, 'utils/board.js')
SS = 6  # supersample factor

# --- measured geometry, in bulb pitches (P), before the lean ---------------
SHEAR = 0.167                   # dx/dy: about 9.5 degrees
COL_X = 8.7                     # right bulb column (left column at 0)
ROW_Y = (0.0, 9.35, 18.7)       # rows a, g, d
ROW_X0 = 0.85                   # first bulb of a row, 8 bulbs at pitch 1
SEG_Y0 = (1.175, 10.525)        # first bulb of the upper / lower verticals
R = 0.36                        # unlit bulb radius: the 0.72 P glass disc
R_LIT = 0.475                   # a lit bulb's glowing disc measures ~0.95 P
                                # (it also keeps the board bright enough in sun)
BASE = ROW_Y[2]                 # shear anchor: the bottom row
SIGN_DX = (-2.4, -1.3, 0.0, 1.3, 2.4)
SIGN_DY = (-2.65, -1.55, 1.55, 2.65)
COLON_Y = (0.18 * 18.7, 0.82 * 18.7)

# --- colours (sampled from dusk / overcast photos, tuned for AMOLED) -------
LIT_CORE = (255, 243, 210)
LIT = (255, 204, 132)
GLOW = (224, 130, 44)
GLOW_ALPHA = 0.55
COLON_LIT = (223, 171, 105)     # colons were dimmer: body only, no hot core
COLON_GLOW = 0.72               # fraction of the digit glow
UNLIT = (36, 41, 44)            # cool grey ghost of a dark bulb
PANES = True                    # draw each glyph's window
PANE = (12, 14, 16)
FRAME = (50, 56, 61)
# P: px per pitch. pads: px of black before/after each glyph's bulbs; the
# measured gaps (sign->digit 8, digit->digit 8, digit->colon 12,
# colon->digit 9 px at P=4.5) come from adding neighbouring pads.
SCALES = {
    'L': dict(P=4.5, pads={'digit': (4, 4), 'colon': (8, 5), 'sign': (0, 4)}),
    'S': dict(P=2.75, pads={'digit': (2.5, 2.5), 'colon': (4.5, 3.5), 'sign': (0, 2.5)}),
}
BODY = {'digit': COL_X + 2 * R, 'colon': 2 * R, 'sign': SIGN_DX[-1] - SIGN_DX[0] + 2 * R}
HEIGHT = ROW_Y[2] + 2 * R       # 19.42 P

SEGS = {
    '0': 'abcdef', '1': 'bc', '2': 'abged', '3': 'abgcd', '4': 'fgbc',
    '5': 'afgcd', '6': 'afgedc', '7': 'abc', '8': 'abcdefg', '9': 'abcdfg',
    'dash': 'g', 'blank': '',
}


def digit_bulbs():
    """[(u, v, segment)]: bulb centres in P, left column / top row at 0."""
    out = []
    for i in range(8):
        x = ROW_X0 + i
        out += [(x, ROW_Y[0], 'a'), (x, ROW_Y[1], 'g'), (x, ROW_Y[2], 'd')]
        y1, y2 = SEG_Y0[0] + i, SEG_Y0[1] + i
        out += [(0, y1, 'f'), (COL_X, y1, 'b'), (0, y2, 'e'), (COL_X, y2, 'c')]
    return out


def margin(P):
    return max(5, math.ceil(P * 1.1))


class Glyph:
    """One glyph cell: pad_l + body + pad_r wide, drawn supersampled with a
    transparent margin for the glow. Body coordinates (u, v) are in P with
    the leftmost bulb centre at u = 0 and the top row at v = 0."""

    def __init__(self, kind, P, pads):
        self.P, self.kind = P, kind
        self.M = margin(P)
        self.pad_l, self.pad_r = pads[kind]
        self.advance = self.pad_l + BODY[kind] * P + self.pad_r
        lean = SHEAR * (BASE + R + 1.2) * P
        self.w = math.ceil(self.advance + lean + 2) + 2 * self.M
        self.h = math.ceil(HEIGHT * P) + 2 * self.M
        size = (self.w * SS, self.h * SS)
        self.base = Image.new('RGBA', size, (0, 0, 0, 0))
        self.glow = Image.new('L', size, 0)
        self.bulbs = Image.new('RGBA', size, (0, 0, 0, 0))

    def px(self, u, v):
        x = self.M + self.pad_l + (u + R + SHEAR * (BASE - v)) * self.P
        y = self.M + (v + R) * self.P
        return x * SS, y * SS

    def pane(self, u0, v0, u1, v1):
        if not PANES:
            return
        pts = [self.px(u0, v0), self.px(u1, v0), self.px(u1, v1), self.px(u0, v1)]
        d = ImageDraw.Draw(self.base)
        d.polygon(pts, fill=PANE + (255,))
        d.line(pts + [pts[0]], fill=FRAME + (255,), width=max(SS, round(0.2 * self.P * SS)), joint='curve')

    def bulb(self, u, v, lit, colour=LIT, core=True, glow=1.0):
        cx, cy = self.px(u, v)
        r = (R_LIT if lit else R) * self.P * SS
        d = ImageDraw.Draw(self.bulbs)
        if lit:
            g = r * 1.6
            ImageDraw.Draw(self.glow).ellipse([cx - g, cy - g, cx + g, cy + g], fill=int(255 * glow))
            d.ellipse([cx - r, cy - r, cx + r, cy + r], fill=colour + (255,))
            if core:
                k = r * 0.5
                d.ellipse([cx - k, cy - k, cx + k, cy + k], fill=LIT_CORE + (255,))
        else:
            d.ellipse([cx - r, cy - r, cx + r, cy + r], fill=UNLIT + (255,))

    def image(self):
        glow = self.glow.filter(ImageFilter.GaussianBlur(0.45 * self.P * SS))
        halo = Image.new('RGBA', glow.size, GLOW + (0,))
        halo.putalpha(glow.point(lambda a: int(a * GLOW_ALPHA)))
        img = Image.alpha_composite(self.base, halo)
        img = Image.alpha_composite(img, self.bulbs)
        return img.resize((self.w, self.h), Image.LANCZOS)


def make_digit(segs, P, pads):
    g = Glyph('digit', P, pads)
    g.pane(-0.6, -0.75, COL_X + 0.6, ROW_Y[2] + 0.75)
    for u, v, s in digit_bulbs():
        g.bulb(u, v, s in segs)
    return g


def make_colon(P, pads):
    g = Glyph('colon', P, pads)
    g.pane(-0.75, COLON_Y[0] - 1.3, 0.75, COLON_Y[1] + 1.3)
    for v in COLON_Y:
        g.bulb(0, v, True, colour=COLON_LIT, core=False, glow=COLON_GLOW)
    return g


def make_sign(kind, P, pads):
    """kind: 'minus', 'plus' or 'nosign' (all nine bulbs dark)."""
    g = Glyph('sign', P, pads)
    cu, cv = -SIGN_DX[0], ROW_Y[1]
    g.pane(cu - 3.1, cv - 3.1, cu + 3.1, cv + 3.1)
    for dx in SIGN_DX:
        g.bulb(cu + dx, cv, kind != 'nosign')
    for dy in SIGN_DY:
        g.bulb(cu, cv + dy, kind == 'plus')
    return g


def main():
    os.makedirs(OUT, exist_ok=True)
    meta = {'scales': list(SCALES), 'prefix': 'k', 'shear': SHEAR}
    sheets = {}
    for scale, p in SCALES.items():
        P, pads = p['P'], p['pads']
        gl = {k: make_digit(set(v), P, pads) for k, v in SEGS.items()}
        gl['colon'] = make_colon(P, pads)
        for kind in ('minus', 'plus', 'nosign'):
            gl[kind] = make_sign(kind, P, pads)
        sheets[scale] = {k: g.image() for k, g in gl.items()}
        for name, im in sheets[scale].items():
            im.save(os.path.join(OUT, 'k%s_%s.png' % (scale, name)))
        # cell widths are each glyph's advance (pads included, so gap is 0);
        # each image is drawn at (x - margin, y - margin); lean is how far
        # the top of the last glyph reaches past its cell
        imgs = sheets[scale].values()
        meta[scale] = {
            'P': P, 'h': round(HEIGHT * P),
            'digit': round(gl['8'].advance), 'colon': round(gl['colon'].advance),
            'sign': round(gl['minus'].advance), 'gap': 0, 'margin': margin(P),
            'lean': round(SHEAR * (BASE + R) * P),
            'imgW': max(i.width for i in imgs), 'imgH': max(i.height for i in imgs),
        }
    with open(META, 'w') as f:
        f.write('// generated by gen_board.py: bulb-board sprite metrics, do not edit\n')
        f.write('export const BOARD = ' + json.dumps(meta, indent=2) + '\n')
    n = sum(len(v) for v in sheets.values())
    print('wrote', n, 'sprites and', META)
    if len(sys.argv) > 1:
        preview(sheets, meta, sys.argv[1])


def preview(sheets, meta, path):
    """A few readouts on a 390-wide black strip, like the watch."""
    rows = [
        ('L', 'minus 0 1 colon 2 8 colon 5 5'.split()),
        ('L', 'plus 1 0 colon 1 6 colon 4 2'.split()),
        ('L', 'minus blank blank colon blank blank colon blank blank'.split()),
        ('S', 'minus 0 5 colon 0 3 colon 1 7 colon 0 9'.split()),
    ]
    Lh = meta['L']['h']
    canvas = Image.new('RGBA', (390, len(rows) * (Lh + 20) + 20), (0, 0, 0, 255))
    y = 20
    for scale, gl in rows:
        m = meta[scale]
        adv = lambda g: m['colon'] if g == 'colon' else m['sign'] if g in ('minus', 'plus', 'nosign') else m['digit']
        x = (390 - sum(adv(g) for g in gl) - m['lean']) // 2
        top = y + (Lh - m['h']) // 2
        for g in gl:
            canvas.alpha_composite(sheets[scale][g], (x - m['margin'], top - m['margin']))
            x += adv(g)
        y += Lh + 20
    canvas.convert('RGB').save(path)
    print('preview', path)


if __name__ == '__main__':
    main()

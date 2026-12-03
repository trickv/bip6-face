#!/usr/bin/env python3
"""Draw sim.mjs frames (SIM_FRAMES=<dir>) as 390x450 watch-screen PNGs.

  SIM_FRAMES=/tmp/frames node --no-warnings test/sim.mjs
  python3 test/render_frames.py /tmp/frames        # writes /tmp/frames/*.png

An approximation for eyeballing layout: real sprites from assets/common.s,
Liberation Sans standing in for the watch font, the Bip 6's rounded corners.
"""
import glob
import json
import os
import sys

from PIL import Image, ImageDraw, ImageFont

HERE = os.path.dirname(os.path.abspath(__file__))
ASSETS = os.path.join(HERE, '..', 'assets', 'common.s')
FONT = '/usr/share/fonts/truetype/liberation/LiberationSans-Regular.ttf'
W, H, CORNER = 390, 450, 86


def rgb(c):
    c = int(c or 0)
    return ((c >> 16) & 255, (c >> 8) & 255, c & 255, 255)


def draw_frame(frame):
    img = Image.new('RGBA', (W, H), (0, 0, 0, 255))
    d = ImageDraw.Draw(img)
    for w in frame['widgets']:
        t = w['type']
        x, y = int(w.get('x', 0)), int(w.get('y', 0))
        if t == 'FILL_RECT':
            d.rounded_rectangle([x, y, x + w['w'] - 1, y + w['h'] - 1], radius=w.get('radius', 0), fill=rgb(w.get('color')))
        elif t == 'IMG' and w.get('src'):
            sprite = Image.open(os.path.join(ASSETS, w['src'])).convert('RGBA')
            img.alpha_composite(sprite, (x, y))
        elif t == 'TEXT' and w.get('text'):
            size = int(w.get('text_size', 20))
            font = ImageFont.truetype(FONT, size)
            text = str(w['text'])
            ww, hh = int(w.get('w', W)), int(w.get('h', size))
            if w.get('text_style') == 1:  # ELLIPSIS
                while d.textlength(text, font=font) > ww and len(text) > 1:
                    text = text[:-2] + '…'
            tw = d.textlength(text, font=font)
            align = w.get('align_h', 'C')
            tx = x if align == 'L' else x + ww - tw if align == 'R' else x + (ww - tw) / 2
            asc, desc = font.getmetrics()
            ty = y + (hh - (asc + desc)) / 2
            d.text((tx, ty), text, font=font, fill=rgb(w.get('color')))
    mask = Image.new('L', (W, H), 0)
    ImageDraw.Draw(mask).rounded_rectangle([0, 0, W - 1, H - 1], radius=CORNER, fill=255)
    out = Image.new('RGBA', (W, H), (40, 40, 40, 255))  # bezel
    out.paste(img, (0, 0), mask)
    return out


def main():
    src = sys.argv[1]
    for path in sorted(glob.glob(os.path.join(src, '*.json'))):
        frame = json.load(open(path))
        draw_frame(frame).convert('RGB').save(path[:-5] + '.png')
        print(path[:-5] + '.png')


if __name__ == '__main__':
    main()

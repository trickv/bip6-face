#!/usr/bin/env python3
"""Generate assets/common.s/icon.png: a battery with a little chart line."""
import os
from PIL import Image, ImageDraw

SIZE, S = 192, 4
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'assets/common.s/icon.png')
big = SIZE * S
img = Image.new('RGBA', (big, big), (0, 0, 0, 0))
d = ImageDraw.Draw(img)
d.ellipse([4 * S, 4 * S, big - 4 * S, big - 4 * S], fill=(14, 18, 28, 255))
x0, y0, x1, y1 = 46 * S, 62 * S, 140 * S, 130 * S
d.rounded_rectangle([x0, y0, x1, y1], radius=10 * S, outline=(220, 226, 234, 255), width=7 * S)
d.rounded_rectangle([x1 + 2 * S, 84 * S, x1 + 12 * S, 108 * S], radius=3 * S, fill=(220, 226, 234, 255))
pts = [(56, 112), (74, 104), (90, 108), (106, 92), (122, 96), (132, 80)]
d.line([(x * S, y * S) for x, y in pts], fill=(240, 168, 72, 255), width=7 * S, joint='curve')
os.makedirs(os.path.dirname(OUT), exist_ok=True)
img.resize((SIZE, SIZE), Image.LANCZOS).save(OUT)
print('wrote', OUT)

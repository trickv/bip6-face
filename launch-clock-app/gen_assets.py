#!/usr/bin/env python3
"""Generate assets/common.s/icon.png: a rocket rising past a T-0 tick ring."""
import math
import os
from PIL import Image, ImageDraw

SIZE = 192
S = 4  # supersample, then shrink for smooth edges
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'assets/common.s/icon.png')

big = SIZE * S
img = Image.new('RGBA', (big, big), (0, 0, 0, 0))
d = ImageDraw.Draw(img)
c = big / 2

d.ellipse([4 * S, 4 * S, big - 4 * S, big - 4 * S], fill=(14, 18, 28, 255))

# countdown ring: 60 ticks, the last quarter lit in amber, T-0 at 12 o'clock
for i in range(60):
    a = math.radians(i * 6 - 90)
    r1, r2 = (70 if i % 5 else 64) * S, 80 * S
    lit = i >= 45
    col = (255, 179, 64, 255) if lit else (70, 78, 94, 255)
    w = (5 if i % 5 == 0 else 3) * S
    d.line([c + r1 * math.cos(a), c + r1 * math.sin(a), c + r2 * math.cos(a), c + r2 * math.sin(a)],
           fill=col, width=w)

# rocket: body, nose, fins, flame
white, blue = (240, 244, 250, 255), (95, 180, 255, 255)
bw, top, bot = 13 * S, c - 46 * S, c + 26 * S
d.rectangle([c - bw, top + 18 * S, c + bw, bot], fill=white)
d.polygon([(c - bw, top + 18 * S), (c + bw, top + 18 * S), (c, top - 6 * S)], fill=white)
d.ellipse([c - 6 * S, c - 18 * S, c + 6 * S, c - 6 * S], fill=blue)
d.polygon([(c - bw, bot - 22 * S), (c - bw - 14 * S, bot + 6 * S), (c - bw, bot)], fill=blue)
d.polygon([(c + bw, bot - 22 * S), (c + bw + 14 * S, bot + 6 * S), (c + bw, bot)], fill=blue)
d.polygon([(c - 9 * S, bot), (c + 9 * S, bot), (c, bot + 34 * S)], fill=(255, 179, 64, 255))
d.polygon([(c - 4 * S, bot), (c + 4 * S, bot), (c, bot + 20 * S)], fill=(255, 240, 200, 255))

os.makedirs(os.path.dirname(OUT), exist_ok=True)
img.resize((SIZE, SIZE), Image.LANCZOS).save(OUT)
print('wrote', OUT)

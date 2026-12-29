from common import *
from pixelart import PixelArt
p = PixelArt(800, 110, scale=1, seed=2084); rng = p.rng; w, h = p.w, p.h
G = 84                                             # where the pavement starts
solid = np.zeros((h, w), bool)
def R(x0, y0, x1, y1, col): p.rect(x0, y0, x1, y1, col); solid[max(0, int(y0)):int(y1), max(0, int(x0)):int(x1)] = True
p.gradient(0, 0, w, G, '#141838', '#34316a', steps=6)
x = 0
while x < w:                                       # the town behind
    bw, bh = int(rng.integers(16, 32)), int(rng.integers(34, 66)); R(x, G-bh, x+bw, G, '#1d2147')
    for wy in range(G-bh+4, G-4, 5):
        for wx in range(x+3, x+bw-3, 4):
            if rng.random() < .24: p.rect(wx, wy, wx+2, wy+2, '#f2c14e' if rng.random() < .8 else '#6fd3e8')
    x += bw + int(rng.integers(0, 5))
light = []
def shop(x, bw, top, wall, mortar, awn, sign=None, neon='#ff5fa2', door='r', lit=(1, 0, 1), goods='cups'):
    """a two-storey house with a shop below"""
    R(x, top, x+bw, G, wall)
    for yy in range(top+2, G, 4):
        p.rect(x, yy, x+bw, yy+1, mortar); off = 0 if (yy//4) % 2 else 4
        for xx in range(x+off, x+bw, 8): p.rect(xx, yy, xx+1, yy+4, mortar)
    R(x-2, top-3, x+bw+2, top+1, '#3a1f25')
    n = len(lit); gap = (bw - n*12) / (n+1)
    sgx = (x+6+x+bw-31)//2 if door == 'r' else (x+31+x+bw-6)//2
    for i, on in enumerate(lit):
        wx = int(x + gap*(i+1) + 12*i)
        if sign and abs(wx+6-sgx) < len(sign)*2+10: continue
        p.rect(wx-1, top+5, wx+13, top+19, '#241a24'); p.rect(wx, top+6, wx+12, top+18, '#ffd27a' if on else '#1b2244')
        p.rect(wx+5, top+6, wx+7, top+18, '#241a24'); p.rect(wx, top+11, wx+12, top+12, '#241a24')
    ay = G-39
    for k, xx in enumerate(range(x+3, x+bw-7, 6)):
        col = awn[k % 2]; p.rect(xx, ay, xx+6, ay+8, col); p.rect(xx+1, ay+8, xx+5, ay+10, col)
    dx = x+bw-26 if door == 'r' else x+6
    sx0, sx1 = (x+6, x+bw-31) if door == 'r' else (x+31, x+bw-6)
    p.rect(sx0, G-26, sx1, G-2, '#2a1a1e'); p.gradient(sx0+2, G-24, sx1-2, G-4, '#ffdc8a', '#e79a45', steps=4)
    p.rect(sx0+2, G-12, sx1-2, G-11, '#9a5a2a')
    for s in range(sx0+5, sx1-5, 7):
        if goods == 'flowers':
            p.rect(s, G-9, s+4, G-4, '#7a4a30'); p.rect(s, G-12, s+4, G-9, '#4f9a5a'); p.rect(s+1, G-13, s+3, G-11, ('#ff7a9a', '#fff1b8', '#c78bff')[s % 3])
        elif goods == 'books':
            for q in range(5): p.rect(s+q, G-18+(q*s) % 3, s+q+1, G-12, ('#b0432e', '#3f7f8f', '#d9a441', '#6a4c93', '#3f8f55')[(q+s) % 5])
            p.rect(s, G-8, s+5, G-4, '#8e4f28')
        else: p.rect(s, G-16+s % 3, s+3, G-12, '#b0662e'); p.rect(s+1, G-8, s+4, G-4, '#8e4f28')
    p.rect(dx, G-26, dx+20, G, '#2a1a1e'); p.rect(dx+2, G-24, dx+18, G, '#6b4326'); p.rect(dx+5, G-21, dx+15, G-12, '#ffd27a')
    if sign:
        tw = len(sign)*4-1; tx = (sx0+sx1)//2 - tw//2
        p.rect(tx-3, ay-9, tx+tw+3, ay-1, '#20141c'); p.glow(tx+tw/2, ay-5, tw*.8, neon, .35, squash=.5); p.text(sign, tx, ay-7, '#ffe3ef')
    light.append((sx0, sx1, '#e8a44f', .75)); light.append((dx+4, dx+16, '#ffd27a', .45))
red, tan, teal, plum = ('#6e3a3a', '#552c2c'), ('#7a5f4a', '#5f4838'), ('#2f5560', '#234149'), ('#54406a', '#403052')
stripe = lambda c: (c, '#f1e3c6')
shop(108, 74, 26, *teal, stripe('#e0a040'), 'BOOKS' if False else 'TEA', '#6fd3e8', 'l', (0, 1, 0), 'books')
shop(395, 92, 22, *red, stripe('#d64b4b'), 'CAFE', '#ff5fa2', 'r', (0, 1, 0, 1))
shop(490, 66, 30, *tan, stripe('#3f8f6a'), None, '#8fe388', 'r', (1, 0), 'flowers')
shop(232, 70, 30, *plum, stripe('#c0567a'), None, '#ff9ad0', 'r', (0, 1), 'flowers')
shop(650, 82, 24, *red, stripe('#3f7f8f'), 'OPEN', '#6fd3e8', 'l', (1, 0, 0), 'books')
shop(22, 60, 32, *tan, stripe('#d64b4b'), None, '#ff5fa2', 'r', (1, 0))
def lamp(x):
    R(x, 32, x+2, G+6, '#3b3d55'); R(x-3, 28, x+5, 32, '#3b3d55'); R(x-2, 32, x+4, 35, '#ffe7a1'); p.glow(x+1, 34, 18, '#ffe7a1', .5)
    light.append((x-5, x+7, '#ffe7a1', .8))
def tree(x, s=1):
    R(x-1, G-16, x+2, G, '#4a3428')
    for dx, dy, r, c in ((0, -26, 11, '#2c5a4c'), (-7, -20, 8, '#2c5a4c'), (7, -20, 8, '#2c5a4c'), (-3, -28, 7, '#3d7a5e'), (4, -23, 5, '#3d7a5e')):
        p.circle(x+dx, G+dy, r, c); solid[((p.XX-x-dx)**2 + (p.YY-G-dy)**2) <= r*r] = True
for x in (92, 196, 372, 574, 752): lamp(x)
for x in (12, 215, 340, 604, 632, 780): tree(x)
p.rect(0, G, w, G+7, '#30324f'); p.rect(0, G+7, w, G+9, '#454870')
for xx in range(0, w, 12): p.rect(xx, G, xx+1, G+7, '#272944')
p.gradient(0, G+9, w, h, '#1c1f3f', '#12142b', steps=3)
for a, b, col, k in light:
    m = np.zeros((h, w), bool); m[G+10:, a:b] = True
    p.dither(m & (p.YY % 3 != 0), col, np.clip(1-(p.YY-G-10)/24, 0, 1)*k)
def walker(x, y, um, coat, face=1):
    dome = ((p.XX-x)**2 + (p.YY-(y-23))**2 <= 100) & (p.YY <= y-23)
    p.buf[dome] = np.array([int(um[i:i+2], 16) for i in (1, 3, 5)])/255; p.outline(dome, '#1f3f4a')
    p.rect(x, y-23, x+1, y-14, '#1b1c2e'); p.rect(x-3, y-19, x+3, y-15, '#d9ad84'); p.rect(x-3, y-20, x+3, y-18, '#4a3428')
    p.rect(x-4, y-15, x+4, y-5, coat); p.rect(x-3, y-5, x-1, y, '#15162a'); p.rect(x+1, y-5, x+3, y-1, '#15162a')
walker(384, G+6, '#3ec1c9', '#c24d4d'); walker(563, G+7, '#f2b24a', '#3f5f9a'); walker(312, G+6, '#e06a8a', '#3a5a4a')
walker(163, G+7, '#e0523f', '#d9a441')
def cat(x, y, c='#e08a3c'):
    p.rect(x, y-5, x+8, y, c); p.rect(x+1, y-8, x+5, y-4, c); p.put(x+1, y-9, c); p.put(x+4, y-9, c); p.put(x+2, y-7, '#1b1c2e'); p.put(x+4, y-7, '#1b1c2e'); p.rect(x+8, y-6, x+10, y-4, c); p.rect(x+9, y-8, x+10, y-6, c)
cat(446, G+4); cat(140, G+4, '#d8d3e0'); cat(700, G+4)
before = p.buf.copy()
p.rain(520, '#8fa4c8', (3, 7), slant=1)
for _ in range(50):
    rx, ry = int(rng.integers(5, w-5)), int(rng.integers(G+12, h-2)); [p.put(rx+a, ry+b, '#5c6a93') for a, b in ((-1, 0), (1, 0), (0, -1))]
# no sky: the street stands on the desk
al = solid.astype(float); al[G:] = 1
lamps = np.abs(p.buf - np.array([1, .906, .631])).max(-1) < .02          # their light, dotted
al = np.where((al >= 1) | lamps, 1., 0.)
finish('pixel', p.buf, al, nearest=True)

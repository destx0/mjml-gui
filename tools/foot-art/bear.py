from common import *
# The library's shared umbrella (examples/bluebook_shared_umbrella.py, MIT) on a street as wide as the strip.
import re
CW, CH, Y0, DX = 6545, 1080, 180, 2165
s = open(LIB + '/../examples/bluebook_shared_umbrella.py').read().split('def main')[0]
s = s.replace('W, H = 1920, 1080', f'W, H = {CW}, {CH}').replace('(62, 50, 1860, 906)', '(-60, -60, W + 60, 906)').replace('b.rect(70, 60, 1850, 1060, rough=6, seed=31)', 'b.rect(-60, -60, W + 60, H + 60, rough=6, seed=31)')
s = s.replace('b.blades(70, 1850,', 'b.blades(0, W,').replace('n=24, height=(20, 60)', 'n=90, height=(20, 60)').replace('r.uniform(80, 1840)', 'r.uniform(0, W - 200)').replace('range(26)', 'range(90)').replace('range(40)', 'range(130)').replace('(80, 905, 1840, 1050), n=140', '(0, 905, W, 1060), n=480')
for a, b in (('(152, 158), (198, 158), (206, 214), (144, 214)', '(152, 398), (198, 398), (206, 454), (144, 454)'), ('(140, 160), (175, 136), (210, 160)', '(140, 400), (175, 376), (210, 400)'),
             ('(175, 214), (173, 560)', '(175, 454), (173, 700)'), ('186 + np.sin', '426 + np.sin')):
    assert a in s, a
    s = s.replace(a, b)                               # its street lamp, low enough for the strip
s = s.replace('n=560,', 'n=1900,').replace('n=260,', 'n=880,').replace('n=240,', 'n=820,')
r = np.random.default_rng(3)
extra = []
for i, x in enumerate(range(1960, CW - 100, 205)):
    extra.append((x, 822 + int(r.integers(-16, 14)), int(r.integers(140, 195)), int(r.integers(80, 112)), 'teal' if i % 2 else 'blue', 100 + i))
for i, x in enumerate(range(1900, CW - 200, 560)): extra.append((x, 872, 240, 52, 'teal', 160 + i))
extra += [(CW, 824, 150, 88, 'blue', 190), (0, 824, 150, 88, 'blue', 190)]            # the ends meet when it is rolled round
s = s.replace("(900, 872, 230, 52, 'teal', 21), (1500, 874, 260, 50, 'teal', 22)]", "(900, 872, 230, 52, 'teal', 21), (1500, 874, 260, 50, 'teal', 22)] + EXTRA")
trees = [(x, int(r.integers(560, 640)), int(r.integers(70, 100)), int(r.integers(90, 128))) for x in range(2150, CW - 200, 330)]
s = s.replace('(1760, 600, 86, 110)]', '(1760, 600, 86, 110)] + TREES')
s = s.replace('(522, 996, 0.66)]', '(522, 996, 0.66), (5560, 984, 1.5), (5760, 992, 0.86), (5870, 1000, 0.76), (3180, 986, 1.3), (3330, 994, 0.74), (3420, 998, 0.66)]')
s = s.replace('(1840, 1016, 70, 14, 6)]', '(1840, 1016, 70, 14, 6), (5660, 996, 330, 44, 7), (3280, 996, 250, 38, 8), (2500, 1010, 200, 28, 9), (4300, 1002, 260, 36, 10), (4900, 1012, 160, 24, 11)]')
fl = [(int(x), int(r.integers(780, 850)), 3) for x in range(2050, CW - 100, 260)]
s = s.replace('(1340, 836, 2)):', '(1340, 836, 2), *FLOWERS):')
clouds = [(x, int(r.integers(210, 300)), 270, 96) for x in range(2150, CW - 200, 640)]
s = s.replace('(1690, 178, 240, 92)]', '(1690, 178, 240, 92)] + CLOUDS')
ns = {'__file__': LIB + '/../examples/x.py', '__name__': 'bear', 'EXTRA': extra, 'TREES': trees, 'FLOWERS': fl, 'CLOUDS': clouds}
exec(compile(s, 'bear', 'exec'), ns)
B = ns['BlueBook'](CW, CH, seed=4) if True else None
B.paper(); p = ns['Spread'](B)
lamps = [2380, 3700, 4560, 5380]
def lamp_masks(): return [B.poly([(x-23, 398), (x+23, 398), (x+31, 454), (x-31, 454)], smooth=False) for x in lamps]
L = lamp_masks(); p.S['lamp'] = np.maximum.reduce([p.S['lamp']] + L)
p.blue(); p.ink()
for x in lamps:
    B.outline([(x-23, 398), (x+23, 398), (x+31, 454), (x-31, 454)], 3.4, smooth=False, seed=x)
    B.ink([(x-35, 400), (x, 376), (x+35, 400)], 3.6, seed=x+1); B.ink([(x, 454), (x-2, 700), (x+1, 920)], 10., dry=.35, swell=.35, seed=x+2); B.ink([(x-15, 920), (x+17, 920)], 8., seed=x+3)
p.dark(); p.accents()
for x in lamps:
    B.crayon([[(x+np.cos(a)*44, 426+np.sin(a)*44), (x+np.cos(a)*64, 426+np.sin(a)*64)] for a in np.deg2rad([200, 235, 270, 305, 340])], 'mustard', width=5, pressure=.8, seed=x+4)
p.chalk(); p.rain()
rgb = B.render() if not hasattr(B.render(), 'convert') else np.asarray(B.render(), np.float32)/255
rgb = np.asarray(B.composite().convert('RGB'), np.float32)/255
from core import blur
S = p.S; who = np.maximum.reduce([S['front'], S['roof'], S['sign'], S['lamp']]); who = smooth(.02, .3, blur(who, 5))
al = np.maximum(np.roll(who, DX, 1), fade(CH, CW, Y0+20, Y0+400)*.95)
finish('bear', np.roll(rgb, DX, 1)[Y0:], al[Y0:], saturation=.95)

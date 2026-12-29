from common import *
from twilight import TwilightStorybook
HH = 760; T = HH-H
t = TwilightStorybook(W, HH, seed=12, keep_stages=False); t.finish(grain=1., vignette=0., bloom=.8, edge=0)
r = np.random.default_rng(5); y = lambda *p: [(a, b+T) for a, b in p]
t.dusk_sky(horizon=T+150, seed=1)
for i, (a, b, c, h) in enumerate([(100, 760, 40, 26), (900, 1500, 66, 24), (300, 900, 100, 14), (1300, 1700, 24, 20)]): t.cloud(a, b, c+T, h, 'cloud_low', .5, seed=10+i)
t.sun(1130, T+118, 34)
t.birds([(700+20*i, T+60-6*i+r.normal(0, 4)) for i in range(6)], size=6.5, seed=40)
t.night_split([(2150, -60), (2230, 200), (2290, 420), (2340, 560), (2380, 760)], soft=330, ground=.8, seed=50)
t.night_sky(seed=51); t.milky_way((2500, 100), (3300, T+140), width=130, bend=-40, stars=3000, seed=52); t.stars(2600, sparkles=8, dusk=.02, seed=53)
t.moon(2700, T+66, 26, phase=.27, tilt=-.4)
wav = lambda b, a, s: y(*[(x, b+a*np.sin(x/s)+a*.6*np.sin(x/(s*.43)+1)) for x in range(-20, W+240, 220)])
t.hills(wav(132, 9, 260), colour='#c9b1a8', base=T+230, fade=.45, seed=60)
t.hills(wav(158, 9, 310), colour='mauve_dark', base=T+260, fade=.4, rim='rim', rim_alpha=.25, seed=61)
t.mist(T+110, T+160, T+220, 'haze', .3, seed=62)
info = t.striped_hill(wav(192, 14, 230), base=HH, fade=.35, hedge=.45, seed=63); ry, b = info['ridge'], info['bounds']
t.trees([(x, ry[int(x)]+b[k]+r.uniform(-1, 2)) for k in range(1, 5) for x in r.uniform(0, W-1, 14-k)] + [(x, ry[x]+6) for x in (120, 182, 760, 1040, 1480, 2210, 2600, 2650, 3030)], size=7.5, seed=64)
for cx in (1500, 2560, 3000):
    cy = ry[cx]+10; w, h = 22, 14; Q = lambda *p: [np.array(p)]
    t.shapes(Q((cx-w/2, cy), (cx+w/2, cy), (cx+w/2, cy-h), (cx-w/2, cy-h)), '#d8c9bb', 1); t.shapes(Q((cx-w/2-2, cy-h), (cx+w/2+2, cy-h), (cx+3, cy-h-10), (cx-3, cy-h-10)), '#8a5a52', 1)
    with t.unlit(): t.shapes(Q((cx-5, cy-4), (cx, cy-4), (cx, cy-9), (cx-5, cy-9)), '#ffd98a', 1); t.glow(cx-2, cy-6, 11, 'lantern', .4)
crest = t.meadow(y((-20, 262), (300, 246), (620, 234), (950, 258), (1300, 262), (1600, 240), (1760, 234), (1950, 242), (2300, 262), (2700, 244), (3220, 258)), density=1., grass=1., seed=70)['crest']
C = lambda x: crest[np.asarray(x).astype(int)]
for a, b2, n in ((420, 560, 12), (700, 900, 14), (1500, 1690, 16), (1880, 2080, 18), (2650, 2900, 14)): t.grass_heads(a, b2, C, n=n, height=(20, 48), lean=.14, seed=a)
for x, dy, c in ((420, 70, '#e99a3d'), (1000, 60, '#f2d67a'), (1620, 70, '#a9c4ef'), (2200, 60, '#e99a3d')): t.butterfly(x, float(C(x))+dy, 9, c, angle=.2, seed=x)
shot = lambda: np.asarray(t.composite().convert('RGB'), np.float32)/255
was = shot()
def group(sx, s, kx, ky, ks, f=1):
    sy = float(C(sx))+4; sh = np.array([sx+f*.2*s, sy-.36*s]); k = np.array([kx, ky+T], np.float32)
    hand = t.wanderer(sx, sy, s, facing=f, reach=k-sh, seed=81); knot = t.kite(k[0], k[1], ks, .34*f, seed=82); t.kite_string(hand, knot, sag=24)
t.jar_lantern(1700, float(C(1700))+6, 34, seed=80)
group(1770, 118, 1960, 74, 92); group(545, 100, 690, 70, 74)
t.jar_lantern(480, float(C(480))+6, 30, seed=83)
who = smooth(.05, .15, np.abs(shot()-was).max(-1))
P = [(r.normal(1800, 260), T+r.normal(290, 50)) for _ in range(46)] + [(r.normal(560, 170), T+r.normal(290, 50)) for _ in range(22)] + [(r.uniform(2200, 3150), T+r.uniform(230, 410)) for _ in range(34)]
t.fireflies([(a, b) for a, b in P if 0 < a < W and b < HH-14], size=1.2, trails=4, seed=90)
al = np.maximum(fade(HH, W, T+0, T+190), who)
finish('meadow', shot()[T:], al[T:])

from common import *
import importlib.util
def lib(n, p):
    sp = importlib.util.spec_from_file_location(n, p); m = importlib.util.module_from_spec(sp); sp.loader.exec_module(m); return m
D = lib('delft_lib', LIB+'/delft.py'); sys.modules['delft'] = D
X = lib('canal', LIB+'/../examples/delft_canal.py')      # its running man, dog and washing line (MIT)
t = D.DelftTile(W, H, tile=110, joint=3.4, origin=(-55, 0), seed=11)
t.tableau(-1, -1, 31, 5)
far = lambda x: 226+2*np.sin(np.asarray(x)/300.); near = lambda x: 318+3*np.sin(np.asarray(x)/260.)
t.layer('picture'); rng = np.random.default_rng(5)
X.man(t, 1700, 420, 96); X.hat(t, 1786, 300, 15); X.dog(t, 1900, 416, .95, facing=-1, tilt=.3); X.man(t, 440, 420, 88); X.dog(t, 560, 416, .8, facing=-1, tilt=.3)
X.laundry(t, 2560, 2740, 344, sag=10); X.laundry(t, 1080, 1250, 344, sag=10)
for a, b in ((20, 380), (660, 1050), (1290, 1620), (2010, 2520), (2780, 3190)):
    n = int((b-a)/30)
    for x in np.linspace(a, b, n)+rng.normal(0, 5, n): t.tulip(x, 428+rng.normal(0, 3), 46*rng.uniform(.8, 1.15), lean=.25+rng.normal(0, .08), width=1.5, tone=.22+rng.normal(0, .03))
t.grass(0, W, 366, n=60, h=9, lean=.5, yspread=14)
xs = np.linspace(-10, W+10, 90)
t.trek(np.stack([xs, near(xs)], 1), 2.2, taper=(.01, .01)); t.trek(np.stack([xs, near(xs)+8], 1), 1.3, .8, taper=(.01, .01), pounce=False)
for x in np.arange(0, W, 34)+rng.normal(0, 2, len(np.arange(0, W, 34))): t.trek([(x, near(x)-3), (x, near(x)+12)], 1.6, smooth=False, bead=.05)
t.wash([(-10, near(0)), (W+10, near(W)), (W+10, near(W)+8), (-10, near(0)+8)], .22, slip=.5)
t.occlude([(-10, near(0)-2), (W+10, near(W)-2), (W+10, H+10), (-10, H+10)])
for x, L, f in ((1450, 210, 1), (700, 190, 1), (2600, 200, -1)): t.occlude(t.sailboat(x, 284, L, facing=f, belly=.5, cargo=6))
ws = [(1980, 90), (2070, 80), (2160, 90), (130, 80), (220, 90), (2820, 80), (2910, 80), (3000, 90)]
for x, w in ws: t.reflection(x, 230, w*.8, 46, step=6, width=1.3, dens=.6)
t.water(-10, W+10, 232, 314, width=1.5, dens=.8, far=4.2, near=9, avoid=t.occ)
t.wash([(-10, 226), (W+10, 226), (W+10, 318), (-10, 318)], .08, angle=0., pool=.3)
t.occlude([(-10, 227), (W+10, 227), (W+10, 318), (-10, 318)], grow=0)
t.trek(np.stack([xs, far(xs)], 1), 1.8, taper=(.01, .01))
def row(x, spec):
    for i, (w, wall, g, gh, ch) in enumerate(spec): t.house(x, x+w, 224, wall, gable=g, gable_h=gh, floors=3 if wall > 100 else 2, chimney=x+w*.7 if ch else None, smoke=(44, -12) if ch else None, shade='right'); x += w
row(1930, [(88, 112, 'step', 62, 1), (80, 96, 'bell', 60, 0), (92, 122, 'neck', 66, 1), (84, 100, 'step', 60, 0)])
row(60, [(84, 100, 'bell', 60, 0), (90, 114, 'step', 62, 1), (80, 94, 'neck', 58, 0)])
row(2780, [(84, 108, 'neck', 62, 0), (90, 96, 'step', 60, 1), (86, 116, 'bell', 62, 0)])
for i, (x, h) in enumerate(((370, 104), (880, 120), (970, 90), (1320, 118), (1560, 100), (1890, 110), (2745, 112), (3110, 124))): t.tree(x, 224, h, w=h*.72, lean=.3, clumps=7, seed=3+i)
t.windmill(1790, 222, 128, sails=.42, squash=.6, cloth=(1, 3)); t.windmill(480, 222, 120, sails=.5, squash=.6, cloth=(1, 3)); t.windmill(1160, 222, 104, sails=.3, squash=.6, cloth=(1, 3)); t.windmill(2345, 222, 120, sails=.55, squash=.6, cloth=(0, 2))
for a, b in ((330, 760), (980, 1900), (2300, 2770), (3040, W)): t.bushes(a, b, 222, h=13, seed=a)
for x, w in ((330, 240), (1010, 260), (1400, 220), (2060, 250), (2720, 230), (3080, 200)): t.cloud(x, 52, w, 60, lean=.3, seed=x)
for x in (760, 1530, 2440): t.birds([(x, 74), (x+26, 62), (x+52, 78), (x+76, 56)], size=8, tilt=.2)
t.clear_occlusion(); t.fire(); t.set_wall(); t.age(craze=.8, chips=10)
finish('delft', np.asarray(t.composite().convert('RGB'), np.float32)/255, fade(H, W, -10, 170))

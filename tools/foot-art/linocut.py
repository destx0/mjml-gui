from common import *
import importlib.util
sp = importlib.util.spec_from_file_location('lino_lib', LIB + '/linocut.py'); m = importlib.util.module_from_spec(sp); sp.loader.exec_module(m)
from core import spline
O = 60; CW, CH = W + 2*O, H + 2*O                    # painted larger: the block's frame is cut off
X0, Y0, X1, Y1 = 20, 20, CW-20, CH-20
L = m.Linocut(CW, CH, block=(X0, Y0, X1, Y1), seed=11); rng = np.random.default_rng(5)
lamp = L.colour_block('#e8a33a', offset=(3, -2))
def line(ys, step=300):
    c = [(X0-10 + i*step, y+O) for i, y in enumerate(ys)]
    P = spline(c, 16); xs = np.arange(X0-10, X1+11, 4, dtype=np.float32); return xs, np.interp(xs, P[:, 0], P[:, 1]).astype(np.float32)
RX, RY = line([112, 82, 118, 96, 70, 108, 84, 60, 98, 76, 110, 88, 100])
FX, FY = line([196, 190, 202, 192, 200, 190, 198, 192, 202, 192, 198, 190, 196])
GX, GY = line([232, 226, 240, 230, 238, 228, 238, 230, 242, 230, 238, 228, 234])
ridge = lambda x: np.interp(x, RX, RY); wood = lambda x: np.interp(x, FX, FY); ground = lambda x: np.interp(x, GX, GY)
top = [(X0-10, Y0-10), (X1+10, Y0-10)]
sky = top + list(zip(RX[::-1], RY[::-1])); hills = list(zip(RX, RY)) + list(zip(FX[::-1], FY[::-1]))
field = list(zip(GX, GY)) + [(X1+10, Y1+10), (X0-10, Y1+10)]; above = top + list(zip(GX[::-1], GY[::-1]))
L.clear(L.poly(hills), chatter=.35, angle=4); L.clear(L.poly(field), chatter=.5, angle=-6)
L.flow(sky, lambda x, y: 174 + 5*np.sin(x/230+y/95), n=330, length=(40, 280), width=(1.6, 4.4), step=3., density=lambda x, y: .15+.8*np.exp(-((y-95)/45)**2))
slope = np.gradient(RY)/4
L.hatch(hills, angle=0, spacing=9, width=2.6, dash=(25, 140), gap=(8, 60), cut=False, bend=lambda x, y: ridge(x)-ridge(1000),
        density=lambda x, y: np.clip(.12+2.2*max(-float(np.interp(x, RX, slope)), 0)+.5*((y-ridge(x))/max(wood(x)-ridge(x), 1))**2, 0, .95))
up = L.poly(above)
for x in np.arange(X0+12, X1-8, 27.):
    x += rng.uniform(-10, 10); h = rng.uniform(42, 92)*(.85+.3*np.sin(x/140)**2); L.pine(x, wood(x)+28, h, tiers=int(h/22)+2, snow=.7, halo=2., region=up)
for x, h in ((330, 130), (1010, 150), (1190, 120), (1500, 135), (2230, 150), (2420, 125), (3060, 145)): L.pine(x+O, ground(x+O)+14, h, snow=.85, halo=2.5, region=up)
L.leave(L.poly(list(zip(FX, FY+6)) + list(zip(GX[::-1], GY[::-1]+2))))
def cot(x, base, k, **a):
    s = lambda t: [tuple(v*k for v in q) for q in t]
    return L.cottage(x+O, base+O, 150*k, 84*k, 78*k, side=130*k, rise=.1, windows=s(a.get('w', [])), side_windows=s(a.get('sw', [(28, 30, 26, 30), (78, 30, 26, 30)])),
                     door=(56*k, 40*k, 62*k, True) if a.get('door') else None, chimney=(.55, 18*k, 38*k), lit=lamp if a.get('lit', 1) else None)
A = [cot(430, 262, .92, door=1), cot(690, 246, .62, w=[(50, 30, 36, 36)], sw=[(50, 28, 34, 32)])]
B = [cot(1560, 268, 1.12, door=1), cot(1930, 252, .78, w=[(28, 34, 30, 32), (92, 34, 30, 32)])]
C = [cot(1250, 246, .56, w=[(50, 30, 36, 36)], sw=[(50, 28, 34, 32)], lit=0), cot(2600, 262, .95, door=1), cot(2860, 248, .64, w=[(50, 30, 36, 36)], sw=[(50, 28, 34, 32)])]
for c, r, w_ in ((A[0], 90, 9), (B[0], 100, 11), (C[1], 90, 9)): L.smoke(*c['chimney'], rise=r, drift=-150, width=w_)
def dens(x, y): return np.clip(.14+.5*max(0., (y-ground(x))/(Y1-ground(x)))**1.4, .02, .9)
L.hatch(field, angle=-2, spacing=12, width=3., dash=(40, 220), gap=(12, 100), cut=False, bend=lambda x, y: 13*np.sin(x/170+y/41)+7*np.sin(x/67-y/23), density=dens)
def post(x, y, h):
    w_ = 7+h*.06; le = rng.uniform(-3, 3)
    L.leave([(x-w_/2, y), (x-w_/2+le, y-h), (x+w_/2+le, y-h), (x+w_/2, y)])
    L.clear(L.poly([(x-w_/2+le+1.5, y-h+1), (x+le, y-h-6), (x+w_/2+le-1.5, y-h+1), (x+w_/2+le-1.5, y-h+5), (x-w_/2+le+1.5, y-h+5)]), chatter=0)
def fence(xs, y, h):
    P = [(x+O, y+O+6*np.sin(x/90), h) for x in xs]
    for (a, b, _), (a2, b2, _) in zip(P, P[1:]):
        for f in (.35, .7): L.gouge(spline([(a, b-h*f), ((a+a2)/2, (b+b2)/2-h*f+3), (a2, b2-h*f)], 6), 2.6, 'brush', end=2.2, cut=False, smooth=False)
    for q in P: post(*q)
fence(range(2090, 2560, 78), 312, 42); fence(range(850, 1200, 78), 304, 38); fence(range(3000, 3270, 78), 318, 44)
def spill(c):
    d0, dt, d1, db = c['door']
    far = [(d1+40-(d1-d0+84)*f, db+56+6*np.sin(f*9)+rng.uniform(-4, 4)) for f in np.linspace(0, 1, 9)]
    L.leave(L.poly([(d0+2, db), (d1-2, db)]+far), on=lamp)
    L.hatch([(d0-50, db+16), (d1+60, db+16), (d1+60, db+66), (d0-50, db+66)], angle=-4, spacing=10, width=4., dash=(12, 40), gap=(14, 44), tool='u', on=lamp, density=lambda x, y: .5)
for c in (A[0], B[0], C[1]): spill(c)
def walker(wx, wy, K, sled=True):
    """the hooded walker of the library's snowy village (MIT), with a lantern and a sled of logs"""
    F = lambda pts: [(wx+x*K, wy+y*K) for x, y in pts]
    coat = F([(-20,-176),(-6,-186),(10,-184),(20,-170),(20,-152),(24,-128),(32,-80),(44,-30),(24,-24),(0,-22),(-22,-24),(-40,-30),(-30,-80),(-24,-128),(-26,-150),(-28,-164)])
    parts = [np.array(spline(coat+[coat[0]], 6), np.float32)]
    parts += [L.stroke(q, 12*K, 'brush', end=9*K) for q in (F([(-10,-30),(-22,-14),(-32,-2)]), F([(14,-30),(22,-14),(32,-4)]), F([(-12,-146),(-34,-124),(-56,-112)]), F([(12,-144),(26,-118),(38,-98)]))]
    parts.append(L.stroke(F([(-12,-150),(-30,-154),(-48,-150),(-64,-156)]), 13*K, 'brush', end=8*K))
    w_ = L.mask_of(parts); L.outline(w_, 2.4); L.leave(w_)
    L.clear(L.poly(F([(-11,-177),(-20,-177),(-24,-171),(-29,-166),(-24,-163),(-23,-159),(-18,-156),(-11,-158)])), chatter=0)
    L.gouge(F([(-24,-100),(24,-98)]), 2.4, 'u', smooth=False, taper=(0, .15))
    for a, b in (((-16,-92),(-30,-32)), ((-2,-92),(-6,-30)), ((12,-92),(24,-34))): L.gouge(F([a, b]), 2., 'v', smooth=False)
    lx, ly = wx-58*K, wy-80*K; k = K*1.3
    L.gouge([F([(-56,-112)])[0], (lx, ly-20*k)], 1.8, 'knife', cut=False, smooth=False)
    q = [(lx-10*k, ly-18*k), (lx+10*k, ly-18*k), (lx+8*k, ly+16*k), (lx-8*k, ly+16*k)]; L.outline(L.poly(q), 2.); L.leave(q)
    L.clear(L.rect(lx-6*k, ly-13*k, lx+6*k, ly+11*k), chatter=0)
    L.leave(L.disc(lx, ly, 40*k), on=lamp)
    for i in range(16):
        a = 2*np.pi*i/16; L.gouge([(lx+np.cos(a)*14*k, ly+np.sin(a)*14*k), (lx+np.cos(a)*43*k, ly+np.sin(a)*43*k)], 3.4, 'v', on=lamp, smooth=False)
    if sled:
        s0, s1, sy = wx+110*K, wx+230*K, wy+18*K
        L.gouge([(s1+6, sy), (s0+8, sy), (s0-6, sy-5), (s0-9, sy-15), (s0-2, sy-20)], 4, 'brush', end=3, cut=False)
        L.leave([(s0, sy-15), (s1+6, sy-15), (s1+6, sy-9), (s0, sy-9)])
        R = 10*K*1.3; ends = [(s1-4*R, sy-15-R), (s1-2*R, sy-15-R), (s1, sy-15-R), (s1-3*R, sy-15-2.7*R), (s1-R, sy-15-2.7*R)]
        bodies = L.mask_of([L.stroke([(x-80*K, y), (x, y)], 2*R, 'knife') for x, y in ends]); L.outline(bodies, 2); L.leave(bodies)
        for x, y in ends:
            L.clear(L.disc(x, y, R*.8), chatter=0); L.rings(x, y, [R*.4], width=1.4, cut=False, arc=(1.6, 3.4), gap=(.15, .5))
            L.gouge([(x-70*K, y), (x-22*K, y+1)], 1.8, 'v', smooth=False)
        L.gouge(spline([F([(38,-98)])[0], (wx+66*K, wy-50*K), (s0-2, sy-20)], 10), 2, 'knife', cut=False)
walker(2010+O, 392+O, .66); walker(860+O, 384+O, .56, sled=False)
def dog(dx, dy, k, s=1):
    F = lambda q: [(dx+s*x*k, dy+y*k) for x, y in q]
    body = F([(-30,-22),(-10,-27),(14,-26),(24,-32),(30,-42),(38,-38),(44,-32),(52,-28),(46,-22),(34,-20),(24,-10),(4,-9),(-20,-9),(-32,-14)])
    ps = [np.array(spline(body+[body[0]], 5), np.float32)] + [L.stroke(F(q), 5.5*k, 'brush', end=4.5*k) for q in ([(22,-12),(34,-4),(44,-2)], [(14,-12),(18,2)], [(-18,-12),(-34,-2),(-44,2)], [(-24,-12),(-22,3)], [(-30,-20),(-44,-32),(-46,-44)])]
    ps.append(np.array(F([(32,-40),(30,-52),(38,-42)]), np.float32)); L.leave(L.mask_of(ps))
dog(1850+O, 376+O, .95); dog(760+O, 374+O, .8)
L.footprints([(1640+O, 300+O), (1720+O, 330+O), (1800+O, 366+O)], step=20, size=4, side=5, paws=True, start=.05, stop=.95)
L.bare_tree(250+O, 330+O, 300, lean=.05, spread=.9, width=22, depth=6, halo=2.6, seed=7)
L.bare_tree(2360+O, 420+O, 380, lean=-.05, spread=.95, width=30, depth=6, halo=3., seed=9)
L.speckle(up, n=1300, size=(1.8, 4.2), angle=205, stars=.012)
L.save(OUT + '/lino_raw.png', None)
img = np.asarray(Image.open(OUT + '/lino_raw.png').convert('RGB'), np.float32)[O:O+H, O:O+W]/255
finish('linocut', img, fade(H, W, 0, 150))

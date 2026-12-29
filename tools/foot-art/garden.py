from common import *
# The library's water garden (examples/jiangnan_spring_water.py, MIT), laid out as a strip: its own
# phases for the wall, the teahouse, the willow and the boat, with more garden to both sides.
CW, CH, Y0, Y1, DX = 4800, 900, 210, 870, 1480
src = open(LIB + '/../examples/jiangnan_spring_water.py').read().split('PHASES =')[0].replace('W, H = 1920, 1080', f'W, H = {CW}, {CH}').replace('np.where(x >= 1454, ', 'np.where((x >= 1454) & (x < 1920), ')
ns = {'__file__': LIB + '/../examples/x.py', '__name__': 'garden'}; exec(compile(src, 'garden', 'exec'), ns)
g = ns['JiangnanGarden'](CW, CH, seed=7); g.camera(cx=960)
P = ns['Garden'](g); b = P.bank; r = np.random.default_rng(10)
g.sky(top='#7ea4c0', bottom='#cfdcd6', y1=470, clouds=.6, seed=1)
g.hills([(x, 300 + 26*np.sin(x*2*np.pi/1200) + 16*np.sin(x*2*np.pi/800+1)) for x in range(-240, CW+481, 240)], base=500, colour='#7a9a90', far=.5, seed=4)
g.haze(330, 460, 520, strength=.45, seed=5)
def crowns(xs, y, w, h, ramps, far, leaf, n, seed, lights=(0,)):
    for i, x in enumerate(xs):
        k = i % len(xs); q = np.random.default_rng(seed + k); yy, ww, hh = y + q.uniform(-26, 22), q.uniform(*w), q.uniform(*h); rp = ramps[k % len(ramps)]
        for x2 in ([x, x + CW] if x < 200 else [x]):  # the same tree at both ends: the strip is rolled round
            g.foliage(g.crown(x2, yy, ww, hh, n=n, seed=seed + 50 + k), rp, leaf=leaf, density=1.05, far=far, light=lights[k % len(lights)], highlights=.6, seed=seed + 90 + k)
crowns(range(0, CW, 96), 440, (130, 190), (60, 100), ('far', 'jade'), .6, (2.5, 4.5), 8, 100)
g.haze(380, 470, 540, strength=.3, seed=6)
crowns(range(20, CW, 178), 392, (210, 290), (140, 200), ('jade', 'spring', 'deep', 'jade', 'olive'), .34, (3, 5.2), 20, 700, (0, .04, 0))
g.haze(330, 470, 600, strength=.2, seed=7)
low = np.zeros((CH, CW), np.float32)
before = g.C.copy()
P.buildings()
# a small water pavilion, for the side panel
px, base = 4220, 596
g.stonework(px-120, base-22, px+120, base+8, course=(11, 13), block=(40, 80), damp=.5, seed=800)
g.fill(((np.arange(CH)[:, None] > 470) & (np.arange(CH)[:, None] < base-22) & (np.abs(np.arange(CW)[None]-px) < 92)).astype(np.float32), '#22302b')
for i in range(4): g.lattice(px-86+i*43, 488, px-43+i*43, base-22, 'grid', cell=9, bar=1.7, frame=3.2, kind='door', seed=810+i)
g.fretwork(px-90, px+90, 478, h=14, cell=7); g.beam(px-98, px+98, 464, 478)
for x in (px-92, px+92): g.column(x, 464, base-22, 12)
g.roof(px, 372, 458, 90, 290, upturn=46, flare=26, rows=30, courses=12, ridge_h=15, soffit=9, shadow=34, seed=820)
for x in (px-68, px+68): g.lantern(x, 462, h=32, cord=10)
built = smooth(.02, .08, np.abs(g.C - before).max(-1))
before = g.C.copy()
P.garden()
def blossom(x, kind, s=1., seed=0):
    y = float(b[int(x)])
    g.blossom_tree([([(x, y), (x-6, y-70*s), (x-20, y-140*s)], 14*s, 5), ([(x-6, y-70*s), (x+44*s, y-130*s)], 9*s, 3)], g.crown(x+8, y-165*s, 250*s, 160*s, n=14, seed=seed), kind, petal=(3.2, 5.6), density=1., far=.05, seed=seed+1)
for i, x in enumerate(list(range(1960, CW-60, 118))):
    if abs(x-px) < 175: continue
    g.foliage(g.crown(x, 556+r.uniform(-12, 10), r.uniform(130, 210), r.uniform(60, 110), n=11, size=(.2, .42), seed=900+i), ('jade', 'deep', 'spring')[i % 3], leaf=(3.5, 6), far=.14, seed=950+i)
blossom(3960, 'pink', .95, 40); blossom(4480, 'white', .9, 50); blossom(2350, 'pink', 1.05, 60); blossom(3380, 'white', 1.05, 70); blossom(2900, 'pink', .85, 80)
trunk = ([(2650, 604), (2660, 530), (2685, 440), (2700, 370)], 30, 15)
bough = [([(2698, 376), (2640, 320), (2550, 300), (2470, 330)], 9, 3), ([(2700, 370), (2745, 315), (2830, 300), (2900, 330)], 9, 3), ([(2700, 360), (2700, 310), (2670, 280)], 8, 3)]
g.willow(trunk, bough, strands=700, length=(110, 270), leaf=(3., 5.2), far=.08, sway=.3, tips=588, crown=g.crown(2690, 310, 400, 120, n=12, seed=81), gap=2.3, splay=(.06, .3), crown_anchor=.3, seed=82)
for x in list(range(1950, 4080, 64)) + list(range(4370, CW, 60)): g.rock(x+r.uniform(-14, 14), float(b[int(min(x, CW-1))])-5, r.uniform(15, 28), r.uniform(8, 13), seed=int(x))
grown = smooth(.02, .08, np.abs(g.C - before).max(-1))
src_ = g.C.copy(); g.lake(int(b.min())-2, CH, bank=b, seed=110); g.reflect(b, strength=.82, blur=(2., 8.), ripple=2.4, src=src_, seed=111)
g.ripples((0, int(b.min()), CW, CH), n=2000, light='#dcebe6', dark='#2f6358', alpha=.28, seed=112)
def boat(x0, x1, y, s):
    was = g.layer(); g.boat(x0, x1, y, h=24, seed=s); g.reflect_layer(was, y, (x0-20, y-70, x1+20, y), strength=.7, seed=s+1)
boat(1478, 1748, 640, 122); boat(4300, 4500, 690, 124); boat(2960, 3190, 660, 126)
q = np.random.default_rng(130); pads, fl = [], []
def bed(cx, y, n, w):
    for _ in range(n):
        Z = float(g.depth_at(y + q.normal(0, 26))); X = (cx + q.normal(0, w) - 960)*Z/1400; pads.append((X, Z, q.uniform(.12, .25)))
    for d in (-.6, .1, .7):
        Z = float(g.depth_at(y + 24*d)); fl.append(((cx + d*w - 960)*Z/1400, Z, .22))
for cx, y, n, w in ((1010, 770, 26, 110), (1400, 820, 20, 100), (420, 800, 20, 110), (4150, 790, 26, 80), (4620, 790, 18, 90), (2200, 790, 22, 120), (2760, 810, 22, 120), (3450, 780, 24, 130), (3800, 830, 14, 80), (1850, 760, 14, 70)): bed(cx, y, n, w)
g.lily_pads(pads, flowers=fl, seed=131)
for x, y, s, f in ((1230, 712, 84, -1), (4060, 716, 78, 1), (2560, 716, 78, 1)):
    g.rock(x, y-4, 24, 9, seed=x); was = g.layer(); g.egret(x-2, y-9, s=s, pose='stand', facing=f, seed=x+1); g.reflect_layer(was, y-2, (x-60, y-100, x+60, y-2), strength=.6, seed=x+2)
g.petals((0, 640, CW, 890), n=300, kind='pink', size=(2.5, 4.5), water=True, seed=136)
g.grain(1.)
rgb = np.roll(g.render(), DX, 1)[Y0:Y1]
al = np.maximum(np.roll(np.maximum(built, grown*.96), DX, 1), fade(CH, CW, Y0+20, Y0+250)*.9)[Y0:Y1]
finish('garden', rgb, al, saturation=.95)

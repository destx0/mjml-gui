from common import *
from papercut import Collage
from core import spline, fbm1d, polygon_mask
c = Collage(W, H, seed=42); rng = c.rng
stand = np.zeros((H, W), np.float32)          # what stands against the sky stays solid
keep = False
_piece = c.piece
def piece(*a, **k):
    global stand
    m = _piece(*a, **k)
    if keep: stand = np.maximum(stand, m)
    return m
c.piece = piece
c.background('#8cc6e7', texture='paper')
xs = np.linspace(-20, W + 20, 90)
def hill(f, amp, seed): 
    n = fbm1d(90, 14, 3, seed); return [(x, f(x) - amp * n[i]) for i, x in enumerate(xs)]
far_y = lambda x: 215 - 34 * np.sin(x / 330 + 1.0)
mid_y = lambda x: 285 - 34 * np.sin(x / 390 + 0.35)
near_y = lambda x: 372 - 26 * np.sin(x / 520 + 2.2)
box = [(W + 20, H + 20), (-20, H + 20)]
for x, y, w, h, tx, s in [(250, 95, 210, 74, 'paper', 5), (1240, 120, 230, 80, 'paper', 6), (2300, 92, 230, 80, 'paper', 9), (2960, 130, 180, 64, 'paper', 8)]:
    c.piece(mask=c.cloud_mask(x, y, w, h, puffs=4, seed=s), colour='#fbf8ef', texture=tx, torn=.6, rim=.7, shadow=.3)
keep = True
c.piece(hill(far_y, 14, 1) + box, '#a6d47f', torn=.8, rim=.9, shadow=.35)
c.piece(hill(mid_y, 10, 2) + box, '#6fb56b', torn=.8, rim=.9, shadow=.4)
def house(x, y, w, h, body, roof):
    P = c.piece
    P([(x-w/2, y), (x+w/2, y), (x+w/2, y-h), (x-w/2, y-h)], body, torn=.2, rim=.4, shadow=.35)
    P([(x-w/2-10, y-h+4), (x+w/2+10, y-h+4), (x, y-h-w*.55)], roof, torn=.25, rim=.5, shadow=.35)
    P([(x-9, y), (x+9, y), (x+9, y-28), (x-9, y-28)], '#6b4a3a', torn=.1, rim=.2, shadow=.2)
    for d in (-w*.28, w*.28):
        P([(x+d-9, y-h*.6), (x+d+9, y-h*.6), (x+d+9, y-h*.6-18), (x+d-9, y-h*.6-18)], '#ffe08a', torn=.05, rim=.1, shadow=.15)
def tree(x, y, r):
    c.piece([(x-6, y), (x+6, y), (x+5, y-r*1.5), (x-5, y-r*1.5)], '#7a5236', torn=.1, rim=.2, shadow=.25)
    c.piece(mask=c.circle_mask(x, y-r*1.6, r), colour='#3f8f55', texture='crayon', torn=.5, rim=.7, shadow=.35, angle=1.2)
g = lambda x: mid_y(x) + 26
for x, w, h, b, r in [(520, 92, 70, '#f6e7c8', '#d9534f'), (655, 78, 60, '#bfe0f2', '#e07a3c'),
                      (1500, 84, 64, '#f4b6c2', '#8e5a44'), (1950, 94, 72, '#f6e7c8', '#b8452f'), (2075, 78, 60, '#ffd9a8', '#5b7fb5'),
                      (2700, 92, 70, '#bfe0f2', '#d9534f'), (2830, 76, 58, '#f6e7c8', '#5b7fb5'), (1050, 80, 62, '#ffd9a8', '#5b7fb5')]:
    house(x, g(x), w, h, b, r)
for x, r in [(90, 32), (432, 30), (735, 32), (960, 28), (1410, 32), (1595, 26), (2170, 32), (2430, 30), (2610, 28), (2925, 32), (3110, 28)]:
    tree(x, g(x) + 2, r)
c.piece(hill(near_y, 8, 3) + box, '#3f8f55', torn=.7, rim=.9, shadow=.45)
for _ in range(110):
    x = rng.uniform(20, W-20); y = near_y(x) + rng.uniform(26, 80)
    for k in range(3):
        c.crayon([(x+k*7, y), (x+k*7+rng.normal(0, 4), y-rng.uniform(12, 22))], 3, '#2c6b3e', .9)
for x in (180, 470, 700, 1130, 1420, 1730, 1980, 2260, 2560, 2900, 3090):
    y = min(near_y(x) + rng.uniform(26, 46), 418)
    for a in np.linspace(0, 2*np.pi, 5, endpoint=False): c.dot(x+np.cos(a)*8, y+np.sin(a)*8, 6.4, '#f7f1e4')
    c.dot(x, y, 5.4, '#f7c948')
def balloon(cx, cy, r, cols, n, kid=False):
    ny, nw = cy + r*1.35, r*.42
    top = [(cx+r*np.cos(t), cy+r*np.sin(t)) for t in np.linspace(np.pi, 2*np.pi, 40)]
    R = spline([(cx+r, cy), (cx+r*.86, cy+r*.62), (cx+nw/2, ny)], 14).tolist(); L = spline([(cx-nw/2, ny), (cx-r*.86, cy+r*.62), (cx-r, cy)], 14).tolist()
    env = polygon_mask(H, W, top+R+L, ss=2)
    c.piece(mask=env, colour=cols[0], torn=.25, rim=.6, shadow=.4)
    on = env > .5
    lx = np.where(on.any(1), on.argmax(1), 0).astype(np.float32); rx = np.where(on.any(1), W-1-on[:, ::-1].argmax(1), 0).astype(np.float32)
    u = (c.XX - ((lx+rx)/2)[:, None]) / np.maximum((rx-lx)/2, 1)[:, None]
    c.piece(mask=((np.floor((u+1)/2*n) % 2) == 1).astype(np.float32)*env, colour=cols[1], torn=0, rim=0, shadow=0)
    by, bw = ny + r*.45, r*.5
    for a, b in [(cx-nw/2, cx-bw/2), (cx+nw/2, cx+bw/2)]: c.crayon([(a, ny), (b, by)], 3, '#5b4636', .95)
    if kid:
        hx, hy, hr = cx-bw*.1, by-r*.16, r*.17
        c.crayon([(hx+hr*.9, hy+hr*.6), (hx+hr*2.1, hy-hr*.9)], 5, '#f3cda6', 1.)
        c.piece(mask=c.circle_mask(hx, hy, hr), colour='#f3cda6', torn=.15, rim=.4, shadow=.3)
        c.piece([(hx-hr, hy-hr*.35), (hx+hr, hy-hr*.35), (hx+hr*.7, hy-hr*1.15), (hx-hr*.7, hy-hr*1.15)], '#3a2f5c', torn=.2, rim=.3, shadow=.2)
        c.face(hx, hy+hr*.1, hr*.95, mood='dots')
    c.piece([(cx-bw/2, by), (cx+bw/2, by), (cx+bw*.42, by+r*.34), (cx-bw*.42, by+r*.34)], '#c8955c', texture='kraft', torn=.3, rim=.6, shadow=.4)
balloon(590, 62, 36, ('#35a7a0', '#f6e7c8'), 6)
balloon(1270, 90, 40, ('#f28aa0', '#fbf8ef'), 6)
balloon(1765, 108, 84, ('#e4572e', '#f3c13a'), 8, kid=True)
balloon(2480, 84, 46, ('#35a7a0', '#f6e7c8'), 6)
finish('papercut', c.img, np.maximum(fade(H, W, 20, 230) * .92, stand))

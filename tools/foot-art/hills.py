from common import *
from dreamhills import DreamHills
which = sys.argv[1]
night = which == 'night'
HH = 700; T = HH - H                                # painted with sky above, for the light
g = DreamHills(W, HH, seed=8 if night else 5, palette='ember' if night else 'lilac', keep_stages=False)
g.finish(bloom=.4 if night else .3)
y = lambda *p: [(x, v + T) for x, v in p]
if night:
    g.sky(stops=[(0, '#0a2160'), (.35, '#163c86'), (.5, '#2a5aa6')])
    g.stars(900, 150, T+230, fade=(T+80, T+200), spikes=4, bright=.6, seed=31)
    hills = [(y((-60,170),(500,150),(1100,182),(1700,150),(2300,176),(2800,146),(3260,168)), dict(blade=4, foot=50, haze=.35, swell_scale=(260,30), rim=.6)),
             (y((-60,215),(320,130),(600,104),(900,170),(1300,236),(1600,150),(1800,112),(2050,160),(2500,232),(2900,170),(3260,190)), dict(blade=9, foot=170, swell=.4, swell_scale=(560,80), rim=1.4)),
             (y((-60,262),(500,250),(1000,292),(1500,262),(2100,282),(2700,240),(3260,280)), dict(blade=12, foot=150, swell=.45, swell_scale=(520,80), rim=1.2))]
else:
    g.sky(stops=[(0, '#93b0ee'), (.35, '#c8bff2'), (.5, '#f4c6c0')], sun_xy=(2300, T+120), glow='#ffd2a8', glow_r=.4, glow_strength=.5)
    hills = [(y((-60,160),(600,142),(1200,170),(1800,140),(2500,166),(3260,146)), dict(blade=3.5, foot=50, haze=.5, swell_scale=(260,26), rim=.6)),
             (y((-60,205),(400,170),(900,216),(1500,226),(2100,180),(2700,212),(3260,190)), dict(blade=5.5, foot=80, haze=.28, swell_scale=(300,40))),
             (y((-60,250),(300,160),(600,128),(950,196),(1350,240),(1650,160),(1850,130),(2150,178),(2600,240),(3000,196),(3260,220)), dict(blade=10, foot=170, haze=.05, swell=.55, swell_scale=(600,80), rim=1.3)),
             (y((-60,300),(600,286),(1300,316),(2000,292),(2700,306),(3260,280)), dict(blade=13, foot=140, swell=.7, swell_scale=(480,80)))]
ridges = [g.ridge(a) for a, _ in hills]
wi = 1 if night else 2
for i, (r, (_, k)) in enumerate(zip(ridges, hills)):
    g.hill(r, front=ridges[i+1:], seed=100+i, **k)
    if i == (0 if night else 1): g.trees(r, [980, 1010, 1046, 1120, 1190, 2380, 2412, 2470, 2500, 2540] if not night else [1180, 1210, 1250, 2440, 2475, 2520], 30, seed=7, haze=.35)
    if i == wi:
        a = dict(shirt='shirt_white', lamp='#ff9a30', grass='#d07a3a') if night else dict(grass='#e8c0b4')
        shot = lambda: np.asarray(g.composite().convert('RGB'), np.float32)/255
        was = shot()
        g.walker(1775, r.at(1775)+3, 62, facing=1, **a); g.walker(585, r.at(585)+3, 58, facing=-1, **a)
        people = smooth(.05, .16, np.abs(shot() - was).max(-1))
        if night:                                    # the person whole, the lantern's light as a soft glow
            X, Y = np.meshgrid(np.arange(W), np.arange(HH)); near = lambda x, w: np.abs(X - x) < w
            lit = np.maximum.reduce([np.clip(1 - np.hypot(X - x - 8*d, Y - r.at(x) + 26)/84, 0, 1)**1.6 for x, d in ((1775, 1), (585, -1))])
            people = np.maximum(smooth(.22, .36, np.abs(shot() - was).max(-1)) * np.maximum(smooth(27, 13, np.abs(X-1775)), smooth(27, 13, np.abs(X-585))), lit * .8)
g.foreground(T+352, flowers=190 if not night else 150, seed=55)
rgb = np.asarray(g.composite().convert('RGB'), np.float32)/255
al = np.zeros((HH, W), np.float32); yy = np.arange(HH)[:, None]
top = np.minimum.reduce([r.y[:W] for r in ridges])
al = np.maximum(smooth(top-11, top-1, yy), fade(HH, W, T+10, T+230)*.85)
al = np.maximum(al, people)
finish('hills-' + which, rgb[T:], al[T:], saturation=1. if night else 1.15)

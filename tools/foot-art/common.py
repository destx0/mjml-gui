"""What every painted foot artwork shares: the size, and how it fades into the desk.

A strip is 1600 x 220 on screen and painted at twice that. Composition rules (screen px):
  - the subject of the preview stands around x 880, whole within 700..1060;
  - the subject of the side panel stands around x 300, whole within 205..395;
  - the lower 150 px carry the picture: the email and the inbox card cover what is above.
"""
import os, sys
import numpy as np
from PIL import Image
LIB = os.environ.get('DRAWING_LIB', '')
sys.path.insert(0, LIB)
W, H = 3200, 440
HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.environ.get('ART_OUT', os.path.join(HERE, 'out'))

def smooth(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)

def fade(h, w, y0, y1):
    """0 above y0, 1 below y1"""
    return np.repeat(smooth(y0, y1, np.arange(h, dtype=np.float32))[:, None], w, 1)

def finish(name, rgb, alpha, saturation=0.88, nearest=False):
    """rgb: h x w x 3 in 0..1; alpha: h x w"""
    rgb = np.clip(np.asarray(rgb, np.float32), 0, 1)
    grey = (rgb @ np.array([.299, .587, .114], np.float32))[..., None]
    rgb = grey + (rgb - grey) * saturation
    rgb = np.clip(rgb, 0, 1)
    im = np.dstack([rgb, np.clip(alpha, 0, 1)])
    im = Image.fromarray((im * 255 + .5).astype(np.uint8), 'RGBA')
    if im.size != (W, H): im = im.resize((W, H), Image.NEAREST if nearest else Image.LANCZOS)
    os.makedirs(OUT, exist_ok=True)
    im.save(f'{OUT}/{name}.png')
    print(name, 'done')

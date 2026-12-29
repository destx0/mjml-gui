"""out/*.png -> artwork/<id>.<hash>.webp (the download), src/ui/footArt/thumbs/<id>.webp and src/ui/footArt/painted.ts"""
from common import *
import hashlib, io, glob
ROOT = sys.argv[1]
SOFT = .66                                                   # how strongly a picture stands on the desk
ARTS = [('linocut','Linocut','A snowy village, black and cream',1700),('papercut','Cut paper','Balloons over paper hills',1840),('delft','Delft tiles','A canal, painted in blue on tiles',1600),
        ('bear','Rainy walk','A girl, a bear and one umbrella',1760),('meadow','Kite meadow','Wildflowers from dusk into night',1840),('hills-day','Soft hills, day','Lilac grass and a walker',1800),
        ('hills-night','Soft hills, night','Amber grass and a lantern',1800),('garden','Water garden','A teahouse by a lily pond',1760),('pixel','Pixel street','Shops on a rainy night',1700)]
os.makedirs(f'{ROOT}/artwork', exist_ok=True); os.makedirs(f'{ROOT}/src/ui/footArt/thumbs', exist_ok=True)
for f in glob.glob(f'{ROOT}/artwork/*.webp'): os.remove(f)
rows = []
for id, label, hint, cx in ARTS:
    im = Image.open(f'{OUT}/{id}.png'); r, g, b, a = im.split(); a = a.point([round(v*SOFT) for v in range(256)]); im = Image.merge('RGBA', (r, g, b, a))
    buf = io.BytesIO(); im.save(buf, 'WEBP', **(dict(lossless=True, method=6) if id == 'pixel' else dict(quality=80, alpha_quality=70, method=6)))
    data = buf.getvalue(); name = f'{id}.{hashlib.sha256(data).hexdigest()[:8]}.webp'; open(f'{ROOT}/artwork/{name}', 'wb').write(data)
    im.crop((cx-460, 0, cx+460, H)).resize((322, 154), Image.LANCZOS).save(f'{ROOT}/src/ui/footArt/thumbs/{id}.webp', 'WEBP', quality=62, alpha_quality=60, method=6)
    rows.append(f"  {{ id: '{id}', label: '{label}', hint: '{hint}', file: '{name}', bytes: {len(data)} }},"); print(name, len(data)//1024, 'KB')
open(f'{ROOT}/src/ui/footArt/painted.ts', 'w').write('''/**
 * The painted artworks (written by tools/foot-art/pack.py). They are not in the
 * app: each is downloaded once, when it is chosen or with "Download all", and
 * kept in this browser (./download). A leaf module: the preferences read it.
 */
export const PAINTED_ARTS = [
''' + '\n'.join(rows) + '''
] as const;
export type PaintedArtId = (typeof PAINTED_ARTS)[number]['id'];
''')

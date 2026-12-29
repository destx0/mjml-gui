# The painted artworks

Python that paints Studio's nine painted strips. It is not part of the build: the finished pictures are in `artwork/`.

It uses the painting libraries of [claude-drawing-skill](https://github.com/cloveric/claude-drawing-skill) (MIT, Copyright (c) 2026 cloveric); `bear.py`, `garden.py`, `delft.py`, `linocut.py`, `papercut.py` and `pixel.py` reuse figures from its examples.

```sh
git clone https://github.com/cloveric/claude-drawing-skill /tmp/drawing
python3 -m venv /tmp/drawing-venv && /tmp/drawing-venv/bin/pip install numpy pillow
export DRAWING_LIB=/tmp/drawing/lib ART_OUT=/tmp/art
/tmp/drawing-venv/bin/python tools/foot-art/linocut.py      # and the others; hills.py takes day or night
/tmp/drawing-venv/bin/python tools/foot-art/pack.py "$PWD"  # all nine: artwork/, the thumbnails and painted.ts
```

`common.py` says how a strip is composed, so that nothing is cut off in the preview or the side panel. A picture that changes gets a new name (its hash), and browsers download it again.

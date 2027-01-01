# Draws the window and workspace icons (ui-*) and the assistant menu's pet-swing as 128 px alpha masks in public/icons/, in the style of the sliced ones:
# a 9 px round stroke inside a 12 px margin. Needs Pillow and numpy. Usage: python tools/icons/draw.py
# Names live in tools/icons/drawn.json, which slice.py also reads when it writes src/lib/ui/icon-names.ts.
import json
import math
from pathlib import Path

from PIL import Image, ImageDraw

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
SIZE, SCALE, W = 128, 8, 9


class Pen:
    def __init__(self):
        self.im = Image.new('L', (SIZE * SCALE, SIZE * SCALE), 0)
        self.d = ImageDraw.Draw(self.im)

    def line(self, *pts):
        p = [(x * SCALE, y * SCALE) for x, y in pts]
        self.d.line(p, fill=255, width=W * SCALE)
        r = W * SCALE / 2
        for x, y in p:
            self.d.ellipse((x - r, y - r, x + r, y + r), fill=255)

    def box(self, x0, y0, x1, y1, r):
        """Rounded rectangle whose stroke is centred on the given edges."""
        h = W / 2
        self.d.rounded_rectangle([v * SCALE for v in (x0 - h, y0 - h, x1 + h, y1 + h)], (r + h) * SCALE, outline=255, width=W * SCALE)

    def save(self, name):
        alpha = self.im.resize((SIZE, SIZE), Image.LANCZOS)
        out = Image.new('RGBA', (SIZE, SIZE), (0, 0, 0, 0))
        out.putalpha(alpha)
        out.save(ROOT / 'public' / 'icons' / f'{name}.png', optimize=True)


def plus(p): p.line((64, 24), (64, 104)); p.line((24, 64), (104, 64))
def close(p): p.line((32, 32), (96, 96)); p.line((96, 32), (32, 96))
def back(p): p.line((60, 28), (24, 64), (60, 100)); p.line((24, 64), (104, 64))
def next_(p): p.line((68, 28), (104, 64), (68, 100)); p.line((104, 64), (24, 64))
def down(p): p.line((28, 48), (64, 84), (100, 48))
def split(p): p.box(18, 24, 110, 104, 16); p.line((64, 24), (64, 104))
def sidebar(p): p.box(18, 24, 110, 104, 16); p.line((48, 24), (48, 104))
def minimize(p): p.line((28, 64), (100, 64))
def maximize(p): p.box(32, 32, 96, 96, 10)

def swing(p):
    # a bar with a wide arc swung under it, an arrow at the end
    p.line((20, 32), (108, 32))
    arc = [(64 + 42 * math.cos(a), 54 + 42 * math.sin(a)) for a in (math.radians(d) for d in range(172, 11, -4))]
    p.line(*arc)
    p.line((84, 62), (105, 60), (113, 80))


ICONS = {'ui-plus': plus, 'ui-close': close, 'ui-back': back, 'ui-next': next_, 'ui-down': down, 'ui-split': split,
         'ui-sidebar': sidebar, 'ui-minimize': minimize, 'ui-maximize': maximize, 'pet-swing': swing}

if __name__ == '__main__':
    for name, draw in ICONS.items():
        pen = Pen()
        draw(pen)
        pen.save(name)
    (HERE / 'drawn.json').write_text(json.dumps(list(ICONS), indent=2) + '\n', encoding='utf-8', newline='\n')
    print(f'{len(ICONS)} icons drawn')

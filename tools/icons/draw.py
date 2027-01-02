# Draws vector-style icons (ui-*, topic-*, learning modes) as 128 px alpha masks in public/icons/,
# in the style of the sliced ones: a 9 px round stroke inside a 12 px margin (CC0 1.0). Needs Pillow.
# Usage: python tools/icons/draw.py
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

    def circle(self, cx, cy, r):
        """Circle whose stroke is centred on radius r."""
        o = r + W / 2
        self.d.ellipse([v * SCALE for v in (cx - o, cy - o, cx + o, cy + o)], outline=255, width=W * SCALE)

    def dot(self, x, y, r=W / 2):
        self.d.ellipse([v * SCALE for v in (x - r, y - r, x + r, y + r)], fill=255)

    def arc(self, cx, cy, r, a0, a1, step=4):
        """Circular arc from a0 to a1 degrees (0 = right, 90 = down) with round caps."""
        n = max(2, int(abs(a1 - a0) / step) + 1)
        pts = [
            (cx + r * math.cos(math.radians(a0 + (a1 - a0) * i / n)),
             cy + r * math.sin(math.radians(a0 + (a1 - a0) * i / n)))
            for i in range(n + 1)
        ]
        self.line(*pts)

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


# ---- Topic icons ----

def topic_banking_finance(p):
    p.box(18, 28, 110, 100, 12)
    p.line((18, 50), (110, 50))
    p.line((36, 76), (60, 76))
    p.circle(86, 76, 9)


def topic_ecommerce_shipping(p):
    # isometric shipping parcel with tape across the top lid
    p.line((64, 18), (104, 41), (104, 87), (64, 110), (24, 87), (24, 41), (64, 18))
    p.line((24, 41), (64, 64), (104, 41))
    p.line((64, 64), (64, 110))
    p.line((44, 30), (84, 53), (84, 68))


def topic_housing_utilities(p):
    # pitched roof sheltering a house key
    p.line((18, 52), (64, 18), (110, 52))
    p.circle(40, 84, 14)
    p.line((54, 84), (106, 84))
    p.line((82, 84), (82, 100))
    p.line((102, 84), (102, 98))


def topic_social_media(p):
    # two overlapping speech bubbles with chat dots
    p.arc(32, 34, 14, 180, 270)
    p.line((32, 20), (72, 20))
    p.arc(72, 34, 14, 270, 360)
    p.line((86, 34), (86, 58))
    p.arc(72, 58, 14, 0, 90)
    p.line((72, 72), (40, 72), (18, 88), (18, 34))
    p.dot(42, 46, 4.5)
    p.dot(62, 46, 4.5)
    p.line((86, 48), (96, 48))
    p.arc(96, 62, 14, 270, 360)
    p.line((110, 62), (110, 108), (90, 94), (66, 94))
    p.arc(66, 80, 14, 90, 180)
    p.line((52, 80), (52, 72))


def topic_emotions_communication(p):
    p.circle(64, 64, 45)
    p.dot(48, 52, 5.5)
    p.dot(80, 52, 5.5)
    p.arc(64, 64, 24, 28, 152)


def topic_project_deadline(p):
    # milestone timeline bars with a completion checkmark
    p.line((22, 22), (22, 104))
    p.line((22, 34), (68, 34))
    p.line((44, 60), (98, 60))
    p.line((22, 86), (52, 86))
    p.line((70, 90), (84, 104), (108, 76))


def topic_negotiation_contract(p):
    p.box(26, 18, 102, 110, 12)
    p.line((44, 40), (84, 40))
    p.line((44, 58), (74, 58))
    wave = [(40 + 48 * i / 24, 84 - 6.5 * math.sin(2.5 * math.pi * i / 24)) for i in range(25)]
    p.line(*wave)


def topic_hr_career(p):
    p.arc(64, 34, 13, 180, 360)
    p.box(18, 34, 110, 106, 12)
    p.circle(46, 56, 7.5)
    p.arc(46, 92, 15, 205, 335)
    p.line((74, 60), (94, 60))
    p.line((74, 80), (90, 80))


def topic_it_workplace(p):
    p.line((42, 36), (18, 64), (42, 92))
    p.line((72, 26), (56, 102))
    p.line((86, 36), (110, 64), (86, 92))


def topic_trade_logistics(p):
    # corrugated shipping container above an import/export double arrow
    p.box(20, 18, 108, 64, 8)
    p.line((42, 18), (42, 64))
    p.line((64, 18), (64, 64))
    p.line((86, 18), (86, 64))
    p.line((24, 96), (104, 96))
    p.line((38, 84), (24, 96), (38, 108))
    p.line((90, 84), (104, 96), (90, 108))


# ---- Learning icons ----

def quiz_type(p):
    p.box(18, 26, 110, 102, 14)
    for x in (36, 55, 73, 92):
        p.dot(x, 46, 4.5)
    for x in (45, 64, 83):
        p.dot(x, 64, 4.5)
    p.line((42, 82), (86, 82))


def quiz_cloze(p):
    p.line((18, 50), (36, 50))
    p.box(56, 32, 110, 68, 10)
    p.line((18, 94), (110, 94))


def tone_pairs(p):
    # rising tone 2 on the left, dipping tone 3 on the right
    p.line((18, 88), (50, 34))
    p.dot(61, 66, 4.0)
    p.line((74, 54), (90, 90), (110, 40))


def sprint(p):
    p.circle(64, 72, 37)
    p.line((50, 18), (78, 18))
    p.line((64, 18), (64, 35))
    p.line((91, 45), (100, 36))
    p.line((64, 72), (82, 54))
    p.dot(64, 72, 5.5)


def trap(p):
    p.line((64, 20), (110, 104), (18, 104), (64, 20))
    p.line((64, 52), (64, 72))
    p.dot(64, 88, 4.8)


def direction_swap(p):
    p.line((22, 44), (104, 44))
    p.line((84, 26), (104, 44), (84, 62))
    p.line((106, 84), (24, 84))
    p.line((44, 66), (24, 84), (44, 102))


def measure(p):
    p.box(18, 44, 52, 84, 10)
    p.line((52, 64), (76, 64))
    p.box(76, 44, 110, 84, 10)


ICONS = {
    'ui-plus': plus, 'ui-close': close, 'ui-back': back, 'ui-next': next_, 'ui-down': down, 'ui-split': split,
    'ui-sidebar': sidebar, 'ui-minimize': minimize, 'ui-maximize': maximize,
    'topic-banking-finance': topic_banking_finance,
    'topic-ecommerce-shipping': topic_ecommerce_shipping,
    'topic-housing-utilities': topic_housing_utilities,
    'topic-social-media': topic_social_media,
    'topic-emotions-communication': topic_emotions_communication,
    'topic-project-deadline': topic_project_deadline,
    'topic-negotiation-contract': topic_negotiation_contract,
    'topic-hr-career': topic_hr_career,
    'topic-it-workplace': topic_it_workplace,
    'topic-trade-logistics': topic_trade_logistics,
    'quiz-type': quiz_type,
    'quiz-cloze': quiz_cloze,
    'tone-pairs': tone_pairs,
    'sprint': sprint,
    'trap': trap,
    'direction-swap': direction_swap,
    'measure': measure,
}

if __name__ == '__main__':
    for name, draw in ICONS.items():
        pen = Pen()
        draw(pen)
        pen.save(name)
    (HERE / 'drawn.json').write_text(json.dumps(list(ICONS), indent=2) + '\n', encoding='utf-8', newline='\n')
    print(f'{len(ICONS)} icons drawn')

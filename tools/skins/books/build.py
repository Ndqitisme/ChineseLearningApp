"""Books skin: books that open, leaf through and close around the hint panel, over a small desk set.

    blender -b --factory-startup --python tools/skins/books/build.py    # or: python build.py, with the bpy package

Everything is modelled here, no outside assets. A book is a cross-section extruded along its spine, as in "book
opening as a generalised cylinder" (Eurographics 2021, cgf.142646): every cover and leaf is a strip of fixed length
that starts at the spine, and only its direction along the way changes, so paper bends but never stretches.
Frames 0..OPEN-1 open the book, the next TURN frames leaf through it, starting and ending flat; closing plays the opening
backwards. Writes src/pet/frames/books.json and books@*x.webp. `-- preview` renders a few frames instead.
"""

import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'studio'))
from studio import *  # noqa: E402,F403

PAD = {'top': 64, 'side': 50, 'bottom': 30}
OPEN, TURN = 16, 16
W, H, T = 27.0, 37.0, 6.0                    # page width and height, thickness of the closed book
GRADE = {'exposure': 1.0, 'saturation': 1.06}
STYLES = {                                   # cover, band, view (pitch, yaw)
    'red': ((0.40, 0.032, 0.030), (0.86, 0.60, 0.22), (-34, 10)),
    'blue': ((0.035, 0.13, 0.40), (0.80, 0.84, 0.90), (-30, -12)),
    'green': ((0.03, 0.24, 0.17), (0.90, 0.72, 0.36), (-38, 4)),
}

sc = setup(samples=36, sun=2.2, fill=0.92)
PAPER = material('paper', (0.90, 0.865, 0.79), rough=0.9)
SIDE = material('paper-side', (0.80, 0.74, 0.63), rough=1.0, noise=0.16, noise_scale=1.2, stretch=(0.4, 0.05, 6))
INK = material('ink', (0.20, 0.20, 0.24), rough=0.9)
PHOTO = material('photo', (0.35, 0.60, 0.72), rough=0.8)
RIBBON = material('ribbon', (0.75, 0.10, 0.12), rough=0.5)


def strip(angle, bend, length, n=18, base=(0.0, 0.0)):
    """A sheet in cross-section: starts at `base` in direction `angle` (degrees, 0 = right, 180 = left) and turns by
    `bend(s)` degrees on the way. Returns n points (x, y); y is up off the table."""
    s = np.linspace(0, 1, n)
    a = np.radians(angle + bend(s))
    d = length / (n - 1)
    x = np.concatenate([[0], np.cumsum(np.cos((a[1:] + a[:-1]) / 2) * d)])
    y = np.concatenate([[0], np.cumsum(np.sin((a[1:] + a[:-1]) / 2) * d)])
    return np.stack([x + base[0], y + base[1]], -1)


def sheet(name, prof, height, mat, lift=0.0, u0=0.0, u1=1.0, v0=-0.5, v1=0.5, flip=1):
    """Extrudes a profile along the spine; u0..u1 and v0..v1 cut a window out of it, lifted off the paper by `lift`."""
    n = len(prof)
    s = np.linspace(u0, u1, max(4, int(n * (u1 - u0)) + 2)) * (n - 1)
    p = np.stack([np.interp(s, np.arange(n), prof[:, i]) for i in (0, 1)], -1)
    t = np.gradient(p, axis=0)
    t /= np.linalg.norm(t, axis=1, keepdims=True) + 1e-9
    p = p + np.stack([-t[:, 1], t[:, 0]], -1) * lift * flip
    v = np.array([[x, y, z * height] for z in (v0, v1) for x, y in p])
    k = len(p)
    return mesh(name, v, [(i, i + 1, k + i + 1, k + i) for i in range(k - 1)], mat)


def block(name, lower, upper, height, mat_top):
    """Pages between two profiles: a smooth top sheet and the cut edges around it."""
    n = len(lower)
    out = [sheet(name + '-top', upper, height, mat_top)]
    z = height / 2
    v, f = [], []
    for zz in (-z, z):                          # head and foot
        k = len(v)
        v += [(x, y, zz) for x, y in lower] + [(x, y, zz) for x, y in upper]
        f += [(k + i, k + i + 1, k + n + i + 1, k + n + i) for i in range(n - 1)]
    k = len(v)                                  # fore edge
    v += [(*lower[-1], -z), (*lower[-1], z), (*upper[-1], z), (*upper[-1], -z)]
    f.append((k, k + 1, k + 2, k + 3))
    return out + [mesh(name + '-edge', v, f, SIDE, smooth=False)]


def board(name, prof, height, thick, mat):
    """A cover board: the profile thickened below itself, with its edges closed."""
    t = np.gradient(prof, axis=0)
    t /= np.linalg.norm(t, axis=1, keepdims=True) + 1e-9
    nrm = np.stack([-t[:, 1], t[:, 0]], -1)
    a, b = prof, prof - nrm * thick
    loop = np.concatenate([a, b[::-1]])
    n = len(loop)
    v = [(x, y, z) for z in (-height / 2, height / 2) for x, y in loop]
    f = [(i, (i + 1) % n, n + (i + 1) % n, n + i) for i in range(n)]
    m = len(a)
    for k in (0, n):
        f += [(k + i, k + i + 1, k + n - 2 - i, k + n - 1 - i) for i in range(m - 1)]
    o = mesh(name, v, f, mat, smooth=False)
    bv = o.modifiers.new('soft', 'BEVEL')
    bv.width, bv.segments, bv.limit_method = 0.45, 3, 'ANGLE'
    return o


def print_page(prof, seed, flip):
    """Lines of text (and now and then a picture) on an open page; short bars read as print at this size."""
    r = np.random.default_rng(seed)
    out = []
    y = 0.36
    if seed % 2 == 0:
        out.append(sheet('photo', prof, H, PHOTO, 0.10, 0.20, 0.84, 0.08, 0.38, flip))
        y = 0.0
    else:
        out.append(sheet('title', prof, H, INK, 0.10, 0.24, 0.66, 0.33, 0.37, flip))
        y = 0.26
    while y > -0.40:
        out.append(sheet('line', prof, H, INK, 0.08, 0.20, 0.84 if r.random() < 0.75 else r.uniform(0.45, 0.7), y - 0.016, y + 0.006, flip))
        y -= 0.068
    return out


def book(style, o, turn=None):
    """Book at opening `o` (0 closed .. 1 open). `turn` 0..1 leafs through it: five leaves, one after another."""
    cover, band, _ = STYLES[style]
    cm = bpy.data.materials.get(f'cover-{style}') or material(f'cover-{style}', cover, rough=0.48, coat=0.12, noise=0.08, noise_scale=1.5)
    bm = bpy.data.materials.get(f'band-{style}') or material(f'band-{style}', band, rough=0.35, metal=0.55)
    out = []
    flat = lambda s: 0 * s
    # The back cover lies flat with its pages on it; the front cover and its pages swing over about the spine's edge.
    swing = 180 * o
    share = 0.5 * smoothstep(0.1, 0.95, o)      # part of the pages that has gone over to the left
    lt = T * share
    rt = T - lt
    hinge_y = T * (1 - smoothstep(0.35, 1.0, o))
    right = strip(0, flat, W + 1.6, base=(0, 0))
    out.append(board('back', right, H + 2.6, 0.9, cm))
    left = strip(swing, flat, W + 1.6, base=(0, hinge_y))
    out.append(board('front', left, H + 2.6, -0.9, cm))
    sp = np.stack([-1.5 * np.sin(np.linspace(0, math.pi, 8)) * (1 - 0.6 * o), np.linspace(-0.6, hinge_y + 0.6, 8)], -1)
    out.append(board('spine', sp, H + 2.6, 0.9, cm))
    # Gold bands and a title plate on the front cover, seen while it is closed.
    for v0, v1, u0, u1 in ((0.10, 0.30, 0.24, 0.76), (-0.40, -0.375, 0.10, 0.90), (0.405, 0.43, 0.10, 0.90)):
        out.append(sheet('band', left, H, bm, 0.95, u0, u1, v0, v1))

    arch = lambda k: (lambda s: k * np.exp(-s / 0.16) - 0.16 * k * np.sin(s * math.pi))
    open_k = smoothstep(0.55, 1.0, o)
    low = strip(0, flat, W, base=(0.2, 0.05))
    up = strip(0, arch(58 * open_k), W, base=(0.2, rt * (1 - 0.55 * open_k)))
    up[:, 1] = np.maximum(up[:, 1], rt * 0.9)
    out += block('right', low, up, H, PAPER)
    if o > 0.45:
        out += print_page(up, 3, 1)
    if lt > 0.15:
        # Mirror of the right-hand pages, turned with the front cover.
        a = math.radians(swing - 180)
        m = lambda p: np.stack([-p[:, 0] * math.cos(a) - p[:, 1] * math.sin(a), -p[:, 0] * math.sin(a) + p[:, 1] * math.cos(a) + hinge_y], -1)
        up2 = strip(0, arch(58 * open_k), W, base=(0.2, lt * (1 - 0.55 * open_k)))
        up2[:, 1] = np.maximum(up2[:, 1], lt * 0.9)
        L, U = m(low), m(up2)
        out += block('left', L, U, H, PAPER) + print_page(U, 8, -1)
    flying = []
    if turn is not None:
        flying = [q for q in ((turn - 0.15 * k) / 0.4 for k in range(5)) if 0 < q < 1]
    elif 0.12 < o < 1:
        # While the cover swings, the leaves between it and the block fan out behind it.
        flying = [f for f in ((o - d) / (1 - d * 0.4) for d in (0.10, 0.20, 0.31, 0.43)) if 0.04 < f < 0.97]
    for i, q in enumerate(flying):
        e = q * q * (3 - 2 * q)
        ang = 8 + 164 * e
        # Air holds the free edge back: the leaf trails its own turn, most when upright.
        lag = -62 * math.sin(math.pi * e)
        y0 = max(rt, lt) * 0.9
        p = strip(ang - lag * 0.35, lambda s, lag=lag: lag * s ** 1.25, W - 0.3, 24, (0, y0))
        out.append(sheet('leaf', p, H, PAPER))
        out.append(sheet('leaf-print', p, H, INK, 0.08, 0.24, 0.8, 0.2, 0.225, 1))
        for y in (0.1, 0.0, -0.1, -0.2):
            for side in (1, -1):
                out.append(sheet('leaf-print', p, H, INK, 0.08, 0.2, 0.84, y - 0.02, y, side))
    return out


def pose(objs, style):
    """Lays the book as it is held in front of the reader: the spine upright on the screen, tipped back a little."""
    pitch, yaw = STYLES[style][2]
    # Model: x right, y off the table, z up the page. The camera looks along +y, so "off the table" faces it.
    base = Matrix(((1, 0, 0, 0), (0, -1, 0, 0), (0, 0, 1, 0), (0, 0, 0, 1)))
    m = Matrix.Rotation(math.radians(yaw), 4, 'Z') @ Matrix.Rotation(math.radians(pitch), 4, 'X') @ base
    for o in objs:
        o.matrix_world = m
    return objs


def clear(objs):
    for o in objs:
        me = o.data
        bpy.data.objects.remove(o)
        bpy.data.meshes.remove(me)


# ------------------------------------------------------------------ desk set

def slab(name, w, d, h, x, z, yaw, cover, band):
    """A closed book lying flat, its spine toward the viewer."""
    out = []
    cm = material(f'c-{name}', cover, rough=0.5, coat=0.1, noise=0.08, noise_scale=1.5)
    def box(n, sx, sy, sz, cx, cy, cz, mat, e=9):
        v, f = superellipsoid((sx, sy, sz), (cx, cy, cz), e=e, n=64)
        return mesh(n, v, f, mat)
    out.append(box('pages', w / 2 - 1.2, d / 2 - 1.0, h / 2 - 0.9, 0, 1.4, h / 2, SIDE))
    for zz in (0.75, h - 0.75):
        out.append(box('board', w / 2, d / 2, 0.85, 0, 0, zz, cm))
    out.append(box('spine', w / 2, 1.5, h / 2, 0, -d / 2 + 0.4, h / 2, cm, 6))
    bm = material(f'b-{name}', band, rough=0.35, metal=0.5)
    for k in (-0.34, 0.34):
        out.append(box('band', 1.0, 1.55, h / 2 + 0.05, k * w, -d / 2 + 0.34, h / 2, bm, 6))
    out.append(box('title', w * 0.17, 1.55, h * 0.16, 0, -d / 2 + 0.3, h / 2, bm, 6))
    m = Matrix.Translation((x, 0, z)) @ Matrix.Rotation(math.radians(yaw), 4, 'Z')
    for o in out:
        o.matrix_world = m
    return out


def mug():
    c = material('mug', (0.90, 0.88, 0.84), rough=0.25, coat=0.6)
    tea = material('tea', (0.20, 0.075, 0.02), rough=0.1, coat=1)
    stripe = material('stripe', (0.10, 0.34, 0.42), rough=0.3, coat=0.5)
    z = np.array([0, 0.3, 1.2, 3, 8, 13, 16.2, 17.0, 17.2, 16.8, 15.5, 13])
    r = np.array([6.0, 7.4, 8.2, 8.6, 8.9, 9.0, 9.0, 8.9, 8.5, 8.1, 8.0, 7.9])
    # The profile turns back down inside the rim, which tube() cannot follow: the rings are built directly.
    a = np.linspace(0, 2 * math.pi, 48, endpoint=False)
    v = np.array([(rr * math.cos(t), rr * math.sin(t), zz) for zz, rr in zip(z, r) for t in a])
    out = [mesh('mug', v, grid_faces(12, 48, True), c)]
    v = np.array([(rr * math.cos(t), rr * math.sin(t), zz) for zz, rr in ((5.0, 8.82), (5.2, 8.95), (8.2, 9.05), (8.4, 8.95)) for t in a])
    out.append(mesh('stripe', v, grid_faces(4, 48, True), stripe))
    v, f = superellipsoid((8.0, 8.0, 0.3), (0, 0, 14.6))
    out.append(mesh('tea', v, f, tea))
    t = np.linspace(-1.35, 1.35, 24)
    v, f = tube(np.stack([8.4 + 5.2 * np.cos(t), 0 * t, 8.8 + 5.4 * np.sin(t)], -1), 1.35, 16)
    return out + [mesh('handle', v, f, c)]


def pencils():
    cup = material('cup', (0.06, 0.16, 0.30), rough=0.45, coat=0.25)
    rim = material('cup-rim', (0.82, 0.62, 0.30), rough=0.3, metal=0.8)
    a = np.linspace(0, 2 * math.pi, 48, endpoint=False)
    ring = lambda prof: np.array([(r * math.cos(t), r * math.sin(t), z) for z, r in prof for t in a])
    out = [mesh('cup', ring(((0, 7.0), (0.4, 8.3), (1.4, 8.8), (21, 9.6), (22, 9.5), (22, 8.6), (8, 8.0))), grid_faces(7, 48, True), cup),
           mesh('rim', ring(((20.2, 9.55), (20.4, 9.85), (22.2, 9.9), (22.5, 9.5), (22.2, 8.7), (20, 8.6))), grid_faces(6, 48, True), rim)]
    wood = material('wood', (0.72, 0.48, 0.25), rough=0.7)
    lead = material('lead', (0.05, 0.05, 0.06), rough=0.5)
    for i, (x, y, lean, turn, L, c) in enumerate(((-4.2, 1, -11, 0.2, 44, (0.90, 0.52, 0.06)), (1.0, 3.5, 2, 0.5, 49, (0.72, 0.08, 0.10)),
                                                  (4.6, -1, 12, 0.1, 41, (0.06, 0.42, 0.40)))):
        m = material(f'pencil{i}', c, rough=0.35, coat=0.4)
        d = np.array([math.sin(math.radians(lean)), 0.05, math.cos(math.radians(lean))])
        b = np.array([x, y, 2.0])
        six = lambda s0, s1, r0, r1, mat, n=6, k=2: mesh('p', *tube(b + d * np.linspace(s0, s1, k)[:, None], np.linspace(r0, r1, k), n), mat, smooth=n > 6)
        out += [six(0, L, 1.85, 1.85, m), six(L, L + 4.6, 1.8, 0.6, wood, 20), six(L + 4.6, L + 6.4, 0.62, 0.08, lead, 16)]
    # A brush pen among them, for writing characters.
    bamboo = material('penstem', (0.50, 0.30, 0.12), rough=0.4, coat=0.3)
    hair = material('penhair', (0.10, 0.08, 0.075), rough=0.7)
    d = np.array([math.sin(math.radians(-3)), -0.04, 1.0])
    b = np.array([-1.0, -3.6, 2.0])
    s = np.linspace(0, 40, 30)
    v, f = tube(b + d * s[:, None], 1.35, 20)
    out.append(mesh('stem', v, f, bamboo))
    s = np.linspace(0, 9.5, 20)
    v, f = tube(b + d * (40 + s)[:, None], 1.75 * np.sin(np.linspace(0.75, 3.1, 20)) ** 0.8 + 0.06, 20)
    out.append(mesh('tip', v, f, hair))
    return out


def fit(objs, pad=2):
    v = np.concatenate([np.array([o.matrix_world @ p.co for p in o.data.vertices]) for o in objs])
    return (math.floor(v[:, 0].min()) - pad, math.floor(v[:, 2].min()) - pad, math.ceil(v[:, 0].max()) + pad, math.ceil(v[:, 2].max()) + pad)


def frames():
    """(opening, turning) of every frame; the opening is even in time, the app eases it."""
    return [(i / (OPEN - 1), None) for i in range(OPEN)] + [(1.0, (i + 1) / (TURN + 1)) for i in range(TURN)]


def main():
    stack = (slab('s1', 62, 40, 9.5, 0, 0, -4, (0.13, 0.30, 0.36), (0.85, 0.66, 0.30))
             + slab('s2', 54, 38, 8, 2, 9.5, 5, (0.62, 0.20, 0.10), (0.88, 0.80, 0.62))
             + slab('s3', 48, 36, 7, -2, 17.5, -7, (0.72, 0.55, 0.22), (0.30, 0.16, 0.08)))
    desk = {'stack': stack, 'mug': mug(), 'pencils': pencils()}
    box = (-36, -24, 36, 40)
    if 'preview' in sys.argv:
        only = [a for a in sys.argv if a in STYLES] or ['red']
        fr = frames()
        for st in only:
            for i in (0, 4, 7, 10, 13, 15, 16, 20):
                objs = pose(book(st, *fr[i]), st)
                save(to_scale(render(box, objs), 3, **GRADE), os.path.join(TMP, f'book-{st}-{i:02d}.png'))
                clear(objs)
        for n, o in desk.items():
            save(to_scale(render(fit(o), o), 3, **GRADE), os.path.join(TMP, f'desk-{n}.png'))
        return
    at = Atlas('books', 1024, **GRADE)
    for st in STYLES:
        shots = []
        for o, t in frames():
            objs = pose(book(st, o, t), st)
            shots.append(render(box, objs))
            clear(objs)
        at.add(f'book-{st}', shots, box, (0, 0))
    for n, o in desk.items():
        bx = fit(o)
        at.add(n, [render(bx, o)], bx, (0, 0))
    at.write({'pad': PAD, 'open': OPEN, 'turn': TURN})


main()

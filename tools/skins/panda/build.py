"""Panda skin: a panda sitting on the hint panel's top edge with a sprig of bamboo, and bamboo up both sides.

    blender -b --factory-startup --python tools/skins/panda/build.py     # or: python build.py, with the bpy package

Everything is modelled here, no outside assets. The panda is split into body, legs, arms and a head in a grid of
poses, so the app can turn, tilt and dangle each part on its own; the bamboo is split into internodes that the app
stacks to the panel's height and leaf sprigs that hang from the nodes. Writes src/pet/frames/panda.json, panda@*x.webp.
`-- preview` renders one assembled picture instead.
"""

import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'studio'))
from studio import *  # noqa: E402,F403

PAD = {'top': 100, 'side': 44, 'bottom': 30}
YAWS = [-21, -14, -7, 0, 7, 14, 21]
PITCHES = [3, 17]
WHITE = np.array([0.95, 0.935, 0.90])
BLACK = np.array([0.018, 0.017, 0.020])
GREENS = [(0.175, 0.34, 0.07), (0.115, 0.27, 0.075)]
LEAF = [(0.07, 0.235, 0.04), (0.12, 0.33, 0.05), (0.20, 0.42, 0.075)]

sc = setup(samples=40, sun=2.9, fill=1.05)
rng = np.random.default_rng(11)
FUR = material('fur', (1, 1, 1), rough=0.8, attr='Col')
SKIN_W = material('skin-white', tuple(WHITE * 0.85), rough=1)
SKIN_B = material('skin-black', tuple(BLACK), rough=1)
PAW = material('paw', (0.20, 0.105, 0.10), rough=0.55, subsurface=0.2)
NOSE = material('nose', (0.012, 0.010, 0.011), rough=0.28, coat=0.6)
EYE = material('eye', (0.010, 0.006, 0.005), rough=0.08, coat=1)
GLINT = material('glint', (1, 1, 1), emit=1.0)
LID = material('lid', (0.13, 0.11, 0.11), rough=0.9)
MOUTH = material('mouth', (0.16, 0.03, 0.035), rough=0.5)


def furry(name, v, f, skin, length, color, density=16, comb=(0, 0, -1), **k):
    return [mesh(name, v, f, skin), fur(name + '-fur', v, f, FUR, density, length, color, rng, comb, **k)]


def const(c):
    return lambda p, n: np.tile(c, (len(p), 1))


def short(x):
    return lambda p, n: np.full(len(p), x)


# ------------------------------------------------------------------ panda

def patch(p, sx):
    """0..1 mask of an eye patch on the head, seen from the front: a drop that slants down and outward."""
    x, z = p[:, 0] * sx - 12.2, p[:, 2] - 0.2
    a = math.radians(34)
    u, w = x * math.cos(a) + z * math.sin(a), -x * math.sin(a) + z * math.cos(a)
    w2 = w + 1.0
    d = np.sqrt((u / 6.6) ** 2 + (w2 / 9.0) ** 2)
    return np.where(p[:, 1] < 0, 1 - smoothstep(0.92, 1.06, d), 0)


def skull_shape(p):
    p = p.copy()
    k = 1 + 0.11 * np.clip(-p[:, 2], 0, 1) - 0.05 * np.clip(p[:, 2], 0, 1)
    p[:, 0] *= k
    return p


SKULL = np.array([30.0, 25.0, 25.0])


def skull_y(x, z):
    k = 1 + 0.11 * max(-z / SKULL[2], 0) - 0.05 * max(z / SKULL[2], 0)
    return -SKULL[1] * math.sqrt(max(0.0, 1 - (x / SKULL[0] / k) ** 2 - (z / SKULL[2]) ** 2))


def head_parts():
    v, f = superellipsoid(SKULL, shape=skull_shape, n=64)

    def col(p, n):
        m = np.maximum(patch(p, 1), patch(p, -1))[:, None]
        return WHITE * (1 - m) + BLACK * m

    def ln(p, n):
        m = np.maximum(patch(p, 1), patch(p, -1))
        cheek = smoothstep(12, 30, np.abs(p[:, 0])) * smoothstep(8, -12, p[:, 2])
        front = smoothstep(-10, -24, p[:, 1]) * smoothstep(14, 4, np.abs(p[:, 0]))
        return (3.4 + 2.4 * cheek - 1.4 * front) * (1 - 0.5 * m)

    skull = furry('skull', v, f, SKIN_W, ln, col, 18, comb=(0, 0.3, -0.75))
    parts = {'all': list(skull), 'open': [], 'shut': [], 'calm': [], 'chew0': [], 'chew1': []}
    for sx in (-1, 1):
        ev, ef = superellipsoid((9.6, 5.0, 9.6), (sx * 21.5, 3, 20.5), rot(y=sx * 18))
        parts['all'] += furry('ear', ev, ef, SKIN_B, short(3.0), const(BLACK), 18, comb=(sx * 0.2, 0, 0.5))
        ex, ez = sx * 11.2, 2.2
        ey = skull_y(ex, ez) - 0.9
        v, f = superellipsoid((3.9, 2.4, 4.3), (ex, ey, ez))
        parts['open'].append(mesh('eye', v, f, EYE))
        v, f = superellipsoid((1.25, 0.6, 1.35), (ex - 1.2, ey - 2.3, ez + 1.6))
        parts['open'].append(mesh('glint', v, f, GLINT))
        v, f = superellipsoid((0.6, 0.4, 0.6), (ex + 1.4, ey - 2.1, ez - 1.5))
        parts['open'].append(mesh('glint', v, f, GLINT))
        t = np.linspace(-1, 1, 15)
        arc = np.stack([ex + 4.1 * t, np.full(15, ey - 1.7) + 0.9 * t * t, ez + 0.9 - 2.5 * (t * t)], -1)
        v, f = tube(arc, 0.62 * np.sqrt(1.02 - t * t) + 0.12, 10)
        parts['shut'].append(mesh('lid', v, f, LID))
    mz = lambda p, n: np.where(p[:, 2] > -9, 1.3, 1.7)
    v, f = superellipsoid((12.0, 11.0, 8.2), (0, -19.5, -8.2))
    parts['all'] += furry('muzzle', v, f, SKIN_W, mz, const(WHITE), 24, comb=(0, 0.6, -0.6))
    v, f = superellipsoid((4.9, 2.9, 3.1), (0, -30.4, -5.0), e=2.4, shape=lambda p: p * np.stack([1 + 0.22 * p[:, 2], np.ones(len(p)), np.ones(len(p))], -1))
    parts['all'].append(mesh('nose', v, f, NOSE))
    # Mouth: a soft "w" under the nose, on the muzzle.
    for sx in (-1, 1):
        t = np.linspace(0, 1, 12)
        x = sx * 4.6 * t
        z = -10.6 - 2.3 * np.sin(math.pi * t * 0.92)
        y = -19.5 - 11.0 * np.sqrt(np.clip(1 - (x / 12) ** 2 - ((z + 8.2) / 8.2) ** 2, 0, 1)) - 1.3
        v, f = tube(np.stack([x, y, z], -1), 0.55, 10)
        parts['calm'].append(mesh('lip', v, f, NOSE))
    for key, jaw in (('chew0', 2.2), ('chew1', 4.6)):
        v, f = superellipsoid((7.6, 7.5, 5.4), (0, -18.5, -13.4 - jaw))
        parts[key] += furry('jaw', v, f, SKIN_W, short(1.4), const(WHITE), 22, comb=(0, 0.6, -0.6))
        v, f = superellipsoid((4.4, 2.2, 0.9 + jaw * 0.42), (0, -28.0, -13.4 - jaw * 0.25))
        parts[key].append(mesh('mouth', v, f, MOUTH))
    return parts


def body_parts():
    def shape(p):
        p = p.copy()
        k = 1 - 0.16 * np.clip(p[:, 2], 0, 1)
        p[:, 0] *= k
        return p
    v, f = superellipsoid((31.5, 24, 27.5), (0, 4, 25.5), n=64, shape=shape)

    def col(p, n):
        z = p[:, 2] + 2.5 * np.sin(p[:, 0] * 0.13) + 0.05 * np.abs(p[:, 0]) ** 1.3
        m = smoothstep(39.5, 42, z)[:, None]
        return WHITE * (1 - m) + BLACK * m
    return furry('body', v, f, SKIN_W, short(4.2), col, 15)


def leg_parts(sx):
    out = []
    v, f = superellipsoid((12.5, 17, 11.5), (sx * 20, -8, 9.5), rot(z=-sx * 12))
    out += furry('thigh', v, f, SKIN_B, short(3.4), const(BLACK), 15)
    r = rot(x=-6, y=sx * 14, z=-sx * 10)
    c = np.array([sx * 22.5, -26, 7.2])
    v, f = superellipsoid((10.8, 8.5, 12.2), c, r, e=2.3)
    bare = lambda p, n: np.where(n[:, 1] < -0.85, 0.9, 2.8)
    out += furry('foot', v, f, SKIN_B, bare, const(BLACK), 18)
    pads = [(0, -2.6, 5.4, 4.3)] + [(x, z, 1.9, 2.2) for x, z in ((-6.0, 4.0), (-2.2, 6.9), (2.2, 6.9), (6.0, 4.0))]
    for x, z, a, b in pads:
        y = -8.5 * (max(0.0, 1 - abs(x / 10.8) ** 2.3 - abs(z / 12.2) ** 2.3)) ** (1 / 2.3) - 0.5
        v, f = superellipsoid((a, 1.3, b), r @ np.array([x, y, z]) + c, r, n=28)
        out.append(mesh('pad', v, f, PAW))
    return out


def arm_parts(sx, pts, radii):
    k = np.linspace(0, 1, 24)
    src = np.linspace(0, 1, len(pts))
    path = np.stack([np.interp(k, src, [p[i] for p in pts]) for i in range(3)], -1)
    for _ in range(6):
        path[1:-1] = (path[:-2] + 2 * path[1:-1] + path[2:]) / 4
    rad = np.interp(k, src, radii)
    rad[0], rad[-1] = rad[0] * 0.55, rad[-1] * 0.55
    rad[1], rad[-2] = rad[1] * 0.88, rad[-2] * 0.88
    v, f = tube(path, rad, 32)
    return furry('arm', v, f, SKIN_B, short(3.0), const(BLACK), 17)


# ------------------------------------------------------------------ bamboo

def leaf_mesh(name, base, direction, length, width, droop, roll, mat):
    """A lance-shaped leaf: folded along its midrib, drooping toward the tip."""
    n, m = 18, 7
    d = np.asarray(direction, float)
    d /= np.linalg.norm(d)
    side = np.cross(d, [0, -1, 0.15])
    side /= np.linalg.norm(side)
    nrm = np.cross(side, d)
    c, s = math.cos(roll), math.sin(roll)
    side, nrm = side * c + nrm * s, nrm * c - side * s
    t = np.linspace(0, 1, n)
    w = width / 2 * np.clip(np.sin(math.pi * np.clip(t, 0, 1) ** 0.62) ** 0.9, 0, 1) * (1 - 0.25 * t) + 0.12
    mid = np.asarray(base) + d * (t * length)[:, None] + np.array([0, 0, -1.0]) * (droop * length * t ** 2)[:, None]
    u = np.linspace(-1, 1, m)
    v = mid[:, None] + side * (w[:, None] * u)[..., None] + nrm * (0.35 * w[:, None] * np.abs(u))[..., None]
    return mesh(name, v.reshape(-1, 3), grid_faces(n, m), mat)


LEAVES = [material(f'leaf{i}', c, rough=0.42, subsurface=0.0, noise=0.12, noise_scale=0.12) for i, c in enumerate(LEAF)]
TWIG = material('twig', (0.22, 0.30, 0.07), rough=0.6)
CULMS = [material(f'culm{i}', c, rough=0.3, coat=0.35, noise=0.10, noise_scale=0.35, stretch=(1, 1, 0.06)) for i, c in enumerate(GREENS)]
RING = [material(f'ring{i}', tuple(np.array(c) * 1.25 + 0.05), rough=0.5) for i, c in enumerate(GREENS)]
WAX = material('wax', (0.55, 0.66, 0.42), rough=0.8)
SHEATH = material('sheath', (0.24, 0.13, 0.065), rough=0.6, attr='Col', noise=0.2, noise_scale=0.6, stretch=(2, 2, 0.12))


def sprig(seed, sx, leaves, reach, base=(0, 0, 0), rise=0.35):
    """A twig from a node with a fan of leaves at its end and a few along it."""
    r = np.random.default_rng(seed)
    t = np.linspace(0, 1, 10)
    b = np.asarray(base, float)
    path = b + np.stack([sx * reach * t, -1.5 * t, reach * (rise * t - 0.28 * t ** 3)], -1)
    v, f = tube(path, 0.75 - 0.4 * t, 8)
    out = [mesh('twig', v, f, TWIG)]
    for i in range(leaves):
        k = 1 - 0.62 * (i / max(1, leaves - 1)) ** 1.3
        p = b + np.array([sx * reach * k, -1.5 * k - 0.35 * i, reach * (rise * k - 0.28 * k ** 3)])
        a = math.radians(r.uniform(-62, 18) if i else -12)
        d = (sx * math.cos(a) * (1 if i % 3 else 0.75), r.uniform(-0.25, 0.05), math.sin(a))
        L = r.uniform(19, 27) * (1 - 0.06 * i)
        out.append(leaf_mesh('leaf', p, d, L, r.uniform(4.6, 6.0), r.uniform(0.10, 0.32), r.uniform(-0.5, 0.5),
                             LEAVES[int(r.integers(0, 3))]))
    return out


def internode(height, radius, k):
    """One length of culm from node to node: a slight waist, the double ring of the node and a waxy band under it."""
    z = np.linspace(0, height, 40)
    flare = np.exp(-z / 2.2) + np.exp(-(height - z) / 2.2)
    r = radius * (0.955 + 0.055 * flare)
    v, f = tube(np.stack([0 * z, 0 * z, z], -1), r, 40)
    out = [mesh('culm', v, f, CULMS[k])]
    for z0, rr, th in ((0.9, 1.11, 0.85), (-0.9, 1.07, 0.75)):
        a = np.linspace(-1, 1, 9)
        v, f = tube(np.stack([0 * a, 0 * a, z0 + th * 1.5 * a], -1), radius * (1.0 + (rr - 1) * np.sqrt(1.01 - a * a)), 40)
        out.append(mesh('ring', v, f, RING[k]))
    zz = np.linspace(height - 5.0, height - 1.9, 6)
    v, f = tube(np.stack([0 * zz, 0 * zz, zz], -1), radius * np.array([0.9, 0.972, 0.985, 0.995, 1.0, 0.9]), 40)
    out.append(mesh('wax', v, f, WAX))
    return out


def shoot(height, radius, seed):
    """A bamboo shoot: a spindle wrapped in overlapping pointed sheaths with green tips."""
    r = np.random.default_rng(seed)
    prof = lambda z: radius * np.power(np.clip(1 - (np.clip(z, 0, height) / height) ** 1.9, 0, 1), 0.72)
    z = np.linspace(0, height, 40)
    v, f = tube(np.stack([0 * z, 0 * z, z], -1), prof(z) + 0.05, 30)
    out = [mesh('core', v, f, SHEATH)]
    n = 9
    for i in range(n):
        z0 = height * 0.78 * i / n
        h = height * (0.52 - 0.02 * i)
        a0 = -math.pi / 2 + (i % 3 - 1) * 1.5 + r.uniform(-0.25, 0.25) + (i // 3) * 0.7
        u, t = np.meshgrid(np.linspace(-1, 1, 17), np.linspace(0, 1, 16))
        ang = a0 + u * 1.35 * np.sqrt(np.clip(1 - t ** 1.5, 0, 1))
        zz = z0 + h * t
        rad = prof(zz) + 0.25 + 0.5 * (1 - np.abs(u)) * (1 - t) + 0.9 * t ** 4
        vv = np.stack([rad * np.cos(ang), rad * np.sin(ang), zz], -1).reshape(-1, 3)
        k = smoothstep(0.72, 1.0, t).reshape(-1, 1)
        edge = smoothstep(0.75, 1.0, np.abs(u)).reshape(-1, 1)
        base = np.array([0.30, 0.155, 0.075]) * (1 - 0.35 * edge) * r.uniform(0.85, 1.15)
        out.append(mesh('sheath', vv, grid_faces(16, 17), SHEATH, colors=base * (1 - k) + np.array([0.16, 0.30, 0.06]) * k))
    return out


def tuft(seed, n, height, spread):
    """Dwarf bamboo: broad leaves fanning up from the ground."""
    r = np.random.default_rng(seed)
    out = []
    for i in range(n):
        a = -1 + 2 * (i + 0.5) / n + r.uniform(-0.12, 0.12)
        d = (a * spread, r.uniform(-0.35, 0.1), 1)
        L = height * (1.05 - 0.35 * a * a) * r.uniform(0.85, 1.1)
        out.append(leaf_mesh('leaf', (a * 3.5, -0.4 * i, 0), d, L, r.uniform(5.2, 6.8), 0.16 + 0.3 * abs(a), r.uniform(-0.4, 0.4),
                             LEAVES[int(r.integers(0, 3))]))
    return out


def stone(rx, rz, seed, c):
    r = np.random.default_rng(seed)
    k = r.normal(0, 0.06, (3, 3))
    v, f = superellipsoid((rx, rx * 0.7, rz), (0, 0, rz * 0.62), e=2.5, shape=lambda p: p + 0.5 * np.sin(p @ (k * 30) + seed) * 0.08)
    return [mesh('stone', v, f, material('stone', c, rough=0.85, noise=0.15, noise_scale=0.25))]


# ------------------------------------------------------------------ assembly

HEAD_AT = np.array([0, -7, 63])


def set_head(parts, yaw, pitch, eyes='open', mouth='calm'):
    m = Matrix.Translation(HEAD_AT) @ Matrix.Rotation(math.radians(yaw), 4, 'Z') @ Matrix.Rotation(math.radians(pitch), 4, 'X')
    for group in parts.values():
        for o in group:
            o.matrix_world = m
    return parts['all'] + parts[eyes] + parts[mouth]


def main():
    preview = 'preview' in sys.argv
    head, body = head_parts(), body_parts()
    legs = {s: leg_parts(s) for s in (-1, 1)}
    rest_arm = arm_parts(-1, [(-25, -3, 41), (-30, -14, 28), (-20, -27, 21)], [9.5, 8.6, 8.2])
    hold_arm = arm_parts(1, [(25, -3, 41), (31, -17, 29), (17, -31, 31)], [9.5, 8.6, 8.2])
    # The stalk she holds: across the paw, its leafy end at the mouth when the arm is up.
    a, b = np.array([24.0, -39.0, 17.0]), np.array([6.5, -40.0, 49.0])
    t = np.linspace(0, 1, 20)
    v, f = tube(a + (b - a) * t[:, None], 2.1 + 0.35 * np.exp(-((t - 0.5) / 0.03) ** 2), 20)
    hold = [mesh('stalk', v, f, CULMS[0])] + sprig(5, -1, 4, 9, b, 0.2)
    thumb_v, thumb_f = superellipsoid((7.6, 4.2, 5.2), (17, -40.5, 31.5), rot(y=28))
    hold += furry('thumb', thumb_v, thumb_f, SKIN_B, short(1.8), const(BLACK), 20)
    bamboo = {'culm-a': internode(46, 6.6, 0), 'culm-b': internode(40, 4.8, 1)}
    sprigs = {'sprig-a': sprig(21, 1, 6, 15), 'sprig-b': sprig(33, 1, 5, 11, rise=0.7), 'sprig-c': sprig(47, 1, 7, 19, rise=0.15),
              'sprig-d': sprig(58, 1, 4, 8, rise=1.0)}
    low = {'tuft-a': tuft(4, 7, 27, 1.1), 'tuft-b': tuft(8, 6, 20, 1.3), 'shoot-a': shoot(27, 6.5, 3), 'shoot-b': shoot(18, 5.2, 9), 'stone-a': stone(13, 7.5, 2, (0.34, 0.35, 0.36)),
           'stone-b': stone(8.5, 5.5, 5, (0.42, 0.41, 0.39))}

    panda = [*body, *legs[-1], *legs[1], *rest_arm, *hold_arm, *hold]
    hb = (-43, 28, 43, 100)
    if preview:
        atlas_img = lambda px, n: save(to_scale(px, 3, **GRADE), os.path.join(TMP, n))
        atlas_img(render((-50, -10, 50, 100), panda + set_head(head, 0, 3)), 'panda-sit.png')
        atlas_img(render((-50, -10, 50, 100), panda + set_head(head, -14, 17, 'shut', 'chew1')), 'panda-eat.png')
        for d in (bamboo, sprigs, low):
            for n, o in d.items():
                atlas_img(render((-30, -30, 50, 50), o), n + '.png')
        return
    at = Atlas('panda', 512, **GRADE)
    shade = [*set_head(head, 0, 3)]
    at.add('body', [render((-38, -9, 38, 58), body, [*shade, *rest_arm, *hold_arm])], (-38, -9, 38, 58), (0, 0))
    at.add('leg-l', [render((-40, -9, -4, 26), legs[-1], body)], (-40, -9, -4, 26), (-18, 12))
    at.add('leg-r', [render((4, -9, 40, 26), legs[1], body)], (4, -9, 40, 26), (18, 12))
    at.add('arm-l', [render((-44, 8, -8, 54), rest_arm, shade)], (-44, 8, -8, 54), (-25, 42))
    at.add('arm-r', [render((-26, 8, 46, 62), [*hold_arm, *hold], shade)], (-26, 8, 46, 62), (25, 42))
    frames = [render(hb, set_head(head, y, p, e)) for e in ('open', 'shut') for p in PITCHES for y in YAWS]
    frames += [render(hb, set_head(head, 0, PITCHES[0], 'open', m)) for m in ('chew0', 'chew1')]
    at.add('head', frames, hb, (0, 44))
    at.add('culm-a', [render((-10, -4, 10, 50), bamboo['culm-a'])], (-10, -4, 10, 50), (0, 0), step=46)
    at.add('culm-b', [render((-8, -4, 8, 44), bamboo['culm-b'])], (-8, -4, 8, 44), (0, 0), step=40)
    for n, o in sprigs.items():
        bx = fit(o)
        at.add(n, [render(bx, o)], bx, (0, 0))
    for n, o in low.items():
        bx = fit(o)
        at.add(n, [render(bx, o)], bx, (0, 0))
    at.write({'pad': PAD, 'yaws': YAWS, 'pitches': PITCHES})


def fit(objs, pad=2):
    v = np.concatenate([np.array([o.matrix_world @ p.co for p in o.data.vertices]) for o in objs if o.type == 'MESH'])
    return (math.floor(v[:, 0].min()) - pad, math.floor(v[:, 2].min()) - pad, math.ceil(v[:, 0].max()) + pad, math.ceil(v[:, 2].max()) + pad)


GRADE = {'exposure': 1.14, 'saturation': 1.04}
main()

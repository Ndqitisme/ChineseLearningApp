"""Flying swords skin: jian (straight Chinese swords) hovering behind the hint panel over a low sea of clouds.

    blender -b --factory-startup --python tools/skins/swords/build.py    # or: python build.py, with the bpy package

Everything is modelled here, no outside assets. A sword is rendered in ROLLS steps of a half turn about its own axis
(it looks the same after that), so the app can roll it as it flies; its tassel is a sprite of its own, which trails.
Blade shape: a flattened diamond section with a ridge, tapering in width and thickness to the tip, a winged guard, a
bound grip and a pommel the tassel hangs from. Writes src/pet/frames/swords.json and swords@*x.webp.
`-- preview` renders one picture of every part instead.
"""

import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'studio'))
from studio import *  # noqa: E402,F403

PAD = {'top': 72, 'side': 46, 'bottom': 36}
ROLLS = 12
BLADE, GRIP = 62.0, 15.0
STYLES = {                       # grip, tassel, inlay
    'jade': ((0.035, 0.20, 0.13), (0.06, 0.34, 0.24), (0.10, 0.46, 0.30)),
    'azure': ((0.035, 0.09, 0.27), (0.07, 0.20, 0.52), (0.08, 0.34, 0.66)),
    'crimson': ((0.20, 0.022, 0.025), (0.52, 0.045, 0.05), (0.62, 0.07, 0.06)),
}
GRADE = {'exposure': 1.0, 'saturation': 1.06}

sc = setup(samples=40, sun=2.4, fill=0.95)
STEEL = material('steel', (0.33, 0.47, 0.56), rough=0.26, metal=1.0)
EDGE = material('edge', (0.80, 0.91, 0.96), rough=0.2, metal=1.0)
GOLD = material('gold', (0.86, 0.55, 0.19), rough=0.27, metal=1.0)
CLOUD = material('cloud', (1, 1, 1), rough=1.0, attr='Col')


def tint_edges(m, color, power):
    """Blends the base colour to `color` where the surface turns away, so a white form keeps an outline on white."""
    nt = m.node_tree
    b = nt.nodes['Principled BSDF']
    src = b.inputs['Base Color'].links[0].from_socket
    lw = nt.nodes.new('ShaderNodeLayerWeight')
    lw.inputs['Blend'].default_value = power
    mix = nt.nodes.new('ShaderNodeMix')
    mix.data_type = 'RGBA'
    nt.links.new(lw.outputs['Facing'], mix.inputs[0])
    # A Mix node carries one A, B and Result per data type; these are the colour ones.
    a, c = (next(i for i in mix.inputs if i.name == n and i.type == 'RGBA') for n in 'AB')
    nt.links.new(src, a)
    c.default_value = (*color, 1)
    nt.links.new(next(o for o in mix.outputs if o.type == 'RGBA'), b.inputs['Base Color'])


tint_edges(CLOUD, (0.30, 0.44, 0.80), 0.42)

# Polished steel mirrors its surroundings: two soft boxes give the blade a bright and a dark side as it rolls.
for x, e, w in ((-170, 1.5, 42), (200, 0.7, 30)):
    v = np.array([[x - w, -260, -150], [x + w, -230, -150], [x + w, -230, 150], [x - w, -260, 150]])
    card = mesh('card', v, [(0, 1, 2, 3)], material('card', (0.9, 0.96, 1.0), emit=e))
    card.visible_camera = False
CARDS = [o for o in sc.objects if o.name.startswith('card')]


def blade(glow):
    n = 60
    z = np.linspace(0, BLADE, n)
    k = z / BLADE
    q = np.clip((k - 0.80) / 0.20, 0, 1)
    tip = 1 - q ** 1.7
    w = (3.35 - 0.75 * k) * tip + 0.02
    th = (1.55 - 0.8 * k) * (0.25 + 0.75 * tip) + 0.02
    body, edges = [], []
    for sy in (-1, 1):
        # Ridge in the middle, a shallow hollow beside it, then the ground edge.
        u = np.array([-1, -0.72, -0.36, -0.09, 0.09, 0.36, 0.72, 1])
        h = np.array([0.0, 0.42, 0.50, 1.0, 1.0, 0.50, 0.42, 0.0])
        v = np.stack([np.outer(w, u), sy * np.outer(th, h), np.repeat(z[:, None], 8, 1)], -1).reshape(-1, 3)
        f = [[], []]
        for i in range(n - 1):
            for j in range(7):
                f[j in (0, 6)].append((i * 8 + j, i * 8 + j + 1, (i + 1) * 8 + j + 1, (i + 1) * 8 + j))
        body.append(mesh('blade', v, f[0], STEEL, smooth=False))
        edges.append(mesh('edge', v, f[1], EDGE, smooth=False))
        # A thin inlaid line down the middle lights the blade from within, in the sword's own colour.
        zz = np.linspace(4, BLADE * 0.74, 40)
        ww = 0.42 * np.sin(np.linspace(0.06, 1, 40) * math.pi) ** 0.4
        yy = sy * (np.interp(zz, z, th) + 0.06)
        v = np.stack([np.stack([-ww, yy, zz], -1), np.stack([ww, yy, zz], -1)], 1).reshape(-1, 3)
        edges.append(mesh('line', v, [(2 * i, 2 * i + 1, 2 * i + 3, 2 * i + 2) for i in range(39)], glow))
    return body + edges


def guard():
    """Two lobes that curl toward the blade, thicker at the middle (the "ruyi" cloud head)."""
    t = np.linspace(-1, 1, 41)
    a = np.abs(t)
    path = np.stack([7.4 * np.sin(t * math.pi / 2 * 0.98), 0 * t, -0.9 - 1.6 * np.sin(a * math.pi) + 2.6 * a ** 4], -1)
    r = 1.55 + 0.9 * np.exp(-(t / 0.28) ** 2) + 1.15 * np.exp(-((a - 0.9) / 0.13) ** 2)
    r[0], r[-1] = 0.5, 0.5
    v, f = tube(path, r, 24)
    v[:, 1] *= 0.72
    out = [mesh('guard', v, f, GOLD)]
    v, f = superellipsoid((4.9, 2.5, 3.5), (0, 0, 0.3), e=2.5)
    return out + [mesh('guard-heart', v, f, GOLD)]


def sword(style):
    grip, tassel, inlay = STYLES[style]
    cord = material(f'cord-{style}', grip, rough=0.6, sheen=0.3)
    gem = material(f'gem-{style}', inlay, rough=0.12, coat=1)
    out = blade(material(f'line-{style}', inlay, rough=0.3, emit=2.6)) + guard()
    for sy in (-1, 1):
        v, f = superellipsoid((1.9, 1.0, 1.9), (0, sy * 2.3, 0.4))
        out.append(mesh('gem', v, f, gem))
    z = np.linspace(-2, -2 - GRIP, 90)
    r = 1.85 + 0.22 * np.sin((z + 2) / GRIP * math.pi) + 0.17 * np.abs(np.sin(z * 2.1))
    v, f = tube(np.stack([0 * z, 0 * z, z], -1), r, 24)
    v[:, 1] *= 0.85
    out.append(mesh('grip', v, f, cord))
    for z0, a, b in ((-2.6, 2.5, 0.9), (-2 - GRIP + 0.4, 2.45, 0.8)):
        v, f = superellipsoid((a, a * 0.86, b), (0, 0, z0), e=3)
        out.append(mesh('collar', v, f, GOLD))
    v, f = superellipsoid((3.5, 2.3, 2.7), (0, 0, -2 - GRIP - 2.3), e=2.3)
    out.append(mesh('pommel', v, f, GOLD))
    return out


def tassel(style):
    """Cord, a bead and a skirt of silk threads, hanging down from (0, 0)."""
    rng = np.random.default_rng(5)
    silk = material(f'silk-{style}', STYLES[style][1], rough=0.5, sheen=0.4, attr='Col')
    t = np.linspace(0, 1, 12)
    v, f = tube(np.stack([0.7 * np.sin(t * 3), 0 * t, -6.5 * t], -1), 0.42, 8)
    out = [mesh('cord', v, f, material('cordline', STYLES[style][1], rough=0.6))]
    v, f = superellipsoid((1.7, 1.7, 1.5), (0, 0, -7.2))
    out.append(mesh('bead', v, f, GOLD))
    n, K = 260, 7
    s = np.linspace(0, 1, K)
    a = rng.uniform(0, 2 * math.pi, n)
    q = np.sqrt(rng.random(n))
    L = rng.uniform(14.5, 17.5, n)
    spread = 1.1 + 1.5 * np.sin(np.clip(s, 0, 1) * 2.2) + 0.2 * s
    x = (q * np.cos(a))[:, None] * spread + 0.5 * np.sin(s * 3 + rng.uniform(0, 0.6, n)[:, None]) * s
    y = (q * np.sin(a))[:, None] * spread
    z = -8.2 - L[:, None] * s
    cu = bpy.data.hair_curves.new('silk')
    cu.add_curves([K] * n)
    cu.attributes['position'].data.foreach_set('vector', np.stack([x, y, z], -1).astype(np.float32).ravel())
    ra = cu.attributes.get('radius') or cu.attributes.new('radius', 'FLOAT', 'POINT')
    ra.data.foreach_set('value', np.tile(0.24 * (1 - 0.35 * s), n).astype(np.float32))
    col = np.ones((n, 4), dtype=np.float32)
    col[:, :3] = np.array(STYLES[style][1]) * rng.uniform(0.7, 1.3, (n, 1))
    cu.attributes.new('Col', 'FLOAT_COLOR', 'CURVE').data.foreach_set('color', col.ravel())
    cu.materials.append(silk)
    return out + [link(bpy.data.objects.new('silk', cu))]


def cloud(seed, width, height):
    """A bank of cloud: round puffs fused into one soft body, flat underneath, with a curl at each end."""
    r = np.random.default_rng(seed)
    balls = []
    n = max(5, int(width / 11))
    for i in range(n):
        u = -1 + 2 * (i + 0.5) / n + r.uniform(-0.05, 0.05)
        R = height * (0.56 - 0.26 * u * u) * r.uniform(0.8, 1.2)
        balls.append((u * (width / 2 - R), r.uniform(-4, 4), R * 0.72 + (1 - u * u) * height * r.uniform(0.0, 0.28), R))
    for sx in (-1, 1):
        balls.append((sx * (width / 2 - height * 0.2), 0, height * 0.17, height * 0.2))
    # Smaller puffs on the near side break up the row, as in piled cumulus.
    for _ in range(int(n * 1.6)):
        u = r.uniform(-0.82, 0.82)
        R = height * r.uniform(0.20, 0.33) * (1.1 - 0.45 * abs(u))
        balls.append((u * (width / 2 - R), -height * r.uniform(0.28, 0.46), height * r.uniform(0.16, 0.66) * (1 - 0.7 * u * u), R))
    vs, fs, k = [], [], 0
    for x, y, z, R in balls:
        v, f = superellipsoid((R, R * 0.8, R), (x, y, z), n=32)
        vs.append(v)
        fs += [tuple(i + k for i in q) for q in f]
        k += len(v)
    vs = np.concatenate(vs)
    top = vs[:, 2].max()
    o = mesh('cloud', vs, fs, CLOUD)
    rm = o.modifiers.new('fuse', 'REMESH')
    rm.mode, rm.voxel_size, rm.use_smooth_shade = 'VOXEL', 0.45, True
    sm = o.modifiers.new('soft', 'SMOOTH')
    sm.factor, sm.iterations = 0.5, 45
    deps = bpy.context.evaluated_depsgraph_get()
    me = bpy.data.meshes.new_from_object(o.evaluated_get(deps))
    o.hide_render = True
    bpy.data.objects.remove(o)
    v = np.array([p.co for p in me.vertices])
    # White on top, blue-lilac below, so a bank keeps its shape on a white desktop and on a dark one.
    k = smoothstep(-0.05, 0.85, v[:, 2] / top)[:, None]
    col = np.ones((len(v), 4), dtype=np.float32)
    col[:, :3] = np.array([0.36, 0.47, 0.76]) * (1 - k) + np.array([0.66, 0.73, 0.84]) * k
    me.color_attributes.new('Col', 'FLOAT_COLOR', 'POINT').data.foreach_set('color', col.ravel())
    me.materials.clear()
    me.materials.append(CLOUD)
    return [link(bpy.data.objects.new('cloud', me))]


def main():
    swords = {k: sword(k) for k in STYLES}
    tassels = {k: tassel(k) for k in STYLES}
    banks = {'cloud-a': cloud(3, 104, 30), 'cloud-b': cloud(8, 76, 24), 'cloud-c': cloud(15, 54, 18), 'cloud-d': cloud(22, 128, 34)}
    box, tbox = (-14, -24, 14, 65), (-7, -27, 7, 2)
    if 'preview' in sys.argv:
        parts = [(f'sword-{n}', box, o) for n, o in swords.items()] + [(f'tassel-{n}', tbox, o) for n, o in tassels.items()]
        for n, bx, o in parts + [(n, (-70, -6, 70, 50), o) for n, o in banks.items()]:
            save(to_scale(render(bx, o, CARDS), 3, **GRADE), os.path.join(TMP, f'{n}.png'))
        return
    at = Atlas('swords', 512, **GRADE)
    for n, o in swords.items():
        frames = []
        for i in range(ROLLS):
            for p in o:
                p.matrix_world = Matrix.Rotation(math.pi * i / ROLLS, 4, 'Z')
            frames.append(render(box, o, CARDS))
        # The app turns a sword about the middle of its length; `tail` is where the tassel hangs, down from there.
        at.add(f'sword-{n}', frames, box, (0, 20), tail=20 + 2 + GRIP + 4)
        at.add(f'tassel-{n}', [render(tbox, tassels[n], CARDS)], tbox, (0, 0))
    for n, o in banks.items():
        dims = {'cloud-a': 104, 'cloud-b': 76, 'cloud-c': 54, 'cloud-d': 128}[n]
        bx = (-dims // 2 - 4, -4, dims // 2 + 4, 46)
        at.add(n, [render(bx, o)], bx, (0, 0))
    at.write({'pad': PAD})


main()

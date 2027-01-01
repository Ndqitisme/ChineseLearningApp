"""Shared Blender studio for the modelled Skins (panda, swords, books): lights, camera, render, atlas.

One Blender unit is one CSS px. x is right, z is up, and the camera looks along +y, so a part modelled at (x, z) lands
on that spot of the screen. Every sprite is rendered at RENDER_SCALE x its CSS size and box-filtered (premultiplied,
linear light) down to each atlas scale, so edges stay clean at every display scaling.
"""

import json
import math
import os
import sys

import bpy
import numpy as np
from mathutils import Matrix, Vector

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..', '..'))
OUT = os.path.join(ROOT, 'src', 'pet', 'frames')
TMP = os.path.join(ROOT, '.cache', 'skins')
RENDER_SCALE = 6
SCALES = [1, 2, 3]


def setup(samples=48, sun=2.6, fill=1.0):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    os.makedirs(TMP, exist_ok=True)
    sc = bpy.context.scene
    sc.render.engine = 'CYCLES'
    sc.cycles.device = 'CPU'
    sc.cycles.samples = samples
    sc.cycles.use_adaptive_sampling = False
    sc.cycles.use_denoising = False
    sc.cycles.max_bounces = 6
    sc.cycles.seed = 7
    sc.cycles_curves.shape = 'RIBBONS'
    sc.render.film_transparent = True
    sc.render.filter_size = 1.2
    sc.render.image_settings.file_format = 'OPEN_EXR'
    sc.render.image_settings.color_depth = '32'
    sc.view_settings.view_transform = 'Standard'
    sc.render.use_persistent_data = True

    # A sky that is brighter above than below gives every round form a soft falloff.
    world = bpy.data.worlds.new('sky')
    world.use_nodes = True
    nt = world.node_tree
    bg = nt.nodes['Background']
    geo = nt.nodes.new('ShaderNodeTexCoord')
    sep = nt.nodes.new('ShaderNodeSeparateXYZ')
    ramp = nt.nodes.new('ShaderNodeValToRGB')
    remap = nt.nodes.new('ShaderNodeMapRange')
    remap.inputs['From Min'].default_value = -1
    ramp.color_ramp.elements[0].color = (0.42, 0.42, 0.50, 1)
    ramp.color_ramp.elements[1].color = (1.0, 0.99, 0.97, 1)
    nt.links.new(geo.outputs['Generated'], sep.inputs[0])
    nt.links.new(sep.outputs['Z'], remap.inputs['Value'])
    nt.links.new(remap.outputs[0], ramp.inputs[0])
    nt.links.new(ramp.outputs[0], bg.inputs['Color'])
    bg.inputs['Strength'].default_value = fill
    sc.world = world

    # Key light from the top left of the screen, in front: the side the app's own highlights are lit from.
    light('key', (0.75, 1.0, -1.25), sun, 14, (1.0, 0.97, 0.92))
    # A weak cool light from behind on the right parts dark fur and dark covers from a dark desktop.
    light('rim', (-0.9, -0.9, -0.5), sun * 0.55, 20, (0.85, 0.92, 1.0))

    cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam'))
    cam.data.type = 'ORTHO'
    cam.data.clip_end = 4000
    cam.rotation_euler = (math.pi / 2, 0, 0)
    sc.collection.objects.link(cam)
    sc.camera = cam
    return sc


def light(name, direction, energy, angle, color):
    o = bpy.data.objects.new(name, bpy.data.lights.new(name, 'SUN'))
    o.data.energy = energy
    o.data.angle = math.radians(angle)
    o.data.color = color
    o.rotation_euler = Vector(direction).normalized().to_track_quat('-Z', 'Y').to_euler()
    bpy.context.scene.collection.objects.link(o)
    return o


# ------------------------------------------------------------------ materials

def material(name, color, rough=0.5, metal=0.0, coat=0.0, sheen=0.0, emit=0.0, attr=None, noise=0.0, noise_scale=0.2,
             subsurface=0.0, stretch=(1, 1, 1)):
    """A Principled material; `attr` reads the colour from a colour attribute, `noise` varies it a little."""
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    b = nt.nodes['Principled BSDF']
    b.inputs['Base Color'].default_value = (*color, 1)
    b.inputs['Roughness'].default_value = rough
    b.inputs['Metallic'].default_value = metal
    b.inputs['Coat Weight'].default_value = coat
    b.inputs['Coat Roughness'].default_value = 0.15
    b.inputs['Sheen Weight'].default_value = sheen
    b.inputs['Subsurface Weight'].default_value = subsurface
    b.inputs['Subsurface Radius'].default_value = (1.5, 1.0, 0.6)
    if emit:
        b.inputs['Emission Color'].default_value = (*color, 1)
        b.inputs['Emission Strength'].default_value = emit
    out = None
    if attr:
        a = nt.nodes.new('ShaderNodeAttribute')
        a.attribute_name = attr
        out = a.outputs['Color']
    if noise:
        tc = nt.nodes.new('ShaderNodeTexCoord')
        mp = nt.nodes.new('ShaderNodeMapping')
        mp.inputs['Scale'].default_value = stretch
        nz = nt.nodes.new('ShaderNodeTexNoise')
        nz.inputs['Scale'].default_value = noise_scale
        nz.inputs['Detail'].default_value = 3
        hsv = nt.nodes.new('ShaderNodeHueSaturation')
        mr = nt.nodes.new('ShaderNodeMapRange')
        mr.inputs['From Min'].default_value, mr.inputs['From Max'].default_value = 0.3, 0.7
        mr.inputs['To Min'].default_value, mr.inputs['To Max'].default_value = 1 - noise, 1 + noise
        nt.links.new(tc.outputs['Object'], mp.inputs[0])
        nt.links.new(mp.outputs[0], nz.inputs['Vector'])
        nt.links.new(nz.outputs[0], mr.inputs['Value'])
        nt.links.new(mr.outputs[0], hsv.inputs['Value'])
        hsv.inputs['Color'].default_value = (*color, 1)
        if out:
            nt.links.new(out, hsv.inputs['Color'])
        out = hsv.outputs[0]
    if out:
        nt.links.new(out, b.inputs['Base Color'])
    return m


# ------------------------------------------------------------------ geometry

def link(o):
    bpy.context.scene.collection.objects.link(o)
    return o


def mesh(name, verts, faces, mat=None, smooth=True, colors=None):
    me = bpy.data.meshes.new(name)
    me.from_pydata([tuple(map(float, v)) for v in verts], [], [tuple(map(int, f)) for f in faces])
    me.validate()
    if smooth:
        me.polygons.foreach_set('use_smooth', [True] * len(me.polygons))
    if colors is not None:
        a = me.color_attributes.new('Col', 'FLOAT_COLOR', 'POINT')
        c = np.ones((len(verts), 4), dtype=np.float32)
        c[:, :3] = colors
        a.data.foreach_set('color', c.ravel())
    me.update()
    o = bpy.data.objects.new(name, me)
    if mat:
        me.materials.append(mat)
    return link(o)


def grid_faces(rows, cols, close_cols=False):
    f = []
    for i in range(rows - 1):
        for j in range(cols if close_cols else cols - 1):
            k = (j + 1) % cols
            f.append((i * cols + j, i * cols + k, (i + 1) * cols + k, (i + 1) * cols + j))
    return f


def rot(x=0.0, y=0.0, z=0.0):
    """Rotation matrix, degrees, applied x then y then z."""
    return np.array((Matrix.Rotation(math.radians(z), 3, 'Z') @ Matrix.Rotation(math.radians(y), 3, 'Y')
                     @ Matrix.Rotation(math.radians(x), 3, 'X')))


def superellipsoid(radii, center=(0, 0, 0), r=None, e=2.0, n=48, shape=None):
    """Points and faces of a (super)ellipsoid; `shape(p)` may move the unit points first."""
    u = np.linspace(0, 2 * math.pi, n, endpoint=False)
    v = np.linspace(0, math.pi, n // 2 + 1)
    vv, uu = np.meshgrid(v, u, indexing='ij')
    p = np.stack([np.sin(vv) * np.cos(uu), np.sin(vv) * np.sin(uu), np.cos(vv)], -1).reshape(-1, 3)
    if e != 2.0:
        p /= (np.abs(p) ** e).sum(-1, keepdims=True) ** (1 / e)
    if shape:
        p = shape(p)
    p = p * np.array(radii)
    if r is not None:
        p = p @ np.asarray(r).T
    return p + np.array(center), grid_faces(n // 2 + 1, n, True)


def tube(path, radii, n=24, cap=True):
    """Points and faces of a tube along `path` (k x 3) with a radius per point; frames are carried along the path."""
    path = np.asarray(path, float)
    radii = np.broadcast_to(np.asarray(radii, float), (len(path),))
    t = np.gradient(path, axis=0)
    t /= np.linalg.norm(t, axis=1, keepdims=True)
    up = np.array([0.0, -1.0, 0.0]) if abs(t[0][1]) < 0.9 else np.array([1.0, 0.0, 0.0])
    a = np.linspace(0, 2 * math.pi, n, endpoint=False)
    pts = []
    for p, d, r in zip(path, t, radii):
        up = up - d * up.dot(d)
        up /= np.linalg.norm(up)
        side = np.cross(d, up)
        pts.append(p + r * (np.cos(a)[:, None] * up + np.sin(a)[:, None] * side))
    faces = grid_faces(len(path), n, True)
    verts = np.concatenate(pts)
    if cap:
        faces += [tuple(range(n))[::-1], tuple(range(len(verts) - n, len(verts)))]
    return verts, faces


def smoothstep(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def fur(name, verts, faces, mat, density, length, color, rng, comb=(0, 0, -1), lay=0.9, width=0.11, curl=0.25):
    """Short hair on a mesh: strands sampled by area, leaning along `comb`, each with its own colour.

    `length(p, n)` and `color(p, n)` map strand roots and normals to lengths and linear rgb."""
    v = np.asarray(verts)
    tris = np.array([t for f in faces for t in ([(f[0], f[i], f[i + 1]) for i in range(1, len(f) - 1)])])
    a, b, c = v[tris[:, 0]], v[tris[:, 1]], v[tris[:, 2]]
    cr = np.cross(b - a, c - a)
    area = np.linalg.norm(cr, axis=1) / 2
    keep = area > 1e-9
    a, b, c, cr, area = a[keep], b[keep], c[keep], cr[keep], area[keep]
    count = int(area.sum() * density)
    idx = rng.choice(len(area), count, p=area / area.sum())
    r1, r2 = np.sqrt(rng.random(count)), rng.random(count)
    root = (1 - r1)[:, None] * a[idx] + (r1 * (1 - r2))[:, None] * b[idx] + (r1 * r2)[:, None] * c[idx]
    nrm = cr[idx] / np.linalg.norm(cr[idx], axis=1, keepdims=True)
    mid = v.mean(0)
    flip = ((root - mid) * nrm).sum(1) < 0
    nrm[flip] *= -1
    vis = nrm[:, 1] < 0.45                  # strands on the far side never show
    root, nrm = root[vis], nrm[vis]
    n = len(root)
    L = length(root, nrm) * rng.uniform(0.75, 1.2, n)
    d = np.asarray(comb, float)
    lean = d - nrm * (nrm @ d)[:, None] + rng.normal(0, curl, (n, 3))
    K = 5
    s = np.linspace(0, 1, K)
    pts = root[:, None] + L[:, None, None] * (nrm[:, None] * (s * (1 - 0.35 * lay * s))[None, :, None]
                                              + lean[:, None] * (lay * s ** 1.7)[None, :, None])
    cu = bpy.data.hair_curves.new(name)
    cu.add_curves([K] * n)
    cu.attributes['position'].data.foreach_set('vector', pts.astype(np.float32).ravel())
    ra = cu.attributes.get('radius') or cu.attributes.new('radius', 'FLOAT', 'POINT')
    ra.data.foreach_set('value', np.tile(width * (1 - 0.85 * s), n).astype(np.float32))
    col = np.ones((n, 4), dtype=np.float32)
    col[:, :3] = color(root, nrm) * rng.uniform(0.86, 1.08, (n, 1))
    ca = cu.attributes.new('Col', 'FLOAT_COLOR', 'CURVE')
    ca.data.foreach_set('color', col.ravel())
    cu.materials.append(mat)
    return link(bpy.data.objects.new(name, cu))


# ------------------------------------------------------------------ render

def render(box, show, hide_from_camera=()):
    """Renders `show` inside box = (x0, z0, x1, z1), CSS px, into a premultiplied linear RGBA array, top row first.
    Objects in `hide_from_camera` stay in the scene as shadow casters; everything else is off."""
    sc = bpy.context.scene
    show, casters = set(show), set(hide_from_camera)
    for o in sc.objects:
        if o.type in ('CAMERA', 'LIGHT'):
            continue
        o.hide_render = o not in show and o not in casters
        o.visible_camera = o in show
    x0, z0, x1, z1 = box
    w, h = x1 - x0, z1 - z0
    cam = sc.camera
    cam.location = ((x0 + x1) / 2, -1000, (z0 + z1) / 2)
    cam.data.ortho_scale = max(w, h)
    sc.render.resolution_x, sc.render.resolution_y = w * RENDER_SCALE, h * RENDER_SCALE
    path = os.path.join(TMP, f'sprite_{os.getpid()}.exr')
    sc.render.filepath = path
    bpy.ops.render.render(write_still=True)
    img = bpy.data.images.load(path)
    px = np.empty(img.size[0] * img.size[1] * 4, dtype=np.float32)
    img.pixels.foreach_get(px)
    px = px.reshape(img.size[1], img.size[0], 4)[::-1].copy()
    bpy.data.images.remove(img)
    os.remove(path)
    return px


def to_scale(px, s, exposure=1.0, saturation=1.0):
    """Box filter a premultiplied linear render down to scale s, grade it, return straight-alpha sRGB 0..1."""
    f = RENDER_SCALE // s
    h, w = px.shape[0] // f, px.shape[1] // f
    a = px[:h * f, :w * f].reshape(h, f, w, f, 4).mean(axis=(1, 3))
    alpha = np.clip(a[..., 3:4], 0, 1)
    rgb = np.where(alpha > 1e-4, a[..., :3] / np.maximum(alpha, 1e-4), 0) * exposure
    luma = (rgb * np.array([0.2126, 0.7152, 0.0722])).sum(-1, keepdims=True)
    rgb = np.clip(luma + (rgb - luma) * saturation, 0, None)
    # A soft shoulder above 0.8, so white fur, paper and polished steel keep their shape instead of clipping.
    rgb = np.where(rgb > 0.8, 0.8 + 0.2 * np.tanh((rgb - 0.8) / 0.2), rgb)
    srgb = np.where(rgb <= 0.0031308, rgb * 12.92, 1.055 * np.power(np.maximum(rgb, 1e-9), 1 / 2.4) - 0.055)
    return np.concatenate([srgb, alpha], -1)


def hull(rgba):
    """Convex outline of what one frame shows, sprite CSS px; the app's tests check it stays in
    the window. Taken from the largest scale."""
    k = SCALES[-1]
    a = rgba[..., 3] > 0.05
    ys, xs = np.nonzero(a)
    pts = sorted({(x + dx, y + dy) for y in np.unique(ys) for x in (xs[ys == y].min(), xs[ys == y].max()) for dx in (0, 1) for dy in (0, 1)})
    def half(seq):
        h = []
        for p in seq:
            while len(h) > 1 and (h[-1][0] - h[-2][0]) * (p[1] - h[-2][1]) - (h[-1][1] - h[-2][1]) * (p[0] - h[-2][0]) <= 0:
                h.pop()
            h.append(p)
        return h[:-1]
    full = half(pts) + half(pts[::-1])
    # Neighbouring corners closer than 2.5 px say nothing more at this size.
    out = []
    for x, y in full:
        q = [round(float(x) / k, 1), round(float(y) / k, 1)]
        if not out or math.hypot(q[0] - out[-1][0], q[1] - out[-1][1]) >= 2.5:
            out.append(q)
    return out


class Atlas:
    """Collects rendered frames and writes <name>@{1,2,3}x.webp with their places in <name>.json."""

    def __init__(self, name, width=512, **grade):
        self.name, self.width, self.grade, self.items, self.sprites = name, width, grade, [], {}

    def add(self, sid, frames, box, pivot, **extra):
        """`frames`: renders that share `box`; `pivot`: the point (x, z) the app turns the sprite about."""
        x0, z0, x1, z1 = box
        self.sprites[sid] = {'w': x1 - x0, 'h': z1 - z0, 'px': round(pivot[0] - x0, 2), 'py': round(z1 - pivot[1], 2),
                             'frames': [None] * len(frames), **extra}
        self.items += [(sid, i, f) for i, f in enumerate(frames)]
        print(f'{self.name}: {sid} x{len(frames)} {x1 - x0}x{z1 - z0}', file=sys.stderr, flush=True)

    def write(self, meta):
        x = y = shelf = 0
        for sid, i, _ in sorted(self.items, key=lambda t: (-self.sprites[t[0]]['h'], t[0], t[1])):
            s = self.sprites[sid]
            if x + s['w'] > self.width:
                x, y, shelf = 0, y + shelf, 0
            s['frames'][i] = [x, y]
            x += s['w']
            shelf = max(shelf, s['h'])
        height = y + shelf
        for sid, sp in self.sprites.items():
            sp['hulls'] = [hull(to_scale(px, SCALES[-1])) for i, _, px in self.items if i == sid]
        for k in SCALES:
            sheet = np.zeros((height * k, self.width * k, 4), dtype=np.float32)
            for sid, i, px in self.items:
                img = to_scale(px, k, **self.grade)
                ax, ay = (c * k for c in self.sprites[sid]['frames'][i])
                sheet[ay:ay + img.shape[0], ax:ax + img.shape[1]] = img
            save(sheet, os.path.join(OUT, f'{self.name}@{k}x.webp'))
        data = {**meta, 'scales': SCALES, 'atlas': {'w': self.width, 'h': height}, 'sprites': self.sprites}
        with open(os.path.join(OUT, f'{self.name}.json'), 'w', encoding='utf-8', newline='\n') as f:
            json.dump(data, f, separators=(',', ':'))
            f.write('\n')
        print(f'wrote {self.name}: atlas {self.width}x{height} @1x, scales {SCALES}', file=sys.stderr)


def save(rgba, path, quality=92):
    h, w = rgba.shape[:2]
    img = bpy.data.images.new(os.path.basename(path), w, h, alpha=True)
    img.colorspace_settings.name = 'Non-Color'
    img.alpha_mode = 'STRAIGHT'
    img.pixels.foreach_set(rgba[::-1].astype(np.float32).ravel())
    img.filepath_raw = path
    img.file_format = 'WEBP' if path.endswith('.webp') else 'PNG'
    img.save(quality=quality)
    bpy.data.images.remove(img)

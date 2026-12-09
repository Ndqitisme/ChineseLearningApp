"""Skin tone pass on the packed atlas: lighter, rosier skin; hair, clothes, eyes and glasses untouched.

Runs inside Blender (image IO through bpy, maths in numpy), on the files given after `--`, in place:
  blender -b --factory-startup --python-exit-code 1 --python tools/skins/ai2d/rig/skin_tone.py -- out/atlas.png out/atlas.webp
run.mjs runs it after pack_atlas.py; docs/assistant.png was toned the same way.

Each pixel gets a skin weight from its colour alone (CIE Lab: hue, chroma and lightness inside the skin range of
the drawings), so the same skin colour moves the same way in every part and the joints between parts still match.
Measured on the drawings (alpha > 0.9, 5th-95th percentile):
  skin  L 51-70, C 10-16, hue 45-58 deg
  hair  L 12-36 (highlights to 54), hue 66-93 deg
  shirt, skirt, socks, glasses  C under 5
Not idempotent: run it once on the atlas pack_atlas.py wrote.
"""
import os
import sys

import bpy
import numpy as np

# Target: skin lifted toward white (L 65 -> about 77), a little more chroma, hue turned toward pink.
LIFT = 0.66          # L' = 100 - (100 - L) * LIFT
CHROMA = 1.12
HUE_SHIFT = -7.0     # degrees; lower Lab hue is pinker


def smoothstep(e0, e1, x):
    t = np.clip((x - e0) / (e1 - e0), 0.0, 1.0)
    return t * t * (3 - 2 * t)


M = np.array([[0.4124564, 0.3575761, 0.1804375], [0.2126729, 0.7151522, 0.0721750], [0.0193339, 0.1191920, 0.9503041]])
M_INV = np.linalg.inv(M)
WHITE = np.array([0.95047, 1.0, 1.08883])


def srgb_to_lab(rgb):
    lin = np.where(rgb <= 0.04045, rgb / 12.92, ((rgb + 0.055) / 1.055) ** 2.4)
    xyz = lin @ M.T / WHITE
    f = np.where(xyz > 216 / 24389, np.cbrt(xyz), (24389 / 27 * xyz + 16) / 116)
    return np.stack([116 * f[..., 1] - 16, 500 * (f[..., 0] - f[..., 1]), 200 * (f[..., 1] - f[..., 2])], -1)


def lab_to_srgb(lab):
    fy = (lab[..., 0] + 16) / 116
    f = np.stack([fy + lab[..., 1] / 500, fy, fy - lab[..., 2] / 200], -1)
    xyz = np.where(f ** 3 > 216 / 24389, f ** 3, (116 * f - 16) / (24389 / 27)) * WHITE
    lin = np.clip(xyz @ M_INV.T, 0.0, 1.0)
    return np.where(lin <= 0.0031308, lin * 12.92, 1.055 * lin ** (1 / 2.4) - 0.055)


def skin_weight(lab):
    L = lab[..., 0]
    C = np.hypot(lab[..., 1], lab[..., 2])
    h = np.degrees(np.arctan2(lab[..., 2], lab[..., 1]))
    return (smoothstep(4.5, 8.0, C)                                  # greys: shirt, skirt, socks, glasses, eye whites
            * smoothstep(28.0, 38.0, h) * (1 - smoothstep(62.0, 70.0, h))  # hair is yellower (66-93 deg)
            * smoothstep(36.0, 48.0, L))                             # hair, brows, lashes, pupils are darker


def tone(rgb):
    lab = srgb_to_lab(rgb)
    w = skin_weight(lab)[..., None]
    L = 100 - (100 - lab[..., 0]) * LIFT
    C = np.hypot(lab[..., 1], lab[..., 2]) * CHROMA
    h = np.arctan2(lab[..., 2], lab[..., 1]) + np.radians(HUE_SHIFT)
    toned = np.stack([L, C * np.cos(h), C * np.sin(h)], -1)
    return lab_to_srgb(lab * (1 - w) + toned * w), w[..., 0]


def process(path):
    img = bpy.data.images.load(path, check_existing=False)
    img.colorspace_settings.name = 'Non-Color'   # raw sRGB bytes in and out, no view transform
    w, h = img.size
    px = np.empty(w * h * 4, np.float32)
    img.pixels.foreach_get(px)
    px = px.reshape(-1, 4).astype(np.float64)
    rgb, weight = tone(px[:, :3])
    px[:, :3] = np.round(rgb * 255) / 255
    img.pixels.foreach_set(px.astype(np.float32).ravel())
    fmt = 'WEBP' if path.lower().endswith('.webp') else 'PNG'
    img.file_format = fmt
    img.filepath_raw = path
    img.save(quality=100)   # WebP at 100 is lossless
    shown = px[:, 3] > 0.5
    print(f'{path}: {int((weight[shown] > 0.5).sum())} of {int(shown.sum())} visible pixels toned as skin')


def main():
    files = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
    if not files:
        raise SystemExit('usage: blender -b --factory-startup --python skin_tone.py -- <atlas.png|webp> ...')
    for f in files:
        process(os.path.abspath(f))


main()

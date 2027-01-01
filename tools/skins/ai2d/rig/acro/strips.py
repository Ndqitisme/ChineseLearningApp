"""Arm strips for the acrobatics (src/lib/rig/acro.js): whole arms straightened into one texture.

    python -I tools/skins/ai2d/rig/acro/strips.py     # public/skins/assistant/acro.webp, acro.json

The key-pose drawings each fit one bend of the elbow; hanging from the panel or hugging it takes the arm through every
bend, including overhead. Each strip is an arm laid straight along its own axis, so the app can lay it along any curve
without a fold at the elbow. The pixels come from the shipped atlas, so the skin tone matches the other parts.
  open  relaxed hand (the drag drawing)
  grip  a closed hand for holding an edge (the drag arm with the happy drawing's fist)
  flat  an open hand laid on a surface (the land drawing)
A sleeve is cut along the torso's armhole in the atlas; here its outer half is mirrored onto the cut side, so a raised
arm shows a whole sleeve.
"""
import json
from pathlib import Path

import numpy as np
from PIL import Image
from scipy import ndimage

ROOT = Path(__file__).resolve().parents[5]
APP = ROOT / 'public' / 'skins' / 'assistant'
PX = 2                          # texels per frame px, as in the atlas
HEAD, TAIL, HALF = 12, 8, 15     # frame px before the shoulder, past the fingertips, and either side of the axis
JOINTS = (0.0, 47.0, 89.0, 110.0)   # shoulder, elbow, wrist, fingertips along every strip

rig = json.loads((APP / 'rig.json').read_text('utf8'))
atlas = np.asarray(Image.open(APP / 'atlas.webp').convert('RGBA')).astype(np.float64) / 255
atlas[..., :3] *= atlas[..., 3:]
H, W = (HEAD + int(JOINTS[-1]) + TAIL) * PX, 2 * HALF * PX


def strip(part, axis=None):
    """Samples a drawing along shoulder, elbow, wrist, tip: rows along the arm, columns across it (+ is her outer side)."""
    p = rig['parts'][part]
    pts = np.array(axis or [p['bones'][k] for k in 'SEWT'], float)
    u = np.arange(H) / PX - HEAD + 0.25
    dirs = np.diff(pts, axis=0)
    lens = np.linalg.norm(dirs, axis=1)
    dirs /= lens[:, None]
    ang = np.unwrap(np.arctan2(dirs[:, 1], dirs[:, 0]))
    seg = np.clip(np.searchsorted(JOINTS, u, 'right') - 1, 0, 2)
    t = (u - np.array(JOINTS)[seg]) / np.diff(JOINTS)[seg]
    t = np.where(u < 0, u / lens[0], np.where(u > JOINTS[-1], 1 + (u - JOINTS[-1]) / lens[2], t))
    centre = pts[seg] + dirs[seg] * (t * lens[seg])[:, None]
    centre = np.stack([ndimage.gaussian_filter1d(centre[:, i], 5 * PX, mode='nearest') if i < 2 else 0 for i in (0, 1)], 1)
    a = ndimage.gaussian_filter1d(ang[seg], 6 * PX, mode='nearest')
    v = (np.arange(W) + 0.5) / PX - HALF
    # across the arm: for an arm hanging down (angle 90) + points to the image right, her outer side on the left arm
    x = centre[:, :1] + np.sin(a)[:, None] * v
    y = centre[:, 1:] - np.cos(a)[:, None] * v
    rx, ry, rw, rh = p['rect']
    crop = np.pad(atlas[ry:ry + rh, rx:rx + rw], ((4, 4), (4, 4), (0, 0)))
    cx, cy = (x - p['pos'][0]) * PX - 0.5 + 4, (y - p['pos'][1]) * PX - 0.5 + 4
    return np.stack([ndimage.map_coordinates(crop[..., c], [cy, cx], order=1, cval=0) for c in range(4)], -1)


def clean(s):
    """Drops the dark matte fringe an arm was cut with: outline texels much darker than the arm just inside them."""
    lum = s[..., :3].sum(-1) / np.maximum(s[..., 3], 1e-3) / 3
    a = s[..., 3]
    row = np.array([np.median(l[m > 0.9]) if (m > 0.9).any() else 1 for l, m in zip(lum, a)])
    wrist = np.arange(H) < (HEAD + JOINTS[2]) * PX
    bad = (a > 0) & (lum < 0.84 * row[:, None]) & wrist[:, None]
    edge = ndimage.binary_dilation(a < 0.5, iterations=5)
    a2 = np.where(bad & edge, 0, a)
    lab, n = ndimage.label(a2 > 0.3)
    keep = 1 + np.argmax(ndimage.sum(a2 > 0.3, lab, range(1, n + 1)))
    a2 = np.where(ndimage.binary_dilation(lab == keep), a2, 0)
    # the outline is smoothed along the arm: the cut left steps
    out = s * (a2 / np.maximum(a, 1e-6))[..., None]
    return out


def extent(s):
    """Left and right edge of every row, in columns (alpha 0.5, sub-texel)."""
    a = s[..., 3]
    lo, hi = np.full(H, np.nan), np.full(H, np.nan)
    for j in range(H):
        on = np.flatnonzero(a[j] > 0.5)
        if len(on):
            i, k = on[0], on[-1]
            lo[j] = i - (a[j, i - 1] if i else 0)
            hi[j] = k + 1 + (a[j, k + 1] if k + 1 < W else 0)
    return lo, hi


def relay(s, rows, lo2, hi2):
    """Resamples the given rows so their opaque run spans lo2..hi2 (a smoothed outline), with a clean one-texel edge."""
    lo, hi = extent(s)
    out = s.copy()
    for j in rows:
        if np.isnan(lo[j]):
            continue
        x = np.arange(W) + 0.5
        src = lo[j] + 1.2 + (x - lo2[j]) / max(hi2[j] - lo2[j], 1) * (hi[j] - lo[j] - 2.4)
        src = np.clip(src, lo[j] + 1.2, hi[j] - 1.2) - 0.5
        rgb = np.stack([np.interp(src, np.arange(W), s[j, :, c] / np.maximum(s[j, :, 3], 1e-3)) for c in range(3)], -1)
        a = np.clip(np.minimum(x - lo2[j], hi2[j] - x) + 0.5, 0, 1)
        out[j] = np.concatenate([rgb * a[:, None], a[:, None]], -1)
    return out


def sleeve_end(s):
    """Last row of the sleeve: shirt white (light, nearly grey) against skin."""
    c = s[..., :3] / np.maximum(s[..., 3:], 1e-3)
    white = (s[..., 3] > 0.8) & (c.min(-1) > 0.72) & (c.max(-1) - c.min(-1) < 0.11)
    share = white.sum(1) / np.maximum((s[..., 3] > 0.8).sum(1), 1)
    return int(np.flatnonzero(share > 0.5).max())


def whole_sleeve(s):
    """Mirrors the sleeve's outer half about the arm's axis, and draws the arm's outline smooth below it."""
    end = sleeve_end(s)
    lo, hi = extent(s)
    wrist = int((HEAD + JOINTS[2] - 2) * PX)
    rows = np.arange(end + 1, wrist)
    good = ~np.isnan(lo)
    sl = lambda e: ndimage.gaussian_filter1d(np.interp(np.arange(H), np.flatnonzero(good), e[good]), 5 * PX, mode='nearest')
    lo_s, hi_s = sl(lo), sl(hi)
    # the smoothed outline meets the hand's own at the wrist
    w = np.clip((wrist - np.arange(H)) / 16, 0, 1)
    lo_s, hi_s = w * lo_s + (1 - w) * np.nan_to_num(lo), w * hi_s + (1 - w) * np.nan_to_num(hi)
    out = relay(s, rows, lo_s, hi_s)
    mid = np.interp(np.arange(H), [0, end], [W / 2 - 1, (lo_s[end + 3] + hi_s[end + 3]) / 2])
    half = np.maximum(hi[:end + 1] - mid[:end + 1], 2)
    half = ndimage.gaussian_filter1d(half, 3 * PX, mode='nearest')
    half = np.clip(half, 7.6 * PX, 11.5 * PX)
    first = int(np.flatnonzero(good)[0])
    for j in range(end + 1):
        x = np.arange(W) + 0.5
        jj = max(j, first + 3 * PX)
        d = np.abs(x - mid[j])
        src = mid[jj] + np.minimum(d * (hi[jj] - mid[jj]) / half[j], hi[jj] - mid[jj] - 1.5)
        rgb = np.stack([np.interp(src - 0.5, np.arange(W), s[jj, :, c] / np.maximum(s[jj, :, 3], 1e-3)) for c in range(3)], -1)
        # the cap is round above the shoulder, so a turned arm never shows a corner
        k = np.clip((j - 1.5 * PX) / (8 * PX), 0, 1)
        h = half[j] * np.sqrt(1 - (1 - k) ** 2)
        # and it fades in, so no outline shows where it lies on the shirt
        a = np.clip(h - d + 0.5, 0, 1) * np.clip((j - 2 * PX) / (9 * PX), 0, 1)
        # the hem's shadow side: the mirrored half a touch darker, as under an arm
        rgb *= np.where(x < mid[j], 0.97, 1)[:, None]
        out[j] = np.concatenate([rgb * a[:, None], a[:, None]], -1)
    return out


def shirtless(s):
    """Drops shirt-white texels (the happy drawing's sleeve hangs beside its raised forearm) and their soft edge."""
    c = s[..., :3] / np.maximum(s[..., 3:], 1e-3)
    white = (s[..., 3] > 0.3) & (c.min(-1) > 0.70) & (c.max(-1) - c.min(-1) < 0.13)
    white = ndimage.binary_dilation(ndimage.binary_opening(white, iterations=1), iterations=3)
    white[int((HEAD + JOINTS[2] - 1) * PX):, :int(W * 0.74)] = False
    a = np.where(white, 0, s[..., 3])
    lab, n = ndimage.label(a > 0.3)
    keep = 1 + np.argmax(ndimage.sum(a > 0.3, lab, range(1, n + 1)))
    a = np.where(ndimage.binary_dilation(lab == keep), a, 0)
    return s * (a / np.maximum(s[..., 3], 1e-6))[..., None]


def centred(s):
    """Shifts every row so the arm runs along the middle of the strip; the hand keeps the wrist's shift."""
    lo, hi = extent(s)
    wrist = int((HEAD + JOINTS[2]) * PX)
    mid = (lo + hi) / 2
    mid[wrist:] = mid[wrist]
    good = ~np.isnan(mid)
    mid = ndimage.gaussian_filter1d(np.interp(np.arange(H), np.flatnonzero(good), mid[good]), 4 * PX, mode='nearest')
    y, x = np.mgrid[0:H, 0:W].astype(float)
    return np.stack([ndimage.map_coordinates(s[..., c], [y, x + (mid - W / 2)[:, None]], order=1, cval=0) for c in range(4)], -1)


def splice(top, bottom, at, soft=5):
    """`top` down to frame px `at` along the arm, `bottom` after it, its outline scaled to meet the top's."""
    lo_t, hi_t = extent(top)
    lo_b, hi_b = extent(bottom)
    j0 = int((HEAD + at) * PX)
    wrist = int((HEAD + JOINTS[2]) * PX)
    w = np.clip((np.arange(H) - j0) / (wrist - j0), 0, 1)
    w = w * w * (3 - 2 * w)
    lo2, hi2 = (1 - w) * np.nan_to_num(lo_t) + w * np.nan_to_num(lo_b), (1 - w) * np.nan_to_num(hi_t) + w * np.nan_to_num(hi_b)
    b = relay(bottom, range(j0 - soft * PX, wrist), lo2, hi2)
    m = np.clip((np.arange(H) - j0) / (soft * PX) + 0.5, 0, 1)[:, None, None]
    return top * (1 - m) + b * m


arm = centred(whole_sleeve(clean(strip('leftArm.drag'))))
happy = rig['parts']['leftArm.happy']['bones']
fist = centred(clean(shirtless(strip('leftArm.happy', [[87.5, 150], [87.9, 117.1], [91.3, 82], [91.3, 62]]))))
land = centred(whole_sleeve(clean(strip('leftArm.land'))))
strips = {'open': arm, 'grip': splice(arm, fist, 72), 'flat': splice(arm, land, 66)}

sheet = np.concatenate(list(strips.values()), 1)
a = sheet[..., 3:]
rgb = np.where(a > 1e-3, sheet[..., :3] / np.maximum(a, 1e-3), 0)
img = (np.clip(np.concatenate([rgb, a], -1), 0, 1) * 255 + 0.5).astype(np.uint8)
Image.fromarray(img, 'RGBA').save(APP / 'acro.webp', lossless=True, method=6, exact=False)
(APP / 'acro.json').write_text(json.dumps({
    'about': 'Straightened arm strips for the acrobatics (tools/skins/ai2d/rig/acro/strips.py).',
    'licence': 'CC0 1.0', 'size': [img.shape[1], img.shape[0]], 'pxPerUnit': PX,
    'half': HALF, 'head': HEAD, 'joints': list(JOINTS), 'length': H / PX, 'strips': {n: i * W for i, n in enumerate(strips)},
}, indent=1) + '\n', 'utf8')
print(img.shape, (APP / 'acro.webp').stat().st_size)

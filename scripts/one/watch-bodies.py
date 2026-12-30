"""Makes the watch apps' pictures of the body from Today's close-ups: what a workout trains, behind its name.

    uv run --with pillow --with numpy python scripts/one/watch-bodies.py [assets/close]

Two for each view, cut to a watch's width, their fades and the dark under the time in them already: `body`, the
steel as it is, and `lines`, how much of the accent's light falls where, which the watch gives its colour and adds.

The watches' pictures were cut before Today's cameras stepped back (d00fc74), so running this again changes them.
"""
import json
import os
import sys

import numpy as np
from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
APP = os.path.join(HERE, '..', '..')
CLOSE = sys.argv[1] if len(sys.argv) > 1 else f'{APP}/assets/close'

# `bodyMuscles`' order in src/lib/muscle-progress.ts: three to a mask.
MUSCLES = ['chest', 'back', 'shoulders', 'biceps', 'triceps', 'forearms', 'abs', 'quads', 'hamstrings', 'glutes', 'adductors', 'calves']
# What's lit in each view, and which part of it a watch shows: its left, its top and how wide, in the picture's points.
VIEWS = {
    'chest': ({'chest': 1, 'shoulders': 0.7, 'triceps': 0.5}, (40, 6, 250), (-14, 4, 276)),
    'back': ({'back': 1, 'shoulders': 0.4, 'biceps': 0.4}, (32, 66, 286), (6, 44, 296)),
    'arm': ({'shoulders': 1, 'biceps': 0.9, 'triceps': 0.9, 'forearms': 0.6}, (190, 34, 226), (112, 18, 280)),
    'core': ({'abs': 1}, (58, 70, 234), (24, 60, 268)),
    'legs': ({'quads': 1, 'adductors': 0.7}, (104, 26, 260), (62, 12, 284)),
    'legsback': ({'hamstrings': 1, 'glutes': 1}, (138, 34, 256), (108, 16, 276)),
    'calves': ({'calves': 1}, (118, 70, 242), (86, 44, 264)),
    'whole': (dict.fromkeys(MUSCLES, 0.8), (76, 2, 296), (36, 0, 322)),
    'wholeback': (dict.fromkeys(MUSCLES, 0.8), (70, 0, 300), (34, 0, 322)),
}
# The pictures' own pixels to a point.
PIXELS = 3
# Each watch's stage in points, its pixels to a point, and where the picture fades: down, and in from the left.
ROUND = {'size': (204, 114), 'scale': 2.125, 'down': (46, 104), 'across': (0, 70)}
SQUARE = {'size': (208, 152), 'scale': 2, 'down': (82, 150), 'across': (38, 122)}
# How long before its own right edge a picture goes dark, where a watch shows past it.
END = 56
# Dark enough at the top for the time to be read.
VEIL, VEILED = 0.66, 42
SHOWN = 0.8
# A burgundy line as rendered: how its green and blue follow its red, and how red the brightest is.
GREEN, FULL = 0.19, 0.8


def rgb(path):
    im = Image.open(path)
    if im.mode == 'RGBA':
        im = Image.alpha_composite(Image.new('RGBA', im.size, (0, 0, 0, 255)), im)
    return im.convert('RGB')


def layers(view, lit):
    """The steel, with what grey the light puts on it, and the coloured light by itself, each 0 to 1."""
    plain, full = (np.asarray(rgb(f'{CLOSE}/dark/close-{view}-{i}.webp'), float) / 255 for i in (0, 1))
    size = plain.shape[1], plain.shape[0]
    glow = np.zeros(plain.shape[:2])
    for i in range(4):
        mask = np.asarray(rgb(f'{CLOSE}/mask/close-{view}-{i}.webp').resize(size, Image.BILINEAR), float) / 255
        for channel in range(3):
            glow += mask[..., channel] * lit.get(MUSCLES[i * 3 + channel], 0)
    light = np.clip(full - plain, 0, 1) * np.clip(glow, 0, 1)[..., None]
    line = np.clip((light[..., 0] - light[..., 1]) / (1 - GREEN), 0, None)
    grey = np.clip(light[..., 0] - line, 0, None)
    return np.clip(plain + grey[..., None], 0, 1), np.clip(line / FULL, 0, 1)


def cut(layer, box, stage):
    """The part of it a watch shows, at the watch's own pixels, past the picture's edge in black."""
    left, top, wide = box
    (w, h), scale = stage['size'], stage['scale']
    area = (left, top, left + wide, top + wide * h / w)
    edge = layer.shape[1] / PIXELS
    if left + wide > edge:
        end = 1 - ramp(edge, PIXELS, edge - END, edge)
        layer = layer * (end[:, None] if layer.ndim == 3 else end)
    im = Image.fromarray(np.uint8(np.round(layer * 255))).crop(tuple(round(v * PIXELS) for v in area))
    return im.resize((round(w * scale), round(h * scale)), Image.LANCZOS)


def ramp(length, scale, start, end):
    """0 at `start`, 1 at `end`, either way round."""
    at = (np.arange(round(length * scale)) + 0.5) / scale
    return np.clip((at - start) / (end - start), 0, 1)


def fades(stage):
    (w, h), scale = stage['size'], stage['scale']
    down = 1 - ramp(h, scale, *stage['down'])
    veil = 1 - VEIL * (1 - ramp(h, scale, 0, VEILED))
    return np.outer(down * veil, ramp(w, scale, *stage['across'])) * SHOWN


def finish(im, stage):
    a = np.asarray(im, float)
    f = fades(stage)
    return Image.fromarray(np.uint8(np.round(a * (f[..., None] if a.ndim == 3 else f))))


def imageset(name, im):
    out = f'{APP}/targets/watch/Assets.xcassets/{name}.imageset'
    os.makedirs(out, exist_ok=True)
    im.save(f'{out}/{name}.jpg', quality=84, optimize=True)
    contents = {'images': [{'filename': f'{name}.jpg', 'idiom': 'universal', 'scale': '2x'}], 'info': {'author': 'xcode', 'version': 1}}
    with open(f'{out}/Contents.json', 'w') as f:
        json.dump(contents, f, indent=2)
        f.write('\n')
    return os.path.getsize(f'{out}/{name}.jpg')


drawable = f'{APP}/watch/src/main/res/drawable-nodpi'
os.makedirs(drawable, exist_ok=True)
weight = [0, 0]
for view, (lit, round_box, square_box) in VIEWS.items():
    for name, layer in zip(('body', 'lines'), layers(view, lit)):
        path = f'{drawable}/{name}_{view}.webp'
        finish(cut(layer, round_box, ROUND), ROUND).save(path, quality=84, method=6)
        weight[0] += os.path.getsize(path)
        weight[1] += imageset(f'{name}-{view}', finish(cut(layer, square_box, SQUARE), SQUARE))
print(len(VIEWS) * 2, 'pictures for each,', ', '.join(f'{w / 1000:.0f} KB' for w in weight))

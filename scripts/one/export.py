"""Makes the app's pictures from One at a Time's renders: `assets/one`, and where each sits on the 390 x 844 stage,
`src/components/one/art.ts`.

    python3 scripts/one/export.py <renders dir>

The renders are `render.py`'s. Needs numpy, ffmpeg and cwebp; Blender's own Python has numpy.
"""
import json
import os
import shutil
import subprocess
import sys
import tempfile

import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
APP = os.path.join(HERE, '..', '..')
RENDERS = sys.argv[1]
DONE = tempfile.mkdtemp()
SCENES = json.load(open(os.path.join(HERE, 'scenes.json')))
# How many points further left than the stage a picture was seen from.
ASIDE = {scene['name']: scene['aside'] for s in SCENES['sets'].values() for scene in s['scenes'] if 'aside' in scene}
WIDE, TALL = 780, 1688

FIGURES = ['front', 'back', 'legs', 'legsback', 'seat']
WEIGHTS = [f'{unit}-{w}' for unit, all_ in (('kg', '25 20 15 10 5 2_5 1_25'), ('lb', '45 35 25 10 5 2_5')) for w in all_.split()]
# Pictures drawn in one another's place share one frame: a lift's moments, a plank calm and working, a figure and its masks.
TOGETHER = [
    [f'bench-{i}' for i in range(15)],
    [f'row-{i}' for i in range(11)],
    *[[f'{end}-{w}'] for end in ('near', 'far') for w in WEIGHTS],
    ['near-sleeve'], ['far-sleeve'], ['rest-bar'],
    ['plank-0', 'plank-1'],
    *[[f'{f}-0', f'{f}-1'] for f in FIGURES if f != 'seat'],
    ['seat-cold-0', 'seat-cold-1'], ['seat-hot-0', 'seat-hot-1'],
]


def read(name):
    raw = subprocess.run(['ffmpeg', '-loglevel', 'error', '-i', f'{RENDERS}/{name}.png', '-vf', 'format=rgba', '-f', 'rawvideo', '-'], capture_output=True, check=True).stdout
    return np.frombuffer(raw, np.uint8).reshape(TALL, -1, 4)


# ---- by day, over a white page

CREASE = np.array([40, 41, 46], np.float32)
# A gap larger than this, in pixels, is between limbs.
SMALL = 1500
# Of 255: a shadow this light is as good as none.
FAINT = 6


def patches(mask):
    """Each patch of the mask its own number."""
    numbers, parent = np.zeros(mask.shape, np.int32), [0]

    def find(a):
        while parent[a] != a:
            parent[a] = parent[parent[a]]
            a = parent[a]
        return a

    for y in range(mask.shape[0]):
        ends = np.flatnonzero(np.diff(np.concatenate([[0], mask[y].astype(np.int8), [0]])))
        for a, b in zip(ends[::2], ends[1::2]):
            above = np.unique(numbers[y - 1, a:b]) if y else np.zeros(1, np.int32)
            above = above[above > 0]
            if len(above):
                own = min(find(n) for n in above)
                for n in above:
                    parent[find(n)] = own
            else:
                parent.append(len(parent))
                own = len(parent) - 1
            numbers[y, a:b] = own
    return np.array([find(i) for i in range(len(parent))])[numbers]


def filled(im):
    """Its small gaps closed, as dark as the creases round them: the white page would show through between the muscles."""
    numbers = patches(im[..., 3] < 250)
    ids, sizes = np.unique(numbers[numbers > 0], return_counts=True)
    open_ = np.unique(np.concatenate([numbers[0], numbers[-1], numbers[:, 0], numbers[:, -1]]))
    gaps = np.isin(numbers, [i for i, n in zip(ids, sizes) if n < SMALL and i not in open_])
    out = im.astype(np.float32)
    a = out[..., 3:] / 255
    out[..., :3] = np.where(gaps[..., None], out[..., :3] * a + CREASE * (1 - a), out[..., :3])
    out[..., 3][gaps] = 255
    return out.clip(0, 255).astype(np.uint8)


def let_run_out(im):
    """Its shadow a shade lighter, so it ends in nothing within the frame, where a trimmed one would end in an edge."""
    out, a = im.copy(), im[..., 3].astype(np.float32)
    black = im[..., :3].max(2) * a / 255 <= 3
    out[..., 3] = np.where(black | (a <= FAINT), np.maximum(0, a - FAINT) * 255 / (255 - FAINT), a).round().astype(np.uint8)
    return out


# ---- by night, over what's behind

# Of 255: a floor this bright hides what's behind it, and a darker one less.
LIT = 40


def smooth(light, r=8):
    """Its grain smoothed away, over 2 r + 1 pixels each way."""
    for axis in (0, 1):
        for _ in range(2):
            pad = [(0, 0), (0, 0)]
            pad[axis] = (r + 1, r)
            total, n = np.cumsum(np.pad(light, pad, mode='edge'), axis, dtype=np.float64), light.shape[axis]
            light = ((np.take(total, range(2 * r + 1, n + 2 * r + 1), axis) - np.take(total, range(n), axis)) / (2 * r + 1)).astype(np.float32)
    return light


def see_through(im, body):
    """The floor hides only as much as it's lit; the body, rendered alone, all it covers."""
    a, own = im[..., 3].astype(np.float32) / 255, body[..., 3].astype(np.float32) / 255
    seen = im[..., :3] * a[..., None]
    # The floor's light, without the body's: in steps, so what little there is of it far off takes no room.
    off = (own == 0).astype(np.float32)
    floor = np.round(smooth(seen.max(2) * off) / np.maximum(smooth(off), 1e-3) / LIT * 32) / 32
    hides = np.minimum(a, np.maximum(np.maximum(own, floor), seen.max(2) / 255))
    rgb = np.where(hides[..., None] > 0, seen / np.maximum(hides[..., None], 1e-6), 0)
    return np.concatenate([rgb, hides[..., None] * 255], 2).round().clip(0, 255).astype(np.uint8)


# ---- frames and files

def bounds(im, by_day):
    if by_day:
        # A stray pixel or two isn't it.
        shown = im[..., 3] > 1
        ys, xs = np.where(shown.sum(1) > 3)[0], np.where(shown.sum(0) > 3)[0]
    else:
        # Light too faint to see isn't worth its weight.
        shown = (im[..., 3] > 6) & ((im[..., :3].max(2) > 3) | (im[..., 3] > 40))
        ys, xs = np.where(shown.any(1))[0], np.where(shown.any(0))[0]
    return xs[0], ys[0], xs[-1] + 1, ys[-1] + 1


def around(boxes, wide=WIDE):
    """One frame round them all, on whole points and even at half size."""
    x0, y0 = min(b[0] for b in boxes), min(b[1] for b in boxes)
    x1, y1 = max(b[2] for b in boxes), max(b[3] for b in boxes)
    return x0 // 4 * 4, y0 // 4 * 4, min(wide, (x1 + 3) // 4 * 4), min(TALL, (y1 + 3) // 4 * 4)


def write(png, name, box, how, scale=1.0):
    x0, y0, x1, y1 = box
    size = ['-resize', str(round((x1 - x0) * scale)), str(round((y1 - y0) * scale))] if scale != 1 else []
    out = f'{APP}/assets/one/{name}.webp'
    os.makedirs(os.path.dirname(out), exist_ok=True)
    subprocess.run(['cwebp', '-quiet', *how, '-crop', str(x0), str(y0), str(x1 - x0), str(y1 - y0), *size, png, '-o', out], check=True)
    return os.path.getsize(out)


def place(box, beyond=0):
    """Where it sits, in the stage's points: `beyond` pixels of it are past the stage's left side."""
    return [int(v) / 2 for v in (box[0] - beyond, box[1], box[2] - box[0], box[3] - box[1])]


kind = lambda group: group[0].split('-')[0]
found, frames = {}, {}
for side in ('dark', 'light'):
    for group in TOGETHER:
        pictures = {name: read(f'{side}/{name}') for name in group}
        by_day = side == 'light' and kind(group) in (*FIGURES, 'bench', 'row', 'plank')
        if by_day:
            pictures = {name: let_run_out(filled(im)) for name, im in pictures.items()}
        by_night = side == 'dark' and kind(group) == 'plank'
        if by_night:
            pictures = {name: see_through(im, read('dark/plank-body')) for name, im in pictures.items()}
        wide = max(im.shape[1] for im in pictures.values())
        box = around([bounds(im, by_day) for im in pictures.values()], wide)
        # A figure's masks are the same by day and by night, so both take one frame.
        if kind(group) in FIGURES:
            frames[kind(group)] = around([box, frames.get(kind(group), box)])
        for name, im in pictures.items():
            png = f'{RENDERS}/{side}/{name}.png'
            if by_day or by_night:
                png = f'{DONE}/{side}/{name}.png'
                os.makedirs(os.path.dirname(png), exist_ok=True)
                subprocess.run(['ffmpeg', '-loglevel', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'rgba', '-s', f'{wide}x{TALL}', '-i', '-', png], input=im.tobytes(), check=True)
            found[f'{side}/{name}'] = (png, box, wide - WIDE)

weight, table = 0, {'dark': {}, 'light': {}, 'mask': {}}
for name, (png, box, bleed) in found.items():
    side, own = name.split('/')
    box = frames.get(own.split('-')[0], box)
    # Only the first of a lift's moments is looked at for long.
    moving = own.startswith(('bench', 'row')) and not own.endswith('-0')
    weight += write(png, name, box, ['-q', '76' if moving else '88', '-alpha_q', '92', '-m', '6', '-sharp_yuv'], 0.7 if moving else 1.0)
    table[side][own] = place(box, bleed // 2 + 2 * ASIDE.get(name, 0))
for figure in FIGURES:
    for i in range(4):
        weight += write(f'{RENDERS}/mask/{figure}-{i}.png', f'mask/{figure}-{i}', frames[figure], ['-lossless', '-m', '6'], 0.5)
        table['mask'][f'{figure}-{i}'] = place(frames[figure])

lines = [
    '/**',
    " * One at a Time's pictures and where each sits on the 390 × 844 stage: x, y, width and height. Written by",
    ' * `scripts/one/export.py`; the muscles are burgundy, for `accentMatrix` to turn.',
    ' */',
    'const at = (source: number, x: number, y: number, width: number, height: number) => ({ source, x, y, width, height });',
    '',
]
for side, pictures in table.items():
    lines.append(f'export const {side} = {{')
    lines += [f"  '{name}': at(require('../../../assets/one/{side}/{name}.webp'), {', '.join('%g' % v for v in where)})," for name, where in pictures.items()]
    lines += ['};', '']
open(f'{APP}/src/components/one/art.ts', 'w').write('\n'.join(lines).rstrip() + '\n')
shutil.rmtree(DONE)
print(sum(map(len, table.values())), 'pictures,', round(weight / 1e6, 2), 'MB')

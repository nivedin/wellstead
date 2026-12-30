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

from picture import TALL, WIDE, around, bounds, filled, let_run_out, off_the_floor, place, see_through

HERE = os.path.dirname(os.path.abspath(__file__))
APP = os.path.join(HERE, '..', '..')
RENDERS = sys.argv[1]
DONE = tempfile.mkdtemp()
SCENES = json.load(open(os.path.join(HERE, 'scenes.json')))
# How many points further left than the stage a picture was seen from.
ASIDE = {scene['name']: scene['aside'] for s in SCENES['sets'].values() for scene in s.get('scenes', ()) if 'aside' in scene}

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


def write(png, name, box, how, scale=1.0):
    x0, y0, x1, y1 = box
    size = ['-resize', str(round((x1 - x0) * scale)), str(round((y1 - y0) * scale))] if scale != 1 else []
    out = f'{APP}/assets/one/{name}.webp'
    os.makedirs(os.path.dirname(out), exist_ok=True)
    subprocess.run(['cwebp', '-quiet', *how, '-crop', str(x0), str(y0), str(x1 - x0), str(y1 - y0), *size, png, '-o', out], check=True)
    return os.path.getsize(out)


kind = lambda group: group[0].split('-')[0]
found, frames = {}, {}
for side in ('dark', 'light'):
    for group in TOGETHER:
        pictures = {name: read(f'{side}/{name}') for name in group}
        by_day = side == 'light' and kind(group) in (*FIGURES, 'bench', 'row', 'plank')
        if by_day:
            pictures = {name: let_run_out(filled(im)) for name, im in pictures.items()}
        # These have a floor under them, and the page isn't always as black as it is.
        by_night = side == 'dark' and kind(group) in ('plank', 'legs', 'legsback')
        if by_night:
            alone = lambda name: read('dark/plank-body') if kind(group) == 'plank' else off_the_floor(read(f'light/{name}'))
            pictures = {name: see_through(im, alone(name)) for name, im in pictures.items()}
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
    ' * `scripts/one/export.py`; the muscles are burgundy, for `tintOf` to turn.',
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

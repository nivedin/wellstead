"""Makes the tabs' pictures from their renders: `assets/tabs`, and where each sits, `src/components/tabs/art.ts`.

    python3 scripts/one/tabs.py <renders dir>

The renders are `render.py`'s sets `tabs` and `tabs-day`. Needs numpy, ffmpeg and cwebp; Blender's own Python has numpy.
"""
import os
import re
import shutil
import subprocess
import sys
import tempfile

import numpy as np

from picture import WIDE, around, bounds, filled, let_run_out, place

HERE = os.path.dirname(os.path.abspath(__file__))
APP = os.path.join(HERE, '..', '..')
RENDERS = sys.argv[1]
OUT = f'{APP}/assets/tabs'
DONE = tempfile.mkdtemp()

# Today's lifter under the bar, and the bar itself: it goes over them, so its plates and its heat can change.
UNDER = ['front', 'back', 'legs', 'whole', 'wholeback']
BARS = ['loaded', 'light', 'bare', 'hot']
# Someone standing for a workout, small, wherever others can be chosen on Today.
LINE = ['hips-front', 'hips-back', 'stand-front', 'stand-back']
# The page has faded to nothing by here, in the pictures' pixels.
FOOT = 1180


def read(name):
    path = f'{RENDERS}/{name}.png'
    size = subprocess.run(['ffprobe', '-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=width,height', '-of', 'csv=p=0', path], capture_output=True, text=True, check=True).stdout
    wide, tall = (int(v) for v in size.strip().split(',')[:2])
    raw = subprocess.run(['ffmpeg', '-loglevel', 'error', '-i', path, '-vf', 'format=rgba', '-f', 'rawvideo', '-'], capture_output=True, check=True).stdout
    return np.frombuffer(raw, np.uint8).reshape(tall, wide, 4)


def on_black(im):
    """Light alone, to be added to what's there."""
    out = im.astype(np.float32)
    out[..., :3] *= out[..., 3:] / 255
    out[..., 3] = 255
    return out.round().astype(np.uint8)


def write(im, name, box, how, scale=1.0):
    x0, y0, x1, y1 = box
    png = f'{DONE}/picture.png'
    subprocess.run(['ffmpeg', '-loglevel', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'rgba', '-s', f'{im.shape[1]}x{im.shape[0]}', '-i', '-', png], input=im.tobytes(), check=True)
    size = ['-resize', str(round((x1 - x0) * scale)), str(round((y1 - y0) * scale))] if scale != 1 else []
    out = f'{OUT}/{name}.webp'
    os.makedirs(os.path.dirname(out), exist_ok=True)
    subprocess.run(['cwebp', '-quiet', *how, '-crop', str(x0), str(y0), str(x1 - x0), str(y1 - y0), *size, png, '-o', out], check=True)
    return os.path.getsize(out)


FINE = ['-q', '88', '-alpha_q', '92', '-m', '6', '-sharp_yuv']
LIGHT = ['-q', '80', '-noalpha', '-m', '6', '-sharp_yuv']
EXACT = ['-lossless', '-m', '6']

shutil.rmtree(OUT, ignore_errors=True)
weight, table = 0, {'dark': {}, 'light': {}, 'mask': {}}


def body(name, sides, foot=None):
    """A body without its muscles lit, and with, by night and by day, and where they are: all in one frame."""
    global weight
    pictures = {}
    for side in sides:
        for i in (0, 1):
            im = read(f'{side}/{name}-{i}')
            # What stands behind it would show through between the muscles.
            pictures[side, i] = let_run_out(filled(im)) if side == 'light' else filled(im, (6, 6, 7))
    box = around([bounds(im, side == 'light') for (side, _), im in pictures.items()])
    if foot:
        box = (*box[:3], min(box[3], foot))
    for (side, i), im in pictures.items():
        weight += write(im, f'{side}/{name}-{i}', box, FINE)
        table[side][f'{name}-{i}'] = place(box)
    for i in range(4):
        weight += write(read(f'mask/{name}-{i}'), f'mask/{name}-{i}', box, EXACT, 0.5)
        table['mask'][f'{name}-{i}'] = place(box)
    return box


for figure in UNDER:
    box = body(f'under-{figure}', ('dark', 'light'), FOOT)
    # What the hot bar alone lights, by night.
    weight += write(on_black(read(f'dark/under-{figure}-hot')), f'dark/under-{figure}-hot', box, LIGHT)
    table['dark'][f'under-{figure}-hot'] = place(box)
    for side in ('dark', 'light'):
        bars = {kind: read(f'{side}/bar-{figure}-{kind}') for kind in BARS}
        wide = max(im.shape[1] for im in bars.values())
        box = around([bounds(im, side == 'light') for im in bars.values()], wide)
        for kind, im in bars.items():
            weight += write(im, f'{side}/bar-{figure}-{kind}', box, FINE)
            table[side][f'bar-{figure}-{kind}'] = place(box, (wide - WIDE) // 2)

for pose in LINE:
    body(f'line-{pose}', ('dark', 'light'))

# A rest day's lifter sits where One at a Time's does, whose muscles are marked already: in that frame.
where = re.search(r"'seat-cold-0': at\(require\('[^']+'\), ([^)]+)\)", open(f'{APP}/src/components/one/art.ts').read())
x, y, w, h = (float(v) for v in where[1].split(','))
box = tuple(round(v * 2) for v in (x, y, x + w, y + h))
for side in ('dark', 'light'):
    for i in (0, 1):
        im = read(f'{side}/day-off-{i}')
        weight += write(let_run_out(filled(im)) if side == 'light' else filled(im, (6, 6, 7)), f'{side}/day-off-{i}', box, FINE)
        table[side][f'day-off-{i}'] = place(box)

lines = [
    '/**',
    " * The tabs' pictures and where each sits: Today's on the 390 × 844 stage, the small ones' in a 250 × 410 box. x, y,",
    ' * width and height. Written by `scripts/one/tabs.py`; the muscles are burgundy, for `accentMatrix` to turn.',
    ' */',
    'const at = (source: number, x: number, y: number, width: number, height: number) => ({ source, x, y, width, height });',
    '',
]
for side, pictures in table.items():
    lines.append(f'export const {side} = {{')
    lines += [f"  '{name}': at(require('../../../assets/tabs/{side}/{name}.webp'), {', '.join('%g' % v for v in where)})," for name, where in pictures.items()]
    lines += ['};', '']
os.makedirs(f'{APP}/src/components/tabs', exist_ok=True)
open(f'{APP}/src/components/tabs/art.ts', 'w').write('\n'.join(lines).rstrip() + '\n')
shutil.rmtree(DONE)
print(sum(map(len, table.values())), 'pictures,', round(weight / 1e6, 2), 'MB')

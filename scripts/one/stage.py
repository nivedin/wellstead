"""Makes the pictures of the day's own pages from their renders: `assets/stage`, and where each sits,
`src/components/stage/art.ts`.

    python3 scripts/one/stage.py <renders dir>

The renders are 2 pixels to a point of the 390 x 844 stage, by night in `dark` and by day in `light`: the bottle on
its plinth without water, half full and full, and someone on the stairs, a picture for each tenth of the way up. Needs
numpy, ffmpeg and cwebp; Blender's own Python has numpy.
"""
import os
import shutil
import subprocess
import sys

import numpy as np

from picture import around, bounds, filled, let_run_out

APP = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..')
RENDERS = sys.argv[1]
OUT = f'{APP}/assets/stage'
HOW = ['-q', '86', '-alpha_q', '92', '-m', '6', '-sharp_yuv']
# Pictures drawn in one another's place share one frame.
GROUPS = [['bottle-empty', 'bottle-half', 'bottle-full'], [f'stairs-{n}' for n in range(11)]]


def read(name):
    path = f'{RENDERS}/{name}.png'
    size = subprocess.run(['ffprobe', '-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=width,height', '-of', 'csv=p=0', path], capture_output=True, text=True, check=True).stdout
    wide, tall = (int(v) for v in size.strip().split(',')[:2])
    raw = subprocess.run(['ffmpeg', '-loglevel', 'error', '-i', path, '-vf', 'format=rgba', '-f', 'rawvideo', '-'], capture_output=True, check=True).stdout
    return np.frombuffer(raw, np.uint8).reshape(tall, wide, 4)


def settled(im, reach=3, near=1.8, alike=11.0):
    """Glass without its grain, which the renderer leaves in how much shows through it: what's alike runs together."""
    whole = im.astype(np.float32)
    whole[..., :3] *= whole[..., 3:] / 255
    tall, wide = whole.shape[:2]
    padded = np.pad(whole, ((reach, reach), (reach, reach), (0, 0)), mode='edge')
    total, weights = np.zeros_like(whole), np.zeros((tall, wide, 1), np.float32)
    for dy in range(-reach, reach + 1):
        for dx in range(-reach, reach + 1):
            other = padded[reach + dy:reach + dy + tall, reach + dx:reach + dx + wide]
            apart = ((other - whole) ** 2).sum(2, keepdims=True)
            weight = np.exp(-(dx * dx + dy * dy) / (2 * near * near) - apart / (2 * alike * alike))
            total, weights = total + other * weight, weights + weight
    smooth = total / weights
    glass = (im[..., 3:] > 0) & (im[..., 3:] < 253)
    smooth[..., :3] /= np.maximum(smooth[..., 3:] / 255, 1e-3)
    return np.where(glass, smooth, im.astype(np.float32)).round().clip(0, 255).astype(np.uint8)


def write(im, name, box):
    x0, y0, x1, y1 = (int(v) for v in box)
    png = f'{OUT}/picture.png'
    subprocess.run(['ffmpeg', '-loglevel', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'rgba', '-s', f'{im.shape[1]}x{im.shape[0]}', '-i', '-', png], input=im.tobytes(), check=True)
    out = f'{OUT}/{name}.webp'
    subprocess.run(['cwebp', '-quiet', *HOW, '-crop', str(x0), str(y0), str(x1 - x0), str(y1 - y0), png, '-o', out], check=True)
    os.remove(png)
    return os.path.getsize(out)


shutil.rmtree(OUT, ignore_errors=True)
weight, table = 0, {'dark': {}, 'light': {}}
for side in table:
    os.makedirs(f'{OUT}/{side}')
    for group in GROUPS:
        pictures = {name: read(f'{side}/{name}' if name.startswith('bottle') else f'{side}/stairs-{int(name.split("-")[1]):02d}') for name in group}
        if group[0].startswith('bottle'):
            pictures = {n: settled(settled(im)) for n, im in pictures.items()}
        else:
            # What stands behind them, the page or a number, would show through between the muscles. They're small here.
            pictures = {n: filled(im, **({} if side == 'light' else {'crease': (6, 6, 7)}), small=120) for n, im in pictures.items()}
        if side == 'light':
            pictures = {n: let_run_out(im) for n, im in pictures.items()}
        box = around([bounds(im, side == 'light') for im in pictures.values()])
        for name, im in pictures.items():
            weight += write(im, f'{side}/{name}', box)
            table[side][name] = [int(v) / 2 for v in (box[0], box[1], box[2] - box[0], box[3] - box[1])]

at = lambda side, name: f"at(require('../../../assets/stage/{side}/{name}.webp'), {', '.join('%g' % v for v in table[side][name])})"
lines = [
    '/**',
    ' * The pictures of the day\'s own pages, and where each sits on the 390 × 844 stage: x, y, width and height. Written',
    ' * by `scripts/one/stage.py`; what they light is burgundy, for `accentMatrix` to turn.',
    ' */',
    'const at = (source: number, x: number, y: number, width: number, height: number) => ({ source, x, y, width, height });',
    '',
]
for side in table:
    lines += [f'export const {side} = {{', *(f"  '{n}': {at(side, n)}," for n in table[side]), '};', '']
os.makedirs(f'{APP}/src/components/stage', exist_ok=True)
open(f'{APP}/src/components/stage/art.ts', 'w').write('\n'.join(lines[:-1]) + '\n')
print(sum(map(len, table.values())), 'pictures,', round(weight / 1e6, 2), 'MB')

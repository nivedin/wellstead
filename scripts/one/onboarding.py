"""Makes the pictures of onboarding, protein and the start from their renders: `assets/onboarding`, and where each sits,
`src/components/onboarding/art.ts`.

    python3 scripts/one/onboarding.py <renders dir>

The renders are 2 pixels to a point, by night in `dark` and by day in `light`; `week-1` to `week-7` are the streak's plate
as `src/components/bar/bar-scene.ts` draws it, 390 x 340. Needs numpy, ffmpeg and cwebp; Blender's own Python has numpy.
"""
import os
import shutil
import subprocess
import sys
import tempfile

import numpy as np

from picture import around, bounds, filled, let_run_out

HERE = os.path.dirname(os.path.abspath(__file__))
APP = os.path.join(HERE, '..', '..')
RENDERS = sys.argv[1]
OUT = f'{APP}/assets/onboarding'
DONE = tempfile.mkdtemp()

FINE = ['-q', '88', '-alpha_q', '92', '-m', '6', '-sharp_yuv']
MOVING = ['-q', '80', '-alpha_q', '90', '-m', '6', '-sharp_yuv']
# How large a gap between muscles is, in pixels: less where they stand smaller than Today's lifter does.
gap = lambda metre: round(1500 * (metre / 300) ** 2)

# Pictures drawn in one another's place share one frame. Each with its points to a metre, and where its own stage is on
# the screen's: x, y and by how much it's drawn smaller.
WHOLE, GOAL, PLATE, LIFT = (0, 0, 1), (-23.4, 29.2, 0.78), (0, 234, 1), (0, 222, 1)
GROUPS = [
    *[([f'goal-{g}'], 222, GOAL) for g in ('none', 'muscle', 'strength', 'lean', 'fit')],
    (['body-0', 'body-1', 'body-2'], 222, WHOLE),
    (['plinth'], None, WHOLE), (['rod'], None, WHOLE),
    (['far-0', 'far-1'], 196, WHOLE), (['bells-1'], 196, WHOLE), (['floor-1'], 246, WHOLE),
    *[([f'{w}-{end}'], None, WHOLE) for w in ('one', 'more') for end in ('near', 'far')],
    *[([f'week-{n}'], None, PLATE) for n in range(1, 8)],
    *[([f'go/{f:02d}'], 172, LIFT) for f in range(37)],
]
# The lift stops here, long enough to be looked at.
STOPS = ['go/00', 'go/12', 'go/24', 'go/36']


def read(name):
    path = f'{RENDERS}/{name}.png'
    size = subprocess.run(['ffprobe', '-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=width,height', '-of', 'csv=p=0', path], capture_output=True, text=True, check=True).stdout
    wide, tall = (int(v) for v in size.strip().split(',')[:2])
    raw = subprocess.run(['ffmpeg', '-loglevel', 'error', '-i', path, '-vf', 'format=rgba', '-f', 'rawvideo', '-'], capture_output=True, check=True).stdout
    return np.frombuffer(raw, np.uint8).reshape(tall, wide, 4)


def write(im, name, box, how, scale=1.0):
    x0, y0, x1, y1 = box
    png = f'{DONE}/picture.png'
    subprocess.run(['ffmpeg', '-loglevel', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'rgba', '-s', f'{im.shape[1]}x{im.shape[0]}', '-i', '-', png], input=im.tobytes(), check=True)
    size = ['-resize', str(round((x1 - x0) * scale)), str(round((y1 - y0) * scale))] if scale != 1 else []
    out = f'{OUT}/{name}.webp'
    os.makedirs(os.path.dirname(out), exist_ok=True)
    subprocess.run(['cwebp', '-quiet', *how, '-crop', str(x0), str(y0), str(x1 - x0), str(y1 - y0), *size, png, '-o', out], check=True)
    return os.path.getsize(out)


shutil.rmtree(OUT, ignore_errors=True)
weight, table = 0, {'dark': {}, 'light': {}}
for side in ('dark', 'light'):
    for group, metre, (left, top, k) in GROUPS:
        pictures = {name: read(f'{side}/{name}') for name in group}
        if metre:
            # What stands behind them, the page or a number, would show through between the muscles.
            pictures = {n: filled(im, **({} if side == 'light' else {'crease': (6, 6, 7)}), small=gap(metre)) for n, im in pictures.items()}
        if side == 'light':
            pictures = {n: let_run_out(im) for n, im in pictures.items()}
        box = around([bounds(im, side == 'light') for im in pictures.values()], max(im.shape[1] for im in pictures.values()))
        for name, im in pictures.items():
            moving = name.startswith('go/') and name not in STOPS
            weight += write(im, f'{side}/{name}', box, MOVING if moving else FINE, 0.8 if moving else 1.0)
            table[side][name] = [round(v, 2) for v in (left + box[0] / 2 * k, top + box[1] / 2 * k, (box[2] - box[0]) / 2 * k, (box[3] - box[1]) / 2 * k)]

at = lambda side, name: f"at(require('../../../assets/onboarding/{side}/{name}.webp'), {', '.join('%g' % v for v in table[side][name])})"
lines = [
    '/**',
    " * The pictures of onboarding, protein and the start, and where each sits on the 390 × 844 stage: x, y, width and",
    ' * height. Written by `scripts/one/onboarding.py`; what they light is burgundy, for `accentMatrix` to turn.',
    ' */',
    'const at = (source: number, x: number, y: number, width: number, height: number) => ({ source, x, y, width, height });',
    '',
]
for side in table:
    lines += [f'export const {side} = {{', *(f"  '{n}': {at(side, n)}," for n in table[side] if not n.startswith('go/')), '};', '']
lines += ['/** The lift that counts the start down, picture by picture: from the floor to overhead. */', 'export const lift = {']
for side in table:
    lines += [f'  {side}: [', *(f'    {at(side, n)},' for n in table[side] if n.startswith('go/')), '  ],']
lines += ['};']
os.makedirs(f'{APP}/src/components/onboarding', exist_ok=True)
open(f'{APP}/src/components/onboarding/art.ts', 'w').write('\n'.join(lines) + '\n')
shutil.rmtree(DONE)
print(sum(map(len, table.values())), 'pictures,', round(weight / 1e6, 2), 'MB')

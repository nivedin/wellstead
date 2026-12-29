"""Makes Today's close-ups from their renders: `assets/close`, and where each sits, `src/components/tabs/close-art.ts`.

    python3 scripts/one/close-export.py <renders dir>

The renders are `close.py`'s sets `close` and `close-day`. Needs cwebp.
"""
import json
import os
import shutil
import subprocess
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
APP = os.path.join(HERE, '..', '..')
RENDERS = sys.argv[1]
OUT = f'{APP}/assets/close'

# Where each picture's own corner is on the 390-wide stage: it runs on past the right side.
PLACED = {
    'chest': (60, 62),
    'back': (70, 50),
    'arm': (14, 62),
    'core': (52, 58),
    'legs': (44, 50),
    'legsback': (110, 50),
    'calves': (30, 50),
    'whole': (44, 58),
    'wholeback': (44, 58),
}
STAGE = 390
CAMERAS = json.load(open(f'{HERE}/scenes.json'))['cameras']
# The page has it fade in from here, and it's gone by there, in the pictures' points.
TOP, FOOT = 56, 470
# How many pixels a point is: where a muscle is needs no more than one.
PIXELS = {'dark': 3, 'light': 3, 'mask': 1}
FINE = ['-q', '86', '-alpha_q', '90', '-m', '6', '-sharp_yuv']
EXACT = ['-lossless', '-m', '6', '-noalpha']


def write(side, name, wide):
    out = f'{OUT}/{side}/close-{name}.webp'
    os.makedirs(os.path.dirname(out), exist_ok=True)
    crop = [str(v * PIXELS[side]) for v in (0, TOP, wide, FOOT - TOP)]
    subprocess.run(['cwebp', '-quiet', *(EXACT if side == 'mask' else FINE), '-crop', *crop, f'{RENDERS}/{side}/close-{name}.png', '-o', out], check=True)
    return os.path.getsize(out)


shutil.rmtree(OUT, ignore_errors=True)
weight = 0
lines = [
    '/**',
    " * Today's close-ups and where each sits on its 390-wide stage: x, y, width and height. Written by",
    ' * `scripts/one/close-export.py`; the muscles are burgundy, for `tintOf` to turn.',
    ' */',
    'const at = (source: number, x: number, y: number, width: number, height: number) => ({ source, x, y, width, height });',
    '',
]
for side, count in (('dark', 2), ('light', 2), ('mask', 4)):
    lines.append(f'export const {side} = {{')
    for view, (left, top) in PLACED.items():
        for i in range(count):
            weight += write(side, f'{view}-{i}', STAGE - left)
            lines.append(f"  '{view}-{i}': at(require('../../../assets/close/{side}/close-{view}-{i}.webp'), {left}, {top + TOP}, {STAGE - left}, {FOOT - TOP}),")
    lines += ['};', '']
lines += ['/** What each was taken of: a place on the body, in metres, where that is on the stage, and how many of its points a metre is there. */', 'export const taken = {']
for view, (left, top) in PLACED.items():
    c = CAMERAS[f'close-{view}']
    lines.append(f"  {view}: {{ on: {c['on']}, x: {left + c['x']}, y: {top + c['y']}, metre: {c['S']} }},")
lines += ['} as const;', '']
open(f'{APP}/src/components/tabs/close-art.ts', 'w').write('\n'.join(lines).rstrip() + '\n')
print(len(PLACED) * 8, 'pictures,', round(weight / 1e6, 2), 'MB')

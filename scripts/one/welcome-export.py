"""Makes the first screen's pictures from their renders: `assets/welcome`, and where each sits, `src/components/welcome/art.ts`.

    python3 scripts/one/welcome-export.py <renders dir> <poses.json> <logo dir>

The renders are `welcome.py`'s. The logo dir holds the app's icon as Apple's Icon Composer draws it without its light, on
black and on white, 2048 pixels a side: `on-black.png` and `on-white.png`. What differs between the two is see-through.
Needs numpy, ffmpeg and cwebp; Blender's own Python has numpy.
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
RENDERS, POSES, LOGO = sys.argv[1], json.load(open(sys.argv[2])), sys.argv[3]
INDEX = json.load(open(f'{RENDERS}/index.json'))
OUT = f'{APP}/assets/welcome'
DONE = tempfile.mkdtemp()

FINE = ['-q', '90', '-alpha_q', '95', '-m', '6', '-sharp_yuv']
DARK = ['-q', '92', '-noalpha', '-m', '6', '-sharp_yuv']


def ffmpeg(args, data=None):
    return subprocess.run(['ffmpeg', '-loglevel', 'error', *args], input=data, capture_output=True, check=True).stdout


def read(path):
    """A picture, 0 to 1, with all the shades it was saved in."""
    size = subprocess.run(['ffprobe', '-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=width,height', '-of', 'csv=p=0', path], capture_output=True, text=True, check=True).stdout
    wide, tall = (int(v) for v in size.strip().split(',')[:2])
    raw = ffmpeg(['-i', path, '-f', 'rawvideo', '-pix_fmt', 'rgba64le', '-'])
    return np.frombuffer(raw, np.uint16).reshape(tall, wide, 4).astype(np.float32) / 65535


def sized(im, wide, tall):
    """Drawn smaller, its see-through parts left out of the colours."""
    im = im.copy()
    im[..., :3] *= im[..., 3:]
    raw = (im.clip(0, 1) * 65535).round().astype(np.uint16).tobytes()
    raw = ffmpeg(['-f', 'rawvideo', '-pix_fmt', 'rgba64le', '-s', f'{im.shape[1]}x{im.shape[0]}', '-i', '-', '-vf', f'scale={wide}:{tall}:flags=area', '-f', 'rawvideo', '-pix_fmt', 'rgba64le', '-'], raw)
    out = np.frombuffer(raw, np.uint16).reshape(tall, wide, 4).astype(np.float32) / 65535
    out[..., :3] = np.where(out[..., 3:] > 0, out[..., :3] / np.maximum(out[..., 3:], 1e-6), 0)
    return out


def blurred(im, r):
    k = np.exp(-np.arange(-4 * r, 4 * r + 1) ** 2 / (2 * r * r))
    k /= k.sum()
    line = lambda v: np.convolve(v, k, 'same')
    return np.apply_along_axis(line, 0, np.apply_along_axis(line, 1, im))


weight, table = 0, {}


def write(im, name, how, where, deep=False):
    """`deep` is kept as its square root, which leaves a dark picture four times the shades: the app squares it."""
    global weight
    im = im.clip(0, 1)
    if im.shape[2] == 3:
        im = np.concatenate([im, np.ones((*im.shape[:2], 1), np.float32)], 2)
    if deep:
        im = np.concatenate([np.sqrt(im[..., :3]), im[..., 3:]], 2)
    png = f'{DONE}/picture.png'
    ffmpeg(['-y', '-f', 'rawvideo', '-pix_fmt', 'rgba', '-s', f'{im.shape[1]}x{im.shape[0]}', '-i', '-', png], (im * 255).round().astype(np.uint8).tobytes())
    out = f'{OUT}/{name}.webp'
    os.makedirs(os.path.dirname(out), exist_ok=True)
    subprocess.run(['cwebp', '-quiet', *how, png, '-o', out], check=True)
    weight += os.path.getsize(out)
    table[name] = [round(float(v), 3) for v in where]


# ---- the haze between them and us, which the lifter and the bar are taken without

THROUGH, HAZE = 0.93, np.array([0.024, 0.0008, 0], np.float32)


def cut_out(kind, name):
    """One of them, as much of each pixel as is theirs, trimmed to whole pixels."""
    im, who = read(f'{RENDERS}/{kind}/{name}.png'), read(f'{RENDERS}/{kind}-who/{name}.png')[..., 3]
    x, y, _, _, k = INDEX[f'{kind}/{name}']
    rgb = np.where(im[..., 3:] > 0, im[..., :3], 0) * THROUGH + HAZE
    ys, xs = np.where(who.max(1) > 0.01)[0], np.where(who.max(0) > 0.01)[0]
    y0, y1, x0, x1 = ys[0], ys[-1] + 1, xs[0], xs[-1] + 1
    out = np.concatenate([rgb, who[..., None]], 2)[y0:y1, x0:x1]
    return out, (x + x0 / k, y + y0 / k, (x1 - x0) / k, (y1 - y0) / k)


shutil.rmtree(OUT, ignore_errors=True)

room = INDEX['room/all']
write(read(f'{RENDERS}/room/all.png')[..., :3], 'room', DARK, room[:4], deep=True)
for name in sorted(n for n in INDEX if n.startswith('floor/')):
    write(read(f'{RENDERS}/{name}.png')[..., :3], name.replace('/', '-'), DARK, INDEX[name][:4], deep=True)
for kind in ('bar', 'pull'):
    for name in sorted(n.split('/')[1] for n in INDEX if n.startswith(kind + '/')):
        im, where = cut_out(kind, name)
        write(im, f'{kind}-{name}' if kind == 'bar' else f'{kind}/{name}', FINE, where)

# ---- the logo, as the app's icon has it, and its light

# Where it is on the icon, in 1024ths: its margin holds the shade it throws.
MARGIN, LEFT, TOP, LONG, HIGH = (42, 40), 97, 228.4, 914, 641.1
SHARP = 3.3
WIDE = 280
black, white = (read(f'{LOGO}/on-{c}.png') for c in ('black', 'white'))
alpha = (1 - (white[..., :3] - black[..., :3]).mean(2)).clip(0, 1)
alpha[alpha < 1 / 255] = 0
k = black.shape[0] / 1024
x0, y0, wide, high = (round(v * k) for v in (LEFT - MARGIN[0], TOP - MARGIN[1], LONG, HIGH))
logo = np.concatenate([np.where(alpha[..., None] > 0, black[..., :3] / np.maximum(alpha[..., None], 1e-6), 0), alpha[..., None]], 2)[y0:y0 + high, x0:x0 + wide]
# The other parts of the icon end before its margin does.
edge = lambda n: np.minimum(1, np.minimum(np.arange(n), np.arange(n)[::-1]) / (14 * k))
logo[..., 3] *= edge(high)[:, None] * edge(wide)[None]
unit = WIDE / 830
at = [-MARGIN[0] * unit, -MARGIN[1] * unit, LONG * unit, HIGH * unit]
logo = sized(logo, round(at[2] * SHARP), round(at[3] * SHARP))
logo[..., :3] *= 1.07
write(logo, 'logo', FINE, at)
# Its light: the logo blurred, on black, for the app to add.
AROUND, SPREAD = 84, 24
small = sized(logo, round(at[2]), round(at[3]))
light = np.pad(small[..., :3].clip(0, 1) * small[..., 3:], ((AROUND, AROUND), (AROUND, AROUND), (0, 0)))
light = np.stack([blurred(light[..., c], SPREAD) for c in range(3)], 2) * 1.25
write(light, 'glow', DARK, [at[0] - AROUND, at[1] - AROUND, light.shape[1], light.shape[0]], deep=True)

line = lambda name: f"at(require('../../../assets/welcome/{name}.webp'), {', '.join('%g' % v for v in table[name])})"
count = lambda word: sorted(n for n in table if n.startswith(word))
# As `welcome.py` chose them.
part_way = lambda up: min(range(len(POSES)), key=lambda i: abs(POSES[i]['up'] - up))
FLOORS, BARS = len(count('floor-')), len(count('bar-'))
lines = [
    '/**',
    " * The first screen's pictures and where each sits on the 390 × 844 stage: x, y, width and height. Written by",
    ' * `scripts/one/welcome-export.py`. The room, its floors and the glow are kept as their square roots, for more shades.',
    ' */',
    'const at = (source: number, x: number, y: number, width: number, height: number) => ({ source, x, y, width, height });',
    '',
    f"export const room = {line('room')};",
    '/** The floor round the lifter, and which picture of the lift each is of. */',
    'export const floors = [',
    *(f'  {line(n)},' for n in count('floor-')),
    '];',
    f"export const floorsAt = [{', '.join(str(part_way((n / (FLOORS - 1)) ** 2)) for n in range(FLOORS))}];",
    '/** The bar, the same way. */',
    'export const bars = [',
    *(f'  {line(n)},' for n in count('bar-')),
    '];',
    f"export const barsAt = [{', '.join(str(part_way(n / (BARS - 1))) for n in range(BARS))}];",
    '/** The lifter, picture by picture. */',
    'export const pull = [',
    *(f'  {line(n)},' for n in count('pull/')),
    '];',
    "/** The logo and its light, placed from the top left of the W, which is 280 wide. */",
    f"export const logo = {line('logo')};",
    f"export const glow = {line('glow')};",
    '/** Where the hands hold the bar in each picture, in metres: towards us, and up. */',
    'export const held: [number, number][] = [',
    *('  ' + ' '.join(f"[{p['bar'][1]:g}, {p['bar'][2]:g}]," for p in POSES[i:i + 5]) for i in range(0, len(POSES), 5)),
    '];',
]
os.makedirs(f'{APP}/src/components/welcome', exist_ok=True)
open(f'{APP}/src/components/welcome/art.ts', 'w').write('\n'.join(lines) + '\n')
shutil.rmtree(DONE)
print(len(table), 'pictures,', round(weight / 1e6, 2), 'MB')

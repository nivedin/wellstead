"""Fills the bottle for the Water widget, which draws with the app shut: `targets/widgets/Bottle`, by night and by day, a
picture for each twentieth of a day's water. Android's widget takes them from there too.

    python3 scripts/one/widget-bottle.py

They come from the bottle the app draws itself, in `assets/stage`, filled by the app's own maths and taken off its stand.
Needs numpy, ffmpeg, cwebp and npx; Blender's own Python has numpy.
"""
import json
import os
import subprocess

import numpy as np

APP = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..'))
OUT = f'{APP}/targets/widgets/Bottle'
# Where the app's picture is on its 390 x 844 stage, and its pixels to a point: `src/components/stage/art.ts`.
X, Y, K = 90, 220, 2
LEVELS = [i * 5 for i in range(21)]
# Twice as wide as the glass is on a widget, and no more: there are 42 of these.
WIDTH = 200


def surfaces():
    code = "import { surfaceAt } from './src/lib/stage/bottle'; console.log(JSON.stringify(%s.map((v) => surfaceAt(v / 100))))" % json.dumps(LEVELS + [50])
    told = subprocess.run(['npx', 'tsx', '-e', code], cwd=APP, capture_output=True, text=True, check=True).stdout
    return json.loads(told)


def read(path):
    size = subprocess.run(['ffprobe', '-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=width,height', '-of', 'csv=p=0', path], capture_output=True, text=True, check=True).stdout
    w, h = (int(v) for v in size.strip().split(',')[:2])
    raw = subprocess.run(['ffmpeg', '-loglevel', 'error', '-i', path, '-vf', 'format=rgba', '-f', 'rawvideo', '-'], capture_output=True, check=True).stdout
    f = np.frombuffer(raw, np.uint8).reshape(h, w, 4).astype(np.float32) / 255
    f[..., :3] *= f[..., 3:4]
    return f


def write(im, name):
    png = f'{OUT}/{name}.png'
    subprocess.run(['ffmpeg', '-loglevel', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'rgba', '-s', f'{im.shape[1]}x{im.shape[0]}', '-i', '-', png], input=im.tobytes(), check=True)
    subprocess.run(['cwebp', '-quiet', '-q', '88', '-alpha_q', '92', '-m', '6', '-sharp_yuv', '-resize', str(WIDTH), '0', png, '-o', f'{OUT}/{name}.webp'], check=True)
    os.remove(png)


def step(a, b, v):
    t = np.clip((v - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def sample(im, x, y):
    h, w = im.shape[:2]
    x, y = np.clip(x, 0, w - 1.001), np.clip(y, 0, h - 1.001)
    i, j = x.astype(int), y.astype(int)
    u, v = (x - i)[..., None], (y - j)[..., None]
    return (im[j, i] * (1 - u) + im[j, i + 1] * u) * (1 - v) + (im[j + 1, i] * (1 - u) + im[j + 1, i + 1] * u) * v


def main():
    os.makedirs(OUT, exist_ok=True)
    *tops, was = surfaces()
    for side in ('dark', 'light'):
        dry, some, wet = (read(f'{APP}/assets/stage/{side}/bottle-{n}.webp') for n in ('empty', 'half', 'full'))
        h, w = dry.shape[:2]
        py, px = np.mgrid[0:h, 0:w].astype(np.float32)
        x, y = X + (px + 0.5) / K, Y + (py + 0.5) / K
        # Off the stand: nothing past the glass, nor under its foot.
        foot = 790 + 51 * np.sqrt(np.maximum(0, 1 - ((px + 0.5 - 210) / 148.5) ** 2))
        keep = np.where(py > 700, np.clip(foot - py, 0, 1) * np.clip(np.minimum(px - 60.5, 359.5 - px), 0, 1), 1)[..., None]
        for level, now in zip(LEVELS, tops):
            c = dry
            if level:
                u = (x - now['x']) / now['across']
                arc = np.sqrt(np.maximum(0, 1 - u * u))
                near, far = now['y'] + now['down'] * arc, now['y'] - now['down'] * arc
                c = dry + (wet - dry) * step(near - 0.5, near + 0.5, y)[..., None]
                # Its top, from the half-full one's, moved to where the water stands.
                v = np.where(
                    y < far, was['y'] - was['down'] * arc - (far - y),
                    np.where(y > near, was['y'] + was['down'] * arc + (y - near), was['y'] + (y - now['y']) / max(now['down'], 0.01) * was['down']))
                top = step(far - 3, far - 1, y) * (1 - step(near + 3, near + 10, y)) * (1 - step(0.985, 1, np.abs(u)))
                s = sample(some, (was['x'] + u * was['across'] - X) * K - 0.5, (v - Y) * K - 0.5)
                c = c + (s - c) * top[..., None]
            c = c * keep
            a = c[..., 3:4]
            out = np.where(a > 1e-4, c[..., :3] / np.maximum(a, 1e-4), 0)
            write((np.dstack([out, a]) * 255).round().clip(0, 255).astype(np.uint8)[0:846, 56:364], f'bottle-{side}-{level}')


main()

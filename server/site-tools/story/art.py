"""Makes the site's own, larger pictures of the app's scenes from their renders: `art`, which build.mjs takes before the
app's. The renders are scripts/one's sets `site-bench` and `site-figure` (render.py) and `site-close` (close.py), each
seen as the app's own are, so they sit in the same places; and `site-rep` (render.py), the How-To's rep.

    uv run --with numpy python site-tools/story/art.py <renders dir>       then hero.py, build.mjs and node site-tools/hash.mjs

Needs cwebp, and for the rep numpy and ffmpeg with libsvtav1 and libx264.
"""
import glob
import json
import os
import re
import subprocess
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
APP = os.path.join(HERE, '../../..')
MEDIA = os.path.join(HERE, '../../public/site/media')
RENDERS = sys.argv[1]
SETS = json.load(open(f'{APP}/scripts/one/scenes.json'))['sets']
FINE, BLEED = 3, 40
CLOSE = 6

dark = open(f'{APP}/src/components/one/art.ts').read().split('export const dark')[1].split('export const')[0]
places = {name: [float(v) for v in at.split(',')] for name, at in re.findall(r"'([\w-]+)': at\(require\([^)]*\), ([^)]*)\)", dark)}
seen = {scene['name']: scene for s in ('bench', 'figure') for scene in SETS[s]['scenes']}


def webp(png, out, box, quality, scale=1.0):
    x, y, w, h = box
    size = ['-resize', str(round(w * scale)), str(round(h * scale))] if scale != 1 else []
    os.makedirs(os.path.dirname(out), exist_ok=True)
    subprocess.run(['cwebp', '-quiet', '-q', str(quality), '-alpha_q', '90', '-m', '6', '-sharp_yuv',
                    '-crop', *map(str, (x, y, w, h)), *size, png, '-o', out], check=True)
    return os.path.getsize(out)


weight = 0
for png in sorted(glob.glob(f'{RENDERS}/dark/*.png')):
    name = os.path.basename(png)[:-4]
    if name.startswith('close-'):
        # As close-export.py crops them.
        weight += webp(png, f'{HERE}/art/{name}.webp', [v * CLOSE for v in (0, 56, 330, 414)], 92)
        continue
    scene, (x, y, w, h) = seen[f'dark/{name}'], places[name]
    x += (BLEED if scene.get('wide') else 0) + scene.get('aside', 0)
    # A lift's moments go by quickly: they're no larger than the app's.
    moving = name.startswith('bench-') and name != 'bench-0'
    box = [round(v * FINE) for v in (x, y, w, h)]
    weight += webp(png, f'{HERE}/art/{name}.webp', box, 80 if moving else 88, 2 / 3 if moving else 1.0)
print(f'pictures {weight / 1e6:.2f} MB')

# The rep: down, a moment on the chest, up the same way, a moment at the top. 60 a second, over the card's own black.
WIDE, TALL, COUNT = 1440, 1252, 90
CARD, GLOW = (11, 11, 13), (176, 36, 79)
order = [*range(COUNT), *[COUNT - 1] * 10, *reversed(range(COUNT)), *[0] * 18]
COLOUR = ['-color_primaries', 'bt709', '-color_trc', 'iec61966-2-1', '-colorspace', 'bt709', '-color_range', 'tv']
for view in ('q', 'side', 'top'):
    if not os.path.exists(f'{RENDERS}/rep/{view}-{COUNT - 1}.png'):
        print(f'{view}: not all there')
        continue
    import numpy as np

    y, x = np.mgrid[0:TALL, 0:WIDE]
    near = np.clip(1 - np.hypot((x - WIDE / 2) / 760, (y - TALL * 0.98) / 560), 0, 1)[..., None] ** 1.4 * 0.26
    room = np.array(CARD) * (1 - near) + np.array(GLOW) * near
    # A little noise, so the glow has no steps in it.
    room += np.random.default_rng(1).uniform(-0.5, 0.5, room.shape[:2])[..., None]

    def over(i):
        raw = subprocess.run(['ffmpeg', '-v', 'error', '-i', f'{RENDERS}/rep/{view}-{i:02d}.png', '-vf', 'format=rgba', '-f', 'rawvideo', '-'], capture_output=True, check=True).stdout
        im = np.frombuffer(raw, np.uint8).reshape(TALL, WIDE, 4).astype(np.float32)
        a = im[..., 3:] / 255
        return np.clip(im[..., :3] * a + room * (1 - a) + 0.5, 0, 255).astype(np.uint8).tobytes()

    frames = [over(i) for i in range(COUNT)]
    base = f'{MEDIA}/howto-{view}-burgundy'
    raw = ['ffmpeg', '-v', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', f'{WIDE}x{TALL}', '-framerate', '60', '-i', '-',
           '-vf', 'scale=out_color_matrix=bt709:out_range=tv:flags=accurate_rnd+full_chroma_int+lanczos', *COLOUR]
    subprocess.run([*raw, '-pix_fmt', 'yuv420p', '-c:v', 'libx264', '-preset', 'veryslow', '-crf', '23', '-profile:v', 'high', '-level:v', '4.2', '-x264-params', 'aq-mode=3', '-movflags', '+faststart', f'{base}.mp4'],
                   input=b''.join(frames[i] for i in order), check=True)
    subprocess.run([*raw, '-pix_fmt', 'yuv420p', '-c:v', 'libsvtav1', '-preset', '4', '-crf', '32', f'{base}.webm'],
                   input=b''.join(frames[i] for i in order), check=True)
    first = f'{RENDERS}/{view}-first.png'
    subprocess.run([*raw[:14], '-frames:v', '1', first], input=frames[0], check=True)
    subprocess.run(['cwebp', '-quiet', '-q', '84', '-m', '6', '-sharp_yuv', first, '-o', f'{base}.webp'], check=True)
    print(view, *(f'{e} {os.path.getsize(f"{base}.{e}") // 1000} KB' for e in ('mp4', 'webm', 'webp')))

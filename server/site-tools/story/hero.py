"""Makes the hero's two pictures from art.py's close-up for Push Day, the body and the same with the muscles the day trains
lit, each at two sizes: a phone's and a computer's.

    uv run --with pillow python site-tools/story/hero.py        then node site-tools/hash.mjs
"""
import os

from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = f'{HERE}/../../public/site'

for name, own in (('body', 'close-chest-0'), ('lit', 'close-push')):
    whole = Image.open(f'{HERE}/art/{own}.webp').convert('RGBA')
    whole.save(f'{OUT}/hero-{name}-wide.webp', quality=80, alpha_quality=80, method=6)
    half = whole.resize((whole.width // 2, whole.height // 2), Image.LANCZOS)
    half.save(f'{OUT}/hero-{name}.webp', quality=84, alpha_quality=80, method=6)

"""What the exporters do to a render before it's a picture in the app. Needs numpy; Blender's own Python has it."""
import numpy as np

WIDE, TALL = 780, 1688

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


def filled(im, crease=CREASE, small=SMALL):
    """Its small gaps closed, as dark as the creases round them: the white page would show through between the muscles."""
    numbers = patches(im[..., 3] < 250)
    ids, sizes = np.unique(numbers[numbers > 0], return_counts=True)
    open_ = np.unique(np.concatenate([numbers[0], numbers[-1], numbers[:, 0], numbers[:, -1]]))
    gaps = np.isin(numbers, [i for i, n in zip(ids, sizes) if n < small and i not in open_])
    out = im.astype(np.float32)
    a = out[..., 3:] / 255
    out[..., :3] = np.where(gaps[..., None], out[..., :3] * a + np.asarray(crease, np.float32) * (1 - a), out[..., :3])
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


def off_the_floor(day):
    """The body alone, for one never rendered so: by day all that's under it is its shadow, black and see-through."""
    out = day.copy()
    out[..., 3][(day[..., :3].max(2) <= 2) & (day[..., 3] < 255)] = 0
    return out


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


def around(boxes, wide=WIDE, tall=TALL):
    """One frame round them all, on whole points and even at half size."""
    x0, y0 = min(b[0] for b in boxes), min(b[1] for b in boxes)
    x1, y1 = max(b[2] for b in boxes), max(b[3] for b in boxes)
    return x0 // 4 * 4, y0 // 4 * 4, min(wide, (x1 + 3) // 4 * 4), min(tall, (y1 + 3) // 4 * 4)


def place(box, beyond=0):
    """Where it sits, in the stage's points: `beyond` pixels of it are past the stage's left side."""
    return [int(v) / 2 for v in (box[0] - beyond, box[1], box[2] - box[0], box[3] - box[1])]

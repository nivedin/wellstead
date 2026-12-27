"""Writes the body the app draws, `assets/body/body.bin`: the lifter of One at a Time's pictures, as one skinned mesh.

    Blender -b --factory-startup --python scripts/body-rig/export.py -- <muscles.glb>

`scripts/one/lifter.py` joins and mends the muscles. Here a solid core goes under them, so nobody sees through the gaps
between them, the knee is handed from the thigh to the shin at the joint, and how open each point is to the light is
baked in. All little-endian:

    uint32 vertices, uint32 indices, float32 scale, float32[3] middle
    int16[4] position per vertex, times the scale and from the middle: Y up, facing +Z
    int8[4]  normal per vertex, then its muscle: 1 to 12 as `bodyMuscles` numbers them, 0 for none
    uint8[4] openness per vertex, three times over, then 255 for the surface and 160 for what's under it, which comes
             close enough to it that it has to be drawn as if it were a little further back
    uint16   per index, padded to four bytes
    uint8[4] bones per vertex, as `rig.json` numbers them, then uint8[4] their weights
"""
import json
import os
import struct
import sys

import bmesh
import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
APP = os.path.join(HERE, '..', '..')
OUT = os.path.join(APP, 'assets/body/body.bin')
# The set that tells every muscle group from the others.
sys.argv = [*sys.argv[:sys.argv.index('--') + 2], OUT, 'figure']
sys.path.insert(0, os.path.join(APP, 'scripts/one'))
from lifter import body, ease, names  # noqa: E402
from mathutils import Vector  # noqa: E402
from mathutils.bvhtree import BVHTree  # noqa: E402

BONES = [b['name'] for b in json.load(open(os.path.join(APP, 'assets/body/rig.json')))['bones']]
CORE = 13
UNDER = 160

mesh = body.data
mesh.calc_loop_triangles()
world = np.array(body.matrix_world)
read = lambda items, name: np.array([getattr(i, name) for i in items], np.float32)
points = read(mesh.vertices, 'co') @ world[:3, :3].T + world[:3, 3]
normals = np.array([n.vector for n in mesh.vertex_normals], np.float32) @ world[:3, :3].T
bone_of = {g.index: BONES.index(g.name) for g in body.vertex_groups if g.name in BONES}
weights = [{bone_of[g.group]: g.weight for g in v.groups if g.group in bone_of and g.weight > 0} for v in mesh.vertices]


def region(slot):
    """The muscle group of a material, by its name; the last is the skin's, drawn in under the muscles."""
    if slot == len(mesh.materials) - 1:
        return CORE
    return int(names[slot][1:]) if slot < len(names) and names[slot][1:].isdigit() else 0


# ---- the core: the muscles' outline, filled, and drawn in

CELL = 0.018
# How many cells' gap between muscles is closed; more in the trunk, whose muscles leave the belly open.
CLOSE = 2
TRUNK = dict(low=-0.12, high=0.62, wide=0.17)
CHIN = 0.69
DEEP = 1


def grown(grid, only=None):
    """One cell larger each way, or only where told."""
    out = grid.copy()
    for axis in range(3):
        for step in (1, -1):
            out |= np.roll(grid, step, axis)
    return out if only is None else np.where(only, out, grid)


def solid_core(faces):
    pad = CLOSE + 2
    low = points[faces].min((0, 1)) - pad * CELL
    size = np.ceil((points[faces].max((0, 1)) - low) / CELL).astype(int) + pad
    filled = np.zeros(size, bool)
    a, b, c = points[faces[:, 0]], points[faces[:, 1]], points[faces[:, 2]]
    for u in np.linspace(0, 1, 7):
        for v in np.linspace(0, 1 - u, 7):
            filled[tuple(((a * (1 - u - v) + b * u + c * v - low) / CELL).astype(int).T)] = True
    at = [low[k] + (np.arange(size[k]) + 0.5) * CELL for k in range(3)]
    trunk = (np.abs(at[0])[:, None, None] < TRUNK['wide']) & ((at[2] > TRUNK['low']) & (at[2] < TRUNK['high']))[None, None, :]
    trunk = np.broadcast_to(trunk, size)
    for i in range(CLOSE):
        filled = grown(filled, None if i == 0 else trunk)
    # Flooded from outside a level at a time, as the trunk is open at the neck and the pelvis.
    outside = np.zeros(size, bool)
    outside[0], outside[-1], outside[:, 0], outside[:, -1] = (True,) * 4
    while True:
        more = outside.copy()
        for axis in (0, 1):
            for step in (1, -1):
                more |= np.roll(outside, step, axis)
        more &= ~filled
        more |= outside & ~filled
        if (more == outside).all():
            break
        outside = more
    empty = outside
    for i in range(1, CLOSE):
        empty = grown(empty, trunk)
    for _ in range(1 + DEEP):
        empty = grown(empty)
    solid = ~empty
    solid[:, :, at[2] > CHIN] = False

    # A face wherever a filled cell meets an empty one, between the cells' corners, then smoothed.
    index, corners, quads = {}, [], []

    def corner(p):
        if p not in index:
            index[p] = len(corners)
            corners.append(low + np.array(p) * CELL)
        return index[p]

    for axis in range(3):
        side, other = [k for k in range(3) if k != axis]
        for way in (1, 0):
            edge = solid & ~np.roll(solid, -1 if way else 1, axis)
            for cell in np.argwhere(edge):
                ring = []
                for du, dv in ((0, 0), (1, 0), (1, 1), (0, 1)):
                    p = cell.copy()
                    p[axis] += way
                    p[side] += du
                    p[other] += dv
                    ring.append(corner(tuple(int(q) for q in p)))
                # The right way round to face out.
                quads.append(ring if (way == 1) == (axis != 1) else ring[::-1])
    where = np.array(corners)
    linked = [set() for _ in corners]
    for ring in quads:
        for k in range(4):
            linked[ring[k]] |= {ring[(k + 1) % 4], ring[(k + 3) % 4]}
    for _ in range(14):
        where = (where + np.array([where[list(near)].mean(0) for near in linked])) / 2
    return where, np.array([[r[0], r[1], r[2]] for r in quads] + [[r[0], r[2], r[3]] for r in quads])


faces = np.array([t.vertices for t in mesh.loop_triangles])
regions = np.array([region(t.material_index) for t in mesh.loop_triangles])
over = faces[regions != CORE]
tree = BVHTree.FromPolygons([Vector(p) for p in points], over.tolist())
core_points, core_faces = solid_core(over)


def nearest(point):
    """The point of the muscles closest to this one, which it moves as."""
    _, _, face, _ = tree.find_nearest(Vector(point))
    a, b, c = over[face]
    return min((a, b, c), key=lambda v: float(((points[v] - point) ** 2).sum()))


core_weights = [weights[nearest(p)] for p in core_points]


# At rest the arms hang by the trunk and the legs side by side, and the core joins them: once they move apart that would
# be a web between them. So each limb is lifted away, and what's pulled along goes.
LIMBS = {
    'arm': (('upper_arm', 'forearm', 'hand', 'fingers', 'fingertips', 'thumb'), (0.19, 0.035, 0.53), ((0, 90), (0, 150), (-90, 0))),
    'leg': (('thigh', 'shin', 'foot'), (0.09, 0.02, 0.0), ((-90, 0), (0, 35))),
}
LONGEST = 1.7


def lifted(name, side, turns):
    """The core with a limb turned at its joint, by degrees forwards and out."""
    parts, joint, _ = LIMBS[name]
    sign = 1 if side == 'L' else -1
    x, y = np.radians(turns[0]), np.radians(-turns[1] * sign)
    turn = np.array([[np.cos(y), 0, np.sin(y)], [0, 1, 0], [-np.sin(y), 0, np.cos(y)]]) @ np.array([[1, 0, 0], [0, np.cos(x), -np.sin(x)], [0, np.sin(x), np.cos(x)]])
    joint = np.array(joint) * (sign, 1, 1)
    mine = {BONES.index(f'{part}.{side}') for part in parts}
    share = np.array([sum(w for b, w in by.items() if b in mine) / sum(by.values()) for by in core_weights])[:, None]
    return core_points * (1 - share) + ((core_points - joint) @ turn.T + joint) * share


def lengths(at):
    return np.stack([np.linalg.norm(at[core_faces[:, k]] - at[core_faces[:, (k + 1) % 3]], axis=1) for k in range(3)], 1)


pulled = np.zeros(len(core_faces), bool)
for name, (_, _, ways) in LIMBS.items():
    for side in 'LR':
        for way in ways:
            pulled |= (lengths(lifted(name, side, way)) > np.maximum(lengths(core_points), CELL) * LONGEST).any(1)
torn = np.unique(core_faces[pulled])
core_faces = core_faces[~pulled]

# What that leaves of a web would stick out of the lifted arm like a fin, and out of the side it hung by. So this near one,
# the core also goes where the muscles it moves with don't close round it.
NEAR = 0.05
ROUND = np.array([(np.sqrt(1 - z * z) * np.cos(k * 2.39996), np.sqrt(1 - z * z) * np.sin(k * 2.39996), z) for k in range(96) for z in [(k + 0.5) / 48 - 1]])
ENCLOSED = 0.66


def limb_of(by):
    for name, (parts, *_) in LIMBS.items():
        for side in 'LR':
            if sum(by.get(BONES.index(f'{part}.{side}'), 0) for part in parts) > sum(by.values()) / 2:
                return name + side
    return 'trunk'


limbs = np.array([limb_of(by) for by in weights])
core_limbs = np.array([limb_of(by) for by in core_weights])
by_web = np.array([np.linalg.norm(core_points[torn] - p, axis=1).min() < NEAR for p in core_points])
enclosed = np.ones(len(core_points))
for limb in set(core_limbs):
    own_faces = over[(limbs[over] == limb).sum(1) >= 2]
    round_it = BVHTree.FromPolygons([Vector(p) for p in points], own_faces.tolist())
    for i in np.flatnonzero((core_limbs == limb) & by_web):
        enclosed[i] = np.mean([round_it.ray_cast(Vector(core_points[i]), Vector(way), 0.4)[0] is not None for way in ROUND])
core_faces = core_faces[(enclosed[core_faces] >= ENCLOSED).all(1)]
kept, core_faces = np.unique(core_faces, return_inverse=True)
core_faces = core_faces.reshape(-1, 3)
core_points, core_weights = core_points[kept], [core_weights[i] for i in kept]

# Without the webs one could see through them at the joints. So each has something of its own inside: as far as the
# muscles round it, from its middle, and no further than so much across, deep and high.
INSIDE = 0.006
SMOOTH = 6
FILLED = [
    ('chest', (0, 0.01, 0.42), (0.12, 0.1, 0.2)),
    ('pelvis', (0, 0.01, 0.03), (0.1, 0.09, 0.08)),
    *((part, (x * k, y, z), reach) for k, side in ((1, 'L'), (-1, 'R')) for part, (x, y, z), reach in (
        ('pelvis', (0.085, 0, -0.03), (0.085, 0.085, 0.085)),
        # Before the heel's tendon.
        ('foot.' + side, (0.086, 0.05, -0.81), (0.022, 0.05, 0.055)),
    )),
]


def ball(fine):
    """A round one's points and faces, facing out."""
    made = bmesh.new()
    bmesh.ops.create_icosphere(made, subdivisions=fine, radius=1)
    made.verts.index_update()
    out = np.array([v.co for v in made.verts]), np.array([[v.index for v in f.verts] for f in made.faces])
    made.free()
    return out


for bone, middle, reach in FILLED:
    ways, sides = ball(4 if max(reach) > 0.1 else 3)
    ways = ways / np.linalg.norm(ways, axis=1, keepdims=True)
    most = 1 / np.linalg.norm(ways / np.array(reach), axis=1)
    far = np.array([tree.ray_cast(Vector(middle), Vector(way), float(m) + INSIDE)[3] or m + INSIDE for way, m in zip(ways, most)]) - INSIDE
    linked = [set() for _ in ways]
    for a, b, c in sides:
        linked[a] |= {b, c}
        linked[b] |= {a, c}
        linked[c] |= {a, b}
    for _ in range(SMOOTH):
        far = np.minimum(far, np.array([far[list(near)].mean() for near in linked]) * 1.04)
    core_faces = np.concatenate([core_faces, sides + len(core_points)])
    core_points = np.concatenate([core_points, np.array(middle) + ways * far[:, None]])
    core_weights += [{BONES.index(bone): 1.0}] * len(ways)

core_normals = np.zeros_like(core_points)
for k in range(3):
    turn = np.cross(core_points[core_faces[:, 1]] - core_points[core_faces[:, 0]], core_points[core_faces[:, 2]] - core_points[core_faces[:, 0]])
    np.add.at(core_normals, core_faces[:, k], turn)
core_normals /= np.maximum(np.linalg.norm(core_normals, axis=1, keepdims=True), 1e-9)

# ---- one mesh of it all, a vertex once for each muscle it's in

made, chosen, triangles = {}, [], []
for t, r in zip(faces, regions):
    triangle = []
    for v in t:
        if (v, r) not in made:
            made[v, r] = len(chosen)
            chosen.append((v, r))
        triangle.append(made[v, r])
    triangles.append(triangle)
own = np.array([v for v, _ in chosen])
where = np.concatenate([points[own], core_points])
facing = np.concatenate([normals[own], core_normals])
facing /= np.maximum(np.linalg.norm(facing, axis=1, keepdims=True), 1e-9)
which = np.concatenate([[r for _, r in chosen], np.full(len(core_points), CORE)]).astype(int)
moved = [weights[v] for v in own] + core_weights
triangles = np.concatenate([triangles, core_faces + len(own)])

# The thigh's reach went below the knee, so tendons that belong to the shin stuck out when it bent: down the leg, the
# thigh hands over to the shin round the joint itself.
KNEE, ABOVE, BELOW = -0.47, 0.045, 0.02


def at_knee(by, z):
    by = dict(by)
    for side in 'LR':
        thigh, shin = BONES.index('thigh.' + side), BONES.index('shin.' + side)
        both = by.get(thigh, 0) + by.get(shin, 0)
        if both > 0 and abs(z - KNEE) < 0.16:
            handed = ease(KNEE + ABOVE, KNEE - BELOW, z)
            by[thigh], by[shin] = both * (1 - handed), both * handed
    return by


# ---- how open each point is: how many ways out of it nothing's close by

REACH = 0.07
WAYS = []
for k in range(40):
    z = np.sqrt((k + 0.5) / 40)
    r, a = np.sqrt(1 - z * z), k * 2.39996
    WAYS.append((r * np.cos(a), r * np.sin(a), z))
tree = BVHTree.FromPolygons([Vector(p) for p in where], triangles.tolist())
openness = np.empty(len(where))
for i, (p, n) in enumerate(zip(where, facing)):
    n = Vector(n)
    side = n.orthogonal().normalized()
    top = n.cross(side)
    start, shut = Vector(p) + n * 0.0012, 0
    for x, y, z in WAYS:
        far = tree.ray_cast(start, side * x + top * y + n * z, REACH)[3]
        if far is not None:
            shut += 1 - far / REACH
    openness[i] = 1 - shut / len(WAYS)

# ---- the file

flip = lambda a: np.stack([a[:, 0], a[:, 2], -a[:, 1]], 1)
position, normal = flip(where), flip(facing)
low, high = position.min(0), position.max(0)
middle, scale = (low + high) / 2, float(((high - low) / 2).max())
count = len(position)
assert count <= 65535, count
stored = np.zeros((count, 4), np.int16)
stored[:, :3] = np.round((position - middle) / scale * 32767)
turned = np.zeros((count, 4), np.int8)
turned[:, :3], turned[:, 3] = np.round(normal * 127), np.where(which == CORE, 0, which)
baked = np.zeros((count, 4), np.uint8)
baked[:, :3] = np.round(np.clip(openness, 0, 1) ** 0.8 * 255)[:, None]
baked[:, 3] = np.where(which == CORE, UNDER, 255)
bones, shares = np.zeros((count, 4), np.uint8), np.zeros((count, 4), np.uint8)
for i, by in enumerate(moved):
    most = sorted(at_knee(by, where[i][2]).items(), key=lambda b: -b[1])[:4] or [(0, 1)]
    total = sum(w for _, w in most)
    share = [round(w / total * 255) for _, w in most]
    share[0] += 255 - sum(share)
    for k, ((bone, _), w) in enumerate(zip(most, share)):
        bones[i, k], shares[i, k] = bone, w
index = triangles.astype(np.uint16).tobytes()
with open(OUT, 'wb') as file:
    file.write(struct.pack('<IIffff', count, triangles.size, scale, *middle))
    for part in (stored.tobytes(), turned.tobytes(), baked.tobytes(), index + b'\0' * (-len(index) % 4), bones.tobytes(), shares.tobytes()):
        file.write(part)
print('BODY', count, 'vertices', len(triangles), 'triangles, the core', len(core_points), 'and', len(core_faces), os.path.getsize(OUT), 'bytes')

"""The lifter of One at a Time's pictures, as Blender has them once this is imported: the muscles joined, mended and
smoothed, on the How-To clips' skeleton, painted for one set of scenes.json. `render.py` takes their picture and
`../body-rig/export.py` writes them down for the app to draw.

Reads the arguments after `--`: <muscles.glb> <out> <set> [picture...].
"""
import json
import math
import os
import sys

import bmesh
import bpy
from mathutils import Matrix, Vector
from mathutils.bvhtree import BVHTree

HERE = os.path.dirname(os.path.abspath(__file__))
APP = os.path.join(HERE, '..', '..')
sys.path.insert(0, os.path.join(HERE, '..', 'body-rig'))
import common  # noqa: E402
import rig as rig_defs  # noqa: E402

GLB, OUT, SET, *ONLY = sys.argv[sys.argv.index('--') + 1:]
read = lambda name: json.load(open(os.path.join(HERE, name)))
DATA, POSES, IRON = read('scenes.json'), read('poses.json'), read(os.path.join(APP, 'src/lib/one/iron-shapes.json'))
THE_SET = DATA['sets'][SET]
if 'of' in THE_SET:
    # Another set's pictures, seen some other way.
    whole = DATA['sets'][THE_SET['of']]
    THE_SET = {**whole, **THE_SET, 'every': {**whole['every'], **THE_SET.get('every', {})}}
LOOK = DATA['looks'][THE_SET['look']]

# The body's muscles as the app lights them: its regions, in twelve groups. A mask tells three apart by colour.
GROUPS = [
    ['pec_major'],
    ['upper_lats', 'lower_lats', 'upper_traps', 'mid_traps', 'lower_traps', 'rhomboids', 'erector_spinae', 'teres_major'],
    ['anterior_delt', 'lateral_delt', 'posterior_delt', 'rotator_cuff'],
    ['biceps', 'brachialis'],
    ['triceps'],
    ['brachioradialis', 'forearm_extensors', 'forearm_flexors'],
    ['rectus_abdominis', 'obliques', 'transverse_abdominis', 'serratus_anterior'],
    ['rectus_femoris', 'vastus_group'],
    ['lateral_hamstrings', 'medial_hamstrings'],
    ['glute_max', 'glute_med'],
    ['adductors', 'hip_flexors'],
    ['gastrocnemius', 'soleus'],
]
# Small muscles whose borders are toothed in the model: how often each is smoothed, and how much it shrinks for it.
CALM = [('upper_traps', 16, 0.12), ('neck_flexors', 5, 0.03), ('rotator_cuff', 6, 0.03), ('mid_traps', 8, 0.05)]
LEFT_OUT = ('serratus_anterior',)


def linear(colour):
    channels = [int(colour[i:i + 2], 16) / 255 for i in (1, 3, 5)]
    return tuple(c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4 for c in channels)


def ease(a, b, x):
    t = max(0, min(1, (x - a) / (b - a)))
    return t * t * (3 - 2 * t)


def matrix(elements):
    """A three.js matrix, column-major, as Blender's."""
    return Matrix([elements[0:4], elements[4:8], elements[8:12], elements[12:16]]).transposed()


# ---- the body

def calm(o, turns, shrink):
    """A muscle blurred as a whole: its teeth go, its shape stays."""
    bm = bmesh.new()
    bm.from_mesh(o.data)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=2e-5)
    for turn in range(2 * turns):
        step = 0.5 if turn % 2 == 0 else -0.5 + shrink
        bm.verts.ensure_lookup_table()
        moved = [v.co + (sum((e.other_vert(v).co for e in v.link_edges), Vector()) / max(1, len(v.link_edges)) - v.co) * step for v in bm.verts]
        for v, to in zip(bm.verts, moved):
            v.co = to
    bm.to_mesh(o.data)
    bm.free()


painted = common.paint


def paint(meshes, hot=(), **kw):
    """Each region its own slot for what it does here: working, helping, one of the groups, or left out."""
    for o in meshes:
        for name, turns, shrink in CALM:
            if o.name.startswith(name):
                calm(o, turns, shrink)
    painted(meshes, hot=hot, **kw)
    slots = {name: bpy.data.materials.new(name) for name in ('help', 'drop')}
    if THE_SET['groups']:
        slots.update({f'g{i + 1:02d}': bpy.data.materials.new(f'g{i + 1:02d}') for i in range(len(GROUPS))})
    for o in meshes:
        slot = 'help' if o.name.startswith(tuple(THE_SET['help'])) else 'drop' if o.name.startswith(LEFT_OUT) else None
        if THE_SET['groups'] and slot != 'drop':
            slot = next((f'g{i + 1:02d}' for i, g in enumerate(GROUPS) if o.name.startswith(tuple(g))), slot)
        if slot:
            o.data.materials.clear()
            o.data.materials.append(slots[slot])


common.paint = paint
body, rig = rig_defs.build(GLB, hot=tuple(THE_SET['hot']))
names = [m.name if m else '' for m in body.data.materials]
slots_of = lambda word: [i for i, n in enumerate(names) if n.startswith(word)]
SKIN, DROPPED, HEAD, MUSCLE = slots_of('skin'), slots_of('drop'), names.index('context'), names.index('muscle')
HAND = ('hand', 'fingers', 'fingertips', 'thumb')


def weigh_hands():
    """The hand's skin follows the fingers, not whichever bone of the forearm is nearest."""
    groups = {n: body.vertex_groups.get(n) or body.vertex_groups.new(name=n)
              for n in [b + e for b in ('forearm', *HAND) for e in ('.L', '.R') if b + e in rig.data.bones]}
    for i in {v for p in body.data.polygons if p.material_index in SKIN for v in p.vertices}:
        point = body.data.vertices[i]
        x, y = abs(point.co.x), point.co.z
        if not (y < 0.002 and x > 0.2 and y > -0.2):
            continue
        end = '.L' if point.co.x >= 0 else '.R'
        if y < -0.084 and (x < 0.3365 or y < -0.102):
            fingers, tips = ease(-0.084, -0.106, y), ease(-0.122, -0.144, y)
            weights = {'hand': 1 - fingers, 'fingers': fingers * (1 - tips), 'fingertips': fingers * tips}
        else:
            thumb = {body.vertex_groups[g.group].name: g.weight for g in point.groups}.get('thumb' + end, 0)
            weights = {'thumb': thumb, 'hand': 1 - thumb}
        for g in list(point.groups):
            body.vertex_groups[g.group].remove([i])
        for n, w in weights.items():
            if w > 0.002 and n + end in groups:
                groups[n + end].add([i], w, 'REPLACE')


def mend_skull(bm):
    """The skull carries a hidden inner sheet: what no light from outside can reach goes, and its cracks are sewn."""
    of_head = lambda above: [f for f in bm.faces if f.material_index == HEAD and f.calc_center_median().z > above]
    index, points, faces = {}, [], []
    for f in of_head(0.66):
        for v in f.verts:
            if v not in index:
                index[v] = len(points)
                points.append(v.co.copy())
        faces.append([index[v] for v in f.verts])
    tree = BVHTree.FromPolygons(points, faces)
    ways = []
    for k in range(60):
        z = 1 - 1.25 * (k + 0.5) / 60
        r = math.sqrt(max(0, 1 - z * z))
        ways.append(Vector((r * math.cos(k * 2.39996), r * math.sin(k * 2.39996), z)))
    hidden = []
    for f in of_head(0.66):
        at, n = f.calc_center_median(), f.normal
        if not any(tree.ray_cast(at + d * 1.5e-4 + (n if d.dot(n) > 0 else -n) * 1e-4, d, 1.0)[0] is None for d in ways):
            hidden.append(f)
    bmesh.ops.delete(bm, geom=hidden, context='FACES')
    edge = [v for v in {v for f in of_head(0.66) for v in f.verts} if any(e.is_boundary for e in v.link_edges) and v.co.z > 0.69]
    bmesh.ops.remove_doubles(bm, verts=edge, dist=0.0034)
    holes = [e for e in bm.edges if e.is_boundary and min(v.co.z for v in e.verts) > 0.69 and any(f.material_index == HEAD for f in e.link_faces)]
    if holes:
        for f in bmesh.ops.holes_fill(bm, edges=holes, sides=0)['faces']:
            f.material_index, f.smooth = HEAD, True
    bmesh.ops.recalc_face_normals(bm, faces=of_head(0.62))


def hem(bm):
    """Ragged muscle borders become curves."""
    for _ in range(10):
        to = {}
        for v in bm.verts:
            border = [e for e in v.link_edges if e.is_boundary]
            if len(border) == 2:
                to[v] = (border[0].other_vert(v).co + border[1].other_vert(v).co) / 2
        for v, at in to.items():
            v.co = v.co.lerp(at, 0.5)


def mend_sternum(bm):
    """The working muscle's inner edge, toothed in the model where it meets its twin, becomes one line."""
    slot = names.index('g01' if THE_SET['groups'] else 'accent')
    points = {v for f in bm.faces if f.material_index == slot for v in f.verts}
    seen, pieces = set(), []
    for first in points:
        if first in seen:
            continue
        todo, piece = [first], []
        seen.add(first)
        while todo:
            v = todo.pop()
            piece.append(v)
            for e in v.link_edges:
                w = e.other_vert(v)
                if w in points and w not in seen:
                    seen.add(w)
                    todo.append(w)
        pieces.append(piece)
    steps = 48
    for piece in pieces:
        if min(abs(v.co.x) for v in piece) > 0.03:
            continue
        low, high = min(v.co.z for v in piece), max(v.co.z for v in piece)
        rise = (high - low) / steps
        # Where the edge runs, height by height, and the same line without its teeth.
        edge = []
        for k in range(steps + 1):
            near = [abs(v.co.x) for v in piece if abs(v.co.z - (low + k * rise)) < 0.006]
            edge.append(min(near) if near else None)
        for k in range(steps + 1):
            if edge[k] is None:
                edge[k] = next((edge[m] for d in range(1, steps) for m in (k - d, k + d) if 0 <= m <= steps and edge[m] is not None), 0.01)
        line = edge[:]
        for _ in range(60):
            line = [line[0]] + [(line[k - 1] + 2 * line[k] + line[k + 1]) / 4 for k in range(1, steps)] + [line[-1]]

        def along(values, z):
            q = max(0, min(steps, (z - low) / rise))
            return values[int(q)] + (values[min(steps, int(q) + 1)] - values[int(q)]) * (q - int(q))

        for v in piece:
            was, to = along(edge, v.co.z), along(line, v.co.z)
            inside = max(0, abs(v.co.x) - was)
            k = 1 - ease(0.0, 0.045, inside)
            v.co.x = math.copysign(max(0.004, was + (to - was) * k + inside * ease(0.004, 0.034, inside)), v.co.x)


def add_wrists(bm, deform):
    """A solid core from each hand up inside the forearm, where the muscles leave a gap."""
    made = set()
    for end, side in (('.L', 1), ('.R', -1)):
        hand, forearm = body.vertex_groups['hand' + end].index, body.vertex_groups['forearm' + end].index
        skin = [v.co for v in bm.verts if v.co.x * side > 0.2 and -0.022 < v.co.z < -0.006 and any(f.material_index in SKIN for f in v.link_faces)]
        low = Vector((min(c.x for c in skin), min(c.y for c in skin), 0))
        high = Vector((max(c.x for c in skin), max(c.y for c in skin), 0))
        start, half = (low + high) / 2, (high - low) / 2

        def middle(z):
            inner = [v.co for v in bm.verts if v.co.x * side > 0.2 and abs(v.co.z - z) < 0.01 and not any(f.material_index in SKIN for f in v.link_faces)]
            return sum(inner, Vector()) / len(inner)

        last = None
        for z, size, weight in ((-0.022, 0.78, 1.0), (-0.004, 0.76, 0.8), (0.014, 0.68, 0.45), (0.034, 0.60, 0.12), (0.060, 0.52, 0.0), (0.095, 0.36, 0.0)):
            up, inner = max(0, min(1, (z + 0.01) / 0.06)), middle(max(z, 0.03))
            c = start.lerp(Vector((inner.x, inner.y, 0)), up)
            ring = []
            for q in range(20):
                a = 2 * math.pi * q / 20
                v = bm.verts.new((c.x + half.x * size * math.cos(a), c.y + half.y * size * math.sin(a), z))
                v[deform][hand], v[deform][forearm] = weight, 1 - weight
                ring.append(v)
            if last:
                for q in range(20):
                    f = bm.faces.new((last[q], last[(q + 1) % 20], ring[(q + 1) % 20], ring[q]))
                    f.material_index, f.smooth = MUSCLE, True
                    made.add(f)
            last = ring
    bm.normal_update()
    return made


def strip_skin(bm, deform, wrists, core):
    """The skin goes, but for the hands. What's left of it, drawn in a little, is the dark core between the muscles."""
    hand_groups = {body.vertex_groups[n + e].index for n in HAND for e in ('.L', '.R') if n + e in body.vertex_groups}
    handed = lambda v: sum(w for g, w in v[deform].items() if g in hand_groups)
    of_hand = lambda f: sum(map(handed, f.verts)) / len(f.verts)
    kept = {f for f in bm.faces if f.material_index in SKIN and (of_hand(f) > 0.12 or abs(sum(v.co.x for v in f.verts) / len(f.verts)) > 0.2)}
    inside = [f for f in bm.faces if f not in kept and f not in wrists and f.material_index not in SKIN and of_hand(f) > 0.35]
    for f in kept:
        f.material_index = MUSCLE
    bm.normal_update()
    bmesh.ops.delete(bm, geom=inside, context='FACES')
    # Scraps of tendon left round the hands.
    seen, loose = set(), []
    for first in bm.faces:
        if first in seen:
            continue
        piece, todo = [], [first]
        seen.add(first)
        while todo:
            f = todo.pop()
            piece.append(f)
            for v in f.verts:
                for g in v.link_faces:
                    if g not in seen:
                        seen.add(g)
                        todo.append(g)
        if len(piece) < 60 and not any(f in kept for f in piece):
            if sum(handed(v) for f in piece for v in f.verts) / sum(len(f.verts) for f in piece) > 0.2:
                loose += piece
    bmesh.ops.delete(bm, geom=loose, context='FACES')
    heights = [v.co.z for v in bm.verts]
    inset = 0.004 * (max(heights) - min(heights))
    bm.normal_update()
    copy = bmesh.ops.duplicate(bm, geom=[f for f in bm.faces if f.material_index in SKIN])['geom']
    verts = [g for g in copy if isinstance(g, bmesh.types.BMVert)]
    normals = {v: v.normal.copy() for v in verts}
    for v in verts:
        v.co -= normals[v] * inset
    for f in copy:
        if isinstance(f, bmesh.types.BMFace):
            f.material_index = core
    bmesh.ops.delete(bm, geom=[f for f in bm.faces if f.material_index in SKIN], context='FACES')


def material(name, colour, rough=0.5, metal=0.0, coat=0.0, specular=0.5):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    b = m.node_tree.nodes['Principled BSDF']
    b.inputs['Base Color'].default_value = (*colour, 1)
    b.inputs['Roughness'].default_value = rough
    b.inputs['Metallic'].default_value = metal
    b.inputs['Coat Weight'].default_value = coat
    b.inputs['Coat Roughness'].default_value = 0.2
    b.inputs['Specular IOR Level'].default_value = specular
    return m


bsdf = lambda m: m.node_tree.nodes['Principled BSDF']
CLAY = material('Clay', linear(LOOK['clay']), LOOK['rough'], 0, LOOK['coat'], LOOK['spec'])
WORKING = material('Working', linear(LOOK['hot']), LOOK['hotRough'], 0, LOOK['hotCoat'], 0.4)
HELPING = material('Helping', linear(LOOK['helpC']), LOOK['hotRough'], 0, LOOK['hotCoat'], 0.4)
CORE = material('Core', linear(LOOK['core']), 0.6, 0, 0, 0.25)


def build_body():
    weigh_hands()
    bm = bmesh.new()
    bm.from_mesh(body.data)
    deform = bm.verts.layers.deform.active
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=2e-5)
    bmesh.ops.delete(bm, geom=[f for f in bm.faces if f.material_index in DROPPED], context='FACES')
    mend_skull(bm)
    hem(bm)
    mend_sternum(bm)
    wrists = add_wrists(bm, deform)
    mats = body.data.materials
    mats.append(CORE)
    strip_skin(bm, deform, wrists, len(mats) - 1)
    bm.to_mesh(body.data)
    bm.free()
    for i, n in enumerate(names):
        mats[i] = WORKING if n.startswith('accent') else HELPING if n.startswith('help') else CLAY
    for p in body.data.polygons:
        p.use_smooth = True
    body.cycles.shadow_terminator_offset, body.cycles.shadow_terminator_geometry_offset = 0.1, 0.2
    fine = body.modifiers.new('fine', 'SUBSURF')
    fine.levels = fine.render_levels = 1


build_body()

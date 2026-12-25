"""Renders One at a Time's pictures: the lifter, the iron and the light on the 390 x 844 stage, at twice its size.

    Blender -b --factory-startup --python scripts/one/render.py -- <muscles.glb> <out dir> <set> [picture...]

One set of scenes.json per run, as each paints the body its own way: all of them, or only the pictures named.
Each picture is named after the file `export.py` makes of it. The body and its poses are the How-To clips' own
(`scripts/body-rig`, `scripts/body-motion.ts`), and the plates and bar are lathed from the outlines in iron.json.
"""
import json
import math
import os
import sys
import time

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
DATA, POSES, IRON = read('scenes.json'), read('poses.json'), read('iron.json')
THE_SET = DATA['sets'][SET]
LOOK = DATA['looks'][THE_SET['look']]
FONT = os.path.join(APP, 'node_modules/@expo-google-fonts/inter/700Bold/Inter_700Bold.ttf')
STAGE = (390, 844)
# What reaches the stage's sides is rendered this many points wider on each, for a screen wider than the stage.
BLEED = 40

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


# ---- the iron and the bench

FINISH = {
    'frame': material('Frame', linear(LOOK['frame']), 0.38, 0.55),
    'pad': material('Pad', linear(LOOK['pad']), 0.55, 0, 0, 0.35),
    'steel': material('Steel', linear(LOOK['steelC']) if 'steelC' in LOOK else (0.60, 0.61, 0.64), 0.24, 1.0),
    'rubber': material('Rubber', linear(LOOK.get('iron', '#111113')), 0.62, 0, 0, 0.35),
    'plate': material('Plate', linear(LOOK['plateC']) if 'plateC' in LOOK else (0.27, 0.272, 0.285), 0.33, 1.0),
    'ink': material('Ink', (0.75, 0.75, 0.77), 0.55),
    'dark ink': material('Dark ink', (0.02, 0.02, 0.022), 0.5),
}
# The grooves of turned steel spread the light round the plate.
bsdf(FINISH['plate']).inputs['Anisotropic'].default_value = 0.75
turned = FINISH['plate'].node_tree.nodes.new('ShaderNodeTangent')
turned.direction_type, turned.axis = 'RADIAL', 'X'
FINISH['plate'].node_tree.links.new(turned.outputs[0], bsdf(FINISH['plate']).inputs['Tangent'])
KNURL = material('Knurl', (0.55, 0.56, 0.59), 0.34, 1.0)
grain, bump = (KNURL.node_tree.nodes.new(f'ShaderNode{kind}') for kind in ('TexVoronoi', 'Bump'))
grain.inputs['Scale'].default_value = 900
bump.inputs['Strength'].default_value, bump.inputs['Distance'].default_value = 0.25, 0.0005
KNURL.node_tree.links.new(grain.outputs['Distance'], bump.inputs['Height'])
KNURL.node_tree.links.new(bump.outputs['Normal'], bsdf(KNURL).inputs['Normal'])


def link(o):
    bpy.context.scene.collection.objects.link(o)
    return o


def lathe(name, outline, sides, mat, parent):
    """An outline of (along, out) turned round X."""
    mesh = bpy.data.meshes.new(name)
    bm = bmesh.new()
    rings = [[bm.verts.new((x, r * math.cos(2 * math.pi * i / sides), r * math.sin(2 * math.pi * i / sides))) for i in range(sides)] for x, r in outline]
    for a, b in zip(rings, rings[1:]):
        for i in range(sides):
            try:
                bm.faces.new((a[i], a[(i + 1) % sides], b[(i + 1) % sides], b[i]))
            except ValueError:
                pass
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-6)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(mesh)
    bm.free()
    for p in mesh.polygons:
        p.use_smooth = True
    mesh.materials.append(mat)
    o = link(bpy.data.objects.new(name, mesh))
    o.modifiers.new('edge', 'EDGE_SPLIT').split_angle = math.radians(38)
    o.parent = parent
    return o


bar = rig_defs.empty('bar', (0, 0, 0))
shaft = lathe('shaft', IRON['bar']['shaft'], 48, KNURL, bar)
near, far = (rig_defs.empty(name, (0, 0, 0), bar) for name in ('near', 'far'))
far.rotation_euler = (0, 0, math.pi)
fittings = [(end, kind, lathe(kind, IRON['bar'][kind], 96, FINISH['steel'], end)) for end in (near, far) for kind in ('collar', 'sleeve')]
font = bpy.data.fonts.load(FONT)
plates = []


def load_plates(on_near, on_far, start):
    for o in plates:
        bpy.data.objects.remove(o)
    plates.clear()
    for end, weights in ((near, on_near), (far, on_far)):
        x = IRON['shoulder'] + start
        for weight in weights:
            p = IRON['plates'][weight if isinstance(weight, str) else f'{weight:g}']
            plate = lathe('plate', p['outline'], 192, FINISH['plate' if p['steel'] else 'rubber'], end)
            plate.location.x = x
            text = bpy.data.curves.new('ink', 'FONT')
            text.body, text.font, text.size = p.get('label') or f'{weight:g}', font, p['size'] * 1.36
            text.align_x, text.extrude = 'CENTER', 0.0006
            text.materials.append(FINISH['dark ink' if p['steel'] else 'ink'])
            ink = link(bpy.data.objects.new('ink', text))
            ink.parent = end
            ink.location = (x + p['w'] - p['dish'] + 0.0002, 0, p['at'] - p['size'] / 2)
            ink.rotation_euler = (math.pi / 2, 0, math.pi / 2)
            plates.extend([plate, ink])
            x += p['w'] + 0.0008


bench = rig_defs.empty('bench', (0, 0, 0))
for part in POSES['bench']:
    bpy.ops.mesh.primitive_cube_add(size=1)
    o = bpy.context.object
    if part.get('round'):
        o.scale = part['size']
        bpy.ops.object.transform_apply(scale=True)
        bevel = o.modifiers.new('round', 'BEVEL')
        bevel.width, bevel.segments = part['round'], 3
        at = Matrix.Translation(part['at'])
    else:
        at = Matrix.Translation(part['at']) @ Matrix.Diagonal((*part['size'], 1))
    o.data.materials.append(FINISH[part['material']])
    o.parent, o.matrix_basis = bench, at


# ---- the room

FLOOR = 2.4
bpy.ops.mesh.primitive_circle_add(vertices=96, radius=FLOOR, fill_type='NGON')
floor = bpy.context.object
floor.data.materials.append(material('Floor', linear(LOOK['floor']), LOOK['floorRough'], 0, 0, 0.4))
lights = {}


def shine(name, d):
    if name not in lights:
        lights[name] = link(bpy.data.objects.new(name, bpy.data.lights.new(name, 'AREA')))
    o = lights[name]
    o.data.shape, o.data.energy, o.data.color = 'RECTANGLE', d['e'], linear(d.get('c', '#FFFFFF'))
    (o.data.size, o.data.size_y), o.data.spread = d['size'], math.radians(d['spread'])
    o.location = d['at']
    o.rotation_euler = (Vector(d['aim']) - Vector(d['at'])).to_track_quat('-Z', 'Y').to_euler()
    o.hide_render = o.visible_camera = False


s = bpy.context.scene
s.render.engine = 'CYCLES'
prefs = bpy.context.preferences.addons['cycles'].preferences
prefs.compute_device_type = 'METAL'
prefs.get_devices()
for device in prefs.devices:
    device.use = device.type != 'CPU'
s.cycles.device, s.cycles.use_denoising = 'GPU', True
s.render.use_persistent_data = s.render.film_transparent = True
s.view_settings.look = 'None'
s.world = bpy.data.worlds.new('world')
s.world.use_nodes = True
sky = s.world.node_tree.nodes['Background']
camera = link(bpy.data.objects.new('camera', bpy.data.cameras.new('camera')))
s.camera = camera
camera.data.sensor_fit, camera.data.clip_start = 'VERTICAL', 0.02
bones = [b['name'] for b in rig_defs.bones()]
for bone in rig.pose.bones:
    bone.rotation_mode = 'QUATERNION'


def flat(name, colour):
    """A colour the camera sees as it is, that lights nothing."""
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    t = m.node_tree
    t.nodes.clear()
    glow, ray, out = (t.nodes.new(f'ShaderNode{kind}') for kind in ('Emission', 'LightPath', 'OutputMaterial'))
    glow.inputs['Color'].default_value = (*colour, 1)
    t.links.new(ray.outputs['Is Camera Ray'], glow.inputs['Strength'])
    t.links.new(glow.outputs[0], out.inputs[0])
    return m


WHOSE = [flat(f'whose{i}', c) for i, c in enumerate(((1, 0, 0), (0, 1, 0), (0, 0, 1)))]
NOBODYS = flat('nobodys', (0, 0, 0))


def aim(scene, at):
    """Points the camera: from an eye to what it looks at, or round what stands at a point of the stage, at a scale."""
    c, width = DATA['cameras'][scene['cam']], STAGE[0] + (2 * BLEED if scene.get('wide') else 0)
    if 'D' in c:
        up, yaw, look = math.radians(c['up']), math.radians(c['yaw']), Vector(c.get('on', at))
        eye = look + Vector((math.sin(yaw) * math.cos(up), c['side'] * math.cos(yaw) * math.cos(up), math.sin(up))) * c['D']
        angle, across, down = 2 * math.atan(STAGE[1] / 2 / (c['S'] * c['D'])), c.get('x', 0) / STAGE[0], (STAGE[1] / 2 - c['y']) / STAGE[1]
    else:
        eye, look, angle, (across, down) = Vector(c['eye']), Vector(c['look']), math.radians(c['fov']), c['shift']
    across += scene.get('aside', 0) / STAGE[0]
    camera.location, camera.data.angle_y = eye, angle
    camera.rotation_euler = (look - eye).to_track_quat('-Z', 'Y').to_euler()
    camera.data.shift_x, camera.data.shift_y = -across * STAGE[0] / STAGE[1], -down
    camera.data.dof.use_dof = True
    camera.data.dof.focus_distance, camera.data.dof.aperture_fstop = c['dof']
    s.render.resolution_x, s.render.resolution_y = width * 2, STAGE[1] * 2


def render(scene):
    began, pose, mask = time.time(), POSES['poses'][scene['pose']], scene.get('who')
    hide, unseen = set(scene.get('hide', [])), set(scene.get('unseen', []))

    # The lifter, and which of their muscles work.
    for name, basis in zip(bones, pose['basis']):
        rig.pose.bones[name].matrix_basis = matrix(basis)
    for i, n in enumerate(names):
        if n.startswith('g') and n[1:].isdigit():
            group, lit = int(n[1:]), scene.get('lit')
            body.data.materials[i] = (WHOSE[mask.index(group)] if group in mask else NOBODYS) if mask else WORKING if lit == 'all' else CLAY
    working = linear(scene.get('hot', LOOK['hot']))
    bsdf(WORKING).inputs['Base Color'].default_value = bsdf(WORKING).inputs['Emission Color'].default_value = (*working, 1)
    bsdf(WORKING).inputs['Emission Strength'].default_value = scene.get('glow', 0)
    bsdf(HELPING).inputs['Base Color'].default_value = (*linear(scene.get('help', LOOK['helpC'])), 1)
    body.hide_render = 'body' in hide

    # The bar: hidden, it's gone; unseen, it still lights and shades the rest.
    at = scene.get('bar') or pose['bar']
    bar.location = at
    load_plates(scene.get('plates', []), scene.get('far', []), scene.get('start', 0))
    shaft.hide_render, shaft.visible_camera = 'bar' in hide, not unseen & {'bar', 'shaft'}
    for end, kind, o in fittings:
        side = 'near' if end is near else 'far'
        o.hide_render = bool(hide & {'bar', f'{side}End', f'{side}{kind.capitalize()}'})
        o.visible_camera = not unseen & {'bar', f'{side}End', f'{side}{kind.capitalize()}'}
    for m in (KNURL, FINISH['steel']):
        heat = scene.get('heat') if not mask else None
        bsdf(m).inputs['Emission Strength'].default_value = heat['k'] if heat else 0
        bsdf(m).inputs['Emission Color'].default_value = (*linear(heat['c']), 1) if heat else (0, 0, 0, 1)

    # The room. By day the floor only catches shadows.
    bench.location = pose['bench'] or (0, 0, 0)
    for o in bench.children:
        o.hide_render = 'bench' in hide
    y, radius = scene.get('floor', (0.3, FLOOR))
    floor.location, floor.scale = (0, y, 0), (radius / FLOOR,) * 3
    floor.hide_render, floor.is_shadow_catcher = 'floor' in hide, bool(scene.get('sky'))
    for o in lights.values():
        o.hide_render = True
    for name, d in DATA['lights'][scene['lights']].items() if not mask else ():
        shine(name, d)
    sky.inputs['Color'].default_value = (*linear('#F6F7FC'), 1)
    sky.inputs['Strength'].default_value = 0.95 if scene.get('sky') else 0
    s.view_settings.view_transform = 'Raw' if mask else 'Khronos PBR Neutral'
    s.cycles.max_bounces, s.cycles.samples = (0, 48) if mask else (6, scene.get('samples', 96))

    aim(scene, at)
    s.render.filepath = os.path.abspath(os.path.join(OUT, scene['name'] + '.png'))
    os.makedirs(os.path.dirname(s.render.filepath), exist_ok=True)
    bpy.ops.render.render(write_still=True)
    print(f'DONE {scene["name"]} {time.time() - began:.1f} s', flush=True)


for scene in THE_SET['scenes']:
    if not ONLY or scene['name'] in ONLY:
        render({**THE_SET['every'], **scene})

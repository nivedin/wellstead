"""Renders the first screen's pictures: someone pulling a bar off the floor of a dark room that the logo lights.

    npx tsx scripts/one/welcome.ts > poses.json
    Blender -b --factory-startup --python scripts/one/welcome.py -- <muscles.glb> <out dir> figure <poses.json> [kind or picture...]

The kinds, each a folder of pictures for `welcome-export.py`:
    room    the room and its floor, with the lifter up, who shows in it only as they're mirrored and shade it
    floor   the floor round their feet, for parts of the way up
    pull    the lifter, one for each pose, and pull-who how much of each pixel is theirs
    bar     the bar and its plates, for parts of the way up, and bar-who the same for it
Where each was cut from the stage, in points, is in `index.json`. The lamps are set by eye, for this scene alone.
"""
import json
import math
import os
import re
import sys
import time

import bmesh
import bpy
from bpy_extras.object_utils import world_to_camera_view
from mathutils import Matrix, Vector

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from lifter import APP, CLAY, HELPING, LOOK, ONLY, OUT, WORKING, body, bsdf, linear, material, matrix, names, rig, rig_defs  # noqa: E402
from iron import bar, fittings, link, load_plates, plates, shaft  # noqa: E402

POSES, WANT = json.load(open(ONLY[0])), ONLY[1:]
WIDE, TALL = 390, 844
# The room goes on this far past each side of the screen, for a wider one.
BEYOND = 140
# How many parts of the way up the bar is taken at, and the floor: most of these near the start, where what it mirrors
# changes fastest.
BARS, FLOORS = 5, 12

# The back and the hamstrings work, and the glutes help: `lifter.py`'s groups.
LIT, HELPS = (2, 9), (10,)

EYE, LOOK_AT, ANGLE, DOWN = Vector((0, 7.4945, 1.2879)), Vector((0, 0, 1)), 43.5094, 0.05687
SIGN = {'at': (0, -5, 2.2803), 'wide': 3.29347, 'deep': 0.16, 'e': 8}
LAMPS = [
    {'e': 10, 'at': (0, 1.2, 4.4), 'size': (1.6, 0.3), 'aim': (0, 0.1, 1.1), 'spread': 40, 'c': '#FFFFFF'},
    *({'e': 70, 'at': (x, -2.6, 2.3), 'size': (0.5, 1.2), 'aim': (0, 0, 1.05), 'spread': 46, 'c': '#FFE4E6'} for x in (-1.7, 1.7)),
    *({'e': 8, 'at': (x, 1.6, 1.8), 'size': (0.2, 1.8), 'aim': (0, 0, 1), 'spread': 60, 'c': '#FFF1F3'} for x in (-2.6, 2.6)),
]


# ---- the logo, a lamp of its own

def outlines(wide):
    """Its four strokes, from the drawing the app shows, stood on their foot and `wide` metres across."""
    k, strokes = wide / 1656.25, []
    for d in re.findall(r' d="([^"]+)"', open(os.path.join(APP, 'assets/brand/mark.svg')).read()):
        words, points, i = re.findall(r'[MLAZ]|-?[\d.]+', d), [], 0
        while i < len(words):
            word, i = words[i], i + 1
            if word in 'ML':
                points.append((float(words[i]), float(words[i + 1])))
                i += 2
            elif word == 'A':
                r, way, (x0, y0), (x, y) = float(words[i]), 1 if words[i + 4] == '1' else -1, points[-1], (float(words[i + 5]), float(words[i + 6]))
                i += 7
                dx, dy = x - x0, y - y0
                far = math.hypot(dx, dy)
                off = way * math.sqrt(max(0, r * r - far * far / 4)) / far
                cx, cy = (x0 + x) / 2 - off * dy, (y0 + y) / 2 + off * dx
                start, end = math.atan2(y0 - cy, x0 - cx), math.atan2(y - cy, x - cx)
                end += 2 * math.pi * way if (end - start) * way < 0 else 0
                points += [(cx + r * math.cos(start + (end - start) * t / 10), cy + r * math.sin(start + (end - start) * t / 10)) for t in range(1, 11)]
        strokes.append([((x - 828.1) * k, (1000 - y) * k) for x, y in points])
    return strokes


def lit(name, stops, e, tall):
    """A lamp's colour, by how far up it is."""
    m = material(name, linear(stops[-1][1]), 0.3)
    t = m.node_tree
    at, axes, share, ramp = (t.nodes.new(f'ShaderNode{kind}') for kind in ('TexCoord', 'SeparateXYZ', 'MapRange', 'ValToRGB'))
    share.inputs['From Max'].default_value = tall
    while len(ramp.color_ramp.elements) < len(stops):
        ramp.color_ramp.elements.new(0.5)
    for el, (where, colour) in zip(ramp.color_ramp.elements, stops):
        el.position, el.color = where, (*linear(colour), 1)
    t.links.new(at.outputs['Object'], axes.inputs[0])
    t.links.new(axes.outputs['Z'], share.inputs['Value'])
    t.links.new(share.outputs['Result'], ramp.inputs['Fac'])
    t.links.new(ramp.outputs['Color'], bsdf(m).inputs['Emission Color'])
    bsdf(m).inputs['Emission Strength'].default_value = e
    return m


def sign(at, wide, deep, e):
    tall = 1000 * wide / 1656.25
    white = lit('sign white', [(0, '#FFB9A6'), (0.22, '#FFE9E4'), (0.6, '#FFFFFF'), (1, '#FFFFFF')], e, tall)
    red = lit('sign red', [(0, '#FF6A3C'), (0.16, '#F0264A'), (0.55, '#EE1F4C'), (1, '#FF5479')], e * 1.1, tall)
    made = []
    for i, points in enumerate(outlines(wide)):
        mesh, bm = bpy.data.meshes.new('stroke'), bmesh.new()
        front, back = ([bm.verts.new((x, y, z)) for x, z in points] for y in (-deep / 2, deep / 2))
        bm.faces.new(front)
        bm.faces.new(back[::-1])
        for n in range(len(points)):
            m = (n + 1) % len(points)
            bm.faces.new((front[n], back[n], back[m], front[m]))
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-6)
        bm.to_mesh(mesh)
        bm.free()
        mesh.materials.append(red if i % 2 else white)
        o = link(bpy.data.objects.new('stroke', mesh))
        o.matrix_world = Matrix.Translation(at) @ Matrix.Rotation(math.pi, 4, 'Z')
        # The app draws the logo itself: here it only lights.
        o.visible_camera = False
        made.append(o)
    return made


# ---- the room

def haze():
    m = bpy.data.materials.new('Haze')
    m.use_nodes = True
    m.node_tree.nodes.clear()
    out, volume = (m.node_tree.nodes.new(f'ShaderNode{kind}') for kind in ('OutputMaterial', 'VolumeScatter'))
    volume.inputs['Density'].default_value, volume.inputs['Anisotropy'].default_value = 0.022, 0.35
    m.node_tree.links.new(volume.outputs[0], out.inputs['Volume'])
    bpy.ops.mesh.primitive_cube_add(size=1)
    o = bpy.context.object
    o.scale, o.location = (16, 13, 7.9), (0, -2, 3)
    o.data.materials.append(m)
    return o


def wet_floor():
    """Dark, and wet in patches: shiny there, and nearly dull between them."""
    m = material('Wet floor', linear('#0B0B0D'), 0.3, 0, 0, 0.5)
    t = m.node_tree
    at, patches, shine, grain, bump = (t.nodes.new(f'ShaderNode{kind}') for kind in ('NewGeometry', 'TexNoise', 'MapRange', 'TexNoise', 'Bump'))
    patches.inputs['Scale'].default_value, patches.inputs['Detail'].default_value = 1, 5
    grain.inputs['Scale'].default_value, grain.inputs['Detail'].default_value = 60, 4
    for socket, v in zip(('From Min', 'From Max', 'To Min', 'To Max'), (0.36, 0.64, 0.13, 0.40)):
        shine.inputs[socket].default_value = v
    bump.inputs['Strength'].default_value, bump.inputs['Distance'].default_value = 0.1, 0.004
    for a, b in ((at.outputs['Position'], patches.inputs['Vector']), (at.outputs['Position'], grain.inputs['Vector']),
                 (patches.outputs[0], shine.inputs['Value']), (shine.outputs['Result'], bsdf(m).inputs['Roughness']),
                 (grain.outputs[0], bump.inputs['Height']), (bump.outputs[0], bsdf(m).inputs['Normal'])):
        t.links.new(a, b)
    bpy.ops.mesh.primitive_circle_add(vertices=128, radius=30, fill_type='NGON')
    bpy.context.object.data.materials.append(m)
    return bpy.context.object


def shine(d):
    """A lamp for the lifter and their bar: it lights nothing else, and doesn't show in the haze."""
    o = link(bpy.data.objects.new('lamp', bpy.data.lights.new('lamp', 'AREA')))
    o.data.shape, o.data.energy, o.data.color = 'RECTANGLE', d['e'], linear(d['c'])
    (o.data.size, o.data.size_y), o.data.spread = d['size'], math.radians(d['spread'])
    o.location = d['at']
    o.rotation_euler = (Vector(d['aim']) - Vector(d['at'])).to_track_quat('-Z', 'Y').to_euler()
    o.visible_camera = o.visible_volume_scatter = False
    o.light_linking.receiver_collection = OURS
    return o


load_plates([25, 25, 25], [25, 25, 25], 0, False)
IRON = [shaft, *plates, *(o for _, _, o in fittings)]
OURS = bpy.data.collections.new('lifter and bar')
for o in (body, *IRON):
    OURS.objects.link(o)
STROKES, HAZE, FLOOR, LIGHTS = sign(**SIGN), haze(), wet_floor(), [shine(d) for d in LAMPS]

s = bpy.context.scene
s.render.engine, s.cycles.device, s.cycles.use_denoising = 'CYCLES', 'CPU', True
s.render.threads_mode, s.render.threads = 'FIXED', int(os.environ.get('THREADS', 7))
s.render.use_persistent_data = True
s.cycles.volume_bounces = 0
s.view_settings.look = 'None'
s.world = bpy.data.worlds.new('world')
s.world.use_nodes = True
s.world.node_tree.nodes['Background'].inputs['Strength'].default_value = 0
camera = link(bpy.data.objects.new('camera', bpy.data.cameras.new('camera')))
s.camera = camera
camera.data.sensor_fit, camera.data.clip_start = 'VERTICAL', 0.02
camera.location, camera.data.angle_y = EYE, math.radians(ANGLE)
camera.rotation_euler = (LOOK_AT - EYE).to_track_quat('-Z', 'Y').to_euler()
camera.data.shift_y = -DOWN
camera.data.dof.use_dof = True
camera.data.dof.focus_distance, camera.data.dof.aperture_fstop = 7.5, 16
BONES = [b['name'] for b in rig_defs.bones()]
for bone in rig.pose.bones:
    bone.rotation_mode = 'QUATERNION'

SOLID = bpy.data.materials.new('solid')
SOLID.use_nodes = True
SOLID.node_tree.nodes.clear()
_out, _white = (SOLID.node_tree.nodes.new(f'ShaderNode{kind}') for kind in ('OutputMaterial', 'Emission'))
SOLID.node_tree.links.new(_white.outputs[0], _out.inputs[0])
FINISHES = {o: list(o.data.materials) for o in IRON}


def ease(a, b, x):
    t = max(0, min(1, (x - a) / (b - a)))
    return t * t * (3 - 2 * t)


def blend(a, b, k):
    return tuple(p + (q - p) * k for p, q in zip(*([int(c[i:i + 2], 16) for i in (1, 3, 5)] for c in (a, b))))


def pose(i):
    """The lifter and their bar as they are in picture `i`, and how much their muscles work there."""
    p = POSES[i]
    for name, basis in zip(BONES, p['basis']):
        rig.pose.bones[name].matrix_basis = matrix(basis)
    bar.location = p['bar']
    works = 0.12 + 0.88 * ease(2 / 36, 26 / 36, p['up'])
    for m, colour, glow in ((WORKING, LOOK['hot'], 0.12 * works), (HELPING, LOOK['helpC'], 0)):
        c = linear('#%02x%02x%02x' % tuple(round(v) for v in blend(LOOK['clay'], colour, works)))
        bsdf(m).inputs['Base Color'].default_value = bsdf(m).inputs['Emission Color'].default_value = (*c, 1)
        bsdf(m).inputs['Emission Strength'].default_value = glow
    bpy.context.view_layer.update()


def box(objects, pad):
    """The part of the stage they take up, in whole points."""
    dg = bpy.context.evaluated_depsgraph_get()
    s.render.resolution_x, s.render.resolution_y = WIDE, TALL
    seen = []
    for o in objects:
        e = o.evaluated_get(dg)
        m = e.to_mesh()
        seen += [world_to_camera_view(s, camera, e.matrix_world @ v.co) for v in m.vertices]
        e.to_mesh_clear()
    xs, ys = [v.x * WIDE for v in seen], [(1 - v.y) * TALL for v in seen]
    return math.floor(min(xs) - pad), math.floor(min(ys) - pad), math.ceil(max(xs) + pad), math.ceil(max(ys) + pad)


INDEX_FILE = os.path.join(OUT, 'index.json')
INDEX = json.load(open(INDEX_FILE)) if os.path.exists(INDEX_FILE) else {}


def shoot(name, region, scale, samples, show, who=False, room=True, wide=0):
    """Takes `region` of the stage. Only what's in `show` is seen: the rest still lights, shades and is mirrored."""
    began = time.time()
    for i, n in enumerate(names):
        if n.startswith('g') and n[1:].isdigit():
            g = int(n[1:])
            body.data.materials[i] = SOLID if who else WORKING if g in LIT else HELPING if g in HELPS else CLAY
        elif who:
            body.data.materials[i] = SOLID
    for o in IRON:
        for i, m in enumerate(FINISHES[o]):
            o.data.materials[i] = SOLID if who else m
    for o in (body, *IRON):
        seen = (o is body) == ('body' in show) if show else False
        # The bar is cut out of the lifter where it's before them. The bar's own picture is whole, for theirs to go over.
        cuts = who and not seen and o is not body
        o.is_holdout, o.visible_camera = cuts, seen or cuts
    HAZE.hide_render = who or not room
    FLOOR.hide_render = who
    FLOOR.visible_camera = room
    for o in (*STROKES, *LIGHTS):
        o.hide_render = who
    s.render.film_transparent = who or not room
    s.view_settings.view_transform = 'Raw' if who else 'Khronos PBR Neutral'
    s.cycles.samples, s.cycles.max_bounces = samples, 0 if who else 6
    s.cycles.use_denoising = not who
    s.render.image_settings.file_format, s.render.image_settings.color_mode, s.render.image_settings.color_depth = 'PNG', 'RGBA', '16' if room and not who else '8'
    across = WIDE + 2 * wide
    s.render.resolution_x, s.render.resolution_y = round(across * scale), round(TALL * scale)
    x0, y0, x1, y1 = region
    s.render.use_border = s.render.use_crop_to_border = True
    # Blender rounds these down to a pixel: a little over it, they land on the one that's meant.
    over = 0.1 / scale
    s.render.border_min_x, s.render.border_max_x = (x0 + wide + over) / across, (x1 + wide + over) / across
    s.render.border_min_y, s.render.border_max_y = (TALL - y1 + over) / TALL, (TALL - y0 + over) / TALL
    s.render.filepath = os.path.abspath(os.path.join(OUT, name + '.png'))
    os.makedirs(os.path.dirname(s.render.filepath), exist_ok=True)
    bpy.ops.render.render(write_still=True)
    INDEX[name] = [x0, y0, x1 - x0, y1 - y0, scale]
    json.dump(INDEX, open(INDEX_FILE, 'w'), indent=0)
    print(f'DONE {name} {time.time() - began:.1f} s', flush=True)


# The body's materials are changed by `shoot`: what they were, for the parts that aren't a muscle.
FIRST = list(body.data.materials)
wanted = lambda name: not WANT or name in WANT or name.split('/')[0] in WANT
LAST = len(POSES) - 1
part_way = lambda up: min(range(len(POSES)), key=lambda i: abs(POSES[i]['up'] - up))


def restore():
    for i, m in enumerate(FIRST):
        body.data.materials[i] = m


if wanted('room/all'):
    pose(LAST)
    shoot('room/all', (-BEYOND, 0, WIDE + BEYOND, TALL), 2, int(os.environ.get('SAMPLES', 96)), (), wide=BEYOND)
for n in range(FLOORS):
    if wanted(f'floor/{n:02d}'):
        pose(part_way((n / (FLOORS - 1)) ** 2))
        shoot(f'floor/{n:02d}', (0, 470, WIDE, 760), 1.5, 64, ())
for n in range(BARS):
    if wanted(f'bar/{n:02d}'):
        pose(part_way(n / (BARS - 1)))
        sharp = 4 if n == BARS - 1 else 3
        shoot(f'bar/{n:02d}', box(IRON, 3), sharp, 192, ('iron',), room=False)
        shoot(f'bar-who/{n:02d}', box(IRON, 3), sharp, 32, ('iron',), who=True)
        restore()
for i in range(len(POSES)):
    if wanted(f'pull/{i:02d}'):
        pose(i)
        # The last is the one that stays, so it's the sharpest.
        sharp = 4 if i == LAST else 3
        shoot(f'pull/{i:02d}', box([body], 2), sharp, 256, ('body',), room=False)
        shoot(f'pull-who/{i:02d}', box([body], 2), sharp, 32, ('body',), who=True)
        restore()

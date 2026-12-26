"""Renders One at a Time's pictures: the lifter, the iron and the light on the 390 x 844 stage, at twice its size.

    Blender -b --factory-startup --python scripts/one/render.py -- <muscles.glb> <out dir> <set> [picture...]

One set of scenes.json per run, as each paints the body its own way: all of them, or only the pictures named.
Each picture is named after the file `export.py` makes of it. The lifter is `lifter.py`'s, the poses are the How-To
clips' own (`scripts/body-motion.ts`), and the plates and bar are lathed from the outlines the app itself draws
them by, in `src/lib/one/iron-shapes.json`.
"""
import math
import os
import sys
import time

import bmesh
import bpy
from mathutils import Matrix, Vector

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from lifter import (  # noqa: E402
    APP, CLAY, DATA, HELPING, IRON, LOOK, ONLY, OUT, POSES, THE_SET, WORKING, body, bsdf, linear, material, matrix, names, rig, rig_defs,
)

FONT = os.path.join(APP, 'node_modules/@expo-google-fonts/inter/700Bold/Inter_700Bold.ttf')
STAGE = (390, 844)
# What reaches the stage's sides is rendered this many points wider on each, for a screen wider than the stage.
BLEED = 40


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


def load_plates(on_near, on_far, start, inked=True):
    for o in plates:
        bpy.data.objects.remove(o)
    plates.clear()
    for end, weights in ((near, on_near), (far, on_far)):
        x = IRON['shoulder'] + start
        for weight in weights:
            p = IRON['plates'][weight if isinstance(weight, str) else f'{weight:g}']
            plate = lathe('plate', p['outline'], 192, FINISH['plate' if p['steel'] else 'rubber'], end)
            plate.location.x = x
            plates.append(plate)
            x += p['w'] + 0.0008
            if not inked:
                continue
            text = bpy.data.curves.new('ink', 'FONT')
            text.body, text.font, text.size = p.get('label') or f'{weight:g}', font, p['size'] * 1.36
            text.align_x, text.extrude = 'CENTER', 0.0006
            text.materials.append(FINISH['dark ink' if p['steel'] else 'ink'])
            ink = link(bpy.data.objects.new('ink', text))
            ink.parent = end
            ink.location = (plate.location.x + p['w'] - p['dish'] + 0.0002, 0, p['at'] - p['size'] / 2)
            ink.rotation_euler = (math.pi / 2, 0, math.pi / 2)
            plates.append(ink)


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
    c, (wide, tall) = DATA['cameras'][scene['cam']], scene.get('stage', STAGE)
    width = wide + (2 * BLEED if scene.get('wide') else 0)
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
    s.render.resolution_x, s.render.resolution_y = width * 2, tall * 2


def render(scene):
    began, pose, mask = time.time(), POSES['poses'][scene['pose']], scene.get('who')
    hide, unseen = set(scene.get('hide', [])), set(scene.get('unseen', []))

    # The lifter, and which of their muscles work. As a matte they aren't there, and cut out of what's behind them.
    for name, basis in zip(bones, pose['basis']):
        rig.pose.bones[name].matrix_basis = matrix(basis)
    rig.rotation_euler = (0, 0, math.radians(scene.get('turn', 0)))
    body.is_holdout = scene.get('matte', False)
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
    load_plates(scene.get('plates', []), scene.get('far', []), scene.get('start', 0), scene.get('inked', True))
    for o in plates:
        o.visible_camera = 'plates' not in unseen
    shaft.hide_render, shaft.visible_camera = 'bar' in hide, not unseen & {'bar', 'shaft'}
    for end, kind, o in fittings:
        side = 'near' if end is near else 'far'
        o.hide_render = bool(hide & {'bar', f'{side}End', f'{side}{kind.capitalize()}'})
        o.visible_camera = not unseen & {'bar', f'{side}End', f'{side}{kind.capitalize()}'}
    for m in (KNURL, FINISH['steel']):
        heat = scene.get('heat') if not mask and (m is KNURL or not scene.get('shaftOnly')) else None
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

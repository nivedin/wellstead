"""Renders Today's close-ups: one part of the body, near, its muscles drawn in lines of light that run the way they pull.

    Blender -b --factory-startup --python scripts/one/close.py -- <muscles.glb> <out dir> <set> [picture...]

The sets are scenes.json's `close` and `close-day`, one a run. Each picture is named after the file `close-export.py`
makes of it: `-0` without a muscle lit, `-1` with all of them, and where each is in `mask`. The lifter is `lifter.py`'s.
"""
import math
import os
import sys
import time

import bmesh
import bpy
import numpy as np
from mathutils import Matrix, Vector
from mathutils.bvhtree import BVHTree

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from lifter import DATA, LOOK, ONLY, OUT, POSES, THE_SET, body, bsdf, linear, material, matrix, names, rig, rig_defs  # noqa: E402

LINES = LOOK['lines']
# How far the body's gaps are closed, by height: least between the legs, which are two, and most at the armpits.
CLOSE = [(0.82, 0.016), (0.9, 0.026), (1.18, 0.026), (1.26, 0.036)]
# Openings too wide for that are filled, where they are and how large, on either side: the armpit, the top of the belly's
# side, the hip's joint, between the legs and the back of the knee.
PADS = [
    ((0.165, 0.06, 1.31), (0.026, 0.028, 0.045)),
    ((0.134, 0.0, 1.251), (0.02, 0.027, 0.026)),
    ((0.124, 0.027, 0.883), (0.024, 0.036, 0.046)),
    ((0.018, 0.048, 0.853), (0.034, 0.03, 0.02)),
    ((0.148, 0.012, 0.475), (0.02, 0.032, 0.045)),
]
# Where an arm's held out there's a fold, so deep, that the chest and the shoulder run on into, and one more opening there.
FOLDED = {'hips': (0.045, ((0.148, 0.016, 1.352), (0.018, 0.02, 0.018)))}
BONES = [b['name'] for b in rig_defs.bones()]
for bone in rig.pose.bones:
    bone.rotation_mode = 'QUATERNION'
body.hide_render = True


def link(o):
    bpy.context.scene.collection.objects.link(o)
    return o


# ---- which way a muscle runs

def joined(mesh):
    """The two points of each edge."""
    ends = np.empty(len(mesh.edges) * 2, int)
    mesh.edges.foreach_get('vertices', ends)
    return ends.reshape(-1, 2)


def pieces(count, joins):
    """The points of each piece that hangs together by these edges."""
    parent = list(range(count))

    def find(a):
        while parent[a] != a:
            parent[a] = parent[parent[a]]
            a = parent[a]
        return a

    for a, b in joins:
        x, y = find(a), find(b)
        if x != y:
            parent[x] = y
    roots = np.array([find(i) for i in range(len(parent))])
    return [np.where(roots == r)[0] for r in np.unique(roots)]


def round_it(q, spread, inward):
    """How far round a round muscle each point is, in metres along its edge from the side that's seen, and how near its middle."""
    a, b = np.sqrt(spread[1]) * 1.414, np.sqrt(spread[0]) * 1.414
    seam = np.arctan2(inward[2] / b, inward[1] / a) + np.pi
    turn = np.linspace(-np.pi, np.pi, 721)
    step = np.hypot(a * np.sin(turn + seam), b * np.cos(turn + seam))
    along = np.concatenate([[0], np.cumsum((step[1:] + step[:-1]) / 2 * np.diff(turn))])
    angle = (np.arctan2(q[:, 2] / b, q[:, 1] / a) - seam + 3 * np.pi) % (2 * np.pi) - np.pi
    return np.interp(angle, turn, along - along[360]), np.hypot(q[:, 1] / a, q[:, 2] / b), angle


def run(mesh):
    """Writes on each point where it lies along its muscle and across it, for lines to follow, and where they go out."""
    count = len(mesh.vertices)
    at, normal = np.empty(count * 3), np.empty(count * 3)
    mesh.vertices.foreach_get('co', at)
    mesh.vertices.foreach_get('normal', normal)
    at, normal = at.reshape(-1, 3), normal.reshape(-1, 3)
    fibre, ends = np.zeros((count, 3)), np.zeros(count)
    middle = at.mean(0) * (1, 1, 0)
    for piece in pieces(count, joined(mesh)):
        if len(piece) < 20:
            continue
        own = at[piece] - at[piece].mean(0)
        spread, ways = np.linalg.eigh(own.T @ own)
        # Along it, across it, and through it.
        ways = ways[:, ::-1]
        q = own @ ways
        across = q[:, 1]
        if spread[0] > 0.16 * spread[1] and spread[2] > 1.25 * spread[1]:
            # A round muscle's lines go down it like a melon's, with the seam where nobody sees it.
            across, near, angle = round_it(q, spread / len(piece), ways.T @ (middle - at[piece].mean(0) * (1, 1, 0)))
            far = np.abs(q[:, 0] - (q[:, 0].max() + q[:, 0].min()) / 2) / max(1e-6, np.ptp(q[:, 0]) / 2)
            # They go out where they'd run together: at its ends, near its own middle, and at the seam.
            ends[piece] = (
                np.clip((0.97 - far) / 0.22, 0, 1)
                * np.clip((near / np.median(near) - 0.42) / 0.3, 0, 1)
                * np.clip((np.pi - np.abs(angle) - 0.22) / 0.3, 0, 1)
            )
        else:
            # A flat one's lie side by side, but not down its edge.
            ends[piece] = np.clip((0.95 - np.abs(normal[piece] @ ways[:, 1])) / 0.16, 0, 1)
        fibre[piece] = np.stack([q[:, 0] * 9 + piece[0] % 97, across * 330, q[:, 2] * 330], 1)
    mesh.attributes.new('fibre', 'FLOAT_VECTOR', 'POINT').data.foreach_set('vector', fibre.ravel())
    mesh.attributes.new('ends', 'FLOAT', 'POINT').data.foreach_set('value', ends)


# ---- what it's made of

class Nodes:
    """A material's nodes, by a word each."""

    def __init__(self, m):
        self.tree, self.shader = m.node_tree, bsdf(m)

    def add(self, kind, **values):
        n = self.tree.nodes.new('ShaderNode' + kind)
        for k, v in values.items():
            setattr(n, k, v)
        return n

    def link(self, a, b):
        self.tree.links.new(a, b)

    def math(self, how, a, b, c=None, clamp=False):
        n = self.add('Math', operation=how, use_clamp=clamp)
        for socket, value in zip(n.inputs, (a, b, c)):
            if value is None:
                continue
            if isinstance(value, (int, float)):
                socket.default_value = value
            else:
                self.link(value, socket)
        return n.outputs[0]

    def between(self, value, low, high, to=(0, 1), smooth=False):
        n = self.add('MapRange')
        n.interpolation_type = 'SMOOTHSTEP' if smooth else 'LINEAR'
        for name, v in (('From Min', low), ('From Max', high), ('To Min', to[0]), ('To Max', to[1])):
            n.inputs[name].default_value = v
        self.link(value, n.inputs['Value'])
        return n.outputs['Result']


def grained(m, strength):
    """Its fibres, as fine relief."""
    n = Nodes(m)
    where, noise, bump = n.add('Attribute', attribute_name='fibre'), n.add('TexNoise'), n.add('Bump')
    noise.inputs['Scale'].default_value, noise.inputs['Detail'].default_value, noise.inputs['Roughness'].default_value = 1, 3, 0.55
    bump.inputs['Strength'].default_value, bump.inputs['Distance'].default_value = strength, 0.0012
    n.link(where.outputs['Vector'], noise.inputs['Vector'])
    n.link(noise.outputs[0], bump.inputs['Height'])
    n.link(bump.outputs['Normal'], n.shader.inputs['Normal'])
    return m


def lined(often):
    """A muscle at work: lines down it, `often` how close, of light by night and of ink by day."""
    m = grained(material(f'Lined {often}', linear(LINES['base']), LINES['rough'], 0, LINES['coat'], 0.5), LINES['grain'])
    n = Nodes(m)
    where, parts, wander, uneven, ends = (n.add(k) for k in ('Attribute', 'SeparateXYZ', 'TexNoise', 'TexNoise', 'Attribute'))
    where.attribute_name, ends.attribute_name = 'fibre', 'ends'
    n.link(where.outputs['Vector'], parts.inputs[0])
    wander.inputs['Scale'].default_value = 0.09
    uneven.inputs['Scale'].default_value, uneven.inputs['Detail'].default_value = 0.55, 2
    for noise in (wander, uneven):
        n.link(where.outputs['Vector'], noise.inputs['Vector'])
    wave = n.math('SINE', n.math('MULTIPLY', n.math('MULTIPLY_ADD', wander.outputs[0], 3.0, parts.outputs['Y']), 2 * math.pi * often), None)
    # Along each it's brighter and fainter, as a wire is that's just alight.
    line = n.math('MULTIPLY', n.between(wave, LINES['thin'], 1, smooth=True), n.math('MULTIPLY', ends.outputs['Fac'], n.between(uneven.outputs[0], 0.35, 0.65, (0.25, 1.2))))
    if 'ink' in LINES:
        mix = n.add('Mix', data_type='RGBA')
        mix.inputs[6].default_value, mix.inputs[7].default_value = (*linear(LINES['paper']), 1), (*linear(LINES['ink']), 1)
        n.link(n.math('MULTIPLY_ADD', line, LINES['k'], LINES['floor'], clamp=True), mix.inputs['Factor'])
        n.link(mix.outputs[2], n.shader.inputs['Base Color'])
        return m
    face, ramp = n.add('LayerWeight'), n.add('ValToRGB')
    face.inputs['Blend'].default_value = 0.35
    stops = ramp.color_ramp.elements
    stops[0].position, stops[0].color = 0, (*linear(LINES['core']), 1)
    stops[1].position, stops[1].color = 1, (*linear(LINES['edge']), 1)
    stops.new(0.45).color = (*linear(LINES['body']), 1)
    n.link(face.outputs['Facing'], ramp.inputs['Fac'])
    n.link(ramp.outputs['Color'], n.shader.inputs['Emission Color'])
    n.link(n.math('MULTIPLY_ADD', line, LINES['k'], LINES['floor']), n.shader.inputs['Emission Strength'])
    return m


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


SKIN = grained(material('Skin', linear(LOOK['clay']), LOOK['rough'], 0, 0, 0.4), LOOK['grain'])
UNDER = material('Under', linear(LOOK['under']), LOOK['underRough'], 0, 0, 0.35)
WHOSE = [flat(f'whose{i}', c) for i, c in enumerate(((1, 0, 0), (0, 1, 0), (0, 0, 1)))]
NOBODYS = flat('nobodys', (0, 0, 0))
lines = {}


# ---- the lifter

lifters = {}


def standing(pose):
    """The lifter as they stand, and what's between and under their muscles. They're made once: it takes most of a picture's time."""
    if pose not in lifters:
        for name, basis in zip(BONES, POSES['poses'][pose]['basis']):
            rig.pose.bones[name].matrix_basis = matrix(basis)
        bpy.context.view_layer.update()
        graph = bpy.context.evaluated_depsgraph_get()
        mesh = bpy.data.meshes.new_from_object(body.evaluated_get(graph), depsgraph=graph)
        o = link(bpy.data.objects.new('lifter', mesh))
        run(mesh)
        o.cycles.shadow_terminator_offset, o.cycles.shadow_terminator_geometry_offset = 0.1, 0.2
        lifters[pose] = o, under(mesh, *FOLDED.get(pose, (0, None)))
    for each, pair in lifters.items():
        for o in pair:
            o.hide_render = each != pose
    return lifters[pose]


def lifter(scene):
    """The lifter, their muscles unlit, lit, or each its own flat colour."""
    o, gaps = standing(scene['pose'])
    mesh, who, often = o.data, scene.get('who'), scene.get('often', LINES['often'])
    if often not in lines:
        lines[often] = lined(often)
    for i, n in enumerate(names):
        muscle = n.startswith('g') and n[1:].isdigit()
        if who:
            mesh.materials[i] = WHOSE[who.index(int(n[1:]))] if muscle and int(n[1:]) in who else NOBODYS
        else:
            mesh.materials[i] = lines[often] if muscle and scene.get('lit') == 'all' else SKIN
    gaps.data.materials[0] = NOBODYS if who else UNDER


def made_up(o):
    """Makes what an object's modifiers come to its own mesh: where its points are, and which way each faces."""
    bpy.context.view_layer.update()
    mesh = bpy.data.meshes.new_from_object(o.evaluated_get(bpy.context.evaluated_depsgraph_get()))
    o.modifiers.clear()
    o.data = mesh
    at, normal = np.empty(len(mesh.vertices) * 3), np.empty(len(mesh.vertices) * 3)
    mesh.vertices.foreach_get('co', at)
    mesh.vertices.foreach_get('normal', normal)
    return at.reshape(-1, 3), normal.reshape(-1, 3)


def put(o, at):
    o.data.vertices.foreach_set('co', at.ravel())
    o.data.update()


def tight(mesh, at, lowered, held, reach=8):
    """Its points where those that are held have been lowered, and those round them, up to so many away, are tight between."""
    joins = joined(mesh)
    # A few on their own would only pinch it.
    held = held.copy()
    for piece in pieces(len(at), joins[held[joins].all(1)]):
        held[piece] &= len(piece) >= 120
    (a, b), near = joins.T, held.copy()
    for _ in range(reach):
        wider = near.copy()
        wider[b[near[a]]] = wider[a[near[b]]] = True
        near = wider
    at = np.where(held[:, None], lowered, at)
    free, many = near & ~held, np.bincount(joins.ravel(), minlength=len(at))[:, None]
    for _ in range(200):
        middle = np.stack([np.bincount(a, at[b, k], len(at)) + np.bincount(b, at[a, k], len(at)) for k in range(3)], 1) / many
        at[free] = middle[free]
    return at


def under(mesh, fold, opening):
    """The body closed up: its gaps bridged and filled, and drawn in a little under the muscles."""
    whole, pads = mesh.copy(), bmesh.new()
    pads.from_mesh(mesh)
    for (x, y, z), size in [*PADS, opening] if opening else PADS:
        for side in (-x, x):
            where = Matrix.Translation((side, y, z)) @ Matrix.Diagonal((*size, 1))
            bmesh.ops.create_uvsphere(pads, u_segments=24, v_segments=16, radius=1, matrix=where)
    pads.to_mesh(whole)
    pads.free()
    o = link(bpy.data.objects.new('under', whole))
    for way in (1, -1):
        remesh = o.modifiers.new('even', 'REMESH')
        remesh.mode, remesh.voxel_size, remesh.use_smooth_shade = 'VOXEL', 0.005, True
        at, normal = made_up(o)
        # Out as far as half the widest gap it bridges there, and back in a little further.
        by = np.interp(at[:, 2], *zip(*CLOSE)) + (LOOK['sink'] if way < 0 else 0)
        put(o, at + way * by[:, None] * normal)
    soft = o.modifiers.new('soft', 'SMOOTH')
    soft.factor, soft.iterations = 0.5, 16
    at, normal = made_up(o)
    # Bridged, the fold would lie over the ends of these two: there it goes under them, and is tight between.
    ends = {names.index('g01'), names.index('g03')}
    tree = BVHTree.FromPolygons([v.co for v in mesh.vertices], [p.vertices for p in mesh.polygons if p.material_index in ends])
    low, lowered = np.zeros(len(at), bool), at.copy()
    for i in np.where(at[:, 2] > 1.2)[0]:
        out = Vector(normal[i])
        hit, facing, _, _ = tree.ray_cast(Vector(at[i]), -out, fold)
        if hit and facing.dot(out) > 0.2:
            lowered[i], low[i] = hit - out * 0.004, True
    put(o, tight(o.data, at, lowered, low))
    o.data.materials.clear()
    o.data.materials.append(UNDER)
    # The meshes on the way to it are large, and would stay.
    for mesh in [m for m in bpy.data.meshes if m.users == 0]:
        bpy.data.meshes.remove(mesh)
    return o


# ---- the room

s = bpy.context.scene
s.render.engine = 'CYCLES'
prefs = bpy.context.preferences.addons['cycles'].preferences
prefs.compute_device_type = 'METAL'
prefs.get_devices()
for device in prefs.devices:
    device.use = device.type != 'CPU'
s.cycles.device, s.cycles.use_denoising = 'GPU', True
s.render.film_transparent, s.view_settings.look = True, 'None'
s.world = bpy.data.worlds.new('world')
s.world.use_nodes = True
sky = s.world.node_tree.nodes['Background']
sky.inputs['Color'].default_value = (*linear('#F6F7FC'), 1)
camera = link(bpy.data.objects.new('camera', bpy.data.cameras.new('camera')))
s.camera = camera
camera.data.sensor_fit, camera.data.clip_start = 'VERTICAL', 0.02


shining = []


def shine(d):
    o = link(bpy.data.objects.new('light', bpy.data.lights.new('light', 'AREA')))
    shining.append(o)
    o.data.shape, o.data.energy, o.data.color = 'RECTANGLE', d['e'], linear(d.get('c', '#FFFFFF'))
    (o.data.size, o.data.size_y), o.data.spread = d['size'], math.radians(d['spread'])
    o.location, o.visible_camera = d['at'], False
    o.rotation_euler = (Vector(d['aim']) - Vector(d['at'])).to_track_quat('-Z', 'Y').to_euler()


def aim(c, stage):
    """The camera `D` metres off what it's on, which lands at `x`, `y` of the picture at `S` points a metre."""
    wide, tall = stage
    up, yaw, on = math.radians(c['up']), math.radians(c['yaw']), Vector(c['on'])
    away = Vector((math.sin(yaw) * math.cos(up), -math.cos(yaw) * math.cos(up), math.sin(up)))
    camera.location, camera.data.angle_y = on + away * c['D'], 2 * math.atan(tall / 2 / (c['S'] * c['D']))
    camera.rotation_euler = (-away).to_track_quat('-Z', 'Y').to_euler()
    camera.data.shift_x, camera.data.shift_y = (wide / 2 - c['x']) / tall, (c['y'] - tall / 2) / tall
    camera.data.dof.use_dof = True
    camera.data.dof.focus_distance, camera.data.dof.aperture_fstop = c['D'], c['stop']


# Less of a muscle than this, in the map's own pixels, is only a scrap that shows through a gap.
SCRAP = 240


def tidy(path):
    """Takes the scraps out of a map of the muscles, so they're never lit."""
    image = bpy.data.images.load(path)
    image.colorspace_settings.name = 'Non-Color'
    wide, tall = image.size
    dots = np.empty(wide * tall * 4, np.float32)
    image.pixels.foreach_get(dots)
    for muscle in range(3):
        on = (dots[muscle::4] > 0.02).reshape(tall, wide)
        number = np.cumsum(on).reshape(tall, wide) - 1
        beside = [(on[a] & on[b], number[a], number[b]) for a, b in ((np.s_[:, 1:], np.s_[:, :-1]), (np.s_[1:], np.s_[:-1]))]
        joins = np.concatenate([np.stack([x[both], y[both]], -1) for both, x, y in beside])
        for piece in pieces(on.sum(), joins):
            if len(piece) < SCRAP:
                dots[np.flatnonzero(on)[piece] * 4 + muscle] = 0
    image.pixels.foreach_set(dots)
    image.save()
    bpy.data.images.remove(image)


def render(scene):
    began, who = time.time(), scene.get('who')
    for o in shining:
        bpy.data.objects.remove(o)
    shining.clear()
    lifter(scene)
    for d in () if who else DATA['lights'][scene['lights']].values():
        shine(d)
    sky.inputs['Strength'].default_value = 0 if who else scene.get('sky', 0)
    s.view_settings.view_transform = 'Raw' if who else 'Khronos PBR Neutral'
    s.cycles.max_bounces, s.cycles.samples = (0, 32) if who else (6, scene.get('samples', 64))
    aim(DATA['cameras'][scene['cam']], scene['stage'])
    s.render.resolution_x, s.render.resolution_y = (round(v * scene['fine']) for v in scene['stage'])
    s.render.filepath = os.path.abspath(os.path.join(OUT, scene['name'] + '.png'))
    os.makedirs(os.path.dirname(s.render.filepath), exist_ok=True)
    bpy.ops.render.render(write_still=True)
    if who:
        tidy(s.render.filepath)
    print(f'DONE {scene["name"]} {time.time() - began:.1f} s', flush=True)


for scene in THE_SET['scenes']:
    if not ONLY or scene['name'] in ONLY:
        render({**THE_SET['every'], **scene})

"""The iron of One at a Time's pictures: a bar and its plates, lathed from the outlines the app itself draws them by, in
`src/lib/one/iron-shapes.json`, in one set's finishes. `render.py` and `welcome.py` load it and take its picture.
"""
import math
import os

import bmesh
import bpy

from lifter import APP, IRON, LOOK, bsdf, linear, material, rig_defs

FONT = os.path.join(APP, 'node_modules/@expo-google-fonts/inter/700Bold/Inter_700Bold.ttf')

FINISH = {
    'frame': material('Frame', linear(LOOK['frame']), LOOK.get('frameRough', 0.38), 0.55),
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

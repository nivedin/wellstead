"""Draws a clip as the app solves it, for a look while writing one.

    npx tsx scripts/body-motion.ts <clip> [poses] > frames.json
    Blender -b --factory-startup --python scripts/body-rig/preview.py -- <muscles.glb> frames.json <out dir>

Renders one image per pose into the folder. VIEW picks the camera (a view id of the clip); APP=1 draws
through the app's own camera for that view, framing and all, on a 428 × 400 point How-To; CLOSE=hand.L
looks closely at one bone instead.
"""
import json
import math
import os
import sys

import bpy
from mathutils import Matrix, Vector

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import rig as rig_defs  # noqa: E402
from common import material  # noqa: E402


def matrix(elements):
    """A three.js matrix, column-major, as Blender's."""
    return Matrix([elements[0:4], elements[4:8], elements[8:12], elements[12:16]]).transposed()


def lathe_mesh(part):
    """A lathe part's outline turned round X, as the app builds it."""
    import bmesh
    mesh = bpy.data.meshes.new('lathe')
    bm = bmesh.new()
    n = part['sides']
    outline = part['outline'] + ([part['outline'][0]] if part.get('closed') else [])
    rings = [[bm.verts.new((x, r * math.cos(2 * math.pi * i / n), r * math.sin(2 * math.pi * i / n))) for i in range(n)] for x, r in outline]
    for a, b in zip(rings, rings[1:]):
        for i in range(n):
            quad = (a[i], a[(i + 1) % n], b[(i + 1) % n], b[i])
            if len({v.co.to_tuple(6) for v in quad}) >= 3:
                try:
                    bm.faces.new(quad)
                except ValueError:
                    pass
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-6)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(mesh)
    bm.free()
    o = bpy.data.objects.new('lathe', mesh)
    bpy.context.collection.objects.link(o)
    return o


def build_prop(shapes, mats, place, movers=None):
    """A piece's parts; with `movers`, each moving part goes under that kind's empty, which `place` sits under."""
    parts = []
    for part in shapes:
        at = Matrix.Translation(part['at'])
        if part.get('turn'):
            from mathutils import Euler
            at = at @ Euler([math.radians(v) for v in part['turn']], 'XYZ').to_matrix().to_4x4()
        if part['kind'] == 'lathe':
            o = lathe_mesh(part)
        elif part['kind'] == 'cylinder':
            r, length = part['size']
            bpy.ops.mesh.primitive_cylinder_add(radius=r, depth=length, vertices=part['sides'])
            at = at @ Matrix.Rotation(math.pi / 2, 4, 'Y')
            o = bpy.context.object
        else:
            bpy.ops.mesh.primitive_cube_add(size=1)
            o = bpy.context.object
            if part.get('round'):
                o.scale = part['size']
                bpy.ops.object.transform_apply(scale=True)
                bevel = o.modifiers.new('round', 'BEVEL')
                bevel.width, bevel.segments = part['round'], 3
            else:
                at = at @ Matrix.Diagonal((*part['size'], 1))
        o.data.materials.append(mats[part['material']])
        if movers is not None and part.get('moves'):
            o.parent = movers[part['moves']]
            o.matrix_parent_inverse = Matrix()
            o.matrix_basis = at
        else:
            o.matrix_world = place @ at
        parts.append(o)
    return parts


def line(a, b, r, mat):
    """A cable from a to b."""
    a, b = Vector(a), Vector(b)
    bpy.ops.mesh.primitive_cylinder_add(radius=r, depth=max((b - a).length, 1e-4), vertices=10, location=(a + b) / 2)
    o = bpy.context.object
    o.rotation_euler = (b - a).to_track_quat('Z', 'Y').to_euler()
    o.data.materials.append(mat)
    return o


def main():
    args = sys.argv[sys.argv.index('--') + 1:]
    glb, frames, out_dir = args[0], args[1], args[2]
    data = json.load(open(frames))
    body, rig = rig_defs.build(glb)

    # The rig here and the app's must agree, or a pose would mean something else.
    drift = max(max(abs(a - b) for a, b in zip(sum(map(list, matrix(r)), []), sum(map(list, rig.data.bones[bone['name']].matrix_local), [])))
                for r, bone in zip(data['rest'], rig_defs.bones()))
    print(f'REST frames differ by {drift:.6f}')

    mats = {k: material(k, c, use_vcol=False) for k, c in data['colors'].items()}
    for k, c in data['colors'].items():
        mats[k].diffuse_color = (*c, 1)
    machines = []
    for n, fixed in enumerate(data['fixed']):
        movers = {m: rig_defs.empty(f'{m}{n}', (0, 0, 0)) for m in ('stack', 'arm')}
        build_prop(data['props'][fixed['prop']], mats, matrix(fixed['matrix']), movers)
        machines.append((movers, matrix(fixed['matrix']), Vector(fixed['pivot'])))
    feet = None
    if data.get('feetProp'):
        feet = rig_defs.empty('feet', (0, 0, 0))
        for o in build_prop(data['props'][data['feetProp']], mats, Matrix()):
            o.parent = feet
    holders = []
    for name in data['heldProps']:
        holder = rig_defs.empty(name, (0, 0, 0))
        for o in build_prop(data['props'][name], mats, Matrix()):
            o.parent = holder
        holders.append(holder)

    s = bpy.context.scene
    s.render.engine = 'BLENDER_WORKBENCH'
    s.display.shading.light = 'STUDIO'
    s.display.shading.color_type = 'MATERIAL'
    s.display.shading.show_shadows = True
    s.render.resolution_x = s.render.resolution_y = 560
    view = os.environ.get('VIEW', data['views'][0]['id'])
    direction = Vector(next(v['dir'] for v in data['views'] if v['id'] == view)).normalized()
    centre, radius = Vector(data['centre']), data['radius'] + 0.05
    cam = bpy.data.cameras.new('cam'); cam.lens = 50
    cam_obj = bpy.data.objects.new('cam', cam); s.collection.objects.link(cam_obj); s.camera = cam_obj

    names = [b['name'] for b in rig_defs.bones()]
    for pb in rig.pose.bones:
        pb.rotation_mode = 'QUATERNION'
    os.makedirs(out_dir, exist_ok=True)
    worst = 0
    for i, pose in enumerate(data['poses']):
        for name, basis in zip(names, pose['basis']):
            rig.pose.bones[name].matrix_basis = matrix(basis)
        for holder, m in zip(holders, pose['held']):
            holder.matrix_world = matrix(m)
        if feet is not None and pose.get('feet'):
            feet.matrix_world = matrix(pose['feet'])
        for (movers, place, pivot), lift, turn in zip(machines, pose['lifts'], pose['turns']):
            movers['stack'].matrix_world = place @ Matrix.Translation((0, 0, lift))
            movers['arm'].matrix_world = place @ Matrix.Translation(pivot) @ Matrix.Rotation(turn, 4, 'X') @ Matrix.Translation(-pivot)
        for o in [o for o in bpy.data.objects if o.name.startswith('cableLine')]:
            bpy.data.objects.remove(o)
        for c in pose.get('cables', []):
            line(c['from'], c['to'], c['r'], mats['pad' if c['r'] > 0.005 else 'steel']).name = 'cableLine'
        bpy.context.view_layer.update()
        for name, posed in zip(names, pose['posed']):
            got = rig.pose.bones[name].matrix
            worst = max(worst, max(abs(a - b) for a, b in zip(sum(map(list, got), []), sum(map(list, matrix(posed)), []))))
        if os.environ.get('APP'):
            # Exactly the app's camera for this view: its lens, its picture's shape, its shift above the controls.
            app = data['app']
            s.render.resolution_x, s.render.resolution_y = app['width'] * 2, app['height'] * 2
            cam.sensor_fit = 'VERTICAL'
            cam.angle_y = math.radians(app['fov'])
            cam.shift_y = -app['shift'] * app['height'] / max(app['width'], app['height'])
            cam_obj.location = Vector(app['cameras'][view]['eye'])
            look = Vector(app['cameras'][view]['target'])
        elif os.environ.get('CLOSE'):
            look, reach = rig.pose.bones[os.environ['CLOSE']].tail, 0.14
            cam_obj.location = look + direction * reach / math.tan(math.radians(20))
        else:
            look, reach = centre, radius
            cam_obj.location = look + direction * reach / math.tan(math.radians(20))
        cam_obj.rotation_euler = (look - cam_obj.location).to_track_quat('-Z', 'Y').to_euler()
        s.render.filepath = os.path.join(out_dir, f"{data['clip']}-{view}-{i:02d}.png")
        bpy.ops.render.render(write_still=True)
    print(f'POSED frames differ by {worst:.6f}; hands and feet short by up to {max(p["miss"] for p in data["poses"]) * 100:.1f} cm')


main()

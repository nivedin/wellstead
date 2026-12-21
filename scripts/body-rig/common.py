import bpy, math
from mathutils import Vector

MUSCLE_GREY = (0.40, 0.40, 0.42)
ACCENT = (0.33, 0.012, 0.045)  # burgundy #9B1B3C in linear

def load(glb):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=glb)
    return [o for o in bpy.context.scene.objects if o.type == 'MESH']

def material(name, color, rough=0.55, use_vcol=True, alpha=1.0):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    bsdf = nt.nodes['Principled BSDF']
    bsdf.inputs['Base Color'].default_value = (*color, 1)
    bsdf.inputs['Roughness'].default_value = rough
    if use_vcol:
        attr = nt.nodes.new('ShaderNodeVertexColor')
        mix = nt.nodes.new('ShaderNodeMix'); mix.data_type = 'RGBA'; mix.blend_type = 'MULTIPLY'
        mix.inputs['Factor'].default_value = 1.0
        mix.inputs[6].default_value = (*color, 1)
        nt.links.new(attr.outputs['Color'], mix.inputs[7])
        nt.links.new(mix.outputs[2], bsdf.inputs['Base Color'])
    if alpha < 1:
        bsdf.inputs['Alpha'].default_value = alpha
    return m

def paint(meshes, hot=(), color_hot=ACCENT):
    grey = material('muscle', MUSCLE_GREY)
    accent = material('accent', color_hot, rough=0.45)
    ctx = material('context', (0.78, 0.77, 0.75))
    skin = material('skin', (0.8, 0.8, 0.8), alpha=0.25)
    for o in meshes:
        n = o.name
        m = accent if any(n.startswith(h) for h in hot) else ctx if n.startswith(('body_context', 'context_bone', 'context_tendon')) else skin if n.startswith('context_skin') else grey
        o.data.materials.clear()
        o.data.materials.append(m)

def studio(res=(900, 1100), transparent=True):
    s = bpy.context.scene
    s.render.engine = 'BLENDER_EEVEE'
    s.render.resolution_x, s.render.resolution_y = res
    s.render.film_transparent = transparent
    s.view_settings.view_transform = 'AgX'
    world = bpy.data.worlds.new('w'); s.world = world; world.use_nodes = True
    world.node_tree.nodes['Background'].inputs['Strength'].default_value = 0.6
    world.node_tree.nodes['Background'].inputs['Color'].default_value = (0.9, 0.9, 0.92, 1)
    for name, loc, energy, size in (('key', (2.5, -3.5, 3.0), 900, 3.0), ('fill', (-3.0, -2.0, 1.0), 300, 4.0), ('rim', (0.0, 3.5, 2.5), 600, 2.0)):
        L = bpy.data.lights.new(name, 'AREA'); L.energy = energy; L.size = size
        ob = bpy.data.objects.new(name, L); s.collection.objects.link(ob); ob.location = loc
        ob.rotation_euler = (Vector((0, 0, 0.2)) - Vector(loc)).to_track_quat('-Z', 'Y').to_euler()

def camera(loc, target, lens=50, ortho=None):
    s = bpy.context.scene
    cam = bpy.data.cameras.new('cam'); cam.lens = lens
    if ortho:
        cam.type = 'ORTHO'; cam.ortho_scale = ortho
    ob = bpy.data.objects.new('cam', cam); s.collection.objects.link(ob); s.camera = ob
    ob.location = loc
    ob.rotation_euler = (Vector(target) - Vector(loc)).to_track_quat('-Z', 'Y').to_euler()
    return ob

def render(path):
    bpy.context.scene.render.filepath = path
    bpy.ops.render.render(write_still=True)

def cycles(res=(1200, 900), samples=96, target=(0, 0.3, 0.6)):
    import os; samples = int(os.environ.get('SAMPLES', samples)); res = tuple(int(v) for v in os.environ.get('RES', f'{res[0]}x{res[1]}').split('x'))
    s = bpy.context.scene
    s.render.engine = 'CYCLES'
    prefs = bpy.context.preferences.addons['cycles'].preferences
    prefs.compute_device_type = 'METAL'
    prefs.get_devices()
    for dev in prefs.devices:
        dev.use = True
    s.cycles.device = 'GPU'
    s.cycles.samples = samples
    s.cycles.use_denoising = True
    s.render.resolution_x, s.render.resolution_y = res
    s.render.film_transparent = True
    s.view_settings.view_transform = 'Standard'
    s.view_settings.look = 'None'
    world = bpy.data.worlds.new('w'); s.world = world; world.use_nodes = True
    bg = world.node_tree.nodes['Background']; bg.inputs['Strength'].default_value = 0.22; bg.inputs['Color'].default_value = (0.85, 0.86, 0.9, 1)
    for name, loc, energy, size in (('key', (2.2, -2.6, 3.2), 210, 2.5), ('fill', (-2.6, -1.2, 1.4), 60, 3.5), ('rim', (-0.6, 3.2, 2.6), 170, 2.0)):
        L = bpy.data.lights.new(name, 'AREA'); L.energy = energy; L.size = size
        ob = bpy.data.objects.new(name, L); s.collection.objects.link(ob); ob.location = loc
        ob.rotation_euler = (Vector(target) - Vector(loc)).to_track_quat('-Z', 'Y').to_euler()

def shadow_floor(size=20):
    bpy.ops.mesh.primitive_plane_add(size=size, location=(0, 0, 0))
    f = bpy.context.object; f.is_shadow_catcher = True
    return f

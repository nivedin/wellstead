"""Our body, rigged in Blender from `assets/body/rig.json`, for previews of the clips the app solves.

Positions are Blender's (Z up, the body facing -Y), in the muscle model's own space. Each bone's roll puts
its local Z where the file's `z` says, as the app's solver has it, so a pose means the same in both.
`build-body-model.mjs` weighs the app's mesh by the same bones and rules.
"""
import json
import os

import bpy
import numpy as np

RIG = json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', 'assets', 'body', 'rig.json')))
RADIUS, SIGMA, DEFAULT_SIGMA = RIG['radius'], RIG['sigma'], RIG['defaultSigma']
RULES = [(tuple(prefixes), tuple(names)) for prefixes, names in RIG['rules']]
ALL = tuple(RIG['all'])


def bones():
    """Every bone in the order the app numbers them."""
    return RIG['bones']


def allowed(name):
    for prefixes, names in RULES:
        if name.startswith(prefixes):
            return names
    return ALL

def skeleton(rig):
    """Builds the bones, each rolled so its local Z points where the rig file says."""
    bpy.context.view_layer.objects.active = rig
    bpy.ops.object.mode_set(mode='EDIT')
    edit = rig.data.edit_bones
    for b in bones():
        e = edit.new(b['name']); e.head = b['head']; e.tail = b['tail']
        if b['parent']:
            e.parent = edit[b['parent']]; e.use_connect = b['connect']
    for b in bones():
        edit[b['name']].align_roll(b['z'])
    segs = {e.name: (np.array(e.head), np.array(e.tail)) for e in edit}
    bpy.ops.object.mode_set(mode='OBJECT')
    return segs


def weigh(o, segs):
    """Vertex groups for one region: distance from each allowed bone's surface, Gaussian falloff, best three."""
    co = np.array([o.matrix_world @ v.co for v in o.data.vertices])
    names = list(segs)
    side = np.where(co[:, 0] >= 0, 'L', 'R')
    base = [n.split('.')[0] for n in names]
    ok = allowed(o.name)
    d = np.full((len(co), len(names)), np.inf)
    sigma = np.array([SIGMA.get(b, DEFAULT_SIGMA) for b in base])
    for j, n in enumerate(names):
        if base[j] not in ok:
            continue
        a, b = segs[n]; ab = b - a
        t = np.clip(((co - a) @ ab) / (ab @ ab), 0, 1)
        dist = np.linalg.norm(co - (a + t[:, None] * ab), axis=1) - RADIUS[base[j]]
        if '.' in n:
            dist = np.where(side == n.split('.')[1], dist, np.inf)
        d[:, j] = np.maximum(dist, 0)
    w = np.exp(-(d / sigma) ** 2)
    w[~np.isfinite(d)] = 0
    order = np.argsort(-w, axis=1)
    keep = np.zeros_like(w, dtype=bool)
    np.put_along_axis(keep, order[:, :3], True, axis=1)
    w = np.where(keep, w, 0)
    total = w.sum(axis=1)
    nearest = np.argmin(d, axis=1)
    for i in np.where(total < 1e-6)[0]:
        w[i, nearest[i]] = 1; total[i] = 1
    w /= total[:, None]
    for j, n in enumerate(names):
        idx = np.where(w[:, j] > 0.01)[0]
        if len(idx) == 0:
            continue
        g = o.vertex_groups.get(n) or o.vertex_groups.new(name=n)
        for i in idx:
            g.add([int(i)], float(w[i, j]), 'REPLACE')

def build(glb, hot=(), **paint_options):
    from common import load, paint
    meshes = load(glb)
    paint(meshes, hot=hot, **paint_options)
    for o in meshes:
        mw = o.matrix_world.copy(); o.parent = None; o.matrix_world = mw
    for o in [o for o in bpy.context.scene.objects if o.type == 'EMPTY']:
        bpy.data.objects.remove(o)
    meshes = [o for o in meshes if not o.name.startswith('context_bone')]
    for o in [o for o in bpy.context.scene.objects if o.type == 'MESH' and o.name.startswith('context_bone')]:
        bpy.data.objects.remove(o)
    data = bpy.data.armatures.new('rig'); rig = bpy.data.objects.new('rig', data)
    bpy.context.scene.collection.objects.link(rig)
    segs = skeleton(rig)
    for o in meshes:
        weigh(o, segs)
    for o in bpy.context.scene.objects:
        o.select_set(False)
    for o in meshes:
        o.select_set(True)
    bpy.context.view_layer.objects.active = meshes[0]
    bpy.ops.object.join()
    body = bpy.context.view_layer.objects.active
    body.name = 'body'
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    body.parent = rig
    mod = body.modifiers.new('rig', 'ARMATURE'); mod.object = rig
    return body, rig

def empty(name, loc, parent=None):
    e = bpy.data.objects.new(name, None); bpy.context.scene.collection.objects.link(e); e.location = loc
    if parent is not None:
        e.parent = parent
    return e

def ik(rig, bone, target, pole, chain=2, pole_angle=0.0):
    c = rig.pose.bones[bone].constraints.new('IK')
    c.target = target; c.pole_target = pole; c.chain_count = chain; c.pole_angle = pole_angle
    return c

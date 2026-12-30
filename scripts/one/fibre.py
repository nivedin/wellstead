"""Which way each muscle runs, written on its points, and the fine relief of its fibres. `close.py` draws its lines of light
by it too, and `render.py` gives the lifter that relief where a look asks for `grain`.
"""
import numpy as np

from lifter import bsdf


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

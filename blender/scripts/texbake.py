"""Procedural surface materials baked in Cycles into tileable texture sets (colour, roughness, normal).

Every surface recipe here is a Blender shader node graph: bricks with mortar and per-brick colour, lime
plaster with damp stains, rusted and new galvanised tin, wood grain, kadappa stone, glazed tiles, concrete,
bark. `tile_material(kind)` bakes the recipe once onto a 0–1 plane (noise is sampled on a 4D torus so the
result tiles seamlessly), caches the images in blender/.cache/, and returns a glTF-friendly material
(image textures into a Principled BSDF) that repeats every `TILE[kind]` metres. `world_uv(obj, kind)`
gives an object box-projected UVs in metres so the tiles land at true scale, with the wood grain
running along a chosen axis.

Variation across big surfaces (dirt at the base of walls, rust running down sheets) is painted into vertex
colours with `paint_vertex(obj, fn)`, which glTF multiplies into the base colour.
"""
import math
import os

import bpy
import bmesh  # noqa: F401  (bpy must be imported first)

from common import ROOT, _hex

CACHE = os.path.join(ROOT, 'blender', '.cache')
RECIPE_VERSION = 4  # bump to re-bake every texture

# metres covered by one repeat of each texture
TILE = {
    'brick': 1.84, 'plaster': 2.0, 'plaster_pink': 2.0, 'concrete': 3.0, 'tin_old': 2.0, 'tin_new': 2.0,
    'wood': 1.2, 'wood_painted': 1.2, 'kadappa': 1.5, 'tile': 0.9, 'bark': 1.0, 'cement': 2.0,
    'brick_raw': 1.84, 'signboard': 2.0, 'asphalt': 4.0, 'dirt': 4.0, 'clay': 0.6, 'gamchha': 0.6, 'gravel': 3.0, 'field_mustard': 3.0, 'field_wheat': 3.0, 'rope_weave': 0.32,
}
ALPHA_KINDS = {'rope_weave'}
METALLIC = {'tin_old': 0.55, 'tin_new': 0.9}


# ---------------------------------------------------------------- node helpers
class G:
    """A tiny builder over a material's node tree."""

    def __init__(self, mat):
        self.nt = mat.node_tree
        self.n = self.nt.nodes
        self.l = self.nt.links

    def node(self, kind, **inputs):
        nd = self.n.new(kind)
        for k, v in inputs.items():  # node settings first: they decide which sockets exist
            if k.startswith('_'):
                setattr(nd, k[1:], v)
        for k, v in inputs.items():
            if k.startswith('_'):
                continue
            if isinstance(v, bpy.types.NodeSocket):
                self.l.new(v, nd.inputs[k])
            else:
                nd.inputs[k].default_value = v
        return nd

    def math(self, op, a, b=0.0, clamp=False):
        nd = self.n.new('ShaderNodeMath')
        nd.operation = op
        nd.use_clamp = clamp
        for i, v in enumerate((a, b)):
            if isinstance(v, bpy.types.NodeSocket):
                self.l.new(v, nd.inputs[i])
            else:
                nd.inputs[i].default_value = v
        return nd.outputs[0]

    def mix(self, fac, a, b):
        nd = self.n.new('ShaderNodeMix')
        nd.data_type = 'RGBA'
        self._in(nd.inputs[0], fac)
        self._in(nd.inputs[6], a)
        self._in(nd.inputs[7], b)
        return nd.outputs[2]

    def ramp(self, fac, stops):
        nd = self.n.new('ShaderNodeValToRGB')
        self._in(nd.inputs[0], fac)
        els = nd.color_ramp.elements
        while len(els) > len(stops):
            els.remove(els[-1])
        while len(els) < len(stops):
            els.new(0.5)
        for el, (pos, col) in zip(els, stops):
            el.position = pos
            el.color = (*_hex(col), 1.0) if isinstance(col, str) else (col, col, col, 1.0)
        return nd.outputs[0]

    def _in(self, sock, v):
        if isinstance(v, bpy.types.NodeSocket):
            self.l.new(v, sock)
        elif isinstance(v, str):
            sock.default_value = (*_hex(v), 1.0)
        else:
            sock.default_value = v

    # --- seamless coordinates: (u, v) in 0..1 mapped onto a 4D torus
    def torus(self, freq_u=1.0, freq_v=1.0):
        """Returns (vector, w) sockets for 4D noise that tiles in u and v. freq ~ features per tile."""
        uv = self.node('ShaderNodeTexCoord').outputs['UV']
        sep = self.node('ShaderNodeSeparateXYZ', Vector=uv)
        tau = math.tau
        u = self.math('MULTIPLY', sep.outputs[0], tau)
        v = self.math('MULTIPLY', sep.outputs[1], tau)
        ru, rv = freq_u / tau, freq_v / tau
        x = self.math('MULTIPLY', self.math('COSINE', u), ru)
        y = self.math('MULTIPLY', self.math('SINE', u), ru)
        z = self.math('MULTIPLY', self.math('COSINE', v), rv)
        w = self.math('MULTIPLY', self.math('SINE', v), rv)
        vec = self.node('ShaderNodeCombineXYZ', X=x, Y=y, Z=z).outputs[0]
        return vec, w

    def noise(self, freq, detail=6.0, rough=0.55, seed=0.0, freq_v=None, distortion=0.0):
        vec, w = self.torus(freq, freq_v or freq)
        if seed:
            w = self.math('ADD', w, seed)
        nd = self.node('ShaderNodeTexNoise', Vector=vec, W=w, Scale=1.0, Detail=detail, Roughness=rough,
                       Distortion=distortion, _noise_dimensions='4D')
        return nd.outputs['Fac']

    def voronoi(self, freq, seed=0.0, feature='F1', out='Distance'):
        vec, w = self.torus(freq, freq)
        if seed:
            w = self.math('ADD', w, seed)
        nd = self.node('ShaderNodeTexVoronoi', Vector=vec, W=w, Scale=1.0, _voronoi_dimensions='4D',
                       _feature=feature)
        return nd.outputs[out]

    def uv(self):
        sep = self.node('ShaderNodeSeparateXYZ', Vector=self.node('ShaderNodeTexCoord').outputs['UV'])
        return sep.outputs[0], sep.outputs[1]


# ---------------------------------------------------------------- recipes
# Each recipe wires: color (socket), rough (socket or float), height (socket, ~0..1) and bump strength.

def _brick(g, raw=False):
    # 8 bricks across, 24 courses up per 1.84 m tile: a 230 x 76 mm brick with 10 mm joints
    uv = g.node('ShaderNodeTexCoord').outputs['UV']
    br = g.node('ShaderNodeTexBrick', Vector=uv, Scale=1.0, **{'Mortar Size': 0.0055, 'Mortar Smooth': 0.25,
                                                             'Brick Width': 0.125, 'Row Height': 1 / 24,
                                                             'Bias': 0.0})
    br.offset = 0.5
    br.offset_frequency = 2
    br.squash = 1.0
    br.inputs['Color1'].default_value = (*_hex('#a4492c'), 1)
    br.inputs['Color2'].default_value = (*_hex('#7a3422'), 1)
    br.inputs['Mortar'].default_value = (*_hex('#b9ab95' if not raw else '#8e7f6c'), 1)
    mortar = br.outputs['Fac']
    face = g.noise(60, 8, 0.6)
    blotch = g.noise(6, 4, 0.5, seed=3)
    burnt = g.ramp(g.noise(14, 3, 0.4, seed=7), [(0.55, 0.0), (0.7, 1.0)])
    col = g.mix(g.math('MULTIPLY', face, 0.35), br.outputs['Color'], '#5a2a1d')
    col = g.mix(g.math('MULTIPLY', burnt, 0.5), col, '#3c1d15')
    soot = g.ramp(blotch, [(0.35, 0.0), (0.75, 0.35)])
    col = g.mix(soot, col, '#4d4038')
    # chipped edges and pores: dark specks
    pores = g.ramp(g.voronoi(300, 1, out='Distance'), [(0.0, 1.0), (0.08, 0.0)])
    col = g.mix(g.math('MULTIPLY', pores, 0.6), col, '#2e1810')
    height = g.math('SUBTRACT', 1.0, mortar)
    height = g.math('ADD', g.math('MULTIPLY', height, 0.8), g.math('MULTIPLY', face, 0.2))
    height = g.math('SUBTRACT', height, g.math('MULTIPLY', pores, 0.15))
    rough = g.math('ADD', 0.82, g.math('MULTIPLY', mortar, 0.12))
    return col, rough, height, 1.2


def _plaster(g, base='#efe2c6', dark='#cdb894'):
    big = g.noise(3, 5, 0.55)
    fine = g.noise(90, 8, 0.65, seed=2)
    stain = g.ramp(g.noise(5, 6, 0.6, seed=9, distortion=0.4), [(0.5, 0.0), (0.72, 1.0)])
    col = g.mix(g.ramp(big, [(0.3, 0.0), (0.7, 1.0)]), base, dark)
    col = g.mix(g.math('MULTIPLY', stain, 0.45), col, '#8f7a5a')
    # hairline cracks from voronoi edges
    crack = g.ramp(g.voronoi(7, 4, feature='DISTANCE_TO_EDGE', out='Distance'), [(0.0, 1.0), (0.012, 0.0)])
    crack = g.math('MULTIPLY', crack, g.ramp(g.noise(4, 2, 0.5, seed=5), [(0.55, 0.0), (0.65, 1.0)]))
    col = g.mix(g.math('MULTIPLY', crack, 0.7), col, '#6d5d48')
    height = g.math('SUBTRACT', g.math('ADD', g.math('MULTIPLY', fine, 0.6), g.math('MULTIPLY', big, 0.4)),
                    g.math('MULTIPLY', crack, 0.5))
    rough = g.math('ADD', 0.85, g.math('MULTIPLY', stain, -0.1))
    return col, rough, height, 0.35


def _concrete(g):
    big = g.noise(4, 5, 0.6)
    speck = g.ramp(g.voronoi(160, 2, out='Distance'), [(0.0, 1.0), (0.1, 0.0)])
    fine = g.noise(70, 8, 0.7, seed=4)
    col = g.mix(g.ramp(big, [(0.3, 0.0), (0.7, 1.0)]), '#9a968e', '#77736c')
    col = g.mix(g.math('MULTIPLY', speck, 0.5), col, '#4f4c47')
    oil = g.ramp(g.noise(2.5, 4, 0.5, seed=11), [(0.62, 0.0), (0.75, 0.6)])
    col = g.mix(oil, col, '#3f3a33')
    crack = g.ramp(g.voronoi(3, 6, feature='DISTANCE_TO_EDGE', out='Distance'), [(0.0, 1.0), (0.008, 0.0)])
    crack = g.math('MULTIPLY', crack, g.ramp(g.noise(3, 2, 0.5, seed=8), [(0.5, 0.0), (0.6, 1.0)]))
    col = g.mix(g.math('MULTIPLY', crack, 0.4), col, '#4a4640')
    height = g.math('SUBTRACT', g.math('ADD', g.math('MULTIPLY', fine, 0.7), g.math('MULTIPLY', speck, -0.2)),
                    g.math('MULTIPLY', crack, 0.3))
    rough = g.math('SUBTRACT', 0.9, g.math('MULTIPLY', oil, 0.4))
    return col, rough, height, 0.45


def _cement(g):
    """Smooth trowelled cement (counter bodies, plinths)."""
    col, rough, height, _ = _concrete(g)
    return g.mix(0.4, col, '#b8b2a6'), rough, height, 0.2


def _tin(g, new=False):
    if new:
        # hot-dip galvanised spangle: crystal cells of slightly different brightness
        cells = g.voronoi(40, 3, out='Color')
        cellv = g.node('ShaderNodeSeparateColor', Color=cells).outputs[0]
        col = g.mix(g.ramp(cellv, [(0.0, 0.0), (1.0, 1.0)]), '#c9d0d5', '#eef2f4')
        smear = g.noise(4, 4, 0.5, seed=12)
        col = g.mix(g.math('MULTIPLY', smear, 0.2), col, '#a9b0b5')
        rough = g.math('ADD', 0.22, g.math('MULTIPLY', cellv, 0.18))
        height = g.math('MULTIPLY', cellv, 0.2)
        return col, rough, height, 0.05
    # old roof: dull zinc, white oxide bloom, rust blooming from patches and running down (v is down the slope)
    base = g.noise(5, 6, 0.55)
    col = g.mix(g.ramp(base, [(0.3, 0.0), (0.7, 1.0)]), '#8c918f', '#6c706d')
    bloom = g.ramp(g.noise(9, 5, 0.6, seed=5), [(0.6, 0.0), (0.75, 0.5)])
    col = g.mix(bloom, col, '#b9bdb6')
    rustmask = g.ramp(g.noise(3.5, 7, 0.62, seed=1, freq_v=1.2, distortion=0.6), [(0.48, 0.0), (0.6, 1.0)])
    rustcol = g.ramp(g.noise(30, 6, 0.6, seed=6), [(0.2, '#5a2611'), (0.5, '#8d4219'), (0.8, '#b8692c')])
    col = g.mix(rustmask, col, rustcol)
    pits = g.ramp(g.voronoi(220, 8, out='Distance'), [(0.0, 1.0), (0.07, 0.0)])
    col = g.mix(g.math('MULTIPLY', pits, rustmask), col, '#3a170a')
    height = g.math('ADD', g.math('MULTIPLY', rustmask, 0.5), g.math('MULTIPLY', g.noise(80, 6, 0.7), 0.3))
    height = g.math('SUBTRACT', height, g.math('MULTIPLY', pits, 0.3))
    rough = g.math('ADD', 0.45, g.math('MULTIPLY', rustmask, 0.5))
    return col, rough, height, 0.5


def _wood(g, painted=False):
    # grain runs along v: features are dense across (u) and stretched along (v); knots from voronoi
    rings = g.noise(7, 4, 0.5, freq_v=0.6, distortion=0.8)
    streak = g.noise(140, 5, 0.6, seed=3, freq_v=3)
    fibre = g.noise(400, 3, 0.5, seed=8, freq_v=8)
    knots = g.ramp(g.voronoi(3, 5, out='Distance'), [(0.0, 1.0), (0.035, 0.0)])
    wave = g.math('SINE', g.math('MULTIPLY', rings, 60.0))
    col = g.ramp(g.math('ADD', g.math('MULTIPLY', wave, 0.3), 0.5), [(0.0, '#4e3019'), (1.0, '#7b5130')])
    col = g.mix(g.math('MULTIPLY', streak, 0.45), col, '#3a2412')
    col = g.mix(g.math('MULTIPLY', fibre, 0.25), col, '#2e1c0e')
    col = g.mix(knots, col, '#24140a')
    weather = g.ramp(g.noise(3, 4, 0.5, seed=9), [(0.5, 0.0), (0.75, 0.35)])
    col = g.mix(weather, col, '#7a6f62')  # sun-greyed
    height = g.math('ADD', g.math('MULTIPLY', streak, 0.5), g.math('MULTIPLY', fibre, 0.3))
    height = g.math('SUBTRACT', height, g.math('MULTIPLY', knots, 0.3))
    rough = 0.78
    if painted:
        # chipped green enamel over the wood (shutters, benches)
        chip = g.ramp(g.noise(8, 8, 0.7, seed=21), [(0.62, 0.0), (0.66, 1.0)])
        paint = g.mix(g.math('MULTIPLY', g.noise(30, 4, 0.5), 0.2), '#2f6b4f', '#1f4b37')
        col = g.mix(chip, paint, col)
        height = g.math('ADD', g.math('MULTIPLY', g.math('SUBTRACT', 1.0, chip), 0.4), g.math('MULTIPLY', height, 0.3))
        rough = g.math('ADD', 0.45, g.math('MULTIPLY', chip, 0.35))
    return col, rough, height, 0.4


def _kadappa(g):
    """Black kadappa / cuddapah stone counter top, worn and polished in places."""
    big = g.noise(3, 6, 0.6)
    col = g.mix(g.ramp(big, [(0.2, 0.0), (0.8, 1.0)]), '#1d1f21', '#33373a')
    vein = g.ramp(g.noise(6, 8, 0.7, seed=4, distortion=1.2), [(0.49, 0.0), (0.5, 1.0), (0.51, 0.0)])
    col = g.mix(g.math('MULTIPLY', vein, 0.25), col, '#565a5c')
    wear = g.ramp(g.noise(2, 3, 0.5, seed=7), [(0.4, 0.0), (0.7, 1.0)])
    stain = g.ramp(g.noise(10, 4, 0.5, seed=13), [(0.66, 0.0), (0.72, 0.5)])
    col = g.mix(stain, col, '#3e3226')  # chai rings and turmeric
    rough = g.math('ADD', 0.25, g.math('MULTIPLY', wear, 0.25))
    height = g.math('MULTIPLY', g.noise(120, 6, 0.6), 0.2)
    return col, rough, height, 0.08


def _tile(g):
    """Glazed 150 mm ceramic tiles on the counter front: cream with a printed blue-green motif on every other."""
    u, v = g.uv()
    uv = g.node('ShaderNodeTexCoord').outputs['UV']
    br = g.node('ShaderNodeTexBrick', Vector=uv, Scale=1.0, **{'Mortar Size': 0.006, 'Mortar Smooth': 0.3,
                                                             'Brick Width': 1 / 6, 'Row Height': 1 / 6})
    br.offset = 0.0
    br.offset_frequency = 1
    br.inputs['Color1'].default_value = (*_hex('#efe9d8'), 1)
    br.inputs['Color2'].default_value = (*_hex('#e4ddc8'), 1)
    br.inputs['Mortar'].default_value = (*_hex('#8a8172'), 1)
    grout = br.outputs['Fac']
    # motif: a diamond in each tile, distance in tile-local coords
    lu = g.math('FRACT', g.math('MULTIPLY', u, 6.0))
    lv = g.math('FRACT', g.math('MULTIPLY', v, 6.0))
    du = g.math('ABSOLUTE', g.math('SUBTRACT', lu, 0.5))
    dv = g.math('ABSOLUTE', g.math('SUBTRACT', lv, 0.5))
    dia = g.math('ADD', du, dv)
    ring = g.ramp(dia, [(0.28, 0.0), (0.3, 1.0), (0.36, 1.0), (0.38, 0.0)])
    dot = g.ramp(dia, [(0.08, 1.0), (0.1, 0.0)])
    motif = g.math('MAXIMUM', ring, dot)
    col = g.mix(motif, br.outputs['Color'], '#2f7d78')
    grime = g.ramp(g.noise(5, 5, 0.6, seed=3), [(0.5, 0.0), (0.8, 0.4)])
    col = g.mix(grime, col, '#8b7d62')
    height = g.math('SUBTRACT', 1.0, grout)
    rough = g.math('ADD', 0.12, g.math('MULTIPLY', grout, 0.75))
    return col, rough, height, 0.6


def _bark(g):
    vert = g.noise(8, 6, 0.6, freq_v=2, distortion=1.5)
    ridges = g.ramp(g.voronoi(10, 2, feature='DISTANCE_TO_EDGE', out='Distance'), [(0.0, 0.0), (0.08, 1.0)])
    col = g.mix(g.math('MULTIPLY', ridges, 0.7), '#2a211a', '#5a4b3c')
    col = g.mix(g.math('MULTIPLY', vert, 0.4), col, '#6e6352')
    lichen = g.ramp(g.noise(6, 4, 0.5, seed=4), [(0.62, 0.0), (0.7, 0.6)])
    col = g.mix(lichen, col, '#6f7a4a')
    height = g.math('ADD', g.math('MULTIPLY', ridges, 0.7), g.math('MULTIPLY', vert, 0.3))
    return col, 0.95, height, 1.5


def _signboard(g):
    """Painted steel signboard: red enamel, brushed, rust bleeding from the edges of the tile."""
    brush = g.noise(80, 4, 0.5, freq_v=4)
    col = g.mix(g.math('MULTIPLY', brush, 0.25), '#b81d24', '#8d1219')
    fade = g.ramp(g.noise(3, 4, 0.5, seed=2), [(0.5, 0.0), (0.8, 0.35)])
    col = g.mix(fade, col, '#c9675a')
    rust = g.ramp(g.noise(12, 7, 0.65, seed=9), [(0.68, 0.0), (0.74, 1.0)])
    col = g.mix(rust, col, '#6b2a14')
    height = g.math('ADD', g.math('MULTIPLY', rust, 0.6), g.math('MULTIPLY', brush, 0.1))
    rough = g.math('ADD', 0.4, g.math('MULTIPLY', rust, 0.5))
    return col, rough, height, 0.3


def _clay(g):
    """Fired terracotta: warm orange-red with throwing rings, mineral specks, soot and water stains."""
    u, v = g.uv()
    rings = g.math('SINE', g.math('MULTIPLY', g.math('ADD', v, g.math('MULTIPLY', g.noise(3, 2, 0.5), 0.02)), 260.0))
    big = g.noise(4, 5, 0.55)
    col = g.mix(g.ramp(big, [(0.3, 0.0), (0.7, 1.0)]), '#b5603c', '#8e4428')
    speck = g.ramp(g.voronoi(180, 3, out='Distance'), [(0.0, 1.0), (0.06, 0.0)])
    col = g.mix(g.math('MULTIPLY', speck, 0.6), col, '#e2b48a')
    soot = g.ramp(g.noise(3, 6, 0.6, seed=5), [(0.55, 0.0), (0.75, 0.7)])
    col = g.mix(soot, col, '#3a2a22')
    damp = g.ramp(g.noise(6, 4, 0.5, seed=8), [(0.6, 0.0), (0.7, 0.4)])
    col = g.mix(damp, col, '#6e3a24')
    height = g.math('ADD', g.math('MULTIPLY', rings, 0.15), g.math('MULTIPLY', g.noise(90, 6, 0.6), 0.4))
    return col, 0.92, height, 0.4


def _gamchha(g):
    """A red-and-white checked cotton gamchha: woven threads, checks, a faded wash."""
    u, v = g.uv()
    su = g.math('FRACT', g.math('MULTIPLY', u, 12.0))
    sv = g.math('FRACT', g.math('MULTIPLY', v, 12.0))
    bu = g.ramp(su, [(0.0, 1.0), (0.42, 1.0), (0.44, 0.0), (0.92, 0.0), (0.94, 1.0)])
    bv = g.ramp(sv, [(0.0, 1.0), (0.42, 1.0), (0.44, 0.0), (0.92, 0.0), (0.94, 1.0)])
    red = g.math('MAXIMUM', bu, bv)
    both = g.math('MULTIPLY', bu, bv)
    col = g.mix(red, '#efe6d6', '#b3262a')
    col = g.mix(both, col, '#7d1418')
    weave = g.math('MULTIPLY', g.math('SINE', g.math('MULTIPLY', u, 1400.0)), g.math('SINE', g.math('MULTIPLY', v, 1400.0)))
    col = g.mix(g.math('MULTIPLY', g.math('ADD', weave, 1.0), 0.08), col, '#4a3a30')
    fade = g.ramp(g.noise(3, 4, 0.5, seed=3), [(0.4, 0.0), (0.8, 0.3)])
    col = g.mix(fade, col, '#d8c8b0')
    height = g.math('ADD', g.math('MULTIPLY', weave, 0.5), 0.5)
    return col, 0.95, height, 0.15


def _dirt(g):
    """Dusty north-Indian earth: red-brown soil, pale dust drifts, pebbles, dry grass and cracked crust."""
    big = g.noise(3, 5, 0.55)
    col = g.mix(g.ramp(big, [(0.3, 0.0), (0.7, 1.0)]), '#9b8672', '#7a6754')
    dust = g.ramp(g.noise(5, 6, 0.6, seed=3), [(0.45, 0.0), (0.7, 0.7)])
    col = g.mix(dust, col, '#c2b5a0')
    pebbles = g.ramp(g.voronoi(90, 2, out='Distance'), [(0.0, 1.0), (0.12, 0.0)])
    pebcol = g.ramp(g.noise(40, 2, 0.5, seed=4), [(0.3, '#6f6458'), (0.7, '#b3a693')])
    col = g.mix(g.math('MULTIPLY', pebbles, 0.8), col, pebcol)
    grass = g.ramp(g.noise(30, 6, 0.7, seed=9), [(0.66, 0.0), (0.72, 1.0)])
    col = g.mix(g.math('MULTIPLY', grass, g.ramp(g.noise(4, 3, 0.5, seed=11), [(0.4, 0.0), (0.7, 1.0)])), col, '#7c7a3e')
    crack = g.ramp(g.voronoi(14, 6, feature='DISTANCE_TO_EDGE', out='Distance'), [(0.0, 1.0), (0.015, 0.0)])
    crack = g.math('MULTIPLY', crack, g.ramp(g.noise(3, 2, 0.5, seed=8), [(0.55, 0.0), (0.65, 1.0)]))
    col = g.mix(g.math('MULTIPLY', crack, 0.25), col, '#5a4a3a')
    height = g.math('ADD', g.math('MULTIPLY', pebbles, 0.6), g.math('MULTIPLY', g.noise(60, 6, 0.65), 0.4))
    height = g.math('SUBTRACT', height, g.math('MULTIPLY', crack, 0.2))
    return col, 0.97, height, 0.8


def _gravel(g):
    """Compacted murram: orange-brown laterite with dense small stones, tyre-polished in places."""
    stones = g.voronoi(160, 1, out='Distance')
    st = g.ramp(stones, [(0.0, 1.0), (0.22, 0.0)])
    stc = g.ramp(g.voronoi(160, 1, out='Color'), [(0.0, '#7a6b5c'), (0.5, '#a89580'), (1.0, '#5e5145')])
    base = g.mix(g.ramp(g.noise(4, 5, 0.55), [(0.3, 0.0), (0.7, 1.0)]), '#8e7562', '#6e5a4a')
    col = g.mix(st, base, stc)
    oil = g.ramp(g.noise(2.5, 4, 0.5, seed=7), [(0.6, 0.0), (0.75, 0.5)])
    col = g.mix(oil, col, '#3b2f27')
    height = g.math('ADD', g.math('MULTIPLY', st, 0.8), g.math('MULTIPLY', g.noise(80, 5, 0.6), 0.2))
    return col, g.math('SUBTRACT', 0.95, g.math('MULTIPLY', oil, 0.3)), height, 1.0


def _asphalt(g):
    """Highway asphalt: dark binder with grey aggregate, sun-faded, cracked, tar-sealed cracks and patches."""
    agg = g.ramp(g.voronoi(260, 2, out='Distance'), [(0.0, 1.0), (0.25, 0.0)])
    aggc = g.ramp(g.voronoi(260, 2, out='Color'), [(0.0, '#4a4a48'), (1.0, '#8a8884')])
    base = g.mix(g.ramp(g.noise(3, 5, 0.55), [(0.3, 0.0), (0.7, 1.0)]), '#2e2e30', '#454547')
    col = g.mix(g.math('MULTIPLY', agg, 0.7), base, aggc)
    crack = g.ramp(g.voronoi(4, 5, feature='DISTANCE_TO_EDGE', out='Distance'), [(0.0, 1.0), (0.01, 0.0)])
    crack = g.math('MULTIPLY', crack, g.ramp(g.noise(3, 2, 0.5, seed=6), [(0.5, 0.0), (0.6, 1.0)]))
    seal = g.ramp(g.voronoi(4, 5, feature='DISTANCE_TO_EDGE', out='Distance'), [(0.0, 1.0), (0.03, 0.0)])
    seal = g.math('MULTIPLY', seal, g.ramp(g.noise(2, 2, 0.5, seed=12), [(0.6, 0.0), (0.65, 1.0)]))
    col = g.mix(g.math('MULTIPLY', seal, 0.8), col, '#141416')
    col = g.mix(crack, col, '#1a1a1c')
    height = g.math('SUBTRACT', g.math('MULTIPLY', agg, 0.7), g.math('MULTIPLY', crack, 0.6))
    rough = g.math('SUBTRACT', 0.9, g.math('MULTIPLY', seal, 0.4))
    return col, rough, height, 0.6


def _field(g, mustard=True):
    """A crop field seen from the road: furrow ridges along v with plants in rows over brown soil."""
    u, v = g.uv()
    rows = g.math('SINE', g.math('MULTIPLY', u, math.tau * 4))
    ridge = g.math('ADD', g.math('MULTIPLY', rows, 0.5), 0.5)
    soil = g.mix(g.ramp(g.noise(6, 4, 0.5), [(0.3, 0.0), (0.7, 1.0)]), '#7a5a3e', '#5e432e')
    leaf = g.ramp(g.noise(50, 6, 0.65, seed=2, freq_v=20), [(0.3, 0.0), (0.6, 1.0)])
    cover = g.math('MULTIPLY', g.ramp(ridge, [(0.25, 0.0), (0.6, 1.0)]), leaf)
    green = '#4f7a2e' if mustard else '#9a9a48'
    col = g.mix(cover, soil, green)
    if mustard:
        flowers = g.ramp(g.noise(120, 4, 0.6, seed=5), [(0.55, 0.0), (0.62, 1.0)])
        col = g.mix(g.math('MULTIPLY', flowers, cover), col, '#e8c21c')
    else:
        heads = g.ramp(g.noise(140, 3, 0.6, seed=6, freq_v=40), [(0.5, 0.0), (0.6, 1.0)])
        col = g.mix(g.math('MULTIPLY', heads, cover), col, '#d9b85a')
    height = g.math('ADD', g.math('MULTIPLY', ridge, 0.6), g.math('MULTIPLY', leaf, 0.4))
    return col, 0.95, height, 1.2


def _rope_weave(g):
    """Charpai bed: jute rope woven over-and-under in two directions with open gaps between strands.
    8 strands each way per tile; the colour carries the rope's twist; alpha cuts the gaps."""
    u, v = g.uv()
    n = 8.0
    a = g.math('FRACT', g.math('MULTIPLY', u, n))
    b = g.math('FRACT', g.math('MULTIPLY', v, n))
    da = g.math('ABSOLUTE', g.math('SUBTRACT', a, 0.5))
    db = g.math('ABSOLUTE', g.math('SUBTRACT', b, 0.5))
    ma = g.ramp(da, [(0.27, 1.0), (0.3, 0.0)])   # strand running along v (centred in u cells)
    mb = g.ramp(db, [(0.27, 1.0), (0.3, 0.0)])   # strand running along u
    # rounded cross-section
    ha = g.math('MULTIPLY', ma, g.math('SQRT', g.math('MAXIMUM', 0.0, g.math('SUBTRACT', 1.0, g.math('POWER', g.math('MULTIPLY', da, 3.4), 2.0)))))
    hb = g.math('MULTIPLY', mb, g.math('SQRT', g.math('MAXIMUM', 0.0, g.math('SUBTRACT', 1.0, g.math('POWER', g.math('MULTIPLY', db, 3.4), 2.0)))))
    # over-under: which strand is on top alternates cell by cell
    cell = g.math('MODULO', g.math('ADD', g.math('FLOOR', g.math('MULTIPLY', u, n)), g.math('FLOOR', g.math('MULTIPLY', v, n))), 2.0)
    top_a = g.math('ADD', g.math('MULTIPLY', ha, g.math('ADD', 0.6, g.math('MULTIPLY', cell, 0.4))), 0.0)
    top_b = g.math('MULTIPLY', hb, g.math('SUBTRACT', 1.0, g.math('MULTIPLY', cell, 0.4)))
    height = g.math('MAXIMUM', top_a, top_b)
    a_on_top = g.math('GREATER_THAN', top_a, top_b)
    # twist: diagonal stripes along each strand
    twist_a = g.math('SINE', g.math('MULTIPLY', g.math('ADD', v, g.math('MULTIPLY', a, 0.12)), 220.0))
    twist_b = g.math('SINE', g.math('MULTIPLY', g.math('ADD', u, g.math('MULTIPLY', b, 0.12)), 220.0))
    twist = g.mix(a_on_top, g.node('ShaderNodeCombineXYZ', X=twist_b, Y=twist_b, Z=twist_b).outputs[0],
                  g.node('ShaderNodeCombineXYZ', X=twist_a, Y=twist_a, Z=twist_a).outputs[0])
    tw = g.node('ShaderNodeSeparateXYZ', Vector=twist).outputs[0]
    base = g.mix(g.ramp(g.noise(6, 4, 0.5), [(0.3, 0.0), (0.7, 1.0)]), '#c9a86c', '#a8854e')
    col = g.mix(g.math('MULTIPLY', g.math('ADD', tw, 1.0), 0.18), base, '#6e5430')
    fuzz = g.noise(200, 4, 0.7, seed=3)
    col = g.mix(g.math('MULTIPLY', fuzz, 0.2), col, '#e2cfa0')
    # shade the lower strand where it dives under
    col = g.mix(g.math('MULTIPLY', g.math('SUBTRACT', 1.0, height), 0.5), col, '#3e2f1c')
    alpha = g.math('MAXIMUM', ma, mb)
    height = g.math('ADD', g.math('MULTIPLY', height, 0.9), g.math('MULTIPLY', tw, 0.05))
    return col, 0.95, height, 1.2, alpha


RECIPES = {
    'brick': _brick, 'brick_raw': lambda g: _brick(g, raw=True), 'plaster': _plaster,
    'plaster_pink': lambda g: _plaster(g, '#e8b7a3', '#c99582'), 'concrete': _concrete, 'cement': _cement,
    'tin_old': _tin, 'tin_new': lambda g: _tin(g, new=True), 'wood': _wood,
    'wood_painted': lambda g: _wood(g, painted=True), 'kadappa': _kadappa, 'tile': _tile, 'bark': _bark,
    'signboard': _signboard, 'clay': _clay, 'gamchha': _gamchha, 'dirt': _dirt, 'gravel': _gravel,
    'rope_weave': _rope_weave, 'asphalt': _asphalt, 'field_mustard': _field, 'field_wheat': lambda g: _field(g, mustard=False),
}


# ---------------------------------------------------------------- baking
def _bake_set(kind, size):
    """Bakes colour, roughness and normal for one recipe; returns {map: image}. Cached on disk."""
    os.makedirs(CACHE, exist_ok=True)
    names = ('color', 'rough', 'normal') + (('alpha',) if kind in ALPHA_KINDS else ())
    paths = {m: os.path.join(CACHE, f'{kind}_{m}_v{RECIPE_VERSION}_{size}.png') for m in names}
    if all(os.path.exists(p) for p in paths.values()):
        out = {}
        for m, p in paths.items():
            img = bpy.data.images.load(p, check_existing=True)
            if m != 'color':
                img.colorspace_settings.name = 'Non-Color'
            out[m] = img
        return out

    scene = bpy.context.scene
    prev_engine = scene.render.engine
    scene.render.engine = 'CYCLES'
    scene.cycles.samples = 4
    scene.cycles.device = 'CPU'
    scene.render.bake.margin = 0

    mesh = bpy.data.meshes.new('_bake_plane')
    mesh.from_pydata([(0, 0, 0), (1, 0, 0), (1, 1, 0), (0, 1, 0)], [], [(0, 1, 2, 3)])
    uvl = mesh.uv_layers.new(name='UVMap')
    for loop, c in zip(mesh.loops, [(0, 0), (1, 0), (1, 1), (0, 1)]):
        uvl.data[loop.index].uv = c
    plane = bpy.data.objects.new('_bake_plane', mesh)
    scene.collection.objects.link(plane)

    mat = bpy.data.materials.new(f'_bake_{kind}')
    mat.use_nodes = True
    g = G(mat)
    bsdf = g.n.get('Principled BSDF')
    res = RECIPES[kind](g)
    col, rough, height, strength = res[:4]
    alpha = res[4] if len(res) > 4 else None
    g._in(bsdf.inputs['Base Color'], col)
    g._in(bsdf.inputs['Roughness'], rough)
    bump = g.node('ShaderNodeBump', Strength=1.0, Distance=0.014 * strength)
    g._in(bump.inputs['Height'], height)
    g.l.new(bump.outputs['Normal'], bsdf.inputs['Normal'])
    bsdf.inputs['Metallic'].default_value = 0.0
    mesh.materials.append(mat)

    bpy.ops.object.select_all(action='DESELECT')
    plane.select_set(True)
    bpy.context.view_layer.objects.active = plane
    out = {}
    maps = [('color', 'DIFFUSE'), ('rough', 'ROUGHNESS'), ('normal', 'NORMAL')]
    if alpha is not None:
        # the mask is baked as emission and later packed into the colour map's alpha
        emit = g.node('ShaderNodeEmission', Strength=1.0)
        g._in(emit.inputs['Color'], alpha)
        out_node = [n for n in g.n if n.bl_idname == 'ShaderNodeOutputMaterial'][0]
        maps.append(('alpha', 'EMIT'))
    for m, btype in maps:
        if btype == 'EMIT':
            g.l.new(emit.outputs[0], out_node.inputs['Surface'])
        img = bpy.data.images.new(f'{kind}_{m}', size, size, alpha=False)
        if m != 'color':
            img.colorspace_settings.name = 'Non-Color'
        tex = g.n.new('ShaderNodeTexImage')
        tex.image = img
        g.n.active = tex
        kw = {}
        if btype == 'DIFFUSE':
            kw = dict(pass_filter={'COLOR'})
        bpy.ops.object.bake(type=btype, **kw)
        g.n.remove(tex)
        img.filepath_raw = paths[m]
        img.file_format = 'PNG'
        img.save()
        out[m] = img
    bpy.data.objects.remove(plane)
    bpy.data.materials.remove(mat)
    scene.render.engine = prev_engine
    print(f'baked {kind} ({size}px)')
    return out


_MATS = {}


def tile_material(kind, size=1024, tint=None, roughness_scale=1.0, name=None):
    """A material that repeats the baked `kind` texture set; use world_uv() on objects that wear it."""
    key = name or (kind if tint is None else f'{kind}_{tint}')
    if key in _MATS:
        try:
            if _MATS[key].name in bpy.data.materials:
                return _MATS[key]
        except ReferenceError:   # removed by a scene reset between props
            pass
    imgs = _bake_set(kind, size)
    mat = bpy.data.materials.new(key)
    mat.use_nodes = True
    g = G(mat)
    bsdf = g.n.get('Principled BSDF')
    tc = g.node('ShaderNodeTexImage')
    tc.image = imgs['color']
    color = tc.outputs['Color']
    attr = g.node('ShaderNodeVertexColor')  # glTF COLOR_0 multiplies the base colour
    attr.layer_name = 'Col'
    mul = g.n.new('ShaderNodeMix')
    mul.data_type = 'RGBA'
    mul.blend_type = 'MULTIPLY'
    mul.inputs[0].default_value = 1.0
    g.l.new(color, mul.inputs[6])
    g.l.new(attr.outputs['Color'], mul.inputs[7])
    if tint:
        tnode = g.n.new('ShaderNodeMix')
        tnode.data_type = 'RGBA'
        tnode.blend_type = 'MULTIPLY'
        tnode.inputs[0].default_value = 1.0
        g.l.new(mul.outputs[2], tnode.inputs[6])
        tnode.inputs[7].default_value = (*_hex(tint), 1)
        g.l.new(tnode.outputs[2], bsdf.inputs['Base Color'])
    else:
        g.l.new(mul.outputs[2], bsdf.inputs['Base Color'])
    tr = g.node('ShaderNodeTexImage')
    tr.image = imgs['rough']
    if roughness_scale != 1.0:
        g.l.new(g.math('MULTIPLY', tr.outputs['Color'], roughness_scale), bsdf.inputs['Roughness'])
    else:
        g.l.new(tr.outputs['Color'], bsdf.inputs['Roughness'])
    tn = g.node('ShaderNodeTexImage')
    tn.image = imgs['normal']
    nm = g.node('ShaderNodeNormalMap', Color=tn.outputs['Color'])
    g.l.new(nm.outputs['Normal'], bsdf.inputs['Normal'])
    if 'alpha' in imgs:
        ta = g.node('ShaderNodeTexImage')
        ta.image = imgs['alpha']
        rnd = g.n.new('ShaderNodeMath')
        rnd.operation = 'ROUND'   # glTF alphaMode MASK
        sep = g.node('ShaderNodeSeparateColor', Color=ta.outputs['Color'])
        g.l.new(sep.outputs[0], rnd.inputs[0])
        g.l.new(rnd.outputs[0], bsdf.inputs['Alpha'])
        mat.use_backface_culling = False
    bsdf.inputs['Metallic'].default_value = METALLIC.get(kind, 0.0)
    mat['tile_m'] = TILE.get(kind, 1.0)
    _MATS[key] = mat
    return mat


# ---------------------------------------------------------------- UVs and vertex colour
def world_uv(obj, tile, grain=None, offset=(0.0, 0.0)):
    """Box-projects UVs from world positions (metres / tile). `grain` ('x','y','z' in Blender axes) is the
    axis that should run along v (wood grain, rust streaks)."""
    me = obj.data
    mw = obj.matrix_world
    uvl = me.uv_layers.get('UVMap') or me.uv_layers.new(name='UVMap')
    axes = 'xyz'
    for poly in me.polygons:
        n = (mw.to_3x3() @ poly.normal)
        a = max(range(3), key=lambda i: abs(n[i]))
        plane = [i for i in range(3) if i != a]
        if grain is not None and axes.index(grain) in plane:
            vax = axes.index(grain)
            uax = [i for i in plane if i != vax][0]
        else:
            uax, vax = plane
            if a != 2:  # walls: v is up
                uax = 0 if a == 1 else 1
                vax = 2
        for li in poly.loop_indices:
            co = mw @ me.vertices[me.loops[li].vertex_index].co
            uvl.data[li].uv = (co[uax] / tile + offset[0], co[vax] / tile + offset[1])


def paint_vertex(obj, fn):
    """Sets vertex colours from fn(world_pos, world_normal) -> (r,g,b) in linear 0..1 (multiplied into the
    texture). Uses a byte colour attribute on face corners, which glTF exports as COLOR_0."""
    me = obj.data
    if 'Col' not in me.color_attributes:
        me.color_attributes.new('Col', 'BYTE_COLOR', 'CORNER')
    attr = me.color_attributes['Col']
    mw = obj.matrix_world
    nm = mw.to_3x3()
    for poly in me.polygons:
        n = (nm @ poly.normal).normalized()
        for li in poly.loop_indices:
            co = mw @ me.vertices[me.loops[li].vertex_index].co
            r, gg, b = fn(co, n)
            attr.data[li].color = (r, gg, b, 1.0)


def white_vertex(obj):
    paint_vertex(obj, lambda co, n: (1.0, 1.0, 1.0))

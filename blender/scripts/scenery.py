"""Scenery round the dhaba, as pieces of public/models/scenery.glb (game coordinates, origin = world origin).

    python3 blender/scripts/props.py scenery

  scatter    grass tufts, dry weeds and stones over the plot, kept off the lot, the paths and the floor
  roadtrees  rows of roadside trees along the highway, trunks whitewashed with a red band, alpha-leaf crowns
  poles      concrete electric poles with crossarms and insulators along the far verge, sagging wires
  village    a distant village beyond the fields: plastered and brick houses with parapets, doors and
             windows, rooftop water tanks, boundary walls, a thatched cattle shed and haystacks
  treeline   clumps of trees on the horizon round the fields
  milestone  a white-and-yellow highway milestone at the lot entrance
  yard       a hand pump on a cement apron, a stack of firewood, an oil drum and an old tyre by the west wall
"""
import math
import random

import bmesh
import bpy
from mathutils import Matrix, Vector, noise

from common import material
from dhaba import T, _obj, block, cyl, export_named, finish, join, leaf_card_material, n3
from kitchen import text_mesh
from texbake import paint_vertex, tile_material

R = random.Random(41)
HIGHWAY_Z = -30.0


def M(name, color, **kw):
    m = material(name, color, **kw)
    m.use_backface_culling = False
    return m


def keep_clear(x, z):
    """True where nothing should be scattered: the dhaba floor, the lot, paths, the road, the shed."""
    if -9 < x < 9 and -7.5 < z < 7:
        return True
    if -34 < x < 34 and -27 < z < -9:
        return True
    if abs(x) < 3 and -10 < z < -6:
        return True
    if 8 < x < 11.5 and 2 < z < 6.5:
        return True
    return False


def cards(bm, uvl, centre, size, n, rng, up_bias=0.5):
    """Bent leaf cards scattered round a centre (for crowns)."""
    for _ in range(n):
        d = Vector((rng.uniform(-1, 1), rng.uniform(-1, 1), rng.uniform(-0.3, 1.0) + up_bias)).normalized()
        p = centre + Vector((rng.gauss(0, size * 0.35), rng.gauss(0, size * 0.35), rng.gauss(0, size * 0.25)))
        side = d.cross(Vector((0, 0, 1)))
        if side.length < 1e-3:
            side = Vector((1, 0, 0))
        side.normalize()
        s = rng.uniform(0.6, 0.9) * size * 0.45
        normal = side.cross(d).normalized()
        base = p - d * s * 0.2
        pts = [base - side * s / 2, base, base + side * s / 2, base - side * s / 2 + d * s, base + d * s + normal * s * 0.12,
               base + side * s / 2 + d * s]
        vs = [bm.verts.new(q) for q in pts]
        uvs = [(0, 0), (0.5, 0), (1, 0), (0, 1), (0.5, 1), (1, 1)]
        for quad in ((0, 1, 4, 3), (1, 2, 5, 4)):
            f = bm.faces.new([vs[i] for i in quad])
            for loop, i in zip(f.loops, quad):
                loop[uvl].uv = uvs[i]


def crown_obj(name, crowns, leaf, rng):
    """crowns: list of (centre (Blender coords), size, cards)."""
    bm = bmesh.new()
    uvl = bm.loops.layers.uv.new('UVMap')
    for c, size, n in crowns:
        cards(bm, uvl, c, size, n, rng)
    o = _obj(name, bm, leaf, smooth_bevels=False)
    zs = [v.co.z for v in o.data.vertices]
    lo, hi = min(zs), max(zs)
    paint_vertex(o, lambda co, n_: tuple([(0.55 + 0.45 * (co.z - lo) / max(0.1, hi - lo)) * (0.85 + 0.15 * n3(co, 0.7))] * 3))
    return o


# ---------------------------------------------------------------- scatter
def scatter():
    grass = M('grass_blade', '#7c7a3e', roughness=0.9)
    dry = M('dry_weed', '#a89464', roughness=0.95)
    stone = M('stone', '#8a8274', roughness=0.9)
    bm = bmesh.new()
    mats = []
    tufts = 0
    while tufts < 1600:
        x, z = R.uniform(-39, 39), R.uniform(-25.5, 33.5)
        if keep_clear(x, z):
            continue
        # clumpier and denser away from the dhaba, by the walls and the plot edges
        d = math.hypot(x / 1.4, z)
        if R.random() > min(1.0, 0.25 + d / 30) * (0.6 + 0.4 * n3(Vector((x, z, 0)), 0.15) + 0.4):
            continue
        tufts += 1
        kind = 0 if R.random() < 0.7 else 1
        blades = R.randint(6, 11)
        h = R.uniform(0.12, 0.32) * (1.4 if kind else 1.0)
        for b in range(blades):
            a = R.uniform(0, math.tau)
            lean = R.uniform(0.1, 0.6)
            r0 = R.uniform(0, 0.04)
            bx, bz = x + math.cos(a) * r0, z + math.sin(a) * r0
            tip = (bx + math.cos(a) * lean * h, h * R.uniform(0.7, 1.0), bz + math.sin(a) * lean * h)
            w = 0.012
            px, pz = -math.sin(a) * w, math.cos(a) * w
            f = bm.faces.new((bm.verts.new(T(bx - px, 0.0, bz - pz)), bm.verts.new(T(bx + px, 0.0, bz + pz)), bm.verts.new(T(*tip))))
            f.material_index = kind
    stones = 0
    while stones < 420:
        x, z = R.uniform(-39, 39), R.uniform(-25.5, 33.5)
        if keep_clear(x, z) and R.random() > 0.15:
            continue
        stones += 1
        s = R.uniform(0.03, 0.14) * (0.5 if keep_clear(x, z) else 1.0)
        ret = bmesh.ops.create_icosphere(bm, subdivisions=1, radius=s)
        for v in ret['verts']:
            v.co.z *= R.uniform(0.4, 0.7)
            v.co += Vector((noise.noise(v.co * 30) * s * 0.25, noise.noise(v.co * 31) * s * 0.25, 0))
            v.co += T(x, s * 0.2, z)
        for f in {f for v in ret['verts'] for f in v.link_faces}:
            f.material_index = 2
    o = _obj('scatter', bm, grass, smooth_bevels=False)
    o.data.materials.append(dry)
    o.data.materials.append(stone)
    o.data.uv_layers.new(name='UVMap')
    paint_vertex(o, lambda co, n: tuple([(0.55 + 0.45 * min(1.0, co.z / 0.25)) * (0.8 + 0.2 * n3(co, 0.5))] * 3))
    return o


# ---------------------------------------------------------------- road trees, poles, wires
def roadtrees(bark, leaf):
    parts = []
    white = M('whitewash', '#efece4', roughness=0.9)
    redb = M('red_band', '#b1281e', roughness=0.8)
    crowns = []
    spots = [(x, -38.5 + R.uniform(-0.5, 0.5)) for x in range(-290, 300, 16)]
    spots += [(x, -22.5) for x in list(range(-290, -36, 18)) + list(range(40, 300, 18))]
    for i, (x, z) in enumerate(spots):
        h = R.uniform(4.5, 7.0)
        r = R.uniform(0.12, 0.2)
        lean = Vector((R.uniform(-0.3, 0.3), 0, R.uniform(-0.3, 0.3)))
        top = (x + lean.x, h, z + lean.z)
        parts.append(cyl(f'trunk{i}', r, (x, 0, z), top, bark, seg=7, grain='z',
                         paint=lambda co, n: tuple([0.75 + 0.25 * n3(co, 2)] * 3)))
        parts.append(cyl(f'wash{i}', r * 1.03, (x, 0, z), (x + lean.x * 0.18, 0.75, z + lean.z * 0.18), white, seg=7))
        parts.append(cyl(f'band{i}', r * 1.035, (x + lean.x * 0.1, 0.42, z + lean.z * 0.1), (x + lean.x * 0.12, 0.52, z + lean.z * 0.12), redb, seg=7))
        for k in range(3):  # a few limbs up into the crown
            a = R.uniform(0, math.tau)
            b = (top[0] + math.cos(a) * 1.4, h + R.uniform(0.6, 1.4), top[2] + math.sin(a) * 1.4)
            parts.append(cyl(f'limb{i}{k}', r * 0.4, (x + lean.x * 0.8, h * 0.8, z + lean.z * 0.8), b, bark, seg=5, grain='z'))
        c = T(top[0], h + 0.9, top[2])
        crowns.append((c, R.uniform(3.0, 4.2), 56))
    parts.append(crown_obj('roadcrowns', crowns, leaf, R))
    return join('roadtrees', parts)


def poles():
    concrete = tile_material('cement')
    porcelain = M('insulator', '#e6e2d8', roughness=0.3)
    steel = M('crossarm', '#4a4a48', roughness=0.6, metallic=0.6)
    wire_m = M('wire', '#1c1c1c', roughness=0.5)
    parts = []
    xs = list(range(-280, 300, 40))
    z = -36.5
    tops = []
    for i, x in enumerate(xs):
        h = 8.5
        bm = bmesh.new()
        bmesh.ops.create_cone(bm, cap_ends=True, segments=6, radius1=0.16, radius2=0.08, depth=h)  # PCC pole, tapered
        bmesh.ops.translate(bm, vec=T(x, h / 2, z), verts=bm.verts)
        po = _obj(f'pole{i}', bm, concrete, smooth_bevels=False)
        finish(po, concrete, 'z', lambda co, n: tuple([(0.6 if co.z < 0.6 else 0.85) + 0.1 * n3(co, 2)] * 3))
        parts.append(po)
        parts.append(block(f'arm{i}', (x - 0.08, h - 0.5, z - 0.9), (x + 0.08, h - 0.4, z + 0.9), steel))
        pins = []
        for dz in (-0.8, 0.0, 0.8):
            yy = h - 0.4 + (0.35 if dz == 0.0 else 0.0)
            parts.append(cyl(f'pin{i}{dz}', 0.012, (x, h - 0.4, z + dz), (x, yy + 0.05, z + dz), steel, seg=5))
            for k in range(3):  # stacked porcelain sheds
                parts.append(cyl(f'ins{i}{dz}{k}', 0.05 - k * 0.008, (x, yy + 0.05 + k * 0.035, z + dz), (x, yy + 0.08 + k * 0.035, z + dz),
                                 porcelain, seg=8))
            pins.append((x, yy + 0.16, z + dz))
        tops.append(pins)
    # sagging wires between neighbouring poles (parabolic catenary approximation)
    for i in range(len(tops) - 1):
        for w in range(3):
            a, b = Vector(tops[i][w]), Vector(tops[i + 1][w])
            pts = []
            for k in range(13):
                t = k / 12
                p = a.lerp(b, t)
                p.y -= 1.1 * 4 * t * (1 - t)
                pts.append(tuple(p))
            for k in range(12):
                parts.append(cyl(f'wire{i}{w}{k}', 0.01, pts[k], pts[k + 1], wire_m, seg=3))
    return join('poles', parts)


# ---------------------------------------------------------------- distant village and horizon
def village(leaf, bark):
    plaster = tile_material('plaster')
    pink = tile_material('plaster_pink')
    brick = tile_material('brick_raw')
    dark = M('opening', '#1e1712', roughness=1.0)
    blue = M('door_blue', '#2f5f8a', roughness=0.7)
    tank = M('water_tank', '#1d1d1d', roughness=0.6)
    thatch = M('thatch', '#9a7e4a', roughness=1.0)
    hay = M('hay', '#c8a85a', roughness=1.0)
    parts = []
    clusters = [(-60, 95, 18), (40, 105, 14), (120, 90, 10), (-150, 30, 8), (160, -60, 8), (-120, -80, 10)]
    hi = 0
    for cx, cz, n in clusters:
        for k in range(n):
            x = cx + R.uniform(-25, 25)
            z = cz + R.uniform(-10, 10)
            w, d = R.uniform(5, 9), R.uniform(5, 8)
            floors = 1 if R.random() < 0.6 else 2
            h = 3.0 * floors
            m = R.choice([plaster, plaster, pink, brick])
            g = lambda co, n_: tuple([(0.8 if co.z < 0.8 else 0.95) * (0.88 + 0.12 * n3(co, 0.6))] * 3)
            parts.append(block(f'house{hi}', (x - w / 2, 0, z - d / 2), (x + w / 2, h, z + d / 2), m, cell=3.0, paint=g))
            parts.append(block(f'parapet{hi}', (x - w / 2 - 0.05, h, z - d / 2 - 0.05), (x + w / 2 + 0.05, h + 0.6, z + d / 2 + 0.05), m,
                               cell=3.0, paint=g))
            # door and windows on the side facing the dhaba
            facing = -1 if cz > 0 else 1
            fz = z + facing * d / 2
            parts.append(block(f'door{hi}', (x - 0.5, 0, fz - 0.04), (x + 0.5, 2.1, fz + 0.04), blue))
            for f in range(floors):
                for wx in (-w / 3, w / 3):
                    parts.append(block(f'win{hi}{f}{wx}', (x + wx - 0.4, 0.9 + f * 3, fz - 0.05), (x + wx + 0.4, 1.9 + f * 3, fz + 0.05), dark))
            if R.random() < 0.6:  # black rooftop water tank
                parts.append(cyl(f'tank{hi}', 0.55, (x + w / 4, h + 0.1, z), (x + w / 4, h + 1.2, z), tank, seg=12))
            hi += 1
        # boundary wall, a thatched cattle shed and haystacks at the edge of each cluster
        bx, bz = cx + R.uniform(-30, 30), cz + R.uniform(-14, 14)
        parts.append(block(f'bwall{cx}', (bx - 10, 0, bz - 0.12), (bx + 10, 1.6, bz + 0.12), brick, cell=3.0))
        sx, sz = cx + R.uniform(-20, 20), cz - 14 if cz > 0 else cz + 14
        for px in (-2.5, 2.5):
            for pz in (-1.5, 1.5):
                parts.append(cyl(f'shedpost{cx}{px}{pz}', 0.08, (sx + px, 0, sz + pz), (sx + px, 2.2, sz + pz), bark, seg=5))
        bm = bmesh.new()
        for a, b, c_, d_ in [((-3, 2.2, -2), (3, 2.2, -2), (3, 3.4, 0), (-3, 3.4, 0)), ((-3, 3.4, 0), (3, 3.4, 0), (3, 2.2, 2), (-3, 2.2, 2))]:
            f = bm.faces.new([bm.verts.new(T(sx + q[0], q[1], sz + q[2])) for q in (a, b, c_, d_)])
        so = _obj(f'thatch{cx}', bm, thatch, smooth_bevels=False)
        so.data.uv_layers.new(name='UVMap')
        paint_vertex(so, lambda co, n: tuple([0.8 + 0.2 * n3(co, 3)] * 3))
        parts.append(so)
        for k in range(3):
            hx, hz = sx + 6 + k * 3.2, sz + R.uniform(-2, 2)
            bm = bmesh.new()
            bmesh.ops.create_cone(bm, cap_ends=False, segments=12, radius1=1.4, radius2=0.2, depth=2.6)
            bmesh.ops.translate(bm, vec=T(hx, 1.3, hz), verts=bm.verts)
            ho = _obj(f'hay{cx}{k}', bm, hay, smooth_bevels=False)
            ho.data.uv_layers.new(name='UVMap')
            paint_vertex(ho, lambda co, n: tuple([0.75 + 0.25 * n3(co, 4)] * 3))
            parts.append(ho)
    return join('village', parts)


def treeline(leaf, bark):
    crowns = []
    parts = []
    for k in range(70):
        # a ring of clumps at 130-220 m, avoiding straight down the road
        a = R.uniform(0, math.tau)
        r = R.uniform(130, 220)
        x, z = math.cos(a) * r * 1.3, math.sin(a) * r
        if abs(z - HIGHWAY_Z) < 20:
            continue
        h = R.uniform(5, 9)
        parts.append(cyl(f'tl_trunk{k}', 0.3, (x, 0, z), (x, h, z), bark, seg=5, grain='z'))
        for j in range(3):
            crowns.append((T(x + R.uniform(-2, 2), h + R.uniform(0.5, 2.5), z + R.uniform(-2, 2)), R.uniform(5, 7), 12))
    parts.append(crown_obj('tl_crowns', crowns, leaf, R))
    return join('treeline', parts)


def milestone():
    white = M('ms_white', '#f2efe6', roughness=0.8)
    yellow = M('ms_yellow', '#e6b51c', roughness=0.7)
    ink = M('ms_ink', '#1a1a1a', roughness=0.7)
    concrete = tile_material('cement')
    x, z = -3.8, -25.0
    parts = [block('ms_base', (x - 0.3, 0, z - 0.15), (x + 0.3, 0.12, z + 0.15), concrete, bevel=0.01),
             block('ms_body', (x - 0.25, 0.12, z - 0.1), (x + 0.25, 0.75, z + 0.1), white, bevel=0.01)]
    # rounded yellow top
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=True, segments=16, radius1=0.25, radius2=0.25, depth=0.2)
    bmesh.ops.rotate(bm, verts=bm.verts, cent=(0, 0, 0), matrix=Matrix.Rotation(math.pi / 2, 3, 'X'))
    bmesh.ops.translate(bm, vec=T(x, 0.75, z), verts=bm.verts)
    bmesh.ops.delete(bm, geom=[v for v in bm.verts if v.co.z < 0.749], context='VERTS')
    top = _obj('ms_top', bm, yellow, smooth_bevels=False)
    top.data.uv_layers.new(name='UVMap')
    paint_vertex(top, lambda co, n: (1.0, 1.0, 1.0))
    parts.append(top)
    # lettering on the road-facing side (-z): highway number and distances
    for body, y, size in (('NH 44', 0.82, 0.07), ('DELHI', 0.55, 0.075), ('128', 0.42, 0.085), ('KM', 0.3, 0.05)):
        parts.append(text_mesh(f'ms_{body}', body, size, ink, centre=(x, y, z - 0.102)))
    return join('milestone', parts)


def yard():
    iron = M('pump_iron', '#3d5a3a', roughness=0.6, metallic=0.5)
    concrete = tile_material('cement')
    wood = tile_material('wood')
    drum_m = M('drum_blue', '#2a4f7a', roughness=0.5, metallic=0.4)
    tyre = M('old_tyre', '#1b1b1b', roughness=0.95)
    parts = []
    px, pz = -10.5, 3.0
    # India-Mark-II style hand pump on a cement apron with a drain channel
    parts.append(block('apron', (px - 0.8, 0, pz - 0.8), (px + 0.8, 0.08, pz + 0.8), concrete, bevel=0.02,
                       paint=lambda co, n: tuple([0.6 + 0.3 * n3(co, 3)] * 3)))
    parts.append(block('drain', (px - 0.1, 0, pz - 1.8), (px + 0.1, 0.06, pz - 0.8), concrete))
    parts.append(cyl('pump_body', 0.1, (px, 0.08, pz), (px, 1.0, pz), iron, seg=14))
    parts.append(cyl('pump_head', 0.14, (px, 1.0, pz), (px, 1.18, pz), iron, seg=14))
    parts.append(cyl('pump_spout', 0.04, (px, 0.75, pz), (px, 0.68, pz - 0.35), iron, seg=10))
    parts.append(cyl('pump_handle', 0.025, (px, 1.12, pz + 0.05), (px + 0.1, 1.45, pz + 0.95), iron, seg=8))
    parts.append(block('pump_flange', (px - 0.16, 0.08, pz - 0.16), (px + 0.16, 0.12, pz + 0.16), iron, bevel=0.01))
    # firewood stack against the wall
    for k in range(34):
        row, col = divmod(k, 9)
        x0 = -10.0 + col * 0.0
        z0 = 4.6 + col * 0.15
        y0 = 0.08 + row * 0.13
        parts.append(cyl(f'log{k}', R.uniform(0.05, 0.065), (-9.3, y0, z0 + R.uniform(-0.02, 0.02)),
                         (-8.4 + R.uniform(-0.1, 0.1), y0 + R.uniform(-0.02, 0.02), z0), wood, seg=7, grain='x',
                         paint=lambda co, n: tuple([0.7 + 0.3 * n3(co, 8)] * 3)))
    # an oil drum and an old tyre
    parts.append(cyl('drum', 0.29, (-9.0, 0, 6.6), (-9.0, 0.88, 6.6), drum_m, seg=18,
                     paint=lambda co, n: tuple([(0.6 if n3(co, 12) > 0.4 else 1.0) * (0.85 + 0.15 * n3(co, 3))] * 3)))
    for y in (0.29, 0.59):
        parts.append(cyl(f'drumrib{y}', 0.295, (-9.0, y, 6.6), (-9.0, y + 0.02, 6.6), drum_m, seg=18))
    bm = bmesh.new()
    bmesh.ops.create_circle(bm, segments=8, radius=0.09)
    for v in bm.verts:
        v.co = Vector((v.co.x + 0.33, 0, v.co.y))
    bmesh.ops.spin(bm, geom=bm.verts[:] + bm.edges[:], angle=math.tau, steps=24, axis=(0, 0, 1), cent=(0, 0, 0))
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5)
    bmesh.ops.translate(bm, vec=T(-10.6, 0.09, 6.3), verts=bm.verts)
    for f in bm.faces:
        f.smooth = True
    to = _obj('tyre', bm, tyre, smooth_bevels=False)
    to.data.uv_layers.new(name='UVMap')
    paint_vertex(to, lambda co, n: (1.0, 1.0, 1.0))
    parts.append(to)
    return join('yard', parts)


def scenery():
    leaf = leaf_card_material()
    bark = tile_material('bark')
    pieces = {
        'scatter': scatter(),
        'roadtrees': roadtrees(bark, leaf),
        'poles': poles(),
        'village': village(leaf, bark),
        'treeline': treeline(leaf, bark),
        'milestone': milestone(),
        'yard': yard(),
    }
    export_named('scenery.glb', pieces)


SCENERY = [scenery]

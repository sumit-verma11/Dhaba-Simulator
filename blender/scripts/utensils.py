"""Maximum-detail rebuilds of the kitchen and seating props (same names, sizes and origins as before, so the
game places them unchanged). Each exports to public/models/<name>.glb as one named piece.

  tandoor       hand-plastered clay drum on a brick-and-cement plinth: rolled lip, iron bands with clamp
                bolts, soot climbing from the mouth, an air hole with an iron door, glowing coal chunks + ash
  patila        aluminium pan: rolled bead rim, dents, sooty underside, tea-stained inside
  chai_glass    12-flute 'cutting' glass with a thick base and a rounded rim
  thali         steel plate with turned rings on the rim, three katoris with rolled lips
  gas_stove     two-burner steel stove: brass burner caps with flame ports, cast pan supports, ribbed
                knobs with pointers, rubber feet, hose nozzle and hose
  gas_cylinder  red LPG cylinder: foot ring with drain holes, girth seam, guard collar with hand holes,
                valve, black regulator with knob, hose; stencilled 'LPG 14.2 KG'
  milk_can      aluminium can: beads, side handles on lugs, a lid on a chain, dents
  charpai       turned sheesham legs, rails tenoned through, a sagging woven rope bed (alpha weave), the
                tensioning cords (adwaan) at the foot end
  paraat        steel paraat with flour dust and soft folded dough balls
  handi         hammered brass dal handi with a lentil-studded surface and a steel karchi
  chulha        mud chulha with lumpy hand-shaped walls, soot, burning sticks, embers and ash
  tawa          single burner stove with a seasoned iron tawa and a looped handle
  chakla        wooden chakla on three feet with a turned belan
  matka         lassi matka with painted bands and dots, a coiled rope stand, the madhani with star blades
"""
import math
import random

import bmesh
import bpy
from mathutils import Matrix, Vector, noise

from common import _link, lathe, material
from dhaba import _obj, export_named, finish, join, n3
from kitchen import blob, text_mesh
from texbake import paint_vertex, tile_material, world_uv

R = random.Random(23)
V = Vector


def mat(name, color, **kw):
    m = material(name, color, **kw)
    m.use_backface_culling = False
    return m


def L(name, profile, m, seg=32, at=(0, 0, 0), paint=None, smooth=True, uv_tile=None, grain=None):
    """Lathe in Blender coordinates (z up), placed at `at`, UVs world-projected for textured materials."""
    o = lathe(name, profile, m, segments=seg, smooth=smooth)
    o.data.transform(Matrix.Translation(V(at)))
    world_uv(o, uv_tile or m.get('tile_m', 1.0), grain)
    paint_vertex(o, paint or (lambda co, n: (1.0, 1.0, 1.0)))
    return o


def B(name, size, at, m, bevel=0.0, seg=2, paint=None, rot=(0, 0, 0), grain=None):
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    bmesh.ops.scale(bm, vec=V(size), verts=bm.verts)
    if bevel:
        bmesh.ops.bevel(bm, geom=list(bm.edges), offset=bevel, segments=seg, affect='EDGES', profile=0.5, clamp_overlap=True)
    from mathutils import Euler
    bmesh.ops.transform(bm, matrix=Euler(rot).to_matrix().to_4x4(), verts=bm.verts)
    bmesh.ops.translate(bm, vec=V(at), verts=bm.verts)
    for f in bm.faces:
        n = f.normal
        f.smooth = max(abs(n.x), abs(n.y), abs(n.z)) < 0.98
    o = _obj(name, bm, m, smooth_bevels=False)
    world_uv(o, m.get('tile_m', 1.0), grain)
    paint_vertex(o, paint or (lambda co, n: (1.0, 1.0, 1.0)))
    return o


def C(name, r, a, b, m, seg=12, paint=None, caps=True):
    a, b = V(a), V(b)
    d = b - a
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=caps, segments=seg, radius1=r, radius2=r, depth=d.length)
    bmesh.ops.transform(bm, matrix=V((0, 0, 1)).rotation_difference(d.normalized()).to_matrix().to_4x4(), verts=bm.verts)
    bmesh.ops.translate(bm, vec=(a + b) / 2, verts=bm.verts)
    for f in bm.faces:
        f.smooth = len(f.verts) == 4
    o = _obj(name, bm, m, smooth_bevels=False)
    world_uv(o, m.get('tile_m', 1.0), 'z')
    paint_vertex(o, paint or (lambda co, n: (1.0, 1.0, 1.0)))
    return o


def ring(name, R_, r, z, m, seg=32, rseg=8, at=(0, 0)):
    bm = bmesh.new()
    bmesh.ops.create_circle(bm, segments=rseg, radius=r)
    for v in bm.verts:
        v.co = V((v.co.x + R_, 0, v.co.y))
    bmesh.ops.spin(bm, geom=bm.verts[:] + bm.edges[:], angle=math.tau, steps=seg, axis=(0, 0, 1), cent=(0, 0, 0))
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5)
    bmesh.ops.translate(bm, vec=(at[0], at[1], z), verts=bm.verts)
    for f in bm.faces:
        f.smooth = True
    o = _obj(name, bm, m, smooth_bevels=False)
    o.data.uv_layers.new(name='UVMap')
    paint_vertex(o, lambda co, n: (1.0, 1.0, 1.0))
    return o


def tube(name, pts, r, m, seg=8):
    """A tube along a polyline (hoses, cords)."""
    parts = []
    for i in range(len(pts) - 1):
        parts.append(C(f'{name}{i}', r, pts[i], pts[i + 1], m, seg=seg, caps=False))
        if 0 < i:
            parts.append(sphere(f'{name}j{i}', r, pts[i], m, seg=seg))
    return parts


def sphere(name, r, at, m, seg=8):
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=seg, v_segments=max(4, seg // 2), radius=r)
    bmesh.ops.translate(bm, vec=V(at), verts=bm.verts)
    for f in bm.faces:
        f.smooth = True
    o = _obj(name, bm, m, smooth_bevels=False)
    o.data.uv_layers.new(name='UVMap')
    paint_vertex(o, lambda co, n: (1.0, 1.0, 1.0))
    return o


def dent(o, amount, freq, seed=0.0, zmin=-9.0):
    """Push vertices in and out along their normals (dents, hammering, lumpy clay)."""
    me = o.data
    me.calc_normals_split() if hasattr(me, 'calc_normals_split') else None
    for v in me.vertices:
        if v.co.z < zmin:
            continue
        k = noise.noise(v.co * freq + V((seed, seed * 1.3, seed * 0.7)))
        v.co += v.normal * k * amount


def out(name, parts):
    export_named(f'{name}.glb', {name: join(name, parts)})


# ---------------------------------------------------------------- props
def tandoor():
    clay = tile_material('clay')
    brick = tile_material('brick')
    cement = tile_material('cement')
    iron = mat('u_iron', '#3b3632', roughness=0.7, metallic=0.8)
    coal = mat('coals', '#ff6a1a', roughness=1.0, emission='#ff4a00', strength=6.0)
    ash = mat('u_ash', '#8a8580', roughness=1.0)
    black = mat('u_soot', '#1d1612', roughness=1.0)

    def soot(co, n):
        # blackened round the mouth and in streaks down from it, damp-dark at the foot
        h = co.z
        f = 1.0
        if h > 0.55:
            f *= 1 - 0.85 * min(1.0, (h - 0.55) / 0.4) ** 1.5 * (0.75 + 0.25 * n3(co, 6))
        streak = max(0.0, n3(V((math.atan2(co.y, co.x) * 3, 0, 1)), 1.0))
        f *= 1 - 0.4 * streak * max(0.0, (h - 0.4) / 0.6)
        if h < 0.12:
            f *= 0.8
        return (f, f * 0.95, f * 0.9)
    body = L('body', [(0.56, 0.0), (0.6, 0.25), (0.585, 0.6), (0.5, 0.92), (0.475, 0.985), (0.45, 1.02), (0.4, 1.035),
                      (0.35, 1.02), (0.34, 1.0)], clay, seg=56, paint=soot, uv_tile=0.6)
    dent(body, 0.006, 6.0)
    inside = L('inside', [(0.34, 1.0), (0.36, 0.8), (0.38, 0.35), (0.0, 0.3)], clay, seg=48,
               paint=lambda co, n: tuple([0.18 + 0.12 * n3(co, 9)] * 3))
    parts = [body, inside]
    # brick-and-cement plinth the tandoor is bedded into
    parts.append(B('plinth', (1.5, 1.5, 0.12), (0, 0, 0.06), brick, bevel=0.01,
                   paint=lambda co, n: tuple([0.75 + 0.2 * n3(co, 3)] * 3)))
    parts.append(B('plinth_top', (1.54, 1.54, 0.03), (0, 0, 0.135), cement, bevel=0.012,
                   paint=lambda co, n: tuple([0.55 + 0.25 * n3(co, 2)] * 3)))
    for z, r in ((0.3, 0.598), (0.85, 0.53)):  # iron bands with a bolted clamp
        parts.append(ring(f'band{z}', r, 0.014, z, iron, seg=56, rseg=6))
        parts.append(B(f'clamp{z}', (0.04, 0.03, 0.05), (r + 0.01, 0, z), iron, bevel=0.004))
        parts.append(C(f'bolt{z}', 0.006, (r + 0.03, -0.025, z), (r + 0.03, 0.025, z), iron, seg=6))
    # air hole at the foot with a hinged iron door
    parts.append(B('airdoor', (0.02, 0.16, 0.12), (0.575, 0.0, 0.2), iron, bevel=0.004))
    parts.append(C('airhandle', 0.006, (0.6, -0.03, 0.22), (0.6, 0.03, 0.22), iron, seg=6))
    # glowing coal chunks on a bed of ash
    parts.append(L('ash', [(0.0, 0.3), (0.36, 0.3), (0.34, 0.32), (0.0, 0.33)], ash, seg=32,
                   paint=lambda co, n: tuple([0.7 + 0.3 * n3(co, 30)] * 3)))
    for k in range(26):
        a = R.uniform(0, math.tau)
        r = R.uniform(0.0, 0.28)
        s = R.uniform(0.025, 0.05)
        c = B(f'coal{k}', (s, s * 0.8, s * 0.6), (math.cos(a) * r, math.sin(a) * r, 0.34 + R.uniform(0, 0.02)),
              coal if R.random() < 0.7 else black, bevel=s * 0.25, rot=(R.uniform(0, 3), R.uniform(0, 3), R.uniform(0, 3)))
        dent(c, s * 0.12, 60.0, seed=k)
        parts.append(c)
    out('tandoor', parts)


def patila():
    al = mat('aluminium', '#b9bcbf', roughness=0.45, metallic=1.0)

    def stains(co, n):
        f = 0.9 + 0.1 * n3(co, 25)
        if co.z < 0.03 and n.z < 0.5:
            f *= 0.35 + 0.3 * n3(co, 12)  # flame-blackened base
        if co.z < 0.1 and n.z > 0 and math.hypot(co.x, co.y) < 0.135:
            f *= 0.8  # tea-stained floor inside
        if 0.08 < co.z < 0.1 and math.hypot(co.x, co.y) < 0.14:
            f *= 0.7  # tide line
        return (f, f * 0.95, f * 0.88)
    p = L('pan', [(0.0, 0.0), (0.12, 0.0), (0.138, 0.004), (0.146, 0.014), (0.15, 0.115), (0.152, 0.12), (0.16, 0.124),
                  (0.161, 0.13), (0.155, 0.133), (0.147, 0.128), (0.142, 0.118), (0.138, 0.016), (0.128, 0.012), (0.0, 0.012)],
          al, seg=48, paint=stains)
    dent(p, 0.0025, 14.0, zmin=0.01)
    out('patila', [p])


def chai_glass():
    glass = mat('glass', '#e8f4f0', roughness=0.04, alpha=0.32)
    prof = [(0.0, 0.0), (0.0235, 0.0), (0.0255, 0.002), (0.026, 0.006), (0.0262, 0.012), (0.032, 0.083), (0.0322, 0.085),
            (0.031, 0.0862), (0.0295, 0.085), (0.024, 0.016), (0.0, 0.015)]
    g = L('glass', prof, glass, seg=48, smooth=True)
    for v in g.data.vertices:  # 12 rounded flutes on the outside
        r = math.hypot(v.co.x, v.co.y)
        if r > 0.02:
            a = math.atan2(v.co.y, v.co.x)
            k = 1 + 0.045 * (abs(math.cos(a * 6)) - 0.6)
            v.co.x *= k
            v.co.y *= k
    out('chai_glass', [g])


def thali():
    steel = mat('steel', '#cfd3d6', roughness=0.22, metallic=1.0)
    prof = [(0.0, 0.0), (0.15, 0.0), (0.168, 0.006), (0.18, 0.02), (0.186, 0.027), (0.19, 0.03), (0.18, 0.03), (0.165, 0.011)]
    for k in range(5):  # turned rings on the floor
        r = 0.04 + k * 0.025
        prof += [(r + 0.002, 0.008), (r, 0.0072), (r - 0.002, 0.008)]
    prof = prof[:8] + sorted(prof[8:], key=lambda p: -p[0]) + [(0.0, 0.008)]
    wear = lambda co, n: tuple([0.85 + 0.15 * n3(co, 40)] * 3)
    parts = [L("plate", prof, steel, seg=40, paint=wear)]
    for i in range(3):
        a = math.radians(110 + i * 55)
        parts.append(L(f'katori{i}', [(0.0, 0.008), (0.028, 0.008), (0.031, 0.01), (0.041, 0.037), (0.0435, 0.04),
                                       (0.042, 0.0425), (0.039, 0.04), (0.027, 0.012), (0.0, 0.012)], steel, seg=32,
                       at=(math.cos(a) * 0.1, math.sin(a) * 0.1, 0), paint=wear))
    out('thali', parts)


def gas_stove():
    steel = mat('steel', '#cfd3d6', roughness=0.3, metallic=1.0)
    iron = mat('u_cast', '#1c1c1c', roughness=0.6, metallic=0.5)
    brass = mat('u_brass', '#b8862e', roughness=0.35, metallic=1.0)
    knob = mat('knob', '#1d1d1d', roughness=0.5)
    rubber = mat('u_rubber', '#2a2a2a', roughness=0.9)
    hose = mat('u_hose', '#d0601e', roughness=0.6)
    grease = lambda co, n: tuple([(0.75 if co.z > 0.09 else 0.9) + 0.15 * n3(co, 18)] * 3)
    parts = [B('body', (0.68, 0.36, 0.085), (0, 0, 0.0525), steel, bevel=0.012, seg=3, paint=grease),
             B('drip', (0.6, 0.3, 0.004), (0, 0, 0.097), mat('u_enamel', '#141414', roughness=0.25), bevel=0.003),
             B('panel', (0.64, 0.004, 0.05), (0, -0.181, 0.05), mat('u_panel', '#2b2b2b', roughness=0.4), bevel=0.002)]
    for x in (-0.17, 0.17):
        parts.append(L(f'burner{x}', [(0.0, 0.098), (0.045, 0.098), (0.05, 0.11), (0.048, 0.12), (0.0, 0.124)], brass, seg=24,
                       at=(x, 0, 0)))
        for k in range(16):  # flame ports round the cap
            a = math.tau * k / 16
            parts.append(B(f'port{x}{k}', (0.006, 0.004, 0.004), (x + math.cos(a) * 0.049, math.sin(a) * 0.049, 0.113), iron,
                           rot=(0, 0, a)))
        parts.append(L(f'cap{x}', [(0.0, 0.124), (0.03, 0.124), (0.032, 0.128), (0.0, 0.132)], iron, seg=20, at=(x, 0, 0)))
        parts.append(ring(f'trivet{x}', 0.1, 0.007, 0.112, iron, seg=24, rseg=6, at=(x, 0)))
        for k in range(5):  # cast pan-support fingers
            a = math.tau * k / 5 + 0.3
            parts.append(B(f'sup{x}{k}', (0.065, 0.012, 0.022), (x + math.cos(a) * 0.075, math.sin(a) * 0.075, 0.125), iron,
                           bevel=0.003, rot=(0, 0, a)))
        parts.append(L(f'knob{x}', [(0.0, 0.0), (0.02, 0.0), (0.021, 0.006), (0.018, 0.024), (0.0, 0.026)], knob, seg=20))
        kn = parts[-1]
        for v in kn.data.vertices:  # ribbed grip
            r = math.hypot(v.co.x, v.co.y)
            if r > 0.015:
                a = math.atan2(v.co.y, v.co.x)
                v.co.x *= 1 + 0.06 * math.cos(a * 10)
                v.co.y *= 1 + 0.06 * math.cos(a * 10)
        kn.data.transform(Matrix.Rotation(math.pi / 2, 4, 'X'))
        kn.data.transform(Matrix.Translation((x, -0.183, 0.05)))
        parts.append(B(f'pointer{x}', (0.003, 0.004, 0.014), (x, -0.209, 0.058), mat('u_white', '#eeeeee', roughness=0.5)))
    for x in (-0.3, 0.3):
        for y in (-0.15, 0.15):
            parts.append(L(f'foot{x}{y}', [(0.0, 0.0), (0.015, 0.0), (0.015, 0.012), (0.0, 0.012)], rubber, seg=12, at=(x, y, 0)))
    parts.append(C('nozzle', 0.008, (0.34, 0.05, 0.05), (0.39, 0.05, 0.05), brass, seg=10))
    parts += tube('hose', [(0.39, 0.05, 0.05), (0.45, 0.08, 0.02), (0.5, 0.2, 0.0), (0.48, 0.32, 0.0)], 0.009, hose)
    out('gas_stove', parts)


def gas_cylinder():
    red = mat('cylinder_red', '#b3201c', roughness=0.45, metallic=0.3)
    al = mat('aluminium', '#b9bcbf', roughness=0.45, metallic=1.0)
    black = mat('u_regulator', '#1a1a1a', roughness=0.4)
    hose = mat('u_hose', '#d0601e', roughness=0.6)
    white = mat('u_stencil', '#f0ece2', roughness=0.7)
    chipped = lambda co, n: tuple([(0.85 + 0.15 * n3(co, 9)) * (0.55 if n3(co, 70) > 0.55 else 1.0)] * 3)
    parts = [L('tank', [(0.0, 0.035), (0.12, 0.035), (0.145, 0.06), (0.155, 0.1), (0.155, 0.5), (0.14, 0.56), (0.09, 0.6),
                        (0.03, 0.61), (0.0, 0.61)], red, seg=48, paint=chipped)]
    parts.append(ring('seam', 0.156, 0.004, 0.3, red, seg=48, rseg=6))
    foot = L('foot', [(0.13, 0.0), (0.14, 0.0), (0.14, 0.06), (0.13, 0.06)], red, seg=48, paint=chipped)
    parts.append(foot)
    parts.append(L('collar', [(0.105, 0.58), (0.12, 0.6), (0.12, 0.72), (0.112, 0.725), (0.106, 0.72), (0.1, 0.6)], red, seg=40,
                   paint=chipped))
    for a in (0.0, math.pi):  # hand holes in the guard collar (dark cut-outs)
        parts.append(B(f'hole{a}', (0.012, 0.07, 0.035), (math.cos(a) * 0.121, math.sin(a) * 0.121, 0.68),
                       mat('u_hole', '#120a08', roughness=1.0), rot=(0, 0, a)))
    parts.append(C('valve', 0.025, (0, 0, 0.61), (0, 0, 0.66), al, seg=16))
    parts.append(L('regulator', [(0.0, 0.66), (0.045, 0.66), (0.05, 0.68), (0.048, 0.72), (0.03, 0.74), (0.0, 0.745)], black, seg=24))
    parts.append(C('reg_knob', 0.015, (0.0, -0.045, 0.7), (0.0, -0.07, 0.7), black, seg=12))
    parts += tube('hose', [(0.04, 0.0, 0.7), (0.12, 0.05, 0.73), (0.2, 0.12, 0.6), (0.22, 0.2, 0.3)], 0.009, hose)
    parts.append(text_mesh('stencil', 'LPG  14.2 KG', 0.04, white, wrap_r=0.1555, centre=(0, 0.36, 0)))
    # text_mesh works in game coordinates; it was built facing -z (game) = +y (Blender): fine for a cylinder
    out('gas_cylinder', parts)


def milk_can():
    al = mat('aluminium', '#b9bcbf', roughness=0.45, metallic=1.0)
    wear = lambda co, n: tuple([0.82 + 0.18 * n3(co, 12)] * 3)
    c = L('can', [(0.0, 0.0), (0.145, 0.0), (0.158, 0.012), (0.16, 0.03), (0.164, 0.035), (0.16, 0.04), (0.16, 0.36),
                  (0.164, 0.365), (0.16, 0.37), (0.12, 0.46), (0.078, 0.495), (0.075, 0.55), (0.082, 0.555), (0.082, 0.565),
                  (0.07, 0.565), (0.0, 0.55)], al, seg=48, paint=wear)
    dent(c, 0.003, 9.0, zmin=0.05)
    parts = [c]
    for sx in (1, -1):
        parts.append(B(f'lug{sx}', (0.02, 0.05, 0.03), (sx * 0.16, 0, 0.44), al, bevel=0.005))
        parts.append(ring(f'handle{sx}', 0.035, 0.007, 0, al, seg=16, rseg=6))
        h = parts[-1]
        h.data.transform(Matrix.Rotation(math.pi / 2, 4, 'Y'))
        h.data.transform(Matrix.Translation((sx * 0.18, 0, 0.44)))
    parts.append(L('lid', [(0.0, 0.565), (0.088, 0.565), (0.09, 0.58), (0.085, 0.6), (0.05, 0.615), (0.0, 0.62)], al, seg=40, paint=wear))
    parts.append(L('lid_knob', [(0.0, 0.62), (0.015, 0.62), (0.02, 0.64), (0.0, 0.645)], al, seg=16))
    for k in range(10):  # chain from the lid down to the shoulder
        t = k / 9
        parts.append(ring(f'chain{k}', 0.006, 0.0015, 0, al, seg=8, rseg=4))
        parts[-1].data.transform(Matrix.Rotation((k % 2) * math.pi / 2, 4, 'Z') @ Matrix.Rotation(math.pi / 2, 4, 'X'))
        parts[-1].data.transform(Matrix.Translation((0.09 + 0.04 * t, 0.0, 0.58 - 0.14 * t)))
    out('milk_can', parts)


def charpai():
    wood = tile_material('wood')
    weave = tile_material('rope_weave')
    rope = mat('rope', '#cdb07a', roughness=1.0)
    L_, W, H = 1.9, 0.9, 0.42
    grime = lambda co, n: tuple([0.75 + 0.25 * n3(co, 4)] * 3)
    parts = []
    for x in (-L_ / 2, L_ / 2):
        for y in (-W / 2, W / 2):
            parts.append(L(f'leg{x}{y}', [(0.0, 0.0), (0.04, 0.0), (0.05, 0.03), (0.052, 0.06), (0.034, 0.1), (0.04, 0.13),
                                           (0.058, 0.2), (0.058, 0.24), (0.04, 0.3), (0.036, 0.33), (0.048, 0.36), (0.05, H + 0.04),
                                           (0.045, H + 0.06), (0.0, H + 0.06)], wood, seg=16, at=(x, y, 0), paint=grime, grain='z'))
    for y in (-W / 2, W / 2):
        parts.append(B(f'rail_long{y}', (L_ + 0.14, 0.055, 0.06), (0, y, H), wood, bevel=0.008, paint=grime, grain='x'))
    for x in (-L_ / 2, L_ / 2):
        parts.append(B(f'rail_short{x}', (0.055, W + 0.14, 0.055), (x, 0, H - 0.005), wood, bevel=0.008, paint=grime, grain='y'))
    # woven bed: a gently sagging grid, alpha-cut rope weave, set on the bias like a real charpai
    bm = bmesh.new()
    nx, ny = 24, 12
    uvl = bm.loops.layers.uv.new('UVMap')
    grid = []
    for j in range(ny + 1):
        row = []
        for i in range(nx + 1):
            x = -L_ / 2 + 0.03 + (L_ - 0.06) * i / nx
            y = -W / 2 + 0.03 + (W - 0.06) * j / ny
            sag = 0.05 * math.sin(math.pi * i / nx) * math.sin(math.pi * j / ny)
            row.append(bm.verts.new((x, y, H + 0.02 - sag)))
        grid.append(row)
    tile = weave['tile_m']
    for j in range(ny):
        for i in range(nx):
            q = (grid[j][i], grid[j][i + 1], grid[j + 1][i + 1], grid[j + 1][i])
            f = bm.faces.new(q)
            f.smooth = True
            for loop in f.loops:
                x, y = loop.vert.co.x, loop.vert.co.y
                u, v = (x + y) / tile, (x - y) / tile   # 45 degrees
                loop[uvl].uv = (u, v)
    bed = _obj('bed', bm, weave, smooth_bevels=False)
    paint_vertex(bed, lambda co, n: tuple([0.85 + 0.15 * n3(co, 3)] * 3))
    parts.append(bed)
    # rope wrapped round the rails where the weave is tied, and the adwaan cords at the foot end
    for x in [(-L_ / 2 + 0.06 + k * 0.08) for k in range(23)]:
        for y in (-W / 2, W / 2):
            parts.append(ring(f'wrap{x:.2f}{y}', 0.034, 0.006, 0, rope, seg=8, rseg=4))
            parts[-1].data.transform(Matrix.Rotation(math.pi / 2, 4, 'Y'))
            parts[-1].data.transform(Matrix.Translation((x, y, H)))
    for k in range(7):
        y = -W / 2 + 0.08 + k * (W - 0.16) / 6
        parts.append(C(f'adwaan{k}', 0.006, (L_ / 2, y, H + 0.005), (L_ / 2 - 0.12, y * 0.95, H + 0.01), rope, seg=5))
    out('charpai', parts)


def paraat():
    steel = mat('steel', '#cfd3d6', roughness=0.25, metallic=1.0)
    dough = mat('dough', '#e9d3a6', roughness=0.9)
    dusted = lambda co, n: tuple([(1.25 if n3(co, 90) > 0.35 else 0.85) + 0.05 * n3(co, 9)] * 3)
    parts = [L('paraat', [(0.0, 0.0), (0.22, 0.0), (0.255, 0.015), (0.285, 0.065), (0.296, 0.072), (0.3, 0.076), (0.292, 0.078),
                          (0.282, 0.07), (0.25, 0.025), (0.0, 0.01)], steel, seg=56, paint=dusted)]
    spots = [(0, 0), (0.1, 0.03), (-0.09, 0.06), (0.04, -0.1), (-0.06, -0.08), (0.14, -0.06), (-0.15, -0.01)]
    for i, (x, y) in enumerate(spots):
        # blob() works in game coordinates: game (x, y, z) = Blender (x, z, -y)
        parts.append(blob(f'ball{i}', [((x, 0.035, -y), 0.04, (1.05, 0.75, 1.0)), ((x + 0.008, 0.05, -y + 0.004), 0.022, (1, 0.6, 1))],
                          dough, res=0.005, budget=260, paint=lambda co, n: tuple([0.92 + 0.08 * n3(co, 70)] * 3)))
    out('paraat', parts)


def handi():
    brass = mat('brass', '#b5863a', roughness=0.32, metallic=1.0)
    dal = mat('dal_surface', '#c9902e', roughness=0.55)
    steel = mat('steel', '#cfd3d6', roughness=0.25, metallic=1.0)
    tarnish = lambda co, n: tuple([(0.8 + 0.2 * n3(co, 8)) * (0.6 if co.z < 0.06 else 1.0)] * 3)
    pot = L('pot', [(0.0, 0.0), (0.12, 0.0), (0.22, 0.06), (0.25, 0.15), (0.22, 0.25), (0.17, 0.29), (0.175, 0.3), (0.183, 0.31),
                    (0.176, 0.316), (0.165, 0.31), (0.155, 0.29), (0.0, 0.28)], brass, seg=64, paint=tarnish)
    for v in pot.data.vertices:  # hammered dimples
        if math.hypot(v.co.x, v.co.y) > 0.1 and v.co.z < 0.29:
            k = abs(noise.noise(v.co * 70)) * 0.003
            r = math.hypot(v.co.x, v.co.y)
            v.co.x *= 1 - k / r
            v.co.y *= 1 - k / r
    parts = [pot]
    bm = bmesh.new()
    bmesh.ops.create_circle(bm, cap_ends=True, segments=40, radius=0.205)
    bmesh.ops.translate(bm, vec=(0, 0, 0.245), verts=bm.verts)
    surf = _obj('surface', bm, dal, smooth_bevels=False)
    surf.data.uv_layers.new(name='UVMap')
    paint_vertex(surf, lambda co, n: (1.0, 1.0, 1.0))
    parts.append(surf)
    for k in range(40):  # whole lentils and a few cumin seeds in the surface
        a = R.uniform(0, math.tau)
        r = R.uniform(0.0, 0.19)
        parts.append(sphere(f'lentil{k}', 0.006, (math.cos(a) * r, math.sin(a) * r, 0.247), mat('u_lentil', '#b07a24', roughness=0.5), seg=6))
        parts[-1].scale = (1, 1, 0.5)
    lad = [L('ladle_bowl', [(0.0, 0.0), (0.035, 0.002), (0.045, 0.02), (0.047, 0.026), (0.04, 0.024), (0.0, 0.006)], steel, seg=20)]
    lad[0].data.transform(Matrix.Translation((0.05, -0.02, 0.24)))
    lad.append(B('ladle_handle', (0.016, 0.34, 0.006), (0.05, 0.13, 0.36), steel, bevel=0.002, rot=(math.radians(35), 0, 0)))
    parts += lad
    out('handi', parts)


def chulha():
    clay = tile_material('clay')
    soot = mat('soot', '#2a1d16', roughness=1.0)
    ember = mat('embers', '#ff5a10', roughness=1.0, emission='#ff3a00', strength=4.0)
    wood = tile_material('wood')
    ash = mat('u_ash', '#8a8580', roughness=1.0)
    blacken = lambda co, n: tuple([(0.9 + 0.1 * n3(co, 6)) * (0.35 if co.z > 0.22 and abs(co.x) < 0.25 and co.y < 0.2 else 1.0)] * 3)
    parts = []
    for name, size, at in (('back', (0.52, 0.12, 0.32), (0, 0.2, 0.16)), ('left', (0.12, 0.5, 0.32), (-0.2, 0, 0.16)),
                           ('right', (0.12, 0.5, 0.32), (0.2, 0, 0.16))):
        w = B(name, size, at, clay, bevel=0.035, seg=3, paint=blacken)
        bm = bmesh.new()
        bm.from_mesh(w.data)
        bmesh.ops.subdivide_edges(bm, edges=bm.edges[:], cuts=2, use_grid_fill=True)
        bm.to_mesh(w.data)
        bm.free()
        dent(w, 0.01, 9.0, seed=len(parts))
        world_uv(w, clay['tile_m'])
        paint_vertex(w, blacken)
        parts.append(w)
    parts.append(B('floor', (0.3, 0.4, 0.03), (0, 0, 0.015), soot))
    parts.append(B('ashbed', (0.26, 0.36, 0.02), (0, 0, 0.035), ash, bevel=0.008, paint=lambda co, n: tuple([0.7 + 0.3 * n3(co, 25)] * 3)))
    for i in range(4):  # sticks pushed in from the front, burning at their tips
        y0 = -0.35
        x = -0.07 + i * 0.045
        parts.append(C(f'stick{i}', 0.014, (x * 1.6, y0, 0.05), (x, 0.08, 0.06), wood, seg=7,
                       paint=lambda co, n: tuple([(0.25 if co.y > -0.05 else 0.85)] * 3)))
    for i in range(9):
        a = R.uniform(-0.12, 0.12)
        parts.append(B(f'ember{i}', (0.05, 0.035, 0.025), (a, R.uniform(-0.05, 0.1), 0.055), ember, bevel=0.008,
                       rot=(0, 0, R.uniform(0, 3))))
    out('chulha', parts)


def tawa():
    iron = mat('iron', '#2b2622', roughness=0.5, metallic=0.8)
    steel = mat('steel', '#cfd3d6', roughness=0.3, metallic=1.0)
    flame = mat('flame', '#3d7bff', roughness=1.0, emission='#4a8cff', strength=4.0)
    knob = mat('knob', '#1d1d1d', roughness=0.5)
    seasoned = lambda co, n: tuple([0.6 + 0.4 * n3(co, 14)] * 3)
    parts = [B('stove', (0.38, 0.38, 0.085), (0, 0, 0.0475), steel, bevel=0.012, seg=3,
               paint=lambda co, n: tuple([0.8 + 0.2 * n3(co, 15)] * 3)),
             L('burner', [(0.0, 0.09), (0.055, 0.09), (0.06, 0.11), (0.0, 0.115)], iron, seg=24),
             ring('ring', 0.064, 0.006, 0.112, flame, seg=32, rseg=6)]
    for k in range(3):
        a = math.tau * k / 3
        parts.append(B(f'leg{k}', (0.06, 0.014, 0.05), (math.cos(a) * 0.12, math.sin(a) * 0.12, 0.125), iron, bevel=0.003, rot=(0, 0, a)))
    parts.append(L('tawa', [(0.0, 0.152), (0.12, 0.155), (0.2, 0.162), (0.213, 0.168), (0.216, 0.174), (0.21, 0.177), (0.198, 0.17),
                            (0.12, 0.161), (0.0, 0.158)], iron, seg=56, paint=seasoned))
    parts += tube('handle', [(0.205, 0.0, 0.172), (0.26, 0.0, 0.18), (0.3, 0.03, 0.182), (0.3, -0.03, 0.182), (0.26, 0.0, 0.18)], 0.006, iron)
    parts.append(C('knob', 0.018, (0.0, -0.19, 0.045), (0.0, -0.215, 0.045), knob, seg=14))
    out('tawa', parts)


def chakla():
    wood = tile_material('wood')
    light = lambda co, n: tuple([1.25 + 0.15 * n3(co, 6)] * 3)   # paler worked-wood top
    parts = [L('board', [(0.0, 0.04), (0.165, 0.04), (0.172, 0.047), (0.173, 0.062), (0.166, 0.07), (0.0, 0.07)], wood, seg=48,
               paint=light, uv_tile=0.5)]
    for k in range(3):
        a = math.tau * k / 3
        parts.append(L(f'foot{k}', [(0.0, 0.0), (0.024, 0.0), (0.028, 0.02), (0.022, 0.04), (0.0, 0.04)], wood, seg=12,
                       at=(math.cos(a) * 0.1, math.sin(a) * 0.1, 0)))
    belan = L('belan', [(0.0, -0.17), (0.008, -0.17), (0.012, -0.15), (0.017, -0.11), (0.019, 0.0), (0.017, 0.11), (0.012, 0.15),
                        (0.008, 0.17), (0.0, 0.17)], wood, seg=16, paint=light, grain='z')
    belan.data.transform(Matrix.Rotation(math.pi / 2, 4, 'Y'))
    belan.data.transform(Matrix.Rotation(0.3, 4, 'Z'))
    belan.data.transform(Matrix.Translation((0.0, -0.02, 0.09)))
    parts.append(belan)
    out('chakla', parts)


def matka():
    clay = tile_material('clay')
    paint = mat('paint', '#f3e9d2', roughness=0.9)
    wood = tile_material('wood')
    rope = mat('rope', '#cdb07a', roughness=1.0)
    parts = []
    # coiled rope stand: a flat spiral of rope
    pts = []
    for k in range(60):
        t = k / 59
        a = t * math.tau * 3
        r = 0.12 + 0.05 * t
        pts.append((math.cos(a) * r, math.sin(a) * r, 0.018 + 0.03 * math.sin(t * math.pi)))
    parts += tube('stand', pts, 0.016, rope, seg=6)
    parts.append(L('pot', [(0.0, 0.03), (0.12, 0.04), (0.24, 0.2), (0.25, 0.3), (0.2, 0.45), (0.13, 0.52), (0.135, 0.545), (0.145, 0.56),
                           (0.14, 0.572), (0.12, 0.572), (0.11, 0.52), (0.0, 0.5)], clay, seg=48, uv_tile=0.6,
                   paint=lambda co, n: tuple([(0.8 + 0.2 * min(1.0, co.z / 0.3)) * (0.9 + 0.1 * n3(co, 8))] * 3)))
    for z, r in ((0.3, 0.2505), (0.24, 0.244)):
        parts.append(ring(f'band{z}', r, 0.004, z, paint, seg=48, rseg=4))
    for k in range(24):  # painted dots between the bands
        a = math.tau * k / 24
        parts.append(sphere(f'dot{k}', 0.006, (math.cos(a) * 0.249, math.sin(a) * 0.249, 0.27), paint, seg=6))
    parts.append(L('madhani', [(0.0, 0.18), (0.013, 0.18), (0.014, 0.6), (0.018, 0.62), (0.018, 0.66), (0.014, 0.68), (0.014, 0.92),
                               (0.0, 0.93)], wood, seg=12, grain='z'))
    for k in range(4):  # star blades at the foot of the madhani
        a = k * math.pi / 4
        parts.append(B(f'blade{k}', (0.11, 0.012, 0.06), (0, 0, 0.21), wood, bevel=0.003, rot=(0, 0, a), grain='x'))
    parts.append(ring('rope_loop', 0.03, 0.005, 0.64, rope, seg=16, rseg=4))
    out('matka', parts)


UTENSILS = [tandoor, patila, chai_glass, thali, gas_stove, gas_cylinder, milk_can, charpai, paraat, handi, chulha, tawa,
            chakla, matka]

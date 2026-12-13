"""The player's first-person right hand and forearm, in its two grips, as pieces of public/models/fp.glb.

    python3 blender/scripts/props.py fp

Hand space (game axes): back of the hand +y, fingers toward -z, thumb on the -x side, forearm toward +z.
The hand is one smooth skin (Skin + Subdivision over a bone graph: forearm, wrist, a flat palm, four
three-jointed fingers and a thumb, curled into the grip), with fingernails, knuckle creases painted into
vertex colour, and a cream kurta sleeve with soft folds and a rolled cuff.

  hand_glass  wrapped round a glass or bowl (curl 0.75, thumb euler 0.3, 0.9, 0)
  hand_thali  under the rim of a thali, thumb pressing on top (curl 0.75, thumb 0.9, 0.5, 0)
"""
import math

import bmesh
import bpy
from mathutils import Euler, Matrix, Vector

from common import _link, material
from dhaba import T, _obj, export_named, finish, join, n3
from texbake import paint_vertex

FINGERS = [(-0.027, 0.072), (-0.009, 0.08), (0.009, 0.075), (0.026, 0.06)]   # (x at the knuckle, length)


def hand(name, curl, thumb, skin, nail, cloth):
    verts, edges, radii = [], [], []

    def add(p, r):
        verts.append(Vector(p))
        radii.append(r if isinstance(r, tuple) else (r, r))
        return len(verts) - 1

    elbow = add((0.0, -0.012, 0.34), (0.036, 0.032))
    fore = add((0.0, -0.008, 0.16), (0.031, 0.026))
    wrist = add((0.0, -0.004, 0.045), (0.03, 0.021))
    palm = add((0.0, 0.0, 0.005), (0.043, 0.018))
    edges += [(elbow, fore), (fore, wrist), (wrist, palm)]
    for x, length in FINGERS:
        k = add((x, 0.003, -0.036), (0.0125, 0.0115))       # knuckle
        edges.append((palm, k))
        segs = [length * 0.42, length * 0.32, length * 0.26]
        d = Vector((0, 0, -1))
        p = Vector((x, 0.003, -0.036))
        prev = k
        angle = 0.0
        for j, L in enumerate(segs):
            angle += curl * (0.8 if j == 2 else 1.0)
            d = Vector((0, -math.sin(angle), -math.cos(angle)))
            p = p + d * L
            r = 0.0102 * (1 - 0.07 * (j + 1))
            i = add(tuple(p), (r, r * 0.9))
            edges.append((prev, i))
            prev = i
    # thumb from the base of the palm, turned by the grip's euler, curling half as much
    rot = Euler(thumb, 'XYZ').to_matrix()
    base = Vector((-0.03, -0.006, 0.012))
    tb = add(tuple(base), (0.016, 0.014))
    edges.append((palm, tb))
    p = base
    prev = tb
    angle = 0.0
    for j, L in enumerate((0.03, 0.024, 0.02)):
        angle += curl * 0.5
        d = rot @ Vector((0, -math.sin(angle), -math.cos(angle)))
        p = p + d * L
        i = add(tuple(p), (0.0115 * (1 - 0.08 * j), 0.0105 * (1 - 0.08 * j)))
        edges.append((prev, i))
        prev = i

    me = bpy.data.meshes.new(name)
    me.from_pydata([tuple(T(*v)) for v in verts], edges, [])
    o = _link(bpy.data.objects.new(name, me))
    sk = o.modifiers.new('skin', 'SKIN')
    sk.use_smooth_shade = True
    sk.branch_smoothing = 0.7
    for i, sv in enumerate(me.skin_vertices[0].data):
        sv.radius = radii[i]
    me.skin_vertices[0].data[elbow].use_root = True
    sub = o.modifiers.new('sub', 'SUBSURF')
    sub.levels = 2
    bpy.context.view_layer.objects.active = o
    o.select_set(True)
    bpy.ops.object.convert(target='MESH')
    o.select_set(False)
    o.data.materials.append(skin)
    # skin tone: darker on the back of the hand and knuckles, lighter palm, creases at the joints
    tips = []

    def tone(co, n):
        g = Vector((co.x, co.z, -co.y))   # game coords
        f = 1.0
        nn = Vector((n.x, n.z, -n.y))
        f *= 0.92 if nn.y > 0.3 else 1.08  # back darker, palm paler
        for x, _ in FINGERS:
            if abs(g.x - x) < 0.01 and abs(g.z + 0.036) < 0.006 and nn.y > 0:
                f *= 0.85  # knuckle
        f *= 0.96 + 0.04 * n3(co, 300)
        return (f, f * 0.97, f * 0.95)
    finish(o, skin, None, tone)
    parts = [o]
    # fingernails on the backs of the fingertips
    for x, length in FINGERS:
        segs = [length * 0.42, length * 0.32, length * 0.26]
        p = Vector((x, 0.003, -0.036))
        angle = 0.0
        d = Vector((0, 0, -1))
        for j, L in enumerate(segs):
            angle += curl * (0.8 if j == 2 else 1.0)
            d = Vector((0, -math.sin(angle), -math.cos(angle)))
            p = p + d * (L if j < 2 else L * 0.55)
        up = Vector((0, math.cos(angle), -math.sin(angle)))   # back-of-finger normal
        parts.append(nail_mesh(f'{name}_nail{x}', p + up * 0.0088, d, up, nail))
    sleeve = sleeve_mesh(f'{name}_sleeve', cloth)
    parts.append(sleeve)
    return join(name, parts)


def nail_mesh(name, centre, along, up, m):
    side = along.cross(up).normalized()
    bm = bmesh.new()
    rows = []
    for j in range(3):
        t = j / 2 - 0.5
        row = []
        for k in range(4):
            s = k / 3 - 0.5
            p = centre + along * (t * 0.011) + side * (s * 0.0105) - up * (abs(s) ** 2 * 0.004)
            row.append(bm.verts.new(T(*p)))
        rows.append(row)
    for j in range(2):
        for k in range(3):
            bm.faces.new((rows[j][k], rows[j][k + 1], rows[j + 1][k + 1], rows[j + 1][k]))
    for f in bm.faces:
        f.smooth = True
    o = _obj(name, bm, m, smooth_bevels=False)
    o.data.uv_layers.new(name='UVMap')
    paint_vertex(o, lambda co, n: (1.0, 1.0, 1.0))
    return o


def sleeve_mesh(name, m):
    """A loose cotton kurta sleeve from just behind the wrist up the forearm, with folds and a rolled cuff."""
    bm = bmesh.new()
    rings = []
    nz, na = 10, 20
    for j in range(nz + 1):
        z = 0.095 + 0.26 * j / nz
        r = 0.046 + 0.006 * j / nz
        row = []
        for k in range(na):
            a = math.tau * k / na
            fold = 0.004 * math.sin(a * 3 + z * 40) + 0.003 * math.sin(a * 5 - z * 25)
            row.append(bm.verts.new(T(math.cos(a) * (r + fold), -0.01 + math.sin(a) * (r + fold) * 0.92, z)))
        rings.append(row)
    for j in range(nz):
        for k in range(na):
            bm.faces.new((rings[j][k], rings[j][(k + 1) % na], rings[j + 1][(k + 1) % na], rings[j + 1][k]))
    # rolled cuff: a fat ring at the wrist end
    cuff = []
    for j in range(5):
        b = math.pi * j / 4
        row = []
        for k in range(na):
            a = math.tau * k / na
            rr = 0.047 + 0.007 * math.sin(b)
            row.append(bm.verts.new(T(math.cos(a) * rr, -0.01 + math.sin(a) * rr * 0.92, 0.1 - 0.008 * math.cos(b))))
        cuff.append(row)
    for j in range(4):
        for k in range(na):
            bm.faces.new((cuff[j][k], cuff[j][(k + 1) % na], cuff[j + 1][(k + 1) % na], cuff[j + 1][k]))
    for f in bm.faces:
        f.smooth = True
    bm.normal_update()
    o = _obj(name, bm, m, smooth_bevels=False)
    o.data.uv_layers.new(name='UVMap')
    paint_vertex(o, lambda co, n: tuple([0.88 + 0.12 * n3(co, 60)] * 3))
    return o


def fp():
    skin = material('fp_skin', '#86563a', roughness=0.6)
    nail = material('fp_nail', '#d9a98a', roughness=0.35)
    cloth = material('fp_kurta', '#e8e2d0', roughness=0.92)
    for m in (skin, nail, cloth):
        m.use_backface_culling = False
    pieces = {
        'hand_glass': hand('hand_glass', 0.75, (0.3, 0.9, 0.0), skin, nail, cloth),
        'hand_thali': hand('hand_thali', 0.75, (0.9, 0.5, 0.0), skin, nail, cloth),
    }
    export_named('fp.glb', pieces)


FP = [fp]

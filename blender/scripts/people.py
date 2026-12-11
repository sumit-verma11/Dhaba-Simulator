"""Stylised but human characters for Highway Dhaba, built with bpy.

Each person is a real skinned character, not jointed blocks:
  * one continuous, smooth body (Skin modifier over a skeleton graph, then Subdivision Surface),
    with hands that have four fingers and a thumb, and feet;
  * a sculpted head (cranium, brow ridge, cheekbones, tapering jaw, chin, eye sockets), a nose
    with nostrils, ears with a rim and lobe, eyes with iris, pupil and a highlight, upper eyelids,
    brows and lips;
  * clothes and hair as their own smooth meshes over the body;
  * an armature the game animates, with automatic (bone-heat) skin weights so shoulders,
    elbows, hips and knees bend softly instead of hinging.

Bones (names the game uses): hips, torso, neck, head, jaw, lid_L/R, brow_L/R, lip_L/R,
upper_arm_L/R, forearm_L/R, hand_L/R, fingers_L/R, thumb_L/R, thigh_L/R, shin_L/R, foot_L/R.
'L' is the person's left (+X). The character faces -Y in Blender (+Z in the game).

Optional parts are separate meshes named 'var_<name>' (hair styles, turban, caps, beard,
moustache, glasses, jewellery, dupatta, belly...). The game shows the ones each person wears.
Recolourable materials (by name): skin, hair, beard, kurta (top), pajama (legs),
turban (headwear, dupatta, gamchha, cap), trim.
"""
import math
import os

import bmesh
import bpy
from mathutils import Matrix, Vector

from common import OUT_DIR, material

# ---------------- proportions (metres) ----------------
HIP_Z = 0.95
KNEE_Z = 0.51
ANKLE_Z = 0.085
WAIST_Z = 1.08
CHEST_Z = 1.27
SHOULDER_Z = 1.41
NECK_Z = 1.46
HEAD_C = 1.61  # centre of the head
SHOULDER_X = 0.185
ELBOW = (0.225, 0.015, 1.15)
WRIST = (0.25, 0.0, 0.915)
HIP_X = 0.09
ARM_SPREAD = 0.06  # the rest pose holds the arms a little away from the body (clear of loose clothes)


def spread(co):
    """Moves a point on an arm outward for the rest pose (arms angled ~12 degrees from the sides)."""
    x, y, z = co
    if abs(x) > 0.17 and z < SHOULDER_Z - 0.05:
        x += math.copysign(ARM_SPREAD * (SHOULDER_Z - 0.05 - z) / 0.5, x)
    return (x, y, z)


# ---------------- low-level helpers ----------------

def link(obj):
    bpy.context.scene.collection.objects.link(obj)
    return obj


def select_only(*objs):
    bpy.ops.object.select_all(action='DESELECT')
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]


def apply_modifiers(obj):
    select_only(obj)
    bpy.ops.object.convert(target='MESH')
    return obj


def smooth(obj):
    for p in obj.data.polygons:
        p.use_smooth = True
    return obj


def skin_mesh(name, verts, edges, radii, mat, subdiv=2):
    """A smooth organic mesh from a graph: each vertex has a radius (rx, ry); edges become limbs."""
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(verts, edges, [])
    obj = link(bpy.data.objects.new(name, mesh))
    mod = obj.modifiers.new('skin', 'SKIN')
    mod.use_smooth_shade = True
    mod.branch_smoothing = 0.6
    for i, r in enumerate(radii):
        sv = mesh.skin_vertices[0].data[i]
        sv.radius = r
        sv.use_root = i == 0
    if subdiv:
        sub = obj.modifiers.new('sub', 'SUBSURF')
        sub.levels = subdiv
        sub.render_levels = subdiv
    apply_modifiers(obj)
    obj.data.materials.append(mat)
    return smooth(obj)


class Graph:
    """A skin-modifier graph: named points with radii, joined by edges."""

    def __init__(self):
        self.v, self.r, self.e, self.idx = [], [], [], {}

    def p(self, key, co, r):
        if isinstance(r, (int, float)):
            r = (r, r)
        self.idx[key] = len(self.v)
        self.v.append(spread(co))
        self.r.append(r)
        return key

    def chain(self, *keys):
        for a, b in zip(keys, keys[1:]):
            self.e.append((self.idx[a], self.idx[b]))

    def build(self, name, mat, subdiv=2):
        return skin_mesh(name, self.v, self.e, self.r, mat, subdiv)


def curve(name, points, radii, mat, subdiv=1):
    """A tube along points (brows, moustaches, straps, frames)."""
    g = Graph()
    keys = [g.p(i, p, r) for i, (p, r) in enumerate(zip(points, radii))]
    g.chain(*keys)
    return g.build(name, mat, subdiv)


def ribbon(name, points, width, mat, thickness=0.004, axis=(0, 0.0, 0)):
    """A flat strip of cloth along points, lying flat against the body (its face points away from
    the vertical axis through `axis`): dupattas, gamchhas, straps."""
    pts = [Vector(p) for p in points]
    widths = width if isinstance(width, (list, tuple)) else [width] * len(pts)
    verts, faces = [], []
    for i, p in enumerate(pts):
        t = (pts[min(i + 1, len(pts) - 1)] - pts[max(i - 1, 0)]).normalized()
        out = Vector((p.x - axis[0], p.y - axis[1], 0))
        out = out.normalized() if out.length > 1e-6 else Vector((0, -1, 0))
        out = (out - t * out.dot(t)).normalized()
        side = t.cross(out).normalized()
        verts += [tuple(p + side * widths[i] / 2), tuple(p - side * widths[i] / 2)]
        if i:
            a = 2 * (i - 1)
            faces.append((a, a + 1, a + 3, a + 2))
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(verts, [], faces)
    obj = link(bpy.data.objects.new(name, mesh))
    obj.data.materials.append(mat)
    sub = obj.modifiers.new('sub', 'SUBSURF')
    sub.levels = 2
    apply_modifiers(obj)
    solidify(obj, thickness)
    return smooth(obj)


def uv_sphere(name, r, loc, mat, segments=24, rings=16, scale=(1, 1, 1)):
    if r < 0.025:  # small parts need fewer segments
        segments, rings = min(segments, 14), min(rings, 10)
    mesh = bpy.data.meshes.new(name)
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=segments, v_segments=rings, radius=r)
    bmesh.ops.scale(bm, vec=scale, verts=bm.verts)
    bmesh.ops.translate(bm, vec=loc, verts=bm.verts)
    bm.to_mesh(mesh)
    bm.free()
    obj = link(bpy.data.objects.new(name, mesh))
    obj.data.materials.append(mat)
    return smooth(obj)


def ring(name, major, minor, loc, mat, rot=(0, 0, 0), scale=(1, 1, 1), seg=32, mseg=8):
    """A closed torus (collars, cuffs, belts, bangles, spectacle rims)."""
    if major < 0.05:
        seg, mseg = min(seg, 20), min(mseg, 6)
    mesh = bpy.data.meshes.new(name)
    bm = bmesh.new()
    rings = []
    for i in range(seg):
        a = math.tau * i / seg
        rr = []
        for j in range(mseg):
            b = math.tau * j / mseg
            r = major + minor * math.cos(b)
            rr.append(bm.verts.new((r * math.cos(a), r * math.sin(a), minor * math.sin(b))))
        rings.append(rr)
    for i in range(seg):
        r0, r1 = rings[i], rings[(i + 1) % seg]
        for j in range(mseg):
            bm.faces.new((r0[j], r0[(j + 1) % mseg], r1[(j + 1) % mseg], r1[j]))
    m = Matrix.LocRotScale(Vector(loc), (Matrix.Rotation(rot[0], 4, 'X') @ Matrix.Rotation(rot[1], 4, 'Y') @ Matrix.Rotation(rot[2], 4, 'Z')).to_quaternion(),
                           Vector(scale))
    bmesh.ops.transform(bm, matrix=m, verts=bm.verts)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(mesh)
    bm.free()
    obj = link(bpy.data.objects.new(name, mesh))
    obj.data.materials.append(mat)
    return smooth(obj)


def edit_verts(obj, fn):
    """Move every vertex: fn(Vector) -> Vector (object space)."""
    for v in obj.data.vertices:
        v.co = fn(v.co.copy())
    obj.data.update()
    return obj


def bisect_keep(obj, co, normal, keep_above=True):
    """Cut a mesh with a plane and keep one side (hairlines, beards, caps)."""
    bm = bmesh.new()
    bm.from_mesh(obj.data)
    geom = bm.verts[:] + bm.edges[:] + bm.faces[:]
    bmesh.ops.bisect_plane(bm, geom=geom, plane_co=co, plane_no=normal, clear_inner=keep_above, clear_outer=not keep_above)
    bm.to_mesh(obj.data)
    bm.free()
    return obj


def solidify(obj, thickness):
    mod = obj.modifiers.new('solid', 'SOLIDIFY')
    mod.thickness = thickness
    mod.offset = 1.0
    apply_modifiers(obj)
    return obj


def join(name, objs):
    select_only(*objs)
    bpy.ops.object.join()
    o = bpy.context.view_layer.objects.active
    o.name = name
    o.data.name = name
    return o


def decimate(obj, ratio, where=None):
    """Collapse-decimate a mesh, or only the vertices where(Vector) is true (keeps triangle budgets)."""
    mod = obj.modifiers.new('dec', 'DECIMATE')
    mod.ratio = ratio
    mod.use_collapse_triangulate = False
    if where:
        g = obj.vertex_groups.new(name='_dec')
        g.add([v.index for v in obj.data.vertices if where(v.co)], 1.0, 'REPLACE')
        mod.vertex_group = '_dec'
        mod.vertex_group_factor = 1.0
    apply_modifiers(obj)
    if where:
        obj.vertex_groups.remove(obj.vertex_groups['_dec'])
    return smooth(obj)


def delete_verts(obj, pred):
    """Delete the vertices where pred(Vector) is true (opens garment ends where a limb passes through)."""
    bm = bmesh.new()
    bm.from_mesh(obj.data)
    bmesh.ops.delete(bm, geom=[v for v in bm.verts if pred(v.co)], context='VERTS')
    bm.to_mesh(obj.data)
    bm.free()
    obj.data.update()
    return obj


def bvh(objs):
    from mathutils.bvhtree import BVHTree
    bm = bmesh.new()
    for o in objs:
        bm.from_mesh(o.data)
    bm.normal_update()
    tree = BVHTree.FromBMesh(bm)
    bm.free()
    return tree


def push_out(obj, under, margin):
    """Move every vertex of a garment that is inside (or too close to) what it covers out to `margin` above it."""
    tree = bvh(under)
    moved = 0
    for v in obj.data.vertices:
        p, n, _i, _d = tree.find_nearest(v.co)
        if p is None:
            continue
        depth = (v.co - p).dot(n)
        if depth < margin:
            v.co = p + n * margin
            moved += 1
    obj.data.update()
    return moved


def cull_hidden(obj, covers, reach=0.06):
    """Delete the faces of `obj` hidden under `covers` (rays out along the normal hit them within reach)."""
    tree = bvh(covers)
    bm = bmesh.new()
    bm.from_mesh(obj.data)
    bm.normal_update()
    hidden = set()
    for v in bm.verts:
        hit = tree.ray_cast(v.co + v.normal * 0.001, v.normal, reach)
        if hit[0] is not None:
            # look around too, so the edges of openings stay
            ok = True
            for t in (Vector((1, 0, 0)), Vector((0, 0, 1)), Vector((0, 1, 0))):
                side = (v.normal + t.cross(v.normal) * 0.7).normalized()
                if tree.ray_cast(v.co + v.normal * 0.001, side, reach * 1.5)[0] is None:
                    ok = False
                    break
            if ok:
                hidden.add(v.index)
    bmesh.ops.delete(bm, geom=[f for f in bm.faces if all(v.index in hidden for v in f.verts)], context='FACES_ONLY')
    loose = [v for v in bm.verts if not v.link_faces]
    bmesh.ops.delete(bm, geom=loose, context='VERTS')
    bm.to_mesh(obj.data)
    bm.free()
    obj.data.update()


def extent_at(obj, z, band=0.015):
    """Half width and half depth of a mesh around height z (to fit bands and collars)."""
    pts = [v.co for v in obj.data.vertices if abs(v.co.z - z) < band]
    if not pts:
        return 0.1, 0.07
    return max(abs(p.x) for p in pts), max(abs(p.y) for p in pts)


def smoothstep(e0, e1, x):
    t = max(0.0, min(1.0, (x - e0) / (e1 - e0)))
    return t * t * (3 - 2 * t)


# ---------------- the armature ----------------

BONES = [
    # name, head, tail, parent, weighted automatically (False: the face, weighted by hand)
    ('hips', (0, 0, HIP_Z - 0.02), (0, 0, WAIST_Z), None, True),
    ('torso', (0, 0, WAIST_Z), (0, 0, SHOULDER_Z), 'hips', True),
    ('neck', (0, 0.005, SHOULDER_Z + 0.02), (0, 0.005, NECK_Z + 0.06), 'torso', True),
    ('head', (0, 0.005, NECK_Z + 0.06), (0, 0.005, HEAD_C + 0.13), 'neck', True),
    ('jaw', (0, 0.01, HEAD_C - 0.03), (0, -0.07, HEAD_C - 0.09), 'head', False),
    ('lid_L', (0.037, -0.068, HEAD_C + 0.012), (0.037, -0.1, HEAD_C + 0.012), 'head', False),
    ('lid_R', (-0.037, -0.068, HEAD_C + 0.012), (-0.037, -0.1, HEAD_C + 0.012), 'head', False),
    ('brow_L', (0.038, -0.086, HEAD_C + 0.045), (0.038, -0.11, HEAD_C + 0.045), 'head', False),
    ('brow_R', (-0.038, -0.086, HEAD_C + 0.045), (-0.038, -0.11, HEAD_C + 0.045), 'head', False),
    ('lip_L', (0, -0.082, HEAD_C - 0.056), (0.026, -0.082, HEAD_C - 0.056), 'head', False),
    ('lip_R', (0, -0.082, HEAD_C - 0.056), (-0.026, -0.082, HEAD_C - 0.056), 'head', False),
]
for _s, _x in (('L', 1), ('R', -1)):
    BONES += [
        (f'upper_arm_{_s}', (_x * SHOULDER_X, 0, SHOULDER_Z - 0.01), (_x * ELBOW[0], ELBOW[1], ELBOW[2]), 'torso', True),
        (f'forearm_{_s}', (_x * ELBOW[0], ELBOW[1], ELBOW[2]), (_x * WRIST[0], WRIST[1], WRIST[2]), f'upper_arm_{_s}', True),
        (f'hand_{_s}', (_x * WRIST[0], WRIST[1], WRIST[2]), (_x * 0.256, 0.0, 0.85), f'forearm_{_s}', True),
        (f'fingers_{_s}', (_x * 0.256, 0.0, 0.85), (_x * 0.258, 0.0, 0.77), f'hand_{_s}', True),
        (f'thumb_{_s}', (_x * 0.244, -0.024, 0.89), (_x * 0.24, -0.055, 0.83), f'hand_{_s}', True),
        (f'thigh_{_s}', (_x * HIP_X, 0, HIP_Z - 0.03), (_x * 0.095, 0, KNEE_Z), 'hips', True),
        (f'shin_{_s}', (_x * 0.095, 0, KNEE_Z), (_x * 0.095, 0.01, ANKLE_Z), f'thigh_{_s}', True),
        (f'foot_{_s}', (_x * 0.095, 0.01, ANKLE_Z), (_x * 0.095, -0.13, 0.02), f'shin_{_s}', True),
    ]
FACE_BONES = [b[0] for b in BONES if not b[4]]


def make_armature():
    data = bpy.data.armatures.new('rig')
    arm = link(bpy.data.objects.new('rig', data))
    select_only(arm)
    bpy.ops.object.mode_set(mode='EDIT')
    eb = {}
    for name, head, tail, parent, _ in BONES:
        b = data.edit_bones.new(name)
        b.head, b.tail, b.roll = spread(head), spread(tail), 0
        if parent:
            b.parent = eb[parent]
            b.use_connect = False
        eb[name] = b
    bpy.ops.object.mode_set(mode='OBJECT')
    return arm


def bind_auto(arm, objs):
    """Skin to the body bones with bone-heat automatic weights (the face bones are left out)."""
    for n in FACE_BONES:
        arm.data.bones[n].use_deform = False
    for o in objs:
        select_only(o)
        arm.select_set(True)
        bpy.context.view_layer.objects.active = arm
        bpy.ops.object.parent_set(type='ARMATURE_AUTO')
        if not o.vertex_groups:
            print(f'  warning: automatic weights failed for {o.name}; using nearest bones')
            nearest_bones(arm, o)
    for n in FACE_BONES:
        arm.data.bones[n].use_deform = True


def nearest_bones(arm, obj):
    """Fallback weights: each vertex follows the nearest body bone segment."""
    segs = [(n, Vector(spread(h)), Vector(spread(t))) for n, h, t, _p, d in BONES if d]
    groups = {n: obj.vertex_groups.get(n) or obj.vertex_groups.new(name=n) for n, *_ in segs}
    for v in obj.data.vertices:
        best, bd = None, 1e9
        for n, h, t in segs:
            ab = t - h
            k = max(0.0, min(1.0, (v.co - h).dot(ab) / max(ab.length_squared, 1e-9)))
            d = (h + ab * k - v.co).length
            if d < bd:
                best, bd = n, d
        groups[best].add([v.index], 1.0, 'REPLACE')
    if not any(m.type == 'ARMATURE' for m in obj.modifiers):
        obj.parent = arm
        mod = obj.modifiers.new('rig', 'ARMATURE')
        mod.object = arm


def bind_rigid(arm, obj, bone, weights=None, rest='head'):
    """Skin a part to one bone, or by weights(Vector)->0..1 with the remainder on `rest`."""
    obj.parent = arm
    mod = obj.modifiers.new('rig', 'ARMATURE')
    mod.object = arm
    g = obj.vertex_groups.new(name=bone)
    if weights is None:
        g.add([v.index for v in obj.data.vertices], 1.0, 'REPLACE')
        return obj
    r = obj.vertex_groups.get(rest) or obj.vertex_groups.new(name=rest)
    for v in obj.data.vertices:
        w = max(0.0, min(1.0, weights(v.co)))
        if w > 0:
            g.add([v.index], w, 'REPLACE')
        if w < 1:
            r.add([v.index], 1 - w, 'REPLACE')
    return obj


# ---------------- body and head ----------------

STYLES = {
    'trucker': dict(build=1.06, top='kurta', legs='pajama', feet='jutti', skin='#9c6a45', top_c='#3d6fb6', legs_c='#e9e4d8', head_c='#e67e22'),
    'man': dict(build=1.0, top='shirt', legs='trousers', feet='shoes', skin='#9c6a45', top_c='#e8e2d0', legs_c='#3b3f4a', head_c='#e67e22'),
    'woman': dict(build=0.92, top='kameez', legs='salwar', feet='chappal', skin='#a87250', top_c='#c2185b', legs_c='#f3e5f5', head_c='#ffb300'),
    'student': dict(build=0.95, top='tshirt', legs='jeans', feet='sneakers', skin='#9c6a45', top_c='#1e88e5', legs_c='#34495e', head_c='#c62828'),
    'kid': dict(build=0.9, top='tshirt', legs='shorts', feet='sneakers', skin='#a5704b', top_c='#fbc02d', legs_c='#5d4037', head_c='#e53935'),
    'chotu': dict(build=0.86, top='vest', legs='shorts', feet='chappal', skin='#8d5c3a', top_c='#f2efe6', legs_c='#5d6d7e', head_c='#d32f2f'),
}


def body_graph(b, female):
    """The body as a skin graph: torso, neck, arms with hands and fingers, legs with feet."""
    g = Graph()
    g.p('pelvis', (0, 0, HIP_Z), (0.152 * b * (1.08 if female else 1), 0.102 * b))
    g.p('belly', (0, -0.004, WAIST_Z - 0.04), (0.138 * b, 0.097 * b))
    g.p('waist', (0, 0, WAIST_Z + 0.05), ((0.118 if female else 0.133) * b, 0.09 * b))
    g.p('ribs', (0, 0, CHEST_Z - 0.03), (0.152 * b, 0.102 * b))
    g.p('chest', (0, 0, CHEST_Z + 0.07), ((0.155 if female else 0.167) * b, (0.108 if female else 0.102) * b))
    g.p('collar', (0, 0.008, SHOULDER_Z + 0.01), (0.125 * b, 0.075 * b))  # trapezius slope
    g.p('neck', (0, 0.012, NECK_Z + 0.02), (0.06, 0.06))
    g.p('neck_top', (0, 0.012, NECK_Z + 0.09), (0.052, 0.054))
    g.chain('pelvis', 'belly', 'waist', 'ribs', 'chest', 'collar', 'neck', 'neck_top')
    for s, x in (('L', 1), ('R', -1)):
        g.p(f'sh{s}', (x * SHOULDER_X * b, 0.0, SHOULDER_Z - 0.012), (0.05, 0.05))
        g.p(f'bi{s}', (x * (SHOULDER_X + 0.018) * b, 0.004, SHOULDER_Z - 0.12), (0.044, 0.046))
        g.p(f'el{s}', (x * ELBOW[0], ELBOW[1], ELBOW[2]), (0.036, 0.037))
        g.p(f'fa{s}', (x * 0.237, 0.008, 1.04), (0.035, 0.033))
        g.p(f'wr{s}', (x * WRIST[0], WRIST[1], WRIST[2]), (0.025, 0.02))
        g.p(f'palm{s}', (x * 0.255, -0.002, 0.872), (0.018, 0.038))  # thin across, wide front-to-back
        g.chain('chest', f'sh{s}', f'bi{s}', f'el{s}', f'fa{s}', f'wr{s}', f'palm{s}')
        for i, fy in enumerate((-0.028, -0.01, 0.008, 0.024)):  # index, middle, ring, little
            ln = (0.068, 0.076, 0.072, 0.058)[i]
            g.p(f'k{s}{i}', (x * 0.257, fy, 0.842), 0.0102)
            g.p(f'm{s}{i}', (x * 0.259, fy * 1.05 - 0.003, 0.842 - ln * 0.55), 0.0092)
            g.p(f't{s}{i}', (x * 0.258, fy * 1.1 - 0.009, 0.842 - ln), 0.0082)
            g.chain(f'palm{s}', f'k{s}{i}', f'm{s}{i}', f't{s}{i}')
        g.p(f'th1{s}', (x * 0.245, -0.028, 0.886), 0.0118)
        g.p(f'th2{s}', (x * 0.241, -0.046, 0.858), 0.0102)
        g.p(f'th3{s}', (x * 0.24, -0.054, 0.834), 0.0088)
        g.chain(f'wr{s}', f'th1{s}', f'th2{s}', f'th3{s}')
        g.p(f'hip{s}', (x * HIP_X * b, 0, HIP_Z - 0.06), (0.078 * b, 0.082 * b))
        g.p(f'th{s}', (x * 0.092 * b, -0.008, (HIP_Z + KNEE_Z) / 2), (0.064 * b, 0.068 * b))
        g.p(f'kn{s}', (x * 0.095, 0, KNEE_Z), (0.049, 0.051))
        g.p(f'calf{s}', (x * 0.095, 0.012, KNEE_Z - 0.14), (0.047, 0.053))
        g.p(f'an{s}', (x * 0.095, 0.01, ANKLE_Z + 0.02), (0.031, 0.033))
        g.p(f'heel{s}', (x * 0.095, 0.03, 0.035), (0.032, 0.029))
        g.p(f'ball{s}', (x * 0.097, -0.095, 0.025), (0.041, 0.021))
        g.p(f'toe{s}', (x * 0.099, -0.145, 0.022), (0.032, 0.017))
        g.chain('pelvis', f'hip{s}', f'th{s}', f'kn{s}', f'calf{s}', f'an{s}', f'heel{s}')
        g.chain(f'an{s}', f'ball{s}', f'toe{s}')
    return g


def head_mesh(skin, female, kid):
    """A sculpted head: cranium, brow ridge, cheekbones, tapered jaw and chin, eye sockets."""
    h = uv_sphere('head', 0.1, (0, 0, 0), skin, segments=36, rings=28)
    c = Vector((0, 0.0, HEAD_C))
    taper = 0.21 if (female or kid) else 0.16

    def shape(v):
        x, y, z = v.x * 0.92, v.y * 1.02, v.z * 1.1
        if y > 0:
            y *= 1.08  # a rounder back of the skull
        t = smoothstep(0.0, -0.11, z)  # 0 at the eyes, 1 at the chin
        x *= 1 - taper * t
        if not (female or kid):  # a firmer jaw line
            x *= 1 + 0.06 * math.exp(-((z + 0.07) / 0.025) ** 2)
        z -= 0.008 * math.exp(-(x / 0.03) ** 2) * smoothstep(-0.08, -0.105, z) * (1 if y < 0 else 0)  # chin
        if y < 0:
            y *= 1 - 0.08 * t
        # cheekbones: a little fuller under the outer eyes
        cheek = math.exp(-(((abs(x) - 0.055) / 0.025) ** 2 + ((z + 0.012) / 0.028) ** 2))
        if y < 0:
            y -= 0.007 * cheek
            # eye sockets: shallow hollows where the eyes sit
            for ex in (0.037, -0.037):
                y += 0.011 * math.exp(-(((x - ex) / 0.019) ** 2 + ((z - 0.012) / 0.015) ** 2))
            # brow ridge
            y -= 0.006 * math.exp(-((z - 0.038) / 0.011) ** 2) * math.exp(-(x / 0.065) ** 2)
            # a flatter face than a ball
            if y < -0.062:
                y = -0.062 + (y + 0.062) * 0.7
        return Vector((x, y, z)) + c

    return edit_verts(h, shape)


FACE = {}


def face_y(x, z, fallback=-0.08):
    """Depth (y) of the current head's front surface at x, height HEAD_C+z (set by build_person)."""
    tree = FACE.get('tree')
    if tree is None:
        return fallback
    hit = tree.ray_cast(Vector((x, -1.0, HEAD_C + z)), Vector((0, 1, 0)))
    return hit[0].y if hit[0] is not None else fallback


def face_parts(mats, female, head):
    """Nose, ears, eyes, lids, brows, lips and the mouth, placed on the sculpted head's surface.
    Returns {bone: [objects]}."""
    hc = HEAD_C
    skin = mats['skin']
    tree = bvh([head])

    def fy(x, z):
        """Depth (y) of the face surface at x, height hc+z."""
        hit = tree.ray_cast(Vector((x, -1.0, hc + z)), Vector((0, 1, 0)))
        return hit[0].y if hit[0] is not None else -0.08

    parts = {'head': [], 'jaw': [], 'lid_L': [], 'lid_R': [], 'brow_L': [], 'brow_R': [], 'lips': []}
    # nose: bridge, rounded tip, the wings of the nostrils and the dark of the nostrils
    ny = fy(0, -0.026)
    parts['head'] += [
        uv_sphere('nose_bridge', 0.0095, (0, fy(0, -0.008) + 0.0005, hc - 0.008), skin, 16, 12, scale=(1.0, 0.85, 1.45)),
        uv_sphere('nose_tip', 0.0102, (0, ny - 0.0055, hc - 0.025), skin, 16, 12, scale=(1.0, 0.85, 0.85)),
        *[uv_sphere(f'nostril{sx}', 0.0062, (sx * 0.0105, ny - 0.0005, hc - 0.029), skin, 12, 8, scale=(1.0, 1.0, 0.8)) for sx in (-1, 1)],
        *[uv_sphere(f'nosehole{sx}', 0.003, (sx * 0.0062, ny - 0.0035, hc - 0.0338), mats['dark'], 8, 6, scale=(1.2, 1.3, 0.45)) for sx in (-1, 1)],
    ]
    # ears: rim, bowl and lobe
    for sx in (-1, 1):
        parts['head'] += [
            ring(f'ear{sx}', 0.021, 0.0055, (sx * 0.091, 0.012, hc - 0.004), skin, rot=(0, math.pi / 2, 0), scale=(1.4, 0.75, 1), seg=20, mseg=8),
            uv_sphere(f'earbowl{sx}', 0.019, (sx * 0.088, 0.012, hc - 0.004), skin, 12, 8, scale=(0.35, 0.7, 1.3)),
            uv_sphere(f'lobe{sx}', 0.0085, (sx * 0.091, 0.009, hc - 0.036), skin, 10, 8),
        ]
    ez = 0.012
    for s, sx in (('L', 1), ('R', -1)):
        ex = sx * 0.036
        ey = fy(ex, ez) + 0.0085  # eyeball centre, set into its socket
        front = ey - 0.0155
        # eye: white, iris, pupil and a highlight
        parts['head'] += [
            uv_sphere(f'eye{s}', 0.0155, (ex, ey, hc + ez), mats['eye_white'], 20, 14),
            uv_sphere(f'iris{s}', 0.0082, (ex, front + 0.0022, hc + ez), mats['iris'], 16, 10, scale=(1, 0.45, 1)),
            uv_sphere(f'pupil{s}', 0.0041, (ex, front + 0.0004, hc + ez), mats['dark'], 10, 8, scale=(1, 0.4, 1)),
            uv_sphere(f'shine{s}', 0.0014, (ex + sx * 0.003, front - 0.0006, hc + ez + 0.004), mats['eye_white'], 6, 4),
        ]
        # upper lid: a shell a touch larger than the eye over its top; the lid bone rotates it down to blink
        lid = uv_sphere(f'lid{s}', 0.0168, (ex, ey, hc + ez), skin, 20, 14)
        bisect_keep(lid, (ex, ey, hc + ez + 0.006), (0, 0.35, 1), keep_above=True)
        parts[f'lid_{s}'].append(solidify(lid, 0.0015))
        # a soft lower lid line
        low = uv_sphere(f'lowlid{s}', 0.0163, (ex, ey, hc + ez), skin, 20, 14)
        bisect_keep(low, (ex, ey, hc + ez - 0.009), (0, -0.2, 1), keep_above=False)
        parts['head'].append(low)
        # brow: an arched tube of hair, thicker at the inner end
        pts = []
        for d, z in ((-0.017, 0.036), (-0.006, 0.0415), (0.006, 0.0435), (0.019, 0.0385)):  # inner end lowest, a soft arch
            x = ex + sx * d
            pts.append((x, fy(x, z) - 0.002, hc + z))
        thick = 1.25 if not female else 0.85
        parts[f'brow_{s}'].append(curve(f'brow{s}', pts, [(0.0048 * thick, 0.003), (0.0046 * thick, 0.0028), (0.0038 * thick, 0.0025), (0.0026, 0.0018)],
                                        mats['hair']))
    # lips: the upper lip on the head (its corners follow lip_L/R to smile); the lower lip and chin on the jaw
    uy, ly = fy(0, -0.05), fy(0, -0.059)
    parts['lips'].append(uv_sphere('lip_upper', 0.019, (0, uy - 0.0005, hc - 0.05), mats['lips'], 20, 10, scale=(1.0, 0.26, 0.22 if female else 0.15)))
    parts['jaw'] += [
        uv_sphere('lip_lower', 0.017, (0, ly - 0.0005, hc - 0.058), mats['lips'], 20, 10, scale=(0.95, 0.28, 0.27 if female else 0.2)),
        uv_sphere('mouth_inside', 0.016, (0, ly + 0.006, hc - 0.054), mats['dark'], 16, 10, scale=(1.0, 0.5, 0.5)),
    ]
    return parts


# ---------------- clothes ----------------

def top_graph(kind, b, female):
    """A garment over the torso and arms, a little larger than the body."""
    g = Graph()
    hem = {'kurta': 0.6, 'kameez': 0.5, 'shirt': 0.86, 'tshirt': 0.88, 'vest': 0.9}[kind]
    flare = {'kurta': 0.235, 'kameez': 0.25, 'shirt': 0.192, 'tshirt': 0.19, 'vest': 0.182}[kind] * b
    g.p('hem', (0, 0, hem - 0.09), (flare * 1.05, flare * 0.76))  # cut off at `hem` later, leaving an open, flared edge
    pts = ['hem']
    if hem < HIP_Z - 0.1:
        g.p('hip', (0, 0, HIP_Z - 0.02), (0.19 * b, 0.132 * b))
        pts.append('hip')
    g.p('belly', (0, -0.005, WAIST_Z - 0.04), (0.152 * b, 0.112 * b))
    g.p('waist', (0, 0, WAIST_Z + 0.05), ((0.136 if female else 0.148) * b, 0.104 * b))
    g.p('ribs', (0, 0, CHEST_Z - 0.03), (0.165 * b, 0.115 * b))
    g.p('chest', (0, 0, CHEST_Z + 0.07), ((0.17 if female else 0.18) * b, (0.121 if female else 0.115) * b))
    g.p('collar', (0, 0.005, SHOULDER_Z + 0.005), (0.126 * b, 0.083 * b))
    g.p('neck', (0, 0.008, NECK_Z - 0.005), (0.06, 0.062))
    pts += ['belly', 'waist', 'ribs', 'chest', 'collar', 'neck']
    g.chain(*pts)
    sleeve = {'kurta': 'long', 'kameez': 'long', 'shirt': 'long', 'tshirt': 'short', 'vest': 'none'}[kind]
    for s, x in (('L', 1), ('R', -1)):
        if sleeve == 'none':
            g.p(f'sh{s}', (x * (SHOULDER_X - 0.03) * b, 0.0, SHOULDER_Z - 0.02), (0.03, 0.04))
            g.chain('chest', f'sh{s}')
            continue
        g.p(f'sh{s}', (x * SHOULDER_X * b, 0.0, SHOULDER_Z - 0.012), (0.06, 0.06))
        g.p(f'bi{s}', (x * (SHOULDER_X + 0.018) * b, 0.004, SHOULDER_Z - 0.12), (0.055, 0.057))
        g.chain('chest', f'sh{s}', f'bi{s}')
        if sleeve == 'long':
            g.p(f'el{s}', (x * ELBOW[0], ELBOW[1], ELBOW[2]), (0.048, 0.049))
            g.p(f'fa{s}', (x * 0.237, 0.008, 1.04), (0.045, 0.043))
            g.p(f'cuff{s}', (x * 0.248, 0.002, 0.935), (0.038, 0.034))
            g.chain(f'bi{s}', f'el{s}', f'fa{s}', f'cuff{s}')
    return g


def legs_graph(kind, b):
    g = Graph()
    loose = kind in ('pajama', 'salwar')
    g.p('waist', (0, 0, WAIST_Z), (0.148 * b, 0.105 * b))
    g.p('pelvis', (0, 0, HIP_Z), (0.165 * b, 0.115 * b))
    g.chain('waist', 'pelvis')
    for s, x in (('L', 1), ('R', -1)):
        g.p(f'hip{s}', (x * HIP_X * b, 0, HIP_Z - 0.07), (0.09 * b, 0.094 * b))
        if kind == 'shorts':
            g.p(f'end{s}', (x * 0.093, -0.005, KNEE_Z + 0.12), (0.068, 0.07))
            g.chain('pelvis', f'hip{s}', f'end{s}')
            continue
        g.p(f'th{s}', (x * 0.093 * b, -0.008, (HIP_Z + KNEE_Z) / 2), ((0.083 if loose else 0.072) * b, (0.086 if loose else 0.076) * b))
        g.p(f'kn{s}', (x * 0.095, 0, KNEE_Z), (0.073 if loose else 0.058, 0.076 if loose else 0.06))
        g.p(f'calf{s}', (x * 0.095, 0.01, KNEE_Z - 0.16), (0.068 if loose else 0.055, 0.07 if loose else 0.058))
        g.p(f'ank{s}', (x * 0.095, 0.01, ANKLE_Z + 0.05), (0.04 if loose else 0.048, 0.042 if loose else 0.05))
        g.chain('pelvis', f'hip{s}', f'th{s}', f'kn{s}', f'calf{s}', f'ank{s}')
    return g


def footwear(kind, mats):
    """Shoes, sneakers, juttis or chappals, each skinned to its foot bone."""
    out = {'foot_L': [], 'foot_R': []}
    for s, x in (('L', 1), ('R', -1)):
        fx = x * 0.097
        if kind == 'chappal':
            sole = uv_sphere(f'sole{s}', 0.05, (fx, -0.055, 0.006), mats['chappal'], 20, 8, scale=(0.95, 2.1, 0.12))
            strap = curve(f'strap{s}', [(fx - 0.035, -0.07, 0.012), (fx - 0.02, -0.075, 0.038), (fx + 0.02, -0.075, 0.038), (fx + 0.035, -0.07, 0.012)],
                          [(0.006, 0.004)] * 4, mats['strap'])
            out[f'foot_{s}'] += [sole, strap]
            continue
        col = mats[f'shoe_{kind}']
        g = Graph()
        g.p('top', (fx, 0.0, ANKLE_Z + 0.025), (0.036, 0.038))
        g.p('heel', (fx, 0.03, 0.045), (0.042, 0.04))
        g.p('mid', (fx, -0.05, 0.035), (0.047, 0.035))
        g.p('toe', (fx + x * 0.002, -0.14, 0.03), (0.04, 0.026))
        g.chain('top', 'heel', 'mid', 'toe')
        shoe = edit_verts(g.build(f'shoe{s}', col), lambda v: Vector((v.x, v.y, max(v.z, 0.0))))
        parts = [shoe]
        if kind == 'jutti':
            parts.append(uv_sphere(f'curl{s}', 0.012, (fx + x * 0.002, -0.172, 0.045), col, 10, 8, scale=(1, 1.4, 1)))
        if kind == 'sneakers':
            parts.append(uv_sphere(f'sneakersole{s}', 0.05, (fx, -0.055, 0.01), mats['sole'], 20, 8, scale=(1.0, 2.05, 0.2)))
            parts += [uv_sphere(f'lace{s}{i}', 0.006, (fx, -0.035 - i * 0.022, 0.071 - i * 0.008), mats['lace'], 8, 6, scale=(3.0, 0.8, 0.8))
                      for i in range(3)]
        out[f'foot_{s}'] += parts
    return out


def head_shell(name, mat, female, kid, planes, thickness, ramp=0.025, keep=None, detail=None):
    """A layer grown out of the head's own surface (hair, beards): cut by planes [(point, normal) keeping the
    side the normal points to], as thick as `thickness` inside and thinning to nothing at every cut edge."""
    h = head_mesh(mat, female, kid)
    h.name = h.data.name = name
    planes = [(Vector(c), Vector(n).normalized()) for c, n in planes]
    for c, n in planes:
        bisect_keep(h, c, n, keep_above=True)
    if keep:
        delete_verts(h, lambda p: not keep(p))
    sub = h.modifiers.new('sub', 'SUBSURF')
    sub.levels = 1
    apply_modifiers(h)
    bm = bmesh.new()
    bm.from_mesh(h.data)
    bm.normal_update()
    edge = [v.co.copy() for v in bm.verts if v.is_boundary]
    from mathutils.kdtree import KDTree
    kd = KDTree(max(1, len(edge)))
    for i, co in enumerate(edge):
        kd.insert(co, i)
    kd.balance()
    for v in bm.verts:
        d = kd.find(v.co)[2] if edge else 1.0
        k = smoothstep(0.0, ramp, d)
        extra = detail(v.co, k) if detail else 0.0
        v.co += v.normal * (0.0012 + (thickness + extra) * k)
    bm.to_mesh(h.data)
    bm.free()
    h.data.update()
    return decimate(h, 0.5)


def hair_cap(name, mat, front=0.06, back=-0.06, volume=0.0, female=False, kid=False, part=0.0, sides=0.0):
    """Hair that grows from the scalp: a copy of the head's own shape, cut along a hairline that sits on the
    forehead at `front` and the nape at `back`, thickening from nothing at the hairline to full volume on top,
    with combed strand grooves running back from the forehead and an optional side parting at x=`part`."""
    n = (0, (front - back) / 0.2, 1)
    plane = (0, 0, HEAD_C + (front + back) / 2)

    def detail(p, k):
        az = math.atan2(p.x - part, -(p.y - 0.03))
        strands = 0.0013 * math.sin(az * 30)
        parting = -0.004 * math.exp(-((p.x - part) / 0.008) ** 2) if part and p.y < 0.03 and p.z > HEAD_C + 0.04 else 0.0
        # hair swept back over the ears (fuller at the sides)
        side = sides * math.exp(-((p.z - HEAD_C - 0.005) / 0.035) ** 2) * smoothstep(0.05, 0.085, abs(p.x))
        return strands + parting + side

    return head_shell(name, mat, female, kid, [(plane, n)], 0.007 + volume, 0.03, detail=detail)


def build_variants(style, mats, female, kid):
    """Optional parts: {name: (bone, [objects])}; bone None means automatic weights."""
    hc = HEAD_C
    hair = mats['hair']
    v = {}

    def add(name, objs, bone='head'):
        v[name] = (bone, objs)

    def moustache(name, mat, width=0.033, droop=0.012, thick=0.0075):
        pts = []
        for sx in (-1.0, -0.5, 0.0, 0.5, 1.0):
            x, z = sx * width, -0.041 - droop * abs(sx) ** 2
            pts.append((x, face_y(x, z) - thick * 0.45, hc + z))
        return curve(name, pts, [(thick * 0.6, thick * 0.5), (thick, thick * 0.7), (thick * 1.1, thick * 0.75), (thick, thick * 0.7), (thick * 0.6, thick * 0.5)], mat)

    if style in ('trucker', 'man', 'student', 'kid', 'chotu'):
        add('hair_short', [hair_cap('hair_short', hair, front=0.065, part=0.03)])
    if style in ('man', 'student'):
        add('hair_side', [hair_cap('hair_side', hair, front=0.07, volume=0.005, part=-0.035),
                          uv_sphere('quiff', 0.045, (0.015, -0.05, hc + 0.098), hair, 16, 10, scale=(1.35, 0.95, 0.34))])
    if style in ('student', 'chotu', 'kid'):
        tufts = [uv_sphere(f'tuft{i}', 0.025, (math.cos(i * 1.1) * 0.055, math.sin(i * 1.1) * 0.05 - 0.01, hc + 0.105 + 0.01 * (i % 2)), hair, 10, 8,
                           scale=(1, 1, 0.6)) for i in range(7)]
        add('hair_messy', [hair_cap('hair_messy', hair, front=0.055, volume=0.008), *tufts])
    if female:
        add('hair_bun', [hair_cap('hair_bun', hair, front=0.075, back=-0.09, volume=0.004, female=True, part=0.0001, sides=0.01), uv_sphere('bun', 0.045, (0, 0.1, hc + 0.035), hair, 16, 12)])
        braid = [uv_sphere(f'braid{i}', 0.028 - i * 0.002, (0, 0.098 + i * 0.004, hc - 0.03 - i * 0.05), hair, 12, 8, scale=(1, 0.8, 1.15)) for i in range(7)]
        add('hair_braid', [hair_cap('hair_braid', hair, front=0.075, back=-0.09, volume=0.004, female=True, part=0.0001, sides=0.01), *braid], bone=None)
    if kid:
        tails = [uv_sphere(f'pigtail{sx}', 0.03, (sx * 0.1, 0.03, hc - 0.005), hair, 12, 10, scale=(0.9, 0.9, 1.5)) for sx in (-1, 1)]
        ribbons = [uv_sphere(f'ribbon{sx}', 0.016, (sx * 0.094, 0.025, hc + 0.04), mats['ribbon'], 10, 8, scale=(1.6, 0.6, 1)) for sx in (-1, 1)]
        add('hair_pigtails', [hair_cap('hair_pigtails', hair, front=0.07, back=-0.07, kid=True, part=0.0001), *tails, *ribbons])
    if style == 'trucker':
        # a tied pagri: a rounded crown wider than the head, wrapped in crossing folds, with a fan over the forehead
        t = mats['turban']
        crown = uv_sphere('pagri_crown', 0.116, (0, 0.012, hc + 0.075), t, 32, 18, scale=(0.95, 1.06, 0.82))
        bisect_keep(crown, (0, 0, hc + 0.05), (0, 0.3, 1), keep_above=True)
        wraps = [solidify(crown, 0.006)]
        for i, (z, tilt, side) in enumerate(((0.06, -0.24, 0.0), (0.088, 0.14, 0.08), (0.112, -0.1, -0.1), (0.135, 0.08, 0.06))):
            ex = 0.112 - 0.012 * i * i / 3
            wraps.append(ring(f'wrap{i}', ex, 0.017 - i * 0.0015, (0, 0.01, hc + z), t, rot=(tilt, side, 0), scale=(1.0, 1.12, 1.0), seg=40, mseg=8))
        wraps.append(uv_sphere('pagri_fan', 0.05, (0, -0.09, hc + 0.112), t, 16, 10, scale=(1.25, 0.32, 1.1)))
        wraps.append(uv_sphere('pagri_tail', 0.03, (0.02, 0.122, hc + 0.035), t, 12, 8, scale=(0.9, 0.35, 1.6)))
        add('turban', wraps)
        mouth = lambda p: not (abs(p.x) < 0.026 and hc - 0.068 < p.z < hc - 0.036 and p.y < -0.04)
        beard = head_shell('beard', mats['beard'], False, False,
                           [((0, 0, hc - 0.018), (0, 0.55, -1)), ((0, 0.03, 0), (0, -1, 0)), ((0, 0, hc - 0.128), (0, -0.4, 1))],
                           0.008, 0.015, keep=mouth, detail=lambda p, k: 0.001 * math.sin(p.x * 900) * math.sin(p.z * 700))
        add('beard_full', [beard, moustache('moustache_b', mats['beard'], width=0.034, droop=0.018, thick=0.008)])
        add('moustache', [moustache('moustache', hair, width=0.036, droop=0.016, thick=0.0085)])
        topi = uv_sphere('topi', 0.106, (0, 0.004, hc + 0.07), mats['topi'], 24, 12, scale=(0.95, 1.08, 0.75))
        bisect_keep(topi, (0, 0, hc + 0.06), (0, 0, 1), keep_above=True)
        add('cap', [solidify(topi, 0.006)])
        add('belly', [uv_sphere('belly', 0.15, (0, -0.045, WAIST_Z - 0.03), mats['kurta'], 24, 16, scale=(1.08, 0.62, 0.92))], bone=None)
        add('waistcoat', [top_graph('vest', 1.12, False).build('waistcoat', mats['waistcoat'])], bone=None)
    if style == 'man':
        add('moustache', [moustache('moustache', hair, width=0.03, droop=0.006, thick=0.0065)])
    if style in ('man', 'student', 'woman'):
        f = mats['frame']
        rims = [ring(f'rim{sx}', 0.019, 0.0027, (sx * 0.037, -0.086, hc + 0.012), f, rot=(math.pi / 2, 0, 0), seg=20, mseg=6) for sx in (-1, 1)]
        bridge = curve('bridge', [(-0.018, -0.088, hc + 0.016), (0, -0.09, hc + 0.02), (0.018, -0.088, hc + 0.016)], [0.0022] * 3, f)
        arms = [curve(f'temple{sx}', [(sx * 0.056, -0.084, hc + 0.016), (sx * 0.086, -0.04, hc + 0.016), (sx * 0.088, 0.01, hc + 0.0)], [0.0022] * 3, f)
                for sx in (-1, 1)]
        add('glasses', [*rims, bridge, *arms])
    if female:
        gold = mats['gold']
        add('earrings', [ring(f'earring{sx}', 0.009, 0.0022, (sx * 0.09, 0.006, hc - 0.045), gold, rot=(0, math.pi / 2, 0), seg=14, mseg=5) for sx in (-1, 1)])
        add('bindi', [uv_sphere('bindi', 0.005, (0, -0.091, hc + 0.042), mats['bindi'], 10, 6, scale=(1, 0.4, 1))])
        add('nosepin', [uv_sphere('nosepin', 0.0035, (0.016, -0.089, hc - 0.03), gold, 8, 6)])
        add('sunglasses', [uv_sphere(f'lens{sx}', 0.02, (sx * 0.036, -0.05, hc + 0.118), mats['lens'], 14, 8, scale=(1, 0.3, 0.8)) for sx in (-1, 1)])
        # dupatta: a U across the chest, over both shoulders, the ends falling down the back (fitted to the clothes later)
        path = [(0.1, 0.135, 0.92), (0.115, 0.125, 1.15), (0.13, 0.07, SHOULDER_Z + 0.02), (0.13, -0.02, SHOULDER_Z + 0.03), (0.12, -0.12, 1.31),
                (0.06, -0.14, 1.235), (0.0, -0.145, 1.215)]
        path = path + [(-x, y, z) for x, y, z in reversed(path[:-1])]
        drape = ribbon('dupatta_drape', path, 0.1, mats['turban'], 0.004)
        tassels = [uv_sphere(f'tassel{sx}{i}', 0.009, (sx * 0.1 + i * 0.012 - 0.012, 0.138, 0.895), mats['trim'], 8, 6, scale=(1, 1, 1.6))
                   for sx in (-1, 1) for i in range(3)]
        add('dupatta', [drape, *tassels], bone=None)
        add('bangles', [ring(f'bangle{i}', 0.03, 0.004, spread((0.249, 0.0, 0.93 + i * 0.012)), gold, seg=16, mseg=6) for i in range(3)], bone='forearm_L')
        add('phone', [uv_sphere('phone', 0.07, spread((-0.27, -0.035, 0.86)), mats['phone'], 12, 8, scale=(0.13, 0.55, 1.0))], bone='hand_R')
    if style in ('man', 'trucker'):
        add('watch', [ring('watch_strap', 0.03, 0.006, spread((0.248, 0.0, 0.955)), mats['strap'], seg=16, mseg=6),
                      uv_sphere('watch_face', 0.013, spread((0.277, 0.0, 0.955)), mats['metal'], 12, 8, scale=(0.4, 1, 1))], bone='forearm_L')
    if style == 'chotu':
        # a rolled gamchha over the left shoulder, hanging front and back
        towel = [(0.1, -0.125, 1.14), (0.12, -0.115, 1.3), (0.14, -0.03, SHOULDER_Z + 0.035), (0.14, 0.05, SHOULDER_Z + 0.035), (0.12, 0.115, 1.3),
                 (0.1, 0.125, 1.14)]
        add('gamchha', [ribbon('gamchha', towel, [0.07, 0.065, 0.05, 0.05, 0.065, 0.07], mats['turban'], 0.006)], bone=None)
    if style == 'student':
        pack = uv_sphere('backpack', 0.16, (0, 0.17, CHEST_Z - 0.02), mats['backpack'], 16, 12, scale=(0.9, 0.45, 1.15))
        straps = [curve(f'packstrap{sx}', [(sx * 0.09, 0.12, SHOULDER_Z), (sx * 0.1, 0.0, SHOULDER_Z + 0.05), (sx * 0.1, -0.11, SHOULDER_Z - 0.07),
                                           (sx * 0.1, -0.1, CHEST_Z - 0.12), (sx * 0.1, 0.1, CHEST_Z - 0.15)], [(0.016, 0.006)] * 5, mats['backpack'])
                  for sx in (-1, 1)]
        add('backpack', [pack, *straps], bone=None)
        cap = uv_sphere('cap', 0.108, (0, 0.004, hc + 0.06), mats['turban'], 24, 12, scale=(0.93, 1.08, 0.8))
        bisect_keep(cap, (0, 0, hc + 0.05), (0, 0, 1), keep_above=True)
        add('cap', [solidify(cap, 0.005), uv_sphere('visor', 0.06, (0, -0.1, hc + 0.058), mats['turban'], 16, 8, scale=(1.2, 1.0, 0.08))])
    return v


# ---------------- the whole person ----------------

def materials(st, female):
    return {
        'skin': material('skin', st['skin'], roughness=0.55),
        'kurta': material('kurta', st['top_c'], roughness=0.85),
        'pajama': material('pajama', st['legs_c'], roughness=0.9),
        'turban': material('turban', st['head_c'], roughness=0.8),
        'hair': material('hair', '#1c1714', roughness=0.6),
        'beard': material('beard', '#2b2420', roughness=0.8),
        'trim': material('trim', '#d9b44a' if female else '#efe9db', roughness=0.6),
        'lips': material('lips', '#a3524a' if female else '#7a4538', roughness=0.4),
        'eye_white': material('eye_white', '#f4f1ea', roughness=0.2),
        'iris': material('iris', '#3b2414', roughness=0.2),
        'dark': material('dark', '#120c0a', roughness=0.5),
        'gold': material('gold', '#e5b80b', roughness=0.3, metallic=0.9),
        'frame': material('frame', '#1a1a1a', roughness=0.4),
        'lens': material('lens', '#111111', roughness=0.1),
        'bindi': material('bindi', '#c62828', roughness=0.5),
        'ribbon': material('ribbon', '#e91e63', roughness=0.6),
        'topi': material('topi', '#5d4037', roughness=0.9),
        'waistcoat': material('waistcoat', '#3e2a1e', roughness=0.8),
        'backpack': material('backpack', '#263238', roughness=0.9),
        'phone': material('phone', '#111111', roughness=0.2),
        'strap': material('strap', '#3e2723', roughness=0.6),
        'metal': material('metal', '#d0d0d0', roughness=0.2, metallic=0.8),
        'chappal': material('chappal', '#5d4037', roughness=0.8),
        'sole': material('sole', '#f2f2f2', roughness=0.8),
        'lace': material('lace', '#c62828', roughness=0.6),
        'shoe_shoes': material('shoe_shoes', '#2e2620', roughness=0.45),
        'shoe_sneakers': material('shoe_sneakers', '#fafafa', roughness=0.6),
        'shoe_jutti': material('shoe_jutti', '#7b4a24', roughness=0.6),
        'belt': material('belt', '#3e2723', roughness=0.5),
        'button': material('button', '#e8e2d0', roughness=0.4),
    }


def build_person(style):
    """Builds the character in the current scene and returns (armature, {variant: object})."""
    st = STYLES[style]
    female, kid, b = style == 'woman', style == 'kid', st['build']
    mats = materials(st, female)
    arm = make_armature()

    body = body_graph(b, female).build('body', mats['skin'])
    head = head_mesh(mats['skin'], female, kid)
    FACE['tree'] = bvh([head])
    face = face_parts(mats, female, head)
    feet = footwear(st['feet'], mats)
    shoes = [o for objs in feet.values() for o in objs]
    for o in shoes:
        if st['feet'] != 'chappal':
            push_out(o, [body], 0.004)

    # --- clothes: open the ends where limbs pass through, then fit them over what they cover ---
    legs = legs_graph(st['legs'], b).build('legs', mats['pajama'])
    end = KNEE_Z + 0.125 if st['legs'] == 'shorts' else ANKLE_Z + 0.06
    bisect_keep(legs, (0, 0, end), (0, 0, 1), keep_above=True)
    bisect_keep(legs, (0, 0, WAIST_Z - 0.004), (0, 0, 1), keep_above=False)
    push_out(legs, [body], 0.006)
    hem = {'kurta': 0.6, 'kameez': 0.5, 'shirt': 0.86, 'tshirt': 0.88, 'vest': 0.9}[st['top']]
    top = top_graph(st['top'], b, female).build('top', mats['kurta'])
    sleeve_end = {'kurta': 0.945, 'kameez': 0.945, 'shirt': 0.945, 'tshirt': SHOULDER_Z - 0.115, 'vest': 2.0}[st['top']]

    def opening(p):
        if st['top'] == 'vest':
            return abs(p.x) > SHOULDER_X * b - 0.03 and CHEST_Z - 0.11 < p.z < SHOULDER_Z + 0.04
        return abs(p.x) > 0.17 * b and p.z < sleeve_end and p.z > hem + 0.05 if st['top'] == 'tshirt' else abs(p.x) > 0.21 and p.z < sleeve_end
    bisect_keep(top, (0, 0, hem), (0, 0, 1), keep_above=True)
    scoop = {'vest': 0.9, 'tshirt': 0.35}.get(st['top'], 0.0)  # a baniyan's deep scoop, a tee's crew neck
    neck_z = NECK_Z + (0.012 if not scoop else -0.004)
    bisect_keep(top, (0, 0, neck_z), Vector((0, -scoop, 1)).normalized(), keep_above=False)
    delete_verts(top, opening)
    push_out(top, [body, legs], 0.008)
    tt = bvh([top])

    def on_top(x, z, lift=0.002):
        hit = tt.ray_cast(Vector((x, -1.0, z)), Vector((0, 1, 0)))
        return (hit[0].y if hit[0] is not None else -0.12) - lift

    def band(name, obj, z, mat, minor, side=0, minx=0.05):
        """A trim ring fitted around obj at height z (side: +1/-1 for one arm or leg)."""
        pts = [v.co for v in obj.data.vertices if abs(v.co.z - z) < 0.012 and (side == 0 or v.co.x * side > minx)]
        if not pts:
            return None
        cx = sum(p.x for p in pts) / len(pts) if side else 0.0
        cy = sum(p.y for p in pts) / len(pts)
        rx = max(abs(p.x - cx) for p in pts) + minor * 0.6
        ry = max(abs(p.y - cy) for p in pts) + minor * 0.6
        return ring(name, rx, minor, (cx, cy, z), mat, scale=(1.0, ry / rx, 1.0), seg=36, mseg=6)

    def edge_ring(name, obj, z0, tilt, mat, minor):
        """A piping along a tilted neckline (the open edge where the plane cut the garment)."""
        n = Vector((0, -tilt, 1)).normalized()
        pts = [v.co.copy() for v in obj.data.vertices if abs((v.co - Vector((0, 0, z0))).dot(n)) < 0.004]
        if len(pts) < 8:
            return None
        pts.sort(key=lambda p: math.atan2(p.x, -p.y))
        pts = pts[::max(1, len(pts) // 28)]
        return curve(name, pts + [pts[0]], [minor] * (len(pts) + 1), mat)

    trims = []
    trim = mats['trim']
    if st['top'] in ('kurta', 'shirt', 'kameez'):
        trims.append(band('collar', top, NECK_Z + 0.006, trim if st['top'] != 'shirt' else mats['kurta'], 0.009))
        pz = CHEST_Z + 0.02
        trims.append(uv_sphere('placket', 0.12, (0, on_top(0, pz, -0.002), pz), trim, 8, 16, scale=(0.11, 0.03, 1.0)))
        trims += [uv_sphere(f'button{i}', 0.0058, (0, on_top(0, CHEST_Z + 0.1 - i * 0.06, 0.003), CHEST_Z + 0.1 - i * 0.06), mats['button'], 8, 6,
                            scale=(1, 0.5, 1)) for i in range(3)]
    if st['top'] == 'shirt':
        for sx in (-1, 1):  # the two points of a shirt collar, lying on the chest
            x0, z0 = sx * 0.04, NECK_Z - 0.025
            trims.append(uv_sphere(f'collarpt{sx}', 0.036, (x0, on_top(x0, z0, 0.003), z0), mats['kurta'], 12, 8, scale=(0.85, 0.15, 0.6)))
        trims.append(uv_sphere('pocket', 0.04, (0.072, on_top(0.072, CHEST_Z + 0.06, -0.003), CHEST_Z + 0.06), mats['kurta'], 10, 8, scale=(0.9, 0.12, 1.0)))
        trims.append(uv_sphere('pen', 0.04, (0.06, on_top(0.06, CHEST_Z + 0.09, 0.003), CHEST_Z + 0.09), mats['frame'], 8, 6, scale=(0.1, 0.1, 0.5)))
    if st['top'] == 'tshirt':
        trims.append(edge_ring('neckband', top, neck_z, scoop, trim, 0.007))
        trims.append(uv_sphere('print', 0.05, (0, on_top(0, CHEST_Z), CHEST_Z), mats['button'], 12, 8, scale=(1.1, 0.06, 0.7)))
        trims += [band(f'sleeveband{sx}', top, SHOULDER_Z - 0.108, trim, 0.006, sx, 0.19) for sx in (-1, 1)]
    if st['top'] == 'vest':
        trims.append(edge_ring('neckband', top, neck_z, scoop, trim, 0.005))
    if st['top'] in ('kurta', 'kameez'):
        # the hem band: the kurta's own bottom edge (slits included) in the trim colour, a hair proud of it
        hb = top.copy()
        hb.data = top.data.copy()
        hb.name = hb.data.name = 'hem_band'
        link(hb)
        bisect_keep(hb, (0, 0, hem + 0.022), (0, 0, 1), keep_above=False)
        hb.data.materials.clear()
        hb.data.materials.append(trim)
        bm = bmesh.new()
        bm.from_mesh(hb.data)
        bm.normal_update()
        for v in bm.verts:
            v.co += v.normal * 0.0015
        bm.to_mesh(hb.data)
        bm.free()
        trims.append(hb)
        # side slits' embroidery and a neckline motif
        trims += [uv_sphere(f'motif{i}', 0.007, (0.022 * (i - 1), on_top(0.022 * (i - 1), CHEST_Z + 0.14 - abs(i - 1) * 0.012, 0.0), CHEST_Z + 0.14 - abs(i - 1) * 0.012),
                            trim, 8, 6, scale=(1, 0.4, 1)) for i in range(3)]
    if st['top'] in ('kurta', 'kameez', 'shirt'):
        trims += [band(f'cuff{sx}', top, 0.957, trim, 0.007, sx, 0.21) for sx in (-1, 1)]
    if st['legs'] == 'salwar':
        trims += [band(f'anklet{sx}', legs, ANKLE_Z + 0.07, trim, 0.007, sx) for sx in (-1, 1)]
    if st['legs'] == 'jeans':
        trims += [band(f'jeanshem{sx}', legs, ANKLE_Z + 0.07, mats['pajama'], 0.008, sx) for sx in (-1, 1)]
    if st['legs'] == 'shorts':
        trims += [band(f'shortshem{sx}', legs, KNEE_Z + 0.135, mats['pajama'], 0.008, sx) for sx in (-1, 1)]
    trims = [t for t in trims if t is not None]

    # the skin nobody can see (under clothes and shoes) is removed: fewer triangles and no poke-through
    cull_hidden(body, [top, legs, *[o for o in shoes if st['feet'] != 'chappal']])
    # hands are small on screen: fewer triangles in the fingers keeps 25+ people within the frame budget
    decimate(body, 0.3, lambda p: abs(p.x) > 0.25 and p.z < 0.93)
    decimate(top, 0.65)
    decimate(legs, 0.65)
    for o in shoes:
        decimate(o, 0.6)
    variants = build_variants(style, mats, female, kid)
    if 'belly' in variants:
        # a pot belly: the kurta's own front pushed out in a smooth swell (no seams, the cloth stretches over it)
        bone, objs = variants['belly']
        for o in objs:
            bpy.data.objects.remove(o)
        bl = top.copy()
        bl.data = top.data.copy()
        link(bl)
        bisect_keep(bl, (0, 0, CHEST_Z), (0, 0, -1), keep_above=True)  # from the hem band up to a yoke line at the chest
        bisect_keep(bl, (0, 0, hem + 0.024), (0, 0, 1), keep_above=True)
        bisect_keep(bl, (0, 0.01, 0), (0, -1, 0), keep_above=True)
        bm = bmesh.new()
        bm.from_mesh(bl.data)
        bm.normal_update()
        for v in bm.verts:
            swell = 0.065 * math.exp(-((v.co.z - 1.0) / 0.13) ** 2 - (v.co.x / 0.14) ** 2)
            v.co += v.normal * (0.0015 + swell)
        bm.to_mesh(bl.data)
        bm.free()
        bl.name = bl.data.name = 'var_belly'
        variants['belly'] = (bone, [smooth(bl)])
    if 'waistcoat' in variants:
        # a sleeveless waistcoat cut from the kurta's own shape: open V front, deep armholes, ending at the waist
        bone, objs = variants['waistcoat']
        for o in objs:
            bpy.data.objects.remove(o)
        halves = []
        for sx in (-1, 1):
            h = top.copy()
            h.data = top.data.copy()
            link(h)
            bisect_keep(h, (0, 0, 0), (sx, 0, 0), keep_above=True)
            bisect_keep(h, (0, 0, WAIST_Z - 0.07), (0, 0, 1), keep_above=True)
            bisect_keep(h, (sx * (SHOULDER_X * b - 0.035), 0, 0), (-sx, 0, 0), keep_above=True)  # armhole
            # the V: from the neck down to the top button at chest height
            bisect_keep(h, (sx * 0.035, 0, CHEST_Z - 0.02), Vector((sx, 0, -0.3)).normalized(), keep_above=True)
            halves.append(h)
        wc = join('var_waistcoat', halves)
        wc.data.materials.clear()
        wc.data.materials.append(mats['waistcoat'])
        bm = bmesh.new()
        bm.from_mesh(wc.data)
        bm.normal_update()
        for v in bm.verts:
            v.co += v.normal * 0.006
        bm.to_mesh(wc.data)
        bm.free()
        solidify(wc, 0.004)
        buttons = [uv_sphere(f'wc_button{i}', 0.006, (0.05, on_top(0.05, WAIST_Z + 0.02 + i * 0.06, 0.012), WAIST_Z + 0.02 + i * 0.06), mats['gold'], 8, 6)
                   for i in range(3)]
        variants['waistcoat'] = (bone, [wc, *buttons])
    for name in ('dupatta', 'gamchha', 'backpack'):
        for o in variants.get(name, (None, []))[1]:
            push_out(o, [top, body], 0.012)

    # --- skinning ---
    bind_auto(arm, [body, top, legs, *trims])
    # the head: rigid to 'head', its lower jaw partly to 'jaw' so the mouth opens naturally
    bind_rigid(arm, head, 'jaw', weights=lambda c: smoothstep(HEAD_C - 0.055, HEAD_C - 0.1, c.z) * (1.0 if c.y < 0.0 else 0.3))
    for bone, objs in face.items():
        for o in objs:
            if bone == 'lips':
                # corners follow lip_L / lip_R (for smiles), the middle stays with the head
                bind_rigid(arm, o, 'lip_L', weights=lambda c: smoothstep(0.004, 0.022, c.x))
                gr = o.vertex_groups.new(name='lip_R')
                gh = o.vertex_groups['head']
                for vtx in o.data.vertices:
                    w = smoothstep(0.004, 0.022, -vtx.co.x)
                    if w > 0:
                        gr.add([vtx.index], w, 'REPLACE')
                        gh.add([vtx.index], 1 - w, 'REPLACE')
            else:
                bind_rigid(arm, o, bone)
    for bone, objs in feet.items():
        for o in objs:
            bind_rigid(arm, o, bone)
    parts = {}
    for name, (bone, objs) in variants.items():
        part = join(f'var_{name}', objs) if len(objs) > 1 else objs[0]
        part.name = part.data.name = f'var_{name}'
        if bone is None:
            bind_auto(arm, [part])
        else:
            bind_rigid(arm, part, bone)
        parts[name] = part
    return arm, parts


LOD_RATIO = 0.28
LOD_SKIP = ('shine', 'nosehole', 'nostril', 'lobe', 'button', 'motif', 'tassel', 'lace', 'pen', 'wc_button', 'bindi', 'nosepin', 'earbowl')


def add_lods(arm):
    """A low-detail copy of every mesh, named 'lod_<name>', for people far from the camera
    (the decimation runs at export; the copies keep their skin weights)."""
    for o in [o for o in bpy.context.scene.objects if o.type == 'MESH']:
        base = o.name.replace('var_', '')
        if any(base.startswith(k) for k in LOD_SKIP) or len(o.data.polygons) < 60:
            continue
        c = o.copy()
        c.data = o.data.copy()
        c.name = c.data.name = 'lod_' + o.name
        link(c)
        c.parent = arm
        mod = c.modifiers.new('lod', 'DECIMATE')
        mod.ratio = LOD_RATIO
        c.modifiers.move(len(c.modifiers) - 1, 0)


def person(filename, style='trucker'):
    arm, _ = build_person(style)
    add_lods(arm)
    os.makedirs(OUT_DIR, exist_ok=True)
    path = os.path.join(OUT_DIR, filename)
    bpy.ops.object.select_all(action='SELECT')
    bpy.ops.export_scene.gltf(filepath=path, export_format='GLB', use_selection=True, export_apply=True, export_yup=True,
                              export_skins=True, export_animations=False, export_morph=False)
    meshes = [o for o in bpy.context.scene.objects if o.type == 'MESH']
    tris = sum(sum(len(p.vertices) - 2 for p in o.data.polygons) for o in meshes if not o.name.startswith(('var_', 'lod_')))
    print(f'exported {filename}: {len(meshes)} meshes, ~{tris} triangles before options, {len(arm.data.bones)} bones')
    return path

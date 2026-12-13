"""Detailed highway vehicles (Blender coordinates: they face -Y, which is +z in the game). Same footprints,
origins and recolourable material names as before ('body', 'crown', 'tarp', 'tailboard', 'sideart').

  truck      a 10-wheel Indian goods truck: ladder chassis with cross members, fuel tank on straps, air
             tanks, battery box and toolbox; treaded tyres on stud-nutted steel rims (duals at the back),
             a cab with door seams, handles, steps, grab rails, split windscreen with wipers, round mirrors
             on stalks, horn trumpets, marker lamps, the painted crown with a tasselled jhalar, a slatted
             grille, chrome-bezelled headlamps, a striped bumper with nimbu-mirchi; a plank-sided body with
             steel hinges and latches, rope hooks, a lumpy tarpaulin load lashed with criss-cross rope,
             mud flaps with reflectors and a striped tail guard. Painted panels: tailboard, sideart_l/r.
  car        a small hatchback lofted from cross-sections: wheel arches, glass set into the body, door
             seams and handles, mirrors, wipers, shaped lamps, grille, bumpers, a number plate.
  motorbike  a commuter bike: tubular frame, shaped tank, ribbed seat, finned engine, exhaust with heat
             shield, chain guard, spoked wheels with drum hubs, telescopic forks, headlamp nacelle,
             mirrors, indicators, grab rail and carrier, footpegs, side stand, number plate.
"""
import math
import random

import bmesh
import bpy
from mathutils import Euler, Matrix, Vector, noise

from common import _link, decal, material
from dhaba import _obj, export_named, join, n3
from kitchen import text_mesh
from texbake import paint_vertex, tile_material, world_uv
from utensils import B, C, L, ring, sphere, tube

R = random.Random(31)
V = Vector


AVERAGE = {'wood_painted': (0.05, 0.16, 0.09, 1)}  # linear
KEEP = {'body', 'crown', 'tarp', 'tailboard', 'sideart', 'glass_dark', 'headlamp', 'marker', 'taillamp', 'reflector', 'wood_painted'}


def consolidate(o, keep=KEEP, metals=True):
    """Fewer draw calls: every plain (untextured, non-glowing, not recoloured) material is baked into the
    vertex colours and the faces moved onto one shared 'paint' or 'metal' material."""
    me = o.data
    paint = material('veh_paint', '#ffffff', roughness=0.6)
    metal = material('veh_metal', '#ffffff', roughness=0.25, metallic=1.0)
    for m in (paint, metal):
        m.use_backface_culling = False
    slots = [m for m in me.materials]
    me.materials.append(paint)
    me.materials.append(metal)
    ip, im = len(me.materials) - 2, len(me.materials) - 1
    col = me.color_attributes['Col']
    for poly in me.polygons:
        m = slots[poly.material_index] if poly.material_index < len(slots) else None
        if m is None or m.name.split('.')[0] in keep or (m.name.startswith('veh_') and (metals or m.name.startswith('veh_paint'))):
            continue
        b = m.node_tree.nodes.get('Principled BSDF')
        c = b.inputs['Base Color'].default_value if b else (0.8, 0.8, 0.8, 1)
        if b and b.inputs['Base Color'].is_linked:   # textured: use the texture's average colour
            c = AVERAGE.get(m.name.split('.')[0], (0.5, 0.5, 0.5, 1))
        metallic = b.inputs['Metallic'].default_value if b else 0.0
        for li in poly.loop_indices:
            v = col.data[li].color
            col.data[li].color = (v[0] * c[0], v[1] * c[1], v[2] * c[2], 1.0)
        poly.material_index = im if (metallic > 0.5 and metals) else ip
    # drop slots no face uses any more
    used = {p.material_index for p in me.polygons}
    for i in reversed(range(len(me.materials))):
        if i not in used:
            me.materials.pop(index=i)   # Blender shifts the faces' material indices itself
    return o


def with_lod(name, o, ratio):
    """The detailed piece plus a decimated far copy ('<name>_lod'), switched by distance in the game."""
    consolidate(o)
    far = o.copy()
    far.data = o.data.copy()
    bpy.context.scene.collection.objects.link(far)
    far.name = far.data.name = f'{name}_lod'
    # far away the glass and lamps need no material of their own either
    consolidate(far, {'body', 'crown', 'tarp', 'tailboard', 'sideart'}, metals=False)
    dec = far.modifiers.new('dec', 'DECIMATE')
    dec.ratio = ratio
    bpy.ops.object.select_all(action='DESELECT')
    far.select_set(True)
    bpy.context.view_layer.objects.active = far
    bpy.ops.object.convert(target='MESH')
    far.select_set(False)
    return {name: o, f'{name}_lod': far}


def M(name, color, **kw):
    m = material(name, color, **kw)
    m.use_backface_culling = False
    return m


def wheel(name, at, radius, width, tyre_m, rim_m, nut_m, side=1, studs=8, rim_r=None):
    """A treaded tyre on a steel rim with a hub and stud nuts. Axle along X; `side` = which way the face looks."""
    rim_r = rim_r or radius * 0.55
    w = width / 2
    prof = [(rim_r * 0.98, -w * 0.9), (radius * 0.92, -w), (radius * 0.99, -w * 0.8), (radius, -w * 0.5), (radius, w * 0.5),
            (radius * 0.99, w * 0.8), (radius * 0.92, w), (rim_r * 0.98, w * 0.9)]
    t = L(f'{name}_tyre', prof, tyre_m, seg=40)
    for v in t.data.vertices:  # tread blocks: notch the crown
        r = math.hypot(v.co.x, v.co.y)
        if r > radius * 0.985:
            a = math.atan2(v.co.y, v.co.x)
            k = 1 - 0.025 * (math.cos(a * 40) > 0.3)
            v.co.x *= k
            v.co.y *= k
    parts = [t]
    parts.append(L(f'{name}_rim', [(0.0, -w * 0.75), (rim_r * 0.35, -w * 0.75), (rim_r * 0.45, -w * 0.55), (rim_r * 0.9, -w * 0.55),
                                    (rim_r, -w * 0.85), (rim_r, w * 0.85), (rim_r * 0.9, w * 0.6), (0.0, w * 0.6)], rim_m, seg=32))
    for k in range(studs):
        a = math.tau * k / studs
        parts.append(L(f'{name}_nut{k}', [(0.0, 0.0), (0.016, 0.0), (0.016, 0.022), (0.0, 0.026)], nut_m, seg=6,
                       at=(math.cos(a) * rim_r * 0.38, math.sin(a) * rim_r * 0.38, -w * 0.78)))
    parts.append(L(f'{name}_hub', [(0.0, -w * 0.95), (rim_r * 0.2, -w * 0.92), (rim_r * 0.24, -w * 0.78), (0.0, -w * 0.78)], nut_m, seg=16))
    o = join(name, parts)
    # lathe axis is Z: turn it onto X, facing outward on the chosen side
    o.data.transform(Matrix.Rotation(-side * math.pi / 2, 4, 'Y'))
    o.data.transform(Matrix.Translation(V(at)))
    return o


# ---------------------------------------------------------------- truck
def truck():
    body = M('body', '#d35400', roughness=0.45, metallic=0.2)
    crown = M('crown', '#f1c40f', roughness=0.4, metallic=0.3)
    chassis = M('chassis', '#222222', roughness=0.75, metallic=0.4)
    tyre = M('tyre', '#1a1a1a', roughness=0.9)
    rim = M('rim', '#b0b0b0', roughness=0.4, metallic=0.9)
    chrome = M('chrome', '#dcdfe2', roughness=0.12, metallic=1.0)
    glass = M('glass_dark', '#1c2a33', roughness=0.08, metallic=0.5)
    lamp = M('headlamp', '#fff6d0', roughness=0.2, emission='#fff6d0', strength=3.0)
    amber = M('marker', '#ffb020', roughness=0.25, emission='#ff9a10', strength=1.0)
    red = M('taillamp', '#b71c1c', roughness=0.3, emission='#ff1a1a', strength=0.8)
    wood = tile_material('wood_painted')
    tarp = M('tarp', '#2c4f7c', roughness=0.95)
    rope = M('rope_tie', '#d8c38a', roughness=1.0)
    bumper_m = M('bumper', '#e6b800', roughness=0.5)
    blackp = M('black_paint', '#141414', roughness=0.5)
    rubber = M('rubber', '#111111', roughness=0.85)
    tassel = M('tassel', '#c0182a', roughness=0.9)
    tassel2 = M('tassel_b', '#121212', roughness=0.9)
    lemon = M('lemon', '#e8d23a', roughness=0.5)
    chilli = M('chilli', '#2f7a1f', roughness=0.5)
    refl = M('taillamp', '#b71c1c', roughness=0.3, emission='#ff1a1a', strength=0.8)
    tail = M('tailboard', '#ffffff', roughness=0.6)
    side = M('sideart', '#fefefe', roughness=0.62)
    dusty = lambda co, n: tuple([(0.75 if co.z < 0.9 else 0.95) * (0.88 + 0.12 * n3(co, 3))] * 3)
    p = []

    # --- ladder chassis
    for x in (-0.45, 0.45):
        p.append(B(f'rail{x}', (0.1, 7.1, 0.26), (x, 0.0, 0.78), chassis, bevel=0.01, paint=dusty))
    for y in (-3.2, -2.0, -0.8, 0.4, 1.6, 2.8, 3.45):
        p.append(B(f'xmem{y}', (0.8, 0.08, 0.14), (0, y, 0.8), chassis, paint=dusty))
    # fuel tank on two straps (driver side), battery box and air tanks (other side), toolbox
    tank = L('fueltank', [(0.0, -0.5), (0.24, -0.5), (0.26, -0.47), (0.26, 0.47), (0.24, 0.5), (0.0, 0.5)], chrome, seg=24)
    tank.data.transform(Matrix.Rotation(math.pi / 2, 4, 'X'))
    tank.data.transform(Matrix.Translation((0.82, -1.2, 0.62)))
    p.append(tank)
    for y in (-1.45, -0.95):
        p.append(ring(f'strap{y}', 0.265, 0.012, 0, blackp, seg=24, rseg=4))
        p[-1].data.transform(Matrix.Rotation(math.pi / 2, 4, 'X'))
        p[-1].data.transform(Matrix.Translation((0.82, y, 0.62)))
    p.append(C('tankcap', 0.05, (0.82, -1.2, 0.88), (0.82, -1.2, 0.92), chrome, seg=12))
    p.append(B('battery', (0.45, 0.5, 0.4), (-0.85, -1.2, 0.62), blackp, bevel=0.02, paint=dusty))
    for y in (-0.2, 0.25):
        p.append(C(f'airtank{y}', 0.11, (-0.95, y - 0.2, 0.55), (-0.95, y + 0.2, 0.55), blackp, seg=14))
    p.append(B('toolbox', (0.4, 0.8, 0.35), (-0.9, 1.0, 0.62), body, bevel=0.02, paint=dusty))
    p.append(C('spare', 0.48, (-0.15, 2.3, 0.45), (0.15, 2.3, 0.45), tyre, seg=24))
    # --- wheels: singles at the front, duals on two rear axles
    for y in (-2.75,):
        for x in (-1.08, 1.08):
            p.append(wheel(f'wf{x}', (x, y, 0.5), 0.5, 0.3, tyre, rim, chrome, side=1 if x > 0 else -1))
    for y in (1.55, 2.75):
        for x in (-1.08, 1.08):
            sgn = 1 if x > 0 else -1
            p.append(wheel(f'wr{x}{y}', (x, y, 0.5), 0.5, 0.28, tyre, rim, chrome, side=sgn))
            p.append(wheel(f'wri{x}{y}', (x - sgn * 0.3, y, 0.5), 0.5, 0.28, tyre, rim, chrome, side=sgn))
    for y in (-2.75, 1.55, 2.75):  # axles
        p.append(C(f'axle{y}', 0.06, (-0.9, y, 0.5), (0.9, y, 0.5), chassis, seg=10))

    # --- cab
    cab = B('cab', (2.3, 1.75, 1.6), (0, -2.75, 1.75), body, bevel=0.12, seg=4, paint=dusty)
    p.append(cab)
    p.append(B('hood', (1.6, 0.25, 0.5), (0, -3.6, 1.3), body, bevel=0.08, seg=3, paint=dusty))
    p.append(B('roof_cap', (2.2, 1.6, 0.1), (0, -2.7, 2.58), body, bevel=0.05, paint=dusty))
    # windscreen in two halves with a rubber frame, wipers resting at the bottom
    for x in (-0.5, 0.5):
        p.append(B(f'ws{x}', (0.92, 0.04, 0.66), (x, -3.64, 2.12), glass, bevel=0.03))
        p.append(B(f'wsframe{x}', (0.98, 0.03, 0.72), (x, -3.62, 2.12), rubber, bevel=0.03))
        p.append(C(f'wiper{x}', 0.008, (x - 0.35, -3.67, 1.82), (x + 0.3, -3.67, 1.86), blackp, seg=5))
    p.append(B('ws_post', (0.06, 0.05, 0.72), (0, -3.64, 2.12), body))
    for x in (-1.16, 1.16):
        sx = 1 if x > 0 else -1
        p.append(B(f'sidewin{x}', (0.04, 0.85, 0.55), (x, -2.85, 2.15), glass, bevel=0.02))
        p.append(B(f'doorseam_f{x}', (0.012, 0.012, 1.25), (x + sx * 0.005, -3.35, 1.62), blackp))
        p.append(B(f'doorseam_b{x}', (0.012, 0.012, 1.25), (x + sx * 0.005, -2.2, 1.62), blackp))
        p.append(B(f'handle{x}', (0.03, 0.18, 0.03), (x + sx * 0.03, -2.4, 1.8), chrome, bevel=0.008))
        for z in (0.95, 0.65):  # foot steps
            p.append(B(f'step{x}{z}', (0.15, 0.35, 0.03), (x - sx * 0.02, -2.8, z), chrome))
        p.append(C(f'grab{x}', 0.014, (x + sx * 0.05, -3.5, 1.3), (x + sx * 0.05, -3.5, 2.2), chrome, seg=8))
        # round mirror on a bent stalk
        p += tube(f'mstalk{x}', [(x, -3.45, 2.35), (x + sx * 0.35, -3.5, 2.4), (x + sx * 0.4, -3.55, 2.2)], 0.012, chrome, seg=6)
        p.append(L(f'mirror{x}', [(0.0, 0.0), (0.11, 0.0), (0.12, 0.02), (0.0, 0.03)], blackp, seg=20))
        p[-1].data.transform(Matrix.Rotation(math.pi / 2, 4, 'X'))
        p[-1].data.transform(Matrix.Translation((x + sx * 0.4, -3.55, 2.05)))
        # horn trumpets on the roof edge
        p.append(L(f'horn{x}', [(0.0, 0.0), (0.02, 0.0), (0.025, 0.2), (0.06, 0.3), (0.0, 0.3)], chrome, seg=14))
        p[-1].data.transform(Matrix.Rotation(-math.pi / 2, 4, 'X'))
        p[-1].data.transform(Matrix.Translation((x * 0.6, -3.0, 2.68)))
    for x in (-0.9, -0.3, 0.3, 0.9):  # amber marker lamps along the roof front
        p.append(L(f'marker{x}', [(0.0, 0.0), (0.04, 0.0), (0.035, 0.03), (0.0, 0.04)], amber, seg=12, at=(x, -3.48, 2.95)))
    # the painted crown above the windscreen, with a tasselled jhalar hanging from it
    p.append(B('crown', (2.35, 0.55, 0.38), (0, -3.25, 2.75), crown, bevel=0.08, seg=3))
    for k in range(30):
        x = -1.1 + k * (2.2 / 29)
        m = tassel if k % 2 else tassel2
        p.append(L(f'jhalar{k}', [(0.0, 0.0), (0.018, 0.02), (0.012, 0.09), (0.0, 0.11)], m, seg=6))
        p[-1].data.transform(Matrix.Rotation(math.pi, 4, 'X'))
        p[-1].data.transform(Matrix.Translation((x, -3.53, 2.56)))
    # grille slats, headlamps with chrome bezels, indicators
    p.append(B('grille', (1.4, 0.05, 0.5), (0, -3.73, 1.3), chassis))
    for k in range(7):
        p.append(B(f'slat{k}', (1.38, 0.03, 0.025), (0, -3.76, 1.1 + k * 0.065), chrome))
    for x in (-0.85, 0.85):
        p.append(L(f'bezel{x}', [(0.0, 0.0), (0.15, 0.0), (0.16, 0.04), (0.14, 0.06), (0.0, 0.05)], chrome, seg=20))
        p[-1].data.transform(Matrix.Rotation(math.pi / 2, 4, 'X'))
        p[-1].data.transform(Matrix.Translation((x, -3.68, 1.3)))
        p.append(L(f'lamp{x}', [(0.0, 0.06), (0.12, 0.05), (0.0, 0.08)], lamp, seg=20))
        p[-1].data.transform(Matrix.Rotation(math.pi / 2, 4, 'X'))
        p[-1].data.transform(Matrix.Translation((x, -3.68, 1.3)))
        p.append(B(f'ind{x}', (0.14, 0.04, 0.08), (x * 1.22, -3.7, 1.3), amber, bevel=0.015))
    # bumper painted in diagonal stripes, with tassels at the corners and a nimbu-mirchi on a thread
    p.append(B('bumper', (2.45, 0.28, 0.32), (0, -3.82, 0.82), bumper_m, bevel=0.04, seg=3))
    for k in range(10):
        p.append(B(f'stripe{k}', (0.08, 0.02, 0.33), (-1.1 + k * 0.245, -3.97, 0.82), blackp, rot=(0, 0.6, 0)))
    for x in (-1.15, 1.15):
        for j in range(3):
            p.append(L(f'pom{x}{j}', [(0.0, 0.0), (0.025, 0.03), (0.02, 0.12), (0.0, 0.14)], tassel2 if j % 2 else tassel, seg=6))
            p[-1].data.transform(Matrix.Rotation(math.pi, 4, 'X'))
            p[-1].data.transform(Matrix.Translation((x + j * 0.04 - 0.04, -3.95, 0.66)))
    p.append(C('thread', 0.002, (0.25, -3.97, 0.66), (0.25, -3.97, 0.4), rope, seg=4))
    p.append(sphere('lemon', 0.03, (0.25, -3.97, 0.62), lemon, seg=10))
    for k in range(5):
        p.append(L(f'mirchi{k}', [(0.0, 0.0), (0.008, 0.01), (0.006, 0.06), (0.0, 0.07)], chilli, seg=6))
        p[-1].data.transform(Matrix.Rotation(math.pi, 4, 'X'))
        p[-1].data.transform(Matrix.Translation((0.25 + (k - 2) * 0.012, -3.97, 0.58 - k * 0.012)))
    p.append(B('plate_f', (0.5, 0.02, 0.14), (0, -3.98, 1.02), M('plate', '#fdfdf5', roughness=0.6)))

    # --- cargo body: plank sides with steel hinges and latches, rope hooks
    p.append(B('bed', (2.4, 5.1, 0.12), (0, 1.1, 0.96), wood, bevel=0.01, grain='y', paint=dusty))
    for xs in (-1.18, 1.18):
        sx = 1 if xs > 0 else -1
        for k in range(5):  # stacked planks
            p.append(B(f'plank{xs}{k}', (0.06, 5.1, 0.28), (xs, 1.1, 1.14 + k * 0.3), wood, bevel=0.012, grain='y', paint=dusty))
        for y in (-1.0, 0.3, 1.6, 2.9):  # steel stanchions, latches, rope hooks
            p.append(B(f'stan{xs}{y}', (0.05, 0.08, 1.52), (xs + sx * 0.04, y, 1.74), blackp))
            p.append(B(f'latch{xs}{y}', (0.03, 0.12, 0.05), (xs + sx * 0.07, y + 0.1, 2.25), chrome))
            p.append(C(f'hook{xs}{y}', 0.012, (xs + sx * 0.05, y, 1.0), (xs + sx * 0.12, y, 0.96), chrome, seg=6))
        for y in (-0.6, 2.4):  # hinges along the bottom
            p.append(B(f'hinge{xs}{y}', (0.03, 0.25, 0.06), (xs + sx * 0.04, y, 1.05), blackp))
    p.append(B('front_wall', (2.4, 0.08, 1.9), (0, -1.42, 1.95), wood, bevel=0.012, grain='x', paint=dusty))
    p.append(B('tail_wall', (2.4, 0.08, 1.5), (0, 3.62, 1.75), wood, bevel=0.012, grain='x', paint=dusty))
    for x in (-1.21, 1.21):
        p.append(B(f'toprail{x}', (0.07, 5.15, 0.07), (x, 1.1, 2.52), blackp))
    # lumpy tarpaulin load, lashed with criss-cross rope
    bm = bmesh.new()
    nx, ny = 10, 24
    grid = []
    for j in range(ny + 1):
        row = []
        for i in range(nx + 1):
            u, v = i / nx, j / ny
            x = -1.12 + 2.24 * u
            y = -1.3 + 4.85 * v
            hump = math.sin(math.pi * u) ** 0.6 * (0.55 + 0.25 * noise.noise(V((u * 3, v * 5, 1))))
            z = 2.5 + hump * min(1.0, math.sin(math.pi * v) * 3)
            row.append(bm.verts.new((x, y, z)))
        grid.append(row)
    for j in range(ny):
        for i in range(nx):
            f = bm.faces.new((grid[j][i], grid[j][i + 1], grid[j + 1][i + 1], grid[j + 1][i]))
            f.smooth = True
    tarp_o = _obj('tarp_load', bm, tarp, smooth_bevels=False)
    tarp_o.data.uv_layers.new(name='UVMap')
    paint_vertex(tarp_o, lambda co, n: tuple([0.75 + 0.25 * n3(co, 2.5)] * 3))
    p.append(tarp_o)
    for k in range(5):
        y0 = -1.1 + k * 0.95
        y1 = y0 + 0.95
        for a, b in (((-1.2, y0, 2.45), (1.2, y1, 2.45)), ((1.2, y0, 2.45), (-1.2, y1, 2.45))):
            mid = ((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, 3.12)
            p += tube(f'rope{k}{a[0]}', [a, mid, b], 0.015, rope, seg=5)
    # mud flaps with reflectors behind the rear wheels, a striped tail guard, tail lamps
    for x in (-1.0, 1.0):
        p.append(B(f'flap{x}', (0.5, 0.02, 0.55), (x, 3.3, 0.5), rubber))
        p.append(B(f'flaprefl{x}', (0.12, 0.025, 0.05), (x, 3.29, 0.4), refl))
        p.append(B(f'tail{x}', (0.22, 0.04, 0.1), (x * 0.95, 3.68, 1.0), red, bevel=0.01))
    p.append(B('tailguard', (2.2, 0.08, 0.14), (0, 3.6, 0.55), bumper_m, bevel=0.02))
    for k in range(8):
        p.append(B(f'tgstripe{k}', (0.1, 0.085, 0.145), (-0.95 + k * 0.27, 3.6, 0.55), blackp, rot=(0, 0.6, 0)))
    p.append(B('plate_r', (0.5, 0.02, 0.2), (0, 3.67, 0.8), M('plate_r', '#f4d23a', roughness=0.6)))
    # painted art panels (textures drawn in the game), as before
    decal('tailboard', 2.3, 1.4, (0, 3.67, 1.75), (0, 0, math.pi), tail)
    decal('sideart_l', 4.9, 1.3, (-1.25, 1.1, 1.75), (0, 0, -math.pi / 2), side)
    decal('sideart_r', 4.9, 1.3, (1.25, 1.1, 1.75), (0, 0, math.pi / 2), side)
    decals = [o for o in bpy.context.scene.objects if o.name in ('tailboard', 'sideart_l', 'sideart_r')]
    for d in decals:
        paint_vertex(d, lambda co, n: (1.0, 1.0, 1.0))
    export_named('truck.glb', with_lod('truck', join('truck', p + decals), 0.12))


# ---------------------------------------------------------------- car
def loft(name, sections, m, closed=True):
    """Skins a list of cross-sections (each a list of 3D points, same count) into a smooth shell."""
    bm = bmesh.new()
    rows = [[bm.verts.new(V(p)) for p in sec] for sec in sections]
    n = len(sections[0])
    for j in range(len(rows) - 1):
        for i in range(n if closed else n - 1):
            a, b = rows[j][i], rows[j][(i + 1) % n]
            c, d = rows[j + 1][(i + 1) % n], rows[j + 1][i]
            f = bm.faces.new((a, b, c, d))
            f.smooth = True
    # caps
    for row in (rows[0], rows[-1]):
        try:
            f = bm.faces.new(row)
            f.smooth = True
        except ValueError:
            pass
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    o = _obj(name, bm, m, smooth_bevels=False)
    o.data.uv_layers.new(name='UVMap')
    paint_vertex(o, lambda co, n_: (1.0, 1.0, 1.0))
    return o


def car():
    body = M('body', '#c62828', roughness=0.32, metallic=0.45)
    glass = M('glass_dark', '#1c2a33', roughness=0.06, metallic=0.5)
    tyre = M('tyre', '#1a1a1a', roughness=0.9)
    rim = M('rim', '#b0b0b0', roughness=0.35, metallic=0.9)
    lamp = M('headlamp', '#fff6d0', roughness=0.2, emission='#fff6d0', strength=2.0)
    tail = M('taillamp', '#b71c1c', roughness=0.3, emission='#ff1a1a', strength=0.8)
    amber = M('marker', '#ffb020', roughness=0.25, emission='#ff9a10', strength=0.6)
    trim = M('trim', '#2b2b2b', roughness=0.7)
    chrome = M('chrome', '#dcdfe2', roughness=0.12, metallic=1.0)
    plate = M('plate', '#fdfdf5', roughness=0.6)
    ink = M('plate_ink', '#111111', roughness=0.6)
    p = []
    # body: cross-sections along Y (front at -1.85), each a rounded box outline with a waist
    def section(y, w, z0, z1, round_):
        pts = []
        for k in range(16):
            a = math.tau * k / 16
            cx, cz = math.cos(a), math.sin(a)
            sx = math.copysign(abs(cx) ** round_, cx)
            sz = math.copysign(abs(cz) ** round_, cz)
            pts.append((sx * w / 2, y, (z0 + z1) / 2 + sz * (z1 - z0) / 2))
        return pts
    ys = [-1.86, -1.75, -1.4, -0.9, 0.0, 0.9, 1.5, 1.8, 1.88]
    ws = [1.45, 1.6, 1.66, 1.68, 1.68, 1.68, 1.66, 1.6, 1.5]
    z1s = [0.66, 0.78, 0.86, 0.9, 0.92, 0.92, 0.9, 0.86, 0.8]
    lower = loft('lower', [section(y, w, 0.3, z1, 0.45) for y, w, z1 in zip(ys, ws, z1s)], body)
    p.append(lower)
    # greenhouse: tapered cabin
    cys = [-0.95, -0.6, 0.2, 1.05, 1.5]
    cws = [1.5, 1.48, 1.44, 1.42, 1.38]
    ctop = [0.95, 1.38, 1.46, 1.44, 1.05]
    p.append(loft('cabin', [section(y, w, 0.88, z1, 0.35) for y, w, z1 in zip(cys, cws, ctop)], body))
    # glass set just proud of the cabin: windscreen, rear glass, side windows
    p.append(B('windscreen', (1.3, 0.04, 0.42), (0, -0.78, 1.16), glass, bevel=0.03, rot=(-0.95, 0, 0)))
    p.append(B('rear_glass', (1.2, 0.04, 0.34), (0, 1.3, 1.2), glass, bevel=0.03, rot=(0.8, 0, 0)))
    for x in (-0.735, 0.735):
        sx = 1 if x > 0 else -1
        p.append(B(f'sidefront{x}', (0.02, 0.7, 0.38), (x, -0.25, 1.17), glass, bevel=0.03))
        p.append(B(f'siderear{x}', (0.02, 0.62, 0.36), (x * 0.99, 0.6, 1.18), glass, bevel=0.03))
        p.append(B(f'bpillar{x}', (0.025, 0.06, 0.42), (x * 1.01, 0.18, 1.16), trim))
        for y in (-0.62, 0.18, 0.98):  # door seams
            p.append(B(f'seam{x}{y}', (0.01, 0.008, 0.55), (x * 1.143, y, 0.62), trim))
        for y in (0.0, 0.85):
            p.append(B(f'dhandle{x}{y}', (0.02, 0.12, 0.025), (x * 1.15, y, 0.82), chrome, bevel=0.006))
        p.append(B(f'mirror{x}', (0.1, 0.13, 0.08), (x * 1.13, -0.7, 1.02), body, bevel=0.025))
        p.append(B(f'mirrorglass{x}', (0.005, 0.11, 0.06), (x * 1.13 + sx * 0.0, -0.636, 1.02), chrome, rot=(0, 0, math.pi / 2)))
        p.append(B(f'skirt{x}', (0.03, 2.0, 0.08), (x * 1.13, 0.0, 0.33), trim))
        for y in (-1.15, 1.2):  # wheel arch liners
            p.append(L(f'arch{x}{y}', [(0.36, -0.1), (0.38, -0.1), (0.38, 0.1), (0.36, 0.1)], trim, seg=24))
            p[-1].data.transform(Matrix.Rotation(math.pi / 2, 4, 'Y'))
            p[-1].data.transform(Matrix.Translation((x * 1.0, y, 0.32)))
    for y in (-1.15, 1.2):
        for x in (-0.76, 0.76):
            p.append(wheel(f'w{x}{y}', (x, y, 0.32), 0.31, 0.2, tyre, rim, chrome, side=1 if x > 0 else -1, studs=4, rim_r=0.2))
    for x in (-0.36, 0.36):
        p.append(C(f'wiper{x}', 0.006, (x - 0.25, -0.98, 0.95), (x + 0.2, -0.98, 0.97), trim, seg=5))
    for x in (-0.55, 0.55):
        sx = 1 if x > 0 else -1
        p.append(B(f'lamp{x}', (0.34, 0.06, 0.13), (x, -1.83, 0.72), lamp, bevel=0.03, rot=(0, 0, -sx * 0.25)))
        p.append(B(f'ind{x}', (0.08, 0.05, 0.05), (x * 1.38, -1.8, 0.62), amber, bevel=0.01))
        p.append(B(f'tail{x}', (0.18, 0.06, 0.22), (x * 1.3, 1.83, 0.78), tail, bevel=0.025))
    p.append(B('grille', (0.75, 0.04, 0.12), (0, -1.86, 0.6), trim, bevel=0.02))
    for k in range(4):
        p.append(B(f'gslat{k}', (0.72, 0.045, 0.012), (0, -1.865, 0.55 + k * 0.03), chrome))
    p.append(B('bumper_f', (1.62, 0.14, 0.18), (0, -1.86, 0.42), trim, bevel=0.05, seg=3))
    p.append(B('bumper_r', (1.62, 0.14, 0.18), (0, 1.86, 0.42), trim, bevel=0.05, seg=3))
    p.append(B('plate', (0.5, 0.02, 0.12), (0, -1.94, 0.45), plate, bevel=0.005))
    t = text_mesh('platetext', 'UP16 AB 2041', 0.07, ink, centre=(0, 0.45, 1.951))
    # text_mesh lays out in game frame facing -z; game -z = Blender +y: the car's front faces -y, so flip it round
    t.data.transform(Matrix.Rotation(math.pi, 4, 'Z'))
    p.append(t)
    p.append(C('exhaust', 0.025, (0.45, 1.8, 0.32), (0.45, 1.95, 0.32), chrome, seg=10))
    p.append(B('antenna', (0.01, 0.01, 0.35), (0.1, 1.2, 1.6), trim, rot=(0.3, 0, 0)))
    export_named('car.glb', with_lod('car', join('car', p), 0.15))


# ---------------------------------------------------------------- motorbike
def motorbike():
    body = M('body', '#1565c0', roughness=0.32, metallic=0.4)
    tyre = M('tyre', '#1a1a1a', roughness=0.9)
    chrome = M('chrome', '#d0d3d6', roughness=0.15, metallic=1.0)
    alu = M('alu_engine', '#9ea2a6', roughness=0.4, metallic=0.9)
    black = M('frame_black', '#1b1b1b', roughness=0.5, metallic=0.4)
    seat = M('seat', '#222222', roughness=0.8)
    lamp = M('headlamp', '#fff6d0', roughness=0.2, emission='#fff6d0', strength=2.0)
    amber = M('marker', '#ffb020', roughness=0.25, emission='#ff9a10', strength=0.6)
    tail = M('taillamp', '#b71c1c', roughness=0.3, emission='#ff1a1a', strength=0.8)
    plate = M('plate', '#fdfdf5', roughness=0.6)
    p = []
    for y in (-0.68, 0.68):
        # tyre, rim, 36 spokes laced to a drum hub
        t = L(f'tyre{y}', [(0.26, -0.04), (0.28, -0.055), (0.31, -0.05), (0.325, -0.025), (0.325, 0.025), (0.31, 0.05), (0.28, 0.055),
                           (0.26, 0.04)], tyre, seg=36)
        t.data.transform(Matrix.Rotation(math.pi / 2, 4, 'Y'))
        t.data.transform(Matrix.Translation((0, y, 0.32)))
        p.append(t)
        rr = L(f'rim{y}', [(0.245, -0.025), (0.262, -0.03), (0.262, 0.03), (0.245, 0.025)], chrome, seg=36)
        rr.data.transform(Matrix.Rotation(math.pi / 2, 4, 'Y'))
        rr.data.transform(Matrix.Translation((0, y, 0.32)))
        p.append(rr)
        hub = L(f'hub{y}', [(0.0, -0.06), (0.06, -0.06), (0.075, -0.03), (0.075, 0.03), (0.06, 0.06), (0.0, 0.06)], alu, seg=18)
        hub.data.transform(Matrix.Rotation(math.pi / 2, 4, 'Y'))
        hub.data.transform(Matrix.Translation((0, y, 0.32)))
        p.append(hub)
        for k in range(36):
            a = math.tau * k / 36
            off = 0.05 if k % 2 else -0.05
            a2 = a + (0.25 if k % 4 < 2 else -0.25)
            p.append(C(f'spoke{y}{k}', 0.0018, (off, y + math.cos(a) * 0.06, 0.32 + math.sin(a) * 0.06),
                       (0.0, y + math.cos(a2) * 0.248, 0.32 + math.sin(a2) * 0.248), chrome, seg=3, caps=False))
    # tubular frame: backbone, down tube, seat rails
    p += tube('backbone', [(0, -0.5, 0.95), (0, -0.2, 0.85), (0, 0.25, 0.78)], 0.025, black)
    p += tube('downtube', [(0, -0.5, 0.95), (0, -0.4, 0.55), (0, -0.15, 0.35)], 0.022, black)
    for x in (-0.09, 0.09):
        p += tube(f'seatrail{x}', [(x, 0.0, 0.8), (x, 0.5, 0.82), (x, 0.75, 0.86)], 0.014, black)
        p += tube(f'swingarm{x}', [(x, -0.05, 0.4), (x, 0.4, 0.36), (x, 0.68, 0.32)], 0.018, black)
        p.append(C(f'shock{x}', 0.022, (x * 1.2, 0.55, 0.36), (x * 1.2, 0.45, 0.78), chrome, seg=10))
        p.append(ring(f'spring{x}', 0.028, 0.005, 0, M('spring_red', '#b5231a', roughness=0.4), seg=10, rseg=4))
        p[-1].data.transform(Matrix.Translation((x * 1.2, 0.5, 0.6)))
    # tank: lofted teardrop with knee recesses
    secs = []
    for j, (y, w, h) in enumerate(((-0.4, 0.18, 0.14), (-0.3, 0.3, 0.2), (-0.12, 0.32, 0.22), (0.05, 0.26, 0.18), (0.15, 0.16, 0.1))):
        sec = []
        for k in range(14):
            a = math.tau * k / 14
            sec.append((math.cos(a) * w / 2, y, 0.86 + math.sin(a) * h / 2 + (0.02 if math.sin(a) > 0 else 0)))
        secs.append(sec)
    p.append(loft('tank', secs, body))
    p.append(C('tankcap', 0.035, (0, -0.2, 0.97), (0, -0.2, 0.985), chrome, seg=14))
    # ribbed seat
    p.append(B('seat', (0.27, 0.62, 0.09), (0, 0.42, 0.88), seat, bevel=0.04, seg=3))
    for k in range(6):
        p.append(B(f'rib{k}', (0.26, 0.012, 0.01), (0, 0.18 + k * 0.08, 0.93), M('seat_rib', '#161616', roughness=0.7)))
    for x in (-0.13, 0.13):
        p.append(B(f'sidepanel{x}', (0.02, 0.28, 0.17), (x, 0.3, 0.68), body, bevel=0.02))
    # finned engine block, cylinder leaning forward, crankcase, kick lever, exhaust with heat shield
    p.append(B('crankcase', (0.26, 0.32, 0.2), (0, -0.02, 0.42), alu, bevel=0.05, seg=3))
    for k in range(7):
        p.append(B(f'fin{k}', (0.2, 0.16, 0.012), (0, -0.2, 0.55 + k * 0.024), alu, bevel=0.004, rot=(0.35, 0, 0)))
    p.append(C('kick', 0.01, (0.15, 0.1, 0.45), (0.17, 0.25, 0.38), chrome, seg=6))
    p += tube('exhaust', [(0.06, -0.25, 0.48), (0.12, -0.15, 0.32), (0.17, 0.2, 0.33), (0.18, 0.7, 0.38)], 0.032, chrome, seg=10)
    p.append(B('heatshield', (0.03, 0.3, 0.08), (0.205, 0.4, 0.36), black, bevel=0.015))
    p.append(B('chainguard', (0.03, 0.55, 0.07), (-0.11, 0.4, 0.38), black, bevel=0.015))
    # telescopic forks, triple clamp, headlamp nacelle, handlebar, mirrors, indicators
    for x in (-0.08, 0.08):
        p.append(C(f'fork{x}', 0.022, (x, -0.68, 0.33), (x, -0.55, 0.72), chrome, seg=10))
        p.append(C(f'forkcover{x}', 0.03, (x, -0.55, 0.72), (x, -0.5, 0.92), black, seg=10))
    p.append(B('clamp', (0.22, 0.06, 0.04), (0, -0.5, 0.94), black, bevel=0.01))
    p.append(L('nacelle', [(0.0, -0.06), (0.1, -0.06), (0.11, 0.0), (0.09, 0.05), (0.0, 0.06)], body, seg=18))
    p[-1].data.transform(Matrix.Rotation(math.pi / 2, 4, 'X'))
    p[-1].data.transform(Matrix.Translation((0, -0.6, 0.92)))
    p.append(L('headlight', [(0.0, 0.0), (0.085, 0.0), (0.0, 0.02)], lamp, seg=18))
    p[-1].data.transform(Matrix.Rotation(math.pi / 2, 4, 'X'))
    p[-1].data.transform(Matrix.Translation((0, -0.665, 0.92)))
    p += tube('handlebar', [(-0.36, -0.42, 1.02), (-0.15, -0.47, 1.0), (0.15, -0.47, 1.0), (0.36, -0.42, 1.02)], 0.012, chrome)
    for x in (-0.36, 0.36):
        p.append(C(f'grip{x}', 0.017, (x, -0.42, 1.02), (x + math.copysign(0.1, x), -0.4, 1.03), seat, seg=10))
        p.append(C(f'mstem{x}', 0.006, (x * 0.7, -0.45, 1.02), (x * 0.75, -0.42, 1.25), chrome, seg=5))
        p.append(L(f'mirror{x}', [(0.0, 0.0), (0.045, 0.0), (0.05, 0.012), (0.0, 0.016)], black, seg=14))
        p[-1].data.transform(Matrix.Rotation(math.pi / 2, 4, 'X'))
        p[-1].data.transform(Matrix.Translation((x * 0.75, -0.42, 1.27)))
        p.append(B(f'indf{x}', (0.05, 0.06, 0.035), (x * 0.4, -0.62, 0.86), amber, bevel=0.01))
        p.append(B(f'indr{x}', (0.05, 0.06, 0.035), (x * 0.4, 0.9, 0.84), amber, bevel=0.01))
    # rear mudguard, grab rail, carrier, tail lamp, plate, footpegs, side stand
    mg = L('mudguard', [(0.33, -0.07), (0.345, -0.07), (0.345, 0.07), (0.33, 0.07)], body, seg=24)
    mg.data.transform(Matrix.Rotation(math.pi / 2, 4, 'Y'))
    mg.data.transform(Matrix.Translation((0, 0.68, 0.32)))
    for v in mg.data.vertices:  # keep only the upper-rear arc
        pass
    bm = bmesh.new()
    bm.from_mesh(mg.data)
    drop = [v for v in bm.verts if v.co.z < 0.45 or v.co.y < 0.55]
    bmesh.ops.delete(bm, geom=drop, context='VERTS')
    bm.to_mesh(mg.data)
    bm.free()
    p.append(mg)
    p += tube('grabrail', [(-0.12, 0.55, 0.9), (-0.14, 0.85, 0.92), (0.14, 0.85, 0.92), (0.12, 0.55, 0.9)], 0.012, chrome)
    p.append(B('carrier', (0.3, 0.3, 0.02), (0, 0.78, 0.94), chrome))
    for k in range(4):
        p.append(B(f'carslat{k}', (0.02, 0.3, 0.025), (-0.12 + k * 0.08, 0.78, 0.95), chrome))
    p.append(B('taillamp', (0.12, 0.05, 0.06), (0, 0.95, 0.8), tail, bevel=0.015))
    p.append(B('plate', (0.18, 0.01, 0.12), (0, 0.98, 0.68), plate))
    p.append(B('plate_f', (0.16, 0.01, 0.1), (0, -0.72, 0.62), plate))
    for x in (-0.16, 0.16):
        p.append(C(f'peg{x}', 0.012, (x * 0.6, 0.02, 0.32), (x, 0.02, 0.32), seat, seg=8))
    p.append(C('stand', 0.01, (-0.1, 0.15, 0.34), (-0.2, 0.25, 0.03), black, seg=6))
    export_named('motorbike.glb', with_lod('motorbike', join('motorbike', p), 0.15))


VEHICLES = [truck, car, motorbike]

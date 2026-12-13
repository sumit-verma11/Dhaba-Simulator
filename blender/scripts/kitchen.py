"""Kitchen stations and the food on them, as named pieces of public/models/kitchen.glb.

    python3 blender/scripts/props.py kitchen

Each piece's origin is its base centre (game coordinates, y up, front toward -z unless noted), so the game
places it like any prop. Food and liquid pieces have plain materials the game tints by state (Model `look`).

Furniture: back_counter (5 m, open bays with stacked pans, a jute atta sack, tins), paratha_counter
(2.6 m long, front toward -z, rotated in the game), dough_table, mooda (cane stool), patra (low stool),
sink (brick platform, steel tub, wall pipe with brass tap, soap dish, scrubber, mug), sink_water,
water_matka (iron ring stand, matka, steel lid, upturned brass lota).
Ingredients: jar_patti, jar_cheeni (glass jar, contents, ribbed red lid, lettered label), ginger_basket
(woven cane, knobbly ginger), glass_tray, ghee_tin, karchi, makkhan_pot, malai_bowl, aloo_bowl,
aloo_filling, cover_cloth (a gamchha draped over the paratha things), matka_cloth.
Food states: liquid (unit disc with meniscus), tadka_swirl, roti, paratha, paratha_rim, smear, fly,
onions, curry, egg_cracked, whisked, masala_pile, omelette, omelette_masala.
"""
import math
import random

import bmesh
import bpy
from mathutils import Vector, noise

from common import _link, lathe, material
from dhaba import T, _obj, block, cyl, export_named, finish, join, n3
from texbake import paint_vertex, tile_material

R = random.Random(11)


def mat(name, color, **kw):
    m = material(name, color, **kw)
    m.use_backface_culling = kw.pop('cull', True) if 'cull' in kw else True
    return m


def lath(name, profile, m, pos=(0, 0, 0), seg=32, paint=None, smooth=True):
    """Lathe a (radius, height) profile and place it at a game position."""
    o = lathe(name, profile, m, segments=seg, smooth=smooth)
    o.data.transform(__import__('mathutils').Matrix.Translation(T(*pos)))
    return finish(o, m, None, paint)


def blob(name, balls, m, res=0.012, paint=None, budget=400):
    """Metaball shape (organic: ginger, butter, sacks) converted to a mesh. balls: (pos, radius, scale).
    Blender clamps metaball resolution, so small shapes are built enlarged and shrunk back."""
    S = max(1.0, 0.06 / min(r for _, r, _ in balls))
    mb = bpy.data.metaballs.new(name)
    mb.resolution = res * S
    mb.render_resolution = res * S
    for pos, r, sc in balls:
        el = mb.elements.new()
        el.co = T(*pos) * S
        el.radius = r * S * 1.8  # the surface sits at ~0.55 of a metaball's radius (threshold 0.6)
        if tuple(sc) != (1, 1, 1):
            el.type = 'ELLIPSOID'   # sizes are ratios on the radius (game x, z, y -> Blender x, y, z)
            el.size_x, el.size_y, el.size_z = sc[0], sc[2], sc[1]
    o = _link(bpy.data.objects.new(name, mb))
    deps = bpy.context.evaluated_depsgraph_get()
    deps.update()
    me = bpy.data.meshes.new_from_object(o.evaluated_get(deps))
    bpy.data.objects.remove(o)
    for v in me.vertices:
        v.co /= S
    out = _link(bpy.data.objects.new(name + '_m', me))
    out.data.materials.clear()
    out.data.materials.append(m)
    for p in out.data.polygons:
        p.use_smooth = True
    if not me.polygons:
        print(f'WARNING: blob {name} is empty')
    tris = sum(len(p.vertices) - 2 for p in me.polygons)
    if tris > budget:  # keep organic shapes within a triangle budget
        dec = out.modifiers.new('dec', 'DECIMATE')
        dec.ratio = budget / tris
        bpy.ops.object.select_all(action='DESELECT')
        out.select_set(True)
        bpy.context.view_layer.objects.active = out
        bpy.ops.object.convert(target='MESH')
        out.select_set(False)
    return finish(out, m, None, paint)


def disc(name, radius, m, rings=6, sectors=32, height_fn=None, paint=None, y=0.0):
    """A polar-grid disc (face up) whose height is height_fn(r_norm, angle)."""
    bm = bmesh.new()
    centre = bm.verts.new(T(0, y + (height_fn(0, 0) if height_fn else 0), 0))
    rings_v = []
    for i in range(1, rings + 1):
        t = i / rings
        row = []
        for k in range(sectors):
            a = math.tau * k / sectors
            h = height_fn(t, a) if height_fn else 0.0
            row.append(bm.verts.new(T(math.cos(a) * radius * t, y + h, math.sin(a) * radius * t)))
        rings_v.append(row)
    for k in range(sectors):
        bm.faces.new((centre, rings_v[0][(k + 1) % sectors], rings_v[0][k]))
    for i in range(rings - 1):
        for k in range(sectors):
            a, b = rings_v[i][k], rings_v[i][(k + 1) % sectors]
            c, d = rings_v[i + 1][(k + 1) % sectors], rings_v[i + 1][k]
            bm.faces.new((a, b, c, d))
    for f in bm.faces:
        f.smooth = True
    bm.normal_update()
    for f in bm.faces:
        if f.normal.z < 0:
            f.normal_flip()
    o = _obj(name, bm, m, smooth_bevels=False)
    # planar UVs over the disc (0..1) for any texture
    uv = o.data.uv_layers.new(name='UVMap')
    for poly in o.data.polygons:
        for li in poly.loop_indices:
            co = o.data.vertices[o.data.loops[li].vertex_index].co
            uv.data[li].uv = (co.x / (2 * radius) + 0.5, co.y / (2 * radius) + 0.5)
    paint_vertex(o, paint or (lambda co, n: (1.0, 1.0, 1.0)))
    return o


def text_mesh(name, body, size, m, wrap_r=None, centre=(0, 0, 0)):
    """Lettering as real geometry; optionally wrapped round a cylinder of radius wrap_r (facing -z)."""
    cu = bpy.data.curves.new(name, 'FONT')
    cu.body = body
    cu.size = size
    cu.align_x = 'CENTER'
    cu.align_y = 'CENTER'
    cu.resolution_u = 2
    o = _link(bpy.data.objects.new(name, cu))
    deps = bpy.context.evaluated_depsgraph_get()
    deps.update()
    me = bpy.data.meshes.new_from_object(o.evaluated_get(deps))
    bpy.data.objects.remove(o)
    cx, cy, cz = centre
    for v in me.vertices:
        x, yv = v.co.x, v.co.y   # font is laid out in x (along) and y (up)
        if wrap_r:
            a = x / wrap_r
            p = (cx + math.sin(a) * (wrap_r + 0.0006), cy + yv, cz - math.cos(a) * (wrap_r + 0.0006))
        else:
            p = (cx + x, cy + yv, cz - 0.0006)
        v.co = T(*p)
    out = _link(bpy.data.objects.new(name + '_m', me))
    out.data.materials.append(m)
    for p in out.data.polygons:
        p.use_smooth = False
    me.uv_layers.new(name='UVMap')
    paint_vertex(out, lambda co, n: (1.0, 1.0, 1.0))
    return out


# ---------------------------------------------------------------- materials
def mats():
    M = {}
    M['cement'] = tile_material('cement')
    M['tile'] = tile_material('tile')
    M['kadappa'] = tile_material('kadappa')
    M['wood'] = tile_material('wood')
    M['brick'] = tile_material('brick')
    M['clay'] = tile_material('clay')
    M['gamchha'] = tile_material('gamchha')
    for k in list(M):
        M[k].use_backface_culling = True
    M['gamchha'].use_backface_culling = False
    M['steel'] = mat('k_steel', '#cfd3d6', roughness=0.22, metallic=1.0)
    M['alu'] = mat('k_alu', '#b9bcbf', roughness=0.45, metallic=1.0)
    M['iron'] = mat('k_iron', '#3b3632', roughness=0.7, metallic=0.8)
    M['brass'] = mat('k_brass', '#c9962e', roughness=0.3, metallic=1.0)
    M['glass'] = mat('k_glass', '#e8f4f0', roughness=0.05, alpha=0.3)
    M['red'] = mat('k_redlid', '#b8231c', roughness=0.45)
    M['label'] = mat('k_label', '#f2e6c8', roughness=0.8)
    M['ink'] = mat('k_ink', '#7a1a12', roughness=0.7)
    M['patti'] = mat('k_patti', '#3b2414', roughness=0.95)
    M['sugar'] = mat('k_sugar', '#f6f3ec', roughness=0.4)
    M['cane'] = mat('k_cane', '#c9a46a', roughness=0.85)
    M['ginger'] = mat('k_ginger', '#c9a46a', roughness=0.9)
    M['ghee'] = mat('k_ghee', '#f2c94c', roughness=0.25)
    M['butter'] = mat('k_butter', '#fbf6e6', roughness=0.55)
    M['malai'] = mat('k_malai', '#fff3cf', roughness=0.7)
    M['aloo'] = mat('k_aloo', '#d9a531', roughness=0.95)
    M['jute'] = mat('k_jute', '#a78553', roughness=1.0)
    M['soap'] = mat('k_soap', '#e8d36b', roughness=0.5)
    M['scrub'] = mat('k_scrub', '#7a5a34', roughness=1.0)
    M['mug'] = mat('k_mug', '#2f7fb8', roughness=0.4)
    M['pipe'] = mat('k_pipe', '#6b6b6b', roughness=0.5, metallic=0.7)
    M['water'] = mat('k_water', '#b8c9c4', roughness=0.08, alpha=0.75)
    M['muslin'] = mat('k_muslin', '#efe7d6', roughness=0.95)
    M['twine'] = mat('k_twine', '#8a6a3a', roughness=1.0)
    # tintable food (the game sets colour / roughness per state)
    for k, c, r in (('liquid', '#a5703f', 0.4), ('tadka', '#c0392b', 0.3), ('roti', '#efdcb0', 0.9),
                    ('paratha', '#efdcb0', 0.8), ('paratha_rim', '#e2c27f', 0.9), ('smear', '#7a5a2a', 1.0),
                    ('onion', '#e8dcc8', 0.5), ('curry', '#8e2d12', 0.35), ('egg_white', '#f7f3e8', 0.25),
                    ('yolk', '#f0a91c', 0.25), ('whisked', '#e8b93a', 0.45), ('omelette', '#f6d24a', 0.4),
                    ('chicken', '#c9774a', 0.5), ('masala_onion', '#e9d2e0', 0.6), ('chilli', '#3f8f2a', 0.5)):
        M[k] = mat(k, c, roughness=r)
    M['fly'] = mat('k_fly', '#141414', roughness=0.4)
    M['wing'] = mat('k_wing', '#c8d4dc', roughness=0.1, alpha=0.35)
    M['eye'] = mat('k_eye', '#6a1a10', roughness=0.3)
    return M


# ---------------------------------------------------------------- furniture
def counter(name, L, D, H, M, contents=True):
    """A kitchen counter of length L (x), depth D (z), top at H; open bays face -z."""
    c = M['cement']
    g = lambda co, n: tuple([0.82 + 0.15 * n3(co, 2.2)] * 3)
    dirty_low = lambda co, n: tuple([(0.7 + 0.25 * min(1.0, co.z / 0.4)) * (0.9 + 0.1 * n3(co, 3))] * 3)
    parts = [
        block(f'{name}_kick', (-L / 2 + 0.03, 0, -D / 2 + 0.07), (L / 2 - 0.03, 0.09, D / 2), c, paint=lambda co, n: (0.5, 0.48, 0.45)),
        block(f'{name}_back', (-L / 2, 0.09, D / 2 - 0.06), (L / 2, H, D / 2), c, cell=0.4, paint=g),
        block(f'{name}_floor', (-L / 2, 0.09, -D / 2 + 0.03), (L / 2, 0.12, D / 2 - 0.06), c, bevel=0.006, paint=dirty_low),
        block(f'{name}_shelf', (-L / 2, 0.44, -D / 2 + 0.03), (L / 2, 0.47, D / 2 - 0.06), c, bevel=0.006, paint=g),
    ]
    n_bays = max(1, round(L / 1.25))
    xs = [-L / 2 + i * L / n_bays for i in range(n_bays + 1)]
    for i, x in enumerate(xs):
        x0 = x - (0 if i == 0 else 0.03)
        x1 = x + (0.06 if i == 0 else (0 if i == n_bays else 0.03))
        if i == n_bays:
            x0 = x - 0.06
        parts.append(block(f'{name}_post{i}', (x0, 0.09, -D / 2), (x1, H, D / 2 - 0.06), c, bevel=0.006, paint=dirty_low))
        # glazed tiles on the front of each post
        parts.append(block(f'{name}_ptile{i}', (x0 + 0.004, 0.12, -D / 2 - 0.01), (x1 - 0.004, H - 0.14, -D / 2), M['tile'],
                           cell=0.15, paint=dirty_low))
    # tiled fascia under the top, and the black stone top with a rounded nose
    parts.append(block(f'{name}_fascia', (-L / 2, H - 0.14, -D / 2 - 0.012), (L / 2, H, D / 2 - 0.06), M['tile'], cell=0.15,
                       paint=lambda co, n: tuple([0.85 + 0.1 * n3(co, 4)] * 3)))
    parts.append(block(f'{name}_top', (-L / 2 - 0.03, H, -D / 2 - 0.045), (L / 2 + 0.03, H + 0.03, D / 2 + 0.01), M['kadappa'],
                       bevel=0.014, seg=4, cell=0.3, paint=lambda co, n: tuple([0.88 + 0.12 * n3(co, 3)] * 3)))
    if contents:
        for i in range(n_bays):
            cx = (xs[i] + xs[i + 1]) / 2
            kind = (i + (0 if name == 'back_counter' else 1)) % 4
            if kind == 0:   # nested aluminium patilas, upturned
                for k, r in enumerate((0.19, 0.16, 0.13)):
                    parts.append(lath(f'{name}_pat{i}{k}', [(0.0, 0.0), (r, 0.0), (r + 0.006, 0.02), (r + 0.012, 0.15 - k * 0.02),
                                                         (0.0, 0.15 - k * 0.02)], M['alu'], (cx - 0.15 + k * 0.02, 0.12 + 0.002, 0.0), seg=28))
                parts.append(lath(f'{name}_kad{i}', [(0, 0), (0.17, 0), (0.2, 0.06), (0.21, 0.065), (0, 0.065)], M['iron'],
                                  (cx + 0.3, 0.47, 0.05), seg=24))
            elif kind == 1:  # a jute sack of atta, slumped, its mouth rolled down
                sack = blob(f'{name}_sack{i}', [((cx, 0.24, 0.02), 0.2, (1.1, 0.75, 0.85)), ((cx + 0.06, 0.12, 0.0), 0.22, (1.2, 0.5, 0.9)),
                                                 ((cx - 0.05, 0.36, 0.03), 0.14, (1, 0.7, 0.9))], M['jute'], res=0.03, budget=700,
                            paint=lambda co, n: tuple([0.85 + 0.15 * n3(co, 20)] * 3))
                parts.append(sack)
                parts.append(lath(f'{name}_tin{i}', [(0, 0), (0.09, 0), (0.09, 0.22), (0.085, 0.23), (0, 0.23)], M['alu'],
                                  (cx + 0.3, 0.47, 0.05), seg=20))
            elif kind == 2:  # a stack of steel thalis and a tower of katoris
                for k in range(6):
                    parts.append(lath(f'{name}_th{i}{k}', [(0, 0), (0.15, 0), (0.18, 0.02), (0.19, 0.022), (0, 0.012)], M['steel'],
                                      (cx - 0.1, 0.12 + k * 0.016, 0.0), seg=24))
                for k in range(5):
                    parts.append(lath(f'{name}_ka{i}{k}', [(0, 0), (0.03, 0), (0.045, 0.04), (0, 0.035)], M['steel'],
                                      (cx + 0.25, 0.47 + k * 0.025, 0.05), seg=16))
            else:            # onions in a cane basket and spare gas regulator box
                parts.append(lath(f'{name}_bk{i}', [(0, 0), (0.17, 0), (0.22, 0.14), (0.23, 0.15), (0.21, 0.15), (0.16, 0.012), (0, 0.012)],
                                  M['cane'], (cx, 0.12, 0.0), seg=24))
                onion = mat('k_onion_skin', '#9a4a5a', roughness=0.6)
                for k in range(7):
                    a = k * 2.4
                    parts.append(blob(f'{name}_on{i}{k}', [((cx + math.cos(a) * 0.09, 0.2 + (k > 4) * 0.05, math.sin(a) * 0.09), 0.05, (1, 0.85, 1))],
                                      onion, res=0.02, budget=120))
                parts.append(block(f'{name}_box{i}', (cx + 0.15, 0.47, -0.05), (cx + 0.4, 0.62, 0.15), mat('k_carton', '#b08a5a', roughness=0.9),
                                   bevel=0.004))
    return join(name, parts)


def dough_table(M):
    w = M['wood']
    p = []
    for x in (-0.4, 0.4):
        for z in (-0.3, 0.3):
            p.append(block(f'dt_leg{x}{z}', (x - 0.035, 0, z - 0.035), (x + 0.035, 0.66, z + 0.035), w, bevel=0.006, grain='z'))
    for z in (-0.3, 0.3):
        p.append(block(f'dt_apx{z}', (-0.42, 0.56, z - 0.02), (0.42, 0.64, z + 0.02), w, bevel=0.004, grain='x'))
    for x in (-0.4, 0.4):
        p.append(block(f'dt_apz{x}', (x - 0.02, 0.56, -0.32), (x + 0.02, 0.64, 0.32), w, bevel=0.004, grain='y'))
    for k in range(5):  # top planks with gaps, slightly uneven
        z0 = -0.35 + k * 0.142
        p.append(block(f'dt_plank{k}', (-0.46, 0.66, z0), (0.46, 0.7 + 0.002 * (k % 2), z0 + 0.136), w, bevel=0.005, grain='x',
                       paint=lambda co, n: tuple([0.75 + 0.25 * n3(co, 3)] * 3)))
    for k in range(4):  # slatted lower shelf
        z0 = -0.28 + k * 0.145
        p.append(block(f'dt_slat{k}', (-0.4, 0.15, z0), (0.4, 0.17, z0 + 0.12), w, bevel=0.003, grain='x'))
    # a steel bucket of water and a folded cloth on the shelf
    p.append(lath('dt_bucket', [(0, 0), (0.1, 0), (0.13, 0.2), (0.135, 0.205), (0.125, 0.2), (0.095, 0.01), (0, 0.01)], M['steel'], (-0.2, 0.17, 0)))
    p.append(block('dt_cloth', (0.05, 0.17, -0.12), (0.35, 0.2, 0.1), M['gamchha'], bevel=0.012))
    return join('dough_table', p)


def mooda(M):
    """A cane mooda: woven drum stool pinched at the waist, with a cushion top. Height 0.4."""
    c = M['cane']
    p = []
    prof = [(0.0, 0.0), (0.19, 0.0), (0.2, 0.02), (0.15, 0.2), (0.2, 0.38), (0.21, 0.4), (0.0, 0.4)]
    body = lath('mooda_body', prof, c, (0, 0, 0), seg=40)
    # basket weave: modulate the surface in and out
    for v in body.data.vertices:
        r = math.hypot(v.co.x, v.co.y)
        if r > 0.05:
            a = math.atan2(v.co.y, v.co.x)
            v.co.x += math.cos(a) * 0.004 * math.sin(a * 40) * math.sin(v.co.z * 120)
            v.co.y += math.sin(a) * 0.004 * math.sin(a * 40) * math.sin(v.co.z * 120)
    paint_vertex(body, lambda co, n: tuple([0.8 + 0.2 * math.sin(math.atan2(co.y, co.x) * 40) * math.sin(co.z * 120)] * 3))
    p.append(body)
    for y in (0.02, 0.2, 0.39):
        r = {0.02: 0.2, 0.2: 0.152, 0.39: 0.208}[y]
        p.append(lath(f'mooda_band{y}', [(r - 0.008, -0.01), (r + 0.006, -0.01), (r + 0.006, 0.01), (r - 0.008, 0.01)], M['twine'], (0, y, 0), seg=32))
    p.append(lath('mooda_cushion', [(0.0, 0.4), (0.19, 0.4), (0.2, 0.42), (0.17, 0.445), (0.0, 0.45)], M['gamchha'], (0, 0, 0), seg=32))
    return join('mooda', p)


def patra(M):
    """A low wooden stool (patra) with turned legs and a thick top. 0.5 x 0.34 x 0.5."""
    w = M['wood']
    p = [block('pt_top', (-0.25, 0.28, -0.25), (0.25, 0.34, 0.25), w, bevel=0.012, seg=3, grain='x',
               paint=lambda co, n: tuple([0.7 + 0.3 * n3(co, 4)] * 3))]
    for x in (-0.19, 0.19):
        for z in (-0.19, 0.19):
            p.append(lath(f'pt_leg{x}{z}', [(0, 0), (0.03, 0), (0.036, 0.04), (0.024, 0.09), (0.034, 0.15), (0.026, 0.22),
                                              (0.032, 0.28), (0, 0.28)], w, (x, 0, z), seg=12))
    for z in (-0.19, 0.19):
        p.append(cyl(f'pt_rung{z}', 0.012, (-0.19, 0.08, z), (0.19, 0.08, z), w, seg=8))
    return join('patra', p)


def sink(M):
    """Brick washing platform with a steel tub, wall pipe and brass tap, soap dish, coir scrubber, mug."""
    p = [block('sk_base', (-0.55, 0, -0.55), (0.55, 0.27, 0.55), M['brick'], bevel=0.008,
               paint=lambda co, n: tuple([(0.75 + 0.2 * min(1.0, co.z / 0.27)) * (0.9 + 0.1 * n3(co, 3))] * 3)),
         block('sk_top', (-0.57, 0.27, -0.57), (0.57, 0.3, 0.57), M['cement'], bevel=0.01,
               paint=lambda co, n: tuple([0.65 + 0.25 * n3(co, 2.5)] * 3)),
         block('sk_drain', (-0.57, 0.27, -0.06), (-0.5, 0.31, 0.06), M['cement'])]
    # wide steel tub with a rolled rim (open top), standing on the platform
    p.append(lath('sk_tub', [(0.0, 0.0), (0.36, 0.0), (0.38, 0.01), (0.42, 0.33), (0.435, 0.34), (0.43, 0.35), (0.415, 0.34),
                             (0.375, 0.02), (0.0, 0.012)], M['steel'], (0, 0.3, 0), seg=40))
    # GI pipe down the wall (+x) with an elbow, a brass tap pointing over the tub
    p.append(cyl('sk_pipe', 0.022, (0.5, 0.3, 0.0), (0.5, 1.4, 0.0), M['pipe'], seg=10))
    p.append(lath('sk_elbow', [(0, -0.03), (0.03, -0.03), (0.03, 0.03), (0, 0.03)], M['pipe'], (0.5, 1.35, 0), seg=10))
    p.append(cyl('sk_arm', 0.018, (0.5, 1.35, 0.0), (0.3, 1.35, 0.0), M['brass'], seg=10))
    p.append(cyl('sk_spout', 0.012, (0.3, 1.35, 0.0), (0.28, 1.28, 0.0), M['brass'], seg=8))
    p.append(cyl('sk_handle', 0.006, (0.34, 1.37, 0.0), (0.34, 1.42, 0.0), M['brass'], seg=6))
    p.append(block('sk_handlebar', (0.31, 1.415, -0.004), (0.37, 1.425, 0.004), M['brass']))
    for y in (0.6, 1.0):
        p.append(block(f'sk_clamp{y}', (0.47, y - 0.012, -0.03), (0.53, y + 0.012, 0.03), M['pipe']))
    # soap dish on the rim of the platform with soap, a coir scrubber, a plastic mug
    p.append(lath('sk_dish', [(0, 0), (0.06, 0), (0.07, 0.015), (0, 0.006)], M['steel'], (-0.42, 0.3, 0.38), seg=16))
    p.append(block('sk_soap', (-0.46, 0.306, 0.355), (-0.38, 0.33, 0.405), M['soap'], bevel=0.01, seg=3))
    p.append(blob('sk_scrub', [((-0.42, 0.33, -0.4), 0.05, (1.3, 0.6, 1.0)), ((-0.39, 0.34, -0.38), 0.035, (1, 0.7, 1))], M['scrub'], res=0.012,
                  paint=lambda co, n: tuple([0.6 + 0.4 * n3(co, 90)] * 3)))
    p.append(lath('sk_mug', [(0, 0), (0.05, 0), (0.06, 0.11), (0.064, 0.115), (0.056, 0.115), (0.046, 0.008), (0, 0.008)], M['mug'],
                  (0.38, 0.3, -0.4), seg=20))
    p.append(cyl('sk_mughandle', 0.008, (0.44, 0.33, -0.4), (0.44, 0.39, -0.4), M['mug'], seg=6))
    return join('sink', p)


def sink_water(M):
    w = disc('sk_water', 0.405, M['water'], rings=4, sectors=40,
             height_fn=lambda t, a: 0.002 * math.sin(a * 7 + t * 9) * t)
    # soap suds floating near the edge
    suds = mat('k_suds', '#f4f6f4', roughness=0.6)
    balls = []
    for k in range(26):
        a = R.uniform(0, math.tau)
        r = R.uniform(0.15, 0.37)
        balls.append(((math.cos(a) * r, 0.004, math.sin(a) * r), R.uniform(0.012, 0.03), (1, 0.35, 1)))
    s = blob('sk_suds', balls, suds, res=0.01, budget=600)
    return join('sink_water', [w, s])


def water_matka(M):
    """A clay matka on an iron ring stand, a steel lid and an upturned brass lota on top."""
    p = []
    for k in range(3):  # ring stand: a ring on three bent legs
        a = k * math.tau / 3
        p.append(cyl(f'wm_leg{k}', 0.01, (math.cos(a) * 0.2, 0.0, math.sin(a) * 0.2), (math.cos(a) * 0.17, 0.12, math.sin(a) * 0.17),
                     M['iron'], seg=6))
    p.append(lath('wm_ring', [(0.165, 0.11), (0.19, 0.11), (0.19, 0.13), (0.165, 0.13)], M['iron'], (0, 0, 0), seg=32))
    prof = [(0.0, 0.08), (0.08, 0.085), (0.2, 0.15), (0.29, 0.3), (0.3, 0.38), (0.26, 0.5), (0.17, 0.58), (0.11, 0.61),
            (0.105, 0.64), (0.13, 0.66), (0.135, 0.68), (0.12, 0.69), (0.095, 0.66), (0.09, 0.62)]
    body = lath('wm_body', prof, M['clay'], (0, 0, 0), seg=40,
                paint=lambda co, n: tuple([(0.72 + 0.28 * min(1.0, max(0.0, (co.z - 0.08) / 0.4))) * (0.9 + 0.1 * n3(co, 6))] * 3))
    p.append(body)
    p.append(lath('wm_lid', [(0.0, 0.69), (0.14, 0.69), (0.145, 0.7), (0.12, 0.705), (0.0, 0.71)], M['steel'], (0, 0, 0), seg=32))
    lota = [(0.0, 0.71), (0.035, 0.71), (0.045, 0.73), (0.03, 0.75), (0.06, 0.8), (0.075, 0.85), (0.06, 0.9), (0.0, 0.91)]
    p.append(lath('wm_lota', lota, M['brass'], (0, 0, 0), seg=28))
    return join('water_matka', p)


# ---------------------------------------------------------------- ingredients
def jar(name, label, contents_mat, M, grains=False):
    p = []
    glass = [(0.0, 0.0), (0.07, 0.0), (0.075, 0.006), (0.075, 0.2), (0.06, 0.215), (0.058, 0.23), (0.0, 0.23)]
    p.append(lath(f'{name}_glass', glass, M['glass'], (0, 0, 0), seg=28))
    # contents with a heaped, granular top
    top_h = 0.13
    inner = disc(f'{name}_top', 0.067, contents_mat, rings=5, sectors=28, y=top_h,
                 height_fn=lambda t, a: 0.012 * (1 - t * t) + (0.002 * noise.noise(Vector((t * 9, a * 3, 1))) if grains else 0))
    p.append(inner)
    p.append(lath(f'{name}_fill', [(0.0, 0.006), (0.067, 0.006), (0.067, top_h), (0.0, top_h)], contents_mat, (0, 0, 0), seg=28))
    # red screw lid with ribs
    lid = lath(f'{name}_lid', [(0.0, 0.225), (0.064, 0.225), (0.066, 0.23), (0.066, 0.258), (0.06, 0.262), (0.0, 0.262)], M['red'], (0, 0, 0), seg=48)
    for v in lid.data.vertices:
        r = math.hypot(v.co.x, v.co.y)
        if r > 0.063:
            a = math.atan2(v.co.y, v.co.x)
            k = 1 + 0.03 * (math.cos(a * 24) > 0)
            v.co.x *= k
            v.co.y *= k
    p.append(lid)
    # paper label wrapped round the front with the name lettered on it
    lab = []
    bm = bmesh.new()
    rows = []
    for j in range(3):
        y = 0.08 + 0.025 * j
        row = []
        for k in range(9):
            a = -0.7 + 1.4 * k / 8
            row.append(bm.verts.new(T(math.sin(a) * 0.0758, y, -math.cos(a) * 0.0758)))
        rows.append(row)
    for j in range(2):
        for k in range(8):
            bm.faces.new((rows[j][k], rows[j][k + 1], rows[j + 1][k + 1], rows[j + 1][k]))
    lab_o = _obj(f'{name}_label', bm, M['label'], smooth_bevels=False)
    for f in lab_o.data.polygons:
        f.use_smooth = True
        n = Vector(f.normal)
    lab_o.data.uv_layers.new(name='UVMap')
    paint_vertex(lab_o, lambda co, n: (1.0, 1.0, 1.0))
    bmn = lab_o.data
    # make sure it faces out
    lab.append(lab_o)
    lab.append(text_mesh(f'{name}_text', label, 0.016, M['ink'], wrap_r=0.0764, centre=(0, 0.105, 0)))
    p += lab
    return join(name, p)


def ginger_basket(M):
    p = []
    # woven cane bowl: over-under strips by displacing a lathe in a checker of bumps
    prof = [(0.0, 0.0), (0.1, 0.0), (0.11, 0.01), (0.13, 0.08), (0.135, 0.085), (0.125, 0.085), (0.105, 0.012), (0.0, 0.01)]
    b = lath('gb_bowl', prof, M['cane'], (0, 0, 0), seg=48)
    for v in b.data.vertices:
        a = math.atan2(v.co.y, v.co.x)
        k = math.sin(a * 24) * math.sin(v.co.z * 180)
        r = math.hypot(v.co.x, v.co.y)
        if r > 0.02:
            v.co.x *= 1 + 0.02 * k
            v.co.y *= 1 + 0.02 * k
    paint_vertex(b, lambda co, n: tuple([0.75 + 0.25 * math.sin(math.atan2(co.y, co.x) * 24) * math.sin(co.z * 180)] * 3))
    p.append(b)
    for k, (x, z, rot) in enumerate(((-0.04, 0.03, 0.3), (0.045, -0.02, 1.4), (0.0, 0.05, 2.2), (0.05, 0.045, 0.8), (-0.03, -0.04, 2.9))):
        balls = []
        y = 0.05 + 0.012 * (k > 2)
        for j in range(4):  # a main body of overlapping lobes...
            a = rot + j * 0.25
            L = 0.014 * j
            balls.append(((x + math.cos(a) * L, y, z + math.sin(a) * L), 0.017 - 0.002 * j, (1.25, 0.85, 1.0)))
        for j in range(3):  # ...with knobbly fingers off to the side
            a = rot + 1.2 + j * 0.9
            balls.append(((x + math.cos(a) * 0.02, y + 0.004, z + math.sin(a) * 0.02), 0.011, (1.5, 0.8, 0.9)))
        p.append(blob(f'gb_ginger{k}', balls, M['ginger'], res=0.004,
                      paint=lambda co, n: tuple([(0.7 + 0.3 * n3(co, 80)) * (0.9 if n3(co, 25) > 0.3 else 1.0)] * 3), budget=300))
    return join('ginger_basket', p)


def glass_tray(M):
    return join('glass_tray', [lath('gt', [(0.0, 0.0), (0.15, 0.0), (0.16, 0.004), (0.165, 0.016), (0.17, 0.018), (0.163, 0.018),
                                           (0.155, 0.008), (0.0, 0.006)], M['steel'], (0, 0, 0), seg=48)])


def ghee_tin(M):
    p = [lath('gh_tin', [(0.0, 0.0), (0.06, 0.0), (0.065, 0.006), (0.065, 0.13), (0.07, 0.135), (0.07, 0.14), (0.062, 0.14),
                         (0.06, 0.012), (0.0, 0.01)], M['brass'], (0, 0, 0), seg=32)]
    p.append(disc('gh_ghee', 0.06, M['ghee'], rings=3, sectors=24, y=0.125, height_fn=lambda t, a: 0.003 * (1 - t) ** 2))
    return join('ghee_tin', p)


def karchi(M):
    """An iron ladle: a shallow bowl on a long flat handle with a hook end (lying along +x)."""
    p = [lath('kc_bowl', [(0.0, 0.0), (0.03, 0.002), (0.045, 0.02), (0.047, 0.03), (0.042, 0.028), (0.026, 0.008), (0.0, 0.006)],
              M['iron'], (0, 0, 0), seg=20)]
    p.append(block('kc_handle', (0.04, 0.028, -0.006), (0.32, 0.034, 0.006), M['iron'], bevel=0.002))
    p.append(cyl('kc_hook', 0.004, (0.32, 0.031, 0), (0.34, 0.05, 0), M['iron'], seg=6))
    return join('karchi', p)


def makkhan_pot(M):
    p = [lath('mk_pot', [(0.0, 0.0), (0.05, 0.0), (0.075, 0.025), (0.08, 0.045), (0.07, 0.058), (0.075, 0.062), (0.068, 0.064),
                         (0.062, 0.058), (0.0, 0.01)], M['clay'], (0, 0, 0), seg=28)]
    p.append(blob('mk_butter', [((0, 0.06, 0), 0.05, (1.1, 0.45, 1.1)), ((0.02, 0.075, 0.012), 0.028, (1, 0.6, 1)), ((-0.022, 0.074, -0.012), 0.026, (1, 0.55, 1)),
                                ((0.004, 0.088, -0.004), 0.018, (1, 0.8, 1)), ((-0.01, 0.07, 0.025), 0.02, (1, 0.5, 1))],
                  M['butter'], res=0.006, budget=500))
    return join('makkhan_pot', p)


def bowl(name, M, r=0.08, h=0.06):
    return lath(name, [(0.0, 0.0), (r * 0.7, 0.0), (r, h * 0.9), (r + 0.004, h), (r - 0.004, h), (r * 0.7 - 0.004, 0.006), (0.0, 0.006)],
                M['steel'], (0, 0, 0), seg=32)


def malai_bowl(M):
    skin = disc('ml_skin', 0.074, M['malai'], rings=6, sectors=32, y=0.052,
                height_fn=lambda t, a: 0.003 * noise.noise(Vector((math.cos(a) * t * 6, math.sin(a) * t * 6, 2))) * t + 0.002 * (1 - t))
    return join('malai_bowl', [bowl('ml_bowl', M), skin])


def aloo_bowl(M):
    return join('aloo_bowl', [bowl('al_bowl', M, r=0.16, h=0.1)])


def aloo_filling(M):
    def specks(co, n):
        k = n3(co, 140)
        if k > 0.45:
            return (0.35, 0.5, 0.2)    # coriander
        if k < -0.5:
            return (0.55, 0.25, 0.12)  # red chilli
        return (1.0, 1.0, 1.0)
    return join('aloo_filling', [disc('al_fill', 0.15, M['aloo'], rings=8, sectors=36, y=0.03,
                                      height_fn=lambda t, a: 0.045 * (1 - t ** 2) + 0.006 * noise.noise(Vector((math.cos(a) * t * 8, math.sin(a) * t * 8, 4))),
                                      paint=specks)])


def drape(name, sx, sz, top_y, m, folds=7, hang=0.22, res=0.03):
    """A cloth thrown over a box of sx x sz whose top is at top_y: flat on top, falling in folds round the
    sides to `hang` below, with a wavy hem."""
    bm = bmesh.new()
    W, D = sx + 2 * hang, sz + 2 * hang
    nu, nv = int(W / res), int(D / res)
    grid = []
    for j in range(nv + 1):
        row = []
        for i in range(nu + 1):
            u = -W / 2 + W * i / nu
            v = -D / 2 + D * j / nv
            ox = max(0.0, abs(u) - sx / 2)
            oz = max(0.0, abs(v) - sz / 2)
            over = max(ox, oz)
            x = max(-sx / 2, min(sx / 2, u))
            z = max(-sz / 2, min(sz / 2, v))
            y = top_y - over
            # push the hanging part slightly out and fold it
            if over > 0:
                dirx = (1 if u > 0 else -1) if ox >= oz else 0
                dirz = (1 if v > 0 else -1) if oz > ox else 0
                along = v if dirx else u
                fold = 0.025 * math.sin(along / max(sx, sz) * folds * math.tau) * min(1.0, over / 0.1)
                x += dirx * (0.01 + fold * 0.5 + 0.03 * over)
                z += dirz * (0.01 + fold * 0.5 + 0.03 * over)
                y += 0.01 * math.sin(along * 23) * (over / hang)
            else:
                y += 0.006 * noise.noise(Vector((u * 6, v * 6, 1)))
            row.append(bm.verts.new(T(x, y, z)))
        grid.append(row)
    for j in range(nv):
        for i in range(nu):
            bm.faces.new((grid[j][i], grid[j][i + 1], grid[j + 1][i + 1], grid[j + 1][i]))
    for f in bm.faces:
        f.smooth = True
    bm.normal_update()
    o = _obj(name, bm, m, smooth_bevels=False)
    uv = o.data.uv_layers.new(name='UVMap')
    for poly in o.data.polygons:
        for li in poly.loop_indices:
            vi = o.data.loops[li].vertex_index
            j, i = divmod(vi, nu + 1)
            uv.data[li].uv = (i * res / m.get('tile_m', 0.6), j * res / m.get('tile_m', 0.6))
    paint_vertex(o, lambda co, n: tuple([0.85 + 0.15 * n3(co, 5)] * 3))
    return o


def cover_cloth(M):
    return join('cover_cloth', [drape('cc', 0.7, 2.35, 0.24, M['gamchha'], hang=0.2, res=0.045)])


def matka_cloth(M):
    p = [drape('mc', 0.2, 0.2, 0.0, M['muslin'], folds=9, hang=0.09, res=0.012)]
    p.append(lath('mc_twine', [(0.105, -0.05), (0.113, -0.05), (0.113, -0.04), (0.105, -0.04)], M['twine'], (0, 0, 0), seg=28))
    return join('matka_cloth', p)


# ---------------------------------------------------------------- food states
def food(M):
    out = {}
    out['liquid'] = join('liquid', [disc('lq', 1.0, M['liquid'], rings=6, sectors=40,
                                         height_fn=lambda t, a: 0.012 * t ** 6 + 0.002 * math.sin(a * 5 + t * 7) * t)])

    pools = []
    for k in range(9):  # red chilli ghee pooling on the dal in glossy islands
        a = k * 2.3 + 0.4
        r = 0.03 + 0.08 * ((k * 7) % 9) / 9
        pools.append(((math.cos(a) * r, 0.0015, math.sin(a) * r), R.uniform(0.01, 0.02), (1.5, 0.15, 1.0)))
    seeds = mat('k_jeera', '#4a3420', roughness=0.8)
    balls = []
    for k in range(18):
        a = R.uniform(0, math.tau)
        r = R.uniform(0.02, 0.11)
        balls.append(((math.cos(a) * r, 0.004, math.sin(a) * r), 0.0035, (2.0, 0.6, 0.7)))
    dried = mat('k_dried_chilli', '#6e140c', roughness=0.45)
    chillies = []
    for k, (cx, cz, a) in enumerate(((0.04, 0.02, 0.4), (-0.05, -0.03, 2.0))):
        for j in range(5):
            chillies.append(((cx + math.cos(a) * 0.008 * j, 0.006, cz + math.sin(a) * 0.008 * j), 0.0065 - 0.0009 * j, (1.4, 0.8, 1.0)))
    out['tadka_swirl'] = join('tadka_swirl', [blob('td_pools', pools, M['tadka'], res=0.004, budget=500),
                                              blob('td_seeds', balls, seeds, res=0.003, budget=300),
                                              blob('td_chilli', chillies, dried, res=0.002, budget=200)])

    def charred(co, n):
        k = n3(co, 45)
        f = 0.55 if k > 0.42 else (0.8 if k > 0.25 else 1.0)
        return (f, f * 0.95, f * 0.9)
    # roti: a slightly puffed, uneven disc, curved to sit on the tandoor wall (it faces +z, upright)
    r = disc('rt', 0.11, M['roti'], rings=6, sectors=28,
             height_fn=lambda t, a: 0.008 * (1 - t * t) + 0.002 * noise.noise(Vector((math.cos(a) * t * 4, math.sin(a) * t * 4, 5))),
             paint=charred)
    for v in r.data.vertices:  # uneven rim
        a = math.atan2(v.co.y, v.co.x)
        k = 1 + 0.06 * noise.noise(Vector((math.cos(a) * 2, math.sin(a) * 2, 7)))
        v.co.x *= k
        v.co.y *= k
    out['roti'] = join('roti', [r])

    def layers(t, a):  # flaky concentric layers and fold creases
        return 0.008 * (1 - t ** 4) + 0.0012 * math.sin(t * 40) + 0.0015 * noise.noise(Vector((math.cos(a) * t * 7, math.sin(a) * t * 7, 9)))
    out['paratha'] = join('paratha', [disc('pr', 0.1, M['paratha'], rings=8, sectors=32, height_fn=layers, paint=charred)])
    out['paratha_rim'] = join('paratha_rim', [lath('prr', [(0.093, -0.002), (0.104, -0.001), (0.106, 0.002), (0.095, 0.003)], M['paratha_rim'],
                                                   (0, 0, 0), seg=32)])
    sm = disc('sm', 0.06, M['smear'], rings=3, sectors=20, height_fn=lambda t, a: 0.002 * (1 - t))
    for v in sm.data.vertices:
        a = math.atan2(v.co.y, v.co.x)
        k = 1 + 0.35 * noise.noise(Vector((math.cos(a) * 1.5, math.sin(a) * 1.5, 2)))
        v.co.x *= k
        v.co.y *= k * 0.7
    out['smear'] = join('smear', [sm])
    # a housefly: body, thorax, head, red eyes, two wings, six legs (about 8 mm long)
    fp = [blob('fly_body', [((0, 0, -0.002), 0.0025, (1, 0.9, 1.6)), ((0, 0.0003, 0.0015), 0.002, (1, 0.9, 1.1)),
                            ((0, 0.0002, 0.0038), 0.0016, (1.2, 1, 0.9))], M['fly'], res=0.0006, budget=80)]
    for sx in (-1, 1):
        fp.append(blob(f'fly_eye{sx}', [((sx * 0.0011, 0.0005, 0.0042), 0.0009, (1, 1, 1))], M['eye'], res=0.0004, budget=16))
        bmw = bmesh.new()
        pts = [(0, 0.0012, 0.0005), (sx * 0.0045, 0.0014, -0.002), (sx * 0.004, 0.0013, -0.0055), (sx * 0.001, 0.0012, -0.003)]
        bmw.faces.new([bmw.verts.new(T(*q)) for q in pts])
        w = _obj(f'fly_wing{sx}', bmw, M['wing'], smooth_bevels=False)
        w.data.uv_layers.new(name='UVMap')
        paint_vertex(w, lambda co, n: (1.0, 1.0, 1.0))
        fp.append(w)
        for k in range(3):
            fp.append(cyl(f'fly_leg{sx}{k}', 0.00025, (sx * 0.001, -0.0008, 0.002 - k * 0.0015), (sx * 0.0035, -0.003, 0.0025 - k * 0.002), M['fly'], seg=4))
    out['fly'] = join('fly', fp)
    # sliced onions frying in oil (bhuna): a heap of crescent rings, scale 1 = handi radius 0.2
    balls = []
    for k in range(60):
        a = R.uniform(0, math.tau)
        rr = R.uniform(0, 0.17)
        balls.append(((math.cos(a) * rr, 0.004 + R.uniform(0, 0.012), math.sin(a) * rr), R.uniform(0.008, 0.013), (2.6, 0.45, 0.7)))
    oil = disc('on_oil', 0.2, M['onion'], rings=3, sectors=32)
    out['onions'] = join('onions', [oil, blob('on_rings', balls, M['onion'], res=0.005, budget=1400,
                                              paint=lambda co, n: tuple([0.85 + 0.15 * n3(co, 70)] * 3))])
    # chicken curry: glossy gravy with chunks of chicken poking out, oil pooling at the edge, coriander
    gravy = disc('cu_gravy', 0.2, M['curry'], rings=6, sectors=36,
                 height_fn=lambda t, a: 0.004 * noise.noise(Vector((math.cos(a) * t * 6, math.sin(a) * t * 6, 6))) + 0.004 * t ** 8,
                 paint=lambda co, n: (1.15, 0.85, 0.55) if math.hypot(co.x, co.y) > 0.17 else (1.0, 1.0, 1.0))
    chunks = []
    for k in range(9):
        a = k * 2.4
        rr = 0.04 + 0.11 * ((k * 37) % 10) / 10
        chunks.append(((math.cos(a) * rr, 0.008, math.sin(a) * rr), 0.028, (1.2, 0.6, 0.9)))
    herbs = []
    for k in range(20):
        a = R.uniform(0, math.tau)
        rr = R.uniform(0.02, 0.16)
        herbs.append(((math.cos(a) * rr, 0.012, math.sin(a) * rr), 0.006, (1.2, 0.5, 1)))
    out['curry'] = join('curry', [gravy, blob('cu_chunks', chunks, M['chicken'], res=0.008, budget=700,
                                              paint=lambda co, n: tuple([0.7 + 0.3 * n3(co, 40)] * 3)),
                                  blob('cu_herbs', herbs, M['chilli'], res=0.003, budget=300)])
    # a cracked egg in the bowl: spread white with a domed yolk
    white = disc('eg_white', 0.035, M['egg_white'], rings=4, sectors=24, height_fn=lambda t, a: 0.006 * (1 - t ** 2))
    for v in white.data.vertices:
        a = math.atan2(v.co.y, v.co.x)
        k = 1 + 0.15 * noise.noise(Vector((math.cos(a) * 2, math.sin(a) * 2, 1)))
        v.co.x *= k
        v.co.y *= k
    yolk = blob('eg_yolk', [((0.004, 0.007, 0.0), 0.014, (1, 0.6, 1))], M['yolk'], res=0.003)
    out['egg_cracked'] = join('egg_cracked', [white, yolk])
    out['whisked'] = join('whisked', [disc('wk', 0.085, M['whisked'], rings=5, sectors=32,
                                           height_fn=lambda t, a: 0.003 * (1 - t) + 0.0015 * noise.noise(Vector((math.cos(a) * t * 14, math.sin(a) * t * 14, 2))),
                                           paint=lambda co, n: tuple([0.9 + 0.12 * n3(co, 120)] * 3))])
    bits = []
    for k in range(26):
        bits.append(((R.gauss(0, 0.012), 0.005 + R.uniform(0, 0.012), R.gauss(0, 0.012)), 0.005, (1.3, 0.6, 1.0)))
    greens = [((R.gauss(0, 0.012), 0.008 + R.uniform(0, 0.01), R.gauss(0, 0.012)), 0.003, (2.2, 0.6, 0.6)) for _ in range(10)]
    out['masala_pile'] = join('masala_pile', [blob('ms_onion', bits, M['masala_onion'], res=0.003, budget=500),
                                              blob('ms_chilli', greens, M['chilli'], res=0.002, budget=200)])

    def omelette(t, a):
        return 0.006 * (1 - t ** 3) + 0.002 * noise.noise(Vector((math.cos(a) * t * 5, math.sin(a) * t * 5, 8)))
    om = disc('om', 0.13, M['omelette'], rings=7, sectors=36, height_fn=omelette,
              paint=lambda co, n: tuple([(0.8 if n3(co, 60) > 0.4 else 1.0) * (0.85 + 0.15 * (1 - math.hypot(co.x, co.y) / 0.13))] * 3))
    for v in om.data.vertices:
        a = math.atan2(v.co.y, v.co.x)
        k = 1 + 0.07 * noise.noise(Vector((math.cos(a) * 3, math.sin(a) * 3, 3)))
        v.co.x *= k
        v.co.y *= k
    out['omelette'] = join('omelette', [om])
    flecks = [((math.cos(k * 1.7) * (0.03 + 0.08 * ((k * 13) % 7) / 7), 0.011, math.sin(k * 1.7) * (0.03 + 0.08 * ((k * 13) % 7) / 7)),
               0.005, (1.6, 0.4, 1.0)) for k in range(22)]
    out['omelette_masala'] = join('omelette_masala', [blob('omo', flecks[::2], M['masala_onion'], res=0.003, budget=300),
                                                      blob('omc', flecks[1::2], M['chilli'], res=0.003, budget=300)])
    return out


def held(M):
    """Things carried in the hand: a brass lota of water, katoris of chai patti and cheeni, a knob of ginger,
    an aluminium milk jug, a dough ball, a dollop of cream/butter."""
    out = {}
    lota = [(0.0, 0.0), (0.03, 0.0), (0.04, 0.012), (0.05, 0.04), (0.046, 0.065), (0.03, 0.08), (0.028, 0.09),
            (0.034, 0.096), (0.03, 0.098), (0.024, 0.09), (0.024, 0.08), (0.0, 0.08)]
    out['lota_water'] = join('lota_water', [lath('lw', lota, M['brass'], seg=28),
                                            disc('lw_water', 0.024, M['water'], rings=2, sectors=20, y=0.088)])
    kat = [(0.0, 0.0), (0.03, 0.0), (0.045, 0.035), (0.048, 0.04), (0.044, 0.04), (0.028, 0.006), (0.0, 0.006)]
    for name, m, heap in (('katori_patti', M['patti'], 0.012), ('katori_sugar', M['sugar'], 0.01)):
        out[name] = join(name, [lath(f'{name}_k', kat, M['steel'], seg=24),
                                disc(f'{name}_fill', 0.04, m, rings=4, sectors=20, y=0.03,
                                     height_fn=lambda t, a, h=heap: h * (1 - t * t) + 0.0015 * noise.noise(Vector((t * 12, a * 4, 3)))) ])
    balls = [((0, 0.0, 0), 0.016, (1.3, 0.85, 1.0)), ((0.018, 0.002, 0.004), 0.012, (1.2, 0.8, 1.0)),
             ((-0.016, 0.003, -0.004), 0.011, (1.3, 0.8, 0.9)), ((0.004, 0.008, 0.014), 0.009, (1.2, 0.8, 1.0))]
    out['ginger_piece'] = join('ginger_piece', [blob('gp', balls, M['ginger'], res=0.003, budget=300,
                                                     paint=lambda co, n: tuple([0.72 + 0.28 * n3(co, 90)] * 3))])
    jug = [(0.0, 0.0), (0.04, 0.0), (0.042, 0.01), (0.042, 0.1), (0.046, 0.105), (0.044, 0.108), (0.039, 0.1), (0.038, 0.01), (0.0, 0.01)]
    milk = mat('k_milk', '#f7f3ea', roughness=0.35)
    out['milk_jug'] = join('milk_jug', [lath('mj', jug, M['alu'], seg=28),
                                        disc('mj_milk', 0.038, milk, rings=2, sectors=20, y=0.085),
                                        cyl('mj_handle', 0.005, (0.042, 0.03, 0), (0.06, 0.06, 0), M['alu'], seg=6),
                                        cyl('mj_handle2', 0.005, (0.06, 0.06, 0), (0.044, 0.09, 0), M['alu'], seg=6)])
    dough = mat('dough', '#e9d3a6', roughness=0.9)
    out['dough_ball'] = join('dough_ball', [blob('db', [((0, 0.0, 0), 0.05, (1.05, 0.8, 1.0)), ((0.01, 0.018, 0.0), 0.028, (1, 0.6, 1))],
                                                 dough, res=0.006, budget=500,
                                                 paint=lambda co, n: tuple([0.93 + 0.07 * n3(co, 80)] * 3))])
    cream = mat('dollop', '#fff1c4', roughness=0.6)
    out['dollop'] = join('dollop', [blob('dl', [((0, 0.0, 0), 0.022, (1.1, 0.5, 1.1)), ((0.004, 0.008, 0.002), 0.013, (1, 0.7, 1)),
                                                ((0.0, 0.014, 0.0), 0.007, (1, 1, 1))], cream, res=0.002, budget=300)])
    return out


def carried(M):
    """Props carried in scenes, and the vehicle indicator lamp: a bamboo pole (3 m, along y), a leather
    briefcase (handle up), a steel torch (beam along +z, lens 'torch_glow'), an amber indicator lens."""
    out = {}
    bamboo = mat('k_bamboo', '#c2a160', roughness=0.6)
    node_m = mat('k_bamboo_node', '#9a7a40', roughness=0.7)
    parts = [cyl('bp', 0.03, (0, -1.5, 0), (0, 1.5, 0), bamboo, seg=10,
                 paint=lambda co, n: tuple([0.85 + 0.15 * n3(co, 3)] * 3))]
    for k in range(7):  # nodes every ~45 cm
        y = -1.35 + k * 0.45
        parts.append(lath(f'bpn{k}', [(0.029, -0.012), (0.034, -0.004), (0.034, 0.004), (0.029, 0.012)], node_m, (0, y, 0), seg=10))
    out['bamboo_pole'] = join('bamboo_pole', parts)
    leather = mat('k_leather', '#2b1d14', roughness=0.45)
    brass = M['brass']
    bc = [block('bc_body', (-0.04, 0.0, -0.21), (0.04, 0.3, 0.21), leather, bevel=0.012, seg=3,
                paint=lambda co, n: tuple([0.85 + 0.15 * n3(co, 20)] * 3)),
          block('bc_seam', (-0.041, 0.255, -0.205), (0.041, 0.262, 0.205), mat('k_leather_dark', '#1c130d', roughness=0.5))]
    for z in (-0.12, 0.12):
        bc.append(block(f'bc_clasp{z}', (-0.043, 0.24, z - 0.02), (0.043, 0.275, z + 0.02), brass, bevel=0.003))
    bc.append(cyl('bc_h1', 0.008, (0, 0.3, -0.06), (0, 0.33, -0.05), leather, seg=8))
    bc.append(cyl('bc_h2', 0.008, (0, 0.33, -0.05), (0, 0.33, 0.05), leather, seg=8))
    bc.append(cyl('bc_h3', 0.008, (0, 0.33, 0.05), (0, 0.3, 0.06), leather, seg=8))
    out['briefcase'] = join('briefcase', bc)
    glow = mat('torch_glow', '#fff6d8', roughness=0.1, emission='#fff6d8', strength=4.0)
    tb = mat('k_torch', '#222222', roughness=0.35, metallic=0.6)
    torch = [cyl('tc_body', 0.022, (0, 0, -0.1), (0, 0, 0.06), tb, seg=16),
             lath('tc_head', [(0.0, 0.0), (0.022, 0.0), (0.032, 0.035), (0.033, 0.04), (0.0, 0.04)], tb, (0, 0, 0), seg=20)]
    torch[1].data.transform(__import__('mathutils').Matrix.Rotation(-math.pi / 2, 4, 'X'))
    torch[1].data.transform(__import__('mathutils').Matrix.Translation(T(0, 0, 0.06)))
    torch.append(cyl('tc_lens', 0.029, (0, 0, 0.099), (0, 0, 0.101), glow, seg=20))
    for k in range(6):  # grip rings
        torch.append(lath(f'tc_ring{k}', [(0.0225, -0.003), (0.024, -0.003), (0.024, 0.003), (0.0225, 0.003)], M['steel'], (0, 0, 0), seg=16))
        torch[-1].data.transform(__import__('mathutils').Matrix.Rotation(-math.pi / 2, 4, 'X'))
        torch[-1].data.transform(__import__('mathutils').Matrix.Translation(T(0, 0, -0.08 + k * 0.022)))
    out['torch'] = join('torch', torch)
    amber = mat('indicator', '#ff9a1a', roughness=0.2, emission='#ffa000', strength=6.0)
    chrome = mat('k_chrome', '#d8dadc', roughness=0.15, metallic=1.0)
    ind = [block('in_bezel', (-0.065, -0.055, -0.035), (0.065, 0.055, 0.0), chrome, bevel=0.012, seg=3)]
    lens = block('in_lens', (-0.055, -0.045, -0.06), (0.055, 0.045, -0.03), amber, bevel=0.012, seg=3)
    for v in lens.data.vertices:  # domed lens with prism ridges
        v.co.y -= 0.004 * math.cos(v.co.x * 40)
    ind.append(lens)
    out['indicator'] = join('indicator', ind)
    return out


def kitchen():
    M = mats()
    pieces = {}
    pieces['back_counter'] = counter('back_counter', 5.0, 0.85, 0.9, M)
    pieces['paratha_counter'] = counter('paratha_counter', 2.6, 0.8, 0.8, M)
    pieces['dough_table'] = dough_table(M)
    pieces['mooda'] = mooda(M)
    pieces['patra'] = patra(M)
    pieces['sink'] = sink(M)
    pieces['sink_water'] = sink_water(M)
    pieces['water_matka'] = water_matka(M)
    pieces['jar_patti'] = jar('jar_patti', 'CHAI PATTI', M['patti'], M, grains=True)
    pieces['jar_cheeni'] = jar('jar_cheeni', 'CHEENI', M['sugar'], M, grains=True)
    pieces['ginger_basket'] = ginger_basket(M)
    pieces['glass_tray'] = glass_tray(M)
    pieces['ghee_tin'] = ghee_tin(M)
    pieces['karchi'] = karchi(M)
    pieces['makkhan_pot'] = makkhan_pot(M)
    pieces['malai_bowl'] = malai_bowl(M)
    pieces['aloo_bowl'] = aloo_bowl(M)
    pieces['aloo_filling'] = aloo_filling(M)
    pieces['cover_cloth'] = cover_cloth(M)
    pieces['matka_cloth'] = matka_cloth(M)
    pieces.update(food(M))
    pieces.update(held(M))
    pieces.update(carried(M))
    export_named('kitchen.glb', pieces)


KITCHEN = [kitchen]

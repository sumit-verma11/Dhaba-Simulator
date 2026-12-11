"""The dhaba building: everything structural, built at true scale with baked procedural surfaces.

    python3 blender/scripts/props.py dhaba         # -> public/models/dhaba.glb (named pieces)

Pieces (glTF nodes, each one mesh, all modelled in world coordinates of the dhaba group):
  shell          floor slab with grooves and a worn front nosing; brick back wall rising to the roof (gable)
                 with two barred vent windows and a half-open shutter; lime-plaster side walls with patches
                 fallen off to show the brick; the serving counter (cement body, glazed tile front, black
                 kadappa top with a bullnose, a wooden shelf on the kitchen side); four wooden posts on cement
                 footings with steel shoes; the front beam, wall plate, rafters and purlins.
  roof_kitchen   corrugated sheets over the kitchen (two lapped rows, rust, sag, screws with washers).
  s{i}_old       one seating section of old rusty sheets (i = 0..3), s{i}_new the same in bright new
                 galvanised sheet, s{i}_third{k} the k-th third of a new section (nailed during repair).
  brick_walls    the pucca walls round the seating (waist-high front with an entrance gap, full sides).
  gen_shed       the generator's concrete pad and tin lean-to (local to the shed's position).

Coordinates: written in the game's frame (x right, y up, z toward the kitchen) and converted to Blender.
"""
import math
import random

import bmesh
import bpy
from mathutils import Matrix, Vector, noise

from common import OUT_DIR, _link, material
from texbake import paint_vertex, tile_material, world_uv

ROOF_Y, ROOF_SLOPE = 3.25, 0.08
ROOF_X, ROOF_Z = (-8.3, 8.3), (-6.3, 6.3)
SECTIONS = [(-8.3, -3.2), (-3.2, 0.5), (0.5, 4.2), (4.2, 8.3)]
SHEET_T = 0.012          # sheet centre above the purlin tops
PURLIN = (0.05, 0.07)    # width (z), height
RAFTER = (0.07, 0.10)
RAFTER_X = [-8.2, -6.6, -4.95, -3.2, -1.35, 0.5, 2.35, 4.2, 6.25, 8.2]
PURLIN_Z = [-6.15, -5.0, -3.8, -2.6, -1.4, -0.2, 1.0, 2.2, 3.4, 4.6, 5.75]
POSTS_X = [-7.6, -2.5, 2.5, 7.6]
POST_Z = -5.6
HEAT = [(-2.6, 1.0), (1.2, 1.3)]  # (x, strength): chai stove and tandoor blacken the back wall above them


def roof_y(z):
    return ROOF_Y + ROOF_SLOPE * z


def T(x, y, z):
    """Game (three.js) coordinates -> Blender."""
    return Vector((x, -z, y))


# ---------------------------------------------------------------- mesh helpers
def _obj(name, bm, mat, smooth_bevels=True):
    mesh = bpy.data.meshes.new(name)
    if smooth_bevels:
        for f in bm.faces:
            n = f.normal
            f.smooth = max(abs(n.x), abs(n.y), abs(n.z)) < 0.985
    bm.to_mesh(mesh)
    bm.free()
    obj = _link(bpy.data.objects.new(name, mesh))
    obj.data.materials.append(mat)
    return obj


def finish(obj, kind_mat, grain=None, paint=None, offset=(0.0, 0.0)):
    world_uv(obj, kind_mat.get('tile_m', 1.0), grain, offset)
    paint_vertex(obj, paint or (lambda co, n: (1.0, 1.0, 1.0)))
    return obj


def block(name, mn, mx, mat, cell=0.6, bevel=0.0, seg=2, grain=None, paint=None, offset=(0.0, 0.0)):
    """An axis-aligned box between two game-space corners, subdivided into ~cell-sized quads (for vertex
    colour), with bevelled edges."""
    a, b = T(*mn), T(*mx)
    lo = Vector((min(a.x, b.x), min(a.y, b.y), min(a.z, b.z)))
    hi = Vector((max(a.x, b.x), max(a.y, b.y), max(a.z, b.z)))
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    for v in bm.verts:
        v.co = Vector((lo.x + (v.co.x + 0.5) * (hi.x - lo.x), lo.y + (v.co.y + 0.5) * (hi.y - lo.y),
                       lo.z + (v.co.z + 0.5) * (hi.z - lo.z)))
    for ax in range(3):
        n = max(1, round((hi[ax] - lo[ax]) / cell))
        if n > 1:
            edges = [e for e in bm.edges if abs((e.verts[0].co - e.verts[1].co)[ax]) > 1e-6]
            bmesh.ops.subdivide_edges(bm, edges=edges, cuts=n - 1, use_grid_fill=True)
    if bevel > 0:
        bm.normal_update()
        sharp = [e for e in bm.edges if e.is_manifold and e.calc_face_angle(0) > 0.6]
        bmesh.ops.bevel(bm, geom=sharp, offset=bevel, segments=seg, affect='EDGES', profile=0.5,
                        clamp_overlap=True)
    bm.normal_update()
    return finish(_obj(name, bm, mat), mat, grain, paint, offset)


def prism(name, outline, y0, y1_fn, mat, cell=0.5, paint=None, grain=None):
    """A wall slab: a quad outline in x-z (game) extruded from y0 up to y1_fn(x, z) (sloped tops)."""
    bm = bmesh.new()
    (x0, z0), (x1, z1) = outline
    nx = max(1, round(abs(x1 - x0) / cell))
    nz = max(1, round(abs(z1 - z0) / cell))
    ny = max(1, round(3.0 / cell))
    verts = {}

    def vert(x, y, z):
        key = (round(x, 5), round(y, 5), round(z, 5))
        if key not in verts:
            verts[key] = bm.verts.new(T(x, y, z))
        return verts[key]

    xs = [x0 + (x1 - x0) * i / nx for i in range(nx + 1)]
    zs = [z0 + (z1 - z0) * i / nz for i in range(nz + 1)]

    def col(x, z, j):
        top = y1_fn(x, z)
        return y0 + (top - y0) * j / ny

    def quad(p):
        try:
            bm.faces.new([vert(*q) for q in p])
        except ValueError:
            pass
    # four sides as grids (x-runs at z0 and z1, z-runs at x0 and x1), plus top and bottom
    for zc, flip in ((z0, False), (z1, True)):
        for i in range(nx):
            for j in range(ny):
                xa, xb = xs[i], xs[i + 1]
                p = [(xa, col(xa, zc, j), zc), (xb, col(xb, zc, j), zc), (xb, col(xb, zc, j + 1), zc),
                     (xa, col(xa, zc, j + 1), zc)]
                quad(p[::-1] if flip else p)
    for xc, flip in ((x0, True), (x1, False)):
        for i in range(nz):
            for j in range(ny):
                za, zb = zs[i], zs[i + 1]
                p = [(xc, col(xc, za, j), za), (xc, col(xc, zb, j), zb), (xc, col(xc, zb, j + 1), zb),
                     (xc, col(xc, za, j + 1), za)]
                quad(p[::-1] if flip else p)
    for i in range(nx):
        for k in range(nz):
            xa, xb, za, zb = xs[i], xs[i + 1], zs[k], zs[k + 1]
            quad([(xa, col(xa, za, ny), za), (xa, col(xa, zb, ny), zb), (xb, col(xb, zb, ny), zb),
                  (xb, col(xb, za, ny), za)])
            quad([(xa, y0, za), (xb, y0, za), (xb, y0, zb), (xa, y0, zb)])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return finish(_obj(name, bm, mat, smooth_bevels=False), mat, grain, paint)


def skin_with_holes(name, face_axis, plane, u_range, v_range, keep, mat, thick=0.018, cell=0.1, outward=1,
                    paint=None, top_fn=None):
    """A plaster skin on a wall face: a grid of small cells (game axes), skipping cells where keep() says the
    plaster has fallen off, then given thickness so the broken edge shows."""
    bm = bmesh.new()
    verts = {}
    u0, u1 = u_range
    v0, v1 = v_range
    nu = max(1, round((u1 - u0) / cell))
    nv = max(1, round((v1 - v0) / cell))

    def P(u, v):
        if top_fn is not None:
            v = min(v, top_fn(u))
        if face_axis == 'x':     # face at x = plane, u along z, v along y
            return T(plane, v, u)
        return T(u, v, plane)    # face at z = plane, u along x

    def vert(i, j):
        if (i, j) not in verts:
            verts[(i, j)] = bm.verts.new(P(u0 + (u1 - u0) * i / nu, v0 + (v1 - v0) * j / nv))
        return verts[(i, j)]
    for i in range(nu):
        for j in range(nv):
            u = u0 + (u1 - u0) * (i + 0.5) / nu
            v = v0 + (v1 - v0) * (j + 0.5) / nv
            if keep(u, v):
                q = [vert(i, j), vert(i + 1, j), vert(i + 1, j + 1), vert(i, j + 1)]
                try:
                    bm.faces.new(q)
                except ValueError:
                    pass
    # orient faces outward
    want = Vector((1, 0, 0)) if face_axis == 'x' else Vector((0, -1, 0))
    want *= outward
    for f in bm.faces:
        f.normal_update()
        if f.normal.dot(want) < 0:
            f.normal_flip()
    # thickness: extrude the whole skin outward
    ret = bmesh.ops.extrude_face_region(bm, geom=list(bm.faces))
    moved = [e for e in ret['geom'] if isinstance(e, bmesh.types.BMVert)]
    bmesh.ops.translate(bm, vec=want * thick, verts=moved)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return finish(_obj(name, bm, mat, smooth_bevels=False), mat, None, paint)


def cyl(name, r, p0, p1, mat, seg=10, paint=None, grain=None):
    """A cylinder between two game-space points."""
    a, b = T(*p0), T(*p1)
    d = b - a
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=True, segments=seg, radius1=r, radius2=r, depth=d.length)
    rot = Vector((0, 0, 1)).rotation_difference(d.normalized()).to_matrix().to_4x4()
    bmesh.ops.transform(bm, matrix=rot, verts=bm.verts)
    bmesh.ops.translate(bm, vec=(a + b) / 2, verts=bm.verts)
    for f in bm.faces:
        f.smooth = len(f.verts) == 4
    return finish(_obj(name, bm, mat, smooth_bevels=False), mat, grain, paint)


def join(name, objs):
    bpy.ops.object.select_all(action='DESELECT')
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    if len(objs) > 1:
        bpy.ops.object.join()
    o = bpy.context.view_layer.objects.active
    o.name = name
    o.data.name = name
    bpy.ops.object.select_all(action='DESELECT')
    return o


def export_named(filename, pieces):
    """Exports each named piece as its own node (origin at the dhaba's origin)."""
    import os
    os.makedirs(OUT_DIR, exist_ok=True)
    bpy.ops.object.select_all(action='DESELECT')
    total = 0
    for name, o in pieces.items():
        o.select_set(True)
        tris = sum(len(p.vertices) - 2 for p in o.data.polygons)
        total += tris
        print(f'  {name}: ~{tris} triangles, {len(o.data.materials)} materials')
    path = os.path.join(OUT_DIR, filename)
    bpy.ops.export_scene.gltf(filepath=path, export_format='GLB', use_selection=True, export_apply=True,
                              export_yup=True, export_image_format='WEBP', export_image_quality=88,
                              export_vertex_color='ACTIVE')
    print(f'exported {filename}: {len(pieces)} pieces, ~{total} triangles')


# ---------------------------------------------------------------- grime (vertex colour) recipes
def n3(co, f):
    return noise.noise(co * f)


def wall_grime(soot_heat=False, splash=0.45, base=1.0):
    def fn(co, n):
        x, y, z = co.x, co.z, -co.y   # game coords
        f = base * (0.9 + 0.1 * n3(co, 1.3)) * (0.96 + 0.04 * n3(co, 7.0))
        if y < 0.75:  # mud splash and floor-mop line along the base
            f *= 1 - splash * (1 - (y - 0.2) / 0.55) ** 2
        if soot_heat:
            for hx, s in HEAT:
                d = abs(x - hx)
                if d < 1.4 and y > 1.0:
                    f *= 1 - 0.55 * s * (1 - d / 1.4) * min(1.0, (y - 1.0) / 1.2)
        if y > 2.6:   # damp at the top where the roof drips
            f *= 0.92 + 0.08 * n3(co, 2.0)
        return (f, f * 0.98, f * 0.95)
    return fn


def floor_grime(co, n):
    x, y, z = co.x, co.z, -co.y
    f = 0.92 + 0.08 * n3(co, 0.9)
    # foot traffic: the path from the front to the counter and round the charpais is darker and polished
    path = math.exp(-((x + 1.5) ** 2) / 6.0) * (1 if z < 1 else 0.4)
    f *= 1 - 0.18 * path
    # spills in the kitchen near the stations and under the washing tub
    if z > 1.6:
        f *= 0.85 + 0.15 * n3(co, 1.8)
    # edges near walls collect dust
    edge = min(abs(x - 8), abs(x + 8), abs(z - 6)) if z > 0.8 else 9
    if edge < 0.5:
        f *= 0.8 + 0.4 * edge
    return (f, f * 0.98, f * 0.95)


def wood_grime(co, n):
    f = 0.85 + 0.15 * n3(co, 2.2)
    return (f, f, f)


def rust_grime(lowside_z):
    """Old sheets darken and rust more toward their lower (front) edge."""
    def fn(co, n):
        z = -co.y
        f = 0.88 + 0.12 * n3(co, 1.6)
        t = max(0.0, min(1.0, (z - lowside_z) / 3.3))
        r = 1.0 - 0.25 * (1 - t) ** 2
        return (f * r * 1.02, f * r * 0.92, f * r * 0.86)
    return fn


# ---------------------------------------------------------------- corrugated sheets
PITCH, AMP = 0.076, 0.009


def screw(name, p, mats):
    """A roofing screw head on its rubber washer: one 6-sided tapered cap (18 triangles)."""
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=False, segments=6, radius1=0.011, radius2=0.005, depth=0.008)
    bottom = [f for f in bm.faces if f.normal.z < -0.9]
    bmesh.ops.delete(bm, geom=bottom, context='FACES_ONLY')
    bmesh.ops.translate(bm, vec=T(*p) + Vector((0, 0, 0.004)), verts=bm.verts)
    return finish(_obj(name, bm, mats[1], smooth_bevels=False), mats[1])


def sheet(name, x0, x1, z0, z1, mat, lift=0.0, sag=0.0, dent=0.0, seg_pitch=6, along=3, paint=None,
          screws=None, rng=None):
    """One corrugated sheet from x0..x1 (game), lying on the roof plane from z0 (low/front) to z1."""
    w = x1 - x0
    nu = max(2, round(w / PITCH * seg_pitch))
    nv = along
    bm = bmesh.new()
    grid = []
    for j in range(nv + 1):
        t = j / nv
        z = z0 + (z1 - z0) * t
        row = []
        for i in range(nu + 1):
            s = i / nu
            x = x0 + w * s
            h = AMP * math.sin(math.tau * (x - x0) / PITCH)
            y = roof_y(z) + SHEET_T + h + lift
            y -= sag * math.sin(math.pi * t) * math.sin(math.pi * s) ** 0.5
            if dent:
                y += dent * noise.noise(Vector((x * 1.7, z * 1.7, 0.3)))
            row.append(bm.verts.new(T(x, y, z)))
        grid.append(row)
    for j in range(nv):
        for i in range(nu):
            bm.faces.new((grid[j][i], grid[j][i + 1], grid[j + 1][i + 1], grid[j + 1][i]))
    for f in bm.faces:
        f.smooth = True
    bm.normal_update()
    for f in bm.faces:  # face up
        if f.normal.z < 0:
            f.normal_flip()
    obj = finish(_obj(name, bm, mat, smooth_bevels=False), mat, 'y', paint)
    parts = [obj]
    if screws is not None:
        # roofing screws with rubber-backed washers on the crests over each purlin
        for pz in PURLIN_Z:
            if not (min(z0, z1) + 0.05 < pz < max(z0, z1) - 0.05):
                continue
            k = 0
            x = x0 + PITCH * 0.25
            while x < x1 - 0.02:
                if k % 4 == 1:
                    y = roof_y(pz) + SHEET_T + AMP + lift
                    parts.append(screw(f'{name}_s{k}{pz}', (x, y, pz), screws))
                x += PITCH
                k += 1
    return parts


def sheets_over(prefix, xa, xb, za, zb, mat, old, rng, cover=11 * PITCH, screws=None):
    """Lapped sheets covering xa..xb, za..zb in two rows (the upper row laps over the lower)."""
    parts = []
    mid = (za + zb) / 2
    rows = [(za, mid + 0.15, 0.0), (mid - 0.15, zb, 0.004)]
    for r, (z0, z1, lift) in enumerate(rows):
        x = xa
        k = 0
        while x < xb - 0.01:
            x1 = min(xb, x + cover + PITCH)
            sag = rng.uniform(0.004, 0.02) if old else 0.0
            dent = 0.004 if old else 0.0
            lowz = z0
            paint = rust_grime(lowz) if old else None
            parts += sheet(f'{prefix}_{r}_{k}', x, x1, z0, z1, mat, lift=lift + (0.003 if k % 2 else 0.0),
                           sag=sag, dent=dent, paint=paint, screws=screws)
            x += cover
            k += 1
    return parts


# ---------------------------------------------------------------- the build
def dhaba():
    rng = random.Random(7)
    concrete = tile_material('concrete')
    brick = tile_material('brick')
    plaster = tile_material('plaster')
    cement = tile_material('cement')
    kadappa = tile_material('kadappa')
    tile = tile_material('tile')
    wood = tile_material('wood')
    green = tile_material('wood_painted')
    tin_old = tile_material('tin_old')
    tin_new = tile_material('tin_new')
    for m in (tin_old, tin_new):
        m.use_backface_culling = False
    for m in (concrete, brick, plaster, cement, kadappa, tile, wood, green):
        m.use_backface_culling = True
    steel = material('steel_bar', '#3d3b39', roughness=0.55, metallic=0.85)
    galv = material('screw_head', '#c9ced2', roughness=0.3, metallic=1.0)
    washer = material('washer', '#1e1e1e', roughness=0.85)
    for m in (steel, galv, washer):
        m.use_backface_culling = True

    shell = []
    # --- floor slab: three pours with grooves between, a chamfered and chipped nosing at the front
    for i, (za, zb) in enumerate(((-6.0, -2.0), (-2.0, 2.0), (2.0, 6.0))):
        shell.append(block(f'slab{i}', (-8.0, 0.0, za + 0.006), (8.0, 0.2, zb - 0.006), concrete, cell=0.5,
                           bevel=0.012, seg=2, paint=floor_grime))
    shell.append(block('slab_groove', (-7.99, 0.0, -6.0), (7.99, 0.193, 6.0), concrete, cell=2.0,
                       paint=lambda co, n: (0.45, 0.43, 0.4)))
    # a front step down to the lot
    shell.append(block('step', (-2.4, 0.0, -6.42), (2.4, 0.1, -6.0), concrete, cell=0.5, bevel=0.02,
                       paint=lambda co, n: tuple([0.78 + 0.1 * n3(co, 2)] * 3)))

    # --- back wall: brick, gable up to the rafters, with two barred vent windows high up
    wall_top = lambda x, z: roof_y(z) + SHEET_T - AMP - 0.004  # built up to the sheets between the rafters
    zf, zb = 5.775, 6.025
    win = [(-5.0, 2.05, 2.65), (5.0, 2.05, 2.65)]   # (x centre, y bottom, y top), 0.9 m wide
    hw = 0.45
    xs = [-8.025]
    for cx, _, _ in win:
        xs += [cx - hw, cx + hw]
    xs.append(8.025)
    soot = wall_grime(soot_heat=True)
    for i in range(0, len(xs) - 1):
        xa, xb = xs[i], xs[i + 1]
        opening = i % 2 == 1
        if not opening:
            shell.append(prism(f'backwall{i}', ((xa, zf), (xb, zb)), 0.2, wall_top, brick, paint=soot))
        else:
            cx, wy0, wy1 = win[i // 2]
            shell.append(prism(f'backwall{i}_lo', ((xa, zf), (xb, zb)), 0.2, lambda x, z, a=wy0: a, brick,
                               paint=soot))
            shell.append(prism(f'backwall{i}_hi', ((xa, zf), (xb, zb)), wy1, wall_top, brick, paint=soot))
            # cement sill and lintel, steel frame with bars, a half-open green shutter on the inside
            shell.append(block(f'sill{i}', (xa - 0.05, wy0 - 0.04, zf - 0.04), (xb + 0.05, wy0, zb + 0.03),
                               cement, bevel=0.008, paint=wall_grime()))
            shell.append(block(f'lintel{i}', (xa - 0.1, wy1, zf - 0.01), (xb + 0.1, wy1 + 0.12, zb + 0.01),
                               cement, bevel=0.006, paint=wall_grime()))
            for k in range(7):
                bx = xa + 0.06 + k * (0.78 / 6)
                shell.append(cyl(f'bar{i}_{k}', 0.008, (bx, wy0, (zf + zb) / 2), (bx, wy1, (zf + zb) / 2), steel, seg=6))
            for yy in (wy0 + 0.02, wy1 - 0.02):
                shell.append(block(f'frame{i}{yy}', (xa, yy - 0.015, zf + 0.09), (xb, yy + 0.015, zf + 0.12), steel))
            sh = block(f'shutter{i}', (xa, wy0 + 0.02, zf - 0.03), (xa + 0.42, wy1 - 0.02, zf - 0.005), green,
                       bevel=0.005, grain='z')
            # hinge it on the left jamb and swing it ~70 degrees into the kitchen
            pivot = T(xa, 0, zf)
            sh.data.transform(Matrix.Translation(-pivot))
            sh.data.transform(Matrix.Rotation(math.radians(-70), 4, 'Z'))
            sh.data.transform(Matrix.Translation(pivot))
            shell.append(sh)
    # cement plinth band along the bottom of the back wall (both faces)
    for za, zb2 in ((zf - 0.02, zf), (zb, zb + 0.02)):
        shell.append(block(f'plinth{za}', (-8.02, 0.2, za), (8.02, 0.45, zb2), cement, paint=wall_grime(splash=0.6)))
    # --- side walls round the kitchen: brick core, lime plaster both faces with patches fallen off
    side_top = lambda z: roof_y(z) + SHEET_T - AMP - 0.004
    for sx, sgn in ((-7.9, -1), (7.9, 1)):
        xa, xb = sx - 0.125, sx + 0.125
        shell.append(prism(f'sidecore{sx}', ((xa, 1.0), (xb, 5.775)), 0.2, lambda x, z: side_top(z), brick,
                           paint=wall_grime()))
        seed = 3 if sgn < 0 else 11

        def keep(u, v, seed=seed):
            # irregular holes: one big patch low down where damp got in, one small one high up
            p1 = ((u - (3.0 if seed == 3 else 2.2)) / 0.75) ** 2 + ((v - 0.9) / 0.45) ** 2
            p2 = ((u - (4.6 if seed == 3 else 4.0)) / 0.3) ** 2 + ((v - 2.4) / 0.22) ** 2
            wob = 0.35 * noise.noise(Vector((u * 3.1, v * 3.1, seed)))
            return p1 > 1 + wob and p2 > 1 + wob
        for face_x, out in ((xa, -1), (xb, 1)):
            shell.append(skin_with_holes(f'plaster{sx}{out}', 'x', face_x, (1.0, 5.775), (0.45, 3.6), keep,
                                         plaster, outward=out, paint=wall_grime(splash=0.3), cell=0.15,
                                         top_fn=lambda u: side_top(u)))
        # the plaster wraps round the front end of the wall too
        shell.append(block(f'sideend{sx}', (xa - 0.018, 0.45, 0.982), (xb + 0.018, side_top(1.0), 1.0), plaster,
                           paint=wall_grime(splash=0.3)))
        shell.append(block(f'sideplinth{sx}', (xa - 0.03, 0.2, 1.0), (xb + 0.03, 0.45, 5.775), cement,
                           paint=wall_grime(splash=0.6)))

    # --- serving counter: kick plinth, cement body, glazed tile front, kadappa top, shelf on the back
    cx0, cx1, cz0, cz1 = -5.0, 1.0, 0.85, 1.55
    shell.append(block('ctr_kick', (cx0 + 0.04, 0.2, cz0 + 0.06), (cx1 - 0.04, 0.3, cz1 - 0.04), cement,
                       paint=lambda co, n: (0.55, 0.53, 0.5)))
    shell.append(block('ctr_body', (cx0, 0.3, cz0 + 0.012), (cx1, 1.0, cz1), cement, bevel=0.01, cell=0.3,
                       paint=wall_grime(splash=0.3)))
    shell.append(block('ctr_tiles', (cx0 + 0.02, 0.32, cz0), (cx1 - 0.02, 0.98, cz0 + 0.012), tile, cell=0.15,
                       paint=wall_grime(splash=0.35)))
    shell.append(block('ctr_top', (cx0 - 0.03, 1.0, cz0 - 0.03), (cx1 + 0.03, 1.04, cz1 + 0.03), kadappa,
                       bevel=0.018, seg=4, cell=0.3,
                       paint=lambda co, n: tuple([0.9 + 0.1 * n3(co, 3)] * 3)))
    shell.append(block('ctr_shelf', (cx0 + 0.2, 0.52, cz1), (cx1 - 0.2, 0.545, cz1 + 0.26), wood, bevel=0.004,
                       grain='x', paint=wood_grime))
    for bx in (cx0 + 0.5, (cx0 + cx1) / 2, cx1 - 0.5):  # steel L brackets under the shelf
        shell.append(block(f'brk{bx}', (bx - 0.015, 0.36, cz1), (bx + 0.015, 0.52, cz1 + 0.006), steel))
        shell.append(block(f'brk2{bx}', (bx - 0.015, 0.51, cz1), (bx + 0.015, 0.52, cz1 + 0.24), steel))

    # --- posts, front beam, rafters, purlins
    beam_top = roof_y(POST_Z) - SHEET_T - PURLIN[1] - RAFTER[1]
    beam_h = 0.16
    for px in POSTS_X:
        shell.append(block(f'footing{px}', (px - 0.16, 0.2, POST_Z - 0.16), (px + 0.16, 0.45, POST_Z + 0.16), cement,
                           bevel=0.015, paint=wall_grime(splash=0.5)))
        shell.append(block(f'post{px}', (px - 0.07, 0.45, POST_Z - 0.07), (px + 0.07, beam_top - beam_h, POST_Z + 0.07),
                           wood, bevel=0.012, grain='z', cell=1.2, paint=wood_grime))
        shell.append(block(f'shoe{px}', (px - 0.078, 0.45, POST_Z - 0.078), (px + 0.078, 0.62, POST_Z + 0.078), steel,
                           bevel=0.003))
        for sgn in (-1, 1):  # knee braces up to the beam
            a = (px + sgn * 0.07, beam_top - beam_h - 0.45, POST_Z)
            b = (px + sgn * 0.5, beam_top - beam_h, POST_Z)
            shell.append(cyl(f'brace{px}{sgn}', 0.03, a, b, wood, seg=6, grain='z', paint=wood_grime))
    shell.append(block('beam', (-8.3, beam_top - beam_h, POST_Z - 0.06), (8.3, beam_top, POST_Z + 0.06), wood,
                       bevel=0.01, grain='x', cell=0.8, paint=wood_grime))
    plate_top = roof_y(5.9) - SHEET_T - PURLIN[1] - RAFTER[1]
    shell.append(block('wall_plate', (-8.3, plate_top - 0.06, zf - 0.02), (8.3, plate_top, zb + 0.02), wood,
                       bevel=0.006, grain='x', cell=0.8, paint=wood_grime))
    for rx in RAFTER_X:
        a = (rx, roof_y(ROOF_Z[0]) - SHEET_T - PURLIN[1] - RAFTER[1] / 2, ROOF_Z[0] + 0.05)
        b = (rx, roof_y(6.1) - SHEET_T - PURLIN[1] - RAFTER[1] / 2, 6.1)
        # a rectangular rafter along the slope
        r = block(f'rafter{rx}', (rx - RAFTER[0] / 2, -RAFTER[1] / 2, a[2]), (rx + RAFTER[0] / 2, RAFTER[1] / 2, b[2]),
                  wood, bevel=0.006, grain='y', cell=4.0, paint=wood_grime)
        # centred on y=0: tilt to the roof slope about the x axis, then lift to the rafter's height at z=0
        r.data.transform(Matrix.Rotation(-math.atan(ROOF_SLOPE), 4, 'X'))
        r.data.transform(Matrix.Translation(Vector((0, 0, roof_y(0) - SHEET_T - PURLIN[1] - RAFTER[1] / 2))))
        shell.append(r)
    for pz in PURLIN_Z:
        top = roof_y(pz) - SHEET_T + 0.002
        shell.append(block(f'purlin{pz}', (ROOF_X[0], top - PURLIN[1], pz - PURLIN[0] / 2),
                           (ROOF_X[1], top, pz + PURLIN[0] / 2), wood, bevel=0.004, grain='x', cell=4.0,
                           paint=wood_grime))

    pieces = {'shell': join('shell', shell)}

    # --- roof: kitchen half and the four seating sections in three states
    screws = (washer, galv)
    pieces['roof_kitchen'] = join('roof_kitchen', sheets_over('rk', ROOF_X[0], ROOF_X[1], 0.0, ROOF_Z[1] + 0.05,
                                                              tin_old, True, rng, screws=screws))
    for i, (a, b) in enumerate(SECTIONS):
        pieces[f's{i}_old'] = join(f's{i}_old', sheets_over(f'so{i}', a, b, ROOF_Z[0], 0.0, tin_old, True, rng,
                                                             screws=screws))
        pieces[f's{i}_new'] = join(f's{i}_new', sheets_over(f'sn{i}', a, b, ROOF_Z[0], 0.0, tin_new, False, rng,
                                                             screws=screws))
        w = (b - a) / 3
        for k in range(3):
            pieces[f's{i}_third{k}'] = join(f's{i}_third{k}', sheets_over(f'st{i}{k}', a + w * k, a + w * (k + 1),
                                                                         ROOF_Z[0], 0.0, tin_new, False, rng,
                                                                         screws=screws))

    # --- brick walls round the seating (estate upgrade)
    bw = []
    cop_paint = lambda co, n: tuple([0.85 + 0.1 * n3(co, 2.5)] * 3)
    for x0, x1 in ((-8.1, -2.7), (2.7, 8.1)):
        bw.append(prism(f'bwf{x0}', ((x0, -6.175), (x1, -5.925)), 0.2, lambda x, z: 1.1, brick, paint=wall_grime(splash=0.55)))
        bw.append(block(f'bwc{x0}', (x0 - 0.02, 1.1, -6.2), (x1 + 0.02, 1.15, -5.9), cement, bevel=0.01, paint=cop_paint))
        # a cement pillar at the entrance end
        px = x1 if x0 < 0 else x0
        bw.append(block(f'bwp{x0}', (px - 0.16, 0.2, -6.21), (px + 0.16, 1.3, -5.89), cement, bevel=0.015,
                        paint=wall_grime(splash=0.5)))
    for sx in (-7.9, 7.9):
        bw.append(prism(f'bws{sx}', ((sx - 0.125, -6.1), (sx + 0.125, 0.9)), 0.2, lambda x, z: side_top(z) + 0.02,
                        brick, paint=wall_grime(splash=0.5)))
        bw.append(block(f'bwsp{sx}', (sx - 0.15, 0.2, -6.1), (sx + 0.15, 0.45, 0.9), cement, paint=wall_grime(splash=0.6)))
    pieces['brick_walls'] = join('brick_walls', bw)

    # --- generator shed (local to the shed): pad, two posts, sloping tin lean-to with a bracket to the wall
    gs = []
    gs.append(block('gpad', (-0.9, 0.0, -0.8), (0.9, 0.1, 0.8), concrete, bevel=0.015, cell=0.4,
                    paint=lambda co, n: tuple([0.7 + 0.15 * n3(co, 2.0)] * 3)))
    for z in (-0.8, 0.8):
        gs.append(block(f'gpost{z}', (0.76, 0.1, z - 0.04), (0.84, 2.1, z + 0.04), wood, bevel=0.008, grain='z',
                        paint=wood_grime))
    gs.append(block('gbeam', (0.74, 2.05, -0.95), (0.86, 2.13, 0.95), wood, bevel=0.006, grain='y', paint=wood_grime))
    gs.append(block('gwall', (-1.15, 2.35, -0.95), (-1.05, 2.43, 0.95), wood, bevel=0.006, grain='y', paint=wood_grime))
    # lean-to sheet: corrugations run across x (down the slope), built in its own frame then tilted
    lean = []
    nsheets = 2
    for k in range(nsheets):
        z0, z1 = -0.97 + k * 0.97, -0.97 + (k + 1) * 0.97 + PITCH
        bm = bmesh.new()
        nu = round((z1 - z0) / PITCH * 6)
        nv = 3
        grid = []
        for j in range(nv + 1):
            x = -1.1 + 2.0 * j / nv
            y = 2.45 - 0.18 * (x + 1.1)
            row = []
            for i in range(nu + 1):
                z = z0 + (z1 - z0) * i / nu
                row.append(bm.verts.new(T(x, y + AMP * math.sin(math.tau * (z - z0) / PITCH) + 0.003 * k, z)))
            grid.append(row)
        for j in range(nv):
            for i in range(nu):
                bm.faces.new((grid[j][i], grid[j][i + 1], grid[j + 1][i + 1], grid[j + 1][i]))
        for f in bm.faces:
            f.smooth = True
        lean.append(finish(_obj(f'lean{k}', bm, tin_old, smooth_bevels=False), tin_old, 'x', rust_grime(-1.1)))
    gs += lean
    pieces['gen_shed'] = join('gen_shed', gs)

    # --- smaller pieces sharing the same textures
    enamel = material('enamel', '#e8e6df', roughness=0.35, metallic=0.1)
    glow = material('tube_glow', '#f2fff6', roughness=0.2, emission='#dfffe8', strength=0.0)
    lamp_glow = material('lamp_glow', '#ffd9a0', roughness=0.15, emission='#ff9a2e', strength=0.0)
    face = material('sign_face', '#ffffff', roughness=0.6)
    pole = material('pole_steel', '#5f6a6a', roughness=0.5, metallic=0.6)
    for m in (enamel, glow, lamp_glow, face, pole):
        m.use_backface_culling = True
    pieces['tube_short'] = tube_light('tube_short', 0.13, wood, enamel, glow, steel)
    pieces['tube_long'] = tube_light('tube_long', 0.5, wood, enamel, glow, steel)
    pieces['plank'] = charpai_plank(wood)
    pieces['tree'] = neem_tree(tile_material('bark'), rng)
    pieces['street_lamp'] = street_lamp(pole, lamp_glow, concrete)
    pieces['signboard'] = signboard(tile_material('signboard'), steel, face)

    export_named('dhaba.glb', pieces)


# ---------------------------------------------------------------- smaller pieces in the same file
def tube_light(name, rod, wood, enamel, glow, steel):
    """A 4 ft tube-light batten hanging from a purlin on two rods; the tube's material is 'tube_glow'."""
    parts = []
    parts.append(block(f'{name}_batten', (-0.62, 0.012, -0.03), (0.62, 0.05, 0.03), enamel, bevel=0.008, seg=3))
    for x in (-0.6, 0.6):
        parts.append(block(f'{name}_cap{x}', (x - 0.02, -0.012, -0.022), (x + 0.02, 0.02, 0.022), enamel, bevel=0.004))
    parts.append(cyl(f'{name}_tube', 0.013, (-0.585, 0.0, 0.0), (0.585, 0.0, 0.0), glow, seg=12))
    for x in (-0.45, 0.45):
        parts.append(cyl(f'{name}_rod{x}', 0.004, (x, 0.05, 0), (x, 0.05 + rod, 0), steel, seg=6))
    parts.append(cyl(f'{name}_wire', 0.003, (0.62, 0.03, 0.01), (0.7, 0.05 + rod, 0.01), steel, seg=5))
    return join(name, parts)


def charpai_plank(wood):
    p = block('plank', (-0.175, -0.02, -0.5), (0.175, 0.02, 0.5), wood, bevel=0.008, seg=3, grain='y', cell=0.2,
              paint=lambda co, n: tuple([0.8 + 0.2 * n3(co, 4)] * 3))
    # a slight cup and two chai rings worn into the top
    for v in p.data.vertices:
        x = v.co.x
        v.co.z -= 0.004 * (1 - (x / 0.175) ** 2) * (1 if v.co.z > 0 else 0)
    def rings(co, n):
        f = 0.8 + 0.2 * n3(co, 4)
        for cx, cy in ((0.05, 0.2), (-0.06, -0.25)):
            d = math.hypot(co.x - cx, co.y - cy)
            if co.z > 0.01 and 0.026 < d < 0.032:
                f *= 0.7
        return (f, f * 0.95, f * 0.9)
    paint_vertex(p, rings)
    return join('plank', [p])


def leaf_card_material():
    """Alpha-clipped material from the Cycles-rendered neem spray card (cached; rendered by leafcard.py)."""
    import os
    import subprocess
    import sys
    from texbake import CACHE
    path = os.path.join(CACHE, 'neem_card_v2.png')
    if not os.path.exists(path):
        os.makedirs(CACHE, exist_ok=True)
        subprocess.run([sys.executable, os.path.join(os.path.dirname(__file__), 'leafcard.py'), path], check=True,
                       stdout=subprocess.DEVNULL)
    m = bpy.data.materials.new('neem_leaves')
    m.use_nodes = True
    nt = m.node_tree
    bsdf = nt.nodes['Principled BSDF']
    tex = nt.nodes.new('ShaderNodeTexImage')
    tex.image = bpy.data.images.load(path)
    vc = nt.nodes.new('ShaderNodeVertexColor')
    vc.layer_name = 'Col'
    mul = nt.nodes.new('ShaderNodeMix')
    mul.data_type = 'RGBA'
    mul.blend_type = 'MULTIPLY'
    mul.inputs[0].default_value = 1.0
    nt.links.new(tex.outputs['Color'], mul.inputs[6])
    nt.links.new(vc.outputs['Color'], mul.inputs[7])
    nt.links.new(mul.outputs[2], bsdf.inputs['Base Color'])
    rnd = nt.nodes.new('ShaderNodeMath')
    rnd.operation = 'ROUND'   # the glTF exporter reads this as alphaMode MASK, cutoff 0.5
    nt.links.new(tex.outputs['Alpha'], rnd.inputs[0])
    nt.links.new(rnd.outputs[0], bsdf.inputs['Alpha'])
    bsdf.inputs['Roughness'].default_value = 0.6
    m.use_backface_culling = False
    return m


def neem_tree(bark, rng):
    """A neem: a forked trunk with tapering limbs (skin modifier over a branch graph) and a dense rounded
    crown of alpha leaf cards (each a Cycles render of five pinnate sprays), bent along their middle."""
    verts, edges, radii, depth_of = [], [], [], []

    def add(p, r, d):
        verts.append(p)
        radii.append(r)
        depth_of.append(d)
        return len(verts) - 1

    def grow(parent, d, length, r, depth):
        steps = max(2, int(length / 0.4))
        cur_i = parent
        cur = verts[parent]
        for k in range(1, steps + 1):
            d = (d + Vector((rng.uniform(-0.22, 0.22), rng.uniform(-0.22, 0.22), rng.uniform(-0.04, 0.12)))).normalized()
            cur = cur + d * (length / steps)
            rk = max(0.02, r * (1 - 0.6 * k / steps))
            ni = add(cur, rk, depth)
            edges.append((cur_i, ni))
            cur_i = ni
            if depth < 3 and k >= 1 and rng.random() < (0.6 if depth else 0.4):
                a = rng.uniform(0, math.tau)
                nd = (d * 0.6 + Vector((math.cos(a), math.sin(a), 0.5))).normalized()
                grow(cur_i, nd, length * rng.uniform(0.45, 0.65), rk * 0.75, depth + 1)
    root = add(Vector((0, 0, 0)), 0.42, 0)
    mid = add(Vector((0.05, 0, 1.3)), 0.32, 0)
    top = add(Vector((0.15, -0.05, 2.5)), 0.29, 0)
    edges += [(root, mid), (mid, top)]
    for k in range(4):
        a = k * math.tau / 4 + 0.4
        grow(top, Vector((math.cos(a) * 1.1, math.sin(a) * 1.1, 0.8)).normalized(), 3.2 if k % 2 else 2.8, 0.22, 1)
    for k in range(5):  # buttress roots
        a = k * math.tau / 5 + 0.2
        ri = add(Vector((math.cos(a) * 0.62, math.sin(a) * 0.62, -0.08)), 0.1, 0)
        edges.append((root, ri))
    me = bpy.data.meshes.new('trunk')
    me.from_pydata([tuple(v) for v in verts], edges, [])
    trunk = _link(bpy.data.objects.new('trunk', me))
    sk = trunk.modifiers.new('skin', 'SKIN')
    sk.use_smooth_shade = True
    sk.branch_smoothing = 0.6
    for i, sv in enumerate(me.skin_vertices[0].data):
        sv.radius = (radii[i], radii[i])
    me.skin_vertices[0].data[root].use_root = True
    trunk.data.materials.append(bark)
    bpy.context.view_layer.objects.active = trunk
    trunk.select_set(True)
    bpy.ops.object.convert(target='MESH')
    trunk.select_set(False)
    finish(trunk, bark, 'z', lambda co, n: tuple([0.75 + 0.25 * n3(co, 1.5)] * 3))

    # crown: cards round every branch node of depth >= 1 above 2.6 m, facing outward and up
    leaf = leaf_card_material()
    bm = bmesh.new()
    uvl = bm.loops.layers.uv.new('UVMap')
    centre = Vector((0.15, -0.05, 4.6))
    anchors = [verts[i] for i in range(len(verts)) if depth_of[i] >= 1 and verts[i].z > 2.8]
    for c_i in range(1100):
        a = anchors[c_i % len(anchors)]
        p = a + Vector((rng.gauss(0, 0.5), rng.gauss(0, 0.5), rng.gauss(0.05, 0.3)))
        out = (p - centre)
        out.z *= 0.6
        out = (out.normalized() + Vector((rng.uniform(-0.5, 0.5), rng.uniform(-0.5, 0.5), rng.uniform(0.1, 0.7)))).normalized()
        side = out.cross(Vector((0, 0, 1)))
        if side.length < 1e-3:
            side = Vector((1, 0, 0))
        side.normalize()
        side = side * math.cos(rng.uniform(-0.6, 0.6)) + out.cross(side) * math.sin(rng.uniform(-0.6, 0.6))
        size = rng.uniform(0.6, 0.85)
        normal = side.cross(out).normalized()
        if normal.z < 0:
            normal = -normal
        # a card bent along its centre line: two quads sharing the spine
        base = p - out * size * 0.15
        fold = normal * size * 0.12
        pts = [base - side * size / 2, base, base + side * size / 2,
               base - side * size / 2 + out * size, base + out * size + fold, base + side * size / 2 + out * size]
        vs = [bm.verts.new(q) for q in pts]
        uvs = [(0, 0), (0.5, 0), (1, 0), (0, 1), (0.5, 1), (1, 1)]
        for quad in ((0, 1, 4, 3), (1, 2, 5, 4)):
            f = bm.faces.new([vs[i] for i in quad])
            for loop, i in zip(f.loops, quad):
                loop[uvl].uv = uvs[i]
    canopy_me = bpy.data.meshes.new('canopy')
    bm.to_mesh(canopy_me)
    bm.free()
    canopy = _link(bpy.data.objects.new('canopy', canopy_me))
    canopy.data.materials.append(leaf)
    zs = [v.co.z for v in canopy_me.vertices]
    zmin, zmax = min(zs), max(zs)

    def shade(co, n):
        t = (co.z - zmin) / max(0.1, zmax - zmin)
        r = (Vector((co.x, co.y, 0)) - Vector((centre.x, centre.y, 0))).length
        f = (0.45 + 0.55 * t) * (0.7 + 0.3 * min(1.0, r / 2.8))   # darker inside and underneath
        f *= 0.85 + 0.2 * n3(co, 1.1)
        return (f, min(1.0, f * 1.05), f * 0.9)
    paint_vertex(canopy, shade)
    return join('tree', [trunk, canopy])


def street_lamp(steel, glow, concrete):
    parts = []
    # octagonal tapered pole on a base plate with four bolts, set in a concrete plinth
    parts.append(block('lp_plinth', (-0.25, 0.0, -0.25), (0.25, 0.25, 0.25), concrete, bevel=0.03,
                       paint=lambda co, n: tuple([0.7 + 0.15 * n3(co, 3)] * 3)))
    parts.append(block('lp_plate', (-0.17, 0.25, -0.17), (0.17, 0.27, 0.17), steel, bevel=0.004))
    for bx in (-0.12, 0.12):
        for bz in (-0.12, 0.12):
            parts.append(cyl(f'lp_bolt{bx}{bz}', 0.012, (bx, 0.27, bz), (bx, 0.3, bz), steel, seg=6))
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=True, segments=8, radius1=0.1, radius2=0.06, depth=6.7)
    bmesh.ops.translate(bm, vec=(0, 0, 0.27 + 3.35), verts=bm.verts)
    pole = _obj('lp_pole', bm, steel, smooth_bevels=False)
    parts.append(finish(pole, steel))
    parts.append(block('lp_door', (-0.04, 0.8, -0.105), (0.04, 1.1, -0.095), steel, bevel=0.003))
    # curved bracket arm: a chain of short tubes rising then reaching out
    pts = [(0, 6.6, 0), (0.15, 6.85, 0), (0.4, 6.97, 0), (0.75, 7.0, 0), (1.05, 6.97, 0)]
    for i in range(len(pts) - 1):
        parts.append(cyl(f'lp_arm{i}', 0.045, pts[i], pts[i + 1], steel, seg=8))
    parts.append(cyl('lp_stay', 0.02, (0, 6.2, 0), (0.6, 6.98, 0), steel, seg=6))
    # cobra-head lantern: housing, glass bowl (lamp_glow), a little photocell on top
    parts.append(block('lp_house', (0.95, 6.86, -0.13), (1.42, 6.98, 0.13), steel, bevel=0.03, seg=3))
    bowl = block('lp_glass', (1.0, 6.80, -0.1), (1.38, 6.86, 0.1), glow, bevel=0.02, seg=3)
    parts.append(bowl)
    parts.append(cyl('lp_cell', 0.025, (1.15, 6.98, 0), (1.15, 7.02, 0), steel, seg=8))
    return join('street_lamp', parts)


def signboard(signred, steel, face_mat):
    """The painted signboard over the front edge: a red steel panel in an angle frame on two struts down to
    the front beam, with the name panel (material 'sign_face', painted in the game) and two lamp hoods."""
    parts = []
    z = -6.2
    parts.append(block('sb_panel', (-3.0, 3.35, z - 0.03), (3.0, 4.25, z + 0.03), signred, bevel=0.01, cell=0.5,
                       grain='y', paint=lambda co, n: tuple([0.85 + 0.15 * n3(co, 1.5)] * 3)))
    for y in (3.35, 4.25):
        parts.append(block(f'sb_frame{y}', (-3.02, y - 0.025, z - 0.045), (3.02, y + 0.025, z + 0.045), steel, bevel=0.004))
    for x in (-3.0, 3.0):
        parts.append(block(f'sb_side{x}', (x - 0.025, 3.33, z - 0.045), (x + 0.025, 4.27, z + 0.045), steel, bevel=0.004))
    # name panel decal, slightly proud of the board, UV 0..1 for the painted canvas
    me = bpy.data.meshes.new('sign_face')
    w, h = 2.7, 0.25
    zz = z - 0.035
    me.from_pydata([tuple(T(w, 3.8 - h, zz)), tuple(T(-w, 3.8 - h, zz)), tuple(T(-w, 3.8 + h, zz)),
                    tuple(T(w, 3.8 + h, zz))], [], [(0, 1, 2, 3)])
    uv = me.uv_layers.new(name='UVMap')
    for loop, c in zip(me.loops, [(0, 0), (1, 0), (1, 1), (0, 1)]):
        uv.data[loop.index].uv = c
    face = _link(bpy.data.objects.new('sign_face', me))
    face.data.materials.append(face_mat)
    paint_vertex(face, lambda co, n: (1.0, 1.0, 1.0))
    parts.append(face)
    # legs bolted down through the sheets onto the first purlin, and raking stays back up the roof
    for x in (-2.0, 2.0):
        foot = roof_y(-6.15) + SHEET_T + AMP
        parts.append(cyl(f'sb_leg{x}', 0.025, (x, 3.36, z + 0.03), (x, foot, -6.15), steel, seg=8))
        parts.append(block(f'sb_foot{x}', (x - 0.06, foot - 0.005, -6.21), (x + 0.06, foot + 0.005, -6.09), steel))
        stay = roof_y(-5.0) + SHEET_T + AMP
        parts.append(cyl(f'sb_stay{x}', 0.02, (x, 4.1, z + 0.03), (x, stay, -5.0), steel, seg=8))
        parts.append(block(f'sb_sfoot{x}', (x - 0.05, stay - 0.005, -5.06), (x + 0.05, stay + 0.005, -4.94), steel))
    # two lamp hoods on arms above the board, lighting its face at night
    for x in (-1.5, 1.5):
        parts.append(cyl(f'sb_lamparm{x}', 0.012, (x, 4.25, z - 0.02), (x, 4.42, z - 0.4), steel, seg=6))
        parts.append(block(f'sb_hood{x}', (x - 0.14, 4.38, z - 0.48), (x + 0.14, 4.44, z - 0.34), steel, bevel=0.01))
    return join('signboard', parts)


DHABA = [dhaba]

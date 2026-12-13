"""The land round the dhaba and the highway, as pieces of public/models/terrain.glb (game coordinates).

    python3 blender/scripts/props.py terrain

  plot       the 80 x 60 m walkable plot: dusty earth with drifts, pebbles and dry grass, trodden paths
             darker, kept flat (a few cm of undulation) where people walk
  lot        the compacted murram parking lot with tyre tracks and oil stains under each bay
  bay_lines  painted bay lines, worn and broken where wheels run over them
  fields     mustard and wheat fields beyond the plot, split into holdings by raised earth bunds
  road       the highway: asphalt carriageway with sealed cracks and patches, paved shoulders, a worn
             centre dash line and edge lines, dropping to a kaccha verge
"""
import math
import random

import bmesh
import bpy
from mathutils import Vector, noise

from dhaba import T, _obj, block, export_named, finish, join, n3
from texbake import paint_vertex, tile_material

HIGHWAY_Z = -30.0
BAY_Z = -17.0
BAYS = [-21, -14, -7, 7, 14, 21, -28, 28]
PLOT = (-40.0, 40.0, -26.0, 34.0)
R = random.Random(5)


def grid(name, x0, x1, z0, z1, cell, m, y_fn=lambda x, z: 0.0, paint=None, grain=None, uv_offset=(0.0, 0.0)):
    nx = max(1, round((x1 - x0) / cell))
    nz = max(1, round((z1 - z0) / cell))
    bm = bmesh.new()
    rows = []
    for j in range(nz + 1):
        z = z0 + (z1 - z0) * j / nz
        row = []
        for i in range(nx + 1):
            x = x0 + (x1 - x0) * i / nx
            row.append(bm.verts.new(T(x, y_fn(x, z), z)))
        rows.append(row)
    for j in range(nz):
        for i in range(nx):
            f = bm.faces.new((rows[j][i], rows[j][i + 1], rows[j + 1][i + 1], rows[j + 1][i]))
            f.smooth = True
    bm.normal_update()
    for f in bm.faces:
        if f.normal.z < 0:
            f.normal_flip()
    o = _obj(name, bm, m, smooth_bevels=False)
    return finish(o, m, grain, paint, uv_offset)


def plot_y(x, z):
    # flat inside the dhaba footprint and the lot, a few centimetres of lumps elsewhere, a ditch at the back
    if -9 < x < 9 and -7 < z < 7:
        return -0.005
    if -33 < x < 33 and -26 < z < -9.5:
        return -0.01
    y = 0.03 * noise.noise(Vector((x * 0.15, z * 0.15, 1.0)))
    if z > 30:
        y -= 0.25 * min(1.0, (z - 30) / 3)  # ditch along the back edge
    return y


def plot_paint(co, n):
    x, z = co.x, -co.y
    f = 0.85 + 0.15 * n3(co, 0.08) + 0.06 * n3(co, 0.6)
    # trodden paths: lot to the dhaba front, round the building, to the generator shed
    path = math.exp(-(x ** 2) / 8.0) if -10 < z < -6 else 0.0
    path = max(path, math.exp(-((z - 4.2) ** 2) / 2.0) if 8 < x < 11 else 0.0)
    f *= 1 - 0.2 * path
    # dry grass tinge away from the dhaba
    d = math.hypot(x / 1.4, z)
    g = max(0.0, min(1.0, (d - 14) / 12)) * (0.5 + 0.5 * n3(co, 0.2))
    r_, g_, b_ = f, f, f
    return (r_ * (1 - 0.12 * g), g_ * (1 + 0.04 * g), b_ * (1 - 0.18 * g))


def lot_paint(co, n):
    x, z = co.x, -co.y
    f = 0.9 + 0.1 * n3(co, 0.3)
    for bx in BAYS:  # oil stains under each parked engine and tyre ruts into the bay
        dx, dz = x - bx, z - (BAY_Z + 2.5)
        f *= 1 - 0.35 * math.exp(-(dx * dx) / 1.5 - (dz * dz) / 3.0)
        for side in (-0.95, 0.95):
            f *= 1 - 0.18 * math.exp(-((x - bx - side) ** 2) / 0.08) * (1 if z < BAY_Z + 4 else 0)
    # the driving lane along the front of the bays is polished dark
    f *= 1 - 0.15 * math.exp(-((z - (BAY_Z - 5.5)) ** 2) / 4.0)
    return (f, f * 0.97, f * 0.94)


def bay_lines(m):
    parts = []
    for bx in BAYS:
        for side in (-3.4, 3.4):
            x = bx + side
            z = BAY_Z - 4.0
            while z < BAY_Z + 4.0:
                L = R.uniform(0.6, 1.6)
                z1 = min(BAY_Z + 4.0, z + L)
                if R.random() > 0.18:  # worn gaps where wheels cross
                    w = 0.15 * R.uniform(0.75, 1.0)
                    parts.append(block(f'bl{x}{z:.1f}', (x - w / 2, 0.0, z), (x + w / 2, 0.006, z1), m,
                                       paint=lambda co, n: tuple([0.75 + 0.25 * n3(co, 6)] * 3)))
                z = z1 + R.uniform(0.02, 0.25)
    return join('bay_lines', parts)


def fields(mustard, wheat, bund_mat):
    parts = []
    zones = [(-300, 300, 34, 210, mustard), (-300, 300, -225, -36, wheat), (-300, -40, -36, 34, wheat), (40, 300, -36, 34, mustard)]
    for k, (x0, x1, z0, z1, m) in enumerate(zones):
        def y(x, z):
            return -0.05 + 0.15 * noise.noise(Vector((x * 0.02, z * 0.02, k)))
        def paint(co, n, k=k):
            # holdings: patches of slightly different crop vigour and fallow strips
            hold = n3(Vector((math.floor(co.x / 40), math.floor(co.y / 30), k)), 1.0)
            f = 0.82 + 0.18 * hold + 0.06 * n3(co, 0.05)
            fallow = n3(Vector((math.floor(co.x / 40) * 1.7, math.floor(co.y / 30) * 1.3, k + 4)), 1.0) > 0.45
            if fallow:
                return (f * 0.9, f * 0.72, f * 0.55)
            return (f, f, f)
        parts.append(grid(f'field{k}', x0, x1, z0, z1, 10.0, m, y, paint, grain='y'))
        # raised earth bunds every 40 m (along x) and 30 m (along z)
        for bx in range(int(math.ceil(x0 / 40)) * 40, int(x1), 40):
            parts.append(block(f'bund{k}x{bx}', (bx - 0.3, -0.05, z0), (bx + 0.3, 0.2, z1), bund_mat, cell=20.0, bevel=0.12, seg=1,
                               paint=lambda co, n: tuple([0.8 + 0.15 * n3(co, 0.3)] * 3)))
        for bz in range(int(math.ceil(z0 / 30)) * 30, int(z1), 30):
            parts.append(block(f'bund{k}z{bz}', (x0, -0.05, bz - 0.3), (x1, 0.2, bz + 0.3), bund_mat, cell=20.0, bevel=0.12, seg=1,
                               paint=lambda co, n: tuple([0.8 + 0.15 * n3(co, 0.3)] * 3)))
    return join('fields', parts)


def road(asphalt, paint_m, dirt):
    parts = []
    L = 300.0
    # carriageway (7 m) and paved shoulders (1 m each), one surface; shoulders dustier
    def ypave(x, z):
        return 0.012 + 0.006 * (1 - ((z - HIGHWAY_Z) / 4.5) ** 2)   # camber
    def apaint(co, n):
        x, z = co.x, -co.y
        dz = z - HIGHWAY_Z
        f = 0.88 + 0.12 * n3(co, 0.05) + 0.05 * n3(co, 0.8)
        for lane in (-2.0, 2.0):  # dark oily strip down the middle of each lane, polished wheel paths
            f *= 1 - 0.18 * math.exp(-((dz - lane) ** 2) / 0.4)
            for w in (-0.9, 0.9):
                f *= 1 - 0.08 * math.exp(-((dz - lane - w) ** 2) / 0.05)
        if abs(dz) > 3.5:  # shoulders: dust blown off the verge
            f *= 1.25
        return (f, f, f * 0.98)
    parts.append(grid('pave', -L, L, HIGHWAY_Z - 4.5, HIGHWAY_Z + 4.5, 2.0, asphalt, ypave, apaint, grain='x'))
    # patches: rectangles of newer, blacker asphalt, a hair proud
    for k in range(40):
        x = R.uniform(-L + 5, L - 5)
        z = HIGHWAY_Z + R.uniform(-3.4, 3.4)
        w, d = R.uniform(1.0, 4.0), R.uniform(0.6, 1.8)
        parts.append(block(f'patch{k}', (x - w / 2, 0.0, z - d / 2), (x + w / 2, ypave(x, z) + 0.004, z + d / 2), asphalt, cell=2.0,
                           paint=lambda co, n: tuple([0.6 + 0.08 * n3(co, 1.0)] * 3)))
    # centre dashes (3 m every 6 m) and continuous-but-worn edge lines
    for i in range(int(2 * L / 6)):
        x = -L + i * 6 + 1.5
        if R.random() < 0.08:
            continue  # a dash or two worn away
        parts.append(block(f'dash{i}', (x - 1.5, 0.0, HIGHWAY_Z - 0.075), (x + 1.5, ypave(x, HIGHWAY_Z) + 0.003, HIGHWAY_Z + 0.075), paint_m,
                           cell=3.0, paint=lambda co, n: tuple([0.7 + 0.3 * n3(co, 2)] * 3)))
    for side in (-3.5, 3.5):
        x = -L
        while x < L:
            seg = R.uniform(8, 30)
            x1 = min(L, x + seg)
            z = HIGHWAY_Z + side
            parts.append(block(f'edge{side}{x:.0f}', (x, 0.0, z - 0.06), (x1, ypave(x, z) + 0.003, z + 0.06), paint_m, cell=10.0,
                               paint=lambda co, n: tuple([0.65 + 0.35 * n3(co, 0.5)] * 3)))
            x = x1 + R.uniform(0.0, 3.0)
    # kaccha verge: the earth slopes down from the shoulder edge on both sides
    for sgn in (-1, 1):
        z0 = HIGHWAY_Z + sgn * 4.5
        z1 = HIGHWAY_Z + sgn * 6.5
        a, b = (z0, z1) if sgn > 0 else (z1, z0)
        parts.append(grid(f'verge{sgn}', -L, L, a, b, 2.0, dirt,
                          lambda x, z, z0=z0: 0.012 - 0.06 * min(1.0, abs(z - z0) / 2.0) + 0.02 * noise.noise(Vector((x * 0.3, z, 2))),
                          lambda co, n: tuple([0.75 + 0.2 * n3(co, 0.4)] * 3)))
    return join('road', parts)


def terrain():
    dirt = tile_material('dirt')
    gravel = tile_material('gravel')
    asphalt = tile_material('asphalt')
    mustard = tile_material('field_mustard')
    wheat = tile_material('field_wheat')
    for m in (dirt, gravel, asphalt, mustard, wheat):
        m.use_backface_culling = True
    paint_m = bpy.data.materials.new('road_paint')
    paint_m.use_nodes = True
    b = paint_m.node_tree.nodes['Principled BSDF']
    b.inputs['Base Color'].default_value = (0.82, 0.8, 0.74, 1)
    b.inputs['Roughness'].default_value = 0.85
    vc = paint_m.node_tree.nodes.new('ShaderNodeVertexColor')
    vc.layer_name = 'Col'
    pieces = {
        'plot': grid('plot', PLOT[0], PLOT[1], PLOT[2], PLOT[3], 1.0, dirt, plot_y, plot_paint),
        'lot': grid('lot', -33, 33, -26, -10, 1.0, gravel, lambda x, z: 0.004 + 0.008 * noise.noise(Vector((x * 0.4, z * 0.4, 3))), lot_paint),
        'bay_lines': bay_lines(paint_m),
        'fields': fields(mustard, wheat, dirt),
        'road': road(asphalt, paint_m, dirt),
    }
    export_named('terrain.glb', pieces)


TERRAIN = [terrain]

"""Renders a neem leaf-spray card (RGBA) from modelled leaves, for the tree canopy's alpha cards.

    python3 blender/scripts/leafcard.py out.png

Three pinnate sprays fan out from a twig: each a curved stalk with 9 pairs of curved, serrated, pointed
leaflets and a terminal leaflet, in slightly different greens. Rendered top-down, orthographic, on a
transparent film, lit from above-front so the leaflets keep some shading.
"""
import math
import random
import sys

import bpy
import bmesh  # noqa: E402  (bpy first)
from mathutils import Vector


def leaflet(bm, base, direction, side, length, width, mat_index, rng):
    """A curved, pointed, serrated leaflet as a flat fan of triangles (lifted a hair so overlaps sort)."""
    base = base + Vector((0, 0, rng.uniform(0.0005, 0.004)))
    d = direction.normalized()
    s = side.normalized()
    n = 9
    pts_l, pts_r = [], []
    for i in range(n + 1):
        t = i / n
        w = width * math.sin(math.pi * min(1.0, t * 1.15)) ** 0.8 * (1 - 0.15 * t)
        serr = 0.12 * width * (1 if i % 2 else -0.3) if 0 < i < n else 0
        bend = 0.18 * length * t * t  # leaflets curve toward the tip of the spray (falcate)
        c = base + d * (length * t) + s * bend * 0.4
        pts_l.append(c + s * (w + serr))
        pts_r.append(c - s * (w + serr) * 0.85)
    mid = [base + d * (length * i / n) + s * (0.18 * length * (i / n) ** 2) * 0.4 for i in range(n + 1)]
    vm = [bm.verts.new(p) for p in mid]
    vl = [bm.verts.new(p) for p in pts_l]
    vr = [bm.verts.new(p) for p in pts_r]
    for i in range(n):
        for a, b, c in ((vm[i], vl[i], vl[i + 1]), (vm[i], vl[i + 1], vm[i + 1]), (vm[i], vm[i + 1], vr[i + 1]),
                        (vm[i], vr[i + 1], vr[i])):
            try:
                f = bm.faces.new((a, b, c))
                f.material_index = mat_index
            except ValueError:
                pass


def spray(bm, root, direction, length, rng):
    d = direction.normalized()
    perp = Vector((-d.y, d.x, 0))
    stalk = []
    pairs = 9
    for i in range(pairs + 2):
        t = i / (pairs + 1)
        bend = 0.12 * length * t * t
        stalk.append(root + d * (length * t) + perp * bend)
    # stalk as a thin ribbon
    for i in range(len(stalk) - 1):
        a, b = stalk[i], stalk[i + 1]
        w = 0.004 * (1 - i / len(stalk)) + 0.0015
        f = bm.faces.new((bm.verts.new(a + perp * w), bm.verts.new(b + perp * w), bm.verts.new(b - perp * w),
                          bm.verts.new(a - perp * w)))
        f.material_index = 3
    for i in range(1, pairs + 1):
        p = stalk[i]
        t = i / (pairs + 1)
        along = (stalk[i + 1] - stalk[i]).normalized()
        side = Vector((-along.y, along.x, 0))
        size = 0.088 * (0.75 + 0.45 * math.sin(math.pi * t))
        m = rng.randrange(3)
        for sg in (-1, 1):
            dirn = (side * sg + along * 0.55).normalized()
            leaflet(bm, p, dirn, along * (-sg), size, size * 0.23, m, rng)
    tip_dir = (stalk[-1] - stalk[-2]).normalized()
    leaflet(bm, stalk[-1], tip_dir, Vector((-tip_dir.y, tip_dir.x, 0)), 0.08, 0.016, rng.randrange(3), rng)


def main(out):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    rng = random.Random(4)
    bm = bmesh.new()
    root = Vector((0, -0.42, 0))
    for k, a in enumerate((-0.95, -0.48, 0.0, 0.45, 0.9)):
        d = Vector((math.sin(a), math.cos(a), 0))
        spray(bm, root + d * 0.03, d, 0.56 + 0.12 * (k == 2) - 0.08 * abs(a), rng)
    me = bpy.data.meshes.new('spray')
    bm.to_mesh(me)
    bm.free()
    obj = bpy.data.objects.new('spray', me)
    bpy.context.scene.collection.objects.link(obj)
    for name, col, rough in (('l0', (0.05, 0.15, 0.025), 0.5), ('l1', (0.09, 0.21, 0.035), 0.5),
                             ('l2', (0.035, 0.1, 0.02), 0.55), ('stalk', (0.12, 0.15, 0.04), 0.7)):
        m = bpy.data.materials.new(name)
        m.use_nodes = True
        b = m.node_tree.nodes['Principled BSDF']
        b.inputs['Base Color'].default_value = (*col, 1)
        b.inputs['Roughness'].default_value = rough
        me.materials.append(m)

    scene = bpy.context.scene
    scene.render.engine = 'CYCLES'
    scene.cycles.samples = 32
    scene.render.film_transparent = True
    scene.render.resolution_x = scene.render.resolution_y = 512
    scene.render.image_settings.color_mode = 'RGBA'
    scene.view_settings.view_transform = 'Standard'
    world = bpy.data.worlds.new('w')
    scene.world = world
    world.use_nodes = True
    world.node_tree.nodes['Background'].inputs[0].default_value = (0.6, 0.65, 0.7, 1)
    world.node_tree.nodes['Background'].inputs[1].default_value = 0.4
    sun = bpy.data.lights.new('sun', 'SUN')
    sun.energy = 4.0
    so = bpy.data.objects.new('sun', sun)
    so.rotation_euler = (0.5, 0.2, 0)
    scene.collection.objects.link(so)
    cam = bpy.data.cameras.new('cam')
    cam.type = 'ORTHO'
    cam.ortho_scale = 1.0
    co = bpy.data.objects.new('cam', cam)
    co.location = (0, 0, 2)
    scene.collection.objects.link(co)
    scene.camera = co
    scene.render.filepath = out
    bpy.ops.render.render(write_still=True)


if __name__ == '__main__':
    main(sys.argv[1])

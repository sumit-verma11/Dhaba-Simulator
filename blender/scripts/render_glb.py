"""Cycles review render of an exported model (what the game receives), in game coordinates.

    python3 blender/scripts/render_glb.py public/models/dhaba.glb out.png \
        --nodes shell,roof_kitchen --cam 6,2,-9 --target 0,1.5,0 [--lens 24] [--samples 32] [--size 1280x720]

Nodes are glTF piece names to keep (default: all). Camera and target are game (three.js) coordinates.
A sun, sky and a ground plane light the scene like an afternoon at the dhaba.
"""
import argparse
import math
import sys

import bpy
from mathutils import Vector


def T(x, y, z):
    return Vector((x, -z, y))


def main(argv):
    ap = argparse.ArgumentParser()
    ap.add_argument('glb')
    ap.add_argument('out')
    ap.add_argument('--nodes', default='')
    ap.add_argument('--cam', default='6,2,-9')
    ap.add_argument('--target', default='0,1.5,0')
    ap.add_argument('--lens', type=float, default=28)
    ap.add_argument('--samples', type=int, default=24)
    ap.add_argument('--size', default='1280x720')
    ap.add_argument('--sun', default='35,40')  # elevation, azimuth in degrees
    ap.add_argument('--place', action='append', default=[], help='node@x,y,z: show a node at an offset')
    a = ap.parse_args(argv)

    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=a.glb)
    keep = set(filter(None, a.nodes.split(',')))
    placed = {}
    for spec in a.place:
        n, xyz = spec.split('@')
        placed.setdefault(n, []).append([float(v) for v in xyz.split(',')])
    if keep or placed:
        for o in list(bpy.context.scene.objects):
            if o.type == 'MESH' and o.name not in keep and o.name not in placed:
                bpy.data.objects.remove(o)
    for n, spots in placed.items():
        src = bpy.data.objects[n]
        for k, p in enumerate(spots):
            o = src if (k == 0 and n not in keep) else src.copy()
            if o is not src:
                bpy.context.scene.collection.objects.link(o)
            o.location = src.location + T(*p) if o is not src else T(*p)

    scene = bpy.context.scene
    scene.render.engine = 'CYCLES'
    scene.cycles.samples = a.samples
    scene.cycles.use_denoising = True
    w, h = (int(v) for v in a.size.split('x'))
    scene.render.resolution_x, scene.render.resolution_y = w, h
    scene.view_settings.view_transform = 'AgX'
    scene.view_settings.exposure = -0.6

    world = bpy.data.worlds.new('w')
    scene.world = world
    world.use_nodes = True
    sky = world.node_tree.nodes.new('ShaderNodeTexSky')
    try:
        sky.sky_type = 'NISHITA'
    except TypeError:
        pass
    el, az = (math.radians(float(v)) for v in a.sun.split(','))
    if hasattr(sky, 'sun_elevation'):
        sky.sun_elevation = el
        sky.sun_rotation = az
    bg = world.node_tree.nodes['Background']
    world.node_tree.links.new(sky.outputs[0], bg.inputs[0])
    bg.inputs[1].default_value = 0.25

    sun = bpy.data.lights.new('sun', 'SUN')
    sun.energy = 3.0
    sun.angle = math.radians(1.5)
    so = bpy.data.objects.new('sun', sun)
    so.rotation_euler = (math.pi / 2 - el, 0, az)
    scene.collection.objects.link(so)

    # ground: dusty earth
    bpy.ops.mesh.primitive_plane_add(size=80, location=(0, 0, -0.001))
    g = bpy.context.active_object
    gm = bpy.data.materials.new('ground')
    gm.use_nodes = True
    gm.node_tree.nodes['Principled BSDF'].inputs['Base Color'].default_value = (0.32, 0.24, 0.16, 1)
    gm.node_tree.nodes['Principled BSDF'].inputs['Roughness'].default_value = 1.0
    g.data.materials.append(gm)

    cam = bpy.data.cameras.new('cam')
    cam.lens = a.lens
    co = bpy.data.objects.new('cam', cam)
    scene.collection.objects.link(co)
    scene.camera = co
    cp = T(*[float(v) for v in a.cam.split(',')])
    tp = T(*[float(v) for v in a.target.split(',')])
    co.location = cp
    co.rotation_euler = (tp - cp).to_track_quat('-Z', 'Y').to_euler()
    scene.render.filepath = a.out
    bpy.ops.render.render(write_still=True)
    print('rendered', a.out)


if __name__ == '__main__':
    main(sys.argv[1:])

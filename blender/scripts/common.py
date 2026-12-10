"""Shared helpers for building props with Blender's Python API (bpy).

Run any prop script headlessly with plain Python:  python3 blender/scripts/props.py
(`pip install bpy` provides Blender as a Python module; no Blender app needed.)
Units are metres; every prop's origin sits on the floor at its centre.
"""
import math
import os

import bpy  # must be imported before bmesh
import bmesh  # noqa: E402

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
OUT_DIR = os.path.join(ROOT, 'public', 'models')


def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def material(name, color, roughness=0.6, metallic=0.0, alpha=1.0, emission=None, strength=0.0):
    mat = bpy.data.materials.get(name) or bpy.data.materials.new(name)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get('Principled BSDF')
    r, g, b = _hex(color)
    bsdf.inputs['Base Color'].default_value = (r, g, b, 1.0)
    bsdf.inputs['Roughness'].default_value = roughness
    bsdf.inputs['Metallic'].default_value = metallic
    if alpha < 1.0:
        bsdf.inputs['Alpha'].default_value = alpha
        if hasattr(mat, 'surface_render_method'):
            mat.surface_render_method = 'BLENDED'
    if emission:
        er, eg, eb = _hex(emission)
        bsdf.inputs['Emission Color'].default_value = (er, eg, eb, 1.0)
        bsdf.inputs['Emission Strength'].default_value = strength
    return mat


def _hex(color):
    color = color.lstrip('#')
    srgb = [int(color[i:i + 2], 16) / 255 for i in (0, 2, 4)]
    # Blender colour inputs are linear
    return tuple(c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4 for c in srgb)


def _link(obj):
    bpy.context.scene.collection.objects.link(obj)
    return obj


def lathe(name, profile, mat, segments=32, smooth=True):
    """Spin a 2D profile [(radius, height), ...] around the Z axis."""
    mesh = bpy.data.meshes.new(name)
    bm = bmesh.new()
    verts = [bm.verts.new((r, 0.0, z)) for r, z in profile]
    edges = [bm.edges.new((verts[i], verts[i + 1])) for i in range(len(verts) - 1)]
    bmesh.ops.spin(bm, geom=verts + edges, cent=(0, 0, 0), axis=(0, 0, 1),
                   angle=math.tau, steps=segments, use_duplicate=False)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)  # outward, whichever way the profile was drawn
    bm.to_mesh(mesh)
    bm.free()
    obj = _link(bpy.data.objects.new(name, mesh))
    obj.data.materials.append(mat)
    if smooth:
        for p in obj.data.polygons:
            p.use_smooth = True
    return obj


def box(name, size, location, mat, bevel=0.0):
    mesh = bpy.data.meshes.new(name)
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    bmesh.ops.scale(bm, vec=size, verts=bm.verts)
    bm.to_mesh(mesh)
    bm.free()
    obj = _link(bpy.data.objects.new(name, mesh))
    obj.location = location
    obj.data.materials.append(mat)
    if bevel > 0:
        mod = obj.modifiers.new('bevel', 'BEVEL')
        mod.width = bevel
        mod.segments = 2
    return obj


def cylinder(name, radius, depth, location, mat, segments=24, rotation=(0, 0, 0)):
    mesh = bpy.data.meshes.new(name)
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=True, segments=segments, radius1=radius, radius2=radius, depth=depth)
    bm.to_mesh(mesh)
    bm.free()
    obj = _link(bpy.data.objects.new(name, mesh))
    obj.location = location
    obj.rotation_euler = rotation
    obj.data.materials.append(mat)
    for p in obj.data.polygons:
        p.use_smooth = True
    return obj


def torus(name, major, minor, location, mat, segments=32):
    mesh = bpy.data.meshes.new(name)
    bm = bmesh.new()
    ring = []
    for i in range(segments):
        a = math.tau * i / segments
        for j in range(12):
            b = math.tau * j / 12
            r = major + minor * math.cos(b)
            ring.append(bm.verts.new((r * math.cos(a), r * math.sin(a), minor * math.sin(b))))
    for i in range(segments):
        for j in range(12):
            a = ring[i * 12 + j]
            b = ring[i * 12 + (j + 1) % 12]
            c = ring[((i + 1) % segments) * 12 + (j + 1) % 12]
            d = ring[((i + 1) % segments) * 12 + j]
            bm.faces.new((a, b, c, d))
    bm.to_mesh(mesh)
    bm.free()
    obj = _link(bpy.data.objects.new(name, mesh))
    obj.location = location
    obj.data.materials.append(mat)
    for p in obj.data.polygons:
        p.use_smooth = True
    return obj


def decal(name, width, height, location, rotation, mat):
    """A flat quad with a full 0–1 UV map, for painted art applied in the game."""
    w, h = width / 2, height / 2
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata([(-w, 0, -h), (w, 0, -h), (w, 0, h), (-w, 0, h)], [], [(0, 1, 2, 3)])
    uv = mesh.uv_layers.new(name='UVMap')
    for loop, coord in zip(mesh.loops, [(0, 0), (1, 0), (1, 1), (0, 1)]):
        uv.data[loop.index].uv = coord
    obj = _link(bpy.data.objects.new(name, mesh))
    obj.location = location
    obj.rotation_euler = rotation
    obj.data.materials.append(mat)
    return obj


def make_part(name, objs, pivot, parent=None):
    """Joins objects into one named part whose origin sits at `pivot` (a joint), optionally parented."""
    bpy.ops.object.select_all(action='DESELECT')
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    bpy.ops.object.convert(target='MESH')
    # bake each piece's own scale and rotation so the joint pivots cleanly (children must not inherit a squash)
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
    if len(objs) > 1:
        bpy.ops.object.join()
    part = bpy.context.view_layer.objects.active
    part.name = name
    part.data.name = name
    bpy.context.scene.cursor.location = pivot
    bpy.ops.object.origin_set(type='ORIGIN_CURSOR')
    if parent is not None:
        part.parent = parent
        part.matrix_parent_inverse = parent.matrix_world.inverted()
    bpy.ops.object.select_all(action='DESELECT')
    return part


def export_rig(filename):
    """Exports every object as-is, keeping names and the parent/child hierarchy (for animation)."""
    os.makedirs(OUT_DIR, exist_ok=True)
    bpy.ops.object.select_all(action='SELECT')
    path = os.path.join(OUT_DIR, filename)
    bpy.ops.export_scene.gltf(filepath=path, export_format='GLB', use_selection=True,
                              export_apply=True, export_yup=True)
    names = sorted(o.name for o in bpy.context.scene.objects if o.type == 'MESH')
    print(f'exported {filename}: parts {names}')
    return path


def export(filename):
    """Apply modifiers, join everything into one object and export a .glb."""
    os.makedirs(OUT_DIR, exist_ok=True)
    objs = [o for o in bpy.context.scene.objects if o.type == 'MESH']
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    # bake modifiers, then merge into one object (one draw call per material in the game)
    bpy.ops.object.convert(target='MESH')
    if len(objs) > 1:
        bpy.ops.object.join()
    objs = [bpy.context.view_layer.objects.active]
    path = os.path.join(OUT_DIR, filename)
    bpy.ops.export_scene.gltf(filepath=path, export_format='GLB', use_selection=True,
                              export_apply=True, export_yup=True)
    tris = sum(len(p.vertices) - 2 for o in objs for p in o.data.polygons)
    print(f'exported {filename}: {len(objs)} parts, ~{tris} triangles')
    return path

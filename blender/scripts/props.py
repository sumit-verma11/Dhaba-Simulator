"""Builds the kitchen and seating props and exports each to public/models/<name>.glb.

    python3 blender/scripts/props.py            # all props
    python3 blender/scripts/props.py tandoor    # one prop
"""
import math
import sys

import bpy

from common import box, cylinder, export, lathe, material, reset, torus

CLAY = dict(color='#a8573a', roughness=0.95)
SOOT = dict(color='#2a1d16', roughness=1.0)
STEEL = dict(color='#cfd3d6', roughness=0.22, metallic=1.0)
ALUMINIUM = dict(color='#b9bcbf', roughness=0.45, metallic=1.0)
IRON = dict(color='#3b3632', roughness=0.7, metallic=0.8)
WOOD = dict(color='#7a5232', roughness=0.75)
ROPE = dict(color='#cdb07a', roughness=1.0)


def tandoor():
    clay = material('clay', **CLAY)
    soot = material('soot', **SOOT)
    iron = material('iron', **IRON)
    coal = material('coals', '#ff6a1a', roughness=1.0, emission='#ff4a00', strength=6.0)
    # outer clay body with a bulge, rolled lip, and a hollow inside
    lathe('body', [(0.56, 0.0), (0.60, 0.25), (0.58, 0.6), (0.50, 0.92), (0.47, 1.0),
                   (0.40, 1.02), (0.34, 1.0)], clay, segments=40)
    lathe('inside', [(0.34, 1.0), (0.36, 0.8), (0.38, 0.35), (0.0, 0.3)], soot, segments=40)
    torus('band_low', 0.595, 0.02, (0, 0, 0.3), iron, segments=40)
    torus('band_high', 0.525, 0.018, (0, 0, 0.85), iron, segments=40)
    cylinder('coals', 0.3, 0.05, (0, 0, 0.33), coal, segments=20)
    export('tandoor.glb')


def patila():
    """Aluminium chai pan with a rolled rim."""
    al = material('aluminium', **ALUMINIUM)
    lathe('pan', [(0.0, 0.0), (0.13, 0.0), (0.145, 0.01), (0.15, 0.12), (0.158, 0.125),
                  (0.155, 0.13), (0.142, 0.122), (0.137, 0.012), (0.0, 0.012)], al, segments=36)
    export('patila.glb')


def chai_glass():
    """Small fluted 'cutting chai' glass (8 flat sides)."""
    glass = material('glass', '#e8f4f0', roughness=0.05, alpha=0.35)
    lathe('glass', [(0.0, 0.0), (0.024, 0.0), (0.026, 0.004), (0.032, 0.085),
                    (0.029, 0.085), (0.022, 0.008), (0.0, 0.008)], glass, segments=8, smooth=False)
    export('chai_glass.glb')


def thali():
    steel = material('steel', **STEEL)
    lathe('plate', [(0.0, 0.0), (0.15, 0.0), (0.17, 0.006), (0.185, 0.028), (0.19, 0.03),
                    (0.18, 0.03), (0.165, 0.01), (0.0, 0.008)], steel, segments=48)
    for i in range(3):  # katoris (small bowls) on the plate
        a = math.radians(110 + i * 55)
        lathe(f'katori{i}', [(0.0, 0.008), (0.03, 0.008), (0.042, 0.04), (0.038, 0.04),
                             (0.027, 0.012), (0.0, 0.012)], steel, segments=24)
        from bpy import context
        context.scene.objects[f'katori{i}'].location = (math.cos(a) * 0.1, math.sin(a) * 0.1, 0)
    export('thali.glb')


def gas_stove():
    steel = material('steel', **STEEL)
    iron = material('iron', **IRON)
    knob = material('knob', '#1d1d1d', roughness=0.5)
    box('body', (0.68, 0.36, 0.1), (0, 0, 0.05), steel, bevel=0.01)
    for x in (-0.17, 0.17):
        cylinder(f'burner{x}', 0.05, 0.03, (x, 0, 0.115), iron)
        torus(f'trivet{x}', 0.09, 0.008, (x, 0, 0.13), iron)
        for k in range(4):  # pan supports
            a = math.tau * k / 4 + math.pi / 4
            box(f'support{x}{k}', (0.06, 0.01, 0.02), (x + math.cos(a) * 0.08, math.sin(a) * 0.08, 0.135), iron)
        cylinder(f'knob{x}', 0.018, 0.02, (x, -0.185, 0.05), knob, rotation=(math.pi / 2, 0, 0))
    export('gas_stove.glb')


def gas_cylinder():
    red = material('cylinder_red', '#b3201c', roughness=0.4, metallic=0.3)
    al = material('aluminium', **ALUMINIUM)
    lathe('tank', [(0.0, 0.0), (0.13, 0.0), (0.15, 0.03), (0.155, 0.1), (0.155, 0.5),
                   (0.14, 0.56), (0.09, 0.6), (0.03, 0.61), (0.0, 0.61)], red, segments=32)
    lathe('collar', [(0.11, 0.58), (0.12, 0.6), (0.12, 0.7), (0.105, 0.7), (0.1, 0.6)], red, segments=24)
    cylinder('valve', 0.025, 0.05, (0, 0, 0.63), al)
    export('gas_cylinder.glb')


def milk_can():
    al = material('aluminium', **ALUMINIUM)
    lathe('can', [(0.0, 0.0), (0.15, 0.0), (0.16, 0.02), (0.16, 0.38), (0.11, 0.48),
                  (0.075, 0.5), (0.075, 0.56), (0.085, 0.57), (0.0, 0.57)], al, segments=32)
    torus('handle_l', 0.035, 0.008, (0.15, 0, 0.44), al)
    torus('handle_r', 0.035, 0.008, (-0.15, 0, 0.44), al)
    export('milk_can.glb')


def charpai():
    wood = material('wood', **WOOD)
    rope = material('rope', **ROPE)
    L, W, H = 1.9, 0.9, 0.42
    for x in (-L / 2, L / 2):  # turned legs
        for y in (-W / 2, W / 2):
            leg = lathe(f'leg{x}{y}', [(0.0, 0.0), (0.045, 0.0), (0.05, 0.05), (0.035, 0.12),
                                       (0.055, 0.22), (0.04, 0.32), (0.045, H + 0.03), (0.0, H + 0.03)],
                        wood, segments=12)
            leg.location = (x, y, 0)
    for y in (-W / 2, W / 2):
        box(f'rail_long{y}', (L + 0.1, 0.05, 0.05), (0, y, H), wood)
    for x in (-L / 2, L / 2):
        box(f'rail_short{x}', (0.05, W + 0.1, 0.05), (x, 0, H), wood)
    # woven rope bed: two layers of strips at right angles
    for i in range(14):
        box(f'weave_a{i}', (L, 0.035, 0.008), (0, -W / 2 + 0.06 + i * (W - 0.12) / 13, H + 0.02), rope)
    for i in range(26):
        box(f'weave_b{i}', (0.035, W, 0.008), (-L / 2 + 0.06 + i * (L - 0.12) / 25, 0, H + 0.028), rope)
    export('charpai.glb')


def paraat():
    """Wide steel paraat with atta dough balls."""
    steel = material('steel', **STEEL)
    dough = material('dough', '#e9d3a6', roughness=0.9)
    lathe('paraat', [(0.0, 0.0), (0.22, 0.0), (0.26, 0.02), (0.29, 0.07), (0.3, 0.075),
                     (0.285, 0.075), (0.25, 0.025), (0.0, 0.01)], steel, segments=40)
    spots = [(0, 0), (0.1, 0.03), (-0.09, 0.06), (0.04, -0.1), (-0.06, -0.08), (0.14, -0.06), (-0.15, -0.01)]
    for i, (x, y) in enumerate(spots):
        b = lathe(f'ball{i}', [(0.0, 0.0), (0.03, 0.004), (0.042, 0.025), (0.035, 0.045), (0.0, 0.05)],
                  dough, segments=16)
        b.location = (x, y, 0.012)
    export('paraat.glb')


def handi():
    """Brass dal handi with a ladle resting inside."""
    brass = material('brass', '#b5863a', roughness=0.35, metallic=1.0)
    dal = material('dal_surface', '#c9902e', roughness=0.6)
    lathe('pot', [(0.0, 0.0), (0.12, 0.0), (0.22, 0.06), (0.25, 0.15), (0.22, 0.25), (0.17, 0.29),
                  (0.18, 0.31), (0.165, 0.31), (0.155, 0.29), (0.0, 0.28)], brass, segments=36)
    cylinder('surface', 0.2, 0.01, (0, 0, 0.24), dal)
    steel = material('steel', **STEEL)
    box('ladle_handle', (0.02, 0.32, 0.012), (0.05, 0.1, 0.36), steel).rotation_euler = (math.radians(35), 0, 0)
    export('handi.glb')


def chulha():
    """Clay chulha (U-shaped stove) with glowing embers."""
    clay = material('clay', **CLAY)
    soot = material('soot', **SOOT)
    ember = material('embers', '#ff5a10', roughness=1.0, emission='#ff3a00', strength=4.0)
    box('back', (0.5, 0.1, 0.32), (0, 0.2, 0.16), clay, bevel=0.03)
    box('left', (0.1, 0.5, 0.32), (-0.2, 0, 0.16), clay, bevel=0.03)
    box('right', (0.1, 0.5, 0.32), (0.2, 0, 0.16), clay, bevel=0.03)
    box('floor', (0.3, 0.4, 0.04), (0, 0, 0.02), soot)
    for i, (x, y) in enumerate([(-0.05, -0.05), (0.06, 0.02), (0, 0.08)]):
        box(f'ember{i}', (0.08, 0.05, 0.04), (x, y, 0.06), ember)
    export('chulha.glb')


def trucker():
    """Stylised trucker with jointed parts the game animates:
    hips -> thigh_L/R -> shin_L/R, torso -> upper_arm_L/R -> forearm_L/R, torso -> head.
    Standing rest pose, facing -Y in Blender (+Z in the game). Materials named 'turban' and
    'kurta' are recoloured per customer."""
    from common import make_part, export_rig
    skin = material('skin', '#9c6a45', roughness=0.7)
    kurta = material('kurta', '#3d6fb6', roughness=0.85)
    pajama = material('pajama', '#e9e4d8', roughness=0.9)
    turban = material('turban', '#e67e22', roughness=0.8)
    beard = material('beard', '#2b2420', roughness=1.0)
    shoe = material('shoe', '#2e2620', roughness=0.8)
    hip, knee, shoulder = 0.92, 0.5, 1.47
    hips = make_part('hips', [box('pelvis', (0.3, 0.18, 0.12), (0, 0, hip), pajama, bevel=0.03)], (0, 0, hip))
    torso = make_part('torso', [
        lathe('kurta_body', [(0.0, hip - 0.3), (0.24, hip - 0.3), (0.2, hip + 0.1), (0.21, hip + 0.4),
                              (0.19, hip + 0.55), (0.08, hip + 0.6), (0.0, hip + 0.6)], kurta, segments=20),
    ], (0, 0, hip), parent=hips)
    # flatten the kurta front-to-back, baked into the mesh so the arms and head are not squashed
    torso.scale = (1, 0.72, 1)
    bpy.ops.object.select_all(action='DESELECT')
    torso.select_set(True)
    bpy.context.view_layer.objects.active = torso
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    bpy.ops.object.select_all(action='DESELECT')
    for side, sx in (('L', -0.09), ('R', 0.09)):
        thigh = make_part(f'thigh_{side}', [box(f'thigh{side}', (0.13, 0.13, hip - knee), (sx, 0, (hip + knee) / 2), pajama, bevel=0.03)],
                          (sx, 0, hip), parent=hips)
        make_part(f'shin_{side}', [
            box(f'shin{side}', (0.12, 0.12, knee - 0.07), (sx, 0, (knee + 0.07) / 2), pajama, bevel=0.03),
            box(f'shoe{side}', (0.11, 0.22, 0.07), (sx, -0.04, 0.035), shoe, bevel=0.02),
        ], (sx, 0, knee), parent=thigh)
    for side, ax in (('L', -0.25), ('R', 0.25)):
        upper = make_part(f'upper_arm_{side}', [box(f'upper{side}', (0.09, 0.09, 0.28), (ax, 0, shoulder - 0.14), kurta, bevel=0.03)],
                          (ax, 0, shoulder), parent=torso)
        make_part(f'forearm_{side}', [
            box(f'fore{side}', (0.085, 0.085, 0.24), (ax, 0, shoulder - 0.28 - 0.12), kurta, bevel=0.03),
            box(f'hand{side}', (0.08, 0.08, 0.09), (ax, 0, shoulder - 0.28 - 0.28), skin, bevel=0.03),
        ], (ax, 0, shoulder - 0.28), parent=upper)
    head_z = hip + 0.72
    make_part('head', [
        lathe('neck', [(0.0, hip + 0.58), (0.055, hip + 0.58), (0.055, hip + 0.66), (0.0, hip + 0.66)], skin, segments=12),
        lathe('face', [(0.0, head_z - 0.11), (0.07, head_z - 0.1), (0.1, head_z - 0.03), (0.1, head_z + 0.05),
                       (0.07, head_z + 0.1), (0.0, head_z + 0.11)], skin, segments=20),
        lathe('beard', [(0.0, head_z - 0.17), (0.06, head_z - 0.15), (0.095, head_z - 0.06), (0.0, head_z - 0.06)],
              beard, segments=16),
        lathe('turban', [(0.0, head_z + 0.02), (0.112, head_z + 0.0), (0.125, head_z + 0.07), (0.12, head_z + 0.14),
                         (0.08, head_z + 0.19), (0.0, head_z + 0.2)], turban, segments=20),
    ], (0, 0, hip + 0.6), parent=torso)
    export_rig('trucker.glb')


def truck():
    """Indian highway truck. Faces -Y in Blender (+Z in the game).
    Materials named body, crown, tailboard and sideart are painted/recoloured in the game."""
    from common import decal
    body = material('body', '#d35400', roughness=0.45, metallic=0.2)
    crown = material('crown', '#f1c40f', roughness=0.4, metallic=0.3)
    chassis = material('chassis', '#222222', roughness=0.8)
    tyre = material('tyre', '#1a1a1a', roughness=0.9)
    rim = material('rim', '#b0b0b0', roughness=0.4, metallic=0.9)
    glass = material('glass_dark', '#1c2a33', roughness=0.1, metallic=0.5)
    lamp = material('headlamp', '#fff6d0', roughness=0.2, emission='#fff6d0', strength=3.0)
    wood = material('wood_planks', '#8a5a2b', roughness=0.85)
    tarp = material('tarp', '#2c4f7c', roughness=0.95)
    bumper = material('bumper', '#e6b800', roughness=0.5)
    tail = material('tailboard', '#ffffff', roughness=0.6)
    side = material('sideart', '#fefefe', roughness=0.62)  # must differ from tailboard or the optimiser merges them

    box('chassis', (2.1, 7.0, 0.3), (0, 0, 0.75), chassis)
    for y in (-2.75, 1.55, 2.75):
        for x in (-1.08, 1.08):
            cylinder(f'tyre{x}{y}', 0.5, 0.32, (x, y, 0.5), tyre, segments=20, rotation=(0, math.pi / 2, 0))
            cylinder(f'rim{x}{y}', 0.26, 0.34, (x, y, 0.5), rim, segments=12, rotation=(0, math.pi / 2, 0))
    # cab
    box('cab', (2.3, 1.75, 1.6), (0, -2.75, 1.75), body, bevel=0.1)
    box('windscreen', (1.95, 0.06, 0.7), (0, -3.63, 2.1), glass)
    for x in (-1.16, 1.16):
        box(f'sidewindow{x}', (0.04, 0.9, 0.55), (x, -2.8, 2.15), glass)
    box('crown', (2.35, 0.55, 0.38), (0, -3.25, 2.75), crown, bevel=0.06)
    box('grille', (1.4, 0.06, 0.5), (0, -3.64, 1.3), chassis)
    box('bumper', (2.45, 0.28, 0.32), (0, -3.72, 0.82), bumper, bevel=0.03)
    for x in (-0.85, 0.85):
        cylinder(f'lamp{x}', 0.13, 0.08, (x, -3.66, 1.3), lamp, segments=16, rotation=(math.pi / 2, 0, 0))
    # cargo body with wooden sides and a tied tarpaulin
    box('bed', (2.4, 5.1, 0.12), (0, 1.1, 0.96), wood)
    box('side_l', (0.08, 5.1, 1.5), (-1.18, 1.1, 1.75), wood)
    box('side_r', (0.08, 5.1, 1.5), (1.18, 1.1, 1.75), wood)
    box('front_wall', (2.4, 0.08, 1.9), (0, -1.42, 1.95), wood)
    box('tail_wall', (2.4, 0.08, 1.5), (0, 3.62, 1.75), wood)
    # load piled above the sides under a tied tarpaulin
    box('tarp_load', (2.25, 4.9, 0.5), (0, 1.15, 2.72), tarp, bevel=0.15)
    box('tarp_ridge', (1.5, 4.7, 0.35), (0, 1.15, 3.05), tarp, bevel=0.12)
    for y in (-0.6, 0.6, 1.8, 3.0):
        box(f'rope{y}', (2.3, 0.04, 0.04), (0, y, 3.0), material('rope_tie', '#d8c38a', roughness=1.0))
    # painted art panels (textures are drawn in the game)
    decal('tailboard', 2.3, 1.4, (0, 3.67, 1.75), (0, 0, math.pi), tail)
    decal('sideart_l', 4.9, 1.3, (-1.23, 1.1, 1.75), (0, 0, -math.pi / 2), side)
    decal('sideart_r', 4.9, 1.3, (1.23, 1.1, 1.75), (0, 0, math.pi / 2), side)
    export('truck.glb')


PROPS = {f.__name__: f for f in (tandoor, patila, chai_glass, thali, gas_stove, gas_cylinder, milk_can, charpai,
                                  paraat, handi, chulha, trucker, truck)}

if __name__ == '__main__':
    names = sys.argv[1:] or list(PROPS)
    for name in names:
        reset()
        PROPS[name]()

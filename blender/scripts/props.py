"""Builds the kitchen and seating props and exports each to public/models/<name>.glb.

    python3 blender/scripts/props.py            # all props
    python3 blender/scripts/props.py tandoor    # one prop
"""
import math
import sys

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


PROPS = {f.__name__: f for f in (tandoor, patila, chai_glass, thali, gas_stove, gas_cylinder, milk_can, charpai)}

if __name__ == '__main__':
    names = sys.argv[1:] or list(PROPS)
    for name in names:
        reset()
        PROPS[name]()

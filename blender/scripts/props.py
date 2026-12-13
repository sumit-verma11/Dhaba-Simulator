"""Builds the kitchen and seating props and exports each to public/models/<name>.glb.

    python3 blender/scripts/props.py            # all props
    python3 blender/scripts/props.py tandoor    # one prop
"""
import math
import sys

import bpy

from common import box, cylinder, export, lathe, material, reset, torus
from people import person
from monsoon import MONSOON
from dhaba import DHABA
from kitchen import KITCHEN
from fp import FP
from terrain import TERRAIN
from vehicles import VEHICLES
from scenery import SCENERY
from utensils import UTENSILS  # detailed rebuilds; they replace the builders of the same names above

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
    person('trucker.glb', 'trucker')


def person_man():
    person('person_man.glb', 'man')


def person_woman():
    person('person_woman.glb', 'woman')


def person_student():
    person('person_student.glb', 'student')


def person_kid():
    person('person_kid.glb', 'kid')


def person_chotu():
    person('person_chotu.glb', 'chotu')


def tawa():
    """Single-burner stove with a heavy iron tawa on it."""
    iron = material('iron', **IRON)
    steel = material('steel', **STEEL)
    flame = material('flame', '#3d7bff', roughness=1.0, emission='#4a8cff', strength=4.0)
    box('stove', (0.38, 0.38, 0.09), (0, 0, 0.045), steel, bevel=0.01)
    cylinder('burner', 0.06, 0.03, (0, 0, 0.1), iron)
    torus('ring', 0.07, 0.006, (0, 0, 0.115), flame, segments=24)
    for k in range(3):
        a = math.tau * k / 3
        box(f'leg{k}', (0.05, 0.012, 0.05), (math.cos(a) * 0.12, math.sin(a) * 0.12, 0.13), iron)
    lathe('tawa', [(0.0, 0.155), (0.2, 0.162), (0.215, 0.172), (0.205, 0.175), (0.19, 0.168), (0.0, 0.162)], iron, segments=40)
    box('handle', (0.08, 0.03, 0.012), (0.25, 0, 0.17), iron)
    export('tawa.glb')


def chakla():
    """Round wooden rolling board (chakla) on three stubby legs, with a belan (rolling pin)."""
    wood = material('wood', '#b07a45', roughness=0.7)
    dark = material('wood_dark', '#6d4426', roughness=0.8)
    cylinder('board', 0.17, 0.03, (0, 0, 0.055), wood, segments=32)
    for k in range(3):
        a = math.tau * k / 3
        cylinder(f'foot{k}', 0.025, 0.04, (math.cos(a) * 0.1, math.sin(a) * 0.1, 0.02), dark, segments=10)
    cylinder('belan', 0.018, 0.3, (0.0, -0.02, 0.09), wood, segments=14, rotation=(0, math.pi / 2, 0.3))
    for x in (-0.17, 0.17):
        cylinder(f'grip{x}', 0.012, 0.06, (x * math.cos(0.3), -0.02 + x * math.sin(0.3), 0.09), dark, segments=10,
                 rotation=(0, math.pi / 2, 0.3))
    export('chakla.glb')


def matka():
    """Clay matka for churning lassi, on a coil-rope ring, with a wooden madhani standing in it."""
    clay = material('clay', '#b5653f', roughness=0.95)
    paint = material('paint', '#f3e9d2', roughness=0.9)
    wood = material('wood', '#8a5a2b', roughness=0.8)
    rope = material('rope', **ROPE)
    torus('stand', 0.16, 0.035, (0, 0, 0.035), rope, segments=24)
    lathe('pot', [(0.0, 0.03), (0.12, 0.04), (0.24, 0.2), (0.25, 0.3), (0.2, 0.45), (0.13, 0.52), (0.14, 0.56),
                  (0.12, 0.57), (0.11, 0.52), (0.0, 0.5)], clay, segments=32)
    torus('band', 0.245, 0.008, (0, 0, 0.3), paint, segments=32)
    cylinder('madhani', 0.014, 0.75, (0.0, 0.0, 0.55), wood, segments=10)
    box('madhani_blade', (0.1, 0.02, 0.06), (0.0, 0.0, 0.2), wood)
    export('matka.glb')


def car():
    """Small hatchback. Faces -Y in Blender (+Z in the game). Material 'body' is recoloured."""
    body = material('body', '#c62828', roughness=0.35, metallic=0.4)
    glass = material('glass_dark', '#1c2a33', roughness=0.1, metallic=0.5)
    tyre = material('tyre', '#1a1a1a', roughness=0.9)
    rim = material('rim', '#b0b0b0', roughness=0.4, metallic=0.9)
    lamp = material('headlamp', '#fff6d0', roughness=0.2, emission='#fff6d0', strength=2.0)
    tail = material('taillamp', '#b71c1c', roughness=0.3, emission='#ff1a1a', strength=0.8)
    trim = material('trim', '#2b2b2b', roughness=0.7)
    box('lower', (1.65, 3.7, 0.6), (0, 0, 0.6), body, bevel=0.12)
    box('cabin', (1.5, 2.1, 0.62), (0, 0.25, 1.15), body, bevel=0.14)
    box('windscreen', (1.36, 0.05, 0.5), (0, -0.85, 1.17), glass)
    box('rear_glass', (1.3, 0.05, 0.42), (0, 1.32, 1.17), glass)
    for x in (-0.76, 0.76):
        box(f'side_glass{x}', (0.04, 1.7, 0.42), (x, 0.25, 1.2), glass)
        box(f'mirror{x}', (0.12, 0.06, 0.08), (x * 1.08, -0.7, 1.02), trim)
    for y in (-1.15, 1.2):
        for x in (-0.78, 0.78):
            cylinder(f'tyre{x}{y}', 0.32, 0.22, (x, y, 0.32), tyre, segments=18, rotation=(0, math.pi / 2, 0))
            cylinder(f'rim{x}{y}', 0.18, 0.24, (x, y, 0.32), rim, segments=10, rotation=(0, math.pi / 2, 0))
    for x in (-0.55, 0.55):
        box(f'lamp{x}', (0.32, 0.04, 0.14), (x, -1.86, 0.72), lamp)
        box(f'tail{x}', (0.26, 0.04, 0.12), (x, 1.86, 0.75), tail)
    box('bumper_f', (1.6, 0.12, 0.16), (0, -1.86, 0.42), trim, bevel=0.03)
    box('bumper_r', (1.6, 0.12, 0.16), (0, 1.86, 0.42), trim, bevel=0.03)
    box('plate', (0.45, 0.02, 0.12), (0, -1.93, 0.45), material('plate', '#fdfdf5', roughness=0.6))
    export('car.glb')


def motorbike():
    """Commuter motorbike. Faces -Y in Blender (+Z in the game). Material 'body' is recoloured."""
    body = material('body', '#1565c0', roughness=0.35, metallic=0.4)
    tyre = material('tyre', '#1a1a1a', roughness=0.9)
    chrome = material('chrome', '#d0d3d6', roughness=0.2, metallic=1.0)
    seat = material('seat', '#222222', roughness=0.8)
    lamp = material('headlamp', '#fff6d0', roughness=0.2, emission='#fff6d0', strength=2.0)
    for y in (-0.68, 0.68):
        wheel = torus(f'tyre{y}', 0.3, 0.07, (0, y, 0.32), tyre, segments=24)
        wheel.rotation_euler = (0, math.pi / 2, 0)
        cylinder(f'hub{y}', 0.07, 0.1, (0, y, 0.32), chrome, segments=12, rotation=(0, math.pi / 2, 0))
    box('tank', (0.28, 0.5, 0.22), (0, -0.12, 0.82), body, bevel=0.08)
    box('frame', (0.12, 1.1, 0.1), (0, 0.0, 0.55), seat)
    box('seat', (0.26, 0.6, 0.1), (0, 0.38, 0.86), seat, bevel=0.04)
    box('engine', (0.24, 0.35, 0.25), (0, -0.05, 0.5), chrome, bevel=0.04)
    box('exhaust', (0.07, 0.7, 0.07), (0.17, 0.35, 0.4), chrome, bevel=0.02)
    cylinder('fork', 0.025, 0.65, (0, -0.6, 0.62), chrome, rotation=(0.35, 0, 0))
    cylinder('handlebar', 0.02, 0.7, (0, -0.48, 1.0), chrome, rotation=(0, math.pi / 2, 0))
    cylinder('headlight', 0.09, 0.08, (0, -0.62, 0.9), lamp, segments=16, rotation=(math.pi / 2, 0, 0))
    box('mudguard', (0.16, 0.4, 0.04), (0, 0.72, 0.66), body, bevel=0.02)
    box('carrier', (0.3, 0.3, 0.03), (0, 0.78, 0.9), chrome)
    export('motorbike.glb')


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
                                  paraat, handi, chulha, trucker, truck, person_man, person_woman, person_student,
                                  person_kid, person_chotu, tawa, chakla, matka, car, motorbike, *MONSOON, *DHABA, *KITCHEN, *FP, *TERRAIN, *UTENSILS, *VEHICLES, *SCENERY)}

if __name__ == '__main__':
    names = sys.argv[1:] or list(PROPS)
    for name in names:
        reset()
        PROPS[name]()

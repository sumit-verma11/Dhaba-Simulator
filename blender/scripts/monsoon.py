"""Chapter 3 props: the generator, fridge, diesel cans, bamboo ladder, a bent tin sheet, and the
non-veg station (curry handi, egg tray, mixing bowl, chicken tray, chopped pyaaz-mirch).

    python3 blender/scripts/props.py generator fridge ...
"""
import math

import bmesh
import bpy

from common import _link, box, cylinder, export, lathe, material, torus

STEEL = dict(color='#cfd3d6', roughness=0.22, metallic=1.0)
IRON = dict(color='#3b3632', roughness=0.7, metallic=0.8)
RUBBER = dict(color='#1b1b1b', roughness=0.9)


def generator():
    """A 5 kVA open-frame diesel genset: tube cage, engine with fins, fuel tank, muffler, panel."""
    frame = material('gen_frame', '#2b2f33', roughness=0.5, metallic=0.7)
    yellow = material('gen_yellow', '#e3a51a', roughness=0.45, metallic=0.2)
    engine = material('gen_engine', '#4a4f55', roughness=0.55, metallic=0.6)
    black = material('gen_black', **RUBBER)
    chrome = material('gen_chrome', '#d8dadc', roughness=0.15, metallic=1.0)
    red = material('gen_red', '#c0261d', roughness=0.4)
    panel = material('gen_panel', '#1e2226', roughness=0.4)
    dial = material('gen_dial', '#f2f0e6', roughness=0.3)
    L, W, H = 0.78, 0.56, 0.6
    # tube cage: four uprights, top and bottom rails, rounded corners via short cylinders
    for x in (-L / 2, L / 2):
        for y in (-W / 2, W / 2):
            cylinder(f'up{x}{y}', 0.018, H, (x, y, H / 2), frame, segments=12)
            cylinder(f'foot{x}{y}', 0.035, 0.03, (x, y, 0.015), black, segments=12)
    for z in (0.04, H):
        for y in (-W / 2, W / 2):
            cylinder(f'rail_x{z}{y}', 0.018, L, (0, y, z), frame, segments=12, rotation=(0, math.pi / 2, 0))
        for x in (-L / 2, L / 2):
            cylinder(f'rail_y{z}{x}', 0.018, W, (x, 0, z), frame, segments=12, rotation=(math.pi / 2, 0, 0))
    # base plate and the yellow alternator drum
    box('base', (L - 0.04, W - 0.08, 0.03), (0, 0, 0.06), frame)
    cylinder('alternator', 0.15, 0.3, (0.17, 0, 0.25), yellow, segments=28, rotation=(0, math.pi / 2, 0))
    for i in range(10):  # cooling slots
        a = math.tau * i / 10
        box(f'slot{i}', (0.02, 0.012, 0.05), (0.33, math.cos(a) * 0.1, 0.25 + math.sin(a) * 0.1), black)
    # engine block with cooling fins and a recoil starter with the pull handle
    box('engine', (0.26, 0.3, 0.26), (-0.14, 0, 0.22), engine, bevel=0.02)
    for i in range(7):
        box(f'fin{i}', (0.27, 0.32, 0.008), (-0.14, 0, 0.36 + i * 0.016), engine)
    cylinder('recoil', 0.09, 0.05, (-0.29, 0, 0.24), yellow, segments=24, rotation=(0, math.pi / 2, 0))
    cylinder('pull_rope', 0.004, 0.06, (-0.33, 0, 0.24), black, segments=6, rotation=(0, math.pi / 2, 0))
    box('pull_handle', (0.025, 0.09, 0.025), (-0.37, 0, 0.24), black, bevel=0.008)
    # fuel tank on top with a filler cap and a fuel gauge
    box('tank', (0.5, 0.36, 0.13), (0, 0, H + 0.075), yellow, bevel=0.035)
    cylinder('cap', 0.035, 0.03, (-0.12, 0.06, H + 0.155), chrome, segments=16)
    cylinder('gauge', 0.022, 0.01, (0.12, 0.06, H + 0.145), dial, segments=16)
    # muffler and exhaust pipe
    cylinder('muffler', 0.055, 0.2, (-0.1, -0.2, 0.47), chrome, segments=16, rotation=(0, math.pi / 2, 0))
    cylinder('exhaust', 0.015, 0.06, (0.02, -0.2, 0.47), black, segments=8, rotation=(0, math.pi / 2, 0))
    # control panel: two dials, a switch, two sockets
    box('panel', (0.2, 0.012, 0.14), (0.17, -W / 2 + 0.03, 0.47), panel)
    # 'running' indicator: a green lens in a chrome bezel (its glow is switched by the game)
    lamp = material('gen_lamp', '#2f6a22', roughness=0.2, emission='#55ff33', strength=0.0)
    cylinder('lamp_bezel', 0.013, 0.006, (0.25, -W / 2 + 0.022, 0.43), chrome, segments=16, rotation=(math.pi / 2, 0, 0))
    lathe('lamp_lens', [(0.0, 0.0), (0.009, 0.0), (0.008, 0.004), (0.0, 0.007)], lamp, segments=16)
    bpy.context.scene.objects['lamp_lens'].rotation_euler = (math.pi / 2, 0, 0)
    bpy.context.scene.objects['lamp_lens'].location = (0.25, -W / 2 + 0.019, 0.43)
    for i, x in enumerate((0.12, 0.2)):
        cylinder(f'dial{i}', 0.022, 0.006, (x, -W / 2 + 0.022, 0.5), dial, segments=16, rotation=(math.pi / 2, 0, 0))
    box('switch', (0.02, 0.01, 0.03), (0.25, -W / 2 + 0.02, 0.5), red)
    for i, x in enumerate((0.13, 0.21)):
        cylinder(f'socket{i}', 0.018, 0.008, (x, -W / 2 + 0.022, 0.44), black, segments=12, rotation=(math.pi / 2, 0, 0))
    export('generator.glb')


def fridge():
    """A tall single-door commercial fridge with a glass door: shelves of milk, dahi and eggs inside."""
    white = material('fridge_white', '#eef0ee', roughness=0.35)
    inner = material('fridge_inner', '#dfe7ea', roughness=0.4)
    glass = material('fridge_glass', '#cfe6ef', roughness=0.05, alpha=0.25)
    trim = material('fridge_trim', '#9aa2a8', roughness=0.3, metallic=0.8)
    black = material('fridge_black', **RUBBER)
    milk = material('fridge_milk', '#f7f7f2', roughness=0.5)
    pouch = material('fridge_pouch', '#2f7ad1', roughness=0.4)
    dahi = material('fridge_dahi', '#c94a2a', roughness=0.5)
    egg = material('fridge_egg', '#f1e2c4', roughness=0.6)
    canopy = material('fridge_canopy', '#c62828', roughness=0.4, emission='#ff4040', strength=0.6)
    W, D, H = 0.66, 0.62, 1.85
    # cabinet as five slabs so the inside is open behind the glass
    box('back', (W, 0.03, H), (0, D / 2 - 0.015, H / 2 + 0.08), white)
    box('left', (0.03, D, H), (-W / 2 + 0.015, 0, H / 2 + 0.08), white)
    box('right', (0.03, D, H), (W / 2 - 0.015, 0, H / 2 + 0.08), white)
    box('top', (W, D, 0.06), (0, 0, H + 0.05), white)
    box('bottom', (W, D, 0.08), (0, 0, 0.12), white)
    box('liner', (W - 0.07, 0.01, H - 0.2), (0, D / 2 - 0.04, H / 2 + 0.08), inner)
    # lit canopy header and the compressor grille at the foot
    box('canopy', (W, 0.05, 0.16), (0, -D / 2 - 0.02, H + 0.0), canopy)
    box('kick', (W - 0.04, 0.02, 0.08), (0, -D / 2 + 0.01, 0.04), black)
    for i in range(6):
        box(f'grille{i}', (W - 0.1, 0.012, 0.008), (0, -D / 2, 0.02 + i * 0.012), trim)
    # glass door in a frame, with a long bar handle
    box('door_glass', (W - 0.06, 0.012, H - 0.22), (0, -D / 2 + 0.01, H / 2 + 0.08), glass)
    for z in (0.2, H - 0.04):
        box(f'door_rail{z}', (W - 0.02, 0.03, 0.05), (0, -D / 2 + 0.01, z), trim)
    for x in (-W / 2 + 0.02, W / 2 - 0.02):
        box(f'door_stile{x}', (0.04, 0.03, H - 0.16), (x, -D / 2 + 0.01, H / 2 + 0.1), trim)
    cylinder('handle', 0.012, 0.9, (W / 2 - 0.07, -D / 2 - 0.035, H / 2 + 0.15), trim, segments=10)
    for z in (H / 2 - 0.29, H / 2 + 0.59):
        box(f'handle_post{z}', (0.015, 0.03, 0.015), (W / 2 - 0.07, -D / 2 - 0.015, z), trim)
    # four wire shelves with stock
    for i, z in enumerate((0.45, 0.8, 1.15, 1.5)):
        for k in range(9):
            cylinder(f'wire{i}{k}', 0.003, D - 0.08, (-W / 2 + 0.06 + k * (W - 0.12) / 8, 0, z), trim, segments=4, rotation=(math.pi / 2, 0, 0))
        box(f'shelf_edge{i}', (W - 0.06, 0.008, 0.008), (0, -D / 2 + 0.06, z), trim)
    # milk pouches (top shelf), dahi tubs, egg trays, bottled water at the bottom
    for k in range(5):
        box(f'pouch{k}', (0.09, 0.05, 0.14), (-0.22 + k * 0.11, 0.05, 1.58), pouch, bevel=0.015)
        box(f'pouch_w{k}', (0.091, 0.051, 0.05), (-0.22 + k * 0.11, 0.05, 1.56), milk, bevel=0.01)
    for k in range(4):
        cylinder(f'dahi{k}', 0.055, 0.08, (-0.2 + k * 0.13, 0.04, 1.2), dahi, segments=16)
        cylinder(f'dahi_lid{k}', 0.057, 0.01, (-0.2 + k * 0.13, 0.04, 1.245), milk, segments=16)
    for t in range(2):
        box(f'eggtray{t}', (0.26, 0.2, 0.02), (-0.14 + t * 0.29, 0.02, 0.82), egg)
        for i in range(4):
            for j in range(3):
                e = lathe(f'egg{t}{i}{j}', [(0.0, 0.0), (0.018, 0.006), (0.021, 0.025), (0.016, 0.04), (0.0, 0.046)], egg, segments=10)
                e.location = (-0.24 + t * 0.29 + i * 0.065, -0.05 + j * 0.065, 0.83)
    for k in range(5):
        lathe(f'bottle{k}', [(0.0, 0.0), (0.035, 0.0), (0.035, 0.2), (0.02, 0.24), (0.012, 0.27), (0.0, 0.27)], glass, segments=12).location = (-0.24 + k * 0.12, 0.0, 0.47)
    export('fridge.glb')


def jerrycan():
    """A 20 L green diesel jerrycan with the triple handle and spout cap."""
    green = material('can_green', '#3f6b2a', roughness=0.45, metallic=0.4)
    dark = material('can_dark', '#26401a', roughness=0.5, metallic=0.4)
    box('body', (0.17, 0.35, 0.47), (0, 0, 0.25), green, bevel=0.03)
    # embossed X pattern on the sides
    for side in (-1, 1):
        for a in (1, -1):
            b = box(f'x{side}{a}', (0.008, 0.4, 0.035), (side * 0.087, 0, 0.24), dark)
            b.rotation_euler = (a * 0.85, 0, 0)
    for i, y in enumerate((-0.1, 0, 0.1)):  # three handle bars
        box(f'handle{i}', (0.03, 0.03, 0.06), (0, y, 0.52), green, bevel=0.008)
    box('handle_bar', (0.03, 0.26, 0.025), (0, 0, 0.555), green, bevel=0.008)
    cylinder('spout', 0.028, 0.05, (0, -0.15, 0.51), dark, segments=14)
    export('jerrycan.glb')


def ladder():
    """A bamboo ladder lashed with rope, for climbing up to the roof (2.9 m)."""
    bamboo = material('bamboo', '#c2a160', roughness=0.7)
    node = material('bamboo_node', '#8f7440', roughness=0.8)
    rope = material('lashing', '#cdb07a', roughness=1.0)
    L = 3.0
    for x in (-0.22, 0.22):
        cylinder(f'rail{x}', 0.03, L, (x, 0, L / 2), bamboo, segments=10)
        for k in range(7):  # bamboo nodes
            cylinder(f'node{x}{k}', 0.033, 0.02, (x, 0, 0.25 + k * 0.42), node, segments=10)
    for k in range(9):
        z = 0.3 + k * 0.32
        cylinder(f'rung{k}', 0.018, 0.5, (0, 0, z), bamboo, segments=8, rotation=(0, math.pi / 2, 0))
        for x in (-0.22, 0.22):
            torus(f'lash{k}{x}', 0.034, 0.008, (x, 0, z), rope, segments=12)
    export('ladder.glb')


def tin_sheet():
    """One corrugated tin sheet, bent where the storm wrenched it off its nails."""
    tin = material('tin_rusty', '#9a8f80', roughness=0.6, metallic=0.7)
    mesh = bpy.data.meshes.new('sheet')
    bm = bmesh.new()
    nx, ny = 28, 14
    Wd, Ln = 1.0, 2.0
    grid = []
    for j in range(ny + 1):
        row = []
        for i in range(nx + 1):
            x = -Wd / 2 + Wd * i / nx
            y = Ln * j / ny
            z = 0.018 * math.sin(i / nx * math.tau * 8)  # corrugations
            # the free end curls up and twists
            t = max(0.0, (y - 0.9) / (Ln - 0.9))
            z += 0.55 * t * t + 0.15 * t * x
            row.append(bm.verts.new((x, y, z)))
        grid.append(row)
    for j in range(ny):
        for i in range(nx):
            bm.faces.new((grid[j][i], grid[j][i + 1], grid[j + 1][i + 1], grid[j + 1][i]))
    bm.to_mesh(mesh)
    bm.free()
    obj = _link(bpy.data.objects.new('sheet', mesh))
    obj.data.materials.append(tin)
    mod = obj.modifiers.new('solid', 'SOLIDIFY')
    mod.thickness = 0.004
    export('tin_sheet.glb')


def curry_handi():
    """A heavy-bottomed steel-and-copper handi for curry (the curry itself is drawn in the game)."""
    copper = material('copper', '#b8673a', roughness=0.35, metallic=1.0)
    steel = material('steel', **STEEL)
    lathe('pot', [(0.0, 0.0), (0.13, 0.0), (0.21, 0.04), (0.24, 0.12), (0.23, 0.2), (0.2, 0.25),
                  (0.21, 0.27), (0.195, 0.27), (0.185, 0.25), (0.0, 0.24)], copper, segments=36)
    torus('rim', 0.2, 0.012, (0, 0, 0.265), steel, segments=36)
    for side in (-1, 1):  # ring handles
        torus(f'handle{side}', 0.035, 0.008, (side * 0.245, 0, 0.21), steel, segments=16)
    export('curry_handi.glb')


def egg_tray():
    """A pulp egg tray (5 x 6) of brown eggs."""
    pulp = material('pulp', '#b9a68a', roughness=1.0)
    egg = material('egg_shell', '#e8c99e', roughness=0.6)
    box('tray', (0.3, 0.3, 0.025), (0, 0, 0.0125), pulp)
    for i in range(6):
        for j in range(5):
            x, y = -0.125 + i * 0.05, -0.1 + j * 0.05
            box(f'cup{i}{j}', (0.044, 0.044, 0.01), (x, y, 0.03), pulp)
            e = lathe(f'egg{i}{j}', [(0.0, 0.0), (0.017, 0.005), (0.021, 0.024), (0.016, 0.042), (0.0, 0.048)], egg, segments=10)
            e.location = (x, y, 0.025)
    export('egg_tray.glb')


def mixing_bowl():
    steel = material('steel', **STEEL)
    lathe('bowl', [(0.0, 0.0), (0.05, 0.0), (0.09, 0.03), (0.11, 0.07), (0.115, 0.075), (0.108, 0.075),
                   (0.1, 0.066), (0.08, 0.03), (0.045, 0.008), (0.0, 0.008)], steel, segments=32)
    box('fork', (0.012, 0.16, 0.006), (0.07, 0.04, 0.095), steel).rotation_euler = (0.3, 0, 0.5)
    export('mixing_bowl.glb')


def chicken_tray():
    """A steel tray of raw chicken pieces with a cleaver beside it."""
    steel = material('steel', **STEEL)
    meat = material('raw_chicken', '#e8a69a', roughness=0.45)
    skin = material('chicken_skin', '#f2cdb7', roughness=0.5)
    box('tray', (0.36, 0.26, 0.02), (0, 0, 0.01), steel, bevel=0.01)
    for side, w in (((0, 0.125), (0.36, 0.01)), ((0, -0.125), (0.36, 0.01))):
        box(f'lip{side}', (w[0], w[1], 0.03), (side[0], side[1], 0.025), steel)
    import random
    rnd = random.Random(4)
    for k in range(9):
        x, y = -0.13 + (k % 3) * 0.12 + rnd.uniform(-0.02, 0.02), -0.07 + (k // 3) * 0.07
        e = lathe(f'piece{k}', [(0.0, 0.0), (0.035, 0.004), (0.04, 0.02), (0.03, 0.035), (0.0, 0.04)], meat if k % 2 else skin, segments=10)
        e.location = (x, y, 0.02)
        e.scale = (1.3, 0.9, 0.8)
        e.rotation_euler = (0, 0, rnd.uniform(0, math.pi))
    box('cleaver', (0.16, 0.07, 0.006), (0.27, 0.0, 0.006), steel)
    box('cleaver_grip', (0.1, 0.025, 0.02), (0.39, 0.0, 0.01), material('grip', '#3a2416', roughness=0.7))
    export('chicken_tray.glb')


def pyaaz_plate():
    """A small steel plate piled with chopped onion and green chilli."""
    steel = material('steel', **STEEL)
    onion = material('onion', '#e9d2e0', roughness=0.5)
    chilli = material('chilli', '#3f8f2a', roughness=0.5)
    lathe('plate', [(0.0, 0.0), (0.1, 0.0), (0.12, 0.012), (0.125, 0.015), (0.115, 0.015), (0.0, 0.006)], steel, segments=32)
    import random
    rnd = random.Random(9)
    for k in range(40):
        r, a = rnd.uniform(0, 0.07), rnd.uniform(0, math.tau)
        b = box(f'bit{k}', (0.012, 0.012, 0.008), (math.cos(a) * r, math.sin(a) * r, 0.012 + rnd.uniform(0, 0.015) * (1 - r / 0.07)), onion if k % 4 else chilli)
        b.rotation_euler = (rnd.uniform(0, 1), rnd.uniform(0, 1), rnd.uniform(0, 3))
    export('pyaaz_plate.glb')


MONSOON = [generator, fridge, jerrycan, ladder, tin_sheet, curry_handi, egg_tray, mixing_bowl, chicken_tray, pyaaz_plate]

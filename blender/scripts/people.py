"""Stylised people for Highway Dhaba, built with bpy.

Every person shares one jointed rig the game animates:
    hips -> thigh_L/R -> shin_L/R
    hips -> torso -> upper_arm_L/R -> forearm_L/R
                  -> head -> lid_L/R, brow_L/R, mouth   (face parts for blinking and expressions)
Standing rest pose, facing -Y in Blender (+Z in the game). 'L' is the person's left (+X here).

Detail is in the geometry: rounded tapered limbs, hands with fingers and a thumb, shoes or
chappals, ears, a nose, eyes with irises and eyelids, brows, lips, collars, plackets, buttons,
cuffs and hems. Optional parts are separate objects named 'var_<name>' that the game shows or
hides per customer (hair styles, turban, cap, beard, moustache, glasses, belly, waistcoat, watch,
earrings, phone...), so one model gives many different-looking people.

Recolourable materials (by name): skin, hair, kurta (the top), pajama (the legs), turban
(headwear, dupatta, gamchha, cap), trim (collar, placket, cuffs, embroidery).
"""
import math

import bpy

from common import box, cylinder, export_rig, lathe, make_part, material, torus

HIP, KNEE, ANKLE = 0.92, 0.5, 0.08
SHOULDER_Z, SHOULDER_X = 1.45, 0.215
ELBOW_Z, WRIST_Z = 1.19, 0.95
NECK_Z = HIP + 0.6
HEAD_Z = HIP + 0.72  # centre of the face


# ---------- shape helpers ----------

def ball(name, r, loc, mat, scale=(1, 1, 1), segments=16):
    rings = 10
    prof = [(r * math.sin(math.pi * i / rings), -r * math.cos(math.pi * i / rings)) for i in range(rings + 1)]
    o = lathe(name, prof, mat, segments=segments)
    o.location = loc
    o.scale = scale
    return o


def limb(name, x, y, z0, r0, z1, r1, mat, segments=14):
    """A tapered limb from z0 (radius r0) up to z1 (radius r1), with rounded ends."""
    k0, k1 = r0 * 0.55, r1 * 0.55
    prof = [(0.0, z0), (r0 * 0.75, z0 + k0 * 0.25), (r0, z0 + k0), (r1, z1 - k1), (r1 * 0.75, z1 - k1 * 0.25), (0.0, z1)]
    o = lathe(name, prof, mat, segments=segments)
    o.location = (x, y, 0)
    return o


def shell(name, outer, mat, thickness=0.008, segments=24):
    """A garment piece with thickness: the outer profile, back up the inside, so it is visible from any side."""
    inner = [(max(0.0, r - thickness), z) for r, z in reversed(outer)]
    return lathe(name, outer + inner, mat, segments=segments)


def parent(objs, to):
    for o in objs:
        o.parent = to
        o.matrix_parent_inverse = to.matrix_world.inverted()
    return objs


def variant(name, objs, to):
    """An optional part the game can show or hide: joined into one object named var_<name>."""
    part = make_part(f'var_{name}', objs, to.matrix_world.translation[:], parent=to)
    return part


def flatten(o, sy):
    """Squash an object front-to-back (bodies are not round) and bake it in."""
    o.scale = (o.scale[0], o.scale[1] * sy, o.scale[2])
    bpy.ops.object.select_all(action='DESELECT')
    o.select_set(True)
    bpy.context.view_layer.objects.active = o
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    bpy.ops.object.select_all(action='DESELECT')
    return o


# ---------- the builder ----------

STYLES = {
    # top: garment cut; legs: trousers cut; feet: footwear; sleeves: long/short/none
    'trucker': dict(top='kurta', legs='pajama', feet='jutti', sleeves='long', top_c='#3d6fb6', legs_c='#e9e4d8', head_c='#e67e22', skin='#9c6a45'),
    'man': dict(top='shirt', legs='trousers', feet='shoes', sleeves='long', top_c='#e8e2d0', legs_c='#3b3f4a', head_c='#e67e22', skin='#9c6a45'),
    'woman': dict(top='kameez', legs='salwar', feet='chappal', sleeves='long', top_c='#c2185b', legs_c='#f3e5f5', head_c='#ffb300', skin='#a87250'),
    'student': dict(top='tshirt', legs='jeans', feet='sneakers', sleeves='short', top_c='#1e88e5', legs_c='#34495e', head_c='#c62828', skin='#9c6a45'),
    'kid': dict(top='tshirt', legs='shorts', feet='sneakers', sleeves='short', top_c='#fbc02d', legs_c='#5d4037', head_c='#e53935', skin='#a5704b'),
    'chotu': dict(top='vest', legs='shorts', feet='chappal', sleeves='none', top_c='#f2efe6', legs_c='#5d6d7e', head_c='#d32f2f', skin='#8d5c3a'),
}


def person(filename, style='trucker'):
    st = STYLES[style]
    skin = material('skin', st['skin'], roughness=0.65)
    top = material('kurta', st['top_c'], roughness=0.85)
    legs = material('pajama', st['legs_c'], roughness=0.9)
    headwear = material('turban', st['head_c'], roughness=0.8)
    trim = material('trim', '#d9b44a' if style in ('woman',) else '#f1ece0' if style == 'trucker' else '#2b2b2b', roughness=0.6)
    hair = material('hair', '#1c1714', roughness=0.85)
    lips = material('lips', '#7a3b2e', roughness=0.55)
    eye_white = material('eye_white', '#f4f1ea', roughness=0.35)
    iris = material('iris', '#2a1a10', roughness=0.25)
    shoe = material('shoe', '#2e2620', roughness=0.7)
    sole = material('sole', '#d8d0c0', roughness=0.9)
    gold = material('gold', '#e5b80b', roughness=0.3, metallic=0.9)
    frame = material('frame', '#1a1a1a', roughness=0.4)
    denim = st['legs'] == 'jeans'

    # ----- hips and legs -----
    pelvis = [ball('pelvis', 0.155, (0, 0, HIP - 0.02), legs, scale=(0.95, 0.6, 0.75))]  # inside the top's hem, so it never pokes through
    if denim or st['legs'] == 'trousers':
        pelvis.append(flatten(torus('belt', 0.155, 0.012, (0, 0, HIP + 0.05), material('belt', '#3e2723', roughness=0.5), segments=24), 0.72))
        pelvis.append(box('buckle', (0.035, 0.008, 0.025), (0, -0.115, HIP + 0.05), material('buckle', '#b0b0b0', roughness=0.3, metallic=0.9)))
    hips = make_part('hips', pelvis, (0, 0, HIP))

    for side, sx in (('L', 0.09), ('R', -0.09)):
        loose = st['legs'] in ('salwar', 'pajama')
        thigh_r0, thigh_r1 = (0.08, 0.084) if loose else (0.06, 0.077)
        if st['legs'] == 'shorts':
            thigh = [limb(f'thighskin{side}', sx, 0, KNEE - 0.02, 0.05, HIP, 0.065, skin),
                     shell(f'shorts{side}', [(0.082, HIP + 0.02), (0.08, HIP - 0.15), (0.076, HIP - 0.24)], legs)]
            thigh[-1].location = (sx, 0, 0)
        else:
            thigh = [limb(f'thigh{side}', sx, 0, KNEE - 0.03, thigh_r0, HIP + 0.02, thigh_r1, legs)]
        tpart = make_part(f'thigh_{side}', thigh, (sx, 0, HIP), parent=hips)

        shin = []
        bare_shin = st['legs'] in ('shorts',)
        # a knee cap fills the gap when the leg bends
        shin.append(ball(f'knee{side}', 0.056 if bare_shin else thigh_r0 * 0.95, (sx, 0, KNEE), skin if bare_shin else legs))
        if bare_shin:
            shin.append(limb(f'shin{side}', sx, 0, ANKLE, 0.035, KNEE + 0.02, 0.05, skin))
        elif loose:
            shin.append(limb(f'shin{side}', sx, 0, ANKLE + 0.03, 0.06, KNEE + 0.03, 0.082, legs))
            shin.append(torus(f'cuff{side}', 0.05, 0.012, (sx, 0, ANKLE + 0.04), trim if style == 'woman' else legs, segments=16))  # gathered at the ankle
            shin.append(limb(f'ankle{side}', sx, 0, ANKLE - 0.01, 0.033, ANKLE + 0.05, 0.036, skin))
        else:
            shin.append(limb(f'shin{side}', sx, 0, ANKLE + 0.01, 0.045, KNEE + 0.03, 0.058, legs))
            if denim:
                shin.append(torus(f'hem{side}', 0.047, 0.008, (sx, 0, ANKLE + 0.03), material('denim_hem', '#2c3e50', roughness=0.9), segments=14))
        # footwear
        if st['feet'] in ('shoes', 'sneakers', 'jutti'):
            col = {'shoes': '#2e2620', 'sneakers': '#fafafa', 'jutti': '#7b4a24'}[st['feet']]
            m = material(f'shoe_{st["feet"]}', col, roughness=0.6)
            shin.append(box(f'shoe{side}', (0.085, 0.17, 0.06), (sx, -0.035, 0.035), m, bevel=0.025))
            shin.append(ball(f'toe{side}', 0.043, (sx, -0.11, 0.032), m, scale=(1, 1.1, 0.7)))
            if st['feet'] == 'sneakers':
                shin.append(box(f'sole{side}', (0.09, 0.22, 0.018), (sx, -0.05, 0.009), sole, bevel=0.006))
                shin.append(box(f'lace{side}', (0.04, 0.06, 0.006), (sx, -0.08, 0.068), material('lace', '#c62828', roughness=0.7)))
            if st['feet'] == 'jutti':
                shin.append(ball(f'curl{side}', 0.015, (sx, -0.155, 0.055), m))  # the curled-up toe of a Punjabi jutti
        else:  # chappal: sole, bare foot, strap
            shin.append(box(f'sole{side}', (0.085, 0.22, 0.014), (sx, -0.045, 0.007), material('chappal', '#5d4037', roughness=0.8), bevel=0.005))
            shin.append(ball(f'foot{side}', 0.04, (sx, -0.06, 0.03), skin, scale=(1, 2.2, 0.6)))
            shin.append(torus(f'strap{side}', 0.035, 0.007, (sx, -0.07, 0.03), material('strap', '#3e2723', roughness=0.7), segments=12))
        make_part(f'shin_{side}', shin, (sx, 0, KNEE), parent=tpart)

    # ----- torso and clothes -----
    body = [shell('chest', [(0.15, HIP - 0.06), (0.165, HIP + 0.05), (0.152, HIP + 0.18), (0.178, HIP + 0.38),
                            (0.198, HIP + 0.5), (0.16, HIP + 0.565), (0.075, HIP + 0.6), (0.0, HIP + 0.605)], top, thickness=0.006)]
    hem = {'kurta': HIP - 0.4, 'kameez': HIP - 0.48, 'shirt': HIP - 0.1, 'tshirt': HIP - 0.08, 'vest': HIP - 0.06}[st['top']]
    if hem < HIP - 0.15:
        flare = 0.25 if st['top'] == 'kameez' else 0.225
        # wide enough at the hips that the legs never poke through the sides
        body.append(shell('skirt', [(0.19, HIP + 0.02), (0.2, HIP - 0.15), (flare + 0.01, hem)], top))
        body.append(shell('hem_band', [(flare + 0.014, hem + 0.035), (flare + 0.016, hem)], trim, thickness=0.004))
    # neckline, placket and buttons
    if st['top'] in ('kurta', 'shirt', 'kameez'):
        body.append(torus('collar', 0.072, 0.012, (0, 0, HIP + 0.585), trim if st['top'] != 'shirt' else top, segments=20))
        # the torso is squashed front-to-back by 0.68 after building, so front details sit at radius / 0.68
        body.append(box('placket', (0.026, 0.012, 0.22), (0, -0.19, HIP + 0.44), trim))
        for i in range(3):
            body.append(cylinder(f'button{i}', 0.006, 0.012, (0, -0.198, HIP + 0.52 - i * 0.07), material('button', '#e8e2d0', roughness=0.4),
                                 segments=8, rotation=(math.pi / 2, 0, 0)))
    if st['top'] == 'shirt':
        for sx in (-1, 1):
            body.append(box(f'collar_point{sx}', (0.05, 0.008, 0.035), (sx * 0.035, -0.1, HIP + 0.57), top))
            body[-1].rotation_euler = (0.3, 0, sx * 0.5)
        body.append(box('pocket', (0.07, 0.012, 0.075), (0.085, -0.178, HIP + 0.43), top, bevel=0.004))
        body.append(box('pocket_flap', (0.072, 0.014, 0.012), (0.085, -0.186, HIP + 0.468), top))
    if st['top'] == 'tshirt':
        body.append(torus('neckband', 0.07, 0.01, (0, 0, HIP + 0.585), trim, segments=20))
        body.append(box('print', (0.11, 0.012, 0.07), (0, -0.182, HIP + 0.4), material('print', '#ffffff', roughness=0.8)))
    if st['top'] == 'vest':
        body.append(torus('vest_neck', 0.085, 0.008, (0, -0.02, HIP + 0.57), top, segments=20))
    if st['top'] == 'kameez':
        # embroidered yoke
        body.append(shell('yoke', [(0.2, HIP + 0.5), (0.18, HIP + 0.44)], trim, thickness=0.004))
    torso = make_part('torso', body, (0, 0, HIP), parent=hips)
    flatten(torso, 0.68)

    # optional torso parts
    if style == 'trucker':
        variant('belly', [ball('belly', 0.15, (0, -0.05, HIP + 0.12), top, scale=(1.05, 0.62, 0.9))], torso)
        wc = material('waistcoat', '#3e2a1e', roughness=0.8)
        coat = flatten(shell('waistcoat', [(0.158, HIP - 0.02), (0.158, HIP + 0.18), (0.184, HIP + 0.38), (0.2, HIP + 0.5), (0.15, HIP + 0.56)], wc,
                             thickness=0.006), 0.7)
        variant('waistcoat', [coat], torso)
    if style == 'woman':
        dup = [box('dupatta_back', (0.4, 0.025, 0.46), (0, 0.13, HIP + 0.3), headwear, bevel=0.01),
               flatten(torus('dupatta_neck', 0.125, 0.028, (0, 0, HIP + 0.57), headwear, segments=20), 0.75)]
        for sx in (-1, 1):
            dup.append(box(f'dupatta_end{sx}', (0.07, 0.02, 0.4), (sx * 0.1, -0.12, HIP + 0.32), headwear, bevel=0.008))
        variant('dupatta', dup, torso)
    if style == 'chotu':
        variant('gamchha', [box('towel', (0.1, 0.24, 0.025), (0.15, 0.0, HIP + 0.575), headwear, bevel=0.008),
                            box('towel_hang', (0.09, 0.02, 0.2), (0.15, -0.12, HIP + 0.47), headwear, bevel=0.006)], torso)
    if style == 'student':
        pack = material('backpack', '#263238', roughness=0.9)
        variant('backpack', [box('pack', (0.28, 0.14, 0.34), (0, 0.17, HIP + 0.32), pack, bevel=0.04),
                             box('strap_l', (0.04, 0.02, 0.3), (0.09, -0.11, HIP + 0.4), pack),
                             box('strap_r', (0.04, 0.02, 0.3), (-0.09, -0.11, HIP + 0.4), pack)], torso)

    # ----- arms and hands -----
    for side, ax in (('L', SHOULDER_X), ('R', -SHOULDER_X)):
        sleeve_mat = skin if st['sleeves'] == 'none' else top
        upper = [ball(f'shoulder{side}', 0.05, (ax, 0, SHOULDER_Z - 0.035), sleeve_mat)]
        if st['sleeves'] == 'short':
            upper.append(limb(f'upperskin{side}', ax, 0, ELBOW_Z - 0.02, 0.04, SHOULDER_Z - 0.02, 0.046, skin))
            upper.append(shell(f'sleeve{side}', [(0.06, SHOULDER_Z), (0.058, SHOULDER_Z - 0.14)], top))
            upper[-1].location = (ax, 0, 0)
        else:
            upper.append(limb(f'upper{side}', ax, 0, ELBOW_Z - 0.02, 0.043, SHOULDER_Z - 0.02, 0.05, sleeve_mat))
        upart = make_part(f'upper_arm_{side}', upper, (ax, 0, SHOULDER_Z), parent=torso)

        long_sleeve = st['sleeves'] == 'long'
        fore = [limb(f'fore{side}', ax, 0, WRIST_Z + 0.01, 0.033, ELBOW_Z + 0.02, 0.042, top if long_sleeve else skin),
                ball(f'elbow{side}', 0.043, (ax, 0, ELBOW_Z), top if long_sleeve else skin)]  # closes the gap when the arm bends
        if long_sleeve:
            fore.append(torus(f'cuff{side}', 0.036, 0.009, (ax, 0, WRIST_Z + 0.03), trim, segments=14))
        # hand: palm, fingers together, and a thumb toward the front
        fore.append(ball(f'palm{side}', 0.042, (ax, 0, WRIST_Z - 0.04), skin, scale=(0.5, 1.0, 1.15)))
        fore.append(box(f'fingers{side}', (0.034, 0.072, 0.07), (ax, 0, WRIST_Z - 0.1), skin, bevel=0.015))
        thumb = limb(f'thumb{side}', 0, 0, -0.045, 0.011, 0.0, 0.014, skin)
        thumb.location = (ax - math.copysign(0.012, ax), -0.035, WRIST_Z - 0.035)
        thumb.rotation_euler = (0.5, 0, 0)
        fore.append(thumb)
        fpart = make_part(f'forearm_{side}', fore, (ax, 0, ELBOW_Z), parent=upart)
        if side == 'L' and style in ('man', 'trucker'):
            variant('watch', [torus('watch_strap', 0.036, 0.008, (ax, 0, WRIST_Z + 0.04), material('strap_dark', '#2b2b2b', roughness=0.5), segments=14),
                              cylinder('watch_face', 0.016, 0.008, (ax + 0.035, 0, WRIST_Z + 0.04), material('watch_face', '#e0e0e0', roughness=0.2, metallic=0.6),
                                       segments=12, rotation=(0, math.pi / 2, 0))], fpart)
        if side == 'L' and style == 'woman':
            variant('bangles', [torus(f'bangle{i}', 0.04, 0.006, (ax, 0, WRIST_Z + 0.02 + i * 0.014), gold, segments=14) for i in range(3)], fpart)
        if side == 'R' and style == 'woman':
            variant('phone', [box('phone', (0.012, 0.075, 0.14), (ax - 0.04, -0.03, WRIST_Z - 0.07), material('phone', '#111111', roughness=0.2)),
                              box('screen', (0.002, 0.065, 0.125), (ax - 0.047, -0.03, WRIST_Z - 0.07),
                                  material('screen', '#6fb3ff', roughness=0.1, emission='#6fb3ff', strength=1.5))], fpart)

    # ----- head and face -----
    hz = HEAD_Z
    head_parts = [
        limb('neck', 0, 0.005, HIP + 0.55, 0.052, HIP + 0.68, 0.048, skin),
        lathe('skull', [(0.0, hz - 0.125), (0.04, hz - 0.122), (0.065, hz - 0.105), (0.088, hz - 0.065), (0.099, hz - 0.01),
                        (0.101, hz + 0.04), (0.092, hz + 0.09), (0.065, hz + 0.122), (0.0, hz + 0.135)], skin, segments=24),
        ball('nose', 0.017, (0, -0.094, hz - 0.01), skin, scale=(0.75, 1.0, 1.4)),
        ball('nose_tip', 0.014, (0, -0.1, hz - 0.028), skin, scale=(1.15, 0.85, 0.8)),
        ball('chin', 0.028, (0, -0.066, hz - 0.1), skin, scale=(1.25, 0.5, 0.65)),
    ]
    for sx in (-1, 1):
        head_parts.append(ball(f'ear{sx}', 0.026, (sx * 0.1, 0.008, hz + 0.005), skin, scale=(0.4, 0.85, 1.3)))
        head_parts.append(ball(f'cheek{sx}', 0.024, (sx * 0.052, -0.074, hz - 0.03), skin, scale=(1.0, 0.55, 0.75)))
        head_parts.append(ball(f'eye{sx}', 0.017, (sx * 0.036, -0.082, hz + 0.02), eye_white, segments=12))
        head_parts.append(ball(f'iris{sx}', 0.0105, (sx * 0.036, -0.0955, hz + 0.019), iris, scale=(1, 0.5, 1), segments=10))
    head = make_part('head', head_parts, (0, 0, NECK_Z), parent=torso)

    # face parts the game animates: eyelids (blink), brows (mood), mouth (talking, chewing, smiling)
    for side, sx in (('L', 1), ('R', -1)):
        lid = ball(f'lidball{side}', 0.0185, (sx * 0.036, -0.083, hz + 0.02), skin, segments=12)
        make_part(f'lid_{side}', [lid], (sx * 0.036, -0.083, hz + 0.0385), parent=head)  # origin at the top: scale y to close
        brow = box(f'browbox{side}', (0.036, 0.011, 0.009), (sx * 0.037, -0.095, hz + 0.05), hair, bevel=0.003)
        make_part(f'brow_{side}', [brow], (sx * 0.037, -0.095, hz + 0.05), parent=head)
    mouth = ball('lipsball', 0.018, (0, -0.092, hz - 0.058), lips, scale=(1.3, 0.5, 0.36))
    make_part('mouth', [mouth], (0, -0.093, hz - 0.058), parent=head)

    # hair styles and headwear (the game shows one of each per person)
    def hair_cap(name, extra=()):
        dome = lathe(f'{name}_dome', [(0.0, hz + 0.148), (0.07, hz + 0.135), (0.1, hz + 0.1), (0.11, hz + 0.055), (0.0, hz + 0.055)], hair, segments=22)
        back = box(f'{name}_back', (0.2, 0.1, 0.14), (0, 0.065, hz + 0.02), hair, bevel=0.04)
        sides = [box(f'{name}_side{sx}', (0.014, 0.03, 0.05), (sx * 0.099, -0.025, hz + 0.035), hair, bevel=0.005) for sx in (-1, 1)]  # sideburns
        variant(name, [dome, back, *sides, *extra], head)

    if style in ('trucker', 'man', 'student', 'kid', 'chotu'):
        hair_cap('hair_short')
    if style in ('man', 'student'):
        hair_cap('hair_side', [ball('quiff', 0.05, (0.025, -0.05, hz + 0.12), hair, scale=(1.3, 1.0, 0.5))])
    if style in ('student', 'chotu', 'kid'):
        hair_cap('hair_messy', [ball(f'tuft{i}', 0.028, (math.cos(i * 1.3) * 0.06, math.sin(i * 1.3) * 0.05 - 0.01, hz + 0.135), hair,
                                     scale=(1, 1, 0.7)) for i in range(6)])
    if style == 'woman':
        hair_cap('hair_bun', [ball('bun', 0.048, (0, 0.105, hz + 0.05), hair)])
        hair_cap('hair_braid', [ball(f'braid{i}', 0.032 - i * 0.002, (0, 0.105 + i * 0.004, hz - 0.02 - i * 0.055), hair, scale=(1, 0.8, 1.1))
                                for i in range(6)])
    if style == 'kid':
        hair_cap('hair_pigtails', [ball(f'pigtail{sx}', 0.035, (sx * 0.11, 0.04, hz + 0.02), hair, scale=(0.9, 0.9, 1.3)) for sx in (-1, 1)]
                 + [ball(f'ribbon{sx}', 0.018, (sx * 0.105, 0.03, hz + 0.065), material('ribbon', '#e91e63', roughness=0.6)) for sx in (-1, 1)])
    if style == 'trucker':
        # a tied pagri: layered folds rising to a peak at the front
        pagri = [lathe('pagri', [(0.0, hz + 0.05), (0.112, hz + 0.03), (0.124, hz + 0.05), (0.118, hz + 0.075), (0.127, hz + 0.11),
                                 (0.115, hz + 0.15), (0.08, hz + 0.19), (0.0, hz + 0.205)], headwear, segments=26)]
        for i, z in enumerate((hz + 0.06, hz + 0.115)):
            fold = torus(f'fold{i}', 0.121, 0.009, (0, 0, z), headwear, segments=26)
            fold.rotation_euler = (0.22 + i * 0.1, 0, 0)  # folds slope down toward the back
            pagri.append(fold)
        pagri.append(ball('peak', 0.05, (0, -0.075, hz + 0.16), headwear, scale=(1.2, 0.6, 0.9)))
        turban = variant('turban', pagri, head)
        turban.rotation_euler = (-0.2, 0, 0)  # tied higher at the front, above the brows
        beard = material('beard', '#2b2420', roughness=1.0)
        variant('beard_full', [ball('beard', 0.1, (0, -0.012, hz - 0.098), beard, scale=(1.0, 0.92, 0.62)),
                               box('moustache_b', (0.075, 0.02, 0.016), (0, -0.103, hz - 0.035), beard, bevel=0.007)], head)
        variant('moustache', [box('moustache', (0.075, 0.02, 0.016), (0, -0.103, hz - 0.035), hair, bevel=0.007),
                              *[ball(f'curl{sx}', 0.012, (sx * 0.042, -0.1, hz - 0.043), hair) for sx in (-1, 1)]], head)
        variant('cap', [lathe('topi', [(0.0, hz + 0.17), (0.09, hz + 0.16), (0.106, hz + 0.08), (0.0, hz + 0.08)], material('topi', '#5d4037', roughness=0.9))], head)
    if style == 'man':
        variant('moustache', [box('moustache', (0.07, 0.018, 0.014), (0, -0.102, hz - 0.035), hair, bevel=0.006)], head)
    if style in ('man', 'student', 'woman'):
        rims = [torus(f'rim{sx}', 0.021, 0.0035, (sx * 0.036, -0.107, hz + 0.02), frame, segments=16) for sx in (-1, 1)]
        for r in rims:
            r.rotation_euler = (math.pi / 2, 0, 0)
        rims.append(box('bridge', (0.03, 0.004, 0.004), (0, -0.108, hz + 0.024), frame))
        rims += [box(f'arm{sx}', (0.004, 0.1, 0.004), (sx * 0.06, -0.06, hz + 0.025), frame) for sx in (-1, 1)]
        variant('glasses', rims, head)
    if style == 'woman':
        variant('earrings', [torus(f'earring{sx}', 0.012, 0.003, (sx * 0.103, -0.005, hz - 0.03), gold, segments=12) for sx in (-1, 1)], head)
        variant('bindi', [cylinder('bindi', 0.006, 0.003, (0, -0.1, hz + 0.045), material('bindi', '#c62828', roughness=0.5), segments=10,
                                   rotation=(math.pi / 2, 0, 0))], head)
        variant('nosepin', [ball('nosepin', 0.004, (0.016, -0.104, hz - 0.028), gold, segments=8)], head)
        shades = [cylinder(f'lens{sx}', 0.022, 0.004, (sx * 0.036, -0.06, hz + 0.135), material('lens', '#111111', roughness=0.1, metallic=0.5),
                           segments=14, rotation=(0.9, 0, 0)) for sx in (-1, 1)]
        shades.append(box('shade_bridge', (0.03, 0.005, 0.004), (0, -0.065, hz + 0.135), gold))
        variant('sunglasses', shades, head)  # pushed up on the head, vlogger style
    if style == 'student':
        cap_m = headwear
        variant('cap', [lathe('cap', [(0.0, hz + 0.15), (0.08, hz + 0.135), (0.109, hz + 0.07), (0.0, hz + 0.065)], cap_m, segments=22),
                        box('visor', (0.15, 0.1, 0.012), (0, -0.12, hz + 0.075), cap_m, bevel=0.004)], head)

    export_rig(filename)

"""Review renders of a character: python3 render_person.py <style> [variant,variant...] [pose]

Writes screenshots/blender_<style>_{front,three,face[,pose]}.png (Cycles, CPU). 'pose' bends the rig
(elbow, knee, head turn, jaw open, smile, blink) to check the skin weights.
"""
import math
import os
import sys

import bpy
from mathutils import Euler, Vector

from common import reset
from people import build_person

OUT = os.path.join(os.path.dirname(__file__), '..', '..', 'screenshots')


def setup(style, show):
    reset()
    arm, parts = build_person(style)
    for name, o in parts.items():
        o.hide_render = name not in show
    scene = bpy.context.scene
    scene.render.engine = 'CYCLES'
    scene.cycles.device = 'CPU'
    scene.cycles.samples = 24
    scene.cycles.use_denoising = True
    scene.render.resolution_x, scene.render.resolution_y = 640, 900
    world = bpy.data.worlds.new('w')
    world.use_nodes = True
    world.node_tree.nodes['Background'].inputs['Color'].default_value = (0.55, 0.6, 0.68, 1)
    world.node_tree.nodes['Background'].inputs['Strength'].default_value = 0.7
    scene.world = world
    for name, rot, energy in (('key', (0.9, 0.2, -0.6), 4.0), ('rim', (1.1, 0, 2.6), 2.0)):
        sun = bpy.data.lights.new(name, 'SUN')
        sun.energy = energy
        o = bpy.data.objects.new(name, sun)
        o.rotation_euler = rot
        scene.collection.objects.link(o)
    cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam'))
    scene.collection.objects.link(cam)
    scene.camera = cam
    return arm, cam


def aim(cam, pos, target, lens):
    cam.location = pos
    d = Vector(target) - Vector(pos)
    cam.rotation_euler = d.to_track_quat('-Z', 'Y').to_euler()
    cam.data.lens = lens


def pose(arm):
    pb = arm.pose.bones
    pb['upper_arm_L'].rotation_mode = 'XYZ'
    pb['upper_arm_L'].rotation_euler = Euler((0.0, 0, 0.9))
    pb['forearm_L'].rotation_mode = 'XYZ'
    pb['forearm_L'].rotation_euler = Euler((1.3, 0, 0))
    pb['thigh_R'].rotation_mode = 'XYZ'
    pb['thigh_R'].rotation_euler = Euler((1.1, 0, 0))
    pb['shin_R'].rotation_mode = 'XYZ'
    pb['shin_R'].rotation_euler = Euler((-1.4, 0, 0))
    pb['head'].rotation_mode = 'XYZ'
    pb['head'].rotation_euler = Euler((0, 0.4, 0))
    pb['jaw'].rotation_mode = 'XYZ'
    pb['jaw'].rotation_euler = Euler((0.25, 0, 0))
    for s in 'LR':
        pb[f'lid_{s}'].rotation_mode = 'XYZ'
        pb[f'lid_{s}'].rotation_euler = Euler((0, 0, 0))


def main():
    style = sys.argv[1]
    show = set(sys.argv[2].split(',')) if len(sys.argv) > 2 and sys.argv[2] else set()
    posed = len(sys.argv) > 3
    arm, cam = setup(style, show)
    os.makedirs(OUT, exist_ok=True)
    shots = {
        'front': ((0, -3.4, 1.0), (0, 0, 0.92), 50),
        'three': ((2.0, -2.6, 1.35), (0, 0, 0.95), 50),
        'face': ((0.18, -0.75, 1.66), (0, 0, 1.62), 85),
    }
    if posed:
        pose(arm)
        shots = {'pose': ((2.2, -2.6, 1.3), (0, 0, 0.95), 50), 'poseface': ((0.25, -0.75, 1.66), (0, 0, 1.6), 85)}
    for name, (pos, target, lens) in shots.items():
        aim(cam, pos, target, lens)
        bpy.context.scene.render.filepath = os.path.join(OUT, f'blender_{style}_{name}.png')
        bpy.ops.render.render(write_still=True)
        print('wrote', bpy.context.scene.render.filepath)


main()

// Jointed people (truckers, families, students, Chotu, Raju) and the poses that animate them.
// Every model shares the same joints (see blender/scripts/people.py), plus face parts for
// blinking, brows and a mouth, and optional 'var_' parts (hair, turban, beard, glasses...).
//
// For speed each person is rebuilt at load into ONE skinned mesh: every part becomes a bone,
// every material colour is baked into vertex colours, and the chosen variants are merged in.
// That is one draw call per person instead of thirty.
import { useMemo } from 'react';
import { useGLTF } from '@react-three/drei';
import * as THREE from 'three';
import { JOINTS, buildPerson, type Look, type Rig } from './personMesh';
export { HIP, JOINTS, sitY, type Look, type Paint, type Rig, type Joint } from './personMesh';

const base = import.meta.env.BASE_URL;

export type PersonModel = 'trucker' | 'person_man' | 'person_woman' | 'person_student' | 'person_kid' | 'person_chotu';
export const PERSON_MODELS: PersonModel[] = ['trucker', 'person_man', 'person_woman', 'person_student', 'person_kid', 'person_chotu'];

/** A person built for this look; rebuilt only when the look changes. */
export function usePerson(name: PersonModel, look: Look) {
  const { scene } = useGLTF(`${base}models/${name}.glb`);
  const key = JSON.stringify(look);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  return useMemo(() => buildPerson(scene, look), [scene, key]);
}

export type PoseKind = 'walk' | 'sit' | 'eat' | 'stand' | 'scrub' | 'carry' | 'film';
export type Mood = 'neutral' | 'happy' | 'impatient' | 'angry' | 'talking';

/** Blinks, brows and mouth. Lids close by scaling down from their top edge; the mouth opens by scaling. */
export function face(rig: Rig, t: number, seed: number, mood: Mood = 'neutral', chewing = false) {
  // a blink lasts 0.15 s, every 3–5 s, out of step between people
  const period = 3 + (seed % 7) * 0.3;
  const phase = (t + seed * 0.77) % period;
  const blink = phase < 0.15 ? Math.sin((phase / 0.15) * Math.PI) : 0;
  const open = mood === 'angry' ? 0.05 : 0.16;
  for (const lid of [rig.lid_L, rig.lid_R]) lid.scale.set(1, open + (1 - open) * blink, 1);
  // brows: down and in when cross, up when happy
  const tilt = mood === 'angry' ? 0.35 : mood === 'impatient' ? 0.18 : mood === 'happy' ? -0.12 : 0;
  rig.brow_L.rotation.z = -tilt;
  rig.brow_R.rotation.z = tilt;
  // mouth: chewing, talking, smiling, or a tight line
  let sx = 1;
  let sy = 1;
  if (chewing) sy = 1 + 1.2 * Math.abs(Math.sin(t * 7 + seed));
  else if (mood === 'talking') sy = 1 + 1.6 * Math.abs(Math.sin(t * 11 + seed) * Math.sin(t * 3.7));
  else if (mood === 'happy') sx = 1.25;
  else if (mood === 'angry') {
    sx = 0.8;
    sy = 1.5 + 0.8 * Math.abs(Math.sin(t * 9)); // shouting
  } else if (mood === 'impatient') sx = 0.85;
  rig.mouth.scale.set(sx, sy, 1);
}

/** Poses the rig for this frame. Rotations are about x; negative x swings a limb forward. */
export function pose(rig: Rig, kind: PoseKind, t: number, seed: number, impatient = false, angry = false, mood?: Mood) {
  for (const j of JOINTS) rig[j].rotation.set(0, 0, 0);
  const breathe = Math.sin(t * 1.6 + seed) * 0.012;
  rig.torso.rotation.x = breathe;
  face(rig, t, seed, mood ?? (angry ? 'angry' : impatient ? 'impatient' : 'neutral'), kind === 'eat');
  if (kind === 'walk' || kind === 'carry') {
    const w = t * (angry ? 10 : 7.5);
    const swing = angry ? 0.65 : 0.5;
    rig.thigh_L.rotation.x = Math.sin(w) * swing;
    rig.thigh_R.rotation.x = -Math.sin(w) * swing;
    // knees bend on the swing-through; feet push off behind
    rig.shin_L.rotation.x = 0.15 + 0.45 * Math.max(0, Math.sin(w - Math.PI / 2));
    rig.shin_R.rotation.x = 0.15 + 0.45 * Math.max(0, Math.sin(w + Math.PI / 2));
    rig.hips.rotation.y = Math.sin(w) * 0.06;
    if (kind === 'carry') {
      // both arms forward, holding a stack of dishes
      rig.upper_arm_L.rotation.x = -0.5;
      rig.upper_arm_R.rotation.x = -0.5;
      rig.forearm_L.rotation.x = -0.9;
      rig.forearm_R.rotation.x = -0.9;
    } else {
      rig.upper_arm_L.rotation.x = -Math.sin(w) * swing * 0.8;
      rig.upper_arm_R.rotation.x = Math.sin(w) * swing * 0.8;
      rig.upper_arm_L.rotation.z = 0.08;
      rig.upper_arm_R.rotation.z = -0.08;
      rig.forearm_L.rotation.x = -0.25 - 0.2 * Math.max(0, -Math.sin(w));
      rig.forearm_R.rotation.x = -0.25 - 0.2 * Math.max(0, Math.sin(w));
    }
    rig.torso.rotation.y = -Math.sin(w) * 0.08; // shoulders counter-rotate the hips
    rig.head.rotation.y = Math.sin(w) * 0.05;
    return;
  }
  if (kind === 'stand' || kind === 'scrub' || kind === 'film') {
    // weight shifts slowly from foot to foot; arms hang relaxed
    const shift = Math.sin(t * 0.4 + seed);
    rig.hips.rotation.z = shift * 0.03;
    rig.torso.rotation.z = -shift * 0.03;
    rig.head.rotation.y = Math.sin(t * 0.5 + seed) * 0.4;
    rig.upper_arm_L.rotation.z = 0.06 + Math.sin(t * 1.2 + seed) * 0.02;
    rig.upper_arm_R.rotation.z = -0.06 - Math.sin(t * 1.2 + seed) * 0.02;
    rig.forearm_L.rotation.x = -0.12;
    rig.forearm_R.rotation.x = -0.12;
    if (kind === 'scrub') {
      // bent over the tub, both hands scrubbing in circles
      rig.torso.rotation.x = -0.55;
      rig.head.rotation.x = 0.3;
      rig.head.rotation.y = 0;
      const s = t * 9;
      rig.upper_arm_L.rotation.x = -0.9 + Math.sin(s) * 0.15;
      rig.upper_arm_R.rotation.x = -0.9 - Math.sin(s) * 0.15;
      rig.forearm_L.rotation.x = -0.4 + Math.cos(s) * 0.2;
      rig.forearm_R.rotation.x = -0.4 - Math.cos(s) * 0.2;
      rig.thigh_L.rotation.x = -0.25;
      rig.thigh_R.rotation.x = -0.25;
      rig.shin_L.rotation.x = 0.35;
      rig.shin_R.rotation.x = 0.35;
    }
    if (kind === 'film') {
      // phone held up at arm's length, filming and talking to camera
      rig.upper_arm_R.rotation.x = -1.35;
      rig.forearm_R.rotation.x = -0.35;
      rig.head.rotation.y = -0.25;
      face(rig, t, seed, 'talking');
    }
    if (impatient) {
      rig.forearm_L.rotation.x = -1.6; // hands on hips
      rig.forearm_R.rotation.x = -1.6;
      rig.upper_arm_L.rotation.z = 0.5;
      rig.upper_arm_R.rotation.z = -0.5;
    }
    return;
  }
  // seated on the charpai edge: thighs forward, shins hanging, hands on knees
  rig.thigh_L.rotation.x = -Math.PI / 2;
  rig.thigh_R.rotation.x = -Math.PI / 2;
  rig.thigh_L.rotation.z = 0.06;
  rig.thigh_R.rotation.z = -0.06;
  rig.shin_L.rotation.x = Math.PI / 2;
  rig.shin_R.rotation.x = Math.PI / 2;
  rig.upper_arm_L.rotation.x = -0.55;
  rig.upper_arm_R.rotation.x = -0.55;
  rig.forearm_L.rotation.x = -0.75;
  rig.forearm_R.rotation.x = -0.75;
  rig.torso.rotation.x = 0.04 + breathe; // a slight slouch
  rig.head.rotation.y = Math.sin(t * 0.45 + seed) * 0.45; // looking around
  if (impatient) {
    rig.thigh_R.rotation.x += Math.abs(Math.sin(t * 9)) * -0.08; // jiggling a knee
    rig.head.rotation.y = Math.sin(t * 1.6 + seed) * 0.6; // looking for the waiter
    // drumming fingers: one forearm taps on the knee
    rig.forearm_L.rotation.x = -0.75 + Math.abs(Math.sin(t * 8)) * 0.12;
  }
  if (kind === 'eat') {
    // right hand to mouth and back, roughly every 1.6 seconds
    const e = (t * 0.6 + seed) % 1;
    const bite = Math.sin(Math.PI * Math.min(1, e / 0.6));
    rig.upper_arm_R.rotation.x = -0.6 - 0.7 * bite;
    rig.forearm_R.rotation.x = -0.8 - 1.4 * bite;
    rig.head.rotation.y = 0;
    rig.head.rotation.x = 0.15 * bite; // leaning into the food
    rig.torso.rotation.x = 0.12; // hunched over the thali
  }
}

/** Turns the head (within the neck's reach) toward a world point, e.g. the player coming to serve. */
const tmp = new THREE.Vector3();
export function lookAt(rig: Rig, body: THREE.Object3D, target: THREE.Vector3, amount = 1) {
  tmp.copy(target);
  body.worldToLocal(tmp);
  const yaw = Math.atan2(tmp.x, tmp.z);
  const pitch = -Math.atan2(tmp.y - 1.5, Math.hypot(tmp.x, tmp.z));
  rig.head.rotation.y = THREE.MathUtils.lerp(rig.head.rotation.y, THREE.MathUtils.clamp(yaw, -1.0, 1.0), amount);
  rig.head.rotation.x = THREE.MathUtils.lerp(rig.head.rotation.x, THREE.MathUtils.clamp(pitch, -0.4, 0.4), amount);
}

PERSON_MODELS.forEach((n) => useGLTF.preload(`${base}models/${n}.glb`));

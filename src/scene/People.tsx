// Jointed people (truckers, families, students, Chotu) and the poses that animate them.
// Every model shares the same joints (see blender/scripts/props.py person()).
import { useMemo } from 'react';
import { useGLTF } from '@react-three/drei';
import * as THREE from 'three';

const base = import.meta.env.BASE_URL;

export type PersonModel = 'trucker' | 'person_man' | 'person_woman' | 'person_student' | 'person_kid' | 'person_chotu';
export const PERSON_MODELS: PersonModel[] = ['trucker', 'person_man', 'person_woman', 'person_student', 'person_kid', 'person_chotu'];

export type Rig = Record<
  'hips' | 'torso' | 'head' | 'thigh_L' | 'thigh_R' | 'shin_L' | 'shin_R' | 'upper_arm_L' | 'upper_arm_R' | 'forearm_L' | 'forearm_R',
  THREE.Object3D
>;
export const JOINTS: (keyof Rig)[] = ['hips', 'torso', 'head', 'thigh_L', 'thigh_R', 'shin_L', 'shin_R', 'upper_arm_L', 'upper_arm_R', 'forearm_L', 'forearm_R'];

/** Hip joint height in the models. */
export const HIP = 0.92;
/** Group y that puts a person of this scale sitting on a charpai bed (thighs resting at 0.745 m). */
export const sitY = (scale: number) => 0.745 - HIP * scale;

export type Paint = { top?: string; head?: string };

/** Loads a person, recolours the top ('kurta') and headwear ('turban'), and returns the joints to animate. */
export function usePerson(name: PersonModel, paint: Paint) {
  const { scene } = useGLTF(`${base}models/${name}.glb`);
  return useMemo(() => {
    const c = scene.clone(true);
    c.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) return;
      mesh.castShadow = true;
      const mats = (Array.isArray(mesh.material) ? mesh.material : [mesh.material]).map((m) => {
        const mat = (m as THREE.MeshStandardMaterial).clone();
        if (mat.name === 'turban' && paint.head) mat.color.set(paint.head);
        if (mat.name === 'kurta' && paint.top) mat.color.set(paint.top);
        return mat;
      });
      mesh.material = Array.isArray(mesh.material) ? mats : mats[0];
    });
    const rig = Object.fromEntries(JOINTS.map((j) => [j, c.getObjectByName(j) ?? new THREE.Object3D()])) as Rig;
    return { model: c, rig };
  }, [scene, name, paint.top, paint.head]);
}

export type PoseKind = 'walk' | 'sit' | 'eat' | 'stand' | 'scrub' | 'carry' | 'film';

/** Poses the rig for this frame. Rotations are about x; negative x swings a limb forward. */
export function pose(rig: Rig, kind: PoseKind, t: number, seed: number, impatient = false, angry = false) {
  for (const j of JOINTS) rig[j].rotation.set(0, 0, 0);
  if (kind === 'walk' || kind === 'carry') {
    const w = t * (angry ? 10 : 7.5);
    const swing = angry ? 0.65 : 0.5;
    rig.thigh_L.rotation.x = Math.sin(w) * swing;
    rig.thigh_R.rotation.x = -Math.sin(w) * swing;
    rig.shin_L.rotation.x = 0.25 + 0.25 * Math.sin(w + Math.PI / 2);
    rig.shin_R.rotation.x = 0.25 - 0.25 * Math.sin(w + Math.PI / 2);
    if (kind === 'carry') {
      // both arms forward, holding a stack of dishes
      rig.upper_arm_L.rotation.x = -0.5;
      rig.upper_arm_R.rotation.x = -0.5;
      rig.forearm_L.rotation.x = -0.9;
      rig.forearm_R.rotation.x = -0.9;
    } else {
      rig.upper_arm_L.rotation.x = -Math.sin(w) * swing * 0.8;
      rig.upper_arm_R.rotation.x = Math.sin(w) * swing * 0.8;
      rig.forearm_L.rotation.x = -0.35;
      rig.forearm_R.rotation.x = -0.35;
    }
    rig.torso.rotation.y = Math.sin(w) * 0.06;
    return;
  }
  if (kind === 'stand' || kind === 'scrub' || kind === 'film') {
    rig.head.rotation.y = Math.sin(t * 0.5 + seed) * 0.4;
    rig.upper_arm_L.rotation.x = Math.sin(t * 1.2 + seed) * 0.05;
    rig.upper_arm_R.rotation.x = -Math.sin(t * 1.2 + seed) * 0.05;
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
      // phone held up at arm's length, filming
      rig.upper_arm_R.rotation.x = -1.35;
      rig.forearm_R.rotation.x = -0.35;
    }
    return;
  }
  // seated on the charpai edge: thighs forward, shins hanging, hands on knees
  rig.thigh_L.rotation.x = -Math.PI / 2;
  rig.thigh_R.rotation.x = -Math.PI / 2;
  rig.shin_L.rotation.x = Math.PI / 2;
  rig.shin_R.rotation.x = Math.PI / 2;
  rig.upper_arm_L.rotation.x = -0.55;
  rig.upper_arm_R.rotation.x = -0.55;
  rig.forearm_L.rotation.x = -0.75;
  rig.forearm_R.rotation.x = -0.75;
  rig.head.rotation.y = Math.sin(t * 0.45 + seed) * 0.45; // looking around
  if (impatient) {
    rig.thigh_R.rotation.x += Math.abs(Math.sin(t * 9)) * -0.08; // jiggling a knee
    rig.head.rotation.y = Math.sin(t * 1.6 + seed) * 0.6; // looking for the waiter
  }
  if (kind === 'eat') {
    // right hand to mouth and back, roughly every 1.6 seconds
    const e = (t * 0.6 + seed) % 1;
    const bite = Math.sin(Math.PI * Math.min(1, e / 0.6));
    rig.upper_arm_R.rotation.x = -0.6 - 0.7 * bite;
    rig.forearm_R.rotation.x = -0.8 - 1.4 * bite;
    rig.head.rotation.y = 0;
    rig.head.rotation.x = 0.15 * bite; // leaning into the food
  }
}

PERSON_MODELS.forEach((n) => useGLTF.preload(`${base}models/${n}.glb`));

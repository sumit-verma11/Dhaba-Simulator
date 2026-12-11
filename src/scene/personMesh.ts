// Builds one skinned, vertex-coloured mesh from a loaded person model (see People.tsx).
// Plain three.js, no React, so it can be unit-tested against the real model files.
//
// The models (blender/scripts/people.py) are real skinned characters: a smooth continuous body,
// clothes and hair skinned to one armature with automatic weights. Each person is rebuilt here into
// ONE skinned mesh (one draw call): the visible meshes for this look are merged, their material
// colours baked into vertex colours, and their skin weights remapped onto one fresh skeleton.
//
// Animation controls: every bone's `.rotation` is a control in the CHARACTER's frame (x points to the
// person's left, y up, z forward), applied at the joint on top of the rest pose, the same convention the
// old jointed models had: rotation.x < 0 swings a limb forward; children follow their parents. This is
// done by intercepting each bone's rotation changes: local = R · W⁻¹ · D · W, where R is the bone's rest
// local rotation, W its rest rotation in the model, and D the control rotation.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

const LIMBS = ['hips', 'torso', 'neck', 'head', 'thigh_L', 'thigh_R', 'shin_L', 'shin_R', 'foot_L', 'foot_R', 'upper_arm_L', 'upper_arm_R',
  'forearm_L', 'forearm_R', 'hand_L', 'hand_R', 'fingers_L', 'fingers_R', 'thumb_L', 'thumb_R'] as const;
const FACE = ['jaw', 'lid_L', 'lid_R', 'brow_L', 'brow_R', 'lip_L', 'lip_R'] as const;
export type Joint = (typeof LIMBS)[number] | (typeof FACE)[number];
export type Rig = Record<Joint, THREE.Bone>;
/** Body joints the pose code resets every frame. */
export const JOINTS: (typeof LIMBS)[number][] = [...LIMBS];
export const ALL_JOINTS: Joint[] = [...LIMBS, ...FACE];

/** Hip joint height in the models. */
export const HIP = 0.92;
/** Group y that puts a person of this scale sitting on a charpai bed (thighs resting at 0.745 m). */
export const sitY = (scale: number) => 0.745 - HIP * scale;

/** The rest pose holds the arms ~12° out from the sides (clear of loose kurtas); a control of 0 brings
 * them most of the way in, so poses written for arms hanging straight down still read right. */
const ARM_IN = 0.08;
/** Default head scale for adults and how much (metres) the neck is shortened. */
export const HEAD_SCALE = 1.1;
const NECK_SHORTEN = 0.018;

/** How one person looks: colours by material name, which optional parts to show, and proportions. */
export type Look = {
  top?: string; // 'kurta' material: kurta, shirt, kameez, t-shirt, vest
  head?: string; // 'turban' material: turban, dupatta, gamchha, cap
  legs?: string; // 'pajama' material
  skin?: string;
  hair?: string;
  trim?: string;
  show?: string[]; // var_ parts to show, e.g. ['turban', 'beard_full', 'belly']
  headScale?: number; // children have bigger heads for their size
};
/** @deprecated name kept for callers: a Look with only top and head colours. */
export type Paint = Look;

const COLOUR_KEYS: Record<string, keyof Look> = { kurta: 'top', turban: 'head', pajama: 'legs', skin: 'skin', hair: 'hair', trim: 'trim', beard: 'hair' };

const variantOf = (o: THREE.Object3D | null): string | null => {
  // a part with several materials loads as a group 'var_x' holding meshes 'var_x_1', 'var_x_2'; low-detail copies are 'lod_var_x'
  for (let x = o; x; x = x.parent) {
    const name = x.name.replace(/^lod_/, '');
    if (name.startsWith('var_')) return name.slice(4).replace(/_\d+$/, '');
  }
  return null;
};

/** Float copy of an attribute (the optimiser stores positions and normals as normalised integers). */
function floatAttr(a: THREE.BufferAttribute | THREE.InterleavedBufferAttribute, size: number) {
  const out = new Float32Array(a.count * size);
  for (let i = 0; i < a.count; i++) {
    out[i * size] = a.getX(i);
    if (size > 1) out[i * size + 1] = a.getY(i);
    if (size > 2) out[i * size + 2] = a.getZ(i);
  }
  return new THREE.BufferAttribute(out, size);
}

/** Moves a skinned mesh's vertices and normals to where three.js draws them in the rest pose (model space). */
function restShape(mesh: THREE.SkinnedMesh, g: THREE.BufferGeometry) {
  mesh.skeleton.update();
  const bm = mesh.skeleton.boneMatrices;
  const pre = mesh.bindMatrix;
  const post = new THREE.Matrix4().multiplyMatrices(mesh.matrixWorld, mesh.bindMatrixInverse);
  const si = mesh.geometry.getAttribute('skinIndex');
  const sw = mesh.geometry.getAttribute('skinWeight');
  const pos = g.getAttribute('position') as THREE.BufferAttribute;
  const nor = g.getAttribute('normal') as THREE.BufferAttribute;
  const blend = new THREE.Matrix4();
  const bone = new THREE.Matrix4();
  const m = new THREE.Matrix4();
  const nm = new THREE.Matrix3();
  const v = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    blend.set(0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0);
    for (let k = 0; k < 4; k++) {
      const w = sw.getComponent(i, k);
      if (!w) continue;
      bone.fromArray(bm!, si.getComponent(i, k) * 16);
      for (let e = 0; e < 16; e++) blend.elements[e] += bone.elements[e] * w;
    }
    m.multiplyMatrices(post, blend).multiply(pre);
    v.fromBufferAttribute(pos, i).applyMatrix4(m);
    pos.setXYZ(i, v.x, v.y, v.z);
    v.fromBufferAttribute(nor, i).applyMatrix3(nm.getNormalMatrix(m)).normalize();
    nor.setXYZ(i, v.x, v.y, v.z);
  }
}

type Control = { rest: THREE.Quaternion; w: THREE.Quaternion; wInv: THREE.Quaternion; offset?: THREE.Quaternion };
const qD = new THREE.Quaternion();

/** Makes bone.rotation a character-frame control (see the header). */
function controlled(bone: THREE.Bone, c: Control) {
  const apply = () => {
    qD.setFromEuler(bone.rotation, false);
    if (c.offset) qD.multiply(c.offset);
    // local = R · W⁻¹ · D · W
    bone.quaternion.copy(c.rest).multiply(c.wInv).multiply(qD).multiply(c.w);
  };
  // the quaternion no longer writes back into the Euler: the Euler is the control, not the result
  (bone.quaternion as unknown as { _onChange(cb: () => void): void })._onChange(() => {});
  (bone.rotation as unknown as { _onChange(cb: () => void): void })._onChange(apply);
  apply();
}

/** Builds one skinned, vertex-coloured mesh from a loaded person scene, for one look. */
/** Beyond this distance (m) a person is drawn with the low-detail meshes ('lod_' in the model). */
export const LOD_DISTANCE = 9;
const isLod = (o: THREE.Object3D | null): boolean => {
  for (let x = o; x; x = x.parent) if (x.name.startsWith('lod_')) return true;
  return false;
};

/** One model mesh as a coloured, skinned geometry in model space, its weights remapped onto `index`. */
function partGeometry(mesh: THREE.SkinnedMesh, look: Look, index: Map<string, number>) {
    const g0 = mesh.geometry;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', floatAttr(g0.getAttribute('position'), 3));
    g.setAttribute('normal', floatAttr(g0.getAttribute('normal'), 3));
    if (g0.index) g.setIndex(Array.from(g0.index.array));
    if (mesh.isSkinnedMesh) restShape(mesh, g);
    else g.applyMatrix4(mesh.matrixWorld);
    const mat = mesh.material as THREE.MeshStandardMaterial;
    const key = COLOUR_KEYS[mat.name];
    const colour = new THREE.Color().copy(mat.color);
    if (key && look[key]) colour.set(look[key] as string);
    if (mat.metalness > 0.5) colour.lerp(new THREE.Color(1, 1, 1), 0.15); // gold and steel read brighter without reflections
    const n = g.getAttribute('position').count;
    const colours = new Float32Array(n * 3);
    const skinIndex = new Uint16Array(n * 4);
    const skinWeight = new Float32Array(n * 4);
    const si = g0.getAttribute('skinIndex');
    const sw = g0.getAttribute('skinWeight');
    const srcOrder = mesh.isSkinnedMesh ? mesh.skeleton.bones.map((b) => index.get(b.name) ?? 0) : [];
    for (let i = 0; i < n; i++) {
      colours[i * 3] = colour.r;
      colours[i * 3 + 1] = colour.g;
      colours[i * 3 + 2] = colour.b;
      if (si && sw) {
        let total = 0;
        for (let k = 0; k < 4; k++) {
          skinIndex[i * 4 + k] = srcOrder[si.getComponent(i, k)] ?? 0;
          skinWeight[i * 4 + k] = sw.getComponent(i, k);
          total += skinWeight[i * 4 + k];
        }
        for (let k = 0; k < 4; k++) skinWeight[i * 4 + k] = total > 0 ? skinWeight[i * 4 + k] / total : k === 0 ? 1 : 0;
      } else {
        skinIndex[i * 4] = index.get('head')!;
        skinWeight[i * 4] = 1;
      }
    }
    g.setAttribute('color', new THREE.BufferAttribute(colours, 3));
    g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(skinIndex, 4));
    g.setAttribute('skinWeight', new THREE.BufferAttribute(skinWeight, 4));
    return g;
}

export function buildPerson(scene: THREE.Object3D, look: Look) {
  scene.updateMatrixWorld(true);
  const show = new Set(look.show ?? []);

  // --- a fresh skeleton mirroring the model's bones at rest (scales dropped: bones start at scale 1) ---
  const srcBones = new Map<string, THREE.Object3D>();
  scene.traverse((o) => {
    if ((o as THREE.Bone).isBone && (ALL_JOINTS as string[]).includes(o.name)) srcBones.set(o.name, o);
  });
  const bones = new Map<Joint, THREE.Bone>();
  const restWorld = new Map<Joint, THREE.Matrix4>();
  const p = new THREE.Vector3();
  const q = new THREE.Quaternion();
  const sc = new THREE.Vector3();
  for (const name of ALL_JOINTS) {
    const node = srcBones.get(name);
    const bone = new THREE.Bone();
    bone.name = name;
    bones.set(name, bone);
    const m = new THREE.Matrix4();
    if (node) {
      node.matrixWorld.decompose(p, q, sc);
      m.compose(p, q, new THREE.Vector3(1, 1, 1));
    }
    restWorld.set(name, m);
  }
  const parentOf = (name: Joint): Joint | null => {
    for (let x = srcBones.get(name)?.parent ?? null; x; x = x.parent) if ((ALL_JOINTS as string[]).includes(x.name)) return x.name as Joint;
    return null;
  };
  let root: THREE.Bone | null = null;
  for (const name of ALL_JOINTS) {
    const parent = parentOf(name);
    const bone = bones.get(name)!;
    const local = parent ? restWorld.get(parent)!.clone().invert().multiply(restWorld.get(name)!) : restWorld.get(name)!.clone();
    local.decompose(bone.position, bone.quaternion, bone.scale);
    if (parent) bones.get(parent)!.add(bone);
    else if (!root) root = bone;
  }
  const order = [...bones.values()];
  const index = new Map(order.map((b, i) => [b.name, i]));

  // --- geometry: every visible skinned mesh in the rest pose, coloured by its material ---
  const collect = (lod: boolean) => {
    const parts: THREE.BufferGeometry[] = [];
    scene.traverse((o) => {
      const mesh = o as THREE.SkinnedMesh;
      if (!mesh.isMesh || isLod(mesh) !== lod) return;
      const v = variantOf(mesh);
      if (v && !show.has(v)) return;
      parts.push(partGeometry(mesh, look, index));
    });
    const g = mergeGeometries(parts, false)!;
    parts.forEach((x) => x.dispose());
    g.computeBoundingSphere();
    g.boundingSphere!.radius += 0.6; // limbs swing outside the rest pose
    return g;
  };
  const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.72, metalness: 0, side: THREE.DoubleSide });
  const mesh = new THREE.SkinnedMesh(collect(false), material);
  mesh.castShadow = true;
  const group = new THREE.LOD();
  group.add(root!);
  group.updateMatrixWorld(true);
  const skeleton = new THREE.Skeleton(order);
  mesh.bind(skeleton);
  group.addLevel(mesh, 0);
  let far: THREE.SkinnedMesh | null = null;
  let hasLod = false;
  scene.traverse((o) => {
    if ((o as THREE.Mesh).isMesh && isLod(o)) hasLod = true;
  });
  if (hasLod) {
    far = new THREE.SkinnedMesh(collect(true), material);
    far.castShadow = true;
    far.bind(skeleton);
    group.addLevel(far, LOD_DISTANCE);
  }

  // --- controls in the character's frame ---
  for (const name of ALL_JOINTS) {
    const w = new THREE.Quaternion();
    restWorld.get(name)!.decompose(p, w, sc);
    const c: Control = { rest: bones.get(name)!.quaternion.clone(), w, wInv: w.clone().invert() };
    if (name === 'upper_arm_L') c.offset = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), -ARM_IN);
    if (name === 'upper_arm_R') c.offset = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), ARM_IN);
    controlled(bones.get(name)!, c);
  }
  // stylised proportions: a head ~10% bigger than life and a slightly shorter neck read better at game
  // distances (children go bigger still through look.headScale)
  const head = bones.get('head')!;
  head.scale.setScalar(look.headScale ?? HEAD_SCALE);
  head.position.multiplyScalar(1 - NECK_SHORTEN / Math.max(head.position.length(), 1e-6));
  const rig = Object.fromEntries(ALL_JOINTS.map((j) => [j, bones.get(j)!])) as unknown as Rig;
  return { model: group as THREE.Object3D, rig, mesh, far };
}

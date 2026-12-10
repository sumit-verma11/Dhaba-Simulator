// Builds one skinned, vertex-coloured mesh from a loaded jointed person (see People.tsx).
// Plain three.js, no React, so it can be unit-tested against the real model files.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

const LIMBS = ['hips', 'torso', 'head', 'thigh_L', 'thigh_R', 'shin_L', 'shin_R', 'upper_arm_L', 'upper_arm_R', 'forearm_L', 'forearm_R'] as const;
const FACE = ['lid_L', 'lid_R', 'brow_L', 'brow_R', 'mouth'] as const;
export type Joint = (typeof LIMBS)[number] | (typeof FACE)[number];
export type Rig = Record<Joint, THREE.Object3D>;
export const JOINTS: (typeof LIMBS)[number][] = [...LIMBS];
export const ALL_JOINTS: Joint[] = [...LIMBS, ...FACE];

/** Hip joint height in the models. */
export const HIP = 0.92;
/** Group y that puts a person of this scale sitting on a charpai bed (thighs resting at 0.745 m). */
export const sitY = (scale: number) => 0.745 - HIP * scale;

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

const jointOf = (o: THREE.Object3D | null): Joint | null => {
  for (let x = o; x; x = x.parent) if ((ALL_JOINTS as string[]).includes(x.name)) return x.name as Joint;
  return null;
};

const variantOf = (o: THREE.Object3D | null): string | null => {
  // a part with several materials loads as a group 'var_x' holding meshes 'var_x_1', 'var_x_2'
  for (let x = o; x; x = x.parent) if (x.name.startsWith('var_')) return x.name.slice(4).replace(/_\d+$/, '');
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

/** Builds one skinned, vertex-coloured mesh from a loaded person scene, for one look. */
export function buildPerson(scene: THREE.Object3D, look: Look) {
  const src = scene.clone(true);
  src.updateMatrixWorld(true);
  const show = new Set(look.show ?? []);

  // bones mirror the joint nodes in their rest pose. Node scales are dropped: the optimiser puts
  // quantisation scales on mesh nodes, and a bone's scale must start at 1 so the game can animate it.
  const bones = new Map<Joint, THREE.Bone>();
  const restWorld = new Map<Joint, THREE.Matrix4>();
  const p = new THREE.Vector3();
  const q = new THREE.Quaternion();
  const sc = new THREE.Vector3();
  for (const name of ALL_JOINTS) {
    const node = src.getObjectByName(name);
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
  let root: THREE.Bone | null = null;
  for (const name of ALL_JOINTS) {
    const node = src.getObjectByName(name);
    const parentJoint = jointOf(node?.parent ?? null);
    const local = parentJoint ? restWorld.get(parentJoint)!.clone().invert().multiply(restWorld.get(name)!) : restWorld.get(name)!.clone();
    local.decompose(bones.get(name)!.position, bones.get(name)!.quaternion, bones.get(name)!.scale);
    if (parentJoint) bones.get(parentJoint)!.add(bones.get(name)!);
    else root = bones.get(name)!;
  }
  const order = [...bones.values()];
  const index = new Map(order.map((b, i) => [b, i]));

  // geometry: every visible mesh, moved into the shared rest space, coloured by its material
  const parts: THREE.BufferGeometry[] = [];
  src.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    const v = variantOf(mesh);
    if (v && !show.has(v)) return;
    const joint = jointOf(mesh);
    if (!joint) return;
    const g0 = mesh.geometry;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', floatAttr(g0.getAttribute('position'), 3));
    g.setAttribute('normal', floatAttr(g0.getAttribute('normal'), 3));
    if (g0.index) g.setIndex(Array.from(g0.index.array));
    g.applyMatrix4(mesh.matrixWorld);
    const mat = mesh.material as THREE.MeshStandardMaterial;
    const key = COLOUR_KEYS[mat.name];
    const colour = new THREE.Color().copy(mat.color);
    if (key && look[key]) colour.set(look[key] as string);
    if (mat.emissiveIntensity > 0 && mat.emissive && mat.emissive.getHex() !== 0) colour.lerp(new THREE.Color(1, 1, 1), 0.3);
    const n = g.getAttribute('position').count;
    const colours = new Float32Array(n * 3);
    const skinIndex = new Uint16Array(n * 4);
    const skinWeight = new Float32Array(n * 4);
    const bi = index.get(bones.get(joint)!)!;
    for (let i = 0; i < n; i++) {
      colours[i * 3] = colour.r;
      colours[i * 3 + 1] = colour.g;
      colours[i * 3 + 2] = colour.b;
      skinIndex[i * 4] = bi;
      skinWeight[i * 4] = 1;
    }
    g.setAttribute('color', new THREE.BufferAttribute(colours, 3));
    g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(skinIndex, 4));
    g.setAttribute('skinWeight', new THREE.BufferAttribute(skinWeight, 4));
    parts.push(g);
  });
  const geometry = mergeGeometries(parts, false)!;
  parts.forEach((p) => p.dispose());
  geometry.computeBoundingSphere();
  geometry.boundingSphere!.radius += 0.6; // limbs swing outside the rest pose

  const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.72, metalness: 0, side: THREE.DoubleSide });
  const mesh = new THREE.SkinnedMesh(geometry, material);
  mesh.castShadow = true;
  mesh.add(root!);
  mesh.updateMatrixWorld(true);
  mesh.bind(new THREE.Skeleton(order));
  if (look.headScale) bones.get('head')!.scale.setScalar(look.headScale);
  const rig = Object.fromEntries(ALL_JOINTS.map((j) => [j, bones.get(j)!])) as unknown as Rig;
  return { model: mesh as THREE.Object3D, rig };
}


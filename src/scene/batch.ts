import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

/**
 * Static batching: every non-moving Blender piece marked `batch` is merged, at runtime, into one mesh per
 * distinct material look (so hundreds of small models cost a few dozen draw calls). The originals stay in
 * the scene, hidden, so raycasts for interaction still find them.
 */

/** Materials the game changes while it runs keep their identity (they are never merged by look). */
export const LIVE_MATERIALS = new Set(['tube_glow', 'lamp_glow', 'sign_face', 'gen_lamp', 'dirt', 'gravel', 'indicator', 'torch_glow']);

const colourKey = (c: THREE.Color | undefined) => (c ? c.getHexString() : '-');

/** A plain material: untextured, not glowing, opaque and not driven by the game. Its colour can be baked
 * into the vertex colours, so all plain materials of similar finish share one draw call. */
export function isPlain(m: THREE.Material): boolean {
  const s = m as THREE.MeshStandardMaterial;
  if (!s.isMeshStandardMaterial || LIVE_MATERIALS.has(m.name)) return false;
  if (s.map || s.normalMap || s.emissiveMap || s.alphaMap || s.transparent || s.alphaTest > 0) return false;
  return s.emissive.getHex() === 0 || s.emissiveIntensity === 0;
}

/** Two materials with the same key look identical, so their geometry can share one draw call. */
export function materialKey(m: THREE.Material, shadow: boolean): string {
  if (LIVE_MATERIALS.has(m.name)) return `live:${m.uuid}:${shadow}`;
  if (isPlain(m)) {
    const s = m as THREE.MeshStandardMaterial;
    return `plain|r${Math.round(s.roughness * 4) / 4}|m${s.metalness > 0.5 ? 1 : 0}|${s.side}|${shadow ? 's' : 'n'}`;
  }
  const s = m as THREE.MeshStandardMaterial;
  // baked tile materials are named after their recipe and identical in every file that embeds them
  if (s.map && s.normalMap) return `tex:${m.name.replace(/\.\d+$/, '')}|${s.transparent}|${s.alphaTest}|${shadow ? 's' : 'n'}`;
  return [
    colourKey(s.color),
    s.roughness?.toFixed(1),
    s.metalness?.toFixed(1),
    colourKey(s.emissive),
    s.emissiveIntensity?.toFixed(2),
    s.map?.uuid ?? '-',
    s.normalMap?.uuid ?? '-',
    s.roughnessMap?.uuid ?? '-',
    s.transparent ? `t${s.opacity.toFixed(2)}` : 'o',
    s.alphaTest?.toFixed(2),
    s.side,
    s.vertexColors ? 'vc' : '-',
    shadow ? 's' : 'n',
  ].join('|');
}

/** A geometry in plain float attributes (position, normal, uv, colour rgba), transformed by `matrix`. */
export function normalised(geo: THREE.BufferGeometry, matrix: THREE.Matrix4, tint?: THREE.Color): THREE.BufferGeometry {
  const pos = geo.getAttribute('position');
  const n = pos.count;
  const out = new THREE.BufferGeometry();
  const take = (name: string, size: number, fallback: number[]) => {
    const a = geo.getAttribute(name) as THREE.BufferAttribute | undefined;
    const arr = new Float32Array(n * size);
    for (let i = 0; i < n; i++) {
      for (let k = 0; k < size; k++) {
        arr[i * size + k] = a ? (k < a.itemSize ? a.getComponent(i, k) : 1) : fallback[k];
      }
    }
    return new THREE.BufferAttribute(arr, size);
  };
  out.setAttribute('position', take('position', 3, [0, 0, 0]));
  out.setAttribute('normal', take('normal', 3, [0, 1, 0]));
  out.setAttribute('uv', take('uv', 2, [0, 0]));
  const colour = take('color', 4, [1, 1, 1, 1]);
  if (tint) {
    const c = colour.array as Float32Array;
    for (let i = 0; i < n; i++) {
      c[i * 4] *= tint.r;
      c[i * 4 + 1] *= tint.g;
      c[i * 4 + 2] *= tint.b;
    }
  }
  out.setAttribute('color', colour);
  const index = geo.getIndex();
  const idx = new Uint32Array(index ? index.count : n);
  for (let i = 0; i < idx.length; i++) idx[i] = index ? index.getX(i) : i;
  out.setIndex(new THREE.BufferAttribute(idx, 1));
  out.applyMatrix4(matrix);
  return out;
}

export type BatchSource = { object: THREE.Object3D; shadow: boolean };

/** Merges the meshes under each source into one mesh per material key, in `root`'s frame. */
export function mergeByMaterial(sources: BatchSource[], root: THREE.Object3D): THREE.Mesh[] {
  root.updateMatrixWorld(true);
  const toRoot = new THREE.Matrix4().copy(root.matrixWorld).invert();
  const groups = new Map<string, { material: THREE.Material; geos: THREE.BufferGeometry[]; shadow: boolean }>();
  for (const { object, shadow } of sources) {
    object.updateMatrixWorld(true);
    object.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh || (mesh as unknown as THREE.SkinnedMesh).isSkinnedMesh) return;
      const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      const matrix = new THREE.Matrix4().multiplyMatrices(toRoot, mesh.matrixWorld);
      const ranges = mats.length === 1 || !mesh.geometry.groups.length
        ? [{ m: mats[0], start: 0, count: Infinity }]
        : mesh.geometry.groups.map((g) => ({ m: mats[g.materialIndex ?? 0], start: g.start, count: g.count }));
      for (const { m, start, count } of ranges) {
        const plain = isPlain(m);
        const whole = normalised(mesh.geometry, matrix, plain ? (m as THREE.MeshStandardMaterial).color : undefined);
        const geo = count === Infinity ? whole : subset(whole, start, count);
        if (geo !== whole) whole.dispose();
        const key = materialKey(m, shadow);
        let g = groups.get(key);
        if (!g) {
          const material = plain ? plainMaterial(m as THREE.MeshStandardMaterial) : m;
          groups.set(key, (g = { material, geos: [], shadow }));
        }
        g.geos.push(geo);
      }
    });
  }
  const meshes: THREE.Mesh[] = [];
  for (const g of groups.values()) {
    const merged = mergeGeometries(g.geos, false);
    for (const geo of g.geos) geo.dispose();
    if (!merged) continue;
    merged.computeBoundingSphere();
    let mat = g.material;
    if (!(mat as THREE.MeshStandardMaterial).vertexColors && LIVE_MATERIALS.has(mat.name)) {
      // the game drives this exact material object (glow, wetness): keep it, just let it read colour
      (mat as THREE.MeshStandardMaterial).vertexColors = true;
      mat.needsUpdate = true;
    } else if (!(mat as THREE.MeshStandardMaterial).vertexColors) {
      // merged geometry always carries colour (white where the source had none); use a copy so meshes that
      // still share the original material without a colour attribute are not turned black
      mat = mat.clone();
      (mat as THREE.MeshStandardMaterial).vertexColors = true;
    }
    const mesh = new THREE.Mesh(merged, mat);
    mesh.castShadow = g.shadow;
    mesh.receiveShadow = true;
    mesh.matrixAutoUpdate = false;
    mesh.name = `batch:${g.material.name}`;
    meshes.push(mesh);
  }
  return meshes;
}

function plainMaterial(m: THREE.MeshStandardMaterial): THREE.MeshStandardMaterial {
  const p = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: Math.round(m.roughness * 4) / 4,
    metalness: m.metalness > 0.5 ? 1 : 0,
    side: m.side,
    vertexColors: true,
  });
  p.name = 'plain';
  return p;
}

function subset(geo: THREE.BufferGeometry, start: number, count: number): THREE.BufferGeometry {
  const out = geo.clone();
  const idx = geo.getIndex()!;
  out.setIndex(new THREE.BufferAttribute((idx.array as Uint32Array).slice(start, start + count), 1));
  return out;
}

// ---------------------------------------------------------------- registry used by <Model batch>
// Batches are kept in independent groups so that a group whose contents change often (the dishes) is
// rebuilt on its own, cheaply, without re-merging the whole world.
const registry = new Map<THREE.Object3D, { shadow: boolean; group: string }>();
const versions = new Map<string, number>();

export function registerBatch(object: THREE.Object3D, shadow: boolean, group = 'world') {
  registry.set(object, { shadow, group });
  versions.set(group, (versions.get(group) ?? 0) + 1);
}

export function unregisterBatch(object: THREE.Object3D) {
  const e = registry.get(object);
  if (!e) return;
  registry.delete(object);
  versions.set(e.group, (versions.get(e.group) ?? 0) + 1);
}

export const batchGroups = () => new Map(versions);
export const batchSources = (group: string): BatchSource[] =>
  [...registry].filter(([, e]) => e.group === group).map(([object, e]) => ({ object, shadow: e.shadow }));

import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { isPlain, materialKey, mergeByMaterial } from '../src/scene/batch';

const box = (m: THREE.Material, x: number) => {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), m);
  mesh.position.x = x;
  return mesh;
};

describe('static batching', () => {
  it('merges plain materials of the same finish into one mesh, baking each colour into the vertices', () => {
    const root = new THREE.Group();
    const red = new THREE.MeshStandardMaterial({ color: 0xff0000, roughness: 0.6 });
    const blue = new THREE.MeshStandardMaterial({ color: 0x0000ff, roughness: 0.62 });
    const a = box(red, 0);
    const b = box(blue, 5);
    root.add(a, b);
    const meshes = mergeByMaterial([{ object: a, shadow: true }, { object: b, shadow: true }], root);
    expect(meshes).toHaveLength(1);
    const pos = meshes[0].geometry.getAttribute('position');
    const col = meshes[0].geometry.getAttribute('color');
    expect(pos.count).toBe(48); // 24 vertices per box
    // first box red, second box (moved to x = 5) blue
    expect(col.getX(0)).toBeCloseTo(1);
    expect(col.getZ(0)).toBeCloseTo(0);
    expect(col.getZ(47)).toBeCloseTo(1);
    expect(pos.getX(47)).toBeGreaterThan(4);
    expect((meshes[0].material as THREE.MeshStandardMaterial).vertexColors).toBe(true);
  });

  it('keeps materials the game drives (glows, wet ground) as their own draw call and object', () => {
    const glow = new THREE.MeshStandardMaterial({ color: 0xffffff });
    glow.name = 'tube_glow';
    const plain = new THREE.MeshStandardMaterial({ color: 0x888888 });
    const root = new THREE.Group();
    const a = box(glow, 0);
    const b = box(plain, 2);
    root.add(a, b);
    const meshes = mergeByMaterial([{ object: a, shadow: true }, { object: b, shadow: true }], root);
    expect(meshes).toHaveLength(2);
    expect(meshes.some((m) => m.material === glow)).toBe(true);
    expect(isPlain(glow)).toBe(false);
  });

  it('separates finishes, shadow casters and textured recipes', () => {
    const rough = new THREE.MeshStandardMaterial({ roughness: 0.9 });
    const shiny = new THREE.MeshStandardMaterial({ roughness: 0.2, metalness: 1 });
    expect(materialKey(rough, true)).not.toBe(materialKey(shiny, true));
    expect(materialKey(rough, true)).not.toBe(materialKey(rough, false));
    const tex = new THREE.Texture();
    const woodA = new THREE.MeshStandardMaterial({ map: tex, normalMap: tex });
    const woodB = new THREE.MeshStandardMaterial({ map: new THREE.Texture(), normalMap: new THREE.Texture() });
    woodA.name = 'wood';
    woodB.name = 'wood';
    // the same baked recipe embedded in two files shares one draw call
    expect(materialKey(woodA, true)).toBe(materialKey(woodB, true));
  });

  it('respects transforms of nested groups', () => {
    const root = new THREE.Group();
    const parent = new THREE.Group();
    parent.position.set(0, 10, 0);
    parent.scale.set(2, 2, 2);
    const m = box(new THREE.MeshStandardMaterial(), 0);
    parent.add(m);
    root.add(parent);
    const [merged] = mergeByMaterial([{ object: parent, shadow: false }], root);
    merged.geometry.computeBoundingBox();
    const bb = merged.geometry.boundingBox!;
    expect(bb.min.y).toBeCloseTo(9);
    expect(bb.max.y).toBeCloseTo(11);
    expect(merged.castShadow).toBe(false);
  });
});

import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { ALL_JOINTS, buildPerson } from '../src/scene/personMesh';

async function load(name: string) {
  const buf = readFileSync(`public/models/${name}.glb`);
  const loader = new GLTFLoader();
  loader.setMeshoptDecoder(MeshoptDecoder);
  await MeshoptDecoder.ready;
  const ab = buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
  return new Promise<THREE.Object3D>((res, rej) => loader.parse(ab, '', (g) => res(g.scene), rej));
}

const MODELS = ['trucker', 'person_man', 'person_woman', 'person_student', 'person_kid', 'person_chotu'];

describe('people models', () => {
  for (const name of MODELS) {
    it(`${name}: one skinned mesh with every joint, standing about 1.7–1.9 m tall`, async () => {
      const scene = await load(name);
      const { model, rig } = buildPerson(scene, { show: [] });
      for (const j of ALL_JOINTS) expect(rig[j], j).toBeTruthy();
      const mesh = model as THREE.SkinnedMesh;
      expect(mesh.isSkinnedMesh).toBe(true);
      const box = new THREE.Box3().setFromBufferAttribute(mesh.geometry.getAttribute('position') as THREE.BufferAttribute);
      expect(box.min.y).toBeGreaterThan(-0.02);
      expect(box.max.y).toBeGreaterThan(1.6);
      expect(box.max.y).toBeLessThan(1.95);
      expect(box.max.x - box.min.x).toBeLessThan(0.75); // arms by the sides
      expect(box.max.z - box.min.z).toBeLessThan(0.5);
    });
  }

  it('optional parts appear only when chosen', async () => {
    const scene = await load('trucker');
    const bare = buildPerson(scene, { show: [] }).model as THREE.SkinnedMesh;
    const dressed = buildPerson(scene, { show: ['turban', 'beard_full', 'belly'] }).model as THREE.SkinnedMesh;
    expect(dressed.geometry.getAttribute('position').count).toBeGreaterThan(bare.geometry.getAttribute('position').count);
    const top = new THREE.Box3().setFromBufferAttribute(dressed.geometry.getAttribute('position') as THREE.BufferAttribute).max.y;
    expect(top).toBeGreaterThan(1.75); // the turban sits on top of the head
  });

  it('colours come from the look', async () => {
    const scene = await load('person_man');
    const m = buildPerson(scene, { show: [], top: '#ff0000' }).model as THREE.SkinnedMesh;
    const c = m.geometry.getAttribute('color');
    let red = 0;
    for (let i = 0; i < c.count; i++) if (c.getX(i) > 0.9 && c.getY(i) < 0.05) red++;
    expect(red).toBeGreaterThan(100);
  });
});

describe('animating faces and limbs', () => {
  const skinnedBox = (m: THREE.SkinnedMesh) => {
    m.updateMatrixWorld(true);
    m.skeleton.update();
    const v = new THREE.Vector3();
    const b = new THREE.Box3();
    for (let i = 0; i < m.geometry.getAttribute('position').count; i++) b.expandByPoint(m.getVertexPosition(i, v));
    return b;
  };

  it('blinking, talking and frowning only move the face', async () => {
    const scene = await load('person_man');
    const { model, rig } = buildPerson(scene, { show: ['hair_short'] });
    const m = model as THREE.SkinnedMesh;
    const rest = skinnedBox(m);
    rig.mouth.scale.set(1.25, 2.5, 1);
    rig.lid_L.scale.set(1, 0.16, 1);
    rig.brow_L.rotation.z = 0.35;
    const moved = skinnedBox(m);
    expect(moved.max.distanceTo(rest.max)).toBeLessThan(0.01);
    expect(moved.min.distanceTo(rest.min)).toBeLessThan(0.01);
  });

  it('bending a knee moves the foot forward, not off into space', async () => {
    const scene = await load('trucker');
    const { model, rig } = buildPerson(scene, { show: [] });
    const m = model as THREE.SkinnedMesh;
    rig.thigh_L.rotation.x = -Math.PI / 2;
    rig.shin_L.rotation.x = Math.PI / 2;
    const b = skinnedBox(m);
    expect(b.max.z).toBeGreaterThan(0.4); // the thigh sticks out in front
    expect(b.max.z).toBeLessThan(0.85); // knee, shin and shoe toe
    expect(b.min.y).toBeGreaterThan(-0.05);
  });
});

describe('variants with several materials', () => {
  it('a two-colour part (pigtails with ribbons, watch with a face) shows as one choice', async () => {
    const scene = await load('person_kid');
    const bare = buildPerson(scene, { show: [] }).model as THREE.SkinnedMesh;
    const tails = buildPerson(scene, { show: ['hair_pigtails'] }).model as THREE.SkinnedMesh;
    expect(tails.geometry.getAttribute('position').count).toBeGreaterThan(bare.geometry.getAttribute('position').count + 300);
  });
});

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

const tris = (m: THREE.SkinnedMesh) => (m.geometry.index ? m.geometry.index.count : m.geometry.getAttribute('position').count) / 3;

describe('people models', () => {
  for (const name of MODELS) {
    it(`${name}: one smoothly skinned mesh with every joint, standing about 1.7–1.9 m tall`, async () => {
      const scene = await load(name);
      const { mesh: model, rig } = buildPerson(scene, { show: [] });
      for (const j of ALL_JOINTS) expect(rig[j], j).toBeTruthy();
      const mesh = model as THREE.SkinnedMesh;
      expect(mesh.isSkinnedMesh).toBe(true);
      const box = new THREE.Box3().setFromBufferAttribute(mesh.geometry.getAttribute('position') as THREE.BufferAttribute);
      expect(box.min.y).toBeGreaterThan(-0.02);
      expect(box.min.y).toBeLessThan(0.03); // standing on the ground
      expect(box.max.y).toBeGreaterThan(1.65);
      expect(box.max.y).toBeLessThan(1.95);
      expect(box.max.x - box.min.x).toBeLessThan(0.75); // arms by the sides
      expect(box.max.z - box.min.z).toBeLessThan(0.5);
      // automatic weights: plenty of vertices are shared between two bones (soft elbows, knees, shoulders)
      const w = mesh.geometry.getAttribute('skinWeight');
      let blended = 0;
      for (let i = 0; i < w.count; i++) if (w.getX(i) < 0.85) blended++;
      expect(blended).toBeGreaterThan(500);
      // a budget that lets 25 people share the frame
      expect(tris(mesh)).toBeLessThan(19000);
    });
  }

  it('far away people use a low-detail mesh on the same skeleton, with the same parts', async () => {
    const scene = await load('person_woman');
    const { model, mesh, far } = buildPerson(scene, { show: ['dupatta', 'hair_bun'] });
    expect(far).toBeTruthy();
    expect(far!.skeleton).toBe(mesh.skeleton);
    expect(tris(far!)).toBeLessThan(tris(mesh) * 0.4);
    expect(tris(far!)).toBeGreaterThan(tris(mesh) * 0.1);
    const bare = buildPerson(scene, { show: [] }).far!;
    expect(tris(bare)).toBeLessThan(tris(far!)); // the dupatta and bun are in the far mesh too
    expect((model as THREE.LOD).isLOD).toBe(true);
    expect((model as THREE.LOD).levels.length).toBe(2);
  });

  it('optional parts appear only when chosen', async () => {
    const scene = await load('trucker');
    const bare = buildPerson(scene, { show: [] }).mesh;
    const dressed = buildPerson(scene, { show: ['turban', 'beard_full', 'belly'] }).mesh;
    expect(dressed.geometry.getAttribute('position').count).toBeGreaterThan(bare.geometry.getAttribute('position').count);
    const top = new THREE.Box3().setFromBufferAttribute(dressed.geometry.getAttribute('position') as THREE.BufferAttribute).max.y;
    expect(top).toBeGreaterThan(1.78); // the turban sits on top of the head
  });

  it('colours come from the look', async () => {
    const scene = await load('person_man');
    const m = buildPerson(scene, { show: [], top: '#ff0000' }).mesh;
    const c = m.geometry.getAttribute('color');
    let red = 0;
    for (let i = 0; i < c.count; i++) if (c.getX(i) > 0.9 && c.getY(i) < 0.05) red++;
    expect(red).toBeGreaterThan(100);
  });
});

describe('animating faces and limbs', () => {
  const skinned = (m: THREE.SkinnedMesh) => {
    let top: THREE.Object3D = m;
    while (top.parent) top = top.parent; // the bones live beside the meshes, in the LOD group
    top.updateMatrixWorld(true);
    m.skeleton.update();
    const v = new THREE.Vector3();
    return Array.from({ length: m.geometry.getAttribute('position').count }, (_, i) => m.getVertexPosition(i, v).clone());
  };
  const boxOf = (pts: THREE.Vector3[]) => new THREE.Box3().setFromPoints(pts);

  it('blinking, talking, smiling and frowning only move the face', async () => {
    const scene = await load('person_man');
    const { mesh: model, rig } = buildPerson(scene, { show: ['hair_short'] });
    const m = model as THREE.SkinnedMesh;
    const rest = skinned(m);
    rig.jaw.rotation.x = 0.25;
    rig.lid_L.rotation.x = 0.9;
    rig.lid_R.rotation.x = 0.9;
    rig.brow_L.rotation.z = 0.3;
    rig.lip_L.rotation.z = 0.35;
    rig.lip_R.rotation.z = -0.35;
    const moved = skinned(m);
    let count = 0;
    moved.forEach((p, i) => {
      if (p.distanceTo(rest[i]) > 0.002) {
        count++;
        expect(rest[i].y).toBeGreaterThan(1.45); // only the head moves
      }
    });
    expect(count).toBeGreaterThan(100); // and it does move
    expect(boxOf(moved).max.distanceTo(boxOf(rest).max)).toBeLessThan(0.01);
  });

  it('closing the eyelids brings the lids down over the eyes', async () => {
    const scene = await load('person_woman');
    const { mesh: model, rig } = buildPerson(scene, { show: [] });
    const m = model as THREE.SkinnedMesh;
    const lid = m.skeleton.bones.indexOf(rig.lid_L);
    const si = m.geometry.getAttribute('skinIndex');
    const mine = Array.from({ length: si.count }, (_, i) => i).filter((i) => si.getX(i) === lid);
    expect(mine.length).toBeGreaterThan(50);
    const rest = skinned(m);
    const eyeZ = new THREE.Vector3().setFromMatrixPosition(rig.lid_L.matrixWorld).z;
    const front = mine.filter((i) => rest[i].z > eyeZ + 0.008); // the half of the lid in front of the eye
    expect(front.length).toBeGreaterThan(10);
    const low = () => {
      const pts = skinned(m);
      return Math.min(...front.map((i) => pts[i].y));
    };
    const open = low();
    rig.lid_L.rotation.x = 1.0;
    expect(low()).toBeLessThan(open - 0.006);
  });

  it('bending a knee moves the foot forward, not off into space', async () => {
    const scene = await load('trucker');
    const { mesh: model, rig } = buildPerson(scene, { show: [] });
    const m = model as THREE.SkinnedMesh;
    rig.thigh_L.rotation.x = -Math.PI / 2;
    rig.shin_L.rotation.x = Math.PI / 2;
    const b = boxOf(skinned(m));
    expect(b.max.z).toBeGreaterThan(0.4); // the thigh sticks out in front
    expect(b.max.z).toBeLessThan(0.85); // knee, shin and shoe toe
    expect(b.min.y).toBeGreaterThan(-0.05);
  });

  it('rotations are in the character frame: x < 0 swings an arm forward, whatever the bone rest pose', async () => {
    const scene = await load('person_student');
    const { mesh: model, rig } = buildPerson(scene, { show: [] });
    const m = model as THREE.SkinnedMesh;
    const restZ = boxOf(skinned(m)).max.z;
    rig.upper_arm_R.rotation.x = -Math.PI / 2;
    const b = boxOf(skinned(m));
    expect(b.max.z).toBeGreaterThan(restZ + 0.3); // the hand points straight ahead
    rig.upper_arm_R.rotation.set(0, 0, 0);
    rig.forearm_R.rotation.x = -Math.PI / 2; // only the forearm comes up
    const f = boxOf(skinned(m));
    expect(f.max.z).toBeGreaterThan(restZ + 0.15);
    expect(f.max.z).toBeLessThan(restZ + 0.45);
  });
});

describe('variants with several materials', () => {
  it('a two-colour part (pigtails with ribbons, watch with a face) shows as one choice', async () => {
    const scene = await load('person_kid');
    const bare = buildPerson(scene, { show: [] }).mesh;
    const tails = buildPerson(scene, { show: ['hair_pigtails'] }).mesh;
    expect(tails.geometry.getAttribute('position').count).toBeGreaterThan(bare.geometry.getAttribute('position').count + 300);
  });
});

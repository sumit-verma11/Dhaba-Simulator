import { useEffect, useMemo, useRef } from 'react';
import { registerBatch, unregisterBatch } from './batch';
import { useFrame, type ThreeElements } from '@react-three/fiber';
import { useGLTF } from '@react-three/drei';
import { CuboidCollider, RigidBody } from '@react-three/rapier';
import * as THREE from 'three';
import { useGame } from '../game/store';
import { Interactable } from './Interaction';

const base = import.meta.env.BASE_URL;
const model = (name: string) => `${base}models/${name}.glb`;

// Kitchen counter along the back wall. Top surface height:
const TOP = 1.1;
const Z = 5.25;

export type Look = { color?: string; roughness?: number; metalness?: number; opacity?: number; emissive?: string; emissiveIntensity?: number };

/** A Blender model; `node` picks one named piece out of a multi-piece file (e.g. dhaba.glb's "shell").
 * `look` tints this copy (its materials are cloned once), for food and liquids whose colour follows state. */
export function Model({ name, node, look, batch, ...props }: {
  name: string;
  node?: string;
  look?: Look;
  /** static piece: merged into the world's batched meshes ('noshadow' for distant scenery, 'dishes' for
   * the stacks of thalis and glasses whose count changes often) */
  batch?: boolean | 'noshadow' | 'dishes';
} & ThreeElements['group']) {
  const { scene } = useGLTF(model(name));
  const tinted = look !== undefined;
  const { clone, mats } = useMemo(() => {
    const src = node ? scene.getObjectByName(node) : scene;
    if (!src) throw new Error(`model ${name} has no piece "${node}"`);
    const c = src.clone(true);
    const own: THREE.MeshStandardMaterial[] = [];
    c.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (mesh.isMesh) {
        // static pieces cast shadows through the batch; small loose items (food, dishes, held things) do not
        mesh.castShadow = !!batch;
        mesh.receiveShadow = true;
        if (tinted) {
          const m = (mesh.material as THREE.MeshStandardMaterial).clone();
          mesh.material = m;
          own.push(m);
        }
      }
    });
    return { clone: c, mats: own };
  }, [scene, node, name, tinted, batch]);
  const key = look ? JSON.stringify(look) : '';
  useEffect(() => {
    if (!look) return;
    for (const m of mats) {
      if (look.color) m.color.set(look.color);
      if (look.roughness !== undefined) m.roughness = look.roughness;
      if (look.metalness !== undefined) m.metalness = look.metalness;
      if (look.opacity !== undefined) {
        m.transparent = look.opacity < 1;
        m.opacity = look.opacity;
      }
      if (look.emissive) m.emissive.set(look.emissive);
      if (look.emissiveIntensity !== undefined) m.emissiveIntensity = look.emissiveIntensity;
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mats, key]);
  const wrapper = useRef<THREE.Group>(null);
  useEffect(() => {
    if (!batch || !wrapper.current) return;
    const w = wrapper.current;
    registerBatch(w, batch !== 'noshadow', batch === 'dishes' ? 'dishes' : 'world');
    return () => {
      unregisterBatch(w);
      w.visible = true;
    };
  }, [batch, clone]);
  // the clone keeps its own node transform (meshopt stores dequantisation there); props go on a wrapper
  return (
    <group ref={wrapper} {...props}>
      <primitive object={clone} />
    </group>
  );
}

/** A named material inside a Blender model (shared by every copy), for code-driven glow and colour. */
export function useModelMaterial(name: string, material: string): THREE.MeshStandardMaterial {
  const { materials } = useGLTF(model(name));
  const m = materials[material] as THREE.MeshStandardMaterial | undefined;
  if (!m) throw new Error(`model ${name} has no material "${material}"`);
  return m;
}

/** Liquid inside the patila (a Blender surface with a meniscus): level and colour follow what has been added. */
function PanContents() {
  const pan = useGame((s) => s.kitchen.pan);
  const c = pan.contents;
  if (!c.water) return null;
  const color = c.milk ? '#a5703f' : c.leaves ? '#4a2810' : '#9fc6d6';
  const level = 0.06 + (pan.cupsLeft / 4) * 0.04 + (c.milk ? 0.015 : 0);
  return <Model name="kitchen" node="liquid" position={[0, level - 0.006, 0]} scale={[0.136, 0.5, 0.136]} look={{ color, roughness: c.milk ? 0.5 : 0.15 }} />;
}

function Flame() {
  const flame = useGame((s) => s.kitchen.pan.flame);
  const ref = useRef<THREE.Mesh>(null);
  useFrame(({ clock }) => {
    if (ref.current) ref.current.scale.setScalar(1 + Math.sin(clock.elapsedTime * 30) * 0.05);
  });
  if (!flame) return null;
  return (
    <group>
      <mesh ref={ref} rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.125, 0]}>
        <torusGeometry args={[0.055, 0.012, 8, 24]} />
        <meshStandardMaterial color="#5aa0ff" emissive="#3d7dff" emissiveIntensity={6} transparent opacity={0.85} />
      </mesh>
      <pointLight position={[0, 0.2, 0]} color="#6aa8ff" intensity={0.6} distance={1.2} />
    </group>
  );
}

const STEAM_COUNT = 14;

/** Rising steam puffs; density grows with temperature. */
function Steam() {
  const ref = useRef<THREE.InstancedMesh>(null);
  const seeds = useMemo(() => Array.from({ length: STEAM_COUNT }, (_, i) => ({
    phase: i / STEAM_COUNT,
    x: (Math.sin(i * 12.9898) * 43758.5453) % 1 * 0.16 - 0.08,
    z: (Math.sin(i * 78.233) * 12345.678) % 1 * 0.16 - 0.08,
  })), []);
  const m = useMemo(() => new THREE.Matrix4(), []);
  useFrame(({ clock }) => {
    const mesh = ref.current;
    if (!mesh) return;
    const temp = useGame.getState().kitchen.pan.temp;
    const strength = THREE.MathUtils.clamp((temp - 60) / 40, 0, 1);
    seeds.forEach((s, i) => {
      const t = (clock.elapsedTime * 0.35 + s.phase) % 1;
      const scale = strength * (0.03 + t * 0.09);
      m.makeScale(scale, scale, scale);
      m.setPosition(s.x * (1 + t), 0.15 + t * 0.7, s.z * (1 + t));
      mesh.setMatrixAt(i, m);
    });
    mesh.instanceMatrix.needsUpdate = true;
    (mesh.material as THREE.MeshStandardMaterial).opacity = 0.22 * strength;
  });
  return (
    <instancedMesh ref={ref} args={[undefined, undefined, STEAM_COUNT]}>
      <sphereGeometry args={[1, 8, 6]} />
      <meshStandardMaterial color="#ffffff" transparent opacity={0} depthWrite={false} />
    </instancedMesh>
  );
}

const TRAY_SPOTS = [[-0.06, -0.05], [0.06, -0.05], [0, 0.06], [-0.08, 0.05], [0.08, 0.05], [0, -0.1], [-0.11, -0.01], [0.11, -0.01]];

/** Clean glasses on the tray; fewer as they go out to customers. */
function GlassesOnTray() {
  const clean = useGame((s) => s.kitchen.dishes.glasses);
  return (
    <>
      {TRAY_SPOTS.slice(0, clean).map(([x, z], i) => (
        <Model batch="dishes" key={i} name="chai_glass" position={[x, 0.01, z]} />
      ))}
    </>
  );
}

export function ChaiStation() {
  return (
    <group>
      {/* kitchen counter along the back wall (Blender: cement bays with pans and a sack, tiles, kadappa top) */}
      <Model batch name="kitchen" node="back_counter" position={[-3.5, 0.2, Z]} />
      <RigidBody type="fixed" colliders={false}>
        <CuboidCollider args={[2.53, (TOP - 0.2) / 2 + 0.015, 0.45]} position={[-3.5, 0.2 + (TOP - 0.2) / 2 + 0.015, Z]} />
      </RigidBody>

      {/* gas stove with the patila, and the cylinder below */}
      <group position={[-2.6, TOP + 0.03, Z]} rotation={[0, Math.PI, 0]}>
        <Model batch name="gas_stove" />
        <Interactable target="knob" position={[0.17, 0.05, 0.19]}>
          <mesh>
            <boxGeometry args={[0.12, 0.08, 0.06]} />
            <meshBasicMaterial visible={false} />
          </mesh>
        </Interactable>
        <group position={[0.17, 0, 0]}>
          <Flame />
          <Interactable target="patila" position={[0, 0.135, 0]}>
            <Model name="patila" />
            <PanContents />
            <mesh position={[0, 0.08, 0]}>
              <cylinderGeometry args={[0.17, 0.17, 0.18, 12]} />
              <meshBasicMaterial visible={false} />
            </mesh>
          </Interactable>
          <group position={[0, 0.135, 0]}>
            <Steam />
          </group>
        </group>
      </group>
      <Model batch name="gas_cylinder" position={[-1.4, 0.2, Z + 0.1]} />

      {/* ingredients */}
      <Interactable target="leaves" position={[-4.7, TOP + 0.03, Z + 0.1]}>
        <Model batch name="kitchen" node="jar_patti" />
      </Interactable>
      <Interactable target="sugar" position={[-4.4, TOP + 0.03, Z + 0.1]}>
        <Model batch name="kitchen" node="jar_cheeni" />
      </Interactable>
      <Interactable target="ginger" position={[-4.05, TOP + 0.03, Z + 0.05]}>
        <Model batch name="kitchen" node="ginger_basket" />
      </Interactable>
      <Interactable target="milk" position={[-5.3, TOP + 0.03, Z + 0.1]}>
        <Model batch name="milk_can" />
      </Interactable>
      <Interactable target="water" position={[-6.5, 0.2, Z - 0.3]}>
        <Model batch name="kitchen" node="water_matka" />
      </Interactable>

      {/* glasses on a steel tray */}
      <Interactable target="glasses" position={[-1.7, TOP + 0.03, Z - 0.05]}>
        <Model batch name="kitchen" node="glass_tray" />
        <GlassesOnTray />
        <mesh position={[0, 0.06, 0]}>
          <boxGeometry args={[0.36, 0.14, 0.36]} />
          <meshBasicMaterial visible={false} />
        </mesh>
      </Interactable>
    </group>
  );
}

['gas_stove', 'patila', 'gas_cylinder', 'milk_can', 'chai_glass', 'kitchen', 'dhaba'].forEach((n) => useGLTF.preload(model(n)));

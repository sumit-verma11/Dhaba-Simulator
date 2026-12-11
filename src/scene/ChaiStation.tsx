import { useMemo, useRef } from 'react';
import { useFrame, type ThreeElements } from '@react-three/fiber';
import { useGLTF } from '@react-three/drei';
import { RigidBody } from '@react-three/rapier';
import * as THREE from 'three';
import { useGame } from '../game/store';
import { Interactable } from './Interaction';
import { usePbr } from './materials';
import { palette } from './palette';

const base = import.meta.env.BASE_URL;
const model = (name: string) => `${base}models/${name}.glb`;

// Kitchen counter along the back wall. Top surface height:
const TOP = 1.1;
const Z = 5.25;

/** A Blender model; `node` picks one named piece out of a multi-piece file (e.g. dhaba.glb's "shell"). */
export function Model({ name, node, ...props }: { name: string; node?: string } & ThreeElements['group']) {
  const { scene } = useGLTF(model(name));
  const clone = useMemo(() => {
    const src = node ? scene.getObjectByName(node) : scene;
    if (!src) throw new Error(`model ${name} has no piece "${node}"`);
    const c = src.clone(true);
    c.traverse((o) => {
      if ((o as THREE.Mesh).isMesh) {
        o.castShadow = true;
        o.receiveShadow = true;
      }
    });
    return c;
  }, [scene, node, name]);
  return <primitive object={clone} {...props} />;
}

/** A named material inside a Blender model (shared by every copy), for code-driven glow and colour. */
export function useModelMaterial(name: string, material: string): THREE.MeshStandardMaterial {
  const { materials } = useGLTF(model(name));
  const m = materials[material] as THREE.MeshStandardMaterial | undefined;
  if (!m) throw new Error(`model ${name} has no material "${material}"`);
  return m;
}

/** Liquid inside the patila: level and colour follow what has been added. */
function PanContents() {
  const pan = useGame((s) => s.kitchen.pan);
  const c = pan.contents;
  if (!c.water) return null;
  const color = c.milk ? '#a5703f' : c.leaves ? '#4a2810' : '#9fc6d6';
  const level = 0.06 + (pan.cupsLeft / 4) * 0.04 + (c.milk ? 0.015 : 0);
  return (
    <mesh position={[0, level, 0]} rotation={[-Math.PI / 2, 0, 0]}>
      <circleGeometry args={[0.138, 32]} />
      <meshStandardMaterial color={color} roughness={0.45} envMapIntensity={0.3} />
    </mesh>
  );
}

/** Blue gas flame ring under the pan. */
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

function Jar({ color, label }: { color: string; label: string }) {
  return (
    <group>
      <mesh position={[0, 0.11, 0]} castShadow>
        <cylinderGeometry args={[0.075, 0.075, 0.22, 20]} />
        <meshStandardMaterial color="#dfeee8" transparent opacity={0.35} roughness={0.05} />
      </mesh>
      <mesh position={[0, 0.07, 0]}>
        <cylinderGeometry args={[0.068, 0.068, 0.13, 20]} />
        <meshStandardMaterial color={color} roughness={0.9} />
      </mesh>
      <mesh position={[0, 0.235, 0]} castShadow>
        <cylinderGeometry args={[0.08, 0.08, 0.03, 20]} />
        <meshStandardMaterial color="#c0392b" roughness={0.5} />
      </mesh>
      <mesh position={[0, 0.12, 0.077]} name={label}>
        <planeGeometry args={[0.09, 0.05]} />
        <meshStandardMaterial color="#f5ecd6" />
      </mesh>
    </group>
  );
}

function GingerBasket() {
  return (
    <group>
      <mesh position={[0, 0.04, 0]} castShadow>
        <cylinderGeometry args={[0.13, 0.1, 0.08, 16, 1, true]} />
        <meshStandardMaterial color={palette.rope} roughness={1} side={THREE.DoubleSide} />
      </mesh>
      {[[-0.04, 0.03], [0.04, -0.02], [0, 0.05], [0.05, 0.04]].map(([x, z], i) => (
        <mesh key={i} position={[x, 0.07, z]} rotation={[0, i, 0.4]} scale={[1.6, 0.8, 1]}>
          <sphereGeometry args={[0.03, 8, 6]} />
          <meshStandardMaterial color="#c9a46a" roughness={1} />
        </mesh>
      ))}
    </group>
  );
}

function Matka() {
  return (
    <group>
      <mesh position={[0, 0.32, 0]} scale={[1, 0.95, 1]} castShadow>
        <sphereGeometry args={[0.3, 24, 16]} />
        <meshStandardMaterial color={palette.clay} roughness={0.95} />
      </mesh>
      <mesh position={[0, 0.62, 0]} castShadow>
        <cylinderGeometry args={[0.1, 0.13, 0.1, 20]} />
        <meshStandardMaterial color={palette.clay} roughness={0.95} />
      </mesh>
      {/* steel lid with a lota on top */}
      <mesh position={[0, 0.68, 0]}>
        <cylinderGeometry args={[0.13, 0.13, 0.015, 20]} />
        <meshStandardMaterial color={palette.steel} metalness={0.9} roughness={0.25} />
      </mesh>
      {/* iron ring stand */}
      <mesh position={[0, 0.06, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <torusGeometry args={[0.18, 0.02, 8, 24]} />
        <meshStandardMaterial color="#3b3632" metalness={0.7} roughness={0.6} />
      </mesh>
    </group>
  );
}

const TRAY_SPOTS = [[-0.06, -0.05], [0.06, -0.05], [0, 0.06], [-0.08, 0.05], [0.08, 0.05], [0, -0.1], [-0.11, -0.01], [0.11, -0.01]];

/** Clean glasses on the tray; fewer as they go out to customers. */
function GlassesOnTray() {
  const clean = useGame((s) => s.kitchen.dishes.glasses);
  return (
    <>
      {TRAY_SPOTS.slice(0, clean).map(([x, z], i) => (
        <Model key={i} name="chai_glass" position={[x, 0.01, z]} />
      ))}
    </>
  );
}

export function ChaiStation() {
  const plaster = usePbr('plaster', [2, 1], { tint: '#e8dcc4' });
  return (
    <group>
      {/* kitchen counter */}
      <RigidBody type="fixed" colliders="cuboid">
        <mesh position={[-3.5, 0.2 + (TOP - 0.2) / 2, Z]} castShadow receiveShadow material={plaster}>
          <boxGeometry args={[5, TOP - 0.2, 0.85]} />
        </mesh>
      </RigidBody>
      <mesh position={[-3.5, TOP + 0.015, Z]} receiveShadow>
        <boxGeometry args={[5.05, 0.03, 0.9]} />
        <meshStandardMaterial color="#5b5b58" roughness={0.35} />
      </mesh>

      {/* gas stove with the patila, and the cylinder below */}
      <group position={[-2.6, TOP + 0.03, Z]} rotation={[0, Math.PI, 0]}>
        <Model name="gas_stove" />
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
      <Model name="gas_cylinder" position={[-1.4, 0.2, Z + 0.1]} />

      {/* ingredients */}
      <Interactable target="leaves" position={[-4.7, TOP + 0.03, Z + 0.1]}>
        <Jar color="#3b2414" label="chai patti" />
      </Interactable>
      <Interactable target="sugar" position={[-4.4, TOP + 0.03, Z + 0.1]}>
        <Jar color="#f4f1ea" label="cheeni" />
      </Interactable>
      <Interactable target="ginger" position={[-4.05, TOP + 0.03, Z + 0.05]}>
        <GingerBasket />
      </Interactable>
      <Interactable target="milk" position={[-5.3, TOP + 0.03, Z + 0.1]}>
        <Model name="milk_can" />
      </Interactable>
      <Interactable target="water" position={[-6.5, 0.2, Z - 0.3]}>
        <Matka />
      </Interactable>

      {/* glasses on a steel tray */}
      <Interactable target="glasses" position={[-1.7, TOP + 0.03, Z - 0.05]}>
        <mesh position={[0, 0.005, 0]}>
          <cylinderGeometry args={[0.16, 0.16, 0.01, 24]} />
          <meshStandardMaterial color={palette.steel} metalness={0.9} roughness={0.3} />
        </mesh>
        <GlassesOnTray />
        <mesh position={[0, 0.06, 0]}>
          <boxGeometry args={[0.36, 0.14, 0.36]} />
          <meshBasicMaterial visible={false} />
        </mesh>
      </Interactable>
    </group>
  );
}

['gas_stove', 'patila', 'gas_cylinder', 'milk_can', 'chai_glass'].forEach((n) => useGLTF.preload(model(n)));

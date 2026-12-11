import { CuboidCollider, RigidBody } from '@react-three/rapier';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { fx } from './weatherFx';
import { usePbr } from './materials';
import { palette } from './palette';
import { BAYS, BAY_Z, HIGHWAY_Z } from './layout';

// Walkable plot around the dhaba (80 x 60 m). The player cannot leave it.
const PLOT = { minX: -40, maxX: 40, minZ: -26, maxZ: 34 };
const WET = new THREE.Color('#6e5a44');

function Field({ position, size, color }: { position: [number, number]; size: [number, number]; color: string }) {
  return (
    <mesh rotation={[-Math.PI / 2, 0, 0]} position={[position[0], -0.02, position[1]]}>
      <planeGeometry args={size} />
      <meshStandardMaterial color={color} roughness={1} />
    </mesh>
  );
}

export function Ground() {
  const cx = (PLOT.minX + PLOT.maxX) / 2;
  const cz = (PLOT.minZ + PLOT.maxZ) / 2;
  const w = PLOT.maxX - PLOT.minX;
  const d = PLOT.maxZ - PLOT.minZ;
  const dirt = usePbr('dirt', [20, 15], { tint: '#ffe9cc' });
  const lot = usePbr('dirt', [12, 4], { tint: '#d9c2a2' });
  // wet earth: darker and with a sheen
  useFrame(() => {
    const w = fx.wetness;
    dirt.color.set('#ffe9cc').lerp(WET, w * 0.55);
    lot.color.set('#d9c2a2').lerp(WET, w * 0.6);
    dirt.roughness = 1 - 0.45 * w;
    lot.roughness = 1 - 0.5 * w;
  });
  return (
    <group>
      <RigidBody type="fixed" colliders={false}>
        {/* walkable ground */}
        <CuboidCollider args={[200, 0.5, 200]} position={[0, -0.5, 0]} />
        {/* invisible plot edges (later disguised as fences, a ditch and parked trucks) */}
        <CuboidCollider args={[w / 2, 3, 0.5]} position={[cx, 3, PLOT.minZ]} />
        <CuboidCollider args={[w / 2, 3, 0.5]} position={[cx, 3, PLOT.maxZ]} />
        <CuboidCollider args={[0.5, 3, d / 2]} position={[PLOT.minX, 3, cz]} />
        <CuboidCollider args={[0.5, 3, d / 2]} position={[PLOT.maxX, 3, cz]} />
      </RigidBody>

      {/* dusty plot and the darker parking lot */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[cx, 0, cz]} receiveShadow material={dirt}>
        <planeGeometry args={[w, d]} />
      </mesh>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.005, (HIGHWAY_Z - 6) / 2]} receiveShadow material={lot}>
        <planeGeometry args={[66, 16]} />
      </mesh>

      {/* painted parking bay lines */}
      {[...BAYS.map((x) => x - 3.4), ...BAYS.map((x) => x + 3.4)].map((x, i) => (
        <mesh key={i} position={[x, 0.012, BAY_Z]} rotation={[-Math.PI / 2, 0, 0]}>
          <planeGeometry args={[0.15, 8]} />
          <meshStandardMaterial color="#e8e0cc" roughness={0.9} />
        </mesh>
      ))}

      {/* mustard and wheat fields beyond the plot */}
      <Field position={[0, 120]} size={[600, 180]} color={palette.mustard} />
      <Field position={[0, -130]} size={[600, 190]} color={palette.wheat} />
      <Field position={[-170, 0]} size={[260, 120]} color={palette.wheat} />
      <Field position={[170, 0]} size={[260, 120]} color={palette.mustard} />
    </group>
  );
}

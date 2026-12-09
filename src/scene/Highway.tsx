import { useLayoutEffect, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { usePbr } from './materials';
import { palette } from './palette';

export const HIGHWAY_Z = -30;
const ROAD_LENGTH = 600;
const LANE_OFFSET = 2;
const DASH_COUNT = 100;

function LaneDashes() {
  const ref = useRef<THREE.InstancedMesh>(null);
  useLayoutEffect(() => {
    const mesh = ref.current;
    if (!mesh) return;
    const m = new THREE.Matrix4();
    for (let i = 0; i < DASH_COUNT; i++) {
      m.makeTranslation(-ROAD_LENGTH / 2 + i * 6, 0.021, HIGHWAY_Z);
      mesh.setMatrixAt(i, m);
    }
    mesh.instanceMatrix.needsUpdate = true;
  }, []);
  return (
    <instancedMesh ref={ref} args={[undefined, undefined, DASH_COUNT]}>
      <boxGeometry args={[3, 0.01, 0.15]} />
      <meshStandardMaterial color={palette.roadPaint} />
    </instancedMesh>
  );
}

type TruckSpec = { color: string; lane: 1 | -1; speed: number; offset: number };

const TRUCKS: TruckSpec[] = [
  { color: palette.truckRed, lane: 1, speed: 14, offset: 280 },
  { color: palette.truckBlue, lane: -1, speed: 12, offset: 120 },
  { color: palette.truckYellow, lane: 1, speed: 16, offset: 60 },
  { color: palette.truckBlue, lane: -1, speed: 11, offset: 380 },
];

function Truck({ spec }: { spec: TruckSpec }) {
  const ref = useRef<THREE.Group>(null);
  useFrame(({ clock }) => {
    if (!ref.current) return;
    const travelled = (clock.elapsedTime * spec.speed + spec.offset) % ROAD_LENGTH;
    const x = spec.lane === 1 ? -ROAD_LENGTH / 2 + travelled : ROAD_LENGTH / 2 - travelled;
    ref.current.position.set(x, 0, HIGHWAY_Z + spec.lane * LANE_OFFSET);
    ref.current.rotation.y = spec.lane === 1 ? 0 : Math.PI;
  });
  return (
    <group ref={ref}>
      {/* cargo body */}
      <mesh position={[-1.2, 1.9, 0]} castShadow>
        <boxGeometry args={[5.5, 2.6, 2.4]} />
        <meshStandardMaterial color={spec.color} roughness={0.6} />
      </mesh>
      {/* cab */}
      <mesh position={[2.6, 1.5, 0]} castShadow>
        <boxGeometry args={[1.8, 2.1, 2.3]} />
        <meshStandardMaterial color="#e8e2d0" roughness={0.5} />
      </mesh>
      {/* headlights */}
      {[0.8, -0.8].map((z) => (
        <mesh key={z} position={[3.51, 0.9, z]}>
          <boxGeometry args={[0.02, 0.2, 0.3]} />
          <meshStandardMaterial color="#fff6d0" emissive="#fff6d0" emissiveIntensity={4} />
        </mesh>
      ))}
      {/* wheels */}
      {[-3, -1.6, 2.6].map((wx) =>
        [-1.15, 1.15].map((wz) => (
          <mesh key={`${wx}${wz}`} position={[wx, 0.5, wz]} rotation={[Math.PI / 2, 0, 0]}>
            <cylinderGeometry args={[0.5, 0.5, 0.3, 14]} />
            <meshStandardMaterial color="#1c1c1c" />
          </mesh>
        )),
      )}
    </group>
  );
}

export function Highway() {
  const asphalt = usePbr('asphalt', [ROAD_LENGTH / 6, 1.5]);
  return (
    <group>
      <mesh position={[0, 0.01, HIGHWAY_Z]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow material={asphalt}>
        <planeGeometry args={[ROAD_LENGTH, 9]} />
      </mesh>
      <LaneDashes />
      {TRUCKS.map((t, i) => (
        <Truck key={i} spec={t} />
      ))}
    </group>
  );
}

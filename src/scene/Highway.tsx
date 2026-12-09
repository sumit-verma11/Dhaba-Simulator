import { useLayoutEffect, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { usePbr } from './materials';
import { palette } from './palette';

import { HIGHWAY_Z } from './layout';
import { TruckModel } from './Trucks';

export { HIGHWAY_Z };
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

/** Background traffic: trucks thundering past on the highway. */
function Truck({ spec, look }: { spec: TruckSpec; look: number }) {
  const ref = useRef<THREE.Group>(null);
  useFrame(({ clock }) => {
    if (!ref.current) return;
    const travelled = (clock.elapsedTime * spec.speed + spec.offset) % ROAD_LENGTH;
    const x = spec.lane === 1 ? -ROAD_LENGTH / 2 + travelled : ROAD_LENGTH / 2 - travelled;
    ref.current.position.set(x, 0, HIGHWAY_Z + spec.lane * LANE_OFFSET);
    ref.current.rotation.y = spec.lane === 1 ? Math.PI / 2 : -Math.PI / 2;
  });
  return (
    <group ref={ref}>
      <TruckModel look={look} />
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
        <Truck key={i} spec={t} look={i + 2} />
      ))}
    </group>
  );
}

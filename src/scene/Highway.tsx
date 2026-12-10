import { useLayoutEffect, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { usePbr } from './materials';
import { palette } from './palette';

import { HIGHWAY_Z } from './layout';
import { LANE_OFFSET } from '../game/geometry';
import { BikeRiders, Headlights, VehicleModel } from './Trucks';
import { useGame } from '../game/store';

export { HIGHWAY_Z };
const ROAD_LENGTH = 600;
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

/** One vehicle of background traffic, placed each frame from the traffic simulation. */
function TrafficVehicle({ id }: { id: number }) {
  const ref = useRef<THREE.Group>(null);
  const car = useGame.getState().traffic.cars.find((c) => c.id === id)!;
  useFrame(() => {
    const c = useGame.getState().traffic.cars.find((x) => x.id === id);
    if (!ref.current || !c) return;
    ref.current.position.set(c.x, 0, HIGHWAY_Z + c.lane * LANE_OFFSET);
    ref.current.rotation.y = c.lane === 1 ? Math.PI / 2 : -Math.PI / 2;
  });
  return (
    <group ref={ref}>
      <VehicleModel kind={car.kind} look={car.look} />
      {car.kind === 'bike' && <BikeRiders look={car.look} count={1} />}
      <Headlights kind={car.kind} />
    </group>
  );
}

export function Highway() {
  const asphalt = usePbr('asphalt', [ROAD_LENGTH / 6, 1.5]);
  const ids = useGame((s) => s.traffic.cars.map((c) => c.id).join(',')).split(',').map(Number);
  return (
    <group>
      <mesh position={[0, 0.01, HIGHWAY_Z]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow material={asphalt}>
        <planeGeometry args={[ROAD_LENGTH, 9]} />
      </mesh>
      <LaneDashes />
      {ids.map((id) => (
        <TrafficVehicle key={id} id={id} />
      ))}
    </group>
  );
}

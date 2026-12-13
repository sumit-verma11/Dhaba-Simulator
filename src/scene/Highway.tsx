import { useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { Model } from './ChaiStation';

import { HIGHWAY_Z } from './layout';
import { LANE_OFFSET } from '../game/geometry';
import { BikeRiders, Headlights, VehicleModel } from './Trucks';
import { useGame } from '../game/store';

export { HIGHWAY_Z };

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
      <VehicleModel kind={car.kind} look={car.look} shadow={false} />
      {car.kind === 'bike' && <BikeRiders look={car.look} count={1} />}
      <Headlights kind={car.kind} />
    </group>
  );
}

export function Highway() {
  const ids = useGame((s) => s.traffic.cars.map((c) => c.id).join(',')).split(',').map(Number);
  return (
    <group>
      {/* carriageway, shoulders, patches, dashes, edge lines and verges (Blender terrain) */}
      <Model batch="noshadow" name="terrain" node="road" />
      {ids.map((id) => (
        <TrafficVehicle key={id} id={id} />
      ))}
    </group>
  );
}

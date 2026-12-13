import { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { useGLTF } from '@react-three/drei';
import * as THREE from 'three';
import { useGame } from '../game/store';
import { RAJU } from '../game/pantry';
import { Model } from './ChaiStation';
import { HIGHWAY_Z } from './layout';
import { pose, usePerson } from './People';
import { useWet } from './wetness';
import { RAJU_LOOK } from './looks';

const base = import.meta.env.BASE_URL;
const ARRIVE = RAJU.hour * 60; // he reaches the kitchen door at 7:00
const DRIVE_MIN = 8; // game minutes on the road each way
const STAY_MIN = 9;
const PARK: [number, number] = [9.4, -2.2]; // beside the east end of the dhaba, near the kitchen
const ROAD: [number, number] = [9.4, HIGHWAY_Z + 2];

/** Raju Doodhwala rides in on his motorbike with two milk cans every morning at seven. */
export function RajuVisit() {
  const litres = useGame((s) => s.kitchen.pantry.rajuLitres);
  const { scene } = useGLTF(`${base}models/motorbike.glb`);
  const bike = useMemo(() => {
    const c = new THREE.Group();
    c.add(scene.getObjectByName('motorbike')!.clone(true)); // the detailed piece (he is always close by)
    c.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.isMesh) m.castShadow = true;
    });
    return c;
  }, [scene]);
  const { model: raju, rig } = usePerson('trucker', RAJU_LOOK);
  useWet(raju);
  const group = useRef<THREE.Group>(null);
  const rider = useRef<THREE.Group>(null);

  useFrame(({ clock }) => {
    const g = group.current;
    const r = rider.current;
    if (!g || !r) return;
    const m = useGame.getState().minutes;
    const start = ARRIVE - DRIVE_MIN;
    const end = ARRIVE + STAY_MIN + DRIVE_MIN;
    g.visible = litres > 0 && m >= start && m <= end;
    if (!g.visible) return;
    const t = clock.elapsedTime;
    let k: number; // 0 on the road, 1 at the kitchen
    if (m < ARRIVE) k = 1 - (ARRIVE - m) / DRIVE_MIN;
    else if (m < ARRIVE + STAY_MIN) k = 1;
    else k = 1 - (m - ARRIVE - STAY_MIN) / DRIVE_MIN;
    const eased = k * k * (3 - 2 * k);
    const leaving = m >= ARRIVE + STAY_MIN;
    g.position.set(ROAD[0] + (PARK[0] - ROAD[0]) * eased, 0, ROAD[1] + (PARK[1] - ROAD[1]) * eased);
    g.rotation.y = leaving ? Math.PI : 0;
    const parked = m >= ARRIVE && m < ARRIVE + STAY_MIN;
    if (parked) {
      // off the bike, standing by it with his can
      r.position.set(-0.7, 0, 0.2);
      r.rotation.y = -Math.PI / 2;
      pose(rig, 'stand', t, 5);
    } else {
      r.position.set(0, 0.16, 0.15);
      r.rotation.y = 0;
      pose(rig, 'sit', t, 5);
      rig.upper_arm_L.rotation.x = -1.1;
      rig.upper_arm_R.rotation.x = -1.1;
      rig.forearm_L.rotation.x = -0.2;
      rig.forearm_R.rotation.x = -0.2;
    }
  });

  return (
    <group ref={group} visible={false}>
      <primitive object={bike} />
      {/* two big aluminium milk cans hung either side of the carrier */}
      <Model name="milk_can" position={[-0.34, 0.25, 0.78]} scale={1.05} />
      <Model name="milk_can" position={[0.34, 0.25, 0.78]} scale={1.05} />
      <group ref={rider}>
        <primitive object={raju} />
      </group>
    </group>
  );
}

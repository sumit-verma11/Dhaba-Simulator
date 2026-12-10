// Dev/test helper (?lineup): every kind of person standing in a row for close-up screenshots.
import { useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { pose, usePerson, type Look, type PersonModel } from './People';
import { BALLU, CHOTU_LOOK, RAJU_LOOK, VLOGGER, kidLook, manLook, studentLook, truckerLook, womanLook } from './looks';

const ROW: { model: PersonModel; look: Look; scale: number }[] = [
  { model: 'trucker', look: truckerLook(3), scale: 1 },
  { model: 'trucker', look: BALLU, scale: 1.04 },
  { model: 'trucker', look: { ...truckerLook(8), show: ['cap', 'moustache', 'watch'] }, scale: 0.98 },
  { model: 'trucker', look: RAJU_LOOK, scale: 1 },
  { model: 'person_man', look: { ...manLook(4), show: ['hair_short'] }, scale: 1 },
  { model: 'person_woman', look: womanLook(2), scale: 0.95 },
  { model: 'person_kid', look: kidLook(1), scale: 0.62 },
  { model: 'person_kid', look: { ...kidLook(5), show: ['hair_pigtails'] }, scale: 0.6 },
  { model: 'person_student', look: studentLook(6), scale: 1 },
  { model: 'person_woman', look: VLOGGER, scale: 0.98 },
  { model: 'person_chotu', look: CHOTU_LOOK, scale: 0.9 },
];

function Stand({ model, look, scale, x }: { model: PersonModel; look: Look; scale: number; x: number }) {
  const { model: m, rig } = usePerson(model, look);
  const g = useRef<THREE.Group>(null);
  useFrame(({ clock }) => {
    pose(rig, 'stand', clock.elapsedTime, x * 3, false, false, x > 0 ? 'happy' : 'neutral');
    rig.head.rotation.y = 0;
  });
  return (
    <group ref={g} position={[x, 0.2, -6.0]} rotation={[0, Math.PI, 0]} scale={scale}>
      <primitive object={m} />
    </group>
  );
}

export function Lineup() {
  return (
    <group>
      {ROW.map((p, i) => (
        <Stand key={i} {...p} x={(i - (ROW.length - 1) / 2) * 0.75} />
      ))}
    </group>
  );
}

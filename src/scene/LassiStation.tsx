import { useGLTF } from '@react-three/drei';
import { CuboidCollider, RigidBody } from '@react-three/rapier';
import { useGame } from '../game/store';
import { LASSI_SERVINGS } from '../game/lassi';
import { Model } from './ChaiStation';
import { Interactable } from './Interaction';
import { palette } from './palette';

const base = import.meta.env.BASE_URL;

// The matka stands on a stool at the east end of the serving counter; malai sits on the counter.
export const MATKA: [number, number, number] = [1.75, 0.2, 1.35];
export const MALAI: [number, number, number] = [0.8, 1.04, 1.05];

/** What is inside the matka: dahi, then frothy lassi going down glass by glass. */
function MatkaContents() {
  const m = useGame((s) => s.kitchen.matka);
  if (!m.curd && m.servings === 0) return null;
  const level = m.servings > 0 ? 0.3 + (m.servings / LASSI_SERVINGS) * 0.16 : 0.34;
  return (
    <mesh position={[0, level, 0]} rotation={[-Math.PI / 2, 0, 0]}>
      <circleGeometry args={[0.2, 24]} />
      <meshStandardMaterial color={m.servings > 0 ? '#fffdf5' : '#f2ecdc'} roughness={m.servings > 0 ? 0.5 : 0.8} />
    </mesh>
  );
}

export function LassiStation() {
  const open = useGame((s) => s.kitchen.rules.menu.includes('lassi'));
  return (
    <group>
      {/* wooden stool */}
      <RigidBody type="fixed" colliders={false} position={MATKA}>
        <CuboidCollider args={[0.28, 0.4, 0.28]} position={[0, 0.4, 0]} />
        <mesh position={[0, 0.17, 0]} castShadow receiveShadow>
          <boxGeometry args={[0.5, 0.34, 0.5]} />
          <meshStandardMaterial color={palette.wood} roughness={0.8} />
        </mesh>
      </RigidBody>
      <Interactable target="matka" position={[MATKA[0], MATKA[1] + 0.34, MATKA[2]]}>
        <Model name="matka" />
        <MatkaContents />
        {!open && (
          <mesh position={[0, 0.58, 0]}>
            <cylinderGeometry args={[0.16, 0.16, 0.02, 20]} />
            <meshStandardMaterial color="#8d6e63" roughness={1} />
          </mesh>
        )}
      </Interactable>
      {open && (
        <Interactable target="malai" position={MALAI}>
          <mesh position={[0, 0.03, 0]} castShadow>
            <cylinderGeometry args={[0.08, 0.06, 0.06, 18]} />
            <meshStandardMaterial color="#cfd3d6" metalness={1} roughness={0.25} />
          </mesh>
          <mesh position={[0, 0.058, 0]} rotation={[-Math.PI / 2, 0, 0]}>
            <circleGeometry args={[0.072, 18]} />
            <meshStandardMaterial color="#fff3cf" roughness={0.7} />
          </mesh>
        </Interactable>
      )}
    </group>
  );
}

useGLTF.preload(`${base}models/matka.glb`);

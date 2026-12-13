import { useGLTF } from '@react-three/drei';
import { CuboidCollider, RigidBody } from '@react-three/rapier';
import { useGame } from '../game/store';
import { LASSI_SERVINGS } from '../game/lassi';
import { Model } from './ChaiStation';
import { Interactable } from './Interaction';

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
    <Model name="kitchen" node="liquid" position={[0, level - 0.006, 0]} scale={[0.2, 0.5, 0.2]}
      look={{ color: m.servings > 0 ? '#fffdf5' : '#f2ecdc', roughness: m.servings > 0 ? 0.5 : 0.8 }} />
  );
}

export function LassiStation() {
  const open = useGame((s) => s.kitchen.rules.menu.includes('lassi'));
  return (
    <group>
      {/* wooden stool */}
      <RigidBody type="fixed" colliders={false} position={MATKA}>
        <CuboidCollider args={[0.28, 0.4, 0.28]} position={[0, 0.4, 0]} />
        <Model batch name="kitchen" node="patra" />
      </RigidBody>
      <Interactable target="matka" position={[MATKA[0], MATKA[1] + 0.34, MATKA[2]]}>
        <Model batch name="matka" />
        <MatkaContents />
        {/* muslin tied over the mouth until lassi is on the menu */}
        {!open && <Model name="kitchen" node="matka_cloth" position={[0, 0.58, 0]} />}
      </Interactable>
      {open && (
        <Interactable target="malai" position={MALAI}>
          <Model batch name="kitchen" node="malai_bowl" />
        </Interactable>
      )}
    </group>
  );
}

useGLTF.preload(`${base}models/matka.glb`);

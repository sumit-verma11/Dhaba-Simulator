import { useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { useGLTF } from '@react-three/drei';
import { CuboidCollider, RigidBody } from '@react-three/rapier';
import * as THREE from 'three';
import { useGame } from '../game/store';
import { sideState, type SideState } from '../game/paratha';
import { Model } from './ChaiStation';
import { Interactable } from './Interaction';

const base = import.meta.env.BASE_URL;

// The paratha counter runs along the west wall of the kitchen.
const X = -7.3;
const TOP = 1.0;
export const PARATHA_SPOTS = {
  dough: [X, TOP, 3.45] as [number, number, number],
  aloo: [X, TOP, 2.95] as [number, number, number],
  belan: [X, TOP, 2.45] as [number, number, number],
  tawa: [X, TOP, 1.85] as [number, number, number],
  ghee: [X - 0.25, TOP, 1.35] as [number, number, number],
  makkhan: [X + 0.15, TOP, 1.35] as [number, number, number],
};

const SIDE_COLOUR: Record<SideState, string> = { raw: '#efdcb0', light: '#e2c27f', golden: '#c98a3c', dark: '#7a4a22', burnt: '#2b1a10' };

/** Parathas on the tawa, coloured by the side facing up; a ghee sheen once brushed. */
function TawaParathas() {
  const tawa = useGame((s) => s.kitchen.tawa);
  const smoke = useRef<THREE.Mesh>(null);
  useFrame(({ clock }) => {
    const m = smoke.current;
    if (!m) return;
    const burning = tawa.parathas.some((p) => sideState(p.down) === 'burnt' || sideState(p.down) === 'dark');
    m.visible = burning;
    const k = (clock.elapsedTime * 0.8) % 1;
    m.position.y = 0.2 + k * 0.5;
    m.scale.setScalar(0.6 + k);
    (m.material as THREE.MeshStandardMaterial).opacity = 0.5 * (1 - k);
  });
  return (
    <group position={[0, 0.18, 0]}>
      {tawa.parathas.map((p, i) => (
        <group key={i} position={[0, 0.004 + i * 0.012, tawa.parathas.length > 1 ? (i - 0.5) * 0.12 : 0]}>
          <Model name="kitchen" node="paratha" rotation={[0, i, 0]}
            look={{ color: SIDE_COLOUR[sideState(p.up)], roughness: p.ghee ? 0.25 : 0.85, metalness: p.ghee ? 0.15 : 0 }} />
          {/* the underside peeks out as a rim when it is darker than the top */}
          <Model name="kitchen" node="paratha_rim" look={{ color: SIDE_COLOUR[sideState(p.down)] }} />
        </group>
      ))}
      <mesh ref={smoke} visible={false}>
        <sphereGeometry args={[0.08, 10, 8]} />
        <meshStandardMaterial color="#555" transparent opacity={0.4} depthWrite={false} />
      </mesh>
      {tawa.parathas.length > 0 && <pointLight position={[0, -0.08, 0]} color="#5b8cff" intensity={0.5} distance={0.8} />}
    </group>
  );
}

/** A gamchha thrown over the paratha things until Bauji teaches parathas. */
function Cover() {
  return <Model batch name="kitchen" node="cover_cloth" position={[X, TOP, 2.45]} />;
}

export function ParathaStation() {
  const open = useGame((s) => s.kitchen.rules.menu.includes('paratha'));
  const aloo = useGame((s) => s.kitchen.pantry.stock.aloo);
  return (
    <group>
      {/* counter along the west wall (Blender; its open bays face the kitchen, +x) */}
      <Model batch name="kitchen" node="paratha_counter" position={[X, 0.2, 2.5]} rotation={[0, -Math.PI / 2, 0]} />
      <RigidBody type="fixed" colliders={false}>
        <CuboidCollider args={[0.42, (TOP - 0.2) / 2 + 0.015, 1.33]} position={[X, 0.2 + (TOP - 0.2) / 2 + 0.015, 2.5]} />
      </RigidBody>

      {!open && <Cover />}
      {open && (
        <>
          <Interactable target="dough" position={PARATHA_SPOTS.dough}>
            <Model batch name="paraat" scale={0.8} />
          </Interactable>
          <Interactable target="aloo" position={PARATHA_SPOTS.aloo}>
            <Model batch name="kitchen" node="aloo_bowl" />
            {aloo > 0 && <Model name="kitchen" node="aloo_filling" scale={[0.95, 0.4 + 0.6 * Math.min(1, aloo / 5), 0.95]} />}
          </Interactable>
          <Interactable target="belan" position={PARATHA_SPOTS.belan}>
            <Model batch name="chakla" />
          </Interactable>
          <Interactable target="tawa" position={PARATHA_SPOTS.tawa}>
            <Model batch name="tawa" />
            <TawaParathas />
          </Interactable>
          <Interactable target="ghee" position={PARATHA_SPOTS.ghee}>
            <Model batch name="kitchen" node="ghee_tin" />
          </Interactable>
          <Interactable target="makkhan" position={PARATHA_SPOTS.makkhan}>
            <Model batch name="kitchen" node="makkhan_pot" />
          </Interactable>
        </>
      )}
    </group>
  );
}

['tawa', 'chakla'].forEach((n) => useGLTF.preload(`${base}models/${n}.glb`));

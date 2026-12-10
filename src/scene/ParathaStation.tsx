import { useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { useGLTF } from '@react-three/drei';
import { RigidBody } from '@react-three/rapier';
import * as THREE from 'three';
import { useGame } from '../game/store';
import { sideState, type SideState } from '../game/paratha';
import { Model } from './ChaiStation';
import { Interactable } from './Interaction';
import { usePbr } from './materials';
import { palette } from './palette';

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
          <mesh rotation={[-Math.PI / 2, 0, i]} castShadow>
            <circleGeometry args={[0.1, 20]} />
            <meshStandardMaterial color={SIDE_COLOUR[sideState(p.up)]} roughness={p.ghee ? 0.25 : 0.85} metalness={p.ghee ? 0.15 : 0} />
          </mesh>
          {/* the underside peeks out as a rim when it is darker than the top */}
          <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.002, 0]}>
            <ringGeometry args={[0.095, 0.104, 20]} />
            <meshStandardMaterial color={SIDE_COLOUR[sideState(p.down)]} roughness={0.9} side={THREE.DoubleSide} />
          </mesh>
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

/** A cloth thrown over the counter until Bauji teaches parathas. */
function Cover() {
  return (
    <mesh position={[X, TOP + 0.12, 2.45]} castShadow>
      <boxGeometry args={[0.75, 0.24, 2.4]} />
      <meshStandardMaterial color="#8d6e63" roughness={1} />
    </mesh>
  );
}

export function ParathaStation() {
  const open = useGame((s) => s.kitchen.rules.menu.includes('paratha'));
  const aloo = useGame((s) => s.kitchen.pantry.stock.aloo);
  const plaster = usePbr('plaster', [0.6, 1.2], { tint: '#ead9b8' });
  return (
    <group>
      {/* counter along the west wall */}
      <RigidBody type="fixed" colliders="cuboid">
        <mesh position={[X, 0.2 + (TOP - 0.2) / 2, 2.5]} castShadow receiveShadow material={plaster}>
          <boxGeometry args={[0.8, TOP - 0.2, 2.6]} />
        </mesh>
      </RigidBody>
      <mesh position={[X, TOP - 0.01, 2.5]} receiveShadow>
        <boxGeometry args={[0.85, 0.03, 2.65]} />
        <meshStandardMaterial color="#5b5b58" roughness={0.35} />
      </mesh>

      {!open && <Cover />}
      {open && (
        <>
          <Interactable target="dough" position={PARATHA_SPOTS.dough}>
            <Model name="paraat" scale={0.8} />
          </Interactable>
          <Interactable target="aloo" position={PARATHA_SPOTS.aloo}>
            <mesh position={[0, 0.05, 0]} castShadow>
              <cylinderGeometry args={[0.16, 0.11, 0.1, 24, 1, true]} />
              <meshStandardMaterial color="#cfd3d6" metalness={1} roughness={0.25} side={THREE.DoubleSide} />
            </mesh>
            {aloo > 0 && (
              <mesh position={[0, 0.07, 0]} scale={[1, 0.35, 1]}>
                <sphereGeometry args={[0.13, 16, 10]} />
                <meshStandardMaterial color="#d9a531" roughness={0.95} />
              </mesh>
            )}
          </Interactable>
          <Interactable target="belan" position={PARATHA_SPOTS.belan}>
            <Model name="chakla" />
          </Interactable>
          <Interactable target="tawa" position={PARATHA_SPOTS.tawa}>
            <Model name="tawa" />
            <TawaParathas />
          </Interactable>
          <Interactable target="ghee" position={PARATHA_SPOTS.ghee}>
            <mesh position={[0, 0.07, 0]} castShadow>
              <cylinderGeometry args={[0.065, 0.065, 0.14, 18]} />
              <meshStandardMaterial color="#e5b80b" metalness={0.6} roughness={0.35} />
            </mesh>
            <mesh position={[0, 0.145, 0]}>
              <cylinderGeometry args={[0.055, 0.055, 0.01, 18]} />
              <meshStandardMaterial color="#f7d774" roughness={0.3} />
            </mesh>
          </Interactable>
          <Interactable target="makkhan" position={PARATHA_SPOTS.makkhan}>
            <mesh position={[0, 0.03, 0]} castShadow>
              <cylinderGeometry args={[0.08, 0.06, 0.06, 18]} />
              <meshStandardMaterial color={palette.clay} roughness={0.95} />
            </mesh>
            <mesh position={[0, 0.07, 0]} scale={[1, 0.6, 1]}>
              <sphereGeometry args={[0.06, 14, 10]} />
              <meshStandardMaterial color="#fbf6e6" roughness={0.6} />
            </mesh>
          </Interactable>
        </>
      )}
    </group>
  );
}

['tawa', 'chakla'].forEach((n) => useGLTF.preload(`${base}models/${n}.glb`));

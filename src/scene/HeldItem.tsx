import { useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { useGame } from '../game/store';
import type { Held } from '../game/kitchen';
import { Model } from './ChaiStation';
import { palette } from './palette';

const offset = new THREE.Vector3(0.28, -0.26, -0.55); // lower right of the view
const target = new THREE.Vector3();

function Contents({ held }: { held: Held }) {
  switch (held.kind) {
    case 'glass':
      return <Model name="chai_glass" scale={1.4} />;
    case 'chai':
      return (
        <group scale={1.4}>
          <Model name="chai_glass" />
          <mesh position={[0, 0.07, 0]} rotation={[-Math.PI / 2, 0, 0]}>
            <circleGeometry args={[0.03, 12]} />
            <meshStandardMaterial color={held.age > 30 ? '#8a6a4a' : '#a5703f'} roughness={0.4} />
          </mesh>
        </group>
      );
    case 'lassi':
      return (
        <group scale={1.6}>
          <Model name="chai_glass" />
          <mesh position={[0, 0.072, 0]} rotation={[-Math.PI / 2, 0, 0]}>
            <circleGeometry args={[0.03, 12]} />
            <meshStandardMaterial color="#fffdf5" roughness={0.6} />
          </mesh>
          {held.malai && (
            <mesh position={[0, 0.08, 0]} scale={[1, 0.45, 1]}>
              <sphereGeometry args={[0.022, 10, 8]} />
              <meshStandardMaterial color="#fff1c4" roughness={0.7} />
            </mesh>
          )}
        </group>
      );
    case 'stuffed':
      return (
        <group>
          <mesh scale={[1, 0.8, 1]}>
            <sphereGeometry args={[0.06, 14, 10]} />
            <meshStandardMaterial color="#e9d3a6" roughness={0.9} />
          </mesh>
          <mesh position={[0, 0.045, 0]} scale={[1, 0.4, 1]}>
            <sphereGeometry args={[0.025, 10, 8]} />
            <meshStandardMaterial color="#d9a531" roughness={0.95} />
          </mesh>
        </group>
      );
    case 'rolled':
      return (
        <mesh rotation={[-Math.PI / 2 + 0.4, 0, 0]}>
          <circleGeometry args={[0.1, held.roll >= 0.85 ? 24 : 9]} />
          <meshStandardMaterial color="#ead2a0" roughness={0.9} side={2} />
        </mesh>
      );
    case 'dough':
      return (
        <mesh scale={[1, 0.8, 1]}>
          <sphereGeometry args={[0.05, 14, 10]} />
          <meshStandardMaterial color="#e9d3a6" roughness={0.9} />
        </mesh>
      );
    case 'ingredient': {
      const color = { water: '#9fc6d6', leaves: '#3b2414', ginger: '#c9a46a', sugar: '#f4f1ea', milk: '#f7f3ea' }[held.ing];
      return (
        <mesh>
          <cylinderGeometry args={[0.045, 0.045, 0.1, 14]} />
          <meshStandardMaterial color={color} roughness={0.6} />
        </mesh>
      );
    }
    case 'thali':
      return (
        <group rotation={[0.35, 0, 0]} position={[-0.05, -0.04, 0]}>
          <Model name="thali" />
          {held.roti.slice(0, 6).map((_, i) => (
            <mesh key={i} position={[-0.05, 0.015 + i * 0.006, 0.03]} rotation={[-Math.PI / 2, 0, i * 0.4]}>
              <circleGeometry args={[0.075, 16]} />
              <meshStandardMaterial color="#c98f45" roughness={0.9} side={2} />
            </mesh>
          ))}
          {(held.paratha ?? []).slice(0, 3).map((q, i) => (
            <group key={`p${i}`} position={[0.02, 0.02 + i * 0.01, 0.0]}>
              <mesh rotation={[-Math.PI / 2, 0, i * 0.7]}>
                <circleGeometry args={[0.09, 18]} />
                <meshStandardMaterial color={q >= 85 ? '#c98a3c' : q >= 60 ? '#d9a95e' : '#6b4424'} roughness={0.45} side={2} />
              </mesh>
              {held.butter && i === Math.min(2, (held.paratha?.length ?? 1) - 1) && (
                <mesh position={[0.01, 0.012, 0.01]} scale={[1, 0.55, 1]}>
                  <sphereGeometry args={[0.025, 10, 8]} />
                  <meshStandardMaterial color="#fbf6e6" roughness={0.5} />
                </mesh>
              )}
            </group>
          ))}
          {held.dal !== null && (
            <mesh position={[0.08, 0.04, -0.03]} rotation={[-Math.PI / 2, 0, 0]}>
              <circleGeometry args={[0.035, 14]} />
              <meshStandardMaterial color="#c9902e" roughness={0.5} />
            </mesh>
          )}
        </group>
      );
    case 'dirty':
      return (
        <group rotation={[0.3, 0, 0]}>
          {Array.from({ length: Math.min(held.thalis, 4) }, (_, i) => (
            <Model key={i} name="thali" position={[0, i * 0.02, 0]} />
          ))}
          {Array.from({ length: Math.min(held.glasses, 3) }, (_, i) => (
            <Model key={`g${i}`} name="chai_glass" position={[0.08 - i * 0.06, 0.02 + held.thalis * 0.02, 0.05]} />
          ))}
          <mesh position={[0, 0.03 + held.thalis * 0.02, 0]} rotation={[-Math.PI / 2, 0, 0]}>
            <circleGeometry args={[0.05, 10]} />
            <meshStandardMaterial color={palette.dirtDark} roughness={1} />
          </mesh>
        </group>
      );
  }
}

/** Whatever the player is holding, shown in the lower right of their view. */
export function HeldItem() {
  const held = useGame((s) => s.kitchen.held);
  const cinematic = useGame((s) => s.cinematic);
  const group = useRef<THREE.Group>(null);
  const camera = useThree((s) => s.camera);

  useFrame(({ clock }) => {
    const g = group.current;
    if (!g) return;
    target.copy(offset);
    target.y += Math.sin(clock.elapsedTime * 2) * 0.004; // gentle hand sway
    camera.localToWorld(target);
    g.position.copy(target);
    g.quaternion.copy(camera.quaternion);
  });

  if (!held || cinematic) return null;
  return (
    <group ref={group}>
      <Contents held={held} />
    </group>
  );
}

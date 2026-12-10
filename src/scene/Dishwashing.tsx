import { useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { RigidBody } from '@react-three/rapier';
import * as THREE from 'three';
import { FLIES_AFTER_SEC } from '../game/reputation';
import { useGame } from '../game/store';
import { Model } from './ChaiStation';
import { Interactable } from './Interaction';
import { SEATS, FLOOR_Y } from './layout';
import { palette } from './palette';

// Where the washing tub stands: against the east kitchen wall.
export const SINK: [number, number, number] = [6.9, FLOOR_Y, 2.6];

/** Houseflies buzzing over food left out too long. */
function Flies({ seed }: { seed: number }) {
  const group = useRef<THREE.Group>(null);
  useFrame(({ clock }) => {
    const g = group.current;
    if (!g) return;
    const t = clock.elapsedTime;
    g.children.forEach((fly, i) => {
      const a = t * (2.2 + i * 0.37) + i * 1.3 + seed;
      const r = 0.12 + 0.08 * Math.sin(t * 1.7 + i);
      fly.position.set(Math.cos(a) * r, 0.18 + 0.08 * Math.sin(t * 3.1 + i * 2), Math.sin(a * 1.3) * r);
    });
  });
  return (
    <group ref={group}>
      {Array.from({ length: 6 }, (_, i) => (
        <mesh key={i}>
          <sphereGeometry args={[0.008, 5, 4]} />
          <meshBasicMaterial color="#111" />
        </mesh>
      ))}
    </group>
  );
}

/** Dirty dishes left on each charpai until someone clears them; flies come if they sit too long. */
export function DirtyDishes() {
  const dirty = useGame((s) => s.kitchen.diner.dirty);
  // a string so this only re-renders when a pile starts drawing flies, not every tick
  const flies = useGame((s) =>
    Object.entries(s.kitchen.diner.dirtySec ?? {})
      .filter(([, age]) => age >= FLIES_AFTER_SEC)
      .map(([seat]) => seat)
      .join(','),
  ).split(',');
  return (
    <group>
      {Object.entries(dirty ?? {}).map(([seatKey, pile]) => {
        const seat = SEATS[Number(seatKey)];
        if (!seat || pile.thalis + pile.glasses === 0) return null;
        return (
          <group key={seatKey} position={[seat.x, FLOOR_Y + 0.5, seat.z]} rotation={[0, seat.rot, 0]}>
            {Array.from({ length: pile.thalis }, (_, i) => (
              <group key={`t${i}`} position={[0.05 * i, 0.02 + i * 0.03, -0.1]}>
                <Model name="thali" />
                {/* leftover smears */}
                <mesh position={[0.05, 0.012, 0.02]} rotation={[-Math.PI / 2, 0, 0]}>
                  <circleGeometry args={[0.06, 10]} />
                  <meshStandardMaterial color="#7a5a2a" roughness={1} />
                </mesh>
              </group>
            ))}
            {Array.from({ length: pile.glasses }, (_, i) => (
              <Model key={`g${i}`} name="chai_glass" position={[-0.35 - i * 0.08, 0.02, 0.15]} />
            ))}
            {flies.includes(seatKey) && <Flies seed={Number(seatKey)} />}
          </group>
        );
      })}
    </group>
  );
}

/** The washing tub: drop dirty dishes in, then click to scrub them one by one. */
export function WashingTub() {
  const sink = useGame((s) => s.kitchen.dishes.sink);
  const waiting = sink.thalis + sink.glasses;
  return (
    <group position={SINK}>
      {/* low brick platform */}
      <RigidBody type="fixed" colliders="cuboid">
        <mesh position={[0, 0.15, 0]} castShadow receiveShadow>
          <boxGeometry args={[1.1, 0.3, 1.1]} />
          <meshStandardMaterial color={palette.brick} roughness={0.95} />
        </mesh>
      </RigidBody>
      <Interactable target="sink" position={[0, 0.3, 0]}>
        {/* wide steel tub */}
        <mesh position={[0, 0.17, 0]} castShadow>
          <cylinderGeometry args={[0.42, 0.36, 0.34, 28, 1, true]} />
          <meshStandardMaterial color={palette.steel} metalness={0.9} roughness={0.35} side={2} />
        </mesh>
        <mesh position={[0, 0.01, 0]} rotation={[-Math.PI / 2, 0, 0]}>
          <circleGeometry args={[0.36, 28]} />
          <meshStandardMaterial color={palette.steel} metalness={0.9} roughness={0.35} />
        </mesh>
        {/* soapy water */}
        <mesh position={[0, 0.24, 0]} rotation={[-Math.PI / 2, 0, 0]}>
          <circleGeometry args={[0.4, 28]} />
          <meshStandardMaterial color="#b8c9c4" roughness={0.1} transparent opacity={0.75} />
        </mesh>
        {/* dishes waiting in the tub */}
        {Array.from({ length: Math.min(waiting, 8) }, (_, i) => (
          <mesh key={i} position={[Math.cos(i * 1.7) * 0.18, 0.26 + i * 0.008, Math.sin(i * 1.7) * 0.18]} rotation={[-Math.PI / 2 + 0.3, 0, i]}>
            <circleGeometry args={[0.13, 16]} />
            <meshStandardMaterial color="#9aa0a3" metalness={0.8} roughness={0.5} />
          </mesh>
        ))}
        {/* hit box */}
        <mesh position={[0, 0.2, 0]}>
          <boxGeometry args={[1, 0.6, 1]} />
          <meshBasicMaterial visible={false} />
        </mesh>
      </Interactable>
      {/* brass tap on a pipe from the wall */}
      <mesh position={[0.45, 0.85, 0]} castShadow>
        <cylinderGeometry args={[0.025, 0.025, 1.1, 8]} />
        <meshStandardMaterial color="#6b6b6b" metalness={0.7} roughness={0.5} />
      </mesh>
      <mesh position={[0.32, 1.35, 0]} rotation={[0, 0, Math.PI / 2]} castShadow>
        <cylinderGeometry args={[0.02, 0.02, 0.28, 8]} />
        <meshStandardMaterial color="#b5863a" metalness={1} roughness={0.35} />
      </mesh>
      {/* a bar of soap and a scrubber on the rim */}
      <mesh position={[-0.42, 0.65, 0.25]}>
        <boxGeometry args={[0.09, 0.03, 0.05]} />
        <meshStandardMaterial color="#e8d36b" roughness={0.6} />
      </mesh>
    </group>
  );
}

import { useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { CuboidCollider, RigidBody } from '@react-three/rapier';
import * as THREE from 'three';
import { FLIES_AFTER_SEC } from '../game/reputation';
import { useGame } from '../game/store';
import { Model } from './ChaiStation';
import { Interactable } from './Interaction';
import { SEATS, FLOOR_Y } from './layout';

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
        <group key={i}>
          <Model name="kitchen" node="fly" scale={1.3} rotation={[0, i * 1.1, 0]} />
        </group>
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
                {/* leftover dal and gravy smeared on the plate */}
                <Model name="kitchen" node="smear" position={[0.05, 0.009, 0.02]} rotation={[0, i * 1.3, 0]} />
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
      {/* brick platform with the steel tub, the brass tap on a pipe from the wall, soap and a scrubber */}
      <Model batch name="kitchen" node="sink" />
      <RigidBody type="fixed" colliders={false}>
        <CuboidCollider args={[0.57, 0.15, 0.57]} position={[0, 0.15, 0]} />
      </RigidBody>
      <Interactable target="sink" position={[0, 0.3, 0]}>
        {/* soapy water with suds */}
        <Model name="kitchen" node="sink_water" position={[0, 0.24, 0]} />
        {/* dishes waiting in the tub */}
        {Array.from({ length: Math.min(waiting, 8) }, (_, i) =>
          i < sink.thalis ? (
            <Model key={i} name="thali" position={[Math.cos(i * 1.7) * 0.16, 0.17 + i * 0.012, Math.sin(i * 1.7) * 0.16]} rotation={[0.35, i, 0]} />
          ) : (
            <Model key={i} name="chai_glass" position={[Math.cos(i * 1.7) * 0.2, 0.2, Math.sin(i * 1.7) * 0.2]} rotation={[Math.PI / 2.4, i, 0]} />
          ),
        )}
        {/* hit box */}
        <mesh position={[0, 0.2, 0]}>
          <boxGeometry args={[1, 0.6, 1]} />
          <meshBasicMaterial visible={false} />
        </mesh>
      </Interactable>
    </group>
  );
}

import { useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { PointerLockControls, useKeyboardControls } from '@react-three/drei';
import { CapsuleCollider, RigidBody, type RapierRigidBody } from '@react-three/rapier';
import * as THREE from 'three';
import { useGame } from '../game/store';

export type Controls = 'forward' | 'back' | 'left' | 'right' | 'sprint';

export const KEY_MAP: { name: Controls; keys: string[] }[] = [
  { name: 'forward', keys: ['KeyW', 'ArrowUp'] },
  { name: 'back', keys: ['KeyS', 'ArrowDown'] },
  { name: 'left', keys: ['KeyA', 'ArrowLeft'] },
  { name: 'right', keys: ['KeyD', 'ArrowRight'] },
  { name: 'sprint', keys: ['ShiftLeft', 'ShiftRight'] },
];

const WALK_SPEED = 3.2; // m/s
const SPRINT_SPEED = 5.5;
const EYE_HEIGHT = 1.6;
// Dev/test helper: ?spawn=kitchen|tandoor|seating|sink|paratha|lassi|parking|nonveg|generator|storm|fridge picks the starting viewpoint.
const SPAWNS = {
  default: { at: [0, 1.2, -17] as [number, number, number], look: [0, 1.6, 0] as [number, number, number] },
  kitchen: { at: [-2.9, 1.2, 3.7] as [number, number, number], look: [-3.0, 1.05, 5.3] as [number, number, number] },
  tandoor: { at: [1.9, 1.2, 2.2] as [number, number, number], look: [3.0, 0.7, 4.6] as [number, number, number] },
  seating: { at: [0.5, 1.2, -9] as [number, number, number], look: [0, 0.9, -2] as [number, number, number] },
  sink: { at: [5.3, 1.2, 1.0] as [number, number, number], look: [6.9, 0.6, 2.7] as [number, number, number] },
  paratha: { at: [-6.0, 1.2, 2.3] as [number, number, number], look: [-7.3, 0.9, 2.3] as [number, number, number] },
  lassi: { at: [1.0, 1.2, -0.4] as [number, number, number], look: [1.6, 0.8, 1.3] as [number, number, number] },
  chotu: { at: [1.8, 1.4, -5.5] as [number, number, number], look: [5.5, 0.8, 0.8] as [number, number, number] },
  lineup: { at: [0, 1.2, -10.2] as [number, number, number], look: [0, 1.05, -6] as [number, number, number] },
  portrait: { at: [-0.75, 1.25, -6.75] as [number, number, number], look: [-0.75, 1.66, -6] as [number, number, number] },
  closeup: { at: [-0.4, 1.4, -8.0] as [number, number, number], look: [-0.4, 1.35, -6] as [number, number, number] },
  parking: { at: [-3, 1.2, -12] as [number, number, number], look: [-10, 2.6, -24] as [number, number, number] },
  nonveg: { at: [-3.7, 1.2, -0.3] as [number, number, number], look: [-3.8, 0.95, 1.25] as [number, number, number] },
  generator: { at: [11.2, 1.2, 2.0] as [number, number, number], look: [9.3, 0.6, 4.2] as [number, number, number] },
  storm: { at: [0.5, 1.2, -13] as [number, number, number], look: [0, 2.2, -3] as [number, number, number] },
  fridge: { at: [5.6, 1.2, 3.4] as [number, number, number], look: [7.1, 1.1, 5.3] as [number, number, number] },
};
const spawnKey = new URLSearchParams(globalThis.location?.search ?? '').get('spawn');
export const SPAWN_POINT = SPAWNS[(spawnKey ?? 'default') as keyof typeof SPAWNS] ?? SPAWNS.default;
export const SPAWN = SPAWN_POINT.at;

const forward = new THREE.Vector3();
const side = new THREE.Vector3();
const move = new THREE.Vector3();

/** First-person player: a physics capsule that the camera rides on. */
export function Player() {
  const body = useRef<RapierRigidBody>(null);
  const [, getKeys] = useKeyboardControls<Controls>();
  const setPlaying = useGame((s) => s.setPlaying);

  useFrame(({ camera }) => {
    const rb = body.current;
    if (!rb) return;
    if (useGame.getState().cinematic) {
      // the camera belongs to the scene; stand still
      rb.setLinvel({ x: 0, y: rb.linvel().y, z: 0 }, true);
      return;
    }
    const keys = getKeys();
    const speed = keys.sprint ? SPRINT_SPEED : WALK_SPEED;

    camera.getWorldDirection(forward);
    forward.y = 0;
    forward.normalize();
    side.crossVectors(forward, camera.up).normalize();

    move.set(0, 0, 0);
    if (keys.forward) move.add(forward);
    if (keys.back) move.sub(forward);
    if (keys.right) move.add(side);
    if (keys.left) move.sub(side);
    if (move.lengthSq() > 0) move.normalize().multiplyScalar(speed);

    const v = rb.linvel();
    rb.setLinvel({ x: move.x, y: v.y, z: move.z }, true);

    const p = rb.translation();
    camera.position.set(p.x, p.y + EYE_HEIGHT - 0.9, p.z);
  });

  return (
    <>
      <PointerLockControls
        selector="#pointer-lock-manual" /* locking is started by HUD buttons via lockPointer() */
        onLock={() => setPlaying(true)}
        onUnlock={() => setPlaying(false)}
      />
      <RigidBody ref={body} position={SPAWN} enabledRotations={[false, false, false]} colliders={false} friction={0}>
        <CapsuleCollider args={[0.5, 0.35]} />
      </RigidBody>
    </>
  );
}

/** Locks the mouse to the game canvas (call from a click handler). */
export function lockPointer() {
  const canvas = document.querySelector('canvas');
  void canvas?.requestPointerLock?.();
}

import { useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { SCENES, frameAt, type Vec3 } from '../game/cinematics';
import { useGame } from '../game/store';

const dir = new THREE.Vector3();

/** While a scene plays, flies the camera through its shots; it ends on the player's own view. */
export function CinematicCamera() {
  const camera = useThree((s) => s.camera);
  const playerPose = useRef<{ position: Vec3; look: Vec3 } | null>(null);
  const lastId = useRef<string | null>(null);

  useFrame(() => {
    const c = useGame.getState().cinematic;
    if (!c) {
      playerPose.current = null;
      lastId.current = null;
      return;
    }
    if (lastId.current !== c.id || !playerPose.current) {
      // remember where the player was looking, to hand the camera back there
      camera.getWorldDirection(dir);
      const p = camera.position;
      playerPose.current = { position: [p.x, p.y, p.z], look: [p.x + dir.x * 10, p.y + dir.y * 10, p.z + dir.z * 10] };
      lastId.current = c.id;
    }
    const f = frameAt(SCENES[c.id], c.t, playerPose.current);
    camera.position.set(...f.position);
    camera.lookAt(...f.look);
  });
  return null;
}

import { useEffect, useRef, type ReactNode } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { useGame } from '../game/store';
import type { Target } from '../game/kitchen';

export const REACH = 2.6; // metres

/** Wrap meshes the player can use. The crosshair finds them by `userData.target`. */
export function Interactable({ target, children, position }: {
  target: Target;
  children: ReactNode;
  position?: [number, number, number];
}) {
  return (
    <group position={position} userData={{ target }} name="interactable">
      {children}
    </group>
  );
}

const raycaster = new THREE.Raycaster();
const centre = new THREE.Vector2(0, 0);

function findTarget(obj: THREE.Object3D | null): Target | null {
  for (let o = obj; o; o = o.parent) if (o.userData?.target) return o.userData.target as Target;
  return null;
}

/** Each frame: what is under the crosshair? On click: use it. */
export function Interaction() {
  const { camera, scene } = useThree();
  const setFocus = useGame((s) => s.setFocus);
  const groups = useRef<THREE.Object3D[]>([]);

  useFrame(() => {
    const st = useGame.getState();
    if (!st.playing || st.cinematic) {
      if (st.focus) st.setFocus(null);
      return;
    }
    groups.current = [];
    scene.traverse((o) => o.name === 'interactable' && groups.current.push(o));
    raycaster.setFromCamera(centre, camera);
    raycaster.far = REACH;
    const hit = raycaster.intersectObjects(groups.current, true)[0];
    setFocus(hit ? findTarget(hit.object) : null);
  });

  useEffect(() => {
    const onDown = (e: MouseEvent | KeyboardEvent) => {
      const { playing, focus, use, cinematic } = useGame.getState();
      if (!playing || !focus || cinematic) return;
      if (e instanceof KeyboardEvent && e.code !== 'KeyE') return;
      use(focus);
    };
    window.addEventListener('mousedown', onDown);
    window.addEventListener('keydown', onDown);
    return () => {
      window.removeEventListener('mousedown', onDown);
      window.removeEventListener('keydown', onDown);
    };
  }, []);

  return null;
}

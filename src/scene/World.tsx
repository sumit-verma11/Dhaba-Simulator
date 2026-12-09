import { Suspense } from 'react';
import { Canvas, useFrame } from '@react-three/fiber';
import { KeyboardControls } from '@react-three/drei';
import { Physics } from '@react-three/rapier';
import { useGame } from '../game/store';
import { Environment } from './Environment';
import { Ground } from './Ground';
import { Highway } from './Highway';
import { Dhaba } from './Dhaba';
import { KEY_MAP, Player } from './Player';

/** Advances the game simulation once per rendered frame. */
function GameLoop() {
  const tick = useGame((s) => s.tick);
  useFrame((_, delta) => tick(Math.min(delta, 0.1)));
  return null;
}

export function World() {
  return (
    <KeyboardControls map={KEY_MAP}>
      <Canvas
        shadows
        dpr={[1, 1.5]}
        camera={{ fov: 70, near: 0.1, far: 400, position: [0, 1.6, -17] }}
        gl={{ antialias: true }}
        onCreated={({ camera }) => camera.lookAt(0, 1.6, 0)}
      >
        <Suspense fallback={null}>
          <Environment />
          <Physics gravity={[0, -9.81, 0]}>
            <Ground />
            <Dhaba />
            <Player />
          </Physics>
          <Highway />
          <GameLoop />
        </Suspense>
      </Canvas>
    </KeyboardControls>
  );
}

import { Suspense } from 'react';
import { Canvas, useFrame } from '@react-three/fiber';
import { KeyboardControls } from '@react-three/drei';
import { Physics } from '@react-three/rapier';
import * as THREE from 'three';
import { TEST_MODE, useGame } from '../game/store';
import { Environment } from './Environment';
import { Ground } from './Ground';
import { Highway } from './Highway';
import { Dhaba } from './Dhaba';
import { Interaction } from './Interaction';
import { CinematicCamera } from './CinematicCamera';
import { CustomerTrucks } from './Trucks';
import { HeldItem } from './HeldItem';
import { Lineup } from './Lineup';
import { Weather } from './Weather';
import { SceneActors } from './SceneActors';
import { StaticBatcher } from './StaticBatcher';

const LINEUP = new URLSearchParams(globalThis.location?.search ?? '').has('lineup');
import { KEY_MAP, Player, SPAWN_POINT } from './Player';

/** Advances the game simulation once per rendered frame. */
function GameLoop() {
  const tick = useGame((s) => s.tick);
  const driveTraffic = useGame((s) => s.driveTraffic);
  useFrame((_, delta) => {
    const dt = Math.min(delta, 0.1);
    tick(dt);
    driveTraffic(dt);
  });
  return null;
}

export function World() {
  return (
    <KeyboardControls map={KEY_MAP}>
      <Canvas
        shadows={{ type: THREE.PCFShadowMap }}
        dpr={[1, 1.5]}
        camera={{ fov: 70, near: 0.1, far: 400, position: [SPAWN_POINT.at[0], 1.6, SPAWN_POINT.at[2]] }}
        gl={{ antialias: true }}
        onCreated={({ camera, scene, gl }) => {
          camera.lookAt(...SPAWN_POINT.look);
          // test hook: ?shot exposes the scene and renderer for inspection scripts
          if (TEST_MODE) Object.assign(window, { __scene: scene, __gl: gl });
        }}
      >
        <Suspense fallback={null}>
          <Environment />
          <Physics gravity={[0, -9.81, 0]}>
            <Ground />
            <Dhaba />
            <Player />
            <CustomerTrucks />
          </Physics>
          <Highway />
          <Weather />
          <SceneActors />
          <StaticBatcher />
          <HeldItem />
          {LINEUP && <Lineup />}
          <CinematicCamera />
          <GameLoop />
          <Interaction />
        </Suspense>
      </Canvas>
    </KeyboardControls>
  );
}

import { CuboidCollider, RigidBody } from '@react-three/rapier';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { fx } from './weatherFx';
import { Model, useModelMaterial } from './ChaiStation';

// Walkable plot around the dhaba (80 x 60 m). The player cannot leave it.
const PLOT = { minX: -40, maxX: 40, minZ: -26, maxZ: 34 };
const WET = new THREE.Color('#6e5a44');

export function Ground() {
  const cx = (PLOT.minX + PLOT.maxX) / 2;
  const cz = (PLOT.minZ + PLOT.maxZ) / 2;
  const w = PLOT.maxX - PLOT.minX;
  const d = PLOT.maxZ - PLOT.minZ;
  const dirt = useModelMaterial('terrain', 'dirt');
  const lot = useModelMaterial('terrain', 'gravel');
  // wet earth: darker and with a sheen
  useFrame(() => {
    const w = fx.wetness;
    dirt.color.set('#ffffff').lerp(WET, w * 0.55);
    lot.color.set('#ffffff').lerp(WET, w * 0.6);
    dirt.roughness = 1 - 0.45 * w;
    lot.roughness = 1 - 0.5 * w;
  });
  return (
    <group>
      <RigidBody type="fixed" colliders={false}>
        {/* walkable ground */}
        <CuboidCollider args={[200, 0.5, 200]} position={[0, -0.5, 0]} />
        {/* invisible plot edges (later disguised as fences, a ditch and parked trucks) */}
        <CuboidCollider args={[w / 2, 3, 0.5]} position={[cx, 3, PLOT.minZ]} />
        <CuboidCollider args={[w / 2, 3, 0.5]} position={[cx, 3, PLOT.maxZ]} />
        <CuboidCollider args={[0.5, 3, d / 2]} position={[PLOT.minX, 3, cz]} />
        <CuboidCollider args={[0.5, 3, d / 2]} position={[PLOT.maxX, 3, cz]} />
      </RigidBody>

      {/* the plot, the murram lot with its worn bay lines, and the fields beyond (Blender terrain) */}
      <Model batch="noshadow" name="terrain" node="plot" />
      <Model batch="noshadow" name="terrain" node="lot" />
      <Model batch="noshadow" name="terrain" node="bay_lines" />
      <Model batch="noshadow" name="terrain" node="fields" />

      {/* scenery (Blender): grass and stones, roadside trees, poles and wires, the village and horizon */}
      <Model batch="noshadow" name="scenery" node="scatter" />
      <Model batch name="scenery" node="roadtrees" />
      <Model batch="noshadow" name="scenery" node="poles" />
      <Model batch="noshadow" name="scenery" node="village" />
      <Model batch="noshadow" name="scenery" node="treeline" />
      <Model batch name="scenery" node="milestone" />
      <Model batch name="scenery" node="yard" />
      <RigidBody type="fixed" colliders={false}>
        {/* hand pump, firewood stack, drum and the milestone */}
        <CuboidCollider args={[0.25, 0.7, 0.25]} position={[-10.5, 0.7, 3]} />
        <CuboidCollider args={[0.5, 0.6, 0.75]} position={[-8.85, 0.6, 5.2]} />
        <CuboidCollider args={[0.3, 0.45, 0.3]} position={[-9, 0.45, 6.6]} />
        <CuboidCollider args={[0.3, 0.45, 0.15]} position={[-3.8, 0.45, -25]} />
      </RigidBody>
    </group>
  );
}

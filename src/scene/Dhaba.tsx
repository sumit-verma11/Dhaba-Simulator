import { CuboidCollider, RigidBody } from '@react-three/rapier';
import { useEffect } from 'react';
import { ChaiStation, Model, useModelMaterial } from './ChaiStation';
import { Customers } from './Customers';
import { SEATS } from './layout';
import { RotiDalStation } from './RotiDalStation';
import { DirtyDishes, WashingTub } from './Dishwashing';
import { Signboard, StreetLamp } from './Signage';
import { ParathaStation } from './ParathaStation';
import { LassiStation } from './LassiStation';
import { Chotu } from './Chotu';
import { RajuVisit } from './Raju';
import { useGame } from '../game/store';
import { Interactable } from './Interaction';
import { palette } from './palette';
import { BrickWalls, Fridge, GeneratorShed, NonVegStation, Roof, usePowered } from './Monsoon';

// The dhaba: a tin-roofed shed with the kitchen at the back,
// a serving counter, and charpais in front. The front faces the highway (negative Z).

type Vec3 = [number, number, number];

const POSTS_X = [-7.6, -2.5, 2.5, 7.6];

function Charpai({ position, rotation = 0 }: { position: Vec3; rotation?: number }) {
  return (
    <RigidBody type="fixed" colliders={false} position={position} rotation={[0, rotation, 0]}>
      <CuboidCollider args={[1, 0.25, 0.5]} position={[0, 0.25, 0]} />
      <Model batch name="charpai" />
      {/* a wooden plank laid across as a table */}
      <Model batch name="dhaba" node="plank" position={[0, 0.48, 0]} />
    </RigidBody>
  );
}

/** A tube light: dark in a power cut unless the generator is running. `long` hangs lower on longer rods
 * (under the high kitchen roof). */
function TubeLight({ position, long = false }: { position: Vec3; long?: boolean }) {
  const powered = usePowered();
  const glow = useModelMaterial('dhaba', 'tube_glow');
  useEffect(() => {
    glow.emissive.set(palette.tubeLight);
    glow.emissiveIntensity = powered ? 3 : 0;
    glow.color.set(powered ? palette.tubeLight : '#9aa39d');
  }, [glow, powered]);
  return (
    <group position={position}>
      <Model batch name="dhaba" node={long ? 'tube_long' : 'tube_short'} />
      <pointLight color="#dfffe8" intensity={powered ? 4 : 0} distance={9} position={[0, -0.2, 0]} />
    </group>
  );
}

function Tree({ position }: { position: Vec3 }) {
  return (
    <RigidBody type="fixed" colliders={false} position={position}>
      <CuboidCollider args={[0.45, 2, 0.45]} position={[0, 2, 0]} />
      <Model batch name="dhaba" node="tree" />
    </RigidBody>
  );
}

/** Clean thalis waiting on the counter; the stack shrinks as they are used. */
function ThaliStack() {
  const clean = useGame((s) => s.kitchen.dishes.thalis);
  return (
    <>
      {Array.from({ length: clean }, (_, i) => (
        <Model batch="dishes" key={i} name="thali" position={[0, i * 0.03, 0]} />
      ))}
    </>
  );
}

export function Dhaba() {
  return (
    <group>
      {/* the building itself (slab, walls, counter, posts, rafters) is one Blender piece; colliders are invisible */}
      <Model batch name="dhaba" node="shell" />
      <RigidBody type="fixed" colliders={false}>
        <CuboidCollider args={[8, 0.1, 6]} position={[0, 0.1, 0]} />
        <CuboidCollider args={[8, 1.5, 0.125]} position={[0, 1.5, 5.9]} />
        <CuboidCollider args={[0.125, 1.5, 2.4]} position={[-7.9, 1.5, 3.4]} />
        <CuboidCollider args={[0.125, 1.5, 2.4]} position={[7.9, 1.5, 3.4]} />
        <CuboidCollider args={[3, 0.42, 0.37]} position={[-2, 0.62, 1.2]} />
        {POSTS_X.map((x) => (
          <CuboidCollider key={x} args={[0.12, 1.4, 0.12]} position={[x, 1.6, -5.6]} />
        ))}
      </RigidBody>
      <Interactable target="thalis" position={[0.4, 1.04, 1.2]}>
        <ThaliStack />
        <mesh position={[0, 0.1, 0]}>
          <boxGeometry args={[0.45, 0.25, 0.45]} />
          <meshBasicMaterial visible={false} />
        </mesh>
      </Interactable>

      <ChaiStation />
      <WashingTub />
      <DirtyDishes />
      <StreetLamp position={[-11, 0, -24.5]} />
      <RotiDalStation />
      <ParathaStation />
      <LassiStation />
      <Chotu />
      <RajuVisit />

      {/* corrugated tin roof over the posts and rafters */}
      <Roof />
      <BrickWalls />
      <GeneratorShed />
      <Fridge />
      <NonVegStation />

      <Signboard />

      <TubeLight position={[-4, 2.88, -2]} />
      <TubeLight position={[4, 2.88, -2]} />
      <TubeLight position={[-3, 3.0, 4.2]} long />

      {/* seating */}
      {SEATS.map((seat, i) => (
        <Charpai key={i} position={[seat.x, 0.2, seat.z]} rotation={seat.rot} />
      ))}
      <Customers />

      <Tree position={[11, 0, -3]} />
    </group>
  );
}

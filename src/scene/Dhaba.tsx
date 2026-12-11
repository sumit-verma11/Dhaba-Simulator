import { CuboidCollider, RigidBody } from '@react-three/rapier';
import { ChaiStation, Model } from './ChaiStation';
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
import { usePbr } from './materials';
import { palette } from './palette';
import { BrickWalls, Fridge, GeneratorShed, NonVegStation, Roof, usePowered } from './Monsoon';

// The dhaba: a tin-roofed shed with the kitchen at the back,
// a serving counter, and charpais in front. The front faces the highway (negative Z).

type Vec3 = [number, number, number];

function Charpai({ position, rotation = 0 }: { position: Vec3; rotation?: number }) {
  return (
    <RigidBody type="fixed" colliders={false} position={position} rotation={[0, rotation, 0]}>
      <CuboidCollider args={[1, 0.25, 0.5]} position={[0, 0.25, 0]} />
      <Model name="charpai" />
      {/* wooden plank laid across as a table */}
      <mesh position={[0, 0.48, 0]} castShadow>
        <boxGeometry args={[0.35, 0.04, 1.0]} />
        <meshStandardMaterial color={palette.wood} roughness={0.7} />
      </mesh>
    </RigidBody>
  );
}

function Post({ position }: { position: Vec3 }) {
  return (
    <RigidBody type="fixed" colliders="cuboid">
      <mesh position={position} castShadow>
        <cylinderGeometry args={[0.07, 0.07, 3, 8]} />
        <meshStandardMaterial color={palette.wood} />
      </mesh>
    </RigidBody>
  );
}

/** A tube light: dark in a power cut unless the generator is running. */
function TubeLight({ position }: { position: Vec3 }) {
  const powered = usePowered();
  return (
    <group position={position}>
      <mesh>
        <boxGeometry args={[1.2, 0.05, 0.05]} />
        <meshStandardMaterial color={powered ? palette.tubeLight : '#9aa39d'} emissive={palette.tubeLight} emissiveIntensity={powered ? 3 : 0} />
      </mesh>
      <pointLight color="#dfffe8" intensity={powered ? 4 : 0} distance={9} position={[0, -0.2, 0]} />
    </group>
  );
}

function Tree({ position }: { position: Vec3 }) {
  return (
    <RigidBody type="fixed" colliders={false} position={position}>
      <CuboidCollider args={[0.45, 2, 0.45]} position={[0, 2, 0]} />
      <mesh position={[0, 2, 0]} castShadow>
        <cylinderGeometry args={[0.35, 0.5, 4, 10]} />
        <meshStandardMaterial color={palette.bark} roughness={1} />
      </mesh>
      <mesh position={[0, 5, 0]} castShadow>
        <sphereGeometry args={[3.2, 16, 12]} />
        <meshStandardMaterial color={palette.leaf} roughness={1} />
      </mesh>
      <mesh position={[1.8, 4.4, 1]} castShadow>
        <sphereGeometry args={[2.2, 14, 10]} />
        <meshStandardMaterial color={palette.leaf} roughness={1} />
      </mesh>
    </RigidBody>
  );
}

/** Clean thalis waiting on the counter; the stack shrinks as they are used. */
function ThaliStack() {
  const clean = useGame((s) => s.kitchen.dishes.thalis);
  return (
    <>
      {Array.from({ length: clean }, (_, i) => (
        <Model key={i} name="thali" position={[0, i * 0.03, 0]} />
      ))}
    </>
  );
}

export function Dhaba() {
  const concrete = usePbr('concrete', [4, 3]);
  const brick = usePbr('brick', [5, 1]);
  const plasterSide = usePbr('plaster', [1.5, 1], { tint: '#efe2c6' });
  const plasterCounter = usePbr('plaster', [2, 0.4], { tint: '#f0d9a8' });

  return (
    <group>
      {/* concrete floor slab */}
      <RigidBody type="fixed" colliders="cuboid">
        <mesh position={[0, 0.1, 0]} receiveShadow material={concrete}>
          <boxGeometry args={[16, 0.2, 12]} />
        </mesh>
      </RigidBody>

      {/* back wall and two short side walls */}
      <RigidBody type="fixed" colliders="cuboid">
        <mesh position={[0, 1.5, 5.9]} castShadow receiveShadow material={brick}>
          <boxGeometry args={[16, 3, 0.25]} />
        </mesh>
        <mesh position={[-7.9, 1.5, 3.5]} castShadow receiveShadow material={plasterSide}>
          <boxGeometry args={[0.25, 3, 5]} />
        </mesh>
        <mesh position={[7.9, 1.5, 3.5]} castShadow receiveShadow material={plasterSide}>
          <boxGeometry args={[0.25, 3, 5]} />
        </mesh>
      </RigidBody>

      {/* serving counter with the stack of thalis */}
      <RigidBody type="fixed" colliders="cuboid">
        <mesh position={[-2, 0.6, 1.2]} castShadow receiveShadow material={plasterCounter}>
          <boxGeometry args={[6, 0.8, 0.7]} />
        </mesh>
      </RigidBody>
      <mesh position={[-2, 1.02, 1.2]} receiveShadow>
        <boxGeometry args={[6.05, 0.04, 0.75]} />
        <meshStandardMaterial color="#4a4a47" roughness={0.4} />
      </mesh>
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

      {/* corrugated tin roof on posts, sloping toward the highway */}
      {[-7.6, -2.5, 2.5, 7.6].map((x) => (
        <Post key={x} position={[x, 1.7, -5.6]} />
      ))}
      <Roof />
      <BrickWalls />
      <GeneratorShed />
      <Fridge />
      <NonVegStation />

      {/* signboard above the front edge */}
      <mesh position={[0, 3.8, -6.2]}>
        <boxGeometry args={[6, 0.9, 0.08]} />
        <meshStandardMaterial color="#b81d24" roughness={0.6} />
      </mesh>
      <Signboard />

      <TubeLight position={[-4, 2.95, -2]} />
      <TubeLight position={[4, 2.95, -2]} />
      <TubeLight position={[-3, 2.95, 4.2]} />

      {/* seating */}
      {SEATS.map((seat, i) => (
        <Charpai key={i} position={[seat.x, 0.2, seat.z]} rotation={seat.rot} />
      ))}
      <Customers />

      <Tree position={[11, 0, -3]} />
    </group>
  );
}

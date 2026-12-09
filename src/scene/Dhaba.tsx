import { CuboidCollider, RigidBody } from '@react-three/rapier';
import { palette } from './palette';

// Placeholder dhaba: a tin-roofed shed with a kitchen at the back,
// a serving area with charpais in front, and a shade tree.
// The front faces the highway (negative Z).

type Vec3 = [number, number, number];

function Charpai({ position, rotation = 0 }: { position: Vec3; rotation?: number }) {
  const legs: [number, number][] = [
    [-0.9, -0.42],
    [0.9, -0.42],
    [-0.9, 0.42],
    [0.9, 0.42],
  ];
  return (
    <RigidBody type="fixed" colliders={false} position={position} rotation={[0, rotation, 0]}>
      <CuboidCollider args={[1, 0.25, 0.5]} position={[0, 0.25, 0]} />
      {/* woven top */}
      <mesh position={[0, 0.45, 0]} castShadow receiveShadow>
        <boxGeometry args={[1.9, 0.06, 0.9]} />
        <meshStandardMaterial color={palette.rope} roughness={0.95} />
      </mesh>
      {/* frame */}
      <mesh position={[0, 0.42, 0]} castShadow>
        <boxGeometry args={[2.0, 0.05, 1.0]} />
        <meshStandardMaterial color={palette.wood} roughness={0.8} />
      </mesh>
      {legs.map(([x, z]) => (
        <mesh key={`${x}-${z}`} position={[x, 0.21, z]} castShadow>
          <cylinderGeometry args={[0.05, 0.06, 0.42, 8]} />
          <meshStandardMaterial color={palette.wood} />
        </mesh>
      ))}
      {/* wooden plank laid across as a table */}
      <mesh position={[0, 0.5, 0]} castShadow>
        <boxGeometry args={[0.35, 0.04, 1.0]} />
        <meshStandardMaterial color={palette.wood} roughness={0.7} />
      </mesh>
    </RigidBody>
  );
}

function Tandoor({ position }: { position: Vec3 }) {
  return (
    <RigidBody type="fixed" colliders={false} position={position}>
      <CuboidCollider args={[0.55, 0.5, 0.55]} position={[0, 0.5, 0]} />
      <mesh position={[0, 0.5, 0]} castShadow receiveShadow>
        <cylinderGeometry args={[0.45, 0.55, 1.0, 24]} />
        <meshStandardMaterial color={palette.clay} roughness={0.9} />
      </mesh>
      {/* glowing coals at the mouth */}
      <mesh position={[0, 1.005, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <circleGeometry args={[0.3, 24]} />
        <meshStandardMaterial color="#ff6a1a" emissive="#ff4a00" emissiveIntensity={2.5} />
      </mesh>
      <pointLight position={[0, 1.4, 0]} color="#ff7a30" intensity={3} distance={4} />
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

function TubeLight({ position }: { position: Vec3 }) {
  return (
    <group position={position}>
      <mesh>
        <boxGeometry args={[1.2, 0.05, 0.05]} />
        <meshStandardMaterial color={palette.tubeLight} emissive={palette.tubeLight} emissiveIntensity={3} />
      </mesh>
      <pointLight color="#dfffe8" intensity={4} distance={9} position={[0, -0.2, 0]} />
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

export function Dhaba() {
  return (
    <group>
      {/* concrete floor slab */}
      <RigidBody type="fixed" colliders="cuboid">
        <mesh position={[0, 0.1, 0]} receiveShadow>
          <boxGeometry args={[16, 0.2, 12]} />
          <meshStandardMaterial color={palette.concrete} roughness={0.9} />
        </mesh>
      </RigidBody>

      {/* kitchen: back wall, two short side walls and the serving counter */}
      <RigidBody type="fixed" colliders="cuboid">
        <mesh position={[0, 1.5, 5.9]} castShadow receiveShadow>
          <boxGeometry args={[16, 3, 0.25]} />
          <meshStandardMaterial color={palette.brick} roughness={0.95} />
        </mesh>
        <mesh position={[-7.9, 1.5, 3.5]} castShadow receiveShadow>
          <boxGeometry args={[0.25, 3, 5]} />
          <meshStandardMaterial color={palette.plaster} roughness={0.95} />
        </mesh>
        <mesh position={[7.9, 1.5, 3.5]} castShadow receiveShadow>
          <boxGeometry args={[0.25, 3, 5]} />
          <meshStandardMaterial color={palette.plaster} roughness={0.95} />
        </mesh>
        <mesh position={[-2, 0.6, 1.2]} castShadow receiveShadow>
          <boxGeometry args={[6, 1, 0.7]} />
          <meshStandardMaterial color={palette.plaster} roughness={0.9} />
        </mesh>
      </RigidBody>

      {/* steel thalis stacked on the counter */}
      {[0, 1, 2, 3, 4].map((i) => (
        <mesh key={i} position={[-3.5, 1.12 + i * 0.025, 1.2]}>
          <cylinderGeometry args={[0.18, 0.16, 0.02, 20]} />
          <meshStandardMaterial color={palette.steel} metalness={0.9} roughness={0.25} />
        </mesh>
      ))}

      <Tandoor position={[3, 0.2, 4]} />

      {/* tin roof on posts, sloping toward the highway */}
      {[-7.6, -2.5, 2.5, 7.6].map((x) => (
        <Post key={x} position={[x, 1.7, -5.6]} />
      ))}
      <mesh position={[0, 3.25, 0]} rotation={[-0.08, 0, 0]} castShadow receiveShadow>
        <boxGeometry args={[16.6, 0.05, 12.6]} />
        <meshStandardMaterial color={palette.tin} metalness={0.5} roughness={0.6} />
      </mesh>

      {/* signboard above the front edge */}
      <mesh position={[0, 3.8, -6.2]}>
        <boxGeometry args={[6, 0.9, 0.08]} />
        <meshStandardMaterial color="#b81d24" roughness={0.6} />
      </mesh>
      <mesh position={[0, 3.8, -6.25]}>
        <boxGeometry args={[5.4, 0.5, 0.02]} />
        <meshStandardMaterial color="#f4d03f" emissive="#f4d03f" emissiveIntensity={0.4} />
      </mesh>

      <TubeLight position={[-4, 2.95, -2]} />
      <TubeLight position={[4, 2.95, -2]} />
      <TubeLight position={[0, 2.95, 3.5]} />

      {/* seating */}
      <Charpai position={[-5, 0.2, -2.5]} />
      <Charpai position={[-1.5, 0.2, -3]} rotation={0.1} />
      <Charpai position={[2.5, 0.2, -2.5]} rotation={-0.08} />
      <Charpai position={[5.8, 0.2, -1]} rotation={Math.PI / 2} />

      <Tree position={[11, 0, -3]} />
    </group>
  );
}

import { useGLTF } from '@react-three/drei';
import { CuboidCollider, RigidBody } from '@react-three/rapier';
import { useGame } from '../game/store';
import { rotiState } from '../game/roti';
import { Model } from './ChaiStation';
import { Interactable } from './Interaction';
import { palette } from './palette';

const base = import.meta.env.BASE_URL;
const TANDOOR: [number, number, number] = [3, 0.2, 4];

const ROTI_COLOR = { raw: '#efdcb0', cooking: '#e3be7c', ready: '#c98f45', burnt: '#3a2618' } as const;

/** Rotis stuck to the inside wall of the tandoor, coloured by how cooked they are. */
function TandoorRotis() {
  const rotis = useGame((s) => s.kitchen.tandoor.rotis);
  return (
    <group position={[0, 0.82, 0]}>
      {rotis.map((r, i) => {
        const a = (i / 4) * Math.PI * 2 + 0.4;
        return (
          <mesh key={i} position={[Math.cos(a) * 0.33, 0, Math.sin(a) * 0.33]} rotation={[0, -a + Math.PI / 2, 0]}>
            <circleGeometry args={[0.11, 16]} />
            <meshStandardMaterial color={ROTI_COLOR[rotiState(r.doneness)]} roughness={0.9} side={2} />
          </mesh>
        );
      })}
    </group>
  );
}

function DalSurface() {
  const dal = useGame((s) => s.kitchen.dal);
  if (dal.servings === 0 && dal.cookingSec === 0) return null;
  return (
    <group position={[0, 0.25 - (1 - dal.servings / 10) * 0.12, 0]}>
      {dal.tadka && (
        // red chilli-and-ghee tadka swirl on top
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.006, 0]}>
          <ringGeometry args={[0.05, 0.13, 20]} />
          <meshStandardMaterial color="#c0392b" roughness={0.3} transparent opacity={0.7} />
        </mesh>
      )}
    </group>
  );
}

export function RotiDalStation() {
  return (
    <group>
      {/* tandoor (interactable: slap rotis in, pull them out) */}
      <Interactable target="tandoor" position={TANDOOR}>
        <RigidBody type="fixed" colliders={false}>
          <CuboidCollider args={[0.6, 0.5, 0.6]} position={[0, 0.5, 0]} />
        </RigidBody>
        <Model name="tandoor" />
        <TandoorRotis />
        <pointLight position={[0, 1.4, 0]} color="#ff7a30" intensity={3} distance={4} />
      </Interactable>

      {/* dough: paraat on a low wooden table beside the tandoor */}
      <RigidBody type="fixed" colliders="cuboid" position={[4.5, 0.2, 4.3]}>
        <mesh position={[0, 0.35, 0]} castShadow receiveShadow>
          <boxGeometry args={[0.9, 0.7, 0.7]} />
          <meshStandardMaterial color={palette.wood} roughness={0.8} />
        </mesh>
      </RigidBody>
      <Interactable target="dough" position={[4.5, 0.9, 4.3]}>
        <Model name="paraat" />
      </Interactable>

      {/* dal: brass handi on a clay chulha */}
      <group position={[1.2, 0.2, 4.9]}>
        <RigidBody type="fixed" colliders={false}>
          <CuboidCollider args={[0.3, 0.3, 0.3]} position={[0, 0.3, 0]} />
        </RigidBody>
        <Model name="chulha" />
        <Interactable target="dal_pot" position={[0, 0.32, 0]}>
          <Model name="handi" />
          <DalSurface />
        </Interactable>
        <pointLight position={[0, 0.2, -0.3]} color="#ff6a20" intensity={1} distance={1.5} />
      </group>

      {/* tadka: ghee tin and an iron ladle on a stool next to the chulha */}
      <Interactable target="tadka" position={[0.35, 0.2, 4.7]}>
        <mesh position={[0, 0.2, 0]} castShadow>
          <boxGeometry args={[0.35, 0.4, 0.35]} />
          <meshStandardMaterial color={palette.wood} roughness={0.8} />
        </mesh>
        <mesh position={[-0.07, 0.48, 0]} castShadow>
          <cylinderGeometry args={[0.07, 0.07, 0.16, 16]} />
          <meshStandardMaterial color="#e5b80b" metalness={0.6} roughness={0.35} />
        </mesh>
        <mesh position={[0.08, 0.43, 0.02]} rotation={[0, 0, 0.3]} castShadow>
          <cylinderGeometry args={[0.012, 0.012, 0.3, 8]} />
          <meshStandardMaterial color="#3b3632" metalness={0.8} roughness={0.5} />
        </mesh>
        <mesh position={[0.13, 0.33, 0.02]} castShadow>
          <sphereGeometry args={[0.045, 12, 8, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2]} />
          <meshStandardMaterial color="#3b3632" metalness={0.8} roughness={0.5} side={2} />
        </mesh>
      </Interactable>
    </group>
  );
}

['paraat', 'handi', 'chulha', 'tandoor'].forEach((n) => useGLTF.preload(`${base}models/${n}.glb`));

import { useGLTF } from '@react-three/drei';
import { CuboidCollider, RigidBody } from '@react-three/rapier';
import { useGame } from '../game/store';
import { rotiState } from '../game/roti';
import { Model } from './ChaiStation';
import { Interactable } from './Interaction';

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
          // the roti faces up in Blender: stand it on the tandoor wall facing the centre
          <group key={i} position={[Math.cos(a) * 0.33, 0, Math.sin(a) * 0.33]} rotation={[0, -a - Math.PI / 2, 0]}>
            <Model name="kitchen" node="roti" rotation={[Math.PI / 2 + 0.12, 0, 0]} look={{ color: ROTI_COLOR[rotiState(r.doneness)] }} />
          </group>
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
      {/* red chilli ghee pooling on top, with jeera and two dried chillies */}
      {dal.tadka && <Model name="kitchen" node="tadka_swirl" position={[0, 0.002, 0]} />}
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
        <Model batch name="tandoor" />
        <TandoorRotis />
        <pointLight position={[0, 1.4, 0]} color="#ff7a30" intensity={3} distance={4} />
      </Interactable>

      {/* dough: paraat on a low wooden table beside the tandoor */}
      <RigidBody type="fixed" colliders={false} position={[4.5, 0.2, 4.3]}>
        <CuboidCollider args={[0.46, 0.35, 0.36]} position={[0, 0.35, 0]} />
        <Model batch name="kitchen" node="dough_table" />
      </RigidBody>
      <Interactable target="dough" position={[4.5, 0.9, 4.3]}>
        <Model batch name="paraat" />
      </Interactable>

      {/* dal: brass handi on a clay chulha */}
      <group position={[1.2, 0.2, 4.9]}>
        <RigidBody type="fixed" colliders={false}>
          <CuboidCollider args={[0.3, 0.3, 0.3]} position={[0, 0.3, 0]} />
        </RigidBody>
        <Model batch name="chulha" />
        <Interactable target="dal_pot" position={[0, 0.32, 0]}>
          <Model batch name="handi" />
          <DalSurface />
        </Interactable>
        <pointLight position={[0, 0.2, -0.3]} color="#ff6a20" intensity={1} distance={1.5} />
      </group>

      {/* tadka: ghee tin and an iron ladle on a stool next to the chulha */}
      <Interactable target="tadka" position={[0.35, 0.2, 4.7]}>
        {/* a cane mooda with the ghee tin and the iron karchi laid across it */}
        <Model batch name="kitchen" node="mooda" />
        <Model batch name="kitchen" node="ghee_tin" position={[-0.07, 0.45, 0]} />
        <Model batch name="kitchen" node="karchi" position={[0.0, 0.45, 0.07]} rotation={[0, -0.5, 0]} />
      </Interactable>
    </group>
  );
}

['paraat', 'handi', 'chulha', 'tandoor'].forEach((n) => useGLTF.preload(`${base}models/${n}.glb`));

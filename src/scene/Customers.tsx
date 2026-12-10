import { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { Html, useGLTF } from '@react-three/drei';
import * as THREE from 'three';
import { useGame } from '../game/store';
import { WALK_SEC, describeOrder, remaining, type Customer } from '../game/customers';
import { Interactable } from './Interaction';
import { FLOOR_Y, SEATS, doorSpot, standSpot } from './layout';

const base = import.meta.env.BASE_URL;
const BALLU_TURBAN = '#ff6f00';
const TURBANS = ['#e67e22', '#c0392b', '#f1c40f', '#8e44ad', '#16a085', '#d35400'];
const KURTAS = ['#3d6fb6', '#6d4c41', '#2e7d32', '#455a64', '#7b1fa2', '#b0bec5'];
// Hip joint height in the model is 0.92 m; seated, the thighs rest on the charpai bed (0.68 m).
const SIT_Y = -0.175;
const SIT_INSET = 0.3; // metres from the charpai's centre line toward its front edge

type Rig = Record<
  'hips' | 'torso' | 'head' | 'thigh_L' | 'thigh_R' | 'shin_L' | 'shin_R' | 'upper_arm_L' | 'upper_arm_R' | 'forearm_L' | 'forearm_R',
  THREE.Object3D
>;
const JOINTS: (keyof Rig)[] = ['hips', 'torso', 'head', 'thigh_L', 'thigh_R', 'shin_L', 'shin_R', 'upper_arm_L', 'upper_arm_R', 'forearm_L', 'forearm_R'];

/** Loads the jointed trucker, recolours the turban and kurta, and returns the joints to animate. */
function useTrucker(paint: number) {
  const { scene } = useGLTF(`${base}models/trucker.glb`);
  return useMemo(() => {
    const c = scene.clone(true);
    c.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) return;
      mesh.castShadow = true;
      const mats = (Array.isArray(mesh.material) ? mesh.material : [mesh.material]).map((m) => {
        const mat = (m as THREE.MeshStandardMaterial).clone();
        if (mat.name === 'turban') mat.color.set(paint < 0 ? BALLU_TURBAN : TURBANS[paint % TURBANS.length]);
        if (mat.name === 'kurta') mat.color.set(paint < 0 ? '#f5f5f5' : KURTAS[(paint * 7) % KURTAS.length]);
        return mat;
      });
      mesh.material = Array.isArray(mesh.material) ? mats : mats[0];
    });
    const rig = Object.fromEntries(JOINTS.map((j) => [j, c.getObjectByName(j) ?? new THREE.Object3D()])) as Rig;
    return { model: c, rig };
  }, [scene, paint]);
}

/** Poses the rig for this frame. Rotations are about x; negative x swings a limb forward. */
function pose(rig: Rig, kind: 'walk' | 'sit' | 'eat', t: number, seed: number, impatient: boolean, angry: boolean) {
  for (const j of JOINTS) rig[j].rotation.set(0, 0, 0);
  if (kind === 'walk') {
    const w = t * (angry ? 10 : 7.5);
    const swing = angry ? 0.65 : 0.5;
    rig.thigh_L.rotation.x = Math.sin(w) * swing;
    rig.thigh_R.rotation.x = -Math.sin(w) * swing;
    rig.shin_L.rotation.x = 0.25 + 0.25 * Math.sin(w + Math.PI / 2);
    rig.shin_R.rotation.x = 0.25 - 0.25 * Math.sin(w + Math.PI / 2);
    rig.upper_arm_L.rotation.x = -Math.sin(w) * swing * 0.8;
    rig.upper_arm_R.rotation.x = Math.sin(w) * swing * 0.8;
    rig.forearm_L.rotation.x = -0.35;
    rig.forearm_R.rotation.x = -0.35;
    rig.torso.rotation.y = Math.sin(w) * 0.06;
    return;
  }
  // seated on the charpai edge: thighs forward, shins hanging, hands on knees
  rig.thigh_L.rotation.x = -Math.PI / 2;
  rig.thigh_R.rotation.x = -Math.PI / 2;
  rig.shin_L.rotation.x = Math.PI / 2;
  rig.shin_R.rotation.x = Math.PI / 2;
  rig.upper_arm_L.rotation.x = -0.55;
  rig.upper_arm_R.rotation.x = -0.55;
  rig.forearm_L.rotation.x = -0.75;
  rig.forearm_R.rotation.x = -0.75;
  rig.head.rotation.y = Math.sin(t * 0.45 + seed) * 0.45; // looking around
  if (impatient) {
    rig.thigh_R.rotation.x += Math.abs(Math.sin(t * 9)) * -0.08; // jiggling a knee
    rig.head.rotation.y = Math.sin(t * 1.6 + seed) * 0.6; // looking for the waiter
  }
  if (kind === 'eat') {
    // right hand to mouth and back, roughly every 1.6 seconds
    const e = (t * 0.6 + seed) % 1;
    const bite = Math.sin(Math.PI * Math.min(1, e / 0.6));
    rig.upper_arm_R.rotation.x = -0.6 - 0.7 * bite;
    rig.forearm_R.rotation.x = -0.8 - 1.4 * bite;
    rig.head.rotation.y = 0;
    rig.head.rotation.x = 0.15 * bite; // leaning into the food
  }
}

function Bubble({ c }: { c: Customer }) {
  const name = c.name ? <div className="bubble-name">{c.name}</div> : null;
  if (c.phase === 'waiting') {
    const frac = c.patience / c.maxPatience;
    const color = frac > 0.5 ? '#4caf50' : frac > 0.25 ? '#f4b400' : '#e53935';
    return (
      <div className="bubble">
        {name}
        <div>{describeOrder(remaining(c))}</div>
        <div className="patience">
          <div style={{ width: `${frac * 100}%`, background: color }} />
        </div>
      </div>
    );
  }
  if (c.phase === 'eating') return <div className="bubble eating">Eating…</div>;
  if (c.phase === 'leaving' && c.mood === 'angry') return <div className="bubble angry">Bahut der kar di!</div>;
  if (c.phase === 'leaving' && c.mood === 'happy') return <div className="bubble happy">Wah! Mazaa aa gaya</div>;
  return null;
}

function CustomerFigure({ c }: { c: Customer }) {
  const paint = c.name ? -1 : c.id; // story characters get their own colours
  const { model, rig } = useTrucker(paint);
  const group = useRef<THREE.Group>(null);
  const seat = SEATS[c.seat];
  const [sx, sz] = standSpot(seat);
  const seated = c.phase === 'waiting' || c.phase === 'eating';
  const [dx, dz] = doorSpot(c.bay);

  useFrame(({ clock }) => {
    const g = group.current;
    if (!g) return;
    const live = useGame.getState().kitchen.diner.customers.find((x) => x.id === c.id);
    if (!live) return;
    const t = clock.elapsedTime;
    g.visible = live.phase !== 'driving'; // still in the cab while the truck parks
    if (live.phase === 'driving') return;
    if (live.phase === 'waiting' || live.phase === 'eating') {
      // sit on the charpai edge, facing the highway
      g.position.set(seat.x - Math.sin(seat.rot) * SIT_INSET, SIT_Y, seat.z - Math.cos(seat.rot) * SIT_INSET);
      g.rotation.y = seat.rot + Math.PI;
      const impatient = live.phase === 'waiting' && live.patience / live.maxPatience < 0.3;
      pose(rig, live.phase === 'eating' ? 'eat' : 'sit', t, live.id, impatient, false);
      return;
    }
    // walking from the truck door to the charpai, or back to the truck
    const p = Math.min(1, live.phaseSec / WALK_SEC);
    const from: [number, number] = live.phase === 'arriving' ? [dx, dz] : [sx, sz];
    const to: [number, number] = live.phase === 'arriving' ? [sx, sz] : [dx, dz];
    const x = from[0] + (to[0] - from[0]) * p;
    const z = from[1] + (to[1] - from[1]) * p;
    const floor = z > -6 ? FLOOR_Y : 0;
    const angry = live.mood === 'angry';
    g.position.set(x, floor + Math.abs(Math.sin(t * (angry ? 10 : 7.5))) * 0.035, z);
    g.rotation.y = Math.atan2(to[0] - from[0], to[1] - from[1]);
    pose(rig, 'walk', t, live.id, false, angry);
  });

  return (
    <group ref={group}>
      <primitive object={model} />
      {c.phase !== 'driving' && (
        <Html position={[0, seated ? 1.75 : 2.05, 0]} center distanceFactor={8} zIndexRange={[10, 0]}>
          <Bubble c={c} />
        </Html>
      )}
    </group>
  );
}

export function Customers() {
  const customers = useGame((s) => s.kitchen.diner.customers);
  return (
    <group>
      {customers.map((c) => (
        <CustomerFigure key={c.id} c={c} />
      ))}
      {/* each charpai is a serving target */}
      {SEATS.map((s, i) => (
        <Interactable key={i} target={`seat${i}`} position={[s.x, FLOOR_Y + 0.6, s.z]}>
          <mesh rotation={[0, s.rot, 0]}>
            <boxGeometry args={[2.1, 1.3, 1.6]} />
            <meshBasicMaterial visible={false} />
          </mesh>
        </Interactable>
      ))}
    </group>
  );
}

useGLTF.preload(`${base}models/trucker.glb`);

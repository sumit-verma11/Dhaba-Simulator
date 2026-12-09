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
const SIT_Y = 0.22;

/** Loads a trucker model and recolours the turban and kurta for this customer. */
function useTrucker(file: 'trucker' | 'trucker_sit', id: number) {
  const { scene } = useGLTF(`${base}models/${file}.glb`);
  return useMemo(() => {
    const c = scene.clone(true);
    c.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) return;
      mesh.castShadow = true;
      const mats = (Array.isArray(mesh.material) ? mesh.material : [mesh.material]).map((m) => {
        const mat = (m as THREE.MeshStandardMaterial).clone();
        if (mat.name === 'turban') mat.color.set(id < 0 ? BALLU_TURBAN : TURBANS[id % TURBANS.length]);
        if (mat.name === 'kurta') mat.color.set(id < 0 ? '#f5f5f5' : KURTAS[(id * 7) % KURTAS.length]);
        return mat;
      });
      mesh.material = Array.isArray(mesh.material) ? mats : mats[0];
    });
    return c;
  }, [scene, id]);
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
  const standing = useTrucker('trucker', paint);
  const sitting = useTrucker('trucker_sit', paint);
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
    if (live.phase === 'waiting' || live.phase === 'eating') {
      // sit on the charpai edge, facing the highway
      const ox = -Math.sin(seat.rot) * 0.2;
      const oz = -Math.cos(seat.rot) * 0.2;
      g.position.set(seat.x + ox, SIT_Y + (live.phase === 'eating' ? Math.sin(clock.elapsedTime * 4) * 0.01 : 0), seat.z + oz);
      g.rotation.y = seat.rot + Math.PI;
      return;
    }
    // still in the cab while the truck parks
    g.visible = live.phase !== 'driving';
    if (live.phase === 'driving') return;
    // walking from the truck door to the charpai, or back to the truck
    const t = Math.min(1, live.phaseSec / WALK_SEC);
    const from: [number, number] = live.phase === 'arriving' ? [dx, dz] : [sx, sz];
    const to: [number, number] = live.phase === 'arriving' ? [sx, sz] : [dx, dz];
    const x = from[0] + (to[0] - from[0]) * t;
    const z = from[1] + (to[1] - from[1]) * t;
    const onSlab = z > -6 ? FLOOR_Y : 0;
    g.position.set(x, onSlab + Math.abs(Math.sin(clock.elapsedTime * 7)) * 0.04, z);
    g.rotation.y = Math.atan2(to[0] - from[0], to[1] - from[1]);
  });

  return (
    <group ref={group}>
      <primitive object={seated ? sitting : standing} />
      {c.phase !== 'driving' && (
        <Html position={[0, seated ? 1.55 : 2.05, 0]} center distanceFactor={8} zIndexRange={[10, 0]}>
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
useGLTF.preload(`${base}models/trucker_sit.glb`);

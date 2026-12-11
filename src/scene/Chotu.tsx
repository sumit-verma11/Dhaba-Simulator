import { useRef } from 'react';
import { useWet } from './wetness';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { useGame } from '../game/store';
import { WALK_SEC, type Chotu as ChotuState } from '../game/staff';
import { Model } from './ChaiStation';
import { SINK } from './Dishwashing';
import { FLOOR_Y, SEATS } from './layout';
import { pose, usePerson } from './People';
import { CHOTU_LOOK } from './looks';

const HOME: [number, number] = [5.4, 1.3];
const AT_SINK: [number, number] = [SINK[0] - 0.85, SINK[2]];
const AISLE: [number, number] = [3.3, -0.2]; // between the counter's end and the charpais

/** Behind a charpai (on the kitchen side), where Chotu stands to clear it. */
function seatSpot(seat: number): [number, number] {
  const s = SEATS[seat];
  return [s.x + Math.sin(s.rot) * 1.0, s.z + Math.cos(s.rot) * 1.0];
}

function spot(where: ChotuState['from']): [number, number] {
  if (where === 'home') return HOME;
  if (where === 'sink') return AT_SINK;
  return seatSpot(where);
}

/** A walk from a to b, detouring through the aisle when it crosses from the kitchen to the seating. */
function along(a: [number, number], b: [number, number], k: number): { p: [number, number]; dir: [number, number] } {
  const pts = (a[1] > 0.5) !== (b[1] > 0.5) ? [a, AISLE, b] : [a, b];
  const lens = pts.slice(1).map((q, i) => Math.hypot(q[0] - pts[i][0], q[1] - pts[i][1]));
  const total = lens.reduce((s, l) => s + l, 0) || 1;
  let d = k * total;
  for (let i = 0; i < lens.length; i++) {
    if (d <= lens[i] || i === lens.length - 1) {
      const f = lens[i] ? Math.min(1, d / lens[i]) : 1;
      const [p, q] = [pts[i], pts[i + 1]];
      return { p: [p[0] + (q[0] - p[0]) * f, p[1] + (q[1] - p[1]) * f], dir: [q[0] - p[0], q[1] - p[1]] };
    }
    d -= lens[i];
  }
  return { p: b, dir: [b[0] - a[0], b[1] - a[1]] };
}

function ChotuFigure() {
  const { model, rig } = usePerson('person_chotu', CHOTU_LOOK);
  useWet(model);
  const group = useRef<THREE.Group>(null);
  const stack = useRef<THREE.Group>(null);

  useFrame(({ clock }) => {
    const g = group.current;
    if (!g) return;
    const c = useGame.getState().kitchen.chotu;
    const t = clock.elapsedTime;
    const carrying = c.carrying.thalis + c.carrying.glasses > 0;
    if (stack.current) stack.current.visible = carrying;
    let at: [number, number];
    let facing = 0;
    if (c.task === 'to_seat' || c.task === 'to_sink') {
      const from = spot(c.from);
      const to = c.task === 'to_seat' && c.seat !== null ? seatSpot(c.seat) : AT_SINK;
      const w = along(from, to, Math.min(1, c.t / WALK_SEC));
      at = w.p;
      facing = Math.atan2(w.dir[0], w.dir[1]);
      pose(rig, carrying ? 'carry' : 'walk', t, 3);
      g.position.set(at[0], FLOOR_Y + Math.abs(Math.sin(t * 7.5)) * 0.03, at[1]);
    } else if (c.task === 'washing') {
      at = AT_SINK;
      facing = Math.PI / 2; // facing the tub
      pose(rig, 'scrub', t, 3);
      g.position.set(at[0], FLOOR_Y, at[1]);
    } else {
      at = spot(c.from);
      facing = c.from === 'sink' ? Math.PI / 2 : -Math.PI * 0.75;
      pose(rig, 'stand', t, 3);
      g.position.set(at[0], FLOOR_Y, at[1]);
    }
    g.rotation.y = facing;
  });

  return (
    <group ref={group}>
      <primitive object={model} />
      <group ref={stack} position={[0, 1.0, 0.38]} visible={false}>
        <Model name="thali" />
        <Model name="thali" position={[0, 0.03, 0]} />
        <Model name="chai_glass" position={[0.06, 0.06, 0]} />
      </group>
    </group>
  );
}

/** Chotu appears once he is hired. */
export function Chotu() {
  const hired = useGame((s) => s.kitchen.chotu.hired);
  return hired ? <ChotuFigure /> : null;
}

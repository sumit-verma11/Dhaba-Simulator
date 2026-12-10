import { useRef, type RefObject } from 'react';
import { useFrame } from '@react-three/fiber';
import { Html } from '@react-three/drei';
import * as THREE from 'three';
import { useGame } from '../game/store';
import { QUEUE_WALK_SEC, TYPES, WALK_SEC, describeOrder, remaining, type Customer } from '../game/customers';
import { Interactable } from './Interaction';
import { FLOOR_Y, SEATS, doorSpot, queueSpot, standSpot } from './layout';
import { pose, sitY, usePerson, type Paint, type PersonModel } from './People';

const BALLU: Paint = { head: '#ff6f00', top: '#f5f5f5' };
const TURBANS = ['#e67e22', '#c0392b', '#f1c40f', '#8e44ad', '#16a085', '#d35400'];
const KURTAS = ['#3d6fb6', '#6d4c41', '#2e7d32', '#455a64', '#7b1fa2', '#b0bec5'];
const SHIRTS = ['#e8e2d0', '#90caf9', '#c5e1a5', '#ffe082', '#b0bec5'];
const SUITS = ['#c2185b', '#00897b', '#5e35b1', '#ef6c00', '#2e7d32'];
const DUPATTAS = ['#ffb300', '#f48fb1', '#80deea', '#fff176', '#ce93d8'];
const TEES = ['#1e88e5', '#43a047', '#e53935', '#fdd835', '#212121', '#8e24aa'];
const SIT_INSET = 0.3; // metres from the charpai's centre line toward its front edge

type Member = { model: PersonModel; scale: number; paint: Paint };

/** Who gets out of the vehicle: one trucker, a family of three, two students, or a guest. */
function partyOf(c: Customer): Member[] {
  const p = c.id;
  switch (c.kind) {
    case 'family':
      return [
        { model: 'person_man', scale: 1, paint: { top: SHIRTS[p % SHIRTS.length] } },
        { model: 'person_woman', scale: 0.96, paint: { top: SUITS[p % SUITS.length], head: DUPATTAS[(p * 3) % DUPATTAS.length] } },
        { model: 'person_kid', scale: 0.66, paint: { top: TEES[(p * 5) % TEES.length] } },
      ];
    case 'student':
      return [
        { model: 'person_student', scale: 1, paint: { top: TEES[p % TEES.length], head: TEES[(p + 2) % TEES.length] } },
        { model: 'person_student', scale: 0.97, paint: { top: TEES[(p + 3) % TEES.length], head: TEES[(p + 4) % TEES.length] } },
      ];
    case 'vip':
      return [{ model: 'person_woman', scale: 0.98, paint: { top: '#fafafa', head: '#ec407a' } }];
    default:
      return [
        {
          model: 'trucker',
          scale: 1,
          paint: c.name ? BALLU : { head: TURBANS[p % TURBANS.length], top: KURTAS[(p * 7) % KURTAS.length] },
        },
      ];
  }
}

/** Seat offsets along the charpai for a party of n. */
const SEAT_OFFSETS: Record<number, number[]> = { 1: [0], 2: [-0.4, 0.4], 3: [-0.62, 0, 0.62] };

function Bubble({ c }: { c: Customer }) {
  const name = c.name ? <div className="bubble-name">{c.name}</div> : null;
  if (c.phase === 'waiting') {
    const frac = c.patience / c.maxPatience;
    const color = frac > 0.5 ? '#4caf50' : frac > 0.25 ? '#f4b400' : '#e53935';
    return (
      <div className={`bubble ${c.kind}`}>
        {name}
        <div>{describeOrder(remaining(c))}</div>
        <div className="patience">
          <div style={{ width: `${frac * 100}%`, background: color }} />
        </div>
      </div>
    );
  }
  if (c.phase === 'queued') {
    const frac = c.patience / c.maxPatience;
    const color = frac > 0.5 ? '#4caf50' : frac > 0.25 ? '#f4b400' : '#e53935';
    return (
      <div className={`bubble ${c.kind} queued`}>
        {name}
        <div>Waiting for a charpai…</div>
        <div className="patience">
          <div style={{ width: `${frac * 100}%`, background: color }} />
        </div>
      </div>
    );
  }
  if (c.phase === 'eating') return <div className="bubble eating">{c.kind === 'vip' ? 'Filming… tasting…' : 'Eating…'}</div>;
  if (c.phase === 'leaving' && c.mood === 'angry') return <div className="bubble angry">{c.kind === 'family' ? 'Chalo, plaza chalte hain!' : 'Bahut der kar di!'}</div>;
  if (c.phase === 'leaving' && c.mood === 'happy') return <div className="bubble happy">{c.kind === 'student' ? 'Ekdum mast!' : 'Wah! Mazaa aa gaya'}</div>;
  return null;
}

function MemberFigure({ c, member, index, count, bubble }: { c: Customer; member: Member; index: number; count: number; bubble?: RefObject<THREE.Group | null> }) {
  const { model, rig } = usePerson(member.model, member.paint);
  const group = useRef<THREE.Group>(null);
  const [dx, dz] = doorSpot(c.bay, TYPES[c.kind]?.vehicle);
  const offset = (SEAT_OFFSETS[count] ?? SEAT_OFFSETS[1])[index] ?? 0;

  useFrame(({ clock }) => {
    const g = group.current;
    if (!g) return;
    const live = useGame.getState().kitchen.diner.customers.find((x) => x.id === c.id);
    if (!live) return;
    const t = clock.elapsedTime;
    g.visible = live.phase !== 'driving'; // still in the vehicle while it parks
    if (bubble?.current) bubble.current.visible = g.visible;
    if (live.phase === 'driving') return;
    g.scale.setScalar(member.scale);
    const seat = SEATS[live.seat];
    if (live.phase === 'queued') {
      // standing in front of the dhaba, side by side, looking at the charpais
      const [qx, qz] = queueSpot(live.queueSlot);
      g.position.set(qx + offset * 0.9, 0, qz);
      g.rotation.y = 0;
      pose(rig, 'stand', t, live.id + index * 1.3, false, false);
      if (live.patience / live.maxPatience < 0.35) rig.head.rotation.y = Math.sin(t * 2 + index) * 0.7; // looking around, fed up
      if (bubble?.current) bubble.current.position.set(qx, 2.05, qz);
      return;
    }
    if (seat && (live.phase === 'waiting' || live.phase === 'eating')) {
      // sit side by side on the charpai edge, facing the highway
      const ax = Math.cos(seat.rot);
      const az = -Math.sin(seat.rot);
      g.position.set(seat.x - Math.sin(seat.rot) * SIT_INSET + ax * offset, sitY(member.scale), seat.z - Math.cos(seat.rot) * SIT_INSET + az * offset);
      g.rotation.y = seat.rot + Math.PI;
      const impatient = live.phase === 'waiting' && live.patience / live.maxPatience < 0.3;
      pose(rig, live.phase === 'eating' ? 'eat' : 'sit', t, live.id + index * 1.7, impatient, false);
      if (bubble?.current) bubble.current.position.set(seat.x, 1.75, seat.z);
      return;
    }
    // walking from the vehicle (or the queue) to the charpai (or the queue), or back; the party walks in a loose line
    const seatSpot: [number, number] = seat ? standSpot(seat) : queueSpot(live.queueSlot);
    const fromQueue = live.phase === 'arriving' && live.walkFrom === 'queue';
    const start = fromQueue ? WALK_SEC - QUEUE_WALK_SEC : 0;
    const p = Math.max(0, Math.min(1, (live.phaseSec - start - index * (fromQueue ? 0.2 : 0.45)) / (WALK_SEC - start)));
    const from: [number, number] = live.phase === 'arriving' ? (fromQueue ? queueSpot(live.queueSlot) : [dx, dz]) : seatSpot;
    const to: [number, number] = live.phase === 'arriving' ? seatSpot : [dx, dz];
    const heading = Math.atan2(to[0] - from[0], to[1] - from[1]);
    const side = offset * 0.9;
    const x = from[0] + (to[0] - from[0]) * p + Math.cos(heading) * side;
    const z = from[1] + (to[1] - from[1]) * p - Math.sin(heading) * side;
    const floor = z > -6 ? FLOOR_Y : 0;
    const angry = live.mood === 'angry';
    const moving = p > 0 && p < 1;
    g.position.set(x, floor + (moving ? Math.abs(Math.sin(t * (angry ? 10 : 7.5))) * 0.035 : 0), z);
    g.rotation.y = heading;
    pose(rig, moving ? 'walk' : live.kind === 'vip' ? 'film' : 'stand', t, live.id + index, false, angry);
    if (bubble?.current && index === 0) bubble.current.position.set(x, floor + 2.05, z);
  });

  return (
    <group ref={group}>
      <primitive object={model} />
    </group>
  );
}

function CustomerParty({ c }: { c: Customer }) {
  const members = partyOf(c);
  const bubble = useRef<THREE.Group>(null);
  return (
    <group>
      {members.map((m, i) => (
        <MemberFigure key={i} c={c} member={m} index={i} count={members.length} bubble={i === 0 ? bubble : undefined} />
      ))}
      {c.phase !== 'driving' && (
        <group ref={bubble}>
          <Html center distanceFactor={8} zIndexRange={[10, 0]}>
            <Bubble c={c} />
          </Html>
        </group>
      )}
    </group>
  );
}

export function Customers() {
  const customers = useGame((s) => s.kitchen.diner.customers);
  return (
    <group>
      {customers.map((c) => (
        <CustomerParty key={c.id} c={c} />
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

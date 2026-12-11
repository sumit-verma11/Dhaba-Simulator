import { useRef, type RefObject } from 'react';
import { useWet } from './wetness';
import { useFrame } from '@react-three/fiber';
import { Html } from '@react-three/drei';
import * as THREE from 'three';
import { useGame } from '../game/store';
import { QUEUE_WALK_SEC, TYPES, WALK_SEC, describeOrder, remaining, type Customer } from '../game/customers';
import { Interactable } from './Interaction';
import { FLOOR_Y, SEATS, doorSpot, queueSpot, roadSpot, standSpot } from './layout';
import { lookAt, pose, sitY, usePerson, type Mood } from './People';
import { BALLU, VLOGGER, kidLook, manLook, studentLook, truckerLook, womanLook, type Member } from './looks';

const SIT_INSET = 0.3; // metres from the charpai's centre line toward its front edge
const LOOK_RANGE = 4.5; // seated customers turn their heads to watch the player within this distance

/** Who gets out of the vehicle: one trucker, a family of three, two students, or a guest. */
function partyOf(c: Customer): Member[] {
  const p = c.id;
  switch (c.kind) {
    case 'family':
      return [
        { model: 'person_man', scale: 1, look: manLook(p) },
        { model: 'person_woman', scale: 0.95, look: womanLook(p + 0.5) },
        { model: 'person_kid', scale: 0.62, look: kidLook(p + 0.25) },
      ];
    case 'student':
      return [
        { model: 'person_student', scale: 1, look: studentLook(p) },
        { model: 'person_student', scale: 0.97, look: studentLook(p + 0.37) },
      ];
    case 'vip':
      return [{ model: 'person_woman', scale: 0.98, look: VLOGGER }];
    default:
      return [{ model: 'trucker', scale: c.name ? 1.04 : 0.97 + (p % 5) * 0.02, look: c.name ? BALLU : truckerLook(p) }];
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
  const { model, rig } = usePerson(member.model, member.look);
  useWet(model);
  const group = useRef<THREE.Group>(null);
  const [dx, dz] = c.walkIn ? roadSpot(c.id) : doorSpot(c.bay, TYPES[c.kind]?.vehicle);
  const offset = (SEAT_OFFSETS[count] ?? SEAT_OFFSETS[1])[index] ?? 0;

  useFrame(({ clock, camera }) => {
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
      const fedUp = live.patience / live.maxPatience < 0.35;
      pose(rig, 'stand', t, live.id + index * 1.3, fedUp, false);
      if (fedUp) rig.head.rotation.y = Math.sin(t * 2 + index) * 0.7; // looking around for a free charpai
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
      // the first one orders out loud as they sit down; the others chat now and then
      const ordering = live.phase === 'waiting' && live.phaseSec < 2.5 && index === 0;
      const chatting = live.phase === 'waiting' && count > 1 && Math.sin(t * 0.7 + index * 2.1 + live.id) > 0.85;
      const mood: Mood = impatient ? 'impatient' : ordering || chatting ? 'talking' : 'neutral';
      pose(rig, live.phase === 'eating' ? 'eat' : 'sit', t, live.id + index * 1.7, impatient, false, live.phase === 'eating' ? 'neutral' : mood);
      // rain coming through the broken roof: hands over the head, scowling
      if (live.phase === 'waiting' && useGame.getState().kitchen.diner.wetSeats?.includes(live.seat)) {
        rig.upper_arm_L.rotation.set(-2.5, 0, -0.35);
        rig.upper_arm_R.rotation.set(-2.5, 0, 0.35);
        rig.forearm_L.rotation.set(-1.5, 0, 0);
        rig.forearm_R.rotation.set(-1.5, 0, 0);
        rig.head.rotation.x = 0.25;
      }
      // waiting customers watch the player come over
      if (live.phase === 'waiting' && camera.position.distanceTo(g.position) < LOOK_RANGE) lookAt(rig, g, camera.position, 0.85);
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
    const leavingMood: Mood = live.phase === 'leaving' ? (angry ? 'angry' : live.mood === 'happy' ? 'happy' : 'neutral') : 'neutral';
    pose(rig, moving ? 'walk' : live.kind === 'vip' ? 'film' : 'stand', t, live.id + index, false, angry, leavingMood);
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

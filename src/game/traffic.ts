// Highway traffic: trucks, cars and motorbikes on two lanes of NH-44.
// Each vehicle follows the one ahead with the Intelligent Driver Model (it accelerates
// toward its own top speed and brakes to keep a safe gap), and brakes for customer
// vehicles turning into the dhaba or pulling out onto the highway. Pure functions.
import { BAYS, ROAD_HALF } from './geometry';
import { DEPART_SEC, DRIVE_SEC, type Truck, type VehicleKind } from './customers';

export type Lane = 1 | -1; // 1 travels toward +x (the near lane), -1 toward -x
export type Car = { id: number; kind: VehicleKind; lane: Lane; x: number; speed: number; top: number; length: number; look: number };
export type Traffic = { cars: Car[] };

export const LENGTH: Record<VehicleKind, number> = { truck: 7.6, car: 3.9, bike: 2.0 };
export const MIN_GAP = 2.5; // metres bumper to bumper when stopped
export const HEADWAY = 1.4; // seconds of following distance
export const ACCEL = 1.6; // m/s²
export const COMFORT_BRAKE = 2.5; // m/s²
export const MAX_BRAKE = 9; // m/s² (emergency)

const SPEC: { kind: VehicleKind; top: number; lane: Lane; x: number; look: number }[] = [
  { kind: 'truck', top: 14, lane: 1, x: -260, look: 2 },
  { kind: 'car', top: 22, lane: 1, x: -150, look: 1 },
  { kind: 'truck', top: 15, lane: 1, x: -40, look: 4 },
  { kind: 'bike', top: 16, lane: 1, x: 90, look: 3 },
  { kind: 'truck', top: 13, lane: 1, x: 200, look: 6 },
  { kind: 'truck', top: 12, lane: -1, x: 240, look: 3 },
  { kind: 'car', top: 21, lane: -1, x: 120, look: 5 },
  { kind: 'truck', top: 16, lane: -1, x: 10, look: 8 },
  { kind: 'car', top: 20, lane: -1, x: -110, look: 2 },
  { kind: 'truck', top: 14, lane: -1, x: -230, look: 9 },
];

export const newTraffic = (): Traffic => ({
  cars: SPEC.map((s, i) => ({ id: i, kind: s.kind, lane: s.lane, x: s.x, speed: s.top, top: s.top, length: LENGTH[s.kind], look: s.look })),
});

/** A customer's vehicle while it is on the near lane: where its back bumper is and how fast it goes. */
export type Obstacle = { x: number; speed: number; length: number };

/**
 * Where customer vehicles block the near lane. Arriving: they drive along the lane from
 * 110 m before their bay, braking all the way, and stay in the lane until they have turned
 * off (90% of the way). Departing: they join the lane after reversing out and accelerate away.
 * These numbers follow the routes in scene/layout.ts.
 */
export function laneObstacles(trucks: Truck[]): Obstacle[] {
  const out: Obstacle[] = [];
  for (const t of trucks) {
    const bayX = BAYS[t.bay];
    const len = LENGTH[t.vehicle ?? 'truck'];
    if (t.phase === 'arriving') {
      const p = Math.min(1, t.t / DRIVE_SEC);
      const u = 1 - (1 - p) * (1 - p);
      if (u >= 0.9) continue; // turned off into the lot
      const along = Math.min(1, u / 0.8); // the lane part of the route
      const front = bayX - 110 + along * 108;
      const speed = (2 * (1 - p) * 110) / DRIVE_SEC; // derivative of the eased path
      out.push({ x: front - len, speed, length: len });
    } else if (t.phase === 'departing') {
      const p = Math.min(1, t.t / DEPART_SEC);
      if (p < 0.3) continue; // still reversing in the lot
      const q = (p - 0.3) / 0.7;
      const u = q * q;
      if (u < 0.04) continue; // swinging out, not yet in the lane
      const front = bayX + 3 + u * 117;
      const speed = (2 * q * 117) / (0.7 * DEPART_SEC);
      out.push({ x: front - len, speed, length: len });
    }
  }
  return out;
}

/** Seconds a vehicle joining from the lot needs before a car on the near lane reaches the joining point. */
export const PULL_OUT_GAP_SEC = 4.5;
const PULL_OUT_MIN_GAP = 25; // metres, even for slow traffic

/** Bays whose vehicles must wait at the lot exit: a near-lane car is at, or too soon to reach, the point
 * where they join (just past their bay). */
export function blockedBays(tr: Traffic): number[] {
  const out: number[] = [];
  BAYS.forEach((bayX, bay) => {
    const join = bayX + 3;
    for (const c of tr.cars) {
      if (c.lane !== 1) continue;
      let behind = join - c.x; // distance until this car's front reaches the joining point
      if (behind < -ROAD_HALF) behind += 2 * ROAD_HALF;
      if (behind > ROAD_HALF) behind -= 2 * ROAD_HALF;
      const passing = behind <= 0 && behind > -(c.length + 6);
      const coming = behind > 0 && behind < Math.max(PULL_OUT_MIN_GAP, c.speed * PULL_OUT_GAP_SEC);
      if (passing || coming) {
        out.push(bay);
        return;
      }
    }
  });
  return out;
}

/** The Intelligent Driver Model: acceleration given speed, top speed, gap and closing speed. */
export function idm(speed: number, top: number, gap: number, closing: number): number {
  const desired = MIN_GAP + speed * HEADWAY + (speed * closing) / (2 * Math.sqrt(ACCEL * COMFORT_BRAKE));
  const free = 1 - Math.pow(speed / top, 4);
  const interaction = gap > 0.1 ? Math.pow(Math.max(0, desired) / gap, 2) : 100;
  return Math.max(-MAX_BRAKE, ACCEL * (free - interaction));
}

const wrap = (x: number) => (x > ROAD_HALF ? x - 2 * ROAD_HALF : x < -ROAD_HALF ? x + 2 * ROAD_HALF : x);

/** Where a flooded highway is impassable: near-lane traffic stops before x = +CLOSURE_X, far-lane before -CLOSURE_X. */
export const CLOSURE_X = 34;

/** Moves every vehicle by dt seconds. When `closed`, the water ahead stops traffic in both directions
 * and a jam builds up either side of the dhaba. */
export function stepTraffic(tr: Traffic, dt: number, obstacles: Obstacle[] = [], closed = false): Traffic {
  const cars = tr.cars.map((c) => {
    // distance ahead along the direction of travel, wrapping round the road loop
    const ahead = (x: number) => {
      const d = (x - c.x) * c.lane;
      return d > 0 ? d : d + 2 * ROAD_HALF;
    };
    let gap = Infinity;
    let leaderSpeed = c.speed;
    for (const o of tr.cars) {
      if (o === c || o.lane !== c.lane) continue;
      const d = ahead(o.x) - o.length;
      if (d < gap) {
        gap = d;
        leaderSpeed = o.speed;
      }
    }
    if (c.lane === 1) {
      for (const o of obstacles) {
        const d = o.x - c.x; // obstacle's back bumper ahead of our front
        if (d > -o.length && d < gap) {
          gap = Math.max(0.01, d);
          leaderSpeed = o.speed;
        }
      }
    }
    if (closed) {
      // the water line ahead, as a stopped vehicle (only if we have not already passed it)
      const line = c.lane * CLOSURE_X;
      const d = (line - c.x) * c.lane;
      if (d > -1 && d < gap) {
        gap = Math.max(0.01, d);
        leaderSpeed = 0;
      }
    }
    const a = idm(c.speed, c.top, gap, c.speed - leaderSpeed);
    const speed = Math.max(0, c.speed + a * dt);
    const move = Math.min(speed * dt, Math.max(0, gap - 0.5)); // never drive into the one ahead
    return { ...c, speed, x: wrap(c.x + c.lane * move) };
  });
  return { cars };
}

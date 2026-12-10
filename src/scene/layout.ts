// World positions shared by the scene: seats, parking bays and truck routes.
import * as THREE from 'three';

export type SeatSpot = { x: number; z: number; rot: number };

export const FLOOR_Y = 0.2;
export const HIGHWAY_Z = -30;
export const LANE_IN_Z = HIGHWAY_Z + 2; // lane heading +x (toward the dhaba's entrance side)

// Charpais in the serving area, in seat-index order (matches SEAT_COUNT in game/kitchen.ts).
export const SEATS: SeatSpot[] = [
  { x: -5, z: -2.5, rot: 0 },
  { x: -1.5, z: -3, rot: 0.1 },
  { x: 2.5, z: -2.5, rot: -0.08 },
  { x: 5.8, z: -1, rot: Math.PI / 2 },
];

// Parking bays (matches BAY_COUNT in game/customers.ts). Trucks park nose-in, facing the dhaba (+z).
export const BAY_Z = -17;
export const BAYS: number[] = [-21, -14, -7, 7, 14, 21, -28, 28];

/** Where the driver climbs down: the right-hand (driver's) side of the cab, which is -x for a vehicle facing +z. */
export function doorSpot(bay: number, vehicle: 'truck' | 'car' | 'bike' = 'truck'): [number, number] {
  if (vehicle === 'car') return [BAYS[bay] - 1.3, BAY_Z + 0.3];
  if (vehicle === 'bike') return [BAYS[bay] - 0.7, BAY_Z];
  return [BAYS[bay] - 1.6, BAY_Z - 2.6];
}

/** Point in front of a charpai where the customer stands before sitting. */
export function standSpot(s: SeatSpot): [number, number] {
  const d = 1.3; // metres in front (local -z, toward the highway)
  return [s.x - Math.sin(s.rot) * d, s.z - Math.cos(s.rot) * d];
}

const v = (x: number, z: number) => new THREE.Vector3(x, 0, z);

/** Highway to bay: brake along the lane, swing in, and pull forward into the bay. */
export function arrivalRoute(bay: number): THREE.CatmullRomCurve3 {
  const x = BAYS[bay];
  return new THREE.CatmullRomCurve3([
    v(x - 110, LANE_IN_Z),
    v(x - 40, LANE_IN_Z),
    v(x - 16, LANE_IN_Z),
    v(x - 6, LANE_IN_Z + 1.5),
    v(x - 1, LANE_IN_Z + 5),
    v(x, BAY_Z - 2.5),
    v(x, BAY_Z),
  ]);
}

/** Reverse straight back out of the bay. */
export function reverseRoute(bay: number): THREE.LineCurve3 {
  const x = BAYS[bay];
  return new THREE.LineCurve3(v(x, BAY_Z), v(x, BAY_Z - 6.5));
}

/** From the reversed position, swing onto the highway and drive off. */
export function departureRoute(bay: number): THREE.CatmullRomCurve3 {
  const x = BAYS[bay];
  return new THREE.CatmullRomCurve3([
    v(x, BAY_Z - 6.5),
    v(x + 3, LANE_IN_Z + 2),
    v(x + 12, LANE_IN_Z),
    v(x + 40, LANE_IN_Z),
    v(x + 120, LANE_IN_Z),
  ]);
}

/** Where waiting parties stand, just in front of the dhaba, when every charpai is taken. */
export const QUEUE_SPOTS: [number, number][] = [
  [0, -7.3],
  [2.3, -7.6],
  [-2.3, -7.6],
  [4.6, -7.9],
  [-4.6, -7.9],
];
export const queueSpot = (slot: number | undefined): [number, number] => QUEUE_SPOTS[slot ?? 0] ?? QUEUE_SPOTS[0];

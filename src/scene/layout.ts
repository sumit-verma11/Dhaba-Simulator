// World positions shared by the scene: seats (charpais) and where customers walk from.
export type SeatSpot = { x: number; z: number; rot: number };

export const FLOOR_Y = 0.2;

// Charpais in the serving area, in seat-index order (matches SEAT_COUNT in game/kitchen.ts).
export const SEATS: SeatSpot[] = [
  { x: -5, z: -2.5, rot: 0 },
  { x: -1.5, z: -3, rot: 0.1 },
  { x: 2.5, z: -2.5, rot: -0.08 },
  { x: 5.8, z: -1, rot: Math.PI / 2 },
];

/** Where a customer parks and walks in from (in the lot, toward the highway). */
export const PARKING_Z = -16;

/** Point in front of a charpai where the customer stands before sitting. */
export function standSpot(s: SeatSpot): [number, number] {
  const d = 1.3; // metres in front (local -z, toward the highway)
  return [s.x - Math.sin(s.rot) * d, s.z - Math.cos(s.rot) * d];
}

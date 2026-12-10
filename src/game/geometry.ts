// Plain numbers for where things are in the world, shared by the simulation and the scene.
export const HIGHWAY_Z = -30;
export const LANE_OFFSET = 2;
export const LANE_IN_Z = HIGHWAY_Z + LANE_OFFSET; // lane heading +x, the one customers turn in from
export const BAY_Z = -17;
// Parking bays (matches BAY_COUNT in customers.ts). Vehicles park nose-in, facing the dhaba (+z).
export const BAYS: number[] = [-21, -14, -7, 7, 14, 21, -28, 28];
export const ROAD_HALF = 300; // the highway runs from x = -300 to 300

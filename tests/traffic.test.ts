import { describe, expect, it } from 'vitest';
import { idm, laneObstacles, newTraffic, stepTraffic, LENGTH, type Traffic } from '../src/game/traffic';
import { DRIVE_SEC, DEPART_SEC, type Truck } from '../src/game/customers';
import { BAYS } from '../src/game/geometry';

const run = (tr: Traffic, sec: number, trucksAt: (t: number) => Truck[]) => {
  let x = tr;
  let minGap = Infinity;
  for (let i = 0; i < sec * 20; i++) {
    const obstacles = laneObstacles(trucksAt(i / 20));
    x = stepTraffic(x, 0.05, obstacles);
    for (const c of x.cars.filter((c) => c.lane === 1)) {
      for (const o of obstacles) {
        const gap = o.x - c.x;
        if (gap > -o.length) minGap = Math.min(minGap, gap); // vehicle behind the obstacle's tail
      }
    }
  }
  return { traffic: x, minGap };
};

describe('highway traffic', () => {
  it('cruises at top speed on an empty road', () => {
    expect(idm(14, 14, Infinity, 0)).toBeCloseTo(0, 5);
    expect(idm(5, 14, Infinity, 0)).toBeGreaterThan(1);
  });

  it('brakes hard for a stopped vehicle close ahead', () => {
    expect(idm(15, 20, 10, 15)).toBeLessThan(-5);
  });

  it('vehicles in one lane never run into each other', () => {
    let tr = newTraffic();
    for (let i = 0; i < 20 * 120; i++) {
      tr = stepTraffic(tr, 0.05);
      for (const lane of [1, -1] as const) {
        const cars = tr.cars.filter((c) => c.lane === lane).sort((a, b) => (a.x - b.x) * lane);
        for (let k = 1; k < cars.length; k++) {
          expect(Math.abs(cars[k].x - cars[k - 1].x)).toBeGreaterThan(cars[k].length);
        }
      }
    }
  });

  it('a truck turning into the dhaba makes the traffic behind it slow down instead of driving through it', () => {
    // place a fast car right behind where the customer truck enters the lane
    const bay = 2;
    const tr: Traffic = {
      cars: [{ id: 0, kind: 'car', lane: 1, x: BAYS[bay] - 140, speed: 22, top: 22, length: LENGTH.car, look: 0 }],
    };
    const truck = (t: number): Truck[] =>
      t < DRIVE_SEC ? [{ id: 1, bay, vehicle: 'truck', phase: 'arriving', t, look: 0 }] : [];
    const r = run(tr, DRIVE_SEC + 10, truck);
    expect(r.minGap).toBeGreaterThan(0);
    expect(r.traffic.cars[0].x).toBeGreaterThan(BAYS[bay]); // and carries on afterwards
  });

  it('traffic gives way to a truck pulling out of the lot', () => {
    const bay = 3;
    const tr: Traffic = {
      cars: [{ id: 0, kind: 'truck', lane: 1, x: BAYS[bay] - 30, speed: 14, top: 14, length: LENGTH.truck, look: 0 }],
    };
    const truck = (t: number): Truck[] => (t < DEPART_SEC ? [{ id: 1, bay, vehicle: 'truck', phase: 'departing', t, look: 0 }] : []);
    expect(run(tr, DEPART_SEC + 5, truck).minGap).toBeGreaterThan(0);
  });

  it('customer vehicles only block the near lane while they are on it', () => {
    expect(laneObstacles([{ id: 1, bay: 0, vehicle: 'car', phase: 'parked', t: 0, look: 0 }])).toHaveLength(0);
    expect(laneObstacles([{ id: 1, bay: 0, vehicle: 'car', phase: 'arriving', t: DRIVE_SEC * 0.95, look: 0 }])).toHaveLength(0);
    expect(laneObstacles([{ id: 1, bay: 0, vehicle: 'car', phase: 'arriving', t: 1, look: 0 }])).toHaveLength(1);
  });
});

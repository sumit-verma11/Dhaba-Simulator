import { describe, expect, it } from 'vitest';
import { CLOSURE_X, blockedBays, idm, laneObstacles, newTraffic, stepTraffic, LENGTH, type Traffic } from '../src/game/traffic';
import { DRIVE_SEC, DEPART_SEC, MAX_PULL_OUT_WAIT, PULL_OUT_T, newDiner, stepDiner, type Diner, type Truck } from '../src/game/customers';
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

describe('pulling out onto the highway', () => {
  const lane1 = (x: number, speed = 15): Traffic => ({ cars: [{ id: 0, kind: 'truck', lane: 1, x, speed, top: 15, length: LENGTH.truck, look: 1 }] });
  const join = BAYS[0] + 3;

  it('a bay is blocked while a near-lane car is close, passing, or coming fast', () => {
    expect(blockedBays(lane1(join - 30))).toContain(0); // 2 s away at 15 m/s
    expect(blockedBays(lane1(join + 2))).toContain(0); // alongside the exit right now
    expect(blockedBays(lane1(join - 120))).not.toContain(0); // 8 s away: go
    expect(blockedBays(lane1(join + 20))).not.toContain(0); // already gone by
    expect(blockedBays(lane1(join - 20, 1))).toContain(0); // crawling, but too close
  });

  it('far-lane traffic never blocks (the dhaba is on the near side)', () => {
    const tr: Traffic = { cars: [{ id: 0, kind: 'car', lane: -1, x: join, speed: 20, top: 20, length: LENGTH.car, look: 1 }] };
    expect(blockedBays(tr)).toEqual([]);
  });

  const leaving = (waited = 0): Truck => ({ id: 1, bay: 0, vehicle: 'truck', phase: 'departing', t: PULL_OUT_T - 0.05, look: 1, waited });

  it('a leaving vehicle holds at the exit while blocked, then pulls out and toots if it waited', () => {
    let d: Diner = { ...newDiner(100000), trucks: [leaving()], pullOutBlocked: [0] };
    for (let i = 0; i < 30; i++) d = stepDiner(d, 0.1, 600, 4).diner;
    expect(d.trucks[0].t).toBeCloseTo(PULL_OUT_T);
    expect(d.trucks[0].waited).toBeGreaterThan(2.5);
    d = { ...d, pullOutBlocked: [] };
    const step = stepDiner(d, 0.1, 600, 4);
    expect(step.diner.trucks[0].t).toBeGreaterThan(PULL_OUT_T);
    const out = step.events.find((e) => e.type === 'pulled_out');
    expect(out && out.type === 'pulled_out' && out.waited).toBeGreaterThan(2.5);
  });

  it('a vehicle waiting too long noses out anyway, and other bays are not held', () => {
    let d: Diner = { ...newDiner(100000), trucks: [leaving(MAX_PULL_OUT_WAIT)], pullOutBlocked: [0] };
    d = stepDiner(d, 0.1, 600, 4).diner;
    expect(d.trucks[0].t).toBeGreaterThan(PULL_OUT_T);
    d = { ...newDiner(100000), trucks: [leaving()], pullOutBlocked: [3] };
    d = stepDiner(d, 0.1, 600, 4).diner;
    expect(d.trucks[0].t).toBeGreaterThan(PULL_OUT_T);
  });
});

describe('a flooded highway', () => {
  it('traffic stops at the water either side of the dhaba and a jam builds up', () => {
    let tr = newTraffic();
    for (let i = 0; i < 1200; i++) tr = stepTraffic(tr, 0.1, [], true);
    for (const c of tr.cars) {
      expect(c.speed).toBeLessThan(0.5);
      const ahead = (c.lane * CLOSURE_X - c.x) * c.lane;
      expect(ahead).toBeGreaterThan(-1); // nobody drove through the water
    }
    // queued nose to tail, not piled on top of each other
    for (const lane of [1, -1] as const) {
      const xs = tr.cars.filter((c) => c.lane === lane).map((c) => c.x).sort((a, b) => a - b);
      for (let i = 1; i < xs.length; i++) expect(xs[i] - xs[i - 1]).toBeGreaterThan(2);
    }
    // the water goes down: they drive on
    for (let i = 0; i < 300; i++) tr = stepTraffic(tr, 0.1, [], false);
    expect(tr.cars.every((c) => c.speed > 5)).toBe(true);
  });
});

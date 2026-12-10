import { describe, expect, it } from 'vitest';
import {
  BAY_COUNT,
  DEPART_SEC,
  DRIVE_SEC,
  EAT_SEC,
  WALK_SEC,
  bill,
  deliver,
  newDiner,
  pickOrder,
  random,
  seatCustomer,
  stepDiner,
  type Diner,
} from '../src/game/customers';

const SEATS = 4;

function advance(d: Diner, seconds: number, minutes = 400) {
  let diner = d;
  const events = [];
  for (let t = 0; t < seconds; t += 0.5) {
    const r = stepDiner(diner, 0.5, minutes, SEATS);
    diner = r.diner;
    events.push(...r.events);
  }
  return { diner, events };
}

function withCustomer(order = { chai: 1, roti: 2, dal: 1 }) {
  // nextArrivalMin far away so no random arrivals interfere
  const d = { ...newDiner(0), nextArrivalMin: 1e9 };
  return seatCustomer(d, order, SEATS)!.diner;
}

describe('customers', () => {
  it('random numbers are deterministic and in range', () => {
    const [a, s] = random(42);
    expect(random(42)[0]).toBe(a);
    expect(a).toBeGreaterThanOrEqual(0);
    expect(a).toBeLessThan(1);
    expect(random(s)[0]).not.toBe(a);
  });

  it('picks orders from the content file', () => {
    expect(pickOrder(0)).toEqual({ chai: 1, roti: 0, dal: 0, paratha: 0, lassi: 0 });
    expect(pickOrder(0.999).roti).toBe(4);
  });

  it('arrives over time and fills seats only up to the seat count', () => {
    let d = newDiner(300, 7);
    for (let m = 300; m < 900; m += 5) d = stepDiner(d, 0.1, m, SEATS).diner;
    expect(d.customers.length).toBeGreaterThan(0);
    expect(d.customers.length).toBeLessThanOrEqual(SEATS);
    expect(new Set(d.customers.map((c) => c.seat)).size).toBe(d.customers.length);
  });

  it('walks in, waits, eats a full order and pays with a tip for great food', () => {
    let d = advance(withCustomer(), DRIVE_SEC + WALK_SEC + 1).diner;
    expect(d.customers[0].phase).toBe('waiting');

    let r = deliver(d, 0, { chai: 95 });
    expect(r.ok).toBe(true);
    expect(r.message).toContain('2 roti');
    r = deliver(r.diner, 0, { roti: [90, 92, 88], dal: 92 });
    expect(r.leftover.roti).toEqual([88]);
    expect(r.diner.customers[0].phase).toBe('eating');

    const done = advance(r.diner, EAT_SEC + 1);
    const paid = done.events.find((e) => e.type === 'paid');
    expect(paid && paid.type === 'paid' && paid.amount).toBe(15 + 16 + 30);
    expect(paid && paid.type === 'paid' && paid.tip).toBeGreaterThan(0);
    expect(done.diner.stats.served).toBe(1);
  });

  it('leaves angry when nobody serves them', () => {
    const d = withCustomer({ chai: 1, roti: 0, dal: 0 });
    const r = advance(d, 400);
    expect(r.events.some((e) => e.type === 'angry')).toBe(true);
    expect(r.diner.stats.angry).toBe(1);
    expect(r.diner.customers).toHaveLength(0);
  });

  it('refuses food nobody ordered, and food before they sit', () => {
    const d = withCustomer({ chai: 0, roti: 2, dal: 0 });
    expect(deliver(d, 0, { roti: [90] }).message).toBe('They are still on their way in');
    const waiting = advance(d, DRIVE_SEC + WALK_SEC + 1).diner;
    expect(deliver(waiting, 0, { chai: 90 }).ok).toBe(false);
    expect(deliver(waiting, 3, { chai: 90 }).message).toBe('Nobody is sitting here');
  });

  it('pays less for poor food', () => {
    const base = withCustomer({ chai: 0, roti: 2, dal: 1 }).customers[0];
    const good = bill({ ...base, qualities: [90, 90, 90] });
    const bad = bill({ ...base, qualities: [30, 30, 30] });
    expect(good.amount).toBeGreaterThan(bad.amount);
    expect(bad.mood).toBe('angry');
  });

  it('drives in, parks, walks to the seat, and the truck leaves after the driver', () => {
    let d = withCustomer({ chai: 1, roti: 0, dal: 0 });
    expect(d.customers[0].phase).toBe('driving');
    expect(d.trucks[0].phase).toBe('arriving');
    let r = advance(d, DRIVE_SEC + 0.5);
    expect(r.events.some((e) => e.type === 'parked')).toBe(true);
    expect(r.diner.customers[0].phase).toBe('arriving');
    d = advance(r.diner, WALK_SEC + 0.5).diner;
    d = deliver(d, 0, { chai: 90 }).diner;
    r = advance(d, EAT_SEC + WALK_SEC + 1);
    expect(r.diner.customers).toHaveLength(0);
    expect(r.diner.trucks[0].phase).toBe('departing');
    r = advance(r.diner, DEPART_SEC + 1);
    expect(r.events.some((e) => e.type === 'departed')).toBe(true);
    expect(r.diner.trucks).toHaveLength(0);
  });

  it('needs a free parking bay as well as a free seat', () => {
    let d = { ...newDiner(0), nextArrivalMin: 1e9 };
    for (let i = 0; i < BAY_COUNT; i++) {
      const r = seatCustomer(d, { chai: 1, roti: 0, dal: 0 }, 99);
      expect(r).not.toBeNull();
      d = r!.diner;
    }
    expect(new Set(d.trucks.map((t) => t.bay)).size).toBe(BAY_COUNT);
    expect(seatCustomer(d, { chai: 1, roti: 0, dal: 0 }, 99)).toBeNull();
  });

  it('can reserve a specific bay and name a story customer', () => {
    const d = { ...newDiner(0), nextArrivalMin: 1e9 };
    const r = seatCustomer(d, { chai: 1, roti: 0, dal: 0 }, SEATS, { name: 'Ballu Paaji', bay: 3 })!;
    expect(r.customer.name).toBe('Ballu Paaji');
    expect(r.customer.bay).toBe(3);
  });
});

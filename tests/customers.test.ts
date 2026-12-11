import { describe, expect, it } from 'vitest';
import {
  BAY_COUNT,
  DEPART_SEC,
  DRIVE_SEC,
  EAT_SEC,
  WALK_SEC,
  QUEUE_PATIENCE_RATE,
  QUEUE_MAX,
  QUEUE_WALK_SEC,
  fullOrder,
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
    expect(pickOrder(0)).toEqual({ chai: 1, roti: 0, dal: 0, paratha: 0, lassi: 0, omelette: 0, curry: 0 });
    expect(pickOrder(0.999).roti).toBe(4);
  });

  it('arrives over time and fills seats only up to the seat count, the rest queue', () => {
    let d = newDiner(300, 7);
    for (let m = 300; m < 900; m += 5) d = stepDiner(d, 0.1, m, SEATS).diner;
    expect(d.customers.length).toBeGreaterThan(0);
    const seated = d.customers.filter((c) => c.seat >= 0);
    expect(seated.length).toBeLessThanOrEqual(SEATS);
    expect(new Set(seated.map((c) => c.seat)).size).toBe(seated.length);
    expect(d.customers.filter((c) => c.seat === -1).length).toBeLessThanOrEqual(QUEUE_MAX);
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

describe('queue for a charpai', () => {
  const full = () => {
    let d = newDiner(400);
    for (let i = 0; i < 4; i++) d = seatCustomer(d, fullOrder({ chai: 1 }), 4)!.diner;
    return d;
  };
  const step = (d: ReturnType<typeof newDiner>, sec: number) => {
    let x = d;
    const events: string[] = [];
    for (let i = 0; i < sec * 10; i++) {
      const r = stepDiner({ ...x, nextArrivalMin: 1e9 }, 0.1, 400, 4);
      x = r.diner;
      events.push(...r.events.map((e) => e.type));
    }
    return { diner: x, events };
  };

  it('a fifth party waits standing instead of being turned away; at most three wait', () => {
    let d = full();
    for (let i = 0; i < 3; i++) {
      const r = seatCustomer(d, fullOrder({ chai: 1 }), 4)!;
      expect(r.customer.seat).toBe(-1);
      expect(r.customer.queueSlot).toBe(i);
      d = r.diner;
    }
    expect(seatCustomer(d, fullOrder({ chai: 1 }), 4)).toBeNull();
    const r = step(d, DRIVE_SEC + WALK_SEC + 1);
    expect(r.events).toContain('queued');
    expect(r.diner.customers.filter((c) => c.phase === 'queued')).toHaveLength(3);
  });

  it('when a charpai frees up, the first in line walks over and sits', () => {
    let d = seatCustomer(full(), fullOrder({ chai: 1 }), 4)!.diner;
    d = step(d, DRIVE_SEC + WALK_SEC + 1).diner;
    // the party at charpai 2 gives up and leaves (no dishes left behind)
    d = { ...d, customers: d.customers.map((c) => (c.seat === 2 ? { ...c, phase: 'gone' as const } : c)) };
    const r = step(d, 0.2);
    expect(r.events).toContain('seated_from_queue');
    const moved = r.diner.customers.find((c) => c.id === 5)!;
    expect(moved.seat).toBe(2);
    expect(moved.walkFrom).toBe('queue');
    expect(step(r.diner, QUEUE_WALK_SEC + 0.2).diner.customers.find((c) => c.id === 5)!.phase).toBe('waiting');
  });

  it('a charpai with dirty dishes does not count as free', () => {
    let d = seatCustomer(full(), fullOrder({ chai: 1 }), 4)!.diner;
    d = step(d, DRIVE_SEC + WALK_SEC + 1).diner;
    d = { ...d, customers: d.customers.filter((c) => c.seat !== 1), dirty: { 1: { thalis: 0, glasses: 1 } } };
    expect(step(d, 1).diner.customers.find((c) => c.id === 5)!.phase).toBe('queued');
  });

  it('they lose patience more slowly while standing, but do leave', () => {
    let d = seatCustomer(full(), fullOrder({ chai: 1 }), 4)!.diner;
    d = step(d, DRIVE_SEC + WALK_SEC + 1).diner;
    const q = d.customers.find((c) => c.id === 5)!;
    const after = step(d, 10).diner.customers.find((c) => c.id === 5)!;
    expect(q.patience - after.patience).toBeCloseTo(10 * QUEUE_PATIENCE_RATE, 0);
    const r = step(d, 400);
    expect(r.events).toContain('angry');
  });
});

import { describe, expect, it } from 'vitest';
import { WALK_SEC, fullOrder, seatCustomer } from '../src/game/customers';
import {
  CHAI_WARM_SEC,
  SEAT_COUNT,
  STOCK,
  initialKitchen,
  servedChaiQuality,
  interact,
  promptFor,
  stepKitchen,
  type KitchenState,
  type Target,
} from '../src/game/kitchen';

function use(s: KitchenState, ...targets: Target[]): KitchenState {
  return targets.reduce((st, t) => interact(st, t).state, s);
}

function waitUntil(s: KitchenState, done: (s: KitchenState) => boolean): KitchenState {
  let st = s;
  for (let i = 0; i < 3000 && !done(st); i++) st = stepKitchen(st, 0.1, 400).state;
  return st;
}

/** A kitchen with no random arrivals and one seated customer. */
function withCustomer(order: { chai: number; roti: number; dal: number }) {
  const k = initialKitchen(100);
  const diner = { ...k.diner, nextArrivalMin: 1e9 };
  const seated = seatCustomer(diner, order, SEAT_COUNT)!;
  let s: KitchenState = { ...k, diner: seated.diner };
  s = waitUntil(s, (st) => st.diner.customers[0].phase === 'waiting');
  return s;
}

function makePerfectChai(s: KitchenState): KitchenState {
  let st = use(s, 'water', 'patila', 'leaves', 'patila', 'sugar', 'patila', 'ginger', 'patila', 'knob');
  st = waitUntil(st, (x) => x.pan.brewSec >= 4);
  st = use(st, 'milk', 'patila');
  st = waitUntil(st, (x) => x.pan.boilSec >= 1);
  st = use(st, 'knob');
  st = waitUntil(st, (x) => x.pan.temp < 92);
  st = use(st, 'knob');
  st = waitUntil(st, (x) => x.pan.boilSec >= 1);
  return use(st, 'knob');
}

describe('kitchen interactions', () => {
  it('hands hold one thing at a time', () => {
    const s = interact(initialKitchen(0), 'sugar').state;
    expect(interact(s, 'milk').message).toBe('Your hands are full');
    expect(interact(s, 'sugar').state.held).toBeNull();
  });

  it('serves chai to a waiting trucker who then pays', () => {
    let s = makePerfectChai(withCustomer({ chai: 1, roti: 0, dal: 0 }));
    s = use(s, 'glasses', 'patila');
    expect(s.held?.kind).toBe('chai');
    const r = interact(s, 'seat0');
    expect(r.state.held).toBeNull();
    expect(r.state.diner.customers[0].phase).toBe('eating');
    const after = waitUntil(r.state, (x) => x.diner.stats.served === 1);
    // full price + tip, minus small ingredients (patti 3, cheeni 1, adrak 2); the milk comes from the pantry
    expect(after.cash).toBe(100 + 15 + 5 - 6);
    expect(after.diner.stats.spent).toBe(6);
    expect(after.pantry.stock.milk).toBe(11.5);
  });

  it('claps dough into the tandoor and serves roti with dal on a thali', () => {
    let s = withCustomer({ chai: 0, roti: 2, dal: 1 });
    for (let i = 0; i < 2; i++) {
      s = use(s, 'dough', 'tandoor');
      expect(s.clap).not.toBeNull();
      s = [0.5, 0.5, 0.5].reduce((st, phase) => interact(st, 'tandoor', { clapPhase: phase }).state, s);
      expect(s.clap).toBeNull();
    }
    expect(s.tandoor.rotis).toHaveLength(2);
    s = waitUntil(s, (x) => x.tandoor.rotis.every((r) => r.doneness >= 80));
    s = use(s, 'tadka', 'thalis', 'tandoor', 'tandoor', 'dal_pot');
    expect(s.held).toMatchObject({ kind: 'thali', roti: [100, 100], dal: 92 });
    s = use(s, 'seat0');
    expect(s.held).toBeNull();
    expect(s.diner.customers[0].phase).toBe('eating');
  });

  it('bad claps make lumpy rotis', () => {
    let s = use(initialKitchen(0), 'dough', 'tandoor');
    s = [0, 0.1, 1].reduce((st, phase) => interact(st, 'tandoor', { clapPhase: phase }).state, s);
    expect(s.tandoor.rotis[0].flat).toBe(0);
  });

  it('cooks a new batch of dal when the handi is empty, for a price', () => {
    let s = { ...initialKitchen(500), dal: { servings: 0, tadka: false, cookingSec: 0 } };
    s = use(s, 'dal_pot');
    expect(s.cash).toBe(485); // ₹15 of masala; the dal itself comes from the pantry
    expect(s.pantry.stock.dal).toBe(3);
    s = waitUntil(s, (x) => x.dal.servings > 0);
    expect(s.dal.servings).toBe(10);
  });

  it('keeps unordered food in hand', () => {
    let s = withCustomer({ chai: 0, roti: 1, dal: 0 });
    s = { ...s, held: { kind: 'thali', roti: [90, 90], dal: 92 } };
    s = use(s, 'seat0');
    expect(s.held).toMatchObject({ kind: 'thali', roti: [90], dal: 92 });
  });

  it('shows what a seated customer wants', () => {
    const s = withCustomer({ chai: 1, roti: 2, dal: 1 });
    expect(promptFor(s, 'seat0')).toBe('Trucker wants 2 roti · dal · chai');
    expect(promptFor(s, 'seat1')).toBe('Empty charpai');
    expect(WALK_SEC).toBeGreaterThan(0);
  });

  it('charges for spices and uses pantry stock for milk and atta', () => {
    let s = initialKitchen(1000);
    s = use(s, 'water', 'patila', 'leaves', 'patila', 'milk', 'patila', 'tadka');
    expect(s.cash).toBe(1000 - 3 - 5);
    expect(s.pantry.stock.milk).toBe(11.5);
    s = use(s, 'dough', 'tandoor', 'tandoor', 'tandoor', 'tandoor');
    expect(s.pantry.stock.atta).toBeCloseTo(19.9);
    expect(s.diner.stats.spent).toBe(8);
  });

  it('cannot cook without stock', () => {
    let s = initialKitchen(1000);
    s = { ...s, pantry: { ...s.pantry, stock: { ...s.pantry.stock, milk: 0, atta: 0 } } };
    s = use(s, 'water', 'patila', 'leaves', 'patila');
    const r = interact(use(s, 'milk'), 'patila');
    expect(r.message).toMatch(/Out of milk/);
    expect(interact(initialKitchen(0, 360, 1, { pantry: s.pantry }), 'dough').message).toMatch(/Out of atta/);
  });

  it('has a limited stock of clean glasses and thalis', () => {
    let s = { ...initialKitchen(0), dishes: { thalis: 0, glasses: 1, sink: { thalis: 0, glasses: 0 } } };
    expect(interact(s, 'thalis').message).toBe('No clean thalis! Wash some at the sink');
    s = use(s, 'glasses');
    expect(s.dishes.glasses).toBe(0);
    s = use(s, 'glasses');
    expect(s.dishes.glasses).toBe(1);
    expect(STOCK.thalis).toBe(6);
  });

  it('leaves dirty dishes on the charpai, which must be cleared and washed', () => {
    let s = withCustomer({ chai: 1, roti: 1, dal: 0 });
    s = { ...s, held: { kind: 'chai', quality: 95, age: 0 }, dishes: { ...s.dishes, glasses: 7 } };
    s = use(s, 'seat0');
    s = { ...s, held: { kind: 'thali', roti: [90], dal: null }, dishes: { ...s.dishes, thalis: 5 } };
    s = use(s, 'seat0');
    s = waitUntil(s, (x) => x.diner.customers.length === 0);
    expect(s.diner.dirty[0]).toEqual({ thalis: 1, glasses: 1 });
    // nobody can sit there until it is cleared
    const blocked = seatCustomer({ ...s.diner, nextArrivalMin: 1e9 }, fullOrder({ chai: 1 }), 1);
    expect(blocked?.customer.seat).toBe(-1); // they have to stand and wait
    s = use(s, 'seat0');
    expect(s.held).toEqual({ kind: 'dirty', thalis: 1, glasses: 1 });
    s = use(s, 'sink');
    expect(s.dishes.sink).toEqual({ thalis: 1, glasses: 1 });
    s = use(s, 'sink', 'sink');
    expect(s.dishes).toEqual({ thalis: 6, glasses: 8, sink: { thalis: 0, glasses: 0 } });
    expect(interact(s, 'sink').message).toBe('Nothing to wash');
  });

  it('chai goes cold if it is not served quickly', () => {
    expect(servedChaiQuality(100, CHAI_WARM_SEC)).toBe(100);
    expect(servedChaiQuality(100, CHAI_WARM_SEC + 10)).toBe(90);
    expect(servedChaiQuality(100, 999)).toBe(60);
    let s: KitchenState = { ...initialKitchen(0), held: { kind: 'chai', quality: 100, age: 0 } };
    let warned = false;
    for (let i = 0; i < 350; i++) {
      const r = stepKitchen(s, 0.1, 400);
      if (r.events.some((e) => e.signal === 'chai_cold')) warned = true;
      s = r.state;
    }
    expect(warned).toBe(true);
    expect(s.held?.kind === 'chai' && s.held.age).toBeGreaterThan(CHAI_WARM_SEC);
  });
});

describe('hot food', () => {
  it('rotis and dal on a thali go cold after 45 seconds and lose quality', () => {
    let s = withCustomer({ chai: 0, roti: 1, dal: 1 });
    s = use(s, 'tadka');
    s = { ...s, held: { kind: 'thali', roti: [], dal: null }, tandoor: { rotis: [{ doneness: 85, flat: 1 }] } };
    s = use(s, 'tandoor', 'dal_pot');
    expect(s.held).toMatchObject({ kind: 'thali', roti: [100], dal: 92, age: 0 });
    const events: string[] = [];
    for (let i = 0; i < 650; i++) {
      const r = stepKitchen(s, 0.1, 400);
      s = r.state;
      events.push(...r.events.map((e) => e.signal));
    }
    expect(events).toContain('food_cold');
    s = use(s, 'seat0');
    // 65 s old: 20 points off each item
    expect(s.diner.customers[0].qualities).toEqual([80, 72]);
  });
});

import { describe, expect, it } from 'vitest';
import { WALK_SEC, seatCustomer } from '../src/game/customers';
import {
  SEAT_COUNT,
  initialKitchen,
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
    expect(after.cash).toBe(100 + 10 + 5); // full price + tip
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
    expect(s.held).toEqual({ kind: 'thali', roti: [100, 100], dal: 92 });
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
    expect(s.cash).toBe(420);
    s = waitUntil(s, (x) => x.dal.servings > 0);
    expect(s.dal.servings).toBe(10);
  });

  it('keeps unordered food in hand', () => {
    let s = withCustomer({ chai: 0, roti: 1, dal: 0 });
    s = { ...s, held: { kind: 'thali', roti: [90, 90], dal: 92 } };
    s = use(s, 'seat0');
    expect(s.held).toEqual({ kind: 'thali', roti: [90], dal: 92 });
  });

  it('shows what a seated customer wants', () => {
    const s = withCustomer({ chai: 1, roti: 2, dal: 1 });
    expect(promptFor(s, 'seat0')).toBe('Wants 2 roti · dal · chai');
    expect(promptFor(s, 'seat1')).toBe('Empty charpai');
    expect(WALK_SEC).toBeGreaterThan(0);
  });
});

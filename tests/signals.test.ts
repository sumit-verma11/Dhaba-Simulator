import { describe, expect, it } from 'vitest';
import { seatCustomer } from '../src/game/customers';
import { SEAT_COUNT, initialKitchen, interact, stepKitchen, type KitchenState, type Target } from '../src/game/kitchen';
import { signalsFor } from '../src/game/signals';

function act(s: KitchenState, t: Target, clapPhase = 0.5) {
  const after = interact(s, t, { clapPhase }).state;
  return { after, signals: signalsFor(s, after, t) };
}

describe('signals', () => {
  it('reports pickups, ingredients and the flame', () => {
    let s = initialKitchen(0);
    let r = act(s, 'water');
    expect(r.signals).toEqual(['pickup']);
    r = act(r.after, 'patila');
    expect(r.signals).toEqual(['ingredient']);
    r = act(r.after, 'knob');
    expect(r.signals).toEqual(['flame_on']);
    s = r.after;
    expect(act(s, 'patila').signals).toEqual(['fail']);
  });

  it('reports claps, the slap and a perfect roti', () => {
    let s = interact(interact(initialKitchen(0), 'dough').state, 'tandoor').state;
    let r = act(s, 'tandoor', 0.5);
    expect(r.signals).toEqual(['clap_good']);
    r = act(r.after, 'tandoor', 0.05);
    expect(r.signals).toEqual(['clap_miss']);
    s = r.after;
    r = act(s, 'tandoor', 0.5);
    expect(r.signals).toEqual(['slap']);
    let p = interact(interact(initialKitchen(0), 'dough').state, 'tandoor').state;
    p = interact(interact(p, 'tandoor').state, 'tandoor').state;
    expect(act(p, 'tandoor').signals).toEqual(['slap', 'perfect_roti']);
  });

  it('reports a full thali served and the order completed', () => {
    const k = initialKitchen(0);
    let s: KitchenState = { ...k, diner: seatCustomer({ ...k.diner, nextArrivalMin: 1e9 }, { chai: 0, roti: 1, dal: 1 }, SEAT_COUNT)!.diner };
    for (let i = 0; i < 100; i++) s = stepKitchen(s, 0.1, 400).state;
    s = { ...s, held: { kind: 'thali', roti: [90], dal: 92 } };
    expect(act(s, 'seat0').signals).toEqual(['served_item', 'order_complete', 'thali_served']);
  });
});

import { describe, expect, it } from 'vitest';
import { stepPan } from '../src/game/chai';
import { chaiPayment, initialKitchen, interact, promptFor, type KitchenState, type Target } from '../src/game/kitchen';

function use(s: KitchenState, ...targets: Target[]): KitchenState {
  return targets.reduce((st, t) => interact(st, t).state, s);
}

function waitUntil(s: KitchenState, done: (s: KitchenState) => boolean): KitchenState {
  let st = s;
  for (let i = 0; i < 1000 && !done(st); i++) st = { ...st, pan: stepPan(st.pan, 0.1).pan };
  return st;
}

describe('kitchen interactions', () => {
  it('picks up and puts back ingredients; hands hold one thing', () => {
    let s = interact(initialKitchen(0), 'sugar').state;
    expect(s.held).toEqual({ kind: 'ingredient', ing: 'sugar' });
    expect(interact(s, 'milk').message).toBe('Your hands are full');
    s = interact(s, 'sugar').state;
    expect(s.held).toBeNull();
  });

  it('runs the whole chai loop from water to a paid glass', () => {
    let s = use(initialKitchen(100), 'water', 'patila', 'leaves', 'patila', 'sugar', 'patila', 'ginger', 'patila');
    expect(s.held).toBeNull();
    s = use(s, 'knob'); // flame on
    s = waitUntil(s, (st) => st.pan.brewSec >= 4);
    s = use(s, 'milk', 'patila');
    s = waitUntil(s, (st) => st.pan.temp >= 100);
    s = waitUntil(s, (st) => st.pan.boilSec >= 1);
    s = use(s, 'knob'); // flame off: first boil
    s = waitUntil(s, (st) => st.pan.temp < 92); // let it settle
    s = use(s, 'knob');
    s = waitUntil(s, (st) => st.pan.boilSec >= 1);
    s = use(s, 'knob'); // second boil
    expect(s.pan.boilsAfterMilk).toBe(2);

    s = use(s, 'glasses', 'patila');
    expect(s.held?.kind).toBe('chai');
    const r = interact(s, 'counter');
    expect(r.state.cash).toBe(115);
    expect(r.state.chaiSold).toBe(1);
    expect(r.message).toContain('Perfect');
  });

  it('refuses to pour before the chai is ready', () => {
    const s = use(initialKitchen(0), 'water', 'patila', 'glasses');
    expect(interact(s, 'patila').message).toBe('The chai is not ready yet');
  });

  it('pays less for worse chai', () => {
    expect(chaiPayment(95)).toBeGreaterThan(chaiPayment(75));
    expect(chaiPayment(75)).toBeGreaterThan(chaiPayment(30));
  });

  it('shows context prompts', () => {
    const s = interact(initialKitchen(0), 'milk').state;
    expect(promptFor(s, 'patila')).toBe('Click: add doodh');
    expect(promptFor(initialKitchen(0), 'knob')).toBe('Click: turn flame on');
  });
});

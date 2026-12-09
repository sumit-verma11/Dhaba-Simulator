import { describe, expect, it } from 'vitest';
import {
  CUPS_PER_BATCH,
  OVERFLOW_SEC,
  addIngredient,
  chaiQuality,
  emptyPan,
  isReady,
  pourCup,
  setFlame,
  stepPan,
  type ChaiPan,
  type Ingredient,
} from '../src/game/chai';

function add(pan: ChaiPan, ...ings: Ingredient[]): ChaiPan {
  return ings.reduce((p, i) => {
    const r = addIngredient(p, i);
    expect(r.ok, r.message).toBe(true);
    return r.pan;
  }, pan);
}

function run(pan: ChaiPan, seconds: number): ChaiPan {
  let p = pan;
  for (let t = 0; t < seconds; t += 0.1) p = stepPan(p, 0.1).pan;
  return p;
}

/** Heat until boiling, hold for `hold` seconds, then take it off the flame. */
function oneBoil(pan: ChaiPan, hold = 1): ChaiPan {
  let p = setFlame(pan, true);
  while (p.temp < 100) p = stepPan(p, 0.1).pan;
  p = run(p, hold);
  return setFlame(p, false);
}

describe('chai', () => {
  it('enforces the order: water first, patti before milk', () => {
    expect(addIngredient(emptyPan(), 'leaves').ok).toBe(false);
    const withWater = add(emptyPan(), 'water');
    expect(addIngredient(withWater, 'milk').ok).toBe(false);
    expect(addIngredient(withWater, 'water').ok).toBe(false);
  });

  it('heats with the flame on and cools with it off', () => {
    let p = setFlame(add(emptyPan(), 'water'), true);
    p = run(p, 2);
    expect(p.temp).toBeGreaterThan(60);
    p = run(setFlame(p, false), 2);
    expect(p.temp).toBeLessThan(60);
  });

  it('makes perfect chai with brewing and two careful boils', () => {
    let p = add(emptyPan(), 'water', 'leaves', 'ginger', 'sugar');
    p = run(setFlame(p, true), 9); // boil and brew the patti
    p = add(setFlame(p, false), 'milk');
    p = oneBoil(p);
    p = run(p, 3); // let it settle
    p = oneBoil(p);
    expect(isReady(p)).toBe(true);
    expect(p.boilsAfterMilk).toBe(2);
    expect(p.spilled).toBe(false);
    expect(chaiQuality(p)).toBeGreaterThanOrEqual(90);
  });

  it('boils over if left rising too long', () => {
    let p = add(emptyPan(), 'water', 'leaves', 'milk');
    p = run(setFlame(p, true), 6 + OVERFLOW_SEC);
    expect(p.spilled).toBe(true);
    expect(p.flame).toBe(false);
    expect(p.cupsLeft).toBe(CUPS_PER_BATCH - 1);
  });

  it('pours cups until the pan is empty', () => {
    let p = add(emptyPan(), 'water', 'leaves', 'milk');
    p = oneBoil(p);
    const qualities: number[] = [];
    for (let i = 0; i < CUPS_PER_BATCH; i++) {
      const r = pourCup(p);
      expect(r).not.toBeNull();
      qualities.push(r!.quality);
      p = r!.pan;
    }
    expect(pourCup(p)).toBeNull();
    expect(p.contents.water).toBe(false);
    expect(new Set(qualities).size).toBe(1);
  });

  it('cannot pour unfinished chai', () => {
    expect(pourCup(add(emptyPan(), 'water', 'leaves'))).toBeNull();
  });
});

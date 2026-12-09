import { describe, expect, it } from 'vitest';
import {
  TANDOOR_SLOTS,
  clapPhase,
  clapScore,
  emptyTandoor,
  pullRoti,
  rotiQuality,
  rotiState,
  slapRoti,
  stepTandoor,
} from '../src/game/roti';
import { DAL_BATCH_COST, DAL_COOK_SEC, DAL_SERVINGS, addTadka, freshDal, serveDal, startBatch, stepDal } from '../src/game/dal';

describe('roti', () => {
  it('scores claps by timing, best at the centre of the bar', () => {
    expect(clapScore(0.5)).toBe(1);
    expect(clapScore(0.6)).toBeCloseTo(0.6);
    expect(clapScore(0.1)).toBe(0);
    expect(clapPhase(0)).toBe(0);
    expect(clapPhase(1 / 0.9)).toBeCloseTo(1);
  });

  it('cooks rotis over time, perfect then burnt', () => {
    let t = slapRoti(emptyTandoor(), 1).tandoor;
    expect(rotiState(t.rotis[0].doneness)).toBe('raw');
    t = stepTandoor(t, 9);
    expect(rotiState(t.rotis[0].doneness)).toBe('ready');
    expect(rotiQuality(t.rotis[0])).toBe(100);
    t = stepTandoor(t, 6);
    expect(rotiState(t.rotis[0].doneness)).toBe('burnt');
    expect(rotiQuality(t.rotis[0])).toBeLessThan(60);
  });

  it('holds at most four rotis and pulls the most-cooked first', () => {
    let t = emptyTandoor();
    t = slapRoti(t, 1).tandoor;
    t = stepTandoor(t, 5);
    for (let i = 1; i < TANDOOR_SLOTS; i++) t = slapRoti(t, 0.5).tandoor;
    expect(slapRoti(t, 1).ok).toBe(false);
    const pulled = pullRoti(t)!;
    expect(pulled.tandoor.rotis).toHaveLength(TANDOOR_SLOTS - 1);
    expect(pulled.quality).toBeGreaterThan(rotiQuality({ doneness: 0, flat: 0.5 }));
  });

  it('lumpy rotis are worth less', () => {
    expect(rotiQuality({ doneness: 85, flat: 1 })).toBeGreaterThan(rotiQuality({ doneness: 85, flat: 0.2 }));
  });
});

describe('dal', () => {
  it('serves 10 portions, better with tadka', () => {
    let pot = freshDal();
    const plain = serveDal(pot)!;
    expect(plain.quality).toBe(65);
    pot = addTadka(plain.pot).pot;
    const tadka = serveDal(pot)!;
    expect(tadka.quality).toBe(92);
    expect(tadka.pot.servings).toBe(DAL_SERVINGS - 2);
  });

  it('needs a new paid batch once empty', () => {
    let pot = { ...freshDal(), servings: 1 };
    pot = serveDal(pot)!.pot;
    expect(serveDal(pot)).toBeNull();
    expect(startBatch(pot, 10).ok).toBe(false);
    const r = startBatch(pot, 500);
    expect(r.cost).toBe(DAL_BATCH_COST);
    let p = r.pot;
    p = stepDal(p, DAL_COOK_SEC / 2).pot;
    expect(p.servings).toBe(0);
    const done = stepDal(p, DAL_COOK_SEC);
    expect(done.done).toBe(true);
    expect(done.pot.servings).toBe(DAL_SERVINGS);
  });
});

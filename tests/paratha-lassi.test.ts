import { describe, expect, it } from 'vitest';
import {
  BURNT_AT,
  brushGhee,
  emptyTawa,
  flipParatha,
  liftParatha,
  parathaQuality,
  placeParatha,
  sideState,
  stepTawa,
  TAWA_SLOTS,
} from '../src/game/paratha';
import { addCurd, addSugar, churn, emptyMatka, LASSI_SERVINGS, pourLassi, readyToChurn } from '../src/game/lassi';

const cook = (t: ReturnType<typeof emptyTawa>, sec: number) => {
  let x = t;
  for (let i = 0; i < sec * 10; i++) x = stepTawa(x, 0.1, true).tawa;
  return x;
};

describe('aloo paratha on the tawa', () => {
  it('cooks the underside, flips, and comes off golden on both sides', () => {
    let t = placeParatha(emptyTawa(), 1).tawa;
    t = cook(t, 9);
    expect(sideState(t.parathas[0].down)).toBe('golden');
    expect(sideState(t.parathas[0].up)).toBe('raw');
    t = flipParatha(t).tawa;
    t = cook(t, 9);
    t = brushGhee(t).tawa;
    const r = liftParatha(t)!;
    expect(r.quality).toBe(100); // golden both sides, perfect roll, ghee (capped)
    expect(r.tawa.parathas).toHaveLength(0);
  });

  it('asks to be flipped when golden underneath, and warns when burning', () => {
    let t = placeParatha(emptyTawa(), 1).tawa;
    const events: string[] = [];
    for (let i = 0; i < 200; i++) {
      const r = stepTawa(t, 0.1, true);
      t = r.tawa;
      events.push(...r.events);
    }
    expect(events).toContain('flip_me');
    expect(events).toContain('burning');
    expect(t.parathas[0].down).toBeGreaterThan(BURNT_AT);
  });

  it('only cooks on a lit burner', () => {
    const t = placeParatha(emptyTawa(), 1).tawa;
    expect(stepTawa(t, 5, false).tawa).toBe(t);
  });

  it('raw or burnt sides and a torn roll ruin it', () => {
    const raw = parathaQuality({ down: 1, up: 0, flips: 1, ghee: false, roll: 1 });
    const torn = parathaQuality({ down: 1, up: 1, flips: 1, ghee: false, roll: 0 });
    expect(raw).toBeLessThan(70);
    expect(torn).toBe(70);
  });

  it('ghee goes only on flipped parathas, and the tawa holds two', () => {
    let t = placeParatha(emptyTawa(), 1).tawa;
    expect(brushGhee(t).count).toBe(0);
    t = placeParatha(t, 0.5).tawa;
    expect(placeParatha(t, 1).ok).toBe(false);
    expect(t.parathas).toHaveLength(TAWA_SLOTS);
  });
});

describe('lassi in the matka', () => {
  it('dahi, sugar, churn, four glasses', () => {
    let m = addCurd(emptyMatka()).matka;
    expect(readyToChurn(m)).toBe(true);
    m = addSugar(m).matka;
    m = churn(m, 1);
    expect(m.servings).toBe(LASSI_SERVINGS);
    expect(m.quality).toBe(95);
    for (let i = 0; i < LASSI_SERVINGS; i++) m = pourLassi(m)!.matka;
    expect(pourLassi(m)).toBeNull();
  });

  it('without sugar it is sour', () => {
    const m = churn(addCurd(emptyMatka()).matka, 1);
    expect(m.quality).toBe(70);
    expect(addSugar(emptyMatka()).ok).toBe(false);
  });
});

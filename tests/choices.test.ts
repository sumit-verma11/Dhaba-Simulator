import { describe, expect, it } from 'vitest';
import { CHOICES, applyChoice } from '../src/game/choices';
import { initialKitchen } from '../src/game/kitchen';
import { CHAPTER_3 } from '../src/game/missions';
import { makeSave, parseSave } from '../src/game/save';
import { startMissions } from '../src/game/missions';

describe("Malhotra's offer", () => {
  const k = () => {
    const base = initialKitchen(10000);
    return { ...base, rep: { ...base.rep, rating: 3.5 } };
  };

  it('tearing up the cheque raises the rating and costs nothing', () => {
    const r = applyChoice(k(), 'malhotra', 'refuse')!;
    expect(r.kitchen.cash).toBe(10000);
    expect(r.kitchen.rep.rating).toBeCloseTo(3.65);
    expect(r.kitchen.estate.decisions.malhotra).toBe('refuse');
    expect(r.picked.reply.from).toBe('Bauji');
  });

  it('taking the token pays ₹50,000 but the drivers lose faith', () => {
    const r = applyChoice(k(), 'malhotra', 'token')!;
    expect(r.kitchen.cash).toBe(60000);
    expect(r.kitchen.rep.rating).toBeCloseTo(3.25);
    expect(r.kitchen.estate.decisions.malhotra).toBe('token');
  });

  it('unknown options do nothing; the rating stays within 1–5', () => {
    expect(applyChoice(k(), 'malhotra', 'sell')).toBeNull();
    const low = { ...k(), rep: { ...k().rep, rating: 1.1 } };
    expect(applyChoice(low, 'malhotra', 'token')!.kitchen.rep.rating).toBe(1);
  });

  it('the flood mission asks it, and the decision is saved', () => {
    expect(CHAPTER_3.missions.find((m) => m.id === 'three_floods')?.choice).toBe('malhotra');
    expect(CHOICES.malhotra.options.map((o) => o.id)).toEqual(['refuse', 'token']);
    const estate = applyChoice(k(), 'malhotra', 'refuse')!.kitchen.estate;
    const back = parseSave(JSON.stringify(makeSave(30, 1, startMissions(CHAPTER_3), { estate })))!;
    expect(back.estate.decisions.malhotra).toBe('refuse');
  });
});

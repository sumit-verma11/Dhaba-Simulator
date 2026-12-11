import { describe, expect, it } from 'vitest';
import {
  ESTATE, buy, dawn, hammer, hasPower, neighboursRebuild, newEstate, overnightSpoil, owns, pullStart, refuel, stepEstate, wetSeats, type Estate,
} from '../src/game/estate';
import { newWeather, type DayPlan, type Weather } from '../src/game/weather';

const stormPlan: DayPlan = { note: '', spells: [{ from: 0, to: 2000, rain: 1, wind: 1, thunder: true }], powerCuts: [], roofStorm: true };
const w = (o: Partial<Weather> = {}): Weather => ({ ...newWeather('monsoon', stormPlan), ...o });

describe('the dhaba estate', () => {
  it('the roof storm tears off the three roadside sections, once, and only with mud walls', () => {
    let e = newEstate();
    let r = stepEstate(e, w({ wind: 0.5 }), 1, true, 0);
    expect(r.estate.roof).toEqual(['ok', 'ok', 'ok', 'ok']);
    r = stepEstate(e, w({ wind: 0.95 }), 1, true, 0);
    expect(r.estate.roof).toEqual(['ok', 'broken', 'broken', 'broken']);
    expect(r.events).toContain('roof_collapsed');
    e = r.estate;
    expect(stepEstate(e, w({ wind: 1 }), 1, true, 0).events).not.toContain('roof_collapsed');
    const brick = buy(newEstate(), 'walls');
    expect(stepEstate(brick, w({ wind: 1 }), 1, true, 0).estate.roof).toEqual(['ok', 'ok', 'ok', 'ok']);
    // an ordinary storm day (no roofStorm) leaves the roof alone
    expect(stepEstate(newEstate(), { ...w({ wind: 1 }), plan: { ...stormPlan, roofStorm: false } }, 1, true, 0).estate.roof[1]).toBe('ok');
  });

  it('broken sections drip on their charpais only in real rain', () => {
    const e: Estate = { ...newEstate(), roof: ['ok', 'broken', 'new', 'broken'] };
    expect(wetSeats(e, w({ rain: 0.1 }))).toEqual([]);
    expect(wetSeats(e, w({ rain: 0.6 }))).toEqual([1, 3]);
  });

  it('hammering fixes a section after enough hits; the neighbours finish the rest', () => {
    let e: Estate = { ...newEstate(), roof: ['ok', 'broken', 'broken', 'broken'] };
    let fixed = false;
    for (let i = 0; i < ESTATE.roof.hitsPerSection; i++) ({ estate: e, fixed } = hammer(e, 1));
    expect(fixed).toBe(true);
    expect(e.roof).toEqual(['ok', 'new', 'broken', 'broken']);
    expect(hammer(e, 0).fixed).toBe(false); // nothing to fix
    expect(neighboursRebuild(e).roof).toEqual(['ok', 'new', 'new', 'new']);
  });

  it('the generator burns diesel only while running, stops when dry, and powers the place in a cut', () => {
    let e = buy(newEstate(), 'generator');
    expect(e.generator.diesel).toBe(ESTATE.generator.startDiesel);
    expect(hasPower(e, false)).toBe(false);
    let started = false;
    for (let seed = 1; !started; seed++) ({ estate: e, started } = pullStart(e, seed));
    expect(hasPower(e, false)).toBe(true);
    const hour = stepEstate(e, newWeather('monsoon'), 60, false, 0).estate;
    expect(hour.generator.diesel).toBeCloseTo(ESTATE.generator.startDiesel - ESTATE.generator.litresPerHour);
    const dry = stepEstate({ ...e, generator: { ...e.generator, diesel: 0.01 } }, newWeather('monsoon'), 10, false, 0);
    expect(dry.events).toContain('diesel_out');
    expect(dry.estate.generator.running).toBe(false);
    // pulling a running generator stops it; an empty one will not start
    expect(pullStart(e, 3).reason).toBe('stopped');
    expect(pullStart({ ...e, generator: { ...e.generator, running: false, diesel: 0 } }, 3).reason).toBe('no_diesel');
    expect(refuel(e, 100).generator.diesel).toBe(ESTATE.generator.tank);
  });

  it('the fridge keeps milk and chicken overnight, unless it sat without power too long', () => {
    expect(overnightSpoil(newEstate())).toEqual({ dairy: 0.5, chicken: 1 });
    const f = buy(newEstate(), 'fridge');
    expect(overnightSpoil(f)).toEqual({ dairy: ESTATE.fridge.dairySpoil, chicken: 0 });
    let e = f;
    for (let i = 0; i < 20; i++) e = stepEstate(e, newWeather('monsoon'), 10, false, 0).estate; // 200 min of power cut
    expect(overnightSpoil(e).chicken).toBe(1);
    expect(dawn(e, true).poweredOffMin).toBe(0);
  });

  it('a flood is survived when the water came up and we kept serving through it', () => {
    let e = newEstate();
    const level = (flood: number, served: number) => (e = stepEstate(e, { ...newWeather('monsoon'), flood }, 1, true, served).estate);
    level(0.3, 0);
    expect(e.flood).toBeTruthy();
    level(0.7, 2);
    level(0.5, 1);
    const r = stepEstate(e, { ...newWeather('monsoon'), flood: 0.05 }, 1, true, 0);
    expect(r.events).toContain('flood_survived');
    expect(r.estate.floods).toBe(1);
    expect(r.estate.flood).toBeNull();
    // a flood where nobody was fed does not count
    let e2 = newEstate();
    for (const f of [0.3, 0.8, 0.05]) {
      const step = stepEstate(e2, { ...newWeather('monsoon'), flood: f }, 1, true, 0);
      e2 = step.estate;
      if (f === 0.05) expect(step.events).toContain('flood_lost');
    }
    expect(e2.floods).toBe(0);
  });

  it('buying: each upgrade owned once; dawn advances the monsoon and switches the generator off', () => {
    let e = newEstate();
    for (const u of ['generator', 'fridge', 'walls'] as const) {
      expect(owns(e, u)).toBe(false);
      e = buy(e, u);
      expect(owns(e, u)).toBe(true);
    }
    e = { ...e, generator: { ...e.generator, running: true } };
    const d = dawn(e, true);
    expect(d.monsoonDay).toBe(0);
    expect(d.generator.running).toBe(false);
    expect(dawn(newEstate(), false).monsoonDay).toBe(-1);
  });
});

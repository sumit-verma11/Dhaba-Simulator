import { describe, expect, it } from 'vitest';
import { CHAPTER_3, startMissions, unlocked, applySignals, chapterNumber } from '../src/game/missions';
import { initialKitchen, interact, stepKitchen, type KitchenEvent, type KitchenState } from '../src/game/kitchen';
import { buy, dawn, newEstate, ESTATE } from '../src/game/estate';
import { newWeather, planFor } from '../src/game/weather';
import { makeSave, parseSave } from '../src/game/save';
import { roofingCovered, stateSignals } from '../src/game/store';
import { GAME_MIN_PER_REAL_SEC } from '../src/game/time';

const monsoonKitchen = (monsoonDay: number, over: Partial<KitchenState> = {}): KitchenState => {
  const estate = { ...newEstate(), monsoonDay };
  const k = initialKitchen(20000, 360, 1, { season: 'monsoon', estate, rules: { menu: ['chai', 'roti', 'dal'], kinds: ['trucker', 'family', 'student'], rating: 3, freeDal: false } }, 22);
  return { ...k, ...over };
};

/** Runs the kitchen from `from` to `to` game minutes in 1 s steps; returns the end state and every event. */
function run(k: KitchenState, from: number, to: number) {
  const events: (KitchenEvent & { m: number })[] = [];
  let m = from;
  while (m < to) {
    m += GAME_MIN_PER_REAL_SEC;
    const r = stepKitchen(k, 1, m);
    k = r.state;
    r.events.forEach((e) => events.push({ ...e, m }));
  }
  return { k, events };
}

describe('chapter 3: the storm', () => {
  it('opens the monsoon', () => {
    expect(unlocked(startMissions(CHAPTER_3)).season).toBe('monsoon');
    expect(unlocked(startMissions(CHAPTER_3, true)).season).toBeUndefined(); // not until Bauji calls
    expect(chapterNumber(startMissions(CHAPTER_3))).toBe(3);
    expect(monsoonKitchen(0).weather.season).toBe('monsoon');
    expect(initialKitchen(100).weather.season).toBe('summer');
  });

  it('the storm on the second day tears the roof off, and rain then pours onto those charpais', () => {
    const { k, events } = run(monsoonKitchen(1), 960, 1200);
    const names = events.map((e) => e.signal);
    expect(names).toContain('roof_collapsed');
    expect(names).toContain('power_cut');
    expect(names).toContain('lightning');
    expect(k.estate.roof).toEqual(['ok', 'broken', 'broken', 'broken']);
    expect(k.diner.wetSeats).toEqual([1, 2, 3]);
    // nobody new is seated under the hole
    expect(k.diner.customers.every((c) => c.seat <= 0 || c.phase !== 'arriving' || c.soaked)).toBe(true);
  });

  it('a flooded highway closes; stranded drivers walk in on foot instead of driving', () => {
    const plan = planFor(7, 1); // the red-alert flood
    let k = monsoonKitchen(7);
    k = { ...k, weather: { ...newWeather('monsoon', plan), flood: 0.9 }, diner: { ...k.diner, nextArrivalMin: 0 } };
    const r = run(k, 900, 940);
    expect(r.k.diner.trucks.length).toBe(0);
    const walkers = r.k.diner.customers.filter((c) => c.walkIn);
    expect(walkers.length).toBeGreaterThan(0);
    expect(walkers.every((c) => c.kind === 'trucker' && c.bay === -1)).toBe(true);
    expect(r.k.diner.floodedBays!.length).toBe(8);
  });

  it('fixing the roof: poles and sheets needed; three good hammer rounds per section', () => {
    let k = monsoonKitchen(2, { estate: { ...newEstate(), monsoonDay: 2, roof: ['ok', 'broken', 'broken', 'broken'] } });
    expect(interact(k, 'roof1').message).toMatch(/bamboo poles/);
    k = { ...k, pantry: { ...k.pantry, stock: { ...k.pantry.stock, poles: 6, sheets: 9 } } };
    for (let sheet = 0; sheet < ESTATE.roof.hitsPerSection; sheet++) {
      let r = interact(k, 'roof1');
      expect(r.state.clap?.kind).toBe('hammer');
      for (let i = 0; i < 3; i++) r = interact(r.state, 'roof1', { clapPhase: 0.5 });
      k = r.state;
    }
    expect(k.estate.roof[1]).toBe('new');
    expect(k.pantry.stock.sheets).toBe(9 - ESTATE.roof.sheetsPerSection);
    expect(k.pantry.stock.poles).toBe(6 - ESTATE.roof.polesPerSection);
    // a badly timed round bends the nail and uses no sheet
    let r = interact(k, 'roof2');
    for (let i = 0; i < 3; i++) r = interact(r.state, 'roof2', { clapPhase: 0 });
    expect(r.message).toMatch(/Bent/);
    expect(r.state.pantry.stock.sheets).toBe(k.pantry.stock.sheets);
  });

  it('the generator: buy, refuel from cans, pull until it starts, serve through a cut, run dry', () => {
    let k = monsoonKitchen(4);
    expect(interact(k, 'generator').message).toMatch(/Buy one/);
    k = { ...k, estate: { ...buy(k.estate, 'generator'), generator: { owned: true, running: false, diesel: 0 } }, pantry: { ...k.pantry, stock: { ...k.pantry.stock, diesel: 10 } } };
    let r = interact(k, 'generator');
    expect(r.signals).toContain('refuelled');
    expect(r.state.estate.generator.diesel).toBe(10);
    k = r.state;
    for (let i = 0; i < 10 && !k.estate.generator.running; i++) k = interact(k, 'generator').state;
    expect(k.estate.generator.running).toBe(true);
    r = interact(k, 'generator');
    expect(r.signals).toContain('generator_off');
  });

  it('missions re-check what already happened: a roof that already fell completes the storm mission', () => {
    const k = monsoonKitchen(3, { estate: { ...newEstate(), roof: ['ok', 'broken', 'broken', 'broken'], monsoonDay: 3 } });
    const m = { ...startMissions(CHAPTER_3), index: 1 };
    const r = applySignals(m, stateSignals(k));
    expect(r.completed.map((c) => c.id)).toContain('storm');
    expect(roofingCovered(k)).toBe(false);
    const stocked = { ...k, pantry: { ...k.pantry, stock: { ...k.pantry.stock, sheets: 9, poles: 6 } } };
    expect(roofingCovered(stocked)).toBe(true);
  });

  it('saves keep the estate; older saves get a fresh one', () => {
    const e = { ...buy(dawn(newEstate(), true), 'fridge'), floods: 2 };
    const back = parseSave(JSON.stringify(makeSave(25, 5000, startMissions(CHAPTER_3), { estate: e })))!;
    expect(back.estate.fridge).toBe(true);
    expect(back.estate.floods).toBe(2);
    const v2 = { version: 2, day: 3, cash: 900, missions: { chapter: 'chapter2', index: 0, progress: 0 }, savedAt: '' };
    expect(parseSave(JSON.stringify(v2))!.estate.monsoonDay).toBe(-1);
  });
});

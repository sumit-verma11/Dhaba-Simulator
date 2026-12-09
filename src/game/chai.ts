// Chai brewing simulation. Pure functions, no rendering.
//
// Real dhaba method: boil water, add patti (tea leaves), ginger and sugar,
// let it brew, add milk, then bring it to a boil twice ("do ubaal") without
// letting it boil over. Turning the flame off while it rises counts as one boil.

export type Ingredient = 'water' | 'leaves' | 'ginger' | 'sugar' | 'milk';

export type ChaiPan = {
  contents: Record<Ingredient, boolean>;
  temp: number; // °C
  flame: boolean;
  brewSec: number; // seconds the leaves spent in near-boiling water before milk
  boilSec: number; // seconds at a rolling boil in the current rise
  boilsAfterMilk: number; // completed rises after milk ("ubaal")
  spilled: boolean; // boiled over at least once
  cupsLeft: number;
};

export const ROOM_TEMP = 30;
export const BOIL_TEMP = 100;
export const HEAT_RATE = 22; // °C per second with flame on
export const COOL_RATE = 12; // °C per second with flame off
export const BREW_TARGET_SEC = 4;
export const OVERFLOW_SEC = 5; // a milky boil spills after this long
export const MIN_RISE_SEC = 0.5; // a rise must last this long to count as a boil
export const CUPS_PER_BATCH = 4;

export const emptyPan = (): ChaiPan => ({
  contents: { water: false, leaves: false, ginger: false, sugar: false, milk: false },
  temp: ROOM_TEMP,
  flame: false,
  brewSec: 0,
  boilSec: 0,
  boilsAfterMilk: 0,
  spilled: false,
  cupsLeft: 0,
});

export type AddResult = { pan: ChaiPan; message: string; ok: boolean };

export function addIngredient(pan: ChaiPan, ing: Ingredient): AddResult {
  if (pan.cupsLeft > 0 && pan.boilsAfterMilk > 0) {
    return { pan, ok: false, message: 'Pour out the chai first' };
  }
  if (pan.contents[ing]) return { pan, ok: false, message: `Already added ${label(ing)}` };
  if (ing !== 'water' && !pan.contents.water) return { pan, ok: false, message: 'Add water first' };
  if (ing === 'milk' && !pan.contents.leaves) return { pan, ok: false, message: 'Add chai patti before milk' };
  const contents = { ...pan.contents, [ing]: true };
  const next: ChaiPan = { ...pan, contents };
  if (ing === 'water') next.cupsLeft = CUPS_PER_BATCH;
  if (ing === 'milk') {
    // cold milk drops the temperature
    next.temp = Math.max(ROOM_TEMP, pan.temp - 35);
    next.boilSec = 0;
  }
  return { pan: next, ok: true, message: `Added ${label(ing)}` };
}

export function setFlame(pan: ChaiPan, on: boolean): ChaiPan {
  if (pan.flame === on) return pan;
  const next = { ...pan, flame: on };
  // taking a milky chai off the boil completes one "ubaal"
  if (!on && pan.contents.milk && pan.temp >= BOIL_TEMP && pan.boilSec >= MIN_RISE_SEC) {
    next.boilsAfterMilk = pan.boilsAfterMilk + 1;
    next.boilSec = 0;
  }
  return next;
}

export type StepResult = { pan: ChaiPan; event?: 'boiling' | 'spilled' };

export function stepPan(pan: ChaiPan, dt: number): StepResult {
  if (!pan.contents.water) return { pan };
  const next = { ...pan };
  let event: StepResult['event'];
  if (pan.flame) {
    next.temp = Math.min(BOIL_TEMP, pan.temp + HEAT_RATE * dt);
  } else {
    next.temp = Math.max(ROOM_TEMP, pan.temp - COOL_RATE * dt);
  }
  if (next.contents.leaves && !next.contents.milk && next.temp >= 95) next.brewSec += dt;
  if (pan.flame && next.temp >= BOIL_TEMP) {
    if (pan.boilSec === 0) event = 'boiling';
    next.boilSec = pan.boilSec + dt;
    if (next.contents.milk && next.boilSec >= OVERFLOW_SEC) {
      // boils over: lose a cup, flame goes out, the rise still counts
      next.spilled = true;
      next.flame = false;
      next.boilSec = 0;
      next.boilsAfterMilk += 1;
      next.cupsLeft = Math.max(1, next.cupsLeft - 1);
      event = 'spilled';
    }
  }
  return { pan: next, event };
}

export function isReady(pan: ChaiPan): boolean {
  return pan.contents.water && pan.contents.leaves && pan.contents.milk && pan.boilsAfterMilk >= 1;
}

/** 0–100 quality of the chai currently in the pan. */
export function chaiQuality(pan: ChaiPan): number {
  if (!isReady(pan)) return 0;
  let q = 40;
  if (pan.contents.sugar) q += 15;
  if (pan.contents.ginger) q += 10;
  q += Math.min(1, pan.brewSec / BREW_TARGET_SEC) * 15;
  if (pan.boilsAfterMilk === 2) q += 20;
  else if (pan.boilsAfterMilk === 3) q += 10;
  else if (pan.boilsAfterMilk >= 4) q -= 10; // over-boiled, bitter
  if (pan.spilled) q -= 15;
  return Math.max(0, Math.min(100, Math.round(q)));
}

export function qualityLabel(q: number): string {
  if (q >= 90) return 'Perfect';
  if (q >= 70) return 'Good';
  if (q >= 45) return 'Okay';
  return 'Poor';
}

/** Takes one cup out. Returns the cup's quality and the updated pan. */
export function pourCup(pan: ChaiPan): { pan: ChaiPan; quality: number } | null {
  if (!isReady(pan) || pan.cupsLeft <= 0) return null;
  const quality = chaiQuality(pan);
  const cupsLeft = pan.cupsLeft - 1;
  return { quality, pan: cupsLeft === 0 ? emptyPan() : { ...pan, cupsLeft } };
}

export function label(ing: Ingredient): string {
  return { water: 'water', leaves: 'chai patti', ginger: 'adrak', sugar: 'cheeni', milk: 'doodh' }[ing];
}

/** Short status line shown when looking at the pan. */
export function panStatus(pan: ChaiPan): string {
  if (!pan.contents.water) return 'Empty patila';
  if (isReady(pan)) return `Chai ready · ${pan.cupsLeft} cups · ${qualityLabel(chaiQuality(pan))}`;
  const t = `${Math.round(pan.temp)}°C`;
  if (pan.contents.milk) {
    const rising = pan.flame && pan.temp >= BOIL_TEMP;
    return rising ? `Rising! Turn the flame off · ${t}` : `Boil ${pan.boilsAfterMilk}/2 · ${t}`;
  }
  if (pan.contents.leaves) return `Brewing ${Math.min(100, Math.round((pan.brewSec / BREW_TARGET_SEC) * 100))}% · ${t}`;
  return `Water · ${t}`;
}

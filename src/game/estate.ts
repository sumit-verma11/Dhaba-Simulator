// The dhaba itself as a place that weather can hurt and money can improve: the seating roof, the walls,
// the generator and its diesel, the fridge, and how many floods we have come through. Carried from day
// to day and saved. Pure functions; numbers come from content/estate.json.
import estateData from '../../content/estate.json';
import { random } from './customers';
import { LEAK_RAIN, type Weather } from './weather';

export type RoofSection = 'ok' | 'broken' | 'new';
export type Upgrade = 'generator' | 'fridge' | 'walls';

export type Estate = {
  roof: RoofSection[]; // one section over each charpai
  generator: { owned: boolean; running: boolean; diesel: number }; // litres in the tank
  fridge: boolean;
  walls: 'mud' | 'brick';
  monsoonDay: number; // -1 before the monsoon; 0 on its first day
  floods: number; // floods come through with the dhaba open
  flood: { peak: number; served: number } | null; // the flood happening now
  poweredOffMin: number; // game minutes today the fridge spent without power (spoils the chicken)
  repairs: number[]; // hammer hits so far on each broken section
  decisions: Record<string, string>; // story choices made on the phone (e.g. malhotra: 'refuse')
};

type Data = {
  upgrades: Record<Upgrade, { price: number; name: string; blurb: string }>;
  generator: { litresPerHour: number; tank: number; startDiesel: number };
  roof: { collapseWind: number; sheetsPerSection: number; polesPerSection: number; hitsPerSection: number };
  flood: { survivedAtLeast: number; minServed: number };
  fridge: { dairySpoil: number; chickenSafeOffMin: number };
  walls: { hygieneDecay: number };
};
export const ESTATE = estateData as Data;

export const newEstate = (): Estate => ({
  roof: ['ok', 'ok', 'ok', 'ok'],
  generator: { owned: false, running: false, diesel: 0 },
  fridge: false,
  walls: 'mud',
  monsoonDay: -1,
  floods: 0,
  flood: null,
  poweredOffMin: 0,
  repairs: [0, 0, 0, 0],
  decisions: {},
});

/** Seats under a broken roof section while rain is heavy enough to drip through. */
export function wetSeats(e: Estate, w: Weather): number[] {
  if (w.rain < LEAK_RAIN) return [];
  return e.roof.map((r, i) => (r === 'broken' ? i : -1)).filter((i) => i >= 0);
}

/** Lights, fans and the fridge are on: the grid is up, or the generator is running with diesel. */
export const hasPower = (e: Estate, gridOn: boolean) => gridOn || (e.generator.running && e.generator.diesel > 0);

export type EstateEvent = 'roof_collapsed' | 'diesel_out' | 'flood_survived' | 'flood_lost';

/**
 * Moves the estate on: the generator burns diesel, a storm can tear the roof off (only mud walls let
 * the wind in that hard), the fridge counts minutes without power, and a flood is scored as it passes.
 */
export function stepEstate(
  e: Estate,
  w: Weather,
  dGameMin: number,
  gridOn: boolean,
  servedNow: number, // customers served this step
): { estate: Estate; events: EstateEvent[] } {
  const events: EstateEvent[] = [];
  let estate = e;

  // generator: burns diesel while running (whether or not the grid is up); stops when the tank is dry
  if (e.generator.running) {
    const diesel = Math.max(0, e.generator.diesel - (ESTATE.generator.litresPerHour * dGameMin) / 60);
    const running = diesel > 0;
    if (!running) events.push('diesel_out');
    estate = { ...estate, generator: { ...e.generator, diesel, running } };
  }

  // the storm: on the scripted day, the first gust strong enough tears off the seating roof (not the kitchen's)
  if (w.plan.roofStorm && e.walls === 'mud' && w.wind >= ESTATE.roof.collapseWind && e.roof.every((r) => r !== 'broken') && e.roof.some((r) => r === 'ok')) {
    // the kitchen-side charpai (0) keeps its sheets; the three out by the road go
    estate = { ...estate, roof: e.roof.map((r, i) => (i === 0 ? r : r === 'new' ? r : 'broken')), repairs: [0, 0, 0, 0] };
    events.push('roof_collapsed');
  }

  // the fridge without power
  if (e.fridge && !hasPower(estate, gridOn)) estate = { ...estate, poweredOffMin: e.poweredOffMin + dGameMin };

  // floods: a flood starts when the water comes up, and is scored when it has drained away
  if (!e.flood && w.flood >= 0.25) estate = { ...estate, flood: { peak: w.flood, served: 0 } };
  if (estate.flood) {
    const flood = { peak: Math.max(estate.flood.peak, w.flood), served: estate.flood.served + servedNow };
    if (w.flood < 0.08) {
      const ok = flood.peak >= ESTATE.flood.survivedAtLeast && flood.served >= ESTATE.flood.minServed;
      if (ok) events.push('flood_survived');
      else if (flood.peak >= ESTATE.flood.survivedAtLeast) events.push('flood_lost');
      estate = { ...estate, flood: null, floods: estate.floods + (ok ? 1 : 0) };
    } else estate = { ...estate, flood };
  }
  return { estate, events };
}

/** One hammer stroke on a broken roof section; returns whether that section is now fixed. */
export function hammer(e: Estate, section: number): { estate: Estate; fixed: boolean } {
  if (e.roof[section] !== 'broken') return { estate: e, fixed: false };
  const hits = e.repairs[section] + 1;
  if (hits >= ESTATE.roof.hitsPerSection) {
    return {
      estate: { ...e, roof: e.roof.map((r, i) => (i === section ? 'new' : r)), repairs: e.repairs.map((h, i) => (i === section ? 0 : h)) },
      fixed: true,
    };
  }
  return { estate: { ...e, repairs: e.repairs.map((h, i) => (i === section ? hits : h)) }, fixed: false };
}

/** The neighbours turn up and finish every broken section. */
export const neighboursRebuild = (e: Estate): Estate => ({ ...e, roof: e.roof.map((r) => (r === 'broken' ? 'new' : r)), repairs: [0, 0, 0, 0] });

export function buy(e: Estate, u: Upgrade): Estate {
  if (u === 'generator') return { ...e, generator: { owned: true, running: false, diesel: ESTATE.generator.startDiesel } };
  if (u === 'fridge') return { ...e, fridge: true };
  return { ...e, walls: 'brick' };
}
export const owns = (e: Estate, u: Upgrade) => (u === 'generator' ? e.generator.owned : u === 'fridge' ? e.fridge : e.walls === 'brick');

/** Pull-starting the generator: usually catches within two pulls, coughs on a cold first pull. */
export function pullStart(e: Estate, seed: number): { estate: Estate; started: boolean; reason?: 'no_diesel' | 'coughed' | 'stopped' } {
  if (!e.generator.owned) return { estate: e, started: false };
  if (e.generator.running) return { estate: { ...e, generator: { ...e.generator, running: false } }, started: false, reason: 'stopped' };
  if (e.generator.diesel <= 0) return { estate: e, started: false, reason: 'no_diesel' };
  const [r] = random(seed);
  if (r < 0.35) return { estate: e, started: false, reason: 'coughed' };
  return { estate: { ...e, generator: { ...e.generator, running: true } }, started: true };
}

export const refuel = (e: Estate, litres: number): Estate => ({
  ...e,
  generator: { ...e.generator, diesel: Math.min(ESTATE.generator.tank, e.generator.diesel + litres) },
});

/** Overnight: how much milk and dahi go off, and whether the chicken survives. */
export function overnightSpoil(e: Estate): { dairy: number; chicken: number } {
  if (!e.fridge) return { dairy: 0.5, chicken: 1 };
  const chicken = e.poweredOffMin > ESTATE.fridge.chickenSafeOffMin ? 1 : 0;
  return { dairy: e.poweredOffMin > ESTATE.fridge.chickenSafeOffMin ? 0.5 : ESTATE.fridge.dairySpoil, chicken };
}

/** A new day: the monsoon day advances, the generator is off, the fridge clock resets. */
export const dawn = (e: Estate, monsoon: boolean): Estate => ({
  ...e,
  monsoonDay: monsoon ? e.monsoonDay + 1 : e.monsoonDay,
  generator: { ...e.generator, running: false },
  poweredOffMin: 0,
  flood: null,
});

// Monsoon weather: rain, wind, lightning, power cuts and floods. Pure functions.
//
// Each day has a plan (the forecast): spells of rain with a strength, wind and thunder, power cuts,
// and on flood days a flood curve. Story days are scripted in content/weather.json; other monsoon days
// are generated from the seed. The live weather follows the plan smoothly: rain eases in and out,
// lightning strikes at random during thunder spells, and floodwater rises and drains slowly.
import weatherData from '../../content/weather.json';
import { random } from './customers';

export type Season = 'summer' | 'monsoon';
export type Spell = { from: number; to: number; rain: number; wind: number; thunder?: boolean };
export type FloodPlan = { from: number; peakAt: number; to: number; peak: number };
export type DayPlan = { spells: Spell[]; powerCuts: [number, number][]; flood?: FloodPlan; note: string; roofStorm?: boolean; scene?: string };

export type Weather = {
  season: Season;
  plan: DayPlan;
  rain: number; // 0..1, live
  wind: number; // 0..1, live
  flood: number; // 0..1 water level over the lot (1 = knee deep at the lowest bay)
  flash: number; // 0..1 lightning flash, decays fast
  strikeIn: number; // real seconds until the next strike (during thunder spells)
  thunder: { in: number; loud: number } | null; // a rumble on its way after a flash (sound travels)
  seed: number;
};

export const CALM: DayPlan = { spells: [], powerCuts: [], note: 'Clear and hot' };
const DATA = weatherData as unknown as {
  days: DayPlan[];
  generator: { spellsPerDay: [number, number]; cutChance: number; floodChance: number };
  bayFloodAt: number[];
};

/** Game minutes it takes rain to build up or die away. */
export const RAIN_RAMP_MIN = 25;
/** Rain heavier than this counts as a downpour (leaks, puddles, fewer bikes and families). */
export const HEAVY = 0.55;
/** Floodwater above which the highway is closed to traffic, and nobody new can arrive. */
export const ROAD_CLOSED = 0.75;

export const newWeather = (season: Season = 'summer', plan: DayPlan = CALM, seed = 7): Weather => ({
  season,
  plan,
  rain: 0,
  wind: 0,
  flood: 0,
  flash: 0,
  strikeIn: 8,
  thunder: null,
  seed,
});

/** The plan for a monsoon day: scripted for the story's days (index from the chapter's first day), otherwise generated. */
export function planFor(monsoonDay: number, seed: number): DayPlan {
  if (monsoonDay >= 0 && monsoonDay < DATA.days.length) return DATA.days[monsoonDay];
  const g = DATA.generator;
  let s = seed * 31 + monsoonDay * 977;
  const next = () => {
    const [r, n] = random(s);
    s = n;
    return r;
  };
  const count = g.spellsPerDay[0] + Math.floor(next() * (g.spellsPerDay[1] - g.spellsPerDay[0] + 1));
  const spells: Spell[] = [];
  let t = 6 * 60 + next() * 120;
  for (let i = 0; i < count && t < 23 * 60; i++) {
    const len = 40 + next() * 160;
    const rain = 0.25 + next() * 0.7;
    spells.push({ from: Math.round(t), to: Math.round(t + len), rain: +rain.toFixed(2), wind: +(rain * (0.4 + next() * 0.5)).toFixed(2), thunder: rain > 0.7 });
    t += len + 60 + next() * 240;
  }
  const powerCuts: [number, number][] = [];
  const stormy = spells.find((x) => x.thunder);
  if (stormy && next() < g.cutChance) powerCuts.push([stormy.from + 15, stormy.to + 30 + Math.round(next() * 90)]);
  const big = spells.find((x) => x.rain > 0.8 && x.to - x.from > 120);
  let flood: FloodPlan | undefined;
  if (big && next() < g.floodChance) {
    const peak = +(0.5 + next() * 0.4).toFixed(2);
    flood = { from: big.from + 60, peakAt: big.to, to: big.to + 240, peak };
  }
  const heavy = spells.some((x) => x.rain > 0.8);
  const note = flood ? 'Heavy rain, waterlogging likely' : heavy ? 'Heavy rain expected' : spells.length ? 'Passing showers' : 'Cloudy, mostly dry';
  return flood ? { spells, powerCuts, flood, note } : { spells, powerCuts, note };
}

/** How strongly a spell applies at this minute: eases in and out over RAIN_RAMP_MIN at its edges. */
function spellAt(sp: Spell, minutes: number): number {
  if (minutes < sp.from - RAIN_RAMP_MIN || minutes > sp.to + RAIN_RAMP_MIN) return 0;
  const inF = Math.min(1, Math.max(0, (minutes - (sp.from - RAIN_RAMP_MIN)) / RAIN_RAMP_MIN));
  const outF = Math.min(1, Math.max(0, (sp.to + RAIN_RAMP_MIN - minutes) / RAIN_RAMP_MIN));
  return Math.min(inF, outF);
}

/** The planned rain, wind and thunder at a game minute. */
export function plannedAt(plan: DayPlan, minutes: number): { rain: number; wind: number; thunder: boolean } {
  let rain = 0;
  let wind = 0;
  let thunder = false;
  for (const sp of plan.spells) {
    const k = spellAt(sp, minutes);
    if (k <= 0) continue;
    rain = Math.max(rain, sp.rain * k);
    wind = Math.max(wind, sp.wind * k);
    if (sp.thunder && k > 0.5) thunder = true;
  }
  return { rain, wind, thunder };
}

/** Planned flood level at a game minute: rises to the peak, then drains more slowly. */
export function floodAt(plan: DayPlan, minutes: number): number {
  const f = plan.flood;
  if (!f || minutes <= f.from || minutes >= f.to) return 0;
  if (minutes <= f.peakAt) {
    const u = (minutes - f.from) / (f.peakAt - f.from);
    return f.peak * u * u * (3 - 2 * u);
  }
  const u = (minutes - f.peakAt) / (f.to - f.peakAt);
  return f.peak * (1 - u) * (1 - u);
}

/** Parking bays under water at this flood level (the outer bays sit lowest). */
export const floodedBays = (level: number): number[] => DATA.bayFloodAt.map((at, i) => (level >= at ? i : -1)).filter((i) => i >= 0);

export const powerOn = (w: Weather, minutes: number) => !w.plan.powerCuts.some(([a, b]) => minutes >= a && minutes < b);
export const raining = (w: Weather) => w.rain > 0.08;
export const roadClosed = (w: Weather) => w.flood >= ROAD_CLOSED;

export type WeatherEvent = 'rain_start' | 'rain_stop' | 'downpour' | 'lightning' | 'thunder' | 'power_cut' | 'power_back' | 'flood_rising' | 'road_closed' | 'road_open';

/** Moves the weather on by dt real seconds (minutes = the game clock after this step). */
export function stepWeather(w: Weather, dt: number, minutes: number, prevMinutes: number): { weather: Weather; events: WeatherEvent[] } {
  if (w.season !== 'monsoon' && w.rain === 0 && w.flood === 0) return { weather: w, events: [] };
  const events: WeatherEvent[] = [];
  const want = plannedAt(w.plan, minutes);
  // the live values chase the plan (a few real seconds of lag, so gusts and showers feel organic)
  const k = 1 - Math.exp(-dt / 4);
  let seed = w.seed;
  const rnd = () => {
    const [r, n] = random(seed);
    seed = n;
    return r;
  };
  const gust = want.wind > 0.3 ? (rnd() - 0.5) * 0.25 * want.wind : 0;
  const rain = w.rain + (want.rain - w.rain) * k;
  const wind = Math.min(1, Math.max(0, w.wind + (want.wind + gust - w.wind) * k));
  const flood = w.flood + (floodAt(w.plan, minutes) - w.flood) * (1 - Math.exp(-dt / 8));
  if (w.rain <= 0.08 && rain > 0.08) events.push('rain_start');
  if (w.rain > 0.08 && rain <= 0.08) events.push('rain_stop');
  if (w.rain < HEAVY && rain >= HEAVY) events.push('downpour');

  // lightning: a flash, and its thunder arriving 0.5–4 s later (closer strikes are louder and sooner)
  let flash = Math.max(0, w.flash - dt * 4);
  let strikeIn = w.strikeIn - dt;
  let thunder = w.thunder ? { ...w.thunder, in: w.thunder.in - dt } : null;
  if (thunder && thunder.in <= 0) {
    events.push('thunder');
    thunder = null;
  }
  if (want.thunder && strikeIn <= 0) {
    const near = rnd();
    flash = 0.6 + 0.4 * (1 - near);
    thunder = { in: 0.5 + near * 3.5, loud: 1 - near * 0.7 };
    strikeIn = 6 + rnd() * 16;
    events.push('lightning');
  } else if (!want.thunder) strikeIn = Math.max(strikeIn, 3);

  const was = { ...w, rain, wind, flood };
  if (powerOn(w, prevMinutes) && !powerOn(was, minutes)) events.push('power_cut');
  if (!powerOn(w, prevMinutes) && powerOn(was, minutes)) events.push('power_back');
  if (w.flood < 0.15 && flood >= 0.15) events.push('flood_rising');
  if (w.flood < ROAD_CLOSED && flood >= ROAD_CLOSED) events.push('road_closed');
  if (w.flood >= ROAD_CLOSED && flood < ROAD_CLOSED) events.push('road_open');
  return { weather: { ...was, flash, strikeIn, thunder, seed }, events };
}

/** How rain changes who stops: bikes and families mostly stay away in a downpour; truckers still pull in
 * (and a storm brings in drivers sheltering from it). */
export function rainArrivalFactor(kind: string, rain: number): number {
  if (rain <= 0.08) return 1;
  if (kind === 'student') return Math.max(0.1, 1 - rain * 1.1);
  if (kind === 'family') return Math.max(0.25, 1 - rain * 0.8);
  return 1 + rain * 0.35; // truckers shelter from the storm
}

/** Game minutes of rain at this level before a broken roof starts dripping onto a charpai. */
export const LEAK_RAIN = 0.3;

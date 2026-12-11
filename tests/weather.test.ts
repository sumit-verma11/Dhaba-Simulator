import { describe, expect, it } from 'vitest';
import {
  CALM, HEAVY, RAIN_RAMP_MIN, ROAD_CLOSED, floodAt, newWeather, planFor, plannedAt, powerOn, rainArrivalFactor, roadClosed, stepWeather,
  type DayPlan, type Weather, type WeatherEvent,
} from '../src/game/weather';

/** Runs the weather through game minutes [from, to) at 1 real second per step; collects events. */
function run(w: Weather, from: number, to: number) {
  const minPerSec = (26 * 60 - 5 * 60) / (14 * 60); // the game clock
  const events: { m: number; e: WeatherEvent }[] = [];
  let m = from;
  let max = { rain: 0, flood: 0, flash: 0 };
  while (m < to) {
    const next = m + minPerSec;
    const r = stepWeather(w, 1, next, m);
    w = r.weather;
    r.events.forEach((e) => events.push({ m: next, e }));
    max = { rain: Math.max(max.rain, w.rain), flood: Math.max(max.flood, w.flood), flash: Math.max(max.flash, w.flash) };
    m = next;
  }
  return { w, events, max };
}

const storm: DayPlan = {
  note: 'test',
  spells: [{ from: 600, to: 720, rain: 1, wind: 0.9, thunder: true }],
  powerCuts: [[620, 700]],
  flood: { from: 610, peakAt: 700, to: 900, peak: 0.9 },
};

describe('monsoon weather', () => {
  it('summer stays dry and does nothing', () => {
    const { w, events } = run(newWeather('summer'), 360, 1400);
    expect(w.rain).toBe(0);
    expect(events).toEqual([]);
  });

  it('rain eases in and out around a spell', () => {
    expect(plannedAt(storm, 600 - RAIN_RAMP_MIN - 1).rain).toBe(0);
    expect(plannedAt(storm, 600 - RAIN_RAMP_MIN / 2).rain).toBeCloseTo(0.5, 1);
    expect(plannedAt(storm, 660).rain).toBe(1);
    expect(plannedAt(storm, 720 + RAIN_RAMP_MIN + 1).rain).toBe(0);
  });

  it('a storm day: rain starts, pours, lightning then thunder, power cut and back, the road floods and reopens', () => {
    const { w, events, max } = run(newWeather('monsoon', storm), 540, 1000);
    const names = events.map((x) => x.e);
    for (const e of ['rain_start', 'downpour', 'lightning', 'thunder', 'power_cut', 'power_back', 'flood_rising', 'road_closed', 'road_open', 'rain_stop'])
      expect(names, e).toContain(e as WeatherEvent);
    expect(max.rain).toBeGreaterThan(0.95);
    expect(max.flood).toBeGreaterThan(ROAD_CLOSED);
    expect(max.flash).toBeGreaterThan(0.6);
    expect(w.flood).toBeLessThan(0.05); // drained by evening
    // every thunderclap comes after its lightning
    const firstFlash = events.find((x) => x.e === 'lightning')!.m;
    expect(events.find((x) => x.e === 'thunder')!.m).toBeGreaterThan(firstFlash);
    // no lightning outside the thunder spell
    expect(events.filter((x) => x.e === 'lightning').every((x) => x.m > 590 && x.m < 735)).toBe(true);
  });

  it('flood level follows the plan: rises to the peak, drains slowly, zero outside', () => {
    expect(floodAt(storm, 600)).toBe(0);
    expect(floodAt(storm, 700)).toBeCloseTo(0.9);
    expect(floodAt(storm, 655)).toBeGreaterThan(0.3);
    expect(floodAt(storm, 800)).toBeLessThan(0.9);
    expect(floodAt(storm, 900)).toBe(0);
    expect(floodAt(CALM, 700)).toBe(0);
  });

  it('power is off only inside a cut', () => {
    const w = newWeather('monsoon', storm);
    expect(powerOn(w, 619)).toBe(true);
    expect(powerOn(w, 650)).toBe(false);
    expect(powerOn(w, 700)).toBe(true);
  });

  it('the road closes only when the water is high', () => {
    expect(roadClosed({ ...newWeather('monsoon'), flood: ROAD_CLOSED - 0.01 })).toBe(false);
    expect(roadClosed({ ...newWeather('monsoon'), flood: ROAD_CLOSED })).toBe(true);
  });

  it('the story days are scripted: a roof storm on day 2, three floods, the last one at night with a power cut', () => {
    expect(planFor(1, 1).roofStorm).toBe(true);
    const floods = [...Array(15).keys()].map((d) => planFor(d, 1)).filter((p) => p.flood);
    expect(floods.length).toBe(3);
    const last = floods[2];
    expect(last.flood!.peakAt).toBeGreaterThan(19 * 60);
    expect(last.powerCuts.some(([a, b]) => a <= last.flood!.peakAt && b >= last.flood!.peakAt)).toBe(true);
  });

  it('generated days are deterministic, sane, and sometimes flood', () => {
    expect(planFor(30, 5)).toEqual(planFor(30, 5));
    let floods = 0;
    for (let d = 15; d < 115; d++) {
      const p = planFor(d, 3);
      for (const sp of p.spells) {
        expect(sp.to).toBeGreaterThan(sp.from);
        expect(sp.rain).toBeGreaterThan(0);
        expect(sp.rain).toBeLessThanOrEqual(1);
      }
      if (p.flood) floods++;
    }
    expect(floods).toBeGreaterThan(3);
    expect(floods).toBeLessThan(60);
  });

  it('rain keeps bikes and families away but brings truckers in to shelter', () => {
    expect(rainArrivalFactor('student', 1)).toBeLessThan(0.2);
    expect(rainArrivalFactor('family', 1)).toBeLessThan(0.5);
    expect(rainArrivalFactor('trucker', 1)).toBeGreaterThan(1);
    expect(rainArrivalFactor('family', 0)).toBe(1);
    expect(HEAVY).toBeGreaterThan(0.3);
  });
});

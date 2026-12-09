import { describe, expect, it } from 'vitest';
import {
  DAY_END_MIN,
  DAY_REAL_SECONDS,
  DAY_START_MIN,
  advanceMinutes,
  formatClock,
  isDayOver,
  sunElevation,
} from '../src/game/time';

describe('game clock', () => {
  it('formats times on a 12-hour clock', () => {
    expect(formatClock(5 * 60)).toBe('5:00 AM');
    expect(formatClock(12 * 60 + 5)).toBe('12:05 PM');
    expect(formatClock(0)).toBe('12:00 AM');
    expect(formatClock(25 * 60 + 30)).toBe('1:30 AM');
  });

  it('runs a full day in DAY_REAL_SECONDS', () => {
    const end = advanceMinutes(DAY_START_MIN, DAY_REAL_SECONDS);
    expect(end).toBeCloseTo(DAY_END_MIN);
    expect(isDayOver(end)).toBe(true);
    expect(isDayOver(DAY_START_MIN)).toBe(false);
  });

  it('puts the sun high at noon and below the horizon at midnight', () => {
    expect(sunElevation(12 * 60)).toBeCloseTo(Math.PI / 2);
    expect(sunElevation(0)).toBeCloseTo(-Math.PI / 2);
  });
});

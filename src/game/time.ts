// Game clock. One in-game day runs from 05:00 to 02:00 (21 game hours).
// DAY_REAL_SECONDS controls how long that takes in real time.

export const DAY_START_MIN = 5 * 60; // 05:00
export const DAY_END_MIN = 26 * 60; // 02:00 next day
export const DAY_REAL_SECONDS = 14 * 60; // ~14 real minutes per day

export const GAME_MIN_PER_REAL_SEC = (DAY_END_MIN - DAY_START_MIN) / DAY_REAL_SECONDS;

export function advanceMinutes(current: number, realDeltaSec: number): number {
  return current + realDeltaSec * GAME_MIN_PER_REAL_SEC;
}

export function isDayOver(minutes: number): boolean {
  return minutes >= DAY_END_MIN;
}

/** Format game minutes as a 12-hour clock, e.g. 330 -> "5:30 AM". */
export function formatClock(minutes: number): string {
  const total = Math.floor(minutes) % (24 * 60);
  const h24 = Math.floor(total / 60);
  const m = total % 60;
  const suffix = h24 < 12 ? 'AM' : 'PM';
  const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
  return `${h12}:${m.toString().padStart(2, '0')} ${suffix}`;
}

/** Sun elevation in radians: -PI/2 at midnight, +PI/2 at noon. */
export function sunElevation(minutes: number): number {
  const dayFraction = (minutes % (24 * 60)) / (24 * 60);
  return Math.sin((dayFraction - 0.25) * Math.PI * 2) * (Math.PI / 2);
}

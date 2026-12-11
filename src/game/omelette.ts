// Anda omelette: two eggs cracked into a bowl, chopped pyaaz and hari mirch, whisked (a rhythm
// minigame), poured onto the small tawa, flipped once when the underside is golden, and slid onto a
// thali. Pure functions, no rendering.

export type Bowl = { eggs: number; masala: boolean; whisk: number | null }; // whisk: 0–1 score once whisked
export type AndaTawa = { down: number; up: number; flips: number; batter: { whisk: number; masala: boolean } } | null;

export const EGGS_PER_OMELETTE = 2;
export const OMELETTE_SIDE_RATE = 1 / 7; // a side goes golden in about 7 seconds
export const OMELETTE_GOLDEN = [0.85, 1.25] as const;
export const OMELETTE_BURNT = 1.6;
export const MASALA_BONUS = 10;

export const emptyBowl = (): Bowl => ({ eggs: 0, masala: false, whisk: null });

export function crackEgg(b: Bowl): { bowl: Bowl; ok: boolean; message: string } {
  if (b.whisk !== null) return { bowl: b, ok: false, message: 'Already whisked. Pick up the bowl and pour it on the tawa' };
  if (b.eggs >= EGGS_PER_OMELETTE) return { bowl: b, ok: false, message: 'Two eggs is enough. Add pyaaz-mirch, then whisk' };
  const eggs = b.eggs + 1;
  return { bowl: { ...b, eggs }, ok: true, message: eggs === 1 ? 'Crack! One egg in' : 'Crack! Two eggs. Now pyaaz-mirch, then whisk' };
}

export function addMasala(b: Bowl): { bowl: Bowl; ok: boolean; message: string } {
  if (b.masala) return { bowl: b, ok: false, message: 'Pyaaz-mirch is already in' };
  if (b.whisk !== null) return { bowl: b, ok: false, message: 'Too late, it is whisked' };
  return { bowl: { ...b, masala: true }, ok: true, message: 'Chopped pyaaz, hari mirch, a pinch of salt' };
}

export const readyToWhisk = (b: Bowl) => b.eggs >= EGGS_PER_OMELETTE && b.whisk === null;

export type OmeletteSide = 'raw' | 'set' | 'golden' | 'brown' | 'burnt';
export function omeletteSide(d: number): OmeletteSide {
  if (d < 0.5) return 'raw';
  if (d < OMELETTE_GOLDEN[0]) return 'set';
  if (d <= OMELETTE_GOLDEN[1]) return 'golden';
  if (d < OMELETTE_BURNT) return 'brown';
  return 'burnt';
}
const SIDE_SCORE: Record<OmeletteSide, number> = { raw: 15, set: 72, golden: 100, brown: 65, burnt: 5 };

export function omeletteQuality(t: NonNullable<AndaTawa>): number {
  const sides = (SIDE_SCORE[omeletteSide(t.down)] + SIDE_SCORE[omeletteSide(t.up)]) / 2;
  const q = sides * (0.65 + 0.35 * t.batter.whisk) + (t.batter.masala ? MASALA_BONUS : 0);
  return Math.max(0, Math.min(100, Math.round(q)));
}

export function pour(t: AndaTawa, batter: { whisk: number; masala: boolean }): { tawa: AndaTawa; ok: boolean; message: string } {
  if (t) return { tawa: t, ok: false, message: 'There is already an omelette on the tawa' };
  return { tawa: { down: 0, up: 0, flips: 0, batter }, ok: true, message: 'Chhhhh! Poured on the hot tawa. Flip it when it is golden underneath' };
}

export function flipOmelette(t: AndaTawa): { tawa: AndaTawa; ok: boolean; message: string } {
  if (!t) return { tawa: t, ok: false, message: 'The tawa is empty' };
  if (t.flips >= 1) return { tawa: t, ok: false, message: 'Flip it only once! Lift it onto a thali' };
  if (t.down < 0.5) return { tawa: t, ok: false, message: 'Too soon, it is still runny' };
  return { tawa: { ...t, down: t.up, up: t.down, flips: 1 }, ok: true, message: `Flipped · ${omeletteSide(t.down)} underneath` };
}

export type AndaEvent = 'flip_omelette' | 'omelette_burning';

export function stepAndaTawa(t: AndaTawa, dt: number): { tawa: AndaTawa; event?: AndaEvent } {
  if (!t) return { tawa: t };
  const down = t.down + OMELETTE_SIDE_RATE * dt;
  const up = t.up + OMELETTE_SIDE_RATE * dt * 0.12;
  let event: AndaEvent | undefined;
  if (t.flips === 0 && t.down < OMELETTE_GOLDEN[0] && down >= OMELETTE_GOLDEN[0]) event = 'flip_omelette';
  if (t.down < OMELETTE_GOLDEN[1] && down >= OMELETTE_GOLDEN[1]) event = 'omelette_burning';
  return { tawa: { ...t, down, up }, event };
}

export function andaStatus(t: AndaTawa, b: Bowl): string {
  if (t) return `Omelette · ${omeletteSide(t.down)} underneath${t.flips ? ' · flipped' : ''}`;
  if (b.whisk !== null) return 'Bowl · whisked, ready to pour';
  return `Bowl · ${b.eggs} egg${b.eggs === 1 ? '' : 's'}${b.masala ? ' · pyaaz-mirch' : ''}`;
}

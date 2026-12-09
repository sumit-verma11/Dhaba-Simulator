// Tandoori roti. Pure functions, no rendering.
//
// The cook claps a dough ball flat between the palms (a rhythm minigame: three claps,
// each scored by timing), slaps it onto the tandoor wall, and pulls it out with the
// rod before it burns.

export type TandoorRoti = { doneness: number; flat: number }; // doneness 0–150, flat 0–1
export type Tandoor = { rotis: TandoorRoti[] };

export const TANDOOR_SLOTS = 4;
export const COOK_RATE = 9; // doneness per second (ready in about 9–10 s)
export const PERFECT_FROM = 75;
export const PERFECT_TO = 95;
export const BURNT_AT = 115;

export const emptyTandoor = (): Tandoor => ({ rotis: [] });

export function slapRoti(t: Tandoor, flat: number): { tandoor: Tandoor; ok: boolean; message: string } {
  if (t.rotis.length >= TANDOOR_SLOTS) return { tandoor: t, ok: false, message: 'The tandoor is full' };
  const roti = { doneness: 0, flat: Math.max(0, Math.min(1, flat)) };
  return { tandoor: { rotis: [...t.rotis, roti] }, ok: true, message: `Roti in the tandoor · ${clapLabel(flat)}` };
}

export function stepTandoor(t: Tandoor, dt: number): Tandoor {
  if (t.rotis.length === 0) return t;
  return { rotis: t.rotis.map((r) => ({ ...r, doneness: Math.min(150, r.doneness + COOK_RATE * dt) })) };
}

/** Pulls the most-cooked roti out. */
export function pullRoti(t: Tandoor): { tandoor: Tandoor; quality: number; state: RotiState } | null {
  if (t.rotis.length === 0) return null;
  let idx = 0;
  t.rotis.forEach((r, i) => {
    if (r.doneness > t.rotis[idx].doneness) idx = i;
  });
  const roti = t.rotis[idx];
  return {
    tandoor: { rotis: t.rotis.filter((_, i) => i !== idx) },
    quality: rotiQuality(roti),
    state: rotiState(roti.doneness),
  };
}

export type RotiState = 'raw' | 'cooking' | 'ready' | 'burnt';

export function rotiState(doneness: number): RotiState {
  if (doneness < 40) return 'raw';
  if (doneness < PERFECT_FROM) return 'cooking';
  if (doneness <= BURNT_AT) return 'ready';
  return 'burnt';
}

export function rotiQuality(r: TandoorRoti): number {
  const d = r.doneness;
  let cook: number;
  if (d < PERFECT_FROM) cook = Math.max(0, (d - 30) / (PERFECT_FROM - 30));
  else if (d <= PERFECT_TO) cook = 1;
  else cook = Math.max(0, 1 - (d - PERFECT_TO) / 30);
  return Math.round(100 * (0.3 * r.flat + 0.7 * cook));
}

// ---- clap minigame ----

export const CLAPS_NEEDED = 3;
export const CLAP_SPEED = 0.9; // marker sweeps per second

/** Marker position 0–1 at time t (seconds). It sweeps back and forth. */
export function clapPhase(t: number): number {
  const x = (t * CLAP_SPEED) % 2;
  return x < 1 ? x : 2 - x;
}

/** 1 for a clap at the centre of the bar, falling to 0 at a quarter-bar away. */
export function clapScore(phase: number): number {
  return Math.max(0, 1 - Math.abs(phase - 0.5) / 0.25);
}

export function clapLabel(flat: number): string {
  if (flat >= 0.85) return 'perfectly round';
  if (flat >= 0.55) return 'nice and flat';
  if (flat >= 0.25) return 'a bit lumpy';
  return 'very lumpy';
}

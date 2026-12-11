// Chicken curry in the handi, the slow way. Pure functions, no rendering.
//
// Onions go into hot oil and are browned (bhuna) while the cook keeps stirring: leave them and they
// catch on the bottom; take them too far and the curry turns bitter. When they are golden brown the
// chicken and masala go in, then it simmers on its own. A good bhuna is the whole difference.

export type CurryStage = 'empty' | 'bhuna' | 'simmer' | 'ready';
export type Handi = {
  stage: CurryStage;
  brown: number; // how browned the onions are (0 raw .. 1 golden brown .. 1.5 black)
  sinceStir: number; // seconds since the last stir while browning
  catches: number; // how many times it caught on the bottom (each spoils it a little)
  simmerSec: number; // seconds of simmering left
  servings: number;
  quality: number; // of the batch, decided when the chicken goes in
};

export const CURRY_SERVINGS = 5;
export const BROWN_RATE = 1 / 14; // onions go golden brown in about 14 seconds of stirring
export const GOLDEN = [0.85, 1.2] as const;
export const BLACK_AT = 1.5;
export const STIR_EVERY = 6; // seconds; longer and the onions catch
export const SIMMER_SEC = 45;

export const emptyHandi = (): Handi => ({ stage: 'empty', brown: 0, sinceStir: 0, catches: 0, simmerSec: 0, servings: 0, quality: 0 });

export type BrownLabel = 'raw' | 'soft' | 'golden' | 'dark' | 'black';
export function brownLabel(b: number): BrownLabel {
  if (b < 0.4) return 'raw';
  if (b < GOLDEN[0]) return 'soft';
  if (b <= GOLDEN[1]) return 'golden';
  if (b < BLACK_AT) return 'dark';
  return 'black';
}

/** Quality of the batch from how the onions were browned and how often they caught. */
export function bhunaQuality(brown: number, catches: number): number {
  const base = { raw: 40, soft: 70, golden: 96, dark: 62, black: 20 }[brownLabel(brown)];
  return Math.max(10, Math.min(100, base - catches * 12));
}

/** Onions into the oil. */
export function addOnions(h: Handi): { handi: Handi; ok: boolean; message: string } {
  if (h.stage === 'simmer') return { handi: h, ok: false, message: 'The curry is simmering. Let it be' };
  if (h.stage === 'ready') return { handi: h, ok: false, message: `${h.servings} plates of curry left` };
  if (h.stage === 'bhuna') return { handi: h, ok: false, message: 'Onions are already in. Keep stirring' };
  return { handi: { ...emptyHandi(), stage: 'bhuna' }, ok: true, message: 'Onions into hot oil. Keep stirring till they are golden brown' };
}

export function stir(h: Handi): { handi: Handi; ok: boolean; message: string } {
  if (h.stage !== 'bhuna') return { handi: h, ok: false, message: 'Nothing to stir' };
  const label = brownLabel(h.brown);
  return { handi: { ...h, sinceStir: 0 }, ok: true, message: `Stirring · onions ${label}${label === 'golden' ? '. Chicken in now!' : ''}` };
}

/** Chicken and masala in: the batch's quality is set by the bhuna, then it simmers. */
export function addChicken(h: Handi): { handi: Handi; ok: boolean; message: string } {
  if (h.stage !== 'bhuna') return { handi: h, ok: false, message: h.stage === 'empty' ? 'Onions first, then the chicken' : 'Chicken is already in' };
  if (h.brown < 0.4) return { handi: h, ok: false, message: 'The onions are still raw. Brown them first' };
  const quality = bhunaQuality(h.brown, h.catches);
  const verdict = quality >= 85 ? 'perfect bhuna' : quality >= 60 ? 'decent' : 'it will taste of burnt onion';
  return { handi: { ...h, stage: 'simmer', simmerSec: SIMMER_SEC, quality }, ok: true, message: `Chicken and masala in · ${verdict}. Now it simmers` };
}

export type HandiEvent = 'catching' | 'golden' | 'blackened' | 'curry_ready';

export function stepHandi(h: Handi, dt: number): { handi: Handi; event?: HandiEvent } {
  if (h.stage === 'bhuna') {
    const brown = h.brown + BROWN_RATE * dt * (h.sinceStir > STIR_EVERY ? 1.6 : 1); // unstirred onions scorch faster
    const sinceStir = h.sinceStir + dt;
    let catches = h.catches;
    let event: HandiEvent | undefined;
    // every few seconds left unstirred, it catches on the bottom again
    if (Math.floor(sinceStir / STIR_EVERY) > Math.floor(h.sinceStir / STIR_EVERY)) {
      catches++;
      event = 'catching';
    }
    if (h.brown < GOLDEN[0] && brown >= GOLDEN[0]) event = 'golden';
    if (h.brown < BLACK_AT && brown >= BLACK_AT) event = 'blackened';
    return { handi: { ...h, brown, sinceStir, catches }, event };
  }
  if (h.stage === 'simmer') {
    const simmerSec = Math.max(0, h.simmerSec - dt);
    if (simmerSec === 0) return { handi: { ...h, stage: 'ready', simmerSec: 0, servings: CURRY_SERVINGS }, event: 'curry_ready' };
    return { handi: { ...h, simmerSec } };
  }
  return { handi: h };
}

export function serveCurry(h: Handi): { handi: Handi; quality: number } | null {
  if (h.stage !== 'ready' || h.servings <= 0) return null;
  const servings = h.servings - 1;
  return { handi: servings > 0 ? { ...h, servings } : emptyHandi(), quality: h.quality };
}

export function handiStatus(h: Handi): string {
  if (h.stage === 'empty') return 'Handi empty';
  if (h.stage === 'bhuna') return `Onions ${brownLabel(h.brown)}${h.sinceStir > STIR_EVERY ? ' · catching!' : ''}`;
  if (h.stage === 'simmer') return `Chicken curry simmering · ${Math.ceil(h.simmerSec)}s`;
  return `Chicken curry · ${h.servings} plates`;
}

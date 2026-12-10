// Aloo paratha on the tawa. Pure functions, no rendering.
//
// Stuff a dough ball with spiced aloo, roll it out with the belan (a rhythm
// minigame, three strokes), lay it on the hot tawa, flip it when the underside
// turns golden, brush it with ghee, and lift it onto a thali. A knob of white
// butter (makkhan) on top at the end is what the families come for.

export type TawaParatha = {
  down: number; // doneness of the side on the tawa (1 = golden)
  up: number; // doneness of the side facing up
  flips: number;
  ghee: boolean;
  roll: number; // 0–1 rolling score: even thickness cooks evenly
};
export type Tawa = { parathas: TawaParatha[] };

export const TAWA_SLOTS = 2;
export const SIDE_RATE = 1 / 9; // a side turns golden in about 9 seconds
export const GOLDEN_FROM = 0.85;
export const GOLDEN_TO = 1.25;
export const BURNT_AT = 1.6;
export const GHEE_BONUS = 8;
export const BUTTER_BONUS = 8;

export type SideState = 'raw' | 'light' | 'golden' | 'dark' | 'burnt';

export const emptyTawa = (): Tawa => ({ parathas: [] });

export function sideState(d: number): SideState {
  if (d < 0.6) return 'raw';
  if (d < GOLDEN_FROM) return 'light';
  if (d <= GOLDEN_TO) return 'golden';
  if (d < BURNT_AT) return 'dark';
  return 'burnt';
}

const SIDE_SCORE: Record<SideState, number> = { raw: 20, light: 70, golden: 100, dark: 60, burnt: 5 };

export function rollLabel(score: number): string {
  if (score >= 0.85) return 'Perfectly round';
  if (score >= 0.5) return 'A bit uneven';
  return 'Torn at the edge';
}

/** Quality 0–100 of a paratha as it comes off the tawa. */
export function parathaQuality(p: TawaParatha): number {
  const sides = (SIDE_SCORE[sideState(p.down)] + SIDE_SCORE[sideState(p.up)]) / 2;
  const q = sides * (0.7 + 0.3 * p.roll) + (p.ghee ? GHEE_BONUS : 0);
  return Math.max(0, Math.min(100, Math.round(q)));
}

export function placeParatha(t: Tawa, roll: number): { tawa: Tawa; ok: boolean; message: string } {
  if (t.parathas.length >= TAWA_SLOTS) return { tawa: t, ok: false, message: 'The tawa is full' };
  const p: TawaParatha = { down: 0, up: 0, flips: 0, ghee: false, roll: Math.max(0, Math.min(1, roll)) };
  return { tawa: { parathas: [...t.parathas, p] }, ok: true, message: `Paratha on the tawa · ${rollLabel(roll)}` };
}

export type TawaEvent = 'flip_me' | 'burning';

/** The side on the tawa cooks; the side facing up warms a little. */
export function stepTawa(t: Tawa, dt: number, lit: boolean): { tawa: Tawa; events: TawaEvent[] } {
  if (!lit || t.parathas.length === 0) return { tawa: t, events: [] };
  const events: TawaEvent[] = [];
  const parathas = t.parathas.map((p) => {
    const down = Math.min(2, p.down + SIDE_RATE * dt);
    if (p.down < GOLDEN_FROM && down >= GOLDEN_FROM && sideState(p.up) !== 'golden') events.push('flip_me');
    if (p.down < BURNT_AT && down >= BURNT_AT) events.push('burning');
    return { ...p, down };
  });
  return { tawa: { parathas }, events };
}

/** Flips the paratha whose underside is most cooked. */
export function flipParatha(t: Tawa): { tawa: Tawa; ok: boolean; message: string } {
  if (t.parathas.length === 0) return { tawa: t, ok: false, message: 'Nothing on the tawa' };
  let idx = 0;
  t.parathas.forEach((p, i) => {
    if (p.down > t.parathas[idx].down) idx = i;
  });
  const p = t.parathas[idx];
  const flipped = { ...p, down: p.up, up: p.down, flips: p.flips + 1 };
  const parathas = t.parathas.map((x, i) => (i === idx ? flipped : x));
  return { tawa: { parathas }, ok: true, message: `Flipped · top side ${sideState(flipped.up)}` };
}

/** Brushes ghee on every paratha that has been flipped at least once and has none yet. */
export function brushGhee(t: Tawa): { tawa: Tawa; count: number; message: string } {
  let count = 0;
  const parathas = t.parathas.map((p) => {
    if (p.flips > 0 && !p.ghee) {
      count++;
      return { ...p, ghee: true };
    }
    return p;
  });
  if (count === 0) {
    const msg = t.parathas.length === 0 ? 'No paratha on the tawa' : t.parathas.every((p) => p.ghee) ? 'Already has ghee' : 'Flip it first, then the ghee';
    return { tawa: t, count, message: msg };
  }
  return { tawa: { parathas }, count, message: 'Chhhh! Desi ghee on the paratha' };
}

/** Lifts the best-cooked paratha off the tawa (both sides counted). */
export function liftParatha(t: Tawa): { tawa: Tawa; quality: number; paratha: TawaParatha } | null {
  if (t.parathas.length === 0) return null;
  let idx = 0;
  const score = (p: TawaParatha) => Math.min(p.down, p.up);
  t.parathas.forEach((p, i) => {
    if (score(p) > score(t.parathas[idx])) idx = i;
  });
  const paratha = t.parathas[idx];
  return { tawa: { parathas: t.parathas.filter((_, i) => i !== idx) }, quality: parathaQuality(paratha), paratha };
}

export function tawaStatus(t: Tawa): string {
  if (t.parathas.length === 0) return 'Tawa empty';
  return t.parathas
    .map((p) => {
      const s = `${sideState(p.down)} below, ${sideState(p.up)} on top`;
      return p.ghee ? `${s}, ghee` : s;
    })
    .join(' · ');
}

// Lassi in the matka. Pure functions, no rendering.
//
// Dahi (and a splash of milk) into the clay matka, a fistful of sugar, then churn
// it with the wooden madhani: a rhythm minigame, three strokes. A good churn is
// frothy and smooth. Pour into a glass and top it with a spoon of malai.

export type Matka = { curd: boolean; sugar: boolean; servings: number; quality: number };

export const LASSI_SERVINGS = 4;
export const MALAI_BONUS = 8;
export const NO_SUGAR_PENALTY = 25;

export const emptyMatka = (): Matka => ({ curd: false, sugar: false, servings: 0, quality: 0 });

export function addCurd(m: Matka): { matka: Matka; ok: boolean; message: string } {
  if (m.servings > 0) return { matka: m, ok: false, message: `${m.servings} glasses of lassi ready` };
  if (m.curd) return { matka: m, ok: false, message: 'Dahi is already in. Add sugar, then churn' };
  return { matka: { ...m, curd: true }, ok: true, message: 'Dahi and a splash of milk in the matka' };
}

export function addSugar(m: Matka): { matka: Matka; ok: boolean; message: string } {
  if (!m.curd) return { matka: m, ok: false, message: 'Dahi first, then sugar' };
  if (m.servings > 0 || m.sugar) return { matka: m, ok: false, message: 'Sugar is already in' };
  return { matka: { ...m, sugar: true }, ok: true, message: 'Cheeni in. Now churn!' };
}

export const readyToChurn = (m: Matka) => m.curd && m.servings === 0;

/** Finishes a churn with an average stroke score 0–1. */
export function churn(m: Matka, score: number): Matka {
  const q = 55 + 40 * Math.max(0, Math.min(1, score)) - (m.sugar ? 0 : NO_SUGAR_PENALTY);
  return { curd: false, sugar: false, servings: LASSI_SERVINGS, quality: Math.max(0, Math.min(100, Math.round(q))) };
}

export function pourLassi(m: Matka): { matka: Matka; quality: number } | null {
  if (m.servings === 0) return null;
  const servings = m.servings - 1;
  return { quality: m.quality, matka: servings === 0 ? emptyMatka() : { ...m, servings } };
}

export function churnLabel(score: number): string {
  if (score >= 0.8) return 'Frothy and smooth';
  if (score >= 0.45) return 'A little lumpy';
  return 'Thin and lumpy';
}

export function matkaStatus(m: Matka): string {
  if (m.servings > 0) return `Lassi · ${m.servings} glasses`;
  if (m.curd) return m.sugar ? 'Dahi and sugar · ready to churn' : 'Dahi · add sugar, then churn';
  return 'Empty matka';
}

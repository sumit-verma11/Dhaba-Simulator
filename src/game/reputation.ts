// Reputation: every customer who leaves writes a review (1–5 stars). The dhaba's
// star rating is a running average that moves a little with each review, so one
// bad meal does not ruin it but a bad week will. Hygiene is a 0–100 score that
// drops while dirty dishes sit on the charpais and recovers when the place is clean.
import reviewsData from '../../content/reviews.json';
import { averageQuality, type Customer, type CustomerKind } from './customers';

export type Review = { day: number; kind: CustomerKind; stars: number; text: string; name?: string };
export type Reputation = { rating: number; hygiene: number; reviews: Review[] };

export const START_RATING = 2; // the dhaba lost its regulars to the food plaza
export const REVIEW_WEIGHT = 0.06; // how far one review moves the rating
export const VIP_WEIGHT = 0.3; // a vlogger's review is seen by thousands
export const MAX_REVIEWS = 30;
export const FLIES_AFTER_SEC = 25; // a dirty pile left this long draws flies
export const HYGIENE_DROP_PER_PILE = 0.3; // points per second per dirty charpai
export const HYGIENE_DROP_FLIES = 0.4; // extra, per pile with flies
export const HYGIENE_DROP_SINK = 0.08; // per second while the tub overflows
export const SINK_OVERFLOW = 10; // dirty dishes waiting before the tub counts as a mess
export const HYGIENE_RECOVER = 0.6; // points per second when everything is clean

export const newReputation = (): Reputation => ({ rating: START_RATING, hygiene: 100, reviews: [] });

const clamp = (x: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, x));

/** Stars this customer gives, from the food, the wait and how clean the place looked. */
export function starsFor(c: Customer, hygiene: number, freeDal = false): number {
  if (c.mood === 'angry' && c.qualities.length === 0) return 1; // left without eating
  const q = averageQuality(c);
  let stars = q >= 90 ? 5 : q >= 75 ? 4 : q >= 55 ? 3 : q >= 40 ? 2 : 1;
  const waited = c.patience / Math.max(1, c.maxPatience);
  if (waited < 0.25) stars -= 1; // kept waiting
  if (hygiene < 25) stars -= 2;
  else if (hygiene < 50) stars -= 1;
  if (freeDal && c.kind === 'trucker' && c.order.dal > 0) stars += 1; // the free-dal tradition
  return clamp(stars, 1, 5);
}

/** A line of review text for these stars, chosen deterministically from content/reviews.json. */
export function reviewText(kind: CustomerKind, stars: number, seed: number): string {
  const byKind = (reviewsData as Record<string, Record<string, string[]>>)[kind] ?? reviewsData.trucker;
  const lines = byKind[String(stars)] ?? [''];
  return lines[Math.abs(seed) % lines.length];
}

/** Records a review and nudges the rating toward it. */
export function addReview(rep: Reputation, review: Review): Reputation {
  const w = review.kind === 'vip' ? VIP_WEIGHT : REVIEW_WEIGHT;
  const rating = clamp(rep.rating + (review.stars - rep.rating) * w, 1, 5);
  return { ...rep, rating, reviews: [review, ...rep.reviews].slice(0, MAX_REVIEWS) };
}

/** Hygiene this tick, from dirty piles (and how long they have sat) and the washing tub. */
export function stepHygiene(hygiene: number, pileAges: number[], sinkDirty: number, dt: number): number {
  const flies = pileAges.filter((a) => a >= FLIES_AFTER_SEC).length;
  let drop = pileAges.length * HYGIENE_DROP_PER_PILE + flies * HYGIENE_DROP_FLIES;
  if (sinkDirty > SINK_OVERFLOW) drop += HYGIENE_DROP_SINK;
  const next = drop > 0 ? hygiene - drop * dt : hygiene + HYGIENE_RECOVER * dt;
  return clamp(next, 0, 100);
}

export function hygieneLabel(h: number): string {
  if (h >= 85) return 'Spotless';
  if (h >= 60) return 'Clean';
  if (h >= 35) return 'Messy';
  return 'Filthy';
}

/** "★★★☆☆" for a rating, rounded to the nearest half star shown as a full one. */
export function starString(rating: number): string {
  const full = Math.round(rating);
  return '★'.repeat(full) + '☆'.repeat(5 - full);
}

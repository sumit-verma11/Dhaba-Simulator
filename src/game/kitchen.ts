// Kitchen interactions: what happens when the player uses an object.
// Pure functions over KitchenState so they can be unit-tested.
import {
  addIngredient,
  emptyPan,
  label,
  panStatus,
  pourCup,
  qualityLabel,
  setFlame,
  type ChaiPan,
  type Ingredient,
} from './chai';

export type Held =
  | { kind: 'ingredient'; ing: Ingredient }
  | { kind: 'glass' }
  | { kind: 'chai'; quality: number };

export type Target = Ingredient | 'knob' | 'patila' | 'glasses' | 'counter';

export type KitchenState = {
  held: Held | null;
  pan: ChaiPan;
  cash: number;
  chaiSold: number;
};

export type InteractResult = { state: KitchenState; message?: string };

export const CHAI_PRICE = 10; // ₹ per glass
export const INGREDIENT_TARGETS: Ingredient[] = ['water', 'leaves', 'ginger', 'sugar', 'milk'];

export const initialKitchen = (cash: number): KitchenState => ({
  held: null,
  pan: emptyPan(),
  cash,
  chaiSold: 0,
});

/** Money for one glass: full price from "Good", a tip for "Perfect". */
export function chaiPayment(quality: number): number {
  if (quality >= 90) return CHAI_PRICE + 5;
  if (quality >= 70) return CHAI_PRICE;
  if (quality >= 45) return CHAI_PRICE - 3;
  return CHAI_PRICE - 6;
}

const isIngredient = (t: Target): t is Ingredient => (INGREDIENT_TARGETS as string[]).includes(t);

export function interact(s: KitchenState, target: Target): InteractResult {
  const held = s.held;

  if (isIngredient(target)) {
    if (!held) return { state: { ...s, held: { kind: 'ingredient', ing: target } }, message: `Picked up ${label(target)}` };
    if (held.kind === 'ingredient' && held.ing === target) return { state: { ...s, held: null }, message: 'Put it back' };
    return { state: s, message: 'Your hands are full' };
  }

  switch (target) {
    case 'knob': {
      const on = !s.pan.flame;
      return { state: { ...s, pan: setFlame(s.pan, on) }, message: on ? 'Flame on' : 'Flame off' };
    }
    case 'patila': {
      if (held?.kind === 'ingredient') {
        const r = addIngredient(s.pan, held.ing);
        return { state: r.ok ? { ...s, pan: r.pan, held: null } : s, message: r.message };
      }
      if (held?.kind === 'glass') {
        const r = pourCup(s.pan);
        if (!r) return { state: s, message: 'The chai is not ready yet' };
        return {
          state: { ...s, pan: r.pan, held: { kind: 'chai', quality: r.quality } },
          message: `Poured a glass · ${qualityLabel(r.quality)}`,
        };
      }
      if (held?.kind === 'chai') return { state: s, message: 'Serve this glass at the counter' };
      return { state: s, message: panStatus(s.pan) };
    }
    case 'glasses': {
      if (!held) return { state: { ...s, held: { kind: 'glass' } }, message: 'Picked up a glass' };
      if (held.kind === 'glass') return { state: { ...s, held: null }, message: 'Put the glass back' };
      return { state: s, message: 'Your hands are full' };
    }
    case 'counter': {
      if (held?.kind !== 'chai') return { state: s, message: 'Bring a glass of chai to serve' };
      const pay = chaiPayment(held.quality);
      return {
        state: { ...s, held: null, cash: s.cash + pay, chaiSold: s.chaiSold + 1 },
        message: `Served chai · ${qualityLabel(held.quality)} · +₹${pay}`,
      };
    }
  }
}

/** The hint shown under the crosshair when looking at a target. */
export function promptFor(s: KitchenState, target: Target): string {
  const held = s.held;
  if (isIngredient(target)) {
    const name = label(target);
    if (!held) return `Click: pick up ${name}`;
    if (held.kind === 'ingredient' && held.ing === target) return `Click: put back ${name}`;
    return name;
  }
  switch (target) {
    case 'knob':
      return s.pan.flame ? 'Click: turn flame off' : 'Click: turn flame on';
    case 'patila':
      if (held?.kind === 'ingredient') return `Click: add ${label(held.ing)}`;
      if (held?.kind === 'glass') return `Click: pour chai · ${panStatus(s.pan)}`;
      return panStatus(s.pan);
    case 'glasses':
      return !held ? 'Click: take a glass' : held.kind === 'glass' ? 'Click: put glass back' : 'Glasses';
    case 'counter':
      return held?.kind === 'chai' ? 'Click: serve chai' : 'Serving counter';
  }
}

export function heldLabel(held: Held | null): string {
  if (!held) return '';
  if (held.kind === 'ingredient') return `Holding: ${label(held.ing)}`;
  if (held.kind === 'glass') return 'Holding: empty glass';
  return `Holding: chai (${qualityLabel(held.quality)})`;
}

// Story choices made on the phone (content/choices.json): a call that ends with options, each with
// consequences for cash and rating, a flag remembered on the estate, and a reply call.
import choicesData from '../../content/choices.json';
import type { KitchenState } from './kitchen';

export type ChoiceOption = {
  id: string;
  label: string;
  rating: number;
  cash: number;
  message: string;
  reply: { from: string; lines: string[] };
};
export type Choice = { from: string; lines: string[]; options: ChoiceOption[] };
export type ChoiceId = keyof typeof choicesData;
export const CHOICES = choicesData as Record<ChoiceId, Choice>;

/** Applies an option: cash, rating, and the decision remembered on the estate (saved). */
export function applyChoice(k: KitchenState, choice: ChoiceId, option: string): { kitchen: KitchenState; picked: ChoiceOption } | null {
  const picked = CHOICES[choice]?.options.find((o) => o.id === option);
  if (!picked) return null;
  const rating = Math.max(1, Math.min(5, k.rep.rating + picked.rating));
  return {
    kitchen: {
      ...k,
      cash: k.cash + picked.cash,
      rep: { ...k.rep, rating },
      estate: { ...k.estate, decisions: { ...k.estate.decisions, [choice]: option } },
    },
    picked,
  };
}

// Dal: cooked in a batch in the handi each morning, kept warm on the chulha,
// finished with a tadka (ghee, jeera, garlic) that lifts every serving.

export type DalPot = { servings: number; tadka: boolean; cookingSec: number };

export const DAL_SERVINGS = 10;
export const DAL_COOK_SEC = 40;
export const DAL_BATCH_COST = 80; // ₹ for dal, onions, spices
export const DAL_QUALITY = { plain: 65, tadka: 92 };

export const freshDal = (): DalPot => ({ servings: DAL_SERVINGS, tadka: false, cookingSec: 0 });

export function startBatch(pot: DalPot, cash: number): { pot: DalPot; cost: number; ok: boolean; message: string } {
  if (pot.cookingSec > 0) return { pot, cost: 0, ok: false, message: 'Dal is already cooking' };
  if (pot.servings > 0) return { pot, cost: 0, ok: false, message: `${pot.servings} servings left` };
  if (cash < DAL_BATCH_COST) return { pot, cost: 0, ok: false, message: 'Not enough money for a new batch' };
  return {
    pot: { servings: 0, tadka: false, cookingSec: DAL_COOK_SEC },
    cost: DAL_BATCH_COST,
    ok: true,
    message: `New batch of dal on the chulha · -₹${DAL_BATCH_COST}`,
  };
}

export function stepDal(pot: DalPot, dt: number): { pot: DalPot; done: boolean } {
  if (pot.cookingSec <= 0) return { pot, done: false };
  const cookingSec = Math.max(0, pot.cookingSec - dt);
  if (cookingSec === 0) return { pot: { servings: DAL_SERVINGS, tadka: false, cookingSec: 0 }, done: true };
  return { pot: { ...pot, cookingSec }, done: false };
}

export function addTadka(pot: DalPot): { pot: DalPot; ok: boolean; message: string } {
  if (pot.servings === 0) return { pot, ok: false, message: 'No dal to add tadka to' };
  if (pot.tadka) return { pot, ok: false, message: 'Tadka already done' };
  return { pot: { ...pot, tadka: true }, ok: true, message: 'Chhhh! Tadka of ghee and jeera' };
}

export function serveDal(pot: DalPot): { pot: DalPot; quality: number } | null {
  if (pot.servings === 0) return null;
  const servings = pot.servings - 1;
  return {
    quality: pot.tadka ? DAL_QUALITY.tadka : DAL_QUALITY.plain,
    pot: { ...pot, servings, tadka: servings > 0 && pot.tadka },
  };
}

export function dalStatus(pot: DalPot): string {
  if (pot.cookingSec > 0) return `Dal cooking · ${Math.ceil(pot.cookingSec)}s`;
  if (pot.servings === 0) return 'Handi empty';
  return `Dal · ${pot.servings} servings${pot.tadka ? ' · with tadka' : ' · needs tadka'}`;
}

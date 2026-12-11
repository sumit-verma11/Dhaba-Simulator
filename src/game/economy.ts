// What each dish costs to make, from the same data the kitchen uses:
// pantry stock at market price, per-use spices, and the gas a burner burns while it cooks.
import { COSTS } from './kitchen';
import { CUPS_PER_BATCH } from './chai';
import { DAL_SERVINGS } from './dal';
import { LASSI_SERVINGS } from './lassi';
import { SIDE_RATE, TAWA_SLOTS } from './paratha';
import { EGGS_PER_OMELETTE, OMELETTE_SIDE_RATE } from './omelette';
import { BROWN_RATE, CURRY_SERVINGS, SIMMER_SEC } from './curry';
import { GAS_PER_BURNER_SEC, ITEMS, USES, type Item, type Use } from './pantry';
import { DISHES, PRICES, type Dish } from './customers';

/** Burner seconds for one batch: a patila of chai from cold water to the second rise. */
export const CHAI_BURNER_SEC = 25;
/** Rupees of gas per burner-second (a cylinder is priced per percent). */
export const gasPerSec = () => GAS_PER_BURNER_SEC * ITEMS.gas.price;

const stockCost = (use: Use) =>
  (Object.entries(USES[use]) as [Item, number][]).reduce((s, [item, qty]) => s + qty * ITEMS[item].price, 0);

/** Ingredient and gas cost of one serving, in rupees. */
export function servingCost(dish: Dish): number {
  switch (dish) {
    case 'chai':
      return (stockCost('chai') + COSTS.leaves + COSTS.ginger + COSTS.sugar + CHAI_BURNER_SEC * gasPerSec()) / CUPS_PER_BATCH;
    case 'roti':
      return stockCost('dough') + COSTS.dough; // the tandoor burns wood, already paid for
    case 'dal':
      return (stockCost('dalBatch') + COSTS.dalBatch + COSTS.tadka) / DAL_SERVINGS;
    case 'paratha': {
      const tawaSec = (2 * 1) / SIDE_RATE; // both sides golden
      return stockCost('dough') + stockCost('paratha') + COSTS.ghee + COSTS.butter / 2 + (tawaSec * gasPerSec()) / TAWA_SLOTS;
    }
    case 'lassi':
      return (stockCost('lassiBatch') + COSTS.sugar) / LASSI_SERVINGS + COSTS.malai;
    case 'omelette': {
      const tawaSec = (1 + 0.9) / OMELETTE_SIDE_RATE; // one side golden, the other most of the way
      return EGGS_PER_OMELETTE * stockCost('egg') + stockCost('omeletteMasala') + COSTS.omeletteOil + tawaSec * gasPerSec();
    }
    case 'curry': {
      const burnerSec = 1 / BROWN_RATE + SIMMER_SEC; // the bhuna, then the simmer
      return (stockCost('curryOnions') + stockCost('curryChicken') + COSTS.curryMasala + burnerSec * gasPerSec()) / CURRY_SERVINGS;
    }
  }
}

export type MenuLine = { dish: Dish; price: number; cost: number; margin: number };

export function menuEconomics(dishes: Dish[] = DISHES): MenuLine[] {
  return dishes.map((dish) => {
    const cost = Math.round(servingCost(dish) * 10) / 10;
    return { dish, price: PRICES[dish], cost, margin: Math.round(((PRICES[dish] - cost) / PRICES[dish]) * 100) };
  });
}

// Pantry and suppliers. Milk, atta, dal, aloo, dahi and cooking gas are stock that
// cooking uses up. Supplies are ordered on the phone: a normal order arrives the next
// morning, an express order costs more and arrives in two hours. Raju Doodhwala brings
// fresh milk every morning. Milk and dahi spoil overnight (no fridge yet).
// Everything is data in content/supplies.json.
import suppliesData from '../../content/supplies.json';

export type Item = 'milk' | 'atta' | 'dal' | 'aloo' | 'curd' | 'gas';
export type Stock = Record<Item, number>;
export type ItemInfo = { name: string; unit: string; price: number; pack: number; capacity: number; start: number; perishable?: boolean; low: number };
export type Delivery = { item: Item; qty: number; day: number; minute: number; express: boolean };
export type Pantry = { stock: Stock; pending: Delivery[]; rajuLitres: number; rajuDay: number };
export type Use = 'chai' | 'dough' | 'dalBatch' | 'paratha' | 'lassiBatch';

export const ITEMS = suppliesData.items as Record<Item, ItemInfo>;
export const ITEM_LIST = Object.keys(ITEMS) as Item[];
export const USES = suppliesData.use as Record<Use, Partial<Stock>>;
export const GAS_PER_BURNER_SEC = suppliesData.gasPerBurnerSec;
export const SPOIL = suppliesData.spoilOvernight;
export const EXPRESS = suppliesData.express;
export const DELIVERY_MIN = suppliesData.delivery.hour * 60;
export const RAJU = suppliesData.raju;

export const newPantry = (): Pantry => ({
  stock: Object.fromEntries(ITEM_LIST.map((i) => [i, ITEMS[i].start])) as Stock,
  pending: [],
  rajuLitres: RAJU.litres,
  rajuDay: 0,
});

const round = (x: number) => Math.round(x * 100) / 100;

/** Whether there is enough in the pantry for this use. */
export function canUse(p: Pantry, use: Use): { ok: boolean; missing?: Item } {
  for (const [item, qty] of Object.entries(USES[use]) as [Item, number][]) {
    if (p.stock[item] + 1e-9 < qty) return { ok: false, missing: item };
  }
  return { ok: true };
}

export function consume(p: Pantry, use: Use): Pantry {
  const stock = { ...p.stock };
  for (const [item, qty] of Object.entries(USES[use]) as [Item, number][]) stock[item] = round(Math.max(0, stock[item] - qty));
  return { ...p, stock };
}

/** Gas burnt by `burners` lit for dt seconds. */
export function burnGas(p: Pantry, burners: number, dt: number): Pantry {
  if (burners <= 0) return p;
  return { ...p, stock: { ...p.stock, gas: Math.max(0, p.stock.gas - burners * GAS_PER_BURNER_SEC * dt) } };
}

export const outOfMessage = (item: Item) =>
  item === 'gas' ? 'Gas khatam! Order a cylinder on the phone (P)' : `Out of ${ITEMS[item].name.toLowerCase()}! Order more on the phone (P)`;

export const packPrice = (item: Item, express: boolean) => Math.round(ITEMS[item].price * ITEMS[item].pack * (express ? EXPRESS.markup : 1));

/** Stock plus what is already on its way. */
export const incoming = (p: Pantry, item: Item) => p.pending.filter((d) => d.item === item).reduce((s, d) => s + d.qty, 0);

export type OrderResult = { pantry: Pantry; cost: number; ok: boolean; message: string };

/** Orders one pack of an item. Paid now; arrives tomorrow at 6 AM, or in 2 hours for express. */
export function placeOrder(p: Pantry, item: Item, express: boolean, cash: number, day: number, minutes: number): OrderResult {
  const info = ITEMS[item];
  const cost = packPrice(item, express);
  if (cash < cost) return { pantry: p, cost: 0, ok: false, message: `Not enough cash (₹${cost})` };
  if (p.stock[item] + incoming(p, item) + info.pack > info.capacity) {
    return { pantry: p, cost: 0, ok: false, message: `No space for more ${info.name.toLowerCase()}` };
  }
  const when = express ? { day, minute: minutes + EXPRESS.hours * 60 } : { day: day + 1, minute: DELIVERY_MIN };
  const delivery: Delivery = { item, qty: info.pack, express, ...when };
  const at = express ? 'in 2 hours' : 'tomorrow at 6 AM';
  return {
    pantry: { ...p, pending: [...p.pending, delivery] },
    cost,
    ok: true,
    message: `Ordered ${info.pack} ${info.unit} ${info.name.toLowerCase()} · arrives ${at}`,
  };
}

export type PantryEvent = { kind: 'delivered'; items: Delivery[] } | { kind: 'raju'; litres: number; cost: number } | { kind: 'low'; item: Item };

/** Deliveries that are due arrive; Raju comes by once each morning. */
export function stepPantry(p: Pantry, day: number, minutes: number, cash: number): { pantry: Pantry; events: PantryEvent[]; spent: number } {
  const events: PantryEvent[] = [];
  let pantry = p;
  let spent = 0;
  const due = p.pending.filter((d) => d.day < day || (d.day === day && minutes >= d.minute));
  if (due.length) {
    const stock = { ...p.stock };
    for (const d of due) stock[d.item] = Math.min(ITEMS[d.item].capacity, round(stock[d.item] + d.qty));
    pantry = { ...pantry, stock, pending: p.pending.filter((d) => !due.includes(d)) };
    events.push({ kind: 'delivered', items: due });
  }
  if (pantry.rajuDay < day && minutes >= RAJU.hour * 60) {
    const room = ITEMS.milk.capacity - pantry.stock.milk;
    const affordable = Math.floor(cash / RAJU.price);
    const litres = Math.max(0, Math.min(pantry.rajuLitres, room, affordable));
    const cost = litres * RAJU.price;
    pantry = { ...pantry, rajuDay: day, stock: { ...pantry.stock, milk: round(pantry.stock.milk + litres) } };
    spent += cost;
    events.push({ kind: 'raju', litres, cost });
  }
  return { pantry, events, spent };
}

/** Overnight: milk and dahi go sour. Returns what was lost, in rupees. */
export function overnight(p: Pantry): { pantry: Pantry; lostValue: number } {
  const stock = { ...p.stock };
  let lostValue = 0;
  for (const item of ITEM_LIST) {
    if (!ITEMS[item].perishable) continue;
    const lost = round(stock[item] * SPOIL);
    stock[item] = round(stock[item] - lost);
    lostValue += Math.round(lost * ITEMS[item].price);
  }
  return { pantry: { ...p, stock }, lostValue };
}

export const setRaju = (p: Pantry, litres: number): Pantry => ({ ...p, rajuLitres: Math.max(0, Math.min(RAJU.maxLitres, Math.round(litres))) });

export const isLow = (p: Pantry, item: Item) => p.stock[item] <= ITEMS[item].low;

export function stockLabel(p: Pantry, item: Item): string {
  const v = p.stock[item];
  const info = ITEMS[item];
  return item === 'gas' ? `${Math.round(v)}%` : `${Number.isInteger(v) ? v : v.toFixed(1)} ${info.unit}`;
}

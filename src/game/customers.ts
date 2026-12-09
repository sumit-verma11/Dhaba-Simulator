// Customers: arrive, take a seat, order, wait, eat, pay (or leave angry).
// Pure functions. Orders, prices and arrival rates come from content/*.json.
import customersData from '../../content/customers.json';
import dishesData from '../../content/dishes.json';

export type Dish = 'chai' | 'roti' | 'dal';
export type Order = Record<Dish, number>;
export type CustomerPhase = 'arriving' | 'waiting' | 'eating' | 'leaving' | 'gone';
export type Mood = 'happy' | 'ok' | 'angry';

export type Customer = {
  id: number;
  kind: 'trucker';
  seat: number;
  order: Order;
  served: Order;
  qualities: number[]; // one per item delivered
  patience: number; // seconds left
  maxPatience: number;
  phase: CustomerPhase;
  phaseSec: number; // seconds spent in the current phase
  mood: Mood | null;
  paid: number;
};

export type DayStats = { served: number; angry: number; earned: number; tips: number };

export type Diner = {
  customers: Customer[];
  nextArrivalMin: number; // game minutes
  seed: number;
  nextId: number;
  stats: DayStats;
};

export type DinerEvent =
  | { type: 'arrived'; customer: Customer }
  | { type: 'paid'; customer: Customer; amount: number; tip: number }
  | { type: 'angry'; customer: Customer };

export const WALK_SEC = 6;
export const EAT_SEC = 18;
export const DISHES: Dish[] = ['chai', 'roti', 'dal'];
export const PRICES: Record<Dish, number> = {
  chai: dishesData.chai.price,
  roti: dishesData.roti.price,
  dal: dishesData.dal.price,
};
const TRUCKER = customersData.trucker;

export const emptyStats = (): DayStats => ({ served: 0, angry: 0, earned: 0, tips: 0 });

export const newDiner = (startMin: number, seed = 1): Diner => ({
  customers: [],
  nextArrivalMin: startMin + 10,
  seed,
  nextId: 1,
  stats: emptyStats(),
});

/** Deterministic random number in [0, 1) and the next seed (mulberry32). */
export function random(seed: number): [number, number] {
  let t = (seed + 0x6d2b79f5) | 0;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return [((t ^ (t >>> 14)) >>> 0) / 4294967296, (seed + 0x6d2b79f5) | 0];
}

export function arrivalRate(minutes: number): number {
  const hour = minutes / 60;
  const band = TRUCKER.arrivalsPerGameHour.find((b) => hour >= b.from && hour < b.to);
  return band?.rate ?? 1;
}

export function pickOrder(r: number): Order {
  const total = TRUCKER.orders.reduce((s, o) => s + o.weight, 0);
  let x = r * total;
  for (const o of TRUCKER.orders) {
    x -= o.weight;
    if (x < 0) return { ...o.order };
  }
  return { ...TRUCKER.orders[0].order };
}

export const orderSize = (o: Order) => o.chai + o.roti + o.dal;

export function remaining(c: Customer): Order {
  return { chai: c.order.chai - c.served.chai, roti: c.order.roti - c.served.roti, dal: c.order.dal - c.served.dal };
}

export function describeOrder(o: Order): string {
  const parts: string[] = [];
  if (o.roti) parts.push(`${o.roti} roti`);
  if (o.dal) parts.push(o.dal > 1 ? `${o.dal} dal` : 'dal');
  if (o.chai) parts.push(o.chai > 1 ? `${o.chai} chai` : 'chai');
  return parts.join(' · ');
}

/** Adds a customer at a free seat (used by arrivals, and by tests). */
export function seatCustomer(d: Diner, order: Order, seatCount: number): { diner: Diner; customer: Customer } | null {
  const taken = new Set(d.customers.filter((c) => c.phase !== 'gone').map((c) => c.seat));
  const seat = Array.from({ length: seatCount }, (_, i) => i).find((i) => !taken.has(i));
  if (seat === undefined) return null;
  const customer: Customer = {
    id: d.nextId,
    kind: 'trucker',
    seat,
    order,
    served: { chai: 0, roti: 0, dal: 0 },
    qualities: [],
    patience: TRUCKER.patienceSec + orderSize(order) * 8,
    maxPatience: TRUCKER.patienceSec + orderSize(order) * 8,
    phase: 'arriving',
    phaseSec: 0,
    mood: null,
    paid: 0,
  };
  return { diner: { ...d, nextId: d.nextId + 1, customers: [...d.customers, customer] }, customer };
}

/** Bill for a finished meal: price scaled by average quality, plus a tip if quick and good. */
export function bill(c: Customer): { amount: number; tip: number; mood: Mood } {
  const base = DISHES.reduce((s, dish) => s + PRICES[dish] * c.order[dish], 0);
  const avg = c.qualities.reduce((s, q) => s + q, 0) / Math.max(1, c.qualities.length);
  const factor = avg >= 70 ? 1 : avg >= 45 ? 0.8 : 0.5;
  const quick = c.patience / c.maxPatience;
  const tip = avg >= 85 && quick > 0.35 ? Math.max(5, Math.round(base * 0.1)) : 0;
  const mood: Mood = avg >= 80 ? 'happy' : avg >= 45 ? 'ok' : 'angry';
  return { amount: Math.round(base * factor), tip, mood };
}

export function stepDiner(d: Diner, dt: number, minutes: number, seatCount: number): { diner: Diner; events: DinerEvent[] } {
  const events: DinerEvent[] = [];
  let diner = d;

  // arrivals
  if (minutes >= diner.nextArrivalMin) {
    const [r1, s1] = random(diner.seed);
    const [r2, s2] = random(s1);
    diner = { ...diner, seed: s2 };
    const seated = seatCustomer(diner, pickOrder(r1), seatCount);
    if (seated) {
      diner = seated.diner;
      events.push({ type: 'arrived', customer: seated.customer });
    }
    // exponential gap between arrivals, in game minutes
    const gap = (-Math.log(1 - r2 * 0.95) * 60) / arrivalRate(minutes);
    diner = { ...diner, nextArrivalMin: minutes + Math.max(4, gap) };
  }

  let stats = diner.stats;
  const customers = diner.customers
    .map((c) => {
      const next = { ...c, phaseSec: c.phaseSec + dt };
      switch (c.phase) {
        case 'arriving':
          if (next.phaseSec >= WALK_SEC) return { ...next, phase: 'waiting' as const, phaseSec: 0 };
          return next;
        case 'waiting':
          next.patience = Math.max(0, c.patience - dt);
          if (next.patience === 0) {
            stats = { ...stats, angry: stats.angry + 1 };
            const gone = { ...next, phase: 'leaving' as const, phaseSec: 0, mood: 'angry' as const };
            events.push({ type: 'angry', customer: gone });
            return gone;
          }
          return next;
        case 'eating':
          if (next.phaseSec >= EAT_SEC) {
            const b = bill(c);
            stats = { ...stats, served: stats.served + 1, earned: stats.earned + b.amount + b.tip, tips: stats.tips + b.tip };
            const done = { ...next, phase: 'leaving' as const, phaseSec: 0, mood: b.mood, paid: b.amount + b.tip };
            events.push({ type: 'paid', customer: done, amount: b.amount, tip: b.tip });
            return done;
          }
          return next;
        case 'leaving':
          if (next.phaseSec >= WALK_SEC) return { ...next, phase: 'gone' as const };
          return next;
        default:
          return next;
      }
    })
    .filter((c) => c.phase !== 'gone');

  return { diner: { ...diner, customers, stats }, events };
}

export type Delivery = { chai?: number; roti?: number[]; dal?: number | null }; // item qualities

/**
 * Hands food to the customer in `seat`. Only what they still need is taken;
 * the rest is returned as `leftover`.
 */
export function deliver(d: Diner, seat: number, items: Delivery): {
  diner: Diner;
  ok: boolean;
  message: string;
  leftover: Delivery;
} {
  const c = d.customers.find((x) => x.seat === seat && x.phase === 'waiting');
  if (!c) {
    const someone = d.customers.find((x) => x.seat === seat);
    const message = someone?.phase === 'arriving' ? 'They are still sitting down' : someone ? 'They are not waiting for food' : 'Nobody is sitting here';
    return { diner: d, ok: false, message, leftover: items };
  }
  const need = remaining(c);
  const served = { ...c.served };
  const qualities = [...c.qualities];
  const leftover: Delivery = {};
  let given = 0;

  if (items.chai !== undefined) {
    if (need.chai > 0) {
      served.chai += 1;
      qualities.push(items.chai);
      given++;
    } else leftover.chai = items.chai;
  }
  if (items.roti?.length) {
    const take = Math.min(need.roti, items.roti.length);
    items.roti.slice(0, take).forEach((q) => qualities.push(q));
    served.roti += take;
    given += take;
    if (items.roti.length > take) leftover.roti = items.roti.slice(take);
  }
  if (items.dal !== undefined && items.dal !== null) {
    if (need.dal > 0) {
      served.dal += 1;
      qualities.push(items.dal);
      given++;
    } else leftover.dal = items.dal;
  }

  if (given === 0) return { diner: d, ok: false, message: `They want ${describeOrder(need)}`, leftover: items };

  const left = { chai: c.order.chai - served.chai, roti: c.order.roti - served.roti, dal: c.order.dal - served.dal };
  const complete = orderSize(left) === 0;
  const updated: Customer = complete
    ? { ...c, served, qualities, phase: 'eating', phaseSec: 0 }
    : { ...c, served, qualities };
  return {
    diner: { ...d, customers: d.customers.map((x) => (x.id === c.id ? updated : x)) },
    ok: true,
    message: complete ? 'Bas, perfect! They start eating' : `Still waiting for ${describeOrder(left)}`,
    leftover,
  };
}

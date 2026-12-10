// Customers: arrive, take a seat, order, wait, eat, pay (or leave angry).
// Pure functions. Orders, prices and arrival rates come from content/*.json.
import customersData from '../../content/customers.json';
import dishesData from '../../content/dishes.json';

export type Dish = 'chai' | 'roti' | 'dal';
export type Order = Record<Dish, number>;
export type CustomerPhase = 'driving' | 'arriving' | 'waiting' | 'eating' | 'leaving' | 'gone';
export type Mood = 'happy' | 'ok' | 'angry';

export type Customer = {
  id: number;
  kind: 'trucker';
  name?: string; // story characters, e.g. Ballu Paaji
  seat: number;
  bay: number; // parking bay of their truck
  order: Order;
  served: Order;
  qualities: number[]; // one per item delivered
  patience: number; // seconds left
  maxPatience: number;
  phase: CustomerPhase;
  phaseSec: number; // seconds spent in the current phase
  mood: Mood | null;
  paid: number;
  used: Dishes; // thalis and glasses they were served on, left behind when they go
};

export type Dishes = { thalis: number; glasses: number };
export const noDishes = (): Dishes => ({ thalis: 0, glasses: 0 });

export type DayStats = { served: number; angry: number; earned: number; tips: number; spent: number };

/** A customer's truck: drives in, parks in a bay, and drives off after they leave. */
export type Truck = {
  id: number; // same as its customer's id
  bay: number;
  phase: 'arriving' | 'parked' | 'departing';
  t: number; // seconds in the current phase
  look: number; // which paint scheme
};

export type Diner = {
  customers: Customer[];
  trucks: Truck[];
  nextArrivalMin: number; // game minutes
  seed: number;
  nextId: number;
  stats: DayStats;
  dirty: Record<number, Dishes>; // dirty dishes left on each charpai (by seat)
};

export type DinerEvent =
  | { type: 'arrived'; customer: Customer }
  | { type: 'parked'; truck: Truck }
  | { type: 'departed'; truck: Truck }
  | { type: 'paid'; customer: Customer; amount: number; tip: number }
  | { type: 'angry'; customer: Customer };

export const WALK_SEC = 7; // bay to charpai
export const DRIVE_SEC = 12; // highway to parking bay
export const DEPART_SEC = 12; // reverse out and drive away
export const BAY_COUNT = 6;
export const EAT_SEC = 18;
export const DISHES: Dish[] = ['chai', 'roti', 'dal'];
export const PRICES: Record<Dish, number> = {
  chai: dishesData.chai.price,
  roti: dishesData.roti.price,
  dal: dishesData.dal.price,
};
const TRUCKER = customersData.trucker;

export const emptyStats = (): DayStats => ({ served: 0, angry: 0, earned: 0, tips: 0, spent: 0 });

export const newDiner = (startMin: number, seed = 1): Diner => ({
  customers: [],
  trucks: [],
  nextArrivalMin: startMin + 10,
  seed,
  nextId: 1,
  stats: emptyStats(),
  dirty: {},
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

export type SeatOptions = { name?: string; bay?: number; look?: number };

/**
 * A new customer reserves a free charpai and a free parking bay, and their truck
 * starts driving in from the highway. Returns null when seats or bays are full.
 */
export function seatCustomer(d: Diner, order: Order, seatCount: number, opts: SeatOptions = {}): { diner: Diner; customer: Customer } | null {
  // a charpai with dirty dishes on it is not free until someone clears it
  const taken = new Set([
    ...d.customers.filter((c) => c.phase !== 'gone').map((c) => c.seat),
    ...Object.entries(d.dirty ?? {}).filter(([, v]) => v.thalis + v.glasses > 0).map(([k]) => Number(k)),
  ]);
  const seat = Array.from({ length: seatCount }, (_, i) => i).find((i) => !taken.has(i));
  if (seat === undefined) return null;
  const usedBays = new Set(d.trucks.map((t) => t.bay));
  const freeBays = Array.from({ length: BAY_COUNT }, (_, i) => i).filter((i) => !usedBays.has(i));
  const bay = opts.bay !== undefined && freeBays.includes(opts.bay) ? opts.bay : freeBays[d.nextId % Math.max(1, freeBays.length)];
  if (bay === undefined) return null;
  const customer: Customer = {
    id: d.nextId,
    kind: 'trucker',
    name: opts.name,
    seat,
    bay,
    order,
    served: { chai: 0, roti: 0, dal: 0 },
    qualities: [],
    patience: TRUCKER.patienceSec + orderSize(order) * 8,
    maxPatience: TRUCKER.patienceSec + orderSize(order) * 8,
    phase: 'driving',
    phaseSec: 0,
    mood: null,
    paid: 0,
    used: noDishes(),
  };
  const truck: Truck = { id: customer.id, bay, phase: 'arriving', t: 0, look: opts.look ?? customer.id };
  return {
    diner: { ...d, nextId: d.nextId + 1, customers: [...d.customers, customer], trucks: [...d.trucks, truck] },
    customer,
  };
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

  // trucks: drive in, park, and leave once their driver has gone
  const parkedNow = new Set<number>();
  const trucks: Truck[] = [];
  for (const t of diner.trucks) {
    const next = { ...t, t: t.t + dt };
    if (t.phase === 'arriving' && next.t >= DRIVE_SEC) {
      const parked = { ...next, phase: 'parked' as const, t: 0 };
      parkedNow.add(t.id);
      events.push({ type: 'parked', truck: parked });
      trucks.push(parked);
    } else if (t.phase === 'departing' && next.t >= DEPART_SEC) {
      events.push({ type: 'departed', truck: next });
    } else {
      trucks.push(next);
    }
  }
  diner = { ...diner, trucks };

  let stats = diner.stats;
  const customers = diner.customers
    .map((c) => {
      const next = { ...c, phaseSec: c.phaseSec + dt };
      switch (c.phase) {
        case 'driving':
          if (parkedNow.has(c.id)) return { ...next, phase: 'arriving' as const, phaseSec: 0 };
          return next;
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
    ;
  // customers who just stood up leave their dirty dishes on the charpai
  let dirty = diner.dirty ?? {};
  for (const c of customers) {
    const before = diner.customers.find((x) => x.id === c.id);
    if (c.phase === 'leaving' && before && before.phase !== 'leaving' && c.used.thalis + c.used.glasses > 0) {
      const pile = dirty[c.seat] ?? noDishes();
      dirty = { ...dirty, [c.seat]: { thalis: pile.thalis + c.used.thalis, glasses: pile.glasses + c.used.glasses } };
    }
  }
  diner = { ...diner, dirty };

  // drivers who have walked back to their truck: the truck pulls out
  const goneIds = new Set(customers.filter((c) => c.phase === 'gone').map((c) => c.id));
  const leavingTrucks = diner.trucks.map((t) =>
    goneIds.has(t.id) && t.phase === 'parked' ? { ...t, phase: 'departing' as const, t: 0 } : t,
  );
  return {
    diner: { ...diner, customers: customers.filter((c) => c.phase !== 'gone'), trucks: leavingTrucks, stats },
    events,
  };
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
    const message =
      someone?.phase === 'arriving' || someone?.phase === 'driving'
        ? 'They are still on their way in'
        : someone
          ? 'They are not waiting for food'
          : 'Nobody is sitting here';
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
  const gotChai = served.chai > c.served.chai;
  const gotThali = served.roti > c.served.roti || served.dal > c.served.dal;
  // a thali that still carries leftovers stays in the player's hands
  const thaliKept = (leftover.roti?.length ?? 0) > 0 || (leftover.dal ?? null) !== null;
  const used = {
    thalis: c.used.thalis + (gotThali && !thaliKept ? 1 : 0),
    glasses: c.used.glasses + (gotChai ? 1 : 0),
  };
  const updated: Customer = complete
    ? { ...c, served, qualities, used, phase: 'eating', phaseSec: 0 }
    : { ...c, served, qualities, used };
  return {
    diner: { ...d, customers: d.customers.map((x) => (x.id === c.id ? updated : x)) },
    ok: true,
    message: complete ? 'Bas, perfect! They start eating' : `Still waiting for ${describeOrder(left)}`,
    leftover,
  };
}

/** Picks up every dirty dish on a charpai. */
export function collectDirty(d: Diner, seat: number): { diner: Diner; dishes: Dishes } {
  const pile = (d.dirty ?? {})[seat] ?? noDishes();
  const dirty = { ...(d.dirty ?? {}) };
  delete dirty[seat];
  return { diner: { ...d, dirty }, dishes: pile };
}

// Customers: arrive by vehicle, take a seat, order, wait, eat, pay (or leave angry).
// Pure functions. Customer types, orders, prices and arrival rates come from content/*.json.
import customersData from '../../content/customers.json';
import dishesData from '../../content/dishes.json';
import { rainArrivalFactor } from './weather';

export type Dish = 'chai' | 'roti' | 'dal' | 'paratha' | 'lassi' | 'omelette' | 'curry';
export type Order = Record<Dish, number>;
export type CustomerKind = 'trucker' | 'family' | 'student' | 'vip';
export type VehicleKind = 'truck' | 'car' | 'bike';
export type CustomerPhase = 'driving' | 'arriving' | 'queued' | 'waiting' | 'eating' | 'leaving' | 'gone';
export type Mood = 'happy' | 'ok' | 'angry';

export type Customer = {
  id: number;
  kind: CustomerKind;
  party: number; // people at the table (a family of three shares one charpai)
  name?: string; // story characters, e.g. Ballu Paaji, Tasty Tanu
  seat: number; // -1 while waiting for a charpai to free up
  queueSlot?: number; // where they stand while waiting (0 = front)
  walkFrom?: 'door' | 'queue' | 'road'; // where the current walk starts (for the scene)
  walkIn?: boolean; // came on foot from a jammed highway (no vehicle)
  soaked?: boolean; // rain came through a broken roof onto their charpai
  bay: number; // parking bay of their vehicle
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

export type DayStats = {
  served: number;
  angry: number;
  earned: number;
  tips: number;
  spent: number;
  wages: number;
  spoiled: number; // rupees of milk and dahi that went off overnight
  byKind: Partial<Record<CustomerKind, number>>;
};

/** A customer's vehicle: drives in, parks in a bay, and drives off after they leave. */
export type Truck = {
  id: number; // same as its customer's id
  bay: number;
  vehicle: VehicleKind;
  phase: 'arriving' | 'parked' | 'departing';
  t: number; // seconds in the current phase
  look: number; // which paint scheme
  waited?: number; // seconds spent at the lot exit waiting for a gap in highway traffic
};

/** What the rest of the game decides about arrivals: which dishes are on the menu, how loved we are. */
export type ArrivalRules = {
  menu: Dish[];
  kinds: CustomerKind[];
  rating: number;
  freeDal: boolean;
  rain?: number; // live rain 0..1 (fewer bikes and families, more sheltering truckers)
  closed?: boolean; // highway flooded: no vehicles; stranded drivers walk in instead
  dark?: boolean; // night with no power: hardly anyone stops at an unlit dhaba
};
export const DEFAULT_RULES: ArrivalRules = { menu: ['chai', 'roti', 'dal'], kinds: ['trucker'], rating: 2, freeDal: false };

export type Diner = {
  customers: Customer[];
  trucks: Truck[];
  nextArrivalMin: number; // game minutes
  seed: number;
  nextId: number;
  stats: DayStats;
  dirty: Record<number, Dishes>; // dirty dishes left on each charpai (by seat)
  dirtySec: Record<number, number>; // how long each pile has been sitting there
  pullOutBlocked?: number[]; // bays whose vehicles can't join the highway right now (set from traffic)
  wetSeats?: number[]; // charpais under a broken roof in the rain (set from the weather)
  floodedBays?: number[]; // parking bays under water (set from the weather)
};

export type DinerEvent =
  | { type: 'arrived'; customer: Customer }
  | { type: 'queued'; customer: Customer }
  | { type: 'seated_from_queue'; customer: Customer }
  | { type: 'parked'; truck: Truck }
  | { type: 'departed'; truck: Truck }
  | { type: 'pulled_out'; truck: Truck; waited: number }
  | { type: 'soaked'; customer: Customer }
  | { type: 'paid'; customer: Customer; amount: number; tip: number }
  | { type: 'angry'; customer: Customer };

export const WALK_SEC = 7; // bay to charpai
export const DRIVE_SEC = 12; // highway to parking bay
export const DEPART_SEC = 12; // reverse out and drive away
/** Seconds into departing when a vehicle has reversed out and must wait for a gap to join the highway. */
export const PULL_OUT_T = 0.3 * DEPART_SEC;
/** After this long at the exit a driver noses out anyway (traffic brakes for them). */
export const MAX_PULL_OUT_WAIT = 20;
export const BAY_COUNT = 8; // 4 charpais plus up to 3 waiting parties, and one spare
export const EAT_SEC = 18;
export const QUEUE_MAX = 3; // parties that will stand and wait for a charpai
export const QUEUE_PATIENCE_RATE = 0.6; // standing, they lose patience a little slower than seated
export const QUEUE_WALK_SEC = 3; // from the queue spot to a freed charpai
export const DISHES: Dish[] = ['chai', 'roti', 'dal', 'paratha', 'lassi', 'omelette', 'curry'];
export const PRICES: Record<Dish, number> = Object.fromEntries(
  DISHES.map((d) => [d, (dishesData as Record<Dish, { price: number }>)[d].price]),
) as Record<Dish, number>;

type OrderOption = { weight: number; order: Partial<Order> };
type TypeData = {
  name: string;
  vehicle: VehicleKind;
  party: number;
  patienceSec: number;
  tipRate: number;
  minRating: number;
  weightByHour: { from: number; to: number; weight: number }[];
  orders: OrderOption[];
};
export const TYPES = customersData.types as Record<CustomerKind, TypeData>;
const VEHICLE_OF: Record<CustomerKind, VehicleKind> = Object.fromEntries(
  Object.entries(TYPES).map(([k, t]) => [k, t.vehicle]),
) as Record<CustomerKind, VehicleKind>;

export const emptyOrder = (): Order => ({ chai: 0, roti: 0, dal: 0, paratha: 0, lassi: 0, omelette: 0, curry: 0 });
/** Fills in the dishes an order leaves out (content files only list what is ordered). */
export const fullOrder = (o: Partial<Order>): Order => ({ ...emptyOrder(), ...o });

export const emptyStats = (): DayStats => ({ served: 0, angry: 0, earned: 0, tips: 0, spent: 0, wages: 0, spoiled: 0, byKind: {} });

export const newDiner = (startMin: number, seed = 1): Diner => ({
  customers: [],
  trucks: [],
  nextArrivalMin: startMin + 10,
  seed,
  nextId: 1,
  stats: emptyStats(),
  dirty: {},
  dirtySec: {},
});

/** Deterministic random number in [0, 1) and the next seed (mulberry32). */
export function random(seed: number): [number, number] {
  let t = (seed + 0x6d2b79f5) | 0;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return [((t ^ (t >>> 14)) >>> 0) / 4294967296, (seed + 0x6d2b79f5) | 0];
}

/** Customers per game hour: the time of day times how much the highway likes us. */
export function arrivalRate(minutes: number, rating = DEFAULT_RULES.rating): number {
  const hour = minutes / 60;
  const band = customersData.arrivalsPerGameHour.find((b) => hour >= b.from && hour < b.to);
  return (band?.rate ?? 1) * ratingMultiplier(rating);
}

/** 2 stars keeps the old trickle (x1); 5 stars brings 1.75 times as many. */
export const ratingMultiplier = (rating: number) => 0.5 + 0.25 * Math.max(1, Math.min(5, rating));

const onMenu = (o: Partial<Order>, menu: Dish[]) =>
  Object.entries(o).every(([dish, n]) => !n || menu.includes(dish as Dish));

/** Which kinds of customer can turn up at this hour, with their weights. */
export function kindWeights(minutes: number, rules: ArrivalRules): [CustomerKind, number][] {
  const hour = minutes / 60;
  const out: [CustomerKind, number][] = [];
  for (const kind of rules.kinds) {
    const t = TYPES[kind];
    if (!t || rules.rating < t.minRating) continue;
    if (!t.orders.some((o) => onMenu(o.order, rules.menu))) continue;
    let w = t.weightByHour.filter((b) => hour >= b.from && hour < b.to).reduce((s, b) => s + b.weight, 0);
    if (kind === 'trucker' && rules.freeDal) w *= 1.25; // word spreads on the CB radio
    if (rules.closed && kind !== 'trucker') w = 0; // only stranded drivers walk in off a closed highway
    w *= rainArrivalFactor(kind, rules.rain ?? 0);
    if (w > 0) out.push([kind, w]);
  }
  return out;
}

export function pickKind(r: number, minutes: number, rules: ArrivalRules): CustomerKind | null {
  const weights = kindWeights(minutes, rules);
  const total = weights.reduce((s, [, w]) => s + w, 0);
  if (total === 0) return null;
  let x = r * total;
  for (const [k, w] of weights) {
    x -= w;
    if (x < 0) return k;
  }
  return weights[weights.length - 1][0];
}

/** Picks one of a customer type's orders, using only dishes on today's menu. */
export function pickOrder(r: number, kind: CustomerKind = 'trucker', menu: Dish[] = DEFAULT_RULES.menu): Order {
  const options = TYPES[kind].orders.filter((o) => onMenu(o.order, menu));
  const list = options.length ? options : TYPES.trucker.orders.slice(0, 1);
  const total = list.reduce((s, o) => s + o.weight, 0);
  let x = r * total;
  for (const o of list) {
    x -= o.weight;
    if (x < 0) return fullOrder(o.order);
  }
  return fullOrder(list[0].order);
}

export const orderSize = (o: Order) => DISHES.reduce((s, d) => s + (o[d] ?? 0), 0);

export function remaining(c: Customer): Order {
  return fullOrder(Object.fromEntries(DISHES.map((d) => [d, (c.order[d] ?? 0) - (c.served[d] ?? 0)])));
}

const NAMES: Record<Dish, [string, string]> = {
  roti: ['roti', 'roti'],
  dal: ['dal', 'dal'],
  paratha: ['paratha', 'parathe'],
  lassi: ['lassi', 'lassi'],
  chai: ['chai', 'chai'],
  omelette: ['omelette', 'omelettes'],
  curry: ['chicken curry', 'chicken curry'],
};

export function describeOrder(o: Order): string {
  const parts: string[] = [];
  for (const d of ['curry', 'omelette', 'roti', 'paratha', 'dal', 'lassi', 'chai'] as Dish[]) {
    const n = o[d] ?? 0;
    if (!n) continue;
    if (d === 'roti') parts.push(`${n} roti`);
    else parts.push(n > 1 ? `${n} ${NAMES[d][1]}` : NAMES[d][0]);
  }
  return parts.join(' · ');
}

export type SeatOptions = { name?: string; bay?: number; look?: number; kind?: CustomerKind; walkIn?: boolean };

/** Walk-ins from a jammed highway: how much more often they come than vehicles normally do. */
export const STRANDED_RATE = 1.6;
/** Arrivals at night when the dhaba has no lights. */
export const DARK_RATE = 0.4;
/** How much faster patience drains for someone being dripped on through a broken roof. */
export const SOAKED_RATE = 3;

/**
 * A new customer reserves a free charpai and a free parking bay, and their vehicle
 * starts driving in from the highway. Returns null when seats or bays are full.
 */
export function seatCustomer(d: Diner, order: Order, seatCount: number, opts: SeatOptions = {}): { diner: Diner; customer: Customer } | null {
  // a charpai with dirty dishes on it is not free until someone clears it
  const taken = new Set([
    ...d.customers.filter((c) => c.phase !== 'gone').map((c) => c.seat),
    ...Object.entries(d.dirty ?? {}).filter(([, v]) => v.thalis + v.glasses > 0).map(([k]) => Number(k)),
    ...(d.wetSeats ?? []),
  ]);
  const free = Array.from({ length: seatCount }, (_, i) => i).find((i) => !taken.has(i));
  const queued = d.customers.filter((c) => c.seat === -1 && c.phase !== 'leaving' && c.phase !== 'gone').length;
  // no charpai free: up to QUEUE_MAX parties stand and wait for one
  if (free === undefined && queued >= QUEUE_MAX) return null;
  const seat = free ?? -1;
  const usedSlots = new Set(d.customers.filter((c) => c.seat === -1).map((c) => c.queueSlot));
  const queueSlot = seat === -1 ? [0, 1, 2, 3, 4].find((q) => !usedSlots.has(q)) : undefined;
  const usedBays = new Set([...d.trucks.map((t) => t.bay), ...(d.floodedBays ?? [])]);
  const freeBays = Array.from({ length: BAY_COUNT }, (_, i) => i).filter((i) => !usedBays.has(i));
  const bay = opts.walkIn ? -1 : opts.bay !== undefined && freeBays.includes(opts.bay) ? opts.bay : freeBays[d.nextId % Math.max(1, freeBays.length)];
  if (bay === undefined) return null;
  const kind = opts.kind ?? 'trucker';
  const type = TYPES[kind];
  const full = fullOrder(order);
  const patience = type.patienceSec + orderSize(full) * 8;
  const customer: Customer = {
    id: d.nextId,
    kind,
    party: type.party,
    name: opts.name,
    seat,
    ...(queueSlot !== undefined ? { queueSlot } : {}),
    walkFrom: opts.walkIn ? 'road' : 'door',
    ...(opts.walkIn ? { walkIn: true } : {}),
    bay,
    order: full,
    served: emptyOrder(),
    qualities: [],
    patience,
    maxPatience: patience,
    phase: opts.walkIn ? 'arriving' : 'driving',
    phaseSec: 0,
    mood: null,
    paid: 0,
    used: noDishes(),
  };
  const truck: Truck = { id: customer.id, bay, vehicle: VEHICLE_OF[kind], phase: 'arriving', t: 0, look: opts.look ?? customer.id };
  return {
    diner: { ...d, nextId: d.nextId + 1, customers: [...d.customers, customer], trucks: opts.walkIn ? d.trucks : [...d.trucks, truck] },
    customer,
  };
}

export const averageQuality = (c: Customer) => c.qualities.reduce((s, q) => s + q, 0) / Math.max(1, c.qualities.length);

/** Bill for a finished meal: price scaled by average quality, plus a tip if quick and good. */
export function bill(c: Customer, freeDal = false): { amount: number; tip: number; mood: Mood } {
  const base = DISHES.reduce((s, dish) => {
    const price = dish === 'dal' && freeDal && c.kind === 'trucker' ? 0 : PRICES[dish];
    return s + price * (c.order[dish] ?? 0);
  }, 0);
  const avg = averageQuality(c);
  const factor = avg >= 70 ? 1 : avg >= 45 ? 0.8 : 0.5;
  const quick = c.patience / c.maxPatience;
  const rate = TYPES[c.kind]?.tipRate ?? 0.1;
  const tip = rate > 0 && avg >= 85 && quick > 0.35 ? Math.max(5, Math.round(base * rate)) : 0;
  const mood: Mood = avg >= 80 ? 'happy' : avg >= 45 ? 'ok' : 'angry';
  return { amount: Math.round(base * factor), tip, mood };
}

export function stepDiner(
  d: Diner,
  dt: number,
  minutes: number,
  seatCount: number,
  rules: ArrivalRules = DEFAULT_RULES,
): { diner: Diner; events: DinerEvent[] } {
  const events: DinerEvent[] = [];
  let diner = d;

  // arrivals
  if (minutes >= diner.nextArrivalMin) {
    const [r1, s1] = random(diner.seed);
    const [r2, s2] = random(s1);
    const [r3, s3] = random(s2);
    diner = { ...diner, seed: s3 };
    const kind = pickKind(r3, minutes, rules);
    const seated = kind ? seatCustomer(diner, pickOrder(r1, kind, rules.menu), seatCount, { kind, walkIn: rules.closed }) : null;
    if (seated) {
      diner = seated.diner;
      events.push({ type: 'arrived', customer: seated.customer });
    }
    // exponential gap between arrivals, in game minutes
    const rate = arrivalRate(minutes, rules.rating) * (rules.closed ? STRANDED_RATE : 1) * (rules.dark ? DARK_RATE : 1);
    const gap = (-Math.log(1 - r2 * 0.95) * 60) / rate;
    diner = { ...diner, nextArrivalMin: minutes + Math.max(4, gap) };
  }

  // vehicles: drive in, park, and leave once their driver has gone
  const parkedNow = new Set<number>();
  const trucks: Truck[] = [];
  for (const t of diner.trucks) {
    let next = { ...t, t: t.t + dt };
    if (t.phase === 'departing' && t.t <= PULL_OUT_T && next.t > PULL_OUT_T) {
      if (diner.pullOutBlocked?.includes(t.bay) && (t.waited ?? 0) < MAX_PULL_OUT_WAIT) {
        // hold at the lot exit, indicator on, until the near lane is clear
        next = { ...next, t: PULL_OUT_T, waited: (t.waited ?? 0) + dt };
      } else {
        events.push({ type: 'pulled_out', truck: next, waited: t.waited ?? 0 });
      }
    }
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
  const customers = diner.customers.map((c) => {
    const next = { ...c, phaseSec: c.phaseSec + dt };
    switch (c.phase) {
      case 'driving':
        if (parkedNow.has(c.id)) return { ...next, phase: 'arriving' as const, phaseSec: 0 };
        return next;
      case 'arriving':
        if (next.phaseSec >= WALK_SEC) {
          if (c.seat === -1) {
            const q = { ...next, phase: 'queued' as const, phaseSec: 0 };
            events.push({ type: 'queued', customer: q });
            return q;
          }
          return { ...next, phase: 'waiting' as const, phaseSec: 0 };
        }
        return next;
      case 'queued':
        next.patience = Math.max(0, c.patience - dt * QUEUE_PATIENCE_RATE);
        if (next.patience === 0) {
          stats = { ...stats, angry: stats.angry + 1 };
          const gone = { ...next, phase: 'leaving' as const, phaseSec: 0, mood: 'angry' as const, walkFrom: 'queue' as const };
          events.push({ type: 'angry', customer: gone });
          return gone;
        }
        return next;
      case 'waiting': {
        const wet = (diner.wetSeats ?? []).includes(c.seat);
        if (wet && !c.soaked) {
          next.soaked = true;
          events.push({ type: 'soaked', customer: next });
        }
        next.patience = Math.max(0, c.patience - dt * (wet ? SOAKED_RATE : 1));
        if (next.patience === 0) {
          stats = { ...stats, angry: stats.angry + 1 };
          const gone = { ...next, phase: 'leaving' as const, phaseSec: 0, mood: 'angry' as const };
          events.push({ type: 'angry', customer: gone });
          return gone;
        }
        return next;
      }
      case 'eating':
        if (next.phaseSec >= EAT_SEC) {
          const b = bill(c, rules.freeDal);
          stats = {
            ...stats,
            served: stats.served + 1,
            earned: stats.earned + b.amount + b.tip,
            tips: stats.tips + b.tip,
            byKind: { ...stats.byKind, [c.kind]: (stats.byKind?.[c.kind] ?? 0) + 1 },
          };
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
  });
  // customers who just stood up leave their dirty dishes on the charpai
  let dirty = diner.dirty ?? {};
  const dirtySec: Record<number, number> = {};
  for (const [seat, pile] of Object.entries(dirty)) {
    if (pile.thalis + pile.glasses > 0) dirtySec[Number(seat)] = (diner.dirtySec?.[Number(seat)] ?? 0) + dt;
  }
  for (const c of customers) {
    const before = diner.customers.find((x) => x.id === c.id);
    if (c.phase === 'leaving' && before && before.phase !== 'leaving' && c.used.thalis + c.used.glasses > 0) {
      const pile = dirty[c.seat] ?? noDishes();
      dirty = { ...dirty, [c.seat]: { thalis: pile.thalis + c.used.thalis, glasses: pile.glasses + c.used.glasses } };
      dirtySec[c.seat] = dirtySec[c.seat] ?? 0;
    }
  }
  diner = { ...diner, dirty, dirtySec };

  // a charpai frees up: the longest-waiting party in the queue takes it
  let seated = customers;
  for (const c of [...customers].filter((x) => x.seat === -1 && (x.phase === 'queued' || x.phase === 'driving')).sort((a, b) => a.id - b.id)) {
    const free = freeSeats({ ...diner, customers: seated }, seatCount);
    if (!free.length) break;
    const seat = free[0];
    const moved: Customer =
      c.phase === 'queued'
        ? { ...c, seat, phase: 'arriving', phaseSec: WALK_SEC - QUEUE_WALK_SEC, walkFrom: 'queue' }
        : { ...c, seat, queueSlot: undefined };
    seated = seated.map((x) => (x.id === c.id ? moved : x));
    if (c.phase === 'queued') events.push({ type: 'seated_from_queue', customer: moved });
  }

  // drivers who have walked back to their vehicle: it pulls out
  const goneIds = new Set(seated.filter((c) => c.phase === 'gone').map((c) => c.id));
  const leavingTrucks = diner.trucks.map((t) =>
    goneIds.has(t.id) && t.phase === 'parked' ? { ...t, phase: 'departing' as const, t: 0 } : t,
  );
  return {
    diner: { ...diner, customers: seated.filter((c) => c.phase !== 'gone'), trucks: leavingTrucks, stats },
    events,
  };
}

export type Delivery = { chai?: number; roti?: number[]; dal?: number | null; paratha?: number[]; lassi?: number; omelette?: number | null; curry?: number | null }; // item qualities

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
  const served = { ...emptyOrder(), ...c.served };
  const qualities = [...c.qualities];
  const leftover: Delivery = {};
  let given = 0;

  const one = (dish: 'chai' | 'lassi' | 'dal' | 'omelette' | 'curry', q: number | null | undefined) => {
    if (q === undefined || q === null) return;
    if (need[dish] > 0) {
      served[dish] += 1;
      qualities.push(q);
      given++;
    } else leftover[dish] = q;
  };
  const many = (dish: 'roti' | 'paratha', qs: number[] | undefined) => {
    if (!qs?.length) return;
    const take = Math.min(need[dish], qs.length);
    qs.slice(0, take).forEach((q) => qualities.push(q));
    served[dish] += take;
    given += take;
    if (qs.length > take) leftover[dish] = qs.slice(take);
  };
  one('chai', items.chai);
  one('omelette', items.omelette);
  one('curry', items.curry);
  one('lassi', items.lassi);
  many('roti', items.roti);
  many('paratha', items.paratha);
  one('dal', items.dal);

  if (given === 0) return { diner: d, ok: false, message: `They want ${describeOrder(need)}`, leftover: items };

  const left = fullOrder(Object.fromEntries(DISHES.map((x) => [x, c.order[x] - served[x]])));
  const complete = orderSize(left) === 0;
  const gotGlass = served.chai + served.lassi > c.served.chai + (c.served.lassi ?? 0);
  const onPlate = (o: Order) => o.roti + o.dal + (o.paratha ?? 0) + (o.omelette ?? 0) + (o.curry ?? 0);
  const gotThali = onPlate(served) > onPlate(fullOrder(c.served));
  // a thali that still carries leftovers stays in the player's hands
  const thaliKept =
    (leftover.roti?.length ?? 0) > 0 ||
    (leftover.paratha?.length ?? 0) > 0 ||
    (leftover.dal ?? null) !== null ||
    (leftover.omelette ?? null) !== null ||
    (leftover.curry ?? null) !== null;
  const used = {
    thalis: c.used.thalis + (gotThali && !thaliKept ? 1 : 0),
    glasses: c.used.glasses + (gotGlass ? 1 : 0),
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

/** Charpais nobody sits at and nobody is walking to, with no dirty dishes on them. */
export function freeSeats(d: Diner, seatCount: number): number[] {
  const taken = new Set([
    ...d.customers.filter((c) => c.seat >= 0).map((c) => c.seat),
    ...Object.entries(d.dirty ?? {}).filter(([, v]) => v.thalis + v.glasses > 0).map(([k]) => Number(k)),
    ...(d.wetSeats ?? []),
  ]);
  return Array.from({ length: seatCount }, (_, i) => i).filter((i) => !taken.has(i));
}

/** Picks up every dirty dish on a charpai. */
export function collectDirty(d: Diner, seat: number): { diner: Diner; dishes: Dishes } {
  const pile = (d.dirty ?? {})[seat] ?? noDishes();
  const dirty = { ...(d.dirty ?? {}) };
  const dirtySec = { ...(d.dirtySec ?? {}) };
  delete dirty[seat];
  delete dirtySec[seat];
  return { diner: { ...d, dirty, dirtySec }, dishes: pile };
}

/** Seats with dishes left on them, oldest first. */
export function dirtySeats(d: Diner): number[] {
  return Object.entries(d.dirty ?? {})
    .filter(([, p]) => p.thalis + p.glasses > 0)
    .map(([s]) => Number(s))
    .sort((a, b) => (d.dirtySec?.[b] ?? 0) - (d.dirtySec?.[a] ?? 0));
}

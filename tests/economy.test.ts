import { describe, expect, it } from 'vitest';
import { ITEMS, RAJU, newPantry, overnight, packPrice, placeOrder, stepPantry, burnGas, canUse, consume } from '../src/game/pantry';
import { FLIES_AFTER_SEC, addReview, newReputation, starsFor, stepHygiene, reviewText, START_RATING } from '../src/game/reputation';
import { newChotu, stepChotu, WALK_SEC, SCRUB_SEC } from '../src/game/staff';
import { fullOrder, newDiner, seatCustomer, type Customer } from '../src/game/customers';

describe('pantry and suppliers', () => {
  it('a normal order is paid now and arrives at 6 AM the next day', () => {
    const r = placeOrder(newPantry(), 'atta', false, 1000, 3, 600);
    expect(r.ok).toBe(true);
    expect(r.cost).toBe(ITEMS.atta.price * ITEMS.atta.pack);
    let s = stepPantry(r.pantry, 3, 1200, 1000);
    expect(s.pantry.stock.atta).toBe(ITEMS.atta.start);
    s = stepPantry(s.pantry, 4, 361, 1000);
    expect(s.pantry.stock.atta).toBe(ITEMS.atta.start + ITEMS.atta.pack);
    expect(s.events.some((e) => e.kind === 'delivered')).toBe(true);
  });

  it('express costs half again and comes in two hours', () => {
    const empty = { ...newPantry(), stock: { ...newPantry().stock, gas: 0 } };
    const r = placeOrder(empty, 'gas', true, 5000, 1, 600);
    expect(r.cost).toBe(packPrice('gas', true));
    expect(r.cost).toBe(1425); // a ₹950 cylinder, express
    const p = r.pantry;
    expect(stepPantry(p, 1, 700, 0).pantry.stock.gas).toBe(0);
    expect(stepPantry(p, 1, 721, 0).pantry.stock.gas).toBe(100);
  });

  it('refuses orders you cannot pay for or store', () => {
    expect(placeOrder(newPantry(), 'dal', false, 10, 1, 400).ok).toBe(false);
    expect(placeOrder(newPantry(), 'gas', false, 99999, 1, 400).message).toMatch(/No space/);
  });

  it('Raju brings milk each morning and is paid on the spot', () => {
    const r = stepPantry(newPantry(), 1, RAJU.hour * 60, 1000);
    expect(r.pantry.stock.milk).toBe(ITEMS.milk.start + RAJU.litres);
    expect(r.spent).toBe(RAJU.litres * RAJU.price);
    expect(stepPantry(r.pantry, 1, RAJU.hour * 60 + 30, 1000).events).toHaveLength(0); // once a day
  });

  it('milk and dahi spoil overnight; atta keeps', () => {
    const r = overnight(newPantry());
    expect(r.pantry.stock.milk).toBe(ITEMS.milk.start / 2);
    expect(r.pantry.stock.atta).toBe(ITEMS.atta.start);
    expect(r.lostValue).toBeGreaterThan(0);
  });

  it('uses stock and burns gas', () => {
    let p = newPantry();
    expect(canUse(p, 'lassiBatch').ok).toBe(true);
    p = consume(p, 'lassiBatch');
    expect(p.stock.curd).toBe(1);
    p = burnGas(p, 2, 10);
    expect(p.stock.gas).toBeCloseTo(99.4);
  });
});

const finished = (over: Partial<Customer> = {}): Customer => {
  const d = seatCustomer(newDiner(400), fullOrder({ roti: 2, dal: 1 }), 4)!.customer;
  return { ...d, qualities: [95, 95, 92], patience: 80, maxPatience: 100, mood: 'happy', ...over };
};

describe('reputation', () => {
  it('great food quickly in a clean place earns five stars', () => {
    expect(starsFor(finished(), 100)).toBe(5);
  });

  it('a long wait and a dirty table cost stars', () => {
    expect(starsFor(finished({ patience: 10 }), 100)).toBe(4);
    expect(starsFor(finished(), 40)).toBe(4);
    expect(starsFor(finished(), 10)).toBe(3);
    expect(starsFor(finished({ qualities: [], mood: 'angry' }), 100)).toBe(1);
  });

  it('free dal wins a trucker over', () => {
    expect(starsFor(finished({ qualities: [80, 80, 80] }), 100, true)).toBe(5);
  });

  it('the rating moves slowly toward each review', () => {
    let rep = newReputation();
    expect(rep.rating).toBe(START_RATING);
    for (let i = 0; i < 10; i++) rep = addReview(rep, { day: 1, kind: 'trucker', stars: 5, text: '' });
    expect(rep.rating).toBeGreaterThan(3);
    expect(rep.rating).toBeLessThan(4);
    const vip = addReview(rep, { day: 1, kind: 'vip', stars: 1, text: '' });
    expect(rep.rating - vip.rating).toBeGreaterThan(0.5);
  });

  it('dirty charpais drag hygiene down, faster with flies; a clean dhaba recovers', () => {
    const one = stepHygiene(100, [0], 0, 10);
    const flies = stepHygiene(100, [FLIES_AFTER_SEC + 1], 0, 10);
    expect(one).toBeLessThan(100);
    expect(flies).toBeLessThan(one);
    expect(stepHygiene(50, [], 0, 10)).toBeGreaterThan(50);
  });

  it('review text comes from the content file', () => {
    expect(reviewText('family', 5, 0)).toMatch(/paratha/i);
  });
});

describe('Chotu', () => {
  it('clears a charpai, carries the dishes to the tub and scrubs them', () => {
    let c = newChotu(true);
    let r = stepChotu(c, 0.1, { dirtySeats: [2], sink: { thalis: 0, glasses: 0 } });
    expect(r.chotu.task).toBe('to_seat');
    r = stepChotu(r.chotu, WALK_SEC, { dirtySeats: [2], sink: { thalis: 0, glasses: 0 } });
    expect(r.actions).toEqual([{ kind: 'collect', seat: 2 }]);
    c = { ...r.chotu, carrying: { thalis: 1, glasses: 1 } };
    r = stepChotu(c, WALK_SEC, { dirtySeats: [], sink: { thalis: 0, glasses: 0 } });
    expect(r.actions).toEqual([{ kind: 'drop', dishes: { thalis: 1, glasses: 1 } }]);
    r = stepChotu(r.chotu, SCRUB_SEC, { dirtySeats: [], sink: { thalis: 1, glasses: 1 } });
    expect(r.actions).toEqual([{ kind: 'scrub', what: 'thali' }]);
  });

  it('does nothing until hired', () => {
    expect(stepChotu(newChotu(false), 10, { dirtySeats: [0], sink: { thalis: 3, glasses: 0 } }).actions).toHaveLength(0);
  });
});

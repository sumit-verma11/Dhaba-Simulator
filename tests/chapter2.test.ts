import { describe, expect, it } from 'vitest';
import { CHAPTER_1, CHAPTER_2, applySignals, chapterComplete, currentMission, newDay, rollChapter, startMissions, unlocked } from '../src/game/missions';
import { DEFAULT_RULES, kindWeights, pickKind, pickOrder, seatCustomer, newDiner, stepDiner, fullOrder, bill } from '../src/game/customers';
import { initialKitchen, interact, stepKitchen, promptFor, type KitchenState, type Target } from '../src/game/kitchen';
import { SAVE_VERSION, makeSave, parseSave } from '../src/game/save';
import { signalsFor } from '../src/game/signals';

const CH2_RULES = { menu: ['chai', 'roti', 'dal', 'paratha', 'lassi'] as const, kinds: ['trucker', 'family', 'student'] as const, rating: 3, freeDal: false };
const rules = { ...CH2_RULES, menu: [...CH2_RULES.menu], kinds: [...CH2_RULES.kinds] };

function use(s: KitchenState, ...targets: Target[]): KitchenState {
  return targets.reduce((st, t) => interact(st, t).state, s);
}
function run(s: KitchenState, sec: number): KitchenState {
  let st = s;
  for (let i = 0; i < sec * 10; i++) st = stepKitchen(st, 0.1, 400).state;
  return st;
}
const ch2Kitchen = (cash = 1000) => {
  const k = initialKitchen(cash, 400, 1, { rules });
  return { ...k, diner: { ...k.diner, nextArrivalMin: 1e9 } };
};

describe('chapters', () => {
  it('chapter 1 rolls into chapter 2, which opens the next morning', () => {
    let s = { ...startMissions(), index: CHAPTER_1.missions.length };
    expect(chapterComplete(s)).toBe(true);
    s = rollChapter(s);
    expect(s).toEqual({ chapter: 'chapter2', index: 0, progress: 0, intro: true });
    expect(currentMission(s)).toBeNull();
    expect(unlocked(s).dishes).not.toContain('paratha'); // not until Bauji's call
    expect(applySignals(s, [{ signal: 'ordered' }]).state).toBe(s);
    s = newDay(s);
    expect(currentMission(s)?.id).toBe('stock_up');
    expect(unlocked(s).dishes).toContain('paratha');
    expect(unlocked(s).customers).toContain('family');
  });

  it('the rating mission completes when the rating reaches 3.5', () => {
    const idx = CHAPTER_2.missions.findIndex((m) => m.id === 'three_half');
    let s = { ...startMissions(CHAPTER_2), index: idx };
    s = applySignals(s, [{ signal: 'rating', amount: 3.2 }]).state;
    expect(s.index).toBe(idx);
    const r = applySignals(s, [{ signal: 'rating', amount: 3.51 }]);
    expect(r.completed[0].id).toBe('three_half');
  });

  it("Tasty Tanu's verdict branches the ending", () => {
    const idx = CHAPTER_2.missions.findIndex((m) => m.id === 'tasty_tanu');
    const s = { ...startMissions(CHAPTER_2), index: idx };
    expect(applySignals(s, [{ signal: 'vip_done', amount: 5 }]).completed[0].good).toBe(true);
    expect(applySignals(s, [{ signal: 'vip_done', amount: 2 }]).completed[0].good).toBe(false);
  });
});

describe('customer types', () => {
  it('families need a decent rating and parathas on the menu', () => {
    expect(kindWeights(12 * 60, DEFAULT_RULES).map(([k]) => k)).toEqual(['trucker']);
    expect(kindWeights(12 * 60, { ...rules, rating: 2 }).map(([k]) => k)).not.toContain('family');
    expect(kindWeights(12 * 60, rules).map(([k]) => k)).toContain('family');
    expect(pickKind(0.999, 12 * 60, rules)).toBe('family');
  });

  it('orders only use dishes on the menu', () => {
    for (let r = 0; r < 1; r += 0.05) {
      const o = pickOrder(r, 'trucker');
      expect(o.paratha + o.lassi).toBe(0);
    }
    expect(pickOrder(0, 'family', rules.menu).paratha).toBe(3);
  });

  it('a family arrives by car and shares one charpai', () => {
    const r = seatCustomer(newDiner(400), fullOrder({ paratha: 3, lassi: 2 }), 4, { kind: 'family' })!;
    expect(r.customer.party).toBe(3);
    expect(r.diner.trucks[0].vehicle).toBe('car');
  });

  it('free dal: truckers pay nothing for dal', () => {
    const c = { ...seatCustomer(newDiner(400), fullOrder({ roti: 2, dal: 1 }), 4)!.customer, qualities: [90, 90, 90] };
    expect(bill(c).amount).toBe(46);
    expect(bill(c, true).amount).toBe(16);
  });

  it('the simulation picks varied customers once chapter 2 opens', () => {
    let d = newDiner(300, 11);
    const kinds = new Set<string>();
    for (let m = 300; m < 26 * 60; m += 3) {
      const r = stepDiner(d, 3, m, 4, rules);
      d = { ...r.diner, customers: [], trucks: [] };
      r.events.forEach((e) => e.type === 'arrived' && kinds.add(e.customer.kind));
    }
    expect([...kinds].sort()).toEqual(['family', 'student', 'trucker']);
  });
});

describe('paratha and lassi in the kitchen', () => {
  it('are covered until chapter 2', () => {
    const k = initialKitchen(100);
    expect(interact(k, 'tawa').message).toMatch(/Bauji will teach you parathas/);
    expect(promptFor(k, 'matka')).toMatch(/Chapter 2/);
  });

  it('dough, aloo, belan, tawa, flip, ghee, thali, makkhan: a perfect paratha', () => {
    let s = use(ch2Kitchen(), 'dough', 'aloo');
    expect(s.held?.kind).toBe('stuffed');
    s = use(s, 'belan');
    expect(s.clap?.kind).toBe('paratha');
    s = [0.5, 0.5, 0.5].reduce((st, p) => interact(st, 'belan', { clapPhase: p }).state, s);
    expect(s.held).toEqual({ kind: 'rolled', roll: 1 });
    s = use(s, 'tawa');
    s = run(s, 9);
    s = use(s, 'tawa'); // flip
    s = run(s, 9);
    s = use(s, 'ghee', 'thalis', 'tawa', 'makkhan');
    expect(s.held).toMatchObject({ kind: 'thali', roti: [], dal: null, paratha: [100], butter: true });
    expect(s.pantry.stock.aloo).toBeCloseTo(4.8);
    expect(s.pantry.stock.gas).toBeLessThan(100);
  });

  it('serving perfect parathas sends a signal for each', () => {
    let s = ch2Kitchen();
    const seated = seatCustomer(s.diner, fullOrder({ paratha: 2 }), 4, { kind: 'trucker' })!;
    s = run({ ...s, diner: seated.diner }, 20);
    s = { ...s, held: { kind: 'thali', roti: [], dal: null, paratha: [96, 70], butter: true } };
    const r = interact(s, 'seat0');
    expect(r.signals).toEqual(['perfect_paratha']);
    expect(r.state.diner.customers[0].phase).toBe('eating');
  });

  it('dahi, sugar, churn, pour, malai', () => {
    let s = use(ch2Kitchen(), 'matka', 'sugar', 'matka', 'matka');
    expect(s.clap?.kind).toBe('lassi');
    const strokes = [0.5, 0.5, 0.5].reduce<{ st: KitchenState; signals: string[] }>(
      (acc, p) => {
        const r = interact(acc.st, 'matka', { clapPhase: p });
        return { st: r.state, signals: [...acc.signals, ...(r.signals ?? [])] };
      },
      { st: s, signals: [] },
    );
    s = strokes.st;
    expect(strokes.signals).toContain('churned');
    expect(s.matka.servings).toBe(4);
    s = use(s, 'glasses', 'matka', 'malai');
    expect(s.held).toEqual({ kind: 'lassi', quality: 100, malai: true });
    expect(s.pantry.stock.curd).toBe(1);
  });

  it('signals for the new stations drive sounds and missions', () => {
    const k = ch2Kitchen();
    const a = use(k, 'dough');
    const b = interact(a, 'aloo').state;
    expect(signalsFor(a, b, 'aloo')).toContain('stuffed');
    const c = use(k, 'glasses');
    const m = { ...c, matka: { curd: false, sugar: false, servings: 2, quality: 80 } };
    expect(signalsFor(m, interact(m, 'matka').state, 'matka')).toContain('lassi_poured');
  });

  it('the gas runs out and the flame dies', () => {
    let s = ch2Kitchen();
    s = { ...s, pantry: { ...s.pantry, stock: { ...s.pantry.stock, gas: 0.02 } } };
    s = use(s, 'water', 'patila', 'knob');
    expect(s.pan.flame).toBe(true);
    const r = stepKitchen(s, 1, 400);
    expect(r.state.pan.flame).toBe(false);
    expect(r.events.map((e) => e.signal)).toContain('gas_out');
    expect(interact(r.state, 'knob').message).toMatch(/Gas khatam/);
  });
});

describe('Chotu in the kitchen', () => {
  it('clears dirty charpais and washes them back into stock', () => {
    let s = ch2Kitchen();
    s = { ...s, chotu: { ...s.chotu, hired: true }, dishes: { thalis: 5, glasses: 7, sink: { thalis: 0, glasses: 0 } } };
    s = { ...s, diner: { ...s.diner, dirty: { 1: { thalis: 1, glasses: 1 } } } };
    s = run(s, 20);
    expect(s.diner.dirty[1]).toBeUndefined();
    expect(s.dishes).toEqual({ thalis: 6, glasses: 8, sink: { thalis: 0, glasses: 0 } });
  });
});

describe('reputation in the kitchen', () => {
  it('each departing customer leaves a review and nudges the rating', () => {
    let s = ch2Kitchen();
    const seated = seatCustomer(s.diner, fullOrder({ chai: 1 }), 4)!;
    s = run({ ...s, diner: seated.diner }, 20);
    s = { ...s, held: { kind: 'chai', quality: 100, age: 0 }, dishes: { ...s.dishes, glasses: 7 } };
    s = use(s, 'seat0');
    s = run(s, 20);
    expect(s.rep.reviews).toHaveLength(1);
    expect(s.rep.reviews[0].stars).toBe(5);
    expect(s.rep.rating).toBeGreaterThan(2);
  });

  it('dirty dishes left out lower hygiene', () => {
    let s = ch2Kitchen();
    s = { ...s, diner: { ...s.diner, dirty: { 0: { thalis: 1, glasses: 0 } } } };
    s = run(s, 30);
    expect(s.rep.hygiene).toBeLessThan(90);
  });
});

describe('saves', () => {
  it('keeps the pantry, rating and Chotu', () => {
    const k = ch2Kitchen();
    const save = makeSave(4, 1234, startMissions(CHAPTER_2), { pantry: k.pantry, rep: { ...k.rep, rating: 3.3 }, chotu: true, settings: { freeDal: true } });
    const back = parseSave(JSON.stringify(save))!;
    expect(back.rep.rating).toBe(3.3);
    expect(back.chotu).toBe(true);
    expect(back.settings.freeDal).toBe(true);
    expect(back.pantry.stock.atta).toBe(k.pantry.stock.atta);
  });

  it('upgrades a version 1 save', () => {
    const v1 = { version: 1, day: 3, cash: 900, missions: { chapter: 'chapter1', index: 2, progress: 1 }, savedAt: 'x' };
    const back = parseSave(JSON.stringify(v1))!;
    expect(back.version).toBe(SAVE_VERSION);
    expect(back.pantry.stock.gas).toBe(100);
    expect(back.rep.rating).toBe(2);
    expect(back.chotu).toBe(false);
  });
});

describe('mid-day saves', () => {
  it('keep the time of day, the takings so far and the rating at dawn', () => {
    const stats = { served: 7, angry: 1, earned: 420, tips: 30, spent: 210, wages: 0, spoiled: 0, byKind: { trucker: 7 } };
    const save = makeSave(3, 2500, startMissions(CHAPTER_2), { minute: 14 * 60 + 5, stats, ratingAtDawn: 2.6 });
    const back = parseSave(JSON.stringify(save))!;
    expect(back.minute).toBe(845);
    expect(back.stats?.earned).toBe(420);
    expect(back.ratingAtDawn).toBe(2.6);
  });

  it('ignore a broken minute', () => {
    const save = { ...makeSave(3, 2500, startMissions()), minute: 'noon' };
    expect(parseSave(JSON.stringify(save))!.minute).toBeUndefined();
  });
});

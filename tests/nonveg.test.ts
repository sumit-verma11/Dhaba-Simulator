import { describe, expect, it } from 'vitest';
import { BROWN_RATE, CURRY_SERVINGS, SIMMER_SEC, STIR_EVERY, addChicken, addOnions, bhunaQuality, emptyHandi, serveCurry, stepHandi, stir, type Handi } from '../src/game/curry';
import { OMELETTE_SIDE_RATE, addMasala, crackEgg, emptyBowl, flipOmelette, omeletteQuality, pour, stepAndaTawa, type AndaTawa } from '../src/game/omelette';
import { initialKitchen, interact, stepKitchen, type KitchenState } from '../src/game/kitchen';
import { buy, newEstate } from '../src/game/estate';
import { menuEconomics } from '../src/game/economy';

const cook = (h: Handi, sec: number, stirEvery = 0) => {
  for (let t = 0; t < sec; t += 0.5) {
    h = stepHandi(h, 0.5).handi;
    if (stirEvery && t % stirEvery < 0.5) h = stir(h).handi;
  }
  return h;
};

describe('chicken curry', () => {
  it('a stirred bhuna taken to golden brown makes a great curry; neglected onions catch', () => {
    let h = addOnions(emptyHandi()).handi;
    h = cook(h, 1 / BROWN_RATE, 3);
    expect(h.catches).toBe(0);
    const good = addChicken(h);
    expect(good.ok).toBe(true);
    expect(good.handi.quality).toBeGreaterThan(90);
    const left = cook(addOnions(emptyHandi()).handi, STIR_EVERY * 3 + 1);
    expect(left.catches).toBeGreaterThanOrEqual(3);
    expect(addChicken(left).handi.quality).toBeLessThan(60);
  });

  it('raw onions refuse the chicken; black onions make a bitter curry', () => {
    expect(addChicken(addOnions(emptyHandi()).handi).ok).toBe(false);
    expect(bhunaQuality(1.6, 0)).toBeLessThan(30);
  });

  it('simmers, then serves five plates and empties', () => {
    let h = addChicken(cook(addOnions(emptyHandi()).handi, 13, 3)).handi;
    let ready = false;
    for (let t = 0; t <= SIMMER_SEC + 1; t++) {
      const r = stepHandi(h, 1);
      h = r.handi;
      if (r.event === 'curry_ready') ready = true;
    }
    expect(ready).toBe(true);
    for (let i = 0; i < CURRY_SERVINGS; i++) {
      const r = serveCurry(h)!;
      expect(r.quality).toBeGreaterThan(80);
      h = r.handi;
    }
    expect(h.stage).toBe('empty');
    expect(serveCurry(h)).toBeNull();
  });
});

describe('anda omelette', () => {
  it('two eggs, pyaaz-mirch, whisk, pour, flip at golden: a great omelette', () => {
    let b = crackEgg(crackEgg(emptyBowl()).bowl).bowl;
    expect(crackEgg(b).ok).toBe(false);
    b = addMasala(b).bowl;
    let t: AndaTawa = pour(null, { whisk: 0.9, masala: b.masala }).tawa;
    for (let s = 0; s < 1 / OMELETTE_SIDE_RATE; s += 0.5) t = stepAndaTawa(t, 0.5).tawa;
    t = flipOmelette(t).tawa;
    for (let s = 0; s < 1 / OMELETTE_SIDE_RATE; s += 0.5) t = stepAndaTawa(t, 0.5).tawa;
    expect(omeletteQuality(t!)).toBeGreaterThan(90);
    expect(flipOmelette(t).ok).toBe(false); // only once
  });

  it('runny omelettes cannot be flipped; forgotten ones burn', () => {
    const t0 = pour(null, { whisk: 0.9, masala: true }).tawa;
    expect(flipOmelette(t0).ok).toBe(false);
    let t: AndaTawa = t0;
    for (let s = 0; s < 20; s++) t = stepAndaTawa(t, 1).tawa;
    t = flipOmelette(t).tawa;
    expect(omeletteQuality(t!)).toBeLessThan(55);
  });
});

describe('non-veg in the kitchen', () => {
  const k = (): KitchenState => {
    const base = initialKitchen(5000, 600, 1, {
      rules: { menu: ['chai', 'roti', 'dal', 'omelette', 'curry'], kinds: ['trucker'], rating: 3, freeDal: false },
      season: 'monsoon',
      estate: buy(newEstate(), 'fridge'),
    });
    return { ...base, pantry: { ...base.pantry, stock: { ...base.pantry.stock, eggs: 30, onion: 5, chicken: 2 } } };
  };

  it('makes an omelette from the egg tray to a thali', () => {
    let s = k();
    for (const t of ['egg_tray', 'egg_tray', 'pyaaz', 'bowl'] as const) s = interact(s, t).state;
    expect(s.clap?.kind).toBe('whisk');
    for (let i = 0; i < 3; i++) s = interact(s, 'bowl', { clapPhase: 0.5 }).state;
    expect(s.bowl.whisk).toBeGreaterThan(0.8);
    s = interact(s, 'bowl').state;
    expect(s.held?.kind).toBe('batter');
    s = interact(s, 'anda_tawa').state;
    expect(s.andaTawa).toBeTruthy();
    for (let i = 0; i < 7; i++) s = stepKitchen(s, 1, 600 + i).state;
    s = interact(s, 'anda_tawa').state; // flip
    for (let i = 0; i < 7; i++) s = stepKitchen(s, 1, 610 + i).state;
    s = interact(s, 'thalis').state;
    s = interact(s, 'anda_tawa').state;
    expect(s.held?.kind === 'thali' && s.held.omelette).toBeGreaterThan(80);
    expect(s.pantry.stock.eggs).toBe(28);
  });

  it('cooks a handi of curry and puts a katori on a thali', () => {
    let s = interact(k(), 'handi').state;
    expect(s.handi.stage).toBe('bhuna');
    for (let i = 0; i < 13; i++) {
      s = stepKitchen(s, 1, 600 + i).state;
      if (i % 3 === 0) s = interact(s, 'handi').state;
    }
    s = interact(s, 'chicken').state;
    expect(s.handi.stage).toBe('simmer');
    expect(s.pantry.stock.chicken).toBe(1);
    for (let i = 0; i < 46; i++) s = stepKitchen(s, 1, 620 + i).state;
    expect(s.handi.stage).toBe('ready');
    s = interact(interact(s, 'thalis').state, 'handi').state;
    expect(s.held?.kind === 'thali' && s.held.curry).toBeGreaterThan(80);
  });

  it('without a fridge there is nothing to cook, and before chapter 3 the station is locked', () => {
    const nofridge = { ...k(), estate: newEstate(), pantry: { ...k().pantry, stock: { ...k().pantry.stock, eggs: 0 } } };
    expect(interact(nofridge, 'egg_tray').message).toMatch(/fridge/);
    const early = { ...k(), rules: { ...k().rules, menu: ['chai' as const] } };
    expect(interact(early, 'handi').message).toMatch(/Bauji/);
  });

  it('every dish keeps a 30%+ margin, non-veg included', () => {
    for (const line of menuEconomics()) expect(line.margin, line.dish).toBeGreaterThanOrEqual(30);
  });
});

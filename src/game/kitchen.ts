// Kitchen: what happens when the player uses an object, and how everything
// advances each tick. Pure functions over KitchenState so they can be unit-tested.
import {
  addIngredient,
  emptyPan,
  label,
  panStatus,
  pourCup,
  qualityLabel,
  setFlame,
  stepPan,
  type ChaiPan,
  type Ingredient,
} from './chai';
import {
  CLAPS_NEEDED,
  clapScore,
  emptyTandoor,
  pullRoti,
  rotiState,
  slapRoti,
  stepTandoor,
  TANDOOR_SLOTS,
  type Tandoor,
} from './roti';
import { addTadka, dalStatus, freshDal, serveDal, startBatch, stepDal, type DalPot } from './dal';
import {
  BUTTER_BONUS,
  TAWA_SLOTS,
  brushGhee,
  emptyTawa,
  flipParatha,
  liftParatha,
  placeParatha,
  sideState,
  stepTawa,
  tawaStatus,
  type Tawa,
} from './paratha';
import { MALAI_BONUS, addCurd, addSugar, churn, churnLabel, emptyMatka, matkaStatus, pourLassi, readyToChurn, type Matka } from './lassi';
import { burnGas, canUse, consume, isLow, ITEMS, newPantry, outOfMessage, stepPantry, type Item, type Pantry, type Use } from './pantry';
import { addReview, newReputation, reviewText, starsFor, stepHygiene, type Reputation } from './reputation';
import { carry, newChotu, stepChotu, CHOTU, type Chotu } from './staff';
import { GAME_MIN_PER_REAL_SEC, sunElevation } from './time';
import { newWeather, planFor, powerOn, roadClosed, stepWeather, floodedBays, type Season, type Weather } from './weather';
import { random } from './customers';
import { ESTATE, hammer, hasPower, newEstate, pullStart, refuel, stepEstate, wetSeats, type Estate } from './estate';
import ingredientsData from '../../content/ingredients.json';
import {
  DEFAULT_RULES,
  collectDirty,
  deliver,
  describeOrder,
  dirtySeats,
  noDishes,
  type ArrivalRules,
  type Dish,
  type Dishes,
  newDiner,
  remaining,
  stepDiner,
  type Diner,
  type DinerEvent,
} from './customers';
import type { Signal } from './signals';

export type Held =
  | { kind: 'ingredient'; ing: Ingredient }
  | { kind: 'glass' }
  | { kind: 'chai'; quality: number; age: number } // age: seconds since poured
  | { kind: 'lassi'; quality: number; malai: boolean }
  | { kind: 'dough' }
  | { kind: 'stuffed' } // dough ball filled with aloo
  | { kind: 'rolled'; roll: number } // rolled-out paratha, ready for the tawa
  | { kind: 'thali'; roti: number[]; dal: number | null; paratha?: number[]; butter?: boolean; age?: number } // age: seconds since the first hot food went on
  | { kind: 'dirty'; thalis: number; glasses: number };

export type Seat = `seat${number}`;
export type Target =
  | Ingredient
  | 'knob'
  | 'patila'
  | 'glasses'
  | 'thalis'
  | 'dough'
  | 'tandoor'
  | 'dal_pot'
  | 'tadka'
  | 'sink'
  | 'aloo'
  | 'belan'
  | 'tawa'
  | 'ghee'
  | 'makkhan'
  | 'matka'
  | 'malai'
  | 'generator'
  | Roof
  | Seat;
export type Roof = `roof${number}`;

export type Rhythm = 'roti' | 'paratha' | 'lassi' | 'hammer';

export type KitchenState = {
  held: Held | null;
  pan: ChaiPan;
  tandoor: Tandoor;
  dal: DalPot;
  tawa: Tawa;
  matka: Matka;
  diner: Diner;
  cash: number;
  day: number;
  clap: { scores: number[]; kind?: Rhythm; section?: number } | null; // active rhythm minigame (clap, roll, churn, hammer)
  dishes: { thalis: number; glasses: number; sink: Dishes }; // clean stock, and dirty ones waiting at the sink
  pantry: Pantry;
  rep: Reputation;
  chotu: Chotu;
  rules: ArrivalRules; // menu and customer kinds unlocked by the story, plus settings
  lowWarned: Item[]; // stock warnings already given today
  weather: Weather;
  estate: Estate;
};

export type InteractContext = { clapPhase: number };
export type InteractResult = { state: KitchenState; message?: string; signals?: Signal[] };

export const SEAT_COUNT = 4;
export const COSTS = ingredientsData.costs as Record<string, number>;
export const STOCK = ingredientsData.stock;
export const CHAI_WARM_SEC = 30; // poured chai stays hot this long
export const CHAI_COLD_PENALTY = 40; // most quality a cold chai can lose
export const FOOD_WARM_SEC = 45; // roti, paratha and dal on a thali stay hot this long
export const FOOD_COLD_PENALTY = 35; // most quality cold food can lose
export const THALI_MAX_ROTI = 6;
export const THALI_MAX_PARATHA = 3;
export const PERFECT_PARATHA = 85;
export const INGREDIENT_TARGETS: Ingredient[] = ['water', 'leaves', 'ginger', 'sugar', 'milk'];

/** What carries over from one day to the next. */
export type Carry = { pantry: Pantry; rep: Reputation; chotu: Chotu; rules: ArrivalRules; estate: Estate; season: Season };

export const initialKitchen = (cash: number, startMin = 360, seed = 1, carryOver?: Partial<Carry>, day = 1): KitchenState => ({
  held: null,
  pan: emptyPan(),
  tandoor: emptyTandoor(),
  dal: freshDal(),
  tawa: emptyTawa(),
  matka: emptyMatka(),
  diner: newDiner(startMin, seed),
  cash,
  day,
  clap: null,
  dishes: { thalis: STOCK.thalis, glasses: STOCK.glasses, sink: noDishes() },
  pantry: carryOver?.pantry ?? newPantry(),
  rep: carryOver?.rep ? { ...carryOver.rep, hygiene: 100 } : newReputation(),
  chotu: carryOver?.chotu ? newChotu(carryOver.chotu.hired) : newChotu(),
  rules: carryOver?.rules ?? DEFAULT_RULES,
  lowWarned: [],
  estate: carryOver?.estate ?? newEstate(),
  weather:
    carryOver?.season === 'monsoon'
      ? newWeather('monsoon', planFor(carryOver.estate?.monsoonDay ?? 0, seed + day * 13), seed + day)
      : newWeather('summer'),
});

/** Quality of a glass of chai after it has been sitting for `age` seconds. */
export function servedChaiQuality(quality: number, age: number): number {
  if (age <= CHAI_WARM_SEC) return quality;
  return Math.max(0, quality - Math.min(CHAI_COLD_PENALTY, Math.round(age - CHAI_WARM_SEC)));
}

/** Quality of hot food on a thali that has been waiting `age` seconds. */
export function servedFoodQuality(quality: number, age: number): number {
  if (age <= FOOD_WARM_SEC) return quality;
  return Math.max(0, quality - Math.min(FOOD_COLD_PENALTY, Math.round(age - FOOD_WARM_SEC)));
}

type Thali = Extract<Held, { kind: 'thali' }>;
const thaliHasFood = (t: Thali) => t.roti.length + (t.paratha?.length ?? 0) + (t.dal !== null ? 1 : 0) > 0;
/** Adds food to a thali; the clock starts with the first hot item. */
const onThali = (t: Thali, patch: Partial<Thali>): Thali => ({ ...t, ...patch, age: thaliHasFood(t) ? (t.age ?? 0) : 0 });

/** Takes money out of the galla and records it as today's spending. */
export function spend(s: KitchenState, amount: number): KitchenState {
  if (amount <= 0) return s;
  const stats = { ...s.diner.stats, spent: s.diner.stats.spent + amount };
  return { ...s, cash: s.cash - amount, diner: { ...s.diner, stats } };
}

/** Uses pantry stock; null (with a message) when something has run out. */
function use(s: KitchenState, what: Use): { state: KitchenState } | { state: null; message: string } {
  const r = canUse(s.pantry, what);
  if (!r.ok) return { state: null, message: outOfMessage(r.missing!) };
  return { state: { ...s, pantry: consume(s.pantry, what) } };
}

const isIngredient = (t: Target): t is Ingredient => (INGREDIENT_TARGETS as string[]).includes(t);
export const seatIndex = (t: Target): number | null => (t.startsWith('seat') ? Number(t.slice(4)) : null);
export const onMenu = (s: KitchenState, dish: Dish) => s.rules.menu.includes(dish);
const PARATHA_TARGETS: Target[] = ['aloo', 'belan', 'tawa', 'ghee', 'makkhan'];
const LASSI_TARGETS: Target[] = ['matka', 'malai'];
const LOCKED_MSG = { paratha: 'Bauji will teach you parathas soon', lassi: 'Bauji will teach you lassi soon' };

function strokeWord(kind: Rhythm, score: number): string {
  const verb = kind === 'paratha' ? 'roll' : kind === 'lassi' ? 'churn' : kind === 'hammer' ? 'hit' : 'clap';
  if (score >= 0.8) return `Perfect ${verb}!`;
  if (score >= 0.4) return `Good ${verb}`;
  return 'Missed';
}

/** A rhythm minigame stroke; on the last one, finish whatever was being made. */
function rhythmStroke(s: KitchenState, phase: number): InteractResult {
  const clap = s.clap!;
  const kind = clap.kind ?? 'roti';
  const score = clapScore(phase);
  const scores = [...clap.scores, score];
  if (scores.length < CLAPS_NEEDED) return { state: { ...s, clap: { ...clap, scores } }, message: strokeWord(kind, score) };
  const avg = scores.reduce((a, b) => a + b, 0) / scores.length;
  if (kind === 'paratha') {
    return {
      state: { ...s, clap: null, held: { kind: 'rolled', roll: avg } },
      message: `Rolled out · ${avg >= 0.85 ? 'perfectly round' : avg >= 0.5 ? 'a bit uneven' : 'torn at the edge'}. Onto the tawa`,
      signals: avg >= 0.85 ? ['perfect_roll'] : [],
    };
  }
  if (kind === 'lassi') {
    return { state: { ...s, clap: null, matka: churn(s.matka, avg) }, message: `Churned · ${churnLabel(avg)}`, signals: ['churned'] };
  }
  if (kind === 'hammer') return nailSheet(s, clap.section ?? 1, avg);
  const r = slapRoti(s.tandoor, avg);
  return { state: spend({ ...s, clap: null, held: null, tandoor: r.tandoor }, COSTS.dough), message: r.message };
}

/** A round of three hammer strokes nails one tin sheet down (a bent nail if the strokes were poor). */
function nailSheet(s: KitchenState, section: number, avg: number): InteractResult {
  if (avg < 0.4) return { state: { ...s, clap: null }, message: 'Bent the nail! Try that sheet again', signals: ['nail_bent'] };
  const stock = { ...s.pantry.stock, sheets: Math.max(0, s.pantry.stock.sheets - 1) };
  const r = hammer(s.estate, section);
  const state = { ...s, clap: null, estate: r.estate, pantry: { ...s.pantry, stock } };
  if (r.fixed) return { state, message: 'That section is done! Dry charpai underneath', signals: ['nailed', 'roof_fixed'] };
  const left = ESTATE.roof.hitsPerSection - r.estate.repairs[section];
  return { state, message: `Sheet nailed down. ${left} more for this section`, signals: ['nailed'] };
}

/** Climbing up to a broken roof section: poles go up first, then one sheet per hammer round. */
function roofWork(s: KitchenState, section: number): InteractResult {
  if (s.estate.roof[section] !== 'broken') return { state: s, message: 'This part of the roof is fine' };
  if (s.held) return { state: s, message: 'Put that down before climbing the ladder' };
  let pantry = s.pantry;
  let message = 'Hammer the sheet down! Press when the marker is in the middle';
  if (s.estate.repairs[section] === 0) {
    if (pantry.stock.poles < ESTATE.roof.polesPerSection) return { state: s, message: `Need ${ESTATE.roof.polesPerSection} bamboo poles for this section. Order them on the phone (P)` };
    if (pantry.stock.sheets < 1) return { state: s, message: 'Need tin sheets. Order them on the phone (P)' };
    pantry = { ...pantry, stock: { ...pantry.stock, poles: pantry.stock.poles - ESTATE.roof.polesPerSection } };
    message = 'Poles tied in. Now hammer the first sheet! Press when the marker is in the middle';
  } else if (pantry.stock.sheets < 1) return { state: s, message: 'No tin sheets left. Order more on the phone (P)' };
  return { state: { ...s, pantry, clap: { scores: [], kind: 'hammer', section } }, message, signals: ['ladder'] };
}

/** At the generator: refuel from the cans when it is dry, otherwise pull the cord (or switch it off). */
function generatorWork(s: KitchenState): InteractResult {
  const g = s.estate.generator;
  if (!g.owned) return { state: s, message: 'No generator yet. Buy one on the phone (P, Upgrades)' };
  if (s.held) return { state: s, message: 'Both hands for the pull cord. Put that down' };
  if (!g.running && g.diesel < 1 && s.pantry.stock.diesel > 0) {
    const room = ESTATE.generator.tank - g.diesel;
    const litres = Math.min(room, s.pantry.stock.diesel);
    return {
      state: { ...s, estate: refuel(s.estate, litres), pantry: { ...s.pantry, stock: { ...s.pantry.stock, diesel: Math.round((s.pantry.stock.diesel - litres) * 10) / 10 } } },
      message: `Poured ${Math.round(litres)} L of diesel into the tank`,
      signals: ['refuelled'],
    };
  }
  const r = pullStart(s.estate, s.diner.seed + Math.round(s.estate.generator.diesel * 100) + s.day);
  const state = { ...s, estate: r.estate, diner: { ...s.diner, seed: random(s.diner.seed)[1] } };
  if (r.started) return { state, message: 'Brrrm! The generator is running', signals: ['generator_on'] };
  if (r.reason === 'stopped') return { state, message: 'Generator off. Saving diesel', signals: ['generator_off'] };
  if (r.reason === 'no_diesel') return { state: s, message: 'The tank is dry and no cans left. Order diesel on the phone (P)' };
  return { state, message: 'It coughed. Pull again!', signals: ['generator_cough'] };
}

export function interact(s: KitchenState, target: Target, ctx: InteractContext = { clapPhase: 0.5 }): InteractResult {
  // During a rhythm minigame, every press is a stroke.
  if (s.clap) return rhythmStroke(s, ctx.clapPhase);

  const held = s.held;
  const seat = seatIndex(target);
  if (seat !== null) return serveSeat(s, seat);
  if (target === 'generator') return generatorWork(s);
  if (target.startsWith('roof')) return roofWork(s, Number(target.slice(4)));
  if (PARATHA_TARGETS.includes(target) && !onMenu(s, 'paratha')) return { state: s, message: LOCKED_MSG.paratha };
  if (LASSI_TARGETS.includes(target) && !onMenu(s, 'lassi')) return { state: s, message: LOCKED_MSG.lassi };

  if (isIngredient(target)) {
    if (!held) return { state: { ...s, held: { kind: 'ingredient', ing: target } }, message: `Picked up ${label(target)}` };
    if (held.kind === 'ingredient' && held.ing === target) return { state: { ...s, held: null }, message: 'Put it back' };
    return { state: s, message: 'Your hands are full' };
  }

  switch (target) {
    case 'knob': {
      const on = !s.pan.flame;
      if (on && s.pantry.stock.gas <= 0) return { state: s, message: outOfMessage('gas') };
      return { state: { ...s, pan: setFlame(s.pan, on) }, message: on ? 'Flame on' : 'Flame off' };
    }
    case 'patila': {
      if (held?.kind === 'ingredient') {
        const r = addIngredient(s.pan, held.ing);
        if (!r.ok) return { state: s, message: r.message };
        let next: KitchenState = { ...s, pan: r.pan, held: null };
        if (held.ing === 'milk') {
          const u = use(next, 'chai');
          if (!u.state) return { state: s, message: u.message };
          next = u.state;
        }
        return { state: spend(next, COSTS[held.ing] ?? 0), message: r.message };
      }
      if (held?.kind === 'glass') {
        const r = pourCup(s.pan);
        if (!r) return { state: s, message: 'The chai is not ready yet' };
        return {
          state: { ...s, pan: r.pan, held: { kind: 'chai', quality: r.quality, age: 0 } },
          message: `Poured a glass · ${qualityLabel(r.quality)}`,
        };
      }
      return { state: s, message: panStatus(s.pan) };
    }
    case 'glasses': {
      if (!held) {
        if (s.dishes.glasses === 0) return { state: s, message: 'No clean glasses! Wash some at the sink' };
        return { state: { ...s, held: { kind: 'glass' }, dishes: { ...s.dishes, glasses: s.dishes.glasses - 1 } }, message: 'Picked up a glass' };
      }
      if (held.kind === 'glass') return { state: { ...s, held: null, dishes: { ...s.dishes, glasses: s.dishes.glasses + 1 } }, message: 'Put the glass back' };
      return { state: s, message: 'Your hands are full' };
    }
    case 'thalis': {
      if (!held) {
        if (s.dishes.thalis === 0) return { state: s, message: 'No clean thalis! Wash some at the sink' };
        return { state: { ...s, held: { kind: 'thali', roti: [], dal: null }, dishes: { ...s.dishes, thalis: s.dishes.thalis - 1 } }, message: 'Picked up a thali' };
      }
      if (held.kind === 'thali') {
        const wasted = held.roti.length + (held.paratha?.length ?? 0) + (held.dal !== null ? 1 : 0);
        if (!wasted) return { state: { ...s, held: null, dishes: { ...s.dishes, thalis: s.dishes.thalis + 1 } }, message: 'Put the thali back' };
        const sink = { ...s.dishes.sink, thalis: s.dishes.sink.thalis + 1 };
        return { state: { ...s, held: null, dishes: { ...s.dishes, sink } }, message: 'Food thrown to the dogs. Bauji would not approve' };
      }
      return { state: s, message: 'Your hands are full' };
    }
    case 'sink': {
      if (held?.kind === 'dirty') {
        const sink = { thalis: s.dishes.sink.thalis + held.thalis, glasses: s.dishes.sink.glasses + held.glasses };
        return { state: { ...s, held: null, dishes: { ...s.dishes, sink } }, message: 'Dishes in the washing tub. Click to scrub them' };
      }
      if (held?.kind === 'chai' || held?.kind === 'lassi') {
        const sink = { ...s.dishes.sink, glasses: s.dishes.sink.glasses + 1 };
        return { state: { ...s, held: null, dishes: { ...s.dishes, sink } }, message: 'Poured it away' };
      }
      if (held) return { state: s, message: 'Your hands are full' };
      const { sink } = s.dishes;
      if (sink.thalis > 0) {
        const dishes = { ...s.dishes, thalis: s.dishes.thalis + 1, sink: { ...sink, thalis: sink.thalis - 1 } };
        return { state: { ...s, dishes }, message: `Scrubbed a thali · ${sink.thalis - 1 + sink.glasses} left to wash` };
      }
      if (sink.glasses > 0) {
        const dishes = { ...s.dishes, glasses: s.dishes.glasses + 1, sink: { ...sink, glasses: sink.glasses - 1 } };
        return { state: { ...s, dishes }, message: `Rinsed a glass · ${sink.glasses - 1} left to wash` };
      }
      return { state: s, message: 'Nothing to wash' };
    }
    case 'dough': {
      if (!held) {
        const u = use(s, 'dough');
        if (!u.state) return { state: s, message: u.message };
        return { state: { ...u.state, held: { kind: 'dough' } }, message: 'Picked up a dough ball' };
      }
      if (held.kind === 'dough') return { state: { ...s, held: null, pantry: { ...s.pantry, stock: { ...s.pantry.stock, atta: s.pantry.stock.atta + 0.1 } } }, message: 'Put the dough back' };
      return { state: s, message: 'Your hands are full' };
    }
    case 'tandoor': {
      if (held?.kind === 'dough') {
        if (s.tandoor.rotis.length >= TANDOOR_SLOTS) return { state: s, message: 'The tandoor is full' };
        return { state: { ...s, clap: { scores: [], kind: 'roti' } }, message: 'Clap it flat! Press when the marker is in the middle' };
      }
      if (held?.kind === 'thali') {
        if (held.roti.length >= THALI_MAX_ROTI) return { state: s, message: 'The thali is full' };
        const r = pullRoti(s.tandoor);
        if (!r) return { state: s, message: 'No roti in the tandoor' };
        const note = r.state === 'raw' ? 'Raw!' : r.state === 'cooking' ? 'A bit pale' : r.state === 'burnt' ? 'Burnt!' : 'Perfect roti';
        return {
          state: { ...s, tandoor: r.tandoor, held: onThali(held, { roti: [...held.roti, r.quality] }) },
          message: `${note} · ${held.roti.length + 1} on the thali`,
        };
      }
      if (!held && s.tandoor.rotis.length === 0) return { state: s, message: 'Tandoor is hot. Bring a dough ball' };
      return { state: s, message: tandoorStatus(s.tandoor) };
    }
    case 'dal_pot': {
      if (held?.kind === 'thali') {
        if (held.dal !== null) return { state: s, message: 'There is already dal on this thali' };
        const r = serveDal(s.dal);
        if (!r) return { state: s, message: dalStatus(s.dal) };
        return { state: { ...s, dal: r.pot, held: onThali(held, { dal: r.quality }) }, message: 'A katori of dal on the thali' };
      }
      if (!held) {
        const r = startBatch(s.dal, s.cash);
        if (!r.ok) return { state: s, message: dalStatus(s.dal) };
        const u = use(s, 'dalBatch');
        if (!u.state) return { state: s, message: u.message };
        return { state: spend({ ...u.state, dal: r.pot }, COSTS.dalBatch), message: `New batch of dal on the chulha · ₹${COSTS.dalBatch} masala` };
      }
      return { state: s, message: dalStatus(s.dal) };
    }
    case 'tadka': {
      if (held) return { state: s, message: 'Free your hands for the tadka' };
      const r = addTadka(s.dal);
      return { state: r.ok ? spend({ ...s, dal: r.pot }, COSTS.tadka) : s, message: r.message };
    }
    // --- aloo paratha ---
    case 'aloo': {
      if (held?.kind === 'dough') {
        const u = use(s, 'paratha');
        if (!u.state) return { state: s, message: u.message };
        return { state: { ...u.state, held: { kind: 'stuffed' } }, message: 'Stuffed with spiced aloo. Roll it out on the belan board' };
      }
      return { state: s, message: held ? 'Bring a dough ball to stuff' : 'Spiced aloo filling · bring a dough ball' };
    }
    case 'belan': {
      if (held?.kind === 'stuffed') return { state: { ...s, clap: { scores: [], kind: 'paratha' } }, message: 'Roll it out! Press when the marker is in the middle' };
      if (held?.kind === 'dough') return { state: s, message: 'Stuff it with aloo first' };
      return { state: s, message: 'Belan and board · bring a stuffed dough ball' };
    }
    case 'tawa': {
      if (held?.kind === 'rolled') {
        if (s.pantry.stock.gas <= 0) return { state: s, message: outOfMessage('gas') };
        if (s.tawa.parathas.length >= TAWA_SLOTS) return { state: s, message: 'The tawa is full' };
        const r = placeParatha(s.tawa, held.roll);
        return { state: { ...s, tawa: r.tawa, held: null }, message: r.message };
      }
      if (held?.kind === 'thali') {
        if ((held.paratha?.length ?? 0) >= THALI_MAX_PARATHA) return { state: s, message: 'The thali is full' };
        const r = liftParatha(s.tawa);
        if (!r) return { state: s, message: 'No paratha on the tawa' };
        const p = r.paratha;
        const note =
          sideState(p.up) === 'raw' || sideState(p.down) === 'raw' ? 'Still raw on one side!' : sideState(p.down) === 'burnt' || sideState(p.up) === 'burnt' ? 'Burnt!' : r.quality >= PERFECT_PARATHA ? 'Golden and crisp' : 'Done';
        return {
          state: { ...s, tawa: r.tawa, held: onThali(held, { paratha: [...(held.paratha ?? []), r.quality] }) },
          message: `${note} · ${(held.paratha?.length ?? 0) + 1} paratha on the thali`,
          signals: r.quality >= 60 ? ['paratha_cooked'] : [],
        };
      }
      if (!held) {
        const r = flipParatha(s.tawa);
        return { state: r.ok ? { ...s, tawa: r.tawa } : s, message: r.ok ? r.message : 'Tawa is hot. Bring a rolled paratha' };
      }
      return { state: s, message: tawaStatus(s.tawa) };
    }
    case 'ghee': {
      if (held) return { state: s, message: 'Free your hands for the ghee' };
      const r = brushGhee(s.tawa);
      if (r.count === 0) return { state: s, message: r.message };
      return { state: spend({ ...s, tawa: r.tawa }, COSTS.ghee * r.count), message: r.message };
    }
    case 'makkhan': {
      if (held?.kind === 'thali' && (held.paratha?.length ?? 0) > 0) {
        if (held.butter) return { state: s, message: 'Already has makkhan' };
        const paratha = held.paratha!.map((q) => Math.min(100, q + BUTTER_BONUS));
        return { state: spend({ ...s, held: { ...held, paratha, butter: true } }, COSTS.butter), message: 'A big knob of white makkhan on top' };
      }
      return { state: s, message: 'White makkhan · for parathas on a thali' };
    }
    // --- lassi ---
    case 'matka': {
      if (held?.kind === 'ingredient' && held.ing === 'sugar') {
        const r = addSugar(s.matka);
        return { state: r.ok ? spend({ ...s, matka: r.matka, held: null }, COSTS.sugar) : s, message: r.message };
      }
      if (held?.kind === 'glass') {
        const r = pourLassi(s.matka);
        if (!r) return { state: s, message: matkaStatus(s.matka) };
        return { state: { ...s, matka: r.matka, held: { kind: 'lassi', quality: r.quality, malai: false } }, message: `Poured a lassi · ${qualityLabel(r.quality)}` };
      }
      if (held) return { state: s, message: matkaStatus(s.matka) };
      if (!s.matka.curd && s.matka.servings === 0) {
        const u = use(s, 'lassiBatch');
        if (!u.state) return { state: s, message: u.message };
        const r = addCurd(s.matka);
        return { state: { ...u.state, matka: r.matka }, message: r.message };
      }
      if (readyToChurn(s.matka)) return { state: { ...s, clap: { scores: [], kind: 'lassi' } }, message: 'Churn it! Press when the marker is in the middle' };
      return { state: s, message: matkaStatus(s.matka) };
    }
    case 'malai': {
      if (held?.kind === 'lassi') {
        if (held.malai) return { state: s, message: 'Already has malai' };
        return {
          state: spend({ ...s, held: { ...held, malai: true, quality: Math.min(100, held.quality + MALAI_BONUS) } }, COSTS.malai),
          message: 'A thick spoon of malai on top',
        };
      }
      return { state: s, message: 'Malai · for the top of a lassi' };
    }
  }
  return { state: s };
}

function serveSeat(s: KitchenState, seat: number): InteractResult {
  const held = s.held;
  if (held?.kind === 'chai' || held?.kind === 'lassi') {
    const item = held.kind === 'chai' ? { chai: servedChaiQuality(held.quality, held.age) } : { lassi: held.quality };
    const r = deliver(s.diner, seat, item);
    if (!r.ok) return { state: s, message: r.message };
    return { state: { ...s, diner: r.diner, held: null }, message: r.message };
  }
  if (held?.kind === 'thali') {
    const age = held.age ?? 0;
    const cool = (q: number) => servedFoodQuality(q, age);
    const parathas = (held.paratha ?? []).map(cool);
    if (held.roti.length === 0 && held.dal === null && parathas.length === 0) return { state: s, message: 'The thali is empty' };
    const r = deliver(s.diner, seat, { roti: held.roti.map(cool), dal: held.dal === null ? null : cool(held.dal), paratha: parathas });
    if (!r.ok) return { state: s, message: r.message };
    const leftRoti = r.leftover.roti ?? [];
    const leftDal = r.leftover.dal ?? null;
    const leftParatha = r.leftover.paratha ?? [];
    const keep = leftRoti.length > 0 || leftDal !== null || leftParatha.length > 0;
    const servedParathas = parathas.slice(0, parathas.length - leftParatha.length);
    const perfect = servedParathas.filter((q) => q >= PERFECT_PARATHA).length;
    return {
      state: {
        ...s,
        diner: r.diner,
        // leftovers keep their original quality; cooling is applied again when they are served
        held: keep
          ? {
              kind: 'thali',
              roti: held.roti.slice(held.roti.length - leftRoti.length),
              dal: leftDal === null ? null : held.dal,
              ...(leftParatha.length ? { paratha: (held.paratha ?? []).slice(parathas.length - leftParatha.length), butter: held.butter } : {}),
              age,
            }
          : null,
      },
      message: r.message,
      signals: Array.from({ length: perfect }, () => 'perfect_paratha' as Signal),
    };
  }
  const pile = s.diner.dirty?.[seat];
  if (pile && pile.thalis + pile.glasses > 0) {
    if (held) return { state: s, message: 'Free your hands to clear the dirty dishes' };
    const r = collectDirty(s.diner, seat);
    return {
      state: { ...s, diner: r.diner, held: { kind: 'dirty', ...r.dishes } },
      message: 'Cleared the charpai. Take the dishes to the sink',
    };
  }
  const c = s.diner.customers.find((x) => x.seat === seat);
  if (!c) return { state: s, message: 'Empty charpai' };
  if (c.phase === 'waiting') return { state: s, message: `Wants ${describeOrder(remaining(c))}` };
  return { state: s, message: c.phase === 'eating' ? 'Eating happily' : 'Just passing' };
}

export function tandoorStatus(t: Tandoor): string {
  if (t.rotis.length === 0) return 'Tandoor empty';
  const states = t.rotis.map((r) => rotiState(r.doneness));
  const ready = states.filter((x) => x === 'ready').length;
  const burnt = states.filter((x) => x === 'burnt').length;
  const parts = [`${t.rotis.length} roti`];
  if (ready) parts.push(`${ready} ready`);
  if (burnt) parts.push(`${burnt} burning!`);
  return parts.join(' · ');
}

export type KitchenEvent = { message?: string; signal: Signal; amount?: number };

/** Advances everything in the kitchen and the seating area by dt seconds. */
export function stepKitchen(s: KitchenState, dt: number, minutes: number): { state: KitchenState; events: KitchenEvent[] } {
  const events: KitchenEvent[] = [];
  let state: KitchenState = s;

  // gas: the chai burner and the tawa burner burn the cylinder
  const tawaLit = s.tawa.parathas.length > 0;
  const burners = (s.pan.flame ? 1 : 0) + (tawaLit ? 1 : 0);
  let pantry = burnGas(s.pantry, burners, dt);
  let pan0 = s.pan;
  if (s.pantry.stock.gas > 0 && pantry.stock.gas <= 0) {
    pan0 = setFlame(s.pan, false);
    events.push({ message: 'Gas khatam! The cylinder is empty. Order one on the phone (P)', signal: 'gas_out' });
  }

  const pan = stepPan(pan0, dt);
  if (pan.event === 'boiling') {
    events.push(pan.pan.contents.milk ? { message: 'It is rising! Turn the flame off', signal: 'boiling' } : { signal: 'boiling' });
  }
  if (pan.event === 'spilled') events.push({ message: 'Arre! The chai boiled over', signal: 'spilled' });

  const before = s.tandoor.rotis.map((r) => rotiState(r.doneness));
  const tandoor = stepTandoor(s.tandoor, dt);
  tandoor.rotis.forEach((r, i) => {
    const now = rotiState(r.doneness);
    if (now !== before[i] && now === 'ready') events.push({ message: 'A roti is ready in the tandoor', signal: 'roti_ready' });
    if (now !== before[i] && now === 'burnt') events.push({ message: 'A roti is burning!', signal: 'roti_burnt' });
  });

  const tawa = stepTawa(s.tawa, dt, pantry.stock.gas > 0);
  for (const e of tawa.events) {
    if (e === 'flip_me') events.push({ message: 'The paratha is golden underneath. Flip it!', signal: 'paratha_ready' });
    if (e === 'burning') events.push({ message: 'The paratha is burning!', signal: 'paratha_burnt' });
  }

  let held = s.held;
  if (held?.kind === 'thali' && thaliHasFood(held)) {
    const age = (held.age ?? 0) + dt;
    if ((held.age ?? 0) <= FOOD_WARM_SEC && age > FOOD_WARM_SEC) events.push({ message: 'The food on the thali is going cold!', signal: 'food_cold' });
    held = { ...held, age };
  }
  if (held?.kind === 'chai') {
    const age = held.age + dt;
    if (held.age <= CHAI_WARM_SEC && age > CHAI_WARM_SEC) events.push({ message: 'The chai is getting cold!', signal: 'chai_cold' });
    held = { ...held, age };
  }

  const dal = stepDal(s.dal, dt);
  if (dal.done) events.push({ message: 'Fresh dal is ready. Add the tadka', signal: 'dal_ready' });

  // supplies arriving
  let cash = s.cash;
  let spent = 0;
  const ps = stepPantry(pantry, s.day, minutes, cash);
  pantry = ps.pantry;
  spent += ps.spent;
  for (const e of ps.events) {
    if (e.kind === 'delivered') {
      const names = e.items.map((d) => `${d.qty} ${ITEMS[d.item].unit} ${ITEMS[d.item].name.toLowerCase()}`).join(', ');
      events.push({ message: `Delivery! ${names}`, signal: 'delivered' });
    }
    if (e.kind === 'raju' && e.litres > 0) events.push({ message: `Raju Doodhwala brought ${e.litres} L of fresh milk · ₹${e.cost}`, signal: 'raju' });
  }
  let lowWarned = s.lowWarned;
  for (const item of Object.keys(ITEMS) as Item[]) {
    if (isLow(pantry, item) && !lowWarned.includes(item)) {
      lowWarned = [...lowWarned, item];
      events.push({ message: `Running low on ${ITEMS[item].name.toLowerCase()}. Order more on the phone (P)`, signal: 'low_stock' });
    } else if (!isLow(pantry, item) && lowWarned.includes(item)) {
      lowWarned = lowWarned.filter((x) => x !== item);
    }
  }

  // weather and the estate: rain, wind, lightning, power cuts, floods; the roof, generator and fridge
  const prevMin = minutes - dt * GAME_MIN_PER_REAL_SEC;
  const wx = stepWeather(s.weather, dt, minutes, prevMin);
  const weather = wx.weather;
  const grid = powerOn(weather, minutes);
  for (const e of wx.events) {
    const msg = WEATHER_MESSAGES[e];
    events.push(msg ? { message: msg, signal: e } : { signal: e });
  }
  const power = hasPower(s.estate, grid);
  const dark = sunElevation(minutes) < -0.05 && !power;

  // customers
  const rules = { ...s.rules, rating: s.rep.rating, rain: weather.rain, closed: roadClosed(weather), dark };
  const wet = wetSeats(s.estate, weather);
  const flooded = floodedBays(weather.flood);
  const dinerIn = { ...s.diner, wetSeats: wet, floodedBays: flooded };
  const diner = stepDiner(dinerIn, dt, minutes, SEAT_COUNT, rules);
  let rep = s.rep;
  for (const e of diner.events as DinerEvent[]) {
    if (e.type === 'arrived') events.push({ signal: 'arrived' });
    if (e.type === 'parked') {
      const who = e.truck.vehicle === 'car' ? 'A car pulls in. A family is hungry' : e.truck.vehicle === 'bike' ? 'A bike pulls in. Students!' : 'A truck parks. Hungry driver coming in';
      events.push({ message: who, signal: 'parked' });
    }
    if (e.type === 'departed') events.push({ signal: 'departed' });
    if (e.type === 'pulled_out' && e.waited > 2) events.push({ signal: 'horn_wait' }); // a toot of thanks after a long wait
    if (e.type === 'queued') events.push({ message: 'No free charpai! They are standing and waiting. Clear one fast', signal: 'queued' });
    if (e.type === 'soaked') events.push({ message: 'Rain is pouring through the broken roof onto a charpai! Serve them fast', signal: 'soaked' });
    if (e.type === 'seated_from_queue') events.push({ message: 'A charpai is free. The waiting party sits down', signal: 'seated' });
    if (e.type === 'angry' || e.type === 'paid') {
      const c = e.customer;
      const stars = starsFor(c, rep.hygiene, rules.freeDal);
      const text = reviewText(c.kind, stars, c.id + s.day * 7);
      rep = addReview(rep, { day: s.day, kind: c.kind, stars, text, name: c.name });
      events.push({ signal: 'review', amount: stars });
      events.push({ signal: 'rating', amount: rep.rating });
      if (c.kind === 'vip') events.push({ signal: 'vip_done', amount: stars });
    }
    if (e.type === 'angry') events.push({ message: 'A customer left angry. Too slow!', signal: 'angry' });
    if (e.type === 'paid') {
      cash += e.amount + e.tip;
      events.push({ message: `Paid ₹${e.amount}${e.tip ? ` + ₹${e.tip} tip` : ''}`, signal: 'paid', amount: e.amount + e.tip });
      if (e.customer.kind === 'family') events.push({ signal: 'family_served' });
      if (weather.rain > 0.3) events.push({ signal: 'served_in_rain' });
      if (e.customer.walkIn) events.push({ signal: 'stranded_served' });
      if (!grid && power) events.push({ signal: 'served_on_generator' });
      if (e.customer.kind === 'student') events.push({ signal: 'student_served' });
    }
  }
  let dinerState = diner.diner;
  let dishes = s.dishes;

  // Chotu clears and washes
  let chotu = s.chotu;
  if (chotu.hired) {
    const r = stepChotu(chotu, dt, { dirtySeats: dirtySeats(dinerState), sink: dishes.sink });
    chotu = r.chotu;
    for (const a of r.actions) {
      if (a.kind === 'collect') {
        const c = collectDirty(dinerState, a.seat);
        dinerState = c.diner;
        chotu = carry(chotu, c.dishes);
        const n = (s.diner.stats.served + a.seat) % CHOTU.lines.length;
        if ((s.diner.stats.served + a.seat) % 3 === 0) events.push({ message: CHOTU.lines[n], signal: 'chotu' });
      }
      if (a.kind === 'drop') dishes = { ...dishes, sink: { thalis: dishes.sink.thalis + a.dishes.thalis, glasses: dishes.sink.glasses + a.dishes.glasses } };
      if (a.kind === 'scrub') {
        dishes =
          a.what === 'thali'
            ? { ...dishes, thalis: dishes.thalis + 1, sink: { ...dishes.sink, thalis: dishes.sink.thalis - 1 } }
            : { ...dishes, glasses: dishes.glasses + 1, sink: { ...dishes.sink, glasses: dishes.sink.glasses - 1 } };
      }
    }
  }

  // the estate: the storm, the generator's diesel, the fridge, and floods scored as they pass
  const servedNow = diner.events.filter((e) => e.type === 'paid').length;
  const est = stepEstate(s.estate, weather, minutes - prevMin, grid, servedNow);
  const estate = est.estate;
  for (const e of est.events) {
    const msg = ESTATE_MESSAGES[e];
    events.push(e === 'flood_survived' ? { message: msg, signal: e, amount: estate.floods } : { message: msg, signal: e });
  }
  if (s.estate.floods !== estate.floods) events.push({ signal: 'floods', amount: estate.floods });

  // hygiene: dirty charpais and an overflowing tub (brick walls keep the dust and mud out)
  const piles = dirtySeats(dinerState).map((seat) => dinerState.dirtySec?.[seat] ?? 0);
  const h0 = rep.hygiene;
  const h1 = stepHygiene(rep.hygiene, piles, dishes.sink.thalis + dishes.sink.glasses, dt);
  rep = { ...rep, hygiene: h1 < h0 && estate.walls === 'brick' ? h0 - (h0 - h1) * ESTATE.walls.hygieneDecay : h1 };

  if (spent > 0) {
    cash -= spent;
    dinerState = { ...dinerState, stats: { ...dinerState.stats, spent: dinerState.stats.spent + spent } };
  }

  state = {
    ...s,
    held,
    pan: pan.pan,
    tandoor,
    tawa: tawa.tawa,
    dal: dal.pot,
    diner: dinerState,
    cash,
    pantry,
    rep,
    chotu,
    dishes,
    lowWarned,
    weather,
    estate,
  };
  return { state, events };
}

const WEATHER_MESSAGES: Partial<Record<string, string>> = {
  rain_start: 'It has started to rain',
  downpour: 'A downpour! Bikes and families will stay away; truckers will shelter here',
  power_cut: 'Bijli gayi! Power cut',
  power_back: 'The power is back',
  flood_rising: 'Water is rising in the parking lot',
  road_closed: 'The highway is flooded and closed. Stranded drivers are walking in',
  road_open: 'The water is going down. The highway is open again',
};
const ESTATE_MESSAGES: Record<string, string> = {
  roof_collapsed: 'CRASH! The wind has torn the roof off the seating',
  diesel_out: 'The generator spluttered out. No diesel left',
  flood_survived: 'The flood has passed, and the dhaba stayed open through it',
  flood_lost: 'The flood has passed, but nobody was fed through it',
};

/** The hint shown under the crosshair when looking at a target. */
export function promptFor(s: KitchenState, target: Target): string {
  if (s.clap) return 'Click when the marker is in the middle';
  const held = s.held;
  const seat = seatIndex(target);
  if (seat !== null) {
    const pile = s.diner.dirty?.[seat];
    if (pile && pile.thalis + pile.glasses > 0) return held ? 'Dirty dishes · free your hands' : `Click: clear ${describeDishes(pile)}`;
    const c = s.diner.customers.find((x) => x.seat === seat);
    if (!c) {
      const queued = s.diner.customers.filter((x) => x.phase === 'queued').length;
      return queued ? `Empty charpai · ${queued} waiting to sit` : 'Empty charpai';
    }
    const who = c.name ?? { trucker: 'Trucker', family: 'Family', student: 'Students', vip: 'Guest' }[c.kind];
    if (c.phase !== 'waiting') return c.phase === 'eating' ? `${who} · eating` : who;
    const want = describeOrder(remaining(c));
    if (held?.kind === 'chai' || held?.kind === 'thali' || held?.kind === 'lassi') return `Click: serve · ${who} wants ${want}`;
    return `${who} wants ${want}`;
  }
  if (PARATHA_TARGETS.includes(target) && !onMenu(s, 'paratha')) return 'Covered · unlocks in Chapter 2';
  if (LASSI_TARGETS.includes(target) && !onMenu(s, 'lassi')) return 'Covered · unlocks in Chapter 2';
  if (isIngredient(target)) {
    const name = label(target);
    if (!held) return target === 'milk' ? `Click: pick up ${name} · ${s.pantry.stock.milk} L in stock` : `Click: pick up ${name}`;
    if (held.kind === 'ingredient' && held.ing === target) return `Click: put back ${name}`;
    return name;
  }
  switch (target) {
    case 'knob':
      if (s.pantry.stock.gas <= 0) return 'Gas cylinder empty';
      return s.pan.flame ? 'Click: turn flame off' : `Click: turn flame on · gas ${Math.round(s.pantry.stock.gas)}%`;
    case 'patila':
      if (held?.kind === 'ingredient') return `Click: add ${label(held.ing)}`;
      if (held?.kind === 'glass') return `Click: pour chai · ${panStatus(s.pan)}`;
      return panStatus(s.pan);
    case 'glasses':
      if (held?.kind === 'glass') return 'Click: put glass back';
      return !held ? `Click: take a glass · ${s.dishes.glasses} clean` : `Glasses · ${s.dishes.glasses} clean`;
    case 'thalis':
      if (held?.kind === 'thali') return 'Click: put thali back';
      return !held ? `Click: take a thali · ${s.dishes.thalis} clean` : `Thalis · ${s.dishes.thalis} clean`;
    case 'sink': {
      if (held?.kind === 'dirty') return 'Click: put the dishes in the tub';
      if (held?.kind === 'chai' || held?.kind === 'lassi') return 'Click: pour it away';
      const waiting = s.dishes.sink.thalis + s.dishes.sink.glasses;
      if (held) return waiting ? `Washing tub · ${waiting} dirty` : 'Washing tub';
      return waiting ? `Click: scrub · ${waiting} dirty` : 'Washing tub · empty';
    }
    case 'dough':
      return !held ? `Click: take a dough ball · ${s.pantry.stock.atta} kg atta` : held.kind === 'dough' ? 'Click: put dough back' : 'Atta dough';
    case 'tandoor':
      if (held?.kind === 'dough') return 'Click: clap and slap the roti in';
      if (held?.kind === 'thali') return `Click: pull a roti · ${tandoorStatus(s.tandoor)}`;
      return tandoorStatus(s.tandoor);
    case 'dal_pot':
      if (held?.kind === 'thali') return `Click: add dal · ${dalStatus(s.dal)}`;
      if (!held && s.dal.servings === 0 && s.dal.cookingSec === 0) return `Click: cook a new batch · 1 kg dal (${s.pantry.stock.dal} kg left)`;
      return dalStatus(s.dal);
    case 'tadka':
      return s.dal.tadka ? 'Tadka done' : 'Click: tadka of ghee and jeera';
    case 'aloo':
      return held?.kind === 'dough' ? `Click: stuff with aloo · ${s.pantry.stock.aloo} kg left` : 'Aloo filling · bring a dough ball';
    case 'belan':
      return held?.kind === 'stuffed' ? 'Click: roll it out' : 'Belan board · bring a stuffed dough ball';
    case 'tawa':
      if (held?.kind === 'rolled') return 'Click: onto the tawa';
      if (held?.kind === 'thali') return `Click: lift a paratha · ${tawaStatus(s.tawa)}`;
      if (!held && s.tawa.parathas.length) return `Click: flip · ${tawaStatus(s.tawa)}`;
      return tawaStatus(s.tawa);
    case 'ghee':
      return held ? 'Desi ghee' : 'Click: brush ghee on flipped parathas';
    case 'makkhan':
      return held?.kind === 'thali' && held.paratha?.length ? 'Click: makkhan on top' : 'White makkhan';
    case 'matka':
      if (held?.kind === 'glass') return `Click: pour lassi · ${matkaStatus(s.matka)}`;
      if (held?.kind === 'ingredient' && held.ing === 'sugar') return 'Click: add sugar';
      if (!held && !s.matka.curd && s.matka.servings === 0) return `Click: dahi into the matka · ${s.pantry.stock.curd} kg left`;
      if (!held && readyToChurn(s.matka)) return `Click: churn · ${matkaStatus(s.matka)}`;
      return matkaStatus(s.matka);
    case 'malai':
      return held?.kind === 'lassi' ? 'Click: malai on top' : 'Malai';
  }
  return '';
}

export function heldLabel(held: Held | null): string {
  if (!held) return '';
  switch (held.kind) {
    case 'ingredient':
      return `Holding: ${label(held.ing)}`;
    case 'glass':
      return 'Holding: empty glass';
    case 'chai': {
      const q = servedChaiQuality(held.quality, held.age);
      return `Holding: chai (${qualityLabel(q)}${held.age > CHAI_WARM_SEC ? ', getting cold' : ''})`;
    }
    case 'lassi':
      return `Holding: lassi (${qualityLabel(held.quality)}${held.malai ? ', with malai' : ''})`;
    case 'dirty':
      return `Holding: dirty ${describeDishes(held)}`;
    case 'dough':
      return 'Holding: dough ball';
    case 'stuffed':
      return 'Holding: aloo-stuffed dough';
    case 'rolled':
      return 'Holding: rolled paratha';
    case 'thali': {
      const parts = [];
      if (held.roti.length) parts.push(`${held.roti.length} roti`);
      if (held.paratha?.length) parts.push(`${held.paratha.length} paratha${held.butter ? ' with makkhan' : ''}`);
      if (held.dal !== null) parts.push('dal');
      const cold = (held.age ?? 0) > FOOD_WARM_SEC && thaliHasFood(held) ? ', going cold' : '';
      return `Holding: thali${parts.length ? ` (${parts.join(', ')}${cold})` : ' (empty)'}`;
    }
  }
}

export function describeDishes(d: Dishes): string {
  const parts = [];
  if (d.thalis) parts.push(`${d.thalis} thali${d.thalis > 1 ? 's' : ''}`);
  if (d.glasses) parts.push(`${d.glasses} glass${d.glasses > 1 ? 'es' : ''}`);
  return parts.join(', ') || 'dishes';
}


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
  deliver,
  describeOrder,
  newDiner,
  remaining,
  stepDiner,
  type Diner,
  type DinerEvent,
} from './customers';

export type Held =
  | { kind: 'ingredient'; ing: Ingredient }
  | { kind: 'glass' }
  | { kind: 'chai'; quality: number }
  | { kind: 'dough' }
  | { kind: 'thali'; roti: number[]; dal: number | null };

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
  | Seat;

export type KitchenState = {
  held: Held | null;
  pan: ChaiPan;
  tandoor: Tandoor;
  dal: DalPot;
  diner: Diner;
  cash: number;
  clap: { scores: number[] } | null; // active roti-clapping minigame
};

export type InteractContext = { clapPhase: number };
export type InteractResult = { state: KitchenState; message?: string };

export const SEAT_COUNT = 4;
export const THALI_MAX_ROTI = 6;
export const INGREDIENT_TARGETS: Ingredient[] = ['water', 'leaves', 'ginger', 'sugar', 'milk'];

export const initialKitchen = (cash: number, startMin = 360, seed = 1): KitchenState => ({
  held: null,
  pan: emptyPan(),
  tandoor: emptyTandoor(),
  dal: freshDal(),
  diner: newDiner(startMin, seed),
  cash,
  clap: null,
});

const isIngredient = (t: Target): t is Ingredient => (INGREDIENT_TARGETS as string[]).includes(t);
export const seatIndex = (t: Target): number | null => (t.startsWith('seat') ? Number(t.slice(4)) : null);

function clapWord(score: number): string {
  if (score >= 0.8) return 'Perfect clap!';
  if (score >= 0.4) return 'Good clap';
  return 'Missed';
}

export function interact(s: KitchenState, target: Target, ctx: InteractContext = { clapPhase: 0.5 }): InteractResult {
  // While clapping dough, every press is a clap.
  if (s.clap) {
    const score = clapScore(ctx.clapPhase);
    const scores = [...s.clap.scores, score];
    if (scores.length < CLAPS_NEEDED) return { state: { ...s, clap: { scores } }, message: clapWord(score) };
    const flat = scores.reduce((a, b) => a + b, 0) / scores.length;
    const r = slapRoti(s.tandoor, flat);
    return { state: { ...s, clap: null, held: null, tandoor: r.tandoor }, message: r.message };
  }

  const held = s.held;
  const seat = seatIndex(target);
  if (seat !== null) return serveSeat(s, seat);

  if (isIngredient(target)) {
    if (!held) return { state: { ...s, held: { kind: 'ingredient', ing: target } }, message: `Picked up ${label(target)}` };
    if (held.kind === 'ingredient' && held.ing === target) return { state: { ...s, held: null }, message: 'Put it back' };
    return { state: s, message: 'Your hands are full' };
  }

  switch (target) {
    case 'knob': {
      const on = !s.pan.flame;
      return { state: { ...s, pan: setFlame(s.pan, on) }, message: on ? 'Flame on' : 'Flame off' };
    }
    case 'patila': {
      if (held?.kind === 'ingredient') {
        const r = addIngredient(s.pan, held.ing);
        return { state: r.ok ? { ...s, pan: r.pan, held: null } : s, message: r.message };
      }
      if (held?.kind === 'glass') {
        const r = pourCup(s.pan);
        if (!r) return { state: s, message: 'The chai is not ready yet' };
        return {
          state: { ...s, pan: r.pan, held: { kind: 'chai', quality: r.quality } },
          message: `Poured a glass · ${qualityLabel(r.quality)}`,
        };
      }
      return { state: s, message: panStatus(s.pan) };
    }
    case 'glasses': {
      if (!held) return { state: { ...s, held: { kind: 'glass' } }, message: 'Picked up a glass' };
      if (held.kind === 'glass') return { state: { ...s, held: null }, message: 'Put the glass back' };
      return { state: s, message: 'Your hands are full' };
    }
    case 'thalis': {
      if (!held) return { state: { ...s, held: { kind: 'thali', roti: [], dal: null } }, message: 'Picked up a thali' };
      if (held.kind === 'thali') {
        const wasted = held.roti.length + (held.dal !== null ? 1 : 0);
        return { state: { ...s, held: null }, message: wasted ? 'Food thrown to the dogs. Bauji would not approve' : 'Put the thali back' };
      }
      return { state: s, message: 'Your hands are full' };
    }
    case 'dough': {
      if (!held) return { state: { ...s, held: { kind: 'dough' } }, message: 'Picked up a dough ball' };
      if (held.kind === 'dough') return { state: { ...s, held: null }, message: 'Put the dough back' };
      return { state: s, message: 'Your hands are full' };
    }
    case 'tandoor': {
      if (held?.kind === 'dough') {
        if (s.tandoor.rotis.length >= TANDOOR_SLOTS) return { state: s, message: 'The tandoor is full' };
        return { state: { ...s, clap: { scores: [] } }, message: 'Clap it flat! Press when the marker is in the middle' };
      }
      if (held?.kind === 'thali') {
        if (held.roti.length >= THALI_MAX_ROTI) return { state: s, message: 'The thali is full' };
        const r = pullRoti(s.tandoor);
        if (!r) return { state: s, message: 'No roti in the tandoor' };
        const note = r.state === 'raw' ? 'Raw!' : r.state === 'cooking' ? 'A bit pale' : r.state === 'burnt' ? 'Burnt!' : 'Perfect roti';
        return {
          state: { ...s, tandoor: r.tandoor, held: { ...held, roti: [...held.roti, r.quality] } },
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
        return { state: { ...s, dal: r.pot, held: { ...held, dal: r.quality } }, message: 'A katori of dal on the thali' };
      }
      if (!held) {
        const r = startBatch(s.dal, s.cash);
        if (r.ok) return { state: { ...s, dal: r.pot, cash: s.cash - r.cost }, message: r.message };
        return { state: s, message: dalStatus(s.dal) };
      }
      return { state: s, message: dalStatus(s.dal) };
    }
    case 'tadka': {
      if (held) return { state: s, message: 'Free your hands for the tadka' };
      const r = addTadka(s.dal);
      return { state: r.ok ? { ...s, dal: r.pot } : s, message: r.message };
    }
  }
  return { state: s };
}

function serveSeat(s: KitchenState, seat: number): InteractResult {
  const held = s.held;
  if (held?.kind === 'chai') {
    const r = deliver(s.diner, seat, { chai: held.quality });
    if (!r.ok) return { state: s, message: r.message };
    return { state: { ...s, diner: r.diner, held: null }, message: r.message };
  }
  if (held?.kind === 'thali') {
    if (held.roti.length === 0 && held.dal === null) return { state: s, message: 'The thali is empty' };
    const r = deliver(s.diner, seat, { roti: held.roti, dal: held.dal });
    if (!r.ok) return { state: s, message: r.message };
    const leftRoti = r.leftover.roti ?? [];
    const leftDal = r.leftover.dal ?? null;
    const keep = leftRoti.length > 0 || leftDal !== null;
    return {
      state: { ...s, diner: r.diner, held: keep ? { kind: 'thali', roti: leftRoti, dal: leftDal } : null },
      message: r.message,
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

export type KitchenEvent = { message?: string; signal: import('./signals').Signal; amount?: number };

/** Advances everything in the kitchen and the seating area by dt seconds. */
export function stepKitchen(s: KitchenState, dt: number, minutes: number): { state: KitchenState; events: KitchenEvent[] } {
  const events: KitchenEvent[] = [];
  const pan = stepPan(s.pan, dt);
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

  const dal = stepDal(s.dal, dt);
  if (dal.done) events.push({ message: 'Fresh dal is ready. Add the tadka', signal: 'dal_ready' });

  const diner = stepDiner(s.diner, dt, minutes, SEAT_COUNT);
  let cash = s.cash;
  for (const e of diner.events as DinerEvent[]) {
    if (e.type === 'arrived') events.push({ signal: 'arrived' });
    if (e.type === 'parked') events.push({ message: 'A truck parks. Hungry driver coming in', signal: 'parked' });
    if (e.type === 'departed') events.push({ signal: 'departed' });
    if (e.type === 'angry') events.push({ message: 'A customer left angry. Too slow!', signal: 'angry' });
    if (e.type === 'paid') {
      cash += e.amount + e.tip;
      events.push({ message: `Paid ₹${e.amount}${e.tip ? ` + ₹${e.tip} tip` : ''}`, signal: 'paid', amount: e.amount + e.tip });
    }
  }
  return { state: { ...s, pan: pan.pan, tandoor, dal: dal.pot, diner: diner.diner, cash }, events };
}

/** The hint shown under the crosshair when looking at a target. */
export function promptFor(s: KitchenState, target: Target): string {
  if (s.clap) return 'Click when the marker is in the middle';
  const held = s.held;
  const seat = seatIndex(target);
  if (seat !== null) {
    const c = s.diner.customers.find((x) => x.seat === seat);
    if (!c) return 'Empty charpai';
    if (c.phase !== 'waiting') return c.phase === 'eating' ? 'Eating' : 'Trucker';
    const want = describeOrder(remaining(c));
    if (held?.kind === 'chai' || held?.kind === 'thali') return `Click: serve · wants ${want}`;
    return `Wants ${want}`;
  }
  if (isIngredient(target)) {
    const name = label(target);
    if (!held) return `Click: pick up ${name}`;
    if (held.kind === 'ingredient' && held.ing === target) return `Click: put back ${name}`;
    return name;
  }
  switch (target) {
    case 'knob':
      return s.pan.flame ? 'Click: turn flame off' : 'Click: turn flame on';
    case 'patila':
      if (held?.kind === 'ingredient') return `Click: add ${label(held.ing)}`;
      if (held?.kind === 'glass') return `Click: pour chai · ${panStatus(s.pan)}`;
      return panStatus(s.pan);
    case 'glasses':
      return !held ? 'Click: take a glass' : held.kind === 'glass' ? 'Click: put glass back' : 'Glasses';
    case 'thalis':
      return !held ? 'Click: take a thali' : held.kind === 'thali' ? 'Click: put thali back' : 'Thalis';
    case 'dough':
      return !held ? 'Click: take a dough ball' : held.kind === 'dough' ? 'Click: put dough back' : 'Atta dough';
    case 'tandoor':
      if (held?.kind === 'dough') return 'Click: clap and slap the roti in';
      if (held?.kind === 'thali') return `Click: pull a roti · ${tandoorStatus(s.tandoor)}`;
      return tandoorStatus(s.tandoor);
    case 'dal_pot':
      if (held?.kind === 'thali') return `Click: add dal · ${dalStatus(s.dal)}`;
      if (!held && s.dal.servings === 0 && s.dal.cookingSec === 0) return 'Click: cook a new batch (₹80)';
      return dalStatus(s.dal);
    case 'tadka':
      return s.dal.tadka ? 'Tadka done' : 'Click: tadka of ghee and jeera';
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
    case 'chai':
      return `Holding: chai (${qualityLabel(held.quality)})`;
    case 'dough':
      return 'Holding: dough ball';
    case 'thali': {
      const parts = [];
      if (held.roti.length) parts.push(`${held.roti.length} roti`);
      if (held.dal !== null) parts.push('dal');
      return `Holding: thali${parts.length ? ` (${parts.join(', ')})` : ' (empty)'}`;
    }
  }
}

// Staff. Chotu, the first hire, clears dirty dishes off the charpais, carries them
// to the washing tub and scrubs them, so the player can stay at the stoves.
// A small state machine; the scene reads `task` and `t` to place and animate him.
import staffData from '../../content/staff.json';
import type { Dishes } from './customers';

export type ChotuTask = 'idle' | 'to_seat' | 'to_sink' | 'washing';
export type Chotu = { hired: boolean; task: ChotuTask; t: number; seat: number | null; carrying: Dishes; from: 'home' | 'sink' | number };

export const CHOTU = staffData.chotu;
export const WALK_SEC = CHOTU.walkSec;
export const SCRUB_SEC = CHOTU.scrubSec;

export const newChotu = (hired = false): Chotu => ({ hired, task: 'idle', t: 0, seat: null, carrying: { thalis: 0, glasses: 0 }, from: 'home' });

/** What Chotu's world looks like to him this tick. */
export type ChotuView = { dirtySeats: number[]; sink: Dishes };

export type ChotuAction =
  | { kind: 'collect'; seat: number } // pick up the pile on this charpai
  | { kind: 'drop'; dishes: Dishes } // into the tub
  | { kind: 'scrub'; what: 'thali' | 'glass' }; // one dish clean

/** Advances Chotu; returns the actions the kitchen must apply. */
export function stepChotu(c: Chotu, dt: number, view: ChotuView): { chotu: Chotu; actions: ChotuAction[] } {
  if (!c.hired) return { chotu: c, actions: [] };
  const t = c.t + dt;
  const actions: ChotuAction[] = [];
  switch (c.task) {
    case 'idle': {
      const seat = view.dirtySeats[0];
      if (seat !== undefined) return { chotu: { ...c, task: 'to_seat', t: 0, seat }, actions };
      if (view.sink.thalis + view.sink.glasses > 0) {
        if (c.from === 'sink') return { chotu: { ...c, task: 'washing', t: 0 }, actions };
        return { chotu: { ...c, task: 'to_sink', t: 0 }, actions };
      }
      return { chotu: { ...c, t }, actions };
    }
    case 'to_seat': {
      if (t < WALK_SEC) return { chotu: { ...c, t }, actions };
      if (c.seat !== null && view.dirtySeats.includes(c.seat)) {
        actions.push({ kind: 'collect', seat: c.seat });
        return { chotu: { ...c, task: 'to_sink', t: 0, from: c.seat }, actions };
      }
      // someone else cleared it first
      return { chotu: { ...c, task: 'idle', t: 0, from: c.seat ?? 'home', seat: null }, actions };
    }
    case 'to_sink': {
      if (t < WALK_SEC) return { chotu: { ...c, t }, actions };
      if (c.carrying.thalis + c.carrying.glasses > 0) actions.push({ kind: 'drop', dishes: c.carrying });
      return { chotu: { ...c, task: 'washing', t: 0, seat: null, from: 'sink', carrying: { thalis: 0, glasses: 0 } }, actions };
    }
    case 'washing': {
      if (view.dirtySeats.length > 0) return { chotu: { ...c, task: 'idle', t: 0 }, actions }; // a charpai comes first
      if (view.sink.thalis + view.sink.glasses === 0) return { chotu: { ...c, task: 'idle', t: 0 }, actions };
      if (t < SCRUB_SEC) return { chotu: { ...c, t }, actions };
      actions.push({ kind: 'scrub', what: view.sink.thalis > 0 ? 'thali' : 'glass' });
      return { chotu: { ...c, t: 0 }, actions };
    }
  }
}

/** Called by the kitchen after a 'collect' action: Chotu now carries those dishes. */
export const carry = (c: Chotu, dishes: Dishes): Chotu => ({ ...c, carrying: dishes });

export function chotuStatus(c: Chotu): string {
  if (!c.hired) return '';
  switch (c.task) {
    case 'idle':
      return 'Chotu is waiting for work';
    case 'to_seat':
      return 'Chotu is clearing a charpai';
    case 'to_sink':
      return 'Chotu is carrying dishes to the tub';
    case 'washing':
      return 'Chotu is scrubbing dishes';
  }
}

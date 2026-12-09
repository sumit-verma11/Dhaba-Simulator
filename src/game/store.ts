import { create } from 'zustand';
import { seatCustomer, emptyStats, type DayStats, type Order } from './customers';
import { freshDal } from './dal';
import { SEAT_COUNT, initialKitchen, interact, stepKitchen, type KitchenState, type Target } from './kitchen';
import { clapPhase } from './roti';
import { DAY_START_MIN, advanceMinutes, isDayOver } from './time';

export type Toast = { id: number; text: string };
export type DayReport = { day: number; stats: DayStats; cash: number };

export type GameState = {
  day: number;
  minutes: number; // game minutes since midnight of the current day
  playing: boolean; // pointer locked, game running
  kitchen: KitchenState;
  focus: Target | null; // what the crosshair is on
  toast: Toast | null;
  clapStart: number; // performance.now() when the clap minigame started
  report: DayReport | null; // shown after a day ends
  tick: (realDeltaSec: number) => void;
  setPlaying: (playing: boolean) => void;
  setFocus: (focus: Target | null) => void;
  use: (target: Target, clapPhaseOverride?: number) => void;
  say: (text: string) => void;
  startNextDay: () => void;
  spawnCustomer: (order: Order) => void; // test helper
};

export const STARTING_CASH = 2000;

// Dev/test helper: ?hour=18.5 starts the game at 6:30 PM.
function initialMinutes(): number {
  const hour = Number(new URLSearchParams(globalThis.location?.search ?? '').get('hour'));
  return Number.isFinite(hour) && hour > 0 ? hour * 60 : DAY_START_MIN + 60; // default 6 AM
}

const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());
export const currentClapPhase = (start: number) => clapPhase((now() - start) / 1000);

let toastId = 0;

export const useGame = create<GameState>((set, get) => ({
  day: 1,
  minutes: initialMinutes(),
  playing: false,
  kitchen: initialKitchen(STARTING_CASH, initialMinutes()),
  focus: null,
  toast: null,
  clapStart: 0,
  report: null,

  tick: (dt) => {
    const s = get();
    if (!s.playing) return;
    const minutes = advanceMinutes(s.minutes, dt);
    if (isDayOver(minutes)) {
      set({
        playing: false,
        report: { day: s.day, stats: s.kitchen.diner.stats, cash: s.kitchen.cash },
      });
      if (typeof document !== 'undefined') document.exitPointerLock?.();
      return;
    }
    const r = stepKitchen(s.kitchen, dt, minutes);
    set({ kitchen: r.state, minutes });
    for (const e of r.events) get().say(e.message);
  },

  setPlaying: (playing) => set({ playing }),
  setFocus: (focus) => {
    if (get().focus !== focus) set({ focus });
  },
  use: (target, clapPhaseOverride) => {
    const s = get();
    const r = interact(s.kitchen, target, { clapPhase: clapPhaseOverride ?? currentClapPhase(s.clapStart) });
    const startedClap = !s.kitchen.clap && r.state.clap;
    set({ kitchen: r.state, ...(startedClap ? { clapStart: now() } : {}) });
    if (r.message) get().say(r.message);
  },
  say: (text) => set({ toast: { id: ++toastId, text } }),

  startNextDay: () => {
    const s = get();
    const k = initialKitchen(s.kitchen.cash, DAY_START_MIN, s.day + 1);
    set({
      day: s.day + 1,
      minutes: DAY_START_MIN,
      report: null,
      kitchen: { ...k, dal: freshDal(), diner: { ...k.diner, stats: emptyStats() } },
    });
  },

  spawnCustomer: (order) => {
    const k = get().kitchen;
    const r = seatCustomer(k.diner, order, SEAT_COUNT);
    if (r) set({ kitchen: { ...k, diner: r.diner } });
  },
}));

// Test hook: ?shot exposes the store so headless scripts can drive the game.
if (typeof window !== 'undefined' && new URLSearchParams(window.location.search).has('shot')) {
  (window as unknown as { __game: typeof useGame }).__game = useGame;
}

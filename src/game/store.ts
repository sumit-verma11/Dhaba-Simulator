import { create } from 'zustand';
import { stepPan } from './chai';
import { initialKitchen, interact, type KitchenState, type Target } from './kitchen';
import { DAY_START_MIN, advanceMinutes, isDayOver } from './time';

export type Toast = { id: number; text: string };

export type GameState = {
  day: number;
  minutes: number; // game minutes since midnight of the current day
  playing: boolean; // pointer locked, game running
  kitchen: KitchenState;
  focus: Target | null; // what the crosshair is on
  toast: Toast | null;
  tick: (realDeltaSec: number) => void;
  setPlaying: (playing: boolean) => void;
  setFocus: (focus: Target | null) => void;
  use: (target: Target) => void;
  say: (text: string) => void;
};

export const STARTING_CASH = 2000;

// Dev/test helper: ?hour=18.5 starts the game at 6:30 PM.
function initialMinutes(): number {
  const hour = Number(new URLSearchParams(globalThis.location?.search ?? '').get('hour'));
  return Number.isFinite(hour) && hour > 0 ? hour * 60 : DAY_START_MIN + 60; // default 6 AM
}

let toastId = 0;

export const useGame = create<GameState>((set, get) => ({
  day: 1,
  minutes: initialMinutes(),
  playing: false,
  kitchen: initialKitchen(STARTING_CASH),
  focus: null,
  toast: null,

  tick: (dt) => {
    const s = get();
    if (!s.playing) return;
    const minutes = advanceMinutes(s.minutes, dt);
    const { pan, event } = stepPan(s.kitchen.pan, dt);
    const next: Partial<GameState> = { kitchen: { ...s.kitchen, pan } };
    if (isDayOver(minutes)) Object.assign(next, { day: s.day + 1, minutes: DAY_START_MIN });
    else next.minutes = minutes;
    set(next);
    if (event === 'boiling' && pan.contents.milk) get().say('It is rising! Turn the flame off');
    if (event === 'spilled') get().say('Arre! The chai boiled over');
  },

  setPlaying: (playing) => set({ playing }),
  setFocus: (focus) => {
    if (get().focus !== focus) set({ focus });
  },
  use: (target) => {
    const r = interact(get().kitchen, target);
    set({ kitchen: r.state });
    if (r.message) get().say(r.message);
  },
  say: (text) => set({ toast: { id: ++toastId, text } }),
}));

// Test hook: ?shot exposes the store so headless scripts can drive the game.
if (typeof window !== 'undefined' && new URLSearchParams(window.location.search).has('shot')) {
  (window as unknown as { __game: typeof useGame }).__game = useGame;
}

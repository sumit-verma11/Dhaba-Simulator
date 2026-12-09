import { create } from 'zustand';
import { DAY_START_MIN, advanceMinutes, isDayOver } from './time';

export type GameState = {
  day: number;
  minutes: number; // game minutes since midnight of the current day
  cash: number; // rupees
  playing: boolean; // pointer locked, game running
  tick: (realDeltaSec: number) => void;
  setPlaying: (playing: boolean) => void;
  setMinutes: (minutes: number) => void;
};

export const STARTING_CASH = 2000;

// Dev/test helper: ?hour=18.5 starts the game at 6:30 PM.
function initialMinutes(): number {
  const hour = Number(new URLSearchParams(globalThis.location?.search ?? '').get('hour'));
  return Number.isFinite(hour) && hour > 0 ? hour * 60 : DAY_START_MIN + 60; // default 6 AM
}

export const useGame = create<GameState>((set) => ({
  day: 1,
  minutes: initialMinutes(),
  cash: STARTING_CASH,
  playing: false,
  tick: (dt) =>
    set((s) => {
      if (!s.playing) return s;
      const minutes = advanceMinutes(s.minutes, dt);
      if (isDayOver(minutes)) return { day: s.day + 1, minutes: DAY_START_MIN };
      return { minutes };
    }),
  setPlaying: (playing) => set({ playing }),
  setMinutes: (minutes) => set({ minutes }),
}));

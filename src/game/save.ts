// Saving and loading progress. The game saves at the start of each day
// and whenever a mission completes. Pure (storage is passed in).
import type { MissionState } from './missions';

export const SAVE_KEY = 'highway-dhaba-save';
export const SAVE_VERSION = 1;

export type SaveGame = {
  version: number;
  day: number;
  cash: number;
  missions: MissionState;
  savedAt: string; // ISO time
};

export type Storage = Pick<globalThis.Storage, 'getItem' | 'setItem' | 'removeItem'>;

export function makeSave(day: number, cash: number, missions: MissionState, now = new Date()): SaveGame {
  return { version: SAVE_VERSION, day, cash, missions, savedAt: now.toISOString() };
}

export function parseSave(raw: string | null): SaveGame | null {
  if (!raw) return null;
  try {
    const s = JSON.parse(raw) as Partial<SaveGame>;
    if (s.version !== SAVE_VERSION) return null;
    if (typeof s.day !== 'number' || s.day < 1) return null;
    if (typeof s.cash !== 'number' || !Number.isFinite(s.cash)) return null;
    const m = s.missions;
    if (!m || typeof m.index !== 'number' || typeof m.progress !== 'number' || typeof m.chapter !== 'string') return null;
    return s as SaveGame;
  } catch {
    return null;
  }
}

export function writeSave(storage: Storage | undefined, save: SaveGame): boolean {
  try {
    storage?.setItem(SAVE_KEY, JSON.stringify(save));
    return !!storage;
  } catch {
    return false; // private mode or storage full: keep playing without saving
  }
}

export function readSave(storage: Storage | undefined): SaveGame | null {
  try {
    return parseSave(storage?.getItem(SAVE_KEY) ?? null);
  } catch {
    return null;
  }
}

export function clearSave(storage: Storage | undefined) {
  try {
    storage?.removeItem(SAVE_KEY);
  } catch {
    // ignore
  }
}

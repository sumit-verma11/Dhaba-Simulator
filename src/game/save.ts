// Saving and loading progress. The game saves at the start of each day
// and whenever a mission completes. Pure (storage is passed in).
import type { MissionState } from './missions';
import { newPantry, type Pantry } from './pantry';
import { newReputation, type Reputation } from './reputation';
import type { DayStats } from './customers';
import { newEstate, type Estate } from './estate';

export const SAVE_KEY = 'highway-dhaba-save';
export const SAVE_VERSION = 3;

export type Settings = { freeDal: boolean };
export const DEFAULT_SETTINGS: Settings = { freeDal: false };

export type SaveGame = {
  version: number;
  day: number;
  cash: number;
  missions: MissionState;
  pantry: Pantry;
  rep: Reputation;
  chotu: boolean; // hired
  settings: Settings;
  minute?: number; // time of day to resume at (missing: start of the day)
  stats?: DayStats; // today's takings so far
  ratingAtDawn?: number; // for the day report's rating change
  estate: Estate; // roof, walls, generator, fridge, monsoon day, floods (version 3)
  savedAt: string; // ISO time
};

export type Storage = Pick<globalThis.Storage, 'getItem' | 'setItem' | 'removeItem'>;

export type SaveParts = {
  pantry?: Pantry;
  rep?: Reputation;
  chotu?: boolean;
  settings?: Settings;
  minute?: number;
  stats?: DayStats;
  ratingAtDawn?: number;
  estate?: Estate;
};

export function makeSave(day: number, cash: number, missions: MissionState, parts: SaveParts = {}, now = new Date()): SaveGame {
  return {
    version: SAVE_VERSION,
    day,
    cash,
    missions,
    pantry: parts.pantry ?? newPantry(),
    rep: parts.rep ?? newReputation(),
    chotu: parts.chotu ?? false,
    settings: parts.settings ?? DEFAULT_SETTINGS,
    ...(parts.minute !== undefined ? { minute: parts.minute } : {}),
    ...(parts.stats ? { stats: parts.stats } : {}),
    ...(parts.ratingAtDawn !== undefined ? { ratingAtDawn: parts.ratingAtDawn } : {}),
    estate: parts.estate ?? newEstate(),
    savedAt: now.toISOString(),
  };
}

export function parseSave(raw: string | null): SaveGame | null {
  if (!raw) return null;
  try {
    const s = JSON.parse(raw) as Partial<SaveGame>;
    if (s.version !== 1 && s.version !== 2 && s.version !== SAVE_VERSION) return null;
    if (typeof s.day !== 'number' || s.day < 1) return null;
    if (typeof s.cash !== 'number' || !Number.isFinite(s.cash)) return null;
    const m = s.missions;
    if (!m || typeof m.index !== 'number' || typeof m.progress !== 'number' || typeof m.chapter !== 'string') return null;
    // version 1 saves had no pantry, reputation or staff: start those fresh
    const pantry = s.pantry && typeof s.pantry.stock === 'object' ? { ...newPantry(), ...s.pantry, stock: { ...newPantry().stock, ...s.pantry.stock } } : newPantry();
    const rep = s.rep && typeof s.rep.rating === 'number' ? { ...newReputation(), ...s.rep } : newReputation();
    // version 2 saves had no estate: the dhaba as it was before the monsoon
    const e = s.estate;
    const estate =
      e && Array.isArray(e.roof) && e.roof.length === 4 && e.generator && typeof e.monsoonDay === 'number'
        ? { ...newEstate(), ...e, generator: { ...newEstate().generator, ...e.generator }, decisions: { ...(e.decisions ?? {}) } }
        : newEstate();
    return {
      version: SAVE_VERSION,
      day: s.day,
      cash: s.cash,
      missions: m,
      pantry,
      rep,
      chotu: s.chotu === true,
      settings: { ...DEFAULT_SETTINGS, ...(s.settings ?? {}) },
      estate,
      ...(typeof s.minute === 'number' && Number.isFinite(s.minute) ? { minute: s.minute } : {}),
      ...(s.stats && typeof s.stats.served === 'number' ? { stats: s.stats } : {}),
      ...(typeof s.ratingAtDawn === 'number' ? { ratingAtDawn: s.ratingAtDawn } : {}),
      savedAt: s.savedAt ?? new Date(0).toISOString(),
    };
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

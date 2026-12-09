import { describe, expect, it } from 'vitest';
import { startMissions } from '../src/game/missions';
import { SAVE_KEY, clearSave, makeSave, parseSave, readSave, writeSave } from '../src/game/save';

function memoryStorage() {
  const data = new Map<string, string>();
  return {
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => void data.set(k, v),
    removeItem: (k: string) => void data.delete(k),
  };
}

describe('saves', () => {
  it('round-trips a save', () => {
    const storage = memoryStorage();
    const save = makeSave(3, 2450, { ...startMissions(), index: 2, progress: 1 }, new Date('2026-12-09T10:00:00Z'));
    expect(writeSave(storage, save)).toBe(true);
    expect(readSave(storage)).toEqual(save);
    clearSave(storage);
    expect(readSave(storage)).toBeNull();
  });

  it('rejects corrupt or old saves', () => {
    expect(parseSave('not json')).toBeNull();
    expect(parseSave(JSON.stringify({ version: 0, day: 1, cash: 1 }))).toBeNull();
    expect(parseSave(JSON.stringify({ version: 1, day: 0, cash: 1, missions: startMissions() }))).toBeNull();
    expect(parseSave(JSON.stringify({ version: 1, day: 2, cash: 'lots', missions: startMissions() }))).toBeNull();
  });

  it('survives storage that throws', () => {
    const broken = {
      getItem: () => { throw new Error('denied'); },
      setItem: () => { throw new Error('full'); },
      removeItem: () => { throw new Error('denied'); },
    };
    expect(writeSave(broken, makeSave(1, 0, startMissions()))).toBe(false);
    expect(readSave(broken)).toBeNull();
    expect(SAVE_KEY).toBeTruthy();
  });
});

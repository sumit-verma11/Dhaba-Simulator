import { describe, expect, it } from 'vitest';
import {
  CHAPTER_1,
  applySignals,
  chapterComplete,
  currentMission,
  newDay,
  progressLabel,
  startMissions,
  type MissionState,
} from '../src/game/missions';

const at = (id: string): MissionState => ({
  chapter: 'chapter1',
  index: CHAPTER_1.missions.findIndex((m) => m.id === id),
  progress: 0,
});

describe('chapter 1 missions', () => {
  it('starts with making chai, and every mission has dialogue', () => {
    expect(currentMission(startMissions())?.id).toBe('first_chai');
    expect(CHAPTER_1.intro.length).toBeGreaterThan(0);
    CHAPTER_1.missions.forEach((m) => expect(m.done.length).toBeGreaterThan(0));
  });

  it('completes on the right signal and ignores others', () => {
    let r = applySignals(startMissions(), [{ signal: 'pickup' }, { signal: 'ingredient' }]);
    expect(r.completed).toHaveLength(0);
    r = applySignals(r.state, [{ signal: 'poured' }]);
    expect(r.completed.map((m) => m.id)).toEqual(['first_chai']);
    expect(currentMission(r.state)?.id).toBe('first_customer');
  });

  it('counts towards a goal', () => {
    let r = applySignals(at('round_rotis'), [{ signal: 'perfect_roti' }, { signal: 'perfect_roti' }]);
    expect(progressLabel(r.state)).toBe('2 / 3');
    r = applySignals(r.state, [{ signal: 'perfect_roti' }]);
    expect(r.completed[0].reward).toBe(100);
  });

  it('sums money and resets it each day', () => {
    let r = applySignals(at('earn_500'), [{ signal: 'paid', amount: 300 }]);
    expect(progressLabel(r.state)).toBe('₹300 / ₹500');
    const tomorrow = newDay(r.state);
    expect(tomorrow.progress).toBe(0);
    r = applySignals(r.state, [{ signal: 'paid', amount: 250 }]);
    expect(r.completed.map((m) => m.id)).toEqual(['earn_500']);
  });

  it('a streak resets when someone leaves angry', () => {
    let s = at('ten_happy');
    s = applySignals(s, Array(9).fill({ signal: 'order_complete' })).state;
    s = applySignals(s, [{ signal: 'angry' }]).state;
    expect(s.progress).toBe(0);
    const r = applySignals(s, Array(10).fill({ signal: 'order_complete' }));
    expect(r.completed.map((m) => m.id)).toEqual(['ten_happy']);
    expect(chapterComplete(r.state)).toBe(true);
    expect(progressLabel(r.state)).toBe('Chapter complete');
  });
});

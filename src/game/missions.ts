// Story missions: a chain of goals per chapter, driven by gameplay signals.
// Missions and dialogue live in content/chapter1.json.
import chapter1 from '../../content/chapter1.json';
import type { Signal } from './signals';

export type Goal = {
  signal: Signal;
  count?: number; // reach this many signals
  sum?: number; // or this total of signal amounts (e.g. rupees paid)
  perDay?: boolean; // progress resets at the start of each day
  resetOn?: Signal; // progress resets when this signal happens
};

export type Mission = { id: string; title: string; goal: Goal; reward: number; done: string[]; scene?: string };
export type Chapter = { id: string; title: string; intro: string[]; missions: Mission[] };

export type MissionState = { chapter: string; index: number; progress: number };

export const CHAPTER_1 = chapter1 as Chapter;

export const startMissions = (chapter: Chapter = CHAPTER_1): MissionState => ({ chapter: chapter.id, index: 0, progress: 0 });

export function currentMission(s: MissionState, chapter: Chapter = CHAPTER_1): Mission | null {
  return chapter.missions[s.index] ?? null;
}

export const target = (m: Mission) => m.goal.sum ?? m.goal.count ?? 1;

export type SignalHit = { signal: Signal; amount?: number };
export type MissionUpdate = { state: MissionState; completed: Mission[] };

/** Applies signals in order; may complete several missions in one go. */
export function applySignals(s: MissionState, hits: SignalHit[], chapter: Chapter = CHAPTER_1): MissionUpdate {
  let state = s;
  const completed: Mission[] = [];
  for (const hit of hits) {
    const m = currentMission(state, chapter);
    if (!m) break;
    if (m.goal.resetOn && hit.signal === m.goal.resetOn) {
      state = { ...state, progress: 0 };
      continue;
    }
    if (hit.signal !== m.goal.signal) continue;
    const progress = state.progress + (m.goal.sum !== undefined ? hit.amount ?? 0 : 1);
    if (progress >= target(m)) {
      completed.push(m);
      state = { ...state, index: state.index + 1, progress: 0 };
    } else {
      state = { ...state, progress };
    }
  }
  return { state, completed };
}

export function newDay(s: MissionState, chapter: Chapter = CHAPTER_1): MissionState {
  const m = currentMission(s, chapter);
  return m?.goal.perDay ? { ...s, progress: 0 } : s;
}

export function progressLabel(s: MissionState, chapter: Chapter = CHAPTER_1): string {
  const m = currentMission(s, chapter);
  if (!m) return 'Chapter complete';
  if (m.goal.sum !== undefined) return `₹${Math.floor(s.progress)} / ₹${m.goal.sum}`;
  return `${s.progress} / ${target(m)}`;
}

export const chapterComplete = (s: MissionState, chapter: Chapter = CHAPTER_1) => s.index >= chapter.missions.length;

// Story missions: a chain of goals per chapter, driven by gameplay signals.
// Missions and dialogue live in content/chapter*.json.
import chapter1 from '../../content/chapter1.json';
import chapter2 from '../../content/chapter2.json';
import chapter3 from '../../content/chapter3.json';
import type { Signal } from './signals';
import type { CustomerKind, Dish } from './customers';

export type Goal = {
  signal: Signal;
  count?: number; // reach this many signals
  sum?: number; // or this total of signal amounts (e.g. rupees paid)
  atLeast?: number; // or one signal whose amount reaches this (e.g. the star rating)
  perDay?: boolean; // progress resets at the start of each day
  resetOn?: Signal; // progress resets when this signal happens
};

export type Mission = {
  id: string;
  title: string;
  goal: Goal;
  reward: number;
  done: string[];
  scene?: string;
  /** Branching outcome: when the completing signal's amount is below goodAtLeast, Bauji says doneBad and badScene plays. */
  goodAtLeast?: number;
  doneBad?: string[];
  badScene?: string;
  rating?: number; // rating change on a good outcome (and minus this on a bad one)
  effect?: 'neighbours_rebuild'; // something that happens to the dhaba when it completes
  choice?: string; // a call with options follows Bauji's lines (content/choices.json)
};
export type Unlocks = { dishes: Dish[]; customers: CustomerKind[]; staff?: boolean; season?: 'monsoon' };
export type Chapter = { id: string; title: string; intro: string[]; unlocks: Unlocks; missions: Mission[] };

/** intro: the chapter has begun but Bauji has not yet called to open it (it starts with the next day). */
export type MissionState = { chapter: string; index: number; progress: number; intro?: boolean };

export const CHAPTER_1 = chapter1 as Chapter;
export const CHAPTER_2 = chapter2 as Chapter;
export const CHAPTER_3 = chapter3 as unknown as Chapter;
export const CHAPTERS: Chapter[] = [CHAPTER_1, CHAPTER_2, CHAPTER_3];
/** 1, 2, 3... for the chapter the missions are in. */
export const chapterNumber = (s: MissionState) => CHAPTERS.indexOf(chapterOf(s)) + 1;

export const chapterOf = (s: MissionState): Chapter => CHAPTERS.find((c) => c.id === s.chapter) ?? CHAPTER_1;
export const nextChapter = (c: Chapter): Chapter | null => CHAPTERS[CHAPTERS.indexOf(c) + 1] ?? null;

export const startMissions = (chapter: Chapter = CHAPTER_1, intro = false): MissionState => ({
  chapter: chapter.id,
  index: 0,
  progress: 0,
  ...(intro ? { intro: true } : {}),
});

export function currentMission(s: MissionState, chapter: Chapter = chapterOf(s)): Mission | null {
  if (s.intro) return null;
  return chapter.missions[s.index] ?? null;
}

export const target = (m: Mission) => m.goal.atLeast ?? m.goal.sum ?? m.goal.count ?? 1;

export type SignalHit = { signal: Signal; amount?: number };
export type Completion = Mission & { amount?: number; good: boolean };
export type MissionUpdate = { state: MissionState; completed: Completion[] };

/** Applies signals in order; may complete several missions in one go. */
export function applySignals(s: MissionState, hits: SignalHit[], chapter: Chapter = chapterOf(s)): MissionUpdate {
  let state = s;
  const completed: Completion[] = [];
  for (const hit of hits) {
    const m = currentMission(state, chapter);
    if (!m) break;
    if (m.goal.resetOn && hit.signal === m.goal.resetOn) {
      state = { ...state, progress: 0 };
      continue;
    }
    if (hit.signal !== m.goal.signal) continue;
    let progress: number;
    if (m.goal.atLeast !== undefined) progress = Math.max(state.progress, hit.amount ?? 0);
    else progress = state.progress + (m.goal.sum !== undefined ? hit.amount ?? 0 : 1);
    if (progress >= target(m)) {
      const good = m.goodAtLeast === undefined || (hit.amount ?? 0) >= m.goodAtLeast;
      completed.push({ ...m, amount: hit.amount, good });
      state = { ...state, index: state.index + 1, progress: 0 };
    } else {
      state = { ...state, progress };
    }
  }
  return { state, completed };
}

/** When a chapter's last mission is done, the next chapter is queued to open with the next day. */
export function rollChapter(s: MissionState): MissionState {
  const chapter = chapterOf(s);
  if (s.index < chapter.missions.length) return s;
  const next = nextChapter(chapter);
  return next ? startMissions(next, true) : s;
}

/** A new day: per-day goals reset, and a queued chapter opens. */
export function newDay(s: MissionState): MissionState {
  if (s.intro) return { chapter: s.chapter, index: 0, progress: 0 };
  const m = currentMission(s);
  return m?.goal.perDay ? { ...s, progress: 0 } : s;
}

export function progressLabel(s: MissionState): string {
  const m = currentMission(s);
  if (!m) return s.intro ? 'Starts tomorrow' : 'Chapter complete';
  if (m.goal.atLeast !== undefined) return `${s.progress.toFixed(1)} / ${m.goal.atLeast}`;
  if (m.goal.sum !== undefined) return `₹${Math.floor(s.progress)} / ₹${m.goal.sum}`;
  return `${s.progress} / ${target(m)}`;
}

export const chapterComplete = (s: MissionState) => !s.intro && s.index >= chapterOf(s).missions.length;

/** Dishes, customer types and staff available: everything unlocked by chapters that have opened. */
export function unlocked(s: MissionState): Unlocks {
  const idx = CHAPTERS.indexOf(chapterOf(s));
  const open = CHAPTERS.slice(0, idx + (s.intro ? 0 : 1));
  const dishes = [...new Set(open.flatMap((c) => c.unlocks.dishes))];
  const customers = [...new Set(open.flatMap((c) => c.unlocks.customers))];
  const season = open.some((c) => c.unlocks.season === 'monsoon') ? ('monsoon' as const) : undefined;
  return { dishes, customers, staff: open.some((c) => c.unlocks.staff), ...(season ? { season } : {}) };
}

import { create } from 'zustand';
import { seatCustomer, emptyStats, type DayStats, type Order, type SeatOptions } from './customers';
import { freshDal } from './dal';
import { SEAT_COUNT, initialKitchen, interact, stepKitchen, type KitchenState, type Target } from './kitchen';
import { SCENES, dueSpawns, sceneDuration, type SceneId, type Spawn } from './cinematics';
import { CHAPTER_1, applySignals, newDay, startMissions, type MissionState, type SignalHit } from './missions';
import { clapPhase } from './roti';
import { makeSave, readSave, writeSave, clearSave, type SaveGame } from './save';
import { signalsFor, type Signal } from './signals';
import { DAY_START_MIN, advanceMinutes, isDayOver } from './time';

export type Toast = { id: number; text: string };
export type DayReport = { day: number; stats: DayStats; cash: number };
export type PhoneCall = { from: string; lines: string[]; index: number };
/** Sounds to play: gameplay signals plus a few UI sounds. Read by the audio layer. */
export type Cue = { id: number; signals: Signal[]; ui: ('ring' | 'mission')[] };

export type GameState = {
  day: number;
  minutes: number; // game minutes since midnight of the current day
  playing: boolean; // pointer locked, game running
  started: boolean; // a game (new or continued) has begun
  kitchen: KitchenState;
  missions: MissionState;
  focus: Target | null; // what the crosshair is on
  toast: Toast | null;
  call: PhoneCall | null;
  cue: Cue | null;
  clapStart: number; // performance.now() when the clap minigame started
  report: DayReport | null; // shown after a day ends
  savedGame: SaveGame | null; // found in storage at boot
  cinematic: { id: SceneId; t: number } | null; // a scene is playing; the player watches
  pendingCall: PhoneCall | null; // Bauji calls once the scene ends
  tick: (realDeltaSec: number) => void;
  setPlaying: (playing: boolean) => void;
  setFocus: (focus: Target | null) => void;
  use: (target: Target, clapPhaseOverride?: number) => void;
  say: (text: string) => void;
  nextLine: () => void;
  newGame: () => void;
  continueGame: () => void;
  startNextDay: () => void;
  spawnCustomer: (order: Order, opts?: SeatOptions) => void;
  playScene: (id: SceneId, after?: PhoneCall | null) => void;
  skipScene: () => void;
};

export const STARTING_CASH = 2000;

const params = new URLSearchParams(globalThis.location?.search ?? '');
const TEST_MODE = params.has('shot');
const storage = typeof localStorage !== 'undefined' && !TEST_MODE ? localStorage : undefined;

// Dev/test helper: ?hour=18.5 starts the game at 6:30 PM.
function initialMinutes(): number {
  const hour = Number(params.get('hour'));
  return Number.isFinite(hour) && hour > 0 ? hour * 60 : DAY_START_MIN + 60; // default 6 AM
}

const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());
export const currentClapPhase = (start: number) => clapPhase((now() - start) / 1000);

let toastId = 0;
let cueId = 0;

export const useGame = create<GameState>((set, get) => {
  /** Feeds signals to the missions; pays rewards, rings Bauji, saves. */
  const progress = (hits: SignalHit[]) => {
    const s = get();
    const r = applySignals(s.missions, hits);
    if (r.state === s.missions) return;
    set({ missions: r.state });
    if (r.completed.length === 0) return;
    const reward = r.completed.reduce((sum, m) => sum + m.reward, 0);
    const k = get().kitchen;
    const call: PhoneCall = { from: 'Bauji', lines: r.completed.flatMap((m) => m.done), index: 0 };
    set({
      kitchen: { ...k, cash: k.cash + reward },
      cue: { id: ++cueId, signals: [], ui: ['mission', 'ring'] },
    });
    const scene = r.completed.find((m) => m.scene)?.scene as SceneId | undefined;
    if (scene && SCENES[scene]) get().playScene(scene, call);
    else set({ call });
    const last = r.completed[r.completed.length - 1];
    get().say(`Mission complete: ${last.title}${reward ? ` · +₹${reward}` : ''}`);
    writeSave(storage, makeSave(get().day, get().kitchen.cash, get().missions));
  };

  const spawn = (sp: Spawn) => get().spawnCustomer(sp.order, { bay: sp.bay, name: sp.name, look: sp.look });

  const endScene = () => {
    const call = get().pendingCall;
    set({ cinematic: null, call, pendingCall: null, ...(call ? { cue: { id: ++cueId, signals: [], ui: ['ring'] } } : {}) });
  };

  /** Moves the playing scene forward, releasing its customers on cue. */
  const advanceScene = (dt: number) => {
    const c = get().cinematic;
    if (!c) return;
    const scene = SCENES[c.id];
    const t = c.t + dt;
    dueSpawns(scene, c.t === 0 ? -1 : c.t, t).forEach(spawn);
    if (t >= sceneDuration(scene)) endScene();
    else set({ cinematic: { ...c, t } });
  };

  return {
    day: 1,
    minutes: initialMinutes(),
    playing: false,
    started: TEST_MODE,
    kitchen: initialKitchen(STARTING_CASH, initialMinutes()),
    missions: startMissions(),
    focus: null,
    toast: null,
    call: null,
    cue: null,
    clapStart: 0,
    report: null,
    savedGame: readSave(storage),
    cinematic: null,
    pendingCall: null,

    tick: (dt) => {
      const s = get();
      if (!s.playing) return;
      const minutes = advanceMinutes(s.minutes, dt);
      if (isDayOver(minutes)) {
        set({ playing: false, report: { day: s.day, stats: s.kitchen.diner.stats, cash: s.kitchen.cash } });
        if (typeof document !== 'undefined') document.exitPointerLock?.();
        return;
      }
      if (s.cinematic) advanceScene(dt);
      const r = stepKitchen(get().kitchen, dt, minutes);
      set({ kitchen: r.state, minutes });
      if (r.events.length === 0) return;
      set({ cue: { id: ++cueId, signals: r.events.map((e) => e.signal), ui: [] } });
      for (const e of r.events) if (e.message) get().say(e.message);
      progress(r.events.map((e) => ({ signal: e.signal, amount: e.amount })));
    },

    setPlaying: (playing) => set({ playing }),
    setFocus: (focus) => {
      if (get().focus !== focus) set({ focus });
    },
    use: (target, clapPhaseOverride) => {
      const s = get();
      const r = interact(s.kitchen, target, { clapPhase: clapPhaseOverride ?? currentClapPhase(s.clapStart) });
      const startedClap = !s.kitchen.clap && r.state.clap;
      const signals = signalsFor(s.kitchen, r.state, target);
      set({ kitchen: r.state, cue: { id: ++cueId, signals, ui: [] }, ...(startedClap ? { clapStart: now() } : {}) });
      if (r.message) get().say(r.message);
      progress(signals.map((signal) => ({ signal })));
    },
    say: (text) => set({ toast: { id: ++toastId, text } }),
    nextLine: () => {
      const c = get().call;
      if (!c) return;
      set({ call: c.index + 1 < c.lines.length ? { ...c, index: c.index + 1 } : null });
    },

    newGame: () => {
      clearSave(storage);
      set({
        started: true,
        day: 1,
        minutes: DAY_START_MIN + 60,
        kitchen: initialKitchen(STARTING_CASH, DAY_START_MIN + 60),
        missions: startMissions(),
        report: null,
        savedGame: null,
        call: null,
      });
      writeSave(storage, makeSave(1, STARTING_CASH, startMissions()));
      get().playScene('opening', { from: 'Bauji', lines: CHAPTER_1.intro, index: 0 });
    },
    continueGame: () => {
      const save = get().savedGame;
      if (!save) return get().newGame();
      set({
        started: true,
        day: save.day,
        minutes: DAY_START_MIN,
        kitchen: initialKitchen(save.cash, DAY_START_MIN, save.day),
        missions: save.missions,
        report: null,
      });
    },

    startNextDay: () => {
      const s = get();
      const k = initialKitchen(s.kitchen.cash, DAY_START_MIN, s.day + 1);
      const missions = newDay(s.missions);
      set({
        day: s.day + 1,
        minutes: DAY_START_MIN,
        report: null,
        missions,
        kitchen: { ...k, dal: freshDal(), diner: { ...k.diner, stats: emptyStats() } },
      });
      writeSave(storage, makeSave(s.day + 1, s.kitchen.cash, missions));
    },

    spawnCustomer: (order, opts) => {
      const k = get().kitchen;
      const r = seatCustomer(k.diner, order, SEAT_COUNT, opts);
      if (r) set({ kitchen: { ...k, diner: r.diner } });
    },

    playScene: (id, after = null) => {
      set({ cinematic: { id, t: 0 }, pendingCall: after, call: null });
      // the scene's first customers appear straight away
      dueSpawns(SCENES[id], -1, 0).forEach(spawn);
      set({ cinematic: { id, t: 0.0001 } });
    },
    skipScene: () => {
      const c = get().cinematic;
      if (!c) return;
      dueSpawns(SCENES[c.id], c.t, 1e9).forEach(spawn);
      endScene();
    },
  };
});

// Test hook: ?shot exposes the store so headless scripts can drive the game.
if (typeof window !== 'undefined' && TEST_MODE) {
  (window as unknown as { __game: typeof useGame }).__game = useGame;
}

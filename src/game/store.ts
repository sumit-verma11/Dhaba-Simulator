import { create } from 'zustand';
import { seatCustomer, emptyStats, fullOrder, type ArrivalRules, type DayStats, type Order, type SeatOptions } from './customers';
import { freshDal } from './dal';
import { SEAT_COUNT, initialKitchen, interact, spend, stepKitchen, type KitchenState, type Target } from './kitchen';
import { SCENES, dueSpawns, sceneDuration, type SceneId, type Spawn } from './cinematics';
import {
  CHAPTER_1,
  CHAPTER_2,
  CHAPTER_3,
  applySignals,
  chapterOf,
  newDay,
  rollChapter,
  startMissions,
  unlocked,
  type MissionState,
  type SignalHit,
} from './missions';
import { ITEMS, incoming, overnight, placeOrder, setRaju as setRajuLitres, type Item } from './pantry';
import { ESTATE, buy, dawn, neighboursRebuild, newEstate, overnightSpoil, owns, type Upgrade } from './estate';
import { roadClosed, type Season } from './weather';
import { CHOICES, applyChoice, type ChoiceId } from './choices';
import type { Review } from './reputation';
import { CHOTU, newChotu } from './staff';
import { clapPhase } from './roti';
import { DEFAULT_SETTINGS, makeSave, readSave, writeSave, clearSave, type SaveGame, type Settings } from './save';
import { signalsFor, type Signal } from './signals';
import { laneObstacles, newTraffic, blockedBays, stepTraffic, type Traffic } from './traffic';
import { DAY_START_MIN, advanceMinutes, isDayOver } from './time';

export type Toast = { id: number; text: string };
export type DayReport = {
  day: number;
  stats: DayStats;
  cash: number;
  ratingFrom: number;
  ratingTo: number;
  hygiene: number;
  reviews: Review[];
};
/** A call: lines read one by one; a call with a choice ends with options instead of hanging up. */
export type PhoneCall = { from: string; lines: string[]; index: number; choice?: ChoiceId; then?: PhoneCall };
/** Sounds to play: gameplay signals plus a few UI sounds. Read by the audio layer. */
export type Cue = { id: number; signals: Signal[]; ui: ('ring' | 'mission')[] };

export type GameState = {
  day: number;
  minutes: number; // game minutes since midnight of the current day
  playing: boolean; // pointer locked, game running
  started: boolean; // a game (new or continued) has begun
  kitchen: KitchenState;
  missions: MissionState;
  settings: Settings;
  focus: Target | null; // what the crosshair is on
  toast: Toast | null;
  call: PhoneCall | null;
  cue: Cue | null;
  clapStart: number; // performance.now() when the rhythm minigame started
  report: DayReport | null; // shown after a day ends
  savedGame: SaveGame | null; // found in storage at boot
  cinematic: { id: SceneId; t: number } | null; // a scene is playing; the player watches
  pendingCall: PhoneCall | null; // Bauji calls once the scene ends
  pendingEffect: 'neighbours_rebuild' | null; // something a scene shows happening, applied when it ends
  scenesToday: string[]; // weather scenes already played today
  phoneOpen: boolean; // the supplier / staff / reviews phone is up
  ratingAtDawn: number;
  traffic: Traffic; // background vehicles on the highway
  driveTraffic: (realDeltaSec: number) => void;
  tick: (realDeltaSec: number) => void;
  setPlaying: (playing: boolean) => void;
  setFocus: (focus: Target | null) => void;
  use: (target: Target, clapPhaseOverride?: number) => void;
  say: (text: string) => void;
  nextLine: () => void;
  choose: (option: string) => void;
  newGame: () => void;
  continueGame: () => void;
  startNextDay: () => void;
  spawnCustomer: (order: Partial<Order>, opts?: SeatOptions) => void;
  playScene: (id: SceneId, after?: PhoneCall | null) => void;
  skipScene: () => void;
  setPhone: (open: boolean) => void;
  orderSupply: (item: Item, express?: boolean) => void;
  buyUpgrade: (u: Upgrade) => void;
  setRaju: (litres: number) => void;
  hireChotu: () => void;
  setFreeDal: (on: boolean) => void;
};

export const STARTING_CASH = 2000;

const params = new URLSearchParams(globalThis.location?.search ?? '');
export const TEST_MODE = params.has('shot');
// tests run without saving unless they ask for it with ?save
const storage = typeof localStorage !== 'undefined' && (!TEST_MODE || params.has('save')) ? localStorage : undefined;

// Dev/test helper: ?hour=18.5 starts the game at 6:30 PM.
function initialMinutes(): number {
  const hour = Number(params.get('hour'));
  return Number.isFinite(hour) && hour > 0 ? hour * 60 : DAY_START_MIN + 60; // default 6 AM
}
// Dev/test helper: ?chapter=2 starts in chapter 2 (parathas, lassi, families).
function initialMissions(): MissionState {
  const n = Number(params.get('chapter'));
  return n === 3 ? startMissions(CHAPTER_3) : n === 2 ? startMissions(CHAPTER_2) : startMissions();
}

/** Arrival rules from what the story has unlocked plus the player's settings. */
export const seasonOf = (missions: MissionState): Season => (unlocked(missions).season ?? 'summer');

/** Facts about the dhaba that missions listen for, re-sent whenever a new mission starts (so a mission
 * whose goal already happened, like a roof that already fell, completes at once). */
export function stateSignals(k: KitchenState): SignalHit[] {
  const e = k.estate;
  const out: SignalHit[] = [];
  if (e.roof.some((r) => r === 'broken')) out.push({ signal: 'roof_collapsed' });
  if (roofingCovered(k)) out.push({ signal: 'roofing_ordered' });
  if (e.roof.includes('new')) out.push({ signal: 'roof_fixed' });
  if (e.generator.owned) out.push({ signal: 'bought_generator' });
  if (e.fridge) out.push({ signal: 'bought_fridge' });
  if (e.walls === 'brick') out.push({ signal: 'built_walls' });
  if (e.floods > 0) out.push({ signal: 'floods', amount: e.floods });
  return out;
}

/** Enough tin sheets and bamboo poles in stock or on the way to fix every broken roof section. */
export function roofingCovered(k: KitchenState): boolean {
  const broken = k.estate.roof.filter((r) => r === 'broken').length;
  if (broken === 0) return k.estate.roof.includes('new');
  const sheets = k.pantry.stock.sheets + incoming(k.pantry, 'sheets');
  const poles = k.pantry.stock.poles + incoming(k.pantry, 'poles');
  return sheets >= broken * ESTATE.roof.sheetsPerSection && poles >= broken * ESTATE.roof.polesPerSection;
}

export function rulesFor(missions: MissionState, settings: Settings, rating = 2): ArrivalRules {
  const u = unlocked(missions);
  return { menu: u.dishes, kinds: u.customers, rating, freeDal: settings.freeDal };
}

const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());
export const currentClapPhase = (start: number) => clapPhase((now() - start) / 1000);

let toastId = 0;
let cueId = 0;

export const useGame = create<GameState>((set, get) => {
  const save = () => {
    const s = get();
    const k = s.kitchen;
    writeSave(
      storage,
      makeSave(s.day, k.cash, s.missions, {
        pantry: k.pantry,
        rep: k.rep,
        chotu: k.chotu.hired,
        settings: s.settings,
        minute: s.minutes,
        stats: k.diner.stats,
        ratingAtDawn: s.ratingAtDawn,
        estate: k.estate,
      }),
    );
  };

  /** Feeds signals to the missions; pays rewards, rings Bauji, opens the next chapter, saves. */
  const progress = (hits: SignalHit[]) => {
    const s = get();
    const r = applySignals(s.missions, hits);
    if (r.state === s.missions) return;
    set({ missions: r.state });
    if (r.completed.length === 0) return;
    const reward = r.completed.reduce((sum, m) => sum + (m.good ? m.reward : 0), 0);
    let k = get().kitchen;
    // a vlogger's verdict moves the rating on its own
    const swing = r.completed.reduce((sum, m) => sum + (m.rating ? (m.good ? m.rating : -m.rating) : 0), 0);
    if (swing) k = { ...k, rep: { ...k.rep, rating: Math.max(1, Math.min(5, k.rep.rating + swing)) } };
    const lines = r.completed.flatMap((m) => (m.good ? m.done : m.doneBad ?? m.done));
    // a story choice: Malhotra calls after Bauji has had his say
    const choiceId = r.completed.find((m) => m.good && m.choice && CHOICES[m.choice as ChoiceId])?.choice as ChoiceId | undefined;
    const choiceCall: PhoneCall | undefined = choiceId ? { from: CHOICES[choiceId].from, lines: CHOICES[choiceId].lines, index: 0, choice: choiceId } : undefined;
    const call: PhoneCall = { from: 'Bauji', lines, index: 0, ...(choiceCall ? { then: choiceCall } : {}) };
    const missions = rollChapter(get().missions);
    // a mission's effect happens at the end of its scene (the neighbours are seen fixing the roof), or at once
    const effect = r.completed.find((m) => m.good && m.effect)?.effect ?? null;
    const effectScene = r.completed.find((m) => m.good && m.effect)?.scene;
    if (effect === 'neighbours_rebuild' && !(effectScene && SCENES[effectScene as SceneId])) k = { ...k, estate: neighboursRebuild(k.estate) };
    else if (effect) set({ pendingEffect: effect });
    set({ kitchen: { ...k, cash: k.cash + reward }, missions, cue: { id: ++cueId, signals: [], ui: ['mission', 'ring'] } });
    const last = r.completed[r.completed.length - 1];
    const scene = (last.good ? last.scene : last.badScene) as SceneId | undefined;
    if (scene && SCENES[scene]) get().playScene(scene, call);
    else set({ call });
    get().say(`Mission complete: ${last.title}${reward ? ` · +₹${reward}` : ''}`);
    save();
    // the next mission may already be done (the roof fell before it started, the generator is already bought)
    if (!get().missions.intro) progress(stateSignals(get().kitchen));
  };

  const spawn = (sp: Spawn) => get().spawnCustomer(sp.order, { bay: sp.bay, name: sp.name, look: sp.look, kind: sp.kind });

  const endScene = () => {
    const call = get().pendingCall;
    const effect = get().pendingEffect;
    const k = get().kitchen;
    set({
      cinematic: null,
      call,
      pendingCall: null,
      pendingEffect: null,
      ...(effect === 'neighbours_rebuild' ? { kitchen: { ...k, estate: neighboursRebuild(k.estate) } } : {}),
      ...(call ? { cue: { id: ++cueId, signals: [], ui: ['ring'] } } : {}),
    });
    if (effect) save();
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

  /** Settings and story unlocks feed the kitchen's arrival rules. */
  const syncRules = () => {
    const s = get();
    set({ kitchen: { ...s.kitchen, rules: rulesFor(s.missions, s.settings, s.kitchen.rep.rating) } });
  };

  /** A chapter that has just opened: Bauji calls with its introduction. */
  const chapterIntro = (missions: MissionState): PhoneCall | null => {
    if (!missions.intro) return null;
    return { from: 'Bauji', lines: chapterOf(missions).intro, index: 0 };
  };

  const startMissionsNow = initialMissions();
  const firstSeason = seasonOf(startMissionsNow);
  const firstKitchen = initialKitchen(STARTING_CASH, initialMinutes(), 1, {
    rules: rulesFor(startMissionsNow, DEFAULT_SETTINGS),
    season: firstSeason,
    estate: dawn(newEstate(), firstSeason === 'monsoon'),
  });

  return {
    day: 1,
    minutes: initialMinutes(),
    playing: false,
    started: TEST_MODE,
    kitchen: firstKitchen,
    missions: startMissionsNow,
    settings: DEFAULT_SETTINGS,
    focus: null,
    toast: null,
    call: null,
    cue: null,
    clapStart: 0,
    report: null,
    savedGame: readSave(storage),
    cinematic: null,
    pendingCall: null,
    pendingEffect: null,
    scenesToday: [],
    phoneOpen: false,
    ratingAtDawn: firstKitchen.rep.rating,
    traffic: newTraffic(),

    driveTraffic: (dt) => {
      const s = get();
      // the highway keeps moving behind the start screen; otherwise it pauses with the game
      if (s.started && (!s.playing || s.phoneOpen || s.report)) return;
      const traffic = stepTraffic(s.traffic, dt, laneObstacles(s.kitchen.diner.trucks), roadClosed(s.kitchen.weather));
      // which parked vehicles must wait for a gap before pulling out (only matters while one is leaving)
      const leaving = s.kitchen.diner.trucks.some((t) => t.phase === 'departing');
      const blocked = leaving ? blockedBays(traffic) : [];
      const was = s.kitchen.diner.pullOutBlocked ?? [];
      if (blocked.join() !== was.join()) {
        set({ traffic, kitchen: { ...s.kitchen, diner: { ...s.kitchen.diner, pullOutBlocked: blocked } } });
      } else set({ traffic });
    },

    tick: (dt) => {
      const s = get();
      if (!s.playing || s.phoneOpen) return;
      const minutes = advanceMinutes(s.minutes, dt);
      if (isDayOver(minutes)) {
        // close up: pay Chotu, and milk and dahi go sour overnight
        let k = s.kitchen;
        const wage = k.chotu.hired ? CHOTU.wage : 0;
        if (wage) k = { ...k, cash: k.cash - wage };
        const spoil = overnightSpoil(k.estate);
        const night = overnight(k.pantry, { dairy: spoil.dairy, meat: spoil.chicken, eggs: k.estate.fridge ? 0 : undefined });
        const stats = { ...k.diner.stats, wages: k.diner.stats.wages + wage, spoiled: night.lostValue };
        k = { ...k, pantry: night.pantry, diner: { ...k.diner, stats } };
        const reviews = k.rep.reviews.filter((r) => r.day === s.day);
        set({
          playing: false,
          kitchen: k,
          report: { day: s.day, stats, cash: k.cash, ratingFrom: s.ratingAtDawn, ratingTo: k.rep.rating, hygiene: k.rep.hygiene, reviews },
        });
        if (typeof document !== 'undefined') document.exitPointerLock?.();
        return;
      }
      if (s.cinematic) advanceScene(dt);
      const r = stepKitchen(get().kitchen, dt, minutes);
      set({ kitchen: r.state, minutes });
      // autosave on the hour, so quitting mid-day loses at most an hour
      if (Math.floor(minutes / 60) !== Math.floor(s.minutes / 60)) save();
      if (r.events.length === 0) return;
      set({ cue: { id: ++cueId, signals: r.events.map((e) => e.signal), ui: [] } });
      for (const e of r.events) if (e.message) get().say(e.message);
      progress(r.events.map((e) => ({ signal: e.signal, amount: e.amount })));
      if (r.events.some((e) => e.signal === 'rating')) syncRules();
      // a story night: the day's scene plays when the highway closes (the flood night)
      const plan = get().kitchen.weather.plan;
      if (plan.scene && r.events.some((e) => e.signal === 'road_closed') && !get().scenesToday.includes(plan.scene) && !get().cinematic && SCENES[plan.scene as SceneId]) {
        set({ scenesToday: [...get().scenesToday, plan.scene] });
        get().playScene(plan.scene as SceneId, null);
      }
    },

    setPlaying: (playing) => set({ playing }),
    setFocus: (focus) => {
      if (get().focus !== focus) set({ focus });
    },
    use: (target, clapPhaseOverride) => {
      const s = get();
      const r = interact(s.kitchen, target, { clapPhase: clapPhaseOverride ?? currentClapPhase(s.clapStart) });
      const startedClap = !s.kitchen.clap && r.state.clap;
      const signals = [...signalsFor(s.kitchen, r.state, target), ...(r.signals ?? [])];
      set({ kitchen: r.state, cue: { id: ++cueId, signals, ui: [] }, ...(startedClap ? { clapStart: now() } : {}) });
      if (r.message) get().say(r.message);
      progress(signals.map((signal) => ({ signal })));
    },
    say: (text) => set({ toast: { id: ++toastId, text } }),
    nextLine: () => {
      const c = get().call;
      if (!c) return;
      if (c.index + 1 < c.lines.length) return set({ call: { ...c, index: c.index + 1 } });
      if (c.choice) return; // waiting for an answer
      set({ call: c.then ?? null, ...(c.then ? { cue: { id: ++cueId, signals: [], ui: ['ring'] } } : {}) });
    },
    choose: (option) => {
      const c = get().call;
      if (!c?.choice || c.index + 1 < c.lines.length) return;
      const r = applyChoice(get().kitchen, c.choice, option);
      if (!r) return;
      set({
        kitchen: r.kitchen,
        call: { from: r.picked.reply.from, lines: r.picked.reply.lines, index: 0 },
        cue: { id: ++cueId, signals: [r.picked.rating >= 0 ? 'choice_good' : 'choice_bad'], ui: ['ring'] },
      });
      get().say(r.picked.message);
      syncRules();
      save();
    },

    newGame: () => {
      clearSave(storage);
      const missions = startMissions();
      const kitchen = initialKitchen(STARTING_CASH, DAY_START_MIN + 60, 1, { rules: rulesFor(missions, DEFAULT_SETTINGS) });
      set({
        started: true,
        day: 1,
        minutes: DAY_START_MIN + 60,
        kitchen,
        missions,
        settings: DEFAULT_SETTINGS,
        report: null,
        savedGame: null,
        call: null,
        ratingAtDawn: kitchen.rep.rating,
      });
      save();
      get().playScene('opening', { from: 'Bauji', lines: CHAPTER_1.intro, index: 0 });
    },
    continueGame: () => {
      const saved = get().savedGame;
      if (!saved) return get().newGame();
      const midDay = saved.minute !== undefined && saved.minute > DAY_START_MIN && !saved.missions.intro;
      const missions = midDay ? saved.missions : newDay(saved.missions);
      const intro = midDay ? null : chapterIntro(saved.missions);
      const minutes = midDay ? saved.minute! : DAY_START_MIN;
      const kitchen = initialKitchen(saved.cash, DAY_START_MIN, saved.day, {
        pantry: saved.pantry,
        rep: saved.rep,
        chotu: newChotu(saved.chotu),
        rules: rulesFor(missions, saved.settings, saved.rep.rating),
        season: seasonOf(missions),
        estate: midDay ? saved.estate : dawn(saved.estate, seasonOf(missions) === 'monsoon'),
      }, saved.day);
      // resuming mid-day: the takings so far are kept; customers who were here have gone, dishes are washed
      const resumed = midDay && saved.stats ? { ...kitchen, diner: { ...kitchen.diner, stats: saved.stats, nextArrivalMin: minutes + 5 } } : kitchen;
      set({
        started: true,
        day: saved.day,
        minutes,
        kitchen: resumed,
        missions,
        settings: saved.settings,
        report: null,
        ratingAtDawn: midDay ? saved.ratingAtDawn ?? kitchen.rep.rating : kitchen.rep.rating,
        ...(intro ? { call: intro, cue: { id: ++cueId, signals: [], ui: ['ring'] } } : {}),
      });
    },

    startNextDay: () => {
      const s = get();
      const day = s.day + 1;
      const missions = newDay(s.missions);
      const intro = chapterIntro(s.missions);
      const k = initialKitchen(s.kitchen.cash, DAY_START_MIN, day, {
        pantry: s.kitchen.pantry,
        rep: s.kitchen.rep,
        chotu: s.kitchen.chotu,
        rules: rulesFor(missions, s.settings, s.kitchen.rep.rating),
        season: seasonOf(missions),
        estate: dawn(s.kitchen.estate, seasonOf(missions) === 'monsoon'),
      }, day);
      set({
        day,
        minutes: DAY_START_MIN,
        report: null,
        scenesToday: [],
        missions,
        ratingAtDawn: k.rep.rating,
        kitchen: { ...k, dal: freshDal(), diner: { ...k.diner, stats: emptyStats() } },
        ...(intro ? { call: intro, cue: { id: ++cueId, signals: [], ui: ['ring'] } } : {}),
      });
      save();
    },

    spawnCustomer: (order, opts) => {
      const k = get().kitchen;
      const r = seatCustomer(k.diner, fullOrder(order), SEAT_COUNT, opts);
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

    setPhone: (open) => {
      if (get().cinematic || get().report) return;
      set({ phoneOpen: open });
    },
    orderSupply: (item, express = false) => {
      const s = get();
      const k = s.kitchen;
      if (ITEMS[item].needsFridge && !k.estate.fridge) {
        get().say(`${ITEMS[item].name} needs a fridge. Buy one first (Upgrades)`);
        set({ cue: { id: ++cueId, signals: ['fail'], ui: [] } });
        return;
      }
      if (ITEMS[item].needsGenerator && !k.estate.generator.owned) {
        get().say('Buy a generator before ordering diesel (Upgrades)');
        set({ cue: { id: ++cueId, signals: ['fail'], ui: [] } });
        return;
      }
      const r = placeOrder(k.pantry, item, express, k.cash, s.day, s.minutes);
      get().say(r.message);
      if (!r.ok) {
        set({ cue: { id: ++cueId, signals: ['fail'], ui: [] } });
        return;
      }
      set({ kitchen: spend({ ...k, pantry: r.pantry }, r.cost), cue: { id: ++cueId, signals: ['ordered'], ui: [] } });
      progress([{ signal: 'ordered' }]);
      if ((item === 'sheets' || item === 'poles') && roofingCovered(get().kitchen)) progress([{ signal: 'roofing_ordered' }]);
    },
    buyUpgrade: (u) => {
      const s = get();
      const k = s.kitchen;
      const info = ESTATE.upgrades[u];
      if (seasonOf(s.missions) !== 'monsoon') return get().say('Not yet. Bauji says save your money');
      if (owns(k.estate, u)) return get().say(`You already have the ${info.name.toLowerCase()}`);
      if (k.cash < info.price) {
        set({ cue: { id: ++cueId, signals: ['fail'], ui: [] } });
        return get().say(`Not enough cash. ${info.name} costs ₹${info.price.toLocaleString('en-IN')}`);
      }
      const signal = u === 'generator' ? 'bought_generator' : u === 'fridge' ? 'bought_fridge' : 'built_walls';
      set({ kitchen: spend({ ...k, estate: buy(k.estate, u) }, info.price), cue: { id: ++cueId, signals: [signal], ui: [] } });
      get().say(u === 'walls' ? 'The masons have built the brick walls!' : `${info.name} delivered and installed`);
      progress([{ signal }]);
      save();
    },
    setRaju: (litres) => {
      const k = get().kitchen;
      set({ kitchen: { ...k, pantry: setRajuLitres(k.pantry, litres) } });
    },
    hireChotu: () => {
      const s = get();
      const k = s.kitchen;
      if (k.chotu.hired) return;
      if (!unlocked(s.missions).staff) return get().say('Bauji says: first learn the work yourself');
      if (k.cash < CHOTU.hireCost) return get().say(`Chotu wants ₹${CHOTU.hireCost} advance`);
      // the advance is a staff cost, not supplies
      const stats = { ...k.diner.stats, wages: k.diner.stats.wages + CHOTU.hireCost };
      set({
        kitchen: { ...k, cash: k.cash - CHOTU.hireCost, chotu: newChotu(true), diner: { ...k.diner, stats } },
        cue: { id: ++cueId, signals: ['hired'], ui: [] },
      });
      get().say(`Chotu hired! ₹${CHOTU.hireCost} advance, ₹${CHOTU.wage} a day`);
      progress([{ signal: 'hired' }]);
      save();
    },
    setFreeDal: (on) => {
      set({ settings: { ...get().settings, freeDal: on } });
      syncRules();
      get().say(on ? 'Free dal for truckers, like Bauji always did' : 'Dal is ₹30 again');
    },
  };
});


// Test hook: ?shot exposes the store so headless scripts can drive the game.
if (typeof window !== 'undefined' && TEST_MODE) {
  (window as unknown as { __game: typeof useGame }).__game = useGame;
}

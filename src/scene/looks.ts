// What each person looks like: skin, clothes, hair, headwear and accessories, chosen
// deterministically from a seed so a customer keeps their look from arrival to departure.
import type { Look, PersonModel } from './People';

const pick = <T,>(list: T[], seed: number, salt = 0) => list[Math.abs(Math.floor(seed * 7919 + salt * 104729)) % list.length];
const chance = (seed: number, salt: number, p: number) => ((Math.abs(Math.floor(seed * 7919 + salt * 15485863)) % 1000) / 1000) < p;

export const SKINS = ['#7a4b2f', '#8d5a3b', '#9c6a45', '#a87250', '#b07b55', '#c18a62'];
const HAIR = ['#1c1714', '#241a12', '#2e2118', '#120e0b'];
const GREY = ['#8f8a85', '#b5b0aa', '#d6d2cc'];
const TURBANS = ['#e67e22', '#c0392b', '#f1c40f', '#8e44ad', '#16a085', '#d35400', '#1a237e', '#fafafa', '#ff7043'];
const KURTAS = ['#3d6fb6', '#6d4c41', '#2e7d32', '#455a64', '#7b1fa2', '#b0bec5', '#f5f5f5', '#8d6e63', '#37474f'];
const PAJAMAS = ['#e9e4d8', '#f5f5f5', '#d7ccc8', '#bdbdbd'];
const SHIRTS = ['#e8e2d0', '#90caf9', '#c5e1a5', '#ffe082', '#b0bec5', '#f8bbd0', '#ffffff'];
const TROUSERS = ['#3b3f4a', '#5d4037', '#263238', '#795548', '#455a64'];
const SUITS = ['#c2185b', '#00897b', '#5e35b1', '#ef6c00', '#2e7d32', '#ad1457', '#1565c0', '#f9a825'];
const DUPATTAS = ['#ffb300', '#f48fb1', '#80deea', '#fff176', '#ce93d8', '#ffccbc', '#c5e1a5'];
const SALWARS = ['#f3e5f5', '#fff8e1', '#e0f2f1', '#fce4ec', '#ede7f6'];
const TEES = ['#1e88e5', '#43a047', '#e53935', '#fdd835', '#212121', '#8e24aa', '#ff7043', '#00acc1'];
const JEANS = ['#34495e', '#2c3e50', '#1f3a5f', '#4a6fa5'];

/** A trucker: turban or bare head or a woollen cap; full beard or moustache; maybe a belly and a waistcoat. */
export function truckerLook(seed: number): Look {
  const older = chance(seed, 1, 0.3);
  const head = pick(['turban', 'turban', 'turban', 'hair_short', 'cap'], seed, 2);
  const facial = head === 'turban' ? pick(['beard_full', 'beard_full', 'moustache'], seed, 3) : pick(['moustache', 'moustache', 'beard_full', ''], seed, 3);
  const show = [head, facial];
  if (chance(seed, 4, 0.45)) show.push('belly');
  if (chance(seed, 5, 0.3)) show.push('waistcoat');
  if (chance(seed, 6, 0.4)) show.push('watch');
  return {
    show: show.filter(Boolean),
    skin: pick(SKINS, seed, 7),
    hair: older ? pick(GREY, seed, 8) : pick(HAIR, seed, 8),
    head: pick(TURBANS, seed, 9),
    top: pick(KURTAS, seed, 10),
    legs: pick(PAJAMAS, seed, 11),
  };
}

export function manLook(seed: number): Look {
  const show = [pick(['hair_short', 'hair_side'], seed, 1)];
  if (chance(seed, 2, 0.6)) show.push('moustache');
  if (chance(seed, 3, 0.35)) show.push('glasses');
  if (chance(seed, 4, 0.5)) show.push('watch');
  return { show, skin: pick(SKINS, seed, 5), hair: chance(seed, 6, 0.2) ? pick(GREY, seed, 6) : pick(HAIR, seed, 6), top: pick(SHIRTS, seed, 7), legs: pick(TROUSERS, seed, 8) };
}

export function womanLook(seed: number): Look {
  const show = ['dupatta', pick(['hair_braid', 'hair_bun'], seed, 1), 'bangles'];
  if (chance(seed, 2, 0.7)) show.push('earrings');
  if (chance(seed, 3, 0.5)) show.push('bindi');
  if (chance(seed, 4, 0.3)) show.push('nosepin');
  if (chance(seed, 5, 0.2)) show.push('glasses');
  return { show, skin: pick(SKINS, seed, 6), hair: pick(HAIR, seed, 7), top: pick(SUITS, seed, 8), head: pick(DUPATTAS, seed, 9), legs: pick(SALWARS, seed, 10), trim: '#d9b44a' };
}

export function kidLook(seed: number): Look {
  const girl = chance(seed, 1, 0.5);
  return {
    show: [girl ? 'hair_pigtails' : pick(['hair_short', 'hair_messy'], seed, 2)],
    skin: pick(SKINS, seed, 3),
    hair: pick(HAIR, seed, 4),
    top: pick(TEES, seed, 5),
    legs: pick(['#5d4037', '#1565c0', '#c2185b', '#2e7d32'], seed, 6),
    headScale: 1.32,
  };
}

export function studentLook(seed: number): Look {
  const show = [pick(['cap', 'hair_messy', 'hair_short', 'hair_side'], seed, 1), 'backpack'];
  if (chance(seed, 2, 0.35)) show.push('glasses');
  return { show, skin: pick(SKINS, seed, 3), hair: pick(HAIR, seed, 4), top: pick(TEES, seed, 5), head: pick(TEES, seed, 6), legs: pick(JEANS, seed, 7) };
}

/** Tasty Tanu: white kurti, pink dupatta, sunglasses pushed up, phone always out. */
export const VLOGGER: Look = {
  show: ['dupatta', 'hair_bun', 'earrings', 'sunglasses', 'phone', 'bangles', 'nosepin'],
  skin: '#b07b55',
  hair: '#2a1d14',
  top: '#fafafa',
  head: '#ec407a',
  legs: '#f8bbd0',
  trim: '#ec407a',
};

/** Ballu Paaji: orange pagri, white kurta, grey-flecked beard, a proud belly. */
export const BALLU: Look = { show: ['turban', 'beard_full', 'belly', 'waistcoat', 'watch'], skin: '#9c6a45', hair: '#6d6862', head: '#ff6f00', top: '#f5f5f5', legs: '#f5f5f5' };

/** Raju Doodhwala: all in white, with a white pagri and a big moustache. */
export const RAJU_LOOK: Look = { show: ['turban', 'moustache'], skin: '#8d5a3b', hair: '#3b3330', head: '#fafafa', top: '#fafafa', legs: '#fafafa' };

/** Chotu: vest, shorts, messy hair, red gamchha on the shoulder. */
export const CHOTU_LOOK: Look = { show: ['hair_messy', 'gamchha'], skin: '#8d5c3a', hair: '#1c1714', head: '#d32f2f' };

export type Member = { model: PersonModel; scale: number; look: Look };

/** People who only appear in cinematic scenes, by name (content/scenes.json refers to these). */
export const SCENE_LOOKS: Record<string, Member> = {
  // the neighbours who rebuild the roof
  gurnam: { model: 'trucker', scale: 1, look: { show: ['turban', 'beard_full', 'belly'], skin: '#8d5a3b', hair: '#2e2118', head: '#1a237e', top: '#6d4c41', legs: '#e9e4d8' } },
  sharma1: { model: 'person_student', scale: 0.98, look: { ...studentLook(41), show: ['hair_messy'], top: '#43a047' } },
  sharma2: { model: 'person_student', scale: 1.02, look: { ...studentLook(42), show: ['hair_side'], top: '#e53935' } },
  kartar: { model: 'trucker', scale: 0.97, look: { show: ['turban', 'beard_full'], skin: '#9c6a45', hair: '#d6d2cc', head: '#fafafa', top: '#f5f5f5', legs: '#f5f5f5' } },
  // the chain's land agent: a grey suit, glasses, phone in hand
  malhotra: { model: 'person_man', scale: 1, look: { show: ['hair_side', 'moustache', 'glasses', 'watch', 'phone'], skin: '#b07b55', hair: '#1c1714', top: '#5b6168', legs: '#3b3f4a' } },
  // drivers stranded by the flood
  stranded1: { model: 'trucker', scale: 1, look: truckerLook(101) },
  stranded2: { model: 'trucker', scale: 1, look: truckerLook(202) },
  stranded3: { model: 'trucker', scale: 1, look: truckerLook(303) },
  stranded4: { model: 'person_man', scale: 1, look: manLook(404) },
};

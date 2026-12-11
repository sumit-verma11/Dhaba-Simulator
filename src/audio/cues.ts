// Which sound each gameplay signal makes. Pure mapping, unit-tested.
import type { Signal } from '../game/signals';
import type { SoundName } from './engine';

const CUES: Partial<Record<Signal, SoundName>> = {
  pickup: 'pickup',
  putdown: 'pickup',
  ingredient: 'plop',
  flame_on: 'ignite',
  flame_off: 'click',
  poured: 'pour',
  clap_good: 'clap',
  stroke_roll: 'roll',
  stroke_churn: 'churn',
  clap_miss: 'miss',
  slap: 'slap',
  perfect_roti: 'success',
  pull_roti: 'scrape',
  dal_served: 'ladle',
  tadka: 'sizzle',
  batch: 'ladle',
  served_item: 'clink',
  order_complete: 'success',
  boiling: 'bubble',
  spilled: 'spill',
  roti_burnt: 'miss',
  arrived: 'horn',
  horn_wait: 'horn',
  parked: 'brake',
  departed: 'engine',
  angry: 'grumble',
  paid: 'coins',
  cleared: 'clink',
  washed: 'splash',
  chai_cold: 'miss',
  food_cold: 'miss',
  queued: 'grumble',
  stuffed: 'plop',
  paratha_on: 'sizzle',
  flipped: 'slap',
  ghee: 'sizzle',
  butter: 'plop',
  perfect_roll: 'success',
  paratha_ready: 'bubble',
  paratha_burnt: 'miss',
  curd_in: 'plop',
  churned: 'churn',
  lassi_poured: 'pour',
  malai: 'plop',
  ordered: 'notify',
  delivered: 'notify',
  raju: 'scooter',
  hired: 'success',
  gas_out: 'miss',
  low_stock: 'notify',
};

/** Sounds for a batch of signals, without repeats. `fail` stays silent. */
export function soundsFor(signals: Signal[]): SoundName[] {
  const out: SoundName[] = [];
  for (const s of signals) {
    const name = CUES[s];
    if (name && !out.includes(name)) out.push(name);
  }
  return out;
}

// Gameplay signals: small named facts about what just happened.
// Sound and missions both listen to these. Pure, derived by diffing state.
import type { KitchenState, Target } from './kitchen';

export type Signal =
  | 'pickup'
  | 'putdown'
  | 'ingredient'
  | 'flame_on'
  | 'flame_off'
  | 'poured'
  | 'clap_good'
  | 'stroke_roll'
  | 'stroke_churn'
  | 'clap_miss'
  | 'slap'
  | 'perfect_roti'
  | 'pull_roti'
  | 'dal_served'
  | 'tadka'
  | 'batch'
  | 'served_item'
  | 'order_complete'
  | 'thali_served'
  | 'fail'
  | 'cleared'
  | 'washed'
  | 'stuffed'
  | 'paratha_on'
  | 'flipped'
  | 'ghee'
  | 'butter'
  | 'perfect_roll'
  | 'paratha_cooked'
  | 'perfect_paratha'
  | 'curd_in'
  | 'churned'
  | 'lassi_poured'
  | 'malai'
  // from the phone
  | 'ordered'
  | 'hired'
  // from the simulation tick
  | 'chai_cold'
  | 'food_cold'
  | 'queued'
  | 'seated'
  | 'paratha_ready'
  | 'paratha_burnt'
  | 'gas_out'
  | 'delivered'
  | 'raju'
  | 'low_stock'
  | 'review'
  | 'rating'
  | 'vip_done'
  | 'family_served'
  | 'student_served'
  | 'chotu'
  | 'boiling'
  | 'spilled'
  | 'roti_ready'
  | 'roti_burnt'
  | 'dal_ready'
  | 'arrived'
  | 'parked'
  | 'departed'
  | 'horn_wait'
  // monsoon: weather and the estate
  | 'rain_start'
  | 'rain_stop'
  | 'downpour'
  | 'lightning'
  | 'thunder'
  | 'power_cut'
  | 'power_back'
  | 'flood_rising'
  | 'road_closed'
  | 'road_open'
  | 'roof_collapsed'
  | 'diesel_out'
  | 'flood_survived'
  | 'flood_lost'
  | 'floods'
  | 'soaked'
  | 'served_in_rain'
  | 'stranded_served'
  | 'served_on_generator'
  | 'nail_bent'
  | 'nailed'
  | 'roof_fixed'
  | 'ladder'
  | 'refuelled'
  | 'generator_on'
  | 'generator_off'
  | 'generator_cough'
  | 'bought_generator'
  | 'bought_fridge'
  | 'built_walls'
  | 'roofing_ordered'
  | 'choice_good'
  | 'choice_bad'
  // non-veg
  | 'whisked'
  | 'stroke_hammer'
  | 'stroke_whisk'
  | 'chicken_in'
  | 'curry_served'
  | 'stirred'
  | 'onions_in'
  | 'egg_crack'
  | 'omelette_poured'
  | 'omelette_plated'
  | 'omelette_served'
  | 'curry_catching'
  | 'onions_golden'
  | 'curry_burnt'
  | 'curry_ready'
  | 'flip_omelette'
  | 'omelette_burning'
  | 'angry'
  | 'paid';

export const PERFECT_FLAT = 0.85;

/** What happened when the player used `target`, judged by comparing states. */
export function signalsFor(before: KitchenState, after: KitchenState, target: Target): Signal[] {
  const out: Signal[] = [];
  if (before === after) return ['fail'];

  // rhythm minigames: clapping roti, rolling paratha, churning lassi
  if (before.clap && after.clap && after.clap.scores.length > before.clap.scores.length) {
    const good = after.clap.scores[after.clap.scores.length - 1] >= 0.4;
    const kind = after.clap.kind ?? 'roti';
    out.push(
      !good
        ? 'clap_miss'
        : kind === 'paratha'
          ? 'stroke_roll'
          : kind === 'lassi'
            ? 'stroke_churn'
            : kind === 'hammer'
              ? 'stroke_hammer'
              : kind === 'whisk'
                ? 'stroke_whisk'
                : 'clap_good',
    );
    return out;
  }
  if (before.clap && !after.clap && (before.clap.kind ?? 'roti') !== 'roti') {
    const k = before.clap.kind;
    out.push(k === 'lassi' ? 'stroke_churn' : k === 'hammer' ? 'stroke_hammer' : k === 'whisk' ? 'stroke_whisk' : 'stroke_roll');
    return out;
  }
  if (before.clap && !after.clap) {
    const last = after.tandoor.rotis[after.tandoor.rotis.length - 1];
    out.push('slap');
    if (last && last.flat >= PERFECT_FLAT) out.push('perfect_roti');
    return out;
  }

  // ingredients and flame
  const ingredientAdded = Object.keys(after.pan.contents).some(
    (k) => after.pan.contents[k as keyof typeof after.pan.contents] && !before.pan.contents[k as keyof typeof before.pan.contents],
  );
  if (ingredientAdded) out.push('ingredient');
  if (!before.matka.sugar && after.matka.sugar) out.push('ingredient');
  if (!before.pan.flame && after.pan.flame) out.push('flame_on');
  if (before.pan.flame && !after.pan.flame) out.push('flame_off');
  if (before.held?.kind === 'glass' && after.held?.kind === 'chai') out.push('poured');

  // tandoor and dal
  if (after.tandoor.rotis.length < before.tandoor.rotis.length) out.push('pull_roti');
  if (before.held?.kind === 'thali' && after.held?.kind === 'thali' && before.held.dal === null && after.held.dal !== null) {
    out.push('dal_served');
  }
  if (!before.dal.tadka && after.dal.tadka) out.push('tadka');
  if (before.dal.cookingSec === 0 && after.dal.cookingSec > 0) out.push('batch');

  // paratha and lassi
  if (before.held?.kind === 'dough' && after.held?.kind === 'stuffed') out.push('stuffed');
  if (after.tawa.parathas.length > before.tawa.parathas.length) out.push('paratha_on');
  if (target === 'tawa' && !before.held && after.tawa !== before.tawa && after.tawa.parathas.length === before.tawa.parathas.length) out.push('flipped');
  if (target === 'ghee' && after.tawa !== before.tawa) out.push('ghee');
  if (before.held?.kind === 'thali' && after.held?.kind === 'thali' && !before.held.butter && after.held.butter) out.push('butter');
  if (!before.matka.curd && after.matka.curd) out.push('curd_in');
  if (before.held?.kind === 'glass' && after.held?.kind === 'lassi') out.push('lassi_poured');
  if (before.held?.kind === 'lassi' && after.held?.kind === 'lassi' && !before.held.malai && after.held.malai) out.push('malai');
  if (target === 'tawa' && before.held?.kind === 'thali' && after.tawa.parathas.length < before.tawa.parathas.length) out.push('pull_roti');

  // serving
  if (target.startsWith('seat') && before.diner !== after.diner) {
    out.push('served_item');
    const was = before.diner.customers;
    const done = after.diner.customers.some(
      (c) => c.phase === 'eating' && was.find((w) => w.id === c.id)?.phase === 'waiting',
    );
    if (done) out.push('order_complete');
    if (before.held?.kind === 'thali' && before.held.roti.length > 0 && before.held.dal !== null) {
      const leftover = after.held?.kind === 'thali' ? after.held : null;
      if (!leftover || leftover.dal === null) out.push('thali_served');
    }
  }

  // dishes
  const washed = after.dishes.thalis + after.dishes.glasses > before.dishes.thalis + before.dishes.glasses && target === 'sink';
  if (washed) out.push('washed');
  if (before.held === null && after.held?.kind === 'dirty') out.push('cleared');

  // picking up and putting down
  if (out.length === 0) {
    if (!before.held && after.held) out.push('pickup');
    else if (before.held && !after.held) out.push('putdown');
  }
  return out.length ? out : ['fail'];
}

import { describe, expect, it } from 'vitest';
import { menuEconomics, servingCost } from '../src/game/economy';
import { arrivalRate } from '../src/game/customers';
import { DAY_START_MIN, DAY_END_MIN } from '../src/game/time';
import { RAJU } from '../src/game/pantry';
import { CHOTU } from '../src/game/staff';

describe('economy balance', () => {
  it('every dish makes money, with at least a 30% margin', () => {
    for (const line of menuEconomics()) {
      expect(line.margin, `${line.dish}: ₹${line.cost} to make, sells at ₹${line.price}`).toBeGreaterThanOrEqual(30);
    }
  });

  it('chai costs more than nothing but under ₹11 a glass', () => {
    expect(servingCost('chai')).toBeGreaterThan(5);
    expect(servingCost('chai')).toBeLessThan(11);
  });

  it('a well-run day at 3 stars brings enough customers to cover Raju and Chotu', () => {
    let customers = 0;
    for (let m = DAY_START_MIN; m < DAY_END_MIN; m += 1) customers += arrivalRate(m, 3) / 60;
    expect(customers).toBeGreaterThan(25);
    expect(customers).toBeLessThan(70);
    // an average order of about ₹45 at a ~45% margin, against the fixed daily costs
    const grossProfit = customers * 45 * 0.45;
    expect(grossProfit).toBeGreaterThan(RAJU.litres * RAJU.price + CHOTU.wage);
  });
});

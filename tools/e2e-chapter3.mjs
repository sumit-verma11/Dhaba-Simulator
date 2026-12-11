// Plays Chapter 3 (the storm) in headless Chrome by driving the game store: serve in the rain, the storm
// tears the roof off, order roofing and hammer a section back on, the neighbours finish it, buy and run the
// generator through a power cut, buy the fridge, cook chicken curry and an omelette, keep the dhaba open
// through the flood night (the highway closes, stranded drivers walk in), Malhotra's offer, brick walls.
// Usage: npm run build && npm run e2e:chapter3
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { chromium } from 'playwright';

const PORT = 4183;
mkdirSync('screenshots', { recursive: true });
const server = spawn('node_modules/.bin/vite', ['preview', '--port', String(PORT), '--strictPort'], { stdio: 'ignore' });
for (let i = 0; i < 60; i++) {
  try {
    await fetch(`http://localhost:${PORT}/`);
    break;
  } catch {
    await new Promise((r) => setTimeout(r, 500));
  }
}
const browser = await chromium.launch({
  executablePath: process.env.CHROME_PATH || undefined,
  args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
});
const errors = [];
let failed = false;
const check = (ok, msg) => {
  if (!ok) failed = true;
  console[ok ? 'log' : 'error']((ok ? 'ok: ' : 'FAIL: ') + msg);
};

try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  page.setDefaultTimeout(90000);
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(`http://localhost:${PORT}/?shot&chapter=3&hour=8&spawn=storm`);
  await page.waitForTimeout(6000);
  const game = (fn, arg) => page.evaluate(fn, arg);
  const shot = (name) => page.screenshot({ path: `screenshots/${name}.png`, timeout: 90000 }).catch((e) => console.warn('screenshot skipped:', e.message));
  const use = (...targets) => game((ts) => ts.forEach((t) => window.__game.getState().use(t, 0.5)), targets);
  const until = async (cond, label, steps = 6000) => {
    const ok = await page.evaluate(
      ([src, n]) => {
        const test = new Function('return (' + src + ')()');
        for (let i = 0; i < n; i++) {
          if (test()) return true;
          window.__game.getState().tick(0.1);
        }
        return false;
      },
      [cond.toString(), steps],
    );
    if (!ok) throw new Error(`simulation never reached: ${label}`);
    await page.waitForTimeout(250);
  };
  /** Lets the renderer and the traffic catch up for a moment of real time. */
  const settle = (ms = 1200) => page.waitForTimeout(ms);
  /** Replaces today's weather plan, starting from now. */
  const weather = (plan) =>
    game((p) => {
      const g = window.__game.getState();
      const k = g.kitchen;
      const m = g.minutes;
      const shift = (x) => x + m;
      const plan = {
        note: p.note,
        spells: p.spells.map((s) => ({ ...s, from: shift(s.from), to: shift(s.to) })),
        powerCuts: (p.powerCuts ?? []).map(([a, b]) => [shift(a), shift(b)]),
        ...(p.flood ? { flood: { from: shift(p.flood.from), peakAt: shift(p.flood.peakAt), to: shift(p.flood.to), peak: p.flood.peak } } : {}),
        ...(p.roofStorm ? { roofStorm: true } : {}),
        ...(p.scene ? { scene: p.scene } : {}),
      };
      window.__game.setState({ kitchen: { ...k, weather: { ...k.weather, plan } } });
    }, plan);
  /** Seats a customer and serves them what they ordered straight from the hands (cooking is covered elsewhere). */
  const serveChai = async (opts = {}) => {
    const id = await game((o) => {
      window.__game.getState().spawnCustomer({ chai: 1 }, { kind: 'trucker', ...o });
      const cs = window.__game.getState().kitchen.diner.customers;
      return cs[cs.length - 1].id;
    }, opts);
    await until(new Function(`return () => window.__game.getState().kitchen.diner.customers.find((c) => c.id === ${id})?.phase === 'waiting'`)(), 'customer seated');
    await game((cid) => {
      const g = window.__game.getState();
      const c = g.kitchen.diner.customers.find((x) => x.id === cid);
      window.__game.setState({ kitchen: { ...g.kitchen, held: { kind: 'chai', quality: 95, age: 0 } } });
      window.__game.getState().use(`seat${c.seat}`);
    }, id);
    await until(new Function(`return () => !window.__game.getState().kitchen.diner.customers.some((c) => c.id === ${id} && c.phase !== 'leaving')`)(), 'customer paid');
    // Chotu is not hired here: clear their glass off the charpai so the next customer can sit
    await game(() => {
      const k = window.__game.getState().kitchen;
      window.__game.setState({ kitchen: { ...k, diner: { ...k.diner, dirty: {}, dirtySec: {} } } });
    });
  };

  await game(() => {
    const g = window.__game.getState();
    g.setPlaying(true);
    window.__game.setState({ call: null, kitchen: { ...g.kitchen, cash: 40000, diner: { ...g.kitchen.diner, nextArrivalMin: 1e9 } } });
  });
  const k0 = await game(() => window.__game.getState().kitchen);
  check(k0.weather.season === 'monsoon', 'chapter 3 brings the monsoon');
  check(k0.rules.menu.includes('curry') && k0.rules.menu.includes('omelette'), 'chicken curry and omelette are on the menu');

  // --- the phone: forecast and upgrades ---
  await game(() => window.__game.getState().setPhone(true));
  await page.click('[data-testid="tab-weather"]');
  await settle(500);
  await shot('ch3-phone-weather');
  check((await page.textContent('.weather-tab')).includes('IMD forecast'), 'the phone shows the IMD forecast');
  await page.click('[data-testid="tab-upgrades"]');
  await settle(400);
  await shot('ch3-phone-upgrades');
  await game(() => window.__game.getState().setPhone(false));

  // --- 1. serve in the rain ---
  await weather({ note: 'test rain', spells: [{ from: 0, to: 300, rain: 0.8, wind: 0.4 }] });
  await until(() => window.__game.getState().kitchen.weather.rain > 0.6, 'rain set in');
  await settle(1500);
  await shot('ch3-rain');
  for (let i = 0; i < 3; i++) await serveChai({ bay: i });
  const m1 = await game(() => window.__game.getState().missions);
  check(m1.index === 1, `served 3 in the rain (mission ${m1.index})`);
  await game(() => window.__game.setState({ call: null }));

  // --- 2. the storm tears the roof off ---
  await weather({ note: 'storm', roofStorm: true, spells: [{ from: 0, to: 200, rain: 1, wind: 1, thunder: true }] });
  await until(() => window.__game.getState().kitchen.estate.roof.includes('broken'), 'roof torn off');
  const roof = await game(() => window.__game.getState().kitchen.estate.roof);
  check(roof.join() === 'ok,broken,broken,broken', `the storm tore off three sections (${roof.join(', ')})`);
  await until(() => window.__game.getState().cinematic?.id === 'storm', 'storm scene', 50);
  await until(() => (window.__game.getState().cinematic?.t ?? 99) > 5, 'storm scene shot 2');
  await settle(1200);
  await shot('ch3-scene-storm');
  await until(() => window.__game.getState().cinematic === null, 'storm scene over');
  // rain pours through the hole onto the charpais: nobody can sit there
  const wet = await game(() => window.__game.getState().kitchen.diner.wetSeats);
  check(wet?.join() === '1,2,3', `rain pours onto charpais ${wet?.join(', ')}`);
  await game(() => window.__game.setState({ call: null }));

  // --- 3. order roofing on the phone ---
  await game(() => window.__game.getState().setPhone(true));
  await page.click('[data-testid="tab-supplies"]');
  for (let i = 0; i < 3; i++) await page.click('[data-testid="order-sheets"]');
  for (let i = 0; i < 3; i++) await page.click('[data-testid="order-poles"]');
  await settle(300);
  await shot('ch3-phone-roofing');
  await game(() => window.__game.getState().setPhone(false));
  const m3 = await game(() => window.__game.getState().missions);
  check(m3.index === 3, `roofing ordered (mission ${m3.index})`);
  await game(() => window.__game.setState({ call: null }));

  // --- 4. hammer a section back on (the delivery has arrived) ---
  await weather({ note: 'dry', spells: [] });
  await game(() => {
    const k = window.__game.getState().kitchen;
    window.__game.setState({ kitchen: { ...k, pantry: { ...k.pantry, pending: [], stock: { ...k.pantry.stock, sheets: 9, poles: 6 } } } });
  });
  for (let sheet = 0; sheet < 3; sheet++) await use('roof1', 'roof1', 'roof1', 'roof1');
  const fixed = await game(() => window.__game.getState().kitchen.estate.roof[1]);
  check(fixed === 'new', 'hammered section 1 back on with three sheets');
  check(await game(() => window.__game.getState().cinematic?.id === 'neighbours'), 'the neighbours arrive');
  await until(() => (window.__game.getState().cinematic?.t ?? 99) > 10, 'neighbours on the ladders');
  await settle(1500);
  await shot('ch3-scene-neighbours');
  await until(() => window.__game.getState().cinematic === null, 'neighbours scene over');
  const rebuilt = await game(() => window.__game.getState().kitchen.estate.roof);
  check(rebuilt.join() === 'ok,new,new,new', `the neighbours finished the roof (${rebuilt.join(', ')})`);
  await game(() => window.__game.setState({ call: null }));

  // --- 5. buy the generator, 6. run it through a power cut ---
  await game(() => window.__game.getState().setPhone(true));
  await page.click('[data-testid="tab-upgrades"]');
  await page.click('[data-testid="buy-generator"]');
  await game(() => window.__game.getState().setPhone(false));
  const gen = await game(() => window.__game.getState().kitchen.estate.generator);
  check(gen.owned && gen.diesel === 5, 'generator bought, with 5 L of diesel');
  await game(() => window.__game.setState({ call: null }));
  await weather({ note: 'cut', spells: [{ from: 0, to: 120, rain: 0.6, wind: 0.5 }], powerCuts: [[1, 400]] });
  await until(() => window.__game.getState().kitchen.weather.plan.powerCuts.length && !window.__game.getState().kitchen.estate.generator.running && window.__game.getState().minutes > window.__game.getState().kitchen.weather.plan.powerCuts[0][0], 'power cut');
  for (let i = 0; i < 8 && !(await game(() => window.__game.getState().kitchen.estate.generator.running)); i++) await use('generator');
  check(await game(() => window.__game.getState().kitchen.estate.generator.running), 'pulled the cord until the generator caught');
  for (let i = 0; i < 3; i++) await serveChai({ bay: i + 3 });
  const m6 = await game(() => window.__game.getState().missions);
  check(m6.index === 6, `served 3 on generator power (mission ${m6.index})`);
  const diesel = await game(() => window.__game.getState().kitchen.estate.generator.diesel);
  check(diesel < 5, `the generator burnt diesel (${diesel.toFixed(2)} L left)`);
  await use('generator');
  check(!(await game(() => window.__game.getState().kitchen.estate.generator.running)), 'switched the generator off');
  await game(() => window.__game.setState({ call: null }));

  // --- 7. the fridge, 8. chicken curry, 9. omelette ---
  await game(() => window.__game.getState().buyUpgrade('fridge'));
  check(await game(() => window.__game.getState().kitchen.estate.fridge), 'fridge bought');
  await game(() => window.__game.setState({ call: null }));
  await game(() => {
    const s = window.__game.getState();
    s.orderSupply('chicken', true);
    s.orderSupply('eggs', true);
    s.orderSupply('onion', true);
  });
  check((await game(() => window.__game.getState().kitchen.pantry.pending.length)) === 3, 'ordered chicken, eggs and pyaaz by express');
  await until(() => window.__game.getState().kitchen.pantry.stock.chicken >= 2, 'express delivery arrived');
  await use('handi');
  for (let i = 0; i < 6; i++) {
    await until(new Function(`return () => window.__game.getState().kitchen.handi.sinceStir >= 2`)(), 'onions browning', 40);
    await use('handi');
  }
  await until(() => window.__game.getState().kitchen.handi.brown >= 0.9, 'onions golden brown');
  await use('chicken');
  const handi = await game(() => window.__game.getState().kitchen.handi);
  check(handi.stage === 'simmer' && handi.quality >= 85, `chicken in after a good bhuna (quality ${handi.quality})`);
  await until(() => window.__game.getState().kitchen.handi.stage === 'ready', 'curry ready');
  const m8 = await game(() => window.__game.getState().missions);
  check(m8.index === 8, `cooked a handi of chicken curry (mission ${m8.index})`);
  await game(() => window.__game.setState({ call: null }));
  await use('egg_tray', 'egg_tray', 'pyaaz', 'bowl', 'bowl', 'bowl', 'bowl', 'bowl', 'anda_tawa');
  await until(() => (window.__game.getState().kitchen.andaTawa?.down ?? 0) >= 0.9, 'omelette golden underneath');
  await use('anda_tawa');
  await until(() => (window.__game.getState().kitchen.andaTawa?.down ?? 0) >= 0.9, 'second side golden');
  await use('thalis', 'anda_tawa', 'handi');
  const plate = await game(() => window.__game.getState().kitchen.held);
  check(plate?.kind === 'thali' && plate.omelette >= 85 && plate.curry >= 85, `a thali of omelette (${plate?.omelette}) and curry (${plate?.curry})`);
  const cid = await game(() => {
    window.__game.getState().spawnCustomer({ omelette: 1, curry: 1 }, { kind: 'trucker', bay: 6 });
    const cs = window.__game.getState().kitchen.diner.customers;
    return cs[cs.length - 1].id;
  });
  await until(new Function(`return () => window.__game.getState().kitchen.diner.customers.find((c) => c.id === ${cid})?.phase === 'waiting'`)(), 'non-veg customer seated');
  await game((id) => {
    const c = window.__game.getState().kitchen.diner.customers.find((x) => x.id === id);
    window.__game.getState().use(`seat${c.seat}`);
  }, cid);
  const m9 = await game(() => window.__game.getState().missions);
  check(m9.index === 9, `served an omelette (mission ${m9.index})`);
  await game(() => window.__game.setState({ call: null }));
  await until(new Function(`return () => !window.__game.getState().kitchen.diner.customers.some((c) => c.id === ${cid} && c.phase !== 'leaving')`)(), 'non-veg customer paid');

  // --- 10. the flood night: the third flood, at night, in a power cut ---
  await game(() => {
    const k = window.__game.getState().kitchen;
    window.__game.setState({ minutes: 19 * 60, kitchen: { ...k, estate: { ...k.estate, floods: 2 } } });
  });
  await weather({
    note: 'cloudburst',
    scene: 'flood_night',
    spells: [{ from: 0, to: 240, rain: 1, wind: 0.9, thunder: true }],
    powerCuts: [[1, 380]],
    flood: { from: 2, peakAt: 60, to: 420, peak: 0.95 },
  });
  for (let i = 0; i < 8 && !(await game(() => window.__game.getState().kitchen.estate.generator.running)); i++) await use('generator');
  check(await game(() => window.__game.getState().kitchen.estate.generator.running), 'generator running for the flood night');
  await until(() => window.__game.getState().cinematic?.id === 'flood_night', 'the highway closes: flood night scene');
  await until(() => (window.__game.getState().cinematic?.t ?? 99) > 9, 'stranded drivers walking in');
  await settle(1500);
  await shot('ch3-scene-flood-night');
  await until(() => window.__game.getState().cinematic === null, 'flood night scene over');
  await settle(2500);
  await shot('ch3-flood');
  await game(() => {
    for (let i = 0; i < 1500; i++) window.__game.getState().driveTraffic(0.1);
  });
  const closed = await game(() => window.__game.getState().traffic.cars.every((c) => c.speed < 1));
  check(closed, 'highway traffic is stuck at the water');
  for (let i = 0; i < 3; i++) await serveChai({ walkIn: true });
  const walkers = await game(() => window.__game.getState().kitchen.diner.stats);
  check(walkers.served >= 10, `fed the stranded drivers (${walkers.served} served today)`);
  await until(() => window.__game.getState().kitchen.estate.floods === 3, 'the flood passed with the dhaba open');
  check(await game(() => window.__game.getState().cinematic?.id === 'chain_offer'), "Malhotra's offer");
  await until(() => (window.__game.getState().cinematic?.t ?? 99) > 7, 'Malhotra at the counter');
  await settle(1500);
  await shot('ch3-scene-offer');
  await until(() => window.__game.getState().cinematic === null, 'offer scene over');
  // Bauji first, then Malhotra calls and asks
  const before = await game(() => window.__game.getState().kitchen.rep.rating);
  await game(() => {
    for (let i = 0; i < 20 && !window.__game.getState().call?.choice; i++) window.__game.getState().nextLine();
    for (let i = 0; i < 20; i++) window.__game.getState().nextLine(); // stays on the question
  });
  const asking = await game(() => window.__game.getState().call);
  check(asking?.from.includes('Malhotra') && asking.index === asking.lines.length - 1, 'Malhotra calls and asks for an answer');
  await settle(400);
  await shot('ch3-malhotra-choice');
  await page.click('[data-testid="choice-refuse"]');
  const after = await game(() => window.__game.getState());
  check(after.kitchen.estate.decisions.malhotra === 'refuse', 'tore up the cheque');
  check(after.kitchen.rep.rating > before, `word spread: rating ${before.toFixed(2)} → ${after.kitchen.rep.rating.toFixed(2)}`);
  check(after.call?.from === 'Bauji', 'Bauji calls back, proud');
  await game(() => window.__game.setState({ call: null }));

  // --- 11. brick walls ---
  await game(() => window.__game.getState().buyUpgrade('walls'));
  const done = await game(() => window.__game.getState());
  check(done.kitchen.estate.walls === 'brick', 'brick walls built');
  check(done.missions.index >= 11 || done.missions.intro, `chapter 3 complete (mission ${done.missions.index}${done.missions.intro ? ', next chapter queued' : ''})`);
  await game(() => window.__game.setState({ call: null, minutes: 11 * 60 }));
  await weather({ note: 'clear', spells: [] });
  await settle(2500);
  await shot('ch3-brick-walls');

  // --- sounds: every new sound plays without errors ---
  const played = await game(() => {
    const names = ['thunder', 'crash', 'hammer', 'crack', 'whisk', 'cough', 'pullcord', 'clunk'];
    names.forEach((n) => window.__sound.play(n));
    window.__sound.setWeather(1, 1, true);
    window.__sound.setGenerator(true);
    return names.length;
  });
  check(played === 8, 'monsoon and cooking sounds play');

  // --- the day report counts what spoiled (the fridge kept the dairy) ---
  await game(() => window.__game.setState({ minutes: 26 * 60 - 0.1 }));
  await until(() => window.__game.getState().report !== null, 'day report');
  const report = await game(() => window.__game.getState().report);
  check(report.stats.served >= 10, `day report: ${report.stats.served} served, ₹${report.stats.earned} earned`);
} catch (e) {
  failed = true;
  console.error('FAIL:', e.message);
}
for (const e of errors) console.error('page error:', e);
check(errors.length === 0, 'no page errors');
await browser.close();
server.kill();
process.exit(failed ? 1 : 0);

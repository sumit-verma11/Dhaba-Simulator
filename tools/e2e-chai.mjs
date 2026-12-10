// Plays one full service in headless Chrome by driving the game store:
// a trucker orders chai, 2 roti and dal; we cook everything, serve it, and check he pays.
// Usage: npm run build && npm run e2e
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { chromium } from 'playwright';

const PORT = 4179;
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
  if (!ok) {
    failed = true;
    console.error('FAIL: ' + msg);
  } else console.log('ok: ' + msg);
};

try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  page.setDefaultTimeout(90000);
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(`http://localhost:${PORT}/?shot&hour=13&spawn=seating`);
  await page.waitForTimeout(5000);
  const game = (fn, arg) => page.evaluate(fn, arg);
  const use = (...targets) => game((ts) => ts.forEach((t) => window.__game.getState().use(t, 0.5)), targets);
  // Advance the simulation in fixed 0.1 s steps (independent of the frame rate) until cond holds.
  const until = async (cond, label) => {
    const ok = await page.evaluate((src) => {
      const test = new Function('return (' + src + ')()');
      for (let i = 0; i < 4000; i++) {
        if (test()) return true;
        window.__game.getState().tick(0.1);
      }
      return false;
    }, cond.toString());
    if (!ok) throw new Error(`simulation never reached: ${label}`);
    await page.waitForTimeout(300);
  };

  await game(() => {
    const g = window.__game.getState();
    g.setPlaying(true);
    // no random arrivals during the test
    window.__game.setState({ kitchen: { ...g.kitchen, diner: { ...g.kitchen.diner, nextArrivalMin: 1e9 } } });
    window.__game.getState().spawnCustomer({ chai: 1, roti: 2, dal: 1 });
  });
  await until(() => window.__game.getState().kitchen.diner.customers[0]?.phase === 'waiting', 'customer seated');
  await page.waitForTimeout(1500);
  await page.screenshot({ path: 'screenshots/customer-waiting.png' });

  // chai
  await use('water', 'patila', 'leaves', 'patila', 'ginger', 'patila', 'sugar', 'patila', 'knob');
  await until(() => window.__game.getState().kitchen.pan.brewSec >= 4, 'brewing');
  await use('milk', 'patila');
  await until(() => window.__game.getState().kitchen.pan.boilSec >= 1, 'first rise');
  await use('knob');
  await until(() => window.__game.getState().kitchen.pan.temp < 92, 'settling');
  await use('knob');
  await until(() => window.__game.getState().kitchen.pan.boilSec >= 1, 'second rise');
  await use('knob', 'glasses', 'patila', 'seat0');

  // roti: clap two dough balls in, wait till golden
  for (let i = 0; i < 2; i++) await use('dough', 'tandoor', 'tandoor', 'tandoor', 'tandoor');
  await until(() => window.__game.getState().kitchen.tandoor.rotis.every((r) => r.doneness >= 80), 'rotis golden');
  // dal with tadka, assemble the thali, serve
  await use('tadka', 'thalis', 'tandoor', 'tandoor', 'dal_pot');
  await page.waitForTimeout(600);
  await page.screenshot({ path: 'screenshots/held-thali.png', timeout: 90000 }).catch(() => {});
  const held = await game(() => window.__game.getState().kitchen.held);
  check(held?.kind === 'thali' && held.roti.length === 2 && held.dal === 92, 'thali has 2 roti and tadka dal');
  await use('seat0');
  await page.waitForTimeout(800);
  await page.screenshot({ path: 'screenshots/customer-eating.png' });

  const m = await game(() => window.__game.getState().missions);
  check(m.index === 2, `chapter 1: first chai and first customer missions complete (at mission ${m.index})`);
  const call = await game(() => window.__game.getState().call);
  check(call?.from === 'Bauji' && call.lines.length > 0, 'Bauji calls after a mission');
  await page.waitForTimeout(500);
  await page.screenshot({ path: 'screenshots/phone-call.png' });
  await game(() => window.__game.setState({ call: null }));

  await until(() => window.__game.getState().kitchen.diner.stats.served === 1, 'customer paid');
  const k = await game(() => window.__game.getState().kitchen);
  console.log(`cash ₹${k.cash}, served ${k.diner.stats.served}, earned ₹${k.diner.stats.earned}`);
  check(k.diner.stats.earned >= 61, 'paid at least full price (₹61)');
  // spices for the chai (patti 3, adrak 2, cheeni 1) and the tadka (5); milk and atta come from the pantry;
  // Raju Doodhwala's morning milk (4 L at ₹50) is paid on delivery, as the day starts after 7 AM
  check(k.diner.stats.spent === 6 + 5 + 200, `spending: spices ₹11 + Raju's milk ₹200 (spent ₹${k.diner.stats.spent})`);
  check(k.pantry.stock.milk === 12 - 0.5 + 4, `milk stock: 12 L − 0.5 L for the chai + 4 L from Raju (${k.pantry.stock.milk} L)`);
  check(Math.abs(k.pantry.stock.atta - 19.8) < 1e-6, `two dough balls took 200 g of atta (${k.pantry.stock.atta} kg)`);
  check(k.rep.reviews.length === 1 && k.rep.reviews[0].stars >= 4, `the trucker left a review (${k.rep.reviews[0]?.stars}★ "${k.rep.reviews[0]?.text}")`);
  check(k.cash === 2000 + k.diner.stats.earned - k.diner.stats.spent + 100, 'cash = start + earnings − spending + ₹100 reward');

  // dirty dishes: left on the charpai, cleared, scrubbed
  await until(() => !!window.__game.getState().kitchen.diner.dirty[0], 'dirty dishes on the charpai');
  const pile = await game(() => window.__game.getState().kitchen.diner.dirty[0]);
  check(pile.thalis === 1 && pile.glasses === 1, 'customer left 1 thali and 1 glass');
  await page.waitForTimeout(800);
  await page.screenshot({ path: 'screenshots/dirty-dishes.png', timeout: 90000 }).catch(() => {});
  await use('seat0', 'sink');
  const tub = await game(() => window.__game.getState().kitchen.dishes.sink);
  check(tub.thalis === 1 && tub.glasses === 1, 'dishes in the washing tub');
  await use('sink', 'sink');
  const dishes = await game(() => window.__game.getState().kitchen.dishes);
  check(dishes.thalis === 6 && dishes.glasses === 8, 'all dishes clean again (6 thalis, 8 glasses)');
  check(k.diner.stats.angry === 0, 'nobody left angry');

  // every synthesised sound plays without throwing
  const soundCheck = await game(async () => {
    const s = window.__sound;
    s.start();
    await s.ctx?.resume();
    const names = ['splash', 'pickup', 'clink', 'plop', 'ignite', 'click', 'pour', 'clap', 'miss', 'slap', 'scrape', 'sizzle',
      'ladle', 'coins', 'success', 'bubble', 'spill', 'horn', 'grumble', 'ring', 'whoosh', 'brake', 'engine', 'churn', 'roll', 'notify', 'scooter'];
    names.forEach((n) => s.play(n));
    s.toggleMusic();
    s.setDaylight(0.2);
    return { state: s.ctx?.state ?? 'none', count: names.length };
  });
  check(soundCheck.state !== 'none', `audio engine started (${soundCheck.state}), ${soundCheck.count} sounds played`);
  const report = await game(() => window.__game.getState().kitchen.diner.stats);
  check(report.spent > 0, 'day report has spending to show');

  // end of day report
  await game(() => window.__game.setState({ minutes: 26 * 60 - 0.1 }));
  await until(() => window.__game.getState().report !== null, 'day report');
  await page.waitForTimeout(500);
  await page.screenshot({ path: 'screenshots/day-report.png' });

  // autosave on the hour, then resume mid-day after a reload
  await page.close();
  const saver = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  saver.on('pageerror', (e) => errors.push(e.message));
  await saver.goto(`http://localhost:${PORT}/?shot&save&hour=9.9`);
  await saver.waitForTimeout(4000);
  await saver.evaluate(() => {
    const g = window.__game.getState();
    g.setPlaying(true);
    for (let i = 0; i < 100 && window.__game.getState().minutes < 600.5; i++) window.__game.getState().tick(0.1);
  });
  await saver.reload();
  await saver.waitForTimeout(4000);
  const resumed = await saver.evaluate(() => {
    const g = window.__game.getState();
    const saved = g.savedGame;
    g.continueGame();
    return { saved: saved?.minute, minutes: window.__game.getState().minutes };
  });
  check(resumed.saved >= 600 && Math.abs(resumed.minutes - resumed.saved) < 1, `hourly autosave resumes at ${Math.floor(resumed.minutes / 60)}:${String(Math.floor(resumed.minutes % 60)).padStart(2, '0')}`);
  await saver.evaluate(() => localStorage.clear());
  await saver.close();

  // the real start screen (no test mode)
  const fresh = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  fresh.on('pageerror', (e) => errors.push(e.message));
  await fresh.goto(`http://localhost:${PORT}/?hour=7`);
  await fresh.waitForTimeout(4000);
  check((await fresh.locator('button', { hasText: 'New game' }).count()) === 1, 'start screen offers New game');
  // screenshots are for humans; a slow CI renderer must not fail the test
  await fresh.screenshot({ path: 'screenshots/start-screen.png', timeout: 90000 }).catch((e) => console.warn('screenshot skipped:', e.message));
  await fresh.close();
} finally {
  await browser.close();
  server.kill();
}
if (errors.length) console.error('Page errors:\n' + errors.join('\n'));
process.exit(failed || errors.length ? 1 : 0);

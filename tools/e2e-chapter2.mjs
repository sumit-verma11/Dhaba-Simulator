// Plays a Chapter 2 service in headless Chrome by driving the game store:
// order supplies on the phone, a family orders aloo parathas and lassi, we roll, cook,
// flip, ghee and butter the parathas, churn the lassi, serve them, hire Chotu who
// clears and washes, then Tasty Tanu's arrival plays.
// Usage: npm run build && npm run e2e:chapter2
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { chromium } from 'playwright';

const PORT = 4181;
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
  await page.goto(`http://localhost:${PORT}/?shot&chapter=2&hour=12&spawn=paratha`);
  await page.waitForTimeout(5000);
  const game = (fn, arg) => page.evaluate(fn, arg);
  const shot = (name) => page.screenshot({ path: `screenshots/${name}.png`, timeout: 90000 }).catch((e) => console.warn('screenshot skipped:', e.message));
  const use = (...targets) => game((ts) => ts.forEach((t) => window.__game.getState().use(t, 0.5)), targets);
  const until = async (cond, label) => {
    const ok = await page.evaluate((src) => {
      const test = new Function('return (' + src + ')()');
      for (let i = 0; i < 6000; i++) {
        if (test()) return true;
        window.__game.getState().tick(0.1);
      }
      return false;
    }, cond.toString());
    if (!ok) throw new Error(`simulation never reached: ${label}`);
    await page.waitForTimeout(250);
  };

  await game(() => {
    const g = window.__game.getState();
    g.setPlaying(true);
    window.__game.setState({ kitchen: { ...g.kitchen, diner: { ...g.kitchen.diner, nextArrivalMin: 1e9 } } });
  });
  check((await game(() => window.__game.getState().kitchen.rules.menu)).includes('paratha'), 'chapter 2 puts paratha and lassi on the menu');

  // --- the phone: order aloo ---
  await game(() => window.__game.getState().setPhone(true));
  await page.waitForTimeout(800);
  await shot('phone-supplies');
  await page.click('[data-testid="order-aloo"]');
  const pending = await game(() => window.__game.getState().kitchen.pantry.pending);
  check(pending.length === 1 && pending[0].item === 'aloo', 'ordered 5 kg of aloo for tomorrow');
  const m1 = await game(() => window.__game.getState().missions);
  check(m1.index === 1, `mission "Order supplies" complete (now at mission ${m1.index})`);
  await game(() => window.__game.setState({ call: null }));
  await page.click('text=Staff');
  await page.waitForTimeout(400);
  await shot('phone-staff');
  await game(() => window.__game.getState().setPhone(false));

  // --- a family arrives by car ---
  await game(() => window.__game.getState().spawnCustomer({ paratha: 2, lassi: 1 }, { kind: 'family', bay: 2, look: 3 }));
  const truck = await game(() => window.__game.getState().kitchen.diner.trucks[0]);
  check(truck.vehicle === 'car', 'the family drives in by car');
  await until(() => window.__game.getState().kitchen.diner.customers[0]?.phase === 'waiting', 'family seated');

  // --- two aloo parathas ---
  for (let i = 0; i < 2; i++) await use('dough', 'aloo', 'belan', 'belan', 'belan', 'belan', 'tawa');
  const tawa = await game(() => window.__game.getState().kitchen.tawa.parathas);
  check(tawa.length === 2 && tawa.every((p) => p.roll === 1), 'two perfectly rolled parathas on the tawa');
  await until(() => window.__game.getState().kitchen.tawa.parathas.every((p) => p.down >= 0.95), 'golden underneath');
  await shot('paratha-tawa');
  await use('tawa', 'tawa'); // flip both
  await until(() => window.__game.getState().kitchen.tawa.parathas.every((p) => p.down >= 0.95), 'golden both sides');
  await use('ghee', 'thalis', 'tawa', 'tawa', 'makkhan');
  const thali = await game(() => window.__game.getState().kitchen.held);
  check(thali?.kind === 'thali' && thali.paratha?.length === 2 && thali.butter, 'thali with 2 parathas and makkhan');
  check(thali.paratha.every((q) => q >= 85), `parathas are perfect (${thali.paratha.join(', ')})`);
  await page.waitForTimeout(500);
  await shot('held-parathas');
  await use('seat0');

  // --- lassi ---
  await use('matka', 'sugar', 'matka', 'matka', 'matka', 'matka', 'matka');
  const matka = await game(() => window.__game.getState().kitchen.matka);
  check(matka.servings === 4 && matka.quality === 95, `churned 4 glasses of lassi (quality ${matka.quality})`);
  await use('glasses', 'matka', 'malai', 'seat0');
  const fam = await game(() => window.__game.getState().kitchen.diner.customers[0]);
  check(fam.phase === 'eating', 'the family is eating');
  await page.waitForTimeout(600);
  await shot('family-eating');

  await until(() => window.__game.getState().kitchen.diner.stats.served === 1, 'family paid');
  const k1 = await game(() => window.__game.getState().kitchen);
  check(k1.diner.stats.earned >= 130, `family paid ₹${k1.diner.stats.earned} (₹130 menu + tip)`);
  check(k1.rep.reviews[0]?.kind === 'family' && k1.rep.reviews[0].stars === 5, `5-star family review: "${k1.rep.reviews[0]?.text}"`);
  check(k1.rep.rating > 2, `rating rose to ${k1.rep.rating.toFixed(2)}`);
  check(k1.pantry.stock.curd === 1 && k1.pantry.stock.aloo < 5, 'dahi and aloo came out of the pantry');

  // --- Chotu clears and washes ---
  await until(() => !!window.__game.getState().kitchen.diner.dirty[0], 'dirty dishes left');
  await game(() => window.__game.getState().hireChotu());
  check(await game(() => window.__game.getState().kitchen.chotu.hired), 'Chotu hired');
  await until(() => window.__game.getState().kitchen.chotu.task === 'to_seat', 'Chotu goes to the charpai');
  await until(() => window.__game.getState().kitchen.chotu.task === 'washing', 'Chotu at the tub');
  await until(() => {
    const d = window.__game.getState().kitchen.dishes;
    return d.thalis === 6 && d.glasses === 8;
  }, 'Chotu washed everything');
  check(!(await game(() => window.__game.getState().kitchen.diner.dirty[0])), 'the charpai is clear');

  // --- reviews on the phone ---
  await game(() => window.__game.getState().setPhone(true));
  await page.click('text=Reviews');
  await page.waitForTimeout(500);
  await shot('phone-reviews');
  await game(() => window.__game.getState().setPhone(false));

  // --- Tasty Tanu arrives ---
  await game(() => window.__game.getState().playScene('vlogger'));
  await until(() => (window.__game.getState().cinematic?.t ?? 99) > 7, 'vlogger arriving');
  await shot('scene-vlogger-arrives');
  await until(() => window.__game.getState().cinematic === null, 'vlogger scene over');
  const tanu = await game(() => window.__game.getState().kitchen.diner.customers.find((c) => c.kind === 'vip'));
  check(tanu?.name === 'Tasty Tanu', 'Tasty Tanu is here');

  // --- day report with wages ---
  await game(() => window.__game.setState({ minutes: 26 * 60 - 0.1 }));
  await until(() => window.__game.getState().report !== null, 'day report');
  const report = await game(() => window.__game.getState().report);
  check(report.stats.wages === 1000 + 150, "Chotu's ₹1,000 advance and ₹150 wage are in the report");
  check(report.stats.spoiled > 0, `milk and dahi went sour overnight (₹${report.stats.spoiled})`);
  await page.waitForTimeout(400);
  await shot('day-report-ch2');

  // --- the seating area with every kind of customer, flies, and Chotu at work ---
  await page.close(); // one WebGL page at a time for the software renderer
  const seating = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  seating.setDefaultTimeout(90000);
  seating.on('pageerror', (e) => errors.push(e.message));
  await seating.goto(`http://localhost:${PORT}/?shot&chapter=2&hour=17&spawn=seating`);
  await seating.waitForTimeout(8000);
  await seating.evaluate(() => {
    const g = window.__game.getState();
    g.setPlaying(true);
    const k = g.kitchen;
    window.__game.setState({
      kitchen: {
        ...k,
        diner: { ...k.diner, nextArrivalMin: 1e9, dirty: { 3: { thalis: 2, glasses: 1 } }, dirtySec: { 3: 60 } },
      },
    });
    const s = window.__game.getState();
    s.spawnCustomer({ paratha: 3, lassi: 2 }, { kind: 'family', bay: 1, look: 1 });
    s.spawnCustomer({ chai: 2 }, { kind: 'student', bay: 4, look: 2 });
    s.spawnCustomer({ roti: 2, dal: 1 }, { kind: 'trucker', bay: 3, look: 5 });
  });
  const seated = await seating.evaluate(() => {
    for (let i = 0; i < 4000; i++) {
      if (window.__game.getState().kitchen.diner.customers.every((c) => c.phase === 'waiting')) return true;
      window.__game.getState().tick(0.1);
    }
    return false;
  });
  check(seated, 'a family, two students and a trucker are all seated');
  await seating.waitForTimeout(1500);
  await seating.screenshot({ path: 'screenshots/mixed-customers.png', timeout: 90000 }).catch(() => {});
  // every charpai is taken (one has dirty dishes): the next party stands and waits
  const queued = await seating.evaluate(() => {
    window.__game.getState().spawnCustomer({ chai: 1, roti: 2, dal: 1 }, { kind: 'trucker', bay: 6, look: 4 });
    for (let i = 0; i < 4000; i++) {
      if (window.__game.getState().kitchen.diner.customers.some((c) => c.phase === 'queued')) return true;
      window.__game.getState().tick(0.1);
    }
    return false;
  });
  check(queued, 'a fifth party waits standing for a charpai instead of being turned away');
  await seating.waitForTimeout(1200);
  await seating.screenshot({ path: 'screenshots/queue.png', timeout: 90000 }).catch(() => {});
  const sat = await seating.evaluate(() => {
    const g = window.__game.getState();
    // clear the dirty charpai: the waiting trucker walks over and sits
    g.use('seat3');
    for (let i = 0; i < 400; i++) {
      const c = window.__game.getState().kitchen.diner.customers.find((x) => x.bay === 6);
      if (c?.phase === 'waiting') return c.seat;
      window.__game.getState().tick(0.1);
    }
    return -1;
  });
  check(sat === 3, `once the charpai is cleared, the waiting party sits at it (charpai ${sat})`);
  await seating.close();

  // Chotu walking dishes over to the tub, seen from beside it
  const tub = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  tub.on('pageerror', (e) => errors.push(e.message));
  await tub.goto(`http://localhost:${PORT}/?shot&chapter=2&hour=15&spawn=chotu`);
  await tub.waitForTimeout(8000);
  const walking = await tub.evaluate(() => {
    const g = window.__game.getState();
    g.setPlaying(true);
    const k = g.kitchen;
    window.__game.setState({
      kitchen: { ...k, chotu: { ...k.chotu, hired: true }, diner: { ...k.diner, nextArrivalMin: 1e9, dirty: { 3: { thalis: 2, glasses: 1 } }, dirtySec: { 3: 60 } } },
    });
    for (let i = 0; i < 3000; i++) {
      const c = window.__game.getState().kitchen.chotu;
      if (c.task === 'to_sink' && c.t > 2.2) return true;
      window.__game.getState().tick(0.05);
    }
    return false;
  });
  check(walking, 'Chotu carries the dishes toward the tub');
  await tub.waitForTimeout(800);
  await tub.screenshot({ path: 'screenshots/chotu-carrying.png', timeout: 90000 }).catch(() => {});
  await tub.close();
} finally {
  await browser.close();
  server.kill();
}
if (errors.length) console.error('Page errors:\n' + errors.join('\n'));
process.exit(failed || errors.length ? 1 : 0);

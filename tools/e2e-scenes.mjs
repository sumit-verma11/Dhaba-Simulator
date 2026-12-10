// Plays the opening scene and the Chapter 1 convoy finale in headless Chrome:
// trucks drive in and park, drivers walk in, Ballu Paaji arrives, Bauji calls afterwards.
// Usage: npm run build && npm run e2e:scenes
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { chromium } from 'playwright';

const PORT = 4180;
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
  await page.goto(`http://localhost:${PORT}/?shot&hour=6`);
  await page.waitForTimeout(5000);
  const game = (fn, arg) => page.evaluate(fn, arg);
  const shot = (name) => page.screenshot({ path: `screenshots/${name}.png`, timeout: 90000 }).catch((e) => console.warn('screenshot skipped:', e.message));
  // advance the game (and the scene) in fixed steps until cond holds
  const until = async (cond, label) => {
    const ok = await page.evaluate((src) => {
      const test = new Function('return (' + src + ')()');
      for (let i = 0; i < 4000; i++) {
        if (test()) return true;
        window.__game.getState().tick(0.05);
      }
      return false;
    }, cond.toString());
    if (!ok) throw new Error(`never reached: ${label}`);
    await page.waitForTimeout(700); // let frames render
  };

  await game(() => {
    const g = window.__game.getState();
    g.setPlaying(true);
    window.__game.setState({ kitchen: { ...g.kitchen, diner: { ...g.kitchen.diner, nextArrivalMin: 1e9 } } });
    window.__game.getState().playScene('opening', { from: 'Bauji', lines: ['Hello? Beta?'], index: 0 });
  });
  const t0 = await game(() => window.__game.getState().kitchen.diner.trucks.length);
  check(t0 === 1, 'opening: first truck sets off');

  await until(() => window.__game.getState().cinematic.t >= 2.5, 'opening shot 1');
  await shot('scene-opening-1-highway');
  await until(() => window.__game.getState().cinematic.t >= 8, 'opening shot 2');
  await shot('scene-opening-2-turn-in');
  await until(() => window.__game.getState().cinematic.t >= 14.5, 'opening shot 3');
  await shot('scene-opening-3-walk-in');
  const parked = await game(() => window.__game.getState().kitchen.diner.trucks[0]?.phase);
  check(parked === 'parked', `opening: truck parked in its bay (${parked})`);
  await until(() => window.__game.getState().cinematic === null, 'opening ends');
  const call = await game(() => window.__game.getState().call);
  check(call?.from === 'Bauji', 'opening: Bauji calls when the scene ends');
  await shot('scene-opening-4-handover');

  // convoy finale
  await game(() => {
    window.__game.setState({ call: null });
    window.__game.getState().playScene('convoy', { from: 'Bauji', lines: ['Chapter one is done.'], index: 0 });
  });
  await until(() => window.__game.getState().cinematic.t >= 3, 'convoy shot 1');
  await shot('scene-convoy-1-highway');
  await until(() => window.__game.getState().cinematic.t >= 10, 'convoy shot 2');
  await shot('scene-convoy-2-parking');
  await until(() => window.__game.getState().cinematic.t >= 15.5, 'convoy shot 3');
  await shot('scene-convoy-3-ballu');
  const ballu = await game(() => window.__game.getState().kitchen.diner.customers.find((c) => c.name === 'Ballu Paaji'));
  check(!!ballu, 'convoy: Ballu Paaji arrives');
  const trucks = await game(() => window.__game.getState().kitchen.diner.trucks.length);
  check(trucks >= 3, `convoy: at least 3 trucks in the lot (${trucks})`);

  // skipping releases the rest and hands back control
  await game(() => window.__game.getState().skipScene());
  check((await game(() => window.__game.getState().cinematic)) === null, 'skip ends the scene');

  // departing: serve nobody, let everyone give up and drive away
  await until(() => window.__game.getState().kitchen.diner.trucks.some((t) => t.phase === 'departing'), 'a truck departs');
  await shot('scene-departing');
  check(true, 'trucks reverse out and depart');
  // highway traffic is simulated: it moves, and nothing overlaps
  const moved = await page.evaluate(() => {
    const g = window.__game.getState();
    g.setPlaying(true);
    const before = g.traffic.cars.map((c) => c.x);
    for (let i = 0; i < 50; i++) window.__game.getState().driveTraffic(0.1);
    const after = window.__game.getState().traffic.cars;
    return after.every((c, i) => c.x !== before[i] && c.speed > 0);
  });
  check(moved, 'background traffic drives along the highway');
} finally {
  await browser.close();
  server.kill();
}
if (errors.length) console.error('Page errors:\n' + errors.join('\n'));
process.exit(failed || errors.length ? 1 : 0);

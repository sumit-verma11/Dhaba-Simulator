// Plays one full round of chai in headless Chrome by driving the game store,
// then checks the result and saves screenshots of the brewing stages.
// Usage: npm run build && node tools/e2e-chai.mjs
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
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(`http://localhost:${PORT}/?shot&hour=9&spawn=kitchen`);
  await page.waitForTimeout(5000);
  const game = (fn, arg) => page.evaluate(fn, arg);
  const use = (...targets) => game((ts) => ts.forEach((t) => window.__game.getState().use(t)), targets);
  // Advance the simulation in fixed 0.1 s steps (independent of the frame rate) until cond holds.
  const until = async (cond, label) => {
    const ok = await page.evaluate((src) => {
      const check = new Function('return (' + src + ')()');
      for (let i = 0; i < 2000; i++) {
        if (check()) return true;
        window.__game.getState().tick(0.1);
      }
      return false;
    }, cond.toString());
    if (!ok) throw new Error(`simulation never reached: ${label}`);
    await page.waitForTimeout(400); // let a frame render the new state
  };

  await game(() => window.__game.getState().setPlaying(true));
  await use('water', 'patila', 'leaves', 'patila', 'ginger', 'patila', 'sugar', 'patila', 'knob');
  await until(() => window.__game.getState().kitchen.pan.brewSec >= 4, 'brewing');
  await page.screenshot({ path: 'screenshots/chai-brewing.png' });
  await use('milk', 'patila');
  for (let boil = 0; boil < 2; boil++) {
    await until(() => window.__game.getState().kitchen.pan.boilSec >= 1, `boil ${boil + 1}`);
    if (boil === 0) await page.screenshot({ path: 'screenshots/chai-rising.png' });
    await use('knob');
    if (boil === 0) {
      await until(() => window.__game.getState().kitchen.pan.temp < 92, 'settling');
      await use('knob');
    }
  }
  await use('glasses', 'patila', 'counter');
  const k = await game(() => window.__game.getState().kitchen);
  console.log(`cash ₹${k.cash}, sold ${k.chaiSold}, cups left ${k.pan.cupsLeft}`);
  if (k.chaiSold !== 1 || k.cash !== 2015) {
    failed = true;
    console.error('Expected one perfect chai sold for ₹15');
  }
  await page.screenshot({ path: 'screenshots/chai-served.png' });
} finally {
  await browser.close();
  server.kill();
}
if (errors.length) console.error('Page errors:\n' + errors.join('\n'));
process.exit(failed || errors.length ? 1 : 0);

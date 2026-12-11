// Review shots of the monsoon (dev only).
import { spawn } from 'node:child_process';
import { chromium } from 'playwright';
const PORT = 4193;
const server = spawn('node_modules/.bin/vite', ['preview', '--port', String(PORT), '--strictPort'], { stdio: 'ignore' });
for (let i = 0; i < 60; i++) { try { await fetch(`http://localhost:${PORT}/`); break; } catch { await new Promise((r) => setTimeout(r, 500)); } }
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const errors = [];
async function shot(query, setup, out, wait = 2500) {
  const page = await browser.newPage({ viewport: { width: 1600, height: 900 } });
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(`http://localhost:${PORT}/?shot&chapter=3&${query}`);
  await page.waitForTimeout(6000);
  await page.evaluate(setup);
  await page.waitForTimeout(wait);
  await page.screenshot({ path: out });
  await page.close();
}
const storm = () => {
  const g = window.__game.getState();
  const k = g.kitchen;
  window.__game.setState({ call: null, phoneOpen: false, kitchen: { ...k, weather: { ...k.weather, season: 'monsoon', rain: 1, wind: 0.8, flood: 0.55, plan: { ...k.weather.plan, spells: [{ from: 0, to: 2000, rain: 1, wind: 0.8 }] } }, estate: { ...k.estate, roof: ['ok', 'broken', 'broken', 'broken'], repairs: [0, 1, 0, 0] } } });
};
const kit = () => {
  const g = window.__game.getState();
  const k = g.kitchen;
  window.__game.setState({ call: null, phoneOpen: false, kitchen: { ...k, estate: { ...k.estate, fridge: true, generator: { owned: true, running: true, diesel: 12 }, walls: 'brick' }, pantry: { ...k.pantry, stock: { ...k.pantry.stock, eggs: 30, chicken: 2, diesel: 20 } }, handi: { ...k.handi, stage: 'bhuna', brown: 0.95 }, bowl: { eggs: 2, masala: true, whisk: null }, andaTawa: { down: 0.9, up: 0.3, flips: 1, batter: { whisk: 0.9, masala: true } } } });
};
await shot('hour=16&spawn=storm', storm, '/tmp/m_storm.png', 4000);
await shot('hour=16&spawn=seating', storm, '/tmp/m_seat.png', 4000);
await shot('hour=12&spawn=nonveg', kit, '/tmp/m_nonveg.png');
await shot('hour=20&spawn=generator', kit, '/tmp/m_gen.png');
await shot('hour=12&spawn=fridge', kit, '/tmp/m_fridge.png');
await shot('hour=12&spawn=storm', kit, '/tmp/m_walls.png');
console.log(errors.slice(0, 5).join('\n'));
await browser.close();
server.kill();

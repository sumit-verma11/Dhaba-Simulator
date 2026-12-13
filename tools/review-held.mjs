// Screenshots every kind of held item in the first-person hand (review: node tools/review-held.mjs).
// Writes /tmp/held_<kind>.png and a contact sheet /tmp/held.png is left to the caller.
import { spawn } from 'node:child_process';
import { chromium } from 'playwright';
const PORT = 4191;
const server = spawn('node_modules/.bin/vite', ['preview', '--port', String(PORT), '--strictPort'], { stdio: 'ignore' });
for (let i = 0; i < 60; i++) { try { await fetch(`http://localhost:${PORT}/`); break; } catch { await new Promise((r) => setTimeout(r, 500)); } }
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: 960, height: 540 } });
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
await page.goto(`http://localhost:${PORT}/?shot&spawn=kitchen&hour=11&chapter=3`);
await page.waitForTimeout(8000);
const items = {
  glass: { kind: 'glass' },
  chai: { kind: 'chai', quality: 90, age: 2 },
  lassi: { kind: 'lassi', quality: 90, malai: true },
  dough: { kind: 'dough' },
  stuffed: { kind: 'stuffed' },
  rolled: { kind: 'rolled', roll: 0.9 },
  water: { kind: 'ingredient', ing: 'water' },
  leaves: { kind: 'ingredient', ing: 'leaves' },
  ginger: { kind: 'ingredient', ing: 'ginger' },
  milk: { kind: 'ingredient', ing: 'milk' },
  batter: { kind: 'batter', whisk: 0.8, masala: true },
  thali: { kind: 'thali', roti: [90, 90], dal: 80, paratha: [90], butter: true, curry: 85, omelette: 85, age: 3 },
  dirty: { kind: 'dirty', thalis: 2, glasses: 2 },
};
for (const [name, held] of Object.entries(items)) {
  await page.evaluate((h) => { const g = window.__game; g.setState({ kitchen: { ...g.getState().kitchen, held: h } }); }, held);
  await page.waitForTimeout(900);
  await page.screenshot({ path: `/tmp/held_${name}.png` });
}
console.log(errors.join('\n') || 'no page errors');
await browser.close(); server.kill();

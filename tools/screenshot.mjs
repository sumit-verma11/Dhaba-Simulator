// Renders the built game in headless Chrome and saves screenshots.
// Usage: npm run build && npm run screenshot
// Env: CHROME_PATH (optional) to use a system Chrome instead of Playwright's.
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { chromium } from 'playwright';

const PORT = 4178;
const OUT = 'screenshots';
const SHOTS = [
  { name: 'morning', hour: 8 },
  { name: 'golden-hour', hour: 17.6 },
  { name: 'night', hour: 21 },
  { name: 'kitchen', hour: 10, spawn: 'kitchen' },
  { name: 'kitchen-night', hour: 20.5, spawn: 'kitchen' },
  { name: 'tandoor', hour: 11, spawn: 'tandoor' },
  { name: 'sink', hour: 11, spawn: 'sink' },
  { name: 'lamp-night', hour: 22, spawn: 'parking' },
  { name: 'paratha-counter', hour: 11, spawn: 'paratha', chapter: 2 },
  { name: 'paratha-covered', hour: 11, spawn: 'paratha' },
  { name: 'lassi-matka', hour: 11, spawn: 'lassi', chapter: 2 },
  { name: 'raju', hour: 7.05, spawn: 'chotu' },
  { name: 'traffic-night', hour: 21.5, spawn: 'parking' },
  { name: 'traffic-day', hour: 13, spawn: 'parking' },
];

mkdirSync(OUT, { recursive: true });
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
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  for (const shot of SHOTS) {
    await page.goto(`http://localhost:${PORT}/?shot&hour=${shot.hour}${shot.spawn ? `&spawn=${shot.spawn}` : ''}${shot.chapter ? `&chapter=${shot.chapter}` : ''}`);
    await page.waitForTimeout(6000);
    await page.screenshot({ path: `${OUT}/${shot.name}.png` });
    console.log(`saved ${OUT}/${shot.name}.png`);
  }
} finally {
  await browser.close();
  server.kill();
}
if (errors.length) {
  console.error('Page errors:\n' + errors.join('\n'));
  process.exit(1);
}

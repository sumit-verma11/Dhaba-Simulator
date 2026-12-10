import { spawn } from 'node:child_process';
import { chromium } from 'playwright';
const PORT = 4190;
const server = spawn('node_modules/.bin/vite', ['preview', '--port', String(PORT), '--strictPort'], { stdio: 'ignore' });
for (let i = 0; i < 60; i++) { try { await fetch(`http://localhost:${PORT}/`); break; } catch { await new Promise((r) => setTimeout(r, 500)); } }
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const errors = [];
for (const [q, out] of process.argv.slice(2).map((a) => a.split('|'))) {
  const page = await browser.newPage({ viewport: { width: 1600, height: 900 } });
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  await page.goto(`http://localhost:${PORT}/${q}`);
  await page.waitForTimeout(8000);
  await page.keyboard.press('KeyR');
  await page.waitForTimeout(500);
  await page.screenshot({ path: out });
  await page.close();
}
console.log(errors.join('\n'));
await browser.close(); server.kill();

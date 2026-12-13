// Measures draw calls and triangles per frame from each viewpoint (node tools/perf-audit.mjs).
// Budget (CLAUDE.md): <=150 draw calls, <=500k triangles.
import { spawn } from 'node:child_process';
import { chromium } from 'playwright';
const PORT = 4195;
const server = spawn('node_modules/.bin/vite', ['preview', '--port', String(PORT), '--strictPort'], { stdio: 'ignore' });
for (let i = 0; i < 60; i++) { try { await fetch(`http://localhost:${PORT}/`); break; } catch { await new Promise((r) => setTimeout(r, 500)); } }
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const views = ['kitchen', 'seating', 'parking', 'tandoor', 'paratha', 'sink', 'generator'];
let worst = { calls: 0, tris: 0 };
for (const v of views) {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  await page.goto(`http://localhost:${PORT}/?shot&spawn=${v}&hour=12&chapter=3`);
  await page.waitForTimeout(7000);
  if (v === 'seating' || v === 'parking') {
    // a busy service: fill the lot and the charpais
    await page.evaluate(() => {
      const g = window.__game;
      const st = g.getState(); for (let i = 0; i < 6; i++) st.spawnCustomer({}, { kind: i % 3 === 0 ? "family" : i % 3 === 1 ? "student" : "trucker" });
    });
    await page.waitForTimeout(16000); // let the vehicles drive in and park
  }
  const r = await page.evaluate(() => {
    const gl = window.__gl; gl.info.autoReset = true;
    return new Promise((res) => requestAnimationFrame(() => {
      const i = gl.info.render; res({ calls: i.calls, tris: i.triangles });   // one frame, shadow pass included
    }));
  });
  console.log(v.padEnd(10), `draw calls ${r.calls}`, `triangles ${r.tris}`);
  worst = { calls: Math.max(worst.calls, r.calls), tris: Math.max(worst.tris, r.tris) };
  await page.close();
}
console.log('worst', worst);
await browser.close(); server.kill();

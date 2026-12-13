// Counts every draw (main and shadow pass) by source in a busy seating view: node tools/profile-draws.mjs
import { spawn } from 'node:child_process';
import { chromium } from 'playwright';
const PORT = 4196;
const server = spawn('node_modules/.bin/vite', ['preview', '--port', String(PORT), '--strictPort'], { stdio: 'ignore' });
for (let i = 0; i < 60; i++) { try { await fetch(`http://localhost:${PORT}/`); break; } catch { await new Promise((r) => setTimeout(r, 500)); } }
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
await page.goto(`http://localhost:${PORT}/?shot&spawn=seating&hour=12&chapter=3`);
await page.waitForTimeout(9000);
await page.evaluate(() => { const st = window.__game.getState(); for (let i = 0; i < 6; i++) st.spawnCustomer({}, { kind: ['family','student','trucker'][i % 3] }); });
await page.waitForTimeout(16000);
console.log(await page.evaluate(() => new Promise((res) => {
  const counts = {}, shadows = {};
  const label = (o) => { const chain = []; for (let p = o; p; p = p.parent) chain.push(p.name || p.type); return chain.find((n) => !['Mesh','Group','Object3D','LOD','interactable','Scene','SkinnedMesh'].includes(n) && !/_\d+$/.test(n)) || chain.slice(0,3).join('<'); };
  window.__scene.traverse((o) => { if (o.isMesh || o.isInstancedMesh || o.isPoints || o.isLine) {
    o.onBeforeRender = () => { const k = label(o); counts[k] = (counts[k] || 0) + 1; };
    o.onBeforeShadow = () => { const k = label(o); shadows[k] = (shadows[k] || 0) + 1; };
  } });
  requestAnimationFrame(() => {
    const gl = window.__gl;
    const top = (m) => Object.entries(m).sort((a, b) => b[1] - a[1]).slice(0, 22).map(([k, v]) => `${String(v).padStart(4)} ${k}`).join('\n');
    const sum = (m) => Object.values(m).reduce((a, b) => a + b, 0);
    res(`calls ${gl.info.render.calls}  main ${sum(counts)}  shadow ${sum(shadows)}\n-- main\n${top(counts)}\n-- shadow\n${top(shadows)}`);
  });
})));
await browser.close(); server.kill();

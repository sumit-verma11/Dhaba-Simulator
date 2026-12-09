// Converts downloaded Poly Haven textures (assets-src/textures/<slot>/*.jpg)
// into small WebP files for the game (public/textures/<slot>/{color,normal,rough}.webp).
// Usage: npm run textures
import { existsSync, mkdirSync, readdirSync, rmSync, statSync } from 'node:fs';
import { join } from 'node:path';
import sharp from 'sharp';

const SRC = 'assets-src/textures';
// Only slots the game uses get shipped (keep the download small).
const USED = ['asphalt', 'brick', 'concrete', 'dirt', 'plaster', 'tin'];
const OUT = 'public/textures';
const MAPS = [
  { from: 'Diffuse.jpg', to: 'color.webp', quality: 82 },
  { from: 'nor_gl.jpg', to: 'normal.webp', quality: 90 },
  { from: 'Rough.jpg', to: 'rough.webp', quality: 75 },
];

rmSync(OUT, { recursive: true, force: true });
let total = 0;
for (const slot of readdirSync(SRC).filter((s) => USED.includes(s))) {
  const dir = join(SRC, slot);
  if (!statSync(dir).isDirectory()) continue;
  mkdirSync(join(OUT, slot), { recursive: true });
  for (const map of MAPS) {
    const input = join(dir, map.from);
    if (!existsSync(input)) continue;
    const output = join(OUT, slot, map.to);
    const info = await sharp(input).resize(1024, 1024, { fit: 'inside' }).webp({ quality: map.quality }).toFile(output);
    total += info.size;
  }
  console.log(`textures/${slot}`);
}
console.log(`total ${(total / 1024 / 1024).toFixed(2)} MB`);

// Hand-painted Indian truck art, drawn on a canvas at runtime (original designs, no brands).
import * as THREE from 'three';

export type TruckLook = { body: string; crown: string; tarp: string; panel: string; accent: string; name: string };

export const LOOKS: TruckLook[] = [
  { body: '#d35400', crown: '#f1c40f', tarp: '#2c4f7c', panel: '#f4d03f', accent: '#c0392b', name: 'SHER-E-HIGHWAY' },
  { body: '#1e8449', crown: '#e74c3c', tarp: '#7d3c98', panel: '#e74c3c', accent: '#f1c40f', name: 'JAI KISAN CARRIERS' },
  { body: '#2471a3', crown: '#f39c12', tarp: '#196f3d', panel: '#f39c12', accent: '#1b2631', name: 'PUNJAB DA PUTTAR' },
  { body: '#922b21', crown: '#f4d03f', tarp: '#1f618d', panel: '#58d68d', accent: '#922b21', name: 'DESH KI SHAAN' },
  { body: '#b7950b', crown: '#c0392b', tarp: '#922b21', panel: '#5dade2', accent: '#7d3c98', name: 'NH-44 EXPRESS' },
  { body: '#6c3483', crown: '#2ecc71', tarp: '#b9770e', panel: '#f5b041', accent: '#1e8449', name: 'MERA BHARAT MAHAN' },
  { body: '#117a65', crown: '#f5b041', tarp: '#943126', panel: '#ec7063', accent: '#154360', name: 'SAT SRI AKAL TRANSPORT' },
  { body: '#c0392b', crown: '#f1c40f', tarp: '#1a5276', panel: '#f9e79f', accent: '#1b4f72', name: 'BALLU ROADWAYS' },
];

export const lookFor = (i: number) => LOOKS[((i % LOOKS.length) + LOOKS.length) % LOOKS.length];

function flower(g: CanvasRenderingContext2D, x: number, y: number, r: number, petal: string, centre: string) {
  g.fillStyle = petal;
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    g.beginPath();
    g.ellipse(x + Math.cos(a) * r * 0.7, y + Math.sin(a) * r * 0.7, r * 0.55, r * 0.3, a, 0, Math.PI * 2);
    g.fill();
  }
  g.fillStyle = centre;
  g.beginPath();
  g.arc(x, y, r * 0.35, 0, Math.PI * 2);
  g.fill();
}

function border(g: CanvasRenderingContext2D, w: number, h: number, look: TruckLook) {
  g.fillStyle = look.accent;
  g.fillRect(0, 0, w, 26);
  g.fillRect(0, h - 26, w, 26);
  for (let x = 20; x < w; x += 40) {
    flower(g, x, 13, 10, '#ffffff', look.crown);
    flower(g, x, h - 13, 10, '#ffffff', look.crown);
  }
}

function canvasTexture(w: number, h: number, draw: (g: CanvasRenderingContext2D) => void) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  draw(c.getContext('2d')!);
  const t = new THREE.CanvasTexture(c);
  t.flipY = false; // glTF UVs have v pointing down, unlike canvas textures
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

const cache = new Map<string, THREE.Texture>();

/** The back of the truck: HORN OK PLEASE. */
export function tailboardTexture(i: number): THREE.Texture {
  const key = `tail${i}`;
  if (cache.has(key)) return cache.get(key)!;
  const look = lookFor(i);
  const t = canvasTexture(512, 320, (g) => {
    g.fillStyle = look.panel;
    g.fillRect(0, 0, 512, 320);
    border(g, 512, 320, look);
    g.textAlign = 'center';
    g.fillStyle = look.accent;
    g.font = 'bold 56px Impact, "Arial Black", sans-serif';
    g.fillText('HORN', 125, 118);
    g.fillText('PLEASE', 400, 118);
    // the "OK" in a circle, like the real thing
    g.beginPath();
    g.arc(256, 98, 40, 0, Math.PI * 2);
    g.fillStyle = '#ffffff';
    g.fill();
    g.fillStyle = look.accent;
    g.font = 'bold 44px Impact, "Arial Black", sans-serif';
    g.fillText('OK', 256, 114);
    g.fillStyle = '#1b2631';
    g.font = 'bold 30px Arial, sans-serif';
    g.fillText('USE DIPPER AT NIGHT', 256, 190);
    g.font = 'bold 24px Arial, sans-serif';
    g.fillText('PHIR MILENGE · DRIVE SLOW', 256, 240);
    flower(g, 50, 210, 22, look.accent, '#ffffff');
    flower(g, 462, 210, 22, look.accent, '#ffffff');
  });
  cache.set(key, t);
  return t;
}

/** The sides: the transport company name in big letters between painted flowers. */
export function sideTexture(i: number): THREE.Texture {
  const key = `side${i}`;
  if (cache.has(key)) return cache.get(key)!;
  const look = lookFor(i);
  const t = canvasTexture(1024, 272, (g) => {
    const grad = g.createLinearGradient(0, 0, 0, 272);
    grad.addColorStop(0, look.panel);
    grad.addColorStop(1, '#ffffff');
    g.fillStyle = grad;
    g.fillRect(0, 0, 1024, 272);
    border(g, 1024, 272, look);
    g.fillStyle = look.accent;
    g.textAlign = 'center';
    g.font = 'bold 70px Impact, "Arial Black", sans-serif';
    g.fillText(look.name, 512, 160);
    g.fillStyle = '#1b2631';
    g.font = 'bold 26px Arial, sans-serif';
    g.fillText('ALL INDIA PERMIT · 9 TONS', 512, 210);
    for (const x of [70, 954]) {
      flower(g, x, 136, 40, look.accent, look.crown);
      flower(g, x, 136, 18, '#ffffff', look.accent);
    }
  });
  cache.set(key, t);
  return t;
}

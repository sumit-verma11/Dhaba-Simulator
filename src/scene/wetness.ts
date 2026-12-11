// People caught in the rain get wet: their clothes and skin darken and take on a sheen, and dry slowly
import { useFrame } from '@react-three/fiber';
// once they are under the roof. Visual only (nothing in the game reads it).
import * as THREE from 'three';
import { useGame } from '../game/store';
import { roofCovers } from './layout';

const SOAKED = new THREE.Color('#6f7682'); // what full wetness multiplies colours by
const DRY = new THREE.Color('#ffffff');
const findMaterial = (o: THREE.Object3D): THREE.MeshStandardMaterial | null => {
  let found: THREE.MeshStandardMaterial | null = null;
  o.traverse((c) => {
    if (!found && (c as THREE.Mesh).isMesh) found = (c as THREE.Mesh).material as THREE.MeshStandardMaterial;
  });
  return found;
};

/** Moves a person's wetness on by dt seconds at world position p, and tints their material to match. */
export function updateWet(model: THREE.Object3D, p: THREE.Vector3, dt: number) {
  const s = useGame.getState().kitchen;
  const rain = s.weather.rain;
  const exposed = rain > 0.1 && !roofCovers(p.x, 1.4, p.z, s.estate.roof);
  // standing in floodwater soaks you too
  const wading = s.weather.flood > 0.15 && p.y < s.weather.flood * 0.45;
  const prev = (model.userData.wet as number | undefined) ?? 0;
  const wet = exposed || wading ? Math.min(1, prev + dt * (rain * 0.25 + (wading ? 0.2 : 0))) : Math.max(0, prev - dt * 0.012);
  model.userData.wet = wet;
  if (Math.abs(wet - ((model.userData.wetShown as number | undefined) ?? -1)) < 0.01) return;
  model.userData.wetShown = wet;
  const mat = (model.userData.material as THREE.MeshStandardMaterial | undefined) ?? findMaterial(model);
  if (!mat) return;
  model.userData.material = mat;
  mat.color.copy(DRY).lerp(SOAKED, wet * 0.55);
  mat.roughness = 0.72 - 0.4 * wet;
}

const tmp = new THREE.Vector3();
/** Keeps a person's wetness up to date every frame. */
export function useWet(model: THREE.Object3D) {
  useFrame((_, dt) => {
    model.getWorldPosition(tmp);
    updateWet(model, tmp, Math.min(dt, 0.1));
  });
}

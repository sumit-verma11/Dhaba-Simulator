import { useMemo } from 'react';
import { useTexture } from '@react-three/drei';
import * as THREE from 'three';

export type Slot = 'asphalt' | 'brick' | 'concrete' | 'dirt' | 'plaster' | 'tin';

const base = import.meta.env.BASE_URL;

/** A PBR material from a Poly Haven texture set, tiled `repeat` times. */
export function usePbr(slot: Slot, repeat: [number, number], opts: { roughness?: number; tint?: string } = {}) {
  const maps = useTexture({
    map: `${base}textures/${slot}/color.webp`,
    normalMap: `${base}textures/${slot}/normal.webp`,
    roughnessMap: `${base}textures/${slot}/rough.webp`,
  });
  return useMemo(() => {
    const clone = (t: THREE.Texture, color: boolean) => {
      const c = t.clone();
      c.wrapS = c.wrapT = THREE.RepeatWrapping;
      c.repeat.set(repeat[0], repeat[1]);
      c.anisotropy = 4;
      if (color) c.colorSpace = THREE.SRGBColorSpace;
      c.needsUpdate = true;
      return c;
    };
    return new THREE.MeshStandardMaterial({
      map: clone(maps.map, true),
      normalMap: clone(maps.normalMap, false),
      roughnessMap: clone(maps.roughnessMap, false),
      roughness: opts.roughness ?? 1,
      color: opts.tint ?? '#ffffff',
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [maps, repeat[0], repeat[1], opts.roughness, opts.tint]);
}

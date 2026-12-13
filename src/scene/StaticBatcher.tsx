import { useEffect, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { batchGroups, batchSources, mergeByMaterial } from './batch';

const SETTLE_SEC = 0.4; // wait for a burst of mounts (or a roof repair) to finish before rebuilding

/** Rebuilds a group's merged static meshes whenever its batched models mount or unmount, and hides the
 * originals (they stay raycastable for interaction). */
export function StaticBatcher() {
  const { scene } = useThree();
  const root = useRef<THREE.Group>(null);
  const state = useRef(new Map<string, { built: number; seen: number; changedAt: number; node: THREE.Group }>());

  useFrame(({ clock }) => {
    if (!root.current) return;
    for (const [group, v] of batchGroups()) {
      let st = state.current.get(group);
      if (!st) {
        const node = new THREE.Group();
        node.name = `batch-${group}`;
        root.current.add(node);
        state.current.set(group, (st = { built: -1, seen: -1, changedAt: 0, node }));
      }
      if (v !== st.seen) {
        st.seen = v;
        st.changedAt = clock.elapsedTime;
      }
      if (st.built === v || clock.elapsedTime - st.changedAt < SETTLE_SEC) continue;
      st.built = v;
      for (const child of [...st.node.children]) {
        st.node.remove(child);
        (child as THREE.Mesh).geometry.dispose();
      }
      const sources = batchSources(group);
      for (const s of sources) s.object.visible = true; // measure them in place
      const meshes = mergeByMaterial(sources, scene);
      for (const s of sources) s.object.visible = false;
      for (const m of meshes) st.node.add(m);
    }
  });

  useEffect(() => () => {
    for (const g of batchGroups().keys()) for (const s of batchSources(g)) s.object.visible = true;
  }, []);

  return <group ref={root} name="static-batch" />;
}

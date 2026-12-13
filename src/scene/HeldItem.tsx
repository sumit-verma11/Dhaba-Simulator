import { useEffect, useRef, useState } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { useGame } from '../game/store';
import { CHAI_WARM_SEC, FOOD_WARM_SEC, type Held } from '../game/kitchen';
import { Model } from './ChaiStation';

const offset = new THREE.Vector3(0.28, -0.26, -0.55); // lower right of the view

/** Wisps of steam rising off hot food; they thin out and stop as it cools. */
function HeldSteam({ warmth }: { warmth: number }) {
  const group = useRef<THREE.Group>(null);
  useFrame(({ clock }) => {
    const g = group.current;
    if (!g) return;
    g.children.forEach((puff, i) => {
      const k = (clock.elapsedTime * 0.7 + i / 3) % 1;
      puff.position.set(Math.sin(i * 2.1 + k * 3) * 0.03, 0.03 + k * 0.16, Math.cos(i * 1.3) * 0.03);
      puff.scale.setScalar(0.6 + k * 1.2);
      ((puff as THREE.Mesh).material as THREE.MeshBasicMaterial).opacity = 0.28 * warmth * (1 - k);
    });
  });
  return (
    <group ref={group}>
      {[0, 1, 2].map((i) => (
        <mesh key={i}>
          <sphereGeometry args={[0.025, 8, 6]} />
          <meshBasicMaterial color="#ffffff" transparent opacity={0.2} depthWrite={false} />
        </mesh>
      ))}
    </group>
  );
}
const target = new THREE.Vector3();

// the three katoris on a thali (thali.glb), in the thali's frame: dal, curry, spare
const KATORI: [number, number, number][] = [[-0.034, 0.03, -0.094], [-0.097, 0.03, -0.026], [-0.077, 0.03, 0.064]];
const ING_PIECE = { water: 'lota_water', leaves: 'katori_patti', ginger: 'ginger_piece', sugar: 'katori_sugar', milk: 'milk_jug' } as const;
const PARATHA_COLOUR = (q: number) => (q >= 85 ? '#c98a3c' : q >= 60 ? '#d9a95e' : '#6b4424');
const OMELETTE_COLOUR = (q: number) => (q >= 80 ? '#d99a2b' : q >= 55 ? '#e6b33e' : '#7a4a1e');

function Contents({ held }: { held: Held }) {
  switch (held.kind) {
    case 'glass':
      return <Model name="chai_glass" scale={1.4} />;
    case 'chai':
      return (
        <group scale={1.4}>
          <Model name="chai_glass" />
          {held.age < CHAI_WARM_SEC && <HeldSteam warmth={1 - held.age / CHAI_WARM_SEC} />}
          <Model name="kitchen" node="liquid" position={[0, 0.066, 0]} scale={[0.03, 0.25, 0.03]}
            look={{ color: held.age > 30 ? '#8a6a4a' : '#a5703f', roughness: 0.35 }} />
        </group>
      );
    case 'lassi':
      return (
        <group scale={1.6}>
          <Model name="chai_glass" />
          <Model name="kitchen" node="liquid" position={[0, 0.068, 0]} scale={[0.03, 0.25, 0.03]} look={{ color: '#fffdf5', roughness: 0.6 }} />
          {held.malai && <Model name="kitchen" node="dollop" position={[0, 0.072, 0]} />}
        </group>
      );
    case 'stuffed':
      return (
        <group>
          <Model name="kitchen" node="dough_ball" />
          <Model name="kitchen" node="aloo_filling" position={[0, 0.02, 0]} scale={[0.18, 0.35, 0.18]} />
        </group>
      );
    case 'rolled': {
      // a raw paratha, rounder and wider the better it was rolled
      const k = 0.7 + 0.3 * Math.min(1, held.roll);
      return <Model name="kitchen" node="paratha" rotation={[0.4, 0, 0]} scale={[k, 0.6, k * (held.roll >= 0.85 ? 1 : 0.85)]} look={{ color: '#ead2a0', roughness: 0.9 }} />;
    }
    case 'dough':
      return <Model name="kitchen" node="dough_ball" />;
    case 'ingredient':
      return <Model name="kitchen" node={ING_PIECE[held.ing]} position={[0, -0.04, 0]} />;
    case 'batter':
      return (
        <group position={[0, -0.03, 0]} scale={0.85}>
          <Model name="mixing_bowl" />
          <Model name="kitchen" node="whisked" position={[0, 0.04, 0]} look={{ color: held.whisk > 0.7 ? '#f7d15a' : '#e8b93a' }} />
          {held.masala && <Model name="kitchen" node="omelette_masala" position={[0, 0.034, 0]} scale={[0.6, 1, 0.6]} />}
        </group>
      );
    case 'thali':
      return (
        <group rotation={[0.35, 0, 0]} position={[-0.05, -0.04, 0]}>
          <Model name="thali" />
          {held.roti.length + (held.paratha?.length ?? 0) + (held.dal !== null ? 1 : 0) + (held.curry !== undefined ? 1 : 0) +
            (held.omelette !== undefined ? 1 : 0) > 0 && (held.age ?? 0) < FOOD_WARM_SEC && (
            <HeldSteam warmth={1 - (held.age ?? 0) / FOOD_WARM_SEC} />
          )}
          {held.roti.slice(0, 6).map((_, i) => (
            <Model key={i} name="kitchen" node="roti" position={[0.04, 0.008 + i * 0.006, 0.03]} rotation={[0, i * 0.4, 0]} scale={[0.68, 0.6, 0.68]}
              look={{ color: '#c98f45' }} />
          ))}
          {(held.paratha ?? []).slice(0, 3).map((q, i) => (
            <group key={`p${i}`} position={[0.04, 0.012 + i * 0.01, 0.0]}>
              <Model name="kitchen" node="paratha" rotation={[0, i * 0.7, 0]} scale={0.9} look={{ color: PARATHA_COLOUR(q), roughness: 0.45 }} />
              {held.butter && i === Math.min(2, (held.paratha?.length ?? 1) - 1) && <Model name="kitchen" node="dollop" position={[0.01, 0.01, 0.01]} />}
            </group>
          ))}
          {held.omelette !== undefined && (
            <Model name="kitchen" node="omelette" position={[0.05, 0.012, 0.02]} scale={[0.62, 0.8, 0.62]} look={{ color: OMELETTE_COLOUR(held.omelette), roughness: 0.5 }} />
          )}
          {held.dal !== null && (
            <Model name="kitchen" node="liquid" position={KATORI[0]} scale={[0.038, 0.3, 0.038]} look={{ color: '#c9902e', roughness: 0.45 }} />
          )}
          {held.curry !== undefined && <Model name="kitchen" node="curry" position={KATORI[1]} scale={[0.19, 0.6, 0.19]} />}
        </group>
      );
    case 'dirty':
      return (
        <group rotation={[0.3, 0, 0]}>
          {Array.from({ length: Math.min(held.thalis, 4) }, (_, i) => (
            <Model key={i} name="thali" position={[0, i * 0.02, 0]} />
          ))}
          {Array.from({ length: Math.min(held.glasses, 3) }, (_, i) => (
            <Model key={`g${i}`} name="chai_glass" position={[0.08 - i * 0.06, 0.02 + held.thalis * 0.02, 0.05]} />
          ))}
          <Model name="kitchen" node="smear" position={[0, 0.012 + Math.max(0, Math.min(held.thalis, 4) - 1) * 0.02, 0]} />
        </group>
      );
  }
}

/** The player's own hand and forearm (Blender, two grips): under a small item, or gripping the rim of a
 * thali with the thumb on top. */
function Hand({ wide }: { wide: boolean }) {
  if (wide) {
    // at the thali's right rim: palm up under it, fingers curling up round the rim, thumb pressing on top
    return (
      <group position={[0.185, -0.022, 0.02]} rotation={[0.25, 0.75, 0]}>
        <group rotation={[0, 0, Math.PI]}>
          <Model name="fp" node="hand_thali" />
        </group>
      </group>
    );
  }
  // wrapped round the right side of a glass or bowl: palm toward it, fingers curling round its front
  return (
    <group position={[0.06, -0.01, 0.01]} rotation={[0.15, 0.35, -Math.PI / 2]}>
      <Model name="fp" node="hand_glass" />
    </group>
  );
}

/** Seconds a pick-up or put-down movement takes. */
const REACH_SEC = 0.28;
const reachFrom = new THREE.Vector3(0.05, -0.32, -0.28); // where the hand comes up from, relative to rest
const ease = (x: number) => 1 - Math.pow(1 - Math.min(1, Math.max(0, x)), 3);

/** Whatever the player is holding, shown in the lower right of their view. Picking something up, the hand
 * comes up from below with it; putting it down, the hand reaches forward and drops away. */
export function HeldItem() {
  const held = useGame((s) => s.kitchen.held);
  const cinematic = useGame((s) => s.cinematic);
  const group = useRef<THREE.Group>(null);
  const camera = useThree((s) => s.camera);
  // the last thing held, kept on screen through the put-down movement
  const [shown, setShown] = useState(held);
  const change = useRef({ at: -1, putting: false });
  const clockRef = useRef(0);
  useEffect(() => {
    change.current = { at: clockRef.current, putting: !held };
    if (held) setShown(held);
  }, [held]);

  useFrame(({ clock }) => {
    clockRef.current = clock.elapsedTime;
    const g = group.current;
    if (!g) return;
    const k = change.current.at < 0 ? 1 : (clock.elapsedTime - change.current.at) / REACH_SEC;
    target.copy(offset);
    if (change.current.putting) {
      // reach forward and down, then gone
      target.addScaledVector(reachFrom, -0.4 * ease(k)).y -= 0.25 * ease(k) * ease(k);
      if (k >= 1 && shown) setShown(null);
    } else {
      target.addScaledVector(reachFrom, 1 - ease(k));
    }
    target.y += Math.sin(clock.elapsedTime * 2) * 0.004; // gentle hand sway
    camera.localToWorld(target);
    g.position.copy(target);
    g.quaternion.copy(camera.quaternion);
  });

  if (!shown || cinematic) return null;
  return (
    <group ref={group}>
      <Contents held={shown} />
      <Hand wide={shown.kind === 'thali' || shown.kind === 'dirty'} />
    </group>
  );
}

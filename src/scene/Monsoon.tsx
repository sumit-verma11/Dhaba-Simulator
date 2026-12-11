// The dhaba's monsoon pieces: the tin roof in sections (whole, torn off by the storm, or rebuilt with
// shiny new sheets), bamboo ladders up to the broken sections, the brick walls once built, the generator
// shed with its diesel cans, the fridge, and the non-veg station on the serving counter (curry handi,
// egg tray, bowl, small tawa, chicken tray, pyaaz-mirch). Rendering only: state lives in the store.
import { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { CuboidCollider, RigidBody } from '@react-three/rapier';
import * as THREE from 'three';
import { useGame } from '../game/store';
import { powerOn } from '../game/weather';
import { hasPower } from '../game/estate';
import { brownLabel } from '../game/curry';
import { omeletteSide } from '../game/omelette';
import { Model } from './ChaiStation';
import { Interactable } from './Interaction';
import { usePbr } from './materials';
import { ROOF_SECTIONS, ROOF_SLOPE, ROOF_X, ROOF_Y, ROOF_Z } from './layout';

/** Lights, fans and the fridge have power right now (the grid, or the generator). */
export function usePowered() {
  return useGame((s) => hasPower(s.kitchen.estate, powerOn(s.kitchen.weather, s.minutes)));
}

const roofY = (z: number) => ROOF_Y + ROOF_SLOPE * z;

/** The roof: one sheet over the kitchen and four sections over the charpais, each whole, broken or new. */
export function Roof() {
  const roof = useGame((s) => s.kitchen.estate.roof);
  const repairs = useGame((s) => s.kitchen.estate.repairs);
  const old = usePbr('tin', [4, 3], { roughness: 0.8 });
  const fresh = useMemo(() => {
    const m = old.clone();
    m.color = new THREE.Color('#e9eef2');
    m.roughness = 0.35;
    m.metalness = 0.75;
    return m;
  }, [old]);
  const depth = -ROOF_Z[0];
  return (
    <group>
      {/* the kitchen half never blows off */}
      <mesh position={[0, roofY(ROOF_Z[1] / 2), ROOF_Z[1] / 2]} rotation={[-ROOF_SLOPE, 0, 0]} castShadow receiveShadow material={old}>
        <boxGeometry args={[ROOF_X[1] - ROOF_X[0] + 0.3, 0.05, ROOF_Z[1] + 0.05]} />
      </mesh>
      {ROOF_SECTIONS.map(([a, b], i) => {
        const w = b - a;
        const cx = (a + b) / 2;
        const cz = ROOF_Z[0] / 2;
        if (roof[i] !== 'broken') {
          return (
            <mesh key={i} position={[cx, roofY(cz), cz]} rotation={[-ROOF_SLOPE, 0, 0]} castShadow receiveShadow material={roof[i] === 'new' ? fresh : old}>
              <boxGeometry args={[w + 0.02, 0.05, depth]} />
            </mesh>
          );
        }
        // torn off: bare purlins, a couple of sheets hanging bent, and new sheets nailed so far
        const nailed = repairs[i] ?? 0;
        return (
          <group key={i}>
            {[-2.2, -4.4].map((z) => (
              <mesh key={z} position={[cx, roofY(z) - 0.06, z]} castShadow>
                <boxGeometry args={[w, 0.07, 0.07]} />
                <meshStandardMaterial color="#6b4a2c" roughness={0.9} />
              </mesh>
            ))}
            <Model name="tin_sheet" position={[cx - w * 0.25, roofY(-0.4) - 0.05, -0.4]} rotation={[Math.PI + 0.25, 0, 0.1 * i]} scale={[1, 1.1, 1]} />
            {i % 2 === 1 && <Model name="tin_sheet" position={[cx + w * 0.2, roofY(-1) - 0.05, -1]} rotation={[Math.PI + 0.6, 0.3, -0.2]} />}
            {Array.from({ length: nailed }, (_, k) => (
              <mesh key={k} position={[a + (w / 3) * (k + 0.5), roofY(cz), cz]} rotation={[-ROOF_SLOPE, 0, 0]} castShadow material={fresh}>
                <boxGeometry args={[w / 3 + 0.02, 0.05, depth]} />
              </mesh>
            ))}
            <Interactable target={`roof${i}`} position={[cx, 0, ROOF_Z[0] + 0.15]}>
              <group rotation={[-0.25, 0, 0]}>
                <Model name="ladder" />
              </group>
              <mesh position={[0, 1.5, 0.2]}>
                <boxGeometry args={[0.8, 3, 0.5]} />
                <meshBasicMaterial visible={false} />
              </mesh>
            </Interactable>
          </group>
        );
      })}
    </group>
  );
}

/** Pucca brick walls round the seating once they are built: waist-high at the front with a gap to walk in,
 * full height at the sides. */
export function BrickWalls() {
  const brick = useGame((s) => s.kitchen.estate.walls === 'brick');
  const front = usePbr('brick', [3, 0.4]);
  const side = usePbr('brick', [2, 1.2]);
  if (!brick) return null;
  return (
    <RigidBody type="fixed" colliders="cuboid">
      {/* front: two runs either side of the entrance */}
      <mesh position={[-5.4, 0.65, -6.05]} castShadow receiveShadow material={front}>
        <boxGeometry args={[5.4, 0.9, 0.25]} />
      </mesh>
      <mesh position={[5.4, 0.65, -6.05]} castShadow receiveShadow material={front}>
        <boxGeometry args={[5.4, 0.9, 0.25]} />
      </mesh>
      {/* sides of the seating, up to the roof */}
      <mesh position={[-7.9, 1.6, -2.6]} castShadow receiveShadow material={side}>
        <boxGeometry args={[0.25, 2.8, 7]} />
      </mesh>
      <mesh position={[7.9, 1.6, -2.6]} castShadow receiveShadow material={side}>
        <boxGeometry args={[0.25, 2.8, 7]} />
      </mesh>
      {/* plastered coping on the front walls */}
      {[-5.4, 5.4].map((x) => (
        <mesh key={x} position={[x, 1.12, -6.05]} receiveShadow>
          <boxGeometry args={[5.45, 0.05, 0.3]} />
          <meshStandardMaterial color="#e6d6b8" roughness={0.9} />
        </mesh>
      ))}
    </RigidBody>
  );
}

const GEN = [9.3, 0, 4.2] as const;

/** Puffs of exhaust from the generator's muffler while it runs. */
function Exhaust() {
  const mesh = useRef<THREE.InstancedMesh>(null);
  const dummy = useMemo(() => new THREE.Object3D(), []);
  const N = 12;
  useFrame(({ clock }) => {
    const m = mesh.current;
    if (!m) return;
    const running = useGame.getState().kitchen.estate.generator.running;
    m.visible = running;
    if (!running) return;
    const t = clock.elapsedTime;
    for (let i = 0; i < N; i++) {
      const k = (t * 0.6 + i / N) % 1;
      dummy.position.set(0.15 + k * 0.4, 0.5 + k * 1.4, -0.22 - k * 0.2);
      dummy.scale.setScalar(0.04 + k * 0.16);
      dummy.updateMatrix();
      m.setMatrixAt(i, dummy.matrix);
    }
    m.instanceMatrix.needsUpdate = true;
  });
  return (
    <instancedMesh ref={mesh} args={[undefined, undefined, N]} frustumCulled={false}>
      <sphereGeometry args={[1, 8, 6]} />
      <meshBasicMaterial color="#5a5a5a" transparent opacity={0.1} depthWrite={false} />
    </instancedMesh>
  );
}

/** The generator under a little tin lean-to outside the kitchen's side wall, with its diesel cans. */
export function GeneratorShed() {
  const owned = useGame((s) => s.kitchen.estate.generator.owned);
  const cans = useGame((s) => Math.ceil(s.kitchen.pantry.stock.diesel / 10));
  const body = useRef<THREE.Group>(null);
  const lamp = useRef<THREE.MeshStandardMaterial>(null);
  useFrame(({ clock }) => {
    const running = useGame.getState().kitchen.estate.generator.running;
    if (body.current) {
      // the whole machine shivers on its rubber feet while it runs
      const t = clock.elapsedTime * 60;
      body.current.position.set(running ? Math.sin(t) * 0.003 : 0, running ? Math.abs(Math.sin(t * 1.3)) * 0.003 : 0, running ? Math.cos(t * 0.7) * 0.002 : 0);
    }
    if (lamp.current) lamp.current.emissiveIntensity = running ? 3 : 0;
  });
  return (
    <group position={GEN as unknown as [number, number, number]}>
      {/* concrete pad and lean-to */}
      <mesh position={[0, 0.05, 0]} receiveShadow>
        <boxGeometry args={[1.8, 0.1, 1.6]} />
        <meshStandardMaterial color="#8d8a84" roughness={1} />
      </mesh>
      {[-0.8, 0.8].map((z) => (
        <mesh key={z} position={[0.8, 1.15, z]} castShadow>
          <cylinderGeometry args={[0.04, 0.04, 2.2, 6]} />
          <meshStandardMaterial color="#6b4a2c" roughness={0.9} />
        </mesh>
      ))}
      <mesh position={[0.1, 2.25, 0]} rotation={[0, 0, -0.18]} castShadow receiveShadow>
        <boxGeometry args={[1.8, 0.04, 1.9]} />
        <meshStandardMaterial color="#8f877c" roughness={0.6} metalness={0.6} />
      </mesh>
      <RigidBody type="fixed" colliders={false}>
        <CuboidCollider args={[0.45, 0.4, 0.35]} position={[0, 0.5, 0]} />
      </RigidBody>
      {owned ? (
        <Interactable target="generator" position={[0, 0.1, 0]}>
          <group ref={body} rotation={[0, Math.PI / 2, 0]}>
            <Model name="generator" />
            <mesh position={[0.25, 0.55, -0.29]}>
              <sphereGeometry args={[0.012, 8, 6]} />
              <meshStandardMaterial ref={lamp} color="#3a1" emissive="#5f3" emissiveIntensity={0} />
            </mesh>
            <Exhaust />
          </group>
          <mesh position={[0, 0.4, 0]}>
            <boxGeometry args={[0.7, 0.8, 0.9]} />
            <meshBasicMaterial visible={false} />
          </mesh>
        </Interactable>
      ) : (
        <Interactable target="generator" position={[0, 0.1, 0]}>
          {/* an empty pad with a hand-painted sign */}
          <mesh position={[0, 0.5, 0]}>
            <boxGeometry args={[0.7, 0.8, 0.9]} />
            <meshBasicMaterial visible={false} />
          </mesh>
        </Interactable>
      )}
      {Array.from({ length: Math.min(4, cans) }, (_, i) => (
        <Model key={i} name="jerrycan" position={[-0.55, 0.1, -0.55 + i * 0.22]} rotation={[0, Math.PI / 2, 0]} />
      ))}
    </group>
  );
}

/** The fridge in the kitchen's back corner, its canopy lit while there is power. */
export function Fridge() {
  const owned = useGame((s) => s.kitchen.estate.fridge);
  const powered = usePowered();
  if (!owned) return null;
  return (
    <group position={[7.15, 0.2, 5.35]} rotation={[0, Math.PI, 0]}>
      <RigidBody type="fixed" colliders={false}>
        <CuboidCollider args={[0.34, 0.95, 0.32]} position={[0, 0.95, 0]} />
      </RigidBody>
      <Model name="fridge" />
      {powered && <pointLight position={[0, 1.2, -0.45]} color="#dff4ff" intensity={1.2} distance={2.5} />}
    </group>
  );
}

// --- the non-veg station on the serving counter (left end) ---
const COUNTER_Y = 1.04;
const CZ = 1.2;

/** What is in the curry handi: oil and onions going from pale to golden to black, then red curry. */
function HandiContents() {
  const ref = useRef<THREE.Mesh>(null);
  const mat = useRef<THREE.MeshStandardMaterial>(null);
  const stage = useGame((s) => s.kitchen.handi.stage);
  useFrame(() => {
    const h = useGame.getState().kitchen.handi;
    if (!mat.current || !ref.current) return;
    ref.current.visible = h.stage !== 'empty';
    if (h.stage === 'bhuna') {
      const c = { raw: '#e8dcc8', soft: '#d6b07a', golden: '#a86a2a', dark: '#5e3417', black: '#1f140c' }[brownLabel(h.brown)];
      mat.current.color.set(c);
      ref.current.position.y = 0.06;
    } else {
      mat.current.color.set('#8e2d12'); // rich red-brown curry
      ref.current.position.y = h.stage === 'ready' ? 0.06 + 0.12 * (h.servings / 5) : 0.17;
    }
  });
  return (
    <mesh ref={ref} position={[0, 0.06, 0]} visible={stage !== 'empty'}>
      <cylinderGeometry args={[0.2, 0.2, 0.012, 28]} />
      <meshStandardMaterial ref={mat} color="#e8dcc8" roughness={0.35} />
    </mesh>
  );
}

/** Two eggs (or whisked yellow froth) in the steel bowl. */
function BowlContents() {
  const bowl = useGame((s) => s.kitchen.bowl);
  return (
    <group>
      {bowl.whisk !== null ? (
        <mesh position={[0, 0.045, 0]}>
          <cylinderGeometry args={[0.085, 0.085, 0.01, 20]} />
          <meshStandardMaterial color={bowl.whisk > 0.7 ? '#f7d15a' : '#e8b93a'} roughness={0.5} />
        </mesh>
      ) : (
        Array.from({ length: bowl.eggs }, (_, i) => (
          <group key={i} position={[i * 0.05 - 0.025, 0.03, 0]}>
            <mesh>
              <sphereGeometry args={[0.028, 12, 8]} />
              <meshStandardMaterial color="#f7f3e8" roughness={0.3} />
            </mesh>
            <mesh position={[0, 0.012, 0]}>
              <sphereGeometry args={[0.014, 10, 8]} />
              <meshStandardMaterial color="#f0a91c" roughness={0.3} />
            </mesh>
          </group>
        ))
      )}
      {bowl.masala && bowl.whisk === null && (
        <mesh position={[0.02, 0.05, 0.02]}>
          <sphereGeometry args={[0.02, 8, 6]} />
          <meshStandardMaterial color="#d9c5d6" roughness={0.6} />
        </mesh>
      )}
    </group>
  );
}

/** The omelette on the small tawa: yellow and glossy when runny, browning as it cooks. */
function OmeletteOnTawa() {
  const t = useGame((s) => s.kitchen.andaTawa);
  if (!t) return null;
  const top = t.up; // what we see is the side facing up
  const colour = { raw: '#f6d24a', set: '#f2c64a', golden: '#d99a2b', brown: '#9c5a1c', burnt: '#2a1a10' }[omeletteSide(top)];
  return (
    <group position={[0, 0.055, 0]}>
      <mesh scale={[1, 0.25, 1]}>
        <sphereGeometry args={[0.13, 20, 10]} />
        <meshStandardMaterial color={colour} roughness={omeletteSide(top) === 'raw' ? 0.15 : 0.55} />
      </mesh>
      {t.batter.masala &&
        [0, 1, 2, 3, 4, 5].map((i) => (
          <mesh key={i} position={[Math.cos(i * 1.1) * 0.07, 0.03, Math.sin(i * 1.1) * 0.07]}>
            <boxGeometry args={[0.012, 0.006, 0.012]} />
            <meshStandardMaterial color={i % 2 ? '#3f8f2a' : '#e9d2e0'} />
          </mesh>
        ))}
    </group>
  );
}

/** Steam over whichever pot is cooking. */
function Steam({ on, position }: { on: () => boolean; position: [number, number, number] }) {
  const mesh = useRef<THREE.InstancedMesh>(null);
  const dummy = useMemo(() => new THREE.Object3D(), []);
  const N = 8;
  useFrame(({ clock }) => {
    const m = mesh.current;
    if (!m) return;
    m.visible = on();
    if (!m.visible) return;
    const t = clock.elapsedTime;
    for (let i = 0; i < N; i++) {
      const k = (t * 0.45 + i / N) % 1;
      dummy.position.set(Math.sin(i * 2.3 + t) * 0.05, k * 0.5, Math.cos(i * 1.7) * 0.05);
      dummy.scale.setScalar(0.03 + k * 0.08);
      dummy.updateMatrix();
      m.setMatrixAt(i, dummy.matrix);
    }
    m.instanceMatrix.needsUpdate = true;
  });
  return (
    <instancedMesh ref={mesh} args={[undefined, undefined, N]} position={position} frustumCulled={false}>
      <sphereGeometry args={[1, 8, 6]} />
      <meshBasicMaterial color="#ffffff" transparent opacity={0.16} depthWrite={false} />
    </instancedMesh>
  );
}

/** Curry handi on a gas burner, the chicken tray, eggs, pyaaz-mirch, the bowl and the anda tawa. */
export function NonVegStation() {
  const unlocked = useGame((s) => s.kitchen.rules.menu.includes('curry') || s.kitchen.rules.menu.includes('omelette'));
  const chicken = useGame((s) => s.kitchen.pantry.stock.chicken > 0);
  const eggs = useGame((s) => s.kitchen.pantry.stock.eggs > 0);
  if (!unlocked) return null;
  return (
    <group>
      {/* two-burner stove: handi on the left burner, the small tawa on the right */}
      <group position={[-4.15, COUNTER_Y, CZ]}>
        <Model name="gas_stove" />
        <Interactable target="handi" position={[-0.19, 0.13, 0]}>
          <group scale={0.62}>
            <Model name="curry_handi" />
            <HandiContents />
          </group>
          <mesh position={[0, 0.15, 0]}>
            <cylinderGeometry args={[0.25, 0.25, 0.32, 12]} />
            <meshBasicMaterial visible={false} />
          </mesh>
        </Interactable>
        <Steam on={() => ['bhuna', 'simmer', 'ready'].includes(useGame.getState().kitchen.handi.stage)} position={[-0.19, 0.32, 0]} />
        <Interactable target="anda_tawa" position={[0.2, 0.14, 0]}>
          <Model name="tawa" scale={0.62} />
          <OmeletteOnTawa />
          <mesh position={[0, 0.04, 0]}>
            <cylinderGeometry args={[0.17, 0.17, 0.1, 12]} />
            <meshBasicMaterial visible={false} />
          </mesh>
        </Interactable>
      </group>
      <Interactable target="chicken" position={[-4.85, COUNTER_Y, CZ + 0.05]}>
        {chicken ? <Model name="chicken_tray" rotation={[0, Math.PI / 2, 0]} /> : null}
        <mesh position={[0, 0.05, 0]}>
          <boxGeometry args={[0.3, 0.1, 0.4]} />
          <meshBasicMaterial visible={false} />
        </mesh>
      </Interactable>
      <Interactable target="egg_tray" position={[-3.45, COUNTER_Y, CZ + 0.08]}>
        {eggs ? <Model name="egg_tray" /> : null}
        <mesh position={[0, 0.04, 0]}>
          <boxGeometry args={[0.32, 0.08, 0.32]} />
          <meshBasicMaterial visible={false} />
        </mesh>
      </Interactable>
      <Interactable target="bowl" position={[-3.08, COUNTER_Y, CZ - 0.08]}>
        <Model name="mixing_bowl" />
        <BowlContents />
      </Interactable>
      <Interactable target="pyaaz" position={[-2.8, COUNTER_Y, CZ + 0.14]}>
        <Model name="pyaaz_plate" />
      </Interactable>
    </group>
  );
}

// What the monsoon looks like: rain streaks around the player that slant with the wind and stop under
// the roof (but pour through where it is broken), drips off the roof edge, puddles that spread as the
// ground soaks, floodwater over the lot, and lightning that lights up the whole plot.
// Rendering only: the weather itself is simulated in game/weather.ts.
import { useMemo, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { useGame } from '../game/store';
import { roofCovers } from './layout';
import { fx } from './weatherFx';

const DROPS = 3600;
const BOX = { x: 36, y: 22, z: 36 }; // rain volume around the camera
const FALL = 17; // m/s
const dummy = new THREE.Object3D();

/** Streaks of rain. Each drop is a thin vertical quad; the count shown follows the rain's strength. */
function Rain() {
  const mesh = useRef<THREE.InstancedMesh>(null);
  const camera = useThree((s) => s.camera);
  const drops = useMemo(() => {
    const a = new Float32Array(DROPS * 3);
    for (let i = 0; i < DROPS; i++) {
      a[i * 3] = (Math.random() - 0.5) * BOX.x;
      a[i * 3 + 1] = Math.random() * BOX.y;
      a[i * 3 + 2] = (Math.random() - 0.5) * BOX.z;
    }
    return a;
  }, []);
  const geometry = useMemo(() => {
    const g = new THREE.PlaneGeometry(0.011, 0.7);
    g.translate(0, 0.375, 0);
    return g;
  }, []);
  useFrame((_, delta) => {
    const m = mesh.current;
    if (!m) return;
    (window as unknown as { __cameraPos?: THREE.Vector3 }).__cameraPos = camera.position; // for the rain-on-tin sound
    const w = useGame.getState().kitchen.weather;
    const roof = useGame.getState().kitchen.estate.roof;
    const count = Math.floor(DROPS * Math.min(1, w.rain * 1.15));
    m.count = count;
    m.visible = count > 0;
    if (!count) return;
    const dt = Math.min(delta, 0.05);
    const slant = w.wind * 0.55; // wind pushes the rain sideways (+x, off the fields)
    const cx = camera.position.x;
    const cz = camera.position.z;
    for (let i = 0; i < count; i++) {
      let x = drops[i * 3];
      let y = drops[i * 3 + 1] - FALL * dt;
      let z = drops[i * 3 + 2];
      x += FALL * dt * slant;
      if (y < 0) {
        y += BOX.y;
        x = (Math.random() - 0.5) * BOX.x;
        z = (Math.random() - 0.5) * BOX.z;
      }
      if (x > BOX.x / 2) x -= BOX.x;
      drops[i * 3] = x;
      drops[i * 3 + 1] = y;
      drops[i * 3 + 2] = z;
      const wx = cx + x;
      const wz = cz + z;
      // under an intact roof the drop is hidden
      dummy.position.set(wx, roofCovers(wx, y, wz, roof) ? -50 : y, wz);
      dummy.rotation.set(0, Math.atan2(camera.position.x - wx, camera.position.z - wz), -slant * 0.9);
      dummy.updateMatrix();
      m.setMatrixAt(i, dummy.matrix);
    }
    m.instanceMatrix.needsUpdate = true;
  });
  return (
    <instancedMesh ref={mesh} args={[geometry, undefined, DROPS]} frustumCulled={false}>
      <meshBasicMaterial color="#cfd8e0" transparent opacity={0.26} depthWrite={false} />
    </instancedMesh>
  );
}

/** Water running off the front edge of the roof in strings of drips, and pouring through broken sections. */
function RoofRunoff() {
  const mesh = useRef<THREE.InstancedMesh>(null);
  const N = 90;
  const spots = useMemo(() => Array.from({ length: N }, (_, i) => ({ x: -8.2 + (16.4 * i) / (N - 1) + (Math.random() - 0.5) * 0.1, phase: Math.random() })), []);
  useFrame(({ clock }) => {
    const m = mesh.current;
    if (!m) return;
    const rain = useGame.getState().kitchen.weather.rain;
    m.visible = rain > 0.15;
    if (!m.visible) return;
    const t = clock.elapsedTime;
    spots.forEach((sp, i) => {
      const fall = ((t * 1.8 + sp.phase) % 1) * 2.7;
      dummy.position.set(sp.x, 2.75 - fall, -6.32);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(1, 0.6 + rain, 1);
      dummy.updateMatrix();
      m.setMatrixAt(i, dummy.matrix);
    });
    m.instanceMatrix.needsUpdate = true;
  });
  return (
    <instancedMesh ref={mesh} args={[undefined, undefined, N]} frustumCulled={false}>
      <cylinderGeometry args={[0.012, 0.012, 0.35, 4]} />
      <meshBasicMaterial color="#d6e2ea" transparent opacity={0.45} depthWrite={false} />
    </instancedMesh>
  );
}

/** Puddles on the lot and round the dhaba: they grow as the ground gets wetter and shrink as it dries. */
function Puddles() {
  const mesh = useRef<THREE.InstancedMesh>(null);
  const spots = useMemo(() => {
    const out: { x: number; z: number; r: number; rot: number }[] = [];
    let seed = 11;
    const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    for (let i = 0; i < 26; i++) out.push({ x: -30 + rnd() * 60, z: -22 + rnd() * 12, r: 0.8 + rnd() * 2.2, rot: rnd() * Math.PI });
    for (let i = 0; i < 8; i++) out.push({ x: -12 + rnd() * 24, z: -9 + rnd() * 2.2, r: 0.5 + rnd() * 1.2, rot: rnd() * Math.PI });
    return out;
  }, []);
  useFrame(() => {
    const m = mesh.current;
    if (!m) return;
    const wet = fx.wetness;
    m.visible = wet > 0.05;
    if (!m.visible) return;
    spots.forEach((p, i) => {
      dummy.position.set(p.x, 0.018 + i * 0.0002, p.z);
      dummy.rotation.set(-Math.PI / 2, 0, p.rot);
      const s = p.r * Math.min(1, wet * 1.2);
      dummy.scale.set(s, s * 0.6, 1);
      dummy.updateMatrix();
      m.setMatrixAt(i, dummy.matrix);
    });
    m.instanceMatrix.needsUpdate = true;
  });
  return (
    <instancedMesh ref={mesh} args={[undefined, undefined, spots.length]} receiveShadow>
      <circleGeometry args={[1, 24]} />
      <meshStandardMaterial color="#4a4033" roughness={0.08} metalness={0.3} transparent opacity={0.8} depthWrite={false} />
    </instancedMesh>
  );
}

/** Muddy floodwater over the lot and the highway; it laps gently, and stops at the dhaba's raised floor. */
function Floodwater() {
  const mesh = useRef<THREE.Mesh>(null);
  const geometry = useMemo(() => {
    const g = new THREE.PlaneGeometry(140, 42, 70, 21);
    g.rotateX(-Math.PI / 2);
    return g;
  }, []);
  const base = useMemo(() => Float32Array.from(geometry.attributes.position.array), [geometry]);
  useFrame(({ clock }) => {
    const m = mesh.current;
    if (!m) return;
    const level = useGame.getState().kitchen.weather.flood;
    m.visible = level > 0.02;
    if (!m.visible) return;
    // 1.0 is knee deep at the lowest bay: about 0.45 m
    m.position.y = -0.04 + level * 0.45;
    const t = clock.elapsedTime;
    const pos = geometry.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i++) {
      const x = base[i * 3];
      const z = base[i * 3 + 2];
      pos.setY(i, Math.sin(x * 0.35 + t * 1.3) * 0.015 + Math.cos(z * 0.5 + t * 0.9) * 0.012);
    }
    pos.needsUpdate = true;
    geometry.computeVertexNormals();
  });
  return (
    <mesh ref={mesh} geometry={geometry} position={[0, 0, -27.4]} receiveShadow>
      <meshStandardMaterial color="#7a6646" roughness={0.12} metalness={0.15} transparent opacity={0.88} />
    </mesh>
  );
}

/** A lightning bolt flashes across the sky for an instant with each strike. */
function Lightning() {
  const ref = useRef<THREE.Mesh>(null);
  const geometry = useMemo(() => {
    // a jagged bolt: a thin strip zig-zagging down
    const pts: THREE.Vector3[] = [];
    let x = 0;
    for (let i = 0; i <= 12; i++) {
      pts.push(new THREE.Vector3(x, 60 - i * 5, 0));
      x += (Math.random() - 0.5) * 6;
    }
    return new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts, false, 'catmullrom', 0), 48, 0.35, 4, false);
  }, []);
  const last = useRef(0);
  useFrame(({ camera }) => {
    const m = ref.current;
    if (!m) return;
    const flash = useGame.getState().kitchen.weather.flash;
    m.visible = flash > 0.35;
    if (flash > 0.9 && last.current <= 0.9) {
      // somewhere new in the sky beyond the highway each strike
      const a = Math.random() * Math.PI - Math.PI / 2;
      m.position.set(camera.position.x + Math.sin(a) * 140, 0, camera.position.z - 120 + Math.random() * 40);
    }
    last.current = flash;
    (m.material as THREE.MeshBasicMaterial).opacity = Math.min(1, flash);
  });
  return (
    <mesh ref={ref} geometry={geometry} visible={false} frustumCulled={false}>
      <meshBasicMaterial color="#f2f4ff" transparent toneMapped={false} fog={false} />
    </mesh>
  );
}

/** Raindrops landing: little rings that spread and fade on puddles, the wet ground and the floodwater
 * (never under an intact roof). More of them the harder it rains. */
function Splashes() {
  const mesh = useRef<THREE.InstancedMesh>(null);
  const camera = useThree((s) => s.camera);
  const N = 140;
  const LIFE = 0.45;
  const rings = useMemo(() => Array.from({ length: N }, () => ({ x: 0, y: -50, z: 0, age: LIFE * Math.random(), size: 1 })), []);
  const black = useMemo(() => new THREE.Color(0, 0, 0), []);
  const colour = useMemo(() => new THREE.Color(), []);
  const geometry = useMemo(() => {
    const g = new THREE.RingGeometry(0.8, 1, 20);
    g.rotateX(-Math.PI / 2);
    return g;
  }, []);
  useFrame((_, delta) => {
    const m = mesh.current;
    if (!m) return;
    const s = useGame.getState().kitchen;
    const rain = s.weather.rain;
    m.visible = rain > 0.15;
    if (!m.visible) return;
    const dt = Math.min(delta, 0.05);
    const active = Math.floor(N * Math.min(1, rain));
    const water = -0.04 + s.weather.flood * 0.45;
    for (let i = 0; i < N; i++) {
      const r = rings[i];
      r.age += dt;
      if (r.age >= LIFE) {
        r.age = 0;
        if (i >= active) {
          r.y = -50;
        } else {
          // a new drop lands somewhere around the player
          const a = Math.random() * Math.PI * 2;
          const d = 1.5 + Math.random() * 13;
          r.x = camera.position.x + Math.cos(a) * d;
          r.z = camera.position.z + Math.sin(a) * d;
          const onFloor = Math.abs(r.x) < 8.3 && Math.abs(r.z) < 6.3;
          const floorY = onFloor ? 0.21 : 0.025;
          r.y = roofCovers(r.x, 1, r.z, s.estate.roof) ? -50 : Math.max(floorY, s.weather.flood > 0.02 && !onFloor ? water + 0.01 : floorY);
          r.size = 0.06 + Math.random() * 0.08;
        }
      }
      const k = r.age / LIFE;
      dummy.position.set(r.x, r.y, r.z);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.setScalar(r.size * (0.3 + 1.7 * k));
      dummy.updateMatrix();
      m.setMatrixAt(i, dummy.matrix);
      // additive blending: fading to black fades the ring out
      m.setColorAt(i, colour.setRGB(0.55, 0.6, 0.65).lerp(black, k));
    }
    m.instanceMatrix.needsUpdate = true;
    if (m.instanceColor) m.instanceColor.needsUpdate = true;
  });
  return (
    <instancedMesh ref={mesh} args={[geometry, undefined, N]} frustumCulled={false}>
      <meshBasicMaterial color="#ffffff" transparent blending={THREE.AdditiveBlending} depthWrite={false} />
    </instancedMesh>
  );
}

/** Keeps the shared wetness in step with the rain: soaks in fast, dries slowly. */
function Wetness() {
  useFrame((_, delta) => {
    const rain = useGame.getState().kitchen.weather.rain;
    const dt = Math.min(delta, 0.1);
    fx.wetness = rain > 0.1 ? Math.min(1, fx.wetness + dt * rain * 0.08) : Math.max(0, fx.wetness - dt * 0.006);
  });
  return null;
}

export function Weather() {
  return (
    <>
      <Wetness />
      <Rain />
      <RoofRunoff />
      <Puddles />
      <Floodwater />
      <Splashes />
      <Lightning />
    </>
  );
}

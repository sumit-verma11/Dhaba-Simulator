import { useMemo, useRef } from 'react';
import { useWet } from './wetness';
import { useFrame, type ThreeElements } from '@react-three/fiber';
import { useGLTF } from '@react-three/drei';
import * as THREE from 'three';
import { CuboidCollider, RigidBody, type RapierRigidBody } from '@react-three/rapier';
import { useGame } from '../game/store';
import { sunElevation } from '../game/time';
import { pose, usePerson } from './People';
import { studentLook } from './looks';
import { Model } from './ChaiStation';
import { DEPART_SEC, DRIVE_SEC, PULL_OUT_T, type Truck, type VehicleKind } from '../game/customers';
import { arrivalRoute, departureRoute, reverseRoute } from './layout';
import { lookFor, sideTexture, tailboardTexture } from './truckArt';

const base = import.meta.env.BASE_URL;
const URL = `${base}models/truck.glb`;
const CAR_URL = `${base}models/car.glb`;
const BIKE_URL = `${base}models/motorbike.glb`;

/** A vehicle file's detailed piece and its decimated '_lod' piece, switched by distance. */
function vehicleLod(scene: THREE.Object3D, name: string, far: number): THREE.LOD {
  const lod = new THREE.LOD();
  const near = scene.getObjectByName(name);
  const low = scene.getObjectByName(`${name}_lod`);
  if (!near || !low) throw new Error(`vehicle model is missing ${name} or ${name}_lod`);
  lod.addLevel(near.clone(true), 0);
  const lowCopy = low.clone(true);
  lod.addLevel(lowCopy, far);
  lod.userData.far = lowCopy;
  return lod;
}

/** Shadows only from the detailed level, and only where wanted (traffic on the road casts none). */
function setShadows(lod: THREE.LOD, shadow: boolean) {
  lod.traverse((o) => {
    if ((o as THREE.Mesh).isMesh) o.castShadow = shadow;
  });
  (lod.userData.far as THREE.Object3D).traverse((o) => {
    if ((o as THREE.Mesh).isMesh) o.castShadow = false;
  });
}

/** The truck model painted in one of the truck-art schemes. Faces +z. */
export function TruckModel({ look, shadow = true, ...props }: { look: number; shadow?: boolean } & ThreeElements['group']) {
  const { scene } = useGLTF(URL);
  const model = useMemo(() => {
    const c = vehicleLod(scene, 'truck', 28);
    const paint = lookFor(look);
    c.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) return;
      const swap = (m: THREE.Material) => {
        const mat = (m as THREE.MeshStandardMaterial).clone();
        if (mat.name === 'body') mat.color.set(paint.body);
        if (mat.name === 'crown') mat.color.set(paint.crown);
        if (mat.name === 'tarp') mat.color.set(paint.tarp);
        if (mat.name === 'tailboard') mat.map = tailboardTexture(look);
        if (mat.name === 'sideart') mat.map = sideTexture(look);
        mat.needsUpdate = true;
        return mat;
      };
      mesh.material = Array.isArray(mesh.material) ? mesh.material.map(swap) : swap(mesh.material);
    });
    setShadows(c, shadow);
    return c;
  }, [scene, look, shadow]);
  return <primitive object={model} {...props} />;
}

const CAR_COLOURS = ['#c62828', '#fafafa', '#1565c0', '#9e9e9e', '#2e7d32', '#212121', '#f9a825'];
const BIKE_COLOURS = ['#1565c0', '#b71c1c', '#212121', '#6a1b9a', '#ef6c00'];

/** A small car or a motorbike, recoloured by `look`. Faces +z. */
export function SmallVehicle({ kind, look, shadow = true }: { kind: 'car' | 'bike'; look: number; shadow?: boolean }) {
  const { scene } = useGLTF(kind === 'car' ? CAR_URL : BIKE_URL);
  const model = useMemo(() => {
    const c = vehicleLod(scene, kind === 'car' ? 'car' : 'motorbike', kind === 'car' ? 22 : 14);
    const colours = kind === 'car' ? CAR_COLOURS : BIKE_COLOURS;
    c.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) return;
      const swap = (m: THREE.Material) => {
        const mat = (m as THREE.MeshStandardMaterial).clone();
        if (mat.name === 'body') mat.color.set(colours[Math.abs(look) % colours.length]);
        return mat;
      };
      mesh.material = Array.isArray(mesh.material) ? mesh.material.map(swap) : swap(mesh.material);
    });
    setShadows(c, shadow);
    return c;
  }, [scene, kind, look, shadow]);
  return <primitive object={model} />;
}

/** Any vehicle model by kind. Faces +z. */
export function VehicleModel({ kind, look, shadow = true }: { kind: VehicleKind; look: number; shadow?: boolean }) {
  return kind === 'truck' ? <TruckModel look={look} shadow={shadow} /> : <SmallVehicle kind={kind} look={look} shadow={shadow} />;
}


/** Two riders astride a motorbike (the second on the carrier), leaning slightly into the ride. */
export function BikeRiders({ look, count = 2 }: { look: number; count?: number }) {
  return (
    <>
      {Array.from({ length: count }, (_, i) => (
        <Rider key={i} position={[0, 0, i === 0 ? 0.05 : 0.5]} seed={look + i * 0.37} />
      ))}
    </>
  );
}

function Rider({ position, seed }: { position: [number, number, number]; seed: number }) {
  const { model, rig } = usePerson('person_student', studentLook(seed));
  useWet(model);
  useFrame(({ clock }) => {
    pose(rig, 'sit', clock.elapsedTime, 2);
    // astride: thighs forward and apart, hands on the bars
    rig.thigh_L.rotation.z = 0.25;
    rig.thigh_R.rotation.z = -0.25;
    rig.shin_L.rotation.x = 1.2;
    rig.shin_R.rotation.x = 1.2;
    rig.upper_arm_L.rotation.x = -1.0;
    rig.upper_arm_R.rotation.x = -1.0;
    rig.forearm_L.rotation.x = -0.3;
    rig.forearm_R.rotation.x = -0.3;
    rig.torso.rotation.x = -0.15;
    rig.head.rotation.y = 0;
  });
  return (
    <group position={[position[0], 0.9 - 0.745 + position[1], position[2]]}>
      <primitive object={model} />
    </group>
  );
}

const COLLIDERS: Record<VehicleKind, [number, number, number]> = {
  truck: [1.25, 1.6, 3.75],
  car: [0.85, 0.75, 1.9],
  bike: [0.3, 0.6, 0.95],
};

const tangent = new THREE.Vector3();

/** One customer's truck following its route: in from the highway, parked, then out again. */
const quat = new THREE.Quaternion();
const yAxis = new THREE.Vector3(0, 1, 0);

function ParkedTruck({ truck }: { truck: Truck }) {
  const ref = useRef<THREE.Group>(null);
  const body = useRef<RapierRigidBody>(null);
  const vehicle: VehicleKind = truck.vehicle ?? 'truck';
  const routes = useMemo(
    () => ({ arrive: arrivalRoute(truck.bay), reverse: reverseRoute(truck.bay), depart: departureRoute(truck.bay) }),
    [truck.bay],
  );
  useFrame(() => {
    const g = ref.current;
    if (!g) return;
    const live = useGame.getState().kitchen.diner.trucks.find((t) => t.id === truck.id);
    if (!live) return;
    let curve: THREE.Curve<THREE.Vector3>;
    let u: number;
    let backwards = false;
    if (live.phase === 'arriving') {
      const p = Math.min(1, live.t / DRIVE_SEC);
      curve = routes.arrive;
      u = 1 - (1 - p) * (1 - p); // braking all the way in
    } else if (live.phase === 'parked') {
      curve = routes.arrive;
      u = 1;
    } else {
      const p = Math.min(1, live.t / DEPART_SEC);
      if (p < 0.3) {
        curve = routes.reverse;
        const q = p / 0.3;
        u = q * q * (3 - 2 * q);
        backwards = true;
      } else {
        const q = (p - 0.3) / 0.7;
        curve = routes.depart;
        u = q * q; // accelerating away
      }
    }
    const pos = curve.getPointAt(u);
    curve.getTangentAt(Math.min(0.999, Math.max(0.001, u)), tangent);
    if (backwards) tangent.negate();
    g.position.set(pos.x, 0, pos.z);
    g.rotation.y = Math.atan2(tangent.x, tangent.z);
    // the solid body follows the truck, so the player cannot walk through it
    if (body.current) {
      body.current.setNextKinematicTranslation({ x: pos.x, y: COLLIDERS[vehicle][1], z: pos.z });
      quat.setFromAxisAngle(yAxis, g.rotation.y);
      body.current.setNextKinematicRotation(quat);
    }
  });
  return (
    <>
      <group ref={ref}>
        <VehicleModel kind={vehicle} look={truck.look} />
        {vehicle === 'bike' && <RidersWhileMoving truck={truck} />}
        <Headlights kind={vehicle} />
        <Indicator truck={truck} />
      </group>
      <RigidBody ref={body} type="kinematicPosition" colliders={false} position={[0, -50, 0]}>
        <CuboidCollider args={COLLIDERS[vehicle]} />
      </RigidBody>
    </>
  );
}

/** Riders on a customer's bike while it rides in or away; parked, they are off at the charpai. */
function RidersWhileMoving({ truck }: { truck: Truck }) {
  const ref = useRef<THREE.Group>(null);
  useFrame(() => {
    const live = useGame.getState().kitchen.diner.trucks.find((t) => t.id === truck.id);
    if (ref.current) ref.current.visible = !!live && live.phase !== 'parked';
  });
  return (
    <group ref={ref}>
      <BikeRiders look={truck.look} />
    </group>
  );
}

/** The right indicator blinks while a leaving vehicle reverses out and waits at the exit for a gap
 * (it turns right onto the near lane). Bikes have no indicator; riders just look. */
function Indicator({ truck }: { truck: Truck }) {
  const ref = useRef<THREE.Group>(null);
  useFrame(({ clock }) => {
    const live = useGame.getState().kitchen.diner.trucks.find((t) => t.id === truck.id);
    const on = !!live && live.phase === 'departing' && live.t <= PULL_OUT_T + 0.8;
    if (ref.current) ref.current.visible = on && Math.floor(clock.elapsedTime * 2.6) % 2 === 0; // ~80 blinks a minute
  });
  if (truck.vehicle === 'bike') return null;
  const big = truck.vehicle === 'truck';
  const x = big ? -1.22 : -0.86;
  const front = big ? 3.85 : 2.0;
  const back = big ? -3.8 : -1.95;
  return (
    <group ref={ref} visible={false}>
      {[front, back].map((z) => (
        // an amber lens in a chrome bezel on the right flank, facing outward
        <group key={z} position={[x, big ? 0.95 : 0.7, z]} rotation={[0, -Math.PI / 2, 0]}>
          <Model name="kitchen" node="indicator" />
        </group>
      ))}
    </group>
  );
}

const NIGHT = -0.05; // sun elevation below which headlights are on

/** A soft round falloff for the light pools (bright middle fading to nothing at the rim). */
let poolTexture: THREE.Texture | null = null;
function pool() {
  if (poolTexture || typeof document === 'undefined') return poolTexture;
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d')!;
  const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grad.addColorStop(0, 'rgba(255,255,255,1)');
  grad.addColorStop(0.45, 'rgba(255,255,255,0.55)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 64, 64);
  poolTexture = new THREE.CanvasTexture(c);
  return poolTexture;
}

/** Pools of headlight on the road ahead, shown after dark. Cheap fake light: no real lamps. */
export function Headlights({ kind }: { kind: VehicleKind }) {
  const ref = useRef<THREE.Group>(null);
  useFrame(() => {
    if (ref.current) ref.current.visible = sunElevation(useGame.getState().minutes) < NIGHT;
  });
  const front = kind === 'truck' ? 3.9 : kind === 'car' ? 2.0 : 0.8;
  const beams = kind === 'bike' ? [0] : kind === 'car' ? [-0.55, 0.55] : [-0.85, 0.85];
  return (
    <group ref={ref} visible={false}>
      {beams.map((x) => (
        <mesh key={x} position={[x * 0.6, 0.03, front + 5]} rotation={[-Math.PI / 2, 0, 0]} scale={[1, 2.6, 1]}>
          <circleGeometry args={[kind === 'bike' ? 1.1 : 1.6, 20]} />
          <meshBasicMaterial color="#ffe9a8" map={pool()} transparent opacity={0.55} blending={THREE.AdditiveBlending} depthWrite={false} />
        </mesh>
      ))}
    </group>
  );
}

export function CustomerTrucks() {
  const trucks = useGame((s) => s.kitchen.diner.trucks);
  return (
    <group>
      {trucks.map((t) => (
        <ParkedTruck key={t.id} truck={t} />
      ))}
    </group>
  );
}

useGLTF.preload(URL);
useGLTF.preload(CAR_URL);
useGLTF.preload(BIKE_URL);

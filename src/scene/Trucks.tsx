import { useMemo, useRef } from 'react';
import { useFrame, type ThreeElements } from '@react-three/fiber';
import { useGLTF } from '@react-three/drei';
import * as THREE from 'three';
import { CuboidCollider, RigidBody, type RapierRigidBody } from '@react-three/rapier';
import { useGame } from '../game/store';
import { DEPART_SEC, DRIVE_SEC, type Truck, type VehicleKind } from '../game/customers';
import { arrivalRoute, departureRoute, reverseRoute } from './layout';
import { lookFor, sideTexture, tailboardTexture } from './truckArt';

const base = import.meta.env.BASE_URL;
const URL = `${base}models/truck.glb`;
const CAR_URL = `${base}models/car.glb`;
const BIKE_URL = `${base}models/motorbike.glb`;

/** The truck model painted in one of the truck-art schemes. Faces +z. */
export function TruckModel({ look, ...props }: { look: number } & ThreeElements['group']) {
  const { scene } = useGLTF(URL);
  const model = useMemo(() => {
    const c = scene.clone(true);
    const paint = lookFor(look);
    c.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) return;
      mesh.castShadow = true;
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
    return c;
  }, [scene, look]);
  return <primitive object={model} {...props} />;
}

const CAR_COLOURS = ['#c62828', '#fafafa', '#1565c0', '#9e9e9e', '#2e7d32', '#212121', '#f9a825'];
const BIKE_COLOURS = ['#1565c0', '#b71c1c', '#212121', '#6a1b9a', '#ef6c00'];

/** A small car or a motorbike, recoloured by `look`. Faces +z. */
function SmallVehicle({ kind, look }: { kind: 'car' | 'bike'; look: number }) {
  const { scene } = useGLTF(kind === 'car' ? CAR_URL : BIKE_URL);
  const model = useMemo(() => {
    const c = scene.clone(true);
    const colours = kind === 'car' ? CAR_COLOURS : BIKE_COLOURS;
    c.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) return;
      mesh.castShadow = true;
      const swap = (m: THREE.Material) => {
        const mat = (m as THREE.MeshStandardMaterial).clone();
        if (mat.name === 'body') mat.color.set(colours[Math.abs(look) % colours.length]);
        return mat;
      };
      mesh.material = Array.isArray(mesh.material) ? mesh.material.map(swap) : swap(mesh.material);
    });
    return c;
  }, [scene, kind, look]);
  return <primitive object={model} />;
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
        {vehicle === 'truck' ? <TruckModel look={truck.look} /> : <SmallVehicle kind={vehicle} look={truck.look} />}
      </group>
      <RigidBody ref={body} type="kinematicPosition" colliders={false} position={[0, -50, 0]}>
        <CuboidCollider args={COLLIDERS[vehicle]} />
      </RigidBody>
    </>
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

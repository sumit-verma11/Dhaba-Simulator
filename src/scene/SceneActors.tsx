// People and vehicles that appear only in cinematic scenes (content/scenes.json): the neighbours who
import { useWet } from './wetness';
// rebuild the roof, Malhotra and his SUV, drivers wading in from the flooded highway.
import { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { useGame } from '../game/store';
import { SCENES, actorAt, type Actor, type SceneVehicle } from '../game/cinematics';
import { pose, usePerson } from './People';
import { SCENE_LOOKS } from './looks';
import { Model } from './ChaiStation';
import { VehicleModel } from './Trucks';
import { FLOOR_Y } from './layout';

function Carry({ what }: { what: Actor['carry'] }) {
  if (what === 'sheet')
    return (
      <group position={[0, 1.9, 0.15]} rotation={[0, 0, Math.PI / 2]}>
        <Model name="tin_sheet" scale={[0.6, 0.8, 1]} />
      </group>
    );
  if (what === 'pole')
    return (
      <mesh position={[0.2, 1.45, 0.1]} rotation={[0.2, 0, 1.35]}>
        <cylinderGeometry args={[0.03, 0.03, 3, 8]} />
        <meshStandardMaterial color="#c2a160" roughness={0.7} />
      </mesh>
    );
  if (what === 'briefcase')
    return (
      <mesh position={[0.28, 0.75, 0]}>
        <boxGeometry args={[0.08, 0.3, 0.42]} />
        <meshStandardMaterial color="#2b1d14" roughness={0.4} />
      </mesh>
    );
  if (what === 'torch')
    return (
      <group position={[0.25, 1.05, 0.3]}>
        <mesh rotation={[Math.PI / 2, 0, 0]}>
          <cylinderGeometry args={[0.03, 0.025, 0.2, 10]} />
          <meshStandardMaterial color="#222" />
        </mesh>
        <spotLight position={[0, 0, 0.1]} angle={0.5} penumbra={0.5} intensity={6} distance={14} color="#fff6d8" />
      </group>
    );
  return null;
}

function SceneActor({ actor, index }: { actor: Actor; index: number }) {
  const who = SCENE_LOOKS[actor.look] ?? SCENE_LOOKS.gurnam;
  const { model, rig } = usePerson(who.model, who.look);
  useWet(model);
  const group = useRef<THREE.Group>(null);
  useFrame(({ clock }) => {
    const c = useGame.getState().cinematic;
    const g = group.current;
    if (!c || !g) return;
    const p = actorAt(actor, c.t);
    const arrived = !p.moving && c.t >= (actor.end ?? 0);
    const ground = p.z > -6 && p.z < 6 && Math.abs(p.x) < 8 ? FLOOR_Y : 0;
    g.position.set(p.x, (arrived && actor.y !== undefined ? actor.y : ground) + (p.moving ? Math.abs(Math.sin(clock.elapsedTime * 7.5)) * 0.03 : 0), p.z);
    g.rotation.y = p.heading;
    g.scale.setScalar(who.scale);
    const kind = p.moving ? (actor.carry === 'sheet' || actor.carry === 'pole' ? 'carry' : 'walk') : actor.endPose ?? actor.pose ?? 'stand';
    pose(rig, kind === 'carry' && !p.moving ? 'stand' : kind, clock.elapsedTime, index * 3.1 + 1, false, false);
    if (kind === 'carry' && actor.carry === 'sheet') {
      // both hands up steadying the sheet on the head
      rig.upper_arm_L.rotation.set(-2.8, 0, -0.2);
      rig.upper_arm_R.rotation.set(-2.8, 0, 0.2);
      rig.forearm_L.rotation.set(-0.6, 0, 0);
      rig.forearm_R.rotation.set(-0.6, 0, 0);
    }
  });
  return (
    <group ref={group}>
      <primitive object={model} />
      <Carry what={actor.carry} />
    </group>
  );
}

function SceneVehicleView({ v }: { v: SceneVehicle }) {
  const group = useRef<THREE.Group>(null);
  const curve = useMemo(() => new THREE.CatmullRomCurve3(v.path.map(([x, z]) => new THREE.Vector3(x, 0, z))), [v.path]);
  const tangent = useMemo(() => new THREE.Vector3(), []);
  useFrame(() => {
    const c = useGame.getState().cinematic;
    const g = group.current;
    if (!c || !g) return;
    const k = Math.max(0, Math.min(1, (c.t - v.start) / (v.end - v.start)));
    const u = k * k * (3 - 2 * k); // pulls away, slows to a stop
    const p = curve.getPointAt(u);
    curve.getTangentAt(Math.min(0.999, Math.max(0.001, u)), tangent);
    g.position.set(p.x, 0, p.z);
    g.rotation.y = Math.atan2(tangent.x, tangent.z);
  });
  return (
    <group ref={group}>
      <VehicleModel kind={v.kind} look={v.look} />
    </group>
  );
}

/** Everyone the current scene brings on stage. */
export function SceneActors() {
  const id = useGame((s) => s.cinematic?.id);
  if (!id) return null;
  const scene = SCENES[id];
  return (
    <group>
      {(scene.actors ?? []).map((a, i) => (
        <SceneActor key={`${id}${i}`} actor={a} index={i} />
      ))}
      {(scene.vehicles ?? []).map((v, i) => (
        <SceneVehicleView key={`${id}v${i}`} v={v} />
      ))}
    </group>
  );
}

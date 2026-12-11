// Cinematic scenes: camera shots with captions, plus customers who arrive on cue.
// Scenes are data (content/scenes.json); this module evaluates them over time.
import scenesData from '../../content/scenes.json';
import type { CustomerKind, Order } from './customers';

export type Vec3 = [number, number, number];
/** "player" means: wherever the player's own camera is, so the scene hands control back smoothly. */
export type Point = Vec3 | 'player';

export type Shot = { duration: number; from: Vec3; to: Point; lookFrom: Vec3; lookTo: Point; caption?: string };
export type Spawn = { at: number; order: Partial<Order>; bay?: number; name?: string; look?: number; kind?: CustomerKind };
/** Someone who appears only in the scene (neighbours, a visitor): walks a path between start and end
 * seconds, holding a pose before and after. Looks are named in scene/looks.ts (SCENE_LOOKS). */
export type Actor = {
  look: string;
  path: [number, number][]; // x, z on the ground
  start?: number;
  end?: number;
  pose?: 'stand' | 'walk' | 'hammer' | 'carry' | 'wave' | 'sit';
  endPose?: 'stand' | 'hammer' | 'carry' | 'wave' | 'sit';
  carry?: 'sheet' | 'pole' | 'briefcase' | 'torch';
  y?: number; // standing height (on a ladder, the floor slab)
  face?: number; // heading once arrived (radians)
};
/** A vehicle that drives a path in the scene (Malhotra's SUV). */
export type SceneVehicle = { kind: 'truck' | 'car' | 'bike'; look: number; path: [number, number][]; start: number; end: number };
export type Scene = { title: string; shots: Shot[]; spawns: Spawn[]; actors?: Actor[]; vehicles?: SceneVehicle[] };

/** Where an actor is at time t: position along the path, heading, and whether they are moving. */
export function actorAt(a: Actor, t: number): { x: number; z: number; heading: number; moving: boolean } {
  const start = a.start ?? 0;
  const end = a.end ?? start;
  const pts = a.path;
  if (pts.length === 1 || t <= start || end <= start) {
    const p = t <= start ? pts[0] : pts[pts.length - 1];
    const heading = pts.length > 1 && t <= start ? Math.atan2(pts[1][0] - pts[0][0], pts[1][1] - pts[0][1]) : a.face ?? 0;
    return { x: p[0], z: p[1], heading, moving: false };
  }
  const k = Math.min(1, (t - start) / (end - start));
  if (k >= 1) {
    const p = pts[pts.length - 1];
    return { x: p[0], z: p[1], heading: a.face ?? 0, moving: false };
  }
  // constant speed along the polyline
  const lens = pts.slice(1).map((p, i) => Math.hypot(p[0] - pts[i][0], p[1] - pts[i][1]));
  let d = k * lens.reduce((x, y) => x + y, 0);
  for (let i = 0; i < lens.length; i++) {
    if (d <= lens[i] || i === lens.length - 1) {
      const u = lens[i] ? Math.min(1, d / lens[i]) : 1;
      const a0 = pts[i];
      const b0 = pts[i + 1];
      return { x: a0[0] + (b0[0] - a0[0]) * u, z: a0[1] + (b0[1] - a0[1]) * u, heading: Math.atan2(b0[0] - a0[0], b0[1] - a0[1]), moving: true };
    }
    d -= lens[i];
  }
  const p = pts[pts.length - 1];
  return { x: p[0], z: p[1], heading: a.face ?? 0, moving: false };
}
export type SceneId = keyof typeof scenesData;

export const SCENES = scenesData as unknown as Record<SceneId, Scene>;

export const sceneDuration = (s: Scene) => s.shots.reduce((sum, shot) => sum + shot.duration, 0);

const smooth = (x: number) => x * x * (3 - 2 * x);
const lerp = (a: Vec3, b: Vec3, k: number): Vec3 => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];

export type Frame = { position: Vec3; look: Vec3; caption?: string; shot: number; done: boolean };

/** Camera position, look target and caption at time t (seconds into the scene). */
export function frameAt(scene: Scene, t: number, player: { position: Vec3; look: Vec3 }): Frame {
  let start = 0;
  for (let i = 0; i < scene.shots.length; i++) {
    const shot = scene.shots[i];
    if (t < start + shot.duration || i === scene.shots.length - 1) {
      const k = smooth(Math.max(0, Math.min(1, (t - start) / shot.duration)));
      const to = shot.to === 'player' ? player.position : shot.to;
      const lookTo = shot.lookTo === 'player' ? player.look : shot.lookTo;
      return {
        position: lerp(shot.from, to, k),
        look: lerp(shot.lookFrom, lookTo, k),
        caption: shot.caption,
        shot: i,
        done: t >= sceneDuration(scene),
      };
    }
    start += shot.duration;
  }
  return { position: player.position, look: player.look, shot: 0, done: true };
}

/** Spawns whose cue falls in (prevT, t]; all remaining ones when skipping. */
export function dueSpawns(scene: Scene, prevT: number, t: number): Spawn[] {
  return scene.spawns.filter((s) => (prevT < 0 ? s.at <= t : s.at > prevT && s.at <= t));
}

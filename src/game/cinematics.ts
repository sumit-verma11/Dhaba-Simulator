// Cinematic scenes: camera shots with captions, plus customers who arrive on cue.
// Scenes are data (content/scenes.json); this module evaluates them over time.
import scenesData from '../../content/scenes.json';
import type { CustomerKind, Order } from './customers';

export type Vec3 = [number, number, number];
/** "player" means: wherever the player's own camera is, so the scene hands control back smoothly. */
export type Point = Vec3 | 'player';

export type Shot = { duration: number; from: Vec3; to: Point; lookFrom: Vec3; lookTo: Point; caption?: string };
export type Spawn = { at: number; order: Partial<Order>; bay?: number; name?: string; look?: number; kind?: CustomerKind };
export type Scene = { title: string; shots: Shot[]; spawns: Spawn[] };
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

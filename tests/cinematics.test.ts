import { describe, expect, it } from 'vitest';
import { SCENES, actorAt, dueSpawns, frameAt, sceneDuration } from '../src/game/cinematics';

const player = { position: [0, 1.6, -17] as [number, number, number], look: [0, 1.6, 0] as [number, number, number] };

describe('cinematics', () => {
  it('opening and convoy scenes exist with captions', () => {
    expect(sceneDuration(SCENES.opening)).toBeGreaterThan(15);
    expect(SCENES.convoy.spawns.find((s) => s.name === 'Ballu Paaji')).toBeTruthy();
    for (const scene of Object.values(SCENES)) scene.shots.forEach((s) => expect(s.caption).toBeTruthy());
  });

  it('moves the camera through each shot and ends on the player view', () => {
    const scene = SCENES.opening;
    const start = frameAt(scene, 0, player);
    expect(start.position).toEqual(scene.shots[0].from);
    expect(start.caption).toBe('NH-44, Haryana · 6:00 AM');
    const second = frameAt(scene, scene.shots[0].duration + 0.01, player);
    expect(second.shot).toBe(1);
    const end = frameAt(scene, sceneDuration(scene), player);
    expect(end.done).toBe(true);
    end.position.forEach((v, i) => expect(v).toBeCloseTo(player.position[i]));
    end.look.forEach((v, i) => expect(v).toBeCloseTo(player.look[i]));
  });

  it('releases spawns on cue, and all at once when skipped', () => {
    const scene = SCENES.convoy;
    expect(dueSpawns(scene, -0.001, 0)).toHaveLength(1);
    expect(dueSpawns(scene, 0, 2)).toHaveLength(0);
    expect(dueSpawns(scene, 2, 3)).toHaveLength(1);
    expect(dueSpawns(scene, 3, 1e9)).toHaveLength(1);
  });
});

describe('scene actors', () => {
  it('walk their path at a steady pace, then hold their spot facing where they should', () => {
    const a = { look: 'gurnam', path: [[0, 0], [0, 10], [10, 10]] as [number, number][], start: 2, end: 12, face: 1 };
    expect(actorAt(a, 0)).toMatchObject({ x: 0, z: 0, moving: false });
    const mid = actorAt(a, 7);
    expect(mid.moving).toBe(true);
    expect(mid.x).toBeCloseTo(0);
    expect(mid.z).toBeCloseTo(10);
    const end = actorAt(a, 20);
    expect(end).toMatchObject({ x: 10, z: 10, heading: 1, moving: false });
  });

  it('every chapter 3 scene has a look for each actor', async () => {
    const { SCENE_LOOKS } = await import('../src/scene/looks');
    for (const id of ['storm', 'neighbours', 'chain_offer', 'flood_night'] as const) {
      expect(SCENES[id], id).toBeTruthy();
      for (const a of SCENES[id].actors ?? []) expect(SCENE_LOOKS[a.look], a.look).toBeTruthy();
    }
  });
});

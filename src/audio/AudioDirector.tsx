import { useEffect } from 'react';
import { useGame } from '../game/store';
import { roofCovers } from '../scene/layout';
import { sunElevation } from '../game/time';
import { soundsFor } from './cues';
import { sound } from './engine';

/** Whether the player is under the dhaba's tin roof (rain drums loudly there). */
const underTin = () => {
  const p = (window as unknown as { __cameraPos?: { x: number; y: number; z: number } }).__cameraPos;
  // a broken section overhead lets the rain straight in: no drumming there, just the downpour
  return !!p && roofCovers(p.x, p.y, p.z, useGame.getState().kitchen.estate.roof);
};

/** Plays sounds for store cues, follows day/night and the weather, and pauses with the game. */
export function AudioDirector() {
  useEffect(() => {
    // Test hook: ?shot exposes the sound engine so e2e can check every sound plays without errors.
    if (new URLSearchParams(window.location.search).has('shot')) {
      (window as unknown as { __sound: typeof sound }).__sound = sound;
    }
    let lastCue = 0;
    let lastDaylightUpdate = 0;
    let lastRain = -1;
    let lastTin = false;
    let lastWind = -1;
    const unsub = useGame.subscribe((s, prev) => {
      if (s.playing !== prev.playing) {
        if (s.playing) sound.start();
        sound.pause(!s.playing);
      }
      if (s.cue && s.cue.id !== lastCue) {
        lastCue = s.cue.id;
        soundsFor(s.cue.signals).forEach((n) => sound.play(n));
        if (s.cue.ui.includes('mission')) sound.play('success');
        if (s.cue.ui.includes('ring')) setTimeout(() => sound.play('ring'), 400);
      }
      const w = s.kitchen.weather;
      const tin = underTin();
      if (tin !== lastTin || (w !== prev.kitchen.weather && (Math.abs(w.rain - lastRain) > 0.02 || Math.abs(w.wind - lastWind) > 0.02))) {
        lastTin = tin;
        lastRain = w.rain;
        lastWind = w.wind;
        sound.setWeather(w.rain, w.wind, tin);
      }
      if (s.kitchen.estate.generator.running !== prev.kitchen.estate.generator.running) sound.setGenerator(s.kitchen.estate.generator.running);
      if (Math.abs(s.minutes - lastDaylightUpdate) > 5) {
        lastDaylightUpdate = s.minutes;
        sound.setDaylight(Math.max(0, Math.min(1, Math.sin(sunElevation(s.minutes)) * 3 + 0.3)));
      }
    });
    const onKey = (e: KeyboardEvent) => {
      if (e.code === 'KeyM') useGame.getState().say(sound.toggleMusic() ? 'Music on' : 'Music off');
    };
    window.addEventListener('keydown', onKey);
    return () => {
      unsub();
      window.removeEventListener('keydown', onKey);
    };
  }, []);
  return null;
}

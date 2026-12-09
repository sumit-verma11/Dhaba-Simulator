import { useEffect } from 'react';
import { useGame } from '../game/store';
import { sunElevation } from '../game/time';
import { soundsFor } from './cues';
import { sound } from './engine';

/** Plays sounds for store cues, follows day/night, and pauses with the game. */
export function AudioDirector() {
  useEffect(() => {
    // Test hook: ?shot exposes the sound engine so e2e can check every sound plays without errors.
    if (new URLSearchParams(window.location.search).has('shot')) {
      (window as unknown as { __sound: typeof sound }).__sound = sound;
    }
    let lastCue = 0;
    let lastDaylightUpdate = 0;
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

import { useGame } from '../game/store';
import { formatClock } from '../game/time';

// Dev/test helper: ?shot hides the start overlay for screenshots.
const SHOT_MODE = new URLSearchParams(window.location.search).has('shot');

export function Hud() {
  const day = useGame((s) => s.day);
  const minutes = useGame((s) => s.minutes);
  const cash = useGame((s) => s.cash);
  const playing = useGame((s) => s.playing);

  return (
    <>
      <div className="hud-top">
        <span>Day {day}</span>
        <span>{formatClock(minutes)}</span>
        <span>₹{cash.toLocaleString('en-IN')}</span>
      </div>

      {playing || SHOT_MODE ? (
        <div className="crosshair" />
      ) : (
        <div className="overlay">
          <h1>Highway Dhaba</h1>
          <p>Bauji's dhaba on NH-44 needs you.</p>
          <button id="play-button" type="button">
            Click to play
          </button>
          <p className="hint">WASD to move · Shift to run · Mouse to look · Esc to pause</p>
        </div>
      )}
    </>
  );
}

import { useEffect, useState } from 'react';
import { useGame } from '../game/store';
import { formatClock } from '../game/time';
import { heldLabel, promptFor } from '../game/kitchen';

// Dev/test helper: ?shot hides the start overlay for screenshots.
const SHOT_MODE = new URLSearchParams(window.location.search).has('shot');

function Toast() {
  const toast = useGame((s) => s.toast);
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    if (!toast) return;
    setVisible(true);
    const t = setTimeout(() => setVisible(false), 2200);
    return () => clearTimeout(t);
  }, [toast]);
  if (!toast || !visible) return null;
  return <div className="toast" key={toast.id}>{toast.text}</div>;
}

function RecipeCard() {
  const [open, setOpen] = useState(true);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.code === 'KeyR' && setOpen((o) => !o);
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
  if (!open) return <div className="recipe-collapsed">R: Bauji's chai recipe</div>;
  return (
    <div className="recipe">
      <h3>Bauji's chai</h3>
      <ol>
        <li>Water from the matka into the patila</li>
        <li>Flame on. Add chai patti, adrak, cheeni</li>
        <li>Let the patti boil a few seconds</li>
        <li>Add doodh</li>
        <li>When it rises, flame off. Do it twice</li>
        <li>Take a glass, pour, serve at the counter</li>
      </ol>
      <p>R to hide</p>
    </div>
  );
}

export function Hud() {
  const day = useGame((s) => s.day);
  const minutes = useGame((s) => s.minutes);
  const cash = useGame((s) => s.kitchen.cash);
  const sold = useGame((s) => s.kitchen.chaiSold);
  const playing = useGame((s) => s.playing);
  const focus = useGame((s) => s.focus);
  const kitchen = useGame((s) => s.kitchen);

  return (
    <>
      <div className="hud-top">
        <span>Day {day}</span>
        <span>{formatClock(minutes)}</span>
        <span>₹{cash.toLocaleString('en-IN')}</span>
        <span>Chai sold: {sold}</span>
      </div>

      {playing || SHOT_MODE ? (
        <>
          <div className={focus ? 'crosshair active' : 'crosshair'} />
          {focus && <div className="prompt">{promptFor(kitchen, focus)}</div>}
          {kitchen.held && <div className="held">{heldLabel(kitchen.held)}</div>}
          <Toast />
          <RecipeCard />
        </>
      ) : (
        <div className="overlay">
          <h1>Highway Dhaba</h1>
          <p>Bauji's dhaba on NH-44 needs you. Start with chai.</p>
          <button id="play-button" type="button">
            Click to play
          </button>
          <p className="hint">WASD move · Shift run · Mouse look · Click or E to use · R recipe · Esc pause</p>
        </div>
      )}
    </>
  );
}

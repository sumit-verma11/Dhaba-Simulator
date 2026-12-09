import { useEffect, useRef, useState } from 'react';
import { currentClapPhase, useGame } from '../game/store';
import { formatClock } from '../game/time';
import { heldLabel, promptFor } from '../game/kitchen';
import { CLAPS_NEEDED } from '../game/roti';

// Dev/test helper: ?shot hides the start overlay for screenshots.
const SHOT_MODE = new URLSearchParams(window.location.search).has('shot');

function Toast() {
  const toast = useGame((s) => s.toast);
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    if (!toast) return;
    setVisible(true);
    const t = setTimeout(() => setVisible(false), 2400);
    return () => clearTimeout(t);
  }, [toast]);
  if (!toast || !visible) return null;
  return <div className="toast" key={toast.id}>{toast.text}</div>;
}

/** Roti-clapping rhythm bar: click when the marker is in the green middle. */
function ClapBar() {
  const clap = useGame((s) => s.kitchen.clap);
  const clapStart = useGame((s) => s.clapStart);
  const marker = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!clap) return;
    let raf = 0;
    const loop = () => {
      if (marker.current) marker.current.style.left = `${currentClapPhase(clapStart) * 100}%`;
      raf = requestAnimationFrame(loop);
    };
    loop();
    return () => cancelAnimationFrame(raf);
  }, [clap, clapStart]);
  if (!clap) return null;
  return (
    <div className="clap">
      <div className="clap-title">Clap the roti flat</div>
      <div className="clap-bar">
        <div className="clap-zone" />
        <div className="clap-marker" ref={marker} />
      </div>
      <div className="clap-dots">
        {Array.from({ length: CLAPS_NEEDED }, (_, i) => (
          <span key={i} className={i < clap.scores.length ? (clap.scores[i] >= 0.4 ? 'hit' : 'miss') : ''} />
        ))}
      </div>
    </div>
  );
}

function RecipeCard() {
  const [open, setOpen] = useState(true);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.code === 'KeyR' && setOpen((o) => !o);
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
  if (!open) return <div className="recipe-collapsed">R: Bauji's recipes</div>;
  return (
    <div className="recipe">
      <h3>Bauji's notes</h3>
      <b>Chai</b>
      <ol>
        <li>Water, flame on, patti, adrak, cheeni</li>
        <li>Let the patti boil, then add doodh</li>
        <li>When it rises, flame off. Twice</li>
        <li>Glass, pour, take it to the charpai</li>
      </ol>
      <b>Roti and dal</b>
      <ol>
        <li>Dough ball, click the tandoor, clap 3 times in rhythm</li>
        <li>Take a thali, pull rotis when golden (not black!)</li>
        <li>Tadka on the dal, then a katori on the thali</li>
      </ol>
      <p>R to hide</p>
    </div>
  );
}

function DayReport() {
  const report = useGame((s) => s.report);
  const startNextDay = useGame((s) => s.startNextDay);
  if (!report) return null;
  const { stats } = report;
  return (
    <div className="overlay">
      <h1>Day {report.day} done</h1>
      <table className="report">
        <tbody>
          <tr><td>Customers served</td><td>{stats.served}</td></tr>
          <tr><td>Left angry</td><td>{stats.angry}</td></tr>
          <tr><td>Earned today</td><td>₹{stats.earned.toLocaleString('en-IN')}</td></tr>
          <tr><td>Of which tips</td><td>₹{stats.tips.toLocaleString('en-IN')}</td></tr>
          <tr><td>Cash in the galla</td><td>₹{report.cash.toLocaleString('en-IN')}</td></tr>
        </tbody>
      </table>
      <p>{stats.angry === 0 ? 'Bauji would be proud.' : 'Faster tomorrow. Truckers do not wait.'}</p>
      <button id="play-button" type="button" onClick={startNextDay}>
        Start day {report.day + 1}
      </button>
    </div>
  );
}

export function Hud() {
  const day = useGame((s) => s.day);
  const minutes = useGame((s) => s.minutes);
  const cash = useGame((s) => s.kitchen.cash);
  const stats = useGame((s) => s.kitchen.diner.stats);
  const playing = useGame((s) => s.playing);
  const focus = useGame((s) => s.focus);
  const kitchen = useGame((s) => s.kitchen);
  const report = useGame((s) => s.report);

  return (
    <>
      <div className="hud-top">
        <span>Day {day}</span>
        <span>{formatClock(minutes)}</span>
        <span>₹{cash.toLocaleString('en-IN')}</span>
        <span>Served {stats.served}</span>
        {stats.angry > 0 && <span className="angry">Angry {stats.angry}</span>}
      </div>

      {report ? (
        <DayReport />
      ) : playing || SHOT_MODE ? (
        <>
          <div className={focus ? 'crosshair active' : 'crosshair'} />
          {focus && !kitchen.clap && <div className="prompt">{promptFor(kitchen, focus)}</div>}
          {kitchen.held && <div className="held">{heldLabel(kitchen.held)}</div>}
          <ClapBar />
          <Toast />
          <RecipeCard />
        </>
      ) : (
        <div className="overlay">
          <h1>Highway Dhaba</h1>
          <p>Bauji's dhaba on NH-44 needs you. Truckers are hungry.</p>
          <button id="play-button" type="button">
            {day === 1 && minutes < 400 ? 'Click to play' : 'Resume'}
          </button>
          <p className="hint">WASD move · Shift run · Mouse look · Click or E to use · R recipes · Esc pause</p>
        </div>
      )}
    </>
  );
}

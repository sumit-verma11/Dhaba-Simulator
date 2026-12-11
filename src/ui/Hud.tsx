import { useEffect, useRef, useState } from 'react';
import { currentClapPhase, useGame } from '../game/store';
import { formatClock } from '../game/time';
import { heldLabel, promptFor } from '../game/kitchen';
import { CLAPS_NEEDED } from '../game/roti';
import { chapterOf, currentMission, progressLabel } from '../game/missions';
import { SCENES, frameAt } from '../game/cinematics';
import { sound } from '../audio/engine';
import { lockPointer } from '../scene/Player';
import { PhoneApp, usePhoneKey } from './PhoneApp';
import { hygieneLabel, starString } from '../game/reputation';
import { powerOn, roadClosed } from '../game/weather';
import { CHOICES } from '../game/choices';

/** Rain, power and flood at a glance (monsoon only). */
function WeatherChip() {
  const monsoon = useGame((s) => s.kitchen.weather.season === 'monsoon');
  const rain = useGame((s) => Math.round(s.kitchen.weather.rain * 10) / 10);
  const grid = useGame((s) => powerOn(s.kitchen.weather, s.minutes));
  const gen = useGame((s) => s.kitchen.estate.generator.running);
  const diesel = useGame((s) => Math.ceil(s.kitchen.estate.generator.diesel));
  const flood = useGame((s) => Math.round(s.kitchen.weather.flood * 10) / 10);
  const closed = useGame((s) => roadClosed(s.kitchen.weather));
  if (!monsoon) return null;
  return (
    <>
      <span title="Weather">{rain > 0.6 ? '⛈ Downpour' : rain > 0.08 ? '🌧 Rain' : '☁ Dry'}</span>
      {!grid && <span className={gen ? '' : 'angry'} title="Power">{gen ? `⚡ Generator · ${diesel} L` : '⚡ Power cut'}</span>}
      {flood > 0.05 && <span className={closed ? 'angry' : ''} title="Flood">🌊 {closed ? 'Highway closed' : 'Waterlogged'}</span>}
    </>
  );
}

/** Starts audio (needs a user gesture) and locks the mouse to the game. */
function play() {
  sound.start();
  lockPointer();
}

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
      <div className="clap-title">{{ roti: 'Clap the roti flat', paratha: 'Roll the paratha out', lassi: 'Churn the lassi', hammer: 'Hammer the sheet down', whisk: 'Whisk the eggs' }[clap.kind ?? 'roti']}</div>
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
  const menu = useGame((s) => s.kitchen.rules.menu);
  const monsoon = useGame((s) => s.kitchen.weather.season === 'monsoon');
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
        <li>Serve within 45 seconds, before it goes cold</li>
      </ol>
      {menu.includes('paratha') && (
        <>
          <b>Aloo paratha</b>
          <ol>
            <li>Dough ball, then the aloo bowl (west counter)</li>
            <li>Belan board: roll in rhythm, then onto the tawa</li>
            <li>Golden below? Click the tawa to flip. Then ghee</li>
            <li>Thali on the tawa to lift it, then makkhan</li>
          </ol>
          <b>Lassi</b>
          <ol>
            <li>Matka: dahi, then cheeni, then click to churn</li>
            <li>Glass into the matka, malai on top</li>
          </ol>
        </>
      )}
      {menu.includes('curry') && (
        <>
          <b>Chicken curry (handi)</b>
          <ol>
            <li>Click the handi: onions into hot oil</li>
            <li>Keep clicking to stir, every few seconds, or they catch</li>
            <li>Golden brown? Click the chicken tray: chicken and masala in</li>
            <li>It simmers. Thali on the handi for a katori</li>
          </ol>
        </>
      )}
      {menu.includes('omelette') && (
        <>
          <b>Anda omelette</b>
          <ol>
            <li>Crack 2 eggs, add pyaaz-mirch, click the bowl to whisk</li>
            <li>Pick up the bowl, pour on the small tawa</li>
            <li>Golden underneath? Flip once. Thali on the tawa to plate</li>
          </ol>
        </>
      )}
      {monsoon && (
        <>
          <b>Monsoon</b>
          <ol>
            <li>Check the forecast on the phone every morning</li>
            <li>Broken roof: order tin sheets and poles, climb the ladder, hammer in rhythm</li>
            <li>Power cut: pull the generator cord. Switch it off after</li>
            <li>Flood: stay open. Stranded drivers walk in hungry</li>
          </ol>
        </>
      )}
      <b>After they eat</b>
      <ol>
        <li>Clear the dirty dishes from the charpai</li>
        <li>Scrub them in the tub by the east wall</li>
      </ol>
      <p>R to hide · P phone</p>
    </div>
  );
}

function DayReport() {
  const report = useGame((s) => s.report);
  const startNextDay = useGame((s) => s.startNextDay);
  if (!report) return null;
  const { stats } = report;
  const profit = stats.earned - stats.spent - stats.wages;
  const best = [...report.reviews].sort((a, b) => b.stars - a.stars)[0];
  const worst = [...report.reviews].sort((a, b) => a.stars - b.stars)[0];
  return (
    <div className="overlay">
      <h1>Day {report.day} done</h1>
      <table className="report">
        <tbody>
          <tr><td>Customers served</td><td>{stats.served}</td></tr>
          <tr><td>Left angry</td><td>{stats.angry}</td></tr>
          <tr><td>Earned today</td><td>₹{stats.earned.toLocaleString('en-IN')}</td></tr>
          <tr><td>Of which tips</td><td>₹{stats.tips.toLocaleString('en-IN')}</td></tr>
          <tr><td>Spent on supplies</td><td>−₹{stats.spent.toLocaleString('en-IN')}</td></tr>
          {stats.wages > 0 && <tr><td>Chotu (advance and wage)</td><td>−₹{stats.wages.toLocaleString('en-IN')}</td></tr>}
          <tr className="profit"><td>Profit today</td><td>{profit < 0 ? '−' : ''}₹{Math.abs(profit).toLocaleString('en-IN')}</td></tr>
          {stats.spoiled > 0 && <tr className="muted"><td>Milk and dahi gone sour overnight</td><td>₹{stats.spoiled.toLocaleString('en-IN')} worth</td></tr>}
          <tr><td>Rating</td><td>{starString(report.ratingTo)} {report.ratingFrom.toFixed(1)} → {report.ratingTo.toFixed(1)}</td></tr>
          <tr><td>Hygiene at closing</td><td>{hygieneLabel(report.hygiene)}</td></tr>
          <tr><td>Cash in the galla</td><td>₹{report.cash.toLocaleString('en-IN')}</td></tr>
        </tbody>
      </table>
      {best && <p className="quote">★{best.stars} “{best.text}”</p>}
      {worst && worst !== best && worst.stars <= 2 && <p className="quote bad">★{worst.stars} “{worst.text}”</p>}
      <p>{stats.angry === 0 ? 'Bauji would be proud.' : 'Faster tomorrow. Nobody likes to wait.'}</p>
      <button
        type="button"
        onClick={() => {
          startNextDay();
          play();
        }}
      >
        Start day {report.day + 1}
      </button>
    </div>
  );
}

/** Bauji on the phone. Space or Enter for the next line; a call that asks something ends with options (1, 2). */
function Phone() {
  const call = useGame((s) => s.call);
  const nextLine = useGame((s) => s.nextLine);
  const choose = useGame((s) => s.choose);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const c = useGame.getState().call;
      const asking = c?.choice && c.index + 1 >= c.lines.length;
      if (asking && (e.code === 'Digit1' || e.code === 'Digit2' || e.code === 'Digit3')) {
        const opt = CHOICES[c.choice!].options[Number(e.code.slice(5)) - 1];
        if (opt) useGame.getState().choose(opt.id);
        return;
      }
      if (e.code === 'Space' || e.code === 'Enter') {
        e.preventDefault();
        const g = useGame.getState();
        if (g.cinematic) g.skipScene();
        else g.nextLine();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
  if (!call) return null;
  const asking = call.choice && call.index + 1 >= call.lines.length;
  return (
    <div className={`phone ${asking ? 'asking' : ''}`} onClick={asking ? undefined : nextLine}>
      <div className="phone-from">📞 {call.from}</div>
      <div className="phone-line">{call.lines[call.index]}</div>
      {asking ? (
        <div className="phone-choices">
          {CHOICES[call.choice!].options.map((o, i) => (
            <button type="button" key={o.id} onClick={() => choose(o.id)} data-testid={`choice-${o.id}`}>
              <kbd>{i + 1}</kbd> {o.label}
            </button>
          ))}
        </div>
      ) : (
        <div className="phone-hint">
          {call.index + 1}/{call.lines.length} · Space to continue
        </div>
      )}
    </div>
  );
}

/** Letterbox bars and a caption while a scene plays. */
function Cinematic() {
  const c = useGame((s) => s.cinematic);
  if (!c) return null;
  const f = frameAt(SCENES[c.id], c.t, { position: [0, 0, 0], look: [0, 0, 1] });
  return (
    <>
      <div className="letterbox top" />
      <div className="letterbox bottom">
        {f.caption && <div className="caption" key={f.shot}>{f.caption}</div>}
        <div className="skip">Space to skip</div>
      </div>
    </>
  );
}

function MissionTracker() {
  const missions = useGame((s) => s.missions);
  const m = currentMission(missions);
  return (
    <div className="mission">
      <div className="mission-chapter">{chapterOf(missions).title}</div>
      {missions.intro ? (
        <div className="mission-title">Opens tomorrow morning</div>
      ) : m ? (
        <>
          <div className="mission-title">{m.title}</div>
          <div className="mission-progress">{progressLabel(missions)}{m.reward ? ` · reward ₹${m.reward}` : ''}</div>
        </>
      ) : (
        <div className="mission-title">Chapter complete! Endless service continues.</div>
      )}
    </div>
  );
}

function StartScreen() {
  const saved = useGame((s) => s.savedGame);
  const newGame = useGame((s) => s.newGame);
  const continueGame = useGame((s) => s.continueGame);
  return (
    <div className="overlay">
      <h1>Highway Dhaba</h1>
      <p>Bauji's dhaba on NH-44 needs you. Truckers are hungry.</p>
      <div className="buttons">
        {saved && (
          <button
            type="button"
            onClick={() => {
              continueGame();
              play();
            }}
          >
            Continue · Day {saved.day}
          </button>
        )}
        <button
          type="button"
          className={saved ? 'secondary' : ''}
          onClick={() => {
            newGame();
            play();
          }}
        >
          New game
        </button>
      </div>
      <p className="hint">WASD move · Shift run · Mouse look · Click or E to use · R recipes · P phone · M music · Esc pause</p>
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
  const started = useGame((s) => s.started);
  const cinematic = useGame((s) => s.cinematic);
  const phoneOpen = useGame((s) => s.phoneOpen);
  const rating = useGame((s) => s.kitchen.rep.rating);
  const hygiene = useGame((s) => Math.round(s.kitchen.rep.hygiene / 5) * 5);
  usePhoneKey();

  return (
    <>
      {started && !cinematic && <div className="hud-top">
        <span>Day {day}</span>
        <span>{formatClock(minutes)}</span>
        <span>₹{cash.toLocaleString('en-IN')}</span>
        <span>Served {stats.served}</span>
        <span className="stars" title="Rating">{starString(rating)} {rating.toFixed(1)}</span>
        <span className={hygiene < 50 ? 'angry' : ''} title="Hygiene">🧽 {hygieneLabel(hygiene)}</span>
        {stats.angry > 0 && <span className="angry">Angry {stats.angry}</span>}
        <WeatherChip />
      </div>}

      {!started ? (
        <StartScreen />
      ) : report ? (
        <DayReport />
      ) : phoneOpen ? (
        <PhoneApp />
      ) : cinematic ? (
        <>
          <Cinematic />
          <Phone />
        </>
      ) : playing || SHOT_MODE ? (
        <>
          <div className={focus ? 'crosshair active' : 'crosshair'} />
          {focus && !kitchen.clap && <div className="prompt">{promptFor(kitchen, focus)}</div>}
          {kitchen.held && <div className="held">{heldLabel(kitchen.held)}</div>}
          <ClapBar />
          <Toast />
          <RecipeCard />
          <MissionTracker />
          <Phone />
        </>
      ) : (
        <div className="overlay">
          <h1>Paused</h1>
          <p>Day {day} · {formatClock(minutes)}</p>
          <button type="button" onClick={play}>
            Resume
          </button>
          <p className="hint">Progress is saved every in-game hour, at the start of each day and after every mission.</p>
        </div>
      )}
    </>
  );
}

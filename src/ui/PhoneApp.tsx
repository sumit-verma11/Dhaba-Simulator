import { useEffect, useState } from 'react';
import { useGame } from '../game/store';
import { ITEMS, RAJU, incoming, isLow, itemsFor, packPrice, stockLabel, type Item } from '../game/pantry';
import { hygieneLabel, starString } from '../game/reputation';
import { CHOTU, chotuStatus } from '../game/staff';
import { chapterNumber, unlocked } from '../game/missions';
import { ESTATE, owns, type Upgrade } from '../game/estate';
import { formatClock } from '../game/time';
import { ROAD_CLOSED, floodedBays } from '../game/weather';
import { lockPointer } from '../scene/Player';
import { sound } from '../audio/engine';
import { menuEconomics } from '../game/economy';
import dishesData from '../../content/dishes.json';

type Tab = 'supplies' | 'menu' | 'staff' | 'reviews' | 'dhaba' | 'weather' | 'upgrades';

/** Opens with P. The game pauses while the phone is up. */
export function usePhoneKey() {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.code !== 'KeyP') return;
      const g = useGame.getState();
      if (!g.started || g.cinematic || g.report) return;
      if (g.phoneOpen) {
        g.setPhone(false);
        sound.start();
        lockPointer();
      } else if (g.playing) {
        g.setPhone(true);
        document.exitPointerLock?.();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
}

function Supplies() {
  const pantry = useGame((s) => s.kitchen.pantry);
  const cash = useGame((s) => s.kitchen.cash);
  const order = useGame((s) => s.orderSupply);
  const setRaju = useGame((s) => s.setRaju);
  const chapter = useGame((s) => chapterNumber(s.missions));
  const estate = useGame((s) => s.kitchen.estate);
  return (
    <>
      <table className="phone-table">
        <thead>
          <tr>
            <th>Item</th>
            <th>In stock</th>
            <th>Coming</th>
            <th>Order</th>
          </tr>
        </thead>
        <tbody>
          {itemsFor(chapter).map((item: Item) => {
            const info = ITEMS[item];
            const locked = (info.needsFridge && !estate.fridge) || (info.needsGenerator && !estate.generator.owned);
            const level = pantry.stock[item] / info.capacity;
            const coming = incoming(pantry, item);
            const normal = packPrice(item, false);
            const fast = packPrice(item, true);
            return (
              <tr key={item} className={isLow(pantry, item) ? 'low' : ''}>
                <td>
                  {info.name}
                  {info.perishable && <span className="tag">spoils</span>}
                  {info.spoils === 'meat' && <span className="tag">fridge</span>}
                  {info.building && <span className="tag">roof</span>}
                </td>
                <td>
                  <div className="meter">
                    <div style={{ width: `${Math.min(100, level * 100)}%` }} />
                  </div>
                  {stockLabel(pantry, item)}
                </td>
                <td>{coming ? `+${coming} ${info.unit}` : '—'}</td>
                <td className="buttons-cell">
                  {locked && <small className="locked">{info.needsFridge ? 'Needs a fridge' : 'Needs a generator'}</small>}
                  <button type="button" disabled={cash < normal || locked} onClick={() => order(item, false)} data-testid={`order-${item}`}>
                    {item === 'gas' ? 'Cylinder' : `${info.pack} ${info.unit}`} · ₹{normal}
                    <small>tomorrow 6 AM</small>
                  </button>
                  <button type="button" className="secondary" disabled={cash < fast || locked} onClick={() => order(item, true)}>
                    Express · ₹{fast}
                    <small>in 2 hours</small>
                  </button>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <div className="raju">
        <b>Raju Doodhwala</b> brings fresh milk at 7 AM, ₹{RAJU.price}/L, paid on delivery.
        <div className="stepper">
          <button type="button" onClick={() => setRaju(pantry.rajuLitres - 1)}>−</button>
          <span>{pantry.rajuLitres} L a day</span>
          <button type="button" onClick={() => setRaju(pantry.rajuLitres + 1)}>+</button>
        </div>
      </div>
      <p className="phone-note">
        {estate.fridge
          ? 'The fridge keeps milk and dahi overnight, and chicken and eggs too, as long as it has power.'
          : 'Milk and dahi go sour overnight: half is lost by morning.'}{' '}
        Gas runs while a burner is lit.
      </p>
    </>
  );
}

/** What each dish on today's menu costs to make and earns. */
function Menu() {
  const menu = useGame((s) => s.kitchen.rules.menu);
  const lines = menuEconomics(menu);
  return (
    <>
      <table className="phone-table">
        <thead>
          <tr>
            <th>Dish</th>
            <th>Price</th>
            <th>Costs to make</th>
            <th>Margin</th>
          </tr>
        </thead>
        <tbody>
          {lines.map((l) => (
            <tr key={l.dish}>
              <td>{(dishesData as Record<string, { name: string }>)[l.dish].name}</td>
              <td>₹{l.price}</td>
              <td>₹{l.cost.toFixed(1)}</td>
              <td>
                <div className="meter">
                  <div style={{ width: `${l.margin}%` }} />
                </div>
                {l.margin}%
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="phone-note">
        Costs count stock at market price, spices, ghee, makkhan and malai, and gas while a burner is lit. Poor food sells for less: below Good, customers pay
        80%; below Okay, half.
      </p>
    </>
  );
}

function Staff() {
  const chotu = useGame((s) => s.kitchen.chotu);
  const cash = useGame((s) => s.kitchen.cash);
  const canHire = useGame((s) => unlocked(s.missions).staff);
  const hire = useGame((s) => s.hireChotu);
  return (
    <div className="staff-card">
      <div className="avatar">🧒</div>
      <div>
        <h3>Chotu</h3>
        <p>Pammi Aunty's nephew. Fast, cheerful, never stops talking. Clears dirty charpais, carries dishes to the tub and scrubs them.</p>
        <p>
          ₹{CHOTU.hireCost} advance · ₹{CHOTU.wage} a day
        </p>
        {chotu.hired ? (
          <p className="hired">On the team · {chotuStatus(chotu)}</p>
        ) : canHire ? (
          <button type="button" disabled={cash < CHOTU.hireCost} onClick={hire} data-testid="hire-chotu">
            Hire Chotu
          </button>
        ) : (
          <p className="locked">Bauji: "Learn the work yourself first." (Chapter 2)</p>
        )}
      </div>
    </div>
  );
}

function Reviews() {
  const rep = useGame((s) => s.kitchen.rep);
  return (
    <>
      <div className="rating-big">
        <span className="stars">{starString(rep.rating)}</span> {rep.rating.toFixed(1)}
        <span className="hygiene">Hygiene: {hygieneLabel(rep.hygiene)} ({Math.round(rep.hygiene)})</span>
      </div>
      {rep.reviews.length === 0 && <p className="phone-note">No reviews yet. Serve someone!</p>}
      <ul className="reviews">
        {rep.reviews.slice(0, 12).map((r, i) => (
          <li key={i}>
            <span className="stars">{'★'.repeat(r.stars)}{'☆'.repeat(5 - r.stars)}</span>
            <span className="who">{r.name ?? { trucker: 'Trucker', family: 'Family', student: 'Student', vip: 'Guest' }[r.kind]} · day {r.day}</span>
            <div>“{r.text}”</div>
          </li>
        ))}
      </ul>
    </>
  );
}

function DhabaSettings() {
  const freeDal = useGame((s) => s.settings.freeDal);
  const setFreeDal = useGame((s) => s.setFreeDal);
  return (
    <>
      <label className="toggle">
        <input type="checkbox" checked={freeDal} onChange={(e) => setFreeDal(e.target.checked)} />
        <span>
          <b>Free dal for truckers.</b> Bauji's old tradition: truckers never paid for dal. You lose the dal price on every plate, but truckers rate you a star higher and
          more of them stop.
        </span>
      </label>
    </>
  );
}

/** IMD forecast for today: the rain spells on a timeline, power cuts, and flood warnings. */
function WeatherTab() {
  const w = useGame((s) => s.kitchen.weather);
  const minutes = useGame((s) => s.minutes);
  if (w.season !== 'monsoon') return <p className="phone-note">Clear skies and hot. No rain in the forecast. ☀️</p>;
  const from = 5 * 60;
  const to = 26 * 60;
  const pct = (m: number) => `${((Math.max(from, Math.min(to, m)) - from) / (to - from)) * 100}%`;
  return (
    <div className="weather-tab">
      <h3>IMD forecast · {w.plan.note}</h3>
      <div className="timeline">
        {w.plan.spells.map((sp, i) => (
          <div key={i} className={`spell ${sp.thunder ? 'thunder' : ''}`} style={{ left: pct(sp.from), width: `calc(${pct(sp.to)} - ${pct(sp.from)})`, opacity: 0.35 + sp.rain * 0.65 }}>
            {sp.thunder ? '⛈' : sp.rain > 0.6 ? '🌧' : '🌦'}
          </div>
        ))}
        {w.plan.powerCuts.map(([a, b], i) => (
          <div key={`c${i}`} className="cut" style={{ left: pct(a), width: `calc(${pct(b)} - ${pct(a)})` }} title="Power cut" />
        ))}
        {w.plan.flood && <div className="flood" style={{ left: pct(w.plan.flood.from), width: `calc(${pct(w.plan.flood.to)} - ${pct(w.plan.flood.from)})` }} />}
        <div className="now" style={{ left: pct(minutes) }} />
      </div>
      <div className="timeline-hours">
        {[6, 9, 12, 15, 18, 21, 24].map((h) => (
          <span key={h} style={{ left: pct(h * 60) }}>{formatClock(h * 60).replace(':00', '')}</span>
        ))}
      </div>
      <ul className="forecast-list">
        {w.plan.spells.map((sp, i) => (
          <li key={i}>
            {formatClock(sp.from)}–{formatClock(sp.to)}: {sp.rain > 0.8 ? 'very heavy rain' : sp.rain > 0.55 ? 'heavy rain' : sp.rain > 0.3 ? 'rain' : 'light showers'}
            {sp.wind > 0.7 ? ', strong winds' : ''}
            {sp.thunder ? ', thunder' : ''}
          </li>
        ))}
        {w.plan.powerCuts.map(([a, b], i) => (
          <li key={`p${i}`} className="cut-item">⚡ Power cut expected {formatClock(a)}–{formatClock(b)}</li>
        ))}
        {w.plan.flood && <li className="flood-item">🌊 Waterlogging warning from {formatClock(w.plan.flood.from)}{w.plan.flood.peak >= ROAD_CLOSED ? '. The highway may close' : ''}</li>}
        {w.plan.spells.length === 0 && <li>No rain expected today</li>}
      </ul>
      <p className="phone-note">
        Now: {w.rain > 0.08 ? `raining (${Math.round(w.rain * 100)}%)` : 'dry'}
        {w.flood > 0.05 ? ` · water in the lot, ${floodedBays(w.flood).length} of 8 bays flooded` : ''}
      </p>
    </div>
  );
}

/** One-off things to buy for the dhaba: generator, fridge, brick walls. */
function Upgrades() {
  const estate = useGame((s) => s.kitchen.estate);
  const cash = useGame((s) => s.kitchen.cash);
  const buy = useGame((s) => s.buyUpgrade);
  return (
    <div className="upgrades">
      {(Object.keys(ESTATE.upgrades) as Upgrade[]).map((u) => {
        const info = ESTATE.upgrades[u];
        const have = owns(estate, u);
        return (
          <div key={u} className={`upgrade ${have ? 'owned' : ''}`}>
            <div>
              <b>{info.name}</b>
              <p>{info.blurb}</p>
              {u === 'generator' && have && <small>Tank: {estate.generator.diesel.toFixed(1)} L of {ESTATE.generator.tank} · {estate.generator.running ? 'running' : 'off'}</small>}
            </div>
            {have ? (
              <span className="owned-tag">✓ Owned</span>
            ) : (
              <button type="button" disabled={cash < info.price} onClick={() => buy(u)} data-testid={`buy-${u}`}>
                Buy · ₹{info.price.toLocaleString('en-IN')}
              </button>
            )}
          </div>
        );
      })}
      <p className="phone-note">Roof sections: {estate.roof.map((r) => ({ ok: 'old tin', broken: 'BROKEN', new: 'new tin' })[r]).join(' · ')}. Floods come through: {estate.floods}.</p>
    </div>
  );
}

export function PhoneApp() {
  const open = useGame((s) => s.phoneOpen);
  const setPhone = useGame((s) => s.setPhone);
  const cash = useGame((s) => s.kitchen.cash);
  const [tab, setTab] = useState<Tab>('supplies');
  const monsoon = useGame((s) => s.kitchen.weather.season === 'monsoon');
  const tabs: Tab[] = monsoon ? ['supplies', 'weather', 'upgrades', 'menu', 'staff', 'reviews', 'dhaba'] : ['supplies', 'menu', 'staff', 'reviews', 'dhaba'];
  if (!open) return null;
  return (
    <div className="phone-app" data-testid="phone-app">
      <div className="phone-head">
        <span>📱 Dhaba phone</span>
        <span>₹{cash.toLocaleString('en-IN')}</span>
      </div>
      <div className="tabs">
        {tabs.map((t) => (
          <button type="button" key={t} className={t === tab ? 'active' : ''} onClick={() => setTab(t)} data-testid={`tab-${t}`}>
            {{ supplies: 'Supplies', menu: 'Menu', staff: 'Staff', reviews: 'Reviews', dhaba: 'Dhaba', weather: 'Weather', upgrades: 'Upgrades' }[t]}
          </button>
        ))}
      </div>
      <div className="phone-body">
        {tab === 'supplies' && <Supplies />}
        {tab === 'menu' && <Menu />}
        {tab === 'staff' && <Staff />}
        {tab === 'reviews' && <Reviews />}
        {tab === 'dhaba' && <DhabaSettings />}
        {tab === 'weather' && <WeatherTab />}
        {tab === 'upgrades' && <Upgrades />}
      </div>
      <button
        type="button"
        className="phone-close"
        onClick={() => {
          setPhone(false);
          sound.start();
          lockPointer();
        }}
      >
        Back to the kitchen (P)
      </button>
    </div>
  );
}

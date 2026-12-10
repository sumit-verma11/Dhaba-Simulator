import { useEffect, useState } from 'react';
import { useGame } from '../game/store';
import { ITEMS, ITEM_LIST, RAJU, incoming, isLow, packPrice, stockLabel, type Item } from '../game/pantry';
import { hygieneLabel, starString } from '../game/reputation';
import { CHOTU, chotuStatus } from '../game/staff';
import { unlocked } from '../game/missions';
import { lockPointer } from '../scene/Player';
import { sound } from '../audio/engine';
import { menuEconomics } from '../game/economy';
import dishesData from '../../content/dishes.json';

type Tab = 'supplies' | 'menu' | 'staff' | 'reviews' | 'dhaba';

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
          {ITEM_LIST.map((item: Item) => {
            const info = ITEMS[item];
            const level = pantry.stock[item] / info.capacity;
            const coming = incoming(pantry, item);
            const normal = packPrice(item, false);
            const fast = packPrice(item, true);
            return (
              <tr key={item} className={isLow(pantry, item) ? 'low' : ''}>
                <td>
                  {info.name}
                  {info.perishable && <span className="tag">spoils</span>}
                </td>
                <td>
                  <div className="meter">
                    <div style={{ width: `${Math.min(100, level * 100)}%` }} />
                  </div>
                  {stockLabel(pantry, item)}
                </td>
                <td>{coming ? `+${coming} ${info.unit}` : '—'}</td>
                <td className="buttons-cell">
                  <button type="button" disabled={cash < normal} onClick={() => order(item, false)} data-testid={`order-${item}`}>
                    {item === 'gas' ? 'Cylinder' : `${info.pack} ${info.unit}`} · ₹{normal}
                    <small>tomorrow 6 AM</small>
                  </button>
                  <button type="button" className="secondary" disabled={cash < fast} onClick={() => order(item, true)}>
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
      <p className="phone-note">Milk and dahi go sour overnight: half is lost by morning. Gas runs while a burner is lit.</p>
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

export function PhoneApp() {
  const open = useGame((s) => s.phoneOpen);
  const setPhone = useGame((s) => s.setPhone);
  const cash = useGame((s) => s.kitchen.cash);
  const [tab, setTab] = useState<Tab>('supplies');
  if (!open) return null;
  return (
    <div className="phone-app" data-testid="phone-app">
      <div className="phone-head">
        <span>📱 Dhaba phone</span>
        <span>₹{cash.toLocaleString('en-IN')}</span>
      </div>
      <div className="tabs">
        {(['supplies', 'menu', 'staff', 'reviews', 'dhaba'] as Tab[]).map((t) => (
          <button type="button" key={t} className={t === tab ? 'active' : ''} onClick={() => setTab(t)}>
            {{ supplies: 'Supplies', menu: 'Menu', staff: 'Staff', reviews: 'Reviews', dhaba: 'Dhaba' }[t]}
          </button>
        ))}
      </div>
      <div className="phone-body">
        {tab === 'supplies' && <Supplies />}
        {tab === 'menu' && <Menu />}
        {tab === 'staff' && <Staff />}
        {tab === 'reviews' && <Reviews />}
        {tab === 'dhaba' && <DhabaSettings />}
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

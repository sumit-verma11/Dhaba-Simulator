import { World } from './scene/World';
import { Hud } from './ui/Hud';
import './styles.css';

export default function App() {
  return (
    <div className="app">
      <World />
      <Hud />
    </div>
  );
}

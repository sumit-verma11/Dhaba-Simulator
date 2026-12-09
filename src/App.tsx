import { Loader } from '@react-three/drei';
import { World } from './scene/World';
import { Hud } from './ui/Hud';
import { AudioDirector } from './audio/AudioDirector';
import './styles.css';

export default function App() {
  return (
    <div className="app">
      <World />
      <Hud />
      <AudioDirector />
      <Loader dataInterpolation={(p) => `Lighting the tandoor… ${p.toFixed(0)}%`} />
    </div>
  );
}

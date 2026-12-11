import { useEffect, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { Sky } from '@react-three/drei';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { useGame } from '../game/store';
import { sunElevation } from '../game/time';

const SUN_DISTANCE = 80;
const dayFog = new THREE.Color('#d9c7a5');
const nightFog = new THREE.Color('#0d1420');
const stormFog = new THREE.Color('#8a9098'); // grey monsoon murk
const flashColor = new THREE.Color('#dfe6ff');
const fogColor = new THREE.Color();

/** Sun, sky, fog and ambient light, all driven by the game clock and the weather: heavy cloud dims the
 * sun and pulls the fog in, and lightning floods the plot with cold light for an instant. */
export function Environment() {
  const minutes = useGame((s) => s.minutes);
  const overcast = useGame((s) => Math.round(Math.min(1, s.kitchen.weather.rain * 1.3) * 10) / 10);
  const cloud = useRef(0);
  const sun = useRef<THREE.DirectionalLight>(null);
  const hemi = useRef<THREE.HemisphereLight>(null);
  const scene = useThree((s) => s.scene);
  const gl = useThree((s) => s.gl);

  // Soft studio-style reflections so steel and aluminium don't render black.
  useEffect(() => {
    const pmrem = new THREE.PMREMGenerator(gl);
    const env = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environment = env;
    return () => {
      env.dispose();
      pmrem.dispose();
    };
  }, [gl, scene]);

  const elevation = sunElevation(minutes);
  const azimuth = ((minutes % 1440) / 1440) * Math.PI * 2;
  const sunPos: [number, number, number] = [
    Math.cos(azimuth) * Math.cos(elevation) * SUN_DISTANCE,
    Math.sin(elevation) * SUN_DISTANCE,
    Math.sin(azimuth) * Math.cos(elevation) * SUN_DISTANCE - 20,
  ];
  // 0 at night, 1 in full day, smooth through dawn and dusk
  const daylight = THREE.MathUtils.smoothstep(Math.sin(elevation), -0.1, 0.35);

  useFrame((_, delta) => {
    const w = useGame.getState().kitchen.weather;
    // the cloud cover builds a little ahead of the rain and lingers after it
    const want = Math.min(1, w.rain * 1.3 + (w.wind > 0.5 ? 0.2 : 0));
    cloud.current += (want - cloud.current) * Math.min(1, delta * 0.4);
    const c = cloud.current;
    const flash = w.flash;
    if (sun.current) sun.current.intensity = 2.6 * daylight * (1 - 0.85 * c);
    if (hemi.current) hemi.current.intensity = (0.15 + 0.85 * daylight) * (1 - 0.45 * c) + flash * 2.5;
    scene.environmentIntensity = (0.12 + 0.38 * daylight) * (1 - 0.3 * c) + flash * 0.6;
    if (scene.fog instanceof THREE.Fog) {
      fogColor.copy(nightFog).lerp(dayFog, daylight);
      fogColor.lerp(stormFog.clone().multiplyScalar(0.25 + 0.75 * daylight), c * 0.85);
      fogColor.lerp(flashColor, flash * 0.6);
      scene.fog.color.copy(fogColor);
      scene.fog.near = 40 - 28 * c;
      scene.fog.far = 260 - 160 * c;
      if (scene.background instanceof THREE.Color) scene.background.copy(fogColor);
    }
  });

  return (
    <>
      <fog attach="fog" args={[dayFog.getStyle(), 40, 260]} />
      <color attach="background" args={[nightFog.getStyle()]} />
      {daylight > 0.02 && overcast < 0.7 && (
        <Sky sunPosition={sunPos} turbidity={9} rayleigh={2.2} mieCoefficient={0.006} mieDirectionalG={0.85} />
      )}
      <hemisphereLight ref={hemi} args={['#fff1d6', '#6b5236', 1]} />
      <directionalLight
        ref={sun}
        position={sunPos}
        color="#ffe2b0"
        castShadow
        shadow-mapSize={[2048, 2048]}
        shadow-camera-left={-40}
        shadow-camera-right={40}
        shadow-camera-top={40}
        shadow-camera-bottom={-40}
        shadow-camera-far={200}
        shadow-bias={-0.0004}
      />
    </>
  );
}

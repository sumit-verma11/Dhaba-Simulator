import { useEffect, useMemo, useRef } from 'react';
import { Model, useModelMaterial } from './ChaiStation';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { useGame } from '../game/store';
import { sunElevation } from '../game/time';

/** Painted signboard text: the dhaba's name, drawn on a canvas. */
function signTexture(): THREE.Texture {
  const c = document.createElement('canvas');
  c.width = 1296;
  c.height = 120;
  const g = c.getContext('2d')!;
  g.fillStyle = '#f4d03f';
  g.fillRect(0, 0, 1296, 120);
  g.strokeStyle = '#b81d24';
  g.lineWidth = 8;
  g.strokeRect(6, 6, 1284, 108);
  g.textAlign = 'center';
  g.fillStyle = '#b81d24';
  g.font = 'bold 66px Impact, "Arial Black", sans-serif';
  g.fillText('SHER-E-PUNJAB DHABA', 648, 72);
  g.fillStyle = '#1b2631';
  g.font = 'bold 22px Arial, sans-serif';
  g.fillText('SINCE 1987  ·  24 GHANTE KHULA  ·  PURE DESI GHEE  ·  TRUCK PARKING', 648, 104);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

/** The signboard over the front edge (Blender); the painted name is drawn on its "sign_face" panel. */
export function Signboard() {
  const map = useMemo(signTexture, []);
  const face = useModelMaterial('dhaba', 'sign_face');
  useEffect(() => {
    map.flipY = false;
    face.map = map;
    face.emissive.set('#ffffff');
    face.emissiveMap = map;
    face.emissiveIntensity = 0.25;
    face.needsUpdate = true;
  }, [face, map]);
  return <Model batch name="dhaba" node="signboard" />;
}

/** A sodium street lamp at the lot entrance; it switches on after dusk. */
export function StreetLamp({ position }: { position: [number, number, number] }) {
  const light = useRef<THREE.PointLight>(null);
  const bulb = useModelMaterial('dhaba', 'lamp_glow');
  useFrame(() => {
    const minutes = useGame.getState().minutes;
    const night = Math.sin(sunElevation(minutes)) < 0.05 ? 1 : 0;
    if (light.current) light.current.intensity = night * 18;
    bulb.emissiveIntensity = night * 4;
  });
  return (
    <group position={position}>
      <Model batch name="dhaba" node="street_lamp" />
      <pointLight ref={light} position={[1.2, 6.6, 0]} color="#ffa64d" intensity={0} distance={24} decay={1.6} />
    </group>
  );
}

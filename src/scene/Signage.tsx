import { useMemo, useRef } from 'react';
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

export function Signboard() {
  const map = useMemo(signTexture, []);
  return (
    <mesh position={[0, 3.8, -6.25]} rotation={[0, Math.PI, 0]}>
      <planeGeometry args={[5.4, 0.5]} />
      <meshStandardMaterial map={map} emissive="#ffffff" emissiveMap={map} emissiveIntensity={0.25} roughness={0.6} />
    </mesh>
  );
}

/** A sodium street lamp at the lot entrance; it switches on after dusk. */
export function StreetLamp({ position }: { position: [number, number, number] }) {
  const light = useRef<THREE.PointLight>(null);
  const bulb = useRef<THREE.MeshStandardMaterial>(null);
  useFrame(() => {
    const minutes = useGame.getState().minutes;
    const night = Math.sin(sunElevation(minutes)) < 0.05 ? 1 : 0;
    if (light.current) light.current.intensity = night * 18;
    if (bulb.current) bulb.current.emissiveIntensity = night * 4;
  });
  return (
    <group position={position}>
      <mesh position={[0, 3.5, 0]} castShadow>
        <cylinderGeometry args={[0.07, 0.1, 7, 8]} />
        <meshStandardMaterial color="#5f6a6a" metalness={0.6} roughness={0.5} />
      </mesh>
      <mesh position={[0.6, 6.95, 0]} rotation={[0, 0, Math.PI / 2]}>
        <cylinderGeometry args={[0.05, 0.05, 1.2, 8]} />
        <meshStandardMaterial color="#5f6a6a" metalness={0.6} roughness={0.5} />
      </mesh>
      <mesh position={[1.15, 6.85, 0]}>
        <boxGeometry args={[0.45, 0.12, 0.22]} />
        <meshStandardMaterial ref={bulb} color="#ffb347" emissive="#ff9a2e" emissiveIntensity={0} />
      </mesh>
      <pointLight ref={light} position={[1.15, 6.6, 0]} color="#ffa64d" intensity={0} distance={24} decay={1.6} />
    </group>
  );
}

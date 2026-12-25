import {useFrame} from '@react-three/fiber';
import React, {useEffect, useMemo, useRef} from 'react';
import * as THREE from 'three';
import type {FruitVariant, ObstacleKind} from '../types';
import {isPupVehicle, type AnimalId, type WorldThemeDef} from '../utils/shop';
import type {RhinoAnimRefs} from './SavannaModels';

const loader = new THREE.TextureLoader();
const baseTexCache = new Map<string, THREE.Texture>();

function getSharedTexture(path: string): THREE.Texture {
  let tex = baseTexCache.get(path);
  if (!tex) {
    tex = loader.load(path);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.minFilter = THREE.LinearFilter;
    tex.magFilter = THREE.LinearFilter;
    tex.generateMipmaps = false;
    baseTexCache.set(path, tex);
  }
  return tex;
}

/**
 * Animated 2.5D Illustrated Hero Sprite inside the 3D World!
 * Uses 4-frame straight-behind animated strips for all 6 Rescue Pup Vehicles,
 * and illustrated cartoon PNGs for the 6 Wild Animals/Dinos.
 */
export function HeroSprite25D({
  animRefs,
  animal,
}: {
  animRefs: React.MutableRefObject<RhinoAnimRefs>;
  animal: AnimalId;
}) {
  const setRef =
    <K extends keyof RhinoAnimRefs>(key: K) =>
    (node: RhinoAnimRefs[K]) => {
      animRefs.current[key] = node;
    };

  const isAnimatedStrip =
    animal === 'pup_fire' ||
    animal === 'pup_aqua' ||
    animal === 'pup_builder' ||
    animal === 'pup_police';
  const texPath = isAnimatedStrip
    ? `./sprites/anim_${animal}.png`
    : `./sprites/${animal}.png`;

  const spriteMatRef = useRef<THREE.SpriteMaterial>(null);

  const texture = useMemo(() => {
    const base = getSharedTexture(texPath);
    if (!isAnimatedStrip) return base;
    const cloned = base.clone();
    cloned.wrapS = THREE.RepeatWrapping;
    cloned.wrapT = THREE.ClampToEdgeWrapping;
    cloned.repeat.set(0.25, 1);
    cloned.offset.set(0, 0);
    cloned.needsUpdate = true;
    return cloned;
  }, [texPath, isAnimatedStrip]);

  useEffect(() => {
    return () => {
      if (isAnimatedStrip) texture.dispose();
    };
  }, [isAnimatedStrip, texture]);

  // Animate 4-frame cartoon flipbook cycle + steering/flip rotation on the sprite!
  useFrame(({clock}) => {
    const t = clock.getElapsedTime();
    if (isAnimatedStrip) {
      const frame = Math.floor(t * 7.5) % 4;
      texture.offset.x = frame * 0.25;
    }
    const body = animRefs.current.body;
    if (spriteMatRef.current && body) {
      // Combine steering tilt (body.rotation.z) + full 360° flip (body.rotation.x) cleanly in 2.5D!
      spriteMatRef.current.rotation = body.rotation.z + body.rotation.x;
    }
  });

  const scaleW = isAnimatedStrip ? 3.25 : 3.05;
  const scaleH = isAnimatedStrip ? 3.25 : 2.75;

  return (
    <group ref={setRef('root')}>
      <group ref={setRef('body')}>
        <sprite position={[0, scaleH * 0.48, 0]} scale={[scaleW, scaleH, 1]}>
          <spriteMaterial
            ref={spriteMatRef}
            map={texture}
            transparent
            alphaTest={0.08}
            depthWrite={false}
          />
        </sprite>
      </group>

      {/* Golden Stampede Aura */}
      <mesh ref={setRef('aura')} position={[0, 1.4, -0.1]} visible={false}>
        <icosahedronGeometry args={[1.95, 1]} />
        <meshBasicMaterial
          color="#ffcf3d"
          transparent
          opacity={0.28}
          wireframe
          toneMapped={false}
        />
      </mesh>

      {/* Blazing 3D Rocket Nitro Flame Jet behind the 2.5D sprite! */}
      <group ref={setRef('nitroFlame')} position={[0, 0.85, 1.35]} visible={false}>
        <mesh position={[0, 0, 0.35]} rotation={[Math.PI / 2, 0, 0]}>
          <coneGeometry args={[0.55, 1.75, 6]} />
          <meshBasicMaterial color="#f97316" transparent opacity={0.92} toneMapped={false} />
        </mesh>
        <mesh position={[0, 0, 0.25]} rotation={[Math.PI / 2, 0, 0]}>
          <coneGeometry args={[0.34, 1.3, 6]} />
          <meshBasicMaterial color="#38bdf8" transparent opacity={0.95} toneMapped={false} />
        </mesh>
        <mesh position={[0, 0, 0.1]} rotation={[Math.PI / 2, 0, 0]}>
          <coneGeometry args={[0.18, 0.8, 6]} />
          <meshBasicMaterial color="#ffffff" toneMapped={false} />
        </mesh>
      </group>

      <pointLight
        ref={setRef('light')}
        color="#ffbe33"
        intensity={0}
        distance={14}
        decay={1.4}
        position={[0, 1.9, -1.0]}
      />
    </group>
  );
}

/** Returns sprite filename & size for obstacles/fruits that have illustrated 2D art, or null to use 3D fallback (e.g. mud, finishLine). */
export function resolveObstacleSpriteInfo(
  kind: ObstacleKind,
  world: WorldThemeDef,
  fruitKind: FruitVariant = 'berry',
): {path: string; w: number; h: number; yOff: number; dangerRing?: number; spin?: boolean; bob?: boolean} | null {
  switch (kind) {
    case 'fruit':
      if (fruitKind === 'watermelon') {
        return {path: './sprites/fruit_watermelon.png', w: 1.7, h: 1.45, yOff: 1.25, bob: true};
      }
      if (fruitKind === 'pineapple') {
        return {path: './sprites/fruit_pineapple.png', w: 1.35, h: 2.05, yOff: 1.35, bob: true};
      }
      if (fruitKind === 'banana') {
        return {path: './sprites/fruit_banana.png', w: 1.7, h: 1.6, yOff: 1.3, bob: true};
      }
      return null; // berry & rainbow stay vibrant glowing 3D gems!
    case 'crate':
      return {path: './sprites/obs_crate.png', w: 2.1, h: 2.1, yOff: 1.0};
    case 'tent':
      return {path: './sprites/obs_tent.png', w: 3.1, h: 2.2, yOff: 1.05};
    case 'campGate':
      return {path: './sprites/obs_tent.png', w: 4.4, h: 3.0, yOff: 1.45};
    case 'ramp':
      return {path: './sprites/obs_ramp.png', w: 2.9, h: 2.2, yOff: 0.95};
    case 'trampoline':
      return {path: './sprites/obs_trampoline.png', w: 2.9, h: 1.8, yOff: 0.75};
    case 'barricade':
      return {path: './sprites/obs_barricade.png', w: 3.1, h: 2.5, yOff: 1.15, dangerRing: 1.4};
    case 'jeep':
      return {path: './sprites/obs_jeep.png', w: 3.3, h: 2.6, yOff: 1.2, dangerRing: 1.65};
    case 'worldPortal':
      return {path: './sprites/obs_portal.png', w: 8.8, h: 7.4, yOff: 3.5};
    case 'boulder':
    case 'boulderGiant':
    case 'rollingBoulder': {
      const isGiant = kind === 'boulderGiant';
      const isRoll = kind === 'rollingBoulder';
      const path =
        world.id === 'snow'
          ? './sprites/obs_iceberg.png'
          : world.id === 'jungle'
            ? './sprites/obs_totem.png'
            : world.id === 'volcano'
              ? './sprites/obs_obsidian.png'
              : world.id === 'savanna'
                ? './sprites/obs_boulder.png'
                : '';
      if (!path) return null; // Neon keeps glowing 3D cyber towers!
      const sz = isGiant ? 3.2 : 2.35;
      return {
        path,
        w: sz,
        h: sz,
        yOff: sz * 0.46,
        dangerRing: isGiant ? 1.55 : 1.15,
        spin: isRoll,
      };
    }
    default:
      return null;
  }
}

export const ObstacleSprite25D = React.memo(function ObstacleSprite25D({
  info,
  scale = 1,
}: {
  info: {path: string; w: number; h: number; yOff: number; dangerRing?: number; spin?: boolean; bob?: boolean};
  scale?: number;
}) {
  const spriteRef = useRef<THREE.Sprite>(null);
  const matRef = useRef<THREE.SpriteMaterial>(null);
  const tex = useMemo(() => getSharedTexture(info.path), [info.path]);

  useFrame(({clock}) => {
    const t = clock.getElapsedTime();
    if (info.bob && spriteRef.current) {
      spriteRef.current.position.y = info.yOff + Math.sin(t * 4.5) * 0.22;
    }
    if (info.spin && matRef.current) {
      matRef.current.rotation = -t * 6.5;
    }
  });

  return (
    <group scale={[scale, scale, scale]}>
      {/* Ground contact shadow so 2D sprite feels grounded on the 3D road! */}
      <mesh position={[0, 0.04, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <circleGeometry args={[Math.min(2.2, info.w * 0.36), 14]} />
        <meshBasicMaterial color="#1f1208" transparent opacity={0.35} depthWrite={false} />
      </mesh>
      {info.dangerRing && (
        <mesh position={[0, 0.05, 0]} rotation={[-Math.PI / 2, 0, 0]}>
          <ringGeometry args={[info.dangerRing * 0.9, info.dangerRing * 1.12, 18]} />
          <meshBasicMaterial color="#ff2e4c" transparent opacity={0.88} toneMapped={false} />
        </mesh>
      )}
      <sprite ref={spriteRef} position={[0, info.yOff, 0]} scale={[info.w, info.h, 1]}>
        <spriteMaterial
          ref={matRef}
          map={tex}
          transparent
          alphaTest={0.08}
          depthWrite={false}
        />
      </sprite>
    </group>
  );
});

/** Adorable illustrated flying baby bird mascot orbiting beside the player in 3D! */
export function PetSprite25D({
  playerPosRef,
}: {
  playerPosRef: React.MutableRefObject<{rhinoX: number; rhinoY: number}>;
}) {
  const spriteRef = useRef<THREE.Sprite>(null);
  const tex = useMemo(() => getSharedTexture('./sprites/pet_bird.png'), []);

  useFrame(({clock}) => {
    const t = clock.getElapsedTime();
    if (spriteRef.current) {
      const targetX = playerPosRef.current.rhinoX + 1.65 + Math.sin(t * 2.4) * 0.22;
      const targetY = playerPosRef.current.rhinoY + 2.05 + Math.sin(t * 5.2) * 0.24;
      spriteRef.current.position.x += (targetX - spriteRef.current.position.x) * 0.16;
      spriteRef.current.position.y += (targetY - spriteRef.current.position.y) * 0.16;
      spriteRef.current.position.z = -0.35 + Math.cos(t * 2.4) * 0.2;
    }
  });

  return (
    <sprite ref={spriteRef} position={[1.65, 2.05, -0.35]} scale={[1.15, 1.0, 1]}>
      <spriteMaterial map={tex} transparent alphaTest={0.08} depthWrite={false} />
    </sprite>
  );
}

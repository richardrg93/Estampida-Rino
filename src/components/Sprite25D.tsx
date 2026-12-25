import {useFrame} from '@react-three/fiber';
import React, {useEffect, useMemo, useRef} from 'react';
import * as THREE from 'three';
import type {AnimalId} from '../utils/shop';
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

interface SpriteAngleSpec {
  path: string;
  frames: number;
  /** For side-angle strips: +1 if sprite faces right, -1 if sprite faces left. */
  facingSign?: 1 | -1;
}

interface CharacterSpriteSet {
  rear?: SpriteAngleSpec;
  side?: SpriteAngleSpec;
  front: SpriteAngleSpec;
}

/**
 * Multi-angle 2.5D character sprite registry (Mario Kart 64 style!):
 * - rear: 0° straight-behind view while driving straight ahead
 * - side: side / 3/4 view when turning left or right (auto-mirrored horizontally!)
 * - front: facing the camera when pressing ↩️ ATRÁS (reverse), in Start Menu, or on Podium
 */
const CHARACTER_SPRITES: Record<AnimalId, CharacterSpriteSet> = {
  pup_fire: {
    rear: {path: './sprites/anim_pup_fire.png', frames: 4},
    front: {path: './sprites/pup_fire.png', frames: 1},
  },
  pup_aqua: {
    rear: {path: './sprites/anim_pup_aqua.png', frames: 4},
    front: {path: './sprites/pup_aqua.png', frames: 1},
  },
  pup_builder: {
    rear: {path: './sprites/anim_pup_builder.png', frames: 4},
    front: {path: './sprites/pup_builder.png', frames: 1},
  },
  pup_police: {
    side: {path: './sprites/anim_pup_police.png', frames: 4, facingSign: 1},
    front: {path: './sprites/pup_police.png', frames: 1},
  },
  pup_pilot: {
    front: {path: './sprites/pup_pilot.png', frames: 1},
  },
  pup_eco: {
    front: {path: './sprites/pup_eco.png', frames: 1},
  },
  rhino: {
    front: {path: './sprites/rhino.png', frames: 1},
  },
  wolf: {
    front: {path: './sprites/wolf.png', frames: 1},
  },
  trex: {
    front: {path: './sprites/trex.png', frames: 1},
  },
  triceratops: {
    front: {path: './sprites/triceratops.png', frames: 1},
  },
  stego: {
    front: {path: './sprites/stego.png', frames: 1},
  },
  lion: {
    front: {path: './sprites/lion.png', frames: 1},
  },
};

function makeAngleTexture(spec: SpriteAngleSpec | undefined): THREE.Texture | null {
  if (!spec) return null;
  const base = getSharedTexture(spec.path);
  if (spec.frames <= 1) return base;
  const cloned = base.clone();
  cloned.wrapS = THREE.RepeatWrapping;
  cloned.wrapT = THREE.ClampToEdgeWrapping;
  cloned.repeat.set(1 / spec.frames, 1);
  cloned.offset.set(0, 0);
  cloned.needsUpdate = true;
  return cloned;
}

/**
 * Multi-angle Animated 2.5D Illustrated Character Sprite inside the 3D World!
 * Dynamically switches between Rear (straight), Side (mirrored Left/Right turns),
 * and Front (↩️ ATRÁS reverse / Start Menu) with zero React re-renders.
 */
export function HeroSprite25D({
  animRefs,
  animal,
  isMenu = false,
}: {
  animRefs: React.MutableRefObject<RhinoAnimRefs>;
  animal: AnimalId;
  isMenu?: boolean;
}) {
  const setRef =
    <K extends keyof RhinoAnimRefs>(key: K) =>
    (node: RhinoAnimRefs[K]) => {
      animRefs.current[key] = node;
    };

  const specSet = CHARACTER_SPRITES[animal] ?? CHARACTER_SPRITES.rhino;
  const spriteRef = useRef<THREE.Sprite>(null);
  const spriteMatRef = useRef<THREE.SpriteMaterial>(null);
  const lastTurnSignRef = useRef<1 | -1>(1);
  const activeKeyRef = useRef<'rear' | 'side' | 'front'>('rear');

  const textures = useMemo(() => {
    return {
      rear: makeAngleTexture(specSet.rear),
      side: makeAngleTexture(specSet.side),
      front: makeAngleTexture(specSet.front),
    };
  }, [specSet]);

  useEffect(() => {
    return () => {
      if (specSet.rear && specSet.rear.frames > 1) textures.rear?.dispose();
      if (specSet.side && specSet.side.frames > 1) textures.side?.dispose();
      if (specSet.front.frames > 1) textures.front?.dispose();
    };
  }, [specSet, textures]);

  const initialTex = textures.rear ?? textures.side ?? textures.front!;
  const hasAnimatedStrip =
    (specSet.rear?.frames ?? 1) > 1 ||
    (specSet.side?.frames ?? 1) > 1 ||
    specSet.front.frames > 1;
  const baseW = hasAnimatedStrip ? 3.25 : 3.05;
  const baseH = hasAnimatedStrip ? 3.25 : 2.75;

  useFrame(({clock}) => {
    const t = clock.getElapsedTime();
    const body = animRefs.current.body;
    const mat = spriteMatRef.current;
    const sp = spriteRef.current;
    if (!mat || !sp) return;

    // Detect turned-around state (↩️ ATRÁS sets body.rotation.y -> Math.PI)
    const isTurnedAround = body ? Math.abs(body.rotation.y) > 1.35 : false;
    // Detect steering direction (-body.rotation.z / 0.19 -> positive = right, negative = left)
    const steer = body ? -body.rotation.z / 0.19 : 0;
    if (Math.abs(steer) > 0.12) {
      lastTurnSignRef.current = steer >= 0 ? 1 : -1;
    }

    // Pick best directional angle:
    // 1. Start Menu OR ↩️ ATRÁS (turned around) -> FRONT view facing the camera!
    // 2. Steering strongly with a side strip available -> SIDE view (mirrored L/R)
    // 3. Driving straight -> REAR view (0° behind)
    // 4. Fallback to SIDE (mirrored) or FRONT
    let chosenKey: 'rear' | 'side' | 'front';
    if (isMenu || isTurnedAround) {
      chosenKey = 'front';
    } else if (Math.abs(steer) > 0.22 && specSet.side && textures.side) {
      chosenKey = 'side';
    } else if (specSet.rear && textures.rear) {
      chosenKey = 'rear';
    } else if (specSet.side && textures.side) {
      chosenKey = 'side';
    } else {
      chosenKey = 'front';
    }

    const chosenSpec =
      chosenKey === 'rear'
        ? specSet.rear!
        : chosenKey === 'side'
          ? specSet.side!
          : specSet.front;
    const chosenTex =
      chosenKey === 'rear'
        ? textures.rear!
        : chosenKey === 'side'
          ? textures.side!
          : textures.front!;

    if (mat.map !== chosenTex) {
      mat.map = chosenTex;
      mat.needsUpdate = true;
      activeKeyRef.current = chosenKey;
    }

    // Advance 4-frame cartoon flipbook UV offset when active angle is an animated strip
    if (chosenSpec.frames > 1) {
      const fps = isTurnedAround ? 9.5 : 7.5;
      const frame = Math.floor(t * fps) % chosenSpec.frames;
      chosenTex.offset.x = frame / chosenSpec.frames;
    }

    // Mirror horizontally on side turns (1 strip covers BOTH left and right turns!)
    let mirrorSign = 1;
    if (chosenKey === 'side') {
      const artSign = chosenSpec.facingSign ?? 1;
      mirrorSign = lastTurnSignRef.current * artSign;
    }

    // Lively squash-and-stretch wobble when driving in reverse or on static 1-frame sprites
    const needsBounce = chosenSpec.frames <= 1 && !isMenu;
    const bounce = needsBounce ? Math.sin(t * (isTurnedAround ? 14 : 11)) * 0.05 : 0;
    const w = (chosenSpec.frames > 1 ? 3.25 : 2.95) * (1 - bounce * 0.6);
    const h = (chosenSpec.frames > 1 ? 3.25 : 2.75) * (1 + bounce);
    sp.scale.set(w * mirrorSign, h, 1);
    sp.position.y = h * 0.48;

    // Combine steering tilt (body.rotation.z) + full 360° flip (body.rotation.x)
    if (body) {
      const reverseWobble = isTurnedAround ? Math.sin(t * 14) * 0.06 : 0;
      mat.rotation = body.rotation.z + body.rotation.x + reverseWobble;
    }
  });

  return (
    <group ref={setRef('root')}>
      <group ref={setRef('body')}>
        <sprite ref={spriteRef} position={[0, baseH * 0.48, 0]} scale={[baseW, baseH, 1]}>
          <spriteMaterial
            ref={spriteMatRef}
            map={initialTex}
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

      {/* Blazing 3D Rocket Nitro Flame Jet behind the 2.5D character! */}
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

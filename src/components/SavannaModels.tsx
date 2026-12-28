import {useFrame} from '@react-three/fiber';
import React, {useEffect, useMemo, useRef} from 'react';
import * as THREE from 'three';
import {THEME} from '../constants';
import type {FruitVariant, ObstacleKind} from '../types';
import {applyCharacterPbr} from '../utils/pbrTextures';
import {
  getSkinById,
  getWorldById,
  isPupVehicle,
  type AnimalId,
  type RhinoSkinDef,
  type WorldThemeDef,
} from '../utils/shop';

/** Deterministic RNG for procedural texture baking and scenery placement. */
export function createSeededRng(seed: number): () => number {
  let s = seed | 0;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t ^= t + Math.imul(t ^ (t >>> 7), 61 | t);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Bakes a corridor ground texture tailored to the active World Theme. */
export function createDirtTexture(
  world: WorldThemeDef = getWorldById('savanna'),
): THREE.CanvasTexture {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const rng = createSeededRng(4201);

  const grad = ctx.createLinearGradient(0, 0, size, 0);
  grad.addColorStop(0.0, world.roadEdge);
  grad.addColorStop(0.14, world.roadMid);
  grad.addColorStop(0.32, world.roadCenter);
  grad.addColorStop(0.5, world.roadMid);
  grad.addColorStop(0.68, world.roadCenter);
  grad.addColorStop(0.86, world.roadMid);
  grad.addColorStop(1.0, world.roadEdge);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  // Dashed lane lines for crisp depth/speed readability
  ctx.fillStyle = world.laneStripe;
  for (let i = 0; i < 6; i++) {
    const y = i * (size / 6) + 10;
    ctx.fillRect(size * 0.34 - 5, y, 10, 44);
    ctx.fillRect(size * 0.66 - 5, y, 10, 44);
  }

  for (let i = 0; i < 40; i++) {
    const x = rng() * size;
    const w = 3 + rng() * 12;
    ctx.fillStyle =
      rng() > 0.5 ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.08)';
    ctx.fillRect(x, 0, w, size);
  }

  for (let i = 0; i < 2200; i++) {
    const x = rng() * size;
    const y = rng() * size;
    const r = 1 + rng() * 3.5;
    const pick = rng();
    ctx.fillStyle =
      pick < 0.38
        ? world.pebbleA
        : pick < 0.72
          ? world.pebbleB
          : world.roadMid;
    ctx.fillRect(x, y, r, r * (0.7 + rng() * 0.6));
  }

  ctx.fillStyle = 'rgba(0, 0, 0, 0.25)';
  ctx.fillRect(0, 0, 22, size);
  ctx.fillRect(size - 22, 0, 22, size);

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(1, 10);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Bakes a side verge terrain texture tailored to the active World Theme. */
export function createSavannaGrassTexture(
  world: WorldThemeDef = getWorldById('savanna'),
): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const rng = createSeededRng(7331);

  ctx.fillStyle = world.vergeBase;
  ctx.fillRect(0, 0, size, size);

  for (let i = 0; i < 1200; i++) {
    const x = rng() * size;
    const y = rng() * size;
    const s = 2 + rng() * 8;
    const p = rng();
    ctx.fillStyle =
      p < 0.42 ? world.vergeAlt1 : p < 0.78 ? world.vergeAlt2 : world.vergeBase;
    ctx.fillRect(x, y, s, s);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(8, 12);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Creates a smooth GLSL gradient sky shader supporting day -> sunset -> twilight transitions. */
export function createDynamicSkyMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: {
      uTopColor: {value: new THREE.Color('#4d9ee0')},
      uMidColor: {value: new THREE.Color('#8ec3ea')},
      uHorizonColor: {value: new THREE.Color('#f5cb86')},
    },
    vertexShader: `
      varying vec3 vWorldPos;
      void main() {
        vec4 worldPos = modelMatrix * vec4(position, 1.0);
        vWorldPos = normalize(worldPos.xyz);
        gl_Position = projectionMatrix * viewMatrix * worldPos;
      }
    `,
    fragmentShader: `
      uniform vec3 uTopColor;
      uniform vec3 uMidColor;
      uniform vec3 uHorizonColor;
      varying vec3 vWorldPos;
      void main() {
        float h = clamp(vWorldPos.y, 0.0, 1.0);
        vec3 col = mix(uHorizonColor, uMidColor, smoothstep(0.0, 0.34, h));
        col = mix(col, uTopColor, smoothstep(0.3, 0.88, h));
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
}

/** Flickering low-poly campfire placed beside explorer camp tents (glows bright in sunset/twilight). */
function Campfire({
  position,
  nightFactorRef,
}: {
  position: [number, number, number];
  nightFactorRef?: React.MutableRefObject<number>;
}) {
  const outerFlameRef = useRef<THREE.Mesh>(null);
  const innerFlameRef = useRef<THREE.Mesh>(null);

  useFrame(({clock}) => {
    const t = clock.getElapsedTime();
    const nf = nightFactorRef?.current ?? 0;
    const flick = 0.88 + Math.sin(t * 17 + position[0]) * 0.14 + Math.cos(t * 23) * 0.08;
    if (outerFlameRef.current) {
      outerFlameRef.current.scale.set(0.95 + nf * 0.25, flick * (1 + nf * 0.35), 0.95 + nf * 0.25);
      outerFlameRef.current.rotation.y = t * 2.2;
    }
    if (innerFlameRef.current) {
      innerFlameRef.current.scale.set(0.9, flick * (1.05 + nf * 0.28), 0.9);
    }
  });

  return (
    <group position={position}>
      {/* Ring of low-poly campfire stones */}
      {[0, 1, 2, 3, 4, 5].map((i) => {
        const a = (i / 6) * Math.PI * 2;
        return (
          <mesh key={i} position={[Math.cos(a) * 0.44, 0.1, Math.sin(a) * 0.44]}>
            <dodecahedronGeometry args={[0.14, 0]} />
            <meshStandardMaterial color="#59504a" roughness={0.92} flatShading />
          </mesh>
        );
      })}
      {/* Crossed firewood logs */}
      <mesh position={[0, 0.14, 0]} rotation={[0.15, 0.4, Math.PI / 2]}>
        <cylinderGeometry args={[0.07, 0.08, 0.68, 5]} />
        <meshStandardMaterial color="#5c361c" roughness={0.95} flatShading />
      </mesh>
      <mesh position={[0, 0.18, 0]} rotation={[-0.15, -0.7, Math.PI / 2]}>
        <cylinderGeometry args={[0.065, 0.075, 0.64, 5]} />
        <meshStandardMaterial color="#4a2914" roughness={0.95} flatShading />
      </mesh>
      {/* Warm flickering outer & inner flames (emissive only — zero dynamic pointLight shader stalls!) */}
      <mesh ref={outerFlameRef} position={[0, 0.46, 0]}>
        <coneGeometry args={[0.26, 0.68, 5]} />
        <meshBasicMaterial color="#ff6e1a" toneMapped={false} />
      </mesh>
      <mesh ref={innerFlameRef} position={[0, 0.38, 0]}>
        <coneGeometry args={[0.15, 0.48, 5]} />
        <meshBasicMaterial color="#ffe57a" toneMapped={false} />
      </mesh>
    </group>
  );
}

/** Ground-level high-speed warning chevron marker placed strictly ahead (+Z) of hazards. */
function HazardWarningStrip({
  width,
  zOffset,
  tone = 'amber',
  highSpeedRef,
  nightFactorRef,
}: {
  width: number;
  zOffset: number;
  tone?: 'amber' | 'crimson';
  highSpeedRef?: React.MutableRefObject<number>;
  nightFactorRef?: React.MutableRefObject<number>;
}) {
  const col = tone === 'crimson' ? '#ff2e4c' : '#ff4d2e';
  const mat1 = useMemo(
    () =>
      new THREE.MeshBasicMaterial({
        color: col,
        transparent: true,
        opacity: 0.88,
        depthWrite: false,
        toneMapped: false,
      }),
    [col],
  );
  const mat2 = useMemo(
    () =>
      new THREE.MeshBasicMaterial({
        color: '#ffffff',
        transparent: true,
        opacity: 0.9,
        depthWrite: false,
        toneMapped: false,
      }),
    [],
  );
  const groupRef = useRef<THREE.Group>(null);

  React.useEffect(() => {
    return () => {
      mat1.dispose();
      mat2.dispose();
    };
  }, [mat1, mat2]);

  useFrame(({clock}) => {
    const t = clock.getElapsedTime();
    const hs = highSpeedRef?.current ?? 0.35;
    const nf = nightFactorRef?.current ?? 0;
    const baseOpacity = Math.min(1.0, 0.72 + hs * 0.24 + nf * 0.2);
    mat1.opacity = baseOpacity * (0.72 + 0.28 * Math.sin(t * (7 + hs * 5)));
    mat2.opacity = baseOpacity * (0.72 + 0.28 * Math.sin(t * (7 + hs * 5) - 1.3));
    if (groupRef.current) {
      const stretch = 1 + hs * 0.5;
      groupRef.current.scale.set(1, 1, stretch);
    }
  });

  return (
    <group ref={groupRef} position={[0, 0.045, zOffset]}>
      {/* Dark outline base pad for crisp daylight & twilight readability */}
      <mesh position={[0, -0.005, 1.55]} rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[width, 3.2]} />
        <meshBasicMaterial color="#1f0f0a" transparent opacity={0.36} depthWrite={false} />
      </mesh>
      <group position={[0, 0.006, 2.35]}>
        <mesh position={[-width * 0.2, 0, 0]} rotation={[-Math.PI / 2, 0, 0.46]} material={mat1}>
          <planeGeometry args={[width * 0.44, 0.34]} />
        </mesh>
        <mesh position={[width * 0.2, 0, 0]} rotation={[-Math.PI / 2, 0, -0.46]} material={mat1}>
          <planeGeometry args={[width * 0.44, 0.34]} />
        </mesh>
      </group>
      <group position={[0, 0.006, 0.95]}>
        <mesh position={[-width * 0.2, 0, 0]} rotation={[-Math.PI / 2, 0, 0.46]} material={mat2}>
          <planeGeometry args={[width * 0.44, 0.34]} />
        </mesh>
        <mesh position={[width * 0.2, 0, 0]} rotation={[-Math.PI / 2, 0, -0.46]} material={mat2}>
          <planeGeometry args={[width * 0.44, 0.34]} />
        </mesh>
      </group>
    </group>
  );
}

/** Shared refs allowing Game.tsx to imperatively animate the rhino every frame. */
export interface RhinoAnimRefs {
  root: THREE.Group | null;
  body: THREE.Group | null;
  head: THREE.Group | null;
  legFL: THREE.Group | null;
  legFR: THREE.Group | null;
  legBL: THREE.Group | null;
  legBR: THREE.Group | null;
  earL: THREE.Group | null;
  earR: THREE.Group | null;
  tail: THREE.Group | null;
  aura: THREE.Mesh | null;
  nitroFlame: THREE.Group | null;
  hornMain: THREE.MeshStandardMaterial | null;
  hornSmall: THREE.MeshStandardMaterial | null;
  bodyMat: THREE.MeshStandardMaterial | null;
  darkMat: THREE.MeshStandardMaterial | null;
  light: THREE.PointLight | null;
}

/**
 * Chunky stylized low-poly African rhinoceros.
 * Authored strictly facing -Z with hoof bottoms resting cleanly at local Y = 0!
 */
export function RhinoModel({
  animRefs,
  skin = getSkinById('classic'),
  animal = 'rhino',
}: {
  animRefs: React.MutableRefObject<RhinoAnimRefs>;
  skin?: RhinoSkinDef;
  animal?: AnimalId;
}) {
  const setRef =
    <K extends keyof RhinoAnimRefs>(key: K) =>
    (node: RhinoAnimRefs[K]) => {
      animRefs.current[key] = node;
    };
  const isSpider = skin.id === 'spider';

  // Apply procedural PBR textures (Albedo + Bump + Roughness) to all 12 3D characters!
  useEffect(() => {
    applyCharacterPbr(animRefs.current.root, animal);
  }, [animRefs, animal, skin.id]);

  if (isPupVehicle(animal)) {
    return (
      <RescuePupVehicleModel
        animRefs={animRefs}
        skin={skin}
        animal={animal}
      />
    );
  }

  if (animal !== 'rhino') {
    return (
      <AltAnimalModel
        animRefs={animRefs}
        skin={skin}
        animal={animal as 'wolf' | 'trex' | 'triceratops' | 'stego' | 'lion'}
      />
    );
  }

  return (
    <group ref={setRef('root')}>
      <group ref={setRef('body')}>
        {/* Main chunky barrel torso (center y=1.35, spans ~0.75..1.95) */}
        <mesh position={[0, 1.38, 0.08]} castShadow receiveShadow>
          <boxGeometry args={[1.42, 1.18, 2.05]} />
          <meshStandardMaterial
            ref={setRef('bodyMat')}
            color={skin.body}
            emissive={skin.bodyEmissive}
            emissiveIntensity={skin.bodyEmissiveBase}
            metalness={skin.metalness}
            roughness={skin.roughness}
            flatShading
          />
        </mesh>

        {/* Rounded back armor plate / ridge */}
        <mesh position={[0, 1.98, 0.02]} castShadow>
          <boxGeometry args={[1.18, 0.24, 1.72]} />
          <meshStandardMaterial
            ref={setRef('darkMat')}
            color={skin.dark}
            metalness={skin.metalness}
            roughness={skin.roughness}
            flatShading
          />
        </mesh>

        {/* Spider-Rino iconic black spider emblem & web trim on the back (visible from 3rd person!) */}
        {isSpider && (
          <group position={[0, 2.11, 0.06]}>
            {/* Spider abdomen + head */}
            <mesh position={[0, 0, 0.16]}>
              <boxGeometry args={[0.24, 0.04, 0.34]} />
              <meshStandardMaterial color="#0f172a" roughness={0.4} />
            </mesh>
            <mesh position={[0, 0, -0.1]}>
              <boxGeometry args={[0.16, 0.04, 0.16]} />
              <meshStandardMaterial color="#0f172a" roughness={0.4} />
            </mesh>
            {/* 4 pairs of stylized spider legs */}
            {[-0.18, -0.02, 0.14, 0.3].map((zOff, i) => (
              <React.Fragment key={i}>
                <mesh
                  position={[-0.28, 0, zOff]}
                  rotation={[0, i < 2 ? 0.38 : -0.38, 0]}>
                  <boxGeometry args={[0.38, 0.035, 0.06]} />
                  <meshStandardMaterial color="#0f172a" roughness={0.4} />
                </mesh>
                <mesh
                  position={[0.28, 0, zOff]}
                  rotation={[0, i < 2 ? -0.38 : 0.38, 0]}>
                  <boxGeometry args={[0.38, 0.035, 0.06]} />
                  <meshStandardMaterial color="#0f172a" roughness={0.4} />
                </mesh>
              </React.Fragment>
            ))}
          </group>
        )}

        {/* Prominent muscular shoulder hump */}
        <mesh position={[0, 1.82, -0.72]} rotation={[0.22, 0, 0]} castShadow>
          <boxGeometry args={[1.52, 0.78, 0.85]} />
          <meshStandardMaterial
            color={isSpider ? skin.body : skin.dark}
            metalness={skin.metalness}
            roughness={skin.roughness}
            flatShading
          />
        </mesh>

        {/* Armor shoulder flank folds */}
        <mesh position={[-0.74, 1.38, -0.45]} castShadow>
          <boxGeometry args={[0.14, 0.96, 0.68]} />
          <meshStandardMaterial
            color={skin.dark}
            metalness={skin.metalness}
            roughness={skin.roughness}
            flatShading
          />
        </mesh>
        <mesh position={[0.74, 1.38, -0.45]} castShadow>
          <boxGeometry args={[0.14, 0.96, 0.68]} />
          <meshStandardMaterial
            color={skin.dark}
            metalness={skin.metalness}
            roughness={skin.roughness}
            flatShading
          />
        </mesh>

        {/* Rear armor haunch plate */}
        <mesh position={[0, 1.54, 0.86]} castShadow>
          <boxGeometry args={[1.48, 0.98, 0.72]} />
          <meshStandardMaterial
            color={skin.dark}
            metalness={skin.metalness}
            roughness={skin.roughness}
            flatShading
          />
        </mesh>

        {/* Underbelly */}
        <mesh position={[0, 0.82, 0.06]}>
          <boxGeometry args={[1.14, 0.2, 1.62]} />
          <meshStandardMaterial
            color={skin.belly}
            roughness={0.85}
            flatShading
          />
        </mesh>

        {/* Articulated heavy head facing -Z */}
        <group ref={setRef('head')} position={[0, 1.5, -0.95]}>
          {/* Thick neck / cranium */}
          <mesh position={[0, 0.08, -0.34]} castShadow>
            <boxGeometry args={[1.08, 0.92, 0.84]} />
            <meshStandardMaterial
              color={skin.body}
              metalness={skin.metalness}
              roughness={skin.roughness}
              flatShading
            />
          </mesh>

          {/* Broad forward snout */}
          <mesh position={[0, -0.08, -0.92]} castShadow>
            <boxGeometry args={[0.88, 0.68, 0.62]} />
            <meshStandardMaterial
              color={isSpider ? skin.body : skin.belly}
              metalness={skin.metalness}
              roughness={skin.roughness}
              flatShading
            />
          </mesh>

          {/* Snout lip / nostrils */}
          <mesh position={[-0.22, -0.14, -1.24]}>
            <boxGeometry args={[0.14, 0.12, 0.06]} />
            <meshStandardMaterial color="#18191b" roughness={0.9} />
          </mesh>
          <mesh position={[0.22, -0.14, -1.24]}>
            <boxGeometry args={[0.14, 0.12, 0.06]} />
            <meshStandardMaterial color="#18191b" roughness={0.9} />
          </mesh>

          {/* Expressive low-poly eyes (Spider-Rino gets big glowing white mask lenses!) */}
          <mesh position={[-0.55, 0.16, -0.62]}>
            <boxGeometry args={[0.09, isSpider ? 0.24 : 0.18, isSpider ? 0.34 : 0.18]} />
            <meshStandardMaterial
              color="#ffffff"
              emissive={isSpider ? '#ffffff' : '#000000'}
              emissiveIntensity={isSpider ? 0.65 : 0}
              roughness={0.3}
            />
          </mesh>
          {!isSpider && (
            <mesh position={[-0.57, 0.15, -0.65]}>
              <boxGeometry args={[0.06, 0.1, 0.1]} />
              <meshStandardMaterial color="#18191b" roughness={0.3} />
            </mesh>
          )}
          <mesh position={[0.55, 0.16, -0.62]}>
            <boxGeometry args={[0.09, isSpider ? 0.24 : 0.18, isSpider ? 0.34 : 0.18]} />
            <meshStandardMaterial
              color="#ffffff"
              emissive={isSpider ? '#ffffff' : '#000000'}
              emissiveIntensity={isSpider ? 0.65 : 0}
              roughness={0.3}
            />
          </mesh>
          {!isSpider && (
            <mesh position={[0.57, 0.15, -0.65]}>
              <boxGeometry args={[0.06, 0.1, 0.1]} />
              <meshStandardMaterial color="#18191b" roughness={0.3} />
            </mesh>
          )}

          {/* Determined angled brow */}
          <mesh position={[-0.55, 0.3, -0.62]} rotation={[0.24, 0, 0]}>
            <boxGeometry args={[0.12, 0.1, 0.36]} />
            <meshStandardMaterial color={isSpider ? '#0f172a' : skin.dark} flatShading />
          </mesh>
          <mesh position={[0.55, 0.3, -0.62]} rotation={[0.24, 0, 0]}>
            <boxGeometry args={[0.12, 0.1, 0.36]} />
            <meshStandardMaterial color={isSpider ? '#0f172a' : skin.dark} flatShading />
          </mesh>

          {/* Ears */}
          <group ref={setRef('earL')} position={[-0.44, 0.56, -0.14]}>
            <mesh
              position={[-0.08, 0.16, 0]}
              rotation={[0.2, 0.2, 0.36]}
              castShadow>
              <boxGeometry args={[0.18, 0.34, 0.12]} />
              <meshStandardMaterial color={isSpider ? skin.body : skin.dark} flatShading />
            </mesh>
            <mesh
              position={[-0.08, 0.16, -0.05]}
              rotation={[0.2, 0.2, 0.36]}>
              <boxGeometry args={[0.1, 0.22, 0.06]} />
              <meshStandardMaterial color={isSpider ? '#1d4ed8' : '#c4948a'} flatShading />
            </mesh>
          </group>
          <group ref={setRef('earR')} position={[0.44, 0.56, -0.14]}>
            <mesh
              position={[0.08, 0.16, 0]}
              rotation={[0.2, -0.2, -0.36]}
              castShadow>
              <boxGeometry args={[0.18, 0.34, 0.12]} />
              <meshStandardMaterial color={isSpider ? skin.body : skin.dark} flatShading />
            </mesh>
            <mesh
              position={[0.08, 0.16, -0.05]}
              rotation={[0.2, -0.2, -0.36]}>
              <boxGeometry args={[0.1, 0.22, 0.06]} />
              <meshStandardMaterial color={isSpider ? '#1d4ed8' : '#c4948a'} flatShading />
            </mesh>
          </group>

          {/* Prominent curved FRONT horn */}
          <mesh
            position={[0, 0.56, -1.18]}
            rotation={[-0.22, 0, 0]}
            castShadow>
            <coneGeometry args={[0.23, 0.96, 6]} />
            <meshStandardMaterial
              ref={setRef('hornMain')}
              color={skin.horn}
              emissive={skin.hornEmissive}
              emissiveIntensity={skin.hornEmissiveBase}
              roughness={0.35}
              flatShading
              toneMapped={false}
            />
          </mesh>
          {/* Second smaller REAR horn */}
          <mesh
            position={[0, 0.44, -0.78]}
            rotation={[-0.12, 0, 0]}
            castShadow>
            <coneGeometry args={[0.15, 0.52, 6]} />
            <meshStandardMaterial
              ref={setRef('hornSmall')}
              color={skin.horn}
              emissive={skin.hornEmissive}
              emissiveIntensity={skin.hornEmissiveBase * 0.8}
              roughness={0.35}
              flatShading
              toneMapped={false}
            />
          </mesh>
        </group>

        {/* Stubby tufted tail at +Z */}
        <group ref={setRef('tail')} position={[0, 1.54, 1.18]}>
          <mesh position={[0, -0.24, 0.16]} rotation={[0.55, 0, 0]} castShadow>
            <cylinderGeometry args={[0.05, 0.04, 0.58, 5]} />
            <meshStandardMaterial color={skin.dark} flatShading />
          </mesh>
          <mesh position={[0, -0.48, 0.34]} rotation={[0.55, 0, 0]}>
            <coneGeometry args={[0.11, 0.24, 5]} />
            <meshStandardMaterial color="#18191b" flatShading />
          </mesh>
        </group>

        {/* Four chunky pillar legs pivoted at y = 0.78; hooves rest strictly at y = 0 */}
        <group ref={setRef('legFL')} position={[-0.48, 0.78, -0.64]}>
          <RhinoLeg skin={skin} />
        </group>
        <group ref={setRef('legFR')} position={[0.48, 0.78, -0.64]}>
          <RhinoLeg skin={skin} />
        </group>
        <group ref={setRef('legBL')} position={[-0.48, 0.78, 0.68]}>
          <RhinoLeg skin={skin} />
        </group>
        <group ref={setRef('legBR')} position={[0.48, 0.78, 0.68]}>
          <RhinoLeg skin={skin} />
        </group>
      </group>

      {/* Golden Stampede Aura shell (hidden unless Stampede Mode is active) */}
      <mesh ref={setRef('aura')} position={[0, 1.35, -0.2]} visible={false}>
        <icosahedronGeometry args={[1.9, 1]} />
        <meshBasicMaterial
          color="#ffcf3d"
          transparent
          opacity={0.28}
          wireframe
          toneMapped={false}
        />
      </mesh>

      {/* Blazing Rocket Nitro Turbo Flame Jet behind the runner! */}
      <group ref={setRef('nitroFlame')} position={[0, 1.05, 1.85]} visible={false}>
        <mesh position={[0, 0, 0.35]} rotation={[Math.PI / 2, 0, 0]}>
          <coneGeometry args={[0.58, 1.75, 6]} />
          <meshBasicMaterial color="#f97316" transparent opacity={0.9} toneMapped={false} />
        </mesh>
        <mesh position={[0, 0, 0.25]} rotation={[Math.PI / 2, 0, 0]}>
          <coneGeometry args={[0.36, 1.35, 6]} />
          <meshBasicMaterial color="#38bdf8" transparent opacity={0.95} toneMapped={false} />
        </mesh>
        <mesh position={[0, 0, 0.1]} rotation={[Math.PI / 2, 0, 0]}>
          <coneGeometry args={[0.2, 0.85, 6]} />
          <meshBasicMaterial color="#ffffff" toneMapped={false} />
        </mesh>
      </group>

      {/* Stampede Golden Point Light */}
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

function AltAnimalModel({
  animRefs,
  skin,
  animal,
}: {
  animRefs: React.MutableRefObject<RhinoAnimRefs>;
  skin: RhinoSkinDef;
  animal: 'wolf' | 'trex' | 'triceratops' | 'stego' | 'lion';
}) {
  const setRef =
    <K extends keyof RhinoAnimRefs>(key: K) =>
    (node: RhinoAnimRefs[K]) => {
      animRefs.current[key] = node;
    };
  const isSpider = skin.id === 'spider';
  // Give each animal a distinct natural default look when using 'classic' skin, while fully respecting Spider/Gold/Lava/Arctic/Cyber skins!
  const cBody =
    skin.id === 'classic'
      ? animal === 'wolf'
        ? '#64748b'
        : animal === 'trex'
          ? '#15803d'
          : animal === 'triceratops'
            ? '#0f766e'
            : animal === 'stego'
              ? '#0369a1'
              : '#d97706'
      : skin.body;
  const cDark =
    skin.id === 'classic'
      ? animal === 'wolf'
        ? '#334155'
        : animal === 'trex'
          ? '#14532d'
          : animal === 'triceratops'
            ? '#115e59'
            : animal === 'stego'
              ? '#1e3a8a'
              : '#78350f'
      : skin.dark;
  const cBelly =
    skin.id === 'classic'
      ? animal === 'wolf'
        ? '#e2e8f0'
        : animal === 'trex'
          ? '#86efac'
          : animal === 'triceratops'
            ? '#5eead4'
            : animal === 'stego'
              ? '#4ade80'
              : '#fcd34d'
      : skin.belly;
  const cAccent = skin.horn;

  const isBiped = animal === 'trex';

  return (
    <group ref={setRef('root')}>
      <group ref={setRef('body')}>
        {/* Main torso */}
        <mesh
          position={[0, isBiped ? 1.52 : 1.24, isBiped ? -0.05 : 0.06]}
          rotation={[isBiped ? 0.28 : 0, 0, 0]}
          castShadow>
          <boxGeometry
            args={
              animal === 'wolf'
                ? [0.92, 0.78, 1.85]
                : animal === 'lion'
                  ? [1.0, 0.86, 1.9]
                  : animal === 'trex'
                    ? [1.14, 1.05, 1.65]
                    : [1.32, 1.05, 2.0]
            }
          />
          <meshStandardMaterial
            ref={setRef('bodyMat')}
            color={cBody}
            emissive={skin.bodyEmissive}
            emissiveIntensity={skin.bodyEmissiveBase}
            metalness={skin.metalness}
            roughness={skin.roughness}
            flatShading
          />
        </mesh>

        {/* Back ridge / armor / wolf ruff / stego plates */}
        {animal === 'stego' ? (
          <group>
            {[-0.62, -0.22, 0.18, 0.58, 0.94].map((zp, i) => (
              <mesh
                key={i}
                position={[i % 2 === 0 ? -0.18 : 0.18, 2.02 + (i === 2 ? 0.16 : 0), zp]}
                rotation={[0, 0, i % 2 === 0 ? 0.18 : -0.18]}
                castShadow>
                <boxGeometry args={[0.14, 0.68, 0.42]} />
                <meshStandardMaterial
                  ref={i === 2 ? setRef('darkMat') : undefined}
                  color={i % 2 === 0 ? cBelly : cDark}
                  emissive={skin.hornEmissive}
                  emissiveIntensity={skin.hornEmissiveBase * 0.4}
                  flatShading
                />
              </mesh>
            ))}
          </group>
        ) : (
          <mesh
            position={[0, isBiped ? 1.96 : 1.68, animal === 'wolf' || animal === 'lion' ? -0.62 : 0.02]}
            castShadow>
            <boxGeometry
              args={
                animal === 'wolf'
                  ? [1.06, 0.56, 0.68]
                  : animal === 'lion'
                    ? [1.34, 1.12, 0.64]
                    : [0.95, 0.24, 1.45]
              }
            />
            <meshStandardMaterial
              ref={setRef('darkMat')}
              color={cDark}
              metalness={skin.metalness}
              roughness={skin.roughness}
              flatShading
            />
          </mesh>
        )}

        {/* Underbelly */}
        <mesh position={[0, isBiped ? 1.02 : 0.84, 0.05]}>
          <boxGeometry args={[0.78, 0.2, 1.4]} />
          <meshStandardMaterial color={cBelly} roughness={0.85} flatShading />
        </mesh>

        {/* Articulated Head facing -Z */}
        <group
          ref={setRef('head')}
          position={[0, isBiped ? 2.15 : 1.48, isBiped ? -0.92 : -0.95]}>
          {/* Cranium */}
          <mesh position={[0, 0.08, -0.3]} castShadow>
            <boxGeometry
              args={
                animal === 'trex'
                  ? [0.96, 0.82, 1.08]
                  : animal === 'wolf'
                    ? [0.76, 0.66, 0.78]
                    : animal === 'lion'
                      ? [0.88, 0.78, 0.78]
                      : [0.96, 0.78, 0.82]
              }
            />
            <meshStandardMaterial
              color={cBody}
              metalness={skin.metalness}
              roughness={skin.roughness}
              flatShading
            />
          </mesh>

          {/* Snout / Jaw */}
          <mesh position={[0, -0.06, animal === 'trex' ? -1.02 : -0.84]} castShadow>
            <boxGeometry
              args={
                animal === 'trex'
                  ? [0.8, 0.58, 0.84]
                  : animal === 'wolf'
                    ? [0.46, 0.36, 0.72]
                    : [0.68, 0.48, 0.58]
              }
            />
            <meshStandardMaterial color={animal === 'wolf' ? cBelly : cBody} flatShading />
          </mesh>

          {/* Wolf/Lion black nose OR T-Rex white teeth row */}
          {animal === 'trex' ? (
            <group position={[0, -0.34, -1.06]}>
              {[-0.28, -0.1, 0.1, 0.28].map((tx) => (
                <mesh key={tx} position={[tx, 0, 0]} rotation={[Math.PI, 0, 0]}>
                  <coneGeometry args={[0.07, 0.22, 4]} />
                  <meshStandardMaterial
                    ref={tx === 0.28 ? setRef('hornMain') : undefined}
                    color={cAccent}
                    emissive={skin.hornEmissive}
                    emissiveIntensity={skin.hornEmissiveBase}
                    toneMapped={false}
                  />
                </mesh>
              ))}
            </group>
          ) : (
            <mesh position={[0, 0.02, -1.2]}>
              <boxGeometry args={[0.2, 0.14, 0.1]} />
              <meshStandardMaterial color="#111827" roughness={0.4} />
            </mesh>
          )}

          {/* Eyes */}
          <mesh position={[-0.44, 0.18, -0.52]}>
            <boxGeometry args={[0.1, isSpider ? 0.24 : 0.18, isSpider ? 0.3 : 0.18]} />
            <meshStandardMaterial
              color={animal === 'wolf' || animal === 'trex' ? '#fef08a' : '#ffffff'}
              emissive={isSpider ? '#ffffff' : '#fbbf24'}
              emissiveIntensity={isSpider ? 0.7 : 0.35}
            />
          </mesh>
          <mesh position={[0.44, 0.18, -0.52]}>
            <boxGeometry args={[0.1, isSpider ? 0.24 : 0.18, isSpider ? 0.3 : 0.18]} />
            <meshStandardMaterial
              color={animal === 'wolf' || animal === 'trex' ? '#fef08a' : '#ffffff'}
              emissive={isSpider ? '#ffffff' : '#fbbf24'}
              emissiveIntensity={isSpider ? 0.7 : 0.35}
            />
          </mesh>

          {/* Wolf pointed ears / Lion round ears / Triceratops bony frill + 3 horns */}
          {(animal === 'wolf' || animal === 'lion') && (
            <>
              <group ref={setRef('earL')} position={[-0.32, 0.48, -0.14]}>
                <mesh position={[0, 0.16, 0]} castShadow>
                  <coneGeometry args={[animal === 'wolf' ? 0.16 : 0.18, animal === 'wolf' ? 0.42 : 0.24, 4]} />
                  <meshStandardMaterial color={cDark} flatShading />
                </mesh>
              </group>
              <group ref={setRef('earR')} position={[0.32, 0.48, -0.14]}>
                <mesh position={[0, 0.16, 0]} castShadow>
                  <coneGeometry args={[animal === 'wolf' ? 0.16 : 0.18, animal === 'wolf' ? 0.42 : 0.24, 4]} />
                  <meshStandardMaterial color={cDark} flatShading />
                </mesh>
              </group>
            </>
          )}

          {animal === 'triceratops' && (
            <group>
              {/* Iconic armored head frill */}
              <mesh position={[0, 0.42, 0.14]} rotation={[-0.36, 0, 0]} castShadow>
                <boxGeometry args={[1.65, 1.18, 0.2]} />
                <meshStandardMaterial color={cDark} flatShading />
              </mesh>
              {/* Two long forward brow horns + nose horn */}
              <mesh position={[-0.38, 0.46, -0.96]} rotation={[-1.18, 0, 0.12]} castShadow>
                <coneGeometry args={[0.14, 1.05, 6]} />
                <meshStandardMaterial
                  ref={setRef('hornMain')}
                  color={cAccent}
                  emissive={skin.hornEmissive}
                  emissiveIntensity={skin.hornEmissiveBase}
                  flatShading
                  toneMapped={false}
                />
              </mesh>
              <mesh position={[0.38, 0.46, -0.96]} rotation={[-1.18, 0, -0.12]} castShadow>
                <coneGeometry args={[0.14, 1.05, 6]} />
                <meshStandardMaterial
                  ref={setRef('hornSmall')}
                  color={cAccent}
                  emissive={skin.hornEmissive}
                  emissiveIntensity={skin.hornEmissiveBase}
                  flatShading
                  toneMapped={false}
                />
              </mesh>
              <mesh position={[0, 0.34, -1.16]} rotation={[-0.4, 0, 0]} castShadow>
                <coneGeometry args={[0.13, 0.48, 6]} />
                <meshStandardMaterial color={cAccent} flatShading />
              </mesh>
            </group>
          )}
        </group>

        {/* Tail */}
        <group ref={setRef('tail')} position={[0, isBiped ? 1.38 : 1.34, 1.02]}>
          <mesh
            position={[0, -0.08, isBiped || animal === 'stego' ? 0.72 : 0.48]}
            rotation={[isBiped ? 1.38 : animal === 'wolf' ? 1.2 : 1.15, 0, 0]}
            castShadow>
            <coneGeometry
              args={[
                isBiped ? 0.34 : animal === 'wolf' ? 0.24 : 0.2,
                isBiped || animal === 'stego' ? 1.65 : 1.08,
                6,
              ]}
            />
            <meshStandardMaterial color={animal === 'wolf' ? cBelly : cDark} flatShading />
          </mesh>
          {animal === 'stego' && (
            <>
              <mesh position={[-0.24, -0.16, 1.15]} rotation={[0, 0, 0.8]}>
                <coneGeometry args={[0.08, 0.44, 4]} />
                <meshStandardMaterial ref={setRef('hornMain')} color={cAccent} toneMapped={false} />
              </mesh>
              <mesh position={[0.24, -0.16, 1.15]} rotation={[0, 0, -0.8]}>
                <coneGeometry args={[0.08, 0.44, 4]} />
                <meshStandardMaterial ref={setRef('hornSmall')} color={cAccent} toneMapped={false} />
              </mesh>
            </>
          )}
        </group>

        {/* Legs: Bipedal T-Rex (tiny arms + huge dino legs) OR Quadruped (Wolf/Triceratops/Stego/Lion) */}
        {isBiped ? (
          <>
            {/* Iconic tiny T-Rex arms */}
            <group ref={setRef('legFL')} position={[-0.56, 1.48, -0.68]}>
              <mesh position={[0, -0.18, -0.12]} rotation={[0.6, 0, 0]}>
                <boxGeometry args={[0.16, 0.38, 0.16]} />
                <meshStandardMaterial color={cDark} flatShading />
              </mesh>
            </group>
            <group ref={setRef('legFR')} position={[0.56, 1.48, -0.68]}>
              <mesh position={[0, -0.18, -0.12]} rotation={[0.6, 0, 0]}>
                <boxGeometry args={[0.16, 0.38, 0.16]} />
                <meshStandardMaterial color={cDark} flatShading />
              </mesh>
            </group>
            {/* Powerful bipedal T-Rex hind legs */}
            <group ref={setRef('legBL')} position={[-0.48, 0.96, 0.12]}>
              <mesh position={[0, -0.42, 0]} castShadow>
                <boxGeometry args={[0.42, 0.84, 0.52]} />
                <meshStandardMaterial color={cBody} flatShading />
              </mesh>
              <mesh position={[0, -0.88, -0.12]} castShadow>
                <boxGeometry args={[0.46, 0.16, 0.64]} />
                <meshStandardMaterial color={cDark} flatShading />
              </mesh>
            </group>
            <group ref={setRef('legBR')} position={[0.48, 0.96, 0.12]}>
              <mesh position={[0, -0.42, 0]} castShadow>
                <boxGeometry args={[0.42, 0.84, 0.52]} />
                <meshStandardMaterial color={cBody} flatShading />
              </mesh>
              <mesh position={[0, -0.88, -0.12]} castShadow>
                <boxGeometry args={[0.46, 0.16, 0.64]} />
                <meshStandardMaterial color={cDark} flatShading />
              </mesh>
            </group>
          </>
        ) : (
          <>
            <group ref={setRef('legFL')} position={[-0.4, 0.78, -0.62]}>
              <RhinoLeg skin={{...skin, body: cBody, dark: cDark}} />
            </group>
            <group ref={setRef('legFR')} position={[0.4, 0.78, -0.62]}>
              <RhinoLeg skin={{...skin, body: cBody, dark: cDark}} />
            </group>
            <group ref={setRef('legBL')} position={[-0.4, 0.78, 0.64]}>
              <RhinoLeg skin={{...skin, body: cBody, dark: cDark}} />
            </group>
            <group ref={setRef('legBR')} position={[0.4, 0.78, 0.64]}>
              <RhinoLeg skin={{...skin, body: cBody, dark: cDark}} />
            </group>
          </>
        )}
      </group>

      {/* Golden Stampede Aura */}
      <mesh ref={setRef('aura')} position={[0, 1.35, -0.2]} visible={false}>
        <icosahedronGeometry args={[1.9, 1]} />
        <meshBasicMaterial
          color="#ffcf3d"
          transparent
          opacity={0.28}
          wireframe
          toneMapped={false}
        />
      </mesh>

      {/* Blazing Rocket Nitro Turbo Flame Jet behind the animal! */}
      <group ref={setRef('nitroFlame')} position={[0, 1.05, 1.85]} visible={false}>
        <mesh position={[0, 0, 0.35]} rotation={[Math.PI / 2, 0, 0]}>
          <coneGeometry args={[0.58, 1.75, 6]} />
          <meshBasicMaterial color="#f97316" transparent opacity={0.9} toneMapped={false} />
        </mesh>
        <mesh position={[0, 0, 0.25]} rotation={[Math.PI / 2, 0, 0]}>
          <coneGeometry args={[0.36, 1.35, 6]} />
          <meshBasicMaterial color="#38bdf8" transparent opacity={0.95} toneMapped={false} />
        </mesh>
        <mesh position={[0, 0, 0.1]} rotation={[Math.PI / 2, 0, 0]}>
          <coneGeometry args={[0.2, 0.85, 6]} />
          <meshBasicMaterial color="#ffffff" toneMapped={false} />
        </mesh>
      </group>
    </group>
  );
}

/**
 * 6 Adorable 3D Rescue Puppies riding inside their matching Rescue Vehicles!
 * Authored strictly facing -Z with tire bottoms resting cleanly at local Y = 0!
 */
function RescuePupVehicleModel({
  animRefs,
  animal,
}: {
  animRefs: React.MutableRefObject<RhinoAnimRefs>;
  skin: RhinoSkinDef;
  animal: AnimalId;
}) {
  const setRef =
    <K extends keyof RhinoAnimRefs>(key: K) =>
    (node: RhinoAnimRefs[K]) => {
      animRefs.current[key] = node;
    };

  const cfg =
    animal === 'pup_police'
      ? {
          vehMain: '#1d4ed8',
          vehDark: '#1e3a8a',
          vehAccent: '#f8fafc',
          fur: '#92400e',
          snout: '#d97706',
          hat: '#1d4ed8',
          vest: '#2563eb',
        }
      : animal === 'pup_fire'
        ? {
            vehMain: '#dc2626',
            vehDark: '#991b1b',
            vehAccent: '#f8fafc',
            fur: '#f8fafc',
            snout: '#f1f5f9',
            hat: '#ef4444',
            vest: '#dc2626',
          }
        : animal === 'pup_pilot'
          ? {
              vehMain: '#ec4899',
              vehDark: '#9d174d',
              vehAccent: '#e2e8f0',
              fur: '#d97706',
              snout: '#fde68a',
              hat: '#f472b6',
              vest: '#ec4899',
            }
          : animal === 'pup_builder'
            ? {
                vehMain: '#f59e0b',
                vehDark: '#1e293b',
                vehAccent: '#fbbf24',
                fur: '#b45309',
                snout: '#f8fafc',
                hat: '#facc15',
                vest: '#f59e0b',
              }
            : animal === 'pup_eco'
              ? {
                  vehMain: '#16a34a',
                  vehDark: '#14532d',
                  vehAccent: '#86efac',
                  fur: '#64748b',
                  snout: '#e2e8f0',
                  hat: '#22c55e',
                  vest: '#16a34a',
                }
              : {
                  // pup_aqua
                  vehMain: '#ea580c',
                  vehDark: '#1e293b',
                  vehAccent: '#38bdf8',
                  fur: '#78350f',
                  snout: '#a16207',
                  hat: '#fb923c',
                  vest: '#ea580c',
                };

  return (
    <group ref={setRef('root')}>
      <group ref={setRef('body')}>
        {/* Vehicle Lower Chassis */}
        <mesh position={[0, 0.72, 0]} castShadow receiveShadow>
          <boxGeometry args={[1.68, 0.62, 2.55]} />
          <meshStandardMaterial
            ref={setRef('bodyMat')}
            color={cfg.vehMain}
            roughness={0.42}
            metalness={0.22}
            flatShading
          />
        </mesh>

        {/* Vehicle Side Stripe / Bumper */}
        <mesh position={[0, 0.56, 0]}>
          <boxGeometry args={[1.76, 0.18, 2.62]} />
          <meshStandardMaterial ref={setRef('darkMat')} color={cfg.vehDark} roughness={0.6} flatShading />
        </mesh>

        {/* Front Windshield */}
        <mesh position={[0, 1.18, -0.78]} rotation={[-0.32, 0, 0]}>
          <boxGeometry args={[1.38, 0.42, 0.1]} />
          <meshStandardMaterial color="#7dd3fc" roughness={0.18} metalness={0.5} />
        </mesh>

        {/* Bright Headlights facing -Z */}
        <mesh position={[-0.55, 0.74, -1.29]}>
          <boxGeometry args={[0.32, 0.2, 0.08]} />
          <meshBasicMaterial color="#fef08a" toneMapped={false} />
        </mesh>
        <mesh position={[0.55, 0.74, -1.29]}>
          <boxGeometry args={[0.32, 0.2, 0.08]} />
          <meshBasicMaterial color="#fef08a" toneMapped={false} />
        </mesh>

        {/* Unique Rescue Equipment per Vehicle! */}
        {animal === 'pup_police' && (
          /* Flashing Police Lightbar + Rear Spoiler */
          <group position={[0, 1.16, 0.78]}>
            <mesh position={[-0.32, 0, 0]}>
              <boxGeometry args={[0.55, 0.22, 0.28]} />
              <meshBasicMaterial color="#38bdf8" toneMapped={false} />
            </mesh>
            <mesh position={[0.32, 0, 0]}>
              <boxGeometry args={[0.55, 0.22, 0.28]} />
              <meshBasicMaterial color="#ff2e4c" toneMapped={false} />
            </mesh>
          </group>
        )}

        {animal === 'pup_fire' && (
          /* White Fire Truck Ladder mounted on rear */
          <group position={[0, 1.24, 0.62]} rotation={[0.25, 0, 0]}>
            <mesh position={[-0.36, 0, 0]}>
              <boxGeometry args={[0.1, 0.14, 1.45]} />
              <meshStandardMaterial color="#f8fafc" flatShading />
            </mesh>
            <mesh position={[0.36, 0, 0]}>
              <boxGeometry args={[0.1, 0.14, 1.45]} />
              <meshStandardMaterial color="#f8fafc" flatShading />
            </mesh>
            {[-0.45, 0, 0.45].map((rz) => (
              <mesh key={rz} position={[0, 0, rz]}>
                <boxGeometry args={[0.72, 0.08, 0.1]} />
                <meshStandardMaterial color="#cbd5e1" flatShading />
              </mesh>
            ))}
          </group>
        )}

        {animal === 'pup_pilot' && (
          /* Pink Jet-Copter Side Wings + Spinning Top Rotor (driven by tail ref!) */
          <group>
            <mesh position={[-1.25, 0.76, 0.1]}>
              <boxGeometry args={[1.0, 0.12, 0.72]} />
              <meshStandardMaterial color="#f472b6" flatShading />
            </mesh>
            <mesh position={[1.25, 0.76, 0.1]}>
              <boxGeometry args={[1.0, 0.12, 0.72]} />
              <meshStandardMaterial color="#f472b6" flatShading />
            </mesh>
            <group ref={setRef('tail')} position={[0, 2.38, 0.12]}>
              <mesh>
                <boxGeometry args={[2.45, 0.07, 0.22]} />
                <meshStandardMaterial color="#e2e8f0" flatShading />
              </mesh>
              <mesh rotation={[0, Math.PI / 2, 0]}>
                <boxGeometry args={[2.45, 0.07, 0.22]} />
                <meshStandardMaterial color="#fbcfe8" flatShading />
              </mesh>
            </group>
          </group>
        )}

        {animal === 'pup_builder' && (
          /* Front Bulldozer Shovel Scoop! */
          <group position={[0, 0.52, -1.55]}>
            <mesh rotation={[0.25, 0, 0]}>
              <boxGeometry args={[1.95, 0.62, 0.22]} />
              <meshStandardMaterial color="#facc15" metalness={0.3} roughness={0.4} flatShading />
            </mesh>
            <mesh position={[0, -0.25, -0.18]}>
              <boxGeometry args={[1.95, 0.12, 0.36]} />
              <meshStandardMaterial color="#334155" flatShading />
            </mesh>
          </group>
        )}

        {animal === 'pup_eco' && (
          /* Rear Green Recycling Box */
          <mesh position={[0, 1.24, 0.78]} castShadow>
            <boxGeometry args={[1.42, 0.7, 0.92]} />
            <meshStandardMaterial color="#22c55e" roughness={0.5} flatShading />
          </mesh>
        )}

        {animal === 'pup_aqua' && (
          /* Rear Hovercraft Turbo Fan Ring */
          <group position={[0, 1.24, 1.08]}>
            <mesh>
              <torusGeometry args={[0.56, 0.12, 6, 14]} />
              <meshStandardMaterial color="#38bdf8" emissive="#0284c7" emissiveIntensity={0.5} />
            </mesh>
            <group ref={setRef('tail')}>
              <mesh>
                <boxGeometry args={[0.92, 0.14, 0.08]} />
                <meshStandardMaterial color="#f8fafc" />
              </mesh>
            </group>
          </group>
        )}

        {/* --- ADORABLE 3D RESCUE PUPPY DRIVER SITTING INSIDE COCKPIT --- */}
        <group position={[0, 1.08, -0.05]}>
          {/* Puppy Rescue Vest Torso */}
          <mesh position={[0, 0.26, 0]} castShadow>
            <boxGeometry args={[0.66, 0.52, 0.56]} />
            <meshStandardMaterial color={cfg.vest} roughness={0.6} flatShading />
          </mesh>
          {/* Puppy Paws on Steering Wheel */}
          <mesh position={[-0.28, 0.26, -0.34]}>
            <boxGeometry args={[0.16, 0.16, 0.24]} />
            <meshStandardMaterial color={cfg.fur} flatShading />
          </mesh>
          <mesh position={[0.28, 0.26, -0.34]}>
            <boxGeometry args={[0.16, 0.16, 0.24]} />
            <meshStandardMaterial color={cfg.fur} flatShading />
          </mesh>

          {/* Articulated Cute Puppy Head */}
          <group ref={setRef('head')} position={[0, 0.68, -0.06]}>
            <mesh castShadow>
              <boxGeometry args={[0.64, 0.58, 0.62]} />
              <meshStandardMaterial color={cfg.fur} roughness={0.7} flatShading />
            </mesh>
            {/* Dalmatian black spots for Fire Pup! */}
            {animal === 'pup_fire' && (
              <>
                <mesh position={[-0.33, 0.06, -0.06]}>
                  <boxGeometry args={[0.04, 0.16, 0.16]} />
                  <meshStandardMaterial color="#18181b" />
                </mesh>
                <mesh position={[0.33, -0.04, 0.08]}>
                  <boxGeometry args={[0.04, 0.14, 0.14]} />
                  <meshStandardMaterial color="#18181b" />
                </mesh>
              </>
            )}
            {/* Cute Puppy Snout & Black Nose facing -Z */}
            <mesh position={[0, -0.1, -0.38]}>
              <boxGeometry args={[0.34, 0.24, 0.22]} />
              <meshStandardMaterial color={cfg.snout} flatShading />
            </mesh>
            <mesh position={[0, -0.03, -0.5]}>
              <boxGeometry args={[0.14, 0.1, 0.08]} />
              <meshStandardMaterial color="#0f172a" roughness={0.3} />
            </mesh>
            {/* Cute Expressive Eyes */}
            <mesh position={[-0.18, 0.08, -0.32]}>
              <boxGeometry args={[0.12, 0.14, 0.05]} />
              <meshBasicMaterial color="#0f172a" />
            </mesh>
            <mesh position={[0.18, 0.08, -0.32]}>
              <boxGeometry args={[0.12, 0.14, 0.05]} />
              <meshBasicMaterial color="#0f172a" />
            </mesh>
            {/* Puppy Floppy Ears */}
            <group ref={setRef('earL')} position={[-0.38, 0.06, 0.02]}>
              <mesh rotation={[0, 0, 0.28]}>
                <boxGeometry args={[0.16, 0.42, 0.26]} />
                <meshStandardMaterial color={animal === 'pup_fire' ? '#18181b' : cfg.fur} flatShading />
              </mesh>
            </group>
            <group ref={setRef('earR')} position={[0.38, 0.06, 0.02]}>
              <mesh rotation={[0, 0, -0.28]}>
                <boxGeometry args={[0.16, 0.42, 0.26]} />
                <meshStandardMaterial color={animal === 'pup_fire' ? '#18181b' : cfg.fur} flatShading />
              </mesh>
            </group>
            {/* Rescue Helmet / Cap on Top! */}
            <mesh position={[0, 0.34, 0]} castShadow>
              <boxGeometry args={[0.72, 0.22, 0.7]} />
              <meshStandardMaterial
                ref={setRef('hornMain')}
                color={cfg.hat}
                emissive={cfg.hat}
                emissiveIntensity={0.2}
                roughness={0.35}
                flatShading
              />
            </mesh>
            {/* Helmet Visor / Aviator Goggles */}
            <mesh position={[0, 0.28, -0.38]}>
              <boxGeometry args={[0.64, 0.12, 0.14]} />
              <meshStandardMaterial
                color={animal === 'pup_pilot' ? '#f472b6' : '#f8fafc'}
                emissive={animal === 'pup_pilot' ? '#ec4899' : '#000000'}
                emissiveIntensity={0.4}
              />
            </mesh>
          </group>
        </group>

        {/* 4 Chunky Spinning Rescue Vehicle Wheels (bottoms rest at Y = 0!) */}
        {(
          [
            ['legFL', -0.92, -0.78],
            ['legFR', 0.92, -0.78],
            ['legBL', -0.92, 0.78],
            ['legBR', 0.92, 0.78],
          ] as const
        ).map(([refKey, wx, wz]) => (
          <group key={refKey} ref={setRef(refKey)} position={[wx, 0.42, wz]}>
            <mesh rotation={[0, 0, Math.PI / 2]} castShadow>
              <cylinderGeometry args={[0.42, 0.42, 0.34, 10]} />
              <meshStandardMaterial color="#18181b" roughness={0.85} flatShading />
            </mesh>
            <mesh rotation={[0, 0, Math.PI / 2]}>
              <cylinderGeometry args={[0.2, 0.2, 0.37, 6]} />
              <meshStandardMaterial color={cfg.vehAccent} roughness={0.35} flatShading />
            </mesh>
          </group>
        ))}
      </group>

      {/* Golden Stampede Aura */}
      <mesh ref={setRef('aura')} position={[0, 1.35, -0.1]} visible={false}>
        <icosahedronGeometry args={[2.0, 1]} />
        <meshBasicMaterial
          color="#ffcf3d"
          transparent
          opacity={0.28}
          wireframe
          toneMapped={false}
        />
      </mesh>

      {/* Blazing Rocket Nitro Turbo Flame Jet behind the vehicle! */}
      <group ref={setRef('nitroFlame')} position={[0, 0.72, 1.65]} visible={false}>
        <mesh position={[0, 0, 0.38]} rotation={[Math.PI / 2, 0, 0]}>
          <coneGeometry args={[0.58, 1.85, 6]} />
          <meshBasicMaterial color="#f97316" transparent opacity={0.92} toneMapped={false} />
        </mesh>
        <mesh position={[0, 0, 0.28]} rotation={[Math.PI / 2, 0, 0]}>
          <coneGeometry args={[0.36, 1.4, 6]} />
          <meshBasicMaterial color="#38bdf8" transparent opacity={0.95} toneMapped={false} />
        </mesh>
        <mesh position={[0, 0, 0.1]} rotation={[Math.PI / 2, 0, 0]}>
          <coneGeometry args={[0.2, 0.85, 6]} />
          <meshBasicMaterial color="#ffffff" toneMapped={false} />
        </mesh>
      </group>
    </group>
  );
}

function RhinoLeg({skin}: {skin: RhinoSkinDef}) {
  const isSpider = skin.id === 'spider';
  return (
    <group>
      {/* Upper leg pillar: height 0.66 centered at -0.33 => spans -0.66..0 */}
      <mesh position={[0, -0.33, 0]} castShadow>
        <boxGeometry args={[0.38, 0.66, 0.42]} />
        <meshStandardMaterial
          color={isSpider ? skin.dark : skin.body}
          metalness={skin.metalness}
          roughness={skin.roughness}
          flatShading
        />
      </mesh>
      {/* Hoof base: height 0.16 centered at -0.70 => spans -0.78..-0.62 (bottom EXACTLY at local y = 0!) */}
      <mesh position={[0, -0.7, -0.02]} castShadow>
        <boxGeometry args={[0.42, 0.16, 0.48]} />
        <meshStandardMaterial
          color={isSpider ? skin.body : skin.dark}
          roughness={0.85}
          flatShading
        />
      </mesh>
      {/* Three stylized toe nails facing -Z */}
      <mesh position={[-0.12, -0.74, -0.26]}>
        <boxGeometry args={[0.08, 0.08, 0.06]} />
        <meshStandardMaterial color={skin.horn} flatShading />
      </mesh>
      <mesh position={[0, -0.74, -0.27]}>
        <boxGeometry args={[0.09, 0.08, 0.06]} />
        <meshStandardMaterial color={skin.horn} flatShading />
      </mesh>
      <mesh position={[0.12, -0.74, -0.26]}>
        <boxGeometry args={[0.08, 0.08, 0.06]} />
        <meshStandardMaterial color={skin.horn} flatShading />
      </mesh>
    </group>
  );
}

/**
 * Low-poly stylized African acacia tree (wide flat-topped canopy + splayed branches).
 */
export const AcaciaTree = React.memo(function AcaciaTree({
  position,
  scale = 1,
  rotY = 0,
  tint = THEME.acaciaLeaf,
  barkColor = THEME.acaciaBark,
  altLeafColor = THEME.acaciaLeafAlt,
}: {
  position: [number, number, number];
  scale?: number;
  rotY?: number;
  tint?: string;
  barkColor?: string;
  altLeafColor?: string;
}) {
  return (
    <group position={position} rotation={[0, rotY, 0]} scale={[scale, scale, scale]}>
      {/* Gnarled trunk */}
      <mesh position={[0, 1.8, 0]} rotation={[0.05, 0, -0.04]} castShadow>
        <cylinderGeometry args={[0.24, 0.44, 3.6, 6]} />
        <meshStandardMaterial color={barkColor} roughness={0.95} flatShading />
      </mesh>
      {/* Spreading diagonal branches */}
      <mesh position={[-1.0, 3.4, 0.1]} rotation={[0.05, 0, 0.62]} castShadow>
        <cylinderGeometry args={[0.12, 0.2, 2.2, 5]} />
        <meshStandardMaterial color={barkColor} roughness={0.95} flatShading />
      </mesh>
      <mesh position={[1.1, 3.55, -0.15]} rotation={[-0.08, 0, -0.68]} castShadow>
        <cylinderGeometry args={[0.11, 0.19, 2.4, 5]} />
        <meshStandardMaterial color={barkColor} roughness={0.95} flatShading />
      </mesh>
      {/* Iconic flat-topped umbrella canopies */}
      <mesh position={[0, 4.45, 0]} scale={[3.4, 0.52, 2.7]} castShadow receiveShadow>
        <dodecahedronGeometry args={[1, 0]} />
        <meshStandardMaterial color={tint} roughness={0.85} flatShading />
      </mesh>
      <mesh position={[-1.85, 4.15, 0.35]} scale={[2.0, 0.44, 1.8]} castShadow>
        <dodecahedronGeometry args={[1, 0]} />
        <meshStandardMaterial color={altLeafColor} roughness={0.85} flatShading />
      </mesh>
      <mesh position={[2.05, 4.25, -0.35]} scale={[2.2, 0.46, 1.9]} castShadow>
        <dodecahedronGeometry args={[1, 0]} />
        <meshStandardMaterial color={tint} roughness={0.85} flatShading />
      </mesh>
    </group>
  );
});

/**
 * Low-poly cliff / mesa / glacier / neon tower formation flanking the corridor.
 */
export const RedCliff = React.memo(function RedCliff({
  position,
  scale = [1, 1, 1],
  rotY = 0,
  mainColor = THEME.cliffRed,
  topColor = THEME.cliffHighlight,
  darkColor = THEME.cliffDark,
  emissiveColor,
}: {
  position: [number, number, number];
  scale?: [number, number, number];
  rotY?: number;
  mainColor?: string;
  topColor?: string;
  darkColor?: string;
  emissiveColor?: string;
}) {
  return (
    <group position={position} rotation={[0, rotY, 0]} scale={scale}>
      <mesh position={[0, 3.2, 0]} castShadow receiveShadow>
        <boxGeometry args={[7.5, 6.4, 9.0]} />
        <meshStandardMaterial
          color={mainColor}
          emissive={emissiveColor || '#000000'}
          emissiveIntensity={emissiveColor ? 0.25 : 0}
          roughness={0.9}
          flatShading
        />
      </mesh>
      <mesh position={[-0.4, 6.9, 0.3]} castShadow receiveShadow>
        <boxGeometry args={[5.8, 2.0, 6.8]} />
        <meshStandardMaterial
          color={topColor}
          emissive={emissiveColor || '#000000'}
          emissiveIntensity={emissiveColor ? 0.4 : 0}
          roughness={0.85}
          flatShading
        />
      </mesh>
      <mesh position={[1.4, 1.6, 2.8]} castShadow>
        <boxGeometry args={[4.5, 3.2, 4.5]} />
        <meshStandardMaterial color={darkColor} roughness={0.94} flatShading />
      </mesh>
    </group>
  );
});

/**
 * Color-coded obstacle / destructible / ramp / fruit meshes.
 * Every prop rests cleanly on Y = 0!
 */
export const ObstacleMesh = React.memo(function ObstacleMesh({
  kind,
  fruitKind = 'berry',
  world = getWorldById('savanna'),
  scale = 1,
  innerRotY = 0,
  hasCampfire = false,
  campfireSide = 1,
  nightFactorRef,
  highSpeedRef,
}: {
  kind: ObstacleKind;
  fruitKind?: FruitVariant;
  world?: WorldThemeDef;
  scale?: number;
  innerRotY?: number;
  hasCampfire?: boolean;
  campfireSide?: number;
  nightFactorRef?: React.MutableRefObject<number>;
  highSpeedRef?: React.MutableRefObject<number>;
}) {
  const fruitRef = useRef<THREE.Group>(null);
  const ringRef = useRef<THREE.Mesh>(null);
  const rainbowMatRef = useRef<THREE.MeshStandardMaterial>(null);
  const expLeftArm = useRef<THREE.Mesh>(null);
  const expRightArm = useRef<THREE.Mesh>(null);
  const expLeftLeg = useRef<THREE.Mesh>(null);
  const expRightLeg = useRef<THREE.Mesh>(null);
  const rollingRef = useRef<THREE.Mesh>(null);

  useFrame(({clock}) => {
    const t = clock.getElapsedTime();
    if (
      (kind === 'fruit' || kind === 'heartPickup' || kind === 'magnetPickup') &&
      fruitRef.current
    ) {
      fruitRef.current.rotation.y = t * (fruitKind === 'rainbow' ? 4.2 : 2.6);
      fruitRef.current.position.y = 1.25 + Math.sin(t * 4.2) * 0.2;
      if (ringRef.current) {
        const s = 1 + Math.sin(t * 5.0) * 0.16;
        ringRef.current.scale.set(s, s, s);
      }
      if (kind === 'fruit' && fruitKind === 'rainbow' && rainbowMatRef.current) {
        rainbowMatRef.current.color.setHSL((t * 0.7) % 1, 0.95, 0.58);
        rainbowMatRef.current.emissive.setHSL((t * 0.7 + 0.15) % 1, 0.95, 0.5);
      }
    }
    if (kind === 'explorer') {
      const wave = Math.sin(t * 11 + innerRotY * 3);
      if (expLeftArm.current) expLeftArm.current.rotation.z = 2.4 + wave * 0.45;
      if (expRightArm.current) expRightArm.current.rotation.z = -2.4 - wave * 0.45;
      if (expLeftLeg.current) expLeftLeg.current.rotation.x = wave * 0.65;
      if (expRightLeg.current) expRightLeg.current.rotation.x = -wave * 0.65;
    }
    if (kind === 'rollingBoulder' && rollingRef.current) {
      rollingRef.current.rotation.z = -t * 5.5;
      rollingRef.current.rotation.x = t * 2.4;
    }
  });

  if (kind === 'crate') {
    return (
      <group scale={[scale, scale, scale]}>
        {/* Bottom warm wooden crate */}
        <mesh position={[0, 0.65, 0]} castShadow receiveShadow>
          <boxGeometry args={[1.35, 1.3, 1.35]} />
          <meshStandardMaterial color={THEME.crateWood} roughness={0.78} flatShading />
        </mesh>
        {/* Cross planks */}
        <mesh position={[0, 0.65, 0.69]} rotation={[0, 0, Math.PI / 4]}>
          <boxGeometry args={[1.65, 0.18, 0.06]} />
          <meshStandardMaterial color={THEME.crateTrim} roughness={0.72} flatShading />
        </mesh>
        <mesh position={[0, 0.65, -0.69]} rotation={[0, 0, -Math.PI / 4]}>
          <boxGeometry args={[1.65, 0.18, 0.06]} />
          <meshStandardMaterial color={THEME.crateTrim} roughness={0.72} flatShading />
        </mesh>
        {/* Light trim border top */}
        <mesh position={[0, 1.28, 0]}>
          <boxGeometry args={[1.44, 0.12, 1.44]} />
          <meshStandardMaterial color={THEME.crateTrim} roughness={0.72} flatShading />
        </mesh>
        {/* Smaller crate stacked on top */}
        <mesh position={[0.08, 1.72, -0.05]} rotation={[0, 0.28, 0]} castShadow>
          <boxGeometry args={[0.88, 0.84, 0.88]} />
          <meshStandardMaterial color="#7c3f1d" roughness={0.76} flatShading />
        </mesh>
      </group>
    );
  }

  if (kind === 'fence') {
    return (
      <group scale={[scale, scale, scale]}>
        {/* Left & Right wooden posts */}
        <mesh position={[-1.4, 0.72, 0]} castShadow>
          <boxGeometry args={[0.28, 1.44, 0.28]} />
          <meshStandardMaterial color={THEME.fenceWood} roughness={0.82} flatShading />
        </mesh>
        <mesh position={[0, 0.72, 0]} castShadow>
          <boxGeometry args={[0.26, 1.44, 0.26]} />
          <meshStandardMaterial color={THEME.fenceWood} roughness={0.82} flatShading />
        </mesh>
        <mesh position={[1.4, 0.72, 0]} castShadow>
          <boxGeometry args={[0.28, 1.44, 0.28]} />
          <meshStandardMaterial color={THEME.fenceWood} roughness={0.82} flatShading />
        </mesh>
        {/* High-contrast white cross-rails */}
        <mesh position={[0, 0.5, 0.08]} castShadow>
          <boxGeometry args={[3.4, 0.22, 0.14]} />
          <meshStandardMaterial color="#f8fafc" roughness={0.7} flatShading />
        </mesh>
        <mesh position={[0, 1.04, 0.08]} castShadow>
          <boxGeometry args={[3.4, 0.22, 0.14]} />
          <meshStandardMaterial color="#dc2626" roughness={0.7} flatShading />
        </mesh>
      </group>
    );
  }

  if (kind === 'tent') {
    return (
      <group scale={[scale, scale, scale]}>
        {/* Warm cream/tan A-frame explorer canvas tent */}
        <mesh position={[0, 0.92, 0]} rotation={[0, Math.PI / 4, 0]} castShadow receiveShadow>
          <cylinderGeometry args={[0.16, 1.55, 1.85, 4]} />
          <meshStandardMaterial color={THEME.tentCanvas} roughness={0.86} flatShading />
        </mesh>
        {/* Terracotta-orange accent stripe */}
        <mesh position={[0, 0.65, 0]} rotation={[0, Math.PI / 4, 0]}>
          <cylinderGeometry args={[0.85, 1.25, 0.45, 4]} />
          <meshStandardMaterial color={THEME.tentStripe} roughness={0.82} flatShading />
        </mesh>
        {/* Door flap with warm lantern glow */}
        <mesh position={[0, 0.48, 0.98]}>
          <coneGeometry args={[0.45, 0.95, 3]} />
          <meshStandardMaterial
            color="#874820"
            emissive="#ff8822"
            emissiveIntensity={0.45}
            roughness={0.9}
            flatShading
          />
        </mesh>
        {/* Ridge pennant flag */}
        <mesh position={[0, 2.02, 0]}>
          <cylinderGeometry args={[0.04, 0.04, 0.5, 5]} />
          <meshStandardMaterial color={THEME.crateWood} />
        </mesh>
        <mesh position={[0.24, 2.15, 0]}>
          <boxGeometry args={[0.48, 0.24, 0.05]} />
          <meshStandardMaterial color="#ef4444" roughness={0.5} />
        </mesh>
        {/* Glowing campfire beside the tent */}
        {hasCampfire && (
          <Campfire
            position={[campfireSide * 1.48, 0, 0.92]}
            nightFactorRef={nightFactorRef}
          />
        )}
      </group>
    );
  }

  if (kind === 'campGate') {
    return (
      <group scale={[scale, scale, scale]}>
        {/* Wide warm-wood Camp Gauntlet archway gate */}
        <mesh position={[-2.25, 1.65, 0]} castShadow>
          <boxGeometry args={[0.46, 3.3, 0.46]} />
          <meshStandardMaterial color={THEME.fenceWood} roughness={0.82} flatShading />
        </mesh>
        <mesh position={[2.25, 1.65, 0]} castShadow>
          <boxGeometry args={[0.46, 3.3, 0.46]} />
          <meshStandardMaterial color={THEME.fenceWood} roughness={0.82} flatShading />
        </mesh>
        {/* Overhead crossbar banner beam */}
        <mesh position={[0, 3.1, 0]} castShadow>
          <boxGeometry args={[5.2, 0.52, 0.42]} />
          <meshStandardMaterial color={THEME.crateWood} roughness={0.78} flatShading />
        </mesh>
        {/* High-contrast crimson & cyan bunting pennant flags signaling SMASH GAUNTLET */}
        {[-1.5, -0.75, 0, 0.75, 1.5].map((px, idx) => (
          <mesh key={px} position={[px, 2.66, 0.22]} rotation={[0, 0, Math.PI]}>
            <coneGeometry args={[0.26, 0.5, 3]} />
            <meshStandardMaterial
              color={idx % 2 === 0 ? '#ef4444' : '#38bdf8'}
              emissive={idx % 2 === 0 ? '#dc2626' : '#0284c7'}
              emissiveIntensity={0.45}
              flatShading
              toneMapped={false}
            />
          </mesh>
        ))}
        {/* Breakable wooden gate cross-planks */}
        <mesh position={[-0.95, 1.1, 0]} rotation={[0, 0, 0.08]} castShadow>
          <boxGeometry args={[1.85, 0.92, 0.22]} />
          <meshStandardMaterial color="#f8fafc" roughness={0.7} flatShading />
        </mesh>
        <mesh position={[0.95, 1.1, 0]} rotation={[0, 0, -0.08]} castShadow>
          <boxGeometry args={[1.85, 0.92, 0.22]} />
          <meshStandardMaterial color="#f8fafc" roughness={0.7} flatShading />
        </mesh>
        <mesh position={[0, 0.55, 0.14]} castShadow>
          <boxGeometry args={[4.1, 0.26, 0.16]} />
          <meshStandardMaterial color="#dc2626" roughness={0.7} flatShading />
        </mesh>
        {/* Glowing hanging cyan lanterns on both posts (emissive only — no dynamic pointLight stall!) */}
        <mesh position={[-2.25, 2.35, 0.36]}>
          <boxGeometry args={[0.32, 0.42, 0.32]} />
          <meshBasicMaterial color="#67e8f9" toneMapped={false} />
        </mesh>
        <mesh position={[2.25, 2.35, 0.36]}>
          <boxGeometry args={[0.32, 0.42, 0.32]} />
          <meshBasicMaterial color="#67e8f9" toneMapped={false} />
        </mesh>
      </group>
    );
  }

  if (kind === 'sandstone') {
    return (
      <group scale={[scale, scale, scale]}>
        {/* Bright cracked yellow sandstone block */}
        <mesh position={[0, 0.85, 0]} castShadow receiveShadow>
          <boxGeometry args={[1.65, 1.7, 1.45]} />
          <meshStandardMaterial color={THEME.sandstone} roughness={0.78} flatShading />
        </mesh>
        {/* Glowing yellow fracture seams signaling SMASHABLE */}
        <mesh position={[0, 0.92, 0.74]} rotation={[0, 0, 0.45]}>
          <boxGeometry args={[0.14, 1.55, 0.05]} />
          <meshStandardMaterial color={THEME.sandstoneCrack} roughness={0.9} />
        </mesh>
        <mesh position={[-0.25, 0.7, 0.74]} rotation={[0, 0, -0.68]}>
          <boxGeometry args={[0.12, 1.1, 0.05]} />
          <meshStandardMaterial color={THEME.sandstoneCrack} roughness={0.9} />
        </mesh>
        <mesh position={[0.35, 1.25, 0.74]} rotation={[0, 0, -0.5]}>
          <boxGeometry args={[0.1, 0.75, 0.05]} />
          <meshStandardMaterial color="#67e8f9" emissive="#22d3ee" emissiveIntensity={0.7} roughness={0.4} />
        </mesh>
        <mesh position={[0, 1.72, 0]}>
          <boxGeometry args={[1.4, 0.16, 1.22]} />
          <meshStandardMaterial color="#2dd4bf" roughness={0.7} flatShading />
        </mesh>
      </group>
    );
  }

  if (kind === 'boulder' || kind === 'boulderGiant') {
    const isGiant = kind === 'boulderGiant';
    const r = isGiant ? 1.58 : 1.12;
    const wid = world.id;
    return (
      <group scale={[scale, scale, scale]}>
        {/* Always-visible danger warning strip ahead (+Z) */}
        <HazardWarningStrip
          width={isGiant ? 2.9 : 2.2}
          zOffset={isGiant ? 1.5 : 1.05}
          tone="crimson"
          highSpeedRef={highSpeedRef}
          nightFactorRef={nightFactorRef}
        />
        {/* High-contrast glowing danger ring around base (unmissable in every world!) */}
        <mesh position={[0, 0.05, 0]} rotation={[-Math.PI / 2, 0, 0]}>
          <ringGeometry args={[r * 0.96, r * 1.18, 18]} />
          <meshBasicMaterial color="#ff2e4c" transparent opacity={0.88} toneMapped={false} />
        </mesh>

        {wid === 'snow' ? (
          /* WORLD 2 (SNOW): Deep Navy/Indigo Glacial Ice Spires (sharp dark contrast on white snow road!) */
          <group rotation={[0, innerRotY, 0]}>
            <mesh position={[0, r * 0.95, 0]} castShadow>
              <coneGeometry args={[r * 0.92, r * 1.95, 5]} />
              <meshStandardMaterial
                color="#0c4a6e"
                emissive="#1d4ed8"
                emissiveIntensity={0.45}
                roughness={0.25}
                metalness={0.25}
                flatShading
              />
            </mesh>
            <mesh position={[r * 0.45, r * 0.62, r * 0.15]} rotation={[0.15, 0.4, -0.25]} castShadow>
              <coneGeometry args={[r * 0.52, r * 1.25, 5]} />
              <meshStandardMaterial
                color="#1e3a8a"
                emissive="#0284c7"
                emissiveIntensity={0.35}
                roughness={0.25}
                flatShading
              />
            </mesh>
          </group>
        ) : wid === 'jungle' ? (
          /* WORLD 3 (JUNGLE): Dark Mahogany Carved Totem (pops sharply on light jungle stone path!) */
          <group rotation={[0, innerRotY * 0.25, 0]}>
            <mesh position={[0, r * 0.9, 0]} castShadow>
              <cylinderGeometry args={[r * 0.68, r * 0.82, r * 1.8, 7]} />
              <meshStandardMaterial color="#3b1808" roughness={0.85} flatShading />
            </mesh>
            {/* Glowing red/gold tribal eyes & deep emerald crown */}
            <mesh position={[-r * 0.24, r * 1.15, r * 0.68]}>
              <boxGeometry args={[r * 0.24, r * 0.2, 0.14]} />
              <meshBasicMaterial color="#ff2e4c" toneMapped={false} />
            </mesh>
            <mesh position={[r * 0.24, r * 1.15, r * 0.68]}>
              <boxGeometry args={[r * 0.24, r * 0.2, 0.14]} />
              <meshBasicMaterial color="#ff2e4c" toneMapped={false} />
            </mesh>
            <mesh position={[0, r * 1.82, 0]} castShadow>
              <dodecahedronGeometry args={[r * 0.62, 0]} />
              <meshStandardMaterial color="#14532d" emissive="#16a34a" emissiveIntensity={0.35} flatShading />
            </mesh>
          </group>
        ) : wid === 'volcano' ? (
          /* WORLD 4 (VOLCANO): Pitch-Black Obsidian Spikes with Blazing Magma Core (razor-sharp on light ash road!) */
          <group rotation={[0, innerRotY, 0]}>
            <mesh position={[0, r * 0.95, 0]} castShadow>
              <octahedronGeometry args={[r * 0.96, 0]} />
              <meshStandardMaterial
                color="#09090b"
                emissive="#dc2626"
                emissiveIntensity={0.35}
                roughness={0.4}
                flatShading
              />
            </mesh>
            <mesh position={[0, r * 1.05, 0]}>
              <octahedronGeometry args={[r * 0.56, 0]} />
              <meshBasicMaterial color="#ff5500" toneMapped={false} />
            </mesh>
          </group>
        ) : wid === 'neon' ? (
          /* WORLD 5 (NEON): Bright White/Magenta Cyber Laser Tower (unmissable on dark neon highway!) */
          <group>
            <mesh position={[0, r * 0.92, 0]} castShadow>
              <boxGeometry args={[r * 1.15, r * 1.85, r * 1.15]} />
              <meshStandardMaterial
                color="#f8fafc"
                emissive="#ec4899"
                emissiveIntensity={0.75}
                metalness={0.3}
                roughness={0.2}
                flatShading
                toneMapped={false}
              />
            </mesh>
            <mesh position={[0, r * 0.65, 0]} rotation={[Math.PI / 2, 0, 0]}>
              <torusGeometry args={[r * 0.85, 0.12, 6, 12]} />
              <meshBasicMaterial color="#ff2e4c" toneMapped={false} />
            </mesh>
            <mesh position={[0, r * 1.38, 0]} rotation={[Math.PI / 2, 0, 0]}>
              <torusGeometry args={[r * 0.76, 0.12, 6, 12]} />
              <meshBasicMaterial color="#22d3ee" toneMapped={false} />
            </mesh>
          </group>
        ) : (
          /* WORLD 1 (SAVANNA): Classic Granite Stones / Boulders (exclusive to Savanna!) */
          <group rotation={[0, innerRotY, 0]}>
            <mesh
              position={[0, r * 0.72, 0]}
              rotation={[0.25, 0.6, 0.12]}
              scale={[1.08, 0.88, 0.95]}
              castShadow
              receiveShadow>
              <dodecahedronGeometry args={[r, 0]} />
              <meshStandardMaterial
                color={world.boulderMain}
                emissive={world.boulderEmissive}
                emissiveIntensity={world.boulderEmissiveInt}
                roughness={0.78}
                flatShading
              />
            </mesh>
            <mesh
              position={[r * 0.42, r * 0.42, r * 0.2]}
              rotation={[0.5, 0.2, 0.4]}
              castShadow>
              <dodecahedronGeometry args={[r * 0.56, 0]} />
              <meshStandardMaterial
                color={world.boulderAccent}
                emissive={world.boulderEmissive}
                emissiveIntensity={world.boulderEmissiveInt * 1.1}
                roughness={0.82}
                flatShading
              />
            </mesh>
          </group>
        )}
      </group>
    );
  }

  if (kind === 'mud') {
    return (
      <group scale={[scale, scale, scale]}>
        {/* Always-visible danger warning strip ahead (+Z) */}
        <HazardWarningStrip
          width={3.1}
          zOffset={1.65}
          tone="crimson"
          highSpeedRef={highSpeedRef}
          nightFactorRef={nightFactorRef}
        />
        {/* Bright danger perimeter rim so pit stands out on BOTH dark & bright terrain */}
        <mesh position={[0, 0.055, 0]} scale={[1.18, 1, 0.88]} rotation={[-Math.PI / 2, 0, 0]}>
          <ringGeometry args={[1.76, 2.08, 18]} />
          <meshBasicMaterial color={world.mudRim} transparent opacity={0.9} toneMapped={false} />
        </mesh>
        {/* Raised pit rim */}
        <mesh position={[0, 0.05, 0]} scale={[1.12, 1, 0.82]} receiveShadow>
          <cylinderGeometry args={[1.92, 2.08, 0.12, 12]} />
          <meshStandardMaterial
            color={world.mudRim}
            emissive={world.mudEmissive}
            emissiveIntensity={world.mudEmissiveInt * 0.6}
            roughness={0.7}
            flatShading
          />
        </mesh>
        {/* World-adaptive hazard center (mud / abyssal ice / glowing lava / neon acid) */}
        <mesh position={[0, 0.09, 0]} scale={[1.05, 1, 0.76]}>
          <cylinderGeometry args={[1.65, 1.72, 0.08, 12]} />
          <meshStandardMaterial
            color={world.mudCenter}
            emissive={world.mudEmissive}
            emissiveIntensity={world.mudEmissiveInt}
            roughness={0.2}
            metalness={0.15}
            toneMapped={false}
          />
        </mesh>
        {/* Contrasting bubbles */}
        <mesh position={[-0.65, 0.15, 0.25]}>
          <sphereGeometry args={[0.18, 6, 5]} />
          <meshStandardMaterial color={world.mudRim} emissive={world.mudEmissive} emissiveIntensity={0.6} roughness={0.2} />
        </mesh>
        <mesh position={[0.72, 0.14, -0.3]}>
          <sphereGeometry args={[0.14, 6, 5]} />
          <meshStandardMaterial color={world.mudRim} emissive={world.mudEmissive} emissiveIntensity={0.6} roughness={0.2} />
        </mesh>
      </group>
    );
  }

  if (kind === 'barricade') {
    return (
      <group scale={[scale, scale, scale]}>
        {/* Always-visible ground warning strip ahead of spiked barricade! */}
        <HazardWarningStrip
          width={3.0}
          zOffset={0.95}
          tone="crimson"
          highSpeedRef={highSpeedRef}
          nightFactorRef={nightFactorRef}
        />
        {/* World-adaptive high-contrast barricade posts */}
        <mesh position={[-1.25, 0.65, 0]} castShadow>
          <boxGeometry args={[0.32, 1.32, 0.36]} />
          <meshStandardMaterial color={world.barricadeFrame} roughness={0.7} flatShading />
        </mesh>
        <mesh position={[1.25, 0.65, 0]} castShadow>
          <boxGeometry args={[0.32, 1.32, 0.36]} />
          <meshStandardMaterial color={world.barricadeFrame} roughness={0.7} flatShading />
        </mesh>
        {/* High-contrast alternating danger crossbars */}
        <mesh position={[0, 0.52, 0]} castShadow>
          <boxGeometry args={[3.04, 0.34, 0.28]} />
          <meshStandardMaterial color={world.barricadeFrame} roughness={0.65} flatShading />
        </mesh>
        <mesh position={[0, 0.94, 0]} castShadow>
          <boxGeometry args={[3.04, 0.28, 0.28]} />
          <meshStandardMaterial
            color={world.barricadeStripe}
            emissive={world.barricadeStripe === '#f8fafc' ? '#94a3b8' : '#b91c1c'}
            emissiveIntensity={0.35}
            roughness={0.55}
            flatShading
          />
        </mesh>
        {/* Bright glowing crimson danger spikes (unmissable in every world!) */}
        {[-1.05, -0.52, 0, 0.52, 1.05].map((sx) => (
          <group key={sx} position={[sx, 1.1, 0]}>
            <mesh position={[0, 0.28, 0]} castShadow>
              <coneGeometry args={[0.14, 0.64, 4]} />
              <meshStandardMaterial color="#e2e8f0" roughness={0.3} metalness={0.5} flatShading />
            </mesh>
            <mesh position={[0, 0.5, 0]}>
              <coneGeometry args={[0.1, 0.32, 4]} />
              <meshStandardMaterial
                color={world.barricadeSpike}
                emissive="#ff1e42"
                emissiveIntensity={1.25}
                roughness={0.3}
                flatShading
                toneMapped={false}
              />
            </mesh>
          </group>
        ))}
        {/* Forward glowing warning spikes facing approaching rhino (+Z) */}
        {[-0.85, 0, 0.85].map((sx) => (
          <mesh
            key={`f-${sx}`}
            position={[sx, 0.55, 0.45]}
            rotation={[Math.PI / 2, 0, 0]}
            castShadow>
            <coneGeometry args={[0.12, 0.68, 4]} />
            <meshStandardMaterial
              color={world.barricadeSpike}
              emissive="#ff1e42"
              emissiveIntensity={1.1}
              roughness={0.3}
              flatShading
              toneMapped={false}
            />
          </mesh>
        ))}
      </group>
    );
  }

  if (kind === 'ramp') {
    return (
      <group scale={[scale, scale, scale]}>
        {/* Angled wooden ramp wedge facing +Z (rhino runs up from +Z toward -Z!) */}
        <mesh
          position={[0, 0.46, 0]}
          rotation={[0.32, 0, 0]}
          castShadow
          receiveShadow>
          <boxGeometry args={[2.55, 0.22, 3.3]} />
          <meshStandardMaterial color={THEME.rampWood} roughness={0.72} flatShading />
        </mesh>
        {/* Solid support struts under the tall (-Z) lip */}
        <mesh position={[-1.08, 0.42, -1.25]} castShadow>
          <boxGeometry args={[0.24, 0.86, 0.34]} />
          <meshStandardMaterial color="#1e3a8a" roughness={0.84} flatShading />
        </mesh>
        <mesh position={[1.08, 0.42, -1.25]} castShadow>
          <boxGeometry args={[0.24, 0.86, 0.34]} />
          <meshStandardMaterial color="#1e3a8a" roughness={0.84} flatShading />
        </mesh>
        {/* High-contrast glowing lime/cyan chevron stripes guiding the eye */}
        <mesh position={[0, 0.6, 0.6]} rotation={[-Math.PI / 2 + 0.32, 0, 0]}>
          <planeGeometry args={[1.9, 0.36]} />
          <meshStandardMaterial
            color={THEME.rampArrow}
            emissive="#22c55e"
            emissiveIntensity={0.85}
            toneMapped={false}
          />
        </mesh>
        <mesh position={[0, 0.88, -0.25]} rotation={[-Math.PI / 2 + 0.32, 0, 0]}>
          <planeGeometry args={[1.9, 0.36]} />
          <meshStandardMaterial
            color={THEME.rampArrow}
            emissive="#22c55e"
            emissiveIntensity={1.0}
            toneMapped={false}
          />
        </mesh>
        <mesh position={[0, 1.15, -1.05]} rotation={[-Math.PI / 2 + 0.32, 0, 0]}>
          <planeGeometry args={[1.9, 0.32]} />
          <meshStandardMaterial
            color="#67e8f9"
            emissive="#22d3ee"
            emissiveIntensity={1.25}
            toneMapped={false}
          />
        </mesh>
      </group>
    );
  }

  if (kind === 'trampoline') {
    return (
      <group scale={[scale, scale, scale]}>
        {/* Metallic spring base */}
        <mesh position={[0, 0.18, 0]}>
          <cylinderGeometry args={[1.38, 1.52, 0.32, 12]} />
          <meshStandardMaterial color="#1e293b" metalness={0.5} roughness={0.4} flatShading />
        </mesh>
        {/* Glowing cyan outer rim */}
        <mesh position={[0, 0.36, 0]} rotation={[Math.PI / 2, 0, 0]}>
          <torusGeometry args={[1.38, 0.14, 6, 16]} />
          <meshBasicMaterial color="#22d3ee" toneMapped={false} />
        </mesh>
        {/* Bouncy crimson center pad */}
        <mesh position={[0, 0.38, 0]}>
          <cylinderGeometry args={[1.22, 1.22, 0.12, 12]} />
          <meshStandardMaterial color="#ef4444" emissive="#dc2626" emissiveIntensity={0.6} flatShading />
        </mesh>
        {/* Crisp white upward chevron star */}
        <mesh position={[0, 0.46, 0]} rotation={[-Math.PI / 2, 0, 0]}>
          <ringGeometry args={[0.35, 0.72, 6]} />
          <meshBasicMaterial color="#ffffff" toneMapped={false} />
        </mesh>
      </group>
    );
  }

  if (kind === 'jeep') {
    // Moving Safari Jeep hazard (smashable in Stampede Mode for +1,000 pts + 10 fruits!)
    return (
      <group scale={[scale, scale, scale]}>
        <HazardWarningStrip
          width={3.1}
          zOffset={1.6}
          tone="crimson"
          highSpeedRef={highSpeedRef}
          nightFactorRef={nightFactorRef}
        />
        <mesh position={[0, 0.05, 0]} rotation={[-Math.PI / 2, 0, 0]}>
          <ringGeometry args={[1.65, 1.92, 18]} />
          <meshBasicMaterial color="#ff2e4c" transparent opacity={0.85} toneMapped={false} />
        </mesh>
        <mesh position={[0, 0.72, 0]} castShadow>
          <boxGeometry args={[2.15, 0.78, 3.0]} />
          <meshStandardMaterial color="#dc2626" roughness={0.5} flatShading />
        </mesh>
        <mesh position={[0, 1.48, -0.18]} castShadow>
          <boxGeometry args={[1.86, 0.16, 1.72]} />
          <meshStandardMaterial color="#f8fafc" roughness={0.6} flatShading />
        </mesh>
        {[-0.86, 0.86].map((px) => (
          <React.Fragment key={px}>
            <mesh position={[px, 1.22, 0.56]}>
              <boxGeometry args={[0.12, 0.62, 0.12]} />
              <meshStandardMaterial color="#1e293b" />
            </mesh>
            <mesh position={[px, 1.22, -0.92]}>
              <boxGeometry args={[0.12, 0.62, 0.12]} />
              <meshStandardMaterial color="#1e293b" />
            </mesh>
          </React.Fragment>
        ))}
        <mesh position={[0, 1.22, 0.62]} rotation={[0.18, 0, 0]}>
          <boxGeometry args={[1.7, 0.52, 0.08]} />
          <meshStandardMaterial color="#7dd3fc" roughness={0.2} metalness={0.4} />
        </mesh>
        <mesh position={[-0.68, 0.76, 1.52]}>
          <boxGeometry args={[0.36, 0.24, 0.08]} />
          <meshBasicMaterial color="#fef08a" toneMapped={false} />
        </mesh>
        <mesh position={[0.68, 0.76, 1.52]}>
          <boxGeometry args={[0.36, 0.24, 0.08]} />
          <meshBasicMaterial color="#fef08a" toneMapped={false} />
        </mesh>
        {[-1.1, 1.1].map((wx) =>
          [-0.95, 0.95].map((wz) => (
            <mesh key={`${wx}_${wz}`} position={[wx, 0.42, wz]} rotation={[0, 0, Math.PI / 2]}>
              <cylinderGeometry args={[0.42, 0.42, 0.34, 8]} />
              <meshStandardMaterial color="#18181b" roughness={0.9} flatShading />
            </mesh>
          )),
        )}
      </group>
    );
  }

  if (kind === 'rollingBoulder') {
    const wid = world.id;
    return (
      <group scale={[scale, scale, scale]}>
        <mesh position={[0, 0.05, 0]} rotation={[-Math.PI / 2, 0, 0]}>
          <ringGeometry args={[1.05, 1.28, 16]} />
          <meshBasicMaterial color="#ff2e4c" transparent opacity={0.9} toneMapped={false} />
        </mesh>
        {wid === 'snow' ? (
          /* World 2 (Snow): Deep Navy Glacial Rolling Ice-Ball (pops on white snow!) */
          <mesh ref={rollingRef} position={[0, 1.05, 0]} castShadow>
            <icosahedronGeometry args={[1.08, 1]} />
            <meshStandardMaterial
              color="#0c4a6e"
              emissive="#1d4ed8"
              emissiveIntensity={0.55}
              roughness={0.35}
              flatShading
            />
          </mesh>
        ) : wid === 'jungle' ? (
          /* World 3 (Jungle): Dark Mahogany Rolling Log (pops on light jungle path!) */
          <mesh ref={rollingRef} position={[0, 0.9, 0]} rotation={[0, 0, Math.PI / 2]} castShadow>
            <cylinderGeometry args={[0.78, 0.78, 2.35, 8]} />
            <meshStandardMaterial
              color="#3b1808"
              emissive="#dc2626"
              emissiveIntensity={0.25}
              roughness={0.85}
              flatShading
            />
          </mesh>
        ) : wid === 'volcano' ? (
          /* World 4 (Volcano): Pitch-Black & Blazing Red Rolling Magma Ball! */
          <mesh ref={rollingRef} position={[0, 1.05, 0]} castShadow>
            <dodecahedronGeometry args={[1.06, 0]} />
            <meshStandardMaterial
              color="#09090b"
              emissive="#ff4500"
              emissiveIntensity={1.25}
              roughness={0.5}
              flatShading
              toneMapped={false}
            />
          </mesh>
        ) : wid === 'neon' ? (
          /* World 5 (Neon): Bright White-Red Cyber Energy Drone Orb! */
          <mesh ref={rollingRef} position={[0, 1.05, 0]} castShadow>
            <octahedronGeometry args={[1.08, 0]} />
            <meshStandardMaterial
              color="#f8fafc"
              emissive="#ff2e4c"
              emissiveIntensity={1.55}
              metalness={0.3}
              roughness={0.15}
              flatShading
              toneMapped={false}
            />
          </mesh>
        ) : (
          <mesh ref={rollingRef} position={[0, 1.05, 0]} castShadow>
            <dodecahedronGeometry args={[1.05, 0]} />
            <meshStandardMaterial
              color={world.boulderMain}
              emissive="#ff2e4c"
              emissiveIntensity={0.55}
              roughness={0.65}
              flatShading
            />
          </mesh>
        )}
      </group>
    );
  }

  if (kind === 'worldPortal') {
    // Glowing swirling 3D World Portal archway (Option B live world transition!)
    return (
      <group>
        {/* Glowing ground energy strip */}
        <mesh position={[0, 0.05, 0]} rotation={[-Math.PI / 2, 0, 0]}>
          <planeGeometry args={[11.2, 1.8]} />
          <meshBasicMaterial color="#22d3ee" transparent opacity={0.75} toneMapped={false} />
        </mesh>
        {/* Left & Right glowing portal pillars */}
        <mesh position={[-5.4, 3.0, 0]}>
          <boxGeometry args={[0.85, 6.0, 0.85]} />
          <meshStandardMaterial color="#0ea5e9" emissive="#22d3ee" emissiveIntensity={1.5} toneMapped={false} />
        </mesh>
        <mesh position={[5.4, 3.0, 0]}>
          <boxGeometry args={[0.85, 6.0, 0.85]} />
          <meshStandardMaterial color="#0ea5e9" emissive="#22d3ee" emissiveIntensity={1.5} toneMapped={false} />
        </mesh>
        {/* Top glowing portal beam */}
        <mesh position={[0, 5.9, 0]}>
          <boxGeometry args={[11.6, 0.85, 0.85]} />
          <meshStandardMaterial color="#a855f7" emissive="#e879f9" emissiveIntensity={1.5} toneMapped={false} />
        </mesh>
        {/* Swirling center vortex ring */}
        <mesh position={[0, 2.9, 0]}>
          <torusGeometry args={[2.55, 0.24, 8, 20]} />
          <meshBasicMaterial color="#f0abfc" toneMapped={false} />
        </mesh>
        <mesh position={[0, 2.9, 0]}>
          <torusGeometry args={[1.65, 0.16, 6, 16]} />
          <meshBasicMaterial color="#67e8f9" toneMapped={false} />
        </mesh>
        {/* Translucent portal shimmer curtain */}
        <mesh position={[0, 2.9, 0]}>
          <planeGeometry args={[10.0, 5.4]} />
          <meshBasicMaterial color="#38bdf8" transparent opacity={0.22} side={THREE.DoubleSide} toneMapped={false} />
        </mesh>
      </group>
    );
  }

  if (kind === 'finishLine') {
    return (
      <group>
        {Array.from({length: 10}).map((_, i) => (
          <React.Fragment key={i}>
            <mesh position={[-5.2 + i * 1.15, 0.04, -0.5]} rotation={[-Math.PI / 2, 0, 0]}>
              <planeGeometry args={[1.15, 1.0]} />
              <meshBasicMaterial color={i % 2 === 0 ? '#ffffff' : '#0f172a'} />
            </mesh>
            <mesh position={[-5.2 + i * 1.15, 0.04, 0.5]} rotation={[-Math.PI / 2, 0, 0]}>
              <planeGeometry args={[1.15, 1.0]} />
              <meshBasicMaterial color={i % 2 === 1 ? '#ffffff' : '#0f172a'} />
            </mesh>
          </React.Fragment>
        ))}
        <mesh position={[-5.6, 2.8, 0]}>
          <boxGeometry args={[0.7, 5.6, 0.7]} />
          <meshStandardMaterial color="#f59e0b" emissive="#fbbf24" emissiveIntensity={0.6} toneMapped={false} />
        </mesh>
        <mesh position={[5.6, 2.8, 0]}>
          <boxGeometry args={[0.7, 5.6, 0.7]} />
          <meshStandardMaterial color="#f59e0b" emissive="#fbbf24" emissiveIntensity={0.6} toneMapped={false} />
        </mesh>
        {Array.from({length: 10}).map((_, i) => (
          <mesh key={`top-${i}`} position={[-5.05 + i * 1.12, 5.2, 0]}>
            <boxGeometry args={[1.12, 0.95, 0.45]} />
            <meshBasicMaterial color={i % 2 === 0 ? '#ffffff' : '#0f172a'} toneMapped={false} />
          </mesh>
        ))}
      </group>
    );
  }

  if (kind === 'explorer') {
    // High-contrast Safari Explorer (forest green vest, crisp white sleeves, navy pants, teal hat + red band!)
    return (
      <group scale={[scale * 1.18, scale * 1.18, scale * 1.18]}>
        {/* Dark navy legs + boots */}
        <mesh ref={expLeftLeg} position={[-0.17, 0.36, 0]} castShadow>
          <boxGeometry args={[0.2, 0.68, 0.22]} />
          <meshStandardMaterial color="#1e3a8a" roughness={0.8} flatShading />
        </mesh>
        <mesh ref={expRightLeg} position={[0.17, 0.36, 0]} castShadow>
          <boxGeometry args={[0.2, 0.68, 0.22]} />
          <meshStandardMaterial color="#1e3a8a" roughness={0.8} flatShading />
        </mesh>
        {/* Forest green explorer torso / vest */}
        <mesh position={[0, 1.02, 0]} castShadow>
          <boxGeometry args={[0.64, 0.74, 0.38]} />
          <meshStandardMaterial color="#15803d" roughness={0.75} flatShading />
        </mesh>
        {/* Bright red bandana around neck */}
        <mesh position={[0, 1.38, 0.04]}>
          <boxGeometry args={[0.44, 0.13, 0.34]} />
          <meshStandardMaterial color="#ef4444" roughness={0.6} flatShading />
        </mesh>
        {/* Camera hanging on chest */}
        <mesh position={[0, 1.06, 0.23]}>
          <boxGeometry args={[0.26, 0.18, 0.12]} />
          <meshStandardMaterial color="#111827" roughness={0.35} />
        </mesh>
        <mesh position={[0, 1.06, 0.3]} rotation={[Math.PI / 2, 0, 0]}>
          <cylinderGeometry args={[0.06, 0.06, 0.08, 8]} />
          <meshStandardMaterial color="#e2e8f0" metalness={0.75} roughness={0.2} />
        </mesh>
        {/* Vibrant cobalt-blue explorer backpack */}
        <mesh position={[0, 1.04, -0.27]} castShadow>
          <boxGeometry args={[0.5, 0.56, 0.24]} />
          <meshStandardMaterial color="#0284c7" roughness={0.75} flatShading />
        </mesh>
        {/* Crisp white waving arms (high contrast on savanna & dark worlds!) */}
        <mesh ref={expLeftArm} position={[-0.41, 1.24, 0]} castShadow>
          <boxGeometry args={[0.19, 0.58, 0.19]} />
          <meshStandardMaterial color="#f8fafc" roughness={0.75} flatShading />
        </mesh>
        <mesh ref={expRightArm} position={[0.41, 1.24, 0]} castShadow>
          <boxGeometry args={[0.19, 0.58, 0.19]} />
          <meshStandardMaterial color="#f8fafc" roughness={0.75} flatShading />
        </mesh>
        {/* Head */}
        <mesh position={[0, 1.64, 0]} castShadow>
          <boxGeometry args={[0.46, 0.44, 0.44]} />
          <meshStandardMaterial color="#f1b58d" roughness={0.75} flatShading />
        </mesh>
        {/* Safari sunglasses */}
        <mesh position={[0, 1.66, 0.23]}>
          <boxGeometry args={[0.38, 0.12, 0.05]} />
          <meshStandardMaterial color="#0f172a" roughness={0.2} metalness={0.5} />
        </mesh>
        {/* High-contrast deep-teal safari helmet + bright red ribbon */}
        <mesh position={[0, 1.9, 0]} castShadow>
          <cylinderGeometry args={[0.46, 0.5, 0.09, 8]} />
          <meshStandardMaterial color="#0f766e" roughness={0.75} flatShading />
        </mesh>
        <mesh position={[0, 2.02, 0]} castShadow>
          <cylinderGeometry args={[0.25, 0.35, 0.24, 8]} />
          <meshStandardMaterial color="#115e59" roughness={0.75} flatShading />
        </mesh>
        {/* Bright crimson hat band */}
        <mesh position={[0, 1.95, 0]}>
          <cylinderGeometry args={[0.355, 0.355, 0.07, 8]} />
          <meshStandardMaterial color="#ef4444" roughness={0.6} />
        </mesh>
        {/* Glowing neon-lime ring under feet (zero yellow/cream camouflage!) */}
        <mesh position={[0, 0.04, 0]} rotation={[-Math.PI / 2, 0, 0]}>
          <ringGeometry args={[0.56, 0.76, 16]} />
          <meshBasicMaterial color="#4ade80" transparent opacity={0.8} toneMapped={false} />
        </mesh>
      </group>
    );
  }

  if (kind === 'heartPickup') {
    // Glowing ruby healing heart pickup (+1 heart)
    return (
      <group>
        <group ref={fruitRef} position={[0, 1.25, 0]}>
          {/* Left lobe */}
          <mesh position={[-0.24, 0.2, 0]} castShadow>
            <dodecahedronGeometry args={[0.36, 0]} />
            <meshStandardMaterial
              color="#ef4444"
              emissive="#ff2a55"
              emissiveIntensity={1.5}
              roughness={0.22}
              metalness={0.2}
              flatShading
              toneMapped={false}
            />
          </mesh>
          {/* Right lobe */}
          <mesh position={[0.24, 0.2, 0]} castShadow>
            <dodecahedronGeometry args={[0.36, 0]} />
            <meshStandardMaterial
              color="#ef4444"
              emissive="#ff2a55"
              emissiveIntensity={1.5}
              roughness={0.22}
              metalness={0.2}
              flatShading
              toneMapped={false}
            />
          </mesh>
          {/* Bottom pointed tip */}
          <mesh position={[0, -0.18, 0]} rotation={[0, 0, Math.PI]} castShadow>
            <coneGeometry args={[0.52, 0.68, 6]} />
            <meshStandardMaterial
              color="#dc2626"
              emissive="#ff2a55"
              emissiveIntensity={1.4}
              roughness={0.25}
              flatShading
              toneMapped={false}
            />
          </mesh>
          {/* Pulsing pink aura ring */}
          <mesh ref={ringRef} rotation={[Math.PI / 2, 0, 0]}>
            <torusGeometry args={[0.88, 0.065, 6, 16]} />
            <meshBasicMaterial color="#fda4af" toneMapped={false} />
          </mesh>
        </group>
      </group>
    );
  }

  if (kind === 'magnetPickup') {
    // Glowing electric-cyan horseshoe fruit magnet pickup (8s)
    return (
      <group>
        <group ref={fruitRef} position={[0, 1.25, 0]}>
          {/* Curved U arch */}
          <mesh position={[0, 0.12, 0]} rotation={[0, 0, 0]} castShadow>
            <torusGeometry args={[0.42, 0.16, 6, 12, Math.PI]} />
            <meshStandardMaterial
              color="#06b6d4"
              emissive="#22d3ee"
              emissiveIntensity={1.5}
              roughness={0.25}
              metalness={0.4}
              flatShading
              toneMapped={false}
            />
          </mesh>
          {/* Left pole */}
          <mesh position={[-0.42, -0.16, 0]} castShadow>
            <boxGeometry args={[0.26, 0.44, 0.26]} />
            <meshStandardMaterial
              color="#0891b2"
              emissive="#06b6d4"
              emissiveIntensity={1.2}
              flatShading
              toneMapped={false}
            />
          </mesh>
          {/* Right pole */}
          <mesh position={[0.42, -0.16, 0]} castShadow>
            <boxGeometry args={[0.26, 0.44, 0.26]} />
            <meshStandardMaterial
              color="#0891b2"
              emissive="#06b6d4"
              emissiveIntensity={1.2}
              flatShading
              toneMapped={false}
            />
          </mesh>
          {/* Bright magnetic tips */}
          <mesh position={[-0.42, -0.42, 0]}>
            <boxGeometry args={[0.28, 0.16, 0.28]} />
            <meshStandardMaterial color="#f8fafc" emissive="#e0f2fe" emissiveIntensity={1.3} toneMapped={false} />
          </mesh>
          <mesh position={[0.42, -0.42, 0]}>
            <boxGeometry args={[0.28, 0.16, 0.28]} />
            <meshStandardMaterial color="#f8fafc" emissive="#e0f2fe" emissiveIntensity={1.3} toneMapped={false} />
          </mesh>
          {/* Pulsing cyan field ring */}
          <mesh ref={ringRef} rotation={[Math.PI / 2, 0, 0]}>
            <torusGeometry args={[0.9, 0.065, 6, 16]} />
            <meshBasicMaterial color="#67e8f9" toneMapped={false} />
          </mesh>
        </group>
      </group>
    );
  }

  // kind === 'fruit': 5 high-contrast 3D fruit varieties!
  if (fruitKind === 'watermelon') {
    return (
      <group>
        <group ref={fruitRef} position={[0, 1.25, 0]}>
          {/* Dark green outer rind */}
          <mesh castShadow rotation={[0, 0, Math.PI / 2]}>
            <cylinderGeometry args={[0.68, 0.68, 0.42, 10, 1, false, 0, Math.PI]} />
            <meshStandardMaterial color="#15803d" emissive="#166534" emissiveIntensity={0.6} flatShading />
          </mesh>
          {/* Bright juicy red watermelon flesh */}
          <mesh position={[0, 0.04, 0]} rotation={[0, 0, Math.PI / 2]}>
            <cylinderGeometry args={[0.56, 0.56, 0.46, 10, 1, false, 0, Math.PI]} />
            <meshStandardMaterial color="#ef4444" emissive="#dc2626" emissiveIntensity={1.1} flatShading toneMapped={false} />
          </mesh>
          {/* Dark seeds */}
          {[-0.22, 0, 0.22].map((sx) => (
            <mesh key={sx} position={[0, 0.24, sx]}>
              <boxGeometry args={[0.5, 0.08, 0.08]} />
              <meshBasicMaterial color="#0f172a" />
            </mesh>
          ))}
          <mesh ref={ringRef} rotation={[Math.PI / 2, 0, 0]}>
            <torusGeometry args={[0.92, 0.075, 6, 16]} />
            <meshBasicMaterial color="#4ade80" toneMapped={false} />
          </mesh>
        </group>
      </group>
    );
  }

  if (fruitKind === 'banana') {
    return (
      <group>
        <group ref={fruitRef} position={[0, 1.25, 0]}>
          {/* Vibrant neon-gold banana arc with high-contrast dark brown ends */}
          <mesh rotation={[0, 0, -0.45]} castShadow>
            <torusGeometry args={[0.52, 0.19, 6, 12, Math.PI * 1.15]} />
            <meshStandardMaterial
              color="#facc15"
              emissive="#f59e0b"
              emissiveIntensity={1.25}
              roughness={0.28}
              flatShading
              toneMapped={false}
            />
          </mesh>
          <mesh position={[0.42, 0.34, 0]}>
            <boxGeometry args={[0.18, 0.18, 0.18]} />
            <meshStandardMaterial color="#451a03" />
          </mesh>
          <mesh position={[-0.44, -0.22, 0]}>
            <boxGeometry args={[0.16, 0.16, 0.16]} />
            <meshStandardMaterial color="#451a03" />
          </mesh>
          <mesh ref={ringRef} rotation={[Math.PI / 2, 0, 0]}>
            <torusGeometry args={[0.9, 0.075, 6, 16]} />
            <meshBasicMaterial color="#38bdf8" toneMapped={false} />
          </mesh>
        </group>
      </group>
    );
  }

  if (fruitKind === 'pineapple') {
    return (
      <group>
        <group ref={fruitRef} position={[0, 1.25, 0]}>
          {/* Bright tropical orange-gold pineapple body */}
          <mesh castShadow>
            <dodecahedronGeometry args={[0.58, 0]} />
            <meshStandardMaterial
              color="#f97316"
              emissive="#ea580c"
              emissiveIntensity={1.25}
              roughness={0.35}
              flatShading
              toneMapped={false}
            />
          </mesh>
          {/* Tall spiky neon-green pineapple crown */}
          {[0, 0.5, -0.5].map((rz, idx) => (
            <mesh key={idx} position={[rz * 0.25, 0.72, 0]} rotation={[0, idx * 0.9, rz]}>
              <coneGeometry args={[0.16, 0.62, 4]} />
              <meshStandardMaterial color="#22c55e" emissive="#16a34a" emissiveIntensity={0.8} flatShading toneMapped={false} />
            </mesh>
          ))}
          <mesh ref={ringRef} rotation={[Math.PI / 2, 0, 0]}>
            <torusGeometry args={[0.96, 0.08, 6, 16]} />
            <meshBasicMaterial color="#fb923c" toneMapped={false} />
          </mesh>
        </group>
      </group>
    );
  }

  if (fruitKind === 'rainbow') {
    return (
      <group>
        <group ref={fruitRef} position={[0, 1.32, 0]}>
          <mesh castShadow>
            <octahedronGeometry args={[0.76, 0]} />
            <meshStandardMaterial
              ref={rainbowMatRef}
              color="#22d3ee"
              emissive="#e879f9"
              emissiveIntensity={1.8}
              roughness={0.15}
              metalness={0.45}
              flatShading
              toneMapped={false}
            />
          </mesh>
          <mesh ref={ringRef} rotation={[Math.PI / 2, 0, 0]}>
            <torusGeometry args={[1.05, 0.09, 6, 18]} />
            <meshBasicMaterial color="#fde047" toneMapped={false} />
          </mesh>
          <mesh rotation={[0, Math.PI / 4, Math.PI / 2]}>
            <torusGeometry args={[0.95, 0.06, 6, 16]} />
            <meshBasicMaterial color="#38bdf8" toneMapped={false} />
          </mesh>
        </group>
      </group>
    );
  }

  // fruitKind === 'berry': high-contrast glowing magenta-berry savanna fruit!
  return (
    <group>
      <group ref={fruitRef} position={[0, 1.25, 0]}>
        <mesh castShadow>
          <octahedronGeometry args={[0.62, 1]} />
          <meshStandardMaterial
            color={THEME.fruitGold}
            emissive="#c026d3"
            emissiveIntensity={1.55}
            roughness={0.22}
            metalness={0.3}
            flatShading
            toneMapped={false}
          />
        </mesh>
        {/* Bright lime leaf crown */}
        <mesh position={[0, 0.58, 0]} rotation={[0.25, 0.4, 0.4]}>
          <boxGeometry args={[0.44, 0.14, 0.18]} />
          <meshStandardMaterial color={THEME.fruitLeaf} roughness={0.55} flatShading />
        </mesh>
        <mesh position={[0.14, 0.56, 0.08]} rotation={[-0.25, 1.2, -0.4]}>
          <boxGeometry args={[0.38, 0.12, 0.16]} />
          <meshStandardMaterial color="#86efac" roughness={0.55} flatShading />
        </mesh>
        {/* Pulsing lilac-magenta aura ring (pops cleanly against sand AND snow!) */}
        <mesh ref={ringRef} rotation={[Math.PI / 2, 0, 0]}>
          <torusGeometry args={[0.86, 0.07, 6, 16]} />
          <meshBasicMaterial color="#f0abfc" toneMapped={false} />
        </mesh>
      </group>
    </group>
  );
});

/** Cute ultra-lightweight 3D floating companion buddy that orbits beside the player and widens fruit pickup! */
export function MiniCompanionPet({
  playerPosRef,
}: {
  playerPosRef: React.MutableRefObject<{rhinoX: number; rhinoY: number}>;
}) {
  const groupRef = useRef<THREE.Group>(null);
  const wingL = useRef<THREE.Mesh>(null);
  const wingR = useRef<THREE.Mesh>(null);

  useFrame(({clock}) => {
    const t = clock.getElapsedTime();
    if (groupRef.current) {
      const targetX = playerPosRef.current.rhinoX + 1.58 + Math.sin(t * 2.4) * 0.22;
      const targetY = playerPosRef.current.rhinoY + 1.95 + Math.sin(t * 5.2) * 0.24;
      groupRef.current.position.x += (targetX - groupRef.current.position.x) * 0.16;
      groupRef.current.position.y += (targetY - groupRef.current.position.y) * 0.16;
      groupRef.current.position.z = -0.35 + Math.cos(t * 2.4) * 0.2;
      groupRef.current.rotation.y = Math.sin(t * 2) * 0.2;
    }
    const flap = Math.sin(t * 18) * 0.65;
    if (wingL.current) wingL.current.rotation.z = flap;
    if (wingR.current) wingR.current.rotation.z = -flap;
  });

  return (
    <group ref={groupRef} position={[1.6, 2.0, -0.35]}>
      {/* Little bright cyan-gold bird body */}
      <mesh>
        <boxGeometry args={[0.38, 0.34, 0.44]} />
        <meshStandardMaterial color="#38bdf8" emissive="#0284c7" emissiveIntensity={0.45} flatShading />
      </mesh>
      {/* Cute orange beak facing -Z */}
      <mesh position={[0, 0.02, -0.28]} rotation={[-Math.PI / 2, 0, 0]}>
        <coneGeometry args={[0.1, 0.22, 4]} />
        <meshStandardMaterial color="#fb923c" flatShading />
      </mesh>
      {/* Flapping wings */}
      <mesh ref={wingL} position={[-0.26, 0.06, 0]}>
        <boxGeometry args={[0.26, 0.07, 0.24]} />
        <meshStandardMaterial color="#fde047" flatShading />
      </mesh>
      <mesh ref={wingR} position={[0.26, 0.06, 0]}>
        <boxGeometry args={[0.26, 0.07, 0.24]} />
        <meshStandardMaterial color="#fde047" flatShading />
      </mesh>
    </group>
  );
}

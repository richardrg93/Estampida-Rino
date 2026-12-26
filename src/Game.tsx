import {Canvas, useFrame, useThree} from '@react-three/fiber';
import {Bloom, EffectComposer} from '@react-three/postprocessing';
import type {MutableRefObject} from 'react';
import React, {
  Component,
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import * as THREE from 'three';
import {
  AcaciaTree,
  MiniCompanionPet,
  ObstacleMesh,
  RedCliff,
  RhinoModel,
  createDirtTexture,
  createDynamicSkyMaterial,
  createSavannaGrassTexture,
  createSeededRng,
  type RhinoAnimRefs,
} from './components/SavannaModels';
import {HeroSprite25D} from './components/Sprite25D';
import {getConfig, THEME} from './constants';
import {type InputSnapshot, useInput} from './input';
import {approach, shapeAxis, type TouchState} from './TouchControls';
import type {
  DayPhase,
  FloatingPopup,
  FruitVariant,
  ObstacleKind,
  RunnerHudSnapshot,
  RunnerObstacle,
} from './types';
import {gameAudio, type GameState, usePageVisibility} from './utils/helper';
import {haptics} from './utils/haptics';
import type {MissionMetric} from './utils/missions';
import type {RivalTelemetry} from './utils/multiplayer';
import {
  ARCADE_STAGES,
  getAnimalById,
  getSkinById,
  isPupVehicle,
  type AnimalId,
  type ArcadeBotDef,
  type ArcadeStageDef,
  type RhinoSkinDef,
  type RhinoSkinId,
  type RivalPowerDef,
  type WorldThemeDef,
  type WorldThemeId,
} from './utils/shop';

declare interface PlaygroundWindow extends Window {
  __PLAYGROUND_RENDER_ON_CAPTURE__?: boolean;
  __PLAYGROUND_WRAP_WEBGL_RENDERER__?: unknown;
}

const INITIAL_CAMERA = {
  fov: getConfig('fov'),
  near: 0.2,
  far: 240,
  position: [
    getConfig('cameraX'),
    getConfig('cameraY'),
    getConfig('cameraZ'),
  ] as [number, number, number],
};

const CHUNK_LEN = 28;
const CHUNK_COUNT = 7;
const TOTAL_ROAD_LEN = CHUNK_LEN * CHUNK_COUNT;
const DEBRIS_MAX = 190;
const DUST_MAX = 140;
const SPEEDLINE_MAX = 52;
const MOTE_MAX = 60;
const STAR_COUNT = 120;
const LANE_X = [-3.6, 0, 3.6] as const;

// Pre-allocated scratch objects (zero allocations in useFrame)
const _camDesired = new THREE.Vector3();
const _camLook = new THREE.Vector3();
const _sunFocus = new THREE.Vector3();
const _popupProj = new THREE.Vector3();
const _dummy = new THREE.Object3D();
const _color = new THREE.Color();

// Pre-allocated day / sunset / twilight palettes (loops cleanly every 1500m)
const PALETTE = {
  day: {
    skyTop: new THREE.Color('#4d9ee0'),
    skyMid: new THREE.Color('#8ec3ea'),
    skyHorizon: new THREE.Color('#f5cb86'),
    fog: new THREE.Color('#f3c681'),
    ambient: new THREE.Color('#ffebd0'),
    ambientInt: 1.55,
    sun: new THREE.Color('#fff3cf'),
    sunInt: 3.4,
    sunPos: new THREE.Vector3(14, 28, 12),
    hemiSky: new THREE.Color('#ffe4b5'),
    hemiGround: new THREE.Color('#b66c3c'),
    hemiInt: 1.2,
    disc: new THREE.Color('#fff3ba'),
    halo: new THREE.Color('#ffd27a'),
    discY: 28,
    mote: new THREE.Color('#fff1be'),
  },
  sunset: {
    skyTop: new THREE.Color('#3b2c68'),
    skyMid: new THREE.Color('#d95b43'),
    skyHorizon: new THREE.Color('#ffaa55'),
    fog: new THREE.Color('#e07b4f'),
    ambient: new THREE.Color('#ffc491'),
    ambientInt: 1.38,
    sun: new THREE.Color('#ff9648'),
    sunInt: 3.15,
    sunPos: new THREE.Vector3(-12, 13, -18),
    hemiSky: new THREE.Color('#ff9c6e'),
    hemiGround: new THREE.Color('#70362a'),
    hemiInt: 1.12,
    disc: new THREE.Color('#ffb85c'),
    halo: new THREE.Color('#ff6e30'),
    discY: 16,
    mote: new THREE.Color('#ffcf86'),
  },
  twilight: {
    skyTop: new THREE.Color('#131b42'),
    skyMid: new THREE.Color('#273573'),
    skyHorizon: new THREE.Color('#5a4685'),
    fog: new THREE.Color('#2b3263'),
    ambient: new THREE.Color('#95a8e8'),
    ambientInt: 1.12,
    sun: new THREE.Color('#c8dcff'),
    sunInt: 2.35,
    sunPos: new THREE.Vector3(-10, 22, 8),
    hemiSky: new THREE.Color('#6a82d1'),
    hemiGround: new THREE.Color('#31284a'),
    hemiInt: 1.05,
    disc: new THREE.Color('#eef4ff'),
    halo: new THREE.Color('#9bbaff'),
    discY: 32,
    mote: new THREE.Color('#ffe08c'),
  },
};

const _tmpTop = new THREE.Color();
const _tmpMid = new THREE.Color();
const _tmpHor = new THREE.Color();
const _tmpFog = new THREE.Color();
const _tmpAmb = new THREE.Color();
const _tmpSun = new THREE.Color();
const _tmpHemiSky = new THREE.Color();
const _tmpHemiGnd = new THREE.Color();
const _tmpDisc = new THREE.Color();
const _tmpHalo = new THREE.Color();
const _tmpMote = new THREE.Color();

interface DebrisParticle {
  active: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  rx: number;
  ry: number;
  rz: number;
  vrx: number;
  vry: number;
  vrz: number;
  scale: number;
  life: number;
  maxLife: number;
  color: THREE.Color;
}

interface DustParticle {
  active: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  scale: number;
  life: number;
  maxLife: number;
  color: THREE.Color;
}

interface SpeedLine {
  x: number;
  y: number;
  z: number;
  speed: number;
  len: number;
}

interface SceneryChunkData {
  id: number;
  trees: Array<{x: number; z: number; scale: number; rotY: number; tint: string}>;
  cliffs: Array<{x: number; z: number; sx: number; sy: number; sz: number; rotY: number}>;
  tufts: Array<{x: number; z: number; scale: number; rotY: number}>;
  rocks: Array<{x: number; z: number; scale: number; rotY: number}>;
}

interface SceneProps {
  gameState: GameState;
  setGameState: React.Dispatch<React.SetStateAction<GameState>>;
  inputRef: MutableRefObject<InputSnapshot>;
  touchRef: MutableRefObject<TouchState>;
  gameStateRef: MutableRefObject<GameState>;
  isPausedOverlay: boolean;
  assistOnRef: MutableRefObject<boolean>;
  bestScoreRef: MutableRefObject<number>;
  graphicsQuality: 'ultra' | 'low' | 'high';
  spriteMode?: '2d' | '3d';
  activeAnimal: AnimalId;
  activeSkin: RhinoSkinDef;
  activeWorld: WorldThemeDef;
  trackSeed: number;
  raceGoalMeters?: number;
  arcadeMode?: boolean;
  arcadeStages?: ArcadeStageDef[];
  arcadeBots?: ArcadeBotDef[];
  onArcadeStandings?: (
    standings: Array<{
      playerId: string;
      nickname: string;
      emoji: string;
      distance: number;
      isMe: boolean;
    }>,
  ) => void;
  onArcadeWorldAdvance?: (
    nextWorldId: WorldThemeId,
    nextStageIdx: number,
    stageBonusFruits: number,
  ) => void;
  onArcadeVictory?: (
    finalScore: number,
    totalDistance: number,
    grandPrizeFruits: number,
    standings?: Array<{
      playerId: string;
      nickname: string;
      emoji: string;
      distance: number;
      isMe: boolean;
    }>,
  ) => void;
  rivalsRef?: MutableRefObject<Map<string, RivalTelemetry>>;
  rivalRoster: Array<{playerId: string; nickname: string; skinId: RhinoSkinId; animalId?: AnimalId}>;
  lightningSlowTrigger?: number;
  incomingPower?: {
    seq: number;
    kind: string;
    fromNickname: string;
    emoji: string;
    name: string;
  } | null;
  playerPowerTrigger?: {
    seq: number;
    slot: 1 | 2;
    def: RivalPowerDef;
  } | null;
  onFartSabotage?: () => void;
  onLiveTelemetry?: (snap: {
    x: number;
    y: number;
    distance: number;
    score: number;
    hearts: number;
    stampede: boolean;
    flipping?: boolean;
    reverse?: boolean;
    farting?: boolean;
    ended: boolean;
    finished?: boolean;
    finishTimeSec?: number;
  }, force?: boolean) => void;
  onMissionEvent?: (metric: MissionMetric, delta: number) => void;
  stampedeDuration: number;
  magnetDuration: number;
  fruitFuryGain: number;
  reviveTrigger: number;
  onEarnFruits: (amount: number) => void;
  onHudUpdate: (snap: RunnerHudSnapshot) => void;
  onSpawnPopup: (popup: FloatingPopup) => void;
  onTogglePause: () => void;
  onToggleSfxMute: () => void;
}

function buildSceneryChunks(): SceneryChunkData[] {
  const rng = createSeededRng(202612);
  const chunks: SceneryChunkData[] = [];
  for (let c = 0; c < CHUNK_COUNT; c++) {
    const trees: SceneryChunkData['trees'] = [];
    const cliffs: SceneryChunkData['cliffs'] = [];
    const tufts: SceneryChunkData['tufts'] = [];
    const rocks: SceneryChunkData['rocks'] = [];

    for (let side = -1; side <= 1; side += 2) {
      const count = 2 + (rng() > 0.45 ? 1 : 0);
      for (let i = 0; i < count; i++) {
        trees.push({
          x: side * (9.2 + rng() * 9.5),
          z: -CHUNK_LEN * 0.45 + (i / count) * CHUNK_LEN + (rng() - 0.5) * 5,
          scale: 0.78 + rng() * 0.52,
          rotY: rng() * Math.PI * 2,
          tint: rng() > 0.45 ? THEME.acaciaLeaf : THEME.acaciaLeafAlt,
        });
      }

      if (rng() > 0.25) {
        cliffs.push({
          x: side * (22 + rng() * 8),
          z: (rng() - 0.5) * 14,
          sx: 0.85 + rng() * 0.85,
          sy: 0.7 + rng() * 1.15,
          sz: 0.9 + rng() * 0.9,
          rotY: (rng() - 0.5) * 0.45,
        });
      }

      for (let g = 0; g < 8; g++) {
        tufts.push({
          x: side * (6.3 + rng() * 6.5),
          z: (rng() - 0.5) * CHUNK_LEN,
          scale: 0.65 + rng() * 0.9,
          rotY: rng() * Math.PI,
        });
      }

      for (let r = 0; r < 3; r++) {
        rocks.push({
          x: side * (7.1 + rng() * 4.2),
          z: (rng() - 0.5) * CHUNK_LEN,
          scale: 0.35 + rng() * 0.55,
          rotY: rng() * Math.PI * 2,
        });
      }
    }

    chunks.push({id: c, trees, cliffs, tufts, rocks});
  }
  return chunks;
}

function getObstacleBounds(kind: ObstacleKind, scale = 1) {
  switch (kind) {
    case 'crate':
      return {halfW: 0.78 * scale, halfH: 1.05 * scale, halfD: 0.78 * scale};
    case 'fence':
      return {halfW: 1.7 * scale, halfH: 0.9 * scale, halfD: 0.35 * scale};
    case 'tent':
      return {halfW: 1.25 * scale, halfH: 1.15 * scale, halfD: 1.2 * scale};
    case 'campGate':
      return {halfW: 2.35 * scale, halfH: 1.5 * scale, halfD: 0.55 * scale};
    case 'sandstone':
      return {halfW: 0.95 * scale, halfH: 1.05 * scale, halfD: 0.85 * scale};
    case 'boulder':
      return {halfW: 0.92 * scale, halfH: 1.05 * scale, halfD: 0.92 * scale};
    case 'boulderGiant':
      return {halfW: 1.32 * scale, halfH: 1.55 * scale, halfD: 1.25 * scale};
    case 'mud':
      return {halfW: 1.72 * scale, halfH: 0.25 * scale, halfD: 1.28 * scale};
    case 'barricade':
      return {halfW: 1.48 * scale, halfH: 1.1 * scale, halfD: 0.45 * scale};
    case 'ramp':
      return {halfW: 1.28 * scale, halfH: 0.9 * scale, halfD: 1.6 * scale};
    case 'trampoline':
      return {halfW: 1.45 * scale, halfH: 0.48 * scale, halfD: 1.45 * scale};
    case 'fruit':
    case 'heartPickup':
    case 'magnetPickup':
      return {halfW: 0.95, halfH: 1.08, halfD: 0.95};
    case 'explorer':
      return {halfW: 0.78, halfH: 1.15, halfD: 0.78};
    case 'jeep':
      return {halfW: 1.18, halfH: 1.45, halfD: 1.55};
    case 'rollingBoulder':
      return {halfW: 1.0, halfH: 1.08, halfD: 1.0};
    case 'worldPortal':
      return {halfW: 6.0, halfH: 5.5, halfD: 0.9};
    case 'finishLine':
      return {halfW: 6.0, halfH: 5.5, halfD: 0.8};
  }
}

function isDestructible(kind: ObstacleKind): boolean {
  return (
    kind === 'crate' ||
    kind === 'fence' ||
    kind === 'tent' ||
    kind === 'campGate' ||
    kind === 'sandstone'
  );
}

function isLargeStructure(kind: ObstacleKind): boolean {
  return (
    kind === 'tent' ||
    kind === 'campGate' ||
    kind === 'sandstone' ||
    kind === 'boulderGiant' ||
    kind === 'barricade' ||
    kind === 'jeep'
  );
}

function isHazard(kind: ObstacleKind): boolean {
  return (
    kind === 'boulder' ||
    kind === 'boulderGiant' ||
    kind === 'mud' ||
    kind === 'barricade' ||
    kind === 'jeep' ||
    kind === 'rollingBoulder'
  );
}

function getDebrisColors(kind: ObstacleKind): string[] {
  switch (kind) {
    case 'crate':
    case 'fence':
      return ['#5c3317', '#dc2626', '#f8fafc'];
    case 'campGate':
      return ['#5c3317', '#ef4444', '#38bdf8', '#f8fafc'];
    case 'tent':
      return ['#f1f5f9', '#dc2626', '#ef4444'];
    case 'sandstone':
      return ['#0d9488', '#2dd4bf', '#67e8f9'];
    case 'boulder':
    case 'boulderGiant':
      return ['#4c525c', '#353940', '#69707a'];
    case 'barricade':
      return ['#3d3336', '#c9382e', '#695246'];
    case 'mud':
      return ['#3d2518', '#2c1a11', '#5c3823'];
    case 'fruit':
      return ['#d946ef', '#f0abfc', '#4ade80'];
    case 'heartPickup':
      return ['#ef4444', '#fda4af', '#fff1f2'];
    case 'magnetPickup':
      return ['#06b6d4', '#67e8f9', '#f8fafc'];
    case 'explorer':
      return ['#15803d', '#ef4444', '#4ade80'];
    case 'jeep':
      return ['#dc2626', '#f8fafc', '#18181b', '#fbbf24'];
    case 'rollingBoulder':
      return ['#e5e7eb', '#ff2e4c', '#64748b'];
    default:
      return ['#d18a3f', '#f0b662'];
  }
}

/** Smoothly evaluates day -> sunset -> twilight cycling cleanly every 1500m. */
function computeLightingCycle(distance: number): {
  from: typeof PALETTE.day;
  to: typeof PALETTE.day;
  t: number;
  nightFactor: number;
  phase: DayPhase;
} {
  const cycle = ((distance % 1500) + 1500) % 1500;
  // 0..380 pure sunny day, 380..540 transition to sunset
  if (cycle < 380) {
    return {from: PALETTE.day, to: PALETTE.day, t: 0, nightFactor: 0, phase: 'day'};
  }
  if (cycle < 540) {
    const t = THREE.MathUtils.smoothstep(cycle, 380, 540);
    return {
      from: PALETTE.day,
      to: PALETTE.sunset,
      t,
      nightFactor: t * 0.55,
      phase: t > 0.5 ? 'sunset' : 'day',
    };
  }
  // 540..880 warm orange sunset, 880..1040 transition to twilight
  if (cycle < 880) {
    return {
      from: PALETTE.sunset,
      to: PALETTE.sunset,
      t: 0,
      nightFactor: 0.55,
      phase: 'sunset',
    };
  }
  if (cycle < 1040) {
    const t = THREE.MathUtils.smoothstep(cycle, 880, 1040);
    return {
      from: PALETTE.sunset,
      to: PALETTE.twilight,
      t,
      nightFactor: 0.55 + t * 0.45,
      phase: t > 0.5 ? 'twilight' : 'sunset',
    };
  }
  // 1040..1360 glowing twilight night, 1360..1500 dawn back to sunny savanna
  if (cycle < 1360) {
    return {
      from: PALETTE.twilight,
      to: PALETTE.twilight,
      t: 0,
      nightFactor: 1.0,
      phase: 'twilight',
    };
  }
  const t = THREE.MathUtils.smoothstep(cycle, 1360, 1500);
  return {
    from: PALETTE.twilight,
    to: PALETTE.day,
    t,
    nightFactor: 1.0 - t,
    phase: t > 0.5 ? 'day' : 'twilight',
  };
}

function Scene({
  gameState,
  setGameState,
  inputRef,
  touchRef,
  gameStateRef,
  isPausedOverlay,
  assistOnRef,
  bestScoreRef,
  graphicsQuality,
  spriteMode = '2d',
  activeAnimal,
  activeSkin,
  activeWorld,
  trackSeed,
  raceGoalMeters = 0,
  arcadeMode = false,
  arcadeStages,
  arcadeBots,
  onArcadeStandings,
  onArcadeWorldAdvance,
  onArcadeVictory,
  rivalsRef,
  rivalRoster,
  lightningSlowTrigger = 0,
  incomingPower = null,
  playerPowerTrigger = null,
  onFartSabotage,
  onLiveTelemetry,
  onMissionEvent,
  stampedeDuration,
  magnetDuration,
  fruitFuryGain,
  reviveTrigger,
  onEarnFruits,
  onHudUpdate,
  onSpawnPopup,
  onTogglePause,
  onToggleSfxMute,
}: SceneProps) {
  const {camera, size, scene} = useThree();
  const isUltra = graphicsQuality === 'ultra';
  const isUltraRef = useRef(isUltra);
  isUltraRef.current = isUltra;
  const activeWorldIdRef = useRef(activeWorld.id);
  activeWorldIdRef.current = activeWorld.id;
  const dirtTex = useMemo(() => createDirtTexture(activeWorld), [activeWorld]);
  const grassTex = useMemo(() => createSavannaGrassTexture(activeWorld), [activeWorld]);
  const skyMaterial = useMemo(() => createDynamicSkyMaterial(), []);
  const sceneryData = useMemo(() => buildSceneryChunks(), []);

  const mountains = useMemo(() => {
    const rng = createSeededRng(9917);
    const items: Array<{x: number; z: number; r: number; h: number; alt: boolean}> = [];
    for (let i = 0; i < 18; i++) {
      const angle = Math.PI * 0.92 + (i / 17) * Math.PI * 1.16;
      const dist = 128 + rng() * 24;
      items.push({
        x: Math.cos(angle) * dist,
        z: Math.sin(angle) * dist,
        r: 16 + rng() * 18,
        h: 20 + rng() * 28,
        alt: rng() > 0.5,
      });
    }
    return items;
  }, []);

  const starGeo = useMemo(() => {
    const rng = createSeededRng(7741);
    const positions = new Float32Array(STAR_COUNT * 3);
    for (let i = 0; i < STAR_COUNT; i++) {
      const theta = Math.PI * 0.95 + rng() * Math.PI * 1.1;
      const phi = 0.25 + rng() * 1.1;
      const r = 172;
      positions[i * 3] = Math.cos(theta) * Math.cos(phi) * r;
      positions[i * 3 + 1] = Math.max(18, Math.sin(phi) * r);
      positions[i * 3 + 2] = Math.sin(theta) * Math.cos(phi) * r;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    return geo;
  }, []);

  useEffect(() => {
    return () => {
      dirtTex.dispose();
      grassTex.dispose();
      skyMaterial.dispose();
      starGeo.dispose();
    };
  }, [dirtTex, grassTex, skyMaterial, starGeo]);

  // Dynamic lighting & sky refs
  const ambientRef = useRef<THREE.AmbientLight>(null);
  const sunLightRef = useRef<THREE.DirectionalLight>(null);
  const hemiRef = useRef<THREE.HemisphereLight>(null);
  const fogRef = useRef<THREE.Fog>(null);
  const discGroupRef = useRef<THREE.Group>(null);
  const discMatRef = useRef<THREE.MeshBasicMaterial>(null);
  const haloMatRef = useRef<THREE.MeshBasicMaterial>(null);
  const starMatRef = useRef<THREE.PointsMaterial>(null);
  const moteMatRef = useRef<THREE.MeshBasicMaterial>(null);
  const landingRingRef = useRef<THREE.Mesh>(null);
  const landingRingMatRef = useRef<THREE.MeshBasicMaterial>(null);
  const powerWaveRef = useRef<THREE.Group>(null);
  const powerBeamMatRef = useRef<THREE.MeshBasicMaterial>(null);
  const powerCoreMatRef = useRef<THREE.MeshBasicMaterial>(null);
  const powerVfxRef = useRef({timer: 0, maxTimer: 0.72, wide: false, x: 0});

  // Shared mutable intensity refs read by campfires & hazard warning strips
  const nightFactorRef = useRef(0);
  const highSpeedRef = useRef(0);

  // Mutable obstacle list rendered as stable React slots driven by refs
  const [obstaclesState, setObstaclesState] = useState<RunnerObstacle[]>([]);
  const obstacleRefs = useRef<Map<number, THREE.Group>>(new Map());
  const obstaclesDataRef = useRef<RunnerObstacle[]>([]);
  const nextObsIdRef = useRef(1);
  const nextPopupIdRef = useRef(1);
  const nextWaveZRef = useRef(-38);
  const waveCountRef = useRef(0);
  const waveRngRef = useRef<() => number>(createSeededRng(trackSeed || 1337));
  const nextMilestoneDistRef = useRef(getConfig('gauntletInterval'));
  const finishSpawnedRef = useRef(false);
  const activeArcadeStages = arcadeStages && arcadeStages.length > 0 ? arcadeStages : ARCADE_STAGES;
  const botStatesRef = useRef<
    Array<{
      playerId: string;
      nickname: string;
      animalId: AnimalId;
      emoji: string;
      skillBias: number;
      x: number;
      targetX: number;
      y: number;
      vy: number;
      dist: number;
      slowTimer: number;
      nitroTimer: number;
      nitroCooldown: number;
      stampedeTimer: number;
      powerCooldown: number;
      laneTimer: number;
      phase: number;
    }>
  >([]);
  const botPushTimerRef = useRef(0);

  useEffect(() => {
    if (!arcadeMode || !arcadeBots || arcadeBots.length === 0) {
      botStatesRef.current = [];
      return;
    }
    const lanes = [-3.6, 0, 3.6];
    botStatesRef.current = arcadeBots.map((b, idx) => ({
      playerId: b.playerId,
      nickname: b.nickname,
      animalId: b.animalId,
      emoji: b.emoji,
      skillBias: b.skillBias,
      x: lanes[idx % 3],
      targetX: lanes[idx % 3],
      y: 0,
      vy: 0,
      dist: 3 + idx * 2.5,
      slowTimer: 0,
      nitroTimer: 0,
      nitroCooldown: 4.5 + idx * 2.1,
      stampedeTimer: 0,
      powerCooldown: 9.0 + idx * 3.4,
      laneTimer: 1.0 + idx * 0.4,
      phase: idx * 1.37,
    }));
  }, [arcadeMode, arcadeBots]);

  const computeArcadeStandings = useCallback(() => {
    const s = simRef.current;
    const list = [
      {
        playerId: 'me',
        nickname: 'Vos',
        emoji: '⭐',
        distance: Math.floor(s.distance),
        isMe: true,
      },
      ...botStatesRef.current.map((b) => ({
        playerId: b.playerId,
        nickname: b.nickname,
        emoji: b.emoji,
        distance: Math.floor(b.dist),
        isMe: false,
      })),
    ];
    list.sort((a, b) => b.distance - a.distance);
    return list;
  }, []);

  const arcadeStageIdxRef = useRef(0);
  const arcadeStageStartDistRef = useRef(0);
  const arcadePortalSpawnedRef = useRef(false);
  const raceStartMsRef = useRef<number>(0);
  const lastMissionDistStepRef = useRef(0);

  // Scenery chunk refs
  const chunkRefs = useRef<Array<THREE.Group | null>>([]);
  const chunkZRef = useRef<number[]>(
    Array.from({length: CHUNK_COUNT}, (_, i) => 16 - i * CHUNK_LEN),
  );

  // Rhino animation & shadow refs
  const rhinoAnimRefs = useRef<RhinoAnimRefs>({
    root: null,
    body: null,
    head: null,
    legFL: null,
    legFR: null,
    legBL: null,
    legBR: null,
    earL: null,
    earR: null,
    tail: null,
    aura: null,
    nitroFlame: null,
    hornMain: null,
    hornSmall: null,
    bodyMat: null,
    darkMat: null,
    light: null,
  });
  const shadowRef = useRef<THREE.Mesh>(null);

  // Instanced VFX pools
  const debrisMeshRef = useRef<THREE.InstancedMesh>(null);
  const dustMeshRef = useRef<THREE.InstancedMesh>(null);
  const speedLineMeshRef = useRef<THREE.InstancedMesh>(null);
  const moteMeshRef = useRef<THREE.InstancedMesh>(null);

  const debrisPool = useRef<DebrisParticle[]>(
    Array.from({length: DEBRIS_MAX}, () => ({
      active: false,
      x: 0,
      y: -10,
      z: 0,
      vx: 0,
      vy: 0,
      vz: 0,
      rx: 0,
      ry: 0,
      rz: 0,
      vrx: 0,
      vry: 0,
      vrz: 0,
      scale: 0,
      life: 0,
      maxLife: 1,
      color: new THREE.Color('#d18a3f'),
    })),
  );
  const debrisCursor = useRef(0);

  const dustPool = useRef<DustParticle[]>(
    Array.from({length: DUST_MAX}, () => ({
      active: false,
      x: 0,
      y: -10,
      z: 0,
      vx: 0,
      vy: 0,
      vz: 0,
      scale: 0,
      life: 0,
      maxLife: 0.5,
      color: new THREE.Color('#e6bc82'),
    })),
  );
  const dustCursor = useRef(0);

  const speedLines = useRef<SpeedLine[]>(
    Array.from({length: SPEEDLINE_MAX}, (_, i) => ({
      x: (i % 2 === 0 ? -1 : 1) * (4.2 + (i % 7) * 0.9),
      y: 0.8 + (i % 5) * 1.1,
      z: -i * 2.2,
      speed: 52 + (i % 4) * 12,
      len: 4.5 + (i % 3) * 2.5,
    })),
  );

  const motes = useMemo(() => {
    const rng = createSeededRng(5512);
    return Array.from({length: MOTE_MAX}, () => ({
      x: (rng() - 0.5) * 26,
      y: 0.6 + rng() * 6.5,
      z: 8 - rng() * 88,
      speed: 0.4 + rng() * 0.9,
      phase: rng() * Math.PI * 2,
      scale: 0.06 + rng() * 0.08,
    }));
  }, []);

  // Core simulation ref (never setState inside continuous loops)
  const simRef = useRef({
    rhinoX: 0,
    rhinoY: 0,
    rhinoVy: 0,
    steerSmoothed: 0,
    grounded: true,
    coyoteTimer: 0,
    jumpBuffer: 0,
    squashY: 1,
    speed: getConfig('baseSpeed'),
    distance: 0,
    scoreFloat: 0,
    hearts:
      getConfig('startingLives') +
      (activeAnimal === 'rhino' || activeAnimal === 'pup_aqua' ? 1 : 0),
    maxHearts:
      getConfig('startingLives') +
      (activeAnimal === 'rhino' || activeAnimal === 'pup_aqua' ? 1 : 0),
    shieldActive: activeAnimal === 'stego' || activeAnimal === 'pup_fire',
    finishedRace: false,
    flipping: false,
    flipAngle: 0,
    flippedThisJump: false,
    reverseActive: false,
    reverseYaw: 0,
    wasReversePressed: false,
    lastReverseTap: 0,
    fartVisualTimer: 0,
    fartDashCooldown: 0,
    fartDashTimer: 0,
    fartPuffEmitTimer: 0,
    lightningSlowTimer: 0,
    invulnTimer: 0,
    combo: 1,
    comboTimer: 0,
    fury: 0,
    stampedeActive: false,
    stampedeTimer: 0,
    magnetTimer: 0,
    surgeTimer: 0,
    dayPhase: 'day' as DayPhase,
    landingRingTime: 0,
    landingRingX: 0,
    stridePhase: 0,
    lastStompHalf: 0,
    shakeTime: 0,
    shakeAmp: 0,
    hitStop: 0,
    smashedCount: 0,
    runFruits: 0,
    revivedUsed: false,
    countdown: 1.5,
    wasJumpPressed: false,
    wasStampedePressed: false,
    wasCancelPressed: false,
    wasMutePressed: false,
    lastJumpTap: 0,
    lastStampedeTap: 0,
    toastText: '',
    toastTone: 'gold' as RunnerHudSnapshot['toastTone'],
    toastSeq: 0,
    hudPushTimer: 0,
    ended: false,
    currentFov: getConfig('fov'),
  });

  // Helper: project world coordinate to viewport percentage & emit HTML floating popup
  const emitWorldPopup = useCallback(
    (
      wx: number,
      wy: number,
      wz: number,
      text: string,
      tone: FloatingPopup['tone'],
      subText?: string,
    ) => {
      _popupProj.set(wx, wy, wz).project(camera);
      const xPct = THREE.MathUtils.clamp((_popupProj.x * 0.5 + 0.5) * 100, 14, 86);
      const yPct = THREE.MathUtils.clamp((-_popupProj.y * 0.5 + 0.5) * 100, 20, 70);
      onSpawnPopup({
        id: nextPopupIdRef.current++,
        text,
        subText,
        xPct,
        yPct,
        tone,
      });
    },
    [camera, onSpawnPopup],
  );

  // Helper: spawn low-poly flying debris chunks
  const spawnDebris = useCallback(
    (x: number, y: number, z: number, kind: ObstacleKind, count: number, power = 1) => {
      const effectiveCount = isUltraRef.current ? Math.max(3, Math.ceil(count * 0.35)) : count;
      const palette = getDebrisColors(kind);
      const pool = debrisPool.current;
      for (let i = 0; i < effectiveCount; i++) {
        const idx = debrisCursor.current % DEBRIS_MAX;
        debrisCursor.current++;
        const p = pool[idx];
        const angle = Math.random() * Math.PI * 2;
        const spread = (3.8 + Math.random() * 8.8) * power;
        p.active = true;
        p.x = x + (Math.random() - 0.5) * 1.2;
        p.y = y + 0.35 + Math.random() * 0.9;
        p.z = z + (Math.random() - 0.5) * 0.7;
        p.vx = Math.cos(angle) * spread;
        p.vy = (4.8 + Math.random() * 7.8) * power;
        p.vz = Math.sin(angle) * spread * 0.55 - (8 + Math.random() * 10);
        p.rx = Math.random() * Math.PI;
        p.ry = Math.random() * Math.PI;
        p.rz = Math.random() * Math.PI;
        p.vrx = (Math.random() - 0.5) * 15;
        p.vry = (Math.random() - 0.5) * 15;
        p.vrz = (Math.random() - 0.5) * 15;
        p.scale = 0.24 + Math.random() * 0.34;
        p.life = 0;
        p.maxLife = 0.72 + Math.random() * 0.45;
        p.color.set(palette[i % palette.length]);
      }
    },
    [],
  );

  // Helper: spawn dust / splash / golden spark puffs
  const spawnDust = useCallback(
    (
      x: number,
      y: number,
      z: number,
      count: number,
      hexColor: string,
      speedMult = 1,
      scaleMult = 1,
    ) => {
      const effectiveCount = isUltraRef.current ? Math.max(2, Math.ceil(count * 0.35)) : count;
      const pool = dustPool.current;
      for (let i = 0; i < effectiveCount; i++) {
        const idx = dustCursor.current % DUST_MAX;
        dustCursor.current++;
        const p = pool[idx];
        const angle = Math.random() * Math.PI * 2;
        const radial = (0.5 + Math.random() * 2.8) * speedMult;
        p.active = true;
        p.x = x + Math.cos(angle) * (0.35 + Math.random() * 0.55);
        p.y = y + 0.14 + Math.random() * 0.22;
        p.z = z + Math.sin(angle) * 0.45;
        p.vx = Math.cos(angle) * radial * 1.15;
        p.vy = (1.1 + Math.random() * 2.6) * speedMult;
        p.vz = Math.sin(angle) * radial * 0.65 + (2.5 + Math.random() * 4.5) * speedMult;
        p.scale = (0.24 + Math.random() * 0.3) * scaleMult;
        p.life = 0;
        p.maxLife = 0.4 + Math.random() * 0.34;
        p.color.set(hexColor);
      }
    },
    [],
  );

  const pushToast = (text: string, tone: RunnerHudSnapshot['toastTone']) => {
    const s = simRef.current;
    s.toastText = text;
    s.toastTone = tone;
    s.toastSeq++;
  };

  const pushHud = useCallback(
    (countdownText: string) => {
      const s = simRef.current;
      const intScore = Math.floor(s.scoreFloat);
      if (intScore > bestScoreRef.current) {
        bestScoreRef.current = intScore;
      }
      onHudUpdate({
        score: intScore,
        distance: Math.floor(s.distance),
        bestScore: bestScoreRef.current,
        hearts: s.hearts,
        maxHearts: s.maxHearts,
        combo: s.combo,
        comboTimerNorm:
          s.combo > 1
            ? Math.max(0, Math.min(1, s.comboTimer / getConfig('comboWindow')))
            : 0,
        fury: Math.max(0, Math.min(100, Math.round(s.fury))),
        stampedeActive: s.stampedeActive,
        stampedeTimerNorm: s.stampedeActive
          ? Math.max(0, Math.min(1, s.stampedeTimer / Math.max(1, stampedeDuration)))
          : 0,
        magnetRemaining: Math.ceil(s.magnetTimer),
        surgeActive: s.surgeTimer > 0,
        dayPhase: s.dayPhase,
        countdownText,
        toastText: s.toastText,
        toastTone: s.toastTone,
        toastSeq: s.toastSeq,
        smashedCount: s.smashedCount,
        runFruits: s.runFruits,
        revivedUsed: s.revivedUsed,
        shieldActive: s.shieldActive,
        finishedRace: s.finishedRace,
        reverseActive: s.reverseActive,
        fartDashCooldown: Math.ceil(s.fartDashCooldown),
        canFlipNow: !s.grounded && !s.flippedThisJump,
        arcadeStageIndex: arcadeStageIdxRef.current,
        arcadeStageDist: arcadeMode
          ? Math.max(0, Math.floor(s.distance - arcadeStageStartDistRef.current))
          : 0,
        arcadeStageGoal: arcadeMode
          ? (activeArcadeStages[arcadeStageIdxRef.current]?.goalMeters ?? 400)
          : 0,
      });
    },
    [arcadeMode, bestScoreRef, onHudUpdate, stampedeDuration],
  );

  const makeObs = useCallback(
    (
      kind: ObstacleKind,
      x: number,
      z: number,
      scale = 1,
      extra?: Partial<RunnerObstacle>,
    ): RunnerObstacle => {
      const bounds = getObstacleBounds(kind, scale);
      let fruitKind = extra?.fruitKind;
      if (kind === 'fruit' && !fruitKind) {
        const r = waveRngRef.current();
        fruitKind =
          r < 0.36
            ? 'berry'
            : r < 0.6
              ? 'watermelon'
              : r < 0.8
                ? 'banana'
                : r < 0.94
                  ? 'pineapple'
                  : 'rainbow';
      }
      return {
        id: nextObsIdRef.current++,
        kind,
        fruitKind,
        x,
        y: 0,
        z,
        halfW: bounds.halfW,
        halfH: bounds.halfH,
        halfD: bounds.halfD,
        rotY: kind === 'boulder' || kind === 'boulderGiant' ? Math.random() * Math.PI * 2 : 0,
        scale,
        smashed: false,
        hitPlayer: false,
        hasCampfire: kind === 'tent',
        campfireSide: x < 0 ? 1 : -1,
        ...extra,
      };
    },
    [],
  );

  // Every 400m Milestone: "Breakable Camp Gauntlet" lined up for massive combo chains!
  const spawnCampGauntlet = useCallback(
    (zStart: number, milestoneDist: number): number => {
      const added: RunnerObstacle[] = [];
      // Entry archway gate + flanking glowing tents & crates
      added.push(makeObs('campGate', 0, zStart, 1, {gauntletStart: true}));
      added.push(makeObs('tent', -3.9, zStart - 6));
      added.push(makeObs('crate', 0, zStart - 6));
      added.push(makeObs('tent', 3.9, zStart - 6));

      // Row 2: wall of smashable wooden fences + golden fruit
      added.push(makeObs('fence', -3.2, zStart - 13));
      added.push(makeObs('fence', 3.2, zStart - 13));
      added.push(makeObs('fruit', 0, zStart - 13));
      added.push(makeObs('explorer', -2.6, zStart - 17));
      added.push(makeObs('explorer', 2.6, zStart - 29));

      // Row 3: crates & cracked sandstone bonus smash corridor
      added.push(makeObs('sandstone', -3.6, zStart - 20));
      added.push(makeObs('crate', 0, zStart - 20));
      added.push(makeObs('sandstone', 3.6, zStart - 20));
      added.push(makeObs('fruit', -3.6, zStart - 25));
      added.push(makeObs('fruit', 3.6, zStart - 25));

      // Row 4: explorer camp tents with glowing campfires!
      added.push(makeObs('tent', -3.6, zStart - 30));
      added.push(makeObs('fence', 0, zStart - 30));
      added.push(makeObs('tent', 3.6, zStart - 30));

      // Exit archway triggering brief Surge Speed Boost
      const zEnd = zStart - 38;
      added.push(makeObs('campGate', 0, zEnd, 1.05, {gauntletEnd: true}));
      added.push(makeObs('fruit', 0, zEnd - 5));

      obstaclesDataRef.current.push(...added);
      setObstaclesState([...obstaclesDataRef.current]);
      pushToast(`¡CAMPAMENTO ${milestoneDist}m!`, 'gold');
      return zEnd - 22;
    },
    [makeObs],
  );

  // Curated fair wave generator (reduced ~35-40% density + world/level-specific obstacles!)
  const spawnWave = useCallback(
    (zBase: number) => {
      const s = simRef.current;
      const waveIdx = waveCountRef.current++;
      const rand = waveRngRef.current;
      const wid = activeWorldIdRef.current;
      const added: RunnerObstacle[] = [];

      const destrPool: ObstacleKind[] = ['crate', 'fence', 'tent', 'sandstone'];
      const pickDestr = () => destrPool[Math.floor(rand() * destrPool.length)];
      // World-specific hazard mix: Savanna starts gentle with stones/mud, higher worlds scale up!
      const hazPool: ObstacleKind[] =
        wid === 'savanna'
          ? s.distance > 360
            ? ['boulder', 'mud', 'barricade']
            : ['boulder', 'mud']
          : wid === 'snow' || wid === 'jungle'
            ? ['boulder', 'mud', 'barricade', 'boulderGiant']
            : ['boulder', 'boulderGiant', 'mud', 'barricade'];
      const pickHaz = () => hazPool[Math.floor(rand() * hazPool.length)];

      if (waveIdx === 0) {
        added.push(makeObs('crate', 0, zBase));
        added.push(makeObs('fruit', 0, zBase - 5));
      } else if (waveIdx === 1) {
        added.push(makeObs('sandstone', -3.6, zBase));
        added.push(makeObs('boulder', 3.6, zBase));
        added.push(makeObs('fruit', 0, zBase - 4.5));
      } else {
        const roll = rand();
        let spawnedDynamic = false;

        if (roll < 0.22) {
          // Fun Ramp or Trampoline + aerial fruits (clean jumpable row!)
          const rampLane = Math.floor(rand() * 3);
          const useTrampoline = wid === 'jungle' ? rand() < 0.65 : rand() < 0.5;
          added.push(makeObs(useTrampoline ? 'trampoline' : 'ramp', LANE_X[rampLane], zBase));
          if (useTrampoline) {
            added.push(makeObs('fruit', LANE_X[rampLane], zBase - 6, 1, {y: 2.3}));
            added.push(makeObs('fruit', LANE_X[rampLane], zBase - 11, 1, {y: 3.1}));
            added.push(makeObs('fruit', LANE_X[rampLane], zBase - 16, 1, {y: 2.3}));
          } else {
            added.push(makeObs('fruit', LANE_X[rampLane], zBase - 7.5));
          }
          const hazKind = rand() > 0.5 ? 'barricade' : 'mud';
          // Only block 2 lanes so there's always an escape even if you skip the ramp!
          added.push(makeObs(hazKind, LANE_X[rampLane], zBase - 11));
          added.push(makeObs(hazKind, LANE_X[(rampLane + 1) % 3], zBase - 11));
        } else if (roll < 0.54) {
          // Clean 1-hazard + 1-destructible + 1 completely OPEN lane!
          const hazLane = Math.floor(rand() * 3);
          const destrLane = (hazLane + 1) % 3;
          const openLane = (hazLane + 2) % 3;
          added.push(makeObs(pickHaz(), LANE_X[hazLane], zBase));
          if (rand() > 0.25) {
            added.push(makeObs(pickDestr(), LANE_X[destrLane], zBase));
          }
          if (rand() > 0.3) {
            added.push(makeObs('fruit', LANE_X[openLane], zBase - 4));
          }
        } else if (roll < 0.8) {
          // 2-hazard slalom in harder worlds, or 1-hazard + 1-crate in Savanna!
          const safeLane = Math.floor(rand() * 3);
          for (let l = 0; l < 3; l++) {
            if (l === safeLane) {
              if (rand() > 0.45) {
                added.push(makeObs('fruit', LANE_X[l], zBase - 3));
              }
            } else if (wid === 'savanna' && l === (safeLane + 2) % 3 && rand() < 0.65) {
              // Extra breathing room on Savanna Level 1
              added.push(makeObs(pickDestr(), LANE_X[l], zBase));
            } else {
              added.push(makeObs(pickHaz(), LANE_X[l], zBase));
            }
          }
        } else {
          // Clean solo moving challenge OR light smash lane (never stacked on 2 fixed hazards!)
          const canMove =
            (wid === 'savanna' && s.distance > 540) ||
            wid === 'snow' ||
            wid === 'jungle' ||
            wid === 'volcano' ||
            wid === 'neon';
          const moveChance =
            wid === 'savanna' ? 0.45 : wid === 'snow' ? 0.55 : wid === 'jungle' ? 0.6 : 0.72;
          if (canMove && rand() < moveChance) {
            spawnedDynamic = true;
            const useJeep =
              wid === 'savanna'
                ? true
                : wid === 'snow' || wid === 'jungle'
                  ? false
                  : rand() < 0.48;
            const dir = rand() > 0.5 ? 1 : -1;
            const dyn = makeObs(
              useJeep ? 'jeep' : 'rollingBoulder',
              dir > 0 ? -3.4 : 3.4,
              zBase - 4,
            );
            dyn.moveDir = dir;
            dyn.moveSpeed = useJeep ? 3.1 : 3.6;
            added.push(dyn);
            added.push(makeObs('fruit', 0, zBase + 3));
          } else {
            const side = rand() > 0.5 ? 1 : -1;
            added.push(makeObs('crate', side * 3.6, zBase));
            added.push(makeObs('fruit', 0, zBase - 2));
            added.push(makeObs('tent', -side * 3.6, zBase - 8));
          }
        }

        // Occasional Safari Explorer waving in an open spot (cartoon launch for +2 fruits!)
        if (!spawnedDynamic && rand() < 0.28) {
          const expLane = LANE_X[Math.floor(rand() * 3)];
          added.push(makeObs('explorer', expLane, zBase - 12));
        }

        // Occasional healing heart or fruit magnet power-up on a safe offset
        const pRoll = rand();
        const needsHeart = s.hearts < s.maxHearts;
        if (needsHeart && pRoll < 0.16) {
          const lane = LANE_X[Math.floor(rand() * 3)];
          added.push(makeObs('heartPickup', lane, zBase - 14));
        } else if (s.magnetTimer <= 0 && pRoll >= 0.16 && pRoll < 0.27) {
          const lane = LANE_X[Math.floor(rand() * 3)];
          added.push(makeObs('magnetPickup', lane, zBase - 14));
        }
      }

      obstaclesDataRef.current.push(...added);
      setObstaclesState([...obstaclesDataRef.current]);
    },
    [makeObs],
  );

  // Seed initial horizon waves on mount so the opening vista looks lively
  useEffect(() => {
    const seedList: RunnerObstacle[] = [
      makeObs('crate', -3.6, -24),
      makeObs('explorer', 2.8, -26),
      makeObs('tent', 3.6, -34),
      makeObs('fruit', 0, -28),
      makeObs('sandstone', 0, -48),
      makeObs('boulder', -3.6, -54),
      makeObs('ramp', 3.6, -64),
    ];
    obstaclesDataRef.current = seedList;
    setObstaclesState(seedList);
    nextWaveZRef.current = -82;
    pushHud('');
  }, [makeObs, pushHud]);

  // Smoothly apply dynamic day/sunset/twilight cycle (savanna) or dedicated World Theme palette
  const applyLighting = (distance: number) => {
    if (!activeWorld.keepDayCycle) {
      const isDarkWorld = activeWorld.id === 'neon' || activeWorld.id === 'volcano';
      nightFactorRef.current = isDarkWorld ? 0.9 : 0.05;
      simRef.current.dayPhase = isDarkWorld ? 'twilight' : 'day';

      skyMaterial.uniforms.uTopColor.value.set(activeWorld.skyTop);
      skyMaterial.uniforms.uMidColor.value.set(activeWorld.skyMid);
      skyMaterial.uniforms.uHorizonColor.value.set(activeWorld.skyHorizon);

      if (fogRef.current) fogRef.current.color.set(activeWorld.fog);
      if (scene.background instanceof THREE.Color) scene.background.set(activeWorld.fog);
      if (ambientRef.current) {
        ambientRef.current.color.set(activeWorld.ambient);
        ambientRef.current.intensity = isDarkWorld ? 1.35 : 1.65;
      }
      if (sunLightRef.current) {
        sunLightRef.current.color.set(activeWorld.sun);
        sunLightRef.current.intensity = isDarkWorld ? 2.8 : 3.4;
        _sunFocus.set(0, 0, -6);
        sunLightRef.current.position.set(12, 26, 12);
        sunLightRef.current.target.position.copy(_sunFocus);
        sunLightRef.current.target.updateMatrixWorld();
      }
      if (hemiRef.current) {
        hemiRef.current.color.set(activeWorld.hemiSky);
        hemiRef.current.groundColor.set(activeWorld.hemiGround);
        hemiRef.current.intensity = 1.25;
      }
      if (discGroupRef.current) discGroupRef.current.position.y = 26;
      if (discMatRef.current) discMatRef.current.color.set(activeWorld.disc);
      if (haloMatRef.current) haloMatRef.current.color.set(activeWorld.halo);
      if (starMatRef.current) starMatRef.current.opacity = activeWorld.starOpacity;
      if (moteMatRef.current) moteMatRef.current.color.set(activeWorld.mote);
      return;
    }

    const cycle = computeLightingCycle(distance);
    nightFactorRef.current = cycle.nightFactor;
    simRef.current.dayPhase = cycle.phase;

    _tmpTop.copy(cycle.from.skyTop).lerp(cycle.to.skyTop, cycle.t);
    _tmpMid.copy(cycle.from.skyMid).lerp(cycle.to.skyMid, cycle.t);
    _tmpHor.copy(cycle.from.skyHorizon).lerp(cycle.to.skyHorizon, cycle.t);
    _tmpFog.copy(cycle.from.fog).lerp(cycle.to.fog, cycle.t);
    _tmpAmb.copy(cycle.from.ambient).lerp(cycle.to.ambient, cycle.t);
    _tmpSun.copy(cycle.from.sun).lerp(cycle.to.sun, cycle.t);
    _tmpHemiSky.copy(cycle.from.hemiSky).lerp(cycle.to.hemiSky, cycle.t);
    _tmpHemiGnd.copy(cycle.from.hemiGround).lerp(cycle.to.hemiGround, cycle.t);
    _tmpDisc.copy(cycle.from.disc).lerp(cycle.to.disc, cycle.t);
    _tmpHalo.copy(cycle.from.halo).lerp(cycle.to.halo, cycle.t);
    _tmpMote.copy(cycle.from.mote).lerp(cycle.to.mote, cycle.t);

    skyMaterial.uniforms.uTopColor.value.copy(_tmpTop);
    skyMaterial.uniforms.uMidColor.value.copy(_tmpMid);
    skyMaterial.uniforms.uHorizonColor.value.copy(_tmpHor);

    if (fogRef.current) {
      fogRef.current.color.copy(_tmpFog);
    }
    if (scene.background instanceof THREE.Color) {
      scene.background.copy(_tmpFog);
    }
    if (ambientRef.current) {
      ambientRef.current.color.copy(_tmpAmb);
      ambientRef.current.intensity = THREE.MathUtils.lerp(
        cycle.from.ambientInt,
        cycle.to.ambientInt,
        cycle.t,
      );
    }
    if (sunLightRef.current) {
      sunLightRef.current.color.copy(_tmpSun);
      sunLightRef.current.intensity = THREE.MathUtils.lerp(
        cycle.from.sunInt,
        cycle.to.sunInt,
        cycle.t,
      );
      _sunFocus.set(0, 0, -6);
      sunLightRef.current.position.set(
        THREE.MathUtils.lerp(cycle.from.sunPos.x, cycle.to.sunPos.x, cycle.t),
        THREE.MathUtils.lerp(cycle.from.sunPos.y, cycle.to.sunPos.y, cycle.t),
        THREE.MathUtils.lerp(cycle.from.sunPos.z, cycle.to.sunPos.z, cycle.t),
      );
      sunLightRef.current.target.position.copy(_sunFocus);
      sunLightRef.current.target.updateMatrixWorld();
    }
    if (hemiRef.current) {
      hemiRef.current.color.copy(_tmpHemiSky);
      hemiRef.current.groundColor.copy(_tmpHemiGnd);
      hemiRef.current.intensity = THREE.MathUtils.lerp(
        cycle.from.hemiInt,
        cycle.to.hemiInt,
        cycle.t,
      );
    }
    if (discGroupRef.current) {
      discGroupRef.current.position.y = THREE.MathUtils.lerp(
        cycle.from.discY,
        cycle.to.discY,
        cycle.t,
      );
    }
    if (discMatRef.current) discMatRef.current.color.copy(_tmpDisc);
    if (haloMatRef.current) haloMatRef.current.color.copy(_tmpHalo);
    if (starMatRef.current) {
      starMatRef.current.opacity = Math.max(0, (cycle.nightFactor - 0.35) / 0.65);
    }
    if (moteMatRef.current) moteMatRef.current.color.copy(_tmpMote);
  };

  // Main frame loop
  useFrame((state, delta) => {
    const dt = Math.min(delta, 0.05);
    const s = simRef.current;
    const isPlaying = gameStateRef.current.status === 'PLAYING';
    const isStart = gameStateRef.current.status === 'START';

    const actions = inputRef.current?.actions;
    if (actions) {
      if (actions.cancel && !s.wasCancelPressed && isPlaying) {
        onTogglePause();
      }
      s.wasCancelPressed = Boolean(actions.cancel);

      if (actions.mute && !s.wasMutePressed) {
        onToggleSfxMute();
      }
      s.wasMutePressed = Boolean(actions.mute);
    }

    if (isPausedOverlay) return;

    // 40ms hit-stop micro-freeze on large structure smashes (camera still shakes slightly)
    if (s.hitStop > 0) {
      s.hitStop = Math.max(0, s.hitStop - dt);
      if (s.shakeTime > 0) {
        camera.position.x += (Math.random() - 0.5) * 0.14;
        camera.position.y += (Math.random() - 0.5) * 0.12;
      }
      return;
    }

    const tClock = state.clock.getElapsedTime();
    if (isStart) {
      const previewSpeed = 8.5;
      highSpeedRef.current = 0.2;
      applyLighting(0);
      dirtTex.offset.y += (previewSpeed * dt) / 14;
      grassTex.offset.y += (previewSpeed * dt) / 14;
      for (let i = 0; i < CHUNK_COUNT; i++) {
        chunkZRef.current[i] += previewSpeed * dt;
        if (chunkZRef.current[i] > 32) {
          chunkZRef.current[i] -= TOTAL_ROAD_LEN;
        }
        const g = chunkRefs.current[i];
        if (g) g.position.z = chunkZRef.current[i];
      }
      for (const obs of obstaclesDataRef.current) {
        const g = obstacleRefs.current.get(obs.id);
        if (g) g.position.set(obs.x, obs.y, obs.z);
      }
      s.stridePhase += dt * 7.5;
      updateRhinoVisuals(
        rhinoAnimRefs.current,
        shadowRef.current,
        s,
        tClock,
        0,
        false,
        activeSkin,
        activeAnimal,
      );

      const aspect = size.width / Math.max(1, size.height);
      const baseFov = getConfig('fov');
      const targetFov =
        aspect < 1
          ? Math.min(82, baseFov / Math.pow(Math.max(aspect, 0.45), 0.45))
          : baseFov;
      if (camera instanceof THREE.PerspectiveCamera) {
        camera.fov = approach(camera.fov, targetFov, 6, dt);
        camera.updateProjectionMatrix();
      }
      const pull = aspect < 1 ? Math.min(1.42, 1 / Math.sqrt(Math.max(aspect, 0.45))) : 1;
      camera.position.set(
        Math.sin(tClock * 0.45) * 1.4,
        (getConfig('cameraY') + 0.3) * Math.min(1.15, pull),
        (getConfig('cameraZ') - 0.5) * pull,
      );
      camera.lookAt(0, 1.4, -8);
      updateVfx(dt, false, previewSpeed);
      return;
    }

    if (!isPlaying || s.ended) {
      updateVfx(dt, false, 0);
      return;
    }

    // --- ACTIVE GAMEPLAY LOOP ---
    const tState = touchRef.current;
    const kbLeft = Boolean(actions?.left);
    const kbRight = Boolean(actions?.right);
    const kbJump = Boolean(actions?.jump || actions?.up);
    const kbStampede = Boolean(actions?.stampede);

    const tapJumpCount = tState.taps.jump ?? 0;
    const jumpTapped = tapJumpCount > s.lastJumpTap;
    s.lastJumpTap = tapJumpCount;
    const jumpPressed = (kbJump && !s.wasJumpPressed) || jumpTapped;
    s.wasJumpPressed = kbJump;

    const tapStampedeCount = tState.taps.stampede ?? 0;
    const stampedeTapped = tapStampedeCount > s.lastStampedeTap;
    s.lastStampedeTap = tapStampedeCount;
    const stampedePressed = (kbStampede && !s.wasStampedePressed) || stampedeTapped;
    s.wasStampedePressed = kbStampede;

    // Reverse / Moonwalk toggle (tap mobile 'reverse' button OR press S / ArrowDown)
    const kbDown = Boolean(actions?.down);
    const tapReverseCount = tState.taps.reverse ?? 0;
    const reverseTapped = tapReverseCount > s.lastReverseTap;
    s.lastReverseTap = tapReverseCount;
    const reversePressed = (kbDown && !s.wasReversePressed) || reverseTapped;
    s.wasReversePressed = kbDown;

    // Snappier analog & keyboard lateral steering
    const kbSteer = (kbRight ? 1 : 0) - (kbLeft ? 1 : 0);
    const rawSteer = tState.stickActive
      ? shapeAxis(tState.stickX, getConfig('touchDeadZone'), getConfig('touchSteerExpo'))
      : kbSteer;
    s.steerSmoothed = approach(
      s.steerSmoothed,
      rawSteer,
      rawSteer === 0 ? getConfig('steerReturnRate') : getConfig('steerRate'),
      dt,
    );

    // Launch countdown
    let countdownText = '';
    if (s.countdown > 0) {
      s.countdown = Math.max(0, s.countdown - dt);
      if (s.countdown < 1.05 && (Math.abs(rawSteer) > 0.25 || jumpPressed)) {
        s.countdown = 0;
      }
      if (s.countdown > 1.0) countdownText = 'LISTO';
      else if (s.countdown > 0.5) countdownText = '2';
      else if (s.countdown > 0.05) countdownText = '1';
      else countdownText = '¡CARGA!';
    }

    const activeRun = s.countdown <= 0;

    // Toggle Walking Backwards (Reversa / Moonwalk) for all animals!
    if (activeRun && reversePressed) {
      s.reverseActive = !s.reverseActive;
      gameAudio.playCrispClick();
      haptics.tap();
      if (s.reverseActive) {
        pushToast('↩️ ¡CAMINANDO ATRÁS! +25% PUNTOS', 'info');
        emitWorldPopup(s.rhinoX, s.rhinoY + 2.2, 0, '↩️ ¡MOONWALK!', 'surge', 'x1.25 ESTILO');
      } else {
        pushToast('ADELANTE', 'info');
      }
    }
    s.reverseYaw = approach(s.reverseYaw, s.reverseActive ? Math.PI : 0, 12, dt);

    // Tick post-gauntlet surge & fart timers
    if (s.surgeTimer > 0 && activeRun) {
      s.surgeTimer = Math.max(0, s.surgeTimer - dt);
    }
    if (s.fartVisualTimer > 0 && activeRun) {
      s.fartVisualTimer = Math.max(0, s.fartVisualTimer - dt);
      s.fartPuffEmitTimer -= dt;
      if (s.fartPuffEmitTimer <= 0) {
        s.fartPuffEmitTimer = 0.08;
        spawnDust(
          s.rhinoX + (Math.random() - 0.5) * 0.4,
          s.rhinoY + 0.8,
          s.reverseActive ? -1.45 : 1.55,
          4,
          Math.random() > 0.45 ? '#38bdf8' : '#f97316',
          1.55,
          1.2,
        );
      }
    }
    if (s.fartDashCooldown > 0 && activeRun) {
      s.fartDashCooldown = Math.max(0, s.fartDashCooldown - dt);
    }
    if (s.fartDashTimer > 0 && activeRun) {
      s.fartDashTimer = Math.max(0, s.fartDashTimer - dt);
    }
    if (s.lightningSlowTimer > 0 && activeRun) {
      s.lightningSlowTimer = Math.max(0, s.lightningSlowTimer - dt);
    }

    // 20m Max-Gap Rubber-Banding in Live Multiplayer Races (keeps rivals ALWAYS visible & passable!)
    let maxActiveRivalDist = -1;
    let rubberMult = 1;
    if (activeRun && rivalsRef && rivalsRef.current.size > 0) {
      const nowMs = Date.now();
      for (const rv of rivalsRef.current.values()) {
        if (!rv.ended && nowMs - rv.updatedAt < 6500) {
          if (rv.distance > maxActiveRivalDist) {
            maxActiveRivalDist = rv.distance;
          }
        }
      }
      if (maxActiveRivalDist > 0) {
        const gapBehind = maxActiveRivalDist - s.distance;
        if (gapBehind > 5) {
          rubberMult = 1 + Math.min(0.28, (gapBehind - 5) * 0.018);
        } else if (gapBehind < -12) {
          rubberMult = 0.95;
        }
      }
    }

    // Speed progression with distance + Stampede + Gauntlet Surge + Reverse + Rubber-band + Lightning
    const targetBaseSpeed = Math.min(
      getConfig('maxSpeed'),
      getConfig('baseSpeed') + s.distance * 0.024,
    );
    const boostMult = s.stampedeActive
      ? getConfig('stampedeSpeedMult')
      : s.surgeTimer > 0
        ? getConfig('gauntletBoostMult')
        : s.reverseActive
          ? 0.84
          : 1;
    const lightningMult = s.lightningSlowTimer > 0 ? 0.66 : 1;
    const speedGoal = activeRun ? targetBaseSpeed * boostMult * rubberMult * lightningMult : 0;
    s.speed = approach(s.speed, speedGoal, s.stampedeActive || s.surgeTimer > 0 ? 10 : 5, dt);
    highSpeedRef.current = THREE.MathUtils.clamp(
      (s.speed - getConfig('baseSpeed')) / Math.max(1, getConfig('maxSpeed') - getConfig('baseSpeed')),
      0,
      1.25,
    );

    const scoreMult =
      (activeAnimal === 'lion' || activeAnimal === 'pup_eco' ? 1.2 : 1.0) *
      (s.reverseActive ? 1.25 : 1.0);
    const furyMult =
      activeAnimal === 'triceratops' || activeAnimal === 'pup_builder' ? 1.25 : 1.0;

    // 🚀 ROCKET NITRO TURBO! Full 100% Fury = MEGA NITRO (Stampede) OR Quick Nitro Dash every 7s!
    if (activeRun && stampedePressed && !s.stampedeActive) {
      if (s.fury >= 100) {
        s.stampedeActive = true;
        s.stampedeTimer = stampedeDuration;
        s.fartVisualTimer = 2.6;
        s.fartPuffEmitTimer = 0;
        s.fury = 100;
        s.shakeTime = 0.38;
        s.shakeAmp = 0.46;
        pushToast('🚀 ¡MEGA NITRO! ¡ESTAMPIDA!', 'gold');
        emitWorldPopup(s.rhinoX, s.rhinoY + 2.7, 0, '🚀 ¡MEGA NITRO!', 'gold', '¡INVENCIBLE!');
        gameAudio.playNitroBoost(true);
        gameAudio.playPowerupChime();
        haptics.stampede();
        onFartSabotage?.();
        onMissionEvent?.('stampede', 1);
        spawnDust(s.rhinoX, s.rhinoY + 0.85, 1.6, 22, '#38bdf8', 2.0, 1.45);
        spawnDust(s.rhinoX, 0.2, 0.8, 12, '#f97316', 1.85, 1.25);
        pushHud('');
      } else if (s.fartDashCooldown <= 0) {
        s.fartDashCooldown = 7.0;
        s.fartDashTimer = 1.35;
        s.fartVisualTimer = 1.45;
        s.fartPuffEmitTimer = 0;
        s.surgeTimer = Math.max(s.surgeTimer, 1.35);
        s.shakeTime = Math.max(s.shakeTime, 0.2);
        s.shakeAmp = Math.max(s.shakeAmp, 0.28);
        pushToast('🔥 ¡NITRO TURBO!', 'gold');
        emitWorldPopup(s.rhinoX, s.rhinoY + 2.4, 0, '🔥 ¡NITRO!', 'surge', '¡TURBO IMPULSO!');
        gameAudio.playNitroBoost(false);
        haptics.smash(false);
        onFartSabotage?.();
        spawnDust(s.rhinoX, s.rhinoY + 0.85, 1.5, 16, '#38bdf8', 1.75, 1.3);
        pushHud('');
      }
    }

    if (s.magnetTimer > 0 && activeRun) {
      s.magnetTimer = Math.max(0, s.magnetTimer - dt);
    }

    if (s.stampedeActive && activeRun) {
      s.stampedeTimer -= dt;
      s.fury = Math.max(0, (s.stampedeTimer / Math.max(1, stampedeDuration)) * 100);
      if (s.stampedeTimer <= 0) {
        s.stampedeActive = false;
        s.stampedeTimer = 0;
        s.fury = 0;
        pushToast('FIN DE ESTAMPIDA', 'info');
      }
    }

    if (s.combo > 1 && activeRun) {
      s.comboTimer -= dt;
      if (s.comboTimer <= 0) {
        s.combo = 1;
        s.comboTimer = 0;
      }
    }

    if (s.invulnTimer > 0) {
      s.invulnTimer = Math.max(0, s.invulnTimer - dt);
    }

    // Snappy lateral steering clamped inside dirt corridor (Wolf / Police Pup perk: +25% faster steering!)
    const maxLatX = getConfig('corridorHalfWidth') - 0.85;
    const steerBoost = activeAnimal === 'wolf' || activeAnimal === 'pup_police' ? 1.25 : 1.0;
    s.rhinoX = THREE.MathUtils.clamp(
      s.rhinoX + s.steerSmoothed * getConfig('lateralSpeed') * steerBoost * dt,
      -maxLatX,
      maxLatX,
    );

    // Jump buffering & coyote time
    const coyoteWin = tState.usingTouch ? 0.16 : 0.12;
    if (jumpPressed) {
      s.jumpBuffer = 0.15;
    } else if (s.jumpBuffer > 0) {
      s.jumpBuffer = Math.max(0, s.jumpBuffer - dt);
    }

    if (s.grounded) {
      s.coyoteTimer = coyoteWin;
    } else {
      s.coyoteTimer = Math.max(0, s.coyoteTimer - dt);
    }

    if (s.jumpBuffer > 0 && s.coyoteTimer > 0 && activeRun) {
      // T-Rex / Pilot Pup perk: +14% higher jump!
      s.rhinoVy =
        getConfig('jumpVelocity') *
        (activeAnimal === 'trex' || activeAnimal === 'pup_pilot' ? 1.14 : 1.0);
      s.grounded = false;
      s.coyoteTimer = 0;
      s.jumpBuffer = 0;
      s.flippedThisJump = false;
      s.flipping = false;
      s.flipAngle = 0;
      s.squashY = 1.26;
      gameAudio.playRetroJump();
      haptics.tap();
      spawnDust(s.rhinoX, 0.05, 0.4, 12, '#e3b87e', 1.25, 1.1);
    } else if (jumpPressed && activeRun && !s.grounded && !s.flippedThisJump && s.rhinoY > 0.35) {
      // 🤸 360° Mid-Air Acrobatic Flip (Voltereta!) for ALL animals!
      s.flippedThisJump = true;
      s.flipping = true;
      s.flipAngle = 0;
      s.jumpBuffer = 0;
      s.rhinoVy = Math.max(s.rhinoVy, 9.8);
      const flipPts = Math.round(250 * scoreMult);
      s.scoreFloat += flipPts;
      if (!s.stampedeActive) {
        s.fury = Math.min(100, s.fury + Math.round(12 * furyMult));
      }
      gameAudio.playFlipWhoosh();
      haptics.tap();
      spawnDust(s.rhinoX, s.rhinoY + 0.7, 0, 12, '#38bdf8', 1.4, 1.05);
      emitWorldPopup(s.rhinoX, s.rhinoY + 2.3, 0, '🤸 ¡VOLTERETA!', 'surge', `+${flipPts} PTS`);
    }

    if (s.flipping) {
      s.flipAngle += dt * 13.5;
      if (s.flipAngle >= Math.PI * 2) {
        s.flipping = false;
        s.flipAngle = 0;
      }
    }

    // Vertical gravity & heavy dust cloud jump landing!
    const prevGrounded = s.grounded;
    s.rhinoVy += getConfig('gravity') * dt;
    s.rhinoY += s.rhinoVy * dt;
    if (s.rhinoY <= 0) {
      s.rhinoY = 0;
      if (!prevGrounded && s.rhinoVy < -5) {
        const impactScale = THREE.MathUtils.clamp(Math.abs(s.rhinoVy) / 14, 0.9, 1.65);
        s.squashY = 0.72;
        s.shakeTime = Math.max(s.shakeTime, 0.14);
        s.shakeAmp = Math.max(s.shakeAmp, 0.16 * impactScale);
        s.landingRingTime = 0.42;
        s.landingRingX = s.rhinoX;
        gameAudio.playJumpLandingThud();
        // Heavy billowing savanna dust burst on jump landing
        spawnDust(s.rhinoX, 0.08, 0.2, 22, '#e8be85', 1.65 * impactScale, 1.55);
        spawnDust(s.rhinoX, 0.05, 0.1, 8, '#c99357', 2.0, 1.2);
        // T-Rex / Pilot Pup Seismic Stomp perk: landing shatters nearby destructibles!
        if ((activeAnimal === 'trex' || activeAnimal === 'pup_pilot') && activeRun) {
          let stomped = 0;
          for (const obs of obstaclesDataRef.current) {
            if (!obs.smashed && isDestructible(obs.kind)) {
              const distSq = (obs.x - s.rhinoX) ** 2 + obs.z ** 2;
              if (distSq < 26) {
                obs.smashed = true;
                stomped++;
                s.smashedCount++;
                s.scoreFloat += Math.round(120 * s.combo * scoreMult);
                spawnDebris(obs.x, 0.7, obs.z, obs.kind, 8, 1.0);
              }
            }
          }
          if (stomped > 0) {
            obstaclesDataRef.current = obstaclesDataRef.current.filter((o) => !o.smashed);
            setObstaclesState([...obstaclesDataRef.current]);
            onMissionEvent?.('smash', stomped);
            haptics.smash(true);
            emitWorldPopup(s.rhinoX, 2.2, 0, '¡PISOTÓN T-REX!', 'gold', `x${stomped}`);
          }
        }
      }
      s.rhinoVy = 0;
      s.grounded = true;
      s.flippedThisJump = false;
      s.flipping = false;
      s.flipAngle = 0;
    } else {
      s.grounded = false;
    }
    s.squashY = approach(s.squashY, 1, 15, dt);

    // Distance, score, missions & Multiplayer Finish Line check
    if (activeRun) {
      if (raceStartMsRef.current === 0) raceStartMsRef.current = performance.now();
      s.distance += s.speed * dt * 0.48;
      s.scoreFloat += s.speed * dt * 0.65 * scoreMult;
      const distStep = Math.floor(s.distance / 50);
      if (distStep > lastMissionDistStepRef.current) {
        onMissionEvent?.('distance', (distStep - lastMissionDistStepRef.current) * 50);
        lastMissionDistStepRef.current = distStep;
      }

      // Local 5-Bot AI simulation for Arcade Cup (free distance + Nitro Turbo + Powers + Obstacle Smashing!)
      if (arcadeMode && rivalsRef && botStatesRef.current.length > 0 && !s.ended) {
        const lanes = [-3.6, 0, 3.6];
        const baseStep = s.speed * 0.48 * dt;
        const nowMs = Date.now();
        let botsSmashedAny = false;
        for (const bot of botStatesRef.current) {
          if (bot.slowTimer > 0) bot.slowTimer = Math.max(0, bot.slowTimer - dt);
          if (bot.nitroTimer > 0) bot.nitroTimer = Math.max(0, bot.nitroTimer - dt);
          if (bot.stampedeTimer > 0) bot.stampedeTimer = Math.max(0, bot.stampedeTimer - dt);

          // Bots periodically fire Rocket Nitro Turbo (and occasional Mega Stampede!)
          bot.nitroCooldown -= dt;
          if (bot.nitroCooldown <= 0 && bot.slowTimer <= 0) {
            bot.nitroCooldown = 8.5 + Math.random() * 5.5;
            bot.nitroTimer = 1.65;
            if (Math.random() < 0.3) {
              bot.stampedeTimer = 2.6;
            }
            const bZ = -(bot.dist - s.distance) / 0.48;
            if (bZ > -55 && bZ < 10) {
              spawnDust(bot.x, bot.y + 0.8, bZ + 1.2, 8, '#38bdf8', 1.4, 1.1);
            }
          }

          const wave = Math.sin(tClock * 0.65 + bot.phase) * 0.055;
          const nitroBoost = bot.stampedeTimer > 0 ? 1.28 : bot.nitroTimer > 0 ? 1.2 : 1.0;
          const speedMultBot =
            bot.slowTimer > 0 ? 0.55 : (1 + bot.skillBias + wave) * nitroBoost;
          bot.dist += baseStep * speedMultBot;

          bot.laneTimer -= dt;
          if (bot.laneTimer <= 0) {
            bot.laneTimer = 1.3 + Math.random() * 1.5;
            bot.targetX = lanes[Math.floor(Math.random() * 3)];
            if (bot.y <= 0.01 && Math.random() < 0.28) {
              bot.vy = 11.5;
            }
          }
          bot.x = approach(bot.x, bot.targetX, 6.5, dt);
          if (bot.y > 0 || bot.vy > 0) {
            bot.y += bot.vy * dt;
            bot.vy -= 30 * dt;
            if (bot.y < 0) {
              bot.y = 0;
              bot.vy = 0;
            }
          }

          // Visible on-track bot interactions: smash crates/tents & fire character powers!
          const botZ = -(bot.dist - s.distance) / 0.48;
          if (botZ > -60 && botZ < 12) {
            // 1. Bots smash destructible crates/tents (and even boulders during Mega Stampede!)
            for (const obs of obstaclesDataRef.current) {
              if (obs.smashed) continue;
              if (Math.abs(obs.z - botZ) < 2.1 && Math.abs(obs.x - bot.x) < 1.95) {
                if (isDestructible(obs.kind) || (bot.stampedeTimer > 0 && isHazard(obs.kind))) {
                  obs.smashed = true;
                  botsSmashedAny = true;
                  spawnDebris(obs.x, 0.8, obs.z, obs.kind, 6, 0.9);
                  spawnDust(obs.x, 0.7, obs.z, 5, '#fbbf24', 1.2, 1.0);
                } else if (isHazard(obs.kind) && bot.y <= 0.15) {
                  // Smart bot leaps over hazards or takes a tiny bump
                  if (Math.random() < 0.65) {
                    bot.vy = 11.5;
                  } else {
                    bot.slowTimer = Math.max(bot.slowTimer, 0.75);
                  }
                }
              }
            }

            // 2. Bots periodically unleash their unique Character Power!
            bot.powerCooldown -= dt;
            if (bot.powerCooldown <= 0) {
              bot.powerCooldown = 14 + Math.random() * 9;
              const bp = getAnimalById(bot.animalId).power;
              spawnDust(bot.x, bot.y + 1.0, botZ - 2.0, 12, bp.vfxColor, 1.6, 1.2);
              // Bot power blasts obstacles ahead in its lane!
              for (const obs of obstaclesDataRef.current) {
                if (
                  !obs.smashed &&
                  (isDestructible(obs.kind) || isHazard(obs.kind)) &&
                  obs.z < botZ &&
                  obs.z > botZ - 24 &&
                  Math.abs(obs.x - bot.x) < 2.2
                ) {
                  obs.smashed = true;
                  botsSmashedAny = true;
                  spawnDebris(obs.x, 0.8, obs.z, obs.kind, 5, 0.9);
                }
              }
              // If bot is right behind you in the same lane, playful challenge slow!
              if (
                botZ > 1.2 &&
                botZ < 11 &&
                Math.abs(bot.x - s.rhinoX) < 3.0 &&
                !s.stampedeActive &&
                s.invulnTimer <= 0 &&
                Math.random() < 0.35
              ) {
                if (s.shieldActive) {
                  s.shieldActive = false;
                  pushToast(`🛡️ ¡ESCUDO BLOQUEÓ A ${bot.nickname.toUpperCase()}!`, 'info');
                } else {
                  s.lightningSlowTimer = Math.max(s.lightningSlowTimer, 1.05);
                  s.shakeTime = Math.max(s.shakeTime, 0.25);
                  s.shakeAmp = Math.max(s.shakeAmp, 0.3);
                  pushToast(`${bp.emoji} ¡${bot.nickname} USÓ ${bp.name.toUpperCase()}!`, 'danger');
                  emitWorldPopup(
                    s.rhinoX,
                    s.rhinoY + 2.3,
                    0,
                    `${bp.emoji} ${bot.nickname}`,
                    'danger',
                    bp.name,
                  );
                }
              }
            }
          }

          rivalsRef.current.set(bot.playerId, {
            playerId: bot.playerId,
            nickname: bot.nickname,
            skinId: 'classic',
            x: bot.x,
            y: bot.y,
            distance: bot.dist,
            score: Math.floor(bot.dist * 12),
            hearts: 5,
            stampede: bot.stampedeTimer > 0,
            farting: bot.nitroTimer > 0 || bot.stampedeTimer > 0,
            ended: false,
            updatedAt: nowMs,
          });
        }
        if (botsSmashedAny) {
          obstaclesDataRef.current = obstaclesDataRef.current.filter((o) => !o.smashed);
          setObstaclesState([...obstaclesDataRef.current]);
        }
        botPushTimerRef.current += dt;
        if (botPushTimerRef.current >= 0.22) {
          botPushTimerRef.current = 0;
          onArcadeStandings?.(computeArcadeStandings());
        }
      }

      // Modo Arcade: Live 3D World Portals (4 random non-repeating worlds per round!)
      if (arcadeMode && raceGoalMeters <= 0 && !s.ended) {
        const curIdx = arcadeStageIdxRef.current;
        const stage = activeArcadeStages[curIdx];
        if (stage) {
          const stageDist = s.distance - arcadeStageStartDistRef.current;
          const isFinalStage = curIdx >= activeArcadeStages.length - 1;
          if (!arcadePortalSpawnedRef.current && stageDist >= stage.goalMeters - 55) {
            arcadePortalSpawnedRef.current = true;
            const portalZ = -((stage.goalMeters - stageDist) / 0.48);
            obstaclesDataRef.current.push(
              makeObs(isFinalStage ? 'finishLine' : 'worldPortal', 0, portalZ),
            );
            setObstaclesState([...obstaclesDataRef.current]);
            pushToast(
              isFinalStage
                ? '🏁 ¡META FINAL DE LA RONDA!'
                : '🌀 ¡PORTAL AL SIGUIENTE MUNDO!',
              'gold',
            );
          }
          if (stageDist >= stage.goalMeters) {
            if (!isFinalStage) {
              const standingsNow = computeArcadeStandings();
              const myRank = Math.max(1, standingsNow.findIndex((p) => p.isMe) + 1);
              const rankBonus = myRank === 1 ? 25 : myRank === 2 ? 15 : myRank === 3 ? 10 : 0;
              const reward = stage.rewardFruits + rankBonus;
              const nextIdx = curIdx + 1;
              arcadeStageIdxRef.current = nextIdx;
              arcadeStageStartDistRef.current = s.distance;
              arcadePortalSpawnedRef.current = false;
              const nextStage = activeArcadeStages[nextIdx];

              // Reward, +1 heart, 2.5s safe grace & clear hazards right behind the portal!
              s.hearts = Math.min(s.maxHearts, s.hearts + 1);
              s.invulnTimer = Math.max(s.invulnTimer, 2.5);
              s.surgeTimer = Math.max(s.surgeTimer, 1.8);
              s.scoreFloat += Math.round(500 * scoreMult);
              s.runFruits += reward;
              onEarnFruits(reward);
              onMissionEvent?.('fruits', reward);

              let cleared = false;
              for (const obs of obstaclesDataRef.current) {
                if (!obs.smashed && isHazard(obs.kind) && obs.z > -22 && obs.z < 8) {
                  obs.smashed = true;
                  cleared = true;
                }
              }
              if (cleared) {
                obstaclesDataRef.current = obstaclesDataRef.current.filter((o) => !o.smashed);
                setObstaclesState([...obstaclesDataRef.current]);
              }

              spawnDust(s.rhinoX, 1.0, 0, 26, '#22d3ee', 2.0, 1.45);
              spawnDust(s.rhinoX, 1.2, 0, 14, '#e879f9', 1.8, 1.3);
              gameAudio.playPowerupChime();
              haptics.stampede();
              emitWorldPopup(
                s.rhinoX,
                2.6,
                0,
                `🌀 ¡MUNDO ${nextIdx + 1}/${activeArcadeStages.length}!`,
                'surge',
                `${myRank}º · +${reward} 🍊 · +1 ♥`,
              );
              onArcadeWorldAdvance?.(nextStage.worldId, nextIdx, reward);
              pushHud('');
            } else {
              // 🏆 ROUND FINISH: Completed World 4/4!
              s.ended = true;
              s.finishedRace = true;
              const finalStandings = computeArcadeStandings();
              const myRank = Math.max(1, finalStandings.findIndex((p) => p.isMe) + 1);
              const grandPrize = stage.rewardFruits + (myRank === 1 ? 40 : myRank === 2 ? 20 : 10);
              const finalScore = Math.floor(s.scoreFloat) + (myRank === 1 ? 1500 : 800);
              s.scoreFloat = finalScore;
              s.runFruits += grandPrize;
              onEarnFruits(grandPrize);
              onMissionEvent?.('fruits', grandPrize);
              if (finalScore > bestScoreRef.current) bestScoreRef.current = finalScore;
              spawnDust(s.rhinoX, 0.8, 0, 30, '#fde047', 2.1, 1.5);
              gameAudio.playPowerupChime();
              haptics.stampede();
              onArcadeVictory?.(finalScore, Math.floor(s.distance), grandPrize, finalStandings);
              pushHud('');
              setGameState((prev) => ({
                ...prev,
                score: finalScore,
                status: 'VICTORY',
              }));
              return;
            }
          }
        }
      }

      // Multiplayer Race 3D Finish Line spawn & crossing!
      if (raceGoalMeters > 0) {
        if (!finishSpawnedRef.current && s.distance >= raceGoalMeters - 55) {
          finishSpawnedRef.current = true;
          const finishZ = -((raceGoalMeters - s.distance) / 0.48);
          obstaclesDataRef.current.push(makeObs('finishLine', 0, finishZ));
          setObstaclesState([...obstaclesDataRef.current]);
          pushToast('🏁 ¡META A LA VISTA!', 'gold');
        }
        if (s.distance >= raceGoalMeters && !s.ended) {
          s.ended = true;
          s.finishedRace = true;
          const finishTimeSec = Number(
            ((performance.now() - raceStartMsRef.current) / 1000).toFixed(1),
          );
          const finalScore = Math.floor(s.scoreFloat) + 500;
          s.scoreFloat = finalScore;
          if (finalScore > bestScoreRef.current) bestScoreRef.current = finalScore;
          spawnDust(s.rhinoX, 0.5, 0, 26, '#fde047', 2.0, 1.4);
          gameAudio.playPowerupChime();
          haptics.stampede();
          onLiveTelemetry?.(
            {
              x: s.rhinoX,
              y: s.rhinoY,
              distance: raceGoalMeters,
              score: finalScore,
              hearts: s.hearts,
              stampede: s.stampedeActive,
              ended: true,
              finished: true,
              finishTimeSec,
            },
            true,
          );
          pushHud('');
          setGameState((prev) => ({
            ...prev,
            score: finalScore,
            status: 'GAME_OVER',
          }));
          return;
        }
      }
    }
    applyLighting(s.distance);

    // Scroll dirt & savanna ground textures smoothly toward camera (+Z)
    dirtTex.offset.y += (s.speed * dt) / 14;
    grassTex.offset.y += (s.speed * dt) / 14;

    // Scroll scenery chunks
    for (let i = 0; i < CHUNK_COUNT; i++) {
      chunkZRef.current[i] += s.speed * dt;
      if (chunkZRef.current[i] > 32) {
        chunkZRef.current[i] -= TOTAL_ROAD_LEN;
      }
      const g = chunkRefs.current[i];
      if (g) g.position.z = chunkZRef.current[i];
    }

    // Heavy stomping stride & hoof dust puffs (reverses leg swing in Moonwalk mode!)
    if (activeRun && s.grounded) {
      s.stridePhase += (s.reverseActive ? -1 : 1) * dt * (8 + s.speed * 0.3);
      const stompHalf = Math.floor(s.stridePhase / Math.PI);
      if (stompHalf !== s.lastStompHalf) {
        s.lastStompHalf = stompHalf;
        gameAudio.playFootstepStone();
        spawnDust(
          s.rhinoX + (stompHalf % 2 === 0 ? -0.5 : 0.5),
          0.04,
          0.95,
          3,
          s.stampedeActive ? '#ffd659' : s.surgeTimer > 0 ? '#ffb347' : '#e0b478',
          s.stampedeActive ? 1.4 : 0.9,
          0.95,
        );
      }
    } else if (!activeRun) {
      s.stridePhase += dt * 4.2;
    }

    // Update obstacles, check tuned collisions, spawn waves & 400m Camp Gauntlets
    const assistBonus = assistOnRef.current ? 1.18 : 1.0;
    const obsList = obstaclesDataRef.current;
    let listChanged = false;

    for (let i = obsList.length - 1; i >= 0; i--) {
      const obs = obsList[i];
      if (obs.launched) {
        // Hilarious cartoon tumbling flight after being rammed!
        obs.x += (obs.vx ?? 0) * dt;
        obs.y += (obs.vy ?? 0) * dt;
        obs.z += (obs.vz ?? 0) * dt;
        obs.vy = (obs.vy ?? 0) - 32 * dt;
        if (obs.y < 0) {
          obs.y = 0;
          obs.vy = Math.abs(obs.vy) * 0.45;
        }
        const meshGroup = obstacleRefs.current.get(obs.id);
        if (meshGroup) {
          meshGroup.position.set(obs.x, obs.y, obs.z);
          meshGroup.rotation.x += (obs.spinX ?? 9) * dt;
          meshGroup.rotation.z += (obs.spinZ ?? 10) * dt;
        }
        if (obs.z < -70 || obs.z > 18 || Math.abs(obs.x) > 36) {
          obs.smashed = true;
          listChanged = true;
        }
        continue;
      }

      obs.z += s.speed * dt;

      // Moving Safari Jeeps & Rolling Boulders patrol sideways across the corridor!
      if (activeRun && (obs.kind === 'jeep' || obs.kind === 'rollingBoulder') && obs.moveDir) {
        const lim = getConfig('corridorHalfWidth') - 1.1;
        obs.x += obs.moveDir * (obs.moveSpeed ?? 3.4) * dt;
        if (obs.x > lim) {
          obs.x = lim;
          obs.moveDir = -1;
        } else if (obs.x < -lim) {
          obs.x = -lim;
          obs.moveDir = 1;
        }
      }

      // Comedic safari explorer panic dodge slightly away as rhino nears
      if (activeRun && obs.kind === 'explorer' && obs.z > -15 && obs.z < 1) {
        const fleeDir = obs.x >= s.rhinoX ? 1 : -1;
        const limitX = getConfig('corridorHalfWidth') - 0.8;
        obs.x = THREE.MathUtils.clamp(obs.x + fleeDir * 1.45 * dt, -limitX, limitX);
      }

      // Active Fruit Magnet: pull golden fruits smoothly across lanes toward the rhino!
      if (
        activeRun &&
        !obs.smashed &&
        obs.kind === 'fruit' &&
        s.magnetTimer > 0 &&
        obs.z > -24 &&
        obs.z < 3.5
      ) {
        obs.x += (s.rhinoX - obs.x) * Math.min(1, 9.5 * dt);
        obs.z += (0 - obs.z) * Math.min(1, 4.5 * dt);
      }

      const meshGroup = obstacleRefs.current.get(obs.id);
      if (meshGroup) {
        meshGroup.position.set(obs.x, obs.y, obs.z);
        if (obs.smashed) {
          meshGroup.visible = false;
        }
      }

      if (activeRun && !obs.smashed) {
        const dx = Math.abs(s.rhinoX - obs.x);
        const dz = Math.abs(0 - obs.z);

        if (obs.kind === 'explorer') {
          // Generous comedic cartoon ram hitbox!
          const hitX = dx < obs.halfW * 1.32 * assistBonus + 0.92;
          const hitZ = dz < obs.halfD * 1.32 * assistBonus + 1.1;
          const hitY = s.rhinoY < 2.6;
          if (hitX && hitZ && hitY) {
            obs.launched = true;
            const sideDir = obs.x >= s.rhinoX ? 1 : -1;
            obs.vx = sideDir * (9 + Math.random() * 7);
            obs.vy = 16.5 + Math.random() * 4.5;
            obs.vz = -(s.speed * 0.65 + 15);
            obs.spinX = 10;
            obs.spinZ = -sideDir * 12;

            s.smashedCount++;
            s.combo = Math.min(getConfig('maxCombo'), s.combo + 1);
            s.comboTimer = getConfig('comboWindow');
            const pts = Math.round(180 * s.combo * scoreMult);
            s.scoreFloat += pts;
            s.runFruits += 2;
            onEarnFruits(2);
            onMissionEvent?.('explorers', 1);
            onMissionEvent?.('fruits', 2);
            if (!s.stampedeActive) {
              s.fury = Math.min(100, s.fury + Math.round(15 * furyMult));
            }
            s.shakeTime = Math.max(s.shakeTime, 0.16);
            s.shakeAmp = Math.max(s.shakeAmp, 0.24);
            spawnDust(obs.x, 0.8, obs.z, 12, '#4ade80', 1.35, 1.1);
            spawnDebris(obs.x, 1.4, obs.z, 'explorer', 10, 1.0);
            gameAudio.playRetroJump();
            gameAudio.playCoinPickup();
            haptics.smash(false);
            emitWorldPopup(obs.x, 2.2, obs.z, '¡VOLANDO! +2 🍊', 'gold', `+${pts}`);
          }
        } else if (obs.kind === 'fruit') {
          // Generous 3D fruit pickup hitbox (+ MiniCompanionPet wider reach!)
          const hitX = dx < obs.halfW * 1.34 * assistBonus + 1.28;
          const hitZ = dz < obs.halfD * 1.34 * assistBonus + 1.1;
          const hitY = Math.abs(s.rhinoY + 1.05 - (obs.y + 1.25)) < 2.15;
          if (hitX && hitZ && hitY) {
            obs.smashed = true;
            listChanged = true;
            const fk: FruitVariant = obs.fruitKind ?? 'berry';
            const fruitVal =
              fk === 'rainbow' ? 10 : fk === 'pineapple' ? 5 : fk === 'watermelon' ? 3 : fk === 'banana' ? 2 : 1;
            const baseScore =
              fk === 'rainbow' ? 600 : fk === 'pineapple' ? 350 : fk === 'watermelon' ? 260 : fk === 'banana' ? 200 : 150;
            const bonus = Math.round(baseScore * s.combo * scoreMult);
            s.scoreFloat += bonus;
            s.runFruits += fruitVal;
            onEarnFruits(fruitVal);
            onMissionEvent?.('fruits', fruitVal);
            const rawFury =
              fk === 'pineapple'
                ? Math.max(32, fruitFuryGain * 1.6)
                : fk === 'watermelon'
                  ? Math.max(15, fruitFuryGain)
                  : fruitFuryGain;
            const furyAdd = Math.round(rawFury * furyMult);
            s.fury = Math.min(100, s.fury + furyAdd);
            s.comboTimer = getConfig('comboWindow');

            if (fk === 'banana') {
              s.surgeTimer = Math.max(s.surgeTimer, 1.6);
              spawnDust(obs.x, obs.y + 1.2, obs.z, 14, '#facc15', 1.4, 1.15);
              emitWorldPopup(obs.x, obs.y + 2.1, obs.z, '🍌 +2 ¡TURBO!', 'gold', `+${bonus}`);
            } else if (fk === 'watermelon') {
              spawnDust(obs.x, obs.y + 1.2, obs.z, 14, '#ef4444', 1.35, 1.15);
              emitWorldPopup(obs.x, obs.y + 2.1, obs.z, '🍉 +3 SANDÍA', 'gold', `+${bonus}`);
            } else if (fk === 'pineapple') {
              spawnDust(obs.x, obs.y + 1.2, obs.z, 16, '#fb923c', 1.45, 1.2);
              emitWorldPopup(obs.x, obs.y + 2.1, obs.z, '🍍 +5 ANANÁ', 'gold', `+${furyAdd}% FURIA`);
            } else if (fk === 'rainbow') {
              s.shieldActive = true;
              s.invulnTimer = Math.max(s.invulnTimer, 2.2);
              spawnDust(obs.x, obs.y + 1.2, obs.z, 22, '#38bdf8', 1.65, 1.35);
              pushToast('🌟 ¡FRUTA ARCOÍRIS! +10 🍊 + ESCUDO', 'gold');
              emitWorldPopup(obs.x, obs.y + 2.3, obs.z, '🌟 +10 ¡ARCOÍRIS!', 'surge', '¡ESCUDO GRATIS!');
              gameAudio.playPowerupChime();
            } else {
              spawnDust(obs.x, obs.y + 1.2, obs.z, 12, '#f0abfc', 1.3, 1.1);
              emitWorldPopup(obs.x, obs.y + 2.0, obs.z, `+${bonus}`, 'gold', `+${furyAdd}% FURIA`);
            }
            spawnDebris(obs.x, obs.y + 1.1, obs.z, 'fruit', 9, 0.78);
            gameAudio.playCoinPickup();
            haptics.pickup();
          }
        } else if (obs.kind === 'trampoline') {
          const hitX = dx < obs.halfW + 0.72;
          const hitZ = dz < obs.halfD + 0.62;
          if (!obs.hitPlayer && hitX && hitZ && s.rhinoY < 1.15 && s.rhinoVy <= 2) {
            obs.hitPlayer = true;
            s.rhinoVy = 20.5;
            s.grounded = false;
            s.coyoteTimer = 0;
            s.flippedThisJump = false;
            s.squashY = 1.36;
            const trampPts = Math.round(120 * s.combo * scoreMult);
            s.scoreFloat += trampPts;
            s.shakeTime = Math.max(s.shakeTime, 0.16);
            s.shakeAmp = Math.max(s.shakeAmp, 0.18);
            spawnDust(obs.x, 0.4, obs.z, 16, '#22d3ee', 1.6, 1.3);
            gameAudio.playFlipWhoosh();
            haptics.tap();
            emitWorldPopup(obs.x, 2.4, obs.z, '🦘 ¡TRAMPOLÍN!', 'surge', '¡HAZ VOLTERETA!');
          }
        } else if (obs.kind === 'heartPickup') {
          const hitX = dx < obs.halfW * 1.38 * assistBonus + 0.92;
          const hitZ = dz < obs.halfD * 1.38 * assistBonus + 1.08;
          const hitY = s.rhinoY < 3.2;
          if (hitX && hitZ && hitY) {
            obs.smashed = true;
            listChanged = true;
            spawnDust(obs.x, 1.2, obs.z, 14, '#fda4af', 1.4, 1.15);
            spawnDebris(obs.x, 1.1, obs.z, 'heartPickup', 10, 0.85);
            gameAudio.playPowerupChime();
            haptics.pickup();
            if (s.hearts < s.maxHearts) {
              s.hearts = Math.min(s.maxHearts, s.hearts + 1);
              pushToast('+1 CORAZÓN RECUPERADO', 'gold');
              emitWorldPopup(obs.x, 2.1, obs.z, '+1 CORAZÓN', 'gold', '¡VIDA EXTRA!');
            } else {
              const pts = 300 * s.combo;
              s.scoreFloat += pts;
              emitWorldPopup(obs.x, 2.1, obs.z, `+${pts}`, 'gold', '¡VIDA LLENA!');
            }
          }
        } else if (obs.kind === 'magnetPickup') {
          const hitX = dx < obs.halfW * 1.38 * assistBonus + 0.92;
          const hitZ = dz < obs.halfD * 1.38 * assistBonus + 1.08;
          const hitY = s.rhinoY < 3.2;
          if (hitX && hitZ && hitY) {
            obs.smashed = true;
            listChanged = true;
            s.magnetTimer = magnetDuration;
            spawnDust(obs.x, 1.2, obs.z, 16, '#67e8f9', 1.45, 1.2);
            spawnDebris(obs.x, 1.1, obs.z, 'magnetPickup', 10, 0.85);
            gameAudio.playPowerupChime();
            haptics.pickup();
            pushToast(`¡IMÁN DE FRUTAS! ${Math.round(magnetDuration)}s`, 'info');
            emitWorldPopup(obs.x, 2.2, obs.z, '¡IMÁN!', 'surge', `${Math.round(magnetDuration)} SEGUNDOS`);
          }
        } else if (obs.kind === 'ramp') {
          const hitX = dx < obs.halfW + 0.72;
          const hitZ = dz < obs.halfD + 0.62;
          if (!obs.hitPlayer && hitX && hitZ && s.rhinoY < 1.15 && s.rhinoVy <= 2) {
            obs.hitPlayer = true;
            s.rhinoVy = getConfig('rampLaunchVelocity');
            s.grounded = false;
            s.coyoteTimer = 0;
            s.squashY = 1.3;
            const rampPts = 75 * s.combo;
            s.scoreFloat += rampPts;
            s.shakeTime = Math.max(s.shakeTime, 0.14);
            s.shakeAmp = Math.max(s.shakeAmp, 0.16);
            spawnDust(obs.x, 0.35, obs.z, 14, '#ffe382', 1.5, 1.2);
            gameAudio.playRetroJump();
            haptics.tap();
            emitWorldPopup(obs.x, 2.2, obs.z, `+${rampPts}`, 'surge', '¡IMPULSO!');
          }
        } else if (isDestructible(obs.kind)) {
          // More generous destructible hitbox so clipping crates/gates/tents always feels great!
          const hitX = dx < obs.halfW * 1.24 * assistBonus + 0.88;
          const hitZ = dz < obs.halfD * 1.24 * assistBonus + 1.12;
          const hitY = s.rhinoY < obs.halfH * 1.85;
          if (hitX && hitZ && hitY) {
            obs.smashed = true;
            listChanged = true;
            s.smashedCount++;
            s.combo = Math.min(getConfig('maxCombo'), s.combo + 1);
            s.comboTimer = getConfig('comboWindow');
            const basePts =
              obs.kind === 'campGate'
                ? 220
                : obs.kind === 'tent'
                  ? 140
                  : obs.kind === 'sandstone'
                    ? 120
                    : obs.kind === 'fence'
                      ? 90
                      : 70;
            const pts = Math.round(basePts * s.combo * scoreMult);
            s.scoreFloat += pts;
            onMissionEvent?.('smash', 1);
            if (!s.stampedeActive) {
              const furyAdd =
                Math.round(
                  (obs.kind === 'campGate'
                    ? 20
                    : obs.kind === 'tent' || obs.kind === 'sandstone'
                      ? 16
                      : 11) * furyMult,
                );
              s.fury = Math.min(100, s.fury + furyAdd);
            }

            // Brief 40ms hit-stop when smashing large structures!
            const large = isLargeStructure(obs.kind);
            if (large) {
              s.hitStop = 0.04;
            }
            s.shakeTime = Math.max(s.shakeTime, large ? 0.22 : 0.16);
            s.shakeAmp = Math.max(s.shakeAmp, large ? 0.34 : 0.22);

            spawnDebris(
              obs.x,
              obs.kind === 'campGate' ? 1.1 : 0.65,
              obs.z,
              obs.kind,
              obs.kind === 'campGate' ? 24 : large ? 19 : 14,
              large ? 1.25 : 1.05,
            );
            spawnDust(obs.x, 0.35, obs.z, large ? 13 : 9, '#edd09c', 1.35, large ? 1.25 : 1);
            gameAudio.playMeleePunch();
            haptics.smash(large);
            if (large) {
              gameAudio.playJumpLandingThud();
            }

            const label =
              s.combo >= 3
                ? `x${s.combo} ¡GOLPE!`
                : obs.kind === 'campGate'
                  ? '¡PORTÓN ROTO!'
                  : `+${pts}`;
            const sub = s.combo >= 3 || obs.kind === 'campGate' ? `+${pts}` : undefined;
            emitWorldPopup(
              obs.x,
              obs.kind === 'campGate' ? 2.4 : 1.9,
              obs.z,
              label,
              large || s.combo >= 4 ? 'gold' : 'wood',
              sub,
            );

            // Clearing the exit Camp Gate triggers a thrilling post-gauntlet Speed Boost + 5 bonus fruits!
            if (obs.gauntletEnd) {
              s.surgeTimer = getConfig('gauntletBoostDuration');
              s.scoreFloat += Math.round(500 * scoreMult);
              s.runFruits += 5;
              onEarnFruits(5);
              onMissionEvent?.('fruits', 5);
              pushToast('¡CAMPAMENTO ARRASADO! +5 FRUTAS', 'gold');
              emitWorldPopup(obs.x, 2.9, obs.z, '¡TURBO! +5 🍊', 'surge', '+500');
              gameAudio.playPowerupChime();
            }
          }
        } else if (isHazard(obs.kind)) {
          // 15% MORE FORGIVING hazard hitboxes (0.82 * 0.85 = 0.697 + tighter padding)
          const trim = 0.697;
          const hitX = dx < obs.halfW * trim + 0.52;
          const hitZ = dz < obs.halfD * trim + 0.74;
          const clearH =
            obs.kind === 'mud'
              ? 0.19
              : obs.kind === 'boulderGiant'
                ? 1.58
                : obs.kind === 'boulder'
                  ? 1.12
                  : 0.98;
          const hitY = s.rhinoY < clearH;

          if (hitX && hitZ && hitY) {
            if (s.stampedeActive) {
              obs.smashed = true;
              listChanged = true;
              s.smashedCount++;
              s.combo = Math.min(getConfig('maxCombo'), s.combo + 1);
              s.comboTimer = getConfig('comboWindow');
              const pts = Math.round(
                (obs.kind === 'jeep'
                  ? 1000
                  : obs.kind === 'boulderGiant'
                    ? 400
                    : obs.kind === 'barricade'
                      ? 300
                      : obs.kind === 'boulder' || obs.kind === 'rollingBoulder'
                        ? 260
                        : 180) *
                  s.combo *
                  scoreMult,
              );
              s.scoreFloat += pts;
              if (obs.kind === 'jeep') {
                s.runFruits += 10;
                onEarnFruits(10);
                onMissionEvent?.('jeeps', 1);
                onMissionEvent?.('fruits', 10);
                pushToast('🚙 ¡JEEP DESTROZADO! +10 🍊', 'gold');
              }
              s.shakeTime = Math.max(s.shakeTime, obs.kind === 'boulderGiant' || obs.kind === 'jeep' ? 0.36 : 0.24);
              s.shakeAmp = Math.max(s.shakeAmp, obs.kind === 'boulderGiant' || obs.kind === 'jeep' ? 0.58 : 0.38);
              // 40ms hit-stop on giant boulder & barricade shatters
              if (isLargeStructure(obs.kind)) {
                s.hitStop = 0.04;
              }
              spawnDebris(
                obs.x,
                obs.kind === 'mud' ? 0.1 : 0.85,
                obs.z,
                obs.kind,
                obs.kind === 'boulderGiant' ? 26 : 16,
                1.35,
              );
              spawnDust(
                obs.x,
                0.25,
                obs.z,
                14,
                obs.kind === 'mud' ? '#4f2f1e' : '#ffcf3d',
                1.55,
                1.3,
              );
              gameAudio.playChiptuneExplosion();
              gameAudio.playShieldBlock();
              haptics.smash(true);
              emitWorldPopup(
                obs.x,
                2.2,
                obs.z,
                `x${s.combo} ${obs.kind === 'boulderGiant' ? '¡PULVERIZADO!' : '¡APLASTADO!'}`,
                'gold',
                `+${pts}`,
              );
            } else if (!obs.hitPlayer && s.invulnTimer <= 0) {
              obs.hitPlayer = true;
              // Stegosaurus Shield Perk: absorbs the very first hit!
              if (s.shieldActive) {
                s.shieldActive = false;
                s.invulnTimer = 2.0;
                s.shakeTime = 0.28;
                s.shakeAmp = 0.38;
                spawnDust(s.rhinoX, 0.8, 0, 18, '#38bdf8', 1.6, 1.3);
                gameAudio.playShieldBlock();
                haptics.smash(true);
                pushToast('🛡️ ¡ESCUDO ABSORBIÓ EL GOLPE!', 'info');
                emitWorldPopup(s.rhinoX, 2.2, 0, '🛡️ ¡ESCUDO!', 'surge', 'SIN DAÑO');
                continue;
              }
              s.hearts = Math.max(0, s.hearts - 1);
              s.invulnTimer = getConfig('invulnDuration');
              s.combo = 1;
              s.comboTimer = 0;
              s.shakeTime = 0.36;
              s.shakeAmp = 0.52;
              s.squashY = 0.72;
              if (obs.kind === 'mud') {
                spawnDust(s.rhinoX, 0.1, 0, 16, '#3d2417', 1.45, 1.3);
                emitWorldPopup(s.rhinoX, 2.1, 0, '¡LODO!', 'danger', '-1 CORAZÓN');
              } else {
                spawnDebris(obs.x, 0.7, obs.z, obs.kind, 11, 0.95);
                emitWorldPopup(obs.x, 2.1, obs.z, '-1 CORAZÓN', 'danger');
              }
              gameAudio.playGeneralDamage();
              gameAudio.playJumpLandingThud();
              haptics.hurt();

              if (s.hearts <= 0) {
                s.ended = true;
                const finalScore = Math.floor(s.scoreFloat);
                if (finalScore > bestScoreRef.current) {
                  bestScoreRef.current = finalScore;
                }
                if (onLiveTelemetry) {
                  onLiveTelemetry(
                    {
                      x: s.rhinoX,
                      y: s.rhinoY,
                      distance: Math.floor(s.distance),
                      score: finalScore,
                      hearts: 0,
                      stampede: false,
                      ended: true,
                    },
                    true,
                  );
                }
                pushHud('');
                setGameState((prev) => ({
                  ...prev,
                  score: finalScore,
                  status: 'GAME_OVER',
                }));
                return;
              }
            }
          }
        }
      }

      if (obs.z > 16 || obs.smashed) {
        obsList.splice(i, 1);
        obstacleRefs.current.delete(obs.id);
        listChanged = true;
      }
    }

    // Advance next wave Z and trigger Breakable Camp Gauntlet every 400m!
    nextWaveZRef.current += s.speed * dt;
    while (nextWaveZRef.current > -115) {
      if (s.distance >= nextMilestoneDistRef.current - 35) {
        const milestone = nextMilestoneDistRef.current;
        nextMilestoneDistRef.current += getConfig('gauntletInterval');
        const spawnStart = Math.min(nextWaveZRef.current - 18, -76);
        nextWaveZRef.current = spawnCampGauntlet(spawnStart, milestone);
        listChanged = false;
      } else {
        const wid = activeWorldIdRef.current;
        const gap =
          wid === 'savanna'
            ? Math.max(30, s.speed * 1.24 + 11 + Math.random() * 7)
            : wid === 'snow' || wid === 'jungle'
              ? Math.max(26, s.speed * 1.12 + 8 + Math.random() * 6)
              : Math.max(23, s.speed * 1.02 + 6 + Math.random() * 6);
        const spawnAt = nextWaveZRef.current - gap;
        nextWaveZRef.current = spawnAt;
        spawnWave(spawnAt);
        listChanged = false;
      }
    }

    if (listChanged) {
      setObstaclesState([...obsList]);
    }

    // Animate rhino rig
    updateRhinoVisuals(
      rhinoAnimRefs.current,
      shadowRef.current,
      s,
      tClock,
      s.steerSmoothed,
      activeRun,
      activeSkin,
      activeAnimal,
    );

    // Expanding dust shockwave ring on jump landing
    if (landingRingRef.current && landingRingMatRef.current) {
      if (s.landingRingTime > 0) {
        s.landingRingTime = Math.max(0, s.landingRingTime - dt);
        const prog = 1 - s.landingRingTime / 0.42;
        const rad = 0.8 + prog * 3.8;
        landingRingRef.current.visible = true;
        landingRingRef.current.position.set(s.landingRingX, 0.055, 0.1);
        landingRingRef.current.scale.set(rad, rad, 1);
        landingRingMatRef.current.opacity = (1 - prog) * 0.55;
      } else {
        landingRingRef.current.visible = false;
      }
    }

    // 3D Character Power Beam / Wide Wave VFX (Water Jet, Lightning, Tornado, etc.!)
    const pv = powerVfxRef.current;
    if (powerWaveRef.current && powerBeamMatRef.current && powerCoreMatRef.current) {
      if (pv.timer > 0) {
        pv.timer = Math.max(0, pv.timer - dt);
        const prog = 1 - pv.timer / pv.maxTimer;
        powerWaveRef.current.visible = true;
        const len = 6 + prog * 34;
        const width = pv.wide ? 4.2 + prog * 4.5 : 1.05 + Math.sin(prog * Math.PI) * 0.55;
        powerWaveRef.current.position.set(
          pv.wide ? 0 : s.rhinoX,
          s.rhinoY + 1.05,
          -1.5 - len * 0.5,
        );
        powerWaveRef.current.scale.set(width, pv.wide ? 1.5 : 1.05, len);
        const alpha = Math.max(0, (1 - prog * prog) * 0.82);
        powerBeamMatRef.current.opacity = alpha;
        powerCoreMatRef.current.opacity = Math.min(1, alpha * 1.15);
      } else {
        powerWaveRef.current.visible = false;
      }
    }

    // Update camera with smooth tracking, Stampede / Surge FOV widen & shake
    const aspect = size.width / Math.max(1, size.height);
    const fovBoost = s.stampedeActive
      ? getConfig('stampedeFovBoost')
      : s.surgeTimer > 0
        ? 8
        : 0;
    const baseFov = getConfig('fov') + fovBoost;
    const responsiveFov =
      aspect < 1
        ? Math.min(84, baseFov / Math.pow(Math.max(aspect, 0.45), 0.44))
        : baseFov;
    s.currentFov = approach(s.currentFov, responsiveFov, 7, dt);
    if (camera instanceof THREE.PerspectiveCamera) {
      camera.fov = s.currentFov;
      camera.updateProjectionMatrix();
    }

    let shakeX = 0;
    let shakeY = 0;
    if (s.shakeTime > 0) {
      s.shakeTime = Math.max(0, s.shakeTime - dt);
      const falloff = Math.min(1, s.shakeTime * 5);
      shakeX = (Math.random() - 0.5) * s.shakeAmp * falloff;
      shakeY = (Math.random() - 0.5) * s.shakeAmp * falloff;
    }

    const pull = aspect < 1 ? Math.min(1.42, 1 / Math.sqrt(Math.max(aspect, 0.45))) : 1;
    _camDesired.set(
      s.rhinoX * 0.58 + shakeX,
      getConfig('cameraY') * Math.min(1.12, pull) + s.rhinoY * 0.28 + shakeY,
      getConfig('cameraZ') * pull + (s.stampedeActive ? 0.8 : 0),
    );
    camera.position.lerp(_camDesired, Math.min(1, dt * 9.5));
    _camLook.set(s.rhinoX * 0.35, 1.35 + s.rhinoY * 0.22, -10);
    camera.lookAt(_camLook);

    // Update instanced VFX pools (show wind lines during Stampede OR Gauntlet Surge!)
    updateVfx(dt, s.stampedeActive || s.surgeTimer > 0, s.speed);

    // Broadcast live telemetry during multiplayer race (throttled internally to ~12 Hz)
    if (activeRun && onLiveTelemetry) {
      onLiveTelemetry({
        x: s.rhinoX,
        y: s.rhinoY,
        distance: Math.floor(s.distance),
        score: Math.floor(s.scoreFloat),
        hearts: s.hearts,
        stampede: s.stampedeActive,
        flipping: s.flipping,
        reverse: s.reverseActive,
        farting: s.fartVisualTimer > 0,
        ended: false,
      });
    }

    // Throttled HUD updates
    s.hudPushTimer += dt;
    if (s.hudPushTimer >= 0.065) {
      s.hudPushTimer = 0;
      const intScore = Math.floor(s.scoreFloat);
      if (intScore !== gameStateRef.current.score) {
        setGameState((prev) => (prev.score === intScore ? prev : {...prev, score: intScore}));
      }
      pushHud(countdownText);
    }
  });

  function updateVfx(dt: number, showLines: boolean, moteSpeed: number) {
    const dMesh = debrisMeshRef.current;
    if (dMesh) {
      const pool = debrisPool.current;
      for (let i = 0; i < DEBRIS_MAX; i++) {
        const p = pool[i];
        if (!p.active) {
          _dummy.scale.set(0, 0, 0);
          _dummy.position.set(0, -10, 0);
          _dummy.updateMatrix();
          dMesh.setMatrixAt(i, _dummy.matrix);
          continue;
        }
        p.life += dt;
        if (p.life >= p.maxLife) {
          p.active = false;
          _dummy.scale.set(0, 0, 0);
          _dummy.position.set(0, -10, 0);
          _dummy.updateMatrix();
          dMesh.setMatrixAt(i, _dummy.matrix);
          continue;
        }
        p.vy -= 28 * dt;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.z += p.vz * dt;
        if (p.y < p.scale * 0.5) {
          p.y = p.scale * 0.5;
          p.vy *= -0.45;
          p.vx *= 0.8;
          p.vz *= 0.8;
        }
        p.rx += p.vrx * dt;
        p.ry += p.vry * dt;
        p.rz += p.vrz * dt;
        const fade = 1 - Math.pow(p.life / p.maxLife, 2);
        const sVal = p.scale * Math.max(0.01, fade);
        _dummy.position.set(p.x, p.y, p.z);
        _dummy.rotation.set(p.rx, p.ry, p.rz);
        _dummy.scale.set(sVal, sVal * 0.78, sVal * 1.25);
        _dummy.updateMatrix();
        dMesh.setMatrixAt(i, _dummy.matrix);
        dMesh.setColorAt(i, p.color);
      }
      dMesh.instanceMatrix.needsUpdate = true;
      if (dMesh.instanceColor) dMesh.instanceColor.needsUpdate = true;
    }

    const dustMesh = dustMeshRef.current;
    if (dustMesh) {
      const pool = dustPool.current;
      for (let i = 0; i < DUST_MAX; i++) {
        const p = pool[i];
        if (!p.active) {
          _dummy.scale.set(0, 0, 0);
          _dummy.position.set(0, -10, 0);
          _dummy.updateMatrix();
          dustMesh.setMatrixAt(i, _dummy.matrix);
          continue;
        }
        p.life += dt;
        if (p.life >= p.maxLife) {
          p.active = false;
          _dummy.scale.set(0, 0, 0);
          _dummy.position.set(0, -10, 0);
          _dummy.updateMatrix();
          dustMesh.setMatrixAt(i, _dummy.matrix);
          continue;
        }
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.z += p.vz * dt;
        p.vy -= 1.8 * dt;
        const t = p.life / p.maxLife;
        const sc = p.scale * (0.72 + t * 1.75) * (1 - t);
        _dummy.position.set(p.x, Math.max(0.06, p.y), p.z);
        _dummy.rotation.set(t * 2, t * 3, 0);
        _dummy.scale.set(sc, sc, sc);
        _dummy.updateMatrix();
        dustMesh.setMatrixAt(i, _dummy.matrix);
        dustMesh.setColorAt(i, p.color);
      }
      dustMesh.instanceMatrix.needsUpdate = true;
      if (dustMesh.instanceColor) dustMesh.instanceColor.needsUpdate = true;
    }

    const slMesh = speedLineMeshRef.current;
    if (slMesh) {
      const lines = speedLines.current;
      const isStampede = simRef.current.stampedeActive;
      for (let i = 0; i < SPEEDLINE_MAX; i++) {
        if (!showLines) {
          _dummy.scale.set(0, 0, 0);
          _dummy.position.set(0, -10, 0);
          _dummy.updateMatrix();
          slMesh.setMatrixAt(i, _dummy.matrix);
          continue;
        }
        const ln = lines[i];
        ln.z += ln.speed * dt;
        if (ln.z > 14) {
          ln.z = -58 - Math.random() * 24;
        }
        _dummy.position.set(ln.x, ln.y, ln.z);
        _dummy.rotation.set(0, 0, 0);
        _dummy.scale.set(0.075, 0.075, ln.len);
        _dummy.updateMatrix();
        slMesh.setMatrixAt(i, _dummy.matrix);
        _color.set(
          isStampede
            ? i % 3 === 0
              ? '#fff5be'
              : '#ffcf3d'
            : i % 3 === 0
              ? '#ffffff'
              : '#ffb347',
        );
        slMesh.setColorAt(i, _color);
      }
      slMesh.instanceMatrix.needsUpdate = true;
      if (slMesh.instanceColor) slMesh.instanceColor.needsUpdate = true;
    }

    const mMesh = moteMeshRef.current;
    if (mMesh) {
      const worldId = activeWorld.id;
      for (let i = 0; i < MOTE_MAX; i++) {
        const m = motes[i];
        m.z += Math.max(2, moteSpeed * 0.35) * dt;
        if (m.z > 12) m.z = -82;
        if (worldId === 'snow') {
          m.y -= 2.3 * dt;
          if (m.y < 0.3) m.y = 7.5;
        } else if (worldId === 'jungle') {
          m.y -= 9.5 * dt;
          if (m.y < 0.3) m.y = 8.2;
        } else if (worldId === 'volcano' || worldId === 'ocean') {
          m.y += 2.6 * dt;
          if (m.y > 7.8) m.y = 0.4;
        }
        const bob =
          worldId === 'snow'
            ? Math.sin(m.phase + m.z * 0.2) * 0.35
            : worldId === 'jungle'
              ? 0
              : Math.sin(m.phase + m.z * 0.14) * 0.28;
        _dummy.position.set(m.x + (worldId === 'snow' ? bob : 0), m.y + (worldId === 'snow' ? 0 : bob), m.z);
        _dummy.rotation.set(0, 0, 0);
        if (worldId === 'jungle') {
          _dummy.scale.set(m.scale * 0.45, m.scale * 4.5, m.scale * 0.45);
        } else {
          _dummy.scale.set(m.scale, m.scale, m.scale);
        }
        _dummy.updateMatrix();
        mMesh.setMatrixAt(i, _dummy.matrix);
      }
      mMesh.instanceMatrix.needsUpdate = true;
    }
  }

  // Outgoing Player Character Power (works in Arcade, Endless, AND Multiplayer!)
  const lastPlayerPowerSeqRef = useRef(0);
  useEffect(() => {
    if (!playerPowerTrigger || playerPowerTrigger.seq === lastPlayerPowerSeqRef.current) return;
    lastPlayerPowerSeqRef.current = playerPowerTrigger.seq;
    const s = simRef.current;
    if (s.ended) return;

    const p = playerPowerTrigger.def;
    const isWide = p.arcadeEffect !== 'lane_blast';
    const xRadius = isWide ? 7.6 : 2.45;

    // Trigger visible 3D Beam / Wide Wave VFX
    powerVfxRef.current = {
      timer: isWide ? 0.85 : 0.68,
      maxTimer: isWide ? 0.85 : 0.68,
      wide: isWide,
      x: s.rhinoX,
    };
    if (powerBeamMatRef.current) powerBeamMatRef.current.color.set(p.vfxColor);
    if (powerCoreMatRef.current) powerCoreMatRef.current.color.set('#ffffff');

    // Blast & destroy obstacles ahead along the road!
    let cleared = 0;
    const keepKinds = new Set<ObstacleKind>([
      'fruit',
      'heartPickup',
      'magnetPickup',
      'worldPortal',
      'finishLine',
      'ramp',
      'trampoline',
    ]);
    for (const obs of obstaclesDataRef.current) {
      if (obs.smashed || keepKinds.has(obs.kind)) continue;
      if (obs.z < 2.5 && obs.z > -44 && Math.abs(obs.x - s.rhinoX) < xRadius) {
        obs.smashed = true;
        cleared++;
        s.smashedCount++;
        s.scoreFloat += 35;
        spawnDebris(obs.x, Math.max(0.8, obs.y + 0.6), obs.z, obs.kind, 6, 1.0);
        spawnDust(obs.x, 1.0, obs.z, 6, p.vfxColor, 1.35, 1.15);
      }
    }

    // In Arcade Cup, Powers ALSO zap & slow nearby AI Bots ahead so you can overtake them!
    let hitBotName = '';
    if (arcadeMode && botStatesRef.current.length > 0) {
      for (const bot of botStatesRef.current) {
        if (bot.dist >= s.distance - 3 && bot.dist <= s.distance + 24) {
          if (isWide || Math.abs(bot.x - s.rhinoX) < 3.4) {
            bot.slowTimer = 2.4;
            bot.dist = Math.max(s.distance - 4, bot.dist - 3.6);
            if (!hitBotName) hitBotName = bot.nickname;
          }
        }
      }
    }

    // Apply special Poder 2 utility effects!
    let subLabel = hitBotName
      ? `¡FRENASTE A ${hitBotName.toUpperCase()}!`
      : cleared > 0
        ? `+${cleared * 35} PTS`
        : '¡PISTA LIMPIA!';
    if (p.arcadeEffect === 'shield_blast') {
      s.shieldActive = true;
      subLabel = '🛡️ ¡ESCUDO ACTIVO!';
    } else if (p.arcadeEffect === 'turbo_blast') {
      s.surgeTimer = Math.max(s.surgeTimer, 2.2);
      subLabel = '🚀 ¡TURBO ACTIVO!';
    } else if (p.arcadeEffect === 'magnet_hop') {
      s.magnetTimer = Math.max(s.magnetTimer, 5.5);
      s.rhinoVy = Math.max(s.rhinoVy, 12.5);
      s.grounded = false;
      subLabel = '🧲 ¡IMÁN + VUELO!';
    } else if (p.arcadeEffect === 'fruit_rain') {
      const laneX = Math.round(s.rhinoX / 3.6) * 3.6;
      const fruits = [-14, -19, -24, -29].map((z) => makeObs('fruit', laneX, z));
      obstaclesDataRef.current.push(...fruits);
      subLabel = '🍎 ¡LLUVIA DE FRUTAS!';
    } else if (p.arcadeEffect === 'fury_blast') {
      s.fury = Math.min(100, s.fury + 30);
      subLabel = '⚡ +30% FURIA';
    } else if (p.arcadeEffect === 'score_blast') {
      s.scoreFloat += 150;
      subLabel = '👑 +150 PTS';
    }

    if (cleared > 0 || p.arcadeEffect === 'fruit_rain') {
      setObstaclesState([...obstaclesDataRef.current]);
    }
    s.shakeTime = Math.max(s.shakeTime, isWide ? 0.34 : 0.2);
    s.shakeAmp = Math.max(s.shakeAmp, isWide ? 0.36 : 0.22);
    spawnDust(s.rhinoX, s.rhinoY + 1.0, -2.5, isWide ? 22 : 14, p.vfxColor, 1.8, 1.3);
    gameAudio.playPowerupChime();
    haptics.smash(isWide);
    emitWorldPopup(s.rhinoX, s.rhinoY + 2.5, -2, `${p.emoji} ¡${p.name.toUpperCase()}!`, 'surge', subLabel);
  }, [playerPowerTrigger, emitWorldPopup, makeObs, spawnDebris, spawnDust]);

  // Incoming Rival Character Power effect (rocks, spikes, tornado, water jet, bubbles, frost, lightning, etc.)!
  const lastPowerSeqRef = useRef(0);
  useEffect(() => {
    if (!incomingPower || incomingPower.seq === lastPowerSeqRef.current) return;
    lastPowerSeqRef.current = incomingPower.seq;
    const s = simRef.current;
    if (s.ended || s.stampedeActive) return;

    const k = incomingPower.kind;
    const em = incomingPower.emoji || '⚡';
    const nm = incomingPower.name || 'PODER';
    const sender = incomingPower.fromNickname || 'Rival';

    const clampX = (x: number) => THREE.MathUtils.clamp(x, -4.4, 4.4);
    const playerLaneX = Math.round(s.rhinoX / 3.6) * 3.6;

    if (k === 'rocks' || k === 'quake' || k === 'meteors') {
      const obsKind: ObstacleKind = k === 'meteors' ? 'rollingBoulder' : 'boulder';
      const altLane = playerLaneX === 0 ? (Math.random() > 0.5 ? 3.6 : -3.6) : 0;
      const o1 = makeObs(obsKind, playerLaneX, -28);
      const o2 = makeObs(obsKind, altLane, -36);
      if (obsKind === 'rollingBoulder') {
        o1.moveDir = Math.random() > 0.5 ? 1 : -1;
        o1.moveSpeed = 3.4;
        o2.moveDir = -o1.moveDir;
        o2.moveSpeed = 3.4;
      }
      obstaclesDataRef.current.push(o1, o2);
      setObstaclesState([...obstaclesDataRef.current]);
      s.shakeTime = Math.max(s.shakeTime, 0.52);
      s.shakeAmp = Math.max(s.shakeAmp, 0.62);
      spawnDust(s.rhinoX, s.rhinoY + 0.9, 0, 18, k === 'meteors' ? '#f97316' : '#d97706', 1.8, 1.35);
    } else if (k === 'spikes') {
      const bar = makeObs('barricade', playerLaneX, -28);
      obstaclesDataRef.current.push(bar);
      setObstaclesState([...obstaclesDataRef.current]);
      s.shakeTime = Math.max(s.shakeTime, 0.38);
      s.shakeAmp = Math.max(s.shakeAmp, 0.45);
      spawnDust(s.rhinoX, s.rhinoY + 0.9, 0, 16, '#4ade80', 1.7, 1.3);
    } else if (k === 'tornado' || k === 'roar') {
      s.rhinoVy = Math.max(s.rhinoVy, 13.5);
      s.grounded = false;
      s.rhinoY = Math.max(s.rhinoY, 0.25);
      const pushDir = s.rhinoX > 0 ? -1 : 1;
      s.rhinoX = clampX(s.rhinoX + pushDir * 2.1);
      s.lightningSlowTimer = Math.max(s.lightningSlowTimer, 1.25);
      s.shakeTime = Math.max(s.shakeTime, 0.48);
      s.shakeAmp = Math.max(s.shakeAmp, 0.55);
      spawnDust(s.rhinoX, s.rhinoY + 1.0, 0, 20, k === 'tornado' ? '#f472b6' : '#fbbf24', 1.9, 1.4);
    } else if (k === 'water_jet' || k === 'bubbles') {
      const pushDir = s.rhinoX >= 0 ? -1 : 1;
      s.rhinoX = clampX(s.rhinoX + pushDir * 2.4);
      s.lightningSlowTimer = Math.max(s.lightningSlowTimer, 1.45);
      s.shakeTime = Math.max(s.shakeTime, 0.35);
      s.shakeAmp = Math.max(s.shakeAmp, 0.42);
      spawnDust(s.rhinoX, s.rhinoY + 1.0, 0, 18, '#38bdf8', 1.8, 1.35);
    } else {
      // lightning, frost, vines
      s.lightningSlowTimer = Math.max(s.lightningSlowTimer, 1.8);
      s.shakeTime = Math.max(s.shakeTime, 0.45);
      s.shakeAmp = Math.max(s.shakeAmp, 0.55);
      const col = k === 'frost' ? '#7dd3fc' : k === 'vines' ? '#4ade80' : '#fde047';
      spawnDust(s.rhinoX, s.rhinoY + 1.0, 0, 18, col, 1.8, 1.35);
    }

    gameAudio.playChiptuneExplosion();
    haptics.hurt();
    pushToast(`${em} ¡${sender} TE TIRÓ ${nm.toUpperCase()}!`, 'danger');
    emitWorldPopup(s.rhinoX, s.rhinoY + 2.5, 0, `${em} ¡${nm.toUpperCase()}!`, 'danger', sender);
  }, [incomingPower, emitWorldPopup, makeObs, spawnDust]);

  // Legacy Rival Lightning Sabotage trigger
  const lastLightningRef = useRef(lightningSlowTrigger);
  useEffect(() => {
    if (lightningSlowTrigger === lastLightningRef.current) return;
    lastLightningRef.current = lightningSlowTrigger;
    const s = simRef.current;
    if (s.ended || s.stampedeActive) return;
    s.lightningSlowTimer = 1.6;
    s.shakeTime = Math.max(s.shakeTime, 0.45);
    s.shakeAmp = Math.max(s.shakeAmp, 0.55);
    spawnDust(s.rhinoX, s.rhinoY + 1.0, 0, 18, '#fde047', 1.8, 1.35);
    gameAudio.playChiptuneExplosion();
    haptics.hurt();
    pushToast('⚡ ¡TE CAYÓ UN RAYO!', 'danger');
    emitWorldPopup(s.rhinoX, s.rhinoY + 2.5, 0, '⚡ ¡RAYO!', 'danger', '-VELOCIDAD');
  }, [lightningSlowTrigger, emitWorldPopup, spawnDust]);

  // Seamless in-place Revive when user spends fruits on Game Over
  const lastReviveRef = useRef(reviveTrigger);
  useEffect(() => {
    if (reviveTrigger === lastReviveRef.current) return;
    lastReviveRef.current = reviveTrigger;
    const s = simRef.current;
    if (!s.ended) return;
    s.ended = false;
    s.revivedUsed = true;
    s.hearts = Math.min(s.maxHearts, 2);
    s.invulnTimer = 2.8;
    s.rhinoY = 0;
    s.rhinoVy = 0;
    s.grounded = true;
    s.countdown = 0.6;
    // Clear nearby hazards so player never dies immediately on revive
    let cleared = false;
    for (const obs of obstaclesDataRef.current) {
      if (!obs.smashed && isHazard(obs.kind) && obs.z > -18 && obs.z < 6) {
        obs.smashed = true;
        cleared = true;
      }
    }
    if (cleared) {
      obstaclesDataRef.current = obstaclesDataRef.current.filter((o) => !o.smashed);
      setObstaclesState([...obstaclesDataRef.current]);
    }
    spawnDust(s.rhinoX, 0.3, 0, 22, '#ffcf3d', 1.8, 1.35);
    gameAudio.playPowerupChime();
    haptics.stampede();
    pushToast('¡REVIVIDO! +2 CORAZONES', 'gold');
    pushHud('¡YA!');
  }, [reviveTrigger, pushHud, spawnDust]);

  return (
    <group>
      {/* Dynamically interpolated lighting rig (day -> sunset -> twilight -> loop) */}
      <fog ref={fogRef} attach="fog" args={[getConfig('backgroundColor'), 44, 142]} />
      <ambientLight
        ref={ambientRef}
        color={getConfig('ambientColor')}
        intensity={getConfig('ambientIntensity')}
      />
      <directionalLight
        ref={sunLightRef}
        intensity={getConfig('sunIntensity')}
        color={getConfig('sunColor')}
        castShadow={graphicsQuality === 'high'}
        shadow-mapSize={[512, 512]}
        shadow-camera-near={1}
        shadow-camera-far={75}
        shadow-camera-left={-22}
        shadow-camera-right={22}
        shadow-camera-top={24}
        shadow-camera-bottom={-18}
        shadow-bias={-0.0006}
        shadow-normalBias={0.03}
      />
      <hemisphereLight
        ref={hemiRef}
        color={getConfig('hemiSkyColor')}
        groundColor={getConfig('hemiGroundColor')}
        intensity={getConfig('hemiIntensity')}
      />

      {/* Dynamic GLSL Sky Dome + Celestial Sun/Moon Disc + Twilight Stars */}
      <mesh material={skyMaterial}>
        <sphereGeometry args={[185, 24, 16]} />
      </mesh>
      <group ref={discGroupRef} position={[-12, 28, -162]}>
        <mesh>
          <circleGeometry args={[16, 24]} />
          <meshBasicMaterial ref={discMatRef} color="#fff3ba" fog={false} toneMapped={false} />
        </mesh>
        <mesh position={[0, 0, -2]}>
          <circleGeometry args={[28, 24]} />
          <meshBasicMaterial
            ref={haloMatRef}
            color="#ffd27a"
            transparent
            opacity={0.34}
            fog={false}
            toneMapped={false}
          />
        </mesh>
      </group>
      {!isUltra && (
        <points geometry={starGeo}>
          <pointsMaterial
            ref={starMatRef}
            color="#eef5ff"
            size={1.6}
            sizeAttenuation
            transparent
            opacity={0}
            fog={false}
          />
        </points>
      )}

      {/* Stylized distant mountain silhouettes */}
      {mountains.map((m, idx) => (
        <mesh key={idx} position={[m.x, m.h * 0.42, m.z]} rotation={[0, idx * 0.7, 0]}>
          <coneGeometry args={[m.r, m.h, 5]} />
          <meshStandardMaterial
            color={m.alt ? activeWorld.mountainA : activeWorld.mountainB}
            roughness={0.95}
            flatShading
          />
        </mesh>
      ))}

      {/* Flat playable corridor & verges (pure lightweight mesh — zero Rapier WASM overhead!) */}
      <group>
        <mesh position={[0, 0, -56]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow={graphicsQuality === 'high'}>
          <planeGeometry args={[getConfig('corridorHalfWidth') * 2 + 1.4, 210]} />
          <meshStandardMaterial map={dirtTex} roughness={0.94} />
        </mesh>

        <mesh position={[-52, -0.04, -56]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow={graphicsQuality === 'high'}>
          <planeGeometry args={[92, 220]} />
          <meshStandardMaterial map={grassTex} roughness={0.96} />
        </mesh>
        <mesh position={[52, -0.04, -56]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow={graphicsQuality === 'high'}>
          <planeGeometry args={[92, 220]} />
          <meshStandardMaterial map={grassTex} roughness={0.96} />
        </mesh>
      </group>

      {/* Looping roadside low-poly savanna chunks */}
      {sceneryData.map((chunk, idx) => (
        <group
          key={chunk.id}
          ref={(el) => {
            chunkRefs.current[idx] = el;
          }}
          position={[0, 0, chunkZRef.current[idx]]}>
          {chunk.trees.map((tr, tIdx) => (
            <AcaciaTree
              key={`tr-${tIdx}`}
              position={[tr.x, 0, tr.z]}
              scale={tr.scale}
              rotY={tr.rotY}
              tint={tIdx % 2 === 0 ? activeWorld.leafColor : activeWorld.leafAltColor}
              barkColor={activeWorld.barkColor}
              altLeafColor={activeWorld.leafAltColor}
            />
          ))}
          {chunk.cliffs.map((cl, cIdx) => (
            <RedCliff
              key={`cl-${cIdx}`}
              position={[cl.x, 0, cl.z]}
              scale={[cl.sx, cl.sy, cl.sz]}
              rotY={cl.rotY}
              mainColor={activeWorld.cliffMain}
              topColor={activeWorld.cliffTop}
              darkColor={activeWorld.cliffDark}
              emissiveColor={activeWorld.cliffEmissive}
            />
          ))}
          {!isUltra &&
            chunk.tufts.map((gf, gIdx) => (
              <group
                key={`gf-${gIdx}`}
                position={[gf.x, 0, gf.z]}
                rotation={[0, gf.rotY, 0]}
                scale={[gf.scale, gf.scale, gf.scale]}>
                <mesh position={[0, 0.34, 0]} rotation={[0.1, 0, 0.14]}>
                  <coneGeometry args={[0.18, 0.72, 4]} />
                  <meshStandardMaterial color="#b99c30" roughness={0.9} flatShading />
                </mesh>
                <mesh position={[0.2, 0.28, 0.08]} rotation={[-0.1, 0, -0.24]}>
                  <coneGeometry args={[0.15, 0.58, 4]} />
                  <meshStandardMaterial color="#8d9b36" roughness={0.9} flatShading />
                </mesh>
              </group>
            ))}
          {!isUltra &&
            chunk.rocks.map((rk, rIdx) => (
              <mesh
                key={`rk-${rIdx}`}
                position={[rk.x, rk.scale * 0.42, rk.z]}
                rotation={[0.2, rk.rotY, 0.1]}
                scale={[rk.scale, rk.scale * 0.72, rk.scale]}>
                <dodecahedronGeometry args={[1, 0]} />
                <meshStandardMaterial color="#a65b3c" roughness={0.92} flatShading />
              </mesh>
            ))}
        </group>
      ))}

      {/* Active color-coded 3D obstacles, destructibles, gauntlets, ramps & golden fruits */}
      {obstaclesState.map((obs) => (
        <group
          key={obs.id}
          ref={(el) => {
            if (el) obstacleRefs.current.set(obs.id, el);
            else obstacleRefs.current.delete(obs.id);
          }}
          position={[obs.x, obs.y, obs.z]}>
          <ObstacleMesh
            kind={obs.kind}
            fruitKind={obs.fruitKind}
            world={activeWorld}
            scale={obs.scale}
            innerRotY={obs.rotY}
            hasCampfire={obs.hasCampfire}
            campfireSide={obs.campfireSide}
            nightFactorRef={nightFactorRef}
            highSpeedRef={highSpeedRef}
          />
        </group>
      ))}

      {/* Expanding dust shockwave ring on jump landing */}
      <mesh
        ref={landingRingRef}
        visible={false}
        position={[0, 0.055, 0]}
        rotation={[-Math.PI / 2, 0, 0]}>
        <ringGeometry args={[0.68, 1.0, 18]} />
        <meshBasicMaterial
          ref={landingRingMatRef}
          color="#f0c78b"
          transparent
          opacity={0.5}
          depthWrite={false}
        />
      </mesh>

      {/* 3D Character Power Jet / Wide Wave Mesh (Water Jet, Lightning, Tornado, etc.) */}
      <group ref={powerWaveRef} visible={false}>
        <mesh rotation={[Math.PI / 2, 0, 0]}>
          <cylinderGeometry args={[0.42, 0.68, 1, 10, 1, true]} />
          <meshBasicMaterial
            ref={powerBeamMatRef}
            color="#38bdf8"
            transparent
            opacity={0.78}
            side={THREE.DoubleSide}
            depthWrite={false}
            toneMapped={false}
          />
        </mesh>
        <mesh rotation={[Math.PI / 2, 0, 0]}>
          <cylinderGeometry args={[0.18, 0.3, 1, 8]} />
          <meshBasicMaterial
            ref={powerCoreMatRef}
            color="#ffffff"
            transparent
            opacity={0.9}
            depthWrite={false}
            toneMapped={false}
          />
        </mesh>
      </group>

      {/* Ground contact shadow under rhino for crisp jump readability */}
      <mesh
        ref={shadowRef}
        position={[0, 0.035, 0]}
        rotation={[-Math.PI / 2, 0, 0]}>
        <circleGeometry args={[1.22, 16]} />
        <meshBasicMaterial color="#3d220e" transparent opacity={0.48} depthWrite={false} />
      </mesh>

      {/* Player Hero (2.5D Directional Animated Sprite OR classic 3D model inside the 3D world!) */}
      {spriteMode === '2d' ? (
        <HeroSprite25D
          animRefs={rhinoAnimRefs}
          animal={activeAnimal}
          isMenu={gameState.status === 'START'}
        />
      ) : (
        <RhinoModel animRefs={rhinoAnimRefs} skin={activeSkin} animal={activeAnimal} />
      )}

      {/* Adorable 3D Flying Companion Pet orbiting beside the player */}
      <MiniCompanionPet playerPosRef={simRef} />

      {/* Live Multiplayer Rival Animals racing alongside on the exact same seeded track! */}
      {rivalsRef &&
        rivalRoster.map((rival) => (
          <RivalRhinoSlot
            key={rival.playerId}
            playerId={rival.playerId}
            skin={getSkinById(rival.skinId)}
            animal={rival.animalId ?? 'rhino'}
            spriteMode={spriteMode}
            rivalsRef={rivalsRef}
            playerDistRef={simRef}
          />
        ))}

      {/* Instanced flying debris chunks */}
      <instancedMesh
        ref={debrisMeshRef}
        args={[undefined, undefined, DEBRIS_MAX]}
        castShadow
        frustumCulled={false}>
        <boxGeometry args={[1, 1, 1]} />
        <meshStandardMaterial roughness={0.78} flatShading />
      </instancedMesh>

      {/* Instanced hoof & landing dust puffs */}
      <instancedMesh
        ref={dustMeshRef}
        args={[undefined, undefined, DUST_MAX]}
        frustumCulled={false}>
        <icosahedronGeometry args={[1, 0]} />
        <meshStandardMaterial roughness={0.95} flatShading transparent opacity={0.78} />
      </instancedMesh>

      {/* Instanced Stampede / Surge wind speed lines */}
      <instancedMesh
        ref={speedLineMeshRef}
        args={[undefined, undefined, SPEEDLINE_MAX]}
        frustumCulled={false}>
        <boxGeometry args={[1, 1, 1]} />
        <meshBasicMaterial transparent opacity={0.82} toneMapped={false} />
      </instancedMesh>

      {/* Instanced drifting sunlit dust / twilight firefly motes (skipped on ultra-light phones) */}
      {!isUltra && (
        <instancedMesh
          ref={moteMeshRef}
          args={[undefined, undefined, MOTE_MAX]}
          frustumCulled={false}>
          <octahedronGeometry args={[1, 0]} />
          <meshBasicMaterial ref={moteMatRef} color="#fff1be" transparent opacity={0.62} />
        </instancedMesh>
      )}
    </group>
  );
}

function RivalRhinoSlot({
  playerId,
  skin,
  animal,
  spriteMode = '2d',
  rivalsRef,
  playerDistRef,
}: {
  playerId: string;
  skin: RhinoSkinDef;
  animal: AnimalId;
  spriteMode?: '2d' | '3d';
  rivalsRef: MutableRefObject<Map<string, RivalTelemetry>>;
  playerDistRef: MutableRefObject<{distance: number}>;
}) {
  const animRefs = useRef<RhinoAnimRefs>({
    root: null,
    body: null,
    head: null,
    legFL: null,
    legFR: null,
    legBL: null,
    legBR: null,
    tail: null,
    earL: null,
    earR: null,
    hornMain: null,
    hornSmall: null,
    bodyMat: null,
    darkMat: null,
    aura: null,
    nitroFlame: null,
    light: null,
  });
  const markerRef = useRef<THREE.Mesh>(null);
  const smoothPos = useRef({x: 0, y: 0, z: -4, yaw: 0, flip: 0});

  useFrame(({clock}, delta) => {
    const dt = Math.min(delta, 0.05);
    const data = rivalsRef.current.get(playerId);
    const r = animRefs.current;
    if (!r.root) return;

    if (!data || Date.now() - data.updatedAt > 9000) {
      r.root.visible = false;
      if (markerRef.current) markerRef.current.visible = false;
      return;
    }

    const targetZ = -(data.distance - playerDistRef.current.distance) / 0.48;
    const inRange = !data.ended && targetZ > -92 && targetZ < 16;
    r.root.visible = inRange;
    if (markerRef.current) markerRef.current.visible = inRange;
    if (!inRange) return;

    smoothPos.current.x = approach(smoothPos.current.x, data.x, 12, dt);
    smoothPos.current.y = approach(smoothPos.current.y, data.y, 14, dt);
    smoothPos.current.z = approach(smoothPos.current.z, targetZ, 10, dt);
    smoothPos.current.yaw = approach(smoothPos.current.yaw, data.reverse ? Math.PI : 0, 12, dt);
    if (data.flipping) {
      smoothPos.current.flip += dt * 13.5;
    } else {
      smoothPos.current.flip = approach(smoothPos.current.flip, 0, 14, dt);
    }

    const t = clock.getElapsedTime();
    r.root.position.set(smoothPos.current.x, smoothPos.current.y, smoothPos.current.z);
    if (r.body) {
      r.body.rotation.y = smoothPos.current.yaw;
      r.body.rotation.x = smoothPos.current.flip;
    }
    const sw = Math.sin(t * (data.reverse ? -14 : 14)) * 0.65;
    if (r.legFL) r.legFL.rotation.x = sw;
    if (r.legBR) r.legBR.rotation.x = sw;
    if (r.legFR) r.legFR.rotation.x = -sw;
    if (r.legBL) r.legBL.rotation.x = -sw;
    if (r.aura) r.aura.visible = data.stampede;
    if (r.nitroFlame) {
      r.nitroFlame.visible = Boolean(data.farting);
      if (data.farting) {
        const sc = 0.9 + Math.sin(t * 26) * 0.25;
        r.nitroFlame.scale.set(sc, sc, sc * 1.2);
      }
    }

    if (markerRef.current) {
      markerRef.current.position.set(
        smoothPos.current.x,
        smoothPos.current.y + 3.05 + Math.sin(t * 5) * 0.14,
        smoothPos.current.z,
      );
      markerRef.current.rotation.y = t * 2.5;
    }
  });

  return (
    <group>
      {spriteMode === '2d' ? (
        <HeroSprite25D animRefs={animRefs} animal={animal} />
      ) : (
        <RhinoModel animRefs={animRefs} skin={skin} animal={animal} />
      )}
      <mesh ref={markerRef} visible={false}>
        <octahedronGeometry args={[0.35, 0]} />
        <meshBasicMaterial color="#38bdf8" toneMapped={false} />
      </mesh>
    </group>
  );
}

function getAnimalBaseColors(animal: AnimalId, skin: RhinoSkinDef): {body: string; dark: string} {
  if (isPupVehicle(animal)) {
    switch (animal) {
      case 'pup_police':
        return {body: '#1d4ed8', dark: '#1e3a8a'};
      case 'pup_fire':
        return {body: '#dc2626', dark: '#991b1b'};
      case 'pup_pilot':
        return {body: '#ec4899', dark: '#9d174d'};
      case 'pup_builder':
        return {body: '#f59e0b', dark: '#1e293b'};
      case 'pup_eco':
        return {body: '#16a34a', dark: '#14532d'};
      default:
        return {body: '#ea580c', dark: '#1e293b'};
    }
  }
  if (skin.id !== 'classic' || animal === 'rhino') {
    return {body: skin.body, dark: skin.dark};
  }
  switch (animal) {
    case 'wolf':
      return {body: '#64748b', dark: '#334155'};
    case 'trex':
      return {body: '#15803d', dark: '#14532d'};
    case 'triceratops':
      return {body: '#0f766e', dark: '#115e59'};
    case 'stego':
      return {body: '#0369a1', dark: '#1e3a8a'};
    case 'lion':
      return {body: '#d97706', dark: '#78350f'};
    default:
      return {body: skin.body, dark: skin.dark};
  }
}

function updateRhinoVisuals(
  r: RhinoAnimRefs,
  shadow: THREE.Mesh | null,
  s: {
    rhinoX: number;
    rhinoY: number;
    stridePhase: number;
    squashY: number;
    invulnTimer: number;
    stampedeActive: boolean;
    surgeTimer: number;
    grounded: boolean;
    rhinoVy: number;
    flipping: boolean;
    flipAngle: number;
    reverseYaw: number;
    fartVisualTimer: number;
  },
  tClock: number,
  steerSmoothed: number,
  activeRun: boolean,
  skin: RhinoSkinDef,
  animal: AnimalId,
) {
  if (r.root) {
    r.root.position.set(s.rhinoX, s.rhinoY, 0);
    const blinkVisible =
      s.invulnTimer <= 0 || Math.floor(s.invulnTimer * 14) % 2 === 0;
    r.root.visible = blinkVisible;
  }

  if (r.body) {
    const invSqrt = 1 / Math.sqrt(Math.max(0.5, s.squashY));
    r.body.scale.set(invSqrt, s.squashY, invSqrt);
    r.body.rotation.z = -steerSmoothed * 0.19;
    r.body.rotation.y = s.reverseYaw - steerSmoothed * 0.21;
    const bob = s.grounded ? Math.abs(Math.sin(s.stridePhase)) * (activeRun ? 0.12 : 0.05) : 0;
    r.body.position.y = bob;
    const airPitch = !s.grounded ? THREE.MathUtils.clamp(s.rhinoVy * 0.02, -0.25, 0.28) : 0;
    r.body.rotation.x =
      (s.flipping ? -s.flipAngle : airPitch) +
      (s.stampedeActive ? -0.1 : s.surgeTimer > 0 ? -0.05 : 0);
  }

  if (r.head) {
    r.head.rotation.x = s.stampedeActive
      ? -0.46
      : s.surgeTimer > 0
        ? -0.22
        : -0.06 + Math.sin(s.stridePhase * 2) * 0.04;
  }

  if (isPupVehicle(animal)) {
    // Spin rescue vehicle wheels continuously + spin helicopter rotor / hovercraft fan!
    const wheelSpin = -s.stridePhase * 1.4;
    if (r.legFL) r.legFL.rotation.x = wheelSpin;
    if (r.legFR) r.legFR.rotation.x = wheelSpin;
    if (r.legBL) r.legBL.rotation.x = wheelSpin;
    if (r.legBR) r.legBR.rotation.x = wheelSpin;
    if (r.tail) {
      if (animal === 'pup_pilot') r.tail.rotation.y = tClock * 18;
      else r.tail.rotation.z = tClock * 18;
    }
  } else {
    const swingAmp = s.grounded ? (activeRun ? 0.72 : 0.42) : 0.35;
    const sw = Math.sin(s.stridePhase) * swingAmp;
    if (r.legFL) r.legFL.rotation.x = sw;
    if (r.legBR) r.legBR.rotation.x = sw;
    if (r.legFR) r.legFR.rotation.x = -sw;
    if (r.legBL) r.legBL.rotation.x = -sw;
    if (r.tail) r.tail.rotation.z = Math.sin(tClock * 12) * 0.28;
  }

  if (r.earL) r.earL.rotation.z = Math.sin(tClock * 9) * 0.08;
  if (r.earR) r.earR.rotation.z = -Math.sin(tClock * 9 + 1) * 0.08;

  if (r.hornMain) {
    r.hornMain.emissiveIntensity = s.stampedeActive
      ? 2.2
      : s.surgeTimer > 0
        ? Math.max(0.8, skin.hornEmissiveBase)
        : skin.hornEmissiveBase;
    r.hornMain.color.set(s.stampedeActive ? '#ffe97d' : skin.horn);
    r.hornMain.emissive.set(s.stampedeActive ? '#ffaa00' : skin.hornEmissive);
  }
  if (r.hornSmall) {
    r.hornSmall.emissiveIntensity = s.stampedeActive
      ? 1.8
      : s.surgeTimer > 0
        ? Math.max(0.6, skin.hornEmissiveBase * 0.8)
        : skin.hornEmissiveBase * 0.8;
    r.hornSmall.color.set(s.stampedeActive ? '#ffe97d' : skin.horn);
    r.hornSmall.emissive.set(s.stampedeActive ? '#ffaa00' : skin.hornEmissive);
  }
  const baseCols = getAnimalBaseColors(animal, skin);
  if (r.bodyMat) {
    r.bodyMat.color.set(s.stampedeActive ? '#f5b832' : baseCols.body);
    r.bodyMat.emissive.set(s.stampedeActive ? '#b56e00' : skin.bodyEmissive);
    r.bodyMat.emissiveIntensity = s.stampedeActive ? 0.45 : skin.bodyEmissiveBase;
  }
  if (r.darkMat) {
    r.darkMat.color.set(s.stampedeActive ? '#ff9f1c' : baseCols.dark);
  }
  if (r.aura) {
    r.aura.visible = s.stampedeActive;
    if (s.stampedeActive) {
      r.aura.rotation.y = tClock * 4.5;
      r.aura.rotation.x = tClock * 2.2;
      const pulse = 1 + Math.sin(tClock * 16) * 0.08;
      r.aura.scale.set(pulse, pulse, pulse * 1.15);
    }
  }
  if (r.nitroFlame) {
    const showNitro = s.fartVisualTimer > 0 || s.stampedeActive;
    r.nitroFlame.visible = showNitro;
    if (showNitro) {
      const fPulse = 0.85 + Math.sin(tClock * 28) * 0.28;
      r.nitroFlame.scale.set(fPulse, fPulse, fPulse * 1.25);
      r.nitroFlame.rotation.z = tClock * 10;
    }
  }
  if (r.light) {
    r.light.intensity = s.stampedeActive ? 28 : s.surgeTimer > 0 ? 12 : 0;
  }

  if (shadow) {
    shadow.position.set(s.rhinoX, 0.035, 0);
    const sc = Math.max(0.42, 1 - s.rhinoY * 0.14);
    shadow.scale.set(sc, sc * 1.38, 1);
  }
}

function canCreateWebGLContext(): boolean {
  if (typeof document === 'undefined') return true;
  try {
    const probe = document.createElement('canvas');
    probe.width = 1;
    probe.height = 1;
    const gl = probe.getContext('webgl2');
    if (!gl) return false;
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    probe.width = 0;
    probe.height = 0;
    return true;
  } catch {
    return false;
  }
}

function WebGlUnavailableFallback() {
  return (
    <div
      role="alert"
      className="w-full h-full flex items-center justify-center bg-[#2e180c] text-amber-100 p-6 text-center text-sm">
      3D graphics unavailable on this device or browser tab.
    </div>
  );
}

const WEBGL_CONTEXT_ERROR_RE = /webgl2? context/i;

class CanvasErrorBoundary extends Component<
  {children: React.ReactNode},
  {error: Error | null}
> {
  state: {error: Error | null} = {error: null};

  static getDerivedStateFromError(error: Error) {
    return {error};
  }

  componentDidCatch(error: Error) {
    if (WEBGL_CONTEXT_ERROR_RE.test(error?.message ?? '')) {
      console.error(error);
    }
  }

  render() {
    if (this.state.error) {
      if (!WEBGL_CONTEXT_ERROR_RE.test(this.state.error.message ?? '')) {
        throw this.state.error;
      }
      return <WebGlUnavailableFallback />;
    }
    return this.props.children;
  }
}

function CanvasSleepInvalidator({
  status,
  visible,
}: {
  readonly status: GameState['status'];
  readonly visible: boolean;
}) {
  const invalidate = useThree((state) => state.invalidate);
  const gl = useThree((state) => state.gl);
  const frameloop = useThree((state) => state.frameloop);

  useEffect(() => {
    if (!visible || frameloop === 'never' || typeof invalidate !== 'function') {
      return;
    }
    if (status === 'PAUSED') invalidate();
    const canvas = gl?.domElement;
    if (!canvas?.addEventListener) return;
    const onRestore = () => invalidate();
    canvas.addEventListener('webglcontextrestored', onRestore);
    return () => canvas.removeEventListener('webglcontextrestored', onRestore);
  }, [frameloop, gl, invalidate, status, visible]);

  return null;
}

/** Main Game component wrapping the R3F Canvas, Rapier Physics, lighting & Bloom. */
export function Game({
  gameState,
  setGameState,
  gameStateRef,
  externalInputRef,
  touchRef,
  isPausedOverlay,
  assistOnRef,
  bestScoreRef,
  graphicsQuality,
  spriteMode = '2d',
  activeAnimal,
  activeSkin,
  activeWorld,
  trackSeed,
  raceGoalMeters = 0,
  arcadeMode = false,
  arcadeStages,
  arcadeBots,
  onArcadeStandings,
  onArcadeWorldAdvance,
  onArcadeVictory,
  rivalsRef,
  rivalRoster,
  lightningSlowTrigger = 0,
  incomingPower = null,
  playerPowerTrigger = null,
  onFartSabotage,
  onLiveTelemetry,
  onMissionEvent,
  stampedeDuration,
  magnetDuration,
  fruitFuryGain,
  reviveTrigger,
  onEarnFruits,
  onHudUpdate,
  onSpawnPopup,
  onTogglePause,
  onToggleSfxMute,
}: {
  gameState: GameState;
  setGameState: React.Dispatch<React.SetStateAction<GameState>>;
  gameStateRef: MutableRefObject<GameState>;
  externalInputRef?: MutableRefObject<InputSnapshot>;
  touchRef: MutableRefObject<TouchState>;
  isPausedOverlay: boolean;
  assistOnRef: MutableRefObject<boolean>;
  bestScoreRef: MutableRefObject<number>;
  graphicsQuality: 'ultra' | 'low' | 'high';
  spriteMode?: '2d' | '3d';
  activeAnimal: AnimalId;
  activeSkin: RhinoSkinDef;
  activeWorld: WorldThemeDef;
  trackSeed: number;
  raceGoalMeters?: number;
  arcadeMode?: boolean;
  arcadeStages?: ArcadeStageDef[];
  arcadeBots?: ArcadeBotDef[];
  onArcadeStandings?: (
    standings: Array<{
      playerId: string;
      nickname: string;
      emoji: string;
      distance: number;
      isMe: boolean;
    }>,
  ) => void;
  onArcadeWorldAdvance?: (
    nextWorldId: WorldThemeId,
    nextStageIdx: number,
    stageBonusFruits: number,
  ) => void;
  onArcadeVictory?: (
    finalScore: number,
    totalDistance: number,
    grandPrizeFruits: number,
    standings?: Array<{
      playerId: string;
      nickname: string;
      emoji: string;
      distance: number;
      isMe: boolean;
    }>,
  ) => void;
  rivalsRef?: MutableRefObject<Map<string, RivalTelemetry>>;
  rivalRoster: Array<{playerId: string; nickname: string; skinId: RhinoSkinId; animalId?: AnimalId}>;
  lightningSlowTrigger?: number;
  incomingPower?: {
    seq: number;
    kind: string;
    fromNickname: string;
    emoji: string;
    name: string;
  } | null;
  playerPowerTrigger?: {
    seq: number;
    slot: 1 | 2;
    def: RivalPowerDef;
  } | null;
  onFartSabotage?: () => void;
  onLiveTelemetry?: (snap: {
    x: number;
    y: number;
    distance: number;
    score: number;
    hearts: number;
    stampede: boolean;
    flipping?: boolean;
    reverse?: boolean;
    farting?: boolean;
    ended: boolean;
    finished?: boolean;
    finishTimeSec?: number;
  }, force?: boolean) => void;
  onMissionEvent?: (metric: MissionMetric, delta: number) => void;
  stampedeDuration: number;
  magnetDuration: number;
  fruitFuryGain: number;
  reviveTrigger: number;
  onEarnFruits: (amount: number) => void;
  onHudUpdate: (snap: RunnerHudSnapshot) => void;
  onSpawnPopup: (popup: FloatingPopup) => void;
  onTogglePause: () => void;
  onToggleSfxMute: () => void;
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const inputRef = useInput(containerRef, {enabled: true, externalInputRef});
  const [webGlAvailable, setWebGlAvailable] = useState(canCreateWebGLContext);
  const isPageVisible = usePageVisibility();
  const pgWindow =
    typeof window !== 'undefined' ? (window as PlaygroundWindow) : undefined;
  const isHeadlessRenderThrottled =
    pgWindow?.__PLAYGROUND_RENDER_ON_CAPTURE__ === true ||
    typeof pgWindow?.__PLAYGROUND_WRAP_WEBGL_RENDERER__ === 'function';

  const createGlRenderer = useCallback(
    (arg: HTMLCanvasElement | OffscreenCanvas | Record<string, unknown>) => {
      try {
        const isCanvas =
          arg instanceof HTMLCanvasElement ||
          (typeof OffscreenCanvas !== 'undefined' && arg instanceof OffscreenCanvas);
        const defaultProps: Record<string, unknown> = isCanvas
          ? {canvas: arg}
          : (arg as Record<string, unknown>);
        const canvasEl =
          defaultProps.canvas instanceof HTMLCanvasElement
            ? defaultProps.canvas
            : undefined;
        const context =
          !defaultProps.context && canvasEl
            ? (canvasEl.getContext('webgl2', {
                alpha: false,
                antialias: false,
                powerPreference: 'high-performance',
                preserveDrawingBuffer: false,
              }) ?? undefined)
            : undefined;
        const renderer = new THREE.WebGLRenderer({
          ...defaultProps,
          ...(context ? {context} : {}),
          alpha: false,
          antialias: false,
          powerPreference: 'high-performance',
          preserveDrawingBuffer: false,
        });
        renderer.toneMapping = THREE.ACESFilmicToneMapping;
        renderer.toneMappingExposure = 1.05;
        return renderer;
      } catch (err) {
        console.error(err);
        setWebGlAvailable(false);
        throw err;
      }
    },
    [],
  );

  return (
    <div ref={containerRef} className="w-full h-full canvas-wrapper">
      {webGlAvailable ? (
        <CanvasErrorBoundary>
          <Canvas
            frameloop={
              !isPageVisible
                ? 'never'
                : isPausedOverlay && !isHeadlessRenderThrottled
                  ? 'demand'
                  : 'always'
            }
            shadows={graphicsQuality === 'high'}
            dpr={graphicsQuality === 'ultra' ? 0.7 : graphicsQuality === 'low' ? 1 : [1, 1.25]}
            camera={INITIAL_CAMERA}
            gl={createGlRenderer}
            style={{width: '100%', height: '100%'}}>
            <color attach="background" args={[getConfig('backgroundColor')]} />
            <CanvasSleepInvalidator status={gameState.status} visible={isPageVisible} />
            <Suspense fallback={null}>
              <Scene
                gameState={gameState}
                setGameState={setGameState}
                inputRef={inputRef}
                touchRef={touchRef}
                gameStateRef={gameStateRef}
                isPausedOverlay={isPausedOverlay}
                assistOnRef={assistOnRef}
                bestScoreRef={bestScoreRef}
                graphicsQuality={graphicsQuality}
                spriteMode={spriteMode}
                activeAnimal={activeAnimal}
                activeSkin={activeSkin}
                activeWorld={activeWorld}
                trackSeed={trackSeed}
                raceGoalMeters={raceGoalMeters}
                arcadeMode={arcadeMode}
                arcadeStages={arcadeStages}
                arcadeBots={arcadeBots}
                onArcadeStandings={onArcadeStandings}
                onArcadeWorldAdvance={onArcadeWorldAdvance}
                onArcadeVictory={onArcadeVictory}
                rivalsRef={rivalsRef}
                rivalRoster={rivalRoster}
                lightningSlowTrigger={lightningSlowTrigger}
                incomingPower={incomingPower}
                playerPowerTrigger={playerPowerTrigger}
                onFartSabotage={onFartSabotage}
                onLiveTelemetry={onLiveTelemetry}
                onMissionEvent={onMissionEvent}
                stampedeDuration={stampedeDuration}
                magnetDuration={magnetDuration}
                fruitFuryGain={fruitFuryGain}
                reviveTrigger={reviveTrigger}
                onEarnFruits={onEarnFruits}
                onHudUpdate={onHudUpdate}
                onSpawnPopup={onSpawnPopup}
                onTogglePause={onTogglePause}
                onToggleSfxMute={onToggleSfxMute}
              />

              {graphicsQuality === 'high' && (
                <EffectComposer multisampling={0}>
                  <Bloom
                    luminanceThreshold={1.08}
                    luminanceSmoothing={0.85}
                    intensity={0.42}
                    mipmapBlur
                  />
                </EffectComposer>
              )}
            </Suspense>
          </Canvas>
        </CanvasErrorBoundary>
      ) : (
        <WebGlUnavailableFallback />
      )}
    </div>
  );
}

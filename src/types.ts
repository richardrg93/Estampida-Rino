// tslint:disable
/* eslint-disable */
/** 3D Vector. */
export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

/** 3D Position as a tuple. */
export type Position3D = [number, number, number];

/** Represents an object in the 3D scene. */
export interface Entity3D {
  id: string | number;
  type?: string;
  position: Vec3 | Position3D;
  rotation?: Vec3 | Position3D;
  scale?: Vec3 | Position3D;
  velocity?: Vec3;
  active?: boolean;
  [key: string]: any;
}

/** Represents a particle in a particle system. */
export interface Particle {
  id: string | number;
  position: Vec3 | Position3D;
  velocity?: Vec3 | Position3D;
  life: number;
  maxLife: number;
  color?: string;
  size?: number;
  [key: string]: any;
}

export type FruitVariant =
  | 'berry'
  | 'watermelon'
  | 'banana'
  | 'pineapple'
  | 'rainbow';

/** Runner obstacle & prop categories. */
export type ObstacleKind =
  | 'crate'
  | 'fence'
  | 'tent'
  | 'campGate'
  | 'sandstone'
  | 'boulder'
  | 'boulderGiant'
  | 'mud'
  | 'barricade'
  | 'ramp'
  | 'trampoline'
  | 'fruit'
  | 'heartPickup'
  | 'magnetPickup'
  | 'explorer'
  | 'jeep'
  | 'rollingBoulder'
  | 'worldPortal'
  | 'finishLine';

/** Time-of-day dynamic lighting phases. */
export type DayPhase = 'day' | 'sunset' | 'twilight';

/** Floating world-projected impact popup shown in HTML DOM. */
export interface FloatingPopup {
  id: number;
  text: string;
  subText?: string;
  xPct: number;
  yPct: number;
  tone: 'gold' | 'wood' | 'danger' | 'surge';
}

/** Active world obstacle tracked in mutable refs. */
export interface RunnerObstacle {
  id: number;
  kind: ObstacleKind;
  x: number;
  y: number;
  z: number;
  halfW: number;
  halfH: number;
  halfD: number;
  rotY: number;
  scale: number;
  smashed: boolean;
  hitPlayer: boolean;
  hasCampfire?: boolean;
  campfireSide?: number;
  gauntletStart?: boolean;
  gauntletEnd?: boolean;
  launched?: boolean;
  vx?: number;
  vy?: number;
  vz?: number;
  spinX?: number;
  spinZ?: number;
  moveDir?: number;
  moveSpeed?: number;
  fruitKind?: FruitVariant;
  [key: string]: any;
}

/** Snapshot pushed from Game to App on discrete changes or throttled HUD ticks. */
export interface RunnerHudSnapshot {
  score: number;
  distance: number;
  bestScore: number;
  hearts: number;
  maxHearts: number;
  combo: number;
  comboTimerNorm: number;
  fury: number; // 0..100
  stampedeActive: boolean;
  stampedeTimerNorm: number; // 0..1
  magnetRemaining: number; // seconds remaining (0 when inactive)
  surgeActive: boolean;
  dayPhase: DayPhase;
  countdownText: string; // '' when running
  toastText: string;
  toastTone: 'gold' | 'wood' | 'danger' | 'info';
  toastSeq: number;
  smashedCount: number;
  runFruits: number;
  revivedUsed: boolean;
  shieldActive: boolean;
  finishedRace: boolean;
  reverseActive: boolean;
  fartDashCooldown: number; // 0 when ready
  canFlipNow: boolean;
  arcadeStageIndex: number; // 0..4 in Arcade mode
  arcadeStageDist: number; // meters run inside current stage
  arcadeStageGoal: number; // meters required for current stage (0 when not Arcade)
}

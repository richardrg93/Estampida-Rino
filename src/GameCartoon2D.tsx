import React, {useEffect, useRef} from 'react';
import {
  drawCartoonHero,
  drawCartoonObstacle,
  drawCartoonPet,
  drawCartoonTree,
} from './components/CartoonSprites';
import {createSeededRng} from './components/SavannaModels';
import {getConfig} from './constants';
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
import {haptics} from './utils/haptics';
import {gameAudio, type GameState} from './utils/helper';
import type {MissionMetric} from './utils/missions';
import type {RivalTelemetry} from './utils/multiplayer';
import {
  ARCADE_STAGES,
  getSkinById,
  type AnimalId,
  type RhinoSkinDef,
  type RhinoSkinId,
  type WorldThemeDef,
  type WorldThemeId,
} from './utils/shop';

const LANE_X = [-3.6, 0, 3.6] as const;

interface GameCartoon2DProps {
  gameState: GameState;
  setGameState: React.Dispatch<React.SetStateAction<GameState>>;
  gameStateRef: React.MutableRefObject<GameState>;
  externalInputRef?: React.MutableRefObject<InputSnapshot>;
  touchRef: React.MutableRefObject<TouchState>;
  isPausedOverlay: boolean;
  assistOnRef: React.MutableRefObject<boolean>;
  bestScoreRef: React.MutableRefObject<number>;
  graphicsQuality: 'ultra' | 'low' | 'high';
  activeAnimal: AnimalId;
  activeSkin: RhinoSkinDef;
  activeWorld: WorldThemeDef;
  trackSeed: number;
  raceGoalMeters?: number;
  arcadeMode?: boolean;
  onArcadeWorldAdvance?: (
    nextWorldId: WorldThemeId,
    nextStageIdx: number,
    stageBonusFruits: number,
  ) => void;
  onArcadeVictory?: (
    finalScore: number,
    totalDistance: number,
    grandPrizeFruits: number,
  ) => void;
  rivalsRef?: React.MutableRefObject<Map<string, RivalTelemetry>>;
  rivalRoster: Array<{
    playerId: string;
    nickname: string;
    skinId: RhinoSkinId;
    animalId?: AnimalId;
  }>;
  lightningSlowTrigger?: number;
  onFartSabotage?: () => void;
  onLiveTelemetry?: (
    snap: {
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
    },
    force?: boolean,
  ) => void;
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

function isDestructible(kind: ObstacleKind): boolean {
  return (
    kind === 'crate' ||
    kind === 'fence' ||
    kind === 'tent' ||
    kind === 'campGate' ||
    kind === 'sandstone'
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

/**
 * Crisp 60 FPS 2D Cartoon 3-Lane Perspective Runner!
 * Shares 100% feature parity with 3D Game.tsx (Arcade Portals, Multiplayer 20m rubber-band,
 * 6 Rescue Pup Vehicles, 5 Worlds, Flips, Reverse, Nitro Turbo, Missions & Revive).
 */
export function GameCartoon2D(props: GameCartoon2DProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const inputRef = useInput(containerRef, {
    enabled: true,
    externalInputRef: props.externalInputRef,
  });

  // Always keep latest props accessible inside requestAnimationFrame without recreating the loop
  const propsRef = useRef(props);
  propsRef.current = props;

  const simRef = useRef({
    rhinoX: 0,
    rhinoY: 0,
    rhinoVy: 0,
    steerSmoothed: 0,
    grounded: true,
    coyoteTimer: 0,
    jumpBuffer: 0,
    speed: getConfig('baseSpeed'),
    distance: 0,
    scoreFloat: 0,
    hearts:
      getConfig('startingLives') +
      (props.activeAnimal === 'rhino' || props.activeAnimal === 'pup_aqua' ? 1 : 0),
    maxHearts:
      getConfig('startingLives') +
      (props.activeAnimal === 'rhino' || props.activeAnimal === 'pup_aqua' ? 1 : 0),
    shieldActive: props.activeAnimal === 'stego' || props.activeAnimal === 'pup_fire',
    finishedRace: false,
    flipping: false,
    flipAngle: 0,
    flippedThisJump: false,
    reverseActive: false,
    wasReversePressed: false,
    lastReverseTap: 0,
    nitroVisualTimer: 0,
    nitroDashCooldown: 0,
    lightningSlowTimer: 0,
    invulnTimer: 0,
    combo: 1,
    comboTimer: 0,
    fury: 0,
    stampedeActive: false,
    stampedeTimer: 0,
    magnetTimer: 0,
    surgeTimer: 0,
    shakeTime: 0,
    shakeAmp: 0,
    smashedCount: 0,
    runFruits: 0,
    revivedUsed: false,
    countdown: 1.4,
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
    roadScroll: 0,
    nextWaveZ: -38,
    waveCount: 0,
    nextObsId: 1,
    nextPopupId: 1,
    finishSpawned: false,
    arcadeStageIdx: 0,
    arcadeStageStartDist: 0,
    arcadePortalSpawned: false,
    raceStartMs: 0,
    lastMissionDistStep: 0,
  });

  const obstaclesRef = useRef<RunnerObstacle[]>([]);
  const particlesRef = useRef<
    Array<{x: number; y: number; vx: number; vy: number; life: number; maxLife: number; color: string; r: number}>
  >([]);
  const rngRef = useRef<() => number>(createSeededRng(props.trackSeed || 1337));

  // Lightning sabotage trigger
  const lastLightningRef = useRef(props.lightningSlowTrigger ?? 0);
  useEffect(() => {
    const trig = props.lightningSlowTrigger ?? 0;
    if (trig === lastLightningRef.current) return;
    lastLightningRef.current = trig;
    const s = simRef.current;
    if (s.ended || s.stampedeActive) return;
    s.lightningSlowTimer = 1.6;
    s.shakeTime = 0.45;
    s.shakeAmp = 14;
    gameAudio.playChiptuneExplosion();
    haptics.hurt();
    s.toastText = '⚡ ¡TE CAYÓ UN RAYO!';
    s.toastTone = 'danger';
    s.toastSeq++;
  }, [props.lightningSlowTrigger]);

  // Revive trigger
  const lastReviveRef = useRef(props.reviveTrigger);
  useEffect(() => {
    if (props.reviveTrigger === lastReviveRef.current) return;
    lastReviveRef.current = props.reviveTrigger;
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
    obstaclesRef.current = obstaclesRef.current.filter(
      (o) => !(isHazard(o.kind) && o.z > -18 && o.z < 6),
    );
    gameAudio.playPowerupChime();
    haptics.stampede();
    s.toastText = '¡REVIVIDO! +2 CORAZONES';
    s.toastTone = 'gold';
    s.toastSeq++;
  }, [props.reviveTrigger]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const makeObs = (
      kind: ObstacleKind,
      x: number,
      z: number,
      extra?: Partial<RunnerObstacle>,
    ): RunnerObstacle => {
      let fruitKind = extra?.fruitKind;
      if (kind === 'fruit' && !fruitKind) {
        const r = rngRef.current();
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
        id: simRef.current.nextObsId++,
        kind,
        fruitKind,
        x,
        y: 0,
        z,
        halfW: kind === 'mud' ? 1.65 : kind === 'fence' || kind === 'barricade' ? 1.5 : 1.0,
        halfH: kind === 'boulderGiant' ? 1.55 : 1.05,
        halfD: 1.0,
        rotY: 0,
        scale: 1,
        smashed: false,
        hitPlayer: false,
        ...extra,
      };
    };

    const spawnBurst = (sx: number, sy: number, color: string, count = 10) => {
      for (let i = 0; i < count; i++) {
        const a = Math.random() * Math.PI * 2;
        const sp = 60 + Math.random() * 190;
        particlesRef.current.push({
          x: sx,
          y: sy,
          vx: Math.cos(a) * sp,
          vy: Math.sin(a) * sp - 60,
          life: 0,
          maxLife: 0.38 + Math.random() * 0.25,
          color,
          r: 4 + Math.random() * 5,
        });
      }
    };

    const emitPopup = (
      xPct: number,
      yPct: number,
      text: string,
      tone: FloatingPopup['tone'],
      subText?: string,
    ) => {
      propsRef.current.onSpawnPopup({
        id: simRef.current.nextPopupId++,
        text,
        subText,
        xPct: Math.max(15, Math.min(85, xPct)),
        yPct: Math.max(22, Math.min(72, yPct)),
        tone,
      });
    };

    const spawnWave = (zBase: number) => {
      const s = simRef.current;
      const rand = rngRef.current;
      const wid = propsRef.current.activeWorld.id;
      const waveIdx = s.waveCount++;
      const added: RunnerObstacle[] = [];
      const destrPool: ObstacleKind[] = ['crate', 'fence', 'tent', 'sandstone'];
      const pickDestr = () => destrPool[Math.floor(rand() * destrPool.length)];
      const hazPool: ObstacleKind[] =
        wid === 'savanna'
          ? s.distance > 360
            ? ['boulder', 'mud', 'barricade']
            : ['boulder', 'mud']
          : ['boulder', 'boulderGiant', 'mud', 'barricade'];
      const pickHaz = () => hazPool[Math.floor(rand() * hazPool.length)];

      if (waveIdx === 0) {
        added.push(makeObs('crate', 0, zBase));
        added.push(makeObs('fruit', 0, zBase - 5));
      } else {
        const roll = rand();
        let spawnedDyn = false;
        if (roll < 0.22) {
          const lane = Math.floor(rand() * 3);
          const tramp = rand() < 0.55;
          added.push(makeObs(tramp ? 'trampoline' : 'ramp', LANE_X[lane], zBase));
          if (tramp) {
            added.push(makeObs('fruit', LANE_X[lane], zBase - 6, {y: 2.3}));
            added.push(makeObs('fruit', LANE_X[lane], zBase - 11, {y: 3.1}));
            added.push(makeObs('fruit', LANE_X[lane], zBase - 16, {y: 2.3}));
          } else {
            added.push(makeObs('fruit', LANE_X[lane], zBase - 7.5));
          }
          const hk = rand() > 0.5 ? 'barricade' : 'mud';
          added.push(makeObs(hk, LANE_X[lane], zBase - 11));
          added.push(makeObs(hk, LANE_X[(lane + 1) % 3], zBase - 11));
        } else if (roll < 0.55) {
          const hl = Math.floor(rand() * 3);
          added.push(makeObs(pickHaz(), LANE_X[hl], zBase));
          if (rand() > 0.25) added.push(makeObs(pickDestr(), LANE_X[(hl + 1) % 3], zBase));
          if (rand() > 0.28) added.push(makeObs('fruit', LANE_X[(hl + 2) % 3], zBase - 4));
        } else if (roll < 0.8) {
          const safe = Math.floor(rand() * 3);
          for (let l = 0; l < 3; l++) {
            if (l === safe) {
              if (rand() > 0.4) added.push(makeObs('fruit', LANE_X[l], zBase - 3));
            } else if (wid === 'savanna' && l === (safe + 2) % 3 && rand() < 0.65) {
              added.push(makeObs(pickDestr(), LANE_X[l], zBase));
            } else {
              added.push(makeObs(pickHaz(), LANE_X[l], zBase));
            }
          }
        } else {
          const canMove = (wid === 'savanna' && s.distance > 540) || wid !== 'savanna';
          if (canMove && rand() < 0.6) {
            spawnedDyn = true;
            const useJeep = wid === 'savanna' ? true : wid === 'snow' || wid === 'jungle' ? false : rand() < 0.48;
            const dir = rand() > 0.5 ? 1 : -1;
            added.push(
              makeObs(useJeep ? 'jeep' : 'rollingBoulder', dir > 0 ? -3.4 : 3.4, zBase - 4, {
                moveDir: dir,
                moveSpeed: useJeep ? 3.1 : 3.6,
              }),
            );
            added.push(makeObs('fruit', 0, zBase + 3));
          } else {
            const side = rand() > 0.5 ? 1 : -1;
            added.push(makeObs('crate', side * 3.6, zBase));
            added.push(makeObs('fruit', 0, zBase - 2));
            added.push(makeObs('tent', -side * 3.6, zBase - 8));
          }
        }

        if (!spawnedDyn && rand() < 0.26) {
          added.push(makeObs('explorer', LANE_X[Math.floor(rand() * 3)], zBase - 12));
        }
        const pRoll = rand();
        if (s.hearts < s.maxHearts && pRoll < 0.16) {
          added.push(makeObs('heartPickup', LANE_X[Math.floor(rand() * 3)], zBase - 14));
        } else if (s.magnetTimer <= 0 && pRoll >= 0.16 && pRoll < 0.27) {
          added.push(makeObs('magnetPickup', LANE_X[Math.floor(rand() * 3)], zBase - 14));
        }
      }

      obstaclesRef.current.push(...added);
    };

    // Seed initial lively cartoon vista
    obstaclesRef.current = [
      makeObs('crate', -3.6, -24),
      makeObs('fruit', 0, -28),
      makeObs('tent', 3.6, -34),
      makeObs('boulder', -3.6, -54),
      makeObs('ramp', 3.6, -64),
    ];

    const pushHud = (countdownText: string) => {
      const s = simRef.current;
      const p = propsRef.current;
      const intScore = Math.floor(s.scoreFloat);
      if (intScore > p.bestScoreRef.current) p.bestScoreRef.current = intScore;
      p.onHudUpdate({
        score: intScore,
        distance: Math.floor(s.distance),
        bestScore: p.bestScoreRef.current,
        hearts: s.hearts,
        maxHearts: s.maxHearts,
        combo: s.combo,
        comboTimerNorm: s.combo > 1 ? Math.max(0, Math.min(1, s.comboTimer / getConfig('comboWindow'))) : 0,
        fury: Math.max(0, Math.min(100, Math.round(s.fury))),
        stampedeActive: s.stampedeActive,
        stampedeTimerNorm: s.stampedeActive ? Math.max(0, Math.min(1, s.stampedeTimer / Math.max(1, p.stampedeDuration))) : 0,
        magnetRemaining: Math.ceil(s.magnetTimer),
        surgeActive: s.surgeTimer > 0,
        dayPhase: 'day' as DayPhase,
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
        fartDashCooldown: Math.ceil(s.nitroDashCooldown),
        canFlipNow: !s.grounded && !s.flippedThisJump,
        arcadeStageIndex: s.arcadeStageIdx,
        arcadeStageDist: p.arcadeMode ? Math.max(0, Math.floor(s.distance - s.arcadeStageStartDist)) : 0,
        arcadeStageGoal: p.arcadeMode ? (ARCADE_STAGES[s.arcadeStageIdx]?.goalMeters ?? 800) : 0,
      });
    };

    // Weather particles for 2D cartoon sky
    const weather = Array.from({length: 34}, () => ({
      x: Math.random(),
      y: Math.random(),
      sp: 0.4 + Math.random() * 0.8,
      sz: 2 + Math.random() * 3.5,
    }));

    let rafId = 0;
    let lastTime = performance.now();
    let elapsed = 0;

    const project = (wx: number, wy: number, wz: number, W: number, H: number) => {
      // wz: 0 at player, -95 at horizon
      const depth = Math.max(0.08, 1 + (-wz) * 0.052);
      const persp = 1 / depth;
      const horizonY = H * 0.34;
      const playerBaseY = H * 0.85;
      const sy = horizonY + (playerBaseY - horizonY) * persp - wy * 38 * persp;
      const roadHalfAtPlayer = Math.min(W * 0.44, 240);
      const sx = W * 0.5 + (wx / 5.4) * roadHalfAtPlayer * persp;
      return {sx, sy, scale: persp * (Math.min(W, 480) / 420)};
    };

    const tick = (now: number) => {
      rafId = window.requestAnimationFrame(tick);
      const dt = Math.min(0.05, (now - lastTime) / 1000);
      lastTime = now;
      elapsed += dt;

      const p = propsRef.current;
      const s = simRef.current;
      const status = p.gameStateRef.current.status;
      const isPlaying = status === 'PLAYING';
      const isStart = status === 'START';

      const actions = inputRef.current?.actions;
      if (actions) {
        if (actions.cancel && !s.wasCancelPressed && isPlaying) p.onTogglePause();
        s.wasCancelPressed = Boolean(actions.cancel);
        if (actions.mute && !s.wasMutePressed) p.onToggleSfxMute();
        s.wasMutePressed = Boolean(actions.mute);
      }

      // Resize canvas cleanly to DPR
      const rect = canvas.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, p.graphicsQuality === 'ultra' ? 1 : 1.5);
      const targetW = Math.max(1, Math.floor(rect.width * dpr));
      const targetH = Math.max(1, Math.floor(rect.height * dpr));
      if (canvas.width !== targetW || canvas.height !== targetH) {
        canvas.width = targetW;
        canvas.height = targetH;
      }
      const W = rect.width || 360;
      const H = rect.height || 640;

      if (!p.isPausedOverlay && isStart) {
        s.roadScroll += 8.5 * dt;
      }

      // --- GAMEPLAY UPDATE ---
      let countdownText = '';
      if (!p.isPausedOverlay && isPlaying && !s.ended) {
        const tState = p.touchRef.current;
        const kbLeft = Boolean(actions?.left);
        const kbRight = Boolean(actions?.right);
        const kbJump = Boolean(actions?.jump || actions?.up);
        const kbStampede = Boolean(actions?.stampede);
        const kbDown = Boolean(actions?.down);

        const tapJump = tState.taps.jump ?? 0;
        const jumpPressed = (kbJump && !s.wasJumpPressed) || tapJump > s.lastJumpTap;
        s.lastJumpTap = tapJump;
        s.wasJumpPressed = kbJump;

        const tapStamp = tState.taps.stampede ?? 0;
        const stampedePressed = (kbStampede && !s.wasStampedePressed) || tapStamp > s.lastStampedeTap;
        s.lastStampedeTap = tapStamp;
        s.wasStampedePressed = kbStampede;

        const tapRev = tState.taps.reverse ?? 0;
        const reversePressed = (kbDown && !s.wasReversePressed) || tapRev > s.lastReverseTap;
        s.lastReverseTap = tapRev;
        s.wasReversePressed = kbDown;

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

        if (s.countdown > 0) {
          s.countdown = Math.max(0, s.countdown - dt);
          if (s.countdown < 1.0 && (Math.abs(rawSteer) > 0.25 || jumpPressed)) s.countdown = 0;
          countdownText = s.countdown > 0.9 ? 'LISTO' : s.countdown > 0.45 ? '2' : s.countdown > 0.05 ? '1' : '¡YA!';
        }

        const activeRun = s.countdown <= 0;

        if (activeRun && reversePressed) {
          s.reverseActive = !s.reverseActive;
          gameAudio.playCrispClick();
          haptics.tap();
          if (s.reverseActive) emitPopup(50, 56, '↩️ ¡REVERSA!', 'surge', 'x1.25 ESTILO');
        }

        if (s.surgeTimer > 0 && activeRun) s.surgeTimer = Math.max(0, s.surgeTimer - dt);
        if (s.nitroVisualTimer > 0 && activeRun) s.nitroVisualTimer = Math.max(0, s.nitroVisualTimer - dt);
        if (s.nitroDashCooldown > 0 && activeRun) s.nitroDashCooldown = Math.max(0, s.nitroDashCooldown - dt);
        if (s.lightningSlowTimer > 0 && activeRun) s.lightningSlowTimer = Math.max(0, s.lightningSlowTimer - dt);
        if (s.magnetTimer > 0 && activeRun) s.magnetTimer = Math.max(0, s.magnetTimer - dt);
        if (s.invulnTimer > 0) s.invulnTimer = Math.max(0, s.invulnTimer - dt);
        if (s.shakeTime > 0) s.shakeTime = Math.max(0, s.shakeTime - dt);

        // 20m Max-Gap Rubber-Banding in Live Multiplayer
        let maxRivalDist = -1;
        let rubberMult = 1;
        if (activeRun && p.rivalsRef && p.rivalsRef.current.size > 0) {
          const nowMs = Date.now();
          for (const rv of p.rivalsRef.current.values()) {
            if (!rv.ended && nowMs - rv.updatedAt < 6500 && rv.distance > maxRivalDist) {
              maxRivalDist = rv.distance;
            }
          }
          if (maxRivalDist > 0) {
            const gap = maxRivalDist - s.distance;
            if (gap > 5) rubberMult = 1 + Math.min(0.28, (gap - 5) * 0.018);
            else if (gap < -12) rubberMult = 0.95;
          }
        }

        const targetBaseSpeed = Math.min(getConfig('maxSpeed'), getConfig('baseSpeed') + s.distance * 0.024);
        const boostMult = s.stampedeActive
          ? getConfig('stampedeSpeedMult')
          : s.surgeTimer > 0
            ? getConfig('gauntletBoostMult')
            : s.reverseActive
              ? 0.84
              : 1;
        const speedGoal = activeRun ? targetBaseSpeed * boostMult * rubberMult * (s.lightningSlowTimer > 0 ? 0.66 : 1) : 0;
        s.speed = approach(s.speed, speedGoal, 8, dt);

        const scoreMult =
          (p.activeAnimal === 'lion' || p.activeAnimal === 'pup_eco' ? 1.2 : 1.0) *
          (s.reverseActive ? 1.25 : 1.0);
        const furyMult =
          p.activeAnimal === 'triceratops' || p.activeAnimal === 'pup_builder' ? 1.25 : 1.0;

        // 🚀 Rocket Nitro Turbo / Mega Stampede
        if (activeRun && stampedePressed && !s.stampedeActive) {
          if (s.fury >= 100) {
            s.stampedeActive = true;
            s.stampedeTimer = p.stampedeDuration;
            s.nitroVisualTimer = 2.6;
            s.fury = 100;
            s.shakeTime = 0.35;
            s.shakeAmp = 10;
            s.toastText = '🚀 ¡MEGA NITRO! ¡ESTAMPIDA!';
            s.toastTone = 'gold';
            s.toastSeq++;
            emitPopup(50, 48, '🚀 ¡MEGA NITRO!', 'gold', '¡INVENCIBLE!');
            gameAudio.playNitroBoost(true);
            gameAudio.playPowerupChime();
            haptics.stampede();
            p.onFartSabotage?.();
            p.onMissionEvent?.('stampede', 1);
          } else if (s.nitroDashCooldown <= 0) {
            s.nitroDashCooldown = 7.0;
            s.nitroVisualTimer = 1.45;
            s.surgeTimer = Math.max(s.surgeTimer, 1.35);
            s.toastText = '🔥 ¡NITRO TURBO!';
            s.toastTone = 'gold';
            s.toastSeq++;
            emitPopup(50, 52, '🔥 ¡NITRO!', 'surge', '¡TURBO IMPULSO!');
            gameAudio.playNitroBoost(false);
            haptics.smash(false);
            p.onFartSabotage?.();
          }
        }

        if (s.stampedeActive && activeRun) {
          s.stampedeTimer -= dt;
          s.fury = Math.max(0, (s.stampedeTimer / Math.max(1, p.stampedeDuration)) * 100);
          if (s.stampedeTimer <= 0) {
            s.stampedeActive = false;
            s.fury = 0;
          }
        }

        if (s.combo > 1 && activeRun) {
          s.comboTimer -= dt;
          if (s.comboTimer <= 0) s.combo = 1;
        }

        // Steering
        const maxLatX = getConfig('corridorHalfWidth') - 0.85;
        const steerBoost = p.activeAnimal === 'wolf' || p.activeAnimal === 'pup_police' ? 1.25 : 1.0;
        s.rhinoX = Math.max(-maxLatX, Math.min(maxLatX, s.rhinoX + s.steerSmoothed * getConfig('lateralSpeed') * steerBoost * dt));

        // Jump + 360° Flip
        if (jumpPressed) s.jumpBuffer = 0.15;
        else s.jumpBuffer = Math.max(0, s.jumpBuffer - dt);
        if (s.grounded) s.coyoteTimer = 0.15;
        else s.coyoteTimer = Math.max(0, s.coyoteTimer - dt);

        if (s.jumpBuffer > 0 && s.coyoteTimer > 0 && activeRun) {
          s.rhinoVy = getConfig('jumpVelocity') * (p.activeAnimal === 'trex' || p.activeAnimal === 'pup_pilot' ? 1.14 : 1.0);
          s.grounded = false;
          s.coyoteTimer = 0;
          s.jumpBuffer = 0;
          s.flippedThisJump = false;
          s.flipping = false;
          s.flipAngle = 0;
          gameAudio.playRetroJump();
          haptics.tap();
        } else if (jumpPressed && activeRun && !s.grounded && !s.flippedThisJump && s.rhinoY > 0.35) {
          s.flippedThisJump = true;
          s.flipping = true;
          s.flipAngle = 0;
          s.jumpBuffer = 0;
          s.rhinoVy = Math.max(s.rhinoVy, 9.8);
          const pts = Math.round(250 * scoreMult);
          s.scoreFloat += pts;
          if (!s.stampedeActive) s.fury = Math.min(100, s.fury + Math.round(12 * furyMult));
          gameAudio.playFlipWhoosh();
          haptics.tap();
          emitPopup(50, 44, '🤸 ¡VOLTERETA!', 'surge', `+${pts} PTS`);
        }

        if (s.flipping) {
          s.flipAngle += dt * 13.5;
          if (s.flipAngle >= Math.PI * 2) {
            s.flipping = false;
            s.flipAngle = 0;
          }
        }

        s.rhinoVy += getConfig('gravity') * dt;
        s.rhinoY += s.rhinoVy * dt;
        if (s.rhinoY <= 0) {
          s.rhinoY = 0;
          s.rhinoVy = 0;
          s.grounded = true;
          s.flippedThisJump = false;
          s.flipping = false;
          s.flipAngle = 0;
        } else {
          s.grounded = false;
        }

        // Distance, Arcade Portals & Finish Line
        if (activeRun) {
          if (s.raceStartMs === 0) s.raceStartMs = performance.now();
          s.distance += s.speed * dt * 0.48;
          if (maxRivalDist > 0 && maxRivalDist - s.distance > 20) {
            s.distance = maxRivalDist - 20;
          }
          s.roadScroll += s.speed * dt;
          s.scoreFloat += s.speed * dt * 0.65 * scoreMult;
          const distStep = Math.floor(s.distance / 50);
          if (distStep > s.lastMissionDistStep) {
            p.onMissionEvent?.('distance', (distStep - s.lastMissionDistStep) * 50);
            s.lastMissionDistStep = distStep;
          }

          // Modo Arcade live 3D/2D Portal transitions!
          if (p.arcadeMode && (p.raceGoalMeters ?? 0) <= 0) {
            const stage = ARCADE_STAGES[s.arcadeStageIdx];
            if (stage) {
              const stDist = s.distance - s.arcadeStageStartDist;
              const isFinal = s.arcadeStageIdx >= ARCADE_STAGES.length - 1;
              if (!s.arcadePortalSpawned && stDist >= stage.goalMeters - 55) {
                s.arcadePortalSpawned = true;
                obstaclesRef.current.push(
                  makeObs(isFinal ? 'finishLine' : 'worldPortal', 0, -((stage.goalMeters - stDist) / 0.48)),
                );
              }
              if (stDist >= stage.goalMeters) {
                if (!isFinal) {
                  const reward = stage.rewardFruits;
                  s.arcadeStageIdx += 1;
                  s.arcadeStageStartDist = s.distance;
                  s.arcadePortalSpawned = false;
                  const nextStage = ARCADE_STAGES[s.arcadeStageIdx];
                  s.hearts = Math.min(s.maxHearts, s.hearts + 1);
                  s.invulnTimer = Math.max(s.invulnTimer, 2.5);
                  s.surgeTimer = Math.max(s.surgeTimer, 1.8);
                  s.scoreFloat += Math.round(500 * scoreMult);
                  s.runFruits += reward;
                  p.onEarnFruits(reward);
                  p.onMissionEvent?.('fruits', reward);
                  obstaclesRef.current = obstaclesRef.current.filter(
                    (o) => !(isHazard(o.kind) && o.z > -22 && o.z < 8),
                  );
                  gameAudio.playPowerupChime();
                  haptics.stampede();
                  p.onArcadeWorldAdvance?.(nextStage.worldId, s.arcadeStageIdx, reward);
                } else {
                  s.ended = true;
                  s.finishedRace = true;
                  const finalScore = Math.floor(s.scoreFloat) + 2000;
                  s.scoreFloat = finalScore;
                  s.runFruits += stage.rewardFruits;
                  p.onEarnFruits(stage.rewardFruits);
                  p.onArcadeVictory?.(finalScore, Math.floor(s.distance), stage.rewardFruits);
                  pushHud('');
                  p.setGameState((prev) => ({...prev, score: finalScore, status: 'VICTORY'}));
                }
              }
            }
          }

          // Multiplayer Race Finish Line
          const goalM = p.raceGoalMeters ?? 0;
          if (goalM > 0) {
            if (!s.finishSpawned && s.distance >= goalM - 55) {
              s.finishSpawned = true;
              obstaclesRef.current.push(makeObs('finishLine', 0, -((goalM - s.distance) / 0.48)));
            }
            if (s.distance >= goalM && !s.ended) {
              s.ended = true;
              s.finishedRace = true;
              const finishTimeSec = Number(((performance.now() - s.raceStartMs) / 1000).toFixed(1));
              const finalScore = Math.floor(s.scoreFloat) + 500;
              s.scoreFloat = finalScore;
              gameAudio.playPowerupChime();
              haptics.stampede();
              p.onLiveTelemetry?.(
                {
                  x: s.rhinoX,
                  y: s.rhinoY,
                  distance: goalM,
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
              p.setGameState((prev) => ({...prev, score: finalScore, status: 'GAME_OVER'}));
            }
          }
        }

        // Update Obstacles & Collisions
        const assistBonus = p.assistOnRef.current ? 1.18 : 1.0;
        const obsList = obstaclesRef.current;
        for (let i = obsList.length - 1; i >= 0; i--) {
          const obs = obsList[i];
          obs.z += s.speed * dt;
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
          if (activeRun && !obs.smashed && obs.kind === 'fruit' && s.magnetTimer > 0 && obs.z > -24 && obs.z < 3.5) {
            obs.x += (s.rhinoX - obs.x) * Math.min(1, 9.5 * dt);
            obs.z += (0 - obs.z) * Math.min(1, 4.5 * dt);
          }

          if (activeRun && !obs.smashed && !s.ended) {
            const dx = Math.abs(s.rhinoX - obs.x);
            const dz = Math.abs(obs.z);
            const pr = project(obs.x, obs.y, obs.z, W, H);
            const pxPct = (pr.sx / W) * 100;
            const pyPct = (pr.sy / H) * 100;

            if (obs.kind === 'fruit') {
              if (dx < obs.halfW * 1.35 * assistBonus + 1.25 && dz < 2.2 && Math.abs(s.rhinoY - obs.y) < 2.2) {
                obs.smashed = true;
                const fk: FruitVariant = obs.fruitKind ?? 'berry';
                const fVal = fk === 'rainbow' ? 10 : fk === 'pineapple' ? 5 : fk === 'watermelon' ? 3 : fk === 'banana' ? 2 : 1;
                const bonus = Math.round((fk === 'rainbow' ? 600 : fk === 'pineapple' ? 350 : 180) * s.combo * scoreMult);
                s.scoreFloat += bonus;
                s.runFruits += fVal;
                p.onEarnFruits(fVal);
                p.onMissionEvent?.('fruits', fVal);
                s.fury = Math.min(100, s.fury + Math.round((fk === 'pineapple' ? 32 : p.fruitFuryGain) * furyMult));
                if (fk === 'banana') s.surgeTimer = Math.max(s.surgeTimer, 1.6);
                if (fk === 'rainbow') {
                  s.shieldActive = true;
                  s.invulnTimer = Math.max(s.invulnTimer, 2.2);
                }
                spawnBurst(pr.sx, pr.sy - 20, '#fde047', 10);
                gameAudio.playCoinPickup();
                haptics.pickup();
                emitPopup(pxPct, pyPct, `+${fVal} 🍊`, 'gold', `+${bonus}`);
              }
            } else if (obs.kind === 'heartPickup') {
              if (dx < 2.1 && dz < 2.2) {
                obs.smashed = true;
                s.hearts = Math.min(s.maxHearts, s.hearts + 1);
                spawnBurst(pr.sx, pr.sy - 20, '#ef4444', 12);
                gameAudio.playPowerupChime();
                emitPopup(pxPct, pyPct, '+1 ♥', 'gold');
              }
            } else if (obs.kind === 'magnetPickup') {
              if (dx < 2.1 && dz < 2.2) {
                obs.smashed = true;
                s.magnetTimer = p.magnetDuration;
                spawnBurst(pr.sx, pr.sy - 20, '#22d3ee', 12);
                gameAudio.playPowerupChime();
                emitPopup(pxPct, pyPct, '🧲 ¡IMÁN!', 'surge');
              }
            } else if (obs.kind === 'trampoline' || obs.kind === 'ramp') {
              if (!obs.hitPlayer && dx < 2.0 && dz < 2.2 && s.rhinoY < 1.2) {
                obs.hitPlayer = true;
                s.rhinoVy = obs.kind === 'trampoline' ? 20.5 : getConfig('rampLaunchVelocity');
                s.grounded = false;
                s.flippedThisJump = false;
                gameAudio.playFlipWhoosh();
                haptics.tap();
                emitPopup(pxPct, pyPct, obs.kind === 'trampoline' ? '🦘 ¡TRAMPOLÍN!' : '▲ ¡IMPULSO!', 'surge');
              }
            } else if (obs.kind === 'explorer') {
              if (dx < 2.0 && dz < 2.1 && s.rhinoY < 2.5) {
                obs.smashed = true;
                s.runFruits += 2;
                s.scoreFloat += Math.round(180 * s.combo * scoreMult);
                p.onEarnFruits(2);
                p.onMissionEvent?.('explorers', 1);
                spawnBurst(pr.sx, pr.sy - 20, '#4ade80', 12);
                gameAudio.playCoinPickup();
                emitPopup(pxPct, pyPct, '¡VOLANDO! +2 🍊', 'gold');
              }
            } else if (isDestructible(obs.kind)) {
              if (dx < obs.halfW * 1.25 * assistBonus + 0.9 && dz < 2.1 && s.rhinoY < 2.0) {
                obs.smashed = true;
                s.smashedCount++;
                s.combo = Math.min(getConfig('maxCombo'), s.combo + 1);
                s.comboTimer = getConfig('comboWindow');
                const pts = Math.round(100 * s.combo * scoreMult);
                s.scoreFloat += pts;
                p.onMissionEvent?.('smash', 1);
                if (!s.stampedeActive) s.fury = Math.min(100, s.fury + Math.round(14 * furyMult));
                spawnBurst(pr.sx, pr.sy - 20, '#f59e0b', 12);
                gameAudio.playMeleePunch();
                haptics.smash(false);
                emitPopup(pxPct, pyPct, `x${s.combo} ¡GOLPE!`, 'wood', `+${pts}`);
              }
            } else if (isHazard(obs.kind)) {
              const clearH = obs.kind === 'mud' ? 0.2 : obs.kind === 'boulderGiant' ? 1.55 : 1.05;
              if (dx < obs.halfW * 0.72 + 0.52 && dz < 1.6 && s.rhinoY < clearH) {
                if (s.stampedeActive) {
                  obs.smashed = true;
                  s.smashedCount++;
                  const pts = Math.round((obs.kind === 'jeep' ? 1000 : 300) * s.combo * scoreMult);
                  s.scoreFloat += pts;
                  if (obs.kind === 'jeep') {
                    s.runFruits += 10;
                    p.onEarnFruits(10);
                    p.onMissionEvent?.('jeeps', 1);
                  }
                  spawnBurst(pr.sx, pr.sy - 20, '#fde047', 16);
                  gameAudio.playChiptuneExplosion();
                  haptics.smash(true);
                  emitPopup(pxPct, pyPct, '¡APLASTADO!', 'gold', `+${pts}`);
                } else if (!obs.hitPlayer && s.invulnTimer <= 0) {
                  obs.hitPlayer = true;
                  if (s.shieldActive) {
                    s.shieldActive = false;
                    s.invulnTimer = 2.0;
                    gameAudio.playShieldBlock();
                    haptics.smash(true);
                    emitPopup(pxPct, pyPct, '🛡️ ¡ESCUDO!', 'surge');
                  } else {
                    s.hearts = Math.max(0, s.hearts - 1);
                    s.invulnTimer = getConfig('invulnDuration');
                    s.combo = 1;
                    s.shakeTime = 0.35;
                    s.shakeAmp = 12;
                    spawnBurst(pr.sx, pr.sy - 20, '#ef4444', 14);
                    gameAudio.playGeneralDamage();
                    haptics.hurt();
                    emitPopup(pxPct, pyPct, '-1 ♥', 'danger');
                    if (s.hearts <= 0) {
                      s.ended = true;
                      const finalScore = Math.floor(s.scoreFloat);
                      if (finalScore > p.bestScoreRef.current) p.bestScoreRef.current = finalScore;
                      p.onLiveTelemetry?.(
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
                      pushHud('');
                      p.setGameState((prev) => ({...prev, score: finalScore, status: 'GAME_OVER'}));
                    }
                  }
                }
              }
            }
          }

          if (obs.z > 12 || obs.smashed) {
            obsList.splice(i, 1);
          }
        }

        // Spawn upcoming waves
        s.nextWaveZ += s.speed * dt;
        while (s.nextWaveZ > -105) {
          const wid = p.activeWorld.id;
          const gap = wid === 'savanna' ? Math.max(30, s.speed * 1.24 + 11) : Math.max(25, s.speed * 1.1 + 8);
          s.nextWaveZ -= gap;
          spawnWave(s.nextWaveZ);
        }

        // Broadcast Multiplayer Telemetry
        if (activeRun && p.onLiveTelemetry) {
          p.onLiveTelemetry({
            x: s.rhinoX,
            y: s.rhinoY,
            distance: Math.floor(s.distance),
            score: Math.floor(s.scoreFloat),
            hearts: s.hearts,
            stampede: s.stampedeActive,
            flipping: s.flipping,
            reverse: s.reverseActive,
            farting: s.nitroVisualTimer > 0,
            ended: false,
          });
        }

        s.hudPushTimer += dt;
        if (s.hudPushTimer >= 0.065) {
          s.hudPushTimer = 0;
          const intScore = Math.floor(s.scoreFloat);
          if (intScore !== p.gameStateRef.current.score) {
            p.setGameState((prev) => (prev.score === intScore ? prev : {...prev, score: intScore}));
          }
          pushHud(countdownText);
        }
      }

      // --- CRISP 2D CARTOON RENDERING ---
      ctx.save();
      ctx.scale(dpr, dpr);
      if (s.shakeTime > 0) {
        const amp = s.shakeAmp * (s.shakeTime / 0.35);
        ctx.translate((Math.random() - 0.5) * amp, (Math.random() - 0.5) * amp);
      }

      const wDef = p.activeWorld;
      const horizonY = H * 0.34;

      // 1. Vibrant Cartoon Sky Gradient + Fluffy Drifting Clouds!
      const skyGrad = ctx.createLinearGradient(0, 0, 0, horizonY + 14);
      skyGrad.addColorStop(0, wDef.skyTop);
      skyGrad.addColorStop(0.58, wDef.skyMid);
      skyGrad.addColorStop(1, wDef.skyHorizon);
      ctx.fillStyle = skyGrad;
      ctx.fillRect(0, 0, W, horizonY + 16);

      // Sun / Moon disc with soft warm cartoon halo
      const sunGrad = ctx.createRadialGradient(W * 0.78, horizonY * 0.4, 14, W * 0.78, horizonY * 0.4, 72);
      sunGrad.addColorStop(0, wDef.disc);
      sunGrad.addColorStop(0.45, wDef.halo);
      sunGrad.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = sunGrad;
      ctx.beginPath();
      ctx.arc(W * 0.78, horizonY * 0.4, 72, 0, Math.PI * 2);
      ctx.fill();

      // Fluffy Cartoon Clouds drifting gently in the sky
      ctx.fillStyle = wDef.id === 'volcano' || wDef.id === 'neon' ? 'rgba(255,255,255,0.14)' : 'rgba(255,255,255,0.82)';
      for (let c = 0; c < 4; c++) {
        const cx = ((c * 0.31 + elapsed * 0.012) % 1.25 - 0.12) * W;
        const cy = horizonY * (0.24 + (c % 2) * 0.22);
        const cs = 18 + (c % 3) * 6;
        ctx.beginPath();
        ctx.arc(cx, cy, cs, 0, Math.PI * 2);
        ctx.arc(cx + cs * 0.9, cy - cs * 0.25, cs * 0.85, 0, Math.PI * 2);
        ctx.arc(cx + cs * 1.7, cy + cs * 0.05, cs * 0.72, 0, Math.PI * 2);
        ctx.fill();
      }

      // Layered Rolling Cartoon Hills & Mesas (smooth curves, no ugly jagged triangles!)
      ctx.fillStyle = wDef.mountainA;
      ctx.beginPath();
      ctx.moveTo(0, horizonY + 6);
      ctx.quadraticCurveTo(W * 0.16, horizonY - 56, W * 0.36, horizonY - 14);
      ctx.quadraticCurveTo(W * 0.54, horizonY - 68, W * 0.74, horizonY - 18);
      ctx.quadraticCurveTo(W * 0.9, horizonY - 54, W, horizonY - 8);
      ctx.lineTo(W, horizonY + 6);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = wDef.mountainB;
      ctx.beginPath();
      ctx.moveTo(0, horizonY + 6);
      ctx.quadraticCurveTo(W * 0.25, horizonY - 34, W * 0.5, horizonY - 6);
      ctx.quadraticCurveTo(W * 0.78, horizonY - 38, W, horizonY - 2);
      ctx.lineTo(W, horizonY + 6);
      ctx.closePath();
      ctx.fill();

      // 2. Rich Side Terrain Verges with soft sunlit depth bands
      const vergeGrad = ctx.createLinearGradient(0, horizonY, 0, H);
      vergeGrad.addColorStop(0, wDef.vergeAlt1);
      vergeGrad.addColorStop(0.45, wDef.vergeBase);
      vergeGrad.addColorStop(1, wDef.vergeAlt2);
      ctx.fillStyle = vergeGrad;
      ctx.fillRect(0, horizonY, W, H - horizonY);

      // 3. Soft Natural 3-Lane Cartoon Road (NO harsh black horizon box!)
      const roadHalfBottom = Math.min(W * 0.48, 258);
      const roadHalfTop = Math.min(W * 0.075, 34);
      const shoulderBottom = roadHalfBottom + 18;
      const shoulderTop = roadHalfTop + 5;

      // Soft grass/sand shoulder rim
      ctx.beginPath();
      ctx.moveTo(W * 0.5 - shoulderTop, horizonY);
      ctx.lineTo(W * 0.5 + shoulderTop, horizonY);
      ctx.lineTo(W * 0.5 + shoulderBottom, H);
      ctx.lineTo(W * 0.5 - shoulderBottom, H);
      ctx.closePath();
      ctx.fillStyle = wDef.roadEdge;
      ctx.fill();

      // Inner sunlit road surface
      const roadGrad = ctx.createLinearGradient(0, horizonY, 0, H);
      roadGrad.addColorStop(0, wDef.roadEdge);
      roadGrad.addColorStop(0.25, wDef.roadMid);
      roadGrad.addColorStop(1, wDef.roadCenter);
      ctx.beginPath();
      ctx.moveTo(W * 0.5 - roadHalfTop, horizonY);
      ctx.lineTo(W * 0.5 + roadHalfTop, horizonY);
      ctx.lineTo(W * 0.5 + roadHalfBottom, H);
      ctx.lineTo(W * 0.5 - roadHalfBottom, H);
      ctx.closePath();
      ctx.fillStyle = roadGrad;
      ctx.fill();

      // Soft horizon atmospheric haze blending road cleanly into the distance!
      const hazeGrad = ctx.createLinearGradient(0, horizonY - 6, 0, horizonY + 42);
      hazeGrad.addColorStop(0, wDef.skyHorizon);
      hazeGrad.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = hazeGrad;
      ctx.fillRect(0, horizonY - 6, W, 48);

      // Animated Scrolling Lane Dashes
      const dashOffset = (s.roadScroll * 0.08) % 1;
      ctx.strokeStyle = wDef.laneStripe;
      ctx.lineCap = 'round';
      for (const laneFrac of [-0.33, 0.33]) {
        for (let d = 0; d < 9; d++) {
          const t0 = Math.max(0.06, (d + dashOffset) / 9);
          const t1 = Math.min(1, t0 + 0.055);
          const y0 = horizonY + (H - horizonY) * (t0 * t0);
          const y1 = horizonY + (H - horizonY) * (t1 * t1);
          const x0 = W * 0.5 + (roadHalfTop + (roadHalfBottom - roadHalfTop) * (t0 * t0)) * laneFrac;
          const x1 = W * 0.5 + (roadHalfTop + (roadHalfBottom - roadHalfTop) * (t1 * t1)) * laneFrac;
          ctx.lineWidth = 2 + t0 * 5;
          ctx.beginPath();
          ctx.moveTo(x0, y0);
          ctx.lineTo(x1, y1);
          ctx.stroke();
        }
      }

      // 4. Scrolling Illustrated Cartoon Roadside Trees!
      for (let i = 0; i < 6; i++) {
        const prog = ((i / 6) + (s.roadScroll * 0.032)) % 1;
        const p2 = prog * prog;
        const ty = horizonY + (H - horizonY) * p2;
        const sc = 0.22 + p2 * 0.98;
        const edgeOffset = roadHalfTop + (roadHalfBottom - roadHalfTop) * p2 + 52 * sc;
        for (const side of [-1, 1]) {
          const tx = W * 0.5 + side * edgeOffset;
          drawCartoonTree(ctx, wDef, tx, ty, sc);
        }
      }

      // 5. Depth-sorted Obstacles + Live Multiplayer Rivals + Player Hero!
      type DrawItem = {z: number; draw: () => void};
      const drawQueue: DrawItem[] = [];

      for (const obs of obstaclesRef.current) {
        if (obs.z < -95 || obs.z > 8 || obs.smashed) continue;
        drawQueue.push({
          z: obs.z,
          draw: () => {
            const pr = project(obs.x, obs.y, obs.z, W, H);
            drawCartoonObstacle(ctx, obs.kind, pr.sx, pr.sy, pr.scale, elapsed, wDef, obs.fruitKind);
          },
        });
      }

      // Live Multiplayer Rivals!
      if (p.rivalsRef && p.rivalRoster.length > 0) {
        const nowMs = Date.now();
        for (const rival of p.rivalRoster) {
          const data = p.rivalsRef.current.get(rival.playerId);
          if (!data || data.ended || nowMs - data.updatedAt > 9000) continue;
          const rz = -(data.distance - s.distance) / 0.48;
          if (rz < -92 || rz > 10) continue;
          drawQueue.push({
            z: rz,
            draw: () => {
              const pr = project(data.x, data.y, rz, W, H);
              drawCartoonHero(ctx, pr.sx, pr.sy, pr.scale, {
                animal: data.animalId ?? rival.animalId ?? 'rhino',
                skin: getSkinById(data.skinId ?? rival.skinId),
                t: elapsed,
                steer: 0,
                stampede: data.stampede,
                nitroActive: Boolean(data.farting),
                flipAngle: data.flipping ? (elapsed * 12) % (Math.PI * 2) : 0,
                reverse: Boolean(data.reverse),
                grounded: data.y <= 0.1,
                label: data.nickname.slice(0, 12),
              });
            },
          });
        }
      }

      // Player Hero (at z = 0)
      drawQueue.push({
        z: 0,
        draw: () => {
          const pr = project(s.rhinoX, 0, 0, W, H);
          const heroPr = project(s.rhinoX, s.rhinoY, 0, W, H);
          // Ground shadow
          ctx.fillStyle = 'rgba(24, 16, 12, 0.38)';
          ctx.beginPath();
          const shScale = Math.max(0.45, 1 - s.rhinoY * 0.12);
          ctx.ellipse(pr.sx, pr.sy + 2, 42 * pr.scale * shScale, 11 * pr.scale * shScale, 0, 0, Math.PI * 2);
          ctx.fill();

          const blinkOff = s.invulnTimer > 0 && Math.floor(s.invulnTimer * 14) % 2 === 1;
          drawCartoonHero(ctx, heroPr.sx, heroPr.sy, heroPr.scale, {
            animal: p.activeAnimal,
            skin: p.activeSkin,
            t: elapsed,
            steer: s.steerSmoothed,
            stampede: s.stampedeActive,
            nitroActive: s.nitroVisualTimer > 0,
            flipAngle: s.flipping ? s.flipAngle : 0,
            reverse: s.reverseActive,
            grounded: s.grounded,
            blinkOff,
          });

          // Adorable Illustrated Flying Baby Bird Mascot beside player!
          const petX = heroPr.sx + 68 * heroPr.scale;
          const petY = heroPr.sy - 74 * heroPr.scale;
          drawCartoonPet(ctx, petX, petY, heroPr.scale, elapsed);
        },
      });

      drawQueue.sort((a, b) => a.z - b.z);
      for (const item of drawQueue) item.draw();

      // 6. Burst Particles
      for (let i = particlesRef.current.length - 1; i >= 0; i--) {
        const pt = particlesRef.current[i];
        pt.life += dt;
        if (pt.life >= pt.maxLife) {
          particlesRef.current.splice(i, 1);
          continue;
        }
        pt.x += pt.vx * dt;
        pt.y += pt.vy * dt;
        pt.vy += 320 * dt;
        ctx.globalAlpha = 1 - pt.life / pt.maxLife;
        ctx.fillStyle = pt.color;
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, pt.r, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;

      // 7. Lightweight World Weather Overlay
      if (p.graphicsQuality !== 'ultra') {
        ctx.fillStyle = wDef.mote;
        for (const wp of weather) {
          if (wDef.id === 'volcano') {
            wp.y -= wp.sp * dt * 0.35;
            if (wp.y < 0) wp.y = 1;
          } else {
            wp.y += wp.sp * dt * (wDef.id === 'jungle' ? 1.1 : 0.35);
            if (wp.y > 1) wp.y = 0;
          }
          ctx.globalAlpha = 0.65;
          if (wDef.id === 'jungle') {
            ctx.fillRect(wp.x * W, wp.y * H, 2, 12);
          } else {
            ctx.beginPath();
            ctx.arc(wp.x * W, wp.y * H, wp.sz, 0, Math.PI * 2);
            ctx.fill();
          }
        }
        ctx.globalAlpha = 1;
      }

      ctx.restore();
    };

    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
  }, [inputRef]);

  return (
    <div ref={containerRef} className="w-full h-full canvas-wrapper relative">
      <canvas ref={canvasRef} className="w-full h-full block" />
    </div>
  );
}

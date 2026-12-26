// tslint:disable
/* eslint-disable */
import {
  Check,
  Download,
  Gift,
  Heart,
  Info,
  Lock,
  Magnet,
  Play,
  RotateCw,
  Settings,
  Shield,
  ShoppingBag,
  Sparkles,
  Swords,
  Target,
  Trophy,
  Users,
  Vibrate,
  Volume2,
  VolumeX,
  Zap,
  Home,
} from 'lucide-react';
import React, {useCallback, useEffect, useRef, useState} from 'react';
import {getConfig, THEME} from './constants';
import {Game} from './Game';
import {GameBrawl, type BrawlSubMode} from './GameBrawl';
import {
  LeaderboardModal,
  MissionsModal,
  MultiplayerModal,
  type ActiveChallenge,
} from './components/OnlineModals';
import {createInitialInputSnapshot, type InputSnapshot} from './input';
import {
  createTouchState,
  FloatingStick,
  TapButton,
  useTouchMode,
  useTouchReset,
} from './TouchControls';
import type {FloatingPopup, RunnerHudSnapshot} from './types';
import BackgroundMusic from './utils/BackgroundMusic';
import {haptics} from './utils/haptics';
import {
  advanceMissions,
  canClaimDailyChest,
  claimDailyChest,
  getDailyChallengeInfo,
  loadDailyChest,
  loadMissions,
  type ActiveMission,
  type DailyChestState,
  type MissionMetric,
} from './utils/missions';
import {
  fetchOnlineLeaderboard,
  generateRoomCode,
  generateTrackSeed,
  getPlayerId,
  getPlayerNickname,
  LiveRaceRoom,
  PublicLobbyDirectory,
  setPlayerNickname,
  submitOnlineScore,
  type LeaderboardEntry,
  type PublicRoomListing,
  type RaceMode,
  type RivalTelemetry,
  type RoomMember,
} from './utils/multiplayer';
import {
  ANIMAL_CATALOG,
  ARCADE_STAGES,
  generateArcadeCupRounds,
  getAnimalById,
  getEffectiveFruitFuryGain,
  getEffectiveMagnetDuration,
  getEffectiveStampedeDuration,
  getSkinById,
  getWorldById,
  isPupVehicle,
  loadBestArcadeStage,
  loadProgress,
  pickArcadeBots,
  REVIVE_COST,
  RHINO_SKINS,
  saveBestArcadeStage,
  saveProgress,
  UPGRADE_DEFS,
  WORLD_THEMES,
  type AnimalId,
  type ArcadeBotDef,
  type ArcadeStageDef,
  type PlayerProgress,
  type RhinoSkinId,
  type RivalPowerDef,
  type UpgradeKey,
  type WorldThemeId,
} from './utils/shop';
import {
  checkForAppUpdate,
  getInstalledVersion,
  startUpdate,
  subscribeUpdateStatus,
  type UpdateCheckResult,
  type UpdateDownloadStatus,
} from './utils/updater';
import {
  gameAudio,
  GameState,
  MenuOverlay,
  useIsMobile,
} from './utils/helper';
import {
  usePlayground,
  usePlaygroundGameLifecycle,
  usePlaygroundResume,
} from './utils/usePlayground';

interface CustomWindow extends Window {
  canHandleBackKey?: boolean;
}

const INITIAL_HUD: RunnerHudSnapshot = {
  score: 0,
  distance: 0,
  bestScore: 0,
  hearts: getConfig('startingLives'),
  maxHearts: getConfig('startingLives'),
  combo: 1,
  comboTimerNorm: 0,
  fury: 0,
  stampedeActive: false,
  stampedeTimerNorm: 0,
  magnetRemaining: 0,
  surgeActive: false,
  dayPhase: 'day',
  countdownText: '',
  toastText: '',
  toastTone: 'gold',
  toastSeq: 0,
  smashedCount: 0,
  runFruits: 0,
  revivedUsed: false,
  shieldActive: false,
  finishedRace: false,
  reverseActive: false,
  fartDashCooldown: 0,
  canFlipNow: false,
  arcadeStageIndex: 0,
  arcadeStageDist: 0,
  arcadeStageGoal: 0,
};

function HeartIcon({filled}: {filled: boolean}) {
  return (
    <svg
      width="16"
      height="16"
      viewBox="0 0 24 24"
      fill={filled ? '#ef4444' : '#3a2216'}
      stroke={filled ? '#fecaca' : '#6e452e'}
      strokeWidth="2"
      className={`shrink-0 transition-transform duration-150 ${filled ? 'scale-100' : 'scale-90 opacity-60'}`}>
      <path d="M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z" />
    </svg>
  );
}

export default function App() {
  // --- PLAYGROUND SDK INTEGRATION ---
  const {sdk, isReady} = usePlayground();
  const isMobile = useIsMobile();
  const sharedInputRef = useRef<InputSnapshot>(createInitialInputSnapshot());
  const touchRef = useRef(createTouchState());
  const showTouchControls = useTouchMode(touchRef);

  // Do not remove: Playground save/resume
  const {initialLevel, initialScore, persistenceEnabled, autoStartPending} =
    usePlaygroundResume({
      isReady,
      onAutoStart: () => {
        if (gameStateRef.current.status === 'START') {
          initGame();
        }
      },
    });

  const startLevel = initialLevel;
  const startScore = initialScore;

  const levelStartScoreRef = useRef(startScore);
  const prevLevelRef = useRef(startLevel);
  const runWonRef = useRef(false);

  const [gameState, setGameState] = useState<GameState>({
    status: 'START',
    score: startScore,
    level: startLevel,
  });

  const gameStateRef = useRef(gameState);
  gameStateRef.current = gameState;

  const [gameKey, setGameKey] = useState(0);
  const [homeGameType, setHomeGameType] = useState<'race' | 'brawl'>('race');
  const [activeBrawlMode, setActiveBrawlMode] = useState<BrawlSubMode | null>(null);
  const [isGameMenuOpen, setIsGameMenuOpen] = useState(false);
  const [isHowToPlayOpen, setIsHowToPlayOpen] = useState(false);
  const [isShopOpen, setIsShopOpen] = useState(false);
  const [isMultiplayerOpen, setIsMultiplayerOpen] = useState(false);
  const [isLeaderboardOpen, setIsLeaderboardOpen] = useState(false);
  const [isMissionsOpen, setIsMissionsOpen] = useState(false);
  const [missions, setMissions] = useState<ActiveMission[]>(() => loadMissions());
  const [dailyChest, setDailyChest] = useState<DailyChestState>(() => loadDailyChest());
  const [missionBanner, setMissionBanner] = useState<string>('');
  const missionBannerTimerRef = useRef<number | null>(null);
  const [isArcadeMode, setIsArcadeMode] = useState<boolean>(false);
  const [arcadeCup, setArcadeCup] = useState<{
    rounds: [ArcadeStageDef[], ArcadeStageDef[], ArcadeStageDef[]];
    roundIndex: 0 | 1 | 2;
    bots: ArcadeBotDef[];
    wins: Record<string, number>;
    posSum: Record<string, number>;
    lastStandings: Array<{
      playerId: string;
      nickname: string;
      emoji: string;
      distance: number;
      isMe: boolean;
    }>;
    cupChampion: {nickname: string; isMe: boolean; wins: number} | null;
  } | null>(null);
  const [liveArcadeStandings, setLiveArcadeStandings] = useState<
    Array<{playerId: string; nickname: string; emoji: string; distance: number; isMe: boolean}>
  >([]);
  const [bestArcadeStage, setBestArcadeStage] = useState<number>(() => loadBestArcadeStage());
  const [portalBanner, setPortalBanner] = useState<string>('');
  const portalBannerTimerRef = useRef<number | null>(null);
  const [shopTab, setShopTab] = useState<'animals' | 'skins' | 'worlds' | 'upgrades'>('animals');
  const [progress, setProgress] = useState<PlayerProgress>(() => loadProgress());
  const [shopCharGroup, setShopCharGroup] = useState<'pups' | 'animals'>(() =>
    isPupVehicle(progress.equippedAnimal) ? 'pups' : 'animals',
  );
  const [previewAnimalId, setPreviewAnimalId] = useState<AnimalId>(progress.equippedAnimal);
  const [reviveTrigger, setReviveTrigger] = useState(0);

  // --- Online Ranking, Track Challenges & Public Live Multiplayer State ---
  const [nickname, setNickname] = useState(() => getPlayerNickname());
  const [trackSeed, setTrackSeed] = useState(() => generateTrackSeed());
  const [overrideWorld, setOverrideWorld] = useState<WorldThemeId | null>(null);
  const [activeChallenge, setActiveChallenge] = useState<ActiveChallenge | null>(null);
  const [leaderboardEntries, setLeaderboardEntries] = useState<LeaderboardEntry[]>([]);
  const [dailyEntries, setDailyEntries] = useState<LeaderboardEntry[]>([]);
  const [leaderboardLoading, setLeaderboardLoading] = useState(false);
  const [leaderboardError, setLeaderboardError] = useState('');
  const [scoreSubmittedNotice, setScoreSubmittedNotice] = useState('');

  const lobbyDirRef = useRef<PublicLobbyDirectory | null>(null);
  const [publicRooms, setPublicRooms] = useState<PublicRoomListing[]>([]);
  const roomRef = useRef<LiveRaceRoom | null>(null);
  const rivalsMapRef = useRef<Map<string, RivalTelemetry>>(new Map());
  const [roomCode, setRoomCode] = useState<string | null>(null);
  const [isRoomHost, setIsRoomHost] = useState(false);
  const [roomStatus, setRoomStatus] = useState<'idle' | 'connecting' | 'connected' | 'error'>('idle');
  const [roomError, setRoomError] = useState('');
  const [roomMembers, setRoomMembers] = useState<RoomMember[]>([]);
  const [raceWorldChoice, setRaceWorldChoice] = useState<WorldThemeId>('savanna');
  const [raceGoalMeters, setRaceGoalMeters] = useState<number>(800);
  const [raceMode, setRaceMode] = useState<RaceMode>('normal');
  const [activeRaceMode, setActiveRaceMode] = useState<RaceMode>('normal');
  const [activeCupRound, setActiveCupRound] = useState<number>(1);
  const [sessionWins, setSessionWins] = useState<Record<string, number>>({});
  const [lightningSlowTrigger, setLightningSlowTrigger] = useState<number>(0);
  const [incomingPower, setIncomingPower] = useState<{
    seq: number;
    kind: string;
    fromNickname: string;
    emoji: string;
    name: string;
  } | null>(null);
  const [lightningCooldown, setLightningCooldown] = useState<number>(0);
  const [power1Cooldown, setPower1Cooldown] = useState<number>(0);
  const [power2Cooldown, setPower2Cooldown] = useState<number>(0);
  const [playerPowerTrigger, setPlayerPowerTrigger] = useState<{
    seq: number;
    slot: 1 | 2;
    def: RivalPowerDef;
  } | null>(null);
  const [toxicFartBanner, setToxicFartBanner] = useState<string>('');
  const toxicFartTimerRef = useRef<number | null>(null);
  const [emoteToast, setEmoteToast] = useState<string>('');
  const emoteTimerRef = useRef<number | null>(null);
  const [activeRaceGoal, setActiveRaceGoal] = useState<number>(0);
  const [myFinishTimeSec, setMyFinishTimeSec] = useState<number | null>(null);
  const [isLiveRace, setIsLiveRace] = useState(false);
  const [liveRivalsSnapshot, setLiveRivalsSnapshot] = useState<RivalTelemetry[]>([]);
  const [sfxMuted, setSfxMuted] = useState(false);
  const [musicMuted, setMusicMuted] = useState(false);
  const [assistOn, setAssistOn] = useState(false);
  const [hapticsOn, setHapticsOn] = useState(() => haptics.isEnabled());
  const [installedVer] = useState(() => getInstalledVersion());
  const [updateInfo, setUpdateInfo] = useState<UpdateCheckResult | null>(null);
  const [updateChecking, setUpdateChecking] = useState(false);
  const [updateNotice, setUpdateNotice] = useState('');
  const [downloadStatus, setDownloadStatus] = useState<UpdateDownloadStatus>({
    status: 'idle',
    progress: 0,
    message: '',
  });
  const [graphicsQuality, setGraphicsQuality] = useState<'ultra' | 'low' | 'high'>(() => {
    try {
      const saved = localStorage.getItem('rhino_stampede_quality');
      if (saved === 'ultra' || saved === 'low' || saved === 'high') return saved;
      // Smart auto-detection: low-end phones default to Ultra-Light ('ultra'), other mobile to 'low'
      const nav = navigator as Navigator & {deviceMemory?: number};
      const isTouch = window.matchMedia?.('(pointer: coarse)').matches ?? false;
      const cores = nav.hardwareConcurrency ?? 4;
      const mem = nav.deviceMemory ?? 4;
      if (isTouch && (cores <= 4 || mem <= 4)) return 'ultra';
      if (isTouch) return 'low';
      return 'high';
    } catch {
      return 'low';
    }
  });
  const [visualStyle, setVisualStyle] = useState<'2d' | '3d'>(() => {
    try {
      const saved = localStorage.getItem('rhino_stampede_visual_style');
      if (saved === '2d' || saved === '3d') return saved;
      return '2d';
    } catch {
      return '2d';
    }
  });
  const assistOnRef = useRef(assistOn);
  assistOnRef.current = assistOn;

  const bestScoreRef = useRef((() => {
    try {
      return parseInt(localStorage.getItem('rhino_stampede_best_score') || '0', 10) || 0;
    } catch {
      return 0;
    }
  })());
  const [hud, setHud] = useState<RunnerHudSnapshot>(() => ({
    ...INITIAL_HUD,
    bestScore: bestScoreRef.current,
  }));
  const [visibleToast, setVisibleToast] = useState<{
    text: string;
    tone: RunnerHudSnapshot['toastTone'];
    seq: number;
  } | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const [popups, setPopups] = useState<FloatingPopup[]>([]);
  const popupTimersRef = useRef<number[]>([]);

  const handleSpawnPopup = useCallback((popup: FloatingPopup) => {
    setPopups((prev) => [...prev.slice(-7), popup]);
    const tid = window.setTimeout(() => {
      setPopups((prev) => prev.filter((p) => p.id !== popup.id));
    }, 920);
    popupTimersRef.current.push(tid);
  }, []);

  // Reset touch state whenever game status, touch visibility, or menu overlay changes
  useTouchReset(touchRef, gameState.status, showTouchControls, isGameMenuOpen);

  // Load distinctive Google Fonts for sunlit savanna low-poly style
  useEffect(() => {
    const id = 'rhino-stampede-fonts';
    if (!document.getElementById(id)) {
      const link = document.createElement('link');
      link.id = id;
      link.rel = 'stylesheet';
      link.href =
        'https://fonts.googleapis.com/css2?family=Fredoka:wght@600;700&family=Nunito:wght@700;800;900&display=swap';
      document.head.appendChild(link);
    }
    gameAudio.setVolume(getConfig('defaultSfxVolume'));
  }, []);

  useEffect(() => {
    if (gameState.level !== prevLevelRef.current) {
      prevLevelRef.current = gameState.level;
      levelStartScoreRef.current = gameStateRef.current.score;
    }
  }, [gameState.level]);

  useEffect(() => {
    if (gameState.status === 'VICTORY') {
      runWonRef.current = true;
    }
    if (gameState.status === 'GAME_OVER') {
      if (hud.finishedRace) {
        gameAudio.playPowerupChime();
      } else {
        gameAudio.playDefeatMotif();
      }
      try {
        localStorage.setItem('rhino_stampede_best_score', String(bestScoreRef.current));
      } catch {
        // Ignore storage errors
      }
      // Bonus fruits & Session Win Counter for Live Races!
      if (isLiveRace && liveStandings.length > 0) {
        const winner = liveStandings[0];
        if (winner) {
          setSessionWins((prev) => ({
            ...prev,
            [winner.playerId]: (prev[winner.playerId] ?? 0) + 1,
          }));
        }
        if (hud.finishedRace) {
          const won = winner?.isMe;
          const prize = won ? 25 : 10;
          setProgress((prev) => {
            const next = {...prev, fruits: prev.fruits + prize};
            saveProgress(next);
            return next;
          });
        }
      }
      // Re-advertise public room as waiting if host finished
      if (isRoomHost && roomCode && lobbyDirRef.current) {
        void lobbyDirRef.current.advertiseRoom({
          code: roomCode,
          hostPlayerId: getPlayerId(),
          hostNickname: nickname,
          worldId: raceWorldChoice,
          goalMeters: raceGoalMeters,
          playerCount: Math.max(1, roomMembers.length),
          status: 'waiting',
        });
      }
      // Submit score automatically to online leaderboard (non-blocking)
      if (gameState.score >= 100) {
        setScoreSubmittedNotice('Guardando en Ranking Online...');
        void submitOnlineScore({
          nickname,
          score: gameState.score,
          distance: hud.distance,
          skinId: progress.equippedSkin,
          worldId: overrideWorld ?? progress.equippedWorld,
          trackSeed,
        })
          .then((ok) => {
            setScoreSubmittedNotice(
              ok ? `✓ Guardado en Ranking Online (Pista #${trackSeed})` : '',
            );
          })
          .catch(() => setScoreSubmittedNotice(''));
      }
    }
  }, [gameState.status]);

  useEffect(() => {
    const canHandleBackKey =
      ['PLAYING', 'PAUSED'].includes(gameState.status) || isGameMenuOpen;
    (window as CustomWindow).canHandleBackKey = canHandleBackKey;
    if (window.parent && window.parent !== window) {
      window.parent.postMessage(
        {
          type: 'PLAYGROUND_CAN_HANDLE_BACK_KEY',
          value: canHandleBackKey,
        },
        '*',
      );
    }
  }, [gameState.status, isGameMenuOpen]);

  // Brief floating impact toast cleanup
  useEffect(() => {
    if (!hud.toastText || hud.toastSeq === 0) return;
    setVisibleToast({
      text: hud.toastText,
      tone: hud.toastTone,
      seq: hud.toastSeq,
    });
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => {
      setVisibleToast(null);
      toastTimerRef.current = null;
    }, 820);
  }, [hud.toastSeq, hud.toastText, hud.toastTone]);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
      }
      for (const tid of popupTimersRef.current) {
        window.clearTimeout(tid);
      }
      popupTimersRef.current = [];
    };
  }, []);

  // --- Game Init / Run Control ---
  const startRun = useCallback(
    (
      level: number,
      score: number,
      opts?: {
        seed?: number;
        worldId?: WorldThemeId | null;
        challenge?: ActiveChallenge | null;
        liveRace?: boolean;
        goalMeters?: number;
        arcade?: boolean;
      },
    ) => {
      levelStartScoreRef.current = score;
      prevLevelRef.current = level;
      runWonRef.current = false;
      setIsGameMenuOpen(false);
      setIsHowToPlayOpen(false);
      setIsShopOpen(false);
      setIsMultiplayerOpen(false);
      setIsLeaderboardOpen(false);
      setIsMissionsOpen(false);
      setVisibleToast(null);
      setPortalBanner('');
      setPopups([]);
      setScoreSubmittedNotice('');

      const nextSeed = opts?.seed ?? generateTrackSeed();
      const nextArcade = Boolean(opts?.arcade);
      setIsArcadeMode(nextArcade);
      setTrackSeed(nextSeed);
      setOverrideWorld(nextArcade ? 'savanna' : (opts?.worldId ?? null));
      setActiveChallenge(opts?.challenge ?? null);
      const nextLive = Boolean(opts?.liveRace);
      setIsLiveRace(nextLive);
      setActiveRaceGoal(nextLive ? (opts?.goalMeters ?? 800) : 0);
      setMyFinishTimeSec(null);
      if (nextLive) {
        rivalsMapRef.current.clear();
        setLiveRivalsSnapshot([]);
      }

      const startHearts =
        getConfig('startingLives') +
        (progress.equippedAnimal === 'rhino' || progress.equippedAnimal === 'pup_aqua' ? 1 : 0);
      setHud({
        ...INITIAL_HUD,
        bestScore: bestScoreRef.current,
        hearts: startHearts,
        maxHearts: startHearts,
        shieldActive:
          progress.equippedAnimal === 'stego' || progress.equippedAnimal === 'pup_fire',
      });
      Object.assign(sharedInputRef.current, createInitialInputSnapshot());
      setGameState((prev) => ({
        ...prev,
        status: 'PLAYING',
        level,
        score,
      }));
      setGameKey((prev) => prev + 1);
      gameAudio.playConfirmSelect();

      if (sdk) {
        sdk.startGame();
      }
    },
    [sdk],
  );

  const handleStartArcade = useCallback(() => {
    const rounds = generateArcadeCupRounds();
    const bots = pickArcadeBots(progress.equippedAnimal, 5);
    rivalsMapRef.current.clear();
    setLiveArcadeStandings([]);
    setPower1Cooldown(0);
    setPower2Cooldown(0);
    setArcadeCup({
      rounds,
      roundIndex: 0,
      bots,
      wins: {},
      posSum: {},
      lastStandings: [],
      cupChampion: null,
    });
    startRun(1, 0, {
      arcade: true,
      worldId: rounds[0][0].worldId,
      challenge: null,
      liveRace: false,
    });
  }, [progress.equippedAnimal, startRun]);

  const handleNextArcadeRound = useCallback(() => {
    if (!arcadeCup || arcadeCup.cupChampion || arcadeCup.roundIndex >= 2) {
      handleStartArcade();
      return;
    }
    const nextIdx = (arcadeCup.roundIndex + 1) as 0 | 1 | 2;
    rivalsMapRef.current.clear();
    setLiveArcadeStandings([]);
    setPower1Cooldown(0);
    setPower2Cooldown(0);
    setArcadeCup((prev) => (prev ? {...prev, roundIndex: nextIdx, lastStandings: []} : prev));
    startRun(1, 0, {
      arcade: true,
      worldId: arcadeCup.rounds[nextIdx][0].worldId,
      challenge: null,
      liveRace: false,
    });
  }, [arcadeCup, handleStartArcade, startRun]);

  const handleStartEndless = useCallback(() => {
    setArcadeCup(null);
    setLiveArcadeStandings([]);
    setPower1Cooldown(0);
    setPower2Cooldown(0);
    startRun(1, 0, {
      arcade: false,
      worldId: null,
      challenge: null,
      liveRace: false,
    });
  }, [startRun]);

  const handleArcadeWorldAdvance = useCallback(
    (nextWorldId: WorldThemeId, nextStageIdx: number, stageBonusFruits: number) => {
      setOverrideWorld(nextWorldId);
      setBestArcadeStage(saveBestArcadeStage(nextStageIdx));
      const w = getWorldById(nextWorldId);
      setPortalBanner(
        `🌀 ¡MUNDO ${nextStageIdx + 1}/4: ${w.emoji} ${w.name.toUpperCase()}! +${stageBonusFruits} 🍊 · +1 ♥`,
      );
      if (portalBannerTimerRef.current !== null) {
        window.clearTimeout(portalBannerTimerRef.current);
      }
      portalBannerTimerRef.current = window.setTimeout(() => {
        setPortalBanner('');
        portalBannerTimerRef.current = null;
      }, 2700);
    },
    [],
  );

  const handleArcadeVictory = useCallback(
    (
      finalScore: number,
      totalDistance: number,
      _grandPrizeFruits: number,
      standings?: Array<{
        playerId: string;
        nickname: string;
        emoji: string;
        distance: number;
        isMe: boolean;
      }>,
    ) => {
      setBestArcadeStage(saveBestArcadeStage(5));
      if (arcadeCup && standings && standings.length > 0) {
        const nextWins = {...arcadeCup.wins};
        const nextPosSum = {...arcadeCup.posSum};
        const roundWinner = standings[0];
        nextWins[roundWinner.playerId] = (nextWins[roundWinner.playerId] ?? 0) + 1;
        standings.forEach((p, idx) => {
          nextPosSum[p.playerId] = (nextPosSum[p.playerId] ?? 0) + (idx + 1);
        });

        let champion: {nickname: string; isMe: boolean; wins: number} | null = null;
        // Best-of-3: first racer to reach 2 round wins is Champion!
        if ((nextWins[roundWinner.playerId] ?? 0) >= 2) {
          champion = {
            nickname: roundWinner.isMe ? nickname : roundWinner.nickname,
            isMe: roundWinner.isMe,
            wins: nextWins[roundWinner.playerId],
          };
        } else if (arcadeCup.roundIndex >= 2) {
          // Round 3 finished with 1-1-1 tie: best average rank (lowest posSum) wins!
          const sortedCup = [...standings].sort((a, b) => {
            const wDiff = (nextWins[b.playerId] ?? 0) - (nextWins[a.playerId] ?? 0);
            if (wDiff !== 0) return wDiff;
            return (nextPosSum[a.playerId] ?? 99) - (nextPosSum[b.playerId] ?? 99);
          });
          const best = sortedCup[0];
          champion = {
            nickname: best.isMe ? nickname : best.nickname,
            isMe: best.isMe,
            wins: nextWins[best.playerId] ?? 0,
          };
        }

        if (champion?.isMe) {
          setProgress((prev) => {
            const next = {...prev, fruits: prev.fruits + 150};
            saveProgress(next);
            return next;
          });
        }

        setArcadeCup((prev) =>
          prev
            ? {
                ...prev,
                wins: nextWins,
                posSum: nextPosSum,
                lastStandings: standings,
                cupChampion: champion,
              }
            : prev,
        );
      }

      if (finalScore >= 100) {
        setScoreSubmittedNotice('Guardando en Ranking Online...');
        void submitOnlineScore({
          nickname,
          score: finalScore,
          distance: totalDistance,
          skinId: progress.equippedSkin,
          worldId: overrideWorld ?? progress.equippedWorld,
          trackSeed,
        })
          .then((ok) => {
            setScoreSubmittedNotice(
              ok ? `✓ ¡Ronda Arcade guardada en el Ranking Online!` : '',
            );
          })
          .catch(() => setScoreSubmittedNotice(''));
      }
    },
    [
      arcadeCup,
      nickname,
      overrideWorld,
      progress.equippedSkin,
      progress.equippedWorld,
      trackSeed,
    ],
  );

  const initGame = useCallback(() => {
    if (persistenceEnabled && !runWonRef.current) {
      startRun(gameStateRef.current.level, levelStartScoreRef.current, {
        arcade: isArcadeMode,
      });
    } else {
      handleStartArcade();
    }
  }, [startRun, persistenceEnabled, isArcadeMode, handleStartArcade]);

  const resetGame = useCallback(() => {
    startRun(1, 0);
  }, [startRun]);

  const handleQuitToMenu = useCallback(() => {
    setIsGameMenuOpen(false);
    setIsHowToPlayOpen(false);
    setIsShopOpen(false);
    setIsMultiplayerOpen(false);
    setIsLeaderboardOpen(false);
    setIsMissionsOpen(false);
    setActiveChallenge(null);
    setOverrideWorld(null);
    setIsLiveRace(false);
    setActiveRaceGoal(0);
    setVisibleToast(null);
    setPopups([]);
    gameAudio.playCrispClick();
    setGameState((prev) => ({...prev, status: 'START'}));
  }, []);

  const handleMissionEvent = useCallback((metric: MissionMetric, delta: number) => {
    setMissions((prev) => {
      const res = advanceMissions(prev, metric, delta);
      if (res.completed.length > 0 && res.totalReward > 0) {
        setProgress((p) => {
          const next = {...p, fruits: p.fruits + res.totalReward};
          saveProgress(next);
          return next;
        });
        gameAudio.playPowerupChime();
        haptics.pickup();
        const first = res.completed[0];
        setMissionBanner(`🎯 ¡MISIÓN CUMPLIDA! ${first.title} (+${res.totalReward} 🍊)`);
        if (missionBannerTimerRef.current !== null) {
          window.clearTimeout(missionBannerTimerRef.current);
        }
        missionBannerTimerRef.current = window.setTimeout(() => {
          setMissionBanner('');
          missionBannerTimerRef.current = null;
        }, 2800);
      }
      return res.next;
    });
  }, []);

  const handleClaimDailyChest = useCallback(() => {
    const res = claimDailyChest();
    if (!res.claimed) return;
    setDailyChest(res.state);
    setProgress((p) => {
      const next = {...p, fruits: p.fruits + res.reward};
      saveProgress(next);
      return next;
    });
    gameAudio.playPowerupChime();
    haptics.stampede();
    setMissionBanner(`🎁 ¡COFRE DIARIO! +${res.reward} 🍊 (Día ${res.state.streak}/7)`);
    if (missionBannerTimerRef.current !== null) {
      window.clearTimeout(missionBannerTimerRef.current);
    }
    missionBannerTimerRef.current = window.setTimeout(() => {
      setMissionBanner('');
      missionBannerTimerRef.current = null;
    }, 3000);
  }, []);

  const handlePlayDailyTrack = useCallback(() => {
    const daily = getDailyChallengeInfo();
    startRun(1, 0, {
      seed: daily.seed,
      worldId: daily.world.id,
      challenge: {
        targetNickname: `Pista del Día (${daily.dateStr})`,
        targetScore: dailyEntries[0]?.score ?? 0,
        trackSeed: daily.seed,
        worldId: daily.world.id,
        isDaily: true,
      },
      liveRace: false,
    });
  }, [dailyEntries, startRun]);

  const handleChangeNickname = useCallback((val: string) => {
    setNickname(val);
    const clean = setPlayerNickname(val);
    void roomRef.current?.updateMyPresence(clean, progress.equippedSkin, progress.equippedAnimal);
  }, [progress.equippedSkin, progress.equippedAnimal]);

  const handleLoadLeaderboard = useCallback(async () => {
    setLeaderboardLoading(true);
    setLeaderboardError('');
    try {
      const daily = getDailyChallengeInfo();
      const [globalList, todayList] = await Promise.all([
        fetchOnlineLeaderboard(25),
        fetchOnlineLeaderboard(20, daily.seed),
      ]);
      setLeaderboardEntries(globalList);
      setDailyEntries(todayList);
    } catch {
      setLeaderboardError('Sin conexión para cargar el ranking online');
    } finally {
      setLeaderboardLoading(false);
    }
  }, []);

  const handleOpenLeaderboard = useCallback(() => {
    gameAudio.playCrispClick();
    setIsLeaderboardOpen(true);
    void handleLoadLeaderboard();
  }, [handleLoadLeaderboard]);

  const handleLeaveRoom = useCallback(() => {
    roomRef.current?.disconnect();
    roomRef.current = null;
    void lobbyDirRef.current?.stopAdvertising();
    rivalsMapRef.current.clear();
    setLiveRivalsSnapshot([]);
    setRoomCode(null);
    setIsRoomHost(false);
    setRoomStatus('idle');
    setRoomError('');
    setRoomMembers([]);
    setIsLiveRace(false);
    setActiveRaceGoal(0);
    setSessionWins({});
    setActiveCupRound(1);
  }, []);

  // Subscribe to live Public Rooms Directory whenever Multiplayer modal is open or hosting a room
  useEffect(() => {
    if (!isMultiplayerOpen && !roomCode) {
      if (lobbyDirRef.current) {
        lobbyDirRef.current.disconnect();
        lobbyDirRef.current = null;
      }
      return;
    }
    if (!lobbyDirRef.current) {
      const dir = new PublicLobbyDirectory();
      lobbyDirRef.current = dir;
      dir.subscribe((rooms) => {
        setPublicRooms(rooms);
      });
    }
  }, [isMultiplayerOpen, roomCode]);

  // Keep public room advertisement synced with host settings & player count
  useEffect(() => {
    if (isRoomHost && roomCode && roomStatus === 'connected' && lobbyDirRef.current) {
      void lobbyDirRef.current.advertiseRoom({
        code: roomCode,
        hostPlayerId: getPlayerId(),
        hostNickname: nickname,
        worldId: raceWorldChoice,
        goalMeters: raceGoalMeters,
        playerCount: Math.max(1, roomMembers.length),
        status: isLiveRace && gameState.status === 'PLAYING' ? 'racing' : 'waiting',
      });
    }
  }, [
    isRoomHost,
    roomCode,
    roomStatus,
    nickname,
    raceWorldChoice,
    raceGoalMeters,
    roomMembers.length,
    isLiveRace,
    gameState.status,
  ]);

  const connectRoom = useCallback(
    (code: string, host: boolean) => {
      handleLeaveRoom();
      const room = new LiveRaceRoom(code, host);
      roomRef.current = room;
      setRoomCode(room.code);
      setIsRoomHost(host);
      setRoomError('');
      room.connect(nickname, progress.equippedSkin, progress.equippedAnimal, {
        onStatusChange: (status, msg) => {
          setRoomStatus(status);
          if (msg) setRoomError(msg);
        },
        onMembersChange: (members) => {
          setRoomMembers(members);
        },
        onRaceStart: (payload) => {
          const mode: RaceMode = payload.mode ?? 'normal';
          setActiveRaceMode(mode);
          setActiveCupRound(payload.cupRound ?? 1);
          setLightningCooldown(0);
          setToxicFartBanner('');
          startRun(1, 0, {
            seed: payload.seed,
            worldId: payload.worldId,
            challenge: null,
            liveRace: true,
            goalMeters: mode === 'survival' ? 0 : payload.goalMeters || 800,
          });
        },
        onRivalUpdate: (telemetry) => {
          rivalsMapRef.current.set(telemetry.playerId, telemetry);
          setLiveRivalsSnapshot(Array.from(rivalsMapRef.current.values()));
        },
        onSabotage: (sab) => {
          const em = sab.powerEmoji || (sab.kind === 'fart_cloud' ? '🫧' : '⚡');
          const nm =
            sab.powerName ||
            (sab.kind === 'fart_cloud' ? 'Tormenta de Burbujas' : 'Rayo');
          if (
            sab.kind === 'fart_cloud' ||
            sab.kind === 'bubbles' ||
            sab.kind === 'water_jet' ||
            sab.kind === 'vines' ||
            sab.kind === 'frost'
          ) {
            gameAudio.playNitroBoost(false);
            haptics.hurt();
            setToxicFartBanner(`${em} ¡${sab.fromNickname} LANZÓ ${nm.toUpperCase()}!`);
            if (toxicFartTimerRef.current !== null) window.clearTimeout(toxicFartTimerRef.current);
            toxicFartTimerRef.current = window.setTimeout(() => {
              setToxicFartBanner('');
              toxicFartTimerRef.current = null;
            }, 1850);
          }
          if (sab.kind !== 'fart_cloud') {
            setIncomingPower((prev) => ({
              seq: (prev?.seq ?? 0) + 1,
              kind: sab.kind,
              fromNickname: sab.fromNickname,
              emoji: em,
              name: nm,
            }));
          }
        },
        onEmote: (em) => {
          gameAudio.playCrispClick();
          setEmoteToast(`${em.emoji} ${em.fromNickname}`);
          if (emoteTimerRef.current !== null) window.clearTimeout(emoteTimerRef.current);
          emoteTimerRef.current = window.setTimeout(() => {
            setEmoteToast('');
            emoteTimerRef.current = null;
          }, 2200);
        },
      });
    },
    [handleLeaveRoom, nickname, progress.equippedSkin, progress.equippedAnimal, startRun],
  );

  const handleCreateRoom = useCallback(() => {
    gameAudio.playConfirmSelect();
    setRaceWorldChoice(progress.equippedWorld);
    connectRoom(generateRoomCode(), true);
  }, [connectRoom, progress.equippedWorld]);

  const handleJoinRoom = useCallback(
    (code: string) => {
      gameAudio.playConfirmSelect();
      connectRoom(code, false);
    },
    [connectRoom],
  );

  const handleHostStartRace = useCallback(
    async (cupRoundOverride?: number) => {
      const room = roomRef.current;
      if (!room || !room.isHost) return;
      const seed = generateTrackSeed();
      const cupWorlds: WorldThemeId[] = ['savanna', 'snow', 'volcano'];
      const round = cupRoundOverride ?? 1;
      const world: WorldThemeId =
        raceMode === 'cup' ? cupWorlds[(round - 1) % cupWorlds.length] : raceWorldChoice;
      const goal =
        raceMode === 'survival' ? 0 : raceMode === 'cup' ? 600 : raceGoalMeters;
      setActiveRaceMode(raceMode);
      setActiveCupRound(round);
      setLightningCooldown(0);
      setToxicFartBanner('');
      await room.broadcastRaceStart(seed, world, goal, raceMode, round);
      startRun(1, 0, {
        seed,
        worldId: world,
        challenge: null,
        liveRace: true,
        goalMeters: goal,
      });
    },
    [raceMode, raceWorldChoice, raceGoalMeters, startRun],
  );

  // Tick Character Power 1 & Power 2 cooldowns every second in ALL modes (Arcade, Endless & Multiplayer!)
  useEffect(() => {
    if (gameState.status !== 'PLAYING' || (power1Cooldown <= 0 && power2Cooldown <= 0)) return;
    const tid = window.setTimeout(() => {
      setPower1Cooldown((c) => Math.max(0, c - 1));
      setPower2Cooldown((c) => Math.max(0, c - 1));
    }, 1000);
    return () => window.clearTimeout(tid);
  }, [gameState.status, power1Cooldown, power2Cooldown]);

  const handleFireCharacterPower = useCallback(
    (slot: 1 | 2) => {
      if (gameState.status !== 'PLAYING') return;
      if (slot === 1 && power1Cooldown > 0) return;
      if (slot === 2 && power2Cooldown > 0) return;
      const charDef = getAnimalById(progress.equippedAnimal);
      const p = slot === 1 ? charDef.power : charDef.power2;
      if (slot === 1) setPower1Cooldown(p.cooldownSec);
      else setPower2Cooldown(p.cooldownSec);

      // Fire 3D beam/wave & clear obstacles in Arcade, Endless, AND Multiplayer!
      setPlayerPowerTrigger((prev) => ({
        seq: (prev?.seq ?? 0) + 1,
        slot,
        def: p,
      }));

      // If in a Live Multiplayer race, ALSO fire the sabotage attack at the leading rival!
      if (isLiveRace && roomRef.current) {
        const leader = liveRivalsSnapshot
          .filter((r) => !r.ended)
          .sort((a, b) => b.distance - a.distance)[0];
        if (leader) {
          roomRef.current.sendSabotage(
            nickname,
            p.id,
            leader.playerId,
            p.emoji,
            p.name,
          );
          setEmoteToast(`${p.emoji} ¡${p.name.toUpperCase()} A ${leader.nickname}!`);
          if (emoteTimerRef.current !== null) window.clearTimeout(emoteTimerRef.current);
          emoteTimerRef.current = window.setTimeout(() => {
            setEmoteToast('');
            emoteTimerRef.current = null;
          }, 2000);
        }
      }
    },
    [
      gameState.status,
      isLiveRace,
      liveRivalsSnapshot,
      nickname,
      power1Cooldown,
      power2Cooldown,
      progress.equippedAnimal,
    ],
  );

  // Tick Lightning sabotage cooldown every second during live races
  useEffect(() => {
    if (!isLiveRace || gameState.status !== 'PLAYING' || lightningCooldown <= 0) return;
    const tid = window.setTimeout(() => setLightningCooldown((c) => Math.max(0, c - 1)), 1000);
    return () => window.clearTimeout(tid);
  }, [isLiveRace, gameState.status, lightningCooldown]);

  const handleSendEmote = useCallback(
    (emoji: string) => {
      if (!roomRef.current) return;
      gameAudio.playCrispClick();
      roomRef.current.sendEmote(nickname, emoji);
      setEmoteToast(`${emoji} ${nickname}`);
      if (emoteTimerRef.current !== null) window.clearTimeout(emoteTimerRef.current);
      emoteTimerRef.current = window.setTimeout(() => {
        setEmoteToast('');
        emoteTimerRef.current = null;
      }, 2000);
    },
    [nickname],
  );

  const handleFireLightning = useCallback(() => {
    if (!isLiveRace || !roomRef.current || lightningCooldown > 0) return;
    const leader = liveRivalsSnapshot
      .filter((r) => !r.ended)
      .sort((a, b) => b.distance - a.distance)[0];
    if (!leader) return;
    const myPower = getAnimalById(progress.equippedAnimal).power;
    setLightningCooldown(12);
    gameAudio.playPowerupChime();
    haptics.smash(true);
    roomRef.current.sendSabotage(
      nickname,
      myPower.id,
      leader.playerId,
      myPower.emoji,
      myPower.name,
    );
    setEmoteToast(`${myPower.emoji} ¡${myPower.name.toUpperCase()} A ${leader.nickname}!`);
    if (emoteTimerRef.current !== null) window.clearTimeout(emoteTimerRef.current);
    emoteTimerRef.current = window.setTimeout(() => {
      setEmoteToast('');
      emoteTimerRef.current = null;
    }, 2200);
  }, [isLiveRace, lightningCooldown, liveRivalsSnapshot, nickname, progress.equippedAnimal]);

  const handleFartSabotage = useCallback(() => {
    if (!isLiveRace || !roomRef.current) return;
    roomRef.current.sendSabotage(nickname, 'fart_cloud');
  }, [isLiveRace, nickname]);

  const handleLiveTelemetry = useCallback(
    (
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
      force = false,
    ) => {
      if (snap.finished && snap.finishTimeSec != null) {
        setMyFinishTimeSec(snap.finishTimeSec);
      }
      if (!isLiveRace || !roomRef.current) return;
      roomRef.current.sendTelemetry(
        {
          nickname,
          skinId: progress.equippedSkin,
          animalId: progress.equippedAnimal,
          ...snap,
        },
        force,
      );
    },
    [isLiveRace, nickname, progress.equippedSkin, progress.equippedAnimal],
  );

  // Clean up Realtime room & public lobby directory on unmount
  useEffect(() => {
    return () => {
      roomRef.current?.disconnect();
      lobbyDirRef.current?.disconnect();
    };
  }, []);

  const handleEarnFruits = useCallback((amount: number) => {
    if (amount <= 0) return;
    setProgress((prev) => {
      const next: PlayerProgress = {...prev, fruits: prev.fruits + amount};
      saveProgress(next);
      return next;
    });
  }, []);

  const handleSelectOrBuyAnimal = useCallback((animalId: AnimalId) => {
    const def = getAnimalById(animalId);
    setProgress((prev) => {
      const owned = prev.ownedAnimals.includes(animalId);
      if (owned) {
        gameAudio.playConfirmSelect();
        haptics.tap();
        const next: PlayerProgress = {...prev, equippedAnimal: animalId};
        saveProgress(next);
        return next;
      }
      if (prev.fruits < def.price) {
        gameAudio.playCrispClick();
        return prev;
      }
      gameAudio.playPowerupChime();
      haptics.pickup();
      const next: PlayerProgress = {
        ...prev,
        fruits: prev.fruits - def.price,
        ownedAnimals: [...prev.ownedAnimals, animalId],
        equippedAnimal: animalId,
      };
      saveProgress(next);
      return next;
    });
  }, []);

  const handleSelectOrBuySkin = useCallback((skinId: RhinoSkinId) => {
    const def = getSkinById(skinId);
    setProgress((prev) => {
      const owned = prev.ownedSkins.includes(skinId);
      if (owned) {
        gameAudio.playConfirmSelect();
        haptics.tap();
        const next: PlayerProgress = {...prev, equippedSkin: skinId};
        saveProgress(next);
        return next;
      }
      if (prev.fruits < def.price) {
        gameAudio.playCrispClick();
        return prev;
      }
      gameAudio.playPowerupChime();
      haptics.pickup();
      const next: PlayerProgress = {
        ...prev,
        fruits: prev.fruits - def.price,
        ownedSkins: [...prev.ownedSkins, skinId],
        equippedSkin: skinId,
      };
      saveProgress(next);
      return next;
    });
  }, []);

  const handleBuyUpgrade = useCallback((key: UpgradeKey) => {
    const def = UPGRADE_DEFS.find((u) => u.key === key);
    if (!def) return;
    setProgress((prev) => {
      const curLvl = prev.upgrades[key];
      if (curLvl >= def.costs.length) return prev;
      const cost = def.costs[curLvl];
      if (prev.fruits < cost) {
        gameAudio.playCrispClick();
        return prev;
      }
      gameAudio.playPowerupChime();
      haptics.pickup();
      const next: PlayerProgress = {
        ...prev,
        fruits: prev.fruits - cost,
        upgrades: {...prev.upgrades, [key]: curLvl + 1},
      };
      saveProgress(next);
      return next;
    });
  }, []);

  const handleSelectOrBuyWorld = useCallback((worldId: WorldThemeId) => {
    const def = getWorldById(worldId);
    setProgress((prev) => {
      const owned = prev.ownedWorlds.includes(worldId);
      if (owned) {
        gameAudio.playConfirmSelect();
        haptics.tap();
        const next: PlayerProgress = {...prev, equippedWorld: worldId};
        saveProgress(next);
        return next;
      }
      if (prev.fruits < def.price) {
        gameAudio.playCrispClick();
        return prev;
      }
      gameAudio.playPowerupChime();
      haptics.pickup();
      const next: PlayerProgress = {
        ...prev,
        fruits: prev.fruits - def.price,
        ownedWorlds: [...prev.ownedWorlds, worldId],
        equippedWorld: worldId,
      };
      saveProgress(next);
      return next;
    });
  }, []);

  const handleRevive = useCallback(() => {
    if (hud.revivedUsed || progress.fruits < REVIVE_COST) return;
    setProgress((prev) => {
      if (prev.fruits < REVIVE_COST) return prev;
      const next: PlayerProgress = {...prev, fruits: prev.fruits - REVIVE_COST};
      saveProgress(next);
      return next;
    });
    setGameState((prev) => ({...prev, status: 'PLAYING'}));
    setReviveTrigger((c) => c + 1);
  }, [hud.revivedUsed, progress.fruits]);

  const handleTogglePause = useCallback(() => {
    gameAudio.playCrispClick();
    setIsHowToPlayOpen(false);
    setIsGameMenuOpen((prev) => !prev);
  }, []);

  const handleToggleSfx = useCallback(() => {
    const nextMuted = gameAudio.toggleMute();
    setSfxMuted(nextMuted);
    if (!nextMuted) gameAudio.playCrispClick();
  }, []);

  const handleToggleMusic = useCallback(() => {
    setMusicMuted((prev) => !prev);
    gameAudio.playCrispClick();
  }, []);

  const handleToggleVisualStyle = useCallback(() => {
    setVisualStyle((prev) => {
      const next = prev === '2d' ? '3d' : '2d';
      try {
        localStorage.setItem('rhino_stampede_visual_style', next);
      } catch {
        // Ignore storage errors
      }
      return next;
    });
    gameAudio.playCrispClick();
  }, []);

  const handleToggleQuality = useCallback(() => {
    setGraphicsQuality((prev) => {
      const next = prev === 'ultra' ? 'low' : prev === 'low' ? 'high' : 'ultra';
      try {
        localStorage.setItem('rhino_stampede_quality', next);
      } catch {
        // Ignore storage errors
      }
      return next;
    });
    gameAudio.playCrispClick();
  }, []);

  const handleToggleHaptics = useCallback(() => {
    setHapticsOn((prev) => {
      const next = !prev;
      haptics.setEnabled(next);
      return next;
    });
    gameAudio.playCrispClick();
  }, []);

  const handleInstallUpdate = useCallback(
    (target?: UpdateCheckResult) => {
      const info = target ?? updateInfo;
      if (!info?.hasUpdate) return;
      if (!target) gameAudio.playConfirmSelect();
      setDownloadStatus({
        status: 'downloading',
        progress: 0,
        message: info.canAutoOta
          ? `Actualizando automáticamente a v${info.latestVersion}...`
          : 'Iniciando descarga...',
      });
      startUpdate(info);
    },
    [updateInfo],
  );

  const handleCheckUpdates = useCallback(
    async (silent = false) => {
      setUpdateChecking(true);
      if (!silent) setUpdateNotice('Buscando actualización...');
      try {
        const res = await checkForAppUpdate();
        setUpdateInfo(res);
        // Automatic instant OTA update on Start screen (no APK reinstall needed!)
        if (
          silent &&
          res.hasUpdate &&
          res.canAutoOta &&
          gameStateRef.current.status === 'START'
        ) {
          handleInstallUpdate(res);
          return;
        }
        if (!silent) {
          setUpdateNotice(
            res.hasUpdate
              ? `¡Nueva versión v${res.latestVersion} lista!`
              : `Ya tienes la última versión (v${res.currentVersion})`,
          );
        }
      } catch (err) {
        if (!silent) {
          const msg = err instanceof Error ? err.message : '';
          setUpdateNotice(
            typeof navigator !== 'undefined' && !navigator.onLine
              ? 'Sin conexión a internet'
              : msg
                ? `No se pudo comprobar (${msg}). Reintentá en unos segundos.`
                : 'No se pudo comprobar ahora. Reintentá en unos segundos.',
          );
        }
      } finally {
        setUpdateChecking(false);
      }
    },
    [handleInstallUpdate],
  );

  // Auto-check GitHub Releases silently ONCE on launch & subscribe to native OTA/APK progress
  const hasAutoCheckedRef = useRef(false);
  useEffect(() => {
    if (!hasAutoCheckedRef.current) {
      hasAutoCheckedRef.current = true;
      void handleCheckUpdates(true);
    }
    return subscribeUpdateStatus((detail) => {
      setDownloadStatus(detail);
    });
  }, [handleCheckUpdates]);

  // Native Android Back button integration (dispatched by MainActivity.java)
  useEffect(() => {
    const onAndroidBack = (ev: Event) => {
      if (isMissionsOpen) {
        ev.preventDefault();
        setIsMissionsOpen(false);
        gameAudio.playCrispClick();
      } else if (isMultiplayerOpen) {
        ev.preventDefault();
        setIsMultiplayerOpen(false);
        gameAudio.playCrispClick();
      } else if (isLeaderboardOpen) {
        ev.preventDefault();
        setIsLeaderboardOpen(false);
        gameAudio.playCrispClick();
      } else if (isShopOpen) {
        ev.preventDefault();
        setIsShopOpen(false);
        gameAudio.playCrispClick();
      } else if (isHowToPlayOpen) {
        ev.preventDefault();
        setIsHowToPlayOpen(false);
        gameAudio.playCrispClick();
      } else if (isGameMenuOpen) {
        ev.preventDefault();
        setIsGameMenuOpen(false);
        gameAudio.playCrispClick();
      } else if (gameStateRef.current.status === 'PLAYING') {
        ev.preventDefault();
        setIsGameMenuOpen(true);
        gameAudio.playCrispClick();
      } else if (gameStateRef.current.status === 'GAME_OVER') {
        ev.preventDefault();
        handleQuitToMenu();
      }
    };
    window.addEventListener('android-back', onAndroidBack);
    return () => window.removeEventListener('android-back', onAndroidBack);
  }, [isMissionsOpen, isMultiplayerOpen, isLeaderboardOpen, isShopOpen, isHowToPlayOpen, isGameMenuOpen, handleQuitToMenu]);

  // --- PLAYGROUND SDK SCORE & LIFECYCLE REPORTING ---
  usePlaygroundGameLifecycle(gameState, sdk);

  // Auto-start when ?autoplay is in the URL
  const hasAutoplayed = useRef(false);
  useEffect(() => {
    if (
      !hasAutoplayed.current &&
      new URLSearchParams(window.location.search).has('autoplay')
    ) {
      hasAutoplayed.current = true;
      initGame();
    }
  }, [initGame]);

  const isMusicPlaying =
    gameState.status === 'PLAYING' &&
    !isGameMenuOpen &&
    !isHowToPlayOpen &&
    !isShopOpen &&
    !isMultiplayerOpen &&
    !isLeaderboardOpen &&
    !isMissionsOpen;
  const furyFull = hud.fury >= 100 && !hud.stampedeActive;
  const dailyChestReady = canClaimDailyChest(dailyChest);
  const activeAnimalDef = getAnimalById(progress.equippedAnimal);
  const activeSkin = getSkinById(progress.equippedSkin);
  const activeWorld = getWorldById(overrideWorld ?? progress.equippedWorld);
  const qualityLabel =
    graphicsQuality === 'ultra'
      ? 'Gama Baja'
      : graphicsQuality === 'low'
        ? 'Fluido'
        : 'Alto';
  const myPlayerId = getPlayerId();
  const activeArcadeRoundStages = arcadeCup
    ? arcadeCup.rounds[arcadeCup.roundIndex]
    : ARCADE_STAGES;
  const rivalRoster = isLiveRace
    ? roomMembers
        .filter((m) => m.playerId !== myPlayerId)
        .map((m) => ({
          playerId: m.playerId,
          nickname: m.nickname,
          skinId: m.skinId,
          animalId: m.animalId,
        }))
    : isArcadeMode && arcadeCup
      ? arcadeCup.bots.map((b) => ({
          playerId: b.playerId,
          nickname: b.nickname,
          skinId: b.skinId,
          animalId: b.animalId,
        }))
      : [];
  const liveStandings = isLiveRace
    ? [
        {
          playerId: myPlayerId,
          nickname: `${nickname} (Tú)`,
          animalEmoji: activeAnimalDef.emoji,
          distance: hud.distance,
          score: hud.score,
          hearts: hud.hearts,
          ended: gameState.status === 'GAME_OVER',
          finished: hud.finishedRace,
          finishTimeSec: myFinishTimeSec ?? undefined,
          isMe: true,
        },
        ...liveRivalsSnapshot.map((r) => ({
          playerId: r.playerId,
          nickname: r.nickname,
          animalEmoji: getAnimalById(r.animalId ?? 'rhino').emoji,
          distance: r.distance,
          score: r.score,
          hearts: r.hearts,
          ended: r.ended,
          finished: Boolean(r.finished),
          finishTimeSec: r.finishTimeSec,
          isMe: false,
        })),
      ].sort((a, b) => {
        // 1) Finishers rank first by fastest finishTimeSec!
        if (a.finished !== b.finished) return a.finished ? -1 : 1;
        if (a.finished && b.finished) {
          return (a.finishTimeSec ?? 9999) - (b.finishTimeSec ?? 9999);
        }
        // 2) Active racers rank above KO'd racers
        if (a.ended !== b.ended) return a.ended ? 1 : -1;
        // 3) Furthest distance leads the race
        return b.distance - a.distance || b.score - a.score;
      })
    : [];
  const stampedeDuration = getEffectiveStampedeDuration(progress);
  const magnetDuration = getEffectiveMagnetDuration(progress);
  const fruitFuryGain = getEffectiveFruitFuryGain(progress);
  const canAffordAnything =
    ANIMAL_CATALOG.some(
      (a) => !progress.ownedAnimals.includes(a.id) && progress.fruits >= a.price,
    ) ||
    RHINO_SKINS.some(
      (s) => !progress.ownedSkins.includes(s.id) && progress.fruits >= s.price,
    ) ||
    WORLD_THEMES.some(
      (w) => !progress.ownedWorlds.includes(w.id) && progress.fruits >= w.price,
    ) ||
    UPGRADE_DEFS.some(
      (u) =>
        progress.upgrades[u.key] < u.costs.length &&
        progress.fruits >= u.costs[progress.upgrades[u.key]],
    );

  if (activeBrawlMode) {
    return (
      <GameBrawl
        subMode={activeBrawlMode}
        activeAnimal={progress.equippedAnimal}
        activeSkin={activeSkin}
        activeWorld={activeWorld}
        spriteMode={visualStyle}
        playerNickname={nickname}
        onEarnFruits={handleEarnFruits}
        onExitToMenu={() => {
          gameAudio.playCrispClick();
          setActiveBrawlMode(null);
        }}
      />
    );
  }

  return (
    <div
      className="fixed inset-0 overflow-hidden touch-none flex flex-col select-none text-amber-50"
      style={{
        fontFamily: THEME.fontBody,
        backgroundColor: '#2e180c',
      }}>
      <style>{`
        @keyframes rhinoPopupFloat {
          0% { opacity: 0; transform: translate(-50%, -40%) scale(0.65); }
          18% { opacity: 1; transform: translate(-50%, -75%) scale(1.14); }
          65% { opacity: 1; transform: translate(-50%, -135%) scale(1.0); }
          100% { opacity: 0; transform: translate(-50%, -190%) scale(0.88); }
        }
      `}</style>
      <BackgroundMusic
        url={getConfig('backgroundMusicUrl')}
        isPlaying={isMusicPlaying}
        isMuted={musicMuted}
        volume={getConfig('defaultMusicVolume')}
      />

      {/* Compact Top HUD Header (zero horizontal overflow at 360px, reserved Menu corner) */}
      {gameState.status === 'PLAYING' && (
        <header className="w-full max-w-full overflow-x-hidden flex flex-wrap items-center justify-between gap-x-1.5 gap-y-1 px-2 sm:px-3 py-1.5 bg-[#2e180c]/90 border-b border-amber-600/50 z-20 shrink-0">
          {/* Left Readouts: Hearts, Score, Distance, Combo */}
          <div className="flex flex-wrap min-w-0 items-center gap-1 sm:gap-2">
            {/* Hearts (+ Stegosaurus Shield icon when active!) */}
            <div
              className="flex items-center gap-0.5 px-1.5 py-0.5 rounded-full bg-[#472512] border border-amber-500/40 shrink-0"
              aria-label={`Corazones: ${hud.hearts}`}>
              {Array.from({length: hud.maxHearts}).map((_, idx) => (
                <HeartIcon key={idx} filled={idx < hud.hearts} />
              ))}
              {hud.shieldActive && (
                <Shield size={14} className="text-cyan-300 ml-0.5 shrink-0" />
              )}
            </div>

            {/* Score */}
            <div className="flex items-center gap-1 px-1.5 py-0.5 rounded-full bg-[#472512] border border-amber-500/40 text-[11px] sm:text-xs font-extrabold whitespace-nowrap">
              <span className="text-amber-300/90 max-[400px]:hidden">PUNTOS</span>
              <span className="text-amber-50 tabular-nums">{hud.score}</span>
            </div>

            {/* Distance */}
            <div className="flex items-center gap-0.5 px-1.5 py-0.5 rounded-full bg-[#472512] border border-amber-500/40 text-[11px] sm:text-xs font-extrabold whitespace-nowrap">
              <span className="text-amber-200 tabular-nums">{hud.distance}m</span>
            </div>

            {/* Golden Fruits Bank */}
            <div
              className="flex items-center gap-1 px-1.5 py-0.5 rounded-full bg-[#472512] border border-yellow-400/50 text-[11px] sm:text-xs font-extrabold whitespace-nowrap"
              aria-label={`Frutas: ${progress.fruits}`}>
              <span className="inline-block w-2.5 h-2.5 rounded-full bg-yellow-400 shadow-[0_0_6px_rgba(250,204,21,0.9)] shrink-0" />
              <span className="text-yellow-200 tabular-nums">{progress.fruits}</span>
            </div>

            {/* Best Score */}
            <div className="flex items-center gap-1 px-1.5 py-0.5 rounded-full bg-[#472512] border border-amber-500/35 text-[10px] sm:text-xs font-bold whitespace-nowrap max-[400px]:hidden">
              <Trophy size={12} className="text-amber-400 shrink-0" />
              <span className="text-amber-100 tabular-nums">{hud.bestScore}</span>
            </div>

            {/* Combo Multiplier */}
            {hud.combo > 1 && (
              <div className="flex items-center gap-1 px-2 py-0.5 rounded-full bg-gradient-to-r from-orange-500 to-amber-400 text-[#2e180c] text-[11px] sm:text-xs font-black whitespace-nowrap shadow-sm">
                <span>x{hud.combo}</span>
                <span className="w-7 h-1.5 rounded-full bg-[#2e180c]/30 overflow-hidden inline-block">
                  <span
                    className="block h-full bg-[#2e180c]/85"
                    style={{width: `${Math.round(hud.comboTimerNorm * 100)}%`}}
                  />
                </span>
              </div>
            )}

            {/* Active Magnet Timer */}
            {hud.magnetRemaining > 0 && (
              <div className="flex items-center gap-1 px-2 py-0.5 rounded-full bg-cyan-500 text-slate-950 text-[11px] sm:text-xs font-black whitespace-nowrap shadow-sm animate-pulse">
                <Magnet size={12} className="shrink-0" />
                <span className="tabular-nums">{hud.magnetRemaining}s</span>
              </div>
            )}

            {/* Active Reverse / Moonwalk Badge */}
            {hud.reverseActive && (
              <div className="flex items-center gap-1 px-2 py-0.5 rounded-full bg-fuchsia-500 text-white text-[11px] sm:text-xs font-black whitespace-nowrap shadow-sm">
                <span>↩️ ATRÁS x1.25</span>
              </div>
            )}

            {/* Fury Meter Bar */}
            <div className="flex items-center gap-1 px-1.5 py-0.5 rounded-full bg-[#472512] border border-amber-400/50 shrink-0">
              <Zap
                size={12}
                className={`shrink-0 ${
                  hud.stampedeActive || furyFull
                    ? 'text-yellow-300 animate-pulse'
                    : 'text-amber-400'
                }`}
              />
              <div className="w-14 sm:w-24 h-2.5 rounded-full bg-[#1f0f07] overflow-hidden border border-amber-700/60">
                <div
                  className={`h-full transition-all duration-75 ${
                    hud.stampedeActive
                      ? 'bg-gradient-to-r from-yellow-200 via-amber-300 to-orange-400'
                      : furyFull
                        ? 'bg-gradient-to-r from-amber-300 to-yellow-200 animate-pulse'
                        : 'bg-gradient-to-r from-orange-600 to-amber-400'
                  }`}
                  style={{width: `${hud.fury}%`}}
                />
              </div>
              <span className="text-[10px] font-black text-amber-200 whitespace-nowrap tabular-nums">
                {hud.stampedeActive
                  ? '¡YA!'
                  : furyFull
                    ? 'MÁX'
                    : `${hud.fury}%`}
              </span>
            </div>
          </div>

          {/* Reserved Top-Right Menu Button */}
          <button
            type="button"
            onClick={handleTogglePause}
            aria-label="Menú"
            className="shrink-0 min-h-[34px] px-2.5 py-1 rounded-lg bg-amber-500 hover:bg-amber-400 active:scale-95 text-[#2e180c] text-xs font-black tracking-wide border border-amber-200 shadow-sm cursor-pointer">
            Menú
          </button>
        </header>
      )}

      {/* Main 3D World Viewport (2.5D Fusion: always 3D Worlds, toggles characters & objects between 2D Animated & 3D!) */}
      <div className="flex-1 w-full min-h-0 relative overflow-hidden">
        <Game
          key={gameKey}
          gameState={gameState}
          setGameState={setGameState}
          gameStateRef={gameStateRef}
          externalInputRef={sharedInputRef}
          touchRef={touchRef}
          isPausedOverlay={
            isGameMenuOpen ||
            isHowToPlayOpen ||
            isShopOpen ||
            isMultiplayerOpen ||
            isLeaderboardOpen ||
            isMissionsOpen
          }
          assistOnRef={assistOnRef}
          bestScoreRef={bestScoreRef}
          graphicsQuality={graphicsQuality}
          spriteMode={visualStyle}
          activeAnimal={progress.equippedAnimal}
          activeSkin={activeSkin}
          activeWorld={activeWorld}
          trackSeed={trackSeed}
          raceGoalMeters={activeRaceGoal}
          arcadeMode={isArcadeMode && !isLiveRace}
          arcadeStages={isArcadeMode && !isLiveRace ? activeArcadeRoundStages : undefined}
          arcadeBots={isArcadeMode && !isLiveRace && arcadeCup ? arcadeCup.bots : undefined}
          onArcadeStandings={isArcadeMode && !isLiveRace ? setLiveArcadeStandings : undefined}
          onArcadeWorldAdvance={handleArcadeWorldAdvance}
          onArcadeVictory={handleArcadeVictory}
          rivalsRef={isLiveRace || (isArcadeMode && arcadeCup) ? rivalsMapRef : undefined}
          rivalRoster={rivalRoster}
          lightningSlowTrigger={lightningSlowTrigger}
          incomingPower={incomingPower}
          playerPowerTrigger={playerPowerTrigger}
          onFartSabotage={isLiveRace ? handleFartSabotage : undefined}
          onLiveTelemetry={isLiveRace ? handleLiveTelemetry : undefined}
          onMissionEvent={handleMissionEvent}
          stampedeDuration={stampedeDuration}
          magnetDuration={magnetDuration}
          fruitFuryGain={fruitFuryGain}
          reviveTrigger={reviveTrigger}
          onEarnFruits={handleEarnFruits}
          onHudUpdate={setHud}
          onSpawnPopup={handleSpawnPopup}
          onTogglePause={handleTogglePause}
          onToggleSfxMute={handleToggleSfx}
        />

        {/* Spatial Floating Impact Popups (+100 / x3 SMASH! / SPEED BOOST!) */}
        {gameState.status === 'PLAYING' &&
          !isGameMenuOpen &&
          !isHowToPlayOpen &&
          popups.length > 0 && (
            <div className="absolute inset-0 pointer-events-none z-20 overflow-hidden">
              {popups.map((p) => (
                <div
                  key={p.id}
                  className="absolute flex flex-col items-center leading-none whitespace-nowrap"
                  style={{
                    left: `${p.xPct}%`,
                    top: `${p.yPct}%`,
                    fontFamily: THEME.fontDisplay,
                    animation: 'rhinoPopupFloat 0.9s ease-out forwards',
                  }}>
                  <span
                    className={`font-black text-base sm:text-xl tracking-wide ${
                      p.tone === 'gold'
                        ? 'text-yellow-200'
                        : p.tone === 'surge'
                          ? 'text-cyan-200'
                          : p.tone === 'danger'
                            ? 'text-red-300'
                            : 'text-amber-200'
                    }`}
                    style={{
                      textShadow:
                        '0 2px 0 rgba(36,16,6,0.95), 0 0 10px rgba(0,0,0,0.65)',
                    }}>
                    {p.text}
                  </span>
                  {p.subText && (
                    <span
                      className="font-extrabold text-[11px] sm:text-xs text-white mt-0.5"
                      style={{textShadow: '0 1px 0 rgba(0,0,0,0.9)'}}>
                      {p.subText}
                    </span>
                  )}
                </div>
              ))}
            </div>
          )}

        {/* Standalone Launch Countdown Badge */}
        {gameState.status === 'PLAYING' &&
          !isGameMenuOpen &&
          !isHowToPlayOpen &&
          hud.countdownText && (
            <div className="absolute inset-0 flex items-center justify-center pointer-events-none z-20">
              <div
                className="px-6 py-2 rounded-2xl bg-[#2e180c]/75 border-2 border-amber-300 text-amber-300 text-4xl sm:text-5xl font-black tracking-wider shadow-2xl"
                style={{fontFamily: THEME.fontDisplay}}>
                {hud.countdownText}
              </div>
            </div>
          )}

        {/* Live Multiplayer Race MINI-MAP & Finish Track Bar OR Active Track Challenge */}
        {gameState.status === 'PLAYING' && !isGameMenuOpen && !isHowToPlayOpen && (
          <>
            {isLiveRace && activeRaceGoal > 0 && liveStandings.length > 0 && (
              <div className="absolute top-2 left-3 right-3 flex flex-col items-center gap-1 pointer-events-none z-20">
                {/* Horizontal Track Mini-Map (0m -> 🏁 Finish Line) */}
                <div className="w-full max-w-md rounded-full bg-[#1a0d07]/85 border border-cyan-400/70 px-3 py-1.5 shadow-lg">
                  <div className="relative w-full h-3 flex items-center">
                    <div className="w-full h-1.5 rounded-full bg-amber-950/90 overflow-hidden">
                      <div
                        className="h-full bg-gradient-to-r from-cyan-400 to-emerald-400 transition-all duration-100"
                        style={{
                          width: `${Math.min(100, Math.round((hud.distance / activeRaceGoal) * 100))}%`,
                        }}
                      />
                    </div>
                    <span className="absolute right-0 -top-1 text-xs">🏁</span>
                    {liveStandings.map((p) => {
                      const pct = Math.min(96, Math.max(2, (p.distance / activeRaceGoal) * 96));
                      return (
                        <span
                          key={p.playerId}
                          className={`absolute -top-1.5 -translate-x-1/2 text-sm transition-all duration-100 ${
                            p.isMe ? 'scale-125 z-10 drop-shadow-[0_0_6px_rgba(34,211,238,0.95)]' : 'opacity-90'
                          }`}
                          style={{left: `${pct}%`}}>
                          {p.animalEmoji}
                        </span>
                      );
                    })}
                  </div>
                </div>
                <div className="flex flex-wrap justify-center gap-1">
                  {liveStandings.slice(0, 4).map((p, idx) => (
                    <div
                      key={p.playerId}
                      className={`px-2 py-0.5 rounded-full text-[10px] font-black border tabular-nums ${
                        p.isMe
                          ? 'bg-cyan-400/95 text-slate-950 border-white'
                          : p.finished
                            ? 'bg-emerald-500 text-slate-950 border-emerald-100'
                            : p.ended
                              ? 'bg-zinc-900/80 text-zinc-400 border-zinc-600'
                              : 'bg-[#2e180c]/85 text-amber-100 border-amber-400/70'
                      }`}>
                      {idx + 1}º {p.animalEmoji} {p.nickname.slice(0, 10)} · {p.distance}/{activeRaceGoal}m{' '}
                      {p.finished ? '🏁' : p.ended ? 'KO' : `♥${p.hearts}`}
                    </div>
                  ))}
                </div>
              </div>
            )}
            {isArcadeMode && !isLiveRace && hud.arcadeStageGoal > 0 && (
              <div className="absolute top-2 left-3 right-3 flex flex-col items-center gap-1 pointer-events-none z-20">
                <div className="w-full max-w-md rounded-full bg-[#1a0d07]/85 border border-amber-400/75 px-3 py-1.5 shadow-lg">
                  <div className="flex items-center justify-between text-[10px] font-black text-amber-200 mb-0.5">
                    <span>
                      {arcadeCup ? `R${arcadeCup.roundIndex + 1}/3 · ` : ''}
                      M{hud.arcadeStageIndex + 1}/{activeArcadeRoundStages.length} · {activeWorld.emoji}{' '}
                      {activeWorld.name}
                    </span>
                    <span className="flex items-center gap-1.5 tabular-nums">
                      {liveArcadeStandings.length > 0 && (
                        <span className="px-1.5 py-0.2 rounded-full bg-amber-400 text-[#2e180c] text-[10px] font-black">
                          {Math.max(1, liveArcadeStandings.findIndex((p) => p.isMe) + 1)}º/6
                        </span>
                      )}
                      {Math.min(hud.arcadeStageDist, hud.arcadeStageGoal)}/{hud.arcadeStageGoal}m
                    </span>
                  </div>
                  <div className="relative w-full h-2.5 flex items-center">
                    <div className="w-full h-1.5 rounded-full bg-amber-950/90 overflow-hidden">
                      <div
                        className="h-full bg-gradient-to-r from-amber-400 via-cyan-400 to-fuchsia-400 transition-all duration-100"
                        style={{
                          width: `${Math.min(100, Math.round((hud.arcadeStageDist / hud.arcadeStageGoal) * 100))}%`,
                        }}
                      />
                    </div>
                    <span className="absolute right-0 -top-1 text-xs">
                      {hud.arcadeStageIndex < activeArcadeRoundStages.length - 1
                        ? `🌀${getWorldById(activeArcadeRoundStages[hud.arcadeStageIndex + 1].worldId).emoji}`
                        : '🏁'}
                    </span>
                    {/* All 5 AI Bot markers on the top Arcade radar */}
                    {liveArcadeStandings
                      .filter((p) => !p.isMe)
                      .map((bot) => {
                        const stageStart = Math.max(0, hud.distance - hud.arcadeStageDist);
                        const rel = bot.distance - stageStart;
                        const pct = Math.min(92, Math.max(2, (rel / hud.arcadeStageGoal) * 92));
                        return (
                          <span
                            key={bot.playerId}
                            className="absolute -top-1.5 -translate-x-1/2 text-xs opacity-90 transition-all duration-150"
                            style={{left: `${pct}%`}}>
                            {bot.emoji}
                          </span>
                        );
                      })}
                    {/* Player marker on top with bright golden glow */}
                    <span
                      className="absolute -top-2 -translate-x-1/2 text-base z-10 transition-all duration-100 drop-shadow-[0_0_6px_rgba(251,191,36,0.95)]"
                      style={{
                        left: `${Math.min(92, Math.max(3, (hud.arcadeStageDist / hud.arcadeStageGoal) * 92))}%`,
                      }}>
                      {activeAnimalDef.emoji}
                    </span>
                  </div>
                </div>
              </div>
            )}
            {activeChallenge && !isLiveRace && (
              <div className="absolute top-2 left-0 right-0 flex justify-center pointer-events-none z-20">
                <div
                  className={`px-3 py-0.5 rounded-full text-[11px] font-black border shadow-md ${
                    hud.score > activeChallenge.targetScore
                      ? 'bg-emerald-400 text-slate-950 border-emerald-100'
                      : 'bg-fuchsia-950/90 text-fuchsia-200 border-fuchsia-400/80'
                  }`}>
                  {hud.score > activeChallenge.targetScore
                    ? `🏆 ¡RETO SUPERADO! (${activeChallenge.targetNickname})`
                    : `⚔️ RETO: Supera ${activeChallenge.targetScore.toLocaleString()} pts de ${activeChallenge.targetNickname}`}
                </div>
              </div>
            )}
          </>
        )}

        {/* Colorful Bubble Storm Sabotage Overlay (1.9s family-friendly prank!) */}
        {toxicFartBanner && gameState.status === 'PLAYING' && (
          <div className="absolute inset-0 pointer-events-none z-30 flex items-center justify-center bg-cyan-400/35 backdrop-blur-[2px]">
            <div className="px-5 py-3 rounded-3xl bg-gradient-to-r from-cyan-400 via-sky-300 to-fuchsia-400 text-slate-950 border-4 border-white text-base sm:text-xl font-black shadow-2xl animate-bounce text-center">
              {toxicFartBanner}
            </div>
          </div>
        )}

        {/* Live Floating Emote Toast from Rivals or Self */}
        {emoteToast && (
          <div className="absolute top-28 left-3 right-3 flex justify-center pointer-events-none z-40">
            <div className="px-4 py-1.5 rounded-full bg-[#1a0d07]/90 border-2 border-cyan-300 text-white text-sm font-black shadow-xl">
              {emoteToast}
            </div>
          </div>
        )}

        {/* 2 Ergonomic Character Power Buttons arcing right above NITRO & SALTAR (thumb-friendly!) */}
        {gameState.status === 'PLAYING' &&
          !isGameMenuOpen &&
          !isHowToPlayOpen && (
            <>
              <div className="absolute right-3 bottom-24 sm:bottom-28 z-30 flex items-center gap-2 pointer-events-auto">
                <button
                  type="button"
                  disabled={power1Cooldown > 0}
                  onClick={() => handleFireCharacterPower(1)}
                  className={`w-14 h-14 rounded-full border-2 flex flex-col items-center justify-center leading-none shadow-xl cursor-pointer transition-transform active:scale-90 ${
                    power1Cooldown <= 0
                      ? `${activeAnimalDef.power.btnClass}`
                      : 'bg-[#2e180c]/80 text-amber-200/70 border-amber-500/40'
                  }`}>
                  <span className="text-lg">{activeAnimalDef.power.emoji}</span>
                  <span className="text-[9px] font-black mt-0.5 tracking-tight">
                    {power1Cooldown <= 0 ? activeAnimalDef.power.shortLabel : `${power1Cooldown}s`}
                  </span>
                </button>
                <button
                  type="button"
                  disabled={power2Cooldown > 0}
                  onClick={() => handleFireCharacterPower(2)}
                  className={`w-14 h-14 rounded-full border-2 flex flex-col items-center justify-center leading-none shadow-xl cursor-pointer transition-transform active:scale-90 -translate-y-2 ${
                    power2Cooldown <= 0
                      ? `${activeAnimalDef.power2.btnClass}`
                      : 'bg-[#2e180c]/80 text-amber-200/70 border-amber-500/40'
                  }`}>
                  <span className="text-lg">{activeAnimalDef.power2.emoji}</span>
                  <span className="text-[9px] font-black mt-0.5 tracking-tight">
                    {power2Cooldown <= 0 ? activeAnimalDef.power2.shortLabel : `${power2Cooldown}s`}
                  </span>
                </button>
              </div>
              {isLiveRace && (
                <div className="absolute right-2 top-28 z-30 flex flex-col gap-1 bg-[#1a0d07]/70 p-1 rounded-2xl border border-cyan-400/40 pointer-events-auto">
                  {(['😂', '🚀', '🔥', '👋'] as const).map((em) => (
                    <button
                      key={em}
                      type="button"
                      onClick={() => handleSendEmote(em)}
                      className="w-8 h-8 rounded-full bg-white/10 hover:bg-white/25 active:scale-90 text-base flex items-center justify-center cursor-pointer">
                      {em}
                    </button>
                  ))}
                </div>
              )}
            </>
          )}

        {/* Celebratory Live World Portal Transition Banner (Option B!) */}
        {portalBanner && (
          <div className="absolute top-16 left-3 right-3 flex justify-center pointer-events-none z-30">
            <div className="px-4 py-2 rounded-2xl bg-gradient-to-r from-cyan-500 via-fuchsia-500 to-amber-400 text-slate-950 border-2 border-white text-xs sm:text-sm font-black shadow-2xl animate-pulse text-center">
              {portalBanner}
            </div>
          </div>
        )}

        {/* Celebratory Live Mission Complete / Daily Chest Banner */}
        {missionBanner && (
          <div className="absolute bottom-24 left-3 right-3 flex justify-center pointer-events-none z-30">
            <div className="px-3.5 py-1.5 rounded-full bg-emerald-400 text-slate-950 border-2 border-emerald-100 text-xs font-black shadow-xl">
              {missionBanner}
            </div>
          </div>
        )}

        {/* Brief Upper Smash / Fruit Toast (never blocks rhino center sightline) */}
        {gameState.status === 'PLAYING' &&
          !isGameMenuOpen &&
          !isHowToPlayOpen &&
          visibleToast && (
            <div className="absolute top-3 left-0 right-0 flex justify-center pointer-events-none z-20">
              <div
                key={visibleToast.seq}
                className={`px-3 py-1 rounded-full text-xs sm:text-sm font-black tracking-wide shadow-md border ${
                  visibleToast.tone === 'gold'
                    ? 'bg-amber-400 text-[#2e180c] border-yellow-100'
                    : visibleToast.tone === 'danger'
                      ? 'bg-red-600 text-white border-red-200'
                      : visibleToast.tone === 'wood'
                        ? 'bg-[#6b3b18]/90 text-amber-200 border-amber-400'
                        : 'bg-[#2e180c]/85 text-amber-100 border-amber-500'
                }`}
                style={{fontFamily: THEME.fontDisplay}}>
                {visibleToast.text}
              </div>
            </div>
          )}

        {/* Subtle golden/amber edge vignette during Stampede Mode or Gauntlet Speed Boost */}
        {gameState.status === 'PLAYING' &&
          (hud.stampedeActive || hud.surgeActive) && (
            <div
              className="absolute inset-0 pointer-events-none z-10"
              style={{
                boxShadow: hud.stampedeActive
                  ? 'inset 0 0 70px rgba(255, 200, 40, 0.58)'
                  : 'inset 0 0 56px rgba(255, 165, 64, 0.42)',
              }}
            />
          )}
      </div>

      {/* Sibling Touch Controls Overlay (strictly outside <Game /> / .canvas-wrapper) */}
      {showTouchControls &&
        gameState.status === 'PLAYING' &&
        !isGameMenuOpen &&
        !isHowToPlayOpen && (
          <div className="absolute inset-0 z-30 pointer-events-none">
            <FloatingStick
              touch={touchRef}
              radius={getConfig('stickRadiusPx')}
              axis="x"
              className="left-8 w-[calc(50%-40px)] max-w-[220px] h-[42%] max-h-[190px] min-h-[120px]"
              style={{bottom: 'calc(28px + env(safe-area-inset-bottom, 0px))'}}
            />
            <div
              className="absolute right-6 flex flex-wrap justify-end items-end gap-2.5 max-w-[calc(54%-24px)]"
              style={{bottom: 'calc(28px + env(safe-area-inset-bottom, 0px))'}}>
              <TapButton
                touch={touchRef}
                name="reverse"
                ariaLabel="Caminar hacia atrás"
                testId="mobile-reverse"
                className={`w-12 h-12 sm:w-14 sm:h-14 rounded-full border-2 font-black text-[9px] leading-tight shrink-0 flex-col ${
                  hud.reverseActive
                    ? 'bg-fuchsia-500 border-fuchsia-100 text-white shadow-[0_0_14px_rgba(217,70,239,0.9)]'
                    : 'bg-[#2e180c]/65 border-amber-300/60 text-amber-200'
                }`}>
                <span className="text-sm leading-none">↩️</span>
                <span>ATRÁS</span>
              </TapButton>
              <TapButton
                touch={touchRef}
                name="stampede"
                ariaLabel="Nitro Turbo / Estampida"
                testId="mobile-stampede"
                className={`w-14 h-14 sm:w-16 sm:h-16 rounded-full border-2 font-black text-[10px] leading-tight shrink-0 flex-col ${
                  furyFull || hud.stampedeActive
                    ? 'bg-gradient-to-br from-orange-400 to-amber-300 border-yellow-100 text-[#2e180c] shadow-[0_0_18px_rgba(251,146,60,0.95)] animate-pulse'
                    : hud.fartDashCooldown <= 0
                      ? 'bg-gradient-to-br from-sky-500 to-cyan-400 border-cyan-100 text-slate-950 shadow-[0_0_12px_rgba(56,189,248,0.8)]'
                      : 'bg-[#2e180c]/60 border-amber-300/60 text-amber-200'
                }`}>
                <span className="text-base leading-none">{furyFull || hud.stampedeActive ? '🚀' : '🔥'}</span>
                <span>
                  {hud.stampedeActive
                    ? 'ON'
                    : furyFull
                      ? '¡MEGA!'
                      : hud.fartDashCooldown <= 0
                        ? 'NITRO'
                        : `${hud.fartDashCooldown}s`}
                </span>
              </TapButton>
              <TapButton
                touch={touchRef}
                name="jump"
                ariaLabel={hud.canFlipNow ? 'Voltereta 360' : 'Saltar'}
                testId="mobile-jump"
                className={`w-16 h-16 sm:w-20 sm:h-20 rounded-full border-2 font-black text-xs tracking-wide shrink-0 shadow-lg flex-col ${
                  hud.canFlipNow
                    ? 'border-cyan-100 bg-cyan-500/90 text-slate-950 shadow-[0_0_16px_rgba(34,211,238,0.9)]'
                    : 'border-amber-100 bg-amber-600/80 text-white'
                }`}>
                <span>{hud.canFlipNow ? '🤸 FLIP' : 'SALTAR'}</span>
              </TapButton>
            </div>
          </div>
        )}

      {/* START Screen (hidden while Settings/Pause modal is open) */}
      {gameState.status === 'START' &&
        !autoStartPending &&
        !isGameMenuOpen &&
        !isHowToPlayOpen &&
        !isShopOpen &&
        !isMultiplayerOpen &&
        !isLeaderboardOpen &&
        !isMissionsOpen && (
        <div
          role="dialog"
          aria-label="Menú principal"
          className="absolute inset-0 z-40 flex flex-col justify-between p-4 sm:p-6 pointer-events-none"
          style={{
            paddingTop: 'calc(16px + env(safe-area-inset-top, 0px))',
            paddingBottom: 'calc(20px + env(safe-area-inset-bottom, 0px))',
          }}>
          {/* Top Floating Status & 1-Tap 2D/3D Style Toggle */}
          <div className="w-full max-w-md mx-auto flex flex-col items-center gap-2 pointer-events-auto">
            <div className="w-full flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5">
                <span className="px-3 py-1 rounded-full bg-[#2b150a]/85 border border-yellow-400/70 text-yellow-200 text-xs font-black tabular-nums shadow">
                  🍊 {progress.fruits}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    gameAudio.playCrispClick();
                    setShopTab('animals');
                    setIsShopOpen(true);
                  }}
                  className="px-3 py-1 rounded-full bg-[#2b150a]/85 hover:bg-[#472512] border border-amber-400/70 text-amber-100 text-xs font-black shadow cursor-pointer">
                  {activeAnimalDef.emoji} {activeAnimalDef.name}
                </button>
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={handleToggleVisualStyle}
                  className="px-3 py-1 rounded-full bg-cyan-400 hover:bg-cyan-300 text-slate-950 border-2 border-white text-xs font-black shadow-lg cursor-pointer">
                  {visualStyle === '2d' ? '🎨 2D' : '🧊 3D'}
                </button>
                <button
                  type="button"
                  aria-label="Ajustes"
                  onClick={() => {
                    gameAudio.playCrispClick();
                    setIsGameMenuOpen(true);
                  }}
                  className="w-8 h-8 rounded-full bg-[#2b150a]/85 hover:bg-[#472512] border border-amber-400/70 text-amber-200 flex items-center justify-center shadow cursor-pointer">
                  <Settings size={16} />
                </button>
                <button
                  type="button"
                  aria-label="Cómo jugar"
                  onClick={() => {
                    gameAudio.playCrispClick();
                    setIsHowToPlayOpen(true);
                  }}
                  className="w-8 h-8 rounded-full bg-[#2b150a]/85 hover:bg-[#472512] border border-amber-400/70 text-amber-200 flex items-center justify-center shadow cursor-pointer">
                  <Info size={16} />
                </button>
              </div>
            </div>

            <h1
              className="text-4xl sm:text-5xl leading-tight font-bold text-amber-300 text-center tracking-wide mt-1"
              style={{
                fontFamily: THEME.fontDisplay,
                textShadow: '0 4px 0 #2b150a, 0 8px 20px rgba(0,0,0,0.65)',
              }}>
              {getConfig('title')}
            </h1>
          </div>

          {/* Clean Bottom Action Dock (Zero Clutter!) */}
          <div className="w-full max-w-md mx-auto flex flex-col gap-2.5 bg-[#2b150a]/90 border-2 border-amber-400/85 rounded-3xl p-4 shadow-2xl pointer-events-auto">
            {updateInfo?.hasUpdate && (
              <div className="w-full rounded-2xl bg-emerald-950/90 border border-emerald-400/70 p-2.5 flex items-center justify-between gap-2">
                <span className="text-xs font-extrabold text-emerald-200">
                  Nueva versión v{updateInfo.latestVersion}
                </span>
                <button
                  type="button"
                  disabled={
                    downloadStatus.status === 'downloading' ||
                    downloadStatus.status === 'reloading'
                  }
                  onClick={() => handleInstallUpdate()}
                  className="px-3 py-1 rounded-xl bg-emerald-400 hover:bg-emerald-300 disabled:opacity-60 text-slate-950 text-xs font-black flex items-center gap-1 cursor-pointer shrink-0">
                  <Download size={13} />
                  {downloadStatus.status === 'downloading'
                    ? `${downloadStatus.progress}%`
                    : 'Actualizar'}
                </button>
              </div>
            )}

            {/* 2-in-1 Game Type Selector: 🏁 CARRERA vs 🥊 PELEA 360° */}
            <div className="w-full grid grid-cols-2 gap-1.5 bg-[#1a0d07]/90 p-1 rounded-2xl border border-amber-500/50">
              <button
                type="button"
                onClick={() => {
                  gameAudio.playCrispClick();
                  setHomeGameType('race');
                }}
                className={`py-2 rounded-xl text-xs sm:text-sm font-black transition-all cursor-pointer ${
                  homeGameType === 'race'
                    ? 'bg-amber-400 text-[#2e180c] shadow'
                    : 'text-amber-200/80 hover:text-white'
                }`}>
                🏁 CARRERA
              </button>
              <button
                type="button"
                onClick={() => {
                  gameAudio.playCrispClick();
                  setHomeGameType('brawl');
                }}
                className={`py-2 rounded-xl text-xs sm:text-sm font-black transition-all cursor-pointer ${
                  homeGameType === 'brawl'
                    ? 'bg-gradient-to-r from-red-500 to-orange-500 text-white shadow'
                    : 'text-amber-200/80 hover:text-white'
                }`}>
                🥊 PELEA 360°
              </button>
            </div>

            {homeGameType === 'race' ? (
              <>
                {/* Primary Hero Play Button */}
                <button
                  type="button"
                  onClick={handleStartArcade}
                  autoFocus
                  data-testid="start-button"
                  className="w-full min-h-[56px] px-4 py-3 rounded-2xl bg-gradient-to-r from-amber-400 via-yellow-300 to-amber-400 hover:brightness-105 active:scale-[0.98] text-[#2e180c] text-xl font-black tracking-wide flex flex-col items-center justify-center leading-tight border-2 border-yellow-100 shadow-xl cursor-pointer"
                  style={{fontFamily: THEME.fontDisplay}}>
                  <span className="flex items-center gap-2">
                    <Play size={22} fill="#2e180c" />
                    JUGAR ARCADE
                  </span>
                  <span className="text-[10px] font-extrabold text-[#4a2512]">
                    Copa Mejor de 3 · 4 Mundos al azar · 5 Rivales
                  </span>
                </button>

                {/* 2 Clear Secondary Modes */}
                <div className="w-full grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={handleStartEndless}
                    className="min-h-[46px] px-3 py-2 rounded-2xl bg-emerald-500 hover:bg-emerald-400 active:scale-[0.98] text-slate-950 text-sm font-black flex items-center justify-center gap-1.5 border border-emerald-100 cursor-pointer">
                    <span>♾️</span>
                    <span>Infinito</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      gameAudio.playCrispClick();
                      setIsMultiplayerOpen(true);
                    }}
                    className="min-h-[46px] px-3 py-2 rounded-2xl bg-cyan-500 hover:bg-cyan-400 active:scale-[0.98] text-slate-950 text-sm font-black flex items-center justify-center gap-1.5 border border-cyan-100 cursor-pointer">
                    <Users size={16} />
                    <span>Multijugador</span>
                  </button>
                </div>
              </>
            ) : (
              <>
                {/* 360° Arena Brawl Modes */}
                <button
                  type="button"
                  onClick={() => {
                    gameAudio.playConfirmSelect();
                    setActiveBrawlMode('royale');
                  }}
                  className="w-full min-h-[56px] px-4 py-3 rounded-2xl bg-gradient-to-r from-red-500 via-orange-500 to-amber-500 hover:brightness-105 active:scale-[0.98] text-white text-xl font-black tracking-wide flex flex-col items-center justify-center leading-tight border-2 border-yellow-200 shadow-xl cursor-pointer"
                  style={{fontFamily: THEME.fontDisplay}}>
                  <span>⚔️ BATALLA CAMPAL</span>
                  <span className="text-[10px] font-extrabold text-amber-100">
                    Arena 360° · 5 Peleadores IA · Último en pie gana
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    gameAudio.playConfirmSelect();
                    setActiveBrawlMode('duel');
                  }}
                  className="w-full min-h-[46px] px-3 py-2 rounded-2xl bg-fuchsia-500 hover:bg-fuchsia-400 active:scale-[0.98] text-white text-sm font-black flex items-center justify-center gap-2 border border-fuchsia-200 cursor-pointer">
                  <span>🥊 DUELO 1 vs 1 (IA)</span>
                </button>
              </>
            )}

            {/* 3 Clean Bottom Navigation Buttons */}
            <div className="w-full grid grid-cols-3 gap-2">
              <button
                type="button"
                onClick={() => {
                  gameAudio.playCrispClick();
                  setIsShopOpen(true);
                }}
                className="relative min-h-[46px] px-2 py-2 rounded-2xl bg-[#472512] hover:bg-[#5c3018] text-amber-100 text-xs font-black flex flex-col items-center justify-center gap-0.5 border border-amber-500/60 cursor-pointer">
                <ShoppingBag size={16} className="text-amber-300" />
                <span>Tienda</span>
                {canAffordAnything && (
                  <span className="absolute -top-1 -right-1 w-3 h-3 rounded-full bg-emerald-400 border-2 border-[#2b150a]" />
                )}
              </button>
              <button
                type="button"
                onClick={() => {
                  gameAudio.playCrispClick();
                  setIsMissionsOpen(true);
                }}
                className="relative min-h-[46px] px-2 py-2 rounded-2xl bg-[#472512] hover:bg-[#5c3018] text-amber-100 text-xs font-black flex flex-col items-center justify-center gap-0.5 border border-amber-500/60 cursor-pointer">
                {dailyChestReady ? (
                  <Gift size={16} className="text-emerald-300" />
                ) : (
                  <Target size={16} className="text-amber-300" />
                )}
                <span>Misiones</span>
                {dailyChestReady && (
                  <span className="absolute -top-1 -right-1 w-3 h-3 rounded-full bg-emerald-400 border-2 border-[#2b150a] animate-ping" />
                )}
              </button>
              <button
                type="button"
                onClick={handleOpenLeaderboard}
                className="min-h-[46px] px-2 py-2 rounded-2xl bg-[#472512] hover:bg-[#5c3018] text-amber-100 text-xs font-black flex flex-col items-center justify-center gap-0.5 border border-amber-500/60 cursor-pointer">
                <Trophy size={16} className="text-fuchsia-300" />
                <span>Ranking</span>
              </button>
            </div>

            <div className="text-[10px] text-amber-300/65 text-center font-bold">
              {installedVer.isNative
                ? `v${installedVer.name}`
                : isMobile
                  ? 'Web / iPhone · Actualización automática'
                  : 'Web · Actualización automática'}{' '}
              · {visualStyle === '2d' ? '🎨 Dibujo 2D' : '🧊 3D'}
            </div>
          </div>
        </div>
      )}

      {/* Pause / Game Menu Overlay */}
      {isGameMenuOpen && !isHowToPlayOpen && (
        <MenuOverlay tone="neutral" zIndex={40} backdropClassName="bg-black/75">
          <div className="w-full max-w-md max-h-[calc(100dvh-16px)] overflow-y-auto flex flex-col items-center bg-[#331a0d] border-2 border-amber-400 rounded-2xl p-5 [@media(max-height:450px)]:p-3 gap-3 [@media(max-height:450px)]:gap-1.5 shadow-2xl">
            <h2
              className="text-3xl sm:text-4xl [@media(max-height:450px)]:text-2xl leading-tight font-bold text-amber-300"
              style={{fontFamily: THEME.fontDisplay}}>
              {gameState.status === 'START' ? 'AJUSTES' : 'PAUSA'}
            </h2>

            {/* Only Resume / Back is full-width */}
            <button
              type="button"
              onClick={handleTogglePause}
              autoFocus
              className="w-full min-h-[48px] px-4 py-2.5 [@media(max-height:450px)]:py-2 rounded-xl bg-amber-400 hover:bg-amber-300 text-[#2e180c] text-base sm:text-lg [@media(max-height:450px)]:text-sm font-black flex items-center justify-center gap-2 border-2 border-yellow-100 cursor-pointer"
              style={{fontFamily: THEME.fontDisplay}}>
              <Play size={18} fill="#2e180c" />
              {gameState.status === 'START' ? 'Volver' : 'Reanudar'}
            </button>

            {/* Secondary buttons in 2-col grid (<= 4 rows total) */}
            <div className="w-full grid grid-cols-2 gap-2 [@media(max-height:450px)]:gap-1.5">
              {gameState.status !== 'START' && (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      setIsGameMenuOpen(false);
                      startRun(
                        gameStateRef.current.level,
                        levelStartScoreRef.current,
                      );
                    }}
                    className="min-h-[48px] px-3 py-2 rounded-xl bg-[#4f2a15] hover:bg-[#66371c] text-amber-100 text-xs sm:text-sm font-extrabold border border-amber-500/60 flex items-center justify-center gap-1.5 cursor-pointer">
                    <RotateCw size={15} />
                    Reiniciar
                  </button>
                  <button
                    type="button"
                    onClick={handleQuitToMenu}
                    className="min-h-[48px] px-3 py-2 rounded-xl bg-[#4f2a15] hover:bg-[#66371c] text-amber-100 text-xs sm:text-sm font-extrabold border border-amber-500/60 flex items-center justify-center gap-1.5 cursor-pointer">
                    <Home size={15} />
                    Ir al Menú
                  </button>
                </>
              )}
              <button
                type="button"
                onClick={handleToggleSfx}
                className="min-h-[48px] px-3 py-2 rounded-xl bg-[#4f2a15] hover:bg-[#66371c] text-amber-100 text-xs sm:text-sm font-extrabold border border-amber-500/60 flex items-center justify-center gap-1.5 cursor-pointer">
                {sfxMuted ? <VolumeX size={15} /> : <Volume2 size={15} />}
                Efectos: {sfxMuted ? 'No' : 'Sí'}
              </button>
              <button
                type="button"
                onClick={handleToggleMusic}
                className="min-h-[48px] px-3 py-2 rounded-xl bg-[#4f2a15] hover:bg-[#66371c] text-amber-100 text-xs sm:text-sm font-extrabold border border-amber-500/60 flex items-center justify-center gap-1.5 cursor-pointer">
                {musicMuted ? <VolumeX size={15} /> : <Volume2 size={15} />}
                Música: {musicMuted ? 'No' : 'Sí'}
              </button>
              <button
                type="button"
                onClick={handleToggleVisualStyle}
                className="min-h-[48px] px-3 py-2 rounded-xl bg-cyan-500/90 hover:bg-cyan-400 text-slate-950 text-xs sm:text-sm font-black border border-cyan-100 flex items-center justify-center gap-1.5 cursor-pointer">
                {visualStyle === '2d' ? '🎨 Objetos: 2D' : '🧊 Objetos: 3D'}
              </button>
              <button
                type="button"
                onClick={handleToggleQuality}
                className="min-h-[48px] px-3 py-2 rounded-xl bg-[#4f2a15] hover:bg-[#66371c] text-amber-100 text-xs sm:text-sm font-extrabold border border-amber-500/60 flex items-center justify-center gap-1.5 cursor-pointer">
                <Sparkles size={15} />
                Gráficos: {qualityLabel}
              </button>
              <button
                type="button"
                onClick={handleToggleHaptics}
                className="min-h-[48px] px-3 py-2 rounded-xl bg-[#4f2a15] hover:bg-[#66371c] text-amber-100 text-xs sm:text-sm font-extrabold border border-amber-500/60 flex items-center justify-center gap-1.5 cursor-pointer">
                <Vibrate size={15} />
                Vibración: {hapticsOn ? 'Sí' : 'No'}
              </button>
              <button
                type="button"
                onClick={() => {
                  gameAudio.playCrispClick();
                  setAssistOn((prev) => !prev);
                }}
                className="min-h-[48px] px-3 py-2 rounded-xl bg-[#4f2a15] hover:bg-[#66371c] text-amber-100 text-xs sm:text-sm font-extrabold border border-amber-500/60 flex items-center justify-center gap-1.5 cursor-pointer">
                Ayuda: {assistOn ? 'Sí' : 'No'}
              </button>
              <button
                type="button"
                onClick={() => {
                  gameAudio.playCrispClick();
                  setIsHowToPlayOpen(true);
                }}
                className="min-h-[48px] px-3 py-2 rounded-xl bg-[#4f2a15] hover:bg-[#66371c] text-amber-100 text-xs sm:text-sm font-extrabold border border-amber-500/60 flex items-center justify-center gap-1.5 cursor-pointer">
                <Info size={15} />
                Cómo jugar
              </button>
            </div>

            {/* Manual Check / Install Update Button inside Pause Menu (Android native only) */}
            {installedVer.isNative ? (
              <button
                type="button"
                disabled={updateChecking || downloadStatus.status === 'downloading'}
                onClick={() => {
                  if (updateInfo?.hasUpdate) {
                    handleInstallUpdate();
                  } else {
                    void handleCheckUpdates(false);
                  }
                }}
                className={`w-full min-h-[42px] px-3 py-2 rounded-xl text-xs sm:text-sm font-extrabold border flex items-center justify-center gap-1.5 cursor-pointer ${
                  updateInfo?.hasUpdate
                    ? 'bg-emerald-400 hover:bg-emerald-300 text-slate-950 border-emerald-100'
                    : 'bg-[#3f2010] hover:bg-[#572d17] text-amber-200 border-amber-500/50'
                }`}>
                <Download size={15} />
                {downloadStatus.status === 'downloading'
                  ? `Descargando actualización (${downloadStatus.progress}%)...`
                  : updateInfo?.hasUpdate
                    ? `Actualizar a v${updateInfo.latestVersion}`
                    : updateChecking
                      ? 'Buscando...'
                      : `Buscar actualización (v${installedVer.name})`}
              </button>
            ) : (
              <button
                type="button"
                onClick={() => window.location.reload()}
                className="w-full min-h-[40px] px-3 py-2 rounded-xl bg-[#3f2010] hover:bg-[#572d17] text-amber-200 text-xs font-extrabold border border-amber-500/50 flex items-center justify-center gap-1.5 cursor-pointer">
                <RotateCw size={14} />
                Recargar última versión (Web / iPhone)
              </button>
            )}
            {(updateNotice || (downloadStatus.status !== 'idle' && downloadStatus.message)) && (
              <div className="text-[11px] font-bold text-amber-200/90 text-center">
                {downloadStatus.status !== 'idle' && downloadStatus.message
                  ? downloadStatus.message
                  : updateNotice}
              </div>
            )}
          </div>
        </MenuOverlay>
      )}

      {/* How to Play Modal (stacks cleanly above Start or Pause Menu) */}
      {isHowToPlayOpen && (
        <MenuOverlay
          tone="neutral"
          zIndex={60}
          backdropClassName="bg-black/90">
          <div className="w-full max-w-md max-h-[calc(100dvh-16px)] overflow-y-auto flex flex-col items-center bg-[#2b150a] border-2 border-amber-400 rounded-2xl p-5 [@media(max-height:450px)]:p-3 gap-3 [@media(max-height:450px)]:gap-1.5 shadow-2xl">
            <h2
              className="text-2xl sm:text-3xl [@media(max-height:450px)]:text-xl font-bold text-amber-300"
              style={{fontFamily: THEME.fontDisplay}}>
              CÓMO JUGAR
            </h2>
            <div className="w-full space-y-2 text-xs sm:text-sm text-amber-50">
              <div className="rounded-xl bg-teal-950/70 border border-teal-400/60 p-2.5">
                <strong className="text-teal-300">ROMPER Y EMBESTIR:</strong>{' '}
                Cajas oscuras, cercas rojo/blanco, carpas, bloques turquesa y{' '}
                <strong className="text-emerald-300">exploradores de safari</strong>{' '}
                (¡salen volando y sueltan +2 frutas!) suben tu Combo y Furia.
              </div>
              <div className="rounded-xl bg-zinc-900/80 border border-red-400/50 p-2.5">
                <strong className="text-red-300">ESQUIVAR O SALTAR (Oscuros):</strong>{' '}
                Rocas de granito, charcos de lodo y barreras con púas quitan 1
                Corazón y reinician el combo. ¡Usa las rampas para volar alto!
              </div>
              <div className="rounded-xl bg-fuchsia-950/60 border border-fuchsia-400/60 p-2.5">
                <strong className="text-fuchsia-300">POWER-UPS Y ESTAMPIDA:</strong>{' '}
                Frutas magenta (+20% Furia),{' '}
                <strong className="text-rose-300">Corazones rubí</strong> (+1 vida) e{' '}
                <strong className="text-cyan-300">Imán</strong> (atrae frutas 8s). Al 100% de
                Furia desatas 5s de Estampida invencible.
              </div>
              <div className="rounded-xl bg-[#402010] border border-amber-600/50 p-2.5 text-amber-200">
                <strong>Controles:</strong> Joystick táctil izquierdo (o A/D y
                flechas) para girar · SALTAR (o Espacio/↑) · Estampida (o
                Shift/E) · M para silenciar.
              </div>
            </div>
            <button
              type="button"
              onClick={() => {
                gameAudio.playCrispClick();
                setIsHowToPlayOpen(false);
              }}
              autoFocus
              className="w-full min-h-[48px] px-4 py-2.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-[#2e180c] text-base font-black border-2 border-yellow-100 cursor-pointer"
              style={{fontFamily: THEME.fontDisplay}}>
              Volver
            </button>
          </div>
        </MenuOverlay>
      )}

      {/* SHOP Modal (Skins 3D + Permanent Upgrades) */}
      {isShopOpen && (
        <MenuOverlay tone="neutral" zIndex={60} backdropClassName="bg-black/85">
          <div className="w-full max-w-md max-h-[calc(100dvh-16px)] overflow-y-auto flex flex-col items-center bg-[#2b150a] border-2 border-amber-400 rounded-2xl p-4 gap-3 shadow-2xl">
            <div className="w-full flex items-center justify-between gap-2">
              <h2
                className="text-2xl font-bold text-amber-300 flex items-center gap-2"
                style={{fontFamily: THEME.fontDisplay}}>
                <ShoppingBag size={22} />
                TIENDA
              </h2>
              <div className="px-3 py-1 rounded-full bg-[#4a2512] border border-yellow-400/70 text-yellow-200 text-sm font-black tabular-nums">
                🍊 {progress.fruits}
              </div>
            </div>

            {/* Shop Tabs (Animales / Skins / Mundos / Mejoras) */}
            <div className="w-full grid grid-cols-4 gap-1">
              <button
                type="button"
                onClick={() => {
                  gameAudio.playCrispClick();
                  setShopTab('animals');
                }}
                className={`py-2 rounded-xl text-[11px] font-black border cursor-pointer ${
                  shopTab === 'animals'
                    ? 'bg-amber-400 text-[#2e180c] border-yellow-100'
                    : 'bg-[#432211] text-amber-200 border-amber-600/50'
                }`}>
                Personajes
              </button>
              <button
                type="button"
                onClick={() => {
                  gameAudio.playCrispClick();
                  setShopTab('skins');
                }}
                className={`py-2 rounded-xl text-[11px] font-black border cursor-pointer ${
                  shopTab === 'skins'
                    ? 'bg-amber-400 text-[#2e180c] border-yellow-100'
                    : 'bg-[#432211] text-amber-200 border-amber-600/50'
                }`}>
                Trajes
              </button>
              <button
                type="button"
                onClick={() => {
                  gameAudio.playCrispClick();
                  setShopTab('worlds');
                }}
                className={`py-2 rounded-xl text-[11px] font-black border cursor-pointer ${
                  shopTab === 'worlds'
                    ? 'bg-amber-400 text-[#2e180c] border-yellow-100'
                    : 'bg-[#432211] text-amber-200 border-amber-600/50'
                }`}>
                Mundos
              </button>
              <button
                type="button"
                onClick={() => {
                  gameAudio.playCrispClick();
                  setShopTab('upgrades');
                }}
                className={`py-2 rounded-xl text-[11px] font-black border cursor-pointer ${
                  shopTab === 'upgrades'
                    ? 'bg-amber-400 text-[#2e180c] border-yellow-100'
                    : 'bg-[#432211] text-amber-200 border-amber-600/50'
                }`}>
                Mejoras
              </button>
            </div>

            {shopTab === 'animals' ? (
              (() => {
                const filteredChars = ANIMAL_CATALOG.filter((a) =>
                  shopCharGroup === 'pups' ? isPupVehicle(a.id) : !isPupVehicle(a.id),
                );
                const selectedChar =
                  filteredChars.find((a) => a.id === previewAnimalId) ??
                  filteredChars.find((a) => a.id === progress.equippedAnimal) ??
                  filteredChars[0];
                const selOwned = progress.ownedAnimals.includes(selectedChar.id);
                const selEquipped = progress.equippedAnimal === selectedChar.id;
                const selAffordable = progress.fruits >= selectedChar.price;
                return (
                  <div className="w-full flex flex-col gap-2.5">
                    {/* 2 Clean Category Pills: Cachorros (6) vs Animales (6) */}
                    <div className="w-full grid grid-cols-2 gap-1.5 bg-[#221007]/80 p-1 rounded-xl border border-amber-600/40">
                      <button
                        type="button"
                        onClick={() => {
                          gameAudio.playCrispClick();
                          setShopCharGroup('pups');
                          const firstPup = ANIMAL_CATALOG.find((a) => isPupVehicle(a.id));
                          if (firstPup && !isPupVehicle(previewAnimalId)) {
                            setPreviewAnimalId(
                              isPupVehicle(progress.equippedAnimal)
                                ? progress.equippedAnimal
                                : firstPup.id,
                            );
                          }
                        }}
                        className={`py-1.5 rounded-lg text-xs font-black transition-all cursor-pointer ${
                          shopCharGroup === 'pups'
                            ? 'bg-sky-400 text-slate-950 shadow'
                            : 'text-amber-200/80 hover:text-white'
                        }`}>
                        🐾 Cachorros (6)
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          gameAudio.playCrispClick();
                          setShopCharGroup('animals');
                          const firstWild = ANIMAL_CATALOG.find((a) => !isPupVehicle(a.id));
                          if (firstWild && isPupVehicle(previewAnimalId)) {
                            setPreviewAnimalId(
                              !isPupVehicle(progress.equippedAnimal)
                                ? progress.equippedAnimal
                                : firstWild.id,
                            );
                          }
                        }}
                        className={`py-1.5 rounded-lg text-xs font-black transition-all cursor-pointer ${
                          shopCharGroup === 'animals'
                            ? 'bg-emerald-400 text-slate-950 shadow'
                            : 'text-amber-200/80 hover:text-white'
                        }`}>
                        🦏 Animales (6)
                      </button>
                    </div>

                    {/* Featured Hero Preview Card with Real Illustrated Art + Rival Power */}
                    <div className="w-full rounded-2xl bg-[#3c1e0f] border-2 border-amber-400/70 p-2.5 flex flex-col gap-2 shadow-lg">
                      <div className="flex items-center gap-3">
                        <div
                          className="w-20 h-20 rounded-xl border-2 border-white/25 shrink-0 flex items-center justify-center overflow-hidden shadow-inner p-1"
                          style={{background: selectedChar.previewBg}}>
                          <img
                            src={`./sprites/${selectedChar.id}.png`}
                            alt={selectedChar.name}
                            className="w-full h-full object-contain drop-shadow-[0_4px_6px_rgba(0,0,0,0.55)]"
                          />
                        </div>
                        <div className="min-w-0 flex-1 flex flex-col gap-1">
                          <div className="text-sm font-black text-amber-100 leading-tight truncate">
                            {selectedChar.name}
                          </div>
                          <div className="text-[11px] font-bold text-emerald-300 leading-snug">
                            {selectedChar.perk}
                          </div>
                          <div className="flex flex-col gap-0.5">
                            <div className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-[#221007]/85 border border-cyan-400/50 text-[10px] font-extrabold text-cyan-200 w-fit">
                              <span>1️⃣ {selectedChar.power.emoji} {selectedChar.power.name}</span>
                            </div>
                            <div className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-[#221007]/85 border border-fuchsia-400/50 text-[10px] font-extrabold text-fuchsia-200 w-fit">
                              <span>2️⃣ {selectedChar.power2.emoji} {selectedChar.power2.name}</span>
                            </div>
                          </div>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleSelectOrBuyAnimal(selectedChar.id)}
                        disabled={selEquipped || (!selOwned && !selAffordable)}
                        className={`w-full py-2 rounded-xl text-xs font-black flex items-center justify-center gap-1.5 transition-transform active:scale-[0.98] cursor-pointer ${
                          selEquipped
                            ? 'bg-emerald-500/25 text-emerald-200 border border-emerald-400/60 cursor-default'
                            : selOwned
                              ? 'bg-amber-400 text-[#2e180c] shadow-md'
                              : selAffordable
                                ? 'bg-emerald-400 text-slate-950 shadow-md'
                                : 'bg-zinc-800/80 text-zinc-400 cursor-not-allowed'
                        }`}>
                        {selEquipped ? (
                          <>
                            <Check size={14} /> EN USO AHORA
                          </>
                        ) : selOwned ? (
                          `Elegir a ${selectedChar.shortName}`
                        ) : (
                          <>
                            <Lock size={13} /> Comprar (🍊 {selectedChar.price})
                          </>
                        )}
                      </button>
                    </div>

                    {/* Compact 3x2 Visual Grid (all 6 fit without scrolling!) */}
                    <div className="w-full grid grid-cols-3 gap-2">
                      {filteredChars.map((animal) => {
                        const owned = progress.ownedAnimals.includes(animal.id);
                        const equipped = progress.equippedAnimal === animal.id;
                        const isSelected = selectedChar.id === animal.id;
                        return (
                          <button
                            key={animal.id}
                            type="button"
                            onClick={() => {
                              gameAudio.playCrispClick();
                              setPreviewAnimalId(animal.id);
                              if (owned && isSelected && !equipped) {
                                handleSelectOrBuyAnimal(animal.id);
                              }
                            }}
                            className={`relative rounded-xl p-1.5 border-2 flex flex-col items-center gap-1 transition-all active:scale-95 cursor-pointer ${
                              isSelected
                                ? 'bg-[#542c16] border-yellow-300 shadow-[0_0_12px_rgba(253,224,71,0.4)]'
                                : equipped
                                  ? 'bg-[#462311] border-emerald-400/80'
                                  : 'bg-[#351a0d] border-amber-700/40 hover:border-amber-400/70'
                            }`}>
                            <div
                              className="w-full aspect-square max-h-16 rounded-lg border border-white/15 flex items-center justify-center p-1 overflow-hidden relative"
                              style={{background: animal.previewBg}}>
                              <img
                                src={`./sprites/${animal.id}.png`}
                                alt={animal.shortName}
                                className={`w-full h-full object-contain drop-shadow ${!owned ? 'opacity-60 grayscale-[35%]' : ''}`}
                              />
                              {/* Tiny Rival Power Emoji Badge (bottom-left) */}
                              <span
                                title={animal.power.name}
                                className="absolute bottom-0.5 left-0.5 w-5 h-5 rounded-md bg-black/65 text-[11px] flex items-center justify-center">
                                {animal.power.emoji}
                              </span>
                              {/* Status Corner Indicator (top-right) */}
                              {equipped ? (
                                <span className="absolute top-0.5 right-0.5 w-4 h-4 rounded-full bg-emerald-400 text-slate-950 flex items-center justify-center shadow">
                                  <Check size={10} strokeWidth={3} />
                                </span>
                              ) : !owned ? (
                                <span className="absolute top-0.5 right-0.5 px-1 rounded bg-black/75 text-amber-200 text-[9px] font-black flex items-center gap-0.5">
                                  <Lock size={8} /> {animal.price}
                                </span>
                              ) : null}
                            </div>
                            <span className="text-[11px] font-black text-amber-100 leading-none truncate w-full text-center">
                              {animal.shortName}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                );
              })()
            ) : shopTab === 'skins' ? (
              <div className="w-full grid grid-cols-2 gap-2">
                {RHINO_SKINS.map((skin) => {
                  const owned = progress.ownedSkins.includes(skin.id);
                  const equipped = progress.equippedSkin === skin.id;
                  const affordable = progress.fruits >= skin.price;
                  return (
                    <button
                      key={skin.id}
                      type="button"
                      onClick={() => handleSelectOrBuySkin(skin.id)}
                      className={`rounded-xl p-2.5 border text-left flex flex-col gap-1.5 transition-transform active:scale-[0.98] cursor-pointer ${
                        equipped
                          ? 'bg-[#4f2a15] border-yellow-300 shadow-[0_0_12px_rgba(253,224,71,0.35)]'
                          : 'bg-[#3c1e0f] border-amber-600/50 hover:border-amber-400'
                      }`}>
                      <div
                        className="w-full h-11 rounded-lg border border-white/20 flex items-center justify-between px-2.5"
                        style={{background: skin.previewBg}}>
                        <span className="text-[11px] font-black text-white drop-shadow">
                          {skin.id === 'spider' ? '🕷️' : '🦏'}
                        </span>
                        {equipped ? (
                          <span className="px-1.5 py-0.5 rounded bg-black/50 text-yellow-200 text-[10px] font-black flex items-center gap-0.5">
                            <Check size={11} /> EN USO
                          </span>
                        ) : owned ? (
                          <span className="px-1.5 py-0.5 rounded bg-black/45 text-emerald-200 text-[10px] font-black">
                            {skin.price === 0 ? 'GRATIS' : 'TUYA'}
                          </span>
                        ) : (
                          <span className="px-1.5 py-0.5 rounded bg-black/55 text-amber-100 text-[10px] font-black flex items-center gap-0.5">
                            <Lock size={10} /> 🍊 {skin.price}
                          </span>
                        )}
                      </div>
                      <div>
                        <div className="text-xs font-black text-amber-100 leading-tight">
                          {skin.name}
                        </div>
                        <div className="text-[10px] text-amber-200/75 leading-snug">
                          {skin.subtitle}
                        </div>
                      </div>
                      {!equipped && (
                        <div
                          className={`mt-auto w-full text-center py-1 rounded-lg text-[11px] font-black ${
                            owned
                              ? 'bg-amber-400 text-[#2e180c]'
                              : affordable
                                ? 'bg-emerald-400 text-slate-950'
                                : 'bg-zinc-800/80 text-zinc-400'
                          }`}>
                          {owned ? 'Equipar' : `Comprar (🍊 ${skin.price})`}
                        </div>
                      )}
                    </button>
                  );
                })}
              </div>
            ) : shopTab === 'worlds' ? (
              <div className="w-full grid grid-cols-2 gap-2">
                {WORLD_THEMES.map((world) => {
                  const owned = progress.ownedWorlds.includes(world.id);
                  const equipped = progress.equippedWorld === world.id;
                  const affordable = progress.fruits >= world.price;
                  return (
                    <button
                      key={world.id}
                      type="button"
                      onClick={() => handleSelectOrBuyWorld(world.id)}
                      className={`rounded-xl p-2.5 border text-left flex flex-col gap-1.5 transition-transform active:scale-[0.98] cursor-pointer ${
                        equipped
                          ? 'bg-[#4f2a15] border-yellow-300 shadow-[0_0_12px_rgba(253,224,71,0.35)]'
                          : 'bg-[#3c1e0f] border-amber-600/50 hover:border-amber-400'
                      }`}>
                      <div
                        className="w-full h-11 rounded-lg border border-white/20 flex items-center justify-between px-2.5"
                        style={{background: world.previewBg}}>
                        <span className="text-base drop-shadow">{world.emoji}</span>
                        {equipped ? (
                          <span className="px-1.5 py-0.5 rounded bg-black/50 text-yellow-200 text-[10px] font-black flex items-center gap-0.5">
                            <Check size={11} /> EN USO
                          </span>
                        ) : owned ? (
                          <span className="px-1.5 py-0.5 rounded bg-black/45 text-emerald-200 text-[10px] font-black">
                            {world.price === 0 ? 'GRATIS' : 'TUYO'}
                          </span>
                        ) : (
                          <span className="px-1.5 py-0.5 rounded bg-black/55 text-amber-100 text-[10px] font-black flex items-center gap-0.5">
                            <Lock size={10} /> 🍊 {world.price}
                          </span>
                        )}
                      </div>
                      <div>
                        <div className="text-xs font-black text-amber-100 leading-tight">
                          {world.name}
                        </div>
                        <div className="text-[10px] text-amber-200/75 leading-snug">
                          {world.subtitle}
                        </div>
                      </div>
                      {!equipped && (
                        <div
                          className={`mt-auto w-full text-center py-1 rounded-lg text-[11px] font-black ${
                            owned
                              ? 'bg-amber-400 text-[#2e180c]'
                              : affordable
                                ? 'bg-emerald-400 text-slate-950'
                                : 'bg-zinc-800/80 text-zinc-400'
                          }`}>
                          {owned ? 'Activar' : `Comprar (🍊 ${world.price})`}
                        </div>
                      )}
                    </button>
                  );
                })}
              </div>
            ) : (
              <div className="w-full space-y-2">
                {UPGRADE_DEFS.map((u) => {
                  const lvl = progress.upgrades[u.key];
                  const isMax = lvl >= u.costs.length;
                  const nextCost = isMax ? 0 : u.costs[lvl];
                  const affordable = !isMax && progress.fruits >= nextCost;
                  return (
                    <div
                      key={u.key}
                      className="w-full rounded-xl bg-[#3c1e0f] border border-amber-500/50 p-3 flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="text-sm font-black text-amber-200">
                            {u.name}
                          </span>
                          <span className="text-[11px] font-extrabold px-1.5 py-0.5 rounded bg-[#2b150a] text-yellow-300">
                            {u.formatValue(lvl)}
                            {!isMax ? ` → ${u.formatValue(lvl + 1)}` : ' MÁX'}
                          </span>
                        </div>
                        <div className="text-[11px] text-amber-100/80">
                          {u.description}
                        </div>
                        <div className="flex items-center gap-1 mt-1.5">
                          {Array.from({length: 5}).map((_, i) => (
                            <span
                              key={i}
                              className={`h-1.5 w-6 rounded-full ${
                                i <= lvl ? 'bg-amber-400' : 'bg-[#221007]'
                              }`}
                            />
                          ))}
                        </div>
                      </div>
                      <button
                        type="button"
                        disabled={isMax || !affordable}
                        onClick={() => handleBuyUpgrade(u.key)}
                        className={`shrink-0 px-3 py-2 rounded-xl text-xs font-black cursor-pointer ${
                          isMax
                            ? 'bg-amber-900/50 text-amber-300/70'
                            : affordable
                              ? 'bg-emerald-400 hover:bg-emerald-300 text-slate-950'
                              : 'bg-zinc-800/80 text-zinc-400'
                        }`}>
                        {isMax ? 'MÁX' : `🍊 ${nextCost}`}
                      </button>
                    </div>
                  );
                })}
              </div>
            )}

            <button
              type="button"
              onClick={() => {
                gameAudio.playCrispClick();
                setIsShopOpen(false);
              }}
              className="w-full min-h-[46px] px-4 py-2 rounded-xl bg-amber-400 hover:bg-amber-300 text-[#2e180c] text-base font-black border-2 border-yellow-100 cursor-pointer"
              style={{fontFamily: THEME.fontDisplay}}>
              Listo
            </button>
          </div>
        </MenuOverlay>
      )}

      {/* MISSIONS & DAILY CHEST MODAL */}
      {isMissionsOpen && (
        <MissionsModal
          missions={missions}
          dailyChest={dailyChest}
          onClaimDailyChest={handleClaimDailyChest}
          onPlayDailyTrack={handlePlayDailyTrack}
          onClose={() => {
            gameAudio.playCrispClick();
            setIsMissionsOpen(false);
          }}
        />
      )}

      {/* LIVE MULTIPLAYER PUBLIC LOBBY MODAL */}
      {isMultiplayerOpen && (
        <MultiplayerModal
          nickname={nickname}
          onChangeNickname={handleChangeNickname}
          publicRooms={publicRooms}
          roomCode={roomCode}
          isHost={isRoomHost}
          roomStatus={roomStatus}
          roomError={roomError}
          members={roomMembers}
          selectedWorld={raceWorldChoice}
          onSelectWorld={setRaceWorldChoice}
          goalMeters={raceGoalMeters}
          onSelectGoalMeters={setRaceGoalMeters}
          raceMode={raceMode}
          onSelectRaceMode={setRaceMode}
          sessionWins={sessionWins}
          onCreateRoom={handleCreateRoom}
          onJoinRoom={handleJoinRoom}
          onStartRace={() => {
            void handleHostStartRace();
          }}
          onLeaveRoom={handleLeaveRoom}
          onClose={() => {
            gameAudio.playCrispClick();
            setIsMultiplayerOpen(false);
          }}
        />
      )}

      {/* ONLINE LEADERBOARD & DAILY TRACK MODAL */}
      {isLeaderboardOpen && (
        <LeaderboardModal
          nickname={nickname}
          onChangeNickname={handleChangeNickname}
          entries={leaderboardEntries}
          dailyEntries={dailyEntries}
          loading={leaderboardLoading}
          error={leaderboardError}
          onRefresh={() => {
            void handleLoadLeaderboard();
          }}
          onPlayDailyTrack={handlePlayDailyTrack}
          onChallengeEntry={(entry) => {
            startRun(1, 0, {
              seed: entry.track_seed,
              worldId: entry.world_id,
              challenge: {
                targetNickname: entry.nickname,
                targetScore: entry.score,
                trackSeed: entry.track_seed,
                worldId: entry.world_id,
              },
              liveRace: false,
            });
          }}
          onChallengeSeed={(seed) => {
            startRun(1, 0, {
              seed,
              worldId: progress.equippedWorld,
              challenge: {
                targetNickname: `Pista #${seed}`,
                targetScore: 0,
                trackSeed: seed,
                worldId: progress.equippedWorld,
              },
              liveRace: false,
            });
          }}
          onClose={() => {
            gameAudio.playCrispClick();
            setIsLeaderboardOpen(false);
          }}
        />
      )}

      {/* Game Over / Race Finish / Arcade Victory Screen */}
      {(gameState.status === 'GAME_OVER' || gameState.status === 'VICTORY') &&
        !isShopOpen &&
        !isMultiplayerOpen &&
        !isLeaderboardOpen &&
        !isMissionsOpen && (
        <MenuOverlay
          tone={gameState.status === 'VICTORY' ? 'victory' : 'danger'}
          zIndex={50}
          backdropClassName="bg-black/75">
          <div className="w-full max-w-md max-h-[calc(100dvh-16px)] overflow-y-auto flex flex-col items-center bg-[#331610] border-2 border-amber-400 rounded-2xl p-5 [@media(max-height:450px)]:p-3 gap-3 [@media(max-height:450px)]:gap-1.5 shadow-2xl">
            <h2
              className="text-3xl sm:text-4xl [@media(max-height:450px)]:text-2xl leading-tight font-bold text-amber-300 text-center"
              style={{fontFamily: THEME.fontDisplay}}>
              {gameState.status === 'VICTORY'
                ? '🏆 ¡CAMPEÓN ARCADE!'
                : isLiveRace && hud.finishedRace
                  ? liveStandings[0]?.isMe
                    ? '🏆 ¡GANASTE LA CARRERA!'
                    : '🏁 ¡CRUZASTE LA META!'
                  : isArcadeMode
                    ? `CAÍSTE EN MUNDO ${hud.arcadeStageIndex + 1}/5`
                    : 'FIN DE LA ESTAMPIDA'}
            </h2>
            {gameState.status === 'VICTORY' && (
              <div className="w-full rounded-xl bg-emerald-950/85 border border-emerald-400 p-2 text-center text-xs font-black text-emerald-200">
                🌀 ¡Completaste los 5 Mundos (Sabana → Nieve → Selva → Volcán → Neón)! Premio final: +100 🍊
              </div>
            )}

            <div className="w-full grid grid-cols-2 gap-2 text-center">
              <div className="rounded-xl bg-[#4a2216] border border-amber-500/40 p-2">
                <div className="text-[10px] font-bold text-amber-200/80 uppercase">
                  Puntaje
                </div>
                <div
                  className="text-2xl font-bold text-white tabular-nums"
                  style={{fontFamily: THEME.fontDisplay}}>
                  {hud.score}
                </div>
              </div>
              <div className="rounded-xl bg-[#4a2216] border border-amber-500/40 p-2">
                <div className="text-[10px] font-bold text-amber-200/80 uppercase">
                  Récord
                </div>
                <div
                  className="text-2xl font-bold text-amber-300 tabular-nums"
                  style={{fontFamily: THEME.fontDisplay}}>
                  {hud.bestScore}
                </div>
              </div>
              <div className="rounded-xl bg-[#4a2216] border border-amber-500/30 p-1.5 [@media(max-height:450px)]:hidden">
                <div className="text-[10px] font-bold text-amber-200/80 uppercase">
                  Distancia
                </div>
                <div className="text-lg font-extrabold text-amber-100 tabular-nums">
                  {hud.distance}m
                </div>
              </div>
              <div className="rounded-xl bg-[#4a2216] border border-amber-500/30 p-1.5 [@media(max-height:450px)]:hidden">
                <div className="text-[10px] font-bold text-amber-200/80 uppercase">
                  Frutas (+{hud.runFruits})
                </div>
                <div className="text-lg font-extrabold text-yellow-300 tabular-nums">
                  🍊 {progress.fruits}
                </div>
              </div>
            </div>

            {/* Online Score / Challenge / Live Race Podium Banner */}
            {isLiveRace && liveStandings.length > 0 && (
              <div className="w-full rounded-xl bg-cyan-950/85 border border-cyan-400/75 p-2.5 space-y-1">
                <div className="text-xs font-black text-cyan-200 text-center">
                  🏁 PODIO DE CARRERA ({activeRaceGoal}m · Sala {roomCode})
                </div>
                {liveStandings.map((p, idx) => (
                  <div
                    key={p.playerId}
                    className={`flex items-center justify-between text-xs font-extrabold px-2 py-1 rounded ${
                      p.isMe ? 'bg-cyan-400/25 text-white' : 'text-cyan-100/85'
                    }`}>
                    <span>
                      {idx === 0 ? '🏆 1º' : idx === 1 ? '🥈 2º' : idx === 2 ? '🥉 3º' : `${idx + 1}º`}{' '}
                      {p.animalEmoji} {p.nickname}
                    </span>
                    <span className="tabular-nums">
                      {p.finished
                        ? `🏁 ${p.finishTimeSec ?? ''}s`
                        : p.ended
                          ? `${p.distance}m (KO)`
                          : `${p.distance}m (corriendo...)`}
                    </span>
                  </div>
                ))}
                {hud.finishedRace && (
                  <div className="text-[11px] font-black text-emerald-300 text-center pt-0.5">
                    Premio de meta: +{liveStandings[0]?.isMe ? 25 : 10} 🍊
                  </div>
                )}
                {/* Podium Quick Emotes */}
                <div className="flex items-center justify-center gap-2 pt-1">
                  {(['😂', '🚀', '🔥', '👋'] as const).map((em) => (
                    <button
                      key={em}
                      type="button"
                      onClick={() => handleSendEmote(em)}
                      className="w-8 h-8 rounded-full bg-cyan-900/80 hover:bg-cyan-700 border border-cyan-300/60 text-base flex items-center justify-center cursor-pointer">
                      {em}
                    </button>
                  ))}
                </div>
              </div>
            )}
            {isArcadeMode && !isLiveRace && arcadeCup && arcadeCup.lastStandings.length > 0 && (
              <div className="w-full rounded-xl bg-[#2a1309]/95 border-2 border-amber-400/80 p-2.5 space-y-1.5">
                <div className="text-xs font-black text-amber-300 text-center">
                  {arcadeCup.cupChampion
                    ? arcadeCup.cupChampion.isMe
                      ? `🏆 ¡SOS CAMPEÓN DE LA COPA ARCADE! (+150 🍊)`
                      : `🏆 CAMPEÓN DE LA COPA: ${arcadeCup.cupChampion.nickname}`
                    : `🏁 PODIO RONDA ${arcadeCup.roundIndex + 1}/3 (Mejor de 3)`}
                </div>
                <div className="space-y-1">
                  {arcadeCup.lastStandings.map((p, idx) => (
                    <div
                      key={p.playerId}
                      className={`flex items-center justify-between text-xs font-extrabold px-2 py-0.5 rounded ${
                        p.isMe ? 'bg-amber-400/25 text-yellow-200' : 'text-amber-100/85'
                      }`}>
                      <span>
                        {idx === 0 ? '🥇' : idx === 1 ? '🥈' : idx === 2 ? '🥉' : `${idx + 1}º`}{' '}
                        {p.isMe ? activeAnimalDef.emoji : p.emoji} {p.isMe ? `${nickname} (Vos)` : p.nickname}
                      </span>
                      <span className="tabular-nums text-[11px]">
                        🏆 {arcadeCup.wins[p.playerId] ?? 0} {arcadeCup.wins[p.playerId] === 1 ? 'ronda' : 'rondas'}
                      </span>
                    </div>
                  ))}
                </div>
                {!arcadeCup.cupChampion && arcadeCup.roundIndex < 2 && (
                  <div className="text-[10px] font-bold text-cyan-200 text-center pt-0.5">
                    Próxima Ronda:{' '}
                    {arcadeCup.rounds[arcadeCup.roundIndex + 1]
                      .map((st) => getWorldById(st.worldId).emoji)
                      .join(' → ')}
                  </div>
                )}
              </div>
            )}
            {activeChallenge && !isLiveRace && (
              <div
                className={`w-full rounded-xl p-2 text-center text-xs font-black border ${
                  hud.score > activeChallenge.targetScore
                    ? 'bg-emerald-950/90 border-emerald-400 text-emerald-200'
                    : 'bg-fuchsia-950/80 border-fuchsia-400/70 text-fuchsia-200'
                }`}>
                {hud.score > activeChallenge.targetScore
                  ? `🏆 ¡SUPERASTE EL RETO DE ${activeChallenge.targetNickname.toUpperCase()}!`
                  : `⚔️ Te faltaron ${(activeChallenge.targetScore - hud.score + 1).toLocaleString()} pts para superar a ${activeChallenge.targetNickname}`}
              </div>
            )}
            {scoreSubmittedNotice && (
              <div className="text-[11px] font-bold text-emerald-300 text-center">
                {scoreSubmittedNotice}
              </div>
            )}

            {/* One-time Revive with Golden Fruits */}
            {!hud.revivedUsed && !isLiveRace && gameState.status !== 'VICTORY' && (
              <button
                type="button"
                disabled={progress.fruits < REVIVE_COST}
                onClick={handleRevive}
                className={`w-full min-h-[48px] px-4 py-2.5 rounded-xl text-sm sm:text-base font-black flex items-center justify-center gap-2 border-2 shadow-lg cursor-pointer ${
                  progress.fruits >= REVIVE_COST
                    ? 'bg-emerald-400 hover:bg-emerald-300 text-slate-950 border-emerald-100 animate-pulse'
                    : 'bg-zinc-800/80 text-zinc-400 border-zinc-600/60 cursor-not-allowed'
                }`}
                style={{fontFamily: THEME.fontDisplay}}>
                <Heart size={18} fill={progress.fruits >= REVIVE_COST ? '#dc2626' : 'none'} />
                {progress.fruits >= REVIVE_COST
                  ? `REVIVIR CON 2 ♥ (🍊 ${REVIVE_COST})`
                  : `Revivir: necesitas 🍊 ${REVIVE_COST} (tienes ${progress.fruits})`}
              </button>
            )}

            <div className="w-full grid grid-cols-1 [@media(max-height:450px)]:grid-cols-2 gap-2">
              {isLiveRace && roomCode ? (
                <div className="w-full space-y-2">
                  {isRoomHost && (
                    <button
                      type="button"
                      onClick={() => {
                        const nextRound =
                          activeRaceMode === 'cup' && activeCupRound < 3
                            ? activeCupRound + 1
                            : 1;
                        void handleHostStartRace(nextRound);
                      }}
                      autoFocus
                      className="w-full min-h-[48px] px-4 py-2.5 rounded-xl bg-emerald-400 hover:bg-emerald-300 text-slate-950 text-base font-black flex items-center justify-center gap-2 border-2 border-emerald-100 cursor-pointer"
                      style={{fontFamily: THEME.fontDisplay}}>
                      <RotateCw size={18} />
                      {activeRaceMode === 'cup' && activeCupRound < 3
                        ? `🏆 SIGUIENTE RONDA (${activeCupRound + 1}/3)`
                        : '🔁 ¡REVANCHA YA!'}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      gameAudio.playCrispClick();
                      setIsMultiplayerOpen(true);
                    }}
                    className="w-full min-h-[44px] px-4 py-2 rounded-xl bg-cyan-400 hover:bg-cyan-300 text-slate-950 text-sm font-black flex items-center justify-center gap-2 border-2 border-cyan-100 cursor-pointer"
                    style={{fontFamily: THEME.fontDisplay}}>
                    <Users size={16} />
                    VOLVER A LA SALA ({roomCode})
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() =>
                    activeChallenge
                      ? startRun(1, 0, {
                          seed: activeChallenge.trackSeed,
                          worldId: activeChallenge.worldId,
                          challenge: activeChallenge,
                          liveRace: false,
                        })
                      : isArcadeMode &&
                          arcadeCup &&
                          gameState.status === 'VICTORY' &&
                          !arcadeCup.cupChampion &&
                          arcadeCup.roundIndex < 2
                        ? handleNextArcadeRound()
                        : isArcadeMode
                          ? handleStartArcade()
                          : handleStartEndless()
                  }
                  autoFocus
                  data-testid="restart-button"
                  className="w-full min-h-[48px] px-4 py-2.5 [@media(max-height:450px)]:py-2 rounded-xl bg-amber-400 hover:bg-amber-300 text-[#2e180c] text-base sm:text-lg [@media(max-height:450px)]:text-sm font-black flex items-center justify-center gap-2 border-2 border-yellow-100 cursor-pointer"
                  style={{fontFamily: THEME.fontDisplay}}>
                  {activeChallenge ? <Swords size={18} /> : <RotateCw size={18} />}
                  {activeChallenge
                    ? 'REINTENTAR RETO'
                    : isArcadeMode &&
                        arcadeCup &&
                        gameState.status === 'VICTORY' &&
                        !arcadeCup.cupChampion &&
                        arcadeCup.roundIndex < 2
                      ? `▶ SIGUIENTE RONDA (${arcadeCup.roundIndex + 2}/3)`
                      : isArcadeMode && arcadeCup?.cupChampion
                        ? '🏆 NUEVA COPA ARCADE'
                        : 'JUGAR DE NUEVO'}
                </button>
              )}
              <div className="w-full grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => {
                    gameAudio.playCrispClick();
                    setIsShopOpen(true);
                  }}
                  className="w-full min-h-[46px] px-3 py-2 rounded-xl bg-gradient-to-r from-amber-700 to-orange-700 hover:from-amber-600 hover:to-orange-600 text-amber-50 text-sm font-black flex items-center justify-center gap-1.5 border border-amber-300/70 cursor-pointer">
                  <ShoppingBag size={16} />
                  Tienda
                </button>
                <button
                  type="button"
                  onClick={handleQuitToMenu}
                  className="w-full min-h-[46px] px-3 py-2 rounded-xl bg-[#4f2a15] hover:bg-[#66371c] text-amber-100 text-sm font-extrabold flex items-center justify-center gap-1.5 border border-amber-500/60 cursor-pointer">
                  <Home size={16} />
                  Menú
                </button>
              </div>
            </div>
          </div>
        </MenuOverlay>
      )}
    </div>
  );
}

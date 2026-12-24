import {MusicTrack} from './utils/helper';

/** Visual theme palette for the sunlit low-poly African savanna. */
export const THEME = {
  skyTop: '#5ca9e6',
  skyMid: '#f2b86b',
  skyHorizon: '#f5cb86',
  sunGlow: '#fff4c2',
  dirtBase: '#cf8b49',
  dirtLight: '#df9e59',
  dirtDark: '#a96730',
  grassBase: '#c69941',
  grassOlive: '#8a9938',
  cliffRed: '#b95736',
  cliffDark: '#8e3d25',
  cliffHighlight: '#d47448',
  acaciaBark: '#6c482f',
  acaciaLeaf: '#688c34',
  acaciaLeafAlt: '#829e3b',
  mountainFar: '#c98862',
  rhinoBody: '#71787f',
  rhinoDark: '#565c63',
  rhinoBelly: '#959ba0',
  rhinoHorn: '#f8f3e3',
  rhinoGold: '#ffcf3d',
  crateWood: '#5c3317',
  crateTrim: '#dc2626',
  fenceWood: '#4a2511',
  tentCanvas: '#f1f5f9',
  tentStripe: '#dc2626',
  sandstone: '#0d9488',
  sandstoneCrack: '#115e59',
  boulderDark: '#3f444c',
  boulderDeep: '#2d3138',
  mudDark: '#2c1a11',
  mudRim: '#4a2d1c',
  spikeWood: '#2b2427',
  spikeTip: '#c9382e',
  rampWood: '#1d4ed8',
  rampArrow: '#4ade80',
  fruitGold: '#d946ef',
  fruitLeaf: '#4ade80',
  hudBg: '#2e180c',
  hudBorder: '#c98234',
  fontDisplay: "'Fredoka', 'Nunito', sans-serif",
  fontBody: "'Nunito', system-ui, sans-serif",
};

/** Game configuration schema. */
export const CONFIG = {
  // --- Game ---
  title: {
    value: 'Estampida Rino',
    type: 'string',
    label: 'Game Title',
    group: 'Game',
  },
  baseCanvasWidth: {
    value: 1280,
    type: 'number',
    label: 'Base Canvas Width',
    group: 'Game',
  },
  baseCanvasHeight: {
    value: 720,
    type: 'number',
    label: 'Base Canvas Height',
    group: 'Game',
  },

  // --- Camera ---
  fov: {
    value: 58,
    type: 'number',
    label: 'Field of View',
    group: 'Camera',
    min: 40,
    max: 90,
    step: 2,
  },
  stampedeFovBoost: {
    value: 12,
    type: 'number',
    label: 'Stampede FOV Boost',
    group: 'Camera',
    min: 4,
    max: 24,
    step: 1,
  },
  cameraX: {
    value: 0,
    type: 'number',
    label: 'Camera X',
    group: 'Camera',
  },
  cameraY: {
    value: 5.4,
    type: 'number',
    label: 'Camera Y',
    group: 'Camera',
  },
  cameraZ: {
    value: 10.6,
    type: 'number',
    label: 'Camera Z',
    group: 'Camera',
  },

  // --- Visuals ---
  backgroundColor: {
    value: '#f3c681',
    type: 'color',
    label: 'Background Color',
    group: 'Visuals',
  },
  primaryColor: {
    value: '#f59e0b',
    type: 'color',
    label: 'Primary Color',
    group: 'Visuals',
  },
  fontFamily: {
    value: "'Fredoka', 'Nunito', sans-serif",
    type: 'string',
    label: 'Font Family',
    group: 'Visuals',
  },
  ambientColor: {
    value: '#ffebd0',
    type: 'color',
    label: 'Ambient Light Color',
    group: 'Visuals',
  },
  ambientIntensity: {
    value: 1.5,
    type: 'number',
    label: 'Ambient Intensity',
    group: 'Visuals',
    min: 0.5,
    max: 4,
    step: 0.1,
  },
  sunColor: {
    value: '#fff3cf',
    type: 'color',
    label: 'Sun Color',
    group: 'Visuals',
  },
  sunIntensity: {
    value: 3.4,
    type: 'number',
    label: 'Sun Intensity',
    group: 'Visuals',
    min: 1,
    max: 8,
    step: 0.1,
  },
  hemiSkyColor: {
    value: '#ffe4b5',
    type: 'color',
    label: 'Hemisphere Sky Color',
    group: 'Visuals',
  },
  hemiGroundColor: {
    value: '#b66c3c',
    type: 'color',
    label: 'Hemisphere Ground Color',
    group: 'Visuals',
  },
  hemiIntensity: {
    value: 1.2,
    type: 'number',
    label: 'Hemisphere Intensity',
    group: 'Visuals',
    min: 0.2,
    max: 3,
    step: 0.1,
  },

  // --- Rules ---
  startingLives: {
    value: 5,
    type: 'number',
    label: 'Starting Hearts',
    group: 'Rules',
    min: 1,
    max: 8,
    step: 1,
  },
  baseSpeed: {
    value: 20,
    type: 'number',
    label: 'Starting Speed',
    group: 'Rules',
    min: 12,
    max: 30,
    step: 1,
  },
  maxSpeed: {
    value: 38,
    type: 'number',
    label: 'Max Speed',
    group: 'Rules',
    min: 24,
    max: 52,
    step: 1,
  },
  stampedeDuration: {
    value: 5.0,
    type: 'number',
    label: 'Stampede Duration (s)',
    group: 'Rules',
    min: 3.0,
    max: 8.0,
    step: 0.5,
  },
  stampedeSpeedMult: {
    value: 1.35,
    type: 'number',
    label: 'Stampede Speed Boost',
    group: 'Rules',
    min: 1.1,
    max: 1.7,
    step: 0.05,
  },
  invulnDuration: {
    value: 1.5,
    type: 'number',
    label: 'Invulnerability (s)',
    group: 'Rules',
    min: 0.8,
    max: 3.0,
    step: 0.1,
  },
  fruitFuryGain: {
    value: 20,
    type: 'number',
    label: 'Fruit Fury Gain (%)',
    group: 'Rules',
    min: 10,
    max: 40,
    step: 5,
  },
  comboWindow: {
    value: 3.6,
    type: 'number',
    label: 'Combo Window (s)',
    group: 'Rules',
    min: 2,
    max: 6,
    step: 0.2,
  },
  maxCombo: {
    value: 5,
    type: 'number',
    label: 'Max Combo Multiplier',
    group: 'Rules',
    min: 2,
    max: 8,
    step: 1,
  },

  // --- Physics & World ---
  gravity: {
    value: -34,
    type: 'number',
    label: 'Gravity',
    group: 'Physics',
    min: -50,
    max: -12,
    step: 1,
  },
  jumpVelocity: {
    value: 13.8,
    type: 'number',
    label: 'Jump Velocity',
    group: 'Physics',
    min: 9,
    max: 18,
    step: 0.2,
  },
  rampLaunchVelocity: {
    value: 18.2,
    type: 'number',
    label: 'Ramp Launch Velocity',
    group: 'Physics',
    min: 12,
    max: 24,
    step: 0.2,
  },
  corridorHalfWidth: {
    value: 5.6,
    type: 'number',
    label: 'Corridor Half Width',
    group: 'World',
    min: 4.0,
    max: 7.5,
    step: 0.2,
  },
  lateralSpeed: {
    value: 18.5,
    type: 'number',
    label: 'Steering Speed',
    group: 'Physics',
    min: 10,
    max: 26,
    step: 0.5,
  },
  gauntletInterval: {
    value: 400,
    type: 'number',
    label: 'Camp Gauntlet Interval (m)',
    group: 'Rules',
    min: 200,
    max: 800,
    step: 50,
  },
  gauntletBoostDuration: {
    value: 3.2,
    type: 'number',
    label: 'Gauntlet Boost Duration (s)',
    group: 'Rules',
    min: 1.5,
    max: 6.0,
    step: 0.2,
  },
  gauntletBoostMult: {
    value: 1.28,
    type: 'number',
    label: 'Gauntlet Speed Boost',
    group: 'Rules',
    min: 1.1,
    max: 1.55,
    step: 0.02,
  },

  // --- Controls ---
  touchDeadZone: {
    value: 0.12,
    type: 'number',
    label: 'Touch Dead Zone',
    group: 'CONTROLS',
    min: 0.05,
    max: 0.3,
    step: 0.01,
  },
  touchSteerExpo: {
    value: 1.35,
    type: 'number',
    label: 'Touch Steer Curve',
    group: 'CONTROLS',
    min: 1.0,
    max: 2.2,
    step: 0.1,
  },
  steerRate: {
    value: 24,
    type: 'number',
    label: 'Steer Response Rate',
    group: 'CONTROLS',
    min: 8,
    max: 34,
    step: 1,
  },
  steerReturnRate: {
    value: 28,
    type: 'number',
    label: 'Steer Return Rate',
    group: 'CONTROLS',
    min: 10,
    max: 38,
    step: 1,
  },
  stickRadiusPx: {
    value: 56,
    type: 'number',
    label: 'Stick Radius (px)',
    group: 'CONTROLS',
    min: 40,
    max: 80,
    step: 2,
  },
  autoAccelerateOnTouch: {
    value: true,
    type: 'boolean',
    label: 'Auto Run On Touch',
    group: 'CONTROLS',
  },

  // --- System ---
  targetFPS: {
    value: 60,
    type: 'number',
    label: 'Target FPS',
    group: 'System',
  },
  stepMs: {
    value: 1000 / 60,
    type: 'number',
    label: 'Step MS',
    group: 'System',
  },
  maxSubSteps: {
    value: 5,
    type: 'number',
    label: 'Max Sub Steps',
    group: 'System',
  },

  // --- Audio ---
  defaultMusicVolume: {
    value: 0.18,
    type: 'number',
    label: 'Default Music Volume',
    group: 'Audio',
    min: 0,
    max: 1,
    step: 0.05,
  },
  defaultSfxVolume: {
    value: 0.65,
    type: 'number',
    label: 'Default SFX Volume',
    group: 'Audio',
    min: 0,
    max: 1,
    step: 0.05,
  },
  backgroundMusicUrl: {
    value:
      'https://storage.googleapis.com/assets-gen-playground/musiclibrary/stadium_rush.mp3',
    type: 'string',
    label: 'Background Music URL',
    group: 'Audio',
  },
};

// Merge customized config values if present (injected by Playground)
const {playgroundConfig} = globalThis as {
  playgroundConfig?: Record<string, unknown>;
};
if (playgroundConfig) {
  for (const [key, value] of Object.entries(playgroundConfig)) {
    if (key in CONFIG) {
      Object.assign(CONFIG[key as keyof typeof CONFIG], {value});
    }
  }
}

/** Type helper for reading values in game code. */
export type ConfigKey = keyof typeof CONFIG;

/**
 * Gets a configuration value by key.
 * @param key The configuration key.
 * @return The configuration value.
 */
export function getConfig<K extends ConfigKey>(
  key: K,
): (typeof CONFIG)[K]['value'] {
  return CONFIG[key].value;
}

/** Optional presets for the game. */
export const PRESETS = {};

/** Background music tracks available for the game to use. */
export const AVAILABLE_MUSIC_TRACKS: readonly MusicTrack[] = [
  {
    name: 'stadium_rush',
    url: 'https://storage.googleapis.com/assets-gen-playground/musiclibrary/stadium_rush.mp3',
    description:
      'High-energy rhythmic anthem with stomp-claps, guitar and brass, 140 BPM.',
  },
  {
    name: 'nitro_circuit',
    url: 'https://storage.googleapis.com/assets-gen-playground/musiclibrary/nitro_circuit.mp3',
    description: 'Fast energetic runner soundtrack.',
  },
  {
    name: 'dusty_trail',
    url: 'https://storage.googleapis.com/assets-gen-playground/musiclibrary/dusty_trail.mp3',
    description: 'Sun-baked trail guitar and upbeat percussion.',
  },
];

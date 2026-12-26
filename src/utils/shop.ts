/** Persistent Golden Fruits wallet, 3D Rhino Skins, and Permanent Upgrades store. */

export type RhinoSkinId =
  | 'classic'
  | 'spider'
  | 'gold'
  | 'lava'
  | 'arctic'
  | 'cyber';

export interface RhinoSkinDef {
  readonly id: RhinoSkinId;
  readonly name: string;
  readonly subtitle: string;
  readonly price: number;
  readonly freeByDefault?: boolean;
  readonly body: string;
  readonly dark: string;
  readonly belly: string;
  readonly horn: string;
  readonly hornEmissive: string;
  readonly hornEmissiveBase: number;
  readonly bodyEmissive: string;
  readonly bodyEmissiveBase: number;
  readonly metalness: number;
  readonly roughness: number;
  readonly previewBg: string;
  readonly accentColor: string;
}

export const RHINO_SKINS: readonly RhinoSkinDef[] = [
  {
    id: 'classic',
    name: 'Sabana Clásico',
    subtitle: 'El titán original de la sabana',
    price: 0,
    freeByDefault: true,
    body: '#71787f',
    dark: '#565c63',
    belly: '#959ba0',
    horn: '#f8f3e3',
    hornEmissive: '#ffaa00',
    hornEmissiveBase: 0,
    bodyEmissive: '#000000',
    bodyEmissiveBase: 0,
    metalness: 0.05,
    roughness: 0.82,
    previewBg: 'linear-gradient(135deg, #71787f 0%, #475569 100%)',
    accentColor: '#cbd5e1',
  },
  {
    id: 'spider',
    name: 'Spider-Rino',
    subtitle: 'Traje arácnido rojo y azul ¡GRATIS!',
    price: 0,
    freeByDefault: true,
    body: '#dc2626',
    dark: '#1d4ed8',
    belly: '#2563eb',
    horn: '#f8fafc',
    hornEmissive: '#ffffff',
    hornEmissiveBase: 0.25,
    bodyEmissive: '#7f1d1d',
    bodyEmissiveBase: 0.12,
    metalness: 0.15,
    roughness: 0.55,
    previewBg: 'linear-gradient(135deg, #dc2626 0%, #1d4ed8 100%)',
    accentColor: '#f8fafc',
  },
  {
    id: 'gold',
    name: 'Rino Dorado',
    subtitle: 'Armadura de oro macizo real',
    price: 40,
    body: '#f59e0b',
    dark: '#b45309',
    belly: '#fcd34d',
    horn: '#fffbeb',
    hornEmissive: '#fbbf24',
    hornEmissiveBase: 0.55,
    bodyEmissive: '#92400e',
    bodyEmissiveBase: 0.18,
    metalness: 0.65,
    roughness: 0.28,
    previewBg: 'linear-gradient(135deg, #fbbf24 0%, #b45309 100%)',
    accentColor: '#fef08a',
  },
  {
    id: 'lava',
    name: 'Rino Volcánico',
    subtitle: 'Obsidiana y cuernos de magma',
    price: 85,
    body: '#27272a',
    dark: '#18181b',
    belly: '#ea580c',
    horn: '#fb923c',
    hornEmissive: '#ff4500',
    hornEmissiveBase: 1.35,
    bodyEmissive: '#9a3412',
    bodyEmissiveBase: 0.22,
    metalness: 0.25,
    roughness: 0.6,
    previewBg: 'linear-gradient(135deg, #27272a 0%, #ea580c 100%)',
    accentColor: '#fb923c',
  },
  {
    id: 'arctic',
    name: 'Rino Ártico',
    subtitle: 'Cristal glaciar de hielo puro',
    price: 130,
    body: '#e0f2fe',
    dark: '#0284c7',
    belly: '#bae6fd',
    horn: '#67e8f9',
    hornEmissive: '#22d3ee',
    hornEmissiveBase: 0.85,
    bodyEmissive: '#0369a1',
    bodyEmissiveBase: 0.1,
    metalness: 0.35,
    roughness: 0.32,
    previewBg: 'linear-gradient(135deg, #e0f2fe 0%, #0284c7 100%)',
    accentColor: '#67e8f9',
  },
  {
    id: 'cyber',
    name: 'Rino Ciber Neón',
    subtitle: 'Blindaje futurista neón',
    price: 180,
    body: '#312e81',
    dark: '#c026d3',
    belly: '#1e1b4b',
    horn: '#22d3ee',
    hornEmissive: '#06b6d4',
    hornEmissiveBase: 1.4,
    bodyEmissive: '#4c1d95',
    bodyEmissiveBase: 0.25,
    metalness: 0.55,
    roughness: 0.3,
    previewBg: 'linear-gradient(135deg, #312e81 0%, #d946ef 60%, #22d3ee 100%)',
    accentColor: '#22d3ee',
  },
];

export type UpgradeKey = 'stampede' | 'magnet' | 'fury';

export interface UpgradeDef {
  readonly key: UpgradeKey;
  readonly name: string;
  readonly description: string;
  readonly costs: readonly number[]; // length 4 => levels 0..4 (displayed as Nv.1..Nv.5)
  readonly formatValue: (level: number) => string;
}

export const UPGRADE_DEFS: readonly UpgradeDef[] = [
  {
    key: 'stampede',
    name: 'Estampida Larga',
    description: 'Más segundos de furia invencible',
    costs: [20, 40, 70, 110],
    formatValue: (lvl) => `${5 + lvl}s`,
  },
  {
    key: 'magnet',
    name: 'Imán Potente',
    description: 'Más segundos atrayendo frutas',
    costs: [15, 35, 60, 95],
    formatValue: (lvl) => `${8 + lvl * 2}s`,
  },
  {
    key: 'fury',
    name: 'Furia Frutal',
    description: 'Más energía de Furia por fruta',
    costs: [20, 45, 75, 115],
    formatValue: (lvl) => `+${20 + lvl * 4}%`,
  },
];

export const REVIVE_COST = 15;

export type WorldThemeId = 'savanna' | 'snow' | 'jungle' | 'volcano' | 'neon';

export interface WorldThemeDef {
  readonly id: WorldThemeId;
  readonly name: string;
  readonly subtitle: string;
  readonly price: number;
  readonly emoji: string;
  readonly previewBg: string;
  readonly keepDayCycle: boolean;
  readonly roadEdge: string;
  readonly roadMid: string;
  readonly roadCenter: string;
  readonly laneStripe: string;
  readonly pebbleA: string;
  readonly pebbleB: string;
  readonly vergeBase: string;
  readonly vergeAlt1: string;
  readonly vergeAlt2: string;
  readonly barkColor: string;
  readonly leafColor: string;
  readonly leafAltColor: string;
  readonly cliffMain: string;
  readonly cliffTop: string;
  readonly cliffDark: string;
  readonly cliffEmissive?: string;
  readonly mountainA: string;
  readonly mountainB: string;
  readonly skyTop: string;
  readonly skyMid: string;
  readonly skyHorizon: string;
  readonly fog: string;
  readonly ambient: string;
  readonly sun: string;
  readonly hemiSky: string;
  readonly hemiGround: string;
  readonly disc: string;
  readonly halo: string;
  readonly mote: string;
  readonly starOpacity: number;
  // High-contrast world-adaptive hazard colors (always readable on this world's road!)
  readonly boulderMain: string;
  readonly boulderAccent: string;
  readonly boulderEmissive: string;
  readonly boulderEmissiveInt: number;
  readonly mudRim: string;
  readonly mudCenter: string;
  readonly mudEmissive: string;
  readonly mudEmissiveInt: number;
  readonly barricadeFrame: string;
  readonly barricadeStripe: string;
  readonly barricadeSpike: string;
}

export const WORLD_THEMES: readonly WorldThemeDef[] = [
  {
    id: 'savanna',
    name: 'Sabana Africana',
    subtitle: 'Clásico soleado con ciclo día y noche',
    price: 0,
    emoji: '🌅',
    previewBg: 'linear-gradient(135deg, #5ca9e6 0%, #f59e0b 60%, #b95736 100%)',
    keepDayCycle: true,
    roadEdge: '#b36b32',
    roadMid: '#cf8845',
    roadCenter: '#dd9b56',
    laneStripe: 'rgba(255, 224, 168, 0.24)',
    pebbleA: '#f0bd7c',
    pebbleB: '#a6602a',
    vergeBase: '#c4963c',
    vergeAlt1: '#d9ab4e',
    vergeAlt2: '#9a9b3a',
    barkColor: '#6c482f',
    leafColor: '#688c34',
    leafAltColor: '#829e3b',
    cliffMain: '#b95736',
    cliffTop: '#d47448',
    cliffDark: '#8e3d25',
    mountainA: '#cc8a5e',
    mountainB: '#b8764c',
    skyTop: '#4d9ee0',
    skyMid: '#8ec3ea',
    skyHorizon: '#f5cb86',
    fog: '#f3c681',
    ambient: '#ffebd0',
    sun: '#fff3cf',
    hemiSky: '#ffe4b5',
    hemiGround: '#b66c3c',
    disc: '#fff3ba',
    halo: '#ffd27a',
    mote: '#fff1be',
    starOpacity: 0,
    boulderMain: '#334155',
    boulderAccent: '#1e293b',
    boulderEmissive: '#7f1d1d',
    boulderEmissiveInt: 0.22,
    mudRim: '#f97316',
    mudCenter: '#27140b',
    mudEmissive: '#9a3412',
    mudEmissiveInt: 0.35,
    barricadeFrame: '#1e293b',
    barricadeStripe: '#f8fafc',
    barricadeSpike: '#ff2e4c',
  },
  {
    id: 'snow',
    name: 'Nieve Ártica',
    subtitle: 'Tundra helada y glaciares ¡GRATIS!',
    price: 0,
    emoji: '❄️',
    previewBg: 'linear-gradient(135deg, #38bdf8 0%, #bae6fd 55%, #f8fafc 100%)',
    keepDayCycle: false,
    roadEdge: '#94c5e8',
    roadMid: '#cfe7f8',
    roadCenter: '#ebf6ff',
    laneStripe: 'rgba(56, 189, 248, 0.34)',
    pebbleA: '#ffffff',
    pebbleB: '#7dd3fc',
    vergeBase: '#dbeafe',
    vergeAlt1: '#f0f9ff',
    vergeAlt2: '#bfdbfe',
    barkColor: '#5c4b42',
    leafColor: '#e2f1ff',
    leafAltColor: '#bae6fd',
    cliffMain: '#7dd3fc',
    cliffTop: '#e0f2fe',
    cliffDark: '#0284c7',
    mountainA: '#93c5fd',
    mountainB: '#60a5fa',
    skyTop: '#1d6fb8',
    skyMid: '#7cc6f5',
    skyHorizon: '#e0f2fe',
    fog: '#cfe9fc',
    ambient: '#e8f5ff',
    sun: '#ffffff',
    hemiSky: '#e0f2fe',
    hemiGround: '#7dd3fc',
    disc: '#ffffff',
    halo: '#bae6fd',
    mote: '#ffffff',
    starOpacity: 0.15,
    boulderMain: '#1e293b',
    boulderAccent: '#0f172a',
    boulderEmissive: '#991b1b',
    boulderEmissiveInt: 0.25,
    mudRim: '#ef4444',
    mudCenter: '#0c4a6e',
    mudEmissive: '#1e3a8a',
    mudEmissiveInt: 0.3,
    barricadeFrame: '#0f172a',
    barricadeStripe: '#ef4444',
    barricadeSpike: '#ff1e42',
  },
  {
    id: 'jungle',
    name: 'Jungla Tropical',
    subtitle: 'Selva esmeralda y luciérnagas',
    price: 50,
    emoji: '🌴',
    previewBg: 'linear-gradient(135deg, #059669 0%, #22c55e 55%, #14532d 100%)',
    keepDayCycle: false,
    roadEdge: '#8fa89b',
    roadMid: '#b5cbbd',
    roadCenter: '#d2e2d7',
    laneStripe: 'rgba(21, 128, 61, 0.45)',
    pebbleA: '#f1f5f9',
    pebbleB: '#64748b',
    vergeBase: '#166534',
    vergeAlt1: '#22c55e',
    vergeAlt2: '#14532d',
    barkColor: '#4a2e1b',
    leafColor: '#16a34a',
    leafAltColor: '#4ade80',
    cliffMain: '#3f5a36',
    cliffTop: '#4d7c0f',
    cliffDark: '#1e3a1e',
    mountainA: '#2d6a4f',
    mountainB: '#1b4332',
    skyTop: '#0f766e',
    skyMid: '#34d399',
    skyHorizon: '#bbf7d0',
    fog: '#74d6a8',
    ambient: '#d1fae5',
    sun: '#fef9c3',
    hemiSky: '#a7f3d0',
    hemiGround: '#166534',
    disc: '#fef08a',
    halo: '#86efac',
    mote: '#bef264',
    starOpacity: 0,
    boulderMain: '#cbd5e1',
    boulderAccent: '#94a3b8',
    boulderEmissive: '#7f1d1d',
    boulderEmissiveInt: 0.18,
    mudRim: '#fb7185',
    mudCenter: '#18181b',
    mudEmissive: '#be123c',
    mudEmissiveInt: 0.45,
    barricadeFrame: '#f8fafc',
    barricadeStripe: '#dc2626',
    barricadeSpike: '#ff1e42',
  },
  {
    id: 'volcano',
    name: 'Cañón Volcánico',
    subtitle: 'Roca basáltica y ríos de lava',
    price: 100,
    emoji: '🌋',
    previewBg: 'linear-gradient(135deg, #450a0a 0%, #dc2626 55%, #f97316 100%)',
    keepDayCycle: false,
    roadEdge: '#94a3b8',
    roadMid: '#cbd5e1',
    roadCenter: '#e2e8f0',
    laneStripe: 'rgba(234, 88, 12, 0.72)',
    pebbleA: '#fb923c',
    pebbleB: '#64748b',
    vergeBase: '#271a18',
    vergeAlt1: '#44261f',
    vergeAlt2: '#ea580c',
    barkColor: '#292524',
    leafColor: '#c2410c',
    leafAltColor: '#fb923c',
    cliffMain: '#2e2422',
    cliffTop: '#7c2d12',
    cliffDark: '#1c1917',
    cliffEmissive: '#9a3412',
    mountainA: '#451a14',
    mountainB: '#2b1210',
    skyTop: '#2b0909',
    skyMid: '#991b1b',
    skyHorizon: '#f97316',
    fog: '#a6341c',
    ambient: '#fdba74',
    sun: '#fb923c',
    hemiSky: '#fb923c',
    hemiGround: '#431407',
    disc: '#fde047',
    halo: '#f97316',
    mote: '#ff8a3d',
    starOpacity: 0.35,
    boulderMain: '#09090b',
    boulderAccent: '#1c1917',
    boulderEmissive: '#ff3b30',
    boulderEmissiveInt: 0.45,
    mudRim: '#1c1917',
    mudCenter: '#ff4500',
    mudEmissive: '#ff6b00',
    mudEmissiveInt: 1.25,
    barricadeFrame: '#0f172a',
    barricadeStripe: '#ef4444',
    barricadeSpike: '#ff2e4c',
  },
  {
    id: 'neon',
    name: 'Ciudad Neón',
    subtitle: 'Autopista futurista ciber nocturna',
    price: 150,
    emoji: '🌆',
    previewBg: 'linear-gradient(135deg, #1e1b4b 0%, #a21caf 55%, #06b6d4 100%)',
    keepDayCycle: false,
    roadEdge: '#1e1b4b',
    roadMid: '#18182e',
    roadCenter: '#232245',
    laneStripe: 'rgba(34, 211, 238, 0.72)',
    pebbleA: '#e879f9',
    pebbleB: '#22d3ee',
    vergeBase: '#111026',
    vergeAlt1: '#1e1b4b',
    vergeAlt2: '#3b0764',
    barkColor: '#312e81',
    leafColor: '#d946ef',
    leafAltColor: '#22d3ee',
    cliffMain: '#1e1b4b',
    cliffTop: '#c026d3',
    cliffDark: '#0f172a',
    cliffEmissive: '#4c1d95',
    mountainA: '#312e81',
    mountainB: '#1e1b4b',
    skyTop: '#09071a',
    skyMid: '#2e1065',
    skyHorizon: '#9d174d',
    fog: '#2d1457',
    ambient: '#c4b5fd',
    sun: '#67e8f9',
    hemiSky: '#e879f9',
    hemiGround: '#1e1b4b',
    disc: '#f0abfc',
    halo: '#22d3ee',
    mote: '#22d3ee',
    starOpacity: 0.9,
    boulderMain: '#fb7185',
    boulderAccent: '#e11d48',
    boulderEmissive: '#ff1e56',
    boulderEmissiveInt: 0.65,
    mudRim: '#f8fafc',
    mudCenter: '#e11d48',
    mudEmissive: '#ff1e56',
    mudEmissiveInt: 1.1,
    barricadeFrame: '#f8fafc',
    barricadeStripe: '#ff1e56',
    barricadeSpike: '#ff2e63',
  },
];

export type AnimalId =
  | 'rhino'
  | 'wolf'
  | 'trex'
  | 'triceratops'
  | 'stego'
  | 'lion'
  | 'pup_police'
  | 'pup_fire'
  | 'pup_pilot'
  | 'pup_builder'
  | 'pup_eco'
  | 'pup_aqua';

export function isPupVehicle(id: AnimalId): boolean {
  return id.startsWith('pup_');
}

export type RivalPowerId =
  | 'lightning'
  | 'water_jet'
  | 'tornado'
  | 'rocks'
  | 'vines'
  | 'bubbles'
  | 'quake'
  | 'frost'
  | 'meteors'
  | 'spikes'
  | 'roar';

export type PowerArcadeEffect =
  | 'lane_blast'
  | 'wide_blast'
  | 'shield_blast'
  | 'turbo_blast'
  | 'magnet_hop'
  | 'fruit_rain'
  | 'fury_blast'
  | 'score_blast';

export interface RivalPowerDef {
  readonly id: RivalPowerId;
  readonly name: string;
  readonly shortLabel: string;
  readonly emoji: string;
  readonly desc: string;
  readonly btnClass: string;
  readonly cooldownSec: number;
  readonly vfxColor: string;
  readonly arcadeEffect: PowerArcadeEffect;
}

export interface AnimalDef {
  readonly id: AnimalId;
  readonly name: string;
  readonly shortName: string;
  readonly subtitle: string;
  readonly perk: string;
  readonly power: RivalPowerDef;
  readonly power2: RivalPowerDef;
  readonly price: number;
  readonly emoji: string;
  readonly previewBg: string;
}

export const ANIMAL_CATALOG: readonly AnimalDef[] = [
  {
    id: 'rhino',
    name: 'Rinoceronte',
    shortName: 'Rino',
    subtitle: 'El clásico tanque acorazado',
    perk: '❤️ +1 vida extra (6 corazones)',
    power: {
      id: 'roar',
      name: 'Embestida Sónica',
      shortLabel: 'ONDA',
      emoji: '💥',
      desc: 'Rompe obstáculos del carril',
      btnClass: 'bg-amber-500 text-slate-950 border-white',
      cooldownSec: 7,
      vfxColor: '#fbbf24',
      arcadeEffect: 'lane_blast',
    },
    power2: {
      id: 'quake',
      name: 'Terremoto',
      shortLabel: 'TEMBLOR',
      emoji: '🌋',
      desc: 'Pulveriza los 3 carriles + rocas al rival',
      btnClass: 'bg-orange-600 text-white border-amber-200',
      cooldownSec: 14,
      vfxColor: '#f97316',
      arcadeEffect: 'wide_blast',
    },
    price: 0,
    emoji: '🦏',
    previewBg: 'linear-gradient(135deg, #64748b 0%, #334155 100%)',
  },
  {
    id: 'wolf',
    name: 'Lobo Salvaje',
    shortName: 'Lobo',
    subtitle: 'Veloz cazador de la manada',
    perk: '💨 Giros +25% más rápidos',
    power: {
      id: 'frost',
      name: 'Aliento Helado',
      shortLabel: 'HIELO',
      emoji: '❄️',
      desc: 'Rayo de hielo que limpia el carril',
      btnClass: 'bg-sky-400 text-slate-950 border-white',
      cooldownSec: 7,
      vfxColor: '#38bdf8',
      arcadeEffect: 'lane_blast',
    },
    power2: {
      id: 'frost',
      name: 'Aullido Veloz',
      shortLabel: 'TURBO',
      emoji: '🌙',
      desc: 'Turbo + limpia pista y frena rival',
      btnClass: 'bg-indigo-500 text-white border-sky-200',
      cooldownSec: 14,
      vfxColor: '#818cf8',
      arcadeEffect: 'turbo_blast',
    },
    price: 0,
    emoji: '🐺',
    previewBg: 'linear-gradient(135deg, #475569 0%, #1e293b 60%, #38bdf8 100%)',
  },
  {
    id: 'trex',
    name: 'T-Rex',
    shortName: 'T-Rex',
    subtitle: 'Rey dinosaurio jurásico',
    perk: '💥 Salto alto + pisotón rompe-cajas',
    power: {
      id: 'meteors',
      name: 'Llamarada',
      shortLabel: 'FUEGO',
      emoji: '🔥',
      desc: 'Bola de fuego que barre el carril',
      btnClass: 'bg-orange-500 text-white border-yellow-200',
      cooldownSec: 7,
      vfxColor: '#fb923c',
      arcadeEffect: 'lane_blast',
    },
    power2: {
      id: 'meteors',
      name: 'Lluvia Meteoros',
      shortLabel: 'METEORO',
      emoji: '☄️',
      desc: 'Destruye toda la pista + rocas al rival',
      btnClass: 'bg-red-600 text-white border-yellow-300',
      cooldownSec: 14,
      vfxColor: '#ef4444',
      arcadeEffect: 'wide_blast',
    },
    price: 0,
    emoji: '🦖',
    previewBg: 'linear-gradient(135deg, #15803d 0%, #14532d 60%, #f59e0b 100%)',
  },
  {
    id: 'triceratops',
    name: 'Triceratops',
    shortName: 'Tricera',
    subtitle: 'Dinosaurio con 3 cuernos demoledores',
    perk: '⚡ +25% más Furia al romper',
    power: {
      id: 'rocks',
      name: 'Lanza Piedras',
      shortLabel: 'PIEDRAS',
      emoji: '🪨',
      desc: 'Lanza roca que aplasta el carril',
      btnClass: 'bg-amber-600 text-white border-amber-200',
      cooldownSec: 7,
      vfxColor: '#d97706',
      arcadeEffect: 'lane_blast',
    },
    power2: {
      id: 'rocks',
      name: 'Carga Triple',
      shortLabel: 'FURIA+',
      emoji: '⚡',
      desc: 'Limpia 3 carriles y da +30% Furia',
      btnClass: 'bg-teal-500 text-slate-950 border-white',
      cooldownSec: 14,
      vfxColor: '#2dd4bf',
      arcadeEffect: 'fury_blast',
    },
    price: 35,
    emoji: '🦕',
    previewBg: 'linear-gradient(135deg, #0d9488 0%, #115e59 60%, #f97316 100%)',
  },
  {
    id: 'stego',
    name: 'Estegosaurio',
    shortName: 'Estego',
    subtitle: 'Dinosaurio con placas y cola con púas',
    perk: '🛡️ Empieza con 1 escudo gratis',
    power: {
      id: 'spikes',
      name: 'Púas Voladoras',
      shortLabel: 'PÚAS',
      emoji: '🌵',
      desc: 'Dispara púas que rompen obstáculos',
      btnClass: 'bg-emerald-500 text-slate-950 border-white',
      cooldownSec: 7,
      vfxColor: '#4ade80',
      arcadeEffect: 'lane_blast',
    },
    power2: {
      id: 'spikes',
      name: 'Coraza Total',
      shortLabel: 'ESCUDO',
      emoji: '🛡️',
      desc: 'Activa escudo gratis + limpia pista',
      btnClass: 'bg-cyan-500 text-slate-950 border-white',
      cooldownSec: 14,
      vfxColor: '#22d3ee',
      arcadeEffect: 'shield_blast',
    },
    price: 60,
    emoji: '🦖',
    previewBg: 'linear-gradient(135deg, #0284c7 0%, #1e3a8a 60%, #4ade80 100%)',
  },
  {
    id: 'lion',
    name: 'León Real',
    shortName: 'León',
    subtitle: 'Rey melenudo de la sabana',
    perk: '👑 +20% puntaje en todo',
    power: {
      id: 'roar',
      name: 'Rugido Sónico',
      shortLabel: 'RUGIDO',
      emoji: '🦁',
      desc: 'Onda dorada que barre el carril',
      btnClass: 'bg-amber-400 text-slate-950 border-white',
      cooldownSec: 7,
      vfxColor: '#facc15',
      arcadeEffect: 'lane_blast',
    },
    power2: {
      id: 'roar',
      name: 'Furia Real',
      shortLabel: 'CORONA',
      emoji: '👑',
      desc: 'Limpia 3 carriles y da +150 pts',
      btnClass: 'bg-yellow-300 text-slate-950 border-amber-600',
      cooldownSec: 14,
      vfxColor: '#fde047',
      arcadeEffect: 'score_blast',
    },
    price: 90,
    emoji: '🦁',
    previewBg: 'linear-gradient(135deg, #d97706 0%, #92400e 60%, #fde047 100%)',
  },
  {
    id: 'pup_police',
    name: 'Cachorro Policía',
    shortName: 'Policía',
    subtitle: 'Patrullero azul con baliza',
    perk: '🚔 Giros +25% más rápidos',
    power: {
      id: 'lightning',
      name: 'Rayo Policial',
      shortLabel: 'RAYO',
      emoji: '⚡',
      desc: 'Rayo eléctrico que rompe el carril',
      btnClass: 'bg-yellow-400 text-slate-950 border-white',
      cooldownSec: 7,
      vfxColor: '#fde047',
      arcadeEffect: 'lane_blast',
    },
    power2: {
      id: 'lightning',
      name: 'Sirena Turbo',
      shortLabel: 'SIRENA',
      emoji: '🚨',
      desc: 'Turbo policial + limpia los 3 carriles',
      btnClass: 'bg-blue-500 text-white border-sky-200',
      cooldownSec: 14,
      vfxColor: '#3b82f6',
      arcadeEffect: 'turbo_blast',
    },
    price: 0,
    emoji: '🚔',
    previewBg: 'linear-gradient(135deg, #1d4ed8 0%, #1e3a8a 60%, #38bdf8 100%)',
  },
  {
    id: 'pup_fire',
    name: 'Cachorro Bombero',
    shortName: 'Bombero',
    subtitle: 'Camión de bomberos rojo',
    perk: '🚒 Empieza con 1 escudo gratis',
    power: {
      id: 'water_jet',
      name: 'Chorro de Agua',
      shortLabel: 'AGUA',
      emoji: '💦',
      desc: 'Dispara chorro de agua que barre todo',
      btnClass: 'bg-cyan-400 text-slate-950 border-white',
      cooldownSec: 7,
      vfxColor: '#38bdf8',
      arcadeEffect: 'lane_blast',
    },
    power2: {
      id: 'water_jet',
      name: 'Espuma Escudo',
      shortLabel: 'ESPUMA',
      emoji: '🚒',
      desc: 'Escudo de espuma gratis + limpia pista',
      btnClass: 'bg-red-500 text-white border-cyan-200',
      cooldownSec: 14,
      vfxColor: '#7dd3fc',
      arcadeEffect: 'shield_blast',
    },
    price: 0,
    emoji: '🚒',
    previewBg: 'linear-gradient(135deg, #dc2626 0%, #991b1b 60%, #f8fafc 100%)',
  },
  {
    id: 'pup_pilot',
    name: 'Cachorro Piloto',
    shortName: 'Piloto',
    subtitle: 'Helicóptero rosa con hélice',
    perk: '🚁 Salto alto + pisotón aéreo',
    power: {
      id: 'tornado',
      name: 'Tornado Aéreo',
      shortLabel: 'TORNADO',
      emoji: '🌪️',
      desc: 'Remolino que limpia todo el carril',
      btnClass: 'bg-pink-400 text-slate-950 border-white',
      cooldownSec: 7,
      vfxColor: '#f472b6',
      arcadeEffect: 'lane_blast',
    },
    power2: {
      id: 'tornado',
      name: 'Vuelo Imán',
      shortLabel: 'VUELO',
      emoji: '✈️',
      desc: 'Salto aéreo + imán de frutas 5s',
      btnClass: 'bg-fuchsia-500 text-white border-pink-200',
      cooldownSec: 14,
      vfxColor: '#e879f9',
      arcadeEffect: 'magnet_hop',
    },
    price: 0,
    emoji: '🚁',
    previewBg: 'linear-gradient(135deg, #ec4899 0%, #db2777 60%, #fbcfe8 100%)',
  },
  {
    id: 'pup_builder',
    name: 'Cachorro Constructor',
    shortName: 'Constructor',
    subtitle: 'Excavadora amarilla de obra',
    perk: '🚧 +25% más Furia al romper',
    power: {
      id: 'rocks',
      name: 'Lanza Piedras',
      shortLabel: 'PIEDRAS',
      emoji: '🪨',
      desc: 'Dispara piedras que rompen el carril',
      btnClass: 'bg-amber-500 text-slate-950 border-white',
      cooldownSec: 7,
      vfxColor: '#f59e0b',
      arcadeEffect: 'lane_blast',
    },
    power2: {
      id: 'rocks',
      name: 'Pala Demoledora',
      shortLabel: 'PALA',
      emoji: '🚜',
      desc: 'Rompe 3 carriles y recarga +30% Furia',
      btnClass: 'bg-yellow-400 text-slate-950 border-zinc-900',
      cooldownSec: 14,
      vfxColor: '#fbbf24',
      arcadeEffect: 'fury_blast',
    },
    price: 0,
    emoji: '🚧',
    previewBg: 'linear-gradient(135deg, #f59e0b 0%, #d97706 60%, #1e293b 100%)',
  },
  {
    id: 'pup_eco',
    name: 'Cachorro Eco',
    shortName: 'Eco',
    subtitle: 'Camión verde de reciclaje',
    perk: '♻️ +20% puntaje en todo',
    power: {
      id: 'vines',
      name: 'Torbellino Verde',
      shortLabel: 'HOJAS',
      emoji: '🍃',
      desc: 'Ráfaga verde que limpia el carril',
      btnClass: 'bg-lime-400 text-slate-950 border-white',
      cooldownSec: 7,
      vfxColor: '#84cc16',
      arcadeEffect: 'lane_blast',
    },
    power2: {
      id: 'vines',
      name: 'Lluvia Frutas',
      shortLabel: 'FRUTAS',
      emoji: '🍎',
      desc: 'Limpia pista y crea frutas doradas',
      btnClass: 'bg-emerald-500 text-slate-950 border-lime-200',
      cooldownSec: 14,
      vfxColor: '#22c55e',
      arcadeEffect: 'fruit_rain',
    },
    price: 0,
    emoji: '♻️',
    previewBg: 'linear-gradient(135deg, #16a34a 0%, #15803d 60%, #86efac 100%)',
  },
  {
    id: 'pup_aqua',
    name: 'Cachorro Acuático',
    shortName: 'Acuático',
    subtitle: 'Aerodeslizador naranja',
    perk: '🌊 +1 vida extra (6 corazones)',
    power: {
      id: 'bubbles',
      name: 'Cañón Burbujas',
      shortLabel: 'BURBUJAS',
      emoji: '🫧',
      desc: 'Dispara burbujas que rompen peligros',
      btnClass: 'bg-sky-300 text-slate-950 border-white',
      cooldownSec: 7,
      vfxColor: '#38bdf8',
      arcadeEffect: 'lane_blast',
    },
    power2: {
      id: 'bubbles',
      name: 'Ola Gigante',
      shortLabel: 'OLA',
      emoji: '🌊',
      desc: 'Ola turbo que barre los 3 carriles',
      btnClass: 'bg-blue-400 text-slate-950 border-white',
      cooldownSec: 14,
      vfxColor: '#0ea5e9',
      arcadeEffect: 'turbo_blast',
    },
    price: 0,
    emoji: '🌊',
    previewBg: 'linear-gradient(135deg, #ea580c 0%, #c2410c 60%, #38bdf8 100%)',
  },
];

export interface PlayerProgress {
  fruits: number;
  ownedAnimals: AnimalId[];
  equippedAnimal: AnimalId;
  ownedSkins: RhinoSkinId[];
  equippedSkin: RhinoSkinId;
  ownedWorlds: WorldThemeId[];
  equippedWorld: WorldThemeId;
  upgrades: Record<UpgradeKey, number>;
}

const STORAGE_KEY = 'rhino_stampede_progress_v1';

const DEFAULT_FREE_ANIMALS: AnimalId[] = [
  'rhino',
  'wolf',
  'trex',
  'pup_police',
  'pup_fire',
  'pup_pilot',
  'pup_builder',
  'pup_eco',
  'pup_aqua',
];

const DEFAULT_PROGRESS: PlayerProgress = {
  fruits: 0,
  ownedAnimals: [...DEFAULT_FREE_ANIMALS],
  equippedAnimal: 'rhino',
  ownedSkins: ['classic', 'spider'],
  equippedSkin: 'classic',
  ownedWorlds: ['savanna', 'snow'],
  equippedWorld: 'savanna',
  upgrades: {
    stampede: 0,
    magnet: 0,
    fury: 0,
  },
};

export function loadProgress(): PlayerProgress {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw)
      return {
        ...DEFAULT_PROGRESS,
        ownedAnimals: [...DEFAULT_PROGRESS.ownedAnimals],
        ownedSkins: [...DEFAULT_PROGRESS.ownedSkins],
        ownedWorlds: [...DEFAULT_PROGRESS.ownedWorlds],
        upgrades: {...DEFAULT_PROGRESS.upgrades},
      };
    const parsed = JSON.parse(raw) as Partial<PlayerProgress>;
    const ownedAnimalSet = new Set<AnimalId>(DEFAULT_FREE_ANIMALS);
    if (Array.isArray(parsed.ownedAnimals)) {
      for (const a of parsed.ownedAnimals) {
        if (ANIMAL_CATALOG.some((k) => k.id === a)) ownedAnimalSet.add(a);
      }
    }
    const equippedAnimal: AnimalId =
      parsed.equippedAnimal && ownedAnimalSet.has(parsed.equippedAnimal)
        ? parsed.equippedAnimal
        : 'rhino';
    const ownedSet = new Set<RhinoSkinId>(['classic', 'spider']);
    if (Array.isArray(parsed.ownedSkins)) {
      for (const s of parsed.ownedSkins) {
        if (RHINO_SKINS.some((k) => k.id === s)) ownedSet.add(s);
      }
    }
    const equipped: RhinoSkinId =
      parsed.equippedSkin && ownedSet.has(parsed.equippedSkin)
        ? parsed.equippedSkin
        : 'classic';
    const ownedWorldSet = new Set<WorldThemeId>(['savanna', 'snow']);
    if (Array.isArray(parsed.ownedWorlds)) {
      for (const w of parsed.ownedWorlds) {
        if (WORLD_THEMES.some((k) => k.id === w)) ownedWorldSet.add(w);
      }
    }
    const equippedWorld: WorldThemeId =
      parsed.equippedWorld && ownedWorldSet.has(parsed.equippedWorld)
        ? parsed.equippedWorld
        : 'savanna';
    const clampLvl = (v: unknown) =>
      Math.max(0, Math.min(4, Number.isFinite(Number(v)) ? Math.floor(Number(v)) : 0));
    return {
      fruits: Math.max(0, Math.floor(Number(parsed.fruits) || 0)),
      ownedAnimals: Array.from(ownedAnimalSet),
      equippedAnimal,
      ownedSkins: Array.from(ownedSet),
      equippedSkin: equipped,
      ownedWorlds: Array.from(ownedWorldSet),
      equippedWorld,
      upgrades: {
        stampede: clampLvl(parsed.upgrades?.stampede),
        magnet: clampLvl(parsed.upgrades?.magnet),
        fury: clampLvl(parsed.upgrades?.fury),
      },
    };
  } catch {
    return {
      ...DEFAULT_PROGRESS,
      ownedAnimals: [...DEFAULT_PROGRESS.ownedAnimals],
      ownedSkins: [...DEFAULT_PROGRESS.ownedSkins],
      ownedWorlds: [...DEFAULT_PROGRESS.ownedWorlds],
      upgrades: {...DEFAULT_PROGRESS.upgrades},
    };
  }
}

export function getAnimalById(id: AnimalId): AnimalDef {
  return ANIMAL_CATALOG.find((a) => a.id === id) ?? ANIMAL_CATALOG[0];
}

export function getWorldById(id: WorldThemeId): WorldThemeDef {
  return WORLD_THEMES.find((w) => w.id === id) ?? WORLD_THEMES[0];
}

export function saveProgress(progress: PlayerProgress): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(progress));
  } catch {
    // Ignore storage quota errors
  }
}

export function getSkinById(id: RhinoSkinId): RhinoSkinDef {
  return RHINO_SKINS.find((s) => s.id === id) ?? RHINO_SKINS[0];
}

export function getEffectiveStampedeDuration(progress: PlayerProgress): number {
  return 5 + progress.upgrades.stampede * 1.0;
}

export function getEffectiveMagnetDuration(progress: PlayerProgress): number {
  return 8 + progress.upgrades.magnet * 2.0;
}

export function getEffectiveFruitFuryGain(progress: PlayerProgress): number {
  return 20 + progress.upgrades.fury * 4;
}

export interface ArcadeStageDef {
  stageNumber: number;
  worldId: WorldThemeId;
  goalMeters: number;
  rewardFruits: number;
}

export const ARCADE_STAGES: ArcadeStageDef[] = [
  {stageNumber: 1, worldId: 'savanna', goalMeters: 800, rewardFruits: 20},
  {stageNumber: 2, worldId: 'snow', goalMeters: 950, rewardFruits: 25},
  {stageNumber: 3, worldId: 'jungle', goalMeters: 1100, rewardFruits: 30},
  {stageNumber: 4, worldId: 'volcano', goalMeters: 1250, rewardFruits: 35},
  {stageNumber: 5, worldId: 'neon', goalMeters: 1400, rewardFruits: 100},
];

const ARCADE_BEST_KEY = 'rhino_stampede_best_arcade_stage_v1';

export function loadBestArcadeStage(): number {
  try {
    return Math.max(0, Math.min(5, parseInt(localStorage.getItem(ARCADE_BEST_KEY) || '0', 10) || 0));
  } catch {
    return 0;
  }
}

export function saveBestArcadeStage(clearedStageCount: number): number {
  const best = Math.max(loadBestArcadeStage(), Math.min(5, clearedStageCount));
  try {
    localStorage.setItem(ARCADE_BEST_KEY, String(best));
  } catch {
    // Ignore storage errors
  }
  return best;
}

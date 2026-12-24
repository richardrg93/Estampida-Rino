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

export interface PlayerProgress {
  fruits: number;
  ownedSkins: RhinoSkinId[];
  equippedSkin: RhinoSkinId;
  upgrades: Record<UpgradeKey, number>;
}

const STORAGE_KEY = 'rhino_stampede_progress_v1';

const DEFAULT_PROGRESS: PlayerProgress = {
  fruits: 0,
  ownedSkins: ['classic', 'spider'],
  equippedSkin: 'classic',
  upgrades: {
    stampede: 0,
    magnet: 0,
    fury: 0,
  },
};

export function loadProgress(): PlayerProgress {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return {...DEFAULT_PROGRESS, ownedSkins: [...DEFAULT_PROGRESS.ownedSkins], upgrades: {...DEFAULT_PROGRESS.upgrades}};
    const parsed = JSON.parse(raw) as Partial<PlayerProgress>;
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
    const clampLvl = (v: unknown) =>
      Math.max(0, Math.min(4, Number.isFinite(Number(v)) ? Math.floor(Number(v)) : 0));
    return {
      fruits: Math.max(0, Math.floor(Number(parsed.fruits) || 0)),
      ownedSkins: Array.from(ownedSet),
      equippedSkin: equipped,
      upgrades: {
        stampede: clampLvl(parsed.upgrades?.stampede),
        magnet: clampLvl(parsed.upgrades?.magnet),
        fury: clampLvl(parsed.upgrades?.fury),
      },
    };
  } catch {
    return {...DEFAULT_PROGRESS, ownedSkins: [...DEFAULT_PROGRESS.ownedSkins], upgrades: {...DEFAULT_PROGRESS.upgrades}};
  }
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

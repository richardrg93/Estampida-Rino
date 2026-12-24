/** Persistent Missions, Daily Reward Chest, and Daily Challenge Track helper. */
import {WORLD_THEMES, type WorldThemeDef} from './shop';

export type MissionMetric =
  | 'explorers'
  | 'smash'
  | 'distance'
  | 'stampede'
  | 'fruits'
  | 'jeeps';

export interface ActiveMission {
  id: string;
  metric: MissionMetric;
  title: string;
  target: number;
  progress: number;
  reward: number;
}

export interface DailyChestState {
  lastClaimDate: string; // YYYY-MM-DD
  streak: number; // 1..7
}

const MISSIONS_KEY = 'rhino_stampede_missions_v1';
const DAILY_KEY = 'rhino_stampede_daily_v1';

const DAILY_REWARDS = [10, 15, 20, 25, 30, 40, 50] as const;

const MISSION_TEMPLATES: ReadonlyArray<{
  metric: MissionMetric;
  targets: readonly number[];
  rewards: readonly number[];
  label: (t: number) => string;
}> = [
  {
    metric: 'explorers',
    targets: [3, 6, 10, 15],
    rewards: [15, 25, 35, 50],
    label: (t) => `Haz volar ${t} exploradores`,
  },
  {
    metric: 'smash',
    targets: [15, 30, 50, 80],
    rewards: [15, 25, 40, 55],
    label: (t) => `Destroza ${t} estructuras`,
  },
  {
    metric: 'distance',
    targets: [500, 1000, 1800, 3000],
    rewards: [15, 25, 40, 60],
    label: (t) => `Corre ${t} m acumulados`,
  },
  {
    metric: 'stampede',
    targets: [1, 2, 4, 6],
    rewards: [15, 25, 40, 55],
    label: (t) => `Activa Estampida ${t} ${t === 1 ? 'vez' : 'veces'}`,
  },
  {
    metric: 'fruits',
    targets: [8, 16, 28, 45],
    rewards: [15, 25, 35, 50],
    label: (t) => `Junta ${t} frutas`,
  },
  {
    metric: 'jeeps',
    targets: [1, 2, 3, 5],
    rewards: [25, 40, 55, 75],
    label: (t) => `Destroza ${t} ${t === 1 ? 'Jeep' : 'Jeeps'} en Estampida`,
  },
];

export function getTodayDateStr(): string {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function getYesterdayDateStr(): string {
  const d = new Date();
  d.setDate(d.getDate() - 1);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

/** Deterministic daily challenge track shared by all players on today's date! */
export function getDailyChallengeInfo(): {
  dateStr: string;
  seed: number;
  world: WorldThemeDef;
} {
  const d = new Date();
  const y = d.getFullYear();
  const m = d.getMonth() + 1;
  const day = d.getDate();
  const seed = y * 10000 + m * 100 + day; // e.g. 20261224
  const dayOfYear = Math.floor(
    (Date.UTC(y, m - 1, day) - Date.UTC(y, 0, 0)) / 86400000,
  );
  const world = WORLD_THEMES[dayOfYear % WORLD_THEMES.length];
  return {
    dateStr: getTodayDateStr(),
    seed,
    world,
  };
}

export function loadDailyChest(): DailyChestState {
  try {
    const raw = localStorage.getItem(DAILY_KEY);
    if (!raw) return {lastClaimDate: '', streak: 0};
    const parsed = JSON.parse(raw) as Partial<DailyChestState>;
    return {
      lastClaimDate: String(parsed.lastClaimDate || ''),
      streak: Math.max(0, Math.min(7, Math.floor(Number(parsed.streak) || 0))),
    };
  } catch {
    return {lastClaimDate: '', streak: 0};
  }
}

export function canClaimDailyChest(state: DailyChestState): boolean {
  return state.lastClaimDate !== getTodayDateStr();
}

export function getNextDailyRewardAmount(state: DailyChestState): {
  nextStreak: number;
  reward: number;
} {
  const yesterday = getYesterdayDateStr();
  const nextStreak =
    state.lastClaimDate === yesterday ? ((state.streak % 7) + 1) : 1;
  return {
    nextStreak,
    reward: DAILY_REWARDS[nextStreak - 1] ?? 10,
  };
}

export function claimDailyChest(): {
  state: DailyChestState;
  reward: number;
  claimed: boolean;
} {
  const cur = loadDailyChest();
  const today = getTodayDateStr();
  if (cur.lastClaimDate === today) {
    return {state: cur, reward: 0, claimed: false};
  }
  const {nextStreak, reward} = getNextDailyRewardAmount(cur);
  const next: DailyChestState = {lastClaimDate: today, streak: nextStreak};
  try {
    localStorage.setItem(DAILY_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage errors
  }
  return {state: next, reward, claimed: true};
}

function makeMission(excludeMetrics: Set<MissionMetric>, tier = 0): ActiveMission {
  const pool = MISSION_TEMPLATES.filter((t) => !excludeMetrics.has(t.metric));
  const tpl = pool[Math.floor(Math.random() * pool.length)] ?? MISSION_TEMPLATES[0];
  const idx = Math.max(0, Math.min(tpl.targets.length - 1, tier));
  const target = tpl.targets[idx];
  return {
    id: `m_${tpl.metric}_${Date.now()}_${Math.floor(Math.random() * 999)}`,
    metric: tpl.metric,
    title: tpl.label(target),
    target,
    progress: 0,
    reward: tpl.rewards[idx],
  };
}

export function loadMissions(): ActiveMission[] {
  try {
    const raw = localStorage.getItem(MISSIONS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length === 3) {
        return parsed as ActiveMission[];
      }
    }
  } catch {
    // Fall through to seed 3 fresh missions
  }
  const initial: ActiveMission[] = [];
  const used = new Set<MissionMetric>();
  // Start with 3 fun beginner missions (explorers, smash, distance)
  for (let i = 0; i < 3; i++) {
    const m = makeMission(used, 0);
    used.add(m.metric);
    initial.push(m);
  }
  saveMissions(initial);
  return initial;
}

export function saveMissions(list: ActiveMission[]): void {
  try {
    localStorage.setItem(MISSIONS_KEY, JSON.stringify(list));
  } catch {
    // Ignore storage errors
  }
}

/**
 * Increments active missions matching `metric`, automatically replaces completed ones,
 * and returns any completed missions + total fruit reward earned!
 */
export function advanceMissions(
  current: ActiveMission[],
  metric: MissionMetric,
  delta: number,
): {
  next: ActiveMission[];
  completed: ActiveMission[];
  totalReward: number;
} {
  if (delta <= 0) return {next: current, completed: [], totalReward: 0};
  const completed: ActiveMission[] = [];
  let totalReward = 0;
  let changed = false;

  const updated = current.map((m) => {
    if (m.metric !== metric) return m;
    changed = true;
    const nextProg = Math.min(m.target, m.progress + delta);
    return {...m, progress: nextProg};
  });

  if (!changed) return {next: current, completed: [], totalReward: 0};

  const usedMetrics = new Set<MissionMetric>();
  for (const m of updated) {
    if (m.progress < m.target) usedMetrics.add(m.metric);
  }

  const finalList = updated.map((m) => {
    if (m.progress >= m.target) {
      completed.push(m);
      totalReward += m.reward;
      const tier = Math.min(3, Math.floor(Math.random() * 3));
      const replacement = makeMission(usedMetrics, tier);
      usedMetrics.add(replacement.metric);
      return replacement;
    }
    return m;
  });

  saveMissions(finalList);
  return {next: finalList, completed, totalReward};
}

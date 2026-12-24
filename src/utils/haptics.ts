/** Lightweight mobile haptic feedback wrapper (uses Android WebView vibration). */
const STORAGE_KEY = 'rhino_stampede_haptics';

let enabled = (() => {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    return saved === null ? true : saved === '1';
  } catch {
    return true;
  }
})();

function vibrate(pattern: number | number[]): void {
  if (!enabled) return;
  try {
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      navigator.vibrate(pattern);
    }
  } catch {
    // Ignore unsupported vibration environments
  }
}

export const haptics = {
  isEnabled(): boolean {
    return enabled;
  },
  setEnabled(next: boolean): void {
    enabled = next;
    try {
      localStorage.setItem(STORAGE_KEY, next ? '1' : '0');
    } catch {
      // Ignore storage errors
    }
    if (next) vibrate(15);
  },
  tap(): void {
    vibrate(10);
  },
  smash(heavy = false): void {
    vibrate(heavy ? 32 : 18);
  },
  pickup(): void {
    vibrate([14, 24, 18]);
  },
  stampede(): void {
    vibrate([45, 28, 65]);
  },
  hurt(): void {
    vibrate([85, 35, 85]);
  },
};

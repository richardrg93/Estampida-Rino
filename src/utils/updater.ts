/** In-app GitHub Releases APK update checker & Android native installer bridge. */

const GITHUB_RELEASES_API =
  'https://api.github.com/repos/richardrg93/Estampida-Rino/releases/latest';

interface NativeRhinoUpdater {
  getVersionCode(): number;
  getVersionName(): string;
  downloadAndInstall(apkUrl: string): void;
}

interface UpdaterWindow extends Window {
  RhinoUpdater?: NativeRhinoUpdater;
}

export interface UpdateCheckResult {
  hasUpdate: boolean;
  currentVersion: string;
  currentCode: number;
  latestVersion: string;
  latestCode: number;
  apkUrl: string | null;
  releaseUrl: string;
}

export interface UpdateDownloadStatus {
  status: 'idle' | 'downloading' | 'installing' | 'permission' | 'error';
  progress: number;
  message: string;
}

function getNativeBridge(): NativeRhinoUpdater | null {
  if (typeof window === 'undefined') return null;
  return (window as UpdaterWindow).RhinoUpdater ?? null;
}

export function getInstalledVersion(): {code: number; name: string; isNative: boolean} {
  const bridge = getNativeBridge();
  if (bridge) {
    try {
      return {
        code: Number(bridge.getVersionCode()) || 1,
        name: String(bridge.getVersionName() || '1.0.0'),
        isNative: true,
      };
    } catch {
      // Fallback below
    }
  }
  return {code: 1, name: '1.0.0', isNative: false};
}

/** Extracts trailing numeric build/version code from tags like "v1.0.14" or "v14". */
function parseVersionCodeFromTag(tag: string): number {
  const clean = tag.trim().replace(/^v/i, '');
  const parts = clean.split('.');
  const last = parseInt(parts[parts.length - 1] || '0', 10);
  return Number.isFinite(last) ? last : 0;
}

export async function checkForAppUpdate(): Promise<UpdateCheckResult> {
  const installed = getInstalledVersion();
  const resp = await fetch(GITHUB_RELEASES_API, {
    headers: {Accept: 'application/vnd.github+json'},
    cache: 'no-store',
  });
  if (!resp.ok) {
    throw new Error(`HTTP ${resp.status}`);
  }
  const data = (await resp.json()) as {
    tag_name?: string;
    html_url?: string;
    assets?: Array<{name?: string; browser_download_url?: string}>;
  };
  const tag = String(data.tag_name || '').trim();
  const latestCode = parseVersionCodeFromTag(tag);
  const latestVersion = tag.replace(/^v/i, '') || installed.name;
  const apkAsset = (data.assets || []).find((a) =>
    String(a.name || '').toLowerCase().endsWith('.apk'),
  );
  const apkUrl = apkAsset?.browser_download_url ?? null;
  const hasUpdate = Boolean(apkUrl && latestCode > installed.code);

  return {
    hasUpdate,
    currentVersion: installed.name,
    currentCode: installed.code,
    latestVersion,
    latestCode,
    apkUrl,
    releaseUrl:
      data.html_url ||
      'https://github.com/richardrg93/Estampida-Rino/releases/latest',
  };
}

export function startApkUpdate(apkUrl: string): void {
  const bridge = getNativeBridge();
  if (bridge) {
    bridge.downloadAndInstall(apkUrl);
  } else {
    window.open(apkUrl, '_blank', 'noopener,noreferrer');
  }
}

export function subscribeUpdateStatus(
  handler: (detail: UpdateDownloadStatus) => void,
): () => void {
  const listener = (ev: Event) => {
    const custom = ev as CustomEvent<UpdateDownloadStatus>;
    if (custom.detail) {
      handler(custom.detail);
    }
  };
  window.addEventListener('rhino-update-status', listener);
  return () => window.removeEventListener('rhino-update-status', listener);
}

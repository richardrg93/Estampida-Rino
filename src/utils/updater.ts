/** In-app GitHub Releases OTA web auto-updater & Android APK fallback installer. */

const GITHUB_RELEASES_API =
  'https://api.github.com/repos/richardrg93/Estampida-Rino/releases/latest';

interface NativeRhinoUpdater {
  getVersionCode(): number;
  getVersionName(): string;
  supportsWebOta?(): boolean;
  applyWebUpdate?(zipUrl: string, targetVersionCode: number, targetVersionName: string): void;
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
  webBundleUrl: string | null;
  apkUrl: string | null;
  canAutoOta: boolean;
  releaseUrl: string;
}

export interface UpdateDownloadStatus {
  status: 'idle' | 'downloading' | 'reloading' | 'installing' | 'permission' | 'error';
  progress: number;
  message: string;
}

function getNativeBridge(): NativeRhinoUpdater | null {
  if (typeof window === 'undefined') return null;
  return (window as UpdaterWindow).RhinoUpdater ?? null;
}

export function supportsWebOta(): boolean {
  const bridge = getNativeBridge();
  if (!bridge || typeof bridge.supportsWebOta !== 'function') return false;
  try {
    return Boolean(bridge.supportsWebOta()) && typeof bridge.applyWebUpdate === 'function';
  } catch {
    return false;
  }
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
  const assets = data.assets || [];
  const webAsset = assets.find(
    (a) => String(a.name || '').toLowerCase() === 'web-bundle.zip',
  );
  const apkAsset = assets.find((a) =>
    String(a.name || '').toLowerCase().endsWith('.apk'),
  );
  const webBundleUrl = webAsset?.browser_download_url ?? null;
  const apkUrl = apkAsset?.browser_download_url ?? null;
  const canAutoOta = Boolean(webBundleUrl && supportsWebOta());
  const hasUpdate = Boolean((webBundleUrl || apkUrl) && latestCode > installed.code);

  return {
    hasUpdate,
    currentVersion: installed.name,
    currentCode: installed.code,
    latestVersion,
    latestCode,
    webBundleUrl,
    apkUrl,
    canAutoOta,
    releaseUrl:
      data.html_url ||
      'https://github.com/richardrg93/Estampida-Rino/releases/latest',
  };
}

export function startUpdate(info: UpdateCheckResult): void {
  const bridge = getNativeBridge();
  if (info.canAutoOta && info.webBundleUrl && bridge?.applyWebUpdate) {
    bridge.applyWebUpdate(info.webBundleUrl, info.latestCode, info.latestVersion);
    return;
  }
  if (info.apkUrl) {
    if (bridge) {
      bridge.downloadAndInstall(info.apkUrl);
    } else {
      window.open(info.apkUrl, '_blank', 'noopener,noreferrer');
    }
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

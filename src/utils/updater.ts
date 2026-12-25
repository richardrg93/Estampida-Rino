/** In-app GitHub Releases OTA web auto-updater & Android APK fallback installer. */

const REPO_SLUG = 'richardrg93/Estampida-Rino';
const JSDELIVR_VERSIONS_API = `https://data.jsdelivr.com/v1/packages/gh/${REPO_SLUG}`;
const GITHUB_RELEASES_API = `https://api.github.com/repos/${REPO_SLUG}/releases/latest`;

interface NativeRhinoUpdater {
  getVersionCode(): number;
  getVersionName(): string;
  supportsWebOta?(): boolean;
  resolveLatestTag?(): string;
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

function buildResultFromTag(
  tag: string,
  installed: {code: number; name: string; isNative: boolean},
  overrideWebUrl?: string | null,
  overrideApkUrl?: string | null,
  overrideReleaseUrl?: string | null,
): UpdateCheckResult {
  const cleanTag = tag.trim().startsWith('v') ? tag.trim() : `v${tag.trim()}`;
  const latestVersion = cleanTag.replace(/^v/i, '') || installed.name;
  const latestCode = parseVersionCodeFromTag(cleanTag);
  const webBundleUrl =
    overrideWebUrl ??
    `https://github.com/${REPO_SLUG}/releases/download/${cleanTag}/web-bundle.zip`;
  const apkUrl =
    overrideApkUrl ??
    `https://github.com/${REPO_SLUG}/releases/download/${cleanTag}/Estampida-Rino-${cleanTag}.apk`;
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
      overrideReleaseUrl ||
      `https://github.com/${REPO_SLUG}/releases/tag/${cleanTag}`,
  };
}

export async function checkForAppUpdate(): Promise<UpdateCheckResult> {
  const installed = getInstalledVersion();
  // On iPhone / Web PWA (non-Android native), GitHub Pages always serves the latest build automatically — never prompt to download an Android .apk!
  if (!installed.isNative) {
    return {
      hasUpdate: false,
      currentVersion: 'Web',
      currentCode: 9999,
      latestVersion: 'Web',
      latestCode: 9999,
      webBundleUrl: null,
      apkUrl: null,
      canAutoOta: false,
      releaseUrl: `https://github.com/${REPO_SLUG}/releases/latest`,
    };
  }
  const bridge = getNativeBridge();

  // Tier 1: Native Android direct HTTP 302 redirect on github.com/releases/latest (ZERO rate limits, ZERO cache lag!)
  if (bridge && typeof bridge.resolveLatestTag === 'function') {
    try {
      const nativeTag = String(bridge.resolveLatestTag() || '').trim();
      if (nativeTag && parseVersionCodeFromTag(nativeTag) > 0) {
        return buildResultFromTag(nativeTag, installed);
      }
    } catch {
      // Fall through to Tier 2
    }
  }

  // Tier 2: Global jsDelivr CDN tags endpoint (UNLIMITED rate limit + full CORS — never hits GitHub's 60/hr CGNAT limit!)
  try {
    const resp = await fetch(JSDELIVR_VERSIONS_API, {cache: 'no-store'});
    if (resp.ok) {
      const data = (await resp.json()) as {
        versions?: Array<{version?: string}>;
      };
      const best = (data.versions || [])
        .map((v) => String(v.version || '').trim())
        .filter((v) => parseVersionCodeFromTag(v) > 0)
        .sort((a, b) => parseVersionCodeFromTag(b) - parseVersionCodeFromTag(a))[0];
      if (best) {
        return buildResultFromTag(best, installed);
      }
    }
  } catch {
    // Fall through to Tier 3
  }

  // Tier 3: Plain GitHub Releases API fallback (no custom headers to avoid CORS preflight)
  const resp = await fetch(GITHUB_RELEASES_API, {cache: 'no-store'});
  if (!resp.ok) {
    throw new Error(`Servidor ocupado (HTTP ${resp.status})`);
  }
  const data = (await resp.json()) as {
    tag_name?: string;
    html_url?: string;
    assets?: Array<{name?: string; browser_download_url?: string}>;
  };
  const tag = String(data.tag_name || '').trim();
  const assets = data.assets || [];
  const webAsset = assets.find(
    (a) => String(a.name || '').toLowerCase() === 'web-bundle.zip',
  );
  const apkAsset = assets.find((a) =>
    String(a.name || '').toLowerCase().endsWith('.apk'),
  );
  return buildResultFromTag(
    tag,
    installed,
    webAsset?.browser_download_url ?? null,
    apkAsset?.browser_download_url ?? null,
    data.html_url ?? null,
  );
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

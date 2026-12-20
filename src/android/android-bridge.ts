/**
 * Typed frontend bridge to native MrtcadeAndroidPlugin (Capacitor Android APK).
 */

export interface AndroidEmulatorInfo {
  id: string;
  name: string;
  systemIds: string;
  packageName: string;
  installed: boolean;
  versionName: string;
  storeUrl: string;
}

export interface AndroidDeviceInfo {
  apiLevel: number;
  batteryPct: number;
  charging: boolean;
  networkType: 'wifi' | 'cellular' | 'unknown';
  versionName: string;
  versionCode: number;
}

function getPlugin(): any | null {
  const cap = (window as any)?.Capacitor;
  if (!cap?.isNativePlatform?.()) return null;
  return cap.Plugins?.MrtcadeAndroid || null;
}

export function isAndroidApk(): boolean {
  return Boolean(getPlugin());
}

export async function detectAndroidEmulators(): Promise<AndroidEmulatorInfo[]> {
  const p = getPlugin();
  if (!p) return [];
  try {
    const res = await p.detectEmulators();
    return Array.isArray(res?.emulators) ? res.emulators : [];
  } catch {
    return [];
  }
}

export async function pickAndroidRomFolder(systemId: string): Promise<{ ok: boolean; treeUri?: string; displayName?: string }> {
  const p = getPlugin();
  if (!p) return { ok: false };
  try {
    return await p.pickRomFolder({ systemId });
  } catch {
    return { ok: false };
  }
}

export async function scanAndroidRomFolder(
  treeUri: string,
  systemId: string,
  extensions: string
): Promise<Array<{ id: string; title: string; system: string; path: string; size: number; coverPath: string }>> {
  const p = getPlugin();
  if (!p) return [];
  try {
    const res = await p.scanRomFolder({ treeUri, systemId, extensions });
    return Array.isArray(res?.games) ? res.games : [];
  } catch {
    return [];
  }
}

export async function launchAndroidEmulator(opts: {
  packageName: string;
  romUri: string;
  systemId: string;
  corePath?: string;
  gameId?: string;
}): Promise<{ ok: boolean; error?: string }> {
  const p = getPlugin();
  if (!p) return { ok: false, error: 'Android plugin unavailable' };
  try {
    return await p.launchEmulator(opts);
  } catch (e: any) {
    return { ok: false, error: e?.message || 'Launch failed' };
  }
}

export async function applyAndroidScreenPrefs(opts: {
  orientationMode: 'auto-landscape' | 'landscape' | 'sensor';
  keepScreenOn: boolean;
  immersiveBars: boolean;
}): Promise<void> {
  const p = getPlugin();
  if (!p) return;
  try {
    await p.setScreenPreferences(opts);
  } catch {}
}

export async function getAndroidDeviceInfo(): Promise<AndroidDeviceInfo | null> {
  const p = getPlugin();
  if (!p) return null;
  try {
    return await p.getDeviceInfo();
  } catch {
    return null;
  }
}

export async function downloadAndInstallApk(url: string): Promise<{ ok: boolean; error?: string }> {
  const p = getPlugin();
  if (!p) return { ok: false, error: 'Not running in Android APK' };
  try {
    return await p.downloadAndInstallApk({ url });
  } catch (e: any) {
    return { ok: false, error: e?.message || 'Download failed' };
  }
}

export function onAndroidStationReturn(cb: (ev: { gameId: string; elapsedSec: number }) => void): () => void {
  const p = getPlugin();
  if (!p?.addListener) return () => {};
  const handle = p.addListener('stationReturn', cb);
  return () => {
    try { handle?.remove?.(); } catch {}
  };
}

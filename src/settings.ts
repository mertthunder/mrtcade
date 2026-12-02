import type { NetcodeMode, NetworkPrivacyMode } from './types';

export type WebKeyLayout = 'auto-p1-wasd' | 'auto-p1-arrows' | 'split-shared';
export type NesCoreEngine = 'libretro' | 'jsnes';
export type WebSyncMode = 'remote-play' | 'lockstep-seed';

export interface AppSettings {
  nick: string;
  // Tema & Görüntü
  theme: string; // 'classic' | 'dualshock-gray' | 'metal-tactical' | 'custom-*'
  scanlines: boolean;
  scanlineStrength: number; // 0-100
  smoothing: boolean;
  aspect: '4:3' | 'native' | 'stretch';
  showStats: boolean;
  showPad: boolean;
  // Ses
  volume: number; // 0-100
  muted: boolean;
  audioLatency: 'low' | 'normal' | 'safe';
  // Kontrol
  mouseSteer: boolean;
  pointerLock: boolean;
  padIndex: number; // -1 = tüm kollar
  deadzone: number; // 5-90 (%)
  analogAsDpad: boolean;
  webKeyLayout: WebKeyLayout;
  // Çekirdek & Ağ
  nesCoreEngine: NesCoreEngine;
  webSyncMode: WebSyncMode;
  netcode: NetcodeMode;
  frameDelay: number;
  autoDelay: boolean;
  serverUrl: string; // Self-hosted Ubuntu/Docker Fake-IP & Lobby server URL
  bypassServerDirectP2P: boolean; // Completely skip server & connect direct serverless P2P
  privacyMode: NetworkPrivacyMode;
  publicRoom: boolean;
}

export const DEFAULT_SETTINGS: AppSettings = {
  nick: 'Oyuncu',
  theme: 'classic',
  volume: 70,
  muted: false,
  audioLatency: 'normal',
  scanlines: false,
  scanlineStrength: 40,
  smoothing: false,
  aspect: '4:3',
  showStats: true,
  showPad: false,
  mouseSteer: false,
  pointerLock: false,
  padIndex: -1,
  deadzone: 35,
  analogAsDpad: true,
  webKeyLayout: 'auto-p1-wasd',
  nesCoreEngine: 'libretro',
  webSyncMode: 'remote-play',
  netcode: 'rollback',
  frameDelay: 2,
  autoDelay: false,
  serverUrl: '',
  bypassServerDirectP2P: false,
  privacyMode: 'relay-fake-ip',
  publicRoom: true,
};

export const AUDIO_BUFFER_SIZES: Record<AppSettings['audioLatency'], number> = {
  low: 512,
  normal: 1024,
  safe: 2048,
};

const STORAGE_KEY = 'mrtcade.settings.v1';
export const SHARED_THEME_KEY = 'mrtcade.theme.v1';

export function loadSettings(): AppSettings {
  let merged = { ...DEFAULT_SETTINGS };
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) merged = { ...merged, ...JSON.parse(raw) };
  } catch {}
  try {
    const sharedTheme = localStorage.getItem(SHARED_THEME_KEY);
    if (sharedTheme) merged.theme = sharedTheme;
  } catch {}
  return merged;
}

export function saveSettings(settings: AppSettings): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
    localStorage.setItem(SHARED_THEME_KEY, settings.theme);
  } catch {}
  // Mirror to disk (%LOCALAPPDATA%\mrtcade\prefs.json) when running inside mrtcade.exe
  try {
    const params = new URLSearchParams(window.location.search);
    if (params.get('mode') === 'exe' || params.get('mode') === 'web') {
      fetch('/api/prefs', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(settings),
      }).catch(() => {});
    }
  } catch {}
}

export async function hydrateSettingsFromExeDisk(): Promise<AppSettings | null> {
  try {
    const params = new URLSearchParams(window.location.search);
    if (params.get('mode') !== 'exe' && params.get('mode') !== 'web') return null;
    const res = await fetch('/api/prefs', { cache: 'no-store' });
    if (!res.ok) return null;
    const disk = await res.json();
    if (!disk || typeof disk !== 'object' || Object.keys(disk).length === 0) return null;
    const merged: AppSettings = { ...DEFAULT_SETTINGS, ...disk };
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(merged));
      localStorage.setItem(SHARED_THEME_KEY, merged.theme);
    } catch {}
    return merged;
  } catch {
    return null;
  }
}

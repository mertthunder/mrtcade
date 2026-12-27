import type { NetcodeMode, NetworkPrivacyMode } from './types';
import { AppLang, detectDefaultLang, isAppLang, SHARED_LANG_KEY } from './i18n';

export type WebKeyLayout = 'full-passthrough' | 'auto-p1-wasd' | 'auto-p1-arrows' | 'split-shared';
export type NesCoreEngine = 'libretro' | 'jsnes';
export type WebSyncMode = 'remote-play' | 'lockstep-seed';
export type VideoFilterMode = 'none' | 'crt-curve' | 'phosphor' | 'gb-lcd';
export type BezelMode = 'none' | 'crt-pvm' | 'gba-handheld' | 'arcade-cabinet';
export type RpResolution = '540p' | '720p' | '1080p' | '1440p';
export type WebGlShaderMode = 'none' | 'crt-royale' | 'xbrz' | 'lcd-grid' | 'sharp-bilinear';
export type RpTransport = 'direct-fast' | 'webrtc-h264';
export type ControllerVisualType = 'auto' | 'dualsense' | 'dualshock4' | 'xbox' | 'switch' | 'arcade';
export type BpConsoleLayout = 'ps5' | 'ps3-xmb' | 'ps4-orbis' | 'xbox-dash';
export type UiSfxPack = 'console-glass' | 'tactile-mech' | 'soft-wood' | 'minimal';
export type PcCoreNetplayMode = 'host-stream' | 'virtual-lan' | 'experimental-input-sync';
export type XboxLanMode = 'nat' | 'udp-vlan';

export interface SavedLibraryKey {
  key: string;        // e.g. 'mert-pack'
  serverUrl: string;  // '' means default mrtcade.online, else e.g. 'https://arcade.example.com'
  name?: string;      // resolved display title from server
  author?: string;
  description?: string;
  accent?: string;
  addedAt: number;
}

export interface PairedRemoteHost {
  hostDeviceId: string;
  hostName: string;
  pairToken: string;
  pairedAt: number;
}

export interface PairedRemoteClient {
  clientId: string;
  name: string;
  pairToken: string;
  pairedAt: number;
}

export interface KeyRemapRule {
  from: string; // Physical KeyboardEvent.code pressed locally
  to: string;   // Target KeyboardEvent.code sent to the Flash/HTML5 game
}

export interface AppHotkeys {
  reset: string;
  fullscreen: string;
  capture: string;
  mouseAuth: string;
  quickSave: string;
  quickLoad: string;
  screenshot: string;
  chat: string;
  speedrunToggle: string;
  speedrunStartSplit: string;
  speedrunReset: string;
}

export const DEFAULT_HOTKEYS: AppHotkeys = {
  reset: '',
  fullscreen: 'F11',
  capture: 'F8',
  mouseAuth: 'F9',
  quickSave: 'F5',
  quickLoad: 'F7',
  screenshot: 'F12',
  chat: 'KeyT',
  speedrunToggle: 'F8',
  speedrunStartSplit: 'F6',
  speedrunReset: 'F4',
};

export interface AppSettings {
  nick: string;
  avatarId: string;
  profilePhoto: string;
  profilePhotoCrop?: { x: number; y: number; zoom: number };
  profileConfigured: boolean;
  lang: AppLang;
  autoUpdate: boolean;
  // Tema & Görüntü
  theme: string; // 'classic' | 'dualshock-gray' | 'metal-tactical' | 'custom-*'
  scanlines: boolean;
  scanlineStrength: number; // 0-100
  videoFilter: VideoFilterMode;
  bezel: BezelMode;
  brightness: number; // 50-150
  contrast: number; // 50-150
  saturation: number; // 0-200
  cinemaFocus: boolean;
  bpBootAnim: boolean;
  bpBootStyle: string; // 'neon-core' | 'crt-retro' | 'monolith' | 'arcade-coin' | 'cyber-grid' | 'fast' | 'custom:<id>'
  bpLayout: BpConsoleLayout;
  bpBgVideo: boolean;
  bpBgMediaMode: 'trailer' | 'trailer-theme' | 'theme-only';
  bpAutoFetchMedia: boolean;
  bpBgVideoSound: boolean;
  bpBgVideoVolume: number; // 0-100
  bpBgVideoBlur: number; // 2-20 (px)
  bpUiSfx: boolean;
  uiSfxPack: UiSfxPack;
  bpAlwaysStart: boolean;
  bpAutoGamepad: boolean;
  bpOverscan: number; // 0-8 (%)
  touchOpacity: number; // 20-100 (%)
  touchHaptics: boolean;
  smoothing: boolean;
  aspect: '4:3' | 'native' | 'stretch';
  showStats: boolean;
  showPad: boolean;
  speedrunTimer: boolean;
  normalHoverPreview: boolean;
  raEnabled: boolean;
  raUsername: string;
  raApiKey: string;
  raHardcore: boolean;
  // Android APK-specific settings
  mobileTwoTapLaunch: boolean;
  touchPadMode: 'auto' | 'always' | 'hidden';
  touchPadScale: number;
  touchPadLayout: 'classic' | 'analog' | 'compact';
  touchSwapAB: boolean;
  androidOrientation: 'auto-landscape' | 'landscape' | 'sensor';
  androidImmersive: boolean;
  androidKeepAwake: boolean;
  androidWifiOnlyDownloads: boolean;
  androidLowPowerBp: boolean;
  apkUpdateChannel: 'stable' | 'beta';
  androidFloatingMenuPill: boolean;
  androidBackOpensQuickMenu: boolean;
  androidGestureQuickMenu: 'none' | 'top-swipe' | 'three-finger-tap';
  quickMenuPadCombo: 'l1-r1-start' | 'select-start' | 'l3-r3' | 'guide';
  flashTouchMode: 'auto' | 'arrows-zx' | 'wasd-space' | 'mouse-only';
  touchMouseMode: 'direct' | 'trackpad';
  // Controller Visualizer
  controllerVisual: ControllerVisualType;
  // Remote Play & WebRTC Stream Quality
  rpResolution: RpResolution;
  rpFps: 30 | 60 | 120;
  rpBitrateMbps: number;
  rpTransport: RpTransport;
  rpJpegQuality: number;
  rpAudioEnabled: boolean;
  rpAudioVolume: number;
  rpDirectP2POnly: boolean;
  // Ses
  volume: number; // 0-100
  muted: boolean;
  audioLatency: 'low' | 'normal' | 'safe';
  audioOutputId: string; // '' = system default speaker/headphones
  // Kontrol
  mouseSteer: boolean;
  pointerLock: boolean;
  padIndex: number; // -1 = tüm kollar
  deadzone: number; // 5-90 (%)
  analogAsDpad: boolean;
  rumble: boolean;
  webKeyLayout: WebKeyLayout;
  webKeyRemaps: KeyRemapRule[];
  hotkeys: AppHotkeys;
  consoleKeyMap?: Record<string, number>;
  padMap?: Record<number, number>;
  // Çekirdek & Ağ
  nesCoreEngine: NesCoreEngine;
  webSyncMode: WebSyncMode;
  netcode: NetcodeMode;
  frameDelay: number;
  autoDelay: boolean;
  serverUrl: string; // Self-hosted Ubuntu/Docker Relay & Lobby server URL
  bypassServerDirectP2P: boolean; // Completely skip server & connect direct serverless P2P
  privacyMode: NetworkPrivacyMode;
  roomConnChoice: 'ask' | 'direct-p2p' | 'relay';
  publicRoom: boolean;
  allowSpectators: boolean;
  allowAutoSendRom: boolean;
  libraryKeys: SavedLibraryKey[];
  // Remote Play (Persistent PC <-> Tablet Pairing)
  remotePlayHostEnabled: boolean;
  pairedRemoteHosts: PairedRemoteHost[];
  pairedRemoteClients: PairedRemoteClient[];
  // PC-Only Cores (PS2 / Xbox) Netplay Mode, DNS & Opt-In Experimental Cores
  pcCoreNetplayMode: PcCoreNetplayMode;
  experimentalCoresEnabled: boolean;
  ps2DnsPreset: string;
  ps2DnsPrimary: string;
  ps2DnsSecondary: string;
  xboxDnsPreset: string;
  xboxDnsPrimary: string;
  xboxDnsSecondary: string;
  xboxLanMode: XboxLanMode;
  // v3.4.0 Google Drive Cloud Saves, Shaders, PS1 Native & Big Picture Hub
  gdriveEnabled: boolean;
  gdriveClientId: string;
  gdriveEncrypt: boolean;
  gdriveAutoSync: boolean;
  gdriveEmail: string;
  accountCloudSaves: boolean;
  ps1NativeSwanStation: boolean;
  ps1SwanStationUpscale: 1 | 2 | 4;
  rollingClipEnabled: boolean;
  webglShader: WebGlShaderMode;
  bpDynamicAccent: boolean;
  rewindEnabled: boolean;
  runAheadFrames: 0 | 1 | 2;
}

export const DEFAULT_SETTINGS: AppSettings = {
  nick: '',
  avatarId: 'arcade',
  profilePhoto: '',
  profileConfigured: false,
  lang: detectDefaultLang(),
  autoUpdate: true,
  theme: 'classic',
  volume: 70,
  muted: false,
  audioLatency: 'normal',
  audioOutputId: '',
  scanlines: false,
  scanlineStrength: 40,
  videoFilter: 'none',
  bezel: 'none',
  brightness: 100,
  contrast: 100,
  saturation: 100,
  cinemaFocus: false,
  bpBootAnim: true,
  bpBootStyle: 'neon-core',
  bpLayout: 'ps5',
  bpBgVideo: true,
  bpBgMediaMode: 'trailer',
  bpAutoFetchMedia: true,
  bpBgVideoSound: true,
  bpBgVideoVolume: 30,
  bpBgVideoBlur: 8,
  bpUiSfx: true,
  uiSfxPack: 'console-glass',
  bpAlwaysStart: false,
  bpAutoGamepad: false,
  bpOverscan: 0,
  touchOpacity: 72,
  touchHaptics: true,
  smoothing: false,
  aspect: '4:3',
  showStats: true,
  showPad: false,
  speedrunTimer: false,
  normalHoverPreview: true,
  raEnabled: false,
  raUsername: '',
  raApiKey: '',
  raHardcore: false,
  mobileTwoTapLaunch: true,
  touchPadMode: 'auto',
  touchPadScale: 100,
  touchPadLayout: 'classic',
  touchSwapAB: false,
  androidOrientation: 'auto-landscape',
  androidImmersive: true,
  androidKeepAwake: true,
  androidWifiOnlyDownloads: false,
  androidLowPowerBp: false,
  apkUpdateChannel: 'stable',
  androidFloatingMenuPill: true,
  androidBackOpensQuickMenu: true,
  androidGestureQuickMenu: 'top-swipe',
  quickMenuPadCombo: 'l1-r1-start',
  flashTouchMode: 'auto',
  touchMouseMode: 'direct',
  controllerVisual: 'auto',
  rpResolution: '720p',
  rpFps: 60,
  rpBitrateMbps: 6,
  rpTransport: 'direct-fast',
  rpJpegQuality: 72,
  rpAudioEnabled: true,
  rpAudioVolume: 100,
  rpDirectP2POnly: false,
  mouseSteer: false,
  pointerLock: false,
  padIndex: -1,
  deadzone: 35,
  analogAsDpad: true,
  rumble: true,
  webKeyLayout: 'full-passthrough',
  webKeyRemaps: [],
  hotkeys: { ...DEFAULT_HOTKEYS },
  nesCoreEngine: 'jsnes',
  webSyncMode: 'remote-play',
  netcode: 'rollback',
  frameDelay: 2,
  autoDelay: false,
  serverUrl: '',
  bypassServerDirectP2P: false,
  privacyMode: 'direct-p2p',
  roomConnChoice: 'ask',
  publicRoom: true,
  allowSpectators: true,
  allowAutoSendRom: true,
  libraryKeys: [],
  remotePlayHostEnabled: true,
  pairedRemoteHosts: [],
  pairedRemoteClients: [],
  pcCoreNetplayMode: 'host-stream',
  experimentalCoresEnabled: false,
  ps2DnsPreset: 'off',
  ps2DnsPrimary: '',
  ps2DnsSecondary: '',
  xboxDnsPreset: 'off',
  xboxDnsPrimary: '',
  xboxDnsSecondary: '',
  xboxLanMode: 'nat',
  gdriveEnabled: false,
  gdriveClientId: '',
  gdriveEncrypt: false,
  gdriveAutoSync: true,
  gdriveEmail: '',
  accountCloudSaves: true,
  ps1NativeSwanStation: true,
  ps1SwanStationUpscale: 2,
  rollingClipEnabled: true,
  webglShader: 'none',
  bpDynamicAccent: true,
  rewindEnabled: true,
  runAheadFrames: 0,
};

export const AUDIO_BUFFER_SIZES: Record<AppSettings['audioLatency'], number> = {
  low: 512,
  normal: 1024,
  safe: 2048,
};

const STORAGE_KEY = 'mrtcade.settings.v1';
const NES_CORE_MIGRATION_KEY = 'mrtcade.nesJsnesDefault.v1';
export const SHARED_THEME_KEY = 'mrtcade.theme.v1';

function normalizeSettings(raw: Partial<AppSettings>): AppSettings {
  const merged: AppSettings = {
    ...DEFAULT_SETTINGS,
    ...raw,
    hotkeys: { ...DEFAULT_HOTKEYS, ...(raw.hotkeys || {}) },
    webKeyRemaps: Array.isArray(raw.webKeyRemaps)
      ? raw.webKeyRemaps.filter((r) => r && typeof r.from === 'string' && typeof r.to === 'string')
      : [],
    libraryKeys: Array.isArray(raw.libraryKeys)
      ? raw.libraryKeys.filter((k) => k && typeof k.key === 'string' && k.key.trim().length > 0)
      : [],
    pairedRemoteHosts: Array.isArray(raw.pairedRemoteHosts)
      ? raw.pairedRemoteHosts.filter((h) => h && typeof h.hostDeviceId === 'string' && typeof h.pairToken === 'string')
      : [],
    pairedRemoteClients: Array.isArray(raw.pairedRemoteClients)
      ? raw.pairedRemoteClients.filter((c) => c && typeof c.clientId === 'string' && typeof c.pairToken === 'string')
      : [],
  };
  if (!merged.bpBootStyle || merged.bpBootStyle === 'steam-pulse') {
    merged.bpBootStyle = 'neon-core';
  }
  // One-time migration away from legacy buggy libretro NES default to fast, unified JSNES
  try {
    if (!localStorage.getItem(NES_CORE_MIGRATION_KEY)) {
      merged.nesCoreEngine = 'jsnes';
      localStorage.setItem(NES_CORE_MIGRATION_KEY, '1');
    }
  } catch {}
  if (!isAppLang(merged.lang)) {
    merged.lang = detectDefaultLang();
  }
  return merged;
}

export function loadSettings(): AppSettings {
  let rawObj: Partial<AppSettings> = {};
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) rawObj = JSON.parse(raw);
  } catch {}
  const merged = normalizeSettings(rawObj);
  try {
    const sharedTheme = localStorage.getItem(SHARED_THEME_KEY);
    if (sharedTheme) merged.theme = sharedTheme;
    const sharedLang = localStorage.getItem(SHARED_LANG_KEY);
    if (isAppLang(sharedLang)) merged.lang = sharedLang;
  } catch {}
  return merged;
}

export function saveSettings(settings: AppSettings): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
    localStorage.setItem(SHARED_THEME_KEY, settings.theme);
    localStorage.setItem(SHARED_LANG_KEY, settings.lang);
  } catch {}
  // Mirror to native Rust Tauri app config (%APPDATA%\online.mrtcade.desktop\prefs.json)
  try {
    const tauriInv = (window as any).__TAURI_INTERNALS__?.invoke;
    if (typeof tauriInv === 'function') {
      void tauriInv('save_prefs', { json: JSON.stringify(settings) }).catch(() => {});
      return;
    }
  } catch {}
  // Mirror to disk (%LOCALAPPDATA%\mrtcade\prefs.json) when running inside legacy mrtcade.exe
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
  // First check native Rust Tauri desktop storage
  try {
    const tauriInv = (window as any).__TAURI_INTERNALS__?.invoke;
    if (typeof tauriInv === 'function') {
      const rawStr = await tauriInv('load_prefs');
      if (typeof rawStr === 'string' && rawStr.trim().length > 2) {
        const disk = JSON.parse(rawStr);
        if (disk && typeof disk === 'object' && Object.keys(disk).length > 0) {
          const merged = normalizeSettings(disk);
          try {
            localStorage.setItem(STORAGE_KEY, JSON.stringify(merged));
            localStorage.setItem(SHARED_THEME_KEY, merged.theme);
            localStorage.setItem(SHARED_LANG_KEY, merged.lang);
          } catch {}
          return merged;
        }
      }
      return null;
    }
  } catch {}
  try {
    const params = new URLSearchParams(window.location.search);
    if (params.get('mode') !== 'exe' && params.get('mode') !== 'web') return null;
    const res = await fetch('/api/prefs', { cache: 'no-store' });
    if (!res.ok) return null;
    const disk = await res.json();
    if (!disk || typeof disk !== 'object' || Object.keys(disk).length === 0) return null;
    const merged = normalizeSettings(disk);
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(merged));
      localStorage.setItem(SHARED_THEME_KEY, merged.theme);
      localStorage.setItem(SHARED_LANG_KEY, merged.lang);
    } catch {}
    return merged;
  } catch {
    return null;
  }
}

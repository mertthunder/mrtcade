/**
 * mrtcade Station — EmulationStation-Style Unified Frontend & External Emulator Launcher
 * Works identically on Windows EXE (MrtcadeHost.cs) AND Native Rust Tauri (src-tauri).
 * Supports EmulationStation Root Folder (roms/<console> + embedded emulators/),
 * custom user systems/cores (including RetroArch .dll cores), and Steam/PC games.
 */

export interface StationSystemDef {
  id: string;
  name: string;
  shortTag: string;
  kind: 'builtin' | 'external';
  builtinConsole?: 'nes' | 'snes' | 'gba' | 'sega' | 'ps1' | 'flash';
  defaultEmulator: string;
  defaultArgs: string;
  extensions: string;
  accent: string;
  libretroRepo: string;
  isCustom?: boolean;
}

export interface StationSystemConfig {
  folder: string;
  exe: string;
  core?: string;
  args: string;
}

export interface CustomStationSystem {
  id: string;
  name: string;
  shortTag: string;
  folder: string;
  exe: string;
  core: string;
  args: string;
  extensions: string;
  accent: string;
}

export interface StationScannedGame {
  id: string;
  title: string;
  system: string;
  path: string;
  size: number;
  coverPath: string;
  steamAppId?: string;
  steamPlaytimeSec?: number;
  steamLastPlayedAt?: number;
  remoteHostDeviceId?: string;
  remoteHostName?: string;
  remoteGameId?: string;
  remoteKind?: 'station' | 'cached';
}

export interface SteamArchiveGame {
  appId: string;
  title: string;
  installed: boolean;
  playtimeSec: number;
  lastPlayedAt: number;
  size: number;
}

export interface SteamDownloadStatus {
  appId: string;
  title: string;
  stateFlags: number;
  state: string;
  installed: boolean;
  bytesDownloaded: number;
  bytesToDownload: number;
  bytesStaged: number;
  bytesToStage: number;
  sizeOnDisk: number;
}

export interface StationConfigState {
  rootFolder: string;
  systems: Record<string, StationSystemConfig>;
  customSystems: CustomStationSystem[];
  includeSteam: boolean;
  games: StationScannedGame[];
  manualGames?: StationScannedGame[];
  hiddenGameIds?: string[];
  playtimeSec: Record<string, number>;
  lastPlayedAt: Record<string, number>;
  lastScanAt: number;
}

export interface ActiveExternalStatus {
  running: boolean;
  gameId: string;
  title: string;
  system: string;
  elapsedSec: number;
  lastFinished?: {
    gameId: string;
    seconds: number;
    finishedAt: number;
  };
}

export const STATION_SYSTEMS: StationSystemDef[] = [
  {
    id: 'nes',
    name: 'Nintendo Entertainment System',
    shortTag: 'NES',
    kind: 'builtin',
    builtinConsole: 'nes',
    defaultEmulator: 'mrtcade Netplay',
    defaultArgs: '',
    extensions: '.nes',
    accent: '#ef4444',
    libretroRepo: 'Nintendo_-_Nintendo_Entertainment_System',
  },
  {
    id: 'snes',
    name: 'Super Nintendo',
    shortTag: 'SNES',
    kind: 'builtin',
    builtinConsole: 'snes',
    defaultEmulator: 'mrtcade Netplay',
    defaultArgs: '',
    extensions: '.sfc,.smc',
    accent: '#8b5cf6',
    libretroRepo: 'Nintendo_-_Super_Nintendo_Entertainment_System',
  },
  {
    id: 'gba',
    name: 'Game Boy Advance',
    shortTag: 'GBA',
    kind: 'builtin',
    builtinConsole: 'gba',
    defaultEmulator: 'mrtcade Netplay',
    defaultArgs: '',
    extensions: '.gba,.gbc,.gb',
    accent: '#6366f1',
    libretroRepo: 'Nintendo_-_Game_Boy_Advance',
  },
  {
    id: 'sega',
    name: 'SEGA Mega Drive',
    shortTag: 'SEGA',
    kind: 'builtin',
    builtinConsole: 'sega',
    defaultEmulator: 'mrtcade Netplay',
    defaultArgs: '',
    extensions: '.md,.gen,.smd',
    accent: '#3b82f6',
    libretroRepo: 'Sega_-_Mega_Drive_-_Genesis',
  },
  {
    id: 'ps1',
    name: 'PlayStation 1',
    shortTag: 'PS1',
    kind: 'builtin',
    builtinConsole: 'ps1',
    defaultEmulator: 'mrtcade Netplay',
    defaultArgs: '',
    extensions: '.chd,.iso,.pbp,.cue',
    accent: '#06b6d4',
    libretroRepo: 'Sony_-_PlayStation',
  },
  {
    id: 'flash',
    name: 'Flash & Web Arcade',
    shortTag: 'FLASH',
    kind: 'builtin',
    builtinConsole: 'flash',
    defaultEmulator: 'mrtcade Ruffle 60fps',
    defaultArgs: '',
    extensions: '.swf',
    accent: '#f59e0b',
    libretroRepo: '',
  },
  {
    id: 'ps2',
    name: 'PlayStation 2',
    shortTag: 'PS2',
    kind: 'external',
    defaultEmulator: 'PCSX2',
    defaultArgs: '-fullscreen -batch -- "{rom}"',
    extensions: '.iso,.chd,.cso,.gz,.bin',
    accent: '#2563eb',
    libretroRepo: 'Sony_-_PlayStation_2',
  },
  {
    id: 'ps3',
    name: 'PlayStation 3',
    shortTag: 'PS3',
    kind: 'external',
    defaultEmulator: 'RPCS3',
    defaultArgs: '--no-gui "{rom}"',
    extensions: '.bin,.iso',
    accent: '#1d4ed8',
    libretroRepo: 'Sony_-_PlayStation_3',
  },
  {
    id: 'ps1_ext',
    name: 'PlayStation 1 (DuckStation)',
    shortTag: 'PS1+',
    kind: 'external',
    defaultEmulator: 'DuckStation',
    defaultArgs: '-fullscreen -batch -- "{rom}"',
    extensions: '.chd,.cue,.pbp,.m3u,.iso',
    accent: '#0891b2',
    libretroRepo: 'Sony_-_PlayStation',
  },
  {
    id: 'psp',
    name: 'PlayStation Portable',
    shortTag: 'PSP',
    kind: 'external',
    defaultEmulator: 'PPSSPP',
    defaultArgs: '--fullscreen "{rom}"',
    extensions: '.iso,.cso,.chd,.pbp',
    accent: '#0ea5e9',
    libretroRepo: 'Sony_-_PlayStation_Portable',
  },
  {
    id: 'gc',
    name: 'Nintendo GameCube',
    shortTag: 'GC',
    kind: 'external',
    defaultEmulator: 'Dolphin',
    defaultArgs: '-b -e "{rom}"',
    extensions: '.rvz,.iso,.gcz,.gcm,.ciso',
    accent: '#7c3aed',
    libretroRepo: 'Nintendo_-_GameCube',
  },
  {
    id: 'wii',
    name: 'Nintendo Wii',
    shortTag: 'WII',
    kind: 'external',
    defaultEmulator: 'Dolphin',
    defaultArgs: '-b -e "{rom}"',
    extensions: '.rvz,.wbfs,.iso,.gcz,.wad',
    accent: '#38bdf8',
    libretroRepo: 'Nintendo_-_Wii',
  },
  {
    id: 'wiiu',
    name: 'Nintendo Wii U',
    shortTag: 'WII U',
    kind: 'external',
    defaultEmulator: 'Cemu',
    defaultArgs: '-f -g "{rom}"',
    extensions: '.wua,.wud,.wux,.rpx',
    accent: '#0284c7',
    libretroRepo: 'Nintendo_-_Wii_U',
  },
  {
    id: 'switch',
    name: 'Nintendo Switch',
    shortTag: 'SWITCH',
    kind: 'external',
    defaultEmulator: 'Ryujinx',
    defaultArgs: '--fullscreen "{rom}"',
    extensions: '.nsp,.xci',
    accent: '#e11d48',
    libretroRepo: '',
  },
  {
    id: 'xbox',
    name: 'Xbox',
    shortTag: 'XBOX',
    kind: 'external',
    defaultEmulator: 'Xemu',
    defaultArgs: '-full-screen -dvd_path "{rom}"',
    extensions: '.xiso,.iso',
    accent: '#22c55e',
    libretroRepo: 'Microsoft_-_Xbox',
  },
  {
    id: 'x360',
    name: 'Xbox 360',
    shortTag: 'X360',
    kind: 'external',
    defaultEmulator: 'Xenia',
    defaultArgs: '--fullscreen "{rom}"',
    extensions: '.iso,.xex',
    accent: '#16a34a',
    libretroRepo: 'Microsoft_-_Xbox_360',
  },
  {
    id: 'pc',
    name: 'PC & Steam Games',
    shortTag: 'PC',
    kind: 'external',
    defaultEmulator: 'Direct / Steam',
    defaultArgs: '',
    extensions: '.exe,.lnk,.url',
    accent: '#ff6a2b',
    libretroRepo: '',
  },
];

export function getStationSystem(id: string, customSystems: CustomStationSystem[] = []): StationSystemDef | undefined {
  const builtin = STATION_SYSTEMS.find((s) => s.id === id);
  if (builtin) return builtin;
  const c = customSystems.find((x) => x.id === id);
  if (!c) return undefined;
  return {
    id: c.id,
    name: c.name,
    shortTag: c.shortTag || c.name.slice(0, 6).toUpperCase(),
    kind: 'external',
    defaultEmulator: c.core ? 'RetroArch Core' : c.exe ? c.exe.split(/[\\/]/).pop() || 'Custom' : 'Custom',
    defaultArgs: c.args || (c.core ? '-f -L "{core}" "{rom}"' : '"{rom}"'),
    extensions: c.extensions || '.iso,.chd,.rom,.zip,.exe',
    accent: c.accent || '#ff6a2b',
    libretroRepo: '',
    isCustom: true,
  };
}

const LOCAL_STORAGE_KEY = 'mrtcade.station.v1';

function createDefaultState(): StationConfigState {
  const systems: Record<string, StationSystemConfig> = {};
  for (const s of STATION_SYSTEMS) {
    systems[s.id] = { folder: '', exe: '', core: '', args: s.defaultArgs };
  }
  return {
    rootFolder: '',
    systems,
    customSystems: [],
    includeSteam: true,
    games: [],
    manualGames: [],
    hiddenGameIds: [],
    playtimeSec: {},
    lastPlayedAt: {},
    lastScanAt: 0,
  };
}

export function buildStationCoverUrl(game: StationScannedGame, customSystems: CustomStationSystem[] = []): string {
  if (game.coverPath && (/^https?:\/\//i.test(game.coverPath) || game.coverPath.startsWith('data:'))) {
    return game.coverPath;
  }
  if (game.coverPath && new URLSearchParams(window.location.search).get('mode') === 'exe') {
    return `/api/station/media?path=${encodeURIComponent(game.coverPath)}`;
  }
  if (game.steamAppId) {
    return `https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/${encodeURIComponent(game.steamAppId)}/library_600x900.jpg`;
  }
  const sys = getStationSystem(game.system, customSystems);
  if (sys?.libretroRepo) {
    const clean = game.title
      .replace(/\.[a-z0-9]{1,5}$/i, '')
      .replace(/[&*/:`<>?\\|"]/g, '_')
      .replace(/\s+/g, ' ')
      .trim();
    if (clean) {
      return `https://raw.githubusercontent.com/libretro-thumbnails/${encodeURIComponent(sys.libretroRepo)}/master/Named_Boxarts/${encodeURIComponent(clean)}.png`;
    }
  }
  return '';
}

export function buildStationCoverFallbacks(game: { steamAppId?: string }): string[] {
  if (!game.steamAppId) return [];
  const id = encodeURIComponent(game.steamAppId);
  return [
    `https://cdn.cloudflare.steamstatic.com/steam/apps/${id}/library_600x900.jpg`,
    `https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/${id}/library_600x900_2x.jpg`,
    `https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/${id}/header.jpg`,
    `https://cdn.cloudflare.steamstatic.com/steam/apps/${id}/header.jpg`,
  ];
}

export function formatPlaytime(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds || 0));
  if (s < 60) return s > 0 ? '<1m' : '0m';
  const mins = Math.floor(s / 60);
  if (mins < 60) return `${mins}m`;
  const hrs = Math.floor(mins / 60);
  const rem = mins % 60;
  if (hrs >= 100) return `${hrs.toLocaleString()}h`;
  return rem > 0 ? `${hrs}h ${rem}m` : `${hrs}h`;
}

function getTauriInvoke(): ((cmd: string, args?: Record<string, any>) => Promise<any>) | null {
  const fn = (window as any).__TAURI_INTERNALS__?.invoke;
  return typeof fn === 'function' ? fn : null;
}

export class StationManager {
  public state: StationConfigState = createDefaultState();
  public activeExternal: ActiveExternalStatus | null = null;
  private lastRecordedFinishEpoch = 0;
  private pollTimer: number | null = null;
  private listeners = new Set<() => void>();

  public isTauriHost(): boolean {
    return Boolean(getTauriInvoke());
  }

  public isExeHost(): boolean {
    return new URLSearchParams(window.location.search).get('mode') === 'exe';
  }

  public isDesktopHostAvailable(): boolean {
    return this.isTauriHost() || this.isExeHost();
  }

  public getAllSystems(): StationSystemDef[] {
    const customDefs: StationSystemDef[] = (this.state.customSystems || []).map((c) => ({
      id: c.id,
      name: c.name,
      shortTag: c.shortTag || c.name.slice(0, 6).toUpperCase(),
      kind: 'external',
      defaultEmulator: c.core ? 'RetroArch Core' : c.exe ? c.exe.split(/[\\/]/).pop() || 'Custom' : 'Custom',
      defaultArgs: c.args || (c.core ? '-f -L "{core}" "{rom}"' : '"{rom}"'),
      extensions: c.extensions || '.iso,.chd,.rom,.zip,.exe',
      accent: c.accent || '#ff6a2b',
      libretroRepo: '',
      isCustom: true,
    }));
    return [...STATION_SYSTEMS, ...customDefs];
  }

  public subscribe(fn: () => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  private emit(): void {
    this.listeners.forEach((fn) => {
      try { fn(); } catch {}
    });
  }

  private normalize(raw: Partial<StationConfigState> | null | undefined): StationConfigState {
    const def = createDefaultState();
    const out: StationConfigState = {
      rootFolder: String(raw?.rootFolder || ''),
      systems: { ...def.systems },
      customSystems: Array.isArray(raw?.customSystems)
        ? raw!.customSystems.filter((c) => c && typeof c.id === 'string' && typeof c.name === 'string')
        : [],
      includeSteam: typeof raw?.includeSteam === 'boolean' ? raw.includeSteam : true,
      games: Array.isArray(raw?.games) ? raw!.games : [],
      manualGames: Array.isArray(raw?.manualGames) ? raw!.manualGames : [],
      hiddenGameIds: Array.isArray(raw?.hiddenGameIds) ? raw!.hiddenGameIds.filter((s) => typeof s === 'string') : [],
      playtimeSec: raw?.playtimeSec && typeof raw.playtimeSec === 'object' ? { ...raw.playtimeSec } : {},
      lastPlayedAt: raw?.lastPlayedAt && typeof raw.lastPlayedAt === 'object' ? { ...raw.lastPlayedAt } : {},
      lastScanAt: Number(raw?.lastScanAt || 0),
    };
    if (raw?.systems && typeof raw.systems === 'object') {
      for (const [k, v] of Object.entries(raw.systems)) {
        if (!v || typeof v !== 'object') continue;
        const sysDef = getStationSystem(k, out.customSystems);
        out.systems[k] = {
          folder: String(v.folder || ''),
          exe: String(v.exe || ''),
          core: String(v.core || ''),
          args: typeof v.args === 'string' && v.args.length > 0 ? v.args : sysDef?.defaultArgs || '',
        };
      }
    }
    return out;
  }

  public async load(): Promise<StationConfigState> {
    let raw: Partial<StationConfigState> | null = null;
    try {
      const ls = localStorage.getItem(LOCAL_STORAGE_KEY);
      if (ls) raw = JSON.parse(ls);
    } catch {}
    const tauri = getTauriInvoke();
    if (tauri) {
      try {
        const txt = await tauri('station_load_config');
        if (typeof txt === 'string' && txt.trim().length > 2) {
          const disk = JSON.parse(txt);
          if (disk && typeof disk === 'object' && Object.keys(disk).length > 0) raw = disk;
        }
      } catch {}
    } else if (this.isExeHost()) {
      try {
        const res = await fetch('/api/station/config', { cache: 'no-store' });
        if (res.ok) {
          const disk = await res.json();
          if (disk && typeof disk === 'object' && Object.keys(disk).length > 0) raw = disk;
        }
      } catch {}
    }
    this.state = this.normalize(raw);
    this.emit();
    // Refresh local Steam playtime hours in background without blocking startup
    if (this.state.includeSteam && this.state.games.some((g) => Boolean(g.steamAppId))) {
      void this.syncSteamPlaytime();
    }
    return this.state;
  }

  /** Total merged playtime for a Station game (merges local Steam localconfig.vdf hours + mrtcade tracked time). */
  public getEffectivePlaytime(gameId: string): number {
    const tracked = this.state.playtimeSec[gameId] || 0;
    const game = this.state.games.find((g) => g.id === gameId);
    const steamSec = Number(game?.steamPlaytimeSec || 0);
    return Math.max(tracked, steamSec);
  }

  /** Live-sync Steam playtime hours from localconfig.vdf onto already-scanned Steam games. */
  public async syncSteamPlaytime(): Promise<boolean> {
    let playtime: Record<string, { sec?: number; lastPlayedMs?: number }> | null = null;
    const tauri = getTauriInvoke();
    if (tauri) {
      try {
        const res = await tauri('station_steam_playtime');
        if (res?.ok && res.playtime && typeof res.playtime === 'object') {
          playtime = res.playtime;
        }
      } catch {}
    } else if (this.isExeHost()) {
      try {
        const res = await fetch('/api/station/steam-playtime', { cache: 'no-store' });
        if (res.ok) {
          const data = await res.json();
          if (data?.ok && data.playtime && typeof data.playtime === 'object') {
            playtime = data.playtime;
          }
        }
      } catch {}
    }
    if (!playtime) return false;
    let changed = false;
    for (const g of this.state.games) {
      if (!g.steamAppId) continue;
      const hit = playtime[g.steamAppId];
      if (!hit) continue;
      const nextSec = Math.max(0, Number(hit.sec || 0));
      const nextLast = Math.max(0, Number(hit.lastPlayedMs || 0));
      if (nextSec > 0 && g.steamPlaytimeSec !== nextSec) {
        g.steamPlaytimeSec = nextSec;
        changed = true;
      }
      if (nextLast > 0 && g.steamLastPlayedAt !== nextLast) {
        g.steamLastPlayedAt = nextLast;
        if (nextLast > (this.state.lastPlayedAt[g.id] || 0)) {
          this.state.lastPlayedAt[g.id] = nextLast;
        }
        changed = true;
      }
    }
    if (changed) {
      this.emit();
      await this.save();
    }
    return changed;
  }

  /** Pulls the user's full owned Steam library (installed + uninstalled) locally from Steam appinfo + localconfig. */
  public async fetchOwnedSteamLibrary(): Promise<SteamArchiveGame[]> {
    const tauri = getTauriInvoke();
    if (tauri) {
      try {
        const res = await tauri('station_steam_library');
        if (res?.ok && Array.isArray(res.games)) return res.games as SteamArchiveGame[];
      } catch {}
    } else if (this.isExeHost()) {
      try {
        const res = await fetch('/api/station/steam-library', { cache: 'no-store' });
        if (res.ok) {
          const data = await res.json();
          if (data?.ok && Array.isArray(data.games)) return data.games as SteamArchiveGame[];
        }
      } catch {}
    }
    return [];
  }

  /** Polls live Steam appmanifest_*.acf download progress across all Steam library folders. */
  public async fetchSteamDownloads(watchAppIds: string[] = []): Promise<SteamDownloadStatus[]> {
    const tauri = getTauriInvoke();
    if (tauri) {
      try {
        const res = await tauri('station_steam_downloads', { watchAppIds });
        if (res?.ok && Array.isArray(res.items)) return res.items as SteamDownloadStatus[];
      } catch {}
    } else if (this.isExeHost()) {
      try {
        const qs = watchAppIds.length ? `?watch=${encodeURIComponent(watchAppIds.join(','))}` : '';
        const res = await fetch(`/api/station/steam-downloads${qs}`, { cache: 'no-store' });
        if (res.ok) {
          const data = await res.json();
          if (data?.ok && Array.isArray(data.items)) return data.items as SteamDownloadStatus[];
        }
      } catch {}
    }
    return [];
  }

  /** Opens a Steam protocol URI such as steam://install/<appId> or steam://rungameid/<appId>. */
  public async openSteamUri(
    uri: string,
    title = 'Steam'
  ): Promise<{ ok: boolean; error?: string; alreadyQueued?: boolean; needsSteamConfirm?: boolean }> {
    const idMatch = uri.match(/steam:\/\/(?:install|rungameid|run)\/(\d+)/i);
    const extractedAppId = idMatch ? idMatch[1] : '';
    const tauri = getTauriInvoke();
    if (tauri) {
      try {
        const res = await tauri('station_launch', {
          payload: { id: uri, title, system: 'pc', rom: uri, exe: '', core: '', args: '', steamAppId: extractedAppId },
        });
        return {
          ok: Boolean(res?.ok),
          error: res?.error,
          alreadyQueued: Boolean(res?.alreadyQueued),
          needsSteamConfirm: Boolean(res?.needsSteamConfirm),
        };
      } catch (err: any) {
        return { ok: false, error: err?.message || 'Could not launch Steam URI' };
      }
    } else if (this.isExeHost()) {
      try {
        const res = await fetch('/api/station/launch', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            id: uri,
            title,
            system: 'pc',
            rom: uri,
            exe: '',
            core: '',
            args: '',
            steamAppId: extractedAppId,
          }),
        });
        const data = await res.json();
        return {
          ok: Boolean(data?.ok),
          error: data?.error,
          alreadyQueued: Boolean(data?.alreadyQueued),
          needsSteamConfirm: Boolean(data?.needsSteamConfirm),
        };
      } catch (err: any) {
        return { ok: false, error: err?.message || 'Could not launch Steam URI' };
      }
    }
    try {
      window.location.href = uri;
      return { ok: true };
    } catch {
      return { ok: false, error: 'Desktop app required for Steam launch' };
    }
  }

  public async save(): Promise<void> {
    const json = JSON.stringify(this.state);
    try {
      localStorage.setItem(LOCAL_STORAGE_KEY, json);
    } catch {}
    const tauri = getTauriInvoke();
    if (tauri) {
      try {
        await tauri('station_save_config', { json });
      } catch {}
    } else if (this.isExeHost()) {
      try {
        await fetch('/api/station/config', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: json,
        });
      } catch {}
    }
    this.emit();
  }

  public async pickFolder(title?: string): Promise<string> {
    const tauri = getTauriInvoke();
    if (tauri) {
      try {
        const res = await tauri('station_pick_folder', { title: title || 'Select Folder' });
        return typeof res === 'string' ? res.trim() : '';
      } catch {
        return '';
      }
    }
    if (!this.isExeHost()) return '';
    try {
      const q = title ? `?title=${encodeURIComponent(title)}` : '';
      const res = await fetch(`/api/station/pick-folder${q}`, { method: 'POST' });
      const data = await res.json();
      return data?.ok && data?.path ? String(data.path) : '';
    } catch {
      return '';
    }
  }

  public async pickFile(title?: string, kind: 'exe' | 'core' | 'img' | 'game' = 'exe'): Promise<string> {
    const tauri = getTauriInvoke();
    if (tauri) {
      try {
        const res = await tauri('station_pick_file', { title: title || 'Select File', kind });
        return typeof res === 'string' ? res.trim() : '';
      } catch {
        return '';
      }
    }
    if (!this.isExeHost()) return '';
    try {
      const q = `?kind=${encodeURIComponent(kind)}${title ? `&title=${encodeURIComponent(title)}` : ''}`;
      const res = await fetch(`/api/station/pick-file${q}`, { method: 'POST' });
      const data = await res.json();
      return data?.ok && data?.path ? String(data.path) : '';
    } catch {
      return '';
    }
  }

  public async initRootFolder(
    rootFolder: string,
    createFolders = true
  ): Promise<{ ok: boolean; mapped: number; emus: number; error?: string }> {
    const trimmed = rootFolder.trim();
    if (!trimmed) return { ok: false, mapped: 0, emus: 0, error: 'Root folder path is empty.' };
    let data: any = null;
    const tauri = getTauriInvoke();
    if (tauri) {
      data = await tauri('station_init_root', { rootFolder: trimmed, createFolders });
    } else if (this.isExeHost()) {
      const res = await fetch('/api/station/init-root', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ rootFolder: trimmed, createFolders }),
      });
      data = await res.json();
    } else {
      return { ok: false, mapped: 0, emus: 0, error: 'Desktop app required.' };
    }

    if (!data?.ok) {
      return { ok: false, mapped: 0, emus: 0, error: data?.error || 'Failed to initialize root folder.' };
    }

    this.state.rootFolder = trimmed;
    let mapped = 0;
    const folders: Record<string, string> = data.folders || {};
    for (const [sysId, folderPath] of Object.entries(folders)) {
      if (!folderPath) continue;
      const sysDef = getStationSystem(sysId, this.state.customSystems);
      const cur = this.state.systems[sysId] || { folder: '', exe: '', core: '', args: sysDef?.defaultArgs || '' };
      this.state.systems[sysId] = { ...cur, folder: String(folderPath) };
      mapped++;
    }

    let emus = 0;
    const detList: Array<{ system: string; name: string; exe: string; args: string }> = Array.isArray(data?.detected?.emulators)
      ? data.detected.emulators
      : [];
    for (const item of detList) {
      if (!item.system || !item.exe) continue;
      const cur = this.state.systems[item.system] || { folder: '', exe: '', core: '', args: item.args || '' };
      if (!cur.exe) cur.exe = item.exe;
      if (!cur.args && item.args) cur.args = item.args;
      this.state.systems[item.system] = cur;
      emus++;
    }

    await this.save();
    return { ok: true, mapped, emus };
  }

  public async addCustomSystem(entry: Omit<CustomStationSystem, 'id'>): Promise<CustomStationSystem> {
    const slug = entry.shortTag
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '')
      .slice(0, 10) || 'custom';
    const id = `custom_${slug}_${Date.now().toString(36).slice(-4)}`;
    const full: CustomStationSystem = {
      id,
      name: entry.name.trim(),
      shortTag: (entry.shortTag.trim() || entry.name.trim().slice(0, 6)).toUpperCase(),
      folder: entry.folder.trim(),
      exe: entry.exe.trim(),
      core: entry.core.trim(),
      args: entry.args.trim() || (entry.core.trim() ? '-f -L "{core}" "{rom}"' : '"{rom}"'),
      extensions: entry.extensions.trim() || '.iso,.chd,.zip,.rom,.exe',
      accent: entry.accent || '#ff6a2b',
    };
    this.state.customSystems.push(full);
    this.state.systems[id] = {
      folder: full.folder,
      exe: full.exe,
      core: full.core,
      args: full.args,
    };
    await this.save();
    return full;
  }

  public async removeCustomSystem(id: string): Promise<void> {
    this.state.customSystems = this.state.customSystems.filter((c) => c.id !== id);
    delete this.state.systems[id];
    this.state.games = this.state.games.filter((g) => g.system !== id);
    await this.save();
  }

  public async autoDetectEmulators(): Promise<{ foundCount: number; names: string[]; hasSteam: boolean }> {
    let data: any = null;
    const tauri = getTauriInvoke();
    if (tauri) {
      data = await tauri('station_detect_emulators', { rootFolder: this.state.rootFolder || '' });
    } else if (this.isExeHost()) {
      const res = await fetch('/api/station/detect-emulators', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ rootFolder: this.state.rootFolder || '' }),
      });
      data = await res.json();
    } else {
      return { foundCount: 0, names: [], hasSteam: false };
    }

    const list: Array<{ system: string; name: string; exe: string; args: string }> = Array.isArray(data?.emulators)
      ? data.emulators
      : [];
    const names: string[] = [];
    for (const item of list) {
      if (!item.system || !item.exe) continue;
      if (!this.state.systems[item.system]) {
        this.state.systems[item.system] = { folder: '', exe: item.exe, core: '', args: item.args || '' };
      } else {
        if (!this.state.systems[item.system].exe) this.state.systems[item.system].exe = item.exe;
        if (!this.state.systems[item.system].args && item.args) this.state.systems[item.system].args = item.args;
      }
      if (!names.includes(item.name)) names.push(item.name);
    }
    const hasSteam = Boolean(data?.steamPath);
    if (hasSteam) names.push('Steam');
    await this.save();
    return { foundCount: names.length, names, hasSteam };
  }

  public async scanAll(): Promise<number> {
    if (!this.isDesktopHostAvailable()) return 0;
    const folders: Array<{ system: string; folder: string; exts: string }> = [];
    for (const sys of this.getAllSystems()) {
      const cfg = this.state.systems[sys.id];
      if (cfg?.folder?.trim()) {
        folders.push({ system: sys.id, folder: cfg.folder.trim(), exts: sys.extensions });
      }
    }
    const payload = { includeSteam: this.state.includeSteam, folders };
    let data: any = null;
    const tauri = getTauriInvoke();
    if (tauri) {
      data = await tauri('station_scan', { payload });
    } else if (this.isExeHost()) {
      const res = await fetch('/api/station/scan', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      data = await res.json();
    }
    if (data?.ok && Array.isArray(data.games)) {
      const hidden = new Set(this.state.hiddenGameIds || []);
      const manual = Array.isArray(this.state.manualGames) ? this.state.manualGames : [];
      const seenPaths = new Set<string>();
      const merged: StationScannedGame[] = [];
      for (const m of manual) {
        if (!m || hidden.has(m.id)) continue;
        seenPaths.add(String(m.path || '').toLowerCase());
        merged.push(m);
      }
      for (const g of data.games) {
        if (!g || hidden.has(g.id)) continue;
        const pk = String(g.path || '').toLowerCase();
        if (pk && seenPaths.has(pk)) continue;
        seenPaths.add(pk);
        merged.push(g);
      }
      this.state.games = merged;
      this.state.lastScanAt = Date.now();
      await this.save();
      return merged.length;
    }
    return 0;
  }

  public async addManualGame(input: {
    path: string;
    title: string;
    system: string;
    coverPath?: string;
  }): Promise<StationScannedGame> {
    const cleanPath = input.path.trim();
    const id = `man_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
    const game: StationScannedGame = {
      id,
      title: input.title.trim() || cleanPath.split(/[\\/]/).pop()?.replace(/\.[^.]+$/, '') || 'Game',
      system: input.system || 'pc',
      path: cleanPath,
      size: 0,
      coverPath: (input.coverPath || '').trim(),
    };
    if (!Array.isArray(this.state.manualGames)) this.state.manualGames = [];
    this.state.manualGames = [
      game,
      ...this.state.manualGames.filter((g) => g.path.toLowerCase() !== cleanPath.toLowerCase()),
    ];
    this.state.games = [
      game,
      ...this.state.games.filter((g) => g.path.toLowerCase() !== cleanPath.toLowerCase()),
    ];
    await this.save();
    return game;
  }

  public async hideOrRemoveGame(id: string): Promise<void> {
    if (Array.isArray(this.state.manualGames)) {
      this.state.manualGames = this.state.manualGames.filter((g) => g.id !== id);
    }
    if (!Array.isArray(this.state.hiddenGameIds)) this.state.hiddenGameIds = [];
    if (!this.state.hiddenGameIds.includes(id)) this.state.hiddenGameIds.push(id);
    this.state.games = this.state.games.filter((g) => g.id !== id);
    await this.save();
  }

  public async restoreHiddenGames(): Promise<void> {
    this.state.hiddenGameIds = [];
    await this.save();
  }

  public recordExternalPlaytime(gameId: string, elapsedSec: number): void {
    if (!gameId || elapsedSec <= 0) return;
    this.state.playtimeSec[gameId] = (this.state.playtimeSec[gameId] || 0) + elapsedSec;
    this.state.lastPlayedAt[gameId] = Date.now();
    void this.save();
  }

  public async downloadRomToDisk(
    opts: {
      id: string;
      title: string;
      system: 'ps2' | 'xbox' | string;
      fileName: string;
      url: string;
      gdriveFileId?: string;
    },
    onProgress?: (p: { pct: number; bytesDownloaded: number; totalBytes: number }) => void
  ): Promise<{ ok: boolean; game?: StationScannedGame; error?: string }> {
    if (!this.isDesktopHostAvailable()) {
      return { ok: false, error: 'PS2 & Xbox downloads require the Windows Desktop app (mrtcade.exe / mrtcade-rust.exe).' };
    }
    const sys = opts.system.toLowerCase();
    const destFolder = this.state.systems[sys]?.folder || '';
    const payload = {
      url: opts.url,
      gdriveFileId: opts.gdriveFileId || '',
      system: sys,
      fileName: opts.fileName,
      destFolder,
    };

    const tauri = getTauriInvoke();
    let startRes: any = null;
    try {
      if (tauri) {
        startRes = await tauri('station_download_rom', { payload });
      } else if (this.isExeHost()) {
        const r = await fetch('/api/station/download-rom', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        });
        startRes = await r.json();
      }
    } catch (e: any) {
      return { ok: false, error: String(e?.message || e) };
    }

    if (!startRes?.ok) {
      return { ok: false, error: startRes?.error || 'Could not start native ROM download.' };
    }

    let finalPath = String(startRes.filePath || '');
    let finalSize = 0;

    if (!startRes.alreadyExists) {
      while (true) {
        await new Promise((r) => setTimeout(r, 350));
        let prog: any = null;
        try {
          if (tauri) {
            prog = await tauri('station_download_progress');
          } else {
            const r = await fetch('/api/station/download-progress', { cache: 'no-store' });
            prog = await r.json();
          }
        } catch {
          continue;
        }
        if (prog?.error) {
          return { ok: false, error: String(prog.error) };
        }
        onProgress?.({
          pct: Number(prog?.pct || 0),
          bytesDownloaded: Number(prog?.bytesDownloaded || 0),
          totalBytes: Number(prog?.totalBytes || 0),
        });
        if (prog?.done) {
          finalPath = String(prog.filePath || finalPath);
          finalSize = Number(prog.totalBytes || prog.bytesDownloaded || 0);
          break;
        }
        if (!prog?.active && !prog?.done) {
          return { ok: false, error: 'Download stopped unexpectedly.' };
        }
      }
    } else {
      onProgress?.({ pct: 100, bytesDownloaded: 0, totalBytes: 0 });
    }

    const gameId = `dl_${sys}_${opts.id}`;
    const scanned: StationScannedGame = {
      id: gameId,
      title: opts.title,
      system: sys,
      path: finalPath,
      size: finalSize,
      coverPath: '',
    };
    const existingIdx = this.state.games.findIndex((g) => g.id === gameId || g.path.toLowerCase() === finalPath.toLowerCase());
    if (existingIdx >= 0) this.state.games[existingIdx] = scanned;
    else this.state.games.unshift(scanned);
    await this.save();
    return { ok: true, game: scanned };
  }

  public async launchGame(
    game: StationScannedGame,
    onLifecycle?: (status: ActiveExternalStatus | null) => void
  ): Promise<{ ok: boolean; error?: string; detached?: boolean }> {
    if (!this.isDesktopHostAvailable()) {
      return { ok: false, error: 'External emulator launch requires Windows Desktop app.' };
    }
    const sysCfg = this.state.systems[game.system];
    const sysDef = getStationSystem(game.system, this.state.customSystems);
    let exe = game.system === 'pc' ? '' : sysCfg?.exe || '';
    const core = sysCfg?.core || '';
    let args = sysCfg?.args || sysDef?.defaultArgs || '';

    // Auto-resolve PC-Only Managed Cores (PCSX2 / Xemu) if user cleared manual emulator path
    if (!exe && (game.system === 'ps2' || game.system === 'xbox')) {
      const st = await this.getPcCoreStatus();
      if (game.system === 'ps2' && st.pcsx2Installed && st.pcsx2Exe) {
        exe = st.pcsx2Exe;
        if (!args || args.includes('-bigpicture')) args = '-batch -fullscreen -- "{rom}"';
      } else if (game.system === 'xbox' && st.xemuInstalled && st.xemuExe) {
        exe = st.xemuExe;
        if (!args) args = '-full-screen -dvd_path "{rom}"';
      }
    }

    if (!exe && game.system !== 'pc' && !game.steamAppId && !game.path.startsWith('steam://')) {
      const hint =
        game.system === 'ps2'
          ? 'Install PCSX2 in Settings -> Station -> PC-Only Netplay Cores or set its executable path.'
          : game.system === 'xbox'
            ? 'Install Xemu in Settings -> Station -> PC-Only Netplay Cores or set its executable path.'
            : `No emulator configured for ${game.system.toUpperCase()}. Configure its executable in Settings -> Station.`;
      return { ok: false, error: hint };
    }

    const payload = {
      gameId: game.id,
      title: game.title,
      system: game.system,
      exe,
      core,
      args,
      rom: game.path,
      steamAppId: game.steamAppId || '',
    };

    let data: any = null;
    const tauri = getTauriInvoke();
    if (tauri) {
      data = await tauri('station_launch', { payload });
    } else if (this.isExeHost()) {
      const res = await fetch('/api/station/launch', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      data = await res.json();
    }
    if (!data?.ok) {
      return { ok: false, error: data?.error || 'Failed to launch game.' };
    }

    this.state.lastPlayedAt[game.id] = Date.now();
    void this.save();

    if (!data.detached) {
      this.activeExternal = {
        running: true,
        gameId: game.id,
        title: game.title,
        system: game.system,
        elapsedSec: 0,
      };
      onLifecycle?.(this.activeExternal);
      this.startPollingExternal(onLifecycle);
    }
    return { ok: true, detached: Boolean(data.detached) };
  }

  private startPollingExternal(onLifecycle?: (status: ActiveExternalStatus | null) => void): void {
    if (this.pollTimer !== null) {
      clearInterval(this.pollTimer);
      this.pollTimer = null;
    }
    const tauri = getTauriInvoke();
    this.pollTimer = window.setInterval(async () => {
      try {
        const st: ActiveExternalStatus = tauri
          ? await tauri('station_active')
          : await (await fetch('/api/station/active', { cache: 'no-store' })).json();
        if (st.running) {
          this.activeExternal = st;
          onLifecycle?.(st);
          return;
        }
        if (this.pollTimer !== null) {
          clearInterval(this.pollTimer);
          this.pollTimer = null;
        }
        this.activeExternal = null;
        const fin = st.lastFinished;
        if (fin && fin.gameId && fin.finishedAt && fin.finishedAt !== this.lastRecordedFinishEpoch) {
          this.lastRecordedFinishEpoch = fin.finishedAt;
          this.state.playtimeSec[fin.gameId] = (this.state.playtimeSec[fin.gameId] || 0) + Math.max(0, fin.seconds || 0);
          await this.save();
        }
        onLifecycle?.(null);
      } catch {
        if (this.pollTimer !== null) {
          clearInterval(this.pollTimer);
          this.pollTimer = null;
        }
        this.activeExternal = null;
        onLifecycle?.(null);
      }
    }, 1200);
  }

  public async killActive(): Promise<void> {
    const tauri = getTauriInvoke();
    if (tauri) {
      try { await tauri('station_kill'); } catch {}
      return;
    }
    if (!this.isExeHost()) return;
    try {
      await fetch('/api/station/kill', { method: 'POST' });
    } catch {}
  }

  // ---- PC-Only Managed Cores: PCSX2 (PS2) & Xemu (Xbox) ----

  public async getPcCoreStatus(): Promise<{
    supported: boolean;
    pcsx2Installed: boolean;
    pcsx2Exe: string;
    pcsx2BiosReady: boolean;
    pcsx2BiosPath: string;
    xemuInstalled: boolean;
    xemuExe: string;
    xemuBiosReady: boolean;
    xemuMcpxPath: string;
    xemuFlashPath: string;
    xemuHddReady: boolean;
  }> {
    const empty = {
      supported: false,
      pcsx2Installed: false,
      pcsx2Exe: '',
      pcsx2BiosReady: false,
      pcsx2BiosPath: '',
      xemuInstalled: false,
      xemuExe: '',
      xemuBiosReady: false,
      xemuMcpxPath: '',
      xemuFlashPath: '',
      xemuHddReady: false,
    };
    const tauri = getTauriInvoke();
    if (tauri) {
      try {
        const res = await tauri('pc_cores_status');
        return { ...empty, ...res, supported: true };
      } catch {
        return empty;
      }
    }
    if (!this.isExeHost()) return empty;
    try {
      const r = await fetch('/api/pc-cores/status', { cache: 'no-store' });
      if (!r.ok) return empty;
      const d = await r.json();
      return { ...empty, ...d, supported: true };
    } catch {
      return empty;
    }
  }

  public async installPcCore(core: 'pcsx2' | 'xemu'): Promise<{ ok: boolean; exe?: string; error?: string }> {
    const syncExe = async (res: { ok: boolean; exe?: string; error?: string }) => {
      if (res?.ok && res.exe) {
        const sysKey = core === 'xemu' ? 'xbox' : 'ps2';
        if (!this.state.systems[sysKey]) {
          this.state.systems[sysKey] = {
            exe: res.exe,
            args: sysKey === 'xbox' ? '-full-screen -dvd_path "{rom}"' : '-fullscreen -bigpicture "{rom}"',
            folder: '',
          };
        } else if (!this.state.systems[sysKey].exe) {
          this.state.systems[sysKey].exe = res.exe;
        }
        await this.save();
      }
      return res;
    };
    const tauri = getTauriInvoke();
    if (tauri) {
      try {
        return await syncExe(await tauri('pc_cores_install', { core }));
      } catch (e: any) {
        return { ok: false, error: String(e?.message || e) };
      }
    }
    if (!this.isExeHost()) return { ok: false, error: 'PC desktop build required.' };
    try {
      const r = await fetch('/api/pc-cores/install', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ core }),
      });
      return await syncExe(await r.json());
    } catch (e: any) {
      return { ok: false, error: String(e?.message || e) };
    }
  }

  public async importPcCoreBios(
    core: 'pcsx2' | 'xemu',
    filePath: string
  ): Promise<{ ok: boolean; dest?: string; error?: string }> {
    const tauri = getTauriInvoke();
    if (tauri) {
      try {
        return await tauri('pc_cores_import_bios', { core, path: filePath });
      } catch (e: any) {
        return { ok: false, error: String(e?.message || e) };
      }
    }
    if (!this.isExeHost()) return { ok: false, error: 'PC desktop build required.' };
    try {
      const r = await fetch('/api/pc-cores/import-bios', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ core, path: filePath }),
      });
      return await r.json();
    } catch (e: any) {
      return { ok: false, error: String(e?.message || e) };
    }
  }

  public async launchPcCoreNetplay(
    core: 'pcsx2' | 'xemu',
    romPath: string,
    role: 'host' | 'guest' | 'solo' = 'solo',
    embed = true
  ): Promise<{ ok: boolean; error?: string; resolvedRom?: string; embedded?: boolean; pid?: number }> {
    const tauri = getTauriInvoke();
    let res: { ok: boolean; error?: string; resolvedRom?: string; embedded?: boolean; pid?: number } = { ok: false };
    if (tauri) {
      try {
        res = await tauri('pc_cores_launch', { core, romPath, netplayRole: role, embed });
      } catch (e: any) {
        return { ok: false, error: String(e?.message || e) };
      }
    } else if (!this.isExeHost()) {
      return { ok: false, error: 'PC desktop build required.' };
    } else {
      try {
        const r = await fetch('/api/pc-cores/launch', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ core, romPath, netplayRole: role, embed }),
        });
        res = await r.json();
      } catch (e: any) {
        return { ok: false, error: String(e?.message || e) };
      }
    }
    if (res?.ok && res.resolvedRom && res.resolvedRom !== romPath) {
      const hit = this.state.games.find((g) => g.path.toLowerCase() === romPath.toLowerCase());
      if (hit) {
        hit.path = res.resolvedRom;
        void this.save();
      }
    }
    return res;
  }

  public async setPcCoreEmbedBounds(x: number, y: number, w: number, h: number, visible: boolean): Promise<void> {
    const tauri = getTauriInvoke();
    if (tauri) {
      try { await tauri('pc_core_embed_bounds', { x, y, w, h, visible }); } catch {}
      return;
    }
    if (!this.isExeHost()) return;
    try {
      await fetch('/api/pc-cores/embed-bounds', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ x, y, w, h, visible }),
      });
    } catch {}
  }

  public async applyPcCoreNetworkConfig(opts: {
    core: 'pcsx2' | 'xemu';
    dnsPreset: string;
    dnsPrimary: string;
    dnsSecondary: string;
    lanMode?: 'nat' | 'udp-vlan';
  }): Promise<{ ok: boolean; error?: string; detail?: string }> {
    const tauri = getTauriInvoke();
    if (tauri) {
      try {
        return await tauri('pc_cores_apply_network', {
          core: opts.core,
          dnsPreset: opts.dnsPreset,
          dnsPrimary: opts.dnsPrimary,
          dnsSecondary: opts.dnsSecondary,
          lanMode: opts.lanMode || null,
        });
      } catch (e: any) {
        return { ok: false, error: String(e?.message || e) };
      }
    }
    if (!this.isExeHost()) {
      return { ok: false, error: 'PC desktop build required.' };
    }
    try {
      const r = await fetch('/api/pc-cores/network', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(opts),
      });
      return await r.json();
    } catch (e: any) {
      return { ok: false, error: String(e?.message || e) };
    }
  }

  public async togglePcCoreEmbedDock(): Promise<{ ok: boolean; docked: boolean }> {
    const tauri = getTauriInvoke();
    if (tauri) {
      try {
        return await tauri('pc_core_embed_toggle_dock');
      } catch {
        return { ok: false, docked: false };
      }
    }
    if (!this.isExeHost()) return { ok: false, docked: false };
    try {
      const r = await fetch('/api/pc-cores/embed-toggle-dock', { method: 'POST' });
      return await r.json();
    } catch {
      return { ok: false, docked: false };
    }
  }

  public async capturePcCoreFrame(maxWidth = 960, quality = 72): Promise<string> {
    const tauri = getTauriInvoke();
    if (tauri) {
      try {
        const r = await tauri('pc_core_capture_frame', { maxWidth, quality });
        return String(r?.jpegBase64 || '');
      } catch {
        return '';
      }
    }
    if (!this.isExeHost()) return '';
    try {
      const r = await fetch(`/api/pc-cores/capture-frame?w=${maxWidth}&q=${quality}`, { cache: 'no-store' });
      if (!r.ok) return '';
      const d = await r.json();
      return String(d?.jpegBase64 || '');
    } catch {
      return '';
    }
  }

  public async stopPcCoreEmbed(): Promise<void> {
    const tauri = getTauriInvoke();
    if (tauri) {
      try { await tauri('pc_core_embed_stop'); } catch {}
      return;
    }
    if (!this.isExeHost()) return;
    try { await fetch('/api/pc-cores/embed-stop', { method: 'POST' }); } catch {}
  }

  public async deleteLocalRomFile(filePath: string): Promise<{ ok: boolean; error?: string }> {
    const tauri = getTauriInvoke();
    if (tauri) {
      try {
        return await tauri('station_delete_rom_file', { path: filePath });
      } catch (e: any) {
        return { ok: false, error: String(e?.message || e) };
      }
    }
    if (!this.isExeHost()) return { ok: false, error: 'Desktop host required.' };
    try {
      const r = await fetch('/api/station/delete-rom-file', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ path: filePath }),
      });
      return await r.json();
    } catch (e: any) {
      return { ok: false, error: String(e?.message || e) };
    }
  }

  public async pcCoreSaveState(
    action: 'capture' | 'apply',
    b64Data = ''
  ): Promise<{ ok: boolean; b64?: string; fileName?: string; error?: string }> {
    const tauri = getTauriInvoke();
    if (tauri) {
      try {
        return await tauri('pc_cores_savestate', { action, b64Data });
      } catch (e: any) {
        return { ok: false, error: String(e?.message || e) };
      }
    }
    if (!this.isExeHost()) return { ok: false, error: 'PC desktop build required.' };
    try {
      const r = await fetch('/api/pc-cores/savestate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action, b64Data }),
      });
      return await r.json();
    } catch (e: any) {
      return { ok: false, error: String(e?.message || e) };
    }
  }
}

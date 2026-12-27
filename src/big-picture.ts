import Hls from 'hls.js';
import { markUiAudioContext } from './audio-tracker';
import { getPhysicalGamepads, startNativeGamepadBridge } from './input/native-gamepad-bridge';
import { getAndroidDeviceInfoV33, isAndroidApk } from './mobile/android-bridge-v33';
import type { CustomServerGameItem } from './cores/nes-archive';
import { tr, type AppLang } from './i18n';
import { bpTr } from './bp-i18n';
import { bpExtra } from './bp-i18n-extra';
import type { LobbyRoomItem } from './network/room-signaling';
import type { ResolvedLibraryCollection } from './network/library-keys';
import type { CachedRomMeta, SaveStateSlotMeta } from './storage/rom-cache';
import { mediaBackup } from './storage/media-backup';
import type { AppSettings, BezelMode, VideoFilterMode } from './settings';
import { svgIcon, avatarIconName } from './ui/icons';
import { SettingsGamepadNavigator } from './ui/settings-gamepad';
import { bigPictureOsk } from './ui/big-picture-osk';
import { playUiSfx } from './ui/ui-sfx';
import {
  BUILTIN_INTROS,
  getAllIntroOptions,
  getCustomIntroByStyleId,
  isSandboxIntroPack,
  mountSandboxIntro,
  playIntroAudio,
  startIntroCanvas,
  type IntroCanvasEffect,
} from './ui/intro-engine';

import {
  buildStationCoverFallbacks,
  buildStationCoverUrl,
  formatPlaytime,
  getStationSystem,
  type ActiveExternalStatus,
  type CustomStationSystem,
  type StationScannedGame,
  type StationSystemDef,
  type SteamArchiveGame,
} from './station';
import { downloadManager, renderDownloadListInto } from './downloads/download-manager';

export interface BpArchiveRemoteItem {
  id: string;
  title: string;
  subtitle: string;
  consoleKey: string;
  badge: string;
  coverUrl?: string;
  sizeBytes?: number;
  cachedHash?: string;
  raw: any;
}

export type BpTabId = 'home' | 'systems' | 'library' | 'lobby' | 'archives' | 'downloads' | 'settings';

export interface BpEntry {
  kind: 'local' | 'server' | 'archive' | 'room' | 'console' | 'setting';
  id: string;
  title: string;
  subtitle: string;
  badge: string;
  consoleKey: string;
  coverUrl?: string;
  coverLookupTitle?: string;
  playTimeLabel?: string;
  hash?: string;
  favorite?: boolean;
  sizeBytes?: number;
  videoId?: string;
  videoStartSec?: number;
  mp4Url?: string;
  themeVideoId?: string;
  steamAppId?: string;
  actionLabel?: string;
  action: () => void;
  hostAction?: () => void;
}

export interface BigPictureHostBridge {
  getSettings: () => AppSettings;
  updateSettings: (patch: Partial<AppSettings>) => void;
  getProfile: () => { nick: string; avatarId: string; profilePhoto: string; online: boolean };
  getCachedGames: () => CachedRomMeta[];
  getCustomGames: () => CustomServerGameItem[];
  getMountedLibraries: () => ResolvedLibraryCollection[];
  getLobbyRooms: () => LobbyRoomItem[];
  getOnlineCount: () => number;
  getCurrentGameTitle: () => string;
  isPlayingView: () => boolean;
  setInputBlocked: (blocked: boolean) => void;
  focusGame: () => void;
  quickSave: () => Promise<boolean>;
  quickLoad: () => Promise<boolean>;
  toggleFavorite: (hash: string) => Promise<boolean>;
  listSaveSlotsForHash: (hash: string) => Promise<SaveStateSlotMeta[]>;
  launchLocalHashSlot: (hash: string, slot: number) => Promise<void>;
  refreshData: () => Promise<void>;
  launchLocalHash: (hash: string, autoHost?: boolean) => Promise<void>;
  launchCustomGame: (item: CustomServerGameItem, autoHost?: boolean) => Promise<void>;
  joinLobbyRoom: (room: LobbyRoomItem) => void;
  spectateLobbyRoom?: (room: LobbyRoomItem) => void;
  openArchive: (src: string) => void;
  openLibraryKeysSettings: () => void;
  openRomPicker: () => void;
  openSaveSlots: () => void;
  takeScreenshot: () => void;
  resetGame: () => void;
  returnToHub: () => void;
  openDesktopSettings: () => void;
  openStorageSettings: () => void;
  openStationSettings: () => void;
  openFriendsDrawer: () => void;
  openRemotePlay: () => void;
  openOwnProfile: () => void;
  switchAccountOrSignOut?: () => Promise<void>;
  toggleAppFullscreen?: () => Promise<void>;
  minimizeApp?: () => Promise<void>;
  closeApp?: () => Promise<void>;
  getStationAllSystems: () => StationSystemDef[];
  getStationCustomSystems: () => CustomStationSystem[];
  getStationGames: () => StationScannedGame[];
  getStationPlaytime: (gameId: string) => number;
  getStationConfiguredSystems: () => Set<string>;
  launchStationGame: (game: StationScannedGame, onLifecycle: (st: ActiveExternalStatus | null) => void) => Promise<{ ok: boolean; error?: string }>;
  hostStationNetplay?: (game: StationScannedGame) => Promise<void>;
  killActiveStationGame: () => Promise<void>;
  fetchOwnedSteamLibrary: () => Promise<SteamArchiveGame[]>;
  openSteamUri: (uri: string, title?: string) => Promise<{ ok: boolean; error?: string }>;
  fetchOpenArchive: (
    source: 'nes' | 'gba' | 'ps1' | 'flash',
    opts: { query: string; category: string; page: number }
  ) => Promise<{ items: BpArchiveRemoteItem[]; total: number; hasMore: boolean }>;
  launchOpenArchiveItem: (
    source: 'nes' | 'gba' | 'ps1' | 'flash',
    item: BpArchiveRemoteItem,
    onProgress?: (text: string) => void
  ) => Promise<void>;
  mountSettingsInto: (host: HTMLElement, tab?: string) => void;
  unmountSettings: () => void;
}

const CONSOLE_ACCENTS: Record<string, string> = {
  nes: 'linear-gradient(135deg, #521414 0%, #1d1514 60%, #100f0e 100%)',
  snes: 'linear-gradient(135deg, #2d1f57 0%, #171426 60%, #100f13 100%)',
  gba: 'linear-gradient(135deg, #1a285c 0%, #13182b 60%, #0f1014 100%)',
  sega: 'linear-gradient(135deg, #102d54 0%, #121b29 60%, #0e1014 100%)',
  ps1: 'linear-gradient(135deg, #263142 0%, #171b22 60%, #101114 100%)',
  ps1_ext: 'linear-gradient(135deg, #133c4a 0%, #141c24 60%, #0e1014 100%)',
  ps2: 'linear-gradient(135deg, #132863 0%, #12172b 60%, #0d0f16 100%)',
  ps3: 'linear-gradient(135deg, #161d3d 0%, #121420 60%, #0c0d12 100%)',
  psp: 'linear-gradient(135deg, #0d3a5c 0%, #111c28 60%, #0d1014 100%)',
  gc: 'linear-gradient(135deg, #351b6b 0%, #191329 60%, #0e0d14 100%)',
  wii: 'linear-gradient(135deg, #13445e 0%, #14212a 60%, #0e1114 100%)',
  wiiu: 'linear-gradient(135deg, #0d3d5c 0%, #121d26 60%, #0d1014 100%)',
  switch: 'linear-gradient(135deg, #631325 0%, #241216 60%, #110d0e 100%)',
  x360: 'linear-gradient(135deg, #144d26 0%, #122117 60%, #0d120f 100%)',
  pc: 'linear-gradient(135deg, #572512 0%, #241611 60%, #110e0d 100%)',
  flash: 'linear-gradient(135deg, #542810 0%, #241812 60%, #110f0e 100%)',
};

const TABS: Array<{ id: BpTabId; label: string }> = [
  { id: 'home', label: 'Ana Sayfa' },
  { id: 'systems', label: 'Sistemler' },
  { id: 'library', label: 'Kütüphane' },
  { id: 'lobby', label: 'Canlı Odalar' },
  { id: 'archives', label: 'Arşivler' },
  { id: 'downloads', label: 'Downloads' },
  { id: 'settings', label: 'Geniş Ekran Ayarları' },
];

export class BigPictureController {
  private bridge: BigPictureHostBridge;
  private active = false;
  private inGameOverlayOpen = false;
  private powerMenuOpen = false;
  private powerMenuIndex = 0;
  private bootTimer: number | null = null;
  private bootStartedAt = 0;
  private bootCanvasStop: (() => void) | null = null;
  private clockTimer: number | null = null;
  private batTimer: number | null = null;
  private ovMetaTimer: number | null = null;
  private ovToastTimer: number | null = null;
  private padRaf: number | null = null;
  private sfxCtx: AudioContext | null = null;

  private activeTab: BpTabId = 'home';
  private selectedSystemId: string | null = null;
  private selectedArchiveSource: string | null = null;
  private archiveCategory = 'all';
  private archiveLetter = '';
  private archiveSteamGames: SteamArchiveGame[] = [];
  private archiveSteamLoaded = false;
  private archiveSteamLimit = 60;
  private archiveRemoteItems: BpArchiveRemoteItem[] = [];
  private archiveRemotePage = 1;
  private archiveRemoteTotal = 0;
  private archiveRemoteHasMore = false;
  private archiveRemoteLoading = false;
  private archiveFetchSeq = 0;
  private archiveSearchTimer: number | null = null;
  private externalRunning = false;
  private pendingSettingsTab: string | undefined = undefined;
  private settingsMounted = false;
  private consoleFilter = 'all';
  private searchQuery = '';
  private focusedIndex = 0;
  private visibleEntries: BpEntry[] = [];
  private saveWidgetSeq = 0;
  private coverHydrateSeq = 0;

  // Background trailer & theme song player state (Steam MP4/HLS + YouTube trailer + OST theme)
  private bgVideoDebounce: number | null = null;
  private bgHls: Hls | null = null;
  private bgRevealTimer: number | null = null;
  private trailerWatchdogTimer: number | null = null;
  private themeWatchdogTimer: number | null = null;
  private ytPlayer: any = null;
  private ytReady = false;
  private ytThemePlayer: any = null;
  private ytThemeReady = false;
  private ytApiLoading = false;
  private activeVideoId = '';
  private activeMp4Url = '';
  private activeThemeVideoId = '';
  private activeMediaHash = '';
  private activeMediaTitle = '';
  private trailerCandidates: string[] = [];
  private trailerCandIdx = 0;
  private trailerStartSec = 0;
  private trailerWantSound = false;
  private trailerVol = 30;
  private themeCandidates: string[] = [];
  private themeCandIdx = 0;
  private themeVol = 30;
  private desiredMediaSeq = 0;
  private desiredVideoId = '';
  private desiredVideoStart = 0;

  private prevPadButtons = new Set<number>();
  private settingsPadNav = new SettingsGamepadNavigator();
  private lastStickMoveMs = 0;
  private lastLaunchAt = 0;
  private searchBarFocused = false;
  private padStyle: 'kb' | 'xbox' | 'ps' = 'kb';

  constructor(bridge: BigPictureHostBridge) {
    this.bridge = bridge;
    this.settingsPadNav.onOpenTextInput = (el) => bigPictureOsk.open(el);
    this.bindDom();
    this.applyLanguage(this.bridge.getSettings().lang);
  }

  public openEmbeddedSettings(tab?: string): void {
    this.pendingSettingsTab = tab;
    this.setTab('settings');
  }

  public isActive(): boolean {
    return this.active;
  }

  public pauseBackgroundMedia(): void {
    this.stopBgVideo();
  }

  private t() {
    return bpTr(this.bridge.getSettings().lang);
  }

  private tx() {
    return bpExtra(this.bridge.getSettings().lang);
  }

  public toggleInGameOverlayFromExternal(): void {
    if (!this.active || !this.bridge.isPlayingView()) return;
    this.toggleInGameOverlay();
  }

  private applyDynamicBoxArtTint(coverUrl: string, backdrop: HTMLElement): void {
    try {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = () => {
        try {
          const c = document.createElement('canvas');
          c.width = 8;
          c.height = 8;
          const ctx = c.getContext('2d');
          if (!ctx) return;
          ctx.drawImage(img, 0, 0, 8, 8);
          const data = ctx.getImageData(0, 0, 8, 8).data;
          let r = 0, g = 0, b = 0, n = 0;
          for (let i = 0; i < data.length; i += 4) {
            r += data[i]; g += data[i + 1]; b += data[i + 2]; n++;
          }
          if (n > 0) {
            r = Math.round(r / n); g = Math.round(g / n); b = Math.round(b / n);
            backdrop.style.setProperty('--bp-dynamic-tint', `rgba(${r},${g},${b},0.34)`);
          }
        } catch {}
      };
      img.src = coverUrl;
    } catch {}
  }

  private async openGameHubModal(entry: BpEntry): Promise<void> {
    document.getElementById('bp-game-hub-modal')?.remove();
    const lang = this.bridge.getSettings().lang;
    const wrap = document.createElement('div');
    wrap.id = 'bp-game-hub-modal';
    wrap.style.cssText =
      'position:fixed;inset:0;z-index:9300;background:rgba(8,8,10,0.82);backdrop-filter:blur(10px);display:flex;align-items:center;justify-content:center;padding:20px;';
    const box = document.createElement('div');
    box.style.cssText =
      'width:min(680px,94vw);max-height:82vh;overflow:auto;background:#161412;border:1px solid rgba(255,255,255,0.16);border-radius:16px;padding:22px;color:#efe9dc;display:flex;flex-direction:column;gap:14px;';
    const head = document.createElement('div');
    head.style.cssText = 'display:flex;justify-content:space-between;align-items:flex-start;gap:12px;';
    const info = document.createElement('div');
    info.innerHTML = `<div style="font:700 11px monospace;color:var(--signal,#ff6a2b);text-transform:uppercase;">${entry.badge}</div><h2 style="margin:2px 0 4px;font-size:22px;"></h2><div class="hint"></div>`;
    info.querySelector('h2')!.textContent = entry.title;
    info.querySelector('.hint')!.textContent = entry.playTimeLabel
      ? `${tr(lang, 'bpHubPlaytime')}: ${entry.playTimeLabel}`
      : entry.subtitle;
    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'btn btn-sm';
    closeBtn.textContent = tr(lang, 'hpdClose');
    closeBtn.onclick = () => wrap.remove();
    head.append(info, closeBtn);
    box.appendChild(head);

    const grid = document.createElement('div');
    grid.style.cssText = 'display:grid;grid-template-columns:1fr 1fr;gap:10px;';
    const cloudCard = document.createElement('div');
    cloudCard.className = 'pc-core-box';
    const gEmail = this.bridge.getSettings().gdriveEmail;
    cloudCard.innerHTML = `<strong>${tr(lang, 'bpHubCloudSaves')}</strong><div class="hint" style="margin-top:4px;">${gEmail ? `${tr(lang, 'bpHubConnected')}: ${gEmail}` : tr(lang, 'bpHubNotConnected')}</div>`;
    const slotCard = document.createElement('div');
    slotCard.className = 'pc-core-box';
    slotCard.innerHTML = `<strong>${tr(lang, 'bpHubSaveSlots')}</strong><div class="hint" style="margin-top:4px;">${tr(lang, 'bpHubLoading')}</div>`;
    if (entry.hash) {
      void this.bridge.listSaveSlotsForHash(entry.hash).then((slots) => {
        slotCard.querySelector('.hint')!.textContent = slots.length
          ? tr(lang, 'bpHubLocalSlotsFmt').replace('{n}', String(slots.length))
          : tr(lang, 'bpHubNoLocalSlots');
      });
    } else {
      slotCard.querySelector('.hint')!.textContent = tr(lang, 'bpHubExternalTitle');
    }
    grid.append(cloudCard, slotCard);
    box.appendChild(grid);

    const lbCard = document.createElement('div');
    lbCard.className = 'pc-core-box';
    lbCard.innerHTML = `<strong>${tr(lang, 'bpHubTop5Lb')}</strong><div class="hint" style="margin-top:6px;">${tr(lang, 'bpHubFetchingLb')}</div>`;
    box.appendChild(lbCard);
    const key = entry.hash || entry.title;
    const srvRaw = (this.bridge.getSettings().serverUrl || '').trim().replace(/\/+$/, '');
    const origin = srvRaw && /^https?:\/\//i.test(srvRaw) ? srvRaw : 'https://mrtcade.online';
    void fetch(`${origin}/api/leaderboards/${encodeURIComponent(key)}`, { cache: 'no-store' })
      .then((r) => r.json())
      .then((d) => {
        const list = Array.isArray(d?.items) ? d.items.slice(0, 5) : [];
        const hintEl = lbCard.querySelector('.hint')!;
        if (!list.length) {
          hintEl.textContent = tr(lang, 'bpHubNoScores');
          return;
        }
        hintEl.innerHTML = list
          .map(
            (it: any, idx: number) =>
              `<div style="display:flex;justify-content:space-between;padding:4px 0;border-bottom:1px solid rgba(255,255,255,0.06);"><span>#${idx + 1} ${String(it.username || tr(lang, 'defaultPlayerName')).replace(/[<>&]/g, '')} (${String(it.tier || 'Bronze')})</span><strong>${Number(it.score || 0).toLocaleString()}</strong></div>`
          )
          .join('');
      })
      .catch(() => {
        lbCard.querySelector('.hint')!.textContent = tr(lang, 'bpHubLbOffline');
      });

    const acts = document.createElement('div');
    acts.style.cssText = 'display:flex;gap:8px;justify-content:flex-end;';
    const playBtn = document.createElement('button');
    playBtn.type = 'button';
    playBtn.className = 'btn btn-sm btn-accent';
    playBtn.textContent = tr(lang, 'bpHubPlayNow');
    playBtn.onclick = () => {
      wrap.remove();
      this.triggerEntry(entry, false);
    };
    acts.appendChild(playBtn);
    box.appendChild(acts);
    wrap.appendChild(box);
    wrap.addEventListener('click', (e) => { if (e.target === wrap) wrap.remove(); });
    document.body.appendChild(wrap);
  }

  public applyVideoSettings(): void {
    const s = this.bridge.getSettings();
    const blurPx = Math.max(2, Math.min(20, Number(s.bpBgVideoBlur ?? 8)));
    document.documentElement.style.setProperty('--bp-vid-blur', `${blurPx}px`);
    this.updateVideoMuteChip();

    if (!s.bpBgVideo) {
      this.stopBgVideo();
      return;
    }
    const mode = s.bpBgMediaMode || 'trailer';
    const wantAudio = Boolean(s.bpBgVideoSound && !s.muted && (s.bpBgVideoVolume ?? 30) > 0);
    const vol = Math.max(0, Math.min(100, Number(s.bpBgVideoVolume ?? 30)));
    const mp4El = this.el<HTMLVideoElement>('bp-bg-mp4');
    if (mp4El && this.activeMp4Url) {
      const mp4Sound = mode === 'trailer' && wantAudio;
      mp4El.muted = !mp4Sound;
      mp4El.volume = mp4Sound ? vol / 100 : 0;
    }
    if (this.ytPlayer && this.ytReady) {
      try {
        const ytSound = mode === 'trailer' && wantAudio;
        if (!ytSound) this.ytPlayer.mute?.();
        else { this.ytPlayer.unMute?.(); this.ytPlayer.setVolume?.(vol); }
      } catch {}
    }
    if (this.ytThemePlayer && this.ytThemeReady) {
      try {
        const themeSound = (mode === 'trailer-theme' || mode === 'theme-only') && wantAudio;
        if (!themeSound) this.ytThemePlayer.mute?.();
        else { this.ytThemePlayer.unMute?.(); this.ytThemePlayer.setVolume?.(vol); }
      } catch {}
    }
    if (this.active && !this.bridge.isPlayingView()) {
      const entry = this.visibleEntries[this.focusedIndex];
      if (entry && (entry.kind === 'local' || entry.kind === 'server')) {
        this.scheduleBgMedia(entry);
      }
    }
  }

  public applyLanguage(lang: AppLang): void {
    const t = bpTr(lang);
    const ex = bpExtra(lang);
    const setText = (sel: string, txt: string) => {
      const node = document.querySelector<HTMLElement>(sel);
      if (node && node.id !== 'bp-root') node.textContent = txt;
    };
    setText('#btn-big-picture span', t.triggerBtn);
    setText('.bp-boot-skip', t.bootSkip);
    setText('.bp-tab[data-bp-tab="home"]', t.tabHome);
    setText('.bp-tab[data-bp-tab="systems"]', tr(lang, 'bpTabSystems'));
    setText('.bp-tab[data-bp-tab="library"]', t.tabLibrary);
    setText('.bp-tab[data-bp-tab="lobby"]', t.tabLobby);
    setText('.bp-tab[data-bp-tab="archives"]', t.tabArchives);
    setText('.bp-tab[data-bp-tab="downloads"] span:first-child', tr(lang, 'bpTabDownloads'));
    setText('.bp-tab[data-bp-tab="settings"]', t.tabSettings);
    setText('#bp-exit-txt', t.exitDesktop);
    setText('#bp-hero-host', t.hostBtn);
    setText('#bp-hero-hub', tr(lang, 'bpGameHub'));
    setText('#bp-ov-speedrun span:last-child', tr(lang, 'bpOvSpeedrun'));
    setText('#bp-hero-vid-tag', ex.tagVideo);
    setText('#bp-ingame-trigger .bp-trigger-lbl', t.ovTrigger);
    setText('.bp-ov-head small', t.ovKicker);
    setText('#bp-ov-resume span:last-child', t.ovResume);
    setText('#bp-ov-room span:last-child', t.ovRoom);
    setText('#bp-drawer-title', t.ovRoom);
    setText('#bp-ov-qsave span:last-child', ex.ovQuickSave);
    setText('#bp-ov-qload span:last-child', ex.ovQuickLoad);
    setText('#bp-ov-saves span:last-child', t.ovSaves);
    setText('#bp-ov-shot span:last-child', t.ovShot);
    setText('#bp-ov-reset span:last-child', t.ovReset);
    setText('#bp-ov-return-bp span:last-child', t.ovReturnBp);
    setText('#bp-ov-exit-desktop', t.ovExitDesktop);
    setText('label[for="bp-ov-filter"]', t.ovFilter);
    setText('label[for="bp-ov-bezel"]', t.ovBezel);
    setText('label[for="bp-ov-aspect"]', ex.ovAspect);
    setText('#bp-ov-aspect option[value="4:3"]', ex.optAspect43);
    setText('#bp-ov-aspect option[value="native"]', ex.optAspectNative);
    setText('#bp-ov-aspect option[value="stretch"]', ex.optAspectStretch);
    const volLbl = document.querySelector<HTMLElement>('.bp-ov-sec .bp-ov-lbl');
    if (volLbl && volLbl.firstChild && volLbl.firstChild.nodeType === Node.TEXT_NODE) {
      volLbl.firstChild.textContent = `${t.ovVol} `;
    }
    setText('#bp-ov-filter option[value="none"]', t.optFilterNone);
    setText('#bp-ov-filter option[value="crt-curve"]', t.optFilterCrt);
    setText('#bp-ov-filter option[value="phosphor"]', t.optFilterPhosphor);
    setText('#bp-ov-filter option[value="gb-lcd"]', t.optFilterLcd);
    setText('#bp-ov-bezel option[value="none"]', t.optBezelNone);
    setText('#bp-ov-bezel option[value="crt-pvm"]', t.optBezelPvm);
    setText('#bp-ov-bezel option[value="gba-handheld"]', t.optBezelGba);
    setText('#bp-ov-bezel option[value="arcade-cabinet"]', t.optBezelArcade);
    setText('label[for="s-bp-boot"]', t.setLblBoot);
    setText('label[for="s-bp-sfx"]', t.setLblSfx);
    setText('label[for="s-bp-autopad"]', t.setLblAutoPad);
    setText('label[for="s-bp-overscan"]', t.setLblOverscan);

    const allFilterBtn = document.querySelector<HTMLElement>('[data-bp-con="all"]');
    if (allFilterBtn) allFilterBtn.textContent = t.allFilter;
    const bpSearch = this.el<HTMLInputElement>('bp-search-input');
    if (bpSearch) bpSearch.placeholder = `${t.tabLibrary}… (Esc)`;

    this.updatePromptBar();
    if (this.active) {
      this.renderCurrentTab();
    }
  }

  private el<T extends HTMLElement = HTMLElement>(id: string): T | null {
    return document.getElementById(id) as T | null;
  }

  private bindDom(): void {
    this.el('btn-big-picture')?.addEventListener('click', () => this.toggle());
    this.el('bp-power-btn')?.addEventListener('click', () => this.openPowerMenu());
    this.el('bp-pm-backdrop')?.addEventListener('click', () => this.closePowerMenu());
    document.querySelectorAll<HTMLButtonElement>('[data-bp-power]').forEach((btn, idx) => {
      btn.addEventListener('mouseenter', () => {
        this.powerMenuIndex = idx;
        this.syncPowerMenuFocus();
      });
      btn.addEventListener('click', () => {
        const act = btn.dataset.bpPower || 'cancel';
        this.executePowerAction(act);
      });
    });
    this.el('bp-ext-kill')?.addEventListener('click', () => {
      void this.bridge.killActiveStationGame();
    });
    this.el('bp-boot')?.addEventListener('click', () => {
      if (performance.now() - this.bootStartedAt > 100) this.finishBoot(true);
    });

    // Top tab clicks
    document.querySelectorAll<HTMLButtonElement>('.bp-tab[data-bp-tab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const tab = btn.dataset.bpTab as BpTabId;
        if (tab) {
          this.playSfx('tab');
          this.setTab(tab);
        }
      });
    });

    // Hero primary action buttons + Favorite + Quick widgets
    this.el('bp-hero-play')?.addEventListener('click', (e) => {
      (e.currentTarget as HTMLElement | null)?.blur?.();
      const entry = this.visibleEntries[this.focusedIndex];
      if (entry) this.triggerEntry(entry, false);
    });
    this.el('bp-hero-host')?.addEventListener('click', (e) => {
      (e.currentTarget as HTMLElement | null)?.blur?.();
      const entry = this.visibleEntries[this.focusedIndex];
      if (entry?.hostAction) this.triggerEntry(entry, true);
    });
    this.el('bp-hero-hub')?.addEventListener('click', (e) => {
      (e.currentTarget as HTMLElement | null)?.blur?.();
      const entry = this.visibleEntries[this.focusedIndex];
      if (entry) void this.openGameHubModal(entry);
    });
    // Steam Deck / Handheld / Android TV detection helper
    try {
      const ua = navigator.userAgent || '';
      const isHandheld = /SteamOS|Valve|Deck|Android TV|AFT|BRAVIA|SHIELD/i.test(ua);
      if (isHandheld) this.el('bp-root')?.classList.add('bp-handheld');
    } catch {}
    this.el('bp-hero-fav')?.addEventListener('click', async (e) => {
      (e.currentTarget as HTMLElement | null)?.blur?.();
      const entry = this.visibleEntries[this.focusedIndex];
      if (!entry?.hash) return;
      this.playSfx('select');
      const next = await this.bridge.toggleFavorite(entry.hash);
      entry.favorite = next;
      const btn = this.el('bp-hero-fav');
      if (btn) {
        btn.innerHTML = svgIcon(next ? 'star-fill' : 'star-outline');
        btn.classList.toggle('on', next);
      }
    });
    this.el('bp-online-pill')?.addEventListener('click', () => {
      this.playSfx('tab');
      this.setTab('lobby');
    });
    document.getElementById('s-bp-layout')?.addEventListener('change', (e) => {
      const v = (e.target as HTMLSelectElement).value as 'ps5' | 'ps3-xmb' | 'ps4-orbis' | 'xbox-dash';
      this.bridge.updateSettings({ bpLayout: v });
      this.applyLayout();
      this.updatePromptBar();
      this.syncFocusVisuals(true);
    });
    this.el('bp-remote-play-btn')?.addEventListener('click', () => {
      this.playSfx('select');
      this.bridge.openRemotePlay();
    });
    this.el('bp-friends-btn')?.addEventListener('click', () => {
      this.playSfx('select');
      this.bridge.openFriendsDrawer();
    });
    this.el('bp-prof-btn')?.addEventListener('click', () => {
      this.playSfx('select');
      this.bridge.openOwnProfile();
    });
    this.el('bp-vid-mute')?.addEventListener('click', () => {
      const s = this.bridge.getSettings();
      this.bridge.updateSettings({ bpBgVideoSound: !s.bpBgVideoSound });
      this.applyVideoSettings();
    });
    const bpSearchInput = this.el<HTMLInputElement>('bp-search-input');
    this.el('btn-bp-search-osk')?.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      if (bpSearchInput) bigPictureOsk.open(bpSearchInput);
    });
    bpSearchInput?.addEventListener('input', () => {
      this.searchQuery = bpSearchInput.value.trim().toLowerCase();
      this.focusedIndex = 0;
      if (this.activeTab === 'archives' && this.selectedArchiveSource) {
        if (this.searchQuery) this.archiveLetter = '';
        this.archiveSteamLimit = 60;
        if (
          this.selectedArchiveSource === 'nes' ||
          this.selectedArchiveSource === 'gba' ||
          this.selectedArchiveSource === 'ps1' ||
          this.selectedArchiveSource === 'flash'
        ) {
          if (this.archiveSearchTimer !== null) clearTimeout(this.archiveSearchTimer);
          this.archiveSearchTimer = window.setTimeout(() => {
            this.archiveSearchTimer = null;
            void this.loadEmbeddedRemoteArchive(false);
          }, 260);
          return;
        }
      }
      this.renderCurrentTab();
    });
    bpSearchInput?.addEventListener('keydown', (e) => {
      if (e.code === 'Escape') {
        e.preventDefault();
        bpSearchInput.value = '';
        this.searchQuery = '';
        if (!(this.activeTab === 'archives' && this.selectedArchiveSource)) {
          this.el('bp-search-wrap')?.classList.add('hidden');
        }
        bpSearchInput.blur();
        if (
          this.activeTab === 'archives' &&
          (this.selectedArchiveSource === 'nes' ||
            this.selectedArchiveSource === 'gba' ||
            this.selectedArchiveSource === 'ps1' ||
            this.selectedArchiveSource === 'flash')
        ) {
          void this.loadEmbeddedRemoteArchive(false);
        } else {
          this.renderCurrentTab();
        }
      }
    });

    // Stop background video when tab/window loses visibility
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) this.stopBgVideo();
    });

    // Live download badge + live Big Picture Downloads tab updates
    downloadManager.subscribe(() => {
      const sum = downloadManager.getSummary();
      const badge = this.el('bp-dl-badge');
      if (badge) {
        if (sum.activeCount > 0) {
          badge.textContent = sum.avgPct > 0 ? `${sum.activeCount} · ${sum.avgPct}%` : String(sum.activeCount);
          badge.classList.remove('hidden');
        } else {
          badge.classList.add('hidden');
        }
      }
      if (this.active && this.activeTab === 'downloads') {
        this.renderBigPictureDownloads();
      }
    });

    // In-Game Quick Overlay Controls
    const closeRoomDrawer = () => {
      if (!document.body.classList.contains('bp-room-drawer')) return;
      document.body.classList.remove('bp-room-drawer');
      if (!this.inGameOverlayOpen) {
        this.bridge.setInputBlocked(false);
        this.bridge.focusGame();
      }
    };
    this.el('bp-ingame-trigger')?.addEventListener('click', () => this.toggleInGameOverlay());
    this.el('bp-ov-close')?.addEventListener('click', () => this.setInGameOverlay(false));
    this.el('bp-ov-resume')?.addEventListener('click', () => this.setInGameOverlay(false));
    this.el('bp-ov-backdrop')?.addEventListener('click', () => this.setInGameOverlay(false));
    this.el('bp-ov-room')?.addEventListener('click', () => {
      this.playSfx('select');
      this.setInGameOverlay(false);
      const next = document.body.classList.toggle('bp-room-drawer');
      this.bridge.setInputBlocked(next);
      if (!next) this.bridge.focusGame();
    });
    this.el('bp-ov-friends')?.addEventListener('click', () => {
      this.playSfx('select');
      this.setInGameOverlay(false);
      this.bridge.openFriendsDrawer();
    });
    this.el('bp-drawer-close')?.addEventListener('click', () => {
      this.playSfx('back');
      closeRoomDrawer();
    });
    this.el('bp-drawer-backdrop')?.addEventListener('click', () => {
      this.playSfx('back');
      closeRoomDrawer();
    });
    this.el('bp-ov-qsave')?.addEventListener('click', async () => {
      this.playSfx('select');
      const ok = await this.bridge.quickSave();
      if (ok) this.showOvToast(this.tx().ovSaved);
    });
    this.el('bp-ov-qload')?.addEventListener('click', async () => {
      this.playSfx('select');
      const ok = await this.bridge.quickLoad();
      if (ok) {
        this.showOvToast(this.tx().ovLoaded);
        window.setTimeout(() => this.setInGameOverlay(false), 320);
      }
    });

    this.el('bp-ov-saves')?.addEventListener('click', () => {
      this.setInGameOverlay(false);
      this.bridge.openSaveSlots();
    });
    this.el('bp-ov-shot')?.addEventListener('click', () => {
      this.playSfx('select');
      this.bridge.takeScreenshot();
    });
    this.el('bp-ov-reset')?.addEventListener('click', () => {
      this.playSfx('select');
      this.setInGameOverlay(false);
      this.bridge.resetGame();
    });
    this.el('bp-ov-return-bp')?.addEventListener('click', () => {
      this.playSfx('back');
      this.setInGameOverlay(false);
      this.bridge.returnToHub();
      this.showMainSurface();
    });
    this.el('bp-ov-exit-desktop')?.addEventListener('click', () => {
      this.setInGameOverlay(false);
      this.exit();
    });

    const ovVol = this.el<HTMLInputElement>('bp-ov-vol');
    ovVol?.addEventListener('input', () => {
      const v = Number(ovVol.value);
      this.bridge.updateSettings({ volume: v, muted: v === 0 });
      const out = this.el('bp-ov-vol-out');
      if (out) out.textContent = v === 0 ? this.t().ovMuted : `%${v}`;
    });
    const ovFilter = this.el<HTMLSelectElement>('bp-ov-filter');
    ovFilter?.addEventListener('change', () => {
      this.bridge.updateSettings({ videoFilter: ovFilter.value as VideoFilterMode });
    });
    const ovBezel = this.el<HTMLSelectElement>('bp-ov-bezel');
    ovBezel?.addEventListener('change', () => {
      this.bridge.updateSettings({ bezel: ovBezel.value as BezelMode });
    });
    const ovAspect = this.el<HTMLSelectElement>('bp-ov-aspect');
    ovAspect?.addEventListener('change', () => {
      this.bridge.updateSettings({ aspect: ovAspect.value as AppSettings['aspect'] });
    });

    // Global keyboard bindings for Big Picture (F10 toggle, Shift+Tab in-game overlay, arrows/Enter/Esc)
    window.addEventListener('keydown', (e) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;

      if (e.code === 'F10') {
        e.preventDefault();
        this.toggle();
        return;
      }

      if (!this.active) return;

      // Never hijack keys while a native modal dialog, Friends Drawer, or Steam Profile Modal is open
      if (document.querySelector('dialog[open]')) return;
      const frdOpen = !document.getElementById('friends-drawer-wrap')?.classList.contains('hidden');
      const spfOpen = !document.getElementById('steam-profile-modal')?.classList.contains('hidden');
      if (frdOpen || spfOpen) return;

      // Boot skip on intentional Space / Enter / Escape after 350ms grace period (ignore F11/F10/modifiers)
      const bootEl = this.el('bp-boot');
      if (bootEl && !bootEl.classList.contains('hidden')) {
        if (e.code === 'Space' || e.code === 'Enter' || e.code === 'Escape') {
          e.preventDefault();
          if (performance.now() - this.bootStartedAt > 350) {
            this.finishBoot(true);
          }
        }
        return;
      }

      // Close Room / Netplay side drawer with Esc
      if (e.code === 'Escape' && document.body.classList.contains('bp-room-drawer')) {
        e.preventDefault();
        this.playSfx('back');
        document.body.classList.remove('bp-room-drawer');
        if (!this.inGameOverlayOpen) {
          this.bridge.setInputBlocked(false);
          this.bridge.focusGame();
        }
        return;
      }

      // Shift+Tab toggles in-game quick overlay when playing
      if (e.shiftKey && e.code === 'Tab' && this.bridge.isPlayingView()) {
        e.preventDefault();
        this.toggleInGameOverlay();
        return;
      }

      // Quick search inside Big Picture main surface with "/" or Ctrl+F
      if (
        !this.bridge.isPlayingView() &&
        !this.inGameOverlayOpen &&
        (e.key === '/' || ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'f'))
      ) {
        e.preventDefault();
        this.activateBpSearch(false);
        return;
      }

      // If in-game and overlay closed, don't hijack gameplay keys!
      if (this.bridge.isPlayingView() && !this.inGameOverlayOpen) {
        return;
      }

      if (this.inGameOverlayOpen) {
        const focusables = Array.from(
          document.querySelectorAll<HTMLElement>(
            '.bp-ov-tile, #bp-ov-vol, #bp-ov-filter, #bp-ov-bezel, #bp-ov-aspect, #bp-ov-exit-desktop'
          )
        );
        if (e.code === 'Escape') {
          e.preventDefault();
          this.setInGameOverlay(false);
        } else if (e.code === 'ArrowRight' || e.code === 'ArrowDown') {
          e.preventDefault();
          const cur = focusables.indexOf(document.activeElement as HTMLElement);
          const next = focusables[(cur + 1 + focusables.length) % focusables.length];
          next?.focus();
          this.playSfx('move');
        } else if (e.code === 'ArrowLeft' || e.code === 'ArrowUp') {
          e.preventDefault();
          const cur = focusables.indexOf(document.activeElement as HTMLElement);
          const prev = focusables[(cur - 1 + focusables.length) % focusables.length];
          prev?.focus();
          this.playSfx('move');
        }
        return;
      }

      // Power / Quick Actions Menu captures navigation while open
      if (this.powerMenuOpen) {
        if (e.code === 'ArrowDown') {
          e.preventDefault();
          this.movePowerMenuFocus(1);
        } else if (e.code === 'ArrowUp') {
          e.preventDefault();
          this.movePowerMenuFocus(-1);
        } else if (e.code === 'Enter' || e.code === 'Space') {
          e.preventDefault();
          const items = this.getPowerMenuItems();
          const act = items[this.powerMenuIndex]?.dataset.bpPower || 'cancel';
          this.executePowerAction(act);
        } else if (e.code === 'Escape' || e.code === 'Backspace') {
          e.preventDefault();
          this.playSfx('back');
          this.closePowerMenu();
        }
        return;
      }

      // When embedded Settings or Downloads tab is active, allow Q/E/Esc tab nav and smooth keyboard scrolling!
      if (this.activeTab === 'settings' || this.activeTab === 'downloads') {
        if (e.code === 'KeyE') {
          e.preventDefault();
          this.cycleTab(1);
        } else if (e.code === 'KeyQ') {
          e.preventDefault();
          this.cycleTab(-1);
        } else if (e.code === 'Escape') {
          e.preventDefault();
          this.playSfx('back');
          this.setTab('home');
        } else if (this.activeTab === 'settings') {
          const body = document.querySelector<HTMLElement>('#bp-settings-host .dlg-body.ps-content');
          if (body) {
            if (e.code === 'PageDown') {
              e.preventDefault();
              body.scrollTop += 360;
            } else if (e.code === 'PageUp') {
              e.preventDefault();
              body.scrollTop -= 360;
            } else if (e.code === 'ArrowDown') {
              e.preventDefault();
              body.scrollTop += 96;
            } else if (e.code === 'ArrowUp') {
              e.preventDefault();
              body.scrollTop -= 96;
            }
          }
        }
        return;
      }

      // Inside A–Z Steam/Catalog/Key embedded Archives: direct A–Z / 0–9 keyboard letter jump!
      const inAlphaArchive =
        this.activeTab === 'archives' &&
        (this.selectedArchiveSource === 'steam' ||
          this.selectedArchiveSource === 'custom' ||
          Boolean(this.selectedArchiveSource?.startsWith('key:')));
      if (inAlphaArchive && !e.ctrlKey && !e.metaKey && !e.altKey) {
        if (/^[a-zA-Z]$/.test(e.key)) {
          e.preventDefault();
          this.jumpToArchiveLetter(e.key.toUpperCase());
          return;
        }
        if (/^[0-9#]$/.test(e.key)) {
          e.preventDefault();
          this.jumpToArchiveLetter('#');
          return;
        }
      }

      // Main Big Picture Surface Navigation (layout-aware: PS3 XMB uses Up/Down for games, Left/Right for categories!)
      const isXmb = this.getActiveLayout() === 'ps3-xmb';
      const inSearchTab =
        this.activeTab === 'library' || (this.activeTab === 'archives' && Boolean(this.selectedArchiveSource));
      if (isXmb) {
        if (e.code === 'ArrowDown') {
          e.preventDefault();
          if (this.searchBarFocused) this.setSearchBarFocused(false);
          else this.moveFocus(1);
        } else if (e.code === 'ArrowUp') {
          e.preventDefault();
          if (inSearchTab && this.focusedIndex === 0) {
            this.activateBpSearch(false);
          } else {
            this.moveFocus(-1);
          }
        } else if (e.code === 'ArrowRight' || e.code === 'KeyE' || e.code === 'PageDown') {
          e.preventDefault();
          this.cycleTab(1);
        } else if (e.code === 'ArrowLeft' || e.code === 'KeyQ' || e.code === 'PageUp') {
          e.preventDefault();
          this.cycleTab(-1);
        }
      } else if (e.code === 'ArrowRight') {
        e.preventDefault();
        this.moveFocus(1);
      } else if (e.code === 'ArrowLeft') {
        e.preventDefault();
        this.moveFocus(-1);
      } else if (e.code === 'ArrowDown') {
        e.preventDefault();
        if (this.searchBarFocused) this.setSearchBarFocused(false);
        else this.moveFocus(4);
      } else if (e.code === 'ArrowUp') {
        e.preventDefault();
        if (inSearchTab && this.focusedIndex < 4) {
          this.activateBpSearch(false);
        } else {
          this.moveFocus(-4);
        }
      } else if (e.code === 'KeyE' || e.code === 'PageDown') {
        e.preventDefault();
        this.cycleTab(1);
      } else if (e.code === 'KeyQ' || e.code === 'PageUp') {
        e.preventDefault();
        this.cycleTab(-1);
      }
      if (e.code === 'Enter' || e.code === 'Space') {
        e.preventDefault();
        e.stopPropagation();
        (document.activeElement as HTMLElement | null)?.blur?.();
        const entry = this.visibleEntries[this.focusedIndex];
        if (entry) this.triggerEntry(entry, false);
      } else if (e.code === 'KeyX') {
        const entry = this.visibleEntries[this.focusedIndex];
        if (entry?.hostAction) {
          e.preventDefault();
          this.triggerEntry(entry, true);
        }
      } else if (e.code === 'Escape' || e.code === 'Backspace') {
        e.preventDefault();
        this.playSfx('back');
        if (this.activeTab === 'archives' && this.selectedArchiveSource) {
          if (e.code === 'Backspace' && this.archiveLetter) {
            this.jumpToArchiveLetter('');
          } else {
            this.closeEmbeddedArchive();
          }
        } else if (this.activeTab === 'systems' && this.selectedSystemId) {
          this.selectedSystemId = null;
          this.focusedIndex = 0;
          this.renderCurrentTab();
        } else {
          this.openPowerMenu();
        }
      }
    });

    // Prevent Space/Enter keyup on focused buttons from firing a second synthetic click in Big Picture
    window.addEventListener('keyup', (e) => {
      if (!this.active || this.bridge.isPlayingView() || this.inGameOverlayOpen) return;
      if (document.querySelector('dialog[open]')) return;
      if (e.code === 'Space' || e.code === 'Enter') {
        e.preventDefault();
      }
    });
  }

  private triggerEntry(entry: BpEntry, asHost: boolean): void {
    const now = performance.now();
    // Guard against double-click / Space+click / gamepad bounce firing two concurrent game boots
    if ((entry.kind === 'local' || entry.kind === 'server' || entry.kind === 'room') && now - this.lastLaunchAt < 650) {
      return;
    }
    if (entry.kind === 'local' || entry.kind === 'server' || entry.kind === 'room') {
      this.lastLaunchAt = now;
    }
    this.playSfx('select');
    if (asHost && entry.hostAction) entry.hostAction();
    else entry.action();
  }

  public toggle(): void {
    if (this.active) this.exit();
    else void this.enter();
  }

  public async enter(): Promise<void> {
    if (this.active) return;
    // Close any running desktop game before entering Big Picture main surface so nothing runs underneath
    if (this.bridge.isPlayingView()) {
      this.bridge.returnToHub();
    }
    this.active = true;
    document.body.classList.add('bp-active');
    this.applyOverscan();
    this.applyVideoSettings();

    const root = this.el('bp-root');
    root?.classList.remove('hidden');

    // Request native Rust fullscreen (Tauri), native Windows EXE F11 fullscreen, or browser fullscreen cleanly
    // Wait for EXE fullscreen before playing the boot animation so it renders at true native resolution from frame 0.
    try {
      const tauriInv = (window as any).__TAURI_INTERNALS__?.invoke;
      const mode = new URLSearchParams(window.location.search).get('mode');
      if (typeof tauriInv === 'function') {
        void tauriInv('set_fullscreen', { enabled: true }).catch(() => {});
      } else if (mode === 'exe') {
        const ctrl = new AbortController();
        const tId = window.setTimeout(() => ctrl.abort(), 650);
        await fetch('/api/window-fullscreen?enabled=1', { method: 'POST', signal: ctrl.signal }).catch(() => {});
        clearTimeout(tId);
      } else if (!document.fullscreenElement && document.documentElement.requestFullscreen) {
        try {
          await document.documentElement.requestFullscreen();
        } catch {
          // Browsers block fullscreen on auto-boot before user gesture — enter fullscreen on first tap/key
          const onFirstGesture = () => {
            if (this.active && !document.fullscreenElement) {
              void document.documentElement.requestFullscreen?.().catch(() => {});
            }
          };
          window.addEventListener('pointerdown', onFirstGesture, { once: true, capture: true });
          window.addEventListener('keydown', onFirstGesture, { once: true, capture: true });
        }
      }
    } catch {}

    document.documentElement.classList.remove('bp-autoboot-cover');

    this.syncProfileAndClock();
    void this.refreshBatteryHud();
    if (this.clockTimer !== null) clearInterval(this.clockTimer);
    this.clockTimer = window.setInterval(() => this.syncProfileAndClock(), 5000);
    if (this.batTimer !== null) clearInterval(this.batTimer);
    this.batTimer = window.setInterval(() => void this.refreshBatteryHud(), 12_000);

    const s = this.bridge.getSettings();
    if (s.bpBootAnim) {
      this.startBootSequence();
    } else {
      this.finishBoot(false);
    }

    // Render local games & start controller polling IMMEDIATELY (zero network block on boot)
    this.renderCurrentTab();
    this.startGamepadPolling();
    void this.bridge.refreshData().then(() => {
      if (this.active) this.renderCurrentTab();
    });
  }

  public exit(): void {
    if (!this.active) return;
    if (bigPictureOsk.isOpen()) bigPictureOsk.close(false);
    this.setSearchBarFocused(false);
    this.active = false;
    this.inGameOverlayOpen = false;
    this.detachEmbeddedSettings();
    this.stopBgVideo();
    this.stopOvMetaTimer();
    this.bridge.setInputBlocked(false);
    document.documentElement.classList.remove('bp-autoboot-cover');
    document.body.classList.remove('bp-active', 'bp-playing', 'bp-room-drawer');
    this.el('bp-root')?.classList.add('hidden');
    this.el('bp-boot')?.classList.add('hidden');
    this.el('bp-ingame-overlay')?.classList.add('hidden');
    this.el('bp-ingame-trigger')?.classList.add('hidden');

    if (this.bootTimer !== null) {
      clearTimeout(this.bootTimer);
      this.bootTimer = null;
    }
    if (this.bootCanvasStop) {
      this.bootCanvasStop();
      this.bootCanvasStop = null;
    }
    if (this.clockTimer !== null) {
      clearInterval(this.clockTimer);
      this.clockTimer = null;
    }
    if (this.batTimer !== null) {
      clearInterval(this.batTimer);
      this.batTimer = null;
    }
    if (this.padRaf !== null) {
      cancelAnimationFrame(this.padRaf);
      this.padRaf = null;
    }
    try {
      const tauriInv = (window as any).__TAURI_INTERNALS__?.invoke;
      const mode = new URLSearchParams(window.location.search).get('mode');
      if (typeof tauriInv === 'function') {
        void tauriInv('set_fullscreen', { enabled: false }).catch(() => {});
      } else {
        if (mode === 'exe') {
          void fetch('/api/window-fullscreen?enabled=0', { method: 'POST' }).catch(() => {});
        }
        if (document.fullscreenElement) {
          void document.exitFullscreen().catch(() => {});
        }
      }
    } catch {}
  }

  public onViewChanged(view: 'hub' | 'play'): void {
    if (!this.active) return;
    if (view === 'play') {
      this.detachEmbeddedSettings();
      this.stopBgVideo();
      document.body.classList.add('bp-playing');
      this.el('bp-root')?.classList.add('hidden');
      this.el('bp-ingame-trigger')?.classList.remove('hidden');
      this.setInGameOverlay(false);
    } else {
      this.showMainSurface();
    }
  }

  private getActiveLayout(): 'ps5' | 'ps3-xmb' | 'ps4-orbis' | 'xbox-dash' {
    const raw = String(this.bridge.getSettings().bpLayout || 'ps5');
    if (raw === 'ps3-xmb' || raw === 'ps4-orbis' || raw === 'xbox-dash') return raw;
    return 'ps5';
  }

  public applyLayout(): void {
    const layout = this.getActiveLayout();
    const root = this.el('bp-root');
    if (root) {
      root.dataset.bpLayout = layout;
      root.dataset.bpTab = this.activeTab;
    }
    const ov = this.el('bp-ingame-overlay');
    if (ov) ov.dataset.bpLayout = layout;
  }

  private getPowerMenuItems(): HTMLButtonElement[] {
    return Array.from(document.querySelectorAll<HTMLButtonElement>('#bp-power-menu [data-bp-power]'));
  }

  private syncPowerMenuFocus(): void {
    const items = this.getPowerMenuItems();
    if (!items.length) return;
    this.powerMenuIndex = ((this.powerMenuIndex % items.length) + items.length) % items.length;
    items.forEach((btn, i) => btn.classList.toggle('focused', i === this.powerMenuIndex));
  }

  public openPowerMenu(): void {
    const el = this.el('bp-power-menu');
    if (!el) {
      this.exit();
      return;
    }
    this.powerMenuOpen = true;
    this.powerMenuIndex = 0;
    el.classList.remove('hidden');
    this.syncPowerMenuFocus();
    this.playSfx('select');
  }

  public closePowerMenu(): void {
    this.powerMenuOpen = false;
    this.el('bp-power-menu')?.classList.add('hidden');
  }

  private movePowerMenuFocus(delta: number): void {
    const items = this.getPowerMenuItems();
    if (!items.length) return;
    this.powerMenuIndex = ((this.powerMenuIndex + delta) % items.length + items.length) % items.length;
    this.syncPowerMenuFocus();
    this.playSfx('move');
  }

  private executePowerAction(action: string): void {
    this.playSfx(action === 'cancel' ? 'back' : 'select');
    this.closePowerMenu();
    if (action === 'normal') {
      this.exit();
    } else if (action === 'minimize') {
      this.pauseBackgroundMedia();
      void this.bridge.minimizeApp?.();
    } else if (action === 'account') {
      void this.bridge.switchAccountOrSignOut?.();
    } else if (action === 'exit') {
      this.pauseBackgroundMedia();
      void this.bridge.closeApp?.();
    }
  }

  private renderActivityCards(entry: BpEntry | undefined): void {
    const host = this.el('bp-activity-cards');
    if (!host) return;
    if (!entry || (entry.kind !== 'local' && entry.kind !== 'server')) {
      host.classList.add('hidden');
      host.innerHTML = '';
      return;
    }
    host.classList.remove('hidden');
    host.innerHTML = '';

    let bestScore = '—';
    try {
      const raw = localStorage.getItem('mrtcade.highscores.v1');
      if (raw) {
        const arr = JSON.parse(raw);
        if (Array.isArray(arr)) {
          const hit = arr.find(
            (x: any) => String(x?.game || '').toLowerCase() === entry.title.toLowerCase()
          );
          if (hit && Number(hit.score) > 0) bestScore = Number(hit.score).toLocaleString();
        }
      }
    } catch {}

    const roomsCount = this.bridge.getLobbyRooms().length;
    const mkCard = (kicker: string, val: string, sub: string, onClick?: () => void) => {
      const card = document.createElement(onClick ? 'button' : 'div');
      if (card instanceof HTMLButtonElement) card.type = 'button';
      card.className = 'bp-act-card' + (onClick ? ' clickable' : '');
      const k = document.createElement('small');
      k.textContent = kicker;
      const v = document.createElement('strong');
      v.textContent = val;
      const s = document.createElement('span');
      s.textContent = sub;
      card.append(k, v, s);
      if (onClick) card.addEventListener('click', onClick);
      host.appendChild(card);
    };

    mkCard('HIGH SCORE', bestScore, bestScore === '—' ? 'Play to set a record' : 'Personal best');
    mkCard('PLAYTIME', entry.playTimeLabel || (entry.kind === 'local' ? 'Cached' : 'Server'), entry.badge);
    if (entry.hostAction) {
      mkCard('NETPLAY', `${roomsCount} Live`, 'Start P2P Lobby', () => this.triggerEntry(entry, true));
    } else {
      mkCard('LIVE ROOMS', `${roomsCount} Active`, 'Open Lobby Browser', () => this.setTab('lobby'));
    }
  }

  private showMainSurface(): void {
    if (!this.active) return;
    document.body.classList.remove('bp-playing', 'bp-room-drawer');
    this.el('bp-root')?.classList.remove('hidden');
    this.el('bp-ingame-trigger')?.classList.add('hidden');
    this.applyLayout();
    this.setInGameOverlay(false);
    this.renderCurrentTab();
  }

  public applyOverscan(): void {
    const pct = Math.max(0, Math.min(8, Number(this.bridge.getSettings().bpOverscan || 0)));
    document.documentElement.style.setProperty('--bp-overscan', `${pct}vmin`);
  }

  public previewIntro(styleOverride?: string): void {
    const root = this.el('bp-root');
    if (!root) return;
    const wasHidden = root.classList.contains('hidden');
    if (wasHidden) {
      root.classList.remove('hidden');
    }
    this.startBootSequence(styleOverride, wasHidden);
  }

  private startBootSequence(styleOverride?: string, hideRootAfter = false): void {
    const boot = this.el('bp-boot');
    if (!boot) return;
    const rawStyle = styleOverride || this.bridge.getSettings().bpBootStyle || 'neon-core';
    const style = rawStyle === 'steam-pulse' || rawStyle === 'mario-kingdom' ? 'neon-core' : rawStyle;
    const customPack = getCustomIntroByStyleId(style);
    const visualStyle = customPack ? (customPack.baseStyle || 'neon-core') : style;

    boot.dataset.style = visualStyle;
    // Reset custom overrides first
    boot.style.removeProperty('--intro-bg');
    boot.style.removeProperty('--intro-accent');
    boot.style.removeProperty('--intro-accent2');
    boot.style.removeProperty('--intro-text');
    delete boot.dataset.layerRings;
    delete boot.dataset.layerBeam;
    delete boot.dataset.layerNebula;
    delete boot.dataset.layerGrid;
    delete boot.dataset.layerParticles;
    delete boot.dataset.layerScanlines;
    delete boot.dataset.layerBar;
    delete boot.dataset.hideEmblem;

    const builtinMeta = BUILTIN_INTROS.find((b) => b.id === style);
    const activeSandboxPack = customPack && isSandboxIntroPack(customPack) ? customPack : null;

    if (activeSandboxPack) {
      boot.dataset.hideEmblem = activeSandboxPack.hideDefaultEmblem !== false ? '1' : '0';
      boot.style.setProperty('--intro-bg', activeSandboxPack.palette.bg);
    } else if (builtinMeta?.hideDefaultEmblem) {
      boot.dataset.hideEmblem = '1';
    }

    const subEl = this.el('bp-boot-sub');
    if (customPack) {
      boot.style.setProperty('--intro-bg', customPack.palette.bg);
      boot.style.setProperty('--intro-accent', customPack.palette.accent);
      if (customPack.palette.accent2) boot.style.setProperty('--intro-accent2', customPack.palette.accent2);
      if (customPack.palette.text) boot.style.setProperty('--intro-text', customPack.palette.text);
      if (customPack.layers) {
        if (customPack.layers.rings !== undefined) boot.dataset.layerRings = customPack.layers.rings ? '1' : '0';
        if (customPack.layers.beam !== undefined) boot.dataset.layerBeam = customPack.layers.beam ? '1' : '0';
        if (customPack.layers.nebula !== undefined) boot.dataset.layerNebula = customPack.layers.nebula ? '1' : '0';
        if (customPack.layers.grid !== undefined) boot.dataset.layerGrid = customPack.layers.grid ? '1' : '0';
        if (customPack.layers.particles !== undefined) boot.dataset.layerParticles = customPack.layers.particles ? '1' : '0';
        if (customPack.layers.scanlines !== undefined) boot.dataset.layerScanlines = customPack.layers.scanlines ? '1' : '0';
        if (customPack.layers.progressBar !== undefined) boot.dataset.layerBar = customPack.layers.progressBar ? '1' : '0';
      }
      if (subEl) subEl.textContent = customPack.subtitle || `${customPack.name.toUpperCase()} · ${customPack.author.toUpperCase()}`;
    } else if (subEl) {
      subEl.textContent = 'BIG PICTURE · TV ARCADE MODE';
    }

    boot.dataset.previewOnly = hideRootAfter ? '1' : '0';
    this.bootStartedAt = performance.now();
    boot.classList.remove('hidden', 'bp-boot-fade');
    void boot.offsetWidth; // restart CSS animation cleanly

    if (this.bootCanvasStop) {
      this.bootCanvasStop();
      this.bootCanvasStop = null;
    }
    const canvasEl = this.el<HTMLCanvasElement>('bp-boot-canvas');
    if (activeSandboxPack) {
      if (canvasEl) canvasEl.classList.add('hidden');
      const s = this.bridge.getSettings();
      const vol = s.muted ? 0 : s.volume;
      this.bootCanvasStop = mountSandboxIntro(boot, activeSandboxPack, vol, () => {
        this.finishBoot(false);
      });
    } else {
      const canvasEffect: IntroCanvasEffect = customPack
        ? (customPack.canvasEffect || 'none')
        : (builtinMeta?.canvasEffect || 'none');
      if (canvasEl) {
        const acc = customPack?.palette.accent || getComputedStyle(document.documentElement).getPropertyValue('--signal').trim() || '#ff6a2b';
        const acc2 = customPack?.palette.accent2 || '#4c8bf5';
        this.bootCanvasStop = startIntroCanvas(canvasEl, canvasEffect, acc, acc2);
      }
    }

    this.playBootChime(style, customPack);
    if (this.bootTimer !== null) clearTimeout(this.bootTimer);
    const dur = activeSandboxPack
      ? activeSandboxPack.durationMs
      : customPack
        ? customPack.durationMs
        : builtinMeta
          ? builtinMeta.durationMs
          : 2400;
    this.bootTimer = window.setTimeout(() => this.finishBoot(false), dur);
  }

  private finishBoot(instant: boolean): void {
    if (this.bootTimer !== null) {
      clearTimeout(this.bootTimer);
      this.bootTimer = null;
    }
    const stopCanvas = () => {
      if (this.bootCanvasStop) {
        this.bootCanvasStop();
        this.bootCanvasStop = null;
      }
    };
    const boot = this.el('bp-boot');
    if (!boot || boot.classList.contains('hidden')) {
      stopCanvas();
      return;
    }
    const hideRoot = boot.dataset.previewOnly === '1' && !this.active;
    if (instant) {
      stopCanvas();
      boot.classList.add('hidden');
      if (hideRoot) this.el('bp-root')?.classList.add('hidden');
      return;
    }
    boot.classList.add('bp-boot-fade');
    window.setTimeout(() => {
      stopCanvas();
      boot.classList.add('hidden');
      boot.classList.remove('bp-boot-fade');
      if (hideRoot) this.el('bp-root')?.classList.add('hidden');
    }, 340);
  }

  private setSearchBarFocused(on: boolean): void {
    this.searchBarFocused = on;
    const wrap = this.el('bp-search-wrap');
    if (wrap) {
      if (on) wrap.classList.remove('hidden');
      wrap.classList.toggle('focused', on);
    }
    const cards = document.querySelectorAll<HTMLElement>('#bp-carousel .bp-card');
    if (on) {
      cards.forEach((c) => c.classList.remove('focused'));
    } else if (cards[this.focusedIndex]) {
      cards[this.focusedIndex].classList.add('focused');
    }
  }

  private activateBpSearch(openOsk: boolean): void {
    const lang = this.bridge.getSettings().lang;
    if (this.activeTab === 'settings') {
      const sInp = document.querySelector<HTMLInputElement>('#bp-settings-host #settings-search-input');
      if (sInp) {
        sInp.focus();
        if (openOsk) {
          bigPictureOsk.open(sInp, { title: tr(lang, 'bpSearchSettings') });
        }
      }
      return;
    }
    const wrap = this.el('bp-search-wrap');
    const sInp = this.el<HTMLInputElement>('bp-search-input');
    if (wrap && sInp) {
      wrap.classList.remove('hidden');
      this.setSearchBarFocused(true);
      sInp.focus();
      if (openOsk) {
        bigPictureOsk.open(sInp, {
          title: tr(lang, this.activeTab === 'archives' ? 'bpSearchArchives' : 'bpSearchLibrary'),
        });
      }
      this.playSfx('select');
    }
  }

  public setTab(tab: BpTabId): void {
    this.setSearchBarFocused(false);
    this.activeTab = tab;
    const root = this.el('bp-root');
    if (root) root.dataset.bpTab = tab;
    if (tab !== 'systems') this.selectedSystemId = null;
    if (tab !== 'archives') {
      this.selectedArchiveSource = null;
      this.archiveLetter = '';
    }
    this.focusedIndex = 0;
    document.querySelectorAll<HTMLButtonElement>('.bp-tab[data-bp-tab]').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.bpTab === tab);
    });
    if (tab === 'lobby') {
      void this.bridge.refreshData().then(() => this.renderCurrentTab());
    }
    this.renderCurrentTab();
  }

  private getArchiveTitleLetters(title: string): string[] {
    const cleaned = String(title || '').replace(/^[^a-zA-Z0-9]+/, '');
    const ch = cleaned.charAt(0).toUpperCase();
    const first = ch >= 'A' && ch <= 'Z' ? ch : '#';
    const out = [first];
    // Also match letter after leading "The ", "A ", "An " (so "W" finds "The Witcher: Enhanced Edition")
    const noArt = cleaned.replace(/^(the|a|an)\s+/i, '');
    if (noArt !== cleaned && noArt.length > 0) {
      const ch2 = noArt.charAt(0).toUpperCase();
      const second = ch2 >= 'A' && ch2 <= 'Z' ? ch2 : '#';
      if (second !== first) out.push(second);
    }
    return out;
  }

  private renderBigPictureDownloads(): void {
    const host = this.el('bp-downloads-host');
    if (!host) return;
    renderDownloadListInto(host, {
      showHeader: true,
      onPlaySteam: (appId, title) => {
        void this.bridge.openSteamUri(`steam://rungameid/${appId}`, title);
      },
      onPlayRom: (hash) => {
        void this.bridge.launchLocalHash(hash, false);
      },
      onOpenSteamDownloads: () => {
        void this.bridge.openSteamUri('steam://open/downloads', 'Steam Downloads');
      },
    });
  }

  private closeEmbeddedArchive(): void {
    this.setSearchBarFocused(false);
    this.selectedArchiveSource = null;
    this.archiveLetter = '';
    this.searchQuery = '';
    const inp = this.el<HTMLInputElement>('bp-search-input');
    if (inp) inp.value = '';
    this.el('bp-search-wrap')?.classList.add('hidden');
    this.focusedIndex = 0;
    this.renderCurrentTab();
  }

  private openEmbeddedArchive(source: string): void {
    this.setSearchBarFocused(false);
    this.selectedArchiveSource = source;
    this.archiveLetter = '';
    this.archiveSteamLimit = 60;
    this.searchQuery = '';
    const inp = this.el<HTMLInputElement>('bp-search-input');
    if (inp) inp.value = '';
    this.archiveCategory =
      source === 'flash' ? 'popular-2p' : source === 'ps1' ? 'homebrew' : 'all';
    this.focusedIndex = 0;
    if (source === 'steam') {
      this.renderCurrentTab();
      if (!this.archiveSteamLoaded) {
        void this.bridge.fetchOwnedSteamLibrary().then((games) => {
          this.archiveSteamGames = games;
          this.archiveSteamLoaded = true;
          if (this.active && this.activeTab === 'archives' && this.selectedArchiveSource === 'steam') {
            this.renderCurrentTab();
          }
        });
      }
      return;
    }
    if (source === 'nes' || source === 'gba' || source === 'ps1' || source === 'flash') {
      this.archiveRemoteItems = [];
      this.archiveRemotePage = 1;
      this.archiveRemoteHasMore = false;
      this.renderCurrentTab();
      void this.loadEmbeddedRemoteArchive(false);
      return;
    }
    this.renderCurrentTab();
  }

  private async loadEmbeddedRemoteArchive(append: boolean): Promise<void> {
    const src = this.selectedArchiveSource;
    if (src !== 'nes' && src !== 'gba' && src !== 'ps1' && src !== 'flash') return;
    const seq = ++this.archiveFetchSeq;
    this.archiveRemoteLoading = true;
    const page = append ? this.archiveRemotePage + 1 : 1;
    if (!append) {
      this.archiveRemoteItems = [];
      this.archiveRemotePage = 1;
      this.renderCurrentTab();
    }
    try {
      const res = await this.bridge.fetchOpenArchive(src, {
        query: this.searchQuery,
        category: this.archiveCategory,
        page,
      });
      if (seq !== this.archiveFetchSeq || !this.active || this.selectedArchiveSource !== src) return;
      this.archiveRemotePage = page;
      this.archiveRemoteTotal = res.total;
      this.archiveRemoteHasMore = res.hasMore;
      this.archiveRemoteItems = append ? [...this.archiveRemoteItems, ...res.items] : res.items;
    } catch {
      if (seq !== this.archiveFetchSeq) return;
    } finally {
      if (seq === this.archiveFetchSeq) {
        this.archiveRemoteLoading = false;
        this.renderCurrentTab();
      }
    }
  }

  private jumpToArchiveLetter(letter: string): void {
    this.archiveLetter = this.archiveLetter === letter ? '' : letter;
    this.archiveSteamLimit = 60;
    this.focusedIndex = 0;
    if (this.archiveCategory === 'most-played' && this.archiveLetter) {
      this.archiveCategory = 'all';
    }
    this.playSfx('tab');
    this.renderCurrentTab();
  }

  private getFilteredArchiveSteamBase(): SteamArchiveGame[] {
    let list = this.archiveSteamGames;
    if (this.archiveCategory === 'installed') {
      list = list.filter((g) => g.installed);
    } else if (this.archiveCategory === 'not-installed') {
      list = list.filter((g) => !g.installed);
    } else if (this.archiveCategory === 'most-played') {
      list = [...list].filter((g) => g.playtimeSec > 0).sort((a, b) => b.playtimeSec - a.playtimeSec);
    }
    if (this.searchQuery) {
      list = list.filter((g) => g.title.toLowerCase().includes(this.searchQuery) || g.appId === this.searchQuery);
    }
    return list;
  }

  private async launchArchiveDownloadWithOverlay(
    title: string,
    sourceLabel: string,
    work: (onProgress: (txt: string) => void) => Promise<void>
  ): Promise<void> {
    const ov = this.el('bp-ext-overlay');
    const titleEl = this.el('bp-ext-title');
    const subEl = this.el('bp-ext-sub');
    if (titleEl) titleEl.textContent = title;
    if (subEl) subEl.textContent = `${sourceLabel}…`;
    ov?.classList.remove('hidden');
    try {
      await work((txt) => {
        if (subEl) subEl.textContent = txt;
      });
    } finally {
      ov?.classList.add('hidden');
    }
  }

  private cycleTab(dir: 1 | -1): void {
    const cur = TABS.findIndex((t) => t.id === this.activeTab);
    const next = (cur + dir + TABS.length) % TABS.length;
    this.playSfx('tab');
    this.setTab(TABS[next].id);
  }

  private buildEntriesForTab(): BpEntry[] {
    const cached = this.bridge.getCachedGames();
    const custom = this.bridge.getCustomGames();
    const rooms = this.bridge.getLobbyRooms();
    const s = this.bridge.getSettings();
    const t = this.t();

    const formatTime = (sec?: number) => {
      if (!sec || sec < 60) return t.tagNew;
      const m = Math.floor(sec / 60);
      return m < 60 ? `${m}m` : `${(m / 60).toFixed(1)}h`;
    };

    if (this.activeTab === 'home' || this.activeTab === 'library') {
      const list: BpEntry[] = [];
      const seen = new Set<string>();
      const customByTitle = new Map<string, CustomServerGameItem>();
      const normName = (s: string) => s.replace(/\.[^.]+$/, '').trim().toLowerCase();
      for (const item of custom) {
        if (item.title) customByTitle.set(normName(item.title), item);
        if (item.fileName) customByTitle.set(normName(item.fileName), item);
      }
      for (const col of this.bridge.getMountedLibraries()) {
        for (const item of col.games) {
          const asCustom: CustomServerGameItem = {
            id: item.id,
            title: item.title,
            consoleType: item.consoleType as any,
            fileName: item.fileName,
            downloadUrl: item.downloadUrl,
            coverUrl: item.coverUrl,
            videoId: item.videoId,
            videoStartSec: item.videoStartSec,
            description: item.description,
            tags: [col.name],
            size: item.size,
            featured: false,
            createdAt: 0,
          };
          if (item.title) customByTitle.set(normName(item.title), asCustom);
          if (item.fileName) customByTitle.set(normName(item.fileName), asCustom);
        }
      }

      for (const g of cached) {
        if (this.activeTab === 'library' && this.consoleFilter !== 'all' && g.consoleType !== this.consoleFilter) continue;
        const cleanTitle = g.name.replace(/\.[^.]+$/, '');
        const backup = mediaBackup.lookup(g.hash, g.displayTitle || g.name);
        const matched =
          customByTitle.get(normName(g.displayTitle || '')) ||
          customByTitle.get(normName(cleanTitle)) ||
          (backup?.title ? customByTitle.get(normName(backup.title)) : undefined);
        const resolvedTitle = g.displayTitle || backup?.title || matched?.title || cleanTitle;
        if (this.searchQuery && !resolvedTitle.toLowerCase().includes(this.searchQuery) && !cleanTitle.toLowerCase().includes(this.searchQuery)) continue;
        seen.add(g.name.toLowerCase());
        seen.add(cleanTitle.toLowerCase());
        seen.add(resolvedTitle.toLowerCase());
        if (backup?.title) seen.add(backup.title.toLowerCase());
        if (matched?.title) seen.add(matched.title.toLowerCase());
        const resolvedVideoId = g.videoId || backup?.videoId || matched?.videoId || '';
        const resolvedVideoStart = g.videoStartSec || backup?.videoStartSec || matched?.videoStartSec || 0;
        const resolvedCover = g.coverUrl || backup?.coverUrl || matched?.coverUrl;
        const resolvedDesc = g.description || backup?.description || matched?.description;
        if (resolvedVideoId && !backup?.videoId) {
          mediaBackup.record(g.hash, {
            title: resolvedTitle,
            fileName: g.name,
            coverUrl: resolvedCover,
            videoId: resolvedVideoId,
            videoStartSec: resolvedVideoStart,
            description: resolvedDesc,
          });
        }
        list.push({
          kind: 'local',
          id: `loc-${g.hash}`,
          title: resolvedTitle,
          subtitle: resolvedDesc || `${g.consoleType.toUpperCase()} · ${t.localCache} · ${formatTime(g.playTimeSec)}`,
          badge: g.consoleType.toUpperCase(),
          consoleKey: g.consoleType,
          coverUrl: resolvedCover,
          playTimeLabel: formatTime(g.playTimeSec),
          hash: g.hash,
          favorite: g.favorite,
          sizeBytes: g.size,
          videoId: resolvedVideoId,
          videoStartSec: resolvedVideoStart,
          action: () => void this.bridge.launchLocalHash(g.hash, false),
          hostAction: () => void this.bridge.launchLocalHash(g.hash, true),
        });
      }

      for (const item of custom) {
        if (this.activeTab === 'library' && this.consoleFilter !== 'all' && item.consoleType !== this.consoleFilter) continue;
        if (seen.has(item.title.toLowerCase())) continue;
        if (this.searchQuery && !item.title.toLowerCase().includes(this.searchQuery)) continue;
        seen.add(item.title.toLowerCase());
        const matchedLocal = cached.find(
          (c) => (c.displayTitle || c.name.replace(/\.[^.]+$/, '')).trim().toLowerCase() === item.title.trim().toLowerCase()
        );
        list.push({
          kind: 'server',
          id: `srv-${item.id}`,
          title: item.title,
          subtitle: item.description || `${item.consoleType.toUpperCase()} · ${t.serverCatalog}`,
          badge: item.consoleType.toUpperCase(),
          consoleKey: item.consoleType,
          coverUrl: item.coverUrl,
          playTimeLabel: matchedLocal && matchedLocal.playTimeSec > 0 ? formatTime(matchedLocal.playTimeSec) : t.tagServer,
          sizeBytes: item.size || 0,
          videoId: item.videoId || '',
          videoStartSec: item.videoStartSec || 0,
          action: () => void this.bridge.launchCustomGame(item, false),
          hostAction: () => void this.bridge.launchCustomGame(item, true),
        });
      }

      // Include games from mounted custom Library Keys
      for (const col of this.bridge.getMountedLibraries()) {
        for (const item of col.games) {
          if (this.activeTab === 'library' && this.consoleFilter !== 'all' && item.consoleType !== this.consoleFilter) continue;
          if (seen.has(item.title.toLowerCase())) continue;
          if (this.searchQuery && !item.title.toLowerCase().includes(this.searchQuery)) continue;
          seen.add(item.title.toLowerCase());
          const asCustom: CustomServerGameItem = {
            id: item.id,
            title: item.title,
            consoleType: item.consoleType as any,
            fileName: item.fileName,
            downloadUrl: item.downloadUrl,
            coverUrl: item.coverUrl,
            videoId: item.videoId,
            videoStartSec: item.videoStartSec,
            description: item.description,
            tags: [col.name],
            size: item.size,
            featured: false,
            createdAt: 0,
          };
          list.push({
            kind: 'server',
            id: `key-${col.key}-${item.id}`,
            title: item.title,
            subtitle: item.description || `${item.consoleType.toUpperCase()} · ${col.name}`,
            badge: item.consoleType.toUpperCase(),
            consoleKey: item.consoleType,
            coverUrl: item.coverUrl,
            playTimeLabel: col.name,
            sizeBytes: item.size || 0,
            videoId: item.videoId || '',
            videoStartSec: item.videoStartSec || 0,
            action: () => void this.bridge.launchCustomGame(asCustom, false),
            hostAction: () => void this.bridge.launchCustomGame(asCustom, true),
          });
        }
      }

      // Include scanned external Station games + online paired Remote Play games in unified Library / Home
      const customSysList = this.bridge.getStationCustomSystems();
      for (const sg of this.bridge.getStationGames()) {
        if (this.activeTab === 'library' && this.consoleFilter !== 'all' && sg.system !== this.consoleFilter) continue;
        if (this.searchQuery && !sg.title.toLowerCase().includes(this.searchQuery)) continue;
        const dedupeKey = sg.remoteHostDeviceId ? `rm:${sg.remoteHostDeviceId}:${sg.title.toLowerCase()}` : sg.title.toLowerCase();
        if (seen.has(dedupeKey)) continue;
        seen.add(dedupeKey);
        const sysDef = getStationSystem(sg.system, customSysList);
        const pt = this.bridge.getStationPlaytime(sg.id);
        const saved = mediaBackup.lookup(sg.steamAppId ? `STEAM_${sg.steamAppId}` : '', sg.title);
        const isRemote = Boolean(sg.remoteHostDeviceId);
        const remoteTag = sg.remoteHostName ? `ON ${sg.remoteHostName}` : 'REMOTE';
        const srcTag = isRemote ? remoteTag : (sg.steamAppId ? 'Steam' : (sysDef?.defaultEmulator || 'Station'));
        list.push({
          kind: 'local',
          id: sg.id,
          title: sg.title,
          subtitle: isRemote
            ? `Stream from ${sg.remoteHostName || 'Paired Device'} · ${sysDef?.name || sg.system.toUpperCase()}`
            : `${sysDef?.defaultEmulator || 'External'} · ${sg.steamAppId ? 'Steam' : sysDef?.name || sg.system.toUpperCase()}`,
          badge: isRemote ? `${sysDef?.shortTag || sg.system.toUpperCase()} · ${remoteTag}` : (sysDef?.shortTag || sg.system.toUpperCase()),
          consoleKey: sg.system,
          coverUrl: saved?.coverUrl || buildStationCoverUrl(sg, customSysList) || undefined,
          sizeBytes: sg.size || undefined,
          playTimeLabel: pt > 0 ? `${srcTag} · ${formatPlaytime(pt)}` : srcTag,
          steamAppId: sg.steamAppId || undefined,
          mp4Url: saved?.mp4Url || undefined,
          videoId: saved?.videoId || undefined,
          videoStartSec: saved?.videoStartSec || 0,
          themeVideoId: saved?.themeVideoId || undefined,
          action: () => {
            if (isRemote) void this.bridge.launchStationGame(sg, () => {});
            else void this.launchExternalWithOverlay(sg);
          },
          hostAction:
            !isRemote && (sg.system === 'ps2' || sg.system === 'xbox')
              ? () => void this.bridge.hostStationNetplay?.(sg)
              : undefined,
        });
      }

      if (!this.searchQuery) {
        list.push({
          kind: 'archive',
          id: 'pick-rom',
          title: t.pickRomTitle,
          subtitle: '.nes · .sfc · .gba · .md · .chd · .iso · .swf',
          badge: t.tagFile,
          consoleKey: 'nes',
          action: () => this.bridge.openRomPicker(),
        });
      }

      return list;
    }

    if (this.activeTab === 'systems') {
      const stationGames = this.bridge.getStationGames();
      const configured = this.bridge.getStationConfiguredSystems();
      const allSystems = this.bridge.getStationAllSystems();
      const customSysList = this.bridge.getStationCustomSystems();

      // Mode A: EmulationStation System Wheel (Console Carousel)
      if (!this.selectedSystemId) {
        const wheel: BpEntry[] = [];
        for (const sys of allSystems) {
          let count = 0;
          let coverUrl: string | undefined = undefined;
          let coverLookupTitle: string | undefined = undefined;
          let sampleSteamAppId: string | undefined = undefined;
          if (sys.kind === 'builtin' && sys.builtinConsole) {
            const cLocal = cached.filter((g) => g.consoleType === sys.builtinConsole);
            const cSrv = custom.filter((g) => g.consoleType === sys.builtinConsole);
            const cRemote = stationGames.filter((g) => g.system === sys.id);
            count = cLocal.length + cSrv.length + cRemote.length;
            coverUrl = cSrv.find((g) => g.coverUrl)?.coverUrl || (cRemote[0] ? buildStationCoverUrl(cRemote[0], customSysList) : undefined);
          } else {
            const extGames = stationGames.filter((g) => g.system === sys.id);
            count = extGames.length;
            if (extGames.length > 0) {
              const first = extGames[0];
              coverLookupTitle = first.title;
              sampleSteamAppId = first.steamAppId || undefined;
              const savedSample =
                extGames
                  .map((g) => mediaBackup.lookup(g.steamAppId ? `STEAM_${g.steamAppId}` : '', g.title)?.coverUrl)
                  .find(Boolean) || '';
              coverUrl = savedSample || buildStationCoverUrl(first, customSysList) || undefined;
            }
          }
          if (sys.kind === 'builtin' || sys.isCustom || count > 0 || configured.has(sys.id)) {
            wheel.push({
              kind: 'console',
              id: `sys-${sys.id}`,
              title: sys.name,
              subtitle: `${sys.defaultEmulator} · ${count} ${count === 1 ? 'game' : 'games'}`,
              badge: sys.shortTag,
              consoleKey: sys.id,
              coverUrl,
              coverLookupTitle,
              steamAppId: sampleSteamAppId,
              playTimeLabel: `${count} · ${sys.defaultEmulator}`,
              action: () => {
                this.selectedSystemId = sys.id;
                this.focusedIndex = 0;
                this.renderCurrentTab();
              },
            });
          }
        }
        wheel.push({
          kind: 'setting',
          id: 'sys-configure-station',
          title: 'Station & Emulators',
          subtitle: 'Set EmulationStation Root Folder, add custom emulator cores & scan games',
          badge: 'SETUP',
          consoleKey: 'pc',
          action: () => this.bridge.openStationSettings(),
        });
        return wheel;
      }

      // Mode B: Games Inside Selected Console
      const sysDef = getStationSystem(this.selectedSystemId, customSysList);
      const list: BpEntry[] = [
        {
          kind: 'console',
          id: 'sys-back-wheel',
          title: `← ${sysDef?.name || this.selectedSystemId.toUpperCase()}`,
          subtitle: tr(this.bridge.getSettings().lang, 'bpSysReturnWheel'),
          badge: 'SYSTEMS',
          consoleKey: this.selectedSystemId,
          action: () => {
            this.selectedSystemId = null;
            this.focusedIndex = 0;
            this.renderCurrentTab();
          },
        },
      ];

      if (sysDef?.kind === 'builtin' && sysDef.builtinConsole) {
        for (const g of cached.filter((x) => x.consoleType === sysDef.builtinConsole)) {
          const cleanTitle = g.name.replace(/\.[^.]+$/, '');
          const backup = mediaBackup.lookup(g.hash, g.displayTitle || g.name);
          const resolvedTitle = g.displayTitle || backup?.title || cleanTitle;
          list.push({
            kind: 'local',
            id: `sys-loc-${g.hash}`,
            title: resolvedTitle,
            subtitle: g.description || backup?.description || `${g.consoleType.toUpperCase()} · ${t.localCache}`,
            badge: g.consoleType.toUpperCase(),
            consoleKey: g.consoleType,
            coverUrl: g.coverUrl || backup?.coverUrl || undefined,
            playTimeLabel: formatTime(g.playTimeSec),
            videoId: g.videoId || backup?.videoId || undefined,
            videoStartSec: g.videoStartSec || backup?.videoStartSec || 0,
            hash: g.hash,
            favorite: Boolean(g.favorite),
            sizeBytes: g.size,
            action: () => void this.bridge.launchLocalHash(g.hash, false),
            hostAction: () => void this.bridge.launchLocalHash(g.hash, true),
          });
        }
        for (const g of custom.filter((x) => x.consoleType === sysDef.builtinConsole)) {
          list.push({
            kind: 'server',
            id: `sys-srv-${g.id}`,
            title: g.title,
            subtitle: g.description || `${g.consoleType.toUpperCase()} · ${t.serverCatalog}`,
            badge: g.consoleType.toUpperCase(),
            consoleKey: g.consoleType,
            coverUrl: g.coverUrl || undefined,
            videoId: g.videoId || undefined,
            videoStartSec: g.videoStartSec || 0,
            action: () => void this.bridge.launchCustomGame(g, false),
            hostAction: () => void this.bridge.launchCustomGame(g, true),
          });
        }
        for (const g of stationGames.filter((x) => x.system === this.selectedSystemId)) {
          const remoteTag = g.remoteHostName ? `ON ${g.remoteHostName}` : 'REMOTE';
          list.push({
            kind: 'local',
            id: g.id,
            title: g.title,
            subtitle: `Stream from ${g.remoteHostName || 'Paired Device'} · ${sysDef.name}`,
            badge: `${sysDef.shortTag} · ${remoteTag}`,
            consoleKey: g.system,
            coverUrl: buildStationCoverUrl(g, customSysList) || undefined,
            playTimeLabel: remoteTag,
            action: () => void this.bridge.launchStationGame(g, () => {}),
          });
        }
      } else {
        for (const g of stationGames.filter((x) => x.system === this.selectedSystemId)) {
          const pt = this.bridge.getStationPlaytime(g.id);
          const isRemote = Boolean(g.remoteHostDeviceId);
          const remoteTag = g.remoteHostName ? `ON ${g.remoteHostName}` : 'REMOTE';
          const emuLabel = isRemote ? remoteTag : (g.steamAppId ? 'Steam' : (sysDef?.defaultEmulator || 'External'));
          const saved = mediaBackup.lookup(g.steamAppId ? `STEAM_${g.steamAppId}` : '', g.title);
          list.push({
            kind: 'local',
            id: g.id,
            title: g.title,
            subtitle: isRemote
              ? `Stream from ${g.remoteHostName || 'Paired Device'} · ${sysDef?.name || g.system.toUpperCase()}`
              : `${sysDef?.defaultEmulator || 'External'} · ${g.steamAppId ? 'Steam' : g.path}`,
            badge: isRemote ? `${sysDef?.shortTag || g.system.toUpperCase()} · ${remoteTag}` : (sysDef?.shortTag || g.system.toUpperCase()),
            consoleKey: g.system,
            coverUrl: saved?.coverUrl || buildStationCoverUrl(g, customSysList) || undefined,
            sizeBytes: g.size || undefined,
            playTimeLabel: pt > 0 ? `${emuLabel} · ${formatPlaytime(pt)}` : emuLabel,
            steamAppId: g.steamAppId || undefined,
            mp4Url: saved?.mp4Url || undefined,
            videoId: saved?.videoId || undefined,
            videoStartSec: saved?.videoStartSec || 0,
            themeVideoId: saved?.themeVideoId || undefined,
            action: () => {
              if (isRemote) void this.bridge.launchStationGame(g, () => {});
              else void this.launchExternalWithOverlay(g);
            },
            hostAction:
              !isRemote && (g.system === 'ps2' || g.system === 'xbox')
                ? () => void this.bridge.hostStationNetplay?.(g)
                : undefined,
          });
        }
      }

      if (list.length === 1) {
        list.push({
          kind: 'setting',
          id: 'sys-empty-setup',
          title: tr(this.bridge.getSettings().lang, 'bpAddRomFolderTitle'),
          subtitle: tr(this.bridge.getSettings().lang, 'bpAddRomFolderSub'),
          badge: 'SCAN',
          consoleKey: this.selectedSystemId,
          action: () => this.bridge.openStationSettings(),
        });
      }
      return list;
    }

    if (this.activeTab === 'lobby') {
      const list: BpEntry[] = rooms.map((r) => {
        const isFullOrPlaying = r.state === 'playing' || Boolean(r.guestNick);
        return {
          kind: 'room',
          id: `room-${r.roomCode}`,
          title: r.hasPassword ? `[LOCKED] ${r.romName}` : r.romName,
          subtitle: isFullOrPlaying
            ? `${r.hostNick}${r.guestNick ? ` vs ${r.guestNick}` : ''} · ${t.roomPlaying} · Spectate`
            : `${r.hostNick} · ${t.roomWaiting} · ${t.roomCode}: ${r.roomCode}`,
          badge: isFullOrPlaying ? 'LIVE' : String(r.consoleType || 'NES').toUpperCase(),
          consoleKey: String(r.consoleType || 'nes').toLowerCase(),
          action: () => {
            if (isFullOrPlaying && this.bridge.spectateLobbyRoom) {
              this.bridge.spectateLobbyRoom(r);
            } else {
              this.bridge.joinLobbyRoom(r);
            }
          },
        };
      });
      if (list.length === 0) {
        list.push({
          kind: 'archive',
          id: 'lobby-empty',
          title: t.lobbyEmptyTitle,
          subtitle: t.lobbyEmptySub,
          badge: t.tabLobby.toUpperCase(),
          consoleKey: 'ps1',
          action: () => this.setTab('home'),
        });
      }
      return list;
    }

    if (this.activeTab === 'archives') {
      // Level 1: Archive Sources Carousel
      if (!this.selectedArchiveSource) {
        const mountedCards: BpEntry[] = this.bridge.getMountedLibraries().map((col) => ({
          kind: 'archive' as const,
          id: `arch-key-${col.key}`,
          title: col.name,
          subtitle: col.description || `${col.games.length} · ${col.serverName}`,
          badge: col.key.toUpperCase().slice(0, 10),
          consoleKey: 'ps1',
          action: () => this.openEmbeddedArchive(`key:${col.key}@${col.serverUrl}`),
        }));
        return [
          {
            kind: 'archive',
            id: 'arch-steam',
            title: 'Steam Library',
            subtitle: 'Owned Steam games · Watch trailers & OST · A–Z Jump · 1-Click Install',
            badge: 'STEAM',
            consoleKey: 'pc',
            action: () => this.openEmbeddedArchive('steam'),
          },
          ...mountedCards,
          {
            kind: 'archive',
            id: 'arch-custom',
            title: t.archCustomTitle,
            subtitle: t.archCustomSub,
            badge: 'MRTCADE',
            consoleKey: 'flash',
            action: () => this.openEmbeddedArchive('custom'),
          },
          {
            kind: 'archive',
            id: 'arch-nes',
            title: t.archNesTitle,
            subtitle: t.archNesSub,
            badge: 'NES',
            consoleKey: 'nes',
            action: () => this.openEmbeddedArchive('nes'),
          },
          {
            kind: 'archive',
            id: 'arch-gba',
            title: t.archGbaTitle,
            subtitle: t.archGbaSub,
            badge: 'GBA',
            consoleKey: 'gba',
            action: () => this.openEmbeddedArchive('gba'),
          },
          {
            kind: 'archive',
            id: 'arch-ps1',
            title: t.archPs1Title,
            subtitle: t.archPs1Sub,
            badge: 'PS1',
            consoleKey: 'ps1',
            action: () => this.openEmbeddedArchive('ps1'),
          },
          {
            kind: 'archive',
            id: 'arch-flash',
            title: t.archFlashTitle,
            subtitle: t.archFlashSub,
            badge: 'FLASH',
            consoleKey: 'flash',
            action: () => this.openEmbeddedArchive('flash'),
          },
          {
            kind: 'archive',
            id: 'arch-add-key',
            title: this.tx().addLibKeyTitle,
            subtitle: this.tx().addLibKeySub,
            badge: 'KEY',
            consoleKey: 'sega',
            action: () => this.bridge.openLibraryKeysSettings(),
          },
        ];
      }

      // Level 2: Embedded Library-Style Archive Browser (with full trailers + OST!)
      const src = this.selectedArchiveSource;
      const list: BpEntry[] = [];

      if (src === 'steam') {
        if (!this.archiveSteamLoaded) {
          return [
            {
              kind: 'archive',
              id: 'arch-steam-loading',
              title: tr(this.bridge.getSettings().lang, 'bpHubLoading'),
              subtitle: tr(this.bridge.getSettings().lang, 'bpSteamReadingMeta'),
              badge: 'STEAM',
              consoleKey: 'pc',
              action: () => {},
            },
          ];
        }
        let filtered = this.getFilteredArchiveSteamBase();
        if (this.archiveLetter) {
          filtered = filtered.filter((g) => this.getArchiveTitleLetters(g.title).includes(this.archiveLetter));
        }
        if (filtered.length === 0) {
          return [
            {
              kind: 'archive',
              id: 'arch-steam-empty',
              title: tr(this.bridge.getSettings().lang, this.archiveSteamGames.length === 0 ? 'bpSteamNotFound' : 'bpSteamNoMatch'),
              subtitle:
                this.archiveSteamGames.length === 0
                  ? 'Install Steam on this PC to browse & 1-click download your library'
                  : 'Try another letter (A–Z), search term, or press Esc to go back',
              badge: 'STEAM',
              consoleKey: 'pc',
              action: () => {
                this.archiveLetter = '';
                this.searchQuery = '';
                this.renderCurrentTab();
              },
            },
          ];
        }
        const slice = filtered.slice(0, this.archiveSteamLimit);
        for (const sg of slice) {
          const saved = mediaBackup.lookup(`STEAM_${sg.appId}`, sg.title);
          const cover =
            saved?.coverUrl ||
            `https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/${encodeURIComponent(sg.appId)}/library_600x900.jpg`;
          const ptStr = sg.playtimeSec > 0 ? formatPlaytime(sg.playtimeSec) : '';
          list.push({
            kind: sg.installed ? 'local' : 'server',
            id: `arch-steam-${sg.appId}`,
            title: sg.title,
            subtitle: sg.installed
              ? `Steam · Installed${ptStr ? ` · ${ptStr}` : ''}`
              : `Steam · 1-Click Install${ptStr ? ` · ${ptStr}` : ''}`,
            badge: sg.installed ? 'INSTALLED' : 'STEAM',
            consoleKey: 'pc',
            coverUrl: cover,
            sizeBytes: sg.size || undefined,
            playTimeLabel: ptStr ? `Steam · ${ptStr}` : sg.installed ? 'Installed' : 'Steam',
            steamAppId: sg.appId,
            mp4Url: saved?.mp4Url || undefined,
            videoId: saved?.videoId || undefined,
            videoStartSec: saved?.videoStartSec || 0,
            themeVideoId: saved?.themeVideoId || undefined,
            actionLabel: sg.installed ? 'Play on Steam' : 'Install via Steam',
            action: () => {
              if (sg.installed) {
                void this.bridge.openSteamUri(`steam://rungameid/${sg.appId}`, sg.title);
              } else {
                void downloadManager.startSteamInstall(sg.appId, sg.title);
                this.setTab('downloads');
              }
            },
          });
        }
        if (filtered.length > slice.length) {
          list.push({
            kind: 'archive',
            id: 'arch-steam-more',
            title: `Load More (+${filtered.length - slice.length})`,
            subtitle: 'Show more Steam games or click any A–Z letter above to jump instantly',
            badge: 'MORE',
            consoleKey: 'pc',
            action: () => {
              this.archiveSteamLimit += 60;
              this.renderCurrentTab();
            },
          });
        }
        return list;
      }

      if (src === 'custom' || src.startsWith('key:')) {
        let items: CustomServerGameItem[] = [];
        if (src === 'custom') {
          items = custom;
        } else {
          const raw = src.slice(4);
          const at = raw.indexOf('@');
          const key = (at >= 0 ? raw.slice(0, at) : raw).toLowerCase();
          const col = this.bridge.getMountedLibraries().find((c) => c.key.toLowerCase() === key);
          items = (col?.games || []).map((g) => ({
            id: g.id,
            title: g.title,
            consoleType: g.consoleType as any,
            fileName: g.fileName,
            downloadUrl: g.downloadUrl,
            coverUrl: g.coverUrl,
            videoId: g.videoId,
            videoStartSec: g.videoStartSec,
            description: g.description,
            tags: col ? [col.name] : [],
            size: g.size,
            featured: false,
            createdAt: 0,
          }));
        }
        if (this.archiveCategory !== 'all') {
          items = items.filter((g) => g.consoleType === this.archiveCategory);
        }
        if (this.searchQuery) {
          items = items.filter((g) => `${g.title} ${g.consoleType} ${g.description || ''}`.toLowerCase().includes(this.searchQuery));
        }
        if (this.archiveLetter) {
          items = items.filter((g) => this.getArchiveTitleLetters(g.title).includes(this.archiveLetter));
        }
        for (const item of items) {
          const matchedLocal = cached.find(
            (c) => (c.displayTitle || c.name.replace(/\.[^.]+$/, '')).trim().toLowerCase() === item.title.trim().toLowerCase()
          );
          list.push({
            kind: matchedLocal ? 'local' : 'server',
            id: `arch-cat-${item.id}`,
            title: item.title,
            subtitle: item.description || `${item.consoleType.toUpperCase()} · ${t.serverCatalog}`,
            badge: item.consoleType.toUpperCase(),
            consoleKey: item.consoleType,
            coverUrl: item.coverUrl || undefined,
            sizeBytes: item.size || 0,
            playTimeLabel: matchedLocal && matchedLocal.playTimeSec > 0 ? formatPlaytime(matchedLocal.playTimeSec) : undefined,
            videoId: item.videoId || '',
            videoStartSec: item.videoStartSec || 0,
            actionLabel: matchedLocal ? t.playBtn : 'Download & Play',
            action: () =>
              void this.launchArchiveDownloadWithOverlay(item.title, item.consoleType.toUpperCase(), async () => {
                await this.bridge.launchCustomGame(item, false);
              }),
            hostAction: () =>
              void this.launchArchiveDownloadWithOverlay(item.title, item.consoleType.toUpperCase(), async () => {
                await this.bridge.launchCustomGame(item, true);
              }),
          });
        }
        if (list.length === 0) {
          list.push({
            kind: 'archive',
            id: 'arch-cat-empty',
            title: tr(this.bridge.getSettings().lang, 'bpNoGamesFound'),
            subtitle: tr(this.bridge.getSettings().lang, 'bpTryAnotherFilter'),
            badge: 'EMPTY',
            consoleKey: 'nes',
            action: () => this.closeEmbeddedArchive(),
          });
        }
        return list;
      }

      if (src === 'nes' || src === 'gba' || src === 'ps1' || src === 'flash') {
        if (this.archiveRemoteLoading && this.archiveRemoteItems.length === 0) {
          return [
            {
              kind: 'archive',
              id: `arch-${src}-loading`,
              title: `${src.toUpperCase()} · ${tr(this.bridge.getSettings().lang, 'bpHubLoading')}`,
              subtitle: tr(this.bridge.getSettings().lang, 'bpFetchingArchive'),
              badge: src.toUpperCase(),
              consoleKey: src,
              action: () => {},
            },
          ];
        }
        for (const item of this.archiveRemoteItems) {
          const saved = mediaBackup.lookup(item.cachedHash || '', item.title);
          list.push({
            kind: item.cachedHash ? 'local' : 'server',
            id: `arch-${src}-${item.id}`,
            title: item.title,
            subtitle: item.subtitle,
            badge: item.badge,
            consoleKey: item.consoleKey,
            coverUrl: item.coverUrl || saved?.coverUrl || undefined,
            sizeBytes: item.sizeBytes || undefined,
            hash: item.cachedHash || undefined,
            videoId: saved?.videoId || undefined,
            themeVideoId: saved?.themeVideoId || undefined,
            actionLabel: item.cachedHash ? t.playBtn : 'Download & Play',
            action: () =>
              void this.launchArchiveDownloadWithOverlay(item.title, item.badge, async (onProg) => {
                await this.bridge.launchOpenArchiveItem(src, item, onProg);
              }),
          });
        }
        if (this.archiveRemoteHasMore) {
          list.push({
            kind: 'archive',
            id: `arch-${src}-more`,
            title: tr(this.bridge.getSettings().lang, this.archiveRemoteLoading ? 'bpLoadingMore' : 'bpLoadMoreGames'),
            subtitle: `${this.archiveRemoteItems.length} / ${this.archiveRemoteTotal || '?'} loaded`,
            badge: 'MORE',
            consoleKey: src,
            action: () => {
              if (!this.archiveRemoteLoading) void this.loadEmbeddedRemoteArchive(true);
            },
          });
        }
        if (list.length === 0) {
          list.push({
            kind: 'archive',
            id: `arch-${src}-empty`,
            title: tr(this.bridge.getSettings().lang, 'bpNoResultsFound'),
            subtitle: 'Try another category, search term, or press Esc to go back',
            badge: src.toUpperCase(),
            consoleKey: src,
            action: () => this.closeEmbeddedArchive(),
          });
        }
        return list;
      }
    }

    const ex = this.tx();
    const introOpts = getAllIntroOptions({
      'neon-core': ex.bootNeonCore,
      'sakura-8bit': ex.bootSakura8Bit,
      'title-smash': ex.bootTitleSmash,
      'matrix-rain': ex.bootMatrixRain,
      'starfield-warp': ex.bootStarfieldWarp,
      monolith: ex.bootMonolith,
      'arcade-coin': ex.bootArcadeCoin,
      'cyber-grid': ex.bootCyberGrid,
      'crt-retro': ex.bootCrt,
      fast: ex.bootFast,
    });
    const curBoot = s.bpBootStyle === 'steam-pulse' ? 'neon-core' : (s.bpBootStyle || 'neon-core');
    const bootStyleLabel = introOpts.find((o) => o.id === curBoot)?.name || ex.bootNeonCore;
    return [
      {
        kind: 'setting',
        id: 'set-bgvideo',
        title: `${ex.setVidTitle}: ${s.bpBgVideo ? t.setOn : t.setOff}`,
        subtitle: ex.setVidSub,
        badge: s.bpBgVideo ? t.setOn : t.setOff,
        consoleKey: 'flash',
        action: () => {
          this.bridge.updateSettings({ bpBgVideo: !s.bpBgVideo });
          this.applyVideoSettings();
          this.renderCurrentTab();
        },
      },
      {
        kind: 'setting',
        id: 'set-bgsound',
        title: `${ex.setVidSoundTitle}: ${s.bpBgVideoSound ? t.setOn : t.setOff}`,
        subtitle: ex.setVidSoundSub,
        badge: s.bpBgVideoSound ? t.setOn : t.setOff,
        consoleKey: 'nes',
        action: () => {
          this.bridge.updateSettings({ bpBgVideoSound: !s.bpBgVideoSound });
          this.applyVideoSettings();
          this.renderCurrentTab();
        },
      },
      {
        kind: 'setting',
        id: 'set-bootstyle',
        title: `${ex.setBootStyleTitle}: ${bootStyleLabel}`,
        subtitle: ex.setBootStyleSub,
        badge: bootStyleLabel.toUpperCase(),
        consoleKey: 'ps1',
        action: () => {
          const order = introOpts.map((o) => o.id);
          const idx = order.indexOf(curBoot);
          const next = order[(idx + 1) % order.length] || 'neon-core';
          this.bridge.updateSettings({ bpBootStyle: next });
          this.startBootSequence(next, false);
          this.renderCurrentTab();
        },
      },
      {
        kind: 'setting',
        id: 'set-boot',
        title: `${t.setBootTitle}: ${s.bpBootAnim ? t.setOn : t.setOff}`,
        subtitle: t.setBootSub,
        badge: s.bpBootAnim ? t.setOn : t.setOff,
        consoleKey: 'ps1',
        action: () => {
          this.bridge.updateSettings({ bpBootAnim: !s.bpBootAnim });
          this.renderCurrentTab();
        },
      },
      {
        kind: 'setting',
        id: 'set-sfx',
        title: `${t.setSfxTitle}: ${s.bpUiSfx ? t.setOn : t.setOff}`,
        subtitle: t.setSfxSub,
        badge: s.bpUiSfx ? t.setOn : t.setOff,
        consoleKey: 'snes',
        action: () => {
          this.bridge.updateSettings({ bpUiSfx: !s.bpUiSfx });
          this.renderCurrentTab();
        },
      },
      {
        kind: 'setting',
        id: 'set-autopad',
        title: `${t.setAutoPadTitle}: ${s.bpAutoGamepad ? t.setOn : t.setOff}`,
        subtitle: t.setAutoPadSub,
        badge: s.bpAutoGamepad ? t.setOn : t.setOff,
        consoleKey: 'sega',
        action: () => {
          this.bridge.updateSettings({ bpAutoGamepad: !s.bpAutoGamepad });
          this.renderCurrentTab();
        },
      },
      {
        kind: 'setting',
        id: 'set-overscan',
        title: `${t.setOverscanTitle}: ${s.bpOverscan}%`,
        subtitle: t.setOverscanSub,
        badge: `${s.bpOverscan}%`,
        consoleKey: 'gba',
        action: () => {
          const next = (s.bpOverscan + 2) % 10;
          this.bridge.updateSettings({ bpOverscan: next });
          this.applyOverscan();
          this.renderCurrentTab();
        },
      },
      {
        kind: 'setting',
        id: 'set-storage',
        title: ex.setStorageTitle,
        subtitle: ex.setStorageSub,
        badge: 'CACHE',
        consoleKey: 'gba',
        action: () => this.bridge.openStorageSettings(),
      },
      {
        kind: 'setting',
        id: 'set-all',
        title: t.setAllTitle,
        subtitle: t.setAllSub,
        badge: t.tabSettings.toUpperCase(),
        consoleKey: 'flash',
        action: () => this.bridge.openDesktopSettings(),
      },
    ];
  }

  private detachEmbeddedSettings(): void {
    if (!this.settingsMounted) return;
    this.settingsMounted = false;
    this.bridge.unmountSettings();
    this.el('bp-settings-host')?.classList.add('hidden');
    document.querySelector('.bp-hero')?.classList.remove('hidden');
    document.querySelector('.bp-shelf-bar')?.classList.remove('hidden');
    document.querySelector('.bp-shelf-wrap')?.classList.remove('hidden');
  }

  public renderCurrentTab(): void {
    if (!this.active) return;

    downloadManager.setFastPolling(this.activeTab === 'downloads');

    if (this.activeTab === 'downloads') {
      this.detachEmbeddedSettings();
      this.stopBgVideo();
      document.querySelector('.bp-hero')?.classList.add('hidden');
      document.querySelector('.bp-shelf-bar')?.classList.add('hidden');
      this.el('bp-alpha-strip')?.classList.add('hidden');
      document.querySelector('.bp-shelf-wrap')?.classList.add('hidden');
      const dlHost = this.el('bp-downloads-host');
      if (dlHost) {
        dlHost.classList.remove('hidden');
        this.renderBigPictureDownloads();
        void downloadManager.pollNow();
      }
      return;
    }

    this.el('bp-downloads-host')?.classList.add('hidden');

    if (this.activeTab === 'settings') {
      this.stopBgVideo();
      this.settingsPadNav.reset();
      document.querySelector('.bp-hero')?.classList.add('hidden');
      document.querySelector('.bp-shelf-bar')?.classList.add('hidden');
      this.el('bp-alpha-strip')?.classList.add('hidden');
      document.querySelector('.bp-shelf-wrap')?.classList.add('hidden');
      const host = this.el('bp-settings-host');
      if (host) {
        host.classList.remove('hidden');
        this.settingsMounted = true;
        this.bridge.mountSettingsInto(host, this.pendingSettingsTab);
        this.pendingSettingsTab = undefined;
      }
      return;
    }

    this.detachEmbeddedSettings();
    document.querySelector('.bp-hero')?.classList.remove('hidden');
    document.querySelector('.bp-shelf-bar')?.classList.remove('hidden');
    document.querySelector('.bp-shelf-wrap')?.classList.remove('hidden');

    // Filter strip: Console filters in Library tab, OR Category + Back pills in Embedded Archives
    const filterStrip = this.el('bp-console-filters');
    const alphaStrip = this.el('bp-alpha-strip');
    const searchWrap = this.el('bp-search-wrap');
    const inEmbeddedArchive = this.activeTab === 'archives' && Boolean(this.selectedArchiveSource);

    if (searchWrap && (inEmbeddedArchive || this.activeTab === 'library')) {
      searchWrap.classList.remove('hidden');
    } else if (searchWrap && this.activeTab === 'archives' && this.searchQuery) {
      searchWrap.classList.remove('hidden');
    } else if (searchWrap && !this.searchQuery && this.activeTab !== 'home') {
      searchWrap.classList.add('hidden');
      this.setSearchBarFocused(false);
    }

    if (filterStrip) {
      if (this.activeTab === 'library') {
        filterStrip.classList.remove('hidden');
        if (filterStrip.dataset.mode !== 'library') {
          filterStrip.dataset.mode = 'library';
          filterStrip.innerHTML = '';
          const cons = ['all', 'nes', 'snes', 'gba', 'sega', 'ps1', 'flash'];
          for (const c of cons) {
            const b = document.createElement('button');
            b.type = 'button';
            b.className = 'bp-filter-pill' + (this.consoleFilter === c ? ' active' : '');
            b.textContent = c === 'all' ? this.t().allFilter : c.toUpperCase();
            b.dataset.bpCon = c;
            b.addEventListener('click', () => {
              this.consoleFilter = c;
              this.focusedIndex = 0;
              filterStrip.querySelectorAll('button').forEach((x) => x.classList.toggle('active', x === b));
              this.playSfx('tab');
              this.renderCurrentTab();
            });
            filterStrip.appendChild(b);
          }
        }
      } else if (inEmbeddedArchive && this.selectedArchiveSource) {
        const src = this.selectedArchiveSource;
        filterStrip.classList.remove('hidden');
        filterStrip.dataset.mode = `arch:${src}`;
        filterStrip.innerHTML = '';

        const backBtn = document.createElement('button');
        backBtn.type = 'button';
        backBtn.className = 'bp-filter-pill';
        backBtn.textContent = `← ${this.t().tabArchives}`;
        backBtn.addEventListener('click', () => {
          this.playSfx('back');
          this.closeEmbeddedArchive();
        });
        filterStrip.appendChild(backBtn);

        const archSearchBtn = document.createElement('button');
        archSearchBtn.type = 'button';
        archSearchBtn.className = 'bp-filter-pill';
        archSearchBtn.textContent = tr(this.bridge.getSettings().lang, 'bpSearchBtnY');
        archSearchBtn.addEventListener('click', () => {
          this.activateBpSearch(true);
        });
        filterStrip.appendChild(archSearchBtn);

        const l = this.bridge.getSettings().lang;
        const catDefs: { id: string; label: string }[] =
          src === 'steam'
            ? [
                { id: 'all', label: this.t().allFilter },
                { id: 'not-installed', label: tr(l, 'bpFilterNotInstalled') },
                { id: 'installed', label: tr(l, 'bpFilterInstalled') },
                { id: 'most-played', label: tr(l, 'bpFilterMostPlayed') },
              ]
            : src === 'custom' || src.startsWith('key:')
              ? [
                  { id: 'all', label: this.t().allFilter },
                  { id: 'nes', label: 'NES' },
                  { id: 'snes', label: 'SNES' },
                  { id: 'gba', label: 'GBA' },
                  { id: 'sega', label: 'SEGA' },
                  { id: 'ps1', label: 'PS1' },
                  { id: 'flash', label: 'FLASH' },
                ]
              : src === 'ps1'
                ? [
                    { id: 'homebrew', label: 'Homebrew' },
                    { id: 'netyaroze', label: tr(l, 'bpFilterNetYaroze') },
                    { id: 'demo', label: tr(l, 'bpFilterDemoDiscs') },
                  ]
                : src === 'flash'
                  ? [
                      { id: 'popular-2p', label: tr(l, 'bpFilterPopular2p') },
                      { id: 'action', label: 'Action' },
                      { id: 'fighting', label: 'Fighting' },
                      { id: 'puzzle', label: 'Puzzle' },
                      { id: 'racing', label: 'Racing' },
                      { id: 'platformer', label: 'Platform' },
                    ]
                  : [
                      { id: 'all', label: this.t().allFilter },
                      { id: 'action', label: 'Action' },
                      { id: 'platform', label: 'Platform' },
                      { id: 'puzzle', label: 'Puzzle' },
                      { id: 'rpg', label: 'RPG' },
                      { id: 'shooter', label: 'Shooter' },
                      { id: 'sports', label: 'Sports' },
                    ];

        for (const cat of catDefs) {
          const b = document.createElement('button');
          b.type = 'button';
          b.className = 'bp-filter-pill' + (this.archiveCategory === cat.id ? ' active' : '');
          b.textContent = cat.label;
          b.addEventListener('click', () => {
            this.archiveCategory = cat.id;
            this.archiveSteamLimit = 60;
            this.focusedIndex = 0;
            if (cat.id === 'most-played') this.archiveLetter = '';
            this.playSfx('tab');
            if (src === 'nes' || src === 'gba' || src === 'ps1' || src === 'flash') {
              void this.loadEmbeddedRemoteArchive(false);
            } else {
              this.renderCurrentTab();
            }
          });
          filterStrip.appendChild(b);
        }
      } else {
        filterStrip.classList.add('hidden');
      }
    }

    // A–Z Letter Jump Strip inside Embedded Big Picture Archives (Steam, Catalog, Library Keys)
    if (alphaStrip) {
      const showAlpha =
        inEmbeddedArchive &&
        (this.selectedArchiveSource === 'steam' ||
          this.selectedArchiveSource === 'custom' ||
          Boolean(this.selectedArchiveSource?.startsWith('key:')));
      alphaStrip.classList.toggle('hidden', !showAlpha);
      if (showAlpha) {
        alphaStrip.innerHTML = '';
        let titles: string[] = [];
        if (this.selectedArchiveSource === 'steam') {
          titles = this.getFilteredArchiveSteamBase().map((g) => g.title);
        } else if (this.selectedArchiveSource === 'custom') {
          titles = this.bridge
            .getCustomGames()
            .filter((g) => this.archiveCategory === 'all' || g.consoleType === this.archiveCategory)
            .map((g) => g.title);
        } else if (this.selectedArchiveSource?.startsWith('key:')) {
          const raw = this.selectedArchiveSource.slice(4);
          const at = raw.indexOf('@');
          const key = (at >= 0 ? raw.slice(0, at) : raw).toLowerCase();
          const col = this.bridge.getMountedLibraries().find((c) => c.key.toLowerCase() === key);
          titles = (col?.games || [])
            .filter((g) => this.archiveCategory === 'all' || g.consoleType === this.archiveCategory)
            .map((g) => g.title);
        }
        const counts = new Map<string, number>();
        for (const ttl of titles) {
          for (const l of this.getArchiveTitleLetters(ttl)) {
            counts.set(l, (counts.get(l) || 0) + 1);
          }
        }
        const letters = ['', '#', ...'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('')];
        for (const l of letters) {
          const btn = document.createElement('button');
          btn.type = 'button';
          const isAll = l === '';
          const cnt = isAll ? titles.length : (counts.get(l) || 0);
          btn.className = 'bp-alpha-btn' + (this.archiveLetter === l ? ' active' : '');
          btn.textContent = isAll ? 'ALL' : l;
          btn.disabled = !isAll && cnt === 0;
          if (!isAll && cnt > 0) btn.title = `${l} (${cnt})`;
          btn.addEventListener('click', () => {
            if (isAll) {
              this.archiveLetter = '';
              this.archiveSteamLimit = 60;
              this.focusedIndex = 0;
              this.playSfx('tab');
              this.renderCurrentTab();
            } else {
              this.jumpToArchiveLetter(l);
            }
          });
          alphaStrip.appendChild(btn);
        }
      }
    }

    this.visibleEntries = this.buildEntriesForTab();
    if (this.focusedIndex >= this.visibleEntries.length) {
      this.focusedIndex = Math.max(0, this.visibleEntries.length - 1);
    }

    const shelf = this.el('bp-carousel');
    if (!shelf) return;
    shelf.innerHTML = '';

    this.visibleEntries.forEach((entry, idx) => {
      const card = document.createElement('button');
      card.type = 'button';
      card.className = 'bp-card' + (idx === this.focusedIndex ? ' focused' : '');
      card.dataset.idx = String(idx);

      const art = document.createElement('div');
      art.className = 'bp-card-art';
      art.style.background = CONSOLE_ACCENTS[entry.consoleKey] || CONSOLE_ACCENTS.ps1;
      if (entry.coverUrl) {
        const img = document.createElement('img');
        img.referrerPolicy = 'no-referrer';
        img.src = entry.coverUrl;
        img.alt = entry.title;
        if (idx >= 16) img.loading = 'lazy';
        const directFallbacks = buildStationCoverFallbacks(entry).filter((u) => u !== entry.coverUrl);
        let fbIdx = 0;
        let triedApi = false;
        const canResolveCover =
          entry.kind === 'local' ||
          entry.kind === 'server' ||
          (entry.kind === 'console' && Boolean(entry.coverLookupTitle));
        img.onerror = () => {
          if (fbIdx < directFallbacks.length) {
            const nextUrl = directFallbacks[fbIdx++];
            entry.coverUrl = nextUrl;
            img.src = nextUrl;
            if (idx === this.focusedIndex) {
              const backdrop = this.el('bp-backdrop');
              if (backdrop) {
                backdrop.style.backgroundImage = `url("${nextUrl.replace(/"/g, '\\"')}")`;
                backdrop.classList.add('has-art');
              }
            }
            return;
          }
          if (!triedApi && canResolveCover) {
            triedApi = true;
            const srv = (this.bridge.getSettings().serverUrl || '').trim() || 'https://mrtcade.online';
            const hashKey = entry.hash || (entry.steamAppId ? `STEAM_${entry.steamAppId}` : '');
            void mediaBackup
              .resolveCoverArt(srv, {
                hash: hashKey,
                title: entry.coverLookupTitle || entry.title,
                system: entry.steamAppId ? 'steam' : entry.consoleKey,
                steamAppId: entry.steamAppId,
                force: true,
              })
              .then((resolvedUrl) => {
                if (resolvedUrl && resolvedUrl !== img.src && art.isConnected) {
                  entry.coverUrl = resolvedUrl;
                  img.src = resolvedUrl;
                  if (idx === this.focusedIndex) {
                    const backdrop = this.el('bp-backdrop');
                    if (backdrop) {
                      backdrop.style.backgroundImage = `url("${resolvedUrl.replace(/"/g, '\\"')}")`;
                      backdrop.classList.add('has-art');
                    }
                  }
                } else {
                  img.remove();
                  if (!art.querySelector('.bp-card-glyph')) {
                    const glyph = document.createElement('span');
                    glyph.className = 'bp-card-glyph';
                    glyph.textContent = entry.badge;
                    art.appendChild(glyph);
                  }
                }
              });
            return;
          }
          img.remove();
          if (!art.querySelector('.bp-card-glyph')) {
            const glyph = document.createElement('span');
            glyph.className = 'bp-card-glyph';
            glyph.textContent = entry.badge;
            art.appendChild(glyph);
          }
        };
        img.onload = () => {
          // Persist verified Steam fallback URL so future opens don't retry 404
          if (fbIdx > 0 && entry.steamAppId) {
            mediaBackup.record(`STEAM_${entry.steamAppId}`, {
              title: entry.title,
              coverUrl: img.src,
              coverCheckedAt: Date.now(),
            });
          }
        };
        art.appendChild(img);
      } else {
        const glyph = document.createElement('span');
        glyph.className = 'bp-card-glyph';
        glyph.textContent = entry.badge;
        art.appendChild(glyph);
      }

      const badge = document.createElement('span');
      badge.className = 'bp-card-badge';
      badge.textContent = entry.badge;
      art.appendChild(badge);

      const meta = document.createElement('div');
      meta.className = 'bp-card-meta';
      const t = document.createElement('strong');
      t.textContent = entry.title;
      const sub = document.createElement('span');
      sub.textContent = entry.playTimeLabel || entry.subtitle;
      meta.append(t, sub);

      card.append(art, meta);
      card.addEventListener('pointerenter', (ev) => {
        if (ev.pointerType !== 'mouse') return;
        if (this.focusedIndex !== idx) {
          this.focusedIndex = idx;
          this.syncFocusVisuals(false);
        }
      });
      card.addEventListener('click', () => {
        card.blur();
        const isTouch = document.body.classList.contains('is-mobile') || document.body.classList.contains('is-apk');
        if (isTouch && this.focusedIndex !== idx) {
          this.focusedIndex = idx;
          this.playSfx('move');
          this.syncFocusVisuals(true);
          return;
        }
        this.focusedIndex = idx;
        this.syncFocusVisuals(false);
        this.triggerEntry(entry, false);
      });
      shelf.appendChild(card);
    });

    this.syncFocusVisuals(true);
    this.hydrateMissingCovers(shelf);
  }

  private hydrateMissingCovers(shelf: HTMLElement): void {
    const seq = ++this.coverHydrateSeq;
    const srv = (this.bridge.getSettings().serverUrl || '').trim() || 'https://mrtcade.online';
    const queue = this.visibleEntries
      .map((entry, idx) => ({ entry, idx }))
      .filter(
        ({ entry }) =>
          !entry.coverUrl &&
          (entry.kind === 'local' || entry.kind === 'server' || (entry.kind === 'console' && Boolean(entry.coverLookupTitle)))
      );
    if (queue.length === 0) return;

    let cursor = 0;
    const worker = async () => {
      while (cursor < queue.length && seq === this.coverHydrateSeq && this.active) {
        const item = queue[cursor++];
        const coverUrl = await mediaBackup.resolveCoverArt(srv, {
          hash: item.entry.hash || (item.entry.steamAppId ? `STEAM_${item.entry.steamAppId}` : ''),
          title: item.entry.coverLookupTitle || item.entry.title,
          system: item.entry.steamAppId ? 'steam' : item.entry.consoleKey,
          steamAppId: item.entry.steamAppId,
        });
        if (!coverUrl || seq !== this.coverHydrateSeq || !this.active) continue;
        item.entry.coverUrl = coverUrl;
        const card = shelf.querySelector<HTMLElement>(`.bp-card[data-idx="${item.idx}"]`);
        const art = card?.querySelector<HTMLElement>('.bp-card-art');
        if (art && !art.querySelector('img')) {
          const img = document.createElement('img');
          img.referrerPolicy = 'no-referrer';
          img.src = coverUrl;
          img.alt = item.entry.title;
          img.loading = 'lazy';
          img.onerror = () => img.remove();
          art.querySelector('.bp-card-glyph')?.remove();
          art.prepend(img);
        }
        if (item.idx === this.focusedIndex) {
          const backdrop = this.el('bp-backdrop');
          if (backdrop) {
            backdrop.style.backgroundImage = `url("${coverUrl.replace(/"/g, '\\"')}")`;
            backdrop.classList.add('has-art');
          }
        }
      }
    };
    const concurrency = Math.min(3, queue.length);
    for (let i = 0; i < concurrency; i++) void worker();
  }

  private moveFocus(delta: number): void {
    if (this.visibleEntries.length === 0) return;
    const next = Math.max(0, Math.min(this.visibleEntries.length - 1, this.focusedIndex + delta));
    if (next === this.focusedIndex) return;
    this.focusedIndex = next;
    this.playSfx('move');
    this.syncFocusVisuals(true);
  }

  private syncFocusVisuals(scrollIntoView: boolean): void {
    // Defensively lock outer shells to x=0 so sliding right can never push Big Picture off-screen
    const bpRoot = this.el('bp-root');
    if (bpRoot && bpRoot.scrollLeft !== 0) bpRoot.scrollLeft = 0;
    const bpShell = bpRoot?.querySelector<HTMLElement>('.bp-shell');
    if (bpShell && bpShell.scrollLeft !== 0) bpShell.scrollLeft = 0;

    const shelf = this.el('bp-carousel');
    const isXmb = this.getActiveLayout() === 'ps3-xmb';
    if (shelf) {
      shelf.querySelectorAll<HTMLElement>('.bp-card').forEach((card, i) => {
        const isFoc = i === this.focusedIndex;
        card.classList.toggle('focused', isFoc);
        if (isFoc && scrollIntoView) {
          if (isXmb) {
            const targetTop = card.offsetTop - (shelf.clientHeight - card.offsetHeight) / 2;
            const maxTop = Math.max(0, shelf.scrollHeight - shelf.clientHeight);
            shelf.scrollTo({ top: Math.max(0, Math.min(maxTop, targetTop)), behavior: 'smooth' });
          } else {
            const targetLeft = card.offsetLeft - (shelf.clientWidth - card.offsetWidth) / 2;
            const maxScroll = Math.max(0, shelf.scrollWidth - shelf.clientWidth);
            const clamped = Math.max(0, Math.min(maxScroll, targetLeft));
            shelf.scrollTo({ left: clamped, behavior: 'smooth' });
          }
        }
      });
    }

    const entry = this.visibleEntries[this.focusedIndex];
    const titleEl = this.el('bp-hero-title');
    const subEl = this.el('bp-hero-sub');
    const badgeEl = this.el('bp-hero-badge');
    const vidTagEl = this.el('bp-hero-vid-tag');
    const chipsEl = this.el('bp-meta-chips');
    const hostBtn = this.el('bp-hero-host');
    const favBtn = this.el('bp-hero-fav');
    const playBtn = this.el('bp-hero-play');
    const backdrop = this.el('bp-backdrop');
    const shelfLbl = this.el('bp-shelf-label');
    const ex = this.tx();

    if (shelfLbl) {
      shelfLbl.textContent =
        this.activeTab === 'home'
          ? `${ex.shelfLibrary} (${this.visibleEntries.length})`
          : this.activeTab === 'lobby'
            ? `${ex.shelfOnline} (${this.bridge.getLobbyRooms().length})`
            : `${this.visibleEntries.length}`;
    }

    if (entry) {
      if (titleEl) titleEl.textContent = entry.title;
      if (subEl) subEl.textContent = entry.subtitle;
      if (badgeEl) badgeEl.textContent = entry.badge;
      if (vidTagEl) vidTagEl.classList.add('hidden');
      if (hostBtn) hostBtn.classList.toggle('hidden', !entry.hostAction);
      const hubBtn = this.el('bp-hero-hub');
      if (hubBtn) {
        const showHub =
          entry.id !== 'pick-rom' &&
          (entry.kind === 'local' || entry.kind === 'server' || entry.kind === 'archive');
        hubBtn.classList.toggle('hidden', !showHub);
      }
      if (this.bridge.getSettings().bpDynamicAccent && entry.coverUrl && backdrop) {
        this.applyDynamicBoxArtTint(entry.coverUrl, backdrop);
      } else if (backdrop) {
        backdrop.style.removeProperty('--bp-dynamic-tint');
      }
      if (favBtn) {
        favBtn.classList.toggle('hidden', !entry.hash);
        favBtn.innerHTML = svgIcon(entry.favorite ? 'star-fill' : 'star-outline');
        favBtn.classList.toggle('on', Boolean(entry.favorite));
      }
      if (chipsEl) {
        chipsEl.innerHTML = '';
        const addChip = (txt: string, cls = '') => {
          const sp = document.createElement('span');
          sp.className = 'bp-mchip' + (cls ? ` ${cls}` : '');
          sp.textContent = txt;
          chipsEl.appendChild(sp);
        };
        if (entry.kind === 'local') addChip(ex.chipCached, 'ok');
        else if (entry.kind === 'server') addChip(ex.chipDownload);
        if (entry.sizeBytes && entry.sizeBytes > 0) {
          addChip(entry.sizeBytes >= 1048576 ? `${(entry.sizeBytes / 1048576).toFixed(1)} MB` : `${(entry.sizeBytes / 1024).toFixed(0)} KB`);
        }
        if (entry.playTimeLabel && entry.kind === 'local') addChip(`${ex.chipPlayed}: ${entry.playTimeLabel}`);
      }
      if (playBtn) {
        const t = this.t();
        playBtn.textContent =
          entry.actionLabel ||
          (entry.kind === 'setting'
            ? t.toggleBtn
            : entry.kind === 'room'
              ? t.joinBtn
              : entry.kind === 'archive'
                ? t.openBtn
                : t.playBtn);
      }
      if (backdrop) {
        if (entry.coverUrl) {
          backdrop.style.backgroundImage = `url("${entry.coverUrl.replace(/"/g, '\\"')}")`;
          backdrop.classList.add('has-art');
        } else {
          backdrop.style.backgroundImage = CONSOLE_ACCENTS[entry.consoleKey] || CONSOLE_ACCENTS.ps1;
          backdrop.classList.remove('has-art');
        }
      }
      if ((entry.kind === 'local' || entry.kind === 'server') && this.bridge.getSettings().bpBgVideo) {
        this.scheduleBgMedia(entry);
      } else {
        this.stopBgVideo();
      }
      this.renderActivityCards(entry);
    } else {
      this.renderActivityCards(undefined);
      this.stopBgVideo();
    }
  }

  private async refreshBatteryHud(): Promise<void> {
    const sysEl = this.el('bp-sys-bat');
    const padEl = this.el('bp-pad-bat');
    if (!sysEl && !padEl) return;

    const renderBat = (
      el: HTMLElement | null,
      present: boolean,
      pct: number,
      charging: boolean,
      prefixIcon: string,
      wired = false,
    ) => {
      if (!el) return;
      if (!present) {
        el.classList.add('hidden');
        return;
      }
      el.classList.remove('hidden');
      el.classList.toggle('charging', charging || wired);
      el.classList.toggle('low', !charging && !wired && pct >= 0 && pct <= 20);
      const clamped = Math.max(4, Math.min(100, pct >= 0 ? pct : 100));
      const label = wired ? 'USB' : pct >= 0 ? `${pct}%` : '';
      const bolt = charging ? svgIcon('bolt', 'i', 12) : '';
      el.innerHTML = `${prefixIcon}<span class="bp-bat-ico"><i class="bp-bat-fill" style="width:${clamped}%"></i></span>${bolt}${label ? `<span>${label}</span>` : ''}`;
    };

    let sysHandled = false;
    let padHandled = false;

    // 1. Native Windows EXE host (/api/system-battery: Win32 PowerStatus + XInputGetBatteryInformation)
    try {
      const mode = new URLSearchParams(window.location.search).get('mode');
      if (mode === 'exe' || mode === 'web') {
        const res = await fetch('/api/system-battery', { cache: 'no-store' });
        if (res.ok) {
          const data = await res.json();
          if (data?.laptop) {
            sysHandled = true;
            renderBat(sysEl, Boolean(data.laptop.present), Number(data.laptop.percent ?? -1), Boolean(data.laptop.charging), '');
          }
          if (data?.gamepad && data.gamepad.present) {
            padHandled = true;
            renderBat(
              padEl,
              true,
              Number(data.gamepad.percent ?? 100),
              false,
              svgIcon('gamepad', 'i', 14),
              Boolean(data.gamepad.wired),
            );
          }
        }
      }
    } catch {}

    // 2. Standard Chromium / WebView2 / Android Battery API fallback for laptop/phone battery
    if (!sysHandled && typeof (navigator as any).getBattery === 'function') {
      try {
        const bat = await (navigator as any).getBattery();
        if (bat && typeof bat.level === 'number') {
          const pct = Math.round(bat.level * 100);
          const likelyDesktopNoBat = bat.charging && pct === 100 && bat.chargingTime === 0 && bat.dischargingTime === Infinity;
          renderBat(sysEl, !likelyDesktopNoBat, pct, Boolean(bat.charging), '');
          sysHandled = true;
        }
      } catch {}
    }
    if (!sysHandled && isAndroidApk()) {
      try {
        const info = await getAndroidDeviceInfoV33();
        if (info && typeof info.batteryPct === 'number' && info.batteryPct >= 0) {
          renderBat(sysEl, true, info.batteryPct, Boolean(info.charging), '');
          sysHandled = true;
        }
      } catch {}
    }
    if (!sysHandled && sysEl) sysEl.classList.add('hidden');

    // 3. Web Gamepad API + Native HID battery fallback
    if (!padHandled) {
      const pads = getPhysicalGamepads();
      const first = pads[0] as any;
      if (first) {
        const rawBat = first.battery;
        if (rawBat && typeof rawBat.level === 'number') {
          renderBat(padEl, true, Math.round(rawBat.level * 100), Boolean(rawBat.charging), svgIcon('gamepad', 'i', 14), false);
        } else if (rawBat && rawBat.wireless) {
          renderBat(padEl, true, 100, false, svgIcon('gamepad', 'i', 14), false);
          const sp = padEl?.querySelector('span:last-child');
          if (sp) sp.textContent = 'BT';
        } else {
          renderBat(padEl, true, 100, false, svgIcon('gamepad', 'i', 14), true);
        }
      } else if (padEl) {
        padEl.classList.add('hidden');
      }
    }
  }

  // ---------- Blurred YouTube Background Video Player ----------

  private updateVideoMuteChip(): void {
    const btn = this.el('bp-vid-mute');
    if (!btn) return;
    const s = this.bridge.getSettings();
    const playing = Boolean((this.activeVideoId || this.activeMp4Url || this.activeThemeVideoId) && s.bpBgVideo);
    btn.classList.toggle('hidden', !playing);
    const muted = !s.bpBgVideoSound || s.muted || (s.bpBgVideoVolume ?? 30) <= 0;
    btn.innerHTML = svgIcon(muted ? 'volume-mute' : 'volume-on');
    btn.title = muted ? this.tx().vidUnmute : this.tx().vidMute;
  }

  private clearBgTimers(): void {
    if (this.bgRevealTimer !== null) {
      clearTimeout(this.bgRevealTimer);
      this.bgRevealTimer = null;
    }
    if (this.trailerWatchdogTimer !== null) {
      clearTimeout(this.trailerWatchdogTimer);
      this.trailerWatchdogTimer = null;
    }
    if (this.themeWatchdogTimer !== null) {
      clearTimeout(this.themeWatchdogTimer);
      this.themeWatchdogTimer = null;
    }
  }

  private ensureYouTubeApi(cb: () => void): void {
    if ((window as any).YT?.Player) {
      cb();
      return;
    }
    const prevCb = (window as any).onYouTubeIframeAPIReady;
    (window as any).onYouTubeIframeAPIReady = () => {
      try { prevCb?.(); } catch {}
      cb();
    };
    if (!this.ytApiLoading) {
      this.ytApiLoading = true;
      const sc = document.createElement('script');
      sc.src = 'https://www.youtube.com/iframe_api';
      sc.async = true;
      document.head.appendChild(sc);
    }
  }

  private dedupeIds(list: Array<string | undefined | null>): string[] {
    const out: string[] = [];
    const seen = new Set<string>();
    for (const raw of list) {
      const id = String(raw || '').trim();
      if (id.length === 11 && !seen.has(id)) {
        seen.add(id);
        out.push(id);
      }
    }
    return out;
  }

  private scheduleBgMedia(entry: BpEntry): void {
    if (this.bgVideoDebounce !== null) {
      clearTimeout(this.bgVideoDebounce);
      this.bgVideoDebounce = null;
    }
    const s = this.bridge.getSettings();
    if (!s.bpBgVideo) {
      this.stopBgVideo();
      return;
    }
    const seq = ++this.desiredMediaSeq;
    const mode = s.bpBgMediaMode || 'trailer';
    const wantTheme = mode === 'trailer-theme' || mode === 'theme-only';

    const mediaHash = entry.hash || (entry.steamAppId ? `STEAM_${entry.steamAppId}` : '');
    const backup = mediaBackup.lookup(mediaHash, entry.title);
    const isV2 = backup?.autoVer === 4;
    const knownMp4 = entry.mp4Url || backup?.mp4Url || '';
    const knownVid = entry.videoId || backup?.videoId || '';
    const knownTheme = entry.themeVideoId || backup?.themeVideoId || '';
    const knownStart = Number(entry.videoStartSec || backup?.videoStartSec || 0) || 0;

    // Fast path: already playing exact same media and already upgraded to v2 candidates
    if (
      isV2 &&
      ((mode === 'theme-only' && knownTheme && knownTheme === this.activeThemeVideoId) ||
        (mode !== 'theme-only' && knownMp4 && knownMp4 === this.activeMp4Url) ||
        (mode !== 'theme-only' && !knownMp4 && knownVid && knownVid === this.activeVideoId)) &&
      (!wantTheme || !knownTheme || knownTheme === this.activeThemeVideoId)
    ) {
      this.updateVideoMuteChip();
      return;
    }

    // Immediately hide video layer while switching so YouTube never shows pause/buffering icons
    if (this.bgRevealTimer !== null) {
      clearTimeout(this.bgRevealTimer);
      this.bgRevealTimer = null;
    }
    this.el('bp-video-layer')?.classList.remove('playing');

    this.bgVideoDebounce = window.setTimeout(async () => {
      this.bgVideoDebounce = null;
      if (seq !== this.desiredMediaSeq || !this.active || this.bridge.isPlayingView() || document.hidden) return;
      const curS = this.bridge.getSettings();
      if (!curS.bpBgVideo) return;

      let mp4Url = knownMp4;
      let trailerList = this.dedupeIds([knownVid, ...(backup?.trailerVideoIds || [])]);
      let themeList = this.dedupeIds([knownTheme, ...(backup?.themeVideoIds || [])]);
      let startSec = knownStart;
      let backdropUrl = backup?.backdropUrl || '';

      const needsAuto =
        curS.bpAutoFetchMedia !== false &&
        (!isV2 ||
          (mode !== 'theme-only' && !mp4Url && trailerList.length === 0) ||
          (wantTheme && themeList.length === 0));

      if (needsAuto) {
        const srv = (curS.serverUrl || '').trim() || 'https://mrtcade.online';
        const resolved = await mediaBackup.resolveAutoMedia(srv, {
          hash: mediaHash,
          title: entry.title,
          system: entry.steamAppId ? 'steam' : entry.consoleKey,
          steamAppId: entry.steamAppId,
          wantTheme,
        });
        if (seq !== this.desiredMediaSeq || !this.active || this.bridge.isPlayingView() || document.hidden) return;
        if (resolved) {
          mp4Url = mp4Url || resolved.mp4Url || '';
          const resTrailers = this.dedupeIds([
            ...(resolved.autoVer === 4 ? [] : [knownVid]),
            resolved.videoId,
            ...(resolved.trailerVideoIds || []),
            knownVid,
          ]);
          const resThemes = this.dedupeIds([
            resolved.themeVideoId,
            ...(resolved.themeVideoIds || []),
            ...(resolved.autoVer === 4 ? [] : [knownTheme]),
          ]);
          if (resTrailers.length) trailerList = resTrailers;
          if (resThemes.length) themeList = resThemes;
          if (typeof resolved.videoStartSec === 'number' && (resolved.videoStartSec > 0 || !knownStart)) {
            startSec = resolved.videoStartSec;
          }
          backdropUrl = backdropUrl || resolved.backdropUrl || '';
          if (mp4Url) entry.mp4Url = mp4Url;
          if (trailerList[0]) entry.videoId = trailerList[0];
          if (themeList[0]) entry.themeVideoId = themeList[0];
          entry.videoStartSec = startSec;
        }
      }

      if (backdropUrl && !entry.coverUrl) {
        const bd = this.el('bp-backdrop');
        if (bd) {
          bd.style.backgroundImage = `url("${backdropUrl.replace(/"/g, '\\"')}")`;
          bd.classList.add('has-art');
        }
      }

      if (!mp4Url && trailerList.length === 0 && themeList.length === 0) {
        this.stopBgVideo();
        return;
      }

      this.activeMediaHash = mediaHash;
      this.activeMediaTitle = entry.title;

      const curMode = curS.bpBgMediaMode || 'trailer';
      const wantSound = Boolean(curS.bpBgVideoSound && !curS.muted && (curS.bpBgVideoVolume ?? 30) > 0);
      const vol = Math.max(0, Math.min(100, Number(curS.bpBgVideoVolume ?? 30)));

      // 1. Visual trailer layer (native Steam MP4/WebM preferred, fallback to YouTube candidates)
      if (curMode !== 'theme-only') {
        const trailerSound = curMode === 'trailer' && wantSound;
        if (mp4Url) {
          this.pauseYtTrailer();
          this.startBgMp4(mp4Url, startSec, trailerSound, vol, trailerList);
        } else if (trailerList.length > 0) {
          this.stopBgMp4();
          this.startBgVideo(trailerList, startSec, trailerSound, vol);
        } else {
          this.stopBgMp4();
          this.pauseYtTrailer();
          this.el('bp-video-layer')?.classList.remove('playing');
        }
      } else {
        this.stopBgMp4();
        this.pauseYtTrailer();
        this.el('bp-video-layer')?.classList.remove('playing');
      }

      // 2. Theme Song OST layer (multi-candidate fallback for trailer-theme and theme-only modes)
      if ((curMode === 'trailer-theme' || curMode === 'theme-only') && themeList.length > 0 && wantSound) {
        this.startBgThemeAudio(themeList, vol);
      } else {
        this.stopBgThemeAudio();
      }
      this.updateVideoMuteChip();
    }, 520);
  }

  private startBgMp4(
    url: string,
    startSec: number,
    wantSound: boolean,
    vol: number,
    ytFallbackIds: string[] = []
  ): void {
    const el = this.el<HTMLVideoElement>('bp-bg-mp4');
    if (!el) return;
    this.el('bp-yt-mount')?.classList.add('hidden');
    if (this.bgHls) {
      try { this.bgHls.destroy(); } catch {}
      this.bgHls = null;
    }
    this.activeMp4Url = url;
    this.activeVideoId = '';
    this.trailerStartSec = startSec;
    el.classList.remove('hidden');
    el.controls = false;
    el.disablePictureInPicture = true;
    el.playsInline = true;
    el.loop = startSec <= 0;
    el.muted = !wantSound;
    el.volume = wantSound ? vol / 100 : 0;

    let seekedToStart = startSec <= 0;
    const reveal = () => {
      if (this.activeMp4Url !== url || !this.active || this.bridge.isPlayingView()) return;
      if (startSec > 0 && !seekedToStart && Number.isFinite(el.duration) && el.duration > startSec + 3 && el.currentTime < startSec - 0.3) {
        try { el.currentTime = startSec; } catch {}
        seekedToStart = true;
        return;
      }
      this.el('bp-video-layer')?.classList.add('playing');
    };

    const tryPlay = () => {
      el.play().catch(() => {
        if (this.activeMp4Url !== url) return;
        el.muted = true;
        el.play().catch(() => {});
      });
    };

    const fallbackToYt = () => {
      if (this.activeMp4Url !== url) return;
      this.stopBgMp4();
      if (ytFallbackIds.length > 0) {
        this.startBgVideo(ytFallbackIds, startSec, wantSound, vol);
      }
    };

    el.onloadedmetadata = () => {
      if (this.activeMp4Url !== url) return;
      if (startSec > 0 && Number.isFinite(el.duration) && el.duration > startSec + 3 && el.currentTime < startSec - 0.3) {
        try {
          el.currentTime = startSec;
          seekedToStart = true;
        } catch {}
      } else {
        seekedToStart = true;
      }
    };
    el.onplaying = reveal;
    el.onseeked = () => {
      if (this.activeMp4Url === url && !el.paused) reveal();
    };
    el.onwaiting = () => {
      if (this.activeMp4Url === url) this.el('bp-video-layer')?.classList.remove('playing');
    };
    el.onended = () => {
      if (this.activeMp4Url !== url || !this.active || this.bridge.isPlayingView()) return;
      try {
        el.currentTime = startSec > 0 && Number.isFinite(el.duration) && el.duration > startSec + 3 ? startSec : 0;
        void el.play().catch(() => {});
      } catch {}
    };
    el.onerror = fallbackToYt;

    const isHls = /\.m3u8(\?|$)/i.test(url);
    if (isHls && Hls.isSupported()) {
      const hls = new Hls({
        startPosition: startSec > 0 ? startSec : -1,
        maxBufferLength: 14,
        maxMaxBufferLength: 28,
        enableWorker: true,
      });
      this.bgHls = hls;
      hls.on(Hls.Events.MANIFEST_PARSED, () => {
        if (this.activeMp4Url !== url) return;
        seekedToStart = true;
        tryPlay();
      });
      hls.on(Hls.Events.ERROR, (_ev, data) => {
        if (data?.fatal && this.activeMp4Url === url) {
          fallbackToYt();
        }
      });
      hls.loadSource(url);
      hls.attachMedia(el);
    } else {
      if (el.src !== url) el.src = url;
      tryPlay();
    }
  }

  private stopBgMp4(): void {
    const el = this.el<HTMLVideoElement>('bp-bg-mp4');
    this.activeMp4Url = '';
    if (this.bgHls) {
      try { this.bgHls.destroy(); } catch {}
      this.bgHls = null;
    }
    if (!el) return;
    el.onloadedmetadata = null;
    el.onplaying = null;
    el.onseeked = null;
    el.onwaiting = null;
    el.onended = null;
    el.onerror = null;
    try {
      el.pause();
      el.removeAttribute('src');
      el.load();
    } catch {}
    el.classList.add('hidden');
  }

  private pauseYtTrailer(): void {
    this.activeVideoId = '';
    if (this.bgRevealTimer !== null) {
      clearTimeout(this.bgRevealTimer);
      this.bgRevealTimer = null;
    }
    if (this.trailerWatchdogTimer !== null) {
      clearTimeout(this.trailerWatchdogTimer);
      this.trailerWatchdogTimer = null;
    }
    this.el('bp-video-layer')?.classList.remove('playing');
    this.el('bp-yt-mount')?.classList.add('hidden');
    if (this.ytPlayer && this.ytReady) {
      try {
        this.ytPlayer.mute?.();
        this.ytPlayer.pauseVideo?.();
      } catch {}
    }
  }

  private startBgThemeAudio(candidates: string[], vol: number): void {
    const list = this.dedupeIds(candidates);
    if (list.length === 0) {
      this.stopBgThemeAudio();
      return;
    }
    this.themeCandidates = list;
    this.themeVol = vol;

    if (this.activeThemeVideoId && list.includes(this.activeThemeVideoId) && this.ytThemePlayer && this.ytThemeReady) {
      try {
        this.ytThemePlayer.unMute?.();
        this.ytThemePlayer.setVolume?.(vol);
        this.ytThemePlayer.playVideo?.();
      } catch {}
      return;
    }
    this.loadThemeCandidate(0);
  }

  private loadThemeCandidate(idx: number): void {
    if (this.themeWatchdogTimer !== null) {
      clearTimeout(this.themeWatchdogTimer);
      this.themeWatchdogTimer = null;
    }
    if (idx >= this.themeCandidates.length) {
      this.stopBgThemeAudio();
      return;
    }
    const themeVideoId = this.themeCandidates[idx];
    this.themeCandIdx = idx;
    this.activeThemeVideoId = themeVideoId;

    // Watchdog: if YouTube fails silently or stalls on an embed-restricted track, advance to next candidate
    this.themeWatchdogTimer = window.setTimeout(() => {
      this.themeWatchdogTimer = null;
      if (this.activeThemeVideoId !== themeVideoId || !this.active || this.bridge.isPlayingView()) return;
      const st = this.ytThemePlayer?.getPlayerState?.();
      if (st !== 1) {
        this.loadThemeCandidate(idx + 1);
      }
    }, 4500);

    this.ensureYouTubeApi(() => {
      if (!this.active || this.bridge.isPlayingView() || this.activeThemeVideoId !== themeVideoId) return;
      const YT = (window as any).YT;
      if (!YT?.Player) return;
      if (this.ytThemePlayer && this.ytThemeReady) {
        try {
          this.ytThemePlayer.loadVideoById({ videoId: themeVideoId, startSeconds: 0 });
          this.ytThemePlayer.unMute?.();
          this.ytThemePlayer.setVolume?.(this.themeVol);
        } catch {
          this.loadThemeCandidate(idx + 1);
        }
        return;
      }
      const mount = this.el('bp-yt-theme-mount');
      if (!mount) return;
      mount.innerHTML = '';
      const host = document.createElement('div');
      host.id = 'bp-yt-theme-host';
      mount.appendChild(host);
      this.ytThemeReady = false;
      try {
        this.ytThemePlayer = new YT.Player(host, {
          videoId: themeVideoId,
          playerVars: {
            autoplay: 1,
            controls: 0,
            disablekb: 1,
            fs: 0,
            playsinline: 1,
            origin: window.location.origin,
          },
          events: {
            onReady: (ev: any) => {
              this.ytThemeReady = true;
              if (!this.active || this.bridge.isPlayingView() || !this.activeThemeVideoId) {
                try { ev.target.stopVideo?.(); ev.target.mute?.(); } catch {}
                return;
              }
              try {
                if (this.activeThemeVideoId !== themeVideoId) {
                  ev.target.loadVideoById({ videoId: this.activeThemeVideoId, startSeconds: 0 });
                }
                ev.target.unMute?.();
                ev.target.setVolume?.(this.themeVol);
                ev.target.playVideo?.();
              } catch {}
            },
            onStateChange: (ev: any) => {
              if (!this.activeThemeVideoId) return;
              if (ev.data === 1) {
                // Playing cleanly — cancel watchdog and promote this working OST to primary in cache
                if (this.themeWatchdogTimer !== null) {
                  clearTimeout(this.themeWatchdogTimer);
                  this.themeWatchdogTimer = null;
                }
                if (this.themeCandIdx > 0 && this.activeMediaTitle) {
                  const working = this.activeThemeVideoId;
                  const reordered = [working, ...this.themeCandidates.filter((id) => id !== working)];
                  mediaBackup.record(this.activeMediaHash, {
                    title: this.activeMediaTitle,
                    themeVideoId: working,
                    themeVideoIds: reordered,
                    autoVer: 4,
                  });
                }
              } else if (ev.data === 0 && this.active && !this.bridge.isPlayingView() && this.activeThemeVideoId) {
                try { ev.target.seekTo?.(0, true); ev.target.playVideo?.(); } catch {}
              }
            },
            onError: () => {
              if (!this.active || this.bridge.isPlayingView() || !this.activeThemeVideoId) return;
              this.loadThemeCandidate(this.themeCandIdx + 1);
            },
          },
        });
      } catch {
        this.loadThemeCandidate(idx + 1);
      }
    });
  }

  private stopBgThemeAudio(): void {
    this.activeThemeVideoId = '';
    if (this.themeWatchdogTimer !== null) {
      clearTimeout(this.themeWatchdogTimer);
      this.themeWatchdogTimer = null;
    }
    if (this.ytThemePlayer && this.ytThemeReady) {
      try {
        this.ytThemePlayer.mute?.();
        this.ytThemePlayer.pauseVideo?.();
      } catch {}
    }
  }

  private startBgVideo(candidates: string[], startSec: number, wantSound = true, targetVol = 30): void {
    const list = this.dedupeIds(candidates);
    if (list.length === 0) {
      this.pauseYtTrailer();
      return;
    }
    this.trailerCandidates = list;
    this.trailerStartSec = Math.max(0, startSec || 0);
    this.trailerWantSound = wantSound;
    this.trailerVol = targetVol;
    this.loadTrailerCandidate(0);
  }

  private loadTrailerCandidate(idx: number): void {
    if (this.bgRevealTimer !== null) {
      clearTimeout(this.bgRevealTimer);
      this.bgRevealTimer = null;
    }
    if (this.trailerWatchdogTimer !== null) {
      clearTimeout(this.trailerWatchdogTimer);
      this.trailerWatchdogTimer = null;
    }
    this.el('bp-video-layer')?.classList.remove('playing');

    if (idx >= this.trailerCandidates.length) {
      this.pauseYtTrailer();
      return;
    }

    const videoId = this.trailerCandidates[idx];
    this.trailerCandIdx = idx;
    this.activeVideoId = videoId;
    this.desiredVideoId = videoId;
    this.desiredVideoStart = this.trailerStartSec;
    this.el('bp-yt-mount')?.classList.remove('hidden');
    this.updateVideoMuteChip();

    const applyPlayerVolume = (player: any) => {
      try {
        if (!this.trailerWantSound) {
          player.mute?.();
        } else {
          player.unMute?.();
          player.setVolume?.(this.trailerVol);
        }
      } catch {}
    };

    // Watchdog: if YouTube age-gates or stalls without entering PLAYING, advance to next trailer candidate
    this.trailerWatchdogTimer = window.setTimeout(() => {
      this.trailerWatchdogTimer = null;
      if (this.activeVideoId !== videoId || !this.active || this.bridge.isPlayingView()) return;
      const st = this.ytPlayer?.getPlayerState?.();
      if (st !== 1) {
        this.loadTrailerCandidate(idx + 1);
      }
    }, 6000);

    const effectiveStart = this.trailerStartSec >= 6 ? this.trailerStartSec - 4 : this.trailerStartSec;
    this.ensureYouTubeApi(() => {
      if (!this.active || this.bridge.isPlayingView() || this.activeVideoId !== videoId) return;
      const YT = (window as any).YT;
      if (!YT?.Player) return;
      if (this.ytPlayer && this.ytReady) {
        try {
          this.ytPlayer.loadVideoById({ videoId, startSeconds: effectiveStart });
          applyPlayerVolume(this.ytPlayer);
        } catch {
          this.loadTrailerCandidate(idx + 1);
        }
        return;
      }
      const mount = this.el('bp-yt-mount');
      if (!mount) return;
      mount.innerHTML = '';
      const host = document.createElement('div');
      host.id = 'bp-yt-player-host';
      mount.appendChild(host);
      this.ytReady = false;
      try {
        this.ytPlayer = new YT.Player(host, {
          videoId,
          playerVars: {
            autoplay: 1,
            controls: 0,
            disablekb: 1,
            fs: 0,
            iv_load_policy: 3,
            modestbranding: 1,
            playsinline: 1,
            rel: 0,
            start: effectiveStart,
            origin: window.location.origin,
          },
          events: {
            onReady: (ev: any) => {
              this.ytReady = true;
              if (!this.active || this.bridge.isPlayingView() || !this.activeVideoId) {
                try { ev.target.stopVideo?.(); ev.target.mute?.(); } catch {}
                return;
              }
              applyPlayerVolume(ev.target);
              try {
                const effStart = this.trailerStartSec >= 6 ? this.trailerStartSec - 4 : this.trailerStartSec;
                if (this.activeVideoId !== videoId) {
                  ev.target.loadVideoById({ videoId: this.activeVideoId, startSeconds: effStart });
                } else {
                  ev.target.playVideo?.();
                }
              } catch {}
            },
            onStateChange: (ev: any) => {
              if (this.activeMp4Url) return;
              const curId = this.activeVideoId;
              if (!curId || !this.active || this.bridge.isPlayingView()) {
                this.el('bp-video-layer')?.classList.remove('playing');
                return;
              }
              if (ev.data === 1) {
                // PLAYING: YouTube's embed player shows #player-control-overlay.fadein (centered grey pause icon)
                // for ~4.0s after playback begins on all platforms. Pre-roll hidden for 4450ms so the icon
                // and any ESRB warning slate are 100% gone before fading the backdrop in.
                if (this.trailerWatchdogTimer !== null) {
                  clearTimeout(this.trailerWatchdogTimer);
                  this.trailerWatchdogTimer = null;
                }
                const effStart = this.trailerStartSec >= 6 ? this.trailerStartSec - 4 : this.trailerStartSec;
                const curTime = Number(ev.target.getCurrentTime?.() || 0);
                if (effStart > 0 && curTime < effStart - 0.8) {
                  this.el('bp-video-layer')?.classList.remove('playing');
                  try { ev.target.seekTo?.(effStart, true); } catch {}
                }
                if (this.bgRevealTimer !== null) clearTimeout(this.bgRevealTimer);
                this.bgRevealTimer = window.setTimeout(() => {
                  this.bgRevealTimer = null;
                  if (
                    this.activeVideoId === curId &&
                    this.active &&
                    !this.bridge.isPlayingView() &&
                    this.ytPlayer?.getPlayerState?.() === 1
                  ) {
                    const nowTime = Number(this.ytPlayer?.getCurrentTime?.() || 0);
                    if (this.trailerStartSec > 0 && nowTime < this.trailerStartSec - 0.8) {
                      try { this.ytPlayer.seekTo?.(this.trailerStartSec, true); } catch {}
                      this.bgRevealTimer = window.setTimeout(() => {
                        this.bgRevealTimer = null;
                        if (
                          this.activeVideoId === curId &&
                          this.active &&
                          !this.bridge.isPlayingView() &&
                          this.ytPlayer?.getPlayerState?.() === 1
                        ) {
                          this.el('bp-video-layer')?.classList.add('playing');
                        }
                      }, 4450);
                      return;
                    }
                    this.el('bp-video-layer')?.classList.add('playing');
                  }
                }, 4450);

                if (this.trailerCandIdx > 0 && this.activeMediaTitle) {
                  const reordered = [curId, ...this.trailerCandidates.filter((id) => id !== curId)];
                  mediaBackup.record(this.activeMediaHash, {
                    title: this.activeMediaTitle,
                    videoId: curId,
                    trailerVideoIds: reordered,
                    videoStartSec: this.trailerStartSec,
                    autoVer: 4,
                  });
                }
              } else if (ev.data === 0) {
                // ENDED: hide during seek and loop from trailerStartSec (skipping age-rating slate again)
                this.el('bp-video-layer')?.classList.remove('playing');
                try { ev.target.seekTo?.(this.trailerStartSec, true); ev.target.playVideo?.(); } catch {}
              } else {
                // BUFFERING (3), PAUSED (2), UNSTARTED (-1), CUED (5): keep layer completely hidden so spinner/pause icons never show
                if (this.bgRevealTimer !== null) {
                  clearTimeout(this.bgRevealTimer);
                  this.bgRevealTimer = null;
                }
                this.el('bp-video-layer')?.classList.remove('playing');
              }
            },
            onError: () => {
              if (!this.active || this.bridge.isPlayingView() || !this.activeVideoId) return;
              this.loadTrailerCandidate(this.trailerCandIdx + 1);
            },
          },
        });
      } catch {
        this.loadTrailerCandidate(idx + 1);
      }
    });
  }

  private stopBgVideo(): void {
    this.desiredMediaSeq++;
    if (this.bgVideoDebounce !== null) {
      clearTimeout(this.bgVideoDebounce);
      this.bgVideoDebounce = null;
    }
    this.clearBgTimers();
    this.desiredVideoId = '';
    this.el('bp-video-layer')?.classList.remove('playing');
    this.stopBgMp4();
    this.pauseYtTrailer();
    this.stopBgThemeAudio();
    this.updateVideoMuteChip();
  }

  private showOvToast(msg: string): void {
    const el = this.el('bp-ov-toast');
    if (!el) return;
    el.textContent = msg;
    el.classList.remove('hidden');
    if (this.ovToastTimer !== null) clearTimeout(this.ovToastTimer);
    this.ovToastTimer = window.setTimeout(() => {
      el.classList.add('hidden');
      this.ovToastTimer = null;
    }, 1700);
  }

  private stopOvMetaTimer(): void {
    if (this.ovMetaTimer !== null) {
      clearInterval(this.ovMetaTimer);
      this.ovMetaTimer = null;
    }
  }

  private refreshOverlayTelemetry(): void {
    const liveMeta = this.el('bp-ov-live-meta');
    if (!liveMeta) return;
    const fpsTxt = document.getElementById('ro-fps')?.textContent || '60';
    const pingTxt = document.getElementById('ro-ping')?.textContent || '—';
    liveMeta.textContent = pingTxt !== '—' ? `● ${fpsTxt} FPS · ${pingTxt}` : `● ${fpsTxt} FPS · Solo`;
  }

  private toggleInGameOverlay(): void {
    this.setInGameOverlay(!this.inGameOverlayOpen);
  }

  private setInGameOverlay(open: boolean): void {
    this.inGameOverlayOpen = open;
    const ov = this.el('bp-ingame-overlay');
    if (!ov) return;
    ov.classList.toggle('hidden', !open);
    this.stopOvMetaTimer();

    if (open) {
      document.body.classList.remove('bp-room-drawer');
      this.bridge.setInputBlocked(true);
      this.playSfx('tab');
      const s = this.bridge.getSettings();
      const titleEl = this.el('bp-ov-game');
      if (titleEl) titleEl.textContent = this.bridge.getCurrentGameTitle() || 'Oyun';
      this.refreshOverlayTelemetry();
      this.ovMetaTimer = window.setInterval(() => this.refreshOverlayTelemetry(), 500);

      const ovVol = this.el<HTMLInputElement>('bp-ov-vol');
      if (ovVol) ovVol.value = String(s.muted ? 0 : s.volume);
      const ovVolOut = this.el('bp-ov-vol-out');
      if (ovVolOut) ovVolOut.textContent = s.muted ? this.t().ovMuted : `%${s.volume}`;
      const ovFilter = this.el<HTMLSelectElement>('bp-ov-filter');
      if (ovFilter) ovFilter.value = s.videoFilter;
      const ovBezel = this.el<HTMLSelectElement>('bp-ov-bezel');
      if (ovBezel) ovBezel.value = s.bezel;
      const ovAspect = this.el<HTMLSelectElement>('bp-ov-aspect');
      if (ovAspect) ovAspect.value = s.aspect;
      setTimeout(() => this.el('bp-ov-resume')?.focus(), 40);
    } else {
      const drawerOpen = document.body.classList.contains('bp-room-drawer');
      this.bridge.setInputBlocked(drawerOpen);
      if (!drawerOpen && this.bridge.isPlayingView()) {
        this.bridge.focusGame();
      }
    }
  }

  private syncProfileAndClock(): void {
    const now = new Date();
    const clk = this.el('bp-clock');
    if (clk) {
      clk.textContent = now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    }
    const onlineTxt = this.el('bp-online-txt');
    const onlinePill = this.el('bp-online-pill');
    if (onlineTxt) {
      const n = this.bridge.getOnlineCount();
      const rooms = this.bridge.getLobbyRooms().length;
      onlineTxt.textContent = rooms > 0 ? `${n} · ${rooms}` : `${n}`;
      if (onlinePill) {
        onlinePill.title = rooms > 0
          ? `${n} ${this.tx().widgetOnline} · ${rooms} rooms`
          : `${n} ${this.tx().widgetOnline}`;
      }
    }
    const prof = this.bridge.getProfile();
    const nickEl = this.el('bp-nick');
    if (nickEl) nickEl.textContent = prof.nick;
    const avEl = this.el('bp-avatar');
    if (avEl) {
      if (prof.profilePhoto) {
        avEl.innerHTML = `<img src="${prof.profilePhoto}" alt="" />`;
      } else {
        const initials = (prof.nick || 'P')
          .trim()
          .split(/\s+/)
          .map((w) => w[0] || '')
          .join('')
          .toUpperCase()
          .slice(0, 2) || 'P';
        avEl.textContent = initials;
      }
    }
  }

  private updatePromptBar(): void {
    const host = this.el('bp-prompts');
    const padLabel = this.el('bp-pad-label');
    if (!host) return;
    const t = this.t();
    const layoutTag = ({ ps5: 'Horizon', 'ps3-xmb': 'Wave', 'ps4-orbis': 'Ribbon', 'xbox-dash': 'Blade' } as Record<string, string>)[this.getActiveLayout()] || 'Horizon';
    const kbSvg = '<svg class="i" viewBox="0 0 24 24"><rect x="2" y="6" width="20" height="12" rx="2"/><path d="M6 10h.01M10 10h.01M14 10h.01M18 10h.01M8 14h8"/></svg>';
    const padSvg = '<svg class="i" viewBox="0 0 24 24"><path d="M6 11h4M8 9v4M15 12h.01M18 10h.01"/><path d="M17.32 5H6.68a4 4 0 0 0-3.978 3.59c-.006.052-.01.101-.017.152C2.604 9.416 2 14.456 2 16a3 3 0 0 0 3 3c1 0 1.5-.5 2-1l1.414-1.414A2 2 0 0 1 9.828 16h4.344a2 2 0 0 1 1.414.586L17 18c.5.5 1 1 2 1a3 3 0 0 0 3-3c0-1.545-.604-6.584-.685-7.258-.007-.05-.011-.1-.017-.151A4 4 0 0 0 17.32 5z"/></svg>';
    if (this.padStyle === 'ps') {
      if (padLabel) {
        padLabel.innerHTML = padSvg;
        padLabel.title = t.padPs;
        padLabel.classList.add('pad-connected');
      }
      host.innerHTML =
        `<span><kbd>${svgIcon('ps-cross', 'i', 12)}</kbd> ${t.promptSelect}</span><span><kbd>${svgIcon('ps-circle', 'i', 12)}</kbd> ${t.promptBack}</span><span><kbd>${svgIcon('ps-square', 'i', 12)}</kbd> ${t.promptHost}</span><span><kbd>${svgIcon('ps-triangle', 'i', 12)}</kbd> Search</span><span><kbd>L1/R1</kbd> ${t.promptTab}</span><span><kbd>L1+R1+Start</kbd> ${t.promptQuickMenu}</span><span class="bp-prompt-layout">${layoutTag}</span>`;
    } else if (this.padStyle === 'xbox') {
      if (padLabel) {
        padLabel.innerHTML = padSvg;
        padLabel.title = t.padXbox;
        padLabel.classList.add('pad-connected');
      }
      host.innerHTML =
        `<span><kbd>A</kbd> ${t.promptSelect}</span><span><kbd>B</kbd> ${t.promptBack}</span><span><kbd>X</kbd> ${t.promptHost}</span><span><kbd>Y</kbd> Search</span><span><kbd>LB/RB</kbd> ${t.promptTab}</span><span><kbd>LB+RB+Start</kbd> ${t.promptQuickMenu}</span><span class="bp-prompt-layout">${layoutTag}</span>`;
    } else {
      if (padLabel) {
        padLabel.innerHTML = kbSvg;
        padLabel.title = t.padKb;
        padLabel.classList.remove('pad-connected');
      }
      host.innerHTML =
        `<span><kbd>${this.getActiveLayout() === 'ps3-xmb' ? '↑ ↓' : '← →'}</kbd> ${t.promptNav}</span><span><kbd>Enter</kbd> ${t.promptSelect}</span><span><kbd>X</kbd> ${t.promptHost}</span><span><kbd>/</kbd> Search</span><span><kbd>${this.getActiveLayout() === 'ps3-xmb' ? '← →' : 'Q / E'}</kbd> ${t.promptTab}</span><span><kbd>Shift+Tab</kbd> ${t.promptInGame}</span><span><kbd>Esc</kbd> Quick Actions</span><span class="bp-prompt-layout">${layoutTag}</span>`;
    }
  }

  private startGamepadPolling(): void {
    if (this.padRaf !== null) cancelAnimationFrame(this.padRaf);
    this.prevPadButtons.clear();

    const poll = (now: number) => {
      if (!this.active) return;
      const rpViewer = document.getElementById('rp-viewer');
      const rpModal = document.getElementById('remote-play-modal') as HTMLDialogElement | null;
      const rpBusy = Boolean((rpViewer && !rpViewer.classList.contains('hidden')) || rpModal?.open);
      if (this.externalRunning || rpBusy) {
        this.padRaf = requestAnimationFrame(poll);
        return;
      }
      startNativeGamepadBridge();
      const pads = getPhysicalGamepads();
      const pad: Gamepad | null = pads[0] ?? null;

      const nextStyle: 'kb' | 'xbox' | 'ps' = !pad
        ? 'kb'
        : /DualSense|DualShock|PlayStation|054c|Wireless Controller/i.test(pad.id)
          ? 'ps'
          : 'xbox';
      if (nextStyle !== this.padStyle) {
        this.padStyle = nextStyle;
        this.updatePromptBar();
      }

      if (pad) {
        const down = (idx: number) => Boolean(pad!.buttons[idx]?.pressed);
        const justPressed = (idx: number) => down(idx) && !this.prevPadButtons.has(idx);

        // Big Picture On-Screen Keyboard captures all gamepad input while open
        if (bigPictureOsk.isOpen()) {
          const oskRes = bigPictureOsk.stepGamepad(pad, this.prevPadButtons, now);
          if (oskRes.sfx) this.playSfx(oskRes.sfx);
          this.prevPadButtons.clear();
          pad.buttons.forEach((b, idx) => {
            if (b.pressed) this.prevPadButtons.add(idx);
          });
          this.padRaf = requestAnimationFrame(poll);
          return;
        }

        // L1 + R1 + Start toggles In-Game Quick Overlay during gameplay
        if (this.bridge.isPlayingView()) {
          if (down(4) && down(5) && justPressed(9)) {
            this.toggleInGameOverlay();
          } else if (this.inGameOverlayOpen) {
            const focusables = Array.from(
              document.querySelectorAll<HTMLElement>(
                '.bp-ov-tile, #bp-ov-vol, #bp-ov-filter, #bp-ov-bezel, #bp-ov-aspect, #bp-ov-exit-desktop'
              )
            );
            const active = document.activeElement as HTMLElement | null;
            const cur = active ? focusables.indexOf(active) : -1;
            if (justPressed(1)) {
              this.setInGameOverlay(false);
            } else if (active instanceof HTMLInputElement && active.type === 'range' && (justPressed(15) || justPressed(14))) {
              const step = justPressed(15) ? 5 : -5;
              const nextV = Math.max(0, Math.min(100, Number(active.value) + step));
              active.value = String(nextV);
              active.dispatchEvent(new Event('input'));
              this.playSfx('move');
            } else if (active instanceof HTMLSelectElement && (justPressed(15) || justPressed(14))) {
              const dir = justPressed(15) ? 1 : -1;
              active.selectedIndex = (active.selectedIndex + dir + active.options.length) % active.options.length;
              active.dispatchEvent(new Event('change'));
              this.playSfx('move');
            } else if (justPressed(15) || justPressed(13)) {
              focusables[(cur + 1 + focusables.length) % focusables.length]?.focus();
              this.playSfx('move');
            } else if (justPressed(14) || justPressed(12)) {
              focusables[(cur - 1 + focusables.length) % focusables.length]?.focus();
              this.playSfx('move');
            } else if (justPressed(0)) {
              active?.click();
            }
          }
        } else {
          // Skip boot intro on any primary button
          const bootEl = this.el('bp-boot');
          if (bootEl && !bootEl.classList.contains('hidden')) {
            if (justPressed(0) || justPressed(1) || justPressed(9)) {
              this.finishBoot(true);
            }
          } else if (this.powerMenuOpen) {
            if (justPressed(12)) this.movePowerMenuFocus(-1);
            if (justPressed(13)) this.movePowerMenuFocus(1);
            if (justPressed(0)) {
              const items = this.getPowerMenuItems();
              const act = items[this.powerMenuIndex]?.dataset.bpPower || 'cancel';
              this.executePowerAction(act);
            }
            if (justPressed(1)) {
              this.playSfx('back');
              this.closePowerMenu();
            }
            const ayPm = pad.axes[1] || 0;
            if (now - this.lastStickMoveMs > 190) {
              if (ayPm > 0.6) { this.movePowerMenuFocus(1); this.lastStickMoveMs = now; }
              else if (ayPm < -0.6) { this.movePowerMenuFocus(-1); this.lastStickMoveMs = now; }
            }
          } else if (this.activeTab === 'settings') {
            const res = this.settingsPadNav.step(pad, this.prevPadButtons, now, true);
            if (res.sfx) this.playSfx(res.sfx);
            if (res.cycleBpTab) {
              this.cycleTab(res.cycleBpTab);
            } else if (res.shouldCloseSettings) {
              this.setTab('home');
            }
          } else if (
            !document.getElementById('friends-drawer-wrap')?.classList.contains('hidden') ||
            !document.getElementById('steam-profile-modal')?.classList.contains('hidden')
          ) {
            // Allow B / Circle to close Friends Drawer or Profile Modal cleanly from controller
            if (justPressed(1)) {
              this.playSfx('back');
              if (!document.getElementById('steam-profile-modal')?.classList.contains('hidden')) {
                document.getElementById('spf-close')?.click();
              } else {
                document.getElementById('frd-btn-close')?.click();
              }
            }
          } else {
            const inSearchTab =
              this.activeTab === 'library' || (this.activeTab === 'archives' && Boolean(this.selectedArchiveSource));
            const ax = pad.axes[0] || 0;
            const ay = pad.axes[1] || 0;

            if (this.searchBarFocused) {
              if (justPressed(0) || justPressed(3)) {
                this.activateBpSearch(true);
              } else if (justPressed(1) || justPressed(13) || (ay > 0.6 && now - this.lastStickMoveMs > 190)) {
                this.setSearchBarFocused(false);
                this.playSfx('back');
                if (ay > 0.6) this.lastStickMoveMs = now;
              } else if (justPressed(4)) {
                this.setSearchBarFocused(false);
                this.cycleTab(-1);
              } else if (justPressed(5)) {
                this.setSearchBarFocused(false);
                this.cycleTab(1);
              }
            } else {
              if (this.getActiveLayout() === 'ps3-xmb') {
                if (justPressed(13)) this.moveFocus(1);
                if (justPressed(12)) {
                  if (inSearchTab && this.focusedIndex === 0) {
                    this.setSearchBarFocused(true);
                    this.playSfx('move');
                  } else {
                    this.moveFocus(-1);
                  }
                }
                if (justPressed(15) || justPressed(5)) this.cycleTab(1);
                if (justPressed(14) || justPressed(4)) this.cycleTab(-1);
              } else {
                if (justPressed(15)) this.moveFocus(1);
                if (justPressed(14)) this.moveFocus(-1);
                if (justPressed(13)) this.moveFocus(4);
                if (justPressed(12)) {
                  if (inSearchTab && this.focusedIndex < 4) {
                    this.setSearchBarFocused(true);
                    this.playSfx('move');
                  } else {
                    this.moveFocus(-4);
                  }
                }
                if (justPressed(5)) this.cycleTab(1);
                if (justPressed(4)) this.cycleTab(-1);
              }
              if (justPressed(0)) {
                const entry = this.visibleEntries[this.focusedIndex];
                if (entry) this.triggerEntry(entry, false);
              }
              if (justPressed(2)) {
                const entry = this.visibleEntries[this.focusedIndex];
                if (entry?.hostAction) this.triggerEntry(entry, true);
              }
              if (
                justPressed(3) &&
                (this.activeTab === 'home' || this.activeTab === 'library' || this.activeTab === 'archives')
              ) {
                this.activateBpSearch(true);
              }
              if (justPressed(1)) {
                this.playSfx('back');
                if (this.activeTab === 'archives' && this.selectedArchiveSource) {
                  this.closeEmbeddedArchive();
                } else if (this.activeTab === 'systems' && this.selectedSystemId) {
                  this.selectedSystemId = null;
                  this.focusedIndex = 0;
                  this.renderCurrentTab();
                } else {
                  this.openPowerMenu();
                }
              }

              // Left analog stick smooth repeat
              if (now - this.lastStickMoveMs > 190) {
                if (ax > 0.55) {
                  this.moveFocus(1);
                  this.lastStickMoveMs = now;
                } else if (ax < -0.55) {
                  this.moveFocus(-1);
                  this.lastStickMoveMs = now;
                } else if (ay > 0.6) {
                  this.moveFocus(4);
                  this.lastStickMoveMs = now;
                } else if (ay < -0.6) {
                  if (inSearchTab && ((this.getActiveLayout() === 'ps3-xmb' && this.focusedIndex === 0) || (this.getActiveLayout() !== 'ps3-xmb' && this.focusedIndex < 4))) {
                    this.setSearchBarFocused(true);
                    this.playSfx('move');
                  } else {
                    this.moveFocus(-4);
                  }
                  this.lastStickMoveMs = now;
                }
              }
            }
          }
        }

        this.prevPadButtons.clear();
        pad.buttons.forEach((b, idx) => {
          if (b.pressed) this.prevPadButtons.add(idx);
        });
      }

      this.padRaf = requestAnimationFrame(poll);
    };

    this.updatePromptBar();
    this.padRaf = requestAnimationFrame(poll);
  }

  private async launchExternalWithOverlay(game: StationScannedGame): Promise<void> {
    const ov = this.el('bp-ext-overlay');
    const badge = this.el('bp-ext-badge');
    const titleEl = this.el('bp-ext-title');
    const subEl = this.el('bp-ext-sub');
    const sysDef = getStationSystem(game.system, this.bridge.getStationCustomSystems());
    const emuName = sysDef?.defaultEmulator || game.system.toUpperCase();

    this.stopBgVideo();
    this.externalRunning = true;
    if (badge) badge.textContent = sysDef?.shortTag || game.system.toUpperCase();
    if (titleEl) titleEl.textContent = game.title;
    if (subEl) subEl.textContent = `${emuName}…`;
    ov?.classList.remove('hidden');

    const basePt = this.bridge.getStationPlaytime(game.id);
    const res = await this.bridge.launchStationGame(game, (st) => {
      if (st && st.running) {
        if (subEl) subEl.textContent = `${emuName} · ${formatPlaytime(basePt + st.elapsedSec)}`;
      } else {
        this.externalRunning = false;
        ov?.classList.add('hidden');
        this.renderCurrentTab();
      }
    });

    if (!res.ok) {
      this.externalRunning = false;
      if (subEl) subEl.textContent = res.error || tr(this.bridge.getSettings().lang, 'bpLaunchFailed');
      window.setTimeout(() => ov?.classList.add('hidden'), 2600);
    } else if (!this.externalRunning) {
      ov?.classList.add('hidden');
    } else if (game.steamAppId) {
      // Steam URI launches detached via Steam client
      window.setTimeout(() => {
        this.externalRunning = false;
        ov?.classList.add('hidden');
      }, 2400);
    }
  }

  private getSfxAudio(): AudioContext | null {
    try {
      if (!this.sfxCtx || this.sfxCtx.state === 'closed') {
        const Ctx = window.AudioContext || (window as any).webkitAudioContext;
        this.sfxCtx = new Ctx();
        markUiAudioContext(this.sfxCtx);
      }
      if (this.sfxCtx.state === 'suspended') void this.sfxCtx.resume();
      return this.sfxCtx;
    } catch {
      return null;
    }
  }

  private playBootChime(style = 'neon-core', customPack = getCustomIntroByStyleId(style)): void {
    const s = this.bridge.getSettings();
    if (!s.bpUiSfx || s.muted) return;
    const ctx = this.getSfxAudio();
    if (!ctx) return;
    playIntroAudio(ctx, style, s.volume, customPack);
  }

  private playSfx(kind: 'move' | 'select' | 'back' | 'tab'): void {
    const s = this.bridge.getSettings();
    if (!s.bpUiSfx || s.muted) return;
    const ctx = this.getSfxAudio();
    if (!ctx) return;
    playUiSfx(ctx, kind, s.volume, s.uiSfxPack || 'console-glass');
  }
}

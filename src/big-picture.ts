import Hls from 'hls.js';
import { markUiAudioContext } from './audio-tracker';
import { getPhysicalGamepads, startNativeGamepadBridge } from './input/native-gamepad-bridge';
import type { CustomServerGameItem } from './cores/nes-archive';
import type { AppLang } from './i18n';
import { bpTr } from './bp-i18n';
import { bpExtra } from './bp-i18n-extra';
import type { LobbyRoomItem } from './network/room-signaling';
import type { ResolvedLibraryCollection } from './network/library-keys';
import type { CachedRomMeta, SaveStateSlotMeta } from './storage/rom-cache';
import { mediaBackup } from './storage/media-backup';
import type { AppSettings, BezelMode, VideoFilterMode } from './settings';
import { svgIcon, avatarIconName } from './ui/icons';
import { SettingsGamepadNavigator } from './ui/settings-gamepad';
import {
  BUILTIN_INTROS,
  getAllIntroOptions,
  getCustomIntroByStyleId,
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
} from './station';

export type BpTabId = 'home' | 'systems' | 'library' | 'lobby' | 'archives' | 'settings';

export interface BpEntry {
  kind: 'local' | 'server' | 'archive' | 'room' | 'console' | 'setting';
  id: string;
  title: string;
  subtitle: string;
  badge: string;
  consoleKey: string;
  coverUrl?: string;
  playTimeLabel?: string;
  hash?: string;
  favorite?: boolean;
  sizeBytes?: number;
  videoId?: string;
  videoStartSec?: number;
  mp4Url?: string;
  themeVideoId?: string;
  steamAppId?: string;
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
  openOwnProfile: () => void;
  getStationAllSystems: () => StationSystemDef[];
  getStationCustomSystems: () => CustomStationSystem[];
  getStationGames: () => StationScannedGame[];
  getStationPlaytime: (gameId: string) => number;
  getStationConfiguredSystems: () => Set<string>;
  launchStationGame: (game: StationScannedGame, onLifecycle: (st: ActiveExternalStatus | null) => void) => Promise<{ ok: boolean; error?: string }>;
  killActiveStationGame: () => Promise<void>;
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
  { id: 'settings', label: 'Geniş Ekran Ayarları' },
];

export class BigPictureController {
  private bridge: BigPictureHostBridge;
  private active = false;
  private inGameOverlayOpen = false;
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
  private padStyle: 'kb' | 'xbox' | 'ps' = 'kb';

  constructor(bridge: BigPictureHostBridge) {
    this.bridge = bridge;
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
      if (node) node.textContent = txt;
    };
    setText('#btn-big-picture span', t.triggerBtn);
    setText('.bp-boot-skip', t.bootSkip);
    setText('[data-bp-tab="home"]', t.tabHome);
    setText('[data-bp-tab="library"]', t.tabLibrary);
    setText('[data-bp-tab="lobby"]', t.tabLobby);
    setText('[data-bp-tab="archives"]', t.tabArchives);
    setText('[data-bp-tab="settings"]', t.tabSettings);
    setText('#bp-exit-txt', t.exitDesktop);
    setText('#bp-hero-host', t.hostBtn);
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
    this.el('bp-btn-exit')?.addEventListener('click', () => this.exit());
    this.el('bp-ext-kill')?.addEventListener('click', () => {
      void this.bridge.killActiveStationGame();
    });
    this.el('bp-boot')?.addEventListener('click', () => {
      if (performance.now() - this.bootStartedAt > 350) this.finishBoot(true);
    });

    // Top tab clicks
    document.querySelectorAll<HTMLButtonElement>('[data-bp-tab]').forEach((btn) => {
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
    bpSearchInput?.addEventListener('input', () => {
      this.searchQuery = bpSearchInput.value.trim().toLowerCase();
      this.focusedIndex = 0;
      this.renderCurrentTab();
    });
    bpSearchInput?.addEventListener('keydown', (e) => {
      if (e.code === 'Escape') {
        e.preventDefault();
        bpSearchInput.value = '';
        this.searchQuery = '';
        this.el('bp-search-wrap')?.classList.add('hidden');
        bpSearchInput.blur();
        this.renderCurrentTab();
      }
    });

    // Stop background video when tab/window loses visibility
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) this.stopBgVideo();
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

      // Quick search inside Big Picture main surface with "/"
      if (!this.bridge.isPlayingView() && !this.inGameOverlayOpen && e.key === '/') {
        e.preventDefault();
        const wrap = this.el('bp-search-wrap');
        const inp = this.el<HTMLInputElement>('bp-search-input');
        wrap?.classList.remove('hidden');
        inp?.focus();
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

      // When embedded Settings tab is active, let native Settings rail/controls handle arrows/Enter
      if (this.activeTab === 'settings') {
        if (e.code === 'KeyE' || e.code === 'PageDown') {
          e.preventDefault();
          this.cycleTab(1);
        } else if (e.code === 'KeyQ' || e.code === 'PageUp') {
          e.preventDefault();
          this.cycleTab(-1);
        } else if (e.code === 'Escape') {
          e.preventDefault();
          this.playSfx('back');
          this.setTab('home');
        }
        return;
      }

      // Main Big Picture Surface Navigation
      if (e.code === 'ArrowRight') {
        e.preventDefault();
        this.moveFocus(1);
      } else if (e.code === 'ArrowLeft') {
        e.preventDefault();
        this.moveFocus(-1);
      } else if (e.code === 'ArrowDown') {
        e.preventDefault();
        this.moveFocus(4);
      } else if (e.code === 'ArrowUp') {
        e.preventDefault();
        this.moveFocus(-4);
      } else if (e.code === 'KeyE' || e.code === 'PageDown') {
        e.preventDefault();
        this.cycleTab(1);
      } else if (e.code === 'KeyQ' || e.code === 'PageUp') {
        e.preventDefault();
        this.cycleTab(-1);
      } else if (e.code === 'Enter' || e.code === 'Space') {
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
        if (this.activeTab === 'systems' && this.selectedSystemId) {
          this.selectedSystemId = null;
          this.focusedIndex = 0;
          this.renderCurrentTab();
        } else {
          this.exit();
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

  private showMainSurface(): void {
    if (!this.active) return;
    document.body.classList.remove('bp-playing', 'bp-room-drawer');
    this.el('bp-root')?.classList.remove('hidden');
    this.el('bp-ingame-trigger')?.classList.add('hidden');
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
    const style = rawStyle === 'steam-pulse' ? 'neon-core' : rawStyle;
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
    const builtinMeta = BUILTIN_INTROS.find((b) => b.id === style);
    const canvasEffect: IntroCanvasEffect = customPack
      ? (customPack.canvasEffect || 'none')
      : (builtinMeta?.canvasEffect || 'none');
    const canvasEl = this.el<HTMLCanvasElement>('bp-boot-canvas');
    if (canvasEl) {
      const acc = customPack?.palette.accent || getComputedStyle(document.documentElement).getPropertyValue('--signal').trim() || '#ff6a2b';
      const acc2 = customPack?.palette.accent2 || '#4c8bf5';
      this.bootCanvasStop = startIntroCanvas(canvasEl, canvasEffect, acc, acc2);
    }

    this.playBootChime(style, customPack);
    if (this.bootTimer !== null) clearTimeout(this.bootTimer);
    const dur = customPack ? customPack.durationMs : (builtinMeta ? builtinMeta.durationMs : 2400);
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

  private setTab(tab: BpTabId): void {
    this.activeTab = tab;
    if (tab !== 'systems') this.selectedSystemId = null;
    this.focusedIndex = 0;
    document.querySelectorAll<HTMLButtonElement>('[data-bp-tab]').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.bpTab === tab);
    });
    if (tab === 'lobby') {
      void this.bridge.refreshData().then(() => this.renderCurrentTab());
    }
    this.renderCurrentTab();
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
        list.push({
          kind: 'server',
          id: `srv-${item.id}`,
          title: item.title,
          subtitle: item.description || `${item.consoleType.toUpperCase()} · ${t.serverCatalog}`,
          badge: item.consoleType.toUpperCase(),
          consoleKey: item.consoleType,
          coverUrl: item.coverUrl,
          playTimeLabel: t.tagServer,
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

      // Include scanned external Station games in unified Library / Home
      const customSysList = this.bridge.getStationCustomSystems();
      for (const sg of this.bridge.getStationGames()) {
        if (this.activeTab === 'library' && this.consoleFilter !== 'all' && sg.system !== this.consoleFilter) continue;
        if (this.searchQuery && !sg.title.toLowerCase().includes(this.searchQuery)) continue;
        if (seen.has(sg.title.toLowerCase())) continue;
        seen.add(sg.title.toLowerCase());
        const sysDef = getStationSystem(sg.system, customSysList);
        const pt = this.bridge.getStationPlaytime(sg.id);
        const saved = mediaBackup.lookup(sg.steamAppId ? `STEAM_${sg.steamAppId}` : '', sg.title);
        list.push({
          kind: 'local',
          id: sg.id,
          title: sg.title,
          subtitle: `${sysDef?.defaultEmulator || 'External'} · ${sg.steamAppId ? 'Steam' : sysDef?.name || sg.system.toUpperCase()}`,
          badge: sysDef?.shortTag || sg.system.toUpperCase(),
          consoleKey: sg.system,
          coverUrl: saved?.coverUrl || buildStationCoverUrl(sg, customSysList) || undefined,
          sizeBytes: sg.size || undefined,
          playTimeLabel: pt > 0 ? `${sysDef?.defaultEmulator || 'Station'} · ${formatPlaytime(pt)}` : (sysDef?.defaultEmulator || 'Station'),
          steamAppId: sg.steamAppId || undefined,
          mp4Url: saved?.mp4Url || undefined,
          videoId: saved?.videoId || undefined,
          videoStartSec: saved?.videoStartSec || 0,
          themeVideoId: saved?.themeVideoId || undefined,
          action: () => void this.launchExternalWithOverlay(sg),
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
          if (sys.kind === 'builtin' && sys.builtinConsole) {
            const cLocal = cached.filter((g) => g.consoleType === sys.builtinConsole);
            const cSrv = custom.filter((g) => g.consoleType === sys.builtinConsole);
            count = cLocal.length + cSrv.length;
            coverUrl = cSrv.find((g) => g.coverUrl)?.coverUrl;
          } else {
            const extGames = stationGames.filter((g) => g.system === sys.id);
            count = extGames.length;
            if (extGames.length > 0) {
              coverUrl = buildStationCoverUrl(extGames[0], customSysList) || undefined;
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
          subtitle: 'Return to Systems Wheel (Esc)',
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
      } else {
        for (const g of stationGames.filter((x) => x.system === this.selectedSystemId)) {
          const pt = this.bridge.getStationPlaytime(g.id);
          const emuLabel = sysDef?.defaultEmulator || 'External';
          const saved = mediaBackup.lookup(g.steamAppId ? `STEAM_${g.steamAppId}` : '', g.title);
          list.push({
            kind: 'local',
            id: g.id,
            title: g.title,
            subtitle: `${emuLabel} · ${g.steamAppId ? 'Steam' : g.path}`,
            badge: sysDef?.shortTag || g.system.toUpperCase(),
            consoleKey: g.system,
            coverUrl: saved?.coverUrl || buildStationCoverUrl(g, customSysList) || undefined,
            sizeBytes: g.size || undefined,
            playTimeLabel: pt > 0 ? `${emuLabel} · ${formatPlaytime(pt)}` : emuLabel,
            steamAppId: g.steamAppId || undefined,
            mp4Url: saved?.mp4Url || undefined,
            videoId: saved?.videoId || undefined,
            videoStartSec: saved?.videoStartSec || 0,
            themeVideoId: saved?.themeVideoId || undefined,
            action: () => void this.launchExternalWithOverlay(g),
          });
        }
      }

      if (list.length === 1) {
        list.push({
          kind: 'setting',
          id: 'sys-empty-setup',
          title: 'Add ROM Folder / Scan Games',
          subtitle: 'Open Station & Emulators settings to add your local game folder',
          badge: 'SCAN',
          consoleKey: this.selectedSystemId,
          action: () => this.bridge.openStationSettings(),
        });
      }
      return list;
    }

    if (this.activeTab === 'lobby') {
      const list: BpEntry[] = rooms.map((r) => ({
        kind: 'room',
        id: `room-${r.roomCode}`,
        title: r.hasPassword ? `[LOCKED] ${r.romName}` : r.romName,
        subtitle: r.guestNick
          ? `${r.hostNick} vs ${r.guestNick} · ${t.roomPlaying}`
          : `${r.hostNick} · ${t.roomWaiting} · ${t.roomCode}: ${r.roomCode}`,
        badge: String(r.consoleType || 'NES').toUpperCase(),
        consoleKey: String(r.consoleType || 'nes').toLowerCase(),
        action: () => this.bridge.joinLobbyRoom(r),
      }));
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
      const mountedCards: BpEntry[] = this.bridge.getMountedLibraries().map((col) => ({
        kind: 'archive' as const,
        id: `arch-key-${col.key}`,
        title: col.name,
        subtitle: col.description || `${col.games.length} · ${col.serverName}`,
        badge: col.key.toUpperCase().slice(0, 10),
        consoleKey: 'ps1',
        action: () => this.bridge.openArchive(`key:${col.key}@${col.serverUrl}`),
      }));
      return [
        ...mountedCards,
        {
          kind: 'archive',
          id: 'arch-add-key',
          title: this.tx().addLibKeyTitle,
          subtitle: this.tx().addLibKeySub,
          badge: 'KEY',
          consoleKey: 'sega',
          action: () => this.bridge.openLibraryKeysSettings(),
        },
        {
          kind: 'archive',
          id: 'arch-custom',
          title: t.archCustomTitle,
          subtitle: t.archCustomSub,
          badge: 'MRTCADE',
          consoleKey: 'flash',
          action: () => this.bridge.openArchive('custom'),
        },
        {
          kind: 'archive',
          id: 'arch-nes',
          title: t.archNesTitle,
          subtitle: t.archNesSub,
          badge: 'NES',
          consoleKey: 'nes',
          action: () => this.bridge.openArchive('nes'),
        },
        {
          kind: 'archive',
          id: 'arch-gba',
          title: t.archGbaTitle,
          subtitle: t.archGbaSub,
          badge: 'GBA',
          consoleKey: 'gba',
          action: () => this.bridge.openArchive('gba'),
        },
        {
          kind: 'archive',
          id: 'arch-ps1',
          title: t.archPs1Title,
          subtitle: t.archPs1Sub,
          badge: 'PS1',
          consoleKey: 'ps1',
          action: () => this.bridge.openArchive('ps1'),
        },
        {
          kind: 'archive',
          id: 'arch-flash',
          title: t.archFlashTitle,
          subtitle: t.archFlashSub,
          badge: 'FLASH',
          consoleKey: 'flash',
          action: () => this.bridge.openArchive('flash'),
        },
      ];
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

    if (this.activeTab === 'settings') {
      this.stopBgVideo();
      this.settingsPadNav.reset();
      document.querySelector('.bp-hero')?.classList.add('hidden');
      document.querySelector('.bp-shelf-bar')?.classList.add('hidden');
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

    // Show console filter strip only in Library tab
    const filterStrip = this.el('bp-console-filters');
    if (filterStrip) {
      filterStrip.classList.toggle('hidden', this.activeTab !== 'library');
      if (this.activeTab === 'library' && filterStrip.childElementCount === 0) {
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
        img.src = entry.coverUrl;
        img.alt = entry.title;
        img.loading = 'lazy';
        const directFallbacks = buildStationCoverFallbacks(entry).filter((u) => u !== entry.coverUrl);
        let fbIdx = 0;
        let triedApi = false;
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
          if (!triedApi && (entry.kind === 'local' || entry.kind === 'server')) {
            triedApi = true;
            const srv = (this.bridge.getSettings().serverUrl || '').trim() || 'https://mrtcade.online';
            const hashKey = entry.hash || (entry.steamAppId ? `STEAM_${entry.steamAppId}` : '');
            void mediaBackup
              .resolveCoverArt(srv, {
                hash: hashKey,
                title: entry.title,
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
      card.addEventListener('mouseenter', () => {
        if (this.focusedIndex !== idx) {
          this.focusedIndex = idx;
          this.syncFocusVisuals(false);
        }
      });
      card.addEventListener('click', () => {
        card.blur();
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
      .filter(({ entry }) => (entry.kind === 'local' || entry.kind === 'server') && !entry.coverUrl);
    if (queue.length === 0) return;

    let cursor = 0;
    const worker = async () => {
      while (cursor < queue.length && seq === this.coverHydrateSeq && this.active) {
        const item = queue[cursor++];
        const coverUrl = await mediaBackup.resolveCoverArt(srv, {
          hash: item.entry.hash || (item.entry.steamAppId ? `STEAM_${item.entry.steamAppId}` : ''),
          title: item.entry.title,
          system: item.entry.steamAppId ? 'steam' : item.entry.consoleKey,
          steamAppId: item.entry.steamAppId,
        });
        if (!coverUrl || seq !== this.coverHydrateSeq || !this.active) continue;
        item.entry.coverUrl = coverUrl;
        const card = shelf.querySelector<HTMLElement>(`.bp-card[data-idx="${item.idx}"]`);
        const art = card?.querySelector<HTMLElement>('.bp-card-art');
        if (art && !art.querySelector('img')) {
          const img = document.createElement('img');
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
    if (shelf) {
      shelf.querySelectorAll<HTMLElement>('.bp-card').forEach((card, i) => {
        const isFoc = i === this.focusedIndex;
        card.classList.toggle('focused', isFoc);
        if (isFoc && scrollIntoView) {
          const targetLeft = card.offsetLeft - (shelf.clientWidth - card.offsetWidth) / 2;
          const maxScroll = Math.max(0, shelf.scrollWidth - shelf.clientWidth);
          const clamped = Math.max(0, Math.min(maxScroll, targetLeft));
          shelf.scrollTo({ left: clamped, behavior: 'smooth' });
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
          entry.kind === 'setting'
            ? t.toggleBtn
            : entry.kind === 'room'
              ? t.joinBtn
              : entry.kind === 'archive'
                ? t.openBtn
                : t.playBtn;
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
    } else {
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
    if (onlineTxt) {
      const n = this.bridge.getOnlineCount();
      const rooms = this.bridge.getLobbyRooms().length;
      onlineTxt.textContent = rooms > 0 ? `${n} ${this.tx().widgetOnline} · ${rooms}` : `${n} ${this.tx().widgetOnline}`;
    }
    const prof = this.bridge.getProfile();
    const nickEl = this.el('bp-nick');
    if (nickEl) nickEl.textContent = prof.nick;
    const avEl = this.el('bp-avatar');
    if (avEl) {
      if (prof.profilePhoto) {
        avEl.innerHTML = `<img src="${prof.profilePhoto}" alt="" />`;
      } else {
        avEl.innerHTML = svgIcon(avatarIconName(prof.avatarId));
      }
    }
  }

  private updatePromptBar(): void {
    const host = this.el('bp-prompts');
    const padLabel = this.el('bp-pad-label');
    if (!host) return;
    const t = this.t();
    if (this.padStyle === 'ps') {
      if (padLabel) padLabel.textContent = t.padPs;
      host.innerHTML =
        `<span><kbd>${svgIcon('ps-cross', 'i', 12)}</kbd> ${t.promptSelect}</span><span><kbd>${svgIcon('ps-circle', 'i', 12)}</kbd> ${t.promptBack}</span><span><kbd>${svgIcon('ps-square', 'i', 12)}</kbd> ${t.promptHost}</span><span><kbd>L1/R1</kbd> ${t.promptTab}</span><span><kbd>L1+R1+Start</kbd> ${t.promptQuickMenu}</span>`;
    } else if (this.padStyle === 'xbox') {
      if (padLabel) padLabel.textContent = t.padXbox;
      host.innerHTML =
        `<span><kbd>A</kbd> ${t.promptSelect}</span><span><kbd>B</kbd> ${t.promptBack}</span><span><kbd>X</kbd> ${t.promptHost}</span><span><kbd>LB/RB</kbd> ${t.promptTab}</span><span><kbd>LB+RB+Start</kbd> ${t.promptQuickMenu}</span>`;
    } else {
      if (padLabel) padLabel.textContent = t.padKb;
      host.innerHTML =
        `<span><kbd>← →</kbd> ${t.promptNav}</span><span><kbd>Enter</kbd> ${t.promptSelect}</span><span><kbd>X</kbd> ${t.promptHost}</span><span><kbd>Q / E</kbd> ${t.promptTab}</span><span><kbd>Shift+Tab</kbd> ${t.promptInGame}</span><span><kbd>Esc</kbd> ${t.promptExit}</span>`;
    }
  }

  private startGamepadPolling(): void {
    if (this.padRaf !== null) cancelAnimationFrame(this.padRaf);
    this.prevPadButtons.clear();

    const poll = (now: number) => {
      if (!this.active) return;
      if (this.externalRunning) {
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
            if (justPressed(15)) this.moveFocus(1);
            if (justPressed(14)) this.moveFocus(-1);
            if (justPressed(13)) this.moveFocus(4);
            if (justPressed(12)) this.moveFocus(-4);
            if (justPressed(5)) this.cycleTab(1);
            if (justPressed(4)) this.cycleTab(-1);
            if (justPressed(0)) {
              const entry = this.visibleEntries[this.focusedIndex];
              if (entry) this.triggerEntry(entry, false);
            }
            if (justPressed(2)) {
              const entry = this.visibleEntries[this.focusedIndex];
              if (entry?.hostAction) this.triggerEntry(entry, true);
            }
            if (justPressed(1)) {
              this.playSfx('back');
              if (this.activeTab === 'systems' && this.selectedSystemId) {
                this.selectedSystemId = null;
                this.focusedIndex = 0;
                this.renderCurrentTab();
              } else {
                this.exit();
              }
            }

            // Left analog stick smooth repeat
            const ax = pad.axes[0] || 0;
            const ay = pad.axes[1] || 0;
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
                this.moveFocus(-4);
                this.lastStickMoveMs = now;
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

    const res = await this.bridge.launchStationGame(game, (st) => {
      if (st && st.running) {
        if (subEl) subEl.textContent = `${emuName} · ${formatPlaytime(st.elapsedSec)}`;
      } else {
        this.externalRunning = false;
        ov?.classList.add('hidden');
        this.renderCurrentTab();
      }
    });

    if (!res.ok) {
      this.externalRunning = false;
      if (subEl) subEl.textContent = res.error || 'Launch failed';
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
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    const vol = Math.max(0.015, 0.05 * (s.volume / 100));

    if (kind === 'move') {
      osc.type = 'sine';
      osc.frequency.setValueAtTime(420, now);
      osc.frequency.exponentialRampToValueAtTime(520, now + 0.035);
      gain.gain.setValueAtTime(vol * 0.6, now);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.045);
      osc.connect(gain).connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.05);
    } else if (kind === 'select') {
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(520, now);
      osc.frequency.exponentialRampToValueAtTime(780, now + 0.09);
      gain.gain.setValueAtTime(vol, now);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.12);
      osc.connect(gain).connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.13);
    } else if (kind === 'tab') {
      osc.type = 'sine';
      osc.frequency.setValueAtTime(340, now);
      osc.frequency.exponentialRampToValueAtTime(460, now + 0.055);
      gain.gain.setValueAtTime(vol * 0.75, now);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.07);
      osc.connect(gain).connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.08);
    } else {
      osc.type = 'sine';
      osc.frequency.setValueAtTime(360, now);
      osc.frequency.exponentialRampToValueAtTime(220, now + 0.08);
      gain.gain.setValueAtTime(vol * 0.7, now);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.095);
      osc.connect(gain).connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.1);
    }
  }
}

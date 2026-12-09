import { markUiAudioContext } from './audio-tracker';
import { nativeGetGamepads } from './cores/libretro-wasm-core';
import type { CustomServerGameItem } from './cores/nes-archive';
import type { AppLang } from './i18n';
import { bpTr } from './bp-i18n';
import type { LobbyRoomItem } from './network/room-signaling';
import type { CachedRomMeta } from './storage/rom-cache';
import type { AppSettings, BezelMode, VideoFilterMode } from './settings';

export type BpTabId = 'home' | 'library' | 'lobby' | 'archives' | 'settings';

export interface BpEntry {
  kind: 'local' | 'server' | 'archive' | 'room' | 'console' | 'setting';
  id: string;
  title: string;
  subtitle: string;
  badge: string;
  consoleKey: string;
  coverUrl?: string;
  playTimeLabel?: string;
  action: () => void;
  hostAction?: () => void;
}

export interface BigPictureHostBridge {
  getSettings: () => AppSettings;
  updateSettings: (patch: Partial<AppSettings>) => void;
  getProfile: () => { nick: string; avatarGlyph: string; profilePhoto: string; online: boolean };
  getCachedGames: () => CachedRomMeta[];
  getCustomGames: () => CustomServerGameItem[];
  getLobbyRooms: () => LobbyRoomItem[];
  getCurrentGameTitle: () => string;
  isPlayingView: () => boolean;
  refreshData: () => Promise<void>;
  launchLocalHash: (hash: string, autoHost?: boolean) => Promise<void>;
  launchCustomGame: (item: CustomServerGameItem, autoHost?: boolean) => Promise<void>;
  joinLobbyRoom: (room: LobbyRoomItem) => void;
  openArchive: (src: 'custom' | 'nes' | 'gba' | 'ps1' | 'flash') => void;
  openRomPicker: () => void;
  openSaveSlots: () => void;
  takeScreenshot: () => void;
  resetGame: () => void;
  returnToHub: () => void;
  openDesktopSettings: () => void;
}

const CONSOLE_ACCENTS: Record<string, string> = {
  nes: 'linear-gradient(135deg, #521414 0%, #1d1514 60%, #100f0e 100%)',
  snes: 'linear-gradient(135deg, #2d1f57 0%, #171426 60%, #100f13 100%)',
  gba: 'linear-gradient(135deg, #1a285c 0%, #13182b 60%, #0f1014 100%)',
  sega: 'linear-gradient(135deg, #102d54 0%, #121b29 60%, #0e1014 100%)',
  ps1: 'linear-gradient(135deg, #263142 0%, #171b22 60%, #101114 100%)',
  flash: 'linear-gradient(135deg, #542810 0%, #241812 60%, #110f0e 100%)',
};

const TABS: Array<{ id: BpTabId; label: string }> = [
  { id: 'home', label: 'Ana Sayfa' },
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
  private clockTimer: number | null = null;
  private padRaf: number | null = null;
  private sfxCtx: AudioContext | null = null;

  private activeTab: BpTabId = 'home';
  private consoleFilter = 'all';
  private focusedIndex = 0;
  private visibleEntries: BpEntry[] = [];

  private prevPadButtons = new Set<number>();
  private lastStickMoveMs = 0;
  private lastLaunchAt = 0;
  private padStyle: 'kb' | 'xbox' | 'ps' = 'kb';

  constructor(bridge: BigPictureHostBridge) {
    this.bridge = bridge;
    this.bindDom();
    this.applyLanguage(this.bridge.getSettings().lang);
  }

  public isActive(): boolean {
    return this.active;
  }

  private t() {
    return bpTr(this.bridge.getSettings().lang);
  }

  public applyLanguage(lang: AppLang): void {
    const t = bpTr(lang);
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
    setText('#bp-btn-exit', t.exitDesktop);
    setText('#bp-hero-host', t.hostBtn);
    setText('#bp-ingame-trigger .bp-trigger-lbl', t.ovTrigger);
    setText('.bp-ov-head small', t.ovKicker);
    setText('#bp-ov-resume span:last-child', t.ovResume);
    setText('#bp-ov-room span:last-child', t.ovRoom);
    setText('#bp-drawer-title', t.ovRoom);
    setText('#bp-ov-saves span:last-child', t.ovSaves);
    setText('#bp-ov-shot span:last-child', t.ovShot);
    setText('#bp-ov-reset span:last-child', t.ovReset);
    setText('#bp-ov-return-bp span:last-child', t.ovReturnBp);
    setText('#bp-ov-exit-desktop', t.ovExitDesktop);
    setText('label[for="bp-ov-filter"]', t.ovFilter);
    setText('label[for="bp-ov-bezel"]', t.ovBezel);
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
    this.el('bp-boot')?.addEventListener('click', () => this.finishBoot(true));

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

    // Hero primary action buttons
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

    // In-Game Quick Overlay Controls
    this.el('bp-ingame-trigger')?.addEventListener('click', () => this.toggleInGameOverlay());
    this.el('bp-ov-close')?.addEventListener('click', () => this.setInGameOverlay(false));
    this.el('bp-ov-resume')?.addEventListener('click', () => this.setInGameOverlay(false));
    this.el('bp-ov-backdrop')?.addEventListener('click', () => this.setInGameOverlay(false));
    this.el('bp-ov-room')?.addEventListener('click', () => {
      this.playSfx('select');
      this.setInGameOverlay(false);
      document.body.classList.toggle('bp-room-drawer');
    });
    this.el('bp-drawer-close')?.addEventListener('click', () => {
      this.playSfx('back');
      document.body.classList.remove('bp-room-drawer');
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
      if (out) out.textContent = `%${v}`;
    });
    const ovFilter = this.el<HTMLSelectElement>('bp-ov-filter');
    ovFilter?.addEventListener('change', () => {
      this.bridge.updateSettings({ videoFilter: ovFilter.value as VideoFilterMode });
    });
    const ovBezel = this.el<HTMLSelectElement>('bp-ov-bezel');
    ovBezel?.addEventListener('change', () => {
      this.bridge.updateSettings({ bezel: ovBezel.value as BezelMode });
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

      // Never hijack keys while a native modal dialog (Save Slots, Settings, Archives, Cmd Palette) is open
      if (document.querySelector('dialog[open]')) return;

      // Boot skip on any key
      const bootEl = this.el('bp-boot');
      if (bootEl && !bootEl.classList.contains('hidden')) {
        e.preventDefault();
        this.finishBoot(true);
        return;
      }

      // Close Room / Netplay side drawer with Esc
      if (e.code === 'Escape' && document.body.classList.contains('bp-room-drawer')) {
        e.preventDefault();
        this.playSfx('back');
        document.body.classList.remove('bp-room-drawer');
        return;
      }

      // Shift+Tab toggles in-game quick overlay when playing
      if (e.shiftKey && e.code === 'Tab' && this.bridge.isPlayingView()) {
        e.preventDefault();
        this.toggleInGameOverlay();
        return;
      }

      // If in-game and overlay closed, don't hijack gameplay keys!
      if (this.bridge.isPlayingView() && !this.inGameOverlayOpen) {
        return;
      }

      if (this.inGameOverlayOpen) {
        const tiles = Array.from(document.querySelectorAll<HTMLElement>('.bp-ov-tile, #bp-ov-exit-desktop'));
        if (e.code === 'Escape') {
          e.preventDefault();
          this.setInGameOverlay(false);
        } else if (e.code === 'ArrowRight' || e.code === 'ArrowDown') {
          e.preventDefault();
          const cur = tiles.indexOf(document.activeElement as HTMLElement);
          const next = tiles[(cur + 1 + tiles.length) % tiles.length];
          next?.focus();
          this.playSfx('move');
        } else if (e.code === 'ArrowLeft' || e.code === 'ArrowUp') {
          e.preventDefault();
          const cur = tiles.indexOf(document.activeElement as HTMLElement);
          const prev = tiles[(cur - 1 + tiles.length) % tiles.length];
          prev?.focus();
          this.playSfx('move');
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
        this.exit();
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

    const root = this.el('bp-root');
    root?.classList.remove('hidden');

    // Request native Rust fullscreen (Tauri) or browser fullscreen cleanly
    try {
      const tauriInv = (window as any).__TAURI_INTERNALS__?.invoke;
      if (typeof tauriInv === 'function') {
        await tauriInv('set_fullscreen', { enabled: true }).catch(() => {});
      } else if (!document.fullscreenElement && document.documentElement.requestFullscreen) {
        await document.documentElement.requestFullscreen().catch(() => {});
      }
    } catch {}

    this.syncProfileAndClock();
    if (this.clockTimer !== null) clearInterval(this.clockTimer);
    this.clockTimer = window.setInterval(() => this.syncProfileAndClock(), 5000);

    const s = this.bridge.getSettings();
    if (s.bpBootAnim) {
      this.startBootSequence();
    } else {
      this.finishBoot(false);
    }

    await this.bridge.refreshData();
    this.renderCurrentTab();
    this.startGamepadPolling();
  }

  public exit(): void {
    if (!this.active) return;
    this.active = false;
    this.inGameOverlayOpen = false;
    document.body.classList.remove('bp-active', 'bp-playing', 'bp-room-drawer');
    this.el('bp-root')?.classList.add('hidden');
    this.el('bp-boot')?.classList.add('hidden');
    this.el('bp-ingame-overlay')?.classList.add('hidden');
    this.el('bp-ingame-trigger')?.classList.add('hidden');

    if (this.bootTimer !== null) {
      clearTimeout(this.bootTimer);
      this.bootTimer = null;
    }
    if (this.clockTimer !== null) {
      clearInterval(this.clockTimer);
      this.clockTimer = null;
    }
    if (this.padRaf !== null) {
      cancelAnimationFrame(this.padRaf);
      this.padRaf = null;
    }
    try {
      const tauriInv = (window as any).__TAURI_INTERNALS__?.invoke;
      if (typeof tauriInv === 'function') {
        void tauriInv('set_fullscreen', { enabled: false }).catch(() => {});
      } else if (document.fullscreenElement) {
        void document.exitFullscreen().catch(() => {});
      }
    } catch {}
  }

  public onViewChanged(view: 'hub' | 'play'): void {
    if (!this.active) return;
    if (view === 'play') {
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

  private startBootSequence(): void {
    const boot = this.el('bp-boot');
    if (!boot) return;
    boot.classList.remove('hidden', 'bp-boot-fade');
    void boot.offsetWidth; // restart CSS animation cleanly
    this.playBootChime();
    if (this.bootTimer !== null) clearTimeout(this.bootTimer);
    this.bootTimer = window.setTimeout(() => this.finishBoot(false), 2150);
  }

  private finishBoot(instant: boolean): void {
    if (this.bootTimer !== null) {
      clearTimeout(this.bootTimer);
      this.bootTimer = null;
    }
    const boot = this.el('bp-boot');
    if (!boot || boot.classList.contains('hidden')) return;
    if (instant) {
      boot.classList.add('hidden');
      return;
    }
    boot.classList.add('bp-boot-fade');
    window.setTimeout(() => {
      boot.classList.add('hidden');
      boot.classList.remove('bp-boot-fade');
    }, 340);
  }

  private setTab(tab: BpTabId): void {
    this.activeTab = tab;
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

      for (const g of cached) {
        if (this.activeTab === 'library' && this.consoleFilter !== 'all' && g.consoleType !== this.consoleFilter) continue;
        const cleanTitle = g.name.replace(/\.[^.]+$/, '');
        seen.add(g.name.toLowerCase());
        seen.add(cleanTitle.toLowerCase());
        list.push({
          kind: 'local',
          id: `loc-${g.hash}`,
          title: cleanTitle,
          subtitle: `${g.consoleType.toUpperCase()} · ${t.localCache} · ${formatTime(g.playTimeSec)}`,
          badge: g.consoleType.toUpperCase(),
          consoleKey: g.consoleType,
          coverUrl: g.coverUrl,
          playTimeLabel: formatTime(g.playTimeSec),
          action: () => void this.bridge.launchLocalHash(g.hash, false),
          hostAction: () => void this.bridge.launchLocalHash(g.hash, true),
        });
      }

      for (const item of custom) {
        if (this.activeTab === 'library' && this.consoleFilter !== 'all' && item.consoleType !== this.consoleFilter) continue;
        if (seen.has(item.title.toLowerCase())) continue;
        list.push({
          kind: 'server',
          id: `srv-${item.id}`,
          title: item.title,
          subtitle: item.description || `${item.consoleType.toUpperCase()} · ${t.serverCatalog}`,
          badge: item.consoleType.toUpperCase(),
          consoleKey: item.consoleType,
          coverUrl: item.coverUrl,
          playTimeLabel: t.tagServer,
          action: () => void this.bridge.launchCustomGame(item, false),
          hostAction: () => void this.bridge.launchCustomGame(item, true),
        });
      }

      list.push({
        kind: 'archive',
        id: 'pick-rom',
        title: t.pickRomTitle,
        subtitle: '.nes · .sfc · .gba · .md · .chd · .iso · .swf',
        badge: t.tagFile,
        consoleKey: 'nes',
        action: () => this.bridge.openRomPicker(),
      });

      return list;
    }

    if (this.activeTab === 'lobby') {
      const list: BpEntry[] = rooms.map((r) => ({
        kind: 'room',
        id: `room-${r.roomCode}`,
        title: `${r.hasPassword ? '🔒 ' : ''}${r.romName}`,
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
      return [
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

    return [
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
        id: 'set-all',
        title: t.setAllTitle,
        subtitle: t.setAllSub,
        badge: t.tabSettings.toUpperCase(),
        consoleKey: 'flash',
        action: () => this.bridge.openDesktopSettings(),
      },
    ];
  }

  public renderCurrentTab(): void {
    if (!this.active) return;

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
        img.onerror = () => img.remove();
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
    const shelf = this.el('bp-carousel');
    if (shelf) {
      shelf.querySelectorAll<HTMLElement>('.bp-card').forEach((card, i) => {
        const isFoc = i === this.focusedIndex;
        card.classList.toggle('focused', isFoc);
        if (isFoc && scrollIntoView) {
          card.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
        }
      });
    }

    const entry = this.visibleEntries[this.focusedIndex];
    const titleEl = this.el('bp-hero-title');
    const subEl = this.el('bp-hero-sub');
    const badgeEl = this.el('bp-hero-badge');
    const hostBtn = this.el('bp-hero-host');
    const playBtn = this.el('bp-hero-play');
    const backdrop = this.el('bp-backdrop');

    if (entry) {
      if (titleEl) titleEl.textContent = entry.title;
      if (subEl) subEl.textContent = entry.subtitle;
      if (badgeEl) badgeEl.textContent = entry.badge;
      if (hostBtn) hostBtn.classList.toggle('hidden', !entry.hostAction);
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
    }
  }

  private toggleInGameOverlay(): void {
    this.setInGameOverlay(!this.inGameOverlayOpen);
  }

  private setInGameOverlay(open: boolean): void {
    this.inGameOverlayOpen = open;
    const ov = this.el('bp-ingame-overlay');
    if (!ov) return;
    ov.classList.toggle('hidden', !open);
    if (open) {
      document.body.classList.remove('bp-room-drawer');
      this.playSfx('tab');
      const s = this.bridge.getSettings();
      const titleEl = this.el('bp-ov-game');
      if (titleEl) titleEl.textContent = this.bridge.getCurrentGameTitle() || 'Oyun';
      const liveMeta = this.el('bp-ov-live-meta');
      const fpsTxt = document.getElementById('ro-fps')?.textContent || '60';
      const pingTxt = document.getElementById('ro-ping')?.textContent || '—';
      if (liveMeta) {
        liveMeta.textContent = pingTxt !== '—' ? `● ${fpsTxt} FPS · ${pingTxt}` : `● ${fpsTxt} FPS · Solo`;
      }
      const ovVol = this.el<HTMLInputElement>('bp-ov-vol');
      if (ovVol) ovVol.value = String(s.muted ? 0 : s.volume);
      const ovVolOut = this.el('bp-ov-vol-out');
      if (ovVolOut) ovVolOut.textContent = s.muted ? this.t().ovMuted : `%${s.volume}`;
      const ovFilter = this.el<HTMLSelectElement>('bp-ov-filter');
      if (ovFilter) ovFilter.value = s.videoFilter;
      const ovBezel = this.el<HTMLSelectElement>('bp-ov-bezel');
      if (ovBezel) ovBezel.value = s.bezel;
      setTimeout(() => this.el('bp-ov-resume')?.focus(), 40);
    }
  }

  private syncProfileAndClock(): void {
    const now = new Date();
    const clk = this.el('bp-clock');
    if (clk) {
      clk.textContent = now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    }
    const prof = this.bridge.getProfile();
    const nickEl = this.el('bp-nick');
    if (nickEl) nickEl.textContent = prof.nick;
    const avEl = this.el('bp-avatar');
    if (avEl) {
      if (prof.profilePhoto) {
        avEl.innerHTML = `<img src="${prof.profilePhoto}" alt="" />`;
      } else {
        avEl.textContent = prof.avatarGlyph;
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
        `<span><kbd>✕</kbd> ${t.promptSelect}</span><span><kbd>○</kbd> ${t.promptBack}</span><span><kbd>□</kbd> ${t.promptHost}</span><span><kbd>L1/R1</kbd> ${t.promptTab}</span><span><kbd>L1+R1+Start</kbd> ${t.promptQuickMenu}</span>`;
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
      const pads = nativeGetGamepads();
      let pad: Gamepad | null = null;
      for (const p of pads) {
        if (p && p.connected && !p.id.includes('Mrtcade Virtual')) {
          pad = p;
          break;
        }
      }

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
            const tiles = Array.from(document.querySelectorAll<HTMLElement>('.bp-ov-tile, #bp-ov-exit-desktop'));
            const cur = tiles.indexOf(document.activeElement as HTMLElement);
            if (justPressed(1)) {
              this.setInGameOverlay(false);
            } else if (justPressed(15) || justPressed(13)) {
              tiles[(cur + 1 + tiles.length) % tiles.length]?.focus();
              this.playSfx('move');
            } else if (justPressed(14) || justPressed(12)) {
              tiles[(cur - 1 + tiles.length) % tiles.length]?.focus();
              this.playSfx('move');
            } else if (justPressed(0)) {
              (document.activeElement as HTMLElement | null)?.click();
            }
          }
        } else {
          // Skip boot intro on any primary button
          const bootEl = this.el('bp-boot');
          if (bootEl && !bootEl.classList.contains('hidden')) {
            if (justPressed(0) || justPressed(1) || justPressed(9)) {
              this.finishBoot(true);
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
              this.exit();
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

  private playBootChime(): void {
    const s = this.bridge.getSettings();
    if (!s.bpUiSfx || s.muted) return;
    const ctx = this.getSfxAudio();
    if (!ctx) return;
    const now = ctx.currentTime + 0.15;
    const notes = [261.63, 329.63, 392.0, 523.25]; // Warm Cmaj7 retro console chord
    notes.forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = i === 3 ? 'triangle' : 'sine';
      osc.frequency.setValueAtTime(freq, now + i * 0.09);
      gain.gain.setValueAtTime(0.0001, now + i * 0.09);
      gain.gain.exponentialRampToValueAtTime(0.055 * (s.volume / 100), now + i * 0.09 + 0.08);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + i * 0.09 + 1.15);
      osc.connect(gain).connect(ctx.destination);
      osc.start(now + i * 0.09);
      osc.stop(now + i * 0.09 + 1.2);
    });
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

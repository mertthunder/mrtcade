import {
  ConsoleType,
  EMPTY_MOUSE_STATE,
  EmulatorCore,
  MouseAuthority,
  MouseFrameState,
  NetplayStats,
  PlayerRole,
  RETRO_BUTTON,
  RomInfo,
  SeedInitPayload,
} from './types';
import { computeSha256Hex, shortHash } from './cores/hash';
import { NesEmulatorCore } from './cores/nes-core';
import { LibretroWasmCore } from './cores/libretro-wasm-core';
import { Ps1LibretroCore } from './cores/ps1-libretro-core';
import { WebGameCore } from './cores/web-game-core';
import {
  downloadFlashSwf,
  FLASH_CATEGORIES,
  FlashArchiveItem,
  formatDownloadCount,
  resolvePrimarySwfFile,
  searchFlashArchive,
} from './cores/flash-archive';
import {
  CustomServerGameItem,
  downloadCustomGameRom,
  downloadNesRom,
  fetchCustomServerGames,
  isAllowedNesArchiveUrl,
  NES_CATEGORIES,
  NesArchiveItem,
  searchGbaArchive,
  searchNesArchive,
} from './cores/nes-archive';
import {
  downloadPs1Disc,
  PS1_CATEGORIES,
  Ps1ArchiveItem,
  resolvePlayablePs1File,
  searchPs1Archive,
} from './cores/ps1-archive';
import { CachedRomMeta, romCache } from './storage/rom-cache';
import {
  applyTheme,
  buildThemeTemplateJson,
  listAllThemes,
  parseAndInstallCustomTheme,
  removeCustomTheme,
} from './themes/theme-manager';
import { codeToKeyDescriptor, formatCodeLabel, InputManager, PAD_BUTTON_NAMES } from './input/input-manager';
import { AppLang, isAppLang, tr } from './i18n';
import {
  ControlMessage,
  decodeInviteCode,
  MAX_AUTO_PUSH_ROM_BYTES,
  RemotePlayInputPacket,
  WebRtcP2PTransport,
} from './network/webrtc-transport';
import { createNanoidRoomCode, LobbyRoomItem, NanoidRoomSignaler } from './network/room-signaling';
import { NetplayEngine } from './netplay/netplay-engine';
import {
  closeAllGameAudioContexts,
  getTrackedAudioSinkId,
  markUiAudioContext,
  setTrackedAudioSinkId,
  trackedAudioContexts,
} from './audio-tracker';
import { BigPictureController } from './big-picture';
import {
  AppHotkeys,
  AppSettings,
  AUDIO_BUFFER_SIZES,
  hydrateSettingsFromExeDisk,
  KeyRemapRule,
  loadSettings,
  saveSettings,
} from './settings';

const $ = <T extends HTMLElement = HTMLElement>(id: string): T => document.getElementById(id) as T;

const BUTTONS: { label: string; i18nKey?: string; short: string; bit: number }[] = [
  { label: 'Yukarı', i18nKey: 'btnUp', short: '↑', bit: RETRO_BUTTON.UP },
  { label: 'Aşağı', i18nKey: 'btnDown', short: '↓', bit: RETRO_BUTTON.DOWN },
  { label: 'Sol', i18nKey: 'btnLeft', short: '←', bit: RETRO_BUTTON.LEFT },
  { label: 'Sağ', i18nKey: 'btnRight', short: '→', bit: RETRO_BUTTON.RIGHT },
  { label: 'A · Daire', i18nKey: 'btnA', short: 'A', bit: RETRO_BUTTON.A },
  { label: 'B · Çarpı', i18nKey: 'btnB', short: 'B', bit: RETRO_BUTTON.B },
  { label: 'X · Üçgen', i18nKey: 'btnX', short: 'X', bit: RETRO_BUTTON.X },
  { label: 'Y · Kare', i18nKey: 'btnY', short: 'Y', bit: RETRO_BUTTON.Y },
  { label: 'L1', short: 'L1', bit: RETRO_BUTTON.L1 },
  { label: 'R1', short: 'R1', bit: RETRO_BUTTON.R1 },
  { label: 'L2', short: 'L2', bit: RETRO_BUTTON.L2 },
  { label: 'R2', short: 'R2', bit: RETRO_BUTTON.R2 },
  { label: 'Start', i18nKey: 'btnStart', short: 'START', bit: RETRO_BUTTON.START },
  { label: 'Select', i18nKey: 'btnSelect', short: 'SEL', bit: RETRO_BUTTON.SELECT },
];

const REMAP_PRESETS: Record<string, KeyRemapRule[]> = {
  free: [],
  'wasd-arrows': [
    { from: 'KeyW', to: 'ArrowUp' },
    { from: 'KeyA', to: 'ArrowLeft' },
    { from: 'KeyS', to: 'ArrowDown' },
    { from: 'KeyD', to: 'ArrowRight' },
    { from: 'Space', to: 'Enter' },
    { from: 'KeyF', to: 'KeyK' },
  ],
  'wasd-ijkl': [
    { from: 'KeyW', to: 'KeyI' },
    { from: 'KeyA', to: 'KeyJ' },
    { from: 'KeyS', to: 'KeyK' },
    { from: 'KeyD', to: 'KeyL' },
    { from: 'Space', to: 'KeyO' },
    { from: 'KeyF', to: 'KeyP' },
  ],
  'wasd-numpad': [
    { from: 'KeyW', to: 'Numpad8' },
    { from: 'KeyA', to: 'Numpad4' },
    { from: 'KeyS', to: 'Numpad5' },
    { from: 'KeyD', to: 'Numpad6' },
    { from: 'Space', to: 'Numpad0' },
    { from: 'KeyF', to: 'NumpadEnter' },
  ],
};

const HOTKEY_DEFS: { key: keyof AppHotkeys; i18nKey: string }[] = [
  { key: 'reset', i18nKey: 'hkReset' },
  { key: 'fullscreen', i18nKey: 'hkFullscreen' },
  { key: 'capture', i18nKey: 'hkCapture' },
  { key: 'mouseAuth', i18nKey: 'hkMouseAuth' },
  { key: 'quickSave', i18nKey: 'hkQuickSave' },
  { key: 'quickLoad', i18nKey: 'hkQuickLoad' },
  { key: 'screenshot', i18nKey: 'hkScreenshot' },
  { key: 'chat', i18nKey: 'hkChat' },
];

const AVATARS: { id: string; glyph: string; bg: string }[] = [
  { id: 'arcade', glyph: 'A', bg: '#ff6a2b' },
  { id: 'bolt', glyph: '⚡', bg: '#f0bf4c' },
  { id: 'disc', glyph: '◎', bg: '#4c8bf5' },
  { id: 'star', glyph: '★', bg: '#a3e36b' },
  { id: 'knight', glyph: '♞', bg: '#9b6bff' },
  { id: 'crown', glyph: '♛', bg: '#ec5a4a' },
  { id: 'heart', glyph: '♥', bg: '#e85d9e' },
  { id: 'omega', glyph: 'Ω', bg: '#26a69a' },
];

type Tone = 'info' | 'ok' | 'warn' | 'err';

async function copyText(text: string, fallback?: HTMLInputElement | HTMLTextAreaElement): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    if (fallback) {
      fallback.focus();
      fallback.select();
      return document.execCommand('copy');
    }
    return false;
  }
}

function generateCryptoSeed(): number {
  const buf = new Uint32Array(1);
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
    crypto.getRandomValues(buf);
    return (buf[0] >>> 0) || 0x6d727463;
  }
  return ((Date.now() ^ 0x9e3779b9) >>> 0) || 0x6d727463;
}

class Mrtcade {
  private settings: AppSettings = loadSettings();
  private consoleType: ConsoleType = 'nes';
  private role: PlayerRole = 'host';
  private connected = false;
  private peerRomHash = '';
  private mouseAuthority: MouseAuthority = 'host';
  private localFakeIp = '';
  private peerFakeIp = '';
  private pendingSeed: SeedInitPayload | null = null;

  private currentRom: RomInfo | null = null;
  private core: EmulatorCore | null = null;
  private pendingCore: EmulatorCore | null = null;
  private engine: NetplayEngine | null = null;
  private romLoadSeq = 0;
  private launchSeq = 0;
  private lastLaunchKey = '';
  private lastLaunchAt = 0;
  private input = new InputManager();
  private transport: WebRtcP2PTransport;
  private roomSignaler = new NanoidRoomSignaler();

  private listeningSlot: HTMLButtonElement | null = null;
  private suppressSlotClick = false;
  private padTestRaf: number | null = null;
  private webAspect = 16 / 9;

  private screen = $('screen');
  private canvas = $<HTMLCanvasElement>('emu-canvas');
  private remoteVideo = $<HTMLVideoElement>('remote-video');
  private dialog = $<HTMLDialogElement>('settings');
  private flashLibDialog = $<HTMLDialogElement>('flash-library');
  private onboardingDialog = $<HTMLDialogElement>('onboarding');
  private saveSlotsDialog = $<HTMLDialogElement>('save-slots-dialog');
  private cmdPaletteDialog = $<HTMLDialogElement>('cmd-palette');

  // v2.4.0: Hybrid Concept A (Cinema Deck) + Concept B (Console Hub) state
  private activeView: 'hub' | 'play' = 'hub';
  private bigPicture!: BigPictureController;
  private hubConsoleFilter = 'all';
  private hubSearchQuery = '';
  private cachedHubGames: CachedRomMeta[] = [];
  private customServerGames: CustomServerGameItem[] = [];
  private latestLobbyRooms: LobbyRoomItem[] = [];
  private latestLobbyOnline = 0;

  // v2.3.0: Capture, Chat, Lobby & Spectator state
  private mediaRecorder: MediaRecorder | null = null;
  private recordedChunks: Blob[] = [];
  private chatOpen = false;
  private inAppLobbyTimer: number | null = null;
  private spectatorPcs = new Map<string, RTCPeerConnection>();
  private spectatingCleanup: (() => void) | null = null;
  private spectatingPc: RTCPeerConnection | null = null;

  // Unified Archive Library state (Custom Server, NES, GBA, PS1, Flash)
  private flibMode: 'custom' | 'nes' | 'gba' | 'ps1' | 'flash' = 'custom';
  private flibLoadedModes: Record<'custom' | 'nes' | 'gba' | 'ps1' | 'flash', boolean> = {
    custom: false,
    nes: false,
    gba: false,
    ps1: false,
    flash: false,
  };
  private flibCategory = 'all';
  private flibQuery = '';
  private flibPage = 1;
  private flibTotal = 0;
  private flibNesPageTotal = 1;
  private flibItems: FlashArchiveItem[] = [];
  private flibNesItems: NesArchiveItem[] = [];
  private flibPs1Items: Ps1ArchiveItem[] = [];
  private flibBusy = false;

  // Zero-Desync WebRTC Remote Play state (Flash & HTML5)
  private remotePlayMode: 'none' | 'host' | 'guest' = 'none';
  private remotePlayRafId: number | null = null;
  private remotePlayGuestMask = 0;
  private remotePlayPingMs = 0;
  private remotePlayJitterMs = 0;
  private remotePlayFrameCount = 0;
  private remotePlayLastStatsMs = 0;
  private remotePlayFpsCounter = 0;
  private guestVideoMouse: MouseFrameState = { ...EMPTY_MOUSE_STATE };
  private guestVideoHeldButtons = 0;
  private guestVideoLatchedButtons = 0;
  private guestVideoMouseBound = false;

  // EXE Auto-Updater UI state
  private updatePollTimer: number | null = null;
  private updateCountdownTimer: number | null = null;
  private updateDismissed = false;
  private updateApplying = false;

  constructor() {
    this.transport = new WebRtcP2PTransport({
      onConnected: () => void this.onPeerConnected(),
      onDisconnected: (reason) => this.onPeerDisconnected(reason),
      onInputBundle: (bundle) => this.engine?.onRemoteInputBundle(bundle),
      onRemotePlayInput: (pkt) => this.onRemotePlayInputReceived(pkt),
      onRemoteStream: (stream) => this.onRemoteStreamReceived(stream),
      onChecksum: (frame, sum) => this.engine?.onRemoteChecksum(frame, sum),
      onPingUpdate: (ping, jitter) => {
        this.remotePlayPingMs = ping;
        this.remotePlayJitterMs = jitter;
        this.engine?.updatePing(ping, jitter);
      },
      onControlMessage: (msg) => void this.onControl(msg),
      onStateReceived: (frame, bytes, isInitial) => void this.onStateReceived(frame, bytes, isInitial),
      onRomTransferProgress: (dir, name, pct) => this.onRomTransferProgress(dir, name, pct),
      onRomReceived: (rom) => void this.onRomReceivedFromPeer(rom),
      onStatusLog: (text) => this.setStatus(text),
    });

    // Apply saved theme immediately before rendering
    applyTheme(this.settings.theme);

    if (this.settings.consoleKeyMap) this.input.loadKeyMap(this.settings.consoleKeyMap);
    if (this.settings.padMap) this.input.loadPadMap(this.settings.padMap);
    this.input.onBindingsChanged = () => {
      this.settings.consoleKeyMap = this.input.getKeyMap();
      this.settings.padMap = this.input.getPadMap();
      saveSettings(this.settings);
    };
    this.input.onRawKeyEvent = (code, key, keyCode, pressed) =>
      this.handleWebRawKey(code, key, keyCode, pressed);

    this.applyInputSettings();
    this.input.attachCanvasMouseControls(this.screen);

    this.bindGame();
    this.bindConnection();
    this.bindScreen();
    this.bindVirtualPad();
    this.bindSettingsDialog();
    this.bindSettingInputs();
    this.bindThemeControls();
    this.bindFlashLibrary();
    this.bindLanguageSwitch();
    this.bindOnboarding();
    this.bindKeyboardEnhancements();
    this.bindAutoUpdater();
    this.bindRecentShelf();
    this.bindSaveSlots();
    this.bindCaptureControls();
    this.bindChat();
    this.bindSpectatorHostHooks();
    this.bindAudioOutputDevices();
    this.bindV24HubAndCinema();
    this.bindMobileApkUi();
    this.bindBigPictureMode();

    this.populateThemeSelect();
    this.applyLanguage();
    this.updateProfileBadge();
    this.renderBindings();
    this.renderRemaps();
    this.renderHotkeys();
    this.renderKeyLegend();
    void this.renderRecentShelf();
    this.applyDisplay();
    this.watchGamepads();
    this.initHybridRuntime();
    void this.bootHydrateAndSession();
  }

  private async bootHydrateAndSession(): Promise<void> {
    await this.hydrateExePrefs();
    this.maybeShowOnboarding();
    await this.initServerSessionAndQueryParams();
  }

  private async hydrateExePrefs(): Promise<void> {
    const restored = await hydrateSettingsFromExeDisk();
    if (!restored) return;
    this.settings = restored;
    if (this.settings.consoleKeyMap) this.input.loadKeyMap(this.settings.consoleKeyMap);
    if (this.settings.padMap) this.input.loadPadMap(this.settings.padMap);
    applyTheme(this.settings.theme);
    this.populateThemeSelect();
    this.syncSettingInputs();
    this.applyLanguage();
    this.updateProfileBadge();
    this.renderBindings();
    this.renderRemaps();
    this.renderHotkeys();
    this.renderKeyLegend();
    this.applyInputSettings();
    this.applyDisplay();
  }

  private resolveEffectiveServerUrl(): string {
    if (this.settings.bypassServerDirectP2P) return '';
    const manual = this.settings.serverUrl.trim();
    if (manual) return manual;
    const params = new URLSearchParams(window.location.search);
    const paramServer = params.get('server')?.trim();
    if (paramServer) return paramServer;
    const host = window.location.hostname.toLowerCase();
    const isNativeShell =
      Boolean((window as any).Capacitor?.isNativePlatform?.()) ||
      Boolean((window as any).__TAURI_INTERNALS__ || (window as any).__TAURI__);
    const isLocalHost =
      host === 'localhost' ||
      host === '127.0.0.1' ||
      host === '::1' ||
      host.endsWith('.localhost');
    if (
      !isNativeShell &&
      !isLocalHost &&
      window.location.protocol.startsWith('http') &&
      !params.get('mode')
    ) {
      return window.location.origin;
    }
    return 'https://mrtcade.online';
  }

  private async applyNetworkMode(announce = false): Promise<void> {
    const quick = $<HTMLInputElement>('chk-direct-p2p-quick');
    quick.checked = this.settings.bypassServerDirectP2P;

    const pill = $('fakeip-pill');
    if (this.settings.bypassServerDirectP2P) {
      this.localFakeIp = '';
      this.roomSignaler.setServerUrl('');
      this.transport.configureNetwork({
        iceServers: [],
        privacyMode: 'direct-p2p',
        fakeIp: '',
      });
      pill.textContent = 'DOĞRUDAN P2P';
      pill.classList.add('direct');
      pill.classList.remove('hidden');
      if (announce) {
        this.setStatus('Sunucu atlandı: doğrudan P2P modu aktif (en düşük ping).', 'ok');
      }
      return;
    }

    pill.classList.remove('direct');
    const serverUrl = this.resolveEffectiveServerUrl();
    this.roomSignaler.setServerUrl(serverUrl);
    this.transport.configureNetwork({ privacyMode: this.settings.privacyMode });

    if (serverUrl) {
      const info = await this.roomSignaler.acquireFakeIpSession(this.settings.nick);
      if (info) {
        this.localFakeIp = info.fakeIp;
        this.transport.configureNetwork({
          iceServers: info.iceServers,
          privacyMode: this.settings.privacyMode,
          fakeIp: info.fakeIp,
        });
        pill.textContent = `SANAL IP: ${info.fakeIp}`;
        pill.classList.remove('hidden');
        if (announce) {
          this.setStatus(`Aktarım sunucusu aktif · Sanal IP: ${info.fakeIp}`, 'ok');
        }
        return;
      }
    }

    pill.classList.add('hidden');
    if (announce) {
      this.setStatus('Sunucu modu seçildi (sunucu URL boş veya erişilemiyor; yedek P2P hazır).');
    }
  }

  private async initServerSessionAndQueryParams(): Promise<void> {
    await this.applyNetworkMode(false);

    // Support 1-click room join from website (?join=CODE)
    const params = new URLSearchParams(window.location.search);
    const joinCode = params.get('join')?.trim();
    if (joinCode) {
      this.setRole('guest');
      $<HTMLInputElement>('txt-guest-offer-input').value = joinCode;
      void this.joinWithCode();
    }
  }

  private initHybridRuntime(): void {
    const params = new URLSearchParams(window.location.search);
    const isExeHost = params.get('mode') === 'exe' || window.location.protocol.startsWith('http');
    const badge = $('runtime-badge');
    const switchBtn = $('btn-runtime-switch');
    const switchTxt = $('runtime-switch-text');

    if ((window as any).__TAURI_INTERNALS__ || (window as any).__TAURI__) {
      badge.textContent = 'RUST';
      badge.classList.add('exe');
      switchBtn.classList.add('hidden');
      return;
    }

    if (params.get('mode') === 'exe') {
      badge.textContent = 'EXE';
      badge.classList.add('exe');
      switchTxt.textContent = 'Tarayıcıda aç';

      const sendPing = () => {
        fetch('/api/ping', { method: 'POST' }).catch(() => {});
      };
      sendPing();
      window.setInterval(sendPing, 2500);
      window.addEventListener('pagehide', () => {
        try {
          navigator.sendBeacon('/api/close');
        } catch {}
      });

      switchBtn.addEventListener('click', () => {
        fetch('/api/open-browser', { method: 'POST' })
          .then(() => this.setStatus('Varsayılan tarayıcıda açıldı.', 'ok'))
          .catch(() => window.open(window.location.href.replace('mode=exe', 'mode=web'), '_blank'));
      });
    } else if (isExeHost && params.get('mode') === 'web') {
      badge.textContent = 'WEB · EXE';
      switchTxt.textContent = 'Uygulama penceresi';
      const sendPing = () => {
        fetch('/api/ping', { method: 'POST' }).catch(() => {});
      };
      sendPing();
      window.setInterval(sendPing, 2500);

      switchBtn.addEventListener('click', () => {
        fetch('/api/open-app-window', { method: 'POST' })
          .then(() => this.setStatus('Masaüstü uygulama penceresi açıldı.', 'ok'))
          .catch(() => {});
      });
    } else {
      badge.textContent = 'WEB';
      switchTxt.textContent = 'Uygulama penceresi';
      switchBtn.addEventListener('click', () => {
        const win = window.open(
          window.location.href,
          'mrtcade_desktop_win',
          'popup=yes,width=1380,height=860,menubar=no,toolbar=no,location=no,status=no'
        );
        if (win) {
          this.setStatus('Uygulama penceresi açıldı.', 'ok');
        } else {
          this.setStatus('Masaüstü modu için klasördeki mrtcade.exe dosyasını açabilirsin.');
        }
      });
    }
  }

  // =====================================================================
  // 1. Adım: Oyun Yükleme, SHA-256 Hash, IndexedDB Cache & P2P Akışı
  // =====================================================================

  private bindGame(): void {
    $('console-nes').addEventListener('click', () => this.setConsole('nes'));
    $('console-snes').addEventListener('click', () => {
      this.setConsole('snes');
      this.setStatus('SNES (Snes9x) seçildi. Bir .sfc veya .smc ROM dosyası aç.');
    });
    $('console-gba').addEventListener('click', () => {
      this.setConsole('gba');
      this.setStatus('Game Boy Advance (mGBA) seçildi. Bir .gba, .gb veya .gbc dosyası aç.');
    });
    $('console-sega').addEventListener('click', () => {
      this.setConsole('sega');
      this.setStatus('SEGA Mega Drive / Genesis (Genesis Plus GX) seçildi. Bir .md, .gen veya .smd dosyası aç.');
    });
    $('console-ps1').addEventListener('click', () => {
      this.setConsole('ps1');
      this.setStatus('PlayStation seçildi. Bir .chd, .pbp, .bin veya .iso dosyası aç.');
    });
    $('console-web').addEventListener('click', () => {
      this.setConsole('flash');
      this.setStatus('Flash / Web seçildi. Bir .swf, .html ya da .zip dosyası aç.');
    });

    const fileInput = $<HTMLInputElement>('rom-file-input');
    fileInput.addEventListener('change', () => {
      const file = fileInput.files?.[0];
      if (file) void this.openRomFile(file);
      fileInput.value = '';
    });

    const slot = $('rom-slot');
    slot.addEventListener('dragover', (e) => {
      e.preventDefault();
      slot.classList.add('drag');
    });
    slot.addEventListener('dragleave', () => slot.classList.remove('drag'));
    slot.addEventListener('drop', (e) => {
      e.preventDefault();
      slot.classList.remove('drag');
      const file = e.dataTransfer?.files?.[0];
      if (file) void this.openRomFile(file);
    });
  }

  private setConsole(type: ConsoleType): void {
    this.consoleType = type;
    const isWebLike = type === 'flash' || type === 'web';
    $('console-nes').classList.toggle('active', type === 'nes');
    $('console-snes').classList.toggle('active', type === 'snes');
    $('console-gba').classList.toggle('active', type === 'gba');
    $('console-sega').classList.toggle('active', type === 'sega');
    $('console-ps1').classList.toggle('active', type === 'ps1');
    $('console-web').classList.toggle('active', isWebLike);
    $('btn-open-nes-lib-side').classList.toggle('hidden', type !== 'nes');
    $('btn-open-gba-lib-side').classList.toggle('hidden', type !== 'gba');
    $('btn-open-ps1-lib-side').classList.toggle('hidden', type !== 'ps1');
    $('btn-open-flash-lib-side').classList.toggle('hidden', !isWebLike);

    const plateMap: Record<ConsoleType, string> = {
      nes: 'NES · LIBRETRO',
      snes: 'SNES · SNES9X',
      gba: 'GBA · MGBA',
      sega: 'SEGA · GENESIS GX',
      ps1: 'PS1 · LIBRETRO',
      flash: 'FLASH · RUFFLE',
      web: 'HTML5 · SANDBOX',
    };
    $('console-plate').textContent = plateMap[type];

    const slotTitle = $('rom-slot-title');
    const slotSub = $('rom-slot-sub');
    const lang = this.settings.lang;
    if (isWebLike) {
      slotTitle.textContent = tr(lang, 'slotWebTitle');
      slotSub.textContent = tr(lang, 'slotWebSub');
    } else if (type === 'snes') {
      slotTitle.textContent = tr(lang, 'slotSnesTitle');
      slotSub.textContent = tr(lang, 'slotSnesSub');
    } else if (type === 'gba') {
      slotTitle.textContent = tr(lang, 'slotGbaTitle');
      slotSub.textContent = tr(lang, 'slotGbaSub');
    } else if (type === 'sega') {
      slotTitle.textContent = tr(lang, 'slotSegaTitle');
      slotSub.textContent = tr(lang, 'slotSegaSub');
    } else if (type === 'ps1') {
      slotTitle.textContent = tr(lang, 'slotPs1Title');
      slotSub.textContent = tr(lang, 'slotPs1Sub');
    } else {
      slotTitle.textContent = tr(lang, 'slotNesTitle');
      slotSub.textContent = tr(lang, 'slotNesSub');
    }

    const netSel = $<HTMLSelectElement>('s-netcode');
    netSel.disabled = type !== 'nes';
    netSel.value = type !== 'nes' ? 'lockstep' : this.settings.netcode;
    this.updateWebMouseToolbar();
    this.renderKeyLegend();
    this.applyDisplay();
  }

  private async openRomFile(file: File): Promise<void> {
    const ext = file.name.split('.').pop()?.toLowerCase() ?? '';
    let type: ConsoleType = 'ps1';
    if (ext === 'nes') type = 'nes';
    else if (ext === 'sfc' || ext === 'smc') type = 'snes';
    else if (ext === 'gba' || ext === 'gb' || ext === 'gbc') type = 'gba';
    else if (ext === 'md' || ext === 'gen' || ext === 'smd') type = 'sega';
    else if (ext === 'swf') type = 'flash';
    else if (ext === 'html' || ext === 'htm' || (ext === 'zip' && this.consoleType !== 'ps1')) {
      type = 'web';
    }

    this.setStatus(`${file.name} okunuyor ve SHA-256 hesaplanıyor…`);
    const data = new Uint8Array(await file.arrayBuffer());
    const sha256 = await computeSha256Hex(data);
    const rom: RomInfo = {
      name: file.name,
      size: data.byteLength,
      hash: sha256,
      consoleType: type,
      data,
    };

    // Persist in local IndexedDB cache for instant future matches
    await romCache.put(rom);
    void this.renderRecentShelf();
    this.roomSignaler.updateActiveGame(rom.name, rom.consoleType);
    await this.selectAndSyncRom(rom);
  }

  private async selectAndSyncRom(rom: RomInfo): Promise<void> {
    this.setView('play');
    this.stopRemotePlay(false);
    await this.loadRom(rom, this.connected);
    void this.refreshHubLibrary();
    if (!this.core) return;

    if (!this.connected) {
      this.setStatus(`"${rom.name}" hazır${this.fpsNote()}.`, 'ok');
      return;
    }

    if (this.shouldUseRemotePlay(rom.consoleType) && this.role === 'host') {
      // Also push the Archive download link to Guest so Guest fetches & caches the SWF directly
      if (rom.archiveSource) {
        this.pushArchiveLinkToPeer(rom, true);
      }
      await this.startRemotePlayAsHost(rom);
      return;
    }

    if (rom.archiveSource && this.role === 'host') {
      this.pushArchiveLinkToPeer(rom, false);
      return;
    }

    await this.initiateRomCheckWithPeer(rom);
  }

  private pushArchiveLinkToPeer(rom: RomInfo, backgroundCacheOnly: boolean): void {
    if (!this.connected || !rom.archiveSource) return;
    if (!backgroundCacheOnly) {
      this.engine?.setPaused(true);
    }
    const kind = rom.archiveSource.kind ?? (rom.consoleType === 'nes' ? 'nes-hh' : 'flash-ia');
    this.transport.sendControl({
      type: 'ROM_ARCHIVE_PUSH',
      payload: {
        kind,
        id: rom.archiveSource.id,
        fileName: rom.archiveSource.fileName,
        title: rom.archiveSource.title,
        size: rom.archiveSource.size,
        downloadUrl: rom.archiveSource.downloadUrl ?? '',
        consoleType: rom.consoleType,
        name: rom.name,
        sha256: rom.hash,
        backgroundCacheOnly,
      },
    });
    if (!backgroundCacheOnly) {
      this.setStatus(`"${rom.name}" arşiv bağlantısı arkadaşına gönderildi, indirmesi bekleniyor…`);
    }
  }

  private shouldUseRemotePlay(type: ConsoleType): boolean {
    return (type === 'flash' || type === 'web') && this.settings.webSyncMode === 'remote-play';
  }

  /**
   * Zero-Desync WebRTC Remote Play (Host):
   * Runs ONE single authoritative Flash/HTML5 game instance on Host and streams 60fps canvas+audio
   * directly to Guest over WebRTC while applying Guest's P2P keyboard & mouse inputs in real time.
   */
  private async startRemotePlayAsHost(rom: RomInfo): Promise<void> {
    if (!this.connected || !(this.core instanceof WebGameCore)) return;
    this.stopRemotePlay(false);
    this.engine?.stop();
    this.engine = null;

    this.remotePlayMode = 'host';
    this.remotePlayGuestMask = 0;
    this.remotePlayFrameCount = 0;
    this.remotePlayFpsCounter = 0;
    this.remotePlayLastStatsMs = performance.now();

    const webCore = this.core;
    webCore.setOnline(true);
    webCore.setRemotePlayHostMode(true);
    webCore.setMouseAuthority(this.mouseAuthority === 'host');
    this.updateWebMouseToolbar();

    this.transport.sendControl({
      type: 'REMOTE_PLAY_START',
      payload: {
        romName: rom.name,
        consoleType: rom.consoleType,
        mouseAuthority: this.mouseAuthority,
      },
    });

    this.setStatus(`"${rom.name}" Sıfır-Desync 60fps yayın başlatılıyor…`, 'info');
    const stream = await webCore.captureGameStream(60);
    if (stream && this.remotePlayMode === 'host') {
      await this.transport.publishHostStream(stream);
      this.setStatus(`"${rom.name}" Sıfır-Desync Yayın aktif (%0 desync · 60fps WebRTC)!`, 'ok');
    } else if (this.remotePlayMode === 'host') {
      this.setStatus('Oyun ekranı yakalanamadı, klasik lockstep moduna geçiliyor…', 'warn');
      this.stopRemotePlay(true);
      await this.initiateRomCheckWithPeer(rom);
      return;
    }

    const hostLoop = (now: number) => {
      if (this.remotePlayMode !== 'host' || !(this.core instanceof WebGameCore)) return;
      const p1 = this.settings.webKeyLayout === 'split-shared'
        ? this.input.sampleSplitKeyboardMasks().p1
        : this.input.sampleWebLocalMask();
      this.core.stepFrame(p1, this.remotePlayGuestMask, true);
      this.remotePlayFrameCount++;
      this.remotePlayFpsCounter++;

      if (now - this.remotePlayLastStatsMs >= 500) {
        const sec = (now - this.remotePlayLastStatsMs) / 1000;
        const fps = Math.round(this.remotePlayFpsCounter / Math.max(0.1, sec));
        this.renderRemotePlayStats(fps);
        this.remotePlayFpsCounter = 0;
        this.remotePlayLastStatsMs = now;
      }
      this.remotePlayRafId = requestAnimationFrame(hostLoop);
    };
    this.remotePlayRafId = requestAnimationFrame(hostLoop);
  }

  private enterRemotePlayAsGuest(payload: { romName: string; consoleType: ConsoleType; mouseAuthority: MouseAuthority }): void {
    this.stopRemotePlay(false);
    this.engine?.stop();
    this.engine = null;
    this.core?.destroy();
    this.core = null;

    this.remotePlayMode = 'guest';
    this.mouseAuthority = payload.mouseAuthority === 'guest' ? 'guest' : 'host';
    this.consoleType = payload.consoleType || 'flash';
    this.input.webGameMode = true;
    this.remotePlayFrameCount = 0;
    this.remotePlayFpsCounter = 0;
    this.remotePlayLastStatsMs = performance.now();
    this.guestVideoMouse = { ...EMPTY_MOUSE_STATE, active: true };
    this.guestVideoHeldButtons = 0;
    this.guestVideoLatchedButtons = 0;

    this.setConsole(this.consoleType);
    $('rom-name-label').textContent = (payload.romName || 'Canlı Oyun').replace(/\.[^.]+$/, '');
    $('rom-size-label').textContent = 'Canlı Yayın';
    $('rom-hash-label').textContent = 'REMOTE-PLAY';

    this.remoteVideo.classList.remove('hidden');
    this.remoteVideo.volume = this.effectiveVolume();
    this.remoteVideo.muted = this.settings.muted;
    this.bindGuestVideoMouseCapture();
    this.updateWebMouseToolbar();

    this.setStatus(`"${payload.romName}" Host yayınına bağlandı (%0 desync)!`, 'ok');

    const guestLoop = (now: number) => {
      if (this.remotePlayMode !== 'guest' || !this.connected) return;
      const mask = this.settings.webKeyLayout === 'split-shared'
        ? this.input.sampleSplitKeyboardMasks().p2
        : this.input.sampleWebLocalMask();

      const hasMouseAuth = this.mouseAuthority === 'guest';
      const mouseSnap: MouseFrameState = hasMouseAuth
        ? {
            nx: this.guestVideoMouse.nx,
            ny: this.guestVideoMouse.ny,
            buttons: (this.guestVideoHeldButtons | this.guestVideoLatchedButtons) & 0x07,
            wheel: this.guestVideoMouse.wheel,
            active: this.guestVideoMouse.active,
          }
        : { ...EMPTY_MOUSE_STATE, active: false };
      this.guestVideoLatchedButtons = 0;
      this.guestVideoMouse.wheel = 0;

      this.transport.sendRemotePlayInput(mask, mouseSnap);
      this.remotePlayFrameCount++;
      this.remotePlayFpsCounter++;

      if (now - this.remotePlayLastStatsMs >= 500) {
        const sec = (now - this.remotePlayLastStatsMs) / 1000;
        const fps = Math.round(this.remotePlayFpsCounter / Math.max(0.1, sec));
        this.renderRemotePlayStats(fps);
        this.remotePlayFpsCounter = 0;
        this.remotePlayLastStatsMs = now;
      }
      this.remotePlayRafId = requestAnimationFrame(guestLoop);
    };
    this.remotePlayRafId = requestAnimationFrame(guestLoop);
  }

  private bindGuestVideoMouseCapture(): void {
    if (this.guestVideoMouseBound) return;
    this.guestVideoMouseBound = true;

    const getVideoNorm = (clientX: number, clientY: number): { nx: number; ny: number } => {
      const video = this.remoteVideo;
      const rect = video.getBoundingClientRect();
      const vw = video.videoWidth || rect.width || 800;
      const vh = video.videoHeight || rect.height || 600;
      const scale = Math.min(rect.width / vw, rect.height / vh);
      const drawW = Math.max(1, vw * scale);
      const drawH = Math.max(1, vh * scale);
      const offX = rect.left + (rect.width - drawW) / 2;
      const offY = rect.top + (rect.height - drawH) / 2;
      const nx = Math.max(0, Math.min(1, (clientX - offX) / drawW));
      const ny = Math.max(0, Math.min(1, (clientY - offY) / drawH));
      return { nx: Math.round(nx * 65535), ny: Math.round(ny * 65535) };
    };

    const onMouse = (e: MouseEvent | PointerEvent | WheelEvent) => {
      if (this.remotePlayMode !== 'guest') return;
      if (this.remoteVideo.paused) {
        this.remoteVideo.play().catch(() => {});
      }
      if (this.mouseAuthority !== 'guest') return;

      if (e.type !== 'mousemove' && e.type !== 'pointermove') {
        e.preventDefault();
      }

      if (document.pointerLockElement === this.remoteVideo) {
        const rect = this.remoteVideo.getBoundingClientRect();
        const curX = this.guestVideoMouse.nx / 65535;
        const curY = this.guestVideoMouse.ny / 65535;
        const dx = ((e as MouseEvent).movementX || 0) / Math.max(1, rect.width);
        const dy = ((e as MouseEvent).movementY || 0) / Math.max(1, rect.height);
        this.guestVideoMouse.nx = Math.max(0, Math.min(65535, Math.round((curX + dx) * 65535)));
        this.guestVideoMouse.ny = Math.max(0, Math.min(65535, Math.round((curY + dy) * 65535)));
      } else {
        const pos = getVideoNorm(e.clientX, e.clientY);
        this.guestVideoMouse.nx = pos.nx;
        this.guestVideoMouse.ny = pos.ny;
      }
      this.guestVideoMouse.active = true;

      if (e.type === 'pointerdown' || e.type === 'mousedown') {
        if (this.settings.pointerLock && document.pointerLockElement !== this.remoteVideo) {
          try { this.remoteVideo.requestPointerLock?.(); } catch {}
        }
        const bit = e.button === 0 ? 1 : e.button === 2 ? 2 : e.button === 1 ? 4 : 0;
        this.guestVideoHeldButtons |= bit;
        this.guestVideoLatchedButtons |= bit;
      } else if (e.type === 'pointerup' || e.type === 'mouseup') {
        const bit = e.button === 0 ? 1 : e.button === 2 ? 2 : e.button === 1 ? 4 : 0;
        this.guestVideoHeldButtons &= ~bit;
      } else if (typeof (e as MouseEvent).buttons === 'number') {
        this.guestVideoHeldButtons = (e as MouseEvent).buttons & 0x07;
      }
      if (e.type === 'wheel') {
        const delta = Math.sign((e as WheelEvent).deltaY) * Math.min(120, Math.abs(Math.round((e as WheelEvent).deltaY)));
        this.guestVideoMouse.wheel = Math.max(-127, Math.min(127, this.guestVideoMouse.wheel + delta));
      }
    };

    for (const evType of ['pointermove', 'pointerdown', 'pointerup', 'mousedown', 'mouseup', 'wheel', 'contextmenu'] as const) {
      this.remoteVideo.addEventListener(evType, onMouse as EventListener);
    }
  }

  private onRemoteStreamReceived(stream: MediaStream): void {
    this.remoteVideo.srcObject = stream;
    this.remoteVideo.classList.remove('hidden');
    this.remoteVideo.volume = this.effectiveVolume();
    this.remoteVideo.muted = this.settings.muted;
    this.updateStageStatusOverlay();
    this.remoteVideo.play().catch(() => {
      // Mobile WebView blocks unmuted autoplay -> start muted so video is never black, unmute on first tap
      this.remoteVideo.muted = true;
      this.remoteVideo.play().catch(() => {});
      this.setStatus('Yayın başladı — sesi açmak için ekrana bir kez dokun.', 'warn');
      const unmuteOnce = () => {
        if (!this.settings.muted) {
          this.remoteVideo.muted = false;
          this.remoteVideo.volume = this.effectiveVolume();
        }
      };
      this.screen.addEventListener('pointerdown', unmuteOnce, { once: true });
    });
  }

  private onRemotePlayInputReceived(pkt: RemotePlayInputPacket): void {
    if (this.remotePlayMode !== 'host') return;
    this.remotePlayGuestMask = pkt.mask;
    if (this.mouseAuthority === 'guest' && pkt.mouse.active && this.core instanceof WebGameCore) {
      this.core.injectRemotePlayMouse(pkt.mouse);
    }
  }

  private stopRemotePlay(notifyPeer: boolean): void {
    if (this.remotePlayRafId !== null) {
      cancelAnimationFrame(this.remotePlayRafId);
      this.remotePlayRafId = null;
    }
    if (this.remotePlayMode === 'host') {
      this.transport.stopHostStream();
      if (this.core instanceof WebGameCore) {
        this.core.releaseAllInjectedRawKeys();
        this.core.setRemotePlayHostMode(false);
      }
      if (notifyPeer && this.connected) {
        this.transport.sendControl({ type: 'REMOTE_PLAY_STOP' });
      }
    }
    this.remotePlayMode = 'none';
    this.remotePlayGuestMask = 0;
    this.remoteVideo.srcObject = null;
    this.remoteVideo.classList.add('hidden');
  }

  private renderRemotePlayStats(fps: number): void {
    const kb = ((this.transport.bytesSentWindow + this.transport.bytesRecvWindow) / 512).toFixed(1);
    this.transport.bytesSentWindow = 0;
    this.transport.bytesRecvWindow = 0;
    const pingTone = this.remotePlayPingMs < 60 ? 'good' : this.remotePlayPingMs < 120 ? 'warn' : 'bad';
    const set = (id: string, text: string, tone = '') => {
      const el = $(id);
      el.textContent = text;
      el.className = tone;
    };
    set('ro-ping', `${this.remotePlayPingMs} ms`, pingTone);
    set('ro-jitter', `${this.remotePlayJitterMs} ms`);
    set('ro-fps', String(fps), fps < 45 ? 'warn' : '');
    set('ro-frame', String(this.remotePlayFrameCount));
    set('ro-delay', '0f');
    set('ro-rollback', tr(this.settings.lang, 'roStreamTag'));
    set('ro-traffic', `${kb} KB/s`);
    set('ro-sync', tr(this.settings.lang, 'syncStream'), 'good');
  }

  /**
   * 4-Step Automatic Architecture — Step 1:
   * Host sends SHA-256 hash check to Client. Client checks RAM + IndexedDB cache first.
   * Only if Client lacks the file does Host push it over P2P.
   */
  private async initiateRomCheckWithPeer(rom: RomInfo): Promise<void> {
    if (!this.connected) return;
    this.engine?.setPaused(true);

    this.transport.sendControl({
      type: 'ROM_CHECK',
      payload: {
        sha256: rom.hash,
        name: rom.name,
        size: rom.size,
        consoleType: rom.consoleType,
      },
    });
    this.setStatus(`"${rom.name}" SHA-256 hash kontrol ediliyor (${shortHash(rom.hash)})…`);
  }

  private onRomTransferProgress(dir: 'send' | 'recv', name: string, pct: number): void {
    const box = $('rom-transfer-box');
    const lbl = $('rom-transfer-label');
    const pctEl = $('rom-transfer-pct');
    const fill = $('rom-transfer-fill');

    if (pct >= 100) {
      fill.style.width = '100%';
      pctEl.textContent = '%100';
      const ssoFill = document.getElementById('sso-prog-fill');
      const ssoWrap = document.getElementById('sso-prog-wrap');
      if (ssoFill) ssoFill.style.width = '100%';
      setTimeout(() => {
        box.classList.add('hidden');
        ssoWrap?.classList.add('hidden');
      }, 900);
      return;
    }

    box.classList.remove('hidden');
    lbl.textContent = dir === 'send' ? `Gönderiliyor: ${name}` : `Alınıyor: ${name}`;
    pctEl.textContent = `%${pct}`;
    fill.style.width = `${pct}%`;
    const ssoWrap = document.getElementById('sso-prog-wrap');
    const ssoFill = document.getElementById('sso-prog-fill');
    const ssoTitle = document.getElementById('sso-title');
    if (ssoWrap && ssoFill) {
      ssoWrap.classList.remove('hidden');
      ssoFill.style.width = `${pct}%`;
    }
    if (ssoTitle) ssoTitle.textContent = `${dir === 'send' ? 'Gönderiliyor' : 'İndiriliyor'}: ${name} (%${pct})`;
    this.updateStageStatusOverlay(true);
  }

  private async onRomReceivedFromPeer(rom: RomInfo): Promise<void> {
    this.peerRomHash = rom.hash;
    void romCache.put(rom);
    await this.loadRom(rom, true);
    this.engine?.setPaused(true);
    this.transport.sendControl({
      type: 'ROM_HAVE',
      payload: { sha256: rom.hash },
    });
    this.setStatus(`"${rom.name}" alındı ve önbelleklendi, başlangıç eşitlemesi bekleniyor…`, 'ok');
  }

  /**
   * 4-Step Automatic Architecture — Step 3 (Initial Handshake):
   * - PS1 / NES (Libretro): Host takes Frame-0 Save State (retro_serialize) and pushes to Client.
   * - Flash / HTML5: Host generates master_seed + baseTimestampMs and pushes INIT_SEED to Client.
   */
  private async runZeroDesyncHandshakeAsHost(): Promise<void> {
    if (!this.currentRom || !this.core || !this.engine) return;
    this.engine.setPaused(true);

    if (this.core.syncHandshakeKind === 'seed') {
      const seedPayload: SeedInitPayload = {
        masterSeed: generateCryptoSeed(),
        baseTimestampMs: 1700000000000,
        targetFps: this.core.targetFps ?? 60,
        mouseAuthority: this.mouseAuthority,
      };
      this.pendingSeed = seedPayload;
      await this.loadRom(this.currentRom, true, seedPayload);
      this.engine?.setPaused(true);
      this.transport.sendControl({
        type: 'INIT_SEED',
        payload: { ...seedPayload, hash: this.currentRom.hash },
      });
      this.setStatus(`Seed (${seedPayload.masterSeed.toString(16).toUpperCase()}) gönderildi, arkadaşın hazırlanıyor…`);
      return;
    }

    // PS1 / NES: reload cleanly, grab Frame-0 savestate, push to Guest
    await this.loadRom(this.currentRom, true);
    this.engine?.setPaused(true);
    const stateBytes = await this.core.saveStateAsync();
    if (stateBytes.byteLength > 0) {
      this.setStatus(`0. Kare bellek durumu (${(stateBytes.byteLength / 1024).toFixed(0)} KB) karşıya aktarılıyor…`);
      await this.transport.sendSaveState(0, stateBytes, true);
      await this.engine!.applySynchronizedState(0, stateBytes);
      // Wait for Guest's INIT_READY before unpausing
      this.engine!.setPaused(true);
    } else {
      await this.startSynchronizedFromZero();
    }
  }

  private async startSynchronizedFromZero(): Promise<void> {
    if (!this.currentRom) return;
    this.engine?.setPaused(false);
    this.screen.classList.remove('paused');
    this.transport.sendControl({
      type: 'START_SYNCED',
      payload: { hash: this.currentRom.hash },
    });
    this.setStatus(`"${this.currentRom.name}" Kare #0'dan %100 senkronize başlatıldı!`, 'ok');
  }

  private effectiveVolume(): number {
    return this.settings.muted ? 0 : this.settings.volume / 100;
  }

  private beginExclusiveLaunch(key: string): number | null {
    const now = performance.now();
    // Ignore rapid duplicate triggers (double-click, Enter+click, Space keyup, gamepad bounce)
    if (key && key === this.lastLaunchKey && now - this.lastLaunchAt < 1500) {
      return null;
    }
    this.lastLaunchKey = key;
    this.lastLaunchAt = now;
    return ++this.launchSeq;
  }

  private async loadRom(rom: RomInfo, connected: boolean, seedInit?: SeedInitPayload): Promise<void> {
    const loadSeq = ++this.romLoadSeq;
    this.engine?.stop();
    this.engine = null;
    if (this.pendingCore) {
      try { this.pendingCore.destroy(); } catch {}
      this.pendingCore = null;
    }
    this.core?.destroy();
    this.core = null;
    closeAllGameAudioContexts();
    this.resetStageCanvas();

    this.currentRom = rom;
    this.setConsole(rom.consoleType);
    $('rom-name-label').textContent = rom.name.replace(/\.[^.]+$/, '');
    $('rom-size-label').textContent =
      rom.size > 1024 * 1024 ? `${(rom.size / 1048576).toFixed(1)} MB` : `${(rom.size / 1024).toFixed(1)} KB`;
    $('rom-hash-label').textContent = shortHash(rom.hash);

    const serverBase = this.resolveEffectiveServerUrl().replace(/\/+$/, '');
    const customRuffleUrl = serverBase ? `${serverBase}/ruffle/ruffle.js` : '';

    let nextCore: EmulatorCore | null = null;

    if (rom.consoleType === 'nes') {
      if (this.settings.nesCoreEngine === 'libretro') {
        const libCore = new LibretroWasmCore({
          system: 'nes',
          volume: this.effectiveVolume(),
          soloNativeLoop: !connected,
        });
        this.pendingCore = libCore;
        try {
          await libCore.init(this.canvas);
          if (loadSeq !== this.romLoadSeq) {
            libCore.destroy();
            if (this.pendingCore === libCore) this.pendingCore = null;
            return;
          }
          await libCore.loadRom(rom);
          if (loadSeq !== this.romLoadSeq) {
            libCore.destroy();
            if (this.pendingCore === libCore) this.pendingCore = null;
            return;
          }
          nextCore = libCore;
        } catch (err) {
          libCore.destroy();
          if (this.pendingCore === libCore) this.pendingCore = null;
          if (loadSeq !== this.romLoadSeq) return;
          console.warn('Libretro FCEUmm yüklenemedi, JSNES yedeğine geçiliyor:', err);
          const jsCore = new NesEmulatorCore({
            bufferSize: AUDIO_BUFFER_SIZES[this.settings.audioLatency],
            volume: this.effectiveVolume(),
          });
          this.pendingCore = jsCore;
          await jsCore.init(this.canvas);
          await jsCore.loadRom(rom);
          if (loadSeq !== this.romLoadSeq) {
            jsCore.destroy();
            if (this.pendingCore === jsCore) this.pendingCore = null;
            return;
          }
          nextCore = jsCore;
        }
      } else {
        const jsCore = new NesEmulatorCore({
          bufferSize: AUDIO_BUFFER_SIZES[this.settings.audioLatency],
          volume: this.effectiveVolume(),
        });
        this.pendingCore = jsCore;
        await jsCore.init(this.canvas);
        await jsCore.loadRom(rom);
        if (loadSeq !== this.romLoadSeq) {
          jsCore.destroy();
          if (this.pendingCore === jsCore) this.pendingCore = null;
          return;
        }
        nextCore = jsCore;
      }
    } else if (rom.consoleType === 'snes' || rom.consoleType === 'gba' || rom.consoleType === 'sega') {
      const libCore = new LibretroWasmCore({
        system: rom.consoleType,
        volume: this.effectiveVolume(),
        soloNativeLoop: !connected,
      });
      this.pendingCore = libCore;
      try {
        await libCore.init(this.canvas);
        if (loadSeq !== this.romLoadSeq) {
          libCore.destroy();
          if (this.pendingCore === libCore) this.pendingCore = null;
          return;
        }
        await libCore.loadRom(rom);
        if (loadSeq !== this.romLoadSeq) {
          libCore.destroy();
          if (this.pendingCore === libCore) this.pendingCore = null;
          return;
        }
        nextCore = libCore;
      } catch (err: any) {
        libCore.destroy();
        if (this.pendingCore === libCore) this.pendingCore = null;
        if (loadSeq !== this.romLoadSeq) return;
        this.setStatus(`${rom.consoleType.toUpperCase()} oyunu açılamadı: ${err?.message ?? err}`, 'err');
        return;
      }
    } else if (rom.consoleType === 'flash' || rom.consoleType === 'web') {
      const webCore = new WebGameCore({
        isFlash: rom.consoleType === 'flash',
        layout: this.settings.webKeyLayout,
        keyRemaps: this.settings.webKeyRemaps,
        isOnline: connected,
        isLocalMouseAuthority: !connected || this.role === this.mouseAuthority,
        customRuffleUrl,
        splitSampler: () => this.input.sampleSplitKeyboardMasks(),
        onAspect: (r) => {
          this.webAspect = r ?? 16 / 9;
          this.applyDisplay();
        },
        onExternalKey: (code, pressed, key, keyCode) => this.input.handleExternalKey(code, pressed, key, keyCode),
        onSendWebEvent: (ev) => {
          if (this.connected) {
            this.transport.sendControl({ type: 'WEB_EVENT', payload: ev });
          }
        },
      });
      this.pendingCore = webCore;
      if (seedInit) {
        webCore.initDeterministicSeed(seedInit.masterSeed, seedInit.baseTimestampMs);
      }
      await webCore.init(this.canvas);
      await webCore.loadRom(rom);
      if (loadSeq !== this.romLoadSeq) {
        webCore.destroy();
        if (this.pendingCore === webCore) this.pendingCore = null;
        return;
      }
      webCore.setPointerLockEnabled(this.settings.pointerLock);
      nextCore = webCore;
    } else {
      const ps1Core = new Ps1LibretroCore(this.effectiveVolume(), '', !connected);
      this.pendingCore = ps1Core;
      try {
        await ps1Core.init(this.canvas);
        if (loadSeq !== this.romLoadSeq) {
          ps1Core.destroy();
          if (this.pendingCore === ps1Core) this.pendingCore = null;
          return;
        }
        await ps1Core.loadRom(rom);
        if (loadSeq !== this.romLoadSeq) {
          ps1Core.destroy();
          if (this.pendingCore === ps1Core) this.pendingCore = null;
          return;
        }
        nextCore = ps1Core;
      } catch (err: any) {
        ps1Core.destroy();
        if (this.pendingCore === ps1Core) this.pendingCore = null;
        if (loadSeq !== this.romLoadSeq) return;
        this.setStatus(`PlayStation oyunu açılamadı: ${err?.message ?? err}`, 'err');
        return;
      }
    }

    if (!nextCore || loadSeq !== this.romLoadSeq) {
      nextCore?.destroy();
      if (this.pendingCore === nextCore) this.pendingCore = null;
      return;
    }
    this.pendingCore = null;
    this.core = nextCore;

    const isWebLike = rom.consoleType === 'flash' || rom.consoleType === 'web';
    this.input.webGameMode = isWebLike;

    const sampleFn = () => {
      if (isWebLike) {
        if (this.settings.webKeyLayout === 'split-shared') {
          const split = this.input.sampleSplitKeyboardMasks();
          return this.role === 'host' ? split.p1 : split.p2;
        }
        return this.input.sampleWebLocalMask();
      }
      return this.input.sampleLocalInput();
    };

    this.engine = new NetplayEngine({
      core: this.core,
      transport: this.transport,
      role: this.role,
      mode: this.core.supportsFastRollback ? this.settings.netcode : 'lockstep',
      frameDelay: this.settings.frameDelay,
      autoDelay: this.settings.autoDelay,
      mouseAuthority: this.mouseAuthority,
      sampleLocalInput: sampleFn,
      onStatsUpdate: (stats) => this.renderStats(stats),
    });
    this.engine.start(connected);
    this.screen.classList.remove('paused');
    this.updateWebMouseToolbar();
    this.updateStageStatusOverlay();
  }

  // =====================================================================
  // Bağlantı (Fake IP + Nanoid Oda Kodu)
  // =====================================================================

  private bindConnection(): void {
    $('role-host').addEventListener('click', () => this.setPanelMode('host'));
    $('role-guest').addEventListener('click', () => this.setPanelMode('guest'));
    $('role-lobby').addEventListener('click', () => this.setPanelMode('lobby'));
    $('btn-refresh-lobby').addEventListener('click', () => void this.fetchInAppLobby());

    const quickP2p = $<HTMLInputElement>('chk-direct-p2p-quick');
    quickP2p.checked = this.settings.bypassServerDirectP2P;
    quickP2p.addEventListener('change', () => {
      this.settings.bypassServerDirectP2P = quickP2p.checked;
      saveSettings(this.settings);
      this.syncSettingInputs();
      void this.applyNetworkMode(true);
    });

    const hostOffer = $<HTMLInputElement>('txt-host-offer');
    const guestInput = $<HTMLInputElement>('txt-guest-offer-input');

    $('btn-create-offer').addEventListener('click', () => void this.createOffer());
    $('btn-copy-offer').addEventListener('click', async () => {
      if (await copyText(hostOffer.value, hostOffer)) {
        this.setStatus(`Davet kodu (${hostOffer.value}) kopyalandı.`, 'ok');
      }
    });
    $('btn-copy-invite-link').addEventListener('click', async () => {
      if (!hostOffer.value) return;
      const base = (this.resolveEffectiveServerUrl() || 'https://mrtcade.online').replace(/\/+$/, '');
      const inviteUrl = `${base}/lobi?join=${encodeURIComponent(hostOffer.value)}`;
      if (await copyText(inviteUrl)) {
        this.setStatus(`Oda davet bağlantısı kopyalandı: ${inviteUrl}`, 'ok');
      }
    });

    $('btn-create-answer').addEventListener('click', () => void this.joinWithCode());
    guestInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        void this.joinWithCode();
      }
    });
  }

  private setPanelMode(tab: 'host' | 'guest' | 'lobby'): void {
    if (tab === 'host' || tab === 'guest') {
      this.setRole(tab);
    }
    $('role-host').classList.toggle('active', tab === 'host');
    $('role-guest').classList.toggle('active', tab === 'guest');
    $('role-lobby').classList.toggle('active', tab === 'lobby');
    $('panel-host').classList.toggle('hidden', tab !== 'host');
    $('panel-guest').classList.toggle('hidden', tab !== 'guest');
    $('panel-lobby').classList.toggle('hidden', tab !== 'lobby');

    if (this.inAppLobbyTimer !== null) {
      clearInterval(this.inAppLobbyTimer);
      this.inAppLobbyTimer = null;
    }
    if (tab === 'lobby') {
      void this.fetchInAppLobby();
      this.inAppLobbyTimer = window.setInterval(() => void this.fetchInAppLobby(), 6000);
    }
  }

  private setRole(role: PlayerRole): void {
    if (this.connected) return;
    this.roomSignaler.destroy();
    this.role = role;
    $('role-host').classList.toggle('active', role === 'host');
    $('role-guest').classList.toggle('active', role === 'guest');
    $('role-lobby').classList.remove('active');
    $('panel-host').classList.toggle('hidden', role !== 'host');
    $('panel-guest').classList.toggle('hidden', role !== 'guest');
    $('panel-lobby').classList.add('hidden');
    this.updateWebMouseToolbar();
  }

  private async createOffer(): Promise<void> {
    if (!this.currentRom) {
      this.setStatus('Önce bir oyun dosyası seç (.nes, .chd/.bin, .swf veya .html).', 'warn');
      return;
    }
    const btn = $<HTMLButtonElement>('btn-create-offer');
    btn.disabled = true;

    const serverUrl = this.resolveEffectiveServerUrl();
    this.roomSignaler.setServerUrl(serverUrl);
    if (serverUrl && !this.localFakeIp) {
      const info = await this.roomSignaler.acquireFakeIpSession(this.settings.nick);
      if (info) {
        this.localFakeIp = info.fakeIp;
        this.transport.configureNetwork({
          iceServers: info.iceServers,
          privacyMode: this.settings.privacyMode,
          fakeIp: info.fakeIp,
        });
        const pill = $('fakeip-pill');
        pill.textContent = `SANAL IP: ${info.fakeIp}`;
        pill.classList.remove('hidden');
      }
    }

    const roomCode = createNanoidRoomCode();
    const box = $<HTMLInputElement>('txt-host-offer');
    box.value = roomCode;
    $<HTMLButtonElement>('btn-copy-offer').disabled = false;
    $<HTMLButtonElement>('btn-copy-invite-link').disabled = false;
    await copyText(roomCode, box);

    this.setConnLed('wait', `oda: ${roomCode}`);
    this.setStatus(
      `Davet kodu (${roomCode}) kopyalandı${this.localFakeIp ? ` · Sanal IP: ${this.localFakeIp}` : ''}! Arkadaşına gönder.`,
      'ok'
    );

    try {
      const offerPayload = await this.transport.createHostOfferPayload({
        consoleType: this.consoleType,
        netcodeMode: this.consoleType === 'nes' ? this.settings.netcode : 'lockstep',
        romName: this.currentRom.name,
        romHash: this.currentRom.hash,
        frameDelay: this.settings.frameDelay,
      });

      btn.disabled = false;

      const hostPassword = $<HTMLInputElement>('txt-host-password').value.trim();
      const answerPayload = await this.roomSignaler.hostRoom(
        roomCode,
        offerPayload,
        (msg) => this.setStatus(msg),
        {
          nick: this.settings.nick,
          romName: this.currentRom.name,
          consoleType: this.currentRom.consoleType,
          isPublic: this.settings.publicRoom,
          password: hostPassword,
        }
      );

      this.peerFakeIp = answerPayload.fakeIp ?? '';
      this.setStatus('Arkadaşın odaya katıldı, güvenli tünel kuruluyor…', 'ok');
      await this.transport.acceptGuestAnswer(answerPayload);
    } catch (err: any) {
      this.setStatus(`Oda hatası: ${err?.message ?? err}`, 'err');
      this.setConnLed('', 'çevrimdışı');
      btn.disabled = false;
    }
  }

  private async joinWithCode(): Promise<void> {
    const raw = $<HTMLInputElement>('txt-guest-offer-input').value.trim();
    if (!raw) {
      this.setStatus('Arkadaşından gelen 8 haneli davet kodunu gir.', 'warn');
      return;
    }

    const btn = $<HTMLButtonElement>('btn-create-answer');
    btn.disabled = true;
    this.setConnLed('wait', 'aranıyor');
    this.setStatus(`"${raw}" odasına bağlanılıyor…`);

    const serverUrl = this.resolveEffectiveServerUrl();
    this.roomSignaler.setServerUrl(serverUrl);
    if (serverUrl && !this.localFakeIp) {
      const info = await this.roomSignaler.acquireFakeIpSession(this.settings.nick);
      if (info) {
        this.localFakeIp = info.fakeIp;
        this.transport.configureNetwork({
          iceServers: info.iceServers,
          privacyMode: this.settings.privacyMode,
          fakeIp: info.fakeIp,
        });
        const pill = $('fakeip-pill');
        pill.textContent = `SANAL IP: ${info.fakeIp}`;
        pill.classList.remove('hidden');
      }
    }

    try {
      if (raw.includes(':')) {
        const offer = await decodeInviteCode(raw);
        this.peerFakeIp = offer.fakeIp ?? '';
        this.settings.netcode = offer.netcodeMode;
        this.settings.frameDelay = offer.frameDelay;
        saveSettings(this.settings);
        this.syncSettingInputs();
        await this.transport.acceptHostOfferAndCreateAnswerPayload(offer, this.currentRom?.hash ?? 'NONE');
      } else {
        const guestPassword = $<HTMLInputElement>('txt-guest-password').value.trim();
        await this.roomSignaler.joinRoom(
          raw,
          async (offerPayload) => {
            this.peerFakeIp = offerPayload.fakeIp ?? '';
            this.settings.netcode = offerPayload.netcodeMode;
            this.settings.frameDelay = offerPayload.frameDelay;
            saveSettings(this.settings);
            this.syncSettingInputs();

            return await this.transport.acceptHostOfferAndCreateAnswerPayload(
              offerPayload,
              this.currentRom?.hash ?? 'NONE'
            );
          },
          (msg) => this.setStatus(msg),
          this.settings.nick,
          guestPassword
        );
      }
    } catch (err: any) {
      this.setStatus(`${err?.message ?? err}`, 'err');
      this.setConnLed('', 'çevrimdışı');
    } finally {
      btn.disabled = false;
    }
  }

  private async onPeerConnected(): Promise<void> {
    this.connected = true;
    this.mouseAuthority = 'host';
    this.setConnLed('on', this.peerFakeIp ? `bağlı · ${this.peerFakeIp}` : 'bağlı');
    $<HTMLButtonElement>('btn-resync').disabled = false;
    this.engine?.setPaused(true);
    this.updateWebMouseToolbar();

    this.transport.sendControl({
      type: 'HELLO',
      payload: {
        nick: this.settings.nick,
        fakeIp: this.localFakeIp,
        romHash: this.currentRom?.hash ?? '',
        romName: this.currentRom?.name ?? '',
        romSize: this.currentRom?.size ?? 0,
      },
    });

    this.setStatus(`Bağlandı! SHA-256 doğrulama ve 0. Kare eşitlemesi başlıyor…`, 'ok');
  }

  private onPeerDisconnected(reason: string): void {
    this.roomSignaler.destroy();
    if (!this.connected) {
      this.setConnLed('err', 'bağlanamadı');
      this.setStatus(`${reason}. Yeni bir davet kodu oluşturup tekrar deneyin.`, 'err');
      return;
    }
    this.connected = false;
    this.peerRomHash = '';
    this.peerFakeIp = '';
    this.stopRemotePlay(false);
    this.engine?.setConnected(false);
    this.engine?.setPaused(false);
    if (this.core instanceof WebGameCore) {
      this.core.setOnline(false);
      this.core.setRemotePlayHostMode(false);
      this.core.setMouseAuthority(true);
    }
    this.setConnLed('err', 'bağlantı koptu');
    $<HTMLButtonElement>('btn-resync').disabled = true;
    this.updateWebMouseToolbar();
    this.setStatus('Bağlantı koptu. Oyun tek kişilik devam ediyor.', 'err');
  }

  private async onControl(msg: ControlMessage): Promise<void> {
    switch (msg.type) {
      case 'HELLO': {
        const nick = String(msg.payload?.nick ?? '').slice(0, 20);
        const fip = String(msg.payload?.fakeIp ?? '');
        this.peerRomHash = String(msg.payload?.romHash ?? '');
        if (fip) this.peerFakeIp = fip;
        if (nick) {
          this.setConnLed('on', fip ? `${nick} · ${fip}` : `bağlı · ${nick}`);
        }
        if (this.role === 'host' && this.currentRom) {
          if (this.shouldUseRemotePlay(this.currentRom.consoleType)) {
            if (this.currentRom.archiveSource) {
              this.pushArchiveLinkToPeer(this.currentRom, true);
            }
            await this.startRemotePlayAsHost(this.currentRom);
          } else if (this.currentRom.archiveSource) {
            this.pushArchiveLinkToPeer(this.currentRom, false);
          } else {
            await this.initiateRomCheckWithPeer(this.currentRom);
          }
        }
        break;
      }

      case 'ROM_ARCHIVE_PUSH': {
        const p = msg.payload ?? {};
        const validKinds = ['flash-ia', 'nes-hh', 'gba-hh', 'ps1-ia', 'custom-server'] as const;
        const kind = (validKinds.includes(p.kind) ? p.kind : p.consoleType === 'nes' ? 'nes-hh' : 'flash-ia') as
          | 'flash-ia'
          | 'nes-hh'
          | 'gba-hh'
          | 'ps1-ia'
          | 'custom-server';
        const targetHash = String(p.sha256 ?? '');
        const id = String(p.id ?? '');
        const fileName = String(p.fileName ?? '');
        const title = String(p.title ?? p.name ?? id);
        const size = Number(p.size ?? 0);
        const downloadUrl = String(p.downloadUrl ?? '');
        const consoleType: ConsoleType = (['nes', 'snes', 'gba', 'sega', 'ps1', 'flash', 'web'].includes(p.consoleType)
          ? p.consoleType
          : kind === 'nes-hh'
            ? 'nes'
            : kind === 'gba-hh'
              ? 'gba'
              : kind === 'ps1-ia'
                ? 'ps1'
                : 'flash') as ConsoleType;
        const romName = String(p.name ?? fileName ?? `${title}.rom`);
        const backgroundCacheOnly = Boolean(p.backgroundCacheOnly);

        if (!id || !fileName) break;
        this.peerRomHash = targetHash;
        if (!backgroundCacheOnly) {
          this.engine?.setPaused(true);
        }

        if (this.currentRom && targetHash && this.currentRom.hash === targetHash) {
          if (!backgroundCacheOnly) {
            this.transport.sendControl({ type: 'ROM_HAVE', payload: { sha256: targetHash } });
          }
          break;
        }
        if (targetHash) {
          const cached = await romCache.get(targetHash);
          if (cached) {
            if (!backgroundCacheOnly) {
              this.setView('play');
              await this.loadRom(cached, true);
              this.engine?.setPaused(true);
              this.transport.sendControl({ type: 'ROM_HAVE', payload: { sha256: targetHash } });
              this.setStatus(`"${cached.name}" önbellekten yüklendi, eşitleme bekleniyor…`, 'ok');
            }
            break;
          }
        }

        try {
          if (!backgroundCacheOnly) {
            this.setStatus(`"${title}" doğrudan arşiv bağlantısından indiriliyor…`, 'info');
          }
          this.onRomTransferProgress('recv', romName, 1);
          let bytes: Uint8Array;
          if (kind === 'nes-hh' || kind === 'gba-hh') {
            if (!isAllowedNesArchiveUrl(downloadUrl)) {
              throw new Error('Geçersiz Homebrew Hub URL');
            }
            bytes = await downloadNesRom(downloadUrl, (pct) => {
              this.onRomTransferProgress('recv', romName, pct);
            });
          } else if (kind === 'ps1-ia') {
            bytes = await downloadPs1Disc(id, fileName, size, (pct) => {
              this.onRomTransferProgress('recv', romName, pct);
            });
          } else if (kind === 'custom-server') {
            if (!downloadUrl) throw new Error('Özel kütüphane indirme URL eksik');
            bytes = await downloadCustomGameRom(downloadUrl, (pct) => {
              this.onRomTransferProgress('recv', romName, pct);
            });
          } else {
            bytes = await downloadFlashSwf(id, fileName, size, (pct) => {
              this.onRomTransferProgress('recv', romName, pct);
            });
          }
          this.onRomTransferProgress('recv', romName, 100);
          const sha256 = await computeSha256Hex(bytes);
          const rom: RomInfo = {
            name: romName,
            size: bytes.byteLength,
            hash: sha256,
            consoleType,
            data: bytes,
            archiveSource: {
              kind,
              id,
              fileName,
              size: bytes.byteLength,
              title,
              downloadUrl: downloadUrl || undefined,
            },
          };
          void romCache.put(rom);

          if (!backgroundCacheOnly) {
            this.setView('play');
            await this.loadRom(rom, true);
            this.engine?.setPaused(true);
            this.transport.sendControl({ type: 'ROM_HAVE', payload: { sha256: targetHash || sha256 } });
            this.setStatus(`"${title}" arşivden indirildi ve önbelleklendi, başlatılıyor…`, 'ok');
          } else {
            this.setStatus(`"${title}" arka planda önbelleğine indirildi · Sıfır-Desync Yayın aktif!`, 'ok');
          }
        } catch {
          this.onRomTransferProgress('recv', romName, 100);
          if (!backgroundCacheOnly && targetHash) {
            // Fallback seamlessly to P2P push if Guest couldn't reach the archive directly
            this.setStatus(`Arşiv indirilemedi, arkadaştan P2P ile isteniyor…`, 'warn');
            this.transport.sendControl({ type: 'ROM_NEED', payload: { sha256: targetHash } });
          }
        }
        break;
      }

      case 'REMOTE_PLAY_START': {
        if (this.role === 'guest' && msg.payload) {
          this.enterRemotePlayAsGuest(msg.payload);
        }
        break;
      }

      case 'REMOTE_PLAY_STOP': {
        if (this.role === 'guest') {
          this.stopRemotePlay(false);
        }
        break;
      }

      case 'REMOTE_KEY_EVENT': {
        const p = msg.payload ?? {};
        if (this.core instanceof WebGameCore && typeof p.code === 'string') {
          this.core.injectRawKey(p.code, Boolean(p.pressed), p.key, Number(p.keyCode || 0));
        }
        break;
      }

      case 'ROM_CHECK': {
        const { sha256, name, size } = msg.payload ?? {};
        const targetHash = String(sha256 ?? '');
        this.peerRomHash = targetHash;
        this.engine?.setPaused(true);

        if (this.currentRom && this.currentRom.hash === targetHash) {
          this.transport.sendControl({ type: 'ROM_HAVE', payload: { sha256: targetHash } });
          this.setStatus(`"${name}" SHA-256 eşleşti, 0. Kare eşitlemesi bekleniyor…`, 'ok');
          return;
        }

        // Check local IndexedDB cache!
        const cached = await romCache.get(targetHash);
        if (cached) {
          await this.loadRom(cached, true);
          this.engine?.setPaused(true);
          this.transport.sendControl({ type: 'ROM_HAVE', payload: { sha256: targetHash } });
          this.setStatus(`"${cached.name}" yerel önbellekten yüklendi (transfer gerekmedi)!`, 'ok');
          return;
        }

        const mb = ((Number(size) || 0) / 1048576).toFixed(1);
        this.setStatus(`"${name}" (${mb} MB) P2P üzerinden isteniyor…`);
        this.transport.sendControl({ type: 'ROM_NEED', payload: { sha256: targetHash } });
        break;
      }

      case 'ROM_HAVE': {
        const readyHash = String(msg.payload?.sha256 ?? '');
        this.peerRomHash = readyHash;
        if (this.role === 'host' && this.currentRom && this.currentRom.hash === readyHash) {
          await this.runZeroDesyncHandshakeAsHost();
        }
        break;
      }

      case 'ROM_NEED': {
        const wantedHash = String(msg.payload?.sha256 ?? '');
        if (this.role === 'host' && this.currentRom && this.currentRom.hash === wantedHash) {
          if (this.currentRom.size <= MAX_AUTO_PUSH_ROM_BYTES) {
            this.setStatus(`"${this.currentRom.name}" P2P ile arkadaşına gönderiliyor…`, 'info');
            await this.transport.sendRomFile(this.currentRom);
          } else {
            // Even large files (>25MB) can be pushed automatically if user agrees, or streamed directly
            const mb = (this.currentRom.size / 1048576).toFixed(1);
            this.setStatus(`Büyük dosya (${mb} MB) P2P ile aktarılıyor — iptal için arkadaşın aynı dosyayı seçebilir…`, 'warn');
            await this.transport.sendRomFile(this.currentRom);
          }
        }
        break;
      }

      case 'INIT_SEED': {
        const p = msg.payload ?? {};
        const seedPayload: SeedInitPayload = {
          masterSeed: Number(p.masterSeed) >>> 0,
          baseTimestampMs: Number(p.baseTimestampMs) || 1700000000000,
          targetFps: Number(p.targetFps) || 60,
          mouseAuthority: p.mouseAuthority === 'guest' ? 'guest' : 'host',
        };
        this.mouseAuthority = seedPayload.mouseAuthority;
        this.pendingSeed = seedPayload;
        if (this.currentRom) {
          await this.loadRom(this.currentRom, true, seedPayload);
          this.engine?.setPaused(true);
          this.transport.sendControl({ type: 'INIT_READY', payload: { hash: this.currentRom.hash } });
          this.setStatus(`Seed eşitlendi, başlatılıyor…`, 'ok');
        }
        break;
      }

      case 'INIT_READY': {
        if (this.role === 'host') {
          await this.startSynchronizedFromZero();
        }
        break;
      }

      case 'START_SYNCED': {
        this.engine?.setPaused(false);
        this.screen.classList.remove('paused');
        this.setStatus(`"${this.currentRom?.name ?? 'Oyun'}" Kare #0'dan senkronize başlatıldı!`, 'ok');
        break;
      }

      case 'SET_MOUSE_AUTHORITY': {
        const next: MouseAuthority = msg.payload?.authority === 'guest' ? 'guest' : 'host';
        this.mouseAuthority = next;
        this.engine?.setMouseAuthority(next);
        this.core?.setMouseAuthority?.(this.role === next);
        this.updateWebMouseToolbar();
        this.setStatus(
          next === 'host'
            ? 'Fare ve arayüz yetkisi: 1P (Host).'
            : 'Fare ve arayüz yetkisi: 2P (Guest).',
          'info'
        );
        break;
      }

      case 'SET_FRAME_DELAY': {
        this.settings.frameDelay = Number(msg.payload?.delay ?? 2);
        saveSettings(this.settings);
        this.engine?.setFrameDelay(this.settings.frameDelay);
        this.syncSettingInputs();
        break;
      }

      case 'CHANGE_NETCODE': {
        if (msg.payload?.mode) {
          this.settings.netcode = msg.payload.mode;
          saveSettings(this.settings);
          this.engine?.setNetcodeMode(this.settings.netcode);
          this.syncSettingInputs();
        }
        break;
      }

      case 'PAUSE_TOGGLE': {
        this.setPaused(Boolean(msg.payload?.paused), false);
        break;
      }

      case 'REQUEST_RESYNC': {
        if (this.role === 'host') void this.resync();
        break;
      }

      case 'WEB_EVENT': {
        if (this.core instanceof WebGameCore && msg.payload) {
          this.core.applyRemoteWebEvent(msg.payload);
        }
        break;
      }

      case 'SWAP_PLAYERS': {
        const swapped = Boolean(msg.payload?.swapped);
        this.engine?.setPlayersSwapped(swapped);
        this.updateWebMouseToolbar();
        this.setStatus(
          swapped ? '1P ↔ 2P kollar değiştirildi!' : '1P ↔ 2P normal düzene döndü.',
          'info'
        );
        if (this.settings.rumble) this.input.triggerRumble(90, 0.3, 0.5);
        break;
      }

      case 'CHAT': {
        const nick = String(msg.payload?.nick || 'Arkadaş').slice(0, 24);
        const text = String(msg.payload?.text || '').slice(0, 160);
        const pp = typeof msg.payload?.pp === 'string' && msg.payload.pp.length < 28000 ? msg.payload.pp : '';
        if (text) this.appendChatMessage(nick, text, pp);
        break;
      }
    }
  }

  private async resync(): Promise<void> {
    if (!this.core || !this.engine || !this.connected) return;
    if (this.role === 'guest') {
      this.transport.sendControl({ type: 'REQUEST_RESYNC' });
      this.setStatus('Oda sahibinden oyun durumu istendi…');
      return;
    }
    const frame = this.engine.getCurrentFrame();
    const state = await this.core.saveStateAsync();
    if (state.byteLength === 0) {
      await this.runZeroDesyncHandshakeAsHost();
      return;
    }
    await this.transport.sendSaveState(frame, state, false);
    await this.engine.applySynchronizedState(frame, state);
    this.setStatus(`Oyun durumu eşitlendi (${(state.byteLength / 1024).toFixed(0)} KB).`, 'ok');
  }

  private async onStateReceived(frame: number, bytes: Uint8Array, isInitialZeroSync: boolean): Promise<void> {
    await this.engine?.applySynchronizedState(frame, bytes);
    if (isInitialZeroSync) {
      this.engine?.setPaused(true);
      this.transport.sendControl({ type: 'INIT_READY', payload: { hash: this.currentRom?.hash ?? '' } });
      this.setStatus('0. Kare bellek durumu eşitlendi, başlatılıyor…', 'ok');
    } else {
      this.setStatus('Oyun durumu oda sahibiyle eşitlendi.', 'ok');
    }
  }

  // =====================================================================
  // Ekran, Mouse Capture, Fare Yetkisi & Temalar
  // =====================================================================

  private updateWebMouseToolbar(): void {
    const isWebLike = this.consoleType === 'flash' || this.consoleType === 'web';
    const isRetroCore = !isWebLike;
    const authBtn = $<HTMLButtonElement>('btn-mouse-auth');
    const lockBtn = $<HTMLButtonElement>('btn-pointer-lock');
    const swapBtn = $<HTMLButtonElement>('btn-swap-players');
    const saveBtn = $<HTMLButtonElement>('btn-save-slots');
    const chatBtn = $<HTMLButtonElement>('btn-chat-toggle');

    authBtn.classList.toggle('hidden', !isWebLike || !this.connected);
    lockBtn.classList.toggle('hidden', !isWebLike);
    swapBtn.classList.toggle('hidden', !isRetroCore || !this.connected);
    saveBtn.classList.toggle('hidden', !isRetroCore || !this.currentRom);
    chatBtn.classList.toggle('hidden', !this.connected);
    $('chat-overlay').classList.toggle('hidden', !this.connected);

    const swapped = this.engine?.isPlayersSwapped() ?? false;
    swapBtn.textContent = swapped ? '2P ↔ 1P' : '1P ↔ 2P';
    swapBtn.classList.toggle('active', swapped);
    swapBtn.disabled = this.role !== 'host';

    const lang = this.settings.lang;
    const iHaveAuth = !this.connected || this.role === this.mouseAuthority;
    authBtn.textContent = this.mouseAuthority === 'host' ? tr(lang, 'mouseAuth1p') : tr(lang, 'mouseAuth2p');
    authBtn.classList.toggle('active', iHaveAuth);
    authBtn.disabled = this.role !== 'host'; // Host manages authority handoff cleanly
    if (this.core instanceof WebGameCore) {
      this.core.setGhostCursorLabel(
        this.mouseAuthority === 'host' ? '1P FARE (HOST)' : '2P FARE (GUEST)'
      );
    }

    lockBtn.textContent = this.settings.pointerLock ? tr(lang, 'captureOn') : tr(lang, 'captureOff');
    lockBtn.classList.toggle('active', this.settings.pointerLock);
  }

  private bindScreen(): void {
    $('btn-mouse-auth').addEventListener('click', () => {
      if (!this.connected || this.role !== 'host') return;
      const next: MouseAuthority = this.mouseAuthority === 'host' ? 'guest' : 'host';
      this.mouseAuthority = next;
      this.engine?.setMouseAuthority(next);
      this.core?.setMouseAuthority?.(this.role === next);
      this.transport.sendControl({ type: 'SET_MOUSE_AUTHORITY', payload: { authority: next } });
      this.updateWebMouseToolbar();
      this.setStatus(
        next === 'host' ? 'Fare yetkisi sende (1P Host).' : 'Fare yetkisi arkadaşına (2P Guest) devredildi.',
        'ok'
      );
    });

    $('btn-pointer-lock').addEventListener('click', () => {
      this.settings.pointerLock = !this.settings.pointerLock;
      saveSettings(this.settings);
      this.core?.setPointerLockEnabled?.(this.settings.pointerLock);
      this.updateWebMouseToolbar();
      this.setStatus(
        this.settings.pointerLock
          ? 'Mouse Capture açık: Oyun ekranına tıklayınca imleç kilitlenir (ESC ile çık).'
          : 'Mouse Capture kapatıldı.'
      );
    });

    const triggerReset = async () => {
      if (!this.currentRom) return;
      if (this.connected && this.role === 'host') {
        if (this.shouldUseRemotePlay(this.currentRom.consoleType)) {
          await this.loadRom(this.currentRom, true);
          await this.startRemotePlayAsHost(this.currentRom);
          return;
        }
        await this.runZeroDesyncHandshakeAsHost();
        return;
      }
      await this.loadRom(this.currentRom, false, this.pendingSeed ?? undefined);
    };

    const toggleFullscreen = () => {
      if (document.fullscreenElement) void document.exitFullscreen();
      else void this.screen.requestFullscreen();
    };

    $('btn-swap-players').addEventListener('click', () => {
      if (!this.connected || this.role !== 'host' || !this.engine) return;
      const next = !this.engine.isPlayersSwapped();
      this.engine.setPlayersSwapped(next);
      this.transport.sendControl({ type: 'SWAP_PLAYERS', payload: { swapped: next } });
      this.updateWebMouseToolbar();
      if (this.settings.rumble) this.input.triggerRumble(90, 0.35, 0.55);
      this.setStatus(next ? '1P ↔ 2P kollar değiştirildi!' : '1P ↔ 2P normal düzene döndü.', 'ok');
    });

    $('btn-stop-spectate').addEventListener('click', () => this.stopSpectating());
    $('btn-rumble-test').addEventListener('click', () => {
      const ok = this.input.triggerRumble(200, 0.5, 0.75);
      this.setStatus(
        ok ? 'Kol titreşim testi gönderildi!' : 'Titreşim destekleyen bağlı kol bulunamadı.',
        ok ? 'ok' : 'warn'
      );
    });

    $('btn-reset').addEventListener('click', () => void triggerReset());
    $('btn-fullscreen').addEventListener('click', toggleFullscreen);
    this.screen.addEventListener('dblclick', () => {
      if (!document.fullscreenElement) void this.screen.requestFullscreen();
    });

    window.addEventListener('keydown', (e) => {
      if (this.dialog.open || this.flashLibDialog.open || this.onboardingDialog.open || this.saveSlotsDialog.open || this.listeningSlot) return;
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      const hk = this.settings.hotkeys;
      if (hk.reset && e.code === hk.reset) {
        e.preventDefault();
        void triggerReset();
      } else if (hk.fullscreen && e.code === hk.fullscreen) {
        e.preventDefault();
        toggleFullscreen();
      } else if (hk.capture && e.code === hk.capture) {
        e.preventDefault();
        $('btn-pointer-lock').click();
      } else if (hk.mouseAuth && e.code === hk.mouseAuth) {
        e.preventDefault();
        $('btn-mouse-auth').click();
      } else if (hk.quickSave && e.code === hk.quickSave && this.currentRom && !this.input.webGameMode) {
        e.preventDefault();
        void this.saveToSlot(1);
      } else if (hk.quickLoad && e.code === hk.quickLoad && this.currentRom && !this.input.webGameMode) {
        e.preventDefault();
        void this.loadFromSlot(1);
      } else if (hk.screenshot && e.code === hk.screenshot) {
        e.preventDefault();
        this.takeScreenshot();
      } else if (hk.chat && e.code === hk.chat && this.connected && !this.input.isKeyBound(hk.chat)) {
        e.preventDefault();
        this.toggleChatInput(true);
      }
    });

    const unlock = () => this.core?.resumeAudio?.();
    window.addEventListener('pointerdown', unlock);
    window.addEventListener('keydown', unlock);
  }

  // =====================================================================
  // Oyun Arşivi (Flash Internet Archive & NES Homebrew Hub)
  // =====================================================================

  private bindFlashLibrary(): void {
    $('btn-open-flash-lib-side').addEventListener('click', () => this.openArchiveLibrary('flash'));
    $('btn-open-nes-lib-side').addEventListener('click', () => this.openArchiveLibrary('nes'));
    $('btn-open-gba-lib-side').addEventListener('click', () => this.openArchiveLibrary('gba'));
    $('btn-open-ps1-lib-side').addEventListener('click', () => this.openArchiveLibrary('ps1'));
    $('btn-open-custom-lib-side').addEventListener('click', () => this.openArchiveLibrary('custom'));
    $('btn-close-flib').addEventListener('click', () => this.flashLibDialog.close());

    document.querySelectorAll<HTMLButtonElement>('[data-arch-src]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const src = btn.dataset.archSrc as 'custom' | 'nes' | 'gba' | 'ps1' | 'flash';
        if (src) this.openArchiveLibrary(src);
      });
    });

    this.flashLibDialog.addEventListener('click', (e) => {
      if (e.target === this.flashLibDialog) this.flashLibDialog.close();
    });

    const form = $<HTMLFormElement>('flib-search-form');
    const searchInput = $<HTMLInputElement>('flib-search-input');
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      this.flibQuery = searchInput.value.trim();
      this.flibPage = 1;
      if (this.flibQuery) {
        this.flibCategory = '';
      } else if (!this.flibCategory) {
        this.flibCategory = this.flibMode === 'flash' ? 'popular-2p' : this.flibMode === 'ps1' ? 'homebrew' : 'all';
      }
      this.renderFlashCategories();
      void this.fetchFlashLibrary(false);
    });

    $('btn-flib-more').addEventListener('click', () => {
      if (this.flibBusy) return;
      this.flibPage++;
      void this.fetchFlashLibrary(true);
    });

    this.renderFlashCategories();
  }

  private openArchiveLibrary(mode: 'custom' | 'nes' | 'gba' | 'ps1' | 'flash'): void {
    const modeChanged = this.flibMode !== mode;
    this.flibMode = mode;

    document.querySelectorAll<HTMLButtonElement>('[data-arch-src]').forEach((b) => {
      b.classList.toggle('active', b.dataset.archSrc === mode);
    });

    const heading = $('flib-heading');
    const countEl = $('flib-count');
    const iconEl = $('flib-icon');
    const searchInput = $<HTMLInputElement>('flib-search-input');
    const lang = this.settings.lang;
    if (mode === 'custom') {
      heading.textContent = 'mrtcade Özel Oyun Kütüphanesi';
      countEl.textContent = 'NES · SNES · GBA · SEGA · PS1 · Flash · Sunucu Kataloğu';
      iconEl.innerHTML = '<path d="M12 2L2 7l10 5 10-5-10-5z"/><path d="M2 17l10 5 10-5"/>';
      searchInput.placeholder = 'Özel kütüphanede ara…';
    } else if (mode === 'nes') {
      heading.textContent = tr(lang, 'archNesTitle');
      countEl.textContent = tr(lang, 'archNesSub');
      iconEl.innerHTML = '<rect x="3" y="6" width="18" height="12" rx="2"/><path d="M7 12h4M9 10v4"/><circle cx="15.5" cy="11" r="1"/><circle cx="17.5" cy="13" r="1"/>';
      searchInput.placeholder = tr(lang, 'archNesPh');
    } else if (mode === 'gba') {
      heading.textContent = 'GBA / GBC Açık Arşivi';
      countEl.textContent = 'Homebrew Hub · Açık Kaynak GBA & GBC Oyunları';
      iconEl.innerHTML = '<rect x="2.5" y="7" width="19" height="10" rx="3"/><path d="M7 12h3M8.5 10.5v3"/>';
      searchInput.placeholder = 'GBA oyunu ara (örn: celeste, puzzle, rpg)…';
    } else if (mode === 'ps1') {
      heading.textContent = 'PlayStation 1 Açık Arşivi';
      countEl.textContent = 'Internet Archive · PS1 Homebrew, Net Yaroze & Demolar';
      iconEl.innerHTML = '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="3"/>';
      searchInput.placeholder = 'PS1 homebrew veya demo ara…';
    } else {
      heading.textContent = tr(lang, 'archFlashTitle');
      countEl.textContent = tr(lang, 'archFlashSub');
      iconEl.innerHTML = '<path d="M13 2L4 14h7l-1 8 9-12h-7l1-8z"/>';
      searchInput.placeholder = tr(lang, 'archFlashPh');
    }

    if (modeChanged) {
      this.flibQuery = '';
      searchInput.value = '';
      this.flibPage = 1;
      this.flibCategory = mode === 'flash' ? 'popular-2p' : mode === 'ps1' ? 'homebrew' : 'all';
      this.renderFlashCategories();
    }

    if (!this.flashLibDialog.open) {
      this.flashLibDialog.showModal();
    }

    if (modeChanged || !this.flibLoadedModes[mode] || this.flibCategory === 'cached' || mode === 'custom') {
      this.flibLoadedModes[mode] = true;
      void this.fetchFlashLibrary(false);
    }
  }

  private renderFlashCategories(): void {
    const bar = $('flib-cats');
    bar.innerHTML = '';
    const customCats = [
      { id: 'all', label: 'Tümü' },
      { id: 'nes', label: 'NES' },
      { id: 'snes', label: 'SNES' },
      { id: 'gba', label: 'GBA' },
      { id: 'sega', label: 'SEGA' },
      { id: 'ps1', label: 'PS1' },
      { id: 'flash', label: 'Flash' },
    ];
    const cats =
      this.flibMode === 'custom'
        ? customCats
        : this.flibMode === 'nes' || this.flibMode === 'gba'
          ? NES_CATEGORIES
          : this.flibMode === 'ps1'
            ? PS1_CATEGORIES
            : FLASH_CATEGORIES;
    for (const cat of cats) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'flib-cat' + (this.flibCategory === cat.id ? ' active' : '');
      btn.textContent = cat.label;
      btn.addEventListener('click', () => {
        this.flibCategory = cat.id;
        this.flibQuery = '';
        this.flibPage = 1;
        $<HTMLInputElement>('flib-search-input').value = '';
        this.renderFlashCategories();
        void this.fetchFlashLibrary(false);
      });
      bar.appendChild(btn);
    }
  }

  private renderFlashSkeletons(): void {
    const grid = $('flib-grid');
    grid.innerHTML = Array.from({ length: 8 })
      .map(() => '<div class="fcard-skel"></div>')
      .join('');
  }

  private async fetchFlashLibrary(append: boolean): Promise<void> {
    if (this.flibBusy) return;
    this.flibBusy = true;

    const mode = this.flibMode;
    const statusEl = $('flib-status');
    const countEl = $('flib-count');
    const moreBtn = $<HTMLButtonElement>('btn-flib-more');

    if (!append) {
      this.flibItems = [];
      this.flibNesItems = [];
      this.flibPs1Items = [];
      this.renderFlashSkeletons();
      moreBtn.classList.add('hidden');
    } else {
      moreBtn.disabled = true;
      moreBtn.textContent = 'Yükleniyor…';
    }

    try {
      if (mode === 'custom') {
        const list = await fetchCustomServerGames(this.resolveEffectiveServerUrl(), this.flibCategory);
        this.customServerGames = list;
        const q = this.flibQuery.toLowerCase();
        const filtered = q
          ? list.filter((g) => `${g.title} ${g.consoleType} ${g.description} ${g.tags.join(' ')}`.toLowerCase().includes(q))
          : list;
        countEl.textContent = `${filtered.length} özel oyun · mrtcade Sunucu Kütüphanesi`;
        statusEl.textContent =
          filtered.length > 0
            ? 'Admin panelinden eklenen tüm konsol oyunları tek tıkla indirilir ve arkadaşınla eşitlenir.'
            : 'Henüz bu konsolda özel oyun eklenmemiş. Admin Paneli → 09 · Oyun Kütüphanesi üzerinden ekleyebilirsin.';
        this.renderCustomArchiveCards(filtered);
        moreBtn.classList.add('hidden');
        return;
      }

      if (mode === 'nes' || mode === 'gba') {
        const targetCon: 'nes' | 'gba' = mode;
        const labelUpper = targetCon.toUpperCase();
        if (this.flibCategory === 'cached') {
          const cachedList = await romCache.listMeta(targetCon);
          this.flibNesItems = cachedList.map((c) => ({
            id: c.hash,
            title: c.name.replace(/\.(nes|gba|gb|gbc)$/i, '').replace(/[_-]+/g, ' '),
            developer: `${(c.size / 1024).toFixed(0)} KB · Yerel Önbellek`,
            year: '',
            tags: [],
            fileName: c.name,
            downloadUrl: '',
            thumbUrl: c.coverUrl || '',
            license: '',
            cachedHash: c.hash,
            cachedSize: c.size,
          }));
          countEl.textContent = `${this.flibNesItems.length} önbelleklenmiş ${labelUpper} oyunu`;
          statusEl.textContent =
            this.flibNesItems.length > 0
              ? `Önbellekteki ${labelUpper} oyunları indirme olmadan anında açılır.`
              : `Henüz önbellekte ${labelUpper} oyunu yok.`;
          this.renderNesCards();
          moreBtn.classList.add('hidden');
          return;
        }

        const activeCat = NES_CATEGORIES.find((c) => c.id === this.flibCategory);
        statusEl.textContent = this.flibQuery
          ? `"${this.flibQuery}" ${labelUpper} arşivinde aranıyor…`
          : `${activeCat?.label ?? `${labelUpper} Arşivi`} yükleniyor…`;

        const fetcher = targetCon === 'gba' ? searchGbaArchive : searchNesArchive;
        const { items, pageCurrent, pageTotal, totalCount } = await fetcher({
          query: this.flibQuery,
          tag: activeCat?.tag ?? '',
          page: this.flibPage,
          results: 24,
          serverBaseUrl: this.resolveEffectiveServerUrl(),
        });

        this.flibNesPageTotal = pageTotal;
        this.flibNesItems = append ? [...this.flibNesItems, ...items] : items;
        countEl.textContent = `${totalCount} açık kaynak ${labelUpper} oyunu · Homebrew Hub`;
        statusEl.textContent =
          this.flibNesItems.length > 0
            ? `Bir ${labelUpper} oyununa tıkla — doğrudan indirilir ve arkadaşınla senkron başlar.`
            : 'Sonuç bulunamadı. Farklı bir anahtar kelime dene veya kendi ROM dosyanı yükle.';

        this.renderNesCards();

        const hasMore = pageCurrent < this.flibNesPageTotal && items.length > 0;
        moreBtn.classList.toggle('hidden', !hasMore);
        moreBtn.disabled = false;
        moreBtn.textContent = 'Daha fazla yükle';
        return;
      }

      if (mode === 'ps1') {
        if (this.flibCategory === 'cached') {
          const cachedList = await romCache.listMeta('ps1');
          this.flibPs1Items = cachedList.map((c) => ({
            id: c.hash,
            title: c.name.replace(/\.(chd|pbp|iso|bin|img)$/i, '').replace(/[_-]+/g, ' '),
            creator: `${(c.size / (1024 * 1024)).toFixed(1)} MB · Yerel Önbellek`,
            year: '',
            downloads: 0,
            thumbUrl: c.coverUrl || '',
            cachedHash: c.hash,
            cachedSize: c.size,
          }));
          countEl.textContent = `${this.flibPs1Items.length} önbelleklenmiş PS1 diski`;
          statusEl.textContent = this.flibPs1Items.length > 0 ? 'Önbellekteki PS1 diskleri anında açılır.' : 'Henüz önbellekte PS1 diski yok.';
          this.renderPs1ArchiveCards();
          moreBtn.classList.add('hidden');
          return;
        }

        const activeCat = PS1_CATEGORIES.find((c) => c.id === this.flibCategory);
        statusEl.textContent = this.flibQuery
          ? `"${this.flibQuery}" PS1 açık arşivinde aranıyor…`
          : `${activeCat?.label ?? 'PS1 Açık Arşivi'} yükleniyor…`;

        const { items, total } = await searchPs1Archive({
          query: this.flibQuery,
          categoryQuery: activeCat?.query ?? '',
          sort: activeCat?.sort ?? 'downloads desc',
          page: this.flibPage,
          rows: 20,
        });
        this.flibTotal = total;
        this.flibPs1Items = append ? [...this.flibPs1Items, ...items] : items;
        countEl.textContent = `${total.toLocaleString('tr-TR')} açık PS1 homebrew/demo · Internet Archive`;
        statusEl.textContent =
          this.flibPs1Items.length > 0
            ? 'Bir PS1 homebrew veya demo diskine tıkla — otomatik çözümlenip indirilir ve önbelleklenir.'
            : 'Sonuç bulunamadı. Farklı bir arama terimi dene (ör. "net yaroze", "demo", "homebrew").';
        this.renderPs1ArchiveCards();

        const hasMore = this.flibPs1Items.length < this.flibTotal && items.length > 0;
        moreBtn.classList.toggle('hidden', !hasMore);
        moreBtn.disabled = false;
        moreBtn.textContent = 'Daha fazla yükle';
        return;
      }

      // Flash mode (Internet Archive)
      if (this.flibCategory === 'cached') {
        const cachedList = await romCache.listMeta('flash');
        this.flibItems = cachedList.map((c) => ({
          id: c.hash,
          title: c.name.replace(/\.swf$/i, '').replace(/[_-]+/g, ' '),
          creator: `${(c.size / 1024).toFixed(0)} KB · Yerel Önbellek`,
          year: '',
          downloads: 0,
          thumbUrl: '',
          cachedHash: c.hash,
          cachedSize: c.size,
        }));
        this.flibTotal = this.flibItems.length;
        countEl.textContent = `${this.flibTotal} önbelleklenmiş Flash oyunu`;
        statusEl.textContent =
          this.flibTotal > 0
            ? 'Önbellekteki oyunlar indirme olmadan anında açılır.'
            : 'Henüz önbellekte Flash oyunu yok. Diğer sekmelerden bir oyun seç!';
        this.renderFlashCards();
        moreBtn.classList.add('hidden');
        return;
      }

      const activeCat = FLASH_CATEGORIES.find((c) => c.id === this.flibCategory);
      statusEl.textContent = this.flibQuery
        ? `"${this.flibQuery}" aranıyor…`
        : `${activeCat?.label ?? 'Flash Arşivi'} yükleniyor…`;

      const { items, total } = await searchFlashArchive({
        query: this.flibQuery,
        categoryQuery: activeCat?.query ?? '',
        sort: activeCat?.sort ?? 'downloads desc',
        page: this.flibPage,
        rows: 24,
      });

      this.flibTotal = total;
      this.flibItems = append ? [...this.flibItems, ...items] : items;
      countEl.textContent = `${total.toLocaleString('tr-TR')} Flash oyunu bulundu · Internet Archive`;
      statusEl.textContent =
        this.flibItems.length > 0
          ? 'Oynamak için herhangi bir oyuna tıkla — otomatik indirilir ve arkadaşınla senkron başlar.'
          : 'Sonuç bulunamadı. İngilizce oyun adıyla denemek (ör. "boxhead", "fireboy") daha çok sonuç verir.';

      this.renderFlashCards();

      const hasMore = this.flibItems.length < this.flibTotal && items.length > 0;
      moreBtn.classList.toggle('hidden', !hasMore);
      moreBtn.disabled = false;
      moreBtn.textContent = 'Daha fazla yükle';
    } catch (err: any) {
      statusEl.textContent = `Arşiv bağlantı hatası: ${err?.message ?? err}`;
      if (!append) {
        $('flib-grid').innerHTML =
          mode === 'nes'
            ? '<div class="flib-empty">Homebrew Hub bağlantısı kurulamadı. İnternet bağlantını kontrol et veya kendi .nes dosyanı yükle.</div>'
            : '<div class="flib-empty">Internet Archive bağlantısı kurulamadı. İnternet bağlantını kontrol et veya Önbellek sekmesine bak.</div>';
      }
      moreBtn.disabled = false;
      moreBtn.textContent = 'Tekrar dene';
    } finally {
      this.flibBusy = false;
    }
  }

  private renderNesCards(): void {
    const grid = $('flib-grid');
    grid.innerHTML = '';

    if (this.flibNesItems.length === 0) {
      grid.innerHTML = '<div class="flib-empty">Gösterilecek NES oyunu bulunamadı.</div>';
      return;
    }

    for (const item of this.flibNesItems) {
      const card = document.createElement('button');
      card.type = 'button';
      card.className = 'fcard';

      const thumb = document.createElement('div');
      thumb.className = 'fcard-thumb';

      const fallback = document.createElement('div');
      fallback.className = 'fcard-fallback';
      fallback.innerHTML = `<svg class="i" style="width:28px;height:28px;color:var(--signal)" viewBox="0 0 24 24"><rect x="3" y="6" width="18" height="12" rx="2"/><path d="M7 12h4M9 10v4"/></svg><span>NES</span>`;

      if (item.thumbUrl) {
        const img = document.createElement('img');
        img.src = item.thumbUrl;
        img.alt = item.title;
        img.loading = 'lazy';
        img.style.imageRendering = 'pixelated';
        img.onerror = () => {
          img.remove();
          thumb.appendChild(fallback);
        };
        thumb.appendChild(img);
      } else {
        thumb.appendChild(fallback);
      }

      const badge = document.createElement('span');
      badge.className = 'fcard-badge' + (item.cachedHash ? ' cached' : '');
      badge.textContent = item.cachedHash ? 'ÖNBELLEK' : 'NES';
      thumb.appendChild(badge);

      if (!item.cachedHash && item.tags.length > 0) {
        const tagEl = document.createElement('span');
        tagEl.className = 'fcard-dl';
        tagEl.textContent = item.tags[0];
        thumb.appendChild(tagEl);
      }

      const veil = document.createElement('div');
      veil.className = 'fcard-play-veil';
      veil.innerHTML = '<span class="fcard-play-pill">▶ OYNAT</span>';
      thumb.appendChild(veil);

      const info = document.createElement('div');
      info.className = 'fcard-info';
      const titleEl = document.createElement('div');
      titleEl.className = 'fcard-title';
      titleEl.textContent = item.title;
      const metaEl = document.createElement('div');
      metaEl.className = 'fcard-meta';
      const parts = [item.developer, item.year].filter(Boolean);
      metaEl.textContent = parts.length > 0 ? parts.join(' · ') : item.id;
      info.append(titleEl, metaEl);

      card.append(thumb, info);
      card.addEventListener('click', () => void this.launchNesArchiveItem(item, card, thumb));
      grid.appendChild(card);
    }
  }

  private async launchNesArchiveItem(
    item: NesArchiveItem,
    card: HTMLButtonElement,
    thumb: HTMLDivElement
  ): Promise<void> {
    const launchTok = this.beginExclusiveLaunch(`nes-arch:${item.id}`);
    if (launchTok === null) return;
    const statusEl = $('flib-status');

    if (item.cachedHash) {
      const cached = await romCache.get(item.cachedHash);
      if (launchTok !== this.launchSeq) return;
      if (cached) {
        this.flashLibDialog.close();
        this.roomSignaler.updateActiveGame(cached.name, cached.consoleType);
        await this.selectAndSyncRom(cached);
        return;
      }
    }

    card.classList.add('loading');
    const prog = document.createElement('div');
    prog.className = 'fcard-prog';
    prog.innerHTML = `<span class="fcard-prog-txt">İndiriliyor %0</span><div class="fcard-prog-bar"><div class="fcard-prog-fill"></div></div>`;
    thumb.appendChild(prog);
    const txtEl = prog.querySelector('.fcard-prog-txt') as HTMLElement;
    const fillEl = prog.querySelector('.fcard-prog-fill') as HTMLElement;

    try {
      statusEl.textContent = `"${item.title}" Homebrew Hub üzerinden indiriliyor…`;
      const romBytes = await downloadNesRom(item.downloadUrl, (pct) => {
        txtEl.textContent = `İndiriliyor %${pct}`;
        fillEl.style.width = `${Math.max(10, pct)}%`;
      });
      if (launchTok !== this.launchSeq) {
        prog.remove();
        card.classList.remove('loading');
        return;
      }

      txtEl.textContent = 'Hazırlanıyor…';
      const sha256 = await computeSha256Hex(romBytes);
      const targetCon: 'nes' | 'gba' = this.flibMode === 'gba' ? 'gba' : 'nes';
      const defaultExt = targetCon === 'gba' ? (item.fileName.toLowerCase().endsWith('.gbc') ? '.gbc' : item.fileName.toLowerCase().endsWith('.gb') ? '.gb' : '.gba') : '.nes';
      const safeName = `${item.title.replace(/[\\/:*?"<>|]+/g, '').trim() || item.id}${defaultExt}`;
      const rom: RomInfo = {
        name: safeName,
        size: romBytes.byteLength,
        hash: sha256,
        consoleType: targetCon,
        data: romBytes,
        archiveSource: {
          kind: targetCon === 'gba' ? 'gba-hh' : 'nes-hh',
          id: item.id,
          fileName: item.fileName,
          size: romBytes.byteLength,
          title: item.title,
          downloadUrl: item.downloadUrl,
          coverUrl: item.thumbUrl || undefined,
        },
      };

      void romCache.put(rom);
      this.flashLibDialog.close();
      this.roomSignaler.updateActiveGame(rom.name, rom.consoleType);
      await this.selectAndSyncRom(rom);
    } catch (err: any) {
      statusEl.textContent = `"${item.title}" açılamadı: ${err?.message ?? err}`;
      prog.remove();
      card.classList.remove('loading');
    }
  }

  private renderFlashCards(): void {
    const grid = $('flib-grid');
    grid.innerHTML = '';

    if (this.flibItems.length === 0) {
      grid.innerHTML = '<div class="flib-empty">Gösterilecek Flash oyunu bulunamadı.</div>';
      return;
    }

    for (const item of this.flibItems) {
      const card = document.createElement('button');
      card.type = 'button';
      card.className = 'fcard';

      const thumb = document.createElement('div');
      thumb.className = 'fcard-thumb';

      const fallback = document.createElement('div');
      fallback.className = 'fcard-fallback';
      fallback.innerHTML = `<svg class="i" style="width:28px;height:28px;color:var(--signal)" viewBox="0 0 24 24"><path d="M13 2L4 14h7l-1 8 9-12h-7l1-8z"/></svg><span>SWF</span>`;

      if (item.thumbUrl) {
        const img = document.createElement('img');
        img.src = item.thumbUrl;
        img.alt = item.title;
        img.loading = 'lazy';
        img.onerror = () => {
          img.remove();
          thumb.appendChild(fallback);
        };
        thumb.appendChild(img);
      } else {
        thumb.appendChild(fallback);
      }

      const badge = document.createElement('span');
      badge.className = 'fcard-badge' + (item.cachedHash ? ' cached' : '');
      badge.textContent = item.cachedHash ? 'ÖNBELLEK' : 'SWF';
      thumb.appendChild(badge);

      if (!item.cachedHash && item.downloads > 0) {
        const dl = document.createElement('span');
        dl.className = 'fcard-dl';
        dl.textContent = `↓ ${formatDownloadCount(item.downloads)}`;
        thumb.appendChild(dl);
      }

      const veil = document.createElement('div');
      veil.className = 'fcard-play-veil';
      veil.innerHTML = '<span class="fcard-play-pill">▶ OYNAT</span>';
      thumb.appendChild(veil);

      const info = document.createElement('div');
      info.className = 'fcard-info';
      const titleEl = document.createElement('div');
      titleEl.className = 'fcard-title';
      titleEl.textContent = item.title;
      const metaEl = document.createElement('div');
      metaEl.className = 'fcard-meta';
      const parts = [item.creator, item.year].filter(Boolean);
      metaEl.textContent = parts.length > 0 ? parts.join(' · ') : item.id;
      info.append(titleEl, metaEl);

      card.append(thumb, info);
      card.addEventListener('click', () => void this.launchFlashArchiveItem(item, card, thumb));
      grid.appendChild(card);
    }
  }

  private async launchFlashArchiveItem(
    item: FlashArchiveItem,
    card: HTMLButtonElement,
    thumb: HTMLDivElement
  ): Promise<void> {
    const launchTok = this.beginExclusiveLaunch(`flash-arch:${item.id}`);
    if (launchTok === null) return;
    const statusEl = $('flib-status');

    // Fast path: load straight from local IndexedDB cache
    if (item.cachedHash) {
      const cached = await romCache.get(item.cachedHash);
      if (launchTok !== this.launchSeq) return;
      if (cached) {
        this.flashLibDialog.close();
        this.roomSignaler.updateActiveGame(cached.name, cached.consoleType);
        await this.selectAndSyncRom(cached);
        return;
      }
    }

    card.classList.add('loading');
    const prog = document.createElement('div');
    prog.className = 'fcard-prog';
    prog.innerHTML = `<span class="fcard-prog-txt">SWF bulunuyor…</span><div class="fcard-prog-bar"><div class="fcard-prog-fill"></div></div>`;
    thumb.appendChild(prog);
    const txtEl = prog.querySelector('.fcard-prog-txt') as HTMLElement;
    const fillEl = prog.querySelector('.fcard-prog-fill') as HTMLElement;

    try {
      statusEl.textContent = `"${item.title}" için SWF dosyası aranıyor…`;
      const { fileName, size } = await resolvePrimarySwfFile(item.id);
      if (launchTok !== this.launchSeq) {
        prog.remove();
        card.classList.remove('loading');
        return;
      }

      txtEl.textContent = 'İndiriliyor %0';
      statusEl.textContent = `"${item.title}" indiriliyor (${(size / 1024).toFixed(0)} KB)…`;

      const swfBytes = await downloadFlashSwf(item.id, fileName, size, (pct) => {
        txtEl.textContent = `İndiriliyor %${pct}`;
        fillEl.style.width = `${Math.max(8, pct)}%`;
      });
      if (launchTok !== this.launchSeq) {
        prog.remove();
        card.classList.remove('loading');
        return;
      }

      txtEl.textContent = 'Hazırlanıyor…';
      const sha256 = await computeSha256Hex(swfBytes);
      const safeName = `${item.title.replace(/[\\/:*?"<>|]+/g, '').trim() || item.id}.swf`;
      const rom: RomInfo = {
        name: safeName,
        size: swfBytes.byteLength,
        hash: sha256,
        consoleType: 'flash',
        data: swfBytes,
        archiveSource: {
          kind: 'flash-ia',
          id: item.id,
          fileName,
          size: swfBytes.byteLength,
          title: item.title,
        },
      };

      void romCache.put(rom);
      this.flashLibDialog.close();
      this.roomSignaler.updateActiveGame(rom.name, rom.consoleType);
      await this.selectAndSyncRom(rom);
    } catch (err: any) {
      statusEl.textContent = `"${item.title}" açılamadı: ${err?.message ?? err}`;
      prog.remove();
      card.classList.remove('loading');
    }
  }

  private bindThemeControls(): void {
    const fileInput = $<HTMLInputElement>('theme-file-input');
    const statusEl = $('theme-status');

    $('btn-import-theme').addEventListener('click', () => fileInput.click());
    fileInput.addEventListener('change', async () => {
      const file = fileInput.files?.[0];
      fileInput.value = '';
      if (!file) return;
      const text = await file.text();
      const res = parseAndInstallCustomTheme(file.name, text);
      if (!res.ok || !res.theme) {
        statusEl.textContent = res.error || 'Tema yüklenemedi.';
        return;
      }
      this.settings.theme = res.theme.id;
      saveSettings(this.settings);
      applyTheme(res.theme.id);
      this.populateThemeSelect();
      statusEl.textContent = `"${res.theme.name}" yüklendi ve uygulandı!`;
    });

    $('btn-export-theme-tpl').addEventListener('click', () => {
      const json = buildThemeTemplateJson();
      const blob = new Blob([json], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'my-retro-skin.theme.json';
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      statusEl.textContent = 'Tema şablonu indirildi (en fazla 64 KB saf CSS/JSON).';
    });

    $('btn-delete-theme').addEventListener('click', () => {
      if (!this.settings.theme.startsWith('custom-')) return;
      removeCustomTheme(this.settings.theme);
      this.settings.theme = 'classic';
      saveSettings(this.settings);
      applyTheme('classic');
      this.populateThemeSelect();
      statusEl.textContent = 'Özel tema silindi, Classic temaya dönüldü.';
    });
  }

  private populateThemeSelect(): void {
    const sel = $<HTMLSelectElement>('s-theme');
    sel.innerHTML = '';
    for (const t of listAllThemes()) {
      sel.add(new Option(t.name, t.id));
    }
    sel.value = this.settings.theme;
    $('btn-delete-theme').classList.toggle('hidden', !this.settings.theme.startsWith('custom-'));
  }

  private setPaused(paused: boolean, broadcast: boolean): void {
    this.engine?.setPaused(paused);
    if (broadcast && this.connected) {
      this.transport.sendControl({ type: 'PAUSE_TOGGLE', payload: { paused } });
    }
  }

  private fpsNote(): string {
    const c = this.core as any;
    if (!c || typeof c.targetFps !== 'number') return '';
    const info = c.timingInfo;
    const fps = Math.round(c.targetFps * 100) / 100;
    return info ? ` · ${info.region} ${fps} fps (${info.source})` : ` · ${fps} fps`;
  }

  private applyDisplay(): void {
    const s = this.settings;
    $('app-shell').classList.toggle('cinema-focus', Boolean(s.cinemaFocus));
    $('btn-cinema-toggle').classList.toggle('active', Boolean(s.cinemaFocus));
    const tvFrame = $('tv-frame');
    if (tvFrame) tvFrame.dataset.bezel = s.bezel || 'none';
    const b = Math.max(60, Math.min(140, Number(s.brightness || 100)));
    const c = Math.max(60, Math.min(150, Number(s.contrast || 100)));
    const sat = Math.max(0, Math.min(180, Number(s.saturation ?? 100)));
    const colorFilter = b === 100 && c === 100 && sat === 100 ? '' : `brightness(${b}%) contrast(${c}%) saturate(${sat}%)`;
    this.canvas.style.filter = colorFilter;
    this.remoteVideo.style.filter = colorFilter;

    this.screen.classList.toggle('crt', s.scanlines);
    this.screen.style.setProperty('--scan', String((s.scanlineStrength / 100) * 0.6));
    this.screen.classList.toggle('filter-crt-curve', s.videoFilter === 'crt-curve');
    this.screen.classList.toggle('filter-phosphor', s.videoFilter === 'phosphor');
    this.screen.classList.toggle('filter-gb-lcd', s.videoFilter === 'gb-lcd');
    this.screen.classList.toggle('smooth', s.smoothing);
    this.screen.classList.toggle('stretch', s.aspect === 'stretch');
    const webAuto = (this.consoleType === 'web' || this.consoleType === 'flash') && s.aspect !== 'stretch';
    const nativeAr =
      this.consoleType === 'nes'
        ? 256 / 240
        : this.consoleType === 'snes'
          ? 256 / 224
          : this.consoleType === 'gba'
            ? 240 / 160
            : 4 / 3;
    const ar = webAuto ? this.webAspect : s.aspect === 'native' ? nativeAr : 4 / 3;
    this.screen.classList.toggle('auto-ar', webAuto);
    this.screen.style.setProperty('--screen-ar', String(ar));
    this.screen.style.setProperty('--ar-num', String(ar));
    $('readout').classList.toggle('hidden', !s.showStats);
    $('vpad').classList.toggle('hidden', !s.showPad);
    const tg = document.getElementById('touch-gamepad');
    if (tg) {
      const op = Math.max(20, Math.min(100, Number(s.touchOpacity ?? 72))) / 100;
      tg.style.setProperty('--touch-op', String(op));
    }
  }

  private bindVirtualPad(): void {
    document.querySelectorAll<HTMLButtonElement>('.vb').forEach((btn) => {
      const bit = Number(btn.dataset.bit || 0);
      const down = (e: Event) => {
        e.preventDefault();
        btn.classList.add('pressed');
        this.input.setVirtualButton(bit, true);
      };
      const up = (e: Event) => {
        e.preventDefault();
        btn.classList.remove('pressed');
        this.input.setVirtualButton(bit, false);
      };
      btn.addEventListener('pointerdown', down);
      btn.addEventListener('pointerup', up);
      btn.addEventListener('pointerleave', up);
      btn.addEventListener('pointercancel', up);
    });
  }

  // =====================================================================
  // Ayarlar
  // =====================================================================

  private bindSettingsDialog(): void {
    $('btn-settings').addEventListener('click', () => this.openSettings());
    $('btn-open-controls').addEventListener('click', () => this.openSettings('keys'));
    $('btn-close-settings').addEventListener('click', () => this.dialog.close());

    this.dialog.addEventListener('click', (e) => {
      if (e.target === this.dialog) this.dialog.close();
    });
    this.dialog.addEventListener('close', () => {
      this.stopListening();
      this.stopPadTest();
    });

    this.dialog.querySelectorAll<HTMLButtonElement>('[data-tab]').forEach((tab) => {
      tab.addEventListener('click', () => this.showTab(tab.dataset.tab!));
    });

    $('btn-audio-test').addEventListener('click', () => this.playTestTone());
    $('btn-resync').addEventListener('click', () => void this.resync());
    $('btn-reset-keys').addEventListener('click', () => {
      this.input.resetKeys();
      this.renderBindings();
      this.renderKeyLegend();
    });
    $('btn-reset-pad').addEventListener('click', () => {
      this.input.resetPad();
      this.renderBindings();
    });

    document.addEventListener(
      'mousedown',
      (e) => {
        if (this.listeningSlot && !this.listeningSlot.contains(e.target as Node)) {
          this.stopListening();
          this.renderBindings();
          this.renderRemaps();
          this.renderHotkeys();
        }
      },
      true
    );
  }

  private openSettings(tab?: string): void {
    this.populateThemeSelect();
    this.populatePadSelect();
    void this.populateAudioOutputSelect(false);
    this.syncSettingInputs();
    if (tab) this.showTab(tab);
    if (!this.dialog.open) this.dialog.showModal();
    this.startPadTest();
  }

  private showTab(name: string): void {
    this.stopListening();
    this.dialog.querySelectorAll<HTMLElement>('[data-tab]').forEach((t) =>
      t.classList.toggle('active', t.dataset.tab === name)
    );
    this.dialog.querySelectorAll<HTMLElement>('[data-panel]').forEach((p) =>
      p.classList.toggle('active', p.dataset.panel === name)
    );
  }

  private bindSettingInputs(): void {
    document.querySelectorAll<HTMLInputElement | HTMLSelectElement>('[data-setting]').forEach((el) => {
      const key = el.dataset.setting as keyof AppSettings;
      const isLive = el instanceof HTMLInputElement && (el.type === 'range' || el.type === 'text');
      el.addEventListener(isLive ? 'input' : 'change', () => {
        let value: unknown;
        if (el instanceof HTMLInputElement && el.type === 'checkbox') value = el.checked;
        else if (el instanceof HTMLInputElement && el.type === 'range') value = Number(el.value);
        else if (el.dataset.type === 'number') value = Number(el.value);
        else value = el.value;

        (this.settings as unknown as Record<string, unknown>)[key] = value;
        saveSettings(this.settings);
        this.onSettingChanged(key);
        this.refreshOutputs();
      });
    });
    this.syncSettingInputs();
  }

  private syncSettingInputs(): void {
    const s = this.settings as unknown as Record<string, unknown>;
    document.querySelectorAll<HTMLInputElement | HTMLSelectElement>('[data-setting]').forEach((el) => {
      const value = s[el.dataset.setting!];
      if (el instanceof HTMLInputElement && el.type === 'checkbox') el.checked = Boolean(value);
      else if (value !== undefined) el.value = String(value);
    });
    if (this.consoleType !== 'nes') $<HTMLSelectElement>('s-netcode').value = 'lockstep';
    this.refreshOutputs();
  }

  private refreshOutputs(): void {
    const s = this.settings;
    const isEn = s.lang === 'en';
    const text: Record<string, string> = {
      volume: s.muted ? (isEn ? 'muted' : 'kapalı') : `${isEn ? '' : '%'}${s.volume}${isEn ? '%' : ''}`,
      scanlineStrength: `${isEn ? '' : '%'}${s.scanlineStrength}${isEn ? '%' : ''}`,
      brightness: `${s.brightness ?? 100}%`,
      contrast: `${s.contrast ?? 100}%`,
      saturation: `${s.saturation ?? 100}%`,
      bpOverscan: `%${s.bpOverscan ?? 0}`,
      touchOpacity: `%${s.touchOpacity ?? 72}`,
      deadzone: `${isEn ? '' : '%'}${s.deadzone}${isEn ? '%' : ''}`,
      frameDelay: `${s.frameDelay} ${isEn ? 'f' : 'kare'} · ${Math.round(s.frameDelay * 16.67)} ms`,
    };
    document.querySelectorAll<HTMLElement>('[data-out]').forEach((el) => {
      el.textContent = text[el.dataset.out!] ?? '';
    });
  }

  private onSettingChanged(key: keyof AppSettings): void {
    const s = this.settings;
    switch (key) {
      case 'lang':
        this.applyLanguage();
        break;
      case 'theme':
        applyTheme(s.theme);
        $('btn-delete-theme').classList.toggle('hidden', !s.theme.startsWith('custom-'));
        break;
      case 'volume':
      case 'muted':
        this.core?.setVolume?.(this.effectiveVolume());
        this.remoteVideo.volume = this.effectiveVolume();
        this.remoteVideo.muted = s.muted;
        break;
      case 'audioOutputId':
        void this.applyAudioOutputDevice(s.audioOutputId);
        break;
      case 'scanlines':
      case 'scanlineStrength':
      case 'videoFilter':
      case 'bezel':
      case 'brightness':
      case 'contrast':
      case 'saturation':
      case 'cinemaFocus':
      case 'bpBootAnim':
      case 'bpUiSfx':
      case 'bpAutoGamepad':
      case 'bpOverscan':
      case 'touchOpacity':
      case 'touchHaptics':
      case 'smoothing':
      case 'aspect':
      case 'showStats':
      case 'showPad':
        this.applyDisplay();
        break;
      case 'mouseSteer':
      case 'deadzone':
      case 'padIndex':
      case 'analogAsDpad':
        this.applyInputSettings();
        break;
      case 'webKeyLayout':
        if (this.core instanceof WebGameCore) {
          this.core.setKeyLayout(s.webKeyLayout);
        }
        this.renderKeyLegend();
        break;
      case 'netcode':
        this.engine?.setNetcodeMode(s.netcode);
        this.transport.sendControl({ type: 'CHANGE_NETCODE', payload: { mode: s.netcode } });
        break;
      case 'frameDelay':
        this.engine?.setFrameDelay(s.frameDelay);
        this.transport.sendControl({ type: 'SET_FRAME_DELAY', payload: { delay: s.frameDelay } });
        break;
      case 'autoDelay':
        this.engine?.setAutoDelay(s.autoDelay);
        break;
      case 'bypassServerDirectP2P':
      case 'serverUrl':
      case 'privacyMode':
        void this.applyNetworkMode(key === 'bypassServerDirectP2P');
        break;
      case 'nick':
        this.updateProfileBadge();
        this.roomSignaler.updateNick(s.nick);
        if (this.connected) {
          this.transport.sendControl({
            type: 'HELLO',
            payload: {
              nick: s.nick,
              fakeIp: this.localFakeIp,
              romHash: this.currentRom?.hash ?? '',
            },
          });
        }
        break;
    }
  }

  private applyInputSettings(): void {
    this.input.mouseSteerEnabled = this.settings.mouseSteer;
    this.input.configurePad({
      deadzone: this.settings.deadzone / 100,
      padIndex: this.settings.padIndex,
      analogAsDpad: this.settings.analogAsDpad,
    });
  }

  private playTestTone(): void {
    const vol = this.effectiveVolume();
    const ctx = new AudioContext();
    markUiAudioContext(ctx);
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'square';
    osc.frequency.setValueAtTime(660, ctx.currentTime);
    osc.frequency.setValueAtTime(990, ctx.currentTime + 0.1);
    gain.gain.value = 0.12 * vol;
    osc.connect(gain).connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.22);
    osc.onended = () => void ctx.close();
  }

  // =====================================================================
  // v2.3.0: Son Oynananlar, Save Slots, Capture, P2P Chat, Lobi & Seyirci
  // =====================================================================

  private bindRecentShelf(): void {
    $('btn-clear-cache').addEventListener('click', async () => {
      await romCache.clear();
      await this.renderRecentShelf();
      this.setStatus(
        this.settings.lang === 'en' ? 'Local ROM cache cleared.' : 'Yerel oyun önbelleği temizlendi.',
        'ok'
      );
    });
  }

  private async renderRecentShelf(): Promise<void> {
    const shelf = $('recent-shelf');
    const list = $('recent-list');
    const items = await romCache.listMeta();
    if (items.length === 0) {
      shelf.classList.add('hidden');
      list.innerHTML = '';
      return;
    }
    shelf.classList.remove('hidden');
    list.innerHTML = '';
    for (const item of items.slice(0, 12)) {
      const row = document.createElement('div');
      row.className = 'recent-row';

      const star = document.createElement('button');
      star.type = 'button';
      star.className = 'recent-star' + (item.favorite ? ' on' : '');
      star.textContent = item.favorite ? '★' : '☆';
      star.addEventListener('click', async () => {
        await romCache.toggleFavorite(item.hash);
        await this.renderRecentShelf();
      });

      const openBtn = document.createElement('button');
      openBtn.type = 'button';
      openBtn.className = 'recent-open';
      const tag = document.createElement('span');
      tag.className = 'recent-tag';
      tag.textContent = item.consoleType.toUpperCase();
      const title = document.createElement('span');
      title.textContent = item.name.replace(/\.[^.]+$/, '');
      openBtn.append(tag, title);
      openBtn.addEventListener('click', async () => {
        const rom = await romCache.get(item.hash);
        if (!rom) return;
        await romCache.put(rom);
        this.roomSignaler.updateActiveGame(rom.name, rom.consoleType);
        await this.selectAndSyncRom(rom);
        void this.renderRecentShelf();
      });

      row.append(star, openBtn);
      list.appendChild(row);
    }
  }

  private bindSaveSlots(): void {
    $('btn-save-slots').addEventListener('click', () => {
      void this.renderSaveSlots();
      if (!this.saveSlotsDialog.open) this.saveSlotsDialog.showModal();
    });
    $('btn-close-saves').addEventListener('click', () => this.saveSlotsDialog.close());
    this.saveSlotsDialog.addEventListener('click', (e) => {
      if (e.target === this.saveSlotsDialog) this.saveSlotsDialog.close();
    });
  }

  private captureCanvasThumb(): string {
    try {
      const c = document.createElement('canvas');
      c.width = 160;
      c.height = 112;
      const ctx = c.getContext('2d');
      if (ctx) {
        ctx.drawImage(this.canvas, 0, 0, c.width, c.height);
        return c.toDataURL('image/jpeg', 0.6);
      }
    } catch {}
    return '';
  }

  private async saveToSlot(slot: number): Promise<void> {
    if (!this.currentRom || !this.core || this.input.webGameMode) return;
    const bytes = await this.core.saveStateAsync();
    if (!bytes || bytes.byteLength === 0) {
      this.setStatus('Bu çekirdek için anlık kayıt alınamadı.', 'warn');
      return;
    }
    const thumb = this.captureCanvasThumb();
    const frame = this.engine?.getCurrentFrame() ?? 0;
    await romCache.saveStateSlot(this.currentRom.hash, slot, bytes, thumb, frame);
    if (this.settings.rumble) this.input.triggerRumble(60, 0.2, 0.3);
    this.setStatus(
      this.settings.lang === 'en'
        ? `Saved to Slot #${slot} (${(bytes.byteLength / 1024).toFixed(0)} KB).`
        : `Slot #${slot} kaydedildi (${(bytes.byteLength / 1024).toFixed(0)} KB).`,
      'ok'
    );
    if (this.saveSlotsDialog.open) void this.renderSaveSlots();
  }

  private async loadFromSlot(slot: number): Promise<void> {
    if (!this.currentRom || !this.core || !this.engine || this.input.webGameMode) return;
    const rec = await romCache.loadStateSlot(this.currentRom.hash, slot);
    if (!rec) {
      this.setStatus(
        this.settings.lang === 'en' ? `Slot #${slot} is empty.` : `Slot #${slot} boş.`,
        'warn'
      );
      return;
    }
    if (this.connected && this.role === 'guest') {
      this.setStatus(
        this.settings.lang === 'en'
          ? 'Only the Host can load a Save State during an online match.'
          : 'Online maçta sadece oda sahibi kayıt yükleyebilir.',
        'warn'
      );
      return;
    }
    await this.engine.applySynchronizedState(rec.frame, rec.bytes);
    if (this.connected && this.role === 'host') {
      await this.transport.sendSaveState(rec.frame, rec.bytes, false);
    }
    if (this.settings.rumble) this.input.triggerRumble(80, 0.3, 0.45);
    this.setStatus(
      this.settings.lang === 'en'
        ? `Loaded Slot #${slot}${this.connected ? ' and synced with peer!' : '.'}`
        : `Slot #${slot} yüklendi${this.connected ? ' ve karşıya eşitlendi!' : '.'}`,
      'ok'
    );
    if (this.saveSlotsDialog.open) this.saveSlotsDialog.close();
  }

  private async renderSaveSlots(): Promise<void> {
    const grid = $('save-slots-grid');
    grid.innerHTML = '';
    const isTr = this.settings.lang === 'tr';
    if (!this.currentRom || this.input.webGameMode) {
      const empty = document.createElement('div');
      empty.className = 'save-slots-empty';
      empty.textContent = this.input.webGameMode
        ? (isTr
            ? 'Flash / Web oyunlarında anlık kayıt yuvaları desteklenmiyor (sadece NES, SNES, GBA, SEGA ve PS1).'
            : 'Save slots are only supported for retro console ROMs (NES, SNES, GBA, SEGA, PS1).')
        : (isTr
            ? 'Önce bir oyun başlat — kayıt yuvaları burada görünecek.'
            : 'Launch a retro game first to use save slots.');
      grid.appendChild(empty);
      return;
    }
    const existing = await romCache.listStateSlots(this.currentRom.hash);
    const bySlot = new Map(existing.map((s) => [s.slot, s]));
    const isEn = !isTr;

    for (let slot = 1; slot <= 5; slot++) {
      const meta = bySlot.get(slot);
      const row = document.createElement('div');
      row.className = 'save-slot-row';

      const thumb = document.createElement('div');
      thumb.className = 'save-slot-thumb';
      if (meta?.thumbDataUrl) {
        const img = document.createElement('img');
        img.src = meta.thumbDataUrl;
        thumb.appendChild(img);
      } else {
        thumb.textContent = `#${slot}`;
      }

      const info = document.createElement('div');
      info.className = 'save-slot-info';
      const title = document.createElement('strong');
      title.textContent = `Slot #${slot}${slot === 1 ? (isEn ? ' (Quick)' : ' (Hızlı)') : ''}`;
      const sub = document.createElement('small');
      sub.textContent = meta
        ? `${new Date(meta.savedAt).toLocaleTimeString()} · ${(meta.size / 1024).toFixed(0)} KB`
        : isEn
          ? 'Empty'
          : 'Boş';
      info.append(title, sub);

      const btns = document.createElement('div');
      btns.className = 'save-slot-btns';
      const saveBtn = document.createElement('button');
      saveBtn.type = 'button';
      saveBtn.className = 'btn btn-sm btn-accent';
      saveBtn.textContent = isEn ? 'Save' : 'Kaydet';
      saveBtn.addEventListener('click', () => void this.saveToSlot(slot));
      btns.appendChild(saveBtn);

      if (meta) {
        const loadBtn = document.createElement('button');
        loadBtn.type = 'button';
        loadBtn.className = 'btn btn-sm';
        loadBtn.textContent = isEn ? 'Load' : 'Yükle';
        loadBtn.addEventListener('click', () => void this.loadFromSlot(slot));
        const delBtn = document.createElement('button');
        delBtn.type = 'button';
        delBtn.className = 'btn btn-sm btn-ghost';
        delBtn.textContent = '×';
        delBtn.addEventListener('click', async () => {
          if (!this.currentRom) return;
          await romCache.deleteStateSlot(this.currentRom.hash, slot);
          void this.renderSaveSlots();
        });
        btns.append(loadBtn, delBtn);
      }

      row.append(thumb, info, btns);
      grid.appendChild(row);
    }
  }

  private bindCaptureControls(): void {
    $('btn-screenshot').addEventListener('click', () => this.takeScreenshot());
    $('btn-record-clip').addEventListener('click', () => void this.toggleRecordClip());
  }

  private takeScreenshot(): void {
    try {
      const useVideo = !this.remoteVideo.classList.contains('hidden') && this.remoteVideo.videoWidth > 0;
      const out = document.createElement('canvas');
      if (useVideo) {
        out.width = this.remoteVideo.videoWidth;
        out.height = this.remoteVideo.videoHeight;
        out.getContext('2d')?.drawImage(this.remoteVideo, 0, 0);
      } else {
        out.width = this.canvas.width || 640;
        out.height = this.canvas.height || 480;
        out.getContext('2d')?.drawImage(this.canvas, 0, 0);
      }
      out.toBlob((blob) => {
        if (!blob) return;
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        const base = (this.currentRom?.name || 'mrtcade').replace(/[^a-z0-9_-]+/gi, '_').slice(0, 32);
        a.href = url;
        a.download = `${base}-${Date.now()}.png`;
        a.click();
        setTimeout(() => URL.revokeObjectURL(url), 1500);
        this.setStatus(
          this.settings.lang === 'en' ? 'Screenshot saved (PNG)!' : 'Ekran görüntüsü kaydedildi (PNG)!',
          'ok'
        );
      }, 'image/png');
    } catch {
      this.setStatus('Ekran görüntüsü alınamadı.', 'warn');
    }
  }

  private async toggleRecordClip(): Promise<void> {
    const btn = $('btn-record-clip');
    if (this.mediaRecorder && this.mediaRecorder.state === 'recording') {
      this.mediaRecorder.stop();
      btn.classList.remove('recording');
      return;
    }

    try {
      let stream: MediaStream | null = null;
      if (!this.remoteVideo.classList.contains('hidden') && this.remoteVideo.srcObject instanceof MediaStream) {
        stream = this.remoteVideo.srcObject;
      } else if (this.core instanceof WebGameCore) {
        stream = await this.core.captureGameStream(60);
      } else if (typeof (this.canvas as any).captureStream === 'function') {
        stream = (this.canvas as any).captureStream(60);
      }
      if (!stream) {
        this.setStatus('Video kaydı için aktif oyun ekranı bulunamadı.', 'warn');
        return;
      }

      this.recordedChunks = [];
      const mime = MediaRecorder.isTypeSupported('video/webm;codecs=vp9')
        ? 'video/webm;codecs=vp9'
        : 'video/webm';
      const rec = new MediaRecorder(stream, { mimeType: mime });
      rec.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) this.recordedChunks.push(ev.data);
      };
      rec.onstop = () => {
        btn.classList.remove('recording');
        if (this.recordedChunks.length === 0) return;
        const blob = new Blob(this.recordedChunks, { type: 'video/webm' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `mrtcade-clip-${Date.now()}.webm`;
        a.click();
        setTimeout(() => URL.revokeObjectURL(url), 2000);
        this.setStatus(
          this.settings.lang === 'en' ? 'Video clip saved (.webm)!' : 'Video klibi indirildi (.webm)!',
          'ok'
        );
      };
      rec.start(250);
      this.mediaRecorder = rec;
      btn.classList.add('recording');
      this.setStatus(
        this.settings.lang === 'en' ? 'Recording clip… Click ● again to stop.' : 'Klip kaydı başladı… Durdurmak için tekrar ● tıkla.',
        'ok'
      );
    } catch {
      this.setStatus('Video kaydı başlatılamadı.', 'warn');
    }
  }

  private bindChat(): void {
    const form = $<HTMLFormElement>('chat-form');
    const input = $<HTMLInputElement>('chat-input');

    $('btn-chat-toggle').addEventListener('click', () => this.toggleChatInput(!this.chatOpen));

    document.querySelectorAll<HTMLButtonElement>('[data-qchat]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const text = btn.dataset.qchat || '';
        if (text) this.sendChatMessage(text);
        this.toggleChatInput(false);
      });
    });

    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const text = input.value.trim();
      input.value = '';
      if (text) this.sendChatMessage(text);
      this.toggleChatInput(false);
    });

    input.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        this.toggleChatInput(false);
      }
    });
  }

  private toggleChatInput(open: boolean): void {
    if (!this.connected) open = false;
    this.chatOpen = open;
    $('chat-overlay').classList.toggle('open', open);
    $('chat-input-wrap').classList.toggle('hidden', !open);
    if (open) {
      setTimeout(() => $<HTMLInputElement>('chat-input').focus(), 20);
    }
  }

  private sendChatMessage(raw: string): void {
    const text = raw.trim().slice(0, 160);
    if (!text || !this.connected) return;
    const nick = this.settings.nick.trim() || 'Oyuncu';
    const pp = this.settings.profilePhoto && this.settings.profilePhoto.length < 28000 ? this.settings.profilePhoto : '';
    this.transport.sendControl({ type: 'CHAT', payload: { nick, text, pp } });
    this.appendChatMessage(nick, text, pp);
  }

  private appendChatMessage(nick: string, text: string, pp = ''): void {
    const log = $('chat-log');
    const div = document.createElement('div');
    div.className = 'chat-msg';
    if (pp && pp.startsWith('data:image/')) {
      const img = document.createElement('img');
      img.src = pp;
      img.className = 'chat-pp';
      img.alt = '';
      div.appendChild(img);
    }
    const b = document.createElement('b');
    b.textContent = nick;
    div.append(b, document.createTextNode(text));
    log.appendChild(div);
    while (log.children.length > 8) log.firstElementChild?.remove();
    log.scrollTop = log.scrollHeight;
    window.setTimeout(() => div.classList.add('faded'), 6500);
  }

  private async fetchInAppLobby(): Promise<void> {
    const listEl = $('inapp-lobby-list');
    const countEl = $('inapp-lobby-count');
    const base = this.resolveEffectiveServerUrl().replace(/\/+$/, '');
    const isEn = this.settings.lang === 'en';
    if (!base) {
      countEl.textContent = isEn ? 'Direct P2P active' : 'Doğrudan P2P açık';
      listEl.innerHTML = `<div class="hint">${isEn ? 'Disable Direct P2P to browse the Live Lobby.' : 'Canlı lobiyi görmek için Doğrudan P2P seçeneğini kapat.'}</div>`;
      return;
    }

    try {
      const res = await fetch(`${base}/api/lobby`, { cache: 'no-store' });
      if (!res.ok) throw new Error('HTTP ' + res.status);
      const data = await res.json();
      const rooms: LobbyRoomItem[] = Array.isArray(data.rooms) ? data.rooms : [];
      countEl.textContent = isEn
        ? `${data.onlinePlayers ?? 0} online · ${rooms.length} room(s)`
        : `${data.onlinePlayers ?? 0} çevrimiçi · ${rooms.length} oda`;

      listEl.innerHTML = '';
      if (rooms.length === 0) {
        listEl.innerHTML = `<div class="hint">${isEn ? 'No open rooms right now.' : 'Şu an açık oda yok.'}</div>`;
        return;
      }

      for (const r of rooms) {
        const card = document.createElement('div');
        card.className = 'ilob-card';

        const top = document.createElement('div');
        top.className = 'ilob-top';
        const title = document.createElement('div');
        title.className = 'ilob-title';
        title.textContent = `${r.hasPassword ? '🔒 ' : ''}${r.romName}`;
        const badge = document.createElement('span');
        badge.className = 'recent-tag';
        badge.textContent = String(r.consoleType || 'nes').toUpperCase();
        top.append(title, badge);

        const meta = document.createElement('div');
        meta.className = 'ilob-meta';
        meta.textContent = r.guestNick
          ? `👤 ${r.hostNick} vs 👤 ${r.guestNick}${r.spectators ? ` · 👁 ${r.spectators}` : ''}`
          : `👤 ${r.hostNick} · ${r.state === 'waiting' ? (isEn ? 'Waiting' : 'Bekliyor') : (isEn ? 'Playing' : 'Oyunda')}`;

        const actions = document.createElement('div');
        actions.className = 'ilob-actions';

        if (r.state === 'waiting' && !r.isDemo) {
          const joinBtn = document.createElement('button');
          joinBtn.type = 'button';
          joinBtn.className = 'btn btn-sm btn-accent';
          joinBtn.textContent = isEn ? 'Join' : 'Katıl';
          joinBtn.addEventListener('click', () => {
            let pw = '';
            if (r.hasPassword) {
              pw = window.prompt(isEn ? 'Enter room password:' : 'Oda şifresini gir:') ?? '';
              if (!pw) return;
            }
            this.setPanelMode('guest');
            $<HTMLInputElement>('txt-guest-offer-input').value = r.roomCode;
            $<HTMLInputElement>('txt-guest-password').value = pw;
            void this.joinWithCode();
          });
          actions.appendChild(joinBtn);
        }

        if (!r.isDemo) {
          const watchBtn = document.createElement('button');
          watchBtn.type = 'button';
          watchBtn.className = 'btn btn-sm';
          watchBtn.textContent = isEn ? '👁 Watch' : '👁 İzle';
          watchBtn.addEventListener('click', () => {
            let pw = '';
            if (r.hasPassword) {
              pw = window.prompt(isEn ? 'Enter room password:' : 'Oda şifresini gir:') ?? '';
              if (!pw) return;
            }
            this.startSpectating(r.roomCode, pw);
          });
          actions.appendChild(watchBtn);
        }

        card.append(top, meta, actions);
        listEl.appendChild(card);
      }
    } catch {
      listEl.innerHTML = `<div class="hint">${isEn ? 'Could not load lobby.' : 'Lobi yüklenemedi.'}</div>`;
    }
  }

  private bindSpectatorHostHooks(): void {
    this.roomSignaler.onSpectateJoin = async (spectatorId, nick) => {
      try {
        let stream: MediaStream | null = null;
        if (this.core instanceof WebGameCore) {
          stream = await this.core.captureGameStream(60);
        } else if (typeof (this.canvas as any).captureStream === 'function') {
          stream = (this.canvas as any).captureStream(60);
        }
        if (!stream) return;

        const iceServers = this.roomSignaler.sessionInfo?.iceServers ?? [
          { urls: 'stun:stun.l.google.com:19302' },
        ];
        const pc = new RTCPeerConnection({
          iceServers,
          iceTransportPolicy:
            this.settings.privacyMode === 'relay-fake-ip' && iceServers.some((s) => String(s.urls).includes('turn:'))
              ? 'relay'
              : 'all',
        });
        this.spectatorPcs.set(spectatorId, pc);
        for (const track of stream.getTracks()) {
          pc.addTrack(track, stream);
        }
        const offer = await pc.createOffer();
        await pc.setLocalDescription(offer);
        await new Promise<void>((resolve) => {
          if (pc.iceGatheringState === 'complete') return resolve();
          const done = () => {
            if (pc.iceGatheringState === 'complete') {
              pc.removeEventListener('icegatheringstatechange', done);
              resolve();
            }
          };
          pc.addEventListener('icegatheringstatechange', done);
          setTimeout(resolve, 2500);
        });
        if (pc.localDescription?.sdp) {
          this.roomSignaler.sendSpectateOffer(spectatorId, pc.localDescription.sdp);
          this.setStatus(`👁 ${nick} maçını izlemeye başladı.`, 'info');
        }
      } catch {}
    };

    this.roomSignaler.onSpectateAnswer = async (spectatorId, sdp) => {
      const pc = this.spectatorPcs.get(spectatorId);
      if (!pc) return;
      try {
        await pc.setRemoteDescription({ type: 'answer', sdp });
      } catch {}
    };

    this.roomSignaler.onSpectateLeave = (spectatorId) => {
      const pc = this.spectatorPcs.get(spectatorId);
      if (pc) {
        try { pc.close(); } catch {}
        this.spectatorPcs.delete(spectatorId);
      }
    };
  }

  private startSpectating(roomCode: string, password: string): void {
    this.stopSpectating();
    const serverUrl = this.resolveEffectiveServerUrl();
    this.roomSignaler.setServerUrl(serverUrl);
    this.setStatus(`"${roomCode}" odasına seyirci olarak bağlanılıyor…`);

    this.spectatingCleanup = this.roomSignaler.spectateRoom(
      roomCode,
      this.settings.nick,
      password,
      async (offerSdp, romName, consoleType) => {
        const iceServers = this.roomSignaler.sessionInfo?.iceServers ?? [
          { urls: 'stun:stun.l.google.com:19302' },
        ];
        const pc = new RTCPeerConnection({
          iceServers,
          iceTransportPolicy:
            this.settings.privacyMode === 'relay-fake-ip' && iceServers.some((s) => String(s.urls).includes('turn:'))
              ? 'relay'
              : 'all',
        });
        this.spectatingPc = pc;
        pc.ontrack = (ev) => {
          const stream = ev.streams[0] || new MediaStream([ev.track]);
          this.remoteVideo.srcObject = stream;
          this.remoteVideo.classList.remove('hidden');
          this.remoteVideo.volume = this.effectiveVolume();
          this.remoteVideo.muted = this.settings.muted;
          this.remoteVideo.play().catch(() => {});
          $('btn-stop-spectate').classList.remove('hidden');
          $('rom-name-label').textContent = `👁 ${romName.replace(/\.[^.]+$/, '')}`;
          $('console-plate').textContent = `${String(consoleType).toUpperCase()} · SEYİRCİ`;
          this.setStatus(`👁 "${romName}" canlı izleniyor (salt-okunur seyirci modu).`, 'ok');
        };
        await pc.setRemoteDescription({ type: 'offer', sdp: offerSdp });
        const ans = await pc.createAnswer();
        await pc.setLocalDescription(ans);
        await new Promise<void>((resolve) => {
          if (pc.iceGatheringState === 'complete') return resolve();
          const done = () => {
            if (pc.iceGatheringState === 'complete') {
              pc.removeEventListener('icegatheringstatechange', done);
              resolve();
            }
          };
          pc.addEventListener('icegatheringstatechange', done);
          setTimeout(resolve, 2500);
        });
        return pc.localDescription?.sdp ?? '';
      },
      (err) => {
        this.setStatus(err, 'err');
        this.stopSpectating();
      }
    );
  }

  private stopSpectating(): void {
    if (this.spectatingCleanup) {
      this.spectatingCleanup();
      this.spectatingCleanup = null;
    }
    if (this.spectatingPc) {
      try { this.spectatingPc.close(); } catch {}
      this.spectatingPc = null;
    }
    $('btn-stop-spectate').classList.add('hidden');
    if (this.remotePlayMode === 'none') {
      this.remoteVideo.srcObject = null;
      this.remoteVideo.classList.add('hidden');
    }
  }

  // =====================================================================
  // Ses Çıkış Cihazı Seçici (Canlı Kulaklık / Hoparlör Değiştirme)
  // =====================================================================

  private bindAudioOutputDevices(): void {
    setTrackedAudioSinkId(this.settings.audioOutputId || '');
    void this.applyAudioOutputDevice(getTrackedAudioSinkId());
    void this.populateAudioOutputSelect(false);

    $('btn-refresh-audio-out').addEventListener('click', () => void this.populateAudioOutputSelect(true));

    try {
      navigator.mediaDevices?.addEventListener?.('devicechange', () => {
        void this.populateAudioOutputSelect(false);
      });
    } catch {}
  }

  private async populateAudioOutputSelect(requestLabels: boolean): Promise<void> {
    const sel = $<HTMLSelectElement>('s-audio-out');
    if (!sel) return;
    const lang = this.settings.lang;
    sel.innerHTML = '';
    sel.add(new Option(tr(lang, 'optAudioDefault'), ''));

    if (!navigator.mediaDevices || typeof navigator.mediaDevices.enumerateDevices !== 'function') {
      sel.value = '';
      return;
    }

    try {
      let devices = await navigator.mediaDevices.enumerateDevices();
      let outputs = devices.filter((d) => d.kind === 'audiooutput');
      const hasLabels = outputs.some((d) => Boolean(d.label));
      if (requestLabels && !hasLabels && typeof navigator.mediaDevices.getUserMedia === 'function') {
        try {
          const tmp = await navigator.mediaDevices.getUserMedia({ audio: true });
          tmp.getTracks().forEach((t) => t.stop());
          devices = await navigator.mediaDevices.enumerateDevices();
          outputs = devices.filter((d) => d.kind === 'audiooutput');
        } catch {}
      }

      let idx = 1;
      for (const dev of outputs) {
        if (!dev.deviceId || dev.deviceId === 'default' || dev.deviceId === 'communications') continue;
        const label = dev.label || `${tr(lang, 'lblAudioOut')} #${idx++}`;
        sel.add(new Option(label, dev.deviceId));
      }
    } catch {}

    const target = this.settings.audioOutputId || '';
    const exists = Array.from(sel.options).some((o) => o.value === target);
    sel.value = exists ? target : '';
  }

  private async applyAudioOutputDevice(sinkId: string): Promise<void> {
    const nextSink = sinkId || '';
    setTrackedAudioSinkId(nextSink);
    try {
      if (typeof (this.remoteVideo as any).setSinkId === 'function') {
        await (this.remoteVideo as any).setSinkId(nextSink);
      }
    } catch {}
    for (const ctx of Array.from(trackedAudioContexts)) {
      try {
        if (ctx.state !== 'closed' && typeof (ctx as any).setSinkId === 'function') {
          await (ctx as any).setSinkId(nextSink);
        }
      } catch {}
    }
  }

  // =====================================================================
  // EXE Otomatik Güncelleyici (SHA-256 Doğrulamalı)
  // =====================================================================

  private isExeRuntime(): boolean {
    const mode = new URLSearchParams(window.location.search).get('mode');
    return mode === 'exe' || mode === 'web';
  }

  private bindAutoUpdater(): void {
    const checkBtn = $<HTMLButtonElement>('btn-check-update');
    const nowBtn = $<HTMLButtonElement>('btn-update-now');
    const laterBtn = $<HTMLButtonElement>('btn-update-later');
    const topPill = $<HTMLButtonElement>('btn-update-pill');
    const statusEl = $('update-settings-status');

    const applyUpdateNow = async () => {
      if (this.updateApplying) return;
      this.updateApplying = true;
      if (this.updateCountdownTimer !== null) {
        clearInterval(this.updateCountdownTimer);
        this.updateCountdownTimer = null;
      }
      const lang = this.settings.lang;
      $('update-toast').classList.remove('hidden');
      $('update-toast-desc').textContent = tr(lang, 'updApplying');
      statusEl.textContent = tr(lang, 'updApplying');
      nowBtn.disabled = true;
      laterBtn.disabled = true;
      topPill.disabled = true;
      try {
        const res = await fetch('/api/update/apply', { method: 'POST' });
        if (res.ok) {
          setTimeout(() => {
            try { window.close(); } catch {}
          }, 250);
          return;
        }
      } catch {}
      this.updateApplying = false;
      nowBtn.disabled = false;
      laterBtn.disabled = false;
      topPill.disabled = false;
    };

    nowBtn.addEventListener('click', () => void applyUpdateNow());
    topPill.addEventListener('click', () => void applyUpdateNow());
    laterBtn.addEventListener('click', () => {
      this.updateDismissed = true;
      if (this.updateCountdownTimer !== null) {
        clearInterval(this.updateCountdownTimer);
        this.updateCountdownTimer = null;
      }
      $('update-toast').classList.add('hidden');
    });

    if (!this.isExeRuntime()) {
      checkBtn.disabled = true;
      statusEl.textContent = tr(this.settings.lang, 'updWebOnly');
      return;
    }

    const startCountdownIfIdle = () => {
      if (this.updateCountdownTimer !== null || this.updateDismissed || this.updateApplying) return;
      const busy = Boolean(this.currentRom) || this.connected || this.onboardingDialog.open;
      const lang = this.settings.lang;
      if (!this.settings.autoUpdate || busy) {
        $('update-toast-desc').textContent = tr(lang, 'updReadyManual');
        return;
      }
      let secs = 5;
      const renderTick = () => {
        $('update-toast-desc').textContent = tr(this.settings.lang, 'updReadyAuto').replace('{sec}', String(secs));
      };
      renderTick();
      this.updateCountdownTimer = window.setInterval(() => {
        if (this.updateDismissed || this.currentRom || this.connected || this.onboardingDialog.open) {
          if (this.updateCountdownTimer !== null) {
            clearInterval(this.updateCountdownTimer);
            this.updateCountdownTimer = null;
          }
          $('update-toast-desc').textContent = tr(this.settings.lang, 'updReadyManual');
          return;
        }
        secs--;
        if (secs <= 0) {
          void applyUpdateNow();
        } else {
          renderTick();
        }
      }, 1000);
    };

    let kickedIdleCheck = false;
    const pollStatus = async (showUpToDateToast = false) => {
      try {
        const res = await fetch('/api/update/status', { cache: 'no-store' });
        if (!res.ok) return;
        const st = await res.json();
        const lang = this.settings.lang;

        if (st.localSha) {
          $('update-build-hash').textContent = `SHA-256: ${String(st.localSha).slice(0, 14)}…`;
        }

        if (st.state === 'idle') {
          if (!kickedIdleCheck && this.settings.autoUpdate) {
            kickedIdleCheck = true;
            void fetch('/api/update/check', { method: 'POST' }).catch(() => {});
          }
          return;
        }

        if (st.state === 'checking') {
          statusEl.textContent = tr(lang, 'updChecking');
        } else if (st.state === 'downloading') {
          statusEl.textContent = tr(lang, 'updDownloading');
          if (!this.updateDismissed) {
            $('update-toast').classList.remove('hidden');
            $('update-toast-desc').textContent = tr(lang, 'updDownloading');
            nowBtn.classList.add('hidden');
          }
        } else if (st.state === 'ready' && st.canApply) {
          statusEl.textContent = tr(lang, 'updTitle');
          nowBtn.classList.remove('hidden');
          topPill.classList.remove('hidden');
          if (st.remoteVersion) {
            topPill.textContent = `${tr(lang, 'updTopPill')} v${st.remoteVersion}`;
          }
          if (!this.updateDismissed) {
            $('update-toast').classList.remove('hidden');
            startCountdownIfIdle();
          }
        } else if (st.state === 'up-to-date') {
          statusEl.textContent = tr(lang, 'updUpToDate');
          if (showUpToDateToast) {
            this.setStatus(tr(lang, 'updUpToDate'), 'ok');
          }
        } else if (st.state === 'error') {
          statusEl.textContent = st.error ? `${tr(lang, 'updErr')} (${st.error})` : tr(lang, 'updErr');
        }

        if ((st.state === 'ready' || st.state === 'up-to-date' || st.state === 'error') && this.updatePollTimer !== null) {
          clearInterval(this.updatePollTimer);
          this.updatePollTimer = null;
          checkBtn.disabled = false;
        }
      } catch {}
    };

    const startPolling = (showUpToDateToast: boolean) => {
      if (this.updatePollTimer !== null) clearInterval(this.updatePollTimer);
      void pollStatus(showUpToDateToast);
      this.updatePollTimer = window.setInterval(() => void pollStatus(showUpToDateToast), 1200);
    };

    checkBtn.addEventListener('click', async () => {
      checkBtn.disabled = true;
      this.updateDismissed = false;
      statusEl.textContent = tr(this.settings.lang, 'updChecking');
      try {
        await fetch('/api/update/check', { method: 'POST' });
      } catch {}
      startPolling(true);
    });

    // Check promptly after boot (600ms) and keep polling until check settles!
    setTimeout(() => startPolling(false), 600);
    // Periodic check every 10 minutes during long sessions
    window.setInterval(() => {
      if (!this.settings.autoUpdate || this.updateApplying) return;
      void fetch('/api/update/check', { method: 'POST' })
        .then(() => startPolling(false))
        .catch(() => {});
    }, 600_000);
  }

  // =====================================================================
  // Dil (TR | EN), Profil Rozeti, İlk Açılış Onboarding & Tam Klavye
  // =====================================================================

  private handleWebRawKey(code: string, key: string, keyCode: number, pressed: boolean): void {
    if (this.dialog.open || this.flashLibDialog.open || this.onboardingDialog.open || this.listeningSlot) {
      return;
    }

    const remap = this.settings.webKeyRemaps.find((r) => r.from && r.to && r.from === code);
    const outCode = remap ? remap.to : code;
    const desc = remap ? codeToKeyDescriptor(outCode) : codeToKeyDescriptor(code, key, keyCode);

    // 1. Remote Play Guest: relay arbitrary keys to Host over reliable WebRTC channel
    if (this.remotePlayMode === 'guest' && this.connected) {
      this.transport.sendControl({
        type: 'REMOTE_KEY_EVENT',
        payload: { code: desc.code, key: desc.key, keyCode: desc.keyCode, pressed },
      });
      return;
    }

    // 2. Host or local WebGameCore in full-passthrough mode
    if (this.core instanceof WebGameCore && this.settings.webKeyLayout === 'full-passthrough') {
      const inIframe = document.activeElement?.tagName === 'IFRAME';
      if (!inIframe) {
        this.core.injectRawKey(desc.code, pressed, desc.key, desc.keyCode);
      }
      // Lockstep-seed online mode: also mirror full keys to peer
      if (this.connected && this.remotePlayMode === 'none') {
        this.transport.sendControl({
          type: 'REMOTE_KEY_EVENT',
          payload: { code: desc.code, key: desc.key, keyCode: desc.keyCode, pressed },
        });
      }
    }
  }

  private bindLanguageSwitch(): void {
    $('btn-profile-pill').addEventListener('click', () => this.openSettings('profile'));
  }

  private applyLanguage(): void {
    const lang = this.settings.lang;
    document.documentElement.lang = lang;
    this.bigPicture?.applyLanguage(lang);

    document.querySelectorAll<HTMLElement>('[data-i18n]').forEach((el) => {
      const k = el.dataset.i18n!;
      const txt = tr(lang, k);
      if (txt) el.textContent = txt;
    });
    document.querySelectorAll<HTMLInputElement>('[data-i18n-ph]').forEach((el) => {
      const k = el.dataset.i18nPh!;
      const txt = tr(lang, k);
      if (txt) el.placeholder = txt;
    });
    document.querySelectorAll<HTMLElement>('[data-i18n-title]').forEach((el) => {
      const k = el.dataset.i18nTitle!;
      const txt = tr(lang, k);
      if (txt) el.title = txt;
    });

    document.querySelectorAll<HTMLElement>('[data-app-lang]').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.appLang === lang);
    });
    document.querySelectorAll<HTMLElement>('[data-ob-lang]').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.obLang === lang);
    });

    if (!this.connected) {
      $('conn-text').textContent = tr(lang, 'connOffline');
    }

    const slotTitle = $('rom-slot-title');
    const slotSub = $('rom-slot-sub');
    const isWebLike = this.consoleType === 'flash' || this.consoleType === 'web';
    if (isWebLike) {
      slotTitle.textContent = tr(lang, 'slotWebTitle');
      slotSub.textContent = tr(lang, 'slotWebSub');
    } else if (this.consoleType === 'snes') {
      slotTitle.textContent = tr(lang, 'slotSnesTitle');
      slotSub.textContent = tr(lang, 'slotSnesSub');
    } else if (this.consoleType === 'gba') {
      slotTitle.textContent = tr(lang, 'slotGbaTitle');
      slotSub.textContent = tr(lang, 'slotGbaSub');
    } else if (this.consoleType === 'ps1') {
      slotTitle.textContent = tr(lang, 'slotPs1Title');
      slotSub.textContent = tr(lang, 'slotPs1Sub');
    } else {
      slotTitle.textContent = tr(lang, 'slotNesTitle');
      slotSub.textContent = tr(lang, 'slotNesSub');
    }

    this.refreshOutputs();
    this.updateWebMouseToolbar();
    this.renderBindings();
    this.renderRemaps();
    this.renderHotkeys();
    this.renderKeyLegend();
    if (this.dialog.open) this.populatePadSelect();
  }

  private updateProfileBadge(): void {
    const label = $('top-nick-label');
    const nick = this.settings.nick.trim() || (this.settings.lang === 'en' ? 'Player' : 'Oyuncu');
    label.textContent = nick;
    const av = AVATARS.find((a) => a.id === this.settings.avatarId) || AVATARS[0];
    const pp = this.settings.profilePhoto || '';

    const applyAvatarContent = (el: HTMLElement | null) => {
      if (!el) return;
      if (pp && pp.startsWith('data:image/')) {
        el.innerHTML = '';
        const img = document.createElement('img');
        img.src = pp;
        img.alt = nick;
        el.style.background = 'transparent';
        el.appendChild(img);
      } else {
        el.textContent = av.glyph;
        el.style.background = av.bg;
      }
    };

    applyAvatarContent(document.getElementById('top-avatar-glyph'));
    applyAvatarContent(document.getElementById('pp-preview'));
    const rmBtn = document.getElementById('btn-remove-pp');
    if (rmBtn) rmBtn.classList.toggle('hidden', !pp);
    const sizeHint = document.getElementById('pp-size-hint');
    if (sizeHint) {
      if (pp) {
        const kb = Math.max(1, Math.round((pp.length * 0.75) / 1024));
        sizeHint.textContent = `Sıkıştırılmış PP aktif (${kb} KB · 128×128 Discord formatı).`;
      } else {
        sizeHint.textContent = 'Otomatik sıkıştırılır (Discord PP formatı · 128×128 WebP/JPG).';
      }
    }
  }

  private bindOnboarding(): void {
    const form = $<HTMLFormElement>('ob-form');
    const nickInput = $<HTMLInputElement>('ob-nick');
    const previewChip = $('ob-preview-chip');
    const errEl = $('ob-err');

    const updatePreview = () => {
      const val = nickInput.value.trim() || (this.settings.lang === 'en' ? 'Player' : 'Oyuncu');
      previewChip.textContent = `👤 ${val} · ${this.localFakeIp || '10.64.x.y'}`;
    };

    nickInput.addEventListener('input', () => {
      errEl.textContent = '';
      updatePreview();
    });

    const obLangSel = document.getElementById('ob-lang') as HTMLSelectElement | null;
    if (obLangSel) {
      obLangSel.value = this.settings.lang;
      obLangSel.addEventListener('change', () => {
        if (!isAppLang(obLangSel.value)) return;
        this.settings.lang = obLangSel.value;
        saveSettings(this.settings);
        this.syncSettingInputs();
        this.applyLanguage();
        updatePreview();
      });
    }

    this.onboardingDialog.querySelectorAll<HTMLButtonElement>('[data-ob-theme]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const themeId = btn.dataset.obTheme || 'classic';
        this.settings.theme = themeId;
        applyTheme(themeId);
        this.onboardingDialog.querySelectorAll<HTMLElement>('[data-ob-theme]').forEach((b) => {
          b.classList.toggle('active', b.dataset.obTheme === themeId);
        });
      });
    });

    this.onboardingDialog.addEventListener('cancel', (e) => {
      if (!this.settings.profileConfigured) {
        e.preventDefault();
      }
    });

    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const chosen = nickInput.value.trim().slice(0, 20);
      if (chosen.length < 2) {
        errEl.textContent = tr(this.settings.lang, 'obErrShort');
        nickInput.focus();
        return;
      }
      this.settings.nick = chosen;
      this.settings.profileConfigured = true;
      saveSettings(this.settings);
      applyTheme(this.settings.theme);
      this.populateThemeSelect();
      this.syncSettingInputs();
      this.applyLanguage();
      this.updateProfileBadge();
      this.roomSignaler.updateNick(chosen);
      this.onboardingDialog.close();
    });
  }

  private maybeShowOnboarding(): void {
    if (this.settings.profileConfigured) return;
    const nickInput = $<HTMLInputElement>('ob-nick');
    const previewChip = $('ob-preview-chip');
    const defNick = this.settings.nick && this.settings.nick !== 'Oyuncu' ? this.settings.nick : '';
    nickInput.value = defNick;
    previewChip.textContent = `👤 ${defNick || (this.settings.lang === 'en' ? 'Player' : 'Oyuncu')} · ${this.localFakeIp || '10.64.x.y'}`;

    const obLangSel = document.getElementById('ob-lang') as HTMLSelectElement | null;
    if (obLangSel) obLangSel.value = this.settings.lang;
    this.onboardingDialog.querySelectorAll<HTMLElement>('[data-ob-theme]').forEach((b) => {
      b.classList.toggle('active', b.dataset.obTheme === this.settings.theme);
    });

    if (!this.onboardingDialog.open) {
      this.onboardingDialog.showModal();
      setTimeout(() => nickInput.focus(), 60);
    }
  }

  private bindKeyboardEnhancements(): void {
    const syncRemaps = () => {
      saveSettings(this.settings);
      if (this.core instanceof WebGameCore) {
        this.core.setKeyRemaps(this.settings.webKeyRemaps);
      }
      this.renderRemaps();
      this.renderKeyLegend();
    };

    document.querySelectorAll<HTMLButtonElement>('[data-remap-preset]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const key = btn.dataset.remapPreset || 'free';
        const preset = REMAP_PRESETS[key] ?? [];
        this.settings.webKeyRemaps = preset.map((r) => ({ ...r }));
        if (this.settings.webKeyLayout !== 'full-passthrough') {
          this.settings.webKeyLayout = 'full-passthrough';
          if (this.core instanceof WebGameCore) {
            this.core.setKeyLayout('full-passthrough');
          }
          this.syncSettingInputs();
        }
        syncRemaps();
      });
    });

    $('btn-add-remap').addEventListener('click', () => {
      this.settings.webKeyRemaps.push({ from: '', to: '' });
      saveSettings(this.settings);
      this.renderRemaps(this.settings.webKeyRemaps.length - 1);
    });

    $('btn-clear-remaps').addEventListener('click', () => {
      this.settings.webKeyRemaps = [];
      syncRemaps();
    });

    document.querySelectorAll<HTMLButtonElement>('[data-key-preset]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const preset = btn.dataset.keyPreset as 'default' | 'wasd-jk' | 'arrows-zx';
        this.input.applyKeyPreset(preset);
        this.renderBindings();
        this.renderKeyLegend();
      });
    });
  }

  private renderRemaps(autoListenIdx?: number): void {
    const host = $('remap-list');
    host.innerHTML = '';
    const lang = this.settings.lang;

    if (this.settings.webKeyRemaps.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'remap-empty';
      empty.textContent = tr(lang, 'remapEmpty');
      host.appendChild(empty);
      return;
    }

    const syncRemaps = () => {
      saveSettings(this.settings);
      if (this.core instanceof WebGameCore) {
        this.core.setKeyRemaps(this.settings.webKeyRemaps);
      }
      this.renderRemaps();
      this.renderKeyLegend();
    };

    this.settings.webKeyRemaps.forEach((rule, idx) => {
      const row = document.createElement('div');
      row.className = 'remap-row';

      const makeBtn = (field: 'from' | 'to') => {
        const btn = document.createElement('button');
        btn.type = 'button';
        const val = rule[field];
        btn.className = 'bind-slot' + (val ? '' : ' empty');
        btn.textContent = val ? formatCodeLabel(val, lang) : tr(lang, 'slotEmpty');
        btn.addEventListener('click', () => {
          this.stopListening();
          this.listeningSlot = btn;
          btn.classList.add('listening');
          btn.textContent = tr(lang, 'slotListening');
          this.input.listenForNextKey((newCode) => {
            this.listeningSlot = null;
            if (newCode === 'Delete') {
              rule[field] = '';
            } else if (newCode) {
              rule[field] = newCode;
            }
            syncRemaps();
          });
        });
        return btn;
      };

      const fromBtn = makeBtn('from');
      const arrow = document.createElement('span');
      arrow.className = 'remap-arrow';
      arrow.textContent = '→';
      const toBtn = makeBtn('to');

      const delBtn = document.createElement('button');
      delBtn.type = 'button';
      delBtn.className = 'remap-del';
      delBtn.textContent = '×';
      delBtn.title = lang === 'en' ? 'Remove rule' : 'Kuralı sil';
      delBtn.addEventListener('click', () => {
        this.settings.webKeyRemaps.splice(idx, 1);
        syncRemaps();
      });

      row.append(fromBtn, arrow, toBtn, delBtn);
      host.appendChild(row);

      if (autoListenIdx === idx) {
        setTimeout(() => fromBtn.click(), 20);
      }
    });
  }

  private renderHotkeys(): void {
    const body = $('hotkey-binds');
    body.innerHTML = '';
    const lang = this.settings.lang;

    for (const def of HOTKEY_DEFS) {
      const row = document.createElement('tr');
      const name = document.createElement('td');
      name.textContent = tr(lang, def.i18nKey);
      const cell = document.createElement('td');

      const code = this.settings.hotkeys[def.key];
      const wrap = document.createElement('span');
      wrap.className = 'slot-wrap';

      const slot = document.createElement('button');
      slot.type = 'button';
      slot.className = 'bind-slot' + (code ? '' : ' empty');
      slot.textContent = code ? formatCodeLabel(code, lang) : tr(lang, 'slotEmpty');
      slot.addEventListener('click', () => {
        this.stopListening();
        this.listeningSlot = slot;
        slot.classList.add('listening');
        slot.textContent = tr(lang, 'slotListening');
        this.input.listenForNextKey((newCode) => {
          this.listeningSlot = null;
          if (newCode === 'Delete') {
            this.settings.hotkeys[def.key] = '';
            saveSettings(this.settings);
          } else if (newCode) {
            this.settings.hotkeys[def.key] = newCode;
            saveSettings(this.settings);
          }
          this.renderHotkeys();
        });
      });

      wrap.appendChild(slot);
      if (code) {
        const clr = document.createElement('button');
        clr.type = 'button';
        clr.className = 'slot-clear';
        clr.textContent = '×';
        clr.title = lang === 'en' ? 'Clear key' : 'Tuşu temizle';
        clr.addEventListener('click', (e) => {
          e.stopPropagation();
          this.settings.hotkeys[def.key] = '';
          saveSettings(this.settings);
          this.renderHotkeys();
        });
        wrap.appendChild(clr);
      }

      cell.appendChild(wrap);
      row.append(name, cell);
      body.appendChild(row);
    }
  }

  // ---------- Tuş atama tabloları ----------

  private renderBindings(): void {
    const lang = this.settings.lang;
    const keyBody = $('key-binds');
    keyBody.innerHTML = '';
    for (const btn of BUTTONS) {
      const codes = this.input.getCodesForButton(btn.bit);
      const row = document.createElement('tr');
      const name = document.createElement('td');
      name.textContent = btn.i18nKey ? tr(lang, btn.i18nKey) : btn.label;
      const cell = document.createElement('td');
      for (let i = 0; i < 2; i++) {
        cell.appendChild(this.makeKeySlot(btn.bit, codes[i]));
      }
      row.append(name, cell);
      keyBody.appendChild(row);
    }

    const padBody = $('pad-binds');
    padBody.innerHTML = '';
    for (const btn of BUTTONS) {
      const idx = this.input.getPadButtonForBit(btn.bit);
      const row = document.createElement('tr');
      const name = document.createElement('td');
      name.textContent = btn.i18nKey ? tr(lang, btn.i18nKey) : btn.label;
      const cell = document.createElement('td');
      const slot = document.createElement('button');
      slot.type = 'button';
      slot.className = 'bind-slot' + (idx === undefined ? ' empty' : '');
      slot.textContent = idx === undefined ? '—' : PAD_BUTTON_NAMES[idx] ?? `Btn ${idx}`;
      slot.addEventListener('click', () => this.startPadListen(slot, btn.bit));
      cell.appendChild(slot);
      row.append(name, cell);
      padBody.appendChild(row);
    }
  }

  private makeKeySlot(bit: number, code: string | undefined): HTMLElement {
    const lang = this.settings.lang;
    const wrap = document.createElement('span');
    wrap.className = 'slot-wrap';

    const slot = document.createElement('button');
    slot.type = 'button';
    slot.className = 'bind-slot' + (code ? '' : ' empty');
    slot.textContent = code ? formatCodeLabel(code, lang) : tr(lang, 'slotEmpty');

    slot.addEventListener('click', () => {
      if (this.suppressSlotClick) {
        this.suppressSlotClick = false;
        return;
      }
      this.stopListening();
      this.listeningSlot = slot;
      slot.classList.add('listening');
      slot.textContent = tr(lang, 'slotListening');
      this.input.listenForNextKey((newCode) => {
        this.listeningSlot = null;
        if (newCode === 'Delete' && code) {
          this.input.unbindKey(code);
        } else if (newCode && newCode !== 'Delete') {
          this.input.rebindKey(bit, code, newCode);
        }
        this.renderBindings();
        this.renderKeyLegend();
      });
    });

    slot.addEventListener('mousedown', (e) => {
      if (this.listeningSlot !== slot) return;
      e.preventDefault();
      this.suppressSlotClick = e.button === 0;
      this.input.cancelListen();
      this.listeningSlot = null;
      this.input.rebindKey(bit, code, `Mouse${e.button}`);
      this.renderBindings();
      this.renderKeyLegend();
    });
    slot.addEventListener('contextmenu', (e) => e.preventDefault());
    wrap.appendChild(slot);

    if (code) {
      const clr = document.createElement('button');
      clr.type = 'button';
      clr.className = 'slot-clear';
      clr.textContent = '×';
      clr.title = lang === 'en' ? 'Clear key' : 'Tuşu temizle';
      clr.addEventListener('click', (e) => {
        e.stopPropagation();
        this.input.unbindKey(code);
        this.renderBindings();
        this.renderKeyLegend();
      });
      wrap.appendChild(clr);
    }

    return wrap;
  }

  private startPadListen(slot: HTMLButtonElement, bit: number): void {
    const lang = this.settings.lang;
    this.stopListening();
    if (this.input.getConnectedPads().length === 0) {
      slot.textContent = tr(lang, 'slotNoPad');
      setTimeout(() => this.renderBindings(), 1400);
      return;
    }
    this.listeningSlot = slot;
    slot.classList.add('listening');
    slot.textContent = tr(lang, 'slotPadListening');
    this.input.listenForPadButton((index) => {
      this.listeningSlot = null;
      if (index !== null) this.input.bindPadButton(index, bit);
      this.renderBindings();
    });
  }

  private stopListening(): void {
    if (this.listeningSlot) {
      this.input.cancelListen();
      this.listeningSlot = null;
    }
  }

  private renderKeyLegend(): void {
    const lang = this.settings.lang;
    const isEn = lang === 'en';
    const kbd = (labels: string[]) => labels.map((l) => `<kbd>${l}</kbd>`).join('');
    if (this.consoleType === 'web' || this.consoleType === 'flash') {
      if (this.settings.webKeyLayout === 'full-passthrough') {
        const activeRemaps = this.settings.webKeyRemaps.filter((r) => r.from && r.to);
        const remapSummary =
          activeRemaps.length > 0
            ? activeRemaps
                .slice(0, 3)
                .map((r) => `${formatCodeLabel(r.from, lang)}→${formatCodeLabel(r.to, lang)}`)
            : [isEn ? '1:1 All Keys' : '1:1 Tüm Tuşlar'];
        const rows: [string, string[]][] = [
          [isEn ? 'Keyboard' : 'Klavye', [isEn ? 'Full 100+ Keys' : 'Tam Klavye (100+ Tuş)']],
          [isEn ? 'Custom Remaps' : 'Özel Eşleme', remapSummary],
          [isEn ? 'Mouse & UI' : 'Fare & Arayüz', [isEn ? 'Single Authority (Host Toggle)' : 'Tek Yetkili (Host Devreder)']],
        ];
        $('key-legend').innerHTML = rows.map(([k, v]) => `<dt>${k}</dt><dd>${kbd(v)}</dd>`).join('');
        return;
      }

      const p1First = this.settings.webKeyLayout !== 'auto-p1-arrows';
      const spaceLbl = isEn ? 'Space' : 'Boşluk';
      const rows: [string, string[]][] = [
        [isEn ? 'P1 (Move)' : '1. Oyuncu (Yön)', p1First ? ['W', 'A', 'S', 'D'] : ['↑', '←', '↓', '→']],
        [isEn ? 'P1 (Action)' : '1. Oyuncu (Eylem)', p1First ? [spaceLbl, 'F', 'G'] : ['Enter', 'K', 'L']],
        [isEn ? 'P2 (Move)' : '2. Oyuncu (Yön)', p1First ? ['↑', '←', '↓', '→'] : ['W', 'A', 'S', 'D']],
        [isEn ? 'P2 (Action)' : '2. Oyuncu (Eylem)', p1First ? ['Enter', 'K', 'L'] : [spaceLbl, 'F', 'G']],
        [isEn ? 'Mouse & UI' : 'Fare & Arayüz', [isEn ? 'Single Authority (Host Toggle)' : 'Tek Yetkili (Host Devreder)']],
      ];
      $('key-legend').innerHTML = rows.map(([k, v]) => `<dt>${k}</dt><dd>${kbd(v)}</dd>`).join('');
      return;
    }

    const first = (bit: number) => {
      const codes = this.input.getCodesForButton(bit).filter((c) => !c.startsWith('Mouse'));
      return codes[0] ? formatCodeLabel(codes[0], lang) : '—';
    };
    const rows: [string, string[]][] = [
      [isEn ? 'D-Pad' : 'Yön', [first(RETRO_BUTTON.UP), first(RETRO_BUTTON.LEFT), first(RETRO_BUTTON.DOWN), first(RETRO_BUTTON.RIGHT)]],
      ['A / B', [first(RETRO_BUTTON.A), first(RETRO_BUTTON.B)]],
      ['X / Y', [first(RETRO_BUTTON.X), first(RETRO_BUTTON.Y)]],
      ['L1 / R1', [first(RETRO_BUTTON.L1), first(RETRO_BUTTON.R1)]],
      ['Start / Select', [first(RETRO_BUTTON.START), first(RETRO_BUTTON.SELECT)]],
      [isEn ? 'Mouse' : 'Fare', [formatCodeLabel('Mouse0', lang), formatCodeLabel('Mouse2', lang)]],
    ];
    $('key-legend').innerHTML = rows.map(([k, v]) => `<dt>${k}</dt><dd>${kbd(v)}</dd>`).join('');
  }

  private populatePadSelect(): void {
    const sel = $<HTMLSelectElement>('s-padindex');
    const pads = this.input.getConnectedPads();
    const isEn = this.settings.lang === 'en';
    sel.innerHTML = '';
    sel.add(new Option(isEn ? 'All connected gamepads' : 'Bağlı olan tüm kollar', '-1'));
    for (const p of pads) {
      sel.add(new Option(`${p.index + 1}. ${p.id.split('(')[0].trim()}`, String(p.index)));
    }
    if (this.settings.padIndex >= 0 && !pads.some((p) => p.index === this.settings.padIndex)) {
      sel.add(new Option(isEn ? `Gamepad ${this.settings.padIndex + 1} (disconnected)` : `${this.settings.padIndex + 1}. kol (bağlı değil)`, String(this.settings.padIndex)));
    }
    sel.value = String(this.settings.padIndex);
  }

  private startPadTest(): void {
    const host = $('pad-test');
    host.innerHTML = BUTTONS.map((b) => `<span class="chip" data-bit="${b.bit}">${b.short}</span>`).join('');
    const chips = Array.from(host.querySelectorAll<HTMLElement>('.chip'));
    const loop = () => {
      if (!this.dialog.open) return;
      const mask = this.input.samplePhysicalGamepadMask();
      for (const chip of chips) chip.classList.toggle('on', (mask & Number(chip.dataset.bit)) !== 0);
      this.padTestRaf = requestAnimationFrame(loop);
    };
    this.stopPadTest();
    this.padTestRaf = requestAnimationFrame(loop);
  }

  private stopPadTest(): void {
    if (this.padTestRaf !== null) cancelAnimationFrame(this.padTestRaf);
    this.padTestRaf = null;
  }

  private watchGamepads(): void {
    const update = () => {
      const pads = this.input.getConnectedPads();
      const led = $('pad-led');
      const label = $('pad-text');
      const lang = this.settings.lang;
      if (pads.length > 0) {
        led.className = 'led on';
        label.textContent = pads[0].id.split('(')[0].trim().toLowerCase().slice(0, 30) || tr(lang, 'padConnected');
      } else {
        led.className = 'led';
        label.textContent = this.settings.mouseSteer ? tr(lang, 'padSteer') : tr(lang, 'padDefault');
      }
      if (this.dialog.open) this.populatePadSelect();
    };
    window.addEventListener('gamepadconnected', update);
    window.addEventListener('gamepaddisconnected', update);
    window.setInterval(update, 1500);
    update();
  }

  private setStatus(text: string, tone: Tone = 'info'): void {
    const el = $('signal-status');
    el.textContent = text;
    el.className = 'status-line' + (tone === 'info' ? '' : ` ${tone}`);
    const ssoText = document.getElementById('sso-text');
    const ssoTitle = document.getElementById('sso-title');
    if (ssoText) ssoText.textContent = text;
    if (ssoTitle && tone === 'err') ssoTitle.textContent = 'Bağlantı Hatası';
    else if (ssoTitle && tone === 'ok') ssoTitle.textContent = 'Eşitleniyor…';
    else if (ssoTitle && !this.currentRom && this.remotePlayMode === 'none') ssoTitle.textContent = 'Odaya Bağlanılıyor…';
    this.updateStageStatusOverlay();
  }

  private updateStageStatusOverlay(forceShow = false): void {
    const ov = document.getElementById('stage-status-overlay');
    if (!ov) return;
    const hasVisual =
      Boolean(this.currentRom && this.core) ||
      (this.remotePlayMode === 'guest' && Boolean(this.remoteVideo.srcObject));
    const show = this.activeView === 'play' && (forceShow || !hasVisual);
    ov.classList.toggle('hidden', !show);
  }

  private setConnLed(state: '' | 'on' | 'wait' | 'err', text: string): void {
    $('conn-led').className = 'led' + (state ? ` ${state}` : '');
    $('conn-text').textContent = text;
    const ppDot = document.getElementById('top-pp-status');
    if (ppDot) {
      ppDot.className = 'pp-status-dot' + (state === 'wait' ? ' wait' : state === 'err' ? ' off' : '');
    }
  }

  private renderStats(stats: NetplayStats): void {
    const lang = this.settings.lang;
    const set = (id: string, text: string, tone = '') => {
      const el = $(id);
      el.textContent = text;
      el.className = tone;
    };

    if (stats.connected) {
      const pingTone = stats.pingMs < 60 ? 'good' : stats.pingMs < 120 ? 'warn' : 'bad';
      set('ro-ping', `${stats.pingMs} ms`, pingTone);
      set('ro-jitter', `${stats.jitterMs} ms`);
      const kb = ((stats.bytesSentPerSec + stats.bytesRecvPerSec) / 1024).toFixed(1);
      set('ro-traffic', `${kb} KB/s`);
      if (stats.syncStatus === 'desynced') set('ro-sync', tr(lang, 'syncDesync'), 'bad');
      else if (stats.syncStatus === 'resyncing') set('ro-sync', tr(lang, 'syncResync'), 'warn');
      else set('ro-sync', stats.lastVerifiedFrame > 0 ? tr(lang, 'syncOk') : tr(lang, 'syncWait'), stats.lastVerifiedFrame > 0 ? 'good' : '');
    } else {
      set('ro-ping', '—');
      set('ro-jitter', '—');
      set('ro-traffic', '—');
      set('ro-sync', tr(lang, 'syncSolo'));
    }
    set('ro-fps', String(stats.fps), stats.fps < 55 ? 'warn' : '');
    set('ro-frame', String(stats.currentFrame));
    const mobPing = document.getElementById('mob-hud-ping');
    if (mobPing) {
      mobPing.textContent = stats.connected
        ? `● ${stats.pingMs}ms · ${this.settings.bypassServerDirectP2P ? 'P2P' : 'Relay'}`
        : `● Solo · ${stats.fps}fps`;
    }
    set('ro-delay', `${stats.frameDelay}f`);
    set('ro-rollback', stats.rollbackCount > 0 ? `${stats.rollbackCount} · ${stats.lastRollbackDepth}f` : '0');
  }

  // =====================================================================
  // v2.4: Hybrid Concept A (Cinema Deck) + Concept B (Console Hub)
  // =====================================================================

  /**
   * Replace the stage <canvas> with a fresh element so switching between 2D (JSNES)
   * and WebGL (Libretro WASM) cores never hits HTML5 canvas context conflicts or ghost frames.
   */
  private resetStageCanvas(): void {
    const oldCanvas = this.canvas;
    const fresh = document.createElement('canvas');
    fresh.id = 'emu-canvas';
    fresh.width = 256;
    fresh.height = 240;
    if (oldCanvas.style.filter) {
      fresh.style.filter = oldCanvas.style.filter;
    }
    oldCanvas.replaceWith(fresh);
    this.canvas = fresh;
    this.screen.querySelectorAll('.web-game-frame').forEach((el) => {
      try {
        const ifr = el as HTMLIFrameElement;
        ifr.srcdoc = '';
        ifr.src = 'about:blank';
      } catch {}
      el.remove();
    });
    this.screen.querySelectorAll('.ghost-cursor').forEach((el) => el.remove());
  }

  /**
   * Completely halt and tear down any running game, emulator core, audio context,
   * remote stream, recording, or active P2P room when returning to the main menu.
   */
  private closeActiveGame(): void {
    // Cancel any in-flight async downloads or core boots & clear dedup lock so user can immediately reopen
    this.launchSeq++;
    this.romLoadSeq++;
    this.lastLaunchKey = '';
    this.lastLaunchAt = 0;

    // Stop active clip recording if running
    try {
      if (this.mediaRecorder && this.mediaRecorder.state === 'recording') {
        this.mediaRecorder.stop();
      }
    } catch {}

    // Stop WebRTC host/guest remote play stream & spectator peers
    this.stopRemotePlay(this.connected);
    this.stopSpectating();
    for (const pc of this.spectatorPcs.values()) {
      try {
        pc.close();
      } catch {}
    }
    this.spectatorPcs.clear();

    // Stop NetplayEngine loop and destroy BOTH pending (in-flight) and active emulator cores
    this.engine?.stop();
    this.engine = null;
    if (this.pendingCore) {
      try { this.pendingCore.destroy(); } catch {}
      this.pendingCore = null;
    }
    this.core?.destroy();
    this.core = null;

    // Force-close EVERY non-UI AudioContext (JSNES, RetroArch rwebaudio/AL/SDL2, Ruffle) immediately + delayed sweep
    closeAllGameAudioContexts();
    window.setTimeout(() => {
      if (!this.core && !this.pendingCore && this.activeView === 'hub') {
        closeAllGameAudioContexts();
      }
    }, 180);

    // Tear down any active online lobby / WebRTC P2P connection cleanly
    this.roomSignaler.destroy();
    if (this.connected || this.peerRomHash || this.peerFakeIp) {
      this.transport.destroy();
    }
    this.connected = false;
    this.peerRomHash = '';
    this.peerFakeIp = '';
    this.pendingSeed = null;
    this.currentRom = null;
    this.input.webGameMode = false;

    // Close game-scoped modals & overlays and reset stage UI
    if (this.saveSlotsDialog.open) this.saveSlotsDialog.close();
    this.toggleChatInput(false);
    $('chat-overlay').classList.add('hidden');
    $('btn-save-slots').classList.add('hidden');
    $<HTMLButtonElement>('btn-resync').disabled = true;
    this.remoteVideo.classList.add('hidden');
    try {
      this.remoteVideo.pause();
      this.remoteVideo.srcObject = null;
    } catch {}
    $('rom-name-label').textContent = '—';
    $('rom-size-label').textContent = '—';
    $('rom-hash-label').textContent = '—';
    this.setConnLed('', 'bağlı değil');
    this.resetStageCanvas();
    this.updateWebMouseToolbar();
  }

  private setView(view: 'hub' | 'play'): void {
    const returningToMenu =
      view === 'hub' &&
      (this.activeView === 'play' ||
        Boolean(
          this.core ||
            this.pendingCore ||
            this.engine ||
            this.currentRom ||
            this.connected ||
            this.remotePlayMode !== 'none' ||
            this.spectatingCleanup
        ));
    if (returningToMenu) {
      this.closeActiveGame();
    }

    this.activeView = view;
    const shell = $('app-shell');
    shell.classList.toggle('view-hub', view === 'hub');
    shell.classList.toggle('view-play', view === 'play');
    document.getElementById('mb-tab-hub')?.classList.toggle('active', view === 'hub' && !document.body.classList.contains('mob-tab-lobby'));
    document.getElementById('mb-tab-play')?.classList.toggle('active', view === 'play');
    if (view === 'play' && document.body.classList.contains('is-mobile')) {
      this.settings.cinemaFocus = true;
      this.applyDisplay();
    }
    this.syncTouchGamepadVisibility();
    this.updateStageStatusOverlay();
    this.bigPicture?.onViewChanged(view);
    if (view === 'hub') {
      void this.refreshHubLibrary();
      void this.refreshHubLobby();
    }
  }

  private bindV24HubAndCinema(): void {
    $('btn-logo-home').addEventListener('click', () => this.setView('hub'));

    const toggleCinema = () => {
      if (this.activeView !== 'play') this.setView('play');
      this.settings.cinemaFocus = !this.settings.cinemaFocus;
      saveSettings(this.settings);
      this.applyDisplay();
    };
    $('btn-cinema-toggle').addEventListener('click', toggleCinema);

    // Hub console filter pills & search
    document.querySelectorAll<HTMLButtonElement>('[data-hub-con]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.hubConsoleFilter = btn.dataset.hubCon || 'all';
        document.querySelectorAll('[data-hub-con]').forEach((x) => x.classList.toggle('active', x === btn));
        this.renderHubGrid();
      });
    });

    $<HTMLInputElement>('hub-search').addEventListener('input', (e) => {
      this.hubSearchQuery = (e.target as HTMLInputElement).value.trim().toLowerCase();
      this.renderHubGrid();
    });

    $('btn-hub-upload').addEventListener('click', () => $<HTMLInputElement>('rom-file-input').click());

    document.querySelectorAll<HTMLButtonElement>('[data-open-arch]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const src = btn.dataset.openArch as 'custom' | 'nes' | 'gba' | 'ps1' | 'flash';
        if (src) this.openArchiveLibrary(src);
      });
    });

    $('btn-hero-play').addEventListener('click', async () => {
      if (this.currentRom) {
        this.setView('play');
        return;
      }
      if (this.cachedHubGames.length > 0) {
        const tok = this.beginExclusiveLaunch(`hero:${this.cachedHubGames[0].hash}`);
        if (tok === null) return;
        const rom = await romCache.get(this.cachedHubGames[0].hash);
        if (tok !== this.launchSeq || !rom) return;
        await this.selectAndSyncRom(rom);
        return;
      }
      if (this.customServerGames.length > 0) {
        await this.launchCustomServerGame(this.customServerGames[0]);
        return;
      }
      $<HTMLInputElement>('rom-file-input').click();
    });

    $('btn-hero-host').addEventListener('click', async () => {
      if (!this.currentRom && this.cachedHubGames.length > 0) {
        const rom = await romCache.get(this.cachedHubGames[0].hash);
        if (rom) await this.selectAndSyncRom(rom);
      }
      this.setView('play');
      this.settings.cinemaFocus = false;
      this.applyDisplay();
      this.setPanelMode('host');
      if (this.currentRom) {
        void this.createOffer();
      } else {
        this.setStatus('Oda kurmak için önce bir oyun seç.', 'warn');
      }
    });

    $('btn-hub-lobby-refresh').addEventListener('click', () => void this.refreshHubLobby());
    $('btn-hub-go-join').addEventListener('click', () => {
      this.setView('play');
      this.settings.cinemaFocus = false;
      this.applyDisplay();
      this.setPanelMode('guest');
      setTimeout(() => $<HTMLInputElement>('txt-guest-offer-input').focus(), 40);
    });

    // Global Drag & Drop ROM loader
    let dragDepth = 0;
    const dropOverlay = $('drop-overlay');
    window.addEventListener('dragenter', (e) => {
      if (e.dataTransfer?.types?.includes('Files')) {
        dragDepth++;
        dropOverlay.classList.remove('hidden');
      }
    });
    window.addEventListener('dragover', (e) => {
      if (e.dataTransfer?.types?.includes('Files')) e.preventDefault();
    });
    window.addEventListener('dragleave', () => {
      dragDepth = Math.max(0, dragDepth - 1);
      if (dragDepth === 0) dropOverlay.classList.add('hidden');
    });
    window.addEventListener('drop', (e) => {
      dragDepth = 0;
      dropOverlay.classList.add('hidden');
      const file = e.dataTransfer?.files?.[0];
      if (!file) return;
      if ((e.target as HTMLElement | null)?.closest('#rom-slot')) return;
      e.preventDefault();
      void this.openRomFile(file);
    });

    // Ctrl+K Command Palette
    $('btn-cmd-palette').addEventListener('click', () => this.openCommandPalette());
    this.cmdPaletteDialog.addEventListener('click', (e) => {
      if (e.target === this.cmdPaletteDialog) this.cmdPaletteDialog.close();
    });
    const cmdInput = $<HTMLInputElement>('cmd-input');
    cmdInput.addEventListener('input', () => this.renderCommandResults(cmdInput.value));
    cmdInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        const first = $('cmd-results').querySelector<HTMLButtonElement>('.cmd-item');
        first?.click();
      }
    });
    window.addEventListener('keydown', (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        if (this.cmdPaletteDialog.open) this.cmdPaletteDialog.close();
        else this.openCommandPalette();
      }
    });

    // Avatar Picker, Auto-Compressed Discord-Style Profile Photo (PP) & Profile JSON Backup
    this.renderAvatarPicker();
    const ppInput = document.getElementById('pp-file-input') as HTMLInputElement | null;
    const openPpPicker = () => ppInput?.click();
    document.getElementById('btn-upload-pp')?.addEventListener('click', openPpPicker);
    document.getElementById('btn-pp-circle')?.addEventListener('click', openPpPicker);
    document.getElementById('btn-remove-pp')?.addEventListener('click', () => {
      this.settings.profilePhoto = '';
      saveSettings(this.settings);
      this.updateProfileBadge();
      this.setStatus('Profil fotoğrafı kaldırıldı.', 'ok');
    });
    ppInput?.addEventListener('change', () => {
      const f = ppInput.files?.[0];
      ppInput.value = '';
      if (!f) return;
      if (f.size > 25 * 1024 * 1024) {
        this.setStatus('Görsel 25 MB sınırını aşıyor.', 'warn');
        return;
      }
      const reader = new FileReader();
      reader.onload = () => {
        const img = new Image();
        img.onload = () => {
          const compressSquare = (px: number, mime: string, q: number): string => {
            const c = document.createElement('canvas');
            c.width = px;
            c.height = px;
            const ctx = c.getContext('2d');
            if (!ctx) return '';
            ctx.imageSmoothingEnabled = true;
            ctx.imageSmoothingQuality = 'high';
            const side = Math.min(img.width, img.height);
            const sx = Math.floor((img.width - side) / 2);
            const sy = Math.floor((img.height - side) / 2);
            ctx.drawImage(img, sx, sy, side, side, 0, 0, px, px);
            return c.toDataURL(mime, q);
          };

          // Prefer crisp WebP (fallback JPEG), iteratively compress until <= 18 KB like Discord avatars
          const testWebp = compressSquare(16, 'image/webp', 0.8);
          const mime = testWebp.startsWith('data:image/webp') ? 'image/webp' : 'image/jpeg';
          const attempts: Array<[number, number]> = [
            [128, 0.82],
            [128, 0.68],
            [128, 0.54],
            [96, 0.62],
            [96, 0.48],
          ];
          let best = '';
          for (const [px, q] of attempts) {
            best = compressSquare(px, mime, q);
            if (best && best.length <= 24_000) break; // ~18 KB raw bytes
          }
          if (!best) return;
          this.settings.profilePhoto = best;
          saveSettings(this.settings);
          this.updateProfileBadge();
          const kb = Math.max(1, Math.round((best.length * 0.75) / 1024));
          this.setStatus(`Profil fotoğrafı otomatik sıkıştırıldı (${kb} KB)!`, 'ok');
        };
        img.src = String(reader.result || '');
      };
      reader.readAsDataURL(f);
    });
    $('btn-export-profile').addEventListener('click', () => {
      const blob = new Blob([JSON.stringify(this.settings, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `mrtcade-profile-${(this.settings.nick || 'player').replace(/[^a-z0-9_-]/gi, '')}.json`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1500);
      this.setStatus('Profil & ayar yedeği indirildi (.json).', 'ok');
    });
    const impInput = $<HTMLInputElement>('profile-import-input');
    $('btn-import-profile').addEventListener('click', () => impInput.click());
    impInput.addEventListener('change', async () => {
      const f = impInput.files?.[0];
      impInput.value = '';
      if (!f) return;
      try {
        const parsed = JSON.parse(await f.text());
        if (parsed && typeof parsed === 'object') {
          this.settings = { ...this.settings, ...parsed };
          saveSettings(this.settings);
          applyTheme(this.settings.theme);
          this.syncSettingInputs();
          this.applyLanguage();
          this.updateProfileBadge();
          this.renderAvatarPicker();
          this.applyDisplay();
          this.setStatus('Profil yedeği başarıyla yüklendi!', 'ok');
        }
      } catch {
        this.setStatus('Geçersiz profil JSON dosyası.', 'err');
      }
    });

    // Play time tracker (every 30s while an active game is unpaused)
    window.setInterval(() => {
      if (this.currentRom && !this.currentRom.isBuiltIn && this.engine && !this.engine.isPaused()) {
        void romCache.addPlayTime(this.currentRom.hash, 30);
      }
    }, 30_000);

    // Initial Hub hydration & periodic live lobby refresh
    void this.refreshHubLibrary();
    void this.refreshHubLobby();
    window.setInterval(() => {
      if (this.activeView === 'hub') void this.refreshHubLobby();
    }, 10_000);
  }

  private renderAvatarPicker(): void {
    const host = document.getElementById('avatar-picker');
    if (!host) return;
    host.innerHTML = '';
    for (const av of AVATARS) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'avatar-opt' + (this.settings.avatarId === av.id ? ' active' : '');
      btn.textContent = av.glyph;
      btn.style.boxShadow = this.settings.avatarId === av.id ? `0 0 0 2px ${av.bg}` : '';
      btn.addEventListener('click', () => {
        this.settings.avatarId = av.id;
        this.settings.profilePhoto = '';
        saveSettings(this.settings);
        this.updateProfileBadge();
        this.renderAvatarPicker();
      });
      host.appendChild(btn);
    }
  }

  private async refreshHubLibrary(): Promise<void> {
    this.cachedHubGames = await romCache.listMeta();
    try {
      const serverBase = this.resolveEffectiveServerUrl() || 'https://mrtcade.online';
      this.customServerGames = await fetchCustomServerGames(serverBase);
      const countEl = document.getElementById('hub-custom-count');
      if (countEl) {
        countEl.textContent =
          this.customServerGames.length > 0
            ? `${this.customServerGames.length} özel oyun hazır · Tüm konsollar`
            : 'Tüm konsollar · Sunucu kataloğu';
      }
    } catch {}
    await this.renderHubHero();
    this.renderHubGrid();
  }

  private formatPlayTime(sec: number): string {
    if (!sec || sec < 60) return 'Yeni';
    const mins = Math.floor(sec / 60);
    if (mins < 60) return `${mins} dk oynandı`;
    return `${(mins / 60).toFixed(1)} sa oynandı`;
  }

  private async renderHubHero(): Promise<void> {
    const activeMeta = this.currentRom
      ? this.cachedHubGames.find((g) => g.hash === this.currentRom?.hash)
      : this.cachedHubGames[0];

    const heroEl = $('hub-hero');
    const titleEl = $('hub-hero-title');
    const conEl = $('hub-hero-console');
    const timeEl = $('hub-hero-time');
    const subEl = $('hub-hero-sub');
    const artEl = $('hub-hero-art');
    const savesEl = $('hub-hero-saves');

    const applyHeroCoverBackdrop = (coverUrl: string) => {
      if (coverUrl) {
        heroEl.style.setProperty('--hero-cover', `url("${coverUrl.replace(/"/g, '\\"')}")`);
        heroEl.classList.add('has-cover');
      } else {
        heroEl.style.removeProperty('--hero-cover');
        heroEl.classList.remove('has-cover');
      }
    };

    if (this.currentRom || activeMeta) {
      const name = (this.currentRom?.name || activeMeta?.name || 'mrtcade').replace(/\.(nes|sfc|smc|gba|gb|gbc|md|gen|smd|chd|pbp|iso|bin|swf|html)$/i, '');
      const con = (this.currentRom?.consoleType || activeMeta?.consoleType || 'nes').toUpperCase();
      const hash = this.currentRom?.hash || activeMeta?.hash || '';
      const matchedServer = this.customServerGames.find((g) => g.title.toLowerCase() === name.toLowerCase());
      const cover = this.currentRom?.archiveSource?.coverUrl || activeMeta?.coverUrl || matchedServer?.coverUrl || '';

      titleEl.textContent = name;
      conEl.textContent = `${con} · ${this.currentRom ? 'ŞU AN YÜKLÜ' : 'SON OYNANAN'}`;
      timeEl.textContent = this.formatPlayTime(activeMeta?.playTimeSec || 0);
      subEl.textContent = 'Kaldığın yerden devam et veya tek tıkla arkadaşın için şifreli Netplay odası kur.';
      applyHeroCoverBackdrop(cover);
      artEl.innerHTML = cover
        ? `<img src="${cover}" alt="" />`
        : `<div class="hub-hero-disc"><span>${con}</span></div>`;

      savesEl.innerHTML = '';
      if (hash) {
        const slots = await romCache.listStateSlots(hash);
        if (slots.length > 0) {
          savesEl.classList.remove('hidden');
          for (const sl of slots.slice(0, 3)) {
            const chip = document.createElement('button');
            chip.type = 'button';
            chip.className = 'hero-save-chip';
            if (sl.thumbDataUrl) {
              const img = document.createElement('img');
              img.src = sl.thumbDataUrl;
              chip.appendChild(img);
            }
            const sp = document.createElement('span');
            sp.textContent = `Slot #${sl.slot}`;
            chip.appendChild(sp);
            chip.addEventListener('click', async () => {
              if (!this.currentRom || this.currentRom.hash !== hash) {
                const rom = await romCache.get(hash);
                if (rom) await this.selectAndSyncRom(rom);
              } else {
                this.setView('play');
              }
              void this.loadFromSlot(sl.slot);
            });
            savesEl.appendChild(chip);
          }
        } else {
          savesEl.classList.add('hidden');
        }
      }
    } else if (this.customServerGames.length > 0) {
      const feat = this.customServerGames.find((g) => g.featured) || this.customServerGames[0];
      titleEl.textContent = feat.title;
      conEl.textContent = `${feat.consoleType.toUpperCase()} · ÖNE ÇIKAN`;
      timeEl.textContent = 'mrtcade Özel Kütüphane';
      subEl.textContent = feat.description || 'Tek tıkla indirip tek başına veya arkadaşınla oyna.';
      applyHeroCoverBackdrop(feat.coverUrl || '');
      artEl.innerHTML = feat.coverUrl
        ? `<img src="${feat.coverUrl}" alt="" />`
        : `<div class="hub-hero-disc"><span>${feat.consoleType.toUpperCase()}</span></div>`;
      savesEl.classList.add('hidden');
    } else {
      titleEl.textContent = 'mrtcade v2.4';
      conEl.textContent = 'NES · SNES · GBA · SEGA · PS1 · FLASH';
      timeEl.textContent = 'Hazır';
      subEl.textContent = 'Kütüphanenden bir oyun seç, pencereye ROM sürükle-bırak veya aşağıdaki açık arşivlerden tek tıkla başlat.';
      applyHeroCoverBackdrop('');
      artEl.innerHTML = '<div class="hub-hero-disc"><span>MRTCADE</span></div>';
      savesEl.classList.add('hidden');
    }
  }

  private renderHubGrid(): void {
    const grid = $('hub-grid');
    grid.innerHTML = '';
    const filter = this.hubConsoleFilter;
    const q = this.hubSearchQuery;

    type HubEntry =
      | { kind: 'local'; meta: CachedRomMeta }
      | { kind: 'server'; item: CustomServerGameItem };

    const entries: HubEntry[] = [];
    for (const meta of this.cachedHubGames) {
      const conMatch = filter === 'all' || meta.consoleType === filter || (filter === 'flash' && meta.consoleType === 'web');
      const qMatch = !q || meta.name.toLowerCase().includes(q) || meta.consoleType.includes(q);
      if (conMatch && qMatch) entries.push({ kind: 'local', meta });
    }
    for (const item of this.customServerGames) {
      const conMatch = filter === 'all' || item.consoleType === filter;
      const qMatch = !q || `${item.title} ${item.consoleType} ${item.description}`.toLowerCase().includes(q);
      if (conMatch && qMatch) entries.push({ kind: 'server', item });
    }

    $('hub-grid-count').textContent = `${entries.length} oyun`;

    if (entries.length === 0) {
      grid.innerHTML = '<div class="flib-empty" style="grid-column:1/-1;">Henüz bu filtrede oyun yok. Yukarıdan <strong>+ ROM Seç</strong> butonuna bas veya açık arşivlerden bir oyun başlat.</div>';
      return;
    }

    for (const entry of entries) {
      const card = document.createElement('div');
      card.className = 'gcard';
      card.tabIndex = 0;

      const isLocal = entry.kind === 'local';
      const con = isLocal ? entry.meta.consoleType : entry.item.consoleType;
      const title = isLocal
        ? entry.meta.name.replace(/\.(nes|sfc|smc|gba|gb|gbc|md|gen|smd|chd|pbp|iso|bin|swf|html)$/i, '')
        : entry.item.title;
      const serverCoverFallback = isLocal
        ? this.customServerGames.find((g) => g.title.toLowerCase() === title.toLowerCase())?.coverUrl
        : '';
      const cover = (isLocal ? entry.meta.coverUrl : entry.item.coverUrl) || serverCoverFallback;

      const coverDiv = document.createElement('div');
      coverDiv.className = 'gcard-cover';
      const spine = document.createElement('span');
      spine.className = `gcard-spine con-${con}`;
      coverDiv.appendChild(spine);

      const playBadge = document.createElement('span');
      playBadge.className = 'gcard-play-badge';
      playBadge.textContent = '▶';
      coverDiv.appendChild(playBadge);

      if (cover) {
        const img = document.createElement('img');
        img.src = cover;
        img.alt = title;
        img.loading = 'lazy';
        img.onerror = () => {
          img.remove();
          const m = document.createElement('span');
          m.className = 'gcard-mono';
          m.textContent = con.toUpperCase();
          coverDiv.appendChild(m);
        };
        coverDiv.appendChild(img);
      } else {
        const m = document.createElement('span');
        m.className = 'gcard-mono';
        m.textContent = con.toUpperCase();
        coverDiv.appendChild(m);
      }

      if (!isLocal) {
        const srcTag = document.createElement('span');
        srcTag.className = 'gcard-src';
        srcTag.textContent = 'SUNUCU';
        coverDiv.appendChild(srcTag);
      } else {
        const favBtn = document.createElement('button');
        favBtn.type = 'button';
        favBtn.className = 'gcard-fav' + (entry.meta.favorite ? ' on' : '');
        favBtn.textContent = entry.meta.favorite ? '★' : '☆';
        favBtn.addEventListener('click', async (ev) => {
          ev.stopPropagation();
          await romCache.toggleFavorite(entry.meta.hash);
          void this.refreshHubLibrary();
          void this.renderRecentShelf();
        });
        coverDiv.appendChild(favBtn);
      }

      const tag = document.createElement('span');
      tag.className = 'gcard-tag';
      tag.textContent = con.toUpperCase();
      coverDiv.appendChild(tag);

      const body = document.createElement('div');
      body.className = 'gcard-body';
      const tEl = document.createElement('div');
      tEl.className = 'gcard-title';
      tEl.textContent = title;
      const mEl = document.createElement('div');
      mEl.className = 'gcard-meta';
      mEl.textContent = isLocal
        ? `${(entry.meta.size / 1024).toFixed(0)} KB · ${this.formatPlayTime(entry.meta.playTimeSec)}`
        : entry.item.description || (entry.item.size > 0 ? `${(entry.item.size / 1024).toFixed(0)} KB` : 'mrtcade Özel');
      body.append(tEl, mEl);

      card.append(coverDiv, body);
      card.addEventListener('click', async () => {
        if (isLocal) {
          const tok = this.beginExclusiveLaunch(`local:${entry.meta.hash}`);
          if (tok === null) return;
          const rom = await romCache.get(entry.meta.hash);
          if (tok !== this.launchSeq || !rom) return;
          await this.selectAndSyncRom(rom);
        } else {
          await this.launchCustomServerGame(entry.item);
        }
      });
      grid.appendChild(card);
    }
  }

  private async refreshHubLobby(): Promise<void> {
    const listEl = $('hub-lobby-list');
    const metaEl = $('hub-lobby-meta');
    const base = (this.resolveEffectiveServerUrl() || 'https://mrtcade.online').replace(/\/+$/, '');
    try {
      const res = await fetch(`${base}/api/lobby`, { cache: 'no-store' });
      if (!res.ok) throw new Error('HTTP ' + res.status);
      const data = await res.json();
      this.latestLobbyRooms = Array.isArray(data.rooms) ? data.rooms : [];
      this.latestLobbyOnline = Number(data.onlinePlayers ?? 0);
      metaEl.textContent = `${this.latestLobbyOnline} çevrimiçi · ${this.latestLobbyRooms.length} oda`;
      const mobLobbyLbl = document.getElementById('mb-lobby-lbl');
      if (mobLobbyLbl) {
        mobLobbyLbl.textContent =
          this.latestLobbyRooms.length > 0 ? `Lobi (${this.latestLobbyRooms.length})` : 'Lobi';
      }

      listEl.innerHTML = '';
      if (this.latestLobbyRooms.length === 0) {
        listEl.innerHTML = '<div class="hint">Şu an açık oda yok. İlk odayı sen kur!</div>';
        return;
      }

      for (const r of this.latestLobbyRooms) {
        const card = document.createElement('div');
        card.className = 'hub-room-card';
        const top = document.createElement('div');
        top.className = 'hub-room-top';
        const game = document.createElement('div');
        game.className = 'hub-room-game';
        game.textContent = `${r.hasPassword ? '🔒 ' : ''}${r.romName}`;
        const plat = document.createElement('span');
        plat.className = 'hub-badge';
        plat.textContent = String(r.consoleType || 'NES').toUpperCase();
        top.append(game, plat);

        const pl = document.createElement('div');
        pl.className = 'hub-room-players';
        pl.textContent = r.guestNick
          ? `${r.hostNick} vs ${r.guestNick} · 2/2`
          : `${r.hostNick} · 1/2 bekliyor`;

        const btns = document.createElement('div');
        btns.className = 'hub-room-btns';
        if (r.state === 'waiting' && !r.isDemo) {
          const joinBtn = document.createElement('button');
          joinBtn.type = 'button';
          joinBtn.className = 'btn btn-accent btn-sm';
          joinBtn.textContent = 'Katıl';
          joinBtn.addEventListener('click', () => {
            this.setView('play');
            this.setPanelMode('guest');
            $<HTMLInputElement>('txt-guest-offer-input').value = r.roomCode;
            if (r.hasPassword) {
              const pw = window.prompt('Oda şifresi:') ?? '';
              $<HTMLInputElement>('txt-guest-password').value = pw;
            }
            void this.joinWithCode();
          });
          btns.appendChild(joinBtn);
        }
        if (!r.isDemo) {
          const watchBtn = document.createElement('button');
          watchBtn.type = 'button';
          watchBtn.className = 'btn btn-sm';
          watchBtn.textContent = 'İzle';
          watchBtn.addEventListener('click', () => {
            this.setView('play');
            const pw = r.hasPassword ? (window.prompt('Oda şifresi:') ?? '') : '';
            this.startSpectating(r.roomCode, pw);
          });
          btns.appendChild(watchBtn);
        }
        if (r.isDemo) {
          const demoTag = document.createElement('span');
          demoTag.className = 'hint';
          demoTag.style.margin = '0';
          demoTag.textContent = `Demo · Kod: ${r.roomCode}`;
          btns.appendChild(demoTag);
        }

        card.append(top, pl, btns);
        listEl.appendChild(card);
      }
    } catch {
      metaEl.textContent = 'Lobi erişilemedi';
    }
  }

  private renderCustomArchiveCards(items: CustomServerGameItem[]): void {
    const grid = $('flib-grid');
    grid.innerHTML = '';
    if (items.length === 0) {
      grid.innerHTML = '<div class="flib-empty">Bu kategoride özel oyun bulunamadı.</div>';
      return;
    }
    for (const item of items) {
      const card = document.createElement('button');
      card.type = 'button';
      card.className = 'fcard';
      const thumb = document.createElement('div');
      thumb.className = 'fcard-thumb';
      const fallback = document.createElement('div');
      fallback.className = 'fcard-fallback';
      fallback.innerHTML = `<span>${item.consoleType.toUpperCase()}</span>`;
      if (item.coverUrl) {
        const img = document.createElement('img');
        img.src = item.coverUrl;
        img.alt = item.title;
        img.loading = 'lazy';
        img.onerror = () => {
          img.remove();
          thumb.appendChild(fallback);
        };
        thumb.appendChild(img);
      } else {
        thumb.appendChild(fallback);
      }
      const badge = document.createElement('span');
      badge.className = 'fcard-badge';
      badge.textContent = item.consoleType.toUpperCase();
      thumb.appendChild(badge);

      const veil = document.createElement('div');
      veil.className = 'fcard-play-veil';
      veil.innerHTML = '<span class="fcard-play-pill">▶ OYNAT</span>';
      thumb.appendChild(veil);

      const info = document.createElement('div');
      info.className = 'fcard-info';
      const t = document.createElement('div');
      t.className = 'fcard-title';
      t.textContent = item.title;
      const m = document.createElement('div');
      m.className = 'fcard-meta';
      m.textContent = item.description || (item.tags.length ? item.tags.join(' · ') : 'mrtcade Özel');
      info.append(t, m);

      card.append(thumb, info);
      card.addEventListener('click', () => void this.launchCustomServerGame(item, card, thumb));
      grid.appendChild(card);
    }
  }

  private async launchCustomServerGame(
    item: CustomServerGameItem,
    card?: HTMLButtonElement,
    thumb?: HTMLDivElement
  ): Promise<void> {
    const launchTok = this.beginExclusiveLaunch(`custom:${item.id}`);
    if (launchTok === null) return;
    const statusEl = $('flib-status');
    let prog: HTMLDivElement | null = null;
    let txtEl: HTMLElement | null = null;
    let fillEl: HTMLElement | null = null;
    if (card && thumb) {
      card.classList.add('loading');
      prog = document.createElement('div');
      prog.className = 'fcard-prog';
      prog.innerHTML = `<span class="fcard-prog-txt">İndiriliyor %0</span><div class="fcard-prog-bar"><div class="fcard-prog-fill"></div></div>`;
      thumb.appendChild(prog);
      txtEl = prog.querySelector('.fcard-prog-txt');
      fillEl = prog.querySelector('.fcard-prog-fill');
    }

    try {
      this.setStatus(`"${item.title}" mrtcade özel kütüphanesinden indiriliyor…`);
      if (statusEl) statusEl.textContent = `"${item.title}" indiriliyor…`;
      const bytes = await downloadCustomGameRom(item.downloadUrl, (pct) => {
        if (txtEl) txtEl.textContent = `İndiriliyor %${pct}`;
        if (fillEl) fillEl.style.width = `${Math.max(10, pct)}%`;
      });
      if (launchTok !== this.launchSeq) {
        prog?.remove();
        card?.classList.remove('loading');
        return;
      }
      const sha256 = await computeSha256Hex(bytes);
      if (launchTok !== this.launchSeq) {
        prog?.remove();
        card?.classList.remove('loading');
        return;
      }
      const rom: RomInfo = {
        name: item.fileName || `${item.title}.${item.consoleType}`,
        size: bytes.byteLength,
        hash: sha256,
        consoleType: item.consoleType,
        data: bytes,
        archiveSource: {
          kind: 'custom-server',
          id: item.id,
          fileName: item.fileName,
          size: bytes.byteLength,
          title: item.title,
          downloadUrl: item.downloadUrl,
          coverUrl: item.coverUrl || undefined,
        },
      };
      await romCache.put(rom);
      if (this.flashLibDialog.open) this.flashLibDialog.close();
      this.roomSignaler.updateActiveGame(rom.name, rom.consoleType);
      await this.selectAndSyncRom(rom);
    } catch (err: any) {
      const msg = `"${item.title}" açılamadı: ${err?.message ?? err}`;
      this.setStatus(msg, 'err');
      if (statusEl) statusEl.textContent = msg;
      prog?.remove();
      card?.classList.remove('loading');
    }
  }

  private renderPs1ArchiveCards(): void {
    const grid = $('flib-grid');
    grid.innerHTML = '';
    if (this.flibPs1Items.length === 0) {
      grid.innerHTML = '<div class="flib-empty">Gösterilecek açık PS1 diski bulunamadı.</div>';
      return;
    }
    for (const item of this.flibPs1Items) {
      const card = document.createElement('button');
      card.type = 'button';
      card.className = 'fcard';
      const thumb = document.createElement('div');
      thumb.className = 'fcard-thumb';
      const fallback = document.createElement('div');
      fallback.className = 'fcard-fallback';
      fallback.innerHTML = '<span>PS1</span>';
      if (item.thumbUrl) {
        const img = document.createElement('img');
        img.src = item.thumbUrl;
        img.alt = item.title;
        img.loading = 'lazy';
        img.onerror = () => {
          img.remove();
          thumb.appendChild(fallback);
        };
        thumb.appendChild(img);
      } else {
        thumb.appendChild(fallback);
      }
      const badge = document.createElement('span');
      badge.className = 'fcard-badge' + (item.cachedHash ? ' cached' : '');
      badge.textContent = item.cachedHash ? 'ÖNBELLEK' : 'PS1';
      thumb.appendChild(badge);
      if (!item.cachedHash && item.downloads > 0) {
        const dl = document.createElement('span');
        dl.className = 'fcard-dl';
        dl.textContent = `↓ ${formatDownloadCount(item.downloads)}`;
        thumb.appendChild(dl);
      }
      const veil = document.createElement('div');
      veil.className = 'fcard-play-veil';
      veil.innerHTML = '<span class="fcard-play-pill">▶ OYNAT</span>';
      thumb.appendChild(veil);

      const info = document.createElement('div');
      info.className = 'fcard-info';
      const t = document.createElement('div');
      t.className = 'fcard-title';
      t.textContent = item.title;
      const m = document.createElement('div');
      m.className = 'fcard-meta';
      m.textContent = [item.creator, item.year].filter(Boolean).join(' · ') || item.id;
      info.append(t, m);

      card.append(thumb, info);
      card.addEventListener('click', () => void this.launchPs1ArchiveItem(item, card, thumb));
      grid.appendChild(card);
    }
  }

  private async launchPs1ArchiveItem(
    item: Ps1ArchiveItem,
    card: HTMLButtonElement,
    thumb: HTMLDivElement
  ): Promise<void> {
    const launchTok = this.beginExclusiveLaunch(`ps1-arch:${item.id}`);
    if (launchTok === null) return;
    const statusEl = $('flib-status');
    if (item.cachedHash) {
      const cached = await romCache.get(item.cachedHash);
      if (launchTok !== this.launchSeq) return;
      if (cached) {
        this.flashLibDialog.close();
        this.roomSignaler.updateActiveGame(cached.name, cached.consoleType);
        await this.selectAndSyncRom(cached);
        return;
      }
    }

    card.classList.add('loading');
    const prog = document.createElement('div');
    prog.className = 'fcard-prog';
    prog.innerHTML = `<span class="fcard-prog-txt">PS1 diski bulunuyor…</span><div class="fcard-prog-bar"><div class="fcard-prog-fill"></div></div>`;
    thumb.appendChild(prog);
    const txtEl = prog.querySelector('.fcard-prog-txt') as HTMLElement;
    const fillEl = prog.querySelector('.fcard-prog-fill') as HTMLElement;

    try {
      statusEl.textContent = `"${item.title}" için oynanabilir PS1 imajı aranıyor…`;
      const { fileName, size } = await resolvePlayablePs1File(item.id);
      if (launchTok !== this.launchSeq) {
        prog.remove();
        card.classList.remove('loading');
        return;
      }
      const mb = (size / (1024 * 1024)).toFixed(1);
      txtEl.textContent = `İndiriliyor %0 (${mb} MB)`;
      statusEl.textContent = `"${item.title}" indiriliyor (${mb} MB)…`;

      const bytes = await downloadPs1Disc(item.id, fileName, size, (pct) => {
        txtEl.textContent = `İndiriliyor %${pct}`;
        fillEl.style.width = `${Math.max(6, pct)}%`;
      });
      if (launchTok !== this.launchSeq) {
        prog.remove();
        card.classList.remove('loading');
        return;
      }

      txtEl.textContent = 'Hazırlanıyor…';
      const sha256 = await computeSha256Hex(bytes);
      const ext = fileName.slice(fileName.lastIndexOf('.')) || '.bin';
      const safeName = `${item.title.replace(/[\\/:*?"<>|]+/g, '').trim() || item.id}${ext}`;
      const rom: RomInfo = {
        name: safeName,
        size: bytes.byteLength,
        hash: sha256,
        consoleType: 'ps1',
        data: bytes,
        archiveSource: {
          kind: 'ps1-ia',
          id: item.id,
          fileName,
          size: bytes.byteLength,
          title: item.title,
          coverUrl: item.thumbUrl || undefined,
        },
      };
      void romCache.put(rom);
      this.flashLibDialog.close();
      this.roomSignaler.updateActiveGame(rom.name, rom.consoleType);
      await this.selectAndSyncRom(rom);
    } catch (err: any) {
      statusEl.textContent = `"${item.title}" açılamadı: ${err?.message ?? err}`;
      prog.remove();
      card.classList.remove('loading');
    }
  }

  private openCommandPalette(): void {
    const input = $<HTMLInputElement>('cmd-input');
    input.value = '';
    this.renderCommandResults('');
    if (!this.cmdPaletteDialog.open) this.cmdPaletteDialog.showModal();
    setTimeout(() => input.focus(), 20);
  }

  private renderCommandResults(rawQuery: string): void {
    const q = rawQuery.trim().toLowerCase();
    const list = $('cmd-results');
    list.innerHTML = '';

    const actions: Array<{ label: string; meta: string; run: () => void }> = [
      { label: 'Kütüphane & Canlı Lobi (Hub)', meta: 'Görünüm', run: () => this.setView('hub') },
      { label: 'Oyun Ekranı (Cinema Deck)', meta: 'Görünüm', run: () => this.setView('play') },
      { label: 'Sinema Odak Modunu Aç / Kapat', meta: 'Arayüz', run: () => { this.setView('play'); this.settings.cinemaFocus = !this.settings.cinemaFocus; saveSettings(this.settings); this.applyDisplay(); } },
      { label: 'mrtcade Özel Oyun Kütüphanesi', meta: 'Arşiv', run: () => this.openArchiveLibrary('custom') },
      { label: 'NES Homebrew Arşivi', meta: 'Arşiv', run: () => this.openArchiveLibrary('nes') },
      { label: 'GBA Homebrew Arşivi', meta: 'Arşiv', run: () => this.openArchiveLibrary('gba') },
      { label: 'PS1 Açık Arşivi (Internet Archive)', meta: 'Arşiv', run: () => this.openArchiveLibrary('ps1') },
      { label: 'Flash 100K+ Arşivi', meta: 'Arşiv', run: () => this.openArchiveLibrary('flash') },
      { label: 'Ayarlar · Ses Çıkış Cihazı', meta: 'Ayar', run: () => this.openSettings('audio') },
      { label: 'Ayarlar · Tema & Bezel', meta: 'Ayar', run: () => this.openSettings('display') },
    ];

    for (const g of this.cachedHubGames.slice(0, 12)) {
      actions.push({
        label: g.name,
        meta: `Önbellek · ${g.consoleType.toUpperCase()}`,
        run: async () => {
          const rom = await romCache.get(g.hash);
          if (rom) await this.selectAndSyncRom(rom);
        },
      });
    }
    for (const g of this.customServerGames.slice(0, 12)) {
      actions.push({
        label: g.title,
        meta: `Sunucu · ${g.consoleType.toUpperCase()}`,
        run: () => void this.launchCustomServerGame(g),
      });
    }

    const filtered = q ? actions.filter((a) => `${a.label} ${a.meta}`.toLowerCase().includes(q)) : actions.slice(0, 10);
    for (const item of filtered.slice(0, 12)) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'cmd-item';
      btn.innerHTML = `<span>${item.label}</span><small>${item.meta}</small>`;
      btn.addEventListener('click', () => {
        this.cmdPaletteDialog.close();
        item.run();
      });
      list.appendChild(btn);
    }
  }

  // =====================================================================
  // Android APK & Mobile Touch UX/UI Controller
  // =====================================================================

  private isMobileEnvironment(): boolean {
    const isCap = Boolean((window as any).Capacitor?.isNativePlatform?.());
    const isTouchUa = /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent);
    const isNarrowTouch = window.matchMedia?.('(pointer: coarse)').matches && window.innerWidth <= 980;
    return isCap || isTouchUa || isNarrowTouch;
  }

  private bindMobileApkUi(): void {
    const syncMobileClass = () => {
      const mob = this.isMobileEnvironment();
      document.body.classList.toggle('is-mobile', mob);
      if (mob && !document.body.classList.contains('mob-tab-lobby')) {
        document.body.classList.add('mob-tab-hub');
      }
      if (mob) {
        $('runtime-badge').textContent = (window as any).Capacitor?.isNativePlatform?.() ? 'APK' : 'MOBİL';
      }
      this.syncTouchGamepadVisibility();
    };

    syncMobileClass();
    window.addEventListener('resize', syncMobileClass);
    window.addEventListener('orientationchange', syncMobileClass);
    window.addEventListener('gamepadconnected', () => this.syncTouchGamepadVisibility());
    window.addEventListener('gamepaddisconnected', () => this.syncTouchGamepadVisibility());

    const setMobTab = (tab: 'hub' | 'lobby') => {
      document.body.classList.toggle('mob-tab-hub', tab === 'hub');
      document.body.classList.toggle('mob-tab-lobby', tab === 'lobby');
      this.setView('hub');
      $('mb-tab-hub').classList.toggle('active', tab === 'hub');
      $('mb-tab-play').classList.remove('active');
      $('mb-tab-lobby').classList.toggle('active', tab === 'lobby');
      if (tab === 'lobby') {
        void this.refreshHubLobby();
        if (!document.body.classList.contains('is-mobile')) {
          document.getElementById('hub-lobby-col')?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
        }
      }
    };

    $('mb-tab-hub').addEventListener('click', () => setMobTab('hub'));
    $('mb-tab-play').addEventListener('click', () => {
      document.body.classList.remove('mob-tab-lobby');
      $('mb-tab-lobby').classList.remove('active');
      this.setView('play');
    });
    $('mb-tab-lobby').addEventListener('click', () => setMobTab('lobby'));
    $('mb-tab-archives').addEventListener('click', () => this.openArchiveLibrary('custom'));
    $('mb-tab-profile').addEventListener('click', () => this.openSettings('profile'));
    $('btn-mobile-search').addEventListener('click', () => this.openCommandPalette());

    // Mobile Screen 3 Quick Relay / Direct P2P + Code Join + Native Share
    const syncMobNetToggle = () => {
      $('mob-net-relay').classList.toggle('active', !this.settings.bypassServerDirectP2P);
      $('mob-net-direct').classList.toggle('active', this.settings.bypassServerDirectP2P);
    };
    syncMobNetToggle();
    $('mob-net-relay').addEventListener('click', () => {
      this.settings.bypassServerDirectP2P = false;
      saveSettings(this.settings);
      syncMobNetToggle();
      void this.applyNetworkMode(true);
    });
    $('mob-net-direct').addEventListener('click', () => {
      this.settings.bypassServerDirectP2P = true;
      saveSettings(this.settings);
      syncMobNetToggle();
      void this.applyNetworkMode(true);
    });
    $('btn-mob-join').addEventListener('click', () => {
      const code = $<HTMLInputElement>('mob-join-code').value.trim();
      if (!code) return;
      this.setView('play');
      this.settings.cinemaFocus = true;
      this.applyDisplay();
      this.setPanelMode('guest');
      $<HTMLInputElement>('txt-guest-offer-input').value = code;
      void this.joinWithCode();
    });
    $('btn-mob-share-host').addEventListener('click', async () => {
      if (!this.currentRom && this.cachedHubGames.length > 0) {
        const rom = await romCache.get(this.cachedHubGames[0].hash);
        if (rom) await this.selectAndSyncRom(rom);
      }
      if (!this.currentRom) {
        this.openArchiveLibrary('custom');
        return;
      }
      this.setView('play');
      this.settings.cinemaFocus = true;
      this.applyDisplay();
      this.setPanelMode('host');
      void this.createOffer();
      window.setTimeout(async () => {
        const code = $<HTMLInputElement>('txt-host-offer').value.trim();
        if (!code) return;
        const url = `https://mrtcade.online/lobi?join=${encodeURIComponent(code)}`;
        if (typeof navigator.share === 'function') {
          try {
            await navigator.share({ title: 'mrtcade Netplay Odası', text: `Oda kodu: ${code}`, url });
            return;
          } catch {}
        }
        await copyText(url);
      }, 600);
    });

    // Screen 2 Mobile Floating Top HUD Pill
    $('mob-hud-back').addEventListener('click', () => {
      this.setView('hub');
      setMobTab('hub');
    });

    $('mob-hud-saves').addEventListener('click', () => $('btn-save-slots').click());
    $('mob-hud-chat').addEventListener('click', () => {
      if (this.connected) this.toggleChatInput(!this.chatOpen);
      else this.setStatus('Sohbet yalnızca arkadaşınla online maçtayken açılır.');
    });
    $('mob-hud-pad').addEventListener('click', () => {
      const tg = $('touch-gamepad');
      const nextHidden = !tg.classList.contains('hidden');
      tg.classList.toggle('hidden', nextHidden);
      $('mob-hud-pad').classList.toggle('active', !nextHidden);
    });
    $('mob-hud-drawer').addEventListener('click', () => {
      this.settings.cinemaFocus = !this.settings.cinemaFocus;
      this.applyDisplay();
    });
    document.getElementById('sso-btn-drawer')?.addEventListener('click', () => {
      this.settings.cinemaFocus = false;
      this.applyDisplay();
    });
    document.getElementById('sso-btn-back')?.addEventListener('click', () => {
      this.roomSignaler.destroy();
      this.setView('hub');
      setMobTab('lobby');
    });

    // True Multi-Touch Ergonomic Gamepad Engine
    const haptic = () => {
      if (this.settings.touchHaptics && typeof navigator.vibrate === 'function') {
        try { navigator.vibrate(10); } catch {}
      }
    };

    const tgRoot = $('touch-gamepad');
    tgRoot.querySelectorAll<HTMLButtonElement>('[data-bit]').forEach((btn) => {
      const bit = Number(btn.dataset.bit || 0);
      const activePointers = new Set<number>();
      const press = (e: PointerEvent) => {
        e.preventDefault();
        try { btn.setPointerCapture(e.pointerId); } catch {}
        if (activePointers.size === 0) haptic();
        activePointers.add(e.pointerId);
        btn.classList.add('pressed');
        this.input.setVirtualButton(bit, true);
      };
      const release = (e: PointerEvent) => {
        if (!activePointers.has(e.pointerId)) return;
        activePointers.delete(e.pointerId);
        if (activePointers.size === 0) {
          btn.classList.remove('pressed');
          this.input.setVirtualButton(bit, false);
        }
      };
      btn.addEventListener('pointerdown', press);
      btn.addEventListener('pointerup', release);
      btn.addEventListener('pointercancel', release);
      btn.addEventListener('lostpointercapture', release);
    });

    // 8-Way Smooth Sliding D-Pad
    const dpad = $('tg-dpad');
    let dpadPointer: number | null = null;
    const dirEls = {
      up: dpad.querySelector<HTMLElement>('[data-dir="up"]'),
      down: dpad.querySelector<HTMLElement>('[data-dir="down"]'),
      left: dpad.querySelector<HTMLElement>('[data-dir="left"]'),
      right: dpad.querySelector<HTMLElement>('[data-dir="right"]'),
    };
    const applyDpadPoint = (clientX: number, clientY: number) => {
      const r = dpad.getBoundingClientRect();
      const dx = clientX - (r.left + r.width / 2);
      const dy = clientY - (r.top + r.height / 2);
      const dead = r.width * 0.12;
      const dist = Math.hypot(dx, dy);
      let up = false, down = false, left = false, right = false;
      if (dist > dead) {
        const ang = Math.atan2(dy, dx) * (180 / Math.PI);
        if (ang > -157.5 && ang < -22.5) up = true;
        if (ang > 22.5 && ang < 157.5) down = true;
        if (ang > 112.5 || ang < -112.5) left = true;
        if (ang > -67.5 && ang < 67.5) right = true;
      }
      this.input.setVirtualButton(RETRO_BUTTON.UP, up);
      this.input.setVirtualButton(RETRO_BUTTON.DOWN, down);
      this.input.setVirtualButton(RETRO_BUTTON.LEFT, left);
      this.input.setVirtualButton(RETRO_BUTTON.RIGHT, right);
      dirEls.up?.classList.toggle('pressed', up);
      dirEls.down?.classList.toggle('pressed', down);
      dirEls.left?.classList.toggle('pressed', left);
      dirEls.right?.classList.toggle('pressed', right);
    };
    const clearDpad = () => {
      dpadPointer = null;
      this.input.setVirtualButton(RETRO_BUTTON.UP, false);
      this.input.setVirtualButton(RETRO_BUTTON.DOWN, false);
      this.input.setVirtualButton(RETRO_BUTTON.LEFT, false);
      this.input.setVirtualButton(RETRO_BUTTON.RIGHT, false);
      dirEls.up?.classList.remove('pressed');
      dirEls.down?.classList.remove('pressed');
      dirEls.left?.classList.remove('pressed');
      dirEls.right?.classList.remove('pressed');
    };
    dpad.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      dpadPointer = e.pointerId;
      try { dpad.setPointerCapture(e.pointerId); } catch {}
      haptic();
      applyDpadPoint(e.clientX, e.clientY);
    });
    dpad.addEventListener('pointermove', (e) => {
      if (dpadPointer !== e.pointerId) return;
      e.preventDefault();
      applyDpadPoint(e.clientX, e.clientY);
    });
    dpad.addEventListener('pointerup', (e) => { if (dpadPointer === e.pointerId) clearDpad(); });
    dpad.addEventListener('pointercancel', (e) => { if (dpadPointer === e.pointerId) clearDpad(); });
    dpad.addEventListener('lostpointercapture', () => clearDpad());
  }

  private syncTouchGamepadVisibility(): void {
    const tg = document.getElementById('touch-gamepad');
    if (!tg) return;
    const isMob = document.body.classList.contains('is-mobile');
    const inPlay = this.activeView === 'play';
    const hasPhysicalPad = this.input.getConnectedPads().length > 0;
    const shouldShow = isMob && inPlay && !hasPhysicalPad;
    tg.classList.toggle('hidden', !shouldShow);
    const padHudBtn = document.getElementById('mob-hud-pad');
    if (padHudBtn) padHudBtn.classList.toggle('active', shouldShow);
  }

  // =====================================================================
  // Steam-Style Big Picture Mode (TV / Gamepad Fullscreen)
  // =====================================================================

  private bindBigPictureMode(): void {
    this.bigPicture = new BigPictureController({
      getSettings: () => this.settings,
      updateSettings: (patch) => {
        this.settings = { ...this.settings, ...patch };
        saveSettings(this.settings);
        this.syncSettingInputs();
        for (const k of Object.keys(patch) as Array<keyof AppSettings>) {
          this.onSettingChanged(k);
        }
        this.bigPicture.applyOverscan();
      },
      getProfile: () => {
        const av = AVATARS.find((a) => a.id === this.settings.avatarId) ?? AVATARS[0];
        return {
          nick: this.settings.nick || 'Oyuncu',
          avatarGlyph: av.glyph,
          profilePhoto: this.settings.profilePhoto || '',
          online: this.connected,
        };
      },
      getCachedGames: () => this.cachedHubGames,
      getCustomGames: () => this.customServerGames,
      getLobbyRooms: () => this.latestLobbyRooms,
      getCurrentGameTitle: () => (this.currentRom?.name || 'Oyun').replace(/\.[^.]+$/, ''),
      isPlayingView: () => this.activeView === 'play',
      refreshData: async () => {
        await Promise.all([this.refreshHubLibrary(), this.refreshHubLobby()]);
      },
      launchLocalHash: async (hash, autoHost) => {
        const tok = this.beginExclusiveLaunch(`local:${hash}`);
        if (tok === null) return;
        const rom = await romCache.get(hash);
        if (tok !== this.launchSeq || !rom) return;
        await this.selectAndSyncRom(rom);
        if (tok !== this.launchSeq) return;
        if (autoHost) {
          this.settings.cinemaFocus = false;
          this.applyDisplay();
          this.setPanelMode('host');
          void this.createOffer();
        }
      },
      launchCustomGame: async (item, autoHost) => {
        await this.launchCustomServerGame(item);
        if (autoHost && this.currentRom) {
          this.settings.cinemaFocus = false;
          this.applyDisplay();
          this.setPanelMode('host');
          void this.createOffer();
        }
      },
      joinLobbyRoom: (room) => {
        this.setView('play');
        this.setPanelMode('guest');
        $<HTMLInputElement>('txt-guest-offer-input').value = room.roomCode;
        if (room.hasPassword) {
          const pw = window.prompt('Oda şifresi:') ?? '';
          $<HTMLInputElement>('txt-guest-password').value = pw;
        }
        void this.joinWithCode();
      },
      openArchive: (src) => {
        this.bigPicture.exit();
        this.openArchiveLibrary(src);
      },
      openRomPicker: () => {
        $<HTMLInputElement>('rom-file-input').click();
      },
      openSaveSlots: () => $('btn-save-slots').click(),
      takeScreenshot: () => this.takeScreenshot(),
      resetGame: () => $('btn-reset').click(),
      returnToHub: () => this.setView('hub'),
      openDesktopSettings: () => {
        this.bigPicture.exit();
        this.openSettings();
      },
    });

    if (this.settings.bpAutoGamepad && this.input.getConnectedPads().length > 0) {
      window.setTimeout(() => void this.bigPicture.enter(), 350);
    }
  }
}

window.addEventListener('DOMContentLoaded', () => {
  new Mrtcade();
});

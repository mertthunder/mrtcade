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
import { Lrps2NativeCore } from './cores/lrps2-native-core';
import { resetScoreFinder } from './speedrun/score-db';
import { initSettingsSearch } from './ui/settings-search';
import { bigPictureOsk } from './ui/big-picture-osk';
import { VirtualLanBridge } from './network/virtual-lan';
import { gdriveCloudSaves } from './storage/gdrive-cloud-saves';
import { WebGlRetroShader } from './ui/webgl-shaders';
import { openCommunityWorkshopModal, hydrateSavedWorkshopTheme } from './ui/workshop';
import { openTouchGamepadEditor, applyTouchProfileToDom, applyTouchConsoleLayout } from './ui/touch-gamepad-editor';
import { MultiPeerRoomManager } from './network/multi-peer-transport';
import { playGlobalUiSfx } from './ui/ui-sfx';
import { renderAchievementSymbol } from './ui/achievement-symbols';
import {
  isAndroidApk,
  applyAndroidScreenPrefsV33,
  consumePendingAndroidStationReturn,
  handleAndroidHardwareBack,
  onAndroidDeepLink,
  onAndroidStationReturnV33,
  requestAndroidWebViewFocus,
  setAndroidAudioFocus,
} from './mobile/android-bridge-v33';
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
import { mediaBackup } from './storage/media-backup';
import {
  buildStationCoverFallbacks,
  buildStationCoverUrl,
  formatPlaytime,
  getStationSystem,
  StationManager,
  type StationScannedGame,
  type SteamArchiveGame,
} from './station';
import { downloadManager, formatSpeed, renderDownloadListInto } from './downloads/download-manager';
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
import { detectPlatform, getClientId, startPresence } from './network/presence';
import { fetchSpeedrunComSplits, formatRunTime, readLiveGameScore, SpeedrunTimer } from './speedrun/speedrun-timer';
import { purgeLegacyScoreAddrStorage } from './speedrun/score-finder';
import { renderStageControlsPanel, syncOnScreenPadLayout, updateStageControlsLiveMask, type PlayStageSystem } from './ui/stage-controls-panel';
import { renderVisualSaveSlotsGrid } from './ui/save-slots-view';
import { deleteGameProfile, getGameProfile, saveGameProfile } from './storage/game-profiles';
import { detectGameSeries, getGameMetaTag, matchesActiveShelf, setGameMetaTag, type CompletionStatus } from './storage/game-collections';
import { renderCollectionsBar } from './ui/collections-bar';
import { DeviceSyncManager, type AccountOnlineDevice, type DeviceCatalogEntry } from './network/device-sync';
import { TournamentClient, buildTournamentWallSlots } from './tournaments/tournament-wall';
import { RetroAchievementsClient, pickBestScoreFormula, type RaGameProgress } from './retroachievements/ra-client';
import { SwanStationNativeCore } from './cores/swanstation-native-core';
import { CheatEngine } from './speedrun/cheat-ram-watch';
import { setActiveRaScoreFormula } from './speedrun/score-db';
import { CheatRamDrawerController } from './ui/cheat-ram-drawer';
import { DiscMemcardPanelController } from './ui/disc-memcard-panel';
import { RollingClipBuffer, saveMediaItem } from './storage/media-gallery';
import { MediaGalleryController } from './ui/media-gallery-view';
import {
  GhostSplitComparator,
  ReplayPlayer,
  ReplayRecorder,
  exportReplayFile,
  type MrtReplayFile,
} from './speedrun/replay-recorder';
import { LeaderboardsViewController } from './ui/leaderboards-view';
import { AccountCloudSavesClient } from './storage/cloud-saves-account';
import { detectAndroidEmulators, isRealPhysicalGamepad, TouchAutoHideController } from './mobile/android-bridge-v33';
import { canNativeCapture, codeToWinVk, getNativePadDriverStatus, SoloRemotePlayClient, SoloRemotePlayHost } from './network/solo-remote-play';
import { FlashTouchControls, type FlashPresetId } from './ui/flash-touch-controls';
import { ControllerVisualizer } from './ui/controller-visualizer';
import { onAndroidStationReturn } from './android/android-bridge';
import { NetplayEngine } from './netplay/netplay-engine';
import { PcCoreNetplaySession } from './netplay/pc-core-netplay';
import {
  closeAllGameAudioContexts,
  getTrackedAudioSinkId,
  markUiAudioContext,
  setTrackedAudioSinkId,
  trackedAudioContexts,
} from './audio-tracker';
import { BigPictureController, type BpArchiveRemoteItem } from './big-picture';
import { AccountClient, type FriendPeer, type HighScoreEntry, type MrtcadeTrophy, type MrtcadeUser, type PublicPlayerProfile } from './account/account-client';
import { P2PFriendChatManager } from './network/p2p-friend-chat';
import { SettingsGamepadNavigator } from './ui/settings-gamepad';
import { ProfileFxEngine, randomizeOutlineGen } from './ui/profile-fx';
import { PROFILE_FRAME_ART, PROFILE_TITLES, RASTER_BG_IDS, RASTER_BANNER_IDS, ProfileStudioController, renderProfileComments } from './ui/profile-studio';
import { applyMiniBgToRow, MiniProfileHoverController } from './ui/mini-profile-card';
import { PpssppNativeCore, type PpssppAdhocConfig } from './cores/ppsspp-native-core';
import { applyCropToImg, openMediaCropper } from './ui/media-cropper';
import { getPhysicalGamepads, startNativeGamepadBridge } from './input/native-gamepad-bridge';
import type { AvatarFrameGenConfig, MediaCrop, ProfileMediaCrops } from './account/account-client';
import { svgIcon, avatarIconName } from './ui/icons';
import {
  createStarterIntroTemplate,
  deleteCustomIntro,
  getAllIntroOptions,
  parseIntroUploadFile,
  saveCustomIntro,
} from './ui/intro-engine';
import {
  formatLibraryKeyHandle,
  parseLibraryKeyInput,
  resolveLibraryKey,
  type ResolvedLibraryCollection,
} from './network/library-keys';
import { bpExtra } from './bp-i18n-extra';
import {
  AppHotkeys,
  AppSettings,
  AUDIO_BUFFER_SIZES,
  hydrateSettingsFromExeDisk,
  KeyRemapRule,
  loadSettings,
  saveSettings,
  type SavedLibraryKey,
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
  { key: 'speedrunToggle', i18nKey: 'hkSpeedrunToggle' },
  { key: 'speedrunStartSplit', i18nKey: 'hkSpeedrunSplit' },
  { key: 'speedrunReset', i18nKey: 'hkSpeedrunReset' },
];

const AVATARS: { id: string; bg: string }[] = [
  { id: 'arcade', bg: '#ff6a2b' },
  { id: 'bolt', bg: '#f0bf4c' },
  { id: 'disc', bg: '#4c8bf5' },
  { id: 'star', bg: '#a3e36b' },
  { id: 'knight', bg: '#9b6bff' },
  { id: 'crown', bg: '#ec5a4a' },
  { id: 'heart', bg: '#e85d9e' },
  { id: 'omega', bg: '#26a69a' },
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
  private remotePeerGames = new Map<string, StationScannedGame[]>();
  private launchRemoteGameFn?: (hostDeviceId: string, gameId: string, title: string, remoteKind?: string) => void;

  private getCombinedStationGames(): StationScannedGame[] {
    const out: StationScannedGame[] = [...this.station.state.games];
    for (const games of this.remotePeerGames.values()) {
      for (const g of games) out.push(g);
    }
    return out;
  }

  private listeningSlot: HTMLButtonElement | null = null;
  private suppressSlotClick = false;
  private padTestRaf: number | null = null;
  private controllerVisualizer: ControllerVisualizer | null = null;
  private pcCoreNetplay: PcCoreNetplaySession | null = null;
  private vlanBridge = new VirtualLanBridge();
  private webglShader: WebGlRetroShader | null = null;
  private multiPeerRoom = new MultiPeerRoomManager({
    onPortTableChanged: (table) => this.renderStagePortManager(table),
    onVlanChannel: (dc) => this.vlanBridge.attachDataChannel(dc),
  });
  private pcCoreEmbedTimer: number | null = null;
  private pcCoreEmbedObserver: MutationObserver | null = null;
  private pcCoreEmbedDocked = true;
  private pcCoreShareStream: MediaStream | null = null;
  private pcCoreFallbackTimer: number | null = null;
  private activeScoreRace: {
    tid: string;
    matchId: string;
    game: string;
    endsAt: number;
    myTeamName: string;
    oppTeamName: string;
    lastSentAt: number;
    bestScore: number;
  } | null = null;
  private webAspect = 16 / 9;

  private screen = $('screen');
  private canvas = $<HTMLCanvasElement>('emu-canvas');
  private remoteVideo = $<HTMLVideoElement>('remote-video');
  private dialog = $<HTMLDialogElement>('settings');
  private psDlg = $<HTMLDialogElement>('settings').querySelector<HTMLElement>('.ps-dlg')!;
  private flashLibDialog = $<HTMLDialogElement>('flash-library');
  private onboardingDialog = $<HTMLDialogElement>('onboarding');
  private saveSlotsDialog = $<HTMLDialogElement>('save-slots-dialog');
  private cmdPaletteDialog = $<HTMLDialogElement>('cmd-palette');

  // v2.4.0: Hybrid Concept A (Cinema Deck) + Concept B (Console Hub) state
  private activeView: 'hub' | 'play' | 'devices' | 'archives' | 'tournaments' | 'downloads' | 'media' | 'remote' = 'hub';
  private deviceSync: DeviceSyncManager | null = null;
  private selectedSyncDeviceId = '';
  private onlineSyncDevices: AccountOnlineDevice[] = [];
  private refreshDevicesUiFn: (() => Promise<void>) | null = null;
  private openTournamentsPageFn: (() => void) | null = null;
  private openRemotePlayPageFn: (() => void) | null = null;
  private renderDownloadsPageFn: (() => void) | null = null;
  private clearSettingsSearchFn: (() => void) | null = null;
  private manualRomRequiredName = '';
  private station = new StationManager();
  private bigPicture!: BigPictureController;
  private hubConsoleFilter = 'all';
  private hubSearchQuery = '';
  private cachedHubGames: CachedRomMeta[] = [];
  private customServerGames: CustomServerGameItem[] = [];
  private latestLobbyRooms: LobbyRoomItem[] = [];
  private latestLobbyOnline = 0;

  // Unified mrtcade.online Account, Email 2FA & Friends state
  private account = new AccountClient('https://mrtcade.online');
  private accountUser: MrtcadeUser | null = null;
  private accountTrophies: MrtcadeTrophy[] = [];
  private latestFriendsList: FriendPeer[] = [];
  private p2pChat = new P2PFriendChatManager();
  private activeChatPeer: { id: string; username: string; avatarDataUrl: string } | null = null;
  private desktopSettingsPadNav = new SettingsGamepadNavigator();
  private desktopPadPrev = new Set<number>();
  private profileFx = new ProfileFxEngine();
  private profileStudio: ProfileStudioController | null = null;
  private miniCardHover = new MiniProfileHoverController((u) => this.account.resolveMediaUrl(u), (id) => { void this.openSteamProfile(id); });
  private lastPspAdhocConfig: PpssppAdhocConfig | null = null;
  private roomHeartbeatTimer: number | null = null;
  private activeHostedRoomCode = '';
  private lastRenderFps = 60;
  private hubActiveShelf = 'all';
  private hubGroupBySeries = false;
  private previewDrawerGameKey = '';
  private sessionPlayStartAt = 0;
  private activeFfFactor: 1 | 2 | 3 = 1;
  private activeGameProfileKey = '';
  private globalSettingsBackup: {
    webglShader: AppSettings['webglShader'];
    videoFilter: AppSettings['videoFilter'];
    aspect: AppSettings['aspect'];
    scanlines: boolean;
    rewindEnabled: boolean;
    runAheadFrames: 0 | 1 | 2;
  } | null = null;
  private editingMediaCrop: ProfileMediaCrops = {};
  private appAuthMode: 'login' | 'register' = 'login';
  private appOtpChallengeId = '';
  private cmdPlayerSearchSeq = 0;

  // v2.3.0: Capture, Chat, Lobby & Spectator state
  private mediaRecorder: MediaRecorder | null = null;
  private recordedChunks: Blob[] = [];
  private chatOpen = false;
  private inAppLobbyTimer: number | null = null;
  private spectatorPcs = new Map<string, RTCPeerConnection>();
  private spectatorSyncDcs = new Map<string, { dc: RTCDataChannel; ready: boolean; sending: boolean; lastResyncMs: number }>();
  private spectatingCleanup: (() => void) | null = null;
  private spectatingPc: RTCPeerConnection | null = null;
  private spectateSyncActive = false;
  private spectateSyncRafId: number | null = null;
  private spectateSyncFrame = 0;
  private spectateInputQueue = new Map<number, { p1: number; p2: number }>();

  // Unified Archive Library state (Custom Server, NES, GBA, PS1, Flash, or mounted 'key:...')
  private flibMode: string = 'custom';
  private flibLoadedModes: Record<string, boolean> = {
    custom: false,
    nes: false,
    gba: false,
    ps1: false,
    flash: false,
  };
  private mountedLibraries: ResolvedLibraryCollection[] = [];
  private psClockTimer: number | null = null;
  private flibCategory = 'all';
  private flibQuery = '';
  private flibPage = 1;
  private flibTotal = 0;
  private flibNesPageTotal = 1;
  private flibItems: FlashArchiveItem[] = [];
  private flibNesItems: NesArchiveItem[] = [];
  private flibPs1Items: Ps1ArchiveItem[] = [];
  private flibSteamItems: SteamArchiveGame[] = [];
  private flibSteamLetter = '';
  private flibSteamLimit = 60;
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
  private speedrun = new SpeedrunTimer();
  private speedrunHudTimer: number | null = null;
  private liveScoreTimer: number | null = null;
  private liveScoreBootAt = 0;
  private lastRamSnapAt = 0;
  private lastScoreSyncAt = 0;
  private previewDrawerSeq = 0;
  private previewHoverTimer: number | null = null;
  private previewDrawerMuted = false;
  private previewDrawerPlayFn: (() => void) | null = null;
  private previewDrawerDownloadFn: (() => void) | null = null;
  private previewDrawerHostFn: (() => void) | null = null;
  private sentAchEvents = new Set<string>();
  private achToastQueue: Array<{ id?: string; icon?: string; name: string; desc: string; xp?: number; tier?: string }> = [];
  private achToastBusy = false;
  private konamiSeq: string[] = [];
  private tournaments = new TournamentClient('https://mrtcade.online', () => this.account.getToken());
  private raClient = new RetroAchievementsClient('https://mrtcade.online');
  private cheatEngine = new CheatEngine();
  private rollingClip = new RollingClipBuffer();
  private cheatRamDrawer: CheatRamDrawerController | null = null;
  private discMcPanel: DiscMemcardPanelController | null = null;
  private mediaGallery: MediaGalleryController | null = null;
  private currentPs1DiskPath = '';
  private replayRecorder = new ReplayRecorder();
  private replayPlayer = new ReplayPlayer();
  private ghostComparator = new GhostSplitComparator();
  private lastReplayFile: MrtReplayFile | null = null;
  private leaderboardsView: LeaderboardsViewController | null = null;
  private accountCloudClient = new AccountCloudSavesClient();
  private touchAutoHide = new TouchAutoHideController();
  private mobileOverlayManualState: 'auto' | 'shown' | 'hidden' = 'auto';
  private flashTouch = new FlashTouchControls({
    onKey: (code, pressed, key, keyCode) => {
      if (this.core instanceof WebGameCore) {
        this.core.injectRawKey(code, pressed, key, keyCode);
      }
      this.input.handleExternalKey(code, pressed, key, keyCode);
    },
  });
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
    startPresence(() => this.resolveEffectiveServerUrl(), () => this.account.getToken() || '');
    this.bindScreen();
    this.bindVirtualPad();
    this.bindSettingsDialog();
    this.bindSettingInputs();
    this.bindStoragePanel();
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
    this.roomSignaler.onPeerLeft = (peerRole, reason) => {
      if (this.connected || this.activeHostedRoomCode) {
        this.onPeerDisconnected(
          peerRole === 'host' ? 'Host left the lobby' : 'Guest left the lobby',
          peerRole
        );
      }
      void reason;
    };
    window.addEventListener('pagehide', () => {
      if (this.connected) this.transport.gracefulLeave('page_closed');
      if (this.activeHostedRoomCode || this.connected) {
        this.roomSignaler.sendLeaveRoom(this.activeHostedRoomCode || undefined);
      }
    });
    this.bindAudioOutputDevices();
    this.bindV24HubAndCinema();
    this.bindAccountAndFriends();
    this.bindIntroControls();
    this.bindLibraryKeys();
    this.bindStationPanel();
    this.bindMobileApkUi();
    this.bindBigPictureMode();
    // Instant Big Picture entry before async hydration when bpAlwaysStart is already set locally
    const hasEarlyJoin = new URLSearchParams(window.location.search).has('join');
    if (this.settings.bpAlwaysStart && this.settings.profileConfigured && !hasEarlyJoin) {
      void this.bigPicture.enter();
    }
    this.bindSpeedrunHud();
    this.bindTournamentsUi();
    this.bindRetroAchievementsUi();
    this.bindKonamiDetector();
    this.bindRemotePlay();
    this.bindPcCoresUi();
    this.bindAndroidErgonomics();
    this.bindNormalModeRail();
    this.bindDownloadsModal();

    this.populateThemeSelect();
    this.populateIntroSelect();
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
    // Re-render library & Big Picture whenever Steam playtime sync or Station scan finishes
    this.station.subscribe(() => {
      this.renderHubGrid();
      if (this.bigPicture?.isActive()) this.bigPicture.renderCurrentTab();
    });
    // Unified live Downloads tracker is bound in constructor; attach Station callback here.
    downloadManager.bindStation(this.station, (completedAppId) => {
      // Refresh owned Steam list & Station installed games when a Steam download finishes!
      const hit = this.flibSteamItems.find((g) => g.appId === completedAppId);
      if (hit) hit.installed = true;
      void this.station.scanAll();
      if (this.flibMode === 'steam' && this.flashLibDialog.open) {
        this.renderSteamArchiveCards();
      }
    });
    // Stage 1: Fast local-only hydration (disk prefs, media cache, scanned Station games) — never waits on internet
    await Promise.all([this.hydrateExePrefs(), mediaBackup.load(), this.station.load()]);
    this.maybeShowOnboarding();
    const hasJoinParam = new URLSearchParams(window.location.search).has('join');
    const shouldAutoBp =
      this.settings.bpAlwaysStart &&
      !this.onboardingDialog.open &&
      !hasJoinParam &&
      !this.bigPicture?.isActive();

    if (shouldAutoBp) {
      // Enter Big Picture immediately with local games already loaded
      void this.bigPicture.enter();
    } else {
      document.documentElement.classList.remove('bp-autoboot-cover');
    }

    // Render local library right away from IndexedDB + Station without waiting for remote APIs
    void romCache.listMeta().then((local) => {
      this.cachedHubGames = local;
      this.renderHubGrid();
      if (this.bigPicture?.isActive()) this.bigPicture.renderCurrentTab();
    });

    // Stage 2: Fire all remote network refreshes concurrently in background (zero boot stall)
    void Promise.all([
      this.refreshAccountState(),
      this.hydrateLibraryKeys(),
      this.initServerSessionAndQueryParams(),
      this.refreshHubLibrary(),
    ]).then(() => {
      this.renderHubGrid();
      if (this.bigPicture?.isActive()) this.bigPicture.renderCurrentTab();
    });
  }

  private async hydrateExePrefs(): Promise<void> {
    const restored = await hydrateSettingsFromExeDisk();
    void this.syncHighScoresWithDisk();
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

  /** Signaling URL used for room codes, live lobby & accounts (works even in Direct P2P mode). */
  private resolveSignalingServerUrl(): string {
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

  private resolveEffectiveServerUrl(): string {
    if (this.settings.bypassServerDirectP2P) return '';
    return this.resolveSignalingServerUrl();
  }

  private updateVirtualIpDisplay(): void {
    const el = document.getElementById('net-virtual-ip-val');
    if (!el) return;
    if (this.settings.bypassServerDirectP2P) {
      el.textContent = tr(this.settings.lang, 'pillDirectP2p');
      el.classList.add('direct');
    } else {
      el.textContent = this.localFakeIp || '—';
      el.classList.remove('direct');
    }
  }

  private async applyNetworkMode(announce = false): Promise<void> {
    const quick = $<HTMLInputElement>('chk-direct-p2p-quick');
    quick.checked = this.settings.bypassServerDirectP2P;

    const sigUrl = this.resolveSignalingServerUrl();
    this.account.setBaseUrl(sigUrl);
    if (this.settings.bypassServerDirectP2P) {
      this.localFakeIp = '';
      // Keep room code signaling active so Mobile <-> PC Direct P2P still finds rooms by code!
      this.roomSignaler.setServerUrl(sigUrl);
      this.transport.configureNetwork({
        iceServers: [],
        privacyMode: 'direct-p2p',
        fakeIp: '',
      });
      this.updateVirtualIpDisplay();
      if (announce) {
        this.setStatus(tr(this.settings.lang, 'statusDirectP2pOn'), 'ok');
      }
      return;
    }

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
        this.updateVirtualIpDisplay();
        if (announce) {
          this.setStatus(`${tr(this.settings.lang, 'statusRelayOn')}`, 'ok');
        }
        return;
      }
    }

    this.updateVirtualIpDisplay();
    if (announce) {
      this.setStatus(tr(this.settings.lang, 'statusServerFallback'));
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
      switchTxt.textContent = tr(this.settings.lang, 'btnOpenBrowser');

      const sendPing = () => {
        fetch('/api/ping', { method: 'POST' }).catch(() => { });
      };
      sendPing();
      window.setInterval(sendPing, 2500);
      window.addEventListener('pagehide', () => {
        try {
          navigator.sendBeacon('/api/close');
        } catch { }
      });

      switchBtn.addEventListener('click', () => {
        fetch('/api/open-browser', { method: 'POST' })
          .then(() => this.setStatus('Varsayılan tarayıcıda açıldı.', 'ok'))
          .catch(() => window.open(window.location.href.replace('mode=exe', 'mode=web'), '_blank'));
      });
    } else if (isExeHost && params.get('mode') === 'web') {
      badge.textContent = 'WEB · EXE';
      switchTxt.textContent = tr(this.settings.lang, 'btnOpenAppWin');
      const sendPing = () => {
        fetch('/api/ping', { method: 'POST' }).catch(() => { });
      };
      sendPing();
      window.setInterval(sendPing, 2500);

      switchBtn.addEventListener('click', () => {
        fetch('/api/open-app-window', { method: 'POST' })
          .then(() => this.setStatus('Masaüstü uygulama penceresi açıldı.', 'ok'))
          .catch(() => { });
      });
    } else {
      badge.textContent = 'WEB';
      switchTxt.textContent = tr(this.settings.lang, 'btnOpenAppWin');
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
      ps2: 'PS2 · PCSX2 (PC)',
      xbox: 'XBOX · XEMU (PC)',
      n64: 'N64 · EXPERIMENTAL',
      psp: 'PSP · EXPERIMENTAL',
      dc: 'DREAMCAST · EXPERIMENTAL',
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
    applyTouchConsoleLayout(document.getElementById('touch-gamepad'), type);
    applyTouchProfileToDom(document.getElementById('touch-gamepad'), type);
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
    else if (ext === 'n64' || ext === 'z64' || ext === 'v64') type = 'n64';
    else if (ext === 'cso') type = 'psp';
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
    void this.refreshPspAdhocCard();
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

    if (this.role === 'guest' && this.peerRomHash) {
      if (rom.hash === this.peerRomHash) {
        this.manualRomRequiredName = '';
        document.getElementById('sso-btn-pick-rom')?.classList.add('hidden');
        this.engine?.setPaused(true);
        this.transport.sendControl({ type: 'ROM_HAVE', payload: { sha256: rom.hash } });
        this.setStatus(
          tr(this.settings.lang, 'statusManualRomMatched').replace('{name}', rom.name),
          'ok'
        );
        return;
      }
      if (this.manualRomRequiredName) {
        this.engine?.setPaused(true);
        this.setStatus(
          tr(this.settings.lang, 'statusManualRomMismatch')
            .replace('{expected}', this.manualRomRequiredName)
            .replace('{actual}', rom.name),
          'warn'
        );
        document.getElementById('sso-btn-pick-rom')?.classList.remove('hidden');
        this.updateStageStatusOverlay(true);
        return;
      }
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
    const stream = await webCore.captureGameStream(this.settings.rpFps || 60);
    if (stream && this.remotePlayMode === 'host') {
      await this.transport.publishHostStream(stream, {
        maxBitrateMbps: this.settings.rpBitrateMbps || 6,
        maxFramerate: this.settings.rpFps || 60,
      });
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

  private async startPcCoreHostStream(rom: RomInfo): Promise<void> {
    if (!this.connected || this.role !== 'host') return;
    this.remotePlayMode = 'host';
    this.transport.sendControl({
      type: 'REMOTE_PLAY_START',
      payload: {
        romName: rom.name,
        consoleType: rom.consoleType,
        mouseAuthority: 'host',
        port: 1, // Player 2 (0-indexed Libretro port 1; supports ports 1..3 = P2..P4)
      },
    });
    this.setStatus(
      `Starting ${rom.consoleType.toUpperCase()} WAN Host-Stream (60fps + Port 2/3/4 direct input)…`,
      'info'
    );
    let stream: MediaStream | null = null;
    if (this.core instanceof Lrps2NativeCore) {
      stream = this.core.captureHostMediaStream(this.settings.rpFps || 60);
    } else {
      stream = await this.ensurePcCoreScreenShareStream(false);
    }
    if (stream && this.connected) {
      await this.transport.publishHostStream(stream, {
        maxBitrateMbps: Math.max(4, this.settings.rpBitrateMbps || 8),
        maxFramerate: this.settings.rpFps || 60,
      });
      this.setStatus(
        `${rom.name} (${rom.consoleType.toUpperCase()}) WAN Host-Stream live — 0% desync · Port 2/3/4 direct input!`,
        'ok'
      );
    } else {
      this.setStatus(
        `${rom.name} connected (direct input active; Host video stream unavailable on this host).`,
        'warn'
      );
    }
  }

  private enterRemotePlayAsGuest(payload: { romName: string; consoleType: ConsoleType; mouseAuthority: MouseAuthority; port?: number }): void {
    this.stopRemotePlay(false);
    this.engine?.stop();
    this.engine = null;
    this.core?.destroy();
    this.core = null;

    this.remotePlayMode = 'guest';
    this.mouseAuthority = payload.mouseAuthority === 'guest' ? 'guest' : 'host';
    this.consoleType = payload.consoleType || 'flash';
    const isPcHeavy = this.consoleType === 'ps2' || this.consoleType === 'xbox';
    const assignedPort = Math.max(1, Math.min(3, Number(payload.port ?? 1) || 1));
    this.input.webGameMode = !isPcHeavy;
    this.remotePlayFrameCount = 0;
    this.remotePlayFpsCounter = 0;
    this.remotePlayLastStatsMs = performance.now();
    this.guestVideoMouse = { ...EMPTY_MOUSE_STATE, active: true };
    this.guestVideoHeldButtons = 0;
    this.guestVideoLatchedButtons = 0;

    this.setConsole(this.consoleType);
    $('rom-name-label').textContent = (payload.romName || 'Canlı Oyun').replace(/\.[^.]+$/, '');
    $('rom-size-label').textContent = isPcHeavy ? `WAN Host-Stream · P${assignedPort + 1}` : 'Canlı Yayın';
    $('rom-hash-label').textContent = isPcHeavy ? `PORT-${assignedPort + 1}` : 'REMOTE-PLAY';

    this.remoteVideo.classList.remove('hidden');
    this.remoteVideo.volume = this.effectiveVolume();
    this.remoteVideo.muted = this.settings.muted;
    this.bindGuestVideoMouseCapture();
    this.updateWebMouseToolbar();

    this.setStatus(
      isPcHeavy
        ? `"${payload.romName}" ${this.consoleType.toUpperCase()} WAN Host-Stream connected (Player ${assignedPort + 1} · 0% desync)!`
        : `"${payload.romName}" Host yayınına bağlandı (%0 desync)!`,
      'ok'
    );

    let lastPcSig = '';
    let lastPcSentAt = 0;
    const quantizeAxis = (v: number): number => {
      if (!Number.isFinite(v) || Math.abs(v) < 0.12) return 0;
      return Math.max(-32767, Math.min(32767, Math.round(v * 32767)));
    };

    const guestLoop = (now: number) => {
      if (this.remotePlayMode !== 'guest' || !this.connected) return;

      if (isPcHeavy) {
        let mask = this.input.sampleLocalInput();
        let lx = 0;
        let ly = 0;
        let rx = 0;
        let ry = 0;
        try {
          const pads = typeof navigator.getGamepads === 'function' ? navigator.getGamepads() : null;
          const gp = pads ? Array.from(pads).find((p): p is Gamepad => Boolean(p && p.connected)) : undefined;
          if (gp) {
            const pressed = (i: number) => Boolean(gp.buttons?.[i]?.pressed || (gp.buttons?.[i]?.value ?? 0) > 0.35);
            let gpMask = 0;
            if (pressed(0)) gpMask |= 1;
            if (pressed(2)) gpMask |= 2;
            if (pressed(8)) gpMask |= 4;
            if (pressed(9)) gpMask |= 8;
            if (pressed(12)) gpMask |= 16;
            if (pressed(13)) gpMask |= 32;
            if (pressed(14)) gpMask |= 64;
            if (pressed(15)) gpMask |= 128;
            if (pressed(1)) gpMask |= 256;
            if (pressed(3)) gpMask |= 512;
            if (pressed(4)) gpMask |= 1024;
            if (pressed(5)) gpMask |= 2048;
            if (pressed(6)) gpMask |= 4096;
            if (pressed(7)) gpMask |= 8192;
            if (pressed(10)) gpMask |= 16384;
            if (pressed(11)) gpMask |= 32768;
            mask |= gpMask;
            if (gp.axes) {
              lx = quantizeAxis(gp.axes[0] ?? 0);
              ly = quantizeAxis(gp.axes[1] ?? 0);
              rx = quantizeAxis(gp.axes[2] ?? 0);
              ry = quantizeAxis(gp.axes[3] ?? 0);
            }
          }
        } catch { }
        const sig = `${mask}:${lx}:${ly}:${rx}:${ry}`;
        if (sig !== lastPcSig || now - lastPcSentAt >= 65) {
          lastPcSig = sig;
          lastPcSentAt = now;
          this.transport.sendControl({
            type: 'PC_CORE_INPUT',
            payload: { port: assignedPort, mask, lx, ly, rx, ry },
          });
        }
      } else {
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
      }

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
        this.remoteVideo.play().catch(() => { });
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
          try { this.remoteVideo.requestPointerLock?.(); } catch { }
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
      this.remoteVideo.play().catch(() => { });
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
    this.manualRomRequiredName = '';
    document.getElementById('sso-btn-pick-rom')?.classList.add('hidden');
    this.peerRomHash = rom.hash;
    void romCache.put(rom);
    this.setView('play');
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

    // PS1 / NES / SNES / GBA / SEGA: reload cleanly, grab Frame-0 savestate, push to Guest
    await this.loadRom(this.currentRom, true);
    this.engine?.setPaused(true);
    let stateBytes: Uint8Array = new Uint8Array(0);
    try {
      stateBytes = await this.core.saveStateAsync();
    } catch (err) {
      console.warn('Frame-0 saveState fallback:', err);
    }
    if (stateBytes.byteLength > 0) {
      this.setStatus(`0. Kare bellek durumu (${(stateBytes.byteLength / 1024).toFixed(0)} KB) karşıya aktarılıyor…`);
      await this.transport.sendSaveState(0, stateBytes, true);
      try {
        await this.engine!.applySynchronizedState(0, stateBytes);
      } catch (err) {
        console.warn('Host applySynchronizedState fallback:', err);
      }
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
      try { this.pendingCore.destroy(); } catch { }
      this.pendingCore = null;
    }
    this.core?.destroy();
    this.core = null;
    closeAllGameAudioContexts();
    this.resetStageCanvas();

    this.currentRom = rom;
    this.setConsole(rom.consoleType);
    const cleanRomTitle = rom.name.replace(/\.[^.]+$/, '');
    this.syncDiscordPresence(
      `Playing ${cleanRomTitle}`,
      `${rom.consoleType.toUpperCase()} · ${connected ? 'Online Netplay (2P)' : 'Solo'}`,
      true
    );
    $('rom-name-label').textContent = cleanRomTitle;
    $('rom-size-label').textContent =
      rom.size > 1024 * 1024 ? `${(rom.size / 1048576).toFixed(1)} MB` : `${(rom.size / 1024).toFixed(1)} KB`;
    $('rom-hash-label').textContent = shortHash(rom.hash);

    const serverBase = this.resolveEffectiveServerUrl().replace(/\/+$/, '');
    const customRuffleUrl = serverBase ? `${serverBase}/ruffle/ruffle.js` : '';

    let nextCore: EmulatorCore | null = null;

    if (rom.consoleType === 'nes') {
      const preferLibretro = this.settings.nesCoreEngine === 'libretro' || /tetris/i.test(rom.name || '');
      if (preferLibretro) {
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
        try {
          await jsCore.init(this.canvas);
          await jsCore.loadRom(rom);
          if (loadSeq !== this.romLoadSeq) {
            jsCore.destroy();
            if (this.pendingCore === jsCore) this.pendingCore = null;
            return;
          }
          nextCore = jsCore;
        } catch (jsErr) {
          jsCore.destroy();
          if (this.pendingCore === jsCore) this.pendingCore = null;
          if (loadSeq !== this.romLoadSeq) return;
          console.warn('JSNES ROM hatası, Libretro FCEUmm yedeğine geçiliyor:', jsErr);
          const libCore = new LibretroWasmCore({
            system: 'nes',
            volume: this.effectiveVolume(),
            soloNativeLoop: !connected,
          });
          this.pendingCore = libCore;
          await libCore.init(this.canvas);
          await libCore.loadRom(rom);
          if (loadSeq !== this.romLoadSeq) {
            libCore.destroy();
            if (this.pendingCore === libCore) this.pendingCore = null;
            return;
          }
          nextCore = libCore;
        }
      }
    } else if (rom.consoleType === 'snes' || rom.consoleType === 'gba' || rom.consoleType === 'sega' || rom.consoleType === 'n64') {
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
        const errMsg = String(err?.message ?? err);
        if (errMsg.includes('HTML/error page') && rom.hash) {
          await romCache.remove(rom.hash).catch(() => { });
          void this.refreshHubLibrary();
          this.setStatus('Bozuk önbellek temizlendi — oyuna tekrar tıklayarak temiz ROM dosyasını indirebilirsiniz.', 'warn');
          return;
        }
        this.setStatus(`${rom.consoleType.toUpperCase()} oyunu açılamadı: ${errMsg}`, 'err');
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
        onShiftTab: () => this.bigPicture?.toggleInGameOverlayFromExternal(),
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
      const hasTauriPs1 = typeof (window as any).__TAURI_INTERNALS__?.invoke === 'function';
      if (!connected && this.settings.ps1NativeSwanStation && hasTauriPs1 && this.currentPs1DiskPath) {
        try {
          const st = await SwanStationNativeCore.getStatus();
          if (st?.installed) {
            const swan = new SwanStationNativeCore(this.effectiveVolume(), this.settings.ps1SwanStationUpscale || 2);
            swan.setRomPath(this.currentPs1DiskPath);
            this.pendingCore = swan;
            await swan.init(this.canvas);
            if (loadSeq !== this.romLoadSeq) {
              swan.destroy();
              if (this.pendingCore === swan) this.pendingCore = null;
              return;
            }
            await swan.loadRom(rom);
            if (loadSeq !== this.romLoadSeq) {
              swan.destroy();
              if (this.pendingCore === swan) this.pendingCore = null;
              return;
            }
            nextCore = swan;
            $('console-plate').textContent = 'PS1 · NATIVE SWANSTATION';
          }
        } catch (err: any) {
          if (this.pendingCore) {
            try { this.pendingCore.destroy(); } catch {}
            this.pendingCore = null;
          }
          this.setStatus(`Native SwanStation unavailable (${err?.message || err}) — falling back to WASM core.`, 'warn');
        }
      }
      if (!nextCore) {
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
    this.engine.onFrameStepped = (frame, p1, p2) => {
      this.broadcastSpectatorInput(frame, p1, p2);
      updateStageControlsLiveMask(p1);
      if (this.core && this.currentRom) {
        this.cheatEngine.applyFrame(this.core, this.currentRom.hash, this.isCheatSoloAllowed());
        if (!this.statsConnectedSafe() && this.replayRecorder.isRecording()) {
          this.replayRecorder.recordFrame(frame, p1, p2);
        }
      }
      if (this.settings.speedrunTimer && this.core) {
        this.speedrun.onFrame(this.core, Boolean(this.engine?.isPaused()));
      }
    };
    this.sessionPlayStartAt = Date.now();
    this.activeFfFactor = 1;
    this.applyPerGameProfileForRom(rom.hash);
    this.engine.setRewindEnabled(this.settings.rewindEnabled && !connected && !this.settings.raHardcore);
    this.engine.setRunAheadFrames(connected ? 0 : (this.settings.runAheadFrames || 0));
    this.engine.start(connected);
    this.syncRetroToolbarVisibility();
    this.renderKeyLegend();
    resetScoreFinder(rom.hash);
    this.speedrun.attachGame(rom.hash, rom.name, rom.consoleType, this.core.targetFps ?? 60);
    if (this.settings.speedrunTimer) {
      this.speedrun.start();
      this.startSpeedrunHudLoop();
    }
    this.startLiveScoreWatcher();
    this.reportAchievementEvent('', rom.name.replace(/\.[^.]+$/, ''), rom.consoleType);
    if (this.settings.scanlines && this.settings.bezel && this.settings.bezel !== 'none') {
      this.reportAchievementEvent('sec_crt_nostalgic');
    }
    this.startRollingClipIfEnabled();
    if (!connected && !isWebLike) {
      this.replayRecorder.start(rom.hash, rom.name, rom.consoleType);
      this.touchAutoHide.setMode(this.settings.touchPadMode);
      syncOnScreenPadLayout(rom.consoleType as PlayStageSystem);
      applyTouchProfileToDom(document.getElementById('touch-gamepad'), rom.consoleType);
    }
    if (this.settings.raEnabled && this.settings.raUsername && this.settings.raApiKey && rom.consoleType !== 'flash') {
      this.raClient.setBaseUrl(this.resolveEffectiveServerUrl() || 'https://mrtcade.online');
      const raUser = this.settings.raUsername;
      const raKey = this.settings.raApiKey;
      void this.raClient.loadGameForRom(rom.data, rom.consoleType, raUser, raKey).then((g) => {
        if (g) {
          this.setStatus(
            `RetroAchievements: ${g.title} · ${g.numAwardedToUser}/${g.numAchievements} unlocked (${g.earnedPoints}/${g.totalPoints} pts)`,
            'ok'
          );
          this.renderRaModal(g);
          void this.raClient.fetchGameLeaderboards(g.gameId, raUser, raKey).then((lbs) => {
            const formula = pickBestScoreFormula(lbs);
            if (formula) {
              setActiveRaScoreFormula(rom.hash, formula);
            }
          });
        }
      });
    }
    const isMobOrApk = document.body.classList.contains('is-mobile') || document.body.classList.contains('is-apk');
    if (isMobOrApk && (rom.consoleType === 'flash' || rom.consoleType === 'web')) {
      const p: FlashPresetId =
        this.settings.flashTouchMode === 'auto' ? 'arrows-zx' : this.settings.flashTouchMode;
      this.flashTouch.mount(this.screen, p);
    } else {
      this.flashTouch.unmount();
    }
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
    document.querySelectorAll<HTMLButtonElement>('#side-tabs button[data-side-tab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const t = (btn.dataset.sideTab as 'lobby' | 'game' | 'controls') || 'lobby';
        this.setPlaySideTab(t);
      });
    });
    const syncPubBtn = () => {
      const b = document.getElementById('btn-toggle-room-public');
      if (!b) return;
      b.textContent = tr(this.settings.lang, this.settings.publicRoom ? 'btnPublicLobbyOn' : 'btnPublicLobbyOff');
      b.style.color = this.settings.publicRoom ? 'var(--phos)' : '#fbbf24';
    };
    syncPubBtn();
    document.getElementById('btn-toggle-room-public')?.addEventListener('click', () => {
      this.settings.publicRoom = !this.settings.publicRoom;
      saveSettings(this.settings);
      syncPubBtn();
      if (this.activeHostedRoomCode) {
        this.roomSignaler.setRoomPublic(this.activeHostedRoomCode, this.settings.publicRoom);
      }
      this.setStatus(
        this.settings.publicRoom
          ? 'Lobby set to PUBLIC — friends and players can see it in Live Rooms.'
          : 'Lobby set to PRIVATE — only people with your Room Code can join.',
        this.settings.publicRoom ? 'ok' : 'warn'
      );
    });
    const syncSpecBtn = () => {
      const b = document.getElementById('btn-toggle-room-spectate');
      if (!b) return;
      const on = this.settings.allowSpectators !== false;
      b.textContent = tr(this.settings.lang, on ? 'btnSpectatorsOn' : 'btnSpectatorsOff');
      b.style.color = on ? 'var(--phos)' : 'var(--mute)';
    };
    syncSpecBtn();
    document.getElementById('btn-toggle-room-spectate')?.addEventListener('click', () => {
      this.settings.allowSpectators = !(this.settings.allowSpectators !== false);
      saveSettings(this.settings);
      syncSpecBtn();
      if (this.activeHostedRoomCode) {
        this.roomSignaler.setRoomAllowSpectators(this.activeHostedRoomCode, this.settings.allowSpectators);
      }
      if (!this.settings.allowSpectators) {
        for (const pc of this.spectatorPcs.values()) {
          try { pc.close(); } catch { }
        }
        this.spectatorPcs.clear();
        this.spectatorSyncDcs.clear();
      }
      this.setStatus(
        this.settings.allowSpectators
          ? 'Spectators ALLOWED — viewers can watch this room.'
          : 'Spectators BLOCKED — no one can spectate this room.',
        this.settings.allowSpectators ? 'ok' : 'warn'
      );
    });
    document.getElementById('btn-dock-pc-embed')?.addEventListener('click', async () => {
      const res = await this.station.togglePcCoreEmbedDock();
      if (res.ok) {
        this.pcCoreEmbedDocked = res.docked;
        const b = document.getElementById('btn-dock-pc-embed');
        if (b) b.textContent = tr(this.settings.lang, res.docked ? 'btnPopOut' : 'btnDockStage');
        this.setStatus(
          res.docked
            ? 'PCSX2 / Xemu docked back onto Play Stage.'
            : 'PCSX2 / Xemu popped out into its own window.',
          'ok'
        );
      }
    });
    document.getElementById('btn-stop-pc-embed')?.addEventListener('click', () => {
      void this.stopPcCoreEmbedSession();
      this.setStatus('Closed embedded PCSX2 / Xemu core.', 'ok');
    });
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

  private setPlaySideTab(tab: 'lobby' | 'game' | 'controls'): void {
    const aside = document.querySelector<HTMLElement>('aside.side');
    if (aside) aside.dataset.activeTab = tab;
    document.querySelectorAll<HTMLButtonElement>('#side-tabs button[data-side-tab]').forEach((btn) => {
      const active = btn.dataset.sideTab === tab;
      btn.classList.toggle('active', active);
      btn.setAttribute('aria-selected', active ? 'true' : 'false');
    });
    if (tab === 'controls') this.renderKeyLegend();
    if (tab === 'game') this.syncGameProfileCard();
  }

  private setPanelMode(tab: 'host' | 'guest' | 'lobby'): void {
    this.setPlaySideTab('lobby');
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

  private askRoomConnectionMode(): Promise<'direct-p2p' | 'relay' | null> {
    if (this.settings.roomConnChoice === 'direct-p2p' || this.settings.roomConnChoice === 'relay') {
      return Promise.resolve(this.settings.roomConnChoice);
    }
    const wrap = document.getElementById('room-mode-modal');
    if (!wrap) return Promise.resolve('direct-p2p');
    return new Promise((resolve) => {
      wrap.classList.remove('hidden');
      const rem = document.getElementById('rmode-remember') as HTMLInputElement | null;
      if (rem) rem.checked = false;

      const finish = (choice: 'direct-p2p' | 'relay' | null) => {
        wrap.classList.add('hidden');
        document.getElementById('rmode-btn-direct')?.removeEventListener('click', onDirect);
        document.getElementById('rmode-btn-relay')?.removeEventListener('click', onRelay);
        document.getElementById('rmode-close')?.removeEventListener('click', onCancel);
        document.getElementById('rmode-backdrop')?.removeEventListener('click', onCancel);
        window.removeEventListener('keydown', onEsc);
        if (choice && rem?.checked) {
          this.settings.roomConnChoice = choice;
          this.settings.privacyMode = choice === 'relay' ? 'relay-fake-ip' : 'direct-p2p';
          saveSettings(this.settings);
          this.syncSettingInputs();
        }
        resolve(choice);
      };
      const onDirect = () => finish('direct-p2p');
      const onRelay = () => finish('relay');
      const onCancel = () => finish(null);
      const onEsc = (e: KeyboardEvent) => { if (e.code === 'Escape') finish(null); };

      document.getElementById('rmode-btn-direct')?.addEventListener('click', onDirect);
      document.getElementById('rmode-btn-relay')?.addEventListener('click', onRelay);
      document.getElementById('rmode-close')?.addEventListener('click', onCancel);
      document.getElementById('rmode-backdrop')?.addEventListener('click', onCancel);
      window.addEventListener('keydown', onEsc);
    });
  }

  private startRoomHeartbeat(roomCode: string): void {
    this.stopRoomHeartbeat();
    this.activeHostedRoomCode = roomCode;
    const pulse = async () => {
      if (!this.activeHostedRoomCode) return;
      const tele = await this.transport.getConnectionTelemetry();
      this.roomSignaler.sendRoomHeartbeat({
        roomCode: this.activeHostedRoomCode,
        p2pConnected: this.connected && tele.p2pConnected,
        iceType: tele.iceType,
        rttMs: tele.rttMs,
        fps: this.lastRenderFps || 60,
      });
      if (this.connected && tele.p2pConnected && tele.iceType !== 'unknown') {
        const modeLbl = tele.iceType === 'relay' ? 'RELAY' : 'DIRECT P2P';
        const rttTxt = tele.rttMs > 0 ? ` · ${tele.rttMs}ms` : '';
        this.setConnLed('on', `${modeLbl}${rttTxt}`);
      }
    };
    this.roomHeartbeatTimer = window.setInterval(() => void pulse(), 10_000);
    window.setTimeout(() => void pulse(), 2500);
  }

  private stopRoomHeartbeat(): void {
    if (this.roomHeartbeatTimer !== null) {
      clearInterval(this.roomHeartbeatTimer);
      this.roomHeartbeatTimer = null;
    }
    this.activeHostedRoomCode = '';
  }

  private async createOffer(presetMode?: 'direct-p2p' | 'relay', opts?: { forcePublic?: boolean }): Promise<void> {
    if (!this.currentRom) {
      this.setStatus('Önce bir oyun dosyası seç (.nes, .chd/.bin, .swf veya .html).', 'warn');
      return;
    }
    const chosenMode = presetMode ?? (await this.askRoomConnectionMode());
    if (!chosenMode) return;
    if (opts?.forcePublic && !this.settings.publicRoom) {
      this.settings.publicRoom = true;
      saveSettings(this.settings);
      const pubBtn = document.getElementById('btn-toggle-room-public');
      if (pubBtn) {
        pubBtn.textContent = tr(this.settings.lang, 'btnPublicLobbyOn');
        pubBtn.style.color = 'var(--phos)';
      }
    }

    const btn = $<HTMLButtonElement>('btn-create-offer');
    btn.disabled = true;

    const effectivePrivacy = chosenMode === 'relay' ? 'relay-fake-ip' : 'direct-p2p';
    const sigUrl = this.resolveSignalingServerUrl();
    const serverUrl = this.resolveEffectiveServerUrl();
    this.roomSignaler.setServerUrl(sigUrl);
    if (serverUrl && (!this.localFakeIp || !this.roomSignaler.sessionInfo?.iceServers?.length)) {
      const info = await this.roomSignaler.acquireFakeIpSession(this.settings.nick);
      if (info) {
        this.localFakeIp = info.fakeIp;
        this.updateVirtualIpDisplay();
      }
    }
    this.transport.configureNetwork({
      iceServers: this.roomSignaler.sessionInfo?.iceServers || [],
      privacyMode: effectivePrivacy,
      fakeIp: this.localFakeIp,
    });

    const roomCode = createNanoidRoomCode();
    this.activeHostedRoomCode = roomCode;
    void this.refreshPspAdhocCard();
    this.role = 'host';
    const box = $<HTMLInputElement>('txt-host-offer');
    box.value = roomCode;
    $<HTMLButtonElement>('btn-copy-offer').disabled = false;
    $<HTMLButtonElement>('btn-copy-invite-link').disabled = false;
    await copyText(roomCode, box);

    const modeBadge = chosenMode === 'relay' ? 'Relay' : 'Direct P2P';
    this.setConnLed('wait', `${modeBadge} · ${roomCode}`);
    this.setStatus(`Davet kodu (${roomCode}) kopyalandı · ${modeBadge}!`, 'ok');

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
      const maxPlayers = Math.max(
        2,
        Math.min(32, parseInt((document.getElementById('sel-host-max-players') as HTMLSelectElement | null)?.value || '2', 10) || 2)
      );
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
          connectionMode: chosenMode,
          authToken: this.account.getToken() || undefined,
          maxPlayers,
          allowSpectators: this.settings.allowSpectators !== false,
        }
      );

      this.peerFakeIp = answerPayload.fakeIp ?? '';
      this.setStatus('Arkadaşın odaya katıldı, güvenli tünel kuruluyor…', 'ok');
      await this.transport.acceptGuestAnswer(answerPayload);
      this.startRoomHeartbeat(roomCode);
    } catch (err: any) {
      this.stopRoomHeartbeat();
      this.setStatus(`Oda hatası: ${err?.message ?? err}`, 'err');
      this.setConnLed('', tr(this.settings.lang, 'connOffline'));
      btn.disabled = false;
    }
  }

  private async joinWithCode(): Promise<void> {
    let raw = $<HTMLInputElement>('txt-guest-offer-input').value.trim();
    if (!raw) {
      this.setStatus('Arkadaşından gelen 8 haneli davet kodunu gir.', 'warn');
      return;
    }
    // Extract ?join=CODE if user pasted a full invite link (prevents mistaking https:// for a legacy ':' invite blob)
    if (/^https?:\/\//i.test(raw)) {
      try {
        const parsedUrl = new URL(raw);
        const extracted = parsedUrl.searchParams.get('join') || parsedUrl.searchParams.get('room') || '';
        if (extracted) raw = extracted.trim();
      } catch { }
    }

    const btn = $<HTMLButtonElement>('btn-create-answer');
    btn.disabled = true;
    this.setRole('guest');
    this.transport.destroy();
    this.setConnLed('wait', tr(this.settings.lang, 'connSearching'));
    this.setStatus(`"${raw}" odasına bağlanılıyor…`);

    const sigUrl = this.resolveSignalingServerUrl();
    const serverUrl = this.resolveEffectiveServerUrl();
    this.roomSignaler.setServerUrl(sigUrl);
    if (serverUrl && (!this.localFakeIp || !this.roomSignaler.sessionInfo?.iceServers?.length)) {
      const info = await this.roomSignaler.acquireFakeIpSession(this.settings.nick);
      if (info) {
        this.localFakeIp = info.fakeIp;
        this.transport.configureNetwork({
          iceServers: info.iceServers,
          privacyMode: this.settings.privacyMode,
          fakeIp: info.fakeIp,
        });
        this.updateVirtualIpDisplay();
      }
    } else if (!serverUrl) {
      this.transport.configureNetwork({
        iceServers: [],
        privacyMode: 'direct-p2p',
        fakeIp: '',
      });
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

            // PC-only native emulator netplay (PS2 PCSX2 / Xbox Xemu)
            if (offerPayload.consoleType === 'ps2' || offerPayload.consoleType === 'xbox') {
              const core: 'pcsx2' | 'xemu' = offerPayload.consoleType === 'xbox' ? 'xemu' : 'pcsx2';
              this.consoleType = offerPayload.consoleType;
              this.currentRom = {
                name: offerPayload.romName || `${offerPayload.consoleType.toUpperCase()} Game`,
                size: 0,
                hash: offerPayload.romHash || `PC_CORE:${core}`,
                consoleType: offerPayload.consoleType,
                data: new Uint8Array(0),
              };
              $('rom-name-label').textContent = this.currentRom.name;
              $('console-plate').textContent = `${core.toUpperCase()} · WAN HOST-STREAM`;
              // Desync-free WAN Host-Stream: Guest receives 60fps video+audio from Host and sends Port 2/3/4 controller input directly (zero local ISO or BIOS needed!)
              this.setStatus(
                `Joining "${this.currentRom.name}" (${core.toUpperCase()}) via WAN Host-Stream (no local ISO required)…`,
                'ok'
              );
            }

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
      this.setConnLed('', tr(this.settings.lang, 'connOffline'));
    } finally {
      btn.disabled = false;
    }
  }

  private async onPeerConnected(): Promise<void> {
    this.connected = true;
    this.mouseAuthority = 'host';
    this.setConnLed('on', tr(this.settings.lang, 'connConnected'));
    $<HTMLButtonElement>('btn-resync').disabled = false;
    const isPcHeavyHost =
      this.role === 'host' &&
      (this.core instanceof Lrps2NativeCore ||
        this.pcCoreNetplay?.isActive() ||
        this.consoleType === 'ps2' ||
        this.consoleType === 'xbox');
    if (!isPcHeavyHost) {
      this.engine?.setPaused(true);
    }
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
    if (this.currentRom) {
      const cleanName = this.currentRom.name.replace(/\.[^.]+$/, '');
      this.syncDiscordPresence(`Playing ${cleanName}`, `${this.currentRom.consoleType.toUpperCase()} · Online Netplay (2P)`, true);
    } else {
      this.syncDiscordPresence('In Online Netplay Room', '2P Connected · Syncing Game', true);
    }
  }

  private onPeerDisconnected(reason: string, peerRole?: 'host' | 'guest'): void {
    const wasHost = this.role === 'host';
    const hostLeft = peerRole === 'host' || (!wasHost && this.connected);
    this.stopRoomHeartbeat();
    this.roomSignaler.destroy();
    this.transport.destroy();
    if (!this.connected && !this.activeHostedRoomCode) {
      this.setConnLed('err', tr(this.settings.lang, 'connFailed'));
      this.setStatus(`${reason}. Yeni bir davet kodu oluşturup tekrar deneyin.`, 'err');
      this.updateStageStatusOverlay();
      return;
    }
    this.connected = false;
    this.activeHostedRoomCode = '';
    this.peerRomHash = '';
    this.peerFakeIp = '';
    this.manualRomRequiredName = '';
    document.getElementById('sso-btn-pick-rom')?.classList.add('hidden');
    this.stopRemotePlay(false);
    if (this.core instanceof Lrps2NativeCore) {
      this.core.stopHostMediaStream();
      for (const p of [1, 2, 3]) this.core.setRemotePortInput(p, 0, 0, 0, 0, 0);
    }
    this.engine?.setConnected(false);
    this.engine?.setPaused(false);
    if (this.core instanceof WebGameCore) {
      this.core.setOnline(false);
      this.core.setRemotePlayHostMode(false);
      this.core.setMouseAuthority(true);
    }
    this.setConnLed('err', tr(this.settings.lang, 'connLost'));
    $<HTMLButtonElement>('btn-resync').disabled = true;
    this.updateWebMouseToolbar();
    this.updateStageStatusOverlay();

    if (hostLeft) {
      this.closeActiveGame();
      this.setStatus(tr(this.settings.lang, 'hostLeftLobby'), 'warn');
      if (this.bigPicture?.isActive()) {
        this.bigPicture.setTab('lobby');
      } else {
        this.setView('hub');
      }
      this.syncDiscordPresence('In Lobby', 'mrtcade', false);
      return;
    }

    this.setStatus(tr(this.settings.lang, 'guestLeftLobby'), 'warn');
    if (this.currentRom) {
      const cleanName = this.currentRom.name.replace(/\.[^.]+$/, '');
      this.syncDiscordPresence(`Playing ${cleanName}`, `${this.currentRom.consoleType.toUpperCase()} · Solo`, false);
    }
  }

  private async onControl(msg: ControlMessage): Promise<void> {
    switch (msg.type) {
      case 'HELLO': {
        const nick = String(msg.payload?.nick ?? '').slice(0, 20);
        const fip = String(msg.payload?.fakeIp ?? '');
        this.peerRomHash = String(msg.payload?.romHash ?? '');
        if (fip) this.peerFakeIp = fip;
        if (nick) {
          this.setConnLed('on', `bağlı · ${nick}`);
          this.setConnLed('on', `${tr(this.settings.lang, 'connConnected')} · ${nick}`);
        }
        if (this.role === 'host' && this.currentRom) {
          if (this.currentRom.consoleType === 'ps2' || this.currentRom.consoleType === 'xbox') {
            const pcMode = this.settings.pcCoreNetplayMode || 'host-stream';
            if (pcMode === 'experimental-input-sync') {
              const core: 'pcsx2' | 'xemu' = this.currentRom.consoleType === 'xbox' ? 'xemu' : 'pcsx2';
              this.transport.sendControl({
                type: 'PC_CORE_SYNC_MODE',
                payload: { mode: 'experimental-input-sync', core, romName: this.currentRom.name },
              });
              this.setStatus(
                `${this.currentRom.name}: Experimental Lockstep Input-Sync active (both PCs run local ISO + BIOS).`,
                'warn'
              );
            } else {
              await this.startPcCoreHostStream(this.currentRom);
            }
          } else if (this.shouldUseRemotePlay(this.currentRom.consoleType)) {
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
          this.setView('play');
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
          if (!this.settings.allowAutoSendRom) {
            this.transport.sendControl({
              type: 'ROM_MANUAL_REQUIRED',
              payload: {
                sha256: this.currentRom.hash,
                name: this.currentRom.name,
                size: this.currentRom.size,
                consoleType: this.currentRom.consoleType,
              },
            });
            this.setStatus(
              tr(this.settings.lang, 'statusWaitingPeerRom').replace('{name}', this.currentRom.name),
              'warn'
            );
            break;
          }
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

      case 'ROM_MANUAL_REQUIRED': {
        const p = msg.payload ?? {};
        const targetHash = String(p.sha256 ?? '');
        const name = String(p.name ?? 'ROM');
        this.peerRomHash = targetHash;
        this.manualRomRequiredName = name;
        this.engine?.setPaused(true);
        this.setView('play');
        const pickBtn = document.getElementById('sso-btn-pick-rom');
        pickBtn?.classList.remove('hidden');
        this.setStatus(
          tr(this.settings.lang, 'statusManualRomRequired').replace('{name}', name),
          'warn'
        );
        const ssoTitle = document.getElementById('sso-title');
        if (ssoTitle) ssoTitle.textContent = tr(this.settings.lang, 'ssoManualRomTitle');
        this.updateStageStatusOverlay(true);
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
        this.manualRomRequiredName = '';
        document.getElementById('sso-btn-pick-rom')?.classList.add('hidden');
        this.engine?.setPaused(false);
        this.screen.classList.remove('paused');
        this.setStatus(`"${this.currentRom?.name ?? 'Oyun'}" Kare #0'dan senkronize başlatıldı!`, 'ok');
        break;
      }

      case 'PC_CORE_INPUT': {
        const mask = Number(msg.payload?.mask || 0);
        const port = Math.max(1, Math.min(3, Number(msg.payload?.port ?? 1) || 1));
        const lx = Number(msg.payload?.lx || 0);
        const ly = Number(msg.payload?.ly || 0);
        const rx = Number(msg.payload?.rx || 0);
        const ry = Number(msg.payload?.ry || 0);
        if (this.core instanceof Lrps2NativeCore) {
          this.core.setRemotePortInput(port, mask, lx, ly, rx, ry);
        } else {
          this.pcCoreNetplay?.handleRemoteInput(mask);
        }
        break;
      }

      case 'PC_CORE_RESYNC': {
        const b64 = String(msg.payload?.b64 || '');
        if (b64) {
          void this.pcCoreNetplay?.guestApplyResync(b64).then((ok) => {
            if (ok) this.setStatus('PS2 save-state resynced from Host.', 'ok');
          });
        }
        break;
      }

      case 'PC_CORE_SYNC_MODE': {
        const mode = String(msg.payload?.mode || 'host-stream');
        const core: 'pcsx2' | 'xemu' = msg.payload?.core === 'xemu' ? 'xemu' : 'pcsx2';
        const romName = String(msg.payload?.romName || '').trim();
        if (mode === 'experimental-input-sync' && this.role === 'guest') {
          const targetSys = core === 'xemu' ? 'xbox' : 'ps2';
          const q = romName.toLowerCase().replace(/\.[^.]+$/, '').trim();
          const games = this.station.state.games.filter((g) => g.system === targetSys);
          const matched =
            games.find((g) => g.title.toLowerCase().replace(/\.[^.]+$/, '').trim() === q) ||
            games.find((g) => q.length >= 3 && g.title.toLowerCase().includes(q));
          if (!matched) {
            this.setStatus(
              `Host selected Experimental Lockstep Input-Sync for "${romName}" (${core.toUpperCase()}), but no matching local ISO was found in Station. Switch Host to WAN Host-Stream to join without a local ISO.`,
              'warn'
            );
            break;
          }
          if (!this.pcCoreNetplay?.isActive()) {
            this.bigPicture?.pauseBackgroundMedia();
            if (this.bigPicture?.isActive()) this.bigPicture.exit();
            this.setView('play');
            this.currentRom = {
              name: matched.title,
              size: matched.size || 0,
              hash: `PC_CORE:${core}:${matched.id}`,
              consoleType: targetSys,
              data: new Uint8Array(0),
            };
            $('rom-name-label').textContent = matched.title;
            $('console-plate').textContent = `${core.toUpperCase()} · EXPERIMENTAL INPUT-SYNC`;
            void this.pushPcCoreEmbedBoundsNow().then(async () => {
              const res = await this.pcCoreNetplay?.start(core, matched.path, 'guest', true);
              if (!res?.ok) {
                this.setStatus(res?.error || `Could not launch ${core.toUpperCase()} guest session.`, 'err');
              } else {
                this.startPcCoreEmbedSync();
                this.setStatus(`Experimental Input-Sync joined "${matched.title}" (use Resync if drift occurs).`, 'warn');
              }
            });
          }
        }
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

      case 'PEER_LEFT': {
        this.onPeerDisconnected(
          String(msg.payload?.reason || 'peer_left'),
          this.role === 'guest' ? 'host' : 'guest'
        );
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
    if (this.pcCoreNetplay?.isActive()) {
      if (this.role === 'guest') {
        this.transport.sendControl({ type: 'REQUEST_RESYNC' });
        this.setStatus('Requested PCSX2/Xemu savestate resync from host…');
        return;
      }
      const ok = await this.pcCoreNetplay.hostResyncPcsx2();
      this.setStatus(
        ok
          ? 'PCSX2 savestate pushed to guest!'
          : 'Press F1 in PCSX2 first to create a savestate slot, then click Resync.',
        ok ? 'ok' : 'warn'
      );
      return;
    }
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
    try {
      await this.engine?.applySynchronizedState(frame, bytes);
    } catch (err) {
      console.warn('Guest applySynchronizedState fallback:', err);
    }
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
        // Never intercept native F11 outside gameplay (allows Chromium/Edge true native fullscreen in Hub & Big Picture)
        if (this.activeView === 'play' && !this.bigPicture?.isActive()) {
          e.preventDefault();
          toggleFullscreen();
        }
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
      } else if (e.altKey && e.code === 'F10' && this.activeView === 'play') {
        e.preventDefault();
        void this.saveLast30sHighlight();
      } else if (hk.screenshot && e.code === hk.screenshot) {
        e.preventDefault();
        this.takeScreenshot();
      } else if (hk.chat && e.code === hk.chat && this.connected && !this.input.isKeyBound(hk.chat)) {
        e.preventDefault();
        this.toggleChatInput(true);
      } else if (hk.speedrunToggle && e.code === hk.speedrunToggle && this.activeView === 'play') {
        e.preventDefault();
        this.toggleSpeedrunHud();
      } else if (hk.speedrunStartSplit && e.code === hk.speedrunStartSplit && this.activeView === 'play') {
        e.preventDefault();
        if (!this.settings.speedrunTimer) this.toggleSpeedrunHud(true);
        else this.speedrun.triggerSplit();
        this.renderSpeedrunHud();
      } else if (hk.speedrunReset && e.code === hk.speedrunReset && this.activeView === 'play') {
        e.preventDefault();
        this.speedrun.reset();
        this.renderSpeedrunHud();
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
    $('btn-close-flib').addEventListener('click', () => {
      if (this.flashLibDialog.open) this.flashLibDialog.close();
      if (this.activeView === 'archives') this.setView('hub');
    });

    document.querySelectorAll<HTMLButtonElement>('[data-arch-src]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const src = btn.dataset.archSrc as 'custom' | 'nes' | 'gba' | 'ps1' | 'flash' | 'steam';
        if (src) this.openArchiveLibrary(src);
      });
    });

    this.flashLibDialog.addEventListener('click', (e) => {
      if (e.target === this.flashLibDialog) this.flashLibDialog.close();
    });

    const form = $<HTMLFormElement>('flib-search-form');
    const searchInput = $<HTMLInputElement>('flib-search-input');
    let steamSearchTimer: number | null = null;
    searchInput.addEventListener('input', () => {
      if (this.flibMode !== 'steam') return;
      if (steamSearchTimer !== null) clearTimeout(steamSearchTimer);
      steamSearchTimer = window.setTimeout(() => {
        this.flibQuery = searchInput.value.trim();
        this.flibSteamLimit = 60;
        if (this.flibQuery) this.flibSteamLetter = '';
        this.renderSteamAlphaBar();
        this.renderSteamArchiveCards();
      }, 80);
    });
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      this.flibQuery = searchInput.value.trim();
      this.flibPage = 1;
      if (this.flibMode === 'steam') {
        this.flibSteamLimit = 60;
        if (this.flibQuery) this.flibSteamLetter = '';
        this.renderSteamAlphaBar();
        this.renderSteamArchiveCards();
        return;
      }
      if (this.flibQuery) {
        this.flibCategory = '';
      } else if (!this.flibCategory) {
        this.flibCategory = this.flibMode === 'flash' ? 'popular-2p' : this.flibMode === 'ps1' ? 'homebrew' : 'all';
      }
      this.renderFlashCategories();
      void this.fetchFlashLibrary(false);
    });

    // Keyboard A–Z quick jump while browsing Steam Archives (when search box is not focused)
    document.getElementById('archives-card')?.addEventListener('keydown', (e) => {
      if (this.flibMode !== 'steam' || (!this.flashLibDialog.open && this.activeView !== 'archives')) return;
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const ae = document.activeElement;
      if (ae && (ae.tagName === 'INPUT' || ae.tagName === 'TEXTAREA')) return;
      if (e.key === 'Backspace') {
        if (this.flibSteamLetter) {
          e.preventDefault();
          this.jumpToSteamLetter('');
        }
        return;
      }
      if (/^[a-zA-Z]$/.test(e.key)) {
        e.preventDefault();
        this.jumpToSteamLetter(e.key.toUpperCase());
      } else if (/^[0-9#]$/.test(e.key)) {
        e.preventDefault();
        this.jumpToSteamLetter('#');
      }
    });

    $('btn-flib-more').addEventListener('click', () => {
      if (this.flibBusy) return;
      if (this.flibMode === 'steam') {
        this.flibSteamLimit += 60;
        this.renderSteamArchiveCards();
        return;
      }
      this.flibPage++;
      void this.fetchFlashLibrary(true);
    });

    this.renderFlashCategories();
  }

  private openArchiveLibrary(mode: string): void {
    const modeChanged = this.flibMode !== mode;
    this.flibMode = mode;

    this.renderArchiveKeyTabs();
    document.querySelectorAll<HTMLButtonElement>('[data-arch-src]').forEach((b) => {
      b.classList.toggle('active', b.dataset.archSrc === mode);
    });

    const heading = $('flib-heading');
    const countEl = $('flib-count');
    const iconEl = $('flib-icon');
    const searchInput = $<HTMLInputElement>('flib-search-input');
    const lang = this.settings.lang;
    if (mode.startsWith('key:')) {
      const col = this.findMountedLibraryByMode(mode);
      heading.textContent = col ? col.name : mode.slice(4);
      countEl.textContent = col ? `${col.games.length} · ${col.serverName} · KEY: ${col.key}` : tr(lang, 'archLoading');
      iconEl.innerHTML = '<circle cx="8" cy="12" r="4"/><path d="M12 12h9M17 12v3M20 12v2.5"/>';
      searchInput.placeholder = tr(lang, 'hubSearchPh');
    } else if (mode === 'custom') {
      heading.textContent = tr(lang, 'archCustomTitle');
      countEl.textContent = tr(lang, 'archCustomSub');
      iconEl.innerHTML = '<path d="M12 2L2 7l10 5 10-5-10-5z"/><path d="M2 17l10 5 10-5"/>';
      searchInput.placeholder = tr(lang, 'hubSearchPh');
    } else if (mode === 'nes') {
      heading.textContent = tr(lang, 'archNesTitle');
      countEl.textContent = tr(lang, 'archNesSub');
      iconEl.innerHTML = '<rect x="3" y="6" width="18" height="12" rx="2"/><path d="M7 12h4M9 10v4"/><circle cx="15.5" cy="11" r="1"/><circle cx="17.5" cy="13" r="1"/>';
      searchInput.placeholder = tr(lang, 'archNesPh');
    } else if (mode === 'gba') {
      heading.textContent = tr(lang, 'archGbaTitle');
      countEl.textContent = tr(lang, 'archGbaSub');
      iconEl.innerHTML = '<rect x="2.5" y="7" width="19" height="10" rx="3"/><path d="M7 12h3M8.5 10.5v3"/>';
      searchInput.placeholder = tr(lang, 'hubSearchPh');
    } else if (mode === 'steam') {
      heading.textContent = 'Steam Library';
      countEl.textContent = 'Owned Steam Games · A–Z Jump · 1-Click Install & Play';
      iconEl.innerHTML = '<circle cx="12" cy="12" r="9"/><circle cx="15" cy="9.5" r="2.2"/><path d="M7.5 14.5l4-1.8 2.1-2.1"/>';
      searchInput.placeholder = 'Search your Steam library (e.g. Kingdom Come)…';
    } else if (mode === 'ps1') {
      heading.textContent = tr(lang, 'archPs1Title');
      countEl.textContent = tr(lang, 'archPs1Sub');
      iconEl.innerHTML = '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="3"/>';
      searchInput.placeholder = tr(lang, 'hubSearchPh');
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
      this.flibSteamLetter = '';
      this.flibSteamLimit = 60;
      this.flibCategory = mode === 'flash' ? 'popular-2p' : mode === 'ps1' ? 'homebrew' : 'all';
      this.renderFlashCategories();
    }
    const alphaBar = document.getElementById('flib-alpha');
    if (alphaBar) alphaBar.classList.toggle('hidden', mode !== 'steam');

    const flibCard = document.getElementById('archives-card');
    const archHost = document.getElementById('view-archives');
    if (!document.body.classList.contains('bp-active') && flibCard && archHost) {
      if (this.flashLibDialog.open) this.flashLibDialog.close();
      if (flibCard.parentElement !== archHost) archHost.appendChild(flibCard);
      if (this.activeView !== 'archives') this.setView('archives');
    } else if (flibCard) {
      if (flibCard.parentElement !== this.flashLibDialog) this.flashLibDialog.appendChild(flibCard);
      if (!this.flashLibDialog.open) this.flashLibDialog.showModal();
    }

    if (modeChanged || !this.flibLoadedModes[mode] || this.flibCategory === 'cached' || mode === 'custom' || mode === 'steam' || mode.startsWith('key:')) {
      this.flibLoadedModes[mode] = true;
      void this.fetchFlashLibrary(false);
    }
  }

  private renderFlashCategories(): void {
    const bar = $('flib-cats');
    bar.innerHTML = '';
    const customCats = [
      { id: 'all', label: tr(this.settings.lang, 'hubAll') },
      { id: 'nes', label: 'NES' },
      { id: 'snes', label: 'SNES' },
      { id: 'gba', label: 'GBA' },
      { id: 'sega', label: 'SEGA' },
      { id: 'ps1', label: 'PS1' },
      { id: 'ps2', label: 'PS2' },
      { id: 'xbox', label: 'Xbox' },
      { id: 'flash', label: 'Flash' },
    ];
    const steamCats = [
      { id: 'all', label: tr(this.settings.lang, 'hubAll') },
      { id: 'not-installed', label: 'Not Installed' },
      { id: 'installed', label: 'Installed' },
      { id: 'most-played', label: 'Most Played' },
    ];
    const cats =
      this.flibMode === 'steam'
        ? steamCats
        : this.flibMode === 'custom' || this.flibMode.startsWith('key:')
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
        this.flibSteamLimit = 60;
        if (cat.id === 'most-played') this.flibSteamLetter = '';
        $<HTMLInputElement>('flib-search-input').value = '';
        this.renderFlashCategories();
        if (this.flibMode === 'steam') {
          this.renderSteamAlphaBar();
          this.renderSteamArchiveCards();
        } else {
          void this.fetchFlashLibrary(false);
        }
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
      moreBtn.textContent = tr(this.settings.lang, 'archLoading');
    }

    try {
      if (mode.startsWith('key:')) {
        const col = this.findMountedLibraryByMode(mode);
        const list: CustomServerGameItem[] = (col?.games || [])
          .filter((g) => this.flibCategory === 'all' || g.consoleType === this.flibCategory)
          .map((g) => ({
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
        const q = this.flibQuery.toLowerCase();
        const filtered = q
          ? list.filter((g) => `${g.title} ${g.consoleType} ${g.description}`.toLowerCase().includes(q))
          : list;
        countEl.textContent = col ? `${filtered.length} · ${col.name} (${col.serverName})` : `${filtered.length}`;
        statusEl.textContent = filtered.length > 0 ? tr(this.settings.lang, 'archDefaultStatus') : tr(this.settings.lang, 'libKeyEmptyGames');
        this.renderCustomArchiveCards(filtered);
        moreBtn.classList.add('hidden');
        return;
      }

      if (mode === 'steam') {
        statusEl.textContent = 'Reading local Steam library…';
        if (this.flibSteamItems.length === 0) {
          this.flibSteamItems = await this.station.fetchOwnedSteamLibrary();
        }
        this.flibSteamLimit = 60;
        this.renderSteamAlphaBar();
        this.renderSteamArchiveCards();
        return;
      }

      if (mode === 'custom') {
        const list = await fetchCustomServerGames(this.resolveEffectiveServerUrl(), this.flibCategory);
        this.customServerGames = list;
        const q = this.flibQuery.toLowerCase();
        const filtered = q
          ? list.filter((g) => `${g.title} ${g.consoleType} ${g.description} ${g.tags.join(' ')}`.toLowerCase().includes(q))
          : list;
        countEl.textContent = tr(this.settings.lang, 'archCustomCountFmt').replace('{n}', String(filtered.length));
        statusEl.textContent =
          filtered.length > 0
            ? tr(this.settings.lang, 'archCustomHasItems')
            : tr(this.settings.lang, 'archCustomEmpty');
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
          countEl.textContent = tr(this.settings.lang, 'archCachedCountFmt')
            .replace('{n}', String(this.flibNesItems.length))
            .replace('{con}', labelUpper);
          statusEl.textContent =
            this.flibNesItems.length > 0
              ? tr(this.settings.lang, 'archCachedHasItems').replace('{con}', labelUpper)
              : tr(this.settings.lang, 'archCachedEmpty').replace('{con}', labelUpper);
          this.renderNesCards();
          moreBtn.classList.add('hidden');
          return;
        }

        const activeCat = NES_CATEGORIES.find((c) => c.id === this.flibCategory);
        statusEl.textContent = this.flibQuery
          ? tr(this.settings.lang, 'archSearchingFmt').replace('{q}', this.flibQuery).replace('{con}', labelUpper)
          : tr(this.settings.lang, 'archLoadingCatFmt').replace('{cat}', activeCat?.label ?? labelUpper);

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
            : tr(this.settings.lang, 'archNoResults');

        this.renderNesCards();

        const hasMore = pageCurrent < this.flibNesPageTotal && items.length > 0;
        moreBtn.classList.toggle('hidden', !hasMore);
        moreBtn.disabled = false;
        moreBtn.textContent = tr(this.settings.lang, 'archMoreBtn');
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
          countEl.textContent = tr(this.settings.lang, 'archCachedCountFmt')
            .replace('{n}', String(this.flibPs1Items.length))
            .replace('{con}', 'PS1');
          statusEl.textContent =
            this.flibPs1Items.length > 0
              ? tr(this.settings.lang, 'archCachedHasItems').replace('{con}', 'PS1')
              : tr(this.settings.lang, 'archCachedEmpty').replace('{con}', 'PS1');
          this.renderPs1ArchiveCards();
          moreBtn.classList.add('hidden');
          return;
        }

        const activeCat = PS1_CATEGORIES.find((c) => c.id === this.flibCategory);
        statusEl.textContent = this.flibQuery
          ? tr(this.settings.lang, 'archSearchingFmt').replace('{q}', this.flibQuery).replace('{con}', 'PS1')
          : tr(this.settings.lang, 'archLoadingCatFmt').replace('{cat}', activeCat?.label ?? 'PS1');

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
            : tr(this.settings.lang, 'archNoResults');
        this.renderPs1ArchiveCards();

        const hasMore = this.flibPs1Items.length < this.flibTotal && items.length > 0;
        moreBtn.classList.toggle('hidden', !hasMore);
        moreBtn.disabled = false;
        moreBtn.textContent = tr(this.settings.lang, 'archMoreBtn');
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
        countEl.textContent = tr(this.settings.lang, 'archCachedCountFmt')
          .replace('{n}', String(this.flibTotal))
          .replace('{con}', 'Flash');
        statusEl.textContent =
          this.flibTotal > 0
            ? tr(this.settings.lang, 'archCachedHasItems').replace('{con}', 'Flash')
            : tr(this.settings.lang, 'archCachedEmpty').replace('{con}', 'Flash');
        this.renderFlashCards();
        moreBtn.classList.add('hidden');
        return;
      }

      const activeCat = FLASH_CATEGORIES.find((c) => c.id === this.flibCategory);
      statusEl.textContent = this.flibQuery
        ? tr(this.settings.lang, 'archSearchingFmt').replace('{q}', this.flibQuery).replace('{con}', 'Flash')
        : tr(this.settings.lang, 'archLoadingCatFmt').replace('{cat}', activeCat?.label ?? 'Flash');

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
          : tr(this.settings.lang, 'archNoResults');

      this.renderFlashCards();

      const hasMore = this.flibItems.length < this.flibTotal && items.length > 0;
      moreBtn.classList.toggle('hidden', !hasMore);
      moreBtn.disabled = false;
      moreBtn.textContent = tr(this.settings.lang, 'archMoreBtn');
    } catch (err: any) {
      statusEl.textContent = tr(this.settings.lang, 'archNetErrorFmt').replace('{err}', String(err?.message ?? err));
      if (!append) {
        $('flib-grid').innerHTML = `<div class="flib-empty">${tr(this.settings.lang, 'archOfflineFallback')}</div>`;
      }
      moreBtn.disabled = false;
      moreBtn.textContent = tr(this.settings.lang, 'btnRetry');
    } finally {
      this.flibBusy = false;
    }
  }

  private getSteamTitleLetters(title: string): string[] {
    const cleaned = String(title || '').replace(/^[^a-zA-Z0-9]+/, '');
    const ch = cleaned.charAt(0).toUpperCase();
    const first = ch >= 'A' && ch <= 'Z' ? ch : '#';
    const out = [first];
    const noArt = cleaned.replace(/^(the|a|an)\s+/i, '');
    if (noArt !== cleaned && noArt.length > 0) {
      const ch2 = noArt.charAt(0).toUpperCase();
      const second = ch2 >= 'A' && ch2 <= 'Z' ? ch2 : '#';
      if (second !== first) out.push(second);
    }
    return out;
  }

  private bindDownloadsModal(): void {
    const dlg = document.getElementById('downloads-modal') as HTMLDialogElement | null;
    const body = document.getElementById('desktop-downloads-body');
    const summaryEl = document.getElementById('desktop-dl-summary');
    const topBadge = document.getElementById('top-dl-badge');

    const renderDesktopDl = () => {
      const sum = downloadManager.getSummary();
      const nmDlBadge = document.getElementById('nm-dl-badge');
      if (nmDlBadge) {
        if (sum.activeCount > 0) {
          nmDlBadge.textContent = sum.avgPct > 0 ? `${sum.activeCount} · ${sum.avgPct}%` : String(sum.activeCount);
          nmDlBadge.classList.remove('hidden');
        } else {
          nmDlBadge.classList.add('hidden');
        }
      }
      if (topBadge) {
        if (sum.activeCount > 0) {
          topBadge.textContent = sum.avgPct > 0 ? `${sum.activeCount} · ${sum.avgPct}%` : String(sum.activeCount);
          topBadge.classList.remove('hidden');
        } else {
          topBadge.classList.add('hidden');
        }
      }
      if (summaryEl) {
        const spd = formatSpeed(sum.totalSpeedBps);
        summaryEl.textContent =
          sum.activeCount > 0
            ? `${sum.activeCount} active${spd ? ` · ${spd}` : ''} · ${sum.avgPct}%`
            : 'Live Steam & mrtcade download tracker';
      }
      if (body && dlg?.open) {
        renderDownloadListInto(body, {
          showHeader: false,
          onPlaySteam: (appId, title) => {
            void this.station.openSteamUri(`steam://rungameid/${appId}`, title);
          },
          onPlayRom: async (hash) => {
            dlg.close();
            const rom = await romCache.get(hash);
            if (rom) await this.selectAndSyncRom(rom);
          },
          onPlayStationGame: async (gameId) => {
            dlg.close();
            const g = this.station.state.games.find((x) => x.id === gameId);
            if (!g) return;
            if ((g.system === 'ps2' || g.system === 'xbox') && this.station.isDesktopHostAvailable()) {
              await this.playPcCoreEmbedded(g, 'solo');
            } else {
              await this.station.launchGame(g);
            }
          },
          onOpenSteamDownloads: () => {
            void this.station.openSteamUri('steam://open/downloads', 'Steam Downloads');
          },
        });
      }
    };

    downloadManager.subscribe(() => {
      renderDesktopDl();
      if (this.activeView === 'downloads') this.renderDownloadsPageFn?.();
    });

    this.renderDownloadsPageFn = () => {
      const fullHost = document.getElementById('dl-full-card');
      if (!fullHost) return;
      renderDownloadListInto(fullHost, {
        showHeader: true,
        onPlaySteam: (appId, title) => {
          void this.station.openSteamUri(`steam://rungameid/${appId}`, title);
        },
        onPlayRom: async (romHash) => {
          const rom = await romCache.get(romHash);
          if (rom) await this.selectAndSyncRom(rom);
        },
        onPlayStationGame: async (gameId) => {
          const g = this.station.state.games.find((x) => x.id === gameId);
          if (!g) return;
          if ((g.system === 'ps2' || g.system === 'xbox') && this.station.isDesktopHostAvailable()) {
            await this.playPcCoreEmbedded(g, 'solo');
          } else {
            await this.station.launchGame(g);
          }
        },
        onOpenSteamDownloads: () => {
          void this.station.openSteamUri('steam://open/downloads', 'Steam Downloads');
        },
      });
    };

    document.getElementById('btn-downloads-top')?.addEventListener('click', () => {
      if (document.body.classList.contains('bp-active')) {
        this.bigPicture?.setTab('downloads');
        return;
      }
      this.setView('downloads');
      downloadManager.setFastPolling(true);
      this.renderDownloadsPageFn?.();
      void downloadManager.pollNow();
    });
    document.getElementById('btn-dl-close')?.addEventListener('click', () => {
      dlg?.close();
    });
    document.getElementById('btn-dl-clear')?.addEventListener('click', () => {
      downloadManager.clearCompleted();
    });
    document.getElementById('btn-dl-open-steam')?.addEventListener('click', () => {
      void this.station.openSteamUri('steam://open/downloads', 'Steam Downloads');
    });
    dlg?.addEventListener('close', () => {
      downloadManager.setFastPolling(false);
    });
    dlg?.addEventListener('click', (e) => {
      if (e.target === dlg) dlg.close();
    });
  }

  private getFilteredSteamBase(): SteamArchiveGame[] {
    let list = this.flibSteamItems;
    if (this.flibCategory === 'installed') {
      list = list.filter((g) => g.installed);
    } else if (this.flibCategory === 'not-installed') {
      list = list.filter((g) => !g.installed);
    } else if (this.flibCategory === 'most-played') {
      list = [...list].filter((g) => g.playtimeSec > 0).sort((a, b) => b.playtimeSec - a.playtimeSec);
    }
    const q = this.flibQuery.trim().toLowerCase();
    if (q) {
      list = list.filter((g) => g.title.toLowerCase().includes(q) || g.appId === q);
    }
    return list;
  }

  private jumpToSteamLetter(letter: string): void {
    this.flibSteamLetter = this.flibSteamLetter === letter ? '' : letter;
    this.flibSteamLimit = 60;
    if (this.flibCategory === 'most-played' && this.flibSteamLetter) {
      this.flibCategory = 'all';
      this.renderFlashCategories();
    }
    this.renderSteamAlphaBar();
    this.renderSteamArchiveCards();
    const body = document.querySelector<HTMLElement>('#archives-card .flib-body');
    if (body) body.scrollTop = 0;
  }

  private renderSteamAlphaBar(): void {
    const bar = document.getElementById('flib-alpha');
    if (!bar) return;
    if (this.flibMode !== 'steam') {
      bar.classList.add('hidden');
      return;
    }
    bar.classList.remove('hidden');
    bar.innerHTML = '';

    const base = this.getFilteredSteamBase();
    const counts = new Map<string, number>();
    for (const g of base) {
      for (const l of this.getSteamTitleLetters(g.title)) {
        counts.set(l, (counts.get(l) || 0) + 1);
      }
    }

    const letters = ['', '#', ...'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('')];
    for (const l of letters) {
      const btn = document.createElement('button');
      btn.type = 'button';
      const isAll = l === '';
      const cnt = isAll ? base.length : (counts.get(l) || 0);
      btn.className = 'flib-alpha-btn' + (this.flibSteamLetter === l ? ' active' : '');
      btn.textContent = isAll ? 'ALL' : l;
      btn.disabled = !isAll && cnt === 0;
      if (!isAll && cnt > 0) btn.title = `${l} (${cnt})`;
      btn.addEventListener('click', () => {
        if (isAll) {
          this.flibSteamLetter = '';
          this.flibSteamLimit = 60;
          this.renderSteamAlphaBar();
          this.renderSteamArchiveCards();
          const body = document.querySelector<HTMLElement>('#archives-card .flib-body');
          if (body) body.scrollTop = 0;
        } else {
          this.jumpToSteamLetter(l);
        }
      });
      bar.appendChild(btn);
    }
  }

  private renderSteamArchiveCards(): void {
    const grid = $('flib-grid');
    const countEl = $('flib-count');
    const statusEl = $('flib-status');
    const moreBtn = $<HTMLButtonElement>('btn-flib-more');
    grid.innerHTML = '';

    let filtered = this.getFilteredSteamBase();
    if (this.flibSteamLetter) {
      filtered = filtered.filter((g) => this.getSteamTitleLetters(g.title).includes(this.flibSteamLetter));
    }

    const installedCount = this.flibSteamItems.filter((g) => g.installed).length;
    countEl.textContent =
      this.flibSteamLetter
        ? `${filtered.length} games starting with "${this.flibSteamLetter}" · ${this.flibSteamItems.length} owned (${installedCount} installed)`
        : `${filtered.length} owned Steam games · ${installedCount} installed`;

    if (this.flibSteamItems.length === 0) {
      statusEl.textContent = 'No local Steam installation found on this PC.';
      grid.innerHTML = '<div class="flib-empty">Steam was not detected locally. Install Steam on Windows to browse and 1-click install your Steam library from mrtcade.</div>';
      moreBtn.classList.add('hidden');
      return;
    }

    if (filtered.length === 0) {
      statusEl.textContent = 'No matching Steam games found.';
      grid.innerHTML = '<div class="flib-empty">No matching Steam games in this filter. Click ALL or try another letter/search.</div>';
      moreBtn.classList.add('hidden');
      return;
    }

    statusEl.textContent = 'Click any letter (A–Z) or press a key to jump instantly. Click a game to Install or Play via Steam.';

    const slice = filtered.slice(0, this.flibSteamLimit);
    for (const item of slice) {
      const card = document.createElement('button');
      card.type = 'button';
      card.className = 'fcard';

      const thumb = document.createElement('div');
      thumb.className = 'fcard-thumb';

      const fallback = document.createElement('div');
      fallback.className = 'fcard-fallback';
      fallback.innerHTML = `<svg class="i" style="width:28px;height:28px;color:var(--signal)" viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><circle cx="15" cy="9.5" r="2.2"/><path d="M7.5 14.5l4-1.8 2.1-2.1"/></svg><span>STEAM</span>`;

      const primaryCover = `https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/${encodeURIComponent(item.appId)}/library_600x900.jpg`;
      const fallbacks = buildStationCoverFallbacks({ steamAppId: item.appId });
      let fbIdx = 0;
      const img = document.createElement('img');
      img.referrerPolicy = 'no-referrer';
      img.src = primaryCover;
      img.alt = item.title;
      img.loading = 'lazy';
      img.onerror = () => {
        if (fbIdx < fallbacks.length) {
          img.src = fallbacks[fbIdx++];
          return;
        }
        img.remove();
        thumb.appendChild(fallback);
      };
      thumb.appendChild(img);

      const badge = document.createElement('span');
      badge.className = 'fcard-badge' + (item.installed ? ' cached' : '');
      badge.textContent = item.installed ? 'INSTALLED' : 'STEAM';
      thumb.appendChild(badge);

      if (item.playtimeSec > 0) {
        const ptTag = document.createElement('span');
        ptTag.className = 'fcard-dl';
        ptTag.textContent = formatPlaytime(item.playtimeSec);
        thumb.appendChild(ptTag);
      }

      const veil = document.createElement('div');
      veil.className = 'fcard-play-veil';
      const pill = document.createElement('span');
      pill.className = 'fcard-play-pill';
      pill.textContent = item.installed ? 'PLAY' : 'INSTALL';
      veil.appendChild(pill);
      thumb.appendChild(veil);

      const info = document.createElement('div');
      info.className = 'fcard-info';
      const ttl = document.createElement('div');
      ttl.className = 'fcard-title';
      ttl.textContent = item.title;
      const meta = document.createElement('div');
      meta.className = 'fcard-meta';
      const parts: string[] = [];
      parts.push(item.installed ? 'Ready to Play' : '1-Click Download');
      if (item.playtimeSec > 0) parts.push(formatPlaytime(item.playtimeSec));
      meta.textContent = parts.join(' · ');
      info.append(ttl, meta);

      card.append(thumb, info);
      card.addEventListener('click', async () => {
        if (item.installed) {
          statusEl.textContent = `Launching ${item.title} via Steam…`;
          const res = await this.station.openSteamUri(`steam://rungameid/${item.appId}`, item.title);
          if (!res.ok && res.error) statusEl.textContent = res.error;
        } else {
          statusEl.textContent = `Starting fast Steam install for ${item.title} (tracking live in Downloads)…`;
          const res = await downloadManager.startSteamInstall(item.appId, item.title);
          if (!res.ok && res.error) {
            statusEl.textContent = res.error;
          } else {
            this.flashLibDialog.close();
            const dlDlg = document.getElementById('downloads-modal') as HTMLDialogElement | null;
            if (dlDlg && !dlDlg.open) {
              dlDlg.showModal();
              downloadManager.setFastPolling(true);
              void downloadManager.pollNow();
            }
          }
        }
      });

      grid.appendChild(card);
    }

    const remaining = filtered.length - slice.length;
    moreBtn.classList.toggle('hidden', remaining <= 0);
    moreBtn.disabled = false;
    moreBtn.textContent = remaining > 0 ? `${tr(this.settings.lang, 'archMoreBtn')} (+${remaining})` : tr(this.settings.lang, 'archMoreBtn');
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
      badge.textContent = item.cachedHash ? tr(this.settings.lang, 'cmdCatCache').toUpperCase() : 'NES';
      thumb.appendChild(badge);

      if (!item.cachedHash && item.tags.length > 0) {
        const tagEl = document.createElement('span');
        tagEl.className = 'fcard-dl';
        tagEl.textContent = item.tags[0];
        thumb.appendChild(tagEl);
      }

      const veil = document.createElement('div');
      veil.className = 'fcard-play-veil';
      veil.innerHTML = `<span class="fcard-play-pill">${tr(this.settings.lang, 'storPlayBtn').toUpperCase()}</span>`;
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
    card?: HTMLButtonElement,
    thumb?: HTMLDivElement,
    overrideCon?: 'nes' | 'gba',
    onProgress?: (text: string) => void
  ): Promise<void> {
    const launchTok = this.beginExclusiveLaunch(`nes-arch:${item.id}`);
    if (launchTok === null) return;
    const statusEl = document.getElementById('flib-status');

    if (item.cachedHash) {
      const cached = await romCache.get(item.cachedHash);
      if (launchTok !== this.launchSeq) return;
      if (cached) {
        if (this.flashLibDialog.open) this.flashLibDialog.close();
        this.roomSignaler.updateActiveGame(cached.name, cached.consoleType);
        await this.selectAndSyncRom(cached);
        return;
      }
    }

    card?.classList.add('loading');
    let prog: HTMLDivElement | null = null;
    let txtEl: HTMLElement | null = null;
    let fillEl: HTMLElement | null = null;
    if (thumb) {
      prog = document.createElement('div');
      prog.className = 'fcard-prog';
      prog.innerHTML = `<span class="fcard-prog-txt">İndiriliyor %0</span><div class="fcard-prog-bar"><div class="fcard-prog-fill"></div></div>`;
      thumb.appendChild(prog);
      txtEl = prog.querySelector('.fcard-prog-txt') as HTMLElement;
      fillEl = prog.querySelector('.fcard-prog-fill') as HTMLElement;
    }

    const dlId = `nes-${item.id}`;
    try {
      const targetCon: 'nes' | 'gba' = overrideCon || (this.flibMode === 'gba' ? 'gba' : 'nes');
      downloadManager.beginRomDownload(dlId, item.title, targetCon, item.thumbUrl || '');
      if (statusEl) statusEl.textContent = `"${item.title}" Homebrew Hub üzerinden indiriliyor…`;
      onProgress?.('Downloading 0%…');
      const romBytes = await downloadNesRom(item.downloadUrl, (pct) => {
        if (txtEl) txtEl.textContent = `İndiriliyor %${pct}`;
        if (fillEl) fillEl.style.width = `${Math.max(10, pct)}%`;
        onProgress?.(`Downloading ${pct}%…`);
        downloadManager.updateRomDownload(dlId, pct, `Downloading ${pct}%`);
      });
      if (launchTok !== this.launchSeq) {
        prog?.remove();
        card?.classList.remove('loading');
        return;
      }

      if (txtEl) txtEl.textContent = 'Hazırlanıyor…';
      onProgress?.('Preparing ROM…');
      const sha256 = await computeSha256Hex(romBytes);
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
      downloadManager.finishRomDownload(dlId, sha256);
      if (this.flashLibDialog.open) this.flashLibDialog.close();
      this.roomSignaler.updateActiveGame(rom.name, rom.consoleType);
      await this.selectAndSyncRom(rom);
    } catch (err: any) {
      downloadManager.failRomDownload(dlId, err?.message ?? String(err));
      if (statusEl) statusEl.textContent = `"${item.title}" açılamadı: ${err?.message ?? err}`;
      prog?.remove();
      card?.classList.remove('loading');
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
      badge.textContent = item.cachedHash ? tr(this.settings.lang, 'cmdCatCache').toUpperCase() : 'SWF';
      thumb.appendChild(badge);

      if (!item.cachedHash && item.downloads > 0) {
        const dl = document.createElement('span');
        dl.className = 'fcard-dl';
        dl.textContent = `↓ ${formatDownloadCount(item.downloads)}`;
        thumb.appendChild(dl);
      }

      const veil = document.createElement('div');
      veil.className = 'fcard-play-veil';
      veil.innerHTML = `<span class="fcard-play-pill">${tr(this.settings.lang, 'storPlayBtn').toUpperCase()}</span>`;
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
    card?: HTMLButtonElement,
    thumb?: HTMLDivElement,
    onProgress?: (text: string) => void
  ): Promise<void> {
    const launchTok = this.beginExclusiveLaunch(`flash-arch:${item.id}`);
    if (launchTok === null) return;
    const statusEl = document.getElementById('flib-status');

    // Fast path: load straight from local IndexedDB cache
    if (item.cachedHash) {
      const cached = await romCache.get(item.cachedHash);
      if (launchTok !== this.launchSeq) return;
      if (cached) {
        if (this.flashLibDialog.open) this.flashLibDialog.close();
        this.roomSignaler.updateActiveGame(cached.name, cached.consoleType);
        await this.selectAndSyncRom(cached);
        return;
      }
    }

    card?.classList.add('loading');
    let prog: HTMLDivElement | null = null;
    let txtEl: HTMLElement | null = null;
    let fillEl: HTMLElement | null = null;
    if (thumb) {
      prog = document.createElement('div');
      prog.className = 'fcard-prog';
      prog.innerHTML = `<span class="fcard-prog-txt">SWF bulunuyor…</span><div class="fcard-prog-bar"><div class="fcard-prog-fill"></div></div>`;
      thumb.appendChild(prog);
      txtEl = prog.querySelector('.fcard-prog-txt') as HTMLElement;
      fillEl = prog.querySelector('.fcard-prog-fill') as HTMLElement;
    }

    const dlId = `flash-${item.id}`;
    try {
      downloadManager.beginRomDownload(dlId, item.title, 'flash', item.thumbUrl || '');
      if (statusEl) statusEl.textContent = `"${item.title}" için SWF dosyası aranıyor…`;
      onProgress?.('Resolving SWF…');
      const { fileName, size } = await resolvePrimarySwfFile(item.id);
      if (launchTok !== this.launchSeq) {
        prog?.remove();
        card?.classList.remove('loading');
        return;
      }

      if (txtEl) txtEl.textContent = 'İndiriliyor %0';
      if (statusEl) statusEl.textContent = `"${item.title}" indiriliyor (${(size / 1024).toFixed(0)} KB)…`;
      onProgress?.(`Downloading (${(size / 1024).toFixed(0)} KB)…`);

      const swfBytes = await downloadFlashSwf(item.id, fileName, size, (pct) => {
        if (txtEl) txtEl.textContent = `İndiriliyor %${pct}`;
        if (fillEl) fillEl.style.width = `${Math.max(8, pct)}%`;
        onProgress?.(`Downloading ${pct}%…`);
        downloadManager.updateRomDownload(dlId, pct, `Downloading ${pct}%`, Math.round((pct / 100) * size), size);
      });
      if (launchTok !== this.launchSeq) {
        prog?.remove();
        card?.classList.remove('loading');
        return;
      }

      if (txtEl) txtEl.textContent = 'Hazırlanıyor…';
      onProgress?.('Preparing SWF…');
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
      downloadManager.finishRomDownload(dlId, sha256);
      if (this.flashLibDialog.open) this.flashLibDialog.close();
      this.roomSignaler.updateActiveGame(rom.name, rom.consoleType);
      await this.selectAndSyncRom(rom);
    } catch (err: any) {
      downloadManager.failRomDownload(dlId, err?.message ?? String(err));
      if (statusEl) statusEl.textContent = `"${item.title}" açılamadı: ${err?.message ?? err}`;
      prog?.remove();
      card?.classList.remove('loading');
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
    const parts: string[] = [];
    if (b !== 100) parts.push(`brightness(${b}%)`);
    if (c !== 100) parts.push(`contrast(${c}%)`);
    if (sat !== 100) parts.push(`saturate(${sat}%)`);
    if (s.videoFilter === 'crt-curve') {
      parts.push('contrast(1.08) saturate(1.14) brightness(1.03)');
    } else if (s.videoFilter === 'phosphor') {
      parts.push('contrast(1.16) saturate(1.28) brightness(1.04) drop-shadow(0 0 5px rgba(120, 220, 255, 0.35))');
    } else if (s.videoFilter === 'gb-lcd') {
      parts.push('grayscale(1) sepia(1) hue-rotate(46deg) saturate(2.15) contrast(1.14) brightness(0.92)');
    }
    const combinedFilter = parts.join(' ');
    this.screen.style.setProperty('--screen-filter', combinedFilter || 'none');
    this.canvas.style.filter = '';
    this.remoteVideo.style.filter = '';

    this.screen.classList.toggle('crt', s.scanlines);
    this.screen.style.setProperty('--scan', String(0.14 + (Math.max(0, Math.min(100, Number(s.scanlineStrength || 0))) / 100) * 0.64));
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
    this.clearSettingsSearchFn = initSettingsSearch(this.psDlg, {
      onOpenOsk: (el) => bigPictureOsk.open(el),
      restoreActiveTab: () => {
        const active = this.psDlg.querySelector<HTMLElement>('.ps-rail [data-tab].active')?.dataset.tab || 'display';
        this.psDlg.querySelectorAll<HTMLElement>('[data-panel]').forEach((p) =>
          p.classList.toggle('active', p.dataset.panel === active)
        );
      },
    }).clear;
    hydrateSavedWorkshopTheme();
    document.getElementById('btn-open-workshop')?.addEventListener('click', () => {
      void openCommunityWorkshopModal(this.settings.serverUrl || '');
    });
    document.getElementById('btn-open-touch-editor')?.addEventListener('click', () => {
      const padRoot = document.getElementById('touch-gamepad');
      openTouchGamepadEditor(this.consoleType || 'nes', padRoot);
    });
    applyTouchProfileToDom(document.getElementById('touch-gamepad'), this.consoleType || 'nes');
    // Google Drive Cloud Saves (My Drive/mrtcade Saves/) bindings
    const gdMsg = document.getElementById('gdrive-msg');
    const gdBadge = document.getElementById('gdrive-status-badge');
    const gdDis = document.getElementById('btn-gdrive-disconnect');
    const refreshGdBadge = () => {
      const ok = gdriveCloudSaves.isConnected();
      const email = gdriveCloudSaves.getAccountEmail() || this.settings.gdriveEmail || '';
      if (gdBadge) {
        gdBadge.textContent = ok
          ? `${tr(this.settings.lang, 'gdriveConnectedPrefix')} · ${email || 'Google Drive'}`
          : tr(this.settings.lang, 'gdriveNotConnected');
        gdBadge.style.color = ok ? 'var(--phos)' : 'var(--mute)';
      }
      gdDis?.classList.toggle('hidden', !ok);
    };
    refreshGdBadge();
    document.getElementById('btn-gdrive-connect')?.addEventListener('click', async () => {
      const cid = (document.getElementById('s-gdrive-client-id') as HTMLInputElement | null)?.value.trim() || this.settings.gdriveClientId;
      if (gdMsg) gdMsg.textContent = 'Opening Google OAuth 2.0 PKCE sign-in...';
      const res = await gdriveCloudSaves.connectWithPkce(cid);
      if (res.ok) {
        this.settings.gdriveEnabled = true;
        this.settings.gdriveEmail = res.email || '';
        saveSettings(this.settings);
        if (gdMsg) gdMsg.textContent = `Connected to My Drive/mrtcade Saves/ (${res.email || 'ready'}).`;
      } else if (gdMsg) {
        gdMsg.textContent = res.error || 'Could not connect Google Drive.';
      }
      refreshGdBadge();
    });
    document.getElementById('btn-gdrive-disconnect')?.addEventListener('click', () => {
      gdriveCloudSaves.disconnect();
      this.settings.gdriveEnabled = false;
      this.settings.gdriveEmail = '';
      saveSettings(this.settings);
      if (gdMsg) gdMsg.textContent = 'Disconnected from Google Drive.';
      refreshGdBadge();
    });
    document.getElementById('btn-gdrive-sync')?.addEventListener('click', async () => {
      if (!gdriveCloudSaves.isConnected()) {
        if (gdMsg) gdMsg.textContent = 'Connect your Google Drive account first.';
        return;
      }
      if (gdMsg) gdMsg.textContent = 'Syncing My Drive/mrtcade Saves/...';
      try {
        const manifest = await gdriveCloudSaves.readManifest();
        await gdriveCloudSaves.writeManifest(manifest);
        if (gdMsg) gdMsg.textContent = `Synced manifest (${Object.keys(manifest.entries || {}).length} cloud save entry/entries).`;
      } catch (e: any) {
        if (gdMsg) gdMsg.textContent = `Sync failed: ${e?.message || e}`;
      }
    });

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
    document.getElementById('btn-preview-click-sfx')?.addEventListener('click', () => {
      const pack = this.settings.uiSfxPack || 'console-glass';
      const seq: Array<'move' | 'select' | 'tab' | 'back'> = ['move', 'select', 'tab', 'back'];
      seq.forEach((k, i) => {
        window.setTimeout(() => {
          playGlobalUiSfx(k, this.settings.volume, this.settings.muted, true, pack);
        }, i * 115);
      });
    });
    document.addEventListener(
      'click',
      (e) => {
        if (this.bigPicture?.isActive()) return;
        const t = e.target as HTMLElement | null;
        if (!t || t.closest('#touch-gamepad, canvas, #btn-preview-click-sfx')) return;
        const hit = t.closest<HTMLElement>('.nm-rail-btn, .nm-nav-item, .ps-rail [data-tab], .btn, .ws-device-pill, .bp-filter-pill');
        if (!hit) return;
        const isTab = Boolean(hit.matches('.nm-rail-btn, .nm-nav-item, .ps-rail [data-tab], .ws-device-pill, .bp-filter-pill'));
        playGlobalUiSfx(
          isTab ? 'tab' : 'select',
          this.settings.volume,
          this.settings.muted,
          this.settings.bpUiSfx,
          this.settings.uiSfxPack || 'console-glass'
        );
      },
      { passive: true }
    );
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
    if (this.bigPicture?.isActive()) {
      this.bigPicture.openEmbeddedSettings(tab);
      return;
    }
    this.unmountSettingsFromBigPicture();
    this.clearSettingsSearchFn?.();
    this.populateThemeSelect();
    this.populateIntroSelect();
    this.populatePadSelect();
    void this.populateAudioOutputSelect(false);
    this.syncSettingInputs();
    if (tab) {
      this.showTab(tab);
      if (window.innerWidth <= 820) this.psDlg.classList.add('mobile-detail');
    } else {
      this.psDlg.classList.remove('mobile-detail');
    }
    if (!this.dialog.open) this.dialog.showModal();
    this.startPsClock();
    this.startPadTest();
  }

  private mountSettingsIntoBigPicture(host: HTMLElement, tab?: string): void {
    if (this.dialog.open) this.dialog.close();
    if (this.psDlg.parentElement !== host) {
      host.innerHTML = '';
      host.appendChild(this.psDlg);
    }
    this.psDlg.classList.add('ps-embedded');
    this.populateThemeSelect();
    this.populateIntroSelect();
    this.populatePadSelect();
    void this.populateAudioOutputSelect(false);
    this.syncSettingInputs();
    if (tab) {
      this.showTab(tab);
    } else {
      const cur = this.psDlg.querySelector<HTMLElement>('[data-tab].active')?.dataset.tab || 'display';
      this.showTab(cur);
    }
    this.startPadTest();
  }

  private unmountSettingsFromBigPicture(): void {
    if (this.psDlg.parentElement !== this.dialog) {
      this.psDlg.classList.remove('ps-embedded', 'mobile-detail');
      this.dialog.appendChild(this.psDlg);
      this.stopPadTest();
    }
  }

  private startPsClock(): void {
    const tick = () => {
      const el = document.getElementById('ps-clock');
      if (!el) return;
      const d = new Date();
      el.textContent = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
    };
    tick();
    if (this.psClockTimer !== null) clearInterval(this.psClockTimer);
    this.psClockTimer = window.setInterval(() => {
      if (!this.dialog.open) {
        if (this.psClockTimer !== null) {
          clearInterval(this.psClockTimer);
          this.psClockTimer = null;
        }
        return;
      }
      tick();
    }, 15_000);
  }

  private storageFmt(bytes: number): string {
    if (bytes >= 1073741824) return `${(bytes / 1073741824).toFixed(2)} GB`;
    if (bytes >= 1048576) return `${(bytes / 1048576).toFixed(1)} MB`;
    if (bytes >= 1024) return `${(bytes / 1024).toFixed(0)} KB`;
    return `${bytes} B`;
  }

  private async renderStoragePanel(): Promise<void> {
    const list = document.getElementById('stor-list');
    if (!list) return;
    const bd = await romCache.getStorageBreakdown();
    const filter = ($<HTMLSelectElement>('stor-filter').value || 'all');
    const sort = ($<HTMLSelectElement>('stor-sort').value || 'size');
    const pcCoreGames = this.station.state.games.filter(
      (g) => !g.remoteHostDeviceId && (g.system === 'ps2' || g.system === 'xbox')
    );
    const pcCoreBytes = pcCoreGames.reduce((acc, g) => acc + Math.max(0, Number(g.size || 0)), 0);
    const totalRomBytes = bd.romBytes + pcCoreBytes;
    const total = totalRomBytes + bd.stateBytes;
    const totalGamesCount = bd.entries.length + pcCoreGames.length;
    $('stor-summary').textContent = `${totalGamesCount} ${tr(this.settings.lang, 'hubGamesWord')} · ${bd.stateCount} ${tr(this.settings.lang, 'storSlotsWord')} · ${this.storageFmt(total)}`;
    const denom = Math.max(1, total);
    $('stor-bar-rom').style.width = `${(totalRomBytes / denom) * 100}%`;
    $('stor-bar-state').style.width = `${(bd.stateBytes / denom) * 100}%`;
    $('stor-leg-rom').textContent = `${tr(this.settings.lang, 'storGamesLbl')} ${this.storageFmt(totalRomBytes)}`;
    $('stor-leg-state').textContent = `${tr(this.settings.lang, 'storSavesLbl')} ${this.storageFmt(bd.stateBytes)}`;
    $('stor-leg-quota').textContent = bd.quota > 0 ? `${tr(this.settings.lang, 'storQuotaLbl')}: ${this.storageFmt(bd.usage)} / ${this.storageFmt(bd.quota)}` : '';

    type UnifiedStorItem =
      | { kind: 'cache'; hash: string; name: string; consoleType: string; size: number; stateBytes: number; stateCount: number; playTimeSec: number; lastPlayedAt: number; coverUrl: string }
      | { kind: 'disk'; game: StationScannedGame; name: string; consoleType: string; size: number; stateBytes: number; stateCount: number; playTimeSec: number; lastPlayedAt: number; coverUrl: string };

    let items: UnifiedStorItem[] = [
      ...bd.entries.map((e) => ({
        kind: 'cache' as const,
        hash: e.hash,
        name: e.name,
        consoleType: e.consoleType,
        size: e.size,
        stateBytes: e.stateBytes,
        stateCount: e.stateCount,
        playTimeSec: e.playTimeSec,
        lastPlayedAt: e.lastPlayedAt,
        coverUrl: e.coverUrl || '',
      })),
      ...pcCoreGames.map((g) => ({
        kind: 'disk' as const,
        game: g,
        name: g.title,
        consoleType: g.system,
        size: Math.max(0, Number(g.size || 0)),
        stateBytes: 0,
        stateCount: 0,
        playTimeSec: this.station.getEffectivePlaytime(g.id),
        lastPlayedAt: this.station.state.lastPlayedAt[g.id] || 0,
        coverUrl: buildStationCoverUrl(g, this.station.state.customSystems) || '',
      })),
    ].filter((e) => filter === 'all' || e.consoleType === filter);
    if (sort === 'size') items.sort((a, b) => b.size + b.stateBytes - (a.size + a.stateBytes));
    else if (sort === 'recent') items.sort((a, b) => b.lastPlayedAt - a.lastPlayedAt);
    else items.sort((a, b) => a.name.localeCompare(b.name));

    list.innerHTML = '';
    if (items.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'stor-empty';
      empty.textContent = tr(this.settings.lang, 'storEmpty');
      list.appendChild(empty);
      return;
    }
    for (const e of items) {
      const row = document.createElement('div');
      row.className = 'stor-row';
      const art = document.createElement('div');
      art.className = 'stor-art';
      if (e.coverUrl) {
        const img = document.createElement('img');
        img.src = e.coverUrl;
        img.alt = '';
        img.loading = 'lazy';
        img.onerror = () => { img.remove(); art.textContent = e.consoleType.toUpperCase(); };
        art.appendChild(img);
      } else {
        art.textContent = e.consoleType.toUpperCase();
      }
      const info = document.createElement('div');
      info.className = 'stor-info';
      const t = document.createElement('strong');
      t.textContent = e.kind === 'disk' ? e.name : e.name.replace(/\.[^.]+$/, '');
      const m = document.createElement('small');
      m.textContent = e.kind === 'disk'
        ? `${e.consoleType.toUpperCase()} · ${this.storageFmt(e.size)} · Disk ISO/CHD · ${this.formatPlayTime(e.playTimeSec)}`
        : `${e.consoleType.toUpperCase()} · ${this.storageFmt(e.size)} · ${e.stateCount} slot${e.stateCount ? ' (' + this.storageFmt(e.stateBytes) + ')' : ''} · ${this.formatPlayTime(e.playTimeSec)}`;
      info.append(t, m);
      const acts = document.createElement('div');
      acts.className = 'stor-acts';
      const mk = (label: string, cls: string, fn: () => void) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = `btn btn-sm ${cls}`;
        b.textContent = label;
        b.addEventListener('click', fn);
        acts.appendChild(b);
      };
      if (e.kind === 'disk') {
        mk(tr(this.settings.lang, 'storPlayBtn'), 'btn-accent', async () => {
          this.dialog.close();
          await this.playPcCoreEmbedded(e.game, 'solo');
        });
        mk(tr(this.settings.lang, 'storDelCacheBtn'), 'btn-ghost', async () => {
          if (!confirm(`${t.textContent} — ${tr(this.settings.lang, 'storConfirmDelRom')}`)) return;
          const del = await this.station.deleteLocalRomFile(e.game.path);
          if (!del.ok && del.error) {
            this.setStatus(del.error, 'err');
            return;
          }
          this.station.state.games = this.station.state.games.filter((g) => g.id !== e.game.id);
          await this.station.save();
          void this.renderStoragePanel();
          this.renderHubGrid();
        });
      } else {
        mk(tr(this.settings.lang, 'storPlayBtn'), 'btn-accent', async () => {
          const rom = await romCache.get(e.hash);
          if (!rom) return;
          this.dialog.close();
          await this.selectAndSyncRom(rom);
        });
        if (e.stateCount > 0) {
          mk(tr(this.settings.lang, 'storDelSavesBtn'), '', async () => {
            if (!confirm(`${t.textContent} — ${tr(this.settings.lang, 'storConfirmDelSaves')}`)) return;
            await romCache.deleteStatesForRom(e.hash);
            void this.renderStoragePanel();
          });
        }
        mk(tr(this.settings.lang, 'storDelCacheBtn'), 'btn-ghost', async () => {
          if (!confirm(`${t.textContent} — ${tr(this.settings.lang, 'storConfirmDelRom')}`)) return;
          await romCache.remove(e.hash);
          await romCache.deleteStatesForRom(e.hash);
          if (this.currentRom?.hash === e.hash) this.currentRom = null;
          void this.renderStoragePanel();
          void this.refreshHubLibrary();
          void this.renderRecentShelf();
        });
      }
      row.append(art, info, acts);
      list.appendChild(row);
    }
  }

  private bindStoragePanel(): void {
    $('tab-storage-btn').addEventListener('click', () => void this.renderStoragePanel());
    $('stor-filter').addEventListener('change', () => void this.renderStoragePanel());
    $('stor-sort').addEventListener('change', () => void this.renderStoragePanel());
    $('btn-stor-clear-states').addEventListener('click', async () => {
      if (!confirm('Tüm oyunların kayıt slotları silinsin mi?')) return;
      await romCache.clearAllStates();
      void this.renderStoragePanel();
    });
    $('btn-stor-clear-roms').addEventListener('click', async () => {
      if (!confirm('İndirilen tüm oyunlar önbellekten silinsin mi? (Kayıtlar korunur)')) return;
      await romCache.clear();
      void this.renderStoragePanel();
      void this.refreshHubLibrary();
      void this.renderRecentShelf();
    });
  }

  private bindStationPanel(): void {
    const tabBtn = document.getElementById('tab-station-btn');
    tabBtn?.addEventListener('click', () => {
      this.renderStationPanel();
      void this.refreshPcCoreStatusUi();
    });

    const statusEl = document.getElementById('station-status');
    const setSt = (msg: string) => {
      if (statusEl) statusEl.textContent = msg;
    };

    const rootInp = document.getElementById('s-station-root') as HTMLInputElement | null;
    rootInp?.addEventListener('change', () => {
      this.station.state.rootFolder = rootInp.value.trim();
      void this.station.save();
    });

    document.getElementById('btn-station-pick-root')?.addEventListener('click', async () => {
      const lang = this.settings.lang;
      if (!this.station.isDesktopHostAvailable()) {
        setSt(tr(lang, 'stDesktopOnly'));
        return;
      }
      const picked = await this.station.pickFolder('EmulationStation Root Folder');
      if (picked && rootInp) {
        rootInp.value = picked;
        this.station.state.rootFolder = picked;
        await this.station.save();
        const res = await this.station.initRootFolder(picked, true);
        if (res.ok) {
          const total = await this.station.scanAll();
          setSt(
            `${tr(lang, 'stRootReady')
              .replace('{mapped}', String(res.mapped))
              .replace('{emus}', String(res.emus))} · ${tr(lang, 'stScanDone').replace('{count}', String(total))}`
          );
          this.renderStationPanel();
          this.renderHubGrid();
          if (this.bigPicture?.isActive()) this.bigPicture.renderCurrentTab();
        } else if (res.error) {
          setSt(res.error);
        }
      }
    });

    document.getElementById('btn-station-init-root')?.addEventListener('click', async () => {
      const lang = this.settings.lang;
      if (!this.station.isDesktopHostAvailable()) {
        setSt(tr(lang, 'stDesktopOnly'));
        return;
      }
      const rootPath = (rootInp?.value || this.station.state.rootFolder || '').trim();
      if (!rootPath) {
        document.getElementById('btn-station-pick-root')?.click();
        return;
      }
      setSt(tr(lang, 'stScanning'));
      const res = await this.station.initRootFolder(rootPath, true);
      if (res.ok) {
        const total = await this.station.scanAll();
        setSt(
          `${tr(lang, 'stRootReady')
            .replace('{mapped}', String(res.mapped))
            .replace('{emus}', String(res.emus))} · ${tr(lang, 'stScanDone').replace('{count}', String(total))}`
        );
        this.renderStationPanel();
        this.renderHubGrid();
        if (this.bigPicture?.isActive()) this.bigPicture.renderCurrentTab();
      } else if (res.error) {
        setSt(res.error);
      }
    });

    const steamChk = document.getElementById('s-station-steam') as HTMLInputElement | null;
    steamChk?.addEventListener('change', () => {
      this.station.state.includeSteam = steamChk.checked;
      void this.station.save();
    });

    document.getElementById('btn-station-detect')?.addEventListener('click', async () => {
      const lang = this.settings.lang;
      if (!this.station.isDesktopHostAvailable()) {
        setSt(tr(lang, 'stDesktopOnly'));
        return;
      }
      setSt(tr(lang, 'stDetecting'));
      const res = await this.station.autoDetectEmulators();
      setSt(
        res.foundCount > 0
          ? `${tr(lang, 'stDetectedPrefix')}: ${res.names.join(', ')}`
          : tr(lang, 'stDetectedNone')
      );
      this.renderStationPanel();
      if (this.bigPicture?.isActive()) this.bigPicture.renderCurrentTab();
    });

    document.getElementById('btn-station-scan')?.addEventListener('click', async () => {
      const lang = this.settings.lang;
      if (!this.station.isDesktopHostAvailable()) {
        setSt(tr(lang, 'stDesktopOnly'));
        return;
      }
      setSt(tr(lang, 'stScanning'));
      const total = await this.station.scanAll();
      setSt(tr(lang, 'stScanDone').replace('{count}', String(total)));
      this.renderStationPanel();
      this.renderHubGrid();
      if (this.bigPicture?.isActive()) this.bigPicture.renderCurrentTab();
    });

    document.getElementById('btn-station-add-game')?.addEventListener('click', async () => {
      if (!this.station.isDesktopHostAvailable()) {
        setSt(tr(this.settings.lang, 'stDesktopOnly'));
        return;
      }
      const picked = await this.station.pickFile('Select Game File (EXE / ISO / CHD / XEX / NSP)', 'game');
      if (!picked) return;
      const parts = picked.split(/[\\/]/);
      const fileName = parts[parts.length - 1] || 'Game';
      const parentName = parts.length >= 2 ? parts[parts.length - 2] : '';
      const ext = (fileName.match(/\.([^.]+)$/)?.[1] || '').toLowerCase();
      let defaultSys = 'pc';
      if (['rvz', 'wbfs', 'gcm'].includes(ext)) defaultSys = 'gc';
      else if (['nsp', 'xci'].includes(ext)) defaultSys = 'switch';
      else if (['xex'].includes(ext)) defaultSys = 'x360';
      else if (['wua', 'wux'].includes(ext)) defaultSys = 'wiiu';
      else if (['cso'].includes(ext)) defaultSys = 'psp';
      else if (['iso', 'chd'].includes(ext)) defaultSys = 'ps2';
      else if (['nes'].includes(ext)) defaultSys = 'nes';
      else if (['sfc', 'smc'].includes(ext)) defaultSys = 'snes';
      else if (['gba'].includes(ext)) defaultSys = 'gba';
      else if (['md', 'gen'].includes(ext)) defaultSys = 'sega';
      else if (['swf'].includes(ext)) defaultSys = 'flash';

      const stem = fileName.replace(/\.[^.]+$/, '');
      const generic = ['default', 'eboot', 'game', 'rdr', 'rdr2', 'launcher', 'start'].includes(stem.toLowerCase());
      const suggested = generic && parentName ? parentName : stem;
      const chosenTitle = window.prompt('Game Title:', suggested)?.trim() || suggested;
      const chosenSys = window.prompt('System ID (pc, ps2, ps3, x360, psp, gc, wii, wiiu, switch, ps1_ext, nes, snes, gba, sega):', defaultSys)?.trim().toLowerCase() || defaultSys;
      await this.station.addManualGame({ path: picked, title: chosenTitle, system: chosenSys });
      setSt(`Added "${chosenTitle}" (${chosenSys.toUpperCase()})`);
      this.renderStationPanel();
      this.renderHubGrid();
      if (this.bigPicture?.isActive()) this.bigPicture.renderCurrentTab();
    });

    document.getElementById('btn-station-restore-hidden')?.addEventListener('click', async () => {
      await this.station.restoreHiddenGames();
      setSt('Hidden games restored. Run Scan All Folders to refresh.');
      this.renderStationPanel();
      this.renderHubGrid();
    });

    // Add Custom System / Emulator Core / Library form
    const cusFolder = document.getElementById('st-cus-folder') as HTMLInputElement | null;
    const cusExe = document.getElementById('st-cus-exe') as HTMLInputElement | null;
    const cusCore = document.getElementById('st-cus-core') as HTMLInputElement | null;
    document.getElementById('btn-st-cus-folder')?.addEventListener('click', async () => {
      const picked = await this.station.pickFolder('Custom System ROM Folder');
      if (picked && cusFolder) cusFolder.value = picked;
    });
    document.getElementById('btn-st-cus-exe')?.addEventListener('click', async () => {
      const picked = await this.station.pickFile('Select Emulator Executable', 'exe');
      if (picked && cusExe) cusExe.value = picked;
    });
    document.getElementById('btn-st-cus-core')?.addEventListener('click', async () => {
      const picked = await this.station.pickFile('Select Emulator Core (.dll)', 'core');
      if (picked && cusCore) cusCore.value = picked;
    });
    document.getElementById('station-custom-form')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const lang = this.settings.lang;
      const nameEl = document.getElementById('st-cus-name') as HTMLInputElement | null;
      const tagEl = document.getElementById('st-cus-tag') as HTMLInputElement | null;
      const extsEl = document.getElementById('st-cus-exts') as HTMLInputElement | null;
      const argsEl = document.getElementById('st-cus-args') as HTMLInputElement | null;
      const name = (nameEl?.value || '').trim();
      const shortTag = (tagEl?.value || '').trim();
      if (!name || !shortTag) return;
      const created = await this.station.addCustomSystem({
        name,
        shortTag,
        folder: (cusFolder?.value || '').trim(),
        exe: (cusExe?.value || '').trim(),
        core: (cusCore?.value || '').trim(),
        args: (argsEl?.value || '').trim(),
        extensions: (extsEl?.value || '').trim(),
        accent: '#ff6a2b',
      });
      if (nameEl) nameEl.value = '';
      if (tagEl) tagEl.value = '';
      if (extsEl) extsEl.value = '';
      if (cusFolder) cusFolder.value = '';
      if (cusExe) cusExe.value = '';
      if (cusCore) cusCore.value = '';
      if (argsEl) argsEl.value = '';
      if (created.folder && this.station.isDesktopHostAvailable()) {
        await this.station.scanAll();
      }
      setSt(tr(lang, 'stCustomAdded').replace('{name}', created.name));
      this.renderStationPanel();
      this.renderHubGrid();
      if (this.bigPicture?.isActive()) this.bigPicture.renderCurrentTab();
    });
  }

  private renderStationPanel(): void {
    const host = document.getElementById('station-systems-list');
    if (!host) return;
    const lang = this.settings.lang;
    const countEl = document.getElementById('station-game-count');
    if (countEl) {
      countEl.textContent = `${this.station.state.games.length} ${tr(lang, 'hubGamesWord')}`;
    }
    const rootInp = document.getElementById('s-station-root') as HTMLInputElement | null;
    if (rootInp) rootInp.value = this.station.state.rootFolder || '';
    const steamChk = document.getElementById('s-station-steam') as HTMLInputElement | null;
    if (steamChk) steamChk.checked = Boolean(this.station.state.includeSteam);

    const isDesk = this.station.isDesktopHostAvailable();
    const statusEl = document.getElementById('station-status');
    if (!isDesk && statusEl && !statusEl.textContent) {
      statusEl.textContent = tr(lang, 'stDesktopOnly');
    }

    host.innerHTML = '';
    const allSys = this.station.getAllSystems().filter((s) => s.kind === 'external');
    for (const sys of allSys) {
      const cfg = this.station.state.systems[sys.id] || { folder: '', exe: '', core: '', args: sys.defaultArgs };
      const gameCount = this.station.state.games.filter((g) => g.system === sys.id).length;

      const card = document.createElement('div');
      card.className = 'st-sys-card';

      const head = document.createElement('div');
      head.className = 'st-sys-head';
      const titleWrap = document.createElement('div');
      titleWrap.className = 'st-sys-title';
      titleWrap.innerHTML = `<span class="st-sys-badge" style="border-color:${sys.accent};color:${sys.accent}">${sys.shortTag}</span><strong>${sys.name}</strong><small>${sys.defaultEmulator}</small>`;
      const rightWrap = document.createElement('div');
      rightWrap.style.cssText = 'display:flex;align-items:center;gap:8px;';
      const cnt = document.createElement('span');
      cnt.className = 'hint';
      cnt.style.margin = '0';
      cnt.textContent = `${gameCount} ${tr(lang, 'hubGamesWord')}`;
      rightWrap.appendChild(cnt);
      if (sys.isCustom) {
        const delBtn = document.createElement('button');
        delBtn.type = 'button';
        delBtn.className = 'btn btn-sm btn-ghost';
        delBtn.textContent = tr(lang, 'stBtnDelete');
        delBtn.addEventListener('click', async () => {
          await this.station.removeCustomSystem(sys.id);
          if (statusEl) statusEl.textContent = tr(lang, 'stCustomDeleted');
          this.renderStationPanel();
          this.renderHubGrid();
          if (this.bigPicture?.isActive()) this.bigPicture.renderCurrentTab();
        });
        rightWrap.appendChild(delBtn);
      }
      head.append(titleWrap, rightWrap);

      const grid = document.createElement('div');
      grid.className = 'st-sys-fields';

      // Folder picker row
      const folderRow = document.createElement('div');
      folderRow.className = 'st-input-row';
      const folderInp = document.createElement('input');
      folderInp.type = 'text';
      folderInp.className = 'text-input';
      folderInp.value = cfg.folder || '';
      folderInp.placeholder = `${tr(lang, 'stFolderPh')} (${sys.extensions})`;
      folderInp.addEventListener('change', () => {
        this.station.state.systems[sys.id] = { ...(this.station.state.systems[sys.id] || cfg), folder: folderInp.value.trim() };
        void this.station.save();
      });
      const folderBtn = document.createElement('button');
      folderBtn.type = 'button';
      folderBtn.className = 'btn btn-sm';
      folderBtn.textContent = tr(lang, 'stBtnBrowseFolder');
      folderBtn.disabled = !isDesk;
      folderBtn.addEventListener('click', async () => {
        const picked = await this.station.pickFolder(`${sys.name} ROMs`);
        if (picked) {
          folderInp.value = picked;
          this.station.state.systems[sys.id] = { ...(this.station.state.systems[sys.id] || cfg), folder: picked };
          await this.station.save();
          const total = await this.station.scanAll();
          if (statusEl) statusEl.textContent = tr(lang, 'stScanDone').replace('{count}', String(total));
          this.renderStationPanel();
          this.renderHubGrid();
          if (this.bigPicture?.isActive()) this.bigPicture.renderCurrentTab();
        }
      });
      folderRow.append(folderInp, folderBtn);
      grid.appendChild(folderRow);

      // Emulator EXE + Optional Core (.dll) + CLI Args rows
      if (sys.id !== 'pc') {
        const exeRow = document.createElement('div');
        exeRow.className = 'st-input-row';
        const exeInp = document.createElement('input');
        exeInp.type = 'text';
        exeInp.className = 'text-input';
        exeInp.value = cfg.exe || '';
        exeInp.placeholder = `${sys.defaultEmulator} (.exe)`;
        exeInp.addEventListener('change', () => {
          this.station.state.systems[sys.id] = { ...(this.station.state.systems[sys.id] || cfg), exe: exeInp.value.trim() };
          void this.station.save();
        });
        const exeBtn = document.createElement('button');
        exeBtn.type = 'button';
        exeBtn.className = 'btn btn-sm';
        exeBtn.textContent = tr(lang, 'stBtnBrowseExe');
        exeBtn.disabled = !isDesk;
        exeBtn.addEventListener('click', async () => {
          const picked = await this.station.pickFile(`${sys.defaultEmulator} (.exe)`, 'exe');
          if (picked) {
            exeInp.value = picked;
            this.station.state.systems[sys.id] = { ...(this.station.state.systems[sys.id] || cfg), exe: picked };
            await this.station.save();
          }
        });
        exeRow.append(exeInp, exeBtn);
        grid.appendChild(exeRow);

        const coreRow = document.createElement('div');
        coreRow.className = 'st-input-row';
        const coreInp = document.createElement('input');
        coreInp.type = 'text';
        coreInp.className = 'text-input';
        coreInp.value = cfg.core || '';
        coreInp.placeholder = tr(lang, 'stCustomCorePh');
        coreInp.addEventListener('change', () => {
          this.station.state.systems[sys.id] = { ...(this.station.state.systems[sys.id] || cfg), core: coreInp.value.trim() };
          void this.station.save();
        });
        const coreBtn = document.createElement('button');
        coreBtn.type = 'button';
        coreBtn.className = 'btn btn-sm';
        coreBtn.textContent = tr(lang, 'stBtnBrowseCore');
        coreBtn.disabled = !isDesk;
        coreBtn.addEventListener('click', async () => {
          const picked = await this.station.pickFile(`${sys.name} Core (.dll)`, 'core');
          if (picked) {
            coreInp.value = picked;
            const prev = this.station.state.systems[sys.id] || cfg;
            const nextArgs = prev.args && prev.args.includes('{core}') ? prev.args : '-f -L "{core}" "{rom}"';
            this.station.state.systems[sys.id] = { ...prev, core: picked, args: nextArgs };
            await this.station.save();
            this.renderStationPanel();
          }
        });
        coreRow.append(coreInp, coreBtn);
        grid.appendChild(coreRow);
      }

      card.append(head, grid);
      host.appendChild(card);
    }
  }

  private showTab(name: string): void {
    this.stopListening();
    this.clearSettingsSearchFn?.();
    const tabs = Array.from(this.psDlg.querySelectorAll<HTMLElement>('[data-tab]'));
    let activeLabel = '';
    tabs.forEach((t) => {
      const isOn = t.dataset.tab === name;
      t.classList.toggle('active', isOn);
      if (isOn) activeLabel = t.textContent?.trim() || name;
    });
    this.psDlg.querySelectorAll<HTMLElement>('[data-panel]').forEach((p) =>
      p.classList.toggle('active', p.dataset.panel === name)
    );
    const psBody = this.psDlg.querySelector<HTMLElement>('.dlg-body.ps-content');
    if (psBody) psBody.scrollTop = 0;
    const sub = document.getElementById('ps-active-cat-label');
    if (sub && activeLabel) sub.textContent = activeLabel;
    if (window.innerWidth <= 820) this.psDlg.classList.add('mobile-detail');
    if (name === 'friends') void this.renderAppFriendsPanel();
    if (name === 'libraries') this.renderLibraryKeysPanel();
    if (name === 'storage') void this.renderStoragePanel();
    if (name === 'station') this.renderStationPanel();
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
    document.getElementById('exp-cores-drawer')?.classList.toggle('hidden', !this.settings.experimentalCoresEnabled);
    document.querySelectorAll<HTMLElement>('[data-exp-core="1"]').forEach((el) => el.classList.toggle('hidden', !this.settings.experimentalCoresEnabled));
    this.refreshOutputs();
  }

  private refreshOutputs(): void {
    const s = this.settings;
    const isTr = s.lang === 'tr';
    const pct = (v: number) => (isTr ? `%${v}` : `${v}%`);
    const text: Record<string, string> = {
      volume: s.muted ? tr(s.lang, 'outMuted') : pct(s.volume),
      scanlineStrength: pct(s.scanlineStrength),
      brightness: pct(s.brightness ?? 100),
      contrast: pct(s.contrast ?? 100),
      saturation: pct(s.saturation ?? 100),
      bpOverscan: pct(s.bpOverscan ?? 0),
      bpBgVideoVolume: pct(s.bpBgVideoVolume ?? 30),
      bpBgVideoBlur: `${s.bpBgVideoBlur ?? 8}px`,
      rpBitrateMbps: `${s.rpBitrateMbps ?? 12} Mbps`,
      rpJpegQuality: pct(s.rpJpegQuality ?? 78),
      rpAudioVolume: pct(s.rpAudioVolume ?? 100),
      touchOpacity: pct(s.touchOpacity ?? 72),
      deadzone: pct(s.deadzone),
      frameDelay: `${s.frameDelay} ${tr(s.lang, 'outFrameShort')} · ${Math.round(s.frameDelay * 16.67)} ms`,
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
      case 'experimentalCoresEnabled':
        document.getElementById('exp-cores-drawer')?.classList.toggle('hidden', !s.experimentalCoresEnabled);
        document.querySelectorAll<HTMLElement>('[data-exp-core="1"]').forEach((el) => el.classList.toggle('hidden', !s.experimentalCoresEnabled));
        break;
      case 'touchPadMode':
        this.touchAutoHide.setMode(s.touchPadMode);
        this.mobileOverlayManualState = s.touchPadMode === 'always' ? 'shown' : s.touchPadMode === 'hidden' ? 'hidden' : 'auto';
        this.syncTouchGamepadVisibility();
        break;
      case 'webglShader':
        if (!this.webglShader) this.webglShader = new WebGlRetroShader(this.canvas);
        this.webglShader.setPreset(s.webglShader || 'none');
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
      case 'bpBootAnim':
      case 'bpBootStyle':
      case 'bpBgVideo':
      case 'bpBgVideoSound':
      case 'bpBgMediaMode':
      case 'bpAutoFetchMedia':
      case 'bpBgVideoVolume':
      case 'bpBgVideoBlur':
        this.bigPicture?.applyVideoSettings();
        break;
      case 'uiSfxPack':
        playGlobalUiSfx('select', s.volume, s.muted, true, s.uiSfxPack || 'console-glass');
        break;
      case 'bpLayout':
        this.bigPicture?.applyLayout();
        break;
      case 'bpDynamicAccent':
        if (this.bigPicture?.isActive()) this.bigPicture.renderCurrentTab();
        break;
      case 'speedrunTimer':
        this.toggleSpeedrunHud(Boolean(s.speedrunTimer));
        break;
      case 'normalHoverPreview':
        if (!s.normalHoverPreview) this.closeHubPreviewDrawer();
        break;
      case 'rpDirectP2POnly': {
        const chk = document.getElementById('rp-direct-p2p-chk') as HTMLInputElement | null;
        if (chk) chk.checked = Boolean(s.rpDirectP2POnly);
        break;
      }
      case 'scanlines':
      case 'scanlineStrength':
      case 'videoFilter':
      case 'bezel':
      case 'brightness':
      case 'contrast':
      case 'saturation':
      case 'cinemaFocus':
      case 'bpUiSfx':
      case 'bpAutoGamepad':
      case 'bpOverscan':
      case 'touchOpacity':
      case 'touchHaptics':
      case 'smoothing':
      case 'aspect':
      case 'showStats':
      case 'showPad':
        if (document.body.classList.contains('is-mobile')) {
          this.mobileOverlayManualState = s.showPad ? 'shown' : 'hidden';
          this.syncTouchGamepadVisibility();
        }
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
      this.setStatus(tr(this.settings.lang, 'romCacheCleared'), 'ok');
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
      star.innerHTML = svgIcon(item.favorite ? 'star-fill' : 'star-outline', 'i', 14);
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
    this.bindRewindAndFastForward();
    this.bindGameProfileCard();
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
    } catch { }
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
    if (slot === 1 && this.settings.accountCloudSaves && this.account.getToken()) {
      const base = this.resolveEffectiveServerUrl() || 'https://mrtcade.online';
      void this.accountCloudClient.uploadSlot(base, this.account.getToken()!, {
        romHash: this.currentRom.hash,
        gameName: this.currentRom.name.replace(/\.[^.]+$/, ''),
        consoleType: this.currentRom.consoleType,
        slotKind: 'slot1',
        bytes,
      }).then((r) => {
        if (r.ok) void this.refreshAccountCloudSavesUi();
      });
    }
    if (this.settings.rumble) this.input.triggerRumble(60, 0.2, 0.3);
    this.setStatus(
      `${tr(this.settings.lang, 'slotSavedMsg').replace('{n}', String(slot))} (${(bytes.byteLength / 1024).toFixed(0)} KB)`,
      'ok'
    );
    if (this.saveSlotsDialog.open) void this.renderSaveSlots();
  }

  private async loadFromSlot(slot: number): Promise<void> {
    if (!this.currentRom || !this.core || !this.engine || this.input.webGameMode) return;
    const rec = await romCache.loadStateSlot(this.currentRom.hash, slot);
    if (!rec) {
      this.setStatus(tr(this.settings.lang, 'slotEmptyMsg').replace('{n}', String(slot)), 'warn');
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
    this.setStatus(tr(this.settings.lang, 'slotLoadedMsg').replace('{n}', String(slot)), 'ok');
    if (this.saveSlotsDialog.open) this.saveSlotsDialog.close();
  }

  private async renderSaveSlots(): Promise<void> {
    const grid = $('save-slots-grid');
    const lang = this.settings.lang;
    const rom = this.currentRom;
    const existing = rom && !this.input.webGameMode ? await romCache.listStateSlots(rom.hash) : [];
    const elapsedSec = this.sessionPlayStartAt > 0 ? Math.floor((Date.now() - this.sessionPlayStartAt) / 1000) : 0;
    renderVisualSaveSlotsGrid({
      container: grid,
      romHash: rom?.hash || '',
      romName: rom?.name || '',
      webGameMode: this.input.webGameMode,
      sessionElapsedSec: elapsedSec,
      slots: existing,
      t: (k, fb) => {
        const v = tr(lang, k);
        return v && v !== k ? v : fb;
      },
      onSave: async (slot) => this.saveToSlot(slot),
      onLoad: async (slot) => this.loadFromSlot(slot),
      onDelete: async (slot) => {
        if (!this.currentRom) return;
        await romCache.deleteStateSlot(this.currentRom.hash, slot);
        void this.renderSaveSlots();
      },
      onExport: async (slot) => {
        if (!this.currentRom) return;
        const rec = await romCache.loadStateSlot(this.currentRom.hash, slot);
        if (!rec) return;
        const blob = new Blob([rec.bytes as unknown as BlobPart], { type: 'application/octet-stream' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        const safe = this.currentRom.name.replace(/[^a-z0-9_-]+/gi, '_').slice(0, 32);
        a.href = url;
        a.download = `${safe}-slot${slot}.mrtstate`;
        a.click();
        window.setTimeout(() => URL.revokeObjectURL(url), 1500);
      },
      onImport: async (slot, file) => {
        if (!this.currentRom) return;
        const bytes = new Uint8Array(await file.arrayBuffer());
        if (!bytes.byteLength) return;
        await romCache.saveStateSlot(this.currentRom.hash, slot, bytes, '', this.engine?.getCurrentFrame() ?? 0);
        void this.renderSaveSlots();
      },
    });
  }

  private getActivePlaySystem(): PlayStageSystem {
    if (this.pcCoreNetplay?.isActive()) {
      return this.pcCoreNetplay.getCore() === 'xemu' ? 'xbox' : 'ps2';
    }
    const rawCon = String(this.currentRom?.consoleType || this.consoleType || 'nes').toLowerCase();
    const allowed: PlayStageSystem[] = ['nes', 'snes', 'gba', 'sega', 'ps1', 'ps2', 'xbox', 'n64', 'psp', 'dc', 'flash', 'web'];
    return (allowed.includes(rawCon as PlayStageSystem) ? rawCon : 'nes') as PlayStageSystem;
  }

  private syncRetroToolbarVisibility(): void {
    const canSoloRetro = Boolean(
      this.engine &&
      this.core &&
      this.core.supportsFastRollback &&
      !this.connected &&
      !this.input.webGameMode &&
      !this.settings.raHardcore
    );
    document.getElementById('btn-rewind')?.classList.toggle('hidden', !canSoloRetro || !this.settings.rewindEnabled);
    document.getElementById('btn-fast-forward')?.classList.toggle('hidden', !canSoloRetro);
    const ffBtn = document.getElementById('btn-fast-forward');
    if (ffBtn) {
      ffBtn.textContent = `${this.activeFfFactor}x`;
      ffBtn.classList.toggle('active', this.activeFfFactor > 1);
    }
  }

  private bindRewindAndFastForward(): void {
    const rwBtn = document.getElementById('btn-rewind');
    const ffBtn = document.getElementById('btn-fast-forward');
    const setRewind = (on: boolean) => {
      if (!this.engine || this.connected) return;
      this.engine.setRewinding(on);
      rwBtn?.classList.toggle('active', on);
    };
    rwBtn?.addEventListener('pointerdown', (e) => { e.preventDefault(); setRewind(true); });
    rwBtn?.addEventListener('pointerup', () => setRewind(false));
    rwBtn?.addEventListener('pointerleave', () => setRewind(false));
    rwBtn?.addEventListener('pointercancel', () => setRewind(false));

    const cycleFf = () => {
      if (!this.engine || this.connected) return;
      this.activeFfFactor = this.activeFfFactor === 1 ? 2 : this.activeFfFactor === 2 ? 3 : 1;
      this.engine.setFastForward(this.activeFfFactor);
      if (ffBtn) {
        ffBtn.textContent = `${this.activeFfFactor}x`;
        ffBtn.classList.toggle('active', this.activeFfFactor > 1);
      }
    };
    ffBtn?.addEventListener('click', cycleFf);

    window.addEventListener('keydown', (e) => {
      if (this.activeView !== 'play' || this.connected || this.input.webGameMode) return;
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (e.code === 'Backspace' && this.settings.rewindEnabled && !this.settings.raHardcore && this.core?.supportsFastRollback) {
        e.preventDefault();
        setRewind(true);
      } else if (e.code === 'Tab' && !e.shiftKey && this.core?.supportsFastRollback) {
        e.preventDefault();
        cycleFf();
      }
    });
    window.addEventListener('keyup', (e) => {
      if (e.code === 'Backspace') setRewind(false);
    });
  }

  private applyPerGameProfileForRom(gameKey: string): void {
    this.restoreGlobalProfileBackup();
    const prof = getGameProfile(gameKey);
    if (!prof) {
      this.activeGameProfileKey = gameKey;
      this.syncGameProfileCard();
      return;
    }
    this.globalSettingsBackup = {
      webglShader: this.settings.webglShader,
      videoFilter: this.settings.videoFilter,
      aspect: this.settings.aspect,
      scanlines: this.settings.scanlines,
      rewindEnabled: this.settings.rewindEnabled,
      runAheadFrames: this.settings.runAheadFrames,
    };
    if (prof.webglShader !== undefined) this.settings.webglShader = prof.webglShader;
    if (prof.videoFilter !== undefined) this.settings.videoFilter = prof.videoFilter;
    if (prof.aspect !== undefined) this.settings.aspect = prof.aspect;
    if (prof.scanlines !== undefined) this.settings.scanlines = prof.scanlines;
    if (prof.rewindEnabled !== undefined) this.settings.rewindEnabled = prof.rewindEnabled;
    if (prof.runAheadFrames !== undefined) this.settings.runAheadFrames = prof.runAheadFrames;
    this.activeGameProfileKey = gameKey;
    this.applyDisplay();
    this.syncGameProfileCard();
  }

  private restoreGlobalProfileBackup(): void {
    if (!this.globalSettingsBackup) return;
    const b = this.globalSettingsBackup;
    this.globalSettingsBackup = null;
    this.settings.webglShader = b.webglShader;
    this.settings.videoFilter = b.videoFilter;
    this.settings.aspect = b.aspect;
    this.settings.scanlines = b.scanlines;
    this.settings.rewindEnabled = b.rewindEnabled;
    this.settings.runAheadFrames = b.runAheadFrames;
    this.applyDisplay();
  }

  private syncGameProfileCard(): void {
    const card = document.getElementById('stage-game-profile-card');
    if (!card) return;
    const key = this.currentRom?.hash || '';
    card.classList.toggle('hidden', !key || this.input.webGameMode);
    if (!key) return;
    const prof = getGameProfile(key);
    const shaderSel = document.getElementById('sgp-shader') as HTMLSelectElement | null;
    const aspectSel = document.getElementById('sgp-aspect') as HTMLSelectElement | null;
    const raSel = document.getElementById('sgp-runahead') as HTMLSelectElement | null;
    const filterSel = document.getElementById('sgp-filter') as HTMLSelectElement | null;
    const scanChk = document.getElementById('sgp-scanlines') as HTMLInputElement | null;
    const rwChk = document.getElementById('sgp-rewind') as HTMLInputElement | null;
    if (shaderSel) shaderSel.value = prof?.webglShader || '';
    if (aspectSel) aspectSel.value = prof?.aspect || '';
    if (raSel) raSel.value = prof?.runAheadFrames !== undefined ? String(prof.runAheadFrames) : '';
    if (filterSel) filterSel.value = prof?.videoFilter || '';
    if (scanChk) scanChk.checked = prof?.scanlines !== undefined ? prof.scanlines : this.settings.scanlines;
    if (rwChk) rwChk.checked = prof?.rewindEnabled !== undefined ? prof.rewindEnabled : this.settings.rewindEnabled;
  }

  private bindGameProfileCard(): void {
    const update = (patch: Partial<Omit<ReturnType<typeof getGameProfile> & {}, 'gameKey' | 'updatedAt'>>) => {
      const key = this.currentRom?.hash || this.activeGameProfileKey;
      if (!key) return;
      saveGameProfile(key, patch as any);
      this.applyPerGameProfileForRom(key);
      if (this.engine) {
        this.engine.setRewindEnabled(this.settings.rewindEnabled && !this.connected && !this.settings.raHardcore);
        this.engine.setRunAheadFrames(this.connected ? 0 : (this.settings.runAheadFrames || 0));
      }
      this.syncRetroToolbarVisibility();
    };
    document.getElementById('sgp-shader')?.addEventListener('change', (e) => {
      const v = (e.target as HTMLSelectElement).value;
      update({ webglShader: (v || undefined) as any });
    });
    document.getElementById('sgp-aspect')?.addEventListener('change', (e) => {
      const v = (e.target as HTMLSelectElement).value;
      update({ aspect: (v || undefined) as any });
    });
    document.getElementById('sgp-runahead')?.addEventListener('change', (e) => {
      const v = (e.target as HTMLSelectElement).value;
      update({ runAheadFrames: (v === '' ? undefined : Number(v)) as any });
    });
    document.getElementById('sgp-filter')?.addEventListener('change', (e) => {
      const v = (e.target as HTMLSelectElement).value;
      update({ videoFilter: (v || undefined) as any });
    });
    document.getElementById('sgp-scanlines')?.addEventListener('change', (e) => {
      update({ scanlines: (e.target as HTMLInputElement).checked });
    });
    document.getElementById('sgp-rewind')?.addEventListener('change', (e) => {
      update({ rewindEnabled: (e.target as HTMLInputElement).checked });
    });
    document.getElementById('btn-sgp-reset')?.addEventListener('click', () => {
      const key = this.currentRom?.hash || this.activeGameProfileKey;
      if (!key) return;
      deleteGameProfile(key);
      this.restoreGlobalProfileBackup();
      this.syncGameProfileCard();
      this.syncRetroToolbarVisibility();
    });
  }

  private isCheatSoloAllowed(): boolean {
    return !this.connected && !this.settings.raHardcore && !this.activeScoreRace;
  }

  private captureStageThumbDataUrl(): string {
    try {
      const useVideo = !this.remoteVideo.classList.contains('hidden') && this.remoteVideo.videoWidth > 0;
      const t = document.createElement('canvas');
      t.width = 240;
      t.height = 135;
      const ctx = t.getContext('2d');
      if (!ctx) return '';
      if (useVideo) ctx.drawImage(this.remoteVideo, 0, 0, t.width, t.height);
      else ctx.drawImage(this.canvas, 0, 0, t.width, t.height);
      return t.toDataURL('image/jpeg', 0.72);
    } catch {
      return '';
    }
  }

  private startRollingClipIfEnabled(): void {
    this.rollingClip.stop();
    if (!this.settings.rollingClipEnabled) return;
    try {
      let stream: MediaStream | null = null;
      if (!this.remoteVideo.classList.contains('hidden') && this.remoteVideo.srcObject instanceof MediaStream) {
        stream = this.remoteVideo.srcObject;
      } else if (typeof (this.canvas as any).captureStream === 'function') {
        stream = (this.canvas as any).captureStream(30);
      }
      if (stream) this.rollingClip.start(stream);
    } catch {}
  }

  private async saveLast30sHighlight(): Promise<void> {
    if (this.activeView !== 'play') return;
    const cap = await this.rollingClip.captureLast30s();
    if (!cap || !cap.blob || cap.blob.size === 0) {
      this.setStatus('Play a few seconds with Rolling 30s Clips enabled before saving a highlight.', 'warn');
      return;
    }
    const gameName = (this.currentRom?.name || 'mrtcade').replace(/\.[^.]+$/, '');
    const consoleType = this.currentRom?.consoleType || 'retro';
    try {
      await saveMediaItem({
        kind: 'clip',
        title: `${gameName} Highlight`,
        gameName,
        consoleType,
        createdAt: Date.now(),
        durationSec: cap.durationSec,
        mimeType: cap.mimeType,
        thumbDataUrl: this.captureStageThumbDataUrl(),
        blob: cap.blob,
      });
      this.setStatus(`Saved last ${cap.durationSec}s highlight clip to Media Gallery.`, 'ok');
    } catch {
      this.setStatus('Could not save highlight clip to Media Gallery.', 'err');
    }
  }

  private bindCaptureControls(): void {
    $('btn-screenshot').addEventListener('click', () => this.takeScreenshot());
    $('btn-record-clip').addEventListener('click', () => void this.toggleRecordClip());
    document.getElementById('btn-save-last-30s')?.addEventListener('click', () => void this.saveLast30sHighlight());

    this.cheatRamDrawer = new CheatRamDrawerController({
      cheatEngine: this.cheatEngine,
      getLang: () => this.settings.lang,
      getCore: () => this.core,
      getRomInfo: () => this.currentRom ? { hash: this.currentRom.hash, name: this.currentRom.name, consoleType: this.currentRom.consoleType } : null,
      isSoloAllowed: () => this.isCheatSoloAllowed(),
      onStatus: (m, l) => this.setStatus(m, l),
    });
    this.cheatRamDrawer.bind();
    document.getElementById('btn-cheat-ram')?.addEventListener('click', () => this.cheatRamDrawer?.open('ram'));

    this.discMcPanel = new DiscMemcardPanelController({
      getCore: () => this.core,
      getLang: () => this.settings.lang,
      getRomInfo: () => this.currentRom ? { name: this.currentRom.name, hash: this.currentRom.hash, consoleType: this.currentRom.consoleType, diskPath: this.currentPs1DiskPath || undefined } : null,
      getKnownGameNames: () => this.getCombinedStationGames().map((g) => g.path || g.title || ''),
      onStatus: (m, l) => this.setStatus(m, l),
    });
    this.discMcPanel.bind();
    document.getElementById('btn-disc-swap')?.addEventListener('click', () => {
      const con = this.currentRom?.consoleType;
      this.discMcPanel?.open(con === 'ps1' || con === 'ps2' ? 'discs' : 'memcards');
    });

    this.mediaGallery = new MediaGalleryController({
      getServerUrl: () => this.resolveEffectiveServerUrl() || 'https://mrtcade.online',
      getLang: () => this.settings.lang,
      getAuthToken: () => this.account.getToken(),
      onStatus: (m, l) => this.setStatus(m, l),
    });
    this.mediaGallery.bind();
    document.getElementById('btn-media-gallery')?.addEventListener('click', () => this.setView('media'));
    document.getElementById('btn-replay-mrtr')?.addEventListener('click', () => {
      const snap = this.replayRecorder.isRecording() ? this.replayRecorder.stop() : this.lastReplayFile;
      if (!snap || snap.events.length === 0) {
        this.setStatus('Play a solo retro game first to capture a .mrtr replay.', 'warn');
        return;
      }
      this.lastReplayFile = snap;
      const blob = exportReplayFile(snap);
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      const base = (snap.romName || 'run').replace(/[^a-z0-9_-]+/gi, '_').slice(0, 32);
      a.download = `${base}-${snap.score || 0}.mrtr`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1500);
      this.setStatus('Exported .mrtr replay file.', 'ok');
      if (this.currentRom && !this.connected) {
        this.replayRecorder.start(this.currentRom.hash, this.currentRom.name, this.currentRom.consoleType);
      }
    });

    // Account Cloud Saves UI (Zero-Config)
    document.getElementById('btn-acct-cloud-sync')?.addEventListener('click', () => {
      void this.refreshAccountCloudSavesUi();
    });
    void this.refreshAccountCloudSavesUi();

    // Android touch auto-hide restore on screen tap
    document.addEventListener('touchstart', () => {
      if (this.mobileOverlayManualState === 'hidden') return;
      if (this.touchAutoHide.onScreenTouch()) {
        document.getElementById('touch-gamepad')?.classList.remove('touch-auto-hidden');
        if (this.activeView === 'play' && !document.getElementById('touch-gamepad')?.classList.contains('hidden')) {
          document.getElementById('mob-hud-pad')?.classList.add('active');
        }
      }
    }, { passive: true });
    window.setInterval(() => {
      if (this.activeView !== 'play') return;
      if (this.mobileOverlayManualState === 'shown') return;
      const tg = document.getElementById('touch-gamepad');
      if (!tg || tg.classList.contains('hidden')) return;
      const pads = typeof navigator.getGamepads === 'function' ? navigator.getGamepads() : [];
      this.touchAutoHide.setMode(this.settings.touchPadMode);
      if (this.touchAutoHide.onGamepadsPolled(pads)) {
        tg.classList.add('touch-auto-hidden');
        document.getElementById('mob-hud-pad')?.classList.remove('active');
      }
    }, 250);
  }

  private statsConnectedSafe(): boolean {
    return Boolean(this.connected);
  }

  private async refreshAccountCloudSavesUi(): Promise<void> {
    const usageEl = document.getElementById('acct-cloud-usage');
    const listEl = document.getElementById('acct-cloud-list');
    const token = this.account.getToken();
    if (!token) {
      if (usageEl) usageEl.textContent = 'Sign in required';
      if (listEl) listEl.innerHTML = '<div class="hint">Sign in to your mrtcade account to enable zero-config cloud saves.</div>';
      return;
    }
    const base = this.resolveEffectiveServerUrl() || 'https://mrtcade.online';
    const res = await this.accountCloudClient.listSaves(base, token);
    if (!res.ok) {
      if (usageEl) usageEl.textContent = 'Offline';
      return;
    }
    if (usageEl) {
      usageEl.textContent = `${(res.totalBytes / 1024).toFixed(0)} KB / ${Math.round(res.maxUserBytes / (1024 * 1024))} MB`;
    }
    if (!listEl) return;
    if (res.items.length === 0) {
      listEl.innerHTML = '<div class="hint">No cloud saves uploaded yet. Quick-save (F5) in any retro game to sync automatically.</div>';
      return;
    }
    listEl.innerHTML = res.items.map((it) =>
      `<div class="cr-row"><span><strong>${it.gameName.replace(/</g, '&lt;')}</strong> <span class="hint">${it.consoleType.toUpperCase()} · ${(it.size / 1024).toFixed(1)} KB · ${it.deviceName}</span></span><span class="hint">${new Date(it.updatedAt).toLocaleDateString()}</span></div>`
    ).join('');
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
        const gameName = (this.currentRom?.name || 'mrtcade').replace(/\.[^.]+$/, '');
        void saveMediaItem({
          kind: 'screenshot',
          title: `${gameName} Screenshot`,
          gameName,
          consoleType: this.currentRom?.consoleType || 'retro',
          createdAt: Date.now(),
          mimeType: 'image/png',
          thumbDataUrl: this.captureStageThumbDataUrl(),
          blob,
        }).catch(() => {});
        this.setStatus(tr(this.settings.lang, 'toastScreenshotSaved'), 'ok');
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
        const gameName = (this.currentRom?.name || 'mrtcade').replace(/\.[^.]+$/, '');
        void saveMediaItem({
          kind: 'clip',
          title: `${gameName} Clip`,
          gameName,
          consoleType: this.currentRom?.consoleType || 'retro',
          createdAt: Date.now(),
          mimeType: 'video/webm',
          thumbDataUrl: this.captureStageThumbDataUrl(),
          blob,
        }).catch(() => {});
        this.setStatus(tr(this.settings.lang, 'toastClipSaved'), 'ok');
      };
      rec.start(250);
      this.mediaRecorder = rec;
      btn.classList.add('recording');
      this.setStatus(tr(this.settings.lang, 'toastClipRecording'), 'ok');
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
    const lang = this.settings.lang;
    if (!base) {
      countEl.textContent = tr(lang, 'pillDirectP2p');
      listEl.innerHTML = `<div class="hint">${tr(lang, 'lobbyDirectHint')}</div>`;
      return;
    }

    try {
      const res = await fetch(`${base}/api/lobby`, { cache: 'no-store' });
      if (!res.ok) throw new Error('HTTP ' + res.status);
      const data = await res.json();
      const rooms: LobbyRoomItem[] = Array.isArray(data.rooms) ? data.rooms : [];
      countEl.textContent = `${data.onlinePlayers ?? 0} ${tr(lang, 'hubOnlineWord')} · ${rooms.length} ${tr(lang, 'hubRoomsWord')}`;

      listEl.innerHTML = '';
      if (rooms.length === 0) {
        listEl.innerHTML = `<div class="hint">${tr(lang, 'hubNoRooms')}</div>`;
        return;
      }

      for (const r of rooms) {
        const card = document.createElement('div');
        card.className = 'ilob-card';

        const top = document.createElement('div');
        top.className = 'ilob-top';
        const title = document.createElement('div');
        title.className = 'ilob-title';
        if (r.hasPassword) {
          title.innerHTML = `${svgIcon('lock', 'i', 13)} <span></span>`;
          const sp = title.querySelector('span');
          if (sp) sp.textContent = r.romName;
        } else {
          title.textContent = r.romName;
        }
        const badge = document.createElement('span');
        badge.className = 'recent-tag';
        badge.textContent = String(r.consoleType || 'nes').toUpperCase();
        top.append(title, badge);

        const meta = document.createElement('div');
        meta.className = 'ilob-meta';
        const curPlayers = r.players || (r.guestNick ? 2 : 1);
        const maxPlayers = r.maxPlayers || 2;
        meta.textContent = r.guestNick
          ? `${r.hostNick} vs ${r.guestNick} · ${curPlayers}/${maxPlayers}${r.spectators ? ` · ${r.spectators}` : ''}`
          : `${r.hostNick} · ${curPlayers}/${maxPlayers} · ${r.state === 'waiting' ? tr(this.settings.lang, 'lobbyStateWaiting') : tr(this.settings.lang, 'lobbyStatePlaying')}`;

        const actions = document.createElement('div');
        actions.className = 'ilob-actions';

        if (r.state === 'waiting' && !r.isDemo) {
          const joinBtn = document.createElement('button');
          joinBtn.type = 'button';
          joinBtn.className = 'btn btn-sm btn-accent';
          joinBtn.textContent = tr(this.settings.lang, 'lobbyJoinBtn');
          joinBtn.addEventListener('click', () => {
            let pw = '';
            if (r.hasPassword) {
              pw = window.prompt(tr(this.settings.lang, 'lobbyPwPrompt')) ?? '';
              if (!pw) return;
            }
            this.setPanelMode('guest');
            $<HTMLInputElement>('txt-guest-offer-input').value = r.roomCode;
            $<HTMLInputElement>('txt-guest-password').value = pw;
            void this.joinWithCode();
          });
          actions.appendChild(joinBtn);
        }

        if (!r.isDemo && r.allowSpectators !== false) {
          const watchBtn = document.createElement('button');
          watchBtn.type = 'button';
          watchBtn.className = 'btn btn-sm';
          watchBtn.innerHTML = `${svgIcon('eye', 'i', 13)} <span></span>`;
          const wsp = watchBtn.querySelector('span');
          if (wsp) wsp.textContent = tr(this.settings.lang, 'lobbyWatchBtn');
          watchBtn.addEventListener('click', () => {
            let pw = '';
            if (r.hasPassword) {
              pw = window.prompt(tr(this.settings.lang, 'lobbyPwPrompt')) ?? '';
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
      listEl.innerHTML = `<div class="hint">${tr(lang, 'lobbyLoadErr')}</div>`;
    }
  }

  private spectatingTimeoutId: number | null = null;

  private async sendBinaryChunksToSpectator(
    dc: RTCDataChannel,
    kindByte: number,
    bytes: Uint8Array,
    doneMsg: Record<string, unknown>
  ): Promise<void> {
    const CHUNK = 16000;
    for (let off = 0; off < bytes.byteLength; off += CHUNK) {
      if (dc.readyState !== 'open') return;
      while (dc.bufferedAmount > 256 * 1024 && dc.readyState === 'open') {
        await new Promise((r) => setTimeout(r, 8));
      }
      if (dc.readyState !== 'open') return;
      const slice = bytes.subarray(off, Math.min(off + CHUNK, bytes.byteLength));
      const pkt = new Uint8Array(1 + slice.byteLength);
      pkt[0] = kindByte;
      pkt.set(slice, 1);
      dc.send(pkt);
    }
    if (dc.readyState === 'open') {
      dc.send(JSON.stringify(doneMsg));
    }
  }

  private async pushSpectatorStateSync(spectatorId: string): Promise<void> {
    const entry = this.spectatorSyncDcs.get(spectatorId);
    if (!entry || entry.sending || entry.dc.readyState !== 'open' || !this.core) return;
    entry.sending = true;
    try {
      const frame = this.engine?.getCurrentFrame() ?? 0;
      const stateBytes = await this.core.saveStateAsync();
      if (stateBytes && stateBytes.byteLength > 0 && entry.dc.readyState === 'open') {
        entry.ready = true;
        await this.sendBinaryChunksToSpectator(entry.dc, 0x02, stateBytes, {
          t: 'state_done',
          frame,
          size: stateBytes.byteLength,
        });
        entry.lastResyncMs = performance.now();
      }
    } catch {
      // ignore transient savestate failures
    } finally {
      entry.sending = false;
    }
  }

  private broadcastSpectatorInput(frame: number, p1: number, p2: number): void {
    if (this.spectatorSyncDcs.size === 0) return;
    const pkt = new Uint8Array(13);
    const dv = new DataView(pkt.buffer);
    pkt[0] = 0x03;
    dv.setUint32(1, frame >>> 0, true);
    dv.setUint32(5, p1 >>> 0, true);
    dv.setUint32(9, p2 >>> 0, true);
    const now = performance.now();
    for (const [sid, entry] of this.spectatorSyncDcs.entries()) {
      if (!entry.ready || entry.dc.readyState !== 'open') continue;
      try {
        if (entry.dc.bufferedAmount < 128 * 1024) {
          entry.dc.send(pkt);
        }
      } catch { }
      // Periodic 15s deterministic state checkpoint so libretro spectators never drift
      if (!entry.sending && now - entry.lastResyncMs > 15000) {
        entry.lastResyncMs = now;
        void this.pushSpectatorStateSync(sid);
      }
    }
  }

  private bindSpectatorHostHooks(): void {
    this.roomSignaler.onSpectateJoin = async (spectatorId, nick) => {
      if (this.settings.allowSpectators === false) return;
      try {
        const isPcCore = Boolean(
          this.pcCoreNetplay?.isActive() || this.consoleType === 'ps2' || this.consoleType === 'xbox'
        );
        const useDeterministicSync = Boolean(
          !isPcCore && this.core && !(this.core instanceof WebGameCore) && this.currentRom
        );
        let stream: MediaStream | null = null;
        if (isPcCore) {
          stream = await this.ensurePcCoreScreenShareStream(false);
          if (!stream) return;
        } else if (!useDeterministicSync) {
          if (this.core instanceof WebGameCore) {
            stream = await this.core.captureGameStream(30);
          } else if (typeof (this.canvas as any).captureStream === 'function') {
            stream = (this.canvas as any).captureStream(30);
          }
          if (!stream) return;
        }

        const iceServers =
          this.roomSignaler.sessionInfo?.iceServers && this.roomSignaler.sessionInfo.iceServers.length > 0
            ? this.roomSignaler.sessionInfo.iceServers
            : [{ urls: 'stun:stun.l.google.com:19302' }, { urls: 'stun:stun.cloudflare.com:3478' }];
        const pc = new RTCPeerConnection({
          iceServers,
          iceTransportPolicy: 'all',
        });
        this.spectatorPcs.set(spectatorId, pc);
        pc.onicecandidate = (ev) => {
          if (ev.candidate) {
            this.roomSignaler.sendSpectateIce(spectatorId, ev.candidate.toJSON());
          }
        };
        pc.oniceconnectionstatechange = () => {
          if (pc.iceConnectionState === 'failed' || pc.iceConnectionState === 'closed') {
            try { pc.close(); } catch { }
            this.spectatorPcs.delete(spectatorId);
            this.spectatorSyncDcs.delete(spectatorId);
          }
        };

        if (useDeterministicSync && this.currentRom) {
          const romSnap = this.currentRom;
          const dc = pc.createDataChannel('spectate-sync', { ordered: true });
          dc.binaryType = 'arraybuffer';
          const entry = { dc, ready: false, sending: false, lastResyncMs: performance.now() };
          this.spectatorSyncDcs.set(spectatorId, entry);
          dc.onopen = () => {
            try {
              dc.send(JSON.stringify({
                t: 'init',
                romName: romSnap.name,
                romHash: romSnap.hash,
                romSize: romSnap.data.byteLength,
                consoleType: romSnap.consoleType,
                frame: this.engine?.getCurrentFrame() ?? 0,
              }));
            } catch { }
          };
          dc.onclose = () => {
            this.spectatorSyncDcs.delete(spectatorId);
          };
          dc.onmessage = async (ev) => {
            if (typeof ev.data !== 'string') return;
            let msg: any;
            try { msg = JSON.parse(ev.data); } catch { return; }
            if (msg.t === 'need_rom') {
              if (!this.settings.allowAutoSendRom || !this.currentRom) {
                try { dc.send(JSON.stringify({ t: 'rom_denied' })); } catch { }
                return;
              }
              entry.sending = true;
              try {
                await this.sendBinaryChunksToSpectator(dc, 0x01, this.currentRom.data, {
                  t: 'rom_done',
                  size: this.currentRom.data.byteLength,
                });
              } finally {
                entry.sending = false;
              }
            } else if (msg.t === 'ready') {
              await this.pushSpectatorStateSync(spectatorId);
            }
          };
        } else if (stream) {
          for (const track of stream.getTracks()) {
            pc.addTrack(track, stream);
          }
        }

        const offer = await pc.createOffer();
        await pc.setLocalDescription(offer);
        if (pc.localDescription?.sdp) {
          this.roomSignaler.sendSpectateOffer(spectatorId, pc.localDescription.sdp);
          this.setStatus(`${nick} · ${tr(this.settings.lang, 'spectatorJoined')}`, 'info');
        }
      } catch { }
    };

    this.roomSignaler.onSpectateAnswer = async (spectatorId, sdp) => {
      const pc = this.spectatorPcs.get(spectatorId);
      if (!pc) return;
      try {
        await pc.setRemoteDescription({ type: 'answer', sdp });
      } catch { }
    };

    this.roomSignaler.onSpectateIce = async (spectatorId, candidate) => {
      const pc = this.spectatorPcs.get(spectatorId);
      if (!pc) return;
      try {
        await pc.addIceCandidate(candidate);
      } catch { }
    };

    this.roomSignaler.onSpectateLeave = (spectatorId) => {
      const pc = this.spectatorPcs.get(spectatorId);
      if (pc) {
        try { pc.close(); } catch { }
        this.spectatorPcs.delete(spectatorId);
      }
      this.spectatorSyncDcs.delete(spectatorId);
    };
  }

  private startSpectateSyncReplayLoop(): void {
    if (this.spectateSyncRafId !== null) cancelAnimationFrame(this.spectateSyncRafId);
    const tick = () => {
      if (!this.spectateSyncActive || !this.core) return;
      // If a frame was skipped/dropped during state transfer, snap to the earliest queued frame so we never deadlock!
      if (!this.spectateInputQueue.has(this.spectateSyncFrame) && this.spectateInputQueue.size > 0) {
        let minKey = Infinity;
        for (const k of this.spectateInputQueue.keys()) {
          if (k < minKey) minKey = k;
        }
        if (minKey !== Infinity) {
          this.spectateSyncFrame = minKey;
        }
      }
      // Step up to 6 queued frames per RAF to stay tightly synchronized at native 60fps
      let stepped = 0;
      const backlog = this.spectateInputQueue.size;
      const maxSteps = backlog > 8 ? 6 : backlog > 4 ? 3 : backlog > 1 ? 2 : 1;
      while (stepped < maxSteps) {
        const inp = this.spectateInputQueue.get(this.spectateSyncFrame);
        if (!inp) break;
        this.spectateInputQueue.delete(this.spectateSyncFrame);
        this.spectateSyncFrame++;
        stepped++;
        const isLast = stepped === maxSteps || !this.spectateInputQueue.has(this.spectateSyncFrame);
        try {
          this.core.stepFrame(inp.p1, inp.p2, isLast);
        } catch { }
      }
      this.spectateSyncRafId = requestAnimationFrame(tick);
    };
    this.spectateSyncRafId = requestAnimationFrame(tick);
  }

  private async startSpectating(roomCode: string, password: string): Promise<void> {
    this.stopSpectating();
    if (this.bigPicture?.isActive()) this.bigPicture.exit();
    this.setView('play');
    this.canvas.classList.add('hidden');
    const ssoTitle = document.getElementById('sso-title');
    if (ssoTitle) {
      ssoTitle.textContent = tr(this.settings.lang, 'syncLiveGameState');
    }
    this.updateStageStatusOverlay(true);

    const serverUrl = this.resolveEffectiveServerUrl() || this.resolveSignalingServerUrl();
    this.roomSignaler.setServerUrl(serverUrl);
    if (serverUrl && !this.roomSignaler.sessionInfo?.iceServers?.length) {
      await this.roomSignaler.acquireFakeIpSession(this.settings.nick).catch(() => null);
    }
    this.setStatus(`"${roomCode}" odasına seyirci olarak bağlanılıyor…`);

    this.spectatingTimeoutId = window.setTimeout(() => {
      if (this.spectatingPc && !this.remoteVideo.srcObject && !this.spectateSyncActive) {
        this.setStatus(
          this.settings.lang === 'en'
            ? 'Spectator stream timed out — Host may have blocked capture or left.'
            : 'Seyirci yayını zaman aşımına uğradı — oda sahibi ayrılmış olabilir.',
          'err'
        );
        this.stopSpectating();
        this.setView('hub');
      }
    }, 15000);

    this.spectatingCleanup = this.roomSignaler.spectateRoom(
      roomCode,
      this.settings.nick,
      password,
      async (offerSdp, romName, consoleType, sendIce) => {
        const iceServers =
          this.roomSignaler.sessionInfo?.iceServers && this.roomSignaler.sessionInfo.iceServers.length > 0
            ? this.roomSignaler.sessionInfo.iceServers
            : [{ urls: 'stun:stun.l.google.com:19302' }, { urls: 'stun:stun.cloudflare.com:3478' }];
        const pc = new RTCPeerConnection({
          iceServers,
          iceTransportPolicy: 'all',
        });
        this.spectatingPc = pc;
        pc.onicecandidate = (ev) => {
          if (ev.candidate) sendIce(ev.candidate.toJSON());
        };
        pc.oniceconnectionstatechange = () => {
          if (pc.iceConnectionState === 'failed' || pc.iceConnectionState === 'closed') {
            this.setStatus(tr(this.settings.lang, 'liveStreamDisconnected'), 'warn');
            this.stopSpectating();
            this.setView('hub');
          }
        };

        // Deterministic Sync Spectator DataChannel (Retro Cores: NES/SNES/GBA/MegaDrive/PS1)
        pc.ondatachannel = (ev) => {
          if (ev.channel.label !== 'spectate-sync') return;
          const dc = ev.channel;
          dc.binaryType = 'arraybuffer';
          let initMeta: { romName: string; romHash: string; romSize: number; consoleType: ConsoleType } | null = null;
          let romChunks: Uint8Array[] = [];
          let stateChunks: Uint8Array[] = [];
          let bootingCore = false;

          const bootSpectatorCore = async (rom: RomInfo) => {
            if (bootingCore) return;
            bootingCore = true;
            try {
              this.spectateSyncActive = true;
              this.spectateInputQueue.clear();
              this.remoteVideo.classList.add('hidden');
              this.canvas.classList.remove('hidden');
              await this.loadRom(rom, true);
              // Pause local NetplayEngine — spectator steps strictly from host input packets!
              this.engine?.stop();
              this.engine = null;
              $('btn-stop-spectate').classList.remove('hidden');
              $('rom-name-label').textContent = rom.name.replace(/\.[^.]+$/, '');
              $('console-plate').textContent = `${String(rom.consoleType).toUpperCase()} · SYNC SPECTATE`;
              if (dc.readyState === 'open') dc.send(JSON.stringify({ t: 'ready' }));
            } finally {
              bootingCore = false;
            }
          };

          dc.onmessage = async (mev) => {
            if (mev.data instanceof ArrayBuffer) {
              const u8 = new Uint8Array(mev.data);
              if (u8.byteLength === 0) return;
              const kind = u8[0];
              if (kind === 0x01) {
                romChunks.push(u8.slice(1));
              } else if (kind === 0x02) {
                stateChunks.push(u8.slice(1));
              } else if (kind === 0x03 && u8.byteLength >= 13) {
                const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
                const f = dv.getUint32(1, true);
                const p1 = dv.getUint32(5, true);
                const p2 = dv.getUint32(9, true);
                if (f >= this.spectateSyncFrame) {
                  this.spectateInputQueue.set(f, { p1, p2 });
                  // Cap queue to prevent unbounded memory if paused
                  if (this.spectateInputQueue.size > 600) {
                    const firstKey = this.spectateInputQueue.keys().next().value;
                    if (firstKey !== undefined) this.spectateInputQueue.delete(firstKey);
                  }
                }
              }
              return;
            }
            if (typeof mev.data !== 'string') return;
            let msg: any;
            try { msg = JSON.parse(mev.data); } catch { return; }

            if (msg.t === 'init') {
              if (this.spectatingTimeoutId !== null) {
                clearTimeout(this.spectatingTimeoutId);
                this.spectatingTimeoutId = null;
              }
              initMeta = {
                romName: String(msg.romName || romName || 'game.rom'),
                romHash: String(msg.romHash || ''),
                romSize: Number(msg.romSize || 0),
                consoleType: (msg.consoleType || consoleType || 'nes') as ConsoleType,
              };
              const cached = initMeta.romHash ? await romCache.get(initMeta.romHash) : null;
              if (cached) {
                if (ssoTitle) ssoTitle.textContent = 'Syncing live position…';
                await bootSpectatorCore(cached);
              } else {
                if (ssoTitle) ssoTitle.textContent = `Receiving ${initMeta.romName}…`;
                romChunks = [];
                if (dc.readyState === 'open') dc.send(JSON.stringify({ t: 'need_rom' }));
              }
            } else if (msg.t === 'rom_denied') {
              this.setStatus('Host disabled auto-ROM sharing — load the same ROM locally to spectate.', 'warn');
              this.stopSpectating();
              this.setView('hub');
            } else if (msg.t === 'rom_done' && initMeta) {
              const total = romChunks.reduce((a, b) => a + b.byteLength, 0);
              const merged = new Uint8Array(total);
              let off = 0;
              for (const c of romChunks) { merged.set(c, off); off += c.byteLength; }
              romChunks = [];
              const rom: RomInfo = {
                name: initMeta.romName,
                size: merged.byteLength,
                data: merged,
                hash: initMeta.romHash || (await computeSha256Hex(merged)),
                consoleType: initMeta.consoleType,
              };
              void romCache.put(rom).catch(() => { });
              if (ssoTitle) ssoTitle.textContent = 'Syncing live position…';
              await bootSpectatorCore(rom);
            } else if (msg.t === 'state_done') {
              const total = stateChunks.reduce((a, b) => a + b.byteLength, 0);
              const merged = new Uint8Array(total);
              let off = 0;
              for (const c of stateChunks) { merged.set(c, off); off += c.byteLength; }
              stateChunks = [];
              if (this.core && merged.byteLength > 0) {
                try {
                  await this.core.loadStateAsync(merged);
                } catch { }
                const targetFrame = Number(msg.frame || 0);
                this.spectateSyncFrame = targetFrame;
                for (const fk of Array.from(this.spectateInputQueue.keys())) {
                  if (fk < targetFrame) this.spectateInputQueue.delete(fk);
                }
                this.updateStageStatusOverlay(false);
                this.setStatus(`${initMeta?.romName || romName} · Native 60fps Sync Spectate`, 'ok');
                this.startSpectateSyncReplayLoop();
              }
            }
          };
        };

        // Fallback Video Stream Spectator (Flash / Web games)
        pc.ontrack = (ev) => {
          if (this.spectatingTimeoutId !== null) {
            clearTimeout(this.spectatingTimeoutId);
            this.spectatingTimeoutId = null;
          }
          const stream = ev.streams[0] || new MediaStream([ev.track]);
          this.remoteVideo.srcObject = stream;
          this.remoteVideo.classList.remove('hidden');
          this.remoteVideo.volume = this.effectiveVolume();
          this.remoteVideo.muted = this.settings.muted;
          this.updateStageStatusOverlay(false);
          this.remoteVideo.play().catch(() => {
            this.remoteVideo.muted = true;
            this.remoteVideo.play().catch(() => { });
            this.setStatus(
              this.settings.lang === 'en'
                ? 'Live stream started (muted) — tap screen to unmute.'
                : 'Canlı yayın başladı (sessiz) — sesi açmak için ekrana dokun.',
              'warn'
            );
            const unmuteOnce = () => {
              if (!this.settings.muted) {
                this.remoteVideo.muted = false;
                this.remoteVideo.volume = this.effectiveVolume();
              }
            };
            this.screen.addEventListener('pointerdown', unmuteOnce, { once: true });
          });
          $('btn-stop-spectate').classList.remove('hidden');
          $('rom-name-label').textContent = romName.replace(/\.[^.]+$/, '');
          $('console-plate').textContent = `${String(consoleType).toUpperCase()} · ${tr(this.settings.lang, 'spectatorTag')}`;
          this.setStatus(`${romName} · ${tr(this.settings.lang, 'spectatorLive')}`, 'ok');
        };
        await pc.setRemoteDescription({ type: 'offer', sdp: offerSdp });
        const ans = await pc.createAnswer();
        await pc.setLocalDescription(ans);
        return pc.localDescription?.sdp ?? '';
      },
      (err) => {
        this.setStatus(err, 'err');
        this.stopSpectating();
        this.setView('hub');
      },
      async (candidate) => {
        if (!this.spectatingPc) return;
        try { await this.spectatingPc.addIceCandidate(candidate); } catch { }
      },
      () => {
        this.setStatus(tr(this.settings.lang, 'matchEndedHostLeft'), 'warn');
        this.stopSpectating();
        this.setView('hub');
      }
    );
  }

  private stopSpectating(): void {
    if (this.spectatingTimeoutId !== null) {
      clearTimeout(this.spectatingTimeoutId);
      this.spectatingTimeoutId = null;
    }
    if (this.spectateSyncRafId !== null) {
      cancelAnimationFrame(this.spectateSyncRafId);
      this.spectateSyncRafId = null;
    }
    const wasSync = this.spectateSyncActive;
    this.spectateSyncActive = false;
    this.spectateInputQueue.clear();
    if (this.spectatingCleanup) {
      this.spectatingCleanup();
      this.spectatingCleanup = null;
    }
    if (this.spectatingPc) {
      try { this.spectatingPc.close(); } catch { }
      this.spectatingPc = null;
    }
    if (wasSync && this.core) {
      try { this.core.destroy(); } catch { }
      this.core = null;
    }
    this.canvas.classList.remove('hidden');
    $('btn-stop-spectate').classList.add('hidden');
    if (this.remotePlayMode === 'none') {
      this.remoteVideo.srcObject = null;
      this.remoteVideo.classList.add('hidden');
    }
    this.updateStageStatusOverlay();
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
    } catch { }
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
        } catch { }
      }

      let idx = 1;
      for (const dev of outputs) {
        if (!dev.deviceId || dev.deviceId === 'default' || dev.deviceId === 'communications') continue;
        const label = dev.label || `${tr(lang, 'lblAudioOut')} #${idx++}`;
        sel.add(new Option(label, dev.deviceId));
      }
    } catch { }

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
    } catch { }
    for (const ctx of Array.from(trackedAudioContexts)) {
      try {
        if (ctx.state !== 'closed' && typeof (ctx as any).setSinkId === 'function') {
          await (ctx as any).setSinkId(nextSink);
        }
      } catch { }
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
            try { window.close(); } catch { }
          }, 250);
          return;
        }
      } catch { }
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
            void fetch('/api/update/check', { method: 'POST' }).catch(() => { });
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
      } catch { }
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
      } catch { }
      startPolling(true);
    });

    // Check promptly after boot (600ms) and keep polling until check settles!
    setTimeout(() => startPolling(false), 600);
    // Periodic check every 10 minutes during long sessions
    window.setInterval(() => {
      if (!this.settings.autoUpdate || this.updateApplying) return;
      void fetch('/api/update/check', { method: 'POST' })
        .then(() => startPolling(false))
        .catch(() => { });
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
    $('btn-profile-pill').addEventListener('click', () => {
      if (this.accountUser) void this.openSteamProfile(this.accountUser.id);
      else this.openSettings('profile');
    });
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
    this.populateIntroSelect();
    this.updateWebMouseToolbar();
    this.renderBindings();
    this.renderRemaps();
    this.renderHotkeys();
    this.renderKeyLegend();
    this.renderAccountUi();
    this.updateVirtualIpDisplay();
    const swTxt = document.getElementById('runtime-switch-text');
    if (swTxt) {
      const isExeMode = new URLSearchParams(window.location.search).get('mode') === 'exe';
      swTxt.textContent = isExeMode ? tr(lang, 'btnOpenBrowser') : tr(lang, 'btnOpenAppWin');
    }
    void this.renderHubHero();
    this.renderHubGrid();
    void this.refreshHubLobby();
    void this.fetchInAppLobby();
    const countEl = document.getElementById('hub-custom-count');
    if (countEl) {
      countEl.textContent =
        this.customServerGames.length > 0
          ? `${this.customServerGames.length} · ${tr(lang, 'hubArchCustomSub')}`
          : tr(lang, 'hubArchCustomSub');
    }
    const activePsTab = this.psDlg.querySelector<HTMLElement>('[data-tab].active');
    const activeCatLbl = document.getElementById('ps-active-cat-label');
    if (activePsTab && activeCatLbl) {
      activeCatLbl.textContent = activePsTab.textContent?.trim() || activePsTab.dataset.tab || '';
    }
    const pubBtn = document.getElementById('btn-toggle-room-public');
    if (pubBtn) {
      pubBtn.textContent = tr(lang, this.settings.publicRoom ? 'btnPublicLobbyOn' : 'btnPublicLobbyOff');
    }
    const specBtn = document.getElementById('btn-toggle-room-spectate');
    if (specBtn) {
      const specOn = this.settings.allowSpectators !== false;
      specBtn.textContent = tr(lang, specOn ? 'btnSpectatorsOn' : 'btnSpectatorsOff');
    }
    const gdBadge = document.getElementById('gdrive-status-badge');
    if (gdBadge) {
      const ok = gdriveCloudSaves.isConnected();
      const email = gdriveCloudSaves.getAccountEmail() || this.settings.gdriveEmail || '';
      gdBadge.textContent = ok
        ? `${tr(lang, 'gdriveConnectedPrefix')} · ${email || 'Google Drive'}`
        : tr(lang, 'gdriveNotConnected');
    }
    this.updateProfileBadge();
    if (this.dialog.open) this.populatePadSelect();
  }

  private updateProfileBadge(): void {
    const label = $('top-nick-label');
    const nick = this.settings.nick.trim() || tr(this.settings.lang, 'defaultPlayerName');
    label.textContent = nick;
    const av = AVATARS.find((a) => a.id === this.settings.avatarId) || AVATARS[0];
    const rawPp = this.accountUser?.avatarDataUrl || this.settings.profilePhoto || '';
    const pp = this.account.resolveMediaUrl(rawPp);
    const avCrop = this.accountUser?.mediaCrop?.avatar || this.settings.profilePhotoCrop;

    const applyAvatarContent = (el: HTMLElement | null) => {
      if (!el) return;
      if (pp && (pp.startsWith('data:image/') || pp.startsWith('http://') || pp.startsWith('https://') || pp.startsWith('/uploads/'))) {
        el.innerHTML = '';
        const img = document.createElement('img');
        img.src = pp;
        img.alt = nick;
        applyCropToImg(img, avCrop);
        el.style.background = 'transparent';
        el.appendChild(img);
      } else {
        const initials = (nick || 'P')
          .trim()
          .split(/\s+/)
          .map((w) => w[0] || '')
          .join('')
          .toUpperCase()
          .slice(0, 2) || 'P';
        el.innerHTML = '';
        el.textContent = initials;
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
        sizeHint.textContent = `${tr(this.settings.lang, 'ppHintActive')} (${kb} KB · 128×128)`;
      } else {
        sizeHint.textContent = tr(this.settings.lang, 'ppHintDefault');
      }
    }
  }

  private bindOnboarding(): void {
    const form = $<HTMLFormElement>('ob-form');
    const nickInput = $<HTMLInputElement>('ob-nick');
    const previewChip = $('ob-preview-chip');
    const errEl = $('ob-err');

    const updatePreview = () => {
      const val = nickInput.value.trim() || tr(this.settings.lang, 'defaultPlayerNick');
      previewChip.innerHTML = `${svgIcon('user', 'i', 14)} <span></span>`;
      const sp = previewChip.querySelector('span');
      if (sp) sp.textContent = val;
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
    previewChip.innerHTML = `${svgIcon('user', 'i', 14)} <span></span>`;
    const prevSp = previewChip.querySelector('span');
    if (prevSp) prevSp.textContent = defNick || tr(this.settings.lang, 'defaultPlayerNick');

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
      delBtn.title = tr(lang, 'titleRemoveRule');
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
        clr.title = tr(lang, 'titleClearKey');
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
      clr.title = tr(lang, 'titleClearKey');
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
    const sys = this.getActivePlaySystem();
    const pads = this.input.getConnectedPads();
    const first = (bit: number) => {
      const codes = this.input.getCodesForButton(bit).filter((c) => !c.startsWith('Mouse'));
      return codes[0] ? formatCodeLabel(codes[0], lang) : '—';
    };
    const activeRemaps = this.settings.webKeyRemaps.filter((r) => r.from && r.to);
    const webRemapSummary = activeRemaps.slice(0, 3).map((r) => `${formatCodeLabel(r.from, lang)}→${formatCodeLabel(r.to, lang)}`);
    renderStageControlsPanel({
      system: sys,
      padConnected: pads.length > 0,
      padName: pads[0]?.id,
      webKeyLayout: this.settings.webKeyLayout,
      webRemapSummary,
      getKeyForBit: first,
      mouseLeftLabel: formatCodeLabel('Mouse0', lang),
      mouseRightLabel: formatCodeLabel('Mouse2', lang),
      t: (k, fb) => {
        const v = tr(lang, k);
        return v && v !== k ? v : fb;
      },
    });
    syncOnScreenPadLayout(sys);
  }

  private populatePadSelect(): void {
    const sel = $<HTMLSelectElement>('s-padindex');
    const pads = this.input.getConnectedPads();
    const lang = this.settings.lang;
    sel.innerHTML = '';
    sel.add(new Option(tr(lang, 'padAllConnected'), '-1'));
    for (const p of pads) {
      sel.add(new Option(`${p.index + 1}. ${p.id.split('(')[0].trim()}`, String(p.index)));
    }
    if (this.settings.padIndex >= 0 && !pads.some((p) => p.index === this.settings.padIndex)) {
      sel.add(new Option(tr(lang, 'padDisconnectedFmt').replace('{n}', String(this.settings.padIndex + 1)), String(this.settings.padIndex)));
    }
    sel.value = String(this.settings.padIndex);
  }

  private startPadTest(): void {
    const host = $('pad-test');
    host.innerHTML = BUTTONS.map((b) => `<span class="chip" data-bit="${b.bit}">${b.short}</span>`).join('');
    const chips = Array.from(host.querySelectorAll<HTMLElement>('.chip'));
    this.controllerVisualizer?.stop();
    const loop = () => {
      const open = this.dialog.open || this.psDlg.classList.contains('ps-embedded');
      if (!open) return;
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
    this.controllerVisualizer?.stop();
  }

  private watchGamepads(): void {
    const kbSvg = '<svg class="i" viewBox="0 0 24 24"><rect x="2" y="6" width="20" height="12" rx="2"/><path d="M6 10h.01M10 10h.01M14 10h.01M18 10h.01M8 14h8"/></svg>';
    const padSvg = '<svg class="i" viewBox="0 0 24 24"><path d="M6 11h4M8 9v4M15 12h.01M18 10h.01"/><path d="M17.32 5H6.68a4 4 0 0 0-3.978 3.59c-.006.052-.01.101-.017.152C2.604 9.416 2 14.456 2 16a3 3 0 0 0 3 3c1 0 1.5-.5 2-1l1.414-1.414A2 2 0 0 1 9.828 16h4.344a2 2 0 0 1 1.414.586L17 18c.5.5 1 1 2 1a3 3 0 0 0 3-3c0-1.545-.604-6.584-.685-7.258-.007-.05-.011-.1-.017-.151A4 4 0 0 0 17.32 5z"/></svg>';
    const update = () => {
      const pads = this.input.getConnectedPads();
      const led = $('pad-led');
      const label = $('pad-text');
      const ind = document.getElementById('pad-indicator');
      const ico = document.getElementById('pad-icon');
      const lang = this.settings.lang;
      if (pads.length > 0) {
        led.className = 'led on';
        const txt = pads[0].id.split('(')[0].trim().toLowerCase().slice(0, 30) || tr(lang, 'padConnected');
        label.textContent = txt;
        if (ind) {
          ind.title = txt;
          ind.classList.add('pad-connected');
        }
        if (ico) ico.innerHTML = padSvg;
      } else {
        led.className = 'led';
        const txt = this.settings.mouseSteer ? tr(lang, 'padSteer') : tr(lang, 'padDefault');
        label.textContent = txt;
        if (ind) {
          ind.title = txt;
          ind.classList.remove('pad-connected');
        }
        if (ico) ico.innerHTML = kbSvg;
      }
      const ps2Banner = document.getElementById('ps2-pad-banner');
      if (ps2Banner) {
        const needPad = this.activeView === 'play' && this.consoleType === 'ps2' && pads.length === 0;
        ps2Banner.classList.toggle('hidden', !needPad);
      }
      if (this.dialog.open) this.populatePadSelect();
    };
    window.addEventListener('gamepadconnected', update);
    window.addEventListener('gamepaddisconnected', update);
    window.setInterval(update, 1500);
    update();

    // Full gamepad navigation inside Desktop <dialog id="settings"> (when Big Picture is not active)
    startNativeGamepadBridge();
    const pollDesktopSettingsPad = (now: number) => {
      if (this.dialog.open && !this.bigPicture?.isActive()) {
        const rawPads = getPhysicalGamepads();
        const preferred = this.settings.padIndex >= 0 ? rawPads.find((g) => g.index === this.settings.padIndex) : undefined;
        const pad = preferred ?? rawPads[0];
        if (pad) {
          const res = this.desktopSettingsPadNav.step(pad, this.desktopPadPrev, now, false);
          if (res.shouldCloseSettings) {
            this.dialog.close();
            this.desktopSettingsPadNav.reset();
          }
          this.desktopPadPrev.clear();
          pad.buttons.forEach((b, idx) => {
            if (b.pressed) this.desktopPadPrev.add(idx);
          });
        }
      } else if (this.desktopPadPrev.size > 0) {
        this.desktopPadPrev.clear();
        this.desktopSettingsPadNav.clearHighlight();
      }
      requestAnimationFrame(pollDesktopSettingsPad);
    };
    requestAnimationFrame(pollDesktopSettingsPad);
  }

  private syncDiscordPresence(details: string, state: string, resetTimer = false): void {
    const startEpoch = resetTimer ? Math.floor(Date.now() / 1000) : 0;
    try {
      const tauriInv = (window as any).__TAURI_INTERNALS__?.invoke;
      if (typeof tauriInv === 'function') {
        void tauriInv('set_discord_presence', { details, state, startEpoch }).catch(() => { });
        return;
      }
      const mode = new URLSearchParams(window.location.search).get('mode');
      if (mode === 'exe') {
        void fetch('/api/discord-rpc', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ details, state, startEpoch }),
        }).catch(() => { });
      }
    } catch { }
  }

  private setStatus(text: string, tone: Tone = 'info'): void {
    const el = $('signal-status');
    el.textContent = text;
    el.className = 'status-line' + (tone === 'info' ? '' : ` ${tone}`);
    const ssoText = document.getElementById('sso-text');
    const ssoTitle = document.getElementById('sso-title');
    const ledWait = $('conn-led').classList.contains('wait');
    const isActiveNet =
      this.connected ||
      Boolean(this.activeHostedRoomCode) ||
      this.remotePlayMode !== 'none' ||
      Boolean(this.spectatingPc) ||
      ledWait;
    if (ssoText && (isActiveNet || tone !== 'info')) ssoText.textContent = text;
    if (ssoTitle && tone === 'err') ssoTitle.textContent = tr(this.settings.lang, 'ssoConnError');
    else if (ssoTitle && tone === 'ok') ssoTitle.textContent = tr(this.settings.lang, 'ssoSyncing');
    else if (ssoTitle && !this.currentRom && isActiveNet) {
      ssoTitle.textContent = tr(this.settings.lang, 'ssoConnecting');
    }
    this.updateStageStatusOverlay();
  }

  private updateStageStatusOverlay(forceShow = false): void {
    const ov = document.getElementById('stage-status-overlay');
    if (!ov) return;
    const hasVisual =
      Boolean(this.pcCoreNetplay?.isActive()) ||
      Boolean(this.currentRom && this.core) ||
      ((this.remotePlayMode === 'guest' || Boolean(this.spectatingPc)) && Boolean(this.remoteVideo.srcObject));
    const show = this.activeView === 'play' && (forceShow || Boolean(this.manualRomRequiredName) || !hasVisual);
    const ledEl = $('conn-led');
    const isActiveNetwork = Boolean(
      forceShow ||
      this.connected ||
      this.activeHostedRoomCode ||
      this.remotePlayMode !== 'none' ||
      this.spectatingPc ||
      this.manualRomRequiredName ||
      ledEl.classList.contains('wait') ||
      ledEl.classList.contains('err')
    );
    ov.querySelector('.sso-spinner')?.classList.toggle('hidden', !isActiveNetwork);
    ov.classList.toggle('sso-idle', !isActiveNetwork);
    if (show && !isActiveNetwork) {
      const ssoTitle = document.getElementById('sso-title');
      const ssoText = document.getElementById('sso-text');
      if (ssoTitle) ssoTitle.textContent = tr(this.settings.lang, 'ssoIdleTitle');
      if (ssoText) ssoText.textContent = tr(this.settings.lang, 'ssoIdleSub');
    }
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
    this.lastRenderFps = Math.round(stats.fps || 60);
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
      } catch { }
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

    // Finalize .mrtr replay recording if active
    if (this.replayRecorder.isRecording()) {
      const finalized = this.replayRecorder.stop();
      if (finalized.events.length > 0) this.lastReplayFile = finalized;
    }
    this.ghostComparator.load(null);
    document.getElementById('stage-ghost-pill')?.classList.add('hidden');
    // Stop active & rolling clip recorders if running
    this.rollingClip.stop();
    this.currentPs1DiskPath = '';
    try {
      if (this.mediaRecorder && this.mediaRecorder.state === 'recording') {
        this.mediaRecorder.stop();
      }
    } catch { }

    // Stop WebRTC host/guest remote play stream & spectator peers
    this.stopRemotePlay(this.connected);
    this.stopSpectating();
    for (const pc of this.spectatorPcs.values()) {
      try {
        pc.close();
      } catch { }
    }
    this.spectatorPcs.clear();

    // Stop NetplayEngine loop and destroy BOTH pending (in-flight) and active emulator cores
    updateStageControlsLiveMask(0);
    this.flashTouch.unmount();
    this.engine?.stop();
    this.engine = null;
    if (this.pendingCore) {
      try { this.pendingCore.destroy(); } catch { }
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
    if (this.activeHostedRoomCode) {
      this.roomSignaler.sendRoomHeartbeat({
        roomCode: this.activeHostedRoomCode,
        p2pConnected: false,
        iceType: 'unknown',
        rttMs: 0,
        fps: 0,
      });
    }
    this.peerRomHash = '';
    this.peerFakeIp = '';
    this.pendingSeed = null;
    this.currentRom = null;
    this.input.webGameMode = false;
    this.syncDiscordPresence('Browsing Library', this.bigPicture?.isActive() ? 'mrtcade Big Picture' : 'mrtcade Desktop', false);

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
    } catch { }
    $('rom-name-label').textContent = '—';
    $('rom-size-label').textContent = '—';
    $('rom-hash-label').textContent = '—';
    this.setConnLed('', 'bağlı değil');
    this.setConnLed('', tr(this.settings.lang, 'connOffline'));
    this.resetStageCanvas();
    this.updateWebMouseToolbar();
  }

  private setView(view: 'hub' | 'play' | 'devices' | 'archives' | 'tournaments' | 'downloads' | 'media' | 'remote'): void {
    const returningToMenu =
      view !== 'play' &&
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
      this.flushHighScoresToServer();
      void this.captureAndFlushFinalScore();
      if (this.pcCoreNetplay?.isActive()) void this.stopPcCoreEmbedSession();
      this.restoreGlobalProfileBackup();
      this.activeGameProfileKey = '';
      this.activeFfFactor = 1;
      document.getElementById('btn-rewind')?.classList.add('hidden');
      document.getElementById('btn-fast-forward')?.classList.add('hidden');
      this.closeActiveGame();
      document.getElementById('speedrun-hud')?.classList.add('hidden');
      document.getElementById('stage-score-pill')?.classList.add('hidden');
      document.getElementById('score-race-bar')?.classList.add('hidden');
      this.activeScoreRace = null;
      if (this.liveScoreTimer !== null) {
        clearInterval(this.liveScoreTimer);
        this.liveScoreTimer = null;
      }
    }

    // Ensure modal wrappers are closed when navigating between workspace tabs
    if (!document.body.classList.contains('bp-active')) {
      if (this.flashLibDialog.open) this.flashLibDialog.close();
      document.getElementById('tournaments-modal')?.classList.add('hidden');
      const rpDlg = document.getElementById('remote-play-modal') as HTMLDialogElement | null;
      if (rpDlg?.open) rpDlg.close();
      const dlDlg = document.getElementById('downloads-modal') as HTMLDialogElement | null;
      if (dlDlg?.open) dlDlg.close();
    }

    // Ensure permanent tab cards are mounted inside their workspace <section>
    if (view === 'archives') {
      const card = document.getElementById('archives-card');
      const host = document.getElementById('view-archives');
      if (card && host && card.parentElement !== host) host.appendChild(card);
    } else if (view === 'tournaments') {
      const card = document.getElementById('tournaments-card');
      const host = document.getElementById('view-tournaments');
      if (card && host && card.parentElement !== host) host.appendChild(card);
    } else if (view === 'remote') {
      const card = document.getElementById('remote-play-card');
      const host = document.getElementById('view-remote');
      if (card && host && card.parentElement !== host) host.appendChild(card);
    }

    if (this.activeView === 'media' && view !== 'media') {
      this.mediaGallery?.onLeaveTab();
    }
    this.activeView = view;
    const shell = $('app-shell');
    shell.classList.toggle('view-hub', view === 'hub');
    shell.classList.toggle('view-play', view === 'play');
    shell.classList.toggle('view-devices', view === 'devices');
    shell.classList.toggle('view-archives', view === 'archives');
    shell.classList.toggle('view-tournaments', view === 'tournaments');
    shell.classList.toggle('view-remote', view === 'remote');
    shell.classList.toggle('view-downloads', view === 'downloads');
    shell.classList.toggle('view-media', view === 'media');
    document.getElementById('view-devices')?.classList.toggle('hidden', view !== 'devices');
    document.getElementById('view-archives')?.classList.toggle('hidden', view !== 'archives');
    document.getElementById('view-tournaments')?.classList.toggle('hidden', view !== 'tournaments');
    document.getElementById('view-remote')?.classList.toggle('hidden', view !== 'remote');
    document.getElementById('view-downloads')?.classList.toggle('hidden', view !== 'downloads');
    document.getElementById('view-media')?.classList.toggle('hidden', view !== 'media');
    document.getElementById('nm-nav-hub')?.classList.toggle('active', view === 'hub');
    document.getElementById('nm-nav-play')?.classList.toggle('active', view === 'play');
    document.getElementById('nm-nav-devices')?.classList.toggle('active', view === 'devices');
    document.getElementById('nm-nav-archives')?.classList.toggle('active', view === 'archives');
    document.getElementById('nm-nav-tournaments')?.classList.toggle('active', view === 'tournaments');
    document.getElementById('nm-nav-remote')?.classList.toggle('active', view === 'remote');
    document.getElementById('nm-nav-downloads')?.classList.toggle('active', view === 'downloads');
    document.getElementById('nm-nav-media')?.classList.toggle('active', view === 'media');
    if (view === 'media') {
      this.mediaGallery?.onEnterTab();
    }
    if (view !== 'hub') {
      document.body.classList.remove('mob-tab-lobby');
      document.getElementById('mb-tab-lobby')?.classList.remove('active');
    }
    document.getElementById('mb-tab-hub')?.classList.toggle('active', view === 'hub' && !document.body.classList.contains('mob-tab-lobby'));
    document.getElementById('mb-tab-archives')?.classList.toggle('active', view === 'archives');
    document.getElementById('mb-tab-play')?.classList.toggle('active', view === 'play');
    if (isAndroidApk()) {
      void setAndroidAudioFocus(view === 'play');
      void applyAndroidScreenPrefsV33({
        orientationMode: view === 'play' ? this.settings.androidOrientation : 'sensor',
        keepScreenOn: this.settings.androidKeepAwake,
        immersiveBars: view === 'play' ? this.settings.androidImmersive : false,
      });
      if (view === 'play') void requestAndroidWebViewFocus();
    }
    if (view === 'play' && document.body.classList.contains('is-mobile')) {
      this.settings.cinemaFocus = true;
      this.applyDisplay();
    }
    if (view !== 'hub') {
      this.closeHubPreviewDrawer();
    }
    if (view !== 'downloads') {
      downloadManager.setFastPolling(false);
    }
    this.syncTouchGamepadVisibility();
    this.updateStageStatusOverlay();
    this.bigPicture?.onViewChanged(view === 'play' ? 'play' : 'hub');
    if (view === 'hub') {
      void this.refreshHubLibrary();
      void this.refreshHubLobby();
    } else if (view === 'devices') {
      void this.refreshDevicesUiFn?.();
    } else if (view === 'downloads') {
      downloadManager.setFastPolling(true);
      this.renderDownloadsPageFn?.();
      void downloadManager.pollNow();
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
    document.getElementById('btn-hub-station')?.addEventListener('click', () => this.openSettings('station'));

    document.querySelectorAll<HTMLButtonElement>('[data-open-arch]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const src = btn.dataset.openArch as 'custom' | 'nes' | 'gba' | 'ps1' | 'flash' | 'steam';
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
        this.setStatus(tr(this.settings.lang, 'heroSelectGameFirst'), 'warn');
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
      if (f.size > 15 * 1024 * 1024) {
        this.setStatus('Görsel 15 MB sınırını aşıyor.', 'warn');
        return;
      }
      const reader = new FileReader();
      reader.onload = async () => {
        const rawSrc = String(reader.result || '');
        if (!rawSrc) return;
        const lang = this.settings.lang;
        const isAnimated = f.type === 'image/gif' || f.type === 'image/webp' || /\.gif$/i.test(f.name);
        const crop = await openMediaCropper({
          slot: 'avatar',
          src: rawSrc,
          initialCrop: this.accountUser?.mediaCrop?.avatar || this.settings.profilePhotoCrop || { x: 50, y: 50, zoom: 1 },
          title: tr(lang, 'profCropAvatarTitle'),
          hint: tr(lang, 'profCropHint'),
          applyLabel: tr(lang, 'profSaveBtn'),
          cancelLabel: tr(lang, 'accBackBtn'),
          resetLabel: tr(lang, 'btnResetKeys'),
          zoomLabel: tr(lang, 'profCropZoomLbl'),
        });
        if (!crop) return;

        // Animated GIF / WebP: upload untouched to server so 100% of animation frames stay alive!
        if (isAnimated) {
          if (this.accountUser) {
            try {
              this.setStatus(tr(lang, 'profUploadingMedia'), 'info');
              const up = await this.account.uploadProfileMedia('avatar', rawSrc, crop);
              this.accountUser = up.user;
              this.settings.profilePhoto = up.url;
              this.settings.profilePhotoCrop = crop;
              this.editingMediaCrop.avatar = crop;
              saveSettings(this.settings);
              this.updateProfileBadge();
              if (!document.getElementById('steam-profile-modal')?.classList.contains('hidden')) {
                void this.openSteamProfile(up.user.id);
              }
              this.setStatus(tr(lang, 'profSaved'), 'ok');
              return;
            } catch (err: any) {
              this.setStatus(String(err?.message || 'Upload failed'), 'err');
              return;
            }
          } else if (rawSrc.length <= 2_500_000) {
            this.settings.profilePhoto = rawSrc;
            this.settings.profilePhotoCrop = crop;
            saveSettings(this.settings);
            this.updateProfileBadge();
            this.setStatus(tr(lang, 'profSaved'), 'ok');
            return;
          } else {
            this.setStatus(
              lang === 'tr'
                ? 'Animasyonlu GIF profil fotoğrafı için giriş yap veya 2 MB altı bir GIF seç.'
                : 'Sign in to upload large animated GIF avatars (or choose a GIF under 2 MB).',
              'warn'
            );
            return;
          }
        }

        // Static image (PNG / JPG): bake user's exact pan & zoom crop into crisp 128x128 WebP/JPEG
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
            const baseSide = Math.min(img.width, img.height);
            const cropSide = baseSide / Math.max(1, crop.zoom);
            const maxX = Math.max(0, img.width - cropSide);
            const maxY = Math.max(0, img.height - cropSide);
            const sx = maxX * (crop.x / 100);
            const sy = maxY * (crop.y / 100);
            ctx.drawImage(img, sx, sy, cropSide, cropSide, 0, 0, px, px);
            return c.toDataURL(mime, q);
          };

          const testWebp = compressSquare(16, 'image/webp', 0.8);
          const mime = testWebp.startsWith('data:image/webp') ? 'image/webp' : 'image/jpeg';
          const attempts: Array<[number, number]> = [
            [128, 0.84],
            [128, 0.70],
            [128, 0.56],
            [96, 0.64],
            [96, 0.48],
          ];
          let best = '';
          for (const [px, q] of attempts) {
            best = compressSquare(px, mime, q);
            if (best && best.length <= 28_000) break;
          }
          if (!best) return;
          const neutralCrop: MediaCrop = { x: 50, y: 50, zoom: 1 };
          this.settings.profilePhoto = best;
          this.settings.profilePhotoCrop = neutralCrop;
          this.editingMediaCrop.avatar = neutralCrop;
          saveSettings(this.settings);
          this.updateProfileBadge();
          if (this.accountUser) {
            void this.account.updateProfile({ avatarDataUrl: best, mediaCrop: { avatar: neutralCrop } }).then((u) => {
              this.accountUser = u;
              if (!document.getElementById('steam-profile-modal')?.classList.contains('hidden')) {
                void this.openSteamProfile(u.id);
              }
            }).catch(() => { });
          }
          const kb = Math.max(1, Math.round((best.length * 0.75) / 1024));
          this.setStatus(`${tr(lang, 'profSaved')} (${kb} KB)`, 'ok');
        };
        img.src = rawSrc;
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

    // Play time tracker (every 15s while an active game is unpaused; updates in-memory total immediately)
    window.setInterval(() => {
      if (this.currentRom && !this.currentRom.isBuiltIn && this.engine && !this.engine.isPaused()) {
        const hash = this.currentRom.hash;
        void romCache.addPlayTime(hash, 15);
        const cached = this.cachedHubGames.find((g) => g.hash === hash);
        if (cached) {
          cached.playTimeSec = (cached.playTimeSec || 0) + 15;
          cached.lastPlayedAt = Date.now();
        }
      }
    }, 15_000);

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
      btn.innerHTML = svgIcon(avatarIconName(av.id), 'i', 18);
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
      mediaBackup.syncCatalog(this.customServerGames);
      const countEl = document.getElementById('hub-custom-count');
      if (countEl) {
        countEl.textContent =
          this.customServerGames.length > 0
            ? `${this.customServerGames.length} · ${tr(this.settings.lang, 'hubArchCustomSub')}`
            : tr(this.settings.lang, 'hubArchCustomSub');
      }
    } catch { }
    await this.renderHubHero();
    this.renderHubGrid();
  }

  private formatPlayTime(sec: number): string {
    if (!sec || sec < 60) return tr(this.settings.lang, 'hubTimeNew');
    const mins = Math.floor(sec / 60);
    if (mins < 60) return `${mins}m`;
    return `${(mins / 60).toFixed(1)}h`;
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
      const matchedServer = this.customServerGames.find((g) => g.title.trim().toLowerCase() === name.trim().toLowerCase());
      const cover =
        this.currentRom?.archiveSource?.coverUrl ||
        activeMeta?.coverUrl ||
        mediaBackup.lookup(hash, name)?.coverUrl ||
        matchedServer?.coverUrl ||
        '';

      titleEl.textContent = name;
      conEl.textContent = `${con} · ${this.currentRom ? tr(this.settings.lang, 'hubHeroLoaded') : tr(this.settings.lang, 'hubHeroRecent')}`;
      timeEl.textContent = this.formatPlayTime(activeMeta?.playTimeSec || 0);
      subEl.textContent = tr(this.settings.lang, 'hubHeroActiveSub');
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
      conEl.textContent = `${feat.consoleType.toUpperCase()} · ${tr(this.settings.lang, 'hubHeroFeatured')}`;
      timeEl.textContent = tr(this.settings.lang, 'hubArchCustom');
      subEl.textContent = feat.description || tr(this.settings.lang, 'hubHeroFeatSub');
      applyHeroCoverBackdrop(feat.coverUrl || '');
      artEl.innerHTML = feat.coverUrl
        ? `<img src="${feat.coverUrl}" alt="" />`
        : `<div class="hub-hero-disc"><span>${feat.consoleType.toUpperCase()}</span></div>`;
      savesEl.classList.add('hidden');
    } else {
      titleEl.textContent = 'mrtcade';
      conEl.textContent = 'NES · SNES · GBA · SEGA · PS1 · PS2 · XBOX · FLASH';
      timeEl.textContent = tr(this.settings.lang, 'hubHeroReady');
      subEl.textContent = tr(this.settings.lang, 'hubHeroDefaultSub');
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
      | { kind: 'server'; item: CustomServerGameItem }
      | { kind: 'station'; game: StationScannedGame };

    const entries: HubEntry[] = [];
    if (filter !== 'station') {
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
      const seenServerIds = new Set(this.customServerGames.map((g) => g.id));
      for (const col of this.mountedLibraries) {
        for (const g of col.games) {
          if (seenServerIds.has(g.id)) continue;
          const conMatch = filter === 'all' || g.consoleType === filter;
          const qMatch = !q || `${g.title} ${g.consoleType} ${g.description} ${col.name}`.toLowerCase().includes(q);
          if (!conMatch || !qMatch) continue;
          seenServerIds.add(g.id);
          entries.push({
            kind: 'server',
            item: {
              id: g.id,
              title: g.title,
              consoleType: g.consoleType as any,
              fileName: g.fileName,
              downloadUrl: g.downloadUrl,
              coverUrl: g.coverUrl,
              videoId: g.videoId,
              videoStartSec: g.videoStartSec,
              description: g.description || col.name,
              tags: [col.name],
              size: g.size,
              featured: false,
              createdAt: 0,
            },
          });
        }
      }
    }
    if (filter === 'all' || filter === 'station') {
      for (const game of this.getCombinedStationGames()) {
        const sysDef = getStationSystem(game.system, this.station.state.customSystems);
        const qMatch = !q || `${game.title} ${game.system} ${sysDef?.name || ''} ${sysDef?.defaultEmulator || ''} ${game.remoteHostName || ''}`.toLowerCase().includes(q);
        if (qMatch) entries.push({ kind: 'station', game });
      }
    }

    const colHost = document.getElementById('hub-collections-bar');
    if (colHost) {
      renderCollectionsBar({
        host: colHost,
        activeShelf: this.hubActiveShelf,
        groupBySeries: this.hubGroupBySeries,
        t: (k, fb) => {
          const v = tr(this.settings.lang, k);
          return v && v !== k ? v : fb;
        },
        onSelectShelf: (shelfId) => {
          this.hubActiveShelf = shelfId;
          this.renderHubGrid();
        },
        onToggleGroupSeries: (enabled) => {
          this.hubGroupBySeries = enabled;
          this.renderHubGrid();
        },
      });
    }

    const getEntryKey = (e: HubEntry): string => {
      if (e.kind === 'local') return e.meta.hash;
      if (e.kind === 'station') return `station:${e.game.id}`;
      return `server:${e.item.id}`;
    };
    const getEntryTitle = (e: HubEntry): string => {
      if (e.kind === 'local') return e.meta.name.replace(/\.(nes|sfc|smc|gba|gb|gbc|md|gen|smd|chd|pbp|iso|bin|swf|html)$/i, '');
      if (e.kind === 'station') return e.game.title;
      return e.item.title;
    };
    const filteredEntries = entries.filter((e) =>
      matchesActiveShelf(this.hubActiveShelf, getEntryKey(e), e.kind === 'local' ? e.meta.favorite : false)
    );
    if (this.hubGroupBySeries) {
      filteredEntries.sort((a, b) => {
        const sa = detectGameSeries(getEntryTitle(a)) || 'zzz';
        const sb = detectGameSeries(getEntryTitle(b)) || 'zzz';
        if (sa !== sb) return sa.localeCompare(sb);
        return getEntryTitle(a).localeCompare(getEntryTitle(b));
      });
    }

    $('hub-grid-count').textContent = `${filteredEntries.length} ${tr(this.settings.lang, 'hubGamesWord')}`;

    if (this.previewHoverTimer !== null) {
      clearTimeout(this.previewHoverTimer);
      this.previewHoverTimer = null;
    }
    if (filteredEntries.length === 0) {
      grid.innerHTML = `<div class="flib-empty" style="grid-column:1/-1;">${tr(this.settings.lang, 'hubGridEmpty')}</div>`;
      return;
    }

    let lastSeriesHeader = '__INIT__';
    for (const entry of filteredEntries) {
      if (this.hubGroupBySeries) {
        const sName = detectGameSeries(getEntryTitle(entry)) || 'Other Games';
        if (sName !== lastSeriesHeader) {
          lastSeriesHeader = sName;
          const sh = document.createElement('div');
          sh.className = 'hub-series-head';
          const cnt = filteredEntries.filter((x) => (detectGameSeries(getEntryTitle(x)) || 'Other Games') === sName).length;
          sh.innerHTML = `<span>${sName}</span><small>${cnt}</small>`;
          grid.appendChild(sh);
        }
      }
      const card = document.createElement('div');
      card.className = 'gcard';
      card.tabIndex = 0;

      const isLocal = entry.kind === 'local';
      const isStation = entry.kind === 'station';
      const stSys = isStation ? getStationSystem(entry.game.system, this.station.state.customSystems) : undefined;
      const con = isLocal ? entry.meta.consoleType : isStation ? (stSys?.shortTag || entry.game.system) : entry.item.consoleType;
      const title = isLocal
        ? entry.meta.name.replace(/\.(nes|sfc|smc|gba|gb|gbc|md|gen|smd|chd|pbp|iso|bin|swf|html)$/i, '')
        : isStation
          ? entry.game.title
          : entry.item.title;
      const backupMedia = mediaBackup.lookup(
        isLocal ? entry.meta.hash : isStation && entry.game.steamAppId ? `STEAM_${entry.game.steamAppId}` : '',
        title
      );
      const serverCoverFallback = isLocal
        ? this.customServerGames.find((g) => g.title.toLowerCase() === title.toLowerCase())?.coverUrl
        : '';
      const cover = isStation
        ? backupMedia?.coverUrl || buildStationCoverUrl(entry.game, this.station.state.customSystems) || ''
        : (isLocal ? entry.meta.coverUrl : entry.item.coverUrl) || backupMedia?.coverUrl || serverCoverFallback;

      const coverDiv = document.createElement('div');
      coverDiv.className = 'gcard-cover';
      const spine = document.createElement('span');
      spine.className = `gcard-spine con-${con.toLowerCase()}`;
      coverDiv.appendChild(spine);

      const playBadge = document.createElement('span');
      playBadge.className = 'gcard-play-badge';
      playBadge.textContent = '▶';
      coverDiv.appendChild(playBadge);

      const srv = this.resolveEffectiveServerUrl() || 'https://mrtcade.online';
      const covHash = isLocal ? entry.meta.hash : isStation && entry.game.steamAppId ? `STEAM_${entry.game.steamAppId}` : '';
      const covSys = isStation ? (entry.game.steamAppId ? 'steam' : entry.game.system) : con.toLowerCase();
      const covSteamId = isStation ? entry.game.steamAppId : undefined;

      if (cover) {
        const img = document.createElement('img');
        img.referrerPolicy = 'no-referrer';
        img.src = cover;
        img.alt = title;
        img.loading = 'lazy';
        const directFallbacks = covSteamId ? buildStationCoverFallbacks({ steamAppId: covSteamId }).filter((u) => u !== cover) : [];
        let fbIdx = 0;
        let triedApi = false;
        img.onerror = () => {
          if (fbIdx < directFallbacks.length) {
            img.src = directFallbacks[fbIdx++];
            return;
          }
          if (!triedApi) {
            triedApi = true;
            void mediaBackup
              .resolveCoverArt(srv, { hash: covHash, title, system: covSys, steamAppId: covSteamId, force: true })
              .then((resolvedUrl) => {
                if (resolvedUrl && resolvedUrl !== img.src && coverDiv.isConnected) {
                  img.src = resolvedUrl;
                } else {
                  img.remove();
                  if (!coverDiv.querySelector('.gcard-mono')) {
                    const m = document.createElement('span');
                    m.className = 'gcard-mono';
                    m.textContent = con.toUpperCase();
                    coverDiv.appendChild(m);
                  }
                }
              });
            return;
          }
          img.remove();
          if (!coverDiv.querySelector('.gcard-mono')) {
            const m = document.createElement('span');
            m.className = 'gcard-mono';
            m.textContent = con.toUpperCase();
            coverDiv.appendChild(m);
          }
        };
        img.onload = () => {
          if (fbIdx > 0 && covSteamId) {
            mediaBackup.record(`STEAM_${covSteamId}`, { title, coverUrl: img.src, coverCheckedAt: Date.now() });
          }
        };
        coverDiv.appendChild(img);
      } else {
        const m = document.createElement('span');
        m.className = 'gcard-mono';
        m.textContent = con.toUpperCase();
        coverDiv.appendChild(m);
        // Auto-fetch open-source cover art (Libretro Thumbnails CDN / Steam / Internet Archive / Wikipedia)
        void mediaBackup.resolveCoverArt(srv, { hash: covHash, title, system: covSys, steamAppId: covSteamId }).then((url) => {
          if (!url || !coverDiv.isConnected || coverDiv.querySelector('img')) return;
          const img = document.createElement('img');
          img.referrerPolicy = 'no-referrer';
          img.src = url;
          img.alt = title;
          img.loading = 'lazy';
          img.onerror = () => img.remove();
          m.remove();
          coverDiv.appendChild(img);
        });
      }

      if (isStation) {
        const srcTag = document.createElement('span');
        srcTag.className = 'gcard-src';
        srcTag.textContent = entry.game.remoteHostName
          ? `ON ${entry.game.remoteHostName}`
          : (stSys?.defaultEmulator || 'STATION');
        coverDiv.appendChild(srcTag);
      } else if (!isLocal) {
        const srcTag = document.createElement('span');
        srcTag.className = 'gcard-src';
        srcTag.textContent = tr(this.settings.lang, 'hubServerTag');
        coverDiv.appendChild(srcTag);
      } else {
        const favBtn = document.createElement('button');
        favBtn.type = 'button';
        favBtn.className = 'gcard-fav' + (entry.meta.favorite ? ' on' : '');
        favBtn.innerHTML = svgIcon(entry.meta.favorite ? 'star-fill' : 'star-outline', 'i', 15);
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
      const entryMetaKey = isLocal ? entry.meta.hash : isStation ? `station:${entry.game.id}` : `server:${entry.item.id}`;
      const metaTag = getGameMetaTag(entryMetaKey);
      if (metaTag.status !== 'none' || metaTag.rating > 0) {
        const mp = document.createElement('span');
        mp.className = `hub-meta-pill ${metaTag.status}`;
        const parts: string[] = [];
        if (metaTag.status !== 'none') parts.push(metaTag.status === 'mastered' ? '100%' : metaTag.status.toUpperCase());
        if (metaTag.rating > 0) parts.push(`${metaTag.rating}/5`);
        mp.textContent = parts.join(' · ');
        coverDiv.appendChild(mp);
      }

      // Download-without-launching quick button for uncached server games
      const isAlreadyCached = !isLocal && !isStation && (
        this.cachedHubGames.some((c) => (c.displayTitle || c.name.replace(/\.[^.]+$/, '')).trim().toLowerCase() === entry.item.title.trim().toLowerCase()) ||
        this.station.state.games.some((g) => !g.remoteHostDeviceId && g.system === entry.item.consoleType && g.title.trim().toLowerCase() === entry.item.title.trim().toLowerCase())
      );
      if (!isLocal && !isStation && !isAlreadyCached) {
        const dlBtn = document.createElement('button');
        dlBtn.type = 'button';
        dlBtn.className = 'gcard-dl-btn';
        dlBtn.textContent = 'Download';
        dlBtn.title = 'Download to library without launching';
        dlBtn.addEventListener('click', (ev) => {
          ev.stopPropagation();
          void this.launchCustomServerGame(entry.item, undefined, undefined, { downloadOnly: true });
        });
        coverDiv.appendChild(dlBtn);
      }

      const body = document.createElement('div');
      body.className = 'gcard-body';
      const tEl = document.createElement('div');
      tEl.className = 'gcard-title';
      tEl.textContent = title;
      const mEl = document.createElement('div');
      mEl.className = 'gcard-meta';
      if (isStation) {
        const pt = this.station.getEffectivePlaytime(entry.game.id);
        const srcLabel = entry.game.remoteHostName
          ? `Remote · ${entry.game.remoteHostName}`
          : (entry.game.steamAppId ? 'Steam' : (stSys?.defaultEmulator || 'Station'));
        mEl.textContent = pt > 0 ? `${srcLabel} · ${formatPlaytime(pt)}` : srcLabel;
      } else {
        const matchedCached = !isLocal
          ? this.cachedHubGames.find(
            (c) =>
              (c.displayTitle || c.name.replace(/\.[^.]+$/, '')).trim().toLowerCase() ===
              entry.item.title.trim().toLowerCase()
          )
          : undefined;
        mEl.textContent = isLocal
          ? `${(entry.meta.size / 1024).toFixed(0)} KB · ${this.formatPlayTime(entry.meta.playTimeSec)}`
          : matchedCached && matchedCached.playTimeSec > 0
            ? `${this.formatPlayTime(matchedCached.playTimeSec)}`
            : entry.item.description || (entry.item.size > 0 ? `${(entry.item.size / 1024).toFixed(0)} KB` : 'mrtcade');
      }
      body.append(tEl, mEl);

      const openPreview = () => {
        const scoreHit = this.getLocalHighScores().find(
          (x) => x.game.toLowerCase() === title.toLowerCase() && x.consoleType === (isStation ? entry.game.system : con.toLowerCase())
        );
        const sizeStr = isLocal
          ? `${(entry.meta.size / 1024).toFixed(0)} KB`
          : isStation
            ? (entry.game.size > 0 ? `${(entry.game.size / (1024 * 1024)).toFixed(0)} MB` : 'Local')
            : (entry.item.size > 0 ? `${(entry.item.size / (1024 * 1024)).toFixed(1)} MB` : 'Server');
        const ptStr = isStation
          ? formatPlaytime(this.station.getEffectivePlaytime(entry.game.id)) || '—'
          : isLocal
            ? this.formatPlayTime(entry.meta.playTimeSec) || '—'
            : '—';
        this.openHubPreviewDrawer({
          anchorEl: card,
          title,
          consoleKey: isStation ? entry.game.system : con.toLowerCase(),
          badge: con.toUpperCase(),
          description: isStation
            ? (entry.game.steamAppId ? 'Steam Library Game' : (stSys?.defaultEmulator || 'Station Game'))
            : isLocal
              ? 'Cached locally & ready to play'
              : (entry.item.description || 'mrtcade Featured Catalog'),
          sizeLabel: sizeStr,
          playtimeLabel: ptStr,
          bestScoreLabel: scoreHit ? scoreHit.score.toLocaleString() : '—',
          coverUrl: cover || '',
          steamAppId: isStation ? entry.game.steamAppId : undefined,
          hash: isLocal ? entry.meta.hash : isStation && entry.game.steamAppId ? `STEAM_${entry.game.steamAppId}` : '',
          videoId: !isLocal && !isStation ? entry.item.videoId : backupMedia?.videoId,
          videoStartSec: !isLocal && !isStation ? entry.item.videoStartSec : backupMedia?.videoStartSec,
          onPlay: () => card.click(),
          onDownload: !isLocal && !isStation && !isAlreadyCached
            ? () => void this.launchCustomServerGame(entry.item, undefined, undefined, { downloadOnly: true })
            : undefined,
          onHost: isStation && !entry.game.remoteHostDeviceId && (entry.game.system === 'ps2' || entry.game.system === 'xbox')
            ? () => void this.hostPcCoreNetplay(entry.game)
            : undefined,
        });
      };

      const infoBtn = document.createElement('button');
      infoBtn.type = 'button';
      infoBtn.className = 'gcard-info-btn';
      infoBtn.textContent = 'i';
      infoBtn.title = 'Preview game trailer & specs';
      infoBtn.addEventListener('click', (ev) => {
        ev.stopPropagation();
        openPreview();
      });
      coverDiv.appendChild(infoBtn);

      card.addEventListener('mouseenter', () => {
        if (!this.settings.normalHoverPreview) return;
        if (this.previewHoverTimer !== null) clearTimeout(this.previewHoverTimer);
        this.previewHoverTimer = window.setTimeout(() => {
          this.previewHoverTimer = null;
          if (this.activeView === 'hub' && this.settings.normalHoverPreview && card.isConnected && card.matches(':hover')) {
            openPreview();
          }
        }, 320);
      });
      card.addEventListener('mouseleave', () => {
        if (this.previewHoverTimer !== null) {
          clearTimeout(this.previewHoverTimer);
          this.previewHoverTimer = null;
        }
        window.setTimeout(() => {
          const drawer = document.getElementById('hub-preview-drawer');
          if (!drawer || drawer.matches(':hover') || card.matches(':hover')) return;
          if (this.previewDrawerAnchor === card) {
            this.closeHubPreviewDrawer();
          }
        }, 220);
      });

      card.append(coverDiv, body);
      card.addEventListener('click', async () => {
        if (isStation) {
          if (entry.game.remoteHostDeviceId && this.launchRemoteGameFn) {
            this.launchRemoteGameFn(
              entry.game.remoteHostDeviceId,
              entry.game.remoteGameId || entry.game.id,
              entry.game.title,
              entry.game.remoteKind
            );
            return;
          }
          this.bigPicture?.pauseBackgroundMedia();
          if (
            !entry.game.remoteHostDeviceId &&
            entry.game.system === 'ps1' &&
            this.settings.ps1NativeSwanStation &&
            typeof (window as any).__TAURI_INTERNALS__?.invoke === 'function'
          ) {
            const ss = await SwanStationNativeCore.getStatus();
            if (ss?.installed) {
              this.currentPs1DiskPath = entry.game.path;
              await this.selectAndSyncRom({
                name: entry.game.title || entry.game.path.split(/[\\/]/).pop() || 'PS1 Game',
                size: entry.game.size || 0,
                hash: entry.game.id || entry.game.path,
                consoleType: 'ps1',
                data: new Uint8Array(0),
              });
              return;
            }
          }
          if (
            !entry.game.remoteHostDeviceId &&
            (entry.game.system === 'ps2' || entry.game.system === 'xbox') &&
            this.station.isDesktopHostAvailable()
          ) {
            await this.playPcCoreEmbedded(entry.game, 'solo');
            return;
          }
          const res = await this.station.launchGame(entry.game);
          if (!res.ok && res.error) this.setStatus(res.error, 'err');
        } else if (isLocal) {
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
      metaEl.textContent = `${this.latestLobbyOnline} ${tr(this.settings.lang, 'hubOnlineWord')} · ${this.latestLobbyRooms.length} ${tr(this.settings.lang, 'hubRoomsWord')}`;
      const mobLobbyLbl = document.getElementById('mb-lobby-lbl');
      if (mobLobbyLbl) {
        mobLobbyLbl.textContent =
          this.latestLobbyRooms.length > 0 ? `${tr(this.settings.lang, 'hubLobbyShort')} (${this.latestLobbyRooms.length})` : tr(this.settings.lang, 'hubLobbyShort');
      }

      listEl.innerHTML = '';
      if (this.latestLobbyRooms.length === 0) {
        listEl.innerHTML = `<div class="hint">${tr(this.settings.lang, 'hubNoRooms')}</div>`;
        return;
      }

      for (const r of this.latestLobbyRooms) {
        const card = document.createElement('div');
        card.className = 'hub-room-card';
        const top = document.createElement('div');
        top.className = 'hub-room-top';
        const game = document.createElement('div');
        game.className = 'hub-room-game';
        if (r.hasPassword) {
          game.innerHTML = `${svgIcon('lock', 'i', 13)} <span></span>`;
          const sp = game.querySelector('span');
          if (sp) sp.textContent = r.romName;
        } else {
          game.textContent = r.romName;
        }
        const plat = document.createElement('span');
        plat.className = 'hub-badge';
        plat.textContent = String(r.consoleType || 'NES').toUpperCase();
        top.append(game, plat);

        const pl = document.createElement('div');
        pl.className = 'hub-room-players';
        const curPlayers = r.players || (r.guestNick ? 2 : 1);
        const maxPlayers = r.maxPlayers || 2;
        pl.textContent = r.guestNick
          ? `${r.hostNick} vs ${r.guestNick} · ${curPlayers}/${maxPlayers}`
          : `${r.hostNick} · ${curPlayers}/${maxPlayers} ${tr(this.settings.lang, 'lobbyStateWaiting')}`;

        const btns = document.createElement('div');
        btns.className = 'hub-room-btns';
        if (r.state === 'waiting' && !r.isDemo) {
          const joinBtn = document.createElement('button');
          joinBtn.type = 'button';
          joinBtn.className = 'btn btn-accent btn-sm';
          joinBtn.textContent = tr(this.settings.lang, 'lobbyJoinBtn');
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
        if (!r.isDemo && r.allowSpectators !== false) {
          const watchBtn = document.createElement('button');
          watchBtn.type = 'button';
          watchBtn.className = 'btn btn-sm';
          watchBtn.textContent = 'Watch';
          watchBtn.addEventListener('click', () => {
            this.setView('play');
            const pw = r.hasPassword ? (window.prompt('Room password:') ?? '') : '';
            this.startSpectating(r.roomCode, pw);
          });
          btns.appendChild(watchBtn);
        }
        if (r.isDemo) {
          const demoTag = document.createElement('span');
          demoTag.className = 'hint';
          demoTag.style.margin = '0';
          demoTag.textContent = `Demo · Code: ${r.roomCode}`;
          btns.appendChild(demoTag);
        }

        card.append(top, pl, btns);
        listEl.appendChild(card);
      }
    } catch {
      metaEl.textContent = 'Lobby unreachable';
    }
  }

  private renderCustomArchiveCards(items: CustomServerGameItem[]): void {
    const grid = $('flib-grid');
    grid.innerHTML = '';
    if (items.length === 0) {
      grid.innerHTML = `<div class="flib-empty">${tr(this.settings.lang, 'archCustomEmpty')}</div>`;
      return;
    }
    for (const item of items) {
      const card = document.createElement('div');
      card.setAttribute('role', 'button');
      card.tabIndex = 0;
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
      veil.innerHTML = `<span class="fcard-play-pill">${tr(this.settings.lang, 'storPlayBtn').toUpperCase()}</span>`;
      thumb.appendChild(veil);

      const info = document.createElement('div');
      info.className = 'fcard-info';
      const t = document.createElement('div');
      t.className = 'fcard-title';
      t.textContent = item.title;
      const m = document.createElement('div');
      m.className = 'fcard-meta';
      m.textContent = item.description || (item.tags.length ? item.tags.join(' · ') : tr(this.settings.lang, 'archCustomTag'));
      const dlOnlyBtn = document.createElement('button');
      dlOnlyBtn.type = 'button';
      dlOnlyBtn.className = 'btn btn-sm btn-ghost fcard-dl-only';
      dlOnlyBtn.textContent = tr(this.settings.lang, 'archDownloadOnly');
      dlOnlyBtn.style.cssText = 'margin-top:6px;padding:3px 9px;font-size:10.5px;align-self:flex-start;';
      dlOnlyBtn.addEventListener('click', (ev) => {
        ev.stopPropagation();
        void this.launchCustomServerGame(item, card, thumb, { downloadOnly: true });
      });
      info.append(t, m, dlOnlyBtn);

      card.append(thumb, info);
      card.addEventListener('click', () => void this.launchCustomServerGame(item, card, thumb));
      card.addEventListener('keydown', (ev) => {
        if (ev.target !== card) return;
        if (ev.key === 'Enter' || ev.key === ' ') {
          ev.preventDefault();
          void this.launchCustomServerGame(item, card, thumb);
        }
      });
      grid.appendChild(card);
    }
  }

  private async launchCustomServerGame(
    item: CustomServerGameItem,
    card?: HTMLElement,
    thumb?: HTMLDivElement,
    opts?: { downloadOnly?: boolean }
  ): Promise<void> {
    const downloadOnly = Boolean(opts?.downloadOnly);
    const launchTok = downloadOnly ? this.launchSeq : this.beginExclusiveLaunch(`custom:${item.id}`);
    if (!downloadOnly && launchTok === null) return;
    const statusEl = $('flib-status');
    let prog: HTMLDivElement | null = null;
    let txtEl: HTMLElement | null = null;
    let fillEl: HTMLElement | null = null;
    if (card && thumb) {
      card.classList.add('loading');
      prog = document.createElement('div');
      prog.className = 'fcard-prog';
      prog.innerHTML = `<span class="fcard-prog-txt">Downloading 0%</span><div class="fcard-prog-bar"><div class="fcard-prog-fill"></div></div>`;
      thumb.appendChild(prog);
      txtEl = prog.querySelector('.fcard-prog-txt');
      fillEl = prog.querySelector('.fcard-prog-fill');
    }

    try {
      // PS2 & Xbox ISOs are huge (1-4GB+) and run on native PCSX2/Xemu — stream directly to disk on PC!
      if (item.consoleType === 'ps2' || item.consoleType === 'xbox') {
        if (!this.station.isDesktopHostAvailable()) {
          throw new Error('PS2 & Xbox games can only be downloaded and played in the Windows desktop app (mrtcade.exe / mrtcade-rust.exe).');
        }
        const dlId = `dl_${item.consoleType}_${item.id}`;
        const normT = item.title.trim().toLowerCase();
        const existingLocal = this.station.state.games.find(
          (g) => !g.remoteHostDeviceId && g.system === item.consoleType && (g.id === dlId || g.title.trim().toLowerCase() === normT)
        );
        if (existingLocal) {
          prog?.remove();
          card?.classList.remove('loading');
          if (downloadOnly) {
            this.setStatus(`"${item.title}" is already downloaded.`, 'ok');
            return;
          }
          if (this.flashLibDialog.open) this.flashLibDialog.close();
          await this.playPcCoreEmbedded(existingLocal, 'solo');
          return;
        }
        downloadManager.beginRomDownload(item.id, item.title, item.consoleType, item.coverUrl || '');
        this.setStatus(`Downloading "${item.title}" to disk (check Downloads tab)…`);
        if (statusEl) statusEl.textContent = `Fetching download link for "${item.title}"…`;
        const base = (this.resolveEffectiveServerUrl() || 'https://mrtcade.online').replace(/\/+$/, '');
        const keyParam = item.downloadUrl.includes('key=') ? '?' + item.downloadUrl.split('?')[1] : '';
        const srcResp = await fetch(`${base}/api/custom-games/${encodeURIComponent(item.id)}/source${keyParam}`, { cache: 'no-store' });
        const srcData = await srcResp.json();
        if (!srcResp.ok || !srcData?.ok) {
          throw new Error(srcData?.error || 'Could not resolve download link.');
        }
        const dlRes = await this.station.downloadRomToDisk(
          {
            id: item.id,
            title: item.title,
            system: item.consoleType,
            fileName: srcData.fileName || item.fileName || `${item.title}.${item.consoleType === 'xbox' ? 'xiso' : 'iso'}`,
            url: srcData.directUrl || item.downloadUrl,
            gdriveFileId: srcData.gdriveFileId || '',
          },
          ({ pct, bytesDownloaded, totalBytes }) => {
            const mb = (bytesDownloaded / (1024 * 1024)).toFixed(0);
            const totMb = totalBytes > 0 ? ` / ${(totalBytes / (1024 * 1024)).toFixed(0)} MB` : ' MB';
            const lbl = totalBytes > 0 ? `Downloading ${pct}% (${mb}${totMb})` : `Downloading (${mb} MB)`;
            downloadManager.updateRomDownload(item.id, pct, lbl, bytesDownloaded, totalBytes);
            if (txtEl) txtEl.textContent = lbl;
            if (fillEl) fillEl.style.width = `${Math.max(8, pct)}%`;
            if (statusEl) statusEl.textContent = `"${item.title}" · ${lbl}`;
            this.setStatus(`"${item.title}" · ${lbl}`);
          }
        );
        prog?.remove();
        card?.classList.remove('loading');
        if (!dlRes.ok || !dlRes.game) {
          downloadManager.failRomDownload(item.id, dlRes.error || 'Download failed');
          throw new Error(dlRes.error || 'ISO download failed.');
        }
        downloadManager.finishRomDownload(item.id, undefined, dlRes.game.id);
        mediaBackup.record(dlRes.game.id, {
          title: item.title,
          fileName: srcData.fileName || item.fileName,
          coverUrl: item.coverUrl,
          videoId: item.videoId,
          videoStartSec: item.videoStartSec,
          description: item.description,
        });
        this.renderHubGrid();
        if (downloadOnly) {
          this.setStatus(`"${item.title}" downloaded — ready to play in Library & Downloads!`, 'ok');
          if (statusEl) statusEl.textContent = `"${item.title}" downloaded!`;
          return;
        }
        if (this.flashLibDialog.open) this.flashLibDialog.close();
        this.bigPicture?.pauseBackgroundMedia();
        this.setStatus(`"${item.title}" downloaded! Opening ${item.consoleType === 'xbox' ? 'Xemu' : 'PCSX2'} in Play Stage…`, 'ok');
        await this.playPcCoreEmbedded(dlRes.game, 'solo');
        this.renderHubGrid();
        return;
      }

      downloadManager.beginRomDownload(item.id, item.title, item.consoleType, item.coverUrl || '');
      const dlAc = new AbortController();
      downloadManager.registerController(item.id, dlAc);
      this.setStatus(`Downloading "${item.title}" (check Downloads tab)…`);
      if (statusEl) statusEl.textContent = `Downloading "${item.title}"…`;
      const bytes = await downloadCustomGameRom(
        item.downloadUrl,
        (pct) => {
          downloadManager.updateRomDownload(
            item.id,
            pct,
            `Downloading ${pct}%`,
            item.size > 0 ? Math.round((pct / 100) * item.size) : 0,
            item.size || 0
          );
          if (txtEl) txtEl.textContent = `Downloading ${pct}%`;
          if (fillEl) fillEl.style.width = `${Math.max(10, pct)}%`;
        },
        {
          signal: dlAc.signal,
          onChunk: (n) => downloadManager.waitIfPausedOrThrottle(item.id, n),
        }
      );
      if (bytes.byteLength >= 16) {
        const probe = new TextDecoder('ascii').decode(bytes.subarray(0, Math.min(256, bytes.byteLength))).trimStart().toLowerCase();
        if (probe.startsWith('<!doctype html') || probe.startsWith('<html') || probe.startsWith('{"ok":false')) {
          downloadManager.failRomDownload(item.id, 'Server returned HTML instead of ROM.');
          throw new Error('Server returned an HTML/error page instead of a valid ROM.');
        }
      }
      if (!downloadOnly && launchTok !== this.launchSeq) {
        prog?.remove();
        card?.classList.remove('loading');
        return;
      }
      const sha256 = await computeSha256Hex(bytes);
      if (!downloadOnly && launchTok !== this.launchSeq) {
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
          videoId: item.videoId || undefined,
          videoStartSec: item.videoStartSec || 0,
          description: item.description || undefined,
        },
      };
      mediaBackup.record(sha256, {
        title: item.title,
        fileName: rom.name,
        coverUrl: item.coverUrl,
        videoId: item.videoId,
        videoStartSec: item.videoStartSec,
        description: item.description,
      });
      await romCache.put(rom);
      downloadManager.finishRomDownload(item.id, sha256);
      prog?.remove();
      card?.classList.remove('loading');
      void this.refreshHubLibrary();
      if (downloadOnly) {
        this.setStatus(`"${item.title}" downloaded — ready to play in Library & Downloads!`, 'ok');
        if (statusEl) statusEl.textContent = `"${item.title}" downloaded!`;
        return;
      }
      if (this.flashLibDialog.open) this.flashLibDialog.close();
      this.roomSignaler.updateActiveGame(rom.name, rom.consoleType);
      await this.selectAndSyncRom(rom);
    } catch (err: any) {
      downloadManager.failRomDownload(item.id, String(err?.message ?? err));
      const msg = `"${item.title}" failed: ${err?.message ?? err}`;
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
      badge.textContent = item.cachedHash ? tr(this.settings.lang, 'cmdCatCache').toUpperCase() : 'PS1';
      thumb.appendChild(badge);
      if (!item.cachedHash && item.downloads > 0) {
        const dl = document.createElement('span');
        dl.className = 'fcard-dl';
        dl.textContent = `↓ ${formatDownloadCount(item.downloads)}`;
        thumb.appendChild(dl);
      }
      const veil = document.createElement('div');
      veil.className = 'fcard-play-veil';
      veil.innerHTML = `<span class="fcard-play-pill">${tr(this.settings.lang, 'storPlayBtn').toUpperCase()}</span>`;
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
    card?: HTMLButtonElement,
    thumb?: HTMLDivElement,
    onProgress?: (text: string) => void
  ): Promise<void> {
    const launchTok = this.beginExclusiveLaunch(`ps1-arch:${item.id}`);
    if (launchTok === null) return;
    const statusEl = document.getElementById('flib-status');
    if (item.cachedHash) {
      const cached = await romCache.get(item.cachedHash);
      if (launchTok !== this.launchSeq) return;
      if (cached) {
        if (this.flashLibDialog.open) this.flashLibDialog.close();
        this.roomSignaler.updateActiveGame(cached.name, cached.consoleType);
        await this.selectAndSyncRom(cached);
        return;
      }
    }

    card?.classList.add('loading');
    let prog: HTMLDivElement | null = null;
    let txtEl: HTMLElement | null = null;
    let fillEl: HTMLElement | null = null;
    if (thumb) {
      prog = document.createElement('div');
      prog.className = 'fcard-prog';
      prog.innerHTML = `<span class="fcard-prog-txt">PS1 diski bulunuyor…</span><div class="fcard-prog-bar"><div class="fcard-prog-fill"></div></div>`;
      thumb.appendChild(prog);
      txtEl = prog.querySelector('.fcard-prog-txt') as HTMLElement;
      fillEl = prog.querySelector('.fcard-prog-fill') as HTMLElement;
    }

    const dlId = `ps1-${item.id}`;
    try {
      downloadManager.beginRomDownload(dlId, item.title, 'ps1', item.thumbUrl || '');
      if (statusEl) statusEl.textContent = `"${item.title}" için oynanabilir PS1 imajı aranıyor…`;
      onProgress?.('Finding PS1 image…');
      const { fileName, size } = await resolvePlayablePs1File(item.id);
      if (launchTok !== this.launchSeq) {
        prog?.remove();
        card?.classList.remove('loading');
        return;
      }
      const mb = (size / (1024 * 1024)).toFixed(1);
      if (txtEl) txtEl.textContent = `İndiriliyor %0 (${mb} MB)`;
      if (statusEl) statusEl.textContent = `"${item.title}" indiriliyor (${mb} MB)…`;
      onProgress?.(`Downloading 0% (${mb} MB)…`);

      const bytes = await downloadPs1Disc(item.id, fileName, size, (pct) => {
        if (txtEl) txtEl.textContent = `İndiriliyor %${pct}`;
        if (fillEl) fillEl.style.width = `${Math.max(6, pct)}%`;
        onProgress?.(`Downloading ${pct}% (${mb} MB)…`);
        downloadManager.updateRomDownload(dlId, pct, `Downloading ${pct}% (${mb} MB)`, Math.round((pct / 100) * size), size);
      });
      if (launchTok !== this.launchSeq) {
        prog?.remove();
        card?.classList.remove('loading');
        return;
      }

      if (txtEl) txtEl.textContent = 'Hazırlanıyor…';
      onProgress?.('Preparing PS1 disc…');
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
      downloadManager.finishRomDownload(dlId, sha256);
      if (this.flashLibDialog.open) this.flashLibDialog.close();
      this.roomSignaler.updateActiveGame(rom.name, rom.consoleType);
      await this.selectAndSyncRom(rom);
    } catch (err: any) {
      downloadManager.failRomDownload(dlId, err?.message ?? String(err));
      if (statusEl) statusEl.textContent = `"${item.title}" açılamadı: ${err?.message ?? err}`;
      prog?.remove();
      card?.classList.remove('loading');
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

    const lang = this.settings.lang;
    const actions: Array<{ label: string; meta: string; run: () => void }> = [
      { label: `${tr(lang, 'navHub')} & ${tr(lang, 'hubLiveRooms')}`, meta: tr(lang, 'cmdCatView'), run: () => this.setView('hub') },
      { label: tr(lang, 'navPlay'), meta: tr(lang, 'cmdCatView'), run: () => this.setView('play') },
      { label: tr(lang, 'cinemaFocusTitle'), meta: tr(lang, 'cmdCatUi'), run: () => { this.setView('play'); this.settings.cinemaFocus = !this.settings.cinemaFocus; saveSettings(this.settings); this.applyDisplay(); } },
      { label: tr(lang, 'hubArchCustom'), meta: tr(lang, 'navArchives'), run: () => this.openArchiveLibrary('custom') },
      { label: tr(lang, 'archNesTitle'), meta: tr(lang, 'navArchives'), run: () => this.openArchiveLibrary('nes') },
      { label: tr(lang, 'archGbaTitle'), meta: tr(lang, 'navArchives'), run: () => this.openArchiveLibrary('gba') },
      { label: tr(lang, 'archPs1Title'), meta: tr(lang, 'navArchives'), run: () => this.openArchiveLibrary('ps1') },
      { label: tr(lang, 'archFlashTitle'), meta: tr(lang, 'navArchives'), run: () => this.openArchiveLibrary('flash') },
      { label: 'Steam Library (A–Z)', meta: tr(lang, 'navArchives'), run: () => this.openArchiveLibrary('steam') },
      { label: `${tr(lang, 'settingsTitle')} · ${tr(lang, 'tabLibraries')}`, meta: tr(lang, 'settingsBtn'), run: () => this.openSettings('libraries') },
      { label: `${tr(lang, 'settingsTitle')} · ${tr(lang, 'tabAudio')}`, meta: tr(lang, 'settingsBtn'), run: () => this.openSettings('audio') },
      { label: `${tr(lang, 'settingsTitle')} · ${tr(lang, 'tabDisplay')}`, meta: tr(lang, 'settingsBtn'), run: () => this.openSettings('display') },
    ];

    for (const g of this.cachedHubGames.slice(0, 12)) {
      actions.push({
        label: g.name,
        meta: `${tr(lang, 'cmdCatCache')} · ${g.consoleType.toUpperCase()}`,
        run: async () => {
          const rom = await romCache.get(g.hash);
          if (rom) await this.selectAndSyncRom(rom);
        },
      });
    }
    for (const g of this.customServerGames.slice(0, 12)) {
      actions.push({
        label: g.title,
        meta: `${tr(lang, 'hubServerTag')} · ${g.consoleType.toUpperCase()}`,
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

    // Live Public Player Search (works even for logged-out guests)
    if (q.length >= 2) {
      const myReq = ++this.cmdPlayerSearchSeq;
      this.account.setBaseUrl(this.resolveSignalingServerUrl());
      void this.account.searchPublicPlayers(q, 6).then((users) => {
        if (myReq !== this.cmdPlayerSearchSeq || !this.cmdPaletteDialog.open || !users.length) return;
        for (const u of users) {
          const btn = document.createElement('button');
          btn.type = 'button';
          btn.className = 'cmd-item';
          const statusTxt = u.online ? 'Online' : 'Offline';
          btn.innerHTML = `<span>@${u.username}</span><small>Player · ${statusTxt} · ${u.trophyCount || 0} trophies</small>`;
          btn.addEventListener('click', () => {
            this.cmdPaletteDialog.close();
            void this.openSteamProfile(u.id);
          });
          list.appendChild(btn);
        }
      });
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
      const isCap = Boolean((window as any).Capacitor?.isNativePlatform?.());
      const isTauri = Boolean((window as any).__TAURI_INTERNALS__ || (window as any).__TAURI__);
      const isExe = new URLSearchParams(window.location.search).get('mode') === 'exe';
      const isWeb = !isCap && !isTauri && !isExe;
      document.body.classList.toggle('is-web', isWeb);
      document.body.classList.toggle('is-apk', isCap);
      document.body.classList.toggle('is-android', isCap);

      const mob = this.isMobileEnvironment();
      document.body.classList.toggle('is-mobile', mob);
      if (mob && !document.body.classList.contains('mob-tab-lobby')) {
        document.body.classList.add('mob-tab-hub');
      }
      if (isCap) {
        const rb = $('runtime-badge');
        rb.textContent = '';
        rb.classList.add('hidden');
      } else if (mob) {
        $('runtime-badge').textContent = 'MOBILE';
      } else if (isWeb && window.location.pathname.startsWith('/play')) {
        $('runtime-badge').textContent = 'WEB';
      }
      this.syncTouchGamepadVisibility();
    };

    // Register PWA Service Worker & manifest when running at /play/ for instant repeat loads & cached WASM cores
    if (
      typeof navigator !== 'undefined' &&
      'serviceWorker' in navigator &&
      window.location.protocol === 'https:' &&
      window.location.pathname.startsWith('/play')
    ) {
      if (!document.querySelector('link[rel="manifest"]')) {
        const mf = document.createElement('link');
        mf.rel = 'manifest';
        mf.href = '/play/manifest.webmanifest';
        document.head.appendChild(mf);
      }
      navigator.serviceWorker
        .register('/play/sw.js', { scope: '/play/' })
        .then((reg) => {
          reg.addEventListener('updatefound', () => {
            const next = reg.installing;
            if (!next) return;
            next.addEventListener('statechange', () => {
              if (next.state === 'installed' && navigator.serviceWorker.controller) {
                if (document.getElementById('sw-update-toast')) return;
                const bar = document.createElement('div');
                bar.id = 'sw-update-toast';
                bar.className = 'sw-update-toast';
                const txt = document.createElement('span');
                txt.textContent = tr(this.settings.lang, 'newWebVerReady');
                const btn = document.createElement('button');
                btn.type = 'button';
                btn.textContent = tr(this.settings.lang, 'btnReload');
                btn.addEventListener('click', () => {
                  next.postMessage({ type: 'SKIP_WAITING' });
                  window.location.reload();
                });
                bar.append(txt, btn);
                document.body.appendChild(bar);
              }
            });
          });
        })
        .catch(() => { });
    }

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
    const moreSheet = document.getElementById('mobile-more-sheet');
    const closeMore = () => moreSheet?.classList.add('hidden');
    document.getElementById('mb-tab-more')?.addEventListener('click', () => {
      moreSheet?.classList.toggle('hidden');
    });
    document.getElementById('mms-backdrop')?.addEventListener('click', closeMore);
    document.getElementById('mms-profile')?.addEventListener('click', () => { closeMore(); this.openSettings('profile'); });
    document.getElementById('mms-tournaments')?.addEventListener('click', () => { closeMore(); this.setView('tournaments'); });
    document.getElementById('mms-devices')?.addEventListener('click', () => { closeMore(); this.setView('devices'); });
    document.getElementById('mms-downloads')?.addEventListener('click', () => { closeMore(); this.setView('downloads'); });
    document.getElementById('mms-remote')?.addEventListener('click', () => { closeMore(); this.setView('remote'); });
    document.getElementById('mms-media')?.addEventListener('click', () => { closeMore(); this.setView('media'); });
    document.getElementById('mms-leaderboards')?.addEventListener('click', () => {
      closeMore();
      this.setView('tournaments');
      window.setTimeout(() => document.getElementById('btn-tourn-tab-leaderboards')?.click(), 60);
    });
    document.getElementById('mms-settings')?.addEventListener('click', () => { closeMore(); this.openSettings(); });
    const hookAndroidExtBtn = (btnId: string, sysId: string, storeFallback: string) => {
      document.getElementById(btnId)?.addEventListener('click', async () => {
        const emus = await detectAndroidEmulators();
        const hit = emus.find((e) => e.installed && e.systemIds.toLowerCase().includes(sysId));
        if (hit) {
          this.setStatus(`Found ${hit.name} — pick a game in Archives/Station to launch natively.`, 'ok');
        } else {
          window.open(storeFallback, '_system');
        }
      });
    };
    hookAndroidExtBtn('btn-android-launch-ppsspp', 'psp', 'https://play.google.com/store/apps/details?id=org.ppsspp.ppsspp');
    hookAndroidExtBtn('btn-android-launch-flycast', 'dc', 'https://play.google.com/store/apps/details?id=com.flycast.emulator');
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
          } catch { }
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
      const padBtn = $('mob-hud-pad');
      if (this.consoleType === 'flash' || this.consoleType === 'web') {
        const collapsed = this.flashTouch.toggleCollapsed();
        padBtn.classList.toggle('active', !collapsed);
        return;
      }
      const tg = $('touch-gamepad');
      const currentlyVisible = !tg.classList.contains('hidden') && !tg.classList.contains('touch-auto-hidden');
      if (currentlyVisible) {
        this.mobileOverlayManualState = 'hidden';
        tg.classList.add('hidden');
        padBtn.classList.remove('active');
      } else {
        this.mobileOverlayManualState = 'shown';
        this.touchAutoHide.onScreenTouch();
        if (this.settings.touchPadMode === 'hidden') {
          this.settings.touchPadMode = 'auto';
          saveSettings(this.settings);
        }
        tg.classList.remove('hidden', 'touch-auto-hidden');
        padBtn.classList.add('active');
      }
    });
    $('mob-hud-drawer').addEventListener('click', () => {
      this.settings.cinemaFocus = !this.settings.cinemaFocus;
      this.applyDisplay();
    });
    document.getElementById('sso-btn-pick-rom')?.addEventListener('click', () => {
      $<HTMLInputElement>('rom-file-input').click();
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
        try { navigator.vibrate(10); } catch { }
      }
    };

    const tgRoot = $('touch-gamepad');
    tgRoot.querySelectorAll<HTMLButtonElement>('[data-bit]').forEach((btn) => {
      const bit = Number(btn.dataset.bit || 0);
      const activePointers = new Set<number>();
      const press = (e: PointerEvent) => {
        e.preventDefault();
        try { btn.setPointerCapture(e.pointerId); } catch { }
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
      try { dpad.setPointerCapture(e.pointerId); } catch { }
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

    // Virtual Left Analog Thumbstick (PS1 / N64 / PSP / PS2 Remote Play)
    const analogEl = document.getElementById('tg-analog');
    const analogKnob = analogEl?.querySelector<HTMLElement>('.tg-analog-knob') || null;
    if (analogEl) {
      let aPid: number | null = null;
      const resetAnalog = () => {
        aPid = null;
        if (analogKnob) analogKnob.style.transform = 'translate(0px, 0px)';
        this.input.setVirtualButton(RETRO_BUTTON.UP, false);
        this.input.setVirtualButton(RETRO_BUTTON.DOWN, false);
        this.input.setVirtualButton(RETRO_BUTTON.LEFT, false);
        this.input.setVirtualButton(RETRO_BUTTON.RIGHT, false);
      };
      const updateAnalog = (clientX: number, clientY: number) => {
        const r = analogEl.getBoundingClientRect();
        const maxR = Math.max(16, r.width * 0.34);
        let dx = clientX - (r.left + r.width / 2);
        let dy = clientY - (r.top + r.height / 2);
        const dist = Math.hypot(dx, dy);
        if (dist > maxR) {
          dx = (dx / dist) * maxR;
          dy = (dy / dist) * maxR;
        }
        if (analogKnob) analogKnob.style.transform = `translate(${dx.toFixed(1)}px, ${dy.toFixed(1)}px)`;
        const nx = dx / maxR;
        const ny = dy / maxR;
        this.input.setVirtualButton(RETRO_BUTTON.LEFT, nx < -0.28);
        this.input.setVirtualButton(RETRO_BUTTON.RIGHT, nx > 0.28);
        this.input.setVirtualButton(RETRO_BUTTON.UP, ny < -0.28);
        this.input.setVirtualButton(RETRO_BUTTON.DOWN, ny > 0.28);
      };
      analogEl.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        aPid = e.pointerId;
        try { analogEl.setPointerCapture(e.pointerId); } catch {}
        haptic();
        updateAnalog(e.clientX, e.clientY);
      });
      analogEl.addEventListener('pointermove', (e) => {
        if (aPid !== e.pointerId) return;
        e.preventDefault();
        updateAnalog(e.clientX, e.clientY);
      });
      analogEl.addEventListener('pointerup', (e) => { if (aPid === e.pointerId) resetAnalog(); });
      analogEl.addEventListener('pointercancel', (e) => { if (aPid === e.pointerId) resetAnalog(); });
      analogEl.addEventListener('lostpointercapture', () => resetAnalog());
    }
  }

  private syncTouchGamepadVisibility(): void {
    const tg = document.getElementById('touch-gamepad');
    if (!tg) return;
    const isMob = document.body.classList.contains('is-mobile');
    const inPlay = this.activeView === 'play';
    const isFlashLike = this.consoleType === 'flash' || this.consoleType === 'web';
    const padHudBtn = document.getElementById('mob-hud-pad');
    if (isFlashLike) {
      tg.classList.add('hidden');
      if (padHudBtn) padHudBtn.classList.toggle('active', !this.flashTouch.isCollapsed());
      return;
    }
    const rawPads = typeof navigator.getGamepads === 'function' ? Array.from(navigator.getGamepads()) : [];
    const hasRealPhysicalPad = rawPads.some((p) => isRealPhysicalGamepad(p));
    let shouldShow = false;
    if (isMob && inPlay) {
      if (this.mobileOverlayManualState === 'shown') {
        shouldShow = true;
        tg.classList.remove('touch-auto-hidden');
      } else if (this.mobileOverlayManualState === 'hidden') {
        shouldShow = false;
      } else {
        shouldShow = !hasRealPhysicalPad && this.settings.touchPadMode !== 'hidden';
      }
    }
    tg.classList.toggle('hidden', !shouldShow);
    if (shouldShow) tg.classList.remove('touch-auto-hidden');
    if (padHudBtn) padHudBtn.classList.toggle('active', shouldShow);
  }

  // =====================================================================
  // Steam-Style Big Picture Mode (TV / Gamepad Fullscreen)
  // =====================================================================

  private showNextAchToast(): void {
    if (this.achToastBusy || this.achToastQueue.length === 0) return;
    const item = this.achToastQueue.shift();
    if (!item) return;
    this.achToastBusy = true;
    const el = document.getElementById('ach-toast');
    const titleEl = document.getElementById('ach-toast-title');
    const descEl = document.getElementById('ach-toast-desc');
    const xpEl = document.getElementById('ach-toast-xp');
    const icoEl = el?.querySelector('.ach-toast-ico');
    if (icoEl) icoEl.innerHTML = renderAchievementSymbol(item.id || '', item.icon, 22);
    if (titleEl) titleEl.textContent = item.name;
    if (descEl) descEl.textContent = item.desc;
    if (xpEl) xpEl.textContent = `+${item.xp || 25} XP`;
    el?.classList.remove('hidden');
    window.setTimeout(() => {
      el?.classList.add('hidden');
      this.achToastBusy = false;
      window.setTimeout(() => this.showNextAchToast(), 250);
    }, 4200);
  }

  public reportAchievementEvent(event: string, game = '', consoleType = ''): void {
    const tok = this.account.getToken();
    if (!tok) return;
    const key = `${event}|${game.toLowerCase()}|${consoleType}`;
    if (this.sentAchEvents.has(key)) return;
    this.sentAchEvents.add(key);
    const base = (this.resolveEffectiveServerUrl() || 'https://mrtcade.online').replace(/\/+$/, '');
    void fetch(`${base}/api/user/achievement-event`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${tok}`,
      },
      body: JSON.stringify({ event, game, consoleType }),
    })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d?.ok && Array.isArray(d.newlyUnlocked) && d.newlyUnlocked.length > 0) {
          for (const a of d.newlyUnlocked.slice(0, 4)) {
            this.achToastQueue.push({ id: a.id, icon: a.icon, name: a.name, desc: a.desc, xp: a.xp, tier: a.tier });
          }
          this.showNextAchToast();
        }
      })
      .catch(() => { });
  }

  private bindKonamiDetector(): void {
    const KONAMI = ['ArrowUp', 'ArrowUp', 'ArrowDown', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'ArrowLeft', 'ArrowRight', 'KeyB', 'KeyA'];
    window.addEventListener('keydown', (e) => {
      if (this.activeView !== 'play') return;
      const code = e.code === 'KeyZ' ? 'KeyB' : e.code === 'KeyX' ? 'KeyA' : e.code;
      this.konamiSeq.push(code);
      if (this.konamiSeq.length > KONAMI.length) this.konamiSeq.shift();
      if (this.konamiSeq.length === KONAMI.length && KONAMI.every((k, i) => this.konamiSeq[i] === k)) {
        this.konamiSeq = [];
        this.reportAchievementEvent('sk_konami');
      }
    });
  }

  private bindTournamentsUi(): void {
    const modal = document.getElementById('tournaments-modal');
    const listEl = document.getElementById('tourn-list');
    const msgEl = document.getElementById('tourn-msg');
    const setMsg = (t: string, color = 'var(--mute)') => {
      if (!msgEl) return;
      msgEl.textContent = t;
      msgEl.style.color = color;
    };

    let autoRefreshTimer: number | null = null;
    const populateGameSuggestions = async () => {
      const dl = document.getElementById('tourn-game-list');
      if (!dl) return;
      const seen = new Set<string>();
      const titles: string[] = [];
      const pushTitle = (t: string) => {
        const clean = t.trim();
        if (!clean) return;
        const k = clean.toLowerCase();
        if (seen.has(k)) return;
        seen.add(k);
        titles.push(clean);
      };
      for (const c of this.cachedHubGames) pushTitle(c.displayTitle || c.name.replace(/\.[^.]+$/, ''));
      for (const s of this.customServerGames) pushTitle(s.title);
      for (const g of this.station.state.games) {
        if (!g.remoteHostDeviceId && (g.system === 'ps2' || g.system === 'xbox')) pushTitle(g.title);
      }
      dl.innerHTML = titles
        .slice(0, 200)
        .map((t) => `<option value="${t.replace(/"/g, '&quot;')}"></option>`)
        .join('');
    };

    const openSpectatorWallOverlay = (t: import('./tournaments/tournament-wall').TournamentItem) => {
      const liveMatches = this.tournaments.getLiveMatches(t);
      if (!liveMatches.length) {
        setMsg('No live matches with active room codes to watch yet.', '#fbbf24');
        return;
      }
      const slots = buildTournamentWallSlots(liveMatches, 4);
      const wrap = document.createElement('div');
      wrap.style.cssText =
        'position:fixed;inset:0;z-index:4500;background:rgba(8,8,10,0.96);display:flex;flex-direction:column;padding:16px;gap:10px;color:#ebe5d6;';
      const head = document.createElement('div');
      head.style.cssText = 'display:flex;align-items:center;justify-content:space-between;';
      head.innerHTML = `<strong>${t.name} — Multi-Match Spectator Wall (${slots.length} live · click tile for audio)</strong>`;
      const closeBtn = document.createElement('button');
      closeBtn.type = 'button';
      closeBtn.className = 'btn btn-sm btn-accent';
      closeBtn.textContent = 'Close Wall';
      head.appendChild(closeBtn);
      const grid = document.createElement('div');
      const cols = slots.length <= 1 ? 1 : 2;
      grid.style.cssText = `flex:1;min-height:0;display:grid;grid-template-columns:repeat(${cols},minmax(0,1fr));gap:10px;`;
      wrap.append(head, grid);
      document.body.appendChild(wrap);

      const cleanups: Array<() => void> = [];
      const videos: HTMLVideoElement[] = [];
      const pcs: RTCPeerConnection[] = [];
      for (const sl of slots) {
        const tile = document.createElement('div');
        tile.style.cssText =
          'position:relative;background:#0d0c0b;border:1px solid rgba(255,255,255,0.14);border-radius:10px;overflow:hidden;display:flex;align-items:center;justify-content:center;cursor:pointer;';
        const vid = document.createElement('video');
        vid.autoplay = true;
        vid.playsInline = true;
        vid.muted = sl.muted;
        vid.style.cssText = 'width:100%;height:100%;object-fit:contain;';
        const lbl = document.createElement('div');
        lbl.style.cssText =
          'position:absolute;top:8px;left:10px;background:rgba(0,0,0,0.65);padding:3px 8px;border-radius:6px;font-size:11px;';
        lbl.textContent = `Match ${sl.matchId} · Room ${sl.roomCode}`;
        tile.append(vid, lbl);
        grid.appendChild(tile);
        videos.push(vid);
        tile.addEventListener('click', () => {
          for (const v of videos) v.muted = v !== vid;
        });

        let pc: RTCPeerConnection | null = null;
        const stop = this.roomSignaler.spectateRoom(
          sl.roomCode,
          this.settings.nick || 'Spectator',
          '',
          async (offerSdp, _romName, _con, sendIce) => {
            const iceServers = this.roomSignaler.sessionInfo?.iceServers?.length
              ? this.roomSignaler.sessionInfo.iceServers
              : [{ urls: 'stun:stun.l.google.com:19302' }];
            pc = new RTCPeerConnection({ iceServers });
            pcs.push(pc);
            pc.onicecandidate = (ev) => {
              if (ev.candidate) sendIce(ev.candidate.toJSON());
            };
            pc.ontrack = (ev) => {
              vid.srcObject = ev.streams?.[0] || new MediaStream([ev.track]);
              void vid.play().catch(() => { });
            };
            await pc.setRemoteDescription({ type: 'offer', sdp: offerSdp });
            const ans = await pc.createAnswer();
            await pc.setLocalDescription(ans);
            return ans.sdp || '';
          },
          (err) => { lbl.textContent = `Match ${sl.matchId}: ${err}`; },
          (cand) => { void pc?.addIceCandidate(cand).catch(() => { }); }
        );
        cleanups.push(stop);
      }

      closeBtn.addEventListener('click', () => {
        for (const fn of cleanups) { try { fn(); } catch { } }
        for (const pc of pcs) { try { pc.close(); } catch { } }
        wrap.remove();
      });
    };

    const refresh = async (silent = false) => {
      if (!listEl) return;
      this.tournaments.setBaseUrl(this.resolveEffectiveServerUrl() || 'https://mrtcade.online');
      if (!silent) listEl.innerHTML = '<div class="hint">Loading tournaments…</div>';
      try {
        const items = await this.tournaments.list();
        // Persist completed tournaments & champions into local history
        const histKey = 'mrtcade.tourneyHistory.v1';
        let hist: Array<{ id: string; name: string; game: string; consoleType: string; champion: string; finishedAt: number }> = [];
        try {
          const rawH = localStorage.getItem(histKey);
          if (rawH) hist = JSON.parse(rawH);
          if (!Array.isArray(hist)) hist = [];
        } catch { hist = []; }
        let histDirty = false;
        for (const it of items) {
          if (it.status === 'finished' || Boolean(it.winnerTeamId)) {
            const champ = it.teams.find((x) => x.id === it.winnerTeamId)?.name || 'Champion';
            if (!hist.some((h) => h.id === it.id)) {
              hist.unshift({
                id: it.id,
                name: it.name,
                game: it.game,
                consoleType: String(it.consoleType || 'nes').toUpperCase(),
                champion: champ,
                finishedAt: Date.now(),
              });
              histDirty = true;
            }
          }
        }
        if (histDirty) {
          try { localStorage.setItem(histKey, JSON.stringify(hist.slice(0, 50))); } catch { }
        }
        const histEl = document.getElementById('tourn-history-list');
        if (histEl) {
          if (!hist.length) {
            histEl.innerHTML = '<div class="hint">No completed tournaments recorded yet.</div>';
          } else {
            histEl.innerHTML = hist
              .map(
                (h) =>
                  `<div class="tourn-history-card"><div><strong>${h.name}</strong><div class="hint" style="margin:2px 0 0;">${h.game} · ${h.consoleType}</div></div><div style="text-align:right;"><div style="font-size:11px;color:var(--mute);">CHAMPION</div><strong>${h.champion}</strong></div></div>`
              )
              .join('');
          }
        }
        if (!items.length) {
          listEl.innerHTML = '<div class="hint">No active tournaments yet. Create one above (up to 16 teams / 32 players)!</div>';
          return;
        }
        listEl.innerHTML = '';
        const myId = this.accountUser?.id || '';
        const isAdmin = String(this.accountUser?.role || '').toLowerCase() === 'admin';
        for (const t of items) {
          const card = document.createElement('div');
          card.className = 'ps-section-card';
          card.style.padding = '12px';
          const mode = t.matchMode || (t.playersPerTeam === 2 ? 'coop-2v2' : 'normal-1v1');
          const modeLabel =
            mode === 'score-race-1v1'
              ? `Score Race 1v1${t.raceDurationSec ? ` · ${Math.round(t.raceDurationSec / 60)}m` : ''}`
              : mode === 'coop-2v2'
                ? '2v2 Co-op'
                : 'Normal 1v1';
          const modeCls = mode === 'score-race-1v1' ? '' : mode === 'coop-2v2' ? ' coop' : ' normal';
          const cap = `${t.teams.length}/${t.maxTeams} ${mode === 'coop-2v2' ? 'teams' : 'players'} · ${t.format === 'round-robin' ? 'Round Robin' : 'Bracket'}`;
          const isOrganizer = Boolean(isAdmin || (myId && (!t.hostUserId || t.hostUserId === myId)));
          const isRegistered = Boolean(myId && t.teams.some((tm) => tm.members.some((m) => m.userId === myId)));
          const canDelete = isOrganizer;
          const canStart = t.status === 'open' && isOrganizer;
          const teamNameById = (id: string | null) => t.teams.find((x) => x.id === id)?.name || 'TBD';
          const championName = t.winnerTeamId ? teamNameById(t.winnerTeamId) : '';
          const liveMatchCount = this.tournaments.getLiveMatches(t).length;
          const teamNames = t.teams.map((tm) => `${tm.name} (${tm.members.map((m) => m.nick).join(', ')})`).join(' · ');

          // Visual Round-Column Bracket Layout
          const activeMatches = (t.matches || []).filter((m) => m.status !== 'bye');
          const roundsMap = new Map<number, typeof activeMatches>();
          for (const m of activeMatches) {
            const arr = roundsMap.get(m.round) || [];
            arr.push(m);
            roundsMap.set(m.round, arr);
          }
          const roundNums = Array.from(roundsMap.keys()).sort((a, b) => a - b);
          const maxRound = roundNums.length ? roundNums[roundNums.length - 1] : 1;
          const roundLabel = (r: number) =>
            t.format === 'round-robin'
              ? 'Group Matches'
              : r === maxRound && maxRound > 1
                ? 'Finals'
                : r === maxRound - 1 && maxRound > 2
                  ? 'Semifinals'
                  : `Round ${r}`;
          const matchesHtml = roundNums.length
            ? `<div class="tourn-bracket">${roundNums
              .map((r) => {
                const ms = roundsMap.get(r) || [];
                const cardsHtml = ms
                  .map((m) => {
                    const nameA = teamNameById(m.teamAId);
                    const nameB = teamNameById(m.teamBId);
                    const hasRoom = Boolean(m.roomCode);
                    const bothReady = Boolean(m.teamAId && m.teamBId);
                    const inMatch = Boolean(
                      myId &&
                      t.teams.some(
                        (tm) => (tm.id === m.teamAId || tm.id === m.teamBId) && tm.members.some((mem) => mem.userId === myId)
                      )
                    );
                    const canManageMatch = isOrganizer || inMatch;
                    const winA = m.status === 'done' && m.winnerTeamId === m.teamAId;
                    const winB = m.status === 'done' && m.winnerTeamId === m.teamBId;
                    const scoreATxt = mode === 'score-race-1v1' ? `<span class="mono" style="color:var(--signal);font-weight:700;">${Number(m.scoreA || 0).toLocaleString()}</span>` : '';
                    const scoreBTxt = mode === 'score-race-1v1' ? `<span class="mono" style="color:var(--signal);font-weight:700;">${Number(m.scoreB || 0).toLocaleString()}</span>` : '';
                    const roomTag = hasRoom && m.status !== 'done' ? `<div class="mono" style="font-size:10.5px;color:var(--phos);">Room ${m.roomCode}</div>` : '';
                    const raceBtns =
                      mode === 'score-race-1v1' && bothReady && m.status !== 'done' && inMatch
                        ? `<button class="btn btn-sm btn-accent" data-trace="${t.id}" data-tmatch="${m.matchId}" type="button">Start Score Race</button>`
                        : '';
                    const normalBtns =
                      mode !== 'score-race-1v1'
                        ? `${!hasRoom && bothReady && m.status !== 'done' ? `<button class="btn btn-sm btn-accent" data-thost="${t.id}" data-tmatch="${m.matchId}" type="button">Host</button>` : ''}
                             ${hasRoom && m.status !== 'done' ? `<button class="btn btn-sm btn-accent" data-tplay="${m.roomCode}" type="button">Join</button>` : ''}
                             ${hasRoom && m.status !== 'done' ? `<button class="btn btn-sm btn-ghost" data-twatch="${m.roomCode}" type="button">Watch</button>` : ''}
                             ${hasRoom && m.status !== 'done' && canManageMatch ? `<button class="btn btn-sm btn-ghost" data-trehost="${t.id}" data-tmatch="${m.matchId}" type="button">Re-Host</button>` : ''}`
                        : '';
                    const winBtns =
                      bothReady && m.status !== 'done' && canManageMatch
                        ? `<button class="btn btn-sm btn-ghost" data-twin="${t.id}" data-tmatch="${m.matchId}" data-tteam="${m.teamAId}" type="button" title="Report ${nameA} as winner">${nameA} Won</button><button class="btn btn-sm btn-ghost" data-twin="${t.id}" data-tmatch="${m.matchId}" data-tteam="${m.teamBId}" type="button" title="Report ${nameB} as winner">${nameB} Won</button>`
                        : '';
                    return `
                        <div class="tourn-match-card${m.status === 'live' ? ' live' : ''}">
                          <div class="tourn-match-team${winA ? ' win' : ''}"><strong>${nameA}${winA ? ' (W)' : ''}</strong>${scoreATxt}</div>
                          <div class="tourn-match-team${winB ? ' win' : ''}"><strong>${nameB}${winB ? ' (W)' : ''}</strong>${scoreBTxt}</div>
                          ${roomTag}
                          <div style="display:flex;gap:4px;flex-wrap:wrap;margin-top:2px;">${raceBtns}${normalBtns}${winBtns}</div>
                        </div>`;
                  })
                  .join('');
                return `<div class="tourn-round-col"><div class="tourn-round-hdr">${roundLabel(r)}</div>${cardsHtml}</div>`;
              })
              .join('')}</div>`
            : '';
          card.innerHTML = `
            <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;">
              <div>
                <strong style="font-size:14.5px;">${t.name}</strong>
                <span class="tourn-mode-badge${modeCls}">${modeLabel}</span>
                <span class="hint" style="margin-left:8px;">${t.game} · ${String(t.consoleType).toUpperCase()} · ${cap} · ${t.status.toUpperCase()}${championName ? ` · Champion: ${championName}` : ''}</span>
              </div>
              <div style="display:flex;gap:6px;flex-wrap:wrap;">
                ${t.status === 'open' && !isRegistered ? `<button class="btn btn-sm btn-accent" data-tjoin="${t.id}" type="button">${mode === 'coop-2v2' ? 'Join Team' : 'Register'}</button>` : ''}
                ${t.status === 'open' && isRegistered ? `<button class="btn btn-sm btn-ghost" data-tleave="${t.id}" type="button">Leave</button>` : ''}
                ${canStart ? `<button class="btn btn-sm" data-tstart="${t.id}" type="button" ${t.teams.length < 2 ? 'title="Need at least 2 players/teams to start"' : ''}>Start Bracket</button>` : ''}
                ${liveMatchCount > 0 ? `<button class="btn btn-sm btn-ghost" data-twall="${t.id}" type="button">Spectator Wall (${liveMatchCount})</button>` : ''}
                ${canDelete ? `<button class="btn btn-sm btn-ghost" style="color:var(--bad);border-color:rgba(236,90,74,0.45);" data-tdel="${t.id}" type="button">Delete</button>` : ''}
              </div>
            </div>
            ${teamNames ? `<div class="hint" style="margin-top:6px;font-size:11.5px;">${mode === 'coop-2v2' ? 'Teams' : 'Players'}: ${teamNames}</div>` : '<div class="hint" style="margin-top:6px;font-size:11.5px;">No players yet — click Register (need at least 2 to start bracket).</div>'}
            ${matchesHtml}
          `;
          listEl.appendChild(card);
        }
        const byId = new Map(items.map((x) => [x.id, x]));
        listEl.querySelectorAll<HTMLButtonElement>('[data-tjoin]').forEach((b) => {
          b.addEventListener('click', async () => {
            const id = b.dataset.tjoin!;
            const tItem = byId.get(id);
            try {
              let chosenTeam = this.settings.nick || 'Team';
              if (tItem && tItem.playersPerTeam === 2) {
                const openTeams = tItem.teams.filter((tm) => tm.members.length < 2);
                if (openTeams.length > 0) {
                  const pick = await this.chooseFromList(
                    `Join a 2v2 Team in "${tItem.name}"`,
                    openTeams.map((tm) => ({
                      key: tm.name,
                      label: `Partner with ${tm.name} (${tm.members.map((m) => m.nick).join(', ')}) — 1/2`,
                    })),
                    `Create New Team "${chosenTeam}"`
                  );
                  if (!pick) return;
                  if (pick !== 'browse') chosenTeam = pick.key;
                }
              }
              await this.tournaments.join(id, chosenTeam);
              setMsg(`Joined tournament (Team: ${chosenTeam})!`, 'var(--phos)');
              void refresh();
            } catch (e: any) {
              setMsg(String(e?.message || e), 'var(--hot)');
            }
          });
        });
        listEl.querySelectorAll<HTMLButtonElement>('[data-tleave]').forEach((b) => {
          b.addEventListener('click', async () => {
            const id = b.dataset.tleave!;
            try {
              await this.tournaments.leave(id);
              setMsg('Left tournament.', 'var(--phos)');
              void refresh();
            } catch (e: any) {
              setMsg(String(e?.message || e), 'var(--hot)');
            }
          });
        });
        listEl.querySelectorAll<HTMLButtonElement>('[data-tstart]').forEach((b) => {
          b.addEventListener('click', async () => {
            const id = b.dataset.tstart!;
            try {
              await this.tournaments.start(id);
              setMsg('Bracket started! Click Host Match to launch your game room.', 'var(--phos)');
              void refresh();
            } catch (e: any) {
              setMsg(String(e?.message || e), 'var(--hot)');
            }
          });
        });
        listEl.querySelectorAll<HTMLButtonElement>('[data-tdel]').forEach((b) => {
          b.addEventListener('click', async () => {
            const id = b.dataset.tdel!;
            try {
              await this.tournaments.delete(id);
              setMsg('Tournament deleted.', 'var(--phos)');
              void refresh();
            } catch (e: any) {
              setMsg(String(e?.message || e), 'var(--hot)');
            }
          });
        });
        listEl.querySelectorAll<HTMLButtonElement>('[data-twall]').forEach((b) => {
          b.addEventListener('click', () => {
            const tItem = byId.get(b.dataset.twall!);
            if (tItem) openSpectatorWallOverlay(tItem);
          });
        });
        listEl.querySelectorAll<HTMLButtonElement>('[data-trace]').forEach((b) => {
          b.addEventListener('click', async () => {
            const tid = b.dataset.trace!;
            const mid = b.dataset.tmatch!;
            const tItem = byId.get(tid);
            const mItem = tItem?.matches.find((x) => x.matchId === mid);
            if (!tItem || !mItem) return;
            const myTeam = tItem.teams.find((tm) => tm.members.some((mem) => mem.userId === myId));
            const oppTeam = tItem.teams.find((tm) => tm.id === (myTeam?.id === mItem.teamAId ? mItem.teamBId : mItem.teamAId));
            modal?.classList.add('hidden');
            const con = String(tItem.consoleType || '').toLowerCase();
            const allMetas = await romCache.listMeta();
            const conMetas = allMetas.filter((m) => !con || m.consoleType === con);
            const srvMatching = this.customServerGames.filter((g) => !con || String(g.consoleType || '').toLowerCase() === con);
            const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '');
            const want = norm(tItem.game || '');
            const fuzzy = (title: string) => norm(title) === want || (want.length > 2 && (norm(title).includes(want) || want.includes(norm(title))));
            let meta = conMetas.find((m) => fuzzy(m.displayTitle || m.name.replace(/\.[^.]+$/, '')));
            let srv = !meta ? srvMatching.find((g) => fuzzy(g.title)) : undefined;
            if (!meta && !srv) {
              const opts = [
                ...conMetas.map((m) => ({ key: `cache:${m.hash}`, label: `${m.displayTitle || m.name.replace(/\.[^.]+$/, '')} (${String(m.consoleType).toUpperCase()})` })),
                ...srvMatching.map((g) => ({ key: `srv:${g.id}`, label: `[Library] ${g.title} (${String(g.consoleType || '').toUpperCase()})` })),
              ];
              const choice = await this.chooseFromList(`Select "${tItem.game}" for Score Race`, opts, 'Browse ROM...', () => $<HTMLInputElement>('rom-file-input').click());
              if (!choice) return;
              if (choice !== 'browse' && choice.key.startsWith('cache:')) meta = conMetas.find((x) => x.hash === choice.key.slice(6));
              if (choice !== 'browse' && choice.key.startsWith('srv:')) srv = srvMatching.find((x) => x.id === choice.key.slice(4));
            }
            if (meta) {
              const rom = await romCache.get(meta.hash);
              if (rom) await this.selectAndSyncRom(rom);
            } else if (srv) {
              await this.launchCustomServerGame(srv);
            }
            const endsAt = mItem.endsAt && mItem.endsAt > 0
              ? mItem.endsAt
              : (tItem.raceDurationSec && tItem.raceDurationSec > 0 ? Date.now() + tItem.raceDurationSec * 1000 : 0);
            this.activeScoreRace = {
              tid,
              matchId: mid,
              game: tItem.game,
              endsAt,
              myTeamName: myTeam?.name || this.settings.nick || 'YOU',
              oppTeamName: oppTeam?.name || 'OPP',
              lastSentAt: 0,
              bestScore: 0,
            };
            const bar = document.getElementById('score-race-bar');
            const p1 = document.getElementById('srace-p1');
            const p2 = document.getElementById('srace-p2');
            if (p1) p1.textContent = `${this.activeScoreRace.myTeamName}: 0 pts`;
            if (p2) p2.textContent = `${this.activeScoreRace.oppTeamName}: 0 pts`;
            bar?.classList.remove('hidden');
            this.setStatus(`Score Race started for "${tItem.game}"! Live scores sync automatically.`, 'ok');
          });
        });
        listEl.querySelectorAll<HTMLButtonElement>('[data-thost]').forEach((b) => {
          b.addEventListener('click', async () => {
            const tid = b.dataset.thost!;
            const mid = b.dataset.tmatch!;
            const tItem = byId.get(tid);
            if (!tItem) return;
            try {
              modal?.classList.add('hidden');
              const ok = await this.hostTournamentMatch(tItem, tid, mid, setMsg);
              const inModal = Boolean(modal && document.getElementById('tournaments-card')?.parentElement === modal);
              if (!ok) {
                if (inModal) modal?.classList.remove('hidden');
                else if (this.activeView !== 'tournaments') this.setView('tournaments');
                setMsg('Match room not started. Pick the game and try Host Match again.', '#fbbf24');
              } else {
                void refresh();
              }
            } catch (e: any) {
              const inModal = Boolean(modal && document.getElementById('tournaments-card')?.parentElement === modal);
              if (inModal) modal?.classList.remove('hidden');
              else if (this.activeView !== 'tournaments') this.setView('tournaments');
              setMsg(String(e?.message || e), 'var(--hot)');
            }
          });
        });
        listEl.querySelectorAll<HTMLButtonElement>('[data-trehost]').forEach((b) => {
          b.addEventListener('click', async () => {
            const tid = b.dataset.trehost!;
            const mid = b.dataset.tmatch!;
            const tItem = byId.get(tid);
            if (!tItem) return;
            try {
              await this.tournaments.clearMatchRoom(tid, mid);
              modal?.classList.add('hidden');
              const ok = await this.hostTournamentMatch(tItem, tid, mid, setMsg);
              if (!ok) {
                const inModal = Boolean(modal && document.getElementById('tournaments-card')?.parentElement === modal);
                if (inModal) modal?.classList.remove('hidden');
                else if (this.activeView !== 'tournaments') this.setView('tournaments');
                setMsg('Room cleared. Pick the game and click Host Match.', '#fbbf24');
              }
              void refresh();
            } catch (e: any) {
              setMsg(String(e?.message || e), 'var(--hot)');
            }
          });
        });
        listEl.querySelectorAll<HTMLButtonElement>('[data-twin]').forEach((b) => {
          b.addEventListener('click', async () => {
            const tid = b.dataset.twin!;
            const mid = b.dataset.tmatch!;
            const winnerTeamId = b.dataset.tteam!;
            try {
              await this.tournaments.reportResult(tid, mid, winnerTeamId);
              setMsg('Match result recorded & bracket advanced!', 'var(--phos)');
              void refresh();
            } catch (e: any) {
              setMsg(String(e?.message || e), 'var(--hot)');
            }
          });
        });
        listEl.querySelectorAll<HTMLButtonElement>('[data-tplay]').forEach((b) => {
          b.addEventListener('click', () => {
            const code = b.dataset.tplay!;
            modal?.classList.add('hidden');
            this.setView('play');
            this.setPanelMode('guest');
            const inp = document.getElementById('txt-guest-offer-input') as HTMLInputElement | null;
            if (inp) inp.value = code;
            void this.joinWithCode();
          });
        });
        listEl.querySelectorAll<HTMLButtonElement>('[data-twatch]').forEach((b) => {
          b.addEventListener('click', () => {
            const code = b.dataset.twatch!;
            modal?.classList.add('hidden');
            void this.startSpectating(code, '');
          });
        });
      } catch (e: any) {
        if (!silent) {
          listEl.innerHTML = `<div class="hint" style="color:var(--hot);">Failed to load tournaments: ${String(e?.message || e)}</div>`;
        }
      }
    };

    const open = () => {
      const tCard = document.getElementById('tournaments-card');
      const tHost = document.getElementById('view-tournaments');
      if (tCard && tHost && !document.body.classList.contains('bp-active')) {
        if (tCard.parentElement !== tHost) tHost.appendChild(tCard);
        modal?.classList.add('hidden');
        this.setView('tournaments');
      } else {
        if (tCard && modal && tCard.parentElement !== modal) modal.appendChild(tCard);
        modal?.classList.remove('hidden');
      }
      void populateGameSuggestions();
      void refresh();
      if (autoRefreshTimer !== null) clearInterval(autoRefreshTimer);
      autoRefreshTimer = window.setInterval(() => {
        if (this.activeView !== 'tournaments' && modal?.classList.contains('hidden')) {
          if (autoRefreshTimer !== null) { clearInterval(autoRefreshTimer); autoRefreshTimer = null; }
          return;
        }
        void refresh(true);
      }, 5000);
    };
    this.openTournamentsPageFn = open;
    const close = () => {
      modal?.classList.add('hidden');
      if (autoRefreshTimer !== null) {
        clearInterval(autoRefreshTimer);
        autoRefreshTimer = null;
      }
      if (this.activeView === 'tournaments') this.setView('hub');
    };

    if (!this.leaderboardsView) {
      this.leaderboardsView = new LeaderboardsViewController({
        getServerUrl: () => this.resolveEffectiveServerUrl() || 'https://mrtcade.online',
        getLang: () => this.settings.lang,
        getAuthToken: () => this.account.getToken(),
        getLastReplay: () => this.lastReplayFile,
        getBestScoreForGame: (gameName) => {
          const low = gameName.toLowerCase();
          const hit = this.getLocalHighScores().find((x) => x.game.toLowerCase().includes(low));
          return hit ? hit.score : 0;
        },
        onStartReplay: (file) => {
          if (!this.engine || this.connected) {
            this.setStatus('Load the matching game in solo mode first to watch this replay.', 'warn');
            return;
          }
          this.replayPlayer.load(file);
          this.engine.setReplayPlayback(this.replayPlayer, () => {
            this.setStatus('Replay finished.', 'ok');
          });
          this.setStatus(`Playing .mrtr replay: ${file.romName}`, 'ok');
          this.setView('play');
        },
        onStartGhost: (file) => {
          this.ghostComparator.load(file);
          this.setStatus(`Ghost splits armed for ${file.romName} (${file.score.toLocaleString()} pts).`, 'ok');
        },
        onStatus: (m, l) => this.setStatus(m, l),
      });
      this.leaderboardsView.bind();
    }
    const tabActive = document.getElementById('btn-tourn-tab-active');
    const tabCreate = document.getElementById('btn-tourn-tab-create');
    const tabLb = document.getElementById('btn-tourn-tab-leaderboards');
    const tabWeekly = document.getElementById('btn-tourn-tab-weekly');
    const paneActive = document.getElementById('tourn-pane-active');
    const paneCreate = document.getElementById('tourn-pane-create');
    const paneLb = document.getElementById('tourn-pane-leaderboards');
    const paneWeekly = document.getElementById('tourn-pane-weekly');
    const setTournTab = (tab: 'active' | 'create' | 'leaderboards' | 'weekly') => {
      tabActive?.classList.toggle('active', tab === 'active');
      tabCreate?.classList.toggle('active', tab === 'create');
      tabLb?.classList.toggle('active', tab === 'leaderboards');
      tabWeekly?.classList.toggle('active', tab === 'weekly');
      paneActive?.classList.toggle('hidden', tab !== 'active');
      paneCreate?.classList.toggle('hidden', tab !== 'create');
      paneLb?.classList.toggle('hidden', tab !== 'leaderboards');
      paneWeekly?.classList.toggle('hidden', tab !== 'weekly');
      if (tab === 'leaderboards') void this.leaderboardsView?.refreshLeaderboards();
      if (tab === 'weekly') void this.leaderboardsView?.refreshWeekly();
    };
    tabActive?.addEventListener('click', () => setTournTab('active'));
    tabCreate?.addEventListener('click', () => setTournTab('create'));
    tabLb?.addEventListener('click', () => setTournTab('leaderboards'));
    tabWeekly?.addEventListener('click', () => setTournTab('weekly'));

    const modeInput = document.getElementById('tourn-match-mode') as HTMLInputElement | null;
    const durSel = document.getElementById('tourn-race-duration') as HTMLSelectElement | null;
    const teamSizeSel = document.getElementById('tourn-team-size') as HTMLSelectElement | null;
    document.querySelectorAll<HTMLButtonElement>('#tourn-mode-cards [data-tmode]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const mode = btn.dataset.tmode || 'score-race-1v1';
        if (modeInput) modeInput.value = mode;
        document.querySelectorAll('#tourn-mode-cards [data-tmode]').forEach((x) => x.classList.toggle('active', x === btn));
        if (durSel) durSel.style.display = mode === 'score-race-1v1' ? '' : 'none';
        if (teamSizeSel) teamSizeSel.value = mode === 'coop-2v2' ? '2' : '1';
      });
    });

    document.getElementById('btn-tournaments-top')?.addEventListener('click', open);
    document.getElementById('btn-hub-tournaments')?.addEventListener('click', open);
    document.getElementById('btn-tourn-close')?.addEventListener('click', close);
    document.getElementById('tourn-backdrop')?.addEventListener('click', close);
    document.getElementById('btn-tourn-refresh')?.addEventListener('click', () => void refresh());
    document.getElementById('btn-tourn-create')?.addEventListener('click', async () => {
      const name = ($<HTMLInputElement>('tourn-name')?.value || '').trim();
      const game = ($<HTMLInputElement>('tourn-game')?.value || '').trim() || this.currentRom?.name || 'Retro Cup';
      const consoleType = ($<HTMLSelectElement>('tourn-console')?.value || 'nes');
      const format = (($<HTMLSelectElement>('tourn-format')?.value || 'single-elim') as 'single-elim' | 'round-robin');
      const maxTeams = Number($<HTMLSelectElement>('tourn-max-teams')?.value || 8);
      const matchMode = ((modeInput?.value || 'score-race-1v1') as 'score-race-1v1' | 'normal-1v1' | 'coop-2v2');
      const playersPerTeam = (matchMode === 'coop-2v2' ? 2 : 1) as 1 | 2;
      const raceDurationSec = matchMode === 'score-race-1v1' ? Number(durSel?.value ?? 300) : 0;
      if (!name) {
        setMsg('Enter a tournament name.', '#fbbf24');
        return;
      }
      this.tournaments.setBaseUrl(this.resolveEffectiveServerUrl() || 'https://mrtcade.online');
      try {
        await this.tournaments.create({ name, game, consoleType, format, maxTeams, playersPerTeam, matchMode, raceDurationSec });
        setMsg(`Created "${name}" (${matchMode === 'score-race-1v1' ? 'Score Race 1v1' : matchMode === 'coop-2v2' ? '2v2 Co-op' : 'Normal 1v1'})!`, 'var(--phos)');
        $<HTMLInputElement>('tourn-name').value = '';
        setTournTab('active');
        void refresh();
      } catch (e: any) {
        setMsg(String(e?.message || e), 'var(--hot)');
      }
    });
  }

  private renderRaModal(g: RaGameProgress | null): void {
    const body = document.getElementById('ra-modal-body');
    if (!body) return;
    if (!g) {
      body.innerHTML = `<p class="hint">No RetroAchievements data loaded for this game yet. Configure your RetroAchievements username &amp; Web API Key in Settings → Station, then load a supported ROM (NES, SNES, GBA, Mega Drive, PS1).</p>`;
      return;
    }
    const pct = g.numAchievements > 0 ? Math.round((g.numAwardedToUser / g.numAchievements) * 100) : 0;
    const rows = g.achievements
      .map(
        (a) => `
        <div style="display:flex;align-items:center;gap:10px;padding:8px;border:1px solid var(--line);border-radius:8px;opacity:${a.unlocked ? '1' : '0.62'};">
          <img src="${a.badgeUrl}" alt="" style="width:42px;height:42px;border-radius:6px;flex-shrink:0;" />
          <div style="min-width:0;flex:1;">
            <div style="font-weight:700;font-size:13px;">${a.title} <span class="hint">(${a.points} pts)</span></div>
            <div class="hint" style="font-size:12px;">${a.description}</div>
          </div>
          <span style="font-size:11px;font-weight:700;color:${a.unlocked ? 'var(--phos)' : 'var(--mute)'};">${a.unlockedHardcore ? 'HARDCORE' : a.unlocked ? 'UNLOCKED' : 'LOCKED'}</span>
        </div>`
      )
      .join('');
    body.innerHTML = `
      <div style="display:flex;align-items:center;gap:12px;padding-bottom:10px;border-bottom:1px solid var(--line);">
        ${g.imageIcon ? `<img src="${g.imageIcon}" alt="" style="width:48px;height:48px;border-radius:8px;" />` : ''}
        <div style="flex:1;">
          <strong style="font-size:15px;">${g.title}</strong>
          <div class="hint">${g.consoleName} · ${g.numAwardedToUser}/${g.numAchievements} (${pct}%) · ${g.earnedPoints}/${g.totalPoints} pts</div>
          <div style="height:6px;background:var(--line);border-radius:99px;margin-top:6px;overflow:hidden;">
            <div style="height:100%;width:${pct}%;background:var(--signal);"></div>
          </div>
        </div>
      </div>
      <div style="display:flex;flex-direction:column;gap:6px;">${rows}</div>
    `;
  }

  private bindRetroAchievementsUi(): void {
    const userEl = document.getElementById('ra-username') as HTMLInputElement | null;
    const keyEl = document.getElementById('ra-apikey') as HTMLInputElement | null;
    const enEl = document.getElementById('ra-enabled') as HTMLInputElement | null;
    const hcEl = document.getElementById('ra-hardcore') as HTMLInputElement | null;
    const msgEl = document.getElementById('ra-status-msg');
    if (userEl) userEl.value = this.settings.raUsername || '';
    if (keyEl) keyEl.value = this.settings.raApiKey || '';
    if (enEl) enEl.checked = Boolean(this.settings.raEnabled);
    if (hcEl) hcEl.checked = Boolean(this.settings.raHardcore);

    const setMsg = (t: string, color = 'var(--mute)') => {
      if (!msgEl) return;
      msgEl.textContent = t;
      msgEl.style.color = color;
    };

    document.getElementById('btn-ra-verify')?.addEventListener('click', async () => {
      const u = (userEl?.value || '').trim();
      const k = (keyEl?.value || '').trim();
      this.settings.raUsername = u;
      this.settings.raApiKey = k;
      this.settings.raEnabled = Boolean(enEl?.checked ?? true);
      this.settings.raHardcore = Boolean(hcEl?.checked ?? false);
      saveSettings(this.settings);
      if (!u || !k) {
        setMsg('Enter both RetroAchievements Username and Web API Key.', '#fbbf24');
        return;
      }
      setMsg('Verifying with RetroAchievements…', 'var(--signal)');
      this.raClient.setBaseUrl(this.resolveEffectiveServerUrl() || 'https://mrtcade.online');
      const res = await this.raClient.verifyCredentials(u, k);
      if (res.ok) {
        this.settings.raEnabled = true;
        if (enEl) enEl.checked = true;
        saveSettings(this.settings);
        setMsg(`Connected as ${res.user} (${res.totalPoints ?? 0} points)!`, 'var(--phos)');
      } else {
        setMsg(res.error || 'Verification failed.', 'var(--hot)');
      }
    });

    const raModal = document.getElementById('ra-modal');
    document.getElementById('btn-ra-toggle')?.addEventListener('click', () => {
      this.renderRaModal(this.raClient.currentGame);
      raModal?.classList.remove('hidden');
    });
    document.getElementById('btn-ra-close')?.addEventListener('click', () => raModal?.classList.add('hidden'));
    document.getElementById('ra-backdrop')?.addEventListener('click', () => raModal?.classList.add('hidden'));
  }

  private toggleSpeedrunHud(force?: boolean): void {
    const next = typeof force === 'boolean' ? force : !this.settings.speedrunTimer;
    this.settings.speedrunTimer = next;
    saveSettings(this.settings);
    const cb = document.getElementById('s-speedrun-timer') as HTMLInputElement | null;
    if (cb) cb.checked = next;
    if (next) {
      if (!this.speedrun.getSnapshot().running) {
        this.speedrun.start();
      }
      if (this.activeView === 'play') {
        this.startSpeedrunHudLoop();
        this.renderSpeedrunHud();
      }
    } else {
      document.getElementById('speedrun-hud')?.classList.add('hidden');
      if (this.speedrunHudTimer !== null) {
        clearInterval(this.speedrunHudTimer);
        this.speedrunHudTimer = null;
      }
    }
    document.getElementById('btn-speedrun-toggle')?.classList.toggle('active', next);
    document.getElementById('bp-ov-speedrun')?.classList.toggle('active', next);
  }

  private startLiveScoreWatcher(): void {
    if (this.liveScoreTimer !== null) clearInterval(this.liveScoreTimer);
    this.liveScoreBootAt = Date.now();
    this.lastRamSnapAt = 0;
    this.input.resetGameplayInputTracking();
    purgeLegacyScoreAddrStorage();
    const scorePill = document.getElementById('stage-score-pill');
    const scoreVal = document.getElementById('stage-score-val');
    if (scorePill) scorePill.classList.add('hidden');
    if (scoreVal) scoreVal.textContent = '0';
    let polling = false;
    let gameplayCalibReset = false;
    this.liveScoreTimer = window.setInterval(async () => {
      if (polling) return;
      if (this.activeView !== 'play' || !this.core || !this.currentRom) return;
      const bootWaitMs = this.currentRom.consoleType === 'ps1' ? 4000 : 2500;
      if (Date.now() - this.liveScoreBootAt < bootWaitMs) return;
      polling = true;
      try {
        if (!gameplayCalibReset && this.input.hasGameplayStarted()) {
          gameplayCalibReset = true;
          if (this.core instanceof LibretroWasmCore && !this.core.hasLiveRam()) {
            this.core.resetRamCalibrationRetries();
            this.lastRamSnapAt = 0;
          }
        }
        // Skip periodic snapshots once heap-pointer calibration has live RAM or retries exhausted.
        // Uses zero-hitch BIOS sig scan (PS1) / READ_CORE_MEMORY first; savestate fallback only when solo.
        if (this.core instanceof LibretroWasmCore && this.core.canRetryRamCalibration()) {
          const snapEveryMs = this.currentRom.consoleType === 'ps1' ? 6000 : 4000;
          const nowMs = Date.now();
          if (this.lastRamSnapAt === 0 || nowMs - this.lastRamSnapAt >= snapEveryMs) {
            this.lastRamSnapAt = nowMs;
            await this.core.refreshRamSnapshot(!this.connected);
          }
        }
        const liveScore = readLiveGameScore(
          this.core,
          this.currentRom.name,
          this.currentRom.consoleType,
          this.currentRom.hash,
          {
            hasGameplayStarted: this.input.hasGameplayStarted(),
            hasRecentInput: this.input.hasRecentGameplayInput(4500),
          }
        );
        if (liveScore && liveScore > 0) {
          if (scorePill && scoreVal) {
            scorePill.classList.remove('hidden');
            scoreVal.textContent = liveScore.toLocaleString();
          }
          this.recordLocalHighScore(this.currentRom.name.replace(/\.[^.]+$/, ''), this.currentRom.consoleType, liveScore);
          const curF = this.engine?.getCurrentFrame() ?? 0;
          if (this.replayRecorder.isRecording()) this.replayRecorder.recordCheckpoint(curF, liveScore);
          const ghostPill = document.getElementById('stage-ghost-pill');
          if (ghostPill && this.ghostComparator.isActive()) {
            const cmp = this.ghostComparator.compareAtFrame(curF, liveScore);
            if (cmp) {
              ghostPill.classList.remove('hidden');
              ghostPill.classList.toggle('behind', !cmp.ahead);
              ghostPill.textContent = `GHOST ${cmp.delta >= 0 ? '+' : ''}${cmp.delta.toLocaleString()}`;
            }
          }
          if (this.activeScoreRace) {
            this.activeScoreRace.bestScore = Math.max(this.activeScoreRace.bestScore, liveScore);
            const now = Date.now();
            const p1El = document.getElementById('srace-p1');
            if (p1El) p1El.textContent = `${this.activeScoreRace.myTeamName}: ${this.activeScoreRace.bestScore.toLocaleString()} pts`;
            if (now - this.activeScoreRace.lastSentAt > 2000) {
              this.activeScoreRace.lastSentAt = now;
              const sr = this.activeScoreRace;
              void this.tournaments.reportMatchScore(sr.tid, sr.matchId, sr.bestScore, false).then((updated) => {
                const mm = updated.matches.find((x) => x.matchId === sr.matchId);
                if (!mm) return;
                const oppScore = Math.max(
                  sr.myTeamName === (updated.teams.find((x) => x.id === mm.teamAId)?.name || '')
                    ? (mm.scoreB || 0)
                    : (mm.scoreA || 0)
                );
                const p2El = document.getElementById('srace-p2');
                if (p2El) p2El.textContent = `${sr.oppTeamName}: ${oppScore.toLocaleString()} pts`;
                if (mm.endsAt && mm.endsAt > 0) sr.endsAt = mm.endsAt;
                if (mm.status === 'done') {
                  this.setStatus('Score Race finished! Bracket updated.', 'ok');
                  document.getElementById('score-race-bar')?.classList.add('hidden');
                  this.activeScoreRace = null;
                }
              }).catch(() => { });
            }
          }
        } else {
          if (scorePill) scorePill.classList.add('hidden');
        }
        if (this.activeScoreRace) {
          const timerEl = document.getElementById('srace-timer');
          if (timerEl) {
            if (this.activeScoreRace.endsAt > 0) {
              const rem = Math.max(0, Math.floor((this.activeScoreRace.endsAt - Date.now()) / 1000));
              const mm = String(Math.floor(rem / 60)).padStart(2, '0');
              const ss = String(rem % 60).padStart(2, '0');
              timerEl.textContent = `${mm}:${ss}`;
            } else {
              timerEl.textContent = 'LIVE RACE';
            }
          }
        }
        if (this.currentRom.consoleType === 'nes' && typeof this.core.readRamByte === 'function') {
          const lowName = this.currentRom.name.toLowerCase();
          if (lowName.includes('contra')) {
            const stg = this.core.readRamByte(0x0030);
            const demo = this.core.readRamByte(0x001c);
            if (demo === 0 && stg !== null) {
              if (stg >= 1) this.reportAchievementEvent('sk_contra_s2');
              if (stg >= 2) this.reportAchievementEvent('sk_contra_s3');
              if (stg >= 4) this.reportAchievementEvent('sk_contra_s5');
              if (stg >= 7) this.reportAchievementEvent('sk_contra_s8');
            }
          } else if (lowName.includes('super mario') || lowName.includes('smb')) {
            const w = this.core.readRamByte(0x075f);
            if (w !== null && w < 8) {
              if (w >= 1) this.reportAchievementEvent('sk_mario_w2');
              if (w >= 3) this.reportAchievementEvent('sk_mario_w4');
              if (w >= 7) this.reportAchievementEvent('sk_mario_w8');
            }
          }
        }
      } finally {
        polling = false;
      }
    }, 1000);
  }

  private bindSpeedrunHud(): void {
    const hud = document.getElementById('speedrun-hud');
    if (hud) {
      // Restore saved drag position
      try {
        const saved = localStorage.getItem('mrtcade.speedrunPos.v1');
        if (saved) {
          const pos = JSON.parse(saved);
          if (typeof pos?.left === 'number' && typeof pos?.top === 'number') {
            hud.style.left = `${Math.max(8, Math.min(window.innerWidth - 120, pos.left))}px`;
            hud.style.top = `${Math.max(8, Math.min(window.innerHeight - 60, pos.top))}px`;
            hud.style.right = 'auto';
          }
        }
      } catch { }

      let dragging = false;
      let startX = 0;
      let startY = 0;
      let origLeft = 0;
      let origTop = 0;

      hud.addEventListener('pointerdown', (e) => {
        if ((e.target as HTMLElement | null)?.closest('button')) return;
        dragging = true;
        hud.classList.add('dragging');
        const r = hud.getBoundingClientRect();
        origLeft = r.left;
        origTop = r.top;
        startX = e.clientX;
        startY = e.clientY;
        hud.style.left = `${origLeft}px`;
        hud.style.top = `${origTop}px`;
        hud.style.right = 'auto';
        try { hud.setPointerCapture(e.pointerId); } catch { }
      });

      hud.addEventListener('pointermove', (e) => {
        if (!dragging) return;
        const maxL = Math.max(8, window.innerWidth - hud.offsetWidth - 8);
        const maxT = Math.max(8, window.innerHeight - hud.offsetHeight - 8);
        const nl = Math.max(8, Math.min(maxL, origLeft + (e.clientX - startX)));
        const nt = Math.max(8, Math.min(maxT, origTop + (e.clientY - startY)));
        hud.style.left = `${nl}px`;
        hud.style.top = `${nt}px`;
      });

      const endDrag = (e: PointerEvent) => {
        if (!dragging) return;
        dragging = false;
        hud.classList.remove('dragging');
        try { hud.releasePointerCapture(e.pointerId); } catch { }
        const r = hud.getBoundingClientRect();
        try { localStorage.setItem('mrtcade.speedrunPos.v1', JSON.stringify({ left: Math.round(r.left), top: Math.round(r.top) })); } catch { }
      };
      hud.addEventListener('pointerup', endDrag);
      hud.addEventListener('pointercancel', endDrag);
    }

    document.getElementById('btn-speedrun-toggle')?.addEventListener('click', () => this.toggleSpeedrunHud());
    document.getElementById('bp-ov-speedrun')?.addEventListener('click', () => {
      this.toggleSpeedrunHud();
      document.getElementById('bp-ingame-overlay')?.classList.add('hidden');
    });
    document.getElementById('sr-btn-start-stop')?.addEventListener('click', () => {
      this.speedrun.toggleStartPause();
      this.renderSpeedrunHud();
    });
    document.getElementById('sr-btn-split')?.addEventListener('click', () => {
      this.speedrun.triggerSplit();
      this.renderSpeedrunHud();
    });
    document.getElementById('sr-btn-reset')?.addEventListener('click', () => {
      this.speedrun.reset();
      this.renderSpeedrunHud();
    });
    document.getElementById('sr-btn-hide')?.addEventListener('click', () => {
      this.toggleSpeedrunHud(false);
    });
    window.addEventListener('keydown', (e) => {
      if (this.activeView !== 'play' || !this.currentRom) return;
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (e.code === 'F8') {
        e.preventDefault();
        if (!this.settings.speedrunTimer) {
          this.toggleSpeedrunHud(true);
        }
        if (e.shiftKey) this.speedrun.reset();
        else this.speedrun.triggerSplit();
        this.renderSpeedrunHud();
      }
    });
  }

  private startSpeedrunHudLoop(): void {
    document.getElementById('speedrun-hud')?.classList.remove('hidden');
    if (this.speedrunHudTimer !== null) clearInterval(this.speedrunHudTimer);
    this.speedrunHudTimer = window.setInterval(() => {
      if (!this.settings.speedrunTimer || this.activeView !== 'play' || !this.core) return;
      this.speedrun.checkRamSplits(this.core);
      this.renderSpeedrunHud();
    }, 50);
  }

  private getHighScoresClearedAt(): number {
    try {
      return Number(localStorage.getItem('mrtcade.highscoresClearedAt.v1') || 0) || 0;
    } catch {
      return 0;
    }
  }

  private setHighScoresClearedAt(ts: number): void {
    try {
      if (ts > 0) localStorage.setItem('mrtcade.highscoresClearedAt.v1', String(Math.floor(ts)));
      else localStorage.removeItem('mrtcade.highscoresClearedAt.v1');
    } catch { }
  }

  private mergeHighScoreLists(a: HighScoreEntry[], b: HighScoreEntry[], clearedAt = 0): HighScoreEntry[] {
    const map = new Map<string, HighScoreEntry>();
    for (const raw of [...(Array.isArray(a) ? a : []), ...(Array.isArray(b) ? b : [])]) {
      if (!raw || typeof raw !== 'object') continue;
      const game = String(raw.game || '').trim().slice(0, 64);
      const consoleType = String(raw.consoleType || 'nes').trim().toLowerCase().slice(0, 16);
      const score = Math.floor(Number(raw.score) || 0);
      const updatedAt = Math.floor(Number(raw.updatedAt) || 0);
      if (!game || score <= 0) continue;
      if (game.toLowerCase().includes('contra') && score >= 5_000_000) continue;
      if (game.toLowerCase().includes('metal slug') && score % 100 !== 0) continue;
      if (clearedAt > 0 && updatedAt < clearedAt) continue;
      const key = `${consoleType}:${game.toLowerCase()}`;
      const prev = map.get(key);
      if (!prev || score > prev.score || (score === prev.score && updatedAt > prev.updatedAt)) {
        map.set(key, { game, consoleType, score, updatedAt });
      }
    }
    return Array.from(map.values()).sort((x, y) => y.score - x.score).slice(0, 30);
  }

  private saveLocalHighScores(rows: HighScoreEntry[]): void {
    try {
      localStorage.setItem('mrtcade.highscores.v1', JSON.stringify(rows));
    } catch { }
  }

  private highScoresEqual(a: HighScoreEntry[], b: HighScoreEntry[]): boolean {
    if (a.length !== b.length) return false;
    for (let i = 0; i < a.length; i++) {
      if (
        a[i].game.toLowerCase() !== b[i].game.toLowerCase() ||
        a[i].consoleType !== b[i].consoleType ||
        a[i].score !== b[i].score
      ) {
        return false;
      }
    }
    return true;
  }

  private async loadDiskHighScores(): Promise<{ updatedAt: number; clearedAt: number; items: HighScoreEntry[] } | null> {
    try {
      const tauriInv = (window as any).__TAURI_INTERNALS__?.invoke;
      if (typeof tauriInv === 'function') {
        const rawStr = await tauriInv('load_highscores');
        if (typeof rawStr === 'string' && rawStr.trim().length >= 2) {
          const parsed = JSON.parse(rawStr);
          if (parsed && typeof parsed === 'object') {
            return {
              updatedAt: Number(parsed.updatedAt) || 0,
              clearedAt: Number(parsed.clearedAt) || 0,
              items: Array.isArray(parsed.items) ? parsed.items : [],
            };
          }
        }
        return { updatedAt: 0, clearedAt: 0, items: [] };
      }
    } catch {
      return null;
    }
    try {
      const params = new URLSearchParams(window.location.search);
      if (params.get('mode') !== 'exe' && params.get('mode') !== 'web') return null;
      const res = await fetch('/api/highscores', { cache: 'no-store' });
      if (!res.ok) return null;
      const parsed = await res.json();
      if (parsed && typeof parsed === 'object') {
        return {
          updatedAt: Number(parsed.updatedAt) || 0,
          clearedAt: Number(parsed.clearedAt) || 0,
          items: Array.isArray(parsed.items) ? parsed.items : [],
        };
      }
      return { updatedAt: 0, clearedAt: 0, items: [] };
    } catch {
      return null;
    }
  }

  private saveDiskHighScores(items: HighScoreEntry[], clearedAt?: number): void {
    const payload = JSON.stringify({
      updatedAt: Date.now(),
      clearedAt: clearedAt ?? this.getHighScoresClearedAt(),
      items,
    });
    try {
      const tauriInv = (window as any).__TAURI_INTERNALS__?.invoke;
      if (typeof tauriInv === 'function') {
        void tauriInv('save_highscores', { json: payload }).catch(() => { });
        return;
      }
    } catch { }
    try {
      const params = new URLSearchParams(window.location.search);
      if (params.get('mode') === 'exe' || params.get('mode') === 'web') {
        void fetch('/api/highscores', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: payload,
          keepalive: true,
        }).catch(() => { });
      }
    } catch { }
  }

  private async syncHighScoresWithDisk(): Promise<void> {
    const disk = await this.loadDiskHighScores();
    if (!disk) return;
    const localClearedAt = this.getHighScoresClearedAt();
    const maxClearedAt = Math.max(localClearedAt, disk.clearedAt || 0);
    if (maxClearedAt > localClearedAt) this.setHighScoresClearedAt(maxClearedAt);
    const local = this.getLocalHighScores();
    const merged = this.mergeHighScoreLists(local, disk.items, maxClearedAt);
    const localChanged = !this.highScoresEqual(local, merged);
    const diskChanged = !this.highScoresEqual(disk.items, merged) || maxClearedAt !== (disk.clearedAt || 0);
    if (localChanged) this.saveLocalHighScores(merged);
    if (diskChanged) this.saveDiskHighScores(merged, maxClearedAt);
    if (localChanged) {
      this.renderHubGrid();
      if (this.bigPicture?.isActive()) this.bigPicture.renderCurrentTab();
    }
  }

  private syncHighScoresWithAccount(serverRows?: HighScoreEntry[]): void {
    const server = Array.isArray(serverRows) ? serverRows : [];
    const local = this.getLocalHighScores();
    const clearedAt = this.getHighScoresClearedAt();
    const newestServerAt = server.reduce((m, r) => Math.max(m, Number(r?.updatedAt) || 0), 0);
    const effectiveClearedAt = clearedAt > 0 && clearedAt >= newestServerAt ? clearedAt : 0;
    const merged = this.mergeHighScoreLists(local, server, effectiveClearedAt);
    const localChanged = !this.highScoresEqual(local, merged);
    if (localChanged) {
      this.saveLocalHighScores(merged);
      this.saveDiskHighScores(merged);
    }
    const serverMap = new Map<string, number>();
    for (const s of server) {
      if (!s?.game) continue;
      serverMap.set(`${String(s.consoleType || 'nes').toLowerCase()}:${s.game.trim().toLowerCase()}`, Number(s.score) || 0);
    }
    const needsPush = merged.some((m) => {
      const k = `${m.consoleType.toLowerCase()}:${m.game.trim().toLowerCase()}`;
      return m.score > (serverMap.get(k) || 0);
    });
    if (needsPush && this.account.getToken()) {
      void this.flushHighScoresToServer(merged);
    }
    if (localChanged) {
      this.renderHubGrid();
      if (this.bigPicture?.isActive()) this.bigPicture.renderCurrentTab();
    }
  }

  private getLocalHighScores(): HighScoreEntry[] {
    try {
      const raw = localStorage.getItem('mrtcade.highscores.v1');
      const arr = raw ? JSON.parse(raw) : [];
      if (!Array.isArray(arr)) return [];
      // Purge bogus uninitialized-RAM scores (e.g. 0xFFFF * 100 = 6,553,500 on Contra)
      const cleaned = arr.filter((x) => {
        const g = String(x?.game || '').toLowerCase();
        const s = Number(x?.score);
        if (g.includes('contra') && s >= 5_000_000) return false;
        if (g.includes('metal slug') && s % 100 !== 0) return false;
        return true;
      });
      if (cleaned.length !== arr.length) {
        localStorage.setItem('mrtcade.highscores.v1', JSON.stringify(cleaned));
      }
      return cleaned;
    } catch {
      return [];
    }
  }

  private recordLocalHighScore(game: string, consoleType: string, score: number): void {
    const cleanGame = game.trim().slice(0, 64);
    if (!cleanGame || score <= 0) return;
    const list = this.getLocalHighScores();
    const idx = list.findIndex((x) => x.game.toLowerCase() === cleanGame.toLowerCase() && x.consoleType === consoleType);
    if (idx >= 0 && list[idx].score >= score) return;
    const entry: HighScoreEntry = { game: cleanGame, consoleType, score, updatedAt: Date.now() };
    if (idx >= 0) list[idx] = entry;
    else list.push(entry);
    list.sort((a, b) => b.score - a.score);
    const trimmed = list.slice(0, 30);
    this.saveLocalHighScores(trimmed);
    this.saveDiskHighScores(trimmed);
    const now = Date.now();
    if (this.account.getToken() && now - this.lastScoreSyncAt > 2500) {
      this.lastScoreSyncAt = now;
      void this.flushHighScoresToServer(trimmed);
    }
  }

  private flushHighScoresToServer(scores?: HighScoreEntry[]): Promise<void> {
    const token = this.account.getToken();
    if (!token) return Promise.resolve();
    const rows = scores ?? this.getLocalHighScores();
    if (!rows.length) return Promise.resolve();
    const base = (this.resolveSignalingServerUrl() || 'https://mrtcade.online').replace(/\/+$/, '');
    const ctrl = new AbortController();
    const t = window.setTimeout(() => ctrl.abort(), 8000);
    return fetch(`${base}/api/user/profile`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ highScores: rows }),
      signal: ctrl.signal,
      keepalive: true,
    }).then(() => { }).catch(() => { }).finally(() => clearTimeout(t));
  }

  private async captureAndFlushFinalScore(): Promise<void> {
    try {
      if (this.core && this.currentRom) {
        const canReadNow = !(this.core instanceof LibretroWasmCore) || this.core.hasLiveRam();
        if (canReadNow) {
          const s = readLiveGameScore(this.core, this.currentRom.name, this.currentRom.consoleType, this.currentRom.hash, {
            hasGameplayStarted: this.input.hasGameplayStarted(),
            hasRecentInput: this.input.hasRecentGameplayInput(4500),
          });
          if (s && s > 0) {
            this.recordLocalHighScore(this.currentRom.name.replace(/\.[^.]+$/, ''), this.currentRom.consoleType, s);
          }
        }
      }
    } catch { }
    await this.flushHighScoresToServer();
  }

  private previewDrawerAnchor: HTMLElement | null = null;
  private hpdYtPlayer: any = null;
  private hpdOstPlayer: any = null;
  private hpdYtRevealTimer: number | null = null;

  private ensurePreviewYtApi(cb: () => void): void {
    const w = window as any;
    if (w.YT && typeof w.YT.Player === 'function') {
      cb();
      return;
    }
    const prev = w.onYouTubeIframeAPIReady;
    w.onYouTubeIframeAPIReady = () => {
      if (typeof prev === 'function') {
        try { prev(); } catch { }
      }
      cb();
    };
    if (!document.querySelector('script[src*="youtube.com/iframe_api"]')) {
      const sc = document.createElement('script');
      sc.src = 'https://www.youtube.com/iframe_api';
      sc.async = true;
      document.head.appendChild(sc);
    }
  }

  private destroyPreviewYtPlayers(): void {
    if (this.hpdYtRevealTimer !== null) {
      clearTimeout(this.hpdYtRevealTimer);
      this.hpdYtRevealTimer = null;
    }
    if (this.hpdYtPlayer) {
      try { this.hpdYtPlayer.stopVideo?.(); } catch { }
      try { this.hpdYtPlayer.destroy?.(); } catch { }
      this.hpdYtPlayer = null;
    }
    if (this.hpdOstPlayer) {
      try { this.hpdOstPlayer.stopVideo?.(); } catch { }
      try { this.hpdOstPlayer.destroy?.(); } catch { }
      this.hpdOstPlayer = null;
    }
    const ytMount = document.getElementById('hpd-yt-mount');
    if (ytMount) {
      ytMount.classList.remove('playing');
      ytMount.innerHTML = '';
    }
    const ostMount = document.getElementById('hpd-ost-mount');
    if (ostMount) {
      ostMount.innerHTML = '';
    }
  }

  /** Enforce strict single-audio-source arbitration for the hover preview drawer. */
  private syncPreviewAudio(): void {
    const mode = this.settings.bpBgMediaMode || 'trailer';
    const wantSound = !this.previewDrawerMuted && !this.settings.muted && (this.settings.bpBgVideoVolume ?? 30) > 0;
    const volPct = Math.max(0, Math.min(100, this.settings.bpBgVideoVolume ?? 30));
    const vid = document.getElementById('hpd-video') as HTMLVideoElement | null;

    // Trailer audio ONLY in 'trailer' mode (in 'trailer-theme', OST owns audio!)
    const trailerSound = mode === 'trailer' && wantSound;
    const ostSound = (mode === 'trailer-theme' || mode === 'theme-only') && wantSound;

    if (vid) {
      vid.muted = !trailerSound;
      vid.volume = volPct / 100;
    }
    if (this.hpdYtPlayer) {
      try {
        if (trailerSound) {
          this.hpdYtPlayer.unMute?.();
          this.hpdYtPlayer.setVolume?.(volPct);
        } else {
          this.hpdYtPlayer.mute?.();
        }
      } catch { }
    }
    if (this.hpdOstPlayer) {
      try {
        if (ostSound) {
          this.hpdOstPlayer.unMute?.();
          this.hpdOstPlayer.setVolume?.(volPct);
        } else {
          this.hpdOstPlayer.mute?.();
        }
      } catch { }
    }
    const b = document.getElementById('btn-hpd-mute');
    if (b) b.textContent = tr(this.settings.lang, wantSound ? 'hpdSound' : 'hpdMuted');
  }

  private closeHubPreviewDrawer(): void {
    this.previewDrawerSeq++;
    this.previewDrawerAnchor = null;
    if (this.previewHoverTimer !== null) {
      clearTimeout(this.previewHoverTimer);
      this.previewHoverTimer = null;
    }
    const drawer = document.getElementById('hub-preview-drawer');
    if (drawer) {
      drawer.classList.remove('open');
      drawer.classList.add('collapsed');
      drawer.setAttribute('aria-hidden', 'true');
    }
    const vid = document.getElementById('hpd-video') as HTMLVideoElement | null;
    if (vid) {
      try { vid.pause(); vid.removeAttribute('src'); vid.load(); } catch { }
      vid.classList.add('hidden');
    }
    this.destroyPreviewYtPlayers();
  }

  private openHubPreviewDrawer(spec: {
    anchorEl?: HTMLElement;
    title: string;
    consoleKey: string;
    badge: string;
    description: string;
    sizeLabel: string;
    playtimeLabel: string;
    bestScoreLabel: string;
    coverUrl: string;
    steamAppId?: string;
    hash?: string;
    videoId?: string;
    videoStartSec?: number;
    onPlay: () => void;
    onDownload?: () => void;
    onHost?: () => void;
  }): void {
    const drawer = document.getElementById('hub-preview-drawer');
    if (!drawer || this.bigPicture?.isActive() || this.activeView !== 'hub' || !this.settings.normalHoverPreview) return;
    if (drawer.parentElement !== document.body) {
      document.body.appendChild(drawer);
    }
    const seq = ++this.previewDrawerSeq;
    this.previewDrawerAnchor = spec.anchorEl || null;

    // Position right beside the hovered card (matches red-arrow slide-out!), flipping left if near right edge
    const drawerW = 336;
    const estH = 382;
    if (spec.anchorEl) {
      const r = spec.anchorEl.getBoundingClientRect();
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      let left = r.right + 10;
      let flipLeft = false;
      if (left + drawerW > vw - 14) {
        left = Math.max(14, r.left - drawerW - 10);
        flipLeft = true;
      }
      const top = Math.max(70, Math.min(vh - estH - 14, r.top - 12));
      drawer.style.left = `${Math.round(left)}px`;
      drawer.style.top = `${Math.round(top)}px`;
      drawer.classList.toggle('flip-left', flipLeft);
    }
    drawer.classList.remove('collapsed');
    drawer.classList.add('open');
    drawer.setAttribute('aria-hidden', 'false');

    const poster = document.getElementById('hpd-poster') as HTMLImageElement | null;
    const vid = document.getElementById('hpd-video') as HTMLVideoElement | null;
    const ytMount = document.getElementById('hpd-yt-mount');
    const ostMount = document.getElementById('hpd-ost-mount');
    const stateEl = document.getElementById('hpd-media-state');

    if (vid) { try { vid.pause(); vid.removeAttribute('src'); vid.load(); } catch { } vid.classList.add('hidden'); }
    this.destroyPreviewYtPlayers();

    if (poster) {
      if (spec.coverUrl) {
        poster.src = spec.coverUrl;
        poster.classList.remove('hidden');
      } else {
        poster.removeAttribute('src');
        poster.classList.add('hidden');
      }
    }

    const setText = (id: string, txt: string) => {
      const el = document.getElementById(id);
      if (el) el.textContent = txt;
    };
    setText('hpd-badge', spec.badge);
    setText('hpd-title', spec.title);
    setText('hpd-desc', spec.description);
    setText('hpd-spec-sys', spec.badge);
    setText('hpd-spec-size', spec.sizeLabel);
    setText('hpd-spec-time', spec.playtimeLabel);
    setText('hpd-spec-score', spec.bestScoreLabel);
    const metaKey = (spec as any).metaKey || spec.title.toLowerCase();
    this.previewDrawerGameKey = metaKey;
    const hpdTag = getGameMetaTag(metaKey);
    const statusSel = document.getElementById('hpd-status-sel') as HTMLSelectElement | null;
    if (statusSel) {
      statusSel.value = hpdTag.status;
      statusSel.onchange = () => {
        setGameMetaTag(this.previewDrawerGameKey, { status: statusSel.value as CompletionStatus });
        this.renderHubGrid();
      };
    }
    const starsEl = document.getElementById('hpd-stars');
    if (starsEl) {
      const renderStars = (r: number) => {
        starsEl.innerHTML = '';
        for (let i = 1; i <= 5; i++) {
          const b = document.createElement('button');
          b.type = 'button';
          b.className = 'hpd-star' + (i <= r ? ' on' : '');
          b.textContent = '*';
          b.title = `${i}/5`;
          b.onclick = () => {
            const next = (r === i ? 0 : i) as 0 | 1 | 2 | 3 | 4 | 5;
            setGameMetaTag(this.previewDrawerGameKey, { rating: next });
            renderStars(next);
            this.renderHubGrid();
          };
          starsEl.appendChild(b);
        }
      };
      renderStars(hpdTag.rating);
    }

    this.previewDrawerPlayFn = () => {
      this.closeHubPreviewDrawer();
      spec.onPlay();
    };
    this.previewDrawerDownloadFn = spec.onDownload || null;
    this.previewDrawerHostFn = spec.onHost
      ? () => {
        this.closeHubPreviewDrawer();
        spec.onHost!();
      }
      : null;

    document.getElementById('btn-hpd-download')?.classList.toggle('hidden', !this.previewDrawerDownloadFn);
    document.getElementById('btn-hpd-host')?.classList.toggle('hidden', !this.previewDrawerHostFn);

    this.previewDrawerMuted = !this.settings.bpBgVideoSound;
    this.syncPreviewAudio();

    if (!this.settings.bpBgVideo) {
      if (stateEl) stateEl.textContent = 'Preview video disabled in Settings';
      return;
    }

    const mode = this.settings.bpBgMediaMode || 'trailer';
    const wantTheme = mode === 'trailer-theme' || mode === 'theme-only';
    const volPct = Math.max(0, Math.min(100, this.settings.bpBgVideoVolume ?? 30));
    const vol = volPct / 100;

    const mountYtPlayer = (
      host: HTMLElement,
      videoId: string,
      startSec: number,
      isTrailer: boolean
    ) => {
      const elId = isTrailer ? `hpd-yt-p-${seq}` : `hpd-ost-p-${seq}`;
      host.innerHTML = `<div id="${elId}"></div>`;
      this.ensurePreviewYtApi(() => {
        if (seq !== this.previewDrawerSeq || !drawer.classList.contains('open')) return;
        const YT = (window as any).YT;
        if (!YT || typeof YT.Player !== 'function') return;
        const shouldMuteInitially = isTrailer
          ? (mode !== 'trailer' || this.previewDrawerMuted || this.settings.muted || volPct <= 0)
          : (this.previewDrawerMuted || this.settings.muted || volPct <= 0);
        try {
          const p = new YT.Player(elId, {
            videoId,
            playerVars: {
              autoplay: 1,
              controls: 0,
              modestbranding: 1,
              disablekb: 1,
              fs: 0,
              iv_load_policy: 3,
              playsinline: 1,
              rel: 0,
              loop: 1,
              playlist: videoId,
              start: Math.max(0, Math.round(startSec || 0)),
              mute: shouldMuteInitially ? 1 : 0,
              origin: window.location.origin,
            },
            events: {
              onReady: (ev: any) => {
                if (seq !== this.previewDrawerSeq) {
                  try { ev.target.destroy(); } catch { }
                  return;
                }
                try {
                  ev.target.setVolume?.(volPct);
                  if (isTrailer) {
                    const m = mode !== 'trailer' || this.previewDrawerMuted || this.settings.muted || volPct <= 0;
                    if (m) ev.target.mute?.(); else ev.target.unMute?.();
                  } else {
                    const m = this.previewDrawerMuted || this.settings.muted || volPct <= 0;
                    if (m) ev.target.mute?.(); else ev.target.unMute?.();
                  }
                  ev.target.playVideo?.();
                } catch { }
              },
              onStateChange: (ev: any) => {
                if (seq !== this.previewDrawerSeq) return;
                if (isTrailer && ev.data === 1 && ytMount) {
                  if (this.hpdYtRevealTimer !== null) clearTimeout(this.hpdYtRevealTimer);
                  this.hpdYtRevealTimer = window.setTimeout(() => {
                    if (seq === this.previewDrawerSeq && ytMount) {
                      ytMount.classList.add('playing');
                    }
                  }, 1200);
                }
                if (ev.data === 0) {
                  try {
                    ev.target.seekTo?.(Math.max(0, Math.round(startSec || 0)), true);
                    ev.target.playVideo?.();
                  } catch { }
                }
              },
            },
          });
          if (isTrailer) this.hpdYtPlayer = p;
          else this.hpdOstPlayer = p;
        } catch { }
      });
    };

    const playResolved = (mp4Url: string, trailerVid: string, themeVid: string, startSec: number) => {
      if (seq !== this.previewDrawerSeq || !drawer.classList.contains('open')) return;
      this.destroyPreviewYtPlayers();

      // 1. Visual trailer layer (muted automatically when mode === 'trailer-theme'!)
      if (stateEl) stateEl.textContent = '';
      if (mode !== 'theme-only' && mp4Url && vid) {
        vid.src = mp4Url;
        vid.muted = mode !== 'trailer' || this.previewDrawerMuted || this.settings.muted;
        vid.volume = vol;
        vid.classList.remove('hidden');
        vid.play().catch(() => { });
      } else if (mode !== 'theme-only' && trailerVid && ytMount) {
        mountYtPlayer(ytMount, trailerVid, startSec, true);
      }

      // 2. Theme OST layer ONLY in 'trailer-theme' or 'theme-only' modes (never doubles in 'trailer'!)
      if (wantTheme && themeVid && ostMount) {
        mountYtPlayer(ostMount, themeVid, 0, false);
      }
      this.syncPreviewAudio();
    };

    const backup = mediaBackup.lookup(spec.hash || '', spec.title);
    const knownMp4 = backup?.mp4Url || '';
    const knownVid = spec.videoId || backup?.videoId || '';
    const knownTheme = backup?.themeVideoId || '';
    const knownStart = Number(spec.videoStartSec || backup?.videoStartSec || 0) || 0;

    if ((mode !== 'theme-only' && (knownMp4 || knownVid)) || (mode === 'theme-only' && knownTheme)) {
      playResolved(knownMp4, knownVid, knownTheme, knownStart);
      return;
    }

    if (this.settings.bpAutoFetchMedia === false) {
      if (stateEl) stateEl.textContent = '';
      return;
    }

    if (stateEl) stateEl.textContent = 'Loading preview…';
    const srv = (this.resolveEffectiveServerUrl() || 'https://mrtcade.online').replace(/\/+$/, '');
    void mediaBackup
      .resolveAutoMedia(srv, {
        hash: spec.hash || '',
        title: spec.title,
        system: spec.steamAppId ? 'steam' : spec.consoleKey,
        steamAppId: spec.steamAppId,
        wantTheme,
      })
      .then((res) => {
        if (seq !== this.previewDrawerSeq) return;
        playResolved(
          res?.mp4Url || '',
          res?.videoId || '',
          res?.themeVideoId || '',
          Number(res?.videoStartSec || 0) || 0
        );
      })
      .catch(() => {
        if (seq === this.previewDrawerSeq && stateEl) stateEl.textContent = '';
      });
  }

  private bindNormalModeRail(): void {
    document.getElementById('nm-nav-hub')?.addEventListener('click', () => this.setView('hub'));
    document.getElementById('nm-nav-play')?.addEventListener('click', () => this.setView('play'));
    document.getElementById('nm-nav-devices')?.addEventListener('click', () => this.setView('devices'));
    document.getElementById('btn-devices-top')?.addEventListener('click', () => this.setView('devices'));
    document.getElementById('btn-hub-devices')?.addEventListener('click', () => this.setView('devices'));
    document.getElementById('nm-nav-tournaments')?.addEventListener('click', () => this.openTournamentsPageFn?.());
    document.getElementById('nm-nav-archives')?.addEventListener('click', () => this.openArchiveLibrary(this.flibMode || 'custom'));
    document.getElementById('nm-nav-remote')?.addEventListener('click', () => this.openRemotePlayPageFn?.());
    document.getElementById('nm-nav-downloads')?.addEventListener('click', () => {
      if (document.body.classList.contains('bp-active')) {
        this.bigPicture?.setTab('downloads');
        return;
      }
      this.setView('downloads');
    });
    document.getElementById('nm-nav-media')?.addEventListener('click', () => {
      this.setView('media');
    });
    document.getElementById('nm-nav-bp')?.addEventListener('click', () => {
      this.closeHubPreviewDrawer();
      document.getElementById('btn-big-picture')?.click();
    });
    document.getElementById('nm-nav-settings')?.addEventListener('click', () => document.getElementById('btn-settings')?.click());
    document.getElementById('btn-hpd-close')?.addEventListener('click', () => this.closeHubPreviewDrawer());
    document.getElementById('btn-hpd-play')?.addEventListener('click', () => this.previewDrawerPlayFn?.());
    document.getElementById('btn-hpd-download')?.addEventListener('click', () => this.previewDrawerDownloadFn?.());
    document.getElementById('btn-hpd-host')?.addEventListener('click', () => this.previewDrawerHostFn?.());
    document.getElementById('hub-preview-drawer')?.addEventListener('mouseleave', () => {
      window.setTimeout(() => {
        const drawer = document.getElementById('hub-preview-drawer');
        if (!drawer || drawer.matches(':hover') || this.previewDrawerAnchor?.matches(':hover')) return;
        this.closeHubPreviewDrawer();
      }, 220);
    });
    document.getElementById('btn-hpd-mute')?.addEventListener('click', () => {
      this.previewDrawerMuted = !this.previewDrawerMuted;
      this.syncPreviewAudio();
    });
    // s-normal-hover-preview is synced via data-setting="normalHoverPreview" -> onSettingChanged()
    document.getElementById('btn-srace-finish')?.addEventListener('click', async () => {
      await this.captureAndFlushFinalScore();
      if (!this.activeScoreRace) return;
      const sr = this.activeScoreRace;
      try {
        await this.tournaments.reportMatchScore(sr.tid, sr.matchId, sr.bestScore, true);
        this.setStatus(`Score Race run submitted (${sr.bestScore.toLocaleString()} pts)!`, 'ok');
      } catch (e: any) {
        this.setStatus(String(e?.message || e), 'err');
      }
      document.getElementById('score-race-bar')?.classList.add('hidden');
      this.activeScoreRace = null;
    });
  }

  private lastSrcSplitsRom = '';

  private renderSpeedrunHud(): void {
    const hud = document.getElementById('speedrun-hud');
    if (!hud || hud.classList.contains('hidden')) return;
    const romName = this.currentRom?.name || '';
    if (romName && romName !== this.lastSrcSplitsRom) {
      this.lastSrcSplitsRom = romName;
      void fetchSpeedrunComSplits(romName).then((res) => {
        if (!res || this.currentRom?.name !== romName) return;
        this.speedrun.setExternalSplits(res.splits, res.category, res.wrLabel);
        this.renderSpeedrunHud();
      });
    }
    const snap = this.speedrun.getSnapshot();
    const igtEl = document.getElementById('sr-igt');
    const rtaEl = document.getElementById('sr-rta');
    const nameEl = document.getElementById('sr-split-name');
    const deltaEl = document.getElementById('sr-delta');
    const pbEl = document.getElementById('sr-pb');
    const startStopBtn = document.getElementById('sr-btn-start-stop');
    const wrRow = document.getElementById('sr-wr-row');
    const splitsList = document.getElementById('sr-splits-list');
    if (igtEl) igtEl.textContent = formatRunTime(snap.igtMs);
    if (rtaEl) rtaEl.textContent = `RTA ${formatRunTime(snap.rtaMs)}`;
    if (nameEl) nameEl.textContent = `${snap.currentSplitName} (${Math.min(snap.splitIndex + 1, Math.max(1, snap.totalSplits))}/${Math.max(1, snap.totalSplits)})`;
    if (pbEl) pbEl.textContent = snap.pbTotalMs !== null ? `PB ${formatRunTime(snap.pbTotalMs)}` : '';
    if (startStopBtn) startStopBtn.textContent = snap.running ? 'Stop' : 'Start';
    const disp = this.speedrun.getSplitsDisplay();
    if (wrRow) {
      if (disp.category || disp.wrLabel) {
        wrRow.classList.remove('hidden');
        wrRow.innerHTML = `<span>${disp.category || 'speedrun.com'}</span><span>${disp.wrLabel}</span>`;
      } else {
        wrRow.classList.add('hidden');
      }
    }
    if (splitsList) {
      if (disp.items.length > 0) {
        splitsList.classList.remove('hidden');
        splitsList.innerHTML = disp.items
          .map((sp) => {
            const cls = sp.active ? 'sr-split-row active' : sp.timeMs !== null ? 'sr-split-row done' : 'sr-split-row';
            const tm = sp.timeMs !== null ? formatRunTime(sp.timeMs) : '—';
            return `<div class="${cls}"><span>${sp.name.replace(/</g, '&lt;')}</span><span>${tm}</span></div>`;
          })
          .join('');
      } else {
        splitsList.classList.add('hidden');
      }
    }
    if (deltaEl) {
      if (snap.lastDeltaMs !== null) {
        const sign = snap.lastDeltaMs <= 0 ? '-' : '+';
        deltaEl.textContent = `${sign}${(Math.abs(snap.lastDeltaMs) / 1000).toFixed(2)}s`;
        deltaEl.className = 'sr-delta ' + (snap.lastIsGold ? 'gold' : snap.lastDeltaMs <= 0 ? 'ahead' : 'behind');
      } else {
        deltaEl.textContent = snap.lastIsGold ? 'GOLD' : '';
        deltaEl.className = 'sr-delta gold';
      }
    }
  }

  private bindAndroidErgonomics(): void {
    // Track playtime when returning from an external Android emulator (including after process kill!)
    const applyAndroidReturn = (ev: { gameId: string; elapsedSec: number } | null) => {
      if (ev && ev.gameId && ev.elapsedSec > 0) {
        this.station.recordExternalPlaytime(ev.gameId, ev.elapsedSec);
        this.renderHubGrid();
      }
    };
    onAndroidStationReturn(applyAndroidReturn);
    onAndroidStationReturnV33(applyAndroidReturn);
    void consumePendingAndroidStationReturn().then(applyAndroidReturn);

    // Handle v3.3.0 Android deep links (mrtcade://join, device-sync, remote-play, tournaments, https://mrtcade.online/play)
    onAndroidDeepLink((link) => {
      if (link.joinCode) {
        this.setView('play');
        this.setPanelMode('guest');
        const guestInput = document.getElementById('txt-guest-offer-input') as HTMLInputElement | null;
        if (guestInput) guestInput.value = link.joinCode;
        void this.joinWithCode();
      } else if (link.view === 'devices') {
        this.setView('devices');
      } else if (link.view === 'remote') {
        this.openRemotePlayPageFn?.();
      } else if (link.view === 'tournaments') {
        this.openTournamentsPageFn?.();
      }
    });

    // Exhaustive v3.3.0 Android hardware/gesture Back routing across modals, overlays, Big Picture & all workspace views
    window.addEventListener('mrtcade-android-back', () => {
      handleAndroidHardwareBack({
        activeView: this.activeView,
        setView: (v) => this.setView(v),
        isBigPictureActive: () => Boolean(this.bigPicture?.isActive()),
        exitBigPicture: () => this.bigPicture?.exit(),
        toggleQuickMenu: () => this.bigPicture?.toggleInGameOverlayFromExternal(),
        androidBackOpensQuickMenu: Boolean(this.settings.androidBackOpensQuickMenu),
        isPlayDrawerOpen: () => document.body.classList.contains('mob-drawer-open'),
        closePlayDrawer: () => document.body.classList.remove('mob-drawer-open'),
        closeRemotePlayViewer: () => {
          const viewer = document.getElementById('rp-viewer');
          if (viewer && !viewer.classList.contains('hidden')) {
            document.getElementById('btn-rp-disconnect')?.click();
            return true;
          }
          return false;
        },
        settingsDialog: this.dialog,
        onShowExitToast: (msg) => this.setStatus(msg, 'info'),
      });
    });

    // Top-center downward swipe in-game opens the Quick Menu (Android Shift+Tab alternative)
    let swipeStartY = -1;
    let swipeStartX = -1;
    this.screen.addEventListener(
      'touchstart',
      (e) => {
        if (this.activeView !== 'play' || e.touches.length !== 1) return;
        const t = e.touches[0];
        const w = window.innerWidth || 1;
        if (t.clientY <= 44 && t.clientX >= w * 0.25 && t.clientX <= w * 0.75) {
          swipeStartY = t.clientY;
          swipeStartX = t.clientX;
        } else {
          swipeStartY = -1;
        }
      },
      { passive: true }
    );
    this.screen.addEventListener(
      'touchend',
      (e) => {
        if (swipeStartY < 0 || this.activeView !== 'play') return;
        const t = e.changedTouches[0];
        const dy = t.clientY - swipeStartY;
        const dx = Math.abs(t.clientX - swipeStartX);
        swipeStartY = -1;
        if (dy > 64 && dx < 80 && this.settings.androidGestureQuickMenu === 'top-swipe') {
          this.bigPicture?.toggleInGameOverlayFromExternal();
        }
      },
      { passive: true }
    );

    const sheet = document.getElementById('mobile-game-sheet');
    document.getElementById('mgs-backdrop')?.addEventListener('click', () => sheet?.classList.add('hidden'));
    document.getElementById('mgs-btn-close')?.addEventListener('click', () => sheet?.classList.add('hidden'));
  }

  private openMobileGameSheet(opts: {
    title: string;
    badge: string;
    sub: string;
    coverUrl?: string;
    onPlay: () => void;
    onHost?: () => void;
  }): void {
    const sheet = document.getElementById('mobile-game-sheet');
    if (!sheet) { opts.onPlay(); return; }
    const titleEl = document.getElementById('mgs-title');
    const badgeEl = document.getElementById('mgs-badge');
    const subEl = document.getElementById('mgs-sub');
    const coverEl = document.getElementById('mgs-cover');
    const playBtn = document.getElementById('mgs-btn-play');
    const hostBtn = document.getElementById('mgs-btn-host');
    if (titleEl) titleEl.textContent = opts.title;
    if (badgeEl) badgeEl.textContent = opts.badge;
    if (subEl) subEl.textContent = opts.sub;
    if (coverEl) {
      coverEl.innerHTML = opts.coverUrl ? `<img src="${opts.coverUrl}" alt="" />` : '';
    }
    if (playBtn) {
      playBtn.onclick = () => {
        sheet.classList.add('hidden');
        opts.onPlay();
      };
    }
    if (hostBtn) {
      hostBtn.style.display = opts.onHost ? '' : 'none';
      hostBtn.onclick = () => {
        sheet.classList.add('hidden');
        opts.onHost?.();
      };
    }
    sheet.classList.remove('hidden');
  }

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
        const rawPp = this.accountUser?.avatarDataUrl || this.settings.profilePhoto || '';
        return {
          nick: this.settings.nick || tr(this.settings.lang, 'defaultPlayerNick'),
          avatarId: av.id,
          profilePhoto: this.account.resolveMediaUrl(rawPp),
          online: this.connected,
        };
      },
      getCachedGames: () => this.cachedHubGames,
      getCustomGames: () => this.customServerGames,
      getMountedLibraries: () => this.mountedLibraries,
      getLobbyRooms: () => this.latestLobbyRooms,
      getOnlineCount: () => this.latestLobbyOnline,
      getCurrentGameTitle: () => (this.currentRom?.name || 'Oyun').replace(/\.[^.]+$/, ''),
      isPlayingView: () => this.activeView === 'play',
      setInputBlocked: (blocked) => this.input.setInputBlocked(blocked),
      focusGame: () => {
        if (this.core instanceof WebGameCore) this.core.focusGame();
        else this.canvas.focus?.();
      },
      quickSave: async () => {
        if (!this.currentRom || this.input.webGameMode) return false;
        await this.saveToSlot(1);
        return true;
      },
      quickLoad: async () => {
        if (!this.currentRom || this.input.webGameMode) return false;
        await this.loadFromSlot(1);
        return true;
      },
      toggleFavorite: async (hash) => {
        const next = await romCache.toggleFavorite(hash);
        void this.refreshHubLibrary();
        void this.renderRecentShelf();
        return next;
      },
      listSaveSlotsForHash: (hash) => romCache.listStateSlots(hash),
      launchLocalHashSlot: async (hash, slot) => {
        const tok = this.beginExclusiveLaunch(`local-slot:${hash}:${slot}`);
        if (tok === null) return;
        const rom = await romCache.get(hash);
        if (tok !== this.launchSeq || !rom) return;
        await this.selectAndSyncRom(rom);
        if (tok !== this.launchSeq || !this.core) return;
        await this.loadFromSlot(slot);
      },
      openStorageSettings: () => {
        this.bigPicture.openEmbeddedSettings('storage');
      },
      openStationSettings: () => {
        this.bigPicture.openEmbeddedSettings('station');
        this.renderStationPanel();
      },
      openFriendsDrawer: () => {
        this.openFriendsDrawer();
      },
      openRemotePlay: () => {
        document.getElementById('btn-remote-play-top')?.click();
      },
      openOwnProfile: () => {
        if (this.accountUser) void this.openSteamProfile(this.accountUser.id);
        else this.bigPicture.openEmbeddedSettings('profile');
      },
      switchAccountOrSignOut: async () => {
        if (this.accountUser) {
          document.getElementById('btn-app-logout')?.click();
        }
        this.bigPicture.openEmbeddedSettings('profile');
      },
      toggleAppFullscreen: async () => {
        const invoke = (window as any).__TAURI_INTERNALS__?.invoke;
        if (typeof invoke === 'function') {
          const nextFs = !document.fullscreenElement;
          try { await invoke('set_fullscreen', { fullscreen: nextFs }); } catch { }
        }
        try {
          if (document.fullscreenElement) await document.exitFullscreen();
          else await document.documentElement.requestFullscreen();
        } catch { }
      },
      minimizeApp: async () => {
        try { this.closeHubPreviewDrawer(); } catch { }
        try { this.bigPicture?.pauseBackgroundMedia(); } catch { }
        const invoke = (window as any).__TAURI_INTERNALS__?.invoke;
        if (typeof invoke === 'function') {
          try { await invoke('window_minimize'); return; } catch { }
        }
        try { await fetch('/api/window/minimize', { method: 'POST' }); } catch { }
      },
      closeApp: async () => {
        try { this.closeHubPreviewDrawer(); } catch { }
        try { this.bigPicture?.pauseBackgroundMedia(); } catch { }
        try { this.core?.destroy(); } catch { }
        const invoke = (window as any).__TAURI_INTERNALS__?.invoke;
        if (typeof invoke === 'function') {
          try { await invoke('window_close'); return; } catch { }
        }
        try { await fetch('/api/window/close', { method: 'POST' }); return; } catch { }
        try { window.close(); } catch { }
      },
      getStationAllSystems: () => this.station.getAllSystems(),
      getStationCustomSystems: () => this.station.state.customSystems,
      getStationGames: () => this.getCombinedStationGames(),
      getStationPlaytime: (gameId) => this.station.getEffectivePlaytime(gameId),
      getStationConfiguredSystems: () => {
        const set = new Set<string>();
        for (const [k, v] of Object.entries(this.station.state.systems)) {
          if (v && (v.folder || v.exe)) set.add(k);
        }
        if (this.station.state.includeSteam) set.add('pc');
        for (const g of this.getCombinedStationGames()) {
          if (g.system) set.add(g.system);
        }
        return set;
      },
      launchStationGame: async (game, onLifecycle) => {
        if (game.remoteHostDeviceId && this.launchRemoteGameFn) {
          this.launchRemoteGameFn(
            game.remoteHostDeviceId,
            game.remoteGameId || game.id,
            game.title,
            game.remoteKind
          );
          return { ok: true };
        }
        this.bigPicture?.pauseBackgroundMedia();
        return this.station.launchGame(game, onLifecycle);
      },
      hostStationNetplay: async (game) => {
        await this.hostPcCoreNetplay(game);
      },
      killActiveStationGame: () => this.station.killActive(),
      fetchOwnedSteamLibrary: () => this.station.fetchOwnedSteamLibrary(),
      openSteamUri: (uri, title) => this.station.openSteamUri(uri, title),
      fetchOpenArchive: async (source, opts) => {
        if (source === 'nes' || source === 'gba') {
          const cat = NES_CATEGORIES.find((c) => c.id === opts.category);
          const fetcher = source === 'gba' ? searchGbaArchive : searchNesArchive;
          const res = await fetcher({
            query: opts.query,
            tag: cat?.tag ?? '',
            page: opts.page,
            results: 24,
            serverBaseUrl: this.resolveEffectiveServerUrl(),
          });
          const items: BpArchiveRemoteItem[] = res.items.map((it) => ({
            id: it.id,
            title: it.title,
            subtitle: [it.developer, it.year].filter(Boolean).join(' · ') || `${source.toUpperCase()} · Homebrew Hub`,
            consoleKey: source,
            badge: source.toUpperCase(),
            coverUrl: it.thumbUrl || undefined,
            sizeBytes: it.cachedSize || undefined,
            cachedHash: it.cachedHash || undefined,
            raw: it,
          }));
          return { items, total: res.totalCount, hasMore: res.pageCurrent < res.pageTotal };
        }
        if (source === 'ps1') {
          const cat = PS1_CATEGORIES.find((c) => c.id === opts.category) || PS1_CATEGORIES[0];
          const res = await searchPs1Archive({
            query: opts.query,
            categoryQuery: cat?.query ?? '',
            page: opts.page,
            rows: 24,
          });
          const items: BpArchiveRemoteItem[] = res.items.map((it) => ({
            id: it.id,
            title: it.title,
            subtitle: [it.creator, it.year].filter(Boolean).join(' · ') || 'PS1 · Internet Archive',
            consoleKey: 'ps1',
            badge: 'PS1',
            coverUrl: it.thumbUrl || undefined,
            sizeBytes: it.cachedSize || undefined,
            cachedHash: it.cachedHash || undefined,
            raw: it,
          }));
          return { items, total: res.total, hasMore: opts.page * 24 < res.total && items.length > 0 };
        }
        const cat = FLASH_CATEGORIES.find((c) => c.id === opts.category) || FLASH_CATEGORIES[0];
        const res = await searchFlashArchive({
          query: opts.query,
          categoryQuery: cat?.query ?? '',
          sort: cat?.sort ?? 'downloads desc',
          page: opts.page,
          rows: 24,
        });
        const items: BpArchiveRemoteItem[] = res.items.map((it) => ({
          id: it.id,
          title: it.title,
          subtitle: [it.creator, it.year].filter(Boolean).join(' · ') || 'Flash · Internet Archive',
          consoleKey: 'flash',
          badge: 'FLASH',
          coverUrl: it.thumbUrl || undefined,
          sizeBytes: it.cachedSize || undefined,
          cachedHash: it.cachedHash || undefined,
          raw: it,
        }));
        return { items, total: res.total, hasMore: opts.page * 24 < res.total && items.length > 0 };
      },
      launchOpenArchiveItem: async (source, item, onProgress) => {
        if (source === 'nes' || source === 'gba') {
          await this.launchNesArchiveItem(item.raw, undefined, undefined, source, onProgress);
        } else if (source === 'ps1') {
          await this.launchPs1ArchiveItem(item.raw, undefined, undefined, onProgress);
        } else {
          await this.launchFlashArchiveItem(item.raw, undefined, undefined, onProgress);
        }
      },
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
          const pw = window.prompt(tr(this.settings.lang, 'promptRoomPass')) ?? '';
          $<HTMLInputElement>('txt-guest-password').value = pw;
        }
        void this.joinWithCode();
      },
      spectateLobbyRoom: (room) => {
        let pw = '';
        if (room.hasPassword) {
          pw = window.prompt(tr(this.settings.lang, 'promptRoomPass')) ?? '';
          if (!pw) return;
        }
        void this.startSpectating(room.roomCode, pw);
      },
      openArchive: (src) => {
        this.bigPicture.exit();
        this.openArchiveLibrary(src);
      },
      openLibraryKeysSettings: () => {
        this.bigPicture.openEmbeddedSettings('libraries');
      },
      openRomPicker: () => {
        $<HTMLInputElement>('rom-file-input').click();
      },
      openSaveSlots: () => $('btn-save-slots').click(),
      takeScreenshot: () => this.takeScreenshot(),
      resetGame: () => $('btn-reset').click(),
      returnToHub: () => this.setView('hub'),
      openDesktopSettings: () => {
        this.bigPicture.openEmbeddedSettings('display');
      },
      mountSettingsInto: (host, tab) => {
        this.mountSettingsIntoBigPicture(host, tab);
      },
      unmountSettings: () => {
        this.unmountSettingsFromBigPicture();
      },
    });

    if (this.settings.bpAutoGamepad && this.input.getConnectedPads().length > 0) {
      window.setTimeout(() => void this.bigPicture.enter(), 350);
    }
  }

  // =========================================================================
  // Unified mrtcade.online Account, Email 2FA, Friends & PlayStation Settings
  // =========================================================================
  private bindAccountAndFriends(): void {
    document.getElementById('btn-friends-top')?.addEventListener('click', () => this.openFriendsDrawer());
    document.getElementById('btn-fr-go-login')?.addEventListener('click', () => this.showTab('profile'));
    document.getElementById('btn-app-open-friends')?.addEventListener('click', () => this.openFriendsDrawer());
    document.getElementById('btn-app-fr-refresh')?.addEventListener('click', () => void this.renderAppFriendsPanel());
    this.bindFriendsDrawerAndSteamProfile();

    // Console-style ArrowUp / ArrowDown navigation on Settings Rail (works in both Desktop & Embedded Big Picture)
    this.psDlg.addEventListener('keydown', (e) => {
      if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return;
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') return;
      const tabs = Array.from(this.psDlg.querySelectorAll<HTMLButtonElement>('.ps-rail [data-tab]'));
      if (!tabs.length) return;
      const idx = tabs.findIndex((t) => t.classList.contains('active'));
      if (idx < 0) return;
      e.preventDefault();
      const next = (idx + (e.key === 'ArrowDown' ? 1 : -1) + tabs.length) % tabs.length;
      const targetTab = tabs[next]?.dataset.tab;
      if (targetTab) {
        this.showTab(targetTab);
        tabs[next].focus();
      }
    });

    const setMode = (m: 'login' | 'register') => {
      this.appAuthMode = m;
      document.getElementById('app-auth-mode-login')?.classList.toggle('btn-accent', m === 'login');
      document.getElementById('app-auth-mode-login')?.classList.toggle('btn-ghost', m !== 'login');
      document.getElementById('app-auth-mode-reg')?.classList.toggle('btn-accent', m === 'register');
      document.getElementById('app-auth-mode-reg')?.classList.toggle('btn-ghost', m !== 'register');
      document.getElementById('app-auth-user')?.classList.toggle('hidden', m !== 'register');
      const sub = document.getElementById('app-auth-submit');
      if (sub) sub.textContent = m === 'register' ? tr(this.settings.lang, 'accRegister') : tr(this.settings.lang, 'accSignIn');
      const msg = document.getElementById('app-auth-msg');
      if (msg) msg.textContent = '';
    };
    document.getElementById('app-auth-mode-login')?.addEventListener('click', () => setMode('login'));
    document.getElementById('app-auth-mode-reg')?.addEventListener('click', () => setMode('register'));

    document.getElementById('app-auth-form')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const lang = this.settings.lang;
      const msg = document.getElementById('app-auth-msg');
      if (msg) msg.textContent = tr(lang, 'hubConnecting');
      this.account.setBaseUrl(this.resolveSignalingServerUrl());
      const email = ($<HTMLInputElement>('app-auth-email').value || '').trim();
      const pass = $<HTMLInputElement>('app-auth-pass').value || '';
      const user = ($<HTMLInputElement>('app-auth-user').value || '').trim();
      try {
        const res = this.appAuthMode === 'register'
          ? await this.account.register(email, user, pass)
          : await this.account.login(email, pass);
        if ((res.requires2FA || res.requiresVerification) && res.challengeId) {
          this.appOtpChallengeId = res.challengeId;
          document.getElementById('app-auth-form')?.classList.add('hidden');
          document.getElementById('app-otp-form')?.classList.remove('hidden');
          const hint = document.getElementById('app-otp-hint');
          if (hint) hint.textContent = tr(lang, 'accOtpSentHint').replace('{email}', res.email || email);
          if (msg) msg.textContent = '';
          return;
        }
        $<HTMLInputElement>('app-auth-pass').value = '';
        await this.refreshAccountState(true);
        if (msg) msg.textContent = '';
      } catch (err: any) {
        if (msg) msg.textContent = String(err?.message || tr(lang, 'accLoginFailed'));
      }
    });

    let appOtpResendTimer: number | null = null;
    const startAppOtpCooldown = (sec = 30) => {
      const btn = document.getElementById('app-otp-resend') as HTMLButtonElement | null;
      if (!btn) return;
      if (appOtpResendTimer) window.clearInterval(appOtpResendTimer);
      let left = Math.max(1, Math.round(sec));
      btn.disabled = true;
      btn.textContent = `Resend (${left}s)`;
      appOtpResendTimer = window.setInterval(() => {
        left -= 1;
        if (left <= 0) {
          if (appOtpResendTimer) window.clearInterval(appOtpResendTimer);
          appOtpResendTimer = null;
          btn.disabled = false;
          btn.textContent = 'Resend Email';
        } else {
          btn.textContent = `Resend (${left}s)`;
        }
      }, 1000);
    };

    document.getElementById('app-otp-resend')?.addEventListener('click', async () => {
      const msg = document.getElementById('app-auth-msg');
      if (!this.appOtpChallengeId) return;
      this.account.setBaseUrl(this.resolveSignalingServerUrl());
      if (msg) msg.textContent = 'Sending new code…';
      try {
        const res = await this.account.resendOtp(this.appOtpChallengeId);
        if (msg) msg.textContent = `New code sent to ${res.email || 'your email'}.`;
        startAppOtpCooldown(30);
      } catch (err: any) {
        if (msg) msg.textContent = String(err?.message || 'Could not resend code.');
      }
    });

    document.getElementById('app-otp-back')?.addEventListener('click', () => {
      if (appOtpResendTimer) { window.clearInterval(appOtpResendTimer); appOtpResendTimer = null; }
      const btn = document.getElementById('app-otp-resend') as HTMLButtonElement | null;
      if (btn) { btn.disabled = false; btn.textContent = 'Resend Email'; }
      this.appOtpChallengeId = '';
      document.getElementById('app-otp-form')?.classList.add('hidden');
      document.getElementById('app-auth-form')?.classList.remove('hidden');
    });

    document.getElementById('app-otp-form')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const lang = this.settings.lang;
      const msg = document.getElementById('app-auth-msg');
      const code = ($<HTMLInputElement>('app-otp-code').value || '').trim();
      try {
        await this.account.verifyOtp(this.appOtpChallengeId, code);
        this.appOtpChallengeId = '';
        $<HTMLInputElement>('app-otp-code').value = '';
        document.getElementById('app-otp-form')?.classList.add('hidden');
        document.getElementById('app-auth-form')?.classList.remove('hidden');
        await this.refreshAccountState(true);
        if (msg) msg.textContent = '';
      } catch (err: any) {
        if (msg) msg.textContent = String(err?.message || tr(lang, 'accInvalidCode'));
      }
    });

    document.getElementById('btn-app-logout')?.addEventListener('click', async () => {
      await this.account.logout();
      this.accountUser = null;
      this.accountTrophies = [];
      this.latestFriendsList = [];
      this.activeChatPeer = null;
      this.p2pChat.disconnect();
      this.roomSignaler.setAuthToken('');
      this.renderAccountUi();
      void this.renderFriendsDrawer();
      this.setStatus(tr(this.settings.lang, 'accLoggedOut'));
    });

    document.getElementById('app-fr-add-form')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const lang = this.settings.lang;
      const inp = $<HTMLInputElement>('app-fr-target');
      const st = document.getElementById('app-fr-status');
      const target = inp.value.trim();
      if (!target) return;
      try {
        const res = await this.account.sendFriendRequest(target);
        inp.value = '';
        if (st) st.textContent = res.status === 'accepted' ? tr(lang, 'frAdded') : tr(lang, 'frReqSent');
        await this.renderAppFriendsPanel();
      } catch (err: any) {
        if (st) st.textContent = String(err?.message || tr(lang, 'frSendFailed'));
      }
    });

    window.setInterval(() => {
      if (this.accountUser) void this.refreshAccountState(false);
    }, 30_000);
  }

  private async refreshAccountState(syncProfileToLocal = false): Promise<void> {
    this.account.setBaseUrl(this.resolveSignalingServerUrl());
    const me = await this.account.fetchMe();
    if (me.networkError && this.accountUser) return;
    const tok = this.account.getToken();
    this.roomSignaler.setAuthToken(tok);
    this.accountUser = me.authenticated ? me.user : null;
    this.accountTrophies = me.trophies || [];

    if (this.accountUser) {
      this.syncHighScoresWithAccount(this.accountUser.highScores);
      this.syncLibraryKeysWithAccount(me.libraryKeys as SavedLibraryKey[] | undefined, me.libraryKeysUpdatedAt);
      this.p2pChat.connect(this.resolveSignalingServerUrl(), tok, this.accountUser.id, this.accountUser.username);
      if (syncProfileToLocal || this.settings.nick === 'Oyuncu') {
        this.settings.nick = this.accountUser.username;
        if (this.accountUser.avatarDataUrl) this.settings.profilePhoto = this.accountUser.avatarDataUrl;
        saveSettings(this.settings);
        this.updateProfileBadge();
        this.syncSettingInputs();
      }
      const sum = me.friendsSummary;
      const unread = this.p2pChat.getTotalUnread();
      const count = unread > 0 ? unread : sum ? (sum.incoming > 0 ? sum.incoming : sum.online) : 0;
      this.updateFriendsBadgeCount(count);
    } else {
      this.p2pChat.disconnect();
      this.updateFriendsBadgeCount(0);
    }
    this.renderAccountUi();
    if (!document.getElementById('friends-drawer-wrap')?.classList.contains('hidden')) {
      void this.renderFriendsDrawer();
    }
  }

  private getCurrentHostRoomCode(): string {
    if (this.role !== 'host') return '';
    if (this.activeHostedRoomCode && this.activeHostedRoomCode.length >= 4) {
      return this.activeHostedRoomCode;
    }
    const raw = (document.getElementById('txt-host-offer') as HTMLInputElement | null)?.value?.trim() || '';
    return raw.length >= 4 && raw.length <= 24 && !raw.includes(':') ? raw : '';
  }

  private async inviteFriendToPlay(friend: { id: string; username: string; avatarDataUrl?: string }): Promise<void> {
    const isTr = this.settings.lang === 'tr';
    let code = this.getCurrentHostRoomCode();
    if (!code) {
      if (!this.currentRom) {
        this.setStatus(
          isTr
            ? `${friend.username} kullanıcısını davet etmek için önce bir oyun başlat.`
            : `Launch a game first to invite ${friend.username}.`,
          'warn'
        );
        return;
      }
      // Auto-host the currently loaded game so inviting a friend is 1 click
      void this.createOffer('direct-p2p');
      for (let i = 0; i < 20; i++) {
        await new Promise((r) => window.setTimeout(r, 150));
        code = this.getCurrentHostRoomCode();
        if (code) break;
      }
      if (!code) return;
    }
    const game = this.currentRom ? this.currentRom.name.replace(/\.[^.]+$/, '') : 'mrtcade Room';
    const con = this.currentRom?.consoleType || 'nes';
    this.p2pChat.sendInstantRoomInvite(friend.id, code, game, con);
    void this.p2pChat.sendRoomInvite(friend.id, friend.username, friend.avatarDataUrl || '', code, game);
    this.setStatus(
      tr(this.settings.lang, 'invitedFriendFmt')
        .replace('{user}', friend.username)
        .replace('{game}', game)
        .replace('{code}', code),
      'ok'
    );
  }

  private showIncomingFriendInviteToast(inv: {
    fromUserId: string;
    fromUsername: string;
    fromAvatar: string;
    roomCode: string;
    game: string;
    consoleType: string;
  }): void {
    const lang = this.settings.lang;
    document.getElementById('mrt-friend-invite-toast')?.remove();
    const toast = document.createElement('div');
    toast.id = 'mrt-friend-invite-toast';
    toast.className = 'mrt-invite-toast';

    const av = document.createElement('span');
    av.className = 'frd-av';
    this.setAvatarNode(av, inv.fromAvatar, inv.fromUsername);

    const body = document.createElement('div');
    body.className = 'mrt-invite-toast-body';
    const title = document.createElement('strong');
    title.textContent = tr(lang, 'friendInvitedYouFmt').replace('{user}', inv.fromUsername);
    const sub = document.createElement('small');
    sub.textContent = `${inv.game} · ${(inv.consoleType || 'NES').toUpperCase()} · ${inv.roomCode}`;
    body.append(title, sub);

    const acts = document.createElement('div');
    acts.className = 'mrt-invite-toast-acts';
    const joinBtn = document.createElement('button');
    joinBtn.type = 'button';
    joinBtn.className = 'btn btn-sm btn-accent';
    joinBtn.textContent = tr(lang, 'btnJoin');
    joinBtn.addEventListener('click', () => {
      toast.remove();
      document.getElementById('friends-drawer-wrap')?.classList.add('hidden');
      if (this.bigPicture?.isActive()) this.bigPicture.exit();
      this.setView('play');
      this.setPanelMode('guest');
      $<HTMLInputElement>('txt-guest-offer-input').value = inv.roomCode;
      void this.joinWithCode();
    });
    const dismissBtn = document.createElement('button');
    dismissBtn.type = 'button';
    dismissBtn.className = 'btn btn-sm';
    dismissBtn.textContent = tr(lang, 'btnDecline');
    dismissBtn.addEventListener('click', () => toast.remove());
    acts.append(joinBtn, dismissBtn);

    toast.append(av, body, acts);
    document.body.appendChild(toast);
    window.setTimeout(() => {
      if (toast.isConnected) toast.remove();
    }, 35_000);
  }

  private updateFriendsBadgeCount(count: number): void {
    for (const id of ['top-friends-badge', 'bp-friends-badge', 'ps-friends-pill']) {
      const el = document.getElementById(id);
      if (!el) continue;
      el.textContent = String(count);
      el.classList.toggle('hidden', count <= 0);
    }
  }

  // =========================================================================
  // Right-Side Slide-Over Friends Drawer + Zero-Server P2P Chat + Steam Profile
  // =========================================================================
  private bindFriendsDrawerAndSteamProfile(): void {
    const closeDrawer = () => {
      document.getElementById('friends-drawer-wrap')?.classList.add('hidden');
      this.p2pChat.setActivePeer('');
    };
    const closeProfile = () => {
      this.profileFx.stop();
      document.getElementById('steam-profile-modal')?.classList.add('hidden');
      document.getElementById('spf-edit-form')?.classList.add('hidden');
    };

    document.getElementById('friends-drawer-backdrop')?.addEventListener('click', closeDrawer);
    document.getElementById('frd-btn-close')?.addEventListener('click', closeDrawer);
    document.getElementById('frd-btn-refresh')?.addEventListener('click', () => void this.renderFriendsDrawer());
    document.getElementById('frd-btn-login')?.addEventListener('click', () => {
      closeDrawer();
      if (this.bigPicture?.isActive()) this.bigPicture.openEmbeddedSettings('profile');
      else this.openSettings('profile');
    });
    document.getElementById('frd-btn-my-profile')?.addEventListener('click', () => {
      if (this.accountUser) void this.openSteamProfile(this.accountUser.id);
      else {
        closeDrawer();
        this.openSettings('profile');
      }
    });

    // Global shortcut Ctrl+Shift+F for Friends Drawer + Esc to close modals
    window.addEventListener('keydown', (e) => {
      if (e.ctrlKey && e.shiftKey && e.code === 'KeyF') {
        e.preventDefault();
        const wrap = document.getElementById('friends-drawer-wrap');
        if (wrap?.classList.contains('hidden')) this.openFriendsDrawer();
        else closeDrawer();
      } else if (e.code === 'Escape') {
        if (!document.getElementById('steam-profile-modal')?.classList.contains('hidden')) {
          e.preventDefault();
          closeProfile();
        } else if (!document.getElementById('friends-drawer-wrap')?.classList.contains('hidden')) {
          e.preventDefault();
          closeDrawer();
        }
      }
    });

    // Add friend inside drawer
    document.getElementById('frd-add-form')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const lang = this.settings.lang;
      const inp = document.getElementById('frd-add-input') as HTMLInputElement | null;
      const st = document.getElementById('frd-add-status');
      const target = (inp?.value || '').trim();
      if (!target) return;
      try {
        const res = await this.account.sendFriendRequest(target);
        if (inp) inp.value = '';
        if (st) st.textContent = res.status === 'accepted' ? tr(lang, 'frAdded') : tr(lang, 'frReqSent');
        await this.renderFriendsDrawer();
      } catch (err: any) {
        if (st) st.textContent = String(err?.message || tr(lang, 'frSendFailed'));
      }
    });

    // Inline P2P Chat controls
    document.getElementById('frd-chat-back')?.addEventListener('click', () => {
      this.activeChatPeer = null;
      this.p2pChat.setActivePeer('');
      document.getElementById('frd-chat-view')?.classList.add('hidden');
      document.getElementById('frd-list-view')?.classList.remove('hidden');
      void this.renderFriendsDrawer();
    });
    document.getElementById('frd-chat-profile')?.addEventListener('click', () => {
      if (this.activeChatPeer) void this.openSteamProfile(this.activeChatPeer.id);
    });
    document.getElementById('frd-chat-send-invite')?.addEventListener('click', () => {
      if (!this.activeChatPeer) return;
      void this.inviteFriendToPlay(this.activeChatPeer);
    });
    let typingStopTimer: number | null = null;
    const chatInput = document.getElementById('frd-chat-input') as HTMLInputElement | null;
    chatInput?.addEventListener('input', () => {
      if (!this.activeChatPeer) return;
      this.p2pChat.sendTyping(this.activeChatPeer.id, true);
      if (typingStopTimer !== null) clearTimeout(typingStopTimer);
      typingStopTimer = window.setTimeout(() => {
        if (this.activeChatPeer) this.p2pChat.sendTyping(this.activeChatPeer.id, false);
      }, 1500);
    });
    document.getElementById('frd-chat-form')?.addEventListener('submit', (e) => {
      e.preventDefault();
      if (!this.activeChatPeer || !chatInput) return;
      const txt = chatInput.value.trim();
      if (!txt) return;
      chatInput.value = '';
      this.p2pChat.sendTyping(this.activeChatPeer.id, false);
      void this.p2pChat.sendMessage(
        this.activeChatPeer.id,
        this.activeChatPeer.username,
        this.activeChatPeer.avatarDataUrl,
        txt
      );
    });

    this.p2pChat.subscribe(() => {
      const unread = this.p2pChat.getTotalUnread();
      if (unread > 0) this.updateFriendsBadgeCount(unread);
      if (this.activeChatPeer && !document.getElementById('frd-chat-view')?.classList.contains('hidden')) {
        this.renderP2PChatView();
      } else if (!document.getElementById('friends-drawer-wrap')?.classList.contains('hidden')) {
        void this.renderFriendsDrawer();
      }
    });

    this.p2pChat.setOnIncomingMessage((_peerId, peerName, text) => {
      this.setStatus(`${peerName}: ${text.slice(0, 64)}`, 'info');
    });
    this.p2pChat.setOnRoomInvite((inv) => {
      this.showIncomingFriendInviteToast(inv);
    });

    // Steam-Style Profile Modal controls & live cosmetic preview
    document.getElementById('spf-backdrop')?.addEventListener('click', closeProfile);
    document.getElementById('spf-close')?.addEventListener('click', closeProfile);
    document.getElementById('spf-edit-cancel')?.addEventListener('click', () => {
      document.getElementById('spf-edit-form')?.classList.add('hidden');
      if (this.accountUser) void this.openSteamProfile(this.accountUser.id);
    });
    document.getElementById('spf-btn-pp')?.addEventListener('click', () => {
      (document.getElementById('pp-file-input') as HTMLInputElement | null)?.click();
    });

    const readGenConfig = (): AvatarFrameGenConfig => ({
      style: (document.getElementById('spf-gen-style') as HTMLSelectElement | null)?.value || 'orbit-stars',
      c1: (document.getElementById('spf-gen-c1') as HTMLInputElement | null)?.value || '#ff6b2c',
      c2: (document.getElementById('spf-gen-c2') as HTMLInputElement | null)?.value || '#22d3ee',
      speed: Number((document.getElementById('spf-gen-speed') as HTMLInputElement | null)?.value || 1) || 1,
    });

    const previewLiveCosmetics = () => {
      const banner = (document.getElementById('spf-edit-banner') as HTMLSelectElement | null)?.value || 'classic';
      const bg = (document.getElementById('spf-edit-bg') as HTMLSelectElement | null)?.value || 'none';
      const frame = (document.getElementById('spf-edit-frame') as HTMLSelectElement | null)?.value || 'none';
      const accent = (document.getElementById('spf-edit-accent') as HTMLSelectElement | null)?.value || 'default';
      const customBgUrl = (document.getElementById('spf-edit-bg-url') as HTMLInputElement | null)?.value.trim() || '';
      const customBannerUrl = (document.getElementById('spf-edit-banner-url') as HTMLInputElement | null)?.value.trim() || '';
      document.getElementById('spf-outline-gen-box')?.classList.toggle('hidden', frame !== 'custom-gen');
      this.profileStudio?.syncFromLegacy({ bannerTheme: banner, profileBg: bg, avatarFrame: frame, profileAccent: accent });
      const stL = this.profileStudio?.getState();
      this.applySteamProfileVisuals({
        bannerTheme: banner,
        profileBg: bg,
        avatarFrame: frame,
        avatarFrameGen: readGenConfig(),
        profileAccent: accent,
        profileTheme: stL?.profileTheme,
        profileOpacity: stL?.profileOpacity,
        profileBgBlur: stL?.profileBgBlur,
        profileBgDim: stL?.profileBgDim,
        profileBgFit: stL?.profileBgFit,
        avatarRadius: stL?.avatarRadius,
        profileTitle: stL?.profileTitle,
        customBgUrl,
        customBannerUrl,
        mediaCrop: this.editingMediaCrop,
      });
    };
    ['spf-edit-banner', 'spf-edit-bg', 'spf-edit-frame', 'spf-edit-accent', 'spf-gen-style'].forEach((id) => {
      document.getElementById(id)?.addEventListener('change', previewLiveCosmetics);
    });
    ['spf-edit-bg-url', 'spf-edit-banner-url', 'spf-gen-c1', 'spf-gen-c2', 'spf-gen-speed'].forEach((id) => {
      document.getElementById(id)?.addEventListener('input', previewLiveCosmetics);
    });

    // Discord-style GIF/Image Upload & Crop/Zoom triggers for Banner, Background, and Avatar
    const bindSlotUpload = (btnId: string, fileId: string, slot: 'banner' | 'bg', urlInputId: string, selectId: string) => {
      const fileInp = document.getElementById(fileId) as HTMLInputElement | null;
      document.getElementById(btnId)?.addEventListener('click', () => fileInp?.click());
      fileInp?.addEventListener('change', () => {
        const f = fileInp.files?.[0];
        fileInp.value = '';
        if (!f) return;
        const lang = this.settings.lang;
        if (f.size > 12.2 * 1024 * 1024) {
          const msgEl = document.getElementById('spf-edit-msg');
          if (msgEl) msgEl.textContent = tr(lang, 'profMediaTooLarge');
          return;
        }
        const reader = new FileReader();
        reader.onload = async () => {
          const rawSrc = String(reader.result || '');
          if (!rawSrc) return;
          const crop = await openMediaCropper({
            slot,
            src: rawSrc,
            initialCrop: this.editingMediaCrop[slot] || { x: 50, y: 50, zoom: 1 },
            title: slot === 'banner' ? tr(lang, 'profCropBannerTitle') : tr(lang, 'profCropBgTitle'),
            hint: tr(lang, 'profCropHint'),
            applyLabel: tr(lang, 'profSaveBtn'),
            cancelLabel: tr(lang, 'accBackBtn'),
            resetLabel: tr(lang, 'btnResetKeys'),
            zoomLabel: tr(lang, 'profCropZoomLbl'),
          });
          if (!crop) return;
          const msgEl = document.getElementById('spf-edit-msg');
          if (msgEl) msgEl.textContent = tr(lang, 'profUploadingMedia');
          try {
            const up = await this.account.uploadProfileMedia(slot, rawSrc, crop);
            this.accountUser = up.user;
            this.editingMediaCrop[slot] = crop;
            const uInp = document.getElementById(urlInputId) as HTMLInputElement | null;
            const sel = document.getElementById(selectId) as HTMLSelectElement | null;
            if (uInp) uInp.value = up.url;
            if (sel) sel.value = 'custom';
            previewLiveCosmetics();
            if (msgEl) msgEl.textContent = tr(lang, 'profSaved');
          } catch (err: any) {
            if (msgEl) msgEl.textContent = String(err?.message || 'Upload failed');
          }
        };
        reader.readAsDataURL(f);
      });
    };
    bindSlotUpload('spf-btn-bg-upload', 'spf-bg-file', 'bg', 'spf-edit-bg-url', 'spf-edit-bg');
    bindSlotUpload('spf-btn-banner-upload', 'spf-banner-file', 'banner', 'spf-edit-banner-url', 'spf-edit-banner');

    const bindSlotRecrop = (btnId: string, slot: 'avatar' | 'banner' | 'bg', getSrc: () => string) => {
      document.getElementById(btnId)?.addEventListener('click', async () => {
        const src = this.account.resolveMediaUrl(getSrc());
        if (!src) return;
        const lang = this.settings.lang;
        const crop = await openMediaCropper({
          slot,
          src,
          initialCrop: this.editingMediaCrop[slot] || { x: 50, y: 50, zoom: 1 },
          title: slot === 'avatar' ? tr(lang, 'profCropAvatarTitle') : slot === 'banner' ? tr(lang, 'profCropBannerTitle') : tr(lang, 'profCropBgTitle'),
          hint: tr(lang, 'profCropHint'),
          applyLabel: tr(lang, 'profSaveBtn'),
          cancelLabel: tr(lang, 'accBackBtn'),
          resetLabel: tr(lang, 'btnResetKeys'),
          zoomLabel: tr(lang, 'profCropZoomLbl'),
        });
        if (!crop) return;
        this.editingMediaCrop[slot] = crop;
        if (slot === 'avatar') {
          this.settings.profilePhotoCrop = crop;
          saveSettings(this.settings);
          this.updateProfileBadge();
          const avImg = document.querySelector('#spf-avatar img') as HTMLImageElement | null;
          if (avImg) applyCropToImg(avImg, crop);
        } else {
          previewLiveCosmetics();
        }
      });
    };
    bindSlotRecrop('spf-btn-pp-crop', 'avatar', () => this.accountUser?.avatarDataUrl || this.settings.profilePhoto || '');
    bindSlotRecrop('spf-btn-banner-crop', 'banner', () => (document.getElementById('spf-edit-banner-url') as HTMLInputElement | null)?.value.trim() || '');
    bindSlotRecrop('spf-btn-bg-crop', 'bg', () => (document.getElementById('spf-edit-bg-url') as HTMLInputElement | null)?.value.trim() || '');

    document.getElementById('spf-gen-rand')?.addEventListener('click', () => {
      const cfg = randomizeOutlineGen();
      const st = document.getElementById('spf-gen-style') as HTMLSelectElement | null;
      const c1 = document.getElementById('spf-gen-c1') as HTMLInputElement | null;
      const c2 = document.getElementById('spf-gen-c2') as HTMLInputElement | null;
      const sp = document.getElementById('spf-gen-speed') as HTMLInputElement | null;
      const fr = document.getElementById('spf-edit-frame') as HTMLSelectElement | null;
      if (fr) fr.value = 'custom-gen';
      if (st) st.value = cfg.style;
      if (c1) c1.value = cfg.c1;
      if (c2) c2.value = cfg.c2;
      if (sp) sp.value = String(cfg.speed);
      previewLiveCosmetics();
    });

    document.getElementById('spf-edit-form')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const msgEl = document.getElementById('spf-edit-msg');
      const statusText = (document.getElementById('spf-edit-status') as HTMLInputElement | null)?.value.trim() || '';
      const favoriteConsole = (document.getElementById('spf-edit-console') as HTMLSelectElement | null)?.value || '';
      const bannerTheme = (document.getElementById('spf-edit-banner') as HTMLSelectElement | null)?.value || 'classic';
      const profileBg = (document.getElementById('spf-edit-bg') as HTMLSelectElement | null)?.value || 'none';
      const avatarFrame = (document.getElementById('spf-edit-frame') as HTMLSelectElement | null)?.value || 'none';
      const avatarFrameGen = readGenConfig();
      const profileAccent = (document.getElementById('spf-edit-accent') as HTMLSelectElement | null)?.value || 'default';
      const customBgUrl = (document.getElementById('spf-edit-bg-url') as HTMLInputElement | null)?.value.trim() || '';
      const customBannerUrl = (document.getElementById('spf-edit-banner-url') as HTMLInputElement | null)?.value.trim() || '';
      const favTitle = (document.getElementById('spf-edit-favtitle') as HTMLInputElement | null)?.value.trim() || '';
      const favCon = (document.getElementById('spf-edit-favcon') as HTMLInputElement | null)?.value.trim() || '';
      const favNote = (document.getElementById('spf-edit-favnote') as HTMLInputElement | null)?.value.trim() || '';
      const bio = (document.getElementById('spf-edit-bio') as HTMLTextAreaElement | null)?.value.trim() || '';
      try {
        const stV2 = this.profileStudio?.getState();
        const updated = await this.account.updateProfile({
          statusText,
          favoriteConsole,
          bannerTheme: stV2?.bannerTheme ?? bannerTheme,
          profileBg: stV2?.profileBg ?? profileBg,
          miniBg: stV2?.miniBg,
          avatarFrame: stV2?.avatarFrame ?? avatarFrame,
          avatarFrameGen,
          profileAccent: stV2?.profileAccent ?? profileAccent,
          profileTheme: stV2?.profileTheme,
          profileOpacity: stV2?.profileOpacity,
          profileBgBlur: stV2?.profileBgBlur,
          profileBgDim: stV2?.profileBgDim,
          profileBgFit: stV2?.profileBgFit,
          avatarRadius: stV2?.avatarRadius,
          profileTitle: stV2?.profileTitle,
          specialPackId: stV2?.specialPackId,
          commentsPolicy: stV2?.commentsPolicy,
          customBgUrl,
          customBannerUrl,
          mediaCrop: this.editingMediaCrop,
          favoriteGame: { title: favTitle, console: favCon, note: favNote },
          bio,
          avatarDataUrl: this.accountUser?.avatarDataUrl || this.settings.profilePhoto || '',
        });
        this.accountUser = updated;
        if (msgEl) msgEl.textContent = tr(this.settings.lang, 'profSaved');
        document.getElementById('spf-edit-form')?.classList.add('hidden');
        void this.openSteamProfile(updated.id);
      } catch (err: any) {
        if (msgEl) msgEl.textContent = String(err?.message || 'Error');
      }
    });
  }

  private openFriendsDrawer(): void {
    const wrap = document.getElementById('friends-drawer-wrap');
    if (!wrap) return;
    wrap.classList.remove('hidden');
    this.activeChatPeer = null;
    this.p2pChat.setActivePeer('');
    document.getElementById('frd-chat-view')?.classList.add('hidden');
    document.getElementById('frd-list-view')?.classList.toggle('hidden', !this.accountUser);
    document.getElementById('frd-guest-box')?.classList.toggle('hidden', Boolean(this.accountUser));
    void this.renderFriendsDrawer();
  }

  private setAvatarNode(el: HTMLElement | null, photo: string, name: string, crop?: MediaCrop | null): void {
    if (!el) return;
    const resolved = this.account.resolveMediaUrl(photo);
    if (resolved) {
      el.innerHTML = '';
      const img = document.createElement('img');
      img.src = resolved;
      img.alt = '';
      applyCropToImg(img, crop);
      el.appendChild(img);
    } else {
      el.textContent = (name || 'P').slice(0, 2).toUpperCase();
    }
  }

  private async renderFriendsDrawer(): Promise<void> {
    const lang = this.settings.lang;
    const selfName = document.getElementById('frd-self-name');
    const selfSub = document.getElementById('frd-self-sub');
    const selfAv = document.getElementById('frd-self-av');
    const myName = this.accountUser?.username || this.settings.nick || 'Player';
    const myAv = this.accountUser?.avatarDataUrl || this.settings.profilePhoto || '';
    if (selfName) selfName.textContent = myName;
    if (selfSub) {
      selfSub.textContent = this.currentRom
        ? this.currentRom.name.replace(/\.[^.]+$/, '')
        : this.accountUser?.statusText || (this.accountUser ? tr(lang, 'hubOnlineWord') : tr(lang, 'accGuest'));
    }
    this.setAvatarNode(selfAv, myAv, myName);

    const guestBox = document.getElementById('frd-guest-box');
    const listView = document.getElementById('frd-list-view');
    const chatView = document.getElementById('frd-chat-view');
    if (!this.accountUser) {
      guestBox?.classList.remove('hidden');
      listView?.classList.add('hidden');
      chatView?.classList.add('hidden');
      return;
    }
    guestBox?.classList.add('hidden');
    if (!this.activeChatPeer) {
      listView?.classList.remove('hidden');
      chatView?.classList.add('hidden');
    }

    const snap = await this.account.fetchFriends();
    this.latestFriendsList = snap.friends;
    const onlineCount = snap.friends.filter((f) => f.online).length;
    const countPill = document.getElementById('frd-online-count');
    if (countPill) countPill.textContent = `${onlineCount}/${snap.friends.length}`;

    // Incoming requests
    const incSec = document.getElementById('frd-incoming-sec');
    const incList = document.getElementById('frd-incoming-list');
    if (incSec && incList) {
      incSec.classList.toggle('hidden', snap.incoming.length === 0);
      incList.innerHTML = '';
      for (const req of snap.incoming) {
        const row = document.createElement('div');
        row.className = 'frd-row';
        const left = document.createElement('div');
        left.className = 'frd-row-left';
        const av = document.createElement('span');
        av.className = 'frd-av sm';
        this.setAvatarNode(av, req.avatarDataUrl, req.username);
        const info = document.createElement('div');
        info.className = 'frd-row-info';
        info.innerHTML = `<strong>${req.username}</strong><small>${tr(lang, 'frIncomingTitle')}</small>`;
        left.append(av, info);
        left.addEventListener('click', () => void this.openSteamProfile(req.id));
        const acts = document.createElement('div');
        acts.className = 'frd-row-acts';
        const acc = document.createElement('button');
        acc.type = 'button';
        acc.className = 'btn btn-sm btn-accent';
        acc.textContent = tr(lang, 'frAcceptBtn');
        acc.addEventListener('click', async () => {
          await this.account.acceptFriend(req.id);
          await this.renderFriendsDrawer();
          await this.refreshAccountState(false);
        });
        const dec = document.createElement('button');
        dec.type = 'button';
        dec.className = 'btn btn-sm btn-ghost';
        dec.textContent = tr(lang, 'frDeclineBtn');
        dec.addEventListener('click', async () => {
          await this.account.removeFriend(req.id);
          await this.renderFriendsDrawer();
          await this.refreshAccountState(false);
        });
        acts.append(acc, dec);
        row.append(left, acts);
        applyMiniBgToRow(row, req, (u) => this.account.resolveMediaUrl(u));
        this.miniCardHover.bind(row, req);
        incList.appendChild(row);
      }
    }

    // Friends list (online first)
    const fList = document.getElementById('frd-friends-list');
    if (fList) {
      fList.innerHTML = '';
      const sorted = [...this.latestFriendsList].sort((a, b) => Number(b.online) - Number(a.online) || a.username.localeCompare(b.username));
      if (!sorted.length) {
        fList.innerHTML = `<div class="hint" style="padding:8px 2px;">${tr(lang, 'frEmptyList')}</div>`;
      } else {
        for (const f of sorted) {
          const chatViewData = this.p2pChat.getSessionView(f.id, f.username, f.avatarDataUrl);
          const row = document.createElement('div');
          row.className = 'frd-row';

          const left = document.createElement('div');
          left.className = 'frd-row-left';
          const avWrap = document.createElement('div');
          avWrap.className = 'frd-av-wrap';
          const av = document.createElement('span');
          av.className = 'frd-av';
          this.setAvatarNode(av, f.avatarDataUrl, f.username);
          const dot = document.createElement('i');
          dot.className = 'frd-dot' + (f.roomCode ? ' room' : f.online ? ' on' : '');
          avWrap.append(av, dot);

          const info = document.createElement('div');
          info.className = 'frd-row-info';
          const stText = f.roomCode
            ? `${tr(lang, 'frInRoom')}: ${f.roomGame || f.roomCode}`
            : f.online
              ? tr(lang, 'hubOnlineWord')
              : tr(lang, 'connOffline');
          info.innerHTML = `<strong>${f.username}</strong><small>${stText}</small>`;
          left.append(avWrap, info);
          left.addEventListener('click', () => void this.openSteamProfile(f.id));

          const acts = document.createElement('div');
          acts.className = 'frd-row-acts';
          if (chatViewData.unread > 0) {
            const u = document.createElement('span');
            u.className = 'frd-unread-dot';
            u.textContent = String(chatViewData.unread);
            acts.appendChild(u);
          }
          if (f.roomCode) {
            const joinBtn = document.createElement('button');
            joinBtn.type = 'button';
            joinBtn.className = 'btn btn-sm btn-accent';
            joinBtn.textContent = tr(lang, 'lobbyJoinBtn');
            joinBtn.addEventListener('click', () => {
              document.getElementById('friends-drawer-wrap')?.classList.add('hidden');
              if (this.bigPicture?.isActive()) this.bigPicture.exit();
              this.setView('play');
              this.setPanelMode('guest');
              $<HTMLInputElement>('txt-guest-offer-input').value = f.roomCode || '';
              void this.joinWithCode();
            });
            acts.appendChild(joinBtn);
          } else if (f.online && (this.getCurrentHostRoomCode() || this.currentRom)) {
            const invBtn = document.createElement('button');
            invBtn.type = 'button';
            invBtn.className = 'btn btn-sm btn-accent';
            invBtn.textContent = tr(lang, 'btnInvite');
            invBtn.addEventListener('click', () => {
              void this.inviteFriendToPlay(f);
            });
            acts.appendChild(invBtn);
          }
          const chatBtn = document.createElement('button');
          chatBtn.type = 'button';
          chatBtn.className = 'btn btn-sm';
          chatBtn.textContent = tr(lang, 'p2pChatBtn');
          chatBtn.addEventListener('click', () => {
            this.openP2PChatWithFriend(f.id, f.username, f.avatarDataUrl);
          });
          acts.appendChild(chatBtn);

          row.append(left, acts);
          applyMiniBgToRow(row, f, (u) => this.account.resolveMediaUrl(u));
          this.miniCardHover.bind(row, f);
          fList.appendChild(row);
        }
      }
    }
  }

  private openP2PChatWithFriend(peerId: string, username: string, avatarDataUrl = ''): void {
    this.activeChatPeer = { id: peerId, username, avatarDataUrl };
    this.p2pChat.setActivePeer(peerId);
    document.getElementById('friends-drawer-wrap')?.classList.remove('hidden');
    document.getElementById('frd-guest-box')?.classList.add('hidden');
    document.getElementById('frd-list-view')?.classList.add('hidden');
    document.getElementById('frd-chat-view')?.classList.remove('hidden');
    void this.p2pChat.connectToFriend(peerId, username, avatarDataUrl);
    this.renderP2PChatView();
    (document.getElementById('frd-chat-input') as HTMLInputElement | null)?.focus();
  }

  private renderP2PChatView(): void {
    if (!this.activeChatPeer) return;
    const lang = this.settings.lang;
    const view = this.p2pChat.getSessionView(
      this.activeChatPeer.id,
      this.activeChatPeer.username,
      this.activeChatPeer.avatarDataUrl
    );
    const nameEl = document.getElementById('frd-chat-name');
    const avEl = document.getElementById('frd-chat-av');
    const stEl = document.getElementById('frd-chat-state');
    const logEl = document.getElementById('frd-chat-log');
    const typEl = document.getElementById('frd-chat-typing');
    const invBtn = document.getElementById('frd-chat-send-invite');

    if (nameEl) nameEl.textContent = view.peerName;
    this.setAvatarNode(avEl, view.peerAvatar, view.peerName);
    if (stEl) {
      stEl.className = `frd-p2p-pill ${view.state}`;
      stEl.textContent =
        view.state === 'connected'
          ? tr(lang, 'p2pStateConnected')
          : view.state === 'connecting'
            ? tr(lang, 'p2pStateConnecting')
            : view.state === 'offline'
              ? tr(lang, 'p2pStateOffline')
              : tr(lang, 'p2pStateReady');
    }
    invBtn?.classList.toggle('hidden', !(this.getCurrentHostRoomCode() || this.currentRom));
    if (typEl) {
      typEl.classList.toggle('hidden', !view.typing);
      typEl.textContent = `${view.peerName}…`;
    }
    if (logEl) {
      logEl.innerHTML = '';
      if (!view.messages.length) {
        logEl.innerHTML = `<div class="hint" style="text-align:center;margin-top:24px;">${tr(lang, 'p2pEmptyLog')}</div>`;
      } else {
        for (const m of view.messages) {
          const b = document.createElement('div');
          b.className = `frd-msg ${m.from === 'me' ? 'me' : ''}`;
          const tStr = new Date(m.ts).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
          if (m.inviteRoomCode) {
            const p = document.createElement('div');
            p.textContent = `${tr(lang, 'p2pInviteLabel')}: ${m.inviteGame || m.inviteRoomCode}`;
            b.appendChild(p);
            const jBtn = document.createElement('button');
            jBtn.type = 'button';
            jBtn.className = 'btn btn-sm btn-accent frd-msg-inv';
            jBtn.textContent = `${tr(lang, 'lobbyJoinBtn')} (${m.inviteRoomCode})`;
            jBtn.addEventListener('click', () => {
              document.getElementById('friends-drawer-wrap')?.classList.add('hidden');
              if (this.bigPicture?.isActive()) this.bigPicture.exit();
              this.setView('play');
              this.setPanelMode('guest');
              $<HTMLInputElement>('txt-guest-offer-input').value = m.inviteRoomCode!;
              void this.joinWithCode();
            });
            b.appendChild(jBtn);
          } else {
            const p = document.createElement('div');
            p.textContent = m.text;
            b.appendChild(p);
          }
          const sm = document.createElement('small');
          sm.textContent = tStr;
          b.appendChild(sm);
          logEl.appendChild(b);
        }
        logEl.scrollTop = logEl.scrollHeight;
      }
    }
  }

  private async openSteamProfile(userId: string): Promise<void> {
    const modal = document.getElementById('steam-profile-modal');
    if (!modal) return;
    if (this.accountUser?.id && userId === this.accountUser.id) {
      this.flushHighScoresToServer();
    }
    modal.classList.remove('hidden');
    document.getElementById('spf-edit-form')?.classList.add('hidden');

    const profile = await this.account.fetchPublicProfile(userId);
    if (!profile) {
      modal.classList.add('hidden');
      return;
    }
    this.renderSteamProfile(profile);
  }

  private applySteamProfileVisuals(v: {
    bannerTheme?: string;
    profileBg?: string;
    avatarFrame?: string;
    avatarFrameGen?: AvatarFrameGenConfig | null;
    profileAccent?: string;
    profileTheme?: string;
    profileOpacity?: number;
    profileBgBlur?: number;
    profileBgDim?: number;
    profileBgFit?: 'cover' | 'framed';
    avatarRadius?: 'rounded' | 'sharp' | 'circle';
    profileTitle?: string;
    customBgUrl?: string;
    customBannerUrl?: string;
    mediaCrop?: ProfileMediaCrops;
  }): void {
    const card = document.getElementById('spf-card');
    const bgLayer = document.getElementById('spf-bg-layer');
    const avRad = v.avatarRadius === 'sharp' || v.avatarRadius === 'circle' ? v.avatarRadius : 'rounded';
    const bgId = v.profileBg || 'none';
    const frId = v.avatarFrame || 'none';
    if (card) {
      card.dataset.banner = v.bannerTheme || 'classic';
      card.dataset.bg = bgId;
      card.dataset.theme = v.profileTheme || 'default';
      if (typeof v.profileAccent === 'string' && /^#[0-9a-f]{6}$/i.test(v.profileAccent)) {
        card.dataset.accent = 'custom';
        card.style.setProperty('--spf-accent', v.profileAccent);
      } else {
        card.dataset.accent = v.profileAccent || 'default';
        card.style.removeProperty('--spf-accent');
      }
      const op = Number.isFinite(Number(v.profileOpacity)) ? Number(v.profileOpacity) : 82;
      const bl = Number.isFinite(Number(v.profileBgBlur)) ? Number(v.profileBgBlur) : 0;
      const dm = Number.isFinite(Number(v.profileBgDim)) ? Number(v.profileBgDim) : 28;
      card.style.setProperty('--spf-alpha', (Math.max(25, Math.min(98, op)) / 100).toFixed(2));
      card.style.setProperty('--spf-bg-blur', `${Math.max(0, Math.min(12, bl))}px`);
      card.style.setProperty('--spf-bg-dim', (Math.max(0, Math.min(75, dm)) / 100).toFixed(2));
    }
    if (bgLayer) bgLayer.classList.toggle('framed', v.profileBgFit === 'framed');

    const titlePill = document.getElementById('spf-title-pill');
    if (titlePill) {
      const found = PROFILE_TITLES.find((t) => t.id === v.profileTitle);
      const tLbl = found ? found.label : String(v.profileTitle || '');
      titlePill.textContent = tLbl;
      titlePill.classList.toggle('hidden', !tLbl);
    }

    const frameEl = document.getElementById('spf-av-frame');
    if (frameEl) {
      frameEl.dataset.frame = frId;
      frameEl.dataset.radius = avRad;
    }
    const frameArtImg = document.getElementById('spf-frame-art') as HTMLImageElement | null;
    const frameArtUri = PROFILE_FRAME_ART[frId] || '';
    if (frameArtImg) {
      if (frameArtUri) {
        if (frameArtImg.src !== frameArtUri) frameArtImg.src = frameArtUri;
        frameArtImg.classList.remove('hidden');
      } else {
        frameArtImg.removeAttribute('src');
        frameArtImg.classList.add('hidden');
      }
    }

    // Drive 60fps Canvas procedural Banner FX, Frame Bezel Micro-FX & Ambient Weather Overlay
    this.profileFx.attach(
      document.getElementById('spf-banner-canvas') as HTMLCanvasElement | null,
      document.getElementById('spf-frame-canvas') as HTMLCanvasElement | null,
      document.getElementById('spf-bg-canvas') as HTMLCanvasElement | null,
    );
    this.profileFx.configure(v.bannerTheme || 'classic', frId, v.avatarFrameGen || null, bgId, avRad);
    if (!document.getElementById('steam-profile-modal')?.classList.contains('hidden')) {
      this.profileFx.start();
    }

    const bgArt = document.getElementById('spf-bg-art');
    const bgImg = document.getElementById('spf-bg-img') as HTMLImageElement | null;
    const isRasterBg = RASTER_BG_IDS.has(bgId);
    if (bgLayer) bgLayer.classList.toggle('has-raster', isRasterBg);
    if (bgArt && bgImg) {
      const rawBg = this.account.resolveMediaUrl(v.customBgUrl || '');
      const safeBg = bgId === 'custom' && /^(https?:\/\/|data:image\/)/i.test(rawBg) ? rawBg : '';
      if (safeBg) {
        if (bgImg.src !== safeBg) bgImg.src = safeBg;
        applyCropToImg(bgImg, v.mediaCrop?.bg);
        bgArt.classList.remove('raster');
        bgArt.classList.add('active');
      } else if (isRasterBg) {
        const rUrl = this.account.resolveMediaUrl(`/profile-art/bgs/${bgId}.webp`);
        if (bgImg.src !== rUrl) bgImg.src = rUrl;
        bgImg.style.objectPosition = 'center center';
        bgImg.style.transform = '';
        bgArt.classList.add('raster', 'active');
      } else {
        bgImg.removeAttribute('src');
        bgArt.classList.remove('raster', 'active');
      }
    }
    const banEl = document.getElementById('spf-banner');
    const banArt = document.getElementById('spf-banner-art');
    const banImg = document.getElementById('spf-banner-img') as HTMLImageElement | null;
    const banId = v.bannerTheme || 'classic';
    const isRasterBan = RASTER_BANNER_IDS.has(banId);
    if (banEl) banEl.classList.toggle('has-raster', isRasterBan);
    if (banArt && banImg) {
      const rawBan = this.account.resolveMediaUrl(v.customBannerUrl || '');
      const safeBan = banId === 'custom' && /^(https?:\/\/|data:image\/)/i.test(rawBan) ? rawBan : '';
      if (safeBan) {
        if (banImg.src !== safeBan) banImg.src = safeBan;
        applyCropToImg(banImg, v.mediaCrop?.banner);
        banArt.classList.remove('raster');
        banArt.classList.add('active');
      } else if (isRasterBan) {
        const bUrl = this.account.resolveMediaUrl(`/profile-art/banners/${banId}.webp`);
        if (banImg.src !== bUrl) banImg.src = bUrl;
        banImg.style.objectPosition = 'center center';
        banImg.style.transform = '';
        banArt.classList.add('raster', 'active');
      } else {
        banImg.removeAttribute('src');
        banArt.classList.remove('raster', 'active');
      }
    }

    // Spawn lightweight animated CSS particle elements for special animated backgrounds
    const ptHost = document.getElementById('spf-bg-particles');
    if (ptHost) {
      ptHost.innerHTML = '';
      const bg = v.profileBg || 'none';
      let kind = '';
      let count = 0;
      if (bg === 'sakura-breeze') { kind = 'sakura'; count = 18; }
      else if (bg === 'ember-drift') { kind = 'ember'; count = 18; }
      else if (bg === 'cyber-rain') { kind = 'rain'; count = 20; }
      else if (bg === 'golden-vault') { kind = 'gold'; count = 18; }
      for (let i = 0; i < count; i++) {
        const p = document.createElement('span');
        p.className = `spf-pt ${kind}`;
        p.style.left = `${(i * 19 + (i % 3) * 7) % 98}%`;
        p.style.top = kind === 'ember' || kind === 'gold' ? '100%' : '-12%';
        const dur = kind === 'rain' ? 1.8 + (i % 5) * 0.45 : 5.5 + (i % 6) * 1.4;
        const delay = -((i * 0.9) % dur);
        p.style.animationDuration = `${dur.toFixed(2)}s`;
        p.style.animationDelay = `${delay.toFixed(2)}s`;
        ptHost.appendChild(p);
      }
    }
  }

  private renderSteamProfile(p: PublicPlayerProfile): void {
    const lang = this.settings.lang;
    const isSelf = p.friendshipStatus === 'self' || (this.accountUser && this.accountUser.id === p.id);
    const isSupporter = Boolean(p.isSupporter || p.role === 'admin' || p.role === 'vip' || p.role === 'moderator');

    this.editingMediaCrop = {
      avatar: p.mediaCrop?.avatar ? { ...p.mediaCrop.avatar } : { x: 50, y: 50, zoom: 1 },
      banner: p.mediaCrop?.banner ? { ...p.mediaCrop.banner } : { x: 50, y: 50, zoom: 1 },
      bg: p.mediaCrop?.bg ? { ...p.mediaCrop.bg } : { x: 50, y: 50, zoom: 1 },
    };
    this.applySteamProfileVisuals({
      bannerTheme: p.bannerTheme,
      profileBg: p.profileBg,
      avatarFrame: p.avatarFrame,
      avatarFrameGen: p.avatarFrameGen || null,
      profileAccent: p.profileAccent,
      profileTheme: p.profileTheme,
      profileOpacity: p.profileOpacity,
      profileBgBlur: p.profileBgBlur,
      profileBgDim: p.profileBgDim,
      profileBgFit: p.profileBgFit,
      avatarRadius: p.avatarRadius,
      profileTitle: p.profileTitle,
      customBgUrl: p.customBgUrl,
      customBannerUrl: p.customBannerUrl,
      mediaCrop: p.mediaCrop,
    });

    this.setAvatarNode(document.getElementById('spf-avatar'), p.avatarDataUrl, p.username, p.mediaCrop?.avatar);
    const dot = document.getElementById('spf-status-dot');
    if (dot) dot.className = 'spf-dot' + (p.roomCode ? ' room' : p.online || isSelf ? ' on' : '');

    const uEl = document.getElementById('spf-username');
    if (uEl) uEl.textContent = p.username;
    const suppPill = document.getElementById('spf-supporter-pill');
    if (suppPill) suppPill.classList.toggle('hidden', !isSupporter);
    const roleEl = document.getElementById('spf-role-pill');
    if (roleEl) {
      roleEl.textContent = p.role || 'member';
      roleEl.classList.toggle('hidden', !p.role || p.role === 'member');
    }

    const unlockedTrophies = (p.trophies || []).filter((t) => t.unlocked).length;
    const totalTrophies = (p.trophies || []).length;
    const roomsPlayed = p.stats?.roomsPlayed || 0;
    const friendCount = p.stats?.friendCount || 0;
    const threads = p.stats?.forumThreads || 0;
    const consolesPlayed = p.stats?.consolesPlayed || 0;
    const xp = unlockedTrophies * 120 + roomsPlayed * 35 + friendCount * 25 + threads * 40 + (isSupporter ? 250 : 0);
    const level = 1 + Math.floor(xp / 250);
    const pct = Math.round(((xp % 250) / 250) * 100);

    const lvlCircle = document.getElementById('spf-level-circle');
    if (lvlCircle) lvlCircle.textContent = String(level);
    const xpLbl = document.getElementById('spf-xp-lbl');
    if (xpLbl) xpLbl.textContent = `${xp} XP · ${pct}%`;
    const xpFill = document.getElementById('spf-xp-fill');
    if (xpFill) xpFill.style.width = `${Math.max(4, pct)}%`;
    const sinceEl = document.getElementById('spf-member-since');
    if (sinceEl && p.createdAt) {
      sinceEl.textContent = `${tr(lang, 'profMemberSince')}: ${new Date(p.createdAt).toLocaleDateString()}`;
    }

    const stLine = document.getElementById('spf-status-line');
    if (stLine) {
      if (p.roomCode) stLine.textContent = `${tr(lang, 'frInRoom')}: ${p.roomGame || p.roomCode}`;
      else if (p.statusText) stLine.textContent = p.statusText;
      else stLine.textContent = p.online || isSelf ? tr(lang, 'hubOnlineWord') : tr(lang, 'connOffline');
    }

    // Meta chips (favorite console, last seen, supporter)
    const metaEl = document.getElementById('spf-meta-row');
    if (metaEl) {
      metaEl.innerHTML = '';
      if (p.favoriteConsole) {
        const ch = document.createElement('span');
        ch.className = 'spf-meta-chip';
        ch.textContent = `${tr(lang, 'profFavTag')}: ${p.favoriteConsole.toUpperCase()}`;
        metaEl.appendChild(ch);
      }
      if (!p.online && !isSelf && p.lastLoginAt) {
        const ls = document.createElement('span');
        ls.className = 'spf-meta-chip';
        ls.textContent = `${tr(lang, 'profLastOnline')}: ${new Date(p.lastLoginAt).toLocaleDateString()}`;
        metaEl.appendChild(ls);
      }
    }

    // Badges in header & sidebar
    const badgesEl = document.getElementById('spf-badges');
    const sideBadgesSec = document.getElementById('spf-side-badges-sec');
    const sideBadgesEl = document.getElementById('spf-side-badges');
    const allBadges = [
      ...(isSupporter ? [{ id: '_supp', label: tr(lang, 'profSupporterTag'), color: 'gold' }] : []),
      ...(p.customBadges || []),
    ];
    if (badgesEl) {
      badgesEl.innerHTML = '';
      for (const b of allBadges.slice(0, 4)) {
        const sp = document.createElement('span');
        sp.className = 'ps-status-tag';
        sp.textContent = b.label;
        badgesEl.appendChild(sp);
      }
    }
    if (sideBadgesSec && sideBadgesEl) {
      sideBadgesSec.classList.toggle('hidden', allBadges.length === 0);
      sideBadgesEl.innerHTML = '';
      for (const b of allBadges) {
        const sp = document.createElement('span');
        sp.className = 'ps-status-tag';
        sp.textContent = b.label;
        sideBadgesEl.appendChild(sp);
      }
    }

    // Action buttons
    const actsEl = document.getElementById('spf-actions');
    if (actsEl) {
      actsEl.innerHTML = '';
      if (isSelf) {
        const editBtn = document.createElement('button');
        editBtn.type = 'button';
        editBtn.className = 'btn btn-sm btn-accent';
        editBtn.textContent = tr(lang, 'profEditBtn');
        editBtn.addEventListener('click', () => {
          const form = document.getElementById('spf-edit-form');
          form?.classList.toggle('hidden');
          const stInp = document.getElementById('spf-edit-status') as HTMLInputElement | null;
          const conSel = document.getElementById('spf-edit-console') as HTMLSelectElement | null;
          const accSel = document.getElementById('spf-edit-accent') as HTMLSelectElement | null;
          const banSel = document.getElementById('spf-edit-banner') as HTMLSelectElement | null;
          const bgSel = document.getElementById('spf-edit-bg') as HTMLSelectElement | null;
          const frSel = document.getElementById('spf-edit-frame') as HTMLSelectElement | null;
          const bgUrlInp = document.getElementById('spf-edit-bg-url') as HTMLInputElement | null;
          const banUrlInp = document.getElementById('spf-edit-banner-url') as HTMLInputElement | null;
          const favTitle = document.getElementById('spf-edit-favtitle') as HTMLInputElement | null;
          const favCon = document.getElementById('spf-edit-favcon') as HTMLInputElement | null;
          const favNote = document.getElementById('spf-edit-favnote') as HTMLInputElement | null;
          const bioInp = document.getElementById('spf-edit-bio') as HTMLTextAreaElement | null;
          const suppHint = document.getElementById('spf-supporter-hint');
          const urlRow = document.getElementById('spf-custom-urls-row');
          if (stInp) stInp.value = p.statusText || '';
          if (conSel) conSel.value = p.favoriteConsole || '';
          if (accSel) accSel.value = p.profileAccent || 'default';
          if (banSel) banSel.value = p.bannerTheme || 'classic';
          if (bgSel) bgSel.value = p.profileBg || 'none';
          if (frSel) frSel.value = p.avatarFrame || 'none';
          const genBox = document.getElementById('spf-outline-gen-box');
          if (genBox) genBox.classList.toggle('hidden', (p.avatarFrame || 'none') !== 'custom-gen');
          const gStyle = document.getElementById('spf-gen-style') as HTMLSelectElement | null;
          const gC1 = document.getElementById('spf-gen-c1') as HTMLInputElement | null;
          const gC2 = document.getElementById('spf-gen-c2') as HTMLInputElement | null;
          const gSp = document.getElementById('spf-gen-speed') as HTMLInputElement | null;
          if (gStyle) gStyle.value = p.avatarFrameGen?.style || 'orbit-stars';
          if (gC1) gC1.value = p.avatarFrameGen?.c1 || '#ff6b2c';
          if (gC2) gC2.value = p.avatarFrameGen?.c2 || '#22d3ee';
          if (gSp) gSp.value = String(p.avatarFrameGen?.speed || 1);
          if (bgUrlInp) { bgUrlInp.value = p.customBgUrl || ''; bgUrlInp.disabled = !isSupporter; }
          if (banUrlInp) { banUrlInp.value = p.customBannerUrl || ''; banUrlInp.disabled = !isSupporter; }
          if (urlRow) urlRow.style.opacity = isSupporter ? '1' : '0.5';
          if (favTitle) favTitle.value = p.favoriteGame?.title || '';
          if (favCon) favCon.value = p.favoriteGame?.console || '';
          if (favNote) favNote.value = p.favoriteGame?.note || '';
          if (bioInp) bioInp.value = p.bio || '';
          if (suppHint) {
            suppHint.textContent = isSupporter ? tr(lang, 'profSupporterUnlocked') : tr(lang, 'profSupporterLocked');
          }
          // Disable supporter-exclusive select options if not supporter
          const suppBanners = new Set(['gold', 'aurora', 'sakura', 'holo-prism', 'custom']);
          const suppBgs = new Set(['sakura-breeze', 'cyber-rain', 'aurora-waves', 'golden-vault', 'custom']);
          const suppFrames = new Set(['ember-halo', 'holo-prism', 'gold-crown', 'sakura-ring', 'sakura-bloom', 'cyber-circuit', 'pixel-fire', 'electric-arc']);
          if (banSel) Array.from(banSel.options).forEach((o) => { o.disabled = !isSupporter && suppBanners.has(o.value); });
          if (bgSel) Array.from(bgSel.options).forEach((o) => { o.disabled = !isSupporter && suppBgs.has(o.value); });
          if (frSel) Array.from(frSel.options).forEach((o) => { o.disabled = !isSupporter && suppFrames.has(o.value); });
          if (!this.profileStudio) {
            this.profileStudio = new ProfileStudioController(
              (u) => this.account.resolveMediaUrl(u),
              (st) => {
                if (bgSel && Array.from(bgSel.options).some((o) => o.value === st.profileBg)) bgSel.value = st.profileBg;
                if (banSel && Array.from(banSel.options).some((o) => o.value === st.bannerTheme)) banSel.value = st.bannerTheme;
                if (frSel && Array.from(frSel.options).some((o) => o.value === st.avatarFrame)) frSel.value = st.avatarFrame;
                if (accSel && Array.from(accSel.options).some((o) => o.value === st.profileAccent)) accSel.value = st.profileAccent;
                this.applySteamProfileVisuals({
                  bannerTheme: st.bannerTheme,
                  profileBg: st.profileBg,
                  avatarFrame: st.avatarFrame,
                  avatarFrameGen: p.avatarFrameGen || null,
                  profileAccent: st.profileAccent,
                  profileTheme: st.profileTheme,
                  profileOpacity: st.profileOpacity,
                  profileBgBlur: st.profileBgBlur,
                  profileBgDim: st.profileBgDim,
                  profileBgFit: st.profileBgFit,
                  avatarRadius: st.avatarRadius,
                  profileTitle: st.profileTitle,
                  customBgUrl: bgUrlInp?.value.trim() || p.customBgUrl,
                  customBannerUrl: banUrlInp?.value.trim() || p.customBannerUrl,
                  mediaCrop: this.editingMediaCrop,
                });
              },
            );
          }
          this.profileStudio.mount(
            document.getElementById('spf-studio-host'),
            {
              specialPackId: p.specialPackId || '',
              avatarFrame: p.avatarFrame || 'none',
              profileBg: p.profileBg || 'none',
              bannerTheme: p.bannerTheme || 'classic',
              miniBg: p.miniBg || 'none',
              customMiniBgUrl: p.customMiniBgUrl || '',
              profileTheme: p.profileTheme || 'default',
              profileAccent: p.profileAccent || 'default',
              profileOpacity: Number.isFinite(Number(p.profileOpacity)) ? Number(p.profileOpacity) : 82,
              profileBgBlur: Number.isFinite(Number(p.profileBgBlur)) ? Number(p.profileBgBlur) : 0,
              profileBgDim: Number.isFinite(Number(p.profileBgDim)) ? Number(p.profileBgDim) : 28,
              profileBgFit: p.profileBgFit === 'framed' ? 'framed' : 'cover',
              avatarRadius: p.avatarRadius === 'sharp' || p.avatarRadius === 'circle' ? p.avatarRadius : 'rounded',
              profileTitle: p.profileTitle || '',
              commentsPolicy: p.commentsPolicy === 'friends' || p.commentsPolicy === 'off' ? p.commentsPolicy : 'public',
            },
            p.unlockedCosmetics || null,
            this.account.resolveMediaUrl(p.avatarDataUrl || ''),
          );
        });
        actsEl.appendChild(editBtn);
      } else {
        if (p.friendshipStatus === 'friends') {
          const chatBtn = document.createElement('button');
          chatBtn.type = 'button';
          chatBtn.className = 'btn btn-sm btn-accent';
          chatBtn.textContent = tr(lang, 'p2pChatBtn');
          chatBtn.addEventListener('click', () => {
            document.getElementById('steam-profile-modal')?.classList.add('hidden');
            this.openP2PChatWithFriend(p.id, p.username, p.avatarDataUrl);
          });
          actsEl.appendChild(chatBtn);
          if (p.roomCode) {
            const jBtn = document.createElement('button');
            jBtn.type = 'button';
            jBtn.className = 'btn btn-sm';
            jBtn.textContent = tr(lang, 'lobbyJoinBtn');
            jBtn.addEventListener('click', () => {
              document.getElementById('steam-profile-modal')?.classList.add('hidden');
              document.getElementById('friends-drawer-wrap')?.classList.add('hidden');
              if (this.bigPicture?.isActive()) this.bigPicture.exit();
              this.setView('play');
              this.setPanelMode('guest');
              $<HTMLInputElement>('txt-guest-offer-input').value = p.roomCode!;
              void this.joinWithCode();
            });
            actsEl.appendChild(jBtn);
          }
        } else if (p.friendshipStatus === 'none' && this.accountUser) {
          const addBtn = document.createElement('button');
          addBtn.type = 'button';
          addBtn.className = 'btn btn-sm btn-accent';
          addBtn.textContent = tr(lang, 'frAddTitle');
          addBtn.addEventListener('click', async () => {
            await this.account.sendFriendRequest(p.username);
            void this.openSteamProfile(p.id);
          });
          actsEl.appendChild(addBtn);
        }
      }
    }

    // Left Column: Bio Showcase
    const bioSec = document.getElementById('spf-bio-sec');
    const bioEl = document.getElementById('spf-bio');
    if (bioSec && bioEl) {
      bioEl.textContent = p.bio || '';
      bioSec.classList.toggle('hidden', !p.bio);
    }

    // Left Column: Favorite Game Showcase
    const favSec = document.getElementById('spf-favgame-sec');
    const favBody = document.getElementById('spf-favgame-body');
    if (favSec && favBody) {
      const fg = p.favoriteGame;
      const hasFav = Boolean(fg && fg.title);
      favSec.classList.toggle('hidden', !hasFav);
      if (hasFav && fg) {
        favBody.innerHTML = '';
        const badge = document.createElement('div');
        badge.className = 'spf-favgame-badge';
        badge.textContent = (fg.console || p.favoriteConsole || 'RETRO').slice(0, 5);
        const info = document.createElement('div');
        info.className = 'spf-favgame-info';
        const t = document.createElement('strong');
        t.textContent = fg.title;
        info.appendChild(t);
        if (fg.note) {
          const n = document.createElement('p');
          n.textContent = fg.note;
          info.appendChild(n);
        }
        favBody.append(badge, info);
      }
    }

    // Left Column: Arcade High Scores (Contra, Mario, Tetris, etc.)
    const hsSec = document.getElementById('spf-highscores-sec');
    const hsList = document.getElementById('spf-highscores');
    const hsCount = document.getElementById('spf-hs-count');
    if (hsSec && hsList) {
      const serverHs: HighScoreEntry[] = Array.isArray((p as any).highScores)
        ? (p as any).highScores
        : [];
      const localHs = isSelf ? this.getLocalHighScores() : [];
      const mergedAll = this.mergeHighScoreLists(serverHs, localHs, 0);
      if (isSelf && !this.highScoresEqual(localHs, mergedAll)) {
        this.saveLocalHighScores(mergedAll);
        this.saveDiskHighScores(mergedAll);
      }
      const rows = mergedAll.slice(0, 10);
      hsSec.classList.remove('hidden');
      if (hsCount) hsCount.textContent = String(rows.length);
      const resetHsBtn = document.getElementById('btn-spf-hs-reset');
      if (resetHsBtn) {
        resetHsBtn.classList.toggle('hidden', !isSelf || rows.length === 0);
        resetHsBtn.onclick = async () => {
          const now = Date.now();
          this.setHighScoresClearedAt(now);
          try { localStorage.removeItem('mrtcade.highscores.v1'); } catch { }
          this.saveDiskHighScores([], now);
          if (this.account.getToken()) {
            const base = (this.resolveSignalingServerUrl() || 'https://mrtcade.online').replace(/\/+$/, '');
            await fetch(`${base}/api/user/profile`, {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
                Authorization: `Bearer ${this.account.getToken()}`,
              },
              body: JSON.stringify({ clearHighScores: true }),
              keepalive: true,
            }).catch(() => { });
          }
          hsList.innerHTML = '<div class="hint" style="font-size:12px;">High scores cleared! Play Contra, Super Mario Bros., or Tetris to set a new personal best.</div>';
          if (hsCount) hsCount.textContent = '0';
          resetHsBtn.classList.add('hidden');
        };
      }
      hsList.innerHTML = '';
      if (isSelf && mergedAll.length > 0 && this.account.getToken()) {
        void this.flushHighScoresToServer(mergedAll);
      }
      if (rows.length === 0) {
        hsList.innerHTML = '<div class="hint" style="font-size:12px;">No recorded high scores yet — play Contra, Super Mario Bros., or Tetris to record your personal best!</div>';
      }
      for (const r of rows) {
        const div = document.createElement('div');
        div.style.cssText = 'display:flex;align-items:center;justify-content:space-between;padding:7px 10px;border:1px solid var(--line);border-radius:8px;background:rgba(255,255,255,0.02);';
        div.innerHTML = `<div><strong style="font-size:13px;">${r.game}</strong> <span class="hint" style="font-size:11px;margin-left:6px;">${String(r.consoleType || 'NES').toUpperCase()}</span></div><span class="mono" style="font-weight:800;color:var(--signal);">${Number(r.score).toLocaleString()} pts</span>`;
        hsList.appendChild(div);
      }
    }

    // Left Column: Trophy Showcase + Category Filters + Search (250 Achievements)
    const progEl = document.getElementById('spf-trophy-prog');
    const fillEl = document.getElementById('spf-trophy-fill');
    if (progEl) progEl.textContent = `${unlockedTrophies} / ${totalTrophies}`;
    if (fillEl) fillEl.style.width = `${totalTrophies > 0 ? Math.round((unlockedTrophies / totalTrophies) * 100) : 0}%`;
    const trEl = document.getElementById('spf-trophies');
    const catsEl = document.getElementById('spf-tr-cats');
    const searchEl = document.getElementById('spf-tr-search') as HTMLInputElement | null;
    const moreBtn = document.getElementById('spf-tr-more');
    if (trEl) {
      const allTrophies: Array<any> = [...(p.trophies || [])].sort((a, b) => Number(b.unlocked) - Number(a.unlocked));
      const catDefs = [
        { id: 'all', label: `All (${allTrophies.length})` },
        { id: 'unlocked', label: `Unlocked (${unlockedTrophies})` },
        { id: 'core', label: 'Core' },
        { id: 'skill', label: 'Skill & RAM' },
        { id: 'secret', label: 'Secrets' },
        { id: 'nes', label: 'NES' },
        { id: 'snes', label: 'SNES' },
        { id: 'gba', label: 'GBA' },
        { id: 'sega', label: 'Sega' },
        { id: 'ps1', label: 'PS1' },
        { id: 'ps2xbox', label: 'PS2/Xbox' },
        { id: 'arcade', label: 'Arcade' },
        { id: 'flash', label: 'Flash' },
        { id: 'mashup', label: 'Mashups' },
      ];
      let activeCat = 'all';
      let showAll = false;
      const renderTrophies = () => {
        const q = (searchEl?.value || '').trim().toLowerCase();
        const filtered = allTrophies.filter((t) => {
          if (activeCat === 'unlocked' && !t.unlocked) return false;
          if (activeCat !== 'all' && activeCat !== 'unlocked' && t.category !== activeCat) return false;
          if (q && !String(t.name || '').toLowerCase().includes(q) && !String(t.desc || '').toLowerCase().includes(q)) return false;
          return true;
        });
        const limit = showAll || q ? filtered.length : 24;
        trEl.innerHTML = '';
        for (const t of filtered.slice(0, limit)) {
          const div = document.createElement('div');
          div.className = `spf-trophy tier-${t.tier || 'bronze'} ${t.unlocked ? '' : 'locked'}`;
          div.innerHTML = `<span class="spf-trophy-ico">${renderAchievementSymbol(t.id, t.icon, 20)}</span><div><strong>${t.name}</strong><small>${t.desc}</small></div>`;
          trEl.appendChild(div);
        }
        if (moreBtn) {
          const remaining = filtered.length - limit;
          moreBtn.classList.toggle('hidden', remaining <= 0);
          moreBtn.textContent = `Show All ${filtered.length} Achievements (+${remaining} more)`;
        }
      };
      if (catsEl) {
        catsEl.innerHTML = '';
        for (const c of catDefs) {
          const b = document.createElement('button');
          b.type = 'button';
          b.className = 'spf-tr-cat' + (c.id === activeCat ? ' active' : '');
          b.textContent = c.label;
          b.addEventListener('click', () => {
            activeCat = c.id;
            showAll = false;
            catsEl.querySelectorAll('.spf-tr-cat').forEach((n) => n.classList.remove('active'));
            b.classList.add('active');
            renderTrophies();
          });
          catsEl.appendChild(b);
        }
      }
      if (searchEl) {
        searchEl.value = '';
        searchEl.oninput = () => renderTrophies();
      }
      if (moreBtn) {
        moreBtn.onclick = () => {
          showAll = true;
          renderTrophies();
        };
      }
      renderTrophies();
    }

    // Left Column: Total Time Played per Game (aggregated across all lobbies + local ROM cache + Steam hours)
    const recEl = document.getElementById('spf-recent');
    const recCount = document.getElementById('spf-recent-count');
    if (recEl) {
      recEl.innerHTML = '';
      const rows = this.aggregateGamePlaytimes(
        (p.recentRooms || []).map((r) => ({
          romName: r.romName || r.code || 'Netplay Game',
          system: r.system || 'NET',
          durationSec: r.durationSec || 0,
          closedAt: r.closedAt || 0,
        })),
        Boolean(isSelf)
      );
      if (recCount) recCount.textContent = rows.length ? String(rows.length) : '';
      if (!rows.length) {
        recEl.innerHTML = `<div class="hint">${tr(lang, 'frEmptyHistory')}</div>`;
      } else {
        for (const r of rows.slice(0, 10)) {
          const row = document.createElement('div');
          row.className = 'spf-rec-row';
          const left = document.createElement('span');
          const tag = document.createElement('span');
          tag.className = 'spf-rec-tag';
          tag.textContent = r.tag;
          left.append(tag, document.createTextNode(r.title));
          const sm = document.createElement('small');
          sm.textContent = r.meta;
          row.append(left, sm);
          recEl.appendChild(row);
        }
      }
    }

    // Left Column: Community Forum Posts
    const postsSec = document.getElementById('spf-posts-sec');
    const postsEl = document.getElementById('spf-posts');
    const postsCount = document.getElementById('spf-posts-count');
    const sharedPosts = p.sharedThreads || [];
    if (postsSec && postsEl) {
      postsSec.classList.toggle('hidden', sharedPosts.length === 0);
      if (postsCount) postsCount.textContent = String(sharedPosts.length);
      postsEl.innerHTML = '';
      for (const th of sharedPosts.slice(0, 6)) {
        const row = document.createElement('div');
        row.className = 'spf-rec-row';
        const left = document.createElement('span');
        const tag = document.createElement('span');
        tag.className = 'spf-rec-tag';
        tag.textContent = (th.systemTag || th.category || 'FORUM').toUpperCase();
        left.append(tag, document.createTextNode(th.title));
        const sm = document.createElement('small');
        sm.textContent = new Date(th.createdAt).toLocaleDateString();
        row.append(left, sm);
        postsEl.appendChild(row);
      }
    }

    // Right Sidebar: Live Online / In-Room Status Card
    const liveCard = document.getElementById('spf-live-card');
    if (liveCard) {
      liveCard.innerHTML = '';
      const st = document.createElement('div');
      st.className = 'spf-live-state' + (p.roomCode ? ' room' : p.online || isSelf ? ' on' : '');
      st.textContent = p.roomCode
        ? `${tr(lang, 'frInRoom')}`
        : p.online || isSelf
          ? tr(lang, 'hubOnlineWord')
          : tr(lang, 'connOffline');
      const sub = document.createElement('div');
      sub.className = 'spf-live-sub';
      sub.textContent = p.roomCode
        ? `${p.roomGame || p.roomCode}`
        : p.statusText || (p.lastLoginAt ? `${tr(lang, 'profLastOnline')}: ${new Date(p.lastLoginAt).toLocaleDateString()}` : 'mrtcade.online');
      liveCard.append(st, sub);
    }

    // Right Sidebar: 6-Stat Summary Grid
    const statsEl = document.getElementById('spf-stats');
    if (statsEl) {
      statsEl.innerHTML = `
        <div class="spf-stat"><b>${level}</b><span>${tr(lang, 'profStatLevel')}</span></div>
        <div class="spf-stat"><b>${unlockedTrophies}/${totalTrophies}</b><span>${tr(lang, 'profStatTrophies')}</span></div>
        <div class="spf-stat"><b>${roomsPlayed}</b><span>${tr(lang, 'profStatRooms')}</span></div>
        <div class="spf-stat"><b>${friendCount}</b><span>${tr(lang, 'tabFriends')}</span></div>
        <div class="spf-stat"><b>${consolesPlayed}</b><span>${tr(lang, 'profStatConsoles')}</span></div>
        <div class="spf-stat"><b>${threads}</b><span>${tr(lang, 'profStatPosts')}</span></div>
      `;
    }

    // Right Sidebar: Clickable Friends Preview Grid (browse friends' Steam profiles!)
    const frCountEl = document.getElementById('spf-friends-count');
    if (frCountEl) frCountEl.textContent = String(friendCount);
    const frPrevEl = document.getElementById('spf-friends-preview');
    if (frPrevEl) {
      frPrevEl.innerHTML = '';
      const list = p.friendsPreview || [];
      if (!list.length) {
        frPrevEl.innerHTML = `<div class="hint">${tr(lang, 'frEmptyList')}</div>`;
      } else {
        for (const f of list) {
          const btn = document.createElement('button');
          btn.type = 'button';
          btn.className = 'spf-fr-mini';
          const avWrap = document.createElement('div');
          avWrap.className = 'frd-av-wrap';
          const av = document.createElement('span');
          av.className = 'frd-av sm';
          this.setAvatarNode(av, f.avatarDataUrl, f.username);
          const d = document.createElement('i');
          d.className = 'frd-dot' + (f.online ? ' on' : '');
          avWrap.append(av, d);
          const info = document.createElement('div');
          info.className = 'spf-fr-mini-info';
          info.innerHTML = `<strong>${f.username}</strong><small>${f.roomGame || (f.online ? tr(lang, 'hubOnlineWord') : tr(lang, 'connOffline'))}</small>`;
          btn.append(avWrap, info);
          btn.addEventListener('click', () => void this.openSteamProfile(f.id));
          frPrevEl.appendChild(btn);
        }
      }
    }

    // Live Profile Comments Wall (XSS-safe textContent rendering + policy enforcement)
    const cmtList = Array.isArray(p.comments) ? [...p.comments] : [];
    const pol = p.commentsPolicy || 'public';
    const meId = this.accountUser?.id || '';
    const isAdmin = this.accountUser?.role === 'admin';
    const canPostCmt = Boolean(meId && (isSelf || isAdmin || pol === 'public' || (pol === 'friends' && p.friendshipStatus === 'friends')));
    const renderCmts = () => {
      renderProfileComments({
        container: document.getElementById('spf-comments-sec'),
        comments: cmtList,
        profileOwnerId: p.id,
        currentUserId: meId,
        isAdmin,
        canPost: canPostCmt,
        policyNote: !meId ? 'Sign in to leave a comment.' : pol === 'off' ? 'Comments are disabled on this profile.' : pol === 'friends' ? 'Only friends can leave comments.' : '',
        onPost: async (txt) => {
          const added = await this.account.postProfileComment(p.id, txt);
          cmtList.unshift(added);
          renderCmts();
        },
        onDelete: async (cid) => {
          await this.account.deleteProfileComment(p.id, cid);
          const idx = cmtList.findIndex((x) => x.id === cid);
          if (idx >= 0) cmtList.splice(idx, 1);
          renderCmts();
        },
      });
    };
    renderCmts();
  }

  private renderAccountUi(): void {
    const guestEl = document.getElementById('app-acc-guest');
    const signedEl = document.getElementById('app-acc-signed');
    const pill = document.getElementById('app-acc-pill');
    const frOut = document.getElementById('app-fr-logged-out');
    const frIn = document.getElementById('app-fr-logged-in');
    if (!guestEl || !signedEl) return;

    if (this.accountUser) {
      guestEl.classList.add('hidden');
      signedEl.classList.remove('hidden');
      frOut?.classList.add('hidden');
      frIn?.classList.remove('hidden');
      if (pill) { pill.textContent = tr(this.settings.lang, 'connConnected'); pill.classList.add('online'); }
      const nm = document.getElementById('app-acc-name');
      const em = document.getElementById('app-acc-email');
      if (nm) nm.textContent = this.accountUser.username;
      if (em) em.textContent = `${this.accountUser.email}${this.accountUser.twoFactorEnabled ? ' · 2FA' : ''}`;
      const bd = document.getElementById('app-acc-badges');
      if (bd) {
        bd.innerHTML = '';
        const list = this.accountUser.customBadges || [];
        for (const b of list) {
          const sp = document.createElement('span');
          sp.className = 'ps-status-tag';
          sp.textContent = b.label;
          bd.appendChild(sp);
        }
      }
      const trEl = document.getElementById('app-acc-trophies');
      if (trEl) {
        const unlocked = this.accountTrophies.filter((t) => t.unlocked);
        trEl.innerHTML = '';
        if (!unlocked.length) {
          trEl.innerHTML = `<span class="hint">${tr(this.settings.lang, 'accNoTrophies')}</span>`;
        } else {
          for (const t of unlocked) {
            const chip = document.createElement('span');
            chip.className = 'ps-trophy-chip';
            chip.title = t.desc;
            const ico = document.createElement('span');
            ico.className = 'ps-trophy-ico';
            ico.innerHTML = renderAchievementSymbol(t.id, t.icon, 14);
            const lbl = document.createElement('span');
            lbl.textContent = t.name;
            chip.append(ico, lbl);
            trEl.appendChild(chip);
          }
        }
      }
    } else {
      guestEl.classList.remove('hidden');
      signedEl.classList.add('hidden');
      frOut?.classList.remove('hidden');
      frIn?.classList.add('hidden');
      if (pill) { pill.textContent = tr(this.settings.lang, 'accGuest'); pill.classList.remove('online'); }
    }
  }

  private async renderAppFriendsPanel(): Promise<void> {
    this.renderAccountUi();
    if (!this.accountUser) return;
    const incWrap = document.getElementById('app-fr-incoming-wrap');
    const incEl = document.getElementById('app-fr-incoming');
    const listEl = document.getElementById('app-fr-list');
    const histEl = document.getElementById('app-room-history');
    if (!incEl || !listEl || !histEl) return;

    const makeAv = (avUrl: string, name: string): HTMLElement => {
      const box = document.createElement('span');
      box.className = 'ps-fr-av';
      if (avUrl) {
        const im = document.createElement('img');
        im.src = avUrl;
        im.alt = name;
        box.appendChild(im);
      } else {
        box.textContent = (name || '?').slice(0, 2).toUpperCase();
      }
      return box;
    };

    try {
      const snap = await this.account.fetchFriends();
      incEl.innerHTML = '';
      if (incWrap) incWrap.classList.toggle('hidden', snap.incoming.length === 0);
      for (const p of snap.incoming) {
        const row = document.createElement('div');
        row.className = 'ps-fr-row';
        const peer = document.createElement('div');
        peer.className = 'ps-fr-peer';
        peer.append(makeAv(p.avatarDataUrl, p.username));
        const nm = document.createElement('span');
        nm.className = 'ps-fr-name';
        nm.textContent = p.username;
        peer.appendChild(nm);

        const acts = document.createElement('div');
        acts.style.display = 'flex';
        acts.style.gap = '6px';
        const accBtn = document.createElement('button');
        accBtn.type = 'button';
        accBtn.className = 'btn btn-sm btn-accent';
        accBtn.textContent = tr(this.settings.lang, 'frAcceptBtn');
        accBtn.addEventListener('click', async () => {
          await this.account.acceptFriend(p.id);
          await this.renderAppFriendsPanel();
          await this.refreshAccountState(false);
        });
        const decBtn = document.createElement('button');
        decBtn.type = 'button';
        decBtn.className = 'btn btn-sm btn-ghost';
        decBtn.textContent = tr(this.settings.lang, 'frDeclineBtn');
        decBtn.addEventListener('click', async () => {
          await this.account.removeFriend(p.id);
          await this.renderAppFriendsPanel();
          await this.refreshAccountState(false);
        });
        acts.append(accBtn, decBtn);
        row.append(peer, acts);
        incEl.appendChild(row);
      }

      listEl.innerHTML = '';
      if (!snap.friends.length) {
        listEl.innerHTML = `<div class="hint">${tr(this.settings.lang, 'frEmptyList')}</div>`;
      } else {
        for (const p of snap.friends) {
          const row = document.createElement('div');
          row.className = 'ps-fr-row';
          const peer = document.createElement('div');
          peer.className = 'ps-fr-peer';
          peer.append(makeAv(p.avatarDataUrl, p.username));
          const info = document.createElement('div');
          const nm = document.createElement('span');
          nm.className = 'ps-fr-name';
          nm.textContent = p.username;
          const sub = document.createElement('span');
          sub.className = 'ps-fr-sub' + (p.online ? ' on' : '');
          sub.textContent = p.roomCode
            ? `${tr(this.settings.lang, 'frInRoom')}: ${p.roomCode} (${p.roomGame || 'Game'})`
            : p.online
              ? tr(this.settings.lang, 'hubOnlineWord')
              : tr(this.settings.lang, 'connOffline');
          info.append(nm, sub);
          peer.appendChild(info);

          const acts = document.createElement('div');
          acts.style.display = 'flex';
          acts.style.gap = '6px';
          if (p.roomCode) {
            const joinBtn = document.createElement('button');
            joinBtn.type = 'button';
            joinBtn.className = 'btn btn-sm btn-accent';
            joinBtn.textContent = tr(this.settings.lang, 'joinBtn');
            joinBtn.addEventListener('click', () => {
              this.dialog.close();
              this.setView('play');
              if (document.body.classList.contains('is-mobile')) {
                this.settings.cinemaFocus = true;
                this.applyDisplay();
              }
              this.setPanelMode('guest');
              $<HTMLInputElement>('txt-guest-offer-input').value = p.roomCode!;
              void this.joinWithCode();
            });
            acts.appendChild(joinBtn);
          }
          const remBtn = document.createElement('button');
          remBtn.type = 'button';
          remBtn.className = 'btn btn-sm btn-ghost';
          remBtn.textContent = tr(this.settings.lang, 'libKeyRemoveBtn');
          remBtn.addEventListener('click', async () => {
            await this.account.removeFriend(p.id);
            await this.renderAppFriendsPanel();
          });
          acts.appendChild(remBtn);
          row.append(peer, acts);
          listEl.appendChild(row);
        }
      }

      const hist = await this.account.fetchRoomHistory();
      histEl.innerHTML = '';
      const aggregated = this.aggregateGamePlaytimes(
        hist.map((h) => ({
          romName: h.romName || h.roomCode || 'Netplay Game',
          system: h.consoleType || 'NET',
          durationSec: h.durationSec || 0,
          closedAt: h.closedAt || 0,
        })),
        true
      );
      if (!aggregated.length) {
        histEl.innerHTML = `<div class="hint">${tr(this.settings.lang, 'frEmptyHistory')}</div>`;
      } else {
        for (const item of aggregated.slice(0, 12)) {
          const row = document.createElement('div');
          row.className = 'ps-fr-row';
          const info = document.createElement('div');
          const nm = document.createElement('span');
          nm.className = 'ps-fr-name';
          nm.textContent = item.title;
          const sb = document.createElement('span');
          sb.className = 'ps-fr-sub';
          sb.textContent = `${item.tag} · ${item.meta}`;
          info.append(nm, sb);
          const right = document.createElement('span');
          right.className = 'ps-status-tag';
          right.textContent = item.lastPlayedAt ? new Date(item.lastPlayedAt).toLocaleDateString() : item.tag;
          row.append(info, right);
          histEl.appendChild(row);
        }
      }
    } catch {
      listEl.innerHTML = `<div class="hint">${tr(this.settings.lang, 'frLoadErr')}</div>`;
    }
  }

  /**
   * Aggregates per-lobby room entries into total playtime per game (e.g. all Contra sessions combined)
   * and merges local ROM cache playtime + Steam localconfig.vdf hours for the active user.
   */
  private aggregateGamePlaytimes(
    rooms: Array<{ romName: string; system?: string; durationSec?: number; closedAt?: number }>,
    includeLocalAndSteam: boolean
  ): Array<{ title: string; tag: string; totalSec: number; lastPlayedAt: number; meta: string }> {
    const cleanTitle = (raw: string) =>
      String(raw || '')
        .replace(/\.(nes|sfc|smc|gba|gb|gbc|md|gen|smd|chd|pbp|iso|bin|cue|swf|xex|nsp|xci|rvz|wbfs|exe|html)$/i, '')
        .replace(/\s+/g, ' ')
        .trim();
    const normGameKey = (raw: string) =>
      cleanTitle(raw)
        .replace(/\s*\([^)]*\)/g, '')
        .replace(/\s*\[[^\]]*\]/g, '')
        .replace(/[^a-z0-9]+/gi, ' ')
        .trim()
        .toLowerCase();

    const byKey = new Map<
      string,
      { title: string; tag: string; lobbySec: number; localSec: number; lastPlayedAt: number }
    >();

    for (const r of rooms) {
      const title = cleanTitle(r.romName) || 'Netplay Game';
      const key = normGameKey(title) || title.toLowerCase();
      const dur = Math.max(0, Number(r.durationSec || 0));
      const ts = Number(r.closedAt || 0);
      const sysTag = (r.system || 'NET').toUpperCase();
      const cur = byKey.get(key);
      if (cur) {
        cur.lobbySec += dur;
        if (ts > cur.lastPlayedAt) cur.lastPlayedAt = ts;
        if (cur.tag === 'NET' && sysTag !== 'NET') cur.tag = sysTag;
      } else {
        byKey.set(key, { title, tag: sysTag, lobbySec: dur, localSec: 0, lastPlayedAt: ts });
      }
    }

    if (includeLocalAndSteam) {
      for (const g of this.cachedHubGames) {
        const title = cleanTitle(g.displayTitle || g.name);
        if (!title) continue;
        const key = normGameKey(title) || title.toLowerCase();
        const pt = Math.max(0, Number(g.playTimeSec || 0));
        const ts = Number(g.lastPlayedAt || g.savedAt || 0);
        const tag = g.consoleType.toUpperCase();
        const cur = byKey.get(key);
        if (cur) {
          cur.localSec += pt;
          if (ts > cur.lastPlayedAt) cur.lastPlayedAt = ts;
          if (tag) cur.tag = tag;
        } else if (pt > 0) {
          byKey.set(key, { title, tag, lobbySec: 0, localSec: pt, lastPlayedAt: ts });
        }
      }

      for (const g of this.station.state.games) {
        // Keep Steam hours in Library only — do not show Steam hours inside player profiles
        if (g.steamAppId) continue;
        const pt = this.station.getEffectivePlaytime(g.id);
        if (pt <= 0) continue;
        const title = cleanTitle(g.title);
        if (!title) continue;
        const key = normGameKey(title) || title.toLowerCase();
        const ts = Number(this.station.state.lastPlayedAt[g.id] || 0);
        const tag = g.system.toUpperCase();
        const cur = byKey.get(key);
        if (cur) {
          cur.localSec = Math.max(cur.localSec, pt);
          if (ts > cur.lastPlayedAt) cur.lastPlayedAt = ts;
        } else {
          byKey.set(key, { title, tag, lobbySec: 0, localSec: pt, lastPlayedAt: ts });
        }
      }
    }

    const out = Array.from(byKey.values()).map((v) => {
      const totalSec = Math.max(v.lobbySec, v.localSec);
      return {
        title: v.title,
        tag: v.tag,
        totalSec,
        lastPlayedAt: v.lastPlayedAt,
        meta: formatPlaytime(totalSec),
      };
    });

    out.sort((a, b) => {
      // Prioritize games with higher total playtime while keeping recently played games surfaced
      if (b.totalSec !== a.totalSec) return b.totalSec - a.totalSec;
      return b.lastPlayedAt - a.lastPlayedAt;
    });
    return out;
  }

  // =========================================================================
  // Big Picture Opening Effects & Open-Source Community Intro SDK (.json)
  // =========================================================================
  private populateIntroSelect(): void {
    const sel = document.getElementById('s-bp-bootstyle') as HTMLSelectElement | null;
    if (!sel) return;
    const ex = bpExtra(this.settings.lang);
    const opts = getAllIntroOptions({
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
    const current =
      this.settings.bpBootStyle === 'steam-pulse' || this.settings.bpBootStyle === 'mario-kingdom'
        ? 'neon-core'
        : this.settings.bpBootStyle || 'neon-core';
    sel.innerHTML = '';
    for (const o of opts) {
      const opt = document.createElement('option');
      opt.value = o.id;
      opt.textContent = o.isCustom ? `${o.name}` : o.name;
      sel.appendChild(opt);
    }
    if (opts.some((o) => o.id === current)) {
      sel.value = current;
    } else {
      sel.value = 'neon-core';
      this.settings.bpBootStyle = 'neon-core';
    }
    const delBtn = document.getElementById('btn-delete-intro');
    if (delBtn) delBtn.classList.toggle('hidden', !sel.value.startsWith('custom:'));
  }

  private bindIntroControls(): void {
    const sel = document.getElementById('s-bp-bootstyle') as HTMLSelectElement | null;
    const fileInput = document.getElementById('intro-file-input') as HTMLInputElement | null;
    const statusEl = document.getElementById('intro-status');
    const delBtn = document.getElementById('btn-delete-intro');

    // Mobile drill-down back button & contextual help bar (works in Desktop + Big Picture)
    document.getElementById('btn-ps-back')?.addEventListener('click', () => {
      this.psDlg.classList.remove('mobile-detail');
    });
    this.psDlg.addEventListener('mouseover', (ev) => {
      const field = (ev.target as HTMLElement | null)?.closest?.('.field');
      const helpEl = document.getElementById('ps-help-text');
      if (!helpEl) return;
      const hint = field?.querySelector('.hint')?.textContent?.trim();
      if (hint) helpEl.textContent = hint;
    });
    this.psDlg.addEventListener('focusin', (ev) => {
      const field = (ev.target as HTMLElement | null)?.closest?.('.field');
      const helpEl = document.getElementById('ps-help-text');
      if (!helpEl) return;
      const hint = field?.querySelector('.hint')?.textContent?.trim();
      if (hint) helpEl.textContent = hint;
    });

    sel?.addEventListener('change', () => {
      if (delBtn) delBtn.classList.toggle('hidden', !sel.value.startsWith('custom:'));
    });

    document.getElementById('btn-preview-intro')?.addEventListener('click', () => {
      const styleId = sel?.value || this.settings.bpBootStyle || 'neon-core';
      const reopenDialog = this.dialog.open;
      if (reopenDialog) this.dialog.close();
      this.bigPicture?.previewIntro(styleId);
      if (reopenDialog) {
        const checkDone = window.setInterval(() => {
          const bootEl = document.getElementById('bp-boot');
          if (!bootEl || bootEl.classList.contains('hidden')) {
            window.clearInterval(checkDone);
            if (!this.dialog.open && !this.bigPicture?.isActive()) {
              this.dialog.showModal();
            }
          }
        }, 180);
      }
    });

    document.getElementById('btn-import-intro')?.addEventListener('click', () => {
      fileInput?.click();
    });

    fileInput?.addEventListener('change', async () => {
      const f = fileInput.files?.[0];
      fileInput.value = '';
      if (!f) return;
      if (f.size > 4 * 1024 * 1024) {
        if (statusEl) statusEl.textContent = tr(this.settings.lang, 'introTooLarge');
        return;
      }
      try {
        const pack = await parseIntroUploadFile(f);
        saveCustomIntro(pack);
        this.settings.bpBootStyle = `custom:${pack.id}`;
        saveSettings(this.settings);
        this.populateIntroSelect();
        if (statusEl) statusEl.textContent = `${tr(this.settings.lang, 'introImported')}: ${pack.name}`;
        const reopenDialog = this.dialog.open;
        if (reopenDialog) this.dialog.close();
        this.bigPicture?.previewIntro(this.settings.bpBootStyle);
        if (reopenDialog) {
          const checkDone = window.setInterval(() => {
            const bootEl = document.getElementById('bp-boot');
            if (!bootEl || bootEl.classList.contains('hidden')) {
              window.clearInterval(checkDone);
              if (!this.dialog.open && !this.bigPicture?.isActive()) {
                this.dialog.showModal();
              }
            }
          }, 180);
        }
      } catch (err: any) {
        if (statusEl) statusEl.textContent = `${tr(this.settings.lang, 'introInvalid')}: ${err?.message || err}`;
      }
    });

    document.getElementById('btn-export-intro-tpl')?.addEventListener('click', () => {
      const tpl = createStarterIntroTemplate();
      const blob = new Blob([JSON.stringify(tpl, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'my-custom-intro.mrtcade-intro.json';
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1500);
    });

    delBtn?.addEventListener('click', () => {
      const cur = sel?.value || '';
      if (!cur.startsWith('custom:')) return;
      deleteCustomIntro(cur);
      this.settings.bpBootStyle = 'neon-core';
      saveSettings(this.settings);
      this.populateIntroSelect();
      if (statusEl) statusEl.textContent = tr(this.settings.lang, 'introDeleted');
    });
  }

  // =========================================================================
  // Custom Library Keys & Open-Source Community Relay Libraries
  // =========================================================================
  private findMountedLibraryByMode(mode: string): ResolvedLibraryCollection | null {
    if (!mode.startsWith('key:')) return null;
    const raw = mode.slice(4);
    const at = raw.indexOf('@');
    const key = (at >= 0 ? raw.slice(0, at) : raw).toLowerCase();
    const srv = at >= 0 ? raw.slice(at + 1) : '';
    return (
      this.mountedLibraries.find(
        (c) => c.key.toLowerCase() === key && (c.serverUrl || '') === srv,
      ) || null
    );
  }

  private getLibraryKeysUpdatedAt(): number {
    try {
      return Number(localStorage.getItem('mrtcade.libraryKeys.updatedAt.v1') || '0') || 0;
    } catch {
      return 0;
    }
  }

  private setLibraryKeysUpdatedAt(ts: number): void {
    try {
      localStorage.setItem('mrtcade.libraryKeys.updatedAt.v1', String(Math.max(0, Math.floor(ts))));
    } catch {}
  }

  private libraryKeysEqual(a: SavedLibraryKey[], b: SavedLibraryKey[]): boolean {
    if (a.length !== b.length) return false;
    const toSet = (list: SavedLibraryKey[]) =>
      new Set(list.map((k) => `${k.key.toLowerCase()}@${(k.serverUrl || '').toLowerCase()}`));
    const sa = toSet(a);
    const sb = toSet(b);
    if (sa.size !== sb.size) return false;
    for (const id of sa) if (!sb.has(id)) return false;
    return true;
  }

  private mergeLibraryKeyLists(a: SavedLibraryKey[], b: SavedLibraryKey[]): SavedLibraryKey[] {
    const map = new Map<string, SavedLibraryKey>();
    for (const item of [...a, ...b]) {
      if (!item || typeof item.key !== 'string' || !item.key.trim()) continue;
      const key = item.key.trim();
      const serverUrl = (item.serverUrl || '').trim();
      const id = `${key.toLowerCase()}@${serverUrl.toLowerCase()}`;
      const prev = map.get(id);
      if (!prev || (Number(item.addedAt) || 0) >= (Number(prev.addedAt) || 0)) {
        map.set(id, { ...item, key, serverUrl, addedAt: Number(item.addedAt) || Date.now() });
      }
    }
    return Array.from(map.values()).slice(0, 40);
  }

  private async pushLibraryKeysToAccount(): Promise<void> {
    if (!this.account.getToken()) return;
    try {
      const res = await this.account.syncLibraryKeys(this.settings.libraryKeys || []);
      this.setLibraryKeysUpdatedAt(res.libraryKeysUpdatedAt);
    } catch {}
  }

  private syncLibraryKeysWithAccount(serverKeys?: SavedLibraryKey[], serverUpdatedAt?: number): void {
    const server = Array.isArray(serverKeys) ? serverKeys : [];
    const srvAt = Number(serverUpdatedAt) || 0;
    const local = Array.isArray(this.settings.libraryKeys) ? this.settings.libraryKeys : [];
    const locAt = this.getLibraryKeysUpdatedAt();
    if (srvAt === 0) {
      if (local.length > 0) {
        this.setLibraryKeysUpdatedAt(Date.now());
        void this.pushLibraryKeysToAccount();
      }
      return;
    }
    if (locAt === 0 && local.length > 0) {
      const merged = this.mergeLibraryKeyLists(local, server);
      const localChanged = !this.libraryKeysEqual(local, merged);
      const serverNeedsPush = !this.libraryKeysEqual(server, merged);
      if (localChanged) {
        this.settings.libraryKeys = merged;
        saveSettings(this.settings);
      }
      this.setLibraryKeysUpdatedAt(serverNeedsPush ? Date.now() : srvAt);
      if (serverNeedsPush) void this.pushLibraryKeysToAccount();
      if (localChanged) void this.hydrateLibraryKeys();
      return;
    }
    if (srvAt > locAt) {
      const changed = !this.libraryKeysEqual(local, server);
      if (changed) {
        this.settings.libraryKeys = server.map((k) => ({ ...k }));
        saveSettings(this.settings);
      }
      this.setLibraryKeysUpdatedAt(srvAt);
      if (changed) void this.hydrateLibraryKeys();
    } else if (locAt > srvAt && !this.libraryKeysEqual(local, server)) {
      void this.pushLibraryKeysToAccount();
    }
  }

  private bindLibraryKeys(): void {
    document.getElementById('btn-flib-add-key')?.addEventListener('click', () => {
      if (this.flashLibDialog.open) this.flashLibDialog.close();
      this.openSettings('libraries');
      setTimeout(() => document.getElementById('app-libkey-input')?.focus(), 80);
    });

    document.getElementById('btn-libkeys-refresh')?.addEventListener('click', () => {
      if (this.account.getToken()) {
        void this.refreshAccountState(false).then(() => this.hydrateLibraryKeys());
      } else {
        void this.hydrateLibraryKeys();
      }
    });

    document.getElementById('app-libkey-form')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const inp = $<HTMLInputElement>('app-libkey-input');
      const statusEl = document.getElementById('app-libkey-status');
      const btn = document.getElementById('btn-libkey-submit') as HTMLButtonElement | null;
      const parsed = parseLibraryKeyInput(inp.value);
      if (!parsed) return;
      if (btn) btn.disabled = true;
      if (statusEl) statusEl.textContent = tr(this.settings.lang, 'libKeyResolving');
      try {
        const col = await resolveLibraryKey(parsed.key, parsed.serverUrl);
        const existingIdx = this.settings.libraryKeys.findIndex(
          (k) => k.key.toLowerCase() === col.key.toLowerCase() && (k.serverUrl || '') === (col.serverUrl || ''),
        );
        const entry = {
          key: col.key,
          serverUrl: col.serverUrl,
          name: col.name,
          author: col.author,
          description: col.description,
          accent: col.accent,
          addedAt: Date.now(),
        };
        if (existingIdx >= 0) this.settings.libraryKeys[existingIdx] = entry;
        else this.settings.libraryKeys.unshift(entry);
        saveSettings(this.settings);
        this.setLibraryKeysUpdatedAt(Date.now());
        void this.pushLibraryKeysToAccount();

        this.mountedLibraries = [
          col,
          ...this.mountedLibraries.filter(
            (m) => !(m.key.toLowerCase() === col.key.toLowerCase() && (m.serverUrl || '') === (col.serverUrl || '')),
          ),
        ];
        inp.value = '';
        if (statusEl) statusEl.textContent = `${tr(this.settings.lang, 'libKeyAdded')}: ${col.name} (${col.games.length})`;
        this.renderLibraryKeysPanel();
        this.renderArchiveKeyTabs();
        this.renderHubGrid();
        this.bigPicture?.renderCurrentTab();
      } catch (err: any) {
        if (statusEl) statusEl.textContent = String(err?.message || tr(this.settings.lang, 'libKeyNotFound'));
      } finally {
        if (btn) btn.disabled = false;
      }
    });
  }

  private async hydrateLibraryKeys(): Promise<void> {
    const keys = Array.isArray(this.settings.libraryKeys) ? this.settings.libraryKeys : [];
    const pill = document.getElementById('ps-keys-pill');
    if (pill) {
      pill.textContent = String(keys.length);
      pill.classList.toggle('hidden', keys.length === 0);
    }
    if (keys.length === 0) {
      this.mountedLibraries = [];
      this.renderLibraryKeysPanel();
      this.renderArchiveKeyTabs();
      return;
    }
    const results: ResolvedLibraryCollection[] = [];
    await Promise.all(
      keys.map(async (k) => {
        try {
          const col = await resolveLibraryKey(k.key, k.serverUrl);
          k.name = col.name;
          k.description = col.description;
          k.author = col.author;
          results.push(col);
        } catch { }
      }),
    );
    this.mountedLibraries = results;
    for (const col of results) {
      if (Array.isArray(col.games) && col.games.length > 0) {
        mediaBackup.syncCatalog(col.games);
      }
    }
    this.renderLibraryKeysPanel();
    this.renderArchiveKeyTabs();
    this.renderHubGrid();
    this.bigPicture?.renderCurrentTab();
  }

  private renderLibraryKeysPanel(): void {
    const list = document.getElementById('app-libkeys-list');
    const pill = document.getElementById('ps-keys-pill');
    const saved = this.settings.libraryKeys || [];
    if (pill) {
      pill.textContent = String(saved.length);
      pill.classList.toggle('hidden', saved.length === 0);
    }
    if (!list) return;
    list.innerHTML = '';
    if (saved.length === 0) {
      list.innerHTML = `<div class="hint">${tr(this.settings.lang, 'libKeyNone')}</div>`;
      return;
    }
    for (const k of saved) {
      const mounted = this.mountedLibraries.find(
        (m) => m.key.toLowerCase() === k.key.toLowerCase() && (m.serverUrl || '') === (k.serverUrl || ''),
      );
      const row = document.createElement('div');
      row.className = 'ps-fr-row';

      const info = document.createElement('div');
      const nm = document.createElement('span');
      nm.className = 'ps-fr-name';
      nm.textContent = mounted?.name || k.name || k.key;
      const sub = document.createElement('span');
      sub.className = 'ps-fr-sub' + (mounted ? ' on' : '');
      const handle = formatLibraryKeyHandle(k);
      sub.textContent = mounted
        ? `${handle} · ${mounted.games.length} · ${mounted.serverName}`
        : `${handle} · ${tr(this.settings.lang, 'connOffline')}`;
      info.append(nm, sub);

      const acts = document.createElement('div');
      acts.style.display = 'flex';
      acts.style.gap = '6px';
      if (mounted) {
        const openBtn = document.createElement('button');
        openBtn.type = 'button';
        openBtn.className = 'btn btn-sm btn-accent';
        openBtn.textContent = tr(this.settings.lang, 'libKeyOpenBtn');
        openBtn.addEventListener('click', () => {
          this.dialog.close();
          this.openArchiveLibrary(`key:${mounted.key}@${mounted.serverUrl}`);
        });
        acts.appendChild(openBtn);
      }
      const delBtn = document.createElement('button');
      delBtn.type = 'button';
      delBtn.className = 'btn btn-sm btn-ghost';
      delBtn.textContent = tr(this.settings.lang, 'libKeyRemoveBtn');
      delBtn.addEventListener('click', () => {
        this.settings.libraryKeys = this.settings.libraryKeys.filter(
          (x) => !(x.key.toLowerCase() === k.key.toLowerCase() && (x.serverUrl || '') === (k.serverUrl || '')),
        );
        saveSettings(this.settings);
        this.setLibraryKeysUpdatedAt(Date.now());
        void this.pushLibraryKeysToAccount();
        this.mountedLibraries = this.mountedLibraries.filter(
          (m) => !(m.key.toLowerCase() === k.key.toLowerCase() && (m.serverUrl || '') === (k.serverUrl || '')),
        );
        this.renderLibraryKeysPanel();
        this.renderArchiveKeyTabs();
        this.renderHubGrid();
        this.bigPicture?.renderCurrentTab();
      });
      acts.appendChild(delBtn);
      row.append(info, acts);
      list.appendChild(row);
    }
  }

  private async refreshPcCoreStatusUi(): Promise<void> {
    if (!this.station.isDesktopHostAvailable()) return;
    const ps1El = document.getElementById('pcc-swanstation-status');
    const ps2El = document.getElementById('pcc-pcsx2-status');
    const xboxEl = document.getElementById('pcc-xemu-status');
    const st = await this.station.getPcCoreStatus();
    if (ps1El) {
      const ss = await SwanStationNativeCore.getStatus();
      if (ss?.installed) {
        ps1El.textContent = ss.biosReady ? `SwanStation Ready · BIOS: ${ss.biosName || 'OK'}` : 'SwanStation Ready · HLE BIOS Active';
        ps1El.style.color = 'var(--phos)';
      } else if (ss) {
        ps1El.textContent = 'Not installed yet — click Install (~3 MB)';
        ps1El.style.color = '#fbbf24';
      } else {
        ps1El.textContent = 'Native Rust app required (using WASM fallback)';
        ps1El.style.color = 'var(--mute)';
      }
    }
    if (ps2El) {
      ps2El.textContent = st.pcsx2Installed
        ? (st.pcsx2BiosReady ? 'PCSX2 Ready · BIOS Ready' : 'PCSX2 Installed · Needs PS2 BIOS')
        : 'Not installed yet — click Install';
      ps2El.style.color = st.pcsx2Installed && st.pcsx2BiosReady ? 'var(--phos)' : '#fbbf24';
    }
    if (xboxEl) {
      xboxEl.textContent = st.xemuInstalled
        ? (st.xemuBiosReady ? 'Xemu Ready · BIOS Ready' : 'Xemu Installed · Needs MCPX + Flash BIOS')
        : 'Not installed yet — click Install';
      xboxEl.style.color = st.xemuInstalled && st.xemuBiosReady ? 'var(--phos)' : '#fbbf24';
    }
    const pspEl = document.getElementById('pcc-ppsspp-status');
    if (pspEl) {
      const pp = await PpssppNativeCore.getStatus();
      if (pp?.installed) {
        pspEl.textContent = pp.assetsReady ? 'PPSSPP Ready · HLE Assets Ready' : 'PPSSPP Installed · Missing HLE Assets';
        pspEl.style.color = pp.assetsReady ? 'var(--phos)' : '#fbbf24';
      } else if (pp) {
        pspEl.textContent = 'Not installed yet — click Install PPSSPP (PC)';
        pspEl.style.color = '#fbbf24';
      } else {
        pspEl.textContent = 'Native Rust app required (Android uses external PPSSPP)';
        pspEl.style.color = 'var(--mute)';
      }
    }
  }

  private async refreshPspAdhocCard(): Promise<void> {
    const card = document.getElementById('psp-adhoc-card');
    if (!card) return;
    const isPsp = this.currentRom?.consoleType === 'psp' || this.consoleType === 'psp';
    if (!isPsp) {
      card.classList.add('hidden');
      return;
    }
    card.classList.remove('hidden');
    const roomCode = this.activeHostedRoomCode || (document.getElementById('txt-guest-offer-input') as HTMLInputElement | null)?.value.trim() || 'PUBLIC';
    const seat = this.role === 'guest' ? 2 : 1;
    const baseUrl = this.resolveEffectiveServerUrl() || 'https://mrtcade.online';
    const cfg = await PpssppNativeCore.fetchAdhocConfig(baseUrl, roomCode, seat);
    const roomEl = document.getElementById('psp-adhoc-room');
    const srvEl = document.getElementById('psp-adhoc-server');
    const offEl = document.getElementById('psp-adhoc-offset');
    const macEl = document.getElementById('psp-adhoc-mac');
    const stEl = document.getElementById('psp-adhoc-status');
    if (roomEl) roomEl.textContent = cfg ? `Room ${cfg.roomCode} · P${cfg.seat}` : `Room ${roomCode}`;
    if (!cfg) {
      if (stEl) { stEl.textContent = 'Could not reach Ad-Hoc config endpoint.'; stEl.style.color = '#fbbf24'; }
      return;
    }
    this.lastPspAdhocConfig = cfg;
    if (srvEl) srvEl.textContent = `${cfg.server}:${cfg.port}`;
    if (offEl) offEl.textContent = String(cfg.portOffset);
    if (macEl) macEl.textContent = cfg.macAddress;
    if (stEl) { stEl.textContent = 'Ready — apply to PC ppsspp.ini or copy for Android PPSSPP.'; stEl.style.color = 'var(--mute)'; }
  }

  private bindPcCoresUi(): void {
    this.pcCoreNetplay = new PcCoreNetplaySession({
      station: this.station,
      sendPacket: (msg) => {
        const type = (msg.type || 'PC_CORE_INPUT') as 'PC_CORE_INPUT' | 'PC_CORE_RESYNC';
        this.transport.sendControl({ type, payload: msg });
      },
      sampleLocalMask: () => this.input.sampleLocalInput(),
    });

    const msgEl = document.getElementById('pcc-msg');
    const setMsg = (txt: string, color = 'var(--mute)') => {
      if (!msgEl) return;
      msgEl.textContent = txt;
      msgEl.style.color = color;
    };

    const hookInstall = (btnId: string, core: 'pcsx2' | 'xemu', label: string) => {
      document.getElementById(btnId)?.addEventListener('click', async () => {
        if (!this.station.isDesktopHostAvailable()) {
          setMsg('PC desktop build required for PCSX2 & Xemu.', '#fbbf24');
          return;
        }
        setMsg(`Downloading latest portable ${label} from GitHub Releases…`, 'var(--signal)');
        const res = await this.station.installPcCore(core);
        if (res.ok) {
          setMsg(`${label} installed! Import your BIOS file next.`, 'var(--phos)');
        } else {
          setMsg(`Could not install ${label}: ${res.error || 'Unknown error'}`, 'var(--hot)');
        }
        void this.refreshPcCoreStatusUi();
      });
    };

    const hookBios = (btnId: string, core: 'pcsx2' | 'xemu', label: string) => {
      document.getElementById(btnId)?.addEventListener('click', async () => {
        if (!this.station.isDesktopHostAvailable()) return;
        const picked = await this.station.pickFile(`Select ${label} BIOS (.bin / .rom)`, 'game');
        if (!picked) return;
        const res = await this.station.importPcCoreBios(core, picked);
        if (res.ok) {
          setMsg(`${label} BIOS imported into managed core folder.`, 'var(--phos)');
        } else {
          setMsg(`BIOS import failed: ${res.error || 'Unknown error'}`, 'var(--hot)');
        }
        void this.refreshPcCoreStatusUi();
      });
    };

    document.getElementById('btn-pcc-swanstation-install')?.addEventListener('click', async () => {
      const inv = (window as any).__TAURI_INTERNALS__?.invoke;
      if (typeof inv !== 'function') {
        setMsg('Native Rust desktop app (mrtcade-rust.exe) required for SwanStation.', '#fbbf24');
        return;
      }
      setMsg('Downloading SwanStation PS1 Libretro core (~3 MB)...', 'var(--signal)');
      const res = await SwanStationNativeCore.install();
      if (res.ok) setMsg('SwanStation installed! Native PS1 + PGXP + Direct 2MB RAM active.', 'var(--phos)');
      else setMsg(`Could not install SwanStation: ${res.error || 'Unknown error'}`, 'var(--hot)');
      void this.refreshPcCoreStatusUi();
    });
    document.getElementById('btn-pcc-swanstation-bios')?.addEventListener('click', async () => {
      const inv = (window as any).__TAURI_INTERNALS__?.invoke;
      if (typeof inv !== 'function') return;
      const picked = await this.station.pickFile('Select PS1 BIOS (scph*.bin)', 'game');
      if (!picked) return;
      const res = await inv('swanstation_import_bios', { path: picked });
      if (res?.ok) setMsg(`PS1 BIOS imported: ${res.name}`, 'var(--phos)');
      else setMsg(`PS1 BIOS import failed: ${res?.error || 'Unknown error'}`, 'var(--hot)');
      void this.refreshPcCoreStatusUi();
    });
    document.getElementById('btn-pcc-ppsspp-install')?.addEventListener('click', async () => {
      const inv = (window as any).__TAURI_INTERNALS__?.invoke;
      if (typeof inv !== 'function') {
        setMsg('Native Rust desktop app (mrtcade-rust.exe) required for PPSSPP.', '#fbbf24');
        return;
      }
      setMsg('Downloading PPSSPP Libretro core + open-source HLE assets...', 'var(--signal)');
      const res = await PpssppNativeCore.install();
      if (res.ok) setMsg('PPSSPP installed! Zero BIOS needed — open-source HLE active.', 'var(--phos)');
      else setMsg(`Could not install PPSSPP: ${res.error || 'Unknown error'}`, 'var(--hot)');
      void this.refreshPcCoreStatusUi();
    });
    document.getElementById('btn-psp-adhoc-apply')?.addEventListener('click', async () => {
      const stEl = document.getElementById('psp-adhoc-status');
      if (!this.lastPspAdhocConfig) await this.refreshPspAdhocCard();
      const cfg = this.lastPspAdhocConfig;
      if (!cfg) {
        if (stEl) { stEl.textContent = 'No Ad-Hoc config available yet.'; stEl.style.color = '#fbbf24'; }
        return;
      }
      const res = await PpssppNativeCore.writeNetConfig({
        server: cfg.server,
        port: cfg.port,
        portOffset: cfg.portOffset,
        macAddress: cfg.macAddress,
        enableWlan: true,
      });
      if (stEl) {
        stEl.textContent = res.ok ? `Applied to ${res.iniPath || 'ppsspp.ini'}` : (res.error || 'Failed to patch ppsspp.ini');
        stEl.style.color = res.ok ? 'var(--phos)' : 'var(--hot)';
      }
    });
    document.getElementById('btn-psp-adhoc-copy')?.addEventListener('click', async () => {
      const stEl = document.getElementById('psp-adhoc-status');
      if (!this.lastPspAdhocConfig) await this.refreshPspAdhocCard();
      const cfg = this.lastPspAdhocConfig;
      const snippet = cfg?.iniSnippet || (cfg ? `[Network]\nEnableWlan = True\nproAdhocServer = ${cfg.server}\nPortOffset = ${cfg.portOffset}\nMacAddress = ${cfg.macAddress}\n` : '');
      if (!snippet) return;
      await copyText(snippet);
      if (stEl) { stEl.textContent = 'Copied ppsspp.ini [Network] snippet for Android.'; stEl.style.color = 'var(--phos)'; }
    });
    hookInstall('btn-pcc-pcsx2-install', 'pcsx2', 'PCSX2 (PS2)');
    hookInstall('btn-pcc-xemu-install', 'xemu', 'Xemu (Xbox)');
    hookBios('btn-pcc-pcsx2-bios', 'pcsx2', 'PS2');
    hookBios('btn-pcc-xemu-bios', 'xemu', 'Xbox');

    // Console Online DNS & Network Presets (PS2 DEV9 / Xbox Xemu / Self-Host Server Sync)
    const dnsStatus = document.getElementById('pcc-dns-status');
    const setDnsStatus = (txt: string, color = 'var(--mute)') => {
      if (!dnsStatus) return;
      dnsStatus.textContent = txt;
      dnsStatus.style.color = color;
    };
    const presetDefaults: Record<string, { primary: string; secondary: string }> = {
      off: { primary: '', secondary: '' },
      'ps2-openspy': { primary: '45.7.228.197', secondary: '0.0.0.0' },
      'ps2-psrewired': { primary: '67.222.156.250', secondary: '0.0.0.0' },
      'xbox-insignia': { primary: '46.101.64.175', secondary: '1.1.1.1' },
    };
    const ps2PresetSel = document.getElementById('s-ps2-dns-preset') as HTMLSelectElement | null;
    const ps2PriInp = document.getElementById('s-ps2-dns-primary') as HTMLInputElement | null;
    const ps2SecInp = document.getElementById('s-ps2-dns-secondary') as HTMLInputElement | null;
    const xboxPresetSel = document.getElementById('s-xbox-dns-preset') as HTMLSelectElement | null;
    const xboxLanSel = document.getElementById('s-xbox-lan-mode') as HTMLSelectElement | null;
    const xboxPriInp = document.getElementById('s-xbox-dns-primary') as HTMLInputElement | null;
    const xboxSecInp = document.getElementById('s-xbox-dns-secondary') as HTMLInputElement | null;

    ps2PresetSel?.addEventListener('change', () => {
      const def = presetDefaults[ps2PresetSel.value];
      if (def && ps2PriInp && ps2SecInp) {
        ps2PriInp.value = def.primary;
        ps2SecInp.value = def.secondary;
        this.settings.ps2DnsPrimary = def.primary;
        this.settings.ps2DnsSecondary = def.secondary;
        saveSettings(this.settings);
      }
    });
    xboxPresetSel?.addEventListener('change', () => {
      const def = presetDefaults[xboxPresetSel.value];
      if (def && xboxPriInp && xboxSecInp) {
        xboxPriInp.value = def.primary;
        xboxSecInp.value = def.secondary;
        this.settings.xboxDnsPrimary = def.primary;
        this.settings.xboxDnsSecondary = def.secondary;
        saveSettings(this.settings);
      }
    });

    document.getElementById('btn-ps2-dns-apply')?.addEventListener('click', async () => {
      const res = await this.station.applyPcCoreNetworkConfig({
        core: 'pcsx2',
        dnsPreset: ps2PresetSel?.value || this.settings.ps2DnsPreset || 'off',
        dnsPrimary: ps2PriInp?.value.trim() || '',
        dnsSecondary: ps2SecInp?.value.trim() || '',
      });
      setDnsStatus(res.ok ? res.detail || 'PS2 network config applied.' : `PS2 network error: ${res.error || 'Failed'}`, res.ok ? 'var(--phos)' : 'var(--hot)');
    });
    document.getElementById('btn-xbox-dns-apply')?.addEventListener('click', async () => {
      const lanMode = (xboxLanSel?.value === 'udp-vlan' ? 'udp-vlan' : 'nat') as 'nat' | 'udp-vlan';
      const res = await this.station.applyPcCoreNetworkConfig({
        core: 'xemu',
        dnsPreset: xboxPresetSel?.value || this.settings.xboxDnsPreset || 'off',
        dnsPrimary: xboxPriInp?.value.trim() || '',
        dnsSecondary: xboxSecInp?.value.trim() || '',
        lanMode,
      });
      setDnsStatus(res.ok ? res.detail || 'Xbox network config applied.' : `Xbox network error: ${res.error || 'Failed'}`, res.ok ? 'var(--phos)' : 'var(--hot)');
    });
    document.getElementById('btn-fetch-server-dns')?.addEventListener('click', async () => {
      const rawBase = (this.settings.serverUrl || '').trim().replace(/\/+$/, '');
      const origin = rawBase && /^https?:\/\//i.test(rawBase) ? rawBase : 'https://mrtcade.online';
      setDnsStatus(`Fetching DNS presets from ${origin}...`, 'var(--signal)');
      try {
        const resp = await fetch(`${origin}/api/network-presets`, { cache: 'no-store' });
        if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
        const data = await resp.json();
        const presets = Array.isArray(data?.presets) ? data.presets : [];
        let added = 0;
        for (const p of presets) {
          const id = String(p?.id || '').trim();
          const name = String(p?.name || id).trim();
          const con = String(p?.consoleType || '').toLowerCase();
          const pri = String(p?.primaryDns || '').trim();
          const sec = String(p?.secondaryDns || '').trim();
          if (!id || !pri) continue;
          presetDefaults[id] = { primary: pri, secondary: sec };
          const sel = con === 'xbox' ? xboxPresetSel : con === 'ps2' ? ps2PresetSel : null;
          if (sel && !Array.from(sel.options).some((o) => o.value === id)) {
            const opt = document.createElement('option');
            opt.value = id;
            opt.textContent = `${name} (${pri})`;
            const customOpt = Array.from(sel.options).find((o) => o.value === 'custom');
            sel.insertBefore(opt, customOpt || null);
            added++;
          }
        }
        setDnsStatus(`Synced ${presets.length} DNS preset(s) from ${data?.serverName || origin} (${added} new).`, 'var(--phos)');
      } catch (e: any) {
        setDnsStatus(`Could not sync DNS presets: ${e?.message || e}`, 'var(--hot)');
      }
    });
    void this.refreshPcCoreStatusUi();
  }

  private async pushPcCoreEmbedBoundsNow(): Promise<void> {
    const playHidden = $('view-play').classList.contains('hidden');
    const overlayOpen = Boolean(
      document.querySelector(
        '[role="dialog"]:not(.hidden), .modal:not(.hidden), .spf-wrap:not(.hidden), .frd-wrap:not(.hidden), .rmode-wrap:not(.hidden), dialog[open]'
      ) || this.bigPicture?.isActive()
    );
    const rect = this.screen.getBoundingClientRect();
    const visible = !playHidden && !overlayOpen && rect.width >= 64 && rect.height >= 64;
    await this.station.setPcCoreEmbedBounds(rect.left, rect.top, rect.width, rect.height, visible);
  }

  private startPcCoreEmbedSync(): void {
    if (this.pcCoreEmbedTimer !== null) clearInterval(this.pcCoreEmbedTimer);
    if (this.pcCoreEmbedObserver) {
      try { this.pcCoreEmbedObserver.disconnect(); } catch { }
      this.pcCoreEmbedObserver = null;
    }
    this.pcCoreEmbedDocked = true;
    const dockBtn = document.getElementById('btn-dock-pc-embed');
    if (dockBtn) {
      dockBtn.textContent = tr(this.settings.lang, 'btnPopOut');
      dockBtn.classList.remove('hidden');
    }
    document.getElementById('btn-stop-pc-embed')?.classList.remove('hidden');

    const pushBounds = () => {
      if (!this.pcCoreNetplay?.isActive()) return;
      if (!this.pcCoreEmbedDocked) return;
      const playHidden = $('view-play').classList.contains('hidden');
      const overlayOpen = Boolean(
        document.querySelector(
          '[role="dialog"]:not(.hidden), .modal:not(.hidden), .spf-wrap:not(.hidden), .frd-wrap:not(.hidden), .rmode-wrap:not(.hidden), dialog[open]'
        ) || this.bigPicture?.isActive()
      );
      const rect = this.screen.getBoundingClientRect();
      const visible = !playHidden && !overlayOpen && rect.width >= 64 && rect.height >= 64;
      void this.station.setPcCoreEmbedBounds(rect.left, rect.top, rect.width, rect.height, visible);
    };
    pushBounds();
    this.pcCoreEmbedTimer = window.setInterval(pushBounds, 250);
    // Instant 0ms hide whenever Profile, Friends, Room Mode, Settings, or any modal opens!
    this.pcCoreEmbedObserver = new MutationObserver(() => pushBounds());
    this.pcCoreEmbedObserver.observe(document.body, {
      attributes: true,
      subtree: true,
      attributeFilter: ['class', 'open', 'style'],
    });
  }

  private async stopPcCoreEmbedSession(): Promise<void> {
    if (this.pcCoreEmbedTimer !== null) {
      clearInterval(this.pcCoreEmbedTimer);
      this.pcCoreEmbedTimer = null;
    }
    if (this.pcCoreEmbedObserver) {
      try { this.pcCoreEmbedObserver.disconnect(); } catch { }
      this.pcCoreEmbedObserver = null;
    }
    if (this.pcCoreFallbackTimer !== null) {
      clearInterval(this.pcCoreFallbackTimer);
      this.pcCoreFallbackTimer = null;
    }
    if (this.pcCoreShareStream) {
      for (const t of this.pcCoreShareStream.getTracks()) {
        try { t.stop(); } catch { }
      }
      this.pcCoreShareStream = null;
    }
    this.pcCoreNetplay?.stop();
    if (this.core instanceof Lrps2NativeCore) {
      if (this.engine) { this.engine.stop(); this.engine = null; }
      try { this.core.destroy(); } catch { }
      this.core = null;
    }
    await this.station.stopPcCoreEmbed();
    document.getElementById('btn-dock-pc-embed')?.classList.add('hidden');
    document.getElementById('btn-stop-pc-embed')?.classList.add('hidden');
  }

  private async ensurePcCoreScreenShareStream(preferPrompt: boolean): Promise<MediaStream | null> {
    if (this.pcCoreShareStream && this.pcCoreShareStream.getVideoTracks().some((t) => t.readyState === 'live')) {
      return this.pcCoreShareStream;
    }
    // Zero-permission native desktop window capture FIRST (never pops a Windows permission dialog!)
    if (this.station.isDesktopHostAvailable() && typeof (this.canvas as any).captureStream === 'function') {
      const ctx = this.canvas.getContext('2d');
      if (ctx) {
        this.canvas.width = 960;
        this.canvas.height = 540;
        if (this.pcCoreFallbackTimer !== null) clearInterval(this.pcCoreFallbackTimer);
        let busy = false;
        this.pcCoreFallbackTimer = window.setInterval(async () => {
          if (busy) return;
          busy = true;
          try {
            const b64 = await this.station.capturePcCoreFrame(960, 72);
            if (b64) {
              const img = new Image();
              img.onload = () => {
                ctx.drawImage(img, 0, 0, this.canvas.width, this.canvas.height);
              };
              img.src = b64.startsWith('data:') ? b64 : `data:image/jpeg;base64,${b64}`;
            }
          } catch { }
          busy = false;
        }, 40);
        this.pcCoreShareStream = (this.canvas as any).captureStream(25) as MediaStream;
        return this.pcCoreShareStream;
      }
    }
    if (preferPrompt && navigator.mediaDevices && typeof navigator.mediaDevices.getDisplayMedia === 'function') {
      try {
        const s = await navigator.mediaDevices.getDisplayMedia({
          video: { frameRate: { ideal: 60, max: 60 } },
          audio: true,
        });
        this.pcCoreShareStream = s;
        s.getVideoTracks()[0]?.addEventListener('ended', () => {
          this.pcCoreShareStream = null;
        });
        return s;
      } catch {
        return null;
      }
    }
    return null;
  }

  private async playPcCoreEmbedded(game: StationScannedGame, role: 'solo' | 'host' | 'guest' = 'solo'): Promise<void> {
    if (isAndroidApk()) {
      if (game.system === 'xbox') {
        this.setStatus('Xbox (Xemu) is PC-only — use Remote Play to stream it from your Windows PC.', 'warn');
        this.setView('remote');
        return;
      }
      const emus = await detectAndroidEmulators();
      const ps2Emu = emus.find((e) => e.installed && e.systemIds.toLowerCase().includes('ps2'));
      this.setStatus(
        ps2Emu
          ? `PS2 runs via ${ps2Emu.name} or Remote Play on Android.`
          : 'PS2 on Android runs via Remote Play from your PC (or NetherSX2/AetherSX2).',
        'warn'
      );
      this.setView('remote');
      return;
    }
    const core: 'pcsx2' | 'xemu' = game.system === 'xbox' ? 'xemu' : 'pcsx2';
    const conType: ConsoleType = core === 'xemu' ? 'xbox' : 'ps2';
    this.bigPicture?.pauseBackgroundMedia();
    if (this.bigPicture?.isActive()) this.bigPicture.exit();
    this.setView('play');
    this.settings.cinemaFocus = false;
    this.applyDisplay();
    this.consoleType = conType;
    this.currentRom = {
      name: game.title,
      size: game.size || 0,
      hash: `PC_CORE:${core}:${game.id}`,
      consoleType: conType,
      data: new Uint8Array(0),
    };
    $('rom-name-label').textContent = game.title;
    $('console-plate').textContent = `${core.toUpperCase()} · EMBEDDED STAGE`;
    this.setStatus(`Launching ${game.title} inside Play Stage (${core.toUpperCase()})…`, 'ok');

    // Option A: True in-process native PS2 core (pcsx2_libretro.dll) inside #emu-canvas on mrtcade-rust.exe!
    const hasTauri = typeof (window as any).__TAURI_INTERNALS__?.invoke === 'function';
    if (core === 'pcsx2' && hasTauri) {
      this.setStatus(`Checking in-process PS2 core (LRPS2)…`, 'ok');
      const inst = await Lrps2NativeCore.ensureInstalled((msg) => this.setStatus(msg, 'ok'));
      if (inst.ok) {
        try {
          if (this.engine) { this.engine.stop(); this.engine = null; }
          if (this.core) { this.core.destroy(); this.core = null; }
          this.resetStageCanvas();
          this.canvas.classList.remove('hidden');
          const lrCore = new Lrps2NativeCore();
          lrCore.setRomPath(game.path);
          lrCore.setVolume(this.effectiveVolume());
          await lrCore.init(this.canvas);
          this.setStatus(`Booting ${game.title} natively inside Play Stage (LRPS2)…`, 'ok');
          await lrCore.loadRom(this.currentRom);
          this.core = lrCore;
          this.engine = new NetplayEngine({
            core: lrCore,
            transport: this.transport,
            role: role === 'guest' ? 'guest' : 'host',
            mode: 'lockstep',
            frameDelay: this.settings.frameDelay,
            autoDelay: this.settings.autoDelay,
            mouseAuthority: this.mouseAuthority,
            sampleLocalInput: () => this.input.sampleLocalInput(),
            onStatsUpdate: (stats) => this.renderStats(stats),
          });
          this.engine.start(false);
          $('console-plate').textContent = 'PS2 · NATIVE LRPS2';
          $('btn-save-slots').classList.remove('hidden');
          $<HTMLButtonElement>('btn-resync').disabled = false;
          this.updateStageStatusOverlay(false);
          this.setStatus(`${game.title} running natively inside Play Stage (zero external window)!`, 'ok');
          return;
        } catch (err: any) {
          this.setStatus(`In-process LRPS2 unavailable (${err?.message || err}) — falling back to PCSX2…`, 'warn');
        }
      }
    }

    await this.pushPcCoreEmbedBoundsNow();
    const res = await this.pcCoreNetplay?.start(core, game.path, role, true);
    if (!res?.ok) {
      this.setStatus(res?.error || `Could not start ${core.toUpperCase()}. Check Settings -> Station -> PC-Only Cores.`, 'err');
      return;
    }
    this.startPcCoreEmbedSync();
    this.renderKeyLegend();
    $<HTMLButtonElement>('btn-resync').disabled = false;
    this.setStatus(`${game.title} running on Play Stage! Click Share Screen to watch from Tablet.`, 'ok');
  }

  private renderStagePortManager(table: Array<{ peerId: string; nick: string; port: 0 | 1 | 2 | 3 | 'spectator'; rttMs: number }>): void {
    const listEl = document.getElementById('stage-port-list');
    const cntEl = document.getElementById('stage-port-count');
    if (!listEl) return;
    const activePlayers = 1 + table.filter((t) => t.port !== 'spectator').length;
    if (cntEl) cntEl.textContent = `${Math.min(4, activePlayers)}/4`;
    listEl.innerHTML = '';
    const hostRow = document.createElement('div');
    hostRow.textContent = `${this.settings.nick || tr(this.settings.lang, 'defaultPlayerName')} · ${tr(this.settings.lang, 'portHostLabel')}`;
    listEl.appendChild(hostRow);
    for (const p of table) {
      const row = document.createElement('div');
      row.style.cssText = 'display:flex;align-items:center;justify-content:space-between;gap:6px;';
      const lbl = document.createElement('span');
      lbl.textContent = `${p.nick}${p.rttMs ? ` (${p.rttMs}ms)` : ''}`;
      const sel = document.createElement('select');
      sel.style.cssText = 'font-size:11px;padding:2px 4px;';
      for (const opt of [
        { v: '1', t: tr(this.settings.lang, 'portLabel2') },
        { v: '2', t: tr(this.settings.lang, 'portLabel3') },
        { v: '3', t: tr(this.settings.lang, 'portLabel4') },
        { v: 'spectator', t: tr(this.settings.lang, 'portSpectator') },
      ]) {
        const o = document.createElement('option');
        o.value = opt.v;
        o.textContent = opt.t;
        if (String(p.port) === opt.v) o.selected = true;
        sel.appendChild(o);
      }
      sel.onchange = () => {
        const val = sel.value === 'spectator' ? 'spectator' : (Number(sel.value) as 1 | 2 | 3);
        this.multiPeerRoom.assignPort(p.peerId, val);
      };
      row.append(lbl, sel);
      listEl.appendChild(row);
    }
  }

  private async hostPcCoreNetplay(game: StationScannedGame): Promise<void> {
    const core: 'pcsx2' | 'xemu' = game.system === 'xbox' ? 'xemu' : 'pcsx2';
    const conType: ConsoleType = core === 'xemu' ? 'xbox' : 'ps2';
    this.bigPicture?.pauseBackgroundMedia();
    if (this.bigPicture?.isActive()) this.bigPicture.exit();
    this.setView('play');
    this.settings.cinemaFocus = false;
    this.applyDisplay();
    this.setPanelMode('host');
    this.consoleType = conType;
    this.currentRom = {
      name: game.title,
      size: game.size || 0,
      hash: `PC_CORE:${core}:${game.id}`,
      consoleType: conType,
      data: new Uint8Array(0),
    };
    $('rom-name-label').textContent = game.title;
    $('console-plate').textContent = `${core.toUpperCase()} · WAN HOST-STREAM (P1–P4)`;
    this.renderKeyLegend();

    const preset = this.settings.roomConnChoice === 'relay' ? 'relay' : 'direct-p2p';
    // Register the lobby FIRST & force Public so friends and Android/Web guests always see it in Live Rooms!
    void this.createOffer(preset, { forcePublic: true });
    window.setTimeout(() => {
      void this.refreshHubLobby();
      void this.fetchInAppLobby();
    }, 1200);

    // Prefer native in-process LRPS2 for PS2 on mrtcade-rust.exe (unless user opted into Virtual LAN or Experimental Lockstep Input-Sync!)
    const pcMode = this.settings.pcCoreNetplayMode || 'host-stream';
    const hasTauri = typeof (window as any).__TAURI_INTERNALS__?.invoke === 'function';
    if (pcMode === 'virtual-lan') {
      const vRes = await this.vlanBridge.start(0, core);
      $('console-plate').textContent = `${core.toUpperCase()} · VIRTUAL LAN (${vRes.assignedIp || '10.64.0.10'})`;
      this.setStatus(
        vRes.ok
          ? `Virtual L2 LAN active (${vRes.assignedIp} / ${vRes.assignedMac}). Launch game on both PCs with zero VPN!`
          : `Virtual LAN error: ${vRes.error || 'Failed'}`,
        vRes.ok ? 'ok' : 'err'
      );
    } else if (pcMode === 'experimental-input-sync') {
      $('console-plate').textContent = `${core.toUpperCase()} · EXPERIMENTAL INPUT-SYNC`;
    } else if (core === 'pcsx2' && hasTauri) {
      const inst = await Lrps2NativeCore.ensureInstalled((msg) => this.setStatus(msg, 'ok'));
      if (inst.ok) {
        try {
          if (this.engine) { this.engine.stop(); this.engine = null; }
          if (this.core) { this.core.destroy(); this.core = null; }
          this.resetStageCanvas();
          this.canvas.classList.remove('hidden');
          const lrCore = new Lrps2NativeCore();
          lrCore.setRomPath(game.path);
          lrCore.setVolume(this.effectiveVolume());
          await lrCore.init(this.canvas);
          await lrCore.loadRom(this.currentRom);
          this.core = lrCore;
          this.engine = new NetplayEngine({
            core: lrCore,
            transport: this.transport,
            role: 'host',
            mode: 'lockstep',
            frameDelay: this.settings.frameDelay,
            autoDelay: this.settings.autoDelay,
            mouseAuthority: this.mouseAuthority,
            sampleLocalInput: () => this.input.sampleLocalInput(),
            onStatsUpdate: (stats) => this.renderStats(stats),
          });
          this.engine.start(false);
          $('console-plate').textContent = 'PS2 · NATIVE LRPS2 · WAN HOST-STREAM';
          $('btn-save-slots').classList.remove('hidden');
          $<HTMLButtonElement>('btn-resync').disabled = false;
          this.updateStageStatusOverlay(false);
          this.setStatus(`${game.title} hosting live (WAN Host-Stream + Port 2/3/4 direct input)!`, 'ok');
          return;
        } catch (err: any) {
          this.setStatus(`In-process LRPS2 unavailable (${err?.message || err}) — falling back to PCSX2…`, 'warn');
        }
      }
    }

    await this.pushPcCoreEmbedBoundsNow();
    const res = await this.pcCoreNetplay?.start(core, game.path, 'host', true);
    if (!res?.ok) {
      const err = res?.error || `Could not start ${core.toUpperCase()} netplay.`;
      this.setStatus(err, 'err');
      window.setTimeout(() => this.setStatus(`${err} (lobby stays open - fix the emulator and relaunch)`, 'err'), 2500);
      return;
    }
    this.startPcCoreEmbedSync();
    $<HTMLButtonElement>('btn-resync').disabled = false;
  }

  private chooseFromList(
    title: string,
    options: Array<{ key: string; label: string }>,
    browseLabel: string,
    onBrowseSync?: () => void
  ): Promise<{ key: string } | 'browse' | null> {
    return new Promise((resolve) => {
      const wrap = document.createElement('div');
      wrap.style.cssText =
        'position:fixed;inset:0;z-index:4000;background:rgba(0,0,0,0.72);display:flex;align-items:center;justify-content:center;';
      const box = document.createElement('div');
      box.style.cssText =
        'width:min(520px,92vw);max-height:78vh;overflow:auto;padding:16px;background:#161412;border:1px solid rgba(255,255,255,0.14);border-radius:12px;display:flex;flex-direction:column;gap:8px;color:#ebe5d6;';
      const h = document.createElement('strong');
      h.textContent = title;
      box.appendChild(h);
      const done = (v: { key: string } | 'browse' | null) => {
        wrap.remove();
        resolve(v);
      };
      for (const o of options.slice(0, 200)) {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'btn btn-sm';
        b.style.textAlign = 'left';
        b.textContent = o.label;
        b.addEventListener('click', () => done({ key: o.key }));
        box.appendChild(b);
      }
      if (!options.length) {
        const hint = document.createElement('div');
        hint.className = 'hint';
        hint.textContent = 'No matching game found in your library.';
        box.appendChild(hint);
      }
      const browse = document.createElement('button');
      browse.type = 'button';
      browse.className = 'btn btn-accent';
      browse.textContent = browseLabel;
      browse.addEventListener('click', () => {
        onBrowseSync?.();
        done('browse');
      });
      const cancel = document.createElement('button');
      cancel.type = 'button';
      cancel.className = 'btn btn-ghost btn-sm';
      cancel.textContent = 'Cancel';
      cancel.addEventListener('click', () => done(null));
      box.append(browse, cancel);
      wrap.appendChild(box);
      wrap.addEventListener('click', (e) => {
        if (e.target === wrap) done(null);
      });
      document.body.appendChild(wrap);
    });
  }

  /** Tournament "Host Match": auto-find (or let the host pick) the right game, then open the lobby and bind its room code to the match. */
  private async hostTournamentMatch(
    t: { game: string; consoleType: string },
    tid: string,
    mid: string,
    report: (msg: string, color?: string) => void
  ): Promise<boolean> {
    const con = String(t.consoleType || '').toLowerCase();
    const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '');
    const want = norm(t.game || '');
    const fuzzy = (title: string) => {
      const n = norm(title);
      return n === want || (want.length > 2 && (n.includes(want) || want.includes(n)));
    };

    if (con === 'ps2' || con === 'xbox') {
      if (!this.station.isDesktopHostAvailable()) {
        report('PS2 / Xbox tournaments need the Windows desktop app.', '#fbbf24');
        return false;
      }
      const games = this.station.state.games.filter((g) => !g.remoteHostDeviceId && g.system === con);
      let game: StationScannedGame | undefined = games.find((g) => fuzzy(g.title));
      if (!game) {
        const choice = await this.chooseFromList(
          `Select ${con.toUpperCase()} game for "${t.game}"`,
          games.map((g) => ({ key: g.id, label: g.title })),
          'Browse for ISO / CHD file...'
        );
        if (!choice) return false;
        if (choice === 'browse') {
          const p = await this.station.pickFile(`Select ${t.game} (${con.toUpperCase()})`, 'game');
          if (!p) return false;
          game = { id: `tourn-${tid}`, title: t.game, path: p, system: con, size: 0 } as unknown as StationScannedGame;
        } else {
          game = games.find((g) => g.id === choice.key);
        }
      }
      if (!game) return false;
      await this.hostPcCoreNetplay(game);
    } else {
      const sameCon = this.currentRom && (!con || this.currentRom.consoleType === con) && (!want || fuzzy(this.currentRom.name.replace(/\.[^.]+$/, '')));
      if (!sameCon) {
        const allMetas = await romCache.listMeta();
        const conMetas = allMetas.filter((m) => !con || m.consoleType === con);
        const srvMatching = this.customServerGames.filter((g) => !con || String(g.consoleType || '').toLowerCase() === con);
        const matchedMeta = conMetas.find((m) => fuzzy(m.displayTitle || m.name.replace(/\.[^.]+$/, '')));
        let selectedCacheHash = matchedMeta ? matchedMeta.hash : '';
        let selectedSrvItem = !matchedMeta ? srvMatching.find((g) => fuzzy(g.title)) : undefined;

        if (!selectedCacheHash && !selectedSrvItem) {
          const useMetas = conMetas.length || srvMatching.length ? conMetas : allMetas;
          const useSrv = conMetas.length || srvMatching.length ? srvMatching : this.customServerGames;
          const options: Array<{ key: string; label: string }> = [
            ...useMetas.map((m) => ({
              key: `cache:${m.hash}`,
              label: `${m.displayTitle || m.name.replace(/\.[^.]+$/, '')} (${String(m.consoleType).toUpperCase()})`,
            })),
            ...useSrv.map((g) => ({
              key: `srv:${g.id}`,
              label: `[Library] ${g.title} (${String(g.consoleType || '').toUpperCase()})`,
            })),
          ];
          const beforeHash = this.currentRom?.hash || '';
          const fileInput = $<HTMLInputElement>('rom-file-input');
          let fileCanceled = false;
          const onCancelPick = () => { fileCanceled = true; };
          const choice = await this.chooseFromList(
            `Select ${con ? con.toUpperCase() + ' ' : ''}game for "${t.game}"`,
            options,
            'Browse for ROM file...',
            () => {
              fileInput.addEventListener('cancel', onCancelPick, { once: true });
              fileInput.click();
            }
          );
          if (!choice) {
            fileInput.removeEventListener('cancel', onCancelPick);
            return false;
          }
          if (choice === 'browse') {
            let got = false;
            for (let i = 0; i < 300; i++) {
              await new Promise((r) => window.setTimeout(r, 300));
              if (fileCanceled) break;
              if (this.currentRom && this.currentRom.hash !== beforeHash) { got = true; break; }
            }
            fileInput.removeEventListener('cancel', onCancelPick);
            if (!got) return false;
          } else if (choice.key.startsWith('cache:')) {
            fileInput.removeEventListener('cancel', onCancelPick);
            selectedCacheHash = choice.key.slice(6);
          } else if (choice.key.startsWith('srv:')) {
            fileInput.removeEventListener('cancel', onCancelPick);
            const srvId = choice.key.slice(4);
            selectedSrvItem = useSrv.find((g) => g.id === srvId);
          }
        }
        if (selectedCacheHash) {
          const rom = await romCache.get(selectedCacheHash);
          if (!rom) { report('Could not load that game from your library.', 'var(--hot)'); return false; }
          await this.selectAndSyncRom(rom);
        } else if (selectedSrvItem) {
          await this.launchCustomServerGame(selectedSrvItem);
        }
      }
      if (!this.currentRom) return false;
      this.setView('play');
      this.settings.cinemaFocus = false;
      this.applyDisplay();
      this.setPanelMode('host');
      const preset = this.settings.roomConnChoice === 'relay' ? 'relay' : 'direct-p2p';
      void this.createOffer(preset, { forcePublic: true });
    }

    for (let i = 0; i < 40; i++) {
      await new Promise((r) => window.setTimeout(r, 200));
      const code = this.getCurrentHostRoomCode();
      if (code) {
        await this.tournaments.bindMatchRoom(tid, mid, code).catch(() => { });
        this.setStatus(`Tournament Match live! Room Code: ${code}`, 'ok');
        return true;
      }
    }
    return false;
  }

  private bindRemotePlay(): void {
    const dlg = document.getElementById('remote-play-modal') as HTMLDialogElement | null;
    const btnTop = document.getElementById('btn-remote-play-top');
    const btnClose = document.getElementById('btn-rp-close');
    const tabClient = document.getElementById('rp-tab-client');
    const tabHost = document.getElementById('rp-tab-host');
    const tabTransfer = document.getElementById('rp-tab-transfer');
    const paneClient = document.getElementById('rp-pane-client');
    const paneHost = document.getElementById('rp-pane-host');
    const paneTransfer = document.getElementById('rp-pane-transfer');
    const transferDevSel = document.getElementById('rp-transfer-device') as HTMLSelectElement | null;
    const transferGameSel = document.getElementById('rp-transfer-game') as HTMLSelectElement | null;
    const btnTransferRefresh = document.getElementById('btn-rp-transfer-refresh');
    const btnTransferSend = document.getElementById('btn-rp-transfer-send') as HTMLButtonElement | null;
    const transferStatus = document.getElementById('rp-transfer-status');

    const devPills = document.getElementById('dev-pills');
    const devStatus = document.getElementById('dev-status');
    const devRemoteGrid = document.getElementById('dev-remote-grid');
    const btnDevRefresh = document.getElementById('btn-dev-refresh');
    const btnDevModePull = document.getElementById('btn-dev-mode-pull');
    const btnDevModeSend = document.getElementById('btn-dev-mode-send');
    const btnDevRetry = document.getElementById('btn-dev-retry');
    const devProgWrap = document.getElementById('dev-progress-wrap');
    const devProgFill = document.getElementById('dev-progress-fill');
    const devSelPanel = document.getElementById('dev-selected-panel');
    const devSelTitle = document.getElementById('dev-sel-title');
    const devSelMeta = document.getElementById('dev-sel-meta');
    const devSelItems = document.getElementById('dev-sel-items');
    const btnDevSelClose = document.getElementById('btn-dev-sel-close');
    const btnDevTransferSelected = document.getElementById('btn-dev-transfer-selected') as HTMLButtonElement | null;
    const btnDevTransferAll = document.getElementById('btn-dev-transfer-all') as HTMLButtonElement | null;

    let devMode: 'pull' | 'send' = 'pull';
    let remoteGames: DeviceCatalogEntry[] = [];
    let localGames: DeviceCatalogEntry[] = [];
    let selectedGameHash = '';
    let devProgHideTimer: number | null = null;
    let devRefreshSeq = 0;

    const fmtBytes = (bytes: number): string => {
      if (!bytes || bytes <= 0) return '0 KB';
      if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
      return `${Math.max(1, Math.round(bytes / 1024))} KB`;
    };

    const updateDevProgress = (pct: number) => {
      if (!devProgWrap || !devProgFill) return;
      if (devProgHideTimer !== null) {
        clearTimeout(devProgHideTimer);
        devProgHideTimer = null;
      }
      devProgWrap.classList.remove('hidden');
      devProgFill.style.width = `${Math.max(0, Math.min(100, pct))}%`;
      if (pct >= 100) {
        devProgHideTimer = window.setTimeout(() => {
          devProgWrap.classList.add('hidden');
          devProgFill.style.width = '0%';
          devProgHideTimer = null;
        }, 1200);
      }
    };

    const getActiveDevice = (): AccountOnlineDevice | null =>
      this.onlineSyncDevices.find((d) => d.clientId === this.selectedSyncDeviceId) ||
      this.onlineSyncDevices[0] ||
      null;

    const buildLocalCatalog = async (): Promise<DeviceCatalogEntry[]> => {
      const metas = await romCache.listMeta().catch(() => []);
      const out: DeviceCatalogEntry[] = [];
      for (const m of metas) {
        const slots = await romCache.listStateSlots(m.hash).catch(() => []);
        out.push({
          hash: m.hash,
          name: m.name,
          displayTitle: m.displayTitle || m.name.replace(/\.[^.]+$/, ''),
          consoleType: m.consoleType,
          size: m.size,
          playTimeSec: m.playTimeSec || 0,
          saveSlots: slots.map((s) => s.slot),
          saveSlotDetails: slots.map((s) => ({
            slot: s.slot,
            size: s.size || 0,
            savedAt: s.savedAt || 0,
          })),
        });
      }
      return out;
    };

    const renderSelectedGamePanel = () => {
      if (!devSelPanel || !devSelTitle || !devSelMeta || !devSelItems) return;
      const list = devMode === 'pull' ? remoteGames : localGames;
      const game = list.find((g) => g.hash === selectedGameHash);
      if (!game) {
        devSelPanel.classList.add('hidden');
        return;
      }
      const activeDev = getActiveDevice();
      const details =
        game.saveSlotDetails && game.saveSlotDetails.length
          ? game.saveSlotDetails
          : (game.saveSlots || []).map((slot) => ({ slot, size: 0, savedAt: 0 }));

      devSelPanel.classList.remove('hidden');
      devSelTitle.textContent = game.displayTitle || game.name;
      const dirLabel = devMode === 'pull'
        ? (activeDev ? `Pull from ${activeDev.deviceName}` : 'Select an online device to pull')
        : (activeDev ? `Send to ${activeDev.deviceName}` : 'Select an online device to send');
      devSelMeta.textContent = `${game.consoleType.toUpperCase()} · ${fmtBytes(game.size)} · ${details.length} save(s) · ${dirLabel}`;

      devSelItems.innerHTML = '';
      const romLabel = document.createElement('label');
      romLabel.className = 'ws-dev-check-item';
      const romChk = document.createElement('input');
      romChk.type = 'checkbox';
      romChk.checked = true;
      romChk.dataset.kind = 'rom';
      const romTxt = document.createElement('span');
      const romStrong = document.createElement('strong');
      romStrong.textContent = 'Game ROM';
      const romSmall = document.createElement('small');
      romSmall.textContent = `${game.name} · ${fmtBytes(game.size)}`;
      romTxt.append(romStrong, romSmall);
      romLabel.append(romChk, romTxt);
      devSelItems.appendChild(romLabel);

      if (!details.length) {
        const emptySaves = document.createElement('div');
        emptySaves.className = 'hint';
        emptySaves.style.cssText = 'display:flex;align-items:center;padding:8px 10px;';
        emptySaves.textContent = 'No save states for this game.';
        devSelItems.appendChild(emptySaves);
      } else {
        for (const s of details) {
          const sLabel = document.createElement('label');
          sLabel.className = 'ws-dev-check-item';
          const sChk = document.createElement('input');
          sChk.type = 'checkbox';
          sChk.checked = true;
          sChk.dataset.kind = 'save';
          sChk.dataset.slot = String(s.slot);
          const sTxt = document.createElement('span');
          const sStrong = document.createElement('strong');
          sStrong.textContent = `Save Slot #${s.slot}`;
          const sSmall = document.createElement('small');
          const dateTxt = s.savedAt ? new Date(s.savedAt).toLocaleDateString() : '';
          sSmall.textContent = [s.size ? fmtBytes(s.size) : '', dateTxt].filter(Boolean).join(' · ') || 'Saved state';
          sTxt.append(sStrong, sSmall);
          sLabel.append(sChk, sTxt);
          devSelItems.appendChild(sLabel);
        }
      }

      if (btnDevTransferSelected) {
        btnDevTransferSelected.textContent = devMode === 'pull' ? 'Pull Selected' : 'Send Selected';
        btnDevTransferSelected.disabled = !activeDev;
      }
      if (btnDevTransferAll) {
        btnDevTransferAll.textContent = devMode === 'pull' ? 'Pull Game + All Saves' : 'Send Game + All Saves';
        btnDevTransferAll.classList.toggle('hidden', details.length === 0);
        btnDevTransferAll.disabled = !activeDev;
      }
    };

    const renderDevGamesGrid = () => {
      if (!devRemoteGrid) return;
      devRemoteGrid.innerHTML = '';
      const list = devMode === 'pull' ? remoteGames : localGames;
      const activeDev = getActiveDevice();
      if (devMode === 'pull' && !activeDev) {
        devRemoteGrid.innerHTML = '<div class="hint">Sign in on 2+ devices (PC / Android) and select an online device above to pull games.</div>';
        renderSelectedGamePanel();
        return;
      }
      if (!list.length) {
        devRemoteGrid.innerHTML =
          devMode === 'pull'
            ? '<div class="hint">No cached games found on that device yet.</div>'
            : '<div class="hint">No cached games on this device yet.</div>';
        renderSelectedGamePanel();
        return;
      }
      for (const g of list) {
        const card = document.createElement('div');
        card.className = 'gcard' + (selectedGameHash === g.hash ? ' dev-selected' : '');
        card.style.cursor = 'pointer';
        card.addEventListener('click', () => {
          selectedGameHash = g.hash;
          devRemoteGrid.querySelectorAll('.gcard').forEach((c) => c.classList.remove('dev-selected'));
          card.classList.add('dev-selected');
          renderSelectedGamePanel();
          devSelPanel?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
        });
        const body = document.createElement('div');
        body.className = 'gcard-body';
        body.style.padding = '12px';
        const title = document.createElement('div');
        title.className = 'gcard-title';
        title.textContent = g.displayTitle || g.name;
        const meta = document.createElement('div');
        meta.className = 'gcard-meta';
        const saveCount = (g.saveSlotDetails?.length ?? g.saveSlots?.length ?? 0);
        meta.textContent = `${g.consoleType.toUpperCase()} · ${fmtBytes(g.size)} · ${saveCount ? `${saveCount} save(s)` : 'No saves'}`;
        const hintEl = document.createElement('div');
        hintEl.className = 'hint';
        hintEl.style.marginTop = '6px';
        hintEl.textContent = selectedGameHash === g.hash ? 'Selected — choose ROM / saves above' : 'Click to choose ROM & saves';
        body.append(title, meta, hintEl);
        card.appendChild(body);
        devRemoteGrid.appendChild(card);
      }
      renderSelectedGamePanel();
    };

    const setDevMode = (mode: 'pull' | 'send') => {
      devMode = mode;
      selectedGameHash = '';
      btnDevModePull?.classList.toggle('active', mode === 'pull');
      btnDevModePull?.setAttribute('aria-selected', String(mode === 'pull'));
      btnDevModeSend?.classList.toggle('active', mode === 'send');
      btnDevModeSend?.setAttribute('aria-selected', String(mode === 'send'));
      if (mode === 'send') {
        void (async () => {
          localGames = await buildLocalCatalog();
          renderDevGamesGrid();
          const activeDev = getActiveDevice();
          if (devStatus) {
            devStatus.textContent = activeDev
              ? `Select a game from this device to send to ${activeDev.deviceName}.`
              : 'Select an online target device above to send games or saves.';
          }
        })();
      } else {
        btnDevRetry?.classList.add('hidden');
        renderDevGamesGrid();
        const activeDev = getActiveDevice();
        if (devStatus) {
          devStatus.textContent = activeDev
            ? `${remoteGames.length} cached games on ${activeDev.deviceName} (${activeDev.platform.toUpperCase()})`
            : 'No other online devices signed into your account right now.';
        }
      }
    };

    const deviceSync = new DeviceSyncManager(
      this.resolveEffectiveServerUrl() || 'https://mrtcade.online',
      () => this.account.getToken() || '',
      (targetClientId, signal) => this.p2pChat.sendDeviceSyncSignal(targetClientId, signal),
      {
        getIceServers: () => this.p2pChat.getIceServers(),
        onProgress: (dir, name, pct) => {
          const msg = dir === 'send' ? `Sending "${name}"… ${pct}%` : `Receiving "${name}" from your other device… ${pct}%`;
          if (transferStatus) transferStatus.textContent = msg;
          if (devStatus) devStatus.textContent = msg;
          updateDevProgress(pct);
          this.setStatus(msg, 'ok');
        },
        onError: (errMsg) => {
          if (devStatus) devStatus.textContent = errMsg;
          btnDevRetry?.classList.remove('hidden');
          this.setStatus(errMsg, 'err');
        },
        onCatalogRequested: async () => buildLocalCatalog(),
        onGameRequested: async (fromClientId, romHash) => {
          try {
            const rom = await romCache.get(romHash);
            if (!rom?.data?.byteLength) {
              await deviceSync.sendError(fromClientId, 'Requested game ROM not found on remote device.');
              return;
            }
            await deviceSync.sendFile(fromClientId, 'rom', rom.name, rom.data, rom.hash);
          } catch (e: any) {
            await deviceSync.sendError(fromClientId, `Failed to send game: ${e?.message || e}`);
          }
        },
        onSaveRequested: async (fromClientId, romHash, slot) => {
          try {
            const st = await romCache.loadStateSlot(romHash, slot);
            if (!st?.bytes?.byteLength) {
              await deviceSync.sendError(fromClientId, `Save Slot #${slot} not found on remote device.`);
              return;
            }
            await deviceSync.sendFile(fromClientId, 'save', `save_slot_${slot}.state`, st.bytes, romHash, {
              slot,
              romHash,
            });
          } catch (e: any) {
            await deviceSync.sendError(fromClientId, `Failed to send save: ${e?.message || e}`);
          }
        },
        onFileReceived: async (kind, name, bytes, sha256, extra) => {
          try {
            if (kind === 'save') {
              const rHash = extra?.romHash || sha256;
              const slot = Math.max(1, Math.min(5, Number(extra?.slot || 1)));
              if (!rHash) return;
              await romCache.saveStateSlot(rHash, slot, bytes, '', 0);
              const msg = `Received Save Slot #${slot} (${fmtBytes(bytes.byteLength)}) from your other device!`;
              if (devStatus) devStatus.textContent = msg;
              this.setStatus(msg, 'ok');
              if (devMode === 'send') {
                localGames = await buildLocalCatalog();
                renderDevGamesGrid();
              }
              return;
            }
            const ext = name.split('.').pop()?.toLowerCase() || 'nes';
            const conMap: Record<string, ConsoleType> = {
              nes: 'nes',
              sfc: 'snes', smc: 'snes',
              gba: 'gba', gbc: 'gba', gb: 'gba',
              md: 'sega', gen: 'sega', smd: 'sega',
              n64: 'n64', z64: 'n64', v64: 'n64',
              bin: 'ps1', chd: 'ps1', cue: 'ps1', iso: 'ps1', pbp: 'ps1',
              cso: 'psp',
              swf: 'flash',
              html: 'web', htm: 'web',
            };
            const hash = sha256 || (await computeSha256Hex(bytes));
            await romCache.put({
              name,
              size: bytes.byteLength,
              hash,
              consoleType: conMap[ext] || 'nes',
              data: bytes,
            });
            void this.refreshHubLibrary();
            this.setStatus(`Received "${name}" from your other device — ready in Library!`, 'ok');
            if (transferStatus) transferStatus.textContent = `Received "${name}" and saved to Library!`;
            if (devStatus) devStatus.textContent = `Received "${name}" and saved to Library!`;
            if (devMode === 'send') {
              localGames = await buildLocalCatalog();
              renderDevGamesGrid();
            }
          } catch (e: any) {
            this.setStatus(`Failed to save received file: ${e?.message || e}`, 'err');
          }
        },
      }
    );
    this.deviceSync = deviceSync;
    this.p2pChat.setOnDeviceSyncSignal((fromClientId, signal) => {
      deviceSync.setBaseUrl(this.resolveEffectiveServerUrl() || 'https://mrtcade.online');
      void deviceSync.handleSignal(fromClientId, signal);
    });

    const loadRemoteDeviceCatalog = async (dev: AccountOnlineDevice) => {
      this.selectedSyncDeviceId = dev.clientId;
      btnDevRetry?.classList.add('hidden');
      if (devMode === 'pull' && devRemoteGrid) {
        devRemoteGrid.innerHTML = '<div class="hint">Connecting peer-to-peer to fetch games &amp; save states…</div>';
      }
      if (devStatus) devStatus.textContent = `Fetching library from ${dev.deviceName}…`;
      try {
        remoteGames = await deviceSync.requestCatalog(dev.clientId);
        if (devStatus) devStatus.textContent = `${remoteGames.length} cached games found on ${dev.deviceName} (${dev.platform.toUpperCase()}) — click a game to choose ROM & saves.`;
        if (devMode === 'pull') renderDevGamesGrid();
        else renderSelectedGamePanel();
      } catch (e: any) {
        remoteGames = [];
        btnDevRetry?.classList.remove('hidden');
        if (devStatus) devStatus.textContent = `Could not reach ${dev.deviceName}: ${e?.message || e}`;
        if (devMode === 'pull' && devRemoteGrid) {
          devRemoteGrid.innerHTML = '<div class="hint">Device unreachable over P2P. Keep both devices online and click Reconnect.</div>';
        }
        renderSelectedGamePanel();
      }
    };

    const runDeviceTransfer = async (forceAll: boolean) => {
      const activeDev = getActiveDevice();
      const list = devMode === 'pull' ? remoteGames : localGames;
      const game = list.find((g) => g.hash === selectedGameHash);
      if (!activeDev) {
        if (devStatus) devStatus.textContent = 'Select an online target device first.';
        return;
      }
      if (!game) {
        if (devStatus) devStatus.textContent = 'Select a game card first.';
        return;
      }
      let includeRom = forceAll;
      const slots: number[] = [];
      if (forceAll) {
        const allSlots =
          game.saveSlotDetails && game.saveSlotDetails.length
            ? game.saveSlotDetails.map((s) => s.slot)
            : (game.saveSlots || []);
        slots.push(...allSlots);
      } else if (devSelItems) {
        devSelItems.querySelectorAll<HTMLInputElement>('input[type="checkbox"]:checked').forEach((chk) => {
          if (chk.dataset.kind === 'rom') includeRom = true;
          else if (chk.dataset.kind === 'save' && chk.dataset.slot) {
            const n = Number(chk.dataset.slot);
            if (Number.isFinite(n) && n >= 1) slots.push(n);
          }
        });
      }
      if (!includeRom && !slots.length) {
        if (devStatus) devStatus.textContent = 'Select Game ROM or at least one Save Slot.';
        return;
      }
      if (btnDevTransferSelected) btnDevTransferSelected.disabled = true;
      if (btnDevTransferAll) btnDevTransferAll.disabled = true;
      try {
        if (devMode === 'pull') {
          if (devStatus) devStatus.textContent = `Requesting ${includeRom ? 'ROM' : ''}${includeRom && slots.length ? ' + ' : ''}${slots.length ? `${slots.length} save(s)` : ''} for "${game.displayTitle}" from ${activeDev.deviceName}…`;
          await deviceSync.requestGameAndSaves(activeDev.clientId, game.hash, includeRom, slots);
        } else {
          if (includeRom) {
            const rom = await romCache.get(game.hash);
            if (!rom?.data?.byteLength) throw new Error('ROM data not found locally.');
            await deviceSync.sendFile(activeDev.clientId, 'rom', rom.name, rom.data, rom.hash);
          }
          for (const slotNum of slots) {
            const st = await romCache.loadStateSlot(game.hash, slotNum);
            if (!st?.bytes?.byteLength) throw new Error(`Save Slot #${slotNum} is empty for that game.`);
            await deviceSync.sendFile(activeDev.clientId, 'save', `save_slot_${slotNum}.state`, st.bytes, game.hash, {
              slot: slotNum,
              romHash: game.hash,
            });
          }
          if (devStatus) devStatus.textContent = `Sent selected items for "${game.displayTitle}" to ${activeDev.deviceName}!`;
        }
      } catch (e: any) {
        if (devStatus) devStatus.textContent = `Transfer failed: ${e?.message || e}`;
        btnDevRetry?.classList.remove('hidden');
      } finally {
        if (btnDevTransferSelected) btnDevTransferSelected.disabled = false;
        if (btnDevTransferAll) btnDevTransferAll.disabled = false;
      }
    };

    const refreshDevicesPage = async () => {
      const seq = ++devRefreshSeq;
      deviceSync.setBaseUrl(this.resolveEffectiveServerUrl() || 'https://mrtcade.online');
      btnDevRetry?.classList.add('hidden');
      localGames = await buildLocalCatalog();
      if (seq !== devRefreshSeq) return;
      if (devPills) {
        if (!this.account.getToken()) {
          this.onlineSyncDevices = [];
          remoteGames = [];
          devPills.innerHTML = '<div class="hint">Sign in with your mrtcade account to see your other PC &amp; Android devices.</div>';
          renderDevGamesGrid();
          return;
        }
        const myCid = getClientId();
        const rawDevs = (await deviceSync.listOnlineDevices().catch(() => [])).filter((d) => d.clientId !== myCid);
        if (seq !== devRefreshSeq) return;
        const seenCid = new Set<string>();
        const devs = rawDevs.filter((d) => {
          if (!d?.clientId || seenCid.has(d.clientId)) return false;
          seenCid.add(d.clientId);
          return true;
        });
        devPills.innerHTML = '';
        this.onlineSyncDevices = devs;
        if (!devs.length) {
          remoteGames = [];
          selectedGameHash = '';
          devPills.innerHTML = '<div class="hint">No other online devices signed into your account right now.</div>';
          renderDevGamesGrid();
          if (devStatus) devStatus.textContent = 'Keep another PC or Android device signed into your account to pull or send games.';
          return;
        }
        const activeDev = devs.find((d) => d.clientId === this.selectedSyncDeviceId) || devs[0];
        this.selectedSyncDeviceId = activeDev.clientId;
        for (const d of devs) {
          const btn = document.createElement('button');
          btn.type = 'button';
          btn.className = 'ws-device-pill' + (activeDev.clientId === d.clientId ? ' active' : '');
          btn.textContent = `${d.deviceName} · ${d.platform.toUpperCase()}`;
          btn.addEventListener('click', () => {
            devPills.querySelectorAll('.ws-device-pill').forEach((x) => x.classList.remove('active'));
            btn.classList.add('active');
            selectedGameHash = '';
            void loadRemoteDeviceCatalog(d);
          });
          devPills.appendChild(btn);
        }
        if (devMode === 'send') renderDevGamesGrid();
        void loadRemoteDeviceCatalog(activeDev);
      }
    };
    this.refreshDevicesUiFn = refreshDevicesPage;
    btnDevRefresh?.addEventListener('click', () => void refreshDevicesPage());
    btnDevModePull?.addEventListener('click', () => setDevMode('pull'));
    btnDevModeSend?.addEventListener('click', () => setDevMode('send'));
    btnDevSelClose?.addEventListener('click', () => {
      selectedGameHash = '';
      renderDevGamesGrid();
    });
    btnDevRetry?.addEventListener('click', () => {
      const activeDev = getActiveDevice();
      if (!activeDev) {
        void refreshDevicesPage();
        return;
      }
      deviceSync.resetPeer(activeDev.clientId);
      void loadRemoteDeviceCatalog(activeDev);
    });
    btnDevTransferSelected?.addEventListener('click', () => void runDeviceTransfer(false));
    btnDevTransferAll?.addEventListener('click', () => void runDeviceTransfer(true));

    const refreshTransferUi = async () => {
      deviceSync.setBaseUrl(this.resolveEffectiveServerUrl() || 'https://mrtcade.online');
      if (transferGameSel) {
        const metas = await romCache.listMeta().catch(() => []);
        transferGameSel.innerHTML = '';
        if (!metas.length) {
          transferGameSel.add(new Option('No cached games in Library', ''));
        } else {
          for (const m of metas) {
            const lbl = `${m.displayTitle || m.name} (${m.consoleType.toUpperCase()} · ${(m.size / 1024).toFixed(0)} KB)`;
            transferGameSel.add(new Option(lbl, m.hash));
          }
        }
      }
      if (transferDevSel) {
        transferDevSel.innerHTML = '';
        if (!this.account.getToken()) {
          transferDevSel.add(new Option('Sign in to see your other online PCs', ''));
          return;
        }
        const myCid = getClientId();
        const devs = (await deviceSync.listOnlineDevices().catch(() => [])).filter((d) => d.clientId !== myCid);
        if (!devs.length) {
          transferDevSel.add(new Option('No other online computers under your account', ''));
        } else {
          for (const d of devs) {
            transferDevSel.add(new Option(`${d.deviceName} (${d.platform.toUpperCase()})`, d.clientId));
          }
        }
      }
    };
    btnTransferRefresh?.addEventListener('click', () => void refreshTransferUi());
    btnTransferSend?.addEventListener('click', async () => {
      const targetCid = transferDevSel?.value || '';
      const romHash = transferGameSel?.value || '';
      if (!targetCid) {
        if (transferStatus) transferStatus.textContent = 'Select another online computer signed into your account first.';
        return;
      }
      if (!romHash) {
        if (transferStatus) transferStatus.textContent = 'Select a cached game to send.';
        return;
      }
      const rom = await romCache.get(romHash);
      if (!rom || !rom.data?.byteLength) {
        if (transferStatus) transferStatus.textContent = 'Could not read cached ROM data.';
        return;
      }
      if (btnTransferSend) btnTransferSend.disabled = true;
      try {
        if (transferStatus) transferStatus.textContent = `Connecting P2P to target computer…`;
        await deviceSync.sendFile(targetCid, 'rom', rom.name, rom.data, rom.hash);
        if (transferStatus) transferStatus.textContent = `Sent "${rom.name}" successfully!`;
      } catch (e: any) {
        if (transferStatus) transferStatus.textContent = `Transfer failed: ${e?.message || e}`;
      } finally {
        if (btnTransferSend) btnTransferSend.disabled = false;
      }
    });

    const pairedView = document.getElementById('rp-paired-view');
    const pairedHostsList = document.getElementById('rp-paired-hosts-list');
    const btnRefreshHosts = document.getElementById('btn-rp-refresh-hosts');
    const directP2PChk = document.getElementById('rp-direct-p2p-chk') as HTMLInputElement | null;
    const pairCodeInput = document.getElementById('rp-pair-code-input') as HTMLInputElement | null;
    const btnPairClaim = document.getElementById('btn-rp-pair-claim');
    const clientStatus = document.getElementById('rp-client-status');

    const remoteLibView = document.getElementById('rp-remote-lib-view');
    const btnLibBack = document.getElementById('btn-rp-lib-back');
    const libHostName = document.getElementById('rp-lib-host-name');
    const btnLibDesktop = document.getElementById('btn-rp-lib-desktop');
    const btnLibStopGame = document.getElementById('btn-rp-lib-stopgame');
    const libSearch = document.getElementById('rp-lib-search') as HTMLInputElement | null;
    const libFilters = document.getElementById('rp-lib-filters');
    const libStatus = document.getElementById('rp-lib-status');
    const libGrid = document.getElementById('rp-lib-grid');

    const hostReadyChk = document.getElementById('rp-host-ready-chk') as HTMLInputElement | null;
    const hostQualityEl = document.getElementById('rp-host-quality') as HTMLSelectElement | null;
    const permKbd = document.getElementById('rp-perm-kbd') as HTMLInputElement | null;
    const permMouse = document.getElementById('rp-perm-mouse') as HTMLInputElement | null;
    const permPad = document.getElementById('rp-perm-pad') as HTMLInputElement | null;
    const btnPairOpen = document.getElementById('btn-rp-pair-open');
    const btnManualCapture = document.getElementById('btn-rp-manual-capture');
    const btnStopHost = document.getElementById('btn-rp-stop-host');
    const hostCodeBox = document.getElementById('rp-host-code-box');
    const hostCodeVal = document.getElementById('rp-host-code-val');
    const btnCopyCode = document.getElementById('btn-rp-copy-code');
    const hostStatus = document.getElementById('rp-host-status');
    const vigemStatus = document.getElementById('rp-vigem-status');
    const pairedClientsList = document.getElementById('rp-paired-clients-list');

    const viewer = document.getElementById('rp-viewer');
    const video = document.getElementById('rp-video') as HTMLVideoElement | null;
    const directCanvas = document.getElementById('rp-direct-canvas') as HTMLCanvasElement | null;
    const directCtx = directCanvas?.getContext('2d', { alpha: false, desynchronized: true }) || null;
    const loadingOverlay = document.getElementById('rp-loading-overlay');
    const loadingTitle = document.getElementById('rp-loading-title');
    const viewerTitle = document.getElementById('rp-viewer-title');
    const viewerStats = document.getElementById('rp-viewer-stats');
    const qmStatsSub = document.getElementById('rp-qm-stats-sub');
    const qmDrawer = document.getElementById('rp-quick-drawer');
    const qmBackdrop = document.getElementById('rp-qm-backdrop');
    const btnOpenQm = document.getElementById('btn-rp-open-qm');
    const btnCloseQm = document.getElementById('btn-rp-close-qm');
    const qmPadTypeSel = document.getElementById('rp-qm-pad-type') as HTMLSelectElement | null;
    const qmDriverNote = document.getElementById('rp-qm-driver-note');
    const padBadge = document.getElementById('rp-pad-badge');
    const btnOpenGames = document.getElementById('btn-rp-open-games');
    const btnStopGameViewer = document.getElementById('btn-rp-stop-game');
    const viewerResSel = document.getElementById('rp-viewer-res') as HTMLSelectElement | null;
    const btnTransport = document.getElementById('btn-rp-transport');
    const btnAudioMute = document.getElementById('btn-rp-audio-mute');
    const btnModeMouse = document.getElementById('btn-rp-mode-mouse');
    const btnModePad = document.getElementById('btn-rp-mode-pad');
    const btnModeKbd = document.getElementById('btn-rp-mode-kbd');
    const btnUnmute = document.getElementById('btn-rp-unmute');
    const btnFull = document.getElementById('btn-rp-fullscreen');
    const btnDisconnect = document.getElementById('btn-rp-disconnect');
    const kbdTrap = document.getElementById('rp-kbd-trap') as HTMLInputElement | null;
    const touchPad = document.getElementById('rp-touch-pad');

    if (!dlg || !btnTop || !viewer || !video) return;

    const myDeviceId = getClientId();
    const myPlatform = detectPlatform();
    const rpHost = new SoloRemotePlayHost();
    const rpClient = new SoloRemotePlayClient();

    type RemoteGameItem = { id: string; title: string; system: string; coverUrl?: string; source?: string; playtimeSec?: number; steamAppId?: string; remoteKind?: 'station' | 'cached' };
    const hostOnlineMap = new Map<string, { online: boolean; hostName: string }>();
    let activePairCode = '';
    let activeStreamClientId = ''; // on PC: currently connected deviceId
    let activeHostDeviceId = '';   // on Mobile/Client: currently connected/browsing PC deviceId
    let activePairToken = '';      // on Mobile/Client: pairToken for activeHostDeviceId
    let remoteLibGames: RemoteGameItem[] = [];
    let remoteLibFilter = 'all';
    let inputMode: 'mouse' | 'pad' = 'mouse';
    let padPreset: 'xbox' | 'dualsense' | 'ds4' | 'kb3d' | 'kb2d' | 'racing' = 'kb3d';
    let remoteHostHasVigem = false;
    let lastXboxSig = '';
    let padPollRaf: number | null = null;
    let statsTimer: number | null = null;
    const heldPadKeys = new Set<string>();
    const heldPadMouseBtns = new Set<number>();

    const setQmOpen = (open: boolean) => {
      qmDrawer?.classList.toggle('hidden', !open);
      qmBackdrop?.classList.toggle('hidden', !open);
    };
    btnOpenQm?.addEventListener('click', (e) => { e.stopPropagation(); setQmOpen(true); });
    btnCloseQm?.addEventListener('click', () => setQmOpen(false));
    qmBackdrop?.addEventListener('click', () => setQmOpen(false));

    // Top-edge swipe-down & Shift+Tab opens Remote Play Quick Menu
    let qmSwipeY: number | null = null;
    viewer.addEventListener('touchstart', (e) => {
      if (e.touches.length === 1 && e.touches[0].clientY <= 36) qmSwipeY = e.touches[0].clientY;
      else qmSwipeY = null;
    }, { passive: true });
    viewer.addEventListener('touchmove', (e) => {
      if (qmSwipeY !== null && e.touches[0].clientY - qmSwipeY > 56) {
        qmSwipeY = null;
        setQmOpen(true);
      }
    }, { passive: true });
    viewer.addEventListener('touchend', () => { qmSwipeY = null; }, { passive: true });
    window.addEventListener('keydown', (e) => {
      if (viewer.classList.contains('hidden')) return;
      if (e.shiftKey && e.key === 'Tab') {
        e.preventDefault();
        setQmOpen(Boolean(qmDrawer?.classList.contains('hidden')));
      }
    });

    const updatePadPresetLabel = () => {
      if (qmPadTypeSel) qmPadTypeSel.value = padPreset;
      if (!qmDriverNote) return;
      const lblMap: Record<string, string> = {
        kb3d: '3D Action / FPS (Sticks + Mouse)',
        kb2d: '2D / Retro (D-Pad + Keys)',
        racing: 'Racing (Triggers + Steer)',
        xbox: 'Xbox 360',
        dualsense: 'PS5 DualSense',
        ds4: 'PS4 DualShock 4',
      };
      const label = lblMap[padPreset] || 'Controller';
      qmDriverNote.textContent = remoteHostHasVigem && (padPreset === 'xbox' || padPreset === 'dualsense' || padPreset === 'ds4')
        ? `${label} active — direct controller mode.`
        : `${label} active — built-in zero-driver input (no installs needed).`;
      qmDriverNote.style.color = 'var(--phos)';
    };
    updatePadPresetLabel();

    const refreshVigemStatusUi = async () => {
      if (!vigemStatus) return;
      vigemStatus.textContent = '';
      vigemStatus.style.display = 'none';
    };

    if (directP2PChk) {
      directP2PChk.checked = Boolean(this.settings.rpDirectP2POnly);
      directP2PChk.addEventListener('change', () => {
        this.settings.rpDirectP2POnly = directP2PChk.checked;
        saveSettings(this.settings);
        this.syncSettingInputs();
      });
    }
    const isDirectOnly = (): boolean => Boolean(directP2PChk?.checked || this.settings.rpDirectP2POnly);

    const releaseAllPadInputs = () => {
      for (const code of heldPadKeys) {
        const vk = codeToWinVk(code);
        if (vk > 0) rpClient.sendInput({ kind: 'key', code, vk, down: false });
      }
      heldPadKeys.clear();
      for (const btn of heldPadMouseBtns) {
        rpClient.sendInput({ kind: 'mouse', action: 'up', btn });
      }
      heldPadMouseBtns.clear();
    };

    const setPadKey = (code: string, down: boolean) => {
      if (down && !heldPadKeys.has(code)) {
        heldPadKeys.add(code);
        const vk = codeToWinVk(code);
        if (vk > 0) rpClient.sendInput({ kind: 'key', code, vk, down: true });
      } else if (!down && heldPadKeys.has(code)) {
        heldPadKeys.delete(code);
        const vk = codeToWinVk(code);
        if (vk > 0) rpClient.sendInput({ kind: 'key', code, vk, down: false });
      }
    };

    const setPadMouseBtn = (btn: number, down: boolean) => {
      if (down && !heldPadMouseBtns.has(btn)) {
        heldPadMouseBtns.add(btn);
        rpClient.sendInput({ kind: 'mouse', action: 'down', btn });
      } else if (!down && heldPadMouseBtns.has(btn)) {
        heldPadMouseBtns.delete(btn);
        rpClient.sendInput({ kind: 'mouse', action: 'up', btn });
      }
    };

    const startPadAndStatsLoops = () => {
      stopPadAndStatsLoops();
      if (viewerStats) {
        viewerStats.textContent = 'CONNECTING';
      }
      if (qmStatsSub) qmStatsSub.textContent = 'Connecting…';
      statsTimer = window.setInterval(async () => {
        if (viewer.classList.contains('hidden')) return;
        const st = await rpClient.getLiveStats();
        const mbps = st.kbps > 0 ? `${(st.kbps / 1000).toFixed(1)} Mbps` : '…';
        const fpsTxt = st.fps > 0 ? `${st.fps}fps` : '';
        const modeTxt = st.mode ? `${st.mode} ` : '';
        const fullTxt = `${modeTxt}${st.path}${st.rttMs ? ` · ${st.rttMs}ms` : ''} · ${mbps}${fpsTxt ? ` · ${fpsTxt}` : ''}`;
        if (viewerStats) {
          viewerStats.textContent = `${modeTxt}${fpsTxt || st.path}${st.rttMs ? ` · ${st.rttMs}ms` : ''}`;
        }
        if (qmStatsSub) qmStatsSub.textContent = fullTxt;
      }, 1500);

      const poll = () => {
        if (viewer.classList.contains('hidden')) return;
        // Smart Android/Desktop gamepad picker: ignore virtual sensor/fingerprint devices!
        const allPads = getPhysicalGamepads();
        const pad = allPads[0] || null;
        if (pad) {
          const b = (i: number) => Boolean(pad.buttons[i]?.pressed || (pad.buttons[i]?.value ?? 0) > 0.35);
          const lx = pad.axes[0] ?? 0;
          const ly = pad.axes[1] ?? 0;
          const rx = pad.axes[2] ?? 0;
          const ry = pad.axes[3] ?? 0;
          const hatX = pad.axes.length >= 7 ? (pad.axes[6] ?? 0) : 0;
          const hatY = pad.axes.length >= 8 ? (pad.axes[7] ?? 0) : 0;
          const dead = 0.26;

          const up = ly < -dead || hatY < -0.5 || b(12);
          const down = ly > dead || hatY > 0.5 || b(13);
          const left = lx < -dead || hatX < -0.5 || b(14);
          const right = lx > dead || hatX > 0.5 || b(15);

          const wantsVirtualPad = padPreset === 'xbox' || padPreset === 'ds4' || padPreset === 'dualsense';
          if (wantsVirtualPad && remoteHostHasVigem) {
            // Native Xbox 360 / DualShock 4 / DualSense virtual controller via ViGEmBus!
            let wButtons = 0;
            if (b(12) || hatY < -0.5) wButtons |= 0x0001; // DPAD_UP
            if (b(13) || hatY > 0.5) wButtons |= 0x0002;  // DPAD_DOWN
            if (b(14) || hatX < -0.5) wButtons |= 0x0004; // DPAD_LEFT
            if (b(15) || hatX > 0.5) wButtons |= 0x0008;  // DPAD_RIGHT
            if (b(9)) wButtons |= 0x0010;  // START / OPTIONS
            if (b(8)) wButtons |= 0x0020;  // BACK / SHARE
            if (b(10)) wButtons |= 0x0040; // L3
            if (b(11)) wButtons |= 0x0080; // R3
            if (b(4)) wButtons |= 0x0100;  // LB / L1
            if (b(5)) wButtons |= 0x0200;  // RB / R1
            if (b(16)) wButtons |= 0x0400; // GUIDE / PS
            if (b(0)) wButtons |= 0x1000;  // A / Cross
            if (b(1)) wButtons |= 0x2000;  // B / Circle
            if (b(2)) wButtons |= 0x4000;  // X / Square
            if (b(3)) wButtons |= 0x8000;  // Y / Triangle

            const ltVal = Math.max(0, Math.min(255, Math.round((pad.buttons[6]?.value ?? (b(6) ? 1 : 0)) * 255)));
            const rtVal = Math.max(0, Math.min(255, Math.round((pad.buttons[7]?.value ?? (b(7) ? 1 : 0)) * 255)));
            const toAxis = (v: number, invert = false) => {
              const adj = Math.abs(v) < 0.08 ? 0 : (invert ? -v : v);
              return Math.max(-32768, Math.min(32767, Math.round(adj * 32767)));
            };
            const sLX = toAxis(lx, false);
            const sLY = toAxis(ly, true); // +Y is UP
            const sRX = toAxis(rx, false);
            const sRY = toAxis(ry, true);
            const sig = `${padPreset},${wButtons},${ltVal},${rtVal},${sLX >> 7},${sLY >> 7},${sRX >> 7},${sRY >> 7}`;
            if (sig !== lastXboxSig) {
              lastXboxSig = sig;
              const vType = padPreset as 'xbox' | 'ds4' | 'dualsense';
              rpClient.sendInput({ kind: 'pad', padType: vType, buttons: wButtons, lt: ltVal, rt: rtVal, lx: sLX, ly: sLY, rx: sRX, ry: sRY });
            }
            if (padBadge) {
              padBadge.classList.remove('hidden');
              padBadge.textContent = padPreset === 'dualsense' ? 'PS5 PAD' : padPreset === 'ds4' ? 'DS4 PAD' : 'XBOX PAD';
            }
          } else {
            // Zero-driver built-in Win32 input (works on every Windows PC with no 3rd-party installs)
            if (padPreset === 'racing') {
              const gas = (pad.buttons[7]?.value ?? (b(7) ? 1 : 0)) > 0.25 || up;
              const brake = (pad.buttons[6]?.value ?? (b(6) ? 1 : 0)) > 0.25 || down;
              setPadKey('KeyW', gas);
              setPadKey('KeyS', brake);
              setPadKey('KeyA', left);
              setPadKey('KeyD', right);
              setPadKey('Space', b(0));        // Handbrake
              setPadKey('ShiftLeft', b(1));    // Nitro / Boost
              setPadKey('KeyR', b(2));         // Reset / Horn
              setPadKey('KeyC', b(3));         // Camera
              setPadKey('KeyQ', b(4));         // Shift Down
              setPadKey('KeyE', b(5));         // Shift Up
              setPadKey('Tab', b(8));
              setPadKey('Escape', b(9));
            } else if (padPreset === 'kb3d' || (wantsVirtualPad && !remoteHostHasVigem)) {
              setPadKey('KeyW', up);
              setPadKey('KeyS', down);
              setPadKey('KeyA', left);
              setPadKey('KeyD', right);
              setPadKey('Space', b(0));        // A / Cross
              setPadKey('ControlLeft', b(1));  // B / Circle
              setPadKey('KeyR', b(2));         // X / Square
              setPadKey('KeyE', b(3));         // Y / Triangle
              setPadKey('KeyQ', b(4));         // LB / L1
              setPadKey('KeyF', b(5));         // RB / R1
              setPadMouseBtn(2, b(6));         // LT / L2 -> Right Click (Aim)
              setPadMouseBtn(0, b(7));         // RT / R2 -> Left Click (Fire)
              setPadKey('Tab', b(8));          // Select / Share
              setPadKey('Escape', b(9));       // Start / Options
              setPadKey('ShiftLeft', b(10));   // L3 -> Sprint
              setPadKey('KeyC', b(11));        // R3 -> Crouch
            } else {
              setPadKey('ArrowUp', up);
              setPadKey('ArrowDown', down);
              setPadKey('ArrowLeft', left);
              setPadKey('ArrowRight', right);
              setPadKey('KeyZ', b(0));
              setPadKey('KeyX', b(1));
              setPadKey('KeyA', b(2));
              setPadKey('KeyS', b(3));
              setPadKey('KeyQ', b(4));
              setPadKey('KeyW', b(5));
              setPadKey('ShiftLeft', b(6));
              setPadKey('Space', b(7));
              setPadKey('Escape', b(8));
              setPadKey('Enter', b(9));
            }

            // Right stick -> smooth relative mouse delta (3D camera & desktop cursor)
            const rDead = 0.16;
            const magX = Math.abs(rx) > rDead ? Math.sign(rx) * Math.pow((Math.abs(rx) - rDead) / (1 - rDead), 1.6) : 0;
            const magY = Math.abs(ry) > rDead ? Math.sign(ry) * Math.pow((Math.abs(ry) - rDead) / (1 - rDead), 1.6) : 0;
            const dx = Math.round(magX * 22);
            const dy = Math.round(magY * 22);
            if (dx !== 0 || dy !== 0) {
              rpClient.sendInput({ kind: 'mouse', action: 'delta', dx, dy });
            }

            if (padBadge) {
              padBadge.classList.remove('hidden');
              padBadge.textContent = 'PAD ACTIVE';
            }
          }
        } else if (padBadge) {
          padBadge.classList.add('hidden');
        }
        padPollRaf = requestAnimationFrame(poll);
      };
      padPollRaf = requestAnimationFrame(poll);
    };

    const stopPadAndStatsLoops = () => {
      if (padPollRaf !== null) {
        cancelAnimationFrame(padPollRaf);
        padPollRaf = null;
      }
      if (statsTimer !== null) {
        clearInterval(statsTimer);
        statsTimer = null;
      }
      releaseAllPadInputs();
    };

    qmPadTypeSel?.addEventListener('change', () => {
      releaseAllPadInputs();
      const prevWasPad = padPreset === 'xbox' || padPreset === 'ds4' || padPreset === 'dualsense';
      const next = (qmPadTypeSel.value as 'xbox' | 'dualsense' | 'ds4' | 'kb3d' | 'kb2d' | 'racing') || 'kb3d';
      const nextIsPad = next === 'xbox' || next === 'ds4' || next === 'dualsense';
      if (prevWasPad && !nextIsPad && remoteHostHasVigem) {
        rpClient.sendInput({ kind: 'pad_unplug' });
      }
      lastXboxSig = '';
      padPreset = next;
      updatePadPresetLabel();
    });

    const genPairToken = (): string => {
      const buf = new Uint8Array(24);
      crypto.getRandomValues(buf);
      return Array.from(buf, (b) => b.toString(16).padStart(2, '0')).join('');
    };

    const syncPerms = () => {
      rpHost.permissions.allowKeyboard = permKbd ? permKbd.checked : true;
      rpHost.permissions.allowMouse = permMouse ? permMouse.checked : true;
      rpHost.permissions.allowGamepad = permPad ? permPad.checked : true;
    };
    permKbd?.addEventListener('change', syncPerms);
    permMouse?.addEventListener('change', syncPerms);
    permPad?.addEventListener('change', syncPerms);

    if (hostReadyChk) {
      hostReadyChk.checked = this.settings.remotePlayHostEnabled !== false;
    }

    const setTab = (tab: 'client' | 'host' | 'transfer') => {
      tabClient?.classList.toggle('on', tab === 'client');
      tabHost?.classList.toggle('on', tab === 'host');
      tabTransfer?.classList.toggle('on', tab === 'transfer');
      paneClient?.classList.toggle('hidden', tab !== 'client');
      paneHost?.classList.toggle('hidden', tab !== 'host');
      paneTransfer?.classList.toggle('hidden', tab !== 'transfer');
      if (tab === 'transfer') void refreshTransferUi();
    };
    tabClient?.addEventListener('click', () => setTab('client'));
    tabHost?.addEventListener('click', () => setTab('host'));
    tabTransfer?.addEventListener('click', () => setTab('transfer'));

    const showClientHome = () => {
      pairedView?.classList.remove('hidden');
      remoteLibView?.classList.add('hidden');
    };
    const showRemoteLib = (hostName: string) => {
      pairedView?.classList.add('hidden');
      remoteLibView?.classList.remove('hidden');
      if (libHostName) libHostName.textContent = hostName;
    };

    const ensureServerConfig = () => {
      const sigUrl = this.resolveSignalingServerUrl();
      this.roomSignaler.setServerUrl(sigUrl);
      this.roomSignaler.setAuthToken(this.account.getToken() || '');
    };

    const registerThisDeviceOnline = async () => {
      ensureServerConfig();
      const hasPeers = (this.settings.pairedRemoteHosts?.length || 0) > 0 || (this.settings.pairedRemoteClients?.length || 0) > 0;
      const wantAuto = (this.station.isDesktopHostAvailable() && this.settings.remotePlayHostEnabled !== false) || hasPeers;
      this.roomSignaler.setRemotePlayAutoReconnect(wantAuto);
      await this.roomSignaler.sendRemotePlay(
        {
          type: 'RP_DEVICE_ONLINE',
          deviceId: myDeviceId,
          name: `${this.settings.nick || 'My'} ${this.station.isDesktopHostAvailable() ? 'PC' : 'Tablet'}`,
          platform: myPlatform,
        },
        this.settings.nick
      );
    };

    this.roomSignaler.onRemotePlayOpen = () => {
      void this.roomSignaler.sendRemotePlay(
        {
          type: 'RP_DEVICE_ONLINE',
          deviceId: myDeviceId,
          name: `${this.settings.nick || 'My'} ${this.station.isDesktopHostAvailable() ? 'PC' : 'Tablet'}`,
          platform: myPlatform,
        },
        this.settings.nick
      );
    };

    const resToDims = (res: string): { width: number; height: number } => {
      if (res === '1080p') return { width: 1920, height: 1080 };
      if (res === '540p') return { width: 960, height: 540 };
      return { width: 1280, height: 720 };
    };

    const getQualityParams = () => {
      const dims = resToDims(this.settings.rpResolution || '720p');
      const fps = this.settings.rpFps === 30 ? 30 : 60;
      const quality = Math.max(45, Math.min(90, Number(this.settings.rpJpegQuality || 72)));
      const maxBitrate = Math.max(2, Math.min(20, Number(this.settings.rpBitrateMbps || 6))) * 1_000_000;
      const transport = this.settings.rpTransport === 'webrtc-h264' ? 'webrtc-h264' as const : 'direct-fast' as const;
      const audioEnabled = this.settings.rpAudioEnabled !== false;
      return { ...dims, fps, quality, maxBitrate, transport, audioEnabled };
    };

    const pushClientStreamOpts = () => {
      if (!activeHostDeviceId || !activePairToken) return;
      const dims = resToDims(this.settings.rpResolution || '720p');
      void sendSignal(activeHostDeviceId, {
        cmd: 'UPDATE_STREAM_OPTS',
        pairToken: activePairToken,
        opts: {
          width: dims.width,
          height: dims.height,
          fps: this.settings.rpFps === 30 ? 30 : 60,
          quality: this.settings.rpJpegQuality || 72,
          maxBitrate: (this.settings.rpBitrateMbps || 6) * 1_000_000,
          transport: this.settings.rpTransport || 'direct-fast',
          audioEnabled: this.settings.rpAudioEnabled !== false,
        },
      });
    };

    const syncViewerQuickControls = () => {
      if (viewerResSel) viewerResSel.value = this.settings.rpResolution || '720p';
      if (btnTransport) {
        const isDir = (this.settings.rpTransport || 'direct-fast') === 'direct-fast';
        btnTransport.textContent = isDir ? 'Direct' : 'H.264';
        btnTransport.classList.toggle('on', isDir);
      }
      if (btnAudioMute) {
        const on = !rpClient.isAudioMuted && this.settings.rpAudioEnabled !== false;
        btnAudioMute.textContent = on ? 'Audio: On' : 'Audio: Off';
        btnAudioMute.classList.toggle('on', on);
      }
    };
    syncViewerQuickControls();

    viewerResSel?.addEventListener('change', () => {
      this.settings.rpResolution = (viewerResSel.value as any) || '720p';
      saveSettings(this.settings);
      pushClientStreamOpts();
    });
    btnTransport?.addEventListener('click', () => {
      this.settings.rpTransport = this.settings.rpTransport === 'webrtc-h264' ? 'direct-fast' : 'webrtc-h264';
      saveSettings(this.settings);
      syncViewerQuickControls();
      pushClientStreamOpts();
    });
    btnAudioMute?.addEventListener('click', () => {
      rpClient.unlockAudio();
      const nextMuted = !rpClient.isAudioMuted;
      rpClient.setAudioMuted(nextMuted);
      video.muted = nextMuted;
      syncViewerQuickControls();
    });

    const ensureHostCaptureActive = async (): Promise<boolean> => {
      if (rpHost.hasStream) return true;
      if (canNativeCapture()) {
        const qp = getQualityParams();
        await rpHost.startNativeCapture(qp);
        btnStopHost?.classList.remove('hidden');
        return true;
      }
      await rpHost.startCapture({ fps: 60, includeAudio: true });
      btnStopHost?.classList.remove('hidden');
      return true;
    };

    const sendSignal = async (targetDeviceId: string, payload: Record<string, any>) => {
      await registerThisDeviceOnline();
      return this.roomSignaler.sendRemotePlay(
        { type: 'RP_SIGNAL', targetDeviceId, payload },
        this.settings.nick
      );
    };

    const renderPairedClients = () => {
      if (!pairedClientsList) return;
      const list = this.settings.pairedRemoteClients || [];
      if (!list.length) {
        pairedClientsList.innerHTML = '<div class="rp-empty">No paired tablets yet. Click "Generate 1-Time Pair Code" above.</div>';
        return;
      }
      pairedClientsList.innerHTML = '';
      for (const c of list) {
        const row = document.createElement('div');
        row.className = 'rp-host-item';
        const info = document.createElement('div');
        const nm = document.createElement('strong');
        nm.textContent = c.name || 'Paired Tablet';
        const sub = document.createElement('small');
        sub.textContent = `Paired ${new Date(c.pairedAt || Date.now()).toLocaleDateString()}`;
        info.append(nm, sub);
        const btnRevoke = document.createElement('button');
        btnRevoke.type = 'button';
        btnRevoke.className = 'btn btn-sm btn-danger';
        btnRevoke.textContent = 'Revoke';
        btnRevoke.addEventListener('click', () => {
          this.settings.pairedRemoteClients = (this.settings.pairedRemoteClients || []).filter((x) => x.clientId !== c.clientId);
          saveSettings(this.settings);
          if (activeStreamClientId === c.clientId) {
            activeStreamClientId = '';
            rpHost.stop();
          }
          void sendSignal(c.clientId, { cmd: 'UNPAIRED' });
          renderPairedClients();
        });
        row.append(info, btnRevoke);
        pairedClientsList.appendChild(row);
      }
    };

    const renderPairedHosts = () => {
      if (!pairedHostsList) return;
      const list = this.settings.pairedRemoteHosts || [];
      if (!list.length) {
        pairedHostsList.innerHTML = '<div class="rp-empty">No paired PCs yet. Generate a 1-time Pair Code on your PC and enter it below.</div>';
        return;
      }
      pairedHostsList.innerHTML = '';
      for (const h of list) {
        const st = hostOnlineMap.get(h.hostDeviceId);
        const isOnline = Boolean(st?.online);
        const displayName = (st?.hostName || h.hostName || 'Paired PC').trim();

        const row = document.createElement('div');
        row.className = 'rp-host-item';

        const info = document.createElement('div');
        info.className = 'rp-host-info';
        const dot = document.createElement('span');
        dot.className = 'rp-dot' + (isOnline ? ' online' : '');
        const txt = document.createElement('div');
        const nm = document.createElement('strong');
        nm.textContent = displayName;
        const sub = document.createElement('small');
        sub.textContent = isOnline ? 'ONLINE · Ready to launch games' : 'OFFLINE · Open mrtcade on your PC';
        txt.append(nm, sub);
        info.append(dot, txt);

        const acts = document.createElement('div');
        acts.className = 'rp-host-item-acts';

        const btnLib = document.createElement('button');
        btnLib.type = 'button';
        btnLib.className = 'btn btn-accent btn-sm';
        btnLib.textContent = 'Browse PC Games';
        btnLib.disabled = !isOnline;
        btnLib.addEventListener('click', () => {
          activeHostDeviceId = h.hostDeviceId;
          activePairToken = h.pairToken;
          remoteLibGames = [];
          remoteLibFilter = 'all';
          showRemoteLib(displayName);
          if (libStatus) libStatus.textContent = 'Loading games from your PC…';
          if (libGrid) libGrid.innerHTML = '';
          void sendSignal(h.hostDeviceId, { cmd: 'GET_LIBRARY', pairToken: h.pairToken });
        });

        const btnDesk = document.createElement('button');
        btnDesk.type = 'button';
        btnDesk.className = 'btn btn-sm';
        btnDesk.textContent = 'Desktop';
        btnDesk.disabled = !isOnline;
        btnDesk.addEventListener('click', () => {
          activeHostDeviceId = h.hostDeviceId;
          activePairToken = h.pairToken;
          if (clientStatus) clientStatus.textContent = `Connecting to ${displayName}…`;
          openViewer(displayName);
          void sendSignal(h.hostDeviceId, { cmd: 'STREAM_DESKTOP', pairToken: h.pairToken, directP2POnly: isDirectOnly() });
        });

        const btnUnpair = document.createElement('button');
        btnUnpair.type = 'button';
        btnUnpair.className = 'btn btn-ghost btn-sm';
        btnUnpair.textContent = 'Unpair';
        btnUnpair.addEventListener('click', () => {
          this.settings.pairedRemoteHosts = (this.settings.pairedRemoteHosts || []).filter((x) => x.hostDeviceId !== h.hostDeviceId);
          saveSettings(this.settings);
          renderPairedHosts();
        });

        acts.append(btnLib, btnDesk, btnUnpair);
        row.append(info, acts);
        pairedHostsList.appendChild(row);
      }
    };

    const queryPairedHostStatuses = async () => {
      renderPairedHosts();
      const list = this.settings.pairedRemoteHosts || [];
      if (!list.length) return;
      await registerThisDeviceOnline();
      await this.roomSignaler.sendRemotePlay(
        { type: 'RP_QUERY_HOSTS', hostDeviceIds: list.map((h) => h.hostDeviceId) },
        this.settings.nick
      );
    };

    const renderRemoteLibGrid = () => {
      if (!libGrid || !libFilters) return;
      const q = (libSearch?.value || '').trim().toLowerCase();
      const systems = Array.from(new Set(remoteLibGames.map((g) => g.system || 'pc'))).sort();
      libFilters.innerHTML = '';
      const makeChip = (id: string, label: string) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'rp-lib-chip' + (remoteLibFilter === id ? ' on' : '');
        b.textContent = label;
        b.addEventListener('click', () => {
          remoteLibFilter = id;
          renderRemoteLibGrid();
        });
        libFilters.appendChild(b);
      };
      makeChip('all', `All (${remoteLibGames.length})`);
      for (const s of systems) {
        const cnt = remoteLibGames.filter((g) => (g.system || 'pc') === s).length;
        makeChip(s, `${s.toUpperCase()} (${cnt})`);
      }

      const filtered = remoteLibGames.filter((g) => {
        if (remoteLibFilter !== 'all' && (g.system || 'pc') !== remoteLibFilter) return false;
        if (q && !g.title.toLowerCase().includes(q) && !(g.system || '').toLowerCase().includes(q)) return false;
        return true;
      });
      if (!filtered.length) {
        libGrid.innerHTML = '<div class="rp-empty" style="grid-column:1/-1;">No matching games found on this PC. You can still tap "Stream Desktop" above.</div>';
        return;
      }
      libGrid.innerHTML = '';
      for (const g of filtered) {
        const card = document.createElement('button');
        card.type = 'button';
        card.className = 'rp-game-card';
        const cov = document.createElement('div');
        cov.className = 'rp-game-cover';
        if (g.coverUrl) {
          const img = document.createElement('img');
          img.src = g.coverUrl;
          img.alt = g.title;
          img.loading = 'lazy';
          cov.appendChild(img);
        }
        const sys = document.createElement('span');
        sys.className = 'rp-game-sys';
        sys.textContent = (g.system || 'pc').toUpperCase();
        cov.appendChild(sys);

        const meta = document.createElement('div');
        meta.className = 'rp-game-meta';
        const title = document.createElement('strong');
        title.textContent = g.title;
        const cta = document.createElement('span');
        cta.textContent = 'Play on PC';
        meta.append(title, cta);
        card.append(cov, meta);

        card.addEventListener('click', () => {
          if (!activeHostDeviceId || !activePairToken) return;
          if (libStatus) libStatus.textContent = `Booting ${g.title} on PC & starting stream…`;
          openViewer(g.title);
          void sendSignal(activeHostDeviceId, {
            cmd: 'LAUNCH_AND_STREAM',
            pairToken: activePairToken,
            gameId: g.id,
            directP2POnly: isDirectOnly(),
          });
        });
        libGrid.appendChild(card);
      }
    };
    libSearch?.addEventListener('input', renderRemoteLibGrid);

    const revealVideoWhenReady = () => {
      if (video.videoWidth > 0 && directCanvas?.classList.contains('hidden')) {
        video.classList.remove('hidden');
        video.classList.add('ready');
        loadingOverlay?.classList.add('hidden');
      }
    };
    video.addEventListener('loadeddata', revealVideoWhenReady);
    video.addEventListener('playing', revealVideoWhenReady);
    video.addEventListener('resize', revealVideoWhenReady);

    rpClient.onDirectFrame = (bmp) => {
      if (directCanvas && directCtx) {
        if (directCanvas.width !== bmp.width || directCanvas.height !== bmp.height) {
          directCanvas.width = bmp.width;
          directCanvas.height = bmp.height;
        }
        directCtx.drawImage(bmp, 0, 0);
        if (directCanvas.classList.contains('hidden')) {
          directCanvas.classList.remove('hidden');
          directCanvas.classList.add('ready');
          video.classList.add('hidden');
          video.classList.remove('ready');
          loadingOverlay?.classList.add('hidden');
        }
      }
      bmp.close();
    };

    const openViewer = (title: string) => {
      setQmOpen(false);
      // Immediately stop any Big Picture background trailer / YouTube / OST music on Android & PC!
      this.bigPicture?.pauseBackgroundMedia();
      // Unlock Tablet AudioContext synchronously inside user click/tap gesture!
      rpClient.unlockAudio();
      rpClient.setAudioVolume((this.settings.rpAudioVolume ?? 100) / 100);
      rpClient.setAudioMuted(this.settings.rpAudioEnabled === false);
      syncViewerQuickControls();
      if (dlg.open) dlg.close();
      if (viewerTitle) viewerTitle.textContent = title;
      if (loadingTitle) loadingTitle.textContent = `Connecting to ${title}…`;
      video.classList.remove('ready', 'hidden');
      directCanvas?.classList.add('hidden');
      directCanvas?.classList.remove('ready');
      loadingOverlay?.classList.remove('hidden');
      viewer.classList.remove('hidden');
      viewer.setAttribute('aria-hidden', 'false');
      startPadAndStatsLoops();
    };

    const closeViewer = (sendStop = true) => {
      setQmOpen(false);
      if ((padPreset === 'xbox' || padPreset === 'ds4' || padPreset === 'dualsense') && remoteHostHasVigem) {
        rpClient.sendInput({ kind: 'pad_unplug' });
      }
      lastXboxSig = '';
      stopPadAndStatsLoops();
      if (sendStop && activeHostDeviceId && activePairToken) {
        void sendSignal(activeHostDeviceId, { cmd: 'STOP_STREAM', pairToken: activePairToken });
      }
      rpClient.stop();
      video.classList.remove('ready', 'hidden');
      video.srcObject = null;
      directCanvas?.classList.add('hidden');
      directCanvas?.classList.remove('ready');
      loadingOverlay?.classList.remove('hidden');
      viewer.classList.add('hidden');
      viewer.setAttribute('aria-hidden', 'true');
      if (document.fullscreenElement === viewer) {
        document.exitFullscreen().catch(() => { });
      }
    };

    rpHost.onIceCandidate = (candidate) => {
      if (!activeStreamClientId) return;
      void sendSignal(activeStreamClientId, { cmd: 'ICE', candidate });
    };
    rpHost.onClientConnected = () => {
      if (hostStatus) hostStatus.textContent = 'Paired tablet connected · streaming live!';
    };
    rpHost.onClientDisconnected = () => {
      if (hostStatus) hostStatus.textContent = 'Tablet disconnected. PC stays ready for next session.';
      if (rpHost.captureKind === 'native') {
        rpHost.stop();
        btnStopHost?.classList.add('hidden');
      }
    };

    rpClient.onIceCandidate = (candidate) => {
      if (!activeHostDeviceId || !activePairToken) return;
      void sendSignal(activeHostDeviceId, { cmd: 'ICE', pairToken: activePairToken, candidate });
    };
    rpClient.onStream = (stream) => {
      video.srcObject = stream;
      video.muted = false;
      video.play().then(() => {
        btnUnmute?.classList.add('hidden');
      }).catch(() => {
        video.muted = true;
        btnUnmute?.classList.remove('hidden');
        video.play().catch(() => { });
      });
    };

    const verifyPairedClient = (fromDeviceId: string, token: string): boolean => {
      if (!fromDeviceId || !token) return false;
      return (this.settings.pairedRemoteClients || []).some(
        (c) => c.clientId === fromDeviceId && c.pairToken === token
      );
    };

    this.roomSignaler.onRemotePlayMessage = async (msg: any) => {
      if (msg.type === 'RP_PAIR_CODE' && msg.code) {
        activePairCode = String(msg.code);
        if (hostCodeVal) hostCodeVal.textContent = activePairCode;
        hostCodeBox?.classList.remove('hidden');
        if (hostStatus) hostStatus.textContent = 'Enter this 1-time code on your tablet. Valid for 5 minutes.';
      } else if (msg.type === 'RP_PAIR_REQUEST' && msg.clientId) {
        const clientId = String(msg.clientId);
        const clientName = String(msg.clientName || 'Paired Tablet');
        const pairToken = genPairToken();
        // Bidirectional symmetric pairing: save peer in BOTH clients & hosts so BOTH devices see each other's games!
        const clients = (this.settings.pairedRemoteClients || []).filter((c) => c.clientId !== clientId);
        clients.unshift({ clientId, name: clientName, pairToken, pairedAt: Date.now() });
        this.settings.pairedRemoteClients = clients;
        const hosts = (this.settings.pairedRemoteHosts || []).filter((h) => h.hostDeviceId !== clientId);
        hosts.unshift({ hostDeviceId: clientId, hostName: clientName, pairToken, pairedAt: Date.now() });
        this.settings.pairedRemoteHosts = hosts;
        saveSettings(this.settings);
        hostOnlineMap.set(clientId, { online: true, hostName: clientName });
        activePairCode = '';
        hostCodeBox?.classList.add('hidden');
        renderPairedClients();
        renderPairedHosts();
        if (hostStatus) hostStatus.textContent = `Paired both ways with ${clientName}! Games sync automatically into Home, Library & Systems.`;
        await this.roomSignaler.sendRemotePlay(
          {
            type: 'RP_PAIR_CONFIRM',
            targetDeviceId: clientId,
            hostDeviceId: myDeviceId,
            hostName: `${this.settings.nick || 'My'} ${this.station.isDesktopHostAvailable() ? 'PC' : 'Tablet'}`,
            pairToken,
          },
          this.settings.nick
        );
        // Immediately pull peer's library into our Home / Library / Systems!
        void sendSignal(clientId, { cmd: 'GET_LIBRARY', pairToken });
      } else if (msg.type === 'RP_PAIR_CONFIRMED' && msg.hostDeviceId && msg.pairToken) {
        const hostDeviceId = String(msg.hostDeviceId);
        const hostName = String(msg.hostName || 'Paired PC');
        const pairToken = String(msg.pairToken);
        // Bidirectional symmetric pairing: save peer in BOTH hosts & clients!
        const hosts = (this.settings.pairedRemoteHosts || []).filter((h) => h.hostDeviceId !== hostDeviceId);
        hosts.unshift({ hostDeviceId, hostName, pairToken, pairedAt: Date.now() });
        this.settings.pairedRemoteHosts = hosts;
        const clients = (this.settings.pairedRemoteClients || []).filter((c) => c.clientId !== hostDeviceId);
        clients.unshift({ clientId: hostDeviceId, name: hostName, pairToken, pairedAt: Date.now() });
        this.settings.pairedRemoteClients = clients;
        saveSettings(this.settings);
        hostOnlineMap.set(hostDeviceId, { online: true, hostName });
        if (pairCodeInput) pairCodeInput.value = '';
        if (clientStatus) clientStatus.textContent = `Paired both ways with ${hostName}! PC games are now loading into your Home, Library & Systems tabs.`;
        renderPairedHosts();
        renderPairedClients();
        // Immediately pull PC's games into Home / Library / Systems!
        void sendSignal(hostDeviceId, { cmd: 'GET_LIBRARY', pairToken });
      } else if (msg.type === 'RP_HOSTS_STATUS' && Array.isArray(msg.statuses)) {
        let changed = false;
        for (const s of msg.statuses) {
          const hid = String(s.hostDeviceId);
          const isOn = Boolean(s.online);
          const hName = String(s.hostName || '');
          hostOnlineMap.set(hid, { online: isOn, hostName: hName });
          if (isOn) {
            const peer = (this.settings.pairedRemoteHosts || []).find((h) => h.hostDeviceId === hid);
            if (peer && !this.remotePeerGames.has(hid)) {
              void sendSignal(hid, { cmd: 'GET_LIBRARY', pairToken: peer.pairToken });
            }
          } else if (this.remotePeerGames.has(hid)) {
            this.remotePeerGames.delete(hid);
            changed = true;
          }
        }
        renderPairedHosts();
        if (changed) {
          this.renderHubGrid();
          this.bigPicture?.renderCurrentTab();
        }
      } else if (msg.type === 'RP_SIGNAL' && msg.fromDeviceId && msg.payload) {
        const fromId = String(msg.fromDeviceId);
        const p = msg.payload as Record<string, any>;
        const ice = Array.isArray(msg.iceServers) ? msg.iceServers : [];

        // --- Host-side commands from a paired peer (works BOTH PC -> Tablet AND Tablet -> PC!) ---
        if (p.cmd === 'GET_LIBRARY') {
          if (!verifyPairedClient(fromId, String(p.pairToken || ''))) return;
          if (!this.station.state.games.length && this.station.isDesktopHostAvailable()) {
            await this.station.load().catch(() => { });
          }
          const games: RemoteGameItem[] = (this.station.state.games || []).slice(0, 350).map((g) => {
            let coverUrl = '';
            if (g.steamAppId) {
              coverUrl = `https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/${encodeURIComponent(g.steamAppId)}/library_600x900.jpg`;
            } else if (g.coverPath && (/^https?:\/\//i.test(g.coverPath) || g.coverPath.startsWith('data:'))) {
              coverUrl = g.coverPath;
            }
            return {
              id: g.id,
              title: g.title,
              system: g.system,
              coverUrl,
              source: g.steamAppId ? 'steam' : 'local',
              steamAppId: g.steamAppId || '',
              playtimeSec: this.station.getEffectivePlaytime(g.id),
              remoteKind: 'station' as const,
            };
          });
          // Also include cached retro/Flash games so Tablet -> PC shows Tablet's games too!
          try {
            const cachedList = await romCache.listMeta();
            for (const c of cachedList.slice(0, 150)) {
              const title = c.displayTitle || c.name.replace(/\.[^.]+$/, '');
              games.push({
                id: c.hash,
                title,
                system: c.consoleType || 'nes',
                coverUrl: c.coverUrl && /^https?:\/\//i.test(c.coverUrl) ? c.coverUrl : '',
                source: 'cached',
                playtimeSec: c.playTimeSec || 0,
                remoteKind: 'cached',
              });
            }
          } catch { }
          await sendSignal(fromId, { cmd: 'LIBRARY', games });
          return;
        }
        if (p.cmd === 'LAUNCH_AND_STREAM' || p.cmd === 'STREAM_DESKTOP') {
          if (!verifyPairedClient(fromId, String(p.pairToken || ''))) return;
          syncPerms();
          activeStreamClientId = fromId;
          let launchedTitle = '';
          let useCanvasHost = false;
          if (p.cmd === 'LAUNCH_AND_STREAM' && p.gameId) {
            if (p.remoteKind === 'cached') {
              const rom = await romCache.get(String(p.gameId));
              if (rom) {
                launchedTitle = rom.name.replace(/\.[^.]+$/, '');
                await this.selectAndSyncRom(rom);
                useCanvasHost = !canNativeCapture();
              }
            } else {
              if (!this.station.state.games.length) {
                await this.station.load().catch(() => { });
              }
              const game = (this.station.state.games || []).find((g) => g.id === p.gameId);
              if (game) {
                launchedTitle = game.title;
                this.bigPicture?.pauseBackgroundMedia();
                void this.station.launchGame(game);
              }
            }
          }
          try {
            if (useCanvasHost && this.canvas) {
              rpHost.startCanvasStream(this.canvas, 60);
              btnStopHost?.classList.remove('hidden');
            } else {
              await ensureHostCaptureActive();
            }
            const directOnly = Boolean(p.directP2POnly);
            const padDriver = await getNativePadDriverStatus();
            const sdp = await rpHost.createOffer(ice.length ? ice : undefined, { directP2POnly: directOnly });
            await sendSignal(fromId, { cmd: 'OFFER', sdp, title: launchedTitle, directP2POnly: directOnly, vigemInstalled: padDriver.vigemInstalled });
            if (hostStatus) hostStatus.textContent = launchedTitle ? `Launched ${launchedTitle} · streaming live…` : 'Streaming desktop to paired device…';
          } catch (err) {
            await sendSignal(fromId, { cmd: 'STREAM_ERROR', error: (err as Error).message });
          }
          return;
        }
        if (p.cmd === 'STOP_GAME') {
          if (!verifyPairedClient(fromId, String(p.pairToken || ''))) return;
          await this.station.killActive().catch(() => { });
          return;
        }
        if (p.cmd === 'UPDATE_STREAM_OPTS' && p.opts) {
          if (!verifyPairedClient(fromId, String(p.pairToken || ''))) return;
          rpHost.setStreamOptions(p.opts);
          return;
        }
        if (p.cmd === 'STOP_STREAM') {
          if (!verifyPairedClient(fromId, String(p.pairToken || ''))) return;
          if (activeStreamClientId === fromId) activeStreamClientId = '';
          if (rpHost.captureKind === 'native' || rpHost.captureKind === 'canvas') {
            rpHost.stop();
            btnStopHost?.classList.add('hidden');
          } else {
            rpHost.closePeer();
          }
          if (hostStatus) hostStatus.textContent = 'Stream ended. Device remains ready for paired peers.';
          return;
        }
        if (p.cmd === 'ANSWER' && p.sdp) {
          if (!verifyPairedClient(fromId, String(p.pairToken || ''))) return;
          await rpHost.acceptAnswer(String(p.sdp));
          return;
        }

        // --- Client-side responses from a paired peer ---
        if (p.cmd === 'LIBRARY') {
          const peerInfo = (this.settings.pairedRemoteHosts || []).find((h) => h.hostDeviceId === fromId);
          const peerName = (hostOnlineMap.get(fromId)?.hostName || peerInfo?.hostName || 'Paired PC').trim();
          const rawGames = Array.isArray(p.games) ? (p.games as RemoteGameItem[]) : [];
          // Merge into unified Home / Library / Systems tabs automatically!
          const mapped: StationScannedGame[] = rawGames.map((g) => ({
            id: `remote_${fromId}_${g.id}`,
            title: g.title,
            system: (g.system || 'pc').toLowerCase(),
            path: '',
            size: 0,
            coverPath: g.coverUrl || '',
            steamAppId: g.steamAppId || undefined,
            steamPlaytimeSec: g.playtimeSec || 0,
            remoteHostDeviceId: fromId,
            remoteHostName: peerName,
            remoteGameId: g.id,
            remoteKind: g.remoteKind || 'station',
          }));
          this.remotePeerGames.set(fromId, mapped);
          this.renderHubGrid();
          this.bigPicture?.renderCurrentTab();

          if (fromId === activeHostDeviceId) {
            remoteLibGames = rawGames;
            if (libStatus) {
              libStatus.textContent = remoteLibGames.length
                ? `${remoteLibGames.length} games synced into your Home, Library & Systems tabs!`
                : 'No scanned games yet on this device, or tap "Stream Desktop".';
            }
            btnLibStopGame?.classList.remove('hidden');
            renderRemoteLibGrid();
          }
          return;
        }
        if (p.cmd === 'OFFER' && p.sdp && fromId === activeHostDeviceId) {
          try {
            if (p.title && viewerTitle) viewerTitle.textContent = String(p.title);
            remoteHostHasVigem = Boolean(p.vigemInstalled);
            updatePadPresetLabel();
            const directOnly = Boolean(p.directP2POnly) || isDirectOnly();
            const answerSdp = await rpClient.acceptOffer(String(p.sdp), ice.length ? ice : undefined, { directP2POnly: directOnly });
            await sendSignal(fromId, { cmd: 'ANSWER', pairToken: activePairToken, sdp: answerSdp });
            pushClientStreamOpts();
          } catch (err) {
            if (clientStatus) clientStatus.textContent = `Stream error: ${(err as Error).message}`;
            closeViewer(true);
          }
          return;
        }
        if (p.cmd === 'STREAM_ERROR') {
          closeViewer(false);
          if (clientStatus) clientStatus.textContent = String(p.error || 'PC could not start screen capture.');
          if (libStatus) libStatus.textContent = String(p.error || 'PC could not start screen capture.');
          return;
        }
        if (p.cmd === 'UNPAIRED') {
          this.settings.pairedRemoteHosts = (this.settings.pairedRemoteHosts || []).filter((h) => h.hostDeviceId !== fromId);
          saveSettings(this.settings);
          if (activeHostDeviceId === fromId) closeViewer(false);
          showClientHome();
          renderPairedHosts();
          if (clientStatus) clientStatus.textContent = 'Pairing was revoked by the PC.';
          return;
        }
        if (p.cmd === 'ICE' && p.candidate) {
          if (fromId === activeStreamClientId) {
            await rpHost.addIceCandidate(p.candidate as RTCIceCandidateInit);
          }
          if (fromId === activeHostDeviceId) {
            await rpClient.addIceCandidate(p.candidate as RTCIceCandidateInit);
          }
        }
      } else if (msg.type === 'RP_ERROR') {
        const errTxt = String(msg.error || 'Remote Play error.');
        if (clientStatus) clientStatus.textContent = errTxt;
        if (libStatus) libStatus.textContent = errTxt;
      }
    };

    // Expose launcher so Home, Library, and Systems (Desktop + Big Picture) can boot & stream remote games directly!
    this.launchRemoteGameFn = (hostDeviceId, gameId, title, remoteKind) => {
      const peer = (this.settings.pairedRemoteHosts || []).find((h) => h.hostDeviceId === hostDeviceId);
      if (!peer) return;
      activeHostDeviceId = hostDeviceId;
      activePairToken = peer.pairToken;
      openViewer(title);
      void sendSignal(hostDeviceId, {
        cmd: 'LAUNCH_AND_STREAM',
        pairToken: peer.pairToken,
        gameId,
        remoteKind: remoteKind || 'station',
        directP2POnly: isDirectOnly(),
      });
    };

    // Auto-keep PC & paired devices online in background + sync remote libraries into Home / Library / Systems!
    const hasPaired = (this.settings.pairedRemoteHosts?.length || 0) > 0 || (this.settings.pairedRemoteClients?.length || 0) > 0;
    if ((this.station.isDesktopHostAvailable() && this.settings.remotePlayHostEnabled !== false) || hasPaired) {
      window.setTimeout(() => {
        void registerThisDeviceOnline().then(() => void queryPairedHostStatuses());
      }, 1400);
      window.setInterval(() => {
        if ((this.settings.pairedRemoteHosts?.length || 0) > 0) {
          void queryPairedHostStatuses();
        }
      }, 25000);
    }

    const openRemotePlay = () => {
      showClientHome();
      renderPairedClients();
      renderPairedHosts();
      void refreshVigemStatusUi();
      const rpCard = document.getElementById('remote-play-card');
      const rpHost = document.getElementById('view-remote');
      if (rpCard && rpHost && !document.body.classList.contains('bp-active')) {
        if (dlg.open) dlg.close();
        if (rpCard.parentElement !== rpHost) rpHost.appendChild(rpCard);
        this.setView('remote');
      } else {
        if (rpCard && rpCard.parentElement !== dlg) dlg.appendChild(rpCard);
        if (!dlg.open) dlg.showModal();
      }
      setTab(this.station.isDesktopHostAvailable() && !this.isMobileEnvironment() && !(this.settings.pairedRemoteHosts || []).length ? 'host' : 'client');
      void queryPairedHostStatuses();
    };
    this.openRemotePlayPageFn = openRemotePlay;
    btnTop.addEventListener('click', openRemotePlay);
    btnClose?.addEventListener('click', () => {
      if (dlg.open) dlg.close();
      if (this.activeView === 'remote') this.setView('hub');
    });
    dlg.addEventListener('click', (e) => { if (e.target === dlg) dlg.close(); });
    btnRefreshHosts?.addEventListener('click', () => void queryPairedHostStatuses());
    btnLibBack?.addEventListener('click', showClientHome);

    btnLibDesktop?.addEventListener('click', () => {
      if (!activeHostDeviceId || !activePairToken) return;
      openViewer(libHostName?.textContent || 'PC Desktop');
      void sendSignal(activeHostDeviceId, { cmd: 'STREAM_DESKTOP', pairToken: activePairToken, directP2POnly: isDirectOnly() });
    });
    btnLibStopGame?.addEventListener('click', () => {
      if (!activeHostDeviceId || !activePairToken) return;
      void sendSignal(activeHostDeviceId, { cmd: 'STOP_GAME', pairToken: activePairToken });
      if (libStatus) libStatus.textContent = 'Sent stop signal to active PC game.';
    });

    const claimPairCode = async () => {
      const code = (pairCodeInput?.value || '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
      if (code.length !== 6) {
        if (clientStatus) clientStatus.textContent = 'Enter the 6-character 1-time code shown on your PC.';
        return;
      }
      if (clientStatus) clientStatus.textContent = `Pairing with ${code}…`;
      await registerThisDeviceOnline();
      const ok = await this.roomSignaler.sendRemotePlay(
        {
          type: 'RP_PAIR_CLAIM',
          code,
          clientId: myDeviceId,
          clientName: `${this.settings.nick || 'My'} ${this.isMobileEnvironment() ? 'Tablet' : 'Device'}`,
          platform: myPlatform,
        },
        this.settings.nick
      );
      if (!ok && clientStatus) clientStatus.textContent = 'Could not reach server. Check Settings → Network.';
    };
    btnPairClaim?.addEventListener('click', () => void claimPairCode());
    pairCodeInput?.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') void claimPairCode();
    });

    hostReadyChk?.addEventListener('change', () => {
      this.settings.remotePlayHostEnabled = hostReadyChk.checked;
      saveSettings(this.settings);
      if (hostReadyChk.checked) {
        void registerThisDeviceOnline();
        if (hostStatus) hostStatus.textContent = 'PC is online & ready for paired tablets.';
      } else {
        rpHost.stop();
        this.roomSignaler.closeRemotePlay();
        if (hostStatus) hostStatus.textContent = 'Remote Play host disabled on this PC.';
      }
    });

    btnPairOpen?.addEventListener('click', async () => {
      this.settings.remotePlayHostEnabled = true;
      if (hostReadyChk) hostReadyChk.checked = true;
      saveSettings(this.settings);
      await registerThisDeviceOnline();
      const ok = await this.roomSignaler.sendRemotePlay(
        {
          type: 'RP_PAIR_OPEN',
          deviceId: myDeviceId,
          hostName: `${this.settings.nick || 'My'} PC`,
          platform: myPlatform,
        },
        this.settings.nick
      );
      if (!ok && hostStatus) hostStatus.textContent = 'Could not reach signaling server.';
    });

    btnManualCapture?.addEventListener('click', async () => {
      syncPerms();
      try {
        await rpHost.startCapture({ fps: 60, includeAudio: true });
        btnStopHost?.classList.remove('hidden');
        if (hostStatus) hostStatus.textContent = '60 FPS + Audio capture active! Paired tablets will use this stream.';
      } catch (err) {
        if (hostStatus) hostStatus.textContent = `Capture cancelled: ${(err as Error).message}`;
      }
    });

    btnStopHost?.addEventListener('click', () => {
      rpHost.stop();
      btnStopHost.classList.add('hidden');
      if (hostStatus) hostStatus.textContent = 'Capture stopped. PC remains paired & ready.';
    });

    btnCopyCode?.addEventListener('click', () => {
      if (!activePairCode) return;
      navigator.clipboard?.writeText(activePairCode).catch(() => { });
      const old = btnCopyCode.textContent;
      btnCopyCode.textContent = 'Copied';
      window.setTimeout(() => { btnCopyCode.textContent = old || 'Copy'; }, 1200);
    });

    // Viewer controls
    btnOpenGames?.addEventListener('click', () => {
      if (!activeHostDeviceId || !activePairToken) return;
      setQmOpen(false);
      viewer.classList.add('hidden');
      viewer.setAttribute('aria-hidden', 'true');
      setTab('client');
      showRemoteLib(libHostName?.textContent || 'PC Library');
      const rpCard = document.getElementById('remote-play-card');
      const rpHost = document.getElementById('view-remote');
      if (rpCard && rpHost && !document.body.classList.contains('bp-active')) {
        if (dlg.open) dlg.close();
        if (rpCard.parentElement !== rpHost) rpHost.appendChild(rpCard);
        this.setView('remote');
      } else {
        if (rpCard && rpCard.parentElement !== dlg) dlg.appendChild(rpCard);
        if (!dlg.open) dlg.showModal();
      }
      void sendSignal(activeHostDeviceId, { cmd: 'GET_LIBRARY', pairToken: activePairToken });
    });
    btnStopGameViewer?.addEventListener('click', () => {
      if (!activeHostDeviceId || !activePairToken) return;
      void sendSignal(activeHostDeviceId, { cmd: 'STOP_GAME', pairToken: activePairToken });
    });
    btnModeMouse?.addEventListener('click', () => {
      inputMode = 'mouse';
      btnModeMouse.classList.add('on');
      btnModePad?.classList.remove('on');
      touchPad?.classList.add('hidden');
    });
    btnModePad?.addEventListener('click', () => {
      inputMode = 'pad';
      btnModePad.classList.add('on');
      btnModeMouse?.classList.remove('on');
      touchPad?.classList.remove('hidden');
    });
    btnModeKbd?.addEventListener('click', () => {
      kbdTrap?.focus();
    });
    kbdTrap?.addEventListener('input', () => {
      const val = kbdTrap.value;
      kbdTrap.value = '';
      if (!val || !activeHostDeviceId) return;
      for (const ch of val) {
        const up = ch.toUpperCase();
        let vk = 0;
        if (up >= 'A' && up <= 'Z') vk = up.charCodeAt(0);
        else if (up >= '0' && up <= '9') vk = up.charCodeAt(0);
        else if (ch === ' ') vk = 0x20;
        if (vk > 0) {
          rpClient.sendInput({ kind: 'key', vk, down: true });
          window.setTimeout(() => rpClient.sendInput({ kind: 'key', vk, down: false }), 35);
        }
      }
    });
    btnUnmute?.addEventListener('click', () => {
      video.muted = false;
      video.play().catch(() => { });
      btnUnmute.classList.add('hidden');
    });
    btnFull?.addEventListener('click', () => {
      if (document.fullscreenElement === viewer) {
        document.exitFullscreen().catch(() => { });
      } else {
        viewer.requestFullscreen?.().catch(() => { });
      }
    });
    btnDisconnect?.addEventListener('click', () => closeViewer(true));

    const getNormVideoCoords = (clientX: number, clientY: number): { nx: number; ny: number } | null => {
      const useCanvas = Boolean(directCanvas && !directCanvas.classList.contains('hidden'));
      const el = useCanvas ? directCanvas! : video;
      const rect = el.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return null;
      const vw = useCanvas ? (directCanvas!.width || rect.width) : (video.videoWidth || rect.width);
      const vh = useCanvas ? (directCanvas!.height || rect.height) : (video.videoHeight || rect.height);
      const scale = Math.min(rect.width / vw, rect.height / vh);
      const drawW = vw * scale;
      const drawH = vh * scale;
      const offsetX = rect.left + (rect.width - drawW) / 2;
      const offsetY = rect.top + (rect.height - drawH) / 2;
      const nx = Math.max(0, Math.min(1, (clientX - offsetX) / drawW));
      const ny = Math.max(0, Math.min(1, (clientY - offsetY) / drawH));
      return { nx, ny };
    };

    let pointerDown = false;
    const onSurfaceDown = (e: PointerEvent) => {
      rpClient.unlockAudio();
      if (inputMode !== 'mouse' || viewer.classList.contains('hidden')) return;
      e.preventDefault();
      pointerDown = true;
      const pt = getNormVideoCoords(e.clientX, e.clientY);
      if (!pt) return;
      rpClient.sendInput({ kind: 'mouse', action: 'down', nx: pt.nx, ny: pt.ny, btn: e.button || 0 });
    };
    const onSurfaceMove = (e: PointerEvent) => {
      if (inputMode !== 'mouse' || viewer.classList.contains('hidden')) return;
      if (e.pointerType === 'touch' && !pointerDown) return;
      const pt = getNormVideoCoords(e.clientX, e.clientY);
      if (!pt) return;
      rpClient.sendInput({ kind: 'mouse', action: 'move', nx: pt.nx, ny: pt.ny });
    };
    const endPointer = (e: PointerEvent) => {
      if (!pointerDown || viewer.classList.contains('hidden')) return;
      pointerDown = false;
      const pt = getNormVideoCoords(e.clientX, e.clientY);
      rpClient.sendInput({ kind: 'mouse', action: 'up', nx: pt?.nx, ny: pt?.ny, btn: e.button || 0 });
    };
    const onSurfaceWheel = (e: WheelEvent) => {
      if (viewer.classList.contains('hidden')) return;
      e.preventDefault();
      rpClient.sendInput({ kind: 'scroll', delta: e.deltaY < 0 ? 120 : -120 });
    };
    for (const surf of [video, directCanvas].filter(Boolean) as HTMLElement[]) {
      surf.addEventListener('pointerdown', onSurfaceDown);
      surf.addEventListener('pointermove', onSurfaceMove);
      surf.addEventListener('pointerup', endPointer);
      surf.addEventListener('pointercancel', endPointer);
      surf.addEventListener('contextmenu', (e) => { if (!viewer.classList.contains('hidden')) e.preventDefault(); });
      surf.addEventListener('wheel', onSurfaceWheel, { passive: false });
    }

    touchPad?.querySelectorAll<HTMLButtonElement>('[data-rp-key]').forEach((btn) => {
      const code = btn.dataset.rpKey || '';
      const vk = codeToWinVk(code);
      const send = (down: boolean) => {
        btn.classList.toggle('active', down);
        if (vk > 0) rpClient.sendInput({ kind: 'key', code, vk, down });
      };
      btn.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); btn.setPointerCapture?.(e.pointerId); send(true); });
      btn.addEventListener('pointerup', (e) => { e.preventDefault(); e.stopPropagation(); send(false); });
      btn.addEventListener('pointercancel', () => send(false));
    });
    touchPad?.querySelectorAll<HTMLButtonElement>('[data-rp-mbtn]').forEach((btn) => {
      const mbtn = Number(btn.dataset.rpMbtn || '0');
      const send = (down: boolean) => {
        btn.classList.toggle('active', down);
        rpClient.sendInput({ kind: 'mouse', action: down ? 'down' : 'up', btn: mbtn });
      };
      btn.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); btn.setPointerCapture?.(e.pointerId); send(true); });
      btn.addEventListener('pointerup', (e) => { e.preventDefault(); e.stopPropagation(); send(false); });
      btn.addEventListener('pointercancel', () => send(false));
    });

    window.addEventListener('keydown', (e) => {
      if (viewer.classList.contains('hidden')) return;
      const vk = codeToWinVk(e.code);
      if (vk > 0) {
        e.preventDefault();
        rpClient.sendInput({ kind: 'key', code: e.code, vk, down: true });
      }
    });
    window.addEventListener('keyup', (e) => {
      if (viewer.classList.contains('hidden')) return;
      const vk = codeToWinVk(e.code);
      if (vk > 0) {
        e.preventDefault();
        rpClient.sendInput({ kind: 'key', code: e.code, vk, down: false });
      }
    });
    window.addEventListener('pagehide', () => {
      rpHost.stop();
      if (!viewer.classList.contains('hidden')) closeViewer(true);
    });
  }

  private renderArchiveKeyTabs(): void {
    const host = document.getElementById('flib-key-tabs');
    if (!host) return;
    host.innerHTML = '';
    for (const col of this.mountedLibraries) {
      const modeId = `key:${col.key}@${col.serverUrl}`;
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'flib-src-btn' + (this.flibMode === modeId ? ' active' : '');
      btn.dataset.archSrc = modeId;
      btn.innerHTML = `${svgIcon('key', 'i', 12)} <span></span>`;
      const sp = btn.querySelector('span');
      if (sp) sp.textContent = col.name;
      btn.addEventListener('click', () => this.openArchiveLibrary(modeId));
      host.appendChild(btn);
    }
  }
}

window.addEventListener('DOMContentLoaded', () => {
  new Mrtcade();
});

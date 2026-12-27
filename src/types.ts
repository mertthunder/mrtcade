export type ConsoleType = 'nes' | 'snes' | 'gba' | 'sega' | 'ps1' | 'ps2' | 'xbox' | 'n64' | 'psp' | 'dc' | 'flash' | 'web';
export type NetcodeMode = 'rollback' | 'lockstep';
export type PlayerRole = 'host' | 'guest';
export type MouseAuthority = 'host' | 'guest';
export type SyncHandshakeKind = 'savestate' | 'seed';
export type NetworkPrivacyMode = 'relay-fake-ip' | 'direct-p2p';
export type BuiltInThemeId =
  | 'classic'
  | 'dualshock-gray'
  | 'metal-tactical'
  | 'ember'
  | 'midnight'
  | 'cyber'
  | 'emerald'
  | 'crimson'
  | 'sakura'
  | 'aurora'
  | 'gold';

/**
 * 16-bit Standard Retro / Libretro Joypad Bitmask
 */
export const RETRO_BUTTON = {
  B: 1 << 0,      // NES B / PS1 Cross (X)
  Y: 1 << 1,      // NES Turbo B / PS1 Square
  SELECT: 1 << 2, // Select
  START: 1 << 3,  // Start
  UP: 1 << 4,     // D-Pad Up
  DOWN: 1 << 5,   // D-Pad Down
  LEFT: 1 << 6,   // D-Pad Left
  RIGHT: 1 << 7,  // D-Pad Right
  A: 1 << 8,      // NES A / PS1 Circle (O)
  X: 1 << 9,      // NES Turbo A / PS1 Triangle
  L1: 1 << 10,    // PS1 L1
  R1: 1 << 11,    // PS1 R1
  L2: 1 << 12,    // PS1 L2
  R2: 1 << 13,    // PS1 R2
  L3: 1 << 14,    // PS1 L3
  R3: 1 << 15,    // PS1 R3
} as const;

/**
 * Frame-locked mouse state (normalized to [0..65535] over the game stage)
 * Carried inside the deterministic input bundle for Flash / HTML5 games so
 * both peers process identical pointer positions & clicks on the exact same frame.
 */
export interface MouseFrameState {
  /** Normalized X coordinate: 0..65535 -> 0.0..1.0 */
  nx: number;
  /** Normalized Y coordinate: 0..65535 -> 0.0..1.0 */
  ny: number;
  /** Bitmask: 1=Left, 2=Right, 4=Middle */
  buttons: number;
  /** Signed wheel delta clamped to [-127..127] */
  wheel: number;
  /** True when pointer state is valid for this frame */
  active: boolean;
}

export const EMPTY_MOUSE_STATE: MouseFrameState = {
  nx: 32768,
  ny: 32768,
  buttons: 0,
  wheel: 0,
  active: false,
};

export interface SeedInitPayload {
  masterSeed: number;
  baseTimestampMs: number;
  targetFps: number;
  mouseAuthority: MouseAuthority;
}

export interface ArchiveSource {
  kind?: 'flash-ia' | 'nes-hh' | 'gba-hh' | 'ps1-ia' | 'custom-server';
  id: string;
  fileName: string;
  size: number;
  title: string;
  downloadUrl?: string;
  coverUrl?: string;
  videoId?: string;
  videoStartSec?: number;
  description?: string;
}

export interface RomInfo {
  name: string;
  size: number;
  hash: string; // Full SHA-256 uppercase hex
  consoleType: ConsoleType;
  data: Uint8Array;
  isBuiltIn?: boolean;
  archiveSource?: ArchiveSource;
}

export interface SignalingPayload {
  v: 2 | 1;
  role: PlayerRole;
  type: 'offer' | 'answer';
  sdp: string;
  consoleType: ConsoleType;
  netcodeMode: NetcodeMode;
  romName: string;
  romHash: string;
  frameDelay: number;
  fakeIp?: string;
  privacyMode?: NetworkPrivacyMode;
}

export interface NetplayStats {
  connected: boolean;
  pingMs: number;
  jitterMs: number;
  currentFrame: number;
  remoteFrame: number;
  frameAdvantage: number;
  frameDelay: number;
  rollbackCount: number;
  lastRollbackDepth: number;
  stallFrames: number;
  fps: number;
  packetsSent: number;
  packetsReceived: number;
  bytesSentPerSec: number;
  bytesRecvPerSec: number;
  syncStatus: 'synced' | 'resyncing' | 'desynced';
  lastVerifiedFrame: number;
}

export interface CustomThemeManifest {
  id: string;
  name: string;
  author?: string;
  version?: string;
  description?: string;
  css: string;
}

export interface EmulatorCore {
  readonly consoleType: ConsoleType;
  readonly supportsFastRollback: boolean;
  readonly syncHandshakeKind: SyncHandshakeKind;
  init(canvas: HTMLCanvasElement): Promise<void>;
  loadRom(rom: RomInfo): Promise<void>;
  /**
   * Initializes deterministic PRNG seed & virtual clock epoch (Flash / HTML5 cores).
   */
  initDeterministicSeed?(seed: number, baseTimestampMs: number): void;
  /**
   * Steps the emulator forward by exactly 1 frame using deterministic inputs
   * for Port 1 (Host), Port 2 (Guest), and optional frame-locked Mouse state.
   */
  stepFrame(p1Mask: number, p2Mask: number, render: boolean, mouseState?: MouseFrameState): void;
  /** Optional 4-player frame step (masks = [P1, P2, P3, P4]). */
  stepFrameMulti?(masks: [number, number, number, number], render: boolean, mouseState?: MouseFrameState): void;

  /** Native refresh rate of the loaded game (e.g. 59.94 NTSC, 50 PAL, SWF header fps). Defaults to 60. */
  readonly targetFps?: number;
  /** Optional real measured frame rate for native/off-thread cores (e.g. LRPS2). */
  getRealFps?(): number | null;

  /**
   * Synchronous state serialization for fast Rollback (NES)
   */
  saveStateSync?(): Uint8Array | string;
  loadStateSync?(state: Uint8Array | string): void;
  /**
   * Asynchronous state serialization for 0-frame handshake / resync (Libretro NES & PS1)
   */
  saveStateAsync(): Promise<Uint8Array>;
  loadStateAsync(state: Uint8Array): Promise<void>;
  /** Computes a fast deterministic checksum (FNV-1a 32-bit) of the current emulator state */
  getStateChecksum(): number;
  /** Optional read-only RAM peek for automatic speedrun splitters (e.g. NES $075F world counter) */
  readRamByte?(addr: number): number | null;
  /** Optional live RAM write for solo cheats (strictly disabled online / hardcore / ranked) */
  writeRamByte?(addr: number, val: number): boolean;
  /** Optional contiguous RAM snapshot/view for ScoreFinder & Live RAM Watch */
  getLiveRamView?(): Uint8Array | null;
  /** Mouse authority control for Flash/HTML5 games */
  setMouseAuthority?(isLocalAuthority: boolean): void;
  sampleLocalMouse?(): MouseFrameState;
  setPointerLockEnabled?(enabled: boolean): void;
  /** 0..1 arası ses düzeyi */
  setVolume?(volume: number): void;
  /** Tarayıcı autoplay kilidini kullanıcı etkileşimiyle açar */
  resumeAudio?(): void;
  reset(): void;
  destroy(): void;
}

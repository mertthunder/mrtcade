import { Nostalgist } from 'nostalgist';
import { detectGameTiming, GameTiming } from './game-timing';
import { computeFnv1a } from './hash';
import { EmulatorCore, MouseFrameState, RETRO_BUTTON, RomInfo } from '../types';

// Keep a reference to the browser's real physical getGamepads before installing virtual pads
export const nativeGetGamepads: () => (Gamepad | null)[] =
  typeof navigator !== 'undefined' && navigator.getGamepads
    ? navigator.getGamepads.bind(navigator)
    : () => [];

function createVirtualGamepad(index: number, mask: number, deterministicTimestampMs: number): Gamepad {
  const isPressed = (bit: number) => (mask & bit) !== 0;

  // W3C Standard Gamepad Mapping (indices 0..15)
  const buttonBits = [
    RETRO_BUTTON.B,      // 0: Cross / B (Bottom)
    RETRO_BUTTON.A,      // 1: Circle / A (Right)
    RETRO_BUTTON.Y,      // 2: Square / Y (Left)
    RETRO_BUTTON.X,      // 3: Triangle / X (Top)
    RETRO_BUTTON.L1,     // 4: L1
    RETRO_BUTTON.R1,     // 5: R1
    RETRO_BUTTON.L2,     // 6: L2
    RETRO_BUTTON.R2,     // 7: R2
    RETRO_BUTTON.SELECT, // 8: Select
    RETRO_BUTTON.START,  // 9: Start
    RETRO_BUTTON.L3,     // 10: L3
    RETRO_BUTTON.R3,     // 11: R3
    RETRO_BUTTON.UP,     // 12: D-Pad Up
    RETRO_BUTTON.DOWN,   // 13: D-Pad Down
    RETRO_BUTTON.LEFT,   // 14: D-Pad Left
    RETRO_BUTTON.RIGHT,  // 15: D-Pad Right
  ];

  const buttons: GamepadButton[] = buttonBits.map((bit) => {
    const pressed = isPressed(bit);
    return {
      pressed,
      touched: pressed,
      value: pressed ? 1.0 : 0.0,
    };
  });

  const axisX = (isPressed(RETRO_BUTTON.RIGHT) ? 1 : 0) - (isPressed(RETRO_BUTTON.LEFT) ? 1 : 0);
  const axisY = (isPressed(RETRO_BUTTON.DOWN) ? 1 : 0) - (isPressed(RETRO_BUTTON.UP) ? 1 : 0);

  return {
    id: `Mrtcade Virtual DualShock Pad #${index + 1} (STANDARD GAMEPAD)`,
    index,
    connected: true,
    timestamp: deterministicTimestampMs,
    mapping: 'standard',
    axes: [axisX, axisY, 0, 0],
    buttons,
    vibrationActuator: null as unknown as GamepadHapticActuator,
  } as Gamepad;
}

export type LibretroSystem = 'nes' | 'snes' | 'gba' | 'sega' | 'ps1';

export interface LibretroCoreOptions {
  system: LibretroSystem;
  volume?: number;
  /** Optional self-hosted base URL for libretro cores (e.g. from our Ubuntu server) */
  coreBaseUrl?: string;
}

/**
 * Unified Libretro WASM Core supporting both NES (fceumm) and PS1 (pcsx_rearmed).
 * - Uses deterministic virtual timestamps for gamepad polling (zero wall-clock drift)
 * - Uses Libretro retro_serialize / retro_unserialize (via Nostalgist/Emscripten) for 0-frame handshake
 * - Exposes synchronous rollback if Emscripten exports raw _retro_serialize/_retro_unserialize
 */
export class LibretroWasmCore implements EmulatorCore {
  public readonly consoleType: LibretroSystem;
  public readonly syncHandshakeKind = 'savestate' as const;
  public supportsFastRollback = false;

  public targetFps: number;
  public timingInfo: GameTiming | null = null;

  private canvas: HTMLCanvasElement | null = null;
  private nostalgist: Nostalgist | null = null;
  private emscriptenModule: any = null;
  private p1Mask = 0;
  private p2Mask = 0;
  private frameCounter = 0;
  private volume: number;
  private coreBaseUrl: string;
  private keyboardMirrorMask = 0;
  private lastKnownStateChecksum = 0;
  private serializePtr = 0;
  private serializeSize = 0;

  private static activeInstance: LibretroWasmCore | null = null;
  private static virtualPadsInstalled = false;

  private static readonly KEY_BINDINGS: Array<{ bit: number; key: string; code: string; keyCode: number }> = [
    { bit: RETRO_BUTTON.UP, key: 'ArrowUp', code: 'ArrowUp', keyCode: 38 },
    { bit: RETRO_BUTTON.DOWN, key: 'ArrowDown', code: 'ArrowDown', keyCode: 40 },
    { bit: RETRO_BUTTON.LEFT, key: 'ArrowLeft', code: 'ArrowLeft', keyCode: 37 },
    { bit: RETRO_BUTTON.RIGHT, key: 'ArrowRight', code: 'ArrowRight', keyCode: 39 },
    { bit: RETRO_BUTTON.B, key: 'z', code: 'KeyZ', keyCode: 90 },
    { bit: RETRO_BUTTON.A, key: 'x', code: 'KeyX', keyCode: 88 },
    { bit: RETRO_BUTTON.Y, key: 'a', code: 'KeyA', keyCode: 65 },
    { bit: RETRO_BUTTON.X, key: 's', code: 'KeyS', keyCode: 83 },
    { bit: RETRO_BUTTON.L1, key: 'q', code: 'KeyQ', keyCode: 81 },
    { bit: RETRO_BUTTON.R1, key: 'w', code: 'KeyW', keyCode: 87 },
    { bit: RETRO_BUTTON.START, key: 'Enter', code: 'Enter', keyCode: 13 },
    { bit: RETRO_BUTTON.SELECT, key: 'Shift', code: 'ShiftRight', keyCode: 16 },
  ];

  constructor(options: LibretroCoreOptions) {
    this.consoleType = options.system;
    this.volume = options.volume ?? 0.7;
    this.coreBaseUrl = (options.coreBaseUrl ?? '').replace(/\/+$/, '');
    this.targetFps =
      options.system === 'nes' || options.system === 'snes'
        ? 60.0988
        : options.system === 'gba'
          ? 59.7275
          : 59.94;
  }

  public async init(canvas: HTMLCanvasElement): Promise<void> {
    this.canvas = canvas;
    LibretroWasmCore.activeInstance = this;
    this.installVirtualGamepads();
  }

  private getDeterministicTimestampMs(): number {
    return (this.frameCounter * 1000) / Math.max(1, this.targetFps);
  }

  private installVirtualGamepads(): void {
    if (LibretroWasmCore.virtualPadsInstalled) return;
    LibretroWasmCore.virtualPadsInstalled = true;

    try {
      Object.defineProperty(navigator, 'getGamepads', {
        configurable: true,
        writable: true,
        value: () => {
          const inst = LibretroWasmCore.activeInstance;
          if (!inst) return nativeGetGamepads();
          const ts = inst.getDeterministicTimestampMs();
          return [
            createVirtualGamepad(0, inst.p1Mask, ts),
            createVirtualGamepad(1, inst.p2Mask, ts),
            null,
            null,
          ];
        },
      });
    } catch (err) {
      console.warn('Virtual Gamepad override uyarısı:', err);
    }
  }

  public async loadRom(rom: RomInfo): Promise<void> {
    const timing = detectGameTiming(this.consoleType, rom.name, rom.data);
    this.targetFps = timing.fps;
    this.timingInfo = timing;
    this.frameCounter = 0;
    this.p1Mask = 0;
    this.p2Mask = 0;
    this.lastKnownStateChecksum = 0;

    if (!this.canvas) {
      throw new Error('Canvas henüz başlatılmadı.');
    }

    if (this.nostalgist) {
      this.nostalgist.exit({ removeCanvas: false });
      this.nostalgist = null;
    }

    const romFile = new File([rom.data as unknown as BlobPart], rom.name, {
      type: 'application/octet-stream',
    });

    const coreMap: Record<LibretroSystem, string> = {
      nes: 'fceumm',
      snes: 'snes9x',
      gba: 'mgba',
      sega: 'genesis_plus_gx',
      ps1: 'pcsx_rearmed',
    };
    const coreName = coreMap[this.consoleType];
    const launchOpts: any = {
      element: this.canvas,
      core: coreName,
      rom: romFile,
      retroarchConfig: {
        input_max_users: 2,
        input_player1_joypad_index: 0,
        input_player2_joypad_index: 1,
        video_vsync: false,
        audio_sync: false,
        fastforward_ratio: 1.0,
        pause_nonactive: false,
        savestate_thumbnail_enable: false,
        savestate_auto_save: false,
        savestate_auto_load: false,
        audio_volume: this.volume <= 0 ? -80 : Math.max(-80, Math.round(20 * Math.log10(this.volume))),
        audio_mute_enable: this.volume <= 0,
      },
    };

    if (this.coreBaseUrl) {
      launchOpts.resolveCoreJs = (c: string) => `${this.coreBaseUrl}/${c}_libretro.js`;
      launchOpts.resolveCoreWasm = (c: string) => `${this.coreBaseUrl}/${c}_libretro.wasm`;
    }

    this.nostalgist = await Nostalgist.launch(launchOpts);
    this.emscriptenModule = this.nostalgist.getEmscriptenModule();

    // Pause autonomous Emscripten loop so NetplayEngine steps each frame deterministically
    if (this.emscriptenModule && typeof this.emscriptenModule.pauseMainLoop === 'function') {
      this.emscriptenModule.pauseMainLoop();
    } else {
      this.nostalgist.pause();
    }

    // Detect if direct C-level retro_serialize / retro_unserialize exports exist for fast sync rollback
    this.probeDirectSerializeExports();

    this.dispatchVirtualGamepadConnect(0);
    this.dispatchVirtualGamepadConnect(1);

    // Advance 2 neutral warmup frames so core memory & serialize buffer are initialized cleanly
    this.stepFrame(0, 0, true);
    this.stepFrame(0, 0, true);
  }

  private probeDirectSerializeExports(): void {
    const mod = this.emscriptenModule;
    this.supportsFastRollback = false;
    this.serializePtr = 0;
    this.serializeSize = 0;

    if (
      this.consoleType === 'nes' &&
      mod &&
      typeof mod._retro_serialize_size === 'function' &&
      typeof mod._retro_serialize === 'function' &&
      typeof mod._retro_unserialize === 'function' &&
      typeof mod._malloc === 'function' &&
      mod.HEAPU8 instanceof Uint8Array
    ) {
      const sz = Number(mod._retro_serialize_size()) | 0;
      if (sz > 0 && sz <= 512 * 1024) {
        const ptr = mod._malloc(sz);
        if (ptr) {
          this.serializeSize = sz;
          this.serializePtr = ptr;
          this.supportsFastRollback = true;
        }
      }
    }
  }

  private dispatchVirtualGamepadConnect(index: number): void {
    try {
      const ev = new Event('gamepadconnected') as any;
      ev.gamepad = createVirtualGamepad(index, 0, 0);
      window.dispatchEvent(ev);
    } catch {}
  }

  private mirrorKeyboardToCore(mask: number): void {
    const diff = mask ^ this.keyboardMirrorMask;
    if (diff === 0) return;
    this.keyboardMirrorMask = mask;
    for (const b of LibretroWasmCore.KEY_BINDINGS) {
      if ((diff & b.bit) === 0) continue;
      const type = (mask & b.bit) !== 0 ? 'keydown' : 'keyup';
      const make = () => {
        const ev = new KeyboardEvent(type, {
          key: b.key,
          code: b.code,
          location: b.code === 'ShiftRight' ? 2 : 0,
          bubbles: true,
          cancelable: true,
        });
        try {
          Object.defineProperty(ev, 'keyCode', { get: () => b.keyCode });
          Object.defineProperty(ev, 'which', { get: () => b.keyCode });
        } catch {}
        (ev as any).__mrtSynced = true;
        return ev;
      };
      document.dispatchEvent(make());
      this.canvas?.dispatchEvent(make());
    }
  }

  public stepFrame(p1Mask: number, p2Mask: number, _render: boolean, _mouse?: MouseFrameState): void {
    this.p1Mask = p1Mask;
    this.p2Mask = p2Mask;
    this.frameCounter++;
    this.mirrorKeyboardToCore(p1Mask);

    if (!this.nostalgist) return;

    const mod = this.emscriptenModule;
    if (mod && mod.Browser && mod.Browser.mainLoop && typeof mod.Browser.mainLoop.runIter === 'function') {
      mod.Browser.mainLoop.runIter(mod.Browser.mainLoop.func);
    } else {
      this.nostalgist.sendCommand('FRAMEADVANCE');
    }
  }

  public saveStateSync(): Uint8Array {
    if (this.supportsFastRollback && this.emscriptenModule && this.serializePtr && this.serializeSize > 0) {
      const ok = this.emscriptenModule._retro_serialize(this.serializePtr, this.serializeSize);
      if (ok) {
        const slice = this.emscriptenModule.HEAPU8.slice(this.serializePtr, this.serializePtr + this.serializeSize);
        this.lastKnownStateChecksum = computeFnv1a(slice);
        return slice;
      }
    }
    return new Uint8Array(0);
  }

  public loadStateSync(state: Uint8Array | string): void {
    if (
      this.supportsFastRollback &&
      state instanceof Uint8Array &&
      state.byteLength > 0 &&
      this.emscriptenModule &&
      this.serializePtr
    ) {
      this.emscriptenModule.HEAPU8.set(state.subarray(0, this.serializeSize), this.serializePtr);
      this.emscriptenModule._retro_unserialize(this.serializePtr, Math.min(state.byteLength, this.serializeSize));
    }
  }

  public async saveStateAsync(): Promise<Uint8Array> {
    if (this.supportsFastRollback) {
      const sync = this.saveStateSync();
      if (sync.byteLength > 0) return sync;
    }
    if (!this.nostalgist) return new Uint8Array(0);
    const { state } = await this.nostalgist.saveState();
    const bytes = new Uint8Array(await state.arrayBuffer());
    if (bytes.byteLength > 0) {
      this.lastKnownStateChecksum = computeFnv1a(bytes, 0, bytes.byteLength, Math.max(1, Math.floor(bytes.byteLength / 4096)));
    }
    return bytes;
  }

  public async loadStateAsync(state: Uint8Array): Promise<void> {
    if (state.byteLength === 0) return;
    if (this.supportsFastRollback) {
      this.loadStateSync(state);
      return;
    }
    if (!this.nostalgist) return;
    const blob = new Blob([state as unknown as BlobPart], { type: 'application/octet-stream' });
    await this.nostalgist.loadState(blob);
    this.lastKnownStateChecksum = computeFnv1a(state, 0, state.byteLength, Math.max(1, Math.floor(state.byteLength / 4096)));
  }

  public getStateChecksum(): number {
    if (this.supportsFastRollback) {
      const snap = this.saveStateSync();
      if (snap.byteLength > 0) {
        return computeFnv1a(snap, 0, snap.byteLength, 4);
      }
    }
    // Use deterministic frame + last serialized state hash instead of raw Emscripten HEAPU8
    // (raw HEAPU8 contains non-deterministic WebAudio / WebGL pointer state that causes false desyncs)
    return ((this.lastKnownStateChecksum ^ Math.imul(this.frameCounter, 0x9e3779b1)) >>> 0);
  }

  public reset(): void {
    this.frameCounter = 0;
    if (this.nostalgist) {
      this.nostalgist.restart();
    }
  }

  public destroy(): void {
    if (this.emscriptenModule && this.serializePtr && typeof this.emscriptenModule._free === 'function') {
      try {
        this.emscriptenModule._free(this.serializePtr);
      } catch {}
    }
    this.serializePtr = 0;
    this.serializeSize = 0;

    if (this.nostalgist) {
      try {
        this.nostalgist.exit({ removeCanvas: false });
      } catch {}
      this.nostalgist = null;
    }
    this.emscriptenModule = null;
    if (LibretroWasmCore.activeInstance === this) {
      LibretroWasmCore.activeInstance = null;
    }
  }
}

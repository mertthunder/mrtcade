import { Nostalgist } from 'nostalgist';
import { trackedAudioContexts } from '../audio-tracker';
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
  /** When true (solo play), let RetroArch drive its own native 60fps audio-synced loop without manual hijacking */
  soloNativeLoop?: boolean;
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
  private abortController: AbortController | null = null;
  private destroyed = false;
  private virtualPadsActive = false;
  private emscriptenModule: any = null;
  private emscriptenBrowser: any = null;
  private emscriptenAL: any = null;
  private emscriptenRA: any = null;
  private ownedAudioContexts = new Set<AudioContext>();
  private usingManualMainLoop = false;
  private soloNativeLoop = true;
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
    this.soloNativeLoop = options.soloNativeLoop ?? true;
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

  private lastPadChangeMs = 0;
  private lastPadSig = -1;

  private getDeterministicTimestampMs(): number {
    const sig = ((this.p1Mask & 0xffff) | ((this.p2Mask & 0xffff) << 16)) >>> 0;
    const base = (this.frameCounter * 1000) / Math.max(1, this.targetFps);
    if (sig !== this.lastPadSig) {
      this.lastPadSig = sig;
      this.lastPadChangeMs = Math.max(this.lastPadChangeMs + 0.5, base);
    }
    return Math.max(base, this.lastPadChangeMs);
  }

  private installVirtualGamepads(): void {
    if (LibretroWasmCore.virtualPadsInstalled) return;
    LibretroWasmCore.virtualPadsInstalled = true;

    // Guard GamepadEvent constructor so Nostalgist/Emscripten never crashes if passed a virtual Gamepad object
    try {
      const NativeGamepadEvent = (globalThis as any).GamepadEvent;
      if (typeof NativeGamepadEvent === 'function' && !(NativeGamepadEvent as any).__mrtWrapped) {
        const SafeGamepadEvent = function (type: string, init?: any) {
          try {
            return new NativeGamepadEvent(type, init);
          } catch {
            const ev = new Event(type) as any;
            Object.defineProperty(ev, 'gamepad', { value: init?.gamepad ?? null, enumerable: true });
            return ev;
          }
        } as any;
        SafeGamepadEvent.prototype = NativeGamepadEvent.prototype;
        SafeGamepadEvent.__mrtWrapped = true;
        (globalThis as any).GamepadEvent = SafeGamepadEvent;
      }
    } catch {}

    try {
      Object.defineProperty(navigator, 'getGamepads', {
        configurable: true,
        writable: true,
        value: () => {
          const inst = LibretroWasmCore.activeInstance;
          if (!inst || !inst.virtualPadsActive) return nativeGetGamepads();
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
    // Guard against corrupted HTML error pages (e.g. broken external/Google Docs links) causing black screens
    if (rom.data.length >= 16) {
      const head = new TextDecoder('ascii').decode(rom.data.subarray(0, Math.min(256, rom.data.length))).trimStart().toLowerCase();
      if (head.startsWith('<!doctype html') || head.startsWith('<html') || head.startsWith('{"ok":false')) {
        throw new Error('Downloaded file is an HTML/error page instead of a valid ROM binary. Clear cache or check the download link.');
      }
    }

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
    this.abortController?.abort();
    this.abortController = new AbortController();
    this.destroyed = false;
    // Enable virtual gamepads BEFORE Nostalgist.launch() so RetroArch rwebinput_joypad_init()
    // and postRun() register Virtual Pad #0 (P1) and Virtual Pad #1 (P2) from Frame 0.
    this.virtualPadsActive = true;
    this.p1Mask = 0;
    this.p2Mask = 0;
    this.lastPadSig = -1;
    this.lastPadChangeMs = 0;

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

    // Lock down ALL 16 W3C standard buttons for both P1 (index 0) and P2 (index 1),
    // and clear EVERY keyboard binding to 'nul' so Guest keyboard NEVER bleeds into P1!
    const dualPadConfig: Record<string, string | number | boolean> = {
      input_max_users: 2,
      input_autodetect_enable: false,
      input_player1_joypad_index: 0,
      input_player2_joypad_index: 1,
      input_libretro_device_p1: 1,
      input_libretro_device_p2: 1,
      input_player1_analog_dpad_mode: 0,
      input_player2_analog_dpad_mode: 0,
    };
    const btnMap: Array<[string, number]> = [
      ['b', 0],
      ['a', 1],
      ['y', 2],
      ['x', 3],
      ['l', 4],
      ['r', 5],
      ['l2', 6],
      ['r2', 7],
      ['select', 8],
      ['start', 9],
      ['l3', 10],
      ['r3', 11],
      ['up', 12],
      ['down', 13],
      ['left', 14],
      ['right', 15],
    ];
    for (const p of [1, 2]) {
      for (const [name, btnIdx] of btnMap) {
        dualPadConfig[`input_player${p}_${name}`] = 'nul';
        dualPadConfig[`input_player${p}_${name}_btn`] = btnIdx;
      }
    }

    const launchOpts: any = {
      element: this.canvas,
      core: coreName,
      rom: romFile,
      signal: this.abortController.signal,
      respondToGlobalEvents: false,
      retroarchConfig: {
        ...dualPadConfig,
        video_vsync: this.soloNativeLoop,
        audio_sync: this.soloNativeLoop,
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

    const beforeCtxs = new Set(trackedAudioContexts);
    let launched: Nostalgist;
    try {
      launched = await Nostalgist.launch(launchOpts);
    } catch (firstErr) {
      if (this.consoleType === 'sega' && coreName === 'genesis_plus_gx') {
        launchOpts.core = 'picodrive';
        launched = await Nostalgist.launch(launchOpts);
      } else {
        throw firstErr;
      }
    }
    for (const ctx of trackedAudioContexts) {
      if (!beforeCtxs.has(ctx) && !(ctx as any).__mrtUiSfx) {
        this.ownedAudioContexts.add(ctx);
      }
    }

    // If destroy() was called while Nostalgist WASM was still booting, tear it down immediately!
    if (this.destroyed || this.abortController.signal.aborted) {
      this.nostalgist = launched;
      const emsEarly = (launched as any).getEmscripten?.() ?? null;
      this.emscriptenModule = emsEarly?.Module ?? launched.getEmscriptenModule?.() ?? null;
      this.emscriptenBrowser = emsEarly?.Browser ?? this.emscriptenModule?.Browser ?? null;
      this.emscriptenAL = emsEarly?.AL ?? null;
      this.emscriptenRA = emsEarly?.RA ?? this.emscriptenModule?.RA ?? null;
      this.destroy();
      return;
    }

    this.nostalgist = launched;
    const ems = (this.nostalgist as any).getEmscripten?.() ?? null;
    this.emscriptenModule = ems?.Module ?? this.nostalgist.getEmscriptenModule();
    this.emscriptenBrowser = ems?.Browser ?? this.emscriptenModule?.Browser ?? null;
    this.emscriptenAL = ems?.AL ?? null;
    this.emscriptenRA = ems?.RA ?? this.emscriptenModule?.RA ?? null;

    // In solo mode, let RetroArch run its own native 60fps audio-synced rAF loop (zero double-step / zero echo).
    // In online lockstep mode, pause Emscripten's autonomous loop ONLY if Browser.mainLoop.runIter is genuinely available.
    const ml = this.emscriptenBrowser?.mainLoop;
    if (
      !this.soloNativeLoop &&
      ml &&
      typeof ml.pause === 'function' &&
      typeof ml.runIter === 'function' &&
      typeof ml.func === 'function'
    ) {
      ml.pause();
      this.usingManualMainLoop = true;
    } else {
      this.usingManualMainLoop = false;
    }

    // Apply initial volume to OpenAL context if available
    this.setVolume(this.volume);

    // Detect if direct C-level retro_serialize / retro_unserialize exports exist for fast sync rollback
    this.probeDirectSerializeExports();

    // Enable virtual gamepads AFTER Nostalgist.launch() + postRun() succeeded cleanly
    this.virtualPadsActive = true;
    this.dispatchVirtualGamepadConnect(0);
    this.dispatchVirtualGamepadConnect(1);

    if (this.usingManualMainLoop) {
      // Advance 2 neutral warmup frames so core memory & serialize buffer are initialized cleanly
      this.stepFrame(0, 0, true);
      this.stepFrame(0, 0, true);
    }
  }

  public setVolume(volume: number): void {
    this.volume = Math.max(0, Math.min(1, volume));
    try {
      const ctx = this.emscriptenAL?.currentCtx;
      if (ctx?.gain?.gain && ctx?.audioCtx) {
        ctx.gain.gain.setTargetAtTime(this.volume, ctx.audioCtx.currentTime, 0.02);
      }
      const ra = this.emscriptenRA || this.emscriptenModule?.RA;
      if (ra?.context) {
        if (this.volume <= 0.001 && ra.context.state === 'running') {
          void ra.context.suspend().catch(() => {});
        } else if (this.volume > 0.001 && ra.context.state === 'suspended') {
          void ra.context.resume().catch(() => {});
        }
      }
      if (this.nostalgist && typeof (this.nostalgist as any).sendCommand === 'function') {
        try {
          // RetroArch live mute toggle support if muted/unmuted
          if (this.volume <= 0.001) {
            for (const c of this.ownedAudioContexts) {
              if (c.state === 'running') void c.suspend().catch(() => {});
            }
          } else {
            for (const c of this.ownedAudioContexts) {
              if (c.state === 'suspended') void c.resume().catch(() => {});
            }
          }
        } catch {}
      }
    } catch {}
  }

  public resumeAudio(): void {
    try {
      const audioCtx = this.emscriptenAL?.currentCtx?.audioCtx;
      if (audioCtx && audioCtx.state === 'suspended') {
        void audioCtx.resume();
      }
      const raCtx = this.emscriptenRA?.context;
      if (raCtx && raCtx.state === 'suspended') {
        void raCtx.resume();
      }
      for (const ctx of this.ownedAudioContexts) {
        if (ctx.state === 'suspended') void ctx.resume().catch(() => {});
      }
    } catch {}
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
    }
  }

  public stepFrame(p1Mask: number, p2Mask: number, _render: boolean, _mouse?: MouseFrameState): void {
    this.p1Mask = p1Mask;
    this.p2Mask = p2Mask;
    this.frameCounter++;

    if (!this.nostalgist || !this.usingManualMainLoop) return;

    const ml = this.emscriptenBrowser?.mainLoop;
    if (ml && typeof ml.runIter === 'function' && typeof ml.func === 'function') {
      if (!ml.paused && typeof ml.pause === 'function') {
        ml.pause();
      }
      ml.runIter(ml.func);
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

  private async withManualMainLoopPump<T>(fn: () => Promise<T>, timeoutMs = 5500): Promise<T> {
    if (!this.usingManualMainLoop) {
      return await fn();
    }
    const ml = this.emscriptenBrowser?.mainLoop;
    let pumpId: number | null = null;
    if (ml && typeof ml.runIter === 'function' && typeof ml.func === 'function') {
      pumpId = window.setInterval(() => {
        if (this.destroyed) return;
        try {
          if (!ml.paused && typeof ml.pause === 'function') ml.pause();
          ml.runIter(ml.func);
        } catch {}
      }, 16);
    }
    let timerId: number | null = null;
    try {
      return await Promise.race<T>([
        fn(),
        new Promise<T>((_, reject) => {
          timerId = window.setTimeout(() => reject(new Error('Libretro savestate timeout')), timeoutMs);
        }),
      ]);
    } finally {
      if (pumpId !== null) clearInterval(pumpId);
      if (timerId !== null) clearTimeout(timerId);
    }
  }

  public async saveStateAsync(): Promise<Uint8Array> {
    if (this.supportsFastRollback) {
      const sync = this.saveStateSync();
      if (sync.byteLength > 0) return sync;
    }
    if (!this.nostalgist) return new Uint8Array(0);
    const { state } = await this.withManualMainLoopPump(() => this.nostalgist!.saveState(), 5500);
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
    await this.withManualMainLoopPump(() => this.nostalgist!.loadState(blob), 5500);
    this.lastKnownStateChecksum = computeFnv1a(state, 0, state.byteLength, Math.max(1, Math.floor(state.byteLength / 4096)));
  }

  public readRamByte(addr: number): number | null {
    const m = this.emscriptenModule;
    if (!m || !m.HEAPU8) return null;
    try {
      const getMem = m._retro_get_memory_data || m.retro_get_memory_data;
      const getSize = m._retro_get_memory_size || m.retro_get_memory_size;
      if (typeof getMem === 'function') {
        const ptr = Number(getMem(2)) >>> 0; // RETRO_MEMORY_SYSTEM_RAM = 2
        const sz = typeof getSize === 'function' ? Number(getSize(2)) >>> 0 : 0x20000;
        if (ptr > 0 && addr >= 0 && addr < sz && ptr + addr < m.HEAPU8.length) {
          return m.HEAPU8[ptr + addr] & 0xff;
        }
      }
    } catch {}
    return null;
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
      this.nostalgist.sendCommand('RESET');
      if (this.usingManualMainLoop) {
        this.emscriptenBrowser?.mainLoop?.pause?.();
      }
    }
  }

  public destroy(): void {
    this.destroyed = true;
    this.virtualPadsActive = false;
    try {
      this.abortController?.abort();
    } catch {}
    this.abortController = null;

    // 1. Immediately halt Emscripten's mainLoop so no further frames or audio samples can be generated
    try {
      if (typeof this.emscriptenModule?.pauseMainLoop === 'function') {
        this.emscriptenModule.pauseMainLoop();
      }
      const ml = this.emscriptenBrowser?.mainLoop;
      if (ml) {
        if (typeof ml.pause === 'function') ml.pause();
        ml.func = null;
      }
    } catch {}
    this.usingManualMainLoop = false;

    // 2. Immediately silence and close ALL RetroArch audio contexts (rwebaudio RA.context, OpenAL AL, SDL2, owned)
    const killCtx = (ctx: any) => {
      if (!ctx) return;
      try {
        if (ctx.state !== 'closed') {
          void ctx.suspend?.().catch?.(() => {});
          void ctx.close?.().catch?.(() => {});
        }
      } catch {}
    };
    try {
      const alCtx = this.emscriptenAL?.currentCtx;
      if (alCtx?.gain?.gain) alCtx.gain.gain.value = 0;
      killCtx(alCtx?.audioCtx);
      killCtx(this.emscriptenRA?.context);
      killCtx(this.emscriptenModule?.RA?.context);
      killCtx(this.emscriptenModule?.SDL2?.audioContext);
      for (const ctx of this.ownedAudioContexts) {
        killCtx(ctx);
      }
      this.ownedAudioContexts.clear();
    } catch {}
    this.emscriptenAL = null;
    this.emscriptenRA = null;
    this.emscriptenBrowser = null;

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

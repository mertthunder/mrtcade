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

export type LibretroSystem = 'nes' | 'snes' | 'gba' | 'sega' | 'ps1' | 'n64';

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
  private p3Mask = 0;
  private p4Mask = 0;
  private frameCounter = 0;
  private volume: number;
  private coreBaseUrl: string;
  private keyboardMirrorMask = 0;
  private lastKnownStateChecksum = 0;
  private serializePtr = 0;
  private serializeSize = 0;
  private cachedRam: Uint8Array | null = null;
  private cachedRamOffset = -1;
  private cachedRamLen = 0;
  private ramRefreshInFlight = false;
  private heapRamPtr = 0;
  private heapCalibState: 'idle' | 'running' | 'ok' | 'failed' = 'idle';
  private heapCalibMatchRatio = 0;
  private heapVerifyProbes: Array<{ offset: number; bytes: Uint8Array }> = [];
  private lastHeapVerifyAt = 0;
  private ramCmdBaseAddr: number | null = null;
  private ramCmdUnsupported = false;
  private ramCalibSource: 'none' | 'direct' | 'cmd' | 'savestate' = 'none';
  private ramCalibAttempts = 0;
  private readonly maxRamCalibAttempts = 10;
  private ramCalibNextTryAt = 0;

  public resetRamCalibrationRetries(): void {
    this.ramCalibAttempts = 0;
    this.ramCalibNextTryAt = 0;
    if (this.heapCalibState === 'failed') {
      this.heapCalibState = 'idle';
    }
  }

  /**
   * Direct PS1 2MB psxM heap locator using immutable HLE / Real Sony BIOS signatures.
   * Zero savestates required; compares live mutation across 260ms to reject frozen state copies.
   */
  public async locatePs1RamByBiosSig(): Promise<boolean> {
    if (this.consoleType !== 'ps1' || this.heapRamPtr > 0 || this.heapCalibState === 'running' || this.destroyed) {
      return this.heapRamPtr > 0;
    }
    const m = this.emscriptenModule;
    if (!m || !m.HEAPU8 || m.HEAPU8.length < 0x200000) return false;
    this.heapCalibState = 'running';
    try {
      const ramLen = 0x200000;
      const candidates: Array<{ base: number; kind: 'hle' | 'bios' }> = [];
      const CHUNK_WORDS = 2_000_000;
      let wordIdx = 0;
      while (!this.destroyed && candidates.length < 8) {
        const heapU8: Uint8Array | undefined = this.emscriptenModule?.HEAPU8;
        if (!heapU8 || heapU8.length < ramLen) break;
        const heapU32 = new Uint32Array(heapU8.buffer, heapU8.byteOffset, heapU8.byteLength >>> 2);
        const maxWord = (heapU8.length - ramLen) >>> 2;
        if (wordIdx >= maxWord) break;
        const endWord = Math.min(maxWord, wordIdx + CHUNK_WORDS);
        for (let wi = wordIdx; wi < endWord; wi++) {
          const w = heapU32[wi];
          // Check HLE BIOS signature: base + 0x4b70 === 0x03e00008, +0x4c54 === 0x240e0001, +0x4c58 === 0x03e00008
          if (w === 0x03e00008 && wi >= (0x4b70 >>> 2)) {
            const baseW = wi - (0x4b70 >>> 2);
            if (
              baseW > 0 &&
              baseW + (ramLen >>> 2) <= heapU32.length &&
              heapU32[baseW + (0x4c54 >>> 2)] === 0x240e0001 &&
              heapU32[baseW + (0x4c58 >>> 2)] === 0x03e00008
            ) {
              const base = baseW * 4;
              if (!candidates.some((c) => c.base === base)) {
                candidates.push({ base, kind: 'hle' });
                if (candidates.length >= 8) break;
              }
            }
          }
          // Check Real Sony BIOS signature: +0x00a8, +0x00b8, +0x00c8 === 0x01000008
          if (w === 0x01000008 && wi >= (0x00a8 >>> 2)) {
            const baseW = wi - (0x00a8 >>> 2);
            if (
              baseW > 0 &&
              baseW + (ramLen >>> 2) <= heapU32.length &&
              heapU32[baseW + (0x00b8 >>> 2)] === 0x01000008 &&
              heapU32[baseW + (0x00c8 >>> 2)] === 0x01000008
            ) {
              const base = baseW * 4;
              if (!candidates.some((c) => c.base === base)) {
                candidates.push({ base, kind: 'bios' });
                if (candidates.length >= 8) break;
              }
            }
          }
        }
        wordIdx = endWord;
        if (wordIdx < maxWord && candidates.length < 8) {
          await new Promise<void>((r) => setTimeout(r, 0));
        }
      }

      if (candidates.length === 0 || this.destroyed) {
        this.heapCalibState = 'idle';
        return false;
      }

      const sampleOffs: number[] = [];
      for (let off = 0x010000; off < 0x1f0000; off += 0x004000) {
        sampleOffs.push(off);
      }
      const heapBefore: Uint8Array = this.emscriptenModule.HEAPU8;
      const snaps = candidates.map((cand) => {
        const vals = new Uint8Array(sampleOffs.length);
        let nonZero = 0;
        for (let i = 0; i < sampleOffs.length; i++) {
          const b = heapBefore[cand.base + sampleOffs[i]];
          vals[i] = b;
          if (b !== 0) nonZero++;
        }
        return { cand, vals, nonZero };
      });

      // Wait briefly so LIVE psxM mutates while frozen savestate buffers stay unchanged
      await new Promise<void>((r) => setTimeout(r, 260));
      if (this.destroyed) {
        this.heapCalibState = 'idle';
        return false;
      }
      const heapAfter: Uint8Array | undefined = this.emscriptenModule?.HEAPU8;
      if (!heapAfter || heapAfter.length < ramLen) {
        this.heapCalibState = 'idle';
        return false;
      }

      let best: { base: number; kind: 'hle' | 'bios'; mutated: number; nonZero: number } | null = null;
      for (const s of snaps) {
        if (s.cand.base + ramLen > heapAfter.length) continue;
        // Re-verify BIOS signature still intact
        const readU32 = (off: number) =>
          (heapAfter[s.cand.base + off] |
            (heapAfter[s.cand.base + off + 1] << 8) |
            (heapAfter[s.cand.base + off + 2] << 16) |
            (heapAfter[s.cand.base + off + 3] << 24)) >>> 0;
        const sigOk =
          s.cand.kind === 'hle'
            ? readU32(0x4b70) === 0x03e00008 && readU32(0x4c54) === 0x240e0001 && readU32(0x4c58) === 0x03e00008
            : readU32(0x00a8) === 0x01000008 && readU32(0x00b8) === 0x01000008 && readU32(0x00c8) === 0x01000008;
        if (!sigOk) continue;

        let mutated = 0;
        for (let i = 0; i < sampleOffs.length; i++) {
          if (heapAfter[s.cand.base + sampleOffs[i]] !== s.vals[i]) mutated++;
        }
        if (
          !best ||
          (mutated > 0 && best.mutated === 0) ||
          (mutated === best.mutated && s.nonZero > best.nonZero) ||
          (mutated > best.mutated)
        ) {
          best = { base: s.cand.base, kind: s.cand.kind, mutated, nonZero: s.nonZero };
        }
      }

      if (best && (best.mutated > 0 || (candidates.length === 1 && best.nonZero > 4))) {
        this.heapRamPtr = best.base;
        this.cachedRamLen = ramLen;
        this.heapCalibState = 'ok';
        this.heapCalibMatchRatio = 1;
        this.ramCalibSource = 'direct';
        this.ramCalibAttempts = 0;
        this.lastHeapVerifyAt = Date.now();
        const vOff = best.kind === 'hle' ? 0x4b70 : 0x00a8;
        this.heapVerifyProbes = [
          { offset: vOff, bytes: heapAfter.slice(best.base + vOff, best.base + vOff + 8) },
        ];
        return true;
      }
      this.heapCalibState = 'idle';
      return false;
    } catch {
      this.heapCalibState = 'idle';
      return false;
    }
  }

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
            inst.p3Mask !== 0 ? createVirtualGamepad(2, inst.p3Mask, ts) : null,
            inst.p4Mask !== 0 ? createVirtualGamepad(3, inst.p4Mask, ts) : null,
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
      n64: 'mupen64plus_next',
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

  public stepFrameMulti(
    masks: [number, number, number, number],
    render: boolean,
    mouse?: MouseFrameState
  ): void {
    this.p3Mask = masks[2] & 0xffff;
    this.p4Mask = masks[3] & 0xffff;
    this.stepFrame(masks[0] & 0xffff, masks[1] & 0xffff, render, mouse);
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

  public hasLiveRam(): boolean {
    const m = this.emscriptenModule;
    if (m && m.HEAPU8) {
      try {
        const getMem = m._retro_get_memory_data || m.retro_get_memory_data;
        if (typeof getMem === 'function') {
          const ptr = Number(getMem(2)) >>> 0;
          if (ptr > 0) return true;
        }
      } catch {}
    }
    if (this.heapRamPtr > 0 && this.emscriptenModule?.HEAPU8) {
      this.verifyHeapRamIfNeeded();
      return this.heapRamPtr > 0;
    }
    return false;
  }

  public canRetryRamCalibration(): boolean {
    if (this.destroyed || this.hasLiveRam() || this.heapCalibState === 'running') return false;
    if (this.ramCalibAttempts >= this.maxRamCalibAttempts) return false;
    return Date.now() >= this.ramCalibNextTryAt;
  }

  public getLiveRamView(): Uint8Array | null {
    const m = this.emscriptenModule;
    if (m && m.HEAPU8) {
      try {
        const getMem = m._retro_get_memory_data || m.retro_get_memory_data;
        const getSize = m._retro_get_memory_size || m.retro_get_memory_size;
        if (typeof getMem === 'function') {
          const ptr = Number(getMem(2)) >>> 0;
          const sz = typeof getSize === 'function' ? Number(getSize(2)) >>> 0 : (this.cachedRamLen || 0x20000);
          if (ptr > 0 && sz > 0 && ptr + sz <= m.HEAPU8.length) {
            return m.HEAPU8.subarray(ptr, ptr + sz);
          }
        }
      } catch {}
      if (this.heapRamPtr > 0 && this.cachedRamLen > 0) {
        this.verifyHeapRamIfNeeded();
        const heap: Uint8Array = this.emscriptenModule.HEAPU8;
        if (this.heapRamPtr > 0 && this.heapRamPtr + this.cachedRamLen <= heap.length) {
          return heap.subarray(this.heapRamPtr, this.heapRamPtr + this.cachedRamLen);
        }
      }
    }
    return this.cachedRam;
  }

  private verifyHeapRamIfNeeded(): void {
    if (this.heapRamPtr <= 0 || this.heapVerifyProbes.length === 0) return;
    const now = Date.now();
    if (now - this.lastHeapVerifyAt < 15_000) return;
    this.lastHeapVerifyAt = now;
    const heap: Uint8Array | undefined = this.emscriptenModule?.HEAPU8;
    if (!heap || this.heapRamPtr + this.cachedRamLen > heap.length) {
      this.heapRamPtr = 0;
      this.heapCalibState = 'idle';
      this.heapVerifyProbes = [];
      return;
    }
    // PS1 fast-path: immutable BIOS / HLE trap signatures stay constant across stage transitions
    if (this.consoleType === 'ps1' && this.heapRamPtr + 0x4c5c <= heap.length) {
      const readU32 = (off: number) =>
        (heap[this.heapRamPtr + off] |
          (heap[this.heapRamPtr + off + 1] << 8) |
          (heap[this.heapRamPtr + off + 2] << 16) |
          (heap[this.heapRamPtr + off + 3] << 24)) >>> 0;
      const hleOk =
        readU32(0x4b70) === 0x03e00008 &&
        readU32(0x4c54) === 0x240e0001 &&
        readU32(0x4c58) === 0x03e00008;
      const biosOk =
        readU32(0x00a8) === 0x01000008 &&
        readU32(0x00b8) === 0x01000008;
      if (hleOk || biosOk) return;
    }
    let matched = 0;
    let total = 0;
    for (const p of this.heapVerifyProbes) {
      for (let i = 0; i < p.bytes.length; i++) {
        total++;
        if (heap[this.heapRamPtr + p.offset + i] === p.bytes[i]) matched++;
      }
    }
    if (total > 0 && matched / total < 0.7) {
      this.heapRamPtr = 0;
      this.heapCalibState = 'idle';
      this.heapVerifyProbes = [];
    }
  }

  private getSystemRamLen(): number {
    switch (this.consoleType) {
      case 'nes': return 2048;
      case 'snes': return 131072;
      case 'gba': return 0x40000;
      case 'sega': return 0x10000;
      case 'ps1': return 0x200000;
      default: return 2048;
    }
  }

  private getCoreMemoryCandidateBases(): number[] {
    switch (this.consoleType) {
      case 'nes': return [0x0000];
      case 'ps1': return [0x80000000, 0x00000000];
      case 'snes': return [0x7e0000, 0x000000];
      case 'gba': return [0x02000000, 0x000000];
      case 'sega': return [0xff0000, 0x000000];
      default: return [0x0000];
    }
  }

  private async sendReadCoreMemoryOnce(absAddr: number, length: number, timeoutMs = 220): Promise<Uint8Array | null> {
    const m = this.emscriptenModule;
    if (!m || typeof m.EmscriptenSendCommand !== 'function' || typeof m.EmscriptenReceiveCommandReply !== 'function') {
      return null;
    }
    const addrHex = (absAddr >>> 0).toString(16);
    // Drain stale replies before sending
    try {
      while (m.EmscriptenReceiveCommandReply() !== undefined) { /* flush */ }
    } catch {}
    try {
      m.EmscriptenSendCommand(`READ_CORE_MEMORY ${addrHex} ${length}`);
    } catch {
      return null;
    }
    const deadline = Date.now() + timeoutMs;
    while (!this.destroyed && Date.now() < deadline) {
      // If manual mainLoop is paused (lockstep), pump one tick only if needed
      try {
        let reply: unknown;
        while ((reply = m.EmscriptenReceiveCommandReply()) !== undefined) {
          if (typeof reply !== 'string') continue;
          const trimmed = reply.trim();
          if (!trimmed.startsWith('READ_CORE_MEMORY ')) continue;
          const parts = trimmed.split(/\s+/);
          if (parts.length < 3) continue;
          const gotAddr = parseInt(parts[1], 16) >>> 0;
          if (gotAddr !== (absAddr >>> 0)) continue;
          if (parts[2] === '-1') return null;
          const out = new Uint8Array(Math.min(length, parts.length - 2));
          for (let i = 0; i < out.length; i++) {
            const v = parseInt(parts[i + 2], 16);
            if (!Number.isFinite(v)) return null;
            out[i] = v & 0xff;
          }
          return out.length === length ? out : null;
        }
      } catch {
        return null;
      }
      await new Promise<void>((r) => setTimeout(r, 12));
    }
    return null;
  }

  public async readCoreMemory(offset: number, length: number): Promise<Uint8Array | null> {
    if (this.destroyed || this.ramCmdUnsupported || length <= 0 || length > 512) return null;
    const m = this.emscriptenModule;
    if (!m || typeof m.EmscriptenSendCommand !== 'function' || typeof m.EmscriptenReceiveCommandReply !== 'function') {
      this.ramCmdUnsupported = true;
      return null;
    }
    if (this.ramCmdBaseAddr !== null) {
      return await this.sendReadCoreMemoryOnce((this.ramCmdBaseAddr + offset) >>> 0, length);
    }
    for (const base of this.getCoreMemoryCandidateBases()) {
      const res = await this.sendReadCoreMemoryOnce((base + offset) >>> 0, length);
      if (res && res.length === length) {
        this.ramCmdBaseAddr = base;
        return res;
      }
    }
    this.ramCmdUnsupported = true;
    return null;
  }

  private async locateProbesInHeap(
    probes: Array<{ offset: number; bytes: Uint8Array }>,
    ramLen: number,
    fullRam?: Uint8Array,
    volatileCheck?: { prevRam: Uint8Array; offsets: number[] }
  ): Promise<boolean> {
    if (this.heapCalibState === 'running' || this.heapRamPtr > 0 || this.destroyed) return this.heapRamPtr > 0;
    const m = this.emscriptenModule;
    if (!m || !m.HEAPU8 || probes.length < 2) return false;
    this.heapCalibState = 'running';

    try {
      const PROBE_LEN = probes[0].bytes.length;
      const p0 = probes[0];
      const b0 = p0.bytes[0];
      const b1 = p0.bytes[1];
      const b2 = p0.bytes[2];
      const b3 = p0.bytes[3];
      const w0 = (b0 | (b1 << 8) | (b2 << 16) | (b3 << 24)) >>> 0;
      const minMatchedProbes = probes.length >= 3 ? Math.min(3, probes.length) : probes.length;

      const MAX_CANDS = 6;
      const candidates: Array<{ base: number; ratio: number }> = [];
      const addCandidate = (candBase: number, ratio: number) => {
        if (candidates.some((c) => c.base === candBase)) return;
        candidates.push({ base: candBase, ratio });
        candidates.sort((a, b) => b.ratio - a.ratio);
        if (candidates.length > MAX_CANDS) candidates.length = MAX_CANDS;
      };

      const evalCandidate = (heapU8: Uint8Array, candBase: number): number => {
        if (candBase <= 0 || candBase + ramLen > heapU8.length) return -1;
        // Verify remainder of probe 0
        const p0Base = candBase + p0.offset;
        for (let j = 4; j < PROBE_LEN; j++) {
          if (heapU8[p0Base + j] !== p0.bytes[j]) return -1;
        }
        // Verify probes 1..N at implied base
        let hits = 1;
        for (let pi = 1; pi < probes.length; pi++) {
          const pr = probes[pi];
          let ok = true;
          const bOff = candBase + pr.offset;
          for (let j = 0; j < pr.bytes.length; j++) {
            if (heapU8[bOff + j] !== pr.bytes[j]) { ok = false; break; }
          }
          if (ok) hits++;
        }
        if (hits < minMatchedProbes) return -1;
        if (fullRam && fullRam.length === ramLen) {
          const samples = Math.min(512, ramLen);
          const step = Math.max(1, Math.floor(ramLen / samples));
          let same = 0;
          let count = 0;
          for (let s = 0; s < ramLen && count < samples; s += step) {
            if (heapU8[candBase + s] === fullRam[s]) same++;
            count++;
          }
          const ratio = count > 0 ? same / count : 0;
          return ratio >= 0.9 ? ratio : -1;
        }
        return hits / probes.length;
      };

      // Pass 1: Fast 4-byte aligned HEAPU32 scan
      const CHUNK_WORDS = 2_000_000;
      let wordIdx = 0;
      while (!this.destroyed) {
        const heapU8: Uint8Array | undefined = this.emscriptenModule?.HEAPU8;
        if (!heapU8 || heapU8.length < ramLen) break;
        const heapU32 = new Uint32Array(heapU8.buffer, heapU8.byteOffset, heapU8.byteLength >>> 2);
        const totalWords = heapU32.length;
        if (wordIdx >= totalWords) break;
        const endWord = Math.min(totalWords, wordIdx + CHUNK_WORDS);
        for (let wi = wordIdx; wi < endWord; wi++) {
          if (heapU32[wi] !== w0) continue;
          const candBase = wi * 4 - p0.offset;
          const ratio = evalCandidate(heapU8, candBase);
          if (ratio > 0) {
            addCandidate(candBase, ratio);
            if (!volatileCheck && ratio >= 0.995 && candidates.length >= 2) break;
          }
        }
        if (!volatileCheck && candidates.length > 0 && candidates[0].ratio >= 0.995) break;
        if (candidates.length >= MAX_CANDS) break;
        wordIdx = endWord;
        if (wordIdx < totalWords) await new Promise<void>((r) => setTimeout(r, 0));
      }

      // Pass 2: Byte-aligned fallback scan via native SIMD indexOf (catches unaligned NES RAM[2048] buffers!)
      if (candidates.length === 0 && !this.destroyed) {
        const CHUNK_BYTES = 4_000_000;
        let scanPos = Math.max(0, p0.offset);
        while (!this.destroyed) {
          const heapU8: Uint8Array | undefined = this.emscriptenModule?.HEAPU8;
          if (!heapU8 || heapU8.length < ramLen) break;
          const maxPos = heapU8.length - PROBE_LEN;
          if (scanPos >= maxPos) break;
          const chunkEnd = Math.min(maxPos, scanPos + CHUNK_BYTES);
          let idx = heapU8.indexOf(b0, scanPos);
          while (idx >= 0 && idx < chunkEnd) {
            if (heapU8[idx + 1] === b1 && heapU8[idx + 2] === b2 && heapU8[idx + 3] === b3) {
              const candBase = idx - p0.offset;
              const ratio = evalCandidate(heapU8, candBase);
              if (ratio > 0) {
                addCandidate(candBase, ratio);
                if (candidates.length >= MAX_CANDS) break;
              }
            }
            idx = heapU8.indexOf(b0, idx + 1);
          }
          if (!volatileCheck && candidates.length > 0 && candidates[0].ratio >= 0.995) break;
          if (candidates.length >= MAX_CANDS) break;
          scanPos = chunkEnd;
          if (scanPos < maxPos) await new Promise<void>((r) => setTimeout(r, 0));
        }
      }

      let chosen: { base: number; ratio: number } | null = null;
      if (candidates.length > 0 && !this.destroyed) {
        if (volatileCheck && (candidates.length > 1 || volatileCheck.offsets.length > 0)) {
          const checkCandidates = (heapU8: Uint8Array) => {
            let bestLive: { base: number; ratio: number; mutated: number; notPrevCopy: boolean } | null = null;
            for (const cand of candidates) {
              if (cand.base <= 0 || cand.base + ramLen > heapU8.length) continue;
              // Re-verify stable probes (>= 85% match)
              let totalB = 0;
              let matchedB = 0;
              for (const pr of probes) {
                for (let j = 0; j < pr.bytes.length; j++) {
                  totalB++;
                  if (heapU8[cand.base + pr.offset + j] === pr.bytes[j]) matchedB++;
                }
              }
              if (totalB > 0 && matchedB / totalB < 0.85) continue;

              // Check how many volatile bytes mutated away from snapshot B (proves live RAM!)
              let mutated = 0;
              let exactPrevMatches = 0;
              for (const vo of volatileCheck.offsets) {
                const hv = heapU8[cand.base + vo];
                if (fullRam && hv !== fullRam[vo]) mutated++;
                if (hv === volatileCheck.prevRam[vo]) exactPrevMatches++;
              }
              const notPrevCopy = volatileCheck.offsets.length === 0 || exactPrevMatches < volatileCheck.offsets.length;
              if (
                !bestLive ||
                (mutated > 0 && bestLive.mutated === 0) ||
                (mutated === bestLive.mutated && notPrevCopy && !bestLive.notPrevCopy) ||
                (mutated === bestLive.mutated && notPrevCopy === bestLive.notPrevCopy && cand.base < bestLive.base)
              ) {
                bestLive = { base: cand.base, ratio: cand.ratio, mutated, notPrevCopy };
              }
            }
            return bestLive;
          };

          // Wait briefly so LIVE emulator RAM mutates while stale savestate copies stay frozen
          await new Promise<void>((r) => setTimeout(r, 250));
          let heapU8: Uint8Array | undefined = this.emscriptenModule?.HEAPU8;
          if (heapU8 && !this.destroyed) {
            let bestLive = checkCandidates(heapU8);
            if (volatileCheck.offsets.length > 0 && (!bestLive || bestLive.mutated === 0) && !this.destroyed) {
              await new Promise<void>((r) => setTimeout(r, 350));
              heapU8 = this.emscriptenModule?.HEAPU8;
              if (heapU8 && !this.destroyed) {
                bestLive = checkCandidates(heapU8);
              }
            }
            if (bestLive && (volatileCheck.offsets.length === 0 || bestLive.mutated > 0)) {
              chosen = { base: bestLive.base, ratio: bestLive.ratio };
            }
          }
        } else {
          chosen = candidates[0];
        }
      }

      if (chosen && chosen.base > 0 && !this.destroyed) {
        this.heapRamPtr = chosen.base;
        this.cachedRamLen = ramLen;
        this.heapCalibMatchRatio = Number(chosen.ratio.toFixed(4));
        this.heapCalibState = 'ok';
        this.ramCalibAttempts = 0;
        this.lastHeapVerifyAt = Date.now();
        this.heapVerifyProbes = probes.slice(0, 2);
        return true;
      }
      this.heapCalibState = 'failed';
      return false;
    } catch {
      this.heapCalibState = 'failed';
      return false;
    }
  }

  private async calibrateHeapViaCommand(): Promise<boolean> {
    if (this.destroyed || this.ramCmdUnsupported) return false;
    const ramLen = this.getSystemRamLen();
    const isTrivialSlice = (buf: Uint8Array): boolean => {
      if (buf.length < 16) return true;
      const first = buf[0];
      let same = true;
      for (let i = 1; i < buf.length; i++) {
        if (buf[i] !== first) { same = false; break; }
      }
      return same;
    };

    if (this.consoleType === 'nes') {
      // NES RAM is only 2048 bytes: fetch all 4 x 512-byte chunks directly via READ_CORE_MEMORY (zero savestate hitch!)
      const full = new Uint8Array(2048);
      for (let off = 0; off < 2048; off += 512) {
        const chunk = await this.readCoreMemory(off, 512);
        if (!chunk) return false;
        full.set(chunk, off);
      }
      this.cachedRam = full;
      this.cachedRamLen = 2048;
      this.ramCalibSource = 'cmd';
      if (this.heapRamPtr === 0) {
        await this.locateRamInHeap(full);
      }
      return true;
    }

    // PS1 / SNES / GBA / SEGA: fetch non-trivial 32-byte probe windows via READ_CORE_MEMORY & lock heapRamPtr directly!
    const candidateOffsets =
      this.consoleType === 'ps1'
        ? [0x000200, 0x000874, 0x004c50, 0x010000, 0x018000, 0x030000, 0x060000, 0x080000, 0x0a0000, 0x0ee000, 0x120000, 0x180000]
        : this.consoleType === 'snes'
          ? [0x000040, 0x000400, 0x001000, 0x002000, 0x008000, 0x010000]
          : this.consoleType === 'gba'
            ? [0x000100, 0x001000, 0x004000, 0x010000, 0x020000, 0x030000]
            : [0x000100, 0x001000, 0x004000, 0x008000, 0x00c000, 0x00f000];

    const probes: Array<{ offset: number; bytes: Uint8Array }> = [];
    let anyReadOk = false;
    for (const off of candidateOffsets) {
      if (off + 32 > ramLen) continue;
      const bytes = await this.readCoreMemory(off, 32);
      if (!bytes) {
        if (!anyReadOk) return false;
        continue;
      }
      anyReadOk = true;
      if (!isTrivialSlice(bytes)) {
        probes.push({ offset: off, bytes });
        if (probes.length >= 4) break;
      }
    }
    if (probes.length < 2) return false;

    const locked = await this.locateProbesInHeap(probes, ramLen);
    if (locked && this.heapRamPtr > 0) {
      // Cross-verify with a fresh readCoreMemory check at a non-trivial offset (avoiding 0x0000b0 which is zero under HLE BIOS)
      const verifyCandidates =
        this.consoleType === 'ps1'
          ? [0x004c50, 0x010020, 0x030020, probes[probes.length - 1].offset]
          : [probes[0].offset];
      let verifyOff = verifyCandidates[0];
      let fresh: Uint8Array | null = null;
      for (const vo of verifyCandidates) {
        if (vo + 16 > ramLen) continue;
        const sample = await this.readCoreMemory(vo, 16);
        if (sample && !isTrivialSlice(sample)) {
          verifyOff = vo;
          fresh = sample;
          break;
        }
      }
      const heap: Uint8Array | undefined = this.emscriptenModule?.HEAPU8;
      if (fresh && heap && this.heapRamPtr + verifyOff + 16 <= heap.length) {
        let same = 0;
        for (let i = 0; i < 16; i++) {
          if (heap[this.heapRamPtr + verifyOff + i] === fresh[i]) same++;
        }
        if (same >= 12) {
          this.ramCalibSource = 'cmd';
          return true;
        }
        // Mismatch -> reject false match
        this.heapRamPtr = 0;
        this.heapCalibState = 'failed';
      } else {
        this.ramCalibSource = 'cmd';
        return true;
      }
    }
    return false;
  }

  private async locateRamInHeap(ram: Uint8Array, stableRamA?: Uint8Array): Promise<void> {
    if (this.heapCalibState === 'running' || this.heapRamPtr > 0 || this.destroyed) return;
    const m = this.emscriptenModule;
    if (!m || !m.HEAPU8 || ram.length < 256) return;

    const PROBE_LEN = 32;
    const hasRef = Boolean(stableRamA && stableRamA.length === ram.length);
    const isTrivial = (off: number): boolean => {
      const first = ram[off];
      let same = true;
      for (let i = 1; i < PROBE_LEN; i++) {
        if (ram[off + i] !== first) { same = false; break; }
      }
      return same;
    };
    const isStableMatch = (off: number): boolean => {
      if (!hasRef || !stableRamA) return true;
      for (let i = 0; i < PROBE_LEN; i++) {
        if (ram[off + i] !== stableRamA[off + i]) return false;
      }
      return true;
    };

    const probes: Array<{ offset: number; bytes: Uint8Array }> = [];
    const addProbeNear = (targetOff: number, requireStable = true) => {
      const aligned = targetOff & ~3;
      const maxOff = ram.length - PROBE_LEN;
      for (let delta = 0; delta <= Math.min(8192, maxOff); delta += 32) {
        const cand = aligned + delta;
        if (cand >= 0 && cand <= maxOff && !isTrivial(cand) && (!requireStable || isStableMatch(cand))) {
          if (!probes.some((p) => Math.abs(p.offset - cand) < PROBE_LEN)) {
            probes.push({ offset: cand, bytes: ram.slice(cand, cand + PROBE_LEN) });
            return;
          }
        }
      }
    };

    if (this.consoleType === 'ps1') {
      // Prioritize HLE BIOS tables/traps + game RAM (0x00A0 is zeroed under pcsx_rearmed HLE BIOS)
      addProbeNear(0x000200, true);
      addProbeNear(0x004c50, true);
      addProbeNear(0x010000, true);
      addProbeNear(Math.floor(ram.length * 0.25), true);
      if (probes.length < 4) addProbeNear(Math.floor(ram.length * 0.55), true);
      if (probes.length < 4) addProbeNear(0x0000a0, true);
      if (probes.length < 2) {
        addProbeNear(0x000200, false);
        addProbeNear(0x010000, false);
      }
    } else if (this.consoleType === 'nes') {
      // Skip volatile zero-page $0000..$00FF for stable probes so active gameplay vars don't break locks
      addProbeNear(0x0100, true);
      addProbeNear(0x0300, true);
      addProbeNear(0x0500, true);
      addProbeNear(0x0680, true);
      if (probes.length < 2) {
        addProbeNear(0x0100, false);
        addProbeNear(0x0400, false);
      }
    } else {
      addProbeNear(0x0040, true);
      addProbeNear(Math.floor(ram.length * 0.2), true);
      addProbeNear(Math.floor(ram.length * 0.5), true);
      addProbeNear(Math.floor(ram.length * 0.78), true);
    }

    if (probes.length < 2) {
      addProbeNear(Math.floor(ram.length * 0.25), false);
      addProbeNear(Math.floor(ram.length * 0.6), false);
    }
    if (probes.length < 2) {
      this.heapCalibState = 'failed';
      return;
    }

    let volatileCheck: { prevRam: Uint8Array; offsets: number[] } | undefined;
    if (hasRef && stableRamA) {
      const offsets: number[] = [];
      const MAX_VOLATILE = 32;
      if (this.consoleType === 'ps1' && ram.length > 0x010000) {
        const gameLen = ram.length - 0x010000;
        const step = Math.max(1, Math.floor(gameLen / 4096));
        for (let off = 0x010000; off < ram.length && offsets.length < MAX_VOLATILE; off += step) {
          if (ram[off] !== stableRamA[off]) offsets.push(off);
        }
        for (let off = 0; off < 0x010000 && offsets.length < MAX_VOLATILE; off += 64) {
          if (ram[off] !== stableRamA[off]) offsets.push(off);
        }
        if (offsets.length < MAX_VOLATILE) {
          for (let off = 0x010000; off < ram.length && offsets.length < MAX_VOLATILE; off++) {
            if (ram[off] !== stableRamA[off] && !offsets.includes(off)) offsets.push(off);
          }
        }
        if (offsets.length < MAX_VOLATILE) {
          for (let off = 0; off < 0x010000 && offsets.length < MAX_VOLATILE; off++) {
            if (ram[off] !== stableRamA[off] && !offsets.includes(off)) offsets.push(off);
          }
        }
      } else {
        const step = Math.max(1, Math.floor(ram.length / 512));
        for (let i = 0; i < ram.length && offsets.length < MAX_VOLATILE; i += step) {
          if (ram[i] !== stableRamA[i]) offsets.push(i);
        }
        if (offsets.length < MAX_VOLATILE) {
          for (let i = 0; i < ram.length && offsets.length < MAX_VOLATILE; i++) {
            if (ram[i] !== stableRamA[i] && !offsets.includes(i)) offsets.push(i);
          }
        }
      }
      volatileCheck = { prevRam: stableRamA, offsets };
    }
    await this.locateProbesInHeap(probes, ram.length, ram, volatileCheck);
  }

  public readRamByte(addr: number): number | null {
    const m = this.emscriptenModule;
    if (m && m.HEAPU8) {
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
      if (this.heapRamPtr > 0 && addr >= 0 && addr < this.cachedRamLen) {
        const heap: Uint8Array = m.HEAPU8;
        if (this.heapRamPtr + addr < heap.length) {
          return heap[this.heapRamPtr + addr] & 0xff;
        }
      }
    }
    if (this.cachedRam && addr >= 0 && addr < this.cachedRam.length) {
      return this.cachedRam[addr] & 0xff;
    }
    return null;
  }

  public writeRamByte(addr: number, val: number): boolean {
    if (addr < 0) return false;
    const byte = val & 0xff;
    const m = this.emscriptenModule;
    if (m && m.HEAPU8) {
      try {
        const getMem = m._retro_get_memory_data || m.retro_get_memory_data;
        const getSize = m._retro_get_memory_size || m.retro_get_memory_size;
        if (typeof getMem === 'function') {
          const ptr = Number(getMem(2)) >>> 0;
          const sz = typeof getSize === 'function' ? Number(getSize(2)) >>> 0 : 0x20000;
          if (ptr > 0 && addr < sz && ptr + addr < m.HEAPU8.length) {
            m.HEAPU8[ptr + addr] = byte;
            if (this.cachedRam && addr < this.cachedRam.length) this.cachedRam[addr] = byte;
            return true;
          }
        }
      } catch {}
      if (this.heapRamPtr > 0 && addr < this.cachedRamLen && this.heapRamPtr + addr < m.HEAPU8.length) {
        m.HEAPU8[this.heapRamPtr + addr] = byte;
        if (this.cachedRam && addr < this.cachedRam.length) this.cachedRam[addr] = byte;
        return true;
      }
      if (typeof m.EmscriptenSendCommand === 'function') {
        try {
          m.EmscriptenSendCommand(
            `WRITE_CORE_MEMORY ${addr.toString(16)} ${byte.toString(16).padStart(2, '0')}`
          );
          if (this.cachedRam && addr < this.cachedRam.length) this.cachedRam[addr] = byte;
          return true;
        } catch {}
      }
    }
    return false;
  }

  public sendDiskCommand(cmd: 'DISK_EJECT_TOGGLE' | 'DISK_NEXT' | 'DISK_PREV'): boolean {
    try {
      if (this.nostalgist && typeof (this.nostalgist as any).sendCommand === 'function') {
        (this.nostalgist as any).sendCommand(cmd);
        return true;
      }
    } catch {}
    return false;
  }

  public getDebugRamInfo(): {
    len: number;
    offset: number;
    direct: boolean;
    heapRamPtr: number;
    heapCalibState: 'idle' | 'running' | 'ok' | 'failed';
    heapCalibMatchRatio: number;
    ramCalibSource: 'none' | 'direct' | 'cmd' | 'savestate';
  } {
    const m = this.emscriptenModule;
    const direct = Boolean(m && typeof (m._retro_get_memory_data || m.retro_get_memory_data) === 'function');
    return {
      len: this.cachedRamLen || this.cachedRam?.length || 0,
      offset: this.cachedRamOffset,
      direct,
      heapRamPtr: this.heapRamPtr,
      heapCalibState: this.heapCalibState,
      heapCalibMatchRatio: this.heapCalibMatchRatio,
      ramCalibSource: direct ? 'direct' : this.ramCalibSource,
    };
  }

  private async extractRamFromState(bytes: Uint8Array): Promise<Uint8Array | null> {
    if (bytes.byteLength < 256) return null;
    let raw = bytes;
    if (raw[0] === 0x1f && raw[1] === 0x8b && typeof DecompressionStream === 'function') {
      const ds = new DecompressionStream('gzip');
      const buf = await new Response(new Blob([raw as any]).stream().pipeThrough(ds)).arrayBuffer();
      raw = new Uint8Array(buf);
    } else if (raw[0] === 0x78 && typeof DecompressionStream === 'function') {
      try {
        const ds = new DecompressionStream('deflate');
        const buf = await new Response(new Blob([raw as any]).stream().pipeThrough(ds)).arrayBuffer();
        raw = new Uint8Array(buf);
      } catch {}
    }
    if (this.consoleType === 'nes') {
      // FCEUmm FCS chunk: "RAM\0" + LE32(2048) = [0x52,0x41,0x4D,0x00,0x00,0x08,0x00,0x00]
      const sig = [0x52, 0x41, 0x4d, 0x00, 0x00, 0x08, 0x00, 0x00];
      for (let i = 0; i <= raw.length - 8 - 2048; i++) {
        if (
          raw[i] === sig[0] &&
          raw[i + 1] === sig[1] &&
          raw[i + 2] === sig[2] &&
          raw[i + 3] === sig[3] &&
          raw[i + 4] === sig[4] &&
          raw[i + 5] === sig[5] &&
          raw[i + 6] === sig[6] &&
          raw[i + 7] === sig[7]
        ) {
          this.cachedRamOffset = i + 8;
          return raw.slice(i + 8, i + 8 + 2048);
        }
      }
      return null;
    }
    if (this.consoleType === 'ps1') {
      // Exact PS1 psxM (2MB RAM) locator supporting BOTH pcsx_rearmed HLE BIOS and real Sony BIOS
      const ramLen = 0x200000;
      const readU32 = (off: number) =>
        (raw[off] | (raw[off + 1] << 8) | (raw[off + 2] << 16) | (raw[off + 3] << 24)) >>> 0;
      const isHleBiosSig = (off: number) =>
        off + 0x4c5c <= raw.length &&
        readU32(off + 0x4b70) === 0x03e00008 &&
        readU32(off + 0x4c54) === 0x240e0001 &&
        readU32(off + 0x4c58) === 0x03e00008;
      const isRealBiosSig = (off: number) => {
        if (off + 0x00cc > raw.length) return false;
        let hits = 0;
        if (readU32(off + 0x00a8) === 0x01000008) hits++;
        if (readU32(off + 0x00b8) === 0x01000008) hits++;
        if (readU32(off + 0x00c8) === 0x01000008) hits++;
        return hits >= 2;
      };

      // 1. Exact pcsx_rearmed "STv4 PCSX" header path:
      // PcsxHeader[32] + SaveVersion(4) + Config.HLE(uint8_t=1) + EX_SCREENPIC_SIZE(0x9000) => psxM at 0x9025!
      const isStv4 =
        raw.length >= 0x9025 + ramLen &&
        raw[0] === 0x53 && raw[1] === 0x54 && raw[2] === 0x76 && raw[3] === 0x34 &&
        raw[4] === 0x20 && raw[5] === 0x50 && raw[6] === 0x43 && raw[7] === 0x53 && raw[8] === 0x58;
      if (isStv4) {
        for (const cand of [0x9025, 0x9028]) {
          if (cand + ramLen <= raw.length && (isHleBiosSig(cand) || isRealBiosSig(cand))) {
            this.cachedRamOffset = cand;
            return raw.slice(cand, cand + ramLen);
          }
        }
        if (readU32(32) === 0x8b410006 && raw[36] <= 1) {
          this.cachedRamOffset = 0x9025;
          return raw.slice(0x9025, 0x9025 + ramLen);
        }
      }

      // 2. Generic byte-by-byte fallback scan (supports unaligned offsets like 0x9025 and non-pcsx cores)
      const maxScan = Math.min(0x20000, raw.length - ramLen);
      let bestOff = -1;
      let bestScore = 0;

      for (let off = 0; off <= maxScan; off++) {
        if (isHleBiosSig(off)) {
          this.cachedRamOffset = off;
          return raw.slice(off, off + ramLen);
        }
        if (isRealBiosSig(off)) {
          let score = 0;
          if (readU32(off + 0x00a8) === 0x01000008) score += 5;
          if (readU32(off + 0x00b8) === 0x01000008) score += 5;
          if (readU32(off + 0x00c8) === 0x01000008) score += 5;
          for (const vec of [0x00a0, 0x00b0, 0x00c0]) {
            const w = readU32(off + vec);
            const hi = (w >>> 16) & 0xffff;
            if (hi === 0x3c08 || hi === 0x3c1a || (w >>> 26) === 0x02) score += 2;
            if (readU32(off + vec + 12) === 0) score += 1;
          }
          if (score > bestScore) {
            bestScore = score;
            bestOff = off;
          }
        }
      }

      if (bestOff < 0) {
        for (let off = 0; off <= Math.min(0x10000, maxScan); off++) {
          let score = 0;
          for (const vec of [0x00a0, 0x00b0, 0x00c0]) {
            const w = readU32(off + vec);
            const hi = (w >>> 16) & 0xffff;
            if (hi === 0x3c08 || (w >>> 26) === 0x02) score += 3;
          }
          if (score >= 9 && readU32(off + 0x00ac) === 0 && readU32(off + 0x00bc) === 0) {
            bestOff = off;
            break;
          }
        }
      }

      if (bestOff >= 0) {
        this.cachedRamOffset = bestOff;
        return raw.slice(bestOff, bestOff + ramLen);
      }
      return null;
    }
    if (this.consoleType === 'snes') {
      const target = [0x52, 0x41, 0x4d, 0x3a, 0x31, 0x33, 0x31, 0x30, 0x37, 0x32, 0x3a];
      const ramLen = 131072;
      for (let i = 0; i <= raw.length - target.length - ramLen; i++) {
        let ok = true;
        for (let j = 0; j < target.length; j++) {
          if (raw[i + j] !== target[j]) { ok = false; break; }
        }
        if (ok) {
          this.cachedRamOffset = i + target.length;
          return raw.slice(i + target.length, i + target.length + ramLen);
        }
      }
      return null;
    }
    if (this.consoleType === 'sega') {
      const ramLen = 0x10000;
      const gpgx = raw[0] === 0x47 && raw[1] === 0x50 && raw[2] === 0x47 && raw[3] === 0x58;
      const off = gpgx ? 0x10 : 0;
      if (raw.length >= off + ramLen) {
        this.cachedRamOffset = off;
        return raw.slice(off, off + ramLen);
      }
      return null;
    }
    if (this.consoleType === 'gba' && raw.length >= 0x40000) {
      this.cachedRamOffset = 0;
      return raw.slice(0, 0x40000);
    }
    return null;
  }

  public async refreshRamSnapshot(allowSavestateFallback = true): Promise<void> {
    if (this.ramRefreshInFlight || this.destroyed || !this.nostalgist) return;
    const m = this.emscriptenModule;
    if (m && typeof (m._retro_get_memory_data || m.retro_get_memory_data) === 'function') {
      try {
        const ptr = Number((m._retro_get_memory_data || m.retro_get_memory_data)(2)) >>> 0;
        if (ptr > 0) {
          this.ramCalibSource = 'direct';
          this.ramCalibAttempts = 0;
          return;
        }
      } catch {}
    }
    if (this.heapRamPtr > 0) {
      this.verifyHeapRamIfNeeded();
      if (this.heapRamPtr > 0) return;
    }
    if (!this.canRetryRamCalibration()) return;

    this.ramRefreshInFlight = true;
    this.ramCalibAttempts++;
    const backoffs = [4000, 6000, 8000, 10000];
    this.ramCalibNextTryAt = Date.now() + backoffs[Math.min(backoffs.length - 1, this.ramCalibAttempts - 1)];
    try {
      // PS1 fast zero-savestate path: locate live 2MB psxM directly via HLE / Sony BIOS signature
      if (this.consoleType === 'ps1') {
        const biosOk = await this.locatePs1RamByBiosSig();
        if (biosOk && this.heapRamPtr > 0) return;
      }
      // Primary path: RetroArch native READ_CORE_MEMORY command (zero savestate hitch, works in solo & online!)
      const cmdOk = await this.calibrateHeapViaCommand();
      if (cmdOk && (this.heapRamPtr > 0 || this.consoleType === 'nes')) {
        if (this.heapRamPtr > 0) this.ramCalibAttempts = 0;
        return;
      }
      if (!allowSavestateFallback) return;

      const grabState = async () => {
        let bytes = this.supportsFastRollback ? this.saveStateSync() : new Uint8Array(0);
        if (bytes.byteLength < 256) bytes = await this.saveStateAsync();
        return bytes;
      };

      const bytesA = await grabState();
      const ramA = await this.extractRamFromState(bytesA);
      if (!ramA || this.destroyed) return;
      this.ramCalibSource = 'savestate';
      this.cachedRam = ramA;
      this.cachedRamLen = ramA.length;

      // Take a second snapshot ~400ms later so locateRamInHeap only probes stable bytes & rejects stale savestate copies!
      await new Promise<void>((r) => setTimeout(r, 400));
      if (this.destroyed) return;
      const bytesB = await grabState();
      const ramB = await this.extractRamFromState(bytesB);
      if (ramB && !this.destroyed) {
        this.cachedRam = ramB;
        this.cachedRamLen = ramB.length;
        if (this.heapRamPtr === 0) await this.locateRamInHeap(ramB, ramA);
      } else if (this.heapRamPtr === 0) {
        await this.locateRamInHeap(ramA);
      }
    } catch {
      // Non-fatal: bounded backoff retries up to maxRamCalibAttempts
    } finally {
      this.ramRefreshInFlight = false;
    }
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

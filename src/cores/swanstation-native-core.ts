import type { EmulatorCore, MouseFrameState, RomInfo } from '../types';
import { getPhysicalGamepads, startNativeGamepadBridge } from '../input/native-gamepad-bridge';

function getTauriInvoke(): ((cmd: string, args?: Record<string, any>) => Promise<any>) | null {
  const fn = (window as any).__TAURI_INTERNALS__?.invoke;
  return typeof fn === 'function' ? fn : null;
}

function bytesFromIpc(buf: unknown): Uint8Array | null {
  if (buf instanceof Uint8Array) return buf;
  if (buf instanceof ArrayBuffer) return new Uint8Array(buf);
  if (Array.isArray(buf)) return new Uint8Array(buf);
  return null;
}

export class SwanStationNativeCore implements EmulatorCore {
  public readonly consoleType = 'ps1' as const;
  public readonly syncHandshakeKind = 'savestate' as const;
  public readonly supportsFastRollback = false;
  public readonly targetFps = 59.94;

  private canvas: HTMLCanvasElement | null = null;
  private ctx: CanvasRenderingContext2D | null = null;
  private imageData: ImageData | null = null;
  private active = false;
  private lastSeq = 0;
  private volume = 0.8;
  private romPath = '';
  private upscale: 1 | 2 | 4 = 2;
  private pollTimer: number | null = null;
  private ramTimer: number | null = null;
  private ramPollInFlight = false;
  private ramCache = new Uint8Array(0x200000);
  private ramCacheValid = false;
  private emuFps = 60;
  private presentFps = 60;
  private presentFrameCount = 0;
  private presentFpsWinStart = 0;
  private lastP1Mask = 0;
  private lastP2Mask = 0;
  private lastLx = 0;
  private lastLy = 0;
  private lastRx = 0;
  private lastRy = 0;

  constructor(volume = 0.8, upscale: 1 | 2 | 4 = 2) {
    this.volume = volume;
    this.upscale = upscale;
  }

  public setRomPath(path: string): void {
    this.romPath = path;
  }

  public static async getStatus(): Promise<{
    ok: boolean;
    installed: boolean;
    biosReady: boolean;
    biosName?: string;
    running?: boolean;
    discIndex?: number;
    discCount?: number;
    error?: string;
  } | null> {
    const invoke = getTauriInvoke();
    if (!invoke) return null;
    try {
      return await invoke('swanstation_status');
    } catch {
      return null;
    }
  }

  public static async install(): Promise<{ ok: boolean; error?: string }> {
    const invoke = getTauriInvoke();
    if (!invoke) return { ok: false, error: 'Native Rust app required for SwanStation.' };
    try {
      return await invoke('swanstation_install');
    } catch (e: any) {
      return { ok: false, error: String(e?.message || e) };
    }
  }

  public async init(canvas: HTMLCanvasElement): Promise<void> {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d', { alpha: false });
    startNativeGamepadBridge();
  }

  public async loadRom(_rom: RomInfo): Promise<void> {
    const invoke = getTauriInvoke();
    if (!invoke) throw new Error('Native Rust app required for SwanStation.');
    if (!this.romPath) throw new Error('PS1 ROM path is missing for native SwanStation.');
    startNativeGamepadBridge();
    const res = await invoke('swanstation_start', { romPath: this.romPath, upscale: this.upscale });
    if (!res?.ok) throw new Error(String(res?.error || 'SwanStation failed to start.'));
    this.active = true;
    this.lastSeq = 0;
    this.ramCacheValid = false;
    this.emuFps = 60;
    this.presentFps = 60;
    this.presentFrameCount = 0;
    this.presentFpsWinStart = performance.now();
    this.setVolume(this.volume);
    this.startFramePollLoop();
    this.startRamPollLoop();
  }

  public getRealFps(): number | null {
    if (!this.active) return null;
    return Math.max(0, Math.round(Math.min(this.emuFps, this.presentFps)));
  }

  private startFramePollLoop(): void {
    if (this.pollTimer !== null) clearTimeout(this.pollTimer);
    const invoke = getTauriInvoke();
    if (!invoke) return;

    const schedule = (ms: number) => {
      if (!this.active) return;
      this.pollTimer = window.setTimeout(() => void poll(), ms);
    };

    const poll = async () => {
      if (!this.active) return;
      let got = false;
      try {
        const u8 = bytesFromIpc(await invoke('swanstation_poll_frame', { lastSeq: this.lastSeq }));
        if (u8 && u8.byteLength >= 16 && this.canvas && this.ctx) {
          const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
          const seq = dv.getUint32(0, true);
          const w = dv.getUint32(4, true);
          const h = dv.getUint32(8, true);
          const emuFpsX10 = dv.getUint32(12, true);
          if (emuFpsX10 > 0 && emuFpsX10 <= 1200) this.emuFps = emuFpsX10 / 10;
          if (seq !== this.lastSeq && w >= 64 && h >= 64 && u8.byteLength >= 16 + w * h * 4) {
            this.lastSeq = seq;
            if (this.canvas.width !== w || this.canvas.height !== h) {
              this.canvas.width = w;
              this.canvas.height = h;
              this.imageData = this.ctx.createImageData(w, h);
            }
            if (!this.imageData) this.imageData = this.ctx.createImageData(w, h);
            this.imageData.data.set(u8.subarray(16, 16 + w * h * 4));
            this.ctx.putImageData(this.imageData, 0, 0);
            this.presentFrameCount++;
            got = true;
          }
        }
      } catch {}
      const now = performance.now();
      const elapsed = now - this.presentFpsWinStart;
      if (elapsed >= 500) {
        this.presentFps = (this.presentFrameCount * 1000) / Math.max(1, elapsed);
        this.presentFrameCount = 0;
        this.presentFpsWinStart = now;
      }
      schedule(got ? 1 : 4);
    };

    schedule(4);
  }

  private startRamPollLoop(): void {
    if (this.ramTimer !== null) clearInterval(this.ramTimer);
    const invoke = getTauriInvoke();
    if (!invoke) return;
    this.ramTimer = window.setInterval(() => {
      if (!this.active || this.ramPollInFlight) return;
      this.ramPollInFlight = true;
      void invoke('swanstation_read_ram', { offset: 0, len: 0x200000 })
        .then((buf: unknown) => {
          const u8 = bytesFromIpc(buf);
          if (u8 && u8.byteLength >= 0x200000) {
            this.ramCache.set(u8.subarray(0, 0x200000));
            this.ramCacheValid = true;
          }
        })
        .catch(() => {})
        .finally(() => {
          this.ramPollInFlight = false;
        });
    }, 450);
  }

  public stepFrame(p1Mask: number, p2Mask: number, _render: boolean, _mouse?: MouseFrameState): void {
    if (!this.active) return;
    let lx = 0, ly = 0, rx = 0, ry = 0;
    const pads = getPhysicalGamepads();
    const gp = pads.find((g) => g && g.connected);
    if (gp && gp.axes) {
      lx = Math.round((gp.axes[0] || 0) * 32767);
      ly = Math.round((gp.axes[1] || 0) * 32767);
      rx = Math.round((gp.axes[2] || 0) * 32767);
      ry = Math.round((gp.axes[3] || 0) * 32767);
    }
    if (
      p1Mask === this.lastP1Mask &&
      p2Mask === this.lastP2Mask &&
      Math.abs(lx - this.lastLx) < 256 &&
      Math.abs(ly - this.lastLy) < 256 &&
      Math.abs(rx - this.lastRx) < 256 &&
      Math.abs(ry - this.lastRy) < 256
    ) {
      return;
    }
    this.lastP1Mask = p1Mask;
    this.lastP2Mask = p2Mask;
    this.lastLx = lx;
    this.lastLy = ly;
    this.lastRx = rx;
    this.lastRy = ry;
    const invoke = getTauriInvoke();
    if (invoke) {
      void invoke('swanstation_set_input', {
        p1Mask,
        p2Mask,
        p1Lx: lx,
        p1Ly: ly,
        p1Rx: rx,
        p1Ry: ry,
      }).catch(() => {});
    }
  }

  public readRamByte(addr: number): number | null {
    if (!this.ramCacheValid || addr < 0 || addr >= this.ramCache.length) return null;
    return this.ramCache[addr] & 0xff;
  }

  public getLiveRamView(): Uint8Array | null {
    return this.ramCacheValid ? this.ramCache : null;
  }

  public writeRamByte(addr: number, val: number): boolean {
    if (!this.active || addr < 0 || addr >= this.ramCache.length) return false;
    const byte = val & 0xff;
    if (this.ramCacheValid) this.ramCache[addr] = byte;
    const invoke = getTauriInvoke();
    if (!invoke) return false;
    void invoke('swanstation_write_ram', { offset: addr, bytes: [byte] }).catch(() => {});
    return true;
  }

  public getDebugRamInfo() {
    return {
      len: this.ramCacheValid ? 0x200000 : 0,
      offset: 0,
      direct: true,
      heapRamPtr: this.ramCacheValid ? 1 : 0,
      heapCalibState: this.ramCacheValid ? ('ok' as const) : ('idle' as const),
      heapCalibMatchRatio: this.ramCacheValid ? 1 : 0,
      ramCalibSource: 'direct' as const,
    };
  }

  public async swapDisc(index: number, path?: string): Promise<{ ok: boolean; discIndex?: number; error?: string }> {
    const invoke = getTauriInvoke();
    if (!invoke) return { ok: false, error: 'Native Rust app required.' };
    try {
      return await invoke('swanstation_swap_disc', { index, path: path || null });
    } catch (e: any) {
      return { ok: false, error: String(e?.message || e) };
    }
  }

  public async saveStateAsync(): Promise<Uint8Array> {
    const invoke = getTauriInvoke();
    if (!invoke) throw new Error('Native Rust app required.');
    const res = await invoke('swanstation_save_state');
    if (!res?.ok || !res?.b64) throw new Error(String(res?.error || 'Savestate failed.'));
    const bin = atob(String(res.b64));
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }

  public async loadStateAsync(state: Uint8Array): Promise<void> {
    const invoke = getTauriInvoke();
    if (!invoke) throw new Error('Native Rust app required.');
    const res = await invoke('swanstation_load_state', { bytes: Array.from(state) });
    if (!res?.ok) throw new Error(String(res?.error || 'Loadstate failed.'));
  }

  public getStateChecksum(): number {
    if (!this.ramCacheValid) return 0;
    let h = 0x811c9dc5;
    for (let i = 0x10000; i < 0x100000; i += 64) {
      h ^= this.ramCache[i];
      h = Math.imul(h, 0x01000193);
    }
    return h >>> 0;
  }

  public setVolume(volume: number): void {
    this.volume = Math.max(0, Math.min(1, volume));
    const invoke = getTauriInvoke();
    if (invoke) {
      void invoke('swanstation_set_volume', {
        volumePct: Math.round(this.volume * 100),
        muted: this.volume <= 0.001,
      }).catch(() => {});
    }
  }

  public reset(): void {
    const invoke = getTauriInvoke();
    if (invoke) void invoke('swanstation_reset').catch(() => {});
  }

  public destroy(): void {
    this.active = false;
    if (this.pollTimer !== null) {
      clearTimeout(this.pollTimer);
      this.pollTimer = null;
    }
    if (this.ramTimer !== null) {
      clearInterval(this.ramTimer);
      this.ramTimer = null;
    }
    const invoke = getTauriInvoke();
    if (invoke) {
      void invoke('swanstation_stop').catch(() => {});
    }
  }
}

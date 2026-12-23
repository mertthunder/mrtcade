import type { EmulatorCore, MouseFrameState, RomInfo } from '../types';

function getTauriInvoke(): ((cmd: string, args?: Record<string, any>) => Promise<any>) | null {
  const fn = (window as any).__TAURI_INTERNALS__?.invoke;
  return typeof fn === 'function' ? fn : null;
}

export class Lrps2NativeCore implements EmulatorCore {
  public readonly consoleType = 'ps2' as const;
  public readonly syncHandshakeKind = 'savestate' as const;
  public readonly supportsFastRollback = false;

  private canvas: HTMLCanvasElement | null = null;
  private ctx: CanvasRenderingContext2D | null = null;
  private imageData: ImageData | null = null;
  private active = false;
  private lastSeq = 0;
  private p1Mask = 0;
  private p2Mask = 0;
  private p1Lx = 0;
  private p1Ly = 0;
  private p1Rx = 0;
  private p1Ry = 0;
  private volume = 0.8;
  private romPath = '';
  private pollInFlight = false;
  private pausedForNoPad = false;
  private padReconnectAt = 0;

  public async init(canvas: HTMLCanvasElement): Promise<void> {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d', { alpha: false });
  }

  public isRunning(): boolean {
    return this.active;
  }

  public setRomPath(romPath: string): void {
    this.romPath = romPath;
  }

  public static async ensureInstalled(onStatus?: (msg: string) => void): Promise<{ ok: boolean; error?: string; biosReady?: boolean }> {
    const invoke = getTauriInvoke();
    if (!invoke) return { ok: false, error: 'Native Rust app (mrtcade-rust.exe) required for in-process LRPS2.' };
    try {
      const st = await invoke('lrps2_status');
      if (st?.installed) return { ok: true, biosReady: Boolean(st.biosReady) };
      onStatus?.('Downloading native in-process PS2 core (pcsx2_libretro.dll · ~9 MB)…');
      const inst = await invoke('lrps2_install');
      if (!inst?.ok) return { ok: false, error: String(inst?.error || 'Could not install LRPS2 core.') };
      const st2 = await invoke('lrps2_status');
      return { ok: true, biosReady: Boolean(st2?.biosReady) };
    } catch (e: any) {
      return { ok: false, error: String(e?.message || e) };
    }
  }

  public async loadRom(_rom: RomInfo): Promise<void> {
    const invoke = getTauriInvoke();
    if (!invoke) throw new Error('Native Rust app required for in-process PS2.');
    if (!this.romPath) throw new Error('PS2 ROM path is missing.');
    const res = await invoke('lrps2_start', { romPath: this.romPath });
    if (!res?.ok) throw new Error(String(res?.error || 'LRPS2 failed to start.'));
    this.active = true;
    this.lastSeq = 0;
    this.setVolume(this.volume);
  }

  public stepFrame(_p1Mask: number, p2Mask: number, render: boolean, _mouse?: MouseFrameState): void {
    if (!this.active) return;
    const invoke = getTauriInvoke();
    if (!invoke) return;

    // PS2 uses controller-only input (keyboard disabled for PS2 gameplay)
    const quantize = (v: number): number => {
      if (!Number.isFinite(v) || Math.abs(v) < 0.12) return 0;
      return Math.max(-32767, Math.min(32767, Math.round(v * 32767)));
    };
    let padMask = 0;
    let lx = 0;
    let ly = 0;
    let rx = 0;
    let ry = 0;
    try {
      const pads = typeof navigator.getGamepads === 'function' ? navigator.getGamepads() : null;
      const gp = pads ? Array.from(pads).find((p): p is Gamepad => Boolean(p && p.connected)) : undefined;
      if (!gp) {
        this.padReconnectAt = 0;
        if (!this.pausedForNoPad) {
          this.pausedForNoPad = true;
          this.p1Mask = 0;
          this.p1Lx = 0;
          this.p1Ly = 0;
          this.p1Rx = 0;
          this.p1Ry = 0;
          void invoke('lrps2_set_input', { p1Mask: 0, p2Mask, p1Lx: 0, p1Ly: 0, p1Rx: 0, p1Ry: 0 }).catch(() => {});
          void invoke('lrps2_set_paused', { paused: true }).catch(() => {});
        }
        return;
      }
      if (this.pausedForNoPad) {
        const now = performance.now();
        if (this.padReconnectAt === 0) {
          this.padReconnectAt = now;
          return;
        }
        if (now - this.padReconnectAt < 400) {
          return;
        }
        this.pausedForNoPad = false;
        this.padReconnectAt = 0;
        void invoke('lrps2_set_paused', { paused: false }).catch(() => {});
      }
      if (gp) {
        const pressed = (i: number) => Boolean(gp.buttons?.[i]?.pressed || (gp.buttons?.[i]?.value ?? 0) > 0.35);
        if (pressed(0)) padMask |= 1;      // Cross / A -> RETRO B
        if (pressed(2)) padMask |= 2;      // Square / X -> RETRO Y
        if (pressed(8)) padMask |= 4;      // Select / Share
        if (pressed(9)) padMask |= 8;      // Start / Options
        if (pressed(12)) padMask |= 16;    // D-Pad Up
        if (pressed(13)) padMask |= 32;    // D-Pad Down
        if (pressed(14)) padMask |= 64;    // D-Pad Left
        if (pressed(15)) padMask |= 128;   // D-Pad Right
        if (pressed(1)) padMask |= 256;    // Circle / B -> RETRO A
        if (pressed(3)) padMask |= 512;    // Triangle / Y -> RETRO X
        if (pressed(4)) padMask |= 1024;   // L1
        if (pressed(5)) padMask |= 2048;   // R1
        if (pressed(6)) padMask |= 4096;   // L2
        if (pressed(7)) padMask |= 8192;   // R2
        if (pressed(10)) padMask |= 16384; // L3
        if (pressed(11)) padMask |= 32768; // R3
        if (gp.axes) {
          lx = quantize(gp.axes[0] ?? 0);
          ly = quantize(gp.axes[1] ?? 0);
          rx = quantize(gp.axes[2] ?? 0);
          ry = quantize(gp.axes[3] ?? 0);
        }
      }
    } catch { }

    if (
      padMask !== this.p1Mask ||
      p2Mask !== this.p2Mask ||
      lx !== this.p1Lx ||
      ly !== this.p1Ly ||
      rx !== this.p1Rx ||
      ry !== this.p1Ry
    ) {
      this.p1Mask = padMask;
      this.p2Mask = p2Mask;
      this.p1Lx = lx;
      this.p1Ly = ly;
      this.p1Rx = rx;
      this.p1Ry = ry;
      void invoke('lrps2_set_input', {
        p1Mask: padMask,
        p2Mask,
        p1Lx: lx,
        p1Ly: ly,
        p1Rx: rx,
        p1Ry: ry,
      }).catch(() => {});
    }

    if (!render || this.pollInFlight || !this.canvas || !this.ctx) return;
    this.pollInFlight = true;
    void invoke('lrps2_poll_frame', { lastSeq: this.lastSeq })
      .then((buf: ArrayBuffer | number[] | Uint8Array) => {
        if (!this.active || !this.canvas || !this.ctx || !buf) return;
        const u8 =
          buf instanceof Uint8Array
            ? buf
            : buf instanceof ArrayBuffer
              ? new Uint8Array(buf)
              : Array.isArray(buf)
                ? new Uint8Array(buf)
                : null;
        if (!u8 || u8.byteLength < 12) return;
        const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
        const seq = dv.getUint32(0, true);
        const w = dv.getUint32(4, true);
        const h = dv.getUint32(8, true);
        if (seq === this.lastSeq || w < 64 || h < 64 || u8.byteLength < 12 + w * h * 4) return;
        this.lastSeq = seq;
        if (this.canvas.width !== w || this.canvas.height !== h) {
          this.canvas.width = w;
          this.canvas.height = h;
          this.imageData = this.ctx.createImageData(w, h);
        }
        if (!this.imageData) this.imageData = this.ctx.createImageData(w, h);
        this.imageData.data.set(u8.subarray(12, 12 + w * h * 4));
        this.ctx.putImageData(this.imageData, 0, 0);
      })
      .catch(() => {})
      .finally(() => {
        this.pollInFlight = false;
      });
  }

  public setVolume(volume: number): void {
    this.volume = Math.max(0, Math.min(1, volume));
    const invoke = getTauriInvoke();
    if (!invoke) return;
    const pct = Math.round(this.volume * 100);
    void invoke('lrps2_set_volume', { volumePct: pct, muted: pct === 0 }).catch(() => {});
  }

  public saveStateSync(): Uint8Array {
    return new Uint8Array(0);
  }

  public loadStateSync(_state: Uint8Array | string): void {}

  public async saveStateAsync(): Promise<Uint8Array> {
    const invoke = getTauriInvoke();
    if (!invoke || !this.active) return new Uint8Array(0);
    const res = await invoke('lrps2_save_state');
    if (!res?.ok || !res.b64) return new Uint8Array(0);
    const bin = atob(String(res.b64));
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }

  public async loadStateAsync(state: Uint8Array): Promise<void> {
    const invoke = getTauriInvoke();
    if (!invoke || !this.active || !state.byteLength) return;
    await invoke('lrps2_load_state', { bytes: Array.from(state) });
  }

  public getStateChecksum(): number {
    return this.lastSeq >>> 0;
  }

  public reset(): void {
    const invoke = getTauriInvoke();
    if (invoke && this.active) void invoke('lrps2_reset').catch(() => {});
  }

  public destroy(): void {
    this.active = false;
    const invoke = getTauriInvoke();
    if (invoke) void invoke('lrps2_stop').catch(() => {});
  }
}

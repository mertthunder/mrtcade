import type { EmulatorCore, MouseFrameState, RomInfo } from '../types';
import { getPhysicalGamepads, startNativeGamepadBridge } from '../input/native-gamepad-bridge';

function getTauriInvoke(): ((cmd: string, args?: Record<string, any>) => Promise<any>) | null {
  const fn = (window as any).__TAURI_INTERNALS__?.invoke;
  return typeof fn === 'function' ? fn : null;
}

interface PortPadCache {
  mask: number;
  lx: number;
  ly: number;
  rx: number;
  ry: number;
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
  private portCache: PortPadCache[] = [
    { mask: 0, lx: 0, ly: 0, rx: 0, ry: 0 },
    { mask: 0, lx: 0, ly: 0, rx: 0, ry: 0 },
    { mask: 0, lx: 0, ly: 0, rx: 0, ry: 0 },
    { mask: 0, lx: 0, ly: 0, rx: 0, ry: 0 },
  ];
  private volume = 0.8;
  private romPath = '';
  private pausedForNoPad = false;
  private padReconnectAt = 0;
  private missingPadTicks = 0;
  private pollTimer: number | null = null;
  private emuFps = 60;
  private presentFps = 60;
  private presentFrameCount = 0;
  private presentFpsWinStart = 0;

  // WebRTC Host-Stream audio tap (stereo PCM from LRPS2 -> MediaStreamDestination)
  private streamAudioCtx: AudioContext | null = null;
  private streamAudioDest: MediaStreamAudioDestinationNode | null = null;
  private streamAudioTimer: number | null = null;
  private streamAudioNextTime = 0;
  private streamAudioPollInFlight = false;

  public async init(canvas: HTMLCanvasElement): Promise<void> {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d', { alpha: false });
    startNativeGamepadBridge();
  }

  public getRealFps(): number | null {
    if (!this.active) return null;
    if (this.pausedForNoPad) return 0;
    return Math.max(0, Math.round(Math.min(this.emuFps, this.presentFps)));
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
    startNativeGamepadBridge();
    const res = await invoke('lrps2_start', { romPath: this.romPath });
    if (!res?.ok) throw new Error(String(res?.error || 'LRPS2 failed to start.'));
    this.active = true;
    this.lastSeq = 0;
    this.pausedForNoPad = false;
    this.padReconnectAt = 0;
    this.missingPadTicks = 0;
    this.emuFps = 60;
    this.presentFps = 60;
    this.presentFrameCount = 0;
    this.presentFpsWinStart = performance.now();
    this.setVolume(this.volume);
    void invoke('lrps2_set_paused', { paused: false }).catch(() => {});
    this.startFramePollLoop();
  }

  private startFramePollLoop(): void {
    if (this.pollTimer !== null) {
      clearTimeout(this.pollTimer);
      this.pollTimer = null;
    }
    const invoke = getTauriInvoke();
    if (!invoke) return;

    const scheduleNext = (delayMs: number) => {
      if (!this.active) return;
      this.pollTimer = window.setTimeout(() => {
        void pollOnce();
      }, delayMs);
    };

    const pollOnce = async () => {
      if (!this.active) return;
      if (this.pausedForNoPad || !this.canvas || !this.ctx) {
        scheduleNext(100);
        return;
      }
      let gotFrame = false;
      try {
        const buf: ArrayBuffer | number[] | Uint8Array = await invoke('lrps2_poll_frame', { lastSeq: this.lastSeq });
        if (!this.active || !this.canvas || !this.ctx || !buf) {
          scheduleNext(16);
          return;
        }
        const u8 =
          buf instanceof Uint8Array
            ? buf
            : buf instanceof ArrayBuffer
              ? new Uint8Array(buf)
              : Array.isArray(buf)
                ? new Uint8Array(buf)
                : null;
        if (u8 && u8.byteLength >= 16) {
          const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
          const seq = dv.getUint32(0, true);
          const w = dv.getUint32(4, true);
          const h = dv.getUint32(8, true);
          const emuFpsX10 = dv.getUint32(12, true);
          if (emuFpsX10 > 0 && emuFpsX10 <= 1200) {
            this.emuFps = emuFpsX10 / 10;
          }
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
            gotFrame = true;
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
      scheduleNext(gotFrame ? 1 : 4);
    };

    scheduleNext(4);
  }

  /**
   * Direct Port 2 / 3 / 4 input injection for WAN Host-Stream netplay (zero clobbering of P1!).
   * `port`: 1 = Player 2, 2 = Player 3, 3 = Player 4.
   */
  public setRemotePortInput(port: number, mask: number, lx = 0, ly = 0, rx = 0, ry = 0): void {
    if (!this.active) return;
    const p = Math.max(1, Math.min(3, Math.floor(port)));
    const c = this.portCache[p];
    const clx = Math.max(-32767, Math.min(32767, Math.round(lx)));
    const cly = Math.max(-32767, Math.min(32767, Math.round(ly)));
    const crx = Math.max(-32767, Math.min(32767, Math.round(rx)));
    const cry = Math.max(-32767, Math.min(32767, Math.round(ry)));
    if (c.mask === mask && c.lx === clx && c.ly === cly && c.rx === crx && c.ry === cry) return;
    c.mask = mask;
    c.lx = clx;
    c.ly = cly;
    c.rx = crx;
    c.ry = cry;
    const invoke = getTauriInvoke();
    if (!invoke) return;
    void invoke('lrps2_set_port_input', {
      port: p,
      mask,
      lx: clx,
      ly: cly,
      rx: crx,
      ry: cry,
    }).catch(() => {});
  }

  /**
   * Captures a live 60fps WebRTC MediaStream (video from #emu-canvas + live stereo PCM game audio from LRPS2)
   * with ZERO Windows permission dialogs!
   */
  public captureHostMediaStream(fps = 60): MediaStream | null {
    if (!this.canvas || typeof (this.canvas as any).captureStream !== 'function') return null;
    this.stopHostMediaStream();
    const videoStream = (this.canvas as any).captureStream(Math.max(24, Math.min(60, fps))) as MediaStream;
    const invoke = getTauriInvoke();
    if (invoke && typeof AudioContext !== 'undefined') {
      try {
        const ctx = new AudioContext({ sampleRate: 48000 });
        const dest = ctx.createMediaStreamDestination();
        this.streamAudioCtx = ctx;
        this.streamAudioDest = dest;
        this.streamAudioNextTime = 0;
        void invoke('lrps2_set_stream_audio', { enabled: true }).catch(() => {});
        this.streamAudioTimer = window.setInterval(() => {
          if (!this.active || !this.streamAudioCtx || !this.streamAudioDest || this.streamAudioPollInFlight) return;
          this.streamAudioPollInFlight = true;
          void invoke('lrps2_poll_audio')
            .then((buf: ArrayBuffer | number[] | Uint8Array) => {
              if (!this.active || !this.streamAudioCtx || !this.streamAudioDest || !buf) return;
              const u8 =
                buf instanceof Uint8Array
                  ? buf
                  : buf instanceof ArrayBuffer
                    ? new Uint8Array(buf)
                    : Array.isArray(buf)
                      ? new Uint8Array(buf)
                      : null;
              if (!u8 || u8.byteLength < 8) return;
              const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
              const rate = Math.max(22050, Math.min(96000, dv.getUint32(0, true) || 48000));
              const sampleCount = (u8.byteLength - 4) >>> 1;
              const frames = sampleCount >>> 1;
              if (frames < 16) return;
              const ab = this.streamAudioCtx.createBuffer(2, frames, rate);
              const chL = ab.getChannelData(0);
              const chR = ab.getChannelData(1);
              for (let i = 0; i < frames; i++) {
                chL[i] = dv.getInt16(4 + i * 4, true) / 32768;
                chR[i] = dv.getInt16(4 + i * 4 + 2, true) / 32768;
              }
              const src = this.streamAudioCtx.createBufferSource();
              src.buffer = ab;
              src.connect(this.streamAudioDest);
              const now = this.streamAudioCtx.currentTime;
              if (this.streamAudioNextTime < now || this.streamAudioNextTime - now > 0.22) {
                this.streamAudioNextTime = now + 0.025;
              }
              src.start(this.streamAudioNextTime);
              this.streamAudioNextTime += ab.duration;
            })
            .catch(() => {})
            .finally(() => {
              this.streamAudioPollInFlight = false;
            });
        }, 25);
        for (const t of dest.stream.getAudioTracks()) {
          videoStream.addTrack(t);
        }
      } catch {}
    }
    return videoStream;
  }

  public stopHostMediaStream(): void {
    if (this.streamAudioTimer !== null) {
      clearInterval(this.streamAudioTimer);
      this.streamAudioTimer = null;
    }
    this.streamAudioPollInFlight = false;
    const invoke = getTauriInvoke();
    if (invoke) void invoke('lrps2_set_stream_audio', { enabled: false }).catch(() => {});
    if (this.streamAudioCtx) {
      try { void this.streamAudioCtx.close(); } catch {}
      this.streamAudioCtx = null;
    }
    this.streamAudioDest = null;
    this.streamAudioNextTime = 0;
  }

  public stepFrame(_p1Mask: number, _p2Mask: number, _render: boolean, _mouse?: MouseFrameState): void {
    if (!this.active) return;
    const invoke = getTauriInvoke();
    if (!invoke) return;

    // PS2 uses unified physical controller input (Windows Native HID DualSense/DS4 + XInput + browser fallback)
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
      const pads = getPhysicalGamepads();
      const gp = pads[0];
      if (!gp) {
        this.padReconnectAt = 0;
        this.missingPadTicks++;
        if (this.missingPadTicks >= 12 && !this.pausedForNoPad) {
          this.pausedForNoPad = true;
          this.portCache[0] = { mask: 0, lx: 0, ly: 0, rx: 0, ry: 0 };
          void invoke('lrps2_set_port_input', { port: 0, mask: 0, lx: 0, ly: 0, rx: 0, ry: 0 }).catch(() => {});
          void invoke('lrps2_set_paused', { paused: true }).catch(() => {});
        }
        return;
      }
      this.missingPadTicks = 0;
      if (this.pausedForNoPad) {
        const now = performance.now();
        if (this.padReconnectAt === 0) {
          this.padReconnectAt = now;
          return;
        }
        if (now - this.padReconnectAt < 300) {
          return;
        }
        this.pausedForNoPad = false;
        this.padReconnectAt = 0;
        this.presentFrameCount = 0;
        this.presentFpsWinStart = performance.now();
        void invoke('lrps2_set_paused', { paused: false }).catch(() => {});
      }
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
    } catch { }

    const p0 = this.portCache[0];
    if (padMask !== p0.mask || lx !== p0.lx || ly !== p0.ly || rx !== p0.rx || ry !== p0.ry) {
      p0.mask = padMask;
      p0.lx = lx;
      p0.ly = ly;
      p0.rx = rx;
      p0.ry = ry;
      // Only updates Port 0 so remote Port 1..3 inputs are never overwritten!
      void invoke('lrps2_set_port_input', {
        port: 0,
        mask: padMask,
        lx,
        ly,
        rx,
        ry,
      }).catch(() => {});
    }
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
    if (this.pollTimer !== null) {
      clearTimeout(this.pollTimer);
      this.pollTimer = null;
    }
    this.stopHostMediaStream();
    const invoke = getTauriInvoke();
    if (invoke) void invoke('lrps2_stop').catch(() => {});
  }
}

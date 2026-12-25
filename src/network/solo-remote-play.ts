/**
 * High-Bitrate, Ultra-Low-Latency Direct-P2P Remote Play Engine (v3.1.0).
 * - Zero PC-side AudioContext deadlock: WASAPI Loopback PCM streams directly over
 *   unreliable WebRTC DataChannel `solo-rp-audio` straight into the Tablet's unlocked AudioContext!
 * - Dual video transport:
 *   1) `direct-fast`: Single-encode JPEG frames blasted over `solo-rp-video` DataChannel -> <canvas>
 *      (eliminates the 2nd H.264 encode AND Android's H.264 B-frame decode buffer!).
 *   2) `webrtc-h264`: Constrained Baseline H.264 (profile-level-id=42e01f, zero B-frames) +
 *      canvas.captureStream(0) + explicit requestFrame() + playoutDelayHint=0.
 * - Live dynamic stream options (Resolution 540p/720p/1080p, 30/60 FPS, Bitrate, Quality, Transport, Audio).
 * - Live WebRTC path diagnostics (DIRECT LAN / DIRECT P2P / RELAY + RTT + Mbps + FPS).
 */

export interface RemotePlayPermissions {
  allowKeyboard: boolean;
  allowMouse: boolean;
  allowGamepad: boolean;
}

export interface RemotePlayStreamOptions {
  width?: number;
  height?: number;
  fps?: number;
  quality?: number;
  maxBitrate?: number;
  transport?: 'direct-fast' | 'webrtc-h264';
  audioEnabled?: boolean;
}

export interface RemotePlayRumblePacket {
  kind: 'rumble';
  strong: number;
  weak: number;
  durationMs: number;
}

/** Triggers dual-rumble feedback on connected Web/Desktop controllers (and Android helper if provided). */
export function triggerClientControllerRumble(
  strong = 0.7,
  weak = 0.4,
  durationMs = 120,
  androidFallback?: (s: number, w: number, ms: number) => Promise<boolean>
): void {
  const s = Math.max(0, Math.min(1, strong));
  const w = Math.max(0, Math.min(1, weak));
  const ms = Math.max(15, Math.min(2000, Math.round(durationMs)));
  let fired = false;
  try {
    const pads = typeof navigator?.getGamepads === 'function' ? navigator.getGamepads() : [];
    for (const pad of pads) {
      const act = (pad as any)?.vibrationActuator;
      if (pad?.connected && act && typeof act.playEffect === 'function') {
        void act.playEffect('dual-rumble', {
          duration: ms,
          strongMagnitude: s,
          weakMagnitude: w,
          startDelay: 0,
        }).catch(() => {});
        fired = true;
      }
    }
  } catch {}
  if (!fired && androidFallback) {
    void androidFallback(s, w, ms).catch(() => {});
  }
}

export interface RemotePlayInputPacket {
  kind: 'key' | 'mouse' | 'scroll' | 'pad' | 'pad_unplug' | 'rumble';
  strong?: number;
  weak?: number;
  durationMs?: number;
  padType?: 'xbox' | 'ds4' | 'dualsense';
  code?: string;
  vk?: number;
  down?: boolean;
  action?: 'move' | 'down' | 'up' | 'delta';
  nx?: number;
  ny?: number;
  dx?: number;
  dy?: number;
  btn?: number;
  delta?: number;
  buttons?: number;
  lt?: number;
  rt?: number;
  lx?: number;
  ly?: number;
  rx?: number;
  ry?: number;
  data?: any;
}

export async function getNativePadDriverStatus(): Promise<{ vigemInstalled: boolean; plugged: boolean }> {
  const tauriInvoke = getTauriInvoke();
  if (tauriInvoke) {
    try {
      const r = await tauriInvoke('remote_pad_status');
      return { vigemInstalled: Boolean(r?.vigemInstalled), plugged: Boolean(r?.plugged) };
    } catch {
      return { vigemInstalled: false, plugged: false };
    }
  }
  if (isPortableExeHost()) {
    try {
      const res = await fetch('/api/remote-pad-status', { cache: 'no-store' });
      if (res.ok) {
        const d = await res.json();
        return { vigemInstalled: Boolean(d?.vigemInstalled), plugged: Boolean(d?.plugged) };
      }
    } catch {}
  }
  return { vigemInstalled: false, plugged: false };
}

export interface RemotePlayLiveStats {
  path: 'DIRECT LAN' | 'DIRECT P2P' | 'RELAY' | 'CONNECTING';
  rttMs: number;
  fps: number;
  kbps: number;
  mode?: 'DIRECT' | 'H264';
}

function getTauriInvoke(): ((cmd: string, args?: Record<string, any>) => Promise<any>) | null {
  const w = window as any;
  if (typeof w?.__TAURI__?.core?.invoke === 'function') return w.__TAURI__.core.invoke;
  if (typeof w?.__TAURI_INTERNALS__?.invoke === 'function') return w.__TAURI_INTERNALS__.invoke;
  return null;
}

export function isPortableExeHost(): boolean {
  try {
    const params = new URLSearchParams(window.location.search);
    const m = params.get('mode');
    return m === 'exe' || m === 'web';
  } catch {
    return false;
  }
}

export function canNativeCapture(): boolean {
  return Boolean(getTauriInvoke() || isPortableExeHost());
}

export function filterIceServers(
  iceServers: RTCIceServer[] = [{ urls: 'stun:stun.l.google.com:19302' }],
  directP2POnly = false
): RTCIceServer[] {
  const base = iceServers.length ? iceServers : [{ urls: 'stun:stun.l.google.com:19302' }];
  if (!directP2POnly) return base;
  const filtered: RTCIceServer[] = [];
  for (const s of base) {
    const urls = Array.isArray(s.urls) ? s.urls : [s.urls];
    const stunOnly = urls.filter((u) => typeof u === 'string' && /^stun:/i.test(u));
    if (stunOnly.length) filtered.push({ ...s, urls: stunOnly });
  }
  return filtered.length ? filtered : [{ urls: 'stun:stun.l.google.com:19302' }];
}

function boostVideoSdpBitrate(sdp: string, maxKbps: number): string {
  if (!sdp) return sdp;
  const startKbps = Math.min(maxKbps, Math.max(2500, Math.round(maxKbps * 0.65)));
  const minKbps = Math.min(startKbps, 1500);
  const lines = sdp.split('\r\n');
  const out: string[] = [];
  let inVideo = false;
  let injectedB = false;

  for (let i = 0; i < lines.length; i++) {
    let line = lines[i];
    if (line.startsWith('m=video ')) {
      inVideo = true;
      injectedB = false;
      out.push(line);
      continue;
    }
    if (line.startsWith('m=')) {
      inVideo = false;
    }
    if (inVideo && line.startsWith('b=AS:')) {
      out.push(`b=AS:${maxKbps}`);
      injectedB = true;
      continue;
    }
    if (inVideo && line.startsWith('c=') && !injectedB) {
      out.push(line);
      out.push(`b=AS:${maxKbps}`);
      injectedB = true;
      continue;
    }
    if (inVideo && line.startsWith('a=fmtp:') && !line.includes('x-google-start-bitrate')) {
      line += `;x-google-min-bitrate=${minKbps};x-google-start-bitrate=${startKbps};x-google-max-bitrate=${maxKbps}`;
    }
    out.push(line);
  }
  return out.join('\r\n');
}

/** Prefer Constrained Baseline H.264 (42e0xx = zero B-frames) first for lowest latency. */
function preferH264Codec(pc: RTCPeerConnection): void {
  try {
    const caps = (RTCRtpSender as any).getCapabilities?.('video');
    if (!caps?.codecs?.length) return;
    const baseline = caps.codecs.filter(
      (c: any) => /video\/H264/i.test(c.mimeType) && /profile-level-id=42e0/i.test(String(c.sdpFmtpLine || ''))
    );
    const otherH264 = caps.codecs.filter(
      (c: any) => /video\/H264/i.test(c.mimeType) && !/profile-level-id=42e0/i.test(String(c.sdpFmtpLine || ''))
    );
    const rest = caps.codecs.filter((c: any) => !/video\/H264/i.test(c.mimeType));
    if (!baseline.length && !otherH264.length) return;
    for (const tr of pc.getTransceivers()) {
      if (tr.sender?.track?.kind === 'video' && typeof tr.setCodecPreferences === 'function') {
        tr.setCodecPreferences([...baseline, ...otherH264, ...rest]);
      }
    }
  } catch {}
}

export function codeToWinVk(code: string): number {
  if (!code) return 0;
  if (code.startsWith('Key') && code.length === 4) {
    return code.charCodeAt(3);
  }
  if (code.startsWith('Digit') && code.length === 6) {
    return code.charCodeAt(5);
  }
  if (code.startsWith('F') && code.length >= 2 && code.length <= 3) {
    const n = Number(code.slice(1));
    if (n >= 1 && n <= 12) return 0x6f + n;
  }
  const map: Record<string, number> = {
    Space: 0x20,
    Enter: 0x0d,
    NumpadEnter: 0x0d,
    Escape: 0x1b,
    Backspace: 0x08,
    Tab: 0x09,
    ShiftLeft: 0xa0,
    ShiftRight: 0xa1,
    ControlLeft: 0xa2,
    ControlRight: 0xa3,
    AltLeft: 0xa4,
    AltRight: 0xa5,
    ArrowLeft: 0x25,
    ArrowUp: 0x26,
    ArrowRight: 0x27,
    ArrowDown: 0x28,
    Insert: 0x2d,
    Delete: 0x2e,
    Home: 0x24,
    End: 0x23,
    PageUp: 0x21,
    PageDown: 0x22,
    Minus: 0xbd,
    Equal: 0xbb,
    BracketLeft: 0xdb,
    BracketRight: 0xdd,
    Backslash: 0xdc,
    Semicolon: 0xba,
    Quote: 0xde,
    Comma: 0xbc,
    Period: 0xbe,
    Slash: 0xbf,
    Backquote: 0xc0,
  };
  return map[code] || 0;
}

export function injectWindowsInput(pkt: RemotePlayInputPacket): void {
  const vk = pkt.vk || (pkt.code ? codeToWinVk(pkt.code) : 0);
  const tauriInvoke = getTauriInvoke();
  if (tauriInvoke) {
    if (pkt.kind === 'pad') {
      tauriInvoke('remote_inject_input', {
        kind: 'pad',
        padType: pkt.padType || 'xbox',
        buttons: Math.round(pkt.buttons || 0) & 0xffff,
        lt: Math.max(0, Math.min(255, Math.round(pkt.lt || 0))),
        rt: Math.max(0, Math.min(255, Math.round(pkt.rt || 0))),
        lx: Math.max(-32768, Math.min(32767, Math.round(pkt.lx || 0))),
        ly: Math.max(-32768, Math.min(32767, Math.round(pkt.ly || 0))),
        rx: Math.max(-32768, Math.min(32767, Math.round(pkt.rx || 0))),
        ry: Math.max(-32768, Math.min(32767, Math.round(pkt.ry || 0))),
      }).catch(() => {});
    } else if (pkt.kind === 'pad_unplug') {
      tauriInvoke('remote_inject_input', { kind: 'pad_unplug' }).catch(() => {});
    } else if (pkt.kind === 'key' && vk > 0) {
      tauriInvoke('remote_inject_input', { kind: 'key', vk, down: Boolean(pkt.down) }).catch(() => {});
    } else if (pkt.kind === 'mouse') {
      tauriInvoke('remote_inject_input', {
        kind: 'mouse',
        action: pkt.action || 'move',
        nx: typeof pkt.nx === 'number' ? pkt.nx : null,
        ny: typeof pkt.ny === 'number' ? pkt.ny : null,
        dx: typeof pkt.dx === 'number' ? Math.round(pkt.dx) : null,
        dy: typeof pkt.dy === 'number' ? Math.round(pkt.dy) : null,
        btn: typeof pkt.btn === 'number' ? pkt.btn : 0,
      }).catch(() => {});
    } else if (pkt.kind === 'scroll' && typeof pkt.delta === 'number') {
      tauriInvoke('remote_inject_input', { kind: 'scroll', delta: Math.round(pkt.delta) }).catch(() => {});
    }
    return;
  }
  if (!isPortableExeHost()) return;
  const payload: Record<string, any> = { kind: pkt.kind };
  if (pkt.kind === 'pad') {
    payload.padType = pkt.padType || 'xbox';
    payload.buttons = Math.round(pkt.buttons || 0) & 0xffff;
    payload.lt = Math.max(0, Math.min(255, Math.round(pkt.lt || 0)));
    payload.rt = Math.max(0, Math.min(255, Math.round(pkt.rt || 0)));
    payload.lx = Math.max(-32768, Math.min(32767, Math.round(pkt.lx || 0)));
    payload.ly = Math.max(-32768, Math.min(32767, Math.round(pkt.ly || 0)));
    payload.rx = Math.max(-32768, Math.min(32767, Math.round(pkt.rx || 0)));
    payload.ry = Math.max(-32768, Math.min(32767, Math.round(pkt.ry || 0)));
  } else if (pkt.kind === 'pad_unplug') {
    // no extra fields
  } else if (pkt.kind === 'key') {
    if (vk <= 0) return;
    payload.vk = vk;
    payload.down = Boolean(pkt.down);
  } else if (pkt.kind === 'mouse') {
    payload.action = pkt.action || 'move';
    if (typeof pkt.nx === 'number') payload.nx = pkt.nx;
    if (typeof pkt.ny === 'number') payload.ny = pkt.ny;
    if (typeof pkt.dx === 'number') payload.dx = Math.round(pkt.dx);
    if (typeof pkt.dy === 'number') payload.dy = Math.round(pkt.dy);
    if (typeof pkt.btn === 'number') payload.btn = pkt.btn;
  } else if (pkt.kind === 'scroll') {
    if (typeof pkt.delta !== 'number') return;
    payload.delta = Math.round(pkt.delta);
  } else {
    return;
  }
  fetch('/api/remote-input', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  }).catch(() => {});
}

export class SoloRemotePlayHost {
  private stream: MediaStream | null = null;
  private pc: RTCPeerConnection | null = null;
  private inputChannel: RTCDataChannel | null = null;
  private audioChannel: RTCDataChannel | null = null;
  private videoChannel: RTCDataChannel | null = null;
  private nativeLoopActive = false;
  private targetWidth = 1280;
  private targetHeight = 720;
  private targetFps = 60;
  private targetQuality = 72;
  private targetBitrate = 6_000_000;
  private transportMode: 'direct-fast' | 'webrtc-h264' = 'direct-fast';
  private audioEnabled = true;
  private directFrameSeq = 0;

  public captureKind: 'none' | 'native' | 'display' | 'canvas' = 'none';
  public permissions: RemotePlayPermissions = {
    allowKeyboard: true,
    allowMouse: true,
    allowGamepad: true,
  };
  public onGuestInput?: (pkt: RemotePlayInputPacket) => void;
  public onIceCandidate?: (cand: RTCIceCandidateInit) => void;
  public onStateChange?: (state: 'idle' | 'streaming' | 'stopped') => void;
  public onClientConnected?: () => void;
  public onClientDisconnected?: () => void;

  public get hasStream(): boolean {
    return Boolean(this.stream && this.stream.getTracks().some((t) => t.readyState === 'live'));
  }

  /** Dynamically adjust resolution, FPS, JPEG quality, bitrate, transport, or audio mid-stream! */
  public setStreamOptions(opts: RemotePlayStreamOptions): void {
    if (typeof opts.width === 'number' && opts.width >= 320) this.targetWidth = Math.round(opts.width);
    if (typeof opts.height === 'number' && opts.height >= 240) this.targetHeight = Math.round(opts.height);
    if (typeof opts.fps === 'number') this.targetFps = Math.max(15, Math.min(60, Math.round(opts.fps)));
    if (typeof opts.quality === 'number') this.targetQuality = Math.max(40, Math.min(92, Math.round(opts.quality)));
    if (typeof opts.maxBitrate === 'number' && opts.maxBitrate >= 1_000_000) this.targetBitrate = Math.round(opts.maxBitrate);
    if (opts.transport === 'direct-fast' || opts.transport === 'webrtc-h264') this.transportMode = opts.transport;
    if (typeof opts.audioEnabled === 'boolean') this.audioEnabled = opts.audioEnabled;

    // Live-update WebRTC H.264 sender bitrate/framerate if active
    if (this.pc) {
      for (const sender of this.pc.getSenders()) {
        if (sender.track?.kind === 'video') {
          try {
            const p = sender.getParameters();
            if (!p.encodings || !p.encodings.length) p.encodings = [{}];
            p.encodings[0].maxBitrate = this.targetBitrate;
            p.encodings[0].maxFramerate = this.targetFps;
            void sender.setParameters(p);
          } catch {}
        }
      }
    }
  }

  private sendDirectJpegFrame(jpegBytes: Uint8Array): void {
    const vc = this.videoChannel;
    if (!vc || vc.readyState !== 'open') return;
    // Drop frame immediately if SCTP queue has backlog (>160 KB) so latency NEVER piles up!
    if (vc.bufferedAmount > 160 * 1024) return;
    const CHUNK = 14000;
    const total = Math.ceil(jpegBytes.byteLength / CHUNK);
    if (total <= 0 || total > 64) return;
    const fid = (++this.directFrameSeq) >>> 0;
    for (let idx = 0; idx < total; idx++) {
      const start = idx * CHUNK;
      const end = Math.min(start + CHUNK, jpegBytes.byteLength);
      const slice = jpegBytes.subarray(start, end);
      const pkt = new Uint8Array(8 + slice.byteLength);
      const dv = new DataView(pkt.buffer);
      dv.setUint32(0, fid, true);
      dv.setUint16(4, idx, true);
      dv.setUint16(6, total, true);
      pkt.set(slice, 8);
      try { vc.send(pkt); } catch { break; }
    }
  }

  private sendRawAudioPcm(buf: ArrayBuffer): void {
    const ac = this.audioChannel;
    if (!this.audioEnabled || !ac || ac.readyState !== 'open') return;
    if (ac.bufferedAmount > 64 * 1024) return;
    // Format from Rust/C#: [sampleRate u32 (0..4), channels u32 (4..8), Int16 stereo PCM (8..)]
    if (buf.byteLength <= 8) return;
    const dv = new DataView(buf);
    const sr = Math.max(8000, Math.min(192000, dv.getUint32(0, true) || 48000));
    const pcm = new Uint8Array(buf, 8);
    const MAX_PCM = 12000; // multiple of 4 bytes (stereo Int16 frame)
    for (let off = 0; off < pcm.byteLength; off += MAX_PCM) {
      const sliceLen = Math.min(MAX_PCM, pcm.byteLength - off) & ~3;
      if (sliceLen <= 0) break;
      const pkt = new Uint8Array(4 + sliceLen);
      new DataView(pkt.buffer).setUint32(0, sr, true);
      pkt.set(pcm.subarray(off, off + sliceLen), 4);
      try { ac.send(pkt); } catch { break; }
    }
  }

  /**
   * Unattended zero-popup Windows desktop capture + zero-deadlock WASAPI DataChannel audio.
   */
  public async startNativeCapture(opts: RemotePlayStreamOptions = {}): Promise<MediaStream> {
    this.stop();
    this.setStreamOptions({
      width: opts.width ?? 1280,
      height: opts.height ?? 720,
      fps: opts.fps ?? 60,
      quality: opts.quality ?? 72,
      maxBitrate: opts.maxBitrate ?? 6_000_000,
      transport: opts.transport ?? 'direct-fast',
      audioEnabled: opts.audioEnabled ?? true,
    });

    const canvas = document.createElement('canvas');
    canvas.width = this.targetWidth;
    canvas.height = this.targetHeight;
    const ctx = canvas.getContext('2d', { alpha: false, desynchronized: true });
    if (!ctx) throw new Error('Canvas 2D unavailable for native capture.');
    ctx.fillStyle = '#0e0e11';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    this.nativeLoopActive = true;
    this.captureKind = 'native';

    // Keep a lightweight MediaStream video track ready for `webrtc-h264` mode (zero overhead while idle in direct-fast)
    const stream = canvas.captureStream(0);
    const vTrack = stream.getVideoTracks()[0] as any;
    if (vTrack && 'contentHint' in vTrack) {
      try { vTrack.contentHint = 'motion'; } catch {}
    }

    const tauriInvoke = getTauriInvoke();

    // Pump raw WASAPI Loopback PCM straight to `solo-rp-audio` DataChannel (NO PC-side AudioContext!)
    const pumpAudio = async () => {
      while (this.nativeLoopActive) {
        if (this.audioEnabled && this.audioChannel && this.audioChannel.readyState === 'open') {
          try {
            let buf: ArrayBuffer | null = null;
            if (tauriInvoke) {
              const raw = await tauriInvoke('remote_capture_audio');
              buf = raw instanceof ArrayBuffer ? raw : (raw?.buffer instanceof ArrayBuffer ? raw.buffer : null);
            } else if (isPortableExeHost()) {
              const res = await fetch('/api/remote-audio', { cache: 'no-store' });
              if (res.ok) buf = await res.arrayBuffer();
            } else {
              break;
            }
            if (buf && buf.byteLength > 8 && this.nativeLoopActive) {
              this.sendRawAudioPcm(buf);
            }
          } catch {}
        }
        await new Promise((r) => setTimeout(r, 18));
      }
    };
    void pumpAudio();

    this.stream = stream;
    this.onStateChange?.('streaming');

    const pump = async () => {
      while (this.nativeLoopActive) {
        const t0 = performance.now();
        const w = this.targetWidth;
        const h = this.targetHeight;
        const q = this.targetQuality;
        const frameIntervalMs = Math.max(14, Math.floor(1000 / Math.max(15, this.targetFps)));
        const useDirect =
          this.transportMode === 'direct-fast' &&
          this.videoChannel !== null &&
          this.videoChannel.readyState === 'open';

        let drew = false;
        try {
          if (tauriInvoke) {
            const raw = await tauriInvoke('remote_capture_frame', { w, h, q });
            const buf = raw instanceof ArrayBuffer ? raw : (raw?.buffer instanceof ArrayBuffer ? raw.buffer : null);
            if (buf && buf.byteLength > 8 && this.nativeLoopActive) {
              const u8 = new Uint8Array(buf);
              if (u8[0] === 0xff && u8[1] === 0xd8) {
                if (useDirect) {
                  // Single-encode direct JPEG blast -> ZERO 2nd encode, ZERO B-frame lag!
                  this.sendDirectJpegFrame(u8);
                } else {
                  if (canvas.width !== w || canvas.height !== h) {
                    canvas.width = w;
                    canvas.height = h;
                  }
                  const bmp = await createImageBitmap(new Blob([u8], { type: 'image/jpeg' }));
                  if (this.nativeLoopActive) {
                    ctx.drawImage(bmp, 0, 0, canvas.width, canvas.height);
                    drew = true;
                  }
                  bmp.close();
                }
              }
            }
          } else if (isPortableExeHost()) {
            const res = await fetch(`/api/remote-frame?w=${w}&h=${h}&q=${q}`, { cache: 'no-store' });
            if (res.ok && this.nativeLoopActive) {
              const arr = new Uint8Array(await res.arrayBuffer());
              if (arr.byteLength > 16) {
                if (useDirect) {
                  this.sendDirectJpegFrame(arr);
                } else {
                  if (canvas.width !== w || canvas.height !== h) {
                    canvas.width = w;
                    canvas.height = h;
                  }
                  const bmp = await createImageBitmap(new Blob([arr], { type: 'image/jpeg' }));
                  if (this.nativeLoopActive) {
                    ctx.drawImage(bmp, 0, 0, canvas.width, canvas.height);
                    drew = true;
                  }
                  bmp.close();
                }
              }
            }
          } else {
            break;
          }
        } catch {
          await new Promise((r) => setTimeout(r, 50));
        }

        if (drew && vTrack && typeof vTrack.requestFrame === 'function') {
          try { vTrack.requestFrame(); } catch {}
        }
        const elapsed = performance.now() - t0;
        const wait = frameIntervalMs - elapsed;
        if (wait > 2) {
          await new Promise((r) => setTimeout(r, wait));
        }
      }
    };
    void pump();
    return stream;
  }

  public startCanvasStream(canvasEl: HTMLCanvasElement, fps = 60): MediaStream {
    this.stop();
    this.targetFps = fps;
    this.targetBitrate = 6_000_000;
    this.transportMode = 'webrtc-h264';
    const stream = canvasEl.captureStream(fps);
    this.stream = stream;
    this.captureKind = 'canvas';
    this.onStateChange?.('streaming');
    return stream;
  }

  public async startCapture(opts: { fps?: number; includeAudio?: boolean } = {}): Promise<MediaStream> {
    this.stop();
    const fps = opts.fps ?? 60;
    this.targetFps = fps;
    this.targetBitrate = 10_000_000;
    this.transportMode = 'webrtc-h264';
    const stream = await navigator.mediaDevices.getDisplayMedia({
      video: { frameRate: { ideal: fps, max: fps } },
      audio: opts.includeAudio !== false,
    });
    this.stream = stream;
    this.captureKind = 'display';
    const vTrack = stream.getVideoTracks()[0];
    if (vTrack) {
      vTrack.onended = () => this.stop();
      if ('contentHint' in vTrack) {
        try { (vTrack as any).contentHint = 'motion'; } catch {}
      }
    }
    this.onStateChange?.('streaming');
    return stream;
  }

  public async createOffer(
    iceServers: RTCIceServer[] = [{ urls: 'stun:stun.l.google.com:19302' }],
    opts: { directP2POnly?: boolean } = {}
  ): Promise<string> {
    if (!this.stream) throw new Error('Start capture before creating Remote Play offer.');
    this.closePeer();
    const pc = new RTCPeerConnection({
      iceServers: filterIceServers(iceServers, opts.directP2POnly),
      iceTransportPolicy: 'all',
      bundlePolicy: 'max-bundle',
      rtcpMuxPolicy: 'require',
      iceCandidatePoolSize: 2,
    });
    this.pc = pc;
    pc.onicecandidate = (ev) => {
      if (ev.candidate) this.onIceCandidate?.(ev.candidate.toJSON());
    };
    pc.onconnectionstatechange = () => {
      if (pc.connectionState === 'connected') this.onClientConnected?.();
      else if (pc.connectionState === 'disconnected' || pc.connectionState === 'failed' || pc.connectionState === 'closed') {
        this.onClientDisconnected?.();
      }
    };
    for (const track of this.stream.getTracks()) {
      const sender = pc.addTrack(track, this.stream);
      if (track.kind === 'video') {
        try {
          const p = sender.getParameters();
          if (!p.encodings || !p.encodings.length) p.encodings = [{}];
          p.encodings[0].maxBitrate = this.targetBitrate;
          p.encodings[0].maxFramerate = this.targetFps;
          (p.encodings[0] as any).priority = 'high';
          (p.encodings[0] as any).networkPriority = 'high';
          p.degradationPreference = 'maintain-framerate';
          await sender.setParameters(p);
        } catch {}
      }
    }
    preferH264Codec(pc);

    // 1) Low-latency input channel
    const dc = pc.createDataChannel('solo-rp-input', { ordered: false, maxRetransmits: 0 });
    this.inputChannel = dc;
    dc.onmessage = (ev) => {
      try {
        const pkt = JSON.parse(String(ev.data)) as RemotePlayInputPacket;
        if (pkt.kind === 'key' && !this.permissions.allowKeyboard) return;
        if ((pkt.kind === 'mouse' || pkt.kind === 'scroll') && !this.permissions.allowMouse) return;
        if (pkt.kind === 'pad' && !this.permissions.allowGamepad) return;
        if (this.onGuestInput) {
          this.onGuestInput(pkt);
        } else {
          injectWindowsInput(pkt);
        }
      } catch {}
    };

    // 2) Zero-deadlock WASAPI PCM audio channel
    const ac = pc.createDataChannel('solo-rp-audio', { ordered: false, maxRetransmits: 0 });
    ac.binaryType = 'arraybuffer';
    this.audioChannel = ac;

    // 3) Ultra-low-latency direct JPEG video channel
    const vc = pc.createDataChannel('solo-rp-video', { ordered: false, maxRetransmits: 0 });
    vc.binaryType = 'arraybuffer';
    this.videoChannel = vc;

    const offer = await pc.createOffer();
    const boostedSdp = boostVideoSdpBitrate(offer.sdp || '', Math.round(this.targetBitrate / 1000));
    await pc.setLocalDescription({ type: 'offer', sdp: boostedSdp });
    return pc.localDescription?.sdp || boostedSdp;
  }

  public async acceptAnswer(sdp: string): Promise<void> {
    if (!this.pc) return;
    await this.pc.setRemoteDescription({ type: 'answer', sdp });
  }

  public async addIceCandidate(candidate: RTCIceCandidateInit): Promise<void> {
    if (!this.pc) return;
    try { await this.pc.addIceCandidate(candidate); } catch {}
  }

  public closePeer(): void {
    injectWindowsInput({ kind: 'pad_unplug' });
    if (this.inputChannel) { try { this.inputChannel.close(); } catch {} this.inputChannel = null; }
    if (this.audioChannel) { try { this.audioChannel.close(); } catch {} this.audioChannel = null; }
    if (this.videoChannel) { try { this.videoChannel.close(); } catch {} this.videoChannel = null; }
    if (this.pc) { try { this.pc.close(); } catch {} this.pc = null; }
  }

  public stop(): void {
    this.nativeLoopActive = false;
    this.captureKind = 'none';
    this.closePeer();
    if (this.stream) {
      for (const t of this.stream.getTracks()) { try { t.stop(); } catch {} }
      this.stream = null;
    }
    this.onStateChange?.('stopped');
  }
}

export class SoloRemotePlayClient {
  private pc: RTCPeerConnection | null = null;
  private inputChannel: RTCDataChannel | null = null;
  private audioChannel: RTCDataChannel | null = null;
  private videoChannel: RTCDataChannel | null = null;
  private audioCtx: AudioContext | null = null;
  private audioGain: GainNode | null = null;
  private nextAudioTime = 0;
  private audioVolume = 1;
  private audioMuted = false;

  // Direct JPEG frame reassembly (always keeps only newest frameId for zero latency buildup!)
  private curFrameId = 0;
  private curFrameTotal = 0;
  private curFrameGot = 0;
  private curFrameChunks: (Uint8Array | null)[] = [];
  private directFramesInWindow = 0;
  private directBytesInWindow = 0;
  private directWindowStart = 0;
  private directLastFps = 0;
  private directLastKbps = 0;
  private directLastFrameAt = 0;

  private lastBytes = 0;
  private lastStatsTs = 0;
  public onStream?: (stream: MediaStream) => void;
  public onDirectFrame?: (bmp: ImageBitmap) => void;
  public onAudioPacket?: () => void;
  public onIceCandidate?: (cand: RTCIceCandidateInit) => void;
  public onStateChange?: (state: 'connecting' | 'connected' | 'disconnected') => void;

  /** Call on any user tap (Connect / Play / viewer touch) to unlock Tablet AudioContext! */
  public unlockAudio(): void {
    try {
      const ACtx = window.AudioContext || (window as any).webkitAudioContext;
      if (!ACtx) return;
      if (!this.audioCtx) {
        this.audioCtx = new ACtx({ latencyHint: 'interactive' });
        this.audioGain = this.audioCtx.createGain();
        this.audioGain.gain.value = this.audioMuted ? 0 : this.audioVolume;
        this.audioGain.connect(this.audioCtx.destination);
      }
      if (this.audioCtx.state === 'suspended') {
        void this.audioCtx.resume().catch(() => {});
      }
    } catch {}
  }

  public setAudioVolume(vol01: number): void {
    this.audioVolume = Math.max(0, Math.min(1, vol01));
    if (this.audioGain && this.audioCtx) {
      this.audioGain.gain.setValueAtTime(this.audioMuted ? 0 : this.audioVolume, this.audioCtx.currentTime);
    }
  }

  public setAudioMuted(muted: boolean): void {
    this.audioMuted = muted;
    if (this.audioGain && this.audioCtx) {
      this.audioGain.gain.setValueAtTime(this.audioMuted ? 0 : this.audioVolume, this.audioCtx.currentTime);
    }
  }

  public get isAudioMuted(): boolean {
    return this.audioMuted;
  }

  private playIncomingPcm(buf: ArrayBuffer): void {
    if (buf.byteLength <= 8) return;
    if (!this.audioCtx) this.unlockAudio();
    const ctx = this.audioCtx;
    const gain = this.audioGain;
    if (!ctx || !gain) return;
    if (ctx.state === 'suspended') {
      void ctx.resume().catch(() => {});
      return;
    }
    const dv = new DataView(buf);
    const sr = Math.max(8000, Math.min(192000, dv.getUint32(0, true) || 48000));
    const pcmBytes = buf.byteLength - 4;
    const frames = Math.floor(pcmBytes / 4);
    if (frames <= 0) return;

    const abuf = ctx.createBuffer(2, frames, sr);
    const chL = abuf.getChannelData(0);
    const chR = abuf.getChannelData(1);
    const i16 = new Int16Array(buf, 4, frames * 2);
    for (let i = 0; i < frames; i++) {
      chL[i] = i16[i * 2] / 32768;
      chR[i] = i16[i * 2 + 1] / 32768;
    }
    const src = ctx.createBufferSource();
    src.buffer = abuf;
    src.connect(gain);
    const now = ctx.currentTime;
    if (this.nextAudioTime < now || this.nextAudioTime > now + 0.14) {
      this.nextAudioTime = now + 0.025;
    }
    src.start(this.nextAudioTime);
    this.nextAudioTime += frames / sr;
    this.onAudioPacket?.();
  }

  private handleIncomingVideoChunk(buf: ArrayBuffer): void {
    if (buf.byteLength <= 8) return;
    const dv = new DataView(buf);
    const fid = dv.getUint32(0, true);
    const idx = dv.getUint16(4, true);
    const total = dv.getUint16(6, true);
    if (total === 0 || idx >= total || total > 64) return;

    this.directBytesInWindow += buf.byteLength;

    if (fid < this.curFrameId) return; // stale packet from older frame — drop immediately!
    if (fid > this.curFrameId) {
      this.curFrameId = fid;
      this.curFrameTotal = total;
      this.curFrameGot = 0;
      this.curFrameChunks = new Array(total).fill(null);
    }
    if (!this.curFrameChunks[idx]) {
      this.curFrameChunks[idx] = new Uint8Array(buf, 8);
      this.curFrameGot++;
    }
    if (this.curFrameGot === this.curFrameTotal) {
      let totalLen = 0;
      for (let i = 0; i < this.curFrameChunks.length; i++) {
        totalLen += this.curFrameChunks[i]?.byteLength || 0;
      }
      const jpeg = new Uint8Array(totalLen);
      let off = 0;
      for (let i = 0; i < this.curFrameChunks.length; i++) {
        const c = this.curFrameChunks[i];
        if (c) { jpeg.set(c, off); off += c.byteLength; }
      }
      this.curFrameChunks = [];
      this.curFrameGot = 0;

      const now = performance.now();
      this.directLastFrameAt = now;
      this.directFramesInWindow++;
      if (!this.directWindowStart) this.directWindowStart = now;
      if (now - this.directWindowStart >= 1000) {
        const dt = (now - this.directWindowStart) / 1000;
        this.directLastFps = Math.round(this.directFramesInWindow / dt);
        this.directLastKbps = Math.round((this.directBytesInWindow * 8) / (dt * 1000));
        this.directFramesInWindow = 0;
        this.directBytesInWindow = 0;
        this.directWindowStart = now;
      }

      const blob = new Blob([jpeg], { type: 'image/jpeg' });
      void createImageBitmap(blob).then((bmp) => {
        if (this.onDirectFrame) {
          this.onDirectFrame(bmp);
        } else {
          bmp.close();
        }
      }).catch(() => {});
    }
  }

  public async acceptOffer(
    sdp: string,
    iceServers: RTCIceServer[] = [{ urls: 'stun:stun.l.google.com:19302' }],
    opts: { directP2POnly?: boolean } = {}
  ): Promise<string> {
    this.stop();
    this.unlockAudio();
    this.lastBytes = 0;
    this.lastStatsTs = 0;
    this.curFrameId = 0;
    this.directLastFps = 0;
    this.directLastKbps = 0;
    this.directLastFrameAt = 0;
    this.onStateChange?.('connecting');
    const pc = new RTCPeerConnection({
      iceServers: filterIceServers(iceServers, opts.directP2POnly),
      iceTransportPolicy: 'all',
      bundlePolicy: 'max-bundle',
      rtcpMuxPolicy: 'require',
      iceCandidatePoolSize: 2,
    });
    this.pc = pc;
    pc.onicecandidate = (ev) => {
      if (ev.candidate) this.onIceCandidate?.(ev.candidate.toJSON());
    };
    pc.onconnectionstatechange = () => {
      if (pc.connectionState === 'connected') this.onStateChange?.('connected');
      else if (pc.connectionState === 'disconnected' || pc.connectionState === 'failed' || pc.connectionState === 'closed') {
        this.onStateChange?.('disconnected');
      }
    };
    pc.ontrack = (ev) => {
      try {
        const rec = ev.receiver as any;
        if (rec) {
          if ('playoutDelayHint' in rec) rec.playoutDelayHint = 0;
          if ('jitterBufferTarget' in rec) rec.jitterBufferTarget = 0;
        }
      } catch {}
      const stream = ev.streams?.[0];
      if (stream) this.onStream?.(stream);
    };
    pc.ondatachannel = (ev) => {
      if (ev.channel.label === 'solo-rp-input') {
        this.inputChannel = ev.channel;
      } else if (ev.channel.label === 'solo-rp-audio') {
        this.audioChannel = ev.channel;
        ev.channel.binaryType = 'arraybuffer';
        ev.channel.onmessage = (mev) => {
          if (mev.data instanceof ArrayBuffer) this.playIncomingPcm(mev.data);
        };
      } else if (ev.channel.label === 'solo-rp-video') {
        this.videoChannel = ev.channel;
        ev.channel.binaryType = 'arraybuffer';
        ev.channel.onmessage = (mev) => {
          if (mev.data instanceof ArrayBuffer) this.handleIncomingVideoChunk(mev.data);
        };
      }
    };
    await pc.setRemoteDescription({ type: 'offer', sdp });
    const answer = await pc.createAnswer();
    const boosted = boostVideoSdpBitrate(answer.sdp || '', 12000);
    await pc.setLocalDescription({ type: 'answer', sdp: boosted });
    return pc.localDescription?.sdp || boosted;
  }

  public async addIceCandidate(candidate: RTCIceCandidateInit): Promise<void> {
    if (!this.pc) return;
    try { await this.pc.addIceCandidate(candidate); } catch {}
  }

  public sendInput(pkt: RemotePlayInputPacket): void {
    if (!this.inputChannel || this.inputChannel.readyState !== 'open') return;
    try {
      this.inputChannel.send(JSON.stringify(pkt));
    } catch {}
  }

  public async getLiveStats(): Promise<RemotePlayLiveStats> {
    if (!this.pc) return { path: 'CONNECTING', rttMs: 0, fps: 0, kbps: 0 };
    try {
      const report = await this.pc.getStats();
      let path: RemotePlayLiveStats['path'] = 'CONNECTING';
      let rttMs = 0;
      let fps = 0;
      let kbps = 0;
      let selectedPair: any = null;
      const localCands = new Map<string, any>();
      const remoteCands = new Map<string, any>();

      report.forEach((s: any) => {
        if (s.type === 'local-candidate') localCands.set(s.id, s);
        else if (s.type === 'remote-candidate') remoteCands.set(s.id, s);
        else if (s.type === 'candidate-pair' && (s.selected || s.nominated) && s.state === 'succeeded') {
          selectedPair = s;
        } else if (s.type === 'inbound-rtp' && s.kind === 'video') {
          fps = Math.round(Number(s.framesPerSecond || 0));
          const bytes = Number(s.bytesReceived || 0);
          const now = Number(s.timestamp || performance.now());
          if (this.lastStatsTs > 0 && now > this.lastStatsTs && bytes >= this.lastBytes) {
            kbps = Math.round(((bytes - this.lastBytes) * 8) / (now - this.lastStatsTs));
          }
          this.lastBytes = bytes;
          this.lastStatsTs = now;
        }
      });

      if (selectedPair) {
        if (typeof selectedPair.currentRoundTripTime === 'number') {
          rttMs = Math.round(selectedPair.currentRoundTripTime * 1000);
        }
        const lc = localCands.get(selectedPair.localCandidateId);
        const rc = remoteCands.get(selectedPair.remoteCandidateId);
        const lt = String(lc?.candidateType || '');
        const rt = String(rc?.candidateType || '');
        if (lt === 'relay' || rt === 'relay') path = 'RELAY';
        else if (lt === 'host' && rt === 'host') path = 'DIRECT LAN';
        else path = 'DIRECT P2P';
      }

      const usingDirect = performance.now() - this.directLastFrameAt < 2000;
      if (usingDirect) {
        return { path, rttMs, fps: this.directLastFps, kbps: this.directLastKbps, mode: 'DIRECT' };
      }
      return { path, rttMs, fps, kbps, mode: 'H264' };
    } catch {
      return { path: 'CONNECTING', rttMs: 0, fps: 0, kbps: 0 };
    }
  }

  public stop(): void {
    if (this.inputChannel) { try { this.inputChannel.close(); } catch {} this.inputChannel = null; }
    if (this.audioChannel) { try { this.audioChannel.close(); } catch {} this.audioChannel = null; }
    if (this.videoChannel) { try { this.videoChannel.close(); } catch {} this.videoChannel = null; }
    if (this.pc) { try { this.pc.close(); } catch {} this.pc = null; }
    this.nextAudioTime = 0;
  }
}

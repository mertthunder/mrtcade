/**
 * Multi-Device Sharing (Phase 3.5) — same signed-in account, both devices online.
 * Direct P2P WebRTC DataChannel transfer (server only relays account-scoped SDP/ICE).
 */

export interface AccountOnlineDevice {
  clientId: string;
  platform: string;
  deviceName: string;
  online: boolean;
}

export interface DeviceSyncCallbacks {
  onProgress?: (dir: 'send' | 'recv', name: string, pct: number) => void;
  onFileReceived?: (kind: 'rom' | 'save', name: string, bytes: Uint8Array, sha256: string) => void;
}

const CHUNK_SIZE = 16 * 1024;

export class DeviceSyncManager {
  private baseUrl: string;
  private getToken: () => string;
  private sendSignal: (targetClientId: string, signal: any) => void;
  private cb: DeviceSyncCallbacks;
  private pcs = new Map<string, RTCPeerConnection>();
  private dcs = new Map<string, RTCDataChannel>();
  private recvMeta: { kind: 'rom' | 'save'; name: string; size: number; sha256: string } | null = null;
  private recvChunks: Uint8Array[] = [];
  private recvBytes = 0;

  constructor(
    baseUrl: string,
    getToken: () => string,
    sendSignal: (targetClientId: string, signal: any) => void,
    cb: DeviceSyncCallbacks = {}
  ) {
    this.baseUrl = baseUrl.replace(/\/+$/, '');
    this.getToken = getToken;
    this.sendSignal = sendSignal;
    this.cb = cb;
  }

  public setBaseUrl(url: string): void {
    this.baseUrl = url.replace(/\/+$/, '');
  }

  public async listOnlineDevices(): Promise<AccountOnlineDevice[]> {
    const tok = this.getToken();
    if (!tok || !this.baseUrl) return [];
    const r = await fetch(`${this.baseUrl}/api/account/devices`, {
      headers: { Authorization: `Bearer ${tok}` },
      cache: 'no-store',
    });
    const d = await r.json().catch(() => ({}));
    return Array.isArray(d?.devices) ? d.devices : [];
  }

  private ensurePc(targetClientId: string): RTCPeerConnection {
    let pc = this.pcs.get(targetClientId);
    if (pc) return pc;
    pc = new RTCPeerConnection({
      iceServers: [{ urls: 'stun:stun.l.google.com:19302' }, { urls: 'stun:stun.cloudflare.com:3478' }],
    });
    this.pcs.set(targetClientId, pc);
    pc.onicecandidate = (ev) => {
      if (ev.candidate) {
        this.sendSignal(targetClientId, { type: 'ice', candidate: ev.candidate.toJSON() });
      }
    };
    pc.ondatachannel = (ev) => {
      this.wireChannel(targetClientId, ev.channel);
    };
    return pc;
  }

  private wireChannel(targetClientId: string, ch: RTCDataChannel): void {
    ch.binaryType = 'arraybuffer';
    this.dcs.set(targetClientId, ch);
    ch.onmessage = (ev) => {
      if (typeof ev.data === 'string') {
        try {
          const msg = JSON.parse(ev.data);
          if (msg.type === 'FILE_START') {
            this.recvMeta = {
              kind: msg.kind === 'save' ? 'save' : 'rom',
              name: String(msg.name || 'file'),
              size: Number(msg.size || 0),
              sha256: String(msg.sha256 || ''),
            };
            this.recvChunks = [];
            this.recvBytes = 0;
            this.cb.onProgress?.('recv', this.recvMeta.name, 0);
          } else if (msg.type === 'FILE_END' && this.recvMeta) {
            const full = new Uint8Array(this.recvBytes);
            let off = 0;
            for (const c of this.recvChunks) {
              full.set(c, off);
              off += c.byteLength;
            }
            const meta = this.recvMeta;
            this.recvMeta = null;
            this.recvChunks = [];
            this.recvBytes = 0;
            this.cb.onProgress?.('recv', meta.name, 100);
            this.cb.onFileReceived?.(meta.kind, meta.name, full, meta.sha256);
          }
        } catch {}
      } else if (ev.data instanceof ArrayBuffer && this.recvMeta) {
        const chunk = new Uint8Array(ev.data);
        this.recvChunks.push(chunk);
        this.recvBytes += chunk.byteLength;
        const pct = Math.min(99, Math.floor((this.recvBytes / Math.max(1, this.recvMeta.size)) * 100));
        this.cb.onProgress?.('recv', this.recvMeta.name, pct);
      }
    };
  }

  public async handleSignal(fromClientId: string, signal: any): Promise<void> {
    const pc = this.ensurePc(fromClientId);
    if (signal?.type === 'offer' && signal.sdp) {
      await pc.setRemoteDescription({ type: 'offer', sdp: signal.sdp });
      const ans = await pc.createAnswer();
      await pc.setLocalDescription(ans);
      this.sendSignal(fromClientId, { type: 'answer', sdp: pc.localDescription?.sdp });
    } else if (signal?.type === 'answer' && signal.sdp) {
      await pc.setRemoteDescription({ type: 'answer', sdp: signal.sdp });
    } else if (signal?.type === 'ice' && signal.candidate) {
      try { await pc.addIceCandidate(signal.candidate); } catch {}
    }
  }

  public async sendFile(
    targetClientId: string,
    kind: 'rom' | 'save',
    name: string,
    bytes: Uint8Array,
    sha256 = ''
  ): Promise<void> {
    const pc = this.ensurePc(targetClientId);
    let ch = this.dcs.get(targetClientId);
    if (!ch || ch.readyState !== 'open') {
      ch = pc.createDataChannel('mrtcade-device-sync', { ordered: true });
      this.wireChannel(targetClientId, ch);
      const offer = await pc.createOffer();
      await pc.setLocalDescription(offer);
      this.sendSignal(targetClientId, { type: 'offer', sdp: pc.localDescription?.sdp });
      await new Promise<void>((resolve, reject) => {
        const t = setTimeout(() => reject(new Error('Device sync timeout')), 12000);
        ch!.onopen = () => { clearTimeout(t); resolve(); };
      });
    }
    ch.send(JSON.stringify({ type: 'FILE_START', kind, name, size: bytes.byteLength, sha256 }));
    for (let off = 0; off < bytes.byteLength; off += CHUNK_SIZE) {
      const slice = bytes.subarray(off, Math.min(bytes.byteLength, off + CHUNK_SIZE));
      while (ch.bufferedAmount > 4 * 1024 * 1024) {
        await new Promise((r) => setTimeout(r, 15));
      }
      ch.send(slice as unknown as ArrayBufferView<ArrayBuffer>);
      this.cb.onProgress?.('send', name, Math.min(99, Math.floor((off / Math.max(1, bytes.byteLength)) * 100)));
    }
    ch.send(JSON.stringify({ type: 'FILE_END' }));
    this.cb.onProgress?.('send', name, 100);
  }

  public destroy(): void {
    for (const ch of this.dcs.values()) { try { ch.close(); } catch {} }
    for (const pc of this.pcs.values()) { try { pc.close(); } catch {} }
    this.dcs.clear();
    this.pcs.clear();
  }
}

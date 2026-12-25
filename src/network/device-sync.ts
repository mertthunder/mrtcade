/**
 * Multi-Device Sharing (PC <-> PC <-> Android) — same signed-in account, both devices online.
 * Direct P2P WebRTC DataChannel transfer (server only relays account-scoped SDP/ICE).
 * Supports browsing a peer device's cached game library, pulling/pushing ROMs,
 * and pulling/pushing save states directly peer-to-peer.
 */

export interface AccountOnlineDevice {
  clientId: string;
  platform: string;
  deviceName: string;
  online: boolean;
}

export interface DeviceCatalogEntry {
  hash: string;
  name: string;
  displayTitle: string;
  consoleType: string;
  size: number;
  playTimeSec: number;
  saveSlots: number[];
}

export interface DeviceSyncCallbacks {
  onProgress?: (dir: 'send' | 'recv', name: string, pct: number) => void;
  onFileReceived?: (
    kind: 'rom' | 'save',
    name: string,
    bytes: Uint8Array,
    sha256: string,
    extra?: { slot?: number; romHash?: string }
  ) => void;
  onCatalogRequested?: () => Promise<DeviceCatalogEntry[]>;
  onGameRequested?: (fromClientId: string, romHash: string) => Promise<void>;
  onSaveRequested?: (fromClientId: string, romHash: string, slot: number) => Promise<void>;
}

const CHUNK_SIZE = 16 * 1024;

export class DeviceSyncManager {
  private baseUrl: string;
  private getToken: () => string;
  private sendSignal: (targetClientId: string, signal: any) => void;
  private cb: DeviceSyncCallbacks;
  private pcs = new Map<string, RTCPeerConnection>();
  private dcs = new Map<string, RTCDataChannel>();
  private catalogWaiters = new Map<string, Array<(games: DeviceCatalogEntry[]) => void>>();
  private recvMeta: {
    kind: 'rom' | 'save';
    name: string;
    size: number;
    sha256: string;
    slot?: number;
    romHash?: string;
  } | null = null;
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
    if (pc && pc.connectionState !== 'failed' && pc.connectionState !== 'closed') return pc;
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

  public async ensureOpenChannel(targetClientId: string): Promise<RTCDataChannel> {
    const pc = this.ensurePc(targetClientId);
    let ch = this.dcs.get(targetClientId);
    if (ch && ch.readyState === 'open') return ch;
    ch = pc.createDataChannel('mrtcade-device-sync', { ordered: true });
    this.wireChannel(targetClientId, ch);
    const offer = await pc.createOffer();
    await pc.setLocalDescription(offer);
    this.sendSignal(targetClientId, { type: 'offer', sdp: pc.localDescription?.sdp });
    await new Promise<void>((resolve, reject) => {
      const t = setTimeout(() => reject(new Error('Device sync connection timed out')), 12000);
      ch!.onopen = () => {
        clearTimeout(t);
        resolve();
      };
    });
    return ch;
  }

  private wireChannel(targetClientId: string, ch: RTCDataChannel): void {
    ch.binaryType = 'arraybuffer';
    this.dcs.set(targetClientId, ch);
    ch.onmessage = (ev) => {
      if (typeof ev.data === 'string') {
        try {
          const msg = JSON.parse(ev.data);
          if (msg.type === 'REQ_CATALOG') {
            void (async () => {
              const games = (await this.cb.onCatalogRequested?.()) || [];
              if (ch.readyState === 'open') {
                ch.send(JSON.stringify({ type: 'RES_CATALOG', games }));
              }
            })();
          } else if (msg.type === 'RES_CATALOG') {
            const list: DeviceCatalogEntry[] = Array.isArray(msg.games) ? msg.games : [];
            const waiters = this.catalogWaiters.get(targetClientId) || [];
            this.catalogWaiters.delete(targetClientId);
            for (const fn of waiters) fn(list);
          } else if (msg.type === 'REQ_GAME' && msg.hash) {
            void this.cb.onGameRequested?.(targetClientId, String(msg.hash));
          } else if (msg.type === 'REQ_SAVE' && msg.hash) {
            void this.cb.onSaveRequested?.(targetClientId, String(msg.hash), Number(msg.slot || 1));
          } else if (msg.type === 'FILE_START') {
            this.recvMeta = {
              kind: msg.kind === 'save' ? 'save' : 'rom',
              name: String(msg.name || 'file'),
              size: Number(msg.size || 0),
              sha256: String(msg.sha256 || ''),
              slot: typeof msg.slot === 'number' ? msg.slot : undefined,
              romHash: typeof msg.romHash === 'string' ? msg.romHash : undefined,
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
            this.cb.onFileReceived?.(meta.kind, meta.name, full, meta.sha256, {
              slot: meta.slot,
              romHash: meta.romHash,
            });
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
      try {
        await pc.addIceCandidate(signal.candidate);
      } catch {}
    }
  }

  public async requestCatalog(targetClientId: string): Promise<DeviceCatalogEntry[]> {
    const ch = await this.ensureOpenChannel(targetClientId);
    return new Promise<DeviceCatalogEntry[]>((resolve, reject) => {
      const t = setTimeout(() => {
        this.catalogWaiters.delete(targetClientId);
        reject(new Error('Timed out fetching remote device library'));
      }, 10000);
      const list = this.catalogWaiters.get(targetClientId) || [];
      list.push((games) => {
        clearTimeout(t);
        resolve(games);
      });
      this.catalogWaiters.set(targetClientId, list);
      ch.send(JSON.stringify({ type: 'REQ_CATALOG' }));
    });
  }

  public async requestGame(targetClientId: string, hash: string): Promise<void> {
    const ch = await this.ensureOpenChannel(targetClientId);
    ch.send(JSON.stringify({ type: 'REQ_GAME', hash }));
  }

  public async requestSaveState(targetClientId: string, hash: string, slot: number): Promise<void> {
    const ch = await this.ensureOpenChannel(targetClientId);
    ch.send(JSON.stringify({ type: 'REQ_SAVE', hash, slot }));
  }

  public async sendFile(
    targetClientId: string,
    kind: 'rom' | 'save',
    name: string,
    bytes: Uint8Array,
    sha256 = '',
    extra?: { slot?: number; romHash?: string; resumeOffset?: number; maxBytesPerSec?: number }
  ): Promise<void> {
    const ch = await this.ensureOpenChannel(targetClientId);
    const startOff = Math.max(0, Math.min(bytes.byteLength, extra?.resumeOffset ?? 0));
    const transferId = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
    if (startOff === 0) {
      ch.send(
        JSON.stringify({
          type: 'FILE_START',
          transferId,
          kind,
          name,
          size: bytes.byteLength,
          sha256,
          slot: extra?.slot,
          romHash: extra?.romHash,
        })
      );
    }
    const maxBps = extra?.maxBytesPerSec && extra.maxBytesPerSec > 0 ? extra.maxBytesPerSec : 0;
    const t0 = Date.now();
    let sentSinceStart = 0;
    for (let off = startOff; off < bytes.byteLength; off += CHUNK_SIZE) {
      const slice = bytes.subarray(off, Math.min(bytes.byteLength, off + CHUNK_SIZE));
      while (ch.bufferedAmount > 4 * 1024 * 1024) {
        await new Promise((r) => setTimeout(r, 15));
      }
      ch.send(slice as unknown as ArrayBufferView<ArrayBuffer>);
      sentSinceStart += slice.byteLength;
      if (maxBps > 0) {
        const expectedMs = (sentSinceStart / maxBps) * 1000;
        const elapsedMs = Date.now() - t0;
        if (expectedMs > elapsedMs) {
          await new Promise((r) => setTimeout(r, Math.min(120, expectedMs - elapsedMs)));
        }
      }
      this.cb.onProgress?.('send', name, Math.min(99, Math.floor((off / Math.max(1, bytes.byteLength)) * 100)));
    }
    ch.send(JSON.stringify({ type: 'FILE_END', transferId, sha256 }));
    this.cb.onProgress?.('send', name, 100);
  }

  /** Pulls every available save slot listed in a peer device's catalog over P2P DataChannel. */
  public async syncAllSavesWithDevice(targetClientId: string, catalog: DeviceCatalogEntry[]): Promise<number> {
    let requested = 0;
    for (const game of catalog) {
      for (const slot of game.saveSlots || []) {
        await this.requestSaveState(targetClientId, game.hash, slot);
        requested++;
      }
    }
    return requested;
  }

  public destroy(): void {
    for (const ch of this.dcs.values()) {
      try { ch.close(); } catch {}
    }
    for (const pc of this.pcs.values()) {
      try { pc.close(); } catch {}
    }
    this.dcs.clear();
    this.pcs.clear();
    this.catalogWaiters.clear();
  }
}

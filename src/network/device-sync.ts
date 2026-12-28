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

export interface DeviceSaveSlotDetail {
  slot: number;
  size: number;
  savedAt: number;
}

export interface DeviceCatalogEntry {
  hash: string;
  name: string;
  displayTitle: string;
  consoleType: string;
  size: number;
  playTimeSec: number;
  saveSlots: number[];
  saveSlotDetails?: DeviceSaveSlotDetail[];
}

export interface DeviceSyncCallbacks {
  getIceServers?: () => RTCIceServer[];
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
  onError?: (message: string) => void;
}

const DEFAULT_STUN: RTCIceServer[] = [
  { urls: 'stun:stun.l.google.com:19302' },
  { urls: 'stun:stun.cloudflare.com:3478' },
];

const CHUNK_SIZE = 16 * 1024;
const OPEN_TIMEOUT_MS = 15_000;

export class DeviceSyncManager {
  private baseUrl: string;
  private getToken: () => string;
  private sendSignal: (targetClientId: string, signal: any) => void;
  private cb: DeviceSyncCallbacks;
  private pcs = new Map<string, RTCPeerConnection>();
  private dcs = new Map<string, RTCDataChannel>();
  private pendingIce = new Map<string, RTCIceCandidateInit[]>();
  private catalogWaiters = new Map<string, Array<{ resolve: (games: DeviceCatalogEntry[]) => void; reject: (err: Error) => void }>>();
  private sendQueue: Promise<void> = Promise.resolve();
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

  public resetPeer(targetClientId: string): void {
    const ch = this.dcs.get(targetClientId);
    if (ch) {
      try { ch.close(); } catch {}
      this.dcs.delete(targetClientId);
    }
    const pc = this.pcs.get(targetClientId);
    if (pc) {
      try { pc.close(); } catch {}
      this.pcs.delete(targetClientId);
    }
    this.pendingIce.delete(targetClientId);
    const waiters = this.catalogWaiters.get(targetClientId);
    if (waiters) {
      this.catalogWaiters.delete(targetClientId);
      for (const w of waiters) {
        try { w.reject(new Error('Device sync connection reset')); } catch {}
      }
    }
  }

  private getIceServers(): RTCIceServer[] {
    const supplied = this.cb.getIceServers?.();
    return Array.isArray(supplied) && supplied.length > 0 ? supplied : DEFAULT_STUN;
  }

  private isPcUnhealthy(pc: RTCPeerConnection): boolean {
    return (
      pc.connectionState === 'failed' ||
      pc.connectionState === 'closed' ||
      pc.connectionState === 'disconnected' ||
      pc.iceConnectionState === 'failed'
    );
  }

  private ensurePc(targetClientId: string): RTCPeerConnection {
    let pc = this.pcs.get(targetClientId);
    if (pc && !this.isPcUnhealthy(pc)) return pc;
    if (pc) this.resetPeer(targetClientId);

    pc = new RTCPeerConnection({ iceServers: this.getIceServers() });
    this.pcs.set(targetClientId, pc);
    pc.onicecandidate = (ev) => {
      if (ev.candidate) {
        this.sendSignal(targetClientId, { type: 'ice', candidate: ev.candidate.toJSON() });
      }
    };
    pc.ondatachannel = (ev) => {
      this.wireChannel(targetClientId, ev.channel);
    };
    pc.onconnectionstatechange = () => {
      if (pc && (pc.connectionState === 'failed' || pc.connectionState === 'closed')) {
        if (this.pcs.get(targetClientId) === pc) {
          this.resetPeer(targetClientId);
        }
      }
    };
    return pc;
  }

  private waitForOpen(targetClientId: string, ch: RTCDataChannel, timeoutMs = OPEN_TIMEOUT_MS): Promise<RTCDataChannel> {
    if (ch.readyState === 'open') return Promise.resolve(ch);
    return new Promise<RTCDataChannel>((resolve, reject) => {
      let settled = false;
      const done = (ok: boolean, err?: Error) => {
        if (settled) return;
        settled = true;
        clearTimeout(t);
        if (ok) resolve(ch);
        else {
          this.resetPeer(targetClientId);
          reject(err || new Error('Device sync connection failed'));
        }
      };
      const t = setTimeout(() => done(false, new Error('Device sync connection timed out')), timeoutMs);
      const prevOpen = ch.onopen;
      const prevClose = ch.onclose;
      const prevErr = ch.onerror;
      ch.onopen = (ev) => {
        if (typeof prevOpen === 'function') prevOpen.call(ch, ev);
        done(true);
      };
      ch.onclose = (ev) => {
        if (typeof prevClose === 'function') prevClose.call(ch, ev);
        if (!settled) done(false, new Error('Device sync channel closed'));
      };
      ch.onerror = (ev) => {
        if (typeof prevErr === 'function') prevErr.call(ch, ev);
        if (!settled) done(false, new Error('Device sync channel error'));
      };
    });
  }

  public async ensureOpenChannel(targetClientId: string): Promise<RTCDataChannel> {
    const existingCh = this.dcs.get(targetClientId);
    if (existingCh && existingCh.readyState === 'open') {
      return existingCh;
    }
    const existingPc = this.pcs.get(targetClientId);
    if (existingCh && existingPc && !this.isPcUnhealthy(existingPc) && existingCh.readyState === 'connecting') {
      return this.waitForOpen(targetClientId, existingCh);
    }

    const pc = this.ensurePc(targetClientId);
    const ch = pc.createDataChannel('mrtcade-device-sync', { ordered: true });
    this.wireChannel(targetClientId, ch);
    const offer = await pc.createOffer();
    await pc.setLocalDescription(offer);
    this.sendSignal(targetClientId, { type: 'offer', sdp: pc.localDescription?.sdp });
    return this.waitForOpen(targetClientId, ch);
  }

  private wireChannel(targetClientId: string, ch: RTCDataChannel): void {
    ch.binaryType = 'arraybuffer';
    this.dcs.set(targetClientId, ch);
    ch.onclose = () => {
      if (this.dcs.get(targetClientId) === ch) {
        this.dcs.delete(targetClientId);
      }
    };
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
            for (const w of waiters) w.resolve(list);
          } else if (msg.type === 'REQ_GAME' && msg.hash) {
            void this.cb.onGameRequested?.(targetClientId, String(msg.hash));
          } else if (msg.type === 'REQ_SAVE' && msg.hash) {
            void this.cb.onSaveRequested?.(targetClientId, String(msg.hash), Number(msg.slot || 1));
          } else if (msg.type === 'TRANSFER_ERROR') {
            this.cb.onError?.(String(msg.error || 'Remote device transfer failed'));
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

  private async flushPendingIce(targetClientId: string, pc: RTCPeerConnection): Promise<void> {
    const queued = this.pendingIce.get(targetClientId);
    if (!queued?.length) return;
    this.pendingIce.delete(targetClientId);
    for (const cand of queued) {
      try {
        await pc.addIceCandidate(cand);
      } catch {}
    }
  }

  public async handleSignal(fromClientId: string, signal: any): Promise<void> {
    if (!fromClientId || !signal) return;
    if (signal.type === 'offer' && signal.sdp) {
      const existing = this.pcs.get(fromClientId);
      if (existing && (this.isPcUnhealthy(existing) || existing.signalingState !== 'stable')) {
        this.resetPeer(fromClientId);
      }
      const pc = this.ensurePc(fromClientId);
      await pc.setRemoteDescription({ type: 'offer', sdp: signal.sdp });
      await this.flushPendingIce(fromClientId, pc);
      const ans = await pc.createAnswer();
      await pc.setLocalDescription(ans);
      this.sendSignal(fromClientId, { type: 'answer', sdp: pc.localDescription?.sdp });
    } else if (signal.type === 'answer' && signal.sdp) {
      const pc = this.pcs.get(fromClientId);
      if (!pc || pc.signalingState !== 'have-local-offer') return;
      await pc.setRemoteDescription({ type: 'answer', sdp: signal.sdp });
      await this.flushPendingIce(fromClientId, pc);
    } else if (signal.type === 'ice' && signal.candidate) {
      const pc = this.ensurePc(fromClientId);
      if (!pc.remoteDescription) {
        const list = this.pendingIce.get(fromClientId) || [];
        if (list.length < 64) list.push(signal.candidate);
        this.pendingIce.set(fromClientId, list);
        return;
      }
      try {
        await pc.addIceCandidate(signal.candidate);
      } catch {}
    }
  }

  public async requestCatalog(targetClientId: string): Promise<DeviceCatalogEntry[]> {
    const ch = await this.ensureOpenChannel(targetClientId);
    return new Promise<DeviceCatalogEntry[]>((resolve, reject) => {
      const entry = {
        resolve: (games: DeviceCatalogEntry[]) => {
          clearTimeout(t);
          resolve(games);
        },
        reject: (err: Error) => {
          clearTimeout(t);
          reject(err);
        },
      };
      const t = setTimeout(() => {
        const cur = this.catalogWaiters.get(targetClientId) || [];
        this.catalogWaiters.set(targetClientId, cur.filter((x) => x !== entry));
        reject(new Error('Timed out fetching remote device library'));
      }, 12_000);
      const list = this.catalogWaiters.get(targetClientId) || [];
      list.push(entry);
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

  /** Requests the ROM and/or selected save slots for a game over the open DataChannel. */
  public async requestGameAndSaves(
    targetClientId: string,
    hash: string,
    includeRom: boolean,
    slots: number[]
  ): Promise<void> {
    const ch = await this.ensureOpenChannel(targetClientId);
    if (includeRom) {
      ch.send(JSON.stringify({ type: 'REQ_GAME', hash }));
    }
    for (const slot of slots) {
      ch.send(JSON.stringify({ type: 'REQ_SAVE', hash, slot }));
    }
  }

  public async sendError(targetClientId: string, error: string): Promise<void> {
    const ch = this.dcs.get(targetClientId);
    if (!ch || ch.readyState !== 'open') return;
    try {
      ch.send(JSON.stringify({ type: 'TRANSFER_ERROR', error: String(error || 'Transfer failed') }));
    } catch {}
  }

  private waitForBufferDrain(ch: RTCDataChannel, maxBuffered = 256 * 1024): Promise<void> {
    if (ch.bufferedAmount <= maxBuffered) return Promise.resolve();
    return new Promise<void>((resolve) => {
      let done = false;
      const finish = () => {
        if (done) return;
        done = true;
        clearTimeout(t);
        try { ch.removeEventListener('bufferedamountlow', finish); } catch {}
        resolve();
      };
      const t = setTimeout(finish, 40);
      try {
        ch.addEventListener('bufferedamountlow', finish, { once: true });
      } catch {}
    });
  }

  private async sendFileImmediate(
    targetClientId: string,
    kind: 'rom' | 'save',
    name: string,
    bytes: Uint8Array,
    sha256 = '',
    extra?: { slot?: number; romHash?: string; resumeOffset?: number; maxBytesPerSec?: number }
  ): Promise<void> {
    const ch = await this.ensureOpenChannel(targetClientId);
    try { ch.bufferedAmountLowThreshold = 64 * 1024; } catch {}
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
      if (ch.readyState !== 'open') {
        throw new Error('Device sync channel closed during transfer');
      }
      const slice = bytes.subarray(off, Math.min(bytes.byteLength, off + CHUNK_SIZE));
      while (ch.bufferedAmount > 256 * 1024 && ch.readyState === 'open') {
        await this.waitForBufferDrain(ch, 256 * 1024);
      }
      if (ch.readyState !== 'open') {
        throw new Error('Device sync channel closed during transfer');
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
    if (ch.readyState !== 'open') {
      throw new Error('Device sync channel closed before completing transfer');
    }
    ch.send(JSON.stringify({ type: 'FILE_END', transferId, sha256 }));
    this.cb.onProgress?.('send', name, 100);
  }

  /** Serialized file transfer so ROM + multiple save slots never interleave chunks on the wire. */
  public sendFile(
    targetClientId: string,
    kind: 'rom' | 'save',
    name: string,
    bytes: Uint8Array,
    sha256 = '',
    extra?: { slot?: number; romHash?: string; resumeOffset?: number; maxBytesPerSec?: number }
  ): Promise<void> {
    const next = this.sendQueue.then(
      () => this.sendFileImmediate(targetClientId, kind, name, bytes, sha256, extra),
      () => this.sendFileImmediate(targetClientId, kind, name, bytes, sha256, extra)
    );
    this.sendQueue = next.then(() => undefined, () => undefined);
    return next;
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
    for (const id of Array.from(this.pcs.keys())) {
      this.resetPeer(id);
    }
    for (const id of Array.from(this.dcs.keys())) {
      this.resetPeer(id);
    }
    this.pendingIce.clear();
    this.catalogWaiters.clear();
  }
}

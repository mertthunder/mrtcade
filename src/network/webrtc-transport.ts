import {
  ConsoleType,
  MouseFrameState,
  NetcodeMode,
  NetworkPrivacyMode,
  RomInfo,
  SignalingPayload,
} from '../types';

const DEFAULT_STUN_SERVERS: RTCIceServer[] = [
  { urls: 'stun:stun.l.google.com:19302' },
  { urls: 'stun:stun1.l.google.com:19302' },
  { urls: 'stun:stun2.l.google.com:19302' },
  { urls: 'stun:stun.cloudflare.com:3478' },
];

const PACKET_TYPE = {
  INPUT_BUNDLE: 0x01,
  PING: 0x02,
  PONG: 0x03,
  CHECKSUM: 0x04,
  REMOTE_PLAY_INPUT: 0x05,
} as const;

export interface RemotePlayInputPacket {
  mask: number;
  mouse: MouseFrameState;
}

export const MAX_AUTO_PUSH_ROM_BYTES = 25 * 1024 * 1024; // 25 MB auto-push (larger files supported via ROM_NEED)

export interface InputBundlePacket {
  latestFrame: number;
  ackFrame: number;
  /** Inputs ordered from latestFrame backwards: [input(latestFrame), input(latestFrame-1), ...] */
  inputs: Uint16Array;
  /** Optional frame-locked mouse states ordered from latestFrame backwards */
  mouseStates?: MouseFrameState[];
}

export interface ControlMessage {
  type:
    | 'HELLO'
    | 'READY'
    | 'START_GAME'
    | 'START_SYNCED'
    | 'PC_CORE_INPUT'
    | 'PC_CORE_RESYNC'
    | 'PC_CORE_SYNC_MODE'
    | 'ROM_CHECK'
    | 'ROM_HAVE'
    | 'ROM_NEED'
    | 'ROM_MANUAL_REQUIRED'
    | 'ROM_ARCHIVE_PUSH'
    | 'ROM_META'
    | 'ROM_READY'
    | 'ROM_PUSH_START'
    | 'ROM_PUSH_END'
    | 'INIT_SEED'
    | 'INIT_READY'
    | 'SET_MOUSE_AUTHORITY'
    | 'MEDIA_OFFER'
    | 'MEDIA_ANSWER'
    | 'REMOTE_PLAY_START'
    | 'REMOTE_PLAY_STOP'
    | 'REMOTE_KEY_EVENT'
    | 'PAUSE_TOGGLE'
    | 'SET_FRAME_DELAY'
    | 'CHANGE_NETCODE'
    | 'STATE_SYNC_START'
    | 'STATE_SYNC_END'
    | 'REQUEST_RESYNC'
    | 'WEB_EVENT'
    | 'SWAP_PLAYERS'
    | 'PEER_LEFT'
    | 'CHAT';
  payload?: any;
}

export interface TransportCallbacks {
  onConnected: () => void;
  onDisconnected: (reason: string) => void;
  onInputBundle: (bundle: InputBundlePacket) => void;
  onRemotePlayInput?: (pkt: RemotePlayInputPacket) => void;
  onRemoteStream?: (stream: MediaStream) => void;
  onChecksum: (frame: number, checksum: number) => void;
  onPingUpdate: (pingMs: number, jitterMs: number) => void;
  onControlMessage: (msg: ControlMessage) => void;
  onStateReceived: (frame: number, stateBytes: Uint8Array, isInitialZeroSync: boolean) => void;
  onRomTransferProgress: (direction: 'send' | 'recv', name: string, percent: number) => void;
  onRomReceived: (rom: RomInfo) => void;
  onStatusLog: (text: string) => void;
}

async function compressDeflateRaw(bytes: Uint8Array): Promise<{ data: Uint8Array; compressed: boolean }> {
  if (typeof CompressionStream === 'undefined' || bytes.byteLength < 512) {
    return { data: bytes, compressed: false };
  }
  try {
    const cs = new CompressionStream('deflate-raw');
    const writer = cs.writable.getWriter();
    writer.write(bytes as unknown as BufferSource);
    writer.close();
    const out = new Uint8Array(await new Response(cs.readable).arrayBuffer());
    return out.byteLength < bytes.byteLength ? { data: out, compressed: true } : { data: bytes, compressed: false };
  } catch {
    return { data: bytes, compressed: false };
  }
}

async function decompressDeflateRaw(bytes: Uint8Array): Promise<Uint8Array> {
  if (typeof DecompressionStream === 'undefined') return bytes;
  const ds = new DecompressionStream('deflate-raw');
  const writer = ds.writable.getWriter();
  writer.write(bytes as unknown as BufferSource);
  writer.close();
  return new Uint8Array(await new Response(ds.readable).arrayBuffer());
}

export async function encodeInviteCode(payload: SignalingPayload): Promise<string> {
  const jsonStr = JSON.stringify(payload);
  const rawBytes = new TextEncoder().encode(jsonStr);

  if (typeof CompressionStream !== 'undefined') {
    const cs = new CompressionStream('deflate-raw');
    const writer = cs.writable.getWriter();
    writer.write(rawBytes);
    writer.close();
    const compressedBuf = await new Response(cs.readable).arrayBuffer();
    const compressedBytes = new Uint8Array(compressedBuf);
    let binary = '';
    for (let i = 0; i < compressedBytes.length; i++) {
      binary += String.fromCharCode(compressedBytes[i]);
    }
    const b64 = btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    const prefix = payload.type === 'offer' ? 'MRTCADE-DAVET:' : 'MRTCADE-YANIT:';
    return `${prefix}${b64}`;
  } else {
    const b64 = btoa(unescape(encodeURIComponent(jsonStr)));
    const prefix = payload.type === 'offer' ? 'MRTCADE-DAVET-RAW:' : 'MRTCADE-YANIT-RAW:';
    return `${prefix}${b64}`;
  }
}

export async function decodeInviteCode(code: string): Promise<SignalingPayload> {
  const trimmed = code.trim();
  const colonIdx = trimmed.indexOf(':');
  if (colonIdx === -1) {
    throw new Error('Geçersiz kod formatı.');
  }
  const prefix = trimmed.slice(0, colonIdx + 1);
  const dataPart = trimmed.slice(colonIdx + 1).trim();

  if (prefix.includes('-RAW:')) {
    const jsonStr = decodeURIComponent(escape(atob(dataPart)));
    return JSON.parse(jsonStr) as SignalingPayload;
  }

  let b64 = dataPart.replace(/-/g, '+').replace(/_/g, '/');
  while (b64.length % 4 !== 0) {
    b64 += '=';
  }
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }

  const decompressed = await decompressDeflateRaw(bytes);
  const jsonStr = new TextDecoder().decode(decompressed);
  return JSON.parse(jsonStr) as SignalingPayload;
}

function compactSdp(sdp: string, stripDirectIps: boolean): string {
  const actuallyStrip = stripDirectIps && sdp.includes(' typ relay');
  return (
    sdp
      .split(/\r?\n/)
      .filter((line) => {
        if (!line) return false;
        if (line.startsWith('a=extmap:')) return false;
        // In Steam SDR / Fake IP relay mode, never expose host or reflexive (real home IP) candidates
        // unless relay allocation yielded 0 candidates on a restricted mobile network
        if (actuallyStrip && line.startsWith('a=candidate:') && !line.includes(' typ relay')) {
          return false;
        }
        return true;
      })
      .join('\r\n') + '\r\n'
  );
}

export class WebRtcP2PTransport {
  private pc: RTCPeerConnection | null = null;
  private fastChannel: RTCDataChannel | null = null;
  private reliableChannel: RTCDataChannel | null = null;
  private callbacks: TransportCallbacks;
  private pingTimer: number | null = null;
  private pingSeq = 0;
  private pingSentTimes = new Map<number, number>();
  private rttHistory: number[] = [];
  private disconnectFired = false;
  private lastPacketReceivedAt = 0;

  // Steam SDR / Fake IP Relay configuration
  private customIceServers: RTCIceServer[] = [];
  private privacyMode: NetworkPrivacyMode = 'relay-fake-ip';
  private localFakeIp = '';
  private activeHostSenders: RTCRtpSender[] = [];
  private remoteMediaStream: MediaStream | null = null;

  public packetsSent = 0;
  public packetsReceived = 0;
  public bytesSentWindow = 0;
  public bytesRecvWindow = 0;

  private binaryMode: 'none' | 'state' | 'rom' = 'none';

  // Incoming state transfer buffer
  private incomingStateFrame = 0;
  private incomingStateCompressed = false;
  private incomingStateIsInitial = false;
  private incomingStateChunks: Uint8Array[] = [];
  private incomingStateReceivedBytes = 0;

  // Incoming ROM transfer buffer
  private incomingRomMeta: {
    name: string;
    size: number;
    hash: string;
    consoleType: ConsoleType;
  } | null = null;
  private incomingRomChunks: Uint8Array[] = [];
  private incomingRomReceivedBytes = 0;
  private lastReportedRomPercent = -1;

  constructor(callbacks: TransportCallbacks) {
    this.callbacks = callbacks;
  }

  public configureNetwork(opts: {
    iceServers?: RTCIceServer[];
    privacyMode?: NetworkPrivacyMode;
    fakeIp?: string;
  }): void {
    if (opts.iceServers) this.customIceServers = opts.iceServers;
    if (opts.privacyMode) this.privacyMode = opts.privacyMode;
    if (opts.fakeIp !== undefined) this.localFakeIp = opts.fakeIp;
  }

  private hasRelayTurnServer(): boolean {
    return this.customIceServers.some((s) => {
      const urls = Array.isArray(s.urls) ? s.urls : [s.urls];
      return urls.some((u) => /^turns?:/i.test(u));
    });
  }

  private shouldForceRelay(): boolean {
    return this.privacyMode === 'relay-fake-ip' && this.hasRelayTurnServer();
  }

  private expandTurnTransports(servers: RTCIceServer[]): RTCIceServer[] {
    const out: RTCIceServer[] = [];
    for (const s of servers) {
      const urls = Array.isArray(s.urls) ? s.urls : [s.urls];
      const expanded: string[] = [];
      for (const u of urls) {
        const str = String(u || '').trim();
        if (!str) continue;
        expanded.push(str);
        // Mobile carriers/WiFi often block UDP TURN; add TCP TURN fallback automatically
        if (str.startsWith('turn:') && str.includes('transport=udp')) {
          const tcp = str.replace('transport=udp', 'transport=tcp');
          if (!urls.includes(tcp) && !expanded.includes(tcp)) expanded.push(tcp);
        }
      }
      if (expanded.length > 0) {
        out.push({ ...s, urls: expanded.length === 1 ? expanded[0] : expanded });
      }
    }
    return out;
  }

  private createPeerConnection(forceAll = false): RTCPeerConnection {
    if (this.pc) {
      this.pc.close();
    }
    const forceRelay = !forceAll && this.shouldForceRelay();
    const customExpanded = this.expandTurnTransports(this.customIceServers);
    const iceServers =
      customExpanded.length > 0
        ? forceRelay
          ? customExpanded
          : [...customExpanded, ...DEFAULT_STUN_SERVERS]
        : DEFAULT_STUN_SERVERS;

    const pc = new RTCPeerConnection({
      iceServers,
      iceTransportPolicy: forceRelay ? 'relay' : 'all',
      iceCandidatePoolSize: 4,
    });

    pc.ontrack = (ev) => {
      if (!this.remoteMediaStream) {
        this.remoteMediaStream = new MediaStream();
      }
      if (!this.remoteMediaStream.getTracks().some((t) => t.id === ev.track.id)) {
        this.remoteMediaStream.addTrack(ev.track);
      }
      this.callbacks.onRemoteStream?.(this.remoteMediaStream);
    };

    pc.oniceconnectionstatechange = () => {
      if (
        pc.iceConnectionState === 'disconnected' ||
        pc.iceConnectionState === 'failed' ||
        pc.iceConnectionState === 'closed'
      ) {
        this.stopPingLoop();
        this.callbacks.onDisconnected(`Bağlantı koptu (${pc.iceConnectionState})`);
      }
    };

    this.pc = pc;
    return pc;
  }

  private waitForIceGathering(pc: RTCPeerConnection, timeoutMs = 7000, forceRelayOverride?: boolean): Promise<void> {
    if (pc.iceGatheringState === 'complete') {
      return Promise.resolve();
    }
    const forceRelay = forceRelayOverride !== undefined ? forceRelayOverride : this.shouldForceRelay();
    return new Promise((resolve) => {
      let resolved = false;

      const finish = () => {
        if (resolved) return;
        resolved = true;
        pc.removeEventListener('icegatheringstatechange', onStateChange);
        pc.removeEventListener('icecandidate', onCandidate);
        resolve();
      };

      const onStateChange = () => {
        if (pc.iceGatheringState === 'complete') finish();
      };

      const onCandidate = (ev: RTCPeerConnectionIceEvent) => {
        if (ev.candidate) {
          if (forceRelay && ev.candidate.type === 'relay') {
            setTimeout(finish, 350);
          } else if (!forceRelay && ev.candidate.type === 'srflx') {
            setTimeout(finish, 400);
          }
        } else {
          finish();
        }
      };

      pc.addEventListener('icegatheringstatechange', onStateChange);
      pc.addEventListener('icecandidate', onCandidate);
      setTimeout(finish, timeoutMs);
    });
  }

  public async createHostOfferPayload(meta: {
    consoleType: ConsoleType;
    netcodeMode: NetcodeMode;
    romName: string;
    romHash: string;
    frameDelay: number;
  }): Promise<SignalingPayload> {
    const buildOffer = async (forceAll: boolean): Promise<{ sdp: string; usedRelayOnly: boolean }> => {
      const pc = this.createPeerConnection(forceAll);
      const fast = pc.createDataChannel('fast-input', {
        ordered: false,
        maxRetransmits: 0,
      });
      this.setupFastChannel(fast);

      const reliable = pc.createDataChannel('reliable-control', {
        ordered: true,
      });
      this.setupReliableChannel(reliable);

      const offer = await pc.createOffer();
      await pc.setLocalDescription(offer);
      const relayOnly = !forceAll && this.shouldForceRelay();
      await this.waitForIceGathering(pc, 7000, relayOnly);

      const localDesc = pc.localDescription;
      if (!localDesc) throw new Error('Yerel SDP oluşturulamadı.');
      return { sdp: localDesc.sdp, usedRelayOnly: relayOnly };
    };

    let res = await buildOffer(false);
    // If TURN relay allocation yielded 0 candidates on a restricted network, retry with STUN+TURN ('all')
    if (res.usedRelayOnly && !res.sdp.includes(' typ relay')) {
      res = await buildOffer(true);
    }

    const effectivePrivacy: NetworkPrivacyMode =
      res.usedRelayOnly && res.sdp.includes(' typ relay') ? 'relay-fake-ip' : 'direct-p2p';

    return {
      v: 2,
      role: 'host',
      type: 'offer',
      sdp: compactSdp(res.sdp, effectivePrivacy === 'relay-fake-ip'),
      consoleType: meta.consoleType,
      netcodeMode: meta.netcodeMode,
      romName: meta.romName,
      romHash: meta.romHash,
      frameDelay: meta.frameDelay,
      fakeIp: this.localFakeIp || undefined,
      privacyMode: effectivePrivacy,
    };
  }

  public async acceptHostOfferAndCreateAnswerPayload(
    offerPayload: SignalingPayload,
    guestRomHash: string
  ): Promise<SignalingPayload> {
    // Match host's candidate types: if host has no relay candidates (Direct P2P or fallback), never force relay-only on guest
    const hostHasRelay = offerPayload.sdp.includes(' typ relay') && offerPayload.privacyMode !== 'direct-p2p';
    const buildAnswer = async (forceAll: boolean): Promise<{ sdp: string; usedRelayOnly: boolean }> => {
      const pc = this.createPeerConnection(forceAll);
      pc.ondatachannel = (event) => {
        const ch = event.channel;
        if (ch.label === 'fast-input') {
          this.setupFastChannel(ch);
        } else if (ch.label === 'reliable-control') {
          this.setupReliableChannel(ch);
        }
      };

      await pc.setRemoteDescription({
        type: 'offer',
        sdp: offerPayload.sdp,
      });

      const answer = await pc.createAnswer();
      await pc.setLocalDescription(answer);
      const relayOnly = !forceAll && this.shouldForceRelay();
      await this.waitForIceGathering(pc, 7000, relayOnly);

      const localDesc = pc.localDescription;
      if (!localDesc) throw new Error('Yanıt SDP oluşturulamadı.');
      return { sdp: localDesc.sdp, usedRelayOnly: relayOnly };
    };

    let res = await buildAnswer(!hostHasRelay);
    // Crucial Android fix: if relay-only yielded 0 candidates on mobile carrier/WiFi, retry with 'all' (STUN+TURN)
    if (res.usedRelayOnly && (!res.sdp.includes('a=candidate:') || !res.sdp.includes(' typ relay'))) {
      res = await buildAnswer(true);
    }

    const effectivePrivacy: NetworkPrivacyMode =
      res.usedRelayOnly && res.sdp.includes(' typ relay') ? 'relay-fake-ip' : 'direct-p2p';

    return {
      v: 2,
      role: 'guest',
      type: 'answer',
      sdp: compactSdp(res.sdp, effectivePrivacy === 'relay-fake-ip'),
      consoleType: offerPayload.consoleType,
      netcodeMode: offerPayload.netcodeMode,
      romName: offerPayload.romName,
      romHash: guestRomHash,
      frameDelay: offerPayload.frameDelay,
      fakeIp: this.localFakeIp || undefined,
      privacyMode: effectivePrivacy,
    };
  }

  public async acceptGuestAnswer(answerPayload: SignalingPayload): Promise<void> {
    if (!this.pc) {
      throw new Error('Önce bir oda / davet kodu oluşturmalısın.');
    }
    if (answerPayload.type !== 'answer') {
      throw new Error('Bu bir yanıt kodu değil.');
    }
    await this.pc.setRemoteDescription({
      type: 'answer',
      sdp: answerPayload.sdp,
    });
  }

  private fireDisconnected(reason: string): void {
    if (this.disconnectFired) return;
    this.disconnectFired = true;
    this.stopPingLoop();
    this.callbacks.onDisconnected(reason);
  }

  public gracefulLeave(reason = 'peer_left'): void {
    if (this.reliableChannel && this.reliableChannel.readyState === 'open') {
      try {
        this.reliableChannel.send(JSON.stringify({ type: 'PEER_LEFT', payload: { reason } }));
      } catch {}
    }
    this.disconnectFired = true;
  }

  private setupFastChannel(ch: RTCDataChannel): void {
    ch.binaryType = 'arraybuffer';
    this.fastChannel = ch;

    ch.onopen = () => this.checkBothChannelsOpen();
    ch.onclose = () => this.fireDisconnected('Peer closed connection');
    ch.onerror = () => this.fireDisconnected('Connection error');
    ch.onmessage = (ev) => {
      this.lastPacketReceivedAt = Date.now();
      if (ev.data instanceof ArrayBuffer) {
        this.packetsReceived++;
        this.bytesRecvWindow += ev.data.byteLength;
        this.handleFastBinaryPacket(ev.data);
      }
    };
  }

  private setupReliableChannel(ch: RTCDataChannel): void {
    ch.binaryType = 'arraybuffer';
    this.reliableChannel = ch;

    ch.onopen = () => this.checkBothChannelsOpen();
    ch.onclose = () => this.fireDisconnected('Peer closed connection');
    ch.onerror = () => this.fireDisconnected('Connection error');

    ch.onmessage = async (ev) => {
      this.lastPacketReceivedAt = Date.now();
      if (typeof ev.data === 'string') {
        this.bytesRecvWindow += ev.data.length;
        try {
          const msg = JSON.parse(ev.data) as ControlMessage;
          if (msg.type === 'MEDIA_OFFER' && msg.payload?.sdp && this.pc) {
            this.remoteMediaStream = new MediaStream();
            await this.pc.setRemoteDescription({ type: 'offer', sdp: String(msg.payload.sdp) });
            const answer = await this.pc.createAnswer();
            await this.pc.setLocalDescription(answer);
            this.sendControl({
              type: 'MEDIA_ANSWER',
              payload: { sdp: this.pc.localDescription?.sdp ?? answer.sdp },
            });
          } else if (msg.type === 'MEDIA_ANSWER' && msg.payload?.sdp && this.pc) {
            await this.pc.setRemoteDescription({ type: 'answer', sdp: String(msg.payload.sdp) });
          } else if (msg.type === 'STATE_SYNC_START') {
            this.binaryMode = 'state';
            this.incomingStateFrame = Number(msg.payload?.frame ?? 0);
            this.incomingStateCompressed = Boolean(msg.payload?.compressed);
            this.incomingStateIsInitial = Boolean(msg.payload?.isInitialZeroSync);
            this.incomingStateChunks = [];
            this.incomingStateReceivedBytes = 0;
          } else if (msg.type === 'STATE_SYNC_END') {
            let full = new Uint8Array(this.incomingStateReceivedBytes);
            let offset = 0;
            for (const chunk of this.incomingStateChunks) {
              full.set(chunk, offset);
              offset += chunk.byteLength;
            }
            this.incomingStateChunks = [];
            this.binaryMode = 'none';
            if (this.incomingStateCompressed && full.byteLength > 0) {
              full = new Uint8Array(await decompressDeflateRaw(full));
            }
            this.callbacks.onStateReceived(this.incomingStateFrame, full, this.incomingStateIsInitial);
          } else if (msg.type === 'ROM_PUSH_START') {
            this.binaryMode = 'rom';
            this.incomingRomMeta = {
              name: msg.payload.name,
              size: msg.payload.size,
              hash: msg.payload.hash,
              consoleType: msg.payload.consoleType,
            };
            this.incomingRomChunks = [];
            this.incomingRomReceivedBytes = 0;
            this.lastReportedRomPercent = 0;
            this.callbacks.onRomTransferProgress('recv', msg.payload.name, 0);
          } else if (msg.type === 'ROM_PUSH_END') {
            if (this.incomingRomMeta) {
              const full = new Uint8Array(this.incomingRomReceivedBytes);
              let offset = 0;
              for (const chunk of this.incomingRomChunks) {
                full.set(chunk, offset);
                offset += chunk.byteLength;
              }
              const rom: RomInfo = {
                name: this.incomingRomMeta.name,
                size: full.byteLength,
                hash: this.incomingRomMeta.hash,
                consoleType: this.incomingRomMeta.consoleType,
                data: full,
              };
              this.incomingRomChunks = [];
              this.incomingRomMeta = null;
              this.binaryMode = 'none';
              this.callbacks.onRomTransferProgress('recv', rom.name, 100);
              this.callbacks.onRomReceived(rom);
            }
          } else {
            this.callbacks.onControlMessage(msg);
          }
        } catch (err) {
          console.error('Kontrol mesajı hatası:', err);
        }
      } else if (ev.data instanceof ArrayBuffer) {
        const chunk = new Uint8Array(ev.data);
        this.bytesRecvWindow += chunk.byteLength;

        if (this.binaryMode === 'rom' && this.incomingRomMeta) {
          this.incomingRomChunks.push(chunk);
          this.incomingRomReceivedBytes += chunk.byteLength;
          const pct = Math.min(
            99,
            Math.floor((this.incomingRomReceivedBytes / Math.max(1, this.incomingRomMeta.size)) * 100)
          );
          if (pct >= this.lastReportedRomPercent + 5) {
            this.lastReportedRomPercent = pct;
            this.callbacks.onRomTransferProgress('recv', this.incomingRomMeta.name, pct);
          }
        } else {
          this.incomingStateChunks.push(chunk);
          this.incomingStateReceivedBytes += chunk.byteLength;
        }
      }
    };
  }

  private checkBothChannelsOpen(): void {
    if (
      this.fastChannel?.readyState === 'open' &&
      this.reliableChannel?.readyState === 'open'
    ) {
      this.disconnectFired = false;
      this.lastPacketReceivedAt = Date.now();
      this.startPingLoop();
      this.callbacks.onConnected();
    }
  }

  public sendInputBundle(
    latestFrame: number,
    ackFrame: number,
    inputs: Uint16Array,
    mouseStates?: MouseFrameState[]
  ): void {
    if (!this.fastChannel || this.fastChannel.readyState !== 'open') return;

    const count = Math.min(inputs.length, 16);
    const mCount = mouseStates && mouseStates.length > 0 ? Math.min(mouseStates.length, 4) : 0;
    const hasMouse = mCount > 0;
    const totalBytes = 10 + count * 2 + (hasMouse ? 1 + mCount * 7 : 0);

    const buf = new ArrayBuffer(totalBytes);
    const view = new DataView(buf);
    view.setUint8(0, PACKET_TYPE.INPUT_BUNDLE);
    view.setUint32(1, latestFrame >>> 0, true);
    view.setUint32(5, ackFrame >>> 0, true);
    view.setUint8(9, count | (hasMouse ? 0x80 : 0x00));

    let off = 10;
    for (let i = 0; i < count; i++) {
      view.setUint16(off, inputs[i], true);
      off += 2;
    }

    if (hasMouse && mouseStates) {
      view.setUint8(off++, mCount);
      for (let i = 0; i < mCount; i++) {
        const m = mouseStates[i];
        view.setUint16(off, m.nx & 0xffff, true);
        view.setUint16(off + 2, m.ny & 0xffff, true);
        view.setUint8(off + 4, m.buttons & 0xff);
        view.setInt8(off + 5, Math.max(-127, Math.min(127, m.wheel | 0)));
        view.setUint8(off + 6, m.active ? 1 : 0);
        off += 7;
      }
    }

    try {
      this.fastChannel.send(buf);
      this.packetsSent++;
      this.bytesSentWindow += buf.byteLength;
    } catch {}
  }

  public sendChecksum(frame: number, checksum: number): void {
    if (!this.fastChannel || this.fastChannel.readyState !== 'open') return;
    const buf = new ArrayBuffer(9);
    const view = new DataView(buf);
    view.setUint8(0, PACKET_TYPE.CHECKSUM);
    view.setUint32(1, frame >>> 0, true);
    view.setUint32(5, checksum >>> 0, true);
    try {
      this.fastChannel.send(buf);
      this.packetsSent++;
      this.bytesSentWindow += 9;
    } catch {}
  }

  public sendControl(msg: ControlMessage): void {
    if (!this.reliableChannel || this.reliableChannel.readyState !== 'open') return;
    const str = JSON.stringify(msg);
    this.reliableChannel.send(str);
    this.bytesSentWindow += str.length;
  }

  public async sendRomFile(rom: RomInfo): Promise<void> {
    if (!this.reliableChannel || this.reliableChannel.readyState !== 'open') return;

    this.sendControl({
      type: 'ROM_PUSH_START',
      payload: {
        name: rom.name,
        size: rom.data.byteLength,
        hash: rom.hash,
        consoleType: rom.consoleType,
      },
    });

    const CHUNK_SIZE = 16384;
    const total = rom.data.byteLength;
    let lastPct = -1;

    for (let offset = 0; offset < total; offset += CHUNK_SIZE) {
      const end = Math.min(offset + CHUNK_SIZE, total);
      const slice = rom.data.slice(offset, end);

      while (this.reliableChannel.bufferedAmount > 512 * 1024) {
        await new Promise((r) => setTimeout(r, 8));
      }
      this.reliableChannel.send(slice.buffer);
      this.bytesSentWindow += slice.byteLength;

      const pct = Math.min(99, Math.floor((end / Math.max(1, total)) * 100));
      if (pct >= lastPct + 5) {
        lastPct = pct;
        this.callbacks.onRomTransferProgress('send', rom.name, pct);
      }
    }

    this.sendControl({
      type: 'ROM_PUSH_END',
      payload: { hash: rom.hash },
    });
    this.callbacks.onRomTransferProgress('send', rom.name, 100);
  }

  public async sendSaveState(
    frame: number,
    stateBytes: Uint8Array,
    isInitialZeroSync = false
  ): Promise<void> {
    if (!this.reliableChannel || this.reliableChannel.readyState !== 'open') return;

    const { data, compressed } = await compressDeflateRaw(stateBytes);

    this.sendControl({
      type: 'STATE_SYNC_START',
      payload: {
        frame,
        totalBytes: data.byteLength,
        rawBytes: stateBytes.byteLength,
        compressed,
        isInitialZeroSync,
      },
    });

    const CHUNK_SIZE = 16384;
    for (let offset = 0; offset < data.byteLength; offset += CHUNK_SIZE) {
      const end = Math.min(offset + CHUNK_SIZE, data.byteLength);
      const slice = data.slice(offset, end);

      while (this.reliableChannel.bufferedAmount > 512 * 1024) {
        await new Promise((r) => setTimeout(r, 8));
      }
      this.reliableChannel.send(slice.buffer);
      this.bytesSentWindow += slice.byteLength;
    }

    this.sendControl({
      type: 'STATE_SYNC_END',
      payload: { frame, isInitialZeroSync },
    });
  }

  /**
   * Publishes Host's live game canvas + audio MediaStream over the existing WebRTC connection
   * (Zero-Desync Remote Play mode) via in-band SDP renegotiation on the reliable channel.
   */
  public async publishHostStream(
    stream: MediaStream,
    opts?: { maxBitrateMbps?: number; maxFramerate?: number }
  ): Promise<void> {
    if (!this.pc) return;
    this.stopHostStream();
    const bitrate = Math.round(Math.max(1.5, Math.min(20, opts?.maxBitrateMbps ?? 6)) * 1_000_000);
    const fps = Math.max(15, Math.min(60, opts?.maxFramerate ?? 60));

    for (const track of stream.getTracks()) {
      if (track.kind === 'video') {
        try { (track as any).contentHint = 'motion'; } catch {}
      }
      const sender = this.pc.addTrack(track, stream);
      this.activeHostSenders.push(sender);

      if (track.kind === 'video') {
        try {
          const params = sender.getParameters();
          if (!params.encodings || params.encodings.length === 0) {
            params.encodings = [{}];
          }
          params.encodings[0].maxBitrate = bitrate;
          params.encodings[0].maxFramerate = fps;
          await sender.setParameters(params);
        } catch {}
      }
    }

    const offer = await this.pc.createOffer();
    await this.pc.setLocalDescription(offer);
    this.sendControl({
      type: 'MEDIA_OFFER',
      payload: { sdp: this.pc.localDescription?.sdp ?? offer.sdp },
    });
  }

  public stopHostStream(): void {
    if (this.pc) {
      for (const sender of this.activeHostSenders) {
        try {
          sender.track?.stop();
          this.pc.removeTrack(sender);
        } catch {}
      }
    }
    this.activeHostSenders = [];
  }

  /**
   * Sends ultra-low-latency 10-byte Guest input packet in Remote Play mode (zero lockstep stall).
   */
  public sendRemotePlayInput(mask: number, mouse: MouseFrameState): void {
    if (!this.fastChannel || this.fastChannel.readyState !== 'open') return;
    const buf = new ArrayBuffer(10);
    const view = new DataView(buf);
    view.setUint8(0, PACKET_TYPE.REMOTE_PLAY_INPUT);
    view.setUint16(1, mask & 0xffff, true);
    view.setUint16(3, mouse.nx & 0xffff, true);
    view.setUint16(5, mouse.ny & 0xffff, true);
    view.setUint8(7, mouse.buttons & 0xff);
    view.setInt8(8, Math.max(-127, Math.min(127, mouse.wheel | 0)));
    view.setUint8(9, mouse.active ? 1 : 0);
    try {
      this.fastChannel.send(buf);
      this.packetsSent++;
      this.bytesSentWindow += 10;
    } catch {}
  }

  private handleFastBinaryPacket(buf: ArrayBuffer): void {
    if (buf.byteLength < 1) return;
    const view = new DataView(buf);
    const type = view.getUint8(0);

    switch (type) {
      case PACKET_TYPE.INPUT_BUNDLE: {
        if (buf.byteLength < 10) return;
        const latestFrame = view.getUint32(1, true);
        const ackFrame = view.getUint32(5, true);
        const rawCount = view.getUint8(9);
        const hasMouse = (rawCount & 0x80) !== 0;
        const count = rawCount & 0x7f;
        let off = 10;
        if (buf.byteLength < off + count * 2) return;
        const inputs = new Uint16Array(count);
        for (let i = 0; i < count; i++) {
          inputs[i] = view.getUint16(off, true);
          off += 2;
        }
        let mouseStates: MouseFrameState[] | undefined;
        if (hasMouse && off < buf.byteLength) {
          const mCount = view.getUint8(off++);
          if (buf.byteLength >= off + mCount * 7) {
            mouseStates = [];
            for (let i = 0; i < mCount; i++) {
              mouseStates.push({
                nx: view.getUint16(off, true),
                ny: view.getUint16(off + 2, true),
                buttons: view.getUint8(off + 4),
                wheel: view.getInt8(off + 5),
                active: view.getUint8(off + 6) !== 0,
              });
              off += 7;
            }
          }
        }
        this.callbacks.onInputBundle({ latestFrame, ackFrame, inputs, mouseStates });
        break;
      }

      case PACKET_TYPE.PING: {
        if (buf.byteLength < 5) return;
        const seq = view.getUint32(1, true);
        const pongBuf = new ArrayBuffer(5);
        const pongView = new DataView(pongBuf);
        pongView.setUint8(0, PACKET_TYPE.PONG);
        pongView.setUint32(1, seq, true);
        if (this.fastChannel?.readyState === 'open') {
          this.fastChannel.send(pongBuf);
        }
        break;
      }

      case PACKET_TYPE.PONG: {
        if (buf.byteLength < 5) return;
        const seq = view.getUint32(1, true);
        const sentTime = this.pingSentTimes.get(seq);
        if (sentTime !== undefined) {
          this.pingSentTimes.delete(seq);
          const rtt = Math.max(1, performance.now() - sentTime);
          this.rttHistory.push(rtt);
          if (this.rttHistory.length > 20) this.rttHistory.shift();
          const avgRtt = this.rttHistory.reduce((acc, v) => acc + v, 0) / this.rttHistory.length;
          const variance =
            this.rttHistory.reduce((acc, v) => acc + Math.abs(v - avgRtt), 0) / this.rttHistory.length;
          this.callbacks.onPingUpdate(Math.round(avgRtt), Math.round(variance));
        }
        break;
      }

      case PACKET_TYPE.CHECKSUM: {
        if (buf.byteLength < 9) return;
        const frame = view.getUint32(1, true);
        const checksum = view.getUint32(5, true);
        this.callbacks.onChecksum(frame, checksum);
        break;
      }

      case PACKET_TYPE.REMOTE_PLAY_INPUT: {
        if (buf.byteLength < 10) return;
        const mask = view.getUint16(1, true);
        const mouse: MouseFrameState = {
          nx: view.getUint16(3, true),
          ny: view.getUint16(5, true),
          buttons: view.getUint8(7),
          wheel: view.getInt8(8),
          active: view.getUint8(9) !== 0,
        };
        this.callbacks.onRemotePlayInput?.({ mask, mouse });
        break;
      }
    }
  }

  private startPingLoop(): void {
    this.stopPingLoop();
    this.pingTimer = window.setInterval(() => {
      if (!this.fastChannel || this.fastChannel.readyState !== 'open') return;
      if (this.lastPacketReceivedAt > 0 && Date.now() - this.lastPacketReceivedAt > 4500) {
        this.fireDisconnected('Peer connection lost (timeout)');
        return;
      }
      const seq = ++this.pingSeq;
      this.pingSentTimes.set(seq, performance.now());
      if (this.pingSentTimes.size > 50) {
        const firstKey = this.pingSentTimes.keys().next().value;
        if (firstKey !== undefined) this.pingSentTimes.delete(firstKey);
      }
      const buf = new ArrayBuffer(5);
      const view = new DataView(buf);
      view.setUint8(0, PACKET_TYPE.PING);
      view.setUint32(1, seq, true);
      try {
        this.fastChannel.send(buf);
      } catch {}
    }, 500);
  }

  private stopPingLoop(): void {
    if (this.pingTimer !== null) {
      clearInterval(this.pingTimer);
      this.pingTimer = null;
    }
  }

  /**
   * Inspects active WebRTC ICE candidate pair & connection state for 10-second telemetry heartbeat.
   */
  public async getConnectionTelemetry(): Promise<{
    p2pConnected: boolean;
    iceType: 'host' | 'srflx' | 'prflx' | 'relay' | 'unknown';
    rttMs: number;
  }> {
    const pc = this.pc;
    const dcOpen = Boolean(this.fastChannel && this.fastChannel.readyState === 'open');
    if (!pc) return { p2pConnected: false, iceType: 'unknown', rttMs: 0 };
    const connected =
      dcOpen && (pc.connectionState === 'connected' || pc.iceConnectionState === 'connected' || pc.iceConnectionState === 'completed');
    let iceType: 'host' | 'srflx' | 'prflx' | 'relay' | 'unknown' = 'unknown';
    let rttMs = this.rttHistory.length
      ? Math.round(this.rttHistory.reduce((a, v) => a + v, 0) / this.rttHistory.length)
      : 0;
    try {
      const stats = await pc.getStats();
      let selectedLocalId = '';
      let selectedRemoteId = '';
      stats.forEach((rep: any) => {
        if (rep.type === 'candidate-pair' && (rep.nominated || rep.state === 'succeeded')) {
          if (rep.selected || !selectedLocalId) {
            selectedLocalId = rep.localCandidateId || '';
            selectedRemoteId = rep.remoteCandidateId || '';
            if (typeof rep.currentRoundTripTime === 'number' && rep.currentRoundTripTime > 0) {
              rttMs = Math.round(rep.currentRoundTripTime * 1000);
            }
          }
        }
      });
      if (selectedLocalId || selectedRemoteId) {
        stats.forEach((rep: any) => {
          if (rep.id === selectedLocalId || rep.id === selectedRemoteId) {
            const ct = String(rep.candidateType || '').toLowerCase();
            if (ct === 'relay') iceType = 'relay';
            else if (iceType !== 'relay' && (ct === 'host' || ct === 'srflx' || ct === 'prflx')) {
              iceType = ct as 'host' | 'srflx' | 'prflx';
            }
          }
        });
      }
    } catch {}
    return { p2pConnected: connected, iceType, rttMs };
  }

  public destroy(): void {
    this.disconnectFired = false;
    this.lastPacketReceivedAt = 0;
    this.stopPingLoop();
    if (this.fastChannel) {
      this.fastChannel.onopen = null;
      this.fastChannel.onclose = null;
      this.fastChannel.onerror = null;
      this.fastChannel.onmessage = null;
      try { this.fastChannel.close(); } catch {}
      this.fastChannel = null;
    }
    if (this.reliableChannel) {
      this.reliableChannel.onopen = null;
      this.reliableChannel.onclose = null;
      this.reliableChannel.onerror = null;
      this.reliableChannel.onmessage = null;
      try { this.reliableChannel.close(); } catch {}
      this.reliableChannel = null;
    }
    if (this.pc) {
      this.pc.onconnectionstatechange = null;
      this.pc.oniceconnectionstatechange = null;
      this.pc.ontrack = null;
      this.pc.ondatachannel = null;
      try { this.pc.close(); } catch {}
      this.pc = null;
    }
  }
}

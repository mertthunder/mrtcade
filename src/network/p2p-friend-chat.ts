/**
 * Zero-Server-Storage P2P Friend Chat (WebRTC DataChannel)
 *
 * - The mrtcade server ONLY forwards transient WebRTC SDP/ICE signaling packets
 *   between two currently-online friends. Zero messages are ever written to server
 *   disk or stored in server memory.
 * - All chat messages and room invites flow directly peer-to-peer over a
 *   DTLS-encrypted RTCDataChannel and live strictly in ephemeral client RAM.
 */

import { detectPlatform, getClientId } from './presence';

export interface IncomingRoomInvite {
  fromUserId: string;
  fromUsername: string;
  fromAvatar: string;
  roomCode: string;
  game: string;
  consoleType: string;
  ts: number;
}

export interface P2PChatMessage {
  id: string;
  from: 'me' | 'peer' | 'system';
  senderName: string;
  text: string;
  ts: number;
  inviteRoomCode?: string;
  inviteGame?: string;
}

export type P2PPeerState = 'idle' | 'connecting' | 'connected' | 'offline';

export interface PeerChatSessionView {
  peerId: string;
  peerName: string;
  peerAvatar: string;
  state: P2PPeerState;
  unread: number;
  typing: boolean;
  messages: P2PChatMessage[];
}

interface InternalPeerSession {
  peerId: string;
  peerName: string;
  peerAvatar: string;
  pc: RTCPeerConnection | null;
  dc: RTCDataChannel | null;
  state: P2PPeerState;
  unread: number;
  typing: boolean;
  typingTimer: number | null;
  pendingIce: RTCIceCandidateInit[];
  pendingMessages: Array<{ type: 'msg'; text: string; ts: number } | { type: 'invite'; roomCode: string; game: string; ts: number }>;
  messages: P2PChatMessage[];
}

const DEFAULT_STUN: RTCIceServer[] = [
  { urls: 'stun:stun.l.google.com:19302' },
  { urls: 'stun:stun.cloudflare.com:3478' },
];

function toWsUrl(baseUrl: string): string {
  const clean = baseUrl.trim().replace(/\/+$/, '');
  if (!clean) return '';
  if (clean.startsWith('ws://') || clean.startsWith('wss://')) {
    return clean.endsWith('/ws') ? clean : `${clean}/ws`;
  }
  if (clean.startsWith('https://')) return `${clean.replace(/^https:/, 'wss:')}/ws`;
  if (clean.startsWith('http://')) return `${clean.replace(/^http:/, 'ws:')}/ws`;
  return `wss://${clean}/ws`;
}

export class P2PFriendChatManager {
  private ws: WebSocket | null = null;
  private pingTimer: number | null = null;
  private reconnectTimer: number | null = null;
  private serverUrl = '';
  private authToken = '';
  private myUserId = '';
  private myUsername = '';
  private iceServers: RTCIceServer[] = DEFAULT_STUN;
  private activePeerId = '';
  private sessions = new Map<string, InternalPeerSession>();
  private listeners = new Set<() => void>();
  private onIncomingCb?: (peerId: string, peerName: string, text: string) => void;
  private onRoomInviteCb?: (invite: IncomingRoomInvite) => void;
  private onDeviceSyncCb?: (fromClientId: string, signal: any) => void;
  private pendingDeviceSyncSignals: Array<{ targetClientId: string; signal: any }> = [];

  public getIceServers(): RTCIceServer[] {
    return this.iceServers.length ? this.iceServers : DEFAULT_STUN;
  }

  public setOnDeviceSyncSignal(cb: (fromClientId: string, signal: any) => void): void {
    this.onDeviceSyncCb = cb;
  }

  public sendDeviceSyncSignal(targetClientId: string, signal: any): void {
    if (!targetClientId || !signal) return;
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) {
      if (this.pendingDeviceSyncSignals.length >= 64) {
        this.pendingDeviceSyncSignals.shift();
      }
      this.pendingDeviceSyncSignals.push({ targetClientId, signal });
      this.openWs();
      return;
    }
    try {
      this.ws.send(JSON.stringify({ type: 'DEVICE_SYNC_SIGNAL', targetClientId, signal }));
    } catch {}
  }

  public subscribe(fn: () => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  public setOnIncomingMessage(cb: (peerId: string, peerName: string, text: string) => void): void {
    this.onIncomingCb = cb;
  }

  public setOnRoomInvite(cb: (invite: IncomingRoomInvite) => void): void {
    this.onRoomInviteCb = cb;
  }

  public sendInstantRoomInvite(toUserId: string, roomCode: string, game: string, consoleType = 'nes'): boolean {
    if (!toUserId || !roomCode) return false;
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) {
      this.openWs();
      return false;
    }
    try {
      this.ws.send(
        JSON.stringify({
          type: 'FRIEND_ROOM_INVITE',
          authToken: this.authToken || undefined,
          toUserId,
          roomCode,
          game,
          consoleType,
        })
      );
      return true;
    } catch {
      return false;
    }
  }

  private emit(): void {
    this.listeners.forEach((fn) => {
      try { fn(); } catch {}
    });
  }

  public setActivePeer(peerId: string): void {
    this.activePeerId = peerId;
    const s = this.sessions.get(peerId);
    if (s && s.unread > 0) {
      s.unread = 0;
      this.emit();
    }
  }

  public getTotalUnread(): number {
    let total = 0;
    for (const s of this.sessions.values()) total += s.unread;
    return total;
  }

  public getSessionView(peerId: string, fallbackName = '', fallbackAvatar = ''): PeerChatSessionView {
    const s = this.sessions.get(peerId);
    if (!s) {
      return {
        peerId,
        peerName: fallbackName,
        peerAvatar: fallbackAvatar,
        state: 'idle',
        unread: 0,
        typing: false,
        messages: [],
      };
    }
    return {
      peerId: s.peerId,
      peerName: s.peerName || fallbackName,
      peerAvatar: s.peerAvatar || fallbackAvatar,
      state: s.state,
      unread: s.unread,
      typing: s.typing,
      messages: [...s.messages],
    };
  }

  public connect(serverUrl: string, authToken: string, myUserId: string, myUsername: string): void {
    const cleanUrl = serverUrl.trim();
    const cleanTok = authToken.trim();
    if (!cleanUrl || !cleanTok || !myUserId) {
      this.disconnect();
      return;
    }
    const unchanged =
      this.serverUrl === cleanUrl &&
      this.authToken === cleanTok &&
      this.myUserId === myUserId &&
      this.ws &&
      (this.ws.readyState === WebSocket.OPEN || this.ws.readyState === WebSocket.CONNECTING);
    this.serverUrl = cleanUrl;
    this.authToken = cleanTok;
    this.myUserId = myUserId;
    this.myUsername = myUsername;
    if (unchanged) return;

    this.closeWsOnly();
    this.openWs();
  }

  public disconnect(): void {
    this.authToken = '';
    this.myUserId = '';
    this.closeWsOnly();
    for (const s of this.sessions.values()) {
      try { s.dc?.close(); } catch {}
      try { s.pc?.close(); } catch {}
      if (s.typingTimer !== null) clearTimeout(s.typingTimer);
    }
    this.sessions.clear();
    this.emit();
  }

  private closeWsOnly(): void {
    if (this.pingTimer !== null) {
      clearInterval(this.pingTimer);
      this.pingTimer = null;
    }
    if (this.reconnectTimer !== null) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (this.ws) {
      try { this.ws.close(); } catch {}
      this.ws = null;
    }
  }

  private openWs(): void {
    if (!this.authToken || !this.serverUrl) return;
    const wsUrl = toWsUrl(this.serverUrl);
    if (!wsUrl) return;
    try {
      const ws = new WebSocket(wsUrl);
      this.ws = ws;
      ws.onopen = () => {
        try {
          const plat = detectPlatform();
          const deviceName =
            plat === 'rust'
              ? 'Windows Rust'
              : plat === 'windows'
                ? 'Windows Desktop'
                : plat === 'android'
                  ? 'Android'
                  : 'Web Browser';
          ws.send(JSON.stringify({
            type: 'HELLO_CLIENT',
            authToken: this.authToken,
            nick: this.myUsername,
            clientId: getClientId(),
            platform: plat,
            deviceName,
          }));
        } catch {}
        while (this.pendingDeviceSyncSignals.length > 0 && ws.readyState === WebSocket.OPEN) {
          const item = this.pendingDeviceSyncSignals.shift();
          if (!item) break;
          try {
            ws.send(JSON.stringify({
              type: 'DEVICE_SYNC_SIGNAL',
              targetClientId: item.targetClientId,
              signal: item.signal,
            }));
          } catch {}
        }
        if (this.pingTimer !== null) clearInterval(this.pingTimer);
        this.pingTimer = window.setInterval(() => {
          if (ws.readyState === WebSocket.OPEN) {
            try { ws.send(JSON.stringify({ type: 'PING' })); } catch {}
          }
        }, 25_000);
      };
      ws.onmessage = (ev) => {
        try {
          const msg = JSON.parse(String(ev.data || '{}'));
          if (msg.type === 'SESSION_ASSIGNED' && Array.isArray(msg.iceServers) && msg.iceServers.length > 0) {
            this.iceServers = msg.iceServers;
          } else if (msg.type === 'P2P_CHAT_SIGNAL' && msg.fromUserId && msg.signal) {
            void this.handleIncomingSignal(
              String(msg.fromUserId),
              String(msg.fromUsername || 'Friend'),
              String(msg.fromAvatar || ''),
              msg.signal
            );
          } else if (msg.type === 'FRIEND_ROOM_INVITE' && msg.fromUserId && msg.roomCode) {
            this.onRoomInviteCb?.({
              fromUserId: String(msg.fromUserId),
              fromUsername: String(msg.fromUsername || 'Friend'),
              fromAvatar: String(msg.fromAvatar || ''),
              roomCode: String(msg.roomCode),
              game: String(msg.game || 'Game'),
              consoleType: String(msg.consoleType || 'nes'),
              ts: Number(msg.ts || Date.now()),
            });
          } else if (msg.type === 'DEVICE_SYNC_SIGNAL' && msg.fromClientId && msg.signal) {
            this.onDeviceSyncCb?.(String(msg.fromClientId), msg.signal);
          } else if (msg.type === 'P2P_CHAT_OFFLINE' && msg.toUserId) {
            const s = this.sessions.get(String(msg.toUserId));
            if (s) {
              s.state = 'offline';
              this.emit();
            }
          }
        } catch {}
      };
      ws.onclose = () => {
        if (this.ws === ws) this.ws = null;
        if (this.authToken && !this.reconnectTimer) {
          this.reconnectTimer = window.setTimeout(() => {
            this.reconnectTimer = null;
            this.openWs();
          }, 5000);
        }
      };
      ws.onerror = () => {};
    } catch {}
  }

  private sendSignal(toUserId: string, signal: unknown): void {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) {
      this.openWs();
      return;
    }
    try {
      this.ws.send(JSON.stringify({ type: 'P2P_CHAT_SIGNAL', toUserId, signal }));
    } catch {}
  }

  private ensureSession(peerId: string, peerName: string, peerAvatar: string): InternalPeerSession {
    let s = this.sessions.get(peerId);
    if (!s) {
      s = {
        peerId,
        peerName,
        peerAvatar,
        pc: null,
        dc: null,
        state: 'idle',
        unread: 0,
        typing: false,
        typingTimer: null,
        pendingIce: [],
        pendingMessages: [],
        messages: [],
      };
      this.sessions.set(peerId, s);
    } else {
      if (peerName) s.peerName = peerName;
      if (peerAvatar) s.peerAvatar = peerAvatar;
    }
    return s;
  }

  private attachDataChannel(s: InternalPeerSession, dc: RTCDataChannel): void {
    s.dc = dc;
    dc.onopen = () => {
      s.state = 'connected';
      // Flush any queued messages sent while connecting
      while (s.pendingMessages.length > 0 && dc.readyState === 'open') {
        const pkt = s.pendingMessages.shift()!;
        try { dc.send(JSON.stringify(pkt)); } catch {}
      }
      this.emit();
    };
    dc.onclose = () => {
      if (s.dc === dc) {
        s.dc = null;
        s.state = 'idle';
        s.typing = false;
        this.emit();
      }
    };
    dc.onerror = () => {
      if (s.dc === dc) {
        s.state = 'offline';
        this.emit();
      }
    };
    dc.onmessage = (ev) => {
      try {
        const pkt = JSON.parse(String(ev.data || '{}'));
        if (pkt.type === 'typing') {
          s.typing = Boolean(pkt.active);
          if (s.typingTimer !== null) clearTimeout(s.typingTimer);
          if (s.typing) {
            s.typingTimer = window.setTimeout(() => {
              s.typing = false;
              this.emit();
            }, 3500);
          }
          this.emit();
          return;
        }
        if (pkt.type === 'msg' && typeof pkt.text === 'string') {
          const text = pkt.text.trim().slice(0, 600);
          if (!text) return;
          s.typing = false;
          s.messages.push({
            id: `m_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
            from: 'peer',
            senderName: s.peerName,
            text,
            ts: Number(pkt.ts) || Date.now(),
          });
          if (s.messages.length > 150) s.messages.shift();
          if (this.activePeerId !== s.peerId) s.unread++;
          this.onIncomingCb?.(s.peerId, s.peerName, text);
          this.emit();
        } else if (pkt.type === 'invite' && typeof pkt.roomCode === 'string') {
          const code = pkt.roomCode.trim().slice(0, 24);
          const game = String(pkt.game || 'Netplay Room').slice(0, 64);
          s.messages.push({
            id: `inv_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
            from: 'peer',
            senderName: s.peerName,
            text: game,
            ts: Number(pkt.ts) || Date.now(),
            inviteRoomCode: code,
            inviteGame: game,
          });
          if (this.activePeerId !== s.peerId) s.unread++;
          this.onIncomingCb?.(s.peerId, s.peerName, `Room Invite: ${game}`);
          this.emit();
        }
      } catch {}
    };
  }

  private createPeerConnection(s: InternalPeerSession): RTCPeerConnection {
    if (s.pc) {
      try { s.pc.close(); } catch {}
    }
    const pc = new RTCPeerConnection({ iceServers: this.iceServers });
    s.pc = pc;
    pc.onicecandidate = (ev) => {
      if (ev.candidate) {
        this.sendSignal(s.peerId, { kind: 'ice', candidate: ev.candidate.toJSON() });
      }
    };
    pc.ondatachannel = (ev) => {
      this.attachDataChannel(s, ev.channel);
    };
    pc.onconnectionstatechange = () => {
      if (pc.connectionState === 'failed' || pc.connectionState === 'disconnected' || pc.connectionState === 'closed') {
        if (s.pc === pc) {
          s.state = 'idle';
          this.emit();
        }
      }
    };
    return pc;
  }

  public async connectToFriend(peerId: string, peerName: string, peerAvatar = ''): Promise<void> {
    const s = this.ensureSession(peerId, peerName, peerAvatar);
    if (s.dc && s.dc.readyState === 'open') {
      s.state = 'connected';
      this.emit();
      return;
    }
    if (s.state === 'connecting') return;
    s.state = 'connecting';
    this.emit();

    try {
      const pc = this.createPeerConnection(s);
      const dc = pc.createDataChannel('mrtcade-p2p-chat', { ordered: true });
      this.attachDataChannel(s, dc);
      const offer = await pc.createOffer();
      await pc.setLocalDescription(offer);
      this.sendSignal(peerId, { kind: 'offer', sdp: offer });
    } catch {
      s.state = 'offline';
      this.emit();
    }
  }

  private async handleIncomingSignal(
    fromUserId: string,
    fromUsername: string,
    fromAvatar: string,
    signal: any
  ): Promise<void> {
    const s = this.ensureSession(fromUserId, fromUsername, fromAvatar);
    try {
      if (signal.kind === 'offer' && signal.sdp) {
        // Polite tie-break if both friends initiated simultaneously
        const glare = s.pc && s.pc.signalingState !== 'stable';
        if (glare && this.myUserId > fromUserId) {
          return; // Impolite side ignores colliding offer; peer will accept ours
        }
        s.state = 'connecting';
        this.emit();
        const pc = this.createPeerConnection(s);
        await pc.setRemoteDescription(new RTCSessionDescription(signal.sdp));
        for (const c of s.pendingIce) {
          try { await pc.addIceCandidate(new RTCIceCandidate(c)); } catch {}
        }
        s.pendingIce = [];
        const answer = await pc.createAnswer();
        await pc.setLocalDescription(answer);
        this.sendSignal(fromUserId, { kind: 'answer', sdp: answer });
      } else if (signal.kind === 'answer' && signal.sdp && s.pc) {
        if (s.pc.signalingState === 'have-local-offer') {
          await s.pc.setRemoteDescription(new RTCSessionDescription(signal.sdp));
          for (const c of s.pendingIce) {
            try { await s.pc.addIceCandidate(new RTCIceCandidate(c)); } catch {}
          }
          s.pendingIce = [];
        }
      } else if (signal.kind === 'ice' && signal.candidate) {
        if (s.pc && s.pc.remoteDescription) {
          try { await s.pc.addIceCandidate(new RTCIceCandidate(signal.candidate)); } catch {}
        } else {
          s.pendingIce.push(signal.candidate);
        }
      }
    } catch {}
  }

  public async sendMessage(peerId: string, peerName: string, peerAvatar: string, rawText: string): Promise<void> {
    const text = rawText.trim().slice(0, 600);
    if (!text) return;
    const s = this.ensureSession(peerId, peerName, peerAvatar);
    const ts = Date.now();
    s.messages.push({
      id: `me_${ts}_${Math.random().toString(36).slice(2, 6)}`,
      from: 'me',
      senderName: this.myUsername || 'Me',
      text,
      ts,
    });
    if (s.messages.length > 150) s.messages.shift();
    if (s.dc && s.dc.readyState === 'open') {
      try {
        s.dc.send(JSON.stringify({ type: 'msg', text, ts }));
      } catch {}
    } else {
      s.pendingMessages.push({ type: 'msg', text, ts });
      void this.connectToFriend(peerId, peerName, peerAvatar);
    }
    this.emit();
  }

  public async sendRoomInvite(peerId: string, peerName: string, peerAvatar: string, roomCode: string, game: string): Promise<void> {
    const s = this.ensureSession(peerId, peerName, peerAvatar);
    const ts = Date.now();
    s.messages.push({
      id: `inv_${ts}_${Math.random().toString(36).slice(2, 6)}`,
      from: 'me',
      senderName: this.myUsername || 'Me',
      text: game,
      ts,
      inviteRoomCode: roomCode,
      inviteGame: game,
    });
    const pkt = { type: 'invite' as const, roomCode, game, ts };
    if (s.dc && s.dc.readyState === 'open') {
      try { s.dc.send(JSON.stringify(pkt)); } catch {}
    } else {
      s.pendingMessages.push(pkt);
      void this.connectToFriend(peerId, peerName, peerAvatar);
    }
    this.emit();
  }

  public sendTyping(peerId: string, active: boolean): void {
    const s = this.sessions.get(peerId);
    if (s?.dc && s.dc.readyState === 'open') {
      try { s.dc.send(JSON.stringify({ type: 'typing', active })); } catch {}
    }
  }
}

import { customAlphabet } from 'nanoid';
import type { ConsoleType, SignalingPayload } from '../types';
import { detectPlatform, getClientId } from './presence';

const generateId = customAlphabet(
  '23456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz',
  8
);

const FALLBACK_TRACKER_URLS = [
  'wss://tracker.openwebtorrent.com',
  'wss://tracker.webtorrent.dev',
  'wss://tracker.btorrent.xyz',
];

export interface ServerSessionInfo {
  fakeIp: string;
  iceServers: RTCIceServer[];
  onlineCount: number;
  roomCount: number;
}

export interface RoomListingMeta {
  nick: string;
  romName: string;
  consoleType: ConsoleType;
  isPublic: boolean;
  password?: string;
  connectionMode?: 'direct-p2p' | 'relay';
  authToken?: string;
  maxPlayers?: number;
  allowSpectators?: boolean;
}

export interface LobbyRoomItem {
  roomCode: string;
  hostNick: string;
  guestNick: string;
  hostFakeIp: string;
  romName: string;
  consoleType: string;
  state: 'waiting' | 'playing';
  players: number;
  maxPlayers?: number;
  spectators?: number;
  allowSpectators?: boolean;
  hasPassword?: boolean;
  isDemo?: boolean;
}

export function createNanoidRoomCode(): string {
  return generateId();
}

async function roomCodeToInfoHashBinary(roomCode: string): Promise<string> {
  const clean = roomCode.trim();
  const data = new TextEncoder().encode(`mrtcade-p2p-v2:${clean}`);
  if (typeof crypto !== 'undefined' && crypto.subtle) {
    const digest = await crypto.subtle.digest('SHA-1', data);
    const bytes = new Uint8Array(digest);
    let bin = '';
    for (let i = 0; i < 20; i++) bin += String.fromCharCode(bytes[i]);
    return bin;
  }
  const out = new Uint8Array(20);
  let h = 0x811c9dc5;
  for (let i = 0; i < 20; i++) {
    h ^= data[i % data.length] + i;
    h = Math.imul(h, 0x01000193);
    out[i] = (h >>> 0) & 0xff;
  }
  let bin = '';
  for (let i = 0; i < 20; i++) bin += String.fromCharCode(out[i]);
  return bin;
}

function randomBinaryId20(): string {
  const bytes = new Uint8Array(20);
  crypto.getRandomValues(bytes);
  let bin = '';
  for (let i = 0; i < 20; i++) bin += String.fromCharCode(bytes[i]);
  return bin;
}

function toWsUrl(serverBaseUrl: string): string {
  const trimmed = serverBaseUrl.trim().replace(/\/+$/, '');
  if (!trimmed) return '';
  if (trimmed.startsWith('ws://') || trimmed.startsWith('wss://')) {
    return trimmed.endsWith('/ws') ? trimmed : `${trimmed}/ws`;
  }
  if (trimmed.startsWith('https://')) return `${trimmed.replace(/^https:/, 'wss:')}/ws`;
  if (trimmed.startsWith('http://')) return `${trimmed.replace(/^http:/, 'ws:')}/ws`;
  return `wss://${trimmed}/ws`;
}

/**
 * Dual-Mode Room Signaler:
 * 1. Primary: Self-Hosted mrtcade Server (Ubuntu/Docker) -> Assigns Steam-style Fake IP (10.64.x.y),
 *    provides TURN/Relay credentials, updates Live Lobby telemetry, and exchanges SDP cleanly.
 * 2. Fallback: Same-PC BroadcastChannel + Public WebTorrent WebSocket Trackers (zero-server mode).
 */
export class NanoidRoomSignaler {
  private sockets: WebSocket[] = [];
  private serverWs: WebSocket | null = null;
  private serverPingTimer: number | null = null;
  private serverReconnectTimer: number | null = null;
  private bc: BroadcastChannel | null = null;
  private announceInterval: number | null = null;
  private closed = false;
  private peerId = randomBinaryId20();

  private serverUrl = '';
  private authToken = '';
  private activeHostNick = 'Oyuncu';
  private activeHostPassword = '';
  public sessionInfo: ServerSessionInfo | null = null;
  public onSpectateJoin?: (spectatorId: string, nick: string) => void;
  public onSpectateAnswer?: (spectatorId: string, sdp: string) => void;
  public onSpectateIce?: (spectatorId: string, candidate: RTCIceCandidateInit) => void;
  public onSpectateLeave?: (spectatorId: string) => void;
  public onPeerLeft?: (role: 'host' | 'guest', reason: string) => void;
  public onRemotePlayMessage?: (msg: any) => void;
  public onRemotePlayOpen?: () => void;
  private rpWs: WebSocket | null = null;
  private rpPingTimer: number | null = null;
  private rpReconnectTimer: number | null = null;
  private rpAutoReconnect = false;
  private rpNick = 'Oyuncu';

  public setServerUrl(url: string): void {
    this.serverUrl = url.trim();
  }

  public setAuthToken(token: string): void {
    this.authToken = token.trim();
  }

  /**
   * Connects briefly to the self-hosted mrtcade server to acquire a Steam-style Fake IP & TURN relay config.
   */
  public async acquireFakeIpSession(nick: string): Promise<ServerSessionInfo | null> {
    const wsUrl = toWsUrl(this.serverUrl);
    if (!wsUrl) return null;

    return new Promise((resolve) => {
      let settled = false;
      const done = (info: ServerSessionInfo | null) => {
        if (settled) return;
        settled = true;
        resolve(info);
      };

      const timeout = window.setTimeout(() => done(null), 5000);
      try {
        const ws = new WebSocket(wsUrl);
        ws.onopen = () => {
          ws.send(JSON.stringify({ type: 'HELLO_CLIENT', nick, authToken: this.authToken || undefined, clientId: getClientId(), platform: detectPlatform() }));
        };
        ws.onmessage = (ev) => {
          try {
            const msg = JSON.parse(String(ev.data));
            if (msg.type === 'SESSION_ASSIGNED') {
              clearTimeout(timeout);
              this.sessionInfo = {
                fakeIp: String(msg.fakeIp || '10.64.0.1'),
                iceServers: Array.isArray(msg.iceServers) ? msg.iceServers : [],
                onlineCount: Number(msg.onlineCount || 1),
                roomCount: Number(msg.roomCount || 0),
              };
              ws.close();
              done(this.sessionInfo);
            }
          } catch {}
        };
        ws.onerror = () => {
          clearTimeout(timeout);
          done(null);
        };
      } catch {
        clearTimeout(timeout);
        done(null);
      }
    });
  }

  public hostRoom(
    roomCode: string,
    offerPayload: SignalingPayload,
    onStatus?: (msg: string) => void,
    meta?: RoomListingMeta
  ): Promise<SignalingPayload> {
    this.destroy();
    this.closed = false;
    this.activeHostNick = meta?.nick ?? 'Oyuncu';
    const cleanCode = roomCode.trim();
    this.activeHostNick = meta?.nick ?? 'Oyuncu';
    this.activeHostPassword = (meta?.password ?? '').trim().slice(0, 32);
    const offerJson = JSON.stringify(offerPayload);

    return new Promise(async (resolve) => {
      let resolved = false;
      const finish = (answer: SignalingPayload) => {
        if (resolved || this.closed) return;
        resolved = true;
        // Keep serverWs alive briefly for live telemetry status update ("2/2 Oyunda")
        if (this.serverWs && this.serverWs.readyState === WebSocket.OPEN) {
          try {
            this.serverWs.send(JSON.stringify({ type: 'ROOM_STATUS', roomCode: cleanCode, state: 'playing' }));
          } catch {}
        }
        this.destroyTrackersOnly();
        resolve(answer);
      };

      // 1. Self-hosted mrtcade Virtual IP Signaling & Live Lobby Server
      const wsUrl = toWsUrl(this.serverUrl);
      if (wsUrl) {
        const connectHostWs = () => {
          if (this.closed) return;
          try {
            const sws = new WebSocket(wsUrl);
            this.serverWs = sws;
            sws.onopen = () => {
              if (this.authToken) {
                sws.send(JSON.stringify({ type: 'HELLO_CLIENT', nick: this.activeHostNick, authToken: this.authToken, clientId: getClientId(), platform: detectPlatform() }));
              }
              sws.send(
                JSON.stringify({
                  type: 'HOST_ROOM',
                  roomCode: cleanCode,
                  offer: offerPayload,
                  nick: this.activeHostNick,
                  romName: meta?.romName ?? offerPayload.romName,
                  consoleType: meta?.consoleType ?? offerPayload.consoleType,
                  isPublic: meta?.isPublic ?? true,
                  password: this.activeHostPassword,
                  connectionMode: meta?.connectionMode || 'direct-p2p',
                  authToken: meta?.authToken || undefined,
                  maxPlayers: meta?.maxPlayers || 2,
                  allowSpectators: meta?.allowSpectators !== false,
                })
              );
              if (this.serverPingTimer !== null) clearInterval(this.serverPingTimer);
              this.serverPingTimer = window.setInterval(() => {
                if (sws.readyState === WebSocket.OPEN) {
                  try { sws.send(JSON.stringify({ type: 'PING' })); } catch {}
                }
              }, 25000);
              onStatus?.(
                meta?.isPublic === false
                  ? `Private room active (${cleanCode}) — hidden from Live Rooms. Share code or switch to Public.`
                  : `Room is LIVE in Live Rooms (${cleanCode}). Waiting for friend…`
              );
            };
            sws.onmessage = (ev) => {
              try {
                const msg = JSON.parse(String(ev.data));
                if (msg.type === 'SESSION_ASSIGNED' && msg.fakeIp) {
                  this.sessionInfo = {
                    fakeIp: String(msg.fakeIp),
                    iceServers: Array.isArray(msg.iceServers) ? msg.iceServers : [],
                    onlineCount: Number(msg.onlineCount || 1),
                    roomCount: Number(msg.roomCount || 1),
                  };
                } else if (msg.type === 'ROOM_HOSTED') {
                  onStatus?.(
                    msg.isPublic === false
                      ? `Private room active (${cleanCode}) — hidden from Live Rooms. Share code or switch to Public.`
                      : `Room is LIVE in Live Rooms (${cleanCode}). Waiting for friend…`
                  );
                } else if (msg.type === 'GUEST_ANSWER' && msg.answer?.type === 'answer') {
                  finish(msg.answer as SignalingPayload);
                } else if (msg.type === 'SPECTATE_JOIN' && msg.spectatorId) {
                  this.onSpectateJoin?.(String(msg.spectatorId), String(msg.nick || 'Seyirci'));
                } else if (msg.type === 'SPECTATE_ANSWER' && msg.spectatorId && msg.sdp) {
                  this.onSpectateAnswer?.(String(msg.spectatorId), String(msg.sdp));
                } else if (msg.type === 'SPECTATE_ICE' && msg.spectatorId && msg.candidate) {
                  this.onSpectateIce?.(String(msg.spectatorId), msg.candidate as RTCIceCandidateInit);
                } else if (msg.type === 'SPECTATE_LEAVE' && msg.spectatorId) {
                  this.onSpectateLeave?.(String(msg.spectatorId));
                } else if (msg.type === 'PEER_LEFT') {
                  this.onPeerLeft?.(msg.role === 'host' ? 'host' : 'guest', String(msg.reason || 'peer_left'));
                } else if (typeof msg.type === 'string' && msg.type.startsWith('RP_')) {
                  this.onRemotePlayMessage?.(msg);
                }
              } catch {}
            };
            sws.onerror = () => {
              onStatus?.(`Canlı lobi sunucusuna bağlanılamadı (${wsUrl}) — yedek P2P aktif.`);
            };
            sws.onclose = () => {
              if (this.serverPingTimer !== null) {
                clearInterval(this.serverPingTimer);
                this.serverPingTimer = null;
              }
              if (!this.closed && this.serverWs === sws) {
                this.serverReconnectTimer = window.setTimeout(connectHostWs, 2500);
              }
            };
          } catch {}
        };
        connectHostWs();
      }

      // 2. Same-machine BroadcastChannel (<10ms local test)
      try {
        this.bc = new BroadcastChannel(`mrtcade-room-${cleanCode}`);
        this.bc.onmessage = (ev) => {
          const data = ev.data;
          if (!data) return;
          if (data.type === 'GUEST_SEEK') {
            this.bc?.postMessage({ type: 'HOST_OFFER', payload: offerPayload });
          } else if (data.type === 'GUEST_ANSWER' && data.payload?.type === 'answer') {
            finish(data.payload as SignalingPayload);
          }
        };
        this.bc.postMessage({ type: 'HOST_OFFER', payload: offerPayload });
      } catch {}

      // 3. Fallback Public WebSocket Trackers (so serverless mode always works too)
      const infoHash = await roomCodeToInfoHashBinary(cleanCode);
      const sendHostAnnounce = (ws: WebSocket) => {
        if (ws.readyState !== WebSocket.OPEN || resolved || this.closed) return;
        const msg = {
          action: 'announce',
          info_hash: infoHash,
          peer_id: this.peerId,
          numwant: 5,
          uploaded: 0,
          downloaded: 0,
          left: 1,
          offers: [{ offer_id: randomBinaryId20(), offer: { type: 'offer', sdp: offerJson } }],
        };
        try {
          ws.send(JSON.stringify(msg));
        } catch {}
      };

      let connectedTrackers = 0;
      for (const url of FALLBACK_TRACKER_URLS) {
        try {
          const ws = new WebSocket(url);
          this.sockets.push(ws);
          ws.onopen = () => {
            connectedTrackers++;
            if (connectedTrackers === 1 && !wsUrl && onStatus) {
              onStatus(`Oda aktif (${cleanCode}). Arkadaşının kodu girip katılması bekleniyor…`);
            }
            sendHostAnnounce(ws);
          };
          ws.onmessage = (ev) => {
            try {
              const data = JSON.parse(String(ev.data));
              if (data.answer && data.answer.sdp) {
                const parsed = JSON.parse(data.answer.sdp) as SignalingPayload;
                if (parsed && parsed.type === 'answer') finish(parsed);
              }
              if (data.offer && data.peer_id !== this.peerId) {
                sendHostAnnounce(ws);
              }
            } catch {}
          };
        } catch {}
      }

      this.announceInterval = window.setInterval(() => {
        this.bc?.postMessage({ type: 'HOST_OFFER', payload: offerPayload });
        for (const ws of this.sockets) sendHostAnnounce(ws);
      }, 2500);
    });
  }

  public joinRoom(
    roomCode: string,
    createAnswerFn: (offer: SignalingPayload) => Promise<SignalingPayload>,
    onStatus?: (msg: string) => void,
    guestNick = 'Oyuncu',
    password = ''
  ): Promise<SignalingPayload> {
    this.destroy();
    this.closed = false;
    this.activeHostNick = guestNick || 'Oyuncu';
    const cleanCode = roomCode.trim();

    return new Promise(async (resolve, reject) => {
      let handlingOffer = false;
      let resolved = false;

      const timeoutId = window.setTimeout(() => {
        if (!resolved) {
          this.destroy();
          reject(
            new Error(
              `"${cleanCode}" odası bulunamadı. Kodun doğru olduğundan ve oda sahibinin beklediğinden emin ol.`
            )
          );
        }
      }, 25000);

      const finish = (offer: SignalingPayload) => {
        if (resolved) return;
        resolved = true;
        clearTimeout(timeoutId);
        setTimeout(() => this.destroyTrackersOnly(), 1500);
        resolve(offer);
      };

      // 1. Self-hosted mrtcade Fake IP Signaling Server
      const wsUrl = toWsUrl(this.serverUrl);
      if (wsUrl) {
        try {
          const sws = new WebSocket(wsUrl);
          this.serverWs = sws;
          sws.onopen = () => {
            if (this.authToken) {
              sws.send(JSON.stringify({ type: 'HELLO_CLIENT', nick: guestNick, authToken: this.authToken, clientId: getClientId(), platform: detectPlatform() }));
            }
            sws.send(
              JSON.stringify({
                type: 'JOIN_ROOM',
                roomCode: cleanCode,
                nick: guestNick,
                password: password.trim().slice(0, 32),
              })
            );
          };
          sws.onmessage = async (ev) => {
            if (handlingOffer || resolved) return;
            try {
              const msg = JSON.parse(String(ev.data));
              if (msg.type === 'SESSION_ASSIGNED' && msg.fakeIp) {
                this.sessionInfo = {
                  fakeIp: String(msg.fakeIp),
                  iceServers: Array.isArray(msg.iceServers) ? msg.iceServers : [],
                  onlineCount: Number(msg.onlineCount || 1),
                  roomCount: Number(msg.roomCount || 0),
                };
                return;
              }
              if (msg.type === 'ROOM_ERROR' && msg.error) {
                clearTimeout(timeoutId);
                resolved = true;
                this.destroy();
                reject(new Error(String(msg.error)));
                return;
              }
              if (msg.type === 'HOST_OFFER' && msg.offer?.sdp) {
                handlingOffer = true;
                onStatus?.('Oda bulundu, güvenli bağlantı kuruluyor…');
                const offer = msg.offer as SignalingPayload;
                const answer = await createAnswerFn(offer);
                if (sws.readyState === WebSocket.OPEN) {
                  sws.send(JSON.stringify({ type: 'GUEST_ANSWER', roomCode: cleanCode, answer }));
                }
                finish(offer);
              }
            } catch (err) {
              handlingOffer = false;
              console.warn('[mrtcade] joinRoom offer handling error:', err);
            }
          };
        } catch {}
      }

      // 2. Same-machine BroadcastChannel
      try {
        this.bc = new BroadcastChannel(`mrtcade-room-${cleanCode}`);
        this.bc.onmessage = async (ev) => {
          const data = ev.data;
          if (!data || handlingOffer || resolved) return;
          if (data.type === 'HOST_OFFER' && data.payload?.type === 'offer') {
            handlingOffer = true;
            try {
              const offer = data.payload as SignalingPayload;
              const answer = await createAnswerFn(offer);
              this.bc?.postMessage({ type: 'GUEST_ANSWER', payload: answer });
              finish(offer);
            } catch {
              handlingOffer = false;
            }
          }
        };
        this.bc.postMessage({ type: 'GUEST_SEEK' });
      } catch {}

      // 3. Fallback Public WebSocket Trackers
      const infoHash = await roomCodeToInfoHashBinary(cleanCode);
      const sendGuestSeek = (ws: WebSocket) => {
        if (ws.readyState !== WebSocket.OPEN || resolved || this.closed) return;
        const msg = {
          action: 'announce',
          info_hash: infoHash,
          peer_id: this.peerId,
          numwant: 5,
          uploaded: 0,
          downloaded: 0,
          left: 1,
          offers: [{ offer_id: randomBinaryId20(), offer: { type: 'offer', sdp: JSON.stringify({ seek: true }) } }],
        };
        try {
          ws.send(JSON.stringify(msg));
        } catch {}
      };

      for (const url of FALLBACK_TRACKER_URLS) {
        try {
          const ws = new WebSocket(url);
          this.sockets.push(ws);
          ws.onopen = () => sendGuestSeek(ws);
          ws.onmessage = async (ev) => {
            if (handlingOffer || resolved) return;
            try {
              const data = JSON.parse(String(ev.data));
              if (data.offer && data.offer.sdp && data.peer_id !== this.peerId) {
                const parsed = JSON.parse(data.offer.sdp);
                if (parsed && parsed.type === 'offer' && parsed.sdp) {
                  handlingOffer = true;
                  onStatus?.('Oda bulundu, P2P el sıkışması tamamlanıyor…');
                  const offerPayload = parsed as SignalingPayload;
                  const answerPayload = await createAnswerFn(offerPayload);
                  const reply = {
                    action: 'announce',
                    info_hash: infoHash,
                    peer_id: this.peerId,
                    to_peer_id: data.peer_id,
                    offer_id: data.offer_id,
                    answer: { type: 'answer', sdp: JSON.stringify(answerPayload) },
                  };
                  for (const sock of this.sockets) {
                    if (sock.readyState === WebSocket.OPEN) {
                      try {
                        sock.send(JSON.stringify({ ...reply, to_peer_id: data.peer_id }));
                      } catch {}
                    }
                  }
                  finish(offerPayload);
                }
              }
            } catch {
              handlingOffer = false;
            }
          };
        } catch {}
      }

      this.announceInterval = window.setInterval(() => {
        this.bc?.postMessage({ type: 'GUEST_SEEK' });
        for (const ws of this.sockets) sendGuestSeek(ws);
      }, 2500);
    });
  }

  public updateActiveGame(romName: string, consoleType: ConsoleType): void {
    if (this.serverWs && this.serverWs.readyState === WebSocket.OPEN) {
      try {
        this.serverWs.send(JSON.stringify({ type: 'UPDATE_GAME', romName, consoleType }));
      } catch {}
    }
  }

  public sendLeaveRoom(roomCode?: string): void {
    if (this.serverWs && this.serverWs.readyState === WebSocket.OPEN) {
      try {
        this.serverWs.send(JSON.stringify({ type: 'LEAVE_ROOM', roomCode }));
      } catch {}
    }
  }

  public setRoomPublic(roomCode: string, isPublic: boolean): boolean {
    if (!this.serverWs || this.serverWs.readyState !== WebSocket.OPEN) return false;
    try {
      this.serverWs.send(JSON.stringify({ type: 'ROOM_SET_PUBLIC', roomCode, isPublic }));
      return true;
    } catch {
      return false;
    }
  }

  public setRoomAllowSpectators(roomCode: string, allowSpectators: boolean): boolean {
    if (!this.serverWs || this.serverWs.readyState !== WebSocket.OPEN) return false;
    try {
      this.serverWs.send(JSON.stringify({ type: 'ROOM_SET_SPECTATE', roomCode, allowSpectators }));
      return true;
    } catch {
      return false;
    }
  }

  public sendSpectateOffer(spectatorId: string, sdp: string): void {
    if (this.serverWs && this.serverWs.readyState === WebSocket.OPEN) {
      try {
        this.serverWs.send(JSON.stringify({ type: 'SPECTATE_OFFER', spectatorId, sdp }));
      } catch {}
    }
  }

  public sendSpectateIce(spectatorId: string, candidate: RTCIceCandidateInit): void {
    if (this.serverWs && this.serverWs.readyState === WebSocket.OPEN) {
      try {
        this.serverWs.send(JSON.stringify({ type: 'SPECTATE_ICE', spectatorId, candidate }));
      } catch {}
    }
  }

  public spectateRoom(
    roomCode: string,
    nick: string,
    password: string,
    onOffer: (
      sdp: string,
      romName: string,
      consoleType: ConsoleType,
      sendIce: (candidate: RTCIceCandidateInit) => void
    ) => Promise<string>,
    onError: (err: string) => void,
    onIce?: (candidate: RTCIceCandidateInit) => void,
    onEnded?: (reason: string) => void
  ): () => void {
    const wsUrl = toWsUrl(this.serverUrl);
    if (!wsUrl) {
      onError('Seyirci modu için sunucu bağlantısı gerekli.');
      return () => {};
    }
    const ws = new WebSocket(wsUrl);
    let pingTimer: number | null = null;
    const sendIce = (candidate: RTCIceCandidateInit) => {
      if (ws.readyState === WebSocket.OPEN) {
        try { ws.send(JSON.stringify({ type: 'SPECTATE_ICE', candidate })); } catch {}
      }
    };
    ws.onopen = () => {
      ws.send(
        JSON.stringify({
          type: 'SPECTATE_ROOM',
          roomCode: roomCode.trim(),
          nick: nick.trim().slice(0, 20) || 'Seyirci',
          password: password.trim().slice(0, 32),
        })
      );
      pingTimer = window.setInterval(() => {
        if (ws.readyState === WebSocket.OPEN) {
          try { ws.send(JSON.stringify({ type: 'PING' })); } catch {}
        }
      }, 25000);
    };
    ws.onmessage = async (ev) => {
      try {
        const msg = JSON.parse(String(ev.data));
        if (msg.type === 'SESSION_ASSIGNED' && msg.fakeIp) {
          this.sessionInfo = {
            fakeIp: String(msg.fakeIp),
            iceServers: Array.isArray(msg.iceServers) ? msg.iceServers : [],
            onlineCount: Number(msg.onlineCount || 1),
            roomCount: Number(msg.roomCount || 1),
          };
          return;
        }
        if (msg.type === 'ROOM_ERROR' && msg.error) {
          onError(String(msg.error));
          ws.close();
          return;
        }
        if (msg.type === 'SPECTATE_OFFER' && msg.sdp) {
          const answerSdp = await onOffer(
            String(msg.sdp),
            String(msg.romName || 'Canlı Maç'),
            (msg.consoleType || 'nes') as ConsoleType,
            sendIce
          );
          ws.send(JSON.stringify({ type: 'SPECTATE_ANSWER', roomCode: roomCode.trim(), sdp: answerSdp }));
        } else if (msg.type === 'SPECTATE_ICE' && msg.candidate) {
          onIce?.(msg.candidate as RTCIceCandidateInit);
        } else if (msg.type === 'SPECTATE_ENDED') {
          onEnded?.(String(msg.reason || 'host_left'));
          ws.close();
        }
      } catch (e: any) {
        onError(e?.message || 'Seyirci bağlantısı kurulamadı.');
      }
    };
    ws.onerror = () => onError('Seyirci sunucusuna bağlanılamadı.');
    ws.onclose = () => {
      if (pingTimer !== null) clearInterval(pingTimer);
    };
    return () => {
      if (pingTimer !== null) clearInterval(pingTimer);
      try { ws.close(); } catch {}
    };
  }

  public updateNick(nick: string): void {
    const clean = nick.trim().slice(0, 20) || 'Oyuncu';
    this.activeHostNick = clean;
    if (this.serverWs && this.serverWs.readyState === WebSocket.OPEN) {
      try {
        this.serverWs.send(JSON.stringify({ type: 'UPDATE_NICK', nick: clean }));
      } catch {}
    }
  }

  public sendRoomHeartbeat(payload: {
    roomCode: string;
    p2pConnected: boolean;
    iceType: string;
    rttMs: number;
    fps: number;
  }): void {
    if (this.serverWs && this.serverWs.readyState === WebSocket.OPEN) {
      try {
        this.serverWs.send(JSON.stringify({ type: 'ROOM_HEARTBEAT', ...payload }));
      } catch {}
    }
  }

  private destroyTrackersOnly(): void {
    if (this.announceInterval !== null) {
      clearInterval(this.announceInterval);
      this.announceInterval = null;
    }
    if (this.bc) {
      try {
        this.bc.close();
      } catch {}
      this.bc = null;
    }
    for (const ws of this.sockets) {
      try {
        ws.close();
      } catch {}
    }
    this.sockets = [];
  }

  public setRemotePlayAutoReconnect(enabled: boolean): void {
    this.rpAutoReconnect = enabled;
    if (!enabled && this.rpReconnectTimer !== null) {
      clearTimeout(this.rpReconnectTimer);
      this.rpReconnectTimer = null;
    }
  }

  public async connectRemotePlay(nick: string): Promise<WebSocket | null> {
    this.rpNick = nick.trim().slice(0, 24) || 'Oyuncu';
    if (this.rpWs && this.rpWs.readyState === WebSocket.OPEN) return this.rpWs;
    const wsUrl = toWsUrl(this.serverUrl);
    if (!wsUrl) return null;
    if (this.rpWs && this.rpWs.readyState === WebSocket.CONNECTING) {
      return new Promise((resolve) => {
        const ws = this.rpWs!;
        const t = window.setTimeout(() => resolve(null), 6000);
        ws.addEventListener('open', () => { clearTimeout(t); resolve(ws); }, { once: true });
        ws.addEventListener('error', () => { clearTimeout(t); resolve(null); }, { once: true });
      });
    }
    return new Promise((resolve) => {
      let settled = false;
      const done = (sock: WebSocket | null) => {
        if (settled) return;
        settled = true;
        resolve(sock);
      };
      const t = window.setTimeout(() => done(null), 6000);
      try {
        const ws = new WebSocket(wsUrl);
        this.rpWs = ws;
        ws.onopen = () => {
          clearTimeout(t);
          try {
            ws.send(JSON.stringify({
              type: 'HELLO_CLIENT',
              nick: this.rpNick,
              authToken: this.authToken || undefined,
              clientId: getClientId(),
              platform: detectPlatform(),
            }));
          } catch {}
          if (this.rpPingTimer !== null) clearInterval(this.rpPingTimer);
          this.rpPingTimer = window.setInterval(() => {
            if (ws.readyState === WebSocket.OPEN) {
              try { ws.send(JSON.stringify({ type: 'PING' })); } catch {}
            }
          }, 25000);
          try { this.onRemotePlayOpen?.(); } catch {}
          done(ws);
        };
        ws.onmessage = (ev) => {
          try {
            const msg = JSON.parse(String(ev.data));
            if (typeof msg?.type === 'string' && msg.type.startsWith('RP_')) {
              this.onRemotePlayMessage?.(msg);
            }
          } catch {}
        };
        ws.onerror = () => { clearTimeout(t); done(null); };
        ws.onclose = () => {
          if (this.rpPingTimer !== null) {
            clearInterval(this.rpPingTimer);
            this.rpPingTimer = null;
          }
          if (this.rpWs === ws) this.rpWs = null;
          done(null);
          if (this.rpAutoReconnect) {
            if (this.rpReconnectTimer !== null) clearTimeout(this.rpReconnectTimer);
            this.rpReconnectTimer = window.setTimeout(() => {
              this.rpReconnectTimer = null;
              if (this.rpAutoReconnect) void this.connectRemotePlay(this.rpNick);
            }, 3500);
          }
        };
      } catch {
        clearTimeout(t);
        done(null);
      }
    });
  }

  public async sendRemotePlay(payload: Record<string, any>, nick?: string): Promise<boolean> {
    const ws = await this.connectRemotePlay(nick || this.rpNick || this.activeHostNick);
    if (!ws || ws.readyState !== WebSocket.OPEN) return false;
    try {
      ws.send(JSON.stringify(payload));
      return true;
    } catch {
      return false;
    }
  }

  public closeRemotePlay(): void {
    this.rpAutoReconnect = false;
    if (this.rpReconnectTimer !== null) {
      clearTimeout(this.rpReconnectTimer);
      this.rpReconnectTimer = null;
    }
    if (this.rpPingTimer !== null) {
      clearInterval(this.rpPingTimer);
      this.rpPingTimer = null;
    }
    if (this.rpWs) {
      try { this.rpWs.close(); } catch {}
      this.rpWs = null;
    }
  }

  public destroy(): void {
    this.closed = true;
    this.destroyTrackersOnly();
    if (this.serverPingTimer !== null) {
      clearInterval(this.serverPingTimer);
      this.serverPingTimer = null;
    }
    if (this.serverReconnectTimer !== null) {
      clearTimeout(this.serverReconnectTimer);
      this.serverReconnectTimer = null;
    }
    if (this.serverWs) {
      try {
        this.serverWs.close();
      } catch {}
      this.serverWs = null;
    }
  }
}

/**
 * 4-Player Online Couch Co-op Star-Topology WebRTC Room Manager + Drop-In / Drop-Out.
 * Supports up to 4 active controller ports (P1 = Host or assigned, P2..P4 = Guests) plus
 * unlimited spectators, with live port reassignment without restarting the lobby.
 */

export type RoomPortSlot = 0 | 1 | 2 | 3 | 'spectator';

export interface MultiPeerMember {
  peerId: string;
  nick: string;
  port: RoomPortSlot;
  rttMs: number;
  lastMask: number;
  connected: boolean;
  dc?: RTCDataChannel | null;
  pc?: RTCPeerConnection | null;
}

export interface PortTableEntry {
  peerId: string;
  nick: string;
  port: RoomPortSlot;
  rttMs: number;
}

/**
 * Pure deterministic mapper: resolves [P1, P2, P3, P4] 16-bit controller masks
 * from the Host local mask/port and all connected peer masks/ports.
 */
export function resolvePortMasks(
  peers: Array<{ port: RoomPortSlot; lastMask: number; connected?: boolean }>,
  localMask: number,
  localPort: 0 | 1 | 2 | 3 = 0
): [number, number, number, number] {
  const masks: [number, number, number, number] = [0, 0, 0, 0];
  masks[localPort] = localMask & 0xffff;
  for (const p of peers) {
    if (p.connected === false) continue;
    if (p.port === 'spectator') continue;
    if (p.port >= 0 && p.port <= 3) {
      masks[p.port] |= p.lastMask & 0xffff;
    }
  }
  return masks;
}

/** Finds the lowest unoccupied controller port (1..3) for a newly joined drop-in peer. */
export function pickNextOpenPort(
  peers: Array<{ port: RoomPortSlot; connected?: boolean }>,
  localPort: 0 | 1 | 2 | 3 = 0
): RoomPortSlot {
  const used = new Set<number>([localPort]);
  for (const p of peers) {
    if (p.connected === false) continue;
    if (typeof p.port === 'number') used.add(p.port);
  }
  for (const slot of [1, 2, 3, 0] as const) {
    if (!used.has(slot)) return slot;
  }
  return 'spectator';
}

/** Swaps or moves a peer to targetPort cleanly so no two peers collide on the same player port. */
export function reassignPeerPort(
  peers: MultiPeerMember[],
  targetPeerId: string,
  nextPort: RoomPortSlot
): MultiPeerMember[] {
  const target = peers.find((p) => p.peerId === targetPeerId);
  if (!target) return peers;
  const oldPort = target.port;
  if (nextPort !== 'spectator') {
    for (const p of peers) {
      if (p.peerId !== targetPeerId && p.port === nextPort) {
        p.port = oldPort;
      }
    }
  }
  target.port = nextPort;
  return peers;
}

const DROP_IN_CHUNK_BYTES = 16 * 1024;

export class MultiPeerRoomManager {
  private peers = new Map<string, MultiPeerMember>();
  private localPort: 0 | 1 | 2 | 3 = 0;
  private onPortTableChanged?: (table: PortTableEntry[]) => void;
  private onRemoteMask?: (peerId: string, port: RoomPortSlot, mask: number) => void;
  private onVlanChannel?: (dc: RTCDataChannel) => void;

  constructor(opts: {
    onPortTableChanged?: (table: PortTableEntry[]) => void;
    onRemoteMask?: (peerId: string, port: RoomPortSlot, mask: number) => void;
    onVlanChannel?: (dc: RTCDataChannel) => void;
  } = {}) {
    this.onPortTableChanged = opts.onPortTableChanged;
    this.onRemoteMask = opts.onRemoteMask;
    this.onVlanChannel = opts.onVlanChannel;
  }

  public getMembers(): MultiPeerMember[] {
    return Array.from(this.peers.values());
  }

  public getPortTable(): PortTableEntry[] {
    return Array.from(this.peers.values()).map((p) => ({
      peerId: p.peerId,
      nick: p.nick,
      port: p.port,
      rttMs: p.rttMs,
    }));
  }

  public getLocalPort(): 0 | 1 | 2 | 3 {
    return this.localPort;
  }

  public addOrUpdatePeer(peerId: string, nick: string, requestedPort?: RoomPortSlot): MultiPeerMember {
    const existing = this.peers.get(peerId);
    if (existing) {
      if (nick) existing.nick = nick;
      existing.connected = true;
      this.broadcastPortTable();
      return existing;
    }
    const assigned = requestedPort ?? pickNextOpenPort(this.getMembers(), this.localPort);
    const member: MultiPeerMember = {
      peerId,
      nick: nick || `Player ${typeof assigned === 'number' ? assigned + 1 : ''}`.trim(),
      port: assigned,
      rttMs: 0,
      lastMask: 0,
      connected: true,
    };
    this.peers.set(peerId, member);
    this.broadcastPortTable();
    return member;
  }

  public removePeer(peerId: string): void {
    const p = this.peers.get(peerId);
    if (p) {
      try { p.dc?.close(); } catch {}
      try { p.pc?.close(); } catch {}
      this.peers.delete(peerId);
      this.broadcastPortTable();
    }
  }

  public assignPort(peerId: string, port: RoomPortSlot): void {
    const list = this.getMembers();
    reassignPeerPort(list, peerId, port);
    this.broadcastPortTable();
  }

  public updateRemoteMask(peerId: string, mask: number): void {
    const p = this.peers.get(peerId);
    if (!p) return;
    p.lastMask = mask & 0xffff;
    this.onRemoteMask?.(peerId, p.port, p.lastMask);
  }

  public getResolvedMasks(localMask: number): [number, number, number, number] {
    return resolvePortMasks(this.getMembers(), localMask, this.localPort);
  }

  public getAdaptiveFrameDelay(): number {
    let worstRtt = 0;
    for (const p of this.peers.values()) {
      if (p.connected && p.port !== 'spectator' && p.rttMs > worstRtt) worstRtt = p.rttMs;
    }
    if (worstRtt <= 0) return 2;
    return Math.max(1, Math.min(8, Math.ceil(worstRtt / 33.3)));
  }

  public attachPeerConnection(peerId: string, pc: RTCPeerConnection, dc: RTCDataChannel): void {
    const p = this.peers.get(peerId);
    if (!p) return;
    p.pc = pc;
    p.dc = dc;
    pc.ondatachannel = (ev) => {
      if (ev.channel.label === 'mrt-vlan') {
        this.onVlanChannel?.(ev.channel);
      }
    };
    dc.onmessage = (ev) => {
      if (typeof ev.data === 'string') {
        try {
          const msg = JSON.parse(ev.data);
          if (msg?.type === 'MP_INPUT') this.updateRemoteMask(peerId, Number(msg.mask || 0));
          else if (msg?.type === 'MP_PONG' && typeof msg.ts === 'number') {
            p.rttMs = Math.max(0, Math.round(performance.now() - msg.ts));
          }
        } catch {}
      }
    };
    dc.onclose = () => {
      p.connected = false;
      this.broadcastPortTable();
    };
  }

  /**
   * Drop-in mid-game state handoff: captures host savestate, chunks it over the
   * peer's ordered DataChannel, and assigns an open controller port seamlessly.
   */
  public async handleDropInJoin(
    peerId: string,
    captureStateFn: () => Promise<Uint8Array | null>,
    currentFrame: number
  ): Promise<{ ok: boolean; port: RoomPortSlot; chunks: number }> {
    const p = this.peers.get(peerId);
    if (!p) return { ok: false, port: 'spectator', chunks: 0 };
    if (p.port === 'spectator') {
      const next = pickNextOpenPort(this.getMembers(), this.localPort);
      if (next !== 'spectator') p.port = next;
    }
    const stateBytes = await captureStateFn();
    let chunks = 0;
    if (stateBytes && stateBytes.byteLength > 0 && p.dc?.readyState === 'open') {
      p.dc.send(JSON.stringify({ type: 'DROP_IN_BEGIN', frame: currentFrame, size: stateBytes.byteLength, port: p.port }));
      for (let off = 0; off < stateBytes.byteLength; off += DROP_IN_CHUNK_BYTES) {
        const end = Math.min(stateBytes.byteLength, off + DROP_IN_CHUNK_BYTES);
        p.dc.send(stateBytes.slice(off, end).buffer);
        chunks++;
      }
      p.dc.send(JSON.stringify({ type: 'DROP_IN_END', frame: currentFrame, port: p.port }));
    }
    this.broadcastPortTable();
    return { ok: true, port: p.port, chunks };
  }

  public broadcastPortTable(): void {
    const table = this.getPortTable();
    const payload = JSON.stringify({ type: 'MP_PORT_TABLE', table });
    for (const p of this.peers.values()) {
      if (p.dc?.readyState === 'open') {
        try { p.dc.send(payload); } catch {}
      }
    }
    this.onPortTableChanged?.(table);
  }

  public clear(): void {
    for (const p of this.peers.values()) {
      try { p.dc?.close(); } catch {}
      try { p.pc?.close(); } catch {}
    }
    this.peers.clear();
    this.onPortTableChanged?.([]);
  }
}

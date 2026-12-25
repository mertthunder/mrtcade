/**
 * Zero-Driver Virtual L2 Ethernet LAN Bridge for Xbox (Xemu UDP) & PS2 (PCSX2 wpcap shim).
 * Bridges raw Layer-2 frames between localhost UDP Virtual Switch (Rust / C# Host) and
 * remote room peers over an unordered, unreliable WebRTC DataChannel (`mrt-vlan`).
 */

export interface VirtualPeerAddress {
  slot: number;
  ip: string;
  mac: string;
}

export function assignVirtualPeerAddress(slot: number): VirtualPeerAddress {
  const s = Math.max(0, Math.min(15, Math.floor(slot)));
  const last = 10 + s;
  const macLast = (0x10 + s).toString(16).toUpperCase().padStart(2, '0');
  return {
    slot: s,
    ip: `10.64.0.${last}`,
    mac: `00:50:F2:4D:52:${macLast}`,
  };
}

/** Packs raw Ethernet frames into a single length-prefixed binary batch ([u16 LE len][bytes]...). */
export function packFrames(frames: Uint8Array[]): Uint8Array {
  let total = 0;
  for (const f of frames) {
    if (f.byteLength > 0 && f.byteLength <= 0xffff) total += 2 + f.byteLength;
  }
  const out = new Uint8Array(total);
  const view = new DataView(out.buffer);
  let off = 0;
  for (const f of frames) {
    if (f.byteLength === 0 || f.byteLength > 0xffff) continue;
    view.setUint16(off, f.byteLength, true);
    off += 2;
    out.set(f, off);
    off += f.byteLength;
  }
  return out;
}

/** Unpacks a length-prefixed batch produced by packFrames / Rust vlan_poll_tx. */
export function unpackFrames(buf: Uint8Array): Uint8Array[] {
  const out: Uint8Array[] = [];
  if (buf.byteLength < 2) return out;
  const view = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  let off = 0;
  while (off + 2 <= buf.byteLength) {
    const len = view.getUint16(off, true);
    off += 2;
    if (len === 0 || off + len > buf.byteLength) break;
    out.push(buf.slice(off, off + len));
    off += len;
  }
  return out;
}

function ipv4Checksum(hdr: Uint8Array): number {
  let sum = 0;
  for (let i = 0; i + 1 < hdr.length; i += 2) {
    sum += (hdr[i] << 8) | hdr[i + 1];
  }
  if (hdr.length % 2 === 1) sum += hdr[hdr.length - 1] << 8;
  while (sum >> 16) sum = (sum & 0xffff) + (sum >> 16);
  return (~sum) & 0xffff;
}

function parseIpv4(ip: string): [number, number, number, number] {
  const p = ip.split('.').map((x) => Math.max(0, Math.min(255, Number(x) || 0)));
  return [p[0] ?? 10, p[1] ?? 64, p[2] ?? 0, p[3] ?? 10];
}

/**
 * Pure Virtual DHCP responder for unit tests and browser-side frame inspection.
 * Answers DHCP DISCOVER (53=1) -> OFFER (53=2) and REQUEST (53=3) -> ACK (53=5).
 */
export function buildVirtualDhcpReply(
  frame: Uint8Array,
  assignedIp: string,
  serverIp = '10.64.0.1'
): Uint8Array | null {
  if (frame.byteLength < 14 + 20 + 8 + 240) return null;
  if (frame[12] !== 0x08 || frame[13] !== 0x00) return null;
  const ihl = (frame[14] & 0x0f) * 4;
  if (ihl < 20 || frame[23] !== 17) return null;
  const udpOff = 14 + ihl;
  if (frame.byteLength < udpOff + 8 + 240) return null;
  const dstPort = (frame[udpOff + 2] << 8) | frame[udpOff + 3];
  if (dstPort !== 67) return null;
  const bootpOff = udpOff + 8;
  if (frame[bootpOff] !== 1) return null;
  if (
    frame[bootpOff + 236] !== 99 ||
    frame[bootpOff + 237] !== 130 ||
    frame[bootpOff + 238] !== 83 ||
    frame[bootpOff + 239] !== 99
  ) {
    return null;
  }
  let msgType = 0;
  let i = bootpOff + 240;
  while (i < frame.byteLength) {
    const code = frame[i];
    if (code === 255) break;
    if (code === 0) {
      i++;
      continue;
    }
    if (i + 1 >= frame.byteLength) break;
    const len = frame[i + 1];
    if (code === 53 && len >= 1) msgType = frame[i + 2];
    i += 2 + len;
  }
  const replyType = msgType === 1 ? 2 : msgType === 3 ? 5 : 0;
  if (!replyType) return null;

  const yi = parseIpv4(assignedIp);
  const si = parseIpv4(serverIp);
  const bootp = new Uint8Array(240 + 3 + 6 + 6 + 6 + 6 + 6 + 1);
  bootp[0] = 2; // BOOTREPLY
  bootp[1] = 1; // Ethernet
  bootp[2] = 6; // MAC length
  bootp.set(frame.subarray(bootpOff + 4, bootpOff + 8), 4); // xid
  bootp.set(frame.subarray(bootpOff + 10, bootpOff + 12), 10); // flags
  bootp.set(yi, 16);
  bootp.set(si, 20);
  bootp.set(frame.subarray(bootpOff + 28, bootpOff + 34), 28); // chaddr
  bootp.set([99, 130, 83, 99], 236);
  let o = 240;
  bootp.set([53, 1, replyType], o); o += 3;
  bootp.set([54, 4, si[0], si[1], si[2], si[3]], o); o += 6;
  bootp.set([51, 4, 0x00, 0x01, 0x51, 0x80], o); o += 6;
  bootp.set([1, 4, 255, 255, 255, 0], o); o += 6;
  bootp.set([3, 4, si[0], si[1], si[2], si[3]], o); o += 6;
  bootp.set([6, 4, si[0], si[1], si[2], si[3]], o); o += 6;
  bootp[o] = 255;

  const udpLen = 8 + bootp.byteLength;
  const ipLen = 20 + udpLen;
  const eth = new Uint8Array(14 + ipLen);
  eth.fill(0xff, 0, 6);
  eth.set([0x02, 0x4d, 0x52, 0x54, 0x00, 0x01], 6);
  eth.set([0x08, 0x00], 12);
  eth[14] = 0x45;
  eth[16] = (ipLen >> 8) & 0xff;
  eth[17] = ipLen & 0xff;
  eth[22] = 64;
  eth[23] = 17;
  eth.set(si, 26);
  eth.set([255, 255, 255, 255], 30);
  const csum = ipv4Checksum(eth.subarray(14, 34));
  eth[24] = (csum >> 8) & 0xff;
  eth[25] = csum & 0xff;
  eth[34] = 0; eth[35] = 67;
  eth[36] = 0; eth[37] = 68;
  eth[38] = (udpLen >> 8) & 0xff;
  eth[39] = udpLen & 0xff;
  eth.set(bootp, 42);
  return eth;
}

function getTauriInvoke(): ((cmd: string, args?: Record<string, any>) => Promise<any>) | null {
  const w = typeof window !== 'undefined' ? (window as any) : null;
  if (typeof w?.__TAURI__?.core?.invoke === 'function') return w.__TAURI__.core.invoke;
  if (typeof w?.__TAURI_INTERNALS__?.invoke === 'function') return w.__TAURI_INTERNALS__.invoke;
  return null;
}

export interface VirtualLanStartResult {
  ok: boolean;
  core?: string;
  peerSlot?: number;
  switchPort?: number;
  emuPort?: number;
  assignedIp?: string;
  assignedMac?: string;
  error?: string;
}

export class VirtualLanBridge {
  private active = false;
  private pollTimer: number | null = null;
  private channels = new Set<RTCDataChannel>();
  private txPackets = 0;
  private rxPackets = 0;
  private assignedIp = '10.64.0.10';
  private assignedMac = '00:50:F2:4D:52:10';

  public isActive(): boolean {
    return this.active;
  }

  public getInfo(): { active: boolean; ip: string; mac: string; tx: number; rx: number } {
    return { active: this.active, ip: this.assignedIp, mac: this.assignedMac, tx: this.txPackets, rx: this.rxPackets };
  }

  public attachDataChannel(dc: RTCDataChannel): void {
    dc.binaryType = 'arraybuffer';
    this.channels.add(dc);
    dc.addEventListener('message', (ev) => {
      if (!this.active) return;
      const raw = ev.data instanceof ArrayBuffer ? new Uint8Array(ev.data) : null;
      if (!raw || raw.byteLength < 2) return;
      this.rxPackets++;
      void this.injectRx(raw);
    });
    dc.addEventListener('close', () => {
      this.channels.delete(dc);
    });
  }

  public async start(peerSlot: number, core: 'pcsx2' | 'xemu'): Promise<VirtualLanStartResult> {
    this.stop();
    const addr = assignVirtualPeerAddress(peerSlot);
    this.assignedIp = addr.ip;
    this.assignedMac = addr.mac;
    const tauri = getTauriInvoke();
    let res: VirtualLanStartResult = { ok: false, error: 'PC desktop host required for Virtual LAN.' };
    if (tauri) {
      res = await tauri('vlan_start', { peerSlot: addr.slot, core });
    } else if (typeof window !== 'undefined' && /mode=(exe|web)/i.test(window.location.search)) {
      const r = await fetch('/api/vlan/start', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ peerSlot: addr.slot, core }),
      });
      res = await r.json();
    }
    if (!res?.ok) return res;
    if (res.assignedIp) this.assignedIp = res.assignedIp;
    if (res.assignedMac) this.assignedMac = res.assignedMac;
    this.active = true;
    this.txPackets = 0;
    this.rxPackets = 0;
    this.pollTimer = window.setInterval(() => {
      void this.pollAndRelay();
    }, 4);
    return res;
  }

  private async pollAndRelay(): Promise<void> {
    if (!this.active || this.channels.size === 0) return;
    const tauri = getTauriInvoke();
    let batch: Uint8Array | null = null;
    try {
      if (tauri) {
        const res = await tauri('vlan_poll_tx');
        if (res instanceof ArrayBuffer && res.byteLength >= 2) batch = new Uint8Array(res);
        else if (Array.isArray(res) && res.length >= 2) batch = new Uint8Array(res);
      } else if (typeof window !== 'undefined' && /mode=(exe|web)/i.test(window.location.search)) {
        const r = await fetch('/api/vlan/poll', { cache: 'no-store' });
        if (r.ok) {
          const ab = await r.arrayBuffer();
          if (ab.byteLength >= 2) batch = new Uint8Array(ab);
        }
      }
    } catch {}
    if (!batch || batch.byteLength < 2) return;
    const buf = batch.slice().buffer;
    for (const dc of this.channels) {
      if (dc.readyState === 'open' && dc.bufferedAmount < 512 * 1024) {
        try {
          dc.send(buf);
          this.txPackets++;
        } catch {}
      }
    }
  }

  private async injectRx(batch: Uint8Array): Promise<void> {
    const tauri = getTauriInvoke();
    try {
      if (tauri) {
        await tauri('vlan_inject_rx', { frames: Array.from(batch) });
      } else if (typeof window !== 'undefined' && /mode=(exe|web)/i.test(window.location.search)) {
        await fetch('/api/vlan/inject', {
          method: 'POST',
          headers: { 'Content-Type': 'application/octet-stream' },
          body: batch.slice().buffer,
        });
      }
    } catch {}
  }

  public stop(): void {
    if (this.pollTimer !== null) {
      clearInterval(this.pollTimer);
      this.pollTimer = null;
    }
    this.active = false;
    const tauri = getTauriInvoke();
    if (tauri) {
      void tauri('vlan_stop').catch(() => {});
    } else if (typeof window !== 'undefined' && /mode=(exe|web)/i.test(window.location.search)) {
      void fetch('/api/vlan/stop', { method: 'POST' }).catch(() => {});
    }
  }
}

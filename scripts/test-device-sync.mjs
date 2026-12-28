import assert from 'node:assert/strict';
import path from 'node:path';
import os from 'node:os';
import fs from 'node:fs';
import { pathToFileURL } from 'node:url';
import { build } from 'esbuild';

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'mrt-devsync-test-'));
const outFile = path.join(tmpDir, 'device-sync.mjs');

try {
  await build({
    entryPoints: [path.join(process.cwd(), 'src', 'network', 'device-sync.ts')],
    bundle: true,
    format: 'esm',
    platform: 'node',
    outfile: outFile,
  });

  // Minimal deterministic mock RTCPeerConnection + RTCDataChannel pair
  const createdConfigs = [];
  const iceAppliedOrder = [];
  let wireBus = null;

  class MockDC {
    constructor(label, peerSide) {
      this.label = label;
      this.peerSide = peerSide;
      this.readyState = 'open';
      this.binaryType = 'arraybuffer';
      this.bufferedAmount = 0;
      this.onmessage = null;
      this.onopen = null;
      this.onclose = null;
      this.onerror = null;
      this.sent = [];
    }
    send(data) {
      this.sent.push(data);
      const other = wireBus.get(this.peerSide === 'A' ? 'B' : 'A')?.dc;
      if (!other || !other.onmessage) return;
      const payload = data instanceof Uint8Array
        ? data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength)
        : data;
      other.onmessage({ data: payload });
    }
    close() {
      this.readyState = 'closed';
      if (this.onclose) this.onclose({});
    }
  }

  class MockPC {
    constructor(cfg) {
      createdConfigs.push(cfg);
      this.side = wireBus.nextSide();
      this.connectionState = 'connected';
      this.iceConnectionState = 'connected';
      this.signalingState = 'stable';
      this.remoteDescription = null;
      this.localDescription = null;
      this.onicecandidate = null;
      this.ondatachannel = null;
      this.onconnectionstatechange = null;
      this.dc = null;
      wireBus.set(this.side, this);
    }
    createDataChannel(label) {
      this.dc = new MockDC(label, this.side);
      const other = wireBus.get(this.side === 'A' ? 'B' : 'A');
      if (other) {
        other.dc = new MockDC(label, other.side);
        if (other.ondatachannel) other.ondatachannel({ channel: other.dc });
      }
      return this.dc;
    }
    async createOffer() { return { type: 'offer', sdp: 'v=0 offer' }; }
    async createAnswer() { return { type: 'answer', sdp: 'v=0 answer' }; }
    async setLocalDescription(desc) {
      this.localDescription = desc;
      this.signalingState = desc.type === 'offer' ? 'have-local-offer' : 'stable';
    }
    async setRemoteDescription(desc) {
      this.remoteDescription = desc;
      this.signalingState = desc.type === 'offer' ? 'have-remote-offer' : 'stable';
      iceAppliedOrder.push(`remoteDesc:${this.side}:${desc.type}`);
      if (desc.type === 'offer' && !this.dc) {
        this.dc = new MockDC('mrtcade-device-sync', this.side);
        if (this.ondatachannel) this.ondatachannel({ channel: this.dc });
      }
    }
    async addIceCandidate(c) {
      iceAppliedOrder.push(`ice:${this.side}:${c.candidate}`);
    }
    close() {
      this.connectionState = 'closed';
    }
  }

  let sideIdx = 0;
  const sideMap = new Map();
  wireBus = {
    nextSide: () => (sideIdx++ === 0 ? 'A' : 'B'),
    set: (k, v) => sideMap.set(k, v),
    get: (k) => sideMap.get(k),
  };
  globalThis.RTCPeerConnection = MockPC;

  const { DeviceSyncManager } = await import(pathToFileURL(outFile).href);

  const turnCfg = [{ urls: 'turn:mrtcade.online:3478', username: 'u', credential: 'p' }];
  const receivedFiles = [];
  const recvErrors = [];
  const sampleCatalog = [{
    hash: 'abc123',
    name: 'Contra.nes',
    displayTitle: 'Contra',
    consoleType: 'nes',
    size: 131072,
    playTimeSec: 600,
    saveSlots: [1, 3],
    saveSlotDetails: [
      { slot: 1, size: 12000, savedAt: 1700000000000 },
      { slot: 3, size: 12500, savedAt: 1700000050000 },
    ],
  }];

  const signalsToB = [];
  let peerA, peerB;

  peerA = new DeviceSyncManager(
    'https://mrtcade.online',
    () => 'tok-a',
    (target, sig) => { signalsToB.push(sig); void peerB.handleSignal('devA', sig); },
    {
      getIceServers: () => turnCfg,
      onFileReceived: (kind, name, bytes, sha, extra) => {
        receivedFiles.push({ kind, name, size: bytes.byteLength, sha, extra });
      },
      onError: (msg) => {
        recvErrors.push(msg);
      },
    }
  );

  peerB = new DeviceSyncManager(
    'https://mrtcade.online',
    () => 'tok-b',
    (target, sig) => { void peerA.handleSignal('devB', sig); },
    {
      getIceServers: () => turnCfg,
      onCatalogRequested: async () => sampleCatalog,
      onGameRequested: async (from, hash) => {
        assert.equal(hash, 'abc123');
        const romBytes = new Uint8Array(40 * 1024).fill(7);
        void peerB.sendFile(from, 'rom', 'Contra.nes', romBytes, hash);
      },
      onSaveRequested: async (from, hash, slot) => {
        const saveBytes = new Uint8Array(20 * 1024).fill(slot);
        void peerB.sendFile(from, 'save', `save_slot_${slot}.state`, saveBytes, hash, { slot, romHash: hash });
      },
    }
  );

  // 1. Early ICE candidate before offer MUST be buffered & applied after setRemoteDescription
  await peerB.handleSignal('devA', { type: 'ice', candidate: { candidate: 'early-cand-1' } });
  assert.deepEqual(iceAppliedOrder, [], 'Early ICE must wait for setRemoteDescription');

  // 2. TURN ICE server must be passed to RTCPeerConnection
  assert.equal(createdConfigs[0].iceServers[0].urls, 'turn:mrtcade.online:3478');

  // 3. Catalog request returns saveSlotDetails
  const cat = await peerA.requestCatalog('devB');
  assert.equal(cat.length, 1);
  assert.deepEqual(cat[0].saveSlots, [1, 3]);
  assert.equal(cat[0].saveSlotDetails.length, 2);
  assert.equal(cat[0].saveSlotDetails[0].size, 12000);
  const descIdx = iceAppliedOrder.indexOf('remoteDesc:A:offer');
  const candIdx = iceAppliedOrder.indexOf('ice:A:early-cand-1');
  assert.ok(descIdx >= 0 && candIdx > descIdx, 'Early ICE candidate must flush right after setRemoteDescription');

  // 4. requestGameAndSaves triggers serialized ROM + selected saves without interleaving
  await peerA.requestGameAndSaves('devB', 'abc123', true, [1, 3]);
  await new Promise((r) => setTimeout(r, 40));
  assert.equal(receivedFiles.length, 3, 'Expected ROM + Save #1 + Save #3');
  assert.equal(receivedFiles[0].kind, 'rom');
  assert.equal(receivedFiles[0].size, 40 * 1024);
  assert.equal(receivedFiles[1].kind, 'save');
  assert.equal(receivedFiles[1].extra.slot, 1);
  assert.equal(receivedFiles[1].size, 20 * 1024);
  assert.equal(receivedFiles[2].kind, 'save');
  assert.equal(receivedFiles[2].extra.slot, 3);
  assert.equal(receivedFiles[2].size, 20 * 1024);

  // 4b. Large >300KB transfer completes cleanly without dropping chunks (256KB backpressure)
  const bigBytes = new Uint8Array(320 * 1024).fill(9);
  await peerB.sendFile('devA', 'rom', 'BigRom.chd', bigBytes, 'big123');
  await new Promise((r) => setTimeout(r, 40));
  const bigGot = receivedFiles.find((f) => f.name === 'BigRom.chd');
  assert.ok(bigGot && bigGot.size === 320 * 1024, 'Expected full 320KB ROM without dropped chunks');

  // 4c. TRANSFER_ERROR propagates cleanly to onError
  await peerB.sendError('devA', 'ROM missing on phone');
  assert.deepEqual(recvErrors, ['ROM missing on phone']);

  // 5. resetPeer cleans up connection safely
  peerA.resetPeer('devB');
  assert.equal(sideMap.get('B').connectionState, 'closed');

  peerA.destroy();
  peerB.destroy();
  console.log('PASS: DeviceSyncManager (TURN ICE, early ICE buffering, catalog saveSlotDetails, serialized ROM+saves pull, 320KB backpressure, TRANSFER_ERROR, resetPeer)');
} finally {
  fs.rmSync(tmpDir, { recursive: true, force: true });
}

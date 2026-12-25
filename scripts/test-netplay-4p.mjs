import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const root = process.cwd();
const outFile = path.join(root, 'node_modules', '.cache', 'test-netplay-4p.mjs');
fs.mkdirSync(path.dirname(outFile), { recursive: true });

execFileSync(
  process.execPath,
  [
    path.join(root, 'node_modules', 'esbuild', 'bin', 'esbuild'),
    path.join(root, 'src', 'network', 'multi-peer-transport.ts'),
    '--bundle',
    '--platform=node',
    '--format=esm',
    `--outfile=${outFile}`,
  ],
  { stdio: 'inherit' }
);

const {
  MultiPeerRoomManager,
  pickNextOpenPort,
  reassignPeerPort,
  resolvePortMasks,
} = await import(`file://${outFile.replace(/\\/g, '/')}`);

// 1. Sequential port assignment for P2, P3, P4 + 5th becomes spectator
const mgr = new MultiPeerRoomManager();
const p2 = mgr.addOrUpdatePeer('peer-2', 'Alice');
const p3 = mgr.addOrUpdatePeer('peer-3', 'Bob');
const p4 = mgr.addOrUpdatePeer('peer-4', 'Carol');
const spec = mgr.addOrUpdatePeer('peer-5', 'Watcher');
assert.equal(p2.port, 1);
assert.equal(p3.port, 2);
assert.equal(p4.port, 3);
assert.equal(spec.port, 'spectator');
assert.equal(pickNextOpenPort(mgr.getMembers(), 0), 'spectator');

// 2. Multi-player bitmask resolution [P1, P2, P3, P4]
mgr.updateRemoteMask('peer-2', 0x0100);
mgr.updateRemoteMask('peer-3', 0x0010);
mgr.updateRemoteMask('peer-4', 0x0008);
mgr.updateRemoteMask('peer-5', 0xffff); // spectator ignored
assert.deepEqual(mgr.getResolvedMasks(0x0001), [0x0001, 0x0100, 0x0010, 0x0008]);
assert.deepEqual(resolvePortMasks(mgr.getMembers(), 0x0002, 0), [0x0002, 0x0100, 0x0010, 0x0008]);

// 3. Live swap conflict resolution (P2 <-> P4)
reassignPeerPort(mgr.getMembers(), 'peer-2', 3);
assert.equal(mgr.getMembers().find((m) => m.peerId === 'peer-2').port, 3);
assert.equal(mgr.getMembers().find((m) => m.peerId === 'peer-4').port, 1);

// 4. Drop-in savestate chunked handoff
const sent = [];
mgr.attachPeerConnection('peer-5', { ondatachannel: null, close() {} }, {
  readyState: 'open',
  onmessage: null,
  onclose: null,
  send(x) { sent.push(x); },
  close() {},
});
mgr.removePeer('peer-3'); // opens port 2
const dropRes = await mgr.handleDropInJoin('peer-5', async () => new Uint8Array(40 * 1024).fill(7), 420);
assert.equal(dropRes.ok, true);
assert.equal(dropRes.port, 2);
assert.equal(dropRes.chunks, 3); // 16k + 16k + 8k
assert.ok(sent.some((m) => String(m).includes('DROP_IN_BEGIN')));
assert.ok(sent.some((m) => String(m).includes('DROP_IN_END')));

console.log('PASS');

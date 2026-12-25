import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const root = process.cwd();
const outFile = path.join(root, 'node_modules', '.cache', 'test-vlan-switch.mjs');
fs.mkdirSync(path.dirname(outFile), { recursive: true });

execFileSync(
  process.execPath,
  [
    path.join(root, 'node_modules', 'esbuild', 'bin', 'esbuild'),
    path.join(root, 'src', 'network', 'virtual-lan.ts'),
    '--bundle',
    '--platform=node',
    '--format=esm',
    `--outfile=${outFile}`,
  ],
  { stdio: 'inherit' }
);

const mod = await import(`file://${outFile.replace(/\\/g, '/')}`);
const { assignVirtualPeerAddress, packFrames, unpackFrames, buildVirtualDhcpReply } = mod;

// 1. Deterministic MAC/IP assignment for slots 0..15
const p0 = assignVirtualPeerAddress(0);
const p1 = assignVirtualPeerAddress(1);
const p15 = assignVirtualPeerAddress(15);
assert.equal(p0.ip, '10.64.0.10');
assert.equal(p0.mac, '00:50:F2:4D:52:10');
assert.equal(p1.ip, '10.64.0.11');
assert.equal(p15.ip, '10.64.0.25');
assert.equal(p15.mac, '00:50:F2:4D:52:1F');

// 2. Pack / unpack frame batch roundtrip
const f1 = new Uint8Array([0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0x00, 0x50, 0xf2, 0x01, 0x02, 0x03, 0x08, 0x00, 1, 2, 3, 4]);
const f2 = new Uint8Array([0x01, 0x02, 0x03, 0x04, 0x05, 0x06, 0xaa, 0xbb, 0xcc, 0xdd, 0xee, 0xff, 0x08, 0x06]);
const packed = packFrames([f1, f2]);
const unpacked = unpackFrames(packed);
assert.equal(unpacked.length, 2);
assert.deepEqual(Array.from(unpacked[0]), Array.from(f1));
assert.deepEqual(Array.from(unpacked[1]), Array.from(f2));

// 3. DHCP DISCOVER -> OFFER and REQUEST -> ACK with valid IPv4 header checksum
function makeDhcpFrame(dhcpMsgType) {
  const frame = new Uint8Array(14 + 20 + 8 + 244);
  frame.fill(0xff, 0, 6);
  frame.set([0x00, 0x50, 0xf2, 0x4d, 0x52, 0x11], 6);
  frame.set([0x08, 0x00], 12);
  frame[14] = 0x45;
  frame[23] = 17; // UDP
  frame[36] = 0; frame[37] = 67; // dst port 67
  const bp = 42;
  frame[bp] = 1; // BOOTREQUEST
  frame.set([0xde, 0xad, 0xbe, 0xef], bp + 4);
  frame.set([0x00, 0x50, 0xf2, 0x4d, 0x52, 0x11], bp + 28);
  frame.set([99, 130, 83, 99], bp + 236);
  frame.set([53, 1, dhcpMsgType, 255], bp + 240);
  return frame;
}

function verifyIpv4Checksum(hdr) {
  let sum = 0;
  for (let i = 0; i < hdr.length; i += 2) sum += (hdr[i] << 8) | hdr[i + 1];
  while (sum >> 16) sum = (sum & 0xffff) + (sum >> 16);
  assert.equal((~sum) & 0xffff, 0, 'IPv4 header checksum must be valid');
}

const offer = buildVirtualDhcpReply(makeDhcpFrame(1), '10.64.0.11');
assert.ok(offer, 'DHCP OFFER must be produced');
verifyIpv4Checksum(offer.subarray(14, 34));
assert.deepEqual(Array.from(offer.subarray(42 + 16, 42 + 20)), [10, 64, 0, 11]);
assert.equal(offer[42 + 242], 2, 'Option 53 must be OFFER (2)');

const ack = buildVirtualDhcpReply(makeDhcpFrame(3), '10.64.0.11');
assert.ok(ack, 'DHCP ACK must be produced');
verifyIpv4Checksum(ack.subarray(14, 34));
assert.deepEqual(Array.from(ack.subarray(42 + 16, 42 + 20)), [10, 64, 0, 11]);
assert.equal(ack[42 + 242], 5, 'Option 53 must be ACK (5)');

console.log('PASS');

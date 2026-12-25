import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const root = process.cwd();
const outFile = path.join(root, 'node_modules', '.cache', 'test-gdrive-crypto.mjs');
fs.mkdirSync(path.dirname(outFile), { recursive: true });

execFileSync(
  process.execPath,
  [
    path.join(root, 'node_modules', 'esbuild', 'bin', 'esbuild'),
    path.join(root, 'src', 'storage', 'gdrive-cloud-saves.ts'),
    '--bundle',
    '--platform=node',
    '--format=esm',
    `--outfile=${outFile}`,
  ],
  { stdio: 'inherit' }
);

const { encryptSaveBlob, decryptSaveBlob, resolveSaveConflict } = await import(
  `file://${outFile.replace(/\\/g, '/')}`
);

// 1. Roundtrip AES-256-GCM encryption + unique salt/IV per run
const sample = new Uint8Array([0x53, 0x52, 0x4d, 0x00, 0x42, 0x13, 0x37, 0x99, 0xaa, 0xbb, 0xcc]);
const e1 = await encryptSaveBlob(sample, 'correct-horse-battery');
const e2 = await encryptSaveBlob(sample, 'correct-horse-battery');
assert.notDeepEqual(Array.from(e1), Array.from(e2), 'Each encryption must use a fresh random salt & IV');

const dec = await decryptSaveBlob(e1, 'correct-horse-battery');
assert.deepEqual(Array.from(dec), Array.from(sample));

// 2. Wrong passphrase must reject
await assert.rejects(() => decryptSaveBlob(e1, 'wrong-passphrase'));

// 3. Tampered ciphertext must reject
const tampered = new Uint8Array(e1);
tampered[tampered.length - 1] ^= 0xff;
await assert.rejects(() => decryptSaveBlob(tampered, 'correct-horse-battery'));

// 4. Smart conflict resolver across all 4 states
assert.equal(resolveSaveConflict(null, null), 'synced');
assert.equal(resolveSaveConflict({ sha256: 'A', updatedAt: 1000 }, null), 'upload');
assert.equal(resolveSaveConflict(null, { sha256: 'B', updatedAt: 1000 }), 'download');
assert.equal(resolveSaveConflict({ sha256: 'A', updatedAt: 1000 }, { sha256: 'A', updatedAt: 2000 }), 'synced');
assert.equal(resolveSaveConflict({ sha256: 'A', updatedAt: 1000 }, { sha256: 'B', updatedAt: 2000 }, 'A'), 'download');
assert.equal(resolveSaveConflict({ sha256: 'B', updatedAt: 2000 }, { sha256: 'A', updatedAt: 1000 }, 'A'), 'upload');
assert.equal(resolveSaveConflict({ sha256: 'B', updatedAt: 2000 }, { sha256: 'C', updatedAt: 2100 }, 'A'), 'conflict');

console.log('PASS');

import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { UserAuthStore } from '../server/user-auth.mjs';

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'mrt-libkeys-test-'));
try {
  const store = new UserAuthStore(tmpDir);
  const reg = store.register({
    email: 'sync-test@example.com',
    username: 'SyncTester',
    password: 'StrongPassword!123',
    requireEmailVerification: false,
  });
  const uid = reg.user.id;
  const userObj = store.findById(uid);
  assert.ok(userObj, 'User should exist after register');

  // 1. Default state
  const initial = store.getPrivateLibraryKeys(userObj);
  assert.deepEqual(initial, { libraryKeys: [], libraryKeysUpdatedAt: 0 });
  assert.equal('libraryKeys' in store.publicUser(userObj), false, 'libraryKeys must NOT leak into publicUser');

  // 2. Store, sanitize, deduplicate (case-insensitive) & reject non-http(s) URLs
  store.updateProfile(uid, {
    libraryKeys: [
      { key: 'mert-pack', serverUrl: '', name: 'Mert Pack', author: 'mrt', addedAt: 1000 },
      { key: 'MERT-PACK', serverUrl: '', name: 'Mert Pack Newer', author: 'mrt', addedAt: 2000 },
      { key: 'retro-box', serverUrl: 'https://arcade.example.com', name: 'Retro Box\nInjected', addedAt: 1500 },
      { key: 'bad-proto', serverUrl: 'javascript:alert(1)', name: 'Bad Proto', addedAt: 1600 },
      { key: '   ', serverUrl: '', name: 'Empty Key Should Drop', addedAt: 1700 },
    ],
  });

  const afterSave = store.getPrivateLibraryKeys(store.findById(uid));
  assert.equal(afterSave.libraryKeys.length, 3, 'Should dedupe case-insensitively and drop empty key');
  assert.ok(afterSave.libraryKeysUpdatedAt > 0, 'libraryKeysUpdatedAt should advance');
  assert.equal(afterSave.libraryKeys.find((k) => k.key === 'MERT-PACK')?.name, 'Mert Pack Newer');
  assert.equal(afterSave.libraryKeys.find((k) => k.key === 'retro-box')?.name, 'Retro Box Injected');
  assert.equal(afterSave.libraryKeys.find((k) => k.key === 'bad-proto')?.serverUrl, '', 'Non-http(s) URL must normalize to empty string');

  // 3. Public profile must NEVER expose libraryKeys
  const pub = store.publicUser(store.findById(uid));
  assert.equal('libraryKeys' in pub, false, 'libraryKeys must NOT appear in publicUser after update');
  assert.equal('libraryKeysUpdatedAt' in pub, false, 'libraryKeysUpdatedAt must NOT appear in publicUser');

  // 4. Clearing keys updates timestamp cleanly
  const prevTs = afterSave.libraryKeysUpdatedAt;
  const waitUntil = Date.now() + 5;
  while (Date.now() < waitUntil) { /* ensure strictly increasing ms */ }
  store.updateProfile(uid, { libraryKeys: [] });
  const afterClear = store.getPrivateLibraryKeys(store.findById(uid));
  assert.deepEqual(afterClear.libraryKeys, []);
  assert.ok(afterClear.libraryKeysUpdatedAt >= prevTs, 'Timestamp should not regress on clear');

  console.log('PASS: Library Keys server sync (private, sanitized, deduped, non-leaking)');
} finally {
  fs.rmSync(tmpDir, { recursive: true, force: true });
}

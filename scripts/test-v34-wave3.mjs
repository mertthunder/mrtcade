import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import esbuild from 'esbuild';
import { LeaderboardsStore, getCurrentWeeklyChallenge } from '../server/leaderboards-store.mjs';
import { CloudSavesStore, MAX_SAVE_BYTES, MAX_USER_TOTAL_BYTES, safeSegment } from '../server/cloud-saves-store.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, '..');

async function bundleAndImport(entryRel, outName) {
  const outPath = path.join(root, 'node_modules', '.cache', outName);
  await esbuild.build({
    entryPoints: [path.join(root, entryRel)],
    bundle: true,
    platform: 'node',
    format: 'esm',
    outfile: outPath,
    logLevel: 'silent',
  });
  return import(`file://${outPath.replace(/\\/g, '/')}?t=${Date.now()}`);
}

const replayMod = await bundleAndImport('src/speedrun/replay-recorder.ts', 'test-w3-replay.mjs');
const androidMod = await bundleAndImport('src/mobile/android-bridge-v33.ts', 'test-w3-android.mjs');

// 1. Test ReplayRecorder + ReplayPlayer + GhostSplitComparator
{
  const rec = new replayMod.ReplayRecorder();
  rec.start('HASH_CONTRA', 'Contra.nes', 'nes');
  rec.recordFrame(0, 0, 0);
  rec.recordFrame(1, 0, 0); // unchanged -> RLE skipped
  rec.recordFrame(2, 0x08, 0); // START
  rec.recordFrame(10, 0x01, 0); // B
  rec.recordCheckpoint(10, 100);
  rec.recordCheckpoint(60, 500);
  rec.recordCheckpoint(120, 1200);
  const file = rec.stop(1200);
  assert.equal(file.magic, 'MRTREP1');
  assert.equal(file.events.length, 3);
  assert.equal(file.checkpoints.length, 3);

  const parsed = replayMod.parseReplayFile(rec.serialize(file));
  assert.ok(parsed);
  const player = new replayMod.ReplayPlayer();
  player.load(parsed);
  assert.equal(player.sampleFrame(1).p1, 0);
  assert.equal(player.sampleFrame(5).p1, 0x08);
  assert.equal(player.sampleFrame(10).p1, 0x01);
  assert.equal(player.sampleFrame(10).done, true);

  const ghost = new replayMod.GhostSplitComparator();
  ghost.load(parsed);
  assert.deepEqual(ghost.compareAtFrame(65, 700), { ghostScore: 500, delta: 200, ahead: true });
  assert.deepEqual(ghost.compareAtFrame(125, 900), { ghostScore: 1200, delta: -300, ahead: false });
  console.log('  [OK] .mrtr ReplayRecorder, ReplayPlayer & GhostSplitComparator');
}

// 2. Test LeaderboardsStore (Global vs Friends + Weekly Challenge determinism)
{
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'mrt-lb-'));
  const store = new LeaderboardsStore(tmpDir);
  const users = [
    { id: 'u1', username: 'mrt', friends: ['u2'], highScores: [{ game: 'Contra', consoleType: 'nes', score: 64000 }] },
    { id: 'u2', username: 'ali', friends: ['u1'], highScores: [{ game: 'Contra', consoleType: 'nes', score: 42000 }] },
    { id: 'u3', username: 'stranger', friends: [], highScores: [{ game: 'Contra', consoleType: 'nes', score: 99000 }] },
  ];
  const globalRows = store.queryLeaderboard({ users, gameKey: 'Contra', scope: 'global' });
  assert.equal(globalRows.length, 3);
  assert.equal(globalRows[0].username, 'stranger');
  const friendRows = store.queryLeaderboard({ users, gameKey: 'Contra', scope: 'friends', viewerUser: users[0] });
  assert.equal(friendRows.length, 2);
  assert.equal(friendRows[0].username, 'mrt');

  const chA = getCurrentWeeklyChallenge(Date.UTC(2026, 5, 1));
  const chB = getCurrentWeeklyChallenge(Date.UTC(2026, 5, 8));
  assert.notEqual(chA.weekKey, chB.weekKey);
  const sub1 = store.submitWeeklyScore({ user: users[0], score: chA.targetScore + 1000, nowMs: Date.UTC(2026, 5, 1) });
  assert.equal(sub1.newlyClearedTarget, true);
  const sub2 = store.submitWeeklyScore({ user: users[0], score: chA.targetScore + 5000, nowMs: Date.UTC(2026, 5, 1) });
  assert.equal(sub2.newlyClearedTarget, false); // reward awarded only once per week
  fs.rmSync(tmpDir, { recursive: true, force: true });
  console.log('  [OK] LeaderboardsStore & Weekly Rotating Challenge');
}

// 3. Test CloudSavesStore (CRUD, 512 KB cap, 20 MB cap, path traversal rejection)
{
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'mrt-cs-'));
  const cs = new CloudSavesStore(tmpDir);
  assert.equal(safeSegment('../evil'), null);
  assert.equal(safeSegment('a/b'), null);
  assert.equal(safeSegment('abc_123-slot1'), 'abc_123-slot1');

  const data = Buffer.from('savestate-payload-bytes');
  const putRes = cs.put('user1', 'hash1_slot1', { romHash: 'hash1', gameName: 'Tetris', consoleType: 'nes', bytes: data });
  assert.equal(putRes.ok, true);
  const got = cs.get('user1', 'hash1_slot1');
  assert.ok(got);
  assert.equal(got.bytes.toString(), 'savestate-payload-bytes');
  assert.equal(cs.list('user1').items.length, 1);

  const tooBig = cs.put('user1', 'big_slot', { bytes: Buffer.alloc(MAX_SAVE_BYTES + 1) });
  assert.equal(tooBig.ok, false);
  assert.equal(tooBig.status, 413);

  // Fill to 20 MB quota (40 * 512 KB) and ensure 41st fails
  const chunk = Buffer.alloc(MAX_SAVE_BYTES, 7);
  cs.remove('user1', 'hash1_slot1');
  for (let i = 0; i < Math.floor(MAX_USER_TOTAL_BYTES / MAX_SAVE_BYTES); i++) {
    assert.equal(cs.put('user1', `slot_${i}`, { bytes: chunk }).ok, true);
  }
  assert.equal(cs.put('user1', 'slot_overflow', { bytes: Buffer.alloc(64) }).ok, false);
  fs.rmSync(tmpDir, { recursive: true, force: true });
  console.log('  [OK] CloudSavesStore quotas & security guards');
}

// 4. Test TouchAutoHideController & LAN Room Helper
{
  const ctrl = new androidMod.TouchAutoHideController();
  ctrl.setMode('auto');
  assert.equal(ctrl.shouldShowTouchPad(), true);
  // Phantom Android fingerprint sensor pad MUST be ignored
  const phantom = { connected: true, id: 'goodix_fingerprint_sensor', buttons: Array(12).fill({ pressed: true, value: 1 }), axes: [0, 0] };
  assert.equal(ctrl.onGamepadsPolled([phantom]), false);
  assert.equal(ctrl.shouldShowTouchPad(), true);
  // Real physical Xbox/BT pad hides touch UI
  const real = { connected: true, id: 'Xbox Wireless Controller (STANDARD GAMEPAD)', buttons: [{ pressed: true, value: 1 }, ...Array(15).fill({ pressed: false, value: 0 })], axes: [0, 0, 0, 0] };
  assert.equal(ctrl.onGamepadsPolled([real]), true);
  assert.equal(ctrl.shouldShowTouchPad(), false);
  // Touch restores immediately
  assert.equal(ctrl.onScreenTouch(), true);
  assert.equal(ctrl.shouldShowTouchPad(), true);

  const link = androidMod.formatLanQuickJoin('192.168.1.42', 8787, 'ab12');
  assert.equal(link, 'lan://192.168.1.42:8787/AB12');
  assert.deepEqual(androidMod.parseLanRoomCode(link), { ip: '192.168.1.42', port: 8787, roomCode: 'AB12' });
  assert.equal(androidMod.parseLanRoomCode('not-a-valid-ip/ABC'), null);
  console.log('  [OK] TouchAutoHideController & LAN quick-join helper');
}

console.log('PASS: Wave 3 tests');

import assert from 'node:assert/strict';
import path from 'node:path';
import { build } from 'esbuild';

const rootDir = process.cwd();

async function bundle(entryRel) {
  const res = await build({
    entryPoints: [path.join(rootDir, entryRel)],
    bundle: true,
    format: 'cjs',
    platform: 'node',
    target: ['node18'],
    write: false,
  });
  const mod = { exports: {} };
  const fn = new Function('exports', 'require', 'module', res.outputFiles[0].text);
  fn(mod.exports, () => ({}), mod);
  return mod.exports;
}

function makeMemoryLocalStorage() {
  const store = new Map();
  return {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => store.set(k, String(v)),
    removeItem: (k) => store.delete(k),
    clear: () => store.clear(),
  };
}

async function run() {
  globalThis.localStorage = makeMemoryLocalStorage();

  // 1. RewindManager
  const { RewindManager } = await bundle('src/netplay/rewind-manager.ts');
  const rw = new RewindManager({ maxSnapshots: 3, maxTotalBytes: 2048, captureIntervalFrames: 3 });
  for (let i = 1; i <= 5; i++) {
    rw.pushSnapshot(i * 3, new Uint8Array([i, i + 1, i + 2, i + 3]));
  }
  assert.equal(rw.getSnapshotCount(), 3, 'Must cap at maxSnapshots=3');
  const p1 = rw.popSnapshot();
  assert.equal(p1.frame, 15);
  assert.equal(p1.bytes[0], 5);
  assert.ok(rw.getDepthSeconds(60) > 0);
  rw.reset();
  assert.equal(rw.getSnapshotCount(), 0);
  assert.equal(rw.popSnapshot(), null);

  // 2. Per-Game Profiles
  const gp = await bundle('src/storage/game-profiles.ts');
  gp.saveGameProfile('HASH_MSX', { webglShader: 'crt-royale', runAheadFrames: 1, scanlines: true });
  gp.saveGameProfile('HASH_GBA', { webglShader: 'lcd-grid', aspect: 'native' });
  assert.equal(gp.getGameProfile('HASH_MSX').webglShader, 'crt-royale');
  assert.equal(gp.getGameProfile('HASH_MSX').runAheadFrames, 1);
  assert.equal(gp.getGameProfile('HASH_GBA').webglShader, 'lcd-grid');
  assert.equal(gp.hasGameProfile('HASH_MISSING'), false);
  gp.deleteGameProfile('HASH_MSX');
  assert.equal(gp.getGameProfile('HASH_MSX'), null);
  assert.ok(gp.getGameProfile('HASH_GBA'));

  // 3. Collections, Tags, Ratings & Series Grouping
  const col = await bundle('src/storage/game-collections.ts');
  col.createCustomShelf('Co-op Night');
  assert.ok(col.listCustomShelves().includes('Co-op Night'));
  col.setGameMetaTag('G1', { rating: 5, status: 'mastered' });
  col.toggleGameInShelf('G1', 'Co-op Night');
  assert.equal(col.matchesActiveShelf('mastered', 'G1', false), true);
  assert.equal(col.matchesActiveShelf('custom:Co-op Night', 'G1', false), true);
  assert.equal(col.matchesActiveShelf('playing', 'G1', false), false);
  assert.equal(col.detectGameSeries('Metal Slug X (USA).chd'), 'Metal Slug');
  assert.equal(col.detectGameSeries('Contra (U) [!].nes'), 'Contra');
  assert.equal(col.detectGameSeries('Super Mario Bros. 3'), 'Super Mario');
  assert.equal(col.detectGameSeries('Random Homebrew'), null);
  col.deleteCustomShelf('Co-op Night');
  assert.equal(col.matchesActiveShelf('custom:Co-op Night', 'G1', false), false);

  // 4. Console-Aware Play Stage Controls Panel
  const scp = await bundle('src/ui/stage-controls-panel.ts');
  const baseOpts = {
    padConnected: true,
    padName: 'DualSense Wireless Controller',
    getKeyForBit: (b) => `K${b}`,
    mouseLeftLabel: 'LMB',
    mouseRightLabel: 'RMB',
    t: (_k, fb) => fb,
  };
  const ps1Rows = scp.getLegendRowsForSystem({ ...baseOpts, system: 'ps1' });
  assert.ok(ps1Rows.some((r) => r.label.includes('×') && r.label.includes('○')), 'PS1 must show PlayStation face symbols');
  assert.ok(ps1Rows.some((r) => r.label.includes('L2')), 'PS1 must show L2/R2');
  const ps2Rows = scp.getLegendRowsForSystem({ ...baseOpts, system: 'ps2' });
  assert.ok(ps2Rows.some((r) => r.label.includes('△')), 'PS2 must show DualShock 2 symbols');
  assert.ok(!ps2Rows.some((r) => r.keys.some((k) => k.startsWith('K'))), 'PS2 must omit keyboard keybind rows');
  const xboxRows = scp.getLegendRowsForSystem({ ...baseOpts, system: 'xbox' });
  assert.ok(xboxRows.some((r) => r.label.includes('LB / RB')), 'Xbox must show LB / RB');
  assert.ok(xboxRows.some((r) => r.label.includes('LT / RT')), 'Xbox must show LT / RT');
  const nesRows = scp.getLegendRowsForSystem({ ...baseOpts, system: 'nes' });
  assert.ok(!nesRows.some((r) => r.label.includes('X / Y') || r.label.includes('L1')), 'NES must omit X/Y/L1/R1');
  const nesPad = scp.getOnScreenPadLayout('nes');
  assert.ok(nesPad.hideBits.includes(512) && nesPad.hideBits.includes(1024), 'NES overlay must hide X/L1');
  const ps2Pad = scp.getOnScreenPadLayout('ps2');
  assert.equal(ps2Pad.t, '△');
  assert.equal(ps2Pad.b, '×');
  assert.equal(ps2Pad.hideBits.length, 0);
  const xboxPad = scp.getOnScreenPadLayout('xbox');
  assert.equal(xboxPad.l1, 'LB');
  assert.equal(xboxPad.r2, 'RT');

  console.log('PASS: All Wave 1 modules verified!');
}

run().catch((err) => {
  console.error('FAIL:', err);
  process.exit(1);
});

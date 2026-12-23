import assert from 'node:assert/strict';
import path from 'node:path';
import { build } from 'esbuild';

const rootDir = process.cwd();

async function bundleModule(entryRel) {
  const res = await build({
    entryPoints: [path.join(rootDir, entryRel)],
    bundle: true,
    format: 'cjs',
    platform: 'node',
    target: ['node18'],
    write: false,
  });
  const code = res.outputFiles[0].text;
  const mod = { exports: {} };
  const fn = new Function('exports', 'require', 'module', code);
  fn(mod.exports, () => ({}), mod);
  return mod.exports;
}

async function run() {
  const finderMod = await bundleModule('src/speedrun/score-finder.ts');
  const dbMod = await bundleModule('src/speedrun/score-db.ts');
  const { ScoreFinder } = finderMod;
  const { readScoreFromDb, evalSpec, isBcdByte } = dbMod;

  // --- Test 1: Synthetic PS1 RAM trace with decoys ---
  const words = 65536; // 256 KB slice
  const ram = new Uint32Array(words);
  const SCORE_IDX = 12345; // addr = 0xC0E4
  const FRAME_IDX = 100;   // +1 every tick
  const TIMER_IDX = 200;   // +60 every tick (constant delta -> must be rejected!)
  const COUNTDOWN_IDX = 300; // decreases every tick
  const NOISE_IDX = 400;   // random jumps

  const finder = new ScoreFinder();
  finder.reset('TEST_METAL_SLUG_PAL');

  ram[COUNTDOWN_IDX] = 9900;
  finder.feedSample(ram, 0);

  const scoreSteps = [100, 200, 500, 100, 1000, 300, 200];
  let curScore = 0;
  for (let t = 0; t < scoreSteps.length; t++) {
    curScore += scoreSteps[t];
    ram[SCORE_IDX] = curScore;
    ram[FRAME_IDX] += 1;
    ram[TIMER_IDX] += 60;
    ram[COUNTDOWN_IDX] -= 10;
    ram[NOISE_IDX] = ((t + 1) * 7919) >>> 0;
    finder.feedSample(ram, 0);
  }

  const best = finder.getBest(ram);
  assert.ok(best, 'ScoreFinder must lock onto a candidate');
  assert.equal(best.addr, SCORE_IDX * 4, `Expected score addr 0x${(SCORE_IDX * 4).toString(16)}, got 0x${best.addr.toString(16)}`);
  assert.equal(best.score, curScore, `Expected score ${curScore}, got ${best.score}`);

  // Ensure constant +60 timer was rejected
  const top3 = finder.getTopCandidates(3);
  assert.ok(!top3.some((c) => c.addr === TIMER_IDX * 4), 'Constant +60/s timer must be rejected');

  // --- Test 2: Tetris BCD & hex-overflow decoding ---
  assert.equal(isBcdByte(0x99, false), true);
  assert.equal(isBcdByte(0xa0, false), false);
  assert.equal(isBcdByte(0xa0, true), true);
  assert.equal(isBcdByte(0xaf, true), false);

  const mkNesCore = (bytesMap) => ({
    consoleType: 'nes',
    readRamByte: (addr) => (addr in bytesMap ? bytesMap[addr] : 0),
  });

  // 00 50 12 LE -> 125,000
  const tetris1 = mkNesCore({ 0x00c0: 4, 0x0053: 0x00, 0x0054: 0x50, 0x0055: 0x12 });
  assert.equal(readScoreFromDb(tetris1, 'Tetris (USA).nes', 'nes'), 125000);

  // Hex overflow in top byte: 00 00 A0 LE -> 1,000,000; 00 50 B2 LE -> 1,125,000
  const tetrisOverflow1 = mkNesCore({ 0x00c0: 4, 0x0073: 0x00, 0x0074: 0x00, 0x0075: 0xa0 });
  assert.equal(readScoreFromDb(tetrisOverflow1, 'Tetris (USA).nes', 'nes'), 1000000);

  const tetrisOverflow2 = mkNesCore({ 0x00c0: 4, 0x0053: 0x00, 0x0054: 0x50, 0x0055: 0xb2 });
  assert.equal(readScoreFromDb(tetrisOverflow2, 'Tetris (USA).nes', 'nes'), 1125000);

  // pick: 'max' chooses larger of $0053 (40) vs $0073 (125,000)
  const tetrisMax = mkNesCore({
    0x00c0: 4,
    0x0053: 0x40, 0x0054: 0x00, 0x0055: 0x00,
    0x0073: 0x00, 0x0074: 0x50, 0x0075: 0x12,
  });
  assert.equal(readScoreFromDb(tetrisMax, 'Tetris (USA).nes', 'nes'), 125000);

  // Demo mode guard ($00C0 === 5) returns null
  const tetrisDemo = mkNesCore({ 0x00c0: 5, 0x0073: 0x00, 0x0074: 0x50, 0x0075: 0x12 });
  assert.equal(readScoreFromDb(tetrisDemo, 'Tetris (USA).nes', 'nes'), null);

  // Verify evalSpec rejects non-BCD low byte even when allowTopHexOverflow is true
  const badLow = mkNesCore({ 0x0053: 0xaa, 0x0054: 0x00, 0x0055: 0x10 });
  assert.equal(
    evalSpec(badLow, { addr: 0x0053, bytes: 3, encoding: 'bcd-le', allowTopHexOverflow: true, maxScore: 9_999_999 }),
    null
  );

  console.log('PASS');
}

run().catch((err) => {
  console.error('FAIL:', err);
  process.exit(1);
});

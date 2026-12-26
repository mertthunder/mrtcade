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
  const { readScoreFromDb, evalSpec, isBcdByte, SCORE_RULES } = dbMod;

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

  // --- Test 3: Metal Slug X consecutive +100 kills (must NOT be killed as a constant timer!) ---
  const ram2 = new Uint32Array(65536);
  const MSX_IDX = 4096;
  const TIMER2_IDX = 512;
  const finder2 = new ScoreFinder();
  finder2.reset('TEST_MSX_CONSEC_100');
  finder2.feedSample(ram2, 0);
  // 3 consecutive +100 soldier kills, then an idle tick, then +100 again, while timer ticks +60 every tick
  const msxTrace = [100, 200, 300, 300, 400, 400, 900];
  for (const val of msxTrace) {
    ram2[MSX_IDX] = val;
    ram2[TIMER2_IDX] += 60;
    finder2.feedSample(ram2, 0);
  }
  const best2 = finder2.getBest(ram2);
  assert.ok(best2, 'ScoreFinder must survive 3 consecutive +100 kills in Metal Slug X');
  assert.equal(best2.addr, MSX_IDX * 4);
  assert.equal(best2.score, 900);
  assert.ok(!finder2.getTopCandidates(3).some((c) => c.addr === TIMER2_IDX * 4), 'Nonstop +60 timer must be rejected');

  // --- Test 4: Wrong-region PS1 Metal Slug X with bogus static pointer at US 0x0EE318 ---
  const ps1Bytes = new Uint8Array(0x200000);
  const ps1Dv = new DataView(ps1Bytes.buffer);
  // Put a bogus huge pointer-like integer (divisible by 10!) at US address 0x0EE318
  ps1Dv.setUint32(0x0ee318, 80_012_340, true);
  // Put the real PAL score at 0x0F1234 (4-byte aligned)
  const PAL_SCORE_ADDR = 0x0f1234;
  const fakePs1Core = {
    consoleType: 'ps1',
    readRamByte: (addr) => (addr >= 0 && addr < ps1Bytes.length ? ps1Bytes[addr] : null),
    getLiveRamView: () => ps1Bytes,
  };
  dbMod.resetScoreFinder('PAL_METAL_SLUG_X_HASH');
  // Initial tick: bogus 80,012,340 must be ignored -> returns null
  assert.equal(readScoreFromDb(fakePs1Core, 'Metal Slug X (Europe).chd', 'ps1', 'PAL_METAL_SLUG_X_HASH'), null);
  for (const s of [100, 200, 200, 700, 1200]) {
    ps1Dv.setUint32(PAL_SCORE_ADDR, s, true);
    readScoreFromDb(fakePs1Core, 'Metal Slug X (Europe).chd', 'ps1', 'PAL_METAL_SLUG_X_HASH');
  }
  const palHit = readScoreFromDb(fakePs1Core, 'Metal Slug X (Europe).chd', 'ps1', 'PAL_METAL_SLUG_X_HASH');
  assert.equal(palHit, 1200, 'PAL Metal Slug X must reject wrong-region garbage pointer and lock onto real PAL score');

  // --- Test 5: LibretroWasmCore READ_CORE_MEMORY + unaligned HEAPU8 + PS1 KUSEG 0x80000000 ---
  const libMod = await bundleModule('src/cores/libretro-wasm-core.ts');
  const { LibretroWasmCore } = libMod;

  // 5a. Unaligned NES RAM inside HEAPU8 (offset 0x100053, not 4-byte aligned)
  const nesHeap = new Uint8Array(2 * 1024 * 1024);
  const NES_BASE = 0x100053;
  for (let i = 0; i < 2048; i++) nesHeap[NES_BASE + i] = ((i * 37) ^ 0x5a) & 0xff;
  nesHeap[NES_BASE + 0x00c0] = 4;
  nesHeap[NES_BASE + 0x0053] = 0x40;
  nesHeap[NES_BASE + 0x0054] = 0x12;
  nesHeap[NES_BASE + 0x0055] = 0x00;
  const nesReplies = [];
  const nesLib = new LibretroWasmCore({ system: 'nes' });
  nesLib.emscriptenModule = {
    HEAPU8: nesHeap,
    EmscriptenSendCommand(cmd) {
      const m = /^READ_CORE_MEMORY\s+([0-9a-fA-F]+)\s+(\d+)$/.exec(cmd.trim());
      if (!m) return;
      const a = parseInt(m[1], 16) >>> 0;
      const len = parseInt(m[2], 10);
      const hex = [];
      for (let i = 0; i < len; i++) hex.push(nesHeap[NES_BASE + a + i].toString(16).padStart(2, '0'));
      nesReplies.push(`READ_CORE_MEMORY ${m[1]} ${hex.join(' ')}`);
    },
    EmscriptenReceiveCommandReply: () => nesReplies.shift(),
  };
  nesLib.nostalgist = {};
  await nesLib.refreshRamSnapshot(false);
  assert.equal(nesLib.getDebugRamInfo().ramCalibSource, 'cmd');
  assert.equal(nesLib.getDebugRamInfo().heapCalibState, 'ok');
  assert.equal(nesLib.getDebugRamInfo().heapRamPtr, NES_BASE);
  assert.equal(readScoreFromDb(nesLib, 'Tetris (USA).nes', 'nes', 'TEST_NES_CMD'), 1240);
  // Live heap mutation read at 0ms without another command or savestate
  nesHeap[NES_BASE + 0x0053] = 0x00;
  nesHeap[NES_BASE + 0x0054] = 0x50;
  nesHeap[NES_BASE + 0x0055] = 0x24;
  assert.equal(readScoreFromDb(nesLib, 'Tetris (USA).nes', 'nes', 'TEST_NES_CMD'), 245000);

  // 5b. PS1 2MB RAM at KUSEG 0x80000000 via READ_CORE_MEMORY
  const ps1Heap = new Uint8Array(6 * 1024 * 1024);
  const PS1_BASE = 0x200040;
  for (let i = 0; i < 0x200000; i += 4) {
    ps1Heap[PS1_BASE + i] = (i * 13 + 7) & 0xff;
    ps1Heap[PS1_BASE + i + 1] = (i * 29 + 3) & 0xff;
    ps1Heap[PS1_BASE + i + 2] = (i * 43 + 11) & 0xff;
    ps1Heap[PS1_BASE + i + 3] = (i * 59 + 17) & 0xff;
  }
  const ps1HeapDv = new DataView(ps1Heap.buffer, PS1_BASE, 0x200000);
  ps1HeapDv.setUint32(0x0ee318, 0, true);
  const ps1Replies = [];
  const ps1Lib = new LibretroWasmCore({ system: 'ps1' });
  ps1Lib.emscriptenModule = {
    HEAPU8: ps1Heap,
    EmscriptenSendCommand(cmd) {
      const m = /^READ_CORE_MEMORY\s+([0-9a-fA-F]+)\s+(\d+)$/.exec(cmd.trim());
      if (!m) return;
      const a = parseInt(m[1], 16) >>> 0;
      const len = parseInt(m[2], 10);
      if (a < 0x80000000) { ps1Replies.push(`READ_CORE_MEMORY ${m[1]} -1 no descriptor`); return; }
      const off = (a - 0x80000000) >>> 0;
      const hex = [];
      for (let i = 0; i < len; i++) hex.push(ps1Heap[PS1_BASE + off + i].toString(16).padStart(2, '0'));
      ps1Replies.push(`READ_CORE_MEMORY ${m[1]} ${hex.join(' ')}`);
    },
    EmscriptenReceiveCommandReply: () => ps1Replies.shift(),
  };
  ps1Lib.nostalgist = {};
  await ps1Lib.refreshRamSnapshot(false);
  assert.equal(ps1Lib.getDebugRamInfo().ramCalibSource, 'cmd');
  assert.equal(ps1Lib.getDebugRamInfo().heapCalibState, 'ok');
  assert.equal(ps1Lib.getDebugRamInfo().heapRamPtr, PS1_BASE);
  dbMod.resetScoreFinder('TEST_PS1_CMD');
  ps1HeapDv.setUint32(0x0ee318, 12500, true);
  assert.equal(readScoreFromDb(ps1Lib, 'Metal Slug X (USA).chd', 'ps1', 'TEST_PS1_CMD'), 12500);

  // Suite 6: v3.4.0 Score Engine v2 coverage (250+ rules) + BCD-32 / ASCII-digit decoders
  assert.ok(Array.isArray(SCORE_RULES) && SCORE_RULES.length >= 250, `Expected >=250 score rules, got ${SCORE_RULES?.length}`);
  assert.equal(ScoreFinder.decodeBcd32Le(0x00125000), 125000);
  assert.equal(ScoreFinder.decodeBcd32Le(0x001a5000), null);
  const asciiBytes = new TextEncoder().encode(' 048900');
  assert.equal(ScoreFinder.decodeAsciiDigits(asciiBytes, 0, asciiBytes.length), 48900);
  assert.equal(ScoreFinder.decodeAsciiDigits(new TextEncoder().encode('12X4'), 0, 4), null);

  // Suite 7: Tetris strict mode guard ($00C0 === 4) & ignore $0070/$0600 on Nintendo Tetris
  for (const mode of [0, 1, 2, 3, 5]) {
    const tBadMode = mkNesCore({
      0x00c0: mode,
      0x0053: 0x50, 0x0054: 0x12, 0x0055: 0x00,
      0x0073: 0x50, 0x0074: 0x12, 0x0075: 0x00,
      0x0070: 0x99, 0x0071: 0x99, 0x0072: 0x99,
      0x0600: 9, 0x0601: 9, 0x0602: 9, 0x0603: 9, 0x0604: 9, 0x0605: 9,
    });
    assert.equal(readScoreFromDb(tBadMode, 'Tetris (USA).nes', 'nes', `TETRIS_MODE_${mode}`), null, `Mode ${mode} must return null`);
  }
  const tetrisIgnorePlayfield = mkNesCore({
    0x00c0: 4,
    0x0053: 0x00, 0x0054: 0x00, 0x0055: 0x00,
    0x0073: 0x00, 0x0074: 0x00, 0x0075: 0x00,
    0x0070: 0x99, 0x0071: 0x99, 0x0072: 0x99,
    0x0600: 9, 0x0601: 9, 0x0602: 9, 0x0603: 9, 0x0604: 9, 0x0605: 9,
  });
  assert.equal(readScoreFromDb(tetrisIgnorePlayfield, 'Tetris (USA).nes', 'nes', 'TETRIS_NO_600'), null, 'Nintendo Tetris must ignore $0070 and $0600');

  // Suite 8: ScoreFinder rejects jittering timers (+590/+600/+610) & high initial garbage (>50,000)
  const ramJit = new Uint32Array(65536);
  const JIT_IDX = 900;
  const GARB_IDX = 950;
  const REAL_MS1_IDX = 1200;
  ramJit[GARB_IDX] = 85_000;
  const fJit = new ScoreFinder();
  fJit.reset('TEST_MS1_ANTI_TIMER');
  fJit.feedSample(ramJit, 0);
  const jitDeltas = [590, 600, 610, 590, 600, 610, 590, 600];
  const realTrace = [0, 100, 100, 300, 300, 800, 800, 1000];
  for (let i = 0; i < jitDeltas.length; i++) {
    ramJit[JIT_IDX] += jitDeltas[i];
    ramJit[GARB_IDX] += 100;
    ramJit[REAL_MS1_IDX] = realTrace[i];
    fJit.feedSample(ramJit, 0);
  }
  const jitTop = fJit.getTopCandidates(3);
  assert.ok(!jitTop.some((c) => c.addr === JIT_IDX * 4), 'Jittering +590/+600/+610 counter must be rejected');
  assert.ok(!jitTop.some((c) => c.addr === GARB_IDX * 4), 'High initial value (>50,000) must be rejected');
  const jitBest = fJit.getBest(ramJit);
  assert.ok(jitBest && jitBest.addr === REAL_MS1_IDX * 4 && jitBest.score === 1000, 'Must lock onto real Metal Slug 1 paused score');

  // Suite 9: Metal Slug 1 must NOT match ps1-metal-slug-x rule & must reject bogus offsets
  const ms1Bytes = new Uint8Array(0x200000);
  const ms1Dv = new DataView(ms1Bytes.buffer);
  ms1Dv.setUint32(0x0ee318, 12340, true); // Metal Slug X address must NOT match Metal Slug 1
  ms1Dv.setUint32(0x09c1e8, 0, true);
  const fakeMs1Core = {
    consoleType: 'ps1',
    readRamByte: (addr) => (addr >= 0 && addr < ms1Bytes.length ? ms1Bytes[addr] : null),
    getLiveRamView: () => ms1Bytes,
  };
  dbMod.resetScoreFinder('TEST_MS1_JAPAN');
  assert.equal(readScoreFromDb(fakeMs1Core, 'Metal Slug (Japan).chd', 'ps1', 'TEST_MS1_JAPAN'), null);
  assert.notEqual(globalThis.__mrtScoreDebug?.matchedRule, 'ps1-metal-slug-x', 'Metal Slug 1 must not match ps1-metal-slug-x');

  // Suite 10: LibretroWasmCore rejects stale savestate copy and locks onto live mutating RAM + fail-fast READ_CORE_MEMORY
  const staleHeap = new Uint8Array(2 * 1024 * 1024);
  const STALE_BASE = 0x050000;
  const LIVE_BASE = 0x100000;
  const ramA = new Uint8Array(2048);
  const ramB = new Uint8Array(2048);
  for (let i = 0; i < 2048; i++) {
    ramA[i] = ((i * 19 + 5) ^ 0x33) & 0xff;
    ramB[i] = ramA[i];
  }
  ramB[0x0010] = (ramA[0x0010] + 17) & 0xff; // volatile byte mutated between A and B
  staleHeap.set(ramB, STALE_BASE);
  staleHeap.set(ramB, LIVE_BASE);
  // Schedule mutation ONLY on LIVE_BASE during locateProbesInHeap's 250ms liveness check
  setTimeout(() => {
    staleHeap[LIVE_BASE + 0x0010] = (ramB[0x0010] + 42) & 0xff;
  }, 50);
  const liveLib = new LibretroWasmCore({ system: 'nes' });
  liveLib.emscriptenModule = { HEAPU8: staleHeap };
  liveLib.nostalgist = {};
  await liveLib.locateRamInHeap(ramB, ramA);
  assert.equal(liveLib.getDebugRamInfo().heapRamPtr, LIVE_BASE, 'Must pick mutating LIVE_BASE over stale savestate copy');

  const unsupportedLib = new LibretroWasmCore({ system: 'ps1' });
  let cmdCalls = 0;
  unsupportedLib.emscriptenModule = {
    HEAPU8: new Uint8Array(4096),
    EmscriptenSendCommand() { cmdCalls++; },
    EmscriptenReceiveCommandReply: () => undefined,
  };
  await unsupportedLib.readCoreMemory(0x100, 32);
  const callsAfterFirst = cmdCalls;
  await unsupportedLib.readCoreMemory(0x100, 32);
  assert.equal(cmdCalls, callsAfterFirst, 'Unsupported READ_CORE_MEMORY must fail fast and stop retrying');

  console.log('PASS');
}

run().catch((err) => {
  console.error('FAIL:', err);
  process.exit(1);
});

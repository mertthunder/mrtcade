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

  const scoreSteps = [100, 0, 200, 500, 0, 100, 1000, 300, 200];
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
  for (const s of [100, 200, 200, 700, 700, 1200]) {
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
    const hi = ((i >>> 8) * 31 + (i >>> 16) * 97) & 0xff;
    ps1Heap[PS1_BASE + i] = ((i * 13 + 7) ^ hi) & 0xff;
    ps1Heap[PS1_BASE + i + 1] = ((i * 29 + 3) ^ (hi * 3)) & 0xff;
    ps1Heap[PS1_BASE + i + 2] = ((i * 43 + 11) ^ (hi * 5)) & 0xff;
    ps1Heap[PS1_BASE + i + 3] = ((i * 59 + 17) ^ (hi * 7)) & 0xff;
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

  // --- Suite 11: pcsx_rearmed "STv4 PCSX" savestate at unaligned 0x9025 with HLE BIOS signatures ---
  const stv4Size = 0x9025 + 0x200000 + 0x100;
  const stv4 = new Uint8Array(stv4Size);
  const stv4Dv = new DataView(stv4.buffer);
  const hdrText = 'STv4 PCSXra test';
  for (let i = 0; i < hdrText.length; i++) stv4[i] = hdrText.charCodeAt(i);
  stv4Dv.setUint32(32, 0x8b410006, true); // SaveVersion
  stv4[36] = 1; // Config.HLE = true (1 byte uint8_t boolean)
  const PSXM_OFF = 0x9025;
  // Write non-trivial HLE tables & trap signatures at exact offsets (0x00A0..0x00CC stays all zero!)
  for (let i = 0; i < 64; i++) stv4[PSXM_OFF + 0x0200 + i] = (i * 7 + 3) & 0xff;
  for (let i = 0; i < 64; i++) stv4[PSXM_OFF + 0x010000 + i] = (i * 13 + 9) & 0xff;
  for (let i = 0; i < 64; i++) stv4[PSXM_OFF + 0x080000 + i] = (i * 17 + 1) & 0xff;
  stv4Dv.setUint32(PSXM_OFF + 0x4b70, 0x03e00008, true);
  stv4Dv.setUint32(PSXM_OFF + 0x4c54, 0x240e0001, true);
  stv4Dv.setUint32(PSXM_OFF + 0x4c58, 0x03e00008, true);
  // Put unique marker inside Metal Slug 1 work RAM
  stv4Dv.setUint32(PSXM_OFF + 0x0181a6, 0x00001234, true);

  const ps1HleCore = new LibretroWasmCore({ system: 'ps1' });
  const extracted = await ps1HleCore.extractRamFromState(stv4);
  assert.ok(extracted && extracted.length === 0x200000, 'Must extract exact 2MB psxM from STv4 PCSX savestate');
  assert.equal(ps1HleCore.getDebugRamInfo().offset, 0x9025, 'Must lock exact unaligned offset 0x9025');
  assert.equal(new DataView(extracted.buffer, extracted.byteOffset, extracted.byteLength).getUint32(0x0181a6, true), 0x00001234);

  // Verify locateRamInHeap locks onto HLE psxM in HEAPU8 (even with 0x00A0 all zeros!)
  const ps1HleHeap = new Uint8Array(4 * 1024 * 1024);
  const HEAP_PSXM_BASE = 0x100000;
  ps1HleHeap.set(extracted, HEAP_PSXM_BASE);
  ps1HleCore.emscriptenModule = { HEAPU8: ps1HleHeap };
  ps1HleCore.nostalgist = {};
  await ps1HleCore.locateRamInHeap(extracted);
  assert.equal(ps1HleCore.getDebugRamInfo().heapRamPtr, HEAP_PSXM_BASE, 'Must locate HLE PS1 psxM inside WASM heap');

  // --- Suite 12: Metal Slug 1 2-byte aligned (0x0181A6) + 5 consecutive +100 soldier kills ---
  const ms1Unaligned = new Uint8Array(0x200000);
  const ms1UDv = new DataView(ms1Unaligned.buffer);
  const UNALIGNED_SCORE_ADDR = 0x0181a6; // addr % 4 === 2!
  const f12 = new ScoreFinder();
  f12.reset('TEST_MS1_UNALIGNED_SOLDIERS');
  f12.feedSample(ms1Unaligned, 0);
  for (const val of [100, 200, 300, 400, 500, 500, 1000, 1000, 2000]) {
    ms1UDv.setUint32(UNALIGNED_SCORE_ADDR, val, true);
    f12.feedSample(ms1Unaligned, 0);
  }
  const best12 = f12.getBest(ms1Unaligned);
  assert.ok(best12, 'ScoreFinder must lock onto 2-byte aligned Metal Slug 1 score across 5 consecutive +100 kills');
  assert.equal(best12.addr, UNALIGNED_SCORE_ADDR, `Expected 0x0181a6, got 0x${best12.addr.toString(16)}`);
  assert.equal(best12.enc, 'u32-le');
  assert.equal(best12.score, 2000);

  // --- Suite 13: Metal Slug 1 32-bit BCD (bcd32-le and bcd32-be) crossing carry 0x900 -> 0x1000 ---
  const bcdLeBuf = new Uint8Array(0x100000);
  const bcdLeDv = new DataView(bcdLeBuf.buffer);
  const BCD_LE_ADDR = 0x018412; // 2-byte aligned BCD LE!
  const f13le = new ScoreFinder();
  f13le.reset('TEST_MS1_BCD_LE');
  f13le.feedSample(bcdLeBuf, 0);
  for (const w of [0x00000100, 0x00000200, 0x00000900, 0x00001000, 0x00001000, 0x00001500, 0x00001500]) {
    bcdLeDv.setUint32(BCD_LE_ADDR, w, true);
    f13le.feedSample(bcdLeBuf, 0);
  }
  const best13le = f13le.getBest(bcdLeBuf);
  assert.ok(best13le, 'ScoreFinder must detect bcd32-le score crossing 0x900 -> 0x1000');
  assert.equal(best13le.addr, BCD_LE_ADDR);
  assert.equal(best13le.enc, 'bcd32-le');
  assert.equal(best13le.score, 1500);

  const bcdBeBuf = new Uint8Array(0x080000);
  const bcdBeDv = new DataView(bcdBeBuf.buffer);
  const BCD_BE_ADDR = 0x018422;
  const f13be = new ScoreFinder();
  f13be.reset('TEST_MS1_BCD_BE');
  f13be.feedSample(bcdBeBuf, 0);
  for (const w of [0x00000100, 0x00000200, 0x00000900, 0x00001000, 0x00001000, 0x00001500, 0x00001500]) {
    bcdBeDv.setUint32(BCD_BE_ADDR, w, false); // big-endian!
    f13be.feedSample(bcdBeBuf, 0);
  }
  const best13be = f13be.getBest(bcdBeBuf);
  assert.ok(best13be, 'ScoreFinder must detect bcd32-be score crossing 0x900 -> 0x1000');
  assert.equal(best13be.addr, BCD_BE_ADDR);
  assert.equal(best13be.enc, 'bcd32-be');
  assert.equal(best13be.score, 1500);

  // --- Suite 14: Boot/CD-load poisoning + zero-reset resurrection (timers stay permanently dead!) ---
  const resBuf = new Uint8Array(0x100000);
  const resDv = new DataView(resBuf.buffer);
  const RES_SCORE_ADDR = 0x018120;
  const RES_TIMER_ADDR = 0x018200;
  const f14 = new ScoreFinder();
  f14.reset('TEST_RESURRECT');
  // Boot phase: score slot holds garbage pointers & drops; timer ticks +590/+610/+600/+590
  resDv.setUint32(RES_SCORE_ADDR, 0x12345678, true);
  f14.feedSample(resBuf, 0);
  for (const [sc, tm] of [[0x00009999, 590], [0x00001234, 1200], [0x00000500, 1800], [0, 2390]]) {
    resDv.setUint32(RES_SCORE_ADDR, sc, true);
    resDv.setUint32(RES_TIMER_ADDR, tm, true);
    f14.feedSample(resBuf, 0);
  }
  // Timer resets to 0 too — MUST stay permanently dead (FLAG_TIMER_DEAD)!
  resDv.setUint32(RES_TIMER_ADDR, 0, true);
  f14.feedSample(resBuf, 0);
  for (const [sc, tm] of [[100, 100], [200, 300], [200, 300], [700, 900], [700, 900]]) {
    resDv.setUint32(RES_SCORE_ADDR, sc, true);
    resDv.setUint32(RES_TIMER_ADDR, tm, true);
    f14.feedSample(resBuf, 0);
  }
  const best14 = f14.getBest(resBuf);
  assert.ok(best14, 'Resurrected score must be found after reset to 0');
  assert.equal(best14.addr, RES_SCORE_ADDR, 'Must pick resurrected real score, never permanently killed timer');
  assert.equal(best14.score, 700);
  assert.ok(!f14.getTopCandidates(3).some((c) => c.addr === RES_TIMER_ADDR), 'Timer killed by jitter must NEVER resurrect');

  // --- Suite 15: readScoreFromDb on Metal Slug (Japan).chd ignores bogus 0x09c1e8 & locks on 0x0181a6 ---
  globalThis.window = globalThis;
  assert.ok(!SCORE_RULES.some((r) => r.id === 'ps1-metal-slug-1'), 'Bogus ps1-metal-slug-1 rule must be removed');
  const ms1Full = new Uint8Array(0x200000);
  const ms1FDv = new DataView(ms1Full.buffer);
  ms1Full[0x0100ba] = 0xff; // SLPS_009.50 in-stage active flag
  ms1Full[0x0106a8] = 1;    // P1 active
  ms1FDv.setUint32(0x09c1e8, 77770, true); // old bogus address must be ignored (rule removed!)
  const ms1FullCore = {
    consoleType: 'ps1',
    readRamByte: (addr) => (addr >= 0 && addr < ms1Full.length ? ms1Full[addr] : null),
    getLiveRamView: () => ms1Full,
  };
  dbMod.resetScoreFinder('TEST_MS1_FULL_JAPAN');
  assert.equal(readScoreFromDb(ms1FullCore, 'Metal Slug (Japan).chd', 'ps1', 'TEST_MS1_FULL_JAPAN'), null);
  assert.equal(globalThis.__mrtScoreDebug?.matchedRule, null, 'Bogus ps1-metal-slug-1 rule must be removed');
  const tBench0 = performance.now();
  for (const val of [100, 200, 300, 400, 500, 500, 1000, 1000]) {
    ms1FDv.setUint32(0x0181a6, val, true);
    readScoreFromDb(ms1FullCore, 'Metal Slug (Japan).chd', 'ps1', 'TEST_MS1_FULL_JAPAN');
  }
  const avgMs = (performance.now() - tBench0) / 8;
  const ms1Got = readScoreFromDb(ms1FullCore, 'Metal Slug (Japan).chd', 'ps1', 'TEST_MS1_FULL_JAPAN');
  assert.equal(ms1Got, 1000, 'readScoreFromDb must detect 2-byte aligned Metal Slug 1 score');
  assert.equal(globalThis.__mrtScoreDebug?.activeAddress, 0x0181a6);
  assert.equal(globalThis.__mrtScoreDebug?.activeEncoding, 'u32-le');
  console.log(`Benchmark: 2MB 4-bank PS1 scan avg = ${avgMs.toFixed(1)} ms/tick`);
  delete globalThis.window;

  // --- Suite 16: Loading-screen immunity (allowScoring: false neutralizes CD/loading counters) ---
  const loadBuf = new Uint8Array(0x200000);
  const loadDv = new DataView(loadBuf.buffer);
  const LOAD_SECTOR_ADDR = 0x018300;
  const LOAD_PROG_ADDR = 0x018310;
  const LOAD_REAL_SCORE = 0x018400;
  const f16 = new ScoreFinder();
  f16.reset('TEST_LOADING_IMMUNITY');
  // 10 loading ticks: CD sectors jump +2048/+10240/+51200 and progress jumps +100/+200/+300
  for (let t = 1; t <= 10; t++) {
    loadDv.setUint32(LOAD_SECTOR_ADDR, t * 2048, true);
    loadDv.setUint32(LOAD_PROG_ADDR, t * 100, true);
    loadDv.setUint32(LOAD_REAL_SCORE, 0, true);
    f16.feedSample(loadBuf, 0, { allowScoring: false, activeGameplay: false, requireMultipleOf100: true });
    assert.equal(
      f16.getBest(loadBuf, { allowScoring: false, activeGameplay: false, requireMultipleOf100: true }),
      null,
      'Loading screen must NEVER emit a score'
    );
  }
  // Gameplay begins: loading counters keep ticking, real score rises from 0 with pauses
  const gOpts = { allowScoring: true, activeGameplay: true, requireMultipleOf100: true };
  const s16Trace = [100, 200, 200, 700, 700, 1200, 1200];
  for (let t = 0; t < s16Trace.length; t++) {
    loadDv.setUint32(LOAD_SECTOR_ADDR, (11 + t) * 2048, true);
    loadDv.setUint32(LOAD_PROG_ADDR, (11 + t) * 100, true);
    loadDv.setUint32(LOAD_REAL_SCORE, s16Trace[t], true);
    f16.feedSample(loadBuf, 0, gOpts);
  }
  const best16 = f16.getBest(loadBuf, gOpts);
  assert.ok(best16, 'Must lock real score after loading finishes');
  assert.equal(best16.addr, LOAD_REAL_SCORE, 'Loading counters must stay dead and never win');
  assert.equal(best16.score, 1200);

  // --- Suite 17: PS1 Kernel/BIOS RAM (0x000000..0x00FFFF) exclusion ---
  const biosBuf = new Uint8Array(0x200000);
  const biosDv = new DataView(biosBuf.buffer);
  const BIOS_DECOY = 0x001200;
  const GAME_SCORE = 0x018200;
  const f17 = new ScoreFinder();
  f17.reset('TEST_BIOS_EXCLUSION');
  f17.feedSample(biosBuf, 0, gOpts);
  for (const [b, g] of [[500, 100], [1000, 200], [1000, 200], [2500, 700], [2500, 700], [4000, 1200], [4000, 1200]]) {
    biosDv.setUint32(BIOS_DECOY, b, true);
    biosDv.setUint32(GAME_SCORE, g, true);
    f17.feedSample(biosBuf, 0, gOpts);
  }
  const best17 = f17.getBest(biosBuf, gOpts);
  assert.ok(best17, 'Must lock game work RAM score');
  assert.equal(best17.addr, GAME_SCORE, 'Must never scan PS1 kernel/BIOS RAM < 0x010000');

  // --- Suite 18: Idle-without-input counter rejection ---
  const idleBuf = new Uint8Array(0x200000);
  const idleDv = new DataView(idleBuf.buffer);
  const AUTO_TICK_ADDR = 0x018500;
  const PLAYER_SCORE_ADDR = 0x018520;
  const f18 = new ScoreFinder();
  f18.reset('TEST_IDLE_REJECT');
  f18.feedSample(idleBuf, 0, { allowScoring: true, activeGameplay: true, requireMultipleOf100: true });
  // Counter rises while player is NOT touching controls -> permanently killed!
  idleDv.setUint32(AUTO_TICK_ADDR, 100, true);
  f18.feedSample(idleBuf, 0, { allowScoring: true, activeGameplay: false, requireMultipleOf100: true });
  for (const [a, p] of [[200, 100], [500, 200], [500, 200], [1200, 700], [1200, 700], [1900, 1000], [1900, 1000]]) {
    idleDv.setUint32(AUTO_TICK_ADDR, a, true);
    idleDv.setUint32(PLAYER_SCORE_ADDR, p, true);
    f18.feedSample(idleBuf, 0, gOpts);
  }
  const best18 = f18.getBest(idleBuf, gOpts);
  assert.ok(best18 && best18.addr === PLAYER_SCORE_ADDR, 'Must kill counter that rises without gameplay input');

  // --- Suite 19: DMA/CD-sector 1024-multiple rejection & Metal Slug %100 enforcement ---
  const secBuf = new Uint8Array(0x200000);
  const secDv = new DataView(secBuf.buffer);
  const DMA_10240 = 0x018600;
  const BAD_150 = 0x018610;
  const REAL_MS = 0x018620;
  const f19 = new ScoreFinder();
  f19.reset('TEST_SECTOR_AND_100');
  f19.feedSample(secBuf, 0, gOpts);
  for (const [dma, b150, real] of [
    [10240, 150, 100],
    [10240, 150, 100],
    [20480, 350, 600],
    [20480, 350, 600],
    [51200, 500, 1100],
    [51200, 500, 1100],
    [61440, 700, 2100],
    [61440, 700, 2100],
  ]) {
    secDv.setUint32(DMA_10240, dma, true);
    secDv.setUint32(BAD_150, b150, true);
    secDv.setUint32(REAL_MS, real, true);
    f19.feedSample(secBuf, 0, gOpts);
  }
  const top19 = f19.getTopCandidates(3, gOpts);
  assert.ok(!top19.some((c) => c.addr === DMA_10240), '1024-multiple DMA/sector counter must be rejected');
  assert.ok(!top19.some((c) => c.addr === BAD_150), 'Non-100-multiple must be rejected for Metal Slug');
  const best19 = f19.getBest(secBuf, gOpts);
  assert.ok(best19 && best19.addr === REAL_MS && best19.score === 2100, 'Must pick clean %100 Metal Slug score');

  // --- Suite 20: Metal Slug 1 SLPS_009.50 in-stage guard (0x0100BA / 0x0106A8) ---
  globalThis.window = globalThis;
  const slpsBuf = new Uint8Array(0x200000);
  const slpsDv = new DataView(slpsBuf.buffer);
  const slpsCore = {
    consoleType: 'ps1',
    readRamByte: (addr) => (addr >= 0 && addr < slpsBuf.length ? slpsBuf[addr] : null),
    getLiveRamView: () => slpsBuf,
  };
  dbMod.resetScoreFinder('TEST_SLPS_GUARD');
  // Boot / loading screen: STG_ACTIVE = 0x00
  slpsBuf[0x0100ba] = 0x00;
  slpsBuf[0x0100b6] = 0;
  slpsBuf[0x0100bf] = 0;
  slpsBuf[0x0106a0] = 2;
  slpsBuf[0x0106a8] = 0;
  for (let t = 1; t <= 5; t++) {
    slpsDv.setUint32(0x018700, t * 2048, true);
    assert.equal(
      readScoreFromDb(slpsCore, 'Metal Slug (Japan).chd', 'ps1', 'TEST_SLPS_GUARD', {
        hasGameplayStarted: true,
        hasRecentInput: true,
      }),
      null,
      'SLPS_009.50 loading screen (0x0100BA=0x00) must return null even with input'
    );
  }
  assert.equal(globalThis.__mrtScoreDebug?.ms1InStage, false);
  // Enter Mission 1: STG_ACTIVE = 0xFF, P1_STATUS = 1
  slpsBuf[0x0100ba] = 0xff;
  slpsBuf[0x0106a8] = 1;
  for (const val of [0, 100, 100, 600, 600, 1100, 1100, 1600, 1600]) {
    slpsDv.setUint32(0x018720, val, true);
    readScoreFromDb(slpsCore, 'Metal Slug (Japan).chd', 'ps1', 'TEST_SLPS_GUARD', {
      hasGameplayStarted: true,
      hasRecentInput: true,
    });
  }
  const slpsScore = readScoreFromDb(slpsCore, 'Metal Slug (Japan).chd', 'ps1', 'TEST_SLPS_GUARD', {
    hasGameplayStarted: true,
    hasRecentInput: true,
  });
  assert.equal(slpsScore, 1600, 'SLPS_009.50 in-stage gameplay must report real score');
  assert.equal(globalThis.__mrtScoreDebug?.ms1InStage, true);
  delete globalThis.window;

  // --- Suite 21: Metal Slug X first-boot 65,280 (0x0000FF00) & 51,200 (1024-mult) spike rejection ---
  globalThis.window = globalThis;
  const msxBootBuf = new Uint8Array(0x200000);
  const msxBootDv = new DataView(msxBootBuf.buffer);
  const msxBootCore = {
    consoleType: 'ps1',
    readRamByte: (addr) => (addr >= 0 && addr < msxBootBuf.length ? msxBootBuf[addr] : null),
    getLiveRamView: () => msxBootBuf,
  };
  dbMod.resetScoreFinder('TEST_MSX_BOOT_65280');
  assert.equal(readScoreFromDb(msxBootCore, 'Metal Slug X (USA).chd', 'ps1', 'TEST_MSX_BOOT_65280', { hasGameplayStarted: true, hasRecentInput: true }), null);
  // Boot writes 0x0000FF00 (65,280) at 0x0ee318, 0x0ee320, and old unverified 0x0ee290
  msxBootDv.setUint32(0x0ee318, 0x0000ff00, true);
  msxBootDv.setUint32(0x0ee320, 0x0000ff00, true);
  msxBootDv.setUint32(0x0ee290, 0x0000ff00, true);
  assert.equal(readScoreFromDb(msxBootCore, 'Metal Slug X (USA).chd', 'ps1', 'TEST_MSX_BOOT_65280', { hasGameplayStarted: true, hasRecentInput: true }), null, 'Must reject 65,280 (0x0000FF00) boot mask');
  // Boot write 51,200 (0xC800 = 50 * 1024, divisible by 100 AND 1024!)
  msxBootDv.setUint32(0x0ee318, 51200, true);
  msxBootDv.setUint32(0x0ee320, 0, true);
  assert.equal(readScoreFromDb(msxBootCore, 'Metal Slug X (USA).chd', 'ps1', 'TEST_MSX_BOOT_65280', { hasGameplayStarted: true, hasRecentInput: true }), null, 'Must reject 51,200 (1024-multiple) boot spike');
  // Mission 1 resets 0x0ee318 back to 0, then climbs cleanly 100 -> 200 -> 700 with active gameplay
  msxBootDv.setUint32(0x0ee318, 0, true);
  assert.equal(readScoreFromDb(msxBootCore, 'Metal Slug X (USA).chd', 'ps1', 'TEST_MSX_BOOT_65280', { hasGameplayStarted: true, hasRecentInput: true }), null);
  msxBootDv.setUint32(0x0ee318, 100, true);
  assert.equal(readScoreFromDb(msxBootCore, 'Metal Slug X (USA).chd', 'ps1', 'TEST_MSX_BOOT_65280', { hasGameplayStarted: true, hasRecentInput: true }), 100);
  msxBootDv.setUint32(0x0ee318, 200, true);
  assert.equal(readScoreFromDb(msxBootCore, 'Metal Slug X (USA).chd', 'ps1', 'TEST_MSX_BOOT_65280', { hasGameplayStarted: true, hasRecentInput: true }), 200);
  msxBootDv.setUint32(0x0ee318, 700, true);
  assert.equal(readScoreFromDb(msxBootCore, 'Metal Slug X (USA).chd', 'ps1', 'TEST_MSX_BOOT_65280', { hasGameplayStarted: true, hasRecentInput: true }), 700);
  delete globalThis.window;

  // --- Suite 22: Metal Slug X sustained combat, alternating +1000/+1100, Mission Clear +150k, and Continue reset ---
  globalThis.window = globalThis;
  const msxLongBuf = new Uint8Array(0x200000);
  const msxLongDv = new DataView(msxLongBuf.buffer);
  msxLongDv.setUint32(0x0ee320, 80000, true); // decoy at alt address
  const msxLongCore = {
    consoleType: 'ps1',
    readRamByte: (addr) => (addr >= 0 && addr < msxLongBuf.length ? msxLongBuf[addr] : null),
    getLiveRamView: () => msxLongBuf,
  };
  dbMod.resetScoreFinder('TEST_MSX_LONG_COMBAT');
  const activeOpts = { hasGameplayStarted: true, hasRecentInput: true };
  assert.equal(readScoreFromDb(msxLongCore, 'Metal Slug X (USA).chd', 'ps1', 'TEST_MSX_LONG_COMBAT', activeOpts), null);
  // 1. 8 consecutive +100 soldier kills (previously killed at consecUps=6 / jitterStreak=4!)
  for (let k = 1; k <= 8; k++) {
    const expected = k * 100;
    msxLongDv.setUint32(0x0ee318, expected, true);
    msxLongDv.setUint32(0x019000, k * 1000, true); // rising decoy
    assert.equal(
      readScoreFromDb(msxLongCore, 'Metal Slug X (USA).chd', 'ps1', 'TEST_MSX_LONG_COMBAT', activeOpts),
      expected,
      `Kill ${k} must track exact 0x0ee318 score`
    );
    assert.equal(globalThis.__mrtScoreDebug?.activeAddress, 0x0ee318);
  }
  // 2. Alternating +1000, +1100, +1000, +1100 combat deltas
  for (const expected of [1800, 2900, 3900, 5000]) {
    msxLongDv.setUint32(0x0ee318, expected, true);
    assert.equal(
      readScoreFromDb(msxLongCore, 'Metal Slug X (USA).chd', 'ps1', 'TEST_MSX_LONG_COMBAT', activeOpts),
      expected,
      `Alternating combat delta -> ${expected}`
    );
    assert.equal(globalThis.__mrtScoreDebug?.activeAddress, 0x0ee318);
  }
  // 3. Hands-off Mission 1 Clear POW + Slug bonus (+150,000)
  msxLongDv.setUint32(0x0ee318, 155000, true);
  assert.equal(
    readScoreFromDb(msxLongCore, 'Metal Slug X (USA).chd', 'ps1', 'TEST_MSX_LONG_COMBAT', {
      hasGameplayStarted: true,
      hasRecentInput: false,
    }),
    155000,
    'Hands-off Mission Clear +150k bonus must stay locked on 0x0ee318'
  );
  assert.equal(globalThis.__mrtScoreDebug?.activeAddress, 0x0ee318);
  // 4. Continue resets 0x0ee318 to 0 -> must return null (NEVER fall back to decoy 80,000!) then track new run
  msxLongDv.setUint32(0x0ee318, 0, true);
  assert.equal(
    readScoreFromDb(msxLongCore, 'Metal Slug X (USA).chd', 'ps1', 'TEST_MSX_LONG_COMBAT', activeOpts),
    null,
    'Continue reset to 0 must return null, never 80,000 decoy'
  );
  msxLongDv.setUint32(0x0ee318, 100, true);
  assert.equal(readScoreFromDb(msxLongCore, 'Metal Slug X (USA).chd', 'ps1', 'TEST_MSX_LONG_COMBAT', activeOpts), 100);
  msxLongDv.setUint32(0x0ee318, 400, true);
  assert.equal(readScoreFromDb(msxLongCore, 'Metal Slug X (USA).chd', 'ps1', 'TEST_MSX_LONG_COMBAT', activeOpts), 400);
  assert.equal(globalThis.__mrtScoreDebug?.activeAddress, 0x0ee318);
  delete globalThis.window;

  // --- Suite 23: locatePs1RamByBiosSig picks LIVE mutating psxM over frozen savestate copy ---
  {
    const heap = new Uint8Array(0x600000);
    const dv = new DataView(heap.buffer);
    const STALE_BASE = 0x020000;
    const LIVE_BASE = 0x260000;
    const writeHleSig = (base) => {
      dv.setUint32(base + 0x4b70, 0x03e00008, true);
      dv.setUint32(base + 0x4c54, 0x240e0001, true);
      dv.setUint32(base + 0x4c58, 0x03e00008, true);
      dv.setUint32(base + 0x020000, 0x12345678, true);
    };
    writeHleSig(STALE_BASE);
    writeHleSig(LIVE_BASE);
    const core = new LibretroWasmCore({ system: 'ps1' });
    core.emscriptenModule = { HEAPU8: heap };
    const mutTimer = setTimeout(() => {
      heap[LIVE_BASE + 0x030000] ^= 0xff;
      heap[LIVE_BASE + 0x050000] ^= 0xaa;
    }, 80);
    const ok = await core.locatePs1RamByBiosSig();
    clearTimeout(mutTimer);
    assert.equal(ok, true, 'locatePs1RamByBiosSig must succeed without savestates');
    assert.equal(core.getDebugRamInfo().heapRamPtr, LIVE_BASE, 'Must pick live mutating psxM over frozen copy');
  }

  // --- Suite 24: PS1 Metal Slug X recovers cleanly after >50k boot garbage & fast Continue restart ---
  {
    globalThis.window = globalThis;
    const buf = new Uint8Array(0x200000);
    const dv = new DataView(buf.buffer);
    const core = {
      consoleType: 'ps1',
      readRamByte: (addr) => (addr >= 0 && addr < buf.length ? buf[addr] : null),
      getLiveRamView: () => buf,
    };
    const opts = { hasGameplayStarted: true, hasRecentInput: true };
    dbMod.resetScoreFinder('TEST_MSX_RECOVER_80K');
    dv.setUint32(0x0ee318, 80000, true); // title garbage > 50k on first tick
    assert.equal(readScoreFromDb(core, 'Metal Slug X (USA).chd', 'ps1', 'TEST_MSX_RECOVER_80K', opts), null);
    dv.setUint32(0x0ee318, 0, true); // Mission 1 reset
    assert.equal(readScoreFromDb(core, 'Metal Slug X (USA).chd', 'ps1', 'TEST_MSX_RECOVER_80K', opts), null);
    dv.setUint32(0x0ee318, 100, true);
    assert.equal(readScoreFromDb(core, 'Metal Slug X (USA).chd', 'ps1', 'TEST_MSX_RECOVER_80K', opts), 100);
    dv.setUint32(0x0ee318, 700, true);
    assert.equal(readScoreFromDb(core, 'Metal Slug X (USA).chd', 'ps1', 'TEST_MSX_RECOVER_80K', opts), 700);
    dv.setUint32(0x0ee318, 45000, true);
    assert.equal(readScoreFromDb(core, 'Metal Slug X (USA).chd', 'ps1', 'TEST_MSX_RECOVER_80K', opts), 45000);
    // Fast Continue restart skipping observed 0 (45000 -> 100 -> 400)
    dv.setUint32(0x0ee318, 100, true);
    assert.equal(readScoreFromDb(core, 'Metal Slug X (USA).chd', 'ps1', 'TEST_MSX_RECOVER_80K', opts), 100);
    dv.setUint32(0x0ee318, 400, true);
    assert.equal(readScoreFromDb(core, 'Metal Slug X (USA).chd', 'ps1', 'TEST_MSX_RECOVER_80K', opts), 400);
    delete globalThis.window;
  }

  // --- Suite 25: Metal Slug X tank rapid-fire (+10 hits) + kill on 0x0ee318 ---
  {
    globalThis.window = globalThis;
    const buf = new Uint8Array(0x200000);
    const dv = new DataView(buf.buffer);
    dv.setUint32(0x0ee320, 80000, true); // decoy at alt address
    dv.setUint32(0x019200, 0x00000800, true); // 00 08 00 00 tank bitflag decoy (BCD BE = 80,000)
    const core = {
      consoleType: 'ps1',
      readRamByte: (addr) => (addr >= 0 && addr < buf.length ? buf[addr] : null),
      getLiveRamView: () => buf,
    };
    const opts = { hasGameplayStarted: true, hasRecentInput: true };
    dbMod.resetScoreFinder('TEST_MSX_TANK_10PTS');
    assert.equal(readScoreFromDb(core, 'Metal Slug X (USA).chd', 'ps1', 'TEST_MSX_TANK_10PTS', opts), null);
    for (const expected of [100, 200, 500, 1000, 1010, 1020, 1030, 1040, 1050, 1150, 1250, 2250]) {
      dv.setUint32(0x0ee318, expected, true);
      const got = readScoreFromDb(core, 'Metal Slug X (USA).chd', 'ps1', 'TEST_MSX_TANK_10PTS', opts);
      assert.equal(got, expected, `Tank combat score must track exact ${expected} (got ${got})`);
      assert.equal(globalThis.__mrtScoreDebug?.activeAddress, 0x0ee318);
    }
    delete globalThis.window;
  }

  // --- Suite 26: Metal Slug X non-US dump ScoreFinder fallback + tank +10 hits vs 80,000 BCD bitflag decoy ---
  {
    globalThis.window = globalThis;
    const buf = new Uint8Array(0x200000);
    const dv = new DataView(buf.buffer);
    const core = {
      consoleType: 'ps1',
      readRamByte: (addr) => (addr >= 0 && addr < buf.length ? buf[addr] : null),
      getLiveRamView: () => buf,
    };
    const opts = { hasGameplayStarted: true, hasRecentInput: true };
    const REAL_ADDR = 0x0f1200;
    const FLAG_ADDR = 0x019200;
    dbMod.resetScoreFinder('TEST_MSX_NONUS_TANK');
    const trace = [
      [0, 0x00000000],
      [100, 0x00000100], // BE 00 01 00 00 -> 10,000
      [100, 0x00000100],
      [600, 0x00000200], // BE 00 02 00 00 -> 20,000
      [600, 0x00000200],
      [1100, 0x00000400], // BE 00 04 00 00 -> 40,000
      [1100, 0x00000400],
      [1110, 0x00000800], // BE 00 08 00 00 -> 80,000
      [1120, 0x00000800],
      [1130, 0x00000800],
      [1140, 0x00000800],
      [1150, 0x00000800],
      [2150, 0x00000800],
    ];
    let lastScore = null;
    for (const [realVal, flagVal] of trace) {
      dv.setUint32(0x0ee318, 0, true); // non-US dump leaves US addr at 0
      dv.setUint32(REAL_ADDR, realVal, true);
      dv.setUint32(FLAG_ADDR, flagVal, true);
      const got = readScoreFromDb(core, 'Metal Slug X (Europe).chd', 'ps1', 'TEST_MSX_NONUS_TANK', opts);
      assert.notEqual(got, 80000, 'BCD tank bitflag 0x00000800 must NEVER emit 80,000');
      lastScore = got;
    }
    assert.equal(lastScore, 2150, 'Non-US Metal Slug X ScoreFinder must survive tank +10 hits and reach 2150');
    assert.equal(globalThis.__mrtScoreDebug?.activeAddress, REAL_ADDR);
    delete globalThis.window;
  }

  // --- Suite 27: Generic PS1 BCD single-bit power-of-2 bitflag rejection ---
  {
    const buf = new Uint8Array(0x200000);
    const dv = new DataView(buf.buffer);
    const REAL_ADDR = 0x018900;
    const FLAG_ADDR = 0x018920;
    const f27 = new ScoreFinder();
    f27.reset('TEST_BCD_SINGLE_BIT_FLAG');
    const gOpts27 = { allowScoring: true, activeGameplay: true, disableBcd: false };
    const trace27 = [
      [0, 0x00000000],
      [100, 0x00000100], // BCD BE: 10,000
      [100, 0x00000100],
      [300, 0x00000200], // BCD BE: 20,000
      [300, 0x00000200],
      [800, 0x00000400], // BCD BE: 40,000
      [800, 0x00000400],
      [1500, 0x00000800], // BCD BE: 80,000
      [1500, 0x00000800],
    ];
    for (const [rv, fv] of trace27) {
      dv.setUint32(REAL_ADDR, rv, true);
      dv.setUint32(FLAG_ADDR, fv, true);
      f27.feedSample(buf, 0, gOpts27);
    }
    const top27 = f27.getTopCandidates(3, gOpts27);
    assert.ok(!top27.some((c) => c.addr === FLAG_ADDR), 'Single-bit power-of-2 BCD bitflag must be rejected');
    const best27 = f27.getBest(buf, gOpts27);
    assert.ok(best27 && best27.addr === REAL_ADDR && best27.score === 1500, 'Must pick real score over BCD bitflag');
  }

  console.log('PASS');
}

run().catch((err) => {
  console.error('FAIL:', err);
  process.exit(1);
});

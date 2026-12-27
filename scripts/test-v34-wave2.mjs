import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import esbuild from 'esbuild';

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

// Polyfill minimal localStorage for Node tests
const lsData = new Map();
globalThis.localStorage = {
  getItem: (k) => (lsData.has(k) ? lsData.get(k) : null),
  setItem: (k, v) => lsData.set(k, String(v)),
  removeItem: (k) => lsData.delete(k),
  clear: () => lsData.clear(),
};

const cheatMod = await bundleAndImport('src/speedrun/cheat-ram-watch.ts', 'test-w2-cheat.mjs');
const scoreMod = await bundleAndImport('src/speedrun/score-db.ts', 'test-w2-score.mjs');
const raMod = await bundleAndImport('src/retroachievements/ra-client.ts', 'test-w2-ra.mjs');
const discMod = await bundleAndImport('src/ui/disc-memcard-panel.ts', 'test-w2-disc.mjs');
const galMod = await bundleAndImport('src/storage/media-gallery.ts', 'test-w2-gal.mjs');

function makeMemCore(buf) {
  return {
    consoleType: 'ps1',
    supportsFastRollback: false,
    syncHandshakeKind: 'savestate',
    init: async () => {},
    loadRom: async () => {},
    stepFrame: () => {},
    saveStateAsync: async () => new Uint8Array(),
    loadStateAsync: async () => {},
    getStateChecksum: () => 0,
    readRamByte: (addr) => (addr >= 0 && addr < buf.length ? buf[addr] : null),
    writeRamByte: (addr, val) => {
      if (addr < 0 || addr >= buf.length) return false;
      buf[addr] = val & 0xff;
      return true;
    },
    getLiveRamView: () => buf,
    reset: () => {},
    destroy: () => {},
  };
}

// 1. Test RA VAL: formula evaluator
{
  const ram = new Uint8Array(0x200000);
  // 0x100: 16-bit LE = 250
  ram[0x100] = 0xfa; ram[0x101] = 0x00;
  // 0x110: 8-bit = 12
  ram[0x110] = 12;
  // 0x120: 24-bit LE = 1000
  ram[0x120] = 0xe8; ram[0x121] = 0x03; ram[0x122] = 0x00;
  // 0x130: 32-bit LE = 54320
  ram[0x130] = 0x30; ram[0x131] = 0xd4; ram[0x132] = 0x00; ram[0x133] = 0x00;
  // 0x140: BCD32 LE = 123450
  ram[0x140] = 0x50; ram[0x141] = 0x34; ram[0x142] = 0x12; ram[0x143] = 0x00;
  const core = makeMemCore(ram);

  assert.equal(cheatMod.evalRaValueFormula(core, '0xH110*100'), 1200);
  assert.equal(cheatMod.evalRaValueFormula(core, '0x 100_A:0xW120'), 1250);
  assert.equal(cheatMod.evalRaValueFormula(core, '0xX130_B:0x 100'), 54070);
  assert.equal(cheatMod.evalRaValueFormula(core, 'b0xX140'), 123450);
  assert.equal(cheatMod.evalRaValueFormula(core, '0xH110*10$0xX130'), 54320); // $ MAX
  // Invalid BCD byte must return null
  ram[0x150] = 0xab; ram[0x151] = 0x12; ram[0x152] = 0x00; ram[0x153] = 0x00;
  assert.equal(cheatMod.evalRaValueFormula(core, 'b0xX150'), null);
  console.log('  [OK] RA VAL formula evaluator');
}

// 2. Test pickBestScoreFormula
{
  const f = raMod.pickBestScoreFormula([
    { id: 1, title: 'Stage 1 Speedrun', description: '', format: 'TIME', lowerIsBetter: true, mem: '', valueFormula: '0x100' },
    { id: 2, title: 'High Score', description: '', format: 'SCORE', lowerIsBetter: false, mem: '', valueFormula: '0xX0ee318' },
  ]);
  assert.equal(f, '0xX0ee318');
  console.log('  [OK] pickBestScoreFormula');
}

// 3. Test Cheat parser + strict soloAllowed gate
{
  const gs16 = cheatMod.parseCheatCodeLine('800EE318 1234');
  assert.equal(gs16.length, 1);
  assert.equal(gs16[0].addr, 0x0ee318);
  assert.equal(gs16[0].value, 0x1234);
  assert.equal(gs16[0].width, 2);

  const gs8 = cheatMod.parseCheatCodeLine('300106A0 0009');
  assert.equal(gs8.length, 1);
  assert.equal(gs8[0].width, 1);
  assert.equal(gs8[0].value, 9);

  const par = cheatMod.parseCheatCodeLine('7E0053FF');
  assert.equal(par.length, 1);
  assert.equal(par[0].addr, 0x0053);
  assert.equal(par[0].value, 0xff);

  const cht = cheatMod.parseRetroArchCht(
    'cheats = 2\n' +
    'cheat0_desc = "Inf Lives"\ncheat0_code = "300106A0 0009"\ncheat0_enable = true\n' +
    'cheat1_desc = "Raw Score"\ncheat1_address = "256"\ncheat1_value = "500"\ncheat1_enable = true\n'
  );
  assert.equal(cht.length, 2);
  assert.equal(cht[0].desc, 'Inf Lives');
  assert.equal(cht[1].writes[0].addr, 256);

  const ram = new Uint8Array(0x200000);
  const core = makeMemCore(ram);
  const eng = new cheatMod.CheatEngine();
  eng.addCheat('HASH1', 'Test', '0x1234=42', true);
  // MUST write ZERO bytes when soloAllowed is false
  assert.equal(eng.applyFrame(core, 'HASH1', false), 0);
  assert.equal(ram[0x1234], 0);
  // Writes exact byte when soloAllowed is true
  assert.equal(eng.applyFrame(core, 'HASH1', true), 1);
  assert.equal(ram[0x1234], 42);
  console.log('  [OK] Cheat parser & strict solo gate');
}

// 4. Test RamSearchSession + Score Pin + RA formula precedence
{
  const ram = new Uint8Array(0x200000);
  // Decoy in BIOS region (< 0x10000) must be skipped on 2MB PS1 dump
  ram[0x1000] = 0x78; ram[0x1001] = 0x56;
  // Real score in game work RAM
  const setU32 = (off, v) => {
    ram[off] = v & 0xff;
    ram[off + 1] = (v >>> 8) & 0xff;
    ram[off + 2] = (v >>> 16) & 0xff;
    ram[off + 3] = (v >>> 24) & 0xff;
  };
  setU32(0x120000, 100);
  const s = new cheatMod.RamSearchSession();
  const c0 = s.reset(ram, 'u32-le', 100);
  assert.equal(c0, 1);
  setU32(0x120000, 300);
  assert.equal(s.refine(ram, 'inc'), 1);
  assert.equal(s.refine(ram, 'exact', 300), 1);
  const hits = s.getHits(ram);
  assert.equal(hits[0].addr, 0x120000);
  assert.equal(hits[0].value, 300);

  // Precedence: pinned > RA formula > DB/finder
  const core = makeMemCore(ram);
  setU32(0x120000, 77700);
  setU32(0x130000, 22200);
  scoreMod.setActiveRaScoreFormula('TESTOV', '0xX130000');
  assert.equal(scoreMod.readScoreFromDb(core, 'Unknown Game', 'ps1', 'TESTOV', { hasGameplayStarted: true }), 22200);
  scoreMod.setPinnedScoreAddress('TESTOV', 0x120000, 'u32-le');
  assert.equal(scoreMod.readScoreFromDb(core, 'Unknown Game', 'ps1', 'TESTOV', { hasGameplayStarted: true }), 77700);
  scoreMod.clearPinnedScoreAddress('TESTOV');
  assert.equal(scoreMod.readScoreFromDb(core, 'Unknown Game', 'ps1', 'TESTOV', { hasGameplayStarted: true }), 22200);
  scoreMod.setActiveRaScoreFormula('TESTOV', null);
  console.log('  [OK] RamSearchSession & score precedence');
}

// 5. Test Multi-Disc .m3u & sibling detection
{
  const m3u = discMod.parseM3uDiscs('# comment\nFF7 (Disc 1).chd\nFF7 (Disc 2).chd\nFF7 (Disc 3).chd\n', 'D:\\PS1');
  assert.equal(m3u.length, 3);
  assert.equal(m3u[1].label, 'Disc 2');
  assert.equal(m3u[1].path, 'D:\\PS1\\FF7 (Disc 2).chd');

  const sibs = discMod.detectSiblingDiscs('Metal Gear Solid (USA) (Disc 1).chd', [
    'Metal Gear Solid (USA) (Disc 2).chd',
    'Metal Gear Solid (USA) (Disc 1).chd',
    'Other Game (Disc 1).chd',
  ]);
  assert.equal(sibs.length, 2);
  assert.equal(sibs[0].label, 'Disc 1');
  assert.equal(sibs[1].label, 'Disc 2');
  console.log('  [OK] Multi-disc .m3u & sibling detection');
}

// 6. Test RollingSegmentTracker bounds (30s window + 48 MB cap)
{
  const trk = new galMod.RollingSegmentTracker(30_000, 10_000);
  trk.pushSegment(0, 15_000, 4000);
  trk.pushSegment(15_000, 30_000, 4000);
  assert.equal(trk.getRecentSegments().length, 2);
  // Pushing segment exceeding byte cap evicts oldest
  trk.pushSegment(30_000, 45_000, 4000);
  assert.ok(trk.totalBytes() <= 10_000);
  assert.equal(trk.getRecentSegments().length, 2);
  // Pushing segment far in the future evicts old time-window segment
  trk.pushSegment(90_000, 105_000, 2000);
  assert.equal(trk.getRecentSegments().length, 1);
  console.log('  [OK] RollingSegmentTracker bounds');
}

console.log('PASS: Wave 2 tests');

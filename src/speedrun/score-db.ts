import type { EmulatorCore } from '../types';
import { ScoreFinder, type ScoreFinderCandidate, purgeLegacyScoreAddrStorage } from './score-finder';
import { EXTENDED_SCORE_RULES } from './score-db-extended';
import { evalRaValueFormula, readRamTyped, type RamValueType } from './cheat-ram-watch';

const SCORE_PIN_KEY = 'mrtcade.scorePin.v1';
const activeRaFormulas = new Map<string, string>();

export interface PinnedScoreSpec {
  addr: number;
  type: RamValueType;
}

function loadPinMap(): Record<string, PinnedScoreSpec> {
  if (typeof localStorage === 'undefined') return {};
  try {
    const raw = localStorage.getItem(SCORE_PIN_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

export function setPinnedScoreAddress(romHash: string, addr: number, type: RamValueType): void {
  if (!romHash || typeof localStorage === 'undefined') return;
  try {
    const map = loadPinMap();
    map[romHash] = { addr: addr >>> 0, type };
    localStorage.setItem(SCORE_PIN_KEY, JSON.stringify(map));
  } catch {}
}

export function getPinnedScoreAddress(romHash: string): PinnedScoreSpec | null {
  if (!romHash) return null;
  const map = loadPinMap();
  const hit = map[romHash];
  if (hit && typeof hit.addr === 'number' && hit.addr >= 0 && typeof hit.type === 'string') {
    return hit;
  }
  return null;
}

export function clearPinnedScoreAddress(romHash: string): void {
  if (!romHash || typeof localStorage === 'undefined') return;
  try {
    const map = loadPinMap();
    if (romHash in map) {
      delete map[romHash];
      localStorage.setItem(SCORE_PIN_KEY, JSON.stringify(map));
    }
  } catch {}
}

export function setActiveRaScoreFormula(romHash: string, formula: string | null): void {
  if (!romHash) return;
  const f = (formula || '').trim();
  if (f) activeRaFormulas.set(romHash, f);
  else activeRaFormulas.delete(romHash);
}

export function getActiveRaScoreFormula(romHash: string): string | null {
  return romHash ? activeRaFormulas.get(romHash) || null : null;
}

function readTypedFromCore(core: EmulatorCore, addr: number, type: RamValueType): number | null {
  if (typeof core.getLiveRamView === 'function') {
    const view = core.getLiveRamView();
    if (view && view.length > addr) {
      return readRamTyped(view, addr, type);
    }
  }
  if (typeof core.readRamByte !== 'function') return null;
  const len = type === 'u8' ? 1 : type === 'u16-le' || type === 'bcd16-le' ? 2 : 4;
  const buf = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    const b = core.readRamByte(addr + i);
    if (b === null || b === undefined) return null;
    buf[i] = b & 0xff;
  }
  return readRamTyped(buf, 0, type);
}

export type ScoreEncoding =
  | 'bcd-le'
  | 'bcd-be'
  | 'digits'
  | 'u16-le'
  | 'u24-le'
  | 'u32-le'
  | 'u32-be'
  | 'u16-be';

export interface ScoreAddressSpec {
  addr: number;
  bytes: number;
  encoding: ScoreEncoding;
  multiplier?: number;
  divisibleBy?: number;
  maxScore?: number;
  allowTopHexOverflow?: boolean;
  guard?: (core: EmulatorCore) => boolean;
}

export interface ScoreGameRule {
  id: string;
  consoleType: 'nes' | 'snes' | 'gba' | 'sega' | 'ps1' | 'ps2' | 'n64';
  matches: string[];
  candidates: ScoreAddressSpec[];
  pick?: 'first' | 'max';
  verifyRising?: boolean;
  guard?: (core: EmulatorCore) => boolean;
}

export const isBcdByte = (x: number, allowHighHex = false): boolean => {
  const hi = (x >> 4) & 0x0f;
  const lo = x & 0x0f;
  if (lo > 9) return false;
  return allowHighHex ? hi <= 0x0f : hi <= 9;
};
const bcdVal = (x: number): number => ((x >> 4) & 0x0f) * 10 + (x & 0x0f);

export function evalSpecDetailed(core: EmulatorCore, spec: ScoreAddressSpec): { raw: number | null; valid: number | null } {
  if (spec.guard && !spec.guard(core)) return { raw: null, valid: null };
  const rb = core.readRamByte;
  if (typeof rb !== 'function') return { raw: null, valid: null };
  const rawBytes: number[] = [];
  for (let i = 0; i < spec.bytes; i++) {
    const v = rb.call(core, spec.addr + i);
    if (v === null || v === undefined) return { raw: null, valid: null };
    rawBytes.push(v & 0xff);
  }
  let val = 0;
  switch (spec.encoding) {
    case 'bcd-le':
      for (let i = rawBytes.length - 1; i >= 0; i--) {
        const isTop = i === rawBytes.length - 1;
        if (!isBcdByte(rawBytes[i], isTop && Boolean(spec.allowTopHexOverflow))) return { raw: null, valid: null };
        val = val * 100 + bcdVal(rawBytes[i]);
      }
      break;
    case 'bcd-be':
      for (let i = 0; i < rawBytes.length; i++) {
        const isTop = i === 0;
        if (!isBcdByte(rawBytes[i], isTop && Boolean(spec.allowTopHexOverflow))) return { raw: null, valid: null };
        val = val * 100 + bcdVal(rawBytes[i]);
      }
      break;
    case 'digits':
      for (let i = 0; i < rawBytes.length; i++) {
        if (rawBytes[i] > 9) return { raw: null, valid: null };
        val = val * 10 + rawBytes[i];
      }
      break;
    case 'u16-le':
      val = (rawBytes[0] | (rawBytes[1] << 8)) >>> 0;
      break;
    case 'u16-be':
      val = ((rawBytes[0] << 8) | rawBytes[1]) >>> 0;
      break;
    case 'u24-le':
      val = (rawBytes[0] | (rawBytes[1] << 8) | (rawBytes[2] << 16)) >>> 0;
      break;
    case 'u32-le':
      val = (rawBytes[0] | (rawBytes[1] << 8) | (rawBytes[2] << 16) | (rawBytes[3] << 24)) >>> 0;
      break;
    case 'u32-be':
      val = ((rawBytes[0] << 24) | (rawBytes[1] << 16) | (rawBytes[2] << 8) | rawBytes[3]) >>> 0;
      break;
  }
  const scaled = Math.round(val * (spec.multiplier ?? 1));
  if (scaled === 0) return { raw: 0, valid: null };
  if (scaled < 0) return { raw: scaled, valid: null };
  if (spec.maxScore && scaled >= spec.maxScore) return { raw: scaled, valid: null };
  if (spec.divisibleBy && scaled % spec.divisibleBy !== 0) return { raw: scaled, valid: null };
  return { raw: scaled, valid: scaled };
}

export function evalSpec(core: EmulatorCore, spec: ScoreAddressSpec): number | null {
  return evalSpecDetailed(core, spec).valid;
}

/**
 * Verified multi-console classic arcade score RAM table (55+ titles).
 * Every rule uses ROM title matching + sanity caps + optional title/demo guards.
 */
export const SCORE_RULES: ScoreGameRule[] = [
  // ======================== NES ========================
  {
    id: 'nes-contra',
    consoleType: 'nes',
    matches: ['contra', 'probotector'],
    guard: (c) => {
      const demo = c.readRamByte?.(0x001c);
      const rtn = c.readRamByte?.(0x0018);
      return demo === 0 && rtn !== null && rtn !== undefined && rtn >= 2 && rtn <= 8;
    },
    candidates: [
      { addr: 0x07e2, bytes: 2, encoding: 'u16-le', multiplier: 100, maxScore: 5_000_000 },
    ],
  },
  {
    id: 'nes-super-c',
    consoleType: 'nes',
    matches: ['super c', 'super contra'],
    candidates: [
      { addr: 0x07e2, bytes: 2, encoding: 'u16-le', multiplier: 100, maxScore: 5_000_000 },
      { addr: 0x07e0, bytes: 2, encoding: 'u16-le', multiplier: 100, maxScore: 5_000_000 },
    ],
  },
  {
    id: 'nes-smb1',
    consoleType: 'nes',
    matches: ['super mario bros', 'smb1', 'smb '],
    candidates: [
      { addr: 0x07dd, bytes: 6, encoding: 'digits', multiplier: 10, maxScore: 9_999_990 },
    ],
  },
  {
    id: 'nes-smb3',
    consoleType: 'nes',
    matches: ['super mario bros. 3', 'super mario bros 3', 'smb3'],
    candidates: [
      { addr: 0x0715, bytes: 3, encoding: 'u24-le', multiplier: 10, maxScore: 9_999_990 },
    ],
  },
  {
    id: 'nes-tetris-tengen',
    consoleType: 'nes',
    matches: ['tengen tetris', 'tetris (tengen'],
    candidates: [
      { addr: 0x0070, bytes: 3, encoding: 'bcd-le', maxScore: 999_999 },
      { addr: 0x0050, bytes: 3, encoding: 'bcd-le', maxScore: 999_999 },
    ],
  },
  {
    id: 'nes-tetris-bps',
    consoleType: 'nes',
    matches: ['bullet-proof', 'bps tetris', 'tetris (japan)'],
    candidates: [{ addr: 0x0600, bytes: 6, encoding: 'digits', maxScore: 999_999 }],
  },
  {
    id: 'nes-tetris',
    consoleType: 'nes',
    matches: ['tetris'],
    pick: 'max',
    // Strictly require active gameplay mode ($00C0 === 4); blocks title/menu/level-select (0..3) and demo (5)
    guard: (c) => c.readRamByte?.(0x00c0) === 4,
    candidates: [
      {
        addr: 0x0053,
        bytes: 3,
        encoding: 'bcd-le',
        allowTopHexOverflow: true,
        maxScore: 9_999_999,
      }, // Nintendo NES working score copy
      {
        addr: 0x0073,
        bytes: 3,
        encoding: 'bcd-le',
        allowTopHexOverflow: true,
        maxScore: 9_999_999,
      }, // Nintendo NES P1 score copy
    ],
  },
  {
    id: 'nes-bomberman-2',
    consoleType: 'nes',
    matches: ['bomberman ii', 'bomberman 2'],
    candidates: [
      { addr: 0x004e, bytes: 3, encoding: 'bcd-be', multiplier: 100, maxScore: 9_999_900 },
      { addr: 0x0050, bytes: 3, encoding: 'bcd-le', multiplier: 10, maxScore: 9_999_900 },
    ],
  },
  {
    id: 'nes-bomberman',
    consoleType: 'nes',
    matches: ['bomberman'],
    candidates: [
      { addr: 0x00a1, bytes: 6, encoding: 'digits', maxScore: 9_999_990 },
      { addr: 0x0099, bytes: 3, encoding: 'bcd-be', multiplier: 100, maxScore: 9_999_900 },
    ],
  },
  {
    id: 'nes-ninja-gaiden',
    consoleType: 'nes',
    matches: ['ninja gaiden', 'shadow warriors'],
    candidates: [
      { addr: 0x0060, bytes: 3, encoding: 'bcd-be', maxScore: 999_999 },
      { addr: 0x0063, bytes: 3, encoding: 'bcd-le', maxScore: 999_999 },
    ],
  },
  {
    id: 'nes-pacman',
    consoleType: 'nes',
    matches: ['pac-man', 'pacman', 'ms. pac-man'],
    candidates: [
      { addr: 0x0070, bytes: 3, encoding: 'bcd-be', multiplier: 10, maxScore: 9_999_990 },
      { addr: 0x0050, bytes: 6, encoding: 'digits', maxScore: 9_999_990 },
    ],
  },
  {
    id: 'nes-galaga',
    consoleType: 'nes',
    matches: ['galaga'],
    candidates: [
      { addr: 0x00e0, bytes: 6, encoding: 'digits', multiplier: 10, maxScore: 9_999_990 },
      { addr: 0x0013, bytes: 3, encoding: 'bcd-be', multiplier: 10, maxScore: 9_999_990 },
    ],
  },
  {
    id: 'nes-donkey-kong',
    consoleType: 'nes',
    matches: ['donkey kong'],
    candidates: [
      { addr: 0x0025, bytes: 3, encoding: 'bcd-be', maxScore: 999_999 },
      { addr: 0x0028, bytes: 3, encoding: 'bcd-le', maxScore: 999_999 },
    ],
  },
  {
    id: 'nes-balloon-fight',
    consoleType: 'nes',
    matches: ['balloon fight'],
    candidates: [{ addr: 0x00e0, bytes: 3, encoding: 'bcd-be', multiplier: 10, maxScore: 9_999_990 }],
  },
  {
    id: 'nes-ice-climber',
    consoleType: 'nes',
    matches: ['ice climber'],
    candidates: [{ addr: 0x0190, bytes: 6, encoding: 'digits', maxScore: 9_999_990 }],
  },
  {
    id: 'nes-castlevania',
    consoleType: 'nes',
    matches: ['castlevania'],
    candidates: [{ addr: 0x07fc, bytes: 3, encoding: 'bcd-be', maxScore: 999_999 }],
  },
  {
    id: 'nes-mega-man-2',
    consoleType: 'nes',
    matches: ['mega man 2', 'rockman 2'],
    candidates: [{ addr: 0x0071, bytes: 3, encoding: 'bcd-be', maxScore: 999_999 }],
  },
  {
    id: 'nes-mega-man',
    consoleType: 'nes',
    matches: ['mega man', 'rockman'],
    candidates: [{ addr: 0x0072, bytes: 3, encoding: 'bcd-be', maxScore: 999_999 }],
  },
  {
    id: 'nes-duck-hunt',
    consoleType: 'nes',
    matches: ['duck hunt'],
    candidates: [{ addr: 0x00c4, bytes: 3, encoding: 'bcd-le', multiplier: 10, maxScore: 9_999_990 }],
  },
  {
    id: 'nes-excitebike',
    consoleType: 'nes',
    matches: ['excitebike'],
    candidates: [{ addr: 0x0090, bytes: 6, encoding: 'digits', maxScore: 9_999_990 }],
  },
  {
    id: 'nes-gradius',
    consoleType: 'nes',
    matches: ['gradius', 'nemesis'],
    candidates: [{ addr: 0x07e4, bytes: 3, encoding: 'bcd-be', multiplier: 100, maxScore: 9_999_900 }],
  },
  {
    id: 'nes-life-force',
    consoleType: 'nes',
    matches: ['life force', 'salamander'],
    candidates: [{ addr: 0x07e0, bytes: 3, encoding: 'bcd-le', multiplier: 100, maxScore: 9_999_900 }],
  },
  {
    id: 'nes-double-dragon',
    consoleType: 'nes',
    matches: ['double dragon'],
    candidates: [{ addr: 0x004b, bytes: 3, encoding: 'bcd-be', multiplier: 10, maxScore: 9_999_990 }],
  },
  {
    id: 'nes-battle-city',
    consoleType: 'nes',
    matches: ['battle city'],
    candidates: [{ addr: 0x0073, bytes: 3, encoding: 'bcd-be', maxScore: 999_999 }],
  },
  {
    id: 'nes-kung-fu',
    consoleType: 'nes',
    matches: ['kung fu', 'spartan x'],
    candidates: [{ addr: 0x0531, bytes: 3, encoding: 'bcd-be', multiplier: 10, maxScore: 9_999_990 }],
  },
  {
    id: 'nes-adventure-island',
    consoleType: 'nes',
    matches: ['adventure island'],
    candidates: [{ addr: 0x008b, bytes: 3, encoding: 'bcd-be', multiplier: 10, maxScore: 9_999_990 }],
  },
  {
    id: 'nes-arkanoid',
    consoleType: 'nes',
    matches: ['arkanoid'],
    candidates: [{ addr: 0x00c0, bytes: 3, encoding: 'bcd-be', multiplier: 10, maxScore: 9_999_990 }],
  },
  {
    id: 'nes-circus-charlie',
    consoleType: 'nes',
    matches: ['circus charlie'],
    candidates: [{ addr: 0x004a, bytes: 3, encoding: 'bcd-be', multiplier: 10, maxScore: 9_999_990 }],
  },
  {
    id: 'nes-popeye',
    consoleType: 'nes',
    matches: ['popeye'],
    candidates: [{ addr: 0x0041, bytes: 3, encoding: 'bcd-be', maxScore: 999_999 }],
  },
  {
    id: 'nes-punch-out',
    consoleType: 'nes',
    matches: ['punch-out', 'punch out'],
    candidates: [{ addr: 0x03e0, bytes: 6, encoding: 'digits', maxScore: 9_999_990 }],
  },

  // ======================== SNES ========================
  {
    id: 'snes-smw',
    consoleType: 'snes',
    matches: ['super mario world', 'smw'],
    candidates: [{ addr: 0x000f34, bytes: 3, encoding: 'u24-le', multiplier: 10, maxScore: 9_999_990 }],
  },
  {
    id: 'snes-contra-3',
    consoleType: 'snes',
    matches: ['contra iii', 'contra 3', 'super probotector'],
    candidates: [{ addr: 0x001f8a, bytes: 3, encoding: 'bcd-le', multiplier: 10, maxScore: 9_999_990 }],
  },
  {
    id: 'snes-tmnt-iv',
    consoleType: 'snes',
    matches: ['turtles in time', 'tmnt iv', 'teenage mutant ninja turtles iv'],
    candidates: [
      { addr: 0x001a40, bytes: 2, encoding: 'u16-le', multiplier: 10, maxScore: 999_990 },
      { addr: 0x00163e, bytes: 2, encoding: 'u16-le', maxScore: 9999 },
    ],
  },
  {
    id: 'snes-castlevania-iv',
    consoleType: 'snes',
    matches: ['super castlevania iv', 'castlevania iv'],
    candidates: [{ addr: 0x0013d0, bytes: 3, encoding: 'bcd-le', maxScore: 999_999 }],
  },
  {
    id: 'snes-sunset-riders',
    consoleType: 'snes',
    matches: ['sunset riders'],
    candidates: [{ addr: 0x0016d2, bytes: 3, encoding: 'bcd-le', multiplier: 100, maxScore: 9_999_900 }],
  },
  {
    id: 'snes-final-fight',
    consoleType: 'snes',
    matches: ['final fight'],
    candidates: [{ addr: 0x000cb4, bytes: 3, encoding: 'bcd-le', maxScore: 999_999 }],
  },
  {
    id: 'snes-sf2',
    consoleType: 'snes',
    matches: ['street fighter ii', 'street fighter 2'],
    candidates: [{ addr: 0x000534, bytes: 3, encoding: 'bcd-le', maxScore: 999_999 }],
  },
  {
    id: 'snes-dkc',
    consoleType: 'snes',
    matches: ['donkey kong country'],
    candidates: [{ addr: 0x00052d, bytes: 2, encoding: 'u16-le', maxScore: 9999 }],
  },

  // ======================== SEGA MEGA DRIVE ========================
  {
    id: 'sega-sor2',
    consoleType: 'sega',
    matches: ['streets of rage ii', 'streets of rage 2', 'bare knuckle ii'],
    candidates: [
      { addr: 0x00ef2c, bytes: 4, encoding: 'u32-be', maxScore: 9_999_999 },
      { addr: 0x00ef28, bytes: 4, encoding: 'u32-be', maxScore: 9_999_999 },
    ],
  },
  {
    id: 'sega-sor1',
    consoleType: 'sega',
    matches: ['streets of rage', 'bare knuckle'],
    candidates: [{ addr: 0x00fa9c, bytes: 4, encoding: 'bcd-be', maxScore: 9_999_999 }],
  },
  {
    id: 'sega-sonic-1',
    consoleType: 'sega',
    matches: ['sonic the hedgehog'],
    candidates: [
      { addr: 0x00fe26, bytes: 4, encoding: 'u32-be', multiplier: 10, maxScore: 99_999_990 },
      { addr: 0x00fe20, bytes: 2, encoding: 'u16-be', maxScore: 9999 },
    ],
  },
  {
    id: 'sega-sonic-2',
    consoleType: 'sega',
    matches: ['sonic 2', 'sonic the hedgehog 2'],
    candidates: [{ addr: 0x00fe26, bytes: 4, encoding: 'u32-be', multiplier: 10, maxScore: 99_999_990 }],
  },
  {
    id: 'sega-golden-axe',
    consoleType: 'sega',
    matches: ['golden axe'],
    candidates: [{ addr: 0x00fe2c, bytes: 2, encoding: 'bcd-be', maxScore: 999_999 }],
  },
  {
    id: 'sega-shinobi-3',
    consoleType: 'sega',
    matches: ['shinobi iii', 'shinobi 3'],
    candidates: [{ addr: 0x00fe34, bytes: 4, encoding: 'bcd-be', maxScore: 9_999_999 }],
  },
  {
    id: 'sega-gunstar',
    consoleType: 'sega',
    matches: ['gunstar heroes'],
    candidates: [{ addr: 0x00f8c4, bytes: 4, encoding: 'u32-be', maxScore: 9_999_999 }],
  },
  {
    id: 'sega-contra-hc',
    consoleType: 'sega',
    matches: ['contra: hard corps', 'hard corps'],
    candidates: [{ addr: 0x00b024, bytes: 4, encoding: 'u32-be', maxScore: 9_999_999 }],
  },

  // ======================== PS1 ========================
  {
    id: 'ps1-metal-slug-x',
    consoleType: 'ps1',
    matches: ['metal slug x'],
    verifyRising: true,
    candidates: [
      { addr: 0x0ee318, bytes: 4, encoding: 'u32-le', divisibleBy: 10, maxScore: 99_999_900 },
    ],
  },
  {
    id: 'ps1-crash',
    consoleType: 'ps1',
    matches: ['crash bandicoot'],
    candidates: [{ addr: 0x061904, bytes: 4, encoding: 'u32-le', maxScore: 99_999 }],
  },
  {
    id: 'ps1-thps2',
    consoleType: 'ps1',
    matches: ['tony hawk', 'thps2'],
    candidates: [{ addr: 0x0b7cf8, bytes: 4, encoding: 'u32-le', maxScore: 99_999_999 }],
  },
  {
    id: 'ps1-tekken-3',
    consoleType: 'ps1',
    matches: ['tekken 3'],
    candidates: [{ addr: 0x0a95bc, bytes: 4, encoding: 'u32-le', maxScore: 99_999_999 }],
  },
  {
    id: 'ps1-sotn',
    consoleType: 'ps1',
    matches: ['symphony of the night', 'sotn'],
    candidates: [{ addr: 0x097bec, bytes: 4, encoding: 'u32-le', maxScore: 99_999_999 }],
  },
  {
    id: 'ps1-pacman-world',
    consoleType: 'ps1',
    matches: ['pac-man world'],
    candidates: [{ addr: 0x14d434, bytes: 4, encoding: 'u32-le', maxScore: 99_999_999 }],
  },
  {
    id: 'ps1-strikers-1945',
    consoleType: 'ps1',
    matches: ['strikers 1945'],
    candidates: [{ addr: 0x0c0010, bytes: 4, encoding: 'u32-le', divisibleBy: 100, maxScore: 99_999_900 }],
  },

  // ======================== GBA ========================
  {
    id: 'gba-metal-slug-adv',
    consoleType: 'gba',
    matches: ['metal slug advance'],
    candidates: [{ addr: 0x004120, bytes: 4, encoding: 'u32-le', divisibleBy: 10, maxScore: 99_999_999 }],
  },
  {
    id: 'gba-sonic-adv',
    consoleType: 'gba',
    matches: ['sonic advance'],
    candidates: [{ addr: 0x005a40, bytes: 4, encoding: 'u32-le', multiplier: 10, maxScore: 99_999_990 }],
  },
  {
    id: 'gba-aria-of-sorrow',
    consoleType: 'gba',
    matches: ['aria of sorrow'],
    candidates: [{ addr: 0x0132e8, bytes: 4, encoding: 'u32-le', maxScore: 99_999_999 }],
  },
  ...EXTENDED_SCORE_RULES,
];

interface DbTrackEntry {
  last: number;
  ups: number;
  idleSeen: number;
  consecUps: number;
  lastDelta: number;
  jitterStreak: number;
  dead: boolean;
  timerDead?: boolean;
  locked: boolean;
}

const sharedScoreFinder = new ScoreFinder();
let lastFinderGameKey = '';
const verifiedDbTracker = new Map<string, DbTrackEntry>();

export function resetScoreFinder(romHash = ''): void {
  lastFinderGameKey = romHash;
  sharedScoreFinder.reset(romHash);
  verifiedDbTracker.clear();
}

function updateScoreDebugOverlay(debugObj: Record<string, any>): void {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;
  let enabled = false;
  try {
    enabled =
      window.location.search.includes('scoredebug=1') ||
      localStorage.getItem('mrtcade.scoreDebug') === '1';
  } catch {}
  const id = 'mrt-score-debug-ov';
  let el = document.getElementById(id);
  if (!enabled) {
    if (el) el.remove();
    return;
  }
  if (!el) {
    el = document.createElement('div');
    el.id = id;
    el.style.cssText =
      'position:fixed;bottom:12px;left:12px;z-index:9999;padding:8px 10px;border-radius:8px;background:rgba(12,11,10,0.92);border:1px solid rgba(255,255,255,0.18);color:#e8e2d5;font:11px/1.4 monospace;pointer-events:none;white-space:pre;max-width:360px;';
    document.body.appendChild(el);
  }
  const topStr = Array.isArray(debugObj.finderTop3) && debugObj.finderTop3.length
    ? debugObj.finderTop3.map((c: ScoreFinderCandidate) => `0x${c.addr.toString(16)}[${c.enc || 'u32-le'}]=${c.score}(${c.ups})`).join(', ')
    : 'none';
  el.textContent =
    `SCORE DEBUG (${debugObj.consoleType || '-'})\n` +
    `src: ${debugObj.activeSource || 'none'}  rule: ${debugObj.matchedRule || 'none'}  score: ${debugObj.score ?? '-'}\n` +
    `heap: ${debugObj.heapCalibState || 'n/a'}  ptr: 0x${Number(debugObj.heapRamPtr || 0).toString(16)}\n` +
    `addr: ${debugObj.activeAddress !== null && debugObj.activeAddress !== undefined ? '0x' + Number(debugObj.activeAddress).toString(16) + ' [' + (debugObj.activeEncoding || 'db') + ']' : 'none'}\n` +
    `bytes: ${(debugObj.sampleBytes || []).join(' ')}\n` +
    `finder: ${topStr}`;
}

export interface LiveScoreReadOptions {
  hasGameplayStarted?: boolean;
  hasRecentInput?: boolean;
}

/**
 * Exact SLPS_009.50 (MET.EXE) in-stage check verified from pepasjc/metal-slug-ps1/hooks/mslug_ex.c:
 *   0x0100BA: MS1_STG_ACTIVE (0xFF when in stage, 0x00 during title/menu/loading)
 *   0x0100B6: MS1_CUR_MISSION (0..5)
 *   0x0100BF: MS1_GAME_MODE (0=Arcade, 1=CombatSchool, 2=AnotherStory)
 *   0x0106A0: MS1_LIVES_P1 (0..9)
 *   0x0106A8: MS1_P1_STATUS (1=active)
 * Returns:
 *   true  -> confirmed live in-stage gameplay
 *   false -> confirmed NOT in stage (or RAM not calibrated yet)
 *   null  -> non-SLPS_009.50 region layout (fall back to gameplay-input gating)
 */
function isMetalSlug1Ps1InStage(core: EmulatorCore, lowName: string, con: string): boolean | null {
  if (con !== 'ps1') return null;
  if (!lowName.includes('metal slug') || lowName.includes('metal slug x') || lowName.includes('slug x')) {
    return null;
  }
  const rb = core.readRamByte;
  if (typeof rb !== 'function') return false;
  const stgActive = rb.call(core, 0x0100ba);
  if (stgActive === null || stgActive === undefined) return false;
  const curMission = rb.call(core, 0x0100b6);
  const gameMode = rb.call(core, 0x0100bf);
  const p1Status = rb.call(core, 0x0106a8);
  const lives = rb.call(core, 0x0106a0);
  if (
    stgActive === 0xff &&
    p1Status === 1 &&
    curMission !== null && curMission !== undefined && curMission <= 5 &&
    gameMode !== null && gameMode !== undefined && gameMode <= 2
  ) {
    return true;
  }
  if (
    stgActive === 0x00 &&
    (curMission === null || curMission === undefined || curMission <= 5) &&
    (gameMode === null || gameMode === undefined || gameMode <= 2) &&
    (lives === null || lives === undefined || lives <= 9)
  ) {
    return false;
  }
  return null;
}

export function readScoreFromDb(
  core: EmulatorCore | null,
  romName: string,
  consoleType: string,
  romHash = '',
  opts?: LiveScoreReadOptions
): number | null {
  if (!core || typeof core.readRamByte !== 'function') return null;
  const low = String(romName || '').toLowerCase();
  const con = String(consoleType || '').toLowerCase();
  const gameKey = romHash || `${con}:${low}`;
  if (gameKey !== lastFinderGameKey) {
    lastFinderGameKey = gameKey;
    sharedScoreFinder.reset(gameKey);
    verifiedDbTracker.clear();
  }
  const rule = SCORE_RULES.find(
    (r) => r.consoleType === con && r.matches.some((m) => low.includes(m))
  );
  const ramInfo = typeof (core as any).getDebugRamInfo === 'function' ? (core as any).getDebugRamInfo() : null;

  const isMetalSlugX = con === 'ps1' && low.includes('metal slug x');
  const ms1InStage = isMetalSlug1Ps1InStage(core, low, con);
  const hasStarted = opts?.hasGameplayStarted ?? true;
  const hasRecent = opts?.hasRecentInput ?? true;
  const allowScoring = ms1InStage === false ? false : con === 'ps1' ? hasStarted : true;
  const activeGameplay = allowScoring && hasRecent;

  let score: number | null = null;
  let activeAddress: number | null = null;
  let activeEncoding: string | null = null;
  let activeSource: 'pinned' | 'ra-formula' | 'db' | 'finder' | 'none' = 'none';
  let sampleBytes: string[] = [];
  let dbVerifiedRising = false;
  let dbHasLockedAddress = false;
  const needsVerification = Boolean(rule && (con === 'ps1' || rule.verifyRising));

  // Priority 1: User-pinned manual score address (from Live RAM Watch "Pin as Score")
  const pinned = getPinnedScoreAddress(gameKey);
  if (pinned) {
    const pv = readTypedFromCore(core, pinned.addr, pinned.type);
    if (pv !== null && (pv > 0 || allowScoring)) {
      const bytes: string[] = [];
      for (let i = 0; i < 4; i++) {
        const b = core.readRamByte(pinned.addr + i);
        bytes.push(b === null ? '--' : b.toString(16).padStart(2, '0'));
      }
      const debugObj = {
        consoleType: con,
        romName,
        activeSource: 'pinned',
        matchedRule: 'user-pinned',
        activeAddress: pinned.addr,
        activeEncoding: pinned.type,
        score: pv,
        allowScoring,
        activeGameplay,
        ms1InStage,
        heapCalibState: ramInfo?.heapCalibState ?? (ramInfo?.direct ? 'direct' : 'n/a'),
        heapRamPtr: ramInfo?.heapRamPtr ?? 0,
        heapCalibMatchRatio: ramInfo?.heapCalibMatchRatio ?? 0,
        ramInfo,
        finderTop3: [],
        sampleBytes: bytes,
        updatedAt: Date.now(),
      };
      try {
        (window as any).__mrtScoreDebug = debugObj;
        updateScoreDebugOverlay(debugObj);
      } catch {}
      return pv;
    }
  }

  // Priority 2: Verified RetroAchievements `VAL:` leaderboard formula (hash-matched to exact ROM)
  const raFormula = getActiveRaScoreFormula(gameKey);
  if (raFormula && allowScoring) {
    const rv = evalRaValueFormula(core, raFormula);
    if (rv !== null && rv >= 0 && rv <= 99_999_999) {
      const debugObj = {
        consoleType: con,
        romName,
        activeSource: 'ra-formula',
        matchedRule: `ra:${raFormula.slice(0, 28)}`,
        activeAddress: null,
        activeEncoding: 'ra-val',
        score: rv,
        allowScoring,
        activeGameplay,
        ms1InStage,
        heapCalibState: ramInfo?.heapCalibState ?? (ramInfo?.direct ? 'direct' : 'n/a'),
        heapRamPtr: ramInfo?.heapRamPtr ?? 0,
        heapCalibMatchRatio: ramInfo?.heapCalibMatchRatio ?? 0,
        ramInfo,
        finderTop3: [],
        sampleBytes: [],
        updatedAt: Date.now(),
      };
      try {
        (window as any).__mrtScoreDebug = debugObj;
        updateScoreDebugOverlay(debugObj);
      } catch {}
      return rv;
    }
  }

  if (con === 'ps1' && !allowScoring) {
    // Neutralize loading-screen / BIOS / CD-ROM progress counters while preserving real score at 0
    if (typeof (core as any).getLiveRamView === 'function') {
      const u8: Uint8Array | null = (core as any).getLiveRamView();
      if (u8 && u8.byteLength >= 4096) {
        sharedScoreFinder.feedSample(u8, 10, {
          allowScoring: false,
          activeGameplay: false,
          requireMultipleOf100: false,
          disableBcd: isMetalSlugX,
        });
      }
    }
    const debugObj = {
      consoleType: con,
      romName,
      matchedRule: rule?.id || null,
      activeAddress: null,
      activeEncoding: null,
      score: null,
      allowScoring,
      activeGameplay,
      ms1InStage,
      heapCalibState: ramInfo?.heapCalibState ?? (ramInfo?.direct ? 'direct' : 'n/a'),
      heapRamPtr: ramInfo?.heapRamPtr ?? 0,
      heapCalibMatchRatio: ramInfo?.heapCalibMatchRatio ?? 0,
      ramInfo,
      finderTop3: [],
      sampleBytes: [],
      updatedAt: Date.now(),
    };
    try {
      (window as any).__mrtScoreDebug = debugObj;
      updateScoreDebugOverlay(debugObj);
    } catch {}
    return null;
  }

  if (rule) {
    const guardedOk = rule.guard ? Boolean(rule.guard(core)) : true;
    if (guardedOk) {
      if (needsVerification) {
        const isExtendedUnverified = rule.verifyRising && rule.id !== 'ps1-metal-slug-x';
        // Validate PS1 and unverified/extended DB candidates against ticking counters and garbage pointers
        for (const spec of rule.candidates) {
          const trackKey = `${rule.id}:${spec.addr}`;
          let trk = verifiedDbTracker.get(trackKey);
          const { raw, valid: s } = evalSpecDetailed(core, spec);
          if (s === null) {
            if (!trk) {
              verifiedDbTracker.set(trackKey, {
                last: 0,
                ups: 0,
                idleSeen: 0,
                consecUps: 0,
                lastDelta: 0,
                jitterStreak: 0,
                dead: false,
                locked: false,
              });
            } else if (raw === 0) {
              // Genuine reset to 0 (Continue / Mission Restart)
              trk.last = 0;
              trk.consecUps = 0;
              trk.jitterStreak = 0;
              if (!trk.timerDead) {
                trk.dead = false;
                trk.ups = 0;
                trk.idleSeen = 0;
              }
              if (trk.locked) {
                dbHasLockedAddress = true;
              }
            } else if (trk.locked) {
              // Temporarily unreadable RAM or transient invalid spike — preserve lock & state
              dbHasLockedAddress = true;
            }
            continue;
          }
          if (!trk) {
            // Never permanently kill on first boot observation (> 50k title garbage resets to 0 on Mission 1!)
            trk = {
              last: s,
              ups: 0,
              idleSeen: 0,
              consecUps: 0,
              lastDelta: 0,
              jitterStreak: 0,
              dead: false,
              timerDead: false,
              locked: false,
            };
            verifiedDbTracker.set(trackKey, trk);
          } else if (trk.locked) {
            if (s === trk.last) {
              trk.consecUps = 0;
              trk.jitterStreak = 0;
              trk.idleSeen++;
              score = s;
              activeAddress = spec.addr;
              dbVerifiedRising = true;
              dbHasLockedAddress = true;
              break;
            }
            if (s > trk.last) {
              const delta = s - trk.last;
              if (delta <= 500_000) {
                trk.last = s;
                trk.ups++;
                score = s;
                activeAddress = spec.addr;
                dbVerifiedRising = true;
                dbHasLockedAddress = true;
                break;
              }
              trk.dead = true;
              trk.locked = false;
            } else if (rule.id === 'ps1-metal-slug-x' && s <= 20_000 && s % 10 === 0) {
              // Player continued / started a new run and scored before the 1s poll observed 0
              trk.last = s;
              trk.ups = 1;
              trk.consecUps = 1;
              trk.jitterStreak = 0;
              score = s;
              activeAddress = spec.addr;
              dbVerifiedRising = true;
              dbHasLockedAddress = true;
              break;
            } else {
              // Real P1 score only drops to 0 on Continue/New Game (handled via raw === 0 above)
              trk.dead = true;
              trk.locked = false;
            }
          } else if (!trk.dead) {
            if (s === trk.last) {
              trk.consecUps = 0;
              trk.jitterStreak = 0;
              if (trk.ups > 0) trk.idleSeen++;
            } else if (s < trk.last) {
              if (s === 0) {
                trk.last = 0;
                trk.consecUps = 0;
                trk.jitterStreak = 0;
              } else {
                trk.dead = true; // non-zero decrease -> not score
              }
            } else {
              const delta = s - trk.last;
              if (trk.ups === 0 && (delta > 30_000 || (delta & 0x3ff) === 0 || !activeGameplay)) {
                // Ignore boot-time spikes, DMA/sector masks (e.g. 0xFF00 / 51200), or idle menu writes
                // without permanently killing the address so it recovers cleanly when Mission 1 resets to 0.
                trk.last = s;
                trk.consecUps = 0;
                trk.jitterStreak = 0;
                continue;
              }
              if (!activeGameplay) {
                continue;
              }
              if (delta > 100_000 || (delta & 0x3ff) === 0) {
                trk.dead = true;
              } else {
                const isClean100 = delta % 100 === 0;
                const bothClean100 = isClean100 && trk.lastDelta > 0 && trk.lastDelta % 100 === 0;
                trk.ups++;
                trk.consecUps++;
                if (bothClean100) {
                  trk.jitterStreak = 0;
                } else if (
                  trk.lastDelta > 0 &&
                  Math.abs(delta - trk.lastDelta) <= Math.max(20, Math.floor(trk.lastDelta * 0.15))
                ) {
                  trk.jitterStreak++;
                } else {
                  trk.jitterStreak = 1;
                }
                trk.lastDelta = delta;
                const consecLimit = isClean100 ? 20 : 12;
                if ((trk.consecUps >= consecLimit && trk.idleSeen === 0) || trk.jitterStreak >= 4) {
                  trk.dead = true;
                  trk.timerDead = true;
                } else {
                  trk.last = s;
                }
              }
            }
          }
          if (!trk.dead) {
            const isPrimaryMsx = rule.id === 'ps1-metal-slug-x' && spec.addr === 0x0ee318;
            const accepted = isExtendedUnverified
              ? trk.ups >= 2 && trk.idleSeen >= 1
              : isPrimaryMsx
                ? trk.ups >= 1
                : trk.ups >= 2 && trk.idleSeen >= 1;
            if (accepted) {
              trk.locked = true;
              score = s;
              activeAddress = spec.addr;
              dbVerifiedRising = true;
              dbHasLockedAddress = true;
              break;
            }
            if (
              allowScoring &&
              activeGameplay &&
              !isExtendedUnverified &&
              isPrimaryMsx &&
              score === null &&
              s <= 30_000 &&
              s % 10 === 0 &&
              (s & 0x3ff) !== 0
            ) {
              score = s;
              activeAddress = spec.addr;
            }
          }
        }
      } else if (rule.pick === 'max') {
        for (const spec of rule.candidates) {
          const s = evalSpec(core, spec);
          if (s !== null && (score === null || s > score)) {
            score = s;
            activeAddress = spec.addr;
          }
        }
      } else {
        for (const spec of rule.candidates) {
          const s = evalSpec(core, spec);
          if (s !== null) {
            score = s;
            activeAddress = spec.addr;
            break;
          }
        }
      }
    }
    const probeAddr = activeAddress ?? rule.candidates[0]?.addr;
    const probeLen = rule.candidates[0]?.bytes ?? 4;
    if (probeAddr !== undefined) {
      for (let i = 0; i < Math.min(8, probeLen); i++) {
        const b = core.readRamByte(probeAddr + i);
        sampleBytes.push(b === null ? '--' : b.toString(16).padStart(2, '0'));
      }
    }
  }

  if (score !== null && activeSource === 'none') {
    activeSource = 'db';
  }

  // Step 3: Region-independent ScoreFinder (runs whenever no score yet, OR in parallel until a PS1/unverified DB address is proven rising!)
  // Do NOT fall back to ScoreFinder for Nintendo NES Tetris (it has an exact verified rule gated by gameplay mode $00C0 === 4).
  let finderTop3: ScoreFinderCandidate[] = [];
  const skipFinder = rule?.id === 'nes-tetris';
  const shouldRunFinder =
    !skipFinder &&
    !dbHasLockedAddress &&
    (score === null || (needsVerification && !dbVerifiedRising && rule?.id !== 'ps1-metal-slug-x')) &&
    typeof (core as any).getLiveRamView === 'function';
  if (shouldRunFinder) {
    const u8: Uint8Array | null = (core as any).getLiveRamView();
    if (u8 && u8.byteLength >= 4096) {
      const finderOpts = {
        allowScoring,
        activeGameplay,
        requireMultipleOf100: false,
        disableBcd: isMetalSlugX,
      };
      const persistedHit = sharedScoreFinder.checkPersisted(u8, finderOpts);
      if (persistedHit) {
        score = persistedHit.score;
        activeAddress = persistedHit.addr;
        activeEncoding = persistedHit.enc || 'u32-le';
        activeSource = 'finder';
      } else {
        sharedScoreFinder.feedSample(u8, 24, finderOpts);
        const best = sharedScoreFinder.getBest(u8, finderOpts);
        if (best) {
          score = best.score;
          activeAddress = best.addr;
          activeEncoding = best.enc || 'u32-le';
          activeSource = 'finder';
        }
      }
      finderTop3 = sharedScoreFinder.getTopCandidates(3, finderOpts);
      if (activeAddress !== null && sampleBytes.length === 0) {
        for (let i = 0; i < 4; i++) {
          const b = core.readRamByte(activeAddress + i);
          sampleBytes.push(b === null ? '--' : b.toString(16).padStart(2, '0'));
        }
      }
    }
  }

  const debugObj = {
    consoleType: con,
    romName,
    activeSource,
    matchedRule: rule?.id || null,
    activeAddress,
    activeEncoding,
    score,
    allowScoring,
    activeGameplay,
    ms1InStage,
    heapCalibState: ramInfo?.heapCalibState ?? (ramInfo?.direct ? 'direct' : 'n/a'),
    heapRamPtr: ramInfo?.heapRamPtr ?? 0,
    heapCalibMatchRatio: ramInfo?.heapCalibMatchRatio ?? 0,
    ramInfo,
    finderTop3,
    sampleBytes,
    updatedAt: Date.now(),
  };

  try {
    (window as any).__mrtScoreDebug = debugObj;
    updateScoreDebugOverlay(debugObj);
  } catch {}

  return score;
}

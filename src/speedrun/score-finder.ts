/**
 * Region-independent multi-encoding live score finder using zero-object typed arrays.
 * Tracks 4 banks across emulator RAM:
 *   1. u32-le (4-byte aligned, addr % 4 === 0) — full RAM
 *   2. u32-le (2-byte aligned, addr % 4 === 2) — game work RAM (catches 68000-ported structs like Metal Slug 1 PS1)
 *   3. bcd32-le (2-byte stride)                — game work RAM (32-bit little-endian BCD)
 *   4. bcd32-be (2-byte stride)                — low work RAM  (32-bit big-endian BCD)
 *
 * Uses two-level death flags so BIOS/CD-load garbage cleanly resurrects once reset to 0,
 * while nonstop/jittering timers stay permanently dead. Clean arcade +100 soldier kills
 * survive consecutive kills without being misclassified as timers.
 */

const PERSIST_KEY = 'mrtcade.scoreAddr.v6';
const LEGACY_PERSIST_KEYS = ['mrtcade.scoreAddr.v1', 'mrtcade.scoreAddr.v2', 'mrtcade.scoreAddr.v3', 'mrtcade.scoreAddr.v4', 'mrtcade.scoreAddr.v5'];

export function purgeLegacyScoreAddrStorage(): void {
  if (typeof localStorage === 'undefined') return;
  try {
    for (const k of LEGACY_PERSIST_KEYS) {
      if (localStorage.getItem(k) !== null) localStorage.removeItem(k);
    }
  } catch {}
}

export type FinderEncoding = 'u32-le' | 'bcd32-le' | 'bcd32-be';

export interface ScoreFinderFeedOptions {
  allowScoring?: boolean;         // false during BIOS/loading/title/menu -> NEVER count ups or emit score
  activeGameplay?: boolean;       // true when player pressed gameplay buttons recently
  requireMultipleOf100?: boolean; // true only when game strictly awards multiples of 100
  disableBcd?: boolean;           // true for verified binary u32-le titles (e.g. Metal Slug X)
}

export interface ScoreFinderCandidate {
  addr: number;
  score: number;
  ups: number;
  enc?: FinderEncoding;
}

interface PersistedScoreEntry {
  addr: number;
  enc: FinderEncoding;
}

interface RankedCandidate extends ScoreFinderCandidate {
  enc: FinderEncoding;
  idle: number;
  zeroOrigin: boolean;
  clean100: boolean;
}

const FLAG_ALIVE = 1;
const FLAG_SOFT_DEAD = 2;  // non-zero drop / invalid jump / bad value -> can resurrect when reset to 0
const FLAG_TIMER_DEAD = 4; // nonstop/jittering timer -> permanently dead
const FLAG_ZERO_ORIGIN = 8; // observed at 0 before rising (init or post-reset)

const INVALID_SCORE = 0xffffffff;

function toBytes(input: Uint8Array | Uint32Array): Uint8Array {
  if (input instanceof Uint8Array) return input;
  return new Uint8Array(input.buffer, input.byteOffset, input.byteLength);
}

/** O(1) bitwise check that all 8 nibbles in a 32-bit word are decimal digits 0..9 */
function isValidBcdWord(w: number): boolean {
  const lo = w & 0x0f0f0f0f;
  const hi = (w >>> 4) & 0x0f0f0f0f;
  return (((lo + 0x06060606) & 0x10101010) | ((hi + 0x06060606) & 0x10101010)) === 0;
}

/** True when a 32-bit word has exactly 1 bit set (e.g. entity/tank bitflags 0x0100 -> 0x0800 -> BCD 80,000) */
function isSingleBitWord(w: number): boolean {
  const u = w >>> 0;
  return u !== 0 && (u & (u - 1)) === 0;
}

function decodeBcd32LeWord(w: number): number {
  const b0 = w & 0xff;
  const b1 = (w >>> 8) & 0xff;
  const b2 = (w >>> 16) & 0xff;
  const b3 = (w >>> 24) & 0xff;
  return (
    ((b3 >>> 4) * 10 + (b3 & 0xf)) * 1_000_000 +
    ((b2 >>> 4) * 10 + (b2 & 0xf)) * 10_000 +
    ((b1 >>> 4) * 10 + (b1 & 0xf)) * 100 +
    ((b0 >>> 4) * 10 + (b0 & 0xf))
  );
}

function decodeBcd32BeWord(w: number): number {
  const b0 = (w >>> 24) & 0xff;
  const b1 = (w >>> 16) & 0xff;
  const b2 = (w >>> 8) & 0xff;
  const b3 = w & 0xff;
  return (
    ((b0 >>> 4) * 10 + (b0 & 0xf)) * 1_000_000 +
    ((b1 >>> 4) * 10 + (b1 & 0xf)) * 10_000 +
    ((b2 >>> 4) * 10 + (b2 & 0xf)) * 100 +
    ((b3 >>> 4) * 10 + (b3 & 0xf))
  );
}

function readEncodedAt(bytes: Uint8Array, addr: number, enc: FinderEncoding): number {
  if (addr < 0 || addr + 4 > bytes.byteLength) return INVALID_SCORE;
  const w = (bytes[addr] | (bytes[addr + 1] << 8) | (bytes[addr + 2] << 16) | (bytes[addr + 3] << 24)) >>> 0;
  if (enc === 'u32-le') {
    return w;
  }
  if (enc === 'bcd32-le') {
    if ((w & 0x0f) !== 0 || !isValidBcdWord(w)) return INVALID_SCORE;
    return decodeBcd32LeWord(w);
  }
  // bcd32-be: least-significant digit is in byte[addr+3] low nibble
  if ((bytes[addr + 3] & 0x0f) !== 0) return INVALID_SCORE;
  const be = ((bytes[addr] << 24) | (bytes[addr + 1] << 16) | (bytes[addr + 2] << 8) | bytes[addr + 3]) >>> 0;
  if (!isValidBcdWord(be)) return INVALID_SCORE;
  return decodeBcd32BeWord(be);
}

class TrackBank {
  public readonly enc: FinderEncoding;
  public readonly startOff: number;
  public readonly stride: number;
  public readonly maxSpan: number;

  private count = 0;
  private activeBaseOff = 0;
  private last = new Uint32Array(0);
  private flags = new Uint8Array(0);
  private ups = new Uint16Array(0);
  private firstDelta = new Uint32Array(0);
  private lastDelta = new Uint32Array(0);
  private consecSameDelta = new Uint8Array(0);
  private consecUps = new Uint8Array(0);
  private jitterStreak = new Uint8Array(0);
  private idleSeen = new Uint8Array(0);
  private distinctMask = new Uint8Array(0);
  private totalTicks = 0;
  private cursor = 0;
  private initialized = false;

  constructor(enc: FinderEncoding, startOff: number, stride: number, maxSpan: number) {
    this.enc = enc;
    this.startOff = startOff;
    this.stride = stride;
    this.maxSpan = maxSpan;
  }

  public reset(): void {
    this.count = 0;
    this.activeBaseOff = this.startOff;
    this.last = new Uint32Array(0);
    this.flags = new Uint8Array(0);
    this.ups = new Uint16Array(0);
    this.firstDelta = new Uint32Array(0);
    this.lastDelta = new Uint32Array(0);
    this.consecSameDelta = new Uint8Array(0);
    this.consecUps = new Uint8Array(0);
    this.jitterStreak = new Uint8Array(0);
    this.idleSeen = new Uint8Array(0);
    this.distinctMask = new Uint8Array(0);
    this.totalTicks = 0;
    this.cursor = 0;
    this.initialized = false;
  }

  private computeBaseOff(byteLen: number): number {
    if (byteLen >= 0x100000) {
      return Math.max(this.startOff, 0x010000 + (this.startOff & 3));
    }
    return this.startOff;
  }

  private computeCount(byteLen: number, baseOff: number): number {
    const limit = Math.min(byteLen, this.maxSpan);
    if (limit < baseOff + 4) return 0;
    return Math.floor((limit - baseOff - 4) / this.stride) + 1;
  }

  private decodeSlot(bytes: Uint8Array, slot: number): number {
    const addr = this.activeBaseOff + slot * this.stride;
    if (this.enc === 'u32-le') {
      return (bytes[addr] | (bytes[addr + 1] << 8) | (bytes[addr + 2] << 16) | (bytes[addr + 3] << 24)) >>> 0;
    }
    const b0 = bytes[addr];
    const b1 = bytes[addr + 1];
    const b2 = bytes[addr + 2];
    const b3 = bytes[addr + 3];
    if (this.enc === 'bcd32-le') {
      if ((b0 & 0x0f) !== 0) return INVALID_SCORE;
      const w = (b0 | (b1 << 8) | (b2 << 16) | (b3 << 24)) >>> 0;
      if (!isValidBcdWord(w)) return INVALID_SCORE;
      return decodeBcd32LeWord(w);
    }
    if ((b3 & 0x0f) !== 0) return INVALID_SCORE;
    const be = ((b0 << 24) | (b1 << 16) | (b2 << 8) | b3) >>> 0;
    if (!isValidBcdWord(be)) return INVALID_SCORE;
    return decodeBcd32BeWord(be);
  }

  public feedSample(bytes: Uint8Array, sliceBudgetMs: number, opts?: ScoreFinderFeedOptions): void {
    const baseOff = this.computeBaseOff(bytes.byteLength);
    const n = this.computeCount(bytes.byteLength, baseOff);
    if (n <= 0) return;

    const allowScoring = opts?.allowScoring ?? true;
    const activeGameplay = opts?.activeGameplay ?? true;
    const requireMult100 = Boolean(opts?.requireMultipleOf100);

    const encKind = this.enc === 'u32-le' ? 0 : this.enc === 'bcd32-le' ? 1 : 2;
    const u32 =
      this.stride === 4 && (baseOff & 3) === 0 && (bytes.byteOffset & 3) === 0
        ? new Uint32Array(bytes.buffer, bytes.byteOffset + baseOff, (bytes.byteLength - baseOff) >>> 2)
        : null;
    const u16 =
      u32 === null && (baseOff & 1) === 0 && (bytes.byteOffset & 1) === 0
        ? new Uint16Array(bytes.buffer, bytes.byteOffset + baseOff, (bytes.byteLength - baseOff) >>> 1)
        : null;
    const stride = this.stride;
    const isStride4 = stride === 4;

    if (!this.initialized || this.count !== n || this.activeBaseOff !== baseOff) {
      this.activeBaseOff = baseOff;
      this.count = n;
      this.last = new Uint32Array(n);
      this.flags = new Uint8Array(n);
      this.ups = new Uint16Array(n);
      this.firstDelta = new Uint32Array(n);
      this.lastDelta = new Uint32Array(n);
      this.consecSameDelta = new Uint8Array(n);
      this.consecUps = new Uint8Array(n);
      this.jitterStreak = new Uint8Array(n);
      this.idleSeen = new Uint8Array(n);
      this.distinctMask = new Uint8Array(n);
      this.totalTicks = allowScoring ? 1 : 0;
      const last = this.last;
      const flags = this.flags;
      for (let i = 0; i < n; i++) {
        let w: number;
        if (u32 !== null) {
          w = u32[i] >>> 0;
        } else if (u16 !== null) {
          const h = isStride4 ? i << 1 : i;
          w = (u16[h] | (u16[h + 1] << 16)) >>> 0;
        } else {
          const a = baseOff + i * stride;
          w = (bytes[a] | (bytes[a + 1] << 8) | (bytes[a + 2] << 16) | (bytes[a + 3] << 24)) >>> 0;
        }
        let v = w;
        if (encKind === 1) {
          if (w !== 0) {
            if ((w & 0x0f) !== 0 || !isValidBcdWord(w)) v = INVALID_SCORE;
            else v = decodeBcd32LeWord(w);
          }
        } else if (encKind === 2) {
          if (w !== 0) {
            if (((w >>> 24) & 0x0f) !== 0) v = INVALID_SCORE;
            else {
              const b0 = w & 0xff;
              const b1 = (w >>> 8) & 0xff;
              const b2 = (w >>> 16) & 0xff;
              const b3 = (w >>> 24) & 0xff;
              const be = ((b0 << 24) | (b1 << 16) | (b2 << 8) | b3) >>> 0;
              v = isValidBcdWord(be) ? decodeBcd32BeWord(be) : INVALID_SCORE;
            }
          }
        }
        if (v === INVALID_SCORE) {
          last[i] = INVALID_SCORE;
          flags[i] = FLAG_SOFT_DEAD;
        } else {
          last[i] = v;
          if (v === 0) flags[i] = FLAG_ALIVE | FLAG_ZERO_ORIGIN;
          else if (!allowScoring || v > 50_000 || (requireMult100 && v % 100 !== 0)) flags[i] = FLAG_SOFT_DEAD;
          else flags[i] = FLAG_ALIVE;
        }
      }
      this.cursor = 0;
      this.initialized = true;
      return;
    }

    if (!allowScoring) {
      const last = this.last;
      const flags = this.flags;
      const ups = this.ups;
      const firstDelta = this.firstDelta;
      const lastDelta = this.lastDelta;
      const consecSameDelta = this.consecSameDelta;
      const consecUps = this.consecUps;
      const jitterStreak = this.jitterStreak;
      const idleSeen = this.idleSeen;
      const distinctMask = this.distinctMask;
      for (let i = 0; i < n; i++) {
        if ((flags[i] & FLAG_TIMER_DEAD) !== 0) continue;
        let w: number;
        if (u32 !== null) {
          w = u32[i] >>> 0;
        } else if (u16 !== null) {
          const h = isStride4 ? i << 1 : i;
          w = (u16[h] | (u16[h + 1] << 16)) >>> 0;
        } else {
          const a = baseOff + i * stride;
          w = (bytes[a] | (bytes[a + 1] << 8) | (bytes[a + 2] << 16) | (bytes[a + 3] << 24)) >>> 0;
        }
        let v = w;
        if (encKind === 1 && w !== 0) {
          if ((w & 0x0f) !== 0 || !isValidBcdWord(w)) v = INVALID_SCORE;
          else v = decodeBcd32LeWord(w);
        } else if (encKind === 2 && w !== 0) {
          if (((w >>> 24) & 0x0f) !== 0) v = INVALID_SCORE;
          else {
            const b0 = w & 0xff;
            const b1 = (w >>> 8) & 0xff;
            const b2 = (w >>> 16) & 0xff;
            const b3 = (w >>> 24) & 0xff;
            const be = ((b0 << 24) | (b1 << 16) | (b2 << 8) | b3) >>> 0;
            v = isValidBcdWord(be) ? decodeBcd32BeWord(be) : INVALID_SCORE;
          }
        }
        last[i] = v;
        ups[i] = 0;
        firstDelta[i] = 0;
        lastDelta[i] = 0;
        consecSameDelta[i] = 0;
        consecUps[i] = 0;
        jitterStreak[i] = 0;
        idleSeen[i] = 0;
        distinctMask[i] = 0;
        if (v === 0) flags[i] = FLAG_ALIVE | FLAG_ZERO_ORIGIN;
        else flags[i] = FLAG_SOFT_DEAD;
      }
      return;
    }

    this.totalTicks++;
    const nowFn = typeof performance !== 'undefined' ? () => performance.now() : () => Date.now();
    const startMs = nowFn();
    const last = this.last;
    const flags = this.flags;
    const ups = this.ups;
    const firstDelta = this.firstDelta;
    const lastDelta = this.lastDelta;
    const consecSameDelta = this.consecSameDelta;
    const consecUps = this.consecUps;
    const jitterStreak = this.jitterStreak;
    const idleSeen = this.idleSeen;
    const distinctMask = this.distinctMask;

    let processed = 0;
    let i = this.cursor;
    while (processed < n) {
      const fl = flags[i];
      if ((fl & FLAG_TIMER_DEAD) === 0) {
        let w: number;
        if (u32 !== null) {
          w = u32[i] >>> 0;
        } else if (u16 !== null) {
          const h = isStride4 ? i << 1 : i;
          w = (u16[h] | (u16[h + 1] << 16)) >>> 0;
        } else {
          const a = baseOff + i * stride;
          w = (bytes[a] | (bytes[a + 1] << 8) | (bytes[a + 2] << 16) | (bytes[a + 3] << 24)) >>> 0;
        }

        if ((fl & FLAG_SOFT_DEAD) !== 0) {
          // Fast-path: skip non-zero soft-dead slots with zero BCD/decode overhead!
          if (w === 0) {
            last[i] = 0;
            flags[i] = FLAG_ALIVE | FLAG_ZERO_ORIGIN;
            ups[i] = 0;
            firstDelta[i] = 0;
            lastDelta[i] = 0;
            consecSameDelta[i] = 0;
            consecUps[i] = 0;
            jitterStreak[i] = 0;
            idleSeen[i] = 0;
            distinctMask[i] = 0;
          }
        } else {
          let v = w;
          if (encKind === 1 && w !== 0) {
            if ((w & 0x0f) !== 0 || !isValidBcdWord(w)) v = INVALID_SCORE;
            else v = decodeBcd32LeWord(w);
          } else if (encKind === 2 && w !== 0) {
            if (((w >>> 24) & 0x0f) !== 0) v = INVALID_SCORE;
            else {
              const b0 = w & 0xff;
              const b1 = (w >>> 8) & 0xff;
              const b2 = (w >>> 16) & 0xff;
              const b3 = (w >>> 24) & 0xff;
              const be = ((b0 << 24) | (b1 << 16) | (b2 << 8) | b3) >>> 0;
              v = isValidBcdWord(be) ? decodeBcd32BeWord(be) : INVALID_SCORE;
            }
          }

          if (v === INVALID_SCORE) {
            flags[i] = FLAG_SOFT_DEAD;
          } else {
            const prev = last[i] >>> 0;
            if (v === prev) {
              // Idle tick breaks nonstop timer streaks (proves it pauses between scoring events)
              consecUps[i] = 0;
              consecSameDelta[i] = 0;
              jitterStreak[i] = 0;
              if (ups[i] > 0 && idleSeen[i] < 255) idleSeen[i]++;
            } else if (v === 0) {
              // Reset to 0 (new game / mission start / continue)
              last[i] = 0;
              flags[i] = FLAG_ALIVE | FLAG_ZERO_ORIGIN;
              ups[i] = 0;
              firstDelta[i] = 0;
              lastDelta[i] = 0;
              consecSameDelta[i] = 0;
              consecUps[i] = 0;
              jitterStreak[i] = 0;
              idleSeen[i] = 0;
              distinctMask[i] = 0;
            } else if (v > prev) {
              if (!activeGameplay) {
                // Increased while player hasn't pressed gameplay controls -> background timer / CD load / attract demo
                flags[i] = FLAG_TIMER_DEAD;
              } else {
                const d = (v - prev) >>> 0;
                // Reject single-bit power-of-2 bitflag shifts in BCD banks:
                //   e.g. bcd32-be 00 01 00 00 -> 00 08 00 00 (10k -> 20k -> 40k -> 80k)
                //   or   bcd32-le 00 01 00 00 -> 00 08 00 00 (100 -> 200 -> 400 -> 800)
                if (
                  (encKind === 1 || encKind === 2) &&
                  isSingleBitWord(w) &&
                  ((v >= 10_000 && (prev === 0 || v === prev * 2 || v === prev * 4)) ||
                    (prev >= 200 && (v === prev * 2 || v === prev * 4)))
                ) {
                  flags[i] = FLAG_SOFT_DEAD;
                } else {
                const isSectorMult = (d & 0x3ff) === 0; // rejects 1024, 2048, 5120, 10240, 20480, 51200...
                const badFirstJump = ups[i] === 0 && d > 50_000;
                const badMult100 = requireMult100 && (v % 100 !== 0 || d < 100 || d % 100 !== 0 || d > 50_000);
                if (
                  !isSectorMult &&
                  !badFirstJump &&
                  !badMult100 &&
                  d >= 10 &&
                  d <= 100_000 &&
                  d % 10 === 0 &&
                  v <= 99_999_990
                ) {
                  ups[i] = Math.min(65535, ups[i] + 1);
                  consecUps[i] = Math.min(255, consecUps[i] + 1);
                  if (firstDelta[i] === 0) {
                    firstDelta[i] = d;
                    distinctMask[i] = 1;
                  } else if (d !== firstDelta[i]) {
                    distinctMask[i] = 2;
                  }
                  const ld = lastDelta[i];
                  const isClean100 = d % 100 === 0;
                  const bothClean100 = isClean100 && ld > 0 && ld % 100 === 0;
                  const sameDelta = ld === d;
                  const idle = idleSeen[i];
                  if (sameDelta) {
                    consecSameDelta[i] = Math.min(255, consecSameDelta[i] + 1);
                  } else {
                    consecSameDelta[i] = 1;
                  }
                  if (bothClean100 || idle > 0) {
                    jitterStreak[i] = 0;
                  } else if (
                    ld > 0 &&
                    (!sameDelta || !isClean100) &&
                    Math.abs(d - ld) <= Math.max(20, Math.floor(ld * 0.15))
                  ) {
                    jitterStreak[i] = Math.min(255, jitterStreak[i] + 1);
                  } else {
                    jitterStreak[i] = 1;
                  }
                  lastDelta[i] = d;
                  const consecLimit = isClean100 ? 20 : 12;
                  if (
                    (idle === 0 && jitterStreak[i] >= 4) ||
                    (idle === 0 && consecSameDelta[i] >= 5 && !isClean100 && distinctMask[i] < 2) ||
                    (consecSameDelta[i] >= 8 && idle === 0) ||
                    (consecUps[i] >= consecLimit && idle === 0)
                  ) {
                    flags[i] = FLAG_TIMER_DEAD;
                  } else {
                    last[i] = v;
                  }
                } else {
                  flags[i] = FLAG_SOFT_DEAD;
                }
                }
              }
            } else {
              // Non-zero decrease (BIOS/CD scratch or demo value) -> soft-dead, can resurrect on reset to 0
              flags[i] = FLAG_SOFT_DEAD;
            }
          }
        }
      }

      i++;
      if (i >= n) i = 0;
      processed++;

      if (sliceBudgetMs > 0 && (processed & 0x3fff) === 0) {
        if (nowFn() - startMs >= sliceBudgetMs) break;
      }
    }
    this.cursor = i;
  }

  public collectCandidates(out: RankedCandidate[], opts?: ScoreFinderFeedOptions): void {
    if (!this.initialized || this.count === 0) return;
    const flags = this.flags;
    const ups = this.ups;
    const distinctMask = this.distinctMask;
    const idleSeen = this.idleSeen;
    const consecUps = this.consecUps;
    const last = this.last;
    const requireMult100 = Boolean(opts?.requireMultipleOf100);
    const baseOff = this.activeBaseOff;
    const isPs1Scan = baseOff >= 0x010000;

    for (let i = 0; i < this.count; i++) {
      const fl = flags[i];
      if ((fl & (FLAG_SOFT_DEAD | FLAG_TIMER_DEAD)) !== 0) continue;
      const addr = baseOff + i * this.stride;
      if (isPs1Scan && addr < 0x010000) continue;
      const u = ups[i];
      const idle = idleSeen[i];
      const zeroOrigin = (fl & FLAG_ZERO_ORIGIN) !== 0;
      if (idle < 2) continue;
      if (!(u >= 4 || (u >= 3 && zeroOrigin))) continue;
      const val = last[i] >>> 0;
      if (val === 0 || val === INVALID_SCORE || val > 2_000_000) continue;
      if (requireMult100 && val % 100 !== 0) continue;
      if (this.totalTicks >= 8 && idle === 0 && consecUps[i] >= 8) continue;
      const varied = distinctMask[i] >= 2;
      const pausedArcade = idle >= 2 && (val % 100 === 0) && u >= 4;
      if (!varied && !pausedArcade) continue;

      out.push({
        addr,
        score: val,
        ups: u,
        enc: this.enc,
        idle,
        zeroOrigin,
        clean100: val % 100 === 0,
      });
    }
  }
}

export class ScoreFinder {
  private readonly banks: TrackBank[] = [
    new TrackBank('u32-le', 0, 4, 0x200000),   // 4-byte aligned binary (full 2 MB PS1 RAM)
    new TrackBank('u32-le', 2, 4, 0x180000),   // 2-byte aligned binary (68000-ported structs, e.g. Metal Slug 1)
    new TrackBank('bcd32-le', 0, 2, 0x100000), // 32-bit LE BCD (1 MB work RAM)
    new TrackBank('bcd32-be', 0, 2, 0x040000), // 32-bit BE BCD (low 256 KB work RAM, covers SLPS-00950 0x01xxxx)
  ];

  private romHash = '';
  private persisted: PersistedScoreEntry | null = null;
  private persistedLastVal = 0;
  private persistedConsecUps = 0;
  private persistedLastDelta = 0;
  private persistedJitterStreak = 0;
  private persistedIdleSeen = 0;
  private persistedIdleIncreaseCount = 0;
  private sessionLock: { addr: number; enc: FinderEncoding; lastVal: number } | null = null;

  public reset(romHash = ''): void {
    purgeLegacyScoreAddrStorage();
    for (const b of this.banks) b.reset();
    this.romHash = romHash;
    this.persisted = romHash ? ScoreFinder.loadPersistedEntry(romHash) : null;
    this.persistedLastVal = 0;
    this.persistedConsecUps = 0;
    this.persistedLastDelta = 0;
    this.persistedJitterStreak = 0;
    this.persistedIdleSeen = 0;
    this.persistedIdleIncreaseCount = 0;
    this.sessionLock = null;
  }

  public getRomHash(): string {
    return this.romHash;
  }

  /** Decodes a 4-byte little-endian BCD-32 word (e.g. 0x00125000 -> 125000). Returns null if non-BCD. */
  public static decodeBcd32Le(word: number): number | null {
    const u = word >>> 0;
    if (!isValidBcdWord(u)) return null;
    return decodeBcd32LeWord(u);
  }

  /** Decodes an ASCII decimal digit sequence (e.g. "012500" -> 12500). Returns null if non-digit. */
  public static decodeAsciiDigits(bytes: Uint8Array, offset: number, length: number): number | null {
    if (offset < 0 || offset + length > bytes.byteLength || length <= 0) return null;
    let val = 0;
    for (let i = 0; i < length; i++) {
      const b = bytes[offset + i];
      if (b === 0x20 || b === 0x00) continue; // leading space / nul
      if (b < 0x30 || b > 0x39) return null;
      val = val * 10 + (b - 0x30);
    }
    return val;
  }

  public getPersistedAddr(): number | null {
    return this.persisted?.addr ?? null;
  }

  public getPersistedEntry(): PersistedScoreEntry | null {
    return this.persisted ? { ...this.persisted } : null;
  }

  public static loadPersistedEntry(romHash: string): PersistedScoreEntry | null {
    if (!romHash || typeof localStorage === 'undefined') return null;
    try {
      const raw = localStorage.getItem(PERSIST_KEY);
      if (!raw) return null;
      const map = JSON.parse(raw);
      const v = map?.[romHash];
      if (v && typeof v === 'object' && typeof v.addr === 'number' && v.addr >= 0 && v.addr % 2 === 0) {
        const enc: FinderEncoding =
          v.enc === 'bcd32-le' || v.enc === 'bcd32-be' ? v.enc : 'u32-le';
        return { addr: v.addr, enc };
      }
      return null;
    } catch {
      return null;
    }
  }

  public static loadPersistedAddr(romHash: string): number | null {
    return ScoreFinder.loadPersistedEntry(romHash)?.addr ?? null;
  }

  public static savePersistedAddr(romHash: string, addr: number, enc: FinderEncoding = 'u32-le'): void {
    if (!romHash || typeof localStorage === 'undefined') return;
    try {
      const raw = localStorage.getItem(PERSIST_KEY);
      const map = raw ? JSON.parse(raw) : {};
      if (map && typeof map === 'object') {
        map[romHash] = { addr, enc };
        localStorage.setItem(PERSIST_KEY, JSON.stringify(map));
      }
    } catch {}
  }

  public static dropPersistedAddr(romHash: string): void {
    if (!romHash || typeof localStorage === 'undefined') return;
    try {
      const raw = localStorage.getItem(PERSIST_KEY);
      if (!raw) return;
      const map = JSON.parse(raw);
      if (map && typeof map === 'object' && romHash in map) {
        delete map[romHash];
        localStorage.setItem(PERSIST_KEY, JSON.stringify(map));
      }
    } catch {}
  }

  /**
   * Tests a previously learned {addr, enc} on subsequent launches.
   * Drops it if it stops behaving monotonically or acts like a timer.
   */
  public checkPersisted(
    view: Uint8Array | Uint32Array,
    opts?: ScoreFinderFeedOptions
  ): ScoreFinderCandidate | null {
    if (!this.persisted) return null;
    if (opts?.allowScoring === false) return null;
    if (opts?.disableBcd && this.persisted.enc !== 'u32-le') {
      this.persisted = null;
      ScoreFinder.dropPersistedAddr(this.romHash);
      return null;
    }
    const bytes = toBytes(view);
    const { addr, enc } = this.persisted;
    const v = readEncodedAt(bytes, addr, enc);
    if (v === INVALID_SCORE || v > 99_999_990 || (v > 0 && v % 10 !== 0)) {
      this.persisted = null;
      ScoreFinder.dropPersistedAddr(this.romHash);
      return null;
    }
    if (opts?.requireMultipleOf100 && v > 0 && v % 100 !== 0) {
      this.persisted = null;
      ScoreFinder.dropPersistedAddr(this.romHash);
      return null;
    }
    if (v < this.persistedLastVal && v !== 0) {
      this.persisted = null;
      ScoreFinder.dropPersistedAddr(this.romHash);
      return null;
    }
    if (v === 0) {
      this.persistedLastVal = 0;
      this.persistedConsecUps = 0;
      this.persistedJitterStreak = 0;
      this.persistedLastDelta = 0;
      this.persistedIdleIncreaseCount = 0;
      return null;
    }
    if (v === this.persistedLastVal) {
      this.persistedConsecUps = 0;
      this.persistedJitterStreak = 0;
      this.persistedIdleIncreaseCount = 0;
      this.persistedIdleSeen++;
      return { addr, enc, score: v, ups: 999 };
    }
    const delta = (v - this.persistedLastVal) >>> 0;
    if (delta > 500_000) {
      this.persisted = null;
      ScoreFinder.dropPersistedAddr(this.romHash);
      return null;
    }
    if (opts?.activeGameplay === false) {
      this.persistedIdleIncreaseCount++;
      if (this.persistedIdleIncreaseCount >= 8) {
        this.persisted = null;
        ScoreFinder.dropPersistedAddr(this.romHash);
        return null;
      }
    } else {
      this.persistedIdleIncreaseCount = 0;
    }
    this.persistedConsecUps++;
    const isClean100 = delta % 100 === 0;
    const bothClean100 = isClean100 && this.persistedLastDelta > 0 && this.persistedLastDelta % 100 === 0;
    if (bothClean100 || this.persistedIdleSeen > 0) {
      this.persistedJitterStreak = 0;
    } else if (
      this.persistedLastDelta > 0 &&
      Math.abs(delta - this.persistedLastDelta) <= Math.max(20, Math.floor(this.persistedLastDelta * 0.15))
    ) {
      this.persistedJitterStreak++;
    } else {
      this.persistedJitterStreak = 1;
    }
    this.persistedLastDelta = delta;
    const consecLimit = isClean100 ? 20 : 12;
    if ((this.persistedIdleSeen === 0 && this.persistedJitterStreak >= 4) || (this.persistedConsecUps >= consecLimit && this.persistedIdleSeen === 0)) {
      this.persisted = null;
      ScoreFinder.dropPersistedAddr(this.romHash);
      return null;
    }
    this.persistedLastVal = v;
    return { addr, enc, score: v, ups: 999 };
  }

  /**
   * Feeds one RAM snapshot (Uint8Array or Uint32Array) across all 4 encoding banks.
   */
  public feedSample(
    view: Uint8Array | Uint32Array,
    sliceBudgetMs = 25,
    opts?: ScoreFinderFeedOptions
  ): void {
    const bytes = toBytes(view);
    if (bytes.byteLength < 4) return;
    const activeBanks = opts?.disableBcd
      ? this.banks.filter((b) => b.enc === 'u32-le')
      : this.banks;
    const perBank = sliceBudgetMs > 0 ? Math.max(4, sliceBudgetMs / activeBanks.length) : 0;
    for (const bank of activeBanks) {
      bank.feedSample(bytes, perBank, opts);
    }
  }

  /**
   * Returns top `limit` candidates across all banks ranked by:
   *   1. zeroOrigin (started at 0 before climbing)
   *   2. idle >= 2 (paused repeatedly between scoring events)
   *   3. clean arcade % 100 === 0
   *   4. game work RAM (addr < 0x100000) over high heap/texture RAM
   *   5. higher ups
   *   6. prefer u32-le over accidental BCD match, then larger score, then lower addr
   */
  public getTopCandidates(limit = 3, opts?: ScoreFinderFeedOptions): ScoreFinderCandidate[] {
    const all: RankedCandidate[] = [];
    for (const bank of this.banks) {
      if (opts?.disableBcd && bank.enc !== 'u32-le') continue;
      bank.collectCandidates(all, opts);
    }
    if (all.length === 0) return [];
    all.sort((a, b) => {
      if (a.zeroOrigin !== b.zeroOrigin) return a.zeroOrigin ? -1 : 1;
      if ((a.idle >= 2) !== (b.idle >= 2)) return a.idle >= 2 ? -1 : 1;
      if (a.clean100 !== b.clean100) return a.clean100 ? -1 : 1;
      const aWork = a.addr < 0x100000 ? 1 : 0;
      const bWork = b.addr < 0x100000 ? 1 : 0;
      if (aWork !== bWork) return bWork - aWork;
      if (a.ups !== b.ups) return b.ups - a.ups;
      const aBin = a.enc === 'u32-le' ? 1 : 0;
      const bBin = b.enc === 'u32-le' ? 1 : 0;
      if (aBin !== bBin) return bBin - aBin;
      // Same address viewed as both bcd32-le and bcd32-be: reject the 100x trailing-zero byte shift
      if (a.addr === b.addr && a.enc !== b.enc) return a.score - b.score;
      // Distinct addresses: prefer non-inflated BCD score when both are BCD aliases shifted by 2 bytes
      if (aBin === 0 && bBin === 0 && Math.abs(a.addr - b.addr) <= 2) return a.score - b.score;
      if (a.score !== b.score) return b.score - a.score;
      return a.addr - b.addr;
    });
    return all.slice(0, limit).map(({ addr, score, ups, enc }) => ({ addr, score, ups, enc }));
  }

  public getBest(
    view?: Uint8Array | Uint32Array,
    opts?: ScoreFinderFeedOptions
  ): ScoreFinderCandidate | null {
    if (opts?.allowScoring === false) return null;
    if (view) {
      const persisted = this.checkPersisted(view, opts);
      if (persisted) return persisted;
      if (this.sessionLock) {
        const bytes = toBytes(view);
        const lv = readEncodedAt(bytes, this.sessionLock.addr, this.sessionLock.enc);
        const multOk = !opts?.requireMultipleOf100 || lv % 100 === 0;
        if (lv === 0) {
          this.sessionLock.lastVal = 0;
          return null;
        }
        if (
          lv !== INVALID_SCORE &&
          lv <= 99_999_990 &&
          multOk &&
          lv >= this.sessionLock.lastVal &&
          lv - this.sessionLock.lastVal <= 500_000
        ) {
          this.sessionLock.lastVal = lv;
          return { addr: this.sessionLock.addr, enc: this.sessionLock.enc, score: lv, ups: 100 };
        }
        this.sessionLock = null;
      }
    }
    const top = this.getTopCandidates(1, opts);
    if (!top.length) return null;
    const best = top[0];
    const enc: FinderEncoding = best.enc || 'u32-le';
    if (!this.sessionLock && best.ups >= 3 && best.score <= 2_000_000) {
      this.sessionLock = { addr: best.addr, enc, lastVal: best.score };
    }
    if (
      this.romHash &&
      (!this.persisted || this.persisted.addr !== best.addr || this.persisted.enc !== enc) &&
      best.ups >= 5 &&
      best.score <= 2_000_000
    ) {
      this.persisted = { addr: best.addr, enc };
      this.persistedLastVal = best.score;
      ScoreFinder.savePersistedAddr(this.romHash, best.addr, enc);
    }
    return best;
  }
}

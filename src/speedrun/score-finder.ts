/**
 * Region-independent live score finder using zero-object typed arrays.
 * Scans a 32-bit word view of emulator RAM (~2 MB for PS1) in bounded slices
 * to lock onto monotonically rising score counters while rejecting timers,
 * frame counters, countdowns, and noise — WITHOUT killing real arcade scores
 * when the player gets 3+ consecutive identical kills (e.g. +100 soldiers in Metal Slug X).
 */

const PERSIST_KEY = 'mrtcade.scoreAddr.v1';

export interface ScoreFinderCandidate {
  addr: number;
  score: number;
  ups: number;
}

const FLAG_ALIVE = 1;
const FLAG_DEAD = 2;

export class ScoreFinder {
  private wordCount = 0;
  private last = new Uint32Array(0);
  private flags = new Uint8Array(0);
  private ups = new Uint16Array(0);
  private firstDelta = new Uint32Array(0);
  private lastDelta = new Uint32Array(0);
  private consecSameDelta = new Uint8Array(0);
  private idleSeen = new Uint8Array(0);
  private distinctMask = new Uint8Array(0);
  private cursor = 0;
  private initialized = false;
  private romHash = '';
  private persistedAddr: number | null = null;
  private persistedLastVal = 0;

  public reset(romHash = ''): void {
    this.wordCount = 0;
    this.last = new Uint32Array(0);
    this.flags = new Uint8Array(0);
    this.ups = new Uint16Array(0);
    this.firstDelta = new Uint32Array(0);
    this.lastDelta = new Uint32Array(0);
    this.consecSameDelta = new Uint8Array(0);
    this.idleSeen = new Uint8Array(0);
    this.distinctMask = new Uint8Array(0);
    this.cursor = 0;
    this.initialized = false;
    this.romHash = romHash;
    this.persistedAddr = romHash ? ScoreFinder.loadPersistedAddr(romHash) : null;
    this.persistedLastVal = 0;
  }

  public getRomHash(): string {
    return this.romHash;
  }

  /** Decodes a 4-byte little-endian BCD-32 word (e.g. 0x00125000 -> 125000). Returns null if non-BCD. */
  public static decodeBcd32Le(word: number): number | null {
    let val = 0;
    for (let shift = 28; shift >= 0; shift -= 4) {
      const nib = (word >>> shift) & 0x0f;
      if (nib > 9) return null;
      val = val * 10 + nib;
    }
    return val;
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
    return this.persistedAddr;
  }

  public static loadPersistedAddr(romHash: string): number | null {
    if (!romHash || typeof localStorage === 'undefined') return null;
    try {
      const raw = localStorage.getItem(PERSIST_KEY);
      if (!raw) return null;
      const map = JSON.parse(raw);
      const v = map?.[romHash];
      return typeof v === 'number' && v >= 0 && v % 4 === 0 ? v : null;
    } catch {
      return null;
    }
  }

  public static savePersistedAddr(romHash: string, addr: number): void {
    if (!romHash || typeof localStorage === 'undefined') return;
    try {
      const raw = localStorage.getItem(PERSIST_KEY);
      const map = raw ? JSON.parse(raw) : {};
      if (map && typeof map === 'object') {
        map[romHash] = addr;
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
   * Tests a previously learned address on subsequent launches.
   * Drops it if it stops behaving monotonically (decreases to a non-zero value
   * or exceeds plausible score bounds).
   */
  public checkPersisted(view: Uint32Array): ScoreFinderCandidate | null {
    if (this.persistedAddr === null) return null;
    const idx = this.persistedAddr >>> 2;
    if (idx < 0 || idx >= view.length) {
      this.persistedAddr = null;
      return null;
    }
    const v = view[idx] >>> 0;
    if (v > 99_999_990 || (v > 0 && v % 10 !== 0)) {
      this.persistedAddr = null;
      ScoreFinder.dropPersistedAddr(this.romHash);
      return null;
    }
    if (v < this.persistedLastVal && v !== 0) {
      this.persistedAddr = null;
      ScoreFinder.dropPersistedAddr(this.romHash);
      return null;
    }
    this.persistedLastVal = v;
    return v > 0 ? { addr: this.persistedAddr, score: v, ups: 999 } : null;
  }

  /**
   * Feeds one RAM snapshot (Uint32Array view of RAM) and updates candidate tracking.
   * Processes in slices bounded by `sliceBudgetMs` (default 25 ms, 0 = full pass).
   */
  public feedSample(view: Uint32Array, sliceBudgetMs = 25): void {
    const n = view.length;
    if (n === 0) return;

    if (!this.initialized || this.wordCount !== n) {
      this.wordCount = n;
      this.last = new Uint32Array(n);
      this.flags = new Uint8Array(n);
      this.ups = new Uint16Array(n);
      this.firstDelta = new Uint32Array(n);
      this.lastDelta = new Uint32Array(n);
      this.consecSameDelta = new Uint8Array(n);
      this.idleSeen = new Uint8Array(n);
      this.distinctMask = new Uint8Array(n);
      this.last.set(view);
      this.flags.fill(FLAG_ALIVE);
      this.cursor = 0;
      this.initialized = true;
      return;
    }

    const nowFn = typeof performance !== 'undefined' ? () => performance.now() : () => Date.now();
    const startMs = nowFn();
    const last = this.last;
    const flags = this.flags;
    const ups = this.ups;
    const firstDelta = this.firstDelta;
    const lastDelta = this.lastDelta;
    const consecSameDelta = this.consecSameDelta;
    const idleSeen = this.idleSeen;
    const distinctMask = this.distinctMask;

    let processed = 0;
    let i = this.cursor;
    while (processed < n) {
      if ((flags[i] & FLAG_DEAD) === 0) {
        const v = view[i] >>> 0;
        const prev = last[i] >>> 0;
        if (v === prev) {
          // Idle tick breaks nonstop timer streaks (proves it pauses between scoring events)
          if (ups[i] > 0) {
            idleSeen[i] = 1;
            consecSameDelta[i] = 0;
          }
        } else if (v === 0) {
          // Reset to 0 (new game / continue)
          last[i] = 0;
          consecSameDelta[i] = 0;
        } else if (v > prev) {
          const d = (v - prev) >>> 0;
          if (d >= 10 && d <= 100_000 && d % 10 === 0 && v <= 99_999_990) {
            const nextUps = Math.min(65535, ups[i] + 1);
            ups[i] = nextUps;
            if (firstDelta[i] === 0) {
              firstDelta[i] = d;
              distinctMask[i] = 1;
            } else if (d !== firstDelta[i]) {
              distinctMask[i] = 2;
            }
            if (lastDelta[i] === d) {
              consecSameDelta[i] = Math.min(255, consecSameDelta[i] + 1);
            } else {
              lastDelta[i] = d;
              consecSameDelta[i] = 1;
            }
            // Reject nonstop constant-delta timers/frame counters (e.g. +60 every tick without pausing)
            if (consecSameDelta[i] >= 5 && distinctMask[i] < 2) {
              flags[i] = FLAG_DEAD;
            } else {
              last[i] = v;
            }
          } else {
            flags[i] = FLAG_DEAD;
          }
        } else {
          // Non-zero decrease -> not a score counter
          flags[i] = FLAG_DEAD;
        }
      }

      i++;
      if (i >= n) i = 0;
      processed++;

      if (sliceBudgetMs > 0 && (processed & 0x3fff) === 0) {
        if (nowFn() - startMs >= sliceBudgetMs) {
          break;
        }
      }
    }
    this.cursor = i;
  }

  /**
   * Returns top `limit` candidates meeting threshold:
   * - ups >= 2 with >= 2 distinct deltas, OR
   * - ups >= 2 with at least 1 idle pause and clean arcade multiples (50/100) so consecutive +100 kills still count!
   * Sorted by highest ups, then larger current value on ties.
   */
  public getTopCandidates(limit = 3): ScoreFinderCandidate[] {
    if (!this.initialized || this.wordCount === 0) return [];
    const top: ScoreFinderCandidate[] = [];
    const flags = this.flags;
    const ups = this.ups;
    const distinctMask = this.distinctMask;
    const idleSeen = this.idleSeen;
    const last = this.last;

    for (let i = 0; i < this.wordCount; i++) {
      if ((flags[i] & FLAG_DEAD) !== 0) continue;
      const u = ups[i];
      if (u < 2) continue;
      const val = last[i] >>> 0;
      if (val === 0 || val > 99_999_990) continue;
      const varied = distinctMask[i] >= 2;
      const pausedArcade = idleSeen[i] > 0 && (val % 100 === 0 || val % 50 === 0);
      if (!varied && !pausedArcade) continue;

      if (top.length < limit) {
        top.push({ addr: i * 4, score: val, ups: u });
        top.sort((a, b) => (b.ups !== a.ups ? b.ups - a.ups : b.score - a.score));
      } else {
        const worst = top[top.length - 1];
        if (u > worst.ups || (u === worst.ups && val > worst.score)) {
          top[top.length - 1] = { addr: i * 4, score: val, ups: u };
          top.sort((a, b) => (b.ups !== a.ups ? b.ups - a.ups : b.score - a.score));
        }
      }
    }
    return top;
  }

  public getBest(view?: Uint32Array): ScoreFinderCandidate | null {
    if (view) {
      const persisted = this.checkPersisted(view);
      if (persisted) return persisted;
    }
    const top = this.getTopCandidates(1);
    if (!top.length) return null;
    const best = top[0];
    if (this.romHash && this.persistedAddr !== best.addr && best.ups >= 3) {
      this.persistedAddr = best.addr;
      this.persistedLastVal = best.score;
      ScoreFinder.savePersistedAddr(this.romHash, best.addr);
    }
    return best;
  }
}

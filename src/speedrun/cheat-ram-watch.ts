import type { EmulatorCore } from '../types';

export type RamValueType = 'u8' | 'u16-le' | 'u32-le' | 'bcd16-le' | 'bcd32-le' | 'bcd32-be';

export interface RamSearchHit {
  addr: number;
  value: number;
  prev: number;
}

export interface CheatWrite {
  addr: number;
  value: number;
  width: 1 | 2;
}

export interface CheatEntry {
  id: string;
  desc: string;
  code: string;
  enabled: boolean;
  writes: CheatWrite[];
}

const CHEATS_STORAGE_KEY = 'mrtcade.cheats.v1';

// =========================================================================
// 1. RetroAchievements `VAL:` Memory Formula Evaluator
// =========================================================================

function decodeBcdBytesLe(bytes: number[]): number | null {
  let out = 0;
  let mul = 1;
  for (let i = 0; i < bytes.length; i++) {
    const b = bytes[i] & 0xff;
    const lo = b & 0x0f;
    const hi = (b >>> 4) & 0x0f;
    if (lo > 9 || hi > 9) return null;
    out += (lo + hi * 10) * mul;
    mul *= 100;
  }
  return out;
}

function readOperandValue(core: EmulatorCore, tokenRaw: string): number | null {
  const rb = core.readRamByte;
  if (typeof rb !== 'function') return null;
  let tok = tokenRaw.trim();
  if (!tok) return null;

  // Constant v123 or h1a
  if (/^v-?\d+$/i.test(tok)) {
    return parseInt(tok.slice(1), 10);
  }
  if (/^h[0-9a-f]+$/i.test(tok)) {
    return parseInt(tok.slice(1), 16);
  }

  let isBcd = false;
  if (tok.startsWith('b0x') || tok.startsWith('B0x')) {
    isBcd = true;
    tok = tok.slice(1);
  }

  const m = tok.match(/^0x([ HhWwXxMmNn]?)([0-9a-fA-F]+)$/);
  if (!m) return null;
  const sizeFlag = m[1].toUpperCase();
  const addr = parseInt(m[2], 16);
  if (!Number.isFinite(addr) || addr < 0) return null;

  if (sizeFlag === 'H') {
    const b0 = rb.call(core, addr);
    if (b0 === null || b0 === undefined) return null;
    const v = b0 & 0xff;
    if (isBcd) return decodeBcdBytesLe([v]);
    return v;
  }
  if (sizeFlag === 'M') {
    const b0 = rb.call(core, addr);
    if (b0 === null || b0 === undefined) return null;
    return b0 & 0x0f;
  }
  if (sizeFlag === 'N') {
    const b0 = rb.call(core, addr);
    if (b0 === null || b0 === undefined) return null;
    return (b0 >>> 4) & 0x0f;
  }
  if (sizeFlag === 'W') {
    const b0 = rb.call(core, addr);
    const b1 = rb.call(core, addr + 1);
    const b2 = rb.call(core, addr + 2);
    if (b0 == null || b1 == null || b2 == null) return null;
    if (isBcd) return decodeBcdBytesLe([b0, b1, b2]);
    return ((b0 & 0xff) | ((b1 & 0xff) << 8) | ((b2 & 0xff) << 16)) >>> 0;
  }
  if (sizeFlag === 'X') {
    const b0 = rb.call(core, addr);
    const b1 = rb.call(core, addr + 1);
    const b2 = rb.call(core, addr + 2);
    const b3 = rb.call(core, addr + 3);
    if (b0 == null || b1 == null || b2 == null || b3 == null) return null;
    if (isBcd) return decodeBcdBytesLe([b0, b1, b2, b3]);
    return (((b0 & 0xff) | ((b1 & 0xff) << 8) | ((b2 & 0xff) << 16) | ((b3 & 0xff) << 24)) >>> 0);
  }
  // Default / ' ' = 16-bit LE
  const b0 = rb.call(core, addr);
  const b1 = rb.call(core, addr + 1);
  if (b0 == null || b1 == null) return null;
  if (isBcd) return decodeBcdBytesLe([b0, b1]);
  return ((b0 & 0xff) | ((b1 & 0xff) << 8)) >>> 0;
}

function evalRaBranch(core: EmulatorCore, branch: string): number | null {
  const rawTerms = branch.split('_');
  let total = 0;
  let evaluatedCount = 0;
  for (const raw of rawTerms) {
    const trimmed = raw.trim();
    if (!trimmed) continue;
    let sign = 1;
    let expr = trimmed;
    const prefixMatch = expr.match(/^([A-Za-z]):(.*)$/);
    if (prefixMatch) {
      const p = prefixMatch[1].toUpperCase();
      expr = prefixMatch[2].trim();
      if (p === 'K') continue; // Remember prefix ignored safely
      if (p === 'B') sign = -1;
      else if (p === 'A' || p === 'M') sign = 1;
      else return null; // Unsupported condition/accumulator flag (avoid bogus sums)
    }

    let mult = 1;
    let div = 1;
    const mulMatch = expr.match(/^(.*?)\*(\d+(?:\.\d+)?)$/);
    if (mulMatch) {
      expr = mulMatch[1].trim();
      mult = Number(mulMatch[2]);
    } else {
      const divMatch = expr.match(/^(.*?)\/(\d+(?:\.\d+)?)$/);
      if (divMatch) {
        expr = divMatch[1].trim();
        div = Number(divMatch[2]);
        if (!Number.isFinite(div) || div === 0) return null;
      }
    }

    // Handle plain unsigned integer constant (e.g. standalone `100` in some VAL formulas)
    let val: number | null;
    if (/^\d+$/.test(expr)) {
      val = parseInt(expr, 10);
    } else {
      val = readOperandValue(core, expr);
    }
    if (val === null || !Number.isFinite(val)) return null;
    const term = Math.floor((val * mult) / div);
    total += sign * term;
    evaluatedCount++;
  }
  if (evaluatedCount === 0) return null;
  if (!Number.isFinite(total) || total < 0 || total > 99_999_999) return null;
  return Math.floor(total);
}

/**
 * Evaluates a RetroAchievements leaderboard `VAL:` memory formula against live emulator RAM.
 * Supports `$`-separated MAX branches, `A:`/`B:`/`M:`/`K:`, `0xH`/`0x `/`0xW`/`0xX`/`0xM`/`0xN`,
 * BCD prefix `b0x...`, constants (`vN`, `hN`), and `*N` / `/N` term scaling.
 */
export function evalRaValueFormula(core: EmulatorCore, formula: string): number | null {
  if (!core || typeof core.readRamByte !== 'function') return null;
  let cleaned = String(formula || '').trim();
  if (!cleaned) return null;
  if (cleaned.startsWith('VAL:')) cleaned = cleaned.slice(4);
  const branches = cleaned.split('$');
  let best: number | null = null;
  for (const br of branches) {
    const val = evalRaBranch(core, br);
    if (val !== null && (best === null || val > best)) {
      best = val;
    }
  }
  return best;
}

// =========================================================================
// 2. Solo Cheat Engine (.cht + GameShark + PAR + raw ADDR=VAL)
// =========================================================================

export function parseCheatCodeLine(code: string): CheatWrite[] {
  const writes: CheatWrite[] = [];
  const raw = String(code || '').trim();
  if (!raw) return writes;
  const parts = raw
    .split(/[+;\r\n]+/)
    .map((s) => s.trim())
    .filter(Boolean);

  for (const part of parts) {
    // PS1 GameShark 16-bit write: 80XXXXXX YYYY
    let m = part.match(/^(80|81)([0-9a-fA-F]{6})\s+([0-9a-fA-F]{1,4})$/);
    if (m) {
      const addr = parseInt(m[2], 16) & 0x1fffff;
      const val = parseInt(m[3], 16) & 0xffff;
      writes.push({ addr, value: val, width: 2 });
      continue;
    }
    // PS1 GameShark 8-bit write: 30XXXXXX 00YY
    m = part.match(/^30([0-9a-fA-F]{6})\s+([0-9a-fA-F]{1,4})$/);
    if (m) {
      const addr = parseInt(m[1], 16) & 0x1fffff;
      const val = parseInt(m[2], 16) & 0xff;
      writes.push({ addr, value: val, width: 1 });
      continue;
    }
    // SNES Pro Action Replay: 7E0053FF or 7EXXXXXX YY (8-bit WRAM write)
    m = part.match(/^7[eEfF]([0-9a-fA-F]{4,6})\s*([0-9a-fA-F]{2})$/);
    if (m) {
      const rawOff = parseInt(m[1], 16) & 0x1ffff;
      const val = parseInt(m[2], 16) & 0xff;
      writes.push({ addr: rawOff, value: val, width: 1 });
      continue;
    }
    // Raw ADDR=VAL or ADDR:VAL (hex address optional 0x, decimal or 0x hex value)
    m = part.match(/^(?:0x)?([0-9a-fA-F]{1,8})\s*[:=]\s*(0x[0-9a-fA-F]+|\d+)$/i);
    if (m) {
      const addr = parseInt(m[1], 16);
      const valStr = m[2];
      const val = valStr.toLowerCase().startsWith('0x') ? parseInt(valStr, 16) : parseInt(valStr, 10);
      if (Number.isFinite(addr) && addr >= 0 && Number.isFinite(val) && val >= 0) {
        if (val > 0xff) writes.push({ addr, value: val & 0xffff, width: 2 });
        else writes.push({ addr, value: val & 0xff, width: 1 });
      }
      continue;
    }
  }
  return writes;
}

export function parseRetroArchCht(text: string): CheatEntry[] {
  const map = new Map<number, Record<string, string>>();
  const lines = String(text || '').split(/\r?\n/);
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#') || trimmed.startsWith('//')) continue;
    const m = trimmed.match(/^cheat(\d+)_([a-z_]+)\s*=\s*(.+)$/i);
    if (!m) continue;
    const idx = parseInt(m[1], 10);
    const key = m[2].toLowerCase();
    let val = m[3].trim();
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
      val = val.slice(1, -1);
    }
    let rec = map.get(idx);
    if (!rec) {
      rec = {};
      map.set(idx, rec);
    }
    rec[key] = val;
  }

  const out: CheatEntry[] = [];
  const indices = Array.from(map.keys()).sort((a, b) => a - b);
  for (const idx of indices) {
    const rec = map.get(idx)!;
    const desc = rec.desc || `Cheat #${idx + 1}`;
    const enabled = String(rec.enable || '').toLowerCase() === 'true';
    let code = rec.code || '';
    let writes = parseCheatCodeLine(code);
    if (writes.length === 0 && rec.address !== undefined && rec.value !== undefined) {
      const addrNum = rec.address.startsWith('0x')
        ? parseInt(rec.address, 16)
        : /^[0-9a-fA-F]+$/.test(rec.address) && /[a-fA-F]/.test(rec.address)
          ? parseInt(rec.address, 16)
          : parseInt(rec.address, 10);
      const valNum = rec.value.startsWith('0x')
        ? parseInt(rec.value, 16)
        : parseInt(rec.value, 10);
      if (Number.isFinite(addrNum) && addrNum >= 0 && Number.isFinite(valNum) && valNum >= 0) {
        const w: 1 | 2 = valNum > 0xff ? 2 : 1;
        writes = [{ addr: addrNum, value: w === 2 ? valNum & 0xffff : valNum & 0xff, width: w }];
        code = `0x${addrNum.toString(16)}=${valNum}`;
      }
    }
    if (writes.length === 0) continue;
    out.push({
      id: `cht-${idx}-${Math.random().toString(36).slice(2, 7)}`,
      desc,
      code,
      enabled,
      writes,
    });
  }
  return out;
}

export class CheatEngine {
  private store: Record<string, CheatEntry[]> = {};

  constructor() {
    this.load();
  }

  private load(): void {
    if (typeof localStorage === 'undefined') return;
    try {
      const raw = localStorage.getItem(CHEATS_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object') this.store = parsed;
      }
    } catch {}
  }

  private save(): void {
    if (typeof localStorage === 'undefined') return;
    try {
      localStorage.setItem(CHEATS_STORAGE_KEY, JSON.stringify(this.store));
    } catch {}
  }

  public getCheats(romHash: string): CheatEntry[] {
    if (!romHash) return [];
    return this.store[romHash] || [];
  }

  public addCheat(romHash: string, desc: string, code: string, enabled = true): CheatEntry | null {
    if (!romHash) return null;
    const writes = parseCheatCodeLine(code);
    if (writes.length === 0) return null;
    const entry: CheatEntry = {
      id: `ch-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      desc: (desc || code).trim().slice(0, 80),
      code: code.trim(),
      enabled,
      writes,
    };
    if (!this.store[romHash]) this.store[romHash] = [];
    this.store[romHash].push(entry);
    this.save();
    return entry;
  }

  public importCht(romHash: string, chtText: string): number {
    if (!romHash) return 0;
    const parsed = parseRetroArchCht(chtText);
    if (parsed.length === 0) return 0;
    if (!this.store[romHash]) this.store[romHash] = [];
    this.store[romHash].push(...parsed);
    this.save();
    return parsed.length;
  }

  public toggleCheat(romHash: string, id: string, enabled: boolean): void {
    const list = this.store[romHash];
    if (!list) return;
    const item = list.find((c) => c.id === id);
    if (item) {
      item.enabled = enabled;
      this.save();
    }
  }

  public removeCheat(romHash: string, id: string): void {
    const list = this.store[romHash];
    if (!list) return;
    this.store[romHash] = list.filter((c) => c.id !== id);
    this.save();
  }

  /**
   * Applies all enabled cheats for `romHash` to live emulator RAM.
   * STRICT SOLO GATE: if `soloAllowed` is false (netplay, ranked, score race, RA hardcore),
   * writes ZERO bytes and returns 0 immediately.
   */
  public applyFrame(core: EmulatorCore | null, romHash: string, soloAllowed: boolean): number {
    if (!soloAllowed || !core || !romHash || typeof core.writeRamByte !== 'function') return 0;
    const list = this.store[romHash];
    if (!list || list.length === 0) return 0;
    let written = 0;
    for (const ch of list) {
      if (!ch.enabled || !Array.isArray(ch.writes)) continue;
      for (const w of ch.writes) {
        if (w.width === 2) {
          if (core.writeRamByte(w.addr, w.value & 0xff)) written++;
          if (core.writeRamByte(w.addr + 1, (w.value >>> 8) & 0xff)) written++;
        } else {
          if (core.writeRamByte(w.addr, w.value & 0xff)) written++;
        }
      }
    }
    return written;
  }
}

// =========================================================================
// 3. Live RAM Searcher (Exact / Increased / Decreased / Unchanged / Changed)
// =========================================================================

export function readRamTyped(ram: Uint8Array, addr: number, type: RamValueType): number | null {
  if (!ram || addr < 0) return null;
  if (type === 'u8') {
    if (addr >= ram.length) return null;
    return ram[addr] & 0xff;
  }
  if (type === 'u16-le') {
    if (addr + 1 >= ram.length) return null;
    return (ram[addr] | (ram[addr + 1] << 8)) >>> 0;
  }
  if (type === 'u32-le') {
    if (addr + 3 >= ram.length) return null;
    return (
      (ram[addr] | (ram[addr + 1] << 8) | (ram[addr + 2] << 16) | (ram[addr + 3] << 24)) >>> 0
    );
  }
  if (type === 'bcd16-le') {
    if (addr + 1 >= ram.length) return null;
    return decodeBcdBytesLe([ram[addr], ram[addr + 1]]);
  }
  if (type === 'bcd32-le') {
    if (addr + 3 >= ram.length) return null;
    return decodeBcdBytesLe([ram[addr], ram[addr + 1], ram[addr + 2], ram[addr + 3]]);
  }
  if (type === 'bcd32-be') {
    if (addr + 3 >= ram.length) return null;
    return decodeBcdBytesLe([ram[addr + 3], ram[addr + 2], ram[addr + 1], ram[addr]]);
  }
  return null;
}

export class RamSearchSession {
  public valueType: RamValueType = 'u32-le';
  private addrs: Uint32Array = new Uint32Array(0);
  private prevVals: Uint32Array = new Uint32Array(0);
  private count = 0;

  private byteWidth(type: RamValueType): number {
    if (type === 'u8') return 1;
    if (type === 'u16-le' || type === 'bcd16-le') return 2;
    return 4;
  }

  private alignStep(type: RamValueType): number {
    if (type === 'u8') return 1;
    return 2; // catch both 2-byte and 4-byte aligned game structs (e.g. PS1 Metal Slug)
  }

  public getMatchCount(): number {
    return this.count;
  }

  public reset(ram: Uint8Array, type?: RamValueType, exactVal?: number): number {
    if (type) this.valueType = type;
    const width = this.byteWidth(this.valueType);
    const step = this.alignStep(this.valueType);
    // Skip PS1 BIOS vector region (0x000000..0x00FFFF) on 2 MB dumps
    const startOff = ram.length >= 0x200000 ? 0x010000 : 0;
    const endOff = Math.max(startOff, ram.length - width + 1);
    const hasExact = typeof exactVal === 'number' && Number.isFinite(exactVal);

    const maxCap = Math.max(0, Math.ceil((endOff - startOff) / step));
    const tmpAddrs = new Uint32Array(Math.min(maxCap, hasExact ? 65536 : maxCap));
    const tmpPrev = new Uint32Array(tmpAddrs.length);
    let n = 0;

    for (let addr = startOff; addr < endOff; addr += step) {
      const v = readRamTyped(ram, addr, this.valueType);
      if (v === null) continue;
      if (hasExact && v !== exactVal) continue;
      if (n >= tmpAddrs.length) break;
      tmpAddrs[n] = addr;
      tmpPrev[n] = v >>> 0;
      n++;
    }

    this.addrs = tmpAddrs.subarray(0, n);
    this.prevVals = tmpPrev.subarray(0, n);
    this.count = n;
    return n;
  }

  public refine(
    ram: Uint8Array,
    op: 'exact' | 'inc' | 'dec' | 'eq' | 'neq',
    exactVal?: number
  ): number {
    if (this.count === 0) return 0;
    const nextAddrs = new Uint32Array(this.count);
    const nextPrev = new Uint32Array(this.count);
    let n = 0;

    for (let i = 0; i < this.count; i++) {
      const addr = this.addrs[i];
      const prev = this.prevVals[i];
      const cur = readRamTyped(ram, addr, this.valueType);
      if (cur === null) continue;
      const curU = cur >>> 0;
      let keep = false;
      if (op === 'exact') keep = typeof exactVal === 'number' && curU === (exactVal >>> 0);
      else if (op === 'inc') keep = curU > prev;
      else if (op === 'dec') keep = curU < prev;
      else if (op === 'eq') keep = curU === prev;
      else if (op === 'neq') keep = curU !== prev;
      if (!keep) continue;
      nextAddrs[n] = addr;
      nextPrev[n] = curU;
      n++;
    }

    this.addrs = nextAddrs.subarray(0, n);
    this.prevVals = nextPrev.subarray(0, n);
    this.count = n;
    return n;
  }

  public getHits(ram: Uint8Array, limit = 150): RamSearchHit[] {
    const out: RamSearchHit[] = [];
    const cap = Math.min(this.count, limit);
    for (let i = 0; i < cap; i++) {
      const addr = this.addrs[i];
      const prev = this.prevVals[i];
      const cur = readRamTyped(ram, addr, this.valueType);
      if (cur === null) continue;
      out.push({ addr, value: cur, prev });
    }
    return out;
  }
}

import type { EmulatorCore } from '../types';
import { readScoreFromDb, type LiveScoreReadOptions } from './score-db';

export interface SpeedrunRamRule {
  /** RAM address (e.g. 0x075F for SMB1 world, 0x0030 for Contra stage) */
  address: number;
  /** Split fires when value transitions from < target (or prev) to >= target, or on any change */
  op: 'gte' | 'eq' | 'changed' | 'inc';
  target?: number;
}

export interface SpeedrunSplitDef {
  name: string;
  rule?: SpeedrunRamRule;
}

export interface SpeedrunSplitterDef {
  id: string;
  title: string;
  /** Case-insensitive substrings matched against ROM filename */
  matchTitles: string[];
  consoleType: string;
  splits: SpeedrunSplitDef[];
}

export interface SpeedrunRecord {
  pbTotalMs: number | null;
  pbSplitsMs: number[];
  bestSegmentsMs: number[];
}

const STORAGE_KEY = 'mrtcade.speedruns.v1';

export const BUILTIN_SPLITTERS: SpeedrunSplitterDef[] = [
  {
    id: 'smb1-nes',
    title: 'Super Mario Bros. (NES)',
    matchTitles: ['super mario bros', 'smb'],
    consoleType: 'nes',
    splits: [
      { name: 'World 1', rule: { address: 0x075f, op: 'gte', target: 1 } },
      { name: 'World 2', rule: { address: 0x075f, op: 'gte', target: 2 } },
      { name: 'World 3', rule: { address: 0x075f, op: 'gte', target: 3 } },
      { name: 'World 4', rule: { address: 0x075f, op: 'gte', target: 4 } },
      { name: 'World 5', rule: { address: 0x075f, op: 'gte', target: 5 } },
      { name: 'World 6', rule: { address: 0x075f, op: 'gte', target: 6 } },
      { name: 'World 7', rule: { address: 0x075f, op: 'gte', target: 7 } },
      { name: 'World 8 (Bowser)' },
    ],
  },
  {
    id: 'contra-nes',
    title: 'Contra (NES)',
    matchTitles: ['contra'],
    consoleType: 'nes',
    splits: [
      { name: 'Stage 1 (Jungle)', rule: { address: 0x0030, op: 'gte', target: 1 } },
      { name: 'Stage 2 (Base 1)', rule: { address: 0x0030, op: 'gte', target: 2 } },
      { name: 'Stage 3 (Waterfall)', rule: { address: 0x0030, op: 'gte', target: 3 } },
      { name: 'Stage 4 (Base 2)', rule: { address: 0x0030, op: 'gte', target: 4 } },
      { name: 'Stage 5 (Snow Field)', rule: { address: 0x0030, op: 'gte', target: 5 } },
      { name: 'Stage 6 (Energy Zone)', rule: { address: 0x0030, op: 'gte', target: 6 } },
      { name: 'Stage 7 (Hangar)', rule: { address: 0x0030, op: 'gte', target: 7 } },
      { name: 'Stage 8 (Alien Lair)' },
    ],
  },
];

export interface SpeedrunSnapshot {
  running: boolean;
  finished: boolean;
  igtMs: number;
  rtaMs: number;
  splitIndex: number;
  totalSplits: number;
  currentSplitName: string;
  lastDeltaMs: number | null;
  lastIsGold: boolean;
  pbTotalMs: number | null;
  splitterTitle: string;
  lastSplitTimeMs: number | null;
}

export function readLiveGameScore(
  core: EmulatorCore | null,
  romName: string,
  consoleType: string,
  romHash = '',
  opts?: LiveScoreReadOptions
): number | null {
  return readScoreFromDb(core, romName, consoleType, romHash, opts);
}

export function formatRunTime(ms: number): string {
  const safe = Math.max(0, Math.floor(ms));
  const h = Math.floor(safe / 3600000);
  const m = Math.floor((safe % 3600000) / 60000);
  const s = Math.floor((safe % 60000) / 1000);
  const cs = Math.floor((safe % 1000) / 10);
  const csStr = String(cs).padStart(2, '0');
  if (h > 0) {
    return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}.${csStr}`;
  }
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}.${csStr}`;
}

export class SpeedrunTimer {
  private gameKey = '';
  private splitter: SpeedrunSplitterDef | null = null;
  private records: Record<string, SpeedrunRecord> = {};
  private frameCount = 0;
  private targetFps = 60;
  private rtaStartMs = 0;
  private rtaAccumMs = 0;
  private running = false;
  private manuallyPaused = false;
  private finished = false;
  private splitIndex = 0;
  private splitTimesMs: number[] = [];
  private externalCategory = '';
  private externalWrLabel = '';
  private prevRam = new Map<number, number>();
  private lastDeltaMs: number | null = null;
  private lastIsGold = false;
  private lastSplitTimeMs: number | null = null;

  constructor() {
    this.loadRecords();
  }

  private loadRecords(): void {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object') this.records = parsed;
      }
    } catch {}
  }

  private saveRecords(): void {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(this.records));
    } catch {}
  }

  public attachGame(romHash: string, romName: string, consoleType: string, fps = 60): void {
    this.gameKey = (romHash || romName || 'unknown').toUpperCase();
    this.targetFps = Math.max(10, Math.min(120, fps || 60));
    const low = String(romName || '').toLowerCase();
    this.splitter =
      BUILTIN_SPLITTERS.find(
        (sp) =>
          sp.consoleType === consoleType &&
          sp.matchTitles.some((m) => low.includes(m))
      ) || {
        id: 'manual',
        title: romName.replace(/\.[^.]+$/, '') || 'Run',
        matchTitles: [],
        consoleType,
        splits: [{ name: 'Split 1' }, { name: 'Split 2' }, { name: 'Finish' }],
      };
    this.reset();
  }

  public start(): void {
    if (this.running) return;
    this.manuallyPaused = false;
    this.running = true;
    this.finished = false;
    this.rtaStartMs = performance.now();
  }

  public pause(): void {
    if (!this.running) return;
    this.rtaAccumMs += performance.now() - this.rtaStartMs;
    this.running = false;
  }

  public toggleStartPause(): boolean {
    if (this.running) {
      this.manuallyPaused = true;
      this.pause();
      return false;
    }
    this.manuallyPaused = false;
    this.start();
    return true;
  }

  public setExternalSplits(splits: string[], category = '', wrLabel = ''): void {
    if (!this.splitter) return;
    if (splits.length > 0 && this.splitter.id === 'manual') {
      this.splitter = {
        ...this.splitter,
        splits: splits.map((name) => ({ name })),
      };
    }
    this.externalCategory = category;
    this.externalWrLabel = wrLabel;
  }

  public getSplitsDisplay(): { category: string; wrLabel: string; items: Array<{ name: string; timeMs: number | null; active: boolean }> } {
    const splits = this.splitter?.splits || [];
    return {
      category: this.externalCategory,
      wrLabel: this.externalWrLabel,
      items: splits.map((sp, i) => ({
        name: sp.name,
        timeMs: typeof this.splitTimesMs[i] === 'number' ? this.splitTimesMs[i] : null,
        active: !this.finished && i === this.splitIndex,
      })),
    };
  }

  public reset(): void {
    this.frameCount = 0;
    this.rtaStartMs = performance.now();
    this.rtaAccumMs = 0;
    this.running = false;
    this.manuallyPaused = false;
    this.finished = false;
    this.splitIndex = 0;
    this.splitTimesMs = [];
    this.prevRam.clear();
    this.lastDeltaMs = null;
    this.lastIsGold = false;
    this.lastSplitTimeMs = null;
  }

  private lastFrameTickMs = 0;

  public getIgtMs(): number {
    const frameIgt = (this.frameCount * 1000) / Math.max(1, this.targetFps);
    // When running under Libretro soloNativeLoop or Flash (where onFrame isn't stepped manually),
    // keep IGT smoothly synchronized with RTA so the timer never stalls at 00:00.00!
    if (this.running && (this.frameCount === 0 || performance.now() - this.lastFrameTickMs > 250)) {
      return Math.max(frameIgt, this.getRtaMs());
    }
    return frameIgt;
  }

  public getRtaMs(): number {
    return this.running ? this.rtaAccumMs + (performance.now() - this.rtaStartMs) : this.rtaAccumMs;
  }

  public triggerSplit(): void {
    if (this.finished) return;
    if (!this.running) {
      this.start();
      return;
    }
    const nowIgt = this.getIgtMs();
    const rec = this.records[this.gameKey] || { pbTotalMs: null, pbSplitsMs: [], bestSegmentsMs: [] };
    const prevSplitMs = this.splitTimesMs.length > 0 ? this.splitTimesMs[this.splitTimesMs.length - 1] : 0;
    const segMs = nowIgt - prevSplitMs;

    const pbSplit = rec.pbSplitsMs[this.splitIndex];
    this.lastDeltaMs = typeof pbSplit === 'number' ? nowIgt - pbSplit : null;
    const bestSeg = rec.bestSegmentsMs[this.splitIndex];
    this.lastIsGold = typeof bestSeg !== 'number' || segMs < bestSeg;
    if (this.lastIsGold) rec.bestSegmentsMs[this.splitIndex] = Math.round(segMs);

    this.splitTimesMs.push(Math.round(nowIgt));
    this.lastSplitTimeMs = Math.round(nowIgt);
    this.splitIndex++;

    const totalSplits = this.splitter?.splits.length || 1;
    if (this.splitIndex >= totalSplits) {
      this.finished = true;
      this.pause();
      if (rec.pbTotalMs === null || nowIgt < rec.pbTotalMs) {
        rec.pbTotalMs = Math.round(nowIgt);
        rec.pbSplitsMs = [...this.splitTimesMs];
      }
    }
    this.records[this.gameKey] = rec;
    this.saveRecords();
  }

  public onFrame(core: EmulatorCore | null, paused: boolean): void {
    if (paused || this.finished || this.manuallyPaused) return;
    if (!this.running) {
      // Auto-start timer on first unpaused game frame
      this.start();
    }
    this.frameCount++;
    this.lastFrameTickMs = performance.now();
    this.checkRamSplits(core);
  }

  public checkRamSplits(core: EmulatorCore | null): void {
    if (this.finished || !this.running) return;
    if (!core || typeof core.readRamByte !== 'function' || !this.splitter) return;
    const curSplit = this.splitter.splits[this.splitIndex];
    const rule = curSplit?.rule;
    if (!rule) return;

    const val = core.readRamByte(rule.address);
    if (val === null || val === undefined) return;
    const prev = this.prevRam.get(rule.address);
    this.prevRam.set(rule.address, val);
    if (prev === undefined) return;

    let fired = false;
    if (rule.op === 'gte' && typeof rule.target === 'number') {
      fired = prev < rule.target && val >= rule.target;
    } else if (rule.op === 'eq' && typeof rule.target === 'number') {
      fired = prev !== rule.target && val === rule.target;
    } else if (rule.op === 'changed') {
      fired = prev !== val;
    } else if (rule.op === 'inc') {
      fired = val > prev;
    }
    if (fired) {
      this.triggerSplit();
    }
  }

  public getSnapshot(): SpeedrunSnapshot {
    const splits = this.splitter?.splits || [];
    const cur = splits[Math.min(this.splitIndex, Math.max(0, splits.length - 1))];
    const rec = this.records[this.gameKey];
    return {
      running: this.running,
      finished: this.finished,
      igtMs: this.getIgtMs(),
      rtaMs: this.getRtaMs(),
      splitIndex: this.splitIndex,
      totalSplits: splits.length,
      currentSplitName: this.finished ? 'Finish' : (cur?.name || 'Run'),
      lastDeltaMs: this.lastDeltaMs,
      lastIsGold: this.lastIsGold,
      pbTotalMs: rec?.pbTotalMs ?? null,
      splitterTitle: this.splitter?.title || 'Run',
      lastSplitTimeMs: this.lastSplitTimeMs,
    };
  }
}

const SRC_CACHE_PREFIX = 'mrtcade.srcSplits.v1.';

export interface SpeedrunComSplitsResult {
  gameName: string;
  category: string;
  splits: string[];
  wrLabel: string;
  weblink: string;
}

/**
 * Fetches real stage/level splits, primary category, and World Record time
 * from the public speedrun.com REST API v1 (no API key required, 24h localStorage cache).
 */
export async function fetchSpeedrunComSplits(romName: string): Promise<SpeedrunComSplitsResult | null> {
  const clean = String(romName || '')
    .replace(/\.[^.]+$/, '')
    .replace(/\([^)]*\)/g, '')
    .replace(/\[[^\]]*\]/g, '')
    .replace(/[_-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (clean.length < 2) return null;

  const cacheKey = SRC_CACHE_PREFIX + clean.toLowerCase();
  try {
    const raw = localStorage.getItem(cacheKey);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && Date.now() - Number(parsed.ts || 0) < 86_400_000) {
        return parsed.data as SpeedrunComSplitsResult | null;
      }
    }
  } catch {}

  try {
    const ac = new AbortController();
    const timer = window.setTimeout(() => ac.abort(), 6000);
    const res = await fetch(
      `https://www.speedrun.com/api/v1/games?name=${encodeURIComponent(clean)}&max=3&embed=levels,categories`,
      { signal: ac.signal }
    );
    clearTimeout(timer);
    if (!res.ok) return null;
    const json = await res.json();
    const games = Array.isArray(json?.data) ? json.data : [];
    if (!games.length) {
      try { localStorage.setItem(cacheKey, JSON.stringify({ ts: Date.now(), data: null })); } catch {}
      return null;
    }
    const lowClean = clean.toLowerCase();
    const g =
      games.find((x: any) => String(x?.names?.international || '').toLowerCase() === lowClean) ||
      games[0];

    const levels: string[] = Array.isArray(g?.levels?.data)
      ? g.levels.data.map((lv: any) => String(lv?.name || '').trim()).filter(Boolean).slice(0, 24)
      : [];
    const cats: any[] = Array.isArray(g?.categories?.data)
      ? g.categories.data.filter((c: any) => c?.type === 'per-game' && !c?.miscellaneous)
      : [];
    const primaryCat = cats[0] || g?.categories?.data?.[0];
    const categoryName = String(primaryCat?.name || 'Any%');

    let wrLabel = '';
    if (g?.id && primaryCat?.id) {
      try {
        const ac2 = new AbortController();
        const t2 = window.setTimeout(() => ac2.abort(), 4000);
        const lbRes = await fetch(
          `https://www.speedrun.com/api/v1/leaderboards/${encodeURIComponent(g.id)}/category/${encodeURIComponent(primaryCat.id)}?top=1`,
          { signal: ac2.signal }
        );
        clearTimeout(t2);
        if (lbRes.ok) {
          const lb = await lbRes.json();
          const sec = Number(lb?.data?.runs?.[0]?.run?.times?.primary_t || 0);
          if (sec > 0) wrLabel = `WR ${formatRunTime(sec * 1000)}`;
        }
      } catch {}
    }

    const result: SpeedrunComSplitsResult = {
      gameName: String(g?.names?.international || clean),
      category: categoryName,
      splits: levels.length > 0 ? levels : ['Early Game', 'Mid Game', 'Final Boss / Finish'],
      wrLabel,
      weblink: String(g?.weblink || ''),
    };
    try { localStorage.setItem(cacheKey, JSON.stringify({ ts: Date.now(), data: result })); } catch {}
    return result;
  } catch {
    return null;
  }
}

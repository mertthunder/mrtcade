/**
 * Unified Live Download Tracker for mrtcade (Steam Downloads + ROM/Archive Downloads)
 * Polls Steam appmanifest_*.acf files for real-time GB progress, MB/s speed, and ETA,
 * and tracks built-in mrtcade catalog/archive downloads in one unified Downloads page.
 */

import type { StationManager, SteamDownloadStatus } from '../station';
import { SHARED_LANG_KEY, tr, type AppLang } from '../i18n';

function currentLang(): AppLang {
  try {
    const raw = localStorage.getItem(SHARED_LANG_KEY) || '';
    if (['tr', 'en', 'de', 'es', 'fr', 'ru', 'zh', 'ko', 'ja'].includes(raw)) return raw as AppLang;
  } catch {
    // ignore
  }
  return 'en';
}

export type DownloadKind = 'steam' | 'rom';
export type DownloadState =
  | 'starting'
  | 'downloading'
  | 'staging'
  | 'preallocating'
  | 'validating'
  | 'committing'
  | 'queued'
  | 'paused'
  | 'completed'
  | 'error';

export interface UnifiedDownloadItem {
  id: string;
  kind: DownloadKind;
  title: string;
  badge: string;
  coverUrl: string;
  state: DownloadState;
  statusText: string;
  progressPct: number;
  bytesDone: number;
  bytesTotal: number;
  speedBps: number;
  etaSec: number;
  appId?: string;
  romHash?: string;
  stationGameId?: string;
  startedAt: number;
  updatedAt: number;
  completedAt?: number;
}

export function formatBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return '0 B';
  if (bytes >= 1073741824) return `${(bytes / 1073741824).toFixed(2)} GB`;
  if (bytes >= 1048576) return `${(bytes / 1048576).toFixed(1)} MB`;
  if (bytes >= 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${Math.round(bytes)} B`;
}

export function formatSpeed(bps: number): string {
  if (!bps || bps < 1024) return '';
  if (bps >= 1048576) return `${(bps / 1048576).toFixed(1)} MB/s`;
  return `${(bps / 1024).toFixed(0)} KB/s`;
}

export function formatEta(sec: number): string {
  if (!sec || !isFinite(sec) || sec <= 0 || sec > 86400 * 7) return '';
  const s = Math.round(sec);
  if (s < 60) return `${s}s`;
  const m = Math.floor(s / 60);
  const rs = s % 60;
  if (m < 60) return rs > 0 ? `${m}m ${rs}s` : `${m}m`;
  const h = Math.floor(m / 60);
  const rm = m % 60;
  return `${h}h ${rm}m`;
}

function isActiveState(state: DownloadState): boolean {
  return state !== 'completed' && state !== 'error';
}

export class DownloadManager {
  private items = new Map<string, UnifiedDownloadItem>();
  private speedSamples = new Map<string, { bytes: number; ts: number; smoothBps: number }>();
  private watchedSteamIds = new Set<string>();
  private listeners = new Set<() => void>();
  private station: StationManager | null = null;
  private pollTimer: number | null = null;
  private fastMode = false;
  private onSteamCompleted?: (appId: string) => void;
  private controllers = new Map<string, AbortController>();
  private pausedIds = new Set<string>();
  private pauseWaiters = new Map<string, Array<() => void>>();
  private speedLimitBps = 0;
  private bucketTokens = 0;
  private bucketLastMs = 0;

  constructor() {
    try {
      const saved = Number(localStorage.getItem('mrtcade.dlSpeedLimit.v1') || '0');
      if (Number.isFinite(saved) && saved >= 0) this.speedLimitBps = saved;
    } catch {}
  }

  public getSpeedLimitBps(): number {
    return this.speedLimitBps;
  }

  public setSpeedLimitBps(bps: number): void {
    this.speedLimitBps = Math.max(0, Math.round(bps || 0));
    try { localStorage.setItem('mrtcade.dlSpeedLimit.v1', String(this.speedLimitBps)); } catch {}
    this.emit();
  }

  public registerController(rawId: string, ac: AbortController): void {
    const key = rawId.startsWith('rom:') || rawId.startsWith('steam:') ? rawId : `rom:${rawId}`;
    this.controllers.set(key, ac);
  }

  public pauseDownload(id: string): void {
    const cur = this.items.get(id);
    if (!cur || !isActiveState(cur.state)) return;
    this.pausedIds.add(id);
    cur.state = 'paused';
    cur.speedBps = 0;
    cur.statusText = 'Paused';
    cur.updatedAt = Date.now();
    this.emit();
  }

  public resumeDownload(id: string): void {
    this.pausedIds.delete(id);
    const cur = this.items.get(id);
    if (cur && cur.state === 'paused') {
      cur.state = 'downloading';
      cur.statusText = 'Resuming…';
      cur.updatedAt = Date.now();
    }
    const waiters = this.pauseWaiters.get(id) || [];
    this.pauseWaiters.delete(id);
    for (const fn of waiters) fn();
    this.emit();
  }

  public cancelDownload(id: string): void {
    this.pausedIds.delete(id);
    const waiters = this.pauseWaiters.get(id) || [];
    this.pauseWaiters.delete(id);
    for (const fn of waiters) fn();
    const ac = this.controllers.get(id);
    if (ac) {
      try { ac.abort(); } catch {}
      this.controllers.delete(id);
    }
    this.dismiss(id);
  }

  public async waitIfPausedOrThrottle(rawId: string, chunkBytes: number): Promise<void> {
    const key = rawId.startsWith('rom:') || rawId.startsWith('steam:') ? rawId : `rom:${rawId}`;
    while (this.pausedIds.has(key)) {
      await new Promise<void>((resolve) => {
        const list = this.pauseWaiters.get(key) || [];
        list.push(resolve);
        this.pauseWaiters.set(key, list);
      });
    }
    if (this.speedLimitBps > 0 && chunkBytes > 0) {
      const now = performance.now();
      if (this.bucketLastMs === 0) {
        this.bucketLastMs = now;
        this.bucketTokens = this.speedLimitBps;
      }
      const elapsedSec = (now - this.bucketLastMs) / 1000;
      this.bucketLastMs = now;
      this.bucketTokens = Math.min(this.speedLimitBps, this.bucketTokens + elapsedSec * this.speedLimitBps);
      this.bucketTokens -= chunkBytes;
      if (this.bucketTokens < 0) {
        const sleepMs = Math.min(1000, Math.ceil((-this.bucketTokens / this.speedLimitBps) * 1000));
        if (sleepMs > 0) await new Promise((r) => setTimeout(r, sleepMs));
      }
    }
  }

  public bindStation(station: StationManager, onSteamCompleted?: (appId: string) => void): void {
    this.station = station;
    this.onSteamCompleted = onSteamCompleted;
    this.scheduleNextPoll();
  }

  public setFastPolling(enabled: boolean): void {
    if (this.fastMode === enabled) return;
    this.fastMode = enabled;
    this.scheduleNextPoll();
  }

  public subscribe(fn: () => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  private emit(): void {
    this.listeners.forEach((fn) => {
      try { fn(); } catch {}
    });
  }

  public getAll(): UnifiedDownloadItem[] {
    return Array.from(this.items.values()).sort((a, b) => {
      const aAct = isActiveState(a.state) ? 1 : 0;
      const bAct = isActiveState(b.state) ? 1 : 0;
      if (aAct !== bAct) return bAct - aAct;
      return b.updatedAt - a.updatedAt;
    });
  }

  public getActive(): UnifiedDownloadItem[] {
    return this.getAll().filter((x) => isActiveState(x.state));
  }

  public getCompleted(): UnifiedDownloadItem[] {
    return this.getAll().filter((x) => !isActiveState(x.state));
  }

  public getSummary(): { activeCount: number; avgPct: number; totalSpeedBps: number } {
    const active = this.getActive();
    if (active.length === 0) return { activeCount: 0, avgPct: 0, totalSpeedBps: 0 };
    let totalSpeedBps = 0;
    let sumPct = 0;
    for (const it of active) {
      totalSpeedBps += it.speedBps || 0;
      sumPct += it.progressPct || 0;
    }
    return {
      activeCount: active.length,
      avgPct: Math.round(sumPct / active.length),
      totalSpeedBps,
    };
  }

  /** Trigger a fast Steam install and immediately add it to the Downloads page. */
  public async startSteamInstall(appId: string, title: string): Promise<{ ok: boolean; error?: string }> {
    const cleanId = String(appId || '').replace(/[^0-9]/g, '');
    if (!cleanId) return { ok: false, error: 'Invalid Steam AppID' };
    const id = `steam:${cleanId}`;
    const now = Date.now();
    this.watchedSteamIds.add(cleanId);
    this.items.set(id, {
      id,
      kind: 'steam',
      appId: cleanId,
      title: title || `Steam App ${cleanId}`,
      badge: 'STEAM',
      coverUrl: `https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/${cleanId}/header.jpg`,
      state: 'starting',
      statusText: 'Confirm install in Steam…',
      progressPct: 0,
      bytesDone: 0,
      bytesTotal: 0,
      speedBps: 0,
      etaSec: 0,
      startedAt: now,
      updatedAt: now,
    });
    this.emit();
    this.scheduleNextPoll(true);
    if (!this.station) return { ok: false, error: 'Desktop host required' };
    const res = await this.station.openSteamUri(`steam://install/${cleanId}`, title);
    const cur = this.items.get(id);
    if (cur && res.ok) {
      if (res.alreadyQueued) {
        cur.state = 'downloading';
        cur.statusText = 'Already downloading in Steam — tracking live…';
        this.emit();
      } else if (res.needsSteamConfirm === false) {
        // Already installed on a secondary Steam library drive -> launched directly!
        cur.state = 'completed';
        cur.progressPct = 100;
        cur.statusText = 'Already installed — launched via Steam';
        this.emit();
      } else {
        cur.statusText = 'Confirm 1-time Steam prompt — progress tracks live here…';
        this.emit();
      }
    }
    return res;
  }

  public beginRomDownload(id: string, title: string, consoleKey: string, coverUrl = ''): void {
    const key = `rom:${id}`;
    const now = Date.now();
    this.items.set(key, {
      id: key,
      kind: 'rom',
      title,
      badge: consoleKey.toUpperCase(),
      coverUrl,
      state: 'downloading',
      statusText: 'Starting download…',
      progressPct: 2,
      bytesDone: 0,
      bytesTotal: 0,
      speedBps: 0,
      etaSec: 0,
      startedAt: now,
      updatedAt: now,
    });
    this.emit();
  }

  public updateRomDownload(id: string, pct: number, statusText: string, bytesDone = 0, bytesTotal = 0): void {
    const key = `rom:${id}`;
    const cur = this.items.get(key);
    if (!cur) return;
    const now = Date.now();
    cur.progressPct = Math.max(0, Math.min(100, Math.round(pct)));
    cur.statusText = statusText;
    if (bytesTotal > 0) {
      cur.bytesTotal = bytesTotal;
      cur.bytesDone = bytesDone || Math.round((cur.progressPct / 100) * bytesTotal);
    } else if (bytesDone > 0) {
      cur.bytesDone = bytesDone;
    }
    const sample = this.speedSamples.get(key);
    if (sample && now > sample.ts) {
      const dtSec = (now - sample.ts) / 1000;
      const dBytes = Math.max(0, cur.bytesDone - sample.bytes);
      if (dtSec >= 0.45 && dBytes > 0) {
        const instBps = dBytes / dtSec;
        const smoothBps = sample.smoothBps > 0 ? sample.smoothBps * 0.6 + instBps * 0.4 : instBps;
        this.speedSamples.set(key, { bytes: cur.bytesDone, ts: now, smoothBps });
        cur.speedBps = smoothBps;
      } else if (sample.smoothBps > 0) {
        cur.speedBps = sample.smoothBps;
      }
    } else {
      this.speedSamples.set(key, { bytes: cur.bytesDone, ts: now, smoothBps: 0 });
    }
    if (cur.speedBps > 4096 && cur.bytesTotal > cur.bytesDone) {
      cur.etaSec = (cur.bytesTotal - cur.bytesDone) / cur.speedBps;
    } else {
      cur.etaSec = 0;
    }
    cur.updatedAt = now;
    this.emit();
  }

  public finishRomDownload(id: string, romHash?: string, stationGameId?: string): void {
    const key = `rom:${id}`;
    const cur = this.items.get(key);
    if (!cur) return;
    const now = Date.now();
    cur.state = 'completed';
    cur.progressPct = 100;
    cur.speedBps = 0;
    cur.etaSec = 0;
    cur.statusText = stationGameId ? 'Downloaded & Ready to Play' : 'Cached & Ready to Play';
    cur.romHash = romHash;
    cur.stationGameId = stationGameId;
    cur.completedAt = now;
    cur.updatedAt = now;
    this.speedSamples.delete(key);
    this.emit();
  }

  public failRomDownload(id: string, errMsg: string): void {
    const key = `rom:${id}`;
    const cur = this.items.get(key);
    if (!cur) return;
    cur.state = 'error';
    cur.speedBps = 0;
    cur.etaSec = 0;
    cur.statusText = errMsg || 'Download failed';
    cur.updatedAt = Date.now();
    this.emit();
  }

  public dismiss(id: string): void {
    const cur = this.items.get(id);
    if (cur?.appId) this.watchedSteamIds.delete(cur.appId);
    this.items.delete(id);
    this.speedSamples.delete(id);
    this.emit();
  }

  public clearCompleted(): void {
    for (const [k, v] of Array.from(this.items.entries())) {
      if (!isActiveState(v.state)) {
        if (v.appId) this.watchedSteamIds.delete(v.appId);
        this.items.delete(k);
        this.speedSamples.delete(k);
      }
    }
    this.emit();
  }

  public async pollNow(): Promise<void> {
    if (!this.station || !this.station.isDesktopHostAvailable()) return;
    const watched = Array.from(this.watchedSteamIds);
    const list = await this.station.fetchSteamDownloads(watched);
    const now = Date.now();
    const seenIds = new Set<string>();
    let changed = false;

    for (const st of list) {
      const id = `steam:${st.appId}`;
      seenIds.add(id);
      const prev = this.items.get(id);
      const nextState = this.mapSteamState(st);

      const useStaging = st.bytesToDownload === 0 && st.bytesToStage > 0;
      const bytesTotal = useStaging ? st.bytesToStage : (st.bytesToDownload || st.sizeOnDisk || 0);
      const bytesDone = st.installed
        ? (bytesTotal || st.sizeOnDisk || 0)
        : (useStaging ? st.bytesStaged : st.bytesDownloaded);
      const pct = st.installed
        ? 100
        : bytesTotal > 0
          ? Math.max(0, Math.min(99, Math.round((bytesDone / bytesTotal) * 100)))
          : (prev?.progressPct || 0);

      // Compute smooth MB/s speed & ETA from real byte deltas
      let speedBps = 0;
      let etaSec = 0;
      if (nextState === 'downloading' || nextState === 'staging') {
        const sample = this.speedSamples.get(id);
        if (sample && now > sample.ts) {
          const dtSec = (now - sample.ts) / 1000;
          const dBytes = Math.max(0, bytesDone - sample.bytes);
          if (dtSec >= 0.8) {
            const instBps = dBytes / dtSec;
            const smoothBps = sample.smoothBps > 0 ? sample.smoothBps * 0.6 + instBps * 0.4 : instBps;
            this.speedSamples.set(id, { bytes: bytesDone, ts: now, smoothBps });
            speedBps = smoothBps;
          } else {
            speedBps = sample.smoothBps;
          }
        } else {
          this.speedSamples.set(id, { bytes: bytesDone, ts: now, smoothBps: 0 });
        }
        if (speedBps > 4096 && bytesTotal > bytesDone) {
          etaSec = (bytesTotal - bytesDone) / speedBps;
        }
      } else {
        this.speedSamples.delete(id);
      }

      const statusText = this.describeStatus(nextState, bytesDone, bytesTotal);
      const justCompleted = nextState === 'completed' && prev && prev.state !== 'completed';
      const item: UnifiedDownloadItem = {
        id,
        kind: 'steam',
        appId: st.appId,
        title: st.title || prev?.title || `Steam App ${st.appId}`,
        badge: 'STEAM',
        coverUrl: `https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/${st.appId}/header.jpg`,
        state: nextState,
        statusText,
        progressPct: pct,
        bytesDone,
        bytesTotal,
        speedBps,
        etaSec,
        startedAt: prev?.startedAt || now,
        updatedAt: now,
        completedAt: nextState === 'completed' ? (prev?.completedAt || now) : undefined,
      };
      this.items.set(id, item);
      changed = true;

      if (justCompleted) {
        this.watchedSteamIds.delete(st.appId);
        this.onSteamCompleted?.(st.appId);
      }
    }

    // Expire "starting" Steam entries if user cancelled Steam's install dialog after 90s
    for (const [id, item] of Array.from(this.items.entries())) {
      if (item.kind === 'steam' && item.state === 'starting' && !seenIds.has(id)) {
        if (now - item.startedAt > 90_000) {
          if (item.appId) this.watchedSteamIds.delete(item.appId);
          this.items.delete(id);
          changed = true;
        }
      }
    }

    if (changed) this.emit();
  }

  private mapSteamState(st: SteamDownloadStatus): DownloadState {
    if (st.installed || st.state === 'installed') return 'completed';
    if (st.state === 'paused') return 'paused';
    if (st.state === 'downloading') return 'downloading';
    if (st.state === 'staging') return 'staging';
    if (st.state === 'preallocating') return 'preallocating';
    if (st.state === 'validating') return 'validating';
    if (st.state === 'committing') return 'committing';
    if (st.state === 'queued') return 'queued';
    return 'downloading';
  }

  private describeStatus(state: DownloadState, done: number, total: number): string {
    const labelMap: Record<DownloadState, string> = {
      starting: 'Confirm install in Steam…',
      downloading: 'Downloading',
      staging: 'Staging files',
      preallocating: 'Allocating disk space',
      validating: 'Validating files',
      committing: 'Finalizing install',
      queued: 'Queued in Steam',
      paused: 'Paused in Steam',
      completed: 'Installed & Ready to Play',
      error: 'Error',
    };
    const base = labelMap[state] || 'Downloading';
    if (total > 0 && state !== 'completed' && state !== 'starting') {
      return `${base} · ${formatBytes(done)} / ${formatBytes(total)}`;
    }
    return base;
  }

  private scheduleNextPoll(immediate = false): void {
    if (this.pollTimer !== null) {
      clearTimeout(this.pollTimer);
      this.pollTimer = null;
    }
    const hasActiveSteam = Array.from(this.items.values()).some(
      (x) => x.kind === 'steam' && isActiveState(x.state)
    );
    const intervalMs = immediate ? 600 : (this.fastMode || hasActiveSteam) ? 1500 : 5000;
    this.pollTimer = window.setTimeout(async () => {
      this.pollTimer = null;
      await this.pollNow();
      this.scheduleNextPoll(false);
    }, intervalMs);
  }
}

export const downloadManager = new DownloadManager();

export function renderDownloadListInto(
  host: HTMLElement,
  opts: {
    showHeader?: boolean;
    onPlaySteam: (appId: string, title: string) => void;
    onPlayRom: (hash: string) => void;
    onPlayStationGame?: (gameId: string) => void;
    onOpenSteamDownloads: () => void;
  }
): void {
  const active = downloadManager.getActive();
  const completed = downloadManager.getCompleted();
  const summary = downloadManager.getSummary();
  const lang = currentLang();
  host.innerHTML = '';

  if (opts.showHeader) {
    const head = document.createElement('div');
    head.className = 'dl-bp-head';
    const left = document.createElement('div');
    const h2 = document.createElement('h2');
    h2.textContent = tr(lang, 'dlHeading');
    const sub = document.createElement('span');
    sub.className = 'hint';
    sub.style.margin = '0';
    const spdStr = formatSpeed(summary.totalSpeedBps);
    sub.textContent =
      summary.activeCount > 0
        ? `${summary.activeCount} active${spdStr ? ` · ${spdStr}` : ''} · ${summary.avgPct}%`
        : 'Live Steam & mrtcade download tracker';
    left.append(h2, sub);

    const acts = document.createElement('div');
    acts.className = 'dl-modal-actions';
    const limSel = document.createElement('select');
    limSel.className = 'btn btn-sm';
    limSel.title = 'Download Speed Limit';
    const limOpts: Array<[number, string]> = [
      [0, tr(lang, 'dlSpeedUnlimited')],
      [1048576, 'Limit: 1 MB/s'],
      [2097152, 'Limit: 2 MB/s'],
      [5242880, 'Limit: 5 MB/s'],
      [10485760, 'Limit: 10 MB/s'],
      [26214400, 'Limit: 25 MB/s'],
    ];
    const curLim = downloadManager.getSpeedLimitBps();
    for (const [val, txt] of limOpts) {
      const o = new Option(txt, String(val), val === curLim, val === curLim);
      limSel.add(o);
    }
    limSel.addEventListener('change', () => {
      downloadManager.setSpeedLimitBps(Number(limSel.value || 0));
    });
    acts.appendChild(limSel);
    const steamBtn = document.createElement('button');
    steamBtn.type = 'button';
    steamBtn.className = 'btn btn-sm';
    steamBtn.textContent = tr(lang, 'dlOpenSteam');
    steamBtn.addEventListener('click', () => opts.onOpenSteamDownloads());
    acts.appendChild(steamBtn);
    if (completed.length > 0) {
      const clrBtn = document.createElement('button');
      clrBtn.type = 'button';
      clrBtn.className = 'btn btn-sm btn-ghost';
      clrBtn.textContent = 'Clear Completed';
      clrBtn.addEventListener('click', () => downloadManager.clearCompleted());
      acts.appendChild(clrBtn);
    }
    head.append(left, acts);
    host.appendChild(head);
  }

  if (active.length === 0 && completed.length === 0) {
    const emp = document.createElement('div');
    emp.className = 'dl-empty';
    emp.textContent = tr(lang, 'dlEmpty');
    host.appendChild(emp);
    return;
  }

  const renderCard = (item: UnifiedDownloadItem) => {
    const card = document.createElement('div');
    card.className = 'dl-card';

    const thumb = document.createElement('div');
    thumb.className = 'dl-thumb';
    if (item.coverUrl) {
      const img = document.createElement('img');
      img.referrerPolicy = 'no-referrer';
      img.src = item.coverUrl;
      img.alt = item.title;
      img.onerror = () => {
        img.remove();
        thumb.textContent = item.badge;
      };
      thumb.appendChild(img);
    } else {
      thumb.textContent = item.badge;
    }

    const info = document.createElement('div');
    info.className = 'dl-info';
    const top = document.createElement('div');
    top.className = 'dl-top-row';
    const tag = document.createElement('span');
    tag.className = 'dl-tag' + (item.state === 'completed' ? ' done' : '');
    tag.textContent = item.badge;
    const nm = document.createElement('span');
    nm.className = 'dl-name';
    nm.textContent = item.title;
    top.append(tag, nm);

    const bar = document.createElement('div');
    bar.className = 'dl-bar';
    const fill = document.createElement('div');
    fill.className =
      'dl-bar-fill' +
      (item.state === 'completed' ? ' done' : item.state === 'paused' ? ' paused' : '');
    fill.style.width = `${Math.max(item.state === 'starting' ? 6 : 0, item.progressPct)}%`;
    bar.appendChild(fill);

    const meta = document.createElement('div');
    meta.className = 'dl-meta';
    const stSpan = document.createElement('span');
    stSpan.textContent = item.statusText;
    const rightSpan = document.createElement('span');
    rightSpan.className = 'dl-speed';
    if (item.state === 'completed') {
      rightSpan.textContent = '100%';
    } else {
      const parts: string[] = [];
      if (item.progressPct > 0 || item.bytesTotal > 0) parts.push(`${item.progressPct}%`);
      const spd = formatSpeed(item.speedBps);
      if (spd) parts.push(spd);
      const eta = formatEta(item.etaSec);
      if (eta) parts.push(`ETA ${eta}`);
      rightSpan.textContent = parts.join(' · ');
    }
    meta.append(stSpan, rightSpan);
    info.append(top, bar, meta);

    const acts = document.createElement('div');
    acts.className = 'dl-card-acts';
    if (item.state === 'completed') {
      if (item.kind === 'steam' && item.appId) {
        const playBtn = document.createElement('button');
        playBtn.type = 'button';
        playBtn.className = 'btn btn-sm btn-accent';
        playBtn.textContent = 'Play';
        playBtn.addEventListener('click', () => opts.onPlaySteam(item.appId!, item.title));
        acts.appendChild(playBtn);
      } else if (item.kind === 'rom' && item.stationGameId && opts.onPlayStationGame) {
        const playBtn = document.createElement('button');
        playBtn.type = 'button';
        playBtn.className = 'btn btn-sm btn-accent';
        playBtn.textContent = 'Play';
        playBtn.addEventListener('click', () => opts.onPlayStationGame!(item.stationGameId!));
        acts.appendChild(playBtn);
      } else if (item.kind === 'rom' && item.romHash) {
        const playBtn = document.createElement('button');
        playBtn.type = 'button';
        playBtn.className = 'btn btn-sm btn-accent';
        playBtn.textContent = 'Play';
        playBtn.addEventListener('click', () => opts.onPlayRom(item.romHash!));
        acts.appendChild(playBtn);
      }
    } else if (item.kind === 'rom') {
      const pBtn = document.createElement('button');
      pBtn.type = 'button';
      pBtn.className = 'btn btn-sm';
      pBtn.textContent = item.state === 'paused' ? tr(lang, 'dlResume') : tr(lang, 'dlPause');
      pBtn.addEventListener('click', () => {
        if (item.state === 'paused') downloadManager.resumeDownload(item.id);
        else downloadManager.pauseDownload(item.id);
      });
      acts.appendChild(pBtn);

      const cBtn = document.createElement('button');
      cBtn.type = 'button';
      cBtn.className = 'btn btn-sm btn-ghost';
      cBtn.style.color = 'var(--bad)';
      cBtn.textContent = tr(lang, 'dlCancel');
      cBtn.addEventListener('click', () => downloadManager.cancelDownload(item.id));
      acts.appendChild(cBtn);
    } else if (item.kind === 'steam') {
      const stBtn = document.createElement('button');
      stBtn.type = 'button';
      stBtn.className = 'btn btn-sm btn-ghost';
      stBtn.textContent = 'Steam';
      stBtn.addEventListener('click', () => opts.onOpenSteamDownloads());
      acts.appendChild(stBtn);
    }

    const disBtn = document.createElement('button');
    disBtn.type = 'button';
    disBtn.className = 'btn btn-sm btn-ghost';
    disBtn.textContent = '×';
    disBtn.title = 'Dismiss';
    disBtn.addEventListener('click', () => downloadManager.dismiss(item.id));
    acts.appendChild(disBtn);

    card.append(thumb, info, acts);
    return card;
  };

  if (active.length > 0) {
    const lbl = document.createElement('div');
    lbl.className = 'dl-sec-title';
    lbl.textContent = `Active (${active.length})`;
    host.appendChild(lbl);
    for (const it of active) host.appendChild(renderCard(it));
  }
  if (completed.length > 0) {
    const lbl = document.createElement('div');
    lbl.className = 'dl-sec-title';
    lbl.textContent = `Completed (${completed.length})`;
    host.appendChild(lbl);
    for (const it of completed) host.appendChild(renderCard(it));
  }
}

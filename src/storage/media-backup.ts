/**
 * Persistent Media Metadata Backup (media-cache.json)
 * Backs up background YouTube videos (videoId, videoStartSec), cover URLs, and titles
 * for every downloaded & catalog game into %LOCALAPPDATA%\mrtcade\media-cache.json
 * (shared by Windows EXE and Native Rust builds) plus localStorage fallback on Web/Android.
 */

export interface SavedGameMedia {
  title: string;
  fileName?: string;
  coverUrl?: string;
  backdropUrl?: string;
  mp4Url?: string;
  videoId?: string;
  trailerVideoIds?: string[];
  themeVideoId?: string;
  themeVideoIds?: string[];
  videoStartSec?: number;
  description?: string;
  autoResolvedAt?: number;
  coverCheckedAt?: number;
  coverVer?: number;
  autoVer?: number;
  updatedAt: number;
}

const COVER_CACHE_VER = 5;

interface MediaBackupFile {
  version: number;
  byHash: Record<string, SavedGameMedia>;
  byTitle: Record<string, SavedGameMedia>;
}

const LS_KEY = 'mrtcade.mediaBackup.v1';

function normKey(raw: string): string {
  return String(raw || '')
    .replace(/\.[^.]+$/, '')
    .trim()
    .toLowerCase();
}

function getTauriInvoke(): ((cmd: string, args?: Record<string, any>) => Promise<any>) | null {
  const fn = (window as any).__TAURI_INTERNALS__?.invoke;
  return typeof fn === 'function' ? fn : null;
}

function isExeMode(): boolean {
  try {
    return new URLSearchParams(window.location.search).get('mode') === 'exe';
  } catch {
    return false;
  }
}

class MediaBackupStore {
  private data: MediaBackupFile = { version: 1, byHash: {}, byTitle: {} };
  private loaded = false;
  private saveTimer: number | null = null;

  private mergeInto(raw: Partial<MediaBackupFile> | null | undefined): void {
    if (!raw || typeof raw !== 'object') return;
    if (raw.byHash && typeof raw.byHash === 'object') {
      for (const [k, v] of Object.entries(raw.byHash)) {
        if (k && v && typeof v === 'object') {
          this.data.byHash[k.toUpperCase()] = { ...this.data.byHash[k.toUpperCase()], ...v };
        }
      }
    }
    if (raw.byTitle && typeof raw.byTitle === 'object') {
      for (const [k, v] of Object.entries(raw.byTitle)) {
        const nk = normKey(k);
        if (nk && v && typeof v === 'object') {
          this.data.byTitle[nk] = { ...this.data.byTitle[nk], ...v };
        }
      }
    }
  }

  public async load(): Promise<void> {
    if (!this.loaded) {
      try {
        const ls = localStorage.getItem(LS_KEY);
        if (ls) this.mergeInto(JSON.parse(ls));
      } catch {}
    }

    const tauri = getTauriInvoke();
    if (tauri) {
      try {
        const txt = await tauri('load_media_cache');
        if (typeof txt === 'string' && txt.trim().length > 2) {
          this.mergeInto(JSON.parse(txt));
        }
      } catch {}
    } else if (isExeMode()) {
      try {
        const res = await fetch('/api/media-cache', { cache: 'no-store' });
        if (res.ok) {
          this.mergeInto(await res.json());
        }
      } catch {}
    }
    this.loaded = true;
  }

  private scheduleSave(): void {
    if (this.saveTimer !== null) clearTimeout(this.saveTimer);
    this.saveTimer = window.setTimeout(() => {
      this.saveTimer = null;
      void this.flushNow();
    }, 180);
  }

  public async flushNow(): Promise<void> {
    const json = JSON.stringify(this.data, null, 2);
    try {
      localStorage.setItem(LS_KEY, json);
    } catch {}
    const tauri = getTauriInvoke();
    if (tauri) {
      try {
        await tauri('save_media_cache', { json });
      } catch {}
    } else if (isExeMode()) {
      try {
        await fetch('/api/media-cache', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: json,
        });
      } catch {}
    }
  }

  public record(
    hash: string,
    meta: {
      title?: string;
      fileName?: string;
      coverUrl?: string;
      backdropUrl?: string;
      mp4Url?: string;
      videoId?: string;
      trailerVideoIds?: string[];
      themeVideoId?: string;
      themeVideoIds?: string[];
      videoStartSec?: number;
      description?: string;
      autoResolvedAt?: number;
      coverCheckedAt?: number;
      coverVer?: number;
      autoVer?: number;
    }
  ): void {
    const hasUseful = Boolean(
      meta.videoId || meta.mp4Url || meta.themeVideoId || meta.coverUrl || meta.backdropUrl || meta.description || meta.coverCheckedAt
    );
    if (!hasUseful) return;

    const entry: SavedGameMedia = {
      title: String(meta.title || meta.fileName || '').trim(),
      fileName: meta.fileName || undefined,
      coverUrl: meta.coverUrl || undefined,
      backdropUrl: meta.backdropUrl || undefined,
      mp4Url: meta.mp4Url || undefined,
      videoId: meta.videoId || undefined,
      trailerVideoIds: Array.isArray(meta.trailerVideoIds) ? meta.trailerVideoIds : undefined,
      themeVideoId: meta.themeVideoId || undefined,
      themeVideoIds: Array.isArray(meta.themeVideoIds) ? meta.themeVideoIds : undefined,
      videoStartSec: Number(meta.videoStartSec || 0) || 0,
      description: meta.description || undefined,
      autoResolvedAt: meta.autoResolvedAt || undefined,
      coverCheckedAt: meta.coverCheckedAt || undefined,
      coverVer: meta.coverVer || undefined,
      autoVer: meta.autoVer || undefined,
      updatedAt: Date.now(),
    };

    const h = String(hash || '').trim().toUpperCase();
    if (h) {
      this.data.byHash[h] = { ...(this.data.byHash[h] || {}), ...entry };
    }
    const tk = normKey(entry.title);
    if (tk) {
      this.data.byTitle[tk] = { ...(this.data.byTitle[tk] || {}), ...entry };
    }
    const fk = normKey(meta.fileName || '');
    if (fk && fk !== tk) {
      this.data.byTitle[fk] = { ...(this.data.byTitle[fk] || {}), ...entry };
    }
    this.scheduleSave();
  }

  public syncCatalog(
    items: Array<{
      title?: string;
      fileName?: string;
      coverUrl?: string;
      videoId?: string;
      videoStartSec?: number;
      description?: string;
    }>
  ): void {
    let changed = false;
    for (const item of items) {
      if (!item || (!item.videoId && !item.coverUrl)) continue;
      const entry: SavedGameMedia = {
        title: String(item.title || item.fileName || '').trim(),
        fileName: item.fileName || undefined,
        coverUrl: item.coverUrl || undefined,
        videoId: item.videoId || undefined,
        videoStartSec: Number(item.videoStartSec || 0) || 0,
        description: item.description || undefined,
        updatedAt: Date.now(),
      };
      const keys = [normKey(item.title || ''), normKey(item.fileName || '')].filter(Boolean);
      for (const k of keys) {
        const prev = this.data.byTitle[k];
        if (
          !prev ||
          prev.videoId !== entry.videoId ||
          prev.videoStartSec !== entry.videoStartSec ||
          prev.coverUrl !== entry.coverUrl
        ) {
          this.data.byTitle[k] = { ...(prev || {}), ...entry };
          changed = true;
        }
      }
    }
    if (changed) this.scheduleSave();
  }

  public lookup(hash?: string, nameOrTitle?: string): SavedGameMedia | null {
    const h = String(hash || '').trim().toUpperCase();
    if (h && this.data.byHash[h]) return this.data.byHash[h];
    const nk = normKey(nameOrTitle || '');
    if (nk && this.data.byTitle[nk]) return this.data.byTitle[nk];
    return null;
  }

  private autoInFlight = new Map<string, Promise<SavedGameMedia | null>>();
  private coverInFlight = new Map<string, Promise<string>>();

  /**
   * Resolves box art / cover image via open-source APIs (Libretro Thumbnails CDN, Steam Store, Wikipedia)
   * and caches the URL into media-cache.json.
   */
  public async resolveCoverArt(
    serverBaseUrl: string,
    opts: { hash?: string; title: string; system?: string; steamAppId?: string; force?: boolean }
  ): Promise<string> {
    const title = String(opts.title || '').trim();
    const steamAppId = String(opts.steamAppId || '').replace(/[^0-9]/g, '');
    if (!title && !steamAppId) return '';

    const existing = this.lookup(opts.hash, title);
    if (!opts.force && existing?.coverUrl) return existing.coverUrl;
    if (
      !opts.force &&
      existing?.coverVer === COVER_CACHE_VER &&
      existing?.coverCheckedAt &&
      Date.now() - existing.coverCheckedAt < 7 * 24 * 60 * 60 * 1000
    ) {
      return '';
    }

    const inflightKey = steamAppId ? `cov:steam:${steamAppId}` : `cov:${(opts.system || 'any').toLowerCase()}:${normKey(title)}`;
    if (this.coverInFlight.has(inflightKey)) {
      return this.coverInFlight.get(inflightKey)!;
    }

    const base = (serverBaseUrl || 'https://mrtcade.online').replace(/\/+$/, '');
    const work = (async (): Promise<string> => {
      let coverUrl = '';
      try {
        const qs = new URLSearchParams();
        if (title) qs.set('title', title);
        if (opts.system) qs.set('system', opts.system);
        if (steamAppId) qs.set('steamAppId', steamAppId);
        qs.set('v', String(COVER_CACHE_VER));
        const res = await fetch(`${base}/api/media/cover?${qs.toString()}`, { cache: 'no-store' });
        if (res.ok) {
          const data = await res.json();
          coverUrl = String(data?.coverUrl || '').trim();
        }
      } catch {}

      // Direct client-side Wikipedia fallback (CORS origin=*) if server returned empty or was unreachable
      if (!coverUrl && title) {
        coverUrl = await this.resolveWikipediaCoverDirect(title);
      }

      if (coverUrl || !existing?.coverUrl) {
        this.record(opts.hash || (steamAppId ? `STEAM_${steamAppId}` : ''), {
          ...(existing || {}),
          title: existing?.title || title,
          coverUrl: coverUrl || existing?.coverUrl || undefined,
          coverCheckedAt: Date.now(),
          coverVer: COVER_CACHE_VER,
        });
      }
      return coverUrl;
    })();

    this.coverInFlight.set(inflightKey, work);
    try {
      return await work;
    } finally {
      this.coverInFlight.delete(inflightKey);
    }
  }

  private async resolveWikipediaCoverDirect(rawTitle: string): Promise<string> {
    const clean = String(rawTitle || '')
      .replace(/\.[^.]{1,5}$/i, '')
      .replace(/\s*\([^)]*\)/g, ' ')
      .replace(/\s*\[[^\]]*\]/g, ' ')
      .replace(/[_]+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    if (!clean || clean.length < 2) return '';
    const badTitleRe = /\b(controller|console|hardware|list of|soundtrack|discography|characters in|development of)\b/i;
    const queries = [`${clean} video game`, clean];
    for (const q of queries) {
      try {
        const apiUrl =
          'https://en.wikipedia.org/w/api.php?action=query&generator=search&gsrsearch=' +
          encodeURIComponent(q) +
          '&gsrlimit=6&prop=pageimages&piprop=thumbnail&pithumbsize=520&pilicense=any&format=json&origin=*';
        const res = await fetch(apiUrl, { cache: 'no-store' });
        if (!res.ok) continue;
        const data = await res.json();
        const pages = Object.values((data?.query?.pages || {}) as Record<string, any>).sort(
          (a, b) => (a.index || 99) - (b.index || 99)
        );
        for (const p of pages) {
          if (badTitleRe.test(String(p?.title || ''))) continue;
          const src = String(p?.thumbnail?.source || '');
          if (!src || /\.svg(\?|$)/i.test(src) || /commons-logo|wiki|flag_of|crystal_clear|padlock/i.test(src)) continue;
          return src;
        }
      } catch {}
    }
    return '';
  }

  /**
   * Automatically resolves official Steam MP4/WebM trailers, retro gameplay trailers,
   * and game Theme Song OSTs via the cached server endpoint and persists them to media-cache.json.
   */
  public async resolveAutoMedia(
    serverBaseUrl: string,
    opts: {
      hash?: string;
      title: string;
      system?: string;
      steamAppId?: string;
      wantTheme?: boolean;
    }
  ): Promise<SavedGameMedia | null> {
    const title = String(opts.title || '').trim();
    const steamAppId = String(opts.steamAppId || '').replace(/[^0-9]/g, '');
    if (!title && !steamAppId) return null;

    const existing = this.lookup(opts.hash, title);
    const hasVisual = Boolean(existing?.mp4Url || existing?.videoId);
    const hasTheme = Boolean(existing?.themeVideoIds?.length || existing?.themeVideoId);
    const isV2 = existing?.autoVer === 4;
    const recentlyChecked = Boolean(isV2 && existing?.autoResolvedAt && Date.now() - existing.autoResolvedAt < 7 * 24 * 60 * 60 * 1000);
    if (existing && isV2 && (hasVisual || recentlyChecked) && (!opts.wantTheme || hasTheme || recentlyChecked)) {
      return existing;
    }

    const inflightKey = steamAppId ? `steam:${steamAppId}` : `${(opts.system || 'any').toLowerCase()}:${normKey(title)}`;
    if (this.autoInFlight.has(inflightKey)) {
      return this.autoInFlight.get(inflightKey)!;
    }

    const base = (serverBaseUrl || 'https://mrtcade.online').replace(/\/+$/, '');
    const work = (async (): Promise<SavedGameMedia | null> => {
      try {
        const qs = new URLSearchParams();
        if (title) qs.set('title', title);
        if (opts.system) qs.set('system', opts.system);
        if (steamAppId) qs.set('steamAppId', steamAppId);
        qs.set('theme', opts.wantTheme === false ? '0' : '1');
        const res = await fetch(`${base}/api/media/auto?${qs.toString()}`);
        if (!res.ok) return existing;
        const data = await res.json();
        if (!data?.ok) return existing;
        const trailerIds: string[] = Array.isArray(data.trailerVideoIds)
          ? data.trailerVideoIds.filter(Boolean)
          : data.trailerVideoId ? [data.trailerVideoId] : [];
        const themeIds: string[] = Array.isArray(data.themeVideoIds)
          ? data.themeVideoIds.filter(Boolean)
          : data.themeVideoId ? [data.themeVideoId] : [];
        const merged: SavedGameMedia = {
          ...(existing || { title, updatedAt: Date.now() }),
          title: existing?.title || title,
          mp4Url: data.mp4Url || existing?.mp4Url || undefined,
          videoId: (existing?.autoVer === 4 ? existing?.videoId : undefined) || trailerIds[0] || existing?.videoId || undefined,
          trailerVideoIds: trailerIds.length ? trailerIds : existing?.trailerVideoIds,
          videoStartSec: Number(data.trailerStartSec ?? existing?.videoStartSec ?? 0) || 0,
          themeVideoId: themeIds[0] || existing?.themeVideoId || undefined,
          themeVideoIds: themeIds.length ? themeIds : existing?.themeVideoIds,
          coverUrl: existing?.coverUrl || data.coverUrl || undefined,
          backdropUrl: data.backdropUrl || existing?.backdropUrl || undefined,
          autoResolvedAt: Date.now(),
          coverCheckedAt: data.coverUrl ? Date.now() : existing?.coverCheckedAt,
          autoVer: 4,
          updatedAt: Date.now(),
        };
        this.record(opts.hash || (steamAppId ? `STEAM_${steamAppId}` : ''), merged);
        return merged;
      } catch {
        return existing;
      }
    })();

    this.autoInFlight.set(inflightKey, work);
    try {
      return await work;
    } finally {
      this.autoInFlight.delete(inflightKey);
    }
  }
}

export const mediaBackup = new MediaBackupStore();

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
  videoId?: string;
  videoStartSec?: number;
  description?: string;
  updatedAt: number;
}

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
      videoId?: string;
      videoStartSec?: number;
      description?: string;
    }
  ): void {
    const hasUseful = Boolean(meta.videoId || meta.coverUrl || meta.description);
    if (!hasUseful) return;

    const entry: SavedGameMedia = {
      title: String(meta.title || meta.fileName || '').trim(),
      fileName: meta.fileName || undefined,
      coverUrl: meta.coverUrl || undefined,
      videoId: meta.videoId || undefined,
      videoStartSec: Number(meta.videoStartSec || 0) || 0,
      description: meta.description || undefined,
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
}

export const mediaBackup = new MediaBackupStore();

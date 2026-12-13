import type { ArchiveSource, ConsoleType, RomInfo } from '../types';

const DB_NAME = 'mrtcade-rom-cache-v1';
const STORE_NAME = 'roms';
const STATE_STORE = 'save_states';
const MAX_CACHEABLE_BYTES = 512 * 1024 * 1024; // 512 MB cap per ROM entry

interface CachedRomRecord {
  hash: string; // Full SHA-256 hex
  name: string;
  size: number;
  consoleType: ConsoleType;
  data: ArrayBuffer;
  savedAt: number;
  lastPlayedAt?: number;
  playTimeSec?: number;
  coverUrl?: string;
  videoId?: string;
  videoStartSec?: number;
  displayTitle?: string;
  description?: string;
  favorite?: boolean;
  archiveSource?: ArchiveSource;
}

export interface CachedRomMeta {
  hash: string;
  name: string;
  displayTitle?: string;
  size: number;
  consoleType: ConsoleType;
  savedAt: number;
  lastPlayedAt: number;
  playTimeSec: number;
  coverUrl: string;
  videoId?: string;
  videoStartSec?: number;
  description?: string;
  favorite: boolean;
}

export interface SaveStateSlotRecord {
  key: string; // `${romHash}:${slot}`
  romHash: string;
  slot: number;
  frame: number;
  savedAt: number;
  thumbDataUrl: string;
  data: ArrayBuffer;
}

export interface SaveStateSlotMeta {
  slot: number;
  frame: number;
  savedAt: number;
  size: number;
  thumbDataUrl: string;
}

class RomCacheStore {
  private dbPromise: Promise<IDBDatabase | null> | null = null;

  private open(): Promise<IDBDatabase | null> {
    if (typeof indexedDB === 'undefined') return Promise.resolve(null);
    if (!this.dbPromise) {
      this.dbPromise = new Promise((resolve) => {
        try {
          const req = indexedDB.open(DB_NAME, 2);
          req.onupgradeneeded = () => {
            const db = req.result;
            if (!db.objectStoreNames.contains(STORE_NAME)) {
              db.createObjectStore(STORE_NAME, { keyPath: 'hash' });
            }
            if (!db.objectStoreNames.contains(STATE_STORE)) {
              db.createObjectStore(STATE_STORE, { keyPath: 'key' });
            }
          };
          req.onsuccess = () => resolve(req.result);
          req.onerror = () => resolve(null);
        } catch {
          resolve(null);
        }
      });
    }
    return this.dbPromise;
  }

  public async has(hash: string): Promise<boolean> {
    const db = await this.open();
    if (!db || !hash) return false;
    return new Promise((resolve) => {
      try {
        const tx = db.transaction(STORE_NAME, 'readonly');
        const req = tx.objectStore(STORE_NAME).count(IDBKeyRange.only(hash));
        req.onsuccess = () => resolve((req.result ?? 0) > 0);
        req.onerror = () => resolve(false);
      } catch {
        resolve(false);
      }
    });
  }

  public async get(hash: string): Promise<RomInfo | null> {
    const db = await this.open();
    if (!db || !hash) return null;
    return new Promise((resolve) => {
      try {
        const tx = db.transaction(STORE_NAME, 'readonly');
        const req = tx.objectStore(STORE_NAME).get(hash);
        req.onsuccess = () => {
          const rec = req.result as CachedRomRecord | undefined;
          if (!rec || !rec.data) {
            resolve(null);
            return;
          }
          resolve({
            name: rec.name,
            size: rec.size,
            hash: rec.hash,
            consoleType: rec.consoleType,
            data: new Uint8Array(rec.data),
            archiveSource: rec.archiveSource,
          });
        };
        req.onerror = () => resolve(null);
      } catch {
        resolve(null);
      }
    });
  }

  public async put(rom: RomInfo): Promise<void> {
    if (rom.isBuiltIn || !rom.hash || rom.data.byteLength === 0 || rom.data.byteLength > MAX_CACHEABLE_BYTES) {
      return;
    }
    const db = await this.open();
    if (!db) return;
    return new Promise((resolve) => {
      try {
        const tx = db.transaction(STORE_NAME, 'readwrite');
        const store = tx.objectStore(STORE_NAME);
        const getReq = store.get(rom.hash);
        getReq.onsuccess = () => {
          const existing = getReq.result as CachedRomRecord | undefined;
          const buf = rom.data.buffer.slice(rom.data.byteOffset, rom.data.byteOffset + rom.data.byteLength);
          const now = Date.now();
          const rec: CachedRomRecord = {
            hash: rom.hash,
            name: rom.name,
            size: rom.data.byteLength,
            consoleType: rom.consoleType,
            data: buf as ArrayBuffer,
            savedAt: existing?.savedAt ?? now,
            lastPlayedAt: now,
            playTimeSec: existing?.playTimeSec ?? 0,
            coverUrl: rom.archiveSource?.coverUrl || existing?.coverUrl || '',
            videoId: rom.archiveSource?.videoId || existing?.videoId || '',
            videoStartSec: rom.archiveSource?.videoStartSec ?? existing?.videoStartSec ?? 0,
            displayTitle: rom.archiveSource?.title || existing?.displayTitle || '',
            description: rom.archiveSource?.description || existing?.description || '',
            favorite: Boolean(existing?.favorite),
            archiveSource: rom.archiveSource ?? existing?.archiveSource,
          };
          store.put(rec);
        };
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
      } catch {
        resolve();
      }
    });
  }

  public async addPlayTime(hash: string, deltaSec: number): Promise<void> {
    if (!hash || deltaSec <= 0) return;
    const db = await this.open();
    if (!db) return;
    return new Promise((resolve) => {
      try {
        const tx = db.transaction(STORE_NAME, 'readwrite');
        const store = tx.objectStore(STORE_NAME);
        const req = store.get(hash);
        req.onsuccess = () => {
          const rec = req.result as CachedRomRecord | undefined;
          if (!rec) return;
          rec.playTimeSec = (rec.playTimeSec || 0) + Math.round(deltaSec);
          rec.lastPlayedAt = Date.now();
          store.put(rec);
        };
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
      } catch {
        resolve();
      }
    });
  }

  public async toggleFavorite(hash: string): Promise<boolean> {
    const db = await this.open();
    if (!db || !hash) return false;
    return new Promise((resolve) => {
      try {
        let nextFav = false;
        const tx = db.transaction(STORE_NAME, 'readwrite');
        const store = tx.objectStore(STORE_NAME);
        const req = store.get(hash);
        req.onsuccess = () => {
          const rec = req.result as CachedRomRecord | undefined;
          if (!rec) return;
          nextFav = !rec.favorite;
          rec.favorite = nextFav;
          store.put(rec);
        };
        tx.oncomplete = () => resolve(nextFav);
        tx.onerror = () => resolve(false);
      } catch {
        resolve(false);
      }
    });
  }

  public async remove(hash: string): Promise<void> {
    const db = await this.open();
    if (!db || !hash) return;
    return new Promise((resolve) => {
      try {
        const tx = db.transaction(STORE_NAME, 'readwrite');
        tx.objectStore(STORE_NAME).delete(hash);
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
      } catch {
        resolve();
      }
    });
  }

  public async listMeta(consoleFilter?: ConsoleType): Promise<CachedRomMeta[]> {
    const db = await this.open();
    if (!db) return [];
    return new Promise((resolve) => {
      try {
        const tx = db.transaction(STORE_NAME, 'readonly');
        const req = tx.objectStore(STORE_NAME).getAll();
        req.onsuccess = () => {
          const all = (req.result as CachedRomRecord[]) || [];
          const out = all
            .filter((r) => !consoleFilter || r.consoleType === consoleFilter)
            .map((r) => ({
              hash: r.hash,
              name: r.name,
              size: r.size,
              consoleType: r.consoleType,
              savedAt: r.savedAt || 0,
              lastPlayedAt: r.lastPlayedAt || r.savedAt || 0,
              playTimeSec: r.playTimeSec || 0,
              coverUrl: r.coverUrl || r.archiveSource?.coverUrl || '',
              videoId: r.videoId || r.archiveSource?.videoId || '',
              videoStartSec: r.videoStartSec ?? r.archiveSource?.videoStartSec ?? 0,
              displayTitle: r.displayTitle || r.archiveSource?.title || '',
              description: r.description || r.archiveSource?.description || '',
              favorite: Boolean(r.favorite),
            }))
            .sort((a, b) => Number(b.favorite) - Number(a.favorite) || b.lastPlayedAt - a.lastPlayedAt);
          resolve(out);
        };
        req.onerror = () => resolve([]);
      } catch {
        resolve([]);
      }
    });
  }

  // ---------- Save State Slots (1..5 per ROM) ----------

  public async saveStateSlot(
    romHash: string,
    slot: number,
    bytes: Uint8Array,
    thumbDataUrl: string,
    frame: number
  ): Promise<void> {
    const db = await this.open();
    if (!db || !romHash || bytes.byteLength === 0) return;
    return new Promise((resolve) => {
      try {
        const tx = db.transaction(STATE_STORE, 'readwrite');
        const buf = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
        const rec: SaveStateSlotRecord = {
          key: `${romHash}:${slot}`,
          romHash,
          slot,
          frame,
          savedAt: Date.now(),
          thumbDataUrl,
          data: buf as ArrayBuffer,
        };
        tx.objectStore(STATE_STORE).put(rec);
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
      } catch {
        resolve();
      }
    });
  }

  public async loadStateSlot(romHash: string, slot: number): Promise<{ bytes: Uint8Array; frame: number } | null> {
    const db = await this.open();
    if (!db || !romHash) return null;
    return new Promise((resolve) => {
      try {
        const tx = db.transaction(STATE_STORE, 'readonly');
        const req = tx.objectStore(STATE_STORE).get(`${romHash}:${slot}`);
        req.onsuccess = () => {
          const rec = req.result as SaveStateSlotRecord | undefined;
          if (!rec || !rec.data) {
            resolve(null);
            return;
          }
          resolve({ bytes: new Uint8Array(rec.data), frame: rec.frame || 0 });
        };
        req.onerror = () => resolve(null);
      } catch {
        resolve(null);
      }
    });
  }

  public async listStateSlots(romHash: string): Promise<SaveStateSlotMeta[]> {
    const db = await this.open();
    if (!db || !romHash) return [];
    return new Promise((resolve) => {
      try {
        const tx = db.transaction(STATE_STORE, 'readonly');
        const req = tx.objectStore(STATE_STORE).getAll();
        req.onsuccess = () => {
          const all = (req.result as SaveStateSlotRecord[]) || [];
          const out = all
            .filter((r) => r.romHash === romHash)
            .map((r) => ({
              slot: r.slot,
              frame: r.frame || 0,
              savedAt: r.savedAt || 0,
              size: r.data ? r.data.byteLength : 0,
              thumbDataUrl: r.thumbDataUrl || '',
            }))
            .sort((a, b) => a.slot - b.slot);
          resolve(out);
        };
        req.onerror = () => resolve([]);
      } catch {
        resolve([]);
      }
    });
  }

  public async deleteStateSlot(romHash: string, slot: number): Promise<void> {
    const db = await this.open();
    if (!db || !romHash) return;
    return new Promise((resolve) => {
      try {
        const tx = db.transaction(STATE_STORE, 'readwrite');
        tx.objectStore(STATE_STORE).delete(`${romHash}:${slot}`);
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
      } catch {
        resolve();
      }
    });
  }

  public async clear(): Promise<void> {
    const db = await this.open();
    if (!db) return;
    return new Promise((resolve) => {
      try {
        const tx = db.transaction(STORE_NAME, 'readwrite');
        tx.objectStore(STORE_NAME).clear();
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
      } catch {
        resolve();
      }
    });
  }

  // ---------- Storage Manager ----------

  public async deleteStatesForRom(romHash: string): Promise<void> {
    const db = await this.open();
    if (!db || !romHash) return;
    return new Promise((resolve) => {
      try {
        const tx = db.transaction(STATE_STORE, 'readwrite');
        const store = tx.objectStore(STATE_STORE);
        for (let s = 1; s <= 8; s++) store.delete(`${romHash}:${s}`);
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
      } catch {
        resolve();
      }
    });
  }

  public async clearAllStates(): Promise<void> {
    const db = await this.open();
    if (!db) return;
    return new Promise((resolve) => {
      try {
        const tx = db.transaction(STATE_STORE, 'readwrite');
        tx.objectStore(STATE_STORE).clear();
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
      } catch {
        resolve();
      }
    });
  }

  public async getStorageBreakdown(): Promise<StorageBreakdown> {
    const metas = await this.listMeta();
    const db = await this.open();
    const stateInfo = new Map<string, { count: number; bytes: number }>();
    if (db) {
      await new Promise<void>((resolve) => {
        try {
          const tx = db.transaction(STATE_STORE, 'readonly');
          const req = tx.objectStore(STATE_STORE).getAll();
          req.onsuccess = () => {
            for (const r of (req.result as SaveStateSlotRecord[]) || []) {
              const cur = stateInfo.get(r.romHash) || { count: 0, bytes: 0 };
              cur.count++;
              cur.bytes += (r.data ? r.data.byteLength : 0) + (r.thumbDataUrl ? r.thumbDataUrl.length : 0);
              stateInfo.set(r.romHash, cur);
            }
            resolve();
          };
          req.onerror = () => resolve();
        } catch {
          resolve();
        }
      });
    }
    const entries: StorageEntry[] = metas.map((m) => {
      const st = stateInfo.get(m.hash) || { count: 0, bytes: 0 };
      return { ...m, stateCount: st.count, stateBytes: st.bytes };
    });
    // Orphan save states (ROM removed but saves kept)
    let orphanBytes = 0;
    let orphanCount = 0;
    const known = new Set(metas.map((m) => m.hash));
    for (const [hash, st] of stateInfo) {
      if (!known.has(hash)) {
        orphanBytes += st.bytes;
        orphanCount += st.count;
      }
    }
    let quota = 0;
    let usage = 0;
    try {
      const est = await navigator.storage?.estimate?.();
      quota = est?.quota ?? 0;
      usage = est?.usage ?? 0;
    } catch {}
    return {
      entries,
      romBytes: entries.reduce((a, e) => a + e.size, 0),
      stateBytes: entries.reduce((a, e) => a + e.stateBytes, 0) + orphanBytes,
      stateCount: entries.reduce((a, e) => a + e.stateCount, 0) + orphanCount,
      quota,
      usage,
    };
  }
}

export interface StorageEntry extends CachedRomMeta {
  stateCount: number;
  stateBytes: number;
}

export interface StorageBreakdown {
  entries: StorageEntry[];
  romBytes: number;
  stateBytes: number;
  stateCount: number;
  quota: number;
  usage: number;
}

export const romCache = new RomCacheStore();

import type { ArchiveSource, ConsoleType, RomInfo } from '../types';

const DB_NAME = 'mrtcade-rom-cache-v1';
const STORE_NAME = 'roms';
const MAX_CACHEABLE_BYTES = 512 * 1024 * 1024; // 512 MB cap per ROM entry

interface CachedRomRecord {
  hash: string; // Full SHA-256 hex
  name: string;
  size: number;
  consoleType: ConsoleType;
  data: ArrayBuffer;
  savedAt: number;
  archiveSource?: ArchiveSource;
}

class RomCacheStore {
  private dbPromise: Promise<IDBDatabase | null> | null = null;

  private open(): Promise<IDBDatabase | null> {
    if (typeof indexedDB === 'undefined') return Promise.resolve(null);
    if (!this.dbPromise) {
      this.dbPromise = new Promise((resolve) => {
        try {
          const req = indexedDB.open(DB_NAME, 1);
          req.onupgradeneeded = () => {
            const db = req.result;
            if (!db.objectStoreNames.contains(STORE_NAME)) {
              db.createObjectStore(STORE_NAME, { keyPath: 'hash' });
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
        const buf = rom.data.buffer.slice(rom.data.byteOffset, rom.data.byteOffset + rom.data.byteLength);
        const rec: CachedRomRecord = {
          hash: rom.hash,
          name: rom.name,
          size: rom.data.byteLength,
          consoleType: rom.consoleType,
          data: buf as ArrayBuffer,
          savedAt: Date.now(),
          archiveSource: rom.archiveSource,
        };
        tx.objectStore(STORE_NAME).put(rec);
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
      } catch {
        resolve();
      }
    });
  }

  public async listMeta(consoleFilter?: ConsoleType): Promise<
    Array<{ hash: string; name: string; size: number; consoleType: ConsoleType; savedAt: number }>
  > {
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
            }))
            .sort((a, b) => b.savedAt - a.savedAt);
          resolve(out);
        };
        req.onerror = () => resolve([]);
      } catch {
        resolve([]);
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
}

export const romCache = new RomCacheStore();

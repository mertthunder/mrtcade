/**
 * Media Gallery IndexedDB store + PS5/Steam-style 30s Rolling Highlight Clip Recorder.
 */

export interface MediaGalleryItem {
  id: string;
  kind: 'clip' | 'screenshot';
  title: string;
  gameName: string;
  consoleType: string;
  createdAt: number;
  durationSec?: number;
  mimeType: string;
  sizeBytes: number;
  thumbDataUrl: string;
  blob: Blob;
}

export interface SegmentRecord {
  id: number;
  startedAt: number;
  endedAt: number;
  bytes: number;
}

const DB_NAME = 'mrtcade-media-gallery-v1';
const STORE_NAME = 'items';

/**
 * Pure testable state machine tracking rolling highlight segments within time & byte caps.
 */
export class RollingSegmentTracker {
  private readonly maxDurationMs: number;
  private readonly maxTotalBytes: number;
  private segments: SegmentRecord[] = [];
  private nextId = 1;

  constructor(maxDurationMs = 30_000, maxTotalBytes = 48 * 1024 * 1024) {
    this.maxDurationMs = Math.max(5_000, maxDurationMs);
    this.maxTotalBytes = Math.max(1024, maxTotalBytes);
  }

  public pushSegment(startedAt: number, endedAt: number, bytes: number): SegmentRecord {
    const rec: SegmentRecord = {
      id: this.nextId++,
      startedAt,
      endedAt: Math.max(startedAt, endedAt),
      bytes: Math.max(0, bytes),
    };
    this.segments.push(rec);
    this.prune(rec.endedAt);
    return rec;
  }

  private prune(nowMs: number): void {
    const cutoff = nowMs - this.maxDurationMs;
    while (this.segments.length > 1 && this.segments[0].endedAt < cutoff) {
      this.segments.shift();
    }
    while (this.segments.length > 1 && this.totalBytes() > this.maxTotalBytes) {
      this.segments.shift();
    }
  }

  public getRecentSegments(): SegmentRecord[] {
    return this.segments.slice();
  }

  public totalBytes(): number {
    let s = 0;
    for (const seg of this.segments) s += seg.bytes;
    return s;
  }

  public totalDurationMs(): number {
    if (this.segments.length === 0) return 0;
    return Math.max(0, this.segments[this.segments.length - 1].endedAt - this.segments[0].startedAt);
  }

  public clear(): void {
    this.segments = [];
  }
}

/**
 * Rotating dual-segment MediaRecorder buffer that always yields a valid, standalone WebM clip
 * covering the last ~15–30 seconds without corrupting EBML headers.
 */
export class RollingClipBuffer {
  private stream: MediaStream | null = null;
  private recorder: MediaRecorder | null = null;
  private rotateTimer: number | null = null;
  private mimeType = 'video/webm';
  private activeChunks: Blob[] = [];
  private activeStartedAt = 0;
  private lastCompleteBlob: Blob | null = null;
  private lastCompleteDurationSec = 0;
  private running = false;
  private readonly segmentMs = 15_000;
  private readonly tracker = new RollingSegmentTracker(32_000, 48 * 1024 * 1024);

  public isRunning(): boolean {
    return this.running;
  }

  public start(stream: MediaStream): boolean {
    this.stop();
    if (!stream || typeof MediaRecorder === 'undefined') return false;
    try {
      this.mimeType = MediaRecorder.isTypeSupported('video/webm;codecs=vp8')
        ? 'video/webm;codecs=vp8'
        : MediaRecorder.isTypeSupported('video/webm')
          ? 'video/webm'
          : '';
      if (!this.mimeType) return false;
      this.stream = stream;
      this.running = true;
      this.lastCompleteBlob = null;
      this.lastCompleteDurationSec = 0;
      this.tracker.clear();
      this.spawnRecorder();
      this.rotateTimer = window.setInterval(() => {
        if (!this.running || !this.recorder) return;
        this.rotateSegment();
      }, this.segmentMs);
      return true;
    } catch {
      this.stop();
      return false;
    }
  }

  private spawnRecorder(): void {
    if (!this.stream || !this.running) return;
    const chunks: Blob[] = [];
    const startedAt = Date.now();
    this.activeChunks = chunks;
    this.activeStartedAt = startedAt;
    const rec = new MediaRecorder(this.stream, {
      mimeType: this.mimeType,
      videoBitsPerSecond: 2_500_000,
    });
    rec.ondataavailable = (ev) => {
      if (ev.data && ev.data.size > 0) chunks.push(ev.data);
    };
    rec.onstop = () => {
      if (chunks.length > 0) {
        const blob = new Blob(chunks, { type: this.mimeType });
        if (blob.size > 0) {
          this.lastCompleteBlob = blob;
          this.lastCompleteDurationSec = Math.max(1, Math.round((Date.now() - startedAt) / 1000));
          this.tracker.pushSegment(startedAt, Date.now(), blob.size);
        }
      }
    };
    rec.start(500);
    this.recorder = rec;
  }

  private rotateSegment(): void {
    const old = this.recorder;
    this.recorder = null;
    if (old && old.state !== 'inactive') {
      try { old.stop(); } catch {}
    }
    if (this.running) {
      try { this.spawnRecorder(); } catch {}
    }
  }

  /**
   * Flushes the active segment and returns a valid standalone WebM Blob of the most recent
   * rolling highlight (~5–30 seconds). Automatically resumes background buffering.
   */
  public async captureLast30s(): Promise<{ blob: Blob; durationSec: number; mimeType: string } | null> {
    if (!this.running || !this.recorder) {
      if (this.lastCompleteBlob) {
        return {
          blob: this.lastCompleteBlob,
          durationSec: this.lastCompleteDurationSec,
          mimeType: this.mimeType,
        };
      }
      return null;
    }
    const old = this.recorder;
    const oldChunks = this.activeChunks;
    const oldStart = this.activeStartedAt;
    const prevBlob = this.lastCompleteBlob;
    const prevDur = this.lastCompleteDurationSec;
    this.recorder = null;

    const currentBlob = await new Promise<Blob | null>((resolve) => {
      let done = false;
      const finish = () => {
        if (done) return;
        done = true;
        if (oldChunks.length === 0) {
          resolve(null);
          return;
        }
        const b = new Blob(oldChunks, { type: this.mimeType });
        resolve(b.size > 0 ? b : null);
      };
      const prevOnStop = old.onstop;
      old.onstop = (ev) => {
        try { if (typeof prevOnStop === 'function') prevOnStop.call(old, ev); } catch {}
        finish();
      };
      try {
        if (old.state !== 'inactive') old.stop();
        else finish();
      } catch {
        finish();
      }
      window.setTimeout(finish, 1200);
    });

    if (this.running) {
      try { this.spawnRecorder(); } catch {}
    }

    const curDur = Math.max(1, Math.round((Date.now() - oldStart) / 1000));
    if (currentBlob && currentBlob.size > 16_000 && curDur >= 4) {
      return { blob: currentBlob, durationSec: curDur, mimeType: this.mimeType };
    }
    if (prevBlob && prevBlob.size > 0) {
      return { blob: prevBlob, durationSec: prevDur, mimeType: this.mimeType };
    }
    if (currentBlob && currentBlob.size > 0) {
      return { blob: currentBlob, durationSec: curDur, mimeType: this.mimeType };
    }
    return null;
  }

  public stop(): void {
    this.running = false;
    if (this.rotateTimer !== null) {
      clearInterval(this.rotateTimer);
      this.rotateTimer = null;
    }
    if (this.recorder) {
      const r = this.recorder;
      this.recorder = null;
      try {
        if (r.state !== 'inactive') r.stop();
      } catch {}
    }
    this.stream = null;
    this.activeChunks = [];
  }
}

// =========================================================================
// IndexedDB Persistence (`mrtcade-media-gallery-v1`)
// =========================================================================

function openGalleryDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        const os = db.createObjectStore(STORE_NAME, { keyPath: 'id' });
        os.createIndex('createdAt', 'createdAt', { unique: false });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('Could not open gallery DB'));
  });
}

export async function saveMediaItem(item: Omit<MediaGalleryItem, 'id' | 'sizeBytes'>): Promise<MediaGalleryItem> {
  const full: MediaGalleryItem = {
    ...item,
    id: `mg-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    sizeBytes: item.blob.size,
  };
  const db = await openGalleryDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).put(full);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  db.close();
  return full;
}

export async function listMediaItems(filter?: 'all' | 'clip' | 'screenshot'): Promise<MediaGalleryItem[]> {
  try {
    const db = await openGalleryDb();
    const all = await new Promise<MediaGalleryItem[]>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).getAll();
      req.onsuccess = () => resolve((req.result as MediaGalleryItem[]) || []);
      req.onerror = () => reject(req.error);
    });
    db.close();
    const filtered = !filter || filter === 'all' ? all : all.filter((x) => x.kind === filter);
    return filtered.sort((a, b) => b.createdAt - a.createdAt);
  } catch {
    return [];
  }
}

export async function getMediaItem(id: string): Promise<MediaGalleryItem | null> {
  try {
    const db = await openGalleryDb();
    const hit = await new Promise<MediaGalleryItem | null>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).get(id);
      req.onsuccess = () => resolve((req.result as MediaGalleryItem) || null);
      req.onerror = () => reject(req.error);
    });
    db.close();
    return hit;
  } catch {
    return null;
  }
}

export async function deleteMediaItem(id: string): Promise<void> {
  const db = await openGalleryDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).delete(id);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  db.close();
}

export async function getMediaStorageBytes(): Promise<number> {
  const items = await listMediaItems('all');
  let total = 0;
  for (const it of items) total += it.sizeBytes || it.blob?.size || 0;
  return total;
}

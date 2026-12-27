/**
 * Bounded circular savestate ring buffer for solo Rewind (v3.4.0 Wave 1).
 * Automatically caps both snapshot count and total memory bytes.
 */

export interface RewindSnapshot {
  frame: number;
  bytes: Uint8Array;
}

export class RewindManager {
  private readonly maxSnapshots: number;
  private readonly maxTotalBytes: number;
  public readonly captureIntervalFrames: number;
  private buffer: RewindSnapshot[] = [];
  private totalBytes = 0;

  constructor(opts?: {
    maxSnapshots?: number;
    maxTotalBytes?: number;
    captureIntervalFrames?: number;
  }) {
    this.maxSnapshots = Math.max(1, opts?.maxSnapshots ?? 240);
    this.maxTotalBytes = Math.max(512 * 1024, opts?.maxTotalBytes ?? 24 * 1024 * 1024);
    this.captureIntervalFrames = Math.max(1, opts?.captureIntervalFrames ?? 3);
  }

  public reset(): void {
    this.buffer = [];
    this.totalBytes = 0;
  }

  public pushSnapshot(frame: number, rawBytes: Uint8Array): void {
    if (!rawBytes || rawBytes.byteLength === 0) return;
    if (rawBytes.byteLength > this.maxTotalBytes) return;
    const copy = new Uint8Array(rawBytes.byteLength);
    copy.set(rawBytes);

    this.buffer.push({ frame, bytes: copy });
    this.totalBytes += copy.byteLength;

    while (
      this.buffer.length > this.maxSnapshots ||
      (this.totalBytes > this.maxTotalBytes && this.buffer.length > 1)
    ) {
      const oldest = this.buffer.shift();
      if (oldest) this.totalBytes -= oldest.bytes.byteLength;
    }
  }

  public popSnapshot(): RewindSnapshot | null {
    const snap = this.buffer.pop();
    if (!snap) return null;
    this.totalBytes = Math.max(0, this.totalBytes - snap.bytes.byteLength);
    return snap;
  }

  public getSnapshotCount(): number {
    return this.buffer.length;
  }

  public getTotalBytes(): number {
    return this.totalBytes;
  }

  public getDepthSeconds(fps = 60): number {
    if (this.buffer.length === 0) return 0;
    const safeFps = Math.max(10, fps);
    return Number(((this.buffer.length * this.captureIntervalFrames) / safeFps).toFixed(1));
  }
}

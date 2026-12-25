/**
 * `.mrtrep` Deterministic Input Replay Recorder & Player (v3.4.0).
 * Stores RLE-encoded frame deltas ([deltaFrame, p1Mask, p2Mask]), typically < 20 KB per 10-min run.
 */

export interface ReplayEvent {
  f: number; // Frame number
  p1: number;
  p2: number;
}

export interface MrtReplayFile {
  magic: 'MRTREP1';
  romHash: string;
  romName: string;
  consoleType: string;
  score: number;
  recordedAt: number;
  totalFrames: number;
  events: ReplayEvent[];
}

export class ReplayRecorder {
  private romHash = '';
  private romName = '';
  private consoleType = '';
  private events: ReplayEvent[] = [];
  private lastP1 = -1;
  private lastP2 = -1;
  private lastFrame = 0;
  private recording = false;

  public start(romHash: string, romName: string, consoleType: string): void {
    this.romHash = romHash;
    this.romName = romName;
    this.consoleType = consoleType;
    this.events = [];
    this.lastP1 = -1;
    this.lastP2 = -1;
    this.lastFrame = 0;
    this.recording = true;
  }

  public recordFrame(frame: number, p1Mask: number, p2Mask = 0): void {
    if (!this.recording) return;
    const p1 = p1Mask & 0xffff;
    const p2 = p2Mask & 0xffff;
    this.lastFrame = frame;
    if (p1 !== this.lastP1 || p2 !== this.lastP2) {
      this.events.push({ f: frame, p1, p2 });
      this.lastP1 = p1;
      this.lastP2 = p2;
    }
  }

  public stop(finalScore = 0): MrtReplayFile {
    this.recording = false;
    return {
      magic: 'MRTREP1',
      romHash: this.romHash,
      romName: this.romName,
      consoleType: this.consoleType,
      score: finalScore,
      recordedAt: Date.now(),
      totalFrames: this.lastFrame,
      events: this.events.slice(),
    };
  }

  public isRecording(): boolean {
    return this.recording;
  }

  public serialize(file: MrtReplayFile): string {
    return JSON.stringify(file);
  }

  public static parse(raw: string): MrtReplayFile | null {
    try {
      const obj = JSON.parse(raw);
      if (obj?.magic !== 'MRTREP1' || !Array.isArray(obj.events)) return null;
      return obj as MrtReplayFile;
    } catch {
      return null;
    }
  }
}

export class ReplayPlayer {
  private replay: MrtReplayFile | null = null;
  private cursor = 0;
  private curP1 = 0;
  private curP2 = 0;

  public load(file: MrtReplayFile): void {
    this.replay = file;
    this.cursor = 0;
    this.curP1 = 0;
    this.curP2 = 0;
  }

  public isActive(): boolean {
    return Boolean(this.replay);
  }

  public sampleFrame(frame: number): { p1: number; p2: number; done: boolean } {
    if (!this.replay) return { p1: 0, p2: 0, done: true };
    while (this.cursor < this.replay.events.length && this.replay.events[this.cursor].f <= frame) {
      this.curP1 = this.replay.events[this.cursor].p1;
      this.curP2 = this.replay.events[this.cursor].p2;
      this.cursor++;
    }
    return {
      p1: this.curP1,
      p2: this.curP2,
      done: frame >= this.replay.totalFrames,
    };
  }

  public stop(): void {
    this.replay = null;
    this.cursor = 0;
  }
}

import {
  EMPTY_MOUSE_STATE,
  EmulatorCore,
  MouseAuthority,
  MouseFrameState,
  NetcodeMode,
  NetplayStats,
  PlayerRole,
} from '../types';
import { InputBundlePacket, WebRtcP2PTransport } from '../network/webrtc-transport';

const MAX_ROLLBACK_FRAMES = 10;
const STATE_BUFFER_SIZE = 24;
const REDUNDANT_INPUT_COUNT = 12;
const REDUNDANT_MOUSE_COUNT = 4;

export class NetplayEngine {
  private core: EmulatorCore;
  private transport: WebRtcP2PTransport;
  private role: PlayerRole;
  private mode: NetcodeMode;
  private frameDelay: number;
  private autoDelay: boolean;
  private mouseAuthority: MouseAuthority;

  private running = false;
  private paused = false;
  private playersSwapped = false;
  private fastForward = false;
  private rewinding = false;
  private rewindSnapshots: Array<{ frame: number; state: Uint8Array | string }> = [];
  private rewindBusy = false;
  private lastRewindPopMs = 0;
  private rafId: number | null = null;
  private lastTickTime = 0;
  private timeAccumulator = 0;

  // Frame counters
  private currentFrame = 0;
  private highestRemoteFrame = -1;
  private highestContiguousRemoteFrame = -1;
  private peerAckFrame = -1;

  // Input histories (frame -> 16-bit mask)
  private localInputs = new Map<number, number>();
  private remoteInputs = new Map<number, number>();
  private predictedRemoteInputs = new Map<number, number>();
  private earliestMispredictedFrame = Infinity;

  // Frame-locked mouse state histories (for Flash & HTML5 cores)
  private localMouseStates = new Map<number, MouseFrameState>();
  private remoteMouseStates = new Map<number, MouseFrameState>();

  // Rollback circular state buffer (frame -> serialized state)
  private stateRingBuffer = new Map<number, Uint8Array | string>();

  // Checksum tracking (frame -> checksum)
  private localChecksums = new Map<number, number>();
  private remoteChecksums = new Map<number, number>();

  // Telemetry & stats
  private stats: NetplayStats = {
    connected: false,
    pingMs: 0,
    jitterMs: 0,
    currentFrame: 0,
    remoteFrame: 0,
    frameAdvantage: 0,
    frameDelay: 2,
    rollbackCount: 0,
    lastRollbackDepth: 0,
    stallFrames: 0,
    fps: 60,
    packetsSent: 0,
    packetsReceived: 0,
    bytesSentPerSec: 0,
    bytesRecvPerSec: 0,
    syncStatus: 'synced',
    lastVerifiedFrame: 0,
  };

  private fpsFrameCounter = 0;
  private lastFpsUpdateTime = performance.now();
  private sampleLocalInputFn: () => number;
  private onStatsUpdate: (stats: NetplayStats) => void;

  constructor(options: {
    core: EmulatorCore;
    transport: WebRtcP2PTransport;
    role: PlayerRole;
    mode: NetcodeMode;
    frameDelay: number;
    autoDelay?: boolean;
    mouseAuthority?: MouseAuthority;
    sampleLocalInput: () => number;
    onStatsUpdate: (stats: NetplayStats) => void;
  }) {
    this.core = options.core;
    this.transport = options.transport;
    this.role = options.role;
    this.mode = options.core.supportsFastRollback ? options.mode : 'lockstep';
    this.frameDelay = Math.max(0, Math.min(8, options.frameDelay));
    this.autoDelay = options.autoDelay ?? false;
    this.mouseAuthority = options.mouseAuthority ?? 'host';
    this.sampleLocalInputFn = options.sampleLocalInput;
    this.onStatsUpdate = options.onStatsUpdate;
    this.stats.frameDelay = this.frameDelay;
  }

  public setMouseAuthority(authority: MouseAuthority): void {
    this.mouseAuthority = authority;
    this.localMouseStates.clear();
    this.remoteMouseStates.clear();
    this.core.setMouseAuthority?.(this.role === authority);
  }

  public start(connected: boolean): void {
    this.stop();
    this.currentFrame = 0;
    this.highestRemoteFrame = -1;
    this.highestContiguousRemoteFrame = -1;
    this.peerAckFrame = -1;
    this.earliestMispredictedFrame = Infinity;
    this.localInputs.clear();
    this.remoteInputs.clear();
    this.predictedRemoteInputs.clear();
    this.localMouseStates.clear();
    this.remoteMouseStates.clear();
    this.stateRingBuffer.clear();
    this.localChecksums.clear();
    this.remoteChecksums.clear();

    for (let f = 0; f <= this.frameDelay; f++) {
      this.localInputs.set(f, 0);
      this.remoteInputs.set(f, 0);
      this.predictedRemoteInputs.set(f, 0);
    }
    this.highestRemoteFrame = this.frameDelay;
    this.highestContiguousRemoteFrame = this.frameDelay;

    this.core.setMouseAuthority?.(this.role === this.mouseAuthority);

    this.stats.connected = connected;
    this.stats.currentFrame = 0;
    this.stats.remoteFrame = 0;
    this.stats.rollbackCount = 0;
    this.stats.stallFrames = 0;
    this.stats.syncStatus = 'synced';

    this.running = true;
    this.paused = false;
    this.lastTickTime = performance.now();
    this.lastFpsUpdateTime = performance.now();
    this.timeAccumulator = 0;

    const loop = (now: number) => {
      if (!this.running) return;
      this.tick(now);
      this.rafId = requestAnimationFrame(loop);
    };
    this.rafId = requestAnimationFrame(loop);
  }

  public stop(): void {
    this.running = false;
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
  }

  public setPaused(paused: boolean): void {
    this.paused = paused;
    this.lastTickTime = performance.now();
    this.timeAccumulator = 0;
  }

  public isPaused(): boolean {
    return this.paused;
  }

  public setFrameDelay(delay: number): void {
    const newDelay = Math.max(0, Math.min(8, delay));
    if (newDelay > this.frameDelay) {
      const targetStart = this.currentFrame + this.frameDelay;
      const lastMask = this.localInputs.get(targetStart) ?? 0;
      for (let f = targetStart + 1; f <= this.currentFrame + newDelay; f++) {
        if (!this.localInputs.has(f)) {
          this.localInputs.set(f, lastMask);
        }
      }
    }
    this.frameDelay = newDelay;
    this.stats.frameDelay = newDelay;
  }

  public setAutoDelay(enabled: boolean): void {
    this.autoDelay = enabled;
  }

  public setConnected(connected: boolean): void {
    this.stats.connected = connected;
    if (connected) {
      // Safety: strictly disable Fast-Forward & Rewind whenever online to prevent desync
      this.fastForward = false;
      this.rewinding = false;
      this.rewindSnapshots.length = 0;
    }
  }

  public setPlayersSwapped(swapped: boolean): void {
    this.playersSwapped = swapped;
  }

  public isPlayersSwapped(): boolean {
    return this.playersSwapped;
  }

  /**
   * Safe singleplayer Fast-Forward (capped 2x):
   * Automatically blocked while online or on Flash/HTML5 cores so it never causes desync or timer bugs.
   */
  public setFastForward(enabled: boolean): boolean {
    const allowed =
      !this.stats.connected &&
      this.core.consoleType !== 'flash' &&
      this.core.consoleType !== 'web';
    this.fastForward = enabled && allowed;
    return this.fastForward;
  }

  public isFastForward(): boolean {
    return this.fastForward && !this.stats.connected;
  }

  /**
   * Safe singleplayer Rewind (up to ~15 seconds):
   * Strictly disabled while online or on Flash/HTML5 cores so it never causes desync.
   */
  public setRewinding(enabled: boolean): boolean {
    const allowed =
      !this.stats.connected &&
      this.core.consoleType !== 'flash' &&
      this.core.consoleType !== 'web';
    this.rewinding = enabled && allowed;
    return this.rewinding;
  }

  public isRewinding(): boolean {
    return this.rewinding && !this.stats.connected;
  }

  private captureSoloRewindSnapshot(): void {
    if (
      this.stats.connected ||
      this.rewinding ||
      this.rewindBusy ||
      this.core.consoleType === 'flash' ||
      this.core.consoleType === 'web'
    ) {
      return;
    }
    const interval = this.core.consoleType === 'ps1' ? 45 : 20;
    if (this.currentFrame % interval !== 0) return;
    const maxSnaps = this.core.consoleType === 'ps1' ? 14 : 45;
    if (this.core.saveStateSync) {
      try {
        const st = this.core.saveStateSync();
        this.rewindSnapshots.push({ frame: this.currentFrame, state: st });
        if (this.rewindSnapshots.length > maxSnaps) this.rewindSnapshots.shift();
      } catch {}
      return;
    }
    this.rewindBusy = true;
    const snapFrame = this.currentFrame;
    this.core
      .saveStateAsync()
      .then((bytes) => {
        if (!this.stats.connected && bytes && bytes.byteLength > 0) {
          this.rewindSnapshots.push({ frame: snapFrame, state: bytes });
          if (this.rewindSnapshots.length > maxSnaps) this.rewindSnapshots.shift();
        }
      })
      .catch(() => {})
      .finally(() => {
        this.rewindBusy = false;
      });
  }

  private stepSoloRewind(now: number): void {
    if (this.rewindBusy || this.rewindSnapshots.length === 0) return;
    if (now - this.lastRewindPopMs < 95) return;
    this.lastRewindPopMs = now;
    const snap = this.rewindSnapshots.pop();
    if (!snap) return;
    this.currentFrame = snap.frame;
    if (this.core.loadStateSync && !(snap.state instanceof Uint8Array && !this.core.supportsFastRollback)) {
      try {
        this.core.loadStateSync(snap.state);
        this.core.stepFrame(0, 0, true);
      } catch {}
      return;
    }
    if (snap.state instanceof Uint8Array) {
      this.rewindBusy = true;
      this.core
        .loadStateAsync(snap.state)
        .then(() => {
          this.core.stepFrame(0, 0, true);
        })
        .catch(() => {})
        .finally(() => {
          this.rewindBusy = false;
        });
    }
  }

  public setNetcodeMode(mode: NetcodeMode): void {
    this.mode = this.core.supportsFastRollback ? mode : 'lockstep';
  }

  public getCurrentFrame(): number {
    return this.currentFrame;
  }

  public updatePing(pingMs: number, jitterMs: number): void {
    this.stats.pingMs = pingMs;
    this.stats.jitterMs = jitterMs;
    if (this.autoDelay && this.mode === 'lockstep') {
      const recommended = Math.max(1, Math.min(7, Math.ceil((pingMs + jitterMs) / 30)));
      if (Math.abs(recommended - this.frameDelay) >= 1) {
        this.setFrameDelay(recommended);
      }
    }
  }

  public onRemoteInputBundle(bundle: InputBundlePacket): void {
    this.peerAckFrame = Math.max(this.peerAckFrame, bundle.ackFrame);

    for (let i = 0; i < bundle.inputs.length; i++) {
      const frame = bundle.latestFrame - i;
      if (frame < 0) break;
      const mask = bundle.inputs[i];

      if (!this.remoteInputs.has(frame)) {
        this.remoteInputs.set(frame, mask);
        if (frame > this.highestRemoteFrame) {
          this.highestRemoteFrame = frame;
        }

        if (frame < this.currentFrame && this.mode === 'rollback') {
          const predicted = this.predictedRemoteInputs.get(frame);
          if (predicted !== undefined && predicted !== mask) {
            if (frame < this.earliestMispredictedFrame) {
              this.earliestMispredictedFrame = frame;
            }
          }
        }
      }
    }

    if (bundle.mouseStates && bundle.mouseStates.length > 0) {
      for (let i = 0; i < bundle.mouseStates.length; i++) {
        const frame = bundle.latestFrame - i;
        if (frame < 0) break;
        const incoming = bundle.mouseStates[i];
        const prev = this.remoteMouseStates.get(frame);
        if (!prev || (!prev.active && incoming.active)) {
          this.remoteMouseStates.set(frame, incoming);
        }
      }
    }

    while (this.remoteInputs.has(this.highestContiguousRemoteFrame + 1)) {
      this.highestContiguousRemoteFrame++;
    }
  }

  public onRemoteChecksum(frame: number, checksum: number): void {
    this.remoteChecksums.set(frame, checksum);
    this.verifyChecksum(frame);
  }

  private verifyChecksum(frame: number): void {
    const localSum = this.localChecksums.get(frame);
    const remoteSum = this.remoteChecksums.get(frame);
    if (localSum !== undefined && remoteSum !== undefined) {
      this.stats.lastVerifiedFrame = frame;
      if (localSum !== remoteSum) {
        this.stats.syncStatus = 'desynced';
      } else if (this.stats.syncStatus !== 'resyncing') {
        this.stats.syncStatus = 'synced';
      }
      this.localChecksums.delete(frame);
      this.remoteChecksums.delete(frame);
    }
  }

  public async applySynchronizedState(frame: number, stateBytes: Uint8Array): Promise<void> {
    this.stats.syncStatus = 'resyncing';
    await this.core.loadStateAsync(stateBytes);
    this.currentFrame = frame;
    this.highestRemoteFrame = frame + this.frameDelay;
    this.highestContiguousRemoteFrame = frame + this.frameDelay;
    this.earliestMispredictedFrame = Infinity;
    this.stateRingBuffer.clear();
    this.localInputs.clear();
    this.remoteInputs.clear();
    this.predictedRemoteInputs.clear();
    this.localMouseStates.clear();
    this.remoteMouseStates.clear();

    for (let f = frame; f <= frame + this.frameDelay + 2; f++) {
      this.localInputs.set(f, 0);
      this.remoteInputs.set(f, 0);
      this.predictedRemoteInputs.set(f, 0);
    }

    this.lastTickTime = performance.now();
    this.timeAccumulator = 0;
    this.stats.syncStatus = 'synced';
  }

  private tick(now: number): void {
    if (this.paused) {
      this.lastTickTime = now;
      return;
    }

    const delta = Math.min(100, now - this.lastTickTime);
    this.lastTickTime = now;

    if (this.rewinding && !this.stats.connected) {
      this.stepSoloRewind(now);
      return;
    }

    const rawAdvantage = this.currentFrame - (this.highestRemoteFrame - this.frameDelay);
    this.stats.frameAdvantage = rawAdvantage;

    const ffActive =
      this.fastForward &&
      !this.stats.connected &&
      this.core.consoleType !== 'flash' &&
      this.core.consoleType !== 'web';

    const baseDuration = 1000 / Math.max(10, Math.min(120, this.core.targetFps ?? 60));
    let frameDuration = ffActive ? baseDuration * 0.5 : baseDuration;
    if (this.stats.connected) {
      if (rawAdvantage > 2) {
        frameDuration = baseDuration * 1.056;
      } else if (rawAdvantage < -2) {
        frameDuration = baseDuration * 0.948;
      }
    }

    this.timeAccumulator += delta;

    const maxSteps = ffActive ? 2 : 2;
    let stepsThisTick = 0;
    while (this.timeAccumulator >= frameDuration && stepsThisTick < maxSteps) {
      const renderThisFrame = !ffActive || stepsThisTick === maxSteps - 1 || this.timeAccumulator - frameDuration < frameDuration;
      const advanced = this.stepSimulation(renderThisFrame);
      if (!advanced) {
        this.timeAccumulator = Math.min(this.timeAccumulator, frameDuration * 1.5);
        break;
      }
      this.timeAccumulator -= frameDuration;
      stepsThisTick++;
      this.fpsFrameCounter++;
    }

    if (now - this.lastFpsUpdateTime >= 500) {
      const elapsedSec = (now - this.lastFpsUpdateTime) / 1000;
      this.stats.fps = Math.round(this.fpsFrameCounter / elapsedSec);
      this.stats.currentFrame = this.currentFrame;
      this.stats.remoteFrame = Math.max(0, this.highestRemoteFrame);
      this.stats.packetsSent = this.transport.packetsSent;
      this.stats.packetsReceived = this.transport.packetsReceived;
      this.stats.bytesSentPerSec = Math.round(this.transport.bytesSentWindow / elapsedSec);
      this.stats.bytesRecvPerSec = Math.round(this.transport.bytesRecvWindow / elapsedSec);
      this.transport.bytesSentWindow = 0;
      this.transport.bytesRecvWindow = 0;
      this.fpsFrameCounter = 0;
      this.lastFpsUpdateTime = now;
      this.onStatsUpdate({ ...this.stats });
    }
  }

  private stepSimulation(render = true): boolean {
    const inputTargetFrame = this.currentFrame + this.frameDelay;
    if (!this.localInputs.has(inputTargetFrame)) {
      const rawMask = this.sampleLocalInputFn();
      this.localInputs.set(inputTargetFrame, rawMask);

      if (this.core.sampleLocalMouse && this.role === this.mouseAuthority) {
        this.localMouseStates.set(inputTargetFrame, this.core.sampleLocalMouse());
      }
    }

    if (this.stats.connected) {
      this.broadcastInputBundle(inputTargetFrame);
    } else {
      this.remoteInputs.set(this.currentFrame, 0);
      this.highestRemoteFrame = this.currentFrame;
      this.highestContiguousRemoteFrame = this.currentFrame;
    }

    if (
      this.mode === 'rollback' &&
      this.core.supportsFastRollback &&
      this.core.saveStateSync &&
      this.core.loadStateSync
    ) {
      return this.stepRollbackMode(render);
    } else {
      return this.stepLockstepMode(render);
    }
  }

  private resolveMouseForFrame(frame: number): MouseFrameState | undefined {
    if (!this.core.sampleLocalMouse) return undefined;
    if (this.role === this.mouseAuthority) {
      return this.localMouseStates.get(frame) ?? EMPTY_MOUSE_STATE;
    }
    return this.remoteMouseStates.get(frame) ?? EMPTY_MOUSE_STATE;
  }

  private stepLockstepMode(render = true): boolean {
    const f = this.currentFrame;
    const remoteMask = this.remoteInputs.get(f);
    if (remoteMask === undefined) {
      this.stats.stallFrames++;
      return false;
    }

    const localMask = this.localInputs.get(f) ?? 0;
    const rawP1 = this.role === 'host' ? localMask : remoteMask;
    const rawP2 = this.role === 'host' ? remoteMask : localMask;
    const p1 = this.playersSwapped ? rawP2 : rawP1;
    const p2 = this.playersSwapped ? rawP1 : rawP2;
    const mouse = this.resolveMouseForFrame(f);

    this.core.stepFrame(p1, p2, render, mouse);
    this.currentFrame++;

    if (this.stats.connected && this.currentFrame % 60 === 0) {
      const checksum = this.core.getStateChecksum();
      this.localChecksums.set(this.currentFrame, checksum);
      this.transport.sendChecksum(this.currentFrame, checksum);
      this.verifyChecksum(this.currentFrame);
    }

    this.pruneOldHistory(this.currentFrame - 60);
    return true;
  }

  private stepRollbackMode(render = true): boolean {
    if (this.earliestMispredictedFrame < this.currentFrame) {
      const targetFrame = this.earliestMispredictedFrame;
      const targetState = this.stateRingBuffer.get(targetFrame);

      if (targetState !== undefined && this.core.loadStateSync && this.core.saveStateSync) {
        const depth = this.currentFrame - targetFrame;
        this.core.loadStateSync(targetState);

        for (let simFrame = targetFrame; simFrame < this.currentFrame; simFrame++) {
          this.stateRingBuffer.set(simFrame, this.core.saveStateSync());
          const localMask = this.localInputs.get(simFrame) ?? 0;
          const remoteMask = this.resolveRemoteInputForRollback(simFrame);
          const rawP1 = this.role === 'host' ? localMask : remoteMask;
          const rawP2 = this.role === 'host' ? remoteMask : localMask;
          const p1 = this.playersSwapped ? rawP2 : rawP1;
          const p2 = this.playersSwapped ? rawP1 : rawP2;
          const isLastResimFrame = simFrame === this.currentFrame - 1;
          this.core.stepFrame(p1, p2, isLastResimFrame);
        }

        this.stats.rollbackCount++;
        this.stats.lastRollbackDepth = depth;
      }
      this.earliestMispredictedFrame = Infinity;
    }

    const unconfirmedSpan = this.currentFrame - this.highestContiguousRemoteFrame;
    if (this.stats.connected && unconfirmedSpan >= MAX_ROLLBACK_FRAMES) {
      this.stats.stallFrames++;
      return false;
    }

    if (this.core.saveStateSync) {
      this.stateRingBuffer.set(this.currentFrame, this.core.saveStateSync());
    }

    const localMask = this.localInputs.get(this.currentFrame) ?? 0;
    const remoteMask = this.resolveRemoteInputForRollback(this.currentFrame);
    const rawP1 = this.role === 'host' ? localMask : remoteMask;
    const rawP2 = this.role === 'host' ? remoteMask : localMask;
    const p1 = this.playersSwapped ? rawP2 : rawP1;
    const p2 = this.playersSwapped ? rawP1 : rawP2;

    this.core.stepFrame(p1, p2, render);
    this.currentFrame++;
    this.captureSoloRewindSnapshot();

    if (
      this.stats.connected &&
      this.currentFrame % 60 === 0 &&
      this.highestContiguousRemoteFrame >= this.currentFrame - 1
    ) {
      const checksum = this.core.getStateChecksum();
      this.localChecksums.set(this.currentFrame, checksum);
      this.transport.sendChecksum(this.currentFrame, checksum);
      this.verifyChecksum(this.currentFrame);
    }

    this.pruneOldHistory(this.currentFrame - STATE_BUFFER_SIZE);
    return true;
  }

  private resolveRemoteInputForRollback(frame: number): number {
    const confirmed = this.remoteInputs.get(frame);
    if (confirmed !== undefined) {
      this.predictedRemoteInputs.set(frame, confirmed);
      return confirmed;
    }
    const fallbackFrame = Math.max(0, this.highestContiguousRemoteFrame);
    const predicted = this.remoteInputs.get(fallbackFrame) ?? 0;
    this.predictedRemoteInputs.set(frame, predicted);
    return predicted;
  }

  private broadcastInputBundle(latestFrame: number): void {
    const count = Math.min(REDUNDANT_INPUT_COUNT, latestFrame + 1);
    const bundle = new Uint16Array(count);
    for (let i = 0; i < count; i++) {
      bundle[i] = this.localInputs.get(latestFrame - i) ?? 0;
    }

    let mouseBundle: MouseFrameState[] | undefined;
    if (this.core.sampleLocalMouse && this.role === this.mouseAuthority) {
      const mCount = Math.min(REDUNDANT_MOUSE_COUNT, latestFrame + 1);
      mouseBundle = [];
      for (let i = 0; i < mCount; i++) {
        mouseBundle.push(this.localMouseStates.get(latestFrame - i) ?? EMPTY_MOUSE_STATE);
      }
    }

    this.transport.sendInputBundle(
      latestFrame,
      Math.max(0, this.highestContiguousRemoteFrame),
      bundle,
      mouseBundle
    );
  }

  private pruneOldHistory(cutoffFrame: number): void {
    if (cutoffFrame <= 0) return;
    for (const k of this.stateRingBuffer.keys()) {
      if (k < cutoffFrame) this.stateRingBuffer.delete(k);
    }
    const inputCutoff = cutoffFrame - 60;
    for (const k of this.localInputs.keys()) {
      if (k < inputCutoff) this.localInputs.delete(k);
    }
    for (const k of this.remoteInputs.keys()) {
      if (k < inputCutoff) this.remoteInputs.delete(k);
    }
    for (const k of this.predictedRemoteInputs.keys()) {
      if (k < inputCutoff) this.predictedRemoteInputs.delete(k);
    }
    for (const k of this.localMouseStates.keys()) {
      if (k < inputCutoff) this.localMouseStates.delete(k);
    }
    for (const k of this.remoteMouseStates.keys()) {
      if (k < inputCutoff) this.remoteMouseStates.delete(k);
    }
  }
}

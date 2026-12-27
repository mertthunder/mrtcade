import { detectGameTiming, GameTiming } from './game-timing';
// @ts-ignore - jsnes is CommonJS/UMD without bundled types
import * as jsnesModule from 'jsnes';
import { EmulatorCore, RETRO_BUTTON, RomInfo } from '../types';

const jsnes: any = (jsnesModule as any).default || jsnesModule;
const NES = jsnes.NES;
const Controller = jsnes.Controller;

const SCREEN_WIDTH = 256;
const SCREEN_HEIGHT = 240;
const AUDIO_RING_SIZE = 16384;

export interface NesCoreOptions {
  /** ScriptProcessor tampon boyutu: 512 / 1024 / 2048 */
  bufferSize?: number;
  /** 0..1 */
  volume?: number;
}

export class NesEmulatorCore implements EmulatorCore {
  public targetFps = 60.0988;
  public timingInfo: GameTiming | null = null;
  public readonly consoleType = 'nes' as const;
  public readonly supportsFastRollback = true;
  public readonly syncHandshakeKind = 'savestate' as const;

  private nes: any = null;
  private ctx: CanvasRenderingContext2D | null = null;
  private imageData: ImageData | null = null;
  private buf32: Uint32Array | null = null;

  private shouldRenderCurrentFrame = true;
  private ramViewBuf: Uint8Array | null = null;

  // Web Audio
  private audioCtx: AudioContext | null = null;
  private scriptNode: ScriptProcessorNode | null = null;
  private gainNode: GainNode | null = null;
  private audioLeft = new Float32Array(AUDIO_RING_SIZE);
  private audioRight = new Float32Array(AUDIO_RING_SIZE);
  private audioWriteIdx = 0;
  private audioReadIdx = 0;
  private lastSampleL = 0;
  private lastSampleR = 0;
  private bufferSize: number;
  private volume: number;

  constructor(options: NesCoreOptions = {}) {
    this.bufferSize = options.bufferSize ?? 1024;
    this.volume = options.volume ?? 0.7;
  }

  public async init(canvas: HTMLCanvasElement): Promise<void> {
    canvas.width = SCREEN_WIDTH;
    canvas.height = SCREEN_HEIGHT;
    this.ctx = canvas.getContext('2d', { alpha: false });
    if (this.ctx) {
      this.imageData = this.ctx.createImageData(SCREEN_WIDTH, SCREEN_HEIGHT);
      this.buf32 = new Uint32Array(this.imageData.data.buffer);
    }

    // Initialize Web Audio FIRST so JSNES generates samples at the exact hardware sampleRate (no resampling glitch)
    const sampleRate = this.initAudio();

    this.nes = new NES({
      onFrame: (frameBuffer: number[]) => {
        if (!this.shouldRenderCurrentFrame || !this.buf32 || !this.ctx || !this.imageData) {
          return;
        }
        const out = this.buf32;
        for (let i = 0; i < SCREEN_WIDTH * SCREEN_HEIGHT; i++) {
          // jsnes 0x00BBGGRR verir; alfa kanalını ekle
          out[i] = 0xff000000 | frameBuffer[i];
        }
        this.ctx.putImageData(this.imageData, 0, 0);
      },
      onAudioSample: (left: number, right: number) => {
        if (!this.shouldRenderCurrentFrame) return;
        const buffered = (this.audioWriteIdx - this.audioReadIdx) & (AUDIO_RING_SIZE - 1);
        if (buffered > 5200) {
          // Keep audio latency tight; trim stale overflow without audible pop
          this.audioReadIdx = (this.audioWriteIdx - 2800) & (AUDIO_RING_SIZE - 1);
        }
        const nextWrite = (this.audioWriteIdx + 1) & (AUDIO_RING_SIZE - 1);
        if (nextWrite !== this.audioReadIdx) {
          this.audioLeft[this.audioWriteIdx] = left;
          this.audioRight[this.audioWriteIdx] = right;
          this.audioWriteIdx = nextWrite;
        }
      },
      sampleRate,
    });
  }

  private initAudio(): number {
    if (this.audioCtx) return this.audioCtx.sampleRate || 44100;
    try {
      const AudioContextClass =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      this.audioCtx = new AudioContextClass();
      this.gainNode = this.audioCtx.createGain();
      this.gainNode.gain.value = this.volume;
      this.scriptNode = this.audioCtx.createScriptProcessor(this.bufferSize, 0, 2);
      this.scriptNode.onaudioprocess = (e) => {
        const outL = e.outputBuffer.getChannelData(0);
        const outR = e.outputBuffer.getChannelData(1);
        for (let i = 0; i < outL.length; i++) {
          if (this.audioReadIdx !== this.audioWriteIdx) {
            const l = this.audioLeft[this.audioReadIdx];
            const r = this.audioRight[this.audioReadIdx];
            this.lastSampleL = l;
            this.lastSampleR = r;
            outL[i] = l;
            outR[i] = r;
            this.audioReadIdx = (this.audioReadIdx + 1) & (AUDIO_RING_SIZE - 1);
          } else {
            // Smooth exponential decay on micro-underrun eliminates digital pop/crackle
            this.lastSampleL *= 0.96;
            this.lastSampleR *= 0.96;
            outL[i] = this.lastSampleL;
            outR[i] = this.lastSampleR;
          }
        }
      };
      this.scriptNode.connect(this.gainNode);
      this.gainNode.connect(this.audioCtx.destination);
      return this.audioCtx.sampleRate || 44100;
    } catch {
      return 44100;
    }
  }

  public setVolume(volume: number): void {
    this.volume = Math.max(0, Math.min(1, volume));
    if (this.gainNode && this.audioCtx) {
      this.gainNode.gain.setTargetAtTime(this.volume, this.audioCtx.currentTime, 0.02);
    }
  }

  public resumeAudio(): void {
    if (this.audioCtx && this.audioCtx.state === 'suspended') {
      this.audioCtx.resume().catch(() => {});
    }
  }

  public async loadRom(rom: RomInfo): Promise<void> {
    const timing = detectGameTiming('nes', rom.name, rom.data);
    this.targetFps = timing.fps;
    this.timingInfo = timing;
    if (!this.nes) {
      throw new Error('NES çekirdeği başlatılmadı.');
    }
    let binaryStr = '';
    const bytes = rom.data;
    for (let i = 0; i < bytes.length; i++) {
      binaryStr += String.fromCharCode(bytes[i]);
    }
    this.nes.loadROM(binaryStr);
  }

  private applyControllerMask(player: 1 | 2, mask: number): void {
    const set = (pressed: boolean, jsnesBtn: number) => {
      if (pressed) this.nes.buttonDown(player, jsnesBtn);
      else this.nes.buttonUp(player, jsnesBtn);
    };

    // NES'te X/Y tuşları A/B'ye eşlenir
    set((mask & (RETRO_BUTTON.A | RETRO_BUTTON.X)) !== 0, Controller.BUTTON_A);
    set((mask & (RETRO_BUTTON.B | RETRO_BUTTON.Y)) !== 0, Controller.BUTTON_B);
    set((mask & RETRO_BUTTON.SELECT) !== 0, Controller.BUTTON_SELECT);
    set((mask & RETRO_BUTTON.START) !== 0, Controller.BUTTON_START);
    set((mask & RETRO_BUTTON.UP) !== 0, Controller.BUTTON_UP);
    set((mask & RETRO_BUTTON.DOWN) !== 0, Controller.BUTTON_DOWN);
    set((mask & RETRO_BUTTON.LEFT) !== 0, Controller.BUTTON_LEFT);
    set((mask & RETRO_BUTTON.RIGHT) !== 0, Controller.BUTTON_RIGHT);
  }

  public stepFrame(p1Mask: number, p2Mask: number, render: boolean): void {
    if (!this.nes) return;
    this.applyControllerMask(1, p1Mask);
    this.applyControllerMask(2, p2Mask);
    this.shouldRenderCurrentFrame = render;
    try {
      this.nes.frame();
    } catch (err) {
      console.warn('[NES] frame exception recovered:', err);
    }
  }

  public saveStateSync(): string {
    if (!this.nes) return '';
    return JSON.stringify(this.nes.toJSON());
  }

  public loadStateSync(state: Uint8Array | string): void {
    if (!this.nes) return;
    const str = typeof state === 'string' ? state : new TextDecoder().decode(state);
    if (!str) return;
    this.nes.fromJSON(JSON.parse(str));
  }

  public async saveStateAsync(): Promise<Uint8Array> {
    return new TextEncoder().encode(this.saveStateSync());
  }

  public async loadStateAsync(state: Uint8Array): Promise<void> {
    this.loadStateSync(state);
  }

  public getStateChecksum(): number {
    if (!this.nes || !this.nes.cpu || !this.nes.cpu.mem) return 0;
    const mem: number[] = this.nes.cpu.mem;
    let hash = 0x811c9dc5;
    // NES dahili RAM ($0000..$07FF)
    for (let i = 0; i < 0x0800; i++) {
      hash ^= mem[i] & 0xff;
      hash = Math.imul(hash, 0x01000193);
    }
    return hash >>> 0;
  }

  public readRamByte(addr: number): number | null {
    if (!this.nes || !this.nes.cpu || !this.nes.cpu.mem) return null;
    const v = this.nes.cpu.mem[addr & 0x07ff];
    return typeof v === 'number' ? v & 0xff : null;
  }

  public writeRamByte(addr: number, val: number): boolean {
    if (!this.nes || !this.nes.cpu || !this.nes.cpu.mem) return false;
    this.nes.cpu.mem[addr & 0x07ff] = val & 0xff;
    return true;
  }

  public getLiveRamView(): Uint8Array | null {
    if (!this.nes || !this.nes.cpu || !this.nes.cpu.mem) return null;
    const mem: number[] = this.nes.cpu.mem;
    if (!this.ramViewBuf) this.ramViewBuf = new Uint8Array(0x0800);
    for (let i = 0; i < 0x0800; i++) {
      this.ramViewBuf[i] = (mem[i] ?? 0) & 0xff;
    }
    return this.ramViewBuf;
  }

  public reset(): void {
    this.nes?.reset();
  }

  public destroy(): void {
    if (this.scriptNode) {
      this.scriptNode.onaudioprocess = null;
      this.scriptNode.disconnect();
    }
    this.gainNode?.disconnect();
    this.scriptNode = null;
    this.gainNode = null;
    this.audioReadIdx = 0;
    this.audioWriteIdx = 0;
    if (this.audioCtx) {
      this.audioCtx.close().catch(() => {});
      this.audioCtx = null;
    }
    this.nes = null;
  }
}
